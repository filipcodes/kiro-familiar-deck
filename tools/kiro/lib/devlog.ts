import { changedPaths, runGit, type RunGitOptions } from "./git.ts";
import { resolveSessionId, type RawEvent } from "./stdin.ts";
import { parseCheckboxes, readSpecTasks, type SpecTasks } from "./tasks.ts";

/** The Devlog file, relative to the Repo root. */
export const DEVLOG_PATH = "docs/kiro/devlog.jsonl";

/** Task counts of one spec: boxes marked `[x]` and all task boxes. */
export interface SpecProgress {
  completed: number;
  total: number;
}

/** Spec directory name under `.kiro/specs/` to its task counts. */
export type SpecProgressMap = Record<string, SpecProgress>;

/** One Devlog line (Requirement 16). Plain types: zod is not installed in `tools/kiro` yet. */
export interface DevlogEntry {
  /** ISO 8601 UTC timestamp, e.g. `2026-11-29T18:40:00.000Z`. */
  ts: string;
  session_id: string;
  files_changed: string[];
  spec_progress: SpecProgressMap;
}

/** Completed (`[x]`) and total task boxes of one `tasks.md`. */
export function progressOf(tasksMd: string): SpecProgress {
  const boxes = parseCheckboxes(tasksMd);
  return { completed: boxes.filter((box) => box.mark === "x").length, total: boxes.length };
}

/** Task counts per spec; `Object.fromEntries` keeps a spec named `__proto__` as an own key. */
export function specProgress(specs: readonly SpecTasks[]): SpecProgressMap {
  return Object.fromEntries(specs.map((spec) => [spec.dir, progressOf(spec.tasksMd)]));
}

export interface BuildEntryInput {
  event: RawEvent;
  env: NodeJS.ProcessEnv;
  now: Date;
  /** Changed paths relative to the Repo root, as `changedPaths` returns them. */
  filesChanged: readonly string[];
  specs: readonly SpecTasks[];
}

/** A Devlog_Entry from already collected state; pure. */
export function buildEntry(input: BuildEntryInput): DevlogEntry {
  return {
    ts: input.now.toISOString(),
    session_id: resolveSessionId(input.event, input.env),
    files_changed: [...input.filesChanged],
    spec_progress: specProgress(input.specs),
  };
}

function copyProgress(progress: SpecProgressMap): SpecProgressMap {
  return Object.fromEntries(
    Object.entries(progress).map(([spec, { completed, total }]) => [spec, { completed, total }]),
  );
}

/** The entry as one JSON line without a newline, holding exactly the four Devlog_Entry fields. */
export function serializeEntry(entry: DevlogEntry): string {
  return JSON.stringify({
    ts: entry.ts,
    session_id: entry.session_id,
    files_changed: entry.files_changed,
    spec_progress: copyProgress(entry.spec_progress),
  });
}

