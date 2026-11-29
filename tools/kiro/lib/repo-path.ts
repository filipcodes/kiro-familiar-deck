import { realpathSync } from "node:fs";
import path from "node:path";

export interface SavedPath {
  /** Absolute real path of the saved file; empty when the event path is empty or holds a NUL byte. */
  readonly path: string;
  /** True when `path` equals the real repo root or lies under it at a segment boundary. */
  readonly insideRepo: boolean;
}

function tryRealpath(target: string): string | null {
  try {
    return realpathSync.native(target);
  } catch {
    return null;
  }
}

/** Real path of `absolute`: realpath of its longest existing prefix, then the rest resolved lexically. */
export function physicalPath(absolute: string): string {
  const segments = absolute.split(path.sep);
  for (let count = segments.length; count > 0; count -= 1) {
    const prefix = segments.slice(0, count).join(path.sep);
    const real = tryRealpath(prefix === "" ? path.sep : prefix);
    if (real !== null) {
      return path.resolve(real, ...segments.slice(count));
    }
  }
  return path.resolve(absolute);
}

/** True when `child` equals `root` or lies under it; both must be absolute and normalized. */
export function isInsideRoot(root: string, child: string): boolean {
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  return child === root || child.startsWith(prefix);
}

/** Resolves `..` and symlinks in an event path (relative to `repoRoot`) and checks it is in the Repo. */
export function resolveSavedPath(eventPath: string, repoRoot: string): SavedPath {
  if (eventPath === "" || eventPath.includes("\0")) {
    return { path: "", insideRepo: false };
  }
  const realRoot = physicalPath(path.resolve(repoRoot));
  const raw = path.isAbsolute(eventPath) ? eventPath : `${realRoot}${path.sep}${eventPath}`;
  const resolved = physicalPath(raw);
  return { path: resolved, insideRepo: isInsideRoot(realRoot, resolved) };
}
