// A simple 2D humanoid skeleton, drawn from the side and facing right.
//
// A pose is a set of angles in degrees. For limbs, 0 points straight down, 90 points forward
// (the way the character faces), -90 points backward and 180 points up. Each limb is [upper, lower]
// and both angles are absolute, e.g. "armF": [90, 90] is a straight punch, "legF": [85, 85] a high kick.
//
//   lean   torso tilt: 0 upright, positive leans forward, -90 lies on its back
//   head   extra head tilt on top of the lean
//   armF / legF   the limbs nearest the camera;  armB / legB   the far-side limbs (drawn darker)
//   x, y   shift the whole body forward / up, in pixels
//   face   expression: "normal", "shout" (attacking), "hurt" or "ko"
//
// The body is always placed so its lowest point rests on the ground line (the sprite's anchor row).
import { EMPTY } from './sprite.mjs';

export const DEFAULT_POSE = { x: 0, y: 0, lean: 0, head: 0, armF: [0, 0], armB: [0, 0], legF: [0, 0], legB: [0, 0], face: 'normal' };
export const FACES = ['normal', 'shout', 'hurt', 'ko'];
export const PROPORTIONS = ['chibi', 'classic'];
export const HAIR_STYLES = ['short', 'spiky', 'headband', 'bald'];

/**
 * Body measurements in pixels for a character about `height` pixels tall.
 * `proportions`: "chibi" (big head, stubby limbs) or "classic" (realistic). `bulk` scales the thickness.
 */
export function makeBody({ height = 48, bulk = 1, hair = 'short', proportions = 'chibi' } = {}) {
  if (!PROPORTIONS.includes(proportions)) throw new Error(`proportions must be one of ${PROPORTIONS.join(', ')}`);
  if (!HAIR_STYLES.includes(hair)) throw new Error(`hair style must be one of ${HAIR_STYLES.join(', ')}`);
  const chibi = proportions === 'chibi';
  // Calibrated so a neutral standing pose is about `height` pixels tall.
  const k = height / (chibi ? 44 : 64);
  const len = (n) => Math.round(n * k * 2) / 2;
  const thick = (n) => Math.max(2, Math.round(n * Math.sqrt(k) * bulk));
  const sizes = chibi
    ? {
        legUpper: len(6), legLower: len(6), torso: len(10), neck: len(-1.5),
        headW: len(21), headH: len(19),
        armUpper: len(6), armLower: len(6),
        legThick: thick(7), armThick: thick(5), torsoThick: thick(13),
      }
    : {
        legUpper: len(14), legLower: len(15), torso: len(19), neck: len(1),
        headW: thick(11), headH: len(12),
        armUpper: len(10), armLower: len(10),
        legThick: thick(6), armThick: thick(5), torsoThick: thick(12),
      };
  return { ...sizes, proportions, hair };
}

const rad = (deg) => (deg * Math.PI) / 180;
/** Unit vector for a limb angle, in body space (x forward, y up). */
const limbDir = (deg) => [Math.sin(rad(deg)), -Math.cos(rad(deg))];
const add = (p, d, len) => [p[0] + d[0] * len, p[1] + d[1] * len];

export const mergePose = (base, patch) => ({ ...DEFAULT_POSE, ...base, ...patch });

/** Throw a readable error unless `patch` is a valid (partial) pose. Returns it unchanged. */
export function checkPose(patch, where = 'pose') {
  const fail = (msg) => { const e = new Error(`${where}: ${msg}`); e.name = 'UserError'; throw e; };
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) fail('must be a JSON object like {"lean":10,"armF":[90,90]}');
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULT_POSE)) fail(`unknown key "${key}" (keys: ${Object.keys(DEFAULT_POSE).join(', ')})`);
    if (key === 'face') {
      if (!FACES.includes(value)) fail(`"face" must be one of ${FACES.map((f) => `"${f}"`).join(', ')}`);
    } else if (Array.isArray(DEFAULT_POSE[key])) {
      if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite)) fail(`"${key}" must be [upper, lower] angles, e.g. [90, 90]`);
    } else if (!Number.isFinite(value)) fail(`"${key}" must be a number`);
  }
  return patch;
}

/** Blend two poses; t = 0 gives `a`, t = 1 gives `b`. */
export function lerpPose(a, b, t) {
  const mix = (x, y) => Math.round((x + (y - x) * t) * 10) / 10;
  const out = {};
  for (const key of Object.keys(DEFAULT_POSE)) {
    const x = a[key] ?? DEFAULT_POSE[key], y = b[key] ?? DEFAULT_POSE[key];
    if (typeof x === 'string') out[key] = t < 0.5 ? x : y; // e.g. the face switches halfway
    else out[key] = Array.isArray(x) ? x.map((v, i) => mix(v, y[i])) : mix(x, y);
  }
  return out;
}

