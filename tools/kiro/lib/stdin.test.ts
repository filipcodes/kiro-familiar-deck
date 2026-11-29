import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  MAX_STDIN_BYTES,
  parseEvent,
  readStdin,
  resolveSessionId,
  STDIN_DEADLINE_MS,
  type StdinRead,
} from "./stdin.ts";

const EVENT = { hook_event_name: "Stop", cwd: "/workspace/w", session_id: "s-1" };

function bytesOf(value: unknown): Buffer {
  return Buffer.from(JSON.stringify(value), "utf8");
}

function reasonOf(input: Uint8Array | StdinRead): string {
  const result = parseEvent(input, { hookEventNames: ["Stop"] });
  return result.ok ? "ok" : result.reason;
}

describe("readStdin", () => {
  it("returns every byte when the stream ends", async () => {
    const stream = new PassThrough();
    const reading = readStdin({ stream });
    stream.write("ab");
    stream.end("cd");
    expect(await reading).toEqual({ bytes: Buffer.from("abcd"), truncated: false });
  });

  it("returns the bytes so far, truncated, when stdin stays open past the deadline", async () => {
    const stream = new PassThrough();
    const reading = readStdin({ stream, deadlineMs: 30 });
    stream.write(JSON.stringify(EVENT));
    const read = await reading;
    expect(read).toEqual({ bytes: bytesOf(EVENT), truncated: true, cut: "read deadline" });
    expect(stream.destroyed).toBe(true);
    expect(reasonOf(read)).toBe("stdin did not end within the read deadline");
  });

  it("stops at the byte cap and keeps exactly maxBytes bytes", async () => {
    const stream = new PassThrough();
    const reading = readStdin({ stream, maxBytes: 4 });
    stream.write("abc");
    stream.write("defg");
    const read = await reading;
    expect(read).toEqual({ bytes: Buffer.from("abcd"), truncated: true, cut: "byte cap" });
    expect(reasonOf(read)).toBe("stdin is longer than the byte cap");
  });

  it("accepts input of exactly maxBytes bytes", async () => {
    const stream = new PassThrough();
    const reading = readStdin({ stream, maxBytes: 4 });
    stream.end("abcd");
    expect(await reading).toEqual({ bytes: Buffer.from("abcd"), truncated: false });
  });

  it("marks a stream error as truncated", async () => {
    const stream = new PassThrough();
    const reading = readStdin({ stream });
    stream.write("{");
    stream.destroy(new Error("boom"));
    expect(await reading).toMatchObject({ truncated: true, cut: "read error" });
  });

  it("reads nothing from a TTY", async () => {
    const stream = Object.assign(new PassThrough(), { isTTY: true });
    expect(await readStdin({ stream })).toEqual({ bytes: Buffer.alloc(0), truncated: false });
  });

  it("exports the documented defaults", () => {
    expect(STDIN_DEADLINE_MS).toBe(3000);
    expect(MAX_STDIN_BYTES).toBe(1_048_576);
  });
});

const MALFORMED_CASES = [
  { label: "empty", bytes: Buffer.alloc(0), reason: "empty stdin" },
  { label: "whitespace", bytes: Buffer.from(" \n"), reason: "empty stdin (whitespace only)" },
  {
    label: "invalid UTF-8",
    bytes: Buffer.from([0x7b, 0xff, 0x7d]),
    reason: "stdin is not valid UTF-8",
  },
  { label: "array", bytes: bytesOf([EVENT]), reason: "expected a JSON object, got array" },
  { label: "{}", bytes: bytesOf({}), reason: 'missing required field "hook_event_name"' },
  {
    label: '{"foo":1}',
    bytes: bytesOf({ foo: 1 }),
    reason: 'missing required field "hook_event_name"',
  },
  {
    label: "no cwd",
    bytes: bytesOf({ hook_event_name: "Stop" }),
    reason: 'missing required field "cwd"',
  },
  {
    label: "number cwd",
    bytes: bytesOf({ ...EVENT, cwd: 1 }),
    reason: 'field "cwd" must be a string, got number',
  },
  {
    label: "null session_id",
    bytes: bytesOf({ ...EVENT, session_id: null }),
    reason: 'field "session_id" must be a string, got null',
  },
  {
    label: "another trigger",
    bytes: bytesOf({ ...EVENT, hook_event_name: "PreToolUse" }),
    reason: 'expected hook_event_name Stop, got "PreToolUse"',
  },
];

describe("parseEvent", () => {
  it.each(MALFORMED_CASES)("rejects $label", ({ bytes, reason }) => {
    expect(reasonOf(bytes)).toBe(reason);
  });

  it("reports invalid JSON on one line", () => {
    expect(reasonOf(Buffer.from('{"a":'))).toMatch(/^invalid JSON: [^\n]+$/u);
  });

  it("accepts an event with the common fields and no session_id", () => {
    const event = { hook_event_name: "Stop", cwd: "" };
    expect(parseEvent(bytesOf(event), { hookEventNames: ["Stop"] })).toEqual({ ok: true, event });
  });

  it("rejects a truncated read even when its bytes are a complete event", () => {
    const read: StdinRead = { bytes: bytesOf(EVENT), truncated: true, cut: "read deadline" };
    expect(parseEvent(read).ok).toBe(false);
    expect(parseEvent({ bytes: bytesOf(EVENT), truncated: false }).ok).toBe(true);
  });

  it("checks schema fields", () => {
    const schema = {
      required: { tool_name: "string" },
      optional: { tool_input: "object" },
    } as const;
    expect(parseEvent(bytesOf(EVENT), schema)).toEqual({
      ok: false,
      reason: 'missing required field "tool_name"',
    });
    const withTool = { ...EVENT, tool_name: "write", tool_input: [] };
    expect(parseEvent(bytesOf(withTool), schema)).toEqual({
      ok: false,
      reason: 'field "tool_input" must be an object, got array',
    });
  });
});

describe("resolveSessionId (Requirement 16.2)", () => {
  const env = { KIRO_SESSION_ID: "from-env" };

  it("uses the event's session_id, also when it is empty", () => {
    expect(resolveSessionId({ session_id: "from-event" }, env)).toBe("from-event");
    expect(resolveSessionId({ session_id: "" }, env)).toBe("");
  });

  it("falls back to KIRO_SESSION_ID only when the event has no session_id", () => {
    expect(resolveSessionId({}, env)).toBe("from-env");
    expect(resolveSessionId({}, { KIRO_SESSION_ID: "" })).toBe("");
  });

  it("uses unknown when neither provides one", () => {
    expect(resolveSessionId({}, {})).toBe("unknown");
  });
});
