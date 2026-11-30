import { createHash } from "node:crypto";
import { isRecord, type JsonObject } from "./protocol.ts";

/** Serializes a JSON value with sorted keys and without null-valued object keys at any depth. */
export function canonicalInput(value: unknown): string {
  if (value === undefined) return "null";
  if (Array.isArray(value)) return `[${value.map((item) => canonicalInput(item)).join(",")}]`;
  if (isRecord(value)) return canonicalObject(value);
  return JSON.stringify(value);
}

/** Orders by UTF-16 code units, so the order never depends on the process locale. */
function byCodeUnit(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function canonicalObject(record: JsonObject): string {
  const keys = Object.keys(record)
    .filter((key) => record[key] !== null && record[key] !== undefined)
    .toSorted(byCodeUnit);
  const members = keys.map((key) => `${JSON.stringify(key)}:${canonicalInput(record[key])}`);
  return `{${members.join(",")}}`;
}

/** SHA-256 hex of `tool_name`, a newline and the Canonical_Input (Requirement 8.5). */
export function matchKey(toolName: string, toolInput: JsonObject): string {
  return createHash("sha256")
    .update(`${toolName}\n${canonicalInput(toolInput)}`)
    .digest("hex");
}
