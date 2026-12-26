// Animals. The builder names the kinds that live here (photocopy/life.py); this finds each a place to be and hands the
// graphics card one row of sixteen numbers apiece. Where they walk, graze, fly and bank after that is worked out in the
// vertex shader from those numbers and a clock (life-skin.ts), so a frame costs the processor next to nothing.
import { breath } from './breath';
import * as THREE from 'three/webgpu';
import { renderGroup, uniform } from './nodes';
import type { WorldDoc } from './load';
import { mulberry } from './noise';
import { BED, GRASS, GRAVEL, MOWN, ROCK, SAND, SCRUB, SOIL, type PlantGround } from './plant-ground';
import type { Plants } from './plants';
import { FINE, PLAIN, beastForm, growBeast, type C3, type Dress } from './life-shape';
import { FINE_BIRD, PLAIN_BIRD, birdForm, growBird } from './life-bird';
import { growFin, swims } from './life-fin';
import { Herd, type Marks } from './life-skin';
import { footing, footingNode } from './life-footing';
import { NEARBY, dressClose, loadSkin } from './life-near';
import type { Sky } from './sky';
import type { Terrain } from './terrain';
import type { Trees } from './trees';
import type { Water } from './water';

export interface Species {
  name: string; plan: 'bird' | 'beast'; form: string; /** metres: a bird bill to tail, a beast at the shoulder */ size: number; count: number;
  /** where it stands or floats: grass pasture common crag bare paving rock shore edge water sea tree; or air */
  on: string; dress: Record<string, C3>;
  air?: 'soar' | 'loop' | 'dart' | 'line' | null; rest?: number; /** how many of those that rest do so in a tree */ perch?: number; female?: Record<string, C3>;
  horns?: string; male?: { size: number; count: number; horns?: string }; marks?: Marks; /** out only at the edge of the trees */ shade?: boolean;
  /** the share of them that lie down, chewing */ lying?: number; /** the young of the year: how many, and their size beside the grown */ young?: { count: number; size: number };
  /** coats of other colours that run among them: what share, which */ coats?: [number, C3][];
}
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- a node, as the other materials have it
export interface LifeDoc { seed: number; species: Species[] }

const NUM = 16, CLEAR = 27; // numbers an animal; metres nobody comes nearer to where the photographer stood
const FIELD = 8, PAVING = 4, COBBLE = 12, ASPHALT = 3;
const MOST = { beast: [7, 32], bird: [8, 58] } as const; // how many at once, close up and far off
const CLOSE = { beast: 30, bird: 22 }; // pixels tall before the finer body is worth drawing
const BESIDE = { px: 170, most: 2 }, ALWAYS = { px: 70, most: 6 }; // and before a modelled one takes its place (life-near.ts), for those that have one; and with detailed animals asked for
const D = Math.PI / 180;

/** Where things may be, asked while placing. */
class Site {
  readonly eye = new THREE.Vector3();
  readonly look: number | null;
  readonly half: number;
  private readonly wood: Float32Array; // the top of what stands on each four metres, or nothing
  private readonly n: number;
  private readonly sea: number;
  /** how high the sea stands */
  get salt(): number { return this.sea; }
  /** how high grass grows on each class of ground, and how thick */
  private readonly sward: number[][];
  /** patches a herd or a flock already has: x, z, how wide */
  readonly taken: [number, number, number][] = [];
  /** trees about the eye a bird may sit on: x, z, how high their topmost twig is, half their width */
  readonly tops: [number, number, number, number][] = [];
  /** bushes about the eye: x, z, top, half their width, height */
  private readonly scrub: [number, number, number, number, number][];
  /** those of them that would hide the animal now being placed */
  private bushes: [number, number, number, number, number][];
  private tri: { p: Float32Array; i: ArrayLike<number> }[] = [];

