import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot, runGit, stripTrailingNewline } from "./lib/git.ts";
import {
  applyAmendments,
  bulletsOutsideAddedRules,
  compareEngineeringBullets,
  engineeringSection,
  fileLinkTargets,
  frontMatter,
  packageScripts,
  referencesSpikeDirectory,
  SENTENCE_PAIR,
  vitestWithoutRun,
  type EngineeringSection,
} from "./lib/steering-checks.ts";

// Approved_Amendments: baseline bullet text to the approved text the user signed off.
const APPROVED_AMENDMENTS: ReadonlyMap<string, string> = new Map([
  [
    "- Order the HTML `<head>` correctly.",
    "- Order the HTML `<head>` correctly in regards to performance and blocking.",
  ],
]);

const STEERING = ".kiro/steering";
const ENGINEERING_FILES = ["engineering.md", "engineering-web.md", "engineering-plugin.md"];
const ALWAYS_FILES = [
  "engineering.md",
  "product-boundary.md",
  "product.md",
  "tech.md",
  "structure.md",
];
const FILE_MATCH_FILES = [
  { file: "engineering-web.md", pattern: "packages/website/**" },
  { file: "engineering-plugin.md", pattern: "packages/plugin/**" },
];
// Requirement 10 facts that tech.md must copy as text (Requirement 9.4), keyed by criterion.
const TECH_FACTS = [
  { req: "10.1", text: "pnpm workspace with globs `packages/*` and `tools/*`" },
  { req: "10.2", text: "MIT `LICENSE`" },
  { req: "10.3", text: "TypeScript is pinned to a `~6.0.x` range" },
  { req: "10.4", text: "`typescript-eslint` is pinned to an exact version" },
  { req: "10.5", text: "`tsconfig.base.json` extends `@tsconfig/strictest`" },
  { req: "10.6", text: "ESLint 10 `defineConfig`" },
  { req: "10.6", text: "`strictTypeChecked` and `stylisticTypeChecked`" },
  { req: "10.6", text: "`parserOptions.projectService: true`" },
  { req: "10.6", text: "`disableTypeChecked` to JavaScript config files" },
  { req: "10.6", text: "`eslint-config-prettier` is the last entry" },
  { req: "10.7", text: "`--max-warnings 0`" },
  { req: "10.8", text: "`engines.node` as `^22.22.3 || ^24.16 || >=26.3`" },
  { req: "10.9", text: "`.nvmrc` names one Node version that satisfies `engines.node`" },
  { req: "10.10", text: "enables `erasableSyntaxOnly` and `allowImportingTsExtensions`" },
  { req: "10.11", text: "use explicit `.ts` extensions" },
  { req: "10.12", text: "`node tools/kiro/<script>.ts` through Node's built-in type stripping" },
  { req: "10.12", text: "no build step, no `tsx`" },
  { req: "10.13", text: "## Verified tool versions" },
  { req: "10.14", text: "`pnpm format` (`prettier --write .`)" },
  { req: "10.14", text: "`pnpm format:check` (`prettier --check .`)" },
  { req: "10.14", text: "`.prettierrc.json` sets every option explicitly" },
  { req: "10.17", text: "`local/one-line-comments`" },
  { req: "10.17", text: "`tools/kiro/fixtures/` is in `globalIgnores`" },
  { req: "10.18", text: "`RuleTester` tests" },
  { req: "10.19", text: "`max-depth` 3" },
  { req: "10.19", text: "`max-nested-callbacks` 3" },
  { req: "10.19", text: "`complexity` 10" },
  { req: "10.19", text: "`sonarjs/cognitive-complexity` 10" },
  { req: "10.19", text: "`max-lines-per-function` 50" },
  { req: "10.19", text: "`max-statements` 15" },
  { req: "10.19", text: "`no-nested-ternary`" },
  { req: "10.19", text: "`@typescript-eslint/max-params` 2" },
  { req: "10.19", text: "takes a named options object" },
  { req: "10.20", text: "`pnpm view <pkg> version`" },
  { req: "11.2", text: "`fc.configureGlobal` with a fixed seed" },
  { req: "11.3", text: "`vitest --run`" },
];
const VERIFIED_TOOLS = ["node", "pnpm", "kiro-cli", "streamdeck", "gh", "actionlint"];
const SPIKE_SCAN_PREFIXES = ["tools/", "docs/kiro/", ".github/", ".kiro/"];
const SPIKE_SCAN_EXCLUDED_PREFIX = ".kiro/specs/";
const SPIKE_ALLOWED_FILE = "tools/kiro/drafts/kiroignore";
const IGNORED_ROOT = ".kiroween/";
const GIT_TIMEOUT_MS = 20_000;

