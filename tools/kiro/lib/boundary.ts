// Boundary_Checker logic per `.kiro/steering/product-boundary.md`; pure over a file map except `checkBoundary`.
import {
  existsSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  statSync,
  type Dirent,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export type ViolationKind =
  | "import-into-tools-or-kiro"
  | "absolute-path-literal"
  | "repo-specific-path-literal"
  | "manifest-dep-into-tools"
  | "symlink-into-tools-or-kiro";

export interface Violation {
  /** Path relative to the checked root, with `/` separators. */
  readonly file: string;
  /** 1-based line (1 for a symlink). */
  readonly line: number;
  /** 1-based column (1 for a symlink). */
  readonly column: number;
  readonly kind: ViolationKind;
  readonly specifier: string;
}

export interface BoundaryOptions {
  /** Absolute repo root used for the repo-specific check. Defaults to this repo's root. */
  readonly repoRoot?: string;
  /** Repo_Name used for the repo-specific check. Defaults to `REPO_NAME`. */
  readonly repoName?: string;
}

/** The only `.kiro/` reference Product_Code may contain, and only inside the installer module. */
export const INSTALLER_CONSTANT = ".kiro/hooks/familiar-deck.json";

/** The one product installer module named in `product-boundary.md`, relative to the root. */
export const INSTALLER_MODULE = "packages/bridge/src/installer.ts";

/** The pinned Repo_Name, so results never depend on the clone directory name. */
export const REPO_NAME = "kiro-familiar-deck";

/** Source extensions the checker parses. Includes the `.mts/.cts/.jsx` variants as well. */
export const SOURCE_EXTENSIONS: readonly string[] = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];

/** Generated output, skipped only directly under `packages/<pkg>/`; `node_modules` is skipped anywhere. */
const PACKAGE_OUTPUT_DIRECTORIES: ReadonlySet<string> = new Set(["dist", "build", "coverage"]);

const DEPENDENCY_FIELDS: ReadonlySet<string> = new Set([
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
]);

const DEFAULT_REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../", import.meta.url)));

/** Case-sensitive POSIX roots; a literal counts only with the trailing `/`, so `"/home"` is a route. */
const POSIX_ROOTS: readonly string[] = [
  "Users",
  "home",
  "root",
  "tmp",
  "var",
  "etc",
  "opt",
  "private",
  "usr",
  "Volumes",
  "mnt",
  "Applications",
  "Library",
  "System",
  "srv",
  "nix",
].map((name) => `/${name}/`);

