import { errorMessage, oneLine } from "./diagnostic.ts";
import { parseEvent, readStdin, type EventSchema, type RawEvent, type StdinRead } from "./stdin.ts";

/** Hook triggers named in the Kiro hook documentation (`https://kiro.dev/docs/hooks/types/`). */
export type HookTrigger =
  | "PreToolUse"
  | "PermissionRequest"
  | "PostToolUse"
  | "SessionStart"
  | "Stop"
  | "SubagentStop"
  | "UserPromptSubmit"
  | "PreTaskExec"
  | "PostTaskExec"
  | "PreCompact"
  | "PostCompact"
  | "PostFileCreate"
  | "PostFileSave"
  | "PostFileDelete";

/** Safe exit codes: 0 is the no-op code of every trigger (https://kiro.dev/docs/hooks/actions/). */
export const SAFE_EXIT_CODES = {
  PreToolUse: 0, // non-zero would block the action
  PermissionRequest: 0, // with no stdout, Kiro shows its own prompt
  PostToolUse: 0, // non-zero reports a hook error to the agent
  SessionStart: 0, // non-zero reports a hook error to the agent
  Stop: 0, // non-zero reports a hook error to the agent
  SubagentStop: 0, // 1 would send the subagent back to work
  UserPromptSubmit: 0, // non-zero would block the prompt
  PreTaskExec: 0, // non-zero reports a hook error to the agent
  PostTaskExec: 0, // non-zero reports a hook error to the agent
  PreCompact: 0, // 2 would cancel compaction
  PostCompact: 0, // non-zero reports a hook error to the agent
  PostFileCreate: 0, // non-zero reports a hook error to the agent
  PostFileSave: 0, // non-zero reports a hook error to the agent
  PostFileDelete: 0, // non-zero reports a hook error to the agent
} as const satisfies Record<HookTrigger, number>;

/** Exit codes a hook may use, from https://kiro.dev/docs/hooks/types/ and https://kiro.dev/docs/hooks/actions/ */
export const DOCUMENTED_EXIT_CODES: Readonly<Record<HookTrigger, readonly number[]>> = {
  PreToolUse: [0, 2], // 2 blocks the tool call
  PermissionRequest: [0, 2], // 2 denies the tool call
  PostToolUse: [0, 1], // 1 reports a hook error with stderr
  SessionStart: [0, 1], // 1 shows stderr as a warning
  Stop: [0, 1], // 1 sends stderr to the agent
  SubagentStop: [0, 1], // 1 sends the subagent stderr as one more instruction
  UserPromptSubmit: [0, 1], // 1 blocks the prompt
  PreTaskExec: [0, 1], // 1 reports a hook error with stderr
  PostTaskExec: [0, 1], // 1 reports a hook error with stderr
  PreCompact: [0, 2], // 2 cancels the compaction
  PostCompact: [0, 1], // 1 reports a hook error with stderr
  PostFileCreate: [0, 1], // 1 reports a hook error with stderr
  PostFileSave: [0, 1], // 1 reports a hook error with stderr
  PostFileDelete: [0, 1], // 1 reports a hook error with stderr
};

/** Default handler deadline; a Hook_File timeout must exceed it plus STDIN_DEADLINE_MS. */
export const HANDLER_DEADLINE_MS = 10_000;

/** True when `code` is in the documented exit-code set of `trigger`. */
export function isDocumentedExitCode(trigger: HookTrigger, code: number): boolean {
  return DOCUMENTED_EXIT_CODES[trigger].includes(code);
}

/** What a handler wants the hook process to emit. */
export interface HookResult {
  exitCode: number;
  stdout?: string;
  stderr?: string;
}

/** What a hook emits on Malformed_Stdin; no `stderr`, the runner writes the one diagnostic line. */
export interface MalformedResult {
  exitCode: number;
  stdout?: string;
}

export interface HookContext {
  /** The raw stdin bytes, for hooks that record or inspect the input itself. */
  readonly bytes: Buffer;
  readonly env: NodeJS.ProcessEnv;
  readonly cwd: string;
}

