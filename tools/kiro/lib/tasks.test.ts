import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countOpenTasks, findActiveSpecTask, parseCheckboxes, readSpecTasks } from "./tasks.ts";

const TASKS_MD = [
  "# Tasks",
  "- [x] 1. Done",
  "  - [X] 1.1 Done in capitals",
  "  - [-] 1.2 In progress",
  "  - [~] 1.3 Queued",
  "  - [ ]* 1.4 Optional",
  "* [ ] 2. Star bullet",
  "```md",
  "- [ ] not a task, inside a fence",
  "```",
  "- [ ]",
].join("\n");

describe("parseCheckboxes", () => {
  it("reads marks, optional markers and text, skipping fenced blocks", () => {
    expect(parseCheckboxes(TASKS_MD)).toEqual([
      { mark: "x", text: "1. Done", optional: false },
      { mark: "x", text: "1.1 Done in capitals", optional: false },
      { mark: "-", text: "1.2 In progress", optional: false },
      { mark: "~", text: "1.3 Queued", optional: false },
      { mark: " ", text: "1.4 Optional", optional: true },
      { mark: " ", text: "2. Star bullet", optional: false },
      { mark: " ", text: "", optional: false },
    ]);
  });

  it("counts every box not marked [x] as open (Requirement 13.5)", () => {
    expect(countOpenTasks(TASKS_MD)).toBe(5);
    expect(countOpenTasks("no tasks here")).toBe(0);
  });
});

describe("findActiveSpecTask", () => {
  it("returns the first [-] task of the first spec in code-unit order", () => {
    const specs = [
      { dir: "b-spec", tasksMd: "- [-] 1. From b" },
      { dir: "B-spec", tasksMd: "- [ ] 1. Open\n- [-] 2. From B" },
      { dir: "a-spec", tasksMd: "- [x] 1. Done" },
    ];
    expect(findActiveSpecTask(specs)).toEqual({ spec: "B-spec", task: "2. From B" });
  });

  it("returns null when no task is in progress", () => {
    expect(findActiveSpecTask([{ dir: "a", tasksMd: "- [ ] 1. Open" }])).toBeNull();
  });
});

describe("readSpecTasks", () => {
  it("reads each spec's tasks.md sorted by directory and skips specs without one", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "kfd-tasks-"));
    try {
      const specs = path.join(root, ".kiro", "specs");
      await mkdir(path.join(specs, "zeta"), { recursive: true });
      await mkdir(path.join(specs, "alpha"));
      await mkdir(path.join(specs, "no-tasks"));
      await writeFile(path.join(specs, "zeta", "tasks.md"), "- [ ] z", "utf8");
      await writeFile(path.join(specs, "alpha", "tasks.md"), "- [x] a", "utf8");
      expect(await readSpecTasks(root)).toEqual([
        { dir: "alpha", tasksMd: "- [x] a" },
        { dir: "zeta", tasksMd: "- [ ] z" },
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("returns an empty list when .kiro/specs is missing", async () => {
    expect(await readSpecTasks(path.join(tmpdir(), "kfd-tasks-missing-root"))).toEqual([]);
  });
});
