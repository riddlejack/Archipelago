// The stones of the sward, cut and laid out in tiles, for plant-sward.ts. Nothing here draws, so that a worker can do it (aside-jobs.ts).
import { mulberry } from './random';
import { Vector3 } from './three-math';
import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry } from './three-sums';

/** tile metres, things a square metre, rows of a blade, [in, in, out, out] metres from the eye, how far a blade turns to face it */
export interface Ring { size: number; per: number; rows: number[]; band: [number, number, number, number]; face: number; stone?: boolean; thin?: boolean }
export const STONES: Ring[] = [
  { size: 2, per: 19, rows: [], band: [-2, -1, 5, 8], face: 0, stone: true },
  { size: 4, per: 4.5, rows: [], band: [5, 8, 17, 23], face: 0, stone: true },
  { size: 8, per: 2.5, rows: [], band: [17, 23, 40, 62], face: 0, stone: true },
];
/** The same three on a river's bar, where they lie packed: radii from and to, metres, and the smallest that has a shape of its own and not just a top. */
const LEVEL = 0.058; // metres over the ground at which the small ones among them come to lie
const HEAPS = [{ from: 0.012, to: 0.135, whole: 0.05 }, { from: 0.034, to: 0.135, whole: 9 }, { from: 0.078, to: 0.135, whole: 9 }];

/** A tile's corners, by name with how many numbers each has, and its faces. */
export interface Cut { a: Record<string, [Float32Array<ArrayBuffer>, number]>; idx: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer> }
const packed = (a: Cut['a'], idx: number[]): Cut => ({ a, idx: idx.some((k) => k >= 65535) ? Uint32Array.from(idx) : Uint16Array.from(idx) });

/** Evenly jittered points on a tile, their ranks shuffled so that dropping by rank thins it everywhere alike. */
export function scatter(n: number, r: () => number): Float32Array {
  const k = Math.ceil(Math.sqrt(n)), all: [number, number, number][] = [], out = new Float32Array(n * 3);
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) all.push([(i + r()) / k, (j + r()) / k, r()]);
  all.sort((a, b) => a[2] - b[2]);
  for (let i = 0; i < n; i++) out.set([all[i][0], all[i][1], (i + 0.5) / n], i * 3);
  return out;
}

