import type { CharacterData, Fighter } from '../sim/types';

/** One animation as exported by tools/pixel (see `meta.animations` in public/assets/sprites/*.json). */
export interface SpriteAnimation {
  frames: string[];
  fps: number;
  loop?: boolean;
}

export interface SpriteMeta {
  /** Pixels per stage unit the atlas was exported at (`export --scale`). */
  scale: string;
  origin: { x: number; y: number };
  animations: Record<string, SpriteAnimation>;
}

const TICKS_PER_SECOND = 60;

/**
 * Which sprite frame to show for a fighter.
 *
 * Frames are picked from the simulation state rather than played on a timer, so what you see
 * always matches the frame data: an attack's hitting frame shows exactly while its hitbox is out.
 */
export function pickFrame(f: Fighter, c: CharacterData, anims: Record<string, SpriteAnimation>): string | null {
  const use = (name: string): SpriteAnimation | undefined => anims[name] ?? anims.idle;
  const at = (anim: SpriteAnimation | undefined, index: number): string | null =>
    anim ? anim.frames[Math.max(0, Math.min(anim.frames.length - 1, Math.floor(index)))] : null;
  const timed = (anim: SpriteAnimation | undefined): string | null => {
    if (!anim) return null;
    const index = Math.floor((f.stateFrame * anim.fps) / TICKS_PER_SECOND);
    return at(anim, anim.loop === false ? index : index % anim.frames.length);
  };

  switch (f.state) {
    case 'attack': {
      if (!f.move) return timed(use('idle'));
      const anim = use(f.move);
      const m = c.moves[f.move];
      const n = anim?.frames.length ?? 0;
      // First frame = startup, second = active, the rest = recovery.
      if (f.stateFrame < m.startup || n < 2) return at(anim, 0);
      if (f.stateFrame < m.startup + m.active || n < 3) return at(anim, 1);
      const t = (f.stateFrame - m.startup - m.active) / Math.max(1, m.recovery);
      return at(anim, 2 + t * (n - 2));
    }
    case 'jump': {
      const anim = use('jump');
      const n = anim?.frames.length ?? 1;
      return at(anim, f.vy < -2 ? 0 : f.vy > 2 ? n - 1 : (n - 1) / 2);
    }
    case 'walk':
      return timed(use('walk'));
    case 'dash':
      return timed(anims.dash ?? anims.walk ?? anims.idle);
    case 'shield':
      // Bubble is drawn by the renderer; the fighter holds a guard pose.
      return at(anims.shield ?? anims.block ?? anims.idle, 0);
    case 'hitstun':
      return timed(use('hitstun'));
    case 'blockstun':
      return timed(use('block'));
    case 'ko':
      return timed(use('ko'));
    default:
      return timed(use('idle'));
  }
}
