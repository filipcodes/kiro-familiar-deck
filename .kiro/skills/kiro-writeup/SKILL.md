---
name: kiro-writeup
description: Build the Kiroween write-up docs/kiro/writeup.md from the write-up notes, the devlog, the surfaces doc and the Crew doc, with one section per Kiroween question. Use when drafting or updating the submission write-up or when asked how the project used Kiro.
---

# Kiro write-up

## Inputs

- `docs/kiro/writeup-notes.md`: one line per note, `- <feature> | <artifact path> | <devlog ts> | <what changed>`. Format rules: `.kiro/steering/writeup-note.md`.
- `docs/kiro/devlog.jsonl`: one JSON entry per agent turn; match notes by `ts`.
- `docs/kiro/surfaces.md`: which Kiro surfaces were used and how.
- `docs/kiro/crew.md`: Crew recipes and their run log.

If an input file is missing, say so in the report and write the sections you can.

## Output

Write `docs/kiro/writeup.md` with one `##` section per Kiroween write-up question, in this order:

1. Kiro surfaces: IDE, CLI, Web, Crew (notes `Kiro IDE`, `Kiro CLI`, `Kiro Web`, `Kiro Crew`; plus `surfaces.md` and `crew.md`)
2. Custom agents (`custom agents`; `.kiro/agents/`)
3. Agent hooks (`agent hooks`; `.kiro/hooks/`, `tools/kiro/`)
4. Spec-driven development (`spec-driven development`; `.kiro/specs/`)
5. Steering docs (`steering docs`; `.kiro/steering/`)
6. MCP (`MCP`)
7. Property-based testing (`property-based testing`; `*.test.ts` with fast-check)
8. Kiro powers (`Kiro powers`)

## Steps

1. Group the notes by `<feature>`. Each feature value maps to exactly one section.
2. For each note, check that the artifact path exists in the repo (`git ls-files <path>`). Drop a note whose path does not exist and list it in the report.
3. Look up the note's `ts` in the devlog. Use the entry for dates and order. Keep `pending` notes, but list them in the report.
4. Write each section as short prose: what was built, which files, what it changed, with numbers from the notes. Link paths as repo-relative Markdown links.
5. A section with no notes gets one line: "Not used yet." Do not invent usage.
6. Rewrite the whole file each run; the notes stay the source.

## Rules

- Real repo paths only. Never name or link `.kiroween/` or `preliminary-research/`.
- No claims beyond the notes, devlog, `surfaces.md` and `crew.md`. No quality adjectives.
- Follow the plain-language rules in `.kiro/steering/writeup-note.md`.
- Never edit `docs/kiro/writeup-notes.md` or `docs/kiro/devlog.jsonl`.

## Report

List the sections written, the number of notes per section, dropped notes and `pending` notes.
