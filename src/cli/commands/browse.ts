import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import type { GlotConfig } from "../../core/config.ts";
import { GlotRuntimeError, GlotValidationError } from "../../core/errors.ts";
import { handleError } from "../exit.ts";
import { createEditorServer } from "../server/httpServer.ts";

function openBrowser(url: string): void {
  let command: string;
  let args: string[];
  if (process.platform === "darwin") {
    command = "open";
    args = [url];
  } else if (process.platform === "win32") {
    command = "cmd";
    args = ["/c", "start", "", url];
  } else {
    command = "xdg-open";
    args = [url];
  }
  execFile(command, args, () => {
    // A missing opener must not take the server down.
  });
}

export function runBrowseCommand(
  config: GlotConfig,
  input: string,
  lang: string,
  port: number,
  open: boolean,
  debug: boolean,
): void {
  try {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new GlotValidationError("--port must be an integer between 1 and 65535");
    }
    if (!existsSync(input)) {
      throw new GlotValidationError(`file not found: ${input}`);
    }

    const server = createEditorServer(config, input, lang);

    server.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        handleError(new GlotRuntimeError(`port ${port} is already in use — try a different port with --port`), debug);
      } else {
        handleError(err, debug);
      }
    });

    server.listen(port, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${port}`;
      process.stdout.write(`Serving ${input} at ${url} (Ctrl+C to stop)\n`);
      if (open) {
        openBrowser(url);
      }
    });
  } catch (err) {
    handleError(err, debug);
  }
}
