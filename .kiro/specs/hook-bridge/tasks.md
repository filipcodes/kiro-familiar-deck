# Implementation Plan: hook-bridge

## Overview

Builds `packages/bridge` from `requirements.md` and `design.md`. TypeScript, no runtime dependencies, esbuild for the bundled entry points. Tests run as `vitest --run` with the fixed fast-check seed. Each top-level task ends with a Demo step that doubles as the checkpoint.

## Tasks

- [x] 1. Package skeleton
  - _Depends on: none_
  - [x] 1.1 Create `packages/bridge`
    - `package.json` (`name` `@kiro-familiar-deck/bridge`, `private: true`, `type: module`, scripts `build`, `typecheck`, `test` as `vitest --run`), `tsconfig.json` extending `../../tsconfig.base.json` with `erasableSyntaxOnly` and `allowImportingTsExtensions`, `vitest.config.ts` and `test-setup.ts` with the seed and `numRuns` from `testing.md`.
    - Dev dependencies resolved with `pnpm view <pkg> version`: `vitest`, `fast-check`, `@fast-check/vitest`, `esbuild`, `@types/node`. Add the package to the root `typecheck` and `lint` coverage.
    - `build`: esbuild bundles `src/bin/hook.ts`, `src/bin/installer.ts` and `src/bin/console-deck.ts` into `dist/*.mjs` (platform `node`, format `esm`).
    - `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm check:boundary` pass.
  - [x] 1.2 Shared constants and protocol types
    - `src/protocol.ts`: the constants table from the design, `ALLOW_OUTPUT`, `DENY_OUTPUT`, the Permission_Request, Status_Event, decision answer and Discovery_File types, and validators that never throw.
    - _Requirements: 3.1, 4.2, 4.3, 4.4, 9.1_
  - [x] 1.3 Demo: show the empty package passing every repo check.
    - Done 2026-11-30: install, build (no entry points yet), typecheck, lint, format check, tests (19 in the bridge, 280 in tools) and boundary check pass. `pnpm-workspace.yaml` allows the esbuild postinstall.

- [x] 2. Hook event input
  - _Depends on: 1_
  - [x] 2.1 `src/stdin.ts` and `src/event.ts`
    - `readStdin` with cap and deadline; `parseHookEvent(bytes, trigger)` per Requirement 2.2, ignoring extra fields.
    - _Requirements: 2.1, 2.2, 2.3, 2.5_
  - [x] 2.2 Captured fixtures
    - Under `src/fixtures/`, one fixture per Trigger from the captured shapes in `tech.md` (SessionStart, UserPromptSubmit, PreToolUse and PostToolUse for `execute_bash`, `fs_write` and `read_file`, PermissionRequest with and without `timeout`, Stop), with paths replaced by `/workspace` and session ids by `sess_fixture`. Each records `"source": "tech.md, Captured Kiro IDE hook payloads (2026-11-30)"`.
    - Example tests: every fixture parses for its own Trigger and fails for another Trigger.
    - _Requirements: 2.2_
  - [x] 2.3 Malformed_Stdin arbitrary
    - `src/test-helpers/stdin-arbitrary.ts`: random bytes, invalid UTF-8, truncated JSON, wrong-shape JSON, wrong-typed fields, wrong `hook_event_name`, and valid events, each tagged malformed or not.
    - Test: `parseHookEvent(sample).ok === !sample.malformed`.
    - _Requirements: 2.2, 2.4_
  - [x] 2.4 `src/canonical.ts` and `src/exit-code.ts`
    - `canonicalInput`, `matchKey`, `parseExitCode`. Examples from the captured `tool_response` strings, including `Command timed out after 120000ms` with `Exit Code: -1`.
    - _Requirements: 8.5, 9.1_
  - [x] 2.5 Property 7 test: Match_Key ignores nulls and key order
    - **Validates: Requirement 8.5**
  - [x] 2.6 Demo: parse each fixture and show the Match_Key of a PermissionRequest and its PostToolUse are equal.
    - Done 2026-11-30: all 11 fixtures parse for their own Trigger and fail for the other five. `permission-request.json` (no `timeout`), `pre-tool-use-execute-bash.json` and `post-tool-use-execute-bash.json` (`"timeout": null`) share Match_Key `aa4d52b2…a00e0c`; `permission-request-timeout.json` (`timeout: 20000`) gets a different key, as it should.

