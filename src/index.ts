import { runCli } from "./cli/cli.ts";
import { loadConfig } from "./cli/env.ts";
import type { LoadedConfig } from "./cli/env.ts";
import { handleError } from "./cli/exit.ts";

// Load config before yargs so a bad env value exits cleanly (2 for
// validation, 1 for runtime) instead of surfacing as an unhandled rejection.
let loaded: LoadedConfig;
try {
  loaded = loadConfig();
} catch (err) {
  handleError(err);
}

await runCli(process.argv.slice(2), loaded.config, loaded.sources, loaded.configPath, loaded.configFileFound);
