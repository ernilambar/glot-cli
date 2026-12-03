import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfigFromEnv, parseIntSetting } from "../../src/cli/env.ts";
import { GlotValidationError } from "../../src/core/errors.ts";

test("loadConfigFromEnv: non-integer value is a validation error naming the variable", () => {
  assert.throws(
    () => loadConfigFromEnv({ GLOT_BATCH_SIZE: "abc" }),
    (err: unknown) => err instanceof GlotValidationError && /GLOT_BATCH_SIZE/.test(err.message),
  );
});

test("loadConfigFromEnv: value below minimum is a validation error", () => {
  assert.throws(
    () => loadConfigFromEnv({ GLOT_CONCURRENCY: "0" }),
    (err: unknown) => err instanceof GlotValidationError && /GLOT_CONCURRENCY must be >= 1/.test(err.message),
  );
});

test("loadConfigFromEnv: empty integer env var is unset and uses the default", () => {
  const config = loadConfigFromEnv({ GLOT_BATCH_SIZE: "" });
  assert.equal(config.batchSize, 10);
});

test("loadConfigFromEnv: valid values are parsed", () => {
  const config = loadConfigFromEnv({
    GLOT_MAX_STRINGS: "0",
    GLOT_BATCH_SIZE: "5",
    GLOT_CONCURRENCY: "3",
    GLOT_REQUEST_TIMEOUT: "0",
    GLOT_BATCH_DELAY: "2",
  });
  assert.equal(config.maxStrings, 0);
  assert.equal(config.batchSize, 5);
  assert.equal(config.concurrency, 3);
  assert.equal(config.requestTimeout, 0);
  assert.equal(config.batchDelay, 2);
});

test("loadConfigFromEnv: empty string env vars are unset", () => {
  const config = loadConfigFromEnv({ GLOT_ENDPOINT_URL: "", GLOT_MODEL_ID: "", GLOT_LANG: "" });
  assert.equal(config.endpointUrl, "");
  assert.equal(config.modelId, "");
  assert.equal(config.lang, "");
});

test("parseIntSetting: rejects floats, exponents, whitespace and negatives below min", () => {
  for (const value of ["1.5", "1e3", " 10", "10 ", "0x10", "-1"]) {
    assert.throws(() => parseIntSetting("GLOT_X", value, 1, 0), GlotValidationError, value);
  }
});