  constructor(readonly ground: PlantGround, readonly terrain: Terrain, trees: Trees, private readonly water: Water, plants: Plants, doc: WorldDoc, /** how far a pavement or a road lies over the ground */ readonly step: (x: number, z: number) => number = () => 0) {
    const shot = doc.photos.find((p) => !p.old && Math.hypot(p.pose.position[0], p.pose.position[2]) < 60)?.pose;
    // with no photo, whoever comes is first set down at the best of the place's own views
    const first = shot ? undefined : doc.views?.[0], near = first && Math.max(Math.abs(first.x), Math.abs(first.z)) < ground.half * 0.7 ? first : undefined, x0 = near?.x ?? 0, z0 = near?.z ?? 0;
    this.eye.set(x0, terrain.height(x0, z0) + 1.6, z0);
    if (shot) this.eye.set(...shot.position);
    this.scrub = plants.thickets(x0, z0, 90);
    this.bushes = this.scrub.filter((b) => b[4] > 0.6);
    this.look = shot ? shot.yaw : near?.yaw ?? doc.look ?? null;
    const p = doc.photos[0];
    this.sward = (doc.plants?.sward ?? []) as number[][];
    this.sea = doc.ocean ? doc.ocean.level : -1e9;
    this.half = shot && p ? Math.atan(Math.tan((shot.vfov * D) / 2) * Math.min(1.8, p.width / p.height)) / D : 33;
    this.n = Math.ceil((ground.half * 2) / 4);
    this.wood = new Float32Array(this.n * this.n).fill(-1e9);
    const T = trees['data'] as Float32Array | undefined;
    if (T) for (let k = 0; k < trees.count * 12; k += 12) {
      const r = Math.abs(T[k + 4]) * 0.8, a = this.cell(T[k] - r), b = this.cell(T[k] + r), c = this.cell(T[k + 2] - r, 1), d = this.cell(T[k + 2] + r, 1), y = T[k + 1] + T[k + 3];
      if (T[k + 3] > 1.6 && Math.hypot(T[k] - x0, T[k + 2] - z0) < 110) this.tops.push([T[k], T[k + 2], y, r]);
      for (let j = Math.max(0, c); j <= Math.min(this.n - 1, d); j++) for (let i = Math.max(0, a); i <= Math.min(this.n - 1, b); i++) this.wood[j * this.n + i] = Math.max(this.wood[j * this.n + i], y);
    }
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      const x = ground.x0 + i * 4 + 2, z = ground.z0 + j * 4 + 2;
      if (ground.built(x, z)) this.wood[j * this.n + i] = Math.max(this.wood[j * this.n + i], ground.height(x, z) + 8);
    }
    for (const m of water.group.children as THREE.Mesh[]) if (m.frustumCulled && m.geometry.index) this.tri.push({ p: m.geometry.getAttribute('position').array as Float32Array, i: m.geometry.index.array });
    if (!shot) this.eye.y = Math.max(this.eye.y, (this.level(x0, z0) ?? -1e9) + 1.6); // a photo from a boat, or from a jetty nobody mapped
  }

  private cell(v: number, z = 0): number { return Math.floor((v - (z ? this.ground.z0 : this.ground.x0)) / 4); }
  /** The top of whatever is here: trees, houses or only ground. */
  top(x: number, z: number): number {
    const i = this.cell(x), j = this.cell(z, 1), g = this.terrain.height(x, z);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? g : Math.max(g, this.wood[j * this.n + i]);
  }
  open(x: number, z: number): boolean { return this.top(x, z) < this.ground.height(x, z) + 1; }
  /** Nothing between the eye and a point. */
  sees(x: number, y: number, z: number): boolean {
    const e = this.eye, L = Math.hypot(x - e.x, z - e.z);
    for (let t = 1.2; t < L - 2; t += t < 30 ? 0.8 : t < 60 ? 2.5 : 5) {
      const f = t / L, px = e.x + (x - e.x) * f, pz = e.z + (z - e.z) * f, h = e.y + (y - e.y) * f, m = t < 30 || t > L - 12 ? this.ground.mark(px, pz) : 0;
      if (h < (t < 6 || t > L - 5 ? this.terrain.height(px, pz) : this.top(px, pz)) + (m > 27 && m < 251 ? m / 100 : 0)) return false;
    }
    for (const [bx, bz, top, wide] of this.bushes) {
      const t = ((bx - e.x) * (x - e.x) + (bz - e.z) * (z - e.z)) / L; // how far along the line of sight it stands
      if (t > 0 && t < L + wide && Math.abs((bx - e.x) * (z - e.z) - (bz - e.z) * (x - e.x)) / L < wide && e.y + ((y - e.y) * Math.min(t, L)) / L < top) return false;
    }
    return true;
  }
  /** How much of something so broad and high, side on to the eye, is in plain sight. */
  shows(x: number, z: number, high: number, broad: number): number {
    const L = Math.hypot(x - this.eye.x, z - this.eye.z), dx = (z - this.eye.z) / L, dz = (this.eye.x - x) / L;
    let n = 0;
    for (const k of broad ? [-1, -0.5, 0, 0.5, 1] : [0]) { const px = x + dx * k * broad, pz = z + dz * k * broad; if (this.sees(px, this.ground.height(px, pz) + high, pz)) n++; }
    return n / (broad ? 5 : 1);
  }
  /** Whether a bush stands within r metres. */
  bushy(x: number, z: number, r: number): boolean { return this.bushes.some((b) => Math.hypot(b[0] - x, b[1] - z) < b[3] + r); }
  /** How high whatever grows here comes: the grass, or a bush within three metres. */
  cover(x: number, z: number): number {
    const g = this.sward[this.ground.classAt(x, z)];
    let up = g && g[1] > 0.12 ? g[0] : 0;
    for (const b of this.scrub) if (Math.hypot(b[0] - x, b[1] - z) < b[3] + 3) up = Math.max(up, b[4]);
    return up;
  }
  wet(x: number, z: number): boolean { return this.water.near0?.wet(x, z) ?? false; }
  /** Water, salt or fresh, within r metres. */
  shore(x: number, z: number, r: number): boolean {
    for (const q of [r * 0.4, r]) for (let a = 0; a < 8; a++) if (this.wet(x + Math.cos(a * 0.785) * q, z + Math.sin(a * 0.785) * q)) return true;
    return false;
  }
  /** Nothing built within r metres. */
  remote(x: number, z: number, r: number): boolean {
    for (let q = 12; q <= r; q += 13) for (let a = 0; a < 12; a++) if (this.ground.built(x + Math.cos(a * 0.524) * q, z + Math.sin(a * 0.524) * q)) return false;
    return true;
  }
  /** Whether a wall stands within r metres. */
  beside(x: number, z: number, r: number): boolean {
    for (let q = 1; q <= r; q++) for (let a = 0; a < 12; a++) if (this.ground.built(x + Math.cos(a * 0.5236) * q, z + Math.sin(a * 0.5236) * q)) return true;
    return false;
  }
  /** How high the water stands at xz, read off its own mesh; null where there is none. */
  level(x: number, z: number): number | null {
    for (const { p, i } of this.tri) for (let k = 0; k < i.length; k += 3) {
      const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3, x0 = p[a] - x, x1 = p[b] - x, x2 = p[c] - x;
      if ((x0 > 0 && x1 > 0 && x2 > 0) || (x0 < 0 && x1 < 0 && x2 < 0)) continue;
      const z0 = p[a + 2] - z, z1 = p[b + 2] - z, z2 = p[c + 2] - z, u = x1 * z2 - x2 * z1, v = x2 * z0 - x0 * z2, w = x0 * z1 - x1 * z0, s = u + v + w;
      if (Math.abs(s) > 1e-9 && u / s >= -1e-6 && v / s >= -1e-6 && w / s >= -1e-6) return (u * p[a + 1] + v * p[b + 1] + w * p[c + 1]) / s;
    }
    return null;
  }

  /** Metres it keeps from the photographer, and from roads and walls: a deer keeps well off, a sparrow or a cat comes near enough to be seen for what it is. */
  private near = CLEAR;
  private berth = 6;
  /** the kinds of ground whose grass would hide it, by class: a robin feeds on a lawn, on gravel or on a path, not in a hayfield */
  private readonly hides = new Set<number>();
  for(size: number): boolean {
    const small = size < 0.52;
    this.near = small ? Math.min(CLEAR, Math.max(8, 6 + size * 36)) : CLEAR;
    this.berth = small ? 1.5 : 6;
    this.hides.clear();
    this.bushes = this.scrub.filter((b) => b[4] > (small ? size * 0.7 : 0.6));
    if (small) this.sward.forEach((g, c) => { if (g[1] > 0.12 && g[0] > Math.max(size * 0.6, size > 0.08 ? 0.09 : 0)) this.hides.add(c); }); // (a squirrel looks out of a lawn)
    return small;
  }

  /** Whether gravel here is a stony place, and not a lane, which has other ground close by on both sides. */
  private stony(x: number, z: number): boolean {
    if (this.ground.bar(x, z)) return true;
    let n = 0;
    for (let a = 0; a < 8; a++) if (this.ground.classAt(x + Math.cos(a * 0.7854) * 6, z + Math.sin(a * 0.7854) * 6) === GRAVEL) n++;
    return n > 4;
  }

  /** Whether an animal that keeps to `on` could stand here. */
  suits(on: string, x: number, z: number, r = 0): boolean {
    const g = this.ground, c = g.classAt(x, z);
    if (c < 0 || Math.hypot(x - this.eye.x, z - this.eye.z) < this.near) return false;
    const w = g.nearWater(x, z), s = g.slope(x, z);
    if (on === 'water') return w < -1.8 && w > -400 && g.runs(x, z) < 2.6 && !this.basin(x, z);
    if (on === 'edge') return !this.basin(x, z) && w > -1.6 && w < 0.7 && s < 0.5 && (this.level(x, z) ?? -1e9) - g.height(x, z) < 0.25; // where it can wade: not off a quay
    if (this.hides.has(c) || g.built(x, z) || !this.open(x, z)) return false;
    if (on === 'shore') return (c === SAND || c === ROCK || c === GRAVEL || c === GRASS || c === SCRUB || c === SOIL) && s < 0.7 && !this.wet(x, z) && this.shore(x, z, 26);
    if (on === 'haul') { const up = g.height(x, z) - this.sea; return (c === SAND || c === ROCK || c === GRAVEL) && s < 0.4 && up > 0.7 && up < 5 && !this.wet(x, z) && this.shore(x, z, 14); } // where seals lie: out of the waves' reach, and near enough to flee to them
    if (this.wet(x, z) || w < 1.2 || g.height(x, z) < this.sea + 4) return false; // above the beach
    if (on === 'paving') return (c === PAVING || c === COBBLE) && s < 0.2;
    if (on === 'crag') return c !== SAND && c !== ASPHALT && c !== PAVING && s > 0.12 && s < 1.05;
    if (on === 'rock') return (c === ROCK || c === SCRUB || c === GRASS || (c === GRAVEL && this.stony(x, z))) && s < 0.7;
    const stock = on === 'pasture' || on === 'common'; // cattle and sheep are kept off lawns, in a park or among tombs, and jackals and coyotes stay away by themselves
    const green = c === GRASS || (c === MOWN && !stock) || c === FIELD || (on !== 'pasture' && c === SCRUB) || (on === 'bare' && (c === SOIL || c === SAND || c === GRAVEL));
    if (!green || s > 0.36) return false;
    // a beast keeps off the road and away from walls
    r = Math.min(r, this.berth);
    for (let a = 0; a < 4 && r; a++) { const q = g.classAt(x + Math.cos(a * 1.571) * r, z + Math.sin(a * 1.571) * r); if (q === ASPHALT || q === PAVING || g.built(x + Math.cos(a * 1.571) * r, z + Math.sin(a * 1.571) * r)) return false; }
    return true;
  }

  /** Whether this is a pool people built: its own floor is paved or a garden bed, or most of what lies round it is. Ducks and egrets leave those alone, and the foot of a quay. */
  private basin(x: number, z: number): boolean {
    const under = [0, 0], round = [0, 0]; // how many, and how many of them paved: of what is wet, and of the ground round it
    for (const r of [2, 4, 8, 12]) for (let a = 0; a < 8; a++) {
      const px = x + Math.cos(a * 0.7854 + r) * r, pz = z + Math.sin(a * 0.7854 + r) * r, c = this.ground.classAt(px, pz);
      if (c < 0) continue;
      const to = this.wet(px, pz) ? under : round;
      to[0]++;
      if (c === PAVING || c === COBBLE || c === BED) to[1]++;
    }
    return (under[1] > 1 && under[1] > under[0] * 0.5) || (round[1] > 2 && round[1] > round[0] * 0.4);
  }

  /** Open sea, two metres deep and more for r metres all round. */
  deep(x: number, z: number, r: number): boolean {
    if (this.sea < -1e8) return false;
    for (const q of [0, r * 0.55, r]) for (let a = 0; a < 10; a++) if (this.terrain.height(x + Math.cos(a * 0.6283) * q, z + Math.sin(a * 0.6283) * q) > this.sea - 2) return false;
    return true;
  }

  /** Whether trees stand within some twelve metres. */
  edge(x: number, z: number): boolean {
    for (const q of [6, 12]) for (let a = 0; a < 8; a++) {
      const px = x + Math.cos(a * 0.7854) * q, pz = z + Math.sin(a * 0.7854) * q;
      if (this.top(px, pz) > this.ground.height(px, pz) + 3 && !this.ground.built(px, pz)) return true;
    }
    return false;
  }

  /** No house within r metres. */
  lonely(x: number, z: number, r: number): boolean {
    for (let q = 9; q <= r; q += 9) for (let a = 0; a < 12; a++) if (this.ground.built(x + Math.cos(a * 0.5236 + q) * q, z + Math.sin(a * 0.5236 + q) * q)) return false;
    return true;
  }

  /** The way out from the eye to a spot, as an angle on the map. */
  across(x: number, z: number): number { return Math.atan2(z - this.eye.z, x - this.eye.x); }

  /** How good a place is to be seen in: in the picture but not in the middle of it, near the wanted distance. */
  worth(x: number, z: number, best: number, slack: number): number {
    const dx = x - this.eye.x, dz = z - this.eye.z, d = Math.hypot(dx, dz), k = 1 / (1 + ((d - best) / slack) ** 2);
    if (this.look === null) return k;
    const off = Math.abs(((Math.atan2(dx, -dz) / D - this.look + 540) % 360) - 180), h = this.half;
    return k * (off < h * 0.14 ? 0.35 : off < h * 0.9 ? 1 : 0.9 * Math.exp(-(((off - h * 0.9) / 14) ** 2)) + 0.004);
  }

  /** The best of many tries at a spot, or null. `must` be in plain sight, or it is no good at all. */
  find(r: () => number, ok: (x: number, z: number) => boolean, high: number, best: number, slack: number, far: number, tries = 900, must = false, broad = 0): [number, number] | null {
    let top = 0, at: [number, number] | null = null;
    for (let i = 0; i < tries; i++) {
      const d = this.near + (far - this.near) * r() ** 1.4, a = this.look !== null && r() < 0.8 ? (this.look + (r() + r() - 1) * this.half * 1.25) * D : r() * 6.283, x = this.eye.x + Math.sin(a) * d, z = this.eye.z - Math.cos(a) * d;
      const w0 = this.worth(x, z, best, slack) * (0.6 + 0.4 * r());
      if (w0 <= top || this.taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2]) || !ok(x, z)) continue;
      const w = w0 * Math.exp(-(((this.ground.height(x, z) - this.eye.y) / (d * 0.2 + 6)) ** 2)); // rather on the level than at the foot of a cliff
      const v = w * Math.max(this.shows(x, z, high, broad) ** 2, must ? 0 : 0.06);
      if (v > top) { top = v; at = [x, z]; }
    }
    return at;
  }
}

