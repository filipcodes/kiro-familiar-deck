import type { BranchState } from "./git.ts";

/** Submission_Deadline: 2026-12-04 14:00 PT (PST, UTC-8), which is 2026-12-04T22:00:00Z. */
export const SUBMISSION_DEADLINE_MS = Date.UTC(2026, 11, 4, 22, 0, 0);

/** Requirement 13.7: the Session_Context_Hook prints at most this many lines. */
export const MAX_SESSION_CONTEXT_LINES = 20;

export const APPROVE_FOR_ME_REMINDER =
  'Reminder: the "approve for me" permission setting stops PermissionRequest hooks from firing, which suppresses deck testing.';

const MS_PER_HOUR = 3_600_000;
const SPECS_HEADER = "Open tasks per spec:";
const NO_SPECS_LINE = "Open tasks: no spec under .kiro/specs/ has a tasks.md.";
const FIXED_LINES = 4; // branch, deadline, open-tasks header, reminder
const LINE_BREAKING = /[\p{Cc}\u{2028}\u{2029}]/gu;

export interface SpecOpenTasks {
  /** Spec directory name under `.kiro/specs/`, e.g. `dev-setup`. */
  dir: string;
  openTasks: number;
}

export interface SessionContextInput {
  now: number;
  branch: BranchState;
  specs: readonly SpecOpenTasks[];
}

export type HoursLeft = { kind: "before"; hours: number } | { kind: "passed" };

/** Whole hours from `now` until `deadline`, rounded down; `passed` at or after the deadline. */
export function hoursLeft(now: number, deadline: number): HoursLeft {
  const remaining = deadline - now;
  if (remaining <= 0) {
    return { kind: "passed" };
  }
  return { kind: "before", hours: Math.floor(remaining / MS_PER_HOUR) };
}

/** One printable line: control and line-separator characters become spaces, so no value adds lines. */
function oneLine(text: string): string {
  return text.replaceAll(LINE_BREAKING, " ");
}

function branchLine(branch: BranchState): string {
  switch (branch.kind) {
    case "branch":
      return `Branch: ${oneLine(branch.name)}`;
    case "detached":
      return `Branch: detached HEAD at ${oneLine(branch.shortHash)}`;
    default:
      return "Branch: unknown";
  }
}

function deadlineLine(now: number): string {
  const left = hoursLeft(now, SUBMISSION_DEADLINE_MS);
  if (left.kind === "passed") {
    return "Submission deadline (2026-12-04 14:00 PT): deadline passed.";
  }
  const unit = left.hours === 1 ? "hour" : "hours";
  return `Submission deadline (2026-12-04 14:00 PT): ${String(left.hours)} ${unit} left.`;
}

function specLine(spec: SpecOpenTasks): string {
  return `- ${oneLine(spec.dir)}: ${String(spec.openTasks)} open`;
}

function specLines(specs: readonly SpecOpenTasks[]): string[] {
  if (specs.length === 0) {
    return [NO_SPECS_LINE];
  }
  const room = MAX_SESSION_CONTEXT_LINES - FIXED_LINES;
  if (specs.length <= room) {
    return [SPECS_HEADER, ...specs.map((spec) => specLine(spec))];
  }
  const shown = specs.slice(0, room - 1).map((spec) => specLine(spec));
  const hidden = specs.length - shown.length;
  return [SPECS_HEADER, ...shown, `- +${String(hidden)} more specs`];
}

/** Session start context, at most 20 lines: branch, deadline, Open_Task counts, "approve for me" reminder. */
export function renderSessionContext(input: SessionContextInput): string[] {
  return [
    branchLine(input.branch),
    deadlineLine(input.now),
    ...specLines(input.specs),
    APPROVE_FOR_ME_REMINDER,
  ];
}
