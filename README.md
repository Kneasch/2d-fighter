# 2D Fighter Template

A small, readable 2D fighting game template: [Phaser 4](https://phaser.io) + TypeScript + [Vite](https://vite.dev).
It runs in any modern browser on desktop, phone or tablet, with keyboard, gamepad and touch controls.

## Run it

```bash
npm install
npm run dev      # dev server with hot reload
npm test         # simulation unit tests
npm run build    # static site in dist/, host it anywhere
```

## Controls

| | Move | Jump | Light | Heavy |
|---|---|---|---|---|
| Player 1 | A / D | W | F | G |
| Player 2 | ← / → | ↑ | K | L |
| Gamepad | D-pad / stick | Up | X or A | Y or B |
| Touch | on-screen buttons | | | |

Hold away from your opponent to block. `Esc` or `P` (Start on a gamepad) pauses. `B` shows hitboxes.

## How it is organised

```
src/
  sim/      Game rules. Plain TypeScript, no Phaser, no browser APIs.
  data/     Characters as JSON frame data.
  ai/       CPU opponent.
  input/    Keyboard, gamepad and touch, all producing the same input format.
  render/   Phaser scenes that draw the sim state.
tests/      Vitest tests for src/sim.
```

The key idea is that **the simulation is separate from Phaser**:

- `stepMatch(match, [p1Input, p2Input])` advances the whole game by exactly one tick (1/60 s).
- `Match` is plain data, so it can be snapshotted, tested, replayed or sent over a network.
- Each player's input is one number per tick (a bitmask). Keyboard, gamepad, touch and the CPU all produce it.
- `FightScene` runs the sim on a fixed timestep and paints the result, so the game plays the same at any refresh rate.

## Extending it

- **New character:** copy a file in `src/data/characters/`, change the numbers, and list it in `index.ts`.
- **New move:** add it to `MoveName` in `src/sim/types.ts`, give it frame data in the JSON, and map a button to it in `stepFighter`.
- **Sprites:** fighters are drawn as rectangles in `FightScene.draw()`. Replace them with Phaser sprites and pick the animation from `fighter.state` and `fighter.stateFrame`.
- **Sound and effects:** `FightScene.onEvents()` receives every hit and block.
- **Online play:** the sim is deterministic and input-driven, which is what rollback netcode needs.
- **App stores / desktop:** wrap the `dist/` folder with [Capacitor](https://capacitorjs.com) (iOS, Android) or [Tauri](https://tauri.app) (Windows, macOS, Linux).

Not included yet: crouching, air attacks, throws, special-move motions, character select, audio.
