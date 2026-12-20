#!/usr/bin/env node
// Pixel art tool for the game: generate, edit, animate, preview and export sprites.
// Run `node tools/pixel/pixel.mjs help` for usage. No dependencies; needs Node 20+.
import fs from 'node:fs';
import path from 'node:path';
import { buildAtlas } from './lib/atlas.mjs';
import { generators } from './lib/generate.mjs';
import { encodeGif } from './lib/gif.mjs';
import { blit, createImage, drawText, fillRect, parseColor, textWidth } from './lib/image.mjs';
import { OPS_HELP, applyOps } from './lib/ops.mjs';
import { decodePng, encodePng } from './lib/png.mjs';
import { checkPose, lerpPose, mergePose, renderPose } from './lib/rig.mjs';
import {
  EMPTY, EXT, SPRITE_DIR, bounds, checkSprite, createSprite, emptyRows, frameImage,
  listSprites, loadSprite, saveSprite, selectFrames, spritePath,
} from './lib/sprite.mjs';

const HELP = `Pixel art tool. Sprites are text files in ${SPRITE_DIR}/<name>${EXT}.

Usage: node tools/pixel/pixel.mjs <command> [args] [--json]

Look
  list                                   List sprites.
  info <sprite>                          Size, palette, frames and animations.
  show <sprite> <frame>                  Print a frame as text, with coordinates.
  preview <sprite> [--scale 3]           Write a labelled PNG of every frame to art/.preview/ (open it to check your work).
          [--frame f] [--gif <anim>]     ...or one enlarged frame, or an animated GIF of one animation.
  validate [sprite ...]                  Check sprite files (all of them by default).

Create
  new <sprite> --size 32x32              Empty sprite.
  generate <kind> <sprite> [options]     Build a whole sprite. Kinds: ${Object.keys(generators).join(', ')}. See "generate --help".
  import <file.png> <sprite>             Turn a PNG (or a sheet, with --grid 32x32) into a sprite.
          [--grid WxH] [--anim name] [--fps 8] [--append]
  recolor <sprite> <new-sprite> --set t=#3e63dd,b=#222222     Copy a sprite with different palette colours.

Edit
  edit <sprite> --frame <sel> --ops '<json>'   Draw on frames. <sel> is a name, a,b,c, anim:<name> or all.
          (or --ops-file ops.json, or --ops - to read stdin). See "edit --help" for the ops.
  palette <sprite> --set k=#rrggbb[,...] [--remove k]   Add, change or remove palette colours.
  resize <sprite> --size WxH [--offset dx,dy]            Change the canvas size, moving the art by the offset.
  frame <sprite> copy <from> <to> | delete <name> | rename <from> <to>

Animate
  anim <sprite> set <name> --frames a,b,c [--fps 8] [--no-loop]
  anim <sprite> delete <name>
  pose <sprite> <frame> --pose '<json>' [--from <frame>]      (rigged sprites) Re-draw a frame from skeleton angles.
  tween <sprite> <anim> --keys '<json>' [--count 4] [--fps 10] [--no-loop]
          (rigged sprites) Build an animation by blending key poses. See "pose --help".

Ship
  export [sprite ...] [--out public/assets/sprites] [--scale 1] [--check]
          Write <name>.png + <name>.json atlases for the game (all sprites by default).
          --check only verifies that the exported files are up to date.

Every command accepts --json for machine-readable output and --dir <folder> to use another sprite folder.`;