/** A water-worn stone: a ball pushed about by a few broad waves. `block`, 0 to 1: how much of the broken block it once was is left. */
export function stone(detail: number, r: () => number, rough = 0.16, flat = 0.62, block = 0): { p: Float32Array; n: Float32Array; idx: number[] } {
  const ico = new IcosahedronGeometry(1, detail), src = ico.getAttribute('position'), key = new Map<string, number>(), v: Vector3[] = [], idx: number[] = [];
  for (let i = 0; i < src.count; i++) {
    const q = new Vector3().fromBufferAttribute(src, i).normalize(), k = `${q.x.toFixed(3)},${q.y.toFixed(3)},${q.z.toFixed(3)}`;
    if (!key.has(k)) { key.set(k, v.length); v.push(q); }
    idx.push(key.get(k)!);
  }
  const wave = Array.from({ length: 6 }, (_, i) => ({ d: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), f: 1.4 + i * 0.75, a: r() * 6.28, k: rough / (1 + i * 0.45) }));
  const sx = 0.8 + r() * 0.4, faces = block ? Array.from({ length: 7 }, () => ({ n: new Vector3(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).normalize(), d: 0.72 + r() * 0.2 })) : [];
  for (const q of v) {
    let cut = 1;
    for (const f of faces) { const c = q.dot(f.n); if (c > f.d) cut = Math.min(cut, f.d / c); }
    const k = wave.reduce((s, w) => s + Math.sin(q.dot(w.d) * w.f * 2 + w.a) * w.k, 1) * (1 + (cut - 1) * block);
    q.multiplyScalar(k).set(q.x * sx, q.y * flat, q.z / sx);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(v.flatMap((q) => [q.x, q.y, q.z]), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { p: g.getAttribute('position').array as Float32Array, n: g.getAttribute('normal').array as Float32Array, idx };
}

/** The same from afar: the top of a stone, as a low roof of five faces or, `round`, with a shoulder to it. A tip and a rim alone make a tent. */
function lump(r: () => number, round: boolean): { p: Float32Array; n: Float32Array; idx: number[] } {
  const K = 5, sx = 0.8 + r() * 0.4, at = Array.from({ length: K }, (_, i) => ({ a: (i / K) * 6.283 + r() * 0.5, q: 0.85 + r() * 0.25, y: -0.12 - r() * 0.1 })), idx: number[] = [];
  const p = [(r() - 0.5) * 0.2, round ? 0.6 : 0.42, (r() - 0.5) * 0.2], ring = (out: number, y: (i: number) => number, turn = 0) => at.forEach((v, i) => p.push(Math.cos(v.a + turn) * v.q * out * sx, y(i), (Math.sin(v.a + turn) * v.q * out) / sx));
  if (round) ring(0.72, () => 0.4 + r() * 0.06, 0.6);
  ring(1, (i) => at[i].y);
  for (let i = 0; i < K; i++) {
    const j = (i + 1) % K, a = 1 + i, b = 1 + j;
    idx.push(0, b, a);
    if (round) idx.push(a, b, b + K, a, b + K, a + K);
  }
  const n = p.map((v, i) => { const k = Math.floor(i / 3); return i % 3 === 1 ? (k ? (round && k <= K ? 0.8 : 0.45) : 1) : k ? v * (round && k <= K ? 0.8 : 0.9) : 0; });
  return { p: Float32Array.from(p), n: Float32Array.from(n), idx };
}

/**
 * A tile of river bar as floods leave it: a heap, with no floor to be seen. The largest lie first, near enough to touch, then every
 * gap is filled with the largest that still goes in, down to `from`. x, y (0 to 1 along the tile), radius in metres, largest first.
 * The fourth number is how high its middle lies: the small are held up by the large, and here and there one lies on top of the rest.
 * It goes on over the tile's edges.
 */
export function heaped(size: number, from: number, to: number, r: () => number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], cell = to * 2, n = Math.max(1, Math.floor(size / cell)), c = size / n, grid: number[][] = Array.from({ length: n * n }, () => []);
  const wrap = (v: number) => v - Math.round(v / size) * size, at = (v: number) => ((v % n) + n) % n;
  const STEPS = Math.max(2, Math.round(Math.log(to / from) / 0.14));
  for (let k = 0; k <= STEPS; k++) {
    // a curve without a break in it, and more tries the smaller they get: gaps are many and hard to hit
    const q = to * (from / to) ** (k / STEPS), tries = Math.round((size * size * 0.9) / (q * q));
    // a river's gravel has every size, and most of it is of the middling ones; the smallest take what is left
    const part = k === STEPS ? 1e9 : size * size * 0.115 * Math.exp(-((Math.log(q / 0.062) / 0.85) ** 2));
    for (let i = 0, lain = 0; i < tries && lain < part; i++) {
      const x = r() * size, y = r() * size, rad = q * (0.88 + r() * 0.24), a = Math.floor(x / c), b = Math.floor(y / c);
      let free = true;
      for (let v = -1; v <= 1 && free; v++) for (let u = -1; u <= 1 && free; u++) for (const o of grid[at(b + v) * n + at(a + u)]) {
        const p = out[o];
        // a small one tucks itself under the round of a large one
        if (Math.hypot(wrap(p[0] - x), wrap(p[1] - y)) < p[2] * 0.93 + rad * 0.72) { free = false; break; }
      }
      if (!free) continue;
      grid[at(b) * n + at(a)].push(out.length);
      out.push([x, y, rad, Math.max(rad * 0.22, LEVEL - rad * (0.35 + r() * 0.6))]);
      lain += Math.PI * rad * rad;
    }
  }
  // what the last flood rolled over the top of them and left there
  const loose: [number, number, number, number][] = [], many = from < 0.05 ? size * size * 0.30 : 0; // (from far off they are not to be told from the others)
  for (let i = 0, lain = 0; i < 4000 && lain < many; i++) {
    const rad = Math.max(from, 0.035 + 0.055 * r() ** 1.6), x = r() * size, y = r() * size;
    if (loose.some((p) => Math.hypot(wrap(p[0] - x), wrap(p[1] - y)) < (p[2] + rad) * 0.8)) continue;
    let under = LEVEL;
    for (const p of out) { const d = Math.hypot(wrap(p[0] - x), wrap(p[1] - y)); if (d < p[2]) under = Math.max(under, p[3] + p[2] * 0.55 * Math.sqrt(1 - (d / p[2]) ** 2)); }
    loose.push([x, y, rad, under + rad * 0.34]);
    lain += Math.PI * rad * rad;
  }
  return [...out, ...loose].map(([x, y, v, h]) => [x / size, y / size, v, h]);
}

/**
 * A cobble cut as coarsely as will do from some metres off: a tip, `rings` round it, `sides` to each, and a last one drawn in under its
 * belly, where it is dark. It is lit as the smooth egg it stands for, so that none of its edges show as ribs.
 */
function dome(r: () => number, sides: number, rings: number[]): { p: Float32Array; n: Float32Array; idx: number[] } {
  const sx = 0.8 + r() * 0.4, flat = 0.42 + r() * 0.40, turn = r() * 6, a2 = r() * 6, p = [0, flat, 0], n = [0, 1, 0], idx: number[] = [];
  rings.forEach((up, k) => { for (let i = 0; i < sides; i++) {
    const a = turn + ((i + (k % 2) / 2) / sides) * 6.2832, c = Math.cos(up), g = 1 + 0.07 * Math.sin(2 * a + a2), x = Math.cos(a) * c * sx * g, z = (Math.sin(a) * c * g) / sx, y = Math.sin(up) * flat, L = Math.hypot(x / (sx * sx), y / (flat * flat), z * sx * sx);
    p.push(x, y, z); n.push(x / (sx * sx) / L, y / (flat * flat) / L, (z * sx * sx) / L);
  } });
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    idx.push(0, 1 + j, 1 + i);
    for (let k = 0; k + 1 < rings.length; k++) { const a = 1 + k * sides, b = a + sides, s = k % 2; if (s) idx.push(a + i, a + j, b + j, a + i, b + j, b + i); else idx.push(a + i, a + j, b + i, a + j, b + j, b + i); }
  }
  return { p: Float32Array.from(p), n: Float32Array.from(n), idx };
}

