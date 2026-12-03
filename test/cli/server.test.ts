import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createEditorServer } from "../../src/cli/server/httpServer.ts";
import type { GlotConfig } from "../../src/core/config.ts";
import { deps } from "../../src/core/deps.ts";

const hash = (text: string): string => createHash("sha256").update(text).digest("hex");

function baseConfig(overrides: Partial<GlotConfig> = {}): GlotConfig {
  return {
    endpointUrl: "http://fake",
    modelId: "m",
    apiKey: "",
    lang: "",
    dataDir: "",
    configDir: "",
    glossaryDir: mkdtempSync(join(tmpdir(), "glot-glossary-")),
    promptsDir: mkdtempSync(join(tmpdir(), "glot-prompts-")),
    coreDir: mkdtempSync(join(tmpdir(), "glot-core-")),
    translationsDir: mkdtempSync(join(tmpdir(), "glot-translations-")),
    maxStrings: 200,
    batchSize: 10,
    concurrency: 1,
    requestTimeout: 0,
    batchDelay: 0,
    debug: false,
    ...overrides,
  };
}

function writePo(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "glot-serve-"));
  const p = join(dir, "test.po");
  writeFileSync(p, content);
  return p;
}

const SAMPLE_PO = `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Hello"
msgstr ""
`;

async function withServer(
  config: GlotConfig,
  input: string,
  lang: string,
  fn: (base: string) => Promise<void>,
): Promise<void> {
  const server = createEditorServer(config, input, lang);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("GET /: renders entries with AI-translate buttons when configured", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Hello/);
    assert.match(html, /data-translate=/);
  });
});

test("GET /: hides AI-translate buttons when not configured", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig({ endpointUrl: "", modelId: "" }), p, "", async (base) => {
    const res = await fetch(`${base}/`);
    const html = await res.text();
    assert.doesNotMatch(html, /data-translate=/);
  });
});

test("GET /: hides AI-translate buttons when AI is configured but no lang is given", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "", async (base) => {
    const res = await fetch(`${base}/`);
    const html = await res.text();
    assert.doesNotMatch(html, /data-translate=/);
  });
});

test("GET /: shows every approved core-cache match as a clickable chip", async (t) => {
  const original = deps.loadCoreTranslations;
  t.after(() => {
    deps.loadCoreTranslations = original;
  });
  deps.loadCoreTranslations = () => ({
    Hello: "नमस्ते",
    "menu\x04Hello": "नमस्कार",
  });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/`);
    const html = await res.text();
    assert.match(html, /data-suggestion="नमस्ते"/);
    assert.match(html, /data-suggestion="नमस्कार"/);
    assert.match(html, /class="suggestion-tag">WP</);
  });
});

test("GET /: shows custom-translations-cache matches alongside core matches", async (t) => {
  const originalCore = deps.loadCoreTranslations;
  const originalTranslations = deps.loadTranslationsCache;
  t.after(() => {
    deps.loadCoreTranslations = originalCore;
    deps.loadTranslationsCache = originalTranslations;
  });
  deps.loadCoreTranslations = () => ({});
  deps.loadTranslationsCache = () => ({ Hello: "custom नमस्ते" });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/`);
    const html = await res.text();
    assert.match(html, /data-suggestion="custom नमस्ते"/);
  });
});

test("GET /: shows no approved chips without a lang", async (t) => {
  const original = deps.loadCoreTranslations;
  t.after(() => {
    deps.loadCoreTranslations = original;
  });
  deps.loadCoreTranslations = () => ({ Hello: "नमस्ते" });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "", async (base) => {
    const res = await fetch(`${base}/`);
    const html = await res.text();
    assert.doesNotMatch(html, /data-suggestion=/);
  });
});

test("POST /api/translate: 400s when no lang is configured", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "", async (base) => {
    const res = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgid: "Hello" }),
    });
    assert.equal(res.status, 400);
  });
});