const POSE_HELP = `Poses (for sprites made by "generate fighter"; they carry a skeleton):
  A pose is JSON with angles in degrees. Limbs are [upper, lower]; 0 = down, 90 = forward, -90 = back, 180 = up.
    {"lean":6,"head":0,"x":0,"y":0,"armF":[35,145],"armB":[15,125],"legF":[22,-4],"legB":[-16,-30]}
  lean: torso tilt (positive = forward). armF/legF are nearest the camera, armB/legB are the far side.
  Only list what you want to change; the rest comes from the frame's current pose (or --from <frame>).

  pose brawler light_1 --pose '{"armF":[95,95],"lean":20}'
  tween brawler uppercut --keys '["idle_0", {"lean":-10,"armF":[20,150]}, {"lean":12,"armF":[150,175]}]' --count 5
      Keys are frame names or poses; each pose builds on the key before it. --count is the number of frames.
  Re-posing a frame redraws it from the skeleton, so hand edits to that frame are lost.`;

// ---------------------------------------------------------------------------------------------

/** Flags that never take a value, so they cannot swallow the argument after them. */
const BOOLEAN_FLAGS = new Set(['check', 'force', 'append', 'noLoop', 'loop', 'json', 'help', 'full']);

function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { pos.push(arg); continue; }
    const eq = arg.indexOf('=');
    const key = (eq > 0 ? arg.slice(2, eq) : arg.slice(2)).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (eq > 0) opt[key] = arg.slice(eq + 1);
    else if (!BOOLEAN_FLAGS.has(key) && i + 1 < argv.length && !argv[i + 1].startsWith('--')) opt[key] = argv[++i];
    else opt[key] = true;
  }
  return { pos, opt };
}

const [command, ...rest] = process.argv.slice(2);
const { pos, opt } = parseArgs(rest);
const dir = typeof opt.dir === 'string' ? opt.dir : SPRITE_DIR;

class UsageError extends Error {}
const fail = (msg) => { throw new UsageError(msg); };
const need = (value, what) => value ?? fail(`missing ${what}. Run "pixel help".`);
const fileOf = (name) => spritePath(need(name, '<sprite>'), dir);
const open = (name) => { const file = fileOf(name); return { file, sprite: loadSprite(file) }; };

/** Print the result: plain text for people, or one JSON object with --json. */
function done(text, data = {}) {
  console.log(opt.json ? JSON.stringify({ ok: true, ...data }) : text);
}

function parseSize(value, what = '--size') {
  const m = /^(\d+)x(\d+)$/.exec(String(value ?? ''));
  if (!m || m[1] < 1 || m[2] < 1) fail(`${what} must look like 32x32`);
  return [Number(m[1]), Number(m[2])];
}

function jsonOption(name) {
  let text = opt[name];
  if (opt[name + 'File']) text = fs.readFileSync(opt[name + 'File'], 'utf8');
  else if (text === '-') text = fs.readFileSync(0, 'utf8');
  if (typeof text !== 'string') fail(`missing --${name} '<json>' (or --${name}-file <path>, or --${name} - for stdin)`);
  try { return JSON.parse(text); } catch (e) { fail(`--${name} is not valid JSON: ${e.message}`); }
}

const parsePairs = (text) => Object.fromEntries(String(text).split(',').map((pair) => {
  const i = pair.indexOf('=');
  if (i !== 1) fail(`expected k=#rrggbb pairs, got "${pair}"`);
  return [pair[0], pair.slice(2) === 'none' ? null : pair.slice(2)];
}));

function write(file, buffer) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buffer);
}

/** PNGs are compared by pixels, because compressed bytes can differ between Node versions. */
function sameContent(file, content) {
  const existing = fs.readFileSync(file);
  if (!file.endsWith('.png')) return existing.equals(content);
  const a = decodePng(existing), b = decodePng(content);
  return a.width === b.width && a.height === b.height && Buffer.from(a.data).equals(Buffer.from(b.data));
}