/** Joint positions in body space, with the lowest point of the body on y = 0. */
export function solve(poseIn, body) {
  const pose = mergePose({}, poseIn);
  const up = [Math.sin(rad(pose.lean)), Math.cos(rad(pose.lean))];
  const headUp = [Math.sin(rad(pose.lean + pose.head)), Math.cos(rad(pose.lean + pose.head))];
  const hip = [0, 0];
  const top = add(hip, up, body.torso);
  const shoulder = add(hip, up, body.torso - body.armThick / 2);
  const head = add(top, headUp, body.neck + body.headH / 2);
  const limb = (from, [a1, a2], l1, l2) => {
    const mid = add(from, limbDir(a1), l1);
    return { from, mid, end: add(mid, limbDir(a2), l2), lower: a2 };
  };
  const j = {
    hip, top, shoulder, head, headUp,
    armF: limb(shoulder, pose.armF, body.armUpper, body.armLower),
    armB: limb(shoulder, pose.armB, body.armUpper, body.armLower),
    legF: limb(hip, pose.legF, body.legUpper, body.legLower),
    legB: limb(hip, pose.legB, body.legUpper, body.legLower),
  };
  const lowest = Math.min(
    hip[1] - body.torsoThick / 2, top[1] - body.torsoThick / 2, head[1] - body.headH / 2,
    j.legF.mid[1] - body.legThick / 2, j.legF.end[1] - body.legThick / 2,
    j.legB.mid[1] - body.legThick / 2, j.legB.end[1] - body.legThick / 2,
  );
  const offset = [pose.x, pose.y - lowest];
  const move = (p) => [p[0] + offset[0], p[1] + offset[1]];
  for (const key of ['hip', 'top', 'shoulder', 'head']) j[key] = move(j[key]);
  for (const key of ['armF', 'armB', 'legF', 'legB']) {
    j[key] = { ...j[key], from: move(j[key].from), mid: move(j[key].mid), end: move(j[key].end) };
  }
  return j;
}

/**
 * Draw a pose. Returns the frame as rows of palette characters.
 * Palette characters used: o outline, s/S skin, t/T top, b/B bottoms, f shoes, h hair, e eye, w eye shine,
 * p blush, a accent.
 */
