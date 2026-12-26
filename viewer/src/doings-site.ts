// Where people can be: what is ground, wall, water or trunk, how high it stands, and which spots are kept clear because
// somebody stood there and took a picture.
import { basins } from './fountains';
import { ASPHALT, COBBLE, Cells, PAVING, hash, type At, type Path, type Roads, along } from './roads';
import { STEP_ON, type Decks } from './decks';
import type { Plan } from './buildings-plan';
import type { ViewDoc, WorldDoc } from './load';
import { upright } from './upright';
import type { Terrain } from './terrain';
import type { Water } from './water';

export interface Seat { x: number; y: number; z: number; yaw: number }
type XZ = [number, number];

/** How far somebody arriving sees before the first face: nearer than this a stranger fills the window. */
const ELBOW = 15;
/** … and how far those who only walk through its picture. */
const STRIDE = 16;
/** The first picture of a place has a clear foreground: strangers begin where they are a part of the scene and nobody studies a face or a hand. */
const FIRST = 25;
/** Behind and beside whoever arrives, too: turning round one meets nobody's face within arm's reach. A view that asks for less before it (`clear`) has less all round: on the platform
 *  of a lookout there is no more room than that, and it is full of people. */
const ROUND = 8;
/** `more`: so much further than usual. */
export type Clear = (x: number, z: number, r?: number, more?: number) => boolean;
/** The first `far` metres before each of these eyes (or as many as it says itself), and the spot, `round` metres to all sides. */
const before = (eyes: { x: number; z: number; yaw: number; half: number; clear?: number; round?: number }[], far: number, round = 1.2): Clear => {
  const all = eyes.map((e) => ({ ...e, dx: Math.sin((e.yaw * Math.PI) / 180), dz: -Math.cos((e.yaw * Math.PI) / 180) }));
  return (x, z, r = 0, more = 0) => all.some((e) => {
    const u = x - e.x, v = z - e.z, d = Math.hypot(u, v);
    return d < (e.round ?? round) + r || (d < (e.clear ?? far) + r + more && Math.acos(Math.min(1, (u * e.dx + v * e.dz) / d)) < e.half + r / d);
  });
};
/** What is kept clear for the photos: the first metres of what each one looks at, and the very spot it was taken from. */
export const kept = (doc: WorldDoc): Clear => before(doc.photos.map(({ pose: p }) => ({ x: p.position[0], z: p.position[2], yaw: p.yaw, half: Math.atan(Math.tan((p.vfov * Math.PI) / 360) * 1.6) + 0.06 })), 15);
/** Where whoever comes may be set down: at the spot a link names (show.ts), and where there is no photo at the place itself or one of its own views. */
export const eyes = (doc: WorldDoc): { x: number; z: number; yaw: number; clear?: number; half?: number }[] => {
  // (a broad lens shows whoever sits at its edge too: a head as large as a door, at a café in Antwerp)
  const wide = (v: ViewDoc): number => Math.max(0.8, Math.atan(Math.tan((upright({ position: [0, 0, 0], yaw: 0, pitch: v.pitch, roll: 0, vfov: v.lens ?? 48 }).vfov * Math.PI) / 360) * 1.78) + 0.05);
  const v = new URLSearchParams(globalThis.location?.hash?.slice(1) ?? '').get('v')?.split(',').map(Number), link = v && v.length > 5 && v.every(Number.isFinite) ? [{ x: v[0], z: v[2], yaw: v[3] }] : [];
  if (doc.photos.length) return link;
  // (where one of them has no more room than that, whoever is set down a few steps beside it has not either)
  const tight = (doc.views ?? []).filter((q) => (q.clear ?? ROUND) < ROUND), room = (x: number, z: number): number | undefined => tight.find((q) => Math.hypot(q.x - x, q.z - z) < 25)?.clear;
  return [...link.map((q) => ({ ...q, clear: room(q.x, q.z) })), ...(doc.views ?? []).map((q) => ({ x: q.x, z: q.z, yaw: q.yaw, clear: q.clear ?? room(q.x, q.z), half: wide(q) })), ...(doc.stands ?? []).flatMap(([x, z, , yaw]) => (yaw === null ? [] : [{ x, z, yaw, clear: room(x, z) }]))];
};
/** Nobody stands right before any of them, though people may well walk by. */
export const arrival = (doc: WorldDoc): Clear => before(eyes(doc).map((e) => ({ ...e, half: e.half ?? 0.8 })), ELBOW);
/** Where nobody chose the first view, no car stands parked beside it with its flank across a quarter of the picture. */
export const beside = (doc: WorldDoc): ((x: number, z: number) => boolean) => {
  const v = doc.photos.length ? undefined : doc.views?.[0], a = ((v?.yaw ?? 0) * Math.PI) / 180, p = Math.sin(a), q = -Math.cos(a);
  if (!v || v.score === undefined) return () => false;
  return (x, z) => { const on = (x - v.x) * p + (z - v.z) * q, off = Math.abs((z - v.z) * p - (x - v.x) * q); return on > -1 && Math.hypot(Math.max(0, on - 2.3), Math.max(0, off - 0.9)) < 6.5 - 2.3 * Math.min(1, Math.max(0, on) / 6); };
};
/** Whoever walks by comes nearer than whoever stands about: a main street with nobody on it is no street. */
export const passing = (doc: WorldDoc): Clear => before(eyes(doc).map((e) => ({ ...e, half: e.half ?? 0.8, round: Math.min(ROUND, e.clear ?? ROUND) })), STRIDE);
/** The same for people, who keep further off from the view that is seen first. */
export const company = (doc: WorldDoc): Clear => {
  const near = arrival(doc), v = doc.photos.length ? undefined : doc.views?.[0], far = v ? before([{ x: v.x, z: v.z, yaw: v.yaw, half: 0.8 }], v.clear ?? FIRST) : null, about = before(eyes(doc).map((e) => ({ ...e, half: 0, clear: 0, round: Math.min(ROUND, e.clear ?? ROUND) })), 0);
  return (x, z, r, more) => near(x, z, r, more) || !!far?.(x, z, r, more) || about(x, z, r);
};
/** The middle of the place's own views: a post there cuts the first picture in two. */
export const ahead = (doc: WorldDoc): Clear => before((doc.views ?? []).map((v) => ({ x: v.x, z: v.z, yaw: v.yaw, half: 0.36 })), 11);

