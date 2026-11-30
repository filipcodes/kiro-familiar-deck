# Requirements Document

## Introduction

This spec covers the Kiro development setup for the Kiro Familiar Deck repository. It is dev tooling only. The shipped product (Stream Deck plugin, bridge, art engine, MCP server, power, Crew app, website) is out of scope, except where a requirement sets a rule the product must follow (the dependency boundary) or describes a dev check that runs against product code.

The goal is that every Kiro feature named in the Kiroween write-up questions (steering, hooks, custom agents, subagents, skills, specs with property-based tests, MCP, powers, GitHub Actions, CLI, Crew and Web workflows) has a real artifact in `.kiro/` or `tools/kiro/`, and logged evidence in `docs/kiro/`.

Repository state at spec time: branch `main`, no commits, tracked content limited to `.kiro/steering/decisions.md` and an empty `.kiro/hooks/`. `.gitignore` lists `.kiroween/` and `preliminary-research/`. No `package.json`, `packages/`, `tools/`, `docs/`, `.github/`, `.kiro/settings/` or `.kiroignore` exists yet.

Layout:

- `tools/kiro/`: TypeScript dev scripts, tests, fixtures, `judge-models.json`, shell runners.
- `docs/kiro/`: `devlog.jsonl`, `surfaces.md`, `judging-rubric.md`, `writeup.md`, `judge/`.
- `.github/workflows/`: CI and Kiro-driven workflows.
- `.kiro/`: steering, hooks, agents, skills, specs.

The implementation plan has 12 tasks in a fixed order. Tasks 6 and 10 contain user actions. Tasks 11 and 12 are deferred until the product installer exists.

Facts copied from the project's preliminary research (tool pins and lint configuration) appear in Requirement 10 so that committed files do not depend on gitignored sources.

## Glossary

