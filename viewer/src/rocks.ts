// Loose rock: what cliffs have shed at their foot, what lies in the surf, what breaks through thin ground, and the round
// boulders of a river. Where it lies is worked out from the shape of the land, since nobody has mapped single rocks.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, clamp, cos, dFdx, dFdy, dot, float, floor, int, ivec2, length, max, mix, normalize, oneMinus, positionWorld, property, select, sin, smoothstep, step, texture, textureLoad,
  transformNormalToView, varyingProperty, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import { coat, type Coat } from './coat';
import type { Grain } from './grain';
import type { WorldDoc } from './load';
import { mulberry, noiseTexture } from './noise';
import { GRASS, GRAVEL, OPEN, ROCK, SAND, SCRUB, SOIL, type PlantGround } from './plant-ground';
import { ASPHALT, PAVING } from './roads';
import type { Plants } from './plants';
import { sampleLayer, type Layers } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const FOREST = 2, SNOW = 9, BED = 11;
const SHAPES = 10, ROUND = 3; // ways a rock was broken; the last few are worn round by water
const FACTS = 12; // numbers a rock: x y z size, spin squash lean which, colour, how high it is wet
const CLEAR = 2.2; // metres left open where the photographer stood
/** Sizes are sown apart, so that only the big ones are ever looked for far away: metres from and to, side of a plot, reach. */
const TIERS = [
  { from: 0.16, to: 0.45, plot: 8, reach: 55, per: 2.6 },
  { from: 0.45, to: 1.3, plot: 24, reach: 170, per: 0.34 },
  { from: 1.3, to: 5.5, plot: 64, reach: 700, per: 0.034 },
  { from: 0.055, to: 0.16, plot: 4, reach: 15, per: 46 }, // what a river bar is paved with, for whoever stands on it
] as const;
const PEBBLES = 3;
/** Blocks of a breakwater, by tier: how far apart, how broad, and how far up they sit. A square of its plan is HEAP across (photocopy/armour.py). */
const BLOCKS: ({ apart: number; from: number; to: number; up: number } | null)[] = [{ apart: 0.8, from: 0.25, to: 0.5, up: 0.2 }, { apart: 1, from: 0.7, to: 1.25, up: 0.18 }, { apart: 2, from: 1.15, to: 1.8, up: 0.16 }, null];
const HEAP = 4;
const square = (a: number, b: number): number => (a + 32768) * 65536 + b + 32768;
const STEEPEST = 2.4; // the slope of the size curve: for each rock twice as wide, five half as wide
/** Finer to coarser: how finely a ball is cut, how tall on screen it must be, and how many may be drawn. */
const LEVELS = [{ cut: 9, px: 190, most: 30, shade: true }, { cut: 3, px: 40, most: 320, shade: true }, { cut: 2, px: 14, most: 1000, shade: true }, { cut: 1, px: 5, most: 2400, shade: true }, { cut: 0, px: 2, most: 3200, shade: false }];
const SMALL = [{ cut: 3, px: 60, most: 200, shade: true }, { cut: 2, px: 22, most: 900, shade: false }, { cut: 1, px: 8, most: 4500, shade: false }, { cut: 0, px: 3, most: 5000, shade: false }];
/** The small and the large are counted apart, so that a carpet of the one never crowds out the other. */
interface Lot {
  levels: typeof LEVELS; tiers: number[]; heaps: Heap[];
  /** how much taller than usual a rock must stand on screen to be drawn, so that a scree costs no more than a beach */
  strain: number;
}

/** Eight steps round a stone, most of the way to its edge: on a slope it is the lower edge that shows whether it lies or floats. */
const ROUND_ABOUT = Array.from({ length: 16 }, (_, i) => (i & 1 ? Math.sin : Math.cos)((i >> 1) * 0.7854) * 0.42);
const GREY = [1.08, 1, 0.86];
/** The usual colour of the rock a country is made of (linear), where its geology is known; and where its walls were photographed, theirs, a little paler as a clean break is; or that of its walls as they are drawn. */
export function usualRock(doc: WorldDoc): readonly number[] | null {
  const wall = doc.cliffs?.stone?.mean;
  if (wall) return wall.map((c) => Math.min(0.75, c * 1.3));
  const face = doc.cliffs?.shown; // (what has lain there for a hundred years has the weather of the wall on it, not the colour of a clean break)
  // (a wall is seen half in its own shade. What lies in the open is rained on, bleached and dusty: but for lava, no dry stone is as dark as that)
  if (face) { const up = molten(doc) ? 1 : Math.max(1, 0.17 / Math.max(0.02, face[0] * 0.3 + face[1] * 0.6 + face[2] * 0.1)); return face.map((c) => c * up); }
  return doc.materials?.list.find((q) => q.id === doc.cliffs?.kind)?.colour ?? null;
}
/** Whether that rock was once lava. */
export const molten = (doc: WorldDoc): boolean => ['basalt', 'lava', 'andesite', 'columnar-basalt', 'dolerite'].includes(doc.cliffs?.kind ?? '');
/** A river's stones come from everywhere up the valley, and most of that is the valley's own rock; dry, they are dusted paler than a clean break of it. */
export const gathered = (any: number, rock: number): number => any ** 0.08 * Math.min(1, rock * 1.15) ** 0.92;
/** A river's worth of stone colours, the same as the gravel's: most are grey, some warm, a few pale or rusty. */
const DYES = [[1, 1, 1.02], [0.8, 0.82, 0.86], [1.1, 1, 0.86], [1.55, 1.5, 1.42], [1.05, 0.78, 0.62], [0.62, 0.63, 0.66], [0.95, 1, 0.92]], SHARE = [0.34, 0.54, 0.74, 0.81, 0.88, 0.95, 1];
/**
 * The widest stone that a river has brought here, in metres, from how fast it runs on an ordinary day. In flood it runs about 1.7
 * times that, and a current of v metres a second rolls stones of (v / 0.18) ** 2.05 millimetres (Costa 1983, from floods and the
 * stones they moved): a valley river carries cobbles, only a torrent carries what one could not lift.
 */
