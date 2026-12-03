import type { GlotConfig } from "../../core/config.ts";
import { runInfo } from "../../core/operations/info.ts";
import type { ConfigSources } from "../env.ts";
import { exit, handleError } from "../exit.ts";
import { renderInfo } from "../render.ts";

// configPath/configFileFound come from loadConfig: where config.toml was
// looked for and whether it exists, shown so users can find and edit it.
export async function runInfoCommand(
  config: GlotConfig,
  debug: boolean,
  sources: ConfigSources = {},
  configPath = "",
  configFileFound = false,
): Promise<void> {
  let result;
  try {
    result = await runInfo({ ...config, debug }, { configPath, configFileFound });
  } catch (err) {
    handleError(err, debug);
  }

  // The config block always comes first, even when the AI check failed.
  process.stdout.write(renderInfo(result.summary, sources));

  const ai = result.ai;
  if ("skipped" in ai) {
    process.stdout.write(`\nAI connection    skipped (${ai.skipped})\n`);
    exit(2);
  }
  if (!ai.ok) {
    process.stdout.write("\n");
    handleError(ai.error, debug);
  }

  const latency = (ai.latencyMs / 1000).toFixed(2);
  const usage = ai.usage
    ? ` · ${ai.usage.promptTokens} prompt / ${ai.usage.completionTokens} completion tokens`
    : "";
  process.stdout.write(`\nAI connection    OK (${latency}s)${usage}\n`);
}
