import { existsSync, readFileSync, statSync } from "node:fs";
import type { Stats } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse, TomlError } from "smol-toml";
import {
  DEFAULT_BATCH_DELAY,
  DEFAULT_BATCH_SIZE,
  DEFAULT_CONCURRENCY,
  DEFAULT_MAX_STRINGS,
  DEFAULT_REQUEST_TIMEOUT,
} from "../core/config.ts";
import type { GlotConfig } from "../core/config.ts";
import { GlotRuntimeError, GlotValidationError } from "../core/errors.ts";

type StringField = "endpointUrl" | "modelId" | "apiKey" | "lang";
type IntField = "maxStrings" | "batchSize" | "concurrency" | "requestTimeout" | "batchDelay";

// Settings readable from config.toml; everything else (data_dir included)
// stays env-only.
export type FileConfig = Partial<Pick<GlotConfig, StringField | IntField>>;

export type ConfigSource = "env" | "file" | "default";

// Per-setting origin of the effective value, for `glot info`. Keyed by the
// settings that can come from more than one place; `dataDir` is env-only.
export type ConfigSources = Partial<Record<StringField | IntField | "dataDir", ConfigSource>>;

export interface LoadedConfig {
  config: GlotConfig;
  sources: ConfigSources;
  configPath: string; // resolved config.toml path (GLOT_CONFIG or the default)
  configFileFound: boolean;
}

const STRING_SETTINGS: { key: string; env: string; field: StringField }[] = [
  { key: "endpoint_url", env: "GLOT_ENDPOINT_URL", field: "endpointUrl" },
  { key: "model_id", env: "GLOT_MODEL_ID", field: "modelId" },
  { key: "api_key", env: "GLOT_API_KEY", field: "apiKey" },
  { key: "lang", env: "GLOT_LANG", field: "lang" },
];

const INT_SETTINGS: { key: string; env: string; field: IntField; fallback: number; min: number }[] = [
  { key: "max_strings", env: "GLOT_MAX_STRINGS", field: "maxStrings", fallback: DEFAULT_MAX_STRINGS, min: 0 },
  { key: "batch_size", env: "GLOT_BATCH_SIZE", field: "batchSize", fallback: DEFAULT_BATCH_SIZE, min: 1 },
  { key: "concurrency", env: "GLOT_CONCURRENCY", field: "concurrency", fallback: DEFAULT_CONCURRENCY, min: 1 },
  { key: "request_timeout", env: "GLOT_REQUEST_TIMEOUT", field: "requestTimeout", fallback: DEFAULT_REQUEST_TIMEOUT, min: 0 },
  { key: "batch_delay", env: "GLOT_BATCH_DELAY", field: "batchDelay", fallback: DEFAULT_BATCH_DELAY, min: 0 },
];

function configDir(): string {
  return join(homedir(), ".config", "glot-cli");
}

function checkMin(name: string, n: number, min: number): number {
  if (n < min) {
    throw new GlotValidationError(`${name} must be >= ${min} (got ${n})`);
  }
  return n;
}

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
  return checkMin(name, Number(value), min);
}

export function resolveConfigPath(env: NodeJS.ProcessEnv): string {
  return env.GLOT_CONFIG || join(configDir(), "config.toml");
}

