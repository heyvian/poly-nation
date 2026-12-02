'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Reuse the same world-scale grain as the project's Render view.
const [source, output] = process.argv.slice(2);
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const { data, size, families } = vm.runInNewContext(
  fs.readFileSync(source, 'utf8') + '\n({data: getRenderSurfaceAtlas(), size: RENDER_SURFACE_SIZE, families: Object.values(RENDER_SURFACE)})',
  { TAU: 2 * Math.PI, clamp }
);
fs.mkdirSync(output, { recursive: true });
for (const family of [0, ...families]) {
  const pixels = Buffer.alloc(54 + size * size * 4);
  pixels.write('BM');
  pixels.writeUInt32LE(pixels.length, 2);
  pixels.writeUInt32LE(54, 10);
  pixels.writeUInt32LE(40, 14);
  pixels.writeInt32LE(size, 18);
  pixels.writeInt32LE(size, 22);
  pixels.writeUInt16LE(1, 26);
  pixels.writeUInt16LE(32, 28);
  pixels.writeUInt32LE(size * size * 4, 34);
  for (let i = 0; i < size * size; i++) {
    const pixel = (size - 1 - Math.floor(i / size)) * size + i % size;
    const at = (family * size * size + pixel) * 4;
    const tint = family === 0 ? 128 : clamp(Math.round(128 + 0.71 * (data[at] - 128) + 0.31 * (data[at + 1] - 128)), 0, 255);
    pixels.fill(tint, 54 + i * 4, 57 + i * 4);
    pixels[57 + i * 4] = 255;
  }
  fs.writeFileSync(path.join(output, `T_Surface_${family}.bmp`), pixels);
}
