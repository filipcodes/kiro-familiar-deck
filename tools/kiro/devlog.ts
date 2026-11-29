import { appendFile, mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { appendEntry, collectEntry, DEVLOG_PATH } from "./lib/devlog.ts";
import { repoRoot } from "./lib/git.ts";
import { runHook, type HookContext, type HookResult } from "./lib/run-hook.ts";
import type { RawEvent } from "./lib/stdin.ts";

// Stop Hook_Script: appends one Devlog_Entry to `<repo root>/docs/kiro/devlog.jsonl`, always exit 0.

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readPrior(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined;
    }
    throw error;
  }
}

/** The git top level of the event `cwd`, else that `cwd`; it must be an existing directory. */
async function devlogRoot(event: RawEvent, context: HookContext): Promise<string> {
  const raw = event["cwd"];
  const cwd = path.resolve(context.cwd, typeof raw === "string" ? raw : ".");
  const root = (await repoRoot(cwd)) ?? cwd;
  if (!(await stat(root)).isDirectory()) {
    throw new Error(`devlog root is not a directory: ${root}`);
  }
  return root;
}

async function handle(event: RawEvent, context: HookContext): Promise<HookResult> {
  const root = await devlogRoot(event, context);
  const entry = await collectEntry({ root, event, env: context.env, now: new Date() });
  const file = path.join(root, DEVLOG_PATH);
  await mkdir(path.dirname(file), { recursive: true });
  const prior = await readPrior(file);
  const base = prior ?? "";
  // O_APPEND writes only the new suffix, so prior bytes are never rewritten.
  await appendFile(file, appendEntry(prior, entry).slice(base.length), "utf8");
  return { exitCode: 0 };
}

void runHook({ name: "devlog", trigger: "Stop", handle });
