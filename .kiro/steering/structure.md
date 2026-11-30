---
inclusion: always
---

# Structure

See `product-boundary.md` for which of these directories may depend on which.

## Root

- `package.json`: pnpm workspace root, toolchain pins and the `typecheck`, `lint`, `test` and `check:boundary` scripts.
- `pnpm-workspace.yaml`: globs `packages/*` and `tools/*`.
- `tsconfig.base.json` (extends `@tsconfig/strictest`) and `tsconfig.json`.
- `eslint.config.js`, `.nvmrc`, `LICENSE` (MIT).

## `packages/*` (Product_Code)

The shipped product: plugin, bridge, art-engine, mcp-server, power, crew-app and website, one package each. Product packages never depend on `tools/` or `.kiro/`.

## `tools/kiro/` (Dev_Tooling)

TypeScript dev scripts, run as `node tools/kiro/<script>.ts`.

- `lib/`: pure, tested modules that hold all logic.
- Hook scripts: thin wrappers that read stdin, call a `lib/` function and map the result to an exit code. Each `.kiro/hooks/*.json` file runs one of them.
- `check-boundary.ts`: the boundary checker CLI.
- Hook scripts in use: `guards.ts`, `prompt-guard.ts`, `devlog.ts`, `stop-check.ts`, `task-test.ts`, `compaction.ts`.
- Other CLIs: `capture-event.ts` (demo-only), `install-capture-hook.ts`, `generate-judge-schema.ts`.
- Config: `note-gate.config.json` (arrives with the note gate, task 4.6).
- Test setup: `package.json`, `tsconfig.json`, `vitest.config.ts`, `test-setup.ts` (fixed fast-check seed). Tests sit next to their sources as `*.test.ts`.
- `fixtures/`: hook-event, judge and boundary fixtures. Hook fixtures record their Kiro documentation URL in a `source` field.
- `drafts/`: Draft_Files for paths Kiro cannot write (`.kiro/settings/` and `.kiroignore`). The user pastes them by hand.

## `docs/kiro/` (Dev_Tooling)

Evidence for the write-up: `devlog.jsonl` (append-only, one entry per agent turn), `crew.md` (Crew recipes and run log), `submission-checklist.md`, `judge/` (Judge_Result schema and results), and later `surfaces.md`, `judging-rubric.md` and `writeup.md`.

## `.github/workflows/` (Dev_Tooling)

- `ci.yml`: typecheck, lint, test, boundary check, actionlint.
- `kiro-judge.yml`: manual judge run through `kiro-cli`. It skips cleanly when `KIRO_API_KEY` is not set. Local judge runs follow the `judge-run` skill.

## `.kiro/` (Dev_Tooling)

- `steering/`:
  - Always included: `decisions.md` (project decisions, source of truth), `engineering.md` (general engineering rules), `product.md`, `product-boundary.md`, `tech.md`, `structure.md`.
  - fileMatch: `engineering-web.md` (`packages/website/**`), `engineering-plugin.md` (`packages/plugin/**`), component files such as `plugin.md`, `bridge-safety.md`, `website.md`, `art-engine.md`, `testing.md`, and `specs.md` (`.kiro/specs/**`).
  - Manual: `writeup-note.md`.
- `hooks/`: JSON hook definitions for this repo's workspace only, each running a command from `tools/kiro/`.
- `agents/`: custom agents (architect, reviewer, judge, web-perf, release).
- `skills/`: one directory per skill with a `SKILL.md`.
- `specs/`: one directory per spec (`dev-setup`, `hook-bridge`) with requirements, design and tasks.
- `settings/`: protected; only the user edits it, from the drafts in `tools/kiro/drafts/`.

## Not committed

`.kiroween/` and `preliminary-research/` are gitignored. Never link to them from committed files; copy the needed fact as plain text instead.
