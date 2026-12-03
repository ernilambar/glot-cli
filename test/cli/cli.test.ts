import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runCli } from "../../src/cli/cli.ts";
import type { GlotConfig } from "../../src/core/config.ts";
import { exitDeps } from "../../src/cli/exit.ts";
import { deps } from "../../src/core/deps.ts";
import { GlotRuntimeError, GlotValidationError } from "../../src/core/errors.ts";
import { handleError } from "../../src/cli/exit.ts";

class ExitSentinel extends Error {
  code: number;
  constructor(code: number) {
    super(`exit:${code}`);
    this.code = code;
  }
}

function mockExit(t: import("node:test").TestContext): number[] {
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

function baseConfig(overrides: Partial<GlotConfig> = {}): GlotConfig {
  return {
    endpointUrl: "",
    modelId: "",
    apiKey: "",
    lang: "",
    dataDir: "",
    configDir: "",
    glossaryDir: "",
    promptsDir: "",
    coreDir: "",
    translationsDir: "",
    maxStrings: 200,
    batchSize: 10,
    concurrency: 1,
    requestTimeout: 0,
    batchDelay: 0,
    debug: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// handleError: exit-code mapping (GlotValidationError -> 2, GlotRuntimeError -> 1)
// ---------------------------------------------------------------------------

test("handleError: GlotValidationError maps to exit code 2", (t) => {
  const codes = mockExit(t);
  assert.throws(() => handleError(new GlotValidationError("bad input")), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("handleError: GlotRuntimeError maps to exit code 1", (t) => {
  const codes = mockExit(t);
  assert.throws(() => handleError(new GlotRuntimeError("io failed")), ExitSentinel);
  assert.deepEqual(codes, [1]);
});

test("handleError: debug flag appends detail for GlotRuntimeError", (t) => {
  mockExit(t);
  let written = "";
  const original = process.stderr.write.bind(process.stderr);
  t.mock.method(process.stderr, "write", (chunk: string) => {
    written += chunk;
    return true;
  });
  t.after(() => {
    process.stderr.write = original;
  });
  assert.throws(() => handleError(new GlotRuntimeError("io failed", "detail here"), true), ExitSentinel);
  assert.match(written, /io failed \(detail here\)/);
});

// ---------------------------------------------------------------------------
// runCli: arg-parsing-layer failures -> exit code 2
// ---------------------------------------------------------------------------

test("runCli: unknown command exits 2", async (t) => {
  const codes = mockExit(t);
  await assert.rejects(() => runCli(["foobar"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("runCli: missing positional file exits 2", async (t) => {
  const codes = mockExit(t);
  await assert.rejects(() => runCli(["translate"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("runCli: translate without --lang and no GLOT_LANG exits 2", async (t) => {
  const codes = mockExit(t);
  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, 'msgid ""\nmsgstr ""\n');
  await assert.rejects(() => runCli(["translate", p], baseConfig({ lang: "" })), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("runCli: review with invalid --format choice exits 2", async (t) => {
  const codes = mockExit(t);
  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.pot");
  writeFileSync(p, 'msgid ""\nmsgstr ""\n');
  await assert.rejects(() => runCli(["review", p, "--format", "bogus"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("runCli: glossary with no subcommand exits 2", async (t) => {
  const codes = mockExit(t);
  await assert.rejects(() => runCli(["glossary"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("runCli: translations with no subcommand exits 2", async (t) => {
  const codes = mockExit(t);
  await assert.rejects(() => runCli(["translations"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("runCli: glossary pull without locale exits 2 with a clear message", async (t) => {
  const codes = mockExit(t);
  let stderr = "";
  t.mock.method(process.stderr, "write", (chunk: string) => {
    stderr += chunk;
    return true;
  });
  await assert.rejects(() => runCli(["glossary", "pull"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
  assert.match(stderr, /locale is required/);
});

test("runCli: core pull without locale exits 2 with a clear message", async (t) => {
  const codes = mockExit(t);
  let stderr = "";
  t.mock.method(process.stderr, "write", (chunk: string) => {
    stderr += chunk;
    return true;
  });
  await assert.rejects(() => runCli(["core", "pull"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
  assert.match(stderr, /locale is required/);
});

test("runCli: translations import without --lang exits 2 with a clear message", async (t) => {
  const codes = mockExit(t);
  let stderr = "";
  t.mock.method(process.stderr, "write", (chunk: string) => {
    stderr += chunk;
    return true;
  });
  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "a.po");
  writeFileSync(p, 'msgid ""\nmsgstr ""\n');
  await assert.rejects(() => runCli(["translations", "import", p], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
  assert.match(stderr, /--lang is required/);
});

test("runCli: translations import without files exits 2 with a clear message", async (t) => {
  const codes = mockExit(t);
  let stderr = "";
  t.mock.method(process.stderr, "write", (chunk: string) => {
    stderr += chunk;
    return true;
  });
  const config = baseConfig({ translationsDir: mkdtempSync(join(tmpdir(), "glot-translations-")) });
  await assert.rejects(() => runCli(["translations", "import", "--lang", "ne_NP"], config), ExitSentinel);
  assert.deepEqual(codes, [2]);
  assert.match(stderr, /at least one file or directory is required/);
});

// ---------------------------------------------------------------------------
// runCli: business-logic failures surfaced through a command -> exit 2 (GlotValidationError)
// ---------------------------------------------------------------------------

test("runCli: status on a missing file exits 2", async (t) => {
  const codes = mockExit(t);
  await assert.rejects(() => runCli(["status", "/no/such/file.po"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

// ---------------------------------------------------------------------------
// runCli: successful command path prints expected output, no exit call
// ---------------------------------------------------------------------------

test("runCli: status on a real file prints counts and does not exit", async (t) => {
  mockExit(t); // fail loudly if exit() is unexpectedly called
  let written = "";
  t.mock.method(process.stdout, "write", (chunk: string) => {
    written += chunk;
    return true;
  });

  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(
    p,
    `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Hello"
msgstr "नमस्ते"
`,
  );

  await runCli(["status", p], baseConfig());
  assert.match(written, /Total\s+1/);
  assert.match(written, /Translated\s+1/);
});

test("runCli: translations import writes the cache and translations list reads it back", async (t) => {
  mockExit(t); // fail loudly if exit() is unexpectedly called
  let written = "";
  t.mock.method(process.stdout, "write", (chunk: string) => {
    written += chunk;
    return true;
  });

  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "a.po");
  writeFileSync(
    p,
    `msgid ""
msgstr ""

msgid "Hello"
msgstr "नमस्ते"
`,
  );

  const config = baseConfig({ translationsDir: mkdtempSync(join(tmpdir(), "glot-translations-")) });
  await runCli(["translations", "import", p, "--lang", "ne_NP"], config);
  assert.match(written, /Saved 1 entries/);

  written = "";
  await runCli(["translations", "list"], config);
  assert.match(written, /ne_NP/);
});

// ---------------------------------------------------------------------------
// runCli: partial AI failures exit 1, after saving what succeeded
// ---------------------------------------------------------------------------

function aiConfig(overrides: Partial<GlotConfig> = {}): GlotConfig {
  return baseConfig({
    endpointUrl: "http://fake",
    modelId: "m",
    glossaryDir: mkdtempSync(join(tmpdir(), "glot-glossary-")),
    promptsDir: mkdtempSync(join(tmpdir(), "glot-prompts-")),
    coreDir: mkdtempSync(join(tmpdir(), "glot-core-")),
    translationsDir: mkdtempSync(join(tmpdir(), "glot-translations-")),
    ...overrides,
  });
}

const TWO_STRINGS_PO = `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Hello"
msgstr ""

msgid "World"
msgstr ""
`;

test("runCli: translate exits 1 when a string fails, file still saved with successes", async (t) => {
  const codes = mockExit(t);
  t.mock.method(process.stdout, "write", () => true);

  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = async () => ({ content: `{"1": "नमस्ते"}`, usage: null });

  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, TWO_STRINGS_PO);

  await assert.rejects(() => runCli(["translate", p, "--lang", "ne_NP"], aiConfig()), ExitSentinel);
  assert.deepEqual(codes, [1]);
  assert.match(readFileSync(p, "utf8"), /msgstr "नमस्ते"/);
});

test("runCli: translate does not exit when every string succeeds", async (t) => {
  mockExit(t); // fail loudly if exit() is unexpectedly called
  t.mock.method(process.stdout, "write", () => true);

  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = async () => ({ content: `{"1": "नमस्ते", "2": "संसार"}`, usage: null });

  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, TWO_STRINGS_PO);

  await runCli(["translate", p, "--lang", "ne_NP"], aiConfig());
  assert.match(readFileSync(p, "utf8"), /msgstr "संसार"/);
});

test("runCli: review exits 1 when an AI batch fails, report still printed", async (t) => {
  const codes = mockExit(t);
  let written = "";
  t.mock.method(process.stdout, "write", (chunk: string) => {
    written += chunk;
    return true;
  });
  t.mock.method(process.stderr, "write", () => true);

  const original = deps.callAI;
  t.after(() => {
    deps.callAI = original;
  });
  deps.callAI = async () => {
    throw new GlotRuntimeError("endpoint down");
  };

  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, TWO_STRINGS_PO);

  await assert.rejects(() => runCli(["review", p, "--format", "json"], aiConfig()), ExitSentinel);
  assert.deepEqual(codes, [1]);
  assert.match(written, /\[\]/);
});

// ---------------------------------------------------------------------------
// runCli: strict integer flags
// ---------------------------------------------------------------------------

test("runCli: translate --limit abc exits 2", async (t) => {
  const codes = mockExit(t);
  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, 'msgid ""\nmsgstr ""\n');
  await assert.rejects(
    () => runCli(["translate", p, "--lang", "ne_NP", "--limit", "abc"], baseConfig()),
    ExitSentinel,
  );
  assert.deepEqual(codes, [2]);
});

test("runCli: translate --limit -1 exits 2", async (t) => {
  const codes = mockExit(t);
  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, 'msgid ""\nmsgstr ""\n');
  await assert.rejects(
    () => runCli(["translate", p, "--lang", "ne_NP", "--limit=-1"], baseConfig()),
    ExitSentinel,
  );
  assert.deepEqual(codes, [2]);
});

test("runCli: browse --port abc exits 2", async (t) => {
  const codes = mockExit(t);
  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, 'msgid ""\nmsgstr ""\n');
  await assert.rejects(() => runCli(["browse", p, "--port", "abc"], baseConfig()), ExitSentinel);
  assert.deepEqual(codes, [2]);
});

test("runCli: serve --port abc exits 2", async (t) => {
  const codes = mockExit(t);
  await assert.rejects(
    () => runCli(["serve", "--port", "abc"], baseConfig({ configDir: mkdtempSync(join(tmpdir(), "glot-config-")) })),
    ExitSentinel,
  );
  assert.deepEqual(codes, [2]);
});

test("runCli: global --debug is accepted by commands that do not define it", async (t) => {
  mockExit(t); // fail loudly if exit() is unexpectedly called
  let written = "";
  t.mock.method(process.stdout, "write", (chunk: string) => {
    written += chunk;
    return true;
  });

  const dir = mkdtempSync(join(tmpdir(), "glot-po-"));
  const p = join(dir, "test.po");
  writeFileSync(p, 'msgid ""\nmsgstr ""\n\nmsgid "Hello"\nmsgstr "नमस्ते"\n');

  await runCli(["status", p, "--debug"], baseConfig());
  assert.match(written, /Total\s+1/);
});
