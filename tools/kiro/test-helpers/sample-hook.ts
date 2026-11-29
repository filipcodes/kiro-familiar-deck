import { runHook, type HookDefinition, type HookResult } from "../lib/run-hook.ts";
import { resolveSessionId, type RawEvent } from "../lib/stdin.ts";

// Test-only PreToolUse Hook_Script run through spawnHook; never import it, it calls runHook on load.
type SampleMode = "echo" | "throw" | "hang" | "stray" | "bad-code";

const SAMPLE_HANDLER_DEADLINE_MS = 300; // short, so the `hang` test stays fast

function echo(event: RawEvent): HookResult {
  return { exitCode: 0, stdout: JSON.stringify({ session: resolveSessionId(event, process.env) }) };
}

function neverSettle(): void {
  // Never calls resolve or reject: the handler hangs until the handler deadline.
}

async function stray(): Promise<HookResult> {
  void Promise.reject(new Error("stray rejection"));
  await new Promise((resolve) => setTimeout(resolve, 100));
  return { exitCode: 0, stdout: "handler result after the stray error" };
}

const HANDLERS: Record<SampleMode, (event: RawEvent) => HookResult | Promise<HookResult>> = {
  echo,
  throw: () => {
    throw new Error("handler failed\nwith a second line");
  },
  hang: () => new Promise<HookResult>(neverSettle),
  stray,
  "bad-code": () => ({ exitCode: 7 }),
};

function isMode(value: string | undefined): value is SampleMode {
  return value !== undefined && Object.hasOwn(HANDLERS, value);
}

const mode = process.argv[2];
const handler = isMode(mode) ? HANDLERS[mode] : echo;

const definition: HookDefinition = {
  name: "sample-hook",
  trigger: "PreToolUse",
  onError: 2,
  handlerDeadlineMs: SAMPLE_HANDLER_DEADLINE_MS,
  handle: handler,
};

void runHook(definition);
