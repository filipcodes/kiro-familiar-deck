import { spawnSync } from "node:child_process";
import {
  access,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CAPTURE_DIR } from "./lib/capture.ts";
import { CAPTURE_TRIGGERS, shellQuote } from "./lib/capture-hook.ts";
import { hookBaseEnv, REPO_ROOT, TOOLS_KIRO_DIR } from "./test-helpers/spawn-hook.ts";

interface HookEntry {
  trigger: string;
  matcher?: string;
  timeout: number;
  enabled: boolean;
  action: { type: string; command: string };
}

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}

const INSTALLER = path.join(
  REPO_ROOT,
  ".kiro/skills/hook-contract-testing/scripts/install-capture-hook.sh",
);
const CAPTURE_SCRIPT = path.join(TOOLS_KIRO_DIR, "capture-event.ts");

function runInstaller(args: readonly string[]): Run {
  const result = spawnSync("/bin/bash", [INSTALLER, ...args], {
    cwd: tmpdir(),
    env: hookBaseEnv(),
    encoding: "utf8",
    timeout: 20_000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function readHooks(file: string): Promise<HookEntry[]> {
  const parsed = JSON.parse(await readFile(file, "utf8")) as {
    version: string;
    hooks: HookEntry[];
  };
  expect(parsed.version).toBe("v1");
  return parsed.hooks;
}

function triggers(hooks: readonly HookEntry[]): string[] {
  return hooks.map((hook) => hook.trigger);
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function withTempDir<T>(body: (dir: string) => Promise<T>): Promise<T> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), "kfd-install-capture-")));
  try {
    return await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Runs one installed command through `/bin/sh`, as Kiro does, so the shell quoting is exercised. */
function runInstalledCommand(command: string, workspace: string): Run {
  const stdin = JSON.stringify({ hook_event_name: "Stop", cwd: workspace, session_id: "s-1" });
  const result = spawnSync("/bin/sh", ["-c", command], {
    cwd: workspace,
    env: hookBaseEnv(),
    input: stdin,
    encoding: "utf8",
    timeout: 20_000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe("the Repo's .kiro/hooks/capture.json", () => {
  it("is disabled and has one command entry per capture trigger", async () => {
    const hooks = await readHooks(path.join(REPO_ROOT, ".kiro/hooks/capture.json"));
    expect(triggers(hooks)).toEqual([...CAPTURE_TRIGGERS]);
    for (const hook of hooks) {
      expect(hook).toMatchObject({ enabled: false, action: { type: "command" } });
      expect(hook.action.command).toBe(`node tools/kiro/capture-event.ts ${hook.trigger}`);
      expect(hook.matcher).toBeUndefined();
      expect(hook.timeout).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("install-capture-hook.sh", { timeout: 60_000 }, () => {
  it("refuses a target inside the Repo with exit 2 and creates nothing", async () => {
    const inside = path.join(TOOLS_KIRO_DIR, `.install-capture-test-${String(process.pid)}`);
    try {
      for (const target of [inside, REPO_ROOT]) {
        const result = runInstaller([target]);
        expect(result.status).toBe(2);
        expect(result.stderr).toContain("resolves inside the Repo");
      }
      expect(await exists(inside)).toBe(false);
    } finally {
      await rm(inside, { recursive: true, force: true });
    }
  });

  it("writes a disabled hook that runs the Repo's capture-event.ts by absolute path", async () => {
    await withTempDir(async (base) => {
      const workspace = path.join(base, `demo dir's "quoted"`);
      const result = runInstaller([workspace]);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(path.join(workspace, CAPTURE_DIR));
      const hooks = await readHooks(path.join(workspace, ".kiro/hooks/capture.json"));
      expect(triggers(hooks)).toEqual([...CAPTURE_TRIGGERS]);
      for (const hook of hooks) {
        expect(hook.enabled).toBe(false);
        expect(hook.action.command).toBe(`node ${shellQuote(CAPTURE_SCRIPT)} ${hook.trigger}`);
      }
      const stop = runInstalledCommand(
        hooks[CAPTURE_TRIGGERS.indexOf("Stop")]?.action.command ?? "",
        workspace,
      );
      expect(stop).toEqual({ status: 0, stdout: "", stderr: "" });
      expect(await readdir(path.join(workspace, CAPTURE_DIR))).toHaveLength(1);
    });
  });

  it("refuses to overwrite an existing capture.json without --force", async () => {
    await withTempDir(async (workspace) => {
      const file = path.join(workspace, ".kiro/hooks/capture.json");
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, "keep me\n", "utf8");
      const refused = runInstaller([workspace]);
      expect(refused.status).toBe(2);
      expect(refused.stderr).toContain("--force");
      expect(await readFile(file, "utf8")).toBe("keep me\n");
      expect(runInstaller([workspace, "--force"]).status).toBe(0);
      expect(triggers(await readHooks(file))).toEqual([...CAPTURE_TRIGGERS]);
    });
  });
});
