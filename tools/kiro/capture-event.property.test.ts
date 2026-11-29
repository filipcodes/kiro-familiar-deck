// Feature: dev-setup, Property 2 (capture-event.ts). **Validates: Requirements 5.3, 5.4, 5.5, 24.1, 24.2**
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fc, test } from "@fast-check/vitest";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { CAPTURE_DIR } from "./lib/capture.ts";
import { MAX_STDIN_BYTES } from "./lib/stdin.ts";
import {
  createTempRepo,
  isOneLine,
  looksLikeUncaughtException,
  spawnHook,
  type SpawnHookResult,
  type TempRepo,
} from "./test-helpers/spawn-hook.ts";
import { HOOK_TRIGGERS, stdinArbitrary, type StdinSample } from "./test-helpers/stdin-arbitrary.ts";

interface StoredRecord {
  readonly trigger: string;
  readonly stdin_base64: string;
  readonly truncated: boolean;
}

interface Case {
  readonly trigger: (typeof HOOK_TRIGGERS)[number];
  readonly sample: StdinSample;
}

// Generated inputs stay far below MAX_STDIN_BYTES, so every capture is complete and untruncated.
const withTrigger: fc.Arbitrary<Case> = fc
  .constantFrom(...HOOK_TRIGGERS)
  .chain((trigger) => stdinArbitrary({ trigger }).map((sample) => ({ trigger, sample })));

async function listCaptures(workspace: string): Promise<Set<string>> {
  try {
    return new Set(await readdir(path.join(workspace, CAPTURE_DIR)));
  } catch {
    return new Set();
  }
}

async function newCaptures(workspace: string, before: Set<string>): Promise<StoredRecord[]> {
  const added = [...(await listCaptures(workspace))].filter((name) => !before.has(name));
  const read = added.map(async (name) => {
    const text = await readFile(path.join(workspace, CAPTURE_DIR, name), "utf8");
    return JSON.parse(text) as StoredRecord;
  });
  return Promise.all(read);
}

function expectSafeExit(result: SpawnHookResult, sample: StdinSample): void {
  expect(result).toMatchObject({ exitCode: 0, signal: null, timedOut: false, stdout: "" });
  expect(looksLikeUncaughtException(result.stderr)).toBe(false);
  if (sample.malformed) {
    expect(isOneLine(result.stderr)).toBe(true);
    expect(result.stderr).toContain("malformed stdin");
  } else {
    expect(result.stderr).toBe("");
  }
}

describe("Feature: dev-setup, Property 2 (capture-event.ts)", () => {
  let repo: TempRepo;

  beforeAll(async () => {
    repo = await createTempRepo();
  });

  afterAll(async () => {
    await repo.cleanup();
  });

  // Each run spawns Node (about 0.2 s), so 30 runs keep the test well under a minute.
  test.prop([withTrigger], { numRuns: 30 })(
    "exits 0 with no stdout and records the exact stdin bytes in one new capture file",
    async ({ trigger, sample }) => {
      expect(sample.bytes.length).toBeLessThan(MAX_STDIN_BYTES);
      const before = await listCaptures(repo.dir);
      const result = await spawnHook("capture-event", {
        stdin: sample.bytes,
        cwd: repo.dir,
        env: repo.env,
        args: [trigger],
      });
      expectSafeExit(result, sample);
      const records = await newCaptures(repo.dir, before);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ trigger, truncated: false });
      expect(Buffer.from(records[0]?.stdin_base64 ?? "", "base64").equals(sample.bytes)).toBe(true);
    },
    60_000,
  );
});
