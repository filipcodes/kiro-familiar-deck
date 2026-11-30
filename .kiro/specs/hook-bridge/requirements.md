# Requirements Document: hook-bridge

## Introduction

The hook bridge connects Kiro IDE sessions to the Stream Deck plugin. Kiro runs the bridge's Hook_Command for each hook event in a Target_Workspace. The Hook_Command forwards session activity to the Plugin_Server, so the plugin can show one familiar per session, and it holds each PermissionRequest until the user answers on the deck or the Deck_Deadline passes.

Sources: the verified Kiro IDE hook behavior in `decisions.md` (2026-11-28) and the captured payload facts in `tech.md` ("Captured Kiro IDE hook payloads", 2026-11-30). User decisions on 2026-11-30: captured facts count as verified input, the spec includes `tasks.md`, and a request is withdrawn from the deck through PostToolUse (and the deadline) only, not through hook-connection loss.

Out of scope: the deck layout, key art and sound (plugin and art-engine specs), Kiro CLI and Crew, and the website.

## Glossary

- **Bridge**: the `packages/bridge` package.
- **Hook_Command**: the bridge's command-line entry point that Kiro runs for one hook event, as `<node> <Hook_Script> <Trigger>`.
- **Hook_Script**: the single bundled JavaScript file that implements the Hook_Command.
- **Trigger**: one of `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `Stop`.
- **Hook_Event**: the JSON document Kiro writes to the Hook_Command's stdin. Every Hook_Event has `session_id`, `hook_event_name` and `cwd`; tool events add `tool_name` and `tool_input`; PermissionRequest adds `permission`; PostToolUse adds `tool_response` (`tech.md`).
- **Malformed_Stdin**: stdin that is not a Hook_Event of the expected Trigger: empty input, invalid UTF-8, invalid or truncated JSON, wrong shape, wrong field types, input over the size cap, input not complete within the read deadline, or input cut short by a stream error. Input stopped by the cap, the deadline or an error is Malformed_Stdin even when the bytes read so far parse. A PermissionRequest whose `permission` has no non-blank `command` or `resource` text is also Malformed_Stdin.
- **Plugin_Server**: the local HTTP server that the Stream Deck plugin process runs, built from the Bridge's server module.
- **Data_Dir**: the per-user directory the Bridge uses for runtime files: `~/Library/Application Support/kiro-familiar-deck/` on macOS, `%APPDATA%\kiro-familiar-deck\` on Windows, computed at run time.
- **Discovery_File**: `bridge.json` in the Data_Dir. It holds the Plugin_Server's port and Access_Token.
- **Access_Token**: a random secret the Plugin_Server creates at start and writes only to the Discovery_File.
- **Pass_Through**: the Hook_Command exits 0 with empty stdout, so Kiro shows its own permission prompt.
- **Allow_Output**: the exact stdout `{"hookSpecificOutput":{"decision":{"behavior":"allow"}}}`.
- **Deny_Output**: the exact stdout `{"hookSpecificOutput":{"decision":{"behavior":"deny"}}}`.
- **Deck_Deadline**: how long the Hook_Command waits for a deck decision before Pass_Through.
- **Permission_Request**: the message the Hook_Command sends for one PermissionRequest Hook_Event. It has a Request_Id, the session id, `tool_name`, `tool_input`, `permission`, `cwd`, a Match_Key and an expiry time.
- **Request_Id**: a random ID the Hook_Command creates for one Permission_Request.
- **Match_Key**: a hash of `tool_name` and the Canonical_Input. A PermissionRequest and the PostToolUse of the same call have the same Match_Key.
- **Canonical_Input**: `tool_input` with every object key whose value is `null` removed, at any depth, serialized with sorted keys.
- **Permission_Broker**: the plugin-side state that holds Pending_Requests and turns Deck_Presses into decisions.
- **Pending_Request**: a Permission_Request the Permission_Broker holds that has no decision yet and is not withdrawn or expired.
- **Displayed_Request**: the Pending_Request the deck currently shows for a session.
- **Deck_Press**: an approve or deny key press that names the Request_Id it was shown with.
- **Answered_Match**: a record of a Permission_Request the Permission_Broker decided or expired, kept with its session id and Match_Key until its PostToolUse arrives or its time to live ends.
- **Arm_Delay**: the minimum time a request must be displayed before a Deck_Press on it counts.
- **Status_Event**: the message the Hook_Command sends for every Trigger other than PermissionRequest.
- **Session_Tracker**: the plugin-side state that maps each Kiro session to one Familiar and its activity state.
- **Familiar**: the animated character that represents one Kiro session on the deck.
- **Installer**: the Bridge module `packages/bridge/src/installer.ts` and its CLI.
- **Target_Workspace**: the workspace the user installs the Bridge into.
- **Hook_File**: `.kiro/hooks/familiar-deck.json` in a Target_Workspace.

## Requirements

### Requirement 1: Hook file installation

**User Story:** As a Kiro user, I want one command to connect a workspace to my deck, so that my sessions show up without manual hook editing.

#### Acceptance Criteria

1. WHEN the user runs the Installer on a Target_Workspace, THE Installer SHALL write the Hook_File with one hook entry per Trigger, each a command action that runs the Hook_Command with that Trigger.
2. THE Installer SHALL set `timeout: 0` on the PermissionRequest entry and an explicit non-zero timeout on every other entry.
3. THE Installer SHALL copy the Hook_Script into the Data_Dir and write the absolute paths of the running Node executable and the copied Hook_Script into each command.
4. THE Installer SHALL write no file in the Target_Workspace other than the Hook_File, and SHALL not change any other file under `.kiro/hooks/`.
5. WHEN the Installer runs twice on the same Target_Workspace with the same Hook_Script, THE Installer SHALL produce a byte-identical Hook_File.
6. WHEN the user runs the Installer's uninstall command, THE Installer SHALL delete the Hook_File and nothing else in the Target_Workspace.
7. IF the Target_Workspace does not exist or is not a directory, THEN THE Installer SHALL exit non-zero with a one-line message and write nothing.

### Requirement 2: Reading hook events

**User Story:** As a Kiro user, I want the bridge to cope with any input, so that a bad event never blocks or breaks my session.

#### Acceptance Criteria

1. THE Hook_Command SHALL read stdin with a size cap and a read deadline.
2. THE Hook_Command SHALL accept a Hook_Event only when `hook_event_name` equals the Trigger it was started with and every field the Trigger requires has the type shown in the captured payloads in `tech.md`.
3. THE Hook_Command SHALL accept and ignore unknown extra fields.
4. IF stdin is Malformed_Stdin, THEN THE Hook_Command SHALL exit 0 with empty stdout, write one diagnostic line to stderr, and send nothing to the Plugin_Server.
5. THE Hook_Command SHALL take the session id from the Hook_Event's `session_id`.

### Requirement 3: Plugin discovery and access

**User Story:** As a Kiro user, I want only my own bridge to reach my deck, so that a web page or another program cannot answer permission requests.

#### Acceptance Criteria

1. WHEN the Plugin_Server starts, THE Plugin_Server SHALL listen on `127.0.0.1` on a port the operating system assigns, create a new Access_Token, and write the Discovery_File atomically with permissions readable and writable only by the user.
2. THE Plugin_Server SHALL reject with status 403 every request that lacks the Access_Token as a bearer token, carries an `Origin` header, or has a `Host` header other than `127.0.0.1:<port>`.
3. IF the Discovery_File is missing or invalid, or the Plugin_Server refuses the connection, THEN THE Hook_Command SHALL treat the plugin as unreachable.

### Requirement 4: Permission requests

**User Story:** As a Kiro user, I want to approve or deny a tool call from the deck, so that I do not have to switch to the IDE.

#### Acceptance Criteria

1. WHEN the Hook_Command receives a PermissionRequest Hook_Event, THE Hook_Command SHALL send one Permission_Request with a new Request_Id to the Plugin_Server and wait for its answer.
2. THE Permission_Request SHALL carry `tool_name`, `tool_input` and `permission` exactly as Kiro sent them.
3. WHEN the Plugin_Server answers with a decision whose Request_Id equals the one sent and whose value is `allow`, THE Hook_Command SHALL print Allow_Output and exit 0.
4. WHEN the Plugin_Server answers with a decision whose Request_Id equals the one sent and whose value is `deny`, THE Hook_Command SHALL print Deny_Output and exit 0.
5. IF the answer has another Request_Id, another value, another status, or is not valid JSON, THEN THE Hook_Command SHALL Pass_Through.
6. THE Hook_Command SHALL print nothing to stdout except Allow_Output, Deny_Output or nothing, and SHALL always exit 0.

### Requirement 5: Fallback to Kiro's prompt

**User Story:** As a Kiro user, I want Kiro's own prompt to appear whenever the deck cannot answer, so that a missing deck never blocks my work and never approves anything.

#### Acceptance Criteria

1. IF the plugin is unreachable, THEN THE Hook_Command SHALL Pass_Through without waiting for the Deck_Deadline.
2. WHEN the Deck_Deadline passes without a valid decision, THE Hook_Command SHALL abort the request and Pass_Through.
3. IF the connection to the Plugin_Server fails while the Hook_Command waits, THEN THE Hook_Command SHALL Pass_Through.
4. THE Hook_Command SHALL never produce Allow_Output on timeout, on any error, or on Malformed_Stdin.

### Requirement 6: Explicit deck action only

**User Story:** As a Kiro user, I want a tool call allowed only when I press approve for exactly that call, so that the deck never approves something I did not see.

#### Acceptance Criteria

1. THE Permission_Broker SHALL decide `allow` for a Pending_Request only after an approve Deck_Press that names that Request_Id while it is the Displayed_Request.
2. IF a Deck_Press names a Request_Id that is not the Displayed_Request of its session, or arrives before the Arm_Delay has passed since it became displayed, THEN THE Permission_Broker SHALL ignore the Deck_Press.
3. THE Permission_Broker SHALL decide each Pending_Request at most once, and SHALL ignore every later Deck_Press on it.
4. THE Permission_Broker SHALL have no code path that decides `allow` without a Deck_Press.
5. WHILE a session has several Pending_Requests, THE Permission_Broker SHALL display them one at a time in arrival order.
6. IF a change listener throws, THEN THE Permission_Broker SHALL catch and report the error, still notify the other listeners, and complete the operation that caused the change.

### Requirement 7: Show what is being approved

**User Story:** As a Kiro user, I want the deck to show the exact tool call, so that I know what I approve.

#### Acceptance Criteria

1. THE Permission_Broker SHALL expose for the Displayed_Request its `tool_name`, `permission.capability` and the full `permission.command` or `permission.resource` text, unchanged.
2. THE Permission_Broker SHALL expose the session the Displayed_Request belongs to, so that the deck shows it on that session's Familiar.
3. THE Permission_Broker SHALL expose the number of Pending_Requests for each session and in total, so that the deck shows how many requests are waiting for the user.
4. IF a Permission_Request has no non-blank `permission.command` or `permission.resource` text, THEN THE Permission_Broker SHALL reject it, and THE Hook_Command SHALL treat the PermissionRequest as Malformed_Stdin.
5. THE text shown for a Permission_Request SHALL be its `permission.command` when that is non-blank, and its `permission.resource` otherwise.

### Requirement 8: Withdrawal

**User Story:** As a Kiro user, I want a request to leave the deck once Kiro no longer waits for it, so that a press never answers a call that is already gone.

#### Acceptance Criteria

1. WHEN the Plugin_Server receives a PostToolUse Status_Event, THE Permission_Broker SHALL first consume the oldest live Answered_Match with the same session id and Match_Key and withdraw nothing; only when there is none SHALL it withdraw the oldest Pending_Request with the same session id and Match_Key.
2. WHEN a Pending_Request reaches its expiry time, THE Permission_Broker SHALL withdraw it.
3. THE Permission_Broker SHALL set each expiry time earlier than the Hook_Command's Deck_Deadline, so that the deck stops showing a request before the Hook_Command gives up.
4. WHEN a Pending_Request is withdrawn, THE Plugin_Server SHALL end the waiting Hook_Command's request without a decision.
5. THE Match_Key SHALL be equal for a PermissionRequest and a PostToolUse whose `tool_input` differ only by keys with `null` values or by key order (`tech.md`).
6. WHEN the Permission_Broker decides or expires a Permission_Request, THE Permission_Broker SHALL record an Answered_Match for it, and SHALL drop the Answered_Match after `ANSWERED_MATCH_TTL_MS`.

### Requirement 9: Session activity

**User Story:** As a Kiro user, I want each session's familiar to show what the agent is doing, so that I can follow several sessions at a glance.

#### Acceptance Criteria

1. WHEN the Hook_Command receives a Hook_Event for a Trigger other than PermissionRequest, THE Hook_Command SHALL send one Status_Event with the session id, the Trigger, the `tool_name` when present, the Match_Key for PostToolUse, and for `execute_bash` PostToolUse the exit code parsed from `tool_response`, then exit 0 with empty stdout.
2. THE Status_Event SHALL not carry `prompt`, `tool_input` or `tool_response` text.
3. IF sending a Status_Event fails or takes longer than its send timeout, THEN THE Hook_Command SHALL exit 0 with empty stdout.
4. THE Session_Tracker SHALL map each distinct session id to exactly one Familiar.
5. THE Session_Tracker SHALL set a session's activity state from its latest event: SessionStart to idle, UserPromptSubmit to listening, PreToolUse to working, PermissionRequest to needs-you, PostToolUse to working, Stop to done.
6. WHILE a session has a Pending_Request, THE Session_Tracker SHALL report needs-you for it.
7. WHEN a session has had no event for the idle timeout, THE Session_Tracker SHALL report it as sleeping, and WHEN it has had none for the expiry timeout, THE Session_Tracker SHALL remove it.

## Open questions

- Deck_Deadline length. The design uses 60 s; a longer deadline helps deck users, a shorter one brings Kiro's prompt back sooner for users who are not looking at the deck.
- How the user runs the Installer: an npm package (`npx`), the Kiro power, or a key in the plugin.
- Cancel during a pending PermissionRequest is not captured yet. Requirement 8.1 assumes its PostToolUse carries the same `tool_input` as the PermissionRequest.
- Whether Kiro fires PostToolUse for a call the hook denied. If it does not, the denied call's Answered_Match stays until its time to live ends. If an identical call is then cancelled, its PostToolUse consumes that Answered_Match, and the cancelled request stays on the deck until it expires. A press on it then reaches no hook, so this is safe but confusing. Task 7.3 checks it.
- Two identical calls in one session where the second is cancelled before the first call's PostToolUse arrives. The cancel's PostToolUse consumes the first call's Answered_Match, so the cancelled request stays on the deck until the first call's PostToolUse arrives or the request expires. Task 7.3 checks it.
- Windows: the Data_Dir and file permissions are designed but not tested on Windows.