- **Repo**: The git repository at the workspace root, `/Users/filipsipos/personal/kiro-familiar-deck`.
- **Product_Code**: All files under `packages/*` (plugin, bridge, art-engine, mcp-server, power, crew-app, website).
- **Dev_Tooling**: All files under `tools/`, `docs/kiro/`, `.github/workflows/` and the Repo's `.kiro/` directory.
- **Installer_Constant**: The string literal `.kiro/hooks/familiar-deck.json`, used only by the product installer module to name the file the installer writes in a Target_Workspace.
- **Target_Workspace**: A workspace, other than the Repo, into which a user installs the product.
- **Demo_Workspace**: A Target_Workspace created outside the Repo directory for demos, payload capture and clean-room tests.
- **Spike_Directory**: The directory `.kiroween/spike/` and everything under it.
- **Gitignored_Path**: Any path that `git check-ignore` reports as ignored in the Repo, including `.kiroween/` and `preliminary-research/`.
- **Protected_Kiro_File**: Any file under `.kiro/settings/`, and the file `.kiroignore`. Kiro cannot write these files.
- **Draft_File**: A committed file outside every Protected_Kiro_File location that holds the intended content of one Protected_Kiro_File for the user to paste.
- **User_Action**: A task step that the user performs by hand, written in the task list as an explicit "user" step.
- **Hook_File**: A JSON hook definition under the Repo's `.kiro/hooks/`.
- **Hook_Script**: A TypeScript file under `tools/kiro/` that a Hook_File runs as a command action, executed as `node tools/kiro/<script>.ts`.
- **Hook_Event**: The JSON document Kiro writes to a hook's stdin, as described in the Kiro hook documentation.
- **Malformed_Stdin**: Any stdin byte sequence that is not a Hook_Event of the expected type, including empty input, invalid UTF-8, truncated or invalid JSON, JSON of the wrong shape, and fields of the wrong type.
- **Hook_Fixture**: A hand-written Hook_Event file under `tools/kiro/fixtures/` built from the payload shapes in the Kiro documentation.
- **Boundary_Checker**: The script `tools/kiro/check-boundary.ts`.
- **Repo_Name**: The pinned name `kiro-familiar-deck`, used for repo-specific path detection regardless of the directory name of the clone.
- **Boundary_Violation**: Any of: (a) an import specifier or string literal in Product_Code that resolves into the Repo's `tools/` or `.kiro/` directory, other than the Installer_Constant inside the installer module; (b) an absolute filesystem path literal in Product_Code; (c) a repo-specific path literal in Product_Code, meaning any literal containing the Repo's absolute root path or the Repo_Name as a path segment; (d) a Product_Code package manifest dependency that resolves to a package under `tools/`; (e) a symbolic link under `packages/` whose real path is under the Repo's `tools/` or `.kiro/` directory.
- **Baseline_Commit**: The first commit of the Repo, created at the start of Task 1, which contains `.kiro/steering/decisions.md` exactly as it was before this spec's changes.
- **Engineering_Section**: The "Engineering rules" section of `decisions.md` in the Baseline_Commit, without the sentence pair "These may later move into a separate steering file. Do not create that file unless asked."
- **Engineering_Files**: The Steering_Files `.kiro/steering/engineering.md` (general rules), `.kiro/steering/engineering-web.md` (website rules) and `.kiro/steering/engineering-plugin.md` (plugin rules).
- **Approved_Amendment**: A rule bullet of the Engineering_Section that the user approved to reword, recorded as a pair of baseline text and approved text in a table kept in the Engineering_Wording_Test source. The only Approved_Amendment maps "- Order the HTML `<head>` correctly." to "- Order the HTML `<head>` correctly in regards to performance and blocking."
- **Added_Rules_Section**: The part of an Engineering_File under the heading `## Added rules`. It holds rule bullets that are not in the Engineering_Section.
- **Engineering_Wording_Test**: The test that compares the rule bullets of the Engineering_Section, after applying the Approved_Amendments, with the rule bullets of the Engineering_Files outside their Added_Rules_Sections.
- **Comment_Rule**: The repository rule that every comment is at most one line: no block comment spans more than one line, and no two consecutive lines each hold only a line comment, including inside object literals.
- **Code_Quality_Rules**: The ESLint rules and plugins that limit nesting depth, nested callbacks, cyclomatic and cognitive complexity, function length and statements per function, forbid nested ternaries, limit functions to 2 positional parameters, and add established code-quality plugins.
- **Steering_File**: A markdown file under `.kiro/steering/`.
- **Guard_Hook**: The PreToolUse Hook_File `.kiro/hooks/guards.json` and its Hook_Script.
- **Write_Tool_Call**: A Kiro tool call that creates, overwrites, appends to or edits a file, as identified by the tool names in the Kiro documentation.
- **Session_Context_Hook**: The SessionStart Hook_File and its Hook_Script.
- **Submission_Deadline**: 2026-12-04 14:00 Pacific Time, which is 2026-12-04T22:00:00Z.
- **Open_Task**: A checkbox line in a `.kiro/specs/*/tasks.md` file whose box is not marked `[x]`.
- **Active_Spec_Task**: The first task line marked in progress (`[-]`) across all `.kiro/specs/*/tasks.md` files, ordered by spec directory name.
- **Lint_Hook**: The PostFileSave Hook_File matching `packages/.*\.tsx?$` and its Hook_Script.
- **Stop_Check_Hook**: The Stop Hook_File that runs typecheck and tests for changed packages, and its Hook_Script.
- **Task_Test_Hook**: The PostTaskExec Hook_File that runs the full test suite, and its Hook_Script.
- **Changed_Package**: A package under `packages/*` that contains at least one file that git reports as modified, added, deleted or untracked-and-not-ignored relative to `HEAD`.
- **Changed_File_Count**: The number of distinct paths that git reports as modified, added, deleted or untracked-and-not-ignored relative to `HEAD`.
- **Devlog**: The file `docs/kiro/devlog.jsonl`.
- **Devlog_Hook**: The Stop Hook_File that appends to the Devlog, and its Hook_Script.
- **Devlog_Entry**: One line of the Devlog: a JSON object with the fields `ts` (ISO 8601 UTC timestamp), `session_id`, `files_changed` (array of paths) and `spec_progress` (per spec: completed task count and total task count).
- **Compaction_Hooks**: The PreCompact Hook_File that writes a snapshot, and the PostCompact Hook_File that re-injects the Active_Spec_Task, with their Hook_Scripts.
- **Note_Gate**: The Stop Hook_File that asks "Log a note for the write-up?", and its confirmCommand Hook_Script.
- **Note_Threshold**: The configurable integer N used by the Note_Gate, default 5.
- **Note_Gate_Session_Id**: The session id the Note_Gate uses: the `KIRO_SESSION_ID` environment variable, else the `session_id` field of the Hook_Event on stdin, else the value `unknown` (one shared file for all sessions without an id).
- **Note_Gate_Baseline**: The set of `[x]` task lines per spec that the Note_Gate last saw for a Note_Gate_Session_Id, stored untracked in `.kiro/.cache/note-gate-<session_id>.json` and kept out of git through `.git/info/exclude`.
- **Finished_Spec_Task**: A spec task that is `[x]` in the working copy and was not `[x]` in the Note_Gate_Baseline for the current Note_Gate_Session_Id, or, when no Note_Gate_Baseline exists for that session, was not `[x]` in the `tasks.md` files in `HEAD`.
- **Custom_Agent**: A file under `.kiro/agents/` that defines a Kiro custom agent.
- **Reviewer_Agent**, **Judge_Agent**, **Architect_Agent**, **Web_Perf_Agent**, **Release_Agent**: The Custom_Agents named reviewer, judge, architect, web-perf and release.
- **Verdict_Line**: A line in Reviewer_Agent output that matches the verdict format defined in the Reviewer_Agent file.
- **Subagent_Stop_Hook**: The SubagentStop Hook_File (CLI V3) that checks Reviewer_Agent output, and its Hook_Script.
- **Dev_Skill**: A directory under `.kiro/skills/` containing a `SKILL.md`, an optional `references/` directory and an optional `scripts/` directory.
- **Capture_Tool**: The script `tools/kiro/capture-event.ts`, which records real Hook_Events.
- **Capture_Hook**: A Hook_File template, shipped disabled, that runs the Capture_Tool in a Demo_Workspace.
- **Spec_Steering**: The Steering_File `.kiro/steering/specs.md` with fileMatch `.kiro/specs/**`.
- **Hook_Bridge_Spec**: The spec directory `.kiro/specs/hook-bridge/` containing `requirements.md` and `design.md`.
- **CI_Workflow**: The GitHub Actions workflow `.github/workflows/ci.yml`.
- **Kiro_CI_Job**: Any GitHub Actions job that runs `kiro-cli`, including the jobs in `kiro-review.yml` and `kiro-judge.yml`.
- **Preflight_Step**: The step in each Kiro-driven workflow that decides whether Kiro_CI_Jobs run, based on the `KIRO_API_KEY` secret.
- **Local_Runner**: The scripts `tools/kiro/run-review.sh` and `tools/kiro/run-judge.sh`, which run the same jobs as the Kiro-driven workflows on the user's machine.
- **Stream_JSON_Parser**: The TypeScript module under `tools/kiro/` that parses `kiro-cli --output-format stream-json` output.
- **Judge_Model_List**: The file `tools/kiro/judge-models.json`.
- **Judge_Panel**: One Judge_Agent run per model in the Judge_Model_List, each in a clean session.
- **Judge_Result**: The output of one Judge_Agent run: a JSON document with one numeric score per judging criterion, plus a markdown report.
- **Surfaces_Doc**: The file `docs/kiro/surfaces.md`.
- **Rubric_Doc**: The file `docs/kiro/judging-rubric.md`.
- **Writeup_Doc**: The file `docs/kiro/writeup.md`.
- **Task_Plan**: The `tasks.md` file of this spec.
- **Verified_Tool**: Each of `node`, `pnpm`, `kiro-cli`, `streamdeck`, `gh` and `actionlint`.

## Requirements

### Requirement 1: Product and dev tooling boundary (hard constraint 1)

**User Story:** As the maintainer, I want the shipped extension to be independent of this repo's dev tooling, so that users get a product that works in their own workspace and the dev setup can change freely.

#### Acceptance Criteria

