// The rock kit's far level (round seven, r7-kit-walls): each scan's coarse level (kit.bin's level 1, written by
// bake_kit.mjs) simplified again with meshoptimizer to FAR_ERROR metres, for the rock beyond the kit's FAR distance
// (cliff/kit.ts: 950 m of wall at the coarse level was 3 million triangles). Only new triangles: they index the coarse
// level's own vertices (positions and atlas uvs as they are), so the file is an index and its 1 m columns per scan.
//
//   node pipeline/australia_rock/kit/bake_far.mjs
//
// Reads site/public/_islands/australia/kit/kit.json and the library (kit.bin and fine.bin, decoded by held.mjs); writes far.bin there (gzip, no name or time: byte for
// byte from the same kit.bin) and the far level's layout into far.json. Deterministic.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readHeld } from './held.mjs';
import { gunzipSync, gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SITE = join(ROOT, 'site');
const OUT = join(SITE, 'public/_islands/australia/kit');
const require = createRequire(join(SITE, 'package.json'));
const { MeshoptSimplifier } = require('meshoptimizer');

/** The error the far level may make (metres; meshoptimizer's absolute error), from the coarse level's 0.05. */
const FAR_ERROR = Number(process.env.FAR_ERROR ?? 0.2);

await MeshoptSimplifier.ready;
const kit = JSON.parse(readFileSync(join(OUT, 'kit.json'), 'utf8'));
// (r7 download) the library as held, decoded from kit.bin and fine.bin (held.mjs)
const { held: raw } = await readHeld(OUT, SITE);
const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength).slice();
const Q = kit.q;
const parts = [];
let at = 0;
const push = (a) => {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const pad = (4 - (at % 4)) % 4;
  if (pad) parts.push(new Uint8Array(pad)), (at += pad);
  const o = at;
  parts.push(b.slice());
  at += b.byteLength;
  return o;
};
const meta = { $comment: 'Written by pipeline/australia_rock/kit/bake_far.mjs (its head says what this is).', error: FAR_ERROR, scans: [] };
for (const sc of kit.scans) {
  const L = sc.levels[1];
  const pos = new Int16Array(bytes.buffer, L.pos, L.verts * 3);
  const index = new Uint32Array(bytes.buffer, L.index, L.tris * 3);
  const P = new Float32Array(L.verts * 3);
  for (let i = 0; i < P.length; i++) P[i] = pos[i] * Q;
  const [idx] = MeshoptSimplifier.simplify(index, P, 3, 0, FAR_ERROR, ['ErrorAbsolute']);
  const nt = idx.length / 3;
  const colOf = new Uint32Array(nt);
  const count = new Uint32Array(sc.ncol + 1);
  for (let t = 0; t < nt; t++) {
    const cx = (P[idx[t * 3] * 3] + P[idx[t * 3 + 1] * 3] + P[idx[t * 3 + 2] * 3]) / 3;
    colOf[t] = Math.min(sc.ncol - 1, Math.max(0, Math.floor(cx - sc.x0)));
    count[colOf[t] + 1]++;
  }
  for (let c = 0; c < sc.ncol; c++) count[c + 1] += count[c];
  const fill = count.slice();
  const sorted = L.verts > 65535 ? new Uint32Array(idx.length) : new Uint16Array(idx.length);
  for (let t = 0; t < nt; t++) {
    const o = fill[colOf[t]]++ * 3;
    sorted[o] = idx[t * 3];
    sorted[o + 1] = idx[t * 3 + 1];
    sorted[o + 2] = idx[t * 3 + 2];
  }
  meta.scans.push({ id: sc.id, tris: nt, wide: sorted.BYTES_PER_ELEMENT === 4, index: push(sorted), cols: push(count) });
  console.log(sc.id, `${L.tris} -> ${nt} tris (${(L.tris / nt).toFixed(1)}x)`);
}
const all = new Uint8Array(at);
let o = 0;
for (const p of parts) all.set(p, o), (o += p.byteLength);
const gz = gzipSync(all, { level: 9 });
writeFileSync(join(OUT, 'far.bin'), gz);
meta.bytes = at;
writeFileSync(join(OUT, 'far.json'), JSON.stringify(meta) + '\n');
console.log('far.bin', gz.length, 'bytes (raw', at, ')');