/** Where one of a herd is at t seconds: the same sum as life-skin.ts does for its trunk. */
function stroll(o: ArrayLike<number>, k: number, t: number, stride: number, to: number[]): true {
  const c = t / o[k + 6] + o[k + 5], day = Math.floor(c), w = Math.min(1, Math.max(0, (c - day - 0.72) / 0.26)), L = o[k + 8], R = Math.abs(o[k + 9]), half = L + R * Math.PI;
  const m0 = ((day + w * w * w * (w * (w * 6 - 15) + 10)) * o[k + 10] * stride * o[k + 4]) % (2 * half), far = m0 >= half, m = far ? m0 - half : m0, a = Math.max(0, m - L) / R;
  const x = Math.min(m, L) + Math.sin(a) * R, z = (1 - Math.cos(a)) * R, px = far ? L - x : x, pz = (far ? 2 * R - z : z) * Math.sign(o[k + 9]), cs = Math.cos(o[k + 2]), sn = Math.sin(o[k + 2]);
  to[0] = o[k] + px * cs - pz * sn; to[1] = o[k + 1] + px * sn + pz * cs;
  return true;
}

export class Life {
  readonly group = new THREE.Group();
  /** seconds it has all been going on; a script may hold it at one moment */
  readonly clock = uniform(0).setGroup(renderGroup);
  readonly pixel = uniform(0.001).setGroup(renderGroup);
  held: number | null = null;
  /** what was put where, for looking at: kind, count and the first one's place */
  readonly roll: { name: string; how: string; at: [number, number, number]; size: number }[] = [];
  /** those with a modelled body for when one stands beside them, by their row; it is fetched when somebody first comes near one */
  private readonly beside = new Map<number, { herd?: Herd; coming?: Promise<void>; make: () => Promise<Herd> }>();
  /** how long a step is, by their row */
  private readonly strides: number[] = [];
  /** Every such beast in its modelled body from farther off, and more of them at once. Costs some fifty thousand triangles an animal. */
  detailed = false;
  private readonly plans: { all: Float32Array; n: number; tall: Float32Array; px: Float32Array; fine: Herd; plain: Herd; close: number }[] = [];
  private readonly began = performance.now();
  private last = { t: -1e9, x: 1e9, y: 0, z: 0, fov: 0 };