export function renderPose(poseIn, body, [width, height], [anchorX, anchorY]) {
  const pose = mergePose({}, poseIn);
  const j = solve(pose, body);
  const canvas = Array.from({ length: height }, () => Array(width).fill(EMPTY));
  // Body space → canvas space (continuous; pixel (i, j) covers i..i+1, j..j+1).
  const cv = ([x, y]) => [anchorX + 0.5 + x, anchorY + 1 - y];

  const newLayer = () => Array.from({ length: height }, () => Array(width).fill(null));
  const disc = (layer, [cx, cy], r, c) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) layer[y][x] = c;
      }
    }
  };
  const capsule = (layer, a, b, thick, c) => {
    const [ax, ay] = cv(a), [bx, by] = cv(b);
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) + 1;
    for (let i = 0; i <= steps; i++) disc(layer, [ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps], thick / 2, c);
  };
  // Stamp a layer onto the canvas with a 1px outline, so overlapping limbs stay readable.
  const stamp = (layer) => {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!layer[y][x]) continue;
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && !layer[ny][nx]) canvas[ny][nx] = 'o';
        }
      }
    }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (layer[y][x]) canvas[y][x] = layer[y][x];
  };

  const arm = (limb, sleeve, skin) => {
    const layer = newLayer();
    capsule(layer, limb.from, limb.mid, body.armThick, sleeve);
    capsule(layer, limb.mid, limb.end, body.armThick - 1, skin);
    disc(layer, cv(limb.end), body.armThick / 2 + (body.proportions === 'chibi' ? 1 : 0.3), skin); // fist
    stamp(layer);
  };
  const leg = (limb, cloth) => {
    const layer = newLayer();
    capsule(layer, limb.from, limb.mid, body.legThick, cloth);
    capsule(layer, limb.mid, limb.end, body.legThick - 1, cloth);
    // The foot points 90 degrees "forward" of the shin.
    const chibi = body.proportions === 'chibi';
    capsule(layer, limb.end, add(limb.end, limbDir(limb.lower + 90), body.legThick * (chibi ? 0.55 : 0.6)), body.legThick - (chibi ? 0 : 1), 'f');
    stamp(layer);
  };
  const torso = () => {
    const layer = newLayer();
    capsule(layer, j.hip, j.top, body.torsoThick, 't');
    disc(layer, cv(j.hip), body.torsoThick / 2, 'b'); // hips
    stamp(layer);
  };
  const head = () => {
    const layer = newLayer();
    const [cx, cy] = cv(j.head);
    const upAxis = j.headUp, fwdAxis = [upAxis[1], -upAxis[0]];
    const rw = body.headW / 2, rh = body.headH / 2;
    const chibi = body.proportions === 'chibi';
    // Head-space coordinates of a canvas pixel: u towards the top of the head, v towards the face.
    const local = (x, y) => {
      const dx = x + 0.5 - cx, dy = -(y + 0.5 - cy);
      return [dx * upAxis[0] + dy * upAxis[1], dx * fwdAxis[0] + dy * fwdAxis[1]];
    };
    const reach = Math.ceil(Math.max(rw, rh) + 4);
    for (let y = Math.floor(cy - reach); y <= Math.ceil(cy + reach); y++) {
      for (let x = Math.floor(cx - reach); x <= Math.ceil(cx + reach); x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const [u, v] = local(x, y);
        // Chibi heads are a rounded square, classic heads an ellipse.
        const p = chibi ? 3 : 2;
        const inside = Math.abs(v / rw) ** p + Math.abs(u / rh) ** p <= 1;
        // Spiky hair: four triangular spikes swept back over the top of the head.
        let spike = false;
        if (body.hair === 'spiky' && u > rh * 0.5) {
          const sweep = v + (u - rh * 0.5) * 0.7; // lean the spikes backwards
          const along = (sweep + rw * 0.95) / (rw * 1.7); // 0..1 across the top, back to front
          const tall = rh * 0.32 + 2;
          const frac = (along * 4) % 1;
          spike = along >= 0 && along <= 1 && u - rh * 0.6 < tall * (1 - Math.abs(frac - 0.5) * 2);
        }
        if (!inside && !spike) continue;
        let c = 's';
        if (body.hair === 'short' || body.hair === 'spiky') {
          // Cap of hair, a fringe that dips over the forehead, and the back of the head.
          const fringe = u > rh * (0.28 + 0.12 * Math.sin(v * 1.3)) && v > -rw * 0.2;
          if (u > rh * 0.45 || fringe || (v < -rw * 0.35 && u > -rh * 0.45) || spike) c = 'h';
        } else if (body.hair === 'headband') {
          if (u > rh * 0.62 || (v < -rw * 0.4 && u > -rh * 0.3)) c = 'h';
          else if (u > rh * 0.3) c = 'a';
        }
        layer[y][x] = c;
      }
    }
    // Ponytail-style headband tails flying out behind.
    if (body.hair === 'headband') {
      const tail = add(add(j.head, upAxis, rh * 0.45), fwdAxis, -rw - 1);
      const [tx, ty] = cv(tail);
      for (const [ox, oy] of [[0, 0], [-1, 0], [-1, 1], [-2, 1], [-3, 2], [-2, 0], [-3, 0]]) {
        const px = Math.floor(tx) + ox * Math.sign(fwdAxis[0] || 1), py = Math.floor(ty) + oy;
        if (layer[py]?.[px] !== undefined) layer[py][px] = 'a';
      }
    }
    // Face, drawn upright on the canvas whatever the head tilt so it always reads.
    const put = (px, py, c) => { if (layer[py]?.[px]) layer[py][px] = c; };
    const dir = fwdAxis[0] >= 0 ? 1 : -1;
    const [ex0, ey0] = cv(add(add(j.head, fwdAxis, rw * (chibi ? 0.42 : 0.5)), upAxis, chibi ? -rh * 0.08 : rh * 0.05));
    const ex = Math.floor(ex0), ey = Math.floor(ey0);
    const face = pose.face ?? 'normal';
    if (!chibi) {
      put(ex, ey, 'e');
    } else if (face === 'ko') {
      for (const [ox, oy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]) put(ex + ox, ey + oy, 'e'); // x eye
      put(ex + dir * 2, ey + 4, 'e');
      put(ex + dir * 3, ey + 4, 'e');
    } else if (face === 'hurt') {
      for (const [ox, oy] of [[-dir, -1], [0, 0], [-dir, 1]]) put(ex + ox, ey + oy, 'e'); // > eye
      for (const [ox, oy] of [[1, 4], [2, 3], [3, 4]]) put(ex + dir * ox, ey + oy, 'e'); // wobbly mouth
      put(ex - dir * 3, ey + 2, 'p');
    } else {
      // Big eye with a shine; a brow when shouting.
      for (const [ox, oy] of [[0, -1], [1, -1], [0, 0], [1, 0], [0, 1], [1, 1]]) put(ex + (dir > 0 ? ox : -ox), ey + oy, 'e');
      put(ex + (dir > 0 ? 1 : -1), ey - 1, 'w');
      put(ex - dir * 2, ey + 2, 'p'); // blush
      put(ex - dir * 3, ey + 2, 'p');
      if (face === 'shout') {
        for (const ox of [-1, 0, 1, 2]) put(ex + dir * ox, ey - 3 + (ox >= 1 ? 1 : 0), 'e');
        for (const [ox, oy] of [[2, 3], [3, 3], [2, 4], [3, 4]]) put(ex + dir * ox, ey + oy, 'e'); // open mouth
      } else {
        put(ex + dir * 2, ey + 4, 'e');
        put(ex + dir * 3, ey + 3, 'e'); // smile
      }
    }
    stamp(layer);
  };

  arm(j.armB, 'T', 'S');
  leg(j.legB, 'B');
  torso();
  leg(j.legF, 'b');
  head();
  arm(j.armF, 't', 's');
  return canvas.map((r) => r.join(''));
}
