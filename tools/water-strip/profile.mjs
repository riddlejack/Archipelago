import { readFileSync } from 'node:fs';
import * as W from '../../site/src/islands/water/reference.ts';
const base = decodeURIComponent(new URL('../../site/src/islands/australia/lookout/', import.meta.url).pathname);
const meta = JSON.parse(readFileSync(base + 'heights.json', 'utf8'));
const buf = readFileSync(base + 'heights.bin');
const nx = 1088, ny = 512, dx = 850 / nx;
const bed = W.resampleBed(new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2), meta, nx, ny);
const xs = (process.argv[2] || '300').split(',').map(Number);
for (const x of xs) {
  const i = Math.floor(x / dx + nx / 2);
  let line = [];
  for (let j = ny - 1; j >= 0; j -= 8) {
    const z = (j + 0.5) * dx - 200;
    line.push(`${z.toFixed(0)}:${(-0.14 - bed[j * nx + i]).toFixed(2)}`);
    if (bed[j*nx+i] > 1) break;
  }
  console.log('x', x, line.join(' '));
}
