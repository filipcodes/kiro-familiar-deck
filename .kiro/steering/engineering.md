---
inclusion: always
---

# Engineering rules

- TypeScript: strictest tsconfig. ESLint with typescript-eslint `strictTypeChecked` and `stylisticTypeChecked`, plus quality plugins.

Folder-specific rules are in `engineering-web.md` (`packages/website/**`) and `engineering-plugin.md` (`packages/plugin/**`).

## Added rules

- Comments: every comment fits on one line. No multi-line block comments and no two consecutive comment-only `//` lines, also inside object literals. Trailing comments after code are fine. Enforced by `local/one-line-comments` everywhere except `tools/kiro/fixtures/**`.
- Formatting: Prettier with the committed `.prettierrc.json`. `pnpm format:check` must pass; run `pnpm format` to fix.
- Code quality: ESLint limits nesting depth (3), nested callbacks (3), cyclomatic complexity (10), cognitive complexity (10), function length (50 lines) and statements per function (15), and forbids nested ternaries.
- Parameters: a function takes at most 2 positional parameters. A function that needs 3 or more inputs takes a named options object.
- Quality plugins: `eslint-plugin-sonarjs` (recommended), `eslint-plugin-unicorn` (unopinionated), `eslint-plugin-import-x` and `@eslint-community/eslint-plugin-eslint-comments`.
- Lint suppressions: only `eslint-disable-next-line` or `eslint-disable-line` for named rules, each with a `-- reason`. The quality limits and the comment rule cannot be disabled inline, and unused directives are errors.
