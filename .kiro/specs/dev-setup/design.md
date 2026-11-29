# Design Document

## Overview

This design turns the `dev-setup` requirements into a concrete architecture for the Kiro
development tooling of the Kiro Familiar Deck repository. It is dev tooling only: the shipped
product under `packages/*` is out of scope except for the dependency-boundary rule it must obey
and the dev checks that run against product code.

The tooling is a small set of TypeScript programs under `tools/kiro/`, a set of JSON hook
definitions under `.kiro/hooks/`, steering files under `.kiro/steering/`, custom agents under
`.kiro/agents/`, skills under `.kiro/skills/`, evidence documents under `docs/kiro/`, GitHub
Actions workflows under `.github/workflows/`, and draft files for the handful of paths Kiro
cannot write. Every executable is a `.ts` file run directly by Node's built-in type stripping
(`node tools/kiro/<script>.ts`): no build step, no `tsx`.

Three hard rules shape every decision below:

1. **Dependency direction is one-way.** Product code (`packages/*`) never imports from `tools/`
   or `.kiro/`; only the product installer may name the single string `.kiro/hooks/familiar-deck.json`.
2. **The spike directory is invisible.** Nothing in committed tooling reads, references, or links
   to `.kiroween/spike/` (or any gitignored path). Hook payload shapes are taken from the public
   Kiro documentation, and facts needed from gitignored sources are copied in as plain text.
3. **Hooks cannot crash a session.** Every hook is a command hook whose script tolerates any stdin
   and exits with a code documented for its trigger.

### Kiro hook facts this design relies on

These facts are copied from the public Kiro hook documentation
(`https://kiro.dev/docs/hooks/`, `/docs/hooks/actions/`, `/docs/hooks/types/`) and from the
verified IDE behavior recorded in `.kiro/steering/decisions.md`. They are reproduced here so the
committed spec does not link to gitignored research. Content was rephrased for compliance with
licensing restrictions.

- Hook files live at `.kiro/hooks/<id>.json` with the v2 hook shape.
- A command action receives the event as JSON on stdin. Every event carries `hook_event_name`,
  `cwd` and `session_id`.
- Command exit-code semantics (Hook Actions): exit `0` means success and stdout is added to the
  agent's context; any other exit code sends stderr to the agent and flags a hook error. For
  `PreToolUse`, a non-zero exit also blocks the tool call.
- `PreToolUse` matcher selectors include the built-in category `write` (all built-in file write
  tools). The exact write-tool IDs are verified at task time; the matcher uses the `write`
  category so it does not depend on a hard-coded list.
- `SessionStart` (alias `agentSpawn`): exit `0` adds stdout to context; other exits show stderr
  as a warning.
- `Stop`: a command hook that exits non-zero delivers stderr to the agent as a reported error.
- `SubagentStop` (CLI V3): event carries `agent_name` and `last_assistant_message`; `matcher` is a
  regex on the agent name. To send the subagent back one turn, exit `1` with the instruction on
  stderr, or exit `0` with `{"decision":"block","reason":"..."}` on stdout. It does not fire on
  timeout, failure or cancel.
- `PreCompact`: exit `0` continues (stdout is guidance/added to context); exit `2` cancels with
  stderr as the reason. `PostCompact`: stdout is added to the conversation; event includes
  `summary` and `summary_path`.
- `confirm` with `confirmCommand` (Stop trigger): the command runs before the prompt. Stdout
  `{"skip": true}` suppresses the prompt and skips the hook this turn; `{"question":...,"options":[...]}`
  replaces the static prompt; a non-zero exit, timeout or invalid JSON falls back to the static
  question. To signal "show", the command exits `0` printing nothing (or the question object).
