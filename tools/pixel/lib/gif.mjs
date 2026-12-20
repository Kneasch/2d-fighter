// Minimal animated GIF encoder, for previews. No dependencies.

function lzw(minCodeSize, indices) {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let codeSize = minCodeSize + 1;
  let next = end + 1;
  let table = new Map();
  const out = [];
  let acc = 0, bits = 0;
  const emit = (code) => {
    acc |= code << bits;
    bits += codeSize;
    while (bits >= 8) { out.push(acc & 255); acc >>>= 8; bits -= 8; }
  };
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix * 256 + k;
    const found = table.get(key);
    if (found !== undefined) { prefix = found; continue; }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      table = new Map();
      codeSize = minCodeSize + 1;
      next = end + 1;
    } else {
      if (next >= 1 << codeSize) codeSize++;
      table.set(key, next++);
    }
    prefix = k;
  }
  emit(prefix);
  emit(end);
  if (bits > 0) out.push(acc & 255);
  return out;
}

/**
 * @param {{image:{width:number,height:number,data:Uint8Array}, delayMs:number}[]} frames same-sized RGBA frames
 * @param {{loop?:boolean}} [options]
 */
export function encodeGif(frames, { loop = true } = {}) {
  const { width, height } = frames[0].image;
  // Shared palette; index 0 is transparent.
  const colors = new Map();
  const indexed = frames.map(({ image }) => {
    const idx = new Uint8Array(width * height);
    for (let i = 0; i < idx.length; i++) {
      const d = i * 4;
      if (image.data[d + 3] < 128) continue;
      const rgb = (image.data[d] << 16) | (image.data[d + 1] << 8) | image.data[d + 2];
      let n = colors.get(rgb);
      if (n === undefined) {
        if (colors.size >= 255) throw new Error('GIF preview supports at most 255 colours');
        colors.set(rgb, (n = colors.size + 1));
      }
      idx[i] = n;
    }
    return idx;
  });
  let bitsPerPixel = 2;
  while (1 << bitsPerPixel < colors.size + 1) bitsPerPixel++;
  const table = Buffer.alloc(3 * (1 << bitsPerPixel));
  for (const [rgb, n] of colors) table.writeUIntBE(rgb, n * 3, 3);

  const u16 = (n) => [n & 255, n >> 8];
  const parts = [
    Buffer.from('GIF89a', 'ascii'),
    Buffer.from([...u16(width), ...u16(height), 0xf0 | (bitsPerPixel - 1), 0, 0]),
    table,
  ];
  if (loop) parts.push(Buffer.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0]));
  frames.forEach(({ delayMs }, f) => {
    // Graphic control: restore to background after each frame, transparent index 0.
    parts.push(Buffer.from([0x21, 0xf9, 4, 0x09, ...u16(Math.round(delayMs / 10)), 0, 0]));
    parts.push(Buffer.from([0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0, bitsPerPixel]));
    const data = lzw(bitsPerPixel, indexed[f]);
    for (let i = 0; i < data.length; i += 255) {
      const block = data.slice(i, i + 255);
      parts.push(Buffer.from([block.length, ...block]));
    }
    parts.push(Buffer.from([0]));
  });
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}
