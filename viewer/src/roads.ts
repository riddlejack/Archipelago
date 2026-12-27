// The streets as a graph: where roads meet, which lanes they have, how a car gets from one to the next, where it may stand.
// Nothing here draws, so that it can be checked without a browser (tools/traffic-check.mjs).
import { Decks } from './decks';
import { drivesLeft } from './left';
import type { StripUse, WorldDoc } from './load';
import { atOnce } from './breath';

/** The ground, as much of it as streets need. */
export interface Ground { height(x: number, z: number): number; /** surely no step near by */ even(x: number, z: number): boolean; classAt(x: number, z: number): number }
/** Is there a building over this spot? How built up is it around here, 0 to 1? How much shopfront? */
export interface Built { solid(x: number, z: number): boolean; density(x: number, z: number): number; shops(x: number, z: number): number; /** the height of what stands there, nothing: -Infinity */ top(x: number, z: number): number; /** the height where the shop fronts of the house here end, none: -Infinity */ boards?(x: number, z: number): number }

export const ASPHALT = 3, PAVING = 4, COBBLE = 12;
/** Laid in stone, large or small: what people walk on, and in an old town what the carriageway is laid in as well. */
export const stony = (c: number): boolean => c === PAVING || c === COBBLE;
export const CARRIAGE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'living_street', 'unclassified', 'service', 'unknown']);
/** What lies across a road, from left to right of the way its line runs: photocopy/lanes.py says what each use is. */
export type Strip = [from: number, to: number, use: StripUse, way: -1 | 0 | 1];
/** the same section seen by a line that runs the other way */
export const mirrored = (x: Strip[]): Strip[] => x.map(([a, b, u, d]): Strip => [-b || 0, -a || 0, u, (-d || 0) as -1 | 0 | 1]).reverse();
/** metres apart in height at which one road passes over another and does not meet it */
export const OVER = 2.5;
/** a lane both ways use is wide enough for two cars to edge by each other from here on; anything narrower holds one way at a time */
const PASS = 4.2;
/** How sharp the sharpest bend of a line is, over a car's length: 1 over its radius, and nothing where that is broad. Two cars that meet
 *  there need more room, as each cuts the corner. */
function crook(p: Path): number {
  const k = Math.max(1, Math.round(4 / p.step));
  let most = 0;
  for (let i = k; i < p.n - k; i++) {
    const a = Math.atan2(p.x[i] - p.x[i - k], p.z[i] - p.z[i - k]), b = Math.atan2(p.x[i + k] - p.x[i], p.z[i + k] - p.z[i]);
    most = Math.max(most, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / (k * p.step));
  }
  return most > 1 / 16 ? most : 0;
}
const PARKABLE = new Set(['secondary', 'tertiary', 'residential', 'living_street', 'unclassified']);
/** the more, the sooner it goes first where two meet */
export const RANK: Record<string, number> = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2, living_street: 1, service: 0, unknown: 0 };
/** what one drives at, metres a second, as a share of the limit in a town (first) and outside it; and as it is where that is not a matter of limits */
const PACE: Record<string, [town: number, open: number]> = { motorway: [1.6, 1.15], trunk: [1.2, 1], primary: [0.95, 0.95], secondary: [0.92, 0.88], tertiary: [0.85, 0.8], unclassified: [0.75, 0.62], residential: [0.68, 0.45], living_street: [0.24, 0.2], service: [0.3, 0.2], unknown: [0.35, 0.25] };


/** A line cut into even steps. */
export interface Path { x: Float32Array; z: Float32Array; n: number; step: number; len: number }
export interface Lane extends Path {
  id: number; road: Road; dir: 0 | 1; /** 0 is next to the middle of the road */ index: number; node: Node; turns: Turn[]; crosses: { s: number; cross: Cross }[]; v: Float32Array;
  use: 'cars' | 'bus' | 'cycle';
  /** how far the strip goes on to the left and to the right of its line */ room: [number, number];
  /** a short one by the junction to turn off from, in the middle of the road */ pocket: boolean;
  /** 1 where oncoming cars pass on the same strip by keeping to its sides, 2 where only one way can use it at a time */ shared: 0 | 1 | 2;
  /** where on the road's own line it begins and ends */ r0: number; r1: number;
  /** what whoever comes along it owes the others at the junction: nothing, to give way, to stop first */ gives: 0 | 1 | 2;
  driven: boolean; /** part of a round trip wide enough for a truck, and for a bus */ big: boolean; bus: boolean; /** and of one that bicycles may make */ ridden: boolean;
  /** where the first car waits, front bumper */ stop: number;
}
export interface Turn extends Path { id: number; node: Node; from: Lane; to: Lane; /** -1 toward the kerb side, 0 on, 1 across the other side's traffic */ hand: -1 | 0 | 1; /** those it may not share the junction with, and from where to where along this one it is in the way of each */ clash: Map<number, [number, number]>; /** turns that come into the same lane beside it, so that cars go in one after the other without stopping */ zip: Set<number>; v: number; /** for those on two wheels only */ two: boolean; /** crossings in the middle of the junction that it goes over */ inner: Cross[] }
export interface Arm { road: Road; end: 0 | 1; /** unit vector away from the node */ dx: number; dz: number; cut: number; cross: Cross | null; phase: 0 | 1 }
export interface Node { id: number; x: number; z: number; arms: Arm[]; gate: boolean; /** a gate because the map has the road end here, not because the world does */ short?: boolean; signal: Signal | null; /** lights stand a few metres on */ byLights?: boolean; turns: Turn[]; into: Lane[]; /** the strips for bicycles that end here */ rides: Lane[]; /** who goes first where there are no lights */ rule: Rule; y: number }
export type Rule = 'main' | 'stop' | 'right' | 'none';
export interface Road {
  /** the map's lines it is made of */ src: number[];
  id: number; c: string; /** what traffic has of it, narrower than `drawn` where walls stand close */ w: number; drawn: number; /** from the middle to the walls */ walls: number; name: string | null; a: number; b: number; line: Path; lanes: [Lane[], Lane[]]; oneway: -1 | 0 | 1;
  /** which kerbs cars stand at: left and right of the line's own direction */
  bays: [boolean, boolean]; rank: number;
  /** it runs over a bridge */ deck: boolean;
  /** its section; `told` where the world gives it, and the paint keeps to it */ strips: Strip[]; told: boolean;
  cycles: [Lane | null, Lane | null]; pockets: [Lane | null, Lane | null];
  /** how high it lies, step by step of its line */ y: Float32Array;
  town: boolean; /** through open country, no town near */ open: boolean; /** nobody's but the people's at its end */ private: boolean; /** cars and riders on a hundred metres of it by day, 0 where nobody knows */ known: number; /** its wires lie under the ground */ buried: boolean; /** what the map says one may drive, km/h, 0 where it says nothing */ limit: number; /** a drive to every house along it */ lawns: boolean; /** how full its kerb is by day for the shops along it */ trade: number; /** kinds that may not go along it */ barred: string[];
}
/** Where people cross a road. */
export interface Cross { id: number; road: Road; s: number; node: Node | null; arm: Arm | null; /** walkers on it, waiting at it, cars holding it */ on: number; want: number; cars: number; patience: number; /** worked out from the streets, not drawn on the map */ made: boolean; /** nobody's crossing: where people run over between the cars, and cars owe them nothing until they are on it */ jay?: boolean; /** over the middle of a junction, between its arms: from here to there */ inner?: [x0: number, z0: number, x1: number, z1: number] }
export type { Slot } from './parking';
export interface Signal { nodes: Node[]; x: number; z: number; cycle: number; split: number; offset: number; /** seconds at the end of it in which all cars wait and everybody on foot goes at once, every which way */ all?: number }


export const hash = (a: number, b = 0): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------------------------------------------------------- lines

export function lengthOf(p: number[]): number {
  let l = 0;
  for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return l;
}

/** Even steps along a run of x, z pairs. */
export function pathOf(p: ArrayLike<number>, step = 1): Path {
  let len = 0;
  for (let i = 2; i < p.length; i += 2) len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  const n = Math.max(2, Math.round(len / step) + 1), x = new Float32Array(n), z = new Float32Array(n), d = len / (n - 1);
  let i = 2, at = 0, seg = Math.hypot(p[2] - p[0], p[3] - p[1]);
  for (let k = 0; k < n; k++) {
    const s = Math.min(len, k * d);
    while (i < p.length - 2 && at + seg < s) { at += seg; i += 2; seg = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); }
    const t = seg > 0 ? Math.min(1, (s - at) / seg) : 0;
    x[k] = p[i - 2] + (p[i] - p[i - 2]) * t;
    z[k] = p[i - 1] + (p[i + 1] - p[i - 1]) * t;
  }
  return { x, z, n, step: d || 1e-6, len };
}

/** Take the corners off a path, its ends held. */
function soften(p: Path, rounds: number): Path {
  let { x, z } = p;
  for (let r = 0; r < rounds; r++) {
    const a = x.slice(), b = z.slice();
    for (let i = 1; i < p.n - 1; i++) { a[i] = (x[i - 1] + 2 * x[i] + x[i + 1]) / 4; b[i] = (z[i - 1] + 2 * z[i] + z[i + 1]) / 4; }
    x = a; z = b;
  }
  const flat = new Float32Array(p.n * 2);
  for (let i = 0; i < p.n; i++) { flat[i * 2] = x[i]; flat[i * 2 + 1] = z[i]; }
  return pathOf(flat, 1);
}

export interface At { x: number; z: number; dx: number; dz: number }
/** The point s metres along, and which way the path runs there. Before its start and past its end it goes straight on. */
export function along(p: Path, s: number, out: At): At {
  const f = s / p.step, i = f <= 0 ? 0 : f >= p.n - 1 ? p.n - 2 : Math.floor(f), t = f - i;
  const ax = p.x[i], az = p.z[i], bx = p.x[i + 1] - ax, bz = p.z[i + 1] - az, l = Math.hypot(bx, bz) || 1e-6;
  out.x = ax + bx * t; out.z = az + bz * t; out.dx = bx / l; out.dz = bz / l;
  return out;
}

