import { Button, type InputFrame } from '../sim/input';
import type { Match } from '../sim/match';

/** Small seeded random generator, so CPU matches are repeatable. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DECISION_FRAMES = 10;

/** A basic CPU opponent. It produces the same InputFrame a human would. */
export function createCpu(seed = 1): (m: Match, self: 0 | 1) => InputFrame {
  const rand = mulberry32(seed);
  let held: InputFrame = 0;
  let tap: InputFrame = 0;
  let frames = 0;

  return (m, self) => {
    if (frames-- > 0) return held;
    frames = DECISION_FRAMES;

    const me = m.fighters[self];
    const foe = m.fighters[1 - self];
    const toward = foe.x >= me.x ? Button.Right : Button.Left;
    const away = toward === Button.Right ? Button.Left : Button.Right;
    const dist = Math.abs(foe.x - me.x);
    const r = rand();

    held = 0;
    tap = 0;
    if (foe.state === 'attack' && dist < 80 && r < 0.6) {
      held = away; // block, or now and then a bubble shield
      if (r < 0.1) tap = Button.Dash;
    } else if (dist > 48) {
      held = r < 0.06 ? toward | Button.Up : toward;
      if (r > 0.85) tap = Button.Dash; // dash in
    } else if (r < 0.35) tap = Button.Light;
    else if (r < 0.55) tap = Button.Medium;
    else if (r < 0.75) tap = Button.Heavy;
    else held = away;

    // Attack buttons are pressed for a single frame; movement is held.
    return held | tap;
  };
}
