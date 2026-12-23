// The ground's cover: grass about the eye in three rings, and stones where nothing roots. A tile of blades is drawn many
// times over; the vertex shader plants each blade, asks the ground what grows there and drops the ones that don't.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, cos, cross, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalize, oneMinus, positionWorld, property, renderGroup, select, sign, sin,
  smoothstep, step, texture, textureLoad, time, transformNormalToView, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import type { PlantsDoc } from './load';
import { mulberry, noiseTexture } from './noise';
import { LeafLight, through } from './leaf-light';
import { BED, FOREST, GRAVEL, MOWN, PlantGround, ROCK, SAND, SCRUB, SOIL } from './plant-ground';
import { gathered } from './rocks';
import type { Sky } from './sky';
import { Turf } from './plant-turf';
import { sampleLayer, type Layers } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** tile metres, things a square metre, rows of a blade, [in, in, out, out] metres from the eye, how far a blade turns to face it */
interface Ring { size: number; per: number; rows: number[]; band: [number, number, number, number]; face: number; stone?: boolean; thin?: boolean }
const FULL = 1100; // blades a square metre where the sward is whole
const GRASSES: Ring[] = [
  { size: 1, per: FULL, rows: [0, 0.42, 0.8, 1], band: [-2, -1, 2.6, 5.2], face: 0.3 },
  { size: 4, per: 132, rows: [0, 0.55, 1], band: [2.6, 5.2, 16, 27], face: 0.8 },
  { size: 16, per: 20, rows: [0, 1], band: [16, 27, 70, 105], face: 1 },
  { size: 32, per: 0.8, rows: [0, 1], band: [70, 105, 260, 400], face: 1 }, // no longer blades: whole tufts, each a pixel or two
];
const STONES: Ring[] = [
  { size: 2, per: 19, rows: [], band: [-2, -1, 5, 8], face: 0, stone: true },
  { size: 4, per: 4.5, rows: [], band: [5, 8, 17, 23], face: 0, stone: true },
  { size: 8, per: 2.5, rows: [], band: [17, 23, 40, 62], face: 0, stone: true },
];
/** The same three on a river's bar, where they lie packed: radii from and to, metres, and the smallest that has a shape of its own and not just a top. */
const LEVEL = 0.058; // metres over the ground at which the small ones among them come to lie
const HEAPS = [{ from: 0.012, to: 0.135, whole: 0.05 }, { from: 0.034, to: 0.135, whole: 9 }, { from: 0.078, to: 0.135, whole: 9 }];
const LIGHT = 0.42; // tiles where nothing is fuller than this draw only the first half of their blades
const ROWS = 17, MIN_PX = 1.15;

export interface Shared { eye: N; px: N; gust: (xz: N) => N; ground: PlantGround; sky: Sky; table: THREE.DataTexture; /** the usual colour of the country's rock, where that is known */ rock: readonly number[] | null }

/** The builder's swards as a texture: height, fullness, width, tussocks; bend, seed, dry, rows; its own green, stones, how grey that green is. */
export function swardTable(d: PlantsDoc): THREE.DataTexture {
  const t = new Float32Array(ROWS * 3 * 4), own: Record<number, number> = { [SOIL]: 0.5, [FOREST]: 0.6, [SAND]: 0.6, [ROCK]: 0.5, [GRAVEL]: 0.6, [SCRUB]: 0.25, [MOWN]: 0.55, 13: 0.55 };
  const stones: Record<number, number> = { [GRAVEL]: 1, [BED]: 1, [ROCK]: 0.35, [SOIL]: 0.20, [SCRUB]: 0.10, [SAND]: 0.02, [FOREST]: 0.02 };
  d.sward.forEach((s, i) => {
    t.set([s[0], s[1], s[2] / 1000, s[3]], i * 4);
    t.set([s[4], s[5], s[6], s[7]], (ROWS + i) * 4);
    t.set([s[9] ?? own[i] ?? 0.12, stones[i] ?? 0, s[8] ?? 0, 0], (ROWS * 2 + i) * 4);
  });
  const x = new THREE.DataTexture(t, ROWS, 3, THREE.RGBAFormat, THREE.FloatType);
  x.needsUpdate = true;
  return x;
}

