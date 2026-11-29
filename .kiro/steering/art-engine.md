---
inclusion: fileMatch
fileMatchPattern: "packages/art-engine/**"
---

# Art engine

Engineering rules are in `engineering.md`, `engineering-web.md` and `engineering-plugin.md`. This file does not repeat them. `decisions.md` is the source of truth for product rules.

- Render exact frames at each device's native key size. Never downscale from 144 px.
- Render for keys only. No frames for dials, touch strips, Neo info bars or other screens.
- Every animation tells the user what the agent is doing. No purely decorative animations.
- Keep the base familiar swappable. Do not ship the Kiro ghost as the base familiar until its use is verified as allowed.
- Character options are clothes and items only. No palette editing.