/** The part of a line from s0 to s1, moved `off` metres to its right (x east, z south), forward or back. */
export function beside(p: Path, s0: number, s1: number, off: number, back = false): Path {
  const n = Math.max(2, Math.round(Math.abs(s1 - s0)) + 1), q = new Float32Array(n * 2), a: At = { x: 0, z: 0, dx: 0, dz: 0 }, b: At = { x: 0, z: 0, dx: 0, dz: 0 };
  for (let i = 0; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / (n - 1), k = (back ? n - 1 - i : i) * 2;
    along(p, s, a);
    // the way the road runs over a few metres, so that a kink in it does not fold the line beside it
    const l = along(p, Math.max(0, s - 1.5), b), lx = l.x, lz = l.z, r = along(p, Math.min(p.len, s + 1.5), b), dx = r.x - lx, dz = r.z - lz, d = Math.hypot(dx, dz) || 1;
    q[k] = a.x - (dz / d) * off;
    q[k + 1] = a.z + (dx / d) * off;
  }
  return pathOf(q, 1);
}

/** Nearest place on a path to a point. */
export function nearestOn(p: Path, x: number, z: number): { s: number; d: number } {
  let best = Infinity, s = 0;
  for (let i = 0; i < p.n - 1; i++) {
    const ax = p.x[i], az = p.z[i], bx = p.x[i + 1] - ax, bz = p.z[i + 1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))), d = (ax + bx * t - x) ** 2 + (az + bz * t - z) ** 2;
    if (d < best) { best = d; s = (i + t) * p.step; }
  }
  return { s, d: Math.sqrt(best) };
}

/** Things on a plan, found by where they are. */
export class Cells<T> {
  private readonly m = new Map<number, T[]>();
  constructor(readonly size: number) {}
  private key(i: number, j: number): number { return (i + 4096) * 8192 + j + 4096; }
  add(x: number, z: number, v: T): void {
    const k = this.key(Math.floor(x / this.size), Math.floor(z / this.size)), l = this.m.get(k);
    if (l) l.push(v); else this.m.set(k, [v]);
  }
  /** Everything filed in cells that a square of half-width r touches. */
  near(x: number, z: number, r: number, f: (v: T) => void): void {
    const s = this.size;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
      const l = this.m.get(this.key(i, j));
      if (l) for (const v of l) f(v);
    }
  }
}

export interface Strand { p: number[]; /** its height at each point */ y: number[]; a: number; b: number; from: number }
/** Cut lines wherever they touch or cross, and number the places their ends share. Lines over a bridge (`up`) do not cross those
 *  under it; where the height of every point is given (`tall`), that says which passes over which. */
type Woven = { strands: Strand[]; nodes: { x: number; z: number; y: number }[] };
export const weave = (...a: Parameters<typeof weaving>): Woven => atOnce(weaving(...a));
/** The same, and it can be put down at every `yield` (breath.ts). */
export function* weaving(lines: number[][], tol: number, up: boolean[] = [], tall?: number[][]): Generator<void, Woven> {
  const high = (l: number, i: number, t: number): number => (tall ? tall[l][i] + ((tall[l][i + 1] ?? tall[l][i]) - tall[l][i]) * t : 0);
  const segs = new Cells<[number, number]>(16), cuts: number[][] = lines.map(() => []);
  const run = lines.map((p) => { const r = [0]; for (let i = 2; i < p.length; i += 2) r.push(r[r.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return r; });
  for (const [l, p] of lines.entries()) {
    yield;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const n = Math.max(1, Math.ceil((run[l][i + 1] - run[l][i]) / 12));
      for (let k = 0; k <= n; k++) segs.add(p[i * 2] + ((p[i * 2 + 2] - p[i * 2]) * k) / n, p[i * 2 + 1] + ((p[i * 2 + 3] - p[i * 2 + 1]) * k) / n, [l, i]);
    }
  }
  for (const [l, p] of lines.entries()) {
    yield;
    for (const e of [0, p.length - 2]) segs.near(p[e], p[e + 1], 8, ([m, i]) => {
      if (m === l) return;
      const q = lines[m], ax = q[i * 2], az = q[i * 2 + 1], bx = q[i * 2 + 2] - ax, bz = q[i * 2 + 3] - az, L2 = bx * bx + bz * bz || 1;
      const t = Math.max(0, Math.min(1, ((p[e] - ax) * bx + (p[e + 1] - az) * bz) / L2));
      if (Math.hypot(ax + bx * t - p[e], az + bz * t - p[e + 1]) < tol && Math.abs(high(m, i, t) - high(l, e / 2, 0)) < OVER) cuts[m].push(run[m][i] + t * Math.sqrt(L2));
    });
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2] - ax, bz = p[i * 2 + 3] - az, L = Math.hypot(bx, bz);
      segs.near(ax + bx / 2, az + bz / 2, L / 2 + 8, ([m, j]) => {
        if (m <= l || (!tall && !up[l] !== !up[m])) return;
        const q = lines[m], cx = q[j * 2], cz = q[j * 2 + 1], dx = q[j * 2 + 2] - cx, dz = q[j * 2 + 3] - cz, D = bx * dz - bz * dx;
        if (Math.abs(D) < 1e-6) return;
        const t = ((cx - ax) * dz - (cz - az) * dx) / D, u = ((cx - ax) * bz - (cz - az) * bx) / D;
        if (t < 0 || t > 1 || u < 0 || u > 1 || Math.abs(high(l, i, t) - high(m, j, u)) > OVER) return;
        cuts[l].push(run[l][i] + t * L);
        cuts[m].push(run[m][j] + u * Math.hypot(dx, dz));
      });
    }
  }
  const nodes: { x: number; z: number; y: number }[] = [], where = new Cells<number>(8), strands: Strand[] = [];
  const nodeAt = (x: number, z: number, y: number): number => {
    let best = -1, bd = tol;
    where.near(x, z, tol, (i) => { const d = Math.hypot(nodes[i].x - x, nodes[i].z - z); if (d < bd && Math.abs(nodes[i].y - y) < OVER) { bd = d; best = i; } });
    if (best < 0) { best = nodes.length; nodes.push({ x, z, y }); where.add(x, z, best); }
    return best;
  };
  for (const [l, p] of lines.entries()) {
    yield;
    const L = run[l][run[l].length - 1], at = [0];
    for (const c of cuts[l].sort((a, b) => a - b)) if (c > at[at.length - 1] + tol && c < L - tol) at.push(c);
    at.push(L);
    for (let k = 0; k < at.length - 1; k++) {
      const q: number[] = [], y: number[] = [], put = (s: number): void => {
        let i = 1;
        while (i < run[l].length - 1 && run[l][i] < s) i++;
        const t = (s - run[l][i - 1]) / (run[l][i] - run[l][i - 1] || 1);
        q.push(p[i * 2 - 2] + (p[i * 2] - p[i * 2 - 2]) * t, p[i * 2 - 1] + (p[i * 2 + 1] - p[i * 2 - 1]) * t);
        y.push(high(l, i - 1, t));
      };
      put(at[k]);
      for (let i = 0; i < run[l].length; i++) if (run[l][i] > at[k] + 0.05 && run[l][i] < at[k + 1] - 0.05) { q.push(p[i * 2], p[i * 2 + 1]); y.push(high(l, i, 0)); }
      put(at[k + 1]);
      const e = q.length - 2, a = nodeAt(q[0], q[1], y[0]), b = nodeAt(q[e], q[e + 1], y[y.length - 1]);
      if (a === b && lengthOf(q) < 6) continue;
      q[0] = nodes[a].x; q[1] = nodes[a].z; q[e] = nodes[b].x; q[e + 1] = nodes[b].z;
      strands.push({ p: q, y, a, b, from: l });
    }
  }
  return { strands, nodes };
}

// ---------------------------------------------------------------------------------------------------------------- roads

const at0: At = { x: 0, z: 0, dx: 0, dz: 0 };
/** strips that cars stand on */
export const STAND = new Set<StripUse>(['park', 'angled', 'square', 'half']);