1. THE Product_Code SHALL contain zero Boundary_Violations.
2. THE Product_Code SHALL use the Installer_Constant only inside the product installer module, as a path relative to the Target_Workspace root.
3. THE Dev_Tooling SHALL depend on Product_Code only through product npm scripts and product tests.
4. WHEN the Boundary_Checker runs against a directory tree, THE Boundary_Checker SHALL report every Boundary_Violation in Product_Code with file path, line, column and violation kind.
5. WHEN the Boundary_Checker finds one or more Boundary_Violations, THE Boundary_Checker SHALL exit with a non-zero exit code.
6. WHEN the Boundary_Checker finds zero Boundary_Violations, THE Boundary_Checker SHALL exit with exit code 0 and print no violation report.
7. THE Boundary_Checker SHALL inspect static imports, re-exports, dynamic `import()` calls, `require()` calls, string literals and template literals without expressions in every `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs` and `package.json` file under `packages/`.
8. THE Repo ESLint configuration SHALL include a `no-restricted-imports` rule for Product_Code that rejects import specifiers resolving into `tools/` or `.kiro/`.
9. THE Boundary_Checker SHALL accept the root directory to check as an argument, so that tests run the Boundary_Checker against fixture trees.
10. THE Boundary_Checker test suite SHALL include one fixture package per Boundary_Violation kind and one clean fixture package.
11. FOR ALL import specifiers and string literals placed in a Product_Code file that resolve into `tools/` or `.kiro/` and differ from the allowlisted Installer_Constant, THE Boundary_Checker SHALL report a Boundary_Violation (property test).
12. FOR ALL import specifiers and string literals placed in a Product_Code file that resolve neither into `tools/` nor into `.kiro/` and contain no absolute or repo-specific path, THE Boundary_Checker SHALL report zero Boundary_Violations (property test).
13. WHEN the Boundary_Checker finds a symbolic link under `packages/` whose real path is under the Repo's `tools/` or `.kiro/` directory, THE Boundary_Checker SHALL report a Boundary_Violation for that link.
14. THE Boundary_Checker SHALL classify every string value in each Product_Code `package.json`, including `scripts`, `imports`, `exports`, `main`, `bin` and `files`, and SHALL treat a bare relative dependency spec as a `file:` spec.
15. THE Boundary_Checker SHALL percent-decode each specifier and literal before classification and SHALL match the `tools` and `.kiro` path segments case-insensitively.
16. THE Boundary_Checker SHALL detect repo-specific path literals from the Repo_Name and the Repo's absolute root path, matched only at path segment boundaries, and SHALL give the same result for any clone directory name.
17. THE Boundary_Checker CLI SHALL accept an option that overrides the Repo_Name.
18. THE file `.kiro/steering/product-boundary.md` SHALL list the Product_Code constructs and file types that the Boundary_Checker does not inspect.

### Requirement 2: Spike directory exclusion (hard constraint 2)

**User Story:** As the maintainer, I want the dev setup built from documented payload shapes, so that no spike logs or scripts leak into committed work.

#### Acceptance Criteria

1. THE Dev_Tooling SHALL exclude the Spike_Directory from every input, fixture, reference and output.
2. THE Hook_Fixture files SHALL each record their provenance as the URL of the Kiro documentation page that defines the payload shape.
3. WHEN a test scans the committed files under `tools/`, `docs/kiro/`, `.github/` and `.kiro/` (excluding `.kiro/specs/`), THE scan SHALL find zero references to the Spike_Directory, with the `.kiroignore` Draft_File as the only allowed exception.
4. THE Capture_Tool SHALL be the only mechanism in Dev_Tooling that records real Hook_Events.
5. IF the Capture_Tool runs with a working directory inside the Repo, THEN THE Capture_Tool SHALL write no capture file and SHALL exit with exit code 0 after printing a refusal message to stderr.

### Requirement 3: No file links to gitignored paths (hard constraint 3)

**User Story:** As the maintainer, I want committed steering and specs to be self-contained, so that a fresh clone or a CI agent gets the same context as my machine.

#### Acceptance Criteria

1. THE committed files of the Repo, including Steering_Files and spec documents under `.kiro/specs/`, SHALL contain zero literal `#[[file:...]]` links whose target is a Gitignored_Path.
2. WHEN a committed Steering_File needs a fact from a Gitignored_Path, THE Steering_File SHALL contain a copy of that fact in its own text.
3. WHEN a test scans the committed files of the Repo, THE test SHALL report every `#[[file:...]]` link whose target `git check-ignore` reports as ignored.

### Requirement 4: Protected Kiro files are pasted by the user (hard constraint 4)

**User Story:** As the maintainer, I want drafts for files Kiro cannot write, so that I can review and paste them myself.

#### Acceptance Criteria

1. THE Dev_Tooling SHALL provide one Draft_File for each Protected_Kiro_File the setup needs.
2. THE Task_Plan SHALL contain one User_Action step "user pastes <Draft_File> into <Protected_Kiro_File>" for each Draft_File.
3. THE Task_Plan SHALL assign every write to a Protected_Kiro_File to a User_Action step.

### Requirement 5: Command hooks and malformed stdin (hard constraint 5)

**User Story:** As the maintainer, I want deterministic hooks that cannot crash on bad input, so that a hook failure never blocks or corrupts a Kiro session.

#### Acceptance Criteria

1. THE Hook_Files SHALL use command actions.
2. WHERE a Hook_File uses an agent-prompt action, THE Hook_File's description SHALL state why a command action cannot do the same job.
3. WHEN a Hook_Script receives Malformed_Stdin, THE Hook_Script SHALL exit with an exit code from the set documented for its trigger, without an uncaught exception.
4. WHEN a Hook_Script receives Malformed_Stdin, THE Hook_Script SHALL write a one-line diagnostic to stderr.
5. FOR ALL stdin byte sequences, each Hook_Script SHALL terminate with a documented exit code and without an uncaught exception (property test, one per Hook_Script).
6. THE Hook_Files SHALL each declare a timeout in seconds.
7. IF stdin does not end within the read deadline defined in the design, or exceeds the byte cap defined in the design, THEN THE Hook_Script SHALL treat the input as Malformed_Stdin.
8. IF a Hook_Script's handler does not finish within the handler deadline defined in the design, THEN THE Hook_Script SHALL write a one-line diagnostic to stderr and exit with an exit code from the set documented for its trigger.
9. THE Hook_Scripts SHALL exit only with exit codes from the set documented for their trigger.

### Requirement 6: Kiro-driven CI jobs skip cleanly and run locally (hard constraint 6)

**User Story:** As the maintainer, I want Kiro CI jobs to pass when no API key is configured and to have local equivalents, so that forks and keyless runs stay green and I can use my stored login.

#### Acceptance Criteria

1. IF the `KIRO_API_KEY` secret is empty or absent, THEN THE Preflight_Step SHALL mark every Kiro_CI_Job in its workflow as skipped and the workflow run SHALL finish with a success conclusion.
2. WHEN the `KIRO_API_KEY` secret is non-empty, THE Preflight_Step SHALL allow the Kiro_CI_Jobs to run.
3. THE Dev_Tooling SHALL provide one Local_Runner for each Kiro-driven workflow.
4. THE Local_Runner SHALL authenticate with the stored `kiro-cli` login on the user's machine.
5. THE Local_Runner SHALL use the same agent, model list, `kiro-cli` flags and Stream_JSON_Parser as the corresponding Kiro_CI_Job.
6. IF the stored `kiro-cli` login is missing or expired, THEN THE Local_Runner SHALL exit with a non-zero exit code and print the login command to stderr.

