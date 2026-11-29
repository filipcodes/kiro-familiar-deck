import { mkdtemp, readFile, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withTempRepo } from "../test-helpers/spawn-hook.ts";
import { CACHE_DIR, CACHE_EXCLUDE_LINE, ensureCacheDir, lineSuffix } from "./cache-dir.ts";
import { runGit } from "./git.ts";

function countLines(text: string, line: string): number {
  return text.split(/\r?\n/u).filter((entry) => entry === line).length;
}

describe("lineSuffix", () => {
  it("appends the line, adding a newline only when the text lacks one", () => {
    expect(lineSuffix("", "/x/")).toBe("/x/\n");
    expect(lineSuffix("a\n", "/x/")).toBe("/x/\n");
    expect(lineSuffix("a", "/x/")).toBe("\n/x/\n");
  });

  it("returns an empty suffix when the line is already present, also with CRLF", () => {
    expect(lineSuffix("a\n/x/\nb\n", "/x/")).toBe("");
    expect(lineSuffix("a\r\n/x/\r\n", "/x/")).toBe("");
    expect(lineSuffix("/x/y\n", "/x/")).toBe("/x/\n");
  });
});

describe("ensureCacheDir", { timeout: 30_000 }, () => {
  it("creates the cache dir and adds the exclude line once, leaving .gitignore alone", async () => {
    await withTempRepo(async (repo) => {
      const dir = await ensureCacheDir(repo.dir);
      await ensureCacheDir(repo.dir);
      expect(dir).toBe(path.join(repo.dir, CACHE_DIR));
      expect((await stat(dir)).isDirectory()).toBe(true);
      const exclude = await readFile(path.join(repo.dir, ".git", "info", "exclude"), "utf8");
      expect(countLines(exclude, CACHE_EXCLUDE_LINE)).toBe(1);
      await expect(stat(path.join(repo.dir, ".gitignore"))).rejects.toThrow();
      const ignored = await runGit(["check-ignore", "-q", ".kiro/.cache/x.json"], {
        cwd: repo.dir,
      });
      expect(ignored.ok).toBe(true);
    });
  });

  it("writes the exclude line to the shared info/exclude from a linked worktree", async () => {
    await withTempRepo(async (repo) => {
      const worktree = path.join(path.dirname(repo.dir), "wt");
      const added = await runGit(["worktree", "add", "--quiet", "--detach", worktree], {
        cwd: repo.dir,
        env: { ...process.env, ...repo.env },
      });
      expect(added.ok).toBe(true);
      await ensureCacheDir(worktree);
      const exclude = await readFile(path.join(repo.dir, ".git", "info", "exclude"), "utf8");
      expect(countLines(exclude, CACHE_EXCLUDE_LINE)).toBe(1);
      await expect(stat(path.join(worktree, CACHE_DIR))).resolves.toBeDefined();
    });
  });

  it("creates the cache dir outside a git repository without failing", async () => {
    const base = await realpath(await mkdtemp(path.join(tmpdir(), "kfd-cache-")));
    try {
      const dir = await ensureCacheDir(base);
      expect((await stat(dir)).isDirectory()).toBe(true);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});
