import * as Phaser from 'phaser';
import { initTouch } from './input/sources';
import { FightScene } from './render/FightScene';
import { TitleScene } from './render/TitleScene';
import { VIEW_HEIGHT, VIEW_WIDTH } from './render/view';

initTouch(document.getElementById('touch')!);

new Phaser.Game({
  type: Phaser.AUTO, // WebGL where available, Canvas otherwise
  parent: 'game',
  width: VIEW_WIDTH,
  height: VIEW_HEIGHT,
  backgroundColor: '#111111',
  // One fixed logical size, letterboxed to fit any screen.
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [TitleScene, FightScene],
});
