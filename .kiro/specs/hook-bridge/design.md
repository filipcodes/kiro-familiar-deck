# Design Document: hook-bridge

## Overview

The Bridge has two halves in one package:

- **Hook side**: the Hook_Command, a short-lived Node process per hook event. It parses the Hook_Event, finds the Plugin_Server through the Discovery_File, and either sends a Status_Event or holds a Permission_Request until a decision, withdrawal, deadline or error.
- **Plugin side**: the Plugin_Server, Permission_Broker and Session_Tracker. The Stream Deck plugin process imports and runs them; the plugin spec renders their state on keys.

Both halves share the protocol types, the Canonical_Input and Match_Key functions and the Data_Dir resolution, so they cannot drift apart.

```mermaid
sequenceDiagram
  participant K as Kiro IDE
  participant H as Hook_Command
  participant S as Plugin_Server
  participant B as Permission_Broker
  participant D as Deck (plugin)
  K->>H: PermissionRequest (stdin)
  H->>H: parse, read Discovery_File
  H->>S: POST /v1/permission (bearer token)
  S->>B: submit
  B-->>D: change: Displayed_Request
  D->>B: Deck_Press(requestId, approve)
  B-->>S: decision allow
  S-->>H: 200 {requestId, decision}
  H->>K: Allow_Output, exit 0
  K->>H: PostToolUse (new process)
  H->>S: POST /v1/status (Match_Key)
```

Fallback paths: no Discovery_File, connection refused or reset, 204, invalid answer, or Deck_Deadline: the Hook_Command exits 0 with empty stdout and Kiro shows its own prompt.

## Package layout

`packages/bridge/` (Product_Code, no runtime dependencies):

| File | Role |
| --- | --- |
| `src/stdin.ts` | `readStdin({ capBytes, deadlineMs })`: bytes plus `truncated` flag; never throws. |
| `src/event.ts` | `parseHookEvent(bytes, trigger)`: typed Hook_Event or a Malformed_Stdin reason. |
| `src/canonical.ts` | `canonicalInput(value)`, `matchKey(toolName, toolInput)` (SHA-256 hex of `tool_name`, a newline, and the Canonical_Input). |
| `src/exit-code.ts` | `parseExitCode(toolResponse)`: the last `Exit Code: <int>` in the text, or `null`. |
| `src/protocol.ts` | Message types, validators, `ALLOW_OUTPUT`, `DENY_OUTPUT`, constants. |
| `src/data-dir.ts` | `dataDir({ platform, env, homedir })`. |
| `src/discovery.ts` | `writeDiscovery` (temp file, mode 0600, rename) and `readDiscovery` (validated). |
| `src/hook.ts` | `runHook({ trigger, stdin, transport, now })` returning `{ stdout, stderr, exitCode }`; all I/O injected. |
| `src/transport.ts` | The HTTP transport for `runHook`, using `node:http` with an `AbortSignal`. |
| `src/broker.ts` | `PermissionBroker` with an injected clock. |
| `src/session-tracker.ts` | `SessionTracker` with an injected clock. |
| `src/server.ts` | `startPluginServer({ broker, tracker, dataDir })`. |
| `src/installer.ts` | `install` and `uninstall`. The only file that names `.kiro/hooks/familiar-deck.json`, as a plain literal. |
| `src/console-deck.ts` | Terminal deck for demos and end-to-end tests before the plugin exists: runs the server, prints the Displayed_Request, `a` approves, `d` denies. |
| `src/bin/hook.ts`, `src/bin/installer.ts`, `src/bin/console-deck.ts` | Thin entry points. |

Build: esbuild bundles each `src/bin/*.ts` into one `.mjs` file in `dist/`. `dist/familiar-deck-hook.mjs` is the Hook_Script the Installer copies. Tests run the `.ts` sources directly.

## Constants

