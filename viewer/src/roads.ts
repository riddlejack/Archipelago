// The streets as a graph: where roads meet, which lanes they have, how a car gets from one to the next, where it may stand.
// Nothing here draws, so that it can be checked without a browser (tools/traffic-check.mjs).
import { Decks } from './decks';
import type { WorldDoc } from './load';

/** The ground, as much of it as streets need. */
export interface Ground { height(x: number, z: number): number; classAt(x: number, z: number): number }
/** Is there a building over this spot? How built up is it around here, 0 to 1? How much shopfront? */
export interface Built { solid(x: number, z: number): boolean; density(x: number, z: number): number; shops(x: number, z: number): number }

export const ASPHALT = 3, PAVING = 4;
export const CARRIAGE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'living_street', 'unclassified', 'service', 'unknown']);
const PARKABLE = new Set(['secondary', 'tertiary', 'residential', 'living_street', 'unclassified']);
/** the more, the sooner it goes first where two meet */
export const RANK: Record<string, number> = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2, living_street: 1, service: 0, unknown: 0 };
const SPEED: Record<string, number> = { motorway: 26, trunk: 18, primary: 12.5, secondary: 11.5, tertiary: 10.5, unclassified: 9, residential: 8, living_street: 4, service: 4, unknown: 5 };

const LEFT = new Set(('GB IE IM JE GG MT CY AU NZ JP HK MO TH MY SG ID BN TL PG IN PK BD LK NP BT MV ZA NA BW ZW ZM MZ MW TZ KE UG LS SZ MU SC '
  + 'JM BB TT BS GD LC VC DM KN AG AI VG VI MS KY TC BM GY SR FK SH FJ TO WS TV KI SB NR CK NU TK PN CX CC NF').split(' '));
export const drivesLeft = (cc: string | undefined): boolean => LEFT.has((cc ?? '').toUpperCase());

/** A line cut into even steps. */
export interface Path { x: Float32Array; z: Float32Array; n: number; step: number; len: number }
export interface Lane extends Path { id: number; road: Road; dir: 0 | 1; /** 0 is next to the middle of the road */ index: number; node: Node; turns: Turn[]; crosses: { s: number; cross: Cross }[]; v: Float32Array; driven: boolean; /** part of a round trip wide enough for a bus */ bus: boolean; /** where the first car waits, front bumper */ stop: number }
export interface Turn extends Path { id: number; node: Node; from: Lane; to: Lane; /** -1 toward the kerb side, 0 on, 1 across the other side's traffic */ hand: -1 | 0 | 1; clash: Set<number>; v: number }
export interface Arm { road: Road; end: 0 | 1; /** unit vector away from the node */ dx: number; dz: number; cut: number; cross: Cross | null; phase: 0 | 1 }
export interface Node { id: number; x: number; z: number; arms: Arm[]; gate: boolean; signal: Signal | null; turns: Turn[]; into: Lane[] }
export interface Road {
  id: number; c: string; /** what traffic has of it, narrower than `drawn` where walls stand close */ w: number; drawn: number; /** from the middle to the walls */ walls: number; name: string | null; a: number; b: number; line: Path; lanes: [Lane[], Lane[]]; oneway: -1 | 0 | 1;
  /** which kerbs cars stand at: left and right of the line's own direction */
  bays: [boolean, boolean]; rank: number;
  /** it runs over a bridge */ deck: boolean;
}
/** Where people cross a road. */
export interface Cross { id: number; road: Road; s: number; node: Node | null; arm: Arm | null; /** walkers on it, waiting at it, cars holding it */ on: number; want: number; cars: number; patience: number; /** worked out from the streets, not drawn on the map */ made: boolean }
export interface Signal { nodes: Node[]; x: number; z: number; cycle: number; split: number; offset: number }
export interface Slot { x: number; z: number; yaw: number; road: Road; side: 0 | 1 }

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

