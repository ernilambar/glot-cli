import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildConfig, loadConfig, parseIntSetting, readConfigFile, resolveConfigPath } from "../../src/cli/env.ts";
import { GlotRuntimeError, GlotValidationError } from "../../src/core/errors.ts";

function tomlFile(content: string, mode = 0o600): string {
  const path = join(mkdtempSync(join(tmpdir(), "glot-config-")), "config.toml");
  writeFileSync(path, content);
  chmodSync(path, mode);
  return path;
}

function validationError(pattern: RegExp) {
  return (err: unknown) => err instanceof GlotValidationError && pattern.test(err.message);
}

test("buildConfig: non-integer value is a validation error naming the variable", () => {
  assert.throws(
    () => buildConfig({ GLOT_BATCH_SIZE: "abc" }, {}),
    (err: unknown) => err instanceof GlotValidationError && /GLOT_BATCH_SIZE/.test(err.message),
  );
});

test("buildConfig: value below minimum is a validation error", () => {
  assert.throws(
    () => buildConfig({ GLOT_CONCURRENCY: "0" }, {}),
    (err: unknown) => err instanceof GlotValidationError && /GLOT_CONCURRENCY must be >= 1/.test(err.message),
  );
});

test("buildConfig: empty integer env var is unset and uses the default", () => {
  const { config } = buildConfig({ GLOT_BATCH_SIZE: "" }, {});
  assert.equal(config.batchSize, 10);
});

test("buildConfig: valid values are parsed", () => {
  const { config } = buildConfig({
    GLOT_MAX_STRINGS: "0",
    GLOT_BATCH_SIZE: "5",
    GLOT_CONCURRENCY: "3",
    GLOT_REQUEST_TIMEOUT: "0",
    GLOT_BATCH_DELAY: "2",
  }, {});
  assert.equal(config.maxStrings, 0);
  assert.equal(config.batchSize, 5);
  assert.equal(config.concurrency, 3);
  assert.equal(config.requestTimeout, 0);
  assert.equal(config.batchDelay, 2);
});

test("buildConfig: empty string env vars are unset", () => {
  const { config } = buildConfig({ GLOT_ENDPOINT_URL: "", GLOT_MODEL_ID: "", GLOT_LANG: "" }, {});
  assert.equal(config.endpointUrl, "");
  assert.equal(config.modelId, "");
  assert.equal(config.lang, "");
});

test("parseIntSetting: rejects floats, exponents, whitespace and negatives below min", () => {
  for (const value of ["1.5", "1e3", " 10", "10 ", "0x10", "-1"]) {
    assert.throws(() => parseIntSetting("GLOT_X", value, 1, 0), GlotValidationError, value);
  }
});

// buildConfig

test("buildConfig: file value used when env unset", () => {
  const { config } = buildConfig({}, { modelId: "file-model", batchSize: 4 });
  assert.equal(config.modelId, "file-model");
  assert.equal(config.batchSize, 4);
});

test("buildConfig: env beats file", () => {
  const { config } = buildConfig({ GLOT_MODEL_ID: "env-model", GLOT_BATCH_SIZE: "7" }, { modelId: "file-model", batchSize: 4 });
  assert.equal(config.modelId, "env-model");
  assert.equal(config.batchSize, 7);
});

test("buildConfig: empty env string does not override file", () => {
  const { config } = buildConfig({ GLOT_MODEL_ID: "", GLOT_BATCH_SIZE: "" }, { modelId: "file-model", batchSize: 4 });
  assert.equal(config.modelId, "file-model");
  assert.equal(config.batchSize, 4);
});

test("buildConfig: defaults when both absent", () => {
  const { config } = buildConfig({}, {});
  assert.equal(config.endpointUrl, "");
  assert.equal(config.maxStrings, 200);
  assert.equal(config.batchSize, 10);
  assert.equal(config.concurrency, 1);
  assert.equal(config.requestTimeout, 120);
  assert.equal(config.batchDelay, 0);
});

test("buildConfig: dataDir comes from env only", () => {
  const { config } = buildConfig({ GLOT_DATA_DIR: "/x" }, { modelId: "m" });
  assert.equal(config.dataDir, "/x");
  assert.equal(config.glossaryDir, join("/x", "glossary"));
  assert.equal(config.configDir, join(homedir(), ".config", "glot-cli"));
});

test("buildConfig: sources report env, file or default per setting", () => {
  const { sources } = buildConfig(
    { GLOT_MODEL_ID: "env-model", GLOT_DATA_DIR: "/x" },
    { modelId: "file-model", batchSize: 4, lang: "ne_NP" },
  );
  assert.equal(sources.modelId, "env");
  assert.equal(sources.batchSize, "file");
  assert.equal(sources.lang, "file");
  assert.equal(sources.endpointUrl, "default");
  assert.equal(sources.concurrency, "default");
  assert.equal(sources.dataDir, "env");
});

test("buildConfig: empty env string counts as unset for sources", () => {
  const { sources } = buildConfig({ GLOT_MODEL_ID: "" }, { modelId: "file-model" });
  assert.equal(sources.modelId, "file");
});

