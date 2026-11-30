import type { Readable } from "node:stream";

export interface StdinOptions {
  readonly capBytes: number;
  readonly deadlineMs: number;
  readonly stream?: Readable;
}

/** `truncated` is true when the input hit the cap, the deadline or a stream error. */
export interface StdinResult {
  readonly bytes: Uint8Array;
  readonly truncated: boolean;
}

interface CollectOptions {
  readonly capBytes: number;
  readonly deadlineMs: number;
  readonly stream: Readable;
  readonly done: (result: StdinResult) => void;
}

/** Reads the whole stream within the size cap and the read deadline; never rejects. */
export function readStdin(options: StdinOptions): Promise<StdinResult> {
  const stream = options.stream ?? process.stdin;
  return new Promise((resolve) => {
    collect({ capBytes: options.capBytes, deadlineMs: options.deadlineMs, stream, done: resolve });
  });
}

function collect(options: CollectOptions): void {
  const { stream, capBytes } = options;
  const chunks: Buffer[] = [];
  let size = 0;
  let settled = false;
  const finish = (truncated: boolean): void => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    stream.off("data", onData);
    if (truncated) stream.destroy();
    options.done({ bytes: Buffer.concat(chunks), truncated });
  };
  const onData = (chunk: Buffer | string): void => {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    size += buffer.length;
    if (size > capBytes) finish(true);
    else chunks.push(buffer);
  };
  const timer = setTimeout(() => {
    finish(true);
  }, options.deadlineMs);
  stream.on("data", onData).once("end", () => {
    finish(false);
  });
  stream.on("error", () => {
    finish(true);
  });
}
