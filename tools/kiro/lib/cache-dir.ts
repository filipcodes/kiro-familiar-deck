import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { runGit, stripTrailingNewline } from "./git.ts";

/** Untracked hook state directory, relative to the repo root. */
export const CACHE_DIR = path.join(".kiro", ".cache");

/** The `info/exclude` line that keeps CACHE_DIR out of git; anchored at the repo top level. */
export const CACHE_EXCLUDE_LINE = "/.kiro/.cache/";

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readOrEmpty(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return "";
    }
    throw error;
  }
}

/** True when `text` holds `line` as a whole line (CRLF tolerated). */
export function hasLine(text: string, line: string): boolean {
  return text.split(/\r?\n/u).includes(line);
}

/** The bytes to append so `text` gains `line` as its last line; `""` when it is already there. */
export function lineSuffix(text: string, line: string): string {
  if (hasLine(text, line)) {
    return "";
  }
  const separator = text === "" || text.endsWith("\n") ? "" : "\n";
  return `${separator}${line}\n`;
}

/** Absolute path of the `info/exclude` file git reads for `root` (shared by worktrees); `null` outside git. */
export async function excludeFilePath(root: string): Promise<string | null> {
  const result = await runGit(["rev-parse", "--git-path", "info/exclude"], { cwd: root });
  const file = stripTrailingNewline(result.stdout);
  return result.ok && file !== "" ? path.resolve(root, file) : null;
}

/** Appends CACHE_EXCLUDE_LINE to `info/exclude` once; returns false when `root` is not in a git repo. */
export async function excludeCacheDir(root: string): Promise<boolean> {
  const file = await excludeFilePath(root);
  if (file === null) {
    return false;
  }
  const suffix = lineSuffix(await readOrEmpty(file), CACHE_EXCLUDE_LINE);
  if (suffix !== "") {
    await mkdir(path.dirname(file), { recursive: true });
    await appendFile(file, suffix, "utf8");
  }
  return true;
}

/** Creates `<root>/.kiro/.cache/`, excluded from git without touching `.gitignore`; `root` is the repo top level. */
export async function ensureCacheDir(root: string): Promise<string> {
  await excludeCacheDir(root);
  const dir = path.join(root, CACHE_DIR);
  await mkdir(dir, { recursive: true });
  return dir;
}
