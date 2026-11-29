import { describe, expect, it } from "vitest";
import { isOneLine, looksLikeUncaughtException, spawnHook } from "../test-helpers/spawn-hook.ts";
import {
  DOCUMENTED_EXIT_CODES,
  errorExitCode,
  executeHook,
  HANDLER_DEADLINE_MS,
  SAFE_EXIT_CODES,
  type HookDefinition,
  type HookInput,
  type HookResult,
  type HookTrigger,
} from "./run-hook.ts";

const PRE_TOOL_USE = { hook_event_name: "PreToolUse", cwd: "/workspace/w", session_id: "s-1" };

function input(value: unknown): HookInput {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return { stdin: { bytes: Buffer.from(text), truncated: false }, env: {}, cwd: "/workspace/w" };
}

function guard(overrides: Partial<HookDefinition> = {}): HookDefinition {
  return {
    name: "guard",
    trigger: "PreToolUse",
    onError: 2,
    handle: () => ({ exitCode: 0, stdout: "ok" }),
    ...overrides,
  };
}

function neverSettle(): void {
  // Never calls resolve or reject.
}

describe("exit-code tables", () => {
  it("keeps every safe code inside the trigger's documented set", () => {
    for (const [trigger, code] of Object.entries(SAFE_EXIT_CODES)) {
      expect(DOCUMENTED_EXIT_CODES[trigger as HookTrigger]).toContain(code);
    }
  });

  it("uses onError only when it is documented for the trigger", () => {
    expect(errorExitCode(guard())).toBe(2);
    expect(errorExitCode(guard({ onError: 1 }))).toBe(0);
    expect(errorExitCode(guard({ trigger: "Stop", onError: 1 }))).toBe(1);
    expect(HANDLER_DEADLINE_MS).toBe(10_000);
  });
});

describe("executeHook: malformed stdin", () => {
  it("returns the safe code and one diagnostic line", async () => {
    const output = await executeHook(guard(), input(""));
    expect(output).toEqual({
      exitCode: 0,
      stdout: "",
      stderr: "guard: malformed stdin: empty stdin\n",
    });
  });

  it("requires hook_event_name to match the trigger by default", async () => {
    const output = await executeHook(guard(), input({ ...PRE_TOOL_USE, hook_event_name: "Stop" }));
    expect(output.exitCode).toBe(0);
    expect(output.stderr).toContain("expected hook_event_name PreToolUse");
  });

  it("treats truncated stdin as malformed", async () => {
    const stdin = { bytes: Buffer.from(JSON.stringify(PRE_TOOL_USE)), truncated: true } as const;
    const output = await executeHook(guard(), {
      ...input(""),
      stdin: { ...stdin, cut: "byte cap" },
    });
    expect(output.stderr).toBe("guard: malformed stdin: stdin is longer than the byte cap\n");
  });

  it("replaces an undocumented onMalformed exit code with the safe code", async () => {
    const definition = guard({ onMalformed: () => ({ exitCode: 9, stdout: "context" }) });
    const output = await executeHook(definition, input("{"));
    expect(output.exitCode).toBe(0);
    expect(output.stdout).toBe("context");
    expect(isOneLine(output.stderr)).toBe(true);
  });
});

describe("executeHook: handler outcomes", () => {
  it("passes the handler result through", async () => {
    const definition = guard({ handle: () => ({ exitCode: 2, stderr: "denied" }) });
    expect(await executeHook(definition, input(PRE_TOOL_USE))).toEqual({
      exitCode: 2,
      stdout: "",
      stderr: "denied\n",
    });
  });

  it("fails closed with onError when the handler throws after a good parse", async () => {
    const definition = guard({
      handle: () => {
        throw new Error("cannot read .gitignore\nEACCES");
      },
    });
    const output = await executeHook(definition, input(PRE_TOOL_USE));
    expect(output.exitCode).toBe(2);
    expect(output.stdout).toBe("");
    expect(output.stderr).toBe("guard: internal error: Error: cannot read .gitignore EACCES\n");
  });

  it("maps an undocumented handler exit code to onError", async () => {
    const output = await executeHook(
      guard({ handle: () => ({ exitCode: 1 }) }),
      input(PRE_TOOL_USE),
    );
    expect(output).toEqual({
      exitCode: 2,
      stdout: "",
      stderr: "guard: exit code 1 is not documented for PreToolUse\n",
    });
  });

  it("uses the safe code and one line when the handler misses its deadline", async () => {
    const definition = guard({
      handlerDeadlineMs: 20,
      handle: () => new Promise<HookResult>(neverSettle),
    });
    const output = await executeHook(definition, input(PRE_TOOL_USE));
    expect(output).toEqual({
      exitCode: 0,
      stdout: "",
      stderr: "guard: handler did not finish within 20 ms\n",
    });
  });
});

const SAMPLE = "test-helpers/sample-hook";

async function runSample(mode: string, stdin: string = JSON.stringify(PRE_TOOL_USE)) {
  return spawnHook(SAMPLE, { stdin, args: [mode], timeoutMs: 15_000 });
}

function expectOneDiagnostic(stderr: string): void {
  expect(isOneLine(stderr)).toBe(true);
  expect(looksLikeUncaughtException(stderr)).toBe(false);
}

describe("runHook in a real process", { timeout: 20_000 }, () => {
  it("emits the handler's stdout and exit code", async () => {
    const result = await runSample("echo");
    expect(result).toMatchObject({ exitCode: 0, stdout: '{"session":"s-1"}', stderr: "" });
  });

  it("exits with the safe code on malformed stdin", async () => {
    const result = await runSample("echo", "not json");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("");
    expectOneDiagnostic(result.stderr);
  });

  it.each([
    ["throw", 2],
    ["bad-code", 2],
    ["stray", 2],
    ["hang", 0],
  ])("handles a %s handler with exit %i and one diagnostic line", async (mode, exitCode) => {
    const result = await runSample(mode);
    expect(result.exitCode).toBe(exitCode);
    expect(result.stdout).toBe("");
    expectOneDiagnostic(result.stderr);
  });

  it("ends a hook whose stdin never closes after the read deadline", async () => {
    const result = await spawnHook(SAMPLE, {
      stdin: JSON.stringify(PRE_TOOL_USE),
      args: ["echo"],
      keepStdinOpen: true,
      timeoutMs: 15_000,
    });
    expect(result).toMatchObject({ exitCode: 0, stdout: "", timedOut: false });
    expect(result.stderr).toBe(
      "sample-hook: malformed stdin: stdin did not end within the read deadline\n",
    );
  });
});
