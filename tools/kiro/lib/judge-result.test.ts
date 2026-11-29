import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseJudgeResult } from "./judge-result.ts";

async function readFixture(name: string): Promise<unknown> {
  const url = new URL(`../fixtures/judge/${name}`, import.meta.url);
  return JSON.parse(await readFile(url, "utf8")) as unknown;
}

describe("parseJudgeResult", () => {
  it("accepts the valid sample Judge_Result (Requirement 20.8)", async () => {
    const result = parseJudgeResult(await readFixture("judge-result.valid.json"));
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.scores.technological_implementation).toBe(8.5);
  });

  it("rejects the invalid sample with one readable line per issue path", async () => {
    const result = parseJudgeResult(await readFixture("judge-result.invalid.json"));
    expect(result.ok).toBe(false);
    const error = result.ok ? "" : result.error;
    expect(error).not.toContain("\n");
    expect(error).toMatch(/scores\.technological_implementation: Too big/u);
    expect(error).toMatch(/scores\.design: Invalid input: expected number, received string/u);
    expect(error).toMatch(
      /scores\.presentation: Invalid input: expected number, received undefined/u,
    );
  });

  it("rejects unknown keys, bad scopes and non-objects without throwing", async () => {
    const valid = (await readFixture("judge-result.valid.json")) as Record<string, unknown>;
    expect(parseJudgeResult({ ...valid, x: 1 })).toEqual({
      ok: false,
      error: '(root): Unrecognized key: "x"',
    });
    const badScope = parseJudgeResult({ ...valid, scope: "packages/../x" });
    expect(badScope.ok ? "" : badScope.error).toMatch(/^scope: Invalid string/u);
    expect(parseJudgeResult(null)).toEqual({
      ok: false,
      error: "(root): Invalid input: expected object, received null",
    });
  });

  it("returns an error instead of throwing when reading the value throws", () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("boom");
        },
      },
    );
    expect(parseJudgeResult(hostile)).toEqual({ ok: false, error: "Error: boom" });
  });
});
