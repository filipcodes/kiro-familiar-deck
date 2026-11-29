/** Triggers the Capture_Hook records, spelled as in https://kiro.dev/docs/hooks/types/ and the IDE 1.0 trigger table. */
export const CAPTURE_TRIGGERS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PostFileSave",
  "Stop",
  "PreCompact",
  "PostCompact",
  "PostTaskExec",
  "SubagentStop",
] as const;

/** The command form used in the Repo's own `.kiro/hooks/capture.json`. */
const REPO_COMMAND = /^node tools\/kiro\/capture-event\.ts ([A-Za-z]+)$/u;

/** A `'` inside a single-quoted shell word: close the quote, an escaped quote, reopen. */
const ESCAPED_QUOTE = "'\\''";

export type InstalledHookFile = { ok: true; text: string } | { ok: false; problem: string };

type RewrittenEntry = { hook: Record<string, unknown> } | { problem: string };

/** Quotes `value` as one POSIX shell word; a `'` becomes `'\''`. */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", ESCAPED_QUOTE)}'`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rewriteEntry(entry: unknown, scriptPath: string): RewrittenEntry {
  if (!isRecord(entry) || !isRecord(entry["action"])) {
    return { problem: "a hook entry has no action object" };
  }
  const action = entry["action"];
  const command = action["command"];
  const trigger = typeof command === "string" ? REPO_COMMAND.exec(command)?.[1] : undefined;
  if (trigger === undefined || trigger !== entry["trigger"]) {
    return { problem: `unexpected capture command ${JSON.stringify(command)}` };
  }
  const absolute = `node ${shellQuote(scriptPath)} ${trigger}`;
  return { hook: { ...entry, action: { ...action, command: absolute }, enabled: false } };
}

/** The Demo_Workspace copy of the Repo's capture.json: absolute, shell-quoted script path, every entry disabled. */
export function installedHookFile(template: unknown, scriptPath: string): InstalledHookFile {
  if (!isRecord(template) || !Array.isArray(template["hooks"])) {
    return { ok: false, problem: "the template has no hooks array" };
  }
  const hooks: Record<string, unknown>[] = [];
  for (const entry of template["hooks"] as unknown[]) {
    const rewritten = rewriteEntry(entry, scriptPath);
    if ("problem" in rewritten) {
      return { ok: false, problem: rewritten.problem };
    }
    hooks.push(rewritten.hook);
  }
  return { ok: true, text: `${JSON.stringify({ ...template, hooks }, null, 2)}\n` };
}
