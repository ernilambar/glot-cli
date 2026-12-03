import { createHash } from "node:crypto";
import { copyFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import { basename } from "node:path";
import type { GlotConfig } from "../../core/config.ts";
import { loadMergedCoreCache } from "../../core/core-translations.ts";
import { GlotValidationError } from "../../core/errors.ts";
import { runApiTranslate } from "../../core/operations/apiTranslate.ts";
import type { ApiTranslateInput } from "../../core/operations/apiTranslate.ts";
import { applyEditorEdits, buildEditorView, findCoreMatches } from "../../core/operations/serveEditor.ts";
import { detectPluralCount } from "../../core/po/entry.ts";
import { PoFile } from "../../core/po/poFile.ts";
import { renderPage } from "./template.ts";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function renderIndex(config: GlotConfig, input: string, lang: string, glotEnabled: boolean, message?: string): string {
  const text = readFileSync(input, "utf8");
  const pf = PoFile.parse(text);
  const rows = buildEditorView(pf);
  const nplurals = detectPluralCount(pf.entries);

  if (lang !== "") {
    const core = loadMergedCoreCache(config, lang);
    for (const row of rows) {
      if (row.entry.msgIdPlural === "") {
        row.coreMatches = findCoreMatches(core, row.entry.msgId);
      }
    }
  }

  const fileHash = createHash("sha256").update(text).digest("hex");
  return renderPage(rows, { filename: basename(input), nplurals, glotEnabled, message, fileHash });
}

export function createEditorServer(config: GlotConfig, input: string, lang: string): Server {
  const glotEnabled = config.endpointUrl !== "" && config.modelId !== "" && lang !== "";

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    try {
      if (req.method === "POST") {
        // Loopback-only Host + matching Origin: blocks cross-site form POSTs
        // and DNS rebinding without a token for a purely local editor.
        const address = server.address();
        const port = address !== null && typeof address === "object" ? address.port : 0;
        const host = req.headers.host ?? "";
        const origin = req.headers.origin;
        const allowedHost = host === `127.0.0.1:${port}` || host === `localhost:${port}`;
        if (!allowedHost || (origin !== undefined && origin !== `http://${host}`)) {
          res.writeHead(403, { "Content-Type": "text/plain" });
          res.end("Forbidden");
          return;
        }
      }

      if (req.method === "GET" && url.pathname === "/") {
        const message = url.searchParams.has("saved")
          ? `Saved ${basename(input)} (previous version backed up as ${basename(input)}.bak)`
          : undefined;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(renderIndex(config, input, lang, glotEnabled, message));
        return;
      }

      if (req.method === "POST" && url.pathname === "/save") {
        const body = await readBody(req);
        const posted: Record<string, string> = {};
        for (const [key, value] of new URLSearchParams(body)) {
          posted[key] = value;
        }
        const text = readFileSync(input, "utf8");
        if (posted.file_hash !== createHash("sha256").update(text).digest("hex")) {
          res.writeHead(409, { "Content-Type": "text/plain" });
          res.end("file changed on disk — reload");
          return;
        }
        const pf = PoFile.parse(text);
        const rows = buildEditorView(pf);
        applyEditorEdits(rows, posted);
        copyFileSync(input, `${input}.bak`);
        pf.save(input);
        res.writeHead(302, { Location: "/?saved=1" });
        res.end();
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/translate") {
        const body = await readBody(req);
        let parsed: Record<string, unknown>;
        try {
          const raw: unknown = JSON.parse(body);
          if (typeof raw !== "object" || raw === null) {
            throw new Error("not an object");
          }
          parsed = raw as Record<string, unknown>;
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "invalid JSON body" }));
          return;
        }

        const msgId = typeof parsed.msgid === "string" ? parsed.msgid : "";
        if (msgId === "") {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "msgid is required" }));
          return;
        }
        if (lang === "") {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "lang is required — pass --lang or set GLOT_LANG" }));
          return;
        }

        const input: ApiTranslateInput = {
          msgId,
          msgCtxt: typeof parsed.msgctxt === "string" ? parsed.msgctxt : "",
          comment: typeof parsed.comment === "string" ? parsed.comment : "",
          lang,
          mode: "ai",
        };
        if (typeof parsed.msgid_plural === "string" && parsed.msgid_plural !== "") {
          const nplurals = parsed.nplurals;
          if (typeof nplurals !== "number" || !Number.isInteger(nplurals) || nplurals < 1) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "nplurals is required when msgid_plural is present" }));
            return;
          }
          input.msgIdPlural = parsed.msgid_plural;
          input.nplurals = nplurals;
        }

        try {
          const result = await runApiTranslate(config, input);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(result.kind === "plural" ? { translations: result.translations } : { translation: result.translation }),
          );
        } catch (err) {
          res.writeHead(err instanceof GlotValidationError ? 400 : 502, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        }
        return;
      }

      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(err instanceof Error ? err.message : String(err));
    }
  });

  return server;
}
