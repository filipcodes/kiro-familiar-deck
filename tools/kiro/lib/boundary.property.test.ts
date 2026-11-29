// Feature: dev-setup, Property 1: Boundary checker detects and never false-flags. **Validates: Requirements 1.11, 1.12**
import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import {
  checkFileMap,
  INSTALLER_CONSTANT,
  INSTALLER_MODULE,
  REPO_NAME,
  SOURCE_EXTENSIONS,
  type CheckFileMapOptions,
  type Violation,
  type ViolationKind,
} from "./boundary.ts";

// Parent of the fake clone; its uppercase segments never occur in generated words.
const CLONE_PARENT = "/Work/Checkouts";

const TOOLS_PACKAGES: readonly { readonly dir: string; readonly name: string }[] = [
  { dir: "kiro", name: "@kiro-familiar-deck/tools-kiro" },
  { dir: "demo-kit", name: "demo-kit-tools" },
];
const TOOLS_PACKAGE_NAMES = TOOLS_PACKAGES.map((p) => p.name);
const TOOLS_DIRECTORIES = TOOLS_PACKAGES.map((p) => p.dir);
const TOOLS_FILES: readonly (readonly [string, string])[] = TOOLS_PACKAGES.map((p) => [
  `tools/${p.dir}/package.json`,
  JSON.stringify({ name: p.name, private: true }),
]);

// Generated words never equal `tools`, a tools directory or package name, or the Repo_Name.
const RESERVED_WORDS: ReadonlySet<string> = new Set([
  "tools",
  ...TOOLS_DIRECTORIES,
  ...TOOLS_PACKAGE_NAMES,
  REPO_NAME,
]);

// Lowercase POSIX roots; the capitalized ones cannot occur because words are lowercase.
const LOWERCASE_POSIX_ROOTS: readonly string[] = [
  "home",
  "root",
  "tmp",
  "var",
  "etc",
  "opt",
  "private",
  "usr",
  "mnt",
  "srv",
  "nix",
];
const ROOT_WORDS: ReadonlySet<string> = new Set(LOWERCASE_POSIX_ROOTS);

const LETTERS = Array.from("abcdefghijklmnopqrstuvwxyz");
const WORD_CHARS = [...LETTERS, ...Array.from("0123456789_-")];

// A segment `[a-z][a-z0-9_-]{0,7}`: no dot, colon, slash, backslash, `%` or `~`, and never reserved.
const word: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom(...LETTERS),
    fc.string({ unit: fc.constantFrom(...WORD_CHARS), maxLength: 7 }),
  )
  .map(([head, rest]) => `${head}${rest}`)
  .filter((w) => !RESERVED_WORDS.has(w));

const words = (minLength: number, maxLength: number): fc.Arbitrary<string[]> =>
  fc.array(word, { minLength, maxLength });

const separator = fc.constantFrom("/", "\\");

interface ProductFile {
  // Root-relative path under `packages/`.
  readonly path: string;
  // Directories between the root and the file (`packages/<pkg>/a.ts` is 2).
  readonly depth: number;
  readonly ext: string;
  // True only for INSTALLER_MODULE, the one place the Installer_Constant is allowed.
  readonly installer: boolean;
}

const extension = fc.constantFrom(...SOURCE_EXTENSIONS);

const INSTALLER_FILE: ProductFile = {
  path: INSTALLER_MODULE,
  depth: 3,
  ext: ".ts",
  installer: true,
};

const productFile: fc.Arbitrary<ProductFile> = fc.oneof(
  fc
    .record({ pkg: word, sub: words(0, 3), name: word, ext: extension })
    .map(({ pkg, sub, name, ext }) => ({
      path: ["packages", pkg, ...sub, `${name}${ext}`].join("/"),
      depth: 2 + sub.length,
      ext,
      installer: false,
    }))
    .filter((file) => file.path !== INSTALLER_MODULE),
  // Look-alikes of the installer module in other packages or with other extensions.
  fc
    .record({ pkg: word, ext: extension })
    .map(({ pkg, ext }) => ({
      path: `packages/${pkg}/src/installer${ext}`,
      depth: 3,
      ext,
      installer: false,
    }))
    .filter((file) => file.path !== INSTALLER_MODULE),
  fc.constant(INSTALLER_FILE),
);