/** A letter, then one or more letters, digits, `+`, `-` or `.`, then `:` (so `C:` is no scheme). */
const URL_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]+:/u;
const FILE_URL_PREFIX = /^file:(?:\/\/(?:localhost(?=\/))?)?/iu;
const DRIVE_LETTER_ROOT = /^[A-Za-z]:[\\/]/u;
const UNC_ROOT = /^\\\\[^\\/]/u;
const SEPARATOR = /[\\/]/u;
const PERCENT_RUN = /(?:%[0-9A-Fa-f]{2})+/gu;
const PATH_LIKE_SPEC = /^[./~]/u;
const PROTOCOL_SPEC = /^(file|link|workspace|npm):(.*)$/isu;
const ALIAS_NAME = /^(@[^/@]+\/[^@]+|[^@]+)@/u;
/** Splits `package.json` command strings such as `node ../x.ts` or `--config=../x` into tokens. */
const MANIFEST_TOKEN_SEPARATOR = /[\s"'=;&|()]+/u;

interface CheckContext {
  /** Absolute root of the checked tree. */
  readonly root: string;
  /** Lowercase names of the packages under `tools/`. */
  readonly toolsPackageNames: ReadonlySet<string>;
  /** Lowercase directory names directly under `tools/`. */
  readonly toolsDirectories: ReadonlySet<string>;
  readonly repoRoot: string;
  /** Lowercase Repo_Name. */
  readonly repoName: string;
}

/** A literal and the root-relative file it appears in. */
interface LiteralSite {
  readonly file: string;
  readonly value: string;
  /** True for a module specifier (import, export from, `import()`, `require()`, `import =`). */
  readonly importPosition: boolean;
}

/** A decoded filesystem path text and the root-relative file it appears in. */
interface PathSite {
  readonly file: string;
  readonly text: string;
}

/** A root-relative file path and its text. */
interface SourceText {
  readonly file: string;
  readonly text: string;
}

/** One dependency entry of a Product_Code `package.json`. */
interface DependencySpec {
  readonly file: string;
  readonly name: string;
  readonly spec: string;
}

/** A symbolic link found under `packages/`. */
export interface SymlinkEntry {
  /** Root-relative path of the link, with `/` separators. */
  readonly file: string;
  /** The link text as stored. */
  readonly target: string;
  /** Real path relative to the real root with `/` separators, or `undefined` for a broken link. */
  readonly realPath: string | undefined;
}

function toPosix(p: string): string {
  return p.replaceAll("\\", "/");
}

export function isInstallerModule(file: string): boolean {
  return toPosix(file) === INSTALLER_MODULE;
}

/** True only for the exact Installer_Constant inside the installer module. */
export function isInstallerAllowlisted(file: string, specifier: string): boolean {
  return specifier === INSTALLER_CONSTANT && isInstallerModule(file);
}

/** Decodes each run of `%XX` escapes; a run that is not valid UTF-8 stays as written. */
export function percentDecode(value: string): string {
  return value.replaceAll(PERCENT_RUN, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

/** The filesystem part of a literal: itself, the rest of a `file:` URL, or `undefined` for URLs. */
function filesystemPart(value: string): string | undefined {
  const fileUrl = FILE_URL_PREFIX.exec(value);
  if (fileUrl !== null) {
    return value.slice(fileUrl[0].length);
  }
  return URL_SCHEME.test(value) ? undefined : value;
}

function isAbsoluteFilesystemPath(text: string): boolean {
  return (
    POSIX_ROOTS.some((root) => text.startsWith(root)) ||
    text.startsWith("~/") ||
    DRIVE_LETTER_ROOT.test(text) ||
    UNC_ROOT.test(text)
  );
}

export function isAbsolutePathLiteral(value: string): boolean {
  const text = filesystemPart(percentDecode(value));
  return text !== undefined && isAbsoluteFilesystemPath(text);
}

/** Case-insensitive, because Node loads `Tools/` and `.KIRO/` on case-insensitive volumes. */
function isUnder(relative: string, directory: string): boolean {
  const lower = relative.toLowerCase();
  return lower === directory || lower.startsWith(`${directory}/`);
}

function isUnderToolsOrKiro(relative: string): boolean {
  return isUnder(relative, "tools") || isUnder(relative, ".kiro");
}

function isRelativeSpecifier(text: string): boolean {
  return text === "." || text === ".." || /^\.\.?[\\/]/u.test(text);
}

function namesToolsPackage(text: string, ctx: CheckContext): boolean {
  const lower = text.toLowerCase();
  return [...ctx.toolsPackageNames].some((name) => lower === name || lower.startsWith(`${name}/`));
}

function resolvesIntoToolsOrKiro(site: PathSite, ctx: CheckContext): boolean {
  const segments = site.text.toLowerCase().split(SEPARATOR);
  if (segments.includes(".kiro") || namesToolsPackage(site.text, ctx)) {
    return true;
  }
  if (isRelativeSpecifier(site.text)) {
    const directory = path.posix.dirname(toPosix(site.file));
    return isUnderToolsOrKiro(path.posix.join(directory, toPosix(site.text)));
  }
  const [first, second] = segments;
  return first === "tools" && second !== undefined && ctx.toolsDirectories.has(second);
}

function startsWithPath(text: string, prefix: string): boolean {
  return text === prefix || text.startsWith(`${prefix}/`) || text.startsWith(`${prefix}\\`);
}

/** Repo root as a segment-bounded prefix, or the Repo_Name as a segment after the first one. */
function isRepoSpecific(text: string, ctx: CheckContext): boolean {
  if (ctx.repoRoot !== path.parse(ctx.repoRoot).root && startsWithPath(text, ctx.repoRoot)) {
    return true;
  }
  const later = text.split(SEPARATOR).slice(1);
  return ctx.repoName !== "" && later.some((segment) => segment.toLowerCase() === ctx.repoName);
}

function classifyPath(site: PathSite, ctx: CheckContext): ViolationKind | undefined {
  if (isAbsoluteFilesystemPath(site.text)) {
    return isRepoSpecific(site.text, ctx) ? "repo-specific-path-literal" : "absolute-path-literal";
  }
  if (resolvesIntoToolsOrKiro(site, ctx)) {
    return "import-into-tools-or-kiro";
  }
  return isRepoSpecific(site.text, ctx) ? "repo-specific-path-literal" : undefined;
}

function classifyLiteral(site: LiteralSite, ctx: CheckContext): ViolationKind | undefined {
  if (!site.importPosition && isInstallerAllowlisted(site.file, site.value)) {
    return undefined;
  }
  const text = filesystemPart(percentDecode(site.value));
  return text === undefined ? undefined : classifyPath({ file: site.file, text }, ctx);
}

export interface LiteralOccurrence {
  readonly value: string;
  readonly line: number;
  readonly column: number;
  /** True for a module specifier (import, export from, `import()`, `require()`, `import =`). */
  readonly importPosition: boolean;
}

function scriptKindFor(file: string): ts.ScriptKind {
  const ext = path.extname(file);
  if (ext === ".tsx") {
    return ts.ScriptKind.TSX;
  }
  if (ext === ".jsx") {
    return ts.ScriptKind.JSX;
  }
  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

/** `import(...)`, `require(...)` or `require.resolve(...)`. */
function isModuleCall(call: ts.CallExpression): boolean {
  const callee = call.expression;
  if (callee.kind === ts.SyntaxKind.ImportKeyword) {
    return true;
  }
  if (ts.isIdentifier(callee)) {
    return callee.text === "require";
  }
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === "require" &&
    callee.name.text === "resolve"
  );
}

/** A string literal whose parent uses it as a module specifier; import attributes sit deeper. */
function isModuleSpecifier(node: ts.Node): boolean {
  const parent = node.parent;
  const declaration =
    ts.isImportDeclaration(parent) ||
    ts.isExportDeclaration(parent) ||
    ts.isExternalModuleReference(parent);
  if (declaration) {
    return true;
  }
  if (ts.isLiteralTypeNode(parent)) {
    return ts.isImportTypeNode(parent.parent);
  }
  return (
    ts.isCallExpression(parent) && parent.arguments[0]?.pos === node.pos && isModuleCall(parent)
  );
}

/** Every string literal and expression-free template literal, so every import form is covered. */
export function collectLiterals(file: string, text: string): LiteralOccurrence[] {
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(file),
  );
  const found: LiteralOccurrence[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      found.push({
        value: node.text,
        line: position.line + 1,
        column: position.character + 1,
        importPosition: isModuleSpecifier(node),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

function propertyName(property: ts.PropertyAssignment): string {
  return ts.isStringLiteral(property.name) ? property.name.text : "";
}

function dependencyPathIntoTools(target: SourceText, ctx: CheckContext): boolean {
  const relative = path.isAbsolute(target.text)
    ? toPosix(path.relative(ctx.root, target.text))
    : path.posix.join(path.posix.dirname(toPosix(target.file)), toPosix(target.text));
  return isUnder(relative, "tools");
}

/** A `file:`/`link:` path, a path-like `workspace:` spec, or a `workspace:`/`npm:` alias name. */
function protocolSpecIntoTools(dependency: DependencySpec, ctx: CheckContext): boolean {
  const match = PROTOCOL_SPEC.exec(dependency.spec);
  if (match === null) {
    return false;
  }
  const [, protocol = "", rest = ""] = match;
  if (isPathSpec(protocol, rest)) {
    return dependencyPathIntoTools({ file: dependency.file, text: rest }, ctx);
  }
  return ctx.toolsPackageNames.has(aliasName(rest));
}

function isPathSpec(protocol: string, rest: string): boolean {
  const lower = protocol.toLowerCase();
  return lower === "file" || lower === "link" || PATH_LIKE_SPEC.test(rest);
}

/** The lowercase package name of `<name>@<range>`, or of the whole text without a range. */
function aliasName(rest: string): string {
  return (ALIAS_NAME.exec(rest)?.[1] ?? rest).toLowerCase();
}

function dependencyIntoTools(dependency: DependencySpec, ctx: CheckContext): boolean {
  if (ctx.toolsPackageNames.has(dependency.name.toLowerCase())) {
    return true;
  }
  const spec = percentDecode(dependency.spec);
  if (PATH_LIKE_SPEC.test(spec)) {
    return dependencyPathIntoTools({ file: dependency.file, text: spec }, ctx);
  }
  return protocolSpecIntoTools({ ...dependency, spec }, ctx);
}

/** A string value of a manifest with the keys that lead to it. */
interface ManifestString {
  readonly literal: ts.StringLiteral;
  readonly keys: readonly string[];
  /** The property whose value is this string, if any. */
  readonly property: ts.PropertyAssignment | undefined;
}

function propertyStrings(
  property: ts.ObjectLiteralElementLike,
  keys: readonly string[],
): ManifestString[] {
  if (!ts.isPropertyAssignment(property)) {
    return [];
  }
  const childKeys = [...keys, propertyName(property)];
  if (ts.isStringLiteral(property.initializer)) {
    return [{ literal: property.initializer, keys: childKeys, property }];
  }
  return manifestStrings(property.initializer, childKeys);
}

/** Every string value in a JSON tree, so `scripts`, `exports`, `bin`, `files` and the rest are checked. */
function manifestStrings(node: ts.Node, keys: readonly string[]): ManifestString[] {
  if (ts.isStringLiteral(node)) {
    return [{ literal: node, keys, property: undefined }];
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.flatMap((element) => manifestStrings(element, keys));
  }
  if (!ts.isObjectLiteralExpression(node)) {
    return [];
  }
  return node.properties.flatMap((property) => propertyStrings(property, keys));
}

function dependencyName(entry: ManifestString): string | undefined {
  const [field, name, ...rest] = entry.keys;
  const isDependency = field !== undefined && DEPENDENCY_FIELDS.has(field) && rest.length === 0;
  return isDependency ? name : undefined;
}

/** The first kind found for the whole string or one of its command tokens. */
function classifyManifestString(site: SourceText, ctx: CheckContext): ViolationKind | undefined {
  const candidates = [site.text, ...site.text.split(MANIFEST_TOKEN_SEPARATOR)];
  for (const value of candidates) {
    const kind = classifyLiteral({ file: site.file, value, importPosition: false }, ctx);
    if (kind !== undefined) {
      return kind;
    }
  }
  return undefined;
}

interface ManifestCheck {
  readonly file: string;
  readonly json: ts.JsonSourceFile;
  readonly ctx: CheckContext;
}

interface ManifestFinding {
  readonly node: ts.Node;
  readonly kind: ViolationKind;
  readonly specifier: string;
}

function violationAt(check: ManifestCheck, finding: ManifestFinding): Violation {
  const position = check.json.getLineAndCharacterOfPosition(finding.node.getStart(check.json));
  return {
    file: check.file,
    line: position.line + 1,
    column: position.character + 1,
    kind: finding.kind,
    specifier: finding.specifier,
  };
}

function manifestViolations(check: ManifestCheck, entry: ManifestString): Violation[] {
  const spec = entry.literal.text;
  const name = dependencyName(entry);
  if (name !== undefined && dependencyIntoTools({ file: check.file, name, spec }, check.ctx)) {
    const node = entry.property ?? entry.literal;
    return [
      violationAt(check, { node, kind: "manifest-dep-into-tools", specifier: `${name}@${spec}` }),
    ];
  }
  const kind = classifyManifestString({ file: check.file, text: spec }, check.ctx);
  return kind === undefined
    ? []
    : [violationAt(check, { node: entry.literal, kind, specifier: spec })];
}

function checkManifest(source: SourceText, ctx: CheckContext): Violation[] {
  const json = ts.parseJsonText(source.file, source.text);
  const manifest = json.statements[0]?.expression;
  if (manifest === undefined) {
    return [];
  }
  const check: ManifestCheck = { file: source.file, json, ctx };
  return manifestStrings(manifest, []).flatMap((entry) => manifestViolations(check, entry));
}

/** The non-empty `name` of a manifest, or `undefined` (also for malformed JSON). */
function manifestName(text: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !("name" in parsed)) {
    return undefined;
  }
  const { name } = parsed;
  return typeof name === "string" && name !== "" ? name : undefined;
}

function toolsPackageNamesFrom(files: ReadonlyMap<string, string>): Set<string> {
  const names = new Set<string>();
  for (const [file, text] of files) {
    const name = /^tools\/[^/]+\/package\.json$/u.test(file) ? manifestName(text) : undefined;
    if (name !== undefined) {
      names.add(name.toLowerCase());
    }
  }
  return names;
}

function toolsDirectoriesFrom(files: ReadonlyMap<string, string>): Set<string> {
  const directories = new Set<string>();
  for (const file of files.keys()) {
    const match = /^tools\/([^/]+)\//u.exec(file);
    if (match?.[1] !== undefined) {
      directories.add(match[1].toLowerCase());
    }
  }
  return directories;
}

function compareViolations(a: Violation, b: Violation): number {
  if (a.file !== b.file) {
    return a.file < b.file ? -1 : 1;
  }
  return a.line - b.line || a.column - b.column;
}

function checkSourceLiterals(source: SourceText, ctx: CheckContext): Violation[] {
  return collectLiterals(source.file, source.text).flatMap((literal): Violation[] => {
    const { line, column, value: specifier, importPosition } = literal;
    const kind = classifyLiteral({ file: source.file, value: specifier, importPosition }, ctx);
    return kind === undefined ? [] : [{ file: source.file, line, column, kind, specifier }];
  });
}

function checkFile(source: SourceText, ctx: CheckContext): Violation[] {
  if (!source.file.startsWith("packages/")) {
    return [];
  }
  if (path.posix.basename(source.file) === "package.json") {
    return checkManifest(source, ctx);
  }
  if (!SOURCE_EXTENSIONS.includes(path.posix.extname(source.file))) {
    return [];
  }
  return checkSourceLiterals(source, ctx);
}

function checkSymlink(link: SymlinkEntry): Violation[] {
  const real = link.realPath;
  if (real === undefined || !link.file.startsWith("packages/") || !isUnderToolsOrKiro(real)) {
    return [];
  }
  const kind: ViolationKind = "symlink-into-tools-or-kiro";
  return [{ file: link.file, line: 1, column: 1, kind, specifier: link.target }];
}

export interface CheckFileMapOptions extends BoundaryOptions {
  /** Absolute root of the checked tree. */
  readonly root: string;
  /** Symbolic links found under `packages/`, as `readBoundaryTree` returns them. */
  readonly symlinks?: readonly SymlinkEntry[];
}

function contextFor(
  files: ReadonlyMap<string, string>,
  options: CheckFileMapOptions,
): CheckContext {
  return {
    root: path.resolve(options.root),
    toolsPackageNames: toolsPackageNamesFrom(files),
    toolsDirectories: toolsDirectoriesFrom(files),
    repoRoot: path.resolve(options.repoRoot ?? DEFAULT_REPO_ROOT),
    repoName: (options.repoName ?? REPO_NAME).toLowerCase(),
  };
}

/** Pure check of `packages/` files and symlinks; `tools/<dir>/package.json` entries name tools. */
export function checkFileMap(
  files: ReadonlyMap<string, string>,
  options: CheckFileMapOptions,
): Violation[] {
  const ctx = contextFor(files, options);
  const fileViolations = [...files].flatMap(([file, text]) => checkFile({ file, text }, ctx));
  const linkViolations = (options.symlinks ?? []).flatMap((link) => checkSymlink(link));
  return [...fileViolations, ...linkViolations].toSorted(compareViolations);
}

function isDirectory(p: string): boolean {
  return existsSync(p) && statSync(p).isDirectory();
}

/** Root-relative checked files and the symlinks found under `packages/`. */
export interface BoundaryTree {
  readonly files: Map<string, string>;
  readonly symlinks: SymlinkEntry[];
}

interface WalkState extends BoundaryTree {
  readonly root: string;
  readonly realRoot: string;
}

function compareNames(left: { name: string }, right: { name: string }): number {
  if (left.name === right.name) {
    return 0;
  }
  return left.name < right.name ? -1 : 1;
}

function isCheckedFile(entry: Dirent): boolean {
  return (
    entry.isFile() &&
    (entry.name === "package.json" || SOURCE_EXTENSIONS.includes(path.extname(entry.name)))
  );
}

/** `relative` is the parent directory; `packages/<pkg>` has two segments. */
function isSkippedDirectory(relative: string, name: string): boolean {
  if (name === "node_modules") {
    return true;
  }
  return PACKAGE_OUTPUT_DIRECTORIES.has(name) && relative.split("/").length === 2;
}

function realRelative(state: WalkState, absolute: string): string | undefined {
  try {
    return toPosix(path.relative(state.realRoot, realpathSync.native(absolute)));
  } catch {
    return undefined;
  }
}

function readSymlink(state: WalkState, file: string): SymlinkEntry {
  const absolute = path.join(state.root, file);
  return { file, target: readlinkSync(absolute), realPath: realRelative(state, absolute) };
}

/** A directory entry and the root-relative directory that holds it. */
interface EntryAt {
  readonly relative: string;
  readonly entry: Dirent;
}

function visitEntry(state: WalkState, { relative, entry }: EntryAt): void {
  const child = `${relative}/${entry.name}`;
  if (entry.isSymbolicLink()) {
    state.symlinks.push(readSymlink(state, child));
  } else if (entry.isDirectory()) {
    if (!isSkippedDirectory(relative, entry.name)) {
      walkPackages(state, child);
    }
  } else if (isCheckedFile(entry)) {
    state.files.set(child, readFileSync(path.join(state.root, child), "utf8"));
  }
}

function walkPackages(state: WalkState, relative: string): void {
  const entries = readdirSync(path.join(state.root, relative), { withFileTypes: true });
  for (const entry of entries.toSorted(compareNames)) {
    visitEntry(state, { relative, entry });
  }
}

function readToolsManifests(root: string, files: Map<string, string>): void {
  const toolsRoot = path.join(root, "tools");
  if (!isDirectory(toolsRoot)) {
    return;
  }
  for (const entry of readdirSync(toolsRoot, { withFileTypes: true })) {
    const manifest = path.join(toolsRoot, entry.name, "package.json");
    if (entry.isDirectory() && existsSync(manifest)) {
      files.set(`tools/${entry.name}/package.json`, readFileSync(manifest, "utf8"));
    }
  }
}

/** Reads `packages/**` sources, manifests and symlinks plus `tools/<dir>/package.json` under `root`. */
export function readBoundaryTree(root: string): BoundaryTree {
  const state: WalkState = {
    root,
    realRoot: isDirectory(root) ? realpathSync.native(root) : path.resolve(root),
    files: new Map<string, string>(),
    symlinks: [],
  };
  if (isDirectory(path.join(root, "packages"))) {
    walkPackages(state, "packages");
  }
  readToolsManifests(root, state.files);
  return { files: state.files, symlinks: state.symlinks };
}

/** Scans .ts/.tsx/.js/.mjs/.cjs (and .mts/.cts/.jsx) sources, package.json and symlinks under `root/packages`. */
export function checkBoundary(root: string, opts: BoundaryOptions = {}): Violation[] {
  const tree = readBoundaryTree(root);
  return checkFileMap(tree.files, { ...opts, root, symlinks: tree.symlinks });
}

/** One report line: `file:line:col kind specifier`, with the specifier JSON-quoted. */
export function formatViolation(violation: Violation): string {
  return `${violation.file}:${String(violation.line)}:${String(violation.column)} ${violation.kind} ${JSON.stringify(violation.specifier)}`;
}
