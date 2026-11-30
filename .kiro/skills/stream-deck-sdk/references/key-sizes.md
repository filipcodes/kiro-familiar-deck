# Native key image size per device

Source: `.kiro/steering/tech.md`, "Native key image size per device" (Elgato HID API and SDK devices pages, checked 2026-11-29).

Rule: render at the native size. When the size is not documented, render at 144 px. Never downscale from 144 px.

| Device | `DeviceType` | Display keys | Render size |
| --- | --- | --- | --- |
| Stream Deck 2019, MK.2, MK.2 Scissor Keys, 15-Key Module | 0 | 15 | 72 × 72 px |
| Original Stream Deck (2017) | 0 | 15 | not documented; render at 144 px |
| Stream Deck Mini, Mini 2022, Mini Discord, 6-Key Module | 1 | 6 | 80 × 80 px |
| Stream Deck XL, XL 2022, 32-Key Module | 2 | 32 | 96 × 96 px |
| Stream Deck Mobile | 3 | up to 64 | not documented; render at 144 px |
| Stream Deck Pedal | 5 | none | no display |
| Stream Deck + | 7 | 8 | 120 × 120 px |
| Stream Deck Neo | 9 | 8 | 96 × 96 px |
| Stream Deck Studio | 10 | 32 | not documented; render at 144 px |
| Virtual Stream Deck | 11 | not documented | not documented; render at 144 px |
| Corsair Galleon 100 SD | 12 | 12 | not documented; render at 144 px |
| Stream Deck + XL | 13 | 36 | 112 × 112 px |

- Corsair G-Keys (4), Corsair Voyager (6) and SCUF Controller (8) have no LCD keys.
- Manifest images stay at 72 × 72 and 144 × 144 (@2x).
- No documented native size exceeds 144 px, so native rendering never downscales from 144 px.
- Open question: whether the Stream Deck app shows a native-size `setImage` image pixel for pixel or rescales it.
