import { describe, expect, it } from "vitest";
import { installedHookFile, shellQuote } from "./capture-hook.ts";

const entry = {
  name: "Capture Stop",
  trigger: "Stop",
  action: { type: "command", command: "node tools/kiro/capture-event.ts Stop" },
  timeout: 10,
  enabled: true,
};

describe("shellQuote", () => {
  it("wraps in single quotes and escapes embedded single quotes", () => {
    expect(shellQuote("/a b/c")).toBe("'/a b/c'");
    expect(shellQuote(`/it's "x"`)).toBe(String.raw`'/it'\''s "x"'`);
  });
});

describe("installedHookFile", () => {
  it("rewrites the command to the absolute script and forces enabled false", () => {
    const built = installedHookFile({ version: "v1", hooks: [entry] }, "/r/capture-event.ts");
    expect(built.ok).toBe(true);
    const text = built.ok ? built.text : "";
    expect(JSON.parse(text)).toEqual({
      version: "v1",
      hooks: [
        {
          ...entry,
          action: { type: "command", command: "node '/r/capture-event.ts' Stop" },
          enabled: false,
        },
      ],
    });
  });

  it("rejects a template whose command or trigger is not a capture command", () => {
    const wrongTrigger = { ...entry, trigger: "PreToolUse" };
    const otherCommand = { ...entry, action: { type: "command", command: "rm -rf /" } };
    for (const hook of [wrongTrigger, otherCommand, null]) {
      expect(installedHookFile({ version: "v1", hooks: [hook] }, "/r/x.ts").ok).toBe(false);
    }
    expect(installedHookFile({ version: "v1" }, "/r/x.ts").ok).toBe(false);
  });
});
