import { fc } from "@fast-check/vitest";
import type { HookTrigger } from "../lib/run-hook.ts";
import { COMMON_EVENT_FIELDS, REQUIRED_EVENT_FIELDS, type RawEvent } from "../lib/stdin.ts";

/** Every hook trigger name, for generating `hook_event_name` values. */
export const HOOK_TRIGGERS = [
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "SessionStart",
  "Stop",
  "SubagentStop",
  "UserPromptSubmit",
  "PreTaskExec",
  "PostTaskExec",
  "PreCompact",
  "PostCompact",
  "PostFileCreate",
  "PostFileSave",
  "PostFileDelete",
] as const satisfies readonly HookTrigger[];

export type StdinKind =
  | "empty"
  | "whitespace"
  | "random-bytes"
  | "invalid-utf8"
  | "truncated-json"
  | "invalid-json"
  | "wrong-shape-json"
  | "wrong-event-name"
  | "wrong-typed-fields"
  | "valid-event";

export interface StdinSample {
  kind: StdinKind;
  bytes: Buffer;
  /** True for every kind except `valid-event`, which is well-formed for the hook's trigger. */
  malformed: boolean;
}

export interface StdinArbitraryOptions {
  /** The trigger of the hook under test; valid events carry it as `hook_event_name`. */
  trigger: HookTrigger;
  /** Names the hook accepts as `hook_event_name`. Default `[trigger]`, like `executeHook`. */
  hookEventNames?: readonly string[];
  /** Well-formed events for the hook under test, also the base of the broken variants. */
  validEvent?: fc.Arbitrary<RawEvent>;
}

const isCommonField = (key: string): boolean => Object.hasOwn(COMMON_EVENT_FIELDS, key);

/** Events with the given `hook_event_name`, a string `cwd`, an optional `session_id` and extra fields. */
export function hookEventArbitrary(
  hookEventName: string | fc.Arbitrary<string>,
): fc.Arbitrary<RawEvent> {
  return fc
    .record({
      extras: fc.dictionary(
        fc.string({ maxLength: 12 }).filter((key) => !isCommonField(key)),
        fc.jsonValue({ maxDepth: 2 }),
        { maxKeys: 4 },
      ),
      name: typeof hookEventName === "string" ? fc.constant(hookEventName) : hookEventName,
      cwd: fc.string({ maxLength: 40 }),
      sessionId: fc.option(fc.string({ maxLength: 40 }), { nil: undefined }),
    })
    .map(({ extras, name, cwd, sessionId }): RawEvent => ({
      ...extras,
      hook_event_name: name,
      cwd,
      ...(sessionId === undefined ? {} : { session_id: sessionId }),
    }));
}

function encode(text: string): Buffer {
  return Buffer.from(text, "utf8");
}

/** True when the bytes, read leniently, start with `{` after an optional BOM and whitespace. */
function mightBeObject(bytes: Uint8Array): boolean {
  return new TextDecoder("utf-8").decode(bytes).trimStart().startsWith("{");
}

const INVALID_UTF8_SEQUENCES: readonly (readonly number[])[] = [
  [0xff], // never valid
  [0xfe], // never valid
  [0x80], // lone continuation byte
  [0xc0, 0x80], // overlong encoding of U+0000
  [0xc3], // two-byte sequence cut short
  [0xe2, 0x82], // three-byte sequence cut short
  [0xed, 0xa0, 0x80], // UTF-16 surrogate encoded as UTF-8
  [0xf4, 0x90, 0x80, 0x80], // above U+10FFFF
];

const NON_STRING_JSON: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.array(fc.jsonValue({ maxDepth: 1 }), { maxLength: 3 }),
  fc.dictionary(fc.string({ maxLength: 6 }), fc.jsonValue({ maxDepth: 1 }), { maxKeys: 3 }),
);

function sample(kind: StdinKind, bytes: Buffer): StdinSample {
  return { kind, bytes, malformed: kind !== "valid-event" };
}

function jsonSample(kind: StdinKind, value: unknown): StdinSample {
  return sample(kind, encode(JSON.stringify(value)));
}

const empty = fc.constant(sample("empty", Buffer.alloc(0)));

const whitespace = fc
  .array(fc.constantFrom(" ", "\t", "\n", "\r"), { minLength: 1, maxLength: 8 })
  .map((chars) => sample("whitespace", encode(chars.join(""))));

const randomBytes = fc
  .uint8Array({ minLength: 1, maxLength: 64 })
  .filter((bytes) => !mightBeObject(bytes))
  .map((bytes) => sample("random-bytes", Buffer.from(bytes)));

