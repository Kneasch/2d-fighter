// Generators build a complete sprite from a few options. Add new ones to `generators` at the bottom.
import { shade } from './image.mjs';
import { HAIR_STYLES, lerpPose, makeBody, mergePose, renderPose } from './rig.mjs';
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

const TOPS = ['#ff5c5c', '#4d7cff', '#2fc27a', '#ff8c2e', '#a463f2', '#ff5fa2', '#1fb5a8', '#ffc53d'];
const SKINS = ['#ffd9b8', '#f1c09a', '#d99a6c', '#a86b45', '#6e4630'];
const HAIRS = ['#3b2414', '#1a1c2c', '#7a4a26', '#f2c14e', '#e0482f', '#f4f4f4', '#5b6ee1', '#ff7eb6'];
const BOTTOMS = ['#2f3b52', '#3b3b4f', '#6b4a35', '#f2f2f2', '#2a5a9c'];

// Key poses. See rig.mjs for what the numbers mean. Chibi limbs are short, so poses are exaggerated.
const GUARD = { lean: 8, armF: [55, 120], armB: [35, 110], legF: [25, -5], legB: [-20, -32] };
const pose = (patch) => mergePose(GUARD, patch);

const FIGHTER_POSES = {
  idle: {
    // A springy bounce: knees bend, then straighten with a little lift.
    fps: 8, loop: true,
    frames: [
      pose({}),
      pose({ legF: [34, -16], legB: [-28, -44], armF: [58, 125], lean: 10 }),
      pose({ legF: [40, -24], legB: [-34, -54], armF: [62, 130], armB: [40, 118], lean: 12 }),
      pose({ legF: [34, -16], legB: [-28, -44], armF: [58, 125], lean: 10 }),
    ],
  },
  walk: {
    // Bouncy steps: the body pops up as each foot passes under it.
    fps: 12, loop: true,
    frames: [0, 1, 2, 3, 4, 5].map((i) => {
      const p = (i / 6) * Math.PI * 2;
      const swing = (phase) => {
        const s = Math.sin(p + phase);
        const lift = Math.max(0, Math.cos(p + phase));
        return [4 + 32 * s, 4 + 32 * s - 10 - 50 * lift];
      };
      return pose({
        y: Math.round(Math.abs(Math.sin(p)) * 2),
        legF: swing(0), legB: swing(Math.PI),
        armF: [55 - 15 * Math.sin(p), 120], armB: [35 + 15 * Math.sin(p), 110],
      });
    }),
  },
  jump: {
    // Rising, tucked at the peak, stretching out to land.
    fps: 8, loop: false,
    frames: [
      pose({ lean: 0, armF: [160, 175], armB: [140, 170], legF: [10, -20], legB: [-15, -45], face: 'shout' }),
      pose({ lean: 18, armF: [70, 160], armB: [40, 150], legF: [95, 0], legB: [70, -30] }),
      pose({ lean: -4, armF: [120, 160], armB: [-60, -30], legF: [15, 0], legB: [-10, -15] }),
    ],
  },
  light: {
    // Quick jab: wind up, full extension (the hitting frame), recover.
    fps: 12, loop: false,
    frames: [
      pose({ lean: 0, armF: [10, 130], armB: [35, 140], face: 'shout' }),
      pose({ lean: 20, x: 2, armF: [92, 92], armB: [-30, 90], legF: [35, -4], legB: [-28, -38], face: 'shout' }),
      pose({ lean: 12, armF: [65, 130], armB: [15, 130] }),
    ],
  },
  heavy: {
    // Big kick: chamber, full extension (the hitting frame), recover.
    fps: 10, loop: false,
    frames: [
      pose({ lean: -10, armF: [60, 150], armB: [-30, 90], legF: [95, -20], legB: [-2, -6], face: 'shout' }),
      pose({ lean: -34, x: 3, armF: [60, 120], armB: [-80, -30], legF: [100, 100], legB: [-6, -10], face: 'shout' }),
      pose({ lean: -6, armF: [40, 145], armB: [-15, 110], legF: [60, 10], legB: [-6, -12] }),
    ],
  },
  hitstun: {
    fps: 10, loop: false,
    frames: [
      pose({ lean: -28, head: -15, x: -3, y: 2, armF: [-40, 60], armB: [-80, 10], legF: [30, 0], legB: [-30, -50], face: 'hurt' }),
      pose({ lean: -14, head: -6, x: -1, armF: [10, 100], armB: [-40, 70], legF: [24, -10], legB: [-24, -40], face: 'hurt' }),
    ],
  },
  block: {
    // Arms up in front of the face, crouched a little.
    fps: 8, loop: true,
    frames: [
      pose({ lean: -6, head: 4, armF: [100, 175], armB: [85, 170], legF: [35, -18], legB: [-28, -46] }),
      pose({ lean: -8, head: 4, x: -1, armF: [97, 172], armB: [82, 168], legF: [38, -21], legB: [-30, -49] }),
    ],
  },
  ko: {
    // Knocked off the feet, then flat on the back.
    fps: 8, loop: false,
    frames: [
      pose({ lean: -45, head: -20, y: 4, armF: [-60, 30], armB: [-100, -30], legF: [40, 20], legB: [10, -20], face: 'ko' }),
      pose({ lean: -75, head: -10, x: 6, armF: [-120, -60], armB: [-150, -100], legF: [80, 60], legB: [50, 30], face: 'ko', y: 2 }),
      pose({ lean: -90, head: 0, x: 8, armF: [-100, -80], armB: [-130, -110], legF: [90, 100], legB: [84, 92], face: 'ko' }),
    ],
  },
};