### Requirement 7: Compliance with project steering (hard constraint 7)

**User Story:** As the maintainer, I want all dev tooling to follow the project rules, so that the setup demonstrates the same standards as the product.

#### Acceptance Criteria

1. THE Dev_Tooling SHALL comply with `.kiro/steering/decisions.md`.
2. WHEN Task 1 is complete, THE Dev_Tooling SHALL comply with `.kiro/steering/engineering.md`.
3. THE `tools/kiro` TypeScript sources SHALL pass typecheck under the Repo's strictest tsconfig with zero errors.
4. THE `tools/kiro` sources SHALL pass ESLint with `--max-warnings 0`.
5. THE Dev_Tooling SHALL install Hook_Files only into the Repo's workspace `.kiro/hooks/` directory.

### Requirement 8: Steering split

**User Story:** As the maintainer, I want the engineering rules in their own steering files, with general rules always included and folder-specific rules loaded only for their folder, so that decisions.md holds only project decisions and context stays small.

#### Acceptance Criteria

1. WHEN Task 1 starts, THE Task_Plan SHALL create the Baseline_Commit before any other change to the Repo.
2. THE file `.kiro/steering/engineering.md` SHALL have front matter `inclusion: always`; THE file `.kiro/steering/engineering-web.md` SHALL have front matter `inclusion: fileMatch` with `fileMatchPattern: "packages/website/**"`; THE file `.kiro/steering/engineering-plugin.md` SHALL have front matter `inclusion: fileMatch` with `fileMatchPattern: "packages/plugin/**"`.
3. THE Engineering_Files SHALL together contain every rule bullet of the Engineering_Section exactly once, in the original relative order within each file, word for word, except that each Approved_Amendment bullet SHALL appear with its approved text instead of its baseline text.
4. THE file `.kiro/steering/decisions.md` SHALL contain zero lines of the Engineering_Section, zero occurrences of the sentence pair "These may later move into a separate steering file. Do not create that file unless asked.", and exactly one pointer line that names `engineering.md`.
5. WHEN the Engineering_Wording_Test runs, THE Engineering_Wording_Test SHALL read the Engineering_Section from the Baseline_Commit through git and compare its rule bullets with the rule bullets of the Engineering_Files.
6. IF a rule bullet of the Engineering_Section is missing from the Engineering_Files, appears more than once, differs from its baseline text (or, for an Approved_Amendment, from its approved text) or is out of relative order within its file, or IF the Engineering_Files contain a rule bullet outside an Added_Rules_Section that is neither an Engineering_Section bullet nor an Approved_Amendment approved text, THEN THE Engineering_Wording_Test SHALL fail and print the differing lines.
7. THE Engineering_Files SHALL place every rule bullet that is neither an Engineering_Section bullet nor an Approved_Amendment approved text under an Added_Rules_Section.
8. THE Engineering_Wording_Test SHALL keep the Approved_Amendments as a table in its source, mapping baseline text to approved text, and the table SHALL contain exactly the one Approved_Amendment named in the Glossary.

### Requirement 9: Boundary, product, tech and structure steering

**User Story:** As the maintainer, I want always-included steering that explains the product, the stack, the layout and the boundary, so that every session starts with the same context.

#### Acceptance Criteria

1. THE file `.kiro/steering/product-boundary.md` SHALL have front matter `inclusion: always`.
2. THE file `.kiro/steering/product-boundary.md` SHALL state which directories are Product_Code and which are Dev_Tooling, the dependency direction from Dev_Tooling to Product_Code, the Installer_Constant exception, that the Demo_Workspace lives outside the Repo, and that the Repo dogfoods the product only through the public installer.
3. THE files `.kiro/steering/product.md`, `.kiro/steering/tech.md` and `.kiro/steering/structure.md` SHALL each have front matter `inclusion: always`.
4. THE file `.kiro/steering/tech.md` SHALL contain a copy of every tool pin and lint configuration fact listed in Requirement 10.
5. THE file `.kiro/steering/structure.md` SHALL describe the `packages/*`, `tools/kiro/`, `docs/kiro/`, `.github/workflows/` and `.kiro/` layout.

### Requirement 10: Workspace skeleton and toolchain

**User Story:** As the maintainer, I want a minimal, strict TypeScript workspace, so that the dev scripts and later product packages share one toolchain.

#### Acceptance Criteria

1. THE Repo SHALL contain a minimal pnpm workspace whose workspace globs include `packages/*` and `tools/*`.
2. THE Repo SHALL contain an MIT `LICENSE` file.
3. THE Repo root `package.json` SHALL pin TypeScript to a `~6.0.x` range.
4. THE Repo root `package.json` SHALL pin `typescript-eslint` to an exact version.
5. THE Repo tsconfig base SHALL extend `@tsconfig/strictest`.
6. THE Repo ESLint configuration SHALL use ESLint 10 `defineConfig`, typescript-eslint `strictTypeChecked` and `stylisticTypeChecked`, `parserOptions.projectService: true`, `disableTypeChecked` for JavaScript config files, and `eslint-config-prettier` as the last entry.
7. THE Repo lint script SHALL run ESLint with `--max-warnings 0`.
8. THE Repo root `package.json` SHALL declare `engines.node` as `^22.22.3 || ^24.16 || >=26.3`.
9. THE Repo SHALL contain an `.nvmrc` file naming one Node version that satisfies `engines.node`.
10. THE `tools/kiro` tsconfig SHALL enable `erasableSyntaxOnly` and allow explicit `.ts` extensions in relative imports.
11. THE `tools/kiro` relative imports SHALL use explicit `.ts` extensions.
12. THE Hook_Scripts SHALL run through Node's built-in type stripping as `node tools/kiro/<script>.ts`, without a build step and without `tsx`.
13. WHEN a task first uses a Verified_Tool, THE Task_Plan SHALL include a step that checks the installed version of that Verified_Tool and records the version in `tech.md`.
14. THE Repo SHALL format code with Prettier using a committed strict configuration, and the root `package.json` SHALL provide a `format` script that rewrites files and a `format:check` script that exits non-zero when a file is not formatted.
15. WHEN the CI_Workflow runs, THE CI_Workflow SHALL run `format:check` together with typecheck, lint, tests and the Boundary_Checker.
16. THE `tools/kiro` sources SHALL pass `format:check`.
17. THE Repo ESLint configuration SHALL enforce the Comment_Rule on all linted code except the fixtures under `tools/kiro/fixtures/`.
18. WHERE the Comment_Rule is implemented as a local custom ESLint rule, THE rule SHALL have unit tests that use ESLint's `RuleTester`.
19. THE Repo ESLint configuration SHALL enforce the Code_Quality_Rules, and functions that need 3 or more inputs SHALL take a named options object.
20. WHEN the Code_Quality_Rules are configured, THE Task_Plan SHALL include a step that researches current best-practice rules and limits and resolves each plugin version with `pnpm view`.
21. THE file `.kiro/steering/engineering.md` SHALL record the Comment_Rule, the Prettier rule and the Code_Quality_Rules as bullets under its Added_Rules_Section.

