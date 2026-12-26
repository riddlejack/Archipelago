// What a street past the near ring has on its tar: cars at the kerb, the lines down its middle and between its lanes, and crossings.
// Nothing of it is in the world: only the streets' lines are (photocopy/outskirts.py), and by what the country paints and how it parks the rest follows,
// always the same for the same street. Laid round whoever walks there, a square at a time.
import * as THREE from 'three/webgpu';
import type { CarAt, CarKind } from './cars';
import type { Source, WorldDoc } from './load';
import { WALK, type StreetsDoc } from './outskirt-sums';
import type { Terrain } from './terrain';
import type { Pick as Choose } from './parking';
import { layPaint } from './paving-sums';
import { drivesLeft } from './left';
import { hash } from './roads';
import { rest } from './doings-cast';
import type { Stander } from './walkers';
import { BIG, PLAIN, SIZE, TWO } from './vehicles';

/** One street: its corners, how far along each lies, its width, how it is driven (0 both ways, 1 along the line, 2 against it) and how busy it is, 0 a back street to 4 a motorway. */
export interface Outer { id: number; x: Float64Array; z: Float64Array; s: Float64Array; wide: number; oneway: number; busy: number }

/** a square of paint, metres; how far off it is laid, and how far off taken up again */
const SQUARE = 128, REACH = 170, GONE = 330;
/** cars: how far off they stand, and how far one walks before they are chosen again */
const CARS = 230, STEP = 50, MOST = 900;
/** metres from one street lamp to the next */
const LAMPS = 34;
/** a car parked along the kerb, metres of the street's width; and what must stay free to drive on, on a back street and on others by one way or both */
const BAY = 2.1, FREE = [3, 3.4, 6.2];
/** how many are on foot along a street, by how busy it is, against an ordinary one; how far off they stand */
const BUSY = [0.6, 1, 1.4, 1.4, 0], FOLK = 170;
const WHITE = 0, YELLOW = 1, NOT_OWN = -1e4;

export function outerLines(d: StreetsDoc, runs: Uint16Array, corners: Int16Array, uses: Uint8Array | null, cx: number, cz: number): Outer[] {
  const out: Outer[] = [];
  for (let r = 0, at = 0; r + 1 < runs.length; at += runs[r], r += 2) {
    const n = runs[r], x = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n), use = uses?.[r / 2] ?? 0;
    for (let i = 0; i < n; i++) {
      x[i] = cx + corners[2 * (at + i)] * d.step; z[i] = cz + corners[2 * (at + i) + 1] * d.step;
      if (i) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
    }
    if (use === WALK) continue;
    // (a number of its own that does not hang on what else is on the map)
    out.push({ id: Math.floor(hash(corners[2 * at] * 7919 + corners[2 * at + 1], corners[2 * (at + n) - 2] * 7919 + corners[2 * (at + n) - 1]) * 1e6), x, z, s, wide: runs[r + 1] * d.step, oneway: use & 3, busy: use >> 2 });
  }
  return out;
}

interface Spot { x: number; z: number; dx: number; dz: number }
/** The spot `s` metres along; past an end, on in the same direction. */
export function spot(o: Outer, s: number, out: Spot): Spot {
  const n = o.s.length;
  let i = 1;
  while (i < n - 1 && o.s[i] < s) i++;
  const L = o.s[i] - o.s[i - 1] || 1, t = (s - o.s[i - 1]) / L;
  out.dx = (o.x[i] - o.x[i - 1]) / L; out.dz = (o.z[i] - o.z[i - 1]) / L;
  out.x = o.x[i - 1] + (o.x[i] - o.x[i - 1]) * t; out.z = o.z[i - 1] + (o.z[i] - o.z[i - 1]) * t;
  return out;
}

