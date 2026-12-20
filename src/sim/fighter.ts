import { FLOOR_Y, INPUT_BUFFER_FRAMES, STAGE_WIDTH } from './config';
import { Button, has, type InputFrame } from './input';
import type { CharacterData, Fighter, FighterState, MoveName } from './types';

export function createFighter(data: CharacterData, x: number, facing: 1 | -1): Fighter {
  return {
    x,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    facing,
    health: data.maxHealth,
    state: 'idle',
    stateFrame: 0,
    move: null,
    hasHit: false,
    stunFrames: 0,
    blocking: false,
    prevInput: 0,
    bufferedMove: null,
    bufferFrames: 0,
  };
}

export function setState(f: Fighter, state: FighterState): void {
  f.state = state;
  f.stateFrame = 0;
  if (state !== 'attack') f.move = null;
}

const isGrounded = (f: Fighter): boolean => f.y >= FLOOR_Y && f.vy >= 0;

function startAttack(f: Fighter, move: MoveName): void {
  setState(f, 'attack');
  f.move = move;
  f.hasHit = false;
  f.vx = 0;
  f.bufferedMove = null;
}

/** Advance one fighter by one tick. Hit detection happens afterwards, in combat.ts. */
export function stepFighter(f: Fighter, input: InputFrame, data: CharacterData, opponentX: number): void {
  const pressed = input & ~f.prevInput;
  f.prevInput = input;
  f.stateFrame++;

  // Input buffer: remember an attack press for a few frames.
  if (has(pressed, Button.Heavy)) {
    f.bufferedMove = 'heavy';
    f.bufferFrames = INPUT_BUFFER_FRAMES;
  } else if (has(pressed, Button.Light)) {
    f.bufferedMove = 'light';
    f.bufferFrames = INPUT_BUFFER_FRAMES;
  } else if (f.bufferFrames > 0 && --f.bufferFrames === 0) {
    f.bufferedMove = null;
  }

  // Timed exits from states.
  if (f.state === 'attack' && f.move) {
    const m = data.moves[f.move];
    if (f.stateFrame >= m.startup + m.active + m.recovery) setState(f, 'idle');
  } else if (f.state === 'hitstun' || f.state === 'blockstun') {
    if (--f.stunFrames <= 0 && isGrounded(f)) setState(f, 'idle');
  }

  const dir = (has(input, Button.Right) ? 1 : 0) - (has(input, Button.Left) ? 1 : 0);

  if (f.state === 'idle' || f.state === 'walk') {
    f.facing = opponentX >= f.x ? 1 : -1;
    f.blocking = dir === -f.facing;
    if (f.bufferedMove) {
      startAttack(f, f.bufferedMove);
    } else if (has(input, Button.Up)) {
      setState(f, 'jump');
      f.vy = -data.jumpVelocity;
      f.vx = dir * data.walkSpeed;
    } else {
      f.vx = dir * data.walkSpeed;
      const next = dir === 0 ? 'idle' : 'walk';
      if (f.state !== next) setState(f, next);
    }
  } else if (f.state === 'blockstun') {
    f.blocking = dir === -f.facing;
  } else {
    f.blocking = false;
  }

  // Ground friction while stunned or knocked out.
  if ((f.state === 'hitstun' || f.state === 'blockstun' || f.state === 'ko') && isGrounded(f)) {
    f.vx *= 0.85;
  }

  // Physics.
  if (!isGrounded(f)) f.vy += data.gravity;
  f.x += f.vx;
  f.y += f.vy;
  if (f.y >= FLOOR_Y && f.vy >= 0) {
    f.y = FLOOR_Y;
    f.vy = 0;
    if (f.state === 'jump') {
      setState(f, 'idle');
      f.vx = 0;
    }
  }
  clampToStage(f, data);
}

export function clampToStage(f: Fighter, data: CharacterData): void {
  const half = data.width / 2;
  if (f.x < half) f.x = half;
  if (f.x > STAGE_WIDTH - half) f.x = STAGE_WIDTH - half;
}
