// Tiny RGBA image helpers used for previews and exports.

export const createImage = (width, height) => ({ width, height, data: new Uint8Array(width * height * 4) });

/** '#rgb', '#rrggbb', '#rrggbbaa' or null/'transparent' → [r, g, b, a]. */
export function parseColor(value) {
  if (value === null || value === 'transparent') return [0, 0, 0, 0];
  let hex = String(value).replace(/^#/, '');
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
  if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) throw new Error(`invalid colour "${value}" (use #rrggbb)`);
  const n = (i) => parseInt(hex.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), hex.length === 8 ? n(6) : 255];
}

export const toHex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Darken (amount < 0) or lighten (amount > 0) a colour; amount is -1..1. */
export function shade(hex, amount) {
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  return toHex(parseColor(hex).slice(0, 3).map((v) => v + (target - v) * t));
}

export function fillRect(img, x, y, w, h, rgba) {
  for (let py = Math.max(0, y); py < Math.min(img.height, y + h); py++) {
    for (let px = Math.max(0, x); px < Math.min(img.width, x + w); px++) img.data.set(rgba, (py * img.width + px) * 4);
  }
}

/** Copy the non-transparent pixels of `src` onto `dst`, enlarged by an integer `scale`. */
export function blit(dst, src, dx, dy, scale = 1, sx = 0, sy = 0, sw = src.width - sx, sh = src.height - sy) {
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const s = ((sy + y) * src.width + sx + x) * 4;
      if (src.data[s + 3] === 0) continue;
      fillRect(dst, dx + x * scale, dy + y * scale, scale, scale, src.data.subarray(s, s + 4));
    }
  }
}

// 3x5 pixel font for preview labels. Each glyph is 5 rows of 3 bits.
const GLYPHS = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
  5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
  a: '010101111101101', b: '110101110101110', c: '011100100100011', d: '110101101101110', e: '111100110100111',
  f: '111100110100100', g: '011100101101011', h: '101101111101101', i: '111010010010111', j: '001001001101010',
  k: '101101110101101', l: '100100100100111', m: '101111111101101', n: '110101101101101', o: '010101101101010',
  p: '110101110100100', q: '010101101110011', r: '110101110101101', s: '011100010001110', t: '111010010010010',
  u: '101101101101111', v: '101101101101010', w: '101101111111101', x: '101101010101101', y: '101101010010010',
  z: '111001010100111', _: '000000000000111', '-': '000000111000000', '.': '000000000000010',
};

export function drawText(img, text, x, y, rgba, scale = 1) {
  [...String(text).toLowerCase()].forEach((ch, i) => {
    const glyph = GLYPHS[ch];
    if (!glyph) return;
    for (let n = 0; n < 15; n++) {
      if (glyph[n] === '1') fillRect(img, x + (i * 4 + (n % 3)) * scale, y + Math.floor(n / 3) * scale, scale, scale, rgba);
    }
  });
}

export const textWidth = (text, scale = 1) => String(text).length * 4 * scale;