/** a junction is no longer than this: where tar lies beside the kerb for more, it is another carriageway that runs along with this one */
const ACROSS = 32;
/** The stretches of a street between its junctions, and whether each end is one: there the tar goes on past a kerb. `edge` says how far a spot lies from the nearest tar. */
export function stretches(o: Outer, edge: (x: number, z: number) => number): { a: number; b: number; from: boolean; to: boolean }[] {
  const out: { a: number; b: number; from: boolean; to: boolean }[] = [], L = o.s[o.s.length - 1], n = Math.ceil(L) + 1, p: Spot = { x: 0, z: 0, dx: 0, dz: 0 }, side = o.wide / 2 + 1.6, open = new Uint8Array(n);
  for (const e of [-1, 1]) {
    let since = -1;
    for (let i = 0; i <= n; i++) {
      const tar = i < n && (spot(o, Math.min(L, i), p), edge(p.x - p.dz * side * e, p.z + p.dx * side * e) < 0.4);
      if (tar && since < 0) since = i;
      if (!tar && since >= 0) { if (i - since <= ACROSS) open.fill(1, since, i); since = -1; }
    }
  }
  for (let i = 0; i < n; i++) if (!open[i]) {
    let j = i;
    while (j + 1 < n && !open[j + 1]) j++;
    const a = i, b = Math.min(L, j);
    if (b - a > 3) out.push({ a, b, from: i > 0, to: j + 1 < n });
    i = j;
  }
  return out;
}

/** how many rows of cars a street has room for */
export function rows(o: Outer): number {
  if (o.busy > 3) return 0;
  const free = FREE[!o.busy ? 0 : o.oneway ? 1 : 2];
  return Math.max(0, Math.min(2, Math.floor((o.wide - free) / BAY)));
}

