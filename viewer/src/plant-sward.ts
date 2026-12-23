// The ground's cover: grass about the eye in three rings, and stones where nothing roots. A tile of blades is drawn many
// times over; the vertex shader plants each blade, asks the ground what grows there and drops the ones that don't.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, cos, dot, float, floor, fract, int, ivec2, length, max, mix, normalize, oneMinus, positionWorld, property, renderGroup, select, sign, sin,
  smoothstep, step, texture, textureLoad, time, cross, dFdx, dFdy, transformNormalToView, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import type { PlantsDoc } from './load';
import { mulberry, noiseTexture } from './noise';
import { BED, FOREST, GRAVEL, MOWN, PlantGround, ROCK, SAND, SCRUB, SOIL } from './plant-ground';
import { gathered } from './rocks';
import type { Sky } from './sky';
import { FALLEN, fallenMap, leafMaterial, leaves, type FallenDoc } from './plant-leaves';
import { TUFTS, tuftMaterial, tuftRow, tuftShape, type TuftSheet } from './plant-tuft';
import type { Layers } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** tile metres, things a square metre, rows of a blade, [in, in, out, out] metres from the eye, how far a blade turns to face it */
export interface Ring { size: number; per: number; rows: number[]; band: [number, number, number, number]; face: number; stone?: boolean; thin?: boolean }
const STONES: Ring[] = [
  { size: 2, per: 19, rows: [], band: [-2, -1, 5, 8], face: 0, stone: true },
  { size: 4, per: 4.5, rows: [], band: [5, 8, 17, 23], face: 0, stone: true },
  { size: 8, per: 2.5, rows: [], band: [17, 23, 40, 62], face: 0, stone: true },
];
/** The same three on a river's bar, where they lie packed: radii from and to, metres, and the smallest that has a shape of its own and not just a top. */
const LEVEL = 0.058; // metres over the ground at which the small ones among them come to lie
const HEAPS = [{ from: 0.012, to: 0.135, whole: 0.05 }, { from: 0.034, to: 0.135, whole: 9 }, { from: 0.078, to: 0.135, whole: 9 }];
export const ROWS = 17;

export interface Shared { eye: N; px: N; gust: (xz: N) => N; ground: PlantGround; sky: Sky; table: THREE.DataTexture; /** the usual colour of the country's rock, where that is known */ rock: readonly number[] | null }

/** The builder's swards as a texture: height, fullness, width, tussocks; bend, seed, dry, rows; its own green, stones, how grey that green is; its tuft (plant-tuft.ts). */
export function swardTable(d: PlantsDoc): THREE.DataTexture {
  const t = new Float32Array(ROWS * 4 * 4), own: Record<number, number> = { [SOIL]: 0.5, [FOREST]: 0.6, [SAND]: 0.6, [ROCK]: 0.5, [GRAVEL]: 0.6, [SCRUB]: 0.25, [MOWN]: 0.12, 13: 0.55 };
  const stones: Record<number, number> = { [GRAVEL]: 1, [BED]: 1, [ROCK]: 0.35, [SOIL]: 0.20, [SCRUB]: 0.10, [SAND]: 0.02, [FOREST]: 0.02 };
  d.sward.forEach((s, i) => {
    t.set([s[0], s[1], s[2] / 1000, s[3]], i * 4);
    t.set([s[4], s[5], s[6], s[7]], (ROWS + i) * 4);
    t.set([s[9] ?? own[i] ?? 0.12, stones[i] ?? 0, s[8] ?? 0, 0], (ROWS * 2 + i) * 4);
    t.set(tuftRow(d, i), (ROWS * 3 + i) * 4);
  });
  const x = new THREE.DataTexture(t, ROWS, 4, THREE.RGBAFormat, THREE.FloatType);
  x.needsUpdate = true;
  return x;
}

