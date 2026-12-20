export interface Box {
  /** For hitboxes: distance in front of the fighter's centre. */
  x: number;
  /** Offset from the fighter's feet (negative = up). */
  y: number;
  w: number;
  h: number;
}

/** Frame data for one attack. All durations are in frames (1/60 s). */
export interface MoveData {
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  hitstun: number;
  blockstun: number;
  knockback: number;
  hitbox: Box;
}

export type MoveName = 'light' | 'heavy';

/** Everything that defines a character. Lives in src/data/characters/*.json. */
export interface CharacterData {
  name: string;
  /** Sprite atlas in public/assets/sprites (made with tools/pixel). Without one, a rectangle is drawn. */
  sprite?: string;
  color: string;
  width: number;
  height: number;
  walkSpeed: number;
  jumpVelocity: number;
  gravity: number;
  maxHealth: number;
  moves: Record<MoveName, MoveData>;
}

export type FighterState = 'idle' | 'walk' | 'jump' | 'attack' | 'hitstun' | 'blockstun' | 'ko';

export interface Fighter {
  /** Centre of the feet. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  health: number;
  state: FighterState;
  /** Frames spent in the current state. */
  stateFrame: number;
  move: MoveName | null;
  /** True once the current attack has connected, so it only hits once. */
  hasHit: boolean;
  stunFrames: number;
  /** True while holding away from the opponent on the ground. */
  blocking: boolean;
  prevInput: number;
  bufferedMove: MoveName | null;
  bufferFrames: number;
}

export interface CombatEvent {
  type: 'hit' | 'block';
  attacker: 0 | 1;
  x: number;
  y: number;
}