/** Heights told at the points of a line, for even steps along it. */
function levels(p: number[], y: number[], n: number): Float32Array {
  const run = [0], out = new Float32Array(n);
  for (let i = 2; i < p.length; i += 2) run.push(run[run.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  for (let k = 0, i = 1; k < n; k++) {
    const s = (k / (n - 1)) * run[run.length - 1];
    while (i < run.length - 1 && run[i] < s) i++;
    out[k] = y[i - 1] + (y[i] - y[i - 1]) * Math.min(1, (s - run[i - 1]) / (run[i] - run[i - 1] || 1));
  }
  return out;
}

export class Roads {
  readonly nodes: Node[] = [];
  readonly roads: Road[] = [];
  readonly lanes: Lane[] = [];
  readonly turns: Turn[] = [];
  readonly crosses: Cross[] = [];
  readonly signals: Signal[] = [];
  readonly left: boolean;
  readonly decks: Decks;
  /** points along every centreline, for "what road is this by?" */
  readonly find = new Cells<{ road: Road; s: number; x: number; z: number }>(16);

  constructor(readonly doc: WorldDoc, readonly built: Built) {
    this.left = doc.traffic?.left ?? drivesLeft(doc.place.cc);
    this.decks = new Decks(doc);
    const src = doc.streets.filter((s) => CARRIAGE.has(s.c) && s.w >= (s.x ? 2.6 : 3.4));
    if (!src.length) return;
    const flat = src.map((s) => { const q: number[] = []; for (let i = 0; i < s.p.length; i += 3) q.push(s.p[i], s.p[i + 2]); return q; }), tall = src.map((s) => s.p.filter((_, i) => i % 3 === 1));
    const { strands, nodes } = weave(flat, 1.5, [], tall);
    // where big roads really meet the map has a point that both go through; without one, one passes over the other
    const pts = new Cells<{ x: number; z: number; of: Set<number> }>(4);
    src.forEach((s, l) => { if (lengthOf(flat[l]) < 30) this.short.add(l); if ((RANK[s.c] ?? 0) > 4) for (let i = 0; i < flat[l].length; i += 2) {
      const x = flat[l][i], z = flat[l][i + 1];
      let own: { x: number; z: number; of: Set<number> } | null = null;
      pts.near(x, z, 0.4, (p) => { if (Math.hypot(p.x - x, p.z - z) < 0.4) own ??= p; });
      if (!own) pts.add(x, z, (own = { x, z, of: new Set() }));
      own.of.add(l);
    } });
    this.knots = pts;
    this.longs = flat.map((q) => lengthOf(q));
    this.join(strands, nodes, src);
  }

  private longs: number[] = [];
  private knots: Cells<{ x: number; z: number; of: Set<number> }> | null = null;
  /** lines so short that they are part of a junction */
  private readonly short = new Set<number>();
  /** Does one get from one big road to another at this junction, by the points where the map joins them? */
  private joined(n: Node, a: Road, b: Road): boolean {
    if (a.rank < 5 || b.rank < 5 || !this.knots || a.src.some((q) => b.src.includes(q))) return true;
    const seen = new Set(a.src), near: Set<number>[] = [];
    this.knots.near(n.x, n.z, 45, (p) => { if (p.of.size > 1) near.push(p.of); });
    for (let more = true; more;) { more = false; for (const s of near) if ([...s].some((q) => seen.has(q))) for (const q of s) if (!seen.has(q)) { if (b.src.includes(q)) return true; if (this.short.has(q)) { seen.add(q); more = true; } } }
    return false;
  }

  private join(strands: Strand[], pts: { x: number; z: number; y: number }[], src: WorldDoc['streets']): void {
    interface E { p: number[]; y: number[]; a: number; b: number; c: string; w: number; n: string | null; o: -1 | 0 | 1; up: boolean; x: Strip[] | null; src: number[] }
    let E: E[] = strands.map((s) => { const q = src[s.from]; return { p: s.p, y: s.y, a: s.a, b: s.b, c: q.c, w: q.w, n: q.n, o: q.o ?? 0, up: !!q.b, x: q.x?.length ? q.x : null, src: [s.from] }; });
    const r = this.doc.rings[0], edge = (x: number, z: number): boolean => Math.abs(x - r.cx) > r.half - 5 || Math.abs(z - r.cz) > r.half - 5;
    const degree = (): number[] => { const d = pts.map(() => 0); for (const e of E) { d[e.a]++; d[e.b]++; } return d; };

    // the builder leaves out pieces under 8 m; put them back where an end stops just short of another
    let deg = degree();
    const pc = new Cells<number>(16);
    pts.forEach((p, i) => { if (deg[i]) pc.add(p.x, p.z, i); });
    for (const e of [...E]) for (const i of [e.a, e.b]) {
      if (deg[i] !== 1 || edge(pts[i].x, pts[i].z)) continue;
      let best = -1, bd = 8.6;
      pc.near(pts[i].x, pts[i].z, 9, (j) => { const d = Math.hypot(pts[j].x - pts[i].x, pts[j].z - pts[i].z); if (j !== i && j !== e.a && j !== e.b && d < bd && Math.abs(pts[j].y - pts[i].y) < OVER) { bd = d; best = j; } });
      if (best >= 0) { E.push({ ...e, p: [pts[i].x, pts[i].z, pts[best].x, pts[best].z], y: [pts[i].y, pts[best].y], a: i, b: best, ...(e.b === i ? {} : { o: -e.o as -1 | 0 | 1, x: e.x && mirrored(e.x) }) }); deg[i]++; deg[best]++; }
    }

    // a road drawn in pieces is one road
    const at = pts.map(() => [] as E[]);
    for (const e of E) { at[e.a].push(e); at[e.b].push(e); }
    const turned = (e: E): void => { const q: number[] = []; for (let i = e.p.length - 2; i >= 0; i -= 2) q.push(e.p[i], e.p[i + 1]); e.p = q; e.y = [...e.y].reverse(); [e.a, e.b] = [e.b, e.a]; e.o = -e.o as -1 | 0 | 1; if (e.x) e.x = mirrored(e.x); };
    const like = (p: Strip[] | null, q: Strip[] | null): boolean => p === q || (!!p && !!q && p.length === q.length && p.every((s, i) => s[2] === q[i][2] && s[3] === q[i][3] && Math.abs(s[0] - q[i][0]) < 0.06 && Math.abs(s[1] - q[i][1]) < 0.06));
    const gone = new Set<E>();
    at.forEach((l, i) => {
      if (l.length !== 2 || l[0] === l[1]) return;
      const [p, q] = l;
      if (p.c !== q.c || p.w !== q.w || p.up !== q.up || edge(pts[i].x, pts[i].z)) return;
      if (p.b !== i) turned(p);
      if (q.a !== i) turned(q);
      if (p.o !== q.o || p.a === q.b || !like(p.x, q.x)) return;
      p.p.push(...q.p.slice(2));
      p.y.push(...q.y.slice(1));
      p.b = q.b;
      p.src = [...new Set([...p.src, ...q.src])];
      p.n ??= q.n;
      gone.add(q);
      at[q.b][at[q.b].indexOf(q)] = p;
    });
    E = E.filter((e) => !gone.has(e));

    // ends a few metres apart are one junction: a street that crosses a divided road does it in one go
    const into = pts.map((_, i) => i), root = (i: number): number => (into[i] === i ? i : (into[i] = root(into[i])));
    deg = degree();
    // (and so is a link that lies on the road it runs into from end to end, where two come together at a narrow angle: whoever was on it stood in the way of all on that)
    const upon = (e: E): boolean => lengthOf(e.p) < 45 && [...at[e.a], ...at[e.b]].some((f) => {
      if (f === e || gone.has(f) || f.up !== e.up || (RANK[f.c] ?? 0) < (RANK[e.c] ?? 0) || lengthOf(f.p) < lengthOf(e.p)) return false;
      const on = pathOf(f.p, 1), own = pathOf(e.p, 1);
      for (let i = 0; i < own.n; i++) { const q = nearestOn(on, own.x[i], own.z[i]); if (q.d > (e.w + f.w) / 2 - 1.5 || q.s < 0.01 && q.d > 1 || q.s > on.len - 0.01 && q.d > 1) return false; }
      return true;
    });
    for (const e of E) if (e.a !== e.b && deg[e.a] > 1 && deg[e.b] > 1 && (lengthOf(e.p) < Math.max(13, Math.min(e.w, 12) + 6) || upon(e))) {
      const a = root(e.a), b = root(e.b);
      if (a !== b && Math.hypot(pts[a].x - pts[b].x, pts[a].z - pts[b].z) < 30) into[a] = b;
      gone.add(e);
    }
    E = E.filter((e) => !gone.has(e));
    const sum = new Map<number, { x: number; z: number; n: number; node: Node }>();
    pts.forEach((p, i) => {
      if (!at[i].length) return;
      const k = root(i), s = sum.get(k) ?? { x: 0, z: 0, n: 0, node: { id: 0, x: 0, z: 0, y: p.y, arms: [], gate: false, signal: null, turns: [], into: [], rides: [], rule: 'main' } };
      s.x += p.x; s.z += p.z; s.n++;
      s.node.gate ||= edge(p.x, p.z);
      sum.set(k, s);
    });
    for (const e of E) {
      if (lengthOf(e.p) < 4) continue;
      const na = sum.get(root(e.a))!, nb = sum.get(root(e.b))!;
      for (const s of [na, nb]) if (!s.node.arms.length) { s.node.id = this.nodes.length; s.node.x = s.x / s.n; s.node.z = s.z / s.n; this.nodes.push(s.node); }
      let line = soften(pathOf(e.p, 1), 5), w = e.w;
      const [near, far] = e.up ? [w / 2 + 3, w / 2 + 3] : this.walls(line, w / 2 + 3), short = w / 2 + 1.3;
      let walls = Math.min(near, far);
      if (walls < short && !e.x) {
        // houses stand closer than the map's width allows: move over to the middle of what is really there, and make do with it.
        // A road whose section is told has been fitted between them already, and is painted where it lies
        const over = Math.max(-2, Math.min(2, (near - far) / 2));
        if (Math.abs(over) > 0.3) line = beside(line, 0, line.len, over);
        walls = Math.min(near - over, far + over);
        w = Math.min(w, Math.max(2.6, Math.min(2 * (walls - 1.3), w + 0.6 - 2 * Math.abs(over))));
      }
      const m = along(line, line.len / 2, at0), town = Math.max(this.built.density(m.x, m.z), this.built.density(line.x[0], line.z[0]), this.built.density(line.x[line.n - 1], line.z[line.n - 1])) >= 0.02;
      const road: Road = { id: this.roads.length, c: e.c, w, drawn: e.w, walls, name: e.n, a: na.node.id, b: nb.node.id, line, lanes: [[], []], oneway: e.o, bays: [false, false], rank: RANK[e.c] ?? 0, deck: e.up,
        src: e.src, strips: e.x ?? [], told: !!e.x, cycles: [null, null], pockets: [null, null], y: levels(e.p, e.y, line.n), town, open: e.src.every((i) => !!src[i].f), private: e.src.every((i) => !!src[i].v), buried: e.src.some((i) => !!src[i].u), limit: e.src.every((i) => src[i].l === src[e.src[0]].l) ? src[e.src[0]]?.l ?? 0 : 0, lawns: e.src.some((i) => !!src[i].g), trade: Math.max(0, ...e.src.map((i) => src[i].s ?? 0)), known: Math.max(0, ...e.src.map((i) => src[i].k ?? 0)), barred: e.up ? this.decks.barred(m.x, m.z) : [] };
      this.roads.push(road);
      for (let s = 0; s <= line.len; s += 3) { along(line, s, at0); this.find.add(at0.x, at0.z, { road, s, x: at0.x, z: at0.z }); }
      for (const end of [0, 1] as const) {
        const m = Math.min(line.len / 2, 12), p = along(line, end ? line.len - m : m, at0), px = p.x, pz = p.z, q = along(line, end ? line.len : 0, at0);
        const dx = px - q.x, dz = pz - q.z, d = Math.hypot(dx, dz) || 1;
        (end ? nb : na).node.arms.push({ road, end, dx: dx / d, dz: dz / d, cut: 0, cross: null, phase: 0 });
      }
    }
    // a bridge has nobody's house on it: it is in a town where the roads it joins are
    for (let k = 0; k < 4; k++) for (const r of this.roads) if (r.deck && !r.town) r.town = [r.a, r.b].some((n) => this.nodes[n].arms.some((a) => a.road.town));
    this.dual();
    // a big road that stops short goes on over a bridge or into a tunnel, which the ground does not show
    // a big road that ends nowhere goes on in truth; a scrap of one between two such ends goes nowhere at all
    const loose = (id: number): boolean => { const n = this.nodes[id]; return n.arms.length === 1 && (!n.gate || !!n.short); };
    for (const n of this.nodes) if (n.arms.length === 1 && n.arms[0].road.rank >= 4 && !n.gate) { const r = n.arms[0].road; if (r.line.len > 250 || !loose(r.a) || !loose(r.b)) n.gate = n.short = true; }
  }

  /** How high a road lies s metres along. */
  level(r: Road, s: number): number {
    const f = Math.max(0, Math.min(r.y.length - 1, s / r.line.step)), i = Math.min(r.y.length - 2, Math.floor(f));
    return r.y[i] + (r.y[i + 1] - r.y[i]) * (f - i);
  }

  /** How far from the line of a road its carriageway ends, on the right (1) or the left: over a bridge the line need not be its middle. */
  kerb(r: Road, side: 1 | -1): number { return r.told ? (side > 0 ? r.strips[r.strips.length - 1][1] : -r.strips[0][0]) : r.w / 2; }

  /** How far to the right and left of a road's middle its houses begin, going by the closest tenth of them. */
  private walls(p: Path, most: number): [number, number] {
    return ([1, -1] as const).map((side) => {
      const d: number[] = [];
      for (let s = 2; s < p.len - 1; s += 3) {
        along(p, s, at0);
        let o = 0;
        while (o < most && !this.built.solid(at0.x - at0.dz * o * side, at0.z + at0.dx * o * side)) o += 0.5;
        d.push(o);
      }
      return d.length ? d.sort((a, b) => a - b)[Math.floor(d.length * 0.12)] : most;
    }) as [number, number];
  }

  /** Two roads of a kind running side by side are the two halves of one; where the map's widths make them overlap, they share. */
  private dual(): void {
    const fair = this.roads.map((r) => r.w), told = this.roads.some((r) => r.oneway); // a map that knows of one-way streets knows them all
    for (const r of this.roads) {
      if (r.rank < 3) continue;
      let side = 0;
      for (const t of [0.5, 0.25, 0.75]) {
        const m = along(r.line, r.line.len * t, { x: 0, z: 0, dx: 0, dz: 0 });
        this.find.near(m.x, m.z, 26, (f) => {
          const o = f.road;
          if (o === r || o.rank < 3 || o.deck !== r.deck) return;
          const q = along(o.line, f.s, at0), c = q.dx * m.dx + q.dz * m.dz, ox = f.x - m.x, oz = f.z - m.z, ahead = ox * m.dx + oz * m.dz, right = -ox * m.dz + oz * m.dx, d = Math.abs(right);
          if (Math.abs(c) < 0.93 || Math.abs(ahead) > 4 || d < 3) return;
          if (d < (r.w + o.w) / 2) fair[r.id] = Math.min(fair[r.id], Math.max(3, (2 * d * r.w) / (r.w + o.w)));
          if (t === 0.5 && !side && d > 5 && o.c === r.c && (o.name === r.name || !o.name || !r.name)) side = Math.sign(right);
        });
      }
      // the other half lies on the left of someone who keeps right
      if (side && !told && !r.told) r.oneway = (side < 0) !== this.left ? 1 : -1;
    }
    for (const r of this.roads) if (!r.told) r.w = fair[r.id];
  }

  /** People cross here. Close to a junction it belongs to that junction. */
  addCross(road: Road, s: number, made = false, jay = false): Cross {
    for (const c of this.crosses) if (c.road === road && !c.inner && Math.abs(c.s - s) < 3.2) { c.made &&= made; if (!jay) delete c.jay; return c; }
    const c: Cross = { id: this.crosses.length, road, s, node: null, arm: null, on: 0, want: 0, cars: 0, patience: 0, made, ...(jay ? { jay } : {}) };
    this.crosses.push(c);
    return c;
  }

  /** A walk goes over the middle of a junction, where no one road is crossed: whoever drives over it there has to mind it all the same. */
  addInner(p: At, q: At): Cross | null {
    const x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, n = this.nodes.reduce<Node | null>((a, b) => (b.arms.length > 1 && Math.hypot(b.x - x, b.z - z) < Math.min(a ? Math.hypot(a.x - x, a.z - z) : 1e9, 24) ? b : a), null);
    if (!n) return null;
    const { road, end } = n.arms[0], c: Cross = { id: this.crosses.length, road, s: end ? road.line.len : 0, node: n, arm: null, on: 0, want: 0, cars: 0, patience: 0, made: true, inner: [p.x, p.z, q.x, q.z] };
    this.crosses.push(c);
    return c;
  }

  /** How far back from each junction its arms begin. Called before crossings are known, and again after. */
  cuts(): void {
    for (const x of this.crosses) if (!x.inner) x.node = x.arm = null;
    for (const n of this.nodes) for (const a of n.arms) {
      const w = a.road.w, L = a.road.line.len;
      let c = 0, most = Math.min(34, L * 0.44);
      for (const o of n.arms) {
        if (o === a) continue;
        const cos = a.dx * o.dx + a.dz * o.dz, sin = Math.max(cos > 0.9 && a.road.rank > 4 ? 0.1 : 0.42, Math.sqrt(Math.max(0, 1 - cos * cos)));
        if (cos > 0.9 && a.road.rank > 4) most = Math.min(85, L * 0.44); // two roads that run into one lie side by side for long
        c = Math.max(c, cos < -0.94 ? (n.arms.length > 2 ? 0 : 1) : (o.road.w / 2 + (w / 2) * Math.max(0, cos)) / sin + 2.6);
      }
      // a junction drawn as several points: measure from the road's own end
      const p = along(a.road.line, a.end ? L : 0, at0), back = (n.x - p.x) * a.dx + (n.z - p.z) * a.dz;
      if (n.arms.length > 2) c = Math.max(2, c + Math.min(0, back) * 0.5);
      a.cross = null;
      // the crossings there one after the other, as far as the arm can reach back: they are one to whoever waits at them
      const mine = this.crosses.filter((x) => x.road === a.road && !x.inner && !x.jay && (!x.arm || x.arm === a)).map((x) => ({ x, d: a.end ? L - x.s : x.s })).sort((p, q) => p.d - q.d || p.x.id - q.x.id);
      if (n.arms.length > 2) for (const { x, d } of mine) {
        if (d > c + 9 || d + 1.8 > most) break;
        a.cross ??= x;
        x.node = n; x.arm = a;
        c = Math.max(c, d + 2.6);
      }
      a.cut = Math.min(c, most);
    }
  }

  /** Lanes, turns, signals. After the crossings. */
  *lay(): Generator<void, void> {
    this.cuts();
    yield;
    const cut = (r: Road, end: 0 | 1): number => this.nodes[end ? r.b : r.a].arms.find((a) => a.road === r && a.end === end)!.cut;
    const keep = this.left ? -1 : 1;
    for (const r of this.roads) {
      if (!r.told) { if (r.w < (r.oneway ? 2.7 : 4.2)) continue; r.strips = this.guess(r); }
      if (this.blocked(r)) continue; // no car gets through here
      const s0 = cut(r, 0), s1 = r.line.len - cut(r, 1);
      if (s1 - s0 < 1) continue;
      const put = (dir: 0 | 1, index: number, off: number, room: [number, number], use: Lane['use'], more: { from?: number; to?: number; pocket?: boolean; shared?: 0 | 1 | 2 } = {}): Lane => {
        const from = more.from ?? s0, to = more.to ?? s1, p = beside(r.line, from, to, off, dir === 1), node = this.nodes[dir ? r.a : r.b], shared = more.shared ?? 0;
        const lane: Lane = { ...p, id: this.lanes.length, road: r, dir, index, node, turns: [], crosses: [], v: new Float32Array(p.n), use, room: dir ? [room[1], room[0]] : room, pocket: !!more.pocket, shared, r0: dir ? to : from, r1: dir ? from : to, gives: 0,
          driven: false, big: false, bus: false, ridden: false, stop: p.len };
        const limit = (r.town ? this.doc.traffic?.speed_town ?? 45 : this.doc.traffic?.speed_open ?? 85) / 3.6, wide = room[0] + room[1], pace = PACE[r.c] ?? PACE.unknown;
        // (a sign holds people back, or lets them go a third faster than on others of its kind)
        const usual = limit * pace[r.town ? 0 : 1], top = Math.max(3.5, r.limit ? Math.min(usual * 1.35, Math.max(r.limit / 3.96, usual * 0.6)) : usual) * (shared ? 0.75 : wide < 3 && r.bays.some((b) => b) ? 0.85 : 1);
        for (let i = 0; i < p.n; i++) {
          const a = Math.max(0, i - 3), b = Math.min(p.n - 1, i + 3), t = (a + b) >> 1;
          const h0 = Math.atan2(p.x[t] - p.x[a], p.z[t] - p.z[a]), h1 = Math.atan2(p.x[b] - p.x[t], p.z[b] - p.z[t]);
          const bend = Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0))) / Math.max(1, ((b - a) / 2) * p.step);
          lane.v[i] = Math.min(top, Math.sqrt(2.2 / Math.max(bend, 1e-3)));
        }
        for (let i = p.n - 2; i >= 0; i--) lane.v[i] = Math.min(lane.v[i], Math.sqrt(lane.v[i + 1] ** 2 + 3.4 * p.step));
        this.lanes.push(lane);
        (use === 'cycle' ? node.rides : node.into).push(lane);
        return lane;
      };
      r.bays = [r.strips.some((q) => STAND.has(q[2]) && q[1] <= 0), r.strips.some((q) => STAND.has(q[2]) && q[0] >= 0)];
      const mine = r.strips.filter((q) => (q[2] === 'cars' || q[2] === 'bus') && !this.shut(r, (q[0] + q[1]) / 2));
      for (const d of [0, 1] as const) {
        // from the middle of the road to its kerb: on the driver's right where one keeps right
        const l = mine.filter((q) => q[3] === (d ? -1 : 1)).sort((p, q) => (p[0] - q[0]) * keep * (d ? -1 : 1));
        l.forEach(([a, b, use], i) => r.lanes[d].push(put(d, i, (a + b) / 2, [(b - a) / 2, (b - a) / 2], use as 'cars' | 'bus')));
      }
      for (const [a, b, use, way] of mine) if (!way && use === 'cars') {
        // one strip for both ways: each to its own side of it, or by turns
        const wide = b - a, o = wide >= PASS + (r.line.len < 200 ? 6 * crook(r.line) : 0) ? wide / 2 - 1.12 : 0, mid = (a + b) / 2, shared = o ? 1 : 2;
        for (const d of [0, 1] as const) { const off = mid + o * keep * (d ? -1 : 1); r.lanes[d].push(put(d, 0, off, [off - a, b - off], 'cars', { shared })); }
      }
      for (const [a, b, use, way] of r.strips) {
        if (use === 'cycle') for (const d of [0, 1] as const) if (way !== (d ? 1 : -1) && !r.cycles[d]) {
          const off = way ? (a + b) / 2 : (a + b) / 2 + ((b - a) / 4) * keep * (d ? -1 : 1);
          r.cycles[d] = put(d, -1, off, way ? [(b - a) / 2, (b - a) / 2] : [(b - a) / 4, (b - a) / 4], 'cycle');
        }
        // the lane in the middle is somewhere to wait to turn off, at either end
        if (use === 'turn') for (const d of [0, 1] as const) {
          const n = this.nodes[d ? r.a : r.b], long = Math.min(36, (s1 - s0) * 0.42);
          if (n.arms.length > 2 && long > 13 && r.lanes[d].length) r.pockets[d] = put(d, 0, (a + b) / 2, [(b - a) / 2, (b - a) / 2], 'cars', { from: d ? s0 : s1 - long, to: d ? s0 + long : s1, pocket: true });
        }
      }
      yield;
    }
    for (const step of [this.byTurns, this.passed, this.apart, this.given]) { step.call(this); yield; }
    for (const x of this.crosses) if (!x.arm && !x.inner) for (const d of [0, 1] as const) for (const l of [...x.road.lanes[d], x.road.cycles[d], x.road.pockets[d]]) {
      if (!l) continue;
      const p = along(x.road.line, x.s, at0), s = nearestOn(l, p.x, p.z).s;
      if (s > 0.2 && s < l.len - 0.2) l.crosses.push({ s, cross: x });
    }
    for (const l of this.lanes) l.crosses.sort((a, b) => a.s - b.s);
    yield;
    for (const n of this.nodes) { this.connect(n, keep); yield; }
    this.drive((l) => l.use === 'cars', false, (l) => { l.driven = true; });
    yield;
    this.drive((l) => l.use !== 'cycle' && l.shared < 2 && l.road.w >= (l.road.open && l.road.rank > 2 ? 6.5 : 9) && l.room[0] + l.room[1] >= 2.95, false, (l) => { l.big = true; });
    this.drive((l) => l.big && l.road.rank >= 3 && !l.road.barred.includes('bus'), false, (l) => { l.bus = true; });
    this.drive((l) => l.road.rank < 6 && l.use !== 'bus' && !l.pocket, true, (l) => { l.ridden = true; });
    this.light();
    this.order();
  }

  /** What an old world does not say: a section made out from the width alone. */
  private guess(r: Road): Strip[] {
    const m = along(r.line, r.line.len / 2, at0), town = this.built.density(m.x, m.z), keep = this.left ? -1 : 1, out: Strip[] = [];
    const sides = !PARKABLE.has(r.c) || r.deck || town < 0.02 ? 0 : r.oneway ? (r.w >= 6.6 ? 2 : r.w >= 4.8 ? 1 : 0) : r.w >= 7.6 ? 2 : r.w >= 6 ? 1 : 0;
    const which = hash(r.id, 5) < 0.5, left = sides === 2 || (sides === 1 && which) ? 2 : 0, right = sides === 2 || (sides === 1 && !which) ? 2 : 0, a = -r.w / 2 + left, free = r.w - left - right;
    if (left) out.push([-r.w / 2, a, 'park', 0]);
    const n = r.oneway ? Math.max(1, Math.min(4, Math.floor(free / 2.9))) : free < 5.2 ? 1 : 2 * (free >= 17 ? 3 : free >= 11 ? 2 : 1), lw = Math.min(3.6, free / n), a0 = a + (free - lw * n) / 2;
    for (let i = 0; i < n; i++) out.push([a0 + i * lw, a0 + (i + 1) * lw, 'cars', r.oneway || (n === 1 ? 0 : ((i < n / 2 ? -keep : keep) as -1 | 1))]);
    if (right) out.push([r.w / 2 - 2, r.w / 2, 'park', 0]);
    return out;
  }

  /** Where a strip holds one car at a time, it is one way for the time being, or, where no other such road adjoins it, by turns:
   *  two of those in a row could each fill up with cars that wait for the other. */
  private byTurns(): void {
    const close = this.roads.filter((r) => r.lanes[0][0]?.shared === 2), turns = new Set<Road>(), dead = (r: Road): boolean => [r.a, r.b].some((n) => this.nodes[n].arms.length === 1);
    // (one way all along a street, whatever pieces it is in: if every piece had a way of its own nobody could drive through, and the whole quarter would be dead)
    const list = [...close].sort((p, q) => +dead(q) - +dead(p) || p.id - q.id), done = new Set<Road>(), among = new Set(close), goes = new Map<Road, Lane>();
    const on = (r: Road, n: number): Road | null => {
      const own = this.nodes[n].arms.find((a) => a.road === r);
      let best: Road | null = null, least = -0.75;
      if (own) for (const a of this.nodes[n].arms) if (a.road !== r) { const d = a.dx * own.dx + a.dz * own.dz - (r.name && a.road.name === r.name ? 0.4 : 0); if (d < least) { least = d; best = a.road; } }
      return best;
    };
    for (const first of list) for (const wait = [first]; wait.length;) {
      const r = wait.pop()!;
      if (done.has(r)) continue;
      done.add(r);
      const next = [r.a, r.b].map((n) => on(r, n));
      const free = ![r.a, r.b].some((n) => this.nodes[n].arms.some((a) => a.road !== r && turns.has(a.road)));
      {
        let keep: Lane | undefined;
        [r.a, r.b].forEach((n, e) => { const l = next[e] && goes.get(next[e]!); if (!keep && l) keep = [r.lanes[0][0], r.lanes[1][0]].find((q) => q && (q.node === this.nodes[n]) !== (l.node === this.nodes[n])); });
        keep ??= r.lanes[hash(r.name ? [...r.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7) : r.id, 7) < 0.5 ? 1 : 0][0];
        goes.set(r, keep);
        if (free) turns.add(r); // (by turns, though the street as a whole goes one way)
        else this.close(r.lanes[keep.dir ? 0 : 1][0]);
      }
      for (const q of next) if (q && among.has(q) && !done.has(q)) wait.push(q);
    }
  }
  /** Take a lane out of the traffic. */
  private close(l: Lane): void {
    const r = l.road, all = l.use === 'cycle' ? r.cycles : l.pocket ? r.pockets : null, n = l.use === 'cycle' ? l.node.rides : l.node.into;
    if (all) all[l.dir] = null; else r.lanes[l.dir].splice(r.lanes[l.dir].indexOf(l), 1);
    if (n.includes(l)) n.splice(n.indexOf(l), 1);
    this.closed.add(l);
  }
  private readonly closed = new Set<Lane>();

  /** Nobody drives where people stand in the road to take its picture. */
  private given(): void {
    for (const { road, at } of this.doc.folk?.spots ?? []) if (road && at) for (const l of [...this.lanes]) {
      let on = false;
      for (let s = 1; s < l.len && !on; s += 3) { along(l, s, at0); for (let i = 0; i < at.length && !on; i += 3) on = Math.hypot(at[i] - at0.x, at[i + 1] - at0.z) < 3; }
      if (on && !this.closed.has(l)) this.close(l);
    }
  }

  /** Two big roads that cross at one height without a point in common: one of them passes under the other in truth, and the model
   *  does not know by how much. Cars would queue for a junction that is none, so only the longer road is driven there. */
  private passed(): void {
    const long = (r: Road): number => Math.max(0, ...r.src.map((l) => this.longs[l]));
    for (const n of this.nodes) for (const a of n.arms) for (const b of n.arms) {
      if (a.road === b.road || Math.abs(a.dx * b.dx + a.dz * b.dz) > 0.94 || (a.road.name && a.road.name === b.road.name) || this.joined(n, a.road, b.road) || long(a.road) >= long(b.road)) continue;
      for (const side of a.road.lanes) for (const l of [...side]) this.close(l);
    }
  }

  /** Two roads the map draws closer together than they are broad would have cars drive through each other: the lanes that lie on
   *  another road's are left out, those of the smaller road first, and of its outer ones before its inner. */
  private apart(): void {
    const by = new Cells<{ l: Lane; x: number; z: number; dx: number; dz: number; y: number }>(8), high = (l: Lane, s: number): number => this.level(l.road, l.r0 + (l.r1 - l.r0) * (s / l.len));
    for (const l of this.lanes) if (!this.closed.has(l)) for (let s = 1; s < l.len; s += 3) { along(l, s, at0); by.add(at0.x, at0.z, { l, ...at0, y: high(l, s) }); }
    const worth = (l: Lane): number => l.road.rank * 100 + l.road.w * 2 - l.index * 10 - (l.use === 'cycle' ? 5 : 0) + (l.road.deck ? Math.min(45, l.len / 30) : Math.min(9, l.len / 100)); // a great bridge is not shut for a slip road that hugs it
    for (const l of [...this.lanes].sort((a, b) => worth(a) - worth(b) || a.id - b.id)) {
      if (this.closed.has(l)) continue;
      let on = 0;
      const thin = l.use === 'cycle' ? 0.7 : 0, p: At = { x: 0, z: 0, dx: 0, dz: 0 };
      for (let s = 1; s < l.len; s += 3) {
        along(l, s, p);
        const y = high(l, s);
        let hit = false;
        by.near(p.x, p.z, 4, (o) => { if (o.l.road !== l.road && !this.closed.has(o.l) && Math.abs(o.y - y) < OVER && Math.abs(o.dx * p.dx + o.dz * p.dz) > 0.85 && Math.abs((o.x - p.x) * p.dx + (o.z - p.z) * p.dz) < 2 && Math.abs(-(o.x - p.x) * p.dz + (o.z - p.z) * p.dx) < 2.4 - thin - (o.l.use === 'cycle' ? 0.7 : 0)) hit = true; });
        if (hit) on++;
      }
      if (on * 3 > Math.max(4, l.len * 0.04)) this.close(l);
    }
  }

  /** Does a house stand in a lane? */
  private shut(r: Road, off: number): boolean {
    if (r.deck) return false;
    let hit = 0;
    for (let s = 1; s < r.line.len - 0.5; s += 1) {
      along(r.line, s, at0);
      if ([-0.95, 0, 0.95].some((v) => this.built.solid(at0.x - at0.dz * (off + v), at0.z + at0.dx * (off + v)))) hit++;
    }
    return hit > (r.rank < 3 ? 0 : 3);
  }

  /** Does a house stand in the way? The map draws many a lane through a yard or an arch. A big road is let off a corner that sticks out. */
  private blocked(r: Road): boolean {
    if (r.deck || r.told) return false; // lane by lane, there
    let hit = 0;
    const o = Math.max(0, r.w / 2 - (r.rank < 3 ? 0.25 : 1.3)), side = r.oneway ? [-0.95, 0, 0.95] : [-o, 0, o];
    for (let s = 1; s < r.line.len - 0.5; s += 1) {
      along(r.line, s, at0);
      if (side.some((v) => this.built.solid(at0.x - at0.dz * v, at0.z + at0.dx * v))) hit++;
    }
    return hit > (r.rank < 3 ? 0 : 3);
  }

  /** Is this the end of a road people drive to, or of the yard such a road runs out into? */
  private ends(r: Road, n: Node): boolean {
    if (r.rank > 0) return r.line.len > 150;
    const on = this.nodes[this.nodes[r.a] === n ? r.b : r.a].arms;
    return on.length === 2 && on.some((a) => a.road.rank > 0);
  }

  private connect(n: Node, keep: number): void {
    // whoever else's crossing a turn comes over, as at two junctions a few steps apart
    const paths = this.crosses.map((c) => { if (c.inner) return c.inner; const p = along(c.road.line, c.s, at0), h = c.road.w / 2; return [p.x + p.dz * h, p.z - p.dx * h, p.x - p.dz * h, p.z + p.dx * h]; });
    const middle = this.crosses.filter((c, i) => (c.inner ? c.node === n : !n.arms.some((a) => a.cross === c) && Math.hypot((paths[i][0] + paths[i][2]) / 2 - n.x, (paths[i][1] + paths[i][3]) / 2 - n.z) < 45 && Math.abs(this.level(c.road, c.s) - n.y) < OVER));
    const off = ([x0, z0, x1, z1]: number[], x: number, z: number): number => { const u = x1 - x0, v = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * u + (z - z0) * v) / (u * u + v * v || 1))); return Math.hypot(x0 + u * t - x, z0 + v * t - z); };
    const a: At = { x: 0, z: 0, dx: 0, dz: 0 }, b: At = { x: 0, z: 0, dx: 0, dz: 0 };
    // how far it is from the middle of a lane to the kerb, on the side one turns to
    const beyond = (l: Lane, s: number, hand: number): number => {
      const p = along(l, s, at0), x = p.x, z = p.z, side = ((l.dir ? -1 : 1) * keep * (hand > 0 ? -1 : 1)) as 1 | -1, o = along(l.road.line, nearestOn(l.road.line, x, z).s, at0);
      return Math.max(0, this.kerb(l.road, side) - side * (-(x - o.x) * o.dz + (z - o.z) * o.dx));
    };
    const make = (from: Lane, to: Lane, hand: -1 | 0 | 1, back: boolean, two: boolean): void => {
      along(from, from.len, a); along(to, 0, b);
      const D = a.dx * b.dz - a.dz * b.dx, ex = b.x - a.x, ez = b.z - a.z, gap = Math.hypot(ex, ez);
      let h0 = gap / 3, h1 = gap / 3, g0 = 0, g1 = 0, round = 0;
      if (Math.abs(D) > 0.3) {
        const u = (ex * b.dz - ez * b.dx) / D, v = (ex * a.dz - ez * a.dx) / D; // where the two lanes' lines meet
        if (u > 0.5 && -v > 0.5 && !back) {
          // straight on till it is time to turn: about the corner of the kerb, not across it, and in a sweep on the far side
          const half = Math.abs(Math.tan(Math.atan2(D, a.dx * b.dx + a.dz * b.dz) / 2)), k = Math.max(4.5 + Math.max(beyond(from, from.len, hand), beyond(to, 0, hand)), hand > 0 ? 12 : 0) * half;
          h0 = Math.min(u, k); h1 = Math.min(-v, k);
          g0 = u - h0; g1 = -v - h1;
          round = Math.min(h0, h1) / half;
          h0 *= 0.5523; h1 *= 0.5523;
        }
      }
      if (back) h0 = h1 = 6; else { h0 = Math.min(h0, gap); h1 = Math.min(h1, gap); }
      const q: number[] = [], K = 24;
      if (g0 > 0.1) q.push(a.x, a.z);
      a.x += a.dx * g0; a.z += a.dz * g0;
      const ex1 = b.x, ez1 = b.z;
      b.x -= b.dx * g1; b.z -= b.dz * g1;
      for (let i = 0; i <= K; i++) {
        const t = i / K, m = 1 - t, c0 = m * m * m, c1 = 3 * m * m * t, c2 = 3 * m * t * t, c3 = t * t * t;
        q.push(a.x * (c0 + c1) + a.dx * h0 * c1 + b.x * (c2 + c3) - b.dx * h1 * c2, a.z * (c0 + c1) + a.dz * h0 * c1 + b.z * (c2 + c3) - b.dz * h1 * c2);
      }
      if (g1 > 0.1) q.push(ex1, ez1);
      const p = pathOf(q, 0.7);
      if (!from.road.deck && !to.road.deck) { let hit = 0; for (let i = 2; i < p.n - 2; i++) if (this.built.solid(p.x[i], p.z[i])) hit++; if (hit) return; } // through the corner of a house
      const turn = Math.abs(Math.atan2(D, a.dx * b.dx + a.dz * b.dz));
      const t: Turn = { ...p, id: this.turns.length, node: n, from, to, hand, inner: middle.filter((c) => p.x.some((x, i) => off(paths[c.id], x, p.z[i]) < 1.7)), clash: new Map(), zip: new Set(), v: turn < 0.2 ? 26 : Math.max(2.6, Math.sqrt(2.4 * (round || p.len / turn))), two };
      this.turns.push(t); n.turns.push(t); from.turns.push(t);
    };
    const mesh = this.mesh(n);
    for (const from of [...n.into, ...n.rides]) {
      // which way each arm lies for whoever comes along here
      along(from, from.len, a);
      const ways = n.arms.map((arm) => {
        const sin = a.dx * arm.dz - a.dz * arm.dx, cos = a.dx * arm.dx + a.dz * arm.dz, bend = Math.atan2(sin, cos) * keep; // positive toward the kerb
        const back = n.arms.length === 1 && !n.gate && this.ends(arm.road, n); // where a road just ends, one turns round and drives back
        const outs = arm.road.lanes[arm.end ? 1 : 0], no = (!back && arm.road === from.road && arm.end === (from.dir ? 0 : 1)) || (cos < -0.85 && !back) || (arm.road === from.road && arm.road.a === arm.road.b) || (!back && !this.joined(n, from.road, arm.road));
        return { arm, outs, back, no: no || (!outs.length && !arm.road.cycles[arm.end ? 1 : 0]), hand: (Math.abs(bend) < 0.6 ? 0 : bend > 0 ? -1 : 1) as -1 | 0 | 1 };
      }).filter((w) => !w.no);
      const on = ways.some((w) => !w.hand && w.outs.some((l) => l.use === 'cars')), own = from.road.lanes[from.dir].filter((l) => l.use === 'cars'), M = own.length, k = own.indexOf(from), pocket = from.road.pockets[from.dir];
      for (const { arm, outs, back, hand } of ways) {
        const cars = outs.filter((l) => l.use === 'cars'), bus = outs.find((l) => l.use === 'bus'), strip = arm.road.cycles[arm.end ? 1 : 0], N = cars.length;
        if (from.use === 'cycle') { const to = strip ?? cars[N - 1]; if (to && !back) make(from, to, hand, false, true); continue; }
        if (strip && (from.use === 'bus' || k === M - 1 || (hand > 0 && k === 0)) && !from.pocket && !back) make(from, strip, hand, false, true);
        if (from.pocket) { if (hand > 0 && N) make(from, cars[0], hand, false, false); continue; }
        if (from.use === 'bus') { if (hand <= 0 && (bus ?? cars[N - 1])) make(from, bus ?? cars[N - 1], hand, false, false); continue; }
        if (bus && !hand && k === M - 1) make(from, bus, hand, false, false);
        if (!N) continue;
        if (M > 1 && n.arms.length > 2 && hand) {
          // only the outer lanes turn off, but where the road does not go on, each half its own way
          const i = hand > 0 ? k : M - 1 - k;
          if ((hand > 0 && pocket) || (on ? i > 0 : i >= M / 2)) continue;
          make(from, cars[hand > 0 ? Math.min(i, N - 1) : Math.max(0, N - 1 - i)], hand, back, false);
          continue;
        }
        if (hand) { if (!(hand > 0 && pocket)) make(from, cars[hand < 0 ? N - 1 : 0], hand, back, false); continue; }
        if (mesh.has(from) && mesh.get(from)!.some((l) => cars.includes(l))) { for (const l of mesh.get(from)!) if (cars.includes(l)) make(from, l, 0, false, false); continue; }
        if (own.some((o) => mesh.get(o)?.some((l) => cars.includes(l)))) continue;
        // straight on: into the lane that lies ahead, and into those ahead of nobody
        const at = (l: Lane): number => { along(l, 0, b); return -(b.x - a.x) * a.dz + (b.z - a.z) * a.dx; }, off = (l: Lane): number => { const e = along(l, l.len, b); return -(e.x - a.x) * a.dz + (e.z - a.z) * a.dx; };
        if (n.arms.length > 2 && M + N > 2 && !own.some((l) => l.shared) && Math.hypot((along(cars[0], 0, b), b.x - a.x), b.z - a.z) > 26) {
          // too far over to see which lies ahead: each into the one in its place
          const m = Math.max(M, N);
          for (let i = 0, was = -1; i < m; i++) { const j = Math.floor((i * N) / m); if (Math.floor((i * M) / m) === k && j !== was) make(from, cars[(was = j)], 0, back, false); }
          continue;
        }
        const side = cars.map(at), mine = own.map(off), near = (v: number, of: number[]): number => of.reduce((q, o, i) => (Math.abs(o - v) < Math.abs(of[q] - v) - 0.01 ? i : q), 0);
        const j0 = near(0, side);
        cars.forEach((to, j) => { if (j === j0 || (near(side[j], mine) === k && !mine.some((o, i) => i !== k && near(o, side) === j))) make(from, to, 0, back, false); });
      }
    }
    const swing = (t: Turn): number => { along(t.from, t.from.len, a); along(t.to, 0, b); return a.dx * b.dx + a.dz * b.dz; };
    for (const p of n.turns) for (const q of n.turns) if (p.id < q.id && p.from !== q.from) {
      if (p.to === q.to && !p.two && !q.two && swing(p) > 0.9 && swing(q) > 0.9 && p.len > 8 && q.len > 8) { p.zip.add(q.id); q.zip.add(p.id); } else { const m = this.meet(p, q), one = p.to === q.to; if (m || one) { p.clash.set(q.id, [m ? m[0] : p.len - 4, one ? 1e9 : m![1]]); q.clash.set(p.id, [m ? m[2] : q.len - 4, one ? 1e9 : m![3]]); } }
    }
    this.hang(n);
  }

  /** Where two roads run into one, or one parts into two, their lanes lie side by side in order: each goes on into the one in its place,
   *  and nobody crosses over. From each lane that is told of here, where it leads. */
  private mesh(n: Node): Map<Lane, Lane[]> {
    const out = new Map<Lane, Lane[]>(), p: At = { x: 0, z: 0, dx: 0, dz: 0 }, cars = (l: Lane[]): Lane[] => l.filter((o) => o.use === 'cars' && !o.shared);
    const ins = n.arms.map((a) => ({ a, l: cars(a.road.lanes[a.end ? 0 : 1]) })).filter((q) => q.l.length), outs = n.arms.map((a) => ({ a, l: cars(a.road.lanes[a.end ? 1 : 0]) })).filter((q) => q.l.length);
    const on = (i: (typeof ins)[0], o: (typeof ins)[0]): boolean => { along(i.l[0], i.l[0].len, p); return i.a !== o.a && this.joined(n, i.a.road, o.a.road) && p.dx * o.a.dx + p.dz * o.a.dz > 0.83; };
    const lie = (l: Lane[], a: Arm, s: (o: Lane) => number, way: 1 | -1): Lane[] => { const v = (o: Lane): number => { along(o, s(o), p); return (-(p.x - n.x) * a.dz + (p.z - n.z) * a.dx) * way; }; return [...l].sort((q, r) => v(q) - v(r)); };
    const deal = (f: Lane[], t: Lane[]): void => { const k = Math.max(f.length, t.length); for (let i = 0; i < k; i++) { const a = f[Math.floor((i * f.length) / k)], b = t[Math.floor((i * t.length) / k)], l = out.get(a); if (!l) out.set(a, [b]); else if (!l.includes(b)) l.push(b); } };
    for (const o of outs) { const from = ins.filter((i) => on(i, o)); if (from.length > 1 && from.every((i) => outs.filter((q) => on(i, q)).length === 1)) deal(lie(from.flatMap((i) => i.l), o.a, (l) => l.len, 1), lie(o.l, o.a, () => 0, 1)); }
    for (const i of ins) { const to = outs.filter((o) => on(i, o)); if (to.length > 1 && to.every((o) => ins.filter((q) => on(q, o)).length === 1)) deal(lie(i.l, i.a, (l) => l.len, -1), lie(to.flatMap((o) => o.l), i.a, () => 0, -1)); }
    return out;
  }

  /** A car waiting at its line keeps back from the ways others turn past it. */
  private hang(n: Node): void {
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const l of [...n.into, ...n.rides]) {
      along(l, l.len, p);
      // in a narrow street, room for the tail of whoever swings in
      const next = l.road.lanes[1 - l.dir][0], thin = l.use === 'cycle' ? 0.7 : 0;
      if (next && !thin && !l.shared && n.arms.length > 2 && Math.hypot(next.x[0] - p.x, next.z[0] - p.z) < 2.5) l.stop = l.len - 2.2;
      for (const t of n.turns) if (t.from !== l && !(l.shared === 2 && t.to.road === l.road)) for (let i = 0; i < t.n; i++) {
        const ex = t.x[i] - p.x, ez = t.z[i] - p.z, f = ex * p.dx + ez * p.dz, h = Math.abs(ez * p.dx - ex * p.dz);
        if (f < -14 || f > 1.5 || h > 2.6) continue;
        const k = Math.min(i, t.n - 2), m = Math.abs((t.x[k + 1] - t.x[k]) * p.dx + (t.z[k + 1] - t.z[k]) * p.dz) / t.step;
        if (h < (m > 0.985 ? 1.9 : 2.6) - thin - (t.two ? 0.7 : 0)) l.stop = Math.min(l.stop, l.len + f - 1.5);
      }
      l.stop = Math.max(l.stop, l.len * 0.3);
    }
  }

  /** Would cars on these two ways through a junction touch, and from where to where on each? */
  private meet(a: Turn, b: Turn): [number, number, number, number] | null {
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 }, slim = (a.two ? 0.65 : 0) + (b.two ? 0.65 : 0);
    let a0 = -1, a1 = -1, b0 = 1e9, b1 = -1;
    for (let i = 0; i < a.n; i++) {
      along(a, i * a.step, p);
      for (let j = 0; j < b.n; j++) {
        const d = (p.x - b.x[j]) ** 2 + (p.z - b.z[j]) ** 2;
        if (d > 9) continue;
        const k = Math.min(j, b.n - 2), bx = b.x[k + 1] - b.x[k], bz = b.z[k + 1] - b.z[k], s = Math.abs(p.dx * bz - p.dz * bx) / (b.step || 1);
        if (d < ((s < 0.12 ? 1.96 : 2.9) - slim * 0.7) ** 2) { if (a0 < 0) a0 = i; a1 = i; b0 = Math.min(b0, j); b1 = Math.max(b1, j); }
      }
    }
    return a0 < 0 ? null : [a0 * a.step, a1 * a.step, b0 * b.step, b1 * b.step];
  }

  /** The lanes one may change to from here. */
  sides(l: Lane): Lane[] {
    if (l.use === 'cycle' || l.pocket || l.shared) return [];
    const all = l.road.lanes[l.dir], i = all.indexOf(l), out = [all[i - 1], all[i + 1]].filter((o): o is Lane => !!o && Math.abs(o.index - l.index) === 1);
    if (l.index === 0 && l.road.pockets[l.dir]) out.push(l.road.pockets[l.dir]!);
    return out;
  }

  /** Traffic keeps to lanes from which it can go round for ever: the largest set of them that all reach each other, off the map's edge counting as a way back in. */
  private drive(fit: (l: Lane) => boolean, two: boolean, mark: (l: Lane) => void): void {
    // a lane that ends in nothing for those who stay in it is none to be in
    const dead = new Set<Lane>();
    let found: Lane[] = [];
    for (let more = true; more;) {
      more = false;
      found = this.round((l) => fit(l) && !dead.has(l), two);
      const in_ = new Set(found);
      for (const l of found) if (!l.node.gate && !l.turns.some((t) => in_.has(t.to) && (two || !t.two))) { dead.add(l); more = true; }
    }
    for (const l of found) mark(l);
  }
  private round(fit: (l: Lane) => boolean, two: boolean): Lane[] {
    const N = this.lanes.length, seen = new Int32Array(N + 1).fill(-1), low = new Int32Array(N + 1), on = new Uint8Array(N + 1), st: number[] = [], ok = this.lanes.map((l) => !this.closed.has(l) && fit(l));
    const gatesIn = this.lanes.filter((l) => ok[l.id] && !l.pocket && this.nodes[l.dir ? l.road.b : l.road.a].gate).map((l) => l.id);
    const next = (i: number): number[] => (i === N ? gatesIn : this.lanes[i].node.gate ? [N] : [...this.lanes[i].turns.filter((t) => ok[t.to.id] && (two || !t.two)).map((t) => t.to.id), ...(!two && this.lanes[i].len > 45 ? this.sides(this.lanes[i]).filter((o) => ok[o.id]).map((o) => o.id) : [])]);
    let k = 0, best: number[] = [], most = 0;
    for (let s = 0; s <= N; s++) {
      if (seen[s] >= 0 || (s < N && !ok[s])) continue;
      const work: [number, number[], number][] = [[s, next(s), 0]];
      seen[s] = low[s] = k++; st.push(s); on[s] = 1;
      while (work.length) {
        const w = work[work.length - 1], [v, out] = w;
        if (w[2] < out.length) {
          const u = out[w[2]++];
          if (seen[u] < 0) { seen[u] = low[u] = k++; st.push(u); on[u] = 1; work.push([u, next(u), 0]); } else if (on[u]) low[v] = Math.min(low[v], seen[u]);
          continue;
        }
        work.pop();
        if (work.length) { const p = work[work.length - 1][0]; low[p] = Math.min(low[p], low[v]); }
        if (low[v] !== seen[v]) continue;
        const c: number[] = [];
        let u: number, len = 0;
        do { u = st.pop()!; on[u] = 0; c.push(u); if (u < N) len += this.lanes[u].len; } while (u !== v);
        if (len > most) { most = len; best = c; }
      }
    }
    return best.length > 3 ? best.filter((i) => i < N).map((i) => this.lanes[i]) : [];
  }

  /** A junction has lights where the map says so; junctions close together share a clock. */
  private light(): void {
    const lamps = this.doc.things.filter((t) => t[0] === 'signal');
    if (!lamps.length) return;
    const lit = new Set<Node>();
    for (const [, x, , z] of lamps) {
      let best: Node | null = null, bd = 30;
      for (const n of this.nodes) {
        if (n.arms.length < 3) continue;
        const reach = Math.max(...n.arms.map((a) => a.cut)), d = Math.hypot(n.x - x, n.z - z) - reach * 0.5;
        if (d < Math.min(bd, 8 + reach * 0.5)) { bd = d; best = n; }
      }
      if (best) lit.add(best);
    }
    const left = [...lit];
    // where everybody crosses at once, all of the junctions there are one
    const all = (n: { x: number; z: number }): boolean => !!this.doc.folk?.crush?.some((c) => c.scramble && Math.hypot(n.x - c.scramble[0], n.z - c.scramble[1]) < 40);
    while (left.length) {
      const group = [left.shift()!];
      for (let i = 0; i < group.length; i++) for (let j = left.length - 1; j >= 0; j--) if (Math.hypot(left[j].x - group[i].x, left[j].z - group[i].z) < (all(left[j]) && all(group[i]) ? 80 : 32)) group.push(...left.splice(j, 1));
      const arms = group.flatMap((n) => n.arms), main = arms.reduce((a, b) => (b.road.rank * 100 + b.road.w > a.road.rank * 100 + a.road.w ? b : a));
      let r0 = 0, r1 = 0;
      for (const a of arms) {
        a.phase = Math.abs(a.dx * main.dx + a.dz * main.dz) > 0.72 ? 0 : 1;
        if (a.phase) r1 = Math.max(r1, a.road.rank + a.road.w / 20); else r0 = Math.max(r0, a.road.rank + a.road.w / 20);
      }
      const cycle = r0 > 4 ? 76 : 62, x = group[0].x, z = group[0].z;
      // lights along a street open one after another, at the pace of a car on it
      const wave = Math.abs(x * main.dx + z * main.dz) / 11;
      const s: Signal = { nodes: group, x, z, cycle, split: Math.max(0.42, Math.min(0.62, r0 / (r0 + r1 || 1))), offset: (wave + hash(this.signals.length) * 6) % cycle };
      if (group.some(all)) { s.all = 54; s.cycle += 46; }
      for (const n of group) n.signal = s;
      this.signals.push(s);
    }
  }

  /** Who gives way to whom, where there are no lights: the smaller road to the bigger; where all are alike, as the country has it. */
  private order(): void {
    const way = this.doc.traffic?.priority ?? 'main', all = way === 'all_way_stop', lit = this.nodes.filter((n) => n.signal);
    for (const n of this.nodes) {
      if (n.signal || n.arms.length < 3) continue;
      // a few metres from lights nobody is told to stop once more
      n.byLights = n.arms.some((a) => a.road.line.len < 30 && a.road.rank > 0 && !!(this.nodes[a.road.a].signal || this.nodes[a.road.b].signal)) || lit.some((o) => Math.hypot(o.x - n.x, o.z - n.z) < 24);
      const stop = all && !n.byLights, top = Math.max(...n.arms.map((a) => a.road.rank)), tops = n.arms.filter((a) => a.road.rank === top), fast = top >= 6;
      const lie = (a: Arm, b: Arm): number => a.dx * b.dx + a.dz * b.dz - (a.road.name && a.road.name === b.road.name ? 0.35 : 0);
      if (tops.length === n.arms.length && !fast && top > 0) {
        if (way === 'right' || way === 'none') { n.rule = way; for (const l of [...n.into, ...n.rides]) l.gives = way === 'right' ? 1 : 0; continue; }
        if (stop && hash(n.id, 21) < (n.arms.length > 3 ? 0.8 : 0.55)) { n.rule = 'stop'; for (const l of [...n.into, ...n.rides]) l.gives = 2; continue; }
      }
      // the road that goes on: of the biggest, the two arms that lie most nearly in line
      let main: Arm[] = [tops[0]], best = 9;
      for (const a of tops) for (const b of n.arms) if (a !== b && (tops.length < 2 || tops.includes(b)) && lie(a, b) < best) { best = lie(a, b); main = [a, b]; }
      for (const l of [...n.into, ...n.rides]) if (!main.some((a) => a.road === l.road && a.end === (l.dir ? 0 : 1))) l.gives = stop && !fast && l.road.rank ? 2 : 1;
    }
  }

  /** The road a spot is by, and which side of it: 1 the right of its line, -1 the left. */
  beside(x: number, z: number, reach: number): { road: Road; s: number; d: number; side: 1 | -1 } | null {
    let best: Road | null = null, bd = 1e9;
    this.find.near(x, z, reach + 2, (f) => { const d = Math.hypot(f.x - x, f.z - z) - f.road.w / 2 + (f.road.rank ? 0 : 4); if (d < bd) { bd = d; best = f.road; } });
    if (!best) return null;
    const q = nearestOn((best as Road).line, x, z);
    if (q.d > reach) return null;
    along((best as Road).line, q.s, at0);
    return { road: best, s: q.s, d: q.d, side: (x - at0.x) * -at0.dz + (z - at0.z) * at0.dx >= 0 ? 1 : -1 };
  }
}

