import { readdirSync, readFileSync } from "node:fs";
import { isRecord, isTrigger, type JsonObject, type Trigger } from "../protocol.ts";

const FIXTURE_DIR = new URL("../fixtures/", import.meta.url);

export interface HookFixture {
  readonly name: string;
  readonly source: string;
  readonly trigger: Trigger;
  readonly event: JsonObject;
  readonly bytes: Uint8Array;
}

/** Loads one captured-shape fixture from `src/fixtures/` by file name. */
export function loadFixture(name: string): HookFixture {
  const parsed: unknown = JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), "utf8"));
  if (!isRecord(parsed) || !isTrigger(parsed["trigger"]) || !isRecord(parsed["event"])) {
    throw new Error(`bad fixture: ${name}`);
  }
  const { source, trigger, event } = parsed;
  if (typeof source !== "string") throw new TypeError(`fixture without source: ${name}`);
  return { name, source, trigger, event, bytes: Buffer.from(JSON.stringify(event)) };
}

/** Every fixture in `src/fixtures/`, sorted by file name. */
export function loadAllFixtures(): readonly HookFixture[] {
  return readdirSync(FIXTURE_DIR)
    .filter((name) => name.endsWith(".json"))
    .toSorted((left, right) => left.localeCompare(right))
    .map((name) => loadFixture(name));
}