- `PostFileSave` / `PostFileCreate` / `PostFileDelete` matcher is a regex against the file path.
- `enabled: false` ships a hook disabled without deleting it.
- `timeout` is in seconds; `0` disables the timeout (used by the permission bridge, not by this
  spec's hooks).
- Verified IDE behavior (from `decisions.md`): a `PermissionRequest` hook with `timeout: 0` holds
  the call; the "approve for me" setting stops `PermissionRequest` hooks from firing; every event
  carries `session_id`, also exposed as `KIRO_SESSION_ID`.

Items deliberately left for task-time verification (each becomes a checked step in `tasks.md`):
exact write-tool IDs for the guard matcher, MCP package names/endpoints, Stream Deck native key
sizes, and the installed versions of `node`, `pnpm`, `kiro-cli`, `streamdeck`, `gh`, `actionlint`.
Where a mechanism depends on an unverified fact, the design uses the documented category/selector
and records a fallback.

## Architecture

### Repository layout

```
kiro-familiar-deck/
├─ package.json                 # pnpm workspace root; TS ~6.0.x; typescript-eslint pinned exact
├─ pnpm-workspace.yaml          # globs: packages/*, tools/*
├─ tsconfig.base.json           # extends @tsconfig/strictest
├─ tsconfig.json                # references / solution style
├─ eslint.config.js             # ESLint 10 defineConfig; strictTypeChecked + stylisticTypeChecked; Comment_Rule; Code_Quality_Rules
├─ .prettierrc.json             # strict Prettier config; .prettierignore excludes fixtures, lockfile, build output, .kiro/
├─ .nvmrc                       # one Node version satisfying engines.node
├─ LICENSE                      # MIT
├─ .github/workflows/
│  ├─ ci.yml                    # typecheck, lint, test, boundary, actionlint, (streamdeck/lighthouse when present)
│  ├─ kiro-review.yml           # headless reviewer on PRs
│  └─ kiro-judge.yml            # matrix judge panel
├─ docs/kiro/
│  ├─ devlog.jsonl              # append-only evidence log
│  ├─ surfaces.md               # Kiro surface -> artifact + evidence map
│  ├─ judging-rubric.md         # Kiroween criteria summary + rules URL
│  ├─ writeup.md                # write-up answers
│  └─ judge/schema.json         # Judge_Result JSON schema, generated from lib/judge-result.ts
├─ tools/kiro/
│  ├─ tsconfig.json             # erasableSyntaxOnly; allowImportingTsExtensions
│  ├─ package.json              # dev deps: vitest, @fast-check/vitest, fast-check
│  ├─ vitest.config.ts          # --run only; setup file
│  ├─ test-setup.ts             # fc.configureGlobal fixed seed
│  ├─ lib/…                      # pure, tested modules (see Components)
│  ├─ eslint-rules/…            # local ESLint rules (one-line comments) with RuleTester tests
│  ├─ <hook-scripts>.ts         # thin stdin wrappers over lib/
│  ├─ check-boundary.ts         # CLI entry over lib/boundary
│  ├─ capture-event.ts          # demo-only payload recorder
│  ├─ make-demo-workspace.sh    # creates a Demo_Workspace outside the repo
│  ├─ run-review.sh run-judge.sh# local runners (thin wrappers over run-kiro.ts)
│  ├─ run-kiro.ts               # shared CI/local kiro-cli runner, reads kiro-run.config.json
│  ├─ parse-stream.ts           # CLI over lib/stream-json
│  ├─ merge-judge-results.ts    # Judge_Result merge; compare-judge-runs.ts (Task 12)
│  ├─ check-dogfood.ts          # familiar-deck.json absence / drift check
│  ├─ note-gate.config.json     # { "threshold": 5 }
│  ├─ kiro-run.config.json      # per-job agent, trust-tools, shared flags
│  ├─ judge-models.json         # three models, three families
│  ├─ fixtures/…                # hook-event + stream-json fixtures with provenance
│  └─ drafts/…                  # Draft_Files for protected paths
├─ .kiro/
│  ├─ steering/*.md             # engineering (always), engineering-web + engineering-plugin (fileMatch), product-boundary, product, tech, structure, components, specs, writeup-note
│  ├─ hooks/*.json              # guard, session-context, lint, stop-check, task-test, devlog, note-gate, compaction, subagent-stop, capture(disabled)
│  ├─ agents/*.md               # architect, reviewer, judge, web-perf, release
│  ├─ skills/*/SKILL.md         # stream-deck-sdk, hook-contract-testing, kiro-writeup, judge-run
│  └─ specs/{dev-setup,hook-bridge}/…
└─ packages/*                   # product (out of scope here; boundary target)
```

### Module boundary within the tooling

Each hook script is a **thin wrapper**: it reads stdin, calls a pure function in `tools/kiro/lib/`,
maps the result to an exit code and streams, and never throws past the top level. All testable
logic lives in `lib/` as pure functions so property tests exercise it without spawning a process.
The wrappers themselves are exercised by the per-script robustness property (Property 2), which
runs the real process against arbitrary stdin.

```
stdin bytes ─► wrapper (parse, guard against malformed) ─► lib function (pure) ─► {exitCode, stdout, stderr}
```

### Dependency-boundary enforcement (two layers)

1. **Static checker** `check-boundary.ts` over `lib/boundary` — the authoritative, testable gate,
   runnable against arbitrary fixture trees. Used by CI, the lint hook, and property tests.
2. **ESLint `no-restricted-imports`** for `packages/**` rejecting specifiers into `tools/` or
   `.kiro/` — fast feedback in the editor and on save.

The two overlap on static imports by design; the checker additionally covers dynamic `import()`,
`require()`, string/template literals, symlinks and every string value in `package.json`, which
ESLint does not see. The ESLint patterns are case-insensitive and must not flag relative imports
that stay inside the package (for example `src/tools/`); relative paths that leave the package
are the checker's job.

### Formatting and code-quality lint

- **Prettier** with a strict committed config. Root scripts `format` (`prettier --write .`) and
  `format:check` (`prettier --check .`). `format:check` runs in CI next to typecheck, lint, tests
  and the boundary check. `eslint-config-prettier` stays the last ESLint entry. The lint hook runs
  Prettier on the saved path.
- **Comment_Rule**: a local ESLint rule under `tools/kiro/eslint-rules/` reports any block
  comment that spans more than one line and any two consecutive lines that each hold only a line
  comment (object literals included). It applies to all linted code except
  `tools/kiro/fixtures/**` and has its own `RuleTester` tests.
- **Code_Quality_Rules**: core ESLint limits (`max-depth`, `max-nested-callbacks`, `complexity`,
  `max-lines-per-function`, `max-statements`, `max-params` set to 2, `no-nested-ternary`) plus
  established quality plugins (candidates: sonarjs for cognitive complexity, unicorn, an import
  plugin). Exact limits and plugins are researched at task time and versions resolved with
  `pnpm view`; the choice is recorded in `engineering.md` (Added rules) and `tech.md`.

## Components and Interfaces

All interfaces below are TypeScript. Scripts import siblings with explicit `.ts` extensions
(`import { x } from "./lib/foo.ts"`), enabled by `allowImportingTsExtensions` +
`erasableSyntaxOnly` in `tools/kiro/tsconfig.json`.

### `lib/stdin.ts` — safe event reading

```ts
export type RawEvent = Record<string, unknown>;

/**
 * Reads stdin until end, a read deadline or a byte cap, whichever comes first.
 * On deadline or cap it returns the bytes read so far flagged as truncated,
 * so parseEvent reports Malformed_Stdin. Never throws.
 */
export function readStdin(opts?: { deadlineMs?: number; maxBytes?: number }): Promise<{ bytes: Buffer; truncated: boolean }>;

/**
 * Parse stdin as a Hook_Event. Returns { ok: true, event } on a JSON object
 * that has the documented common fields for the expected trigger,
 * or { ok: false, reason } for any Malformed_Stdin (empty, non-UTF8, non-JSON,
 * non-object, missing common fields, wrong-typed fields). Never throws.
 */
export function parseEvent(bytes: Buffer): { ok: true; event: RawEvent } | { ok: false; reason: string };

/** session_id from event, else KIRO_SESSION_ID, else "unknown". */
export function resolveSessionId(event: RawEvent, env: NodeJS.ProcessEnv): string;
```

`readStdin`/`parseEvent` are the single choke point for Requirement 5: every wrapper routes
malformed input to its documented fail behavior (guard → exit 0; others → the exit code in their
trigger's documented set) and writes one diagnostic line to stderr.

`lib/run-hook.ts` adds three guarantees around the handler (Requirements 5.8, 5.9, 12.4):
a ref'd handler deadline that writes one diagnostic line and exits with the safe code; a per-hook
`onError` exit code used when the handler throws after a successful parse, so the guard can fail
closed; and clamping of every exit code to the trigger's documented set. The first error before
the handler finishes is final, so at most one diagnostic line is written. Scripts call it as
`void runHook(...)`.

### `lib/boundary.ts` — Boundary_Checker

```ts
export type ViolationKind =
  | "import-into-tools-or-kiro"   // specifier resolves into tools/ or .kiro/ (not the installer const)
  | "absolute-path-literal"       // absolute fs path literal
  | "repo-specific-path-literal"  // literal containing repo root path or repo dir name as a segment
  | "manifest-dep-into-tools"     // package.json dependency resolving under tools/
  | "symlink-into-tools-or-kiro"; // symlink under packages/ whose real path is in tools/ or .kiro/

export interface Violation {
  file: string; line: number; column: number; kind: ViolationKind; specifier: string;
}

export const INSTALLER_CONSTANT = ".kiro/hooks/familiar-deck.json";

/** Scans .ts/.tsx/.js/.mjs/.cjs/package.json under root. Pure over a provided file map in tests. */
export const REPO_NAME = "kiro-familiar-deck";

export function checkBoundary(root: string, opts?: { repoRoot?: string; repoName?: string }): Violation[];

export function isInstallerAllowlisted(file: string, specifier: string): boolean;
```

`check-boundary.ts` CLI: takes the root dir as `argv[2]` (so tests point it at fixture trees) and
an optional `--repo-name <name>` that overrides `REPO_NAME`,
prints one line per violation (`file:line:col kind specifier`), exits non-zero if any, exits `0`
with no output if none.

The checker inspects static imports, re-exports, dynamic `import()`, `require()`, string literals
and expression-free template literals in every `.ts/.tsx/.js/.mjs/.cjs`, plus dependency keys in
each `package.json`. The installer constant is allowlisted only inside the installer module path.

### `lib/gitignore.ts` — ignore reasoning for the guard

```ts
/** True if the given .gitignore body (as the repo-root .gitignore) would cause git to ignore
 *  ".kiro" or any path under ".kiro". Uses git check-ignore in a scratch worktree. */
export function wouldIgnoreKiro(gitignoreBody: string): Promise<boolean>;

export function secretBasename(path: string): boolean; // matches .env*, *.pem, *.key
```

### `lib/guard.ts` — Guard_Hook decision

```ts
export type GuardDecision = { exit: 0 } | { exit: 2; reason: string };

/**
 * Decide from a parsed PreToolUse event. Pure except for the gitignore computation it is given.
 * - secret basename -> exit 2
 * - .gitignore write whose resulting body would ignore .kiro -> exit 2
 * - .gitignore write whose resulting body cannot be determined -> exit 2 (fail closed)
 * - otherwise -> exit 0
 */
export function decideGuard(event: RawEvent, io: {
  resolveGitignoreBody(event: RawEvent): Promise<{ ok: true; body: string } | { ok: false }>;
  wouldIgnoreKiro(body: string): Promise<boolean>;
}): Promise<GuardDecision>;
```

Malformed stdin never reaches `decideGuard`: the `guards.ts` wrapper exits `0` on a parse failure
(fail open), per Requirement 12.6. The guard's two fail directions are deliberate: **fail open on
malformed input** (so a bad event never blocks work) but **fail closed on an undeterminable
`.gitignore` result** (so an unreadable write cannot silently hide `.kiro`).

### `lib/session-context.ts` — Session_Context_Hook

```ts
export const SUBMISSION_DEADLINE_MS = Date.UTC(2026, 11, 4, 22, 0, 0); // 2026-12-04T22:00:00Z

export interface SessionContextInput {
  now: number;
  branch: { kind: "branch"; name: string } | { kind: "detached"; shortHash: string } | { kind: "unknown" };
  specs: { dir: string; openTasks: number }[];
}

/** Produces <= 20 lines: branch/hash/unknown, hours-left or passed, open-task counts, and the
 *  "approve for me" reminder. */
export function renderSessionContext(input: SessionContextInput): string[];

export function hoursLeft(now: number, deadline: number): { kind: "before"; hours: number } | { kind: "passed" };
```

`hoursLeft` floors `(deadline - now) / 3_600_000`; exactly at the deadline it returns `passed`.

### `lib/tasks.ts` — spec task state

```ts
export interface SpecTaskState { spec: string; completed: number; total: number; }

export function countOpenTasks(tasksMd: string): number;           // lines not marked [x]
export function findActiveSpecTask(specs: { dir: string; tasksMd: string }[]):
  { spec: string; task: string } | null;                           // first [-] by dir name order
export function parseCheckboxes(tasksMd: string): { mark: " " | "x" | "-"; text: string }[];
```

### `lib/devlog.ts` — Devlog_Hook

```ts
export interface DevlogEntry {
  ts: string;              // ISO 8601 UTC
  session_id: string;
  files_changed: string[];
  spec_progress: Record<string, { completed: number; total: number }>;
}

/** Returns the exact bytes to write: prior content, a newline if prior lacks a trailing one,
 *  then one JSON line + newline. Creates content when prior is empty/absent. */
export function appendEntry(prior: string, entry: DevlogEntry): string;

export function isFinishedSpecTask(/* current [x] set, last-entry [x] set, head [x] set */): boolean;
```

`appendEntry` is the append-invariant core (Property 7). `Finished_Spec_Task` compares the current
`[x]` set against the most recent Devlog entry for the same session, falling back to `HEAD` when no
such entry exists.

### `lib/note-gate.ts` — Note_Gate confirmCommand

```ts
export interface NoteGateInput { finishedSpecTasks: number; changedFileCount: number; threshold: number; }

/** { skip: true } iff finishedSpecTasks === 0 && changedFileCount <= threshold; otherwise show. */
export function noteGateDecision(input: NoteGateInput): { skip: true } | { show: true };
```

Threshold read from `tools/kiro/note-gate.config.json` (`{ "threshold": 5 }`). The `confirmCommand`
wrapper prints `{"skip":true}` for skip, or exits `0` printing nothing for show (static prompt
appears).

### `lib/stream-json.ts` — Stream_JSON_Parser

```ts
export interface ParseResult { finalMessage: string | null; verdict: string | null; judgeResult: unknown | null; warnings: string[]; }

/** Parses kiro-cli --output-format stream-json. Skips non-JSON lines (one warning each) and
 *  continues; returns the final agent message and any Verdict_Line / Judge_Result it carries. */
export function parseStreamJson(text: string): ParseResult;
```

### `lib/subagent-stop.ts` — Subagent_Stop_Hook

```ts
export type SendBack = { sendBack: true; reason: string } | { sendBack: false };

/** sendBack iff the reviewer output has no Verdict_Line AND no prior send-back this run. */
export function decideSendBack(lastAssistantMessage: string, alreadySentBack: boolean): SendBack;
```

The "already sent back" marker is a per-run file keyed by `agent_id` (or `session_id` when
`agent_id` is absent) under the OS temp dir; the hook matcher limits it to the reviewer agent name.

### `lib/judge-models.ts` — Judge_Model_List validation

```ts
export interface JudgeModel { id: string; family: string; }
export function validateJudgeModels(models: JudgeModel[]): { ok: true } | { ok: false; problem: string };
// ok iff exactly 3 entries and 3 distinct families.
```

### Hook scripts (wrappers) and their hook files

| Hook file | Trigger | Matcher | Script | Behavior |
| --- | --- | --- | --- | --- |
| `guards.json` | PreToolUse | `write` category | `guards.ts` | secret/.kiro-ignore → exit 2; else exit 0; malformed → exit 0 |
| `session-context.json` | SessionStart | — | `session-context.ts` | prints ≤20 lines of context |
| `lint-on-save.json` | PostFileSave | `packages/.*\.tsx?$` | `lint-on-save.ts` | prettier --write + eslint --fix + boundary on saved path; outside repo → exit 0 |
| `stop-check.json` | Stop | — | `stop-check.ts` | typecheck+test changed packages; failure → non-zero + stderr |
| `task-test.json` | PostTaskExec | — | `task-test.ts` | full test suite with fixed seed |
| `devlog.json` | Stop | — | `devlog.ts` | append one Devlog_Entry |
| `note-gate.json` | Stop | — (confirmCommand `note-gate.ts`) | `note-gate.ts` | skip/show the write-up prompt |
| `compaction.json` | PreCompact + PostCompact | — | `compaction.ts` | snapshot active task / re-inject it |
| `subagent-stop.json` | SubagentStop | `^reviewer$` | `subagent-stop.ts` | send reviewer back once if no verdict |
| `capture.json` | PostToolUse etc. | — | `capture-event.ts` | **enabled: false**; demo-only |

Three `Stop` hooks (`stop-check`, `devlog`, `note-gate`) coexist; Kiro runs all matching hooks.
`note-gate` is the only one with a `confirm` block.

## Data Models

**Hook_Event (stdin)** — object with at least `hook_event_name`, `cwd`, `session_id`; trigger-specific
fields (`agent_name`, `last_assistant_message` for SubagentStop; `tool_name`, `tool_input` for
PreToolUse; `summary`, `summary_path` for PostCompact). Treated as untrusted: every field is
validated before use.

**Devlog_Entry (JSONL line)** — `{ ts, session_id, files_changed[], spec_progress{} }` as above.

**Judge_Result** — JSON conforming to `docs/kiro/judge/schema.json`: one numeric score per judging
criterion plus a markdown `report` string. The Zod 4 `JudgeResultSchema` in `tools/kiro/lib/judge-result.ts`
is the single source of truth; `schema.json` is generated from it with `z.toJSONSchema()` (draft
2020-12) by `tools/kiro/generate-judge-schema.ts`, and `parseJudgeResult` validates results in code.

**judge-models.json** — `{ "models": [ { "id": string, "family": string } x3 ] }`.

**Hook_Fixture** — a committed Hook_Event JSON under `tools/kiro/fixtures/` with a sibling or inline
`source` field giving the Kiro doc URL that defines the shape (Requirement 2.2).

**Compaction snapshot** — an untracked file at `.kiro/.cache/compaction-active-task.json` holding
`{ spec, task }`. It is kept out of git through `.git/info/exclude` (the Guard_Hook denies
`.gitignore` rules under `.kiro`), and `.kiro/.cache/` is also listed in the `.kiroignore` draft.

## Error Handling

- **Malformed stdin** is the central error class. `parseEvent` converts every malformed case to a
  typed failure; wrappers map it to the documented safe exit (guard → 0; others → their trigger's
  success/no-op code) plus one stderr diagnostic line. No wrapper lets an exception escape.
- **git unavailable / not a repo** (session-context, guard, stop-check): treated as a recoverable
  condition — session-context prints `unknown` for the branch and continues; the guard, unable to
  determine a resulting `.gitignore`, fails closed (exit 2) only on `.gitignore` writes and exits 0
  otherwise.
- **Undeterminable `.gitignore` body** (missing/unreadable content): guard exits 2 (fail closed).
- **Stop-check failures**: delivered to the agent via non-zero exit + stderr (the documented Stop
  channel), never swallowed.
- **Stream-json garbage lines**: skipped, one warning recorded per line, parsing continues.
- **confirmCommand failure**: a non-zero exit, timeout, or invalid JSON falls back to the static
  prompt (documented behavior) — so a broken note gate asks rather than silently skipping.
- **Capture tool in-repo**: refuses, prints to stderr, exits 0 (never alters the captured hook's
  outcome).
- **make-demo-workspace in-repo target**: exits non-zero, creates nothing.
- **Local runner without login**: exits non-zero, prints the `kiro-cli` login command to stderr.
- **Keyless CI**: the preflight step marks Kiro jobs skipped and the run concludes success.

## Testing Strategy

Dual approach. **Property tests** (Vitest + `@fast-check/vitest`, ≥100 iterations, fixed seed via
`fc.configureGlobal` in `test-setup.ts`, run with `vitest --run`) cover the universal properties
below. **Example/integration tests** cover fixtures, exit codes, report formats, file-type coverage,
steering content, agent permissions, workflow YAML (SHA pins, permission scopes, preflight),
schema conformance, and recorded judge runs. Each property test is tagged
`Feature: dev-setup, Property {n}: {text}`. Hook robustness properties spawn the real script with
`node tools/kiro/<script>.ts`; logic properties call `lib/` functions directly. The guard, devlog
and stream-json parser are serializer/parser-like and get round-trip / append-invariant coverage.

The Engineering_Wording_Test keeps an `APPROVED_AMENDMENTS` table (baseline text → approved text)
with exactly one entry, the web `<head>` bullet. It applies the table to the baseline bullets, then
compares them with the Engineering_File bullets outside each `## Added rules` section; bullets
under `## Added rules` are additions and are not compared with the baseline.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a
system — a formal statement about what the system should do. Properties bridge human-readable
specifications and machine-verifiable correctness guarantees.*

### Property 1: Boundary checker detects and never false-flags

For any Product_Code source text, `checkBoundary` reports a Boundary_Violation of the matching kind
for every import specifier or string literal that resolves into `tools/` or `.kiro/` and differs
from the allowlisted Installer_Constant, and reports zero violations when every specifier resolves
outside `tools/` and `.kiro/` and contains no absolute or repo-specific path.

**Validates: Requirements 1.11, 1.12**

### Property 2: Every hook script terminates safely on any stdin

For all stdin byte sequences, each Hook_Script exits with an exit code drawn from the set documented
for its trigger and terminates without an uncaught exception, writing a one-line stderr diagnostic
when the input is Malformed_Stdin.

**Validates: Requirements 5.3, 5.4, 5.5**

### Property 3: Guard exits only 0 or 2 and fails open on malformed input

For all stdin byte sequences delivered to the Guard_Hook, the guard exits with code 0 or 2 without
an uncaught exception, and for every Malformed_Stdin it exits 0 with empty stdout.

**Validates: Requirements 12.6, 12.7**

### Property 4: Guard denies any write that would hide `.kiro` from git

For any Write_Tool_Call whose resulting `.gitignore` content causes git to ignore `.kiro` or a path
under `.kiro`, and for any `.gitignore` write whose resulting content cannot be determined, the
Guard_Hook exits with code 2 and prints a denial reason to stderr.

**Validates: Requirements 12.3, 12.4, 12.8**

### Property 5: Guard denies secret-file writes

For any Write_Tool_Call whose target file name matches `.env*`, `*.pem` or `*.key`, the Guard_Hook
exits with code 2 and prints a denial reason to stderr.

**Validates: Requirements 12.2**

### Property 6: Session context is bounded and reports the deadline correctly

For any session-start state, `renderSessionContext` produces at most 20 lines, printing the whole
number of hours remaining (rounded down) when `now` is before the Submission_Deadline and a
deadline-passed line when `now` is at or after it, and `unknown` for the branch when git is
unavailable.

**Validates: Requirements 13.2, 13.3, 13.4, 13.7, 13.8**

### Property 7: Devlog append preserves prior content and adds one valid entry

For all existing Devlog contents and any new Devlog_Entry, the Devlog after the append equals the
previous content, followed by a newline when the previous content lacked a trailing newline,
followed by exactly one line that parses as a Devlog_Entry.

**Validates: Requirements 16.4, 16.5, 16.6**

### Property 8: Devlog session id follows event → env → unknown precedence

For any Hook_Event and environment, the Devlog_Hook uses the event's `session_id` when present,
otherwise `KIRO_SESSION_ID`, otherwise the literal `unknown`.

**Validates: Requirements 16.2, 16.3**

### Property 9: Note gate skips only when work is below threshold

For any count of Finished_Spec_Tasks, Changed_File_Count and Note_Threshold N, the Note_Gate
confirmCommand signals skip exactly when there are zero Finished_Spec_Tasks and the
Changed_File_Count is less than or equal to N, and signals show otherwise.

**Validates: Requirements 18.2, 18.3, 18.4**

### Property 10: Stop-check runs exactly the changed packages

For any set of changed files, the Stop_Check_Hook runs typecheck and tests for exactly the set of
packages that contain at least one changed file and for no other package, running no check when the
set is empty.

**Validates: Requirements 14.4, 14.7**

### Property 11: Lint hook ignores saves outside the repo

For any saved path that resolves outside the Repo, the Lint_Hook exits with code 0 without running
ESLint.

**Validates: Requirements 14.3**

### Property 12: Compaction snapshot round-trips the active task

For any set of spec `tasks.md` contents, the PreCompact hook writes a snapshot of the
Active_Spec_Task and its spec when one exists, and the PostCompact hook prints exactly that task and
spec when an Active_Spec_Task exists and prints nothing (exit 0) when none exists.

**Validates: Requirements 17.1, 17.2, 17.3**

### Property 13: Stream-json parser extracts the final message and survives garbage

For any stream-json document composed of JSON event lines and arbitrary non-JSON lines, the
Stream_JSON_Parser returns the final agent message together with any Verdict_Line or Judge_Result it
carries, skips each non-JSON line while recording exactly one parse warning for it, and never throws.

**Validates: Requirements 28.6, 28.7**

### Property 14: Subagent stop sends the reviewer back at most once

For any reviewer output and send-back state, the Subagent_Stop_Hook sends the reviewer back for one
more turn exactly when the output contains no Verdict_Line and no send-back has occurred during the
current run, and otherwise lets the reviewer stop.

**Validates: Requirements 21.1, 21.2, 21.3**

### Property 15: Judge model list validation enforces three distinct families

For any Judge_Model_List, validation succeeds exactly when the list has exactly three entries and
three distinct model families, and otherwise fails while naming the problem.

**Validates: Requirements 29.1, 29.2, 29.5**

### Property 16: Demo workspace creation refuses in-repo targets

For any target path inside the Repo directory, `make-demo-workspace.sh` exits with a non-zero exit
code and creates no files, and for a target outside the Repo it creates the Demo_Workspace.

**Validates: Requirements 31.1, 31.2**
