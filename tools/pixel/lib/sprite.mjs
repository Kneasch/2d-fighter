// Sprite source files: art/sprites/<name>.sprite.json
//
// On disk each frame stores only its non-empty area ("pixels" placed at x, y) to keep files small.
// In memory each frame holds the full canvas as `rows`: an array of `height` strings of `width` palette characters.
import fs from 'node:fs';
import path from 'node:path';
import { createImage, parseColor } from './image.mjs';

export const SPRITE_DIR = 'art/sprites';
export const EXT = '.sprite.json';
export const EMPTY = '.';

/** Animations the game needs from a sprite with "kind": "fighter". */
export const FIGHTER_ANIMATIONS = ['idle', 'walk', 'jump', 'light', 'heavy', 'hitstun', 'block', 'ko'];

export const spritePath = (nameOrPath, dir = SPRITE_DIR) =>
  nameOrPath.endsWith('.json') ? nameOrPath : path.join(dir, nameOrPath + EXT);

export const listSprites = (dir = SPRITE_DIR) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(EXT)).sort().map((f) => path.join(dir, f)) : [];

export const emptyRows = (width, height) => Array.from({ length: height }, () => EMPTY.repeat(width));

export function createSprite(name, width, height, palette = { [EMPTY]: null, o: '#1a1c2c', w: '#ffffff' }) {
  return {
    format: 1,
    name,
    size: [width, height],
    anchor: [Math.floor(width / 2), height - 1],
    palette,
    frames: {},
    animations: {},
  };
}

/** Problems in a raw (as-stored) sprite object. An empty array means it is valid. */
export function checkSprite(raw, file) {
  const problems = [];
  const bad = (msg) => problems.push(msg);
  // Exports are named after `name`, so it must match the file or two sprites could overwrite each other's atlas.
  if (file && raw.name !== path.basename(file, EXT)) bad(`"name" is "${raw.name}" but the file is ${path.basename(file)}; they must match`);
  if (raw.format !== 1) bad(`"format" must be 1`);
  const [w, h] = Array.isArray(raw.size) ? raw.size : [];
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) return [...problems, `"size" must be [width, height]`];
  const palette = raw.palette ?? {};
  if (palette[EMPTY] !== null) bad(`palette "${EMPTY}" must be null (transparent)`);
  for (const [key, color] of Object.entries(palette)) {
    if ([...key].length !== 1 || key === ' ') bad(`palette key "${key}" must be a single non-space character`);
    try { parseColor(color); } catch (e) { bad(`palette "${key}": ${e.message}`); }
  }
  if (!Array.isArray(raw.anchor) || raw.anchor.length !== 2) bad(`"anchor" must be [x, y]`);
  for (const [name, frame] of Object.entries(raw.frames ?? {})) {
    if (!/^[\w-]+$/.test(name)) bad(`frame "${name}": names may only use letters, digits, _ and -`);
    const { x = 0, y = 0, pixels = [] } = frame;
    if (!Array.isArray(pixels) || pixels.some((r) => typeof r !== 'string')) { bad(`frame "${name}": "pixels" must be an array of strings`); continue; }
    if (pixels.some((r) => r.length !== pixels[0].length)) bad(`frame "${name}": all rows must be the same length`);
    if (x < 0 || y < 0 || y + pixels.length > h || x + (pixels[0]?.length ?? 0) > w) bad(`frame "${name}": pixels fall outside the ${w}x${h} canvas`);
    const unknown = new Set([...pixels.join('')].filter((c) => !(c in palette)));
    if (unknown.size) bad(`frame "${name}": characters not in the palette: ${[...unknown].join(' ')}`);
  }
  for (const [name, anim] of Object.entries(raw.animations ?? {})) {
    if (!Array.isArray(anim.frames) || anim.frames.length === 0) { bad(`animation "${name}": needs a non-empty "frames" list`); continue; }
    for (const f of anim.frames) if (!raw.frames?.[f]) bad(`animation "${name}": unknown frame "${f}"`);
    if (!(anim.fps > 0)) bad(`animation "${name}": "fps" must be greater than 0`);
  }
  if (raw.kind === 'fighter') {
    for (const a of FIGHTER_ANIMATIONS) if (!raw.animations?.[a]) bad(`fighter sprites need a "${a}" animation`);
  }
  return problems;
}

