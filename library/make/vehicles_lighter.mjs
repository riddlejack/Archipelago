// The last step in making vehicles: node library/make/vehicles_lighter.mjs [names]      needs what `npm install` in viewer/ brings
//
// vehicles.py cuts and rounds a car, and leaves flat doors and roofs in thousands of triangles. Here each level of a design loses those that say
// nothing: an edge goes when that moves the surface less than a pixel where the level is first drawn, bent light counted with it (meshoptimizer's
// simplifier, which three.js brings along). What stays is points the design already had, so nothing new is made up.
//
//   level     first drawn at     a pixel there     moved at most
//   near      arm's length       1 mm              0.7 mm
//   middle    11 m               6 mm              4 mm
//   far       65 m               37 mm             15 mm
//   speck     120 m              69 mm             30 mm
//
// Of a sedan's 45,000, 14,000, 1,800 and 700 triangles 28,000, 8,000, 1,000 and 450 are left. That is a third to a half less for the card to turn about in every frame,
// for the page to unpack and for a visitor to wait for. A file that has been through it says so (`was` in each block), and is left alone.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), DIR = process.env.VEHICLES ?? join(root, 'viewer/public/vehicles');
const { MeshoptSimplifier: S } = await import(join(root, 'viewer/node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js'));
await S.ready;

/** By level (far, middle, near, speck): how far the surface may move, metres, and how many metres a normal turned right round counts for. */
const MOVED = [0.015, 0.004, 0.0007, 0.030], TURNED = [0.2, 0.1, 0.05, 0.3];

/** One block as numbers: whole steps of 1/unit, the two numbers of a direction, material and light. */
function open(b, o, k) {
  const n = k.verts, P = new Int16Array(b, o + k.pos, n * 3), O = new Int16Array(b, o + k.nor, n * 2), mat = new Uint8Array(b, o + k.mat, n * 2), I = new (k.wide ? Int32Array : Int16Array)(b, o + k.idx, k.tris * 3);
  const at = new Int32Array(n * 3), oct = new Int32Array(n * 2), index = new Uint32Array(k.tris * 3);
  for (let c = 0; c < 3; c++) for (let i = 0, a = 0; i < n; i++) at[i * 3 + c] = a += P[c * n + i];
  for (let c = 0; c < 2; c++) for (let i = 0, a = 0; i < n; i++) oct[i * 2 + c] = a += O[c * n + i];
  for (let i = 0, a = 0; i < index.length; i++) index[i] = a += I[i];
  return { n, at, oct, mat, index };
}

function lighter({ n, at, oct, mat, index }, lod, unit) {
  const place = Float32Array.from(at, (v) => v / unit), look = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const u = oct[i * 2] / 2047, w = oct[i * 2 + 1] / 2047, q = 1 - Math.abs(u) - Math.abs(w), f = Math.max(-q, 0), a = u - (u >= 0 ? f : -f), c = w - (w >= 0 ? f : -f), l = Math.hypot(a, c, q) || 1;
    look.set([a / l, c / l, q / l, mat[n + i] / 255], i * 4);
  }
  const t = TURNED[lod];
  return S.simplifyWithAttributes(index, place, 3, look, 4, [t, t, t, t], null, 0, MOVED[lod], ['ErrorAbsolute'])[0];
}

const names = process.argv.slice(2), files = readdirSync(DIR).filter((f) => f.endsWith('.bin') && (!names.length || names.includes(f.slice(0, -4))));
let was = 0, is = 0;
for (const f of files) {
  const z = readFileSync(join(DIR, f)), raw = new Uint8Array(gunzipSync(z)).buffer, long = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, long)));
  if (head.blocks.every((k) => k.was)) continue;
  const body = [], count = [0, 0, 0, 0];
  let size = 0;
  const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), whole = Buffer.alloc(Math.ceil(b.length / 4) * 4); b.copy(whole); body.push(whole); size += whole.length; return size - whole.length; };
  head.blocks = head.blocks.map((k) => {
    const g = open(raw, 4 + long, k), index = lighter(g, k.lod, head.unit), to = new Int32Array(g.n).fill(-1), kept = [];
    for (let i = 0; i < index.length; i++) { const v = index[i]; if (to[v] < 0) { to[v] = kept.length; kept.push(v); } index[i] = to[v]; }
    const m = kept.length, wide = m >= 32000, P = new Int16Array(m * 3), O = new Int16Array(m * 2), M = new Uint8Array(m * 2), I = new (wide ? Int32Array : Int16Array)(index.length);
    for (let c = 0; c < 3; c++) for (let i = 0, a = 0; i < m; i++) { const v = g.at[kept[i] * 3 + c]; if (Math.abs(v - a) > 32767) throw new Error(`${f}: too long for sixteen bits`); P[c * m + i] = v - a; a = v; }
    for (let c = 0; c < 2; c++) for (let i = 0, a = 0; i < m; i++) { const v = g.oct[kept[i] * 2 + c]; O[c * m + i] = v - a; a = v; }
    for (let i = 0; i < m; i++) { M[i] = g.mat[kept[i]]; M[m + i] = g.mat[g.n + kept[i]]; }
    for (let i = 0, a = 0; i < index.length; i++) { I[i] = index[i] - a; a = index[i]; }
    count[k.lod] += (index.length / 3) * (k.half ? 2 : 1);
    return { lod: k.lod, half: k.half, verts: m, tris: index.length / 3, pos: put(P), nor: put(O), mat: put(M), idx: put(I), wide, was: k.tris };
  });
  let h = JSON.stringify(head);
  h += ' '.repeat((4 - (Buffer.byteLength(h) % 4)) % 4);
  const first = Buffer.alloc(4);
  first.writeUInt32LE(Buffer.byteLength(h));
  const out = gzipSync(Buffer.concat([first, Buffer.from(h), ...body]), { level: 9 });
  writeFileSync(join(DIR, f), out);
  was += z.length; is += out.length;
  console.log(`${f.slice(0, -4)}: ${count[2]} / ${count[1]} / ${count[0]} / ${count[3]} triangles, ${Math.round(out.length / 1024)} KB of ${Math.round(z.length / 1024)}`);
}
console.log(`${(is / 1e6).toFixed(1)} MB of ${(was / 1e6).toFixed(1)}`);