const rootPromise = findRoot();

async function findRoot(): Promise<string> {
  const root = await repoRoot(import.meta.dirname);
  if (root === null) {
    throw new Error(`not inside a git repository: ${import.meta.dirname}`);
  }
  return root;
}

async function git(args: readonly string[]): Promise<string> {
  const result = await runGit(args, { cwd: await rootPromise, timeoutMs: GIT_TIMEOUT_MS });
  if (!result.ok) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout;
}

async function readRepoFile(file: string): Promise<string | null> {
  try {
    return await readFile(path.join(await rootPromise, file), "utf8");
  } catch {
    return null;
  }
}

async function readSteering(file: string): Promise<string> {
  const text = await readRepoFile(`${STEERING}/${file}`);
  if (text === null) {
    throw new Error(`cannot read ${STEERING}/${file}`);
  }
  return text;
}

async function baselineSection(): Promise<EngineeringSection> {
  const roots = stripTrailingNewline(await git(["rev-list", "--max-parents=0", "HEAD"])).split(
    "\n",
  );
  expect(roots, "the Baseline_Commit must be the only root commit").toHaveLength(1);
  const decisions = await git(["show", `${roots[0] ?? ""}:${STEERING}/decisions.md`]);
  const section = engineeringSection(decisions);
  if (section === null) {
    throw new Error("the Baseline_Commit decisions.md has no Engineering rules section");
  }
  return section;
}

async function listedFiles(): Promise<string[]> {
  const output = await git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  return output.split("\0").filter((file) => file !== "" && !file.startsWith(IGNORED_ROOT));
}

async function readListed(files: readonly string[]): Promise<{ file: string; text: string }[]> {
  const texts = await Promise.all(files.map((file) => readRepoFile(file)));
  return files.flatMap((file, index) => {
    const text = texts[index];
    return text === undefined || text === null ? [] : [{ file, text }];
  });
}

async function ignoredTargets(targets: readonly string[]): Promise<Set<string>> {
  if (targets.length === 0) {
    return new Set();
  }
  const result = await runGit(["check-ignore", "--", ...targets], {
    cwd: await rootPromise,
    timeoutMs: GIT_TIMEOUT_MS,
  });
  if (result.code !== 0 && result.code !== 1) {
    throw new Error(`git check-ignore failed: ${result.stderr}`);
  }
  return new Set(stripTrailingNewline(result.stdout).split("\n").filter(Boolean));
}

function linksIn(entry: { file: string; text: string }): { file: string; target: string }[] {
  return fileLinkTargets(entry.text).map((target) => ({ file: entry.file, target }));
}

function inSpikeScanScope(file: string): boolean {
  if (file === SPIKE_ALLOWED_FILE || file.startsWith(SPIKE_SCAN_EXCLUDED_PREFIX)) {
    return false;
  }
  return SPIKE_SCAN_PREFIXES.some((prefix) => file.startsWith(prefix));
}

