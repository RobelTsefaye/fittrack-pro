# Design: iron and plates

The interface is colourless iron. Colour only ever comes from a training, in the colours of bumper plates, so a day reads at a glance.

## Tone
`src/lib/split-hue.ts` maps a split name to a `Tone` (`hue` + readable `ink`), exercises go through `muscleTone(group)`. Set it on a subtree with `className="tone"` and `style={toneVars(splitTone(name))}`, then use `bg-tone`, `text-tone-ink` and `text-tone-text` (the hue, adjusted to be readable on the page). Without a training the tone is `STEEL`.

| Split | Hue | Ink |
| --- | --- | --- |
| Push, chest | `#ff4b2b` | dark |
| Pull, back | `#2462ff` | white |
| Legs, lower | `#ffc21a` | dark |
| Upper | `#14b8c4` | dark |
| Arms, full body | `#ff8a1f` | dark |
| Cardio | `#ff5c9a` | dark |

## Building blocks
- `src/components/plate/` — `Plate` (front view), `BarbellSide` (progress), `LoadedSide` (plates per side for a weight), `FitTitle` (name set as wide as its box), `CountUp`, `BrandMark`.
- `barbell-scene.tsx` + `plate-3d.ts` — the 3D barbell (three.js, loaded on demand). It draws only while something moves, pauses off screen, frees its WebGL context on unmount and stays empty without WebGL.
- `src/components/ui/choice.tsx` — one value out of a few, all visible. `native-select.tsx` for long lists.
- `src/app/globals.css` — tokens (light and dark), `.field` (full colour surface) with `.field-btn`, `.band`, `.row`, `.chip`, `.switch`, `.title-field`, `.big-field`, `.now-bar`, `.tab-bar`, chart animations.

## Rules
- Primary buttons are white on dark and black on light; on a field they are solid ink (`data-solid`).
- Touch targets are at least 44 px, text contrast at least 4.5:1.
- Numbers use regular figures: Mona Sans' tabular ones have a slashed zero.
- Every animation has a `prefers-reduced-motion` version.
- The app icon is the brand mark on push red: `public/icons/app-icon.svg`, the PNGs and the iOS icon and splash are rendered from it.

The Apple Watch app and the iOS widgets still use their own palette (`WatchTheme.swift`, see `apple-watch.md`).

## Phone layout (reference: iPhone 15 Pro, 393 × 852)
- One 16 px margin left and right for everything; colour fields have a 32 px radius and 16–20 px padding.
- Bars dock at the bottom, 8 px apart: tab bar, running training (`.now-bar`), rest timer (`.rest-bar`). `--dock` is the height of the tab bar with its gap, `--docked` what sits above it; pages, full-height fields and `.dock-ground` (closes the page off behind the bars) use both.
- Nothing scrolls through behind the clock and the Dynamic Island. Only the four tab pages show their name in the top bar once scrolled.
- A running session keeps its clock in the top row on phones, so the first set is on screen when it opens.
- The rest timer shows every control at once, in thumb reach; when the rest is over, one tap clears it.
