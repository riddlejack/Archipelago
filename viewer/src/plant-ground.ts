// What the plants ask the ground: how high, which way up, what it is made of, what colour, and how far to fresh water.
import * as THREE from 'three/webgpu';
import { If, abs, clamp, float, floor, fract, int, ivec2, max, mix, normalize, select, texture, textureLoad, vec2, vec3 } from './nodes';
import type { WorldDoc } from './load';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The material classes plants care about (photocopy/surface.py's order), and one row more for cut grass. */
export const SOIL = 0, GRASS = 1, FOREST = 2, ASPHALT = 3, PAVING = 4, SAND = 5, ROCK = 6, GRAVEL = 7, SNOW = 9, SCRUB = 10, BED = 11, COBBLE = 12, DECK = 15, MOWN = 16;
const M = 1024, IN = 8, OUT = 32; // the map's side, and how far into and away from water it measures, metres
const BUILT = 255, CUT = 254;
export const DUG = 253;
/** how much of what lies or grows on a river's gravel is left on that of a town's square, of 255 */
const SWEPT = 16;

/** Do the waves reach this rock or bare ground? Salt keeps every woody thing off it: some three metres and a half over an open sea, two over a sheltered one. */
export function salted(height: (x: number, z: number) => number, kind: number, sea: { level: number; swell: number } | null, x: number, z: number): boolean {
  if (!sea || [ASPHALT, PAVING, COBBLE, DECK, BED, MOWN].includes(kind) || height(x, z) - sea.level > 2 + 1.6 * Math.min(1, sea.swell)) return false;
  for (const d of [5, 9]) for (let a = 0; a < 8; a++) if (height(x + Math.cos(a * 0.785) * d, z + Math.sin(a * 0.785) * d) < sea.level) return true;
  return false;
}

/** Does a metre of path or wall lie by a lawn? What grass its edge still holds is mown along with the rest. */
const trimmed = (low: Uint8Array, i: number, j: number, n: number): boolean => {
  for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) if (low[b * n + a] === CUT) return true;
  return false;
};
/** a photo shows that no bush stands here */
export const OPEN = 251;

/** Metres to the nearest marked cell, by two sweeps of a chamfer, and which cell that is. */
function* distance(hit: Uint8Array, want: number, cell: number): Generator<void, { d: Float32Array; from: Int32Array }> {
  const d = new Float32Array(M * M), from = new Int32Array(M * M), a = cell, b = cell * Math.SQRT2;
  for (let i = 0; i < d.length; i++) { d[i] = hit[i] === want ? 0 : 1e6; from[i] = i; }
  const pull = (k: number, q: number, w: number) => { if (d[q] + w < d[k]) { d[k] = d[q] + w; from[k] = from[q]; } };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    if (!i && !(j & 63)) yield;
    const k = j * M + i;
    if (i) pull(k, k - 1, a);
    if (j) { pull(k, k - M, a); if (i) pull(k, k - M - 1, b); if (i < M - 1) pull(k, k - M + 1, b); }
  }
  for (let j = M - 1; j >= 0; j--) for (let i = M - 1; i >= 0; i--) {
    if (!i && !(j & 63)) yield;
    const k = j * M + i;
    if (i < M - 1) pull(k, k + 1, a);
    if (j < M - 1) { pull(k, k + M, a); if (i) pull(k, k + M - 1, b); if (i < M - 1) pull(k, k + M + 1, b); }
  }
  return { d, from };
}

export class PlantGround {
  readonly cell: number;
  readonly x0: number;
  readonly z0: number;
  readonly half: number;
  private readonly ring;
  private water!: Float32Array;
  private cover!: THREE.DataTexture;
  private facts!: THREE.DataTexture;
  private readonly classes: Uint8Array;
  private readonly cn: number;
  private edge!: Int32Array;
  /** how high the sea throws its waves up a beach, metres above the origin */
  private surf!: number;
  private sea!: { level: number; swell: number } | null;
  private seen!: Uint8Array;
  /** the middle brightness of each class of open ground, as it was seen from above */
  private readonly usual = new Float32Array(16);

  /** in a town gravel is what people have spread on squares and walks, also beside a moat or a canal (photocopy/floor.py) */
  private readonly spread: boolean;

