# Implementation Plan: dev-setup

## Overview

This plan builds the Kiro development tooling for the Kiro Familiar Deck repository in TypeScript. Scripts live in `tools/kiro/` and run as `node tools/kiro/<script>.ts` through Node's built-in type stripping. Tests use Vitest with `@fast-check/vitest` and a fixed seed, and always run as `vitest --run`, never in watch mode.

The plan has 12 top-level tasks in a fixed order with fixed dependencies (Requirements 33.1, 33.2). Tasks 6 and 10 contain user actions (Requirement 33.4). Tasks 11 and 12 are deferred until the product installer exists (Requirement 33.5).

Conventions used in this plan:

- Each top-level task states its dependencies and ends with a **Demo** sub-step. The demo also serves as the checkpoint: ensure all tests pass, and ask the user if questions arise (Requirement 33.3).
- **USER ACTION** marks a step the user performs by hand. Kiro cannot write `.kiro/settings/` or `.kiroignore`, so every write to those paths is a user action (Requirements 4.2, 4.3).
- **Verify** steps check a fact against its official source at task time and record the result in `.kiro/steering/tech.md` with the source URL. If a fact cannot be verified, stop and ask the user.
- Nothing in this plan reads, references or copies `.kiroween/spike/` (Requirement 2.1). Hook payload shapes come from the public Kiro documentation.
- Every hook script is a thin wrapper over a pure function in `tools/kiro/lib/`. On Malformed_Stdin it writes one diagnostic line to stderr, exits with the documented safe code, and has no side effects other than the ones its step states (session-context still prints its context; the capture tool still records the bytes) (Requirements 5.3, 5.4).

## Tasks

- [x] 1. Steering split, boundary steering, workspace skeleton and boundary check
  - _Depends on: none_
  - [x] 1.1 Create the Baseline_Commit from the current `decisions.md`
    - Before any other change, commit `.kiro/steering/decisions.md` exactly as it is now, together with the existing `.gitignore`, as the first commit on `main`. Do not stage `.kiro/specs/` or any other file in this commit.
    - Confirm that `git rev-list --max-parents=0 HEAD` returns exactly one commit and that `git show <sha>:.kiro/steering/decisions.md` is byte-identical to the working copy.
    - _Requirements: 8.1_

  - [x] 1.2 Verify installed tool versions and record them in `tech.md`
    - Run `node --version`, `pnpm --version`, `kiro-cli --version`, `streamdeck --version`, `gh --version` and `actionlint --version`.
    - Confirm the Node version satisfies `^22.22.3 || ^24.16 || >=26.3` and supports type stripping without flags. If a tool is missing or too old, stop and ask the user to install or upgrade it.
    - Create `.kiro/steering/tech.md` with front matter `inclusion: always` and a "Verified tool versions" section listing each tool, its version and the check date.
    - _Requirements: 10.8, 10.13_

  - [x] 1.3 Split the engineering rules into `engineering.md`
    - Split the Engineering_Section of `decisions.md` in the Baseline_Commit into three Engineering_Files. Copy each rule bullet word for word, exactly once, in original relative order within each file, and add no other rule bullets.
    - `.kiro/steering/engineering.md` (`inclusion: always`): the TypeScript/ESLint bullet, plus one line pointing to `engineering-web.md` and `engineering-plugin.md` for folder-specific rules.
    - `.kiro/steering/engineering-web.md` (`inclusion: fileMatch`, `fileMatchPattern: "packages/website/**"`): the four web bullets (performance, self-hosted fonts, `<head>` order, minimal SEO and `llms.txt`), plus one line pointing to `engineering.md` for general rules.
    - `.kiro/steering/engineering-plugin.md` (`inclusion: fileMatch`, `fileMatchPattern: "packages/plugin/**"`): one line pointing to `engineering.md` and an empty "## Plugin rules" section saying that Tasks 3 and 7 add verified Stream Deck engineering facts there. Invent no rules.
    - Verify the fileMatch front-matter syntax against `https://kiro.dev/docs/steering/`.
    - Edit `.kiro/steering/decisions.md`: remove the whole "Engineering rules" section, including the sentence pair "These may later move into a separate steering file. Do not create that file unless asked.", and add exactly one pointer line that names `engineering.md` (it may also name the other two Engineering_Files). Keep the rest byte-identical.
    - _Requirements: 8.2, 8.3, 8.4_

  - [x] 1.4 Write the boundary, product, tech and structure steering
    - `.kiro/steering/product-boundary.md` (`inclusion: always`): list the Product_Code and Dev_Tooling directories, state that dependencies point only from Dev_Tooling to Product_Code (through npm scripts and product tests), state the Installer_Constant exception, state that the Demo_Workspace lives outside the Repo, and state that the Repo dogfoods the product only through the public installer.
    - In `product-boundary.md`, also define the two checker heuristics used in 1.6: the list of absolute filesystem roots that count as absolute path literals (for example `/Users/`, `/home/`, `/tmp/`, `/var/`, `/etc/`, `/opt/`, `/private/`, `~/`, drive letters, UNC paths), so URL paths such as `"/configure"` are not flagged; and that literals with a URL scheme are not filesystem paths.
    - `.kiro/steering/product.md` (`inclusion: always`): a short product summary copied as plain text from `decisions.md` facts. Do not link to gitignored paths.
    - Extend `.kiro/steering/tech.md` with a copy of every fact in Requirement 10: TypeScript `~6.0.x`, typescript-eslint pinned exactly, `@tsconfig/strictest`, ESLint 10 `defineConfig` with `strictTypeChecked`, `stylisticTypeChecked`, `projectService: true`, `disableTypeChecked` for JS config files and `eslint-config-prettier` last, `--max-warnings 0`, the `engines.node` range, `.nvmrc`, `erasableSyntaxOnly`, explicit `.ts` import extensions, `node tools/kiro/<script>.ts` without `tsx`, and Vitest `--run` with a fixed fast-check seed.
    - `.kiro/steering/structure.md` (`inclusion: always`): describe the `packages/*`, `tools/kiro/`, `docs/kiro/`, `.github/workflows/` and `.kiro/` layout from the design.
    - _Requirements: 3.1, 3.2, 9.1, 9.2, 9.3, 9.4, 9.5_

  - [x] 1.5 Create the pnpm workspace skeleton and toolchain
    - Root files: `package.json` (`private: true`, `engines.node` `^22.22.3 || ^24.16 || >=26.3`, TypeScript `~6.0.x`, `typescript-eslint` exact version, `@tsconfig/strictest`, ESLint 10, `eslint-config-prettier`; scripts `typecheck`, `lint` with `--max-warnings 0`, `test` running `vitest --run`, `check:boundary`), `pnpm-workspace.yaml` with globs `packages/*` and `tools/*`, `tsconfig.base.json` extending `@tsconfig/strictest`, `tsconfig.json`, `.nvmrc` with the Node version verified in 1.2, and an MIT `LICENSE`.
    - Resolve current exact versions with `pnpm view <pkg> version` at task time; do not guess versions.
    - `eslint.config.js`: ESLint 10 `defineConfig`, typescript-eslint `strictTypeChecked` and `stylisticTypeChecked`, `parserOptions.projectService: true`, `disableTypeChecked` for JS config files, a `no-restricted-imports` rule for `packages/**` that rejects specifiers resolving into `tools/` or `.kiro/`, and `eslint-config-prettier` as the last entry.
    - `tools/kiro/package.json` (dev deps `vitest`, `fast-check`, `@fast-check/vitest`), `tools/kiro/tsconfig.json` with `erasableSyntaxOnly` and `allowImportingTsExtensions`, `tools/kiro/vitest.config.ts` with a setup file, and `tools/kiro/test-setup.ts` calling `fc.configureGlobal` with a fixed seed.
    - Add `node_modules/` and build output to `.gitignore`. Run `pnpm install` to create the lockfile.
    - _Requirements: 1.8, 7.3, 7.4, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 10.12, 11.1, 11.2, 11.3_

  - [x] 1.6 Implement `lib/boundary.ts` and the `check-boundary.ts` CLI
    - Use the TypeScript compiler API (`ts.createSourceFile`) to collect static imports, re-exports, dynamic `import()`, `require()`, string literals and expression-free template literals from every `.ts`, `.tsx`, `.js`, `.mjs` and `.cjs` file under `<root>/packages/`, with line and column.
    - Classify each specifier as `import-into-tools-or-kiro`, `absolute-path-literal` or `repo-specific-path-literal` using the heuristics recorded in `product-boundary.md`. Allowlist `INSTALLER_CONSTANT` only inside the installer module path.
    - Read each `packages/*/package.json` and report `manifest-dep-into-tools` for dependencies that resolve under `tools/` (`file:`, `link:`, or `workspace:` pointing at a package name found under `<root>/tools/*`).
    - CLI: take the root directory from `argv[2]` (default: repo root), print one line `file:line:col kind specifier` per violation and exit 1; print nothing and exit 0 when clean. Wire it to the `check:boundary` script.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9_

  - [x] 1.7 Write boundary fixture trees and example tests
    - Under `tools/kiro/fixtures/boundary/`, create one fixture tree per violation kind (`import-into-tools-or-kiro`, `absolute-path-literal`, `repo-specific-path-literal`, `manifest-dep-into-tools`), one tree where the Installer_Constant appears inside the installer module (clean) and outside it (violation), and one clean tree.
    - Tests spawn `node tools/kiro/check-boundary.ts <fixture>` and assert the reported file, line, column and kind, a non-zero exit for each violating tree, and exit 0 with empty output for the clean tree. Cover every file type listed in 1.6.
    - _Requirements: 1.4, 1.5, 1.6, 1.7, 1.9, 1.10_

  - [x] 1.8 Write property test for the Boundary_Checker
    - **Property 1: Boundary checker detects and never false-flags**
    - Generate specifiers that resolve into `tools/` or `.kiro/` (relative, `..`-laden, aliased forms) and that differ from the Installer_Constant, embed them in generated import, `require`, `import()` and literal positions, and assert one violation of the matching kind each. Generate specifiers that resolve elsewhere with no absolute or repo-specific path and assert zero violations. Call `checkBoundary` over an in-memory or temp fixture tree.
    - **Validates: Requirements 1.11, 1.12**

  - [x] 1.9 Implement shared hook libraries and the hook test harness
    - `lib/stdin.ts`: `readStdin`, `parseEvent` (rejects empty input, invalid UTF-8, invalid or truncated JSON, non-objects and wrong-typed fields; never throws) and `resolveSessionId` (event, then `KIRO_SESSION_ID`, then `unknown`).
    - `lib/run-hook.ts`: one top-level wrapper that reads stdin, calls a handler, maps the result to exit code, stdout and stderr, and converts any thrown error into a one-line stderr diagnostic plus the trigger's safe exit code.
    - `lib/git.ts`: `runGit(args, cwd)` that never throws (spawn with an argument array, no shell), `repoRoot`, current branch or short hash, and a parser for `git status --porcelain=v1 -z --untracked-files=all` returning changed paths.
    - `lib/tasks.ts`: `parseCheckboxes`, `countOpenTasks` and `findActiveSpecTask` (first `[-]` line, specs ordered by directory name).
    - Test helpers: an arbitrary for any stdin byte sequence (random bytes, invalid UTF-8, truncated JSON, wrong-shape JSON, valid events) and `spawnHook(script, stdin, env)` that runs `node tools/kiro/<script>.ts` with `cwd` set to a temporary git repository, so spawned hooks never change real Repo files.
    - _Requirements: 5.3, 5.4, 10.11, 10.12, 13.5, 16.2, 16.3_

  - [x] 1.10 Create the base Hook_Fixture set
    - Under `tools/kiro/fixtures/hooks/`, add one documented-shape event per trigger used in this spec: SessionStart, PreToolUse, PostFileSave, Stop, PostTaskExec, PreCompact, PostCompact and SubagentStop.
    - Take every shape from the Kiro hook documentation and record a `source` field with the URL of the page that defines it. Later tasks add variants next to these files.
    - _Requirements: 2.1, 2.2_

  - [ ]* 1.11 Write unit tests for the shared libraries
    - Cover `parseEvent` failure kinds, `resolveSessionId` precedence, porcelain parsing of renames, deletions and paths with spaces, and `findActiveSpecTask` ordering.
    - _Requirements: 5.3, 13.5, 16.2_

  - [x] 1.12 Write steering and repository consistency tests
    - Engineering_Wording_Test: find the Baseline_Commit with `git rev-list --max-parents=0 HEAD`, read `decisions.md` from it with `git show`, and extract the rule bullets of the Engineering_Section without the sentence pair. Keep an `APPROVED_AMENDMENTS` table in the test (baseline text → approved text) whose only entry maps "- Order the HTML `<head>` correctly." to "- Order the HTML `<head>` correctly in regards to performance and blocking.". After applying the table, check that across `engineering.md`, `engineering-web.md` and `engineering-plugin.md` each bullet appears exactly once, word for word, in original relative order within each file. Bullets under a `## Added rules` heading are additions and are skipped; any other bullet outside the baseline set fails the test. Print the differing lines on failure.
    - Check that `decisions.md` contains no Engineering_Section line, no occurrence of the sentence pair and exactly one pointer line naming `engineering.md`, and that `engineering.md`, `product-boundary.md`, `product.md`, `tech.md` and `structure.md` have `inclusion: always`.
    - Check that `engineering-web.md` has `inclusion: fileMatch` with `fileMatchPattern: "packages/website/**"` and `engineering-plugin.md` has `inclusion: fileMatch` with `fileMatchPattern: "packages/plugin/**"`.
    - Gitignored-link scan: for every `#[[file:...]]` link in a Steering_File, and in every other file from `git ls-files --cached --others --exclude-standard` (including `.kiro/specs/` and `docs/kiro/`), run `git check-ignore` and report each ignored target.
    - Spike-reference scan: over files from `git ls-files --cached --others --exclude-standard` under `tools/`, `docs/kiro/`, `.github/` and `.kiro/` (excluding `.kiro/specs/`), find zero references to the Spike_Directory, with `tools/kiro/drafts/kiroignore` as the only allowed exception.
    - Watch-mode scan: find zero Vitest invocations without `--run` in scripts, workflows and hooks.
    - Check that `tech.md` contains each Requirement 10 fact.
    - Runs after 1.14 to 1.17 so it checks the final steering files.
    - _Requirements: 2.3, 3.1, 3.3, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 9.1, 9.3, 9.4, 11.4_

  - [x] 1.14 Add Prettier, the one-line comment rule and the code-quality ESLint rules
    - Research current best-practice ESLint rules and limits online and resolve every new package version with `pnpm view <pkg> version`. Record source URLs.
    - Prettier: add it to the root `package.json`, a strict `.prettierrc.json`, a `.prettierignore` (fixtures, lockfile, build output, and `.kiro/` so formatting never rewrites steering bullets or task titles) and the scripts `format` and `format:check`. `eslint-config-prettier` stays the last ESLint entry.
    - Comment_Rule: a local ESLint rule under `tools/kiro/eslint-rules/` that reports any block comment spanning more than one line and any two consecutive lines that each hold only a line comment, including inside object literals. Apply it to all linted code except `tools/kiro/fixtures/**`. Write `RuleTester` unit tests with valid and invalid cases (JSDoc block, two-line `//` comment, comment pair inside an object literal, trailing comments on adjacent code lines allowed).
    - Code_Quality_Rules: `max-depth`, `max-nested-callbacks`, `complexity`, cognitive complexity, `max-lines-per-function`, `max-statements`, `no-nested-ternary` and `max-params` set to 2 (3 or more inputs take a named options object), plus established quality plugins (for example sonarjs, unicorn and an import plugin; final choice at task time).
    - Add the Comment_Rule, Prettier and Code_Quality_Rules as bullets under `## Added rules` in `engineering.md` (this also covers its "plus quality plugins" bullet), and record the Prettier config, plugins, versions and limits in `tech.md`.
    - Run `pnpm format`, then fix all existing code in `tools/kiro` until `pnpm lint` (`--max-warnings 0`) and `pnpm format:check` pass.
    - _Requirements: 7.2, 7.4, 9.4, 10.6, 10.14, 10.16, 10.17, 10.18, 10.19, 10.20, 10.21_

  - [x] 1.15 Fix boundary checker review findings
    - Source: `semantic-review/2026-11-29-144325-pr-local.md`, items 2, 3, 4, 5, 10, 11, 12, 13 and 14. Each fix gets a regression fixture under `tools/kiro/fixtures/boundary/` or a property case in the 1.8 test.
    - Symlinks: report each symlink under `packages/` whose real path is under `tools/` or `.kiro/` (kind `symlink-into-tools-or-kiro`).
    - `package.json`: classify every string value (`scripts`, `imports`, `exports`, `main`, `bin`, `files` and the rest), and treat bare relative dependency specs as `file:`.
    - Match `tools` and `.kiro` segments case-insensitively after percent-decoding.
    - Repo-specific rule: pin `REPO_NAME = "kiro-familiar-deck"`, add a `--repo-name` CLI option, remove the `skipIf` in `check-boundary.test.ts`, and match the repo name and root path only as exact path segments or segment-bounded prefixes instead of substrings.
    - ESLint `no-restricted-imports`: fix the regexes (case-insensitive, no false positive for package-internal `src/tools/`, cover `import x = require(...)` through `@typescript-eslint/no-restricted-imports`), leaving relative paths that leave the package to the checker.
    - Skip `build`, `dist` and `coverage` only directly under `packages/<pkg>/`.
    - Narrow the installer allowlist to the one installer module named in the steering, and to non-import literals.
    - Fix the listed false positives (`"/home"` and `"/private"` routes, `"a:"`, `"kiro-familiar-deck/1.0"`, user-global `~/.kiro/...` kind) and add the missing absolute roots (`/Applications/`, `/Library/`, `/System/`, `/srv/`, `/nix/`, `file://localhost/...`). Update the heuristics in `product-boundary.md` to match.
    - List the remaining out-of-scope gaps in `product-boundary.md` (template literals with expressions, string concatenation, `/// <reference path>`, JSDoc `import()` types, `tsconfig.json` `paths`/`extends`, `.html`, `.css`, `.vue` and Stream Deck `manifest.json` files).
    - _Requirements: 1.4, 1.7, 1.8, 1.10, 1.11, 1.12, 1.13, 1.14, 1.15, 1.16, 1.17, 1.18_

  - [x] 1.16 Fix hook library review findings
    - Source: `semantic-review/2026-11-29-144325-pr-local.md`, items 6, 7, 8, 15, 16, 17, 18, 19 and 20.
    - `readStdin`: add a read deadline and a byte cap; on either, return the bytes read so far marked truncated so `parseEvent` reports Malformed_Stdin.
    - `runHook`: add a ref'd handler deadline that writes one diagnostic line and exits with the safe code; add a per-hook `onError` exit code used when the handler throws after a successful parse, so the guard can fail closed (Requirement 12.4); clamp exit codes to each trigger's documented set; treat the first stray error before the handler finishes as final. Document `void runHook(...)` for scripts.
    - `git.ts`: strip only the trailing newline from paths (no `.trim()`), drop `GIT_DIR` and the other `GIT_*` variables from the child environment, and report a clear error when `cwd` does not exist.
    - `parseEvent`: reject objects without the documented common fields; default the expected event name to the hook's trigger.
    - Handle an empty `session_id` exactly as Requirement 16.2 states: an event that has a `session_id` field supplies its value, and only an event without the field falls back to `KIRO_SESSION_ID`.
    - Fix the stdin arbitrary defaults: object-shaped wrong-shape samples, and valid events limited to the hook's trigger.
    - Add unit tests for `stdin`, `run-hook`, `git`, `tasks`, `spawnHook` and the stdin arbitrary, including `parseEvent(sample.bytes).ok === !sample.malformed` and a `spawnHook` smoke test. This makes the content of optional 1.11 required here.
    - _Requirements: 5.3, 5.4, 5.5, 5.7, 5.8, 5.9, 12.4, 13.5, 16.2_

  - [x] 1.17 Fix fixture and tech.md review findings
    - Source: `semantic-review/2026-11-29-144325-pr-local.md`, items 21 and 22.
    - Check `agent_id` in `tools/kiro/fixtures/hooks/subagent-stop.json` against `https://kiro.dev/docs/hooks/types/`; remove it if the docs do not list it.
    - Record in `tech.md` that the PostFileSave saved-path field is undocumented and that 3.2 must capture it in a Demo_Workspace before implementing.
    - Add the fileMatch source URL `https://kiro.dev/docs/steering/` to `tech.md`, and record that the user approved continuing with `kiro-cli`, `streamdeck` and `actionlint` not installed until the task that first uses each.
    - _Requirements: 2.1, 2.2, 10.13_


  - [x] 1.13 Demo: show the skeleton and the boundary check
    - Run `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm test` and show that they pass. Run `pnpm check:boundary` on the Repo (exit 0, no output) and on one violating fixture (violation line, exit 1). Show the `engineering.md` and `decisions.md` diff against the Baseline_Commit.
    - Show the Comment_Rule rejecting a two-line comment: lint a scratch file outside `tools/kiro/fixtures/` that holds two consecutive `//` lines, show the error, then delete the file.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 1.5, 1.6, 7.1, 7.2, 8.3, 10.16, 10.17, 33.3_