export interface HookDefinition {
  /** Script name, used as the prefix of every diagnostic line, e.g. `guards`. */
  readonly name: string;
  readonly trigger: HookTrigger;
  /** Trigger-specific field checks; `hookEventNames` defaults to `[trigger]`. */
  readonly schema?: EventSchema;
  /** Exit code when the handler throws or returns an undocumented code after a good parse. */
  readonly onError?: number;
  /** Handler deadline in ms (default HANDLER_DEADLINE_MS); on expiry the safe code is used. */
  readonly handlerDeadlineMs?: number;
  /** Called with a well-formed event. May throw; the runner converts the error. */
  handle(event: RawEvent, context: HookContext): HookResult | Promise<HookResult>;
  /** Called on Malformed_Stdin for hooks with work left (e.g. session context); default: safe code. */
  onMalformed?(reason: string, context: HookContext): MalformedResult | Promise<MalformedResult>;
}

/** The input `executeHook` runs a definition against. */
export interface HookInput {
  readonly stdin: StdinRead;
  readonly env: NodeJS.ProcessEnv;
  readonly cwd: string;
}

/** The streams and exit code the hook process emits. */
export interface HookOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** How far a run got; stray errors use it to pick their exit code. */
interface Progress {
  parsed: boolean;
  settled: boolean;
  final: boolean;
}

/** A complete stderr line: the text flattened to one line plus a trailing newline. */
function diagnosticLine(text: string): string {
  return `${oneLine(text)}\n`;
}

function withTrailingNewline(text: string): string {
  return text === "" || text.endsWith("\n") ? text : `${text}\n`;
}

function safeExitCode(definition: HookDefinition): number {
  return SAFE_EXIT_CODES[definition.trigger];
}

/** The `onError` code when it is documented for the trigger, otherwise the safe code. */
export function errorExitCode(definition: HookDefinition): number {
  const code = definition.onError;
  return code !== undefined && isDocumentedExitCode(definition.trigger, code)
    ? code
    : safeExitCode(definition);
}

function handlerDeadline(definition: HookDefinition): number {
  const ms = definition.handlerDeadlineMs;
  return ms !== undefined && Number.isFinite(ms) && ms > 0 ? ms : HANDLER_DEADLINE_MS;
}

function eventSchema(definition: HookDefinition): EventSchema {
  const schema = definition.schema ?? {};
  return { ...schema, hookEventNames: schema.hookEventNames ?? [definition.trigger] };
}

function failure(exitCode: number, text: string): HookOutput {
  return { exitCode, stdout: "", stderr: diagnosticLine(text) };
}

const TIMED_OUT = Symbol("timed out");

