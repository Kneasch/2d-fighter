// Packs a sprite's frames into one PNG plus a JSON atlas that Phaser loads with `this.load.atlas(...)`.
import { blit, createImage } from './image.mjs';
import { encodePng } from './png.mjs';
import { bounds, frameImage } from './sprite.mjs';

/**
 * @returns {{png: Buffer, json: string}} file contents for <name>.png and <name>.json
 */
export function buildAtlas(sprite, { scale = 1, padding = 1 } = {}) {
  const [w, h] = sprite.size;
  const items = Object.keys(sprite.frames).map((name) => {
    const box = bounds(sprite.frames[name].rows) ?? { x: 0, y: 0, w: 1, h: 1 };
    return { name, box, image: frameImage(sprite, name) };
  });

  // Shelf packing: tallest first, left to right, wrapping at a roughly square width.
  const area = items.reduce((sum, { box }) => sum + (box.w * scale + padding) * (box.h * scale + padding), 0);
  const widest = Math.max(1, ...items.map(({ box }) => box.w * scale + padding * 2));
  const maxWidth = Math.max(widest, Math.ceil(Math.sqrt(area) * 1.15));
  let x = padding, y = padding, shelf = 0, sheetW = 1;
  for (const item of [...items].sort((a, b) => b.box.h - a.box.h || a.name.localeCompare(b.name))) {
    const bw = item.box.w * scale, bh = item.box.h * scale;
    if (x + bw + padding > maxWidth) { x = padding; y += shelf + padding; shelf = 0; }
    item.at = { x, y };
    x += bw + padding;
    shelf = Math.max(shelf, bh);
    sheetW = Math.max(sheetW, x);
  }
  const sheet = createImage(sheetW, y + shelf + padding);

  const frames = {};
  for (const { name, box, image, at } of items) {
    blit(sheet, image, at.x, at.y, scale, box.x, box.y, box.w, box.h);
    frames[name] = {
      frame: { x: at.x, y: at.y, w: box.w * scale, h: box.h * scale },
      rotated: false,
      trimmed: true,
      spriteSourceSize: { x: box.x * scale, y: box.y * scale, w: box.w * scale, h: box.h * scale },
      sourceSize: { w: w * scale, h: h * scale },
    };
  }
  const [ax, ay] = sprite.anchor;
  const meta = {
    app: 'tools/pixel',
    image: `${sprite.name}.png`,
    format: 'RGBA8888',
    size: { w: sheet.width, h: sheet.height },
    scale: String(scale),
    // Game-specific extras:
    kind: sprite.kind ?? 'sprite',
    // Where the anchor sits as a fraction of the frame; use it as the Phaser sprite origin.
    origin: { x: (ax + 0.5) / w, y: (ay + 1) / h },
    animations: sprite.animations,
  };
  return { png: encodePng(sheet), json: JSON.stringify({ frames, meta }, null, 2) + '\n' };
}