export const carried = (runs: number): number => Math.min(5.5, ((runs * 1.7) / 0.18) ** 2.05 / 1000);
const pick = (r: number): number => SHARE.findIndex((s) => r <= s);

/** One broken rock as the space inside a dozen planes. Two of them that are a pair stand for a joint in the stone. */
interface Break { n: THREE.Vector3[]; d: number[]; sharp: number }

function breaks(k: number): Break {
  const r = mulberry(911 + k * 37), worn = k >= SHAPES - ROUND, n: THREE.Vector3[] = [], d: number[] = [];
  const any = () => new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
  const turn = new THREE.Quaternion().setFromAxisAngle(any(), r() * (worn ? 0.2 : 0.5));
  // stone parts along three sets of joints that stand about square to one another
  for (const [x, y, z, a] of [[1, 0, 0, 1], [0, 1, 0, 0.62 + r() * 0.3], [0, 0, 1, 0.7 + r() * 0.35]]) for (const s of [-1, 1]) {
    n.push(new THREE.Vector3(x * s, y * s, z * s).add(any().multiplyScalar(worn ? 0.35 : 0.22)).normalize().applyQuaternion(turn));
    d.push(a * (0.82 + r() * 0.2));
  }
  for (let i = 0; i < (worn ? 3 : 7); i++) { n.push(any()); d.push(0.80 + r() * 0.28); } // and corners get knocked off
  return { n, d, sharp: worn ? 2.5 + r() * 0.5 : 15 + r() * 14 };
}

/** How far out a rock reaches in the direction q, and which way its skin faces there. */
function skin(b: Break, q: THREE.Vector3, normal: THREE.Vector3): number {
  let sum = 0;
  normal.set(0, 0, 0);
  for (let i = 0; i < b.n.length; i++) {
    const c = q.dot(b.n[i]) / b.d[i];
    if (c <= 0) continue;
    const w = c ** (b.sharp - 1);
    sum += w * c;
    normal.addScaledVector(b.n[i], w / b.d[i]);
  }
  normal.normalize();
  return sum ** (-1 / b.sharp);
}

/** The places round a ball, each once, and what of it can ever be seen. */
function ball(cut: number): { v: THREE.Vector3[]; idx: number[] } {
  const src = new THREE.IcosahedronGeometry(1, cut).getAttribute('position'), key = new Map<string, number>(), v: THREE.Vector3[] = [], idx: number[] = [];
  for (let i = 0; i < src.count; i++) {
    const q = new THREE.Vector3().fromBufferAttribute(src, i).normalize(), k = `${q.x.toFixed(4)},${q.y.toFixed(4)},${q.z.toFixed(4)}`;
    if (!key.has(k)) { key.set(k, v.length); v.push(q); }
    idx.push(key.get(k)!);
  }
  // little more than the cap of it shows, so that is where most of the places go: cut evenly, a cap has one ring of them and is a pyramid
  for (const q of v) {
    const a = Math.acos(Math.max(-1, Math.min(1, q.y))), b = a * (0.45 + (0.55 * a) / Math.PI), out = Math.hypot(q.x, q.z) || 1;
    q.set((q.x / out) * Math.sin(b), Math.cos(b), (q.z / out) * Math.sin(b));
  }
  // the underside lies in the ground, whichever way the rock is tipped
  const seen: number[] = [];
  for (let i = 0; i < idx.length; i += 3) if (Math.max(v[idx[i]].y, v[idx[i + 1]].y, v[idx[i + 2]].y) > -0.55) seen.push(idx[i], idx[i + 1], idx[i + 2]);
  return { v, idx: seen };
}

/** One draw: rocks of every shape at one fineness. A texture holds the shapes, a row for places and a row for normals each. */
class Heap {
  readonly mesh: THREE.Mesh;
  readonly triangles: number;
  readonly facts: Float32Array[];
  n = 0;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly at: THREE.InstancedBufferAttribute[];

  constructor(cut: number, readonly most: number, shade: boolean, shapes: Break[], skinOf: (t: THREE.DataTexture) => THREE.Material) {
    const { v, idx } = ball(cut), w = v.length, tex = new Float32Array(w * SHAPES * 2 * 4), nor = new THREE.Vector3();
    shapes.forEach((b, s) => {
      const r = mulberry(s * 71 + 5), waves = Array.from({ length: 5 }, (_, i) => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), f: 3 + i * 2.6, a: r() * 6.28 }));
      v.forEach((q, i) => {
        const d = skin(b, q, nor) * (1 + waves.reduce((t, o) => t + (Math.sin(q.dot(o.d) * o.f + o.a) * 0.035) / (1 + o.f * 0.12), 0));
        tex.set([q.x * d, q.y * d, q.z * d, 0], (s * 2 * w + i) * 4);
        tex.set([nor.x, nor.y, nor.z, 0], ((s * 2 + 1) * w + i) * 4);
      });
    });
    const t = new THREE.DataTexture(tex, w, SHAPES * 2, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    this.geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: w * 3 }, (_, i) => (i % 3 ? 0 : i / 3)), 3));
    this.geo.setIndex(idx);
    this.at = ['rockA', 'rockB', 'rockC'].map((k) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(k, a);
      return a;
    });
    this.facts = this.at.map((a) => a.array as Float32Array);
    this.geo.instanceCount = 0;
    this.triangles = idx.length / 3;
    this.mesh = new THREE.Mesh(this.geo, skinOf(t));
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.castShadow = shade;
    this.mesh.receiveShadow = true;
  }

  show(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); if (this.n) a.needsUpdate = true; }
  }
}

/** Where rock comes to rest, on squares of four metres. */
class Fall {
  static readonly CELL = 4;
  readonly n: number;
  /** how thickly it lies, 0 to 1 */
  readonly thick: Float32Array;
  /** the square of cliff it came off, whose colour it keeps */
  readonly off: Int32Array;

