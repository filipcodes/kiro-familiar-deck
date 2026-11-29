---
inclusion: always
---

# Product boundary

The shipped extension must work in a user's own workspace without anything from this repo's dev setup.

## Directories

- Product_Code: everything under `packages/*` (plugin, bridge, art-engine, mcp-server, power, crew-app, website).
- Dev_Tooling: everything under `tools/`, `docs/kiro/`, `.github/workflows/` and the repo's `.kiro/` directory.

## Dependency direction

- Dependencies point one way: Dev_Tooling may use Product_Code, never the reverse.
- Dev_Tooling uses Product_Code only through product npm scripts and product tests.
- Product_Code never imports, requires or names a path in the repo's `tools/` or `.kiro/` directories, never contains an absolute filesystem path, and never contains a repo-specific path.
- A product `package.json` never depends on a package under `tools/` (`file:`, `link:`, `workspace:`, an `npm:` alias or a bare relative path such as `../../tools/kiro`).
- No symbolic link under `packages/` points into the repo's `tools/` or `.kiro/` directory.

## Installer_Constant exception

- The string `.kiro/hooks/familiar-deck.json` is the only allowed reference to `.kiro/` in Product_Code.
- The product installer module is `packages/bridge/src/installer.ts`. Only that one file may use the string, as a path relative to the Target_Workspace root (the workspace the user installs into), never relative to this repo.
- The string is allowed there only as a plain literal (for example `const HOOK_FILE = ".kiro/hooks/familiar-deck.json"`). As a module specifier (`import`, `export … from`, `import()`, `require()`, `import x = require()`, `typeof import()`) it is a violation.

## Demo workspace and dogfooding

- The Demo_Workspace (used for demos, payload capture and clean-room tests) is created outside the repo directory. Never create it inside the repo.
- The repo dogfoods the product only through the public installer. Never hand-write `.kiro/hooks/familiar-deck.json` in this repo. Until the public installer exists, the repo contains no such file.

## Boundary checker heuristics

`tools/kiro/check-boundary.ts [root] [--repo-name <name>]` reports violations in Product_Code as `file:line:col kind specifier`. It exits 1 when it finds violations, 0 when it finds none, and 2 on a bad option or root. It uses these rules.

### What it reads

- Every `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.cjs` file and every `package.json` under `packages/`.
- It skips `node_modules/` at any depth. It skips `dist/`, `build/` and `coverage/` only directly under `packages/<pkg>/`; a folder with one of those names deeper inside a package (for example `src/build/`) is checked.
- In source files: static imports, re-exports, `import()`, `require()`, `import x = require()`, `typeof import()`, every string literal and every template literal without expressions.
- In `package.json`: every string value (`main`, `bin`, `files`, `imports`, `exports`, `scripts` and the rest), as a whole and split into tokens at whitespace, quotes, `=`, `;`, `&`, `|` and parentheses, so `"node ../../tools/kiro/x.ts"` is caught. Keys are not checked.
- Symbolic links under `packages/` are not followed. Each one whose real path lies under `<root>/tools/` or `<root>/.kiro/` is reported as `symlink-into-tools-or-kiro` at line 1, column 1, with the link text as the specifier. Broken links are not reported.

### Normalization

- Every literal is percent-decoded before classification (each valid `%XX` run; invalid runs stay as written), so `%74ools` and `%2Ekiro` count as `tools` and `.kiro`.
- The `tools` and `.kiro` segments, tools package names and tools directory names match case-insensitively, because Node loads `Tools/` and `.KIRO/` on case-insensitive volumes such as APFS.

### Path into `tools/` or `.kiro/`

A literal that is not an absolute path (see below) is reported as `import-into-tools-or-kiro` when any of these holds:

- One of its segments is `.kiro`.
- It is the name of a package under `tools/`, or a subpath of one.
- It is relative (`.`, `..`, `./…`, `../…`) and resolves from its file to `<root>/tools` or `<root>/.kiro` or below.
- It is `tools/<dir>/…` where `<dir>` is a directory under `<root>/tools/`.

