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
  /** Whether Dash can cancel this move at any point. Defaults to true; set false to lock a move in. */
  dashCancel?: boolean;
}

export type MoveName = 'light' | 'medium' | 'heavy';

/** Forward dash: `frames` long, moving `speed` stage units per frame. Attacks and jumps can cancel it. */
export interface DashData {
  frames: number;
  speed: number;
}

/** Back + Dash: the fighter stops, is invincible for `invincible` frames, then recovers for `recovery` frames. */
export interface ShieldData {
  invincible: number;
  recovery: number;
}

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
  dash: DashData;
  shield: ShieldData;
}

export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'attack'
  | 'dash'
  | 'shield'
  | 'hitstun'
  | 'blockstun'
  | 'ko';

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
  /** True once this jump's one air dash (or air shield) has been used; reset on landing. */
  airDashUsed: boolean;
}

export interface CombatEvent {
  /** 'shield': the attack hit a bubble shield and was spent without effect. */
  type: 'hit' | 'block' | 'shield';
  attacker: 0 | 1;
  x: number;
  y: number;
}
