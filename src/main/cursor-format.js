'use strict';
// Windows .cur writer: packs one or more RGBA images into a single cursor file.

function buildCur(images) {
  if (!Array.isArray(images) || !images.length) throw new Error('buildCur: no images');
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const img of images) {
    const w = img.width | 0, h = img.height | 0;
    if (w < 1 || h < 1 || w > 256 || h > 256) throw new Error('buildCur: bad size');
    const rgba = img.rgba;
    if (!rgba || rgba.length !== w * h * 4) throw new Error('buildCur: rgba length mismatch');
    const xorSize = w * h * 4;
    const andStride = (((w + 31) >> 5) << 2);
    const andSize = andStride * h;
    const dib = Buffer.alloc(40 + xorSize + andSize);
    // BITMAPINFOHEADER
    dib.writeUInt32LE(40, 0);
    dib.writeInt32LE(w, 4);
    dib.writeInt32LE(h * 2, 8);
    dib.writeUInt16LE(1, 12);
    dib.writeUInt16LE(32, 14);
    dib.writeUInt32LE(0, 16); // BI_RGB
    dib.writeUInt32LE(xorSize + andSize, 20);
    dib.writeInt32LE(0, 24);
    dib.writeInt32LE(0, 28);
    dib.writeUInt32LE(0, 32);
    dib.writeUInt32LE(0, 36);
    // XOR bitmap, bottom-up BGRA
    let p = 40;
    for (let y = h - 1; y >= 0; y--) {
      for (let x = 0; x < w; x++) {
        const s = (y * w + x) * 4;
        dib[p++] = rgba[s + 2];
        dib[p++] = rgba[s + 1];
        dib[p++] = rgba[s];
        dib[p++] = rgba[s + 3];
      }
    }
    // AND mask, bottom-up, 1 bit per pixel (1 = transparent)
    const andStart = 40 + xorSize;
    for (let y = h - 1; y >= 0; y--) {
      const row = andStart + (h - 1 - y) * andStride;
      for (let x = 0; x < w; x++) {
        const a = rgba[(y * w + x) * 4 + 3];
        if (a < 8) dib[row + (x >> 3)] |= (0x80 >> (x & 7));
      }
    }
    let hotX = Math.max(0, Math.min(w - 1, Math.round(img.hotspotX || 0)));
    let hotY = Math.max(0, Math.min(h - 1, Math.round(img.hotspotY || 0)));
    entries.push({ w, h, hotX, hotY, data: dib, offset });
    offset += dib.length;
  }
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(2, 2); // type 2 = cursor
  head.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(16 * entries.length);
  entries.forEach((e, i) => {
    const b = i * 16;
    dir[b] = e.w === 256 ? 0 : e.w;
    dir[b + 1] = e.h === 256 ? 0 : e.h;
    dir[b + 2] = 0;
    dir[b + 3] = 0;
    dir.writeUInt16LE(e.hotX, b + 4);
    dir.writeUInt16LE(e.hotY, b + 6);
    dir.writeUInt32LE(e.data.length, b + 8);
    dir.writeUInt32LE(e.offset, b + 12);
  });
  return Buffer.concat([head, dir, ...entries.map((e) => e.data)]);
}

module.exports = { buildCur };
