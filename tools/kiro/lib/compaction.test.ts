import { describe, expect, it } from "vitest";
import {
  buildSnapshot,
  parseSnapshot,
  renderPostCompact,
  serializeSnapshot,
  SNAPSHOT_PATH,
} from "./compaction.ts";

const SPECS = [
  { dir: "zeta", tasksMd: "- [-] 1 Zeta task\n" },
  { dir: "alpha", tasksMd: "- [x] 1 Done\n- [-] 2 Alpha task\n- [-] 3 Later\n" },
];

describe("compaction snapshot", () => {
  it("lives at .kiro/.cache/compaction-active-task.json", () => {
    expect(SNAPSHOT_PATH.split(/[\\/]/u)).toEqual([
      ".kiro",
      ".cache",
      "compaction-active-task.json",
    ]);
  });

  it("holds the first in-progress task, specs ordered by directory name", () => {
    expect(buildSnapshot(SPECS)).toEqual({ spec: "alpha", task: "2 Alpha task" });
    expect(buildSnapshot([{ dir: "a", tasksMd: "- [ ] 1 Open\n- [x] 2 Done\n" }])).toBeNull();
    expect(buildSnapshot([])).toBeNull();
  });

  it("round-trips through serialize and parse", () => {
    const snapshot = { spec: "dev-setup", task: '4.9 Implement "hooks"' };
    const text = serializeSnapshot(snapshot);
    expect(text.endsWith("}\n")).toBe(true);
    expect(parseSnapshot(text)).toEqual(snapshot);
  });

  it("rejects snapshot text that is not an object with string spec and task", () => {
    for (const text of ["", "{", "null", "[]", '{"spec":"a"}', '{"spec":"a","task":1}']) {
      expect(parseSnapshot(text)).toBeNull();
    }
  });
});

describe("renderPostCompact", () => {
  it("prints one line naming the task and its spec", () => {
    const output = renderPostCompact({ spec: "dev-setup", task: "4.9 Implement the hooks" });
    expect(output).toBe(
      "Active spec task (restored after compaction): 4.9 Implement the hooks (spec dev-setup, .kiro/specs/dev-setup/tasks.md)\n",
    );
  });

  it("flattens control characters so the output stays one line", () => {
    const output = renderPostCompact({ spec: "s\nx", task: "a\r\nb" });
    expect(output.split("\n")).toHaveLength(2);
  });

  it("prints nothing when there is no active task", () => {
    expect(renderPostCompact(null)).toBe("");
  });
});