// --- Specifiers that resolve into tools/ or .kiro/ ---

function percentEncoded(char: string): string {
  return `%${(char.codePointAt(0) ?? 0).toString(16)}`;
}

// Each character as written, uppercased or percent-encoded; Node still resolves these on APFS.
function spelledVariant(text: string): fc.Arbitrary<string> {
  const chars = Array.from(text, (char) =>
    fc.constantFrom(char, char.toUpperCase(), percentEncoded(char)),
  );
  return fc.tuple(...chars).map((spelled) => spelled.join(""));
}

const toolsSegment = spelledVariant("tools");
const kiroSegment = spelledVariant(".kiro");

// Climbs exactly to the root, with optional `./`, `<word>/..` detours, tail, trailing separator.
function relativeIntoToolsOrKiro(depth: number): fc.Arbitrary<string> {
  return fc
    .record({
      leadingDot: fc.boolean(),
      detours: fc.array(fc.tuple(fc.integer({ min: 1, max: depth }), word), { maxLength: 2 }),
      target: fc.oneof(toolsSegment, kiroSegment),
      tail: words(0, 3),
      trailingSeparator: fc.boolean(),
      sep: separator,
    })
    .map(({ leadingDot, detours, target, tail, trailingSeparator, sep }) => {
      const climb: string[] = Array.from({ length: depth }, () => "..");
      // Insert from the highest position down so earlier insertions keep their index.
      for (const [at, detour] of detours.toSorted((a, b) => b[0] - a[0])) {
        climb.splice(at, 0, detour, "..");
      }
      const segments = [...(leadingDot ? ["."] : []), ...climb, target, ...tail];
      return `${segments.join(sep)}${trailingSeparator ? sep : ""}`;
    });
}

// A tools package name (the aliased form) or one of its subpaths.
const toolsPackageSpecifier = fc
  .tuple(fc.constantFrom(...TOOLS_PACKAGE_NAMES), words(0, 3))
  .map(([name, tail]) => [name, ...tail].join("/"));

// `tools/<dir>` for a directory that exists under `tools/`, with an optional tail.
const toolsDirectorySpecifier = fc
  .tuple(toolsSegment, fc.constantFrom(...TOOLS_DIRECTORIES), words(0, 3))
  .map(([tools, dir, tail]) => [tools, dir, ...tail].join("/"));

// Any path with a `.kiro` segment, bare, `./`-prefixed or rooted (but not under an absolute root).
const kiroSegmentSpecifier = fc
  .record({
    lead: fc.constantFrom("", "./", "/"),
    before: words(0, 2),
    kiro: kiroSegment,
    after: words(0, 3),
    sep: separator,
  })
  .filter(({ lead, before }) => !(lead === "/" && ROOT_WORDS.has(before[0] ?? "")))
  .map(({ lead, before, kiro, after, sep }) => `${lead}${[...before, kiro, ...after].join(sep)}`);

// The Installer_Constant and near-copies; only the exact string inside the installer module is allowed.
const installerVariant = fc.constantFrom(
  INSTALLER_CONSTANT,
  `./${INSTALLER_CONSTANT}`,
  `/${INSTALLER_CONSTANT}`,
  `${INSTALLER_CONSTANT}/`,
  INSTALLER_CONSTANT.replaceAll("/", "\\"),
  INSTALLER_CONSTANT.toUpperCase(),
  INSTALLER_CONSTANT.replace(".", "%2E"),
  ".kiro/hooks/familiar-deck.jsonc",
  ".kiro/hooks/other.json",
  ".kiro/hooks",
  ".kiro",
);