/**
 * A complete fighter with every animation the game uses.
 * Options: name, color, skin, hair, pants, shoes, accent, hairStyle, proportions, height, bulk, seed, width, canvasHeight.
 */
function fighter(options) {
  const rand = seeded(Number(options.seed ?? 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  // Always draw the random picks in the same order so a seed gives the same look.
  const random = { color: pick(TOPS), skin: pick(SKINS), hair: pick(HAIRS), pants: pick(BOTTOMS), hairStyle: pick(HAIR_STYLES) };
  const o = {
    shoes: '#3a2a22', accent: '#ffd166', proportions: 'chibi', height: 48, bulk: 1, width: 64, canvasHeight: 64,
    ...random, ...options,
  };
  const size = [Number(o.width), Number(o.canvasHeight)];
  const anchor = [size[0] / 2, size[1] - 1];
  const body = makeBody({ height: Number(o.height), bulk: Number(o.bulk), hair: o.hairStyle, proportions: o.proportions });

  const sprite = {
    format: 1,
    name: o.name,
    kind: 'fighter',
    size,
    anchor,
    palette: {
      [EMPTY]: null,
      o: '#1a1c2c',
      s: o.skin, S: shade(o.skin, -0.22),
      t: o.color, T: shade(o.color, -0.28),
      b: o.pants, B: shade(o.pants, -0.28),
      f: o.shoes, h: o.hair, e: '#1a1c2c', w: '#ffffff', p: '#ff8fa3', a: o.accent,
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
  const tooBig = Object.entries(sprite.frames).filter(([, f]) => f.rows[0].includes('o') || f.rows.some((r) => r[0] !== EMPTY || r.at(-1) !== EMPTY));
  if (tooBig.length) throw Object.assign(new Error(`the fighter does not fit a ${size.join('x')} canvas (${tooBig.map(([n]) => n).join(', ')}); lower --height or raise --width/--canvas-height`), { name: 'UserError' });
  return sprite;
}

export const generators = {
  fighter: {
    describe: 'A humanoid fighter with idle, walk, jump, light, heavy, hitstun, block and ko animations.',
    options: '--color --skin --hair --pants --shoes --accent (#rrggbb)  --hair-style short|spiky|headband|bald  --proportions chibi|classic  --height 48  --bulk 1  --seed 1  --width 64 --canvas-height 64',
    run: fighter,
  },
};