const nonObjectJson = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.string({ maxLength: 20 }),
  fc.array(fc.jsonValue({ maxDepth: 2 }), { maxLength: 4 }),
);

/** Objects without the common fields: `{}`, extras only, or a valid event minus a required field. */
function wrongShapeJson(validEvent: fc.Arbitrary<RawEvent>): fc.Arbitrary<StdinSample> {
  const extrasOnly = fc.dictionary(
    fc.string({ maxLength: 8 }).filter((key) => !isCommonField(key)),
    fc.jsonValue({ maxDepth: 1 }),
    { maxKeys: 3 },
  );
  const missingField = fc
    .tuple(validEvent, fc.constantFrom(...Object.keys(REQUIRED_EVENT_FIELDS)))
    .map(([event, field]) =>
      Object.fromEntries(Object.entries(event).filter(([key]) => key !== field)),
    );
  return fc
    .oneof(nonObjectJson, extrasOnly, missingField)
    .map((value) => jsonSample("wrong-shape-json", value));
}

interface WrongNameOptions {
  readonly validEvent: fc.Arbitrary<RawEvent>;
  readonly accepted: readonly string[];
}

/** Valid events whose `hook_event_name` is another trigger or any other string the hook rejects. */
function wrongEventName({ validEvent, accepted }: WrongNameOptions): fc.Arbitrary<StdinSample> {
  const name = fc
    .oneof(fc.constantFrom(...HOOK_TRIGGERS), fc.string({ maxLength: 20 }))
    .filter((candidate) => !accepted.includes(candidate));
  return fc
    .tuple(validEvent, name)
    .map(([event, other]) => jsonSample("wrong-event-name", { ...event, hook_event_name: other }));
}

function invalidUtf8(validJson: fc.Arbitrary<string>): fc.Arbitrary<StdinSample> {
  return fc
    .tuple(validJson, fc.constantFrom(...INVALID_UTF8_SEQUENCES), fc.nat())
    .map(([json, sequence, position]) => {
      const bytes = encode(json);
      const at = position % (bytes.length + 1);
      return sample(
        "invalid-utf8",
        Buffer.concat([bytes.subarray(0, at), Buffer.from(sequence), bytes.subarray(at)]),
      );
    });
}

/** A proper prefix of JSON.stringify(object) is never complete: the outer `}` is its last character. */
function truncatedJson(validJson: fc.Arbitrary<string>): fc.Arbitrary<StdinSample> {
  return fc.tuple(validJson, fc.nat()).map(([json, position]) => {
    const length = 1 + (position % Math.max(1, json.length - 1));
    return sample("truncated-json", encode(json.slice(0, length)));
  });
}

function invalidJson(validJson: fc.Arbitrary<string>): fc.Arbitrary<StdinSample> {
  return fc.oneof(
    fc
      .tuple(validJson, fc.constantFrom("}", ",", "x", "{", "]", '"'))
      .map(([json, tail]) => sample("invalid-json", encode(`${json}${tail}`))),
    fc
      .constantFrom("{'a': 1}", '{"a": 1,}', "{a: 1}", '{"a" 1}', '{"a": undefined}', "{]")
      .map((text) => sample("invalid-json", encode(text))),
  );
}

function wrongTypedFields(validEvent: fc.Arbitrary<RawEvent>): fc.Arbitrary<StdinSample> {
  return fc
    .tuple(validEvent, fc.constantFrom(...Object.keys(COMMON_EVENT_FIELDS)), NON_STRING_JSON)
    .map(([event, field, value]) => jsonSample("wrong-typed-fields", { ...event, [field]: value }));
}

/** Any stdin a hook might receive, from empty and invalid bytes to well-formed events (weighted up). */
export function stdinArbitrary(options: StdinArbitraryOptions): fc.Arbitrary<StdinSample> {
  const accepted = options.hookEventNames ?? [options.trigger];
  const validEvent = options.validEvent ?? hookEventArbitrary(options.trigger);
  const validJson = validEvent.map((event) => JSON.stringify(event));
  const validEventBytes = fc
    .tuple(validJson, fc.constantFrom("", "\n", " \n"))
    .map(([json, tail]) => sample("valid-event", encode(`${json}${tail}`)));
  return fc.oneof(
    empty,
    whitespace,
    randomBytes,
    invalidUtf8(validJson),
    truncatedJson(validJson),
    invalidJson(validJson),
    wrongShapeJson(validEvent),
    wrongEventName({ validEvent, accepted }),
    wrongTypedFields(validEvent),
    { arbitrary: validEventBytes, weight: 4 },
  );
}
