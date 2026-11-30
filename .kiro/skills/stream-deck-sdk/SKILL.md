---
name: stream-deck-sdk
description: Stream Deck plugin SDK facts for keys-only actions (manifest fields, key events, setImage/setTitle/setState, native key sizes, Elgato CLI). Use when writing or changing code or the manifest in packages/plugin, rendering key frames, or validating and packing the plugin.
---

# Stream Deck SDK (keys only)

Full notes and sources: `.kiro/steering/tech.md`, section "Stream Deck SDK (keys only)".

## Scope rule

- Keys only. Never add dials, touch strips, Neo info bars or the manifest `Encoder` object.
- Set `Controllers: ["Keypad"]` explicitly on every action.

## Manifest essentials

- `"$schema": "https://schemas.elgato.com/streamdeck/plugins/manifest.json"`.
- Required: `Actions`, `Author`, `CodePath`, `Description`, `Icon`, `Name`, `OS`, `SDKVersion` (use 3), `Software`, `UUID`, `Version`.
- `UUID` is reverse-DNS (`a-z`, `0-9`, `-`, `.`). `Version` is `major.minor.patch.build`.
- Action UUIDs start with the plugin UUID and never change after publishing.
- Action needs `Icon` (20/40 px, white on transparent), `Name`, `States`, `UUID`.
- State needs `Image` (72 × 72 and 144 × 144 @2x). At most two states.
- Image paths omit the extension; `CodePath` and `PropertyInspectorPath` include it.
- `Nodejs.Version`: `"20"` or `"24"`.

## Action code (`@elgato/streamdeck`)

- Class extends `SingletonAction`, decorated with `@action({ UUID })`.
- Entry file: `streamDeck.actions.registerAction(new MyAction())` per action, then `streamDeck.connect()` last.
- Events: `onKeyDown`, `onKeyUp`, `onWillAppear`, `onWillDisappear`. Check `ev.action.isKey()` in appear/disappear before key-only calls.
- `setImage(image?, { target?, state? })`: plugin file path, base64 data URL or `data:image/svg+xml,…`. SVG, JPEG, PNG, WEBP; no GIF, so animate with repeated `setImage` calls. `undefined` restores the manifest image.
- `setTitle(title?, { target?, state? })`: `undefined` restores the manifest title.
- A user-set image or title wins over `setImage`/`setTitle`.
- `setState(0 | 1)` only for two-state actions. Two states toggle on press unless `DisableAutomaticStates: true`.
- `showOk()` and `showAlert()` give short feedback.

## Key sizes

Render at each device's native size from `references/key-sizes.md`. Never downscale from 144 px.

## Elgato CLI (`@elgato/cli`, command `streamdeck`)

- Needs Node.js 24+ and Stream Deck 7.1+.
- `streamdeck link [path]`: install a `<UUID>.sdPlugin` folder for development.
- `streamdeck restart <uuid>`: reload the plugin and its manifest.
- `streamdeck validate --no-update-check [path]`: use `scripts/validate-plugin.sh <plugin-dir>`.
- `streamdeck pack [-o <dir>] [--version <v>] --no-update-check [path]`: writes `.streamDeckPlugin`; validation must pass first. Exclusions go in `.sdignore`.
- Do not use `streamdeck create` in scripts or CI; it is interactive.
- The exit code of a failed `validate` is undocumented. Check it once after installing `streamdeck` and record it in `tech.md`.
