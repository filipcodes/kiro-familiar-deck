// Feature: dev-setup, Property 7: Devlog append preserves prior content and adds one valid entry. **Validates: Requirements 16.4, 16.5, 16.6**
import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import {
  appendEntry,
  parseEntry,
  serializeEntry,
  type DevlogEntry,
  type SpecProgress,
} from "./devlog.ts";

// Characters that JSON must escape or that split lines in some readers.
const TRICKY_CHARS = ["\n", "\r", "\r\n", '"', "\\", "\u{2028}", "\u{2029}", "\t", "\0", "{", "}"];

// Any code point, mixed with the tricky characters above.
const text: fc.Arbitrary<string> = fc.string({
  unit: fc.oneof(fc.constantFrom(...TRICKY_CHARS), fc.string({ unit: "binary", maxLength: 1 })),
  maxLength: 24,
});

const timestamp: fc.Arbitrary<string> = fc
  .date({
    min: new Date("2000-01-01T00:00:00.000Z"),
    max: new Date("2099-12-31T23:59:59.999Z"),
    noInvalidDate: true,
  })
  .map((date) => date.toISOString());

// Plain prototypes, as `buildEntry` and `JSON.parse` produce; fast-check defaults to null ones.
const progress: fc.Arbitrary<SpecProgress> = fc.record(
  { completed: fc.maxSafeNat(), total: fc.maxSafeNat() },
  { noNullPrototype: true },
);

// Spec names include keys that clash with `Object.prototype`.
const specName: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom("__proto__", "constructor", "toString", "hasOwnProperty", "dev-setup"),
  text,
);

// `Object.fromEntries` keeps `__proto__` as an own key, as `specProgress` does.
const specProgressMap: fc.Arbitrary<Record<string, SpecProgress>> = fc
  .uniqueArray(fc.tuple(specName, progress), { selector: ([name]) => name, maxLength: 5 })
  .map((pairs) => Object.fromEntries(pairs));

const entry: fc.Arbitrary<DevlogEntry> = fc.record(
  {
    ts: timestamp,
    session_id: text,
    files_changed: fc.array(text, { maxLength: 5 }),
    spec_progress: specProgressMap,
  },
  { noNullPrototype: true },
);

// Existing JSONL lines joined with LF or CRLF, with or without a final line break.
const jsonlPrior: fc.Arbitrary<string> = fc
  .record({
    lines: fc.array(entry.map(serializeEntry), { minLength: 1, maxLength: 3 }),
    eol: fc.constantFrom("\n", "\r\n"),
    trailing: fc.boolean(),
  })
  .map(({ lines, eol, trailing }) => lines.join(eol) + (trailing ? eol : ""));

const prior: fc.Arbitrary<string | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant(""),
  text,
  text.map((content) => `${content}\n`),
  jsonlPrior,
);

function expectedSeparator(base: string): string {
  return base === "" || base.endsWith("\n") ? "" : "\n";
}

// Vitest compares own `constructor` keys by reference, so spec_progress is compared as entries.
function assertSameEntry(parsed: DevlogEntry | null, added: DevlogEntry): void {
  expect(parsed).not.toBeNull();
  expect(Object.keys(parsed ?? {})).toStrictEqual([
    "ts",
    "session_id",
    "files_changed",
    "spec_progress",
  ]);
  expect(parsed?.ts).toBe(added.ts);
  expect(parsed?.session_id).toBe(added.session_id);
  expect(parsed?.files_changed).toStrictEqual(added.files_changed);
  expect(Object.entries(parsed?.spec_progress ?? {})).toStrictEqual(
    Object.entries(added.spec_progress),
  );
}

function assertAppended(before: string | undefined, added: DevlogEntry): void {
  const base = before ?? "";
  const separator = expectedSeparator(base);
  const result = appendEntry(before, added);
  expect(result.startsWith(base)).toBe(true);
  expect(result.slice(base.length, base.length + separator.length)).toBe(separator);
  const rest = result.slice(base.length + separator.length);
  expect(rest.endsWith("\n")).toBe(true);
  const line = rest.slice(0, -1);
  expect(line).not.toMatch(/[\n\r]/u);
  assertSameEntry(parseEntry(line), added);
}

describe("Feature: dev-setup, Property 7: Devlog append preserves prior content and adds one valid entry", () => {
  test.prop([prior, entry])(
    "keeps prior content, adds a newline only when missing, then exactly one valid line",
    (before, added) => {
      assertAppended(before, added);
    },
  );
});