/** Where the things that place files tell leave nobody room: circles, x, z and how wide. Nobody stands or walks inside broad steps that are sat on (folk_spots.py), hollow or not. */
export const filled = (doc: WorldDoc): [number, number, number][] => [...(doc.inTheWay ?? []), ...(doc.folk?.spots ?? []).flatMap(({ flight: f, at }) => {
  if (!f || !at) return [];
  const [x, z, yaw] = at, long = f[2] * f[4], out: [number, number, number][] = [];
  for (let b = 0.7; b < long; b += 1.1) for (let a = 0.6 - f[1] / 2; a < f[1] / 2; a += 1.1) out.push([x + Math.cos(yaw) * a - Math.sin(yaw) * b, z - Math.sin(yaw) * a - Math.cos(yaw) * b, 0.8]);
  return out;
})];

export class Site {
  private readonly taken = new Cells<{ x: number; z: number; r: number }>(8);
  private readonly wetMap: { wet(x: number, z: number): boolean } | null;
  /** In front of where a photo was taken or somebody arrives, or on the very spot. */
  readonly seen: (x: number, z: number, r?: number) => boolean;
  readonly benches: Seat[];

  private readonly pools: ReturnType<typeof basins>;
  constructor(readonly doc: WorldDoc, readonly terrain: Terrain, readonly plan: Plan, private readonly water: Water | null, trees: [x: number, z: number, r: number][], seats: Seat[], private readonly roads: Roads | null = null, private readonly clear: (x: number, z: number, r: number) => boolean = () => true, private readonly kerb: (x: number, z: number) => number = () => 0, private readonly decks: Decks | null = null) {
    this.wetMap = water?.near0 ?? null;
    this.pools = basins(doc);
    for (const [x, z, r] of trees) this.take(x, z, r);
    this.benches = seats;
    const sea = (doc.water as { sea?: { level: number; swell?: number } } | undefined)?.sea;
    this.swash = sea ? sea.level + 0.12 + 1.5 * Math.min(1.15, 0.05 + (sea.swell ?? 0.3) * 0.62) : -Infinity;
    const photo = kept(doc), first = company(doc);
    this.seen = (x, z, r) => photo(x, z, r) || first(x, z, r);
  }