/** The sward's first two rows as the river has changed them: on a bar seedlings, thickening to turf at the top of it; elsewhere a meadow kept full and tall. */
export function watered(row: N, A: N, B: N, C: N, feed: N): void {
  const bar = step(row.toFloat().sub(GRAVEL).abs(), 0.5).toVar(), up = smoothstep(0.36, 1.0, feed).toVar(), rich = mix(smoothstep(0.1, 0.7, feed), up, bar).toVar();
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

const hash2 = (c: N): N => {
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
function scatter(n: number, r: () => number): Float32Array {
  const k = Math.ceil(Math.sqrt(n)), all: [number, number, number][] = [], out = new Float32Array(n * 3);
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) all.push([(i + r()) / k, (j + r()) / k, r()]);
  all.sort((a, b) => a[2] - b[2]);
  for (let i = 0; i < n; i++) out.set([all[i][0], all[i][1], (i + 0.5) / n], i * 3);
  return out;
}

/** a tuft from afar: two leaves from one foot, leaning apart */
const TUFT = [[0, -0.62], [0, 0], [0, 0.62], [1, -0.85], [0.76, 1.0]];

function blades(ring: Ring): THREE.BufferGeometry {
  const n = Math.round(ring.per * ring.size ** 2), r = mulberry(ring.size * 7 + 1), at = scatter(n, r), R = ring.rows, tufts = ring.size > 16, vs = tufts ? 5 : R.length * 2 - 1;
  const p = new Float32Array(n * vs * 3), b = new Float32Array(n * vs * 2), q = new Float32Array(n * vs * 4), idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = [r(), r(), r(), r()], o = i * vs;
    for (let v = 0; v < vs; v++) {
      p.set(at.subarray(i * 3, i * 3 + 3), (o + v) * 3);
      q.set(h, (o + v) * 4);
      b.set(tufts ? TUFT[v] : [R[v >> 1], v === vs - 1 ? 0 : (v & 1) * 2 - 1], (o + v) * 2);
    }
    if (tufts) { idx.push(o, o + 1, o + 3, o + 1, o + 2, o + 4); continue; }
    for (let s = 0; s < R.length - 1; s++) {
      const a = o + s * 2;
      if (s === R.length - 2) idx.push(a, a + 1, a + 2);
      else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return pack({ position: [p, 3], blade: [b, 2], rnd: [q, 4] }, idx);
}

const pack = (a: Record<string, [Float32Array, number]>, idx: number[]): THREE.BufferGeometry => {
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

/** Without the faces that lie in the ground whichever way it leans. */
function capped(s: { p: Float32Array; n: Float32Array; idx: number[] }): typeof s {
  const low = Math.min(...s.p.filter((_, i) => i % 3 === 1)) * 0.75, idx: number[] = [];
  for (let i = 0; i < s.idx.length; i += 3) if (Math.max(...[0, 1, 2].map((k) => s.p[s.idx[i + k] * 3 + 1])) > low) idx.push(s.idx[i], s.idx[i + 1], s.idx[i + 2]);
  return { ...s, idx };
}

/** One of those tiles to draw: what is large enough has a body, the rest a top. `rnd.w` is which way it lies and `rad` how large it is. */
function heap(ring: Ring, { from, to, whole }: (typeof HEAPS)[number]): THREE.BufferGeometry {
  const r = mulberry(ring.size * 5 + 11), all = heaped(ring.size, from, to, r);
  const cobble = (cut: number) => Array.from({ length: 12 }, (_, i) => capped(stone(cut, r, 0.045 + 0.02 * (i % 4), 0.34 + 0.46 * r(), i % 3 ? 0 : 0.6 + r() * 0.4))), great = ring.size < 4 ? cobble(2) : [], large = cobble(1), far = ring.band[0] > 10, small = Array.from({ length: 6 }, () => (far ? dome(r, 5, [-0.3]) : ring.size < 4 ? dome(r, 7, [0.72, 0.05, -0.6]) : dome(r, 6, [0.5, -0.4]))), tiny = Array.from({ length: 6 }, () => (far ? dome(r, 4, [-0.3]) : dome(r, 5, [-0.3])));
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
  const kinds = Array.from({ length: 5 }, () => (far ? lump(r, ring.band[0] < 10) : stone(1, r, 0.10))), vs = kinds[0].p.length / 3;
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
function placed(ring: Ring): { xz: N; r: N; rank: N } {
  const tile = attribute('tile', 'vec4') as N, a = tile.z.mul(Math.PI / 2), c = cos(a), s = sin(a), p = (attribute('position', 'vec3') as N).toVar(), q = p.xy.sub(0.5);
  return {
    xz: tile.xy.add(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).add(0.5).mul(ring.size)).toVar(),
    r: fract((attribute('rnd', 'vec4') as N).add(tile.w.mul(vec4(1, 7.31, 13.7, 29.3)))).toVar(),
    rank: p.z,
  };
}

const share = (ring: Ring, d: N): N => smoothstep(ring.band[0], ring.band[1], d).mul(oneMinus(smoothstep(ring.band[2], ring.band[3], d)));

function grassMaterial(ring: Ring, S: Shared): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), { ground, sky } = S;
  const vCol = varyingProperty('vec3', 'vBladeCol') as N, vNor = varyingProperty('vec3', 'vBladeNor') as N, vUp = varyingProperty('vec3', 'vBladeUp') as N, vT = varyingProperty('vec4', 'vBladeT') as N;
  const tufts = ring.size > 16;
  m.positionNode = Fn(() => {
    const { xz, r, rank } = placed(ring), blade = attribute('blade', 'vec2') as N, t = blade.x, across = blade.y;
    // the class is asked a step to one side, so that one kind of ground frays into the next
    const row = int(ground.classNode(ground.frayed(xz, r.xy.sub(0.5)))).toVar();
    const T = (k: number) => textureLoad(S.table, ivec2(row, int(k)), int(0)).toVar();
    const A = T(0), B = T(1), C = T(2);
    const n1 = texture(noiseTexture(), xz.div(37)).level(0).toVar(), n2 = texture(noiseTexture(), xz.div(7.3).add(0.4)).level(0).toVar();
    const fed = ground.siteNode(xz).feed.toVar();
    watered(row, A, B, C, fed);

    // tussocks: blades drawn in toward the middle of their own patch of ground, and leaning out of it
    const cell = mix(float(0.24), float(0.46), A.w), line = floor(xz.y.div(cell)), shift = hash2(vec2(line, 17)).x, id = vec2(floor(xz.x.div(cell).add(shift)), line).toVar(), h = hash2(id).toVar();
    const hub = vec2(id.x.sub(shift), line).add(h.xy.mul(0.9).add(0.05)).mul(cell).toVar(), pull = A.w.mul(0.72).toVar();
    const root2 = mix(xz, hub, pull).toVar();
    // crops stand in rows
    const lane = floor(root2.x.div(max(B.w, 0.05))).add(0.5).mul(B.w).add(r.y.sub(0.5).mul(0.05));
    root2.x.assign(mix(root2.x, lane, step(0.01, B.w)));
    const out = root2.sub(hub), site = ground.siteNode(root2), lush = max(smoothstep(14, 1.5, site.water).mul(step(row.toFloat().sub(GRAVEL).abs(), 0.5).oneMinus()), smoothstep(0.2, 0.9, fed).mul(0.8)).toVar();

    const g = ground.groundNode(root2), root = vec3(root2.x, g.y.sub(0.015), root2.y).toVar(), up = g.up.toVar();
    const to = S.eye.sub(root), dist = max(length(to), 0.2).toVar();
    if (tufts) root.y.addAssign(dist.mul(0.0014)); // far ground is drawn that much off its true height

    // how much of the sward stands here
    const patchy = mix(float(0.35), float(1.45), n1.r).mul(mix(float(0.55), float(1.3), n2.g));
    const even = smoothstep(0.3, 0.05, A.x);
    const full = A.y.mul(mix(patchy, float(1), even)).mul(lush.mul(0.5).add(1)).toVar();
    const tuft = step(h.z, full).mul(mix(float(0.55), float(1.1), h.x)).mul(mix(float(0.45), float(1), smoothstep(LIGHT - 0.02, LIGHT + 0.1, A.y)));
    const dens = (tufts ? full.sqrt().mul(smoothstep(0.03, 0.2, full)) : mix(full, tuft, smoothstep(0.35, 0.75, A.w))).mul(site.free).mul(smoothstep(0.35, 0.62, up.y)).mul(step(0.05, site.water)).toVar();

    const seed = (tufts ? float(0) : step(r.w, B.y.mul(mix(float(0.4), float(1.8), n2.r)))).toVar();
    const wide = A.z.mul((FULL / ring.per) ** (tufts ? 0.74 : 0.62)).mul(mix(float(0.7), float(1.3), r.z)).mul(mix(float(1), float(0.62), seed)).min(dist.div(S.px).mul(tufts ? 5.5 : 3.5).add(A.z.mul(1.3))).toVar();
    const widen = max(1, float(MIN_PX).div(max(wide.mul(S.px).div(dist), 0.02))).toVar();
    // short grass further off is the mat's business (plant-turf.ts)
    const keep = dens.mul(share(ring, dist)).div(widen).mul(oneMinus(step(A.x, 0.13).mul(smoothstep(7, 16, dist))));
    const shown = clamp(keep.sub(rank).div(0.08), 0, 1).toVar();

    const tall = A.x.mul(mix(mix(float(0.6), float(0.32), A.w), float(1.25), mix(r.x, r.x.mul(h.x.mul(0.6).add(0.55)), A.w))).mul(mix(mix(float(0.65), float(1.35), n1.g), float(1), even)).mul(lush.mul(0.45).add(1)).mul(seed.mul(0.45).add(1)).mul(shown.sqrt()).mul(tufts ? mix(float(1.1), float(0.72), fed) : 1).toVar();

    // its lie, and the wind's
    const turn = r.y.mul(6.2832), any = vec2(cos(turn), sin(turn)), outDir = normalize(out.add(any.mul(0.03)));
    const dir = normalize(mix(any, outDir, A.w.mul(0.85)).add(1e-4)).toVar();
    const gust = S.gust(root2).toVar(), blow = length(sky.wind).add(0.01), push = clamp(blow.div(11), 0.03, 1);
    const flutter = sin(time.mul(r.z.mul(4).add(4.5)).add(r.x.mul(6.28)).add(root2.x)).mul(0.05).mul(push.add(0.25));
    const lean = dir.mul(B.x.mul(mix(float(0.25), float(1.6), r.z)).mul(oneMinus(seed.mul(0.6)))).add(sky.wind.div(blow).mul(gust.mul(push).mul(0.85))).add(any.yx.mul(flutter)).toVar();
    const L = min(length(lean), 1.25).toVar();
    lean.assign(lean.mul(L.div(max(length(lean), 0.001))));
    const rise = oneMinus(L.mul(L).mul(0.42));
    const tip = vec3(lean.x, rise, lean.y).mul(tall), mid = vec3(lean.x.mul(0.18), 0.6, lean.y.mul(0.18)).mul(tall);
    const u = oneMinus(t), P = mid.mul(t.mul(u).mul(2)).add(tip.mul(t.mul(t))), tan = normalize(mid.mul(u).add(tip.sub(mid).mul(t)).add(vec3(0, 1e-4, 0)));

    const s0 = vec3(dir.y.negate(), 0, dir.x), sEye = normalize(vec3(to.z, 0, to.x.negate()));
    const side = normalize(mix(s0.mul(select(dot(s0, sEye).lessThan(0), float(-1), float(1))), sEye, ring.face)).toVar();
    const leaf = tufts ? float(1.1) : oneMinus(t.pow(2.4)).mul(t.mul(1.4).add(0.6).min(1)), ear = mix(float(0.5), oneMinus(t).mul(9).min(2.6), step(0.8, t));
    // no thinner than a pixel up to its very tip, so that it stays one line
    const half = max(wide.mul(0.5).mul(mix(leaf, ring.rows.length > 3 ? ear : leaf, seed)), dist.div(S.px).mul(MIN_PX / 2).mul(step(t, 0.99))).mul(shown);

    // colour: the ground's own, dark at the foot and pale at the tip, some of it straw
    const under = ground.colourNode(root2).toVar(), lum = dot(under, vec3(0.3, 0.6, 0.1)).toVar();
    const green = vec3(0.64, 1.02, 0.26).mul(min(lum, 0.12)), straw = vec3(1.62, 1.20, 0.62).mul(min(lum, mix(float(0.15), float(0.085), step(A.x, 0.13))).mul(1.15));
    const own = mix(under, green, max(C.x, lush.mul(0.55)).mul(oneMinus(smoothstep(4, 18, dist).mul(even.mul(0.85))))).toVar();
    // in dry country tussock differs from tussock, straw beside grey-green
    own.assign(mix(own, vec3(0.90, 1.06, 0.62).mul(min(lum, 0.13)).mul(1.15), C.z.mul(smoothstep(0.38, 0.62, mix(n1.b, h.x, 0.45))).mul(oneMinus(lush))));
    own.mulAssign(mix(vec3(1), patches(n2, texture(noiseTexture(), root2.div(1.1)).level(0)), step(A.x, 0.13)));
    const vivid = max(mix(vec3(lum), own, 1.25), vec3(0.004));
    const isDry = smoothstep(0.12, -0.12, mix(r.w, h.y, A.w.mul(0.5)).sub(B.z.mul(mix(float(0.5), float(1.5), n1.b)).mul(oneMinus(lush.mul(0.75)))));
    const tone = mix(mix(float(0.72), float(0.55), step(A.x, 0.13)), mix(float(1.28), float(1.75), step(A.x, 0.13)), r.x).mul(mix(float(0.85), float(1.15), h.x));
    const col = mix(vivid, straw, max(isDry, seed.mul(step(0.7, t)).mul(0.8))).mul(tone);
    const dark = mix(float(0.42), float(1.5), t.pow(0.75));
    // far blades melt into the ground's own brightness
    vCol.assign(col.mul(tufts ? mix(mix(float(0.62), float(0.85), fed), mix(float(1.35), float(1.12), fed), t) : mix(dark, dark.mul(0.45).add(0.58), smoothstep(12, 70, dist))));
    vNor.assign(normalize(cross(side, tan).add(side.mul(across.mul(0.55)))));
    vUp.assign(up);
    vT.assign(vec4(t, smoothstep(10, 60, dist), isDry, across.mul(smoothstep(0.005, 0.009, A.z)).mul(smoothstep(9, 4, dist))));
    return select(shown.lessThan(0.004), vec3(root.x, root.y.sub(3), root.z), root.add(P).add(side.mul(across.mul(half))));
  })();
  // a broad strap in a lawn stands for the few narrow blades it is split into
  const split = oneMinus(smoothstep(0.22, 0.05, vT.w.mul(1.5).fract().sub(0.5).abs()).mul(0.55).mul(smoothstep(0, 0.3, vT.w.abs())));
  const f = thin(sky, S.eye, vNor, vUp, vCol.mul(split), oneMinus(vT.z.mul(0.45)).mul(tufts ? 0.6 : 1), mix(float(0.35), float(0.8), vT.y), float(1));
  m.colorNode = vec4(f.col, 1);
  m.normalNode = transformNormalToView(f.normal);
  m.roughnessNode = mix(float(0.74), float(0.92), max(vT.y, vT.z));
  m.metalnessNode = float(0);
  m.setupLightingModel = () => new LeafLight(sky, through(f.col).mul(oneMinus(vT.z)).mul(0.6)) as never;
  m.aoNode = mix(float(0.4), float(1), max(vT.x, vT.y.mul(0.6)));
  return m;
}

/** Rock's own close-up pattern on a tinted stone. */
export function stoneSkin(m: THREE.MeshStandardNodeMaterial, L: Layers, col: N, nor: N, wet: N, grain = 1): void {
  const p = positionWorld, a = sampleLayer(L, p.xz.add(p.y.mul(vec2(0.8, 0.6))).div(1.7), int(float(ROCK))), own = property('vec3', 'stoneN');
  m.colorNode = Fn(() => {
    own.assign(normalize(normalize(nor).add(vec3(a.relief.x, 0, a.relief.y).mul(0.4 * grain))));
    return vec4(col.mul(mix(vec3(1), a.tint, 0.7 * grain)).mul(mix(vec3(1), vec3(0.50, 0.42, 0.33), wet)), 1);
  })();
  m.normalNode = transformNormalToView(own);
  m.roughnessNode = mix(float(0.88), float(0.32), wet);
  m.metalnessNode = float(0);
}

/** The skin of a river's cobbles. The grain is the stone's own, `at` a place inside it and what kind it is of: most are speckled or plain, a few have veins or beds, each at its own slant. */
function cobbleSkin(m: THREE.MeshStandardNodeMaterial, col: N, nor: N, wet: N, at: N): void {
  const own = property('vec3', 'cobbleN');
  m.colorNode = Fn(() => {
    const q = at.xyz.toVar(), kind = at.w.toVar(), n = normalize(nor).toVar(), a = abs(n).toVar(), k = a.mul(a).mul(a).toVar(), T = texture(noiseTexture());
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
    own.assign(normalize(n.add(vec3(fine.g, fine.b, fine.r).sub(0.5).mul(0.28).add(vec3(mica.g, mica.r, mica.b).sub(0.5).mul(0.45)))));
    return vec4(c.mul(mix(vec3(1), vec3(0.42, 0.355, 0.275), wet)), 1);
  })();
  m.normalNode = transformNormalToView(own);
  m.roughnessNode = mix(float(0.92), float(0.2), wet);
  m.metalnessNode = float(0);
}

function pebbleMaterial(ring: Ring, S: Shared, L: Layers, packed = false): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), { ground } = S, big = ring.band[0] > 0;
  const vCol = varyingProperty('vec3', 'vStoneCol') as N, vNor = varyingProperty('vec3', 'vStoneNor') as N, vWet = varyingProperty('vec2', 'vStoneWet') as N, vAt = varyingProperty('vec4', 'vStoneAt') as N;
  const of = (any: number[]) => vec3(...(any.map((v, i) => (S.rock ? gathered(v, S.rock[i]) : v)) as [number, number, number]));
  m.positionNode = Fn(() => {
    const { xz, r, rank } = placed(ring), row = int(ground.classNode(xz.add(r.xy.sub(0.5))));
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
    const a = r.w.mul(6.2832), c = cos(a), s = sin(a), v = attribute('blade', 'vec3') as N, n = attribute('normal', 'vec3') as N;
    // in a heap they lean on one another, the flat ones like tiles on a roof, tipped up the stream
    const lean = packed ? r.z.mul(r.z).mul(0.62).add(0.08).mul(bar).toVar() : float(0), kl = cos(lean), sl = sin(lean), way = packed ? n1.r.sub(0.5).mul(2.2).add(r.x.sub(0.5).mul(2.4)).toVar() : float(0), cw = cos(way), sw = sin(way);
    const tip = (q: N) => { if (!packed) return q; const u = q.x.mul(cw).add(q.z.mul(sw)).toVar(), v = q.z.mul(cw).sub(q.x.mul(sw)).toVar(), x = u.mul(kl).sub(q.y.mul(sl)).toVar(); return vec3(x.mul(cw).sub(v.mul(sw)), u.mul(sl).add(q.y.mul(kl)), x.mul(sw).add(v.mul(cw))); };
    const spin = (q: N) => tip(vec3(q.x.mul(c).sub(q.z.mul(s)), q.y, q.x.mul(s).add(q.z.mul(c))).toVar());
    // greys for the most part, some tan, a few rusty, a few all but black or white
    const h1 = fract(r.y.mul(17.3)), hue = mix(mix(vec3(0.97, 1.0, 1.02), vec3(1.14, 1.0, 0.80), smoothstep(0.55, 0.75, r.y)), vec3(1.28, 0.92, 0.72), step(0.93, r.y));
    const tone = mix(mix(float(0.62), float(ring.size > 4 ? 0.72 : 0.58), bar), mix(float(1.25), float(ring.size > 4 ? 1.18 : 1.30), bar), r.x).mul(mix(float(1), float(0.5), step(0.90, h1))).mul(mix(float(1), float(1.7), step(h1, 0.05)));
    // (dry, they are dusted with the river's pale silt, and are the brightest ground in sight)
    vCol.assign(mix(ground.colourNode(xz), mix(of([0.235, 0.222, 0.200]), of([0.590, 0.545, 0.480]), bar), mix(float(0.6), float(0.85), bar)).mul(mix(hue, vec3(1), S.rock ? float(0.65) : bar.mul(0.45))).mul(tone).mul(mix(clamp(v.y.mul(0.6).add(0.75), 0.35, 1), smoothstep(-0.40, 0.10, v.y).mul(ring.size < 4 ? 0.62 : ring.size < 8 ? 0.52 : 0.40).add(ring.size < 4 ? 0.38 : ring.size < 8 ? 0.48 : 0.60), bar)));
    vNor.assign(normalize(spin(n).add(vec3(0, mix(float(0.6), float(ring.size > 4 ? 1.5 : 0.95), bar), 0)))); // light off the ground fills the shaded side of small things
    vWet.assign(vec2(mix(smoothstep(0.5, -0.4, site.water), smoothstep(0.65, 0.05, site.water.add(r.y.sub(0.5).mul(0.5))), bar), v.y));
    if (packed) vAt.assign(vec4(v.mul(small).add(r.xyz.mul(9)), r.y.mul(31.7).add(r.w.mul(5.3)).fract()));
    return select(shown.lessThan(0.004), vec3(xz.x, g.y.sub(3), xz.y), vec3(xz.x, g.y, xz.y).add(spin(v).mul(size)).add(g.up.mul(size.mul(mix(float(-0.12), float(0.30), fract(r.x.mul(7.7)))).mul(oneMinus(bar)))).add(vec3(0, packed ? (attribute('rad', 'vec2') as N).y.mul(bar).mul(shown) : float(0), 0)));
  })();
  if (packed) cobbleSkin(m, vCol, vNor, vWet.x, vAt); else stoneSkin(m, L, vCol, vNor, vWet.x, 0.3);
  m.aoNode = packed ? smoothstep(-0.35, 0.15, vWet.y).mul(0.5).add(0.5) : smoothstep(-0.5, 0.35, vWet.y).mul(0.7).add(0.3);
  return m;
}

