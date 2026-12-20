---
name: pixel-art
description: Create, edit, animate, preview and export pixel art for this game with the tools/pixel CLI. Use for any request about sprites, characters' looks, animations, palettes, recolours, sprite sheets or atlases, including "make a new fighter", "fix the kick animation" or "add an alternate colour".
---

# Pixel art for the game

All art goes through one dependency-free CLI. Always pass `--json` when you need to read the result.

```bash
node tools/pixel/pixel.mjs help          # every command
node tools/pixel/pixel.mjs edit --help   # drawing ops
node tools/pixel/pixel.mjs pose --help   # skeleton poses
```

| Thing | Where |
|---|---|
| Sprite sources (text, committed) | `art/sprites/<name>.sprite.json` |
| Exported atlases the game loads (committed) | `public/assets/sprites/<name>.png` + `.json` |
| Previews for checking your work (not committed) | `art/.preview/` |
| The tool | `tools/pixel/pixel.mjs`, `tools/pixel/lib/*.mjs` |

## The loop

1. **Look**: `info <sprite>`, then `preview <sprite>` and open the PNG it writes with the Read tool.
   Never judge art from the JSON alone. For exact pixel coordinates use `show <sprite> <frame>`.
2. **Change**: `generate`, `edit`, `pose`, `tween`, `anim`, `palette` (below).
3. **Check**: `preview` again and look. Repeat until it reads well at game size.
4. **Ship**: `npm run art:export`, then `npm run art:check` and `npm test`. Commit the source and the exports together.

## Sprite files

```json
{
  "format": 1, "name": "coin", "size": [8, 8], "anchor": [4, 7],
  "palette": { ".": null, "o": "#1a1c2c", "y": "#ffd166" },
  "frames": { "frame_0": { "x": 2, "y": 1, "pixels": [".oo.", "oyyo", "oyyo", ".oo."] } },
  "animations": { "spin": { "frames": ["frame_0"], "fps": 8, "loop": true } }
}
```

- One character per pixel; each character is a palette key. `.` is always transparent.
- A frame stores only its non-empty box: `pixels` is placed at `x`, `y` on the canvas. Coordinates everywhere else
  (ops, `show`) are full-canvas, from the top-left.
- `anchor` is the pixel the game puts at the fighter's feet (bottom centre). Art faces **right**; the game mirrors it.
- You may edit the JSON by hand, but prefer the commands: they keep the file valid. Run `validate` after hand edits.
- Fighter files are about 55 KB. Do not read them whole; use `info` and `show`.

## Common tasks

**New fighter** (all eight animations the game needs, from a skeleton):

```bash
node tools/pixel/pixel.mjs generate fighter ninja --color "#2fc27a" --hair-style spiky --height 44 --bulk 0.95
```

- The house style is **chibi**: big head, stubby limbs, a 64x64 canvas and a 40 to 46 pixel tall character.
  Keep sprites at 64x64 or smaller; export at a higher `--scale` when sharper art is needed, never redraw bigger.
- `--hair-style short|spiky|headband|bald`, `--bulk` for build (0.8 slim to 1.2 stocky), `--proportions classic`
  for realistic proportions (needs a wider canvas, e.g. `--width 80`). Omitted colours and hair style are picked from `--seed`.
- If a pose leaves the canvas, `generate` stops and says which frame; lower `--height`.

Then add `"sprite": "ninja"` to the character's file in `src/data/characters/`, set its `height` to the standing
height `info`/`preview` shows, and fit its `width` and move `hitbox`es to the art (see "How the game uses it").

**Alternate colours**: `recolor brawler brawler_p2 --set t=#8e4ec6,T=#5c3280`. Fighter palette keys:
`o` outline, `s`/`S` skin and its shade, `t`/`T` top, `b`/`B` bottoms, `f` shoes, `h` hair, `e` eyes and mouth,
`w` eye shine, `p` blush, `a` accent (headband).

**Change a pose** (rigged sprites only; `info` says "rigged"). Angles are degrees: 0 = down, 90 = forward, -90 = back,
180 = up. Limbs are `[upper, lower]`; `armF`/`legF` are nearest the camera. `face` sets the expression:
`normal`, `shout` (attacking), `hurt` or `ko`.

```bash
node tools/pixel/pixel.mjs pose brawler heavy_1 --pose '{"legF":[100,100],"lean":-34,"face":"shout"}'
```

**New animation from key poses**:

```bash
node tools/pixel/pixel.mjs tween brawler uppercut --count 5 --fps 12 --no-loop \
  --keys '["idle_0", {"lean":-10,"armF":[20,150]}, {"lean":12,"armF":[150,175]}]'
```

Re-posing redraws a frame from the skeleton and discards hand edits to it, so pose first and paint details after.

**Paint details** on one frame, several, a whole animation (`anim:walk`) or `all`:

```bash
node tools/pixel/pixel.mjs edit brawler --frame anim:idle --ops '[
  {"op":"rect","x":28,"y":44,"w":6,"h":1,"c":"a"},
  {"op":"rows","x":30,"y":40,"rows":["ww","w "]}
]'
```

The `rows` op stamps literal text (space = leave unchanged) and is the easiest way to place a hand-drawn detail.

**Sprites without a skeleton** (effects, items, stage pieces): `new`, then `edit`, `frame copy`, and `anim set`.

**Bring in outside art**: `import sheet.png hero --grid 32x32 --anim idle --fps 8` (add `--append` for more animations).

## How the game uses it

- `export` trims and packs frames into an atlas. Its JSON `meta` carries `origin` (the anchor as a fraction) and
  `animations`. `src/render/FightScene.ts` loads it with `this.load.atlas`.
- `src/render/sprites.ts` picks the frame from the simulation state, not a timer. For attacks: frame 0 shows during
  startup, frame 1 while the hitbox is active, the rest during recovery. Make frame 1 of `light` and `heavy` the
  fully extended pose, reaching about as far as the move's `hitbox` in the character JSON (press B in game to see it).
- Hurtboxes and hitboxes are in the same units as sprite pixels, measured from the anchor: `x` forward, `y` up is
  negative. Character `width`/`height` should cover the idle pose.
- A sprite with `"kind": "fighter"` must have `idle, walk, jump, light, heavy, hitstun, block, ko`; `validate` enforces it.
  `jump` frames are rising, peak, falling. `hitstun` and `ko` hold their last frame.

## Extending the tool

- New drawing op: add a `case` in `tools/pixel/lib/ops.mjs` and a line to `OPS_HELP`.
- New generator: add an entry to `generators` in `tools/pixel/lib/generate.mjs`.
- New command: add a function to `commands` in `tools/pixel/pixel.mjs` and a line to `HELP`.
- Cover it in `tests/pixel.test.mjs`.