test("buildConfig: dataDir source is default without GLOT_DATA_DIR", () => {
  const { sources } = buildConfig({}, {});
  assert.equal(sources.dataDir, "default");
});

// readConfigFile

test("readConfigFile: missing default path returns {}", () => {
  assert.deepEqual(readConfigFile(join(tmpdir(), "glot-no-such-dir", "config.toml"), false), {});
});

test("readConfigFile: missing GLOT_CONFIG path is a validation error", () => {
  assert.throws(
    () => readConfigFile(join(tmpdir(), "glot-no-such-dir", "config.toml"), true),
    validationError(/config file not found/),
  );
});

test("readConfigFile: valid file is mapped to config fields", () => {
  const path = tomlFile('endpoint_url = "http://localhost:11434/v1"\nmodel_id = "qwen"\nlang = "ne_NP"\nbatch_size = 10\nrequest_timeout = 0\n');
  assert.deepEqual(readConfigFile(path, true), {
    endpointUrl: "http://localhost:11434/v1",
    modelId: "qwen",
    lang: "ne_NP",
    batchSize: 10,
    requestTimeout: 0,
  });
});

test("readConfigFile: malformed TOML is a validation error with line info", () => {
  const path = tomlFile('model_id = "ok"\nbatch_size = \n');
  assert.throws(() => readConfigFile(path, true), validationError(/invalid TOML in .* at line 2, column \d+/));
});

test("readConfigFile: unknown key is a validation error naming the key", () => {
  const path = tomlFile('glossary_dir = "/g"\n');
  assert.throws(() => readConfigFile(path, true), validationError(/unknown key "glossary_dir"/));
});

test("readConfigFile: data_dir is rejected with a GLOT_DATA_DIR hint", () => {
  const path = tomlFile('data_dir = "/d"\n');
  assert.throws(() => readConfigFile(path, true), validationError(/data_dir.*GLOT_DATA_DIR/));
});

test("readConfigFile: wrong types, floats and out-of-range values are validation errors", () => {
  const cases: [string, RegExp][] = [
    ['batch_size = "10"', /batch_size must be an integer/],
    ["batch_size = 1.5", /batch_size must be an integer/],
    ["batch_size = 10.0", /batch_size must be an integer/],
    ["concurrency = 0", /concurrency must be >= 1/],
    ["max_strings = -1", /max_strings must be >= 0/],
    ["model_id = 5", /model_id must be a string/],
  ];
  for (const [content, pattern] of cases) {
    assert.throws(() => readConfigFile(tomlFile(content), true), validationError(pattern), content);
  }
});

test("readConfigFile: a directory is a runtime error", () => {
  const dir = mkdtempSync(join(tmpdir(), "glot-config-dir-"));
  mkdirSync(join(dir, "config.toml"));
  assert.throws(() => readConfigFile(join(dir, "config.toml"), false), GlotRuntimeError);
});

// api_key permission warning (POSIX only)

const posix = process.platform !== "win32";

test("readConfigFile: api_key in a group/world-readable file warns", { skip: !posix }, () => {
  const warnings: string[] = [];
  readConfigFile(tomlFile('api_key = "k"\n', 0o644), true, (m) => warnings.push(m));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /chmod 600/);
});

test("readConfigFile: api_key in a 0600 file does not warn", { skip: !posix }, () => {
  const warnings: string[] = [];
  readConfigFile(tomlFile('api_key = "k"\n', 0o600), true, (m) => warnings.push(m));
  assert.deepEqual(warnings, []);
});

test("readConfigFile: 0644 file without api_key does not warn", { skip: !posix }, () => {
  const warnings: string[] = [];
  readConfigFile(tomlFile('model_id = "m"\n', 0o644), true, (m) => warnings.push(m));
  assert.deepEqual(warnings, []);
});

// resolveConfigPath

test("resolveConfigPath: GLOT_CONFIG wins", () => {
  assert.equal(resolveConfigPath({ GLOT_CONFIG: "/etc/glot.toml" }), "/etc/glot.toml");
});

test("resolveConfigPath: GLOT_DATA_DIR does not change the path", () => {
  assert.equal(resolveConfigPath({ GLOT_DATA_DIR: "/x" }), join(homedir(), ".config", "glot-cli", "config.toml"));
});

// loadConfig

test("loadConfig: reports the resolved path and whether the file exists", () => {
  const path = tomlFile('model_id = "m"\n');
  const loaded = loadConfig({ GLOT_CONFIG: path });
  assert.equal(loaded.configPath, path);
  assert.equal(loaded.configFileFound, true);
  assert.equal(loaded.config.modelId, "m");
});

test("loadConfig: default path is reported when no config exists there", () => {
  const { configPath, configFileFound } = buildConfig({}, {}, "/home/u/.config/glot-cli/config.toml", false);
  assert.equal(configPath, "/home/u/.config/glot-cli/config.toml");
  assert.equal(configFileFound, false);
});