/** Races `work` against a ref'd timer, so a never-settling handler cannot end the process early. */
async function withDeadline<T>(
  work: () => T | Promise<T>,
  ms: number,
): Promise<T | typeof TIMED_OUT> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => {
      resolve(TIMED_OUT);
    }, ms);
  });
  const running = (async (): Promise<T> => work())(); // a synchronous throw becomes a rejection
  try {
    return await Promise.race([running, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

interface Malformed {
  readonly reason: string;
  readonly context: HookContext;
}

async function malformedOutput(
  definition: HookDefinition,
  malformed: Malformed,
): Promise<HookOutput> {
  const prefix = `${definition.name}: malformed stdin: ${malformed.reason}`;
  if (definition.onMalformed === undefined) {
    return failure(safeExitCode(definition), prefix);
  }
  try {
    const result = await definition.onMalformed(malformed.reason, malformed.context);
    const documented = isDocumentedExitCode(definition.trigger, result.exitCode);
    return {
      exitCode: documented ? result.exitCode : safeExitCode(definition),
      stdout: result.stdout ?? "",
      stderr: diagnosticLine(prefix),
    };
  } catch (error) {
    return failure(safeExitCode(definition), `${prefix}; internal error: ${errorMessage(error)}`);
  }
}

interface Handled {
  readonly event: RawEvent;
  readonly context: HookContext;
}

async function handledOutput(definition: HookDefinition, handled: Handled): Promise<HookOutput> {
  const { name, trigger } = definition;
  const ms = handlerDeadline(definition);
  try {
    const result = await withDeadline(() => definition.handle(handled.event, handled.context), ms);
    if (result === TIMED_OUT) {
      const limit = String(ms);
      return failure(
        safeExitCode(definition),
        `${name}: handler did not finish within ${limit} ms`,
      );
    }
    if (!isDocumentedExitCode(trigger, result.exitCode)) {
      const code = String(result.exitCode);
      return failure(
        errorExitCode(definition),
        `${name}: exit code ${code} is not documented for ${trigger}`,
      );
    }
    return {
      exitCode: result.exitCode,
      stdout: result.stdout ?? "",
      stderr: withTrailingNewline(result.stderr ?? ""),
    };
  } catch (error) {
    return failure(errorExitCode(definition), `${name}: internal error: ${errorMessage(error)}`);
  }
}

interface Run {
  readonly input: HookInput;
  readonly progress: Progress;
}

async function execute(definition: HookDefinition, run: Run): Promise<HookOutput> {
  const { stdin, env, cwd } = run.input;
  const context: HookContext = { bytes: stdin.bytes, env, cwd };
  try {
    const parsed = parseEvent(stdin, eventSchema(definition));
    if (!parsed.ok) {
      return await malformedOutput(definition, { reason: parsed.reason, context });
    }
    run.progress.parsed = true;
    return await handledOutput(definition, { event: parsed.event, context });
  } catch (error) {
    const code = run.progress.parsed ? errorExitCode(definition) : safeExitCode(definition);
    return failure(code, `${definition.name}: internal error: ${errorMessage(error)}`);
  } finally {
    run.progress.settled = true;
  }
}

/** Parses stdin, runs the handler under its deadline and maps the outcome to streams. Never rejects. */
export function executeHook(definition: HookDefinition, input: HookInput): Promise<HookOutput> {
  return execute(definition, { input, progress: { parsed: false, settled: false, final: false } });
}

function writeAll(stream: NodeJS.WritableStream, text: string): Promise<void> {
  if (text === "") {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    try {
      stream.write(text, () => {
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

function currentDirectory(): string {
  try {
    return process.cwd();
  } catch {
    return ".";
  }
}

function ignoreStreamError(): void {
  // EPIPE and similar: the reader closed the pipe, so there is nobody to write to.
}

/** Ends the process with `code`; streams are already flushed, so nothing still pending is lost. */
function exitWith(code: number): void {
  process.exitCode = code;
  // eslint-disable-next-line unicorn/no-process-exit -- a Hook_Script must end even if a handler leaves handles open.
  process.exit(code);
}

/** The first stray error before the handler settles is final: one diagnostic line, then exit. */
function strayErrorHandler(
  definition: HookDefinition,
  progress: Progress,
): (error: unknown) => void {
  return (error) => {
    if (progress.settled || progress.final) {
      return;
    }
    progress.final = true;
    const code = progress.parsed ? errorExitCode(definition) : safeExitCode(definition);
    const line = diagnosticLine(`${definition.name}: internal error: ${errorMessage(error)}`);
    void writeThenExit(line, code);
  };
}

async function writeThenExit(line: string, code: number): Promise<void> {
  await writeAll(process.stderr, line);
  exitWith(code);
}

function installProcessGuards(onStrayError: (error: unknown) => void): void {
  process.on("uncaughtException", onStrayError);
  process.on("unhandledRejection", onStrayError);
  process.stdout.on("error", ignoreStreamError);
  process.stderr.on("error", ignoreStreamError);
}

/** Entry point of every Hook_Script. Call it as `void runHook(definition)`; it ends the process. */
export async function runHook(definition: HookDefinition): Promise<void> {
  const progress: Progress = { parsed: false, settled: false, final: false };
  const onStrayError = strayErrorHandler(definition, progress);
  try {
    installProcessGuards(onStrayError);
    process.exitCode = safeExitCode(definition);
    const stdin = await readStdin();
    const input: HookInput = { stdin, env: process.env, cwd: currentDirectory() };
    const output = await execute(definition, { input, progress });
    if (progress.final) {
      return;
    }
    await writeAll(process.stdout, output.stdout);
    await writeAll(process.stderr, output.stderr);
    exitWith(output.exitCode);
  } catch (error) {
    onStrayError(error);
  }
}