type Lines = Pick<NonNullable<WorldDoc['roads']>, 'middle_colour' | 'middle_town' | 'middle_from' | 'lane' | 'crossing' | 'crossing_share' | 'stop_line_width'>;
/** Everything that is painted on one street, as photocopy/markings.py writes it: twelve numbers a stroke. */
export function strokes(o: Outer, roads: Lines, left: boolean, edge: (x: number, z: number) => number): number[] {
  const P: number[] = [], p: Spot = { x: 0, z: 0, dx: 0, dz: 0 }, q: Spot = { ...p }, age = hash(o.id, 5), park = rows(o) * BAY;
  const put = (a: number, b: number, v: number, w: number, colour: number, wear: number, from = 0): void => {
    spot(o, a, p); spot(o, b, q);
    P.push(p.x - p.dz * v, p.z + p.dx * v, q.x - q.dz * v, q.z + q.dx * v, w, w, colour, wear, wear, NOT_OWN, NOT_OWN, from);
  };
  const along = (a: number, b: number, v: number, w: number, colour: number, on: number, off: number): void => {
    const wear = 0.2 + 0.4 * age;
    // (whole lines in lengths too, so that they bend with the street)
    for (let s = a; s < b - 0.3; s += on && off ? on + off : 6) put(s, Math.min(b, s + (on && off ? on : 6)), v, w, colour, wear, s - a + 0.01);
  };
  const [kind, on, off, width] = roads.middle_town, yellow = roads.middle_colour === 'yellow' ? YELLOW : WHITE;
  const line = (a: number, b: number, v: number, how: string, colour: number): void => {
    if (how.startsWith('double')) for (const e of [-1, 1]) along(a, b, v + e * (0.05 + width / 2), width, colour, how === 'double_dash' ? on || 3 : 0, how === 'double_dash' ? off || 6 : 0);
    else along(a, b, v, width, colour, how === 'dash' ? on || 3 : 0, how === 'dash' ? off || 6 : 0);
  };
  const [ck, bar, gap, deep] = roads.crossing, half = o.wide / 2;
  const striped = !o.oneway && kind !== 'none' && o.wide >= roads.middle_from && (o.busy > 0 || hash(o.id, 12) < 0.12);
  // lanes: as many as fit between the parked cars, each three metres and a bit
  const drive = o.wide - park, lanes = o.busy ? Math.max(1, Math.floor(drive / (o.oneway ? 3.1 : 6.2))) : 1, each = drive / (o.oneway ? lanes : 2 * lanes), [lon, loff, lw] = roads.lane;
  const shift = rows(o) === 1 ? -BAY / 2 : 0; // one row of cars stands on the right of the line
  for (const { a, b, from, to } of stretches(o, edge)) {
    if (b - a < 14) continue;
    const ends = [from, to].map((there, e) => {
      if (!there || o.busy > 3) return 0;
      // the four sides of a junction have crossings together, or none has
      spot(o, e ? b + 6 : a - 6, p);
      return hash(Math.round(p.x / 24) * 4099 + Math.round(p.z / 24), 180) < (o.busy ? 0.35 + 0.65 * roads.crossing_share : roads.crossing_share) ? 1 : 0;
    });
    ends.forEach((has, e) => {
      if (!has) return;
      const at = e ? b - 0.8 - deep / 2 : a + 0.8 + deep / 2, base = 0.16 + 0.5 * age * (0.35 + hash(o.id, 40 + e)), second = ck === 'zebra_yellow' ? YELLOW : WHITE, lo = -half + 0.35, hi = half - 0.35;
      if (ck === 'lines') {
        for (const f of [-1, 1]) { spot(o, at + (f * deep) / 2, p); P.push(p.x - p.dz * lo, p.z + p.dx * lo, p.x - p.dz * hi, p.z + p.dx * hi, bar, bar, WHITE, base, base, NOT_OWN, NOT_OWN, 0); }
      } else {
        const n = Math.max(2, Math.round((hi - lo + gap) / (bar + gap))), step = (hi - lo + gap) / n;
        for (let i = 0; i < n; i++) put(at - deep / 2, at + deep / 2, lo + bar / 2 + i * step, bar, second, base + 0.12 * hash(o.id + i, 41));
      }
      // where the cars wait, on the side that comes toward it
      if (o.busy && roads.stop_line_width) {
        const s = e ? b - 0.8 - deep - 1.4 : a + 0.8 + deep + 1.4, comes = o.oneway ? (o.oneway === 1) === !!e : true, l = o.oneway ? -drive / 2 : e ? 0 : -drive / 2, r = o.oneway ? drive / 2 : e ? drive / 2 : 0;
        const m = left && !o.oneway ? -1 : 1;
        if (comes) { spot(o, s, p); const u = shift + l * m, v = shift + r * m; P.push(p.x - p.dz * u, p.z + p.dx * u, p.x - p.dz * v, p.z + p.dx * v, roads.stop_line_width, roads.stop_line_width, WHITE, base, base, NOT_OWN, NOT_OWN, 0.01); }
      }
    });
    const back = (e: number): number => (ends[e] ? deep + (o.busy ? 2.2 : 1.2) : [from, to][e] ? 1 : 0), A = a + back(0), B = b - back(1);
    if (striped) line(A, B, shift, kind, yellow);
    if (o.busy) for (let i = 1; i < lanes; i++) for (const e of o.oneway ? [1] : [-1, 1]) along(A, B, shift + (o.oneway ? i * each - drive / 2 : e * i * each), lw, WHITE, lon, loff);
  }
  return P;
}

