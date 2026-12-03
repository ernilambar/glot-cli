import { runCli } from "./cli/cli.ts";
import { loadConfigFromEnv } from "./cli/env.ts";
import { handleError } from "./cli/exit.ts";
import type { GlotConfig } from "./core/config.ts";

// Load config before yargs so a bad env value exits cleanly (2 for
// validation, 1 for runtime) instead of surfacing as an unhandled rejection.
let config: GlotConfig;
try {
  config = loadConfigFromEnv();
} catch (err) {
  handleError(err);
}

await runCli(process.argv.slice(2), config);
