import { describe, expect, it } from 'vitest';
import { characters } from '../src/data/characters';
import { pickFrame } from '../src/render/sprites';
import { createFighter } from '../src/sim/fighter';

const c = characters.brawler;
const anims = {
  idle: { frames: ['idle_0', 'idle_1'], fps: 6, loop: true },
  light: { frames: ['light_0', 'light_1', 'light_2'], fps: 12, loop: false },
  ko: { frames: ['ko_0', 'ko_1'], fps: 6, loop: false },
};

describe('pickFrame', () => {
  it('ties attack frames to the frame data', () => {
    const f = createFighter(c, 100, 1);
    f.state = 'attack';
    f.move = 'light';
    const { startup, active } = c.moves.light;
    f.stateFrame = startup - 1;
    expect(pickFrame(f, c, anims)).toBe('light_0');
    f.stateFrame = startup;
    expect(pickFrame(f, c, anims)).toBe('light_1');
    f.stateFrame = startup + active;
    expect(pickFrame(f, c, anims)).toBe('light_2');
  });

  it('loops looping animations and holds the last frame of the others', () => {
    const f = createFighter(c, 100, 1);
    f.stateFrame = 25; // 2.5 idle frames in
    expect(pickFrame(f, c, anims)).toBe('idle_0');
    f.state = 'ko';
    f.stateFrame = 600;
    expect(pickFrame(f, c, anims)).toBe('ko_1');
  });

  it('falls back to idle for a missing animation', () => {
    const f = createFighter(c, 100, 1);
    f.state = 'walk';
    expect(pickFrame(f, c, anims)).toBe('idle_0');
  });

  it('plays dash, and holds a guard pose while shielding', () => {
    const f = createFighter(c, 100, 1);
    const full = {
      ...anims,
      dash: { frames: ['dash_0', 'dash_1'], fps: 15, loop: true },
      block: { frames: ['block_0', 'block_1'], fps: 8, loop: true },
    };
    f.state = 'dash';
    f.stateFrame = 4; // 1 frame at 15 fps
    expect(pickFrame(f, c, full)).toBe('dash_1');
    f.state = 'shield';
    f.stateFrame = 9;
    expect(pickFrame(f, c, full)).toBe('block_0');
    // Without a dash animation, walk (or idle) stands in.
    f.state = 'dash';
    expect(pickFrame(f, c, anims)).toBe('idle_0');
  });
});
