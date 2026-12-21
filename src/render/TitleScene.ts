import * as Phaser from 'phaser';
import { isKeyDown } from '../input/sources';
import { SCALE, VIEW_HEIGHT, VIEW_WIDTH, textStyle } from './view';

export type GameMode = 'cpu' | 'versus';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  create(): void {
    const cx = VIEW_WIDTH / 2;
    this.add.text(cx, VIEW_HEIGHT * 0.25, '2D FIGHTER', textStyle(36)).setOrigin(0.5);

    // 2-player ('versus') is hidden for now; FightScene still supports it.
    this.option(cx, VIEW_HEIGHT * 0.55, '1 PLAYER  (vs CPU)', 'cpu');

    const help =
      'A/D move, W jump.  N light, J medium, I heavy, O dash.\n' +
      'Hold away from your opponent to block; back + dash for a bubble shield.\n' +
      'Esc pauses.  B shows hitboxes.';
    this.add.text(cx, VIEW_HEIGHT * 0.85, help, { ...textStyle(9), align: 'center', color: '#9aa' }).setOrigin(0.5);
  }

  private option(x: number, y: number, label: string, mode: GameMode): void {
    const text = this.add.text(x, y, label, textStyle(17)).setOrigin(0.5).setPadding(12 * SCALE, 5 * SCALE);
    text.setInteractive({ useHandCursor: true });
    text.on('pointerover', () => text.setColor('#ffd166'));
    text.on('pointerout', () => text.setColor('#ffffff'));
    text.on('pointerup', () => this.start(mode));
  }

  update(): void {
    if (isKeyDown('Digit1') || isKeyDown('Numpad1'))this.start('cpu');
  }

  private start(mode: GameMode): void {
    this.scene.start('fight', { mode });
  }
}
