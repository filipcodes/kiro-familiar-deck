---
inclusion: fileMatch
fileMatchPattern: "packages/bridge/**"
---

# Bridge safety

Engineering rules are in `engineering.md`, `engineering-web.md` and `engineering-plugin.md`. This file does not repeat them. `decisions.md` is the source of truth for the permission rules and the verified hook behavior summarized here.

## Permission safety rules

- On timeout, or when the plugin is unreachable, fall back to Kiro's own permission prompt.
- Never allow a tool call automatically. Only an explicit user action on the deck may allow it.
- Show the user what they are approving.

## Verified Kiro IDE hook behavior (summary)

- A `PermissionRequest` command hook with `timeout: 0` holds the tool call while it waits.
- Allow or deny by printing `{"hookSpecificOutput":{"decision":{"behavior":"allow"|"deny"}}}`.
- Pass through means exit 0 with no output, so Kiro shows its own prompt.
- Kiro shows no prompt while the hook runs, so the bridge enforces its own deadline and then passes through.
- Cancel in Kiro kills the hook with a signal and fires PostToolUse with `Exit Code: -1`. Withdraw the pending request from the deck.
- The hook does not fire when permission settings already allow the call.
- Every hook event carries `session_id` (also `KIRO_SESSION_ID`). Map each session to one familiar.

## Installation

- Install hooks into the Target_Workspace `.kiro/hooks`, never a global location.
- Only `packages/bridge/src/installer.ts` may name `.kiro/hooks/familiar-deck.json`, as a plain literal (see `product-boundary.md`).
