// تولید آیکون‌های PNG برای PWA بدون وابستگی خارجی.
// اجرا: node scripts/generate-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '..', 'public', 'icons');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makePng(size) {
  const width = size;
  const height = size;
  const rowBytes = width * 4;
  const raw = Buffer.alloc((rowBytes + 1) * height);

  const s = size;
  const cx = s / 2;
  const cy = s / 2;
  const bg = [0x00, 0x22, 0x52];
  const cream = [0xf8, 0xba, 0x84];
  const gold = [0xbd, 0x86, 0x55];

  const dist = (x, y, ox, oy) => Math.hypot(x - ox, y - oy);

  for (let y = 0; y < height; y += 1) {
    raw[y * (rowBytes + 1)] = 0; // filter type: none
    for (let x = 0; x < width; x += 1) {
      let color = bg;

      // فنجان: حلقهٔ اصلی
      const d = dist(x, y, cx, cy);
      if (d <= 0.3 * s && d >= 0.225 * s) color = cream;

      // دستهٔ فنجان
      const hd = dist(x, y, cx + 0.3 * s, cy);
      if (hd <= 0.1 * s && hd >= 0.062 * s) color = gold;

      // بخار: سه نقطهٔ کوچک بالای فنجان
      if (dist(x, y, cx - 0.09 * s, cy - 0.36 * s) <= 0.022 * s) color = cream;
      if (dist(x, y, cx, cy - 0.42 * s) <= 0.022 * s) color = cream;
      if (dist(x, y, cx + 0.09 * s, cy - 0.36 * s) <= 0.022 * s) color = cream;

      const offset = y * (rowBytes + 1) + 1 + x * 4;
      raw[offset] = color[0];
      raw[offset + 1] = color[1];
      raw[offset + 2] = color[2];
      raw[offset + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(outDir, { recursive: true });

const icon192 = makePng(192);
const icon512 = makePng(512);

writeFileSync(path.join(outDir, 'icon-192.png'), icon192);
writeFileSync(path.join(outDir, 'icon-512.png'), icon512);
writeFileSync(path.join(outDir, 'maskable-512.png'), icon512);

console.log('icons generated in public/icons');