  constructor(readonly terrain: Terrain, doc: WorldDoc, readonly low: Uint8Array | null, private readonly fed: Uint8Array | null, private readonly map: { wet(x: number, z: number): boolean; speed(x: number, z: number): number; top(x: number, z: number): number | null } | null) {
    const r = (this.ring = terrain.rings[0]), { cx, cz, half } = r.ring;
    this.half = half;
    this.spread = (doc.floor as Record<string, unknown[]> | undefined)?.[GRAVEL]?.[0] === 'walk-grit';
    this.cell = (half * 2) / M;
    this.x0 = cx - half;
    this.z0 = cz - half;
    this.cn = r.ring.classes.n;
    this.classes = r.classTex.image.data as Uint8Array;
  }
  /** What it knows of each cell. It can be put down at every `yield` (breath.ts), and nobody asks it anything before it is done. */
  *found(doc: WorldDoc, colour: ImageBitmap): Generator<void, this> {
    const { low, fed } = this;
    this.water = yield* this.freshWater(doc);
    yield;
    const sea = (doc.water as { sea?: { level: number; swell: number } } | null)?.sea;
    this.sea = sea ?? null;
    this.surf = sea ? sea.level + 2.2 + sea.swell * 0.9 : -1e9;

    const cv = new OffscreenCanvas(M, M), g = cv.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(colour, 0, 0, M, M);
    const px = new Uint8Array(g.getImageData(0, 0, M, M).data.buffer), f = new Uint8Array(M * M * 4);
    yield;
    const town = this.town(low);
    for (let k = 0; k < M * M; k++) {
      if (!(k & 65535)) yield;
      const v = low ? low[k] : 0;
      f[k * 4] = ((Math.min(OUT, Math.max(-IN, this.water[k])) + IN) / (IN + OUT)) * 255;
      const i = k % M, j = (k - i) / M;
      const x = this.x0 + (i + 0.5) * this.cell, z = this.z0 + (j + 0.5) * this.cell;
      f[k * 4 + 1] = v === BUILT || v === DUG || this.beach(x, z) || (this.water[k] > -10 && this.water[k] < 2 && this.quay(x, z)) ? 0 : town[(j >> 3) * (M >> 3) + (i >> 3)] && this.classAt(x, z) === GRAVEL && !this.bar(x, z) ? SWEPT : 255;
      f[k * 4 + 2] = v === CUT || (v === BUILT && low && trimmed(low, i, j, M)) ? 255 : 0;
      f[k * 4 + 3] = fed ? fed[k] : 0;
    }
    this.seen = px.slice(); // (where things stand does not go with the seasons)
    const sum = new Float64Array(16), many = new Uint32Array(16), s = this.cn / M;
    for (let j = 1; j < M; j += 3) for (let i = 1; i < M; i += 3) { const c = this.classes[Math.floor((j + 0.5) * s) * this.cn + Math.floor((i + 0.5) * s)] & 15; sum[c] += this.light(j * M + i); many[c]++; }
    for (let c = 0; c < 16; c++) this.usual[c] = many[c] ? sum[c] / many[c] : 1;
    const tex = (d: Uint8Array) => {
      const t = new THREE.DataTexture(d, M, M);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
    this.cover = tex(px);
    this.cover.colorSpace = THREE.SRGBColorSpace;
    this.facts = tex(f);
    return this;
  }

  /** Which squares of eight cells have paving or a wall in them or in a square close by: gravel there was brought by the cart, is raked, and is walked on all day. */
  private town(low: Uint8Array | null): Uint8Array {
    const n = M >> 3, made = new Uint8Array(n * n), out = new Uint8Array(n * n), s = this.cn / M;
    for (let j = 1; j < M; j += 3) for (let i = 1; i < M; i += 3) {
      const c = this.classes[Math.floor((j + 0.5) * s) * this.cn + Math.floor((i + 0.5) * s)];
      if (c === PAVING || c === COBBLE || low?.[j * M + i] === BUILT) made[(j >> 3) * n + (i >> 3)] = 1;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (made[j * n + i]) for (let b = Math.max(0, j - 2); b <= Math.min(n - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(n - 1, i + 2); a++) out[b * n + a] = 1;
    return out;
  }

  /** Metres from fresh water, less than nothing in it; ground that stands high over it counts as further. The one place that says where water is. */
  private *freshWater(doc: WorldDoc): Generator<void, Float32Array> {
    const wet = new Uint8Array(M * M), sea = doc.ocean ? doc.ocean.level + 0.3 : -1e9;
    const high = (k: number) => this.ring.height(this.x0 + ((k % M) + 0.5) * this.cell, this.z0 + (Math.floor(k / M) + 0.5) * this.cell);
    if (this.map) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) if (this.map.wet(this.x0 + (i + 0.5) * this.cell, this.z0 + (j + 0.5) * this.cell) && !(doc.ocean && high(j * M + i) < sea)) wet[j * M + i] = 1;
    yield;
    const { d, from } = yield* distance(wet, 1, this.cell), out = (yield* distance(wet, 0, this.cell)).d;
    this.edge = from;
    // the nearest wet cell is the water's edge, so its bed is all but the water's height
    for (let k = 0; k < d.length; k++) if (d[k] < 40) d[k] += d[k] > 0 ? Math.max(0, high(k) - high(from[k]) - 0.6) * 4 : -out[k];
    return d;
  }

  private at(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= M || j >= M ? -1 : j * M + i;
  }

  holds(x: number, z: number): boolean { return this.at(x, z) >= 0; }
  /** As it is drawn: in quarter metres close to the photographer, where the lip of a bank may lie metres from where the ring has it. */
  height(x: number, z: number): number { const c = this.terrain.close; return (c?.holds(x, z) ? c : this.ring).height(x, z); }
  nearWater(x: number, z: number): number { const k = this.at(x, z); return k < 0 ? 1e6 : this.water[k]; }
  /** Whether gravel here is a bar that a river has built, and not the shoulder of a road, which has one all along it, crushed fine, nor a path along the bank, which is a few steps wide. */
  bar(x: number, z: number): boolean {
    const c = this.classAt(x, z);
    if ((c !== GRAVEL && c !== BED) || this.nearWater(x, z) > 90 || this.runs(x, z) <= 0.12) return false;
    if (c === BED) return true;
    if (this.spread) return false;
    let more = 0;
    for (let i = 0; i < 8; i++) { const r = 2.5 + 3 * (i % 2), a = i * 0.785, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r, k = this.classAt(u, v); if (k === 3 || k === 4) return false; if (k === GRAVEL || k === BED || this.nearWater(u, v) <= 0) more++; }
    if (more < 3) return false;
    const e = this.edge[this.at(x, z)];
    return this.height(x, z) < this.ring.height(this.x0 + ((e % M) + 0.5) * this.cell, this.z0 + (Math.floor(e / M) + 0.5) * this.cell) + 3.6;
  }

  /** Is this the foot of a town's quay: a slow river's bed with paving close over it? What lay there has been dredged, or built upon. A torrent keeps its stones, path or no path. */
  quay(x: number, z: number): boolean {
    if (this.classAt(x, z) !== BED) return false;
    const y = this.height(x, z) + 0.3;
    for (let i = 0, n = 0; i < 24; i++) { // round and outward by turns that never fall in line
      const r = 1.5 + 0.6 * i, a = i * 2.4, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r;
      if (this.classAt(u, v) === PAVING && this.height(u, v) > y && ++n > 1) return this.runs(x, z) < 0.8;
    }
    return false;
  }

  /** Is there any ground here that a river's bar could be of? */
  get gravelly(): boolean { return !!this.map && (this.classes.includes(GRAVEL) || this.classes.includes(BED)); }

  /** How fast the water nearest here runs, metres a second. */
  runs(x: number, z: number): number {
    const k = this.at(x, z);
    if (k < 0 || !this.map) return 0;
    const e = this.edge[k];
    return this.map.speed(this.x0 + ((e % M) + 0.5) * this.cell, this.z0 + (Math.floor(e / M) + 0.5) * this.cell);
  }
  /** How green the ground was seen to be, 0 (straw, soil) to 1 (watered grass). */
  green(x: number, z: number): number {
    const k = this.at(x, z) * 4;
    return k < 0 ? 0 : Math.min(1, Math.max(0, ((this.seen[k + 1] - this.seen[k]) / Math.max(12, this.seen[k + 1]) - 0.02) / 0.09));
  }
  private light(k: number): number { return (this.seen[k * 4] * 0.3 + this.seen[k * 4 + 1] * 0.6 + this.seen[k * 4 + 2] * 0.1) / 255; }
  /** Leaves are darker than what they stand on: how much brush the picture from above has here, against 1 for its kind of ground. */
  shade(x: number, z: number): number {
    const k = this.at(x, z), c = this.classAt(x, z);
    return k < 0 || c < 0 || c > 15 ? 1 : Math.min(2.4, Math.max(0.25, 1 + 5 * (1 - this.light(k) / this.usual[c])));
  }
  wind: { cut: Uint8Array; n: number; cell: number; scrub?: boolean } | null = null;
  /** How hard the wind off the sea cuts what grows here, 0 to 1. */
  blown(x: number, z: number): number {
    const w = this.wind; if (!w) return 0;
    const i = Math.floor((x - this.x0) / w.cell), j = Math.floor((z - this.z0) / w.cell);
    return i < 0 || j < 0 || i >= w.n || j >= w.n ? 0 : w.cut[j * w.n + i] / 255;
  }
  /** How well a river feeds what grows here, 0 to 1. */
  feed(x: number, z: number): number { const k = this.at(x, z); return k < 0 || !this.fed ? 0 : this.fed[k] / 255; }
  /** The colour the ground was seen to have, linear. */
  seenAt(x: number, z: number, out: THREE.Color): THREE.Color {
    const k = this.at(x, z) * 4;
    return k < 0 ? out.setRGB(0.2, 0.19, 0.17) : out.setRGB(this.seen[k] / 255, this.seen[k + 1] / 255, this.seen[k + 2] / 255, THREE.SRGBColorSpace);
  }
  /** How high fresh water stands at the bank nearest here, or far below everything where there is none within thirty metres. */
  shoreline(x: number, z: number): number {
    const k = this.at(x, z);
    if (k < 0 || this.water[k] > 30) return -1e9;
    const e = this.water[k] < 0 ? k : this.edge[k];
    const u = this.x0 + ((e % M) + 0.5) * this.cell, v = this.z0 + (Math.floor(e / M) + 0.5) * this.cell, bed = this.ring.height(u, v), y = this.map?.top(u, v) ?? null;
    // under a steep bank the bed drops off at once, and only the water itself says how high it stands
    return y !== null && y > bed - 0.3 && y < bed + 12 ? y : bed + 0.12 - Math.min(0, this.water[k]) * 0.05;
  }
  /** What the builder's map says of this metre: a low bush's height (cm), or cut, or built on. */
  mark(x: number, z: number): number { const k = this.at(x, z); return k < 0 ? BUILT : this.low ? this.low[k] : 0; }
  /** nothing comes up here by itself: a house stands on it, or it is a bed that is dug */
  built(x: number, z: number): boolean { const v = this.mark(x, z); return v === BUILT || v === DUG; }

  /** The sward here: the ground's class, or the row for cut grass. */
  classAt(x: number, z: number): number {
    if (this.at(x, z) < 0) return -1;
    const s = this.cn / (this.half * 2), c = this.classes[Math.floor((z - this.z0) * s) * this.cn + Math.floor((x - this.x0) * s)];
    return (c === GRASS || c === SCRUB) && this.mark(x, z) === CUT ? MOWN : c;
  }

  slope(x: number, z: number): number {
    return Math.hypot(this.height(x + 0.5, z) - this.height(x - 0.5, z), this.height(x, z + 0.5) - this.height(x, z - 0.5));
  }

  // ---- the same, in a vertex shader

  /** The sward's row at xz. */
  classNode(xz: N): N {
    const uv = xz.sub(vec2(this.x0, this.z0)).div(this.half * 2), at = ivec2(floor(uv.mul(this.cn))).clamp(ivec2(0), ivec2(this.cn - 1));
    const c = floor(textureLoad(this.ring.classTex, at, int(0)).r.mul(255).add(0.5)).toVar();
    return select(c.equal(GRASS).or(c.equal(SCRUB)).and(this.factsNode(xz).b.greaterThan(0.5)), float(MOWN), c);
  }

  /** Sand that storms still turn over, where nothing takes root. */
  /** Is there a sea so sheltered that rushes and drift wood lie along it? */
  get tide(): [number, number] | null { const s = this.sea; return s && [s.level + 0.1 + 0.8 * s.swell, s.level + 0.5 + 1.6 * s.swell]; }
  get sheltered(): boolean { return !!this.sea && this.sea.swell < 0.45; }
  /** Does any wood stand here, that could send its dead to the shore? */
  get wooded(): boolean { return this.classes.includes(FOREST); }
  /** Metres above the tide of a spot on the shore, if the sea is within some thirty paces of it; else far more than anything asks for. */
  shore(x: number, z: number): number {
    if (!this.sea) return 1e6;
    const up = this.height(x, z) - this.sea.level;
    if (up > 4 || up < 0) return 1e6;
    for (const d of [6, 13, 22]) for (let a = 0; a < 8; a++) if (this.ring.height(x + Math.cos(a * 0.785 + d) * d, z + Math.sin(a * 0.785 + d) * d) < this.sea.level) return up;
    return 1e6;
  }
  salted(x: number, z: number): boolean { return salted((u, v) => this.ring.height(u, v), this.classAt(x, z), this.sea, x, z); }

  beach(x: number, z: number): boolean { return this.classAt(x, z) === SAND && this.ring.height(x, z) < this.surf; }

  /** x: metres from fresh water, y: 1 where nothing is built. */
  private factsNode(xz: N): N {
    return texture(this.facts, xz.sub(vec2(this.x0, this.z0)).div(this.half * 2)).level(0);
  }

  /** Where to ask what grows at xz: a step to one side, so that one kind of ground frays into the next; but a lawn is trimmed at its edge. */
  frayed(xz: N, by: N): N {
    const near = xz.add(by.mul(0.22)), far = xz.add(by.mul(0.9));
    return select(this.classNode(xz).equal(MOWN).or(this.classNode(far).equal(MOWN)), near, far).toVar();
  }

  siteNode(xz: N): { water: N; free: N; feed: N } {
    const f = this.factsNode(xz).toVar();
    return { water: f.r.mul(IN + OUT).sub(IN), free: f.g, feed: f.a };
  }

  /** Which of its squares are mown. */
  get cut(): { marks: Uint8Array; n: number; mark: number } | null { return this.low && { marks: this.low, n: M, mark: CUT }; }
  /** Take the colours of another picture of the same ground. */
  wear(colour: ImageBitmap): void {
    const g = new OffscreenCanvas(M, M).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(colour, 0, 0, M, M);
    (this.cover.image.data as Uint8Array).set(g.getImageData(0, 0, M, M).data);
    this.cover.needsUpdate = true;
  }

  colourNode(xz: N): N {
    return texture(this.cover, xz.sub(vec2(this.x0, this.z0)).div(this.half * 2)).level(0).rgb;
  }

  /** Height, and which way is up. */
  groundNode(xz: N): { y: N; up: N } {
    const close = this.terrain.close, y = float(0).toVar(), up = vec3(0, 1, 0).toVar();
    const read = (m: typeof this.ring) => () => {
      const { cx, cz, half, cell: c } = m.ring, n = m.ring.height.n;
      const f = clamp(xz.sub(vec2(cx - half, cz - half)).div(c).sub(0.5), 0, n - 1.001).toVar(), i = ivec2(floor(f)).toVar(), t = fract(f).toVar();
      const at = (a: number, b: number) => textureLoad(m.heightTex, i.add(ivec2(a, b)), int(0)).r.toVar();
      const p = at(0, 0), q = at(1, 0), r = at(0, 1), s = at(1, 1);
      y.assign(mix(mix(p, q, t.x), mix(r, s, t.x), t.y));
      up.assign(normalize(vec3(mix(p.sub(q), r.sub(s), t.y), c, mix(p.sub(r), q.sub(s), t.x))));
    };
    if (close) {
      const { cx, cz, half, cell } = close.ring;
      If(max(abs(xz.x.sub(cx)), abs(xz.y.sub(cz))).lessThan(half - cell), read(close)).Else(read(this.ring));
    } else read(this.ring)();
    return { y, up };
  }
}
