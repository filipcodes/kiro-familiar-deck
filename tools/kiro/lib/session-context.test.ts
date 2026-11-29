import { describe, expect, it } from "vitest";
import {
  APPROVE_FOR_ME_REMINDER,
  MAX_SESSION_CONTEXT_LINES,
  SUBMISSION_DEADLINE_MS,
  hoursLeft,
  renderSessionContext,
} from "./session-context.ts";

const HOUR = 3_600_000;
const MAIN = { kind: "branch", name: "main" } as const;

function manySpecs(count: number): { dir: string; openTasks: number }[] {
  return Array.from({ length: count }, (_, index) => ({
    dir: `spec-${String(index)}`,
    openTasks: index,
  }));
}

describe("SUBMISSION_DEADLINE_MS", () => {
  it("is 2026-12-04 14:00 PT", () => {
    expect(new Date(SUBMISSION_DEADLINE_MS).toISOString()).toBe("2026-12-04T22:00:00.000Z");
  });
});

describe("hoursLeft", () => {
  it("floors the remaining hours", () => {
    expect(hoursLeft(0, 5 * HOUR - 1)).toEqual({ kind: "before", hours: 4 });
    expect(hoursLeft(0, 5 * HOUR)).toEqual({ kind: "before", hours: 5 });
  });

  it("returns 0 hours 1 ms before the deadline and passed at or after it", () => {
    const deadline = SUBMISSION_DEADLINE_MS;
    expect(hoursLeft(deadline - 1, deadline)).toEqual({ kind: "before", hours: 0 });
    expect(hoursLeft(deadline, deadline)).toEqual({ kind: "passed" });
    expect(hoursLeft(deadline + 1, deadline)).toEqual({ kind: "passed" });
  });
});

describe("renderSessionContext", () => {
  it("prints branch, hours left, open tasks per spec and the reminder", () => {
    const lines = renderSessionContext({
      now: SUBMISSION_DEADLINE_MS - 100.5 * HOUR,
      branch: MAIN,
      specs: [
        { dir: "dev-setup", openTasks: 42 },
        { dir: "hook-bridge", openTasks: 0 },
      ],
    });
    expect(lines).toEqual([
      "Branch: main",
      "Submission deadline (2026-12-04 14:00 PT): 100 hours left.",
      "Open tasks per spec:",
      "- dev-setup: 42 open",
      "- hook-bridge: 0 open",
      APPROVE_FOR_ME_REMINDER,
    ]);
  });

  it("prints the short hash when detached and unknown without git", () => {
    const now = SUBMISSION_DEADLINE_MS;
    const detached = { kind: "detached", shortHash: "abc1234" } as const;
    expect(renderSessionContext({ now, branch: detached, specs: [] })[0]).toBe(
      "Branch: detached HEAD at abc1234",
    );
    expect(renderSessionContext({ now, branch: { kind: "unknown" }, specs: [] })[0]).toBe(
      "Branch: unknown",
    );
  });

  it("switches to deadline passed exactly at the deadline", () => {
    const before = renderSessionContext({
      now: SUBMISSION_DEADLINE_MS - 1,
      branch: MAIN,
      specs: [],
    });
    const at = renderSessionContext({ now: SUBMISSION_DEADLINE_MS, branch: MAIN, specs: [] });
    expect(before[1]).toBe("Submission deadline (2026-12-04 14:00 PT): 0 hours left.");
    expect(at[1]).toBe("Submission deadline (2026-12-04 14:00 PT): deadline passed.");
  });

  it("says so when no spec has a tasks.md", () => {
    const lines = renderSessionContext({ now: 0, branch: MAIN, specs: [] });
    expect(lines).toHaveLength(4);
    expect(lines[2]).toBe("Open tasks: no spec under .kiro/specs/ has a tasks.md.");
  });
});

describe("renderSessionContext line cap", () => {
  it("lists 16 specs in full and caps 17 or more at exactly 20 lines", () => {
    const full = renderSessionContext({ now: 0, branch: MAIN, specs: manySpecs(16) });
    expect(full).toHaveLength(MAX_SESSION_CONTEXT_LINES);
    expect(full[18]).toBe("- spec-15: 15 open");
    const capped = renderSessionContext({ now: 0, branch: MAIN, specs: manySpecs(40) });
    expect(capped).toHaveLength(MAX_SESSION_CONTEXT_LINES);
    expect(capped[17]).toBe("- spec-14: 14 open");
    expect(capped[18]).toBe("- +25 more specs");
    expect(capped[19]).toBe(APPROVE_FOR_ME_REMINDER);
  });

  it("keeps line breaks in names from adding lines", () => {
    const lines = renderSessionContext({
      now: 0,
      branch: { kind: "branch", name: "a\nb" },
      specs: [{ dir: "x\r\ny", openTasks: 1 }],
    });
    expect(lines.join("\n").split("\n")).toHaveLength(lines.length);
    expect(lines[0]).toBe("Branch: a b");
  });
});