test("POST /save: persists edits and writes a .bak backup", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const body = new URLSearchParams({ entry_0_msgstr: "नमस्ते", file_hash: hash(SAMPLE_PO) }).toString();
    const res = await fetch(`${base}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    assert.equal(res.status, 200); // fetch follows the 302 redirect to "/"
    const html = await res.text();
    assert.match(html, /Saved/);
    assert.match(readFileSync(p, "utf8"), /msgstr "नमस्ते"/);
    assert.ok(existsSync(`${p}.bak`));
  });
});

test("POST /save: a stale file_hash is rejected with 409 and the file is untouched", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const body = new URLSearchParams({ entry_0_msgstr: "नमस्ते", file_hash: "stale" }).toString();
    const res = await fetch(`${base}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    assert.equal(res.status, 409);
    assert.match(await res.text(), /changed on disk/);
    assert.equal(readFileSync(p, "utf8"), SAMPLE_PO);
    assert.equal(existsSync(`${p}.bak`), false);
  });
});

test("POST /api/translate: returns an AI translation as JSON", async (t) => {
  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = async () => ({ content: `{"1": "नमस्ते"}`, usage: null });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgid: "Hello" }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as { translation: string };
    assert.equal(data.translation, "नमस्ते");
  });
});

test("POST /api/translate: calls AI even when the core cache has a match for the msgid", async (t) => {
  const originalCallAI = deps.callAI;
  const originalCore = deps.loadCoreTranslations;
  t.after(() => {
    deps.callAI = originalCallAI;
    deps.loadCoreTranslations = originalCore;
  });
  deps.loadCoreTranslations = () => ({ Hello: "नमस्ते" });
  deps.callAI = async () => ({ content: `{"1": "AI संस्करण"}`, usage: null });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgid: "Hello" }),
    });
    const data = (await res.json()) as { translation: string };
    assert.equal(data.translation, "AI संस्करण");
  });
});

test("POST /api/translate: 400s on a missing msgid", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgid: "" }),
    });
    assert.equal(res.status, 400);
  });
});

function postStatus(port: number, path: string, headers: Record<string, string>, body: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method: "POST", headers }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end(body);
  });
}

test("POST /api/translate: a foreign Origin gets 403", async (t) => {
  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = async () => ({ content: `{"1": "नमस्ते"}`, usage: null });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://evil.example" },
      body: JSON.stringify({ msgid: "Hello" }),
    });
    assert.equal(res.status, 403);
  });
});

test("POST /api/translate: a foreign Host gets 403", async () => {
  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const port = Number(new URL(base).port);
    const body = JSON.stringify({ msgid: "Hello" });
    const status = await postStatus(
      port,
      "/api/translate",
      { Host: "evil.example", "Content-Type": "application/json", "Content-Length": String(body.length) },
      body,
    );
    assert.equal(status, 403);
  });
});

test("POST /api/translate: a same-origin request is allowed", async (t) => {
  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = async () => ({ content: `{"1": "नमस्ते"}`, usage: null });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ msgid: "Hello" }),
    });
    assert.equal(res.status, 200);
  });
});

test("POST /api/translate: plural request returns every form", async (t) => {
  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = async () => ({ content: `["%d वस्तु", "%d वस्तुहरू"]`, usage: null });

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const res = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgid: "%d item", msgid_plural: "%d items", nplurals: 2 }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as { translations: string[] };
    assert.deepEqual(data.translations, ["%d वस्तु", "%d वस्तुहरू"]);
  });
});

test("POST /api/translate: msgctxt and comment reach the AI prompt", async (t) => {
  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  let prompt = "";
  deps.callAI = async (_config, p) => {
    prompt = p;
    return { content: `{"1": "नमस्ते"}`, usage: null };
  };

  const p = writePo(SAMPLE_PO);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgid: "Hello", msgctxt: "verb", comment: "translators: an action" }),
    });
    assert.match(prompt, /Context: verb/);
    assert.match(prompt, /Translator note: translators: an action/);
  });
});

test("GET /: translate buttons carry context, plural info and the save hash", async () => {
  const po = `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

#. translators: note
msgctxt "verb"
msgid "%s post"
msgid_plural "%s posts"
msgstr[0] ""
msgstr[1] ""
`;
  const p = writePo(po);
  await withServer(baseConfig(), p, "ne_NP", async (base) => {
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /data-msgctxt="verb"/);
    assert.match(html, /data-comment="translators: note"/);
    assert.match(html, /data-msgid-plural="%s posts"/);
    assert.match(html, /data-nplurals="2"/);
    assert.match(html, /data-plural-form="1"/);
    assert.match(html, new RegExp(`name="file_hash" value="${hash(po)}"`));
  });
});