export interface Strand { p: number[]; a: number; b: number; from: number }
/** Cut lines wherever they touch or cross, and number the places their ends share. Lines over a bridge (`up`) do not cross those under it. */
export function weave(lines: number[][], tol: number, up: boolean[] = []): { strands: Strand[]; nodes: { x: number; z: number }[] } {
  const segs = new Cells<[number, number]>(16), cuts: number[][] = lines.map(() => []);
  const run = lines.map((p) => { const r = [0]; for (let i = 2; i < p.length; i += 2) r.push(r[r.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return r; });
  lines.forEach((p, l) => {
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const n = Math.max(1, Math.ceil((run[l][i + 1] - run[l][i]) / 12));
      for (let k = 0; k <= n; k++) segs.add(p[i * 2] + ((p[i * 2 + 2] - p[i * 2]) * k) / n, p[i * 2 + 1] + ((p[i * 2 + 3] - p[i * 2 + 1]) * k) / n, [l, i]);
    }
  });
  lines.forEach((p, l) => {
    for (const e of [0, p.length - 2]) segs.near(p[e], p[e + 1], 8, ([m, i]) => {
      if (m === l) return;
      const q = lines[m], ax = q[i * 2], az = q[i * 2 + 1], bx = q[i * 2 + 2] - ax, bz = q[i * 2 + 3] - az, L2 = bx * bx + bz * bz || 1;
      const t = Math.max(0, Math.min(1, ((p[e] - ax) * bx + (p[e + 1] - az) * bz) / L2));
      if (Math.hypot(ax + bx * t - p[e], az + bz * t - p[e + 1]) < tol) cuts[m].push(run[m][i] + t * Math.sqrt(L2));
    });
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2] - ax, bz = p[i * 2 + 3] - az, L = Math.hypot(bx, bz);
      segs.near(ax + bx / 2, az + bz / 2, L / 2 + 8, ([m, j]) => {
        if (m <= l || !up[l] !== !up[m]) return;
        const q = lines[m], cx = q[j * 2], cz = q[j * 2 + 1], dx = q[j * 2 + 2] - cx, dz = q[j * 2 + 3] - cz, D = bx * dz - bz * dx;
        if (Math.abs(D) < 1e-6) return;
        const t = ((cx - ax) * dz - (cz - az) * dx) / D, u = ((cx - ax) * bz - (cz - az) * bx) / D;
        if (t < 0 || t > 1 || u < 0 || u > 1) return;
        cuts[l].push(run[l][i] + t * L);
        cuts[m].push(run[m][j] + u * Math.hypot(dx, dz));
      });
    }
  });
  const nodes: { x: number; z: number }[] = [], where = new Cells<number>(8), strands: Strand[] = [];
  const nodeAt = (x: number, z: number): number => {
    let best = -1, bd = tol;
    where.near(x, z, tol, (i) => { const d = Math.hypot(nodes[i].x - x, nodes[i].z - z); if (d < bd) { bd = d; best = i; } });
    if (best < 0) { best = nodes.length; nodes.push({ x, z }); where.add(x, z, best); }
    return best;
  };
  lines.forEach((p, l) => {
    const L = run[l][run[l].length - 1], at = [0];
    for (const c of cuts[l].sort((a, b) => a - b)) if (c > at[at.length - 1] + tol && c < L - tol) at.push(c);
    at.push(L);
    for (let k = 0; k < at.length - 1; k++) {
      const q: number[] = [], put = (s: number): void => {
        let i = 1;
        while (i < run[l].length - 1 && run[l][i] < s) i++;
        const t = (s - run[l][i - 1]) / (run[l][i] - run[l][i - 1] || 1);
        q.push(p[i * 2 - 2] + (p[i * 2] - p[i * 2 - 2]) * t, p[i * 2 - 1] + (p[i * 2 + 1] - p[i * 2 - 1]) * t);
      };
      put(at[k]);
      for (let i = 0; i < run[l].length; i++) if (run[l][i] > at[k] + 0.05 && run[l][i] < at[k + 1] - 0.05) q.push(p[i * 2], p[i * 2 + 1]);
      put(at[k + 1]);
      const e = q.length - 2, a = nodeAt(q[0], q[1]), b = nodeAt(q[e], q[e + 1]);
      if (a === b && lengthOf(q) < 6) continue;
      q[0] = nodes[a].x; q[1] = nodes[a].z; q[e] = nodes[b].x; q[e + 1] = nodes[b].z;
      strands.push({ p: q, a, b, from: l });
    }
  });
  return { strands, nodes };
}

