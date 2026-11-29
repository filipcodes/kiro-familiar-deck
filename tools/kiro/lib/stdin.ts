import type { Readable } from "node:stream";
import { errorMessage, oneLine } from "./diagnostic.ts";

/** Read deadline: stdin that has not ended after this many milliseconds is Malformed_Stdin. */
export const STDIN_DEADLINE_MS = 3000;

/** Byte cap: stdin longer than this many bytes (1 MiB) is Malformed_Stdin. */
export const MAX_STDIN_BYTES = 1024 * 1024;

/** A parsed Hook_Event: a JSON object whose fields are still untrusted. */
export type RawEvent = Record<string, unknown>;

/** Why `readStdin` stopped before the end of the input. */
export type StdinCut = "read deadline" | "byte cap" | "read error";

/** The bytes `readStdin` read; `truncated` input is always Malformed_Stdin. */
export type StdinRead =
  { bytes: Buffer; truncated: false } | { bytes: Buffer; truncated: true; cut: StdinCut };

export type ParseEventResult = { ok: true; event: RawEvent } | { ok: false; reason: string };

/** JSON types a schema can require for an event field. `object` excludes `null` and arrays. */
export type FieldType = "string" | "number" | "boolean" | "object" | "array";

/** Extra, trigger-specific checks on top of the common Hook_Event fields. */
export interface EventSchema {
  /** Fields that must be present with the given type. */
  readonly required?: Readonly<Record<string, FieldType>>;
  /** Fields that may be absent but must have the given type when present. */
  readonly optional?: Readonly<Record<string, FieldType>>;
  /** When set, `hook_event_name` must be present and equal one of these names. */
  readonly hookEventNames?: readonly string[];
}

/** Documented common Hook_Event fields every event must carry (https://kiro.dev/docs/hooks/types/). */
export const REQUIRED_EVENT_FIELDS = {
  hook_event_name: "string",
  cwd: "string",
} as const satisfies Record<string, FieldType>;

/** `session_id` is documented too, but optional here so Requirement 16.2 can fall back to the env. */
export const OPTIONAL_EVENT_FIELDS = { session_id: "string" } as const satisfies Record<
  string,
  FieldType
>;

/** Every documented common Hook_Event field. */
export const COMMON_EVENT_FIELDS = { ...REQUIRED_EVENT_FIELDS, ...OPTIONAL_EVENT_FIELDS } as const;

type StdinStream = Readable & { readonly isTTY?: boolean };

export interface ReadStdinOptions {
  /** Default: `process.stdin`. */
  stream?: StdinStream;
  /** Default: STDIN_DEADLINE_MS. */
  deadlineMs?: number;
  /** Default: MAX_STDIN_BYTES. */
  maxBytes?: number;
}

function toBuffer(chunk: Buffer | string): Buffer {
  return typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
}

function stopReading(stream: StdinStream): void {
  try {
    stream.pause();
    stream.destroy(); // an open pipe must not keep the hook process alive
  } catch {
    // The stream is already gone; there is nothing left to stop.
  }
}

interface Collector {
  readonly chunks: Buffer[];
  size: number;
  settled: boolean;
}

function collectInto(collector: Collector, maxBytes: number): (chunk: Buffer | string) => boolean {
  return (chunk) => {
    const buffer = toBuffer(chunk);
    collector.chunks.push(buffer.subarray(0, Math.max(0, maxBytes - collector.size)));
    collector.size += buffer.length;
    return collector.size > maxBytes;
  };
}

/** Reads stdin until it ends, the read deadline or the byte cap; never rejects. A TTY gives no bytes. */
export function readStdin(options: ReadStdinOptions = {}): Promise<StdinRead> {
  const stream = options.stream ?? process.stdin;
  const maxBytes = options.maxBytes ?? MAX_STDIN_BYTES;
  const collector: Collector = { chunks: [], size: 0, settled: false };
  const collect = collectInto(collector, maxBytes);
  return new Promise<StdinRead>((resolve) => {
    let timer: NodeJS.Timeout | undefined;
    const finish = (cut?: StdinCut): void => {
      if (collector.settled) {
        return;
      }
      collector.settled = true;
      clearTimeout(timer);
      const bytes = Buffer.concat(collector.chunks);
      if (cut === undefined) {
        resolve({ bytes, truncated: false });
        return;
      }
      stopReading(stream);
      resolve({ bytes, truncated: true, cut });
    };
    try {
      if (stream.isTTY === true) {
        finish();
        return;
      }
      timer = setTimeout(() => {
        finish("read deadline");
      }, options.deadlineMs ?? STDIN_DEADLINE_MS);
      stream.on("data", (chunk: Buffer | string) => {
        if (!collector.settled && collect(chunk)) {
          finish("byte cap");
        }
      });
      stream.once("end", () => {
        finish();
      });
      stream.once("close", () => {
        finish();
      });
      stream.once("error", () => {
        finish("read error");
      });
      stream.resume();
    } catch {
      finish("read error");
    }
  });
}