  constructor(readonly g: PlantGround, sea: number) {
    const C = Fall.CELL, n = (this.n = Math.floor((g.half * 2) / C)), h = new Float32Array(n * n);
    const X = (i: number) => g.x0 + (i + 0.5) * C, Z = (j: number) => g.z0 + (j + 0.5) * C;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = g.height(X(i), Z(j));
    const at = (i: number, j: number) => h[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
    const heap = new Float32Array(n * n);
    this.thick = new Float32Array(n * n);
    this.off = new Int32Array(n * n).fill(-1);
    const best = new Float32Array(n * n);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i, gx = (at(i + 1, j) - at(i - 1, j)) / (2 * C), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * C), steep = Math.hypot(gx, gz), c = g.classAt(X(i), Z(j));
      if (steep < 0.85 || g.built(X(i), Z(j))) continue;
      const sheds = Math.min(1, (steep - 0.85) / 0.7) * (c === ROCK ? 1 : c === GRAVEL || c === SOIL || c === SCRUB || c === SAND ? 0.45 : 0.15);
      // roll one down the way water would run, until the ground is too flat to carry it
      let x = i, z = j, go = 0;
      for (let s = 0; s < 40; s++) {
        const a = Math.round(x), b = Math.round(z);
        if (a < 1 || b < 1 || a >= n - 1 || b >= n - 1) break;
        const dx = (at(a + 1, b) - at(a - 1, b)) / (2 * C), dz = (at(a, b + 1) - at(a, b - 1)) / (2 * C), t = Math.hypot(dx, dz), q = b * n + a;
        go = Math.min(1, go * 0.86 + Math.max(0, t - 0.55) * 0.6);
        if (h[q] < sea - 2.5) break;
        if (t < 0.95) { const w = sheds * go * (1 - t * 0.6); heap[q] += w; if (w > best[q]) { best[q] = w; this.off[q] = k; } }
        if (go < 0.04 && s > 2) break;
        const L = t || 1;
        x -= dx / L; z -= dz / L;
      }
    }
    // it spreads a little to either side
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i, v = (heap[k] * 2 + heap[k - 1] + heap[k + 1] + heap[k - n] + heap[k + n]) / 6;
      this.thick[k] = 1 - Math.exp(-v * 0.8);
      if (this.off[k] < 0) for (const m of [k - 1, k + 1, k - n, k + n]) if (this.off[m] >= 0) { this.off[k] = this.off[m]; break; }
    }
  }

  cell(x: number, z: number): number {
    const i = Math.floor((x - this.g.x0) / Fall.CELL), j = Math.floor((z - this.g.z0) / Fall.CELL);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }
  middle(k: number): [number, number] { return [this.g.x0 + ((k % this.n) + 0.5) * Fall.CELL, this.g.z0 + (Math.floor(k / this.n) + 0.5) * Fall.CELL]; }
}

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const cellHash = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 982451653); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise over the ground, 0 to 1. */
function drifts(x: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  return (cellHash(i, j, s) * (1 - u) + cellHash(i + 1, j, s) * u) * (1 - v) + (cellHash(i, j + 1, s) * (1 - u) + cellHash(i + 1, j + 1, s) * u) * v;
}

/** What breaks through the ground by itself, by the kind of country: rocks where the map says rock, scrub, grass and wood. */
const BARE: Record<string, readonly [number, number, number, number]> = {
  mediterranean: [1, 0.55, 0.06, 0.05], alpine: [1, 0.35, 0.10, 0.06], desert: [1, 0.22, 0.05, 0], steppe: [0.8, 0.03, 0.004, 0.01],
  boreal: [0.9, 0.16, 0.02, 0.06], heath: [0.9, 0.10, 0.02, 0.02], temperate: [0.8, 0.03, 0.002, 0.02], tropic: [0.7, 0.04, 0.003, 0.02],
};
/** How green the top of a rock grows. */
const MOSS: Record<string, number> = { temperate: 0.55, boreal: 0.6, tropic: 0.6, heath: 0.4, alpine: 0.2 };