/** The sward's first two rows as the river has changed them: on a bar next to nothing where floods wash it, seedlings above and turf at the top of it; elsewhere a meadow kept full and tall. */
export function watered(row: N, A: N, B: N, C: N, feed: N): void {
  const bar = step(row.toFloat().sub(GRAVEL).abs(), 0.5).toVar(), up = smoothstep(0.70, 1.04, feed).toVar(), rich = mix(smoothstep(0.1, 0.7, feed), up, bar).toVar();
  A.assign(vec4(A.x.mul(mix(float(1), mix(float(1.15), float(1.7), bar), rich)), max(A.y, mix(rich.mul(0.98), up.mul(up).mul(1.05), bar)), mix(A.z, float(0.0050), rich), mix(A.w, float(0.42), rich)));
  B.z.assign(B.z.mul(oneMinus(rich.mul(0.7))));
  C.x.assign(mix(C.x, float(0.35), rich));
}

/** What a lawn is made of, metre by metre: darker clover, yellower meadow-grass, worn and well-fed patches. */
export function patches(n1: N, n2: N): N {
  const clover = smoothstep(0.50, 0.68, mix(n1.b, n2.b, 0.45)), pale = smoothstep(0.40, 0.72, mix(n1.r, n2.g, 0.5));
  return mix(mix(vec3(0.97, 1, 1), vec3(1.10, 1.06, 0.95), pale), vec3(0.78, 0.87, 0.80), clover).mul(mix(float(0.86), float(1.14), n2.r));
}

/** Light on something thin (`sun`: the share of the sun that shows): it takes the sun on whichever side it falls (as far as `turn` lets it), and glows when that is the far side. */
export function thin(sky: Sky, eye: N, normal: N, up: N, col: N, leaf: N, soft: N, turn: N = leaf, felt = 0.25): { col: N; normal: N; sun: N } {
  const n = normalize(normal), v = normalize(eye.sub(positionWorld)), l = sky.sunDir;
  // green lets light through; felted grey leaves and wood let little
  const clear = smoothstep(felt, 0.75, col.g.sub(col.b).div(max(col.g, 1e-3)));
  const nl = dot(n, l), through = smoothstep(0.12, -0.2, nl.mul(sign(dot(n, v)))).mul(leaf).mul(clear);
  // straight through toward the eye it is brightest
  const ahead = clamp(dot(v, l).negate(), 0, 1).pow(4);
  const lit = normalize(mix(n.mul(select(nl.lessThan(0), float(-1), float(1))), up, soft));
  // what lets no light through shows its shaded side to an eye that faces the sun
  const shut = felt > 0.3 ? oneMinus(clamp(dot(v, l).negate(), 0, 1).mul(oneMinus(clear)).mul(leaf.min(1)).mul(0.62)) : float(1);
  return { sun: shut, col: col.mul(mix(vec3(1), vec3(1.15, 1.32, 0.50).mul(ahead.mul(felt > 0.3 ? 0.4 : 1.1).add(0.85)), through)), normal: normalize(mix(n, lit, turn.mul(mix(turn, float(1), clear)))) };
}

export const hash2 = (c: N): N => {
  const p = c.sub(floor(c.div(1024)).mul(1024)), q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  const s = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(s.xxy.add(s.yzz).mul(s.zyx));
};

class Tiles {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly at: THREE.InstancedBufferAttribute;
  /** tiles about the eye, nearest first */
  private readonly order: Int16Array;
  count = 0;

