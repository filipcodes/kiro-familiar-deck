import { fc } from "@fast-check/vitest";
import { TRIGGERS, type Trigger } from "../protocol.ts";

export type StdinKind =
  | "valid"
  | "random-bytes"
  | "empty"
  | "invalid-utf8"
  | "truncated-json"
  | "wrong-shape"
  | "missing-field"
  | "wrong-type"
  | "wrong-event-name"
  | "other-trigger";

/** One stdin input for a Trigger, tagged with whether it is Malformed_Stdin. */
export interface StdinSample {
  readonly kind: StdinKind;
  readonly trigger: Trigger;
  readonly bytes: Uint8Array;
  readonly malformed: boolean;
}

type Event = Readonly<Record<string, unknown>>;

interface FieldArbitraries {
  readonly valid: fc.Arbitrary<unknown>;
  readonly wrong: fc.Arbitrary<unknown>;
}

const nonEmpty = fc.string({ minLength: 1 });
const text = fc.string({ unit: "binary", maxLength: 40 });
const notString = fc.oneof(fc.integer(), fc.boolean(), fc.constant(null), fc.array(fc.string()));
const notObject = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.array(fc.integer()),
);

const STRING_FIELD: FieldArbitraries = { valid: text, wrong: notString };
const NAME_FIELD: FieldArbitraries = { valid: nonEmpty, wrong: notString };
const TOOL_INPUT_FIELD: FieldArbitraries = {
  valid: fc.dictionary(fc.string(), fc.jsonValue({ maxDepth: 2 }), { maxKeys: 5 }),
  wrong: notObject,
};
const PERMISSION_FIELD: FieldArbitraries = {
  valid: fc.oneof(
    fc.record({ capability: nonEmpty, command: text }),
    fc.record({ capability: nonEmpty, resource: text }),
    fc.record({ capability: nonEmpty, command: text, resource: text }),
  ),
  wrong: notObject,
};

const COMMON_FIELDS = { session_id: NAME_FIELD, cwd: STRING_FIELD };
const TOOL_FIELDS = { tool_name: NAME_FIELD, tool_input: TOOL_INPUT_FIELD };

// Required fields per Trigger from the captured payloads in tech.md, kept apart from event.ts.
const REQUIRED: Readonly<Record<Trigger, Readonly<Record<string, FieldArbitraries>>>> = {
  SessionStart: COMMON_FIELDS,
  UserPromptSubmit: { ...COMMON_FIELDS, prompt: STRING_FIELD },
  PreToolUse: { ...COMMON_FIELDS, ...TOOL_FIELDS },
  PermissionRequest: { ...COMMON_FIELDS, ...TOOL_FIELDS, permission: PERMISSION_FIELD },
  PostToolUse: { ...COMMON_FIELDS, ...TOOL_FIELDS, tool_response: STRING_FIELD },
  Stop: COMMON_FIELDS,
};

const KNOWN_KEYS = new Set([
  "hook_event_name",
  ...Object.values(REQUIRED).flatMap((fields) => Object.keys(fields)),
]);

const extraFields = fc.dictionary(
  fc.string().filter((key) => !KNOWN_KEYS.has(key)),
  fc.jsonValue({ maxDepth: 2 }),
  { maxKeys: 3 },
);

function encode(value: unknown): Uint8Array {
  return Buffer.from(JSON.stringify(value));
}

function sample(kind: StdinKind, trigger: Trigger) {
  return (bytes: Uint8Array): StdinSample => ({
    kind,
    trigger,
    bytes,
    malformed: kind !== "valid",
  });
}

/** A valid Hook_Event object for `trigger`, with unknown extra fields mixed in. */
export function validEvent(trigger: Trigger): fc.Arbitrary<Event> {
  const fields = REQUIRED[trigger];
  const model = Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [key, field.valid]),
  );
  return fc
    .tuple(fc.record(model), extraFields)
    .map(([required, extras]) => ({ ...extras, ...required, hook_event_name: trigger }));
}

function withoutKey(event: Event, key: string): Event {
  return Object.fromEntries(Object.entries(event).filter(([name]) => name !== key));
}

function insertInvalidByte([bytes, at]: readonly [Uint8Array, number]): Uint8Array {
  const index = at % (bytes.length + 1);
  return Buffer.concat([bytes.subarray(0, index), Buffer.from([0xff]), bytes.subarray(index)]);
}

function truncate([bytes, at]: readonly [Uint8Array, number]): Uint8Array {
  return bytes.subarray(0, at % bytes.length);
}

function brokenBytes(trigger: Trigger): fc.Arbitrary<StdinSample> {
  const validBytes = fc.tuple(validEvent(trigger).map(encode), fc.nat());
  return fc.oneof(
    fc.uint8Array({ maxLength: 64 }).map(sample("random-bytes", trigger)),
    fc
      .constantFrom("", " ", "\n", "\t \r\n")
      .map((value) => Buffer.from(value))
      .map(sample("empty", trigger)),
    validBytes.map(insertInvalidByte).map(sample("invalid-utf8", trigger)),
    validBytes.map(truncate).map(sample("truncated-json", trigger)),
  );
}

function wrongShape(trigger: Trigger): fc.Arbitrary<StdinSample> {
  const notEventObject = fc.oneof(fc.array(fc.jsonValue({ maxDepth: 1 })), notObject);
  const missing = fc
    .tuple(
      validEvent(trigger),
      fc.constantFrom("hook_event_name", ...Object.keys(REQUIRED[trigger])),
    )
    .map(([event, key]) => withoutKey(event, key));
  return fc.oneof(
    notEventObject.map(encode).map(sample("wrong-shape", trigger)),
    missing.map(encode).map(sample("missing-field", trigger)),
  );
}

function wrongValues(trigger: Trigger): fc.Arbitrary<StdinSample> {
  const fields = Object.entries(REQUIRED[trigger]);
  const wrongType = fc
    .constantFrom(...fields)
    .chain(([key, field]) => fc.tuple(validEvent(trigger), fc.constant(key), field.wrong))
    .map(([event, key, value]) => ({ ...event, [key]: value }));
  const wrongName = fc
    .tuple(
      validEvent(trigger),
      fc.jsonValue({ maxDepth: 1 }).filter((name) => name !== trigger),
    )
    .map(([event, name]) => ({ ...event, hook_event_name: name }));
  return fc.oneof(
    wrongType.map(encode).map(sample("wrong-type", trigger)),
    wrongName.map(encode).map(sample("wrong-event-name", trigger)),
  );
}

function otherTrigger(trigger: Trigger): fc.Arbitrary<StdinSample> {
  const others = TRIGGERS.filter((other) => other !== trigger);
  return fc
    .constantFrom(...others)
    .chain((other) => validEvent(other))
    .map(encode)
    .map(sample("other-trigger", trigger));
}

/** Stdin samples for every Trigger: valid Hook_Events and each kind of Malformed_Stdin. */
export function stdinSample(): fc.Arbitrary<StdinSample> {
  return fc
    .constantFrom(...TRIGGERS)
    .chain((trigger) =>
      fc.oneof(
        validEvent(trigger).map(encode).map(sample("valid", trigger)),
        brokenBytes(trigger),
        wrongShape(trigger),
        wrongValues(trigger),
        otherTrigger(trigger),
      ),
    );
}