// Reads and validates config.toml. `explicit` is true when the path came
// from GLOT_CONFIG: then a missing file is an error; the default path may be
// absent. `warn` receives non-fatal warnings (stderr in production).
export function readConfigFile(
  path: string,
  explicit: boolean,
  warn: (message: string) => void = (message) => process.stderr.write(`Warning: ${message}\n`),
): FileConfig {
  let stats: Stats;
  try {
    stats = statSync(path);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      if (explicit) {
        throw new GlotValidationError(`config file not found: ${path}`);
      }
      return {};
    }
    throw new GlotRuntimeError(`cannot read config file: ${path}`, (err as Error).message);
  }
  if (!stats.isFile()) {
    throw new GlotRuntimeError(`config file is not a regular file: ${path}`);
  }

  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    throw new GlotRuntimeError(`cannot read config file: ${path}`, (err as Error).message);
  }

  let data: Record<string, unknown>;
  try {
    // integersAsBigInt keeps `10` (bigint) distinguishable from `10.0` (number).
    data = parse(text, { integersAsBigInt: true });
  } catch (err) {
    if (err instanceof TomlError) {
      const reason = err.message.replace(/^Invalid TOML document: /, "").split("\n")[0];
      throw new GlotValidationError(`invalid TOML in ${path} at line ${err.line}, column ${err.column}: ${reason}`);
    }
    throw err;
  }

  const result: FileConfig = {};
  for (const [key, value] of Object.entries(data)) {
    const s = STRING_SETTINGS.find((x) => x.key === key);
    if (s) {
      if (typeof value !== "string") {
        throw new GlotValidationError(`${path}: ${key} must be a string`);
      }
      result[s.field] = value;
      continue;
    }
    const i = INT_SETTINGS.find((x) => x.key === key);
    if (i) {
      if (typeof value !== "bigint") {
        throw new GlotValidationError(`${path}: ${key} must be an integer`);
      }
      result[i.field] = checkMin(`${path}: ${key}`, Number(value), i.min);
      continue;
    }
    if (key === "data_dir") {
      throw new GlotValidationError(`${path}: data_dir cannot be set in the config file; use GLOT_DATA_DIR`);
    }
    throw new GlotValidationError(`${path}: unknown key "${key}"`);
  }

  if ("apiKey" in result && process.platform !== "win32" && (stats.mode & 0o077) !== 0) {
    warn(`${path} contains api_key and is readable by others; run: chmod 600 ${path}`);
  }

  return result;
}

// Pure merge, no I/O. Precedence: env var > config file > built-in default.
// CLI flags are applied later by the commands themselves. configPath is the
// file these settings were read from; configFileFound says whether it exists.
export function buildConfig(env: NodeJS.ProcessEnv, file: FileConfig, configPath = resolveConfigPath(env), configFileFound = false): LoadedConfig {
  const dataDir = env.GLOT_DATA_DIR || configDir();

  const config: GlotConfig = {
    endpointUrl: "",
    modelId: "",
    apiKey: "",
    lang: "",
    dataDir,
    configDir: configDir(),
    glossaryDir: join(dataDir, "glossary"),
    promptsDir: join(dataDir, "prompts"),
    coreDir: join(dataDir, "core"),
    translationsDir: join(dataDir, "translations"),
    maxStrings: DEFAULT_MAX_STRINGS,
    batchSize: DEFAULT_BATCH_SIZE,
    concurrency: DEFAULT_CONCURRENCY,
    requestTimeout: DEFAULT_REQUEST_TIMEOUT,
    batchDelay: DEFAULT_BATCH_DELAY,
    debug: false,
  };
  const sources: ConfigSources = {};
  for (const s of STRING_SETTINGS) {
    const fromEnv = Boolean(env[s.env]);
    config[s.field] = env[s.env] || file[s.field] || "";
    sources[s.field] = fromEnv ? "env" : file[s.field] !== undefined ? "file" : "default";
  }
  for (const i of INT_SETTINGS) {
    const fromEnv = Boolean(env[i.env]);
    config[i.field] = parseIntSetting(i.env, env[i.env], file[i.field] ?? i.fallback, i.min);
    sources[i.field] = fromEnv ? "env" : file[i.field] !== undefined ? "file" : "default";
  }
  sources.dataDir = env.GLOT_DATA_DIR ? "env" : "default";
  return { config, sources, configPath, configFileFound };
}

// The only place in the CLI layer that reads process.env, per the core/cli
// boundary: core/ takes GlotConfig as an explicit parameter and never reads
// the environment itself. configPath/configFileFound are captured before the
// read so `glot info` can show them even when config.toml is absent.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): LoadedConfig {
  const configPath = resolveConfigPath(env);
  const configFileFound = existsSync(configPath);
  const file = readConfigFile(configPath, Boolean(env.GLOT_CONFIG));
  return buildConfig(env, file, configPath, configFileFound);
}
