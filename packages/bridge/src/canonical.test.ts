import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { canonicalInput, matchKey } from "./canonical.ts";
import { parseHookEvent } from "./event.ts";
import { isRecord, type JsonObject } from "./protocol.ts";
import { loadFixture } from "./test-helpers/fixtures.ts";

type PathKey = string | number;

interface ScrambleOptions {
  readonly extraKeys: readonly string[];
  readonly rotation: number;
}

const toolInput = fc.dictionary(fc.string(), fc.jsonValue({ maxDepth: 3 }), { maxKeys: 6 });

function scramble(value: unknown, options: ScrambleOptions): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => scramble(item, options));
  return isRecord(value) ? scrambleObject(value, options) : value;
}

function scrambleObject(record: JsonObject, options: ScrambleOptions): JsonObject {
  const entries = Object.entries(record).map(([key, item]) => [key, scramble(item, options)]);
  const shift = entries.length === 0 ? 0 : options.rotation % entries.length;
  const reordered = [...entries.slice(shift), ...entries.slice(0, shift)].toReversed();
  const nulls = options.extraKeys.filter((key) => !Object.hasOwn(record, key));
  return Object.fromEntries([...nulls.map((key) => [key, null]), ...reordered]) as JsonObject;
}

function leafPaths(value: unknown, path: readonly PathKey[]): PathKey[][] {
  if (Array.isArray(value)) {
    return value.flatMap((item: unknown, index) => leafPaths(item, [...path, index]));
  }
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([key, item]) => leafPaths(item, [...path, key]));
  }
  return value === null ? [] : [[...path]];
}

function changedLeaf(value: unknown): unknown {
  return typeof value === "string" ? `${value}!` : String(value);
}

function replaceAt(value: unknown, path: readonly PathKey[]): unknown {
  const [head, ...rest] = path;
  if (head === undefined) return changedLeaf(value);
  if (Array.isArray(value)) {
    return value.map((item: unknown, index) => (index === head ? replaceAt(item, rest) : item));
  }
  if (!isRecord(value)) return value;
  const entries = Object.entries(value);
  return Object.fromEntries(
    entries.map(([key, item]) => [key, key === head ? replaceAt(item, rest) : item]),
  );
}

function fixtureMatchKey(name: string): string {
  const { bytes, trigger } = loadFixture(name);
  const parsed = parseHookEvent(bytes, trigger);
  if (!parsed.ok || !("toolName" in parsed.value)) throw new Error(`no tool event: ${name}`);
  return matchKey(parsed.value.toolName, parsed.value.toolInput);
}

describe("canonicalInput", () => {
  it("drops null-valued keys at any depth and sorts keys", () => {
    const input = { b: 1, a: null, c: { z: null, y: [null, { x: null, w: "v" }] } };
    expect(canonicalInput(input)).toBe('{"b":1,"c":{"y":[null,{"w":"v"}]}}');
  });

  it("keeps nulls inside arrays and serializes leaves as JSON", () => {
    expect(canonicalInput([null, "a\n", 1.5, false])).toBe('[null,"a\\n",1.5,false]');
  });
});

describe("matchKey", () => {
  it("is SHA-256 hex and depends on the tool name", () => {
    expect(matchKey("execute_bash", { command: "ls" })).toMatch(/^[\da-f]{64}$/u);
    expect(matchKey("execute_bash", { command: "ls" })).not.toBe(
      matchKey("fs_write", { command: "ls" }),
    );
  });

  it("is equal for the PermissionRequest fixture and the PostToolUse of the same call", () => {
    const permission = fixtureMatchKey("permission-request.json");
    expect(fixtureMatchKey("post-tool-use-execute-bash.json")).toBe(permission);
    expect(fixtureMatchKey("pre-tool-use-execute-bash.json")).toBe(permission);
    expect(fixtureMatchKey("permission-request-timeout.json")).not.toBe(permission);
  });

  const scrambleCase = fc.record({
    toolName: fc.string(),
    input: toolInput,
    extraKeys: fc.array(fc.string(), { maxLength: 3 }),
    rotation: fc.nat(),
  });

  test.prop([scrambleCase])(
    "Feature: hook-bridge, Property 7: Match_Key ignores nulls and key order",
    ({ toolName, input, extraKeys, rotation }) => {
      const scrambled = scrambleObject(input, { extraKeys, rotation });
      expect(matchKey(toolName, scrambled)).toBe(matchKey(toolName, input));
    },
  );

  test.prop([fc.record({ toolName: fc.string(), input: toolInput, pick: fc.nat() })])(
    "Feature: hook-bridge, Property 7: changing a non-null leaf changes the Match_Key",
    ({ toolName, input, pick }) => {
      const leaves = leafPaths(input, []);
      fc.pre(leaves.length > 0);
      const changed = replaceAt(input, leaves[pick % leaves.length] ?? []) as JsonObject;
      expect(matchKey(toolName, changed)).not.toBe(matchKey(toolName, input));
    },
  );
});