- [x] 3. Permission_Broker and Session_Tracker
  - _Depends on: 1_
  - [x] 3.1 `src/broker.ts`
    - Methods and rules from the design. `allow` is produced only in `press` with `action: "approve"`.
    - _Requirements: 6.1 to 6.6, 7.1 to 7.5, 8.1, 8.2, 8.4, 8.6_
    - Review follow-up (2026-11-30, user decisions): a permission needs non-blank shown text, listener errors are caught and reported, the deck gets waiting counts (`displayed(s).waiting`, `totalWaiting()`), and a decided or expired call leaves an Answered_Match so its PostToolUse cannot withdraw an identical pending call.
  - [x] 3.2 Model-based property tests for the broker
    - Property 1: Allow only for the displayed request after an approve press. **Validates: 6.1, 6.2, 6.4**
    - Property 2: At most one decision per request. **Validates: 6.3**
    - Property 8: Withdrawn and expired requests never come back. **Validates: 8.1, 8.2, 8.4**
    - Property 9: Display order is arrival order. **Validates: 6.5**
    - Property 12: Waiting counts match the pending requests. **Validates: 7.3**
    - Property 13: An answered call's PostToolUse never withdraws another call. **Validates: 8.1, 8.6**
  - [x] 3.3 `src/session-tracker.ts` and Property 10 test: one familiar per session
    - **Validates: 9.4, 9.5, 9.7**
  - [x] 3.4 Demo: run the broker property tests and show one shrunk counterexample from a deliberately broken `press` (revert the break afterwards).
    - Done 2026-11-30: with the Arm_Delay check removed from `press`, Properties 1, 2, 8 and 9 failed after 48 runs (seed 20261204) and shrank in 19 steps to `[submit(sess_a, key a, ttl 1), press(#0, approve)]`, an approve counted right after the submit. After the revert, all broker tests pass.

- [ ] 4. Plugin_Server and discovery
  - _Depends on: 2, 3_
  - [ ] 4.1 `src/data-dir.ts` and `src/discovery.ts`
    - Data_Dir per platform; Discovery_File written to a temp name with mode 0600 and renamed; `readDiscovery` validates.
    - Tests: temp Data_Dir; mode 0600 on POSIX; invalid files rejected.
    - _Requirements: 3.1, 3.3_
  - [ ] 4.2 `src/server.ts`
    - `127.0.0.1`, port 0, new Access_Token per start, auth and header checks, body cap, `POST /v1/permission` held until the broker outcome (200 or 204), `POST /v1/status` feeding the tracker and `withdrawByMatch` for PostToolUse, broker `tick` on a 250 ms interval, `close()` that removes the Discovery_File.
    - Tests: each 403, 413, 415 and 404 case; a held request answered by a press; a withdrawal answered with 204.
    - _Requirements: 3.1, 3.2, 8.1, 8.4, 9.4 to 9.6_
  - [ ] 4.3 Property 6 test: the deck shows what Kiro sent
    - **Validates: 4.2, 7.1, 7.2**
  - [ ] 4.4 Demo: start the server, show the Discovery_File and its mode, and show `curl` with an `Origin` header getting 403.