### Requirement 11: Test harness

**User Story:** As the maintainer, I want one deterministic test setup with property-based testing, so that property tests are reproducible in hooks and CI.

#### Acceptance Criteria

1. THE `tools/kiro` tests SHALL use Vitest with `@fast-check/vitest`.
2. THE test setup SHALL set a fixed fast-check seed through `fc.configureGlobal`.
3. THE test scripts SHALL invoke Vitest as `vitest --run`.
4. THE Dev_Tooling SHALL contain zero Vitest invocations in watch mode.
5. WHERE a package under `packages/*` contains tests, THE package SHALL use the same Vitest, fast-check and fixed-seed setup as `tools/kiro`.

### Requirement 12: Guard hook

**User Story:** As the maintainer, I want writes that would hide `.kiro` from git or touch secret files blocked, so that the Kiro artifacts stay committed and secrets stay out of the agent's reach.

#### Acceptance Criteria

1. THE Guard_Hook SHALL trigger on PreToolUse for every Write_Tool_Call.
2. WHEN a Write_Tool_Call targets a path whose file name matches `.env*`, `*.pem` or `*.key`, THE Guard_Hook SHALL exit with exit code 2 and print the denial reason to stderr.
3. WHEN a Write_Tool_Call targets a `.gitignore` file and the resulting file content would cause git to ignore `.kiro` or any path under `.kiro`, THE Guard_Hook SHALL exit with exit code 2 and print the denial reason to stderr.
4. IF a Write_Tool_Call targets a `.gitignore` file and the Guard_Hook cannot compute the resulting file content, THEN THE Guard_Hook SHALL exit with exit code 2 and print the denial reason to stderr.
5. WHEN a Write_Tool_Call matches none of the denial conditions, THE Guard_Hook SHALL exit with exit code 0 and print nothing to stdout.
6. IF the Guard_Hook receives Malformed_Stdin, THEN THE Guard_Hook SHALL exit with exit code 0 and print nothing to stdout.
7. FOR ALL stdin byte sequences, THE Guard_Hook SHALL exit with exit code 0 or 2 without an uncaught exception (property test).
8. FOR ALL Write_Tool_Calls whose resulting `.gitignore` content causes git to ignore `.kiro` or a path under `.kiro`, THE Guard_Hook SHALL exit with exit code 2 (property test).
9. THE Guard_Hook tests SHALL use Hook_Fixtures.

### Requirement 13: Session context hook

**User Story:** As the maintainer, I want each session to start with branch, deadline and open task context, so that the agent plans against the real deadline and spec state.

#### Acceptance Criteria

1. WHEN a session starts, THE Session_Context_Hook SHALL print the current git branch name to stdout.
2. WHILE the Repo is in detached HEAD state, THE Session_Context_Hook SHALL print the short commit hash in place of the branch name.
3. WHEN a session starts before the Submission_Deadline, THE Session_Context_Hook SHALL print the whole number of hours left until the Submission_Deadline, rounded down.
4. IF a session starts at or after the Submission_Deadline, THEN THE Session_Context_Hook SHALL print that the Submission_Deadline has passed.
5. WHEN a session starts, THE Session_Context_Hook SHALL print the Open_Task count for each spec directory under `.kiro/specs/` that contains a `tasks.md`.
6. WHEN a session starts, THE Session_Context_Hook SHALL print a reminder that the "approve for me" permission setting stops PermissionRequest hooks from firing and therefore suppresses deck testing.
7. THE Session_Context_Hook output SHALL be at most 20 lines.
8. IF git is unavailable or the working directory is not a git repository, THEN THE Session_Context_Hook SHALL print `unknown` for the branch and continue with the remaining lines.

### Requirement 14: Quality hooks

**User Story:** As the maintainer, I want lint, typecheck and tests to run automatically at the right moments, so that the agent gets failures early and stays silent when everything passes.

#### Acceptance Criteria

1. WHEN a file whose path matches `packages/.*\.tsx?$` is saved, THE Lint_Hook SHALL run `eslint --fix` on the saved path read from the Hook_Event stdin.
2. WHEN a file whose path matches `packages/.*\.tsx?$` is saved, THE Lint_Hook SHALL run the Boundary_Checker.
3. IF the saved path in the Hook_Event resolves outside the Repo, THEN THE Lint_Hook SHALL exit with exit code 0 without running ESLint.
4. WHEN a Stop event occurs, THE Stop_Check_Hook SHALL run typecheck and tests for each Changed_Package and for no other package.
5. WHEN every check run by the Stop_Check_Hook passes, THE Stop_Check_Hook SHALL exit with exit code 0 and print nothing to stdout.
6. IF a check run by the Stop_Check_Hook fails, THEN THE Stop_Check_Hook SHALL deliver the failure output to the agent through the channel the Kiro documentation defines for Stop hooks.
7. WHEN zero Changed_Packages exist, THE Stop_Check_Hook SHALL exit with exit code 0 without running any check.
8. WHEN a spec task finishes executing, THE Task_Test_Hook SHALL run the full test suite including property tests with the fixed fast-check seed.
9. WHEN a file whose path matches `packages/.*\.tsx?$` is saved, THE Lint_Hook SHALL run Prettier with `--write` on the saved path read from the Hook_Event stdin.

### Requirement 15: Component steering

**User Story:** As the maintainer, I want component rules loaded only when the agent works on that component, so that context stays small and specific.

#### Acceptance Criteria

