import { describe, expect, it } from "vitest";
import { isOneLine, spawnHook } from "./test-helpers/spawn-hook.ts";

function promptEvent(prompt: string): string {
  return JSON.stringify({ hook_event_name: "UserPromptSubmit", cwd: "/work/repo", prompt });
}

describe("prompt-guard hook script", { timeout: 30_000 }, () => {
  it("blocks a prompt with a GitHub token", async () => {
    const token = `ghp_${"a1".repeat(12)}`;
    const result = await spawnHook("prompt-guard", { stdin: promptEvent(`use ${token} here`) });
    expect(result).toMatchObject({ exitCode: 0, timedOut: false });
    expect(JSON.parse(result.stdout)).toEqual({ decision: "block" });
    expect(isOneLine(result.stderr)).toBe(true);
    expect(result.stderr).not.toContain(token);
  });

  it("exits 0 silently for a clean prompt and for malformed stdin", async () => {
    const clean = await spawnHook("prompt-guard", { stdin: promptEvent("fix the tests") });
    expect(clean).toMatchObject({ exitCode: 0, stdout: "", stderr: "" });
    const malformed = await spawnHook("prompt-guard", { stdin: "[]" });
    expect(malformed).toMatchObject({ exitCode: 0, stdout: "" });
  });
});
