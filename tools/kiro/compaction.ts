import path from "node:path";
import { restoreCompactionOutput, writeCompactionSnapshot } from "./lib/compaction.ts";
import { repoRoot } from "./lib/git.ts";
import { runHook, type HookContext, type HookDefinition, type HookResult } from "./lib/run-hook.ts";
import { stringField, type RawEvent } from "./lib/stdin.ts";

// PreCompact (`compaction.ts pre`) and PostCompact (`compaction.ts post`) Hook_Script; always exits 0.

async function eventRoot(event: RawEvent, context: HookContext): Promise<string> {
  const cwd = path.resolve(context.cwd, stringField(event, "cwd") ?? ".");
  return (await repoRoot(cwd)) ?? cwd;
}

async function handlePre(event: RawEvent, context: HookContext): Promise<HookResult> {
  await writeCompactionSnapshot(await eventRoot(event, context));
  return { exitCode: 0 }; // never 2: that would cancel the compaction
}

async function handlePost(event: RawEvent, context: HookContext): Promise<HookResult> {
  const stdout = await restoreCompactionOutput(await eventRoot(event, context));
  return { exitCode: 0, stdout };
}

const DEFINITIONS: Readonly<Record<string, HookDefinition>> = {
  pre: { name: "compaction", trigger: "PreCompact", onError: 0, handle: handlePre },
  post: { name: "compaction", trigger: "PostCompact", onError: 0, handle: handlePost },
};

const mode = process.argv[2] ?? "";
const definition = Object.hasOwn(DEFINITIONS, mode) ? DEFINITIONS[mode] : undefined;
if (definition === undefined) {
  process.stderr.write(
    `compaction: expected argument "pre" or "post", got ${JSON.stringify(mode)}\n`,
  );
} else {
  void runHook(definition);
}
