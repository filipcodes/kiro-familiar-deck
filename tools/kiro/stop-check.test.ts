import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runGit } from "./lib/git.ts";
import {
  hookBaseEnv,
  isOneLine,
  spawnHook,
  withTempRepo,
  type SpawnHookResult,
  type TempRepo,
} from "./test-helpers/spawn-hook.ts";

// Stub `pnpm`: logs "<package dir> <script>" and fails when the package holds a `fail-<script>` file.
const STUB_PNPM = `#!/bin/sh
echo "$(basename "$PWD") $2" >> "$STOP_CHECK_LOG"
if [ -f "./fail-$2" ]; then
  echo "stub output before the failure"
  echo "boom in $2" >&2
  exit 1
fi
echo "ok $2"
`;

interface StubPackage {
  readonly name: string;
  readonly scripts: readonly string[];
  readonly failing?: readonly string[];
}

async function writePackage(repo: TempRepo, pkg: StubPackage): Promise<void> {
  const dir = path.join(repo.dir, "packages", pkg.name);
  await mkdir(dir, { recursive: true });
  const scripts = Object.fromEntries(pkg.scripts.map((script) => [script, `echo ${script}`]));
  await writeFile(path.join(dir, "package.json"), JSON.stringify({ name: pkg.name, scripts }));
  for (const script of pkg.failing ?? []) {
    await writeFile(path.join(dir, `fail-${script}`), "");
  }
}

async function commitAll(repo: TempRepo): Promise<void> {
  const env = { ...hookBaseEnv(), ...repo.env };
  for (const args of [
    ["add", "-A"],
    ["commit", "--quiet", "--message", "fixture"],
  ]) {
    const result = await runGit(args, { cwd: repo.dir, env });
    expect(result.stderr).toBe("");
  }
}

async function runStopCheck(repo: TempRepo, stdin?: string): Promise<SpawnHookResult> {
  const bin = path.join(repo.dir, "..", "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, "pnpm"), STUB_PNPM);
  await chmod(path.join(bin, "pnpm"), 0o755);
  const event = { hook_event_name: "Stop", cwd: repo.dir, session_id: "s-1" };
  const env = {
    ...repo.env,
    PATH: `${bin}${path.delimiter}${process.env["PATH"] ?? ""}`,
    STOP_CHECK_LOG: path.join(repo.dir, "..", "pnpm.log"),
  };
  return spawnHook("stop-check", { stdin: stdin ?? JSON.stringify(event), cwd: repo.dir, env });
}

async function pnpmCalls(repo: TempRepo): Promise<string[]> {
  try {
    const log = await readFile(path.join(repo.dir, "..", "pnpm.log"), "utf8");
    return log.split("\n").filter((line) => line !== "");
  } catch {
    return [];
  }
}

describe("stop-check hook script", { timeout: 30_000 }, () => {
  it("exits 0 silently and runs nothing when no package changed", async () => {
    await withTempRepo(async (repo) => {
      await writePackage(repo, { name: "a", scripts: ["typecheck", "test"] });
      await commitAll(repo);
      await writeFile(path.join(repo.dir, "README.md"), "changed outside packages\n");
      const result = await runStopCheck(repo);
      expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
      expect(await pnpmCalls(repo)).toEqual([]);
    });
  });

  it("runs the existing typecheck and test scripts of exactly the changed packages", async () => {
    await withTempRepo(async (repo) => {
      await writePackage(repo, { name: "unchanged", scripts: ["typecheck", "test"] });
      await commitAll(repo);
      await writePackage(repo, { name: "b", scripts: ["test", "lint"] });
      await writePackage(repo, { name: "a", scripts: ["typecheck", "test"] });
      const result = await runStopCheck(repo);
      expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
      expect(await pnpmCalls(repo)).toEqual(["a typecheck", "a test", "b test"]);
    });
  });

  it("exits 1 with every failing check's output on stderr and nothing on stdout", async () => {
    await withTempRepo(async (repo) => {
      await writePackage(repo, { name: "a", scripts: ["typecheck", "test"], failing: ["test"] });
      await writePackage(repo, { name: "b", scripts: ["typecheck"], failing: ["typecheck"] });
      const result = await runStopCheck(repo);
      expect(result).toMatchObject({ exitCode: 1, stdout: "", timedOut: false });
      expect(result.stderr).toContain("2 check(s) failed");
      expect(result.stderr).toContain("--- packages/a: pnpm run test (exit 1)");
      expect(result.stderr).toContain("--- packages/b: pnpm run typecheck (exit 1)");
      expect(result.stderr).toContain("stub output before the failure");
      expect(result.stderr).toContain("boom in typecheck");
      expect(await pnpmCalls(repo)).toEqual(["a typecheck", "a test", "b typecheck"]);
    });
  });

  it("on malformed stdin exits 0 with one stderr line and runs no check", async () => {
    await withTempRepo(async (repo) => {
      await writePackage(repo, { name: "a", scripts: ["test"], failing: ["test"] });
      const result = await runStopCheck(repo, "{not json");
      expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
      expect(isOneLine(result.stderr)).toBe(true);
      expect(await pnpmCalls(repo)).toEqual([]);
    });
  });
});
