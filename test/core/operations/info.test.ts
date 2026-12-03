import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import type { GlotConfig } from "../../../src/core/config.ts";
import { deps } from "../../../src/core/deps.ts";
import { GlotRuntimeError } from "../../../src/core/errors.ts";
import { runInfo, sanitizeEndpoint } from "../../../src/core/operations/info.ts";

function baseConfig(overrides: Partial<GlotConfig> = {}): GlotConfig {
  return {
    endpointUrl: "http://localhost:11434/v1",
    modelId: "qwen2.5:14b",
    apiKey: "",
    lang: "ne_NP",
    dataDir: "/tmp/glot-data",
    configDir: "/tmp/glot-config",
    glossaryDir: "",
    promptsDir: "",
    coreDir: "",
    translationsDir: "",
    maxStrings: 200,
    batchSize: 10,
    concurrency: 1,
    requestTimeout: 120,
    batchDelay: 0,
    debug: false,
    ...overrides,
  };
}

function mockCallAI(t: TestContext, fn: typeof deps.callAI): void {
  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = fn;
}

test("runInfo: success reports ok, latency and usage", async (t) => {
  mockCallAI(t, async () => ({
    content: "OK",
    usage: { promptTokens: 14, completionTokens: 2, totalTokens: 16 },
  }));
  const result = await runInfo(baseConfig());
  assert.ok("ok" in result.ai && result.ai.ok);
  assert.ok(result.ai.latencyMs >= 0);
  assert.deepEqual(result.ai.usage, { promptTokens: 14, completionTokens: 2, totalTokens: 16 });
});

test("runInfo: null usage passes through as null", async (t) => {
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  const result = await runInfo(baseConfig());
  assert.ok("ok" in result.ai && result.ai.ok);
  assert.equal(result.ai.usage, null);
});

test("runInfo: callAI sends the probe prompt with temperature 0", async (t) => {
  let seen: { prompt: string; system: string; temperature: number } | undefined;
  mockCallAI(t, async (_config, prompt, systemPrompt, temperature) => {
    seen = { prompt, system: systemPrompt, temperature };
    return { content: "OK", usage: null };
  });
  await runInfo(baseConfig());
  assert.deepEqual(seen, { prompt: "Reply with OK", system: "", temperature: 0 });
});

test("runInfo: GlotRuntimeError becomes ok:false with the same message", async (t) => {
  mockCallAI(t, async () => {
    throw new GlotRuntimeError("could not reach AI endpoint", "ECONNREFUSED");
  });
  const result = await runInfo(baseConfig());
  assert.ok("ok" in result.ai && !result.ai.ok);
  assert.equal(result.ai.error.message, "could not reach AI endpoint");
});

test("runInfo: missing endpoint is skipped and callAI is not called", async (t) => {
  let called = false;
  mockCallAI(t, async () => {
    called = true;
    return { content: "OK", usage: null };
  });
  const result = await runInfo(baseConfig({ endpointUrl: "" }));
  assert.deepEqual(result.ai, { skipped: "GLOT_ENDPOINT_URL not set" });
  assert.equal(called, false);
});

test("runInfo: missing model is skipped and callAI is not called", async (t) => {
  let called = false;
  mockCallAI(t, async () => {
    called = true;
    return { content: "OK", usage: null };
  });
  const result = await runInfo(baseConfig({ modelId: "" }));
  assert.deepEqual(result.ai, { skipped: "GLOT_MODEL_ID not set" });
  assert.equal(called, false);
});

test("runInfo: summary mirrors config, apiKeySet without the key", async () => {
  const result = await runInfo(baseConfig({ endpointUrl: "", apiKey: "secret-key" }));
  assert.equal(result.summary.apiKeySet, true);
  assert.equal(result.summary.modelId, "qwen2.5:14b");
  assert.equal(result.summary.lang, "ne_NP");
  assert.equal(result.summary.dataDir, "/tmp/glot-data");
  assert.equal(result.summary.requestTimeout, 120);
  assert.ok(!JSON.stringify(result.summary).includes("secret-key"));
});

test("sanitizeEndpoint: strips userinfo and query string", () => {
  assert.equal(sanitizeEndpoint("https://u:p@host/v1?api-key=x"), "https://host/v1");
});

test("sanitizeEndpoint: keeps a plain base URL", () => {
  assert.equal(sanitizeEndpoint("http://localhost:11434/v1"), "http://localhost:11434/v1");
});

test("sanitizeEndpoint: empty stays empty", () => {
  assert.equal(sanitizeEndpoint(""), "");
});
