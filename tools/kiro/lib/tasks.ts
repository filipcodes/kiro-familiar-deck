import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** Kiro task checkbox marks: `[ ]` open, `[x]` done (`[X]` reads as `x`), `[-]` in progress, `[~]` queued. */
export type CheckboxMark = " " | "x" | "-" | "~";

export interface Checkbox {
  mark: CheckboxMark;
  /** Task text after the box, without the optional-task `*` marker. */
  text: string;
  /** True for optional tasks written as `- [ ]* text`. */
  optional: boolean;
}

export interface SpecTasks {
  /** Spec directory name under `.kiro/specs/`, e.g. `dev-setup`. */
  dir: string;
  tasksMd: string;
}

const CHECKBOX_LINE = /^\s*[-*+]\s+\[([ xX~-])\](\*?)(?:\s(.*))?$/u;
const FENCE_LINE = /^\s*(?:```|~~~)/u;

function toMark(raw: string): CheckboxMark {
  switch (raw) {
    case "x":
    case "X":
      return "x";
    case "-":
      return "-";
    case "~":
      return "~";
    default:
      return " ";
  }
}

/** Every task checkbox line of a `tasks.md` in document order, ignoring fenced code blocks. */
export function parseCheckboxes(tasksMd: string): Checkbox[] {
  const boxes: Checkbox[] = [];
  let inFence = false;
  for (const line of tasksMd.split(/\r?\n/u)) {
    if (FENCE_LINE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      continue;
    }
    const match = CHECKBOX_LINE.exec(line);
    if (match === null) {
      continue;
    }
    const text = (match[3] ?? "").trim();
    boxes.push({ mark: toMark(match[1] ?? " "), text, optional: match[2] === "*" });
  }
  return boxes;
}

/** Number of Open_Tasks: checkbox lines whose box is not marked `[x]`. */
export function countOpenTasks(tasksMd: string): number {
  return parseCheckboxes(tasksMd).filter((box) => box.mark !== "x").length;
}

function compareCodeUnits(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

/** The Active_Spec_Task: first `[-]` line, specs by directory name (code units); `null` if none. */
export function findActiveSpecTask(
  specs: readonly SpecTasks[],
): { spec: string; task: string } | null {
  const ordered = specs.toSorted((left, right) => compareCodeUnits(left.dir, right.dir));
  for (const spec of ordered) {
    const active = parseCheckboxes(spec.tasksMd).find((box) => box.mark === "-");
    if (active !== undefined) {
      return { spec: spec.dir, task: active.text };
    }
  }
  return null;
}

/** Reads each `<root>/.kiro/specs/<dir>/tasks.md`, sorted by dir; never throws, skips unreadable. */
export async function readSpecTasks(root: string): Promise<SpecTasks[]> {
  const specsDir = path.join(root, ".kiro", "specs");
  let dirs: string[];
  try {
    const entries = await readdir(specsDir, { withFileTypes: true });
    dirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return [];
  }
  const specs: SpecTasks[] = [];
  for (const dir of dirs.toSorted(compareCodeUnits)) {
    try {
      specs.push({ dir, tasksMd: await readFile(path.join(specsDir, dir, "tasks.md"), "utf8") });
    } catch {
      // No tasks.md (or unreadable): the spec has no task state to report.
    }
  }
  return specs;
}
