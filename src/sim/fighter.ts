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
    airDashUsed: false,
  };
}

export function setState(f: Fighter, state: FighterState): void {
  f.state = state;
  f.stateFrame = 0;
  if (state !== 'attack') f.move = null;
}

const isGrounded = (f: Fighter): boolean => f.y >= FLOOR_Y && f.vy >= 0;

/** True during the first frames of a bubble shield, when nothing can hit the fighter. */
export const isInvincible = (f: Fighter, data: CharacterData): boolean =>
  f.state === 'shield' && f.stateFrame < data.shield.invincible;

/** Attack buttons, strongest first: if several are pressed on the same frame, the strongest wins. */
const ATTACKS: [number, MoveName][] = [
  [Button.Heavy, 'heavy'],
  [Button.Medium, 'medium'],
  [Button.Light, 'light'],
];

function startAttack(f: Fighter, move: MoveName): void {
  setState(f, 'attack');
  f.move = move;
  f.hasHit = false;
  f.vx = 0;
  f.bufferedMove = null;
}

/** Whether Dash can be used right now: from almost anything except being hit or a shield's recovery. */
function canDash(f: Fighter, data: CharacterData): boolean {
  if (!isGrounded(f) && f.airDashUsed) return false;
  switch (f.state) {
    case 'idle':
    case 'walk':
    case 'jump':
    case 'dash':
      return true;
    case 'attack':
      return f.move !== null && data.moves[f.move].dashCancel !== false;
    default:
      return false;
  }
}

/** Dash forward, or with back held, put up a bubble shield. Gravity pauses for both. */
function startDash(f: Fighter, data: CharacterData, back: boolean): void {
  if (!isGrounded(f)) f.airDashUsed = true;
  setState(f, back ? 'shield' : 'dash');
  f.vx = back ? 0 : f.facing * data.dash.speed;
  f.vy = 0;
}

/** Back to neutral: standing if on the ground, falling otherwise. */
function endAction(f: Fighter, data: CharacterData): void {
  if (isGrounded(f)) {
    setState(f, 'idle');
    f.vx = 0;
  } else {
    // Leaving an air dash keeps a little forward drift.
    f.vx = f.state === 'dash' ? f.facing * data.walkSpeed : 0;
    setState(f, 'jump');
  }
}

/** Advance one fighter by one tick. Hit detection happens afterwards, in combat.ts. */
export function stepFighter(f: Fighter, input: InputFrame, data: CharacterData, opponentX: number): void {
  const pressed = input & ~f.prevInput;
  f.prevInput = input;
  f.stateFrame++;

  // Input buffer: remember an attack press for a few frames.
  const attack = ATTACKS.find(([button]) => has(pressed, button));
  if (attack) {
    f.bufferedMove = attack[1];
    f.bufferFrames = INPUT_BUFFER_FRAMES;
  } else if (f.bufferFrames > 0 && --f.bufferFrames === 0) {
    f.bufferedMove = null;
  }

  // Timed exits from states.
  if (f.state === 'attack' && f.move) {
    const m = data.moves[f.move];
    if (f.stateFrame >= m.startup + m.active + m.recovery) endAction(f, data);
  } else if (f.state === 'dash') {
    if (f.stateFrame >= data.dash.frames) endAction(f, data);
  } else if (f.state === 'shield') {
    if (f.stateFrame >= data.shield.invincible + data.shield.recovery) endAction(f, data);
  } else if (f.state === 'hitstun' || f.state === 'blockstun') {
    if (--f.stunFrames <= 0 && isGrounded(f)) setState(f, 'idle');
  }

  const dir = (has(input, Button.Right) ? 1 : 0) - (has(input, Button.Left) ? 1 : 0);
  const grounded = f.state === 'idle' || f.state === 'walk';
  // On the ground, always face the opponent before deciding what "back" means.
  if (grounded) f.facing = opponentX >= f.x ? 1 : -1;
  const back = dir === -f.facing;

  if (has(pressed, Button.Dash) && canDash(f, data)) {
    startDash(f, data, back);
    f.blocking = false;
  } else if (grounded) {
    f.blocking = back;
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
  } else if (f.state === 'dash') {
    // Dash cancels into anything: an attack, or (on the ground) a jump that keeps some momentum.
    f.blocking = false;
    if (f.bufferedMove) {
      startAttack(f, f.bufferedMove);
    } else if (has(input, Button.Up) && isGrounded(f)) {
      setState(f, 'jump');
      f.vy = -data.jumpVelocity;
      f.vx = f.facing * data.walkSpeed * 1.5;
    }
  } else if (f.state === 'blockstun') {
    f.blocking = back;
  } else {
    f.blocking = false;
  }

  // Ground friction while stunned or knocked out.
  if ((f.state === 'hitstun' || f.state === 'blockstun' || f.state === 'ko') && isGrounded(f)) {
    f.vx *= 0.85;
  }

  // Physics. Dashes and shields hang in the air.
  const floating = f.state === 'dash' || f.state === 'shield';
  if (!isGrounded(f) && !floating) f.vy += data.gravity;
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
  if (isGrounded(f)) f.airDashUsed = false;
  clampToStage(f, data);
}

export function clampToStage(f: Fighter, data: CharacterData): void {
  const half = data.width / 2;
  if (f.x < half) f.x = half;
  if (f.x > STAGE_WIDTH - half) f.x = STAGE_WIDTH - half;
}