/** The cars at one street's kerbs. `full` is the share of its bays that are taken. */
export function kerbside(o: Outer, doc: WorldDoc, pick: Choose, full: number, edge: (x: number, z: number) => number): CarAt[] {
  const out: CarAt[] = [], n = rows(o), look = { ...PLAIN, ...doc.traffic }, left = drivesLeft(doc.place.cc), p: Spot = { x: 0, z: 0, dx: 0, dz: 0 };
  if (!n || hash(o.id, 3) < (look.park?.none ?? 0)) return out;
  const keep = Math.max(0, (look.rules?.junction ?? 5) - 1.6), half = o.wide / 2;
  for (const { a, b, from, to } of stretches(o, edge)) for (const sign of n > 1 ? [1, -1] : [1]) {
    const back = o.oneway ? o.oneway === 2 : (sign === 1) === left, end = b - (to ? keep : 0);
    let last = -1;
    for (let s = a + (from ? keep : 0), i = Math.round(a) * 64; ; i++) {
      const id = o.id * 131 + (sign > 0 ? 0 : 7919) + i, one = (k: number) => pick(20000 + id + k * 500009, (q) => !BIG.has(q) && !TWO.has(q) && q !== 'taxi' && !q.includes('rickshaw'), false);
      let c = one(0);
      for (let k = 1; k < 5 && c.colour === last; k++) c = one(k);
      const [len, wid] = SIZE[c.kind] ?? SIZE.sedan, gap = look.park_gap * (0.6 + 0.8 * hash(id, 9)) + 0.25, m = s + len / 2;
      if (m + len / 2 > end) break;
      s += len + gap;
      // (no kerb where another carriageway goes on beside it)
      if (hash(id, 95) > full || [m - len / 2, m + len / 2].some((t) => (spot(o, t, p), edge(p.x - p.dz * sign * (half + 1.6), p.z + p.dx * sign * (half + 1.6)) < 0.4))) { last = -1; continue; }
      last = c.colour;
      spot(o, m, p);
      const off = (half - 0.12 - 0.2 * hash(id, 91) - wid / 2) * sign, go = back ? -1 : 1, against = !o.oneway && hash(id, 94) < (look.against ?? 0) ? -1 : 1;
      out.push({ x: p.x - p.dz * off, y: 0, z: p.z + p.dx * off, yaw: Math.atan2(p.dx * go * against, p.dz * go * against) + (hash(id, 92) - 0.5) * 0.045, pitch: 0, kind: c.kind as CarKind, colour: c.colour, seed: 20000 + id, lights: 0, brake: 0, speed: 0 });
    }
  }
  return out;
}

/** Who is standing along a street, `per` to 100 m of each pavement where it is an ordinary one: alone or by twos, as on the streets of the near ring (`pause` in walkers.ts). */
export function onFoot(o: Outer, per: number, edge: (x: number, z: number) => number): Stander[] {
  const out: Stander[] = [], p: Spot = { x: 0, z: 0, dx: 0, dz: 0 };
  for (const { a, b } of stretches(o, edge)) for (const e of [1, -1]) {
    const n = Math.floor(((b - a) / 145) * per * (BUSY[o.busy] ?? 0) + hash(o.id + e + Math.round(a), 101));
    for (let k = 0; k < n; k++) {
      const i = o.id * 7 + Math.round(a) * 131 + (e > 0 ? 0 : 65) + k, two = hash(i, 102) < 0.36, back = hash(i, 104) < 0.5, off = o.wide / 2 + 1.15 + hash(i, 105) * 1.1;
      // (each has a stretch to themselves, so that nobody stands in anybody)
      spot(o, a + ((k + 0.2 + 0.6 * hash(i, 103)) / n) * (b - a), p);
      const way = Math.atan2(back ? -p.dx : p.dx, back ? -p.dz : p.dz), looks = !two && hash(i, 106) < 0.25;
      for (let m = 0; m < (two ? 2 : 1); m++) {
        const v = off + m * 0.72, x = p.x - p.dz * e * v, z = p.z + p.dx * e * v, goes = !looks && hash(i * 2 + m, 107) < 0.62;
        if (edge(x, z) < 0.7) continue;
        out.push({ x, z, yaw: way + (looks ? (hash(i, 108) < 0.5 ? 1.57 : -1.57) : 0) + (hash(i * 2 + m, 109) - 0.5) * 0.5, seed: 900000 + i * 2 + m, luck: Math.sqrt(hash(i, 110)), up: false, act: goes || two ? undefined : rest(i, false), clan: two ? 900000 + i : undefined, of: two ? 2 : 1, nth: m, go: goes ? (hash(i * 2 + m, 111) < 0.5 ? 0 : 0.5) + 0.03 + 0.07 * hash(i * 2 + m, 112) : undefined });
      }
    }
  }
  return out;
}

