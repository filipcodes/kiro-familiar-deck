---
name: hook-contract-testing
description: Capture real Kiro hook payloads in a Demo_Workspace and turn them into hook-event fixtures with a documented source. Use when writing or changing a hook script, a hook fixture in tools/kiro/fixtures/, or a parser for hook stdin, or when a hook field is undocumented.
---

# Hook contract testing

## Fixture rule

- Every hook-event fixture in `tools/kiro/fixtures/` has a `source` field: the Kiro docs URL, or `captured <YYYY-MM-DD>` for a field the docs do not name.
- Build fixtures only from documented fields or from a capture. Never guess a field name.

## Capture a payload

1. Create a Demo_Workspace outside the repo directory. Never capture inside the repo.
2. Install the capture hook: `.kiro/skills/hook-contract-testing/scripts/install-capture-hook.sh <workspace>`. Exit 0 installed, 2 refused (inside the repo or file exists; add `--force` to overwrite), 1 error.
3. Open the Demo_Workspace in Kiro and enable the hook in the Kiro panel, section Agent Hooks.
4. Run a turn that triggers the event you need.
5. Read each `<workspace>/.capture/*.json` and decode its `stdin_base64` field, for example `node -e 'const f=require(process.argv[1]);console.log(Buffer.from(f.stdin_base64,"base64").toString())' <file>`.
6. Copy only the fields you need into a fixture by hand. Captures never go into the repo.
7. Record a new fact in `.kiro/steering/tech.md` with the capture date.

## Captured facts (2026-11-30, Kiro IDE)

- Every event has `session_id`, `hook_event_name` and `cwd`.
- `fs_write` `tool_input`: `{ path, text }`.
- PostFileSave: the saved path is in `file_path`.
- `execute_bash` `tool_input`: `{ command, description, cwd, run_in_background, timeout }`.
- A hook registered for SubagentStop fired on a normal turn end, with `hook_event_name` `"Stop"`. Branch on `hook_event_name`, not on the trigger you registered.

## Still undocumented

- `tool_input` for `fs_append`, `str_replace`, `delete_file`, `smart_relocate` and `semantic_rename`.
- Which tools the `write` matcher covers in the IDE.
