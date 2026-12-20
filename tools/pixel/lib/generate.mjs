// Generators build a complete sprite from a few options. Add new ones to `generators` at the bottom.
import { shade } from './image.mjs';
import { lerpPose, makeBody, mergePose, renderPose } from './rig.mjs';
import { EMPTY } from './sprite.mjs';

/** Small seeded random generator so results are repeatable. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOPS = ['#e5484d', '#3e63dd', '#30a46c', '#f76b15', '#8e4ec6', '#e93d82', '#12a594', '#ffc53d'];
const SKINS = ['#f1c9a5', '#e0ac7e', '#c68642', '#8d5524', '#5c3a21'];
const HAIRS = ['#2b1d0e', '#1a1c2c', '#6b4423', '#d6b370', '#b33a1e', '#e8e8e8'];
const BOTTOMS = ['#2f3b52', '#3b3b3b', '#5a4634', '#ffffff', '#1f4e79'];
const HAIR_STYLES = ['short', 'headband', 'bald'];

// Key poses for a fighter in a guard stance. See rig.mjs for what the numbers mean.
const GUARD = { lean: 6, armF: [35, 145], armB: [15, 125], legF: [22, -4], legB: [-16, -30] };
const pose = (patch) => mergePose(GUARD, patch);

const FIGHTER_POSES = {
  idle: {
    fps: 6, loop: true,
    frames: [pose({}), pose({ legF: [26, -8], legB: [-19, -34], armF: [36, 143] }), pose({ legF: [29, -11], legB: [-22, -37], armF: [37, 141] }), pose({ legF: [26, -8], legB: [-19, -34], armF: [36, 143] })],
  },
  walk: {
    fps: 10, loop: true,
    frames: [0, 1, 2, 3, 4, 5].map((i) => {
      const p = (i / 6) * Math.PI * 2;
      const swing = (phase) => {
        const s = Math.sin(p + phase);
        const lift = Math.max(0, Math.cos(p + phase));
        return [3 + 24 * s, 3 + 24 * s - 8 - 34 * lift];
      };
      return pose({ legF: swing(0), legB: swing(Math.PI), armF: [35 - 6 * Math.sin(p), 145], armB: [15 + 6 * Math.sin(p), 125] });
    }),
  },
  jump: {
    fps: 8, loop: false,
    frames: [
      pose({ lean: 4, armF: [60, 150], armB: [30, 140], legF: [45, -25], legB: [5, -55] }),
      pose({ lean: 10, armF: [50, 140], armB: [20, 120], legF: [65, -35], legB: [25, -70] }),
      pose({ lean: 0, armF: [80, 160], armB: [-40, 150], legF: [20, 0], legB: [-12, -28] }),
    ],
  },
  light: {
    fps: 12, loop: false,
    frames: [
      pose({ lean: 2, armF: [5, 120], armB: [30, 135] }),
      pose({ lean: 16, x: 2, armF: [90, 90], armB: [-15, 110], legF: [30, -2], legB: [-24, -34] }),
      pose({ lean: 10, armF: [60, 125], armB: [5, 120] }),
    ],
  },
  heavy: {
    fps: 10, loop: false,
    frames: [
      pose({ lean: -6, armF: [25, 130], armB: [-20, 100], legF: [80, -5], legB: [-3, -6] }),
      pose({ lean: -22, armF: [10, 110], armB: [-45, 60], legF: [84, 84], legB: [-4, -8] }),
      pose({ lean: -8, armF: [25, 130], armB: [-15, 105], legF: [55, 0], legB: [-6, -12] }),
    ],
  },
  hitstun: {
    fps: 10, loop: false,
    frames: [
      pose({ lean: -22, head: -18, x: -2, armF: [-25, 40], armB: [-55, 0], legF: [14, -12], legB: [-24, -40] }),
      pose({ lean: -12, head: -8, x: -1, armF: [5, 90], armB: [-30, 60], legF: [18, -8], legB: [-20, -34] }),
    ],
  },
  block: {
    fps: 8, loop: true,
    frames: [
      pose({ lean: -4, head: 6, armF: [75, 172], armB: [62, 168], legF: [28, -10], legB: [-22, -40] }),
      pose({ lean: -6, head: 6, x: -1, armF: [72, 170], armB: [60, 166], legF: [30, -12], legB: [-24, -42] }),
    ],
  },
  ko: {
    fps: 8, loop: false,
    frames: [
      pose({ lean: -38, head: -20, armF: [-40, 20], armB: [-70, -20], legF: [25, 5], legB: [-10, -30] }),
      pose({ lean: -68, head: -10, y: 3, armF: [-80, -40], armB: [-110, -70], legF: [55, 40], legB: [20, 0] }),
      pose({ lean: -90, head: 0, armF: [-95, -80], armB: [-120, -100], legF: [88, 96], legB: [82, 90] }),
    ],
  },
};

/**
 * A complete fighter with every animation the game uses.
 * Options: name, color, skin, hair, pants, shoes, accent, hairStyle, height, bulk, seed, width, canvasHeight.
 */
function fighter(options) {
  const rand = seeded(Number(options.seed ?? 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  // Always draw the random picks in the same order so a seed gives the same look.
  const random = { color: pick(TOPS), skin: pick(SKINS), hair: pick(HAIRS), pants: pick(BOTTOMS), hairStyle: pick(HAIR_STYLES) };
  const o = { shoes: '#3a2a22', accent: '#ffd166', height: 64, bulk: 1, width: 96, canvasHeight: 80, ...random, ...options };
  const size = [Number(o.width), Number(o.canvasHeight)];
  const anchor = [size[0] / 2, size[1] - 1];
  const body = makeBody({ height: Number(o.height), bulk: Number(o.bulk), hair: o.hairStyle });

  const sprite = {
    format: 1,
    name: o.name,
    kind: 'fighter',
    size,
    anchor,
    palette: {
      [EMPTY]: null,
      o: '#1a1c2c',
      s: o.skin, S: shade(o.skin, -0.25),
      t: o.color, T: shade(o.color, -0.3),
      b: o.pants, B: shade(o.pants, -0.3),
      f: o.shoes, h: o.hair, e: '#1a1c2c', a: o.accent, w: '#ffffff',
    },
    rig: { type: 'humanoid', body },
    frames: {},
    animations: {},
  };
  for (const [anim, def] of Object.entries(FIGHTER_POSES)) {
    const names = def.frames.map((p, i) => {
      const name = `${anim}_${i}`;
      sprite.frames[name] = { rows: renderPose(p, body, size, anchor), pose: lerpPose(p, p, 0) };
      return name;
    });
    sprite.animations[anim] = { frames: names, fps: def.fps, loop: def.loop };
  }
  return sprite;
}

export const generators = {
  fighter: {
    describe: 'A humanoid fighter with idle, walk, jump, light, heavy, hitstun, block and ko animations.',
    options: '--color --skin --hair --pants --shoes --accent (#rrggbb)  --hair-style short|headband|bald  --height 64  --bulk 1  --seed 1',
    run: fighter,
  },
};