export class Sward {
  readonly group = new THREE.Group();
  readonly tiles: Tiles[] = [];
  readonly turf: Turf;
  private readonly ball = new THREE.Sphere();

  constructor(d: PlantsDoc, readonly S: Shared, layers: Layers) {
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
          if (c >= 0 && (stone ? table[(ROWS * 2 + c) * 4 + 1] > 0.05 && g.nearWater(x, z) > -10 : table[c * 4 + 1] > 0.004)) a[j * n + i] = Math.max(a[j * n + i], (stone ? !g.bar(x, z) : table[c * 4 + 1] <= LIGHT && g.feed(x, z) < 0.55) ? 1 : 2);
        }
      }
      return a;
    };
    void d;
    this.turf = new Turf(S);
    this.group.add(this.turf.mesh);
    for (const r of [...GRASSES, ...STONES]) {
      const a = has(r.size, !!r.stone), mat = r.stone ? pebbleMaterial(r, S, layers) : grassMaterial(r, S), shape = r.stone ? pebbles(r) : blades(r);
      if (r.stone && a.includes(2)) {
        const t = new Tiles(r, a, Math.sqrt(a.length), pebbleMaterial(r, S, layers, true), heap(r, HEAPS[STONES.indexOf(r)]), 2);
        this.tiles.push(t);
        this.group.add(t.mesh);
      }
      for (const want of r.stone ? [1] : r.size < 16 ? [2, 1] : [0]) {
        const t = new Tiles(r, a, Math.sqrt(a.length), mat, shape, want);
        this.tiles.push(t);
        this.group.add(t.mesh);
      }
    }
  }

  select(eye: THREE.Vector3, view: THREE.Frustum): void {
    this.turf.update(eye);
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
