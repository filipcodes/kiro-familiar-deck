import { readFile } from "node:fs/promises";
import path from "node:path";
import { changedPackages } from "./lib/changed-packages.ts";
import { errorMessage } from "./lib/diagnostic.ts";
import { changedPaths, repoRoot } from "./lib/git.ts";
import { checkEnv, excerpt, failureReason, passed, runPnpm } from "./lib/run-check.ts";
import { runHook, type HookContext, type HookResult } from "./lib/run-hook.ts";
import { stringField, type RawEvent } from "./lib/stdin.ts";

// Stop Hook_Script: runs `typecheck` and `test` of each Changed_Package; any failure exits 1 with the output on stderr.

/** Package scripts the hook runs, in this order, when the package defines them. */
const CHECK_SCRIPTS = ["typecheck", "test"] as const;

/** Time for all checks together; later checks get what is left. */
const CHECK_BUDGET_MS = 280_000;

/** Handler deadline: the check budget plus slack; the Hook_File timeout (300 s) exceeds it plus the stdin deadline. */
const STOP_CHECK_DEADLINE_MS = 290_000;

interface Failure {
  readonly title: string;
  readonly output: string;
}

interface CheckRun {
  readonly root: string;
  readonly env: NodeJS.ProcessEnv;
  /** `Date.now()` value after which no check starts and a running check is killed. */
  readonly deadline: number;
}

type ScriptsRead = { ok: true; scripts: ReadonlySet<string> } | { ok: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMissingPath(error: unknown): boolean {
  return (
    error instanceof Error && "code" in error && ["ENOENT", "ENOTDIR"].includes(String(error.code))
  );
}

function scriptsOf(text: string): ScriptsRead {
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: `package.json is not valid JSON: ${errorMessage(error)}` };
  }
  const scripts = isRecord(manifest) ? manifest["scripts"] : undefined;
  if (!isRecord(scripts)) {
    return { ok: true, scripts: new Set() };
  }
  const names = Object.keys(scripts).filter((name) => typeof scripts[name] === "string");
  return { ok: true, scripts: new Set(names) };
}

/** Script names in `<dir>/package.json`; a missing manifest (deleted package) has none. */
async function packageScripts(dir: string): Promise<ScriptsRead> {
  let text: string;
  try {
    text = await readFile(path.join(dir, "package.json"), "utf8");
  } catch (error) {
    if (isMissingPath(error)) {
      return { ok: true, scripts: new Set() };
    }
    return { ok: false, reason: `package.json could not be read: ${errorMessage(error)}` };
  }
  return scriptsOf(text);
}

interface Check {
  readonly pkg: string;
  readonly script: string;
}

async function runCheck(check: Check, run: CheckRun): Promise<Failure | null> {
  const title = `${check.pkg}: pnpm run ${check.script}`;
  const timeoutMs = run.deadline - Date.now();
  if (timeoutMs <= 0) {
    const budget = String(CHECK_BUDGET_MS / 1000);
    return { title: `${title} (not run: the ${budget} s check budget ran out)`, output: "" };
  }
  const cwd = path.join(run.root, check.pkg);
  const result = await runPnpm({ args: ["run", check.script], cwd, env: run.env, timeoutMs });
  if (passed(result)) {
    return null;
  }
  return { title: `${title} (${failureReason(result)})`, output: result.output };
}

/** Runs CHECK_SCRIPTS for each package in order and collects every failure. */
async function runChecks(packages: ReadonlySet<string>, run: CheckRun): Promise<Failure[]> {
  const failures: Failure[] = [];
  for (const pkg of packages) {
    const read = await packageScripts(path.join(run.root, pkg));
    if (!read.ok) {
      failures.push({ title: `${pkg}: ${read.reason}`, output: "" });
      continue;
    }
    for (const script of CHECK_SCRIPTS.filter((name) => read.scripts.has(name))) {
      const failure = await runCheck({ pkg, script }, run);
      if (failure !== null) {
        failures.push(failure);
      }
    }
  }
  return failures;
}

function report(failures: readonly Failure[]): string {
  const count = String(failures.length);
  const sections = failures.map((failure) => {
    const text = excerpt(failure.output);
    return text === "" ? `--- ${failure.title}` : `--- ${failure.title}, last lines:\n${text}`;
  });
  const head = `stop-check: ${count} check(s) failed in the changed packages; fix them before finishing.`;
  return [head, ...sections].join("\n");
}

async function handle(event: RawEvent, context: HookContext): Promise<HookResult> {
  const cwd = path.resolve(context.cwd, stringField(event, "cwd") ?? ".");
  const root = await repoRoot(cwd);
  const paths = root === null ? null : await changedPaths(root);
  if (root === null || paths === null) {
    return { exitCode: 0, stderr: "stop-check: git status unavailable; no checks run" };
  }
  const packages = changedPackages(paths);
  if (packages.size === 0) {
    return { exitCode: 0 };
  }
  const env = checkEnv(context.env);
  const failures = await runChecks(packages, { root, env, deadline: Date.now() + CHECK_BUDGET_MS });
  return failures.length === 0 ? { exitCode: 0 } : { exitCode: 1, stderr: report(failures) };
}

void runHook({
  name: "stop-check",
  trigger: "Stop",
  handlerDeadlineMs: STOP_CHECK_DEADLINE_MS,
  handle,
});
