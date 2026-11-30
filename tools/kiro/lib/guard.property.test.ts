// Feature: dev-setup, Property 4: the write guard denies .gitignore bodies that hide .kiro and allows harmless ones.
import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { ignoresKiro } from "./gitignore.ts";
import { decideGuard } from "./guard.ts";

// Path segments of the probe paths; a harmless name must not equal one of them.
const PROBE_SEGMENTS = new Set(["hooks", "x.json", "steering", "a.md", "specs", "s", "tasks.md"]);

const harmlessName: fc.Arbitrary<string> = fc
  .stringMatching(/^\.?[a-z0-9][a-z0-9_.-]{0,10}\/?$/u)
  .filter((name) => !name.startsWith(".k") && !PROBE_SEGMENTS.has(name.replace(/\/$/u, "")));

const comment: fc.Arbitrary<string> = fc
  .stringMatching(/^[ -~]{0,20}$/u)
  .map((text) => `# ${text}`);

const harmlessLine: fc.Arbitrary<string> = fc.oneof(
  harmlessName,
  fc.constantFrom("*.log", "node_modules/", ""),
  comment,
);

const harmlessLines = fc.array(harmlessLine, { maxLength: 6 });

const hidingRule = fc.constantFrom(
  ".kiro",
  ".kiro/",
  "/.kiro",
  ".kiro/*",
  ".kiro/**",
  ".k*",
  ".*",
  "*",
);

const earlierNegations = fc.array(
  fc.constantFrom("!.kiro", "!.kiro/", "!/.kiro", "!.kiro/hooks/x.json"),
  { maxLength: 2 },
);

const hidingBody: fc.Arbitrary<string> = fc
  .tuple(harmlessLines, earlierNegations, hidingRule, harmlessLines)
  .map(([before, negations, rule, after]) => [...before, ...negations, rule, ...after].join("\n"));

const harmlessBody: fc.Arbitrary<string> = harmlessLines.map((lines) => lines.join("\n"));

function decide(body: string): ReturnType<typeof decideGuard> {
  return decideGuard({
    toolName: "fs_write",
    toolInput: { path: "/work/repo/.gitignore", text: body },
    gitignoreIgnoresKiro: ignoresKiro,
  });
}

describe("Property 4: .gitignore guard", { timeout: 120_000 }, () => {
  // Each run spawns git twice, so 50 runs keep the test short.
  test.prop([hidingBody], { numRuns: 50 })("denies a body that hides .kiro", async (body) => {
    expect((await decide(body)).allow).toBe(false);
  });

  // Each run spawns git twice, so 50 runs keep the test short.
  test.prop([harmlessBody], { numRuns: 50 })("allows a harmless body", async (body) => {
    expect(await decide(body)).toEqual({ allow: true });
  });
});
