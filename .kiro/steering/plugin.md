---
inclusion: fileMatch
fileMatchPattern: "packages/plugin/**"
---

# Plugin

Engineering rules are in `engineering.md`, `engineering-web.md` and `engineering-plugin.md`. This file does not repeat them. `decisions.md` is the source of truth for product rules.

- Keys only. Do not add support for dials, touch strips, Neo info bars or other screens.
- Show each key frame at the device's native key size, as rendered by the art engine. Never downscale from 144 px.
- One familiar per Kiro session.
- Every animation tells the user what the agent is doing. No purely decorative animations.
- Keep the base familiar swappable. Do not ship the Kiro ghost as the base familiar until its use is verified as allowed.
- Sound ships in the plugin first: light, video-game-style clicks.
- Every plugin feature must be demonstrable without Stream Deck hardware (demo video, web deck simulator, Stream Deck Mobile).
- Permission handling follows `bridge-safety.md`.
