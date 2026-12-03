import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEditorEdits, buildEditorView, findCoreMatches } from "../../src/core/operations/serveEditor.ts";
import { PoFile } from "../../src/core/po/poFile.ts";

const SAMPLE_PO = `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Hello"
msgstr ""

msgid "one item"
msgid_plural "%d items"
msgstr[0] ""
msgstr[1] ""

#~ msgid "gone"
#~ msgstr ""
`;

test("buildEditorView: skips header and obsolete entries, preserves order", () => {
  const pf = PoFile.parse(SAMPLE_PO);
  const rows = buildEditorView(pf);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.displayPos, 0);
  assert.equal(rows[0]!.entry.msgId, "Hello");
  assert.equal(rows[0]!.status, "untranslated");
  assert.equal(rows[1]!.entry.msgId, "one item");
});

test("applyEditorEdits: sets msgstr on a plain entry by display position", () => {
  const pf = PoFile.parse(SAMPLE_PO);
  const rows = buildEditorView(pf);
  applyEditorEdits(rows, { entry_0_msgstr: "नमस्ते" });
  assert.equal(rows[0]!.entry.msgStr, "नमस्ते");
});

test("applyEditorEdits: sets msgstr_plural entries by index", () => {
  const pf = PoFile.parse(SAMPLE_PO);
  const rows = buildEditorView(pf);
  applyEditorEdits(rows, {
    entry_1_msgstr_plural_0: "एक वस्तु",
    entry_1_msgstr_plural_1: "%d वस्तुहरू",
  });
  assert.equal(rows[1]!.entry.msgStrPlural[0], "एक वस्तु");
  assert.equal(rows[1]!.entry.msgStrPlural[1], "%d वस्तुहरू");
});

test("applyEditorEdits: ignores fields for unknown display positions", () => {
  const pf = PoFile.parse(SAMPLE_PO);
  const rows = buildEditorView(pf);
  assert.doesNotThrow(() => applyEditorEdits(rows, { entry_99_msgstr: "x" }));
});

test("findCoreMatches: collects distinct translations across contexts, ignoring ctxt", () => {
  const core = {
    Search: "खोज",
    "menu\x04Search": "खोजी गर्नुहोस्",
    "widget\x04Search": "खोज", // duplicate value — deduped
    Home: "गृहपृष्ठ",
  };
  assert.deepEqual(findCoreMatches(core, "Search"), [
    { value: "खोज", ctxt: "" },
    { value: "खोजी गर्नुहोस्", ctxt: "menu" },
  ]);
});

test("findCoreMatches: empty when nothing matches", () => {
  assert.deepEqual(findCoreMatches({ Hello: "नमस्ते" }, "World"), []);
});

test("findCoreMatches: skips plural (array) values instead of stringifying them", () => {
  const core = { Hello: "नमस्ते", "%d item": ["%d वस्तु", "%d वस्तुहरू"] };
  assert.deepEqual(findCoreMatches(core, "%d item"), []);
  assert.deepEqual(findCoreMatches(core, "Hello"), [{ value: "नमस्ते", ctxt: "" }]);
});

test("applyEditorEdits: editing a fuzzy entry clears its fuzzy flag", () => {
  const pf = PoFile.parse(`msgid ""
msgstr ""

#, fuzzy
msgid "Hello"
msgstr "पुरानो"
`);
  const rows = buildEditorView(pf);
  applyEditorEdits(rows, { entry_0_msgstr: "नमस्ते" });
  assert.deepEqual(pf.translatableEntries()[0]!.flags, []);
});

test("applyEditorEdits: an unchanged fuzzy entry keeps its fuzzy flag", () => {
  const pf = PoFile.parse(`msgid ""
msgstr ""

#, fuzzy
msgid "Hello"
msgstr "पुरानो"
`);
  const rows = buildEditorView(pf);
  applyEditorEdits(rows, { entry_0_msgstr: "पुरानो" });
  assert.deepEqual(pf.translatableEntries()[0]!.flags, ["fuzzy"]);
});

