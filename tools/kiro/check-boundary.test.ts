import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ESLint, Linter } from "eslint";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Violation } from "./lib/boundary.ts";
import { hookBaseEnv, REPO_ROOT, TOOLS_KIRO_DIR } from "./test-helpers/spawn-hook.ts";

const CLI = path.join(TOOLS_KIRO_DIR, "check-boundary.ts");
const FIXTURES = path.join(TOOLS_KIRO_DIR, "fixtures", "boundary");

interface Reported {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly kind: string;
  readonly specifier: string;
}

interface CliRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs the CLI on an absolute tree root, or on a fixture name under `fixtures/boundary/`. */
function runChecker(tree: string, extraArgs: readonly string[] = []): CliRun {
  const root = path.isAbsolute(tree) ? tree : path.join(FIXTURES, tree);
  const result = spawnSync(process.execPath, [CLI, root, ...extraArgs], {
    cwd: REPO_ROOT,
    env: hookBaseEnv(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  });
  if (result.error !== undefined) {
    throw result.error;
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const REPORT_LINE = /^(?<file>[^:]+):(?<line>\d+):(?<column>\d+) (?<kind>\S+) (?<specifier>".*")$/u;

function parseReport(stdout: string): Reported[] {
  return stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const groups = REPORT_LINE.exec(line)?.groups;
      const specifier: unknown = JSON.parse(groups?.["specifier"] ?? "null");
      if (groups === undefined || typeof specifier !== "string") {
        throw new Error(`unexpected report line: ${line}`);
      }
      return {
        file: groups["file"] ?? "",
        line: Number(groups["line"]),
        column: Number(groups["column"]),
        kind: groups["kind"] ?? "",
        specifier,
      };
    });
}

interface ViolatingTree {
  readonly fixture: string;
  readonly expected: readonly Violation[];
}

/** Compact expectation rows: `[file, line, column, kind, specifier]`. */
type Row = readonly [string, number, number, Violation["kind"], string];

function rows(entries: readonly Row[]): Violation[] {
  return entries.map(([file, line, column, kind, specifier]) => ({
    file,
    line,
    column,
    kind,
    specifier,
  }));
}

const IMPORT = "import-into-tools-or-kiro";
const ABSOLUTE = "absolute-path-literal";
const REPO_SPECIFIC = "repo-specific-path-literal";
const MANIFEST = "manifest-dep-into-tools";
const SYMLINK = "symlink-into-tools-or-kiro";
const HOOK_CONSTANT = ".kiro/hooks/familiar-deck.json";

// Together these trees cover every checked file type and construct (imports, require, literals).
const VIOLATING_TREES: readonly ViolatingTree[] = [
  {
    fixture: "import-into-tools-or-kiro",
    expected: rows([
      ["packages/app/src/dynamic.js", 2, 17, IMPORT, "../../../.kiro/steering/product.md"],
      ["packages/app/src/encoded.ts", 1, 22, IMPORT, "../../../Tools/kiro/lib/x.ts"],
      ["packages/app/src/encoded.ts", 2, 26, IMPORT, ".KIRO/hooks/x.json"],
      ["packages/app/src/encoded.ts", 3, 24, IMPORT, "../../../%74ools/kiro/lib/x.ts"],
      ["packages/app/src/encoded.ts", 4, 28, IMPORT, "../../../%2Ekiro/steering/x.md"],
      [
        "packages/app/src/re-export.tsx",
        1,
        25,
        IMPORT,
        "@kiro-familiar-deck/tools-kiro/lib/run-hook.ts",
      ],
      ["packages/app/src/required.cjs", 3, 23, IMPORT, "../../../tools/kiro/lib/tasks.ts"],
      ["packages/app/src/static-import.ts", 1, 31, IMPORT, "../../../tools/kiro/lib/boundary.ts"],
      ["packages/app/src/template.mjs", 1, 23, IMPORT, "tools/kiro/run-kiro.ts"],
      ["packages/app/src/template.mjs", 2, 25, IMPORT, ".kiro/hooks"],
    ]),
  },
  {
    fixture: "absolute-path-literal",
    expected: rows([
      ["packages/app/src/paths.ts", 1, 26, ABSOLUTE, "/Users/someone/projects"],
      ["packages/app/src/paths.ts", 2, 30, ABSOLUTE, "~/.config/familiar"],
      ["packages/app/src/paths.ts", 3, 29, ABSOLUTE, "C:\\Users\\someone"],
      ["packages/app/src/paths.ts", 4, 25, ABSOLUTE, "\\\\server\\share\\familiar"],
      ["packages/app/src/paths.ts", 5, 24, ABSOLUTE, "file:///etc/hosts"],
      ["packages/app/src/roots.ts", 1, 30, ABSOLUTE, "/Applications/Elgato Stream Deck.app"],
      ["packages/app/src/roots.ts", 2, 24, ABSOLUTE, "/Library/Application Support/familiar"],
      ["packages/app/src/roots.ts", 3, 23, ABSOLUTE, "/System/Library/Sounds"],
      ["packages/app/src/roots.ts", 4, 20, ABSOLUTE, "/srv/familiar"],
      ["packages/app/src/roots.ts", 5, 20, ABSOLUTE, "/nix/store/familiar"],
      ["packages/app/src/roots.ts", 6, 29, ABSOLUTE, "file://localhost/etc/hosts"],
      ["packages/app/src/roots.ts", 7, 25, ABSOLUTE, "~/.kiro/settings/mcp.json"],
      // eslint-disable-next-line sonarjs/publicly-writable-directories -- expected checker output, never used as a path.
      ["packages/app/src/tmp.cjs", 1, 29, ABSOLUTE, "/tmp/familiar"],
      ["packages/app/src/view.tsx", 1, 34, ABSOLUTE, "/home/someone/.familiar"],
    ]),
  },
  {
    fixture: "manifest-dep-into-tools",
    expected: rows([
      ["packages/app/package.json", 6, 5, MANIFEST, "@kiro-familiar-deck/tools-kiro@workspace:*"],
      ["packages/app/package.json", 9, 5, MANIFEST, "dev-helpers@file:../../tools/kiro"],
      [
        "packages/app/package.json",
        12,
        5,
        MANIFEST,
        "aliased-tools@workspace:@kiro-familiar-deck/tools-kiro@*",
      ],
      ["packages/app/package.json", 15, 5, MANIFEST, "linked-lib@link:../../tools/kiro/lib"],
      ["packages/app/package.json", 16, 5, MANIFEST, "bare-relative@../../tools/kiro"],
    ]),
  },
  {
    // Every string value of a manifest is checked, including command tokens in `scripts`.
    fixture: "manifest-string-values",
    expected: rows([
      ["packages/app/package.json", 5, 11, IMPORT, "../../tools/kiro/lib/boundary.ts"],
      ["packages/app/package.json", 7, 21, IMPORT, "../../TOOLS/kiro/check-boundary.ts"],
      ["packages/app/package.json", 9, 20, IMPORT, "../../.kiro/steering"],
      [
        "packages/app/package.json",
        11,
        13,
        IMPORT,
        "@kiro-familiar-deck/tools-kiro/lib/run-hook.ts",
      ],
      ["packages/app/package.json", 15, 14, IMPORT, "./../../tools/kiro/lib/tasks.ts"],
      ["packages/app/package.json", 19, 16, IMPORT, "node ../../tools/kiro/check-boundary.ts"],
      ["packages/app/package.json", 20, 14, ABSOLUTE, "rm -rf /Library/Caches/familiar"],
      [
        "packages/app/package.json",
        21,
        14,
        REPO_SPECIFIC,
        "echo /Users/someone/kiro-familiar-deck",
      ],
      ["packages/app/package.json", 24, 16, ABSOLUTE, "file:/Users/someone/lib"],
    ]),
  },
  {
    // Only the non-import Installer_Constant in packages/bridge/src/installer.ts is allowed.
    fixture: "installer-constant",
    expected: rows([
      ["packages/bridge/src/installer.js", 1, 26, IMPORT, HOOK_CONSTANT],
      ["packages/bridge/src/installer.ts", 3, 41, IMPORT, HOOK_CONSTANT],
      ["packages/bridge/src/settings.ts", 1, 25, IMPORT, HOOK_CONSTANT],
      ["packages/bridge/src/setup/installer.js", 2, 26, IMPORT, HOOK_CONSTANT],
      ["packages/plugin/src/installer.ts", 1, 26, IMPORT, HOOK_CONSTANT],
    ]),
  },
  {
    // The pinned Repo_Name applies whatever the clone directory is called.
    fixture: "repo-specific-path-literal",
    expected: rows([
      [
        "packages/app/src/clone.js",
        2,
        26,
        REPO_SPECIFIC,
        "/home/someone/kiro-familiar-deck/README.md",
      ],
      ["packages/app/src/notes.ts", 1, 22, REPO_SPECIFIC, "work/kiro-familiar-deck/docs/notes.md"],
      [
        "packages/app/src/windows.mjs",
        1,
        25,
        REPO_SPECIFIC,
        "projects\\kiro-familiar-deck\\packages",
      ],
    ]),
  },
];

function expectViolations(run: CliRun, expected: readonly Violation[]): void {
  expect(run.stderr).toBe("");
  expect(parseReport(run.stdout)).toEqual(expected);
  expect(run.status).toBe(1);
}

function reportedFiles(tree: ViolatingTree): string[] {
  return tree.expected.map((reported) => reported.file);
}

function checkedFileType(file: string): string {
  return path.basename(file) === "package.json" ? "package.json" : path.extname(file);
}

// Created at runtime in a temp copy, so no committed symlink is followed by tsc, ESLint or Prettier.
const RUNTIME_LINKS: readonly (readonly [string, string])[] = [
  ["packages/app/src/devtools", "../../../tools/kiro"],
  ["packages/app/src/linked.ts", "../../../tools/kiro/lib/x.ts"],
  ["packages/app/steering", "../../.kiro/steering"],
  ["packages/app/src/shared", "../../shared/src"],
  ["packages/app/src/dangling.ts", "./missing.ts"],
];

// Output directories are gitignored, so these files are also created at runtime.
const RUNTIME_FILES: readonly (readonly [string, string])[] = [
  [".kiro/steering/product.md", "# Product\n"],
  ["packages/app/src/build/hidden.ts", 'import "../../../../tools/kiro/lib/x.ts";\n'],
  ["packages/app/src/coverage/report.ts", 'export const out = "/Users/someone/coverage";\n'],
  ["packages/app/dist/bundle.js", 'export const out = "/Users/someone/dist";\n'],
  ["packages/app/build/out.js", 'export const out = "/Users/someone/build";\n'],
  ["packages/app/coverage/lcov.js", 'export const out = "/Users/someone/coverage";\n'],
  ["packages/app/src/node_modules/dep/index.js", 'require("../../../../../../tools/kiro");\n'],
];

const RUNTIME_EXPECTED = rows([
  ["packages/app/src/build/hidden.ts", 1, 8, IMPORT, "../../../../tools/kiro/lib/x.ts"],
  ["packages/app/src/coverage/report.ts", 1, 20, ABSOLUTE, "/Users/someone/coverage"],
  ["packages/app/src/devtools", 1, 1, SYMLINK, "../../../tools/kiro"],
  ["packages/app/src/linked.ts", 1, 1, SYMLINK, "../../../tools/kiro/lib/x.ts"],
  ["packages/app/steering", 1, 1, SYMLINK, "../../.kiro/steering"],
]);

/** Copies the symlink fixture to a fresh OS temp directory and adds the runtime links and files. */
function makeRuntimeTree(): string {
  const base = mkdtempSync(path.join(tmpdir(), "kfd-boundary-"));
  cpSync(path.join(FIXTURES, "symlink-into-tools-or-kiro"), base, { recursive: true });
  for (const [file, text] of RUNTIME_FILES) {
    mkdirSync(path.dirname(path.join(base, file)), { recursive: true });
    writeFileSync(path.join(base, file), text);
  }
  for (const [link, target] of RUNTIME_LINKS) {
    symlinkSync(target, path.join(base, link));
  }
  return base;
}

describe("check-boundary CLI on fixture trees", () => {
  it.each(VIOLATING_TREES)("reports every violation in $fixture and exits non-zero", (tree) => {
    expectViolations(runChecker(tree.fixture), tree.expected);
  });

  it("exits 0 with no output for the clean tree", () => {
    const run = runChecker("clean");
    expect(run).toEqual({ status: 0, stdout: "", stderr: "" });
  });

  it("uses the --repo-name override instead of the pinned Repo_Name", () => {
    const run = runChecker("repo-specific-path-literal", ["--repo-name", "docs"]);
    expectViolations(
      run,
      rows([
        [
          "packages/app/src/clone.js",
          2,
          26,
          ABSOLUTE,
          "/home/someone/kiro-familiar-deck/README.md",
        ],
        [
          "packages/app/src/notes.ts",
          1,
          22,
          REPO_SPECIFIC,
          "work/kiro-familiar-deck/docs/notes.md",
        ],
      ]),
    );
  });

  it("exits 2 with one stderr line on a bad option", () => {
    const run = runChecker("clean", ["--repo-nmae", "x"]);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe("");
    expect(run.stderr).toMatch(/^check-boundary: [^\n]+\n$/u);
  });

  it("the violating trees cover every checked file type", () => {
    const reported = VIOLATING_TREES.flatMap((tree) => reportedFiles(tree));
    const types = new Set(reported.map((file) => checkedFileType(file)));
    expect(types).toEqual(new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", "package.json"]));
  });
});

describe("check-boundary CLI on a runtime tree with symlinks and output directories", () => {
  let root = "";

  beforeAll(() => {
    root = makeRuntimeTree();
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("reports symlinks into tools/ or .kiro/ and skips output only directly under a package", () => {
    expectViolations(runChecker(root), RUNTIME_EXPECTED);
  });
});

const RESTRICTED_RULE = "@typescript-eslint/no-restricted-imports";
const LINTED_FILE = "packages/mcp-server/src/handlers/x/y.ts";

/** The repo's `packages/**` boundary rule, isolated from the type-aware rules. */
async function boundaryLintConfig(): Promise<Linter.Config[]> {
  const eslint = new ESLint({ cwd: REPO_ROOT });
  const config = await eslint.calculateConfigForFile(path.join(REPO_ROOT, LINTED_FILE));
  const plugin = config?.plugins["@typescript-eslint"];
  if (config === undefined || plugin === undefined) {
    throw new Error("typescript-eslint plugin missing from the packages/** config");
  }
  expect(config.rules?.["no-restricted-imports"]).toEqual([0]);
  return [
    {
      files: ["**/*.ts"],
      languageOptions: { parser: config.languageOptions["parser"] },
      plugins: { "@typescript-eslint": plugin },
      rules: { [RESTRICTED_RULE]: config.rules?.[RESTRICTED_RULE] ?? "off" },
    },
  ];
}

const LINT_FLAGGED: readonly string[] = [
  'import a from "@kiro-familiar-deck/tools-kiro";',
  'import b from "@Kiro-Familiar-Deck/Tools-Kiro/lib/x.ts";',
  'import c = require("../../../../../../.KIRO/hooks/x.json");',
  'import d from "../../../../../../%2Ekiro/x.json";',
  'import type { E } from "../../../../../../.kiro/types.ts";',
];

// Package-internal `src/tools/` imports stay clean; relative paths leaving the package are the checker's job.
const LINT_CLEAN: readonly string[] = [
  'import list from "../../tools/list.ts";',
  'import tools from "./tools/index.ts";',
  'import sdk from "@modelcontextprotocol/sdk";',
];

describe("ESLint no-restricted-imports layer for packages/**", () => {
  let config: Linter.Config[] = [];
  const linter = new Linter({ configType: "flat", cwd: REPO_ROOT });
  const restricted = (code: string): number => {
    const messages = linter.verify(code, config, { filename: path.join(REPO_ROOT, LINTED_FILE) });
    expect(messages.filter((message) => message.fatal === true)).toEqual([]);
    return messages.filter((message) => message.ruleId === RESTRICTED_RULE).length;
  };

  beforeAll(async () => {
    config = await boundaryLintConfig();
  }, 60_000);

  it.each(LINT_FLAGGED)("flags %s", (code) => {
    expect(restricted(code)).toBe(1);
  });

  it.each(LINT_CLEAN)("does not flag %s", (code) => {
    expect(restricted(code)).toBe(0);
  });
});