- [ ] 5. Hook_Command
  - _Depends on: 2, 4_
  - [ ] 5.1 `src/transport.ts` and `src/hook.ts`
    - Flow from the design. `runHook` takes the `readStdin` result (`bytes` and `truncated`), Trigger, transport, Discovery_File reader and clock, and returns `{ stdout, stderr, exitCode }`.
    - `truncated === true` is Malformed_Stdin and is checked before parsing, even when the bytes read so far are a valid Hook_Event (review finding, 2026-11-30).
    - _Requirements: 2.4, 4.1 to 4.6, 5.1 to 5.4, 7.4, 9.1 to 9.3_
  - [ ] 5.2 Property tests for `runHook`
    - Property 3: A timeout or a disconnect yields no allow decision. **Validates: 4.5, 5.1 to 5.4**
    - Property 4: Hook stdout is either valid decision JSON or empty. **Validates: 4.6, 9.1, 9.3**
    - Property 5: Malformed_Stdin results in a pass-through to Kiro's own permission prompt. **Validates: 2.4**
    - Property 5 must include valid Hook_Event bytes marked `truncated` (a stalled EOF) and a PermissionRequest with blank permission text.
  - [ ] 5.3 `src/bin/hook.ts` and the end-to-end tests
    - Spawn `node src/bin/hook.ts <Trigger>` with a temp Data_Dir against a real server: allow, deny, plugin not running, and a Status_Event. The deadline case is covered by `runHook` with a fake clock in 5.2, so production code has no deadline override.
    - _Requirements: 4.3, 4.4, 5.1, 9.1_
  - [ ] 5.4 Demo: pipe the PermissionRequest fixture into the hook with the server running and approve it from a test press; repeat with the server stopped and show the immediate pass-through.

- [ ] 6. Installer and console deck
  - _Depends on: 5_
  - [ ] 6.1 `src/installer.ts` and `src/bin/installer.ts`
    - `install <workspace>` and `uninstall <workspace>` per Requirement 1, Hook_File shape from the design. `.kiro/hooks/familiar-deck.json` appears only here, as a plain literal (`product-boundary.md`).
    - Tests: errors for a missing or non-directory target; existing other hook files untouched.
    - _Requirements: 1.1 to 1.7_
  - [ ] 6.2 Property 11 test: the Installer is confined and idempotent
    - **Validates: 1.4, 1.5, 1.6**
  - [ ] 6.3 `src/console-deck.ts` and `src/bin/console-deck.ts`
    - Starts the server, prints each Displayed_Request (session, tool, capability, full text) and the familiar states, reads single keys: `a` approve, `d` deny, `q` quit.
  - [ ] 6.4 Demo: run `pnpm --filter @kiro-familiar-deck/bridge build`, install into a new temp directory outside the repo, and show the Hook_File.

- [ ] 7. Live check in the Demo_Workspace (CONTAINS USER ACTIONS)
  - _Depends on: 6_
  - [ ] 7.1 USER ACTION: disable the capture hook in the Demo_Workspace, run the Installer on it, and start the console deck.
  - [ ] 7.2 USER ACTION: in a new Kiro session there, ask for a shell command; approve it with `a`. Ask for another; deny it with `d`. Ask for a third and wait past the Deck_Deadline; confirm Kiro's own prompt appears.
  - [ ] 7.3 USER ACTION: ask for a shell command, press Cancel in Kiro while it waits, and confirm the console deck withdraws the request. If it does not, capture that PostToolUse (re-enable the capture hook) and record its shape in `tech.md` before changing Requirement 8.1.
  - [ ] 7.4 USER ACTION: stop the console deck and ask for a shell command; confirm Kiro's prompt appears at once.
  - [ ] 7.5 Record the results in `tech.md` and add a devlog note with the `writeup-note` steering. Resolve or carry forward the open questions in `requirements.md`.
  - [ ] 7.6 Demo: the four live results above.

## Notes

- Task 3 does not depend on task 2, so they can run in parallel.
- The plugin spec consumes `PermissionBroker.displayed`, `press`, `onChange` and the Session_Tracker; it must not reimplement them.
- Deadline and installer delivery are open questions in `requirements.md`; the defaults in the design apply until the user decides.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "2.4", "3.1", "3.3"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.5", "3.2"] },
    { "id": 4, "tasks": ["2.6", "3.4", "4.1"] },
    { "id": 5, "tasks": ["4.2"] },
    { "id": 6, "tasks": ["4.3", "4.4", "5.1"] },
    { "id": 7, "tasks": ["5.2", "5.3"] },
    { "id": 8, "tasks": ["5.4", "6.1", "6.3"] },
    { "id": 9, "tasks": ["6.2", "6.4"] },
    { "id": 10, "tasks": ["7.1"] },
    { "id": 11, "tasks": ["7.2", "7.3", "7.4"] },
    { "id": 12, "tasks": ["7.5"] },
    { "id": 13, "tasks": ["7.6"] }
  ]
}
```
