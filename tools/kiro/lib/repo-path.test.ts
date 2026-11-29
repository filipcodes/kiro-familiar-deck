import { existsSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isInsideRoot, physicalPath, resolveSavedPath } from "./repo-path.ts";

interface Tree {
  /** Temp base as `mkdtemp` returned it; on macOS it runs through the `/var` symlink. */
  base: string;
  realBase: string;
  repo: string;
  realRepo: string;
}

async function makeTree(): Promise<Tree> {
  const base = await mkdtemp(path.join(tmpdir(), "kfd-repo-path-"));
  const realBase = await realpath(base);
  const repo = path.join(base, "Repo");
  await mkdir(path.join(repo, "packages", "a", "src"), { recursive: true });
  await mkdir(path.join(base, "outside"));
  await mkdir(path.join(base, "Repo2"));
  await writeFile(path.join(repo, "packages", "a", "src", "x.ts"), "", "utf8");
  await writeFile(path.join(base, "outside", "y.ts"), "", "utf8");
  await symlink(path.join(base, "outside"), path.join(repo, "link-out"));
  await symlink(path.join(repo, "packages"), path.join(base, "link-in"));
  return { base, realBase, repo, realRepo: path.join(realBase, "Repo") };
}

let tree: Tree;

beforeAll(async () => {
  tree = await makeTree();
});

afterAll(async () => {
  await rm(tree.base, { recursive: true, force: true });
});

describe("resolveSavedPath inside the repo", () => {
  it("resolves a relative path against the real repo root", () => {
    expect(resolveSavedPath("packages/a/src/x.ts", tree.repo)).toEqual({
      path: path.join(tree.realRepo, "packages", "a", "src", "x.ts"),
      insideRepo: true,
    });
  });

  it("accepts the repo root itself and a not-yet-existing file", () => {
    expect(resolveSavedPath(".", tree.repo)).toEqual({ path: tree.realRepo, insideRepo: true });
    expect(resolveSavedPath(path.join(tree.repo, "packages", "a", "new.ts"), tree.repo)).toEqual({
      path: path.join(tree.realRepo, "packages", "a", "new.ts"),
      insideRepo: true,
    });
  });

  it("follows a symlink outside the repo that points into it", () => {
    const result = resolveSavedPath(path.join(tree.base, "link-in", "a", "src", "x.ts"), tree.repo);
    expect(result).toEqual({
      path: path.join(tree.realRepo, "packages", "a", "src", "x.ts"),
      insideRepo: true,
    });
  });

  it("matches the repo root case-insensitively on a case-insensitive volume", (context) => {
    if (!existsSync(path.join(tree.base, "REPO"))) {
      context.skip();
    }
    const result = resolveSavedPath(path.join(tree.base, "REPO", "packages", "a"), tree.repo);
    expect(result).toEqual({ path: path.join(tree.realRepo, "packages", "a"), insideRepo: true });
  });
});

describe("resolveSavedPath outside the repo", () => {
  it("rejects `..` paths that climb out of the repo", () => {
    const result = resolveSavedPath("packages/../../outside/y.ts", tree.repo);
    expect(result).toEqual({
      path: path.join(tree.realBase, "outside", "y.ts"),
      insideRepo: false,
    });
    expect(resolveSavedPath("nope/deeper/../../../outside/z.ts", tree.repo).insideRepo).toBe(false);
  });

  it("rejects a sibling whose name starts with the repo name", () => {
    expect(resolveSavedPath("../Repo2/x.ts", tree.repo).insideRepo).toBe(false);
  });

  it("follows a symlink inside the repo that points out of it", () => {
    expect(resolveSavedPath("link-out/y.ts", tree.repo)).toEqual({
      path: path.join(tree.realBase, "outside", "y.ts"),
      insideRepo: false,
    });
    expect(resolveSavedPath("link-out/missing/new.ts", tree.repo).insideRepo).toBe(false);
  });

  it("resolves `..` after a symlink physically, as the OS does", () => {
    const result = resolveSavedPath("link-out/../Repo/packages", tree.repo);
    expect(result).toEqual({
      path: path.join(tree.realBase, "Repo", "packages"),
      insideRepo: true,
    });
    expect(resolveSavedPath("link-out/../outside/y.ts", tree.repo).insideRepo).toBe(false);
  });

  it("rejects empty paths and paths with a NUL byte", () => {
    expect(resolveSavedPath("", tree.repo)).toEqual({ path: "", insideRepo: false });
    expect(resolveSavedPath("packages/a\0.ts", tree.repo)).toEqual({ path: "", insideRepo: false });
  });
});

describe("helpers", () => {
  it("bounds the inside check at a path segment", () => {
    expect(isInsideRoot("/app", "/app")).toBe(true);
    expect(isInsideRoot("/app", "/app/x")).toBe(true);
    expect(isInsideRoot("/app", "/apple")).toBe(false);
    expect(isInsideRoot("/", "/anything")).toBe(true);
  });

  it("keeps a missing tail lexical below the deepest existing directory", () => {
    expect(physicalPath(path.join(tree.base, "gone", "a", "..", "b"))).toBe(
      path.join(tree.realBase, "gone", "b"),
    );
  });
});
