// The bench: SITE.json ... raised by the generator and written as meshes that draw.py makes pictures of.  node bench.mjs OUTDIR [fine] SITE.json ...
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { raise, brief } from '../../src/draft/great/index';
import type { Site } from '../../src/draft/great/site';
const [out, ...rest] = process.argv.slice(2), fine = /^[012]$/.test(rest[0]) ? (Number(rest.shift()) as 0 | 1 | 2) : 2;
for (const f of rest) {
  const s = JSON.parse(readFileSync(f, 'utf8')) as Site, t0 = performance.now();
  try {
    const m = raise(s, fine), ms = Math.round(performance.now() - t0); if (!m) { console.log(basename(f), s.name, 'NOTHING'); continue; }
    const arrays = [['position', m.position, '<f4'], ['normal', m.normal, 'i1'], ['colour', m.colour, 'u1'], ['stuff', m.stuff, 'u1'], ['size', m.size, 'u1'], ['index', m.index, '<u4']] as const, sun = m.front !== undefined ? m.front + (Math.abs(m.front) > 0 ? 0 : 0) : 0;
    const a = ((sun - 140) * Math.PI) / 180; // the sun over one's left shoulder as one faces the front
    const head = JSON.stringify({ arrays: arrays.map(([n, v, t]) => [n, t, v.length]), front: m.front, door: m.door, sun: [Math.sin(a) * 0.76, 0.62, -Math.cos(a) * 0.76], round: s.round, name: s.name, check: process.env.CHECK ? 1 : 0, px: process.env.PX });
    const pad = head + ' '.repeat((4 - ((head.length + 4) % 4)) % 4), bufs: Uint8Array[] = [Buffer.from(new Uint32Array([Buffer.byteLength(pad)]).buffer), Buffer.from(pad)]; let n = 4 + Buffer.byteLength(pad);
    for (const [, v] of arrays) { const p = (4 - (n % 4)) % 4; bufs.push(new Uint8Array(p), new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); n += p + v.byteLength; }
    writeFileSync(`${out}/${basename(f, '.json')}.bin`, Buffer.concat(bufs)); console.log(basename(f, '.json'), '|', s.name, '|', JSON.stringify(brief(s)).slice(0, 260), '|', m.index.length / 3, 'triangles', ms, 'ms');
  } catch (e) { console.log(basename(f), s.name, 'FELL', (e as Error).stack?.split('\n').slice(0, 4).join(' ')); }
}
