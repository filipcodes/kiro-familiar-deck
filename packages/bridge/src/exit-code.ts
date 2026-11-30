const EXIT_CODE_PATTERN = /Exit Code: (-?\d+)/gu;

/** The last `Exit Code: <int>` in an `execute_bash` `tool_response`, or `null` when there is none. */
export function parseExitCode(toolResponse: string): number | null {
  const last = [...toolResponse.matchAll(EXIT_CODE_PATTERN)].at(-1);
  if (last?.[1] === undefined) return null;
  const code = Number(last[1]);
  return Number.isSafeInteger(code) ? code : null;
}