function fieldValue(event: RawEvent, name: string): unknown {
  return Object.hasOwn(event, name) ? event[name] : undefined;
}

function typeName(value: unknown): string {
  if (value === null) {
    return "null";
  }
  return Array.isArray(value) ? "array" : typeof value;
}

function hasType(value: unknown, type: FieldType): boolean {
  switch (type) {
    case "array":
      return Array.isArray(value);
    case "object":
      return typeof value === "object" && value !== null && !Array.isArray(value);
    case "string":
    case "number":
    case "boolean":
      return typeof value === type;
  }
}

type FieldEntry = readonly [name: string, type: FieldType];

type Step<T> = { ok: true; value: T } | { ok: false; reason: string };

function article(type: FieldType): string {
  return type === "array" || type === "object" ? "an" : "a";
}

function typeProblem(event: RawEvent, [name, type]: FieldEntry): string | null {
  const value = fieldValue(event, name);
  if (hasType(value, type)) {
    return null;
  }
  return `field "${name}" must be ${article(type)} ${type}, got ${typeName(value)}`;
}

function checkOptional(
  event: RawEvent,
  fields: Readonly<Record<string, FieldType>>,
): string | null {
  for (const entry of Object.entries(fields)) {
    const problem = Object.hasOwn(event, entry[0]) ? typeProblem(event, entry) : null;
    if (problem !== null) {
      return problem;
    }
  }
  return null;
}

function checkRequired(
  event: RawEvent,
  fields: Readonly<Record<string, FieldType>>,
): string | null {
  for (const entry of Object.entries(fields)) {
    const problem = Object.hasOwn(event, entry[0])
      ? typeProblem(event, entry)
      : `missing required field "${entry[0]}"`;
    if (problem !== null) {
      return problem;
    }
  }
  return null;
}

function checkEventName(event: RawEvent, names: readonly string[] | undefined): string | null {
  const name = fieldValue(event, "hook_event_name");
  if (names === undefined || (typeof name === "string" && names.includes(name))) {
    return null;
  }
  const got = typeof name === "string" ? JSON.stringify(name) : "none";
  return `expected hook_event_name ${names.join(" or ")}, got ${got}`;
}

function schemaProblem(event: RawEvent, schema: EventSchema): string | null {
  return (
    checkRequired(event, REQUIRED_EVENT_FIELDS) ??
    checkOptional(event, OPTIONAL_EVENT_FIELDS) ??
    checkRequired(event, schema.required ?? {}) ??
    checkOptional(event, schema.optional ?? {}) ??
    checkEventName(event, schema.hookEventNames)
  );
}

function decodeText(bytes: Uint8Array): Step<string> {
  if (bytes.length === 0) {
    return { ok: false, reason: "empty stdin" };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, reason: "stdin is not valid UTF-8" };
  }
  if (text.trim() === "") {
    return { ok: false, reason: "empty stdin (whitespace only)" };
  }
  return { ok: true, value: text };
}

function isJsonObject(value: unknown): value is RawEvent {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseObject(text: string): Step<RawEvent> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: oneLine(`invalid JSON: ${errorMessage(error)}`) };
  }
  if (!isJsonObject(value)) {
    return { ok: false, reason: `expected a JSON object, got ${typeName(value)}` };
  }
  return { ok: true, value };
}

function truncationReason(cut: StdinCut): string {
  switch (cut) {
    case "read deadline":
      return "stdin did not end within the read deadline";
    case "byte cap":
      return "stdin is longer than the byte cap";
    case "read error":
      return "stdin read failed before the end of the input";
  }
}

/** Parses stdin as a Hook_Event; any Malformed_Stdin (also truncated input) gives a one-line reason. */
export function parseEvent(
  input: Uint8Array | StdinRead,
  schema: EventSchema = {},
): ParseEventResult {
  if (!(input instanceof Uint8Array) && input.truncated) {
    return { ok: false, reason: truncationReason(input.cut) };
  }
  const bytes = input instanceof Uint8Array ? input : input.bytes;
  try {
    const text = decodeText(bytes);
    if (!text.ok) {
      return text;
    }
    const parsed = parseObject(text.value);
    if (!parsed.ok) {
      return parsed;
    }
    const problem = schemaProblem(parsed.value, schema);
    if (problem !== null) {
      return { ok: false, reason: oneLine(problem) };
    }
    return { ok: true, event: parsed.value };
  } catch (error) {
    return { ok: false, reason: oneLine(`could not parse stdin: ${errorMessage(error)}`) };
  }
}

/** The field's value when it is a string, otherwise `undefined`. Reads own properties only. */
export function stringField(event: RawEvent, name: string): string | undefined {
  const value = fieldValue(event, name);
  return typeof value === "string" ? value : undefined;
}

/** Requirement 16.2: a string `session_id` field wins, even `""`; then a set `KIRO_SESSION_ID`; then `unknown`. */
export function resolveSessionId(event: RawEvent, env: NodeJS.ProcessEnv): string {
  return stringField(event, "session_id") ?? env["KIRO_SESSION_ID"] ?? "unknown";
}