export class Rocks {
  readonly group = new THREE.Group();
  private ground!: PlantGround;
  private fall!: Fall;
  private sea = -1e9;
  private bare = BARE.temperate;
  private readonly lots: Lot[] = [{ levels: LEVELS, tiers: [2, 1, 0], heaps: [], strain: 1 }, { levels: SMALL, tiers: [PEBBLES], heaps: [], strain: 1 }];
  private readonly armour = new Set<number>();
  private readonly plots: Map<number, Float32Array>[] = TIERS.map(() => new Map());
  private readonly last = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(9, 0, 0, 0), fov: 0 };
  private readonly view = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly round = new THREE.Sphere();
  private readonly tint = new THREE.Color();
  /** the usual colour of the rock that the country is made of, where that is known */
  private kind: readonly number[] | null = null;
  /** the feet of waterfalls: what the water has pulled down lies round the pool it dug */
  private feet: { x: number; z: number; way: number[]; half: number; dug: number; in: number; out: number; much: number }[] = [];

  static load(doc: WorldDoc, plants: Plants, layers: Layers, grain: Grain | null = null, growth: Grain | null = null): Rocks {
    const R = new Rocks(), ground = plants['ground'] as PlantGround | undefined;
    if (!ground) return R;
    R.ground = ground;
    R.sea = doc.ocean ? doc.ocean.level : -1e9;
    for (let i = 0; i < (doc.armour?.length ?? 0); i += 2) R.armour.add(square(doc.armour![i], doc.armour![i + 1]));
    R.bare = BARE[doc.plants?.kind ?? ''] ?? BARE.temperate;
    R.kind = usualRock(doc);
    R.fall = new Fall(ground, R.sea);
    R.feet = ((doc.water as { falls?: { each: { foot: number[]; way: number[]; high: number; wide: number }[] } } | undefined)?.falls?.each ?? []).map((f) => {
      // where the river tumbles on from there it is among blocks; one that comes out on a plain has long buried its own in gravel
      let low = f.foot[1];
      for (let i = 0; i < 24; i++) low = Math.min(low, ground.height(f.foot[0] + Math.cos(i * 0.2618) * 90, f.foot[2] + Math.sin(i * 0.2618) * 90));
      return { x: f.foot[0], z: f.foot[2], way: f.way, half: f.wide * 0.5 + 1.5 + f.high * 0.01, dug: f.high * 0.16, in: f.wide * 0.55, out: f.wide * 0.5 + f.high * 0.45 + 14, much: 0.12 + 0.88 * smooth(2.5, 10, f.foot[1] - low) };
    });
    const shapes = Array.from({ length: SHAPES }, (_, i) => breaks(i));
    for (const lot of R.lots) for (const l of lot.levels) {
      const h = new Heap(l.cut, l.most, l.shade, shapes, (t) => R.skin(t, layers, MOSS[doc.plants?.kind ?? ''] ?? 0, grain, growth && doc.cliffs?.coat && !doc.cliffs.coat.painted ? { low: doc.cliffs.coat.colours[0], at: (p, n, face, ...a) => coat(doc.cliffs!.coat!, growth, p, n, face, {}, ...a) } : null));
      lot.heaps.push(h);
      R.group.add(h.mesh);
    }
    return R;
  }

  /** Is this a breakwater, all of blocks that people brought? */
  private heaped(x: number, z: number): boolean { return this.armour.size > 0 && this.armour.has(square(Math.floor(x / HEAP), Math.floor(z / HEAP))) && this.ground.classAt(x, z) === GRAVEL; }
  /** Is there made ground at the water's edge about here? */
  private paved(x: number, z: number): boolean {
    let n = 0;
    for (let i = 0; i < 12; i++) { const r = 9 + 9 * (i % 3), a = i * 2.4, c = this.ground.classAt(x + Math.cos(a) * r, z + Math.sin(a) * r); if (c === PAVING || c === ASPHALT) n++; }
    return n > 1;
  }
  /** Is this a road's shoulder, which its builders cleared and graders still scrape? */
  private wayside(x: number, z: number): boolean {
    for (let i = 0; i < 12; i++) { const r = 1.5 * (1 + (i % 3)), a = i * 1.832; if (this.ground.classAt(x + Math.cos(a) * r, z + Math.sin(a) * r) === ASPHALT) return true; }
    return false;
  }
  /** Does the rock come up, or the ground break off, within a stone's roll of here? */
  private craggy(x: number, z: number): boolean {
    for (let i = 0; i < 12; i++) { const r = 12 + 14 * (i % 3), a = i * 2.4, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (this.ground.classAt(u, v) === ROCK || this.ground.slope(u, v) > 0.6) return true; }
    return false;
  }
  /** Is this at the wall a fall comes down, to one side of it? The current leaves there what breaks off above, however long ago it carried the rest away. */
  private beside(f: Rocks['feet'][number], x: number, z: number): boolean {
    const u = x - f.x, v = z - f.z, on = u * f.way[0] + v * f.way[1];
    return on < f.dug * 0.6 && Math.abs(u * f.way[1] - v * f.way[0]) > f.half;
  }
  /** How many of the most that ever lie here lie at xz, whether a river brought them or only rounded them, and how deep they sit. */
  private lies(x: number, z: number, tier: number): { much: number; worn: boolean; round: boolean; deep: number; fell: boolean; most: number } | null {
    const g = this.ground, c = g.classAt(x, z), y = g.height(x, z);
    if (c < 0 || c === ASPHALT || c === PAVING || (tier === PEBBLES && c !== SAND) || g.built(x, z) || y < g.shoreline(x, z) - 1.4) return null;
    const k = this.fall.cell(x, z), fell = k < 0 ? 0 : this.fall.thick[k], w = g.nearWater(x, z), slope = g.slope(x, z), salt = y - this.sea;
    if (this.heaped(x, z)) return null; // `guard` lays these
    for (const f of this.feet) if (w < 0 && Math.hypot(x - f.x, z - f.z) < f.in + f.dug && !(w > -3 && this.beside(f, x, z))) return null; // where a fall strikes it has dug its pool deeper than any block stands
    const river = salt > 0.4 && (c === GRAVEL ? g.bar(x, z) : w < 45 && g.runs(x, z) > 0.12);
    if (w < 8 && (g.quay(x, z) || this.paved(x, z))) return null; // between a town's quays the river has been cleared for boats
    if (salt < -3 || (salt > 0.4 && w < (river ? -9 : -0.5) && fell < 0.1)) return null;
    let much = 0, deep = 0.28, worn = false, most = 9;
    if (c === ROCK || c === GRAVEL || c === SOIL || c === SCRUB || c === GRASS || c === FOREST || c === SAND || c === SNOW || c === BED) much = c === SAND ? fell * smooth(0.35, 0.9, fell) * 0.5 : fell * (c === FOREST || c === GRASS ? 0.6 : 1);
    if (c === SAND && salt < 9) much *= 0.02 + 0.4 * smooth(0.88, 1, fell); // the sea clears a beach, or buries what fell on it, but for the foot of the cliff
    const byFall = much;
    // nothing breaks through a wall, whose own rock stands before the ground here
    if (slope < 1.1 && Math.max(g.slope(x + 2.5, z), g.slope(x - 2.5, z), g.slope(x, z + 2.5), g.slope(x, z - 2.5)) < 1.6) {
      // country rock shows in clusters: a ledge here, clean ground there
      const own = c === ROCK ? this.bare[0] : c === SCRUB ? this.bare[1] : c === GRASS ? this.bare[2] : c === FOREST ? this.bare[3] : 0;
      const d = drifts(x / 27, z / 27, 5) * 0.6 + drifts(x / 9, z / 9, 9) * 0.4;
      // a block as big as a car stands where the ground is broken; out on level brush or meadow there is next to never one
      const lone = tier === 2 && c !== ROCK && slope < 0.18 && !this.craggy(x, z) ? 0.04 : 1;
      const show = own * lone * (0.10 + 1.3 * smooth(0.46, 0.72, d)) * 0.42;
      if (show > much && !(c !== ROCK && this.wayside(x, z))) { much = show; deep = 0.33; }
    }
    // stones on a slope no river could lay them on came down it: broken ones of every size, thicker in some streaks than in others, and the largest at the foot
    if (c === GRAVEL && !river && slope > 0.35 && tier !== PEBBLES && !this.wayside(x, z)) {
      const strewn = smooth(0.35, 0.55, slope) * smooth(1.5, 1.1, slope) * (0.16 + 0.5 * smooth(0.40, 0.70, drifts(x / 9, z / 9, 9) * 0.6 + drifts(x / 3.5, z / 3.5, 4) * 0.4));
      if (strewn > much) { much = strewn; deep = 0.36; }
    }
    for (const f of this.feet) {
      const d = Math.hypot(x - f.x, z - f.z);
      if (d > f.out || tier === PEBBLES || slope > 1.3) continue;
      const lay = smooth(f.out, f.out * 0.7, d) * smooth(f.in * 0.6, f.in, d) * (w < 0 ? smooth(-7, -1.5, w) * 0.8 : 1 - 0.75 * smooth(3, 22, w)) * (0.35 + 0.9 * drifts(x / 9, z / 9, 6)) * (this.beside(f, x, z) ? Math.max(f.much, 0.5) : f.much);
      if (lay > much) { much = Math.min(1, lay); deep = 0.36; worn = false; }
    }
    if (river && much < 0.3) {
      // floods sort a river's stones: cobbles all over the bars in streaks, thinning up the bank and out into the current,
      // and as big as the current can roll them: a slow river has gravel, a torrent has boulders
      const push = smooth(1.1, 2.6, g.runs(x, z));
      const near = w < 0 ? smooth(-9, -1, w) * 0.7 : 1 - smooth(4, 45, w) * 0.8, streak = drifts(x / 11, z / 11, 3) * 0.6 + drifts(x / 4, z / 4, 8) * 0.4;
      const bed = c === GRAVEL || c === SAND || c === BED ? 1 : c === SOIL ? 0.5 : w < 5 ? 0.3 : 0, lay = bed * near * (tier === PEBBLES ? 0.35 + 0.65 * smooth(0.30, 0.55, streak) : tier === 0 ? (c === GRAVEL ? 0.02 + 0.22 * smooth(0.55, 0.78, streak) : 0.16 + 0.8 * smooth(0.40, 0.70, streak)) : tier === 1 ? push * (0.05 + 0.4 * smooth(0.52, 0.75, streak)) : push * 0.12);
      if (lay > much || tier === PEBBLES) { much = lay; worn = true; deep = 0.24 + 0.15 * drifts(x * 7, z * 7, 4); most = Math.max(0.2, carried(g.runs(x, z))); }
    }
    // along a rocky coast the sea has piled up what it could not carry off
    if (salt > -2 && salt < 2.4 && (c === ROCK || c === GRAVEL) && much < 0.5) much = Math.max(much, 0.5 * smooth(0.42, 0.62, drifts(x / 17, z / 17, 21)));
    if (tier === PEBBLES && !worn) return null;
    // what fell into a river is still the bank's own stone, but the water has had the corners off it, and a bank of earth
    // holds no blocks: the most it lets go is a boulder that some older flood left in it
    const washed = !worn && salt > 0.4 && w < 1.5 && g.runs(x, z) > 0.12;
    if (washed && k >= 0 && this.fall.off[k] >= 0) { const from = g.classAt(...this.fall.middle(this.fall.off[k])); if (from === GRAVEL || from === SOIL || from === SAND) most = Math.max(0.3, Math.min(0.9, carried(g.runs(x, z)))); }
    return much > 0.002 ? { much, worn, round: worn || washed, deep, fell: byFall >= much && byFall > 0.02, most } : null;
  }

  /**
   * Whether a stone of a river's is one it never rolled far. What a cliff or a fall let go beside the water still has its corners
   * some hundreds of metres on, and the largest of any river only shift a little in the worst floods.
   */
  private unrolled(x: number, z: number, size: number, any: number): boolean {
    if (size > 0.3 && this.feet.some((f) => Math.hypot(x - f.x, z - f.z) < 350)) return any > 0.12;
    return any < 0.7 * smooth(0.8, 2, size);
  }

  /** The quarried blocks of a breakwater: side by side, broken and not rounded, all of one grey, dark and green where the tide comes. */
  private guard(t: number, x0: number, z0: number, r: () => number, out: number[]): void {
    const G = BLOCKS[t], g = this.ground, plot = TIERS[t].plot;
    if (!G || !this.armour.size) return;
    for (let b = Math.floor(z0 / HEAP); b * HEAP < z0 + plot; b++) for (let a = Math.floor(x0 / HEAP); a * HEAP < x0 + plot; a++) {
      if (!this.armour.has(square(a, b))) continue;
      const n = Math.round(HEAP / G.apart);
      for (let k = 0; k < n * n; k++) {
        const x = (a + ((k % n) + 0.15 + r() * 0.7) / n) * HEAP, z = (b + (Math.floor(k / n) + 0.15 + r() * 0.7) / n) * HEAP, size = G.from + (G.to - G.from) * r() ** 1.6;
        const spin = r() * 6.283, flat = 0.75 + r() * 0.35, lean = r() * 6.283, which = r(), grey = 0.13 + 0.12 * r(), warm = r(), y = g.height(x, z);
        if (x < x0 || z < z0 || x >= x0 + plot || z >= z0 + plot || y < this.sea - 1.6 || !this.heaped(x, z) || g.built(x, z) || Math.hypot(x, z) < CLEAR + size * 1.6) continue;
        const weed = 1 - smooth(0.5, 1.3, y - this.sea + 0.3 * which), tint = grey * (1 - 0.45 * weed);
        out.push(x, y + size * G.up * flat, z, size * 0.5, spin, flat, lean, Math.floor(which * (SHAPES - ROUND)), tint * (1.02 + 0.10 * warm - 0.08 * weed), tint, tint * (0.95 - 0.12 * warm - 0.22 * weed), Math.max(g.shoreline(x, z), this.sea + 0.7));
      }
    }
  }

  private sow(t: number, i: number, j: number): Float32Array {
    const T = TIERS[t], g = this.ground, x0 = g.x0 + i * T.plot, z0 = g.z0 + j * T.plot, r = mulberry((i * 73856093) ^ (j * 19349663) ^ ((t + 1) * 83492791)), out: number[] = [];
    const n = Math.floor(T.per * T.plot * T.plot + r());
    for (let q = 0; q < n; q++) {
      const x = x0 + r() * T.plot, z = z0 + r() * T.plot, roll = r(), u = r(), spin = r() * 6.283, flat = 0.78 + r() * 0.4, which = r(), tone = r(), lean = r() * 6.283;
      const lie = this.lies(x, z, t);
      if (!lie || roll > lie.much) continue;
      const size = (T.from ** -STEEPEST + u * (T.to ** -STEEPEST - T.from ** -STEEPEST)) ** (-1 / STEEPEST);
      const near = lie.round && this.unrolled(x, z, size, (tone * 7.3 + which) % 1), round = lie.round && !near, worn = lie.worn && !near;
      const flatness = round ? 0.5 + (flat - 0.78) * 0.9 + 0.2 * smooth(0.4, 1.5, size) : flat; // a river rolls its stones flat, and lays them down that way
      if (size > lie.most) continue;
      // nothing guessed may stand in front of what the photo looks at, nor on the photographer's toes
      if (Math.hypot(x, z) < CLEAR + size * 1.6 || (size > 0.35 && g.mark(x, z) === OPEN)) continue;
      // it lies on its lowest side, so that no edge hangs in the air
      let low = g.height(x, z);
      for (let k = 0; k < 8; k++) low = Math.min(low, g.height(x + ROUND_ABOUT[k * 2] * size, z + ROUND_ABOUT[k * 2 + 1] * size));
      const y = low + size * (0.36 - lie.deep) * flatness;
      const k = this.fall.cell(x, z), from = lie.fell && k >= 0 && this.fall.off[k] >= 0 ? this.fall.middle(this.fall.off[k]) : [x, z];
      g.seenAt(from[0], from[1], this.tint);
      // seen from above a steep face is mostly its own shade, so what fell off it is never as dark as that;
      // and where grass covers it the ground's colour is not the stone's: go most of the way to plain grey-buff of the same brightness
      const c = g.classAt(from[0], from[1]), seen = this.tint.r * 0.3 + this.tint.g * 0.6 + this.tint.b * 0.1, L = Math.min(0.42, Math.max(lie.fell ? 0.19 : 0.085, seen)), lift = Math.max(1, L / Math.max(seen, 0.02)), own = c === ROCK || c === GRAVEL || c === SAND ? 0.8 : 0.2, k0 = (0.72 + tone * 0.5) * (own > 0.5 ? 1 : Math.max(1, 0.17 / L));
      // a river has gathered its stones from everywhere, so they go by its own mix and not by the bank they lie on
      const dyed = DYES[worn ? pick(tone) : 0], K = this.kind, pale = worn ? (K ? gathered(0.30, K[1]) : Math.max(L, 0.27) * 1.12) : L, keep = worn ? 0.25 : own, hue = worn ? 0.82 + which * 0.36 : k0;
      // what broke off a cliff is the cliff's own rock: its usual colour, with a little of what is seen from above, be that lichen, dust or shade
      const mixed = (v: number, i: number) => (K && !worn ? K[i] ** 0.88 * Math.max(v * lift, 0.03) ** 0.12 * (0.78 + tone * 0.44) : (v * lift * keep + pale * (K ? K[i] / K[1] : GREY[i]) * (1 - keep)) * hue * (worn ? dyed[i] ** (K || size > 0.3 ? 0.45 : 1) : 1));
      const wet = Math.max(g.shoreline(x, z), this.sea > -1e8 && g.height(x, z) < this.sea + 4 ? this.sea + 0.7 : -1e9);
      const shape = round ? SHAPES - 1 - Math.floor(which * ROUND) : Math.floor(which * (SHAPES - ROUND));
      out.push(x, y, z, size * 0.5, spin, flatness, lean, shape + (g.classAt(x, z) === SNOW ? 0.5 : 0), mixed(this.tint.r, 0), mixed(this.tint.g, 1), mixed(this.tint.b, 2), wet);
    }
    this.guard(t, x0, z0, r, out);
    return Float32Array.from(out);
  }

  private skin(shapes: THREE.DataTexture, L: Layers, moss: number, grain: Grain | null, grows: { low: [number, number, number]; at: (p: N, n: N, face: N, open: N, dx: N, dy: N, foot: N) => Coat } | null): THREE.MeshStandardNodeMaterial {
    const m = solid(new THREE.MeshStandardNodeMaterial()), own = property('vec3', 'rockN'), rough = property('float', 'rockR'), shut = property('float', 'rockAo');
    const vNor = varyingProperty('vec3', 'vLooseNor') as N, vCol = varyingProperty('vec4', 'vLooseCol') as N, vFoot = varyingProperty('vec3', 'vLooseFoot') as N, vAt = varyingProperty('vec3', 'vLooseAt') as N, vWorn = varyingProperty('float', 'vLooseWorn') as N;
    m.positionNode = Fn(() => {
      const A = attribute('rockA', 'vec4') as N, B = attribute('rockB', 'vec4') as N, C = attribute('rockC', 'vec4') as N;
      const row = floor(B.w).mul(2).toVar(), i = (attribute('position', 'vec3') as N).x;
      const p0 = textureLoad(shapes, ivec2(int(i), int(row)), int(0)).xyz.toVar(), n0 = textureLoad(shapes, ivec2(int(i), int(row.add(1))), int(0)).xyz.toVar();
      const c = cos(B.x), s = sin(B.x), squash = vec3(1, B.y, float(2).sub(B.y)).toVar();
      // tipped over a little, then turned
      const t = sin(B.z).mul(0.22), ct = cos(t), st = sin(t);
      const turn = (q: N) => { const a = vec3(q.x.mul(ct).sub(q.y.mul(st)), q.x.mul(st).add(q.y.mul(ct)), q.z).toVar(); return vec3(a.x.mul(c).sub(a.z.mul(s)), a.y, a.x.mul(s).add(a.z.mul(c))); };
      const p = turn(p0.mul(squash)).mul(A.w).toVar(), w = A.xyz.add(p).toVar(), g = this.ground.groundNode(w.xz);
      vNor.assign(turn(n0.div(squash)));
      vCol.assign(vec4(C.rgb, B.w.sub(floor(B.w)).mul(2)));
      vWorn.assign(step(SHAPES - ROUND - 0.5, B.w));
      vFoot.assign(vec3(w.y.sub(g.y), A.w, C.w));
      // the grain goes with the stone, not with the land, or neighbours would share it
      vAt.assign(p.add(vec3(fractish(A.x), fractish(A.z), fractish(A.x.add(A.z))).mul(19)));
      return w;
    })();
    m.colorNode = Fn(() => {
      const n = normalize(vNor).toVar(), a = abs(n).toVar(), q = vAt.toVar(), dx = dFdx(q).toVar(), dy = dFdy(q).toVar();
      const side = a.x.greaterThan(a.y).and(a.x.greaterThan(a.z)), top = a.y.greaterThan(a.z);
      const flat = (v: N) => select(side, v.zy, select(top, v.xz, v.xy));
      const spread = float(1 / 2.3), uv = flat(q).mul(spread).toVar(), g1 = flat(dx).mul(spread).toVar(), g2 = flat(dy).mul(spread).toVar();
      const S = sampleLayer(L, uv, int(ROCK), [g1, g2]), F = sampleLayer(L, uv.mul(4.3), int(ROCK), [g1.mul(4.3), g2.mul(4.3)]);
      // what water has carried is rubbed smooth: it keeps its speckle and a vein or two, and none of the breaks
      const raw = oneMinus(vWorn.mul(0.82)).toVar(), rel = S.relief.xy.mul(0.55).add(F.relief.xy.mul(0.4)).mul(raw).toVar();
      const bump = select(side, vec3(0, rel.y, rel.x), select(top, vec3(rel.x, 0, rel.y), vec3(rel.x, rel.y, 0)));
      own.assign(normalize(n.add(bump)));
      const tint = mix(vec3(1), S.tint, raw.mul(0.85)).mul(mix(vec3(1), F.tint, raw.mul(0.5))).toVar(), open = float(1).toVar();
      // the rock the country is made of is known, down to its crystals: a block of it looks as its cliff does (grain.ts)
      if (grain) If(vWorn.lessThan(0.5), () => {
        const r = grain.lay({ p: q, n }, dx, dy, max(length(dx), length(dy)).toVar(), float(0), null);
        own.assign(normalize(n.sub(r.grad.sub(n.mul(dot(r.grad, n))))));
        tint.assign(r.tint);
        open.assign(r.open);
      });
      const near = texture(noiseTexture(), uv.mul(0.61)).toVar(), wide = texture(noiseTexture(), positionWorld.xz.div(3.7).add(positionWorld.y.div(5))).toVar();
      const col = vCol.rgb.mul(tint).mul(mix(float(0.86), float(1.14), near.r)).toVar();
      // beds in the stone, a hand apart and none too even
      const bed = sin(q.y.mul(13).add(near.g.mul(9)).add(wide.g.mul(11))).toVar();
      col.mulAssign(bed.mul(raw).mul(0.035).add(1));
      const speck = texture(noiseTexture(), uv.mul(9.7)).r.sub(0.5).add(texture(noiseTexture(), uv.mul(23)).b.sub(0.5)).toVar();
      col.mulAssign(speck.mul(vWorn).mul(0.30).add(1));
      col.mulAssign(smoothstep(0.985, 1, bed).mul(vWorn).mul(step(0.55, wide.r)).mul(0.5).add(1));
      // pale crusts on what faces the weather, and moss in the damp
      const up = smoothstep(0.1, 0.8, own.y).toVar(), lum = dot(col, vec3(0.3, 0.6, 0.1)).toVar();
      col.assign(mix(col, mix(col.div(max(lum, 0.004)), vec3(1.08, 1.06, 0.92), 0.5).mul(lum.mul(1.25)), smoothstep(0.58, 0.72, near.b).mul(up.mul(0.6).add(0.15))));
      if (!grows) col.assign(mix(col, vec3(0.055, 0.078, 0.022), smoothstep(0.62, 0.35, wide.g.add(near.b.mul(0.3)).sub(0.12)).mul(up).mul(moss)));
      else If(vWorn.lessThan(0.5), () => { // the moss of its cliff, where it rains enough for that
        const c = grows.at(q, own, n, open, dx, dy, max(length(dx), length(dy)).toVar());
        // sheep, frost and floods keep a loose stone barer than a wall, and what lies this low seldom dries out to yellow
        const on = c.on.mul(smoothstep(0.44, 0.60, wide.g.mul(0.55).add(near.b.mul(0.45)).add(n.y.mul(0.10)))).mul(smoothstep(0.05, 0.45, positionWorld.y.sub(vFoot.z))).toVar();
        col.assign(mix(col, mix(c.colour, vec3(...grows.low).mul(1.15), 0.55), on));
        own.assign(normalize(mix(own, normalize(n.sub(c.grad)), on)));
        open.assign(mix(open, open.mul(0.4).add(0.6).mul(c.open), on));
      });
      // earth is splashed on its foot, and the sea and the river darken it as high as they reach
      const above = vFoot.x.div(max(vFoot.y, 0.05)).toVar();
      col.assign(mix(this.ground.colourNode(positionWorld.xz).mul(0.9), col, smoothstep(-0.05, 0.32, above.add(near.r.mul(0.2)).sub(0.1)).mul(0.6).add(0.4)));
      // (surf throws itself up a shore; a river wets its stones a hand high and no more)
      const wet = smoothstep(mix(float(0.28), float(0.10), vWorn), mix(float(-0.12), float(-0.03), vWorn), positionWorld.y.sub(vFoot.z).add(wide.r.sub(0.5).mul(mix(float(0.35), float(0.06), vWorn)))).toVar();
      col.mulAssign(mix(float(1), float(0.42), wet));
      // what a river never leaves dry has a skin of brown weed
      col.mulAssign(mix(vec3(1), vec3(0.80, 0.78, 0.50), smoothstep(0.03, -0.10, positionWorld.y.sub(vFoot.z)).mul(vWorn).mul(near.b.mul(0.6).add(0.55)).min(1)));
      const snow = smoothstep(0.35, 0.65, own.y.add(near.r.sub(0.5).mul(0.3))).mul(vCol.w).mul(oneMinus(wet)).toVar();
      col.assign(mix(col, vec3(0.80, 0.82, 0.85), snow));
      own.assign(normalize(mix(own, vec3(0, 1, 0), snow.mul(0.5))));
      // a wet stone shines in the air; one under water does not, the light that would glance off it having gone the water's way
      rough.assign(mix(mix(mix(float(0.9), mix(float(0.34), float(0.62), vWorn), wet), float(1), smoothstep(0.02, -0.10, positionWorld.y.sub(vFoot.z))), float(0.8), snow));
      // little sky reaches the crease where it meets the ground
      // (the pits of the stone are dark, not its whole shaded side: that one is lit by the ground before it)
      shut.assign(smoothstep(-0.05, 0.4, above).mul(0.45).add(0.55).mul(clamp(S.tint.g.mul(0.5).add(0.5), 0.7, 1)).mul(mix(float(0.35), float(1), open)));
      return vec4(col, 1);
    })();
    m.normalNode = transformNormalToView(own);
    m.roughnessNode = rough;
    m.metalnessNode = float(0);
    m.aoNode = shut;
    return m;
  }

  update(camera: THREE.PerspectiveCamera, force = false): void {
    if (!this.lots[0].heaps.length) return;
    const e = camera.position, l = this.last;
    if (!force && l.p.distanceToSquared(e) < 0.25 && Math.abs(l.q.dot(camera.quaternion)) > 0.99995 && l.fov === camera.fov) return;
    l.p.copy(e); l.q.copy(camera.quaternion); l.fov = camera.fov;
    camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const px = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const lot of this.lots) {
      for (let i = 0; i < (force ? 5 : 1); i++) {
        const over = this.pile(lot, e, px, force), s = lot.strain;
        lot.strain = Math.min(12, Math.max(1, over > 1 ? s * Math.min(2, over ** 0.6 * 1.05) : over < 0.7 ? s * 0.93 : s));
        if (lot.strain === s) break;
        if (!force) { l.p.x = 1e9; break; } // settle over the next frames
        if (over <= 1) break;
      }
      for (const h of lot.heaps) h.show();
    }
  }

  /** Choose what to draw. Returns how many wanted drawing for each one there was room for. */
  private pile(lot: Lot, e: THREE.Vector3, px: number, force: boolean): number {
    const g = this.ground, H = lot.heaps, LEVELS = lot.levels, LAST = LEVELS.length - 1;
    let want = 0, sown = 0;
    for (const h of H) h.n = 0;
    for (const t of lot.tiers) {
      const T = TIERS[t], reach = Math.min(T.reach, (T.to * px) / (LEVELS[LAST].px * lot.strain)), side = Math.floor((g.half * 2) / T.plot), ci = Math.floor((e.x - g.x0) / T.plot), cj = Math.floor((e.z - g.z0) / T.plot), R = Math.ceil(reach / T.plot), plots = this.plots[t];
      for (let ring = 0; ring <= R; ring++) for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i += Math.abs(j) === ring || ring === 0 ? 1 : ring * 2) {
        const a = ci + i, b = cj + j;
        if (a < 0 || b < 0 || a >= side || b >= side) continue;
        const x = g.x0 + (a + 0.5) * T.plot, z = g.z0 + (b + 0.5) * T.plot, d = Math.hypot(x - e.x, z - e.z) - T.plot * 0.71;
        if (d > reach) continue;
        this.round.center.set(x, g.height(x, z), z);
        this.round.radius = T.plot * 1.3 + T.to; // room for a plot that hangs on a cliff
        if (d > T.to * 3 && !this.view.intersectsSphere(this.round)) continue;
        let p = plots.get(b * side + a);
        if (!p) {
          if (sown > 2500 && !force) { this.last.p.x = 1e9; continue; } // the rest next frame
          sown += T.per * T.plot * T.plot;
          plots.set(b * side + a, (p = this.sow(t, a, b)));
        }
        for (let q = 0; q < p.length; q += FACTS) {
          const L = Math.hypot(p[q] - e.x, p[q + 1] - e.y, p[q + 2] - e.z), size = p[q + 3], tall = (size * 2 * px) / Math.max(L, 0.3), least = LEVELS[LAST].px * lot.strain;
          if (tall < least || L > T.reach) continue;
          want++;
          let l = 0;
          while (l < LAST && tall <= LEVELS[l].px) l++;
          while (l <= LAST && H[l].n >= H[l].most) l++;
          if (l > LAST) continue;
          const h = H[l], n = h.n++ * 4, [A, B, C] = h.facts;
          for (let f = 0; f < 4; f++) { A[n + f] = p[q + f]; B[n + f] = p[q + 4 + f]; C[n + f] = p[q + 8 + f]; }
          // it grows out of the ground as one comes nearer, rather than popping up
          A[n + 3] = size * Math.min(1, (tall / least - 1) * 2.5, (T.reach - L) / (T.reach * 0.1));
        }
      }
      if (plots.size > 3000) plots.clear();
    }
    return want / LEVELS[LAST].most;
  }

  stats(): { drawn: number[]; triangles: number; strain: number } {
    const all = this.lots.flatMap((l) => l.heaps.map((h, i) => ({ h, two: l.levels[i].shade ? 2 : 1 })));
    return { drawn: all.map(({ h }) => h.n), triangles: all.reduce((s, { h, two }) => s + h.n * h.triangles * two, 0), strain: this.lots[0].strain };
  }
}

/** A number that differs from rock to rock, from where it lies. */
const fractish = (v: N): N => v.mul(0.731).sub(floor(v.mul(0.731)));
