// PHP printf placeholder extraction and comparison.
//
// Only printf-style conversions are validated (%s, %d, %1$s, %%, width and
// precision forms). HTML tags, {{template}} variables and shortcodes are out
// of scope. A lone percent in prose ("50% off") is not a conversion: the
// space flag is deliberately unsupported so "% o" reads as a literal percent.

const SPECIFIERS = "bcdeEfFgGhHosuxX";

export interface Placeholder {
  // 1-based printf argument index this conversion consumes.
  index: number;
  // Conversion specifier, e.g. "s", "d", "f".
  specifier: string;
}

interface Scanned {
  placeholders: Placeholder[];
  // Number of "%%" tokens: literal percent signs that consume no argument
  // but must survive translation (they render as one "%").
  literalPercents: number;
  // Arguments consumed by this conversion (dynamic width/precision included).
  consumed: number;
  // Position after the conversion; start + 1 when it was a literal "%".
  end: number;
}

function scanConversion(s: string, start: number, next: number): Scanned {
  let i = start + 1;

  if (s[i] === "%") {
    return { placeholders: [], literalPercents: 1, consumed: 0, end: i + 1 };
  }

  const before = next;
  const placeholders: Placeholder[] = [];

  let argnum: number | undefined;
  const arg = /^(\d+)\$/.exec(s.slice(i));
  if (arg) {
    argnum = Number(arg[1]);
    i += arg[0].length;
  }

  // Flags: -, +, 0, 'x (padding character).
  for (;;) {
    const c = s[i];
    if (c === "-" || c === "+" || c === "0") {
      i++;
      continue;
    }
    if (c === "'" && s[i + 1] !== undefined) {
      i += 2;
      continue;
    }
    break;
  }

  // Width: digits, or * (optionally *N$) which consumes an integer argument.
  if (s[i] === "*") {
    i++;
    const w = /^(\d+)\$/.exec(s.slice(i));
    if (w) {
      i += w[0].length;
      placeholders.push({ index: Number(w[1]), specifier: "d" });
    } else {
      placeholders.push({ index: next, specifier: "d" });
      next++;
    }
  } else {
    while (s[i] !== undefined && s[i] >= "0" && s[i] <= "9") {
      i++;
    }
  }

  // Precision: .digits or .* (optionally .*N$), same argument rules.
  if (s[i] === ".") {
    i++;
    if (s[i] === "*") {
      i++;
      const p = /^(\d+)\$/.exec(s.slice(i));
      if (p) {
        i += p[0].length;
        placeholders.push({ index: Number(p[1]), specifier: "d" });
      } else {
        placeholders.push({ index: next, specifier: "d" });
        next++;
      }
    } else {
      while (s[i] !== undefined && s[i] >= "0" && s[i] <= "9") {
        i++;
      }
    }
  }

  const spec = s[i];
  if (spec !== undefined && SPECIFIERS.includes(spec)) {
    placeholders.push({ index: argnum ?? next, specifier: spec });
    const conversionConsumed = argnum === undefined ? 1 : 0;
    return { placeholders, literalPercents: 0, consumed: next - before + conversionConsumed, end: i + 1 };
  }

  return { placeholders: [], literalPercents: 0, consumed: 0, end: start + 1 };
}

interface Summary {
  placeholders: Placeholder[];
  literalPercents: number;
}

function summarize(s: string): Summary {
  const placeholders: Placeholder[] = [];
  let literalPercents = 0;
  let next = 1;
  let i = 0;
  while (i < s.length) {
    if (s[i] !== "%") {
      i++;
      continue;
    }
    const scanned = scanConversion(s, i, next);
    next += scanned.consumed;
    placeholders.push(...scanned.placeholders);
    literalPercents += scanned.literalPercents;
    i = scanned.end;
  }
  return { placeholders, literalPercents };
}

export function extractPlaceholders(s: string): Placeholder[] {
  return summarize(s).placeholders;
}

function key(p: Placeholder): string {
  return `${p.index}\x00${p.specifier}`;
}

// True when both strings carry the same multiset of (argument index,
// specifier) conversions and the same number of "%%" literals. Explicit and
// implicit positional forms compare equal (%s ≡ %1$s), and reordering is
// allowed as long as every argument and its conversion type survive.
export function placeholdersMatch(source: string, translation: string): boolean {
  const a = summarize(source);
  const b = summarize(translation);
  if (a.literalPercents !== b.literalPercents) {
    return false;
  }
  const ka = a.placeholders.map(key).sort();
  const kb = b.placeholders.map(key).sort();
  return ka.length === kb.length && ka.every((v, i) => v === kb[i]);
}

// A plural form may legitimately follow either source: form 0 often mirrors
// the singular ("%d comment"), while other forms mirror the plural. Strict
// comparison against only one of them would reject valid translations (a
// singular "%d" in form 0, or a plural-only "%d" elsewhere).
export function pluralFormValid(singular: string, plural: string, form: string): boolean {
  return placeholdersMatch(singular, form) || placeholdersMatch(plural, form);
}