  constructor(readonly ring: Ring, readonly any: Uint8Array, readonly side: number, mat: THREE.Material, shape: THREE.BufferGeometry, readonly want = 0) {
    for (const k of Object.keys(shape.attributes)) this.geo.setAttribute(k, shape.getAttribute(k));
    // the blades come in the order they are dropped in, so the first half is a thinner sward
    this.geo.index = want === 1 && !ring.stone ? new THREE.BufferAttribute(shape.index!.array.slice(0, Math.floor(shape.index!.count / 6) * 3), 1) : shape.index;
    const R = Math.ceil(ring.band[3] / ring.size) + 1, o: [number, number, number][] = [];
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const d = Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * ring.size;
      if (d < ring.band[3]) o.push([i, j, Math.hypot(i, j)]);
    }
    o.sort((a, b) => a[2] - b[2]);
    this.order = Int16Array.from(o.flatMap((v) => [v[0], v[1]]));
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(o.length * 4), 4);
    this.at.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('tile', this.at);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  get triangles(): number { return (this.count * this.geo.index!.count) / 3; }

  select(e: THREE.Vector3, view: THREE.Frustum, ball: THREE.Sphere, g: PlantGround): void {
    const s = this.ring.size, out = this.at.array as Float32Array, ci = Math.floor((e.x - g.x0) / s), cj = Math.floor((e.z - g.z0) / s);
    const near = this.ring.band[0], far = this.ring.band[3];
    let n = 0;
    for (let q = 0; q < this.order.length; q += 2) {
      const i = ci + this.order[q], j = cj + this.order[q + 1];
      if (i < 0 || j < 0 || i >= this.side || j >= this.side || !this.any[j * this.side + i] || (this.want && this.any[j * this.side + i] !== this.want)) continue;
      const x = g.x0 + i * s, z = g.z0 + j * s, cx = x + s / 2, cz = z + s / 2, y = g.height(cx, cz);
      const d = Math.hypot(cx - e.x, y - e.y, cz - e.z), r = s * 0.95 + 0.4;
      if (d - r > far || d + r < near) continue;
      ball.center.set(cx, y + 0.2, cz);
      ball.radius = r;
      if (!view.intersectsSphere(ball)) continue;
      const h = Math.imul(i * 73856093 ^ j * 19349663, 0x9e3779b1) >>> 8;
      out[n * 4] = x; out[n * 4 + 1] = z; out[n * 4 + 2] = h & 3; out[n * 4 + 3] = ((h >> 2) & 4095) / 4096;
      n++;
    }
    this.count = this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) this.at.needsUpdate = true;
  }
}

/** Evenly jittered points on a tile, their ranks shuffled so that dropping by rank thins it everywhere alike. */
export function scatter(n: number, r: () => number): Float32Array {
  const k = Math.ceil(Math.sqrt(n)), all: [number, number, number][] = [], out = new Float32Array(n * 3);
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) all.push([(i + r()) / k, (j + r()) / k, r()]);
  all.sort((a, b) => a[2] - b[2]);
  for (let i = 0; i < n; i++) out.set([all[i][0], all[i][1], (i + 0.5) / n], i * 3);
  return out;
}

export const pack = (a: Record<string, [Float32Array, number]>, idx: number[]): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(a)) g.setAttribute(k, new THREE.BufferAttribute(a[k][0], a[k][1]));
  g.setIndex(idx);
  return g;
};

