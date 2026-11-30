---
inclusion: always
---

# Tech

## Verified tool versions

| Tool | Version | Checked |
| --- | --- | --- |
| node | v24.21.0 | 2026-11-29 |
| pnpm | 12.8.1 | 2026-11-29 |
| kiro-cli | not installed (checked 2026-11-29) | 2026-11-29 |
| streamdeck | not installed (checked 2026-11-29) | 2026-11-29 |
| gh | 2.102.0 | 2026-11-29 |
| actionlint | not installed (checked 2026-11-29) | 2026-11-29 |

- Node v24.21.0 satisfies `engines.node` `^22.22.3 || ^24.16 || >=26.3`.
- Node v24.21.0 runs `.ts` files through built-in type stripping without flags and without a warning (checked 2026-11-29 with `node <file>.ts`).
- A missing tool must be installed and recorded here before the task that first uses it: `kiro-cli` (tasks 5 and 9), `streamdeck` (tasks 7 and 9), `actionlint` (task 9).
- The user approved continuing with `kiro-cli`, `streamdeck` and `actionlint` not installed until the task that first uses each (recorded 2026-11-29).

## Kiro docs checks

- fileMatch front matter (`inclusion: fileMatch` with a `fileMatchPattern` string or array) checked against https://kiro.dev/docs/steering/ on 2026-11-29.
- The PostFileSave saved-path field is undocumented: https://kiro.dev/docs/hooks/ says the hook receives the saved file path on STDIN but names no field (checked 2026-11-29). Captured 2026-11-30: the field is `file_path` (see "Captured Kiro IDE hook payloads").
- Hook stdin (checked 2026-11-30 against https://kiro.dev/docs/hooks/ and https://kiro.dev/docs/hooks/actions/): a command action "receives session context as JSON on STDIN" and runs in the project root. The docs do not say that Kiro closes stdin after writing, or give a size limit. `timeout` defaults to 60 s, and `0` disables it. So the bridge keeps its own read deadline and size cap, and treats a stalled or oversized stdin as Malformed_Stdin.
- SubagentStop fields at https://kiro.dev/docs/hooks/types/ (checked 2026-11-29): `hook_event_name`, `cwd`, `session_id`, `agent_id`, `agent_name`, `last_assistant_message`.

## Toolchain

Exact package versions live in `package.json` and the pnpm lockfile. Resolve new versions with `pnpm view <pkg> version`; do not guess.

### Workspace

- pnpm workspace with globs `packages/*` and `tools/*`.
- MIT `LICENSE` at the repo root.
- Root `package.json` declares `engines.node` as `^22.22.3 || ^24.16 || >=26.3`.
- `.nvmrc` names one Node version that satisfies `engines.node`.

### TypeScript

- TypeScript is pinned to a `~6.0.x` range in the root `package.json`.
- `tsconfig.base.json` extends `@tsconfig/strictest`.
- `tools/kiro/tsconfig.json` enables `erasableSyntaxOnly` and `allowImportingTsExtensions`.
- Relative imports in `tools/kiro` use explicit `.ts` extensions, for example `import { x } from "./lib/foo.ts"`.
- Hook scripts and dev scripts run as `node tools/kiro/<script>.ts` through Node's built-in type stripping: no build step, no `tsx`.

### ESLint

- `typescript-eslint` is pinned to an exact version (no `^` or `~`).
- `eslint.config.js` uses ESLint 10 `defineConfig`.
- It applies typescript-eslint `strictTypeChecked` and `stylisticTypeChecked` with `parserOptions.projectService: true`.
- It applies `disableTypeChecked` to JavaScript config files.
- It has a `no-restricted-imports` rule for `packages/**` that rejects specifiers resolving into `tools/` or `.kiro/`.
- `eslint-config-prettier` is the last entry.
- The lint script runs ESLint with `--max-warnings 0`.

### Tests

- Vitest with `@fast-check/vitest` and `fast-check`.
- The setup file calls `fc.configureGlobal` with a fixed seed, so property tests are reproducible in hooks and CI.
- Always run Vitest as `vitest --run`. Never use watch mode in scripts, hooks or workflows.

## Formatting and lint

Versions resolved with `pnpm view <pkg> version` on 2026-11-29. Each plugin's `peerDependencies` accepts ESLint 10 (checked in `node_modules` after install).

### Packages (root `package.json`)

| Package | Version | Role |
| --- | --- | --- |
| `prettier` | 3.10.1 (exact) | Formatter |
| `eslint` | 10.16.0 | Linter |
| `@eslint/js` | 10.0.1 | `recommended` base |
| `typescript-eslint` | 8.74.0 (exact) | `strictTypeChecked`, `stylisticTypeChecked`, `max-params`, `ban-ts-comment` |
| `eslint-plugin-sonarjs` | 4.2.3 | `recommended` config, cognitive complexity |
| `eslint-plugin-unicorn` | 80.0.0 | `unopinionated` config |
| `eslint-plugin-import-x` | 4.18.1 | Import hygiene rules, `createNodeResolver` |
| `@eslint-community/eslint-plugin-eslint-comments` | 4.8.1 | Rules for `eslint-disable` comments |
| `eslint-config-prettier` | 10.1.9 | Last config entry; turns off rules that conflict with Prettier |

### Prettier

- `.prettierrc.json` sets every option explicitly: `printWidth` 100, `tabWidth` 2, no tabs, `semi` true, `singleQuote` false (double quotes, as in the existing code and JSON), `quoteProps` "as-needed", `trailingComma` "all", `bracketSpacing` true, `objectWrap` "collapse", `arrowParens` "always", `endOfLine` "lf", `proseWrap` "preserve", `experimentalTernaries` false, `experimentalOperatorPosition` "end".
- `.prettierignore` skips `.kiro/` (steering bullets and task titles stay byte-exact), `tools/kiro/fixtures/`, `pnpm-lock.yaml`, `node_modules/`, `dist/`, `build/`, `coverage/`, `*.tsbuildinfo`, `semantic-review/`, `.kiroween/` and `preliminary-research/`.
- Scripts: `pnpm format` (`prettier --write .`) and `pnpm format:check` (`prettier --check .`).

### Code_Quality_Rules (all `error`, all linted files)

- `max-depth` 3.
- `max-nested-callbacks` 3.
- `complexity` 10 (ESLint default is 20).
- `sonarjs/cognitive-complexity` 10 (Sonar default is 15).
- `max-lines-per-function` 50, with `skipBlankLines`, `skipComments` and `IIFEs`.
- `max-statements` 15.
- `no-nested-ternary`. This is the only nested-ternary rule: `sonarjs/no-nested-conditional` is off, and `eslint-config-prettier` turns off `unicorn/no-nested-ternary`.
- `@typescript-eslint/max-params` 2, with core `max-params` off. A function with 3 or more inputs takes a named options object.
- `unicorn/consistent-function-scoping` is on. `unicorn/prefer-ternary` is off because it rewrites guard clauses into ternaries.
- `import-x` rules: `first`, `newline-after-import`, `no-cycle`, `no-duplicates`, `no-extraneous-dependencies`, `no-mutable-exports`, `no-self-import` and `no-useless-path-segments`.

### Anti-silencing

- `linterOptions.reportUnusedDisableDirectives` and `reportUnusedInlineConfigs` are `"error"`. They replace eslint-comments `no-unused-disable`, which is deprecated and depends on a hack around ESLint internals.
- eslint-comments rules: `recommended` (includes `no-unlimited-disable`), `disable-enable-pair` without whole-file disables, `require-description`, and `no-use` that allows only `eslint-disable-next-line` and `eslint-disable-line`.
- `no-restricted-disable` blocks inline disables of the Code_Quality_Rules, `ban-ts-comment`, `local/one-line-comments` and every eslint-comments rule.
- `@typescript-eslint/ban-ts-comment`: `@ts-ignore` and `@ts-nocheck` are banned, and `@ts-expect-error` needs a description of at least 10 characters.

### Comment_Rule

- `local/one-line-comments` lives in `tools/kiro/eslint-rules/one-line-comments.ts` and is registered through the local plugin in `tools/kiro/eslint-rules/index.ts`.
- It reports any block comment that spans more than one line, and any comment-only `//` line directly below another comment-only `//` line. Trailing comments after code are allowed. Message: "Comments must be one line."
- `eslint.config.js` imports the plugin as a `.ts` file. Node v24.21.0 type stripping loads it with no loader and no build step (verified: `pnpm lint` runs it).
- It applies to all linted code. `tools/kiro/fixtures/` is in `globalIgnores`, so fixtures are never linted.
- `RuleTester` tests are in `tools/kiro/eslint-rules/one-line-comments.test.ts`. They run under `vitest --run` through `RuleTester.describe` and `RuleTester.it`.

### Test-file relaxations

- None. Test files follow the same limits. Add a relaxation only for a specific rule and glob, and record it here with the reason.

### Sources

- Prettier options: https://prettier.io/docs/options
- ESLint core rules: https://eslint.org/docs/latest/rules/complexity, https://eslint.org/docs/latest/rules/max-depth, https://eslint.org/docs/latest/rules/max-nested-callbacks, https://eslint.org/docs/latest/rules/max-lines-per-function, https://eslint.org/docs/latest/rules/max-statements, https://eslint.org/docs/latest/rules/no-nested-ternary
- Unused disable directives: https://eslint.org/docs/latest/use/configure/configuration-files#configuring-linter-options
- Custom rules and `RuleTester`: https://eslint.org/docs/latest/extend/custom-rules, https://eslint.org/docs/latest/integrate/nodejs-api#ruletester
- typescript-eslint: https://typescript-eslint.io/rules/max-params/, https://typescript-eslint.io/rules/ban-ts-comment/
- SonarJS cognitive complexity (S3776): https://sonarsource.github.io/rspec/#/rspec/S3776/javascript
- unicorn configs: https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config
- import-x: https://github.com/un-ts/eslint-plugin-import-x
- eslint-comments: https://eslint-community.github.io/eslint-plugin-eslint-comments/rules/no-unused-disable.html
- eslint-config-prettier: https://github.com/prettier/eslint-config-prettier

## Write tools for PreToolUse

Checked 2026-11-29 against https://kiro.dev/docs/hooks/, https://kiro.dev/docs/hooks/types/, https://kiro.dev/docs/hooks/actions/, https://kiro.dev/docs/cli/v3/hooks-migration/ and https://kiro.dev/docs/reference/built-in-tools/.

- Matcher: `"write"`, the built-in category. https://kiro.dev/docs/hooks/types/ says it matches all built-in file write tools.
- Kiro IDE: the docs list no tool IDs for the `write` category. Undocumented; to capture with the Capture_Tool (task 7.3) in a Demo_Workspace.
- CLI V2 harness: `write` covers `fs_write` and `code` (hooks-migration table, which uses V2 names).
- CLI V1 harness: `write` is an alias for one tool. The built-in tools reference names it `write`, with aliases `fs_write` and `fsWrite`.
- CLI V3 harness: accepts the `write` group, but the docs list no V3 tool IDs for it.
- `tool_tags` (for example `["write", "@builtin"]`) is sent only by the V2 harness. V1 and V3 do not send it, and the IDE payload does not mention it, so the guard must not depend on it.
- `tool_input` field names for the target path, full content, appended text and string-replace edit: undocumented for every write tool on every surface; to capture with the Capture_Tool (task 7.3) in a Demo_Workspace.
- The only documented built-in `tool_input` is the PermissionRequest example: tool `read_file` with field `path`.
- `tool_input` is the tool's complete argument object: a PreToolUse hook's `updatedInput` replaces the complete input object (https://kiro.dev/docs/hooks/types/).
- Not documented as write tools, so outside the `write` category: `shell` commands that write files, and MCP tools.
- JSON hook files: https://kiro.dev/docs/hooks/ says `matcher` takes a tool selector (tool ID, category tag, `@mcp`, `@<server>` or wildcard) or a regex against the tool ID, so `"write"` is a valid category matcher in `.kiro/hooks/*.json`.
- Open question: https://kiro.dev/docs/hooks/types/ says the IDE editor checks each entry as a regex against tool IDs, so a plain `write` may also match any tool ID that contains `write`. Whether a JSON file applies the category, the regex or both is not documented, so the guard must ignore tools that are not write tools.
- Observed, not documented: this agent session's own tool schemas (2026-11-29) include `fs_write` (`path`, `text`), `fs_append` (`path`, `text`) and `str_replace` (`path`, `oldStr`, `newStr`, `replace_all`), and `smart_relocate` and `semantic_rename` also change files. Whether the `write` category covers them and whether hook `tool_input` uses these names is unverified.
- Captured 2026-11-30 (Kiro IDE): `fs_write` hook `tool_input` is `{ path, text }` with an absolute `path`. `fs_append` and `str_replace` were not exercised, so their hook field names are still unverified.

## Captured Kiro IDE hook payloads (2026-11-30)

Captured with `capture-event.ts` in a Demo_Workspace outside the repo, in two Kiro IDE sessions on 2026-11-30 (47 events, all valid JSON). Observed behavior, not documentation. The capture files stay in the Demo_Workspace.

- Every event has `session_id`, `hook_event_name` and `cwd` (absolute). SessionStart and Stop have nothing else.
- UserPromptSubmit adds `prompt`.
- PreToolUse: adds `tool_name` and `tool_input`. Tools seen: `execute_bash` (`command`, `description`, `cwd`, `run_in_background`, `timeout`), `fs_write` (`path`, `text`), `read_file` (`path`, `offset`, `limit`).
- PostToolUse: the PreToolUse fields plus `tool_response`, a string. For `execute_bash` it reads `Output:\n…\n\nExit Code: <n>`.
- PostFileSave: adds `file_path` (absolute). It fired for each `fs_write`, between the PreToolUse and the PostToolUse.
- PermissionRequest example:

```json
{
  "session_id": "sess_…",
  "hook_event_name": "PermissionRequest",
  "cwd": "<workspace>",
  "tool_name": "execute_bash",
  "tool_input": { "command": "cat hello.txt", "description": "…", "cwd": "<workspace>", "run_in_background": false, "timeout": 20000 },
  "permission": { "capability": "shell", "resource": "cat hello.txt", "command": "cat hello.txt" }
}
```

- PermissionRequest fired 58 to 114 ms after the PreToolUse of the same call, and only for `execute_bash`. `fs_write` and `read_file` inside the workspace were allowed without one.
- PermissionRequest carries no request ID or tool-use ID. To match it with its PostToolUse, use `session_id`, `tool_name` and `tool_input`.
- `tool_input` in PermissionRequest omits keys whose value is `null`: PreToolUse and PostToolUse send `"timeout": null`, PermissionRequest leaves `timeout` out. A non-null `timeout` appears in all three. Ignore `null`-valued keys when comparing.
- Two PreToolUse events (`fs_write` and `execute_bash`) arrived in the same millisecond, so one session can have tool calls in flight in parallel.
- A shell command that hits the tool timeout ends with PostToolUse `tool_response` `…Command timed out after 120000ms\n\nExit Code: -1`. `Exit Code: -1` alone therefore does not mean the user pressed Cancel.
- SubagentStop: the IDE saved the demo's SubagentStop hook entry with `"trigger": "Stop"`, and its captures are ordinary Stop events. No SubagentStop event was seen in the IDE.
- Not captured yet: PreCompact, PostCompact, PostTaskExec, a Cancel during a PermissionRequest hook, `fs_append` and `str_replace`.

## Custom agents

Checked 2026-11-29 against https://kiro.dev/docs/custom-agents/, https://kiro.dev/docs/custom-agents/creating/, https://kiro.dev/docs/custom-agents/configuration-reference/, https://kiro.dev/docs/custom-agents/subagents/, https://kiro.dev/docs/ide/whats-new-v1/agent-config/, https://kiro.dev/docs/tools/, https://kiro.dev/docs/permissions/, https://kiro.dev/docs/ide/chat/slash-commands/, https://kiro.dev/docs/reference/cli-commands/, https://kiro.dev/docs/cli/headless/ and https://kiro.dev/docs/crew/capabilities/agents/. Docs only: `kiro-cli` is not installed, so nothing here was run.

### File format

- Location: `.kiro/agents/` (workspace) or `~/.kiro/agents/` (global), one file per agent, `.md` or `.json`. Both formats take the same fields and may be mixed in one workspace.
- The filename without extension is the agent name and the IDE slash command (`reviewer.md` gives `/reviewer`). `name` is optional.
- Markdown: YAML front matter holds the fields and the body is the system prompt. `prompt` is used only in JSON (inline text or a `file://` path relative to the agent file's directory).
- Current fields (IDE 1.0, CLI V3): `name`, `description`, `prompt`, `model`, `tools`, `excludedTools`, `mcpServers`, `includeMcpJson`, `includePowers`, `resources`, `permissions`, `welcomeMessage`, `hooks`.
- `hooks` is CLI-only, and the IDE ignores any agent file that contains it (agent-config page). Agent files in this repo carry no `hooks`; hooks stay in `.kiro/hooks/*.json`.
- CLI 2.x fields `allowedTools`, `toolsSettings`, `toolAliases` and `keyboardShortcut` are not in the V3 schema. CLI V3 skips a JSON profile that has `allowedTools` or `toolsSettings` without a `permissions` block. Do not use them.
- `description` is what the main agent uses to pick a sub-agent automatically.
- Kiro always asks before writing files under `.kiro/agents/`; no allow rule removes that prompt (permissions page, Kiro-scope invariants).
- Kiro does not load workspace custom agents until the workspace is trusted.

Minimal read-only agent:

```markdown
---
name: reviewer
description: Read-only code reviewer for local and PR diffs
tools: ["read"]
resources:
  - file://.kiro/steering/**/*.md
permissions:
  rules:
    - capability: fs_read
      effect: allow
    - capability: fs_write
      effect: deny
---

You review the diff and end with exactly one verdict line.
```

### `resources`

- `file://` entries load files into context at agent start. `skill://` entries load skill name and description at start and the body on demand. A `{ "type": "knowledgeBase", ... }` object adds a searchable index.
- Globs are documented: the configuration reference example lists `file://.kiro/steering/**/*.md` itself. Relative `file://` resource paths resolve from the workspace root (agent-config page).
- Limits (IDE 1.4.86+, CLI 3.1.0+): at most 32 `file://` files and 100,000 characters in total, 50,000 characters per file (cut with a marker), and a file over 1 MiB is skipped. On 2026-11-29 `.kiro/steering/` held 13 files and 35,676 characters.
- Whether a `file://` resource honours steering `inclusion` front matter is undocumented. Assume the glob loads every matched steering file in full, including fileMatch and manual ones.
- Custom agents also inherit the default resources (steering, skills, `AGENTS.md`) unless the CLI setting `chat.disableInheritingDefaultResources` is `true`.
- A sub-agent that declares its own `file://` resources loads them instead of the parent's `file://` resources; one that declares none inherits the parent's.

### `tools`

- `tools` decides which tools the agent sees. `excludedTools` removes tools even when `tools` allows them and accepts categories (`["web"]`).
- Selectors: category tags `read`, `write`, `shell`, `web`, `subagent`; direct tool IDs; `@<server>` for every tool of an MCP server; `@<server>/<tool>` for one MCP tool; `subagent/<name>` for one dispatchable agent; `@builtin` (all built-ins), `@mcp` (all MCP tools) and `*` (everything).
- Category membership from https://kiro.dev/docs/tools/, which says "commonly includes", so it is not a fixed list:
  - `read`: `read_file`, `list_directory`, `file_search`, `grep_search`, `code`, `introspect`.
  - `write`: `fs_write`, `fs_append`, `str_replace`, `delete_file`, `code`.
  - `shell`: `execute_bash` or `execute_pwsh`; the IDE may add `control_bash_process`, `get_process_output` and `list_processes`.
  - `web`: `web_fetch`, `remote_web_search` (displayed as `web_search`).
- `code` (CLI only) is in both `read` and `write` and can rewrite code. Which permission capability its rewrites check is undocumented, so a read-only agent also sets `excludedTools: ["code"]`.
- `knowledge` and `invoke_sub_agent` have no category tag. `@builtin` and `*` include `invoke_sub_agent`, which can start any agent, so least-privilege agents never use `@builtin` or `*`.
- Role selectors: read-only `["read"]`; read plus web search and fetch `["read", "web"]`; read plus one MCP server `["read", "@<server>"]`, where `<server>` is the key in the agent's `mcpServers` or in `mcp.json` (with `includeMcpJson: true`).

### `permissions.rules`

- `permissions` decides what visible tools may do. Each rule has `capability`, an optional `match` list, an optional `exclude` list and `effect` (`allow`, `ask` or `deny`).
- Capabilities: `fs_read`, `fs_write`, `shell`, `web_fetch`, `web_search`, `mcp`, `subagent`, `skill`, `power`, `context`, `diagnostics`, `sandbox_network`, plus meta-capabilities `all`, `builtin` and `filesystem`. These names differ from `tools` selectors (`read` versus `fs_read`).
- A rule without `match` covers every call of that capability (documented example: `capability: fs_read, effect: allow`).
- `match` syntax: file capabilities take globs (`*`, `**`, `{a,b}`, `[abc]`); shell, web and MCP take `*` for any sequence, with no `**` or `?`. MCP patterns use `server/tool` without `@`, for example `match: ["<server>/*"]`.
- Deny-overrides across all scopes (Kiro, administration, user, workspace, agent, session): deny > ask > allow. No scope outranks another.
- Shell commands are split at `;`, `&&`, `||` and `|`, and each part is checked on its own. IDE 1.4.51+ and CLI V3 block bash commands they cannot parse.
- Calls no rule covers ask for approval (default policy), except workspace reads and common read-only `git` and system-info commands, which are allowed by default.

### Limiting shell to specific commands

Mechanism for the release agent: `shell` in `tools`, an allow rule for the permitted commands, and a deny rule for everything else. A plain deny on `*` would also block the allowed commands, because deny beats allow, so the deny rule uses `exclude`:

```yaml
permissions:
  rules:
    - capability: shell
      match: ["streamdeck validate*", "streamdeck pack*"]
      effect: allow
    - capability: shell
      match: ["*"]
      exclude: ["streamdeck validate*", "streamdeck pack*"]
      effect: deny
```

- Without the deny rule, other commands are not blocked; they fall through to an approval prompt.
- The docs show `exclude` only on allow rules. They describe it as a general rule property, but a deny rule with `exclude` is not shown. Verify in a Demo_Workspace before relying on it.
- Whether `"streamdeck validate *"` (with a space) matches a bare `streamdeck validate` is undocumented, so the patterns above omit the space. Side effect: `streamdeck validatex` would also match.

### Invocation

- IDE: pick the agent in the agent picker in the chat pane header, or type `/<agent-name>` (slash-commands page).
- IDE, CLI, Web and Mobile, as a sub-agent through `invoke_sub_agent`: the main agent picks one by `description`, or the user names it ("Use the reviewer agent to review src/"). Naming an unknown agent fails instead of falling back to the default agent.
- A sub-agent shares steering, MCP servers, workspace files, spec state and hook triggers with the main agent. It has its own conversation history, context window and permissions.
- A custom parent agent needs `subagent` or `subagent/<name>` in `tools` to start sub-agents. A `subagent` allow rule only skips the prompt to start one.
- Sub-agent permissions (IDE and CLI V3): each tool call is checked against the parent session's policy and the agent's own rules, and the stricter result wins. When the parent session has no rule for a call, Kiro prompts even if the agent's own rules allow it. An agent's allow rules take effect alone only when it runs top-level, for example `kiro-cli chat --agent <name>`.
- CLI: `kiro-cli chat --agent <name> [INPUT]` (`--agent` is also a root argument). `kiro-cli agent list` lists agents, `kiro-cli agent validate --path <file>` validates one, and `kiro-cli agent set-default <name>` sets the default. Headless V3 runs without `--agent` use the `chat.defaultAgent` setting, then the built-in default. With `--agent`, the agent selects the session mode and `--mode` is ignored.
- CLI headless: a call that needs approval is denied ("tool permission approval is not supported in non-interactive mode"). Pre-approve with the agent's own allow rules (top-level agent), `--trust-tools=<ids>` or `--trust-all-tools`; deny rules still apply.
- CLI V3 interactive asks "Trust this workspace?" before loading workspace agents. `--no-interactive` runs are not gated; `--trust-workspace` (2.34+) trusts the folder for one launch.
- Web: custom agents committed to `.kiro/agents/` can run as sub-agents. Mobile sessions use the same agents as Web. Web ignores `permissions.yaml` and runs in a cloud sandbox.
- Crew: agents are managed in Customize → Agents, or as JSON files under `~/.kiro/agents/`. The documented example uses `model: "auto"` and V2-style tool names (`"tools": ["fs_read", "grep"]`). Crew's default permission mode, Automatic, runs tool calls that pass the deny, governance and sandbox gates without a prompt.

### Undocumented

- Whether Crew reads workspace `.kiro/agents/`, Markdown agent files, `resources` or `permissions.rules`.
- Whether `file://` resources honour steering `inclusion` front matter.
- Whether `exclude` works on a deny rule, and whether `"cmd *"` matches `cmd` with no arguments.
- Which capability `code` rewrites are checked against.
- Fixed membership of the `read`, `write`, `shell` and `web` categories on each surface.

## Stop hooks, confirmCommand and compaction

Checked 2026-11-29 against https://kiro.dev/docs/hooks/, https://kiro.dev/docs/hooks/types/, https://kiro.dev/docs/hooks/actions/, https://kiro.dev/docs/hooks/management/, https://kiro.dev/docs/hooks/troubleshooting/, https://kiro.dev/docs/hooks/best-practices/, https://kiro.dev/docs/hooks/examples/, https://kiro.dev/docs/ide/whats-new-v1/hooks/, https://kiro.dev/docs/cli/v3/hooks-migration/, https://kiro.dev/docs/compaction/ and https://kiro.dev/changelog/ide/1-4-121/. Docs only: nothing here was run.

### confirm and confirmCommand

- `confirm` is documented only for a Stop hook with a command action. It holds `question` and `options`; each option has `id`, `label` and `run`. The hook's command runs only when the chosen option has `run: true`.
- `confirmCommand` (inside `confirm`) runs before the prompt appears, and its stdout is read as JSON.
- `{"skip": true}` suppresses the prompt and skips the hook for this turn.
- `{"question": "...", "options": [...]}` replaces the static question and options.
- A non-zero exit, a timeout or invalid JSON falls back to the static question and options.
- Exit 0 with empty stdout is not named in the docs. Empty stdout is not valid JSON, so it should take the fallback and show the static question, but that is inferred. The documented way to show the prompt is to print the question object with the same question and options as the static `confirm`.
- Undocumented: whether `confirmCommand` receives the event JSON on stdin, which timeout applies to it, whether it runs in the project root, what happens when nobody answers the prompt, and which surfaces support `confirm` (the page has no availability table for it).

### Stop exit codes

- Exit 0 adds stdout to the agent's context. Any other exit code sends stderr to the agent and flags a hook error (actions page).
- Stop cannot block (IDE 1.0 trigger table).

### Several Stop hooks

- Documented: one file may define several hooks, every file in `.kiro/hooks/` activates automatically, and in CLI V3 global and workspace hooks "run alongside each other".
- Undocumented: the order of hooks across files, the order within one file's `hooks` array, and whether matching hooks run one after another or in parallel. The IDE 1.0 page, management, troubleshooting and best-practices pages say nothing about order.
- The only documented rule for several hooks on one event is for PermissionRequest (a deny or exit 2 from any hook wins over allow). There is none for Stop.
- Undocumented: whether one Stop hook's output or file writes are visible to another Stop hook in the same turn, and whether a pending `confirm` prompt delays the other Stop hooks. The filesystem is the only shared channel, and with no defined order it is a race.
- Consequence: the Note_Gate cannot tell from the Devlog whether the Devlog_Hook already wrote this turn's entry, so Finished_Spec_Task (Requirement 18) cannot be computed from the Devlog. This must be resolved with the user before task 4.6.

### PreCompact

- Surfaces: IDE 1.4.121+ (Hook editor, Compaction Hooks group, "Pre Compaction") and CLI V3 3.1.0+. Not CLI 2.x, Web or Mobile. No matcher.
- The JSON trigger name `PreCompact` is documented for CLI V3; the IDE docs name only the editor label. Observed, not documented: this agent session's `createHook` tool (2026-11-29) lists `PreCompact` and `PostCompact` as trigger names.
- IDE compaction is automatic only (no `/compact`) and runs when the session nears the model's context limit. CLI V3 compacts on `/compact`, automatic summarization, context-overflow recovery and model handoff.
- Exit 0: compaction continues. IDE: stdout goes to the summarizer as guidance. CLI V3: stdout is added to the agent's context, up to 3,000 characters.
- Exit 2: cancels the compaction. IDE: stderr is reported as the reason, and the turn continues without compacting unless the context is nearly full. CLI V3: the conversation stays as it is.
- Undocumented: what other non-zero exit codes do to compaction, and any PreCompact stdin fields beyond `hook_event_name`, `cwd` and `session_id`.

### PostCompact

- Surfaces: IDE 1.4.121+ ("Post Compaction") and CLI V3 3.1.0+. No matcher.
- Runs after the summary has replaced the older history. The hook's output is added to the conversation. It cannot undo the compaction or change the summary.
- CLI V3 stdin adds `summary` (up to 3,000 characters) and `summary_path` (file with the full summary). IDE stdin fields are undocumented, so hooks must not depend on `summary` in the IDE.
- Undocumented: PostCompact-specific exit-code handling. Under the general actions rule (exit 0 adds stdout; other codes send stderr as a hook error), Requirement 17.3 (exit 0, no stdout) adds nothing to the conversation.

## Kiro skills

Checked 2026-11-29 against https://kiro.dev/docs/skills/ and the Agent Skills specification it links, https://agentskills.io/specification. Docs only.

- Location: `.kiro/skills/<name>/SKILL.md` (workspace; IDE, CLI, Web and Mobile) or `~/.kiro/skills/<name>/SKILL.md` (global; IDE and CLI). A workspace skill wins over a global skill with the same name.
- Layout: `SKILL.md` is required; `scripts/`, `references/` and `assets/` are optional.
- `SKILL.md` is YAML front matter followed by Markdown instructions.
- Required front matter: `name` and `description`.
  - `name`: must match the folder name; lowercase letters, digits and hyphens, at most 64 characters. The spec adds: no leading or trailing hyphen and no `--`.
  - `description`: what the skill does and when to use it, at most 1024 characters. Kiro matches requests against it.
- Optional front matter on the Kiro page: `license`, `compatibility` (spec: at most 500 characters) and `metadata` (string-to-string map). The spec also lists an experimental `allowed-tools`; the Kiro page does not, so Dev_Skills do not use it.
- Loading (progressive disclosure): at startup Kiro loads only `name` and `description`; on activation it loads the whole `SKILL.md`; it loads reference files "only when the instructions direct it to".
- Activation: automatically when a request matches `description`, or with the slash command `/<name>`. Text after the slash command is passed as extra context; `$ARGUMENTS` and `${N}` substitution is CLI-only.
- `references/`: name each file in `SKILL.md` by its path relative to the skill root (for example `references/manifest.md`). The spec says to keep references one level deep from `SKILL.md`.
- `scripts/`: the Kiro page recommends scripts for deterministic tasks and says Kiro loads them "as needed". It documents no special run mechanism, so the agent runs a script with its shell tool and normal shell permissions apply (inferred).
- Size: the spec recommends a `SKILL.md` under 500 lines; Requirement 23.2 sets 100 lines for Dev_Skills. IDE 1.4.178+ loads a skill of 30,000 characters or more in full when there is room.
- Custom agents: the skills troubleshooting table says to add `skill://` URIs (for example `skill://.kiro/skills/*/SKILL.md`) to an agent's `resources` when the agent is missing skills.
- Validation: the spec names `skills-ref validate <dir>` (https://github.com/agentskills/agentskills/tree/main/skills-ref). Not installed or run here.

## Stream Deck SDK (keys only)

Checked 2026-11-29 against the Elgato pages below. Docs only: `streamdeck` is not installed and no hardware was used. `pnpm view` on 2026-11-29: `@elgato/streamdeck` 3.0.6, `@elgato/cli` 1.10.5.

Sources:

- Manifest: https://docs.elgato.com/streamdeck/sdk/references/manifest
- Actions: https://docs.elgato.com/streamdeck/sdk/guides/actions
- Keys: https://docs.elgato.com/streamdeck/sdk/guides/keys
- Devices: https://docs.elgato.com/streamdeck/sdk/guides/devices
- Icon packs: https://docs.elgato.com/stream-deck/icons/getting-started/
- HID API (native key sizes): https://docs.elgato.com/streamdeck/hid/stream-deck-classic/, https://docs.elgato.com/streamdeck/hid/mini/, https://docs.elgato.com/streamdeck/hid/stream-deck-xl/, https://docs.elgato.com/streamdeck/hid/stream-deck-plus/, https://docs.elgato.com/streamdeck/hid/stream-deck-plus-xl/, https://docs.elgato.com/streamdeck/hid/stream-deck-neo/
- CLI: https://docs.elgato.com/streamdeck/cli/intro, https://docs.elgato.com/streamdeck/cli/commands/create/, https://docs.elgato.com/streamdeck/cli/commands/link, https://docs.elgato.com/streamdeck/cli/commands/restart/, https://docs.elgato.com/streamdeck/cli/commands/validate, https://docs.elgato.com/streamdeck/cli/commands/pack/

Scope: keys only (`decisions.md`). The manifest's `Encoder` object and the `Controllers` values `Encoder` and `Neo` exist but are out of scope.

### Manifest fields for keys

- JSON schema: `"$schema": "https://schemas.elgato.com/streamdeck/plugins/manifest.json"`.
- Required top level: `Actions`, `Author`, `CodePath`, `Description`, `Icon`, `Name`, `OS`, `SDKVersion`, `Software`, `UUID`, `Version`.
  - `UUID`: reverse-DNS, only `a-z`, `0-9`, `-` and `.`.
  - `Version`: `{major}.{minor}.{patch}.{build}`.
  - `SDKVersion`: `2` or `3`; Elgato recommends 3.
  - `OS`: one or two entries of `{ Platform: "mac" | "windows", MinimumVersion }`.
  - `Software.MinimumVersion`: one of `"6.4"` to `"7.6"`.
  - `Icon`: PNG, 256 × 256 and 512 × 512 (@2x).
- Optional, relevant here: `Nodejs.Version` (`"20"` or `"24"`), `Nodejs.Debug`, `Category`, `CategoryIcon` (28 × 28 and 56 × 56), `PropertyInspectorPath`, `URL`, `SupportURL`.
- Image paths (`Icon`, `CategoryIcon`, state `Image`) omit the file extension; `CodePath` and `PropertyInspectorPath` include it.
- Action, required: `Icon` (PNG or SVG, 20 × 20 and 40 × 40, white on transparent), `Name`, `States`, `UUID`.
  - Action `UUID` must be prefixed with the plugin `UUID` and must never change after publishing, or users lose the action from their layouts.
- Action, optional: `Controllers` (`["Keypad"]` for keys), `DisableAutomaticStates`, `DisableCaching`, `Tooltip`, `UserTitleEnabled`, `VisibleInActionsList`, `SupportedInMultiActions`, `SupportedInKeyLogicActions` (Stream Deck 7.0+), `PropertyInspectorPath`, `OS`.
  - The default for an omitted `Controllers` is not stated on the manifest page; set `["Keypad"]` explicitly.
- State: `Image` is required (GIF, PNG or SVG, 72 × 72 and 144 × 144 @2x). Optional: `MultiActionImage`, `Name`, `Title`, `ShowTitle`, `TitleAlignment` (`top`, `middle`, `bottom`), `TitleColor`, `FontFamily`, `FontSize`, `FontStyle`, `FontUnderline`.
- At most two states are fully supported. With two states, a key press toggles the state unless `DisableAutomaticStates` is `true`.

### Action definition and key events (`@elgato/streamdeck`)

- An action has two parts: its metadata in the manifest, and a class that extends `SingletonAction`, decorated with `@action({ UUID })`.
- The entry file calls `streamDeck.actions.registerAction(new MyAction())` for every action, then `streamDeck.connect()` last.
- Key events, as overridable methods:
  - `onKeyDown(ev: KeyDownEvent)`: key pressed. The payload has `settings`, and `isInMultiAction` with `userDesiredState`.
  - `onKeyUp(ev: KeyUpEvent)`: key released.
  - `onWillAppear(ev: WillAppearEvent)`: the action appears after navigation to a page, profile or folder, and at startup when it is on the front page.
  - `onWillDisappear(ev: WillDisappearEvent)`: the action leaves the canvas through navigation.
- `onWillAppear` and `onWillDisappear` fire for every action type, so check `ev.action.isKey()` before calling key-only commands.
- Other action events: `onDidReceiveSettings`, `onPropertyInspectorDidAppear`, `onPropertyInspectorDidDisappear`, `onSendToPlugin`, `onTitleParametersDidChange`, `onDidReceiveResources`.
- `setImage(image?, options?)`: a file path inside the plugin folder, a base64 data URL with its MIME type, or an SVG data URL (`data:image/svg+xml,…`).
  - Formats: SVG (recommended), JPEG, PNG and WEBP.
  - `setImage` does not support animated formats such as GIF. Animation therefore means repeated `setImage` calls (inferred).
  - Options: `target` (`Target.Hardware`, `Target.Software` or `Target.HardwareAndSoftware`) and `state` (0 or 1). `undefined` restores the manifest image.
- `setTitle(title?, options?)`: same `target` and `state` options; `undefined` restores the manifest title.
- `setImage` and `setTitle` take effect only while the user has not set a custom image or title. Precedence: user value, then runtime `setImage`/`setTitle`, then manifest default.
- `setState(state)`: 0 or 1, only for actions with more than one state.
- `showOk()` and `showAlert()` show temporary feedback on the key.
- Devices: `streamDeck.devices` lists `{ id, isConnected, name, size, type }`, with `onDeviceDidConnect`, `onDeviceDidDisconnect` and `onDeviceDidChange` (Stream Deck 7.0+).

### Native key image size per device

`DeviceType` is the SDK enum from the devices page. Native sizes come from Elgato's HID API pages (the image a host uploads to one key over USB).

| Device | `DeviceType` | Display keys | Native key image | Source |
| --- | --- | --- | --- | --- |
| Stream Deck 2019, MK.2, MK.2 Scissor Keys, 15-Key Module | 0 | 15 | 72 × 72 px | https://docs.elgato.com/streamdeck/hid/stream-deck-classic/ |
| Original Stream Deck (2017, PID 0x0060) | 0 | 15 | Not documented (its protocol is "documented in the future") | https://docs.elgato.com/streamdeck/hid/stream-deck-classic/ |
| Stream Deck Mini, Mini 2022, Mini Discord, 6-Key Module | 1 | 6 | 80 × 80 px | https://docs.elgato.com/streamdeck/hid/mini/ |
| Stream Deck XL, XL 2022, 32-Key Module | 2 | 32 | 96 × 96 px | https://docs.elgato.com/streamdeck/hid/stream-deck-xl/ |
| Stream Deck Mobile | 3 | Up to 64, layout set by the user | Not documented | https://docs.elgato.com/streamdeck/sdk/guides/devices |
| Stream Deck Pedal | 5 | None (3 pedals, no display) | Not applicable | https://docs.elgato.com/streamdeck/sdk/guides/devices |
| Stream Deck + | 7 | 8 | 120 × 120 px | https://docs.elgato.com/streamdeck/hid/stream-deck-plus/ |
| Stream Deck Neo | 9 | 8 | 96 × 96 px | https://docs.elgato.com/streamdeck/hid/stream-deck-neo/ |
| Stream Deck Studio | 10 | 32 | Not documented | https://docs.elgato.com/streamdeck/sdk/guides/devices |
| Virtual Stream Deck | 11 | Not documented | Not documented | https://docs.elgato.com/streamdeck/sdk/guides/devices |
| Corsair Galleon 100 SD | 12 | 12 | Not documented | https://docs.elgato.com/streamdeck/sdk/guides/devices |
| Stream Deck + XL | 13 | 36 | 112 × 112 px | https://docs.elgato.com/streamdeck/hid/stream-deck-plus-xl/ |

- Corsair G-Keys (4), Corsair Voyager (6) and SCUF Controller (8) have macro or capacitive keys with no LCD, per the devices page.
- 144 px: the SDK asks for manifest key images at 72 × 72 and 144 × 144 (@2x), and the icon-pack page asks for 144 × 144 and says Stream Deck scales images automatically. Elgato documents 144 × 144 as an image size for all devices, not as any device's native size.
- No documented native key size is larger than 144 px (largest: Stream Deck + at 120 × 120), so rendering at native size never conflicts with "never downscale from 144 px".
- Open question: the native sizes come from the HID API, not the plugin SDK. The SDK pages do not say whether the Stream Deck app shows a native-size `setImage` image pixel for pixel or rescales it.
- Elgato support and quick-start pages give icon recommendations (72 × 72 or 144 × 144) that are not native sizes; do not use them for the key-size table.

### Elgato CLI (`@elgato/cli`)

- Install with `npm install -g @elgato/cli@latest`. Commands are `streamdeck` or the alias `sd`. Requires Node.js 24+ and Stream Deck 7.1+.
- Other commands listed in the CLI overview: `stop|s <uuid>`, `dev` (developer mode), `config`, `help`.
- `streamdeck create`: interactive wizard (author, plugin name, UUID, description). It enables developer mode, generates and builds the plugin, installs it in Stream Deck and writes it to a folder in the current directory. It needs a terminal, so scripts and CI do not use it.
- `streamdeck link [path]`: links (installs) the plugin folder, defaulting to the current directory. The folder must be named `<plugin UUID>.sdPlugin`. `streamdeck unlink` reverses it.
- `streamdeck restart <uuid>` (alias `r`): stops and starts the plugin, or starts it if it is not running, and reloads all its resources including the manifest.
- `streamdeck validate [path]`: validates the plugin in the current directory or `path`. It checks for validation-rule updates daily; `--force-update-check` forces a check, and `--no-update-check` skips it and is recommended in build pipelines.
  - The exit code on a failed validation is not documented. Check it when `streamdeck` is first installed, before `validate-plugin.sh` relies on it.
- `streamdeck pack [options] [path]` (alias `bundle`): creates a `.streamDeckPlugin` file. The plugin must pass validation first.
  - Options: `--dry-run`, `-f|--force`, `-o|--output <dir>`, `--version <version>` (written to the manifest `Version`), `--force-update-check`, `--no-update-check`, `--no-file-list`.
  - By default it packs everything except `.git`, `/.env*`, `*.log` and `*.js.map`. A `.sdignore` next to the manifest adds `.gitignore`-style exclusions.
