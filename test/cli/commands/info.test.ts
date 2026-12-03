import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { runInfoCommand } from "../../../src/cli/commands/info.ts";
import { exitDeps } from "../../../src/cli/exit.ts";
import type { GlotConfig } from "../../../src/core/config.ts";
import { deps } from "../../../src/core/deps.ts";
import { GlotRuntimeError } from "../../../src/core/errors.ts";

class ExitSentinel extends Error {
  code: number;
  constructor(code: number) {
    super(`exit:${code}`);
    this.code = code;
  }
}

function mockExit(t: TestContext): number[] {
  const codes: number[] = [];
  const original = exitDeps.exit;
  t.after(() => {
    exitDeps.exit = original;
  });
  exitDeps.exit = ((code: number) => {
    codes.push(code);
    throw new ExitSentinel(code);
  }) as typeof exitDeps.exit;
  return codes;
}

function captureStdout(t: TestContext): { value: () => string } {
  let written = "";
  t.mock.method(process.stdout, "write", (chunk: string) => {
    written += chunk;
    return true;
  });
  return { value: () => written };
}

function captureStderr(t: TestContext): { value: () => string } {
  let written = "";
  t.mock.method(process.stderr, "write", (chunk: string) => {
    written += chunk;
    return true;
  });
  return { value: () => written };
}

function mockCallAI(t: TestContext, fn: typeof deps.callAI): void {
  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = fn;
}

function baseConfig(overrides: Partial<GlotConfig> = {}): GlotConfig {
  return {
    endpointUrl: "http://localhost:11434/v1",
    modelId: "qwen2.5:14b",
    apiKey: "",
    lang: "",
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

test("runInfoCommand: success prints block then OK line with latency and tokens", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({
    content: "OK",
    usage: { promptTokens: 14, completionTokens: 2, totalTokens: 16 },
  }));
  await runInfoCommand(baseConfig(), false);
  const text = out.value();
  assert.match(text, /^Version /);
  assert.match(text, /Endpoint \s+http:\/\/localhost:11434\/v1/);
  assert.match(text, /Model \s+qwen2\.5:14b/);
  assert.match(text, /API key \s+not set/);
  assert.match(text, /Limits \s+max 200 · batch 10 · concurrency 1 · timeout 120s · delay 0s/);
  assert.match(text, /AI connection \s+OK \(\d+\.\d\ds\) · 14 prompt \/ 2 completion tokens/);
});

test("runInfoCommand: usage null omits the tokens suffix", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await runInfoCommand(baseConfig(), false);
  assert.match(out.value(), /AI connection \s+OK \(\d+\.\d\ds\)\n/);
  assert.doesNotMatch(out.value(), /tokens/);
});

test("runInfoCommand: AI error prints block first, then exits 1", async (t) => {
  const codes = mockExit(t);
  const out = captureStdout(t);
  const err = captureStderr(t);
  mockCallAI(t, async () => {
    throw new GlotRuntimeError("could not reach AI endpoint");
  });
  await assert.rejects(() => runInfoCommand(baseConfig(), false), ExitSentinel);
  assert.deepEqual(codes, [1]);
  assert.match(out.value(), /^Version /);
  assert.match(err.value(), /could not reach AI endpoint/);
});

test("runInfoCommand: missing endpoint prints block, then exits 2", async (t) => {
  const codes = mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await assert.rejects(() => runInfoCommand(baseConfig({ endpointUrl: "" }), false), ExitSentinel);
  assert.deepEqual(codes, [2]);
  assert.match(out.value(), /^Version /);
  assert.match(out.value(), /AI connection \s+skipped \(GLOT_ENDPOINT_URL not set\)/);
});

test("runInfoCommand: API key value never appears in output", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await runInfoCommand(baseConfig({ apiKey: "super-secret" }), false);
  assert.match(out.value(), /API key \s+set/);
  assert.doesNotMatch(out.value(), /super-secret/);
});

test("runInfoCommand: env- and file-sourced values are tagged, defaults are not", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await runInfoCommand(baseConfig(), false, {
    endpointUrl: "env",
    modelId: "file",
    apiKey: "env",
    lang: "default",
    dataDir: "env",
    batchSize: "file",
    concurrency: "default",
  });
  const text = out.value();
  assert.match(text, /Endpoint \s+http:\/\/localhost:11434\/v1 {2}\(env\)/);
  assert.match(text, /Model \s+qwen2\.5:14b {2}\(file\)/);
  assert.match(text, /API key \s+not set {2}\(env\)/);
  assert.match(text, /Default lang \s+not set\n/);
  assert.match(text, /Data dir \s+\/tmp\/glot-data {2}\(env\)/);
  assert.match(text, /batch 10 {2}\(file\)/);
  assert.match(text, /concurrency 1(?!\s+\()/);
});

test("runInfoCommand: no sources renders the plain block", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await runInfoCommand(baseConfig(), false);
  assert.doesNotMatch(out.value(), /\(env\)|\(file\)|\(default\)/);
});

test("runInfoCommand: config file path is shown with its presence", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await runInfoCommand(baseConfig(), false, {}, "/home/u/.config/glot-cli/config.toml", true);
  assert.match(out.value(), /Config \s+\/home\/u\/\.config\/glot-cli\/config\.toml \(found\)/);
});

test("runInfoCommand: missing config file is marked not found", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await runInfoCommand(baseConfig(), false, {}, "/home/u/.config/glot-cli/config.toml", false);
  assert.match(out.value(), /Config \s+\/home\/u\/\.config\/glot-cli\/config\.toml \(not found\)/);
});

test("runInfoCommand: no config path omits the Config row", async (t) => {
  mockExit(t);
  const out = captureStdout(t);
  mockCallAI(t, async () => ({ content: "OK", usage: null }));
  await runInfoCommand(baseConfig(), false);
  assert.doesNotMatch(out.value(), /^Config /m);
});
