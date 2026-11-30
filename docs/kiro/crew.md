# Kiro Crew recipes

Two recipes to run in Kiro Crew on this repo. Crew reads agents from `~/.kiro/agents/`. If Crew does not list the workspace agents, copy them there: `cp .kiro/agents/judge.md .kiro/agents/reviewer.md ~/.kiro/agents/`. Crew's documented agent format is JSON; if it ignores the Markdown files, recreate them in Customize → Agents.

## (a) Task Runner on one spec

1. Open Task Runner and point it at `.kiro/specs/dev-setup/tasks.md`.
2. Bundle the remaining open sub-tasks of one top-level task into one run, so they share context and land as one diff.
3. After the run, start the `reviewer` agent (read-only) on the diff:
   > Review the uncommitted diff against `.kiro/specs/dev-setup/` and the steering files. End with one VERDICT line.
4. Fix what it reports before marking the tasks done.

## (b) Judge-and-verify fan-out

1. Start three `judge` agents in parallel, each on a model from a different family, all with scope `repository`:
   > Judge the repository against the Kiroween 2026 criteria. Reply with exactly one Judge_Result JSON object that conforms to `docs/kiro/judge/schema.json`.
2. When all three finish, start one merge agent with the three replies:
   > Validate each Judge_Result against `docs/kiro/judge/schema.json` and list any that fail, with the reason. From the valid results, take the lowest score for each criterion in `scores` and write the merged result, with the source model for each score, to `docs/kiro/judge/crew-<YYYY-MM-DD>.json`.
3. Treat the lowest score per criterion as the number to fix before submission.

## Run log

| Date | Recipe | Result |
| ---- | ------ | ------ |
|      |        |        |