1. THE Repo SHALL contain the fileMatch Steering_Files `plugin.md`, `bridge-safety.md`, `website.md`, `art-engine.md` and `testing.md` under `.kiro/steering/`.
2. THE component Steering_Files SHALL each declare a fileMatch pattern that matches only the files of their component.
3. THE component Steering_Files SHALL contain only component-specific rules and SHALL point to `engineering.md`, `engineering-web.md` and `engineering-plugin.md` instead of repeating their rules.
4. THE file `bridge-safety.md` SHALL state the permission safety rules from `decisions.md`: fall back to Kiro's prompt on timeout or unreachable plugin, allow only on an explicit deck action, and show the user what they are approving.

### Requirement 16: Devlog

**User Story:** As the maintainer, I want every agent turn logged with session and progress data, so that the write-up can cite real evidence.

#### Acceptance Criteria

1. WHEN a Stop event occurs, THE Devlog_Hook SHALL append exactly one Devlog_Entry to the Devlog.
2. THE Devlog_Hook SHALL take `session_id` from the Hook_Event, or from the `KIRO_SESSION_ID` environment variable when the Hook_Event has no `session_id`.
3. IF neither the Hook_Event nor the environment provides a session id, THEN THE Devlog_Hook SHALL write the value `unknown` as `session_id`.
4. FOR ALL existing Devlog contents and new Devlog_Entries, THE Devlog after the append SHALL equal the previous content followed by one line that parses as a Devlog_Entry (property test).
5. IF the Devlog file does not exist, THEN THE Devlog_Hook SHALL create the Devlog containing the one new Devlog_Entry.
6. IF the Devlog does not end with a newline, THEN THE Devlog_Hook SHALL add a newline before the new Devlog_Entry.

### Requirement 17: Compaction hooks

**User Story:** As the maintainer, I want the active spec task to survive context compaction, so that the agent continues the right task after compaction.

#### Acceptance Criteria

1. WHEN a PreCompact event occurs, THE Compaction_Hooks SHALL write a snapshot containing the Active_Spec_Task and the spec it belongs to, to a gitignored file path defined in the design.
2. WHEN a PostCompact event occurs and an Active_Spec_Task exists, THE Compaction_Hooks SHALL print the Active_Spec_Task and its spec name to stdout.
3. WHEN a PostCompact event occurs and no Active_Spec_Task exists, THE Compaction_Hooks SHALL exit with exit code 0 and print nothing to stdout.

### Requirement 18: Write-up note gate

**User Story:** As the maintainer, I want to be asked for a write-up note only after meaningful work, so that I capture evidence without constant prompts.

#### Acceptance Criteria

1. WHEN a Stop event occurs, THE Note_Gate SHALL run its confirmCommand before showing the confirmation "Log a note for the write-up?".
2. WHEN at least one Finished_Spec_Task exists, THE Note_Gate confirmCommand SHALL print to stdout a question object with the same `question` and `options` as the Note_Gate's static `confirm` block and exit with exit code 0.
3. WHEN the Changed_File_Count is greater than the Note_Threshold, THE Note_Gate confirmCommand SHALL print to stdout a question object with the same `question` and `options` as the Note_Gate's static `confirm` block and exit with exit code 0.
4. WHEN zero Finished_Spec_Tasks exist and the Changed_File_Count is less than or equal to the Note_Threshold, THE Note_Gate confirmCommand SHALL print `{"skip":true}` to stdout and exit with exit code 0.
5. THE Note_Gate confirmCommand SHALL determine Finished_Spec_Tasks from the working copy, the Note_Gate_Baseline and `HEAD` only, independent of the Devlog and of the order in which Stop hooks run.
6. WHEN the Note_Gate confirmCommand runs, THE Note_Gate confirmCommand SHALL replace the Note_Gate_Baseline for the current Note_Gate_Session_Id with the `[x]` task lines in the working copy, both when the confirmation is shown and when the confirmation is skipped.
7. IF the Note_Gate confirmCommand cannot compute a decision, THEN THE Note_Gate confirmCommand SHALL exit with a non-zero exit code, so that Kiro falls back to the static question and options as documented for a non-zero exit, a timeout or invalid JSON.
8. THE Note_Threshold SHALL be configurable in a committed config file under `tools/kiro/`, with default value 5.
9. THE Note_Gate tests SHALL cover Changed_File_Count values N−1, N and N+1 for the configured Note_Threshold N.
10. THE Repo SHALL contain the manual-inclusion Steering_File `.kiro/steering/writeup-note.md` that tells the agent how to write a write-up note.

### Requirement 19: Evidence documents

**User Story:** As the maintainer, I want committed docs that map Kiro features to artifacts and summarise the judging rules, so that judges and agents can verify coverage.

#### Acceptance Criteria

1. THE Surfaces_Doc SHALL list each Kiro surface used (IDE, CLI, Crew, Web, GitHub Actions, MCP servers, powers) with the paths of its artifacts and the Devlog evidence for its use.
2. THE Rubric_Doc SHALL summarise, in its own words, the Kiroween 2026 judging criteria and write-up questions from the public rules.
3. THE Rubric_Doc SHALL cite the public URL of the rules.
4. THE Rubric_Doc SHALL contain zero links to Gitignored_Paths.

### Requirement 20: Custom agents

**User Story:** As the maintainer, I want purpose-built agents with least-privilege permissions, so that review, judging, performance and release work is repeatable and safe.

#### Acceptance Criteria

1. THE Repo SHALL contain the Custom_Agents architect, reviewer, judge, web-perf and release under `.kiro/agents/`.
2. THE Custom_Agents SHALL each list `file://.kiro/steering/**/*.md` in their resources.
3. THE Custom_Agents SHALL each declare `permissions.rules` that grant only the tools their role requires.
4. THE Architect_Agent SHALL have read tools and web search tools, and zero write tools.
5. THE Reviewer_Agent SHALL have read-only tools and SHALL be usable as a subagent and from a Kiro_CI_Job.
6. THE Reviewer_Agent SHALL end each review with exactly one Verdict_Line.
7. THE Judge_Agent SHALL have read-only tools.
8. WHEN the Judge_Agent completes a run, THE Judge_Agent SHALL output one Judge_Result that conforms to the JSON schema committed under `docs/kiro/judge/`.
9. THE Web_Perf_Agent SHALL have the Chrome DevTools MCP tools and read tools.
10. THE Release_Agent SHALL have the tools to run `streamdeck validate` and `streamdeck pack` and SHALL maintain a submission checklist.

### Requirement 21: Subagent stop hook

**User Story:** As the maintainer, I want the reviewer sent back once when it forgets its verdict, so that every review ends with a machine-readable result.

#### Acceptance Criteria

