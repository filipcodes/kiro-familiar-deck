import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { CACHE_DIR, ensureCacheDir } from "./cache-dir.ts";
import { oneLine } from "./diagnostic.ts";
import { findActiveSpecTask, readSpecTasks, type SpecTasks } from "./tasks.ts";

/** Compaction snapshot file name inside CACHE_DIR. */
export const SNAPSHOT_FILE = "compaction-active-task.json";

/** Snapshot path relative to the repo root: `.kiro/.cache/compaction-active-task.json`. */
export const SNAPSHOT_PATH = path.join(CACHE_DIR, SNAPSHOT_FILE);

/** The Active_Spec_Task and the spec directory it belongs to. */
export interface CompactionSnapshot {
  spec: string;
  task: string;
}

/** The snapshot for these specs: the Active_Spec_Task, or `null` when no `[-]` task exists. */
export function buildSnapshot(specs: readonly SpecTasks[]): CompactionSnapshot | null {
  const active = findActiveSpecTask(specs);
  return active === null ? null : { spec: active.spec, task: active.task };
}

/** The snapshot file body: one JSON object and a trailing newline. */
export function serializeSnapshot(snapshot: CompactionSnapshot): string {
  return `${JSON.stringify({ spec: snapshot.spec, task: snapshot.task })}\n`;
}

/** The snapshot in `text`, or `null` unless it is a JSON object with string `spec` and `task`. */
export function parseSnapshot(text: string): CompactionSnapshot | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const { spec, task } = value as Record<string, unknown>;
  return typeof spec === "string" && typeof task === "string" ? { spec, task } : null;
}

/** The PostCompact stdout: one line naming the task and its spec, or `""` when there is none. */
export function renderPostCompact(snapshot: CompactionSnapshot | null): string {
  if (snapshot === null) {
    return "";
  }
  const task = oneLine(snapshot.task);
  const spec = oneLine(snapshot.spec);
  return `Active spec task (restored after compaction): ${task} (spec ${spec}, .kiro/specs/${spec}/tasks.md)\n`;
}

/** PreCompact: writes the snapshot under `root`, or removes a stale one when no task is active. */
export async function writeCompactionSnapshot(root: string): Promise<CompactionSnapshot | null> {
  const snapshot = buildSnapshot(await readSpecTasks(root));
  if (snapshot === null) {
    await rm(path.join(root, SNAPSHOT_PATH), { force: true });
    return null;
  }
  const dir = await ensureCacheDir(root);
  await writeFile(path.join(dir, SNAPSHOT_FILE), serializeSnapshot(snapshot), "utf8");
  return snapshot;
}

async function readSnapshotFile(root: string): Promise<CompactionSnapshot | null> {
  try {
    return parseSnapshot(await readFile(path.join(root, SNAPSHOT_PATH), "utf8"));
  } catch {
    return null; // missing or unreadable: fall back to the live task list
  }
}

/** PostCompact: the snapshot under `root`, else the live Active_Spec_Task, rendered for stdout. */
export async function restoreCompactionOutput(root: string): Promise<string> {
  const snapshot = (await readSnapshotFile(root)) ?? buildSnapshot(await readSpecTasks(root));
  return renderPostCompact(snapshot);
}
