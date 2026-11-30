import { PassThrough, Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { readStdin } from "./stdin.ts";

function text(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("utf8");
}

describe("readStdin", () => {
  it("returns every chunk when the input ends within the cap and the deadline", async () => {
    const stream = Readable.from([Buffer.from("ab"), Buffer.from("cd")]);
    const result = await readStdin({ capBytes: 4, deadlineMs: 1000, stream });
    expect(text(result.bytes)).toBe("abcd");
    expect(result.truncated).toBe(false);
  });

  it("returns empty bytes for empty input", async () => {
    const result = await readStdin({ capBytes: 4, deadlineMs: 1000, stream: Readable.from([]) });
    expect(result).toStrictEqual({ bytes: Buffer.alloc(0), truncated: false });
  });

  it("stops at the size cap and closes the stream", async () => {
    const stream = Readable.from([Buffer.from("ab"), Buffer.from("cd")]);
    const result = await readStdin({ capBytes: 3, deadlineMs: 1000, stream });
    expect(text(result.bytes)).toBe("ab");
    expect(result.truncated).toBe(true);
    expect(stream.destroyed).toBe(true);
  });

  it("stops at the read deadline when the input never ends", async () => {
    const stream = new PassThrough();
    stream.write("ab");
    const result = await readStdin({ capBytes: 100, deadlineMs: 20, stream });
    expect(text(result.bytes)).toBe("ab");
    expect(result.truncated).toBe(true);
    expect(stream.destroyed).toBe(true);
  });

  it("treats a stream error as truncated input", async () => {
    const stream = new PassThrough();
    const pending = readStdin({ capBytes: 100, deadlineMs: 1000, stream });
    stream.destroy(new Error("pipe broke"));
    expect((await pending).truncated).toBe(true);
  });
});
