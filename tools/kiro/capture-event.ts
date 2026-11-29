import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CAPTURE_DIR,
  captureFileName,
  captureRecord,
  isInsideRepo,
  parseTrigger,
  serializeRecord,
  type CaptureRecord,
} from "./lib/capture.ts";
import { errorMessage, oneLine } from "./lib/diagnostic.ts";
import { parseEvent, readStdin, type StdinRead } from "./lib/stdin.ts";

// Capture_Tool: `capture-event.ts <trigger>` records one Hook_Event in `<cwd>/.capture/`; always exit 0, never stdout.

const NAME = "capture-event";

/** The Repo root, from this script's own location (`tools/kiro/`), never from the working directory. */
const REPO_ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

function malformedProblem(stdin: StdinRead, trigger: string | null): string | null {
  const parsed = parseEvent(stdin, trigger === null ? {} : { hookEventNames: [trigger] });
  return parsed.ok ? null : `malformed stdin: ${parsed.reason}`;
}

/** Writes the record to a new file; returns a one-line problem instead of throwing. */
async function writeRecord(workspace: string, record: CaptureRecord): Promise<string | null> {
  const dir = path.join(workspace, CAPTURE_DIR);
  const refusal = `refusing to write: ${dir} resolves inside the Repo`;
  try {
    if (isInsideRepo(dir, REPO_ROOT)) {
      return refusal;
    }
    await mkdir(dir, { recursive: true });
    if (isInsideRepo(dir, REPO_ROOT)) {
      return refusal; // `.capture` itself may be a symlink into the Repo
    }
    const file = path.join(dir, captureFileName(record, randomBytes(8).toString("hex")));
    await writeFile(file, serializeRecord(record), { encoding: "utf8", flag: "wx", mode: 0o600 });
    return null;
  } catch (error) {
    return `could not write the capture: ${errorMessage(error)}`;
  }
}

function joinProblems(problems: readonly (string | null)[]): string | null {
  const found = problems.filter((problem): problem is string => problem !== null);
  return found.length === 0 ? null : `${NAME}: ${found.join("; ")}`;
}

/** Runs one capture and returns the single stderr line to print, or null for none. */
async function capture(): Promise<string | null> {
  const stdin = await readStdin(); // read first, so Kiro never writes into a closed pipe
  const workspace = process.cwd();
  if (isInsideRepo(workspace, REPO_ROOT)) {
    return `${NAME}: refusing to capture inside the Repo (${REPO_ROOT}); wrote nothing, run it in a Demo_Workspace`;
  }
  const { trigger, problem } = parseTrigger(process.argv[2]);
  const cut = stdin.truncated ? stdin.cut : undefined;
  const record = captureRecord({ trigger, bytes: stdin.bytes, now: new Date(), cut });
  const written = await writeRecord(workspace, record);
  return joinProblems([
    problem,
    malformedProblem(stdin, problem === null ? trigger : null),
    written,
  ]);
}

function writeStderr(line: string): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      process.stderr.write(`${oneLine(line)}\n`, () => {
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

/** Prints the line (if any) and exits 0, so the captured hook's outcome never changes. */
async function finish(line: string | null): Promise<void> {
  if (line !== null) {
    await writeStderr(line);
  }
  process.exitCode = 0;
  // eslint-disable-next-line unicorn/no-process-exit -- the capture must end even if a stream handle stays open.
  process.exit(0);
}

function onStrayError(error: unknown): void {
  void finish(`${NAME}: internal error: ${errorMessage(error)}`);
}

function ignoreStreamError(): void {
  // EPIPE and similar: the reader closed the pipe, so there is nobody to write to.
}

async function main(): Promise<void> {
  process.exitCode = 0;
  process.on("uncaughtException", onStrayError);
  process.on("unhandledRejection", onStrayError);
  process.stdout.on("error", ignoreStreamError);
  process.stderr.on("error", ignoreStreamError);
  let line: string | null;
  try {
    line = await capture();
  } catch (error) {
    line = `${NAME}: internal error: ${errorMessage(error)}`;
  }
  await finish(line);
}

void main();
