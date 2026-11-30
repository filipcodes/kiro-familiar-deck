import { describe, expect, it } from "vitest";
import { isOneLine, spawnHook } from "./test-helpers/spawn-hook.ts";

function preToolUse(toolInput: Record<string, unknown>): string {
  const event = {
    hook_event_name: "PreToolUse",
    cwd: "/work/repo",
    session_id: "s-1",
    tool_name: "fs_write",
    tool_input: toolInput,
  };
  return JSON.stringify(event);
}

describe("guards hook script", { timeout: 30_000 }, () => {
  it("exits 2 with a one-line reason for a secret file", async () => {
    const result = await spawnHook("guards", { stdin: preToolUse({ path: "/w/.env", text: "" }) });
    expect(result).toMatchObject({ exitCode: 2, stdout: "", timedOut: false });
    expect(isOneLine(result.stderr)).toBe(true);
  });

  it("exits 0 silently for a normal file", async () => {
    const stdin = preToolUse({ path: "/w/src/a.ts", text: "x" });
    const result = await spawnHook("guards", { stdin });
    expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
  });

  it("exits 0 on malformed stdin", async () => {
    const result = await spawnHook("guards", { stdin: "{not json" });
    expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
  });
});
