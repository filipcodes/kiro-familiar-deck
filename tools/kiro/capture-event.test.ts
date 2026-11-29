import { spawnSync } from "node:child_process";
import {
  access,
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CAPTURE_DIR } from "./lib/capture.ts";
import { hookBaseEnv, isOneLine, spawnHook, TOOLS_KIRO_DIR } from "./test-helpers/spawn-hook.ts";

interface StoredRecord {
  name: string;
  trigger: string;
  stdin_base64: string;
  truncated: boolean;
}

const FILE_NAME = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[A-Za-z\d]+-[\da-f]{16}\.json$/u;

async function withTempDir<T>(body: (dir: string) => Promise<T>): Promise<T> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), "kfd-capture-cli-")));
  try {
    return await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function readCaptures(workspace: string): Promise<StoredRecord[]> {
  const dir = path.join(workspace, CAPTURE_DIR);
  const names = await readdir(dir);
  const read = names.map(async (name) => {
    const record = JSON.parse(await readFile(path.join(dir, name), "utf8")) as StoredRecord;
    return { ...record, name };
  });
  return Promise.all(read);
}

function decoded(record: StoredRecord | undefined): Buffer {
  return Buffer.from(record?.stdin_base64 ?? "", "base64");
}

function postToolUse(cwd: string): string {
  return JSON.stringify({ hook_event_name: "PostToolUse", cwd, session_id: "s-1", tool_name: "x" });
}

describe("capture-event in a Demo_Workspace", { timeout: 30_000 }, () => {
  it("writes one record with the exact stdin bytes, exit 0 and no output", async () => {
    await withTempDir(async (demo) => {
      const stdin = postToolUse(demo);
      const result = await spawnHook("capture-event", { stdin, cwd: demo, args: ["PostToolUse"] });
      expect(result).toMatchObject({ exitCode: 0, stdout: "", stderr: "", timedOut: false });
      const records = await readCaptures(demo);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ trigger: "PostToolUse", truncated: false });
      expect(records[0]?.name).toMatch(FILE_NAME);
      expect(decoded(records[0]).toString("utf8")).toBe(stdin);
    });
  });

  it("still records malformed stdin and prints one diagnostic line", async () => {
    await withTempDir(async (demo) => {
      const stdin = Uint8Array.from([0x7b, 0xff, 0xfe, 0x00, 0x0a]);
      const result = await spawnHook("capture-event", { stdin, cwd: demo, args: ["PreToolUse"] });
      expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
      expect(isOneLine(result.stderr)).toBe(true);
      expect(result.stderr).toContain("malformed stdin");
      const records = await readCaptures(demo);
      expect(records).toHaveLength(1);
      expect(records[0]?.trigger).toBe("PreToolUse");
      expect(decoded(records[0]).equals(Buffer.from(stdin))).toBe(true);
    });
  });

  it("labels a capture without a trigger argument as unknown", async () => {
    await withTempDir(async (demo) => {
      const result = await spawnHook("capture-event", { stdin: postToolUse(demo), cwd: demo });
      expect(result).toMatchObject({ exitCode: 0, stdout: "" });
      expect(isOneLine(result.stderr)).toBe(true);
      const records = await readCaptures(demo);
      expect(records).toHaveLength(1);
      expect(records[0]?.trigger).toBe("unknown");
    });
  });
});

async function copyToolsKiro(repo: string): Promise<string> {
  const dest = path.join(repo, "tools", "kiro");
  await mkdir(dest, { recursive: true });
  await copyFile(
    path.join(TOOLS_KIRO_DIR, "capture-event.ts"),
    path.join(dest, "capture-event.ts"),
  );
  await copyFile(path.join(TOOLS_KIRO_DIR, "package.json"), path.join(dest, "package.json"));
  await cp(path.join(TOOLS_KIRO_DIR, "lib"), path.join(dest, "lib"), {
    recursive: true,
    filter: (source) => !source.endsWith(".test.ts"),
  });
  return path.join(dest, "capture-event.ts");
}

interface CopyRun {
  readonly script: string;
  readonly cwd: string;
  readonly stdin: string;
}

function runCopy(run: CopyRun): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [run.script, "PostToolUse"], {
    cwd: run.cwd,
    env: hookBaseEnv(),
    input: run.stdin,
    encoding: "utf8",
    timeout: 20_000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

describe("capture-event run from a copy of tools/kiro", { timeout: 30_000 }, () => {
  it("refuses inside that copy's repo and writes outside it", async () => {
    await withTempDir(async (base) => {
      const repo = path.join(base, "repo");
      const script = await copyToolsKiro(repo);
      const sub = path.join(repo, "tools");
      for (const cwd of [repo, sub]) {
        const result = runCopy({ script, cwd, stdin: postToolUse(cwd) });
        expect(result).toMatchObject({ status: 0, stdout: "" });
        expect(isOneLine(result.stderr)).toBe(true);
        expect(result.stderr).toContain("refusing to capture inside the Repo");
        expect(await exists(path.join(cwd, CAPTURE_DIR))).toBe(false);
      }
      const demo = path.join(base, "demo");
      await mkdir(demo);
      const outside = runCopy({ script, cwd: demo, stdin: postToolUse(demo) });
      expect(outside).toMatchObject({ status: 0, stdout: "", stderr: "" });
      expect(await readCaptures(demo)).toHaveLength(1);
    });
  });

  it("refuses a `.capture` directory that is a symlink into the repo", async () => {
    await withTempDir(async (base) => {
      const repo = path.join(base, "repo");
      const script = await copyToolsKiro(repo);
      const demo = path.join(base, "demo");
      await mkdir(demo);
      await mkdir(path.join(repo, "target"));
      await symlink(path.join(repo, "target"), path.join(demo, CAPTURE_DIR));
      const result = runCopy({ script, cwd: demo, stdin: postToolUse(demo) });
      expect(result).toMatchObject({ status: 0, stdout: "" });
      expect(isOneLine(result.stderr)).toBe(true);
      expect(result.stderr).toContain("resolves inside the Repo");
      expect(await readdir(path.join(repo, "target"))).toEqual([]);
    });
  });
});
