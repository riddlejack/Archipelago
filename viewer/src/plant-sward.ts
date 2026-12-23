// The ground's cover: grass about the eye in three rings, and stones where nothing roots. A tile of blades is drawn many
// times over; the vertex shader plants each blade, asks the ground what grows there and drops the ones that don't.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, clamp, cos, dot, float, floor, fract, int, ivec2, length, max, mix, normalize, oneMinus, positionWorld, property, renderGroup, select, sign, sin,
  smoothstep, step, texture, textureLoad, time, transformNormalToView, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import type { PlantsDoc } from './load';
import { mulberry, noiseTexture } from './noise';
import { BED, FOREST, GRAVEL, MOWN, PlantGround, ROCK, SAND, SCRUB, SOIL } from './plant-ground';
import type { Sky } from './sky';
import { TUFTS, tuftMaterial, tuftRow, tuftShape, type TuftSheet } from './plant-tuft';
import { sampleLayer, type Layers } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** tile metres, things a square metre, rows of a blade, [in, in, out, out] metres from the eye, how far a blade turns to face it */
export interface Ring { size: number; per: number; rows: number[]; band: [number, number, number, number]; face: number; stone?: boolean; thin?: boolean }
const STONES: Ring[] = [
  { size: 2, per: 19, rows: [], band: [-2, -1, 5, 8], face: 0, stone: true },
  { size: 4, per: 4.5, rows: [], band: [5, 8, 17, 23], face: 0, stone: true },
  { size: 8, per: 2.5, rows: [], band: [17, 23, 40, 62], face: 0, stone: true },
];
const ROWS = 17;

export interface Shared { eye: N; px: N; gust: (xz: N) => N; ground: PlantGround; sky: Sky; table: THREE.DataTexture }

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
  const bar = step(row.toFloat().sub(GRAVEL).abs(), 0.5).toVar(), up = smoothstep(0.62, 1.0, feed).toVar(), rich = mix(smoothstep(0.1, 0.7, feed), up, bar).toVar();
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
    this.geo.index = want === 1 ? new THREE.BufferAttribute(shape.index!.array.slice(0, Math.floor(shape.index!.count / 6) * 3), 1) : shape.index;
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

/** A water-worn stone: a ball pushed about by a few broad waves. */
export function stone(detail: number, r: () => number, rough = 0.16, flat = 0.62): { p: Float32Array; n: Float32Array; idx: number[] } {
  const ico = new THREE.IcosahedronGeometry(1, detail), src = ico.getAttribute('position'), key = new Map<string, number>(), v: THREE.Vector3[] = [], idx: number[] = [];
  for (let i = 0; i < src.count; i++) {
    const q = new THREE.Vector3().fromBufferAttribute(src, i).normalize(), k = `${q.x.toFixed(3)},${q.y.toFixed(3)},${q.z.toFixed(3)}`;
    if (!key.has(k)) { key.set(k, v.length); v.push(q); }
    idx.push(key.get(k)!);
  }
  const wave = Array.from({ length: 6 }, (_, i) => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), f: 1.4 + i * 0.75, a: r() * 6.28, k: rough / (1 + i * 0.45) }));
  const sx = 0.8 + r() * 0.4;
  for (const q of v) {
    const k = wave.reduce((s, w) => s + Math.sin(q.dot(w.d) * w.f * 2 + w.a) * w.k, 1);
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
export function placed(ring: Ring): { xz: N; r: N; rank: N } {
  const tile = attribute('tile', 'vec4') as N, a = tile.z.mul(Math.PI / 2), c = cos(a), s = sin(a), p = (attribute('position', 'vec3') as N).toVar(), q = p.xy.sub(0.5);
  return {
    xz: tile.xy.add(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).add(0.5).mul(ring.size)).toVar(),
    r: fract((attribute('rnd', 'vec4') as N).add(tile.w.mul(vec4(1, 7.31, 13.7, 29.3)))).toVar(),
    rank: p.z,
  };
}

export const share = (ring: Ring, d: N): N => smoothstep(ring.band[0], ring.band[1], d).mul(oneMinus(smoothstep(ring.band[2], ring.band[3], d)));

/** Rock's own close-up pattern on a tinted stone. */
export function stoneSkin(m: THREE.MeshStandardNodeMaterial, L: Layers, col: N, nor: N, wet: N, grain = 1): void {
  const p = positionWorld, a = sampleLayer(L, p.xz.add(p.y.mul(vec2(0.8, 0.6))).div(1.7), int(float(ROCK))), own = property('vec3', 'stoneN');
  m.colorNode = Fn(() => {
    own.assign(normalize(normalize(nor).add(vec3(a.relief.x, 0, a.relief.y).mul(0.4 * grain))));
    return vec4(col.mul(mix(vec3(1), a.tint, 0.7 * grain)).mul(mix(float(1), float(0.5), wet)), 1);
  })();
  m.normalNode = transformNormalToView(own);
  m.roughnessNode = mix(float(0.88), float(0.32), wet);
  m.metalnessNode = float(0);
}

