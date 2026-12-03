import assert from "node:assert/strict";
import { test } from "node:test";
import { extractPlaceholders, placeholdersMatch } from "../../src/core/po/placeholders.ts";

test("extractPlaceholders: plain conversions get sequential argument indices", () => {
  assert.deepEqual(extractPlaceholders("Hi %s, you have %d items"), [
    { index: 1, specifier: "s" },
    { index: 2, specifier: "d" },
  ]);
});

test("extractPlaceholders: positional conversions keep their explicit index", () => {
  assert.deepEqual(extractPlaceholders("%1$s wrote %2$s"), [
    { index: 1, specifier: "s" },
    { index: 2, specifier: "s" },
  ]);
});

test("extractPlaceholders: width, precision and flag forms are one placeholder", () => {
  assert.deepEqual(extractPlaceholders("%-10.2f %05d %+d"), [
    { index: 1, specifier: "f" },
    { index: 2, specifier: "d" },
    { index: 3, specifier: "d" },
  ]);
});

test("extractPlaceholders: %% is a literal and consumes no argument", () => {
  assert.deepEqual(extractPlaceholders("100%% done: %s"), [{ index: 1, specifier: "s" }]);
});

test("extractPlaceholders: dynamic width consumes an extra argument", () => {
  assert.deepEqual(extractPlaceholders("%*s"), [
    { index: 1, specifier: "d" },
    { index: 2, specifier: "s" },
  ]);
});

test("extractPlaceholders: a lone percent in prose is not a conversion", () => {
  assert.deepEqual(extractPlaceholders("50% off"), []);
  assert.deepEqual(extractPlaceholders("100%"), []);
});

test("placeholdersMatch: identical placeholder sets match", () => {
  assert.equal(placeholdersMatch("Bye %s", "बिदा %s"), true);
});

test("placeholdersMatch: dropped placeholder does not match", () => {
  assert.equal(placeholdersMatch("Bye %s", "बिदा"), false);
});

test("placeholdersMatch: extra placeholder does not match", () => {
  assert.equal(placeholdersMatch("Bye", "बिदा %s"), false);
});

test("placeholdersMatch: reordered positional placeholders match", () => {
  assert.equal(placeholdersMatch("%1$s wrote %2$s", "%2$s wrote %1$s"), true);
});

test("placeholdersMatch: implicit and explicit positional forms match", () => {
  assert.equal(placeholdersMatch("%s and %d", "%1$s and %2$d"), true);
});

test("placeholdersMatch: mangled placeholder does not match", () => {
  assert.equal(placeholdersMatch("%s items", "%स items"), false);
});

test("placeholdersMatch: changed conversion type does not match", () => {
  assert.equal(placeholdersMatch("%d items", "%s वस्तु"), false);
});

test("placeholdersMatch: %% literal counts on both sides", () => {
  assert.equal(placeholdersMatch("100%% %s", "100%% %s"), true);
  assert.equal(placeholdersMatch("100%% %s", "100% %s"), false);
});
