import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { parseHookEvent } from "./event.ts";
import { TRIGGERS, type Trigger } from "./protocol.ts";
import { loadAllFixtures, loadFixture } from "./test-helpers/fixtures.ts";
import { stdinSample } from "./test-helpers/stdin-arbitrary.ts";

const FIXTURES = loadAllFixtures();
const FIXTURE_CASES = FIXTURES.map((fixture) => [fixture.name, fixture] as const);
const FIXTURE_SOURCE = "tech.md, Captured Kiro IDE hook payloads (2026-11-30)";
const ALL_KINDS = [
  "valid",
  "random-bytes",
  "empty",
  "invalid-utf8",
  "truncated-json",
  "wrong-shape",
  "missing-field",
  "wrong-type",
  "wrong-event-name",
  "other-trigger",
];

function bytesOf(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  return Buffer.from(typeof value === "string" ? value : JSON.stringify(value));
}

function sorted(values: Iterable<string>): string[] {
  return [...values].toSorted((left, right) => left.localeCompare(right));
}

interface RejectCase {
  readonly input: unknown;
  readonly trigger: Trigger;
  readonly error: string;
}

const REJECT_CASES: readonly RejectCase[] = [
  { input: "", trigger: "SessionStart", error: "empty input" },
  { input: Buffer.from([0x7b, 0xff, 0x7d]), trigger: "SessionStart", error: "invalid UTF-8" },
  { input: '{"session_id":', trigger: "SessionStart", error: "invalid JSON" },
  { input: "[]", trigger: "SessionStart", error: "not a JSON object" },
  {
    input: { hook_event_name: "Stop", session_id: 7, cwd: "/" },
    trigger: "Stop",
    error: "invalid field: session_id",
  },
  {
    input: { hook_event_name: "Stop", session_id: "", cwd: "/" },
    trigger: "Stop",
    error: "invalid field: session_id",
  },
  {
    input: { hook_event_name: "Stop", session_id: "s" },
    trigger: "Stop",
    error: "invalid field: cwd",
  },
  {
    input: {
      hook_event_name: "PostToolUse",
      session_id: "s",
      cwd: "/",
      tool_name: "x",
      tool_input: {},
    },
    trigger: "PostToolUse",
    error: "invalid field: tool_response",
  },
];

describe("captured fixtures", () => {
  it("cover every Trigger and record their source", () => {
    expect(new Set(FIXTURES.map((fixture) => fixture.trigger))).toStrictEqual(new Set(TRIGGERS));
    expect(FIXTURES.map((fixture) => fixture.source)).toStrictEqual(
      FIXTURES.map(() => FIXTURE_SOURCE),
    );
  });

  it.each(FIXTURE_CASES)("%s parses for its own Trigger", (_name, fixture) => {
    const result = parseHookEvent(fixture.bytes, fixture.trigger);
    expect(result).toMatchObject({ ok: true, value: { trigger: fixture.trigger } });
  });

  it.each(FIXTURE_CASES)("%s fails for every other Trigger", (_name, fixture) => {
    const others = TRIGGERS.filter((trigger) => trigger !== fixture.trigger);
    expect(others.map((trigger) => parseHookEvent(fixture.bytes, trigger))).toStrictEqual(
      others.map((trigger) => ({ ok: false, error: `hook_event_name is not ${trigger}` })),
    );
  });
});

describe("parseHookEvent", () => {
  it("returns the fields the bridge uses and keeps tool_input and permission as sent", () => {
    const fixture = loadFixture("permission-request.json");
    expect(parseHookEvent(fixture.bytes, "PermissionRequest")).toStrictEqual({
      ok: true,
      value: {
        trigger: "PermissionRequest",
        sessionId: "sess_fixture",
        cwd: "/workspace",
        toolName: "execute_bash",
        toolInput: fixture.event["tool_input"],
        permission: fixture.event["permission"],
      },
    });
  });

  it("ignores unknown extra fields", () => {
    const { event } = loadFixture("session-start.json");
    const bytes = bytesOf({ ...event, transcript_path: "/workspace/t.json", extra: { a: [1] } });
    expect(parseHookEvent(bytes, "SessionStart")).toStrictEqual({
      ok: true,
      value: { trigger: "SessionStart", sessionId: "sess_fixture", cwd: "/workspace" },
    });
  });

  it.each(REJECT_CASES)("rejects for $trigger with $error", ({ input, trigger, error }) => {
    expect(parseHookEvent(bytesOf(input), trigger)).toStrictEqual({ ok: false, error });
  });

  it("gets every kind of sample from the Malformed_Stdin arbitrary", () => {
    const kinds = new Set(fc.sample(stdinSample(), { numRuns: 2000, seed: 1 }).map((s) => s.kind));
    expect(sorted(kinds)).toStrictEqual(sorted(ALL_KINDS));
  });

  test.prop([stdinSample()])(
    "accepts exactly the samples that are not Malformed_Stdin",
    (sample) => {
      expect(parseHookEvent(sample.bytes, sample.trigger).ok).toBe(!sample.malformed);
    },
  );
});