A relative path that stays inside the package, such as `../../tools/list.ts` resolving to `packages/<pkg>/src/tools/list.ts`, is not flagged.

### Absolute path literal

A literal is an absolute filesystem path when, after the URL-scheme check below, it starts with one of these roots including the trailing separator:

- POSIX roots (case-sensitive): `/Users/`, `/home/`, `/root/`, `/tmp/`, `/var/`, `/etc/`, `/opt/`, `/private/`, `/usr/`, `/Volumes/`, `/mnt/`, `/Applications/`, `/Library/`, `/System/`, `/srv/`, `/nix/`
- Home shorthand: `~/`
- Windows drive letters: a single letter, a colon, then `\` or `/` (for example `C:\` or `d:/`)
- UNC paths: `\\server\share` (two leading backslashes)

A bare root without the trailing separator is not an absolute path: `"/home"`, `"/private"` and `"/tmp"` are routes, and `"~"`, `"C:"` and `"a:"` are not paths. Other strings that start with `/` are not absolute path literals either: `"/configure"`, `"/api/session"` and `"/"` are not flagged.

An absolute path is reported as `absolute-path-literal` (or `repo-specific-path-literal`, see below) even when it contains a `.kiro` segment, so a user-global `~/.kiro/settings/mcp.json` is an absolute path, not a path into this repo's `.kiro/`.

### URL scheme

- A literal that starts with a URL scheme (a letter, then one or more letters, digits, `+`, `-` or `.`, then `:`) is not a filesystem path. Examples: `https://…`, `streamdeck://…`, `mailto:…`, `data:…`.
- The scheme needs at least two characters, so a drive letter such as `C:` is never read as a scheme.
- Exception: a `file:` URL is a filesystem path. The checker strips `file:`, `file://` or `file://localhost` (case-insensitive) and applies the absolute-path rules to the rest.

### Repo-specific path literal

- The Repo_Name is pinned to `kiro-familiar-deck`, so the result never depends on the name of the clone directory. `--repo-name <name>` overrides it.
- A literal is repo-specific when its filesystem part equals the repo's absolute root path or starts with it followed by `/` or `\`. A longer name that only begins with the root (root `/app`, literal `/apple`) does not count.
- A literal is also repo-specific when the Repo_Name is one of its path segments after the first one: `work/kiro-familiar-deck/docs`, `../kiro-familiar-deck/x` and `/home/x/kiro-familiar-deck` count. As the first segment it is a package or product name, so `kiro-familiar-deck/1.0` (a user agent) and `@kiro-familiar-deck/plugin` do not count.

### Manifest dependencies

A dependency in `dependencies`, `devDependencies`, `peerDependencies` or `optionalDependencies` is reported as `manifest-dep-into-tools` when its name is a tools package, or its spec resolves under `<root>/tools/`: `file:` and `link:` paths, path-like `workspace:` specs, bare specs starting with `.`, `/` or `~` (read as `file:`), and `workspace:` or `npm:` aliases naming a tools package. A dependency spec that does not resolve into `tools/` is classified like any other string value.

### ESLint layer

`@typescript-eslint/no-restricted-imports` for `packages/**` gives editor feedback only. It rejects the tools package name (with subpaths) and any `.kiro` or `%2Ekiro` segment, case-insensitively, including type imports and `import x = require()`. It does not judge relative paths into `tools/`, because only the checker knows where a relative path lands.

### Known gaps

The checker does not inspect these, so a clean result is not proof that they are clean. Review them by hand:

- Template literals with expressions (`` `${base}/tools/x` ``) and string concatenation (`"../../" + "tools"`).
- `/// <reference path="…">` directives and JSDoc `import("…")` types inside comments.
- `tsconfig.json` (`paths`, `extends`, `references`) and other JSON files except `package.json`, including the Stream Deck `manifest.json`.
- `.html`, `.css`, `.vue`, `.svelte` and other non-script files.
- Command strings inside source literals (only `package.json` strings are split into tokens).
- Targets of symlinks that point anywhere other than `tools/` or `.kiro/`, and broken symlinks.
