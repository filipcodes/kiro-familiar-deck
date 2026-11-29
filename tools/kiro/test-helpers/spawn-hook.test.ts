import { access } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, spawnHook, withTempRepo } from "./spawn-hook.ts";

const EVENT = JSON.stringify({ hook_event_name: "PreToolUse", cwd: "/workspace/w" });

function isInsideRepo(dir: string): boolean {
  const rel = path.relative(REPO_ROOT, dir);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

describe("spawnHook", { timeout: 20_000 }, () => {
  it("runs a hook script in a fresh temp repo outside the Repo and removes it", async () => {
    const result = await spawnHook("test-helpers/sample-hook", {
      stdin: EVENT,
      args: ["echo"],
      env: { KIRO_SESSION_ID: "env-session" },
    });
    expect(result).toMatchObject({ exitCode: 0, signal: null, timedOut: false, stderr: "" });
    expect(result.stdout).toBe('{"session":"env-session"}');
    expect(isInsideRepo(result.cwd)).toBe(false);
    await expect(access(result.cwd)).rejects.toThrow();
  });

  it("runs in a given temp repo", async () => {
    await withTempRepo(async (repo) => {
      const result = await spawnHook("test-helpers/sample-hook", {
        stdin: EVENT,
        cwd: repo.dir,
        env: repo.env,
      });
      expect(result.cwd).toBe(repo.dir);
      expect(result.exitCode).toBe(0);
    });
  });

  it("refuses a cwd inside the Repo and a script outside tools/kiro", async () => {
    await expect(
      spawnHook("test-helpers/sample-hook", { stdin: "", cwd: REPO_ROOT }),
    ).rejects.toThrow(/inside the Repo/u);
    await expect(spawnHook("../../package.json", { stdin: "" })).rejects.toThrow(/is not under/u);
  });
});