/** What a set of lights shows an arm: 0 go, 1 amber, 2 stop. */
export function lampsAt(g: Signal, phase: 0 | 1, time: number): 0 | 1 | 2 {
  const t = (((time + g.offset) % g.cycle) + g.cycle) % g.cycle, cars = g.cycle - (g.all ?? 0), half = cars * g.split, u = phase ? t - half : t, len = phase ? cars - half : half;
  return u < 0 || u > len - 1.6 ? 2 : u > len - 5 ? 1 : 0;
}
/** How far into their time those on foot are, and how long that is. */
export function walkTime(g: Signal, phase: 0 | 1, time: number): [number, number] {
  const t = (((time + g.offset) % g.cycle) + g.cycle) % g.cycle, half = (g.cycle - (g.all ?? 0)) * g.split;
  return g.all ? [t - (g.cycle - g.all), g.all] : [phase ? t : t - half, phase ? half : g.cycle - half];
}
/** What it shows people about to cross that arm: 0 wait, 1 walk, 2 finish crossing. They go with the other road's traffic. */
export function walkAt(g: Signal, phase: 0 | 1, width: number, time: number): 0 | 1 | 2 {
  const [u, len] = walkTime(g, phase, time);
  return u < (g.all ? 4 : 1) || u > len - 5 ? 0 : u < len - 5 - width / (g.all ? 1.5 : 1.05) ? 1 : 2;
}

/** How much of a town a place on a bridge belongs to: nothing is built over the water, but whoever crosses comes from the shores. */
export function shores(built: { density(x: number, z: number): number }, x: number, z: number): number {
  let most = built.density(x, z);
  for (const r of [150, 350, 650]) for (let i = 0; i < 8; i++) most = Math.max(most, built.density(x + r * Math.cos((i * Math.PI) / 4), z + r * Math.sin((i * Math.PI) / 4)));
  return most;
}
