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
//
// The body is always placed so its lowest point rests on the ground line (the sprite's anchor row).
import { EMPTY } from './sprite.mjs';

export const DEFAULT_POSE = { x: 0, y: 0, lean: 0, head: 0, armF: [0, 0], armB: [0, 0], legF: [0, 0], legB: [0, 0] };

/** Body measurements in pixels for a character `height` pixels tall. `bulk` scales the thickness. */
export function makeBody({ height = 64, bulk = 1, hair = 'short' } = {}) {
  const k = height / 64;
  const len = (n) => Math.round(n * k * 2) / 2;
  const thick = (n) => Math.max(2, Math.round(n * Math.sqrt(k) * bulk));
  return {
    legUpper: len(14), legLower: len(15), torso: len(19), neck: len(1),
    headW: thick(11), headH: len(12),
    armUpper: len(10), armLower: len(10),
    legThick: thick(6), armThick: thick(5), torsoThick: thick(12),
    hair, // 'short' | 'headband' | 'bald'
  };
}

const rad = (deg) => (deg * Math.PI) / 180;
/** Unit vector for a limb angle, in body space (x forward, y up). */
const limbDir = (deg) => [Math.sin(rad(deg)), -Math.cos(rad(deg))];
const add = (p, d, len) => [p[0] + d[0] * len, p[1] + d[1] * len];

export const mergePose = (base, patch) => ({ ...DEFAULT_POSE, ...base, ...patch });

/** Blend two poses; t = 0 gives `a`, t = 1 gives `b`. */
export function lerpPose(a, b, t) {
  const mix = (x, y) => Math.round((x + (y - x) * t) * 10) / 10;
  const out = {};
  for (const key of Object.keys(DEFAULT_POSE)) {
    const x = a[key] ?? DEFAULT_POSE[key], y = b[key] ?? DEFAULT_POSE[key];
    out[key] = Array.isArray(x) ? x.map((v, i) => mix(v, y[i])) : mix(x, y);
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
 * Palette characters used: o outline, s/S skin, t/T top, b/B bottoms, f shoes, h hair, e eye, a accent.
 */
export function renderPose(pose, body, [width, height], [anchorX, anchorY]) {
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
    disc(layer, cv(limb.end), body.armThick / 2 + 0.3, skin); // fist
    stamp(layer);
  };
  const leg = (limb, cloth) => {
    const layer = newLayer();
    capsule(layer, limb.from, limb.mid, body.legThick, cloth);
    capsule(layer, limb.mid, limb.end, body.legThick - 1, cloth);
    // The foot points 90 degrees "forward" of the shin.
    capsule(layer, limb.end, add(limb.end, limbDir(limb.lower + 90), body.legThick * 0.6), body.legThick - 1, 'f');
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
    for (let y = Math.floor(cy - rh - 2); y <= Math.ceil(cy + rh + 2); y++) {
      for (let x = Math.floor(cx - rw - 2); x <= Math.ceil(cx + rw + 2); x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const dx = x + 0.5 - cx, dy = -(y + 0.5 - cy);
        const u = dx * upAxis[0] + dy * upAxis[1]; // towards the top of the head
        const v = dx * fwdAxis[0] + dy * fwdAxis[1]; // towards the face
        if ((v / rw) ** 2 + (u / rh) ** 2 > 1) continue;
        let c = 's';
        if (body.hair === 'short' && (u > rh * 0.45 || (v < -rw * 0.45 && u > -rh * 0.3))) c = 'h';
        if (body.hair === 'headband') {
          if (u > rh * 0.6) c = 'h';
          else if (u > rh * 0.25) c = 'a';
        }
        layer[y][x] = c;
      }
    }
    const eye = cv(add(add(j.head, fwdAxis, rw * 0.5), upAxis, rh * 0.05));
    const ex = Math.floor(eye[0]), ey = Math.floor(eye[1]);
    if (layer[ey]?.[ex]) layer[ey][ex] = 'e';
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