  static async load(doc: WorldDoc, terrain: Terrain, plants: Plants, trees: Trees, water: Water, sky: Sky, step: (x: number, z: number) => number = () => 0): Promise<Life> {
    const L = new Life(), d = doc.life, ground = plants['ground'] as PlantGround | undefined;
    if (!d?.species.length || !ground) return L;
    const site = new Site(ground, terrain, trees, water, plants, doc, step), r = mulberry(d.seed + 11);
    const bodies = { beast: [] as ((fine: boolean) => ReturnType<typeof growBeast>)[], bird: [] as ((fine: boolean) => ReturnType<typeof growBeast>)[] }, marks: Marks[] = [], modelled: { row: number; form: string; dress: Dress }[] = [];
    const list = { beast: [] as number[], bird: [] as number[] }, tall = { beast: [] as number[], bird: [] as number[] };
    // the tallest first: it takes the near ground, where grass would hide a small one
    for (const s of [...d.species].sort((a, b) => (b.plan === 'beast' ? b.size : 0) - (a.plan === 'beast' ? a.size : 0))) {
      await breath();
      if (s.plan === 'beast') {
        const row = bodies.beast.length, got = L.graze(site, s, row, r, list.beast, tall.beast);
        if (!got) continue;
        if (NEARBY.includes(s.form) && !s.horns && !s.male) modelled.push({ row, form: s.form, dress: s.dress as Dress });
        L.strides[row] = L.strides[row + 1] = beastForm(s.form).stride;
        bodies.beast.push((f) => growBeast(s.form, s.dress as Dress, s.horns, f ? FINE : PLAIN, s.marks?.kind)); marks.push(s.marks ?? {});
        if (s.male) { bodies.beast.push((f) => growBeast(s.form, s.dress as Dress, s.male!.horns ?? s.horns, f ? FINE : PLAIN, s.marks?.kind)); marks.push(s.marks ?? {}); }
      } else {
        const rows = new Map<string, number>(), row = (k: string) => {
          if (!rows.has(k)) { rows.set(k, bodies.bird.length); bodies.bird.push((f) => growBird(s.form, (k === 'hen' ? { ...s.dress, ...s.female, ...(s.female?.neck ? {} : { neck: s.female!.breast }) } : s.dress) as Dress, k !== 'fly', f ? FINE_BIRD : PLAIN_BIRD)); }
          return rows.get(k)!;
        };
        if (swims(s.form)) {
          const n = L.school(site, s, bodies.bird.length, r, list.bird, tall.bird);
          if (n) bodies.bird.push((f) => growFin(s.form, s.dress as Dress, f ? FINE_BIRD : PLAIN_BIRD));
          continue;
        }
        const sit = s.air ? s.rest ?? 0 : s.count, high = s.on === 'tree' ? sit : Math.min(sit, s.perch ?? 0), up = high ? L.perch(site, s, high, row, r, list.bird, tall.bird) : 0;
        const sat = up + (sit > up && s.on !== 'tree' ? L.settle(site, s, sit - up, row, r, list.bird, tall.bird) : 0);
        if (s.air) L.fly(site, s, s.count - sat, row, r, list.bird, tall.bird);
      }
    }
    for (const plan of ['beast', 'bird'] as const) {
      const n = Math.min(list[plan].length / NUM, MOST[plan][1]);
      if (!n) continue;
      await breath();
      // (x, z, which way, …, how far straight on, how wide it turns: `graze`)
      const strolls = plan === 'beast' ? Array.from({ length: n }, (_, i) => i * NUM).map((o): [number, number, number] => { const q = list.beast, u = q[o + 8] / 2, v = q[o + 9], c = Math.cos(q[o + 2]), e = Math.sin(q[o + 2]); return [q[o] + u * c - v * e, q[o + 1] + u * e + v * c, u + Math.abs(v) + q[o + 4] * 1.5]; }) : [];
      const patch = footing(strolls, site.eye, (x, z) => { const up = step(x, z), m = [terrain.close, terrain.rings[0]].find((q) => q?.holds(x, z)); return up && m ? terrain.height(x, z) + up - m.shown(x, z) : 0; }), over = patch && footingNode(patch);
      const under = (xz: N) => { const g = ground.groundNode(xz); return over ? { y: g.y.add(over(xz)), up: g.up } : g; }, M = plan === 'beast' ? marks : [];
      const grown = async (fine: boolean) => { const all: ReturnType<typeof growBeast>[] = []; for (const b of bodies[plan]) { all.push(b(fine)); await breath(); } return all; };
      const fine = new Herd(await grown(true), plan, Math.min(n, MOST[plan][0]), L.clock, L.pixel, under, M, sky), plain = new Herd(await grown(false), plan, n, L.clock, L.pixel, under, M, sky);
      L.plans.push({ all: Float32Array.from(list[plan].slice(0, n * NUM)), n, tall: Float32Array.from(tall[plan]), px: new Float32Array(n), fine, plain, close: CLOSE[plan] });
      fine.mesh.castShadow = true;
      if (plan === 'beast') for (const m of modelled) L.beside.set(m.row, { make: async () => {
        const skin = await loadSkin(m.form), body = dressClose(skin, m.form, growBeast(m.form, m.dress, undefined, PLAIN).facts, m.dress), h = new Herd([], plan, ALWAYS.most, L.clock, L.pixel, under, M, sky, { body, by: fine.numbers });
        L.group.add(h.mesh, h.shade!);
        return h;
      } });
      L.group.add(fine.mesh, plain.mesh);
      for (const h of [fine, plain]) if (h.shade) L.group.add(h.shade);
    }
    return L;
  }

  /** Fetch the modelled bodies of whatever has one here. */
  async whole(): Promise<void> { await Promise.all([...this.beside.values()].map((b) => this.fetch(b))); }
  private fetch(b: { herd?: Herd; coming?: Promise<void>; make: () => Promise<Herd> }): Promise<void> {
    return (b.coming ??= b.make().then((h) => { b.herd = h; this.last.t = -1e9; }, (e) => console.warn('no modelled animal:', e)));
  }

  private note(s: Species, how: string, x: number, y: number, z: number): void { this.roll.push({ name: s.name, how, at: [x, y, z], size: s.size }); }