| Name | Value | Why |
| --- | --- | --- |
| `STDIN_CAP_BYTES` | 1 MiB | `fs_write` inputs carry whole files. |
| `STDIN_READ_DEADLINE_MS` | 2,000 | Kiro writes stdin at once; a stalled pipe must not hold the call. |
| `DECK_DEADLINE_MS` | 60,000 | Open question in requirements. |
| `EXPIRY_MARGIN_MS` | 1,000 | Broker expiry = sent time + deadline − margin (Requirement 8.3). |
| `ARM_DELAY_MS` | 400 | Ignores a press meant for the previous key content. |
| `STATUS_SEND_TIMEOUT_MS` | 500 | Status_Events must not slow the agent. |
| `HOOK_TIMEOUT_S` | 5 | Kiro timeout for every entry except PermissionRequest (`0`). |
| `MAX_BODY_BYTES` | 2 MiB | Server rejects larger bodies with 413. |
| `IDLE_TIMEOUT_MS` | 120,000 | Session shown as sleeping. |
| `SESSION_EXPIRY_MS` | 3,600,000 | Session removed; the IDE has no SessionEnd trigger. |
| `ANSWERED_MATCH_TTL_MS` | 1,800,000 | How long a decided or expired call waits for its PostToolUse; covers long tool runs and a late answer in Kiro's own prompt. |

## Hook_File

