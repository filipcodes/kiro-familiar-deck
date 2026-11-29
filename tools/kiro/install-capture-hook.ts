import { randomBytes } from "node:crypto";
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CAPTURE_DIR, isInsideRepo } from "./lib/capture.ts";
import { installedHookFile } from "./lib/capture-hook.ts";
import { errorMessage, oneLine } from "./lib/diagnostic.ts";

// Writes `<workspace>/.kiro/hooks/capture.json` (disabled) for a Demo_Workspace; exit 0 ok, 2 refused, 1 error.

const NAME = "install-capture-hook";
const USAGE = "usage: install-capture-hook.sh <workspace> [--force]";
const CAPTURE_SCRIPT = fileURLToPath(new URL("capture-event.ts", import.meta.url));
const REPO_ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const TEMPLATE = path.join(REPO_ROOT, ".kiro", "hooks", "capture.json");

/** A refusal (exit 2), as opposed to an unexpected error (exit 1). */
class Refusal extends Error {}

interface Options {
  readonly workspace: string;
  readonly force: boolean;
}

function parseArgs(argv: readonly string[]): Options | null {
  const rest = argv.filter((arg) => arg !== "--force");
  const workspace = rest[0];
  if (
    rest.length !== 1 ||
    workspace === undefined ||
    workspace === "" ||
    workspace.startsWith("-")
  ) {
    return null;
  }
  return { workspace, force: rest.length < argv.length };
}

function refuseInsideRepo(target: string): void {
  if (isInsideRepo(target, REPO_ROOT)) {
    throw new Refusal(
      `refusing: ${target} resolves inside the Repo (${REPO_ROOT}); use a Demo_Workspace outside it`,
    );
  }
}

async function hookFileText(): Promise<string> {
  const built = installedHookFile(JSON.parse(await readFile(TEMPLATE, "utf8")), CAPTURE_SCRIPT);
  if (!built.ok) {
    throw new Error(`${TEMPLATE}: ${built.problem}`);
  }
  return built.text;
}

function isExistsError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}

async function writeNew(file: string, text: string): Promise<void> {
  try {
    await writeFile(file, text, { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if (isExistsError(error)) {
      throw new Refusal(`refusing: ${file} already exists; pass --force to overwrite it`);
    }
    throw error;
  }
}

/** With --force, writes a temp file and renames it, so a symlink at `file` is replaced, never followed. */
async function replace(file: string, text: string): Promise<void> {
  const temp = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  try {
    await writeFile(temp, text, { encoding: "utf8", flag: "wx" });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

function nextSteps(workspace: string, file: string): string {
  return [
    `Installed the Capture_Hook, disabled, at ${file}`,
    `Each entry runs \`node\` from PATH with ${CAPTURE_SCRIPT}`,
    "Next steps:",
    `  1. Open ${workspace} in Kiro.`,
    `  2. In ${file}, set "enabled": true on the entries to capture.`,
    "  3. Ask the agent to (1) create a file, (2) append to it, (3) edit it with a string replace,",
    "     (4) save a file in the editor and (5) run a shell command.",
    `  4. Captures land in ${path.join(workspace, CAPTURE_DIR)}/; set "enabled": false again when done.`,
    "",
  ].join("\n");
}

async function install(options: Options): Promise<string> {
  const target = path.resolve(options.workspace);
  refuseInsideRepo(target);
  await mkdir(target, { recursive: true });
  const workspace = await realpath(target);
  refuseInsideRepo(workspace);
  const hooksDir = path.join(workspace, ".kiro", "hooks");
  refuseInsideRepo(hooksDir);
  await mkdir(hooksDir, { recursive: true });
  const file = path.join(hooksDir, "capture.json");
  refuseInsideRepo(file); // `.kiro`, `hooks` or the file itself may be a symlink into the Repo
  const text = await hookFileText();
  await (options.force ? replace(file, text) : writeNew(file, text));
  return nextSteps(workspace, file);
}

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  const options = parseArgs(argv);
  if (options === null) {
    return { code: 1, out: "", err: USAGE };
  }
  try {
    return { code: 0, out: await install(options), err: "" };
  } catch (error) {
    const code = error instanceof Refusal ? 2 : 1;
    const message = error instanceof Refusal ? error.message : errorMessage(error);
    return { code, out: "", err: `${NAME}: ${message}` };
  }
}

const result = await run(process.argv.slice(2));
process.stdout.write(result.out);
if (result.err !== "") {
  process.stderr.write(`${oneLine(result.err)}\n`);
}
process.exitCode = result.code;