function watchModeCommands(entry: { file: string; text: string }): string[] {
  const file = entry.file;
  const isPackage = path.posix.basename(file) === "package.json";
  const isScanned =
    isPackage ||
    file.endsWith(".sh") ||
    file.startsWith(".github/workflows/") ||
    file.startsWith(".kiro/hooks/");
  if (!isScanned) {
    return [];
  }
  const texts = isPackage ? packageScripts(entry.text) : [entry.text];
  return texts.flatMap((text) => vitestWithoutRun(text).map((command) => `${file}: ${command}`));
}

describe("Engineering_Wording_Test", () => {
  it("keeps exactly the one approved amendment, and its baseline text exists", async () => {
    expect([...APPROVED_AMENDMENTS]).toEqual([
      [
        "- Order the HTML `<head>` correctly.",
        "- Order the HTML `<head>` correctly in regards to performance and blocking.",
      ],
    ]);
    const { bullets } = await baselineSection();
    expect(bullets).toEqual(expect.arrayContaining([...APPROVED_AMENDMENTS.keys()]));
  });

  it("places every baseline bullet once, word for word, in order across the Engineering_Files", async () => {
    const { bullets } = await baselineSection();
    const files = await Promise.all(
      ENGINEERING_FILES.map(async (name) => ({
        name,
        bullets: bulletsOutsideAddedRules(await readSteering(name)),
      })),
    );
    const expected = applyAmendments(bullets, APPROVED_AMENDMENTS);
    expect(compareEngineeringBullets({ expected, files })).toEqual([]);
  });
});

describe("decisions.md after the split", () => {
  it("holds no Engineering_Section line and no sentence pair", async () => {
    const { lines } = await baselineSection();
    const decisions = await readSteering("decisions.md");
    const current = new Set(decisions.split(/\r?\n/u));
    expect(lines.filter((line) => current.has(line))).toEqual([]);
    expect(decisions).not.toContain(SENTENCE_PAIR);
  });

  it("has exactly one pointer line naming engineering.md", async () => {
    const decisions = await readSteering("decisions.md");
    const pointers = decisions.split(/\r?\n/u).filter((line) => line.includes("engineering.md"));
    expect(pointers).toHaveLength(1);
  });
});

describe("steering front matter", () => {
  it.each(ALWAYS_FILES)("%s has inclusion: always", async (file) => {
    expect(frontMatter(await readSteering(file)).get("inclusion")).toBe("always");
  });

  it.each(FILE_MATCH_FILES)("$file has inclusion: fileMatch for $pattern", async (entry) => {
    const entries = frontMatter(await readSteering(entry.file));
    expect(entries.get("inclusion")).toBe("fileMatch");
    expect(entries.get("fileMatchPattern")).toBe(entry.pattern);
  });
});

describe("tech.md Requirement 10 facts", () => {
  it.each(TECH_FACTS)("states $req: $text", async (fact) => {
    expect((await readSteering("tech.md")).replaceAll(/\s+/gu, " ")).toContain(fact.text);
  });

  it.each(VERIFIED_TOOLS)("records a verified version row for %s", async (tool) => {
    expect(await readSteering("tech.md")).toContain(`\n| ${tool} | `);
  });
});

describe("repository scans", () => {
  it("finds no file link whose target git check-ignore reports as ignored", async () => {
    const links = (await readListed(await listedFiles())).flatMap((entry) => linksIn(entry));
    const ignored = await ignoredTargets([...new Set(links.map((link) => link.target))]);
    const found = links.filter((link) => ignored.has(link.target));
    expect(found.map((link) => `${link.file}: ${link.target}`)).toEqual([]);
  });

  it("finds no Spike_Directory reference outside the allowed draft", async () => {
    const scoped = (await listedFiles()).filter((file) => inSpikeScanScope(file));
    const found = (await readListed(scoped)).filter(({ text }) => referencesSpikeDirectory(text));
    expect(found.map(({ file }) => file)).toEqual([]);
  });

  it("finds no Vitest invocation without --run in scripts, workflows and hooks", async () => {
    const entries = await readListed(await listedFiles());
    expect(entries.flatMap((entry) => watchModeCommands(entry))).toEqual([]);
  });
});
