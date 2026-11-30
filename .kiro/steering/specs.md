---
inclusion: fileMatch
fileMatchPattern: ".kiro/specs/**"
---

# Spec conventions

Engineering rules are in `engineering.md`, `engineering-web.md` and `engineering-plugin.md`. `decisions.md` is the source of truth for product rules.

## Requirements

- Write every acceptance criterion in EARS form: `THE <system> SHALL …`, `WHEN <trigger>, THE <system> SHALL …`, `IF <condition>, THEN THE <system> SHALL …`, `WHILE <state>, THE <system> SHALL …`.
- Define every capitalized term in a Glossary before using it.
- Build requirements only from verified sources: `decisions.md`, the public Kiro and Elgato documentation, and the captured payload facts in `tech.md`. Mark anything else as an open question.

## Design

- Include a Correctness Properties section. Each property is a universally quantified statement that a property-based test can check.
- Give each permission-safety rule in `decisions.md` at least one correctness property, and map rule to property in a table:
  - fall back to Kiro's own prompt on timeout or when the plugin is unreachable;
  - never allow a tool call automatically, only on an explicit deck action;
  - show the user what they are approving.

## Workflow per component

- Hook bridge: Requirements-First.
- Art engine: Design-First.
- Real bugs: a Bugfix spec (`bugfix.md`), not a feature spec.
- Other components: Requirements-First unless the spec states why not.
- Every spec ends with a `tasks.md` (user decision, 2026-11-30: move fast).

## Task plans

- Each top-level task ends with a Demo sub-step that doubles as the checkpoint: all tests pass, and ask the user if questions arise.
- Mark steps the user performs by hand as **USER ACTION**.
- A Verify step checks a fact against its official source and records it in `tech.md` with the source URL. If a fact cannot be verified, stop and ask the user.
- Tests run as `vitest --run` with the fixed fast-check seed (`testing.md`). Never watch mode.
- Each property test is tagged `Feature: <spec>, Property <n>: <text>` and runs at least 100 iterations.
- No spec reads, references or copies the Spike_Directory (defined in the dev-setup requirements).
- Mark optional tasks with `*` after the checkbox. Mark a cut task with `*` and a `CUT (<date>, <reason>)` line.