1. WHEN the Reviewer_Agent stops without a Verdict_Line and has not been sent back during the current run, THE Subagent_Stop_Hook SHALL send the Reviewer_Agent back for one more turn with a reason that asks for the Verdict_Line.
2. WHEN the Reviewer_Agent stops without a Verdict_Line after one send-back during the current run, THE Subagent_Stop_Hook SHALL let the Reviewer_Agent stop.
3. WHEN the Reviewer_Agent stops with a Verdict_Line, THE Subagent_Stop_Hook SHALL let the Reviewer_Agent stop.
4. THE Subagent_Stop_Hook SHALL use a matcher that limits the hook to the Reviewer_Agent.

### Requirement 22: MCP servers, powers and .kiroignore (Task 6, user actions)

**User Story:** As the maintainer, I want MCP servers and powers configured with read-only auto-approval, so that agents get the right external context without unchecked side effects.

#### Acceptance Criteria

1. THE Dev_Tooling SHALL provide a Draft_File for `.kiro/settings/mcp.json` that configures the GitHub remote MCP server, Chrome DevTools MCP, Context7 and AWS Documentation MCP.
2. WHEN the MCP Draft_File is written, THE Task_Plan SHALL include a step that verifies each MCP package name or endpoint against its official source.
3. THE MCP Draft_File SHALL list in `autoApprove` only tools that perform read-only operations.
4. THE MCP Draft_File SHALL reference credentials through environment variables and SHALL contain zero literal secrets.
5. THE Dev_Tooling SHALL provide a Draft_File for `.kiroignore` that excludes the Spike_Directory, `.env*`, `*.pem`, `*.key` and dependency and build output directories.
6. THE Task_Plan SHALL include the User_Action steps "user pastes `.kiro/settings/mcp.json`" and "user pastes `.kiroignore`".
7. THE Task_Plan SHALL include User_Action steps that install the AWS Core power and the Mirelo SFX power.
8. WHEN the Mirelo SFX power is installed, THE Task_Plan SHALL include a step that records the Mirelo licence terms in the Surfaces_Doc before any Mirelo-generated audio enters Product_Code.
9. THE Surfaces_Doc SHALL record, for each MCP server and power, the value the server or power provided to the project.

### Requirement 23: Dev skills

**User Story:** As the maintainer, I want short skills with detail in references and scripts for deterministic steps, so that agents load only the context they need.

#### Acceptance Criteria

1. THE Repo SHALL contain the Dev_Skills `stream-deck-sdk`, `hook-contract-testing`, `kiro-writeup` and `judge-run` under `.kiro/skills/`.
2. THE `SKILL.md` file of each Dev_Skill SHALL be at most 100 lines.
3. THE Dev_Skills SHALL place detailed material in `references/` and deterministic steps in `scripts/`.
4. THE `stream-deck-sdk` Dev_Skill SHALL have references for the plugin manifest, actions, native key sizes per device and the Elgato CLI.
5. THE `stream-deck-sdk` Dev_Skill references SHALL cover keys only, in line with the keys-only scope in `decisions.md`.
6. WHEN the `stream-deck-sdk` native key size reference is written, THE Task_Plan SHALL include a step that verifies each key size against Elgato's documentation.
7. THE `hook-contract-testing` Dev_Skill SHALL describe the Capture_Tool and the Capture_Hook.
8. THE `judge-run` Dev_Skill SHALL read models from the Judge_Model_List.

### Requirement 24: Capture tool and capture hook

**User Story:** As the maintainer, I want to record real hook payloads only in the demo workspace, so that fixtures can be checked against reality without touching spike data.

#### Acceptance Criteria

1. WHEN the Capture_Tool runs in a Demo_Workspace, THE Capture_Tool SHALL write the received stdin bytes and the hook trigger name to a new file in a capture directory inside that Demo_Workspace.
2. THE Capture_Tool SHALL exit with exit code 0 and print nothing to stdout, so that the captured hook's outcome is unchanged.
3. THE Capture_Hook SHALL ship in a disabled state.
4. WHEN the user enables the Capture_Hook in a Demo_Workspace, THE Capture_Hook SHALL run the Capture_Tool for each trigger the Capture_Hook lists.

### Requirement 25: Spec conventions

**User Story:** As the maintainer, I want spec rules loaded whenever a spec is edited, so that every product spec follows the same quality bar.

#### Acceptance Criteria

1. THE Spec_Steering SHALL declare fileMatch `.kiro/specs/**`.
2. THE Spec_Steering SHALL require EARS acceptance criteria.
3. THE Spec_Steering SHALL require one correctness property for each permission-safety rule.
4. THE Spec_Steering SHALL require the Requirements-First workflow for the bridge, the Design-First workflow for the art engine, and Bugfix specs for real bugs.

### Requirement 26: Hook bridge spec

**User Story:** As the maintainer, I want the first product spec to pin down the permission bridge's safety properties, so that product work starts from verified behavior.

#### Acceptance Criteria

1. THE Hook_Bridge_Spec SHALL contain `requirements.md`, `design.md` and `tasks.md` (amended by user decision, 2026-11-30; originally it excluded `tasks.md`).
2. THE Hook_Bridge_Spec requirements SHALL be consistent with the verified Kiro IDE hook behavior in `decisions.md`.
3. THE Hook_Bridge_Spec design SHALL contain the property: a deck press allows only the request that the deck displayed.
4. THE Hook_Bridge_Spec design SHALL contain the property: a timeout or a disconnect yields no allow decision.
5. THE Hook_Bridge_Spec design SHALL contain the property: hook stdout is either valid decision JSON or empty.
6. THE Hook_Bridge_Spec design SHALL contain the property: Malformed_Stdin results in a pass-through to Kiro's own permission prompt.

### Requirement 27: CI workflow

**User Story:** As the maintainer, I want CI to run the same checks as the hooks, so that every push is verified.

#### Acceptance Criteria

1. WHEN a push or pull request targets `main`, THE CI_Workflow SHALL run typecheck, lint, tests including property tests, and the Boundary_Checker.
2. WHERE the Stream Deck plugin package exists, THE CI_Workflow SHALL run `streamdeck validate`.
3. WHERE the website package exists, THE CI_Workflow SHALL run a Lighthouse budget check.
4. THE CI_Workflow SHALL use the Node version from `.nvmrc` and install dependencies with a frozen lockfile.
5. THE GitHub workflows SHALL declare `permissions` with the minimum scopes each job needs.
6. THE GitHub workflows SHALL reference third-party actions by full commit SHA.
7. WHEN CI runs, THE CI_Workflow SHALL run actionlint on every file under `.github/workflows/`.

### Requirement 28: Kiro review and judge workflows

