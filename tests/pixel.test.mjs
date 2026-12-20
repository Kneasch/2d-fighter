// Tests for the pixel art tool in tools/pixel.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildAtlas } from '../tools/pixel/lib/atlas.mjs';
import { generators } from '../tools/pixel/lib/generate.mjs';
import { applyOps } from '../tools/pixel/lib/ops.mjs';
import { decodePng, encodePng } from '../tools/pixel/lib/png.mjs';
import { lerpPose, makeBody, renderPose, solve } from '../tools/pixel/lib/rig.mjs';
import {
  FIGHTER_ANIMATIONS, bounds, checkSprite, createSprite, emptyRows, listSprites, loadSprite, saveSprite, toRaw,
} from '../tools/pixel/lib/sprite.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-test-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const cli = (...args) => JSON.parse(execFileSync('node', ['tools/pixel/pixel.mjs', ...args, '--dir', tmp, '--json'], { encoding: 'utf8' }));

describe('png', () => {
  it('round-trips RGBA pixels', () => {
    const data = new Uint8Array(4 * 3 * 4).map((_, i) => (i * 37) % 256);
    const out = decodePng(encodePng({ width: 4, height: 3, data }));
    expect(out.width).toBe(4);
    expect(out.height).toBe(3);
    expect([...out.data]).toEqual([...data]);
  });
});

describe('sprite files', () => {
  it('stores only the non-empty area and reloads the same pixels', () => {
    const sprite = createSprite('dot', 8, 8);
    sprite.frames.a = { rows: applyOps(sprite, emptyRows(8, 8), [{ op: 'rect', x: 2, y: 3, w: 3, h: 2, c: 'o' }]) };
    const file = path.join(tmp, 'dot.sprite.json');
    saveSprite(file, sprite);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).frames.a).toEqual({ x: 2, y: 3, pixels: ['ooo', 'ooo'] });
    expect(loadSprite(file).frames.a.rows).toEqual(sprite.frames.a.rows);
  });

  it('reports problems', () => {
    const raw = toRaw(createSprite('bad', 4, 4));
    raw.frames.a = { x: 3, y: 0, pixels: ['zz'] };
    raw.animations.run = { frames: ['missing'], fps: 0 };
    const problems = checkSprite(raw).join('\n');
    expect(problems).toMatch(/outside the 4x4 canvas/);
    expect(problems).toMatch(/not in the palette: z/);
    expect(problems).toMatch(/unknown frame "missing"/);
    expect(problems).toMatch(/"fps" must be greater than 0/);
  });
});

describe('ops', () => {
  const sprite = createSprite('ops', 6, 6);
  const draw = (...ops) => applyOps(sprite, emptyRows(6, 6), ops);

  it('draws, fills and outlines', () => {
    expect(draw({ op: 'rect', x: 1, y: 1, w: 4, h: 4, c: 'w', fill: false }, { op: 'fill', x: 2, y: 2, c: 'o' })).toEqual([
      '......', '.wwww.', '.woow.', '.woow.', '.wwww.', '......',
    ]);
    expect(draw({ op: 'pixel', x: 2, y: 2, c: 'w' }, { op: 'outline', c: 'o' })[1]).toBe('..o...');
  });

  it('shifts, flips and stamps rows', () => {
    expect(draw({ op: 'rows', x: 0, y: 0, rows: ['wo', ' w'] }, { op: 'shift', dx: 1, dy: 1 }, { op: 'flip', axis: 'x' }).slice(0, 3)).toEqual([
      '......', '...ow.', '...w..',
    ]);
  });

  it('rejects unknown colours and ops', () => {
    expect(() => draw({ op: 'pixel', x: 0, y: 0, c: 'Z' })).toThrow(/not in the palette/);
    expect(() => draw({ op: 'sparkle' })).toThrow(/unknown op/);
  });
});

describe('rig', () => {
  const body = makeBody({ height: 64 });

  it('stands a neutral pose on the ground at the requested height', () => {
    const rows = renderPose({}, body, [96, 80], [48, 79]);
    const b = bounds(rows);
    expect(b.y + b.h).toBe(80); // feet on the anchor row
    expect(Math.abs(b.h - 64)).toBeLessThanOrEqual(3);
  });

  it('points limbs where the angles say', () => {
    const j = solve({ armF: [90, 90], legF: [0, 0] }, body);
    expect(j.armF.end[0] - j.shoulder[0]).toBeCloseTo(body.armUpper + body.armLower); // straight forward
    expect(j.armF.end[1]).toBeCloseTo(j.shoulder[1]);
    expect(lerpPose({ lean: 0 }, { lean: 20 }, 0.5).lean).toBe(10);
  });
});