/** A water-worn stone: a ball pushed about by a few broad waves. `block`, 0 to 1: how much of the broken block it once was is left. */
export function stone(detail: number, r: () => number, rough = 0.16, flat = 0.62, block = 0): { p: Float32Array; n: Float32Array; idx: number[] } {
  const ico = new THREE.IcosahedronGeometry(1, detail), src = ico.getAttribute('position'), key = new Map<string, number>(), v: THREE.Vector3[] = [], idx: number[] = [];
  for (let i = 0; i < src.count; i++) {
    const q = new THREE.Vector3().fromBufferAttribute(src, i).normalize(), k = `${q.x.toFixed(3)},${q.y.toFixed(3)},${q.z.toFixed(3)}`;
    if (!key.has(k)) { key.set(k, v.length); v.push(q); }
    idx.push(key.get(k)!);
  }
  const wave = Array.from({ length: 6 }, (_, i) => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), f: 1.4 + i * 0.75, a: r() * 6.28, k: rough / (1 + i * 0.45) }));
  const sx = 0.8 + r() * 0.4, faces = block ? Array.from({ length: 7 }, () => ({ n: new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).normalize(), d: 0.72 + r() * 0.2 })) : [];
  for (const q of v) {
    let cut = 1;
    for (const f of faces) { const c = q.dot(f.n); if (c > f.d) cut = Math.min(cut, f.d / c); }
    const k = wave.reduce((s, w) => s + Math.sin(q.dot(w.d) * w.f * 2 + w.a) * w.k, 1) * (1 + (cut - 1) * block);
    q.multiplyScalar(k).set(q.x * sx, q.y * flat, q.z / sx);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((q) => [q.x, q.y, q.z]), 3));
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
function heap(ring: Ring, { from, to, whole }: (typeof HEAPS)[number]): THREE.BufferGeometry {
  const r = mulberry(ring.size * 5 + 11), all = heaped(ring.size, from, to, r);
  const cobble = (cut: number) => Array.from({ length: 12 }, (_, i) => capped(stone(cut, r, 0.045 + 0.02 * (i % 4), 0.34 + 0.46 * r(), i % 3 ? 0 : 0.6 + r() * 0.4))), great = ring.size < 4 ? cobble(2) : [], large = cobble(1), far = ring.band[0] > 10, small = Array.from({ length: 6 }, () => (far ? outline(r) : ring.size < 4 ? dome(r, 7, [0.72, 0.05, -0.6]) : dome(r, 6, [0.5, -0.4]))), tiny = Array.from({ length: 6 }, () => outline(r));
  const p: number[] = [], b: number[] = [], nn: number[] = [], q: number[] = [], w: number[] = [], idx: number[] = [];
  all.forEach(([x, y, rad, up], i) => {
    const k = rad > whole ? (rad > 0.1 && great.length ? great : large)[i % 12] : (rad > (far ? 0.09 : ring.size < 4 ? 0.03 : 0.058) ? small : tiny)[i % 6], o = p.length / 3, h = [r(), r(), r(), r()], rank = r();
    for (let v = 0; v < k.p.length / 3; v++) { p.push(x, y, rank); q.push(...h); w.push(rad, up); b.push(k.p[v * 3], k.p[v * 3 + 1], k.p[v * 3 + 2]); nn.push(k.n[v * 3], k.n[v * 3 + 1], k.n[v * 3 + 2]); }
    for (const j of k.idx) idx.push(o + j);
  });
  return pack({ position: [Float32Array.from(p), 3], blade: [Float32Array.from(b), 3], normal: [Float32Array.from(nn), 3], rnd: [Float32Array.from(q), 4], rad: [Float32Array.from(w), 2] }, idx);
}

function pebbles(ring: Ring): THREE.BufferGeometry {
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
  return pack({ position: [p, 3], blade: [b, 3], normal: [nn, 3], rnd: [q, 4] }, idx);
}

/** Where a tile's thing stands, its own four numbers, and its rank. */
export function placed(ring: Ring): { xz: N; r: N; rank: N } {
  const tile = attribute('tile', 'vec4') as N, a = tile.z.mul(Math.PI / 2), c = cos(a), s = sin(a), p = (attribute('position', 'vec3') as N).toVar(), q = p.xy.sub(0.5);
  return {
    xz: tile.xy.add(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).add(0.5).mul(ring.size)).toVar(),
    r: fract((attribute('rnd', 'vec4') as N).add(tile.w.mul(vec4(1, 7.31, 13.7, 29.3)))).toVar(),
    rank: p.z,
  };
}

export const share = (ring: Ring, d: N): N => smoothstep(ring.band[0], ring.band[1], d).mul(oneMinus(smoothstep(ring.band[2], ring.band[3], d)));