/** New Devlog content: `prior` unchanged, `\n` if it lacks one, then one JSON line and `\n`. */
export function appendEntry(prior: string | undefined, entry: DevlogEntry): string {
  const base = prior ?? "";
  const separator = base === "" || base.endsWith("\n") ? "" : "\n";
  return `${base}${separator}${serializeEntry(entry)}\n`;
}

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isIsoUtc(value: unknown): value is string {
  return typeof value === "string" && ISO_UTC.test(value) && !Number.isNaN(Date.parse(value));
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseProgress(value: unknown): SpecProgress | null {
  if (!isRecord(value) || !isCount(value["completed"]) || !isCount(value["total"])) {
    return null;
  }
  return { completed: value["completed"], total: value["total"] };
}

function parseProgressMap(value: unknown): SpecProgressMap | null {
  if (!isRecord(value)) {
    return null;
  }
  const entries: [string, SpecProgress][] = [];
  for (const [spec, raw] of Object.entries(value)) {
    const progress = parseProgress(raw);
    if (progress === null) {
      return null;
    }
    entries.push([spec, progress]);
  }
  return Object.fromEntries(entries);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** One Devlog line as a Devlog_Entry, or `null` when it is not valid JSON with the right shape. */
export function parseEntry(line: string): DevlogEntry | null {
  const value = parseJson(line);
  if (!isRecord(value)) {
    return null;
  }
  const { ts, session_id: sessionId, files_changed: files } = value;
  if (!isIsoUtc(ts) || typeof sessionId !== "string" || !isStringArray(files)) {
    return null;
  }
  const progress = parseProgressMap(value["spec_progress"]);
  if (progress === null) {
    return null;
  }
  return { ts, session_id: sessionId, files_changed: [...files], spec_progress: progress };
}

/** Every valid Devlog_Entry in file order; blank and malformed lines are skipped. */
export function parseDevlog(content: string): DevlogEntry[] {
  return content
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => parseEntry(line))
    .filter((entry) => entry !== null);
}

/** The last valid Devlog_Entry with this `session_id`, or `null` when there is none. */
export function lastEntryForSession(
  content: string | undefined,
  sessionId: string,
): DevlogEntry | null {
  if (content === undefined) {
    return null;
  }
  return parseDevlog(content).findLast((entry) => entry.session_id === sessionId) ?? null;
}

/** Per current spec, how many more tasks are `[x]` than in `baseline` (absent spec: 0; never negative). */
export function finishedSpecTasks(
  current: SpecProgressMap,
  baseline: SpecProgressMap,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(current).map(([spec, progress]) => {
      const before = Object.hasOwn(baseline, spec) ? (baseline[spec]?.completed ?? 0) : 0;
      return [spec, Math.max(0, progress.completed - before)];
    }),
  );
}

const HEAD_TASKS_PATH = /^\.kiro\/specs\/([^/]+)\/tasks\.md$/u;

function gitOptions(root: string, env: NodeJS.ProcessEnv | undefined): RunGitOptions {
  return env === undefined ? { cwd: root } : { cwd: root, env };
}

/** Each `.kiro/specs/<dir>/tasks.md` committed in `HEAD`; `[]` when `HEAD` or git is missing. */
export async function headSpecTasks(root: string, env?: NodeJS.ProcessEnv): Promise<SpecTasks[]> {
  const options = gitOptions(root, env);
  const listArgs = [
    "ls-tree",
    "-r",
    "-z",
    "--full-tree",
    "--name-only",
    "HEAD",
    "--",
    ".kiro/specs",
  ];
  const listing = await runGit(listArgs, options);
  if (!listing.ok) {
    return [];
  }
  const specs: SpecTasks[] = [];
  for (const file of listing.stdout.split("\0")) {
    const dir = HEAD_TASKS_PATH.exec(file)?.[1];
    if (dir === undefined) {
      continue;
    }
    const shown = await runGit(["show", `HEAD:${file}`], options);
    if (shown.ok) {
      specs.push({ dir, tasksMd: shown.stdout });
    }
  }
  return specs;
}

export interface BaselineInput {
  /** Repo root that holds `.kiro/specs/`. */
  root: string;
  sessionId: string;
  /** Current Devlog content, `undefined` when the file does not exist. */
  prior: string | undefined;
  env?: NodeJS.ProcessEnv;
}

/** Spec progress of the session's last Devlog_Entry, else of the `tasks.md` files in `HEAD`. */
export async function baselineProgress(input: BaselineInput): Promise<SpecProgressMap> {
  const last = lastEntryForSession(input.prior, input.sessionId);
  if (last !== null) {
    return last.spec_progress;
  }
  return specProgress(await headSpecTasks(input.root, input.env));
}

export interface CollectEntryInput {
  /** Repo root: git status and `.kiro/specs/` are read from here. */
  root: string;
  event: RawEvent;
  env: NodeJS.ProcessEnv;
  now: Date;
}

/** Reads changed paths and spec tasks under `root` into a Devlog_Entry; git failure gives `[]`. */
export async function collectEntry(input: CollectEntryInput): Promise<DevlogEntry> {
  const [files, specs] = await Promise.all([changedPaths(input.root), readSpecTasks(input.root)]);
  return buildEntry({
    event: input.event,
    env: input.env,
    now: input.now,
    filesChanged: files ?? [],
    specs,
  });
}