function pebbleMaterial(ring: Ring, S: Shared, L: Layers): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), { ground } = S, big = ring.band[0] > 0;
  const vCol = varyingProperty('vec3', 'vStoneCol') as N, vNor = varyingProperty('vec3', 'vStoneNor') as N, vWet = varyingProperty('vec2', 'vStoneWet') as N;
  m.positionNode = Fn(() => {
    const { xz, r, rank } = placed(ring), row = int(ground.classNode(xz.add(r.xy.sub(0.5))));
    const site = ground.siteNode(xz), g = ground.groundNode(xz), dist = length(S.eye.sub(vec3(xz.x, g.y, xz.y)));
    const n1 = texture(noiseTexture(), xz.div(11)).level(0).toVar();
    // on a river's bed they show along its margin; in deep water they are the bed's own business
    const shore = smoothstep(26, 1, site.water).toVar(), n2 = texture(noiseTexture(), xz.div(3.7).add(0.3)).level(0).toVar();
    // thick where the water sorts them, in drifts and streaks further up
    const dens = textureLoad(S.table, ivec2(row, int(2)), int(0)).y.mul(mix(smoothstep(0.42, 0.72, n1.g).mul(smoothstep(0.3, 0.6, n2.r)).mul(0.75).add(0.06), smoothstep(0.15, 0.5, n2.r).mul(0.7).add(0.4), shore)).mul(smoothstep(-9, -5, site.water)).mul(site.free).mul(smoothstep(0.5, 0.75, g.up.y));
    const small = big ? mix(float(0.045), float(0.17), r.z.pow(4)) : mix(float(0.016), float(0.115), r.z.pow(3.2));
    const shown = clamp(dens.mul(share(ring, dist)).sub(rank).div(0.06), 0, 1), size = small.mul(shown).toVar();
    const a = r.w.mul(6.2832), c = cos(a), s = sin(a), v = attribute('blade', 'vec3') as N, n = attribute('normal', 'vec3') as N;
    const spin = (q: N) => vec3(q.x.mul(c).sub(q.z.mul(s)), q.y, q.x.mul(s).add(q.z.mul(c)));
    // greys for the most part, some tan, a few rusty, a few all but black or white
    const h1 = fract(r.y.mul(17.3)), hue = mix(mix(vec3(0.97, 1.0, 1.02), vec3(1.14, 1.0, 0.80), smoothstep(0.55, 0.75, r.y)), vec3(1.28, 0.92, 0.72), step(0.93, r.y));
    const tone = mix(float(0.62), float(1.25), r.x).mul(mix(float(1), float(0.5), step(0.90, h1))).mul(mix(float(1), float(1.7), step(h1, 0.05)));
    vCol.assign(mix(ground.colourNode(xz), vec3(0.235, 0.222, 0.200), 0.6).mul(hue).mul(tone).mul(clamp(v.y.mul(0.6).add(0.75), 0.35, 1)));
    vNor.assign(normalize(spin(n).add(vec3(0, 0.6, 0)))); // light off the ground fills the shaded side of small things
    vWet.assign(vec2(smoothstep(0.5, -0.4, site.water), v.y));
    return select(shown.lessThan(0.004), vec3(xz.x, g.y.sub(3), xz.y), vec3(xz.x, g.y, xz.y).add(spin(v).mul(size)).add(g.up.mul(size.mul(mix(float(-0.12), float(0.30), fract(r.x.mul(7.7)))))));
  })();
  stoneSkin(m, L, vCol, vNor, vWet.x, 0.3);
  m.aoNode = smoothstep(-0.5, 0.35, vWet.y).mul(0.7).add(0.3);
  return m;
}

export class Sward {
  readonly group = new THREE.Group();
  readonly tiles: Tiles[] = [];
  private readonly ball = new THREE.Sphere();

  constructor(sheet: TuftSheet, readonly S: Shared, layers: Layers) {
    const g = S.ground, table = S.table.image.data as unknown as Float32Array;
    // which tiles hold anything at all, for each size of tile
    const any = new Map<string, Uint8Array>();
    const has = (size: number, stone: boolean) => {
      const key = `${size}${stone}`;
      let a = any.get(key);
      if (!a) {
        const n = Math.floor((g.half * 2) / size), k = Math.max(1, size / 4);
        any.set(key, (a = new Uint8Array(n * n)));
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let q = 0; q <= size && !a[j * n + i]; q += k) for (let p = 0; p <= size; p += k) {
          const x = g.x0 + i * size + p, z = g.z0 + j * size + q, c = g.classAt(x, z);
          if (c >= 0 && (stone ? table[(ROWS * 2 + c) * 4 + 1] > 0.05 && g.nearWater(x, z) > -10 : table[c * 4 + 1] > 0.004)) { a[j * n + i] = 1; break; }
        }
      }
      return a;
    };
    const add = (r: Ring, stone: boolean, shape: THREE.BufferGeometry, mat: THREE.Material) => {
      const a = has(r.size, stone), t = new Tiles(r, a, Math.sqrt(a.length), mat, shape);
      this.tiles.push(t);
      this.group.add(t.mesh);
    };
    for (const r of TUFTS) add(r, false, tuftShape(r), tuftMaterial(r, S, sheet));
    for (const r of STONES) add(r, true, pebbles(r), pebbleMaterial(r, S, layers));
  }

  select(eye: THREE.Vector3, view: THREE.Frustum): void {
    for (const t of this.tiles) t.select(eye, view, this.ball, this.S.ground);
  }
}

export const shared = (ground: PlantGround, sky: Sky, d: PlantsDoc): Shared => {
  const eye = uniform(new THREE.Vector3()).setGroup(renderGroup), px = uniform(1000).setGroup(renderGroup);
  // gusts cross the ground with the wind, a dozen metres apart
  const gust = (xz: N): N => {
    const w = sky.wind.mul(time.mul(0.8));
    return texture(noiseTexture(), xz.sub(w).div(62)).level(0).r.mul(0.75).add(texture(noiseTexture(), xz.sub(w.mul(1.35)).div(19)).level(0).g.mul(0.35)).sub(0.12);
  };
  return { eye, px, gust, ground, sky, table: swardTable(d) };
};
