import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hookBaseEnv, withTempRepo, type TempRepo } from "../test-helpers/spawn-hook.ts";
import {
  appendEntry,
  baselineProgress,
  buildEntry,
  collectEntry,
  finishedSpecTasks,
  headSpecTasks,
  lastEntryForSession,
  parseDevlog,
  parseEntry,
  progressOf,
  type DevlogEntry,
} from "./devlog.ts";
import { runGit } from "./git.ts";

const NOW = new Date(Date.UTC(2026, 10, 29, 18, 40, 5, 123));

const ENTRY: DevlogEntry = {
  ts: "2026-11-29T18:40:05.123Z",
  session_id: "s-1",
  files_changed: ["a.ts", "dir/b c.md"],
  spec_progress: { "dev-setup": { completed: 3, total: 10 } },
};

function entryFor(sessionId: string, completed: number): DevlogEntry {
  return { ...ENTRY, session_id: sessionId, spec_progress: { s: { completed, total: 9 } } };
}

function lineOf(entry: DevlogEntry): string {
  return JSON.stringify(entry);
}

function repoEnv(repo: TempRepo): NodeJS.ProcessEnv {
  return { ...hookBaseEnv(), ...repo.env };
}

function sortedPaths(paths: readonly string[]): string[] {
  return paths.toSorted((left, right) => left.localeCompare(right));
}

async function writeRepoFiles(repo: TempRepo, files: Record<string, string>): Promise<void> {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(repo.dir, file)), { recursive: true });
    await writeFile(path.join(repo.dir, file), content, "utf8");
  }
}

async function commitAll(repo: TempRepo): Promise<void> {
  for (const args of [
    ["add", "--all"],
    ["commit", "--quiet", "--message", "test"],
  ]) {
    const result = await runGit(args, { cwd: repo.dir, env: repoEnv(repo) });
    if (!result.ok) {
      throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
    }
  }
}

describe("appendEntry", () => {
  it("creates the content when the Devlog is absent or empty (Requirement 16.5)", () => {
    expect(appendEntry(undefined, ENTRY)).toBe(`${lineOf(ENTRY)}\n`);
    expect(appendEntry("", ENTRY)).toBe(`${lineOf(ENTRY)}\n`);
  });

  it("keeps prior content and adds a newline only when it is missing (Requirement 16.6)", () => {
    expect(appendEntry("old\n", ENTRY)).toBe(`old\n${lineOf(ENTRY)}\n`);
    expect(appendEntry("old", ENTRY)).toBe(`old\n${lineOf(ENTRY)}\n`);
    expect(appendEntry("\n\n", ENTRY)).toBe(`\n\n${lineOf(ENTRY)}\n`);
  });

  it("writes only the four Devlog_Entry fields on one line that parses back", () => {
    const extra = {
      ...ENTRY,
      note: "x\ny",
      spec_progress: { s: { completed: 1, total: 2, x: 3 } },
    };
    const line = appendEntry(undefined, extra).slice(0, -1);
    expect(line).not.toContain("\n");
    expect(parseEntry(line)).toEqual({
      ...ENTRY,
      spec_progress: { s: { completed: 1, total: 2 } },
    });
  });
});

describe("buildEntry", () => {
  const specs = [
    { dir: "b", tasksMd: "- [x] 1\n- [X] 2\n- [-] 3\n- [~] 4\n- [ ]* 5\n- [ ] 6" },
    { dir: "a", tasksMd: "no tasks" },
  ];

  it("uses an ISO 8601 UTC ts, the event session id, the paths and per-spec counts", () => {
    const event = { hook_event_name: "Stop", cwd: "/r", session_id: "evt" };
    const entry = buildEntry({ event, env: {}, now: NOW, filesChanged: ["x"], specs });
    expect(entry).toEqual({
      ts: "2026-11-29T18:40:05.123Z",
      session_id: "evt",
      files_changed: ["x"],
      spec_progress: { b: { completed: 2, total: 6 }, a: { completed: 0, total: 0 } },
    });
  });

  it("falls back to KIRO_SESSION_ID, then unknown; an empty event value wins (Requirement 16.2, 16.3)", () => {
    const base = { now: NOW, filesChanged: [], specs: [] };
    const env = { KIRO_SESSION_ID: "from-env" };
    expect(buildEntry({ ...base, event: {}, env }).session_id).toBe("from-env");
    expect(buildEntry({ ...base, event: {}, env: {} }).session_id).toBe("unknown");
    expect(buildEntry({ ...base, event: { session_id: "" }, env }).session_id).toBe("");
  });

  it("counts a spec named __proto__ as an own key", () => {
    expect(progressOf("- [x] a")).toEqual({ completed: 1, total: 1 });
    const progress = buildEntry({
      event: {},
      env: {},
      now: NOW,
      filesChanged: [],
      specs: [{ dir: "__proto__", tasksMd: "- [x] a" }],
    }).spec_progress;
    expect(Object.hasOwn(progress, "__proto__")).toBe(true);
  });
});

