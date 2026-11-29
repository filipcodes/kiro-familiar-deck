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
- The PostFileSave saved-path field is undocumented: https://kiro.dev/docs/hooks/ says the hook receives the saved file path on STDIN but names no field (checked 2026-11-29).
- Task 3.2 must capture a real PostFileSave event in a Demo_Workspace and record the field name here before implementing.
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
