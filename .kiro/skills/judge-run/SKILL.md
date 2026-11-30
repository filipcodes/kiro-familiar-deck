---
name: judge-run
description: Run the read-only judge agent in a clean session per model, validate each Judge_Result against docs/kiro/judge/schema.json, save it under docs/kiro/judge/ and compare it with the previous run. Use for the final gate before submission or whenever the project should be scored against the Kiroween 2026 criteria.
---

# Judge run

The agent is `.kiro/agents/judge.md`. It is read-only and replies with exactly one Judge_Result JSON object.

## Prompt

> Judge the repository against the Kiroween 2026 criteria. Reply with exactly one Judge_Result JSON object that conforms to `docs/kiro/judge/schema.json`.

For one package, replace "the repository" with `packages/<name>`; the `scope` field must match.

## Run, one clean session per model

- Kiro IDE: open a new chat (never reuse a session), pick `judge` in the agent picker or type `/judge`, pick the model, send the prompt.
- Kiro CLI: `kiro-cli chat --agent judge --no-interactive "<prompt>"`, once per model. The judge needs no approvals; a call that needs one is denied in headless mode.
- Kiro Crew: recipe (b) in `docs/kiro/crew.md` (three judges on different model families, then a merge agent).

Use models from at least two families.

## Validate and save

1. Take the reply text. It must parse as JSON on its own, with no prose or code fences around it.
2. Check it against `docs/kiro/judge/schema.json`: keys `model`, `scope`, `scores`, `report`, no extra keys, all five scores between 0 and 10.
3. If it fails, rerun that model in a new session. Do not fix the JSON by hand.
4. Save it as `docs/kiro/judge/<YYYY-MM-DD>-<model>.json`. Use the `model` field, with `/` and spaces replaced by `-`.

## Compare with the previous run

1. For each model, find its newest earlier file in `docs/kiro/judge/`.
2. Compare each score in `scores`: `potential_impact`, `technological_implementation`, `design`, `innovation_idea`, `presentation`.
3. No criterion may drop versus the previous run. A drop fails the run: list the criterion, both scores and the report lines that explain it.
4. Fix the cause, then run again.

## Report

A table with one row per model and one column per criterion, the change against the previous run, and the lowest score per criterion as the number to fix before submission.
