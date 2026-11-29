---
inclusion: always
---

# Project decisions

Kiro Familiar Deck is a working name; do not spend time on naming. Solo project, MIT license, built for Kiroween 2026 (Costume Contest category).

## Context

- Kiro credits come from the hackathon. Do not plan around credit cost.
- The user has an AWS account and a domain with HTTPS. The website is hosted on AWS; the DNS record will be managed by Vercel on a subdomain of an existing site.
- Submission deadline: **Dec 4, 2026, 14:00 PT**.
- Separate goal: Elgato Marketplace listing live before **Dec 16, 2026** (judging start). The Marketplace is not a submission requirement; never let it block the submission.
- Judges may not own a Stream Deck. Every feature must be demonstrable without hardware through a demo video, the web deck simulator, and Stream Deck Mobile instructions.

## Scope (all must ship)

- **Stream Deck plugin**: keys only. Do not add support for dials, touch strips, Neo info bars or other screens.
- **Art engine**: renders exact frames at each device's native key size. Never downscale from 144 px.
- **Website**: one page with two CTAs, "install extension" and "configure your familiar". The configuration reaches the plugin through a deep link.
- **3D Stream Deck** on the website, built from Elgato's free STEP files, with familiars rendered on the keys. The user supplies a prototype; build on it instead of starting over.
- **MCP server**, delivered with a Kiro power.
- **Kiro Crew app**.
- **Sound**: plugin first, then the website. Light, video-game-style clicks.

## Product rules

- One familiar per Kiro session.
- Every animation communicates what the agent is doing. Do not add animations that are only decorative.
- The "Kiro ghost" may be Kiro's IP. Until its use is verified as allowed, do not ship it as the base familiar, and keep the base familiar swappable.
- Surface priority: Kiro IDE (required), then Crew Gateway, then CLI only if it is cheap and compatible.
- Permissions are safety-critical:
  - On timeout, or when the plugin is unreachable, fall back to Kiro's own permission prompt.
  - Never allow a tool call automatically. Only an explicit user action on the deck may allow it.
  - Show the user what they are approving.
- Configurator: a simple character builder (clothes and items) plus key layout (pick a device, minimal viable layout). No palette editing, no naming. Extend only if time allows.
- Hooks install into the workspace `.kiro/hooks`, not a global location.

## Engineering rules

These may later move into a separate steering file. Do not create that file unless asked.

- TypeScript: strictest tsconfig. ESLint with typescript-eslint `strictTypeChecked` and `stylisticTypeChecked`, plus quality plugins.
- Web performance is a priority: fast load, nothing heavy on the main thread.
- Self-host fonts; no remote font fetch (required for GDPR compliance in Germany).
- Order the HTML `<head>` correctly.
- Provide minimal SEO and an `llms.txt` so automated (agentic) reviewers can read the site.

## Verified Kiro IDE hook behavior (2026-11-28)

- A `PermissionRequest` command hook with `timeout: 0` holds the tool call while it waits.
- The hook allows or denies the call by printing:
  `{"hookSpecificOutput":{"decision":{"behavior":"allow"|"deny"}}}`
- The hook does not fire when permission settings already allow the call.
- While the hook runs, Kiro shows no approval prompt, only "Working" and Cancel. The bridge must enforce its own deadline, then pass through (exit 0, no output) so Kiro's prompt appears.
- Cancel in Kiro kills the hook with a signal and fires PostToolUse with `Exit Code: -1`. The bridge must withdraw the pending request from the deck.
- Hook file changes are picked up by sessions that are already open; no restart needed.
- Every hook event carries `session_id`, also exposed as the env var `KIRO_SESSION_ID`.
- An agent's own development session fires the same hooks as any other session.

## Final gate before submission

Validate the project against the Kiroween judging criteria and submission requirements with several models, each in a clean session, to measure how it scores under automated review. Fix what they find before submitting.