**User Story:** As the maintainer, I want headless Kiro review and judging in CI, so that pull requests get an agent review and the project gets scored across models.

#### Acceptance Criteria

1. THE Repo SHALL contain the workflows `.github/workflows/kiro-review.yml` and `.github/workflows/kiro-judge.yml`.
2. THE Kiro_CI_Jobs SHALL run `kiro-cli` with `--v3`, `--no-interactive`, `--agent`, `--model` and `--output-format stream-json`.
3. THE Kiro_CI_Jobs SHALL pass `--trust-tools` with read-only tools only.
4. THE `kiro-judge.yml` workflow SHALL run one matrix job per model in the Judge_Model_List.
5. THE Kiro-driven workflows SHALL post results in a step separate from the `kiro-cli` step, and only the posting step SHALL hold write permissions.
6. WHEN the Stream_JSON_Parser receives a stream-json document, THE Stream_JSON_Parser SHALL return the final agent message and the Verdict_Line or Judge_Result it contains.
7. IF the Stream_JSON_Parser receives a line that is not valid JSON, THEN THE Stream_JSON_Parser SHALL skip the line, record a parse warning and continue with the next line.
8. THE Stream_JSON_Parser tests SHALL use committed stream-json fixtures.

### Requirement 29: Judge model list

**User Story:** As the maintainer, I want one list of judge models shared by every judge runner, so that CI, local runs, the skill and Crew score with the same panel.

#### Acceptance Criteria

1. THE Judge_Model_List SHALL contain exactly three model entries, each with a model id and a model family.
2. THE Judge_Model_List SHALL contain three different model families.
3. WHEN the Judge_Model_List is filled, THE Task_Plan SHALL include a step that selects the model ids from the list `kiro-cli` reports at task time.
4. THE `kiro-judge.yml` workflow, the `run-judge.sh` Local_Runner, the `judge-run` Dev_Skill and the Crew judge-and-verify workflow SHALL each read models from the Judge_Model_List.
5. IF the Judge_Model_List has a count other than three or repeats a model family, THEN THE Judge_Model_List validation test SHALL fail and name the problem.

### Requirement 30: Crew, Web and CLI workflows (Task 10, user actions)

**User Story:** As the maintainer, I want real runs on Crew, Kiro Web and the CLI, so that the write-up shows each surface in use.

#### Acceptance Criteria

1. THE Task_Plan SHALL include a User_Action step that runs the Crew Task Runner on one spec.
2. THE Dev_Tooling SHALL contain a Crew judge-and-verify workflow that runs the Judge_Agent for each model in the Judge_Model_List and each package, then runs one agent that merges and verifies the Judge_Results.
3. THE Task_Plan SHALL include a User_Action step that runs `monitor_watch` on a pull request.
4. THE Task_Plan SHALL include a User_Action step that runs one Kiro Web cloud task steered by pull request comments.
5. WHEN a Crew, Web or CLI workflow run completes, THE Task_Plan SHALL include a step that records the run in the Surfaces_Doc.

### Requirement 31: Demo workspace, clean-room test and dogfooding (Task 11, deferred)

**User Story:** As the maintainer, I want to test the extension in a clean workspace and dogfood it only through the public installer, so that the Repo never carries hand-made product hooks.

#### Acceptance Criteria

1. WHEN `tools/kiro/make-demo-workspace.sh` runs, THE script SHALL create a Demo_Workspace at a path outside the Repo directory.
2. IF `tools/kiro/make-demo-workspace.sh` receives a target path inside the Repo directory, THEN THE script SHALL exit with a non-zero exit code without creating files.
3. WHEN the clean-room end-to-end test runs, THE test SHALL install the extension into a new temporary Target_Workspace and verify the installed files.
4. WHEN the public installer exists, THE Task_Plan SHALL include a step that runs the public installer in the Repo and commits the generated `.kiro/hooks/familiar-deck.json`.
5. WHEN CI runs after the generated `.kiro/hooks/familiar-deck.json` is committed, THE CI_Workflow SHALL fail if the committed file differs by any byte from the installer's output.
6. WHILE the public installer does not exist, THE Repo SHALL contain no `.kiro/hooks/familiar-deck.json`.

### Requirement 32: Final gate and write-up (Task 12, deferred)

**User Story:** As the maintainer, I want an automated judge panel and a finished write-up, so that the submission scores well under automated review.

#### Acceptance Criteria

1. WHEN the final gate runs, THE Task_Plan SHALL run the Judge_Panel locally, on Crew, and in CI when `KIRO_API_KEY` is set, each run in a clean session.
2. WHEN the Judge_Panel reports a finding, THE Task_Plan SHALL turn the finding into a Bugfix spec or a task.
3. THE Writeup_Doc SHALL contain one section per write-up question in the Rubric_Doc.
4. THE Writeup_Doc sections SHALL link to the `.kiro/` artifacts and Devlog entries that support each answer.
5. THE Dev_Tooling SHALL contain a blog outline and raw notes for the social post.
6. THE Task_Plan SHALL assign writing the social post to a User_Action step.
7. WHEN the Judge_Panel is re-run after fixes, THE Judge_Panel SHALL score every criterion at or above its score in the previous run.

### Requirement 33: Task plan structure

**User Story:** As the maintainer, I want the task list to keep the agreed order, dependencies and demos, so that each step is reviewable and nothing blocks on missing product code.

#### Acceptance Criteria

1. THE Task_Plan SHALL contain 12 top-level tasks in this order: (1) steering split, boundary steering, skeleton and boundary check; (2) guard hooks and session-context hook; (3) quality hooks and component steering; (4) evidence pipeline; (5) custom agents and subagents; (6) MCP, powers and `.kiroignore`; (7) dev skills; (8) spec conventions and first product spec; (9) GitHub Actions; (10) Crew, Web and CLI workflows; (11) demo workspace, clean-room test and dogfooding switch; (12) final gate and write-up.
2. THE Task_Plan SHALL declare these dependencies: Task 1 none; Tasks 2, 3, 4, 5 and 7 on Task 1; Task 6 on Task 5; Task 8 on Tasks 3 and 7; Task 9 on Tasks 1, 3 and 5; Task 10 on Tasks 5, 8 and 9; Task 11 on the product installer; Task 12 on all other tasks.
3. THE Task_Plan SHALL end each top-level task with a demo step that shows the task's result.
4. THE Task_Plan SHALL mark Tasks 6 and 10 as containing User_Actions.
5. THE Task_Plan SHALL mark Tasks 11 and 12 as deferred until the product installer exists.