// ---------------------------------------------------------------------------------------------------------------- roads

const at0: At = { x: 0, z: 0, dx: 0, dz: 0 };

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
    this.left = drivesLeft(doc.place.cc);
    this.decks = new Decks(doc);
    const src = doc.streets.filter((s) => CARRIAGE.has(s.c) && s.w >= 3.4);
    if (!src.length) return;
    const { strands, nodes } = weave(src.map((s) => { const q: number[] = []; for (let i = 0; i < s.p.length; i += 3) q.push(s.p[i], s.p[i + 2]); return q; }), 1.5, src.map((s) => !!s.b));
    this.join(strands, nodes, src);
  }

  private join(strands: Strand[], pts: { x: number; z: number }[], src: WorldDoc['streets']): void {
    interface E { p: number[]; a: number; b: number; c: string; w: number; n: string | null; o: -1 | 0 | 1; up: boolean }
    let E: E[] = strands.map((s) => ({ p: s.p, a: s.a, b: s.b, c: src[s.from].c, w: src[s.from].w, n: src[s.from].n, o: src[s.from].o ?? 0, up: !!src[s.from].b }));
    const r = this.doc.rings[0], edge = (x: number, z: number): boolean => Math.abs(x - r.cx) > r.half - 5 || Math.abs(z - r.cz) > r.half - 5;
    const degree = (): number[] => { const d = pts.map(() => 0); for (const e of E) { d[e.a]++; d[e.b]++; } return d; };

    // the builder leaves out pieces under 8 m; put them back where an end stops just short of another
    let deg = degree();
    const pc = new Cells<number>(16);
    pts.forEach((p, i) => { if (deg[i]) pc.add(p.x, p.z, i); });
    for (const e of [...E]) for (const i of [e.a, e.b]) {
      if (deg[i] !== 1 || edge(pts[i].x, pts[i].z)) continue;
      let best = -1, bd = 8.6;
      pc.near(pts[i].x, pts[i].z, 9, (j) => { const d = Math.hypot(pts[j].x - pts[i].x, pts[j].z - pts[i].z); if (j !== i && j !== e.a && j !== e.b && d < bd) { bd = d; best = j; } });
      if (best >= 0) { E.push({ ...e, p: [pts[i].x, pts[i].z, pts[best].x, pts[best].z], a: i, b: best, o: 0 }); deg[i]++; deg[best]++; }
    }

    // a road drawn in pieces is one road
    const at = pts.map(() => [] as E[]);
    for (const e of E) { at[e.a].push(e); at[e.b].push(e); }
    const turned = (e: E): void => { const q: number[] = []; for (let i = e.p.length - 2; i >= 0; i -= 2) q.push(e.p[i], e.p[i + 1]); e.p = q; [e.a, e.b] = [e.b, e.a]; e.o = -e.o as -1 | 0 | 1; };
    const gone = new Set<E>();
    at.forEach((l, i) => {
      if (l.length !== 2 || l[0] === l[1]) return;
      const [p, q] = l;
      if (p.c !== q.c || p.w !== q.w || p.up !== q.up || edge(pts[i].x, pts[i].z)) return;
      if (p.b !== i) turned(p);
      if (q.a !== i) turned(q);
      if (p.o !== q.o || p.a === q.b) return;
      p.p.push(...q.p.slice(2));
      p.b = q.b;
      p.n ??= q.n;
      gone.add(q);
      at[q.b][at[q.b].indexOf(q)] = p;
    });
    E = E.filter((e) => !gone.has(e));

    // ends a few metres apart are one junction: a street that crosses a divided road does it in one go
    const into = pts.map((_, i) => i), root = (i: number): number => (into[i] === i ? i : (into[i] = root(into[i])));
    deg = degree();
    for (const e of E) if (e.a !== e.b && lengthOf(e.p) < Math.max(13, e.w + 6) && deg[e.a] > 1 && deg[e.b] > 1) {
      const a = root(e.a), b = root(e.b);
      if (a !== b && Math.hypot(pts[a].x - pts[b].x, pts[a].z - pts[b].z) < 30) into[a] = b;
      gone.add(e);
    }
    E = E.filter((e) => !gone.has(e));
    const sum = new Map<number, { x: number; z: number; n: number; node: Node }>();
    pts.forEach((p, i) => {
      if (!at[i].length) return;
      const k = root(i), s = sum.get(k) ?? { x: 0, z: 0, n: 0, node: { id: 0, x: 0, z: 0, arms: [], gate: false, signal: null, turns: [], into: [] } };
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
      if (walls < short) {
        // houses stand closer than the map's width allows: move over to the middle of what is really there, and make do with it
        const over = Math.max(-2, Math.min(2, (near - far) / 2));
        if (Math.abs(over) > 0.3) line = beside(line, 0, line.len, over);
        walls = Math.min(near - over, far + over);
        w = Math.min(w, Math.max(2.6, Math.min(2 * (walls - 1.3), w + 0.6 - 2 * Math.abs(over))));
      }
      const road: Road = { id: this.roads.length, c: e.c, w, drawn: e.w, walls, name: e.n, a: na.node.id, b: nb.node.id, line, lanes: [[], []], oneway: e.o, bays: [false, false], rank: RANK[e.c] ?? 0, deck: e.up };
      this.roads.push(road);
      for (let s = 0; s <= line.len; s += 3) { along(line, s, at0); this.find.add(at0.x, at0.z, { road, s, x: at0.x, z: at0.z }); }
      for (const end of [0, 1] as const) {
        const m = Math.min(line.len / 2, 12), p = along(line, end ? line.len - m : m, at0), px = p.x, pz = p.z, q = along(line, end ? line.len : 0, at0);
        const dx = px - q.x, dz = pz - q.z, d = Math.hypot(dx, dz) || 1;
        (end ? nb : na).node.arms.push({ road, end, dx: dx / d, dz: dz / d, cut: 0, cross: null, phase: 0 });
      }
    }
    this.dual();
    // a big road that stops short goes on over a bridge or into a tunnel, which the ground does not show
    for (const n of this.nodes) if (n.arms.length === 1 && n.arms[0].road.rank >= 4) n.gate = true;
  }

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
      if (side && !told) r.oneway = (side < 0) !== this.left ? 1 : -1;
    }
    for (const r of this.roads) r.w = fair[r.id];
  }

  /** People cross here. Close to a junction it belongs to that junction. */
  addCross(road: Road, s: number, made = false): Cross {
    for (const c of this.crosses) if (c.road === road && Math.abs(c.s - s) < 3.2) { c.made &&= made; return c; }
    const c: Cross = { id: this.crosses.length, road, s, node: null, arm: null, on: 0, want: 0, cars: 0, patience: 0, made };
    this.crosses.push(c);
    return c;
  }

  /** How far back from each junction its arms begin. Called before crossings are known, and again after. */
  cuts(): void {
    for (const x of this.crosses) x.node = x.arm = null;
    for (const n of this.nodes) for (const a of n.arms) {
      const w = a.road.w, L = a.road.line.len, most = Math.min(34, L * 0.44);
      let c = 0;
      for (const o of n.arms) {
        if (o === a) continue;
        const cos = a.dx * o.dx + a.dz * o.dz, sin = Math.max(0.42, Math.sqrt(Math.max(0, 1 - cos * cos)));
        c = Math.max(c, cos < -0.94 ? (n.arms.length > 2 ? 0 : 1) : (o.road.w / 2 + (w / 2) * Math.max(0, cos)) / sin + 2.6);
      }
      // a junction drawn as several points: measure from the road's own end
      const p = along(a.road.line, a.end ? L : 0, at0), back = (n.x - p.x) * a.dx + (n.z - p.z) * a.dz;
      if (n.arms.length > 2) c = Math.max(2, c + Math.min(0, back) * 0.5);
      a.cross = null;
      for (const x of this.crosses) {
        const d = a.end ? L - x.s : x.s;
        if (x.road !== a.road || d > c + 9 || n.arms.length < 3) continue;
        x.node = n; x.arm = a; a.cross = x;
        c = Math.max(c, d + 2.6);
      }
      a.cut = Math.min(c, most);
      if (a.cross && a.cut < (a.end ? L - a.cross.s : a.cross.s) + 1.8) { a.cross.node = null; a.cross.arm = null; a.cross = null; }
    }
  }

  /** Lanes, turns, signals. After the crossings. */
  lay(): void {
    this.cuts();
    const cut = (r: Road, end: 0 | 1): number => this.nodes[end ? r.b : r.a].arms.find((a) => a.road === r && a.end === end)!.cut;
    const keep = this.left ? -1 : 1;
    for (const r of this.roads) {
      if (r.w < (r.oneway ? 2.7 : 4.2) || this.blocked(r)) continue; // no car gets through here
      const m = along(r.line, r.line.len / 2, at0), town = this.built.density(m.x, m.z);
      const sides = !PARKABLE.has(r.c) || r.deck || town < 0.02 ? 0 : r.oneway ? (r.w >= 6.6 ? 2 : r.w >= 4.8 ? 1 : 0) : r.w >= 7.6 ? 2 : r.w >= 6 ? 1 : 0;
      const which = hash(r.id, 5) < 0.5;
      r.bays = [sides === 2 || (sides === 1 && which), sides === 2 || (sides === 1 && !which)];
      const free = r.w - sides * 2, mid = sides === 1 ? (r.bays[0] ? 1 : -1) : 0;
      const s0 = cut(r, 0), s1 = r.line.len - cut(r, 1), put = (dir: 0 | 1, index: number, off: number): void => {
        const p = beside(r.line, s0, s1, off, dir === 1), node = this.nodes[dir ? r.a : r.b];
        const lane: Lane = { ...p, id: this.lanes.length, road: r, dir, index, node, turns: [], crosses: [], v: new Float32Array(p.n), driven: false, bus: false, stop: p.len };
        const top = (SPEED[r.c] ?? 8) * (r.w < 9 && sides ? 0.9 : 1);
        for (let i = 0; i < p.n; i++) {
          const a = Math.max(0, i - 3), b = Math.min(p.n - 1, i + 3), t = (a + b) >> 1;
          const h0 = Math.atan2(p.x[t] - p.x[a], p.z[t] - p.z[a]), h1 = Math.atan2(p.x[b] - p.x[t], p.z[b] - p.z[t]);
          const bend = Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0))) / Math.max(1, ((b - a) / 2) * p.step);
          lane.v[i] = Math.min(top, Math.sqrt(2.2 / Math.max(bend, 1e-3)));
        }
        for (let i = p.n - 2; i >= 0; i--) lane.v[i] = Math.min(lane.v[i], Math.sqrt(lane.v[i + 1] ** 2 + 3.4 * p.step));
        this.lanes.push(lane);
        r.lanes[dir].push(lane);
        node.into.push(lane);
      };
      if (r.oneway) {
        const n = Math.max(1, Math.min(4, Math.floor(free / 2.9))), lw = Math.min(3.6, free / n), d = r.oneway > 0 ? 0 : 1;
        for (let i = 0; i < n; i++) put(d, i, mid + (i - (n - 1) / 2) * lw * keep * (d ? -1 : 1));
      } else {
        const n = free >= 17 ? 3 : free >= 11 ? 2 : 1, lw = Math.min(n > 1 ? 3.5 : 3.3, free / 2 / n);
        for (let i = 0; i < n; i++) { const o = Math.max(1.03, (i + 0.5) * lw) * keep; put(0, i, mid + o); put(1, i, mid - o); }
      }
    }
    for (const x of this.crosses) if (!x.arm) for (const d of [0, 1] as const) for (const l of x.road.lanes[d]) {
      const p = along(x.road.line, x.s, at0), s = nearestOn(l, p.x, p.z).s;
      if (s > 2 && s < l.len - 2) l.crosses.push({ s, cross: x });
    }
    for (const l of this.lanes) l.crosses.sort((a, b) => a.s - b.s);
    for (const n of this.nodes) this.connect(n, keep);
    this.drive(() => true, (l) => { l.driven = true; });
    this.drive((l) => l.road.w >= 10, (l) => { l.bus = true; });
    this.light();
  }

  /** Does a house stand in the way? The map draws many a lane through a yard or an arch. A big road is let off a corner that sticks out. */
  private blocked(r: Road): boolean {
    if (r.deck) return false;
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
    for (const from of n.into) for (const arm of n.arms) {
      const r = arm.road, outs = r.lanes[arm.end ? 1 : 0];
      const back = n.arms.length === 1 && !n.gate && this.ends(r, n); // where a road just ends, one turns round and drives back
      if (!outs.length || (!back && r === from.road && arm.end === (from.dir ? 0 : 1))) continue;
      const a = along(from, from.len, { x: 0, z: 0, dx: 0, dz: 0 }), sin = a.dx * arm.dz - a.dz * arm.dx, cos = a.dx * arm.dx + a.dz * arm.dz;
      if (cos < -0.85 && !back) continue;
      const bend = Math.atan2(sin, cos) * keep; // positive toward the kerb
      const hand = Math.abs(bend) < 0.6 ? 0 : bend > 0 ? -1 : 1, mine = from.road.lanes[from.dir].length, N = outs.length;
      if (mine > 1 && n.arms.length > 2 && ((hand < 0 && from.index !== mine - 1) || (hand > 0 && from.index !== 0))) continue;
      const pick = hand < 0 ? [outs[N - 1]] : hand > 0 ? [outs[0]] : mine === 1 ? outs : [outs[Math.min(from.index, N - 1)]];
      for (const to of pick) {
        const b = along(to, 0, { x: 0, z: 0, dx: 0, dz: 0 }), D = a.dx * b.dz - a.dz * b.dx, ex = b.x - a.x, ez = b.z - a.z, gap = Math.hypot(ex, ez);
        let h0 = gap / 3, h1 = gap / 3;
        if (Math.abs(D) > 0.3) {
          const u = (ex * b.dz - ez * b.dx) / D, v = (ex * a.dz - ez * a.dx) / D; // where the two lanes' lines meet
          if (u > 0.5 && -v > 0.5) { h0 = 0.5523 * u; h1 = 0.5523 * -v; }
        }
        if (back) h0 = h1 = 6; else { h0 = Math.min(h0, gap); h1 = Math.min(h1, gap); }
        const q: number[] = [], K = 24;
        for (let i = 0; i <= K; i++) {
          const t = i / K, m = 1 - t, c0 = m * m * m, c1 = 3 * m * m * t, c2 = 3 * m * t * t, c3 = t * t * t;
          q.push(a.x * (c0 + c1) + a.dx * h0 * c1 + b.x * (c2 + c3) - b.dx * h1 * c2, a.z * (c0 + c1) + a.dz * h0 * c1 + b.z * (c2 + c3) - b.dz * h1 * c2);
        }
        const p = pathOf(q, 0.7), turn = Math.abs(Math.atan2(sin, cos));
        const t: Turn = { ...p, id: this.turns.length, node: n, from, to, hand, clash: new Set(), v: turn < 0.2 ? 20 : Math.max(2.6, Math.sqrt((2.4 * p.len) / turn)) };
        this.turns.push(t);
        n.turns.push(t);
        from.turns.push(t);
      }
    }
    for (const a of n.turns) for (const b of n.turns) if (a.id < b.id && a.from !== b.from && (a.to === b.to || this.meet(a, b))) { a.clash.add(b.id); b.clash.add(a.id); }
    this.hang(n);
  }

  /** A car waiting at its line keeps back from the ways others turn past it. */
  private hang(n: Node): void {
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const l of n.into) {
      along(l, l.len, p);
      // in a narrow street, room for the tail of whoever swings in
      const next = l.road.lanes[1 - l.dir][0];
      if (next && n.arms.length > 2 && Math.hypot(next.x[0] - p.x, next.z[0] - p.z) < 2.5) l.stop = l.len - 2.2;
      for (const t of n.turns) if (t.from !== l) for (let i = 0; i < t.n; i++) {
        const ex = t.x[i] - p.x, ez = t.z[i] - p.z, f = ex * p.dx + ez * p.dz, h = Math.abs(ez * p.dx - ex * p.dz);
        if (f < -14 || f > 1.5 || h > 2.6) continue;
        const k = Math.min(i, t.n - 2), m = Math.abs((t.x[k + 1] - t.x[k]) * p.dx + (t.z[k + 1] - t.z[k]) * p.dz) / t.step;
        if (h < (m > 0.985 ? 1.9 : 2.6)) l.stop = Math.min(l.stop, l.len + f - 1.5);
      }
      l.stop = Math.max(l.stop, l.len * 0.3);
    }
  }

  /** Would cars on these two ways through a junction touch? */
  private meet(a: Turn, b: Turn): boolean {
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let i = 0; i < a.n; i++) {
      along(a, i * a.step, p);
      for (let j = 0; j < b.n; j++) {
        const d = (p.x - b.x[j]) ** 2 + (p.z - b.z[j]) ** 2;
        if (d > 9) continue;
        const k = Math.min(j, b.n - 2), bx = b.x[k + 1] - b.x[k], bz = b.z[k + 1] - b.z[k], s = Math.abs(p.dx * bz - p.dz * bx) / (b.step || 1);
        if (d < (s < 0.12 ? 1.96 : 2.9) ** 2) return true;
      }
    }
    return false;
  }

  /** Traffic keeps to lanes from which it can go round for ever: the largest set of them that all reach each other, off the map's edge counting as a way back in. */
  private drive(fit: (l: Lane) => boolean, mark: (l: Lane) => void): void {
    const N = this.lanes.length, seen = new Int32Array(N + 1).fill(-1), low = new Int32Array(N + 1), on = new Uint8Array(N + 1), st: number[] = [];
    const gatesIn = this.lanes.filter((l) => fit(l) && this.nodes[l.dir ? l.road.b : l.road.a].gate).map((l) => l.id);
    const next = (i: number): number[] => (i === N ? gatesIn : this.lanes[i].node.gate ? [N] : this.lanes[i].turns.filter((t) => fit(t.to)).map((t) => t.to.id));
    let k = 0, best: number[] = [], most = 0;
    for (let s = 0; s <= N; s++) {
      if (seen[s] >= 0 || (s < N && !fit(this.lanes[s]))) continue;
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
    if (best.length > 3) for (const i of best) if (i < N) mark(this.lanes[i]);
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
    while (left.length) {
      const group = [left.shift()!];
      for (let i = 0; i < group.length; i++) for (let j = left.length - 1; j >= 0; j--) if (Math.hypot(left[j].x - group[i].x, left[j].z - group[i].z) < 32) group.push(...left.splice(j, 1));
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
      for (const n of group) n.signal = s;
      this.signals.push(s);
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

  /** Places to leave a car: along the kerb, clear of corners, crossings, hydrants and bus stops, and of everything that moves. */
  slots(ground: Ground): Slot[] {
    const out: Slot[] = [], keepOff = new Cells<{ x: number; z: number; r: number }>(32), track = new Cells<[number, number, number, number]>(8);
    for (const [k, x, , z] of this.doc.things) if (k === 'hydrant' || k === 'stop') keepOff.add(x, z, { x, z, r: k === 'stop' ? 13 : 5.5 });
    for (const p of [...this.lanes, ...this.turns]) for (let i = 0; i < p.n; i++) {
      const j = Math.min(i, p.n - 2);
      track.add(p.x[i], p.z[i], [p.x[i], p.z[i], p.x[j + 1] - p.x[j], p.z[j + 1] - p.z[j]]);
    }
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 }, q: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const r of this.roads) for (const side of [0, 1] as const) {
      if (!r.bays[side]) continue;
      const L = r.line.len, end = (e: 0 | 1): number => { const n = this.nodes[e ? r.b : r.a]; return n.arms.find((a) => a.road === r && a.end === e)!.cut + (n.arms.length > 2 ? 4.5 : 1.5); };
      const off = (side ? 1 : -1) * (r.w / 2 - 0.95), s1 = L - end(1) - 2.6;
      // cars stand facing the way their side of the road runs
      const back = r.oneway ? r.oneway < 0 : (side === 1) === this.left;
      for (let s = end(0) + 2.6; s <= s1; s += 5.5 + hash(out.length, 9) * 0.5) {
        along(r.line, s, p);
        along(r.line, s + 2, q);
        if (Math.abs(p.dx * q.dz - p.dz * q.dx) > 0.12) continue; // not on a tight bend
        const x = p.x - p.dz * off, z = p.z + p.dx * off;
        let ok = !this.built.solid(x, z);
        for (const c of this.crosses) if (ok && c.road === r && Math.abs(c.s - s) < 8) ok = false;
        keepOff.near(x, z, 14, (k) => { if (Math.hypot(k.x - x, k.z - z) < k.r) ok = false; });
        for (const [u, v] of [[0, 0], [2, 0.6], [2, -0.6], [-2, 0.6], [-2, -0.6]]) if (ok && ground.classAt(x + p.dx * u - p.dz * v, z + p.dz * u + p.dx * v) !== ASPHALT) ok = false;
        if (ok) track.near(x, z, 5, (t) => {
          const ex = t[0] - x, ez = t[1] - z, f = ex * p.dx + ez * p.dz, h = -ex * p.dz + ez * p.dx, m = Math.abs(p.dx * t[2] + p.dz * t[3]) / (Math.hypot(t[2], t[3]) || 1);
          if (Math.abs(f) < 3.2 && Math.abs(h) < (m > 0.98 ? 1.97 : 2.6)) ok = false;
        });
        if (ok) out.push({ x, z, yaw: Math.atan2(back ? -p.dx : p.dx, back ? -p.dz : p.dz), road: r, side });
      }
    }
    return out;
  }
}

/** What a set of lights shows an arm: 0 go, 1 amber, 2 stop. */
export function lampsAt(g: Signal, phase: 0 | 1, time: number): 0 | 1 | 2 {
  const t = (((time + g.offset) % g.cycle) + g.cycle) % g.cycle, half = g.cycle * g.split, u = phase ? t - half : t, len = phase ? g.cycle - half : half;
  return u < 0 || u > len - 1.6 ? 2 : u > len - 5 ? 1 : 0;
}
/** What it shows people about to cross that arm: 0 wait, 1 walk, 2 finish crossing. They go with the other road's traffic. */
export function walkAt(g: Signal, phase: 0 | 1, width: number, time: number): 0 | 1 | 2 {
  const t = (((time + g.offset) % g.cycle) + g.cycle) % g.cycle, half = g.cycle * g.split, u = phase ? t : t - half, len = phase ? half : g.cycle - half;
  return u < 1 || u > len - 5 ? 0 : u < len - 5 - width / 1.05 ? 1 : 2;
}