export class OuterStreets {
  /** which streets come through each square */
  private readonly squares = new Map<string, Outer[]>();
  private readonly painted = new Map<string, THREE.Mesh | null>();
  private readonly strokes = new Map<Outer, Float32Array>();
  private readonly cars = new Map<Outer, CarAt[]>();
  private readonly eye = new THREE.Vector3(1e9, 0, 0);

  private constructor(private readonly doc: WorldDoc, private readonly terrain: Terrain, all: Outer[]) {
    for (const o of all) {
      const at = new Set<string>();
      for (let i = 1; i < o.x.length; i++) for (let t = 0, n = Math.ceil((o.s[i] - o.s[i - 1]) / 20); t <= n; t++) at.add(this.key(o.x[i - 1] + ((o.x[i] - o.x[i - 1]) * t) / n, o.z[i - 1] + ((o.z[i] - o.z[i - 1]) * t) / n));
      for (const k of at) { const l = this.squares.get(k); if (l) l.push(o); else this.squares.set(k, [o]); }
    }
  }
  static async load(src: Source, doc: WorldDoc, terrain: Terrain): Promise<OuterStreets | null> {
    const r = doc.rings[1], d = r?.streets;
    if (!d || !doc.roads || !terrain.rings[1]?.streets) return null;
    const [runs, corners, uses] = await Promise.all([src.bin(d.runs), src.bin(d.corners), d.uses ? src.bin(d.uses) : null]);
    return new OuterStreets(doc, terrain, outerLines(d, new Uint16Array(runs), new Int16Array(corners), uses && new Uint8Array(uses), r.cx, r.cz));
  }

