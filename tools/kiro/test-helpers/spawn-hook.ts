import { spawn } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runGit } from "../lib/git.ts";

/** Absolute path of `tools/kiro/`, where every Hook_Script lives. */
export const TOOLS_KIRO_DIR = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Absolute path of the Repo root. */
export const REPO_ROOT = path.resolve(TOOLS_KIRO_DIR, "..", "..");

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function assertOutsideRepo(dir: string): void {
  if (isInside(REPO_ROOT, dir)) {
    throw new Error(`refusing to use ${dir}: it is inside the Repo (${REPO_ROOT})`);
  }
}

export interface TempRepo {
  /** Absolute, symlink-free path of the repository's working tree. */
  dir: string;
  /** Env that isolates git from global and system config; `spawnHook` passes it to the hook too. */
  env: Record<string, string>;
  cleanup(): Promise<void>;
}

export interface TempRepoOptions {
  /** Create an empty initial commit on `main`, so `HEAD` exists. Default `true`. */
  initialCommit?: boolean;
}

const ISOLATED_GITCONFIG = `[user]
\tname = Hook Test
\temail = hook-test@example.invalid
[commit]
\tgpgsign = false
[init]
\tdefaultBranch = main
`;

interface InitRepoOptions {
  readonly env: NodeJS.ProcessEnv;
  readonly initialCommit: boolean;
}

async function initRepo(dir: string, options: InitRepoOptions): Promise<void> {
  const steps: string[][] = [["init", "--quiet", "--initial-branch=main"]];
  if (options.initialCommit) {
    steps.push(["commit", "--quiet", "--allow-empty", "--message", "initial commit"]);
  }
  for (const args of steps) {
    const result = await runGit(args, { cwd: dir, env: options.env });
    if (!result.ok) {
      throw new Error(`git ${args.join(" ")} failed in ${dir}: ${result.stderr.trim()}`);
    }
  }
}

/** Creates a git repository in a fresh OS temp directory, never inside the Repo; call `cleanup()`. */
export async function createTempRepo(options: TempRepoOptions = {}): Promise<TempRepo> {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), "kfd-hook-")));
  const cleanup = (): Promise<void> => rm(base, { recursive: true, force: true });
  try {
    assertOutsideRepo(base);
    const dir = path.join(base, "repo");
    const gitconfig = path.join(base, "gitconfig");
    await mkdir(dir);
    await writeFile(gitconfig, ISOLATED_GITCONFIG, "utf8");
    const env = { GIT_CONFIG_GLOBAL: gitconfig, GIT_CONFIG_NOSYSTEM: "1" };
    await initRepo(dir, {
      env: { ...hookBaseEnv(), ...env },
      initialCommit: options.initialCommit ?? true,
    });
    return { dir, env, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

/** Creates a temporary repository, runs `body` in it and always removes it afterwards. */
export async function withTempRepo<T>(
  body: (repo: TempRepo) => Promise<T>,
  options: TempRepoOptions = {},
): Promise<T> {
  const repo = await createTempRepo(options);
  try {
    return await body(repo);
  } finally {
    await repo.cleanup();
  }
}

/** The test env without `KIRO_*`, `GIT_*` and `NODE_OPTIONS`, which would leak the real session or repo. */
export function hookBaseEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (
      value === undefined ||
      key.startsWith("KIRO_") ||
      key.startsWith("GIT_") ||
      key === "NODE_OPTIONS"
    ) {
      continue;
    }
    env[key] = value;
  }
  return env;
}

export interface SpawnHookOptions {
  /** Bytes (or UTF-8 text) written to the hook's stdin. */
  stdin: Uint8Array | string;
  /** Extra environment, applied after `hookBaseEnv()` and the temp repo's git isolation env. */
  env?: NodeJS.ProcessEnv;
  /** Working directory outside the Repo (pass a `TempRepo`'s `env` too); default: fresh temp repo. */
  cwd?: string;
  /** Extra command-line arguments after the script path. */
  args?: readonly string[];
  /** Kill the hook after this many milliseconds. Default 30 000. */
  timeoutMs?: number;
  /** Write `stdin` but never end it, to exercise the read deadline. Default `false`. */
  keepStdinOpen?: boolean;
}

export interface SpawnHookResult {
  /** Exit code, or `null` when the process was killed by a signal. */
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** The working directory the hook ran in (already removed when it was a fresh repository). */
  cwd: string;
}

function scriptPath(script: string): string {
  const file = path.resolve(TOOLS_KIRO_DIR, script.endsWith(".ts") ? script : `${script}.ts`);
  if (!isInside(TOOLS_KIRO_DIR, file)) {
    throw new Error(`hook script ${script} is not under ${TOOLS_KIRO_DIR}`);
  }
  return file;
}

interface NodeRun {
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly stdin: Uint8Array;
  readonly timeoutMs: number;
  readonly keepStdinOpen: boolean;
}

function runNode(run: NodeRun): Promise<SpawnHookResult> {
  const { args, cwd, env, stdin, timeoutMs } = run;
  return new Promise<SpawnHookResult>((resolvePromise, reject) => {
    const child = spawn(process.execPath, [...args], {
      cwd,
      env,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.stdin.on("error", () => {
      // EPIPE: the hook exited without reading all of stdin. That is allowed.
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (exitCode, signal) => {
      clearTimeout(timer);
      child.stdin.destroy();
      resolvePromise({
        exitCode,
        signal,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        timedOut,
        cwd,
      });
    });
    if (run.keepStdinOpen) {
      child.stdin.write(stdin);
    } else {
      child.stdin.end(stdin);
    }
  });
}

function definedEntries(env: NodeJS.ProcessEnv): Record<string, string> {
  const defined: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) {
      defined[key] = value;
    }
  }
  return defined;
}

/** Runs `node tools/kiro/<script>.ts` in a temp git repo outside the Repo, so hooks never touch it. */
export async function spawnHook(
  script: string,
  options: SpawnHookOptions,
): Promise<SpawnHookResult> {
  const { stdin } = options;
  const run = {
    args: [scriptPath(script), ...(options.args ?? [])],
    stdin: typeof stdin === "string" ? Buffer.from(stdin, "utf8") : stdin,
    timeoutMs: options.timeoutMs ?? 30_000,
    keepStdinOpen: options.keepStdinOpen ?? false,
  };
  const extraEnv = definedEntries(options.env ?? {});
  if (options.cwd !== undefined) {
    const cwd = await realpath(options.cwd);
    assertOutsideRepo(cwd);
    return runNode({ ...run, cwd, env: { ...hookBaseEnv(), ...extraEnv } });
  }
  return withTempRepo((repo) =>
    runNode({ ...run, cwd: repo.dir, env: { ...hookBaseEnv(), ...repo.env, ...extraEnv } }),
  );
}

/** True when `text` is exactly one non-empty line, with or without a trailing newline. */
export function isOneLine(text: string): boolean {
  return /^[^\r\n]+\r?\n?$/u.test(text);
}

/** True when stderr looks like Node's uncaught-exception report (stack frames or `Node.js vX`). */
export function looksLikeUncaughtException(stderr: string): boolean {
  return /^Node\.js v\d+/mu.test(stderr) || /^[ \t]+at[ \t]/mu.test(stderr);
}
