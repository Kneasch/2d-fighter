import {
  INTRO_FRAMES,
  KO_FRAMES,
  ROUNDS_TO_WIN,
  ROUND_SECONDS,
  STAGE_WIDTH,
  TICK_RATE,
} from './config';
import { resolveCombat, separate } from './combat';
import { createFighter, stepFighter } from './fighter';
import type { InputFrame } from './input';
import type { CharacterData, CombatEvent, Fighter } from './types';

export type MatchPhase = 'intro' | 'fight' | 'ko' | 'over';

/** The complete game state. Plain data: easy to snapshot, test, replay or send over a network. */
export interface Match {
  chars: [CharacterData, CharacterData];
  fighters: [Fighter, Fighter];
  phase: MatchPhase;
  phaseFrame: number;
  /** Frames left in the round. */
  timer: number;
  round: number;
  wins: [number, number];
  /** Winner of the last finished round; null for a draw. */
  roundWinner: 0 | 1 | null;
  matchWinner: 0 | 1 | null;
}

function spawn(chars: [CharacterData, CharacterData]): [Fighter, Fighter] {
  return [
    createFighter(chars[0], STAGE_WIDTH * 0.3, 1),
    createFighter(chars[1], STAGE_WIDTH * 0.7, -1),
  ];
}

export function createMatch(p1: CharacterData, p2: CharacterData): Match {
  const chars: [CharacterData, CharacterData] = [p1, p2];
  return {
    chars,
    fighters: spawn(chars),
    phase: 'intro',
    phaseFrame: 0,
    timer: ROUND_SECONDS * TICK_RATE,
    round: 1,
    wins: [0, 0],
    roundWinner: null,
    matchWinner: null,
  };
}

function setPhase(m: Match, phase: MatchPhase): void {
  m.phase = phase;
  m.phaseFrame = 0;
}

function endRound(m: Match): void {
  const [a, b] = m.fighters;
  m.roundWinner = a.health === b.health ? null : a.health > b.health ? 0 : 1;
  if (m.roundWinner !== null) m.wins[m.roundWinner]++;
  setPhase(m, 'ko');
}

/** Advance the whole match by one tick (1/60 s). Returns hit/block events for effects and sound. */
export function stepMatch(m: Match, inputs: [InputFrame, InputFrame]): CombatEvent[] {
  if (m.phase === 'over') return [];
  m.phaseFrame++;

  // Players only have control during the fight itself.
  const live = m.phase === 'fight';
  const [a, b] = m.fighters;
  const ax = a.x;
  stepFighter(a, live ? inputs[0] : 0, m.chars[0], b.x);
  stepFighter(b, live ? inputs[1] : 0, m.chars[1], ax);
  separate(m.fighters, m.chars);

  let events: CombatEvent[] = [];
  if (m.phase === 'intro') {
    if (m.phaseFrame >= INTRO_FRAMES) setPhase(m, 'fight');
  } else if (m.phase === 'fight') {
    events = resolveCombat(m.fighters, m.chars);
    m.timer--;
    if (a.health === 0 || b.health === 0 || m.timer <= 0) endRound(m);
  } else if (m.phase === 'ko' && m.phaseFrame >= KO_FRAMES) {
    const leader = m.wins[0] >= ROUNDS_TO_WIN ? 0 : m.wins[1] >= ROUNDS_TO_WIN ? 1 : null;
    if (leader !== null) {
      m.matchWinner = leader;
      setPhase(m, 'over');
    } else {
      m.round++;
      m.fighters = spawn(m.chars);
      m.timer = ROUND_SECONDS * TICK_RATE;
      setPhase(m, 'intro');
    }
  }
  return events;
}
