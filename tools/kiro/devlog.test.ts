import { access, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEVLOG_PATH, parseEntry } from "./lib/devlog.ts";
import { isOneLine, spawnHook, withTempRepo, type TempRepo } from "./test-helpers/spawn-hook.ts";

function stopEvent(cwd: string, sessionId: string): string {
  return JSON.stringify({ hook_event_name: "Stop", cwd, session_id: sessionId });
}

function runDevlog(repo: TempRepo, stdin: string): ReturnType<typeof spawnHook> {
  return spawnHook("devlog", { stdin, cwd: repo.dir, env: repo.env });
}

function readDevlog(repo: TempRepo): Promise<string> {
  return readFile(path.join(repo.dir, DEVLOG_PATH), "utf8");
}

describe("devlog hook script", { timeout: 30_000 }, () => {
  it("appends one Devlog_Entry at the repo root for a Stop event from a subdirectory", async () => {
    await withTempRepo(async (repo) => {
      const sub = path.join(repo.dir, "sub");
      await mkdir(sub);
      const result = await runDevlog(repo, stopEvent(sub, "s-1"));
      expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
      const lines = (await readDevlog(repo)).split("\n");
      expect(lines).toHaveLength(2);
      expect(lines[1]).toBe("");
      expect(parseEntry(lines[0] ?? "")).toMatchObject({ session_id: "s-1" });
    });
  });

  it("appends a second line and leaves the first byte-identical", async () => {
    await withTempRepo(async (repo) => {
      await runDevlog(repo, stopEvent(repo.dir, "s-1"));
      const first = await readDevlog(repo);
      const result = await runDevlog(repo, stopEvent(repo.dir, "s-2"));
      expect(result).toMatchObject({ exitCode: 0, stderr: "" });
      const second = await readDevlog(repo);
      expect(second.startsWith(first)).toBe(true);
      const added = second.slice(first.length);
      expect(added.endsWith("\n")).toBe(true);
      expect(isOneLine(added)).toBe(true);
      expect(parseEntry(added.trimEnd())).toMatchObject({ session_id: "s-2" });
    });
  });

  it("on malformed stdin exits 0 with one stderr line and writes no Devlog", async () => {
    await withTempRepo(async (repo) => {
      const result = await runDevlog(repo, "{not json");
      expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
      expect(isOneLine(result.stderr)).toBe(true);
      await expect(access(path.join(repo.dir, DEVLOG_PATH))).rejects.toThrow();
    });
  });
});
