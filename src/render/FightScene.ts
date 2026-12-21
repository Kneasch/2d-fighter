import * as Phaser from 'phaser';
import { createCpu } from '../ai/cpu';
import { characters } from '../data/characters';
import {
  P1_KEYS,
  P2_KEYS,
  combine,
  gamepad,
  isKeyDown,
  keyboard,
  pauseHeld,
  touch,
  type InputSource,
} from '../input/sources';
import { activeMove, hitboxRect, hurtbox, type Rect } from '../sim/combat';
import { isInvincible } from '../sim/fighter';
import { FLOOR_Y, ROUNDS_TO_WIN, STAGE_HEIGHT, STAGE_WIDTH, TICK_RATE } from '../sim/config';
import { Button } from '../sim/input';
import { createMatch, stepMatch, type Match } from '../sim/match';
import type { CombatEvent } from '../sim/types';
import { pickFrame, type SpriteMeta } from './sprites';
import type { GameMode } from './TitleScene';
import { SCALE, VIEW_HEIGHT, VIEW_WIDTH, textStyle } from './view';

const STEP_MS = 1000 / TICK_RATE;
const MAX_STEPS_PER_FRAME = 5;

/** Camera: zooms in on the fighters, out to the whole stage when they are far apart. */
const MAX_ZOOM = 1.6;
/** Stage units kept visible around the two fighters. */
const CAMERA_MARGIN = 150;
/** How far the camera looks above the fighters' feet, in stage units. */
const CAMERA_LIFT = 40;
/** Fraction of the way to the target zoom/position the camera moves each frame. */
const CAMERA_EASE = 0.12;
const color = (hex: string): number => parseInt(hex.slice(1), 16);

/** The extra data tools/pixel writes into each atlas (origin and animations). */
const spriteMeta = (texture: Phaser.Textures.Texture): SpriteMeta =>
  (texture.customData as { meta: SpriteMeta }).meta;

interface Spark {
  x: number;
  y: number;
  life: number;
  block: boolean;
}

/**
 * Draws the match and feeds it input. All game rules live in src/sim;
 * this scene only reads the Match state and paints it.
 */
export class FightScene extends Phaser.Scene {
  private match!: Match;
  private sources!: [InputSource, InputSource];
  /** Stage background, drawn behind the fighters. */
  private stageGfx!: Phaser.GameObjects.Graphics;
  /** Effects and debug boxes, drawn in front of the fighters (in the world, so they zoom). */
  private gfx!: Phaser.GameObjects.Graphics;
  /** Health bars and round markers, drawn by a fixed, unzoomed HUD camera. */
  private hudGfx!: Phaser.GameObjects.Graphics;
  /** One sprite per fighter, or null when that character has no sprite atlas. */
  private sprites: [Phaser.GameObjects.Sprite | null, Phaser.GameObjects.Sprite | null] = [null, null];
  private timerText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private accumulator = 0;
  private paused = false;
  private pauseWasHeld = false;
  private boxesWasHeld = false;
  private showBoxes = false;
  private sparks: Spark[] = [];
  private overFrames = 0;

  constructor() {
    super('fight');
  }

  preload(): void {
    // Sprite atlases are exported by tools/pixel (npm run art:export).
    for (const c of Object.values(characters)) {
      if (c.sprite && !this.textures.exists(c.sprite)) {
        this.load.atlas(c.sprite, `assets/sprites/${c.sprite}.png`, `assets/sprites/${c.sprite}.json`);
      }
    }
  }