const intoToolsOrKiro = (file: ProductFile): fc.Arbitrary<string> =>
  fc.oneof(
    relativeIntoToolsOrKiro(file.depth),
    toolsPackageSpecifier,
    toolsDirectorySpecifier,
    kiroSegmentSpecifier,
    installerVariant,
  );

// A user-global `~/.kiro/...` path is an absolute path, not a path into this repo's `.kiro/`.
const homeKiroPath = words(0, 3).map((tail) => ["~", ".kiro", ...tail].join("/"));

// --- Specifiers that resolve elsewhere: `word` segments only, no absolute root, no `file:` URL ---

const optionalExtension = fc.constantFrom("", ".ts", ".js", ".json", ".css", ".svg");

const barePackageSpecifier = fc.oneof(
  fc.tuple(word, words(0, 2)).map(([name, tail]) => [name, ...tail].join("/")),
  fc
    .tuple(word, word, words(0, 2))
    .map(([scope, name, tail]) => [`@${scope}`, name, ...tail].join("/")),
  word.map((name) => `node:${name}`),
);

// Climbs at most `depth - 1` levels, which keeps the target inside `packages/`.
function relativeWithinPackages(depth: number): fc.Arbitrary<string> {
  return fc
    .record({
      ups: fc.integer({ min: 0, max: depth - 1 }),
      path: words(1, 3),
      ext: optionalExtension,
    })
    .map(({ ups, path, ext }) => {
      const climb = ups === 0 ? ["."] : Array.from({ length: ups }, () => "..");
      return `${[...climb, ...path].join("/")}${ext}`;
    });
}

// Bare roots such as `/home` are routes; only a root with a trailing `/` is absolute.
const urlPath = fc.oneof(
  fc.constant("/"),
  word.map((segment) => `/${segment}`),
  fc.constantFrom(...LOWERCASE_POSIX_ROOTS).map((root) => `/${root}`),
  words(2, 3)
    .filter(([first = ""]) => !ROOT_WORDS.has(first))
    .map((segments) => `/${segments.join("/")}`),
);

const url = fc
  .tuple(
    fc.constantFrom("https://example.com/", "streamdeck://plugins/", "data:text/plain,", "mailto:"),
    words(0, 3),
  )
  .map(([prefix, segments]) => `${prefix}${segments.join("/")}`);

const prose = words(0, 4).map((segments) => segments.join(" "));

// Strings next to flagged forms: MCP methods, a package's own ./tools folder, lone letters, user agents.
const nearMiss = fc.constantFrom(
  "tools/list",
  "tools/call",
  "tools",
  "kiro",
  "./tools/kiro",
  "./tools/kiro/lib/boundary.ts",
  "/configure",
  "/api/session",
  "/home",
  "/private",
  "C",
  "C:",
  "a:",
  "~",
  "@kiro-familiar-deck/plugin",
  REPO_NAME,
  `${REPO_NAME}/1.0`,
);

function safeSpecifier(file: ProductFile): fc.Arbitrary<string> {
  const forms = [
    barePackageSpecifier,
    relativeWithinPackages(file.depth),
    urlPath,
    url,
    prose,
    nearMiss,
  ];
  return fc.oneof(...(file.installer ? [...forms, fc.constant(INSTALLER_CONSTANT)] : forms));
}

// --- Embedding specifiers in source text ---

interface Position {
  // `$I` is replaced with the entry index, `#` with the quoted literal.
  readonly template: string;
  readonly tsOnly: boolean;
  // Accepts a template literal as well as a string literal.
  readonly allowsTemplate: boolean;
  // A module specifier, where even the Installer_Constant is a violation.
  readonly importPosition: boolean;
}