  /** A herd: one patch of good ground, all of them facing much the same way across the view, each on a loop of its own. */
  private graze(site: Site, s: Species, row: number, r: () => number, out: number[], tall: number[]): boolean {
    const B = beastForm(s.form), S = s.size, small = site.for(S), crag = s.on === 'crag', long = B.len * S + 0.5, before = this.roll.filter((q) => q.how === 'on foot').length;
    const arboreal = s.form === 'squirrel', wide = arboreal ? 1.5 : 6, wary = ['moose', 'elk', 'bear'].includes(s.form) ? 90 : crag ? 64 : 0, stray = s.form === 'dog', prowls = s.form === 'cat'; // (nor does an ibex come down to a town's beach; a town's dogs keep to its walls, each about its own business, and a cat goes along the foot of one: out in the middle of a square it is a scrap of something)
    // the great wild ones keep away from walls: no moose grazes on a castle's lawn
    // squirrels: never far from a trunk to run up, and not on bare rock or a square
    // one herd near enough to look at, and any others behind it
    const best = small ? 8 + S * 40 : crag ? 90 : before ? 34 + before * 16 + Math.min(S, 2.2) * 8 : 24 + Math.min(S, 2.2) * 9;
    // room to walk side on to the eye is the best way to be seen; on a crag good ground comes in scraps and a turn will do
    const shy = s.on === 'pasture' || small ? 0 : crag ? 80 : 30, side = Math.max(1.6, S * 1.7), room0 = (on: string, L: number, x: number, z: number) => this.loop(site, on, x, z, site.across(x, z) + 1.571, L, side) > 0.75;
    const seek = (on: string, L: number, shy: number) => site.find(r, (x, z) => site.suits(on, x, z, wide) && (!s.shade || site.edge(x, z)) && (!arboreal || site.tops.some((q) => Math.hypot(q[0] - x, q[1] - z) < 14)) && (!wary || site.remote(x, z, wary)) && (!stray || !site.remote(x, z, 12)) && (!prowls || site.beside(x, z, 4)) && site.lonely(x, z, shy) && (!L || room0(on, L, x, z)), S * 0.8, best, crag ? 90 : small ? 9 : before ? 40 : 16, crag ? 420 : small ? 110 : 240, 1400, false, crag ? 0 : Math.min(long * 0.85 * Math.sqrt(s.count), 9));
    const c = seek(s.on, crag ? 2 : 10, shy) ?? seek(s.on, 0, shy / 2) ?? (s.on === 'pasture' || s.form === 'jackal' ? seek('common', 0, shy) : s.on === 'bare' || (small && s.on !== 'haul') ? seek('grass', 0, shy) : null) ?? (small && s.on !== 'haul' && s.form !== 'jackal' && !arboreal ? seek('rock', 0, shy) ?? seek('bare', 0, shy) : null);
    if (!c) return false;
    const on = [s.on, s.on === 'pasture' || s.form === 'jackal' ? 'common' : 'grass', 'rock'].find((q) => site.suits(q, c[0], c[1], wide)) ?? 'bare', turnR = Math.max(1.6, S * 1.7) * (B.rear ? 2 : 1), across = site.across(c[0], c[1]) + (r() < 0.5 ? 1 : -1) * Math.PI / 2, placed: [number, number][] = [];
    // the way they face: side on to the eye if the ground lets them, and room to walk on
    let face = across, room = -1, straight = 14, hand = 1;
    for (let i = 0; i < 14; i++) for (const L of [16, 10, 5, 2]) for (const side of [-1, 1]) {
      const a = across + (i ? (r() - 0.5) * (0.6 + i * 0.35) : 0), v = this.loop(site, on, c[0], c[1], a, L, turnR * side) ** 3 * (L + 6) * (0.3 + 0.7 * Math.abs(Math.cos(a - across))); // cubed: a short walk on good ground beats a long one over the edge
      if (v > room) { room = v; face = a; straight = L; hand = side; }
    }
    const own = mulberry(Math.round(c[0] * 16) * 7919 + Math.round(c[1] * 16)), kept = s.lying !== undefined, sunk = Math.min(...B.low.map((q) => q[1])) - 0.015; // (dice of their own, so that nothing else in the world is thrown anew)
    const males = s.male?.count ?? 0, spread = long * 0.85 * Math.sqrt(s.count) + 1.5;
    // they drift the same way round at the same pace, though each steps off in its own time: a herd stays a herd
    const pace = 18 + r() * 9, steps = 2 + Math.floor(r() * 3);
    for (let i = 0, t = 0; i < s.count && t < 500; t++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * spread * (1 + t / 250), u = Math.cos(a) * q * 1.5, v = Math.sin(a) * q * 0.8, x = i ? c[0] + Math.cos(face) * u - Math.sin(face) * v : c[0], z = i ? c[1] + Math.sin(face) * u + Math.cos(face) * v : c[1];
      const h = face + (r() + r() - 1) * (kept || stray || S < 0.3 || s.on === 'haul' ? 2.8 : 0.45), turn = turnR * hand;
      if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < long * 1.15) || (kept && !site.suits(on, x, z, long * 0.6)) || (prowls && !site.beside(x, z, 4)) || this.loop(site, on, x, z, h, straight, turn) < (t > 250 ? 0.6 : 0.95)) continue;
      if (t < 300 && !crag && (site.bushy(x, z, long * 0.3) || site.shows(x, z, S * 0.6, long * 0.4) < 0.8)) continue;
      const male = i < males ? 1 : 0, small = !male && i > 0 && i <= (s.young?.count ?? 0), size = S * (male ? s.male!.size : 0.93 + r() * 0.12) * (small ? s.young!.size * (0.9 + own() * 0.2) : kept ? 0.95 + own() * 0.12 : s.on === 'haul' ? 0.78 + own() * 0.34 : 1);
      const k = out.length;
      // deep in brush it mostly holds its head up: with that and its legs out of sight, a buffalo is only a dark log, and a cow a white one (sheep feed in any grass)
      const calm = (kept ? 0.05 : 0.16 + (male ? 0.2 : 0)) + r() * 0.12, deep = Math.min(1, Math.max(0, (site.cover(x, z) / size - (S < 0.5 ? 1 : kept && S < 1 ? 0.6 : 0.25)) / 0.2));
      const lies = own() < (s.lying ?? 0) && deep < 0.5 && Math.abs(site.ground.slope(x, z)) < 0.25;
      let lot = own(), wears: C3 = [0, 0, 0], plain = 0;
      for (const [share, k] of s.coats ?? []) if ((lot -= share) < 0) { const c = s.dress.coat; wears = k; plain = Math.max(1, Math.round((c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1) * 1000)); break; }
      out.push(x, z, h, row + male, size, r(), (pace * size) / S, r(), straight, turn, lies ? 0 : steps, calm + (0.92 - calm) * deep, ...wears, plain + (lies ? sunk : 0));
      if (t < 420 && placed.some((_, j) => this.meet(out, k, k - (j + 1) * NUM, B.stride, long * 0.8))) { out.length = k; continue; }
      tall.push(size * 1.2);
      placed.push([x, z]);
      i++;
    }
    if (!placed.length) return false;
    site.taken.push([c[0], c[1], spread * 1.9 + 4]);
    this.note(s, 'on foot', placed[0][0], site.ground.height(...placed[0]), placed[0][1]);
    return true;
  }

  /** What share of a loop lies on ground that suits. */
  private loop(site: Site, on: string, x: number, z: number, h: number, L: number, R: number): number {
    const c = Math.cos(h), s = Math.sin(h);
    let good = 0, n = 0;
    for (let i = 0; i <= 4; i++) for (const w of [0, 2 * R]) { const u = i === 0 ? -0.5 : (L * i) / 4 + (i === 4 ? Math.abs(R) : 0), v = i === 4 ? R : w; n++; if (site.suits(on, x + u * c - v * s, z + u * s + v * c)) good++; }
    return good / n;
  }

  /** Whether two animals of a herd would ever walk through each other: both strolls run ahead, as the vertex shader has them. */
  private meet(o: number[], a: number, b: number, stride: number, long: number): boolean {
    const p = [0, 0], q = [0, 0];
    for (let t = 0; t < 900; t += 3) if (stroll(o, a, t, stride, p) && stroll(o, b, t, stride, q) && Math.hypot(p[0] - q[0], p[1] - q[1]) < long) return true;
    return false;
  }

  /** Birds on the ground, at the water's edge or afloat. */
  private settle(site: Site, s: Species, n: number, row: (k: string) => number, r: () => number, out: number[], tall: number[]): number {
    const S = s.size, B = birdForm(s.form), afloat = s.on === 'water', small = site.for(s.air || afloat ? 1 : S), best = small ? 9 + S * 38 : afloat || S > 0.7 ? 34 + S * 10 : 30, places = small && s.on !== 'edge' && s.on !== 'shore' ? [...new Set([s.on, 'grass', 'paving', 'rock', 'bare'])].filter((q) => q !== 'paving' || s.on === q || !/^(heron|stork)$/.test(s.form)) /* (egrets of the pastures stood about in a paved street of Arequipa) */ : s.on === 'paving' ? ['paving', 'grass'] : s.on === 'shore' ? ['shore'] : [s.on];
    let c: [number, number] | null = null, on = '';
    for (on of places) if ((c = site.find(r, (x, z) => site.suits(on, x, z), S * 0.6, best, afloat ? 30 : small ? 9 : 16, afloat ? 220 : 150, 900, !!s.air))) break;
    if (!c) return 0;
    const pecks = ['grass', 'paving', 'rock'].includes(s.on) && S < 0.9 ? 1 : 0, gap = S * (afloat ? 1.6 : 1.4) + 0.2, placed: [number, number][] = [], drift = r() * 6.283, still = site.level(c[0], c[1]);
    if (afloat && still === null) return 0;
    for (let i = 0, t = 0; i < n && t < 300; t++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * gap * (1.2 + Math.sqrt(n) * (afloat ? 1.3 : 1.6)) * (1 + t / 120), x = i ? c[0] + Math.cos(a) * q : c[0], z = i ? c[1] + Math.sin(a) * q : c[1], size = S * (0.94 + r() * 0.12);
      if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < gap) || !site.suits(on, x, z) || (small && site.bushy(x, z, S))) continue;
      if (afloat) {
        const y = site.level(x, z) ?? still!;
        // a slow oval, no wider than the water
        let a0 = 5;
        while (a0 > 0.5 && ![0, 1, 2, 3, 4, 5].every((k) => site.suits('water', x + Math.cos(k) * a0 * 1.5, z + Math.sin(k) * a0 * 1.5))) a0 *= 0.6;
        const hen = s.female && i % 5 > 2;
        out.push(x, y, z, row(hen ? 'hen' : 'sit'), a0, a0 * 0.45, drift, (0.16 + r() * 0.1) / a0, r() * 0.9 + drift, 0, 0, size, 0, 0, 2, r());
      } else {
        const y = Math.max(site.ground.height(x, z) + site.step(x, z), on === 'edge' ? (site.level(x, z) ?? -1e9) - B.stand.leg * S * 0.7 : -1e9) + (small && site.ground.classAt(x, z) === GRAVEL ? 0.1 : 0); // on a river's bar it sits on top of the stones, not between them
        out.push(x, y, z, row('sit'), pecks, 0, (S > 0.3 ? drift : 0) + (r() + r() - 1) * (n > 3 ? 1.6 : 3), 0, 0, on === 'edge' ? 0 : 1, 0, size, 0, 0, 1, r());
      }
      tall.push(size * (afloat ? 0.6 : 0.8));
      placed.push([x, z]);
      i++;
    }
    if (placed.length) site.taken.push([c[0], c[1], gap * 3 + 1]);
    if (placed.length) this.note(s, afloat ? 'afloat' : 'standing', placed[0][0], still ?? site.ground.height(...placed[0]) + site.step(...placed[0]), placed[0][1]);
    return placed.length;
  }

  /** Birds in the treetops: each on the topmost twig of a tree of its own, near enough to be told for what it is and against the sky if it can be. */
  private perch(site: Site, s: Species, n: number, row: (k: string) => number, r: () => number, out: number[], tall: number[]): number {
    const S = s.size, best = 9 + S * 34, e = site.eye, got: [number, number, number][] = [];
    const all = site.tops.map(([x, z, y, wide]) => {
      const d = Math.hypot(x - e.x, z - e.z), up = Math.atan2(y - e.y, d) / D;
      return d < Math.max(5, wide + 3) || site.taken.some((q) => q[2] === 0 && Math.hypot(q[0] - x, q[1] - z) < 0.5) ? null : { x, z, y, w: site.worth(x, z, best, 8 + S * 30) * Math.exp(-(((up - 9) / 16) ** 2)) * (0.7 + 0.3 * r()) };
    }).filter((q): q is NonNullable<typeof q> => !!q).sort((a, b) => b.w - a.w).slice(0, 60);
    // the best of them that nothing hides, and then the rest of the flock in the trees next to it
    const first = all.find((q) => site.sees(q.x, q.y + S * 0.4, q.z));
    if (!first) return 0;
    const near = all.filter((q) => q !== first && Math.hypot(q.x - first.x, q.z - first.z) < 26 && site.sees(q.x, q.y + S * 0.4, q.z)), way = r() * 6.283;
    for (const q of [first, ...near].slice(0, n)) {
      const size = S * (0.94 + r() * 0.12);
      // its feet are in among the leaves; it looks where it likes, though seldom straight at one
      out.push(q.x, q.y - S * 0.17, q.z, row(s.female && got.length % 3 === 2 ? 'hen' : 'sit'), 0, 0, way + (r() + r() - 1) * 1.4, 0, 0, 0, 0, size, 0, 0, 1, r());
      tall.push(size * 0.8);
      got.push([q.x, q.y, q.z]);
      site.taken.push([q.x, q.z, 0]);
    }
    this.note(s, 'in a tree', ...got[0]);
    return got.length;
  }

  /** Dolphins: a loose school on one long oval in open water, each coming up to breathe in its own time. */
  private school(site: Site, s: Species, row: number, r: () => number, out: number[], tall: number[]): number {
    const S = s.size, reach = 16 + S * 7, drawn = reach * 0.45;
    let pick: { x: number; z: number; way: number } | null = null, top = 0;
    for (let i = 0; i < 700; i++) {
      const d = 45 + reach + r() ** 1.6 * 420, a = site.look !== null && r() < 0.85 ? (site.look + (r() + r() - 1) * site.half) * D : r() * 6.283, x = site.eye.x + Math.sin(a) * d, z = site.eye.z - Math.cos(a) * d, way = r() * 6.283;
      const w = site.worth(x, z, 80 + S * 14, 60) * (0.7 + 0.3 * r());
      if (w <= top || !site.deep(x, z, reach + drawn + 8)) continue;
      const v = w * (site.sees(x, site.salt + 0.5, z) ? 1 : 0.05);
      if (v > top) { top = v; pick = { x, z, way }; }
    }
    if (!pick) return 0;
    const rate = ((r() < 0.5 ? -1 : 1) * (2.2 + S * 0.25)) / Math.hypot(reach, drawn), start = r() * 6.283, slow = S > 4 ? 15 : 8; // seconds from breath to breath
    for (let i = 0; i < s.count; i++) {
      out.push(pick.x, site.salt, pick.z, row, reach, drawn, pick.way, rate, start + ((r() + r() - 1) * S * Math.sqrt(s.count) * 1.6) / reach, (i - (s.count - 1) / 2) * S * 0.75 + (r() - 0.5) * S * 0.4, slow * (0.8 + r() * 0.5), S * (0.86 + r() * 0.18), 0, 0, 3, (i + r()) / s.count);
      tall.push(S * 0.35);
    }
    this.note(s, 'swimming', pick.x, site.salt, pick.z);
    return s.count;
  }

  /** A path in the air for the lot of them, clear of trees and ground and never close over the photographer. */
  private fly(site: Site, s: Species, n: number, row: (k: string) => number, r: () => number, out: number[], tall: number[]): void {
    if (n < 1) return;
    const B = birdForm(s.form), how = s.air!, soar = how === 'soar', salt = s.on === 'shore', S = s.size;
    const reach = soar ? 22 + S * 12 : how === 'line' ? 110 : how === 'dart' ? 17 : 14 + S * 14, drawn = reach * (soar ? 0.12 : how === 'line' ? 0.55 : 0.42), span = reach + drawn + reach * 0.1 + (how === 'line' ? 12 : 6);
    let pick: { x: number; z: number; y: number; ex: number; ez: number; way: number; wet: number } | null = null, top = 0;
    for (let i = 0; i < 160; i++) {
      const d = CLEAR + span * (how === 'line' ? 1 : 0.96) + (r() ** 1.7) * (soar ? 110 : how === 'line' ? 100 : 60), a = site.look !== null ? (site.look + (r() + r() - 1) * site.half * 0.6) * D : r() * 6.283, x = site.eye.x + Math.sin(a) * d, z = site.eye.z - Math.cos(a) * d, way = r() * 6.283;
      // what the path must clear, fitted by a tilted ring so that it follows a hillside
      const N = 24, need = new Array<number>(N);
      let mean = 0, ex = 0, ez = 0, wet = 0;
      for (let k = 0; k < N; k++) {
        const th = (k / N) * 6.283, px = x + Math.cos(th) * reach + Math.cos(way - th) * drawn, pz = z + Math.sin(th) * reach + Math.sin(way - th) * drawn;
        need[k] = Math.max(site.top(px, pz), site.top(px * 1.04, pz * 1.04)); mean += need[k] / N; ex += (2 * need[k] * Math.cos(th)) / N; ez += (2 * need[k] * Math.sin(th)) / N;
        if (site.wet(px, pz)) wet++;
      }
      ex *= 0.8; ez *= 0.8;
      let floor = -1e9;
      for (let k = 0; k < N; k++) floor = Math.max(floor, need[k] - ex * Math.cos((k / N) * 6.283) - ez * Math.sin((k / N) * 6.283));
      floor += how === 'dart' ? 3.5 : soar ? 14 : 6;
      const y = Math.max(floor, site.eye.y + d * Math.tan((soar ? 7 + r() * 7 : how === 'line' ? 5 + r() * 5 : salt ? -7 + r() * 15 : -1 + r() * 9) * D)), up = Math.atan2(y - site.eye.y, d) / D;
      const w = site.worth(x, z, CLEAR + span + (soar ? 25 : 5), 60) * (site.sees(x, y, z) ? 1 : 0.1) * Math.exp(-(((up - (salt ? 3 : 7)) / 12) ** 2)) * (salt ? 0.25 + wet / N : 1);
      if (w > top) { top = w; pick = { x, z, y, ex, ez, way, wet: wet / N }; }
    }
    if (!pick) return;
    // a photo of a place holds one or two birds of prey and hardly more gulls or crows, over water half a dozen
    n = Math.min(n, soar ? 2 + (s.form === 'vulture' ? 2 : 0) : how === 'loop' ? (pick.wet < 0.25 ? 3 : 6) : n);
    const turn = (B.fly.speed / Math.hypot(reach, drawn)) * (r() < 0.5 ? -1 : 1), start = r() * 6.283;
    const own = mulberry(Math.round(pick.x * 16) * 7919 + Math.round(pick.z * 16)), wing = S * B.wing.span, there: [number, number, number][] = []; // dice of their own, so that nothing else is thrown anew
    for (let i = 0; i < n; i++) {
      let along = start, beside = 0, up = 0, a = reach, rate = turn;
      if (soar) { along += r() * 6.283; up = (r() - 0.3) * 16; a *= 0.75 + r() * 0.4; rate = Math.sign(turn) * (B.fly.speed / a); up = Math.max(up, -4); }
      else if (how === 'line') { const k = Math.ceil(i / 2) * (i & 1 ? 1 : -1); along -= (Math.sign(turn) * Math.abs(k) * wing * 1.15 + (r() - 0.5) * 0.6) / reach; beside = k * wing * 1.05; /* (each has the air beside the last one's wing tip: closer, a string of geese was one dark lump) */ up = Math.abs(k) * 0.05; }
      else { along += (r() + r() - 1) * (how === 'dart' ? 2.6 : 1.5); beside = (r() - 0.5) * 9; up = r() * (how === 'dart' ? 8 : 6); }
      // no bird flies through another: those that keep their places stay two spans apart, those that circle each at its own pace stay at heights of their own
      const crowds = () => there.some((q) => (soar ? Math.abs(q[2] - up) < wing * 1.1 : Math.hypot((((along - q[0] + 9.425) % 6.283) - 3.142) * reach, beside - q[1], up - q[2]) < wing * 2));
      if (how !== 'line') for (let t = 0; t < 24 && crowds(); t++) {
        if (!soar) { along = start + (own() + own() - 1) * (how === 'dart' ? 2.6 : 1.5); beside = (own() - 0.5) * 9; }
        up = soar ? -4 + own() * 16 : own() * (how === 'dart' ? 8 : 6);
      }
      there.push([along, beside, up]);
      out.push(pick.x, pick.y, pick.z, row('fly'), a, drawn * (a / reach), pick.way, rate, along, beside, up, S * (0.94 + r() * 0.12), pick.ex, pick.ez, 0, r());
      tall.push(S * B.wing.span * 0.45);
    }
    this.note(s, how, pick.x, pick.y, pick.z);
  }

  /** Where one bird on the wing is now, near enough to choose how finely to draw it. */
  private readonly spot = new THREE.Vector3();
  private heading = 0;
  private whereabouts(a: Float32Array, k: number, beast: boolean): THREE.Vector3 {
    if (beast) { // on its loop, as `walk` in life-skin.ts has it
      const cyc = this.clock.value / a[k + 6] + a[k + 5], day = Math.floor(cyc), v = THREE.MathUtils.clamp((cyc - day - 0.72) / 0.26, 0, 1), went = v * v * v * (v * (v * 6 - 15) + 10);
      const long = a[k + 8], R = Math.abs(a[k + 9]), hand = a[k + 9] < 0 ? -1 : 1, half = long + R * Math.PI, s = (day + went) * a[k + 10] * (this.strides[Math.round(a[k + 3])] ?? 0) * a[k + 4], m0 = s % (half * 2), far = m0 >= half, m = m0 - (far ? half : 0), arc = Math.max(m - long, 0) / (R || 1);
      const lx = Math.min(m, long) + Math.sin(arc) * R, lz = (1 - Math.cos(arc)) * R, px = far ? long - lx : lx, pz = (far ? R * 2 - lz : lz) * hand, c = Math.cos(a[k + 2]), q = Math.sin(a[k + 2]);
      this.heading = a[k + 2] + (arc + (far ? Math.PI : 0)) * hand;
      return this.spot.set(a[k] + px * c - pz * q, 0, a[k + 1] + px * q + pz * c);
    }
    const th = this.clock.value * a[k + 7] + a[k + 8], b = a[k + 14] === 1 ? 0 : 1;
    return this.spot.set(a[k] + b * (Math.cos(th) * a[k + 4] + Math.cos(a[k + 6] - th) * a[k + 5]), a[k + 1], a[k + 2] + b * (Math.sin(th) * a[k + 4] + Math.sin(a[k + 6] - th) * a[k + 5]));
  }

  /** Where one on the wing is at a moment, as birdSkin has it: its ring, its place in the flock and its own wandering about that. */
  private aloft(o: Float32Array, k: number, t: number): [number, number, number] {
    const [X, Y, Z, , R, S, W, w, from, side, up, , ex, ez, , seed] = o.subarray(k, k + NUM), th = t * w + from, p3 = th * 3 + W * 2;
    const x = Math.cos(th) * R + Math.cos(W - th) * S + Math.cos(p3) * R * 0.1, z = Math.sin(th) * R + Math.sin(W - th) * S + Math.sin(p3) * R * 0.1;
    const gx = (-Math.sin(th) * R + Math.sin(W - th) * S - Math.sin(p3) * R * 0.3) * w, gz = (Math.cos(th) * R - Math.cos(W - th) * S + Math.cos(p3) * R * 0.3) * w, pace = Math.max(Math.hypot(gx, gz), 0.001);
    const nu = Math.abs(w) * (4.3 - 2.8 * THREE.MathUtils.smoothstep(o[k + 11], 0.45, 0.8)) + 0.08, wide = Math.min(pace * 0.22, 3.2), off = side + Math.sin(t * nu + seed * 37) * wide;
    return [X + x - (gz / pace) * off, Y + ex * Math.cos(th) + ez * Math.sin(th) + up + Math.sin(t * nu * 0.63 + seed * 11) * wide * 0.35, Z + z + (gx / pace) * off];
  }

  /** Where to go to see one of a kind. What swims shows itself for a breath at a time, so the clock stops at a good one; for what flies it only stops. */
  visit(name: string, now = 0): ((typeof this.roll)[number] & { heading?: number }) | undefined {
    const a = this.roll.find((q) => q.name === name), herd = this.plans.find((p) => p.fine.plan === 'beast');
    if (a?.how === 'on foot' && herd) for (let k = 0; k < herd.n * NUM; k += NUM) if (Math.abs(herd.all[k] - a.at[0]) + Math.abs(herd.all[k + 1] - a.at[2]) < 0.01) { // where its walk has taken it by now
      this.clock.value = now;
      const w = this.whereabouts(herd.all, k, true);
      return { ...a, at: [w.x, a.at[1], w.z], heading: this.heading };
    }
    const o = this.plans.find((p) => p.fine.plan === 'bird')?.all ?? new Float32Array(0), all: number[] = [];
    if (a && ['soar', 'loop', 'dart', 'line'].includes(a.how)) {
      for (let k = 0; k < o.length; k += NUM) if (o[k + 14] === 0 && Math.abs(o[k] - a.at[0]) + Math.abs(o[k + 1] - a.at[1]) + Math.abs(o[k + 2] - a.at[2]) < 0.1) return { ...a, at: this.aloft(o, k, (this.held = 30)) };
      return a;
    }
    if (a?.how !== 'swimming') return a;
    for (let k = 0; k < o.length; k += NUM) if (o[k + 14] === 3 && Math.abs(o[k] - a.at[0]) + Math.abs(o[k + 2] - a.at[2]) < 0.1) all.push(k);
    if (!all.length) return a;
    const up = (k: number, t: number) => { const c = t / o[k + 10] + o[k + 15], b = Math.min(1, ((c - Math.floor(c)) * o[k + 10]) / 2.6); return Math.sin(b * Math.PI) ** 2; };
    let best = 0, t = 0, who = all[0];
    for (let q = 0; q < 1200; q++) { const s = 20 + q * 0.25, h = all.map((k) => up(k, s)), sum = h.reduce((u, v) => u + v, 0) + Math.max(...h) * 2; if (sum > best) { best = sum; t = s; who = all[h.indexOf(Math.max(...h))]; } }
    this.held = t;
    const [R, S, W, w] = [o[who + 4], o[who + 5], o[who + 6], o[who + 7]], th = t * w + o[who + 8], p3 = th * 3 + W * 2, x = Math.cos(th) * R + Math.cos(W - th) * S + Math.cos(p3) * R * 0.1, z = Math.sin(th) * R + Math.sin(W - th) * S + Math.sin(p3) * R * 0.1;
    const gx = (-Math.sin(th) * R + Math.sin(W - th) * S - Math.sin(p3) * R * 0.3) * w, gz = (Math.cos(th) * R - Math.cos(W - th) * S + Math.cos(p3) * R * 0.3) * w, g = Math.hypot(gx, gz), side = o[who + 9];
    return { ...a, at: [a.at[0] + x - (gz / g) * side, a.at[1], a.at[2] + z + (gx / g) * side] };
  }

  get triangles(): number { return [...this.plans.flatMap((p) => [p.fine, p.plain]), ...[...this.beside.values()].flatMap((b) => b.herd ?? [])].reduce((s, h) => s + h.count * h.triangles, 0); }

  /** those that walk about and throw a shadow (a bird throws none), and whether any of them is further off than d */
  get goers(): THREE.Object3D[] { return [...this.plans.flatMap((p) => (p.fine.plan === 'beast' ? [p.fine.mesh, p.plain.mesh] : [])), ...[...this.beside.values()].flatMap((b) => b.herd?.mesh ?? [])]; }
  beyond(e: THREE.Vector3, d: number): boolean {
    return this.plans.some((p) => p.fine.plan === 'beast' && Array.from({ length: p.n }, (_, i) => Math.hypot(p.all[i * NUM] - e.x, p.all[i * NUM + 1] - e.z)).some((L) => L > d && L < 760));
  }

  update(camera: THREE.PerspectiveCamera, force = false): void {
    if (!this.plans.length) return;
    const t = this.held ?? (performance.now() - this.began) / 1000, e = camera.position, l = this.last;
    this.clock.value = t;
    if (!force && Math.abs(t - l.t) < 0.4 && Math.abs(e.x - l.x) + Math.abs(e.y - l.y) + Math.abs(e.z - l.z) < 1 && l.fov === camera.fov) return;
    l.t = t; l.x = e.x; l.y = e.y; l.z = e.z; l.fov = camera.fov;
    const px = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.pixel.value = 1 / px;
    for (const p of this.plans) {
      const beast = p.fine.plan === 'beast';
      p.fine.clear(); p.plain.clear();
      for (let i = 0; i < p.n; i++) {
        const w = this.whereabouts(p.all, i * NUM, beast), dy = beast ? 0 : w.y - e.y;
        p.px[i] = (p.tall[i] * px) / Math.max(1, Math.hypot(w.x - e.x, dy, w.z - e.z));
      }
      if (beast && this.beside.size) {
        // one right beside the visitor is the modelled one of its kind
        const { px: from, most } = this.detailed ? ALWAYS : BESIDE;
        for (const b of this.beside.values()) b.herd?.clear();
        for (let q = 0; q < most; q++) {
          let top = from * 0.6, at = -1;
          for (let i = 0; i < p.n; i++) if (p.px[i] > top && this.beside.has(Math.round(p.all[i * NUM + 3]))) { top = p.px[i]; at = i; }
          if (at < 0) break;
          const b = this.beside.get(Math.round(p.all[at * NUM + 3]))!;
          if (!b.herd) void this.fetch(b);
          if (!b.herd || top < from) break;
          b.herd.put(p.all, at * NUM);
          p.px[at] = -1;
        }
        for (const b of this.beside.values()) b.herd?.done();
      }
      // the tallest on screen get the finer body, up to as many as there are of them
      for (let q = 0; q < p.fine.most; q++) {
        let top = p.close, at = -1;
        for (let i = 0; i < p.n; i++) if (p.px[i] > top) { top = p.px[i]; at = i; }
        if (at < 0) break;
        p.fine.put(p.all, at * NUM);
        p.px[at] = -1;
      }
      // what is too small to be known for an animal reads as dirt on the picture: a bird in the air under a score of pixels (a swift a dozen)
      // from tip to tip, or a small one on the ground or the water under five from head to foot. The latter grow in
      for (let i = 0; i < p.n; i++) {
        const k = i * NUM, aloft = !beast && p.all[k + 14] === 0, slight = !aloft && p.tall[i] < 0.75, grown = slight ? Math.min(1, Math.max(0, (p.px[i] - 4.6) / 2.4)) : 1;
        if (p.px[i] > (aloft ? (p.tall[i] > 0.35 ? 9 : 5.4) : slight ? 4.7 : 0.8)) p.plain.put(p.all, k, 0.45 + 0.55 * grown);
      }
      p.fine.done(); p.plain.done();
    }
  }
}
