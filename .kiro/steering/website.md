---
inclusion: fileMatch
fileMatchPattern: "packages/website/**"
---

# Website

Engineering rules are in `engineering.md`, `engineering-web.md` and `engineering-plugin.md`. This file does not repeat them. `decisions.md` is the source of truth for product rules.

- One page with two CTAs: "install extension" and "configure your familiar".
- The configuration reaches the plugin through a deep link.
- Configurator scope: a simple character builder (clothes and items) and key layout (pick a device, minimal viable layout). No palette editing, no naming.
- The 3D Stream Deck is built from Elgato's free STEP files, with familiars rendered on the keys. Build on the user's prototype instead of starting over.
- Website sound comes after plugin sound: light, video-game-style clicks.
- The web deck simulator must let judges without Stream Deck hardware see every feature.
