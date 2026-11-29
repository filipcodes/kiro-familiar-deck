import path from "node:path";
import { isInsideRoot, physicalPath } from "./repo-path.ts";
import type { StdinCut } from "./stdin.ts";

/** Directory, relative to the Demo_Workspace root, that holds the capture files. */
export const CAPTURE_DIR = ".capture";

/** Trigger label used when `argv[2]` is missing or not a safe trigger name. */
export const UNKNOWN_TRIGGER = "unknown";

/** A trigger name is a letter followed by up to 63 letters or digits, so it is safe in a file name. */
const TRIGGER_NAME = /^[A-Za-z][A-Za-z\d]{0,63}$/u;

/** One captured Hook_Event, written as JSON to `<workspace>/.capture/`. */
export interface CaptureRecord {
  readonly trigger: string;
  /** ISO 8601 UTC time of the capture. */
  readonly ts: string;
  /** The stdin bytes exactly as received, base64-encoded; only the bytes read before `cut` when truncated. */
  readonly stdin_base64: string;
  /** True when the read stopped at the read deadline, the byte cap or a read error. */
  readonly truncated: boolean;
  /** Why the read stopped early; present only when `truncated` is true. */
  readonly cut?: StdinCut;
}

export interface CaptureInput {
  readonly trigger: string;
  readonly bytes: Uint8Array;
  readonly now: Date;
  /** Set when `readStdin` stopped before the end of the input. */
  readonly cut?: StdinCut | undefined;
}

export interface TriggerArgument {
  /** The argument when it is a safe trigger name, otherwise UNKNOWN_TRIGGER. */
  readonly trigger: string;
  /** One-line problem when the argument was missing or unsafe, otherwise null. */
  readonly problem: string | null;
}

/** True when `cwd` is the real Repo root or lies under it; empty, relative or NUL paths count as inside. */
export function isInsideRepo(cwd: string, repoRoot: string): boolean {
  if (cwd === "" || cwd.includes("\0") || !path.isAbsolute(cwd)) {
    return true; // fail closed: an unusable working directory never gets a capture
  }
  const root = physicalPath(path.resolve(repoRoot));
  return isInsideRoot(root, physicalPath(path.resolve(cwd)));
}

/** Builds the record for one Hook_Event; `stdin_base64` keeps every byte, also invalid UTF-8. */
export function captureRecord(input: CaptureInput): CaptureRecord {
  const base = {
    trigger: input.trigger,
    ts: input.now.toISOString(),
    stdin_base64: Buffer.from(input.bytes).toString("base64"),
  };
  return input.cut === undefined
    ? { ...base, truncated: false }
    : { ...base, truncated: true, cut: input.cut };
}

/** Reads the trigger name from `argv[2]`; a missing or unsafe value becomes UNKNOWN_TRIGGER. */
export function parseTrigger(argument: string | undefined): TriggerArgument {
  if (argument !== undefined && TRIGGER_NAME.test(argument)) {
    return { trigger: argument, problem: null };
  }
  const problem =
    argument === undefined
      ? "missing trigger argument"
      : `invalid trigger argument ${JSON.stringify(argument)}`;
  return { trigger: UNKNOWN_TRIGGER, problem: `${problem}; recorded as ${UNKNOWN_TRIGGER}` };
}

/** File name `<ts>-<trigger>-<suffix>.json` with colons in `ts` replaced, so it is valid on every OS. */
export function captureFileName(record: CaptureRecord, suffix: string): string {
  const ts = record.ts.replaceAll(":", "-");
  const trigger = TRIGGER_NAME.test(record.trigger) ? record.trigger : UNKNOWN_TRIGGER;
  const safeSuffix = suffix.replaceAll(/[^A-Za-z\d]/gu, "");
  return `${ts}-${trigger}-${safeSuffix}.json`;
}

/** The record as written to disk: pretty JSON with a trailing newline. */
export function serializeRecord(record: CaptureRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}
