import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXCERPT_LINES,
  MAX_LINE_LENGTH,
  excerpt,
  failureReason,
  passed,
  runPnpm,
} from "./run-check.ts";

async function withStubPnpm<T>(
  script: string,
  body: (env: NodeJS.ProcessEnv) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "kfd-run-check-"));
  try {
    await writeFile(path.join(dir, "pnpm"), `#!/bin/sh\n${script}\n`);
    await chmod(path.join(dir, "pnpm"), 0o755);
    const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env["PATH"] ?? ""}` };
    return await body(env);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("excerpt", () => {
  it("keeps the last EXCERPT_LINES lines and drops trailing blank lines", () => {
    const lines = Array.from({ length: EXCERPT_LINES + 5 }, (_, index) => `line ${String(index)}`);
    const text = excerpt(`${lines.join("\r\n")}\n\n  \n`);
    expect(text.split("\n")).toEqual(lines.slice(-EXCERPT_LINES));
  });

  it("cuts long lines to MAX_LINE_LENGTH with an ellipsis", () => {
    const text = excerpt("x".repeat(MAX_LINE_LENGTH + 10));
    expect(text).toHaveLength(MAX_LINE_LENGTH);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("runPnpm", { timeout: 15_000 }, () => {
  it("captures stdout and stderr and reports a non-zero exit", async () => {
    await withStubPnpm('echo "out $*"; echo err >&2; exit 3', async (env) => {
      const result = await runPnpm({ args: ["test"], cwd: tmpdir(), env, timeoutMs: 5000 });
      expect(passed(result)).toBe(false);
      expect(failureReason(result)).toBe("exit 3");
      expect(result.output).toContain("out test");
      expect(result.output).toContain("err");
    });
  });

  it("kills a run that outlasts its timeout", async () => {
    await withStubPnpm("sleep 30", async (env) => {
      const started = Date.now();
      const result = await runPnpm({ args: ["test"], cwd: tmpdir(), env, timeoutMs: 300 });
      expect(result.failure).toMatch(/^killed after/u);
      expect(Date.now() - started).toBeLessThan(5000);
    });
  });

  it("reports a start failure instead of rejecting", async () => {
    const cwd = path.join(tmpdir(), "kfd-run-check-missing-dir");
    const result = await runPnpm({ args: ["test"], cwd, env: process.env, timeoutMs: 5000 });
    expect(result.failure).toMatch(/^could not start pnpm/u);
  });
});