/** The skin of a river's cobbles. The grain is the stone's own, `at` a place inside it and what kind it is of: most are speckled or plain, a few have veins or beds, each at its own slant. */
function cobbleSkin(m: THREE.MeshStandardNodeMaterial, col: N, nor: N, wet: N, at: N, lone?: { /** the ground's colour about it */ earth: N; /** metres over the ground */ up: N; /** 0 a river's stone, 1 one that broke off and never rolled */ broken: N }): void {
  const own = property('vec3', 'cobbleN');
  m.colorNode = Fn(() => {
    const q = at.xyz.toVar(), kind = at.w.toVar(), n = normalize(nor).toVar();
    if (lone) { // a broken stone has faces, not a round
      const p = positionWorld, g = cross(dFdx(p), dFdy(p)).toVar(), f = g.div(length(g).max(1e-12)).toVar();
      n.assign(normalize(mix(n, f.mul(select(dot(f, n).lessThan(0), float(-1), float(1))), lone.broken.mul(0.85))));
    }
    const a = abs(n).toVar(), k = a.mul(a).mul(a).toVar(), T = texture(noiseTexture());
    k.divAssign(k.x.add(k.y).add(k.z));
    // seen from three sides, so that nothing is drawn out down a steep one
    const grain = (f: number) => T.sample(q.zy.mul(f)).mul(k.x).add(T.sample(q.xz.mul(f)).mul(k.y)).add(T.sample(q.xy.mul(f)).mul(k.z)).toVar();
    const fine = grain(7.3), mid = grain(1.9), mica = grain(26), granite = step(kind, 0.42), plain = step(0.42, kind).mul(step(kind, 0.86)), bedded = step(0.86, kind);
    const c = col.mul(fine.r.sub(0.5).mul(mix(float(0.30), float(0.95), granite)).add(mid.g.sub(0.5).mul(0.55)).add(1)).toVar();
    // granite: pale and black crystals, a few millimetres each; the rest are rubbed and pitted finer still
    c.mulAssign(mix(mica.r.add(mica.b).sub(1).mul(0.35).add(1), smoothstep(0.60, 0.68, mica.g).mul(0.45).sub(smoothstep(0.42, 0.34, mica.g).mul(0.6)).add(1), granite));
    const way = normalize(vec3(kind.mul(91).sin(), kind.mul(57).cos(), kind.mul(33).sin())), beds = q.dot(way).mul(mix(float(70), float(190), kind.mul(47).fract())).add(mid.r.mul(5)).sin();
    c.mulAssign(beds.mul(bedded).mul(0.16).add(1));
    // a vein of quartz in one of a dozen
    c.assign(mix(c, vec3(0.55, 0.53, 0.49), smoothstep(0.035, 0.012, abs(mid.b.sub(0.5))).mul(plain).mul(step(kind.mul(13).fract(), 0.2)).mul(0.6)));
    // it lies in the ground, not on it: earth to an uneven line about its foot, and some of it dusted over the rest
    if (lone) c.assign(mix(c, lone.earth.mul(0.85), smoothstep(0.024, 0.0, lone.up.add(mid.r.sub(0.5).mul(0.05)).add(fine.g.sub(0.5).mul(0.012))).mul(0.85).max(smoothstep(0.45, 0.62, mid.b).mul(0.35))));
    own.assign(normalize(n.add(vec3(fine.g, fine.b, fine.r).sub(0.5).mul(0.28).add(vec3(mica.g, mica.r, mica.b).sub(0.5).mul(0.45)))));
    return vec4(c.mul(mix(vec3(1), vec3(0.44, 0.40, 0.35), wet)), 1);
  })();
  m.normalNode = transformNormalToView(own);
  m.roughnessNode = mix(float(0.92), float(0.34), wet);
  m.metalnessNode = float(0);
}

