---
inclusion: always
---

# Product

Short summary. `decisions.md` is the source of truth; if this file and `decisions.md` disagree, follow `decisions.md`.

Kiro Familiar Deck is a Stream Deck extension that shows each Kiro agent session as an animated familiar on the keys and lets the user answer permission requests from the deck. Working name; do not spend time on naming. Solo project, MIT license, built for Kiroween 2026 (Costume Contest category).

## Deliverables

- Stream Deck plugin (keys only).
- Art engine that renders exact frames at each device's native key size.
- One-page website with "install extension" and "configure your familiar"; the configuration reaches the plugin through a deep link.
- 3D Stream Deck on the website with familiars on the keys.
- MCP server delivered with a Kiro power.
- Kiro Crew app.
- Light, video-game-style click sounds, plugin first, then the website.

## Key rules

- One familiar per Kiro session. Every animation tells the user what the agent is doing.
- Permissions are safety-critical: never allow a tool call automatically, show the user what they are approving, and fall back to Kiro's own prompt on timeout or when the plugin is unreachable.
- Kiro IDE support is required; Crew Gateway comes next, then CLI only if cheap and compatible.
- Every feature must be demonstrable without Stream Deck hardware.

## Dates

- Submission deadline: Dec 4, 2026, 14:00 PT.
- Elgato Marketplace listing goal: before Dec 16, 2026. It must never block the submission.
