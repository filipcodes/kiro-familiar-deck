import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CACHE_EXCLUDE_LINE } from "./lib/cache-dir.ts";
import { SNAPSHOT_PATH } from "./lib/compaction.ts";
import { isOneLine, spawnHook, withTempRepo, type TempRepo } from "./test-helpers/spawn-hook.ts";

type Mode = "pre" | "post";

const EVENT_NAMES = { pre: "PreCompact", post: "PostCompact" } as const;

const ACTIVE_LINE =
  "Active spec task (restored after compaction): 2 Build it (spec demo, .kiro/specs/demo/tasks.md)\n";

function compactEvent(mode: Mode, cwd: string): string {
  return JSON.stringify({ hook_event_name: EVENT_NAMES[mode], cwd, session_id: "s-1" });
}

function runCompaction(
  repo: TempRepo,
  run: { mode: Mode; stdin?: string },
): ReturnType<typeof spawnHook> {
  const stdin = run.stdin ?? compactEvent(run.mode, repo.dir);
  return spawnHook("compaction", { stdin, cwd: repo.dir, env: repo.env, args: [run.mode] });
}

async function writeTasks(repo: TempRepo, tasksMd: string): Promise<void> {
  const dir = path.join(repo.dir, ".kiro", "specs", "demo");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "tasks.md"), tasksMd, "utf8");
}

async function excludeLineCount(repo: TempRepo): Promise<number> {
  const text = await readFile(path.join(repo.dir, ".git", "info", "exclude"), "utf8");
  return text.split("\n").filter((line) => line === CACHE_EXCLUDE_LINE).length;
}

describe("compaction hook script with an active task", { timeout: 30_000 }, () => {
  it("on PreCompact writes the snapshot and adds the exclude line once", async () => {
    await withTempRepo(async (repo) => {
      await writeTasks(repo, "- [x] 1 Plan\n- [-] 2 Build it\n");
      const first = await runCompaction(repo, { mode: "pre" });
      const second = await runCompaction(repo, { mode: "pre" });
      for (const result of [first, second]) {
        expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
      }
      const snapshot = await readFile(path.join(repo.dir, SNAPSHOT_PATH), "utf8");
      expect(JSON.parse(snapshot)).toEqual({ spec: "demo", task: "2 Build it" });
      expect(await excludeLineCount(repo)).toBe(1);
    });
  });

  it("on PostCompact prints the snapshot task even after tasks.md changed", async () => {
    await withTempRepo(async (repo) => {
      await writeTasks(repo, "- [-] 2 Build it\n");
      await runCompaction(repo, { mode: "pre" });
      await writeTasks(repo, "- [ ] 2 Build it\n");
      const result = await runCompaction(repo, { mode: "post" });
      expect(result).toMatchObject({ exitCode: 0, stdout: ACTIVE_LINE, stderr: "" });
    });
  });

  it("on PostCompact without a snapshot falls back to the live task list", async () => {
    await withTempRepo(async (repo) => {
      await writeTasks(repo, "- [-] 2 Build it\n");
      const result = await runCompaction(repo, { mode: "post" });
      expect(result).toMatchObject({ exitCode: 0, stdout: ACTIVE_LINE, stderr: "" });
    });
  });
});

describe("compaction hook script without usable input", { timeout: 30_000 }, () => {
  it("with no active task exits 0 with empty stdout on PreCompact and PostCompact", async () => {
    await withTempRepo(async (repo) => {
      await writeTasks(repo, "- [ ] 1 Open\n- [x] 2 Done\n");
      for (const mode of ["pre", "post"] as const) {
        const result = await runCompaction(repo, { mode });
        expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
      }
    });
  });

  it("on malformed stdin exits 0 with one stderr line and empty stdout", async () => {
    await withTempRepo(async (repo) => {
      await writeTasks(repo, "- [-] 2 Build it\n");
      for (const mode of ["pre", "post"] as const) {
        const result = await runCompaction(repo, { mode, stdin: "{not json" });
        expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
        expect(isOneLine(result.stderr)).toBe(true);
      }
    });
  });

  it("without a pre or post argument exits 0 with one stderr line", async () => {
    await withTempRepo(async (repo) => {
      const stdin = compactEvent("pre", repo.dir);
      const result = await spawnHook("compaction", { stdin, cwd: repo.dir, env: repo.env });
      expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
      expect(isOneLine(result.stderr)).toBe(true);
    });
  });
});
