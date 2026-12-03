import { homedir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_BATCH_DELAY,
  DEFAULT_BATCH_SIZE,
  DEFAULT_CONCURRENCY,
  DEFAULT_MAX_STRINGS,
  DEFAULT_REQUEST_TIMEOUT,
} from "../core/config.ts";
import type { GlotConfig } from "../core/config.ts";
import { GlotValidationError } from "../core/errors.ts";

// Strict integer setting: unset/empty -> fallback; anything that is not a
// plain base-10 integer, or is below `min`, is rejected rather than silently
// replaced by the default.
export function parseIntSetting(name: string, value: string | undefined, fallback: number, min: number): number {
  if (!value) {
    return fallback;
  }
  if (!/^-?\d+$/.test(value)) {
    throw new GlotValidationError(`${name} must be an integer (got "${value}")`);
  }
  const n = Number(value);
  if (n < min) {
    throw new GlotValidationError(`${name} must be >= ${min} (got ${n})`);
  }
  return n;
}

// The only place in the CLI layer that reads process.env, per the core/cli
// boundary: core/ takes GlotConfig as an explicit parameter and never reads
// the environment itself.
export function loadConfigFromEnv(env: NodeJS.ProcessEnv = process.env): GlotConfig {
  const dataDir = env.GLOT_DATA_DIR || join(homedir(), ".config", "glot-cli");

  return {
    endpointUrl: env.GLOT_ENDPOINT_URL || "",
    modelId: env.GLOT_MODEL_ID || "",
    apiKey: env.GLOT_API_KEY || "",
    lang: env.GLOT_LANG || "",
    dataDir,
    configDir: join(homedir(), ".config", "glot-cli"),
    glossaryDir: join(dataDir, "glossary"),
    promptsDir: join(dataDir, "prompts"),
    coreDir: join(dataDir, "core"),
    translationsDir: join(dataDir, "translations"),
    maxStrings: parseIntSetting("GLOT_MAX_STRINGS", env.GLOT_MAX_STRINGS, DEFAULT_MAX_STRINGS, 0),
    batchSize: parseIntSetting("GLOT_BATCH_SIZE", env.GLOT_BATCH_SIZE, DEFAULT_BATCH_SIZE, 1),
    concurrency: parseIntSetting("GLOT_CONCURRENCY", env.GLOT_CONCURRENCY, DEFAULT_CONCURRENCY, 1),
    requestTimeout: parseIntSetting("GLOT_REQUEST_TIMEOUT", env.GLOT_REQUEST_TIMEOUT, DEFAULT_REQUEST_TIMEOUT, 0),
    batchDelay: parseIntSetting("GLOT_BATCH_DELAY", env.GLOT_BATCH_DELAY, DEFAULT_BATCH_DELAY, 0),
    debug: false,
  };
}