describe('fighter generator', () => {
  const sprite = generators.fighter.run({ name: 'test', seed: 5 });

  it('makes a valid sprite with every animation the game needs', () => {
    expect(checkSprite(toRaw(sprite))).toEqual([]);
    expect(Object.keys(sprite.animations)).toEqual(expect.arrayContaining(FIGHTER_ANIMATIONS));
  });

  it('is repeatable for a seed', () => {
    expect(generators.fighter.run({ name: 'test', seed: 5 })).toEqual(sprite);
    expect(generators.fighter.run({ name: 'test', seed: 6 }).palette).not.toEqual(sprite.palette);
  });

  it('exports an atlas whose frames match the PNG', () => {
    const { png, json } = buildAtlas(sprite);
    const image = decodePng(png);
    const atlas = JSON.parse(json);
    expect(Object.keys(atlas.frames)).toEqual(Object.keys(sprite.frames));
    expect(atlas.meta.size).toEqual({ w: image.width, h: image.height });
    for (const { frame } of Object.values(atlas.frames)) {
      expect(frame.x + frame.w).toBeLessThanOrEqual(image.width);
      expect(frame.y + frame.h).toBeLessThanOrEqual(image.height);
    }
  });
});

describe('cli', () => {
  it('creates, edits, animates, exports and re-imports a sprite', () => {
    cli('new', 'coin', '--size', '8x8');
    cli('palette', 'coin', '--set', 'y=#ffd166');
    cli('edit', 'coin', '--frame', 'frame_0', '--ops', '[{"op":"ellipse","cx":4,"cy":4,"rx":2,"ry":2,"c":"y"},{"op":"outline","c":"o"}]');
    cli('frame', 'coin', 'copy', 'frame_0', 'frame_1');
    cli('edit', 'coin', '--frame', 'frame_1', '--ops', '[{"op":"shift","dy":-1}]');
    cli('anim', 'coin', 'set', 'bob', '--frames', 'frame_0,frame_1', '--fps', '4');
    expect(cli('info', 'coin').animations.bob).toEqual({ frames: ['frame_0', 'frame_1'], fps: 4, loop: true });

    const out = path.join(tmp, 'out');
    cli('export', 'coin', '--out', out);
    expect(cli('export', 'coin', '--out', out, '--check').ok).toBe(true);
    const atlas = JSON.parse(fs.readFileSync(path.join(out, 'coin.json'), 'utf8'));
    expect(atlas.meta.animations.bob.frames).toEqual(['frame_0', 'frame_1']);

    const previews = path.join(tmp, 'preview');
    cli('preview', 'coin', '--out', previews);
    cli('preview', 'coin', '--gif', 'bob', '--out', previews);
    expect(decodePng(fs.readFileSync(path.join(previews, 'coin.png'))).width).toBeGreaterThan(8);
    expect(fs.readFileSync(path.join(previews, 'coin-bob.gif')).subarray(0, 6).toString()).toBe('GIF89a');

    const imported = cli('import', path.join(out, 'coin.png'), 'coin2');
    expect(imported.frames).toHaveLength(1);
    expect(Object.values(imported.palette).filter(Boolean).sort()).toEqual(['#1a1c2c', '#ffd166']);
  });

  it('re-poses and tweens a rigged fighter', () => {
    cli('generate', 'fighter', 'rigged', '--seed', '2');
    const before = cli('show', 'rigged', 'light_1').rows;
    const posed = cli('pose', 'rigged', 'light_1', '--pose', '{"armF":[150,170]}');
    expect(posed.pose.armF).toEqual([150, 170]);
    expect(posed.pose.lean).toBe(16); // untouched values are kept
    expect(cli('show', 'rigged', 'light_1').rows).not.toEqual(before);
    expect(cli('tween', 'rigged', 'wave', '--keys', '["idle_0",{"armF":[150,175]},"idle_0"]', '--count', '5').frames).toHaveLength(5);
    expect(cli('validate', 'rigged').ok).toBe(true);
  });

  it('fails with a clear JSON error', () => {
    let output = '';
    try { cli('edit', 'coin', '--frame', 'nope', '--ops', '[]'); } catch (e) { output = e.stdout; }
    expect(JSON.parse(output)).toEqual({ ok: false, error: 'unknown frame "nope" (frames: frame_0, frame_1)' });
  });
});

describe('committed art', () => {
  it('is valid and exported', () => {
    expect(listSprites().length).toBeGreaterThan(0);
    // Fails with "exported files are out of date" if someone forgot `npm run art:export`.
    execFileSync('node', ['tools/pixel/pixel.mjs', 'export', '--check'], { encoding: 'utf8' });
  });
});