  take(x: number, z: number, r: number): void { this.taken.add(x, z, { x, z, r }); }
  /** Has anything been put here already? */
  empty(x: number, z: number, r: number): boolean {
    let ok = true;
    this.taken.near(x, z, r + 3, (t) => { if ((t.x - x) ** 2 + (t.z - z) ** 2 < (r + t.r) ** 2) ok = false; });
    return ok;
  }
  /** Room for somebody on their way: nothing put here, and no lamp or bench either. */
  room(x: number, z: number, r: number): boolean { return this.empty(x, z, r) && this.clear(x, z, r); }
  /** What feet stand on: a bridge where it is over water or down at the street, else the ground, or the pavement over it. */
  height(x: number, z: number): number {
    const g = this.terrain.height(x, z), d = this.decks?.any ? this.decks.height(x, z) : null;
    return d !== null && (d - g < STEP_ON || this.wet(x, z)) ? d : g + this.kerb(x, z);
  }
  /** Somewhere to put a foot without getting it wet. */
  /** Dry stone or a deck under it, and no fountain's basin (a whole crowd had stood in the Trevi). */
  footing(x: number, z: number): boolean { return !this.wet(x, z) && !this.pools.in(x, z) || (this.decks?.any === true && this.decks.height(x, z) !== null); }
  /** How deep the water is, 0 on land. */
  depth(x: number, z: number): number {
    if (!this.wetMap?.wet(x, z)) return 0;
    const y = this.level(x, z);
    return y === null ? 0 : Math.max(0, y - this.terrain.height(x, z));
  }
  wet(x: number, z: number): boolean { return this.wetMap?.wet(x, z) ?? false; }
  private readonly swash: number;
  /** Above where the waves run up the sand. */
  dry(x: number, z: number): boolean { return this.height(x, z) > this.swash; }
  private readonly levels = new Map<number, number | null>();
  /** Still water's height. Out in the middle of a wide river nothing says it near by, and it is what the nearest that does says. */
  private level(x: number, z: number): number | null {
    const y = this.water?.top(x, z) ?? null;
    if (y !== null || !this.water) return y;
    const i = Math.floor(x / 24), j = Math.floor(z / 24), k = (i + 2048) * 4096 + j + 2048;
    let v = this.levels.get(k);
    if (v === undefined) {
      v = null;
      for (let d = 20; d <= 620 && v === null; d += d < 160 ? 14 : 28) for (let q = 0; q < 16 && v === null; q++) { const a = q * 0.3927 + d, u = i * 24 + 12 + Math.sin(a) * d, w = j * 24 + 12 + Math.cos(a) * d; if (this.wetMap?.wet(u, w)) v = this.water.top(u, w); }
      this.levels.set(k, v);
    }
    return v;
  }
  /** The water's surface, still. */
  top(x: number, z: number): number { return this.level(x, z) ?? this.terrain.height(x, z); }
  lift(x: number, z: number, time: number): number { return this.water?.lift(x, z, time) ?? 0; }
  solid(x: number, z: number, r = 0.3): boolean {
    const s = this.plan;
    return s.solid(x, z) || s.solid(x + r, z) || s.solid(x - r, z) || s.solid(x, z + r) || s.solid(x, z - r);
  }
  /** The steepest the ground climbs here, a metre along. */
  slope(x: number, z: number, e = 0.6): number { return Math.hypot(this.height(x + e, z) - this.height(x - e, z), this.height(x, z + e) - this.height(x, z - e)) / (2 * e); }
  /** Dry ground with room to stand, lie or put something down. */
  free(x: number, z: number, r = 0.35, steep = 0.45, road = false): boolean {
    return !this.solid(x, z, r) && !(this.decks?.any && this.decks.low(x, z, this.terrain.height(x, z))) && this.footing(x, z) && (road || this.terrain.classAt(x, z) !== ASPHALT) && this.slope(x, z) < steep && !this.seen(x, z, r) && this.empty(x, z, r) && this.clear(x, z, r * 0.8);
  }
  /** The same for those who stand in the road on purpose. */
  inRoad(): Site { return Object.assign(Object.create(this) as Site, { free: (x: number, z: number, r?: number, steep?: number) => this.free(x, z, r, steep, true) }); }
  /** Water at least so deep, clear of the banks. */
  afloat(x: number, z: number, deep: number, most = 1e9): boolean {
    const d = this.depth(x, z);
    return d >= deep && d <= most && !this.solid(x, z) && !this.seen(x, z, 0.6);
  }
  /** Laid in stone for people: not the setts that cars drive on. */
  stone(x: number, z: number): boolean { const c = this.terrain.classAt(x, z), b = c === COBBLE && this.roads?.beside(x, z, 14); return c === PAVING || (c === COBBLE && !(b && b.road.rank > 0 && b.d < b.road.w / 2 + 0.2)); }
  /** How far out from the middle of the road here its edge is; 0 where there is none. */
  verge(x: number, z: number): number { const b = this.roads?.beside(x, z, 3); return b && b.d < 1.6 ? b.road.w / 2 : 0; }
  /** Which way the water is and how far, looking round as far as `reach`: radians, 0 faces +z. */
  shore(x: number, z: number, reach: number): { yaw: number; d: number } | null {
    for (let d = 1; d <= reach; d += d < 12 ? 1 : 4) {
      let u = 0, v = 0;
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; if (this.wet(x + Math.sin(a) * d, z + Math.cos(a) * d)) { u += Math.sin(a); v += Math.cos(a); } }
      if (u || v) return { yaw: Math.atan2(u, v), d };
    }
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------- areas

/** An outline and what is in it. */
export class Area {
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number; readonly size: number;
  /** its middle, its long way and how far it reaches along and across that */
  readonly cx: number; readonly cz: number; readonly yaw: number; readonly long: number; readonly wide: number;
  constructor(readonly p: number[]) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity, s = 0;
    const n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const x = p[i * 2], z = p[i * 2 + 1], j = ((i + 1) % n) * 2;
      a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z);
      s += x * p[j + 1] - p[j] * z;
    }
    this.x0 = a; this.z0 = b; this.x1 = c; this.z1 = d; this.size = Math.abs(s) / 2;
    // the least box round it
    let best = Infinity, box = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const j = ((i + 1) % n) * 2, u = p[j] - p[i * 2], v = p[j + 1] - p[i * 2 + 1], l = Math.hypot(u, v);
      if (l < 1e-6) continue;
      const ux = u / l, uz = v / l;
      let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
      for (let k = 0; k < n; k++) { const f = p[k * 2] * ux + p[k * 2 + 1] * uz, g = p[k * 2 + 1] * ux - p[k * 2] * uz; p0 = Math.min(p0, f); p1 = Math.max(p1, f); q0 = Math.min(q0, g); q1 = Math.max(q1, g); }
      const w = p1 - p0, h = q1 - q0;
      if (w * h < best) { best = w * h; const f = (p0 + p1) / 2, g = (q0 + q1) / 2; box = [f * ux - g * uz, f * uz + g * ux, w >= h ? Math.atan2(ux, uz) : Math.atan2(-uz, ux), Math.max(w, h), Math.min(w, h)]; }
    }
    [this.cx, this.cz, this.yaw, this.long, this.wide] = box;
  }
  has(x: number, z: number): boolean {
    const p = this.p;
    let odd = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
    return odd;
  }
  /** Somewhere in it that will do, by luck; null after enough tries. */
  find(seed: number, good: (x: number, z: number) => boolean, tries = 40): XZ | null {
    for (let k = 0; k < tries; k++) {
      const x = this.x0 + hash(seed, 400 + k * 2) * (this.x1 - this.x0), z = this.z0 + hash(seed, 401 + k * 2) * (this.z1 - this.z0);
      if (this.has(x, z) && good(x, z)) return [x, z];
    }
    return null;
  }
}

/** Where a spot is: its area, or points, or somewhere round its points. */
export const facing = (dx: number, dz: number): number => Math.atan2(dx, dz);
/** The pieces of a line where somebody on foot can go, longest first. */
export function pieces(site: Site, p: Path, ok: (x: number, z: number) => boolean, least = 12): [number, number][] {
  const out: [number, number][] = [], a: At = { x: 0, z: 0, dx: 0, dz: 0 };
  let from = -1;
  for (let s = 0; s <= p.len; s += 1) {
    along(p, s, a);
    const good = !site.seen(a.x, a.z, 0.8) && ok(a.x, a.z);
    if (good && from < 0) from = s;
    if ((!good || s + 1 > p.len) && from >= 0) { if (s - from >= least) out.push([from, good ? p.len : s - 1]); from = -1; }
  }
  return out.sort((u, v) => v[1] - v[0] - (u[1] - u[0]));
}
