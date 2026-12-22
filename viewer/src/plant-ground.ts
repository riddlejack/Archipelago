// What the plants ask the ground: how high, which way up, what it is made of, what colour, and how far to fresh water.
import * as THREE from 'three/webgpu';
import { clamp, float, floor, fract, int, ivec2, mix, normalize, select, texture, textureLoad, vec2, vec3 } from './nodes';
import type { WorldDoc } from './load';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The material classes plants care about (photocopy/surface.py's order), and one row more for cut grass. */
export const SOIL = 0, GRASS = 1, FOREST = 2, SAND = 5, ROCK = 6, GRAVEL = 7, SCRUB = 10, BED = 11, MOWN = 16;
const M = 1024, IN = 8, OUT = 32; // the map's side, and how far into and away from water it measures, metres
const BUILT = 255, CUT = 254;

/** Metres to the nearest marked cell, by two sweeps of a chamfer, and which cell that is. */
function distance(hit: Uint8Array, want: number, cell: number): { d: Float32Array; from: Int32Array } {
  const d = new Float32Array(M * M), from = new Int32Array(M * M), a = cell, b = cell * Math.SQRT2;
  for (let i = 0; i < d.length; i++) { d[i] = hit[i] === want ? 0 : 1e6; from[i] = i; }
  const pull = (k: number, q: number, w: number) => { if (d[q] + w < d[k]) { d[k] = d[q] + w; from[k] = from[q]; } };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = j * M + i;
    if (i) pull(k, k - 1, a);
    if (j) { pull(k, k - M, a); if (i) pull(k, k - M - 1, b); if (i < M - 1) pull(k, k - M + 1, b); }
  }
  for (let j = M - 1; j >= 0; j--) for (let i = M - 1; i >= 0; i--) {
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
  private readonly water: Float32Array;
  private readonly cover: THREE.DataTexture;
  private readonly facts: THREE.DataTexture;
  private readonly classes: Uint8Array;
  private readonly cn: number;

  constructor(readonly terrain: Terrain, doc: WorldDoc, colour: ImageBitmap, readonly low: Uint8Array | null) {
    const r = (this.ring = terrain.rings[0]), { cx, cz, half } = r.ring;
    this.half = half;
    this.cell = (half * 2) / M;
    this.x0 = cx - half;
    this.z0 = cz - half;
    this.cn = r.ring.classes.n;
    this.classes = r.classTex.image.data as Uint8Array;
    this.water = this.freshWater(doc);

    const cv = new OffscreenCanvas(M, M), g = cv.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(colour, 0, 0, M, M);
    const px = new Uint8Array(g.getImageData(0, 0, M, M).data.buffer), f = new Uint8Array(M * M * 4);
    for (let k = 0; k < M * M; k++) {
      const v = low ? low[k] : 0;
      f[k * 4] = ((Math.min(OUT, Math.max(-IN, this.water[k])) + IN) / (IN + OUT)) * 255;
      f[k * 4 + 1] = v === BUILT ? 0 : 255;
      f[k * 4 + 2] = v === CUT ? 255 : 0;
    }
    const tex = (d: Uint8Array) => {
      const t = new THREE.DataTexture(d, M, M);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
    this.cover = tex(px);
    this.cover.colorSpace = THREE.SRGBColorSpace;
    this.facts = tex(f);
  }

  /** Metres from fresh water, less than nothing in it; ground that stands high over it counts as further. The one place that says where water is. */
  private freshWater(doc: WorldDoc): Float32Array {
    const wet = new Uint8Array(M * M), s = this.cn / M, sea = doc.ocean ? doc.ocean.level + 0.3 : -1e9;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      if (this.classes[Math.floor((j + 0.5) * s) * this.cn + Math.floor((i + 0.5) * s)] !== BED) continue;
      if (this.ring.height(this.x0 + (i + 0.5) * this.cell, this.z0 + (j + 0.5) * this.cell) > sea) wet[j * M + i] = 1;
    }
    const { d, from } = distance(wet, 1, this.cell), out = distance(wet, 0, this.cell).d;
    // a river's outline often laps up its bank, so the water stands at the lowest wet ground thereabouts
    const B = 32, low = new Float32Array(B * B).fill(1e9), b = M / B, block = (k: number) => [Math.floor((k % M) / b), Math.floor(k / M / b)];
    const high = (k: number) => this.ring.height(this.x0 + ((k % M) + 0.5) * this.cell, this.z0 + (Math.floor(k / M) + 0.5) * this.cell);
    for (let k = 0; k < d.length; k++) if (wet[k]) { const [i, j] = block(k); low[j * B + i] = Math.min(low[j * B + i], high(k)); }
    const level = (k: number) => {
      const [i, j] = block(k);
      let v = 1e9;
      for (let q = Math.max(0, j - 1); q <= Math.min(B - 1, j + 1); q++) for (let p = Math.max(0, i - 1); p <= Math.min(B - 1, i + 1); p++) v = Math.min(v, low[q * B + p]);
      return v;
    };
    for (let k = 0; k < d.length; k++) if (d[k] < 40) d[k] += (d[k] > 0 ? 0 : -out[k]) + (d[k] > 0 || out[k] < 12 ? Math.max(0, high(k) - level(from[k]) - 2) * 4 : 0);
    return d;
  }

  private at(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= M || j >= M ? -1 : j * M + i;
  }

  holds(x: number, z: number): boolean { return this.at(x, z) >= 0; }
  height(x: number, z: number): number { return this.ring.height(x, z); }
  nearWater(x: number, z: number): number { const k = this.at(x, z); return k < 0 ? 1e6 : this.water[k]; }
  /** What the builder's map says of this metre: a low bush's height (cm), or cut, or built on. */
  mark(x: number, z: number): number { const k = this.at(x, z); return k < 0 ? BUILT : this.low ? this.low[k] : 0; }
  built(x: number, z: number): boolean { return this.mark(x, z) === BUILT; }

  /** The sward here: the ground's class, or the row for cut grass. */
  classAt(x: number, z: number): number {
    if (this.at(x, z) < 0) return -1;
    const s = this.cn / (this.half * 2), c = this.classes[Math.floor((z - this.z0) * s) * this.cn + Math.floor((x - this.x0) * s)];
    return c === GRASS && this.mark(x, z) === CUT ? MOWN : c;
  }

  slope(x: number, z: number): number {
    return Math.hypot(this.height(x + 0.5, z) - this.height(x - 0.5, z), this.height(x, z + 0.5) - this.height(x, z - 0.5));
  }

  // ---- the same, in a vertex shader

  /** The sward's row at xz. */
  classNode(xz: N): N {
    const uv = xz.sub(vec2(this.x0, this.z0)).div(this.half * 2), at = ivec2(floor(uv.mul(this.cn))).clamp(ivec2(0), ivec2(this.cn - 1));
    const c = floor(textureLoad(this.ring.classTex, at, int(0)).r.mul(255).add(0.5)).toVar();
    return select(c.equal(GRASS).and(this.factsNode(xz).b.greaterThan(0.5)), float(MOWN), c);
  }

  /** x: metres from fresh water, y: 1 where nothing is built. */
  private factsNode(xz: N): N {
    return texture(this.facts, xz.sub(vec2(this.x0, this.z0)).div(this.half * 2)).level(0);
  }

  siteNode(xz: N): { water: N; free: N } {
    const f = this.factsNode(xz).toVar();
    return { water: f.r.mul(IN + OUT).sub(IN), free: f.g };
  }

  colourNode(xz: N): N {
    return texture(this.cover, xz.sub(vec2(this.x0, this.z0)).div(this.half * 2)).level(0).rgb;
  }

  /** Height, and which way is up. */
  groundNode(xz: N): { y: N; up: N } {
    const c = this.ring.ring.cell, n = this.ring.ring.height.n;
    const f = clamp(xz.sub(vec2(this.x0, this.z0)).div(c).sub(0.5), 0, n - 1.001).toVar(), i = ivec2(floor(f)).toVar(), t = fract(f).toVar();
    const at = (a: number, b: number) => textureLoad(this.ring.heightTex, i.add(ivec2(a, b)), int(0)).r.toVar();
    const p = at(0, 0), q = at(1, 0), r = at(0, 1), s = at(1, 1);
    return {
      y: mix(mix(p, q, t.x), mix(r, s, t.x), t.y),
      up: normalize(vec3(mix(p.sub(q), r.sub(s), t.y), c, mix(p.sub(r), q.sub(s), t.x))),
    };
  }
}
