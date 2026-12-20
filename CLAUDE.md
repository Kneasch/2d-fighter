# 2D Fighter

Phaser 4 + TypeScript + Vite fighting game template. See README.md for the full guide.

## Commands

- `npm run dev` — play in the browser
- `npm test` — unit tests (simulation, sprite frame selection, pixel art tool)
- `npm run typecheck` — TypeScript check
- `npm run art:check` — validate sprites and confirm exports are up to date
- `npm run build` — production web build

Run `npm run typecheck`, `npm test` and `npm run art:check` before committing.

## Layout

- `src/sim/` — game rules. Pure, deterministic TypeScript. Never import Phaser or browser APIs here.
- `src/data/characters/*.json` — frame data per character.
- `src/render/` — Phaser scenes; they only draw the sim state.
- `src/input/`, `src/ai/` — produce one input bitmask per player per tick.
- `art/sprites/` — pixel art sources; `public/assets/sprites/` — exported atlases.
- `tools/pixel/` — pixel art CLI.
- `src-tauri/`, `android/`, `ios/` — native app shells.

## Pixel art

Use the `pixel-art` skill (`.claude/skills/pixel-art/SKILL.md`) for anything involving sprites or animations.
Create and change art only through `node tools/pixel/pixel.mjs`, look at a `preview` before finishing,
and commit sprite sources together with their exports.