  create(data: { mode?: GameMode }): void {
    this.match = createMatch(characters.brawler, characters.striker);
    this.accumulator = 0;
    this.paused = false;
    this.pauseWasHeld = true; // ignore a pause button still held from the title screen
    this.sparks = [];
    this.overFrames = 0;

    const p1 = combine(keyboard(P1_KEYS), gamepad(0), touch);
    if (data.mode === 'versus') {
      this.sources = [p1, combine(keyboard(P2_KEYS), gamepad(1))];
    } else {
      const cpu = createCpu(Date.now());
      this.sources = [p1, () => cpu(this.match, 1)];
    }

    this.stageGfx = this.add.graphics();
    this.sprites = [this.makeSprite(0), this.makeSprite(1)];
    this.gfx = this.add.graphics();
    const world = [this.stageGfx, this.gfx, ...this.sprites.filter((s) => s !== null)];

    this.hudGfx = this.add.graphics();
    const cx = VIEW_WIDTH / 2;
    const right = VIEW_WIDTH - 20 * SCALE;
    this.timerText = this.add.text(cx, 14 * SCALE, '', textStyle(18)).setOrigin(0.5);
    this.banner = this.add.text(cx, VIEW_HEIGHT * 0.4, '', { ...textStyle(32), align: 'center' }).setOrigin(0.5);
    const hud: Phaser.GameObjects.GameObject[] = [
      this.hudGfx,
      this.timerText,
      this.banner,
      this.add.text(20 * SCALE, 28 * SCALE, this.match.chars[0].name, textStyle(9)),
      this.add.text(right, 28 * SCALE, this.match.chars[1].name, textStyle(9)).setOrigin(1, 0),
    ];
    // Keyboard controls, top right. Touch devices have on-screen buttons (and a pause button) there instead.
    if (!window.matchMedia('(pointer: coarse)').matches) {
      const lines = [
        `${data.mode === 'versus' ? 'P1  ' : ''}WASD move   N light   J medium   I heavy   O dash`,
        ...(data.mode === 'versus' ? ['P2  Arrows move   K light   L heavy'] : []),
        'Hold back to block   Back + O shield   Esc pause   B boxes',
      ];
      const style = { ...textStyle(6), align: 'right', color: '#9aa4b8' };
      hud.push(this.add.text(right, 40 * SCALE, lines.join('\n'), style).setOrigin(1, 0).setLineSpacing(SCALE));
    }

    // Two cameras: the main one follows and zooms on the fighters, the HUD one stays fixed.
    const cam = this.cameras.main;
    cam.setBounds(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    cam.ignore(hud);
    this.cameras.add(0, 0, VIEW_WIDTH, VIEW_HEIGHT).ignore(world);
    this.updateCamera(1); // start already framed on the fighters
  }

  /** Frame both fighters; `ease` is the fraction of the way to move this frame (1 = jump there). */
  private updateCamera(ease: number): void {
    const cam = this.cameras.main;
    const [a, b] = this.match.fighters;
    const span = (Math.abs(a.x - b.x) + CAMERA_MARGIN) * SCALE;
    const zoom = Phaser.Math.Clamp(VIEW_WIDTH / span, 1, MAX_ZOOM);
    cam.setZoom(cam.zoom + (zoom - cam.zoom) * ease);
    const x = ((a.x + b.x) / 2) * SCALE;
    const y = ((a.y + b.y) / 2 - CAMERA_LIFT) * SCALE;
    const cur = cam.midPoint;
    cam.centerOn(cur.x + (x - cur.x) * ease, cur.y + (y - cur.y) * ease);
  }

  update(_time: number, delta: number): void {
    this.handleMetaKeys();

    // Fixed timestep: the sim always advances in exact 1/60 s ticks, whatever the display rate.
    if (!this.paused) {
      this.accumulator += Math.min(delta, STEP_MS * MAX_STEPS_PER_FRAME);
      while (this.accumulator >= STEP_MS) {
        this.accumulator -= STEP_MS;
        const events = stepMatch(this.match, [this.sources[0](), this.sources[1]()]);
        this.onEvents(events);
        for (const s of this.sparks) s.life--;
      }
      this.sparks = this.sparks.filter((s) => s.life > 0);
      this.updateCamera(CAMERA_EASE);
    }
    this.draw();
  }

  private makeSprite(i: 0 | 1): Phaser.GameObjects.Sprite | null {
    const key = this.match.chars[i].sprite;
    if (!key || !this.textures.exists(key)) return null;
    const texture = this.textures.get(key);
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST); // keep pixels crisp when scaled up
    const meta = spriteMeta(texture);
    // Atlases exported at a higher --scale have more pixels per stage unit; shrink them back to stage size.
    return this.add.sprite(0, 0, key).setScale(SCALE / Number(meta.scale ?? 1)).setOrigin(meta.origin.x, meta.origin.y);
  }

  private handleMetaKeys(): void {
    const pause = pauseHeld();
    if (pause && !this.pauseWasHeld) this.paused = !this.paused;
    this.pauseWasHeld = pause;

    const boxes = isKeyDown('KeyB');
    if (boxes && !this.boxesWasHeld) this.showBoxes = !this.showBoxes;
    this.boxesWasHeld = boxes;

    // After the match, wait half a second, then any attack / Enter / tap returns to the title.
    if (this.match.phase === 'over' && ++this.overFrames > 30) {
      const attack = this.sources[0]() & (Button.Light | Button.Medium | Button.Heavy);
      if (attack || isKeyDown('Enter') || this.input.activePointer.isDown) this.scene.start('title');
    }
  }

  /** Hook for effects and sound: called with every hit and block. */
  private onEvents(events: CombatEvent[]): void {
    for (const e of events) {
      this.sparks.push({ x: e.x, y: e.y, life: 10, block: e.type !== 'hit' });
      if (e.type === 'hit') this.cameras.main.shake(80, 0.004);
    }
  }

  private rect(r: Rect, fill: number, alpha = 1, target = this.gfx): void {
    target.fillStyle(fill, alpha);
    target.fillRect(r.x * SCALE, r.y * SCALE, r.w * SCALE, r.h * SCALE);
  }