function pebbleMaterial(ring: Ring, S: Shared, terraced: boolean, packed = false): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), { ground } = S, big = ring.band[0] > 0;
  const vCol = varyingProperty('vec3', 'vStoneCol') as N, vNor = varyingProperty('vec3', 'vStoneNor') as N, vWet = varyingProperty('vec4', 'vStoneWet') as N, vEarth = varyingProperty('vec3', 'vStoneEarth') as N, vAt = varyingProperty('vec4', 'vStoneAt') as N;
  const of = (any: number[]) => vec3(...(any.map((v, i) => (S.rock ? gathered(v, S.rock[i]) : v)) as [number, number, number]));
  m.positionNode = Fn(() => {
    const { xz, r, rank } = placed(ring), row = int(ground.classNode(xz.add(r.xy.sub(0.5)))).toVar();
    const site = ground.siteNode(xz), g = ground.groundNode(xz), dist = length(S.eye.sub(vec3(xz.x, g.y, xz.y)));
    const n1 = texture(noiseTexture(), xz.div(11)).level(0).toVar();
    // on a river's bed they show along its margin; in deep water they are the bed's own business
    const shore = smoothstep(26, 1, site.water).toVar(), n2 = texture(noiseTexture(), xz.div(3.7).add(0.3)).level(0).toVar();
    // thick where the water sorts them, in drifts and streaks further up
    const dens = textureLoad(S.table, ivec2(row, int(2)), int(0)).y.mul(mix(smoothstep(0.42, 0.72, n1.g).mul(smoothstep(0.3, 0.6, n2.r)).mul(0.75).add(0.06), smoothstep(0.15, 0.5, n2.r).mul(0.7).add(0.4), shore)).mul(smoothstep(-9, -5, site.water)).mul(site.free).mul(smoothstep(0.5, 0.75, g.up.y)).toVar();
    const bar = packed ? smoothstep(0.5, 0.95, textureLoad(S.table, ivec2(row, int(2)), int(0)).y).toVar() : float(0);
    // a bar is stones and nothing else, but for where the last of a flood has dropped its sand in the lee
    if (packed) dens.assign(mix(dens, mix(float(1.08), float(0.12), smoothstep(0.60, 0.74, n1.g.mul(0.75).add(n2.g.mul(0.25))).mul(oneMinus(shore.mul(0.6)))).mul(smoothstep(-9, -5, site.water)).mul(site.free).mul(smoothstep(0.5, 0.75, g.up.y)), bar));
    const small = packed ? (attribute('rad', 'vec2') as N).x : big ? mix(float(0.045), float(0.17), r.z.pow(4)) : mix(float(0.016), float(0.115), r.z.pow(3.2));
    const shown = clamp(dens.mul(share(ring, dist)).sub(rank).div(0.06), 0, 1), size = small.mul(shown).toVar();
    const a = r.w.mul(6.2832), c = cos(a), s = sin(a), v = (attribute('blade', 'vec3') as N).toVar(), n = (attribute('normal', 'vec3') as N).toVar();
    // by a river every stone has been rolled round, and so have most on the terraces it has left; anywhere else they lie as they broke
    const worn = step(fract(r.y.mul(9.1)), mix(float(terraced ? 0.65 : 0), float(1), smoothstep(30, 14, site.water))).toVar();
    if (!packed && !big) { const ball = normalize(v).toVar(); v.assign(mix(v, ball.mul(vec3(1, 0.6, 1)), worn.mul(0.8))); n.assign(normalize(mix(n, normalize(ball.mul(vec3(1, 1.7, 1))), worn))); }
    const card = packed ? step(dot(n, n), 0.5).toVar() : float(0), facing = packed ? normalize(S.eye.sub(vec3(xz.x, g.y, xz.y))).toVar() : vec3(0, 1, 0), side = normalize(vec3(facing.z, 0, facing.x.negate())).toVar(), flat = r.w.mul(0.36).add(0.44);
    if (packed) { // seen from above it is broad, from the side it is low
      const tall = facing.y.mul(facing.y).add(flat.mul(flat).mul(oneMinus(facing.y.mul(facing.y)))).sqrt(), top = cross(facing, side).toVar(), wide = r.x.mul(0.3).add(0.85), rim = side.mul(v.x).add(top.mul(v.y)).toVar();
      n.assign(mix(n, normalize(rim.add(facing.mul(0.75)).mul(vec3(1, float(1).div(flat), 1))), card));
      v.assign(mix(v, side.mul(v.x.mul(wide)).add(top.mul(v.y).mul(tall)), card));
    }
    // in a heap they lean on one another, the flat ones like tiles on a roof, tipped up the stream
    const lean = packed ? r.z.mul(r.z).mul(0.62).add(0.08).mul(bar).toVar() : float(0), kl = cos(lean), sl = sin(lean), way = packed ? n1.r.sub(0.5).mul(2.2).add(r.x.sub(0.5).mul(2.4)).toVar() : float(0), cw = cos(way), sw = sin(way);
    const tip = (q: N) => { if (!packed) return q; const u = q.x.mul(cw).add(q.z.mul(sw)).toVar(), v = q.z.mul(cw).sub(q.x.mul(sw)).toVar(), x = u.mul(kl).sub(q.y.mul(sl)).toVar(); return vec3(x.mul(cw).sub(v.mul(sw)), u.mul(sl).add(q.y.mul(kl)), x.mul(sw).add(v.mul(cw))); };
    const spin = (q: N) => tip(vec3(q.x.mul(c).sub(q.z.mul(s)), q.y, q.x.mul(s).add(q.z.mul(c))).toVar());
    // greys for the most part, some tan, a few rusty, a few all but black or white
    const h1 = fract(r.y.mul(17.3)), hue = mix(mix(vec3(0.97, 1.0, 1.02), vec3(1.14, 1.0, 0.80), smoothstep(0.55, 0.75, r.y)), vec3(1.28, 0.92, 0.72), step(0.93, r.y));
    const tone = mix(mix(float(0.62), float(ring.size > 4 ? 0.72 : 0.58), bar), mix(float(1.25), float(ring.size > 4 ? 1.18 : 1.30), bar), r.x).mul(mix(float(1), float(0.5), step(0.90, h1))).mul(mix(float(1), float(1.7), step(h1, 0.05)));
    // (dry, they are dusted with the river's pale silt, and are the brightest ground in sight)
    vCol.assign(mix(ground.colourNode(xz), mix(of([0.235, 0.222, 0.200]), of([0.590, 0.545, 0.480]), bar), mix(float(0.6), float(0.85), bar)).mul(mix(hue, vec3(1), S.rock ? float(0.65) : bar.mul(0.45))).mul(tone).mul(mix(clamp(v.y.mul(0.6).add(0.75), 0.35, 1), smoothstep(-0.40, 0.10, v.y).mul(ring.size < 4 ? 0.62 : ring.size < 8 ? 0.52 : 0.40).add(ring.size < 4 ? 0.38 : ring.size < 8 ? 0.48 : 0.60), bar)));
    vNor.assign(normalize(mix(spin(n), n, card).add(vec3(0, mix(float(0.6), float(ring.size > 4 ? 1.5 : 0.95), bar), 0)))); // light off the ground fills the shaded side of small things
    const deep = mix(float(-0.24), float(0.08), fract(r.x.mul(7.7))).toVar(); // how it lies: a third to a half of it in the ground
    vWet.assign(vec4(mix(smoothstep(0.5, -0.4, site.water), smoothstep(0.65, 0.05, site.water.add(r.y.sub(0.5).mul(0.5))), bar), v.y, v.y.add(deep).mul(size), oneMinus(worn)));
    if (!packed) vEarth.assign(ground.colourNode(xz));
    vAt.assign(vec4(v.mul(small).add(r.xyz.mul(9)), r.y.mul(31.7).add(r.w.mul(5.3)).fract()));
    return select(shown.lessThan(0.004), vec3(xz.x, g.y.sub(3), xz.y), vec3(xz.x, g.y, xz.y).add(mix(spin(v), v, card).mul(size)).add(g.up.mul(size.mul(deep).mul(oneMinus(bar)))).add(vec3(0, packed ? (attribute('rad', 'vec2') as N).y.mul(bar).mul(shown) : float(0), 0)));
  })();
  cobbleSkin(m, vCol, vNor, vWet.x, vAt, packed ? undefined : { earth: vEarth, up: vWet.z, broken: big ? float(0) : vWet.w });
  m.aoNode = packed ? smoothstep(-0.35, 0.15, vWet.y).mul(0.5).add(0.5) : smoothstep(-0.5, 0.35, vWet.y).mul(0.7).add(0.3);
  return m;
}