describe("parseEntry and parseDevlog", () => {
  it("rejects lines that are not a Devlog_Entry", () => {
    const bad = [
      "not json",
      "[]",
      lineOf({ ...ENTRY, ts: "2026-11-29 18:40" }),
      lineOf({ ...ENTRY, ts: "2026-13-45T00:00:00Z" }),
      JSON.stringify({ ...ENTRY, session_id: 1 }),
      JSON.stringify({ ...ENTRY, files_changed: [1] }),
      JSON.stringify({ ...ENTRY, spec_progress: { s: { completed: -1, total: 1 } } }),
      JSON.stringify({ ...ENTRY, spec_progress: [] }),
    ];
    expect(bad.map((line) => parseEntry(line))).toEqual(bad.map(() => null));
  });

  it("skips blank and malformed lines and accepts CRLF", () => {
    const content = `${lineOf(ENTRY)}\r\n\ngarbage\n${lineOf(entryFor("s-2", 1))}`;
    expect(parseDevlog(content)).toEqual([ENTRY, entryFor("s-2", 1)]);
  });
});

describe("finishedSpecTasks", () => {
  it("returns the per-spec increase, 0 for a decrease, and counts a new spec from 0", () => {
    const current = {
      a: { completed: 5, total: 9 },
      b: { completed: 1, total: 4 },
      c: { completed: 2, total: 2 },
    };
    const baseline = {
      a: { completed: 3, total: 9 },
      b: { completed: 2, total: 4 },
      gone: { completed: 7, total: 7 },
    };
    expect(finishedSpecTasks(current, baseline)).toEqual({ a: 2, b: 0, c: 2 });
  });

  it("picks the most recent valid entry of the same session", () => {
    const content = [
      lineOf(entryFor("s", 1)),
      lineOf(entryFor("other", 5)),
      lineOf(entryFor("s", 2)),
      "{",
    ].join("\n");
    expect(lastEntryForSession(content, "s")).toEqual(entryFor("s", 2));
    expect(lastEntryForSession(content, "none")).toBeNull();
    expect(lastEntryForSession(undefined, "s")).toBeNull();
  });
});

describe("baselineProgress", () => {
  it("prefers the session's last entry over HEAD without running git", async () => {
    const prior = `${lineOf(entryFor("s", 4))}\n`;
    const root = path.join(path.sep, "nonexistent", "kfd-devlog");
    expect(await baselineProgress({ root, sessionId: "s", prior })).toEqual({
      s: { completed: 4, total: 9 },
    });
  });
});

describe("HEAD baseline and collectEntry", { timeout: 20_000 }, () => {
  it("reads committed spec tasks from HEAD, not the working tree", async () => {
    await withTempRepo(async (repo) => {
      await writeRepoFiles(repo, {
        ".kiro/specs/one/tasks.md": "- [x] a\n- [ ] b",
        ".kiro/specs/one/nested/tasks.md": "- [x] n",
      });
      await commitAll(repo);
      await writeRepoFiles(repo, {
        ".kiro/specs/one/tasks.md": "- [x] a\n- [x] b",
        ".kiro/specs/two/tasks.md": "- [x] c",
      });
      expect(await headSpecTasks(repo.dir, repoEnv(repo))).toEqual([
        { dir: "one", tasksMd: "- [x] a\n- [ ] b" },
      ]);
      const prior = lineOf(entryFor("other", 0));
      const baseline = await baselineProgress({
        root: repo.dir,
        sessionId: "s",
        prior,
        env: repoEnv(repo),
      });
      expect(baseline).toEqual({ one: { completed: 1, total: 2 } });
      const entry = await collectEntry({
        root: repo.dir,
        event: { session_id: "s" },
        env: {},
        now: NOW,
      });
      expect(finishedSpecTasks(entry.spec_progress, baseline)).toEqual({ one: 1, two: 1 });
      expect(sortedPaths(entry.files_changed)).toEqual([
        ".kiro/specs/one/tasks.md",
        ".kiro/specs/two/tasks.md",
      ]);
    });
  });

  it("gives an empty baseline when HEAD does not exist", async () => {
    await withTempRepo(
      async (repo) => {
        expect(await headSpecTasks(repo.dir, repoEnv(repo))).toEqual([]);
      },
      { initialCommit: false },
    );
  });
});