/**
 * A small stone, or one far off, for four triangles: its outline alone, which the vertex shader turns to the eye and lights as the egg it stands for.
 * A cap of as few faces has a point to it, and a beach of those is a beach of tents. No normal of its own is how it is known.
 */
function outline(r: () => number): { p: Float32Array; n: Float32Array; idx: number[] } {
  const turn = r() * 6, p = Array.from({ length: 6 }, (_, i) => { const a = turn + ((i + (r() - 0.5) * 0.35) / 6) * 6.2832, k = 1 + (r() - 0.5) * 0.16; return [Math.cos(a) * k, Math.sin(a) * k, 0]; }).flat();
  return { p: Float32Array.from(p), n: new Float32Array(18), idx: [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5] };
}

/** Without the faces that lie in the ground whichever way it leans. */
function capped(s: { p: Float32Array; n: Float32Array; idx: number[] }): typeof s {
  const low = Math.min(...s.p.filter((_, i) => i % 3 === 1)) * 0.75, idx: number[] = [];
  for (let i = 0; i < s.idx.length; i += 3) if (Math.max(...[0, 1, 2].map((k) => s.p[s.idx[i + k] * 3 + 1])) > low) idx.push(s.idx[i], s.idx[i + 1], s.idx[i + 2]);
  return { ...s, idx };
}

/** One of those tiles to draw: what is large enough has a body, the rest a top. `rnd.w` is which way it lies and `rad` how large it is. */
export function heap(i: number): Cut {
  const ring = STONES[i], { from, to, whole } = HEAPS[i];
  const r = mulberry(ring.size * 5 + 11), all = heaped(ring.size, from, to, r);
  const cobble = (cut: number) => Array.from({ length: 12 }, (_, i) => capped(stone(cut, r, 0.045 + 0.02 * (i % 4), 0.34 + 0.46 * r(), i % 3 ? 0 : 0.6 + r() * 0.4))), great = ring.size < 4 ? cobble(2) : [], large = cobble(1), far = ring.band[0] > 10, small = Array.from({ length: 6 }, () => (far ? outline(r) : ring.size < 4 ? dome(r, 7, [0.72, 0.05, -0.6]) : dome(r, 6, [0.5, -0.4]))), tiny = Array.from({ length: 6 }, () => outline(r));
  const p: number[] = [], b: number[] = [], nn: number[] = [], q: number[] = [], w: number[] = [], idx: number[] = [];
  all.forEach(([x, y, rad, up], i) => {
    const k = rad > whole ? (rad > 0.1 && great.length ? great : large)[i % 12] : (rad > (far ? 0.09 : ring.size < 4 ? 0.03 : 0.058) ? small : tiny)[i % 6], o = p.length / 3, h = [r(), r(), r(), r()], rank = r();
    for (let v = 0; v < k.p.length / 3; v++) { p.push(x, y, rank); q.push(...h); w.push(rad, up); b.push(k.p[v * 3], k.p[v * 3 + 1], k.p[v * 3 + 2]); nn.push(k.n[v * 3], k.n[v * 3 + 1], k.n[v * 3 + 2]); }
    for (const j of k.idx) idx.push(o + j);
  });
  return packed({ position: [Float32Array.from(p), 3], blade: [Float32Array.from(b), 3], normal: [Float32Array.from(nn), 3], rnd: [Float32Array.from(q), 4], rad: [Float32Array.from(w), 2] }, idx);
}

/** The same scattered over ground that no river laid. */
export function pebbles(i: number): Cut {
  const ring = STONES[i];
  const n = Math.round(ring.per * ring.size ** 2), r = mulberry(ring.size * 3 + 5), at = scatter(n, r), far = ring.band[0] > 0;
  const kinds = Array.from({ length: far ? 5 : 8 }, () => (far ? lump(r, true) : stone(1, r, 0.05, 0.5 + 0.3 * r(), 0.95))), vs = kinds[0].p.length / 3;
  const p = new Float32Array(n * vs * 3), b = new Float32Array(n * vs * 3), nn = new Float32Array(n * vs * 3), q = new Float32Array(n * vs * 4), idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = [r(), r(), r(), r()], k = kinds[i % kinds.length], o = i * vs;
    b.set(k.p, o * 3);
    nn.set(k.n, o * 3);
    for (let v = 0; v < vs; v++) { p.set(at.subarray(i * 3, i * 3 + 3), (o + v) * 3); q.set(h, (o + v) * 4); }
    for (const j of k.idx) idx.push(o + j);
  }
  return packed({ position: [p, 3], blade: [b, 3], normal: [nn, 3], rnd: [q, 4] }, idx);
}
