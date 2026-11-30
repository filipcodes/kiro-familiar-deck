import { ignoresKiro } from "./lib/gitignore.ts";
import { decideGuard } from "./lib/guard.ts";
import { runHook, type HookResult } from "./lib/run-hook.ts";
import { stringField, type RawEvent } from "./lib/stdin.ts";

// PreToolUse Hook_Script for write tools: exit 2 blocks the call, exit 0 lets it through.

async function handle(event: RawEvent): Promise<HookResult> {
  const decision = await decideGuard({
    toolName: stringField(event, "tool_name") ?? "",
    toolInput: event["tool_input"],
    gitignoreIgnoresKiro: ignoresKiro,
  });
  return decision.allow ? { exitCode: 0 } : { exitCode: 2, stderr: `guards: ${decision.reason}` };
}

void runHook({
  name: "guards",
  trigger: "PreToolUse",
  schema: { required: { tool_name: "string" } },
  onError: 2,
  handle,
});
