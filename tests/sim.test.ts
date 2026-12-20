import { describe, expect, it } from 'vitest';
import { createCpu } from '../src/ai/cpu';
import { characters } from '../src/data/characters';
import { FLOOR_Y, INTRO_FRAMES, KO_FRAMES, ROUNDS_TO_WIN, STAGE_WIDTH } from '../src/sim/config';
import { Button } from '../src/sim/input';
import { createMatch, stepMatch, type Match } from '../src/sim/match';

const { brawler, striker } = characters;

/** A match that is past the intro, with the fighters placed `gap` units apart. */
function fightAt(gap: number): Match {
  const m = createMatch(brawler, brawler);
  for (let i = 0; i < INTRO_FRAMES; i++) stepMatch(m, [0, 0]);
  m.fighters[0].x = 200;
  m.fighters[1].x = 200 + gap;
  return m;
}

function run(m: Match, frames: number, p1 = 0, p2 = 0): void {
  for (let i = 0; i < frames; i++) stepMatch(m, [p1, p2]);
}

describe('match flow', () => {
  it('ignores input during the intro, then starts the fight', () => {
    const m = createMatch(brawler, striker);
    const x = m.fighters[0].x;
    run(m, INTRO_FRAMES - 1, Button.Right);
    expect(m.phase).toBe('intro');
    expect(m.fighters[0].x).toBe(x);
    run(m, 1);
    expect(m.phase).toBe('fight');
  });

  it('awards the round on time-up to the fighter with more health', () => {
    const m = fightAt(200);
    m.fighters[1].health = 50;
    m.timer = 1;
    run(m, 1);
    expect(m.phase).toBe('ko');
    expect(m.wins).toEqual([1, 0]);
  });

  it('ends the match after enough round wins', () => {
    const m = fightAt(200);
    for (let r = 0; r < ROUNDS_TO_WIN; r++) {
      while (m.phase !== 'fight') run(m, 1);
      m.fighters[1].health = 1;
      m.fighters[0].x = 200;
      m.fighters[1].x = 230;
      stepMatch(m, [Button.Light, 0]);
      run(m, 10);
      expect(m.phase).toBe('ko');
      run(m, KO_FRAMES);
    }
    expect(m.phase).toBe('over');
    expect(m.matchWinner).toBe(0);
  });
});

describe('movement', () => {
  it('walks, and stays inside the stage', () => {
    const m = fightAt(200);
    run(m, 10, Button.Left);
    expect(m.fighters[0].x).toBe(200 - 10 * brawler.walkSpeed);
    run(m, 600, Button.Left);
    expect(m.fighters[0].x).toBe(brawler.width / 2);
    run(m, 600, Button.Right, Button.Right);
    expect(m.fighters[1].x).toBe(STAGE_WIDTH - brawler.width / 2);
  });

  it('jumps and lands', () => {
    const m = fightAt(200);
    run(m, 5, Button.Up);
    expect(m.fighters[0].y).toBeLessThan(FLOOR_Y);
    expect(m.fighters[0].state).toBe('jump');
    run(m, 120);
    expect(m.fighters[0].y).toBe(FLOOR_Y);
    expect(m.fighters[0].state).toBe('idle');
  });

  it('does not let fighters overlap', () => {
    const m = fightAt(60);
    run(m, 120, Button.Right, Button.Left);
    expect(m.fighters[1].x - m.fighters[0].x).toBeGreaterThanOrEqual(brawler.width);
  });
});

describe('combat', () => {
  it('follows the frame data: no damage before startup, one hit per attack', () => {
    const m = fightAt(30);
    const light = brawler.moves.light;
    stepMatch(m, [Button.Light, 0]);
    run(m, light.startup - 1);
    expect(m.fighters[1].health).toBe(brawler.maxHealth);
    run(m, 1);
    expect(m.fighters[1].health).toBe(brawler.maxHealth - light.damage);
    expect(m.fighters[1].state).toBe('hitstun');
    run(m, light.active + light.recovery);
    expect(m.fighters[1].health).toBe(brawler.maxHealth - light.damage);
    expect(m.fighters[0].state).toBe('idle');
  });

  it('misses when out of range', () => {
    const m = fightAt(120);
    stepMatch(m, [Button.Heavy, 0]);
    run(m, 40);
    expect(m.fighters[1].health).toBe(brawler.maxHealth);
  });

  it('is blocked by holding away', () => {
    // Point blank, so walking back during the startup doesn't take the defender out of range.
    const m = fightAt(brawler.width);
    stepMatch(m, [Button.Light, Button.Right]);
    run(m, brawler.moves.light.startup, 0, Button.Right);
    expect(m.fighters[1].health).toBe(brawler.maxHealth);
    expect(m.fighters[1].state).toBe('blockstun');
  });

  it('buffers an attack pressed during recovery', () => {
    const m = fightAt(120);
    const light = brawler.moves.light;
    const total = light.startup + light.active + light.recovery;
    stepMatch(m, [Button.Light, 0]);
    run(m, total - 4);
    stepMatch(m, [Button.Heavy, 0]); // 3 frames before recovery ends
    run(m, 4);
    expect(m.fighters[0].state).toBe('attack');
    expect(m.fighters[0].move).toBe('heavy');
  });

  it('knocks out at zero health', () => {
    const m = fightAt(30);
    m.fighters[1].health = 1;
    stepMatch(m, [Button.Light, 0]);
    run(m, brawler.moves.light.startup);
    expect(m.fighters[1].state).toBe('ko');
    expect(m.phase).toBe('ko');
    expect(m.roundWinner).toBe(0);
  });
});

describe('determinism', () => {
  it('produces identical state from identical inputs', () => {
    const play = () => {
      const m = createMatch(brawler, striker);
      const cpus = [createCpu(7), createCpu(42)];
      for (let i = 0; i < 3000; i++) stepMatch(m, [cpus[0](m, 0), cpus[1](m, 1)]);
      return JSON.stringify(m);
    };
    const first = play();
    expect(play()).toBe(first);
    // The CPUs should actually have fought.
    const m = JSON.parse(first) as Match;
    expect(m.round > 1 || m.fighters.some((f) => f.health < 90)).toBe(true);
  });
});
