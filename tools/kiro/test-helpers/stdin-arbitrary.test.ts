import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { executeHook, type HookDefinition } from "../lib/run-hook.ts";
import { parseEvent } from "../lib/stdin.ts";
import { HOOK_TRIGGERS, stdinArbitrary, type StdinKind } from "./stdin-arbitrary.ts";

const withTrigger = fc
  .constantFrom(...HOOK_TRIGGERS)
  .chain((trigger) => stdinArbitrary({ trigger }).map((sample) => ({ trigger, sample })));

describe("stdinArbitrary", () => {
  test.prop([withTrigger])(
    "labels a sample malformed exactly when parseEvent rejects it for the hook's trigger",
    ({ trigger, sample }) => {
      expect(parseEvent(sample.bytes, { hookEventNames: [trigger] }).ok).toBe(!sample.malformed);
    },
  );

  test.prop([stdinArbitrary({ trigger: "Stop" })])(
    "matches executeHook's default event-name check",
    async (sample) => {
      const definition: HookDefinition = {
        name: "probe",
        trigger: "Stop",
        handle: () => ({ exitCode: 0, stdout: "handled" }),
      };
      const stdin = { bytes: sample.bytes, truncated: false } as const;
      const output = await executeHook(definition, { stdin, env: {}, cwd: "/workspace" });
      expect(output.stdout === "handled").toBe(!sample.malformed);
    },
  );

  it("generates every kind, including object-shaped wrong-shape samples", () => {
    const samples = fc.sample(stdinArbitrary({ trigger: "PreToolUse" }), { numRuns: 2000 });
    const kinds = new Set<StdinKind>(samples.map((sample) => sample.kind));
    expect(kinds.size).toBe(10);
    const objects = samples.filter(
      (sample) =>
        sample.kind === "wrong-shape-json" && sample.bytes.toString("utf8").startsWith("{"),
    );
    expect(objects.length).toBeGreaterThan(0);
  });
});