const POSITIONS: readonly Position[] = [
  { template: "import x$I from #;", tsOnly: false, allowsTemplate: false, importPosition: true },
  { template: "import #;", tsOnly: false, allowsTemplate: false, importPosition: true },
  {
    template: "import type { T$I } from #;",
    tsOnly: true,
    allowsTemplate: false,
    importPosition: true,
  },
  {
    template: "export { y$I } from #;",
    tsOnly: false,
    allowsTemplate: false,
    importPosition: true,
  },
  {
    template: "export * as ns$I from #;",
    tsOnly: false,
    allowsTemplate: false,
    importPosition: true,
  },
  {
    template: "import z$I = require(#);",
    tsOnly: true,
    allowsTemplate: false,
    importPosition: true,
  },
  {
    template: "type I$I = typeof import(#);",
    tsOnly: true,
    allowsTemplate: false,
    importPosition: true,
  },
  {
    template: "const r$I = require(#);",
    tsOnly: false,
    allowsTemplate: true,
    importPosition: true,
  },
  { template: "void import(#);", tsOnly: false, allowsTemplate: true, importPosition: true },
  { template: "const s$I = #;", tsOnly: false, allowsTemplate: true, importPosition: false },
  { template: "call$I(#);", tsOnly: false, allowsTemplate: true, importPosition: false },
  {
    template: "const o$I = { path: # };",
    tsOnly: false,
    allowsTemplate: true,
    importPosition: false,
  },
  { template: "const a$I = [#];", tsOnly: false, allowsTemplate: true, importPosition: false },
];

const TS_EXTENSIONS: ReadonlySet<string> = new Set([".ts", ".tsx", ".mts", ".cts"]);

interface Entry {
  readonly specifier: string;
  readonly position: Position;
  readonly asTemplate: boolean;
  // The expected violation kind, or `undefined` when the entry must not be reported.
  readonly kind: ViolationKind | undefined;
}

interface EntrySource {
  readonly specifier: fc.Arbitrary<string>;
  readonly kind: ViolationKind | undefined;
}

function entry(file: ProductFile, source: EntrySource): fc.Arbitrary<Entry> {
  const positions = POSITIONS.filter((p) => !p.tsOnly || TS_EXTENSIONS.has(file.ext));
  const raw = fc.record({
    specifier: source.specifier,
    position: fc.constantFrom(...positions),
    template: fc.boolean(),
  });
  // A safe entry never puts the Installer_Constant in a module-specifier position.
  const usable =
    source.kind === undefined
      ? raw.filter((r) => !(r.specifier === INSTALLER_CONSTANT && r.position.importPosition))
      : raw;
  return usable.map(({ specifier, position, template }) => {
    const allowlisted =
      file.installer && specifier === INSTALLER_CONSTANT && !position.importPosition;
    return {
      specifier,
      position,
      asTemplate: template && position.allowsTemplate,
      kind: allowlisted ? undefined : source.kind,
    };
  });
}

