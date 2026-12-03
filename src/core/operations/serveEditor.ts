import { clearFuzzy, isFuzzy, isTranslated } from "../po/entry.ts";
import type { PoFile } from "../po/poFile.ts";
import type { Entry } from "../po/types.ts";

export type EntryStatus = "translated" | "untranslated" | "fuzzy";

export interface EditorRow {
  displayPos: number;
  entry: Entry;
  status: EntryStatus;
  // Approved translations for this row's msgid, pulled from the core cache —
  // attached by the caller (buildEditorView leaves this unset), since it
  // needs config/lang that buildEditorView doesn't take.
  coreMatches?: CoreMatch[];
}

export interface CoreMatch {
  value: string;
  ctxt: string;
}

function entryStatus(e: Entry): EntryStatus {
  if (isFuzzy(e)) {
    return "fuzzy";
  }
  return isTranslated(e) ? "translated" : "untranslated";
}

export function buildEditorView(pf: PoFile): EditorRow[] {
  return pf.translatableEntries().map((entry, displayPos) => ({
    displayPos,
    entry,
    status: entryStatus(entry),
  }));
}

// Core-cache keys are "ctxt\x04msgid" or bare "msgid" (see coreCacheKey). A
// single msgid can carry several distinct approved translations across
// WordPress core's catalogs when the same English string is used under
// different contexts — this surfaces all of them, ignoring ctxt, so the
// editor can show every officially-approved candidate for a row.
export function findCoreMatches(core: Record<string, string | string[]>, msgId: string): CoreMatch[] {
  const seen = new Set<string>();
  const out: CoreMatch[] = [];
  for (const [key, value] of Object.entries(core)) {
    if (Array.isArray(value)) {
      continue;
    }
    const sep = key.indexOf("\x04");
    const keyMsgId = sep === -1 ? key : key.slice(sep + 1);
    const ctxt = sep === -1 ? "" : key.slice(0, sep);
    if (keyMsgId === msgId && value !== "" && !seen.has(value)) {
      seen.add(value);
      out.push({ value, ctxt });
    }
  }
  return out;
}

const PLAIN_FIELD_RE = /^entry_(\d+)_msgstr$/;
const PLURAL_FIELD_RE = /^entry_(\d+)_msgstr_plural_(\d+)$/;

export function applyEditorEdits(rows: EditorRow[], posted: Record<string, string>): void {
  const byPos = new Map(rows.map((r) => [r.displayPos, r.entry]));

  for (const [key, value] of Object.entries(posted)) {
    const plural = key.match(PLURAL_FIELD_RE);
    if (plural) {
      const entry = byPos.get(Number(plural[1]));
      if (entry && entry.msgIdPlural !== "") {
        const index = Number(plural[2]);
        if (entry.msgStrPlural[index] !== value) {
          entry.msgStrPlural[index] = value;
          clearFuzzy(entry);
        }
      }
      continue;
    }
    const plain = key.match(PLAIN_FIELD_RE);
    if (plain) {
      const entry = byPos.get(Number(plain[1]));
      if (entry && entry.msgIdPlural === "" && entry.msgStr !== value) {
        entry.msgStr = value;
        clearFuzzy(entry);
      }
    }
  }
}