  private draw(): void {
    const m = this.match;
    const g = this.gfx;
    g.clear();

    // Stage.
    this.stageGfx.clear();
    this.rect({ x: 0, y: 0, w: STAGE_WIDTH, h: STAGE_HEIGHT }, 0x1b2030, 1, this.stageGfx);
    this.rect({ x: 0, y: FLOOR_Y, w: STAGE_WIDTH, h: STAGE_HEIGHT - FLOOR_Y }, 0x2c3347, 1, this.stageGfx);

    for (const i of [0, 1] as const) {
      const f = m.fighters[i];
      const c = m.chars[i];
      const body = hurtbox(f, c);
      const flash = f.state === 'hitstun' && f.stateFrame < 4;
      const move = activeMove(f, c);
      const sprite = this.sprites[i];

      if (sprite) {
        const meta = spriteMeta(sprite.texture);
        const frame = pickFrame(f, c, meta.animations);
        if (frame) sprite.setFrame(frame);
        // Sprites are drawn facing right; mirror them when facing left.
        sprite.setPosition(f.x * SCALE, f.y * SCALE).setFlipX(f.facing === -1);
        sprite.setOrigin(f.facing === -1 ? 1 - meta.origin.x : meta.origin.x, meta.origin.y);
        if (flash) sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
        else sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      } else {
        // No sprite atlas for this character: draw a placeholder rectangle.
        const tint = flash ? 0xffffff : f.state === 'blockstun' ? 0x8899aa : color(c.color);
        if (f.state === 'ko') {
          this.rect({ x: f.x - c.height / 2, y: f.y - c.width, w: c.height, h: c.width }, tint, 0.8);
        } else {
          this.rect(body, tint);
          this.rect({ x: f.x + f.facing * (c.width / 2 - 6) - 2, y: body.y + 10, w: 4, h: 4 }, 0x000000);
        }
        if (move) this.rect(hitboxRect(f, move.hitbox), 0xffffff, 0.9);
        else if (f.state === 'attack' && f.move) this.rect(hitboxRect(f, c.moves[f.move].hitbox), 0xffffff, 0.25);
      }

      // Bubble shield: solid while invincible, then fading through the recovery.
      if (f.state === 'shield') {
        const { invincible, recovery } = c.shield;
        const alpha = isInvincible(f, c) ? 0.55 : 0.4 * (1 - (f.stateFrame - invincible) / Math.max(1, recovery));
        const r = c.height * 0.65;
        const cy = (f.y - c.height / 2) * SCALE;
        g.fillStyle(0x88ccff, alpha * 0.5);
        g.fillCircle(f.x * SCALE, cy, r * SCALE);
        g.lineStyle(SCALE, 0xcfeaff, alpha * 1.6);
        g.strokeCircle(f.x * SCALE, cy, r * SCALE);
      }

      if (this.showBoxes) {
        g.lineStyle(SCALE, 0x00ff88, 1);
        g.strokeRect(body.x * SCALE, body.y * SCALE, body.w * SCALE, body.h * SCALE);
        if (move) {
          const hb = hitboxRect(f, move.hitbox);
          g.lineStyle(SCALE, 0xff3355, 1);
          g.strokeRect(hb.x * SCALE, hb.y * SCALE, hb.w * SCALE, hb.h * SCALE);
        }
      }
    }

    for (const s of this.sparks) {
      const size = (12 - s.life) * 1.5;
      this.rect({ x: s.x - size / 2, y: s.y - size / 2, w: size, h: size }, s.block ? 0x88ccff : 0xffd166, s.life / 10);
    }

    this.drawHud();
  }

  private drawHud(): void {
    const m = this.match;
    const h = this.hudGfx;
    h.clear();
    const barW = 190;
    const barH = 12;
    const y = 12;
    for (const i of [0, 1] as const) {
      const pct = m.fighters[i].health / m.chars[i].maxHealth;
      const x = i === 0 ? 20 : STAGE_WIDTH - 20 - barW;
      this.rect({ x: x - 2, y: y - 2, w: barW + 4, h: barH + 4 }, 0x000000, 1, h);
      this.rect({ x, y, w: barW, h: barH }, 0x55221f, 1, h);
      // Bars drain toward the outside edges.
      const w = barW * pct;
      this.rect({ x: i === 0 ? x + barW - w : x, y, w, h: barH }, pct > 0.3 ? 0x46c46a : 0xe5484d, 1, h);
      // Round wins.
      for (let n = 0; n < ROUNDS_TO_WIN; n++) {
        const px = i === 0 ? x + barW - 8 - n * 12 : x + n * 12;
        this.rect({ x: px, y: y + barH + 6, w: 8, h: 8 }, n < m.wins[i] ? 0xffd166 : 0x444b5e, 1, h);
      }
    }

    this.timerText.setText(String(Math.ceil(m.timer / TICK_RATE)));

    let text = '';
    if (this.paused) text = 'PAUSED';
    else if (m.phase === 'intro') text = m.phaseFrame < 60 ? `ROUND ${m.round}` : 'FIGHT!';
    else if (m.phase === 'ko') {
      const timeUp = m.fighters[0].health > 0 && m.fighters[1].health > 0;
      text = m.roundWinner === null ? 'DRAW' : timeUp ? 'TIME UP' : 'K.O.';
    } else if (m.phase === 'over' && m.matchWinner !== null) {
      text = `${m.chars[m.matchWinner].name.toUpperCase()} WINS\npress attack`;
    }
    this.banner.setText(text);
  }
}