/** Union of every frame's bounds, so previews are not mostly empty canvas. */
function contentBox(sprite, names) {
  let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
  for (const name of names) {
    const b = bounds(sprite.frames[name].rows);
    if (!b) continue;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  if (x0 === Infinity) return { x: 0, y: 0, w: sprite.size[0], h: sprite.size[1] };
  const m = 2; // margin
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
  return { x: x0, y: y0, w: Math.min(sprite.size[0], x1 + m) - x0, h: Math.min(sprite.size[1], y1 + m) - y0 };
}

// ---------------------------------------------------------------------------------------------

const commands = {
  help() { console.log(HELP); },

  list() {
    const sprites = listSprites(dir).map((file) => {
      const s = loadSprite(file);
      return { name: s.name, file, size: s.size, frames: Object.keys(s.frames).length, animations: Object.keys(s.animations) };
    });
    done(sprites.map((s) => `${s.name}  ${s.size.join('x')}  ${s.frames} frames  [${s.animations.join(', ')}]`).join('\n') || `no sprites in ${dir}`, { sprites });
  },

  info() {
    const { file, sprite } = open(pos[0]);
    const frames = Object.entries(sprite.frames).map(([name, f]) => ({ name, bounds: bounds(f.rows), posed: Boolean(f.pose) }));
    const text = [
      `${sprite.name}  (${file})`,
      `size ${sprite.size.join('x')}, anchor ${sprite.anchor.join(',')}${sprite.kind ? `, kind ${sprite.kind}` : ''}${sprite.rig ? ', rigged (pose/tween work)' : ''}`,
      `palette: ${Object.entries(sprite.palette).map(([k, v]) => `${k}=${v ?? 'transparent'}`).join('  ')}`,
      `frames (${frames.length}): ${frames.map((f) => f.name).join(', ')}`,
      'animations:',
      ...Object.entries(sprite.animations).map(([n, a]) => `  ${n}: ${a.frames.join(', ')}  @${a.fps}fps${a.loop === false ? '' : ' loop'}`),
    ].join('\n');
    done(text, { file, name: sprite.name, kind: sprite.kind, size: sprite.size, anchor: sprite.anchor, rigged: Boolean(sprite.rig), palette: sprite.palette, frames, animations: sprite.animations });
  },

  show() {
    const { sprite } = open(pos[0]);
    const name = need(pos[1], '<frame>');
    const frame = sprite.frames[name] ?? fail(`unknown frame "${name}" (frames: ${Object.keys(sprite.frames).join(', ')})`);
    const b = opt.full ? { x: 0, y: 0, w: sprite.size[0], h: sprite.size[1] } : bounds(frame.rows) ?? { x: 0, y: 0, w: 1, h: 1 };
    const rows = frame.rows.slice(b.y, b.y + b.h).map((r) => r.slice(b.x, b.x + b.w));
    const pad = String(b.y + b.h).length;
    const ruler = (digit) => ' '.repeat(pad + 1) + Array.from({ length: b.w }, (_, i) => digit(b.x + i)).join('');
    const text = [
      `${sprite.name}/${name}: columns ${b.x}-${b.x + b.w - 1}, rows ${b.y}-${b.y + b.h - 1} of ${sprite.size.join('x')} (anchor ${sprite.anchor.join(',')})`,
      ruler((x) => (x % 10 === 0 ? String(Math.floor(x / 10) % 10) : ' ')),
      ruler((x) => String(x % 10)),
      ...rows.map((r, i) => String(b.y + i).padStart(pad) + ' ' + r),
      frame.pose ? `pose: ${JSON.stringify(frame.pose)}` : '',
    ].filter(Boolean).join('\n');
    done(text, { frame: name, x: b.x, y: b.y, rows, pose: frame.pose });
  },

  new() {
    const file = fileOf(pos[0]);
    if (fs.existsSync(file) && !opt.force) fail(`${file} already exists (use --force to overwrite)`);
    const [w, h] = parseSize(opt.size);
    const sprite = createSprite(path.basename(file, EXT), w, h);
    sprite.frames.frame_0 = { rows: emptyRows(w, h) };
    saveSprite(file, sprite);
    done(`created ${file}`, { file });
  },

  generate() {
    const kind = pos[0];
    const gen = generators[kind];
    if (!gen || opt.help) {
      console.log(Object.entries(generators).map(([k, g]) => `generate ${k} <sprite> ${g.options}\n    ${g.describe}`).join('\n'));
      if (!gen && !opt.help) fail(`unknown generator "${kind ?? ''}"`);
      return;
    }
    const file = fileOf(pos[1]);
    if (fs.existsSync(file) && !opt.force) fail(`${file} already exists (use --force to overwrite)`);
    const sprite = gen.run({ ...opt, name: path.basename(file, EXT) });
    saveSprite(file, sprite);
    done(`generated ${file}: ${Object.keys(sprite.frames).length} frames, animations ${Object.keys(sprite.animations).join(', ')}`, { file, frames: Object.keys(sprite.frames), animations: Object.keys(sprite.animations) });
  },

  edit() {
    if (opt.help) return console.log(`Ops for "edit" (a JSON array; coordinates start at the top-left, colours are palette characters):${OPS_HELP}`);
    const { file, sprite } = open(pos[0]);
    const names = selectFrames(sprite, opt.frame);
    const ops = [jsonOption('ops')].flat();
    for (const name of names) {
      sprite.frames[name].rows = applyOps(sprite, sprite.frames[name].rows, ops);
    }
    saveSprite(file, sprite);
    done(`applied ${ops.length} op(s) to ${names.join(', ')}`, { file, frames: names, ops: ops.length });
  },

  palette() {
    const { file, sprite } = open(pos[0]);
    if (opt.set) {
      for (const [k, v] of Object.entries(parsePairs(opt.set))) { parseColor(v); sprite.palette[k] = v; }
    }
    if (typeof opt.remove === 'string') {
      for (const k of opt.remove.split(',')) {
        if (k === EMPTY) fail(`"${EMPTY}" is the transparent colour and cannot be removed`);
        const used = Object.entries(sprite.frames).filter(([, f]) => f.rows.some((r) => r.includes(k))).map(([n]) => n);
        if (used.length) fail(`"${k}" is still used by: ${used.join(', ')}. Replace it first: edit --frame all --ops '[{"op":"replace","from":"${k}","to":"."}]'`);
        delete sprite.palette[k];
      }
    }
    if (opt.set || opt.remove) saveSprite(file, sprite);
    done(Object.entries(sprite.palette).map(([k, v]) => `${k} = ${v ?? 'transparent'}`).join('\n'), { file, palette: sprite.palette });
  },

  recolor() {
    const { sprite } = open(pos[0]);
    const file = fileOf(pos[1]);
    if (fs.existsSync(file) && !opt.force) fail(`${file} already exists (use --force to overwrite)`);
    for (const [k, v] of Object.entries(parsePairs(need(opt.set, '--set k=#rrggbb,...')))) {
      if (!(k in sprite.palette)) fail(`"${k}" is not in the palette (${Object.keys(sprite.palette).join(' ')})`);
      parseColor(v);
      sprite.palette[k] = v;
    }
    sprite.name = path.basename(file, EXT);
    saveSprite(file, sprite);
    done(`created ${file}`, { file });
  },

  resize() {
    const { file, sprite } = open(pos[0]);
    const [w, h] = parseSize(opt.size);
    const [dx, dy] = typeof opt.offset === 'string' ? opt.offset.split(',').map(Number) : [0, 0];
    for (const frame of Object.values(sprite.frames)) {
      const rows = emptyRows(w, h).map((r) => [...r]);
      frame.rows.forEach((row, y) => [...row].forEach((c, x) => {
        if (c !== EMPTY && rows[y + dy]?.[x + dx] !== undefined) rows[y + dy][x + dx] = c;
      }));
      frame.rows = rows.map((r) => r.join(''));
    }
    sprite.size = [w, h];
    sprite.anchor = [sprite.anchor[0] + dx, sprite.anchor[1] + dy];
    saveSprite(file, sprite);
    done(`resized ${sprite.name} to ${w}x${h}, anchor now ${sprite.anchor.join(',')}`, { file, size: sprite.size, anchor: sprite.anchor });
  },

  frame() {
    const { file, sprite } = open(pos[0]);
    const [, action, a, b] = pos;
    const exists = (n) => sprite.frames[need(n, 'a frame name')] ?? fail(`unknown frame "${n}"`);
    const free = (n) => { if (sprite.frames[need(n, 'a new frame name')] && !opt.force) fail(`frame "${n}" already exists (use --force)`); };
    if (action === 'copy') {
      free(b);
      sprite.frames[b] = structuredClone(exists(a));
    } else if (action === 'rename') {
      exists(a);
      free(b);
      if (a === b) fail('the new name is the same as the old one');
      // Drop the frame being replaced first, so the renamed frame always wins.
      sprite.frames = Object.fromEntries(Object.entries(sprite.frames).filter(([n]) => n !== b).map(([n, f]) => [n === a ? b : n, f]));
      for (const anim of Object.values(sprite.animations)) anim.frames = anim.frames.map((n) => (n === a ? b : n));
    } else if (action === 'delete') {
      exists(a);
      const users = Object.entries(sprite.animations).filter(([, an]) => an.frames.includes(a)).map(([n]) => n);
      if (users.length) fail(`frame "${a}" is used by animation(s) ${users.join(', ')}; change them first with "anim set"`);
      delete sprite.frames[a];
    } else fail('usage: frame <sprite> copy <from> <to> | delete <name> | rename <from> <to>');
    saveSprite(file, sprite);
    done(`${action} ok; frames: ${Object.keys(sprite.frames).join(', ')}`, { file, frames: Object.keys(sprite.frames) });
  },

  anim() {
    const { file, sprite } = open(pos[0]);
    const [, action, name] = pos;
    need(name, 'an animation name');
    if (action === 'set') {
      const previous = sprite.animations[name];
      const frames = typeof opt.frames === 'string' ? opt.frames.split(',') : previous?.frames ?? fail('missing --frames a,b,c');
      sprite.animations[name] = { frames, fps: Number(opt.fps ?? previous?.fps ?? 8), loop: opt.noLoop ? false : opt.loop ? true : previous?.loop ?? true };
    } else if (action === 'delete') {
      if (!sprite.animations[name]) fail(`unknown animation "${name}"`);
      delete sprite.animations[name];
    } else fail('usage: anim <sprite> set <name> --frames a,b,c [--fps 8] [--no-loop] | anim <sprite> delete <name>');
    saveSprite(file, sprite);
    done(`${action} ok; animations: ${Object.keys(sprite.animations).join(', ')}`, { file, animations: sprite.animations });
  },

  pose() {
    if (opt.help) return console.log(POSE_HELP);
    const { file, sprite } = open(pos[0]);
    if (sprite.rig?.type !== 'humanoid') fail(`${sprite.name} has no skeleton; "pose" only works on sprites made by "generate fighter"`);
    const name = need(pos[1], '<frame>');
    const base = sprite.frames[opt.from ?? name]?.pose ?? (opt.from ? fail(`frame "${opt.from}" has no pose`) : {});
    const pose = mergePose(base, checkPose(jsonOption('pose'), '--pose'));
    sprite.frames[name] = { rows: renderPose(pose, sprite.rig.body, sprite.size, sprite.anchor), pose };
    saveSprite(file, sprite);
    done(`posed ${name}: ${JSON.stringify(pose)}`, { file, frame: name, pose });
  },

  tween() {
    if (opt.help) return console.log(POSE_HELP);
    const { file, sprite } = open(pos[0]);
    if (sprite.rig?.type !== 'humanoid') fail(`${sprite.name} has no skeleton; "tween" only works on sprites made by "generate fighter"`);
    const anim = need(pos[1], '<anim>');
    const keys = [];
    for (const key of jsonOption('keys')) {
      if (typeof key === 'string') keys.push(sprite.frames[key]?.pose ?? fail(`key "${key}" is not a posed frame`));
      else keys.push(mergePose(keys.at(-1) ?? {}, checkPose(key, 'a --keys entry')));
    }
    if (keys.length < 2) fail('--keys needs at least two key poses');
    const count = Number(opt.count ?? keys.length);
    if (!(count >= 2)) fail('--count must be at least 2');
    // Drop the animation's old frames, then build the new ones.
    for (const old of sprite.animations[anim]?.frames ?? []) {
      const shared = Object.entries(sprite.animations).some(([n, a]) => n !== anim && a.frames.includes(old));
      if (!shared) delete sprite.frames[old];
    }
    const names = [];
    const usedElsewhere = new Set(Object.entries(sprite.animations).filter(([n]) => n !== anim).flatMap(([, a]) => a.frames));
    for (let i = 0; i < count; i++) {
      const at = (i / (count - 1)) * (keys.length - 1);
      const k = Math.min(Math.floor(at), keys.length - 2);
      const pose = lerpPose(keys[k], keys[k + 1], at - k);
      // Never overwrite a frame another animation still shows.
      let name = `${anim}_${i}`;
      for (let n = 2; usedElsewhere.has(name); n++) name = `${anim}_${i}_v${n}`;
      sprite.frames[name] = { rows: renderPose(pose, sprite.rig.body, sprite.size, sprite.anchor), pose };
      names.push(name);
    }
    sprite.animations[anim] = { frames: names, fps: Number(opt.fps ?? sprite.animations[anim]?.fps ?? 10), loop: !opt.noLoop };
    saveSprite(file, sprite);
    done(`built animation "${anim}": ${names.join(', ')}`, { file, animation: anim, frames: names });
  },

  preview() {
    const { sprite } = open(pos[0]);
    const outDir = typeof opt.out === 'string' ? opt.out : 'art/.preview';
    const bg = [parseColor('#2a2d3a'), parseColor('#343848')];
    const backdrop = (img, x, y, w, h, cell) => {
      for (let j = 0; j < h; j += cell) for (let i = 0; i < w; i += cell) {
        fillRect(img, x + i, y + j, Math.min(cell, w - i), Math.min(cell, h - j), bg[((i + j) / cell) % 2]);
      }
    };

    if (typeof opt.gif === 'string') {
      const anim = sprite.animations[opt.gif] ?? fail(`unknown animation "${opt.gif}" (${Object.keys(sprite.animations).join(', ')})`);
      const scale = Number(opt.scale ?? 4);
      const box = contentBox(sprite, anim.frames);
      const frames = anim.frames.map((name) => {
        const img = createImage(box.w * scale, box.h * scale);
        fillRect(img, 0, 0, img.width, img.height, bg[0]);
        blit(img, frameImage(sprite, name), 0, 0, scale, box.x, box.y, box.w, box.h);
        return { image: img, delayMs: 1000 / anim.fps };
      });
      const file = path.join(outDir, `${sprite.name}-${opt.gif}.gif`);
      write(file, encodeGif(frames, { loop: anim.loop !== false }));
      return done(`wrote ${file}`, { file });
    }

    if (typeof opt.frame === 'string') {
      const scale = Number(opt.scale ?? 8);
      const [name] = selectFrames(sprite, opt.frame);
      const box = contentBox(sprite, [name]);
      const img = createImage(box.w * scale, box.h * scale);
      backdrop(img, 0, 0, img.width, img.height, scale);
      blit(img, frameImage(sprite, name), 0, 0, scale, box.x, box.y, box.w, box.h);
      const file = path.join(outDir, `${sprite.name}-${name}.png`);
      write(file, encodePng(img));
      return done(`wrote ${file} (${img.width}x${img.height}, 1 sprite pixel = ${scale}px; top-left is sprite pixel ${box.x},${box.y})`, { file, scale, origin: [box.x, box.y] });
    }

    // Contact sheet: one row per animation, then any frames no animation uses.
    const scale = Number(opt.scale ?? 3);
    const all = Object.keys(sprite.frames);
    const used = new Set(Object.values(sprite.animations).flatMap((a) => a.frames));
    const rows = Object.entries(sprite.animations).map(([name, a]) => ({ label: `${name} ${a.fps}fps${a.loop === false ? '' : ' loop'}`, frames: a.frames }));
    const unused = all.filter((n) => !used.has(n));
    if (unused.length) rows.push({ label: 'not in an animation', frames: unused });
    const box = contentBox(sprite, all);
    const cellW = Math.max(box.w * scale, ...all.map((n) => textWidth(n, 2))) + 8;
    const cellH = box.h * scale + 14;
    const rowH = cellH + 22;
    const img = createImage(Math.max(...rows.map((r) => r.frames.length), 1) * cellW + 8, rows.length * rowH + 8);
    fillRect(img, 0, 0, img.width, img.height, parseColor('#16181f'));
    const white = parseColor('#ffffff'), dim = parseColor('#9aa3b5'), ground = parseColor('#e5484d');
    rows.forEach((row, r) => {
      const y = 8 + r * rowH;
      drawText(img, row.label, 8, y, white, 2);
      row.frames.forEach((name, i) => {
        const x = 8 + i * cellW, top = y + 14;
        backdrop(img, x, top, box.w * scale, box.h * scale, scale * 4);
        blit(img, frameImage(sprite, name), x, top, scale, box.x, box.y, box.w, box.h);
        // Red tick marks the anchor (the point the game places on the ground).
        const ax = sprite.anchor[0] - box.x, ay = sprite.anchor[1] + 1 - box.y;
        if (ax >= 0 && ax < box.w && ay >= 0 && ay <= box.h) fillRect(img, x + ax * scale - scale, top + ay * scale, scale * 3, 1, ground);
        drawText(img, name, x, top + box.h * scale + 3, dim, 2);
      });
    });
    const file = path.join(outDir, `${sprite.name}.png`);
    write(file, encodePng(img));
    done(`wrote ${file} (${img.width}x${img.height}, 1 sprite pixel = ${scale}px)`, { file, scale });
  },

  export() {
    const files = pos.length ? pos.map(fileOf) : listSprites(dir);
    const outDir = typeof opt.out === 'string' ? opt.out : 'public/assets/sprites';
    const stale = [], written = [];
    for (const file of files) {
      const sprite = loadSprite(file);
      // --check compares against the scale the files were exported at, so `export --scale 2` stays "up to date".
      const existing = path.join(outDir, `${sprite.name}.json`);
      const exportedScale = opt.check && fs.existsSync(existing) ? Number(JSON.parse(fs.readFileSync(existing, 'utf8')).meta?.scale ?? 1) : 1;
      const { png, json } = buildAtlas(sprite, { scale: Number(opt.scale ?? exportedScale), padding: Number(opt.padding ?? 1) });
      for (const [target, content] of [[path.join(outDir, `${sprite.name}.png`), png], [path.join(outDir, `${sprite.name}.json`), Buffer.from(json)]]) {
        if (opt.check) {
          if (!fs.existsSync(target) || !sameContent(target, content)) stale.push(target);
        } else {
          write(target, content);
          written.push(target);
        }
      }
    }
    if (stale.length) fail(`exported files are out of date: ${stale.join(', ')}. Run "npm run art:export".`);
    done(opt.check ? `exports are up to date (${files.length} sprite(s))` : `wrote ${written.join(', ') || 'nothing (no sprites)'}`, { files: written });
  },

  import() {
    const source = need(pos[0], '<file.png>');
    const file = fileOf(pos[1]);
    const png = decodePng(fs.readFileSync(source));
    const [cw, ch] = opt.grid ? parseSize(opt.grid, '--grid') : [png.width, png.height];
    if (png.width % cw || png.height % ch) fail(`--grid ${cw}x${ch} does not divide the ${png.width}x${png.height} image evenly`);
    let sprite;
    if (fs.existsSync(file)) {
      if (!opt.append) fail(`${file} already exists (use --append to add frames to it)`);
      sprite = loadSprite(file);
      if (sprite.size[0] !== cw || sprite.size[1] !== ch) fail(`frame size ${cw}x${ch} does not match ${sprite.name} (${sprite.size.join('x')})`);
    } else {
      sprite = createSprite(path.basename(file, EXT), cw, ch, { [EMPTY]: null });
    }
    // Map each colour to a palette character, reusing existing ones.
    const chars = new Map(Object.entries(sprite.palette).filter(([, v]) => v).map(([k, v]) => [parseColor(v).join(','), k]));
    const pool = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].filter((c) => !(c in sprite.palette));
    const prefix = typeof opt.anim === 'string' ? opt.anim : 'frame';
    const names = [];
    for (let gy = 0; gy < png.height / ch; gy++) {
      for (let gx = 0; gx < png.width / cw; gx++) {
        const rows = [];
        for (let y = 0; y < ch; y++) {
          let row = '';
          for (let x = 0; x < cw; x++) {
            const d = ((gy * ch + y) * png.width + gx * cw + x) * 4;
            const [r, g, b, a] = png.data.subarray(d, d + 4);
            if (a < 128) { row += EMPTY; continue; }
            const key = `${r},${g},${b},255`;
            if (!chars.has(key)) {
              const c = pool.shift() ?? fail(`too many colours (more than ${chars.size}); reduce the image's palette first`);
              chars.set(key, c);
              sprite.palette[c] = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
            }
            row += chars.get(key);
          }
          rows.push(row);
        }
        if (opt.grid && !bounds(rows)) continue; // skip empty cells of a sheet
        let name = `${prefix}_${names.length}`;
        while (sprite.frames[name]) name += '_new';
        sprite.frames[name] = { rows };
        names.push(name);
      }
    }
    if (typeof opt.anim === 'string') sprite.animations[opt.anim] = { frames: names, fps: Number(opt.fps ?? 8), loop: !opt.noLoop };
    saveSprite(file, sprite);
    done(`imported ${names.length} frame(s) into ${file} with ${Object.keys(sprite.palette).length - 1} colours`, { file, frames: names, palette: sprite.palette });
  },

  validate() {
    const files = pos.length ? pos.map(fileOf) : listSprites(dir);
    const results = files.map((file) => {
      try { return { file, problems: checkSprite(JSON.parse(fs.readFileSync(file, 'utf8')), file) }; }
      catch (e) { return { file, problems: [e.message] }; }
    });
    const bad = results.filter((r) => r.problems.length);
    const text = results.map((r) => (r.problems.length ? `${r.file}\n${r.problems.map((p) => `  - ${p}`).join('\n')}` : `${r.file}: ok`)).join('\n') || `no sprites in ${dir}`;
    if (bad.length) {
      console.log(opt.json ? JSON.stringify({ ok: false, results }) : text);
      process.exitCode = 1;
    } else done(text, { results });
  },
};

try {
  if (!command || command === '--help' || command === '-h') commands.help();
  else if (!commands[command]) fail(`unknown command "${command}". Run "pixel help".`);
  else commands[command]();
} catch (error) {
  const message = error instanceof UsageError || error.name === 'UserError' || /^(sprite not found|unknown |op "|invalid colour|refusing|.* is invalid)/.test(error.message) ? error.message : error.stack;
  if (opt.json) console.log(JSON.stringify({ ok: false, error: error.message }));
  else console.error(`error: ${message}`);
  process.exitCode = 1;
}
