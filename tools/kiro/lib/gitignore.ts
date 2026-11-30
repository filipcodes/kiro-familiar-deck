import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import path from "node:path";
import { runGit } from "./git.ts";

/** Paths under `.kiro/` that a `.gitignore` must not hide. */
export const KIRO_PROBE_PATHS = [
  ".kiro",
  ".kiro/",
  ".kiro/hooks/x.json",
  ".kiro/steering/a.md",
  ".kiro/specs/s/tasks.md",
] as const;

// Two git calls per check; short timeouts keep the total under the hook handler deadline.
const GIT_TIMEOUT_MS = 4000;

/** Env that keeps the user's global and system git config out of the scratch repo. */
function scratchEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1" };
}

async function checkInScratchRepo(dir: string, body: string): Promise<boolean> {
  const env = scratchEnv();
  const init = await runGit(["init", "--quiet"], { cwd: dir, env, timeoutMs: GIT_TIMEOUT_MS });
  if (!init.ok) {
    return true;
  }
  await writeFile(path.join(dir, ".gitignore"), body, "utf8");
  const args = ["-c", `core.excludesFile=${devNull}`, "check-ignore", "--no-index"]; // -q allows one path only
  const check = await runGit([...args, "--", ...KIRO_PROBE_PATHS], {
    cwd: dir,
    env,
    timeoutMs: GIT_TIMEOUT_MS,
  });
  return check.code !== 1; // 0: something is ignored; 1: nothing is; anything else: git failed
}

/** True when `body` as a `.gitignore` hides any KIRO_PROBE_PATHS; true on any failure (fail closed). */
export async function ignoresKiro(body: string): Promise<boolean> {
  let dir: string | undefined;
  try {
    dir = await mkdtemp(path.join(tmpdir(), "kfd-gitignore-"));
    return await checkInScratchRepo(dir, body);
  } catch {
    return true;
  } finally {
    await removeScratch(dir);
  }
}

async function removeScratch(dir: string | undefined): Promise<void> {
  if (dir === undefined) {
    return;
  }
  try {
    await rm(dir, { recursive: true, force: true });
  } catch {
    // A leftover scratch dir in the OS temp dir must not change the verdict.
  }
}
