import { FLOOR_Y } from './config';
import { clampToStage, isInvincible, setState } from './fighter';
import type { Box, CharacterData, CombatEvent, Fighter, MoveData } from './types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The area where a fighter can be hit, in stage coordinates. */
export function hurtbox(f: Fighter, data: CharacterData): Rect {
  return { x: f.x - data.width / 2, y: f.y - data.height, w: data.width, h: data.height };
}

/** A move's hitbox in stage coordinates, mirrored by facing. */
export function hitboxRect(f: Fighter, box: Box): Rect {
  const x = f.facing === 1 ? f.x + box.x : f.x - box.x - box.w;
  return { x, y: f.y + box.y, w: box.w, h: box.h };
}

/** The move whose hitbox is out this frame, if any. */
export function activeMove(f: Fighter, data: CharacterData): MoveData | null {
  if (f.state !== 'attack' || !f.move) return null;
  const m = data.moves[f.move];
  return f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active ? m : null;
}

function applyHit(
  attacker: Fighter,
  defender: Fighter,
  defenderData: CharacterData,
  move: MoveData,
): CombatEvent['type'] {
  attacker.hasHit = true;
  // A bubble shield spends the attack: no damage, no stun, no knockback.
  if (isInvincible(defender, defenderData)) return 'shield';
  const away = attacker.facing;
  const canBlock = defender.state === 'idle' || defender.state === 'walk' || defender.state === 'blockstun';
  if (defender.blocking && canBlock && defender.y >= FLOOR_Y) {
    setState(defender, 'blockstun');
    defender.stunFrames = move.blockstun;
    defender.vx = away * move.knockback * 0.5;
    return 'block';
  }
  defender.health = Math.max(0, defender.health - move.damage);
  defender.vx = away * move.knockback;
  defender.stunFrames = move.hitstun;
  if (defender.health === 0) {
    setState(defender, 'ko');
    defender.vy = -3;
  } else {
    setState(defender, 'hitstun');
  }
  return 'hit';
}

/** Check both fighters' attacks against each other. Both are checked before either is applied, so trades work. */
export function resolveCombat(
  fighters: [Fighter, Fighter],
  chars: [CharacterData, CharacterData],
): CombatEvent[] {
  const events: CombatEvent[] = [];
  const hits: (MoveData | null)[] = [null, null];
  const boxes: (Rect | null)[] = [null, null];

  for (const i of [0, 1] as const) {
    const attacker = fighters[i];
    const defender = fighters[1 - i];
    const move = activeMove(attacker, chars[i]);
    if (!move || attacker.hasHit || defender.state === 'ko') continue;
    const box = hitboxRect(attacker, move.hitbox);
    if (overlaps(box, hurtbox(defender, chars[1 - i]))) {
      hits[i] = move;
      boxes[i] = box;
    }
  }

  for (const i of [0, 1] as const) {
    const move = hits[i];
    const box = boxes[i];
    if (!move || !box) continue;
    const type = applyHit(fighters[i], fighters[1 - i], chars[1 - i], move);
    events.push({ type, attacker: i, x: box.x + box.w / 2, y: box.y + box.h / 2 });
  }
  return events;
}

/** Stop fighters from walking through each other. */
export function separate(fighters: [Fighter, Fighter], chars: [CharacterData, CharacterData]): void {
  const [a, b] = fighters;
  const ra = hurtbox(a, chars[0]);
  const rb = hurtbox(b, chars[1]);
  if (!overlaps(ra, rb)) return;
  const minGap = (chars[0].width + chars[1].width) / 2;
  const side = a.x <= b.x ? 1 : -1;
  const push = (minGap - Math.abs(b.x - a.x)) / 2;
  a.x -= side * push;
  b.x += side * push;
  clampToStage(a, chars[0]);
  clampToStage(b, chars[1]);
}