export function loadSprite(file) {
  if (!fs.existsSync(file)) throw new Error(`sprite not found: ${file}`);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const problems = checkSprite(raw, file);
  if (problems.length) throw new Error(`${file} is invalid:\n  - ${problems.join('\n  - ')}`);
  const [w, h] = raw.size;
  const frames = {};
  for (const [name, { x = 0, y = 0, pixels = [], ...rest }] of Object.entries(raw.frames ?? {})) {
    const rows = emptyRows(w, h);
    pixels.forEach((row, i) => {
      rows[y + i] = rows[y + i].slice(0, x) + row + rows[y + i].slice(x + row.length);
    });
    frames[name] = { rows, ...rest };
  }
  return { ...raw, frames, animations: raw.animations ?? {} };
}

/** Smallest box containing every non-empty pixel, or null for an empty frame. */
export function bounds(rows) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === EMPTY) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  });
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** The as-stored form of an in-memory sprite. */
export function toRaw(sprite) {
  const frames = {};
  for (const [name, { rows, ...rest }] of Object.entries(sprite.frames)) {
    const b = bounds(rows);
    frames[name] = b
      ? { x: b.x, y: b.y, ...rest, pixels: rows.slice(b.y, b.y + b.h).map((r) => r.slice(b.x, b.x + b.w)) }
      : { x: 0, y: 0, ...rest, pixels: [] };
  }
  return { ...sprite, frames };
}

/** JSON with pixel rows one per line and small objects on a single line, so diffs stay readable. */
export function stringify(value, indent = '', key = '') {
  const inline = JSON.stringify(value);
  if (value === null || typeof value !== 'object') return inline;
  const isArray = Array.isArray(value);
  const entries = isArray ? value.map((v) => ['', v]) : Object.entries(value);
  if (entries.length === 0) return inline;
  if (key !== 'pixels' && inline.length <= 110 && !inline.includes('"pixels"')) return inline;
  const inner = indent + '  ';
  const body = entries.map(([k, v]) => inner + (isArray ? '' : JSON.stringify(k) + ': ') + stringify(v, inner, k));
  return (isArray ? '[' : '{') + '\n' + body.join(',\n') + '\n' + indent + (isArray ? ']' : '}');
}

export function saveSprite(file, sprite) {
  const raw = toRaw(sprite);
  const problems = checkSprite(raw, file);
  if (problems.length) throw new Error(`refusing to save an invalid sprite:\n  - ${problems.join('\n  - ')}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, stringify(raw) + '\n');
}

/** Render one frame to an RGBA image at 1:1. */
export function frameImage(sprite, name) {
  const frame = sprite.frames[name];
  if (!frame) throw new Error(`unknown frame "${name}" (frames: ${Object.keys(sprite.frames).join(', ') || 'none'})`);
  const [w, h] = sprite.size;
  const img = createImage(w, h);
  const colors = Object.fromEntries(Object.entries(sprite.palette).map(([k, v]) => [k, parseColor(v)]));
  frame.rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) img.data.set(colors[row[x]], (y * w + x) * 4);
  });
  return img;
}

/** Frame selector: "all", "anim:<name>", or a comma-separated list of frame names. */
export function selectFrames(sprite, spec) {
  if (!spec) throw new Error('missing --frame (a frame name, a,b,c, anim:<name> or all)');
  let names;
  if (spec === 'all') names = Object.keys(sprite.frames);
  else if (spec.startsWith('anim:')) {
    const anim = sprite.animations[spec.slice(5)];
    if (!anim) throw new Error(`unknown animation "${spec.slice(5)}"`);
    names = [...new Set(anim.frames)];
  } else names = spec.split(',');
  for (const n of names) if (!sprite.frames[n]) throw new Error(`unknown frame "${n}" (frames: ${Object.keys(sprite.frames).join(', ') || 'none'})`);
  return names;
}
