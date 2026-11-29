import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isOneLine,
  spawnHook,
  withTempRepo,
  type SpawnHookResult,
  type TempRepo,
} from "./test-helpers/spawn-hook.ts";

// Stub `pnpm`: logs "<dir> <args>"; with a `fail-test` file it prints 50 lines, then one stderr line, and fails.
const STUB_PNPM = `#!/bin/sh
echo "$(basename "$PWD") $*" >> "$TASK_TEST_LOG"
if [ -f "./fail-test" ]; then
  i=1
  while [ "$i" -le 50 ]; do echo "stub line $i"; i=$((i + 1)); done
  sleep 0.2
  echo "FAIL boom.test.ts" >&2
  exit 1
fi
echo "all tests passed"
`;

interface Run {
  readonly stdin?: string;
  /** Event `cwd`, relative to the repo; default the repo root. */
  readonly eventCwd?: string;
}

async function runTaskTest(repo: TempRepo, run: Run = {}): Promise<SpawnHookResult> {
  const bin = path.join(repo.dir, "..", "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, "pnpm"), STUB_PNPM);
  await chmod(path.join(bin, "pnpm"), 0o755);
  const cwd = path.join(repo.dir, run.eventCwd ?? ".");
  const event = { hook_event_name: "PostTaskExec", cwd, session_id: "s-1" };
  const env = {
    ...repo.env,
    PATH: `${bin}${path.delimiter}${process.env["PATH"] ?? ""}`,
    TASK_TEST_LOG: path.join(repo.dir, "..", "pnpm.log"),
  };
  return spawnHook("task-test", { stdin: run.stdin ?? JSON.stringify(event), cwd: repo.dir, env });
}

async function pnpmCalls(repo: TempRepo): Promise<string[]> {
  try {
    const log = await readFile(path.join(repo.dir, "..", "pnpm.log"), "utf8");
    return log.split("\n").filter((line) => line !== "");
  } catch {
    return [];
  }
}

describe("task-test hook script", { timeout: 30_000 }, () => {
  it("runs pnpm test once at the git root and exits 0 silently on pass", async () => {
    await withTempRepo(async (repo) => {
      await mkdir(path.join(repo.dir, "packages", "a"), { recursive: true });
      const result = await runTaskTest(repo, { eventCwd: "packages/a" });
      expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
      expect(await pnpmCalls(repo)).toEqual(["repo test"]);
    });
  });

  it("exits 1 with the last 40 output lines on stderr and nothing on stdout on failure", async () => {
    await withTempRepo(async (repo) => {
      await writeFile(path.join(repo.dir, "fail-test"), "");
      const result = await runTaskTest(repo);
      expect(result).toMatchObject({ exitCode: 1, stdout: "", timedOut: false });
      expect(result.stderr).toContain("task-test: pnpm test failed (exit 1)");
      expect(result.stderr).toContain("FAIL boom.test.ts");
      expect(result.stderr).toContain("stub line 12\n");
      expect(result.stderr).not.toContain("stub line 11\n");
      expect(await pnpmCalls(repo)).toEqual(["repo test"]);
    });
  });

  it("on malformed stdin exits 0 with one stderr line and does not call pnpm", async () => {
    await withTempRepo(async (repo) => {
      await writeFile(path.join(repo.dir, "fail-test"), "");
      const result = await runTaskTest(repo, { stdin: "{not json" });
      expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
      expect(isOneLine(result.stderr)).toBe(true);
      expect(await pnpmCalls(repo)).toEqual([]);
    });
  });
});
