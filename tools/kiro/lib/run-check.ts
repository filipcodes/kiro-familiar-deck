import { spawn, type ChildProcess } from "node:child_process";
import { errorMessage } from "./diagnostic.ts";

// Shared runner for the quality Hook_Scripts: spawns pnpm without a shell and keeps a bounded output excerpt.

/** Lines of output kept per failing check in a stderr report. */
export const EXCERPT_LINES = 40;

/** Longest excerpt line, in characters, before it is cut with an ellipsis. */
export const MAX_LINE_LENGTH = 400;

/** Bytes of combined stdout and stderr kept per run; older output is dropped. */
export const MAX_CAPTURE_BYTES = 64 * 1024;

export interface Capture {
  readonly code: number | null;
  readonly output: string;
  /** Why the run did not end normally (start error, signal, timeout), or `null`. */
  readonly failure: string | null;
}

export interface PnpmRun {
  /** Arguments after `pnpm`, for example `["run", "test"]`. */
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

/** `env` with colour output off, so excerpts hold no escape codes. */
export function checkEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...env, FORCE_COLOR: "0", NO_COLOR: "1" };
}

/** True when the run exited 0 on its own. */
export function passed(capture: Capture): boolean {
  return capture.code === 0 && capture.failure === null;
}

/** Why a run failed: the failure reason, or `exit <code>`. */
export function failureReason(capture: Capture): string {
  return capture.failure ?? `exit ${String(capture.code)}`;
}

/** Keeps roughly the last `maxBytes` of everything pushed. */
function tailCollector(maxBytes: number): { push: (chunk: Buffer) => void; text: () => string } {
  const chunks: Buffer[] = [];
  let size = 0;
  const push = (chunk: Buffer): void => {
    chunks.push(chunk);
    size += chunk.length;
    while (size > maxBytes && chunks.length > 1) {
      size -= chunks.shift()?.length ?? 0;
    }
  };
  const text = (): string => Buffer.concat(chunks).subarray(-maxBytes).toString("utf8");
  return { push, text };
}

/** Kills the check and its children: on POSIX the child leads its own process group. */
function killTree(child: ChildProcess): void {
  try {
    if (child.pid !== undefined && process.platform !== "win32") {
      process.kill(-child.pid, "SIGKILL");
      return;
    }
  } catch {
    // The group is already gone or cannot be signalled; fall back to the direct child.
  }
  child.kill("SIGKILL");
}

/** Runs `pnpm <args>` with an argument array and no shell; kills the process group on timeout; never rejects. */
export function runPnpm(run: PnpmRun): Promise<Capture> {
  return new Promise<Capture>((resolve) => {
    const tail = tailCollector(MAX_CAPTURE_BYTES);
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (code: number | null, failure: string | null): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({ code, output: tail.text(), failure });
    };
    try {
      // eslint-disable-next-line sonarjs/no-os-command-from-path -- dev tooling runs the user's own pnpm from PATH.
      const child = spawn("pnpm", [...run.args], {
        cwd: run.cwd,
        env: run.env,
        shell: false,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
      timer = setTimeout(() => {
        killTree(child);
        finish(null, `killed after ${String(Math.round(run.timeoutMs / 1000))} s`);
      }, run.timeoutMs);
      child.stdout.on("data", tail.push);
      child.stderr.on("data", tail.push);
      child.once("error", (error) => {
        finish(null, `could not start pnpm: ${errorMessage(error)}`);
      });
      child.once("close", (code, signal) => {
        finish(code, signal === null ? null : `killed by ${signal}`);
      });
    } catch (error) {
      finish(null, `could not start pnpm: ${errorMessage(error)}`);
    }
  });
}

function cutLine(line: string): string {
  return line.length > MAX_LINE_LENGTH ? `${line.slice(0, MAX_LINE_LENGTH - 1)}…` : line;
}

/** The last EXCERPT_LINES lines of `output` without trailing blank lines, each cut to MAX_LINE_LENGTH. */
export function excerpt(output: string): string {
  const lines = output
    .replaceAll("\r\n", "\n")
    .split("\n")
    .map((line) => line.trimEnd());
  while (lines.length > 0 && lines.at(-1) === "") {
    lines.pop();
  }
  return lines.slice(-EXCERPT_LINES).map(cutLine).join("\n");
}