- [ ] 2. Guard hook and session-context hook
  - _Depends on: Task 1_
  - [x] 2.1 Verify the write-tool IDs for the PreToolUse matcher
    - From the Kiro hook documentation, confirm that the `write` category selector covers every built-in tool that creates, overwrites, appends to or edits a file, and list the tool IDs it covers.
    - For each of those tools, record the `tool_input` field names that carry the target path and the new content or edit (full write, append, string replace), because 2.3 needs them to compute the resulting `.gitignore` body.
    - Record the IDs, field names and source URLs in `tech.md`. If the category does not cover every Write_Tool_Call, stop and ask the user before falling back to an explicit ID list.
    - _Requirements: 12.1, 12.4_

  - [ ]* 2.2 Add guard and session-start Hook_Fixture variants
    - CUT (2026-11-30, deadline): the guard cases are covered with synthetic events in `lib/guard.test.ts` and `guards.test.ts`. The capture run now serves the hook-bridge spec.
    - Waits for the capture-first run (7.3, 7.5 and the user's capture in a Demo_Workspace); use the captured field names.
    - Add PreToolUse fixtures for each write tool from 2.1: a normal file, `.env`, `.env.local`, `key.pem`, `id.key`, a `.gitignore` write that ignores `.kiro/`, one that ignores `.kiro/hooks/x.json`, a harmless `.gitignore` write, and a `.gitignore` edit whose result cannot be computed. Each fixture records its `source` URL.
    - _Requirements: 2.2, 12.9_

  - [x] 2.3 Implement `lib/gitignore.ts` and `lib/guard.ts`
    - Waits for the capture-first run (7.3, 7.5 and the user's capture in a Demo_Workspace); use the captured field names.
    - `secretBasename(path)`: true for file names matching `.env*`, `*.pem` or `*.key`.
    - `wouldIgnoreKiro(body)`: write the candidate body as the root `.gitignore` of a scratch git repository in the OS temp directory and run `git check-ignore` on `.kiro`, `.kiro/` and representative paths under `.kiro/`.
    - `resolveGitignoreBody(event)`: compute the resulting body for full writes, appends and edits using the current file content and the field names from 2.1; return `{ ok: false }` when it cannot.
    - `decideGuard`: secret name → exit 2; `.gitignore` result ignores `.kiro` → exit 2; `.gitignore` result unknown → exit 2 (fail closed); otherwise exit 0. Each denial includes a reason.
    - _Requirements: 12.2, 12.3, 12.4, 12.5_

  - [x] 2.4 Implement `guards.ts` and `.kiro/hooks/guards.json`
    - Done in 4f5f65a: `guards.ts`, `guards.test.ts` and `.kiro/hooks/guards.json` (matcher `write`, timeout 15).
    - Wrapper over `decideGuard` using `lib/run-hook.ts`: exit 2 with the reason on stderr for denials; exit 0 with empty stdout otherwise; on Malformed_Stdin, one stderr line and exit 0 with empty stdout (fail open).
    - Hook file: PreToolUse, matcher `write` (or the list from 2.1), command action `node tools/kiro/guards.ts`, explicit timeout in seconds, written to the Repo's `.kiro/hooks/`.
    - _Requirements: 5.1, 5.6, 7.5, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

  - [ ]* 2.5 Write property test for guard robustness
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 3: Guard exits only 0 or 2 and fails open on malformed input**
    - Spawn `guards.ts` with the stdin arbitrary from 1.9; assert exit 0 or 2 and no uncaught exception; for Malformed_Stdin assert exit 0, empty stdout and a one-line stderr diagnostic (this also covers Property 2 for `guards.ts`).
    - **Validates: Requirements 5.3, 5.4, 5.5, 12.6, 12.7**

  - [x] 2.6 Write property test for `.kiro` hiding denial
    - Done in 4f5f65a: `lib/guard.property.test.ts` covers generated bodies; `lib/guard.test.ts` covers the edit whose result cannot be computed.
    - **Property 4: Guard denies any write that would hide `.kiro` from git**
    - Generate `.gitignore` bodies and edits that ignore `.kiro` or a path under it (direct, glob, negation-order, directory forms) plus edits whose result cannot be computed; assert exit 2 with a stderr reason.
    - **Validates: Requirements 12.3, 12.4, 12.8**

  - [ ]* 2.7 Write property test for secret-file denial
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 5: Guard denies secret-file writes**
    - Generate paths whose file name matches `.env*`, `*.pem` or `*.key` at any directory depth and for every write tool from 2.1; assert exit 2 with a stderr reason.
    - **Validates: Requirements 12.2**

  - [ ]* 2.8 Write fixture-based example tests for the guard
    - CUT (2026-11-30, deadline): depends on 2.2; see 2.2.
    - Run every fixture from 2.2 through `guards.ts` and assert the expected exit code, empty stdout on allow, and a reason on deny.
    - _Requirements: 12.2, 12.3, 12.4, 12.5, 12.9_

  - [x] 2.9 Implement `lib/session-context.ts`
    - `SUBMISSION_DEADLINE_MS = Date.UTC(2026, 11, 4, 22, 0, 0)`; `hoursLeft` floors the remaining hours and returns `passed` at or after the deadline.
    - `renderSessionContext`: branch name, short hash when detached, or `unknown`; hours left or "deadline passed"; Open_Task count per spec with a `tasks.md`; the reminder that "approve for me" stops PermissionRequest hooks from firing and suppresses deck testing. Cap the output at 20 lines.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_

  - [ ] 2.10 Implement `session-context.ts` and `.kiro/hooks/session-context.json`
    - Wrapper reads branch or short hash through `lib/git.ts` (`unknown` when git fails or the directory is not a repository) and spec state through `lib/tasks.ts`, prints the rendered lines and exits 0. On Malformed_Stdin it still prints the context, writes one stderr line and exits 0.
    - Hook file: SessionStart, command action `node tools/kiro/session-context.ts`, explicit timeout.
    - _Requirements: 5.1, 5.6, 7.5, 13.1, 13.2, 13.5, 13.8_

  - [ ]* 2.11 Write property test for session context rendering
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 6: Session context is bounded and reports the deadline correctly**
    - Generate `now`, branch states (branch, detached, unknown) and any number of specs; assert at most 20 lines, the floored hour count before the deadline, the passed line at or after it, the short hash when detached and `unknown` when git is unavailable.
    - **Validates: Requirements 13.2, 13.3, 13.4, 13.7, 13.8**

  - [ ]* 2.12 Write property test for session-context robustness
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 2: Every hook script terminates safely on any stdin** (for `session-context.ts`)
    - Spawn the script with the stdin arbitrary; assert exit 0, no uncaught exception, and a one-line stderr diagnostic for Malformed_Stdin.
    - **Validates: Requirements 5.3, 5.4, 5.5**

  - [ ]* 2.13 Write unit tests for deadline edges
    - Cover 1 ms before the deadline, exactly the deadline, and a detached HEAD in a temporary repository.
    - _Requirements: 13.2, 13.3, 13.4_

  - [ ]* 2.14 Demo: show the guard and session context in a live session
    - CUT (2026-11-29, token budget): merged into one final demo (9.19).
    - Pipe the `.env`, `.gitignore`-hides-`.kiro` and normal-file fixtures into `guards.ts` and show exit 2, 2 and 0. In a live Kiro session, ask the agent to append `.kiro/` to `.gitignore` and show the denial. Open a new session and show the session-context lines.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 12.2, 12.3, 13.1, 33.3_

- [ ] 3. Quality hooks and component steering
  - _Depends on: Task 1_
  - [x] 3.1 Implement `lib/changed-packages.ts` and `lib/repo-path.ts`
    - `changedPackages(paths)`: map changed paths from `lib/git.ts` to the set of `packages/<name>` directories that contain at least one of them; empty set when none.
    - `resolveSavedPath(eventPath, repoRoot)`: resolve relative and `..` paths and symlinks, and report whether the result is inside the Repo.
    - _Requirements: 14.3, 14.4, 14.7_

  - [ ]* 3.2 Implement `lint-on-save.ts` and `.kiro/hooks/lint-on-save.json`
    - CUT (2026-11-29, token budget): agent and CI already run ESLint and Prettier.
    - Waits for the capture-first run (7.3, 7.5 and the user's capture in a Demo_Workspace); use the captured field names.
    - The Kiro docs do not name the PostFileSave saved-path field (recorded in `tech.md` by 1.17). Before implementing, capture a real PostFileSave event in a Demo_Workspace outside the Repo, record the field name in `tech.md`, and add it to the base fixture from 1.10. If no capture is possible, stop and ask the user.
    - Read the saved path from the PostFileSave event using that field. Outside the Repo: exit 0 without running ESLint. Inside: run `pnpm exec eslint --fix -- <path>` with an argument array (no shell interpolation of the path), then run the Boundary_Checker. Report remaining lint errors or boundary violations on stderr with exit 1; exit 0 silently otherwise.
    - Also run `pnpm exec prettier --write -- <path>` on the saved path, with an argument array, before ESLint.
    - Hook file: PostFileSave, matcher `packages/.*\.tsx?$`, command action, explicit timeout.
    - _Requirements: 5.1, 5.6, 7.5, 14.1, 14.2, 14.3, 14.9_

  - [x] 3.3 Implement `stop-check.ts` and `.kiro/hooks/stop-check.json`
    - For each Changed_Package and no other, run that package's `typecheck` and `test` scripts when they exist. All pass: exit 0 with empty stdout. Any failure: exit 1 with the failure output on stderr, the documented Stop-hook channel to the agent. Zero Changed_Packages: exit 0 without running any check.
    - Hook file: Stop, command action, explicit timeout.
    - _Requirements: 5.1, 5.6, 7.5, 14.4, 14.5, 14.6, 14.7_

  - [x] 3.4 Implement `task-test.ts` and `.kiro/hooks/task-test.json`
    - Run the full test suite (`pnpm test`, which runs `vitest --run` with the fixed fast-check seed). Exit 0 silently on pass; exit 1 with the failure output on stderr on failure.
    - Hook file: PostTaskExec, command action, explicit timeout.
    - _Requirements: 5.1, 5.6, 7.5, 11.3, 14.8_

  - [ ]* 3.5 Write property test for changed-package selection
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 10: Stop-check runs exactly the changed packages**
    - Generate sets of changed paths inside and outside `packages/*`; assert `changedPackages` returns exactly the packages containing a changed path, and an empty set (no checks) when none do.
    - **Validates: Requirements 14.4, 14.7**

  - [ ]* 3.6 Write property test for out-of-repo saves
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 11: Lint hook ignores saves outside the repo**
    - Generate saved paths that resolve outside the Repo (absolute, `..` traversal, symlinked); assert `lint-on-save.ts` exits 0 and ESLint is never invoked (observe through a stub `eslint` binary on `PATH` in the temporary repository).
    - **Validates: Requirements 14.3**

  - [ ]* 3.7 Write property test for quality hook robustness
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 2: Every hook script terminates safely on any stdin** (for `lint-on-save.ts`, `stop-check.ts` and `task-test.ts`)
    - Spawn each script in a temporary repository with stub `pnpm` and `eslint` binaries on `PATH`, so the test does not run the real suite recursively; assert an exit code in {0, 1}, no uncaught exception, and a one-line stderr diagnostic for Malformed_Stdin.
    - **Validates: Requirements 5.3, 5.4, 5.5**

  - [x] 3.8 Write the component steering files
    - Create `plugin.md`, `bridge-safety.md`, `website.md`, `art-engine.md` and `testing.md` under `.kiro/steering/`, each with a fileMatch pattern that matches only its component's files, only component-specific rules, and a pointer to `engineering.md`, `engineering-web.md` and `engineering-plugin.md` for engineering rules.
    - `bridge-safety.md` states the permission safety rules from `decisions.md`: fall back to Kiro's prompt on timeout or unreachable plugin, allow only on an explicit deck action, and show the user what they are approving.
    - Content to copy from `decisions.md`: keys only and native key sizes (plugin, art engine); `vitest --run` and the fixed seed (testing).
    - Component steering must not repeat rules from `engineering.md`, `engineering-web.md` or `engineering-plugin.md`; it points to them instead.
    - `testing.md` (fileMatch on test files under `packages/*` and `tools/kiro/`) also requires every `packages/*` package with tests to use the same Vitest, `@fast-check/vitest` and fixed-seed setup as `tools/kiro`, by reusing `tools/kiro/test-setup.ts` semantics in its own Vitest setup file (Product_Code must not import it, Requirement 1.1).
    - _Requirements: 11.5, 15.1, 15.2, 15.3, 15.4_

  - [ ]* 3.9 Write tests for the component steering files
    - CUT (2026-11-30, deadline): optional dev-tooling test.
    - Assert each fileMatch pattern matches sample paths of its component and no sample path of another component, each file references `engineering.md`, `engineering-web.md` and `engineering-plugin.md` and repeats none of their bullets, `bridge-safety.md` contains the three safety rules, and `testing.md` states the shared Vitest and fixed-seed rule for `packages/*`.
    - _Requirements: 11.5, 15.2, 15.3, 15.4_

  - [ ]* 3.10 Demo: show the quality hooks firing
    - CUT (2026-11-29, token budget): merged into one final demo (9.19).
    - Pipe a PostFileSave fixture for a file inside a boundary fixture package and one for a path outside the Repo into `lint-on-save.ts`, and show the lint and boundary output and the silent exit 0. Run `stop-check.ts` with no changed packages and show exit 0 with no output. Show `task-test.ts` passing.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 14.1, 14.3, 14.7, 14.8, 33.3_

- [ ] 4. Evidence pipeline
  - _Depends on: Task 1_
  - [x] 4.1 Verify Stop-hook ordering, confirmCommand and compaction semantics
    - From the Kiro documentation, confirm the `confirm`/`confirmCommand` contract for Stop hooks (`{"skip": true}` skips; exit 0 with empty stdout shows the static question), the PreCompact and PostCompact exit codes and stdout handling, and whether Kiro runs several Stop hooks in a defined order.
    - Record the findings and source URLs in `tech.md`. If Stop-hook order is undefined, the Note_Gate cannot tell whether the Devlog_Hook already wrote this turn's entry; stop and ask the user how to resolve it before 4.6.
    - _Requirements: 17.1, 17.2, 18.1, 18.2, 18.4_

  - [x] 4.2 Implement `lib/devlog.ts`
    - `buildEntry`: `ts` as ISO 8601 UTC, `session_id` through `resolveSessionId`, `files_changed` from `lib/git.ts`, `spec_progress` per spec from `lib/tasks.ts`.
    - `appendEntry(prior, entry)`: return prior content, a newline when prior lacks a trailing one, then one JSON line and a newline; create the content when the file is absent.
    - `finishedSpecTasks`: per spec, the increase in completed count since the most recent Devlog_Entry for the same session, falling back to the `tasks.md` files in `HEAD` (`git show HEAD:<path>`) when no such entry exists.
    - _Requirements: 16.1, 16.2, 16.3, 16.5, 16.6_

  - [x] 4.3 Implement `devlog.ts` and `.kiro/hooks/devlog.json`
    - Wrapper appends exactly one Devlog_Entry to `docs/kiro/devlog.jsonl` per Stop event and exits 0; on Malformed_Stdin, one stderr line, exit 0, no write.
    - Hook file: Stop, command action, explicit timeout.
    - _Requirements: 5.1, 5.6, 7.5, 16.1, 16.5_

  - [x] 4.4 Write property test for the Devlog append invariant
    - **Property 7: Devlog append preserves prior content and adds one valid entry**
    - Generate prior Devlog contents (empty, absent, with and without a trailing newline) and entries; assert the result equals prior content, plus a newline when needed, plus exactly one line that parses as a Devlog_Entry.
    - **Validates: Requirements 16.4, 16.5, 16.6**

  - [ ]* 4.5 Write property test for session id precedence
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 8: Devlog session id follows event → env → unknown precedence**
    - Generate events with and without `session_id` and environments with and without `KIRO_SESSION_ID`; assert the chosen value.
    - **Validates: Requirements 16.2, 16.3**

  - [ ] 4.6 Implement the Note_Gate
    - Decision (user, 2026-11-29): option A. The note gate keeps its own baseline of [x] tasks in `.kiro/.cache/note-gate-<session>.json` (via `lib/cache-dir.ts`), falls back to HEAD, works in any Stop-hook order; show the prompt by printing the question object, skip with `{"skip":true}`. Finished_Spec_Task in requirements.md must be updated to match.
    - `tools/kiro/note-gate.config.json` with `{ "threshold": 5 }`; `lib/note-gate.ts` `noteGateDecision`: skip only when Finished_Spec_Tasks is zero and Changed_File_Count is at most the threshold.
    - `note-gate.ts` confirmCommand: print `{"skip":true}` for skip; exit 0 with empty stdout for show. Use the Stop-hook ordering resolution from 4.1.
    - `.kiro/hooks/note-gate.json`: Stop, `confirm` question "Log a note for the write-up?", `confirmCommand` running `node tools/kiro/note-gate.ts`, explicit timeout. The description states why the follow-up note step needs an agent prompt, if it uses one.
    - _Requirements: 5.1, 5.2, 5.6, 7.5, 18.1, 18.2, 18.3, 18.4, 18.5_

  - [ ] 4.7 Write threshold example tests for the Note_Gate
    - With the configured threshold N, cover Changed_File_Count N−1, N and N+1, each with zero and with one Finished_Spec_Task.
    - _Requirements: 18.6_

  - [ ]* 4.8 Write property test for the Note_Gate decision
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 9: Note gate skips only when work is below threshold**
    - Generate finished-task counts, changed-file counts and thresholds; assert skip exactly when finished is zero and changed is at most N.
    - **Validates: Requirements 18.2, 18.3, 18.4**

  - [x] 4.9 Implement the Compaction_Hooks
    - Done in 533fc5a; passes all checks. Its review is part of the one pre-submission review (handoff cost rule).
    - `lib/compaction.ts`: build the snapshot `{ spec, task }` from `findActiveSpecTask`, and render the PostCompact output.
    - `compaction.ts`: on PreCompact, write `.kiro/.cache/compaction-active-task.json` and exit 0 (never exit 2). Keep the snapshot out of git through `.git/info/exclude` (idempotent add of `/.kiro/.cache/`), because the Guard_Hook denies `.gitignore` rules under `.kiro`. On PostCompact, print the active task and its spec when one exists, else exit 0 with empty stdout.
    - `.kiro/hooks/compaction.json`: PreCompact and PostCompact entries, command actions, explicit timeouts.
    - _Requirements: 5.1, 5.6, 7.5, 17.1, 17.2, 17.3_

  - [ ]* 4.10 Write property test for the compaction round trip
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 12: Compaction snapshot round-trips the active task**
    - Generate sets of `tasks.md` contents with and without `[-]` lines; run PreCompact then PostCompact in a temporary repository; assert the printed task and spec equal `findActiveSpecTask`, and empty stdout with exit 0 when none exists.
    - **Validates: Requirements 17.1, 17.2, 17.3**

  - [ ]* 4.11 Write property test for evidence hook robustness
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 2: Every hook script terminates safely on any stdin** (for `devlog.ts`, `note-gate.ts` and `compaction.ts`)
    - Spawn each script in a temporary repository with the stdin arbitrary; assert exit 0, no uncaught exception, a one-line stderr diagnostic for Malformed_Stdin, and no Devlog write for Malformed_Stdin.
    - **Validates: Requirements 5.3, 5.4, 5.5**

  - [x] 4.12 Write `.kiro/steering/writeup-note.md`
    - Front matter `inclusion: manual`. Tell the agent how to write a write-up note: which Kiro feature was used, the artifact path, the Devlog entry timestamp, and one or two sentences on what it changed.
    - _Requirements: 18.7_

  - [ ] 4.13 Write `docs/kiro/surfaces.md` and `docs/kiro/judging-rubric.md`
    - Surfaces_Doc: one section per surface (IDE, CLI, Crew, Web, GitHub Actions, MCP servers, powers) with artifact paths and Devlog evidence; fill IDE steering and hooks now and leave the other sections as headed stubs.
    - Rubric_Doc: summarise the Kiroween 2026 judging criteria and write-up questions in your own words, cite the public rules URL, and contain no link to a Gitignored_Path. The local rules copy may be read for content but not linked.
    - _Requirements: 19.1, 19.2, 19.3, 19.4_

  - [ ]* 4.14 Write tests for the evidence documents
    - CUT (2026-11-30, deadline): optional dev-tooling test.
    - Assert the Surfaces_Doc has a section per surface, the Rubric_Doc contains an `https://` rules URL, and neither document links to a path that `git check-ignore` reports as ignored.
    - _Requirements: 19.1, 19.3, 19.4_

  - [ ]* 4.15 Demo: show a Devlog entry and the note gate
    - CUT (2026-11-29, token budget): merged into one final demo (9.19).
    - Finish one agent turn in a live session and show the new line in `docs/kiro/devlog.jsonl`. Change more than N files (or finish a spec task) and show the "Log a note for the write-up?" prompt; with fewer changes show that it is skipped. Pipe PreCompact and PostCompact fixtures through `compaction.ts` and show the re-injected task.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 16.1, 17.2, 18.2, 18.4, 33.3_

- [ ] 5. Custom agents and subagents
  - _Depends on: Task 1_
  - [x] 5.1 Verify the custom agent file format
    - From the Kiro documentation, confirm the file location and format under `.kiro/agents/` (JSON or markdown with front matter), the `resources`, `tools` and `permissions.rules` fields, how an IDE session invokes a custom agent as a subagent, and how `kiro-cli --agent` selects one.
    - Record the findings and source URLs in `tech.md`.
    - _Requirements: 20.1, 20.2, 20.3, 20.5_

  - [x] 5.2 Write the Judge_Result schema
    - `tools/kiro/lib/judge-result.ts`: the Zod 4 `JudgeResultSchema` (single source of truth), its inferred `JudgeResult` type, and `parseJudgeResult(value)`, which never throws and returns a typed ok/error result. The schema requires one numeric score per Kiroween 2026 judging criterion (names taken from the public rules, matching the Rubric_Doc when it exists) and a markdown `report` string, with no transforms or refinements that JSON Schema cannot express.
    - `docs/kiro/judge/schema.json`: generated from the Zod schema with `z.toJSONSchema()` (draft 2020-12) by `node tools/kiro/generate-judge-schema.ts` (`pnpm generate:judge-schema`), Prettier-formatted; a drift test fails when the committed file differs byte for byte from the generated one.
    - Add `zod` as a `tools/kiro` dev dependency and a valid and an invalid sample Judge_Result under `tools/kiro/fixtures/judge/`.
    - _Requirements: 20.8_

  - [x] 5.3 Write the architect and reviewer agents
    - Architect_Agent: read tools and web search tools, zero write tools.
    - Reviewer_Agent: read-only tools, usable as a subagent and from `kiro-cli` in CI; its file defines the Verdict_Line format (for example `VERDICT: approve|request-changes`) and requires exactly one Verdict_Line at the end of each review.
    - Both list `file://.kiro/steering/**/*.md` in `resources` and declare `permissions.rules` granting only their role's tools.
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6_

  - [x] 5.4 Write the judge, web-perf and release agents
    - Done in 533fc5a with `docs/kiro/submission-checklist.md`; passes all checks. Its review is part of the one pre-submission review (handoff cost rule).
    - Judge_Agent: read-only tools; outputs one Judge_Result conforming to `docs/kiro/judge/schema.json`.
    - Web_Perf_Agent: Chrome DevTools MCP tools (configured in Task 6) and read tools.
    - Release_Agent: shell access limited to `streamdeck validate` and `streamdeck pack`, and it maintains `docs/kiro/submission-checklist.md` (create it with the submission requirements and the Dec 4, 2026, 14:00 PT deadline).
    - Each lists `file://.kiro/steering/**/*.md` in `resources` and declares least-privilege `permissions.rules`.
    - _Requirements: 20.1, 20.2, 20.3, 20.7, 20.8, 20.9, 20.10_

  - [ ]* 5.5 Write configuration tests for the custom agents
    - CUT (2026-11-30, deadline): optional dev-tooling test.
    - Assert all five agents exist and list the steering resource, the architect has no write tools, the reviewer and judge have only read-only tools, the web-perf agent has only Chrome DevTools MCP and read tools, and the release agent's shell rules allow only `streamdeck validate` and `streamdeck pack`.
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.7, 20.9, 20.10_

  - [ ]* 5.6 Implement the Subagent_Stop_Hook
    - CUT (2026-11-29, token budget): documented as CLI V3 only; the IDE may never fire it.
    - `lib/verdict.ts`: the Verdict_Line pattern, matching the format in the reviewer agent file (Task 9 reuses it in the Stream_JSON_Parser).
    - `lib/subagent-stop.ts` `decideSendBack`: send back only when `last_assistant_message` has no Verdict_Line and no send-back happened in the current run; the per-run marker is a file under the OS temp directory keyed by `agent_id` (or `session_id` when absent).
    - `subagent-stop.ts`: on send-back, exit 1 with a reason on stderr asking for the Verdict_Line; otherwise exit 0 with empty stdout. On Malformed_Stdin, one stderr line and exit 0.
    - `.kiro/hooks/subagent-stop.json`: SubagentStop (CLI V3), matcher `^reviewer$`, command action, explicit timeout. Add SubagentStop fixture variants (with and without a Verdict_Line) with `source` URLs.
    - _Requirements: 2.2, 5.1, 5.6, 7.5, 21.1, 21.2, 21.3, 21.4_

  - [ ]* 5.7 Write property test for reviewer send-back
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 14: Subagent stop sends the reviewer back at most once**
    - Generate reviewer outputs with and without a Verdict_Line and both send-back states; assert send-back exactly when there is no Verdict_Line and no prior send-back.
    - **Validates: Requirements 21.1, 21.2, 21.3**

  - [ ]* 5.8 Write property test for subagent-stop robustness
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 2: Every hook script terminates safely on any stdin** (for `subagent-stop.ts`)
    - Spawn the script with the stdin arbitrary and a temporary marker directory; assert an exit code in {0, 1}, no uncaught exception, and a one-line stderr diagnostic for Malformed_Stdin.
    - **Validates: Requirements 5.3, 5.4, 5.5**

  - [x]* 5.9 Write schema conformance tests for Judge_Results
    - Done: `lib/judge-result.test.ts` with the samples in `fixtures/judge/`.
    - Parse the sample Judge_Results from 5.2 with `parseJudgeResult` from `tools/kiro/lib/judge-result.ts` (the Zod schema that generates `docs/kiro/judge/schema.json`): the valid sample passes and the invalid one fails with a readable error.
    - _Requirements: 20.8_

  - [ ]* 5.10 Demo: run the reviewer as a subagent
    - CUT (2026-11-29, token budget): merged into one final demo (9.19).
    - In a live session, invoke the reviewer as a subagent on the current diff and show the final Verdict_Line. Pipe the SubagentStop fixture without a Verdict_Line into `subagent-stop.ts` twice and show the send-back, then the stop. Run `kiro-cli --v3 --agent architect` once and show that it cannot write files.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 20.4, 20.5, 20.6, 21.1, 21.2, 33.3_

- [ ] 6. MCP servers, powers and `.kiroignore` (CONTAINS USER ACTIONS)
  - _Depends on: Task 5_
  - This task contains USER ACTIONS: the user pastes `.kiro/settings/mcp.json`, the user pastes `.kiroignore`, and the user installs the AWS Core and Mirelo SFX powers.
  - [ ]* 6.1 Verify MCP package names, endpoints and read-only tools
    - CUT (2026-11-30, deadline): the MCP draft is written and pasted (6.2, 6.5). The read-only tool lists are not recorded in `tech.md`, and `mcp-readonly-tools.json` does not exist.
    - Confirm against each official source: the GitHub remote MCP server endpoint and its token header, the Chrome DevTools MCP npm package, the Context7 package or endpoint, and the AWS Documentation MCP server package and launcher. Confirm the Kiro `mcp.json` syntax for environment-variable references.
    - For each server, list the tools that perform only read operations. Record names, endpoints, read-only tool lists and source URLs in `tech.md`.
    - _Requirements: 22.2, 22.3_

  - [x] 6.2 Write the MCP Draft_File `tools/kiro/drafts/mcp.json`
    - Configure the four servers from 6.1. Reference every credential through an environment variable, with zero literal secrets. List in `autoApprove` only tools from the verified read-only lists.
    - Commit the read-only allowlist as `tools/kiro/drafts/mcp-readonly-tools.json` so tests can check `autoApprove` against it.
    - _Requirements: 4.1, 22.1, 22.3, 22.4_

  - [x] 6.3 Write the `.kiroignore` Draft_File `tools/kiro/drafts/kiroignore`
    - Exclude the Spike_Directory, `.env*`, `*.pem`, `*.key`, `node_modules/`, build and coverage output, and `.kiro/.cache/`. This file is the only allowed Spike_Directory reference in the spike-reference scan from 1.12.
    - _Requirements: 2.3, 4.1, 22.5_

  - [ ]* 6.4 Write tests for the Draft_Files
    - CUT (2026-11-30, deadline): optional dev-tooling test.
    - Assert the MCP draft parses, configures the four servers, has every `autoApprove` entry in `mcp-readonly-tools.json`, and contains no literal secret (token prefixes such as `ghp_`, `github_pat_`, `AKIA`, and long high-entropy strings). Assert the `.kiroignore` draft contains each required pattern.
    - _Requirements: 22.1, 22.3, 22.4, 22.5_

  - [x] 6.5 USER ACTION: user pastes `tools/kiro/drafts/mcp.json` into `.kiro/settings/mcp.json`
    - Done in 6f80279; the committed file is identical to the draft (checked 2026-11-30).
    - The user reviews the draft, sets the referenced environment variables, pastes the file and confirms the four servers connect in the MCP panel. Kiro does not write this file; afterwards it only reads it to confirm it matches the draft.
    - _Requirements: 4.2, 4.3, 22.6_

  - [x] 6.6 USER ACTION: user pastes `tools/kiro/drafts/kiroignore` into `.kiroignore`
    - Done in 51f6b2e; the committed file is identical to the draft (checked 2026-11-30).
    - The user reviews and pastes the file. Kiro does not write this file; afterwards it confirms that it cannot read a file under the Spike_Directory.
    - _Requirements: 4.2, 4.3, 22.6_

  - [ ] 6.7 USER ACTION: user installs the AWS Core power and the Mirelo SFX power
    - The user installs both powers from the Kiro powers panel and confirms they appear as installed.
    - _Requirements: 22.7_

  - [ ] 6.8 Check the Mirelo SFX licence and record it in the Surfaces_Doc
    - Read the Mirelo SFX power's documentation and the provider's terms. Record in `docs/kiro/surfaces.md` (create it if Task 4 has not) whether generated audio may be used commercially, redistributed in an MIT-licensed plugin and listed on the Elgato Marketplace, and any attribution required, with source URLs.
    - Until this record exists, no Mirelo-generated audio enters `packages/`. If the terms are unclear or forbid this use, stop and ask the user.
    - _Requirements: 22.8_

  - [ ] 6.9 Record MCP servers and powers in the Surfaces_Doc
    - In the MCP servers and powers sections of `docs/kiro/surfaces.md`, list each server and power, its artifact path (`tools/kiro/drafts/mcp.json`, `.kiro/settings/mcp.json`, agent files that use it), the value it provided to the project, and the Devlog evidence of its use.
    - _Requirements: 19.1, 22.9_

  - [ ]* 6.10 Demo: show MCP servers and powers in use
    - CUT (2026-11-30, deadline): merged into one final demo (9.19).
    - Run the web-perf agent with a Chrome DevTools MCP read-only tool on a page, answer one library question through Context7, query AWS documentation once, and show that the agent cannot read a Spike_Directory file because of `.kiroignore`.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 20.9, 22.1, 22.5, 33.3_

- [ ] 7. Dev skills
  - _Depends on: Task 1_
  - Each Dev_Skill keeps `SKILL.md` at 100 lines or fewer, puts detail in `references/` and puts deterministic steps in `scripts/`.
  - [x] 7.1 Verify the skill format and the Stream Deck facts
    - From the Kiro documentation, confirm the skill location (`.kiro/skills/<name>/SKILL.md`), the required front matter fields, and how an agent loads `references/` and runs `scripts/`.
    - From Elgato's Stream Deck SDK documentation, confirm the plugin manifest fields that apply to keys, the action definition and key event model (`keyDown`, `keyUp`, `willAppear`, `willDisappear`, `setImage`, `setTitle`, `setState`), the native key image size in pixels for each device that has display keys (including Stream Deck Mobile), and the Elgato CLI commands (`create`, `link`, `restart`, `validate`, `pack`).
    - Record each fact with its source URL in `tech.md`. If a native key size cannot be verified from Elgato's documentation, stop and ask the user.
    - _Requirements: 23.4, 23.5, 23.6_

  - [x] 7.2 Write the `stream-deck-sdk` skill
    - Devices without a documented key size (Stream Deck Mobile, Studio, Virtual Stream Deck, Corsair Galleon 100 SD, original 2017 deck): list as 'not documented; render at 144 px'. Verify Mobile on a real device later.
    - `SKILL.md`: when to use the skill, the keys-only scope rule from `decisions.md`, the rule that art is rendered at each device's native key size and never downscaled from 144 px, and an index of the references and scripts.
    - `references/`: `manifest.md`, `actions.md`, `key-sizes.md` (one row per device with the verified size and source URL from 7.1) and `elgato-cli.md`. Cover keys only: no dials, touch strips, Neo info bars or other screens.
    - `scripts/validate-plugin.sh <plugin-dir>`: runs `streamdeck validate` on the given directory and passes its exit code through.
    - The key-size table is dev reference only. Product_Code keeps its own table, because it must not import from `.kiro/` (Requirement 1.1).
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5_

  - [x] 7.3 Implement the Capture_Tool `tools/kiro/capture-event.ts`
    - `lib/capture.ts`: `isInsideRepo(cwd, repoRoot)` on real paths (resolving `..` and symlinks), and `captureRecord(trigger, bytes, now)` returning `{ trigger, ts, stdin_base64 }` so the exact stdin bytes survive.
    - `capture-event.ts <trigger>`: derive the Repo root from the script's own location (not from the working directory). If the working directory is inside the Repo, print one refusal line to stderr, write nothing and exit 0. Otherwise write the record to a new file (`wx` flag) under `<workspace>/.capture/`, named `<ts>-<trigger>-<random>.json`. Always exit 0 with empty stdout. On Malformed_Stdin, still record the bytes and write one stderr diagnostic line.
    - The trigger name comes from `argv[2]`, which the Capture_Hook sets per entry, so malformed events are still labelled.
    - _Requirements: 2.4, 2.5, 5.3, 5.4, 24.1, 24.2_

  - [x] 7.4 Write property test for capture-tool robustness
    - **Property 2: Every hook script terminates safely on any stdin** (for `capture-event.ts`)
    - Spawn the script with the stdin arbitrary from 1.9 and `cwd` set to a temporary git repository outside the Repo; assert exit 0, empty stdout, no uncaught exception, a one-line stderr diagnostic for Malformed_Stdin, and exactly one new capture file whose decoded bytes equal the input.
    - **Validates: Requirements 5.3, 5.4, 5.5, 24.1, 24.2**

  - [x] 7.5 Write the Capture_Hook and its installer script
    - `.kiro/hooks/capture.json`: `enabled: false`, one command entry per trigger to capture (SessionStart, UserPromptSubmit, PreToolUse, PermissionRequest, PostToolUse, PostFileSave, Stop, PreCompact, PostCompact), each running `node tools/kiro/capture-event.ts <Trigger>` with an explicit timeout. In the Repo the hook stays disabled, and the tool refuses even if it is enabled.
    - `.kiro/skills/hook-contract-testing/scripts/install-capture-hook.sh <workspace>`: refuse with a non-zero exit when the target resolves inside the Repo; otherwise write `<workspace>/.kiro/hooks/capture.json` with the absolute path of the Repo's `capture-event.ts` in each command, still `enabled: false`. The user enables it in the Demo_Workspace.
    - _Requirements: 5.1, 5.6, 7.5, 24.3, 24.4_

  - [ ]* 7.6 Write example tests for the Capture_Tool and Capture_Hook
    - CUT (2026-11-30, deadline): optional; `capture-event.test.ts`, `install-capture-hook.test.ts` and `lib/capture-hook.test.ts` exist.
    - Run `capture-event.ts` from a copy of `tools/kiro/` inside a temporary git repository with `cwd` inside that repository and assert the refusal line, exit 0 and no new file. Assert `capture.json` has `enabled: false` and one entry per listed trigger. Assert `install-capture-hook.sh` refuses an in-repo target and writes a disabled hook to an outside target.
    - _Requirements: 2.5, 24.3, 24.4_

  - [x] 7.7 Write the `hook-contract-testing` skill
    - Done in reduced form in 4f5f65a: `SKILL.md` and `scripts/install-capture-hook.sh`; no `references/` and no `compare-shapes.ts`.
    - `SKILL.md`: how Hook_Fixtures are built from the Kiro documentation with a `source` URL, how to install and enable the Capture_Hook in a Demo_Workspace, how to compare captures with fixtures, and the rule that captures never enter the Repo.
    - `references/`: `fixture-format.md`, `capture.md` (Capture_Tool behavior, record format, in-repo refusal), `robustness-property.md` (how to write a Property 2 test for a new Hook_Script).
    - `scripts/compare-shapes.ts <capture-dir>`: for each capture, find the base fixture for the same trigger and print the key paths that are missing or extra in each; exit 0 when the shapes match, 1 otherwise.
    - _Requirements: 23.1, 23.2, 23.3, 23.7_

  - [x] 7.8 Write the `kiro-writeup` skill
    - Done in reduced form in 4f5f65a: `SKILL.md` only; no `references/` and no `devlog-summary.ts`.
    - `SKILL.md`: how to draft a Writeup_Doc section from the Rubric_Doc questions, the Surfaces_Doc and Devlog entries; the rule to link only tracked `.kiro/` artifacts and Devlog timestamps, never Gitignored_Paths; a pointer to `.kiro/steering/writeup-note.md`.
    - `references/`: `question-map.md` (each write-up question in the Rubric_Doc and the artifact kinds that answer it) and `evidence-rules.md`.
    - `scripts/devlog-summary.ts`: read `docs/kiro/devlog.jsonl` and print per-day entry counts, sessions and spec progress, reusing `lib/devlog.ts` types.
    - _Requirements: 23.1, 23.2, 23.3_

  - [x] 7.9 Write the `judge-run` skill
    - Done in reduced form in 4f5f65a: `SKILL.md` only. Runs, validation and run comparison are manual steps; no `run-panel.sh`, because `judge-models.json` and `run-judge.sh` are cut (9.2, 9.11).
    - `SKILL.md`: how to run the Judge_Panel in clean sessions, where results go, and how to compare two runs.
    - `references/`: `clean-session.md` and `result-schema.md` (pointer to `docs/kiro/judge/schema.json`).
    - `scripts/run-panel.sh`: read model IDs from `tools/kiro/judge-models.json` and call `tools/kiro/run-judge.sh` once per model. Exit non-zero with a clear message when either file does not exist yet; both arrive in Task 9. The skill never hard-codes a model ID.
    - _Requirements: 23.1, 23.2, 23.3, 23.8, 29.4_

  - [ ]* 7.10 Write configuration tests for the Dev_Skills
    - CUT (2026-11-30, deadline): optional dev-tooling test.
    - Assert the four skills exist, each `SKILL.md` has at most 100 lines and a `references/` directory, the `stream-deck-sdk` references cover manifest, actions, key sizes and the Elgato CLI and mention no dial, touch strip or info bar support, and `judge-run` reads `tools/kiro/judge-models.json` and contains no literal model ID.
    - _Requirements: 23.1, 23.2, 23.4, 23.5, 23.8_

  - [ ]* 7.11 Demo: show the skills and a real capture
    - CUT (2026-11-29, token budget): merged into one final demo (9.19).
    - In a live session, ask a plugin manifest question and show the agent loading `stream-deck-sdk` and then only the reference it needs. Create a temporary directory outside the Repo with `mktemp -d`, run `install-capture-hook.sh` on it, enable the hook there, run one prompt in that workspace and show the capture file and the `compare-shapes.ts` output. Run `capture-event.ts` inside the Repo and show the refusal.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 2.5, 23.1, 24.1, 24.4, 33.3_

- [ ] 8. Spec conventions and first product spec
  - _Depends on: Tasks 3 and 7_
  - [x] 8.1 Write `.kiro/steering/specs.md`
    - Done 2026-11-30. Adds the user decision that every spec ends with a `tasks.md`.
    - Front matter `inclusion: fileMatch` with pattern `.kiro/specs/**`.
    - Rules: EARS acceptance criteria; one correctness property per permission-safety rule in `decisions.md`; Requirements-First workflow for the bridge, Design-First for the art engine, Bugfix specs for real bugs; the task-plan conventions used in this file (demo step doubles as checkpoint, USER ACTION marking, verify steps recorded in `tech.md`, `vitest --run`, no Spike_Directory input).
    - _Requirements: 25.1, 25.2, 25.3, 25.4_

  - [x] 8.2 Write the Hook_Bridge_Spec requirements
    - Done 2026-11-30. User decisions: the captured payload facts in `tech.md` count as verified input; the spec also gets a `tasks.md` (Requirement 26.1 amended); withdrawal uses PostToolUse (and the deadline) only. `.config.kiro` was written by the agent with `workflowType` `requirements-first`; that value is unverified (dev-setup uses `fast-task`).
    - Create `.kiro/specs/hook-bridge/` through Kiro's Requirements-First spec workflow, so its `.config.kiro` records that workflow type. Stop after design; create no `tasks.md`.
    - `requirements.md` in EARS form, built only from `decisions.md` and the public Kiro documentation: PermissionRequest command hook with `timeout: 0`; the decision JSON format; the hook does not fire when permission settings already allow the call; the bridge enforces its own deadline and then passes through (exit 0, no output) so Kiro's prompt appears; Kiro Cancel kills the hook and fires PostToolUse with `Exit Code: -1`, and the bridge withdraws the pending request from the deck; `session_id` and `KIRO_SESSION_ID`; one familiar per session; fallback to Kiro's prompt when the plugin is unreachable; allow only on an explicit deck action; the deck shows what the user approves.
    - _Requirements: 26.1, 26.2_

  - [x] 8.3 Write the Hook_Bridge_Spec design
    - Done 2026-11-30 with 11 correctness properties; (a) to (d) are Properties 1, 3, 4 and 5.
    - `design.md` with the bridge architecture (hook script, local transport to the plugin, deadline timer, withdrawal on PostToolUse `-1`) and a Correctness Properties section containing at least: (a) a deck press allows only the request the deck displayed; (b) a timeout or a disconnect yields no allow decision; (c) hook stdout is either valid decision JSON or empty; (d) Malformed_Stdin results in a pass-through to Kiro's own permission prompt.
    - Map each permission-safety rule in `decisions.md` to at least one property, as `specs.md` requires.
    - _Requirements: 25.3, 26.3, 26.4, 26.5, 26.6_

  - [ ]* 8.4 Write tests for the spec conventions and the Hook_Bridge_Spec
    - CUT (2026-11-30, deadline): optional dev-tooling test.
    - Assert `specs.md` declares fileMatch `.kiro/specs/**` and names EARS and the three workflow rules; assert `.kiro/specs/hook-bridge/` contains `requirements.md` and `design.md` and no `tasks.md`, and that `design.md` contains the four properties from 8.3.
    - _Requirements: 25.1, 25.4, 26.1, 26.3, 26.4, 26.5, 26.6_

  - [ ]* 8.5 Demo: show the spec steering and the bridge spec
    - CUT (2026-11-29, token budget): merged into one final demo (9.19).
    - Open `.kiro/specs/hook-bridge/requirements.md` in a session and show `specs.md` in the loaded context. Walk through the four properties in `design.md` and show each permission-safety rule mapped to a property. Show that no `tasks.md` exists.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 25.1, 26.1, 26.3, 26.4, 26.5, 26.6, 33.3_

- [ ] 9. GitHub Actions
  - _Depends on: Tasks 1, 3 and 5_
  - [ ]* 9.1 Verify the headless `kiro-cli` contract, judge models and action SHAs
    - CUT (2026-11-30, deadline): action SHAs are pinned in `ci.yml` and `kiro-judge.yml`. The headless `kiro-cli` contract stays unverified until `kiro-cli` is installed and `KIRO_API_KEY` is set.
    - From the Kiro CLI documentation and `kiro-cli --help`, confirm `--v3`, `--no-interactive`, `--agent`, `--model`, `--output-format stream-json` and `--trust-tools`, the stream-json event shapes, how `KIRO_API_KEY` authenticates, the command that checks the stored login, the login command, and the official CI install method.
    - List the models with `kiro-cli` and pick three model IDs from three different families for the Judge_Model_List.
    - List the read-only tool IDs allowed in `--trust-tools` for the reviewer and judge.
    - Resolve the full commit SHA of each third-party action (`actions/checkout`, `actions/setup-node`, `pnpm/action-setup`, `actions/upload-artifact`, `actions/download-artifact`, the actionlint and Lighthouse actions or pinned CLIs) with `gh api`.
    - Record everything with source URLs in `tech.md`.
    - _Requirements: 27.6, 28.2, 28.3, 29.3_

  - [ ]* 9.2 Write the Judge_Model_List and its validation
    - CUT (2026-11-30, deadline): the `judge-run` skill picks models from at least two families per run; no committed model list.
    - `tools/kiro/judge-models.json`: `{ "models": [ { "id", "family" } x3 ] }` with the IDs from 9.1.
    - `lib/judge-models.ts` `validateJudgeModels`: ok exactly when there are three entries and three distinct families; otherwise a problem string naming the count or the repeated family.
    - Validation test: the committed file passes; a list of two, a list of four and a list with a repeated family each fail with a message naming the problem.
    - _Requirements: 29.1, 29.2, 29.3, 29.5_

  - [ ]* 9.3 Write property test for Judge_Model_List validation
    - CUT (2026-11-29, token budget): dev-tooling PBT; the product hook-bridge spec carries the PBT story.
    - **Property 15: Judge model list validation enforces three distinct families**
    - Generate model lists of any length with any family assignment; assert success exactly for three entries with three distinct families, and a problem message otherwise.
    - **Validates: Requirements 29.1, 29.2, 29.5**

  - [ ]* 9.4 Implement the Stream_JSON_Parser
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - `lib/stream-json.ts` `parseStreamJson`: parse line by line; skip each non-JSON line with one warning; return the final agent message, the Verdict_Line found with `lib/verdict.ts` from 5.6, and the Judge_Result JSON block when present. Never throw.
    - `parse-stream.ts`: read stdin, write the final message, verdict and Judge_Result to an output directory given as `argv[2]`, print warnings to stderr, exit 1 when the job's expected result (verdict or Judge_Result) is missing.
    - _Requirements: 28.6, 28.7_

  - [ ]* 9.5 Record stream-json fixtures and write fixture tests
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - Under `tools/kiro/fixtures/stream-json/`, commit outputs recorded with a local `kiro-cli` run for the reviewer and the judge, plus variants with garbage lines, a missing verdict and a truncated final line. Record in each fixture the `kiro-cli` version and the command that produced it. Remove any path or account detail that identifies the user's machine.
    - Tests parse each fixture and assert the final message, verdict or Judge_Result, and the warning count.
    - _Requirements: 28.6, 28.7, 28.8_

  - [ ]* 9.6 Write property test for the Stream_JSON_Parser
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - **Property 13: Stream-json parser extracts the final message and survives garbage**
    - Generate stream-json documents that interleave valid event lines with arbitrary non-JSON lines and optionally carry a Verdict_Line or Judge_Result; assert the final message and payload are returned, one warning per non-JSON line, and no throw.
    - **Validates: Requirements 28.6, 28.7**

  - [ ]* 9.7 Implement the Judge_Result merge
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - `lib/judge-merge.ts`: validate each Judge_Result against `docs/kiro/judge/schema.json`, group results by scope (repository or package), and compute per-criterion minimum and mean across models; report invalid results by file.
    - `merge-judge-results.ts <dir>`: write `merged.json` and a markdown summary into the directory; exit 1 when a result is invalid or a model from the Judge_Model_List is missing.
    - _Requirements: 20.8, 29.4_

  - [ ]* 9.8 Write unit tests for the Judge_Result merge
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - Cover a full set of three valid results, one invalid result, one missing model, and two scopes.
    - _Requirements: 20.8, 29.4_

  - [ ]* 9.9 Implement the dogfooding absence check
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - `lib/dogfood.ts` and `check-dogfood.ts`: while no installer module exists under `packages/`, exit 1 when `.kiro/hooks/familiar-deck.json` exists and exit 0 otherwise. Task 11 extends this check with the drift comparison.
    - _Requirements: 31.6_

  - [ ]* 9.10 Write tests for the dogfooding absence check
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - In temporary git repositories, cover: no installer and no file (exit 0), no installer and the file present (exit 1 with the path).
    - _Requirements: 31.6_

  - [ ]* 9.11 Implement the Local_Runners
    - CUT (2026-11-30, deadline): `kiro-judge.yml` calls `kiro-cli` directly, and local judge runs follow the `judge-run` skill in clean IDE sessions. No `run-kiro.ts`, `run-review.sh` or `run-judge.sh`.
    - `tools/kiro/kiro-run.config.json`: per job (`review`, `judge`) the agent name, the read-only `--trust-tools` list from 9.1 and the shared flags `--v3 --no-interactive --output-format stream-json`.
    - `tools/kiro/run-kiro.ts <job> [--model <id>] [--out <dir>]`: when `KIRO_API_KEY` is empty, run the login-check command from 9.1 and, if it fails, exit 1 printing the login command to stderr. Build the `kiro-cli` argument array from the config (no shell), spawn it, and pipe its output through `parse-stream.ts`. For `review`, write `git diff <base>...HEAD` to `.kiro/.cache/review.diff` and name that file in the prompt. For `judge`, name `docs/kiro/judging-rubric.md` and the schema in the prompt; if the Rubric_Doc does not exist yet (Task 9 does not depend on Task 4), exit 1 with a message naming 4.13.
    - `run-review.sh` and `run-judge.sh` are thin wrappers over `run-kiro.ts`; `run-judge.sh` runs one model given as an argument, or every model from `judge-models.json` followed by `merge-judge-results.ts`. Local results go to `docs/kiro/judge/runs/<run-id>/`.
    - The workflows in 9.14 and 9.15 call these same scripts, so CI and local runs share agent, models, flags and parser.
    - _Requirements: 6.3, 6.4, 6.5, 6.6, 28.2, 28.3, 29.4_

  - [ ]* 9.12 Write tests for the Local_Runners
    - CUT (2026-11-30, deadline): 9.11 is cut.
    - With a stub `kiro-cli` on `PATH` whose login check fails, assert exit 1 and the login command on stderr. With a stub that replays a 9.5 fixture, assert the parsed result is written. Assert the argument array contains every required flag and only the configured trust-tools.
    - _Requirements: 6.5, 6.6, 28.2, 28.3_

  - [x] 9.13 Write `.github/workflows/ci.yml`
    - Kept (2026-11-29): unchanged by the task 9 reduction.
    - Trigger on push and pull request to `main`. Top-level `permissions: contents: read`. Steps: checkout, pnpm setup, `setup-node` with `node-version-file: .nvmrc`, `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm check:boundary`, `node tools/kiro/check-dogfood.ts`, and actionlint over every file in `.github/workflows/`.
    - Step-level conditions with `hashFiles`: run `streamdeck validate` (Elgato CLI at the version recorded in `tech.md`) when the plugin package exists, and a Lighthouse budget check against `tools/kiro/lighthouse-budget.json` when the website package exists.
    - Reference every third-party action by the full commit SHA from 9.1.
    - _Requirements: 7.1, 7.2, 10.15, 27.1, 27.2, 27.3, 27.4, 27.5, 27.6, 27.7, 31.6_

  - [ ]* 9.14 Write `.github/workflows/kiro-review.yml`
    - CUT (2026-11-29, token budget): task 9 reduced to ci.yml + one kiro-judge.yml + run-judge.sh with keyless skip.
    - Trigger on `pull_request` (never `pull_request_target`). Preflight job with `permissions: {}` sets output `has_key` from whether `secrets.KIRO_API_KEY` is non-empty. Review job (`if: needs.preflight.outputs.has_key == 'true'`, `permissions: contents: read`) installs `kiro-cli` with the method from 9.1, runs `run-review.sh` with `KIRO_API_KEY` in its environment and uploads the result as an artifact. Post job (same condition, `pull-requests: write` only) downloads the artifact and comments the review and Verdict_Line on the pull request.
    - Without the key, both Kiro jobs show as skipped and the run concludes with success.
    - _Requirements: 6.1, 6.2, 27.5, 27.6, 28.1, 28.2, 28.3, 28.5_

  - [x] 9.15 Write `.github/workflows/kiro-judge.yml`
    - Done in 51f6b2e: `workflow_dispatch` with optional `scope` and `model`, keyless preflight skip, one judge job that calls `kiro-cli` directly and uploads its output. No matrix, merge or PR comment.
    - Reduced (2026-11-29): `kiro-judge.yml` runs `tools/kiro/run-judge.sh` directly and skips cleanly when `KIRO_API_KEY` is empty. No Stream_JSON_Parser, no merge step.
    - Trigger on `workflow_dispatch` with an optional pull request number. Preflight job (`contents: read`) checks out, sets `has_key`, and outputs the model IDs from `judge-models.json` as JSON. Matrix job over `fromJSON(needs.preflight.outputs.models)`, conditioned on `has_key`, with `contents: read`, runs `run-judge.sh <model>` and uploads each Judge_Result. Post job downloads all results, runs `merge-judge-results.ts`, writes the summary to `$GITHUB_STEP_SUMMARY`, and comments on the pull request when a number was given; only this job holds `pull-requests: write`.
    - _Requirements: 6.1, 6.2, 27.5, 27.6, 28.1, 28.2, 28.3, 28.4, 28.5, 29.4_

  - [ ]* 9.16 Write configuration tests for the workflows
    - CUT (2026-11-30, deadline): optional; actionlint runs in `ci.yml`.
    - Parse every workflow file and assert: each `uses:` is pinned to a 40-character SHA; each job declares `permissions`; only post jobs hold write scopes; Kiro jobs depend on the preflight `has_key` output; no workflow uses `pull_request_target`; the judge matrix reads `judge-models.json`; `ci.yml` uses `.nvmrc` and `--frozen-lockfile`.
    - _Requirements: 6.1, 27.4, 27.5, 27.6, 28.4, 28.5_

  - [ ] 9.17 Record GitHub Actions and the CLI in the Surfaces_Doc
    - Fill the GitHub Actions and CLI sections of `docs/kiro/surfaces.md` (create it if Task 4 has not) with the workflow paths, the Local_Runners, the `kiro-run.config.json` flags, the `--agent architect` run from 5.10, and the Devlog evidence.
    - _Requirements: 19.1_

  - [ ]* 9.18 Demo: show keyless CI and the local runners
    - CUT (2026-11-29, token budget): merged into one final demo (9.19).
    - Ask the user before creating or pushing to a GitHub remote. Open a pull request without `KIRO_API_KEY` and show `ci.yml` passing and both Kiro workflows concluding with success and skipped Kiro jobs. Run `run-review.sh` locally and show the Verdict_Line; run `run-judge.sh` and show three Judge_Results and the merged summary. Run actionlint locally with no findings.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 6.1, 6.3, 6.4, 27.7, 28.4, 33.3_

  - [ ] 9.19 Combined demo of the dev setup
    - In one session, show the guard denial, the session context, a Devlog entry, the note gate, compaction re-injection, a reviewer verdict, the skills list and the keyless CI skip.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 6.1, 6.3, 33.3_

- [ ] 10. Crew, Web and CLI workflows (CONTAINS USER ACTIONS)
  - _Depends on: Tasks 5, 8 and 9_
  - This task contains USER ACTIONS: the user runs the Crew Task Runner on one spec, the user runs the Crew judge-and-verify workflow, the user runs `monitor_watch` on a pull request, and the user runs one Kiro Web cloud task steered by pull request comments. Kiro prepares the inputs and records each run.
  - [ ]* 10.1 Verify the Crew, Web and `monitor_watch` contracts
    - CUT (2026-11-30, deadline): `docs/kiro/crew.md` holds the Crew recipes; the user runs them as written (10.4 to 10.7).
    - From the Kiro documentation, confirm how the Crew Task Runner selects a spec, the Crew workflow definition format and file location, how a Crew workflow fans out runs with a per-run model and merges them, what `monitor_watch` is and how it attaches to a pull request, and how a Kiro Web cloud task takes instructions from pull request comments.
    - Record the findings and source URLs in `tech.md`. If the Crew workflow file must live under `.kiro/settings/`, write it as a Draft_File in 10.2 and add a USER ACTION paste step. If a surface is not available to the user's account, stop and ask the user.
    - _Requirements: 30.1, 30.2, 30.3, 30.4_

  - [ ]* 10.2 Write the Crew judge-and-verify workflow
    - CUT (2026-11-30, deadline): replaced by recipe (b) in `docs/kiro/crew.md`. 10.5 runs that recipe.
    - At the location from 10.1: read model IDs from `tools/kiro/judge-models.json` at run time (no literal model ID), run the Judge_Agent once per model and per package under `packages/*` (one repository-level run when no package exists), then run one agent that calls `merge-judge-results.ts`, validates every result against the schema, re-reads each cited file to confirm each finding, and writes `merged.json` and `verified.md` under `docs/kiro/judge/runs/<run-id>/`.
    - _Requirements: 29.4, 30.2_

  - [ ]* 10.3 Write a configuration test for the Crew workflow
    - CUT (2026-11-30, deadline): 10.2 is cut.
    - Assert the workflow reads `judge-models.json`, contains no literal model ID from that file, fans out per package, and ends with a single merge-and-verify step.
    - _Requirements: 29.4, 30.2_

  - [ ] 10.4 USER ACTION: user runs the Crew Task Runner on one spec
    - Kiro proposes one spec with open tasks (for example an open optional test task in this spec). The user starts the Crew Task Runner on it and shares the run link or ID. Kiro checks the resulting commits and test results.
    - _Requirements: 30.1_

  - [ ] 10.5 USER ACTION: user runs the Crew judge-and-verify workflow
    - The user starts the workflow from 10.2 in a clean Crew session. Kiro confirms that `merged.json` validates and that `verified.md` lists every finding with its check result.
    - _Requirements: 30.2_

  - [ ] 10.6 USER ACTION: user runs `monitor_watch` on a pull request
    - The user runs `monitor_watch` on an open pull request (for example the pull request from 9.18) and shares the output. Kiro notes what it reported.
    - _Requirements: 30.3_

  - [ ] 10.7 USER ACTION: user runs one Kiro Web cloud task steered by pull request comments
    - Kiro writes a small, self-contained task description (for example one optional test task from this spec). The user starts it as a Kiro Web cloud task on the Repo and steers it with at least one pull request comment. Kiro reviews the resulting pull request with the reviewer agent.
    - _Requirements: 30.4_

  - [ ] 10.8 Record the Crew, Web and CLI runs in the Surfaces_Doc
    - For each run from 10.4 to 10.7, add to the Crew, Web or CLI section of `docs/kiro/surfaces.md` (create it if Task 4 has not) the date, the run link or ID, the artifacts it produced, what it changed, and the Devlog evidence.
    - _Requirements: 19.1, 30.5_

  - [ ]* 10.9 Demo: show each surface run
    - CUT (2026-11-30, deadline): merged into one final demo (9.19).
    - Show the Crew, Web and CLI sections of the Surfaces_Doc, the merged and verified judge result from 10.5, and the pull request with the Web task's commits and the steering comments.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 30.1, 30.2, 30.3, 30.4, 30.5, 33.3_

- [ ] 11. Demo workspace, clean-room test and dogfooding switch (DEFERRED)
  - _Depends on: the product installer (outside this spec). Reuses the capture installer from Task 7 and `ci.yml` and `check-dogfood.ts` from Task 9._
  - DEFERRED: do not start this task until the public product installer exists.
  - [ ] 11.1 Implement `tools/kiro/make-demo-workspace.sh <target>`
    - Resolve the target to an absolute real path (resolving `..` and symlinks of the deepest existing parent) before creating anything. If it is inside the Repo directory, exit non-zero with a message and create nothing. Otherwise create the directory, run `git init`, and add a minimal README. With `--capture`, also run `install-capture-hook.sh` from Task 7 on it.
    - _Requirements: 31.1, 31.2_

  - [ ] 11.2 Write property test for demo workspace creation
    - **Property 16: Demo workspace creation refuses in-repo targets**
    - Copy the script into a temporary git repository that stands in for the Repo. Generate targets inside it (relative, `..`-laden, trailing slash, through a symlink that points inside) and outside it; assert a non-zero exit and an unchanged file tree for inside targets, and a created Demo_Workspace for outside targets.
    - **Validates: Requirements 31.1, 31.2**

  - [ ] 11.3 Write the clean-room end-to-end test
    - Create a new temporary Target_Workspace with `make-demo-workspace.sh`, run the public installer into it through the product's npm script (Requirement 1.3), and verify the installed files: `.kiro/hooks/familiar-deck.json` exists, parses as a v2 hook file and has the expected trigger and timeout; no installed file contains the Repo's absolute path or directory name; the Repo's `git status` is unchanged.
    - Expose it as a separate `test:clean-room` script, still run with `vitest --run`.
    - _Requirements: 1.3, 31.3_

  - [ ] 11.4 Extend the dogfooding check with the drift comparison
    - Once the installer module exists, `check-dogfood.ts` runs the installer through its npm script into a temporary directory and compares the result with the committed `.kiro/hooks/familiar-deck.json` byte for byte. Exit 1 on any difference, printing the first differing byte offset. Exit 1 with a pointer to 11.7 when the installer exists and the committed file does not.
    - _Requirements: 1.3, 31.5_

  - [ ] 11.5 Write the drift-check tests
    - In temporary git repositories with a stub installer, assert exit 0 for an identical file and exit 1 for a flipped byte, an added trailing newline, a removed final byte, and a missing file.
    - This test is not optional because it is the only check of Requirement 31.5.
    - _Requirements: 31.5_

  - [ ] 11.6 Wire the clean-room test into `ci.yml`
    - Add a step that runs `test:clean-room` when the installer package exists. The `check-dogfood.ts` step from 9.13 now covers the drift comparison.
    - _Requirements: 31.3, 31.5_

  - [ ] 11.7 Run the dogfooding switch
    - Ask the user before running: installing the product hook into the Repo activates it in every Kiro session in the Repo, including this one.
    - Run the public installer in the Repo, confirm `check-dogfood.ts` exits 0, and commit `.kiro/hooks/familiar-deck.json`.
    - _Requirements: 31.4, 31.5_

  - [ ] 11.8 Demo: show the clean-room install and the drift gate
    - Create a Demo_Workspace in the OS temp directory, run the installer there and show the installed files and the passing clean-room test. Show `make-demo-workspace.sh` refusing an in-repo target. Flip one byte in the committed `familiar-deck.json` locally, show `check-dogfood.ts` failing, and restore the file.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 31.2, 31.3, 31.5, 33.3_

- [ ] 12. Final gate and write-up (DEFERRED)
  - _Depends on: Tasks 1 to 11_
  - DEFERRED: do not start this task until the product exists. It contains USER ACTIONS in 12.4 and 12.9. It must finish before the Submission_Deadline (2026-12-04 14:00 PT).
  - [ ]* 12.1 Implement the panel comparison
    - CUT (2026-11-30, deadline): the `judge-run` skill compares runs by hand. 12.11 uses that comparison.
    - `lib/judge-compare.ts` and `compare-judge-runs.ts <previous-run> <new-run>`: compare the merged per-criterion scores of two runs and exit 1 naming every criterion whose score in the new run is lower; exit 0 otherwise.
    - _Requirements: 32.7_

  - [ ]* 12.2 Write unit tests for the panel comparison
    - CUT (2026-11-30, deadline): 12.1 is cut.
    - Cover equal scores, one lower criterion, one higher criterion, and a criterion missing from the new run (treated as lower).
    - _Requirements: 32.7_

  - [ ] 12.3 Run the Judge_Panel locally
    - Run `run-judge.sh` for every model in the Judge_Model_List, each in a new `kiro-cli` session with no resumed conversation, and store the results under `docs/kiro/judge/runs/<run-id>/`. Run the release agent once to update `docs/kiro/submission-checklist.md` against the submission requirements.
    - _Requirements: 32.1_

  - [ ] 12.4 USER ACTION: user runs the Crew panel and approves the CI panel
    - The user runs the Crew judge-and-verify workflow in a clean Crew session. When `KIRO_API_KEY` is set, the user approves Kiro triggering `kiro-judge.yml` with `gh workflow run`. Kiro stores both results next to the local run.
    - _Requirements: 32.1_

  - [ ] 12.5 Turn panel findings into Bugfix specs or tasks
    - For each finding from 12.3 and 12.4: create a Bugfix spec under `.kiro/specs/` for a real bug, or add a task to the relevant spec's `tasks.md` for a gap. Record each finding with its spec or task in `docs/kiro/judge/findings.md`. The fixes run in those specs, outside this plan.
    - _Requirements: 32.2_

  - [ ] 12.6 Write `docs/kiro/writeup.md`
    - Use the `kiro-writeup` skill. Write one section per write-up question in the Rubric_Doc; link each answer to the tracked `.kiro/` artifacts and the Devlog entries (by `ts`) that support it. Link no Gitignored_Path.
    - _Requirements: 32.3, 32.4_

  - [ ]* 12.7 Write tests for the Writeup_Doc
    - Assert one section per Rubric_Doc question, every linked path is tracked (`git ls-files`), every cited Devlog `ts` exists in the Devlog, and no link targets a path that `git check-ignore` reports as ignored.
    - _Requirements: 3.1, 32.3, 32.4_

  - [ ] 12.8 Write the blog outline and the social-post notes
    - `docs/kiro/blog-outline.md`: section headings and the evidence each section uses. `docs/kiro/social-notes.md`: raw facts, numbers and links for the post. Do not write the post itself.
    - _Requirements: 32.5_

  - [ ] 12.9 USER ACTION: user writes and publishes the social post
    - The user writes the post from `docs/kiro/social-notes.md` and shares the link. Kiro adds the link to the Writeup_Doc.
    - _Requirements: 32.6_

  - [ ] 12.10 Complete the Surfaces_Doc
    - Fill every remaining stub in `docs/kiro/surfaces.md` so each surface has artifact paths and Devlog evidence, and link the final panel results.
    - _Requirements: 19.1_

  - [ ] 12.11 Re-run the Judge_Panel after the fixes
    - After the specs and tasks from 12.5 are done, repeat 12.3 and 12.4 in clean sessions with the same models. Run `compare-judge-runs.ts` against the previous run. If any criterion is lower, stop, report the criteria to the user, fix, and repeat.
    - _Requirements: 32.1, 32.7_

  - [ ] 12.12 Demo: show the final gate result
    - Show the before and after panel scores with the `compare-judge-runs.ts` output, `findings.md` with each finding's spec or task, the Writeup_Doc sections and the updated submission checklist.
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 32.1, 32.3, 32.7, 33.3_

## Notes

### Handoff (2026-11-30)

- State: dev setup is usable; `packages/` does not exist yet. About 96 hours remain to the Submission_Deadline, so product work comes first.
- 2026-11-30 cleanup: marked done what the repo already has (2.4, 2.6, 4.9, 5.4, 5.9, 6.3, 6.5, 6.6, 7.7 to 7.9, 9.15) and cut 2.2, 2.8, 3.9, 4.14, 5.5, 6.1, 6.4, 6.10, 7.6, 7.10, 8.4, 9.1, 9.2, 9.11, 9.12, 9.16, 10.1 to 10.3, 10.9, 12.1 and 12.2.
- Remaining dev-setup work, in order:
  1. Task 8 (8.1 to 8.3): `specs.md` and the hook-bridge spec. This is the first product step.
  2. Small hooks: 2.10 (session-context wrapper; `lib/session-context.ts` exists), then 4.6 and 4.7 (note gate, option A).
  3. Evidence docs: 4.13, with 6.9 and 9.17 folded in.
  4. User actions when convenient: 6.7 (powers), 6.8 (Mirelo licence, before any generated audio enters `packages/`), 10.4 to 10.7 (Crew and Web runs).
  5. 9.19 combined demo, then task 11 once the installer exists, then task 12.

### Handoff (2026-11-29)

- Commits: 9c38c3c (task 1); 533fc5a (hooks, agents, steering, capture tool, devlog, judge schema; 266 tests green).
- Live hooks in the repo: devlog, stop-check, task-test, compaction. `capture.json` is disabled.
- Next bundles, in order:
  1. After the user's capture run in `~/kfd-capture-demo`: 2.2, 2.3, 2.4, 2.6, 2.8, 2.10, 4.6, plus review of 4.9 and 5.4.
  2. Skills: 7.2, 7.7, 7.8, 7.9.
  3. Task 8.
  4. Task 6 drafts, then the user pastes them.
  5. 9.1, 9.2, 9.11, 9.13, 9.15, 9.17, 9.19. Then tasks 10 to 12.
- Cost rule: bundle related steps into one sub-agent run with short prompts. No per-task adversarial reviews; run one before submission.
- Shell tip: run node, pnpm and git with `</dev/null` in the background, with logs under `/tmp`.

### General

- Tasks marked with `*` are optional. Property tests and the fixture, wording, scan, threshold, validation, clean-room and drift tests are not marked optional, because Requirements 1.10, 1.11, 1.12, 2.3, 3.3, 5.5, 8.5, 12.7, 12.8, 12.9, 16.4, 18.6, 28.8, 29.5, 31.3 and 31.5 require them.
- Checkpoints are folded into each task's Demo sub-step so the plan keeps exactly 12 top-level tasks (Requirement 33.1).
- Each property test is tagged `Feature: dev-setup, Property {n}: {text}`, runs at least 100 iterations with the fixed seed from `test-setup.ts`, and spawns hook scripts only inside temporary git repositories (the capture tool runs in temporary repositories outside the Repo).
- Properties 13 and 15 are in Task 9 (9.6, 9.3) and Property 16 is in Task 11 (11.2). The capture tool gets its own Property 2 test (7.4).
- In the dependency graph, steps that write `.kiro/steering/tech.md` or `docs/kiro/surfaces.md` never share a wave with another step that writes the same file.
- Decisions for the user to confirm (Tasks 7 to 12):
  - The Capture_Tool derives the Repo root from its own file location, so a Capture_Hook installed in a Demo_Workspace can call the Repo's script by absolute path and still refuse to run inside the Repo (7.3, 7.5).
  - The workflows call the same `run-review.sh` and `run-judge.sh` scripts as local runs, driven by one `kiro-run.config.json`, so CI and local runs cannot drift apart in agent, models, flags or parser (9.11).
  - The absence check for `.kiro/hooks/familiar-deck.json` starts in Task 9, so Requirement 31.6 is enforced before the deferred Task 11 adds the drift comparison (9.9, 11.4).
  - The `judge-run` skill is written in Task 7 but its script only works after Task 9 creates `judge-models.json` and `run-judge.sh`; until then it exits with a clear message (7.9).
  - Running the dogfooding switch activates the product hook in every Kiro session in the Repo, so 11.7 asks the user first.
- Requirements 33.1, 33.2, 33.4 and 33.5 are met by the structure of this plan (task order, `_Depends on_` lines, USER ACTION markers, DEFERRED markers) rather than by a single step.
- Sub-tasks 1.14 to 1.17 come from user decisions after the review of 1.1 to 1.10. In the dependency graph, 1.12 runs after them so the consistency tests see the final files, and 3.2 has its own wave because it now writes `tech.md`, like 5.1.
- Decisions for the user to confirm (Tasks 1 to 4):
  - `.prettierignore` excludes `.kiro/`, so `pnpm format` cannot change steering bullets (Engineering_Wording_Test) or task titles (task tracker) (1.14).
  - An event with an empty `session_id` field supplies the empty value, following the literal Requirement 16.2; only a missing field falls back to `KIRO_SESSION_ID` (1.16).
  - The Boundary_Checker treats only a defined list of filesystem roots as absolute paths, and ignores literals with a URL scheme, so website URL paths and repository URLs are not flagged (1.4, 1.6).
  - Finished_Spec_Task is computed from the per-spec completed-count increase, because a Devlog_Entry stores counts and not individual task states (4.2).
  - The compaction snapshot is kept out of git through `.git/info/exclude` instead of `.gitignore`, because the Guard_Hook denies `.gitignore` rules under `.kiro` (4.9).
  - Stop-hook ordering may make the Note_Gate miss this turn's progress; 4.1 checks this and stops for a decision if the order is undefined.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "1.4", "1.5"] },
    { "id": 3, "tasks": ["1.6", "1.9"] },
    { "id": 4, "tasks": ["1.7", "1.8", "1.10", "1.11"] },
    { "id": 5, "tasks": ["1.14"] },
    { "id": 6, "tasks": ["1.15", "1.16", "1.17"] },
    { "id": 7, "tasks": ["1.12"] },
    { "id": 8, "tasks": ["1.13"] },
    { "id": 9, "tasks": ["2.1", "3.1", "3.8", "4.2", "4.12", "5.2"] },
    { "id": 10, "tasks": ["5.1", "2.2", "3.9", "4.3"] },
    { "id": 11, "tasks": ["3.2"] },
    { "id": 12, "tasks": ["4.1", "2.3", "3.3", "4.4", "4.5", "5.3"] },
    { "id": 13, "tasks": ["2.4", "3.4", "4.6", "5.4", "7.1", "7.3"] },
    { "id": 14, "tasks": ["2.5", "2.6", "2.7", "2.8", "3.5", "3.6", "4.7", "4.8", "5.5", "5.6", "7.2", "7.4", "7.5"] },
    { "id": 15, "tasks": ["2.9", "3.7", "4.9", "5.7", "5.8", "5.9", "7.6", "7.7", "7.9"] },
    { "id": 16, "tasks": ["2.10", "3.10", "4.10", "4.11", "4.13"] },
    { "id": 17, "tasks": ["2.11", "2.12", "2.13", "4.14", "5.10", "7.8"] },
    { "id": 18, "tasks": ["2.14", "4.15", "6.1", "7.10"] },
    { "id": 19, "tasks": ["6.2", "6.3", "7.11", "9.1"] },
    { "id": 20, "tasks": ["6.4", "6.5", "6.6", "6.7", "8.1", "9.2", "9.4", "9.9"] },
    { "id": 21, "tasks": ["6.8", "8.2", "9.3", "9.5", "9.6", "9.7", "9.10"] },
    { "id": 22, "tasks": ["6.9", "8.3", "9.8", "9.11", "9.13"] },
    { "id": 23, "tasks": ["6.10", "8.4", "9.12", "9.14", "9.15"] },
    { "id": 24, "tasks": ["8.5", "9.16", "9.17"] },
    { "id": 25, "tasks": ["9.18", "9.19"] },
    { "id": 26, "tasks": ["10.1"] },
    { "id": 27, "tasks": ["10.2"] },
    { "id": 28, "tasks": ["10.3", "10.4", "10.5", "10.6", "10.7"] },
    { "id": 29, "tasks": ["10.8"] },
    { "id": 30, "tasks": ["10.9"] },
    { "id": 31, "tasks": ["11.1", "11.4"] },
    { "id": 32, "tasks": ["11.2", "11.3", "11.5"] },
    { "id": 33, "tasks": ["11.6"] },
    { "id": 34, "tasks": ["11.7"] },
    { "id": 35, "tasks": ["11.8"] },
    { "id": 36, "tasks": ["12.1"] },
    { "id": 37, "tasks": ["12.2", "12.3", "12.4"] },
    { "id": 38, "tasks": ["12.5"] },
    { "id": 39, "tasks": ["12.6", "12.8", "12.10"] },
    { "id": 40, "tasks": ["12.7", "12.9"] },
    { "id": 41, "tasks": ["12.11"] },
    { "id": 42, "tasks": ["12.12"] }
  ]
}
```
