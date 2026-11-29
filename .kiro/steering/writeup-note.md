---
inclusion: manual
---

# Write-up note

Use this file when the user answers yes to "Log a note for the write-up?". Append one note per answer to `docs/kiro/writeup-notes.md` (create it with a `# Write-up notes` heading if it is missing). The `kiro-writeup` skill later turns these notes into `docs/kiro/writeup.md`.

## Template

One line per note:

```
- <feature> | <artifact path> | <devlog ts> | <what it changed, one or two sentences>
```

`<feature>` is exactly one of: `Kiro IDE`, `Kiro CLI`, `Kiro Web`, `Kiro Crew`, `custom agents`, `agent hooks`, `spec-driven development`, `steering docs`, `MCP`, `property-based testing`, `Kiro powers`. Each value maps to one write-up section.

## Rules

- Name one feature per note. Write a second note if the turn used two.
- The artifact path is a tracked repo-relative path that exists now, such as `.kiro/steering/engineering.md` or `tools/kiro/eslint-rules/one-line-comments.ts`. Never invent a path.
- Copy `<devlog ts>` byte for byte from the `ts` field of the latest line in `docs/kiro/devlog.jsonl` for the current `session_id`. If no entry exists yet, write `pending` and say so to the user.
- Describe what changed in the repo or the workflow, with numbers or file names where they exist. No adjectives about quality, no claims you did not verify.
- Never link to or name a path under `.kiroween/` or `preliminary-research/`. Copy the needed fact as plain text.
- Keep each note on one line and never edit or delete earlier notes.

## Example

The `ts` below shows the format only; a real note uses a `ts` from the Devlog.

```
- steering docs | .kiro/steering/engineering.md | 2026-11-29T14:02:11Z | Added the one-line comment rule, enforced by `local/one-line-comments` in `tools/kiro/eslint-rules/one-line-comments.ts`, so agents stop writing multi-line comments that `pnpm lint` rejects.
```