function quote(value: string, asTemplate: boolean): string {
  if (!asTemplate) {
    return JSON.stringify(value);
  }
  const escaped = value.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${");
  return `\`${escaped}\``;
}

interface RenderedLine {
  readonly text: string;
  // 1-based column of the literal.
  readonly column: number;
}

function renderLine(e: Entry, index: number): RenderedLine {
  const statement = e.position.template.replaceAll("$I", String(index));
  const at = statement.indexOf("#");
  return {
    text: `${statement.slice(0, at)}${quote(e.specifier, e.asTemplate)}${statement.slice(at + 1)}`,
    column: at + 1,
  };
}

interface Scenario {
  readonly file: ProductFile;
  // Clone directory name; results must not depend on it.
  readonly cloneDir: string;
  readonly entries: readonly Entry[];
}

function optionsFor(cloneDir: string): CheckFileMapOptions {
  const repoRoot = `${CLONE_PARENT}/${cloneDir}`;
  return { root: repoRoot, repoRoot };
}

/** Runs `checkFileMap`, the pure core of `checkBoundary`, over an in-memory tree. */
function check(scenario: Scenario): { violations: Violation[]; expected: Violation[] } {
  const lines = scenario.entries.map((e, index) => renderLine(e, index));
  const files = new Map<string, string>([
    ...TOOLS_FILES,
    [scenario.file.path, `${lines.map((l) => l.text).join("\n")}\n`],
  ]);
  const expected = scenario.entries.flatMap((e, index): Violation[] => {
    const column = lines[index]?.column ?? 0;
    const { specifier, kind } = e;
    return kind === undefined
      ? []
      : [{ file: scenario.file.path, line: index + 1, column, kind, specifier }];
  });
  return { violations: checkFileMap(files, optionsFor(scenario.cloneDir)), expected };
}

// Violating entries mixed with safe filler; at least one entry violates.
const violatingScenario: fc.Arbitrary<Scenario> = fc
  .tuple(productFile, word)
  .chain(([file, cloneDir]) =>
    fc
      .array(
        fc.oneof(
          {
            arbitrary: entry(file, {
              specifier: intoToolsOrKiro(file),
              kind: "import-into-tools-or-kiro",
            }),
            weight: 3,
          },
          {
            arbitrary: entry(file, { specifier: homeKiroPath, kind: "absolute-path-literal" }),
            weight: 1,
          },
          {
            arbitrary: entry(file, { specifier: safeSpecifier(file), kind: undefined }),
            weight: 1,
          },
        ),
        { minLength: 1, maxLength: 6 },
      )
      .filter((entries) => entries.some((e) => e.kind !== undefined))
      .map((entries) => ({ file, cloneDir, entries })),
  );

const safeScenario: fc.Arbitrary<Scenario> = fc
  .tuple(productFile, word)
  .chain(([file, cloneDir]) =>
    fc
      .array(entry(file, { specifier: safeSpecifier(file), kind: undefined }), {
        minLength: 1,
        maxLength: 6,
      })
      .map((entries) => ({ file, cloneDir, entries })),
  );

interface RootCase {
  readonly cloneDir: string;
  readonly tail: readonly string[];
  readonly glued: string;
}

// The repo root counts only as a whole path or a segment-bounded prefix of one.
function rootLiterals({ cloneDir, tail, glued }: RootCase): [string, ViolationKind | undefined][] {
  const repoRoot = `${CLONE_PARENT}/${cloneDir}`;
  return [
    [`${repoRoot}${glued}`, undefined],
    [`https://example.com${repoRoot}`, undefined],
    [repoRoot, "repo-specific-path-literal"],
    [`${repoRoot}/${tail.join("/")}`, "repo-specific-path-literal"],
    [`file://${repoRoot}`, "repo-specific-path-literal"],
  ];
}

describe("Feature: dev-setup, Property 1: Boundary checker detects and never false-flags", () => {
  test.prop([violatingScenario])(
    "reports one violation of the matching kind per specifier into tools/, .kiro/ or ~/.kiro/",
    (scenario) => {
      const { violations, expected } = check(scenario);
      expect(violations).toEqual(expected);
    },
  );

  test.prop([safeScenario])(
    "reports zero violations when every specifier resolves elsewhere, for any clone directory",
    (scenario) => {
      expect(check(scenario).violations).toEqual([]);
    },
  );

  test.prop([fc.record({ cloneDir: word, tail: words(1, 2), glued: word })])(
    "matches the repo root path only at segment boundaries",
    (rootCase) => {
      const cases = rootLiterals(rootCase);
      const text = cases.map(([literal], i) => `const s${String(i)} = ${JSON.stringify(literal)};`);
      const file = "packages/app/src/index.ts";
      const files = new Map([[file, `${text.join("\n")}\n`]]);
      const reported = checkFileMap(files, optionsFor(rootCase.cloneDir)).map((v) => [
        v.line,
        v.kind,
      ]);
      const expected = cases.flatMap(([, kind], i) => (kind === undefined ? [] : [[i + 1, kind]]));
      expect(reported).toEqual(expected);
    },
  );
});
