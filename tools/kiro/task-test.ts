import path from "node:path";
import { repoRoot } from "./lib/git.ts";
import { checkEnv, excerpt, failureReason, passed, runPnpm } from "./lib/run-check.ts";
import { runHook, type HookContext, type HookResult } from "./lib/run-hook.ts";
import { stringField, type RawEvent } from "./lib/stdin.ts";

// PostTaskExec Hook_Script: runs the full test suite (`pnpm test`) at the repo root; a failure exits 1 with the output on stderr.

/** Time for `pnpm test`; the run is killed (process group) when it is used up. */
const TEST_BUDGET_MS = 580_000;

/** Handler deadline: the test budget plus slack; the Hook_File timeout (600 s) exceeds it plus the stdin deadline. */
const TASK_TEST_DEADLINE_MS = 590_000;

function report(reason: string, output: string): string {
  const head = `task-test: pnpm test failed (${reason}); fix the failing tests before the next task.`;
  const text = excerpt(output);
  return text === "" ? head : `${head}\n--- last lines:\n${text}`;
}

async function handle(event: RawEvent, context: HookContext): Promise<HookResult> {
  const cwd = path.resolve(context.cwd, stringField(event, "cwd") ?? ".");
  const root = await repoRoot(cwd);
  if (root === null) {
    return { exitCode: 0, stderr: "task-test: not inside a git repository; tests not run" };
  }
  const env = checkEnv(context.env);
  const result = await runPnpm({ args: ["test"], cwd: root, env, timeoutMs: TEST_BUDGET_MS });
  if (passed(result)) {
    return { exitCode: 0 };
  }
  return { exitCode: 1, stderr: report(failureReason(result), result.output) };
}

void runHook({
  name: "task-test",
  trigger: "PostTaskExec",
  handlerDeadlineMs: TASK_TEST_DEADLINE_MS,
  handle,
});