  /** Where street lamps stand out there: feet, x, y and z of each. Not on a back lane, on alternate sides, on both of a broad street. */
  lamps(): Float32Array {
    const out: number[] = [], p: Spot = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const o of new Set([...this.squares.values()].flat())) {
      const L = o.s[o.s.length - 1], n = Math.max(1, Math.round(L / LAMPS));
      if (L < 12) continue;
      for (let i = 0; i < n; i++) for (const e of o.wide > 15 ? [1, -1] : [i % 2 ? 1 : -1]) {
        spot(o, ((i + 0.5 + (e < 0 && o.wide > 15 ? 0.25 : 0)) / n) * L, p);
        const x = p.x - p.dz * e * (o.wide / 2 + 0.55), z = p.z + p.dx * e * (o.wide / 2 + 0.55);
        if (!this.own(x, z) && this.edge(x, z) > 0.2) out.push(x, this.terrain.height(x, z), z);
      }
    }
    return new Float32Array(out);
  }

  private key(x: number, z: number): string { return `${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`; }
  /** (the near ring has its own) */
  private readonly own = (x: number, z: number, by = 0): boolean => { const r = this.doc.rings[0]; return Math.abs(x - r.cx) < r.half + by && Math.abs(z - r.cz) < r.half + by; };
  private readonly edge = (x: number, z: number): number => this.terrain.rings[1].streets!.from(x, z);
  get ready(): boolean { return this.terrain.rings[1].streets!.here; }

  private about(e: { x: number; z: number }, reach: number): string[] {
    const out: string[] = [], i = Math.floor(e.x / SQUARE), j = Math.floor(e.z / SQUARE), n = Math.ceil(reach / SQUARE);
    for (let b = j - n; b <= j + n; b++) for (let a = i - n; a <= i + n; a++) {
      const dx = Math.max(a * SQUARE - e.x, 0, e.x - (a + 1) * SQUARE), dz = Math.max(b * SQUARE - e.z, 0, e.z - (b + 1) * SQUARE);
      if (Math.hypot(dx, dz) < reach) out.push(`${a},${b}`);
    }
    return out;
  }

  /** Lay the paint of one more square that has come near, or of all of them, and take up what is far behind. */
  paint(eye: THREE.Vector3, mat: THREE.Material, group: THREE.Group, all = false): void {
    if (!this.ready || !this.squares.size) return;
    for (const k of this.about(eye, REACH)) {
      if (this.painted.has(k)) continue;
      const P: number[] = [];
      for (const o of this.squares.get(k) ?? []) {
        let s = this.strokes.get(o);
        if (!s) this.strokes.set(o, (s = new Float32Array(strokes(o, this.doc.roads!, drivesLeft(this.doc.place.cc), this.edge))));
        for (let i = 0; i < s.length; i += 12) if (this.key(s[i], s[i + 1]) === k && !this.own(s[i], s[i + 1])) P.push(...s.subarray(i, i + 12));
      }
      const [piece] = P.length ? layPaint(new Float32Array(P), (x, z) => this.terrain.height(x, z)) : [];
      if (piece) {
        const g = new THREE.BufferGeometry(), n = piece.lists.position.length / 3;
        for (const [name, a] of Object.entries(piece.lists)) g.setAttribute(name, new THREE.BufferAttribute(a, a.length / n));
        g.setIndex(new THREE.BufferAttribute(piece.index, 1));
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = -1;
        group.add(m);
        this.painted.set(k, m);
      } else this.painted.set(k, null);
      if (piece && !all) return;
    }
    if (this.painted.size > 60) for (const [k, m] of this.painted) {
      const [a, b] = k.split(',').map(Number);
      if (Math.hypot((a + 0.5) * SQUARE - eye.x, (b + 0.5) * SQUARE - eye.z) < GONE) continue;
      if (m) { group.remove(m); m.geometry.dispose(); }
      this.painted.delete(k);
    }
  }

  private people = new Map<Outer, Stander[]>();
  private per = 0;
  private readonly stood = { x: 1e9, z: 0, l: [] as Stander[] };
  /** Those standing on the pavements round about, `per` to 100 m. */
  folk(eye: { x: number; z: number }, per: number): Stander[] {
    if (!this.ready || per <= 0) return [];
    if (per !== this.per) { this.per = per; this.people = new Map(); this.stood.x = 1e9; }
    if (Math.hypot(eye.x - this.stood.x, eye.z - this.stood.z) < STEP / 2) return this.stood.l;
    this.stood.x = eye.x; this.stood.z = eye.z; this.stood.l = [];
    for (const o of new Set(this.about(eye, FOLK).flatMap((k) => this.squares.get(k) ?? []))) {
      let l = this.people.get(o);
      if (!l) this.people.set(o, (l = onFoot(o, per, this.edge).filter((q) => !this.own(q.x, q.z, 1))));
      this.stood.l.push(...l);
    }
    return this.stood.l;
  }

  /** The cars round about, when they have to be chosen again; else null. */
  standing(eye: THREE.Vector3, pick: Choose, full: number, settle: (c: CarAt) => void): CarAt[] | null {
    if (!this.ready || this.eye.distanceTo(eye) < STEP) return null;
    const first = this.eye.x > 1e8;
    this.eye.copy(eye);
    const near: { d: number; c: CarAt }[] = [];
    if (eye.y - this.terrain.height(eye.x, eye.z) < CARS) for (const o of new Set(this.about(eye, CARS).flatMap((k) => this.squares.get(k) ?? []))) {
      let l = this.cars.get(o);
      if (!l) { this.cars.set(o, (l = kerbside(o, this.doc, pick, full, this.edge).filter((c) => !this.own(c.x, c.z, 3)))); l.forEach(settle); }
      for (const c of l) { const d = Math.hypot(c.x - eye.x, c.z - eye.z); if (d < CARS) near.push({ d, c }); }
    }
    if (near.length > MOST) { near.sort((a, b) => a.d - b.d); near.length = MOST; }
    if (!near.length && (first || !this.any)) { this.any = false; return null; }
    this.any = near.length > 0;
    return near.map((n) => n.c);
  }
  private any = false;
}