export class Sward {
  readonly group = new THREE.Group();
  readonly tiles: Tiles[] = [];
  private readonly ball = new THREE.Sphere();

  constructor(sheet: TuftSheet, readonly S: Shared, layers: Layers, fallen: { doc: FallenDoc; bytes: Uint8Array } | null = null) {
    const g = S.ground, table = S.table.image.data as unknown as Float32Array;
    // which tiles hold anything at all, for each size of tile
    const any = new Map<string, Uint8Array>();
    const has = (size: number, stone: boolean) => {
      const key = `${size}${stone}`;
      let a = any.get(key);
      if (!a) {
        const n = Math.floor((g.half * 2) / size), k = Math.max(1, size / 4);
        any.set(key, (a = new Uint8Array(n * n)));
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let q = 0; q <= size && !(stone && a[j * n + i] === 2); q += k) for (let p = 0; p <= size; p += k) {
          const x = g.x0 + i * size + p, z = g.z0 + j * size + q, c = g.classAt(x, z);
          if (c >= 0 && (stone ? table[(ROWS * 2 + c) * 4 + 1] > 0.05 && g.nearWater(x, z) > -10 : table[c * 4 + 1] > 0.004)) a[j * n + i] = Math.max(a[j * n + i], stone && !g.bar(x, z) ? 1 : 2);
        }
      }
      return a;
    };
    const add = (r: Ring, a: Uint8Array, shape: THREE.BufferGeometry, mat: THREE.Material, want = 0) => {
      const t = new Tiles(r, a, Math.sqrt(a.length), mat, shape, want);
      this.tiles.push(t);
      this.group.add(t.mesh);
    };
    for (const r of TUFTS) add(r, has(r.size, false), tuftShape(r), tuftMaterial(r, S, sheet));
    if (fallen) {
      const { n } = fallen.doc, side = g.half * 2, k = Math.floor(side / FALLEN.size), a = new Uint8Array(k * k);
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) if (fallen.bytes[(Math.floor(((j + 0.5) / k) * n) * n + Math.floor(((i + 0.5) / k) * n)) * 4 + 3] > 3) a[j * k + i] = 1;
      add(FALLEN, a, leaves(FALLEN), leafMaterial(FALLEN, S, fallenMap(fallen.doc, fallen.bytes), g.x0, g.z0, side));
    }
    STONES.forEach((r, i) => {
      const a = has(r.size, true);
      if (a.includes(2)) add(r, a, heap(r, HEAPS[i]), pebbleMaterial(r, S, true, true), 2);
      add(r, a, pebbles(r), pebbleMaterial(r, S, a.includes(2)), 1);
    });
  }

  select(eye: THREE.Vector3, view: THREE.Frustum): void {
    for (const t of this.tiles) t.select(eye, view, this.ball, this.S.ground);
  }
}

export const shared = (ground: PlantGround, sky: Sky, d: PlantsDoc, rock: readonly number[] | null = null): Shared => {
  const eye = uniform(new THREE.Vector3()).setGroup(renderGroup), px = uniform(1000).setGroup(renderGroup);
  // gusts cross the ground with the wind, a dozen metres apart
  const gust = (xz: N): N => {
    const w = sky.wind.mul(time.mul(0.8));
    return texture(noiseTexture(), xz.sub(w).div(62)).level(0).r.mul(0.75).add(texture(noiseTexture(), xz.sub(w.mul(1.35)).div(19)).level(0).g.mul(0.35)).sub(0.12);
  };
  return { eye, px, gust, ground, sky, table: swardTable(d), rock };
};
