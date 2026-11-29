import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { errorMessage } from "./diagnostic.ts";

export interface GitResult {
  /** True when git ran and exited with code 0. */
  ok: boolean;
  /** Exit code, or `null` when git could not start, was killed or timed out. */
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface RunGitOptions {
  /** Working directory for git. */
  cwd: string;
  /** Kill git after this many milliseconds. Default 10 000. */
  timeoutMs?: number;
  /** Environment for git, filtered by `gitEnv`. Default: `process.env`. */
  env?: NodeJS.ProcessEnv;
}

const DEFAULT_GIT_TIMEOUT_MS = 10_000;

/** Variables that point git at another repository; the list `git rev-parse --local-env-vars` prints. */
export const REPO_LOCAL_GIT_ENV = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
] as const;

const REPO_LOCAL_GIT_ENV_SET: ReadonlySet<string> = new Set(REPO_LOCAL_GIT_ENV);

/** The env for git: `env` without REPO_LOCAL_GIT_ENV, and with optional locks off (read-only use). */
export function gitEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && !REPO_LOCAL_GIT_ENV_SET.has(key.toUpperCase())) {
      result[key] = value;
    }
  }
  result["GIT_OPTIONAL_LOCKS"] = "0";
  return result;
}

/** Text without its one trailing newline; other whitespace can belong to a path and stays. */
export function stripTrailingNewline(text: string): string {
  return text.endsWith("\n") ? text.slice(0, -1) : text;
}

function appendError(stderr: string, extraError: string | undefined): string {
  if (extraError === undefined) {
    return stderr;
  }
  return stderr === "" ? extraError : `${stderr}\n${extraError}`;
}

async function isDirectory(dir: string): Promise<boolean> {
  try {
    return (await stat(dir)).isDirectory();
  } catch {
    return false;
  }
}

/** Runs `git <args>` with an argument array and no shell; never rejects, failures give `ok: false`. */
export async function runGit(args: readonly string[], options: RunGitOptions): Promise<GitResult> {
  if (!(await isDirectory(options.cwd))) {
    const stderr = `git working directory does not exist or is not a directory: ${options.cwd}`;
    return { ok: false, code: null, stdout: "", stderr };
  }
  return spawnGit(args, options);
}

function spawnGit(args: readonly string[], options: RunGitOptions): Promise<GitResult> {
  return new Promise<GitResult>((resolve) => {
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (code: number | null, extraError?: string): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: code === 0,
        code,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: appendError(Buffer.concat(stderr).toString("utf8"), extraError),
      });
    };
    try {
      // eslint-disable-next-line sonarjs/no-os-command-from-path -- dev tooling runs the user's own git from PATH.
      const child = spawn("git", [...args], {
        cwd: options.cwd,
        env: gitEnv(options.env ?? process.env),
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
      timer = setTimeout(() => {
        child.kill("SIGKILL");
        finish(null, "git timed out");
      }, options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS);
      child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
      child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
      child.once("error", (error) => {
        finish(null, errorMessage(error));
      });
      child.once("close", (code) => {
        finish(code);
      });
    } catch (error) {
      finish(null, errorMessage(error));
    }
  });
}

/** Absolute path of the repository's top-level directory, or `null` outside a git repository. */
export async function repoRoot(cwd: string): Promise<string | null> {
  const result = await runGit(["rev-parse", "--show-toplevel"], { cwd });
  const root = stripTrailingNewline(result.stdout);
  return result.ok && root !== "" ? root : null;
}

export type BranchState =
  { kind: "branch"; name: string } | { kind: "detached"; shortHash: string } | { kind: "unknown" };

/** Branch name (also unborn), short hash when detached, or `unknown` when git or the repo is missing. */
export async function currentBranch(cwd: string): Promise<BranchState> {
  const symbolic = await runGit(["symbolic-ref", "--quiet", "--short", "HEAD"], { cwd });
  const name = symbolic.stdout.trim();
  if (symbolic.ok && name !== "") {
    return { kind: "branch", name };
  }
  const hash = await runGit(["rev-parse", "--short", "HEAD"], { cwd });
  const shortHash = hash.stdout.trim();
  if (hash.ok && shortHash !== "") {
    return { kind: "detached", shortHash };
  }
  return { kind: "unknown" };
}

/** Arguments for the status command whose output `parsePorcelainZ` reads. */
export const STATUS_ARGS = ["status", "--porcelain=v1", "-z", "--untracked-files=all"] as const;

interface PorcelainRecord {
  path: string;
  /** Rename (`R`) or copy (`C`) records carry the source path in the next NUL-terminated field. */
  hasSource: boolean;
}

/** One `XY <path>` record; `null` for ignored (`!!`) records and records too short to hold a path. */
function parseRecord(record: string): PorcelainRecord | null {
  if (record.length < 4 || record[2] !== " ") {
    return null;
  }
  const status = record.slice(0, 2);
  if (status === "!!") {
    return null;
  }
  return { path: record.slice(3), hasSource: /[RC]/u.test(status) };
}

/** Changed paths from `git status --porcelain=v1 -z`, rename sources included, in order, deduplicated. */
export function parsePorcelainZ(output: string): string[] {
  const fields = output.split("\0");
  const paths = new Set<string>();
  for (let index = 0; index < fields.length; index += 1) {
    const record = parseRecord(fields[index] ?? "");
    if (record === null) {
      continue;
    }
    paths.add(record.path);
    if (record.hasSource) {
      index += 1;
      const source = fields[index] ?? "";
      if (source !== "") {
        paths.add(source);
      }
    }
  }
  return [...paths];
}

/** Changed and untracked-not-ignored paths relative to the repo root; `null` when git fails. */
export async function changedPaths(cwd: string): Promise<string[] | null> {
  const root = await repoRoot(cwd);
  if (root === null) {
    return null;
  }
  const result = await runGit(STATUS_ARGS, { cwd: root });
  return result.ok ? parsePorcelainZ(result.stdout) : null;
}
