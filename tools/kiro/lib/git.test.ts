import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hookBaseEnv, withTempRepo, type TempRepo } from "../test-helpers/spawn-hook.ts";
import {
  changedPaths,
  currentBranch,
  gitEnv,
  parsePorcelainZ,
  repoRoot,
  runGit,
  stripTrailingNewline,
} from "./git.ts";

function repoEnv(repo: TempRepo): NodeJS.ProcessEnv {
  return { ...hookBaseEnv(), ...repo.env };
}

async function git(repo: TempRepo, args: readonly string[]): Promise<void> {
  const result = await runGit(args, { cwd: repo.dir, env: repoEnv(repo) });
  if (!result.ok) {
    throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  }
}

describe("pure helpers", () => {
  it("strips only the trailing newline", () => {
    expect(stripTrailingNewline("/r/repo \n")).toBe("/r/repo ");
    expect(stripTrailingNewline(" a ")).toBe(" a ");
  });

  it("drops repository-local GIT_* variables and keeps config isolation", () => {
    const env = gitEnv({
      GIT_DIR: "/elsewhere/.git",
      GIT_WORK_TREE: "/elsewhere",
      GIT_INDEX_FILE: "/elsewhere/index",
      GIT_PREFIX: "sub/",
      GIT_CONFIG_GLOBAL: "/cfg/gitconfig",
      PATH: "/usr/bin",
    });
    expect(env).toEqual({
      GIT_CONFIG_GLOBAL: "/cfg/gitconfig",
      PATH: "/usr/bin",
      GIT_OPTIONAL_LOCKS: "0",
    });
  });

  it("parses porcelain -z renames, deletions and paths with spaces", () => {
    const output = [
      "R  new name.ts",
      "old name.ts",
      " D gone.ts",
      "?? dir/a b.txt",
      "!! ignored.log",
      "",
    ];
    expect(parsePorcelainZ(output.join("\0"))).toEqual([
      "new name.ts",
      "old name.ts",
      "gone.ts",
      "dir/a b.txt",
    ]);
  });
});

describe("runGit", () => {
  it("reports a missing cwd instead of spawn ENOENT", async () => {
    const result = await runGit(["status"], { cwd: "/nonexistent/kfd-git-test" });
    expect(result).toMatchObject({ ok: false, code: null, stdout: "" });
    expect(result.stderr).toContain("does not exist");
  });

  it("ignores GIT_DIR from the environment", async () => {
    await withTempRepo(async (repo) => {
      const env = { ...repoEnv(repo), GIT_DIR: path.join(repo.dir, "..", "elsewhere.git") };
      const result = await runGit(["rev-parse", "--show-toplevel"], { cwd: repo.dir, env });
      expect(result.ok).toBe(true);
      expect(stripTrailingNewline(result.stdout)).toBe(repo.dir);
    });
  });
});

describe("repo state", { timeout: 20_000 }, () => {
  it("keeps a trailing space in the repository root", async () => {
    await withTempRepo(async (repo) => {
      const spaced = `${repo.dir} `;
      await rename(repo.dir, spaced);
      expect(await repoRoot(spaced)).toBe(spaced);
      expect(await changedPaths(spaced)).toEqual([]);
    });
  });

  it("returns null outside a repository and unknown for the branch", async () => {
    await withTempRepo(async (repo) => {
      const outside = path.join(repo.dir, "..", "plain");
      await mkdir(outside);
      expect(await repoRoot(outside)).toBeNull();
      expect(await changedPaths(outside)).toBeNull();
      expect(await currentBranch(outside)).toEqual({ kind: "unknown" });
    });
  });

  it("reads the branch, the detached hash and changed paths", async () => {
    await withTempRepo(async (repo) => {
      expect(await currentBranch(repo.dir)).toEqual({ kind: "branch", name: "main" });
      await writeFile(path.join(repo.dir, "a file.txt"), "x", "utf8");
      expect(await changedPaths(repo.dir)).toEqual(["a file.txt"]);
      await git(repo, ["checkout", "--quiet", "--detach"]);
      expect(await currentBranch(repo.dir)).toMatchObject({ kind: "detached" });
    });
  });
});