The Installer writes this shape (v1, the format of the repo's own hook files), one entry per Trigger, no `matcher` (all tools match, as in the capture run):

```json
{
  "version": "v1",
  "hooks": [
    {
      "name": "Familiar Deck PermissionRequest",
      "description": "Holds the tool call until you answer on the deck. Falls back to Kiro's prompt after 60 s or when the deck is not running.",
      "trigger": "PermissionRequest",
      "action": { "type": "command", "command": "\"<node>\" \"<Data_Dir>/bin/familiar-deck-hook.mjs\" PermissionRequest" },
      "timeout": 0,
      "enabled": true
    }
  ]
}
```

Entries are written in Trigger order (SessionStart, UserPromptSubmit, PreToolUse, PermissionRequest, PostToolUse, Stop) with 2-space JSON and a trailing newline, so output is byte-stable (Requirement 1.5). `<node>` is `process.execPath` of the Installer run.

## Protocol

HTTP/1.1 on `127.0.0.1:<port>`. Every request needs `Authorization: Bearer <Access_Token>`, `Content-Type: application/json`, no `Origin` header, and `Host: 127.0.0.1:<port>`; otherwise 403 (415 for a wrong content type). Unknown paths return 404.

Discovery_File (`<Data_Dir>/bridge.json`, mode 0600):

```json
{ "version": 1, "port": 51234, "token": "<43 base64url chars>", "pid": 4321 }
```

`POST /v1/permission` body (the Permission_Request):

```json
{
  "version": 1,
  "requestId": "<uuid>",
  "sessionId": "sess_…",
  "cwd": "…",
  "toolName": "execute_bash",
  "toolInput": { "command": "cat hello.txt", "description": "…" },
  "permission": { "capability": "shell", "resource": "cat hello.txt", "command": "cat hello.txt" },
  "matchKey": "<sha256 hex>",
  "expiresAt": 1796100000000
}
```

The server holds the response. Answers: `200 {"requestId": "<uuid>", "decision": "allow" | "deny"}` after a counted Deck_Press, or `204` when the request is withdrawn or expired. If the Hook_Command's connection closes first, the Pending_Request stays until PostToolUse or expiry (user decision 2026-11-30: no withdrawal on connection loss).

`POST /v1/status` body (the Status_Event), answered with 204:

```json
{ "version": 1, "sessionId": "sess_…", "trigger": "PostToolUse", "toolName": "execute_bash", "matchKey": "<sha256 hex>", "exitCode": 0 }
```

`toolName`, `matchKey` and `exitCode` are present only where Requirement 9.1 says so.

## Hook_Command flow

1. Read stdin (`STDIN_CAP_BYTES`, `STDIN_READ_DEADLINE_MS`) and parse for the Trigger from `argv[2]`. `readStdin` returns `{ bytes, truncated }`. When `truncated` is `true` (cap, deadline or stream error), the input is Malformed_Stdin even if the bytes read so far parse as a valid Hook_Event; `runHook` checks the flag before it parses. Unknown Trigger or Malformed_Stdin: one stderr line, exit 0, empty stdout, no transport call.
2. Read the Discovery_File. Missing or invalid: exit 0, empty stdout.
3. Status Trigger: send the Status_Event with `STATUS_SEND_TIMEOUT_MS`; ignore every result; exit 0, empty stdout.
4. PermissionRequest: build the Permission_Request (`expiresAt = now + DECK_DEADLINE_MS − EXPIRY_MARGIN_MS`), start the deadline timer at `DECK_DEADLINE_MS`, send, and wait for the first of: response, connection error, deadline.
5. Only a 200 with a valid body, the same `requestId` and `decision` of `allow` or `deny` prints Allow_Output or Deny_Output. Everything else is Pass_Through. Always exit 0.

`runHook` is a pure function of its inputs plus the injected transport and clock; `src/bin/hook.ts` only wires real stdin, stdout, the HTTP transport and `process.exitCode`. Any thrown error inside `runHook` is caught and becomes Pass_Through with one stderr line.

## Permission_Broker

State: per session, a FIFO queue of Pending_Requests. The Displayed_Request of a session is the head of its queue; `since` is the time it became head. A list of Answered_Matches (session id, Match_Key, `until`) records calls the broker decided or expired whose PostToolUse has not arrived yet.

| Method | Behavior |
| --- | --- |
| `new PermissionBroker({ onListenerError? })` | `onListenerError` receives errors thrown by `onChange` listeners; the default logs them with `console.error`. |
| `submit(request: unknown, now): Result<Submission>` | Validates (an invalid request, or a `requestId` that is already pending, gives `{ ok: false, error }`) and enqueues. `Submission` is `{ outcome: Promise<"allow" \| "deny" \| "withdrawn" \| "expired"> }`. A request already past `expiresAt` resolves `expired` at once, is not queued, and is recorded as an Answered_Match. |
| `displayed(sessionId)` | `{ requestId, sessionId, toolName, capability, text, since, waiting }` or `undefined`. `text` is a non-blank `permission.command`, else `permission.resource`, unchanged. `waiting` is the number of Pending_Requests of the session, the displayed one included. |
| `totalWaiting()` | The number of Pending_Requests across all sessions. |
| `press({ requestId, action }, now): boolean` | Counts only if `requestId` is the head of its session, `now − since ≥ ARM_DELAY_MS` and `now < expiresAt`. Then it resolves the outcome, dequeues, records an Answered_Match and returns `true`. Otherwise it returns `false` and changes nothing. |
| `withdrawByMatch({ sessionId, matchKey }, now): boolean` | If a live Answered_Match has both equal, it consumes the oldest one and returns `false`: the PostToolUse belongs to that answered call. Otherwise it removes the oldest Pending_Request with both equal, resolves `withdrawn` and returns `true`. `now` restarts the Arm_Delay when the head changes. |
| `tick(now)` | Drops Answered_Matches with `until ≤ now`. Removes every Pending_Request with `expiresAt ≤ now`, resolves `expired` and records an Answered_Match for each. |
| `onChange(listener)` | Called after every state change, for rendering. Returns an unsubscribe function. A listener that throws is caught and reported; it never reaches the broker's callers and never stops other listeners. |

`allow` is produced in exactly one place: `press` with `action: "approve"`.

An Answered_Match lives for `ANSWERED_MATCH_TTL_MS`. Without it, when two identical calls are pending in one session, the PostToolUse of the first (approved) call would withdraw the second, still-pending call.

## Session_Tracker

Map from session id to `{ familiarId, state, lastEventAt }`. `familiarId` is assigned once, on the first event of a session, and never reassigned. `state` follows Requirement 9.5; the plugin asks the Permission_Broker for needs-you (Requirement 9.6). `tick(now)` applies the idle and expiry timeouts.

## Error handling

| Case | Result |
| --- | --- |
| Malformed_Stdin, unknown Trigger | Pass_Through, one stderr line |
| Discovery_File missing, unreadable or invalid | Pass_Through |
| Connection refused, reset, socket error | Pass_Through |
| Non-200, invalid JSON, wrong `requestId`, unknown `decision` | Pass_Through |
| Deck_Deadline | Abort request, Pass_Through |
| Kiro Cancel (signal) | Process dies; the plugin withdraws on the PostToolUse |
| Server: bad token, `Origin`, bad `Host` | 403 |
| Server: body too large or invalid | 413 or 400; nothing enqueued |

## Correctness Properties

Property 1: Allow only for the displayed request after an approve press. For every sequence of submit, press, withdraw and tick operations with any timestamps, every `allow` outcome for request r is caused by an approve press naming r while r was the Displayed_Request of its session for at least `ARM_DELAY_MS`. No other operation produces `allow`. (Requirements 6.1, 6.2, 6.4)

Property 2: At most one decision per request. For every operation sequence, each request's outcome resolves exactly once, and presses after it change nothing. (Requirement 6.3)

Property 3: A timeout or a disconnect yields no allow decision. For every PermissionRequest and every transport behavior (refuse, reset, hang past the deadline, slow valid answer after the deadline, wrong `requestId`, wrong `decision`, non-200, garbage body), `runHook` returns Allow_Output only if the transport returned a valid `allow` answer with the same `requestId` before the deadline; in every other case it returns Pass_Through or, for a valid `deny`, Deny_Output. (Requirements 4.5, 5.1 to 5.4)

Property 4: Hook stdout is either valid decision JSON or empty. For every stdin byte sequence, Trigger and transport behavior, `runHook` exits 0 and its stdout is exactly Allow_Output, Deny_Output or empty, and it is empty for every Trigger other than PermissionRequest. (Requirements 4.6, 9.1, 9.3)

Property 5: Malformed_Stdin results in a pass-through to Kiro's own permission prompt. For every Malformed_Stdin, `runHook` returns exit 0, empty stdout, one stderr line, and makes no transport call. (Requirement 2.4)

Property 6: The deck shows what Kiro sent. For every valid PermissionRequest Hook_Event, encoding the Permission_Request, decoding it in the server and submitting it to the Permission_Broker yields a Displayed_Request whose `toolName`, `capability` and `text` equal `tool_name`, `permission.capability` and `permission.command ?? permission.resource` of the event. (Requirements 4.2, 7.1, 7.2)

Property 7: Match_Key ignores nulls and key order. For every `tool_name` and JSON `tool_input`, adding `null`-valued keys at any depth or reordering object keys leaves the Match_Key unchanged, and changing any non-null leaf value changes it. (Requirement 8.5)

Property 8: Withdrawn and expired requests never come back. For every operation sequence, once a request is withdrawn or expired it is never displayed again, a press naming it returns `false`, and its outcome is `withdrawn` or `expired`. (Requirements 8.1, 8.2, 8.4)

Property 9: Display order is arrival order. For every sequence of submits to one session, the Displayed_Requests over time follow submit order. (Requirement 6.5)

Property 10: One familiar per session. For every event sequence over any set of session ids, the Session_Tracker holds exactly one `familiarId` per live session and never changes it. (Requirement 9.4)

Property 12: Waiting counts match the pending requests. For every operation sequence, `displayed(s).waiting` equals the number of Pending_Requests of session s, and `totalWaiting()` equals the number across all sessions. (Requirement 7.3)

Property 13: An answered call's PostToolUse never withdraws another call. For every operation sequence, a `withdrawByMatch` that finds a live Answered_Match with the same session and Match_Key consumes it and leaves every Pending_Request in place. (Requirement 8.1)

Property 11: The Installer is confined and idempotent. For every Target_Workspace tree, `install` changes only the Hook_File in it, two runs give byte-identical output, and `uninstall` removes only the Hook_File. (Requirements 1.4 to 1.6)

## Safety rule mapping

| Permission-safety rule (`decisions.md`) | Properties |
| --- | --- |
| On timeout, or when the plugin is unreachable, fall back to Kiro's own permission prompt. | 3, 4, 5 |
| Never allow a tool call automatically. Only an explicit user action on the deck may allow it. | 1, 2, 8 |
| Show the user what they are approving. | 6, 7 (the shown request is the one withdrawn and decided), 12 (how many requests wait), 13 (a waiting request is not removed by another call's PostToolUse) |

## Testing strategy

- Vitest with `@fast-check/vitest`, the fixed seed and `numRuns: 100` in the package's own setup file (`testing.md`).
- Properties 1, 2, 8, 9, 12 and 13: model-based tests with `fc.commands` against the Permission_Broker and a fake clock. The model mirrors the Answered_Matches, and every step compares the waiting counts.
- Properties 3 to 5: `runHook` with a fake transport arbitrary and a fake clock; Property 5 also reuses a Malformed_Stdin arbitrary written for the package.
- Property 6: real `startPluginServer` on an ephemeral port in a temp Data_Dir, with the real transport.
- Property 11: temp directories.
- Examples: each captured payload shape in `tech.md` as a fixture under `packages/bridge/src/fixtures/` (paths and session ids replaced), server auth cases (no token, wrong token, `Origin`, wrong `Host`, wrong content type), Discovery_File mode 0600 on POSIX, `parseExitCode` on the captured `tool_response` strings.
- End-to-end: spawn `node src/bin/hook.ts PermissionRequest` against `console-deck` driven by the test, for allow, deny, deadline and plugin-not-running.
