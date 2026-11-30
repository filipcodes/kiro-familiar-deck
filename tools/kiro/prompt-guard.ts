import { runHook, type HookResult } from "./lib/run-hook.ts";
import { stringField, type RawEvent } from "./lib/stdin.ts";

// UserPromptSubmit Hook_Script: blocks a prompt that contains a secret-looking token.

const SECRET_PATTERNS: readonly RegExp[] = [
  /ghp_[A-Za-z0-9]{20,}/u,
  /github_pat_\w{20,}/u,
  /AKIA[0-9A-Z]{16}/u,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/u,
];

/** True when `prompt` contains a token that looks like a secret. */
function containsSecret(prompt: string): boolean {
  return SECRET_PATTERNS.some((pattern) => pattern.test(prompt));
}

function handle(event: RawEvent): HookResult {
  if (!containsSecret(stringField(event, "prompt") ?? "")) {
    return { exitCode: 0 };
  }
  return {
    exitCode: 0,
    stdout: `${JSON.stringify({ decision: "block" })}\n`,
    stderr: "prompt-guard: the prompt contains a secret-looking token; remove it and resend",
  };
}

void runHook({ name: "prompt-guard", trigger: "UserPromptSubmit", handle });
