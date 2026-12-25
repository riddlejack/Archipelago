// People on foot, stepped with the traffic: along the walks, waiting at the kerb, crossing when they may, stepping round each other.
import { rest } from './doings-cast';
import { DT, byHour, type Traffic } from './traffic';
import { ASPHALT, Cells, along, hash, walkAt, walkTime, type At, type Cross, type Ground, type Road, type Roads } from './roads';
import type { Walk, Walks } from './walks';
import type { FolkDoc } from './folk';
import type { Doable } from './person-gait';
import type { Clear } from './doings-site';

/** Metres from the middle of a world to where its edge begins. */
const EDGE = 280;
/** Metres from tar to tar: a strip no wider than this between two streets is no pavement. */
const ISLAND = 9;

export interface Walker {
  id: number; /** how many go together */ size: number; walk: Walk; dir: 1 | -1; s: number; lat: number; keep: number; pace: number; v: number; came: number;
  /** the crossing it is on */ cross: Cross | null; stand: number;
  /** corners it has gone round: each turn it takes is its own luck, whoever else is about */ turns: number;
  /** till when it has stopped at the end of its way, looking about, before it goes back */ rest: number;
  /** it has crossed one road and is still on the tar */ wade: boolean;
  /** how far it is out of its way round something */ round: number;
  /** which half of a step it moves in, and its luck when a crowd is too large to draw */ half: 0 | 1; luck: number;
  x: number; z: number; yaw: number; ox: number; oz: number; oyaw: number;
  /** how many tenths of a second its last step took, and how many of them have gone by since (Walkers.glance) */ long?: number; gone?: number;
  /** which way those who go together are strung out: it comes round after them, so that nobody is swung about at the end of a line */
  tail: number; otail: number;
}
export interface Stander {
  x: number; z: number; yaw: number; seed: number; luck: number; /** on a bridge, where there is one */ up: boolean;
  /** how they stand, if not as they would by themselves */ act?: Doable;
  /** in company: whose, how many they are and which of them this is; one after another has the word */ clan?: number; of?: number; nth?: number;
  /** with one foot before the other: how far round a stride */ go?: number;
  /** on stairs */ steps?: boolean;
  /** how their feet stand where the ground slopes, null where it does not (worked out once they are seen) */ foot?: Doable | null;
}
/** What the people of a place do, as whoever looks on has chosen (Street.life). `busy`: everybody who is out walks, as in a street that is counted.
 *  `move`: most have stopped, to talk, to look at a phone, against a wall, and a few go by. `still`, and so it begins: nobody goes anywhere; whoever would is standing with
 *  the others, none of them in the middle of a step. `none`: nobody is there. */
export type Life = 'busy' | 'move' | 'still' | 'none';
/** `move`: of those who would walk by, how many do and how many have stopped; the rest are not there. In `still` all of them are, or the streets look deserted */
const GOES = 0.28, STOPS = 0.44;

const HOURS = [0.12, 0.07, 0.04, 0.02, 0.02, 0.05, 0.15, 0.4, 0.7, 0.7, 0.7, 0.8, 1, 0.95, 0.85, 0.85, 0.9, 1, 1, 0.85, 0.7, 0.5, 0.35, 0.2];
/** metres: everybody nearer than this takes every step */
const EVERY = 60, FAINT = 110;
/** what a walk's ways are cut by, worked out once for a world */
type Cut = [from: number, to: number][];
const CUTS = new WeakMap<Walks, { shut: Cut[]; deep: [Float32Array, Float32Array] }>();

/** `room`: nothing stands there; `free`: nor is it a wall or a road */
interface Band { x: number; z: number; r: number }
/** Metres further that no stairs before somebody's first view are walked on: from the pavement above, whoever goes down is a body without legs. */
const STAIRS = 40;
interface Round { /** those who go about in company, where they are at a time */ bands?(time: number): Band[]; room(x: number, z: number, r: number): boolean; free(x: number, z: number, r: number, steep: number): boolean; /** somebody could step there for a moment, be it off the pavement */ step?(x: number, z: number): boolean }

/** Beyond the middle of a great city most of those who are out do not fit into a world. Where somebody comes, so many of them are there after all; how far off, in metres,
 *  they are called, and after how many more it is seen to again; and how many parties at most in one frame. */
const CALLED = 0.6, CALL = 170, AGAIN = 25, AT_ONCE = 50;

export class Walkers {
  readonly list: Walker[] = [];
  readonly standing: Stander[] = [];
  private readonly halts = new Cells<Band>(8);
  /** of each walk, how many more parties would be standing there, and who they are, once somebody has come near */
  private readonly more: Float32Array; private readonly called = new Map<number, Stander[]>();
  private readonly about: Stander[] = []; private readonly seenFrom = { x: 1e9, z: 0 };
  private readonly calling: [kept: (x: number, z: number, r?: number) => boolean, by: Clear];
  /** somebody near is still to be called (`around`) */
  waiting = false;
  /** how many stand along 100 metres of a pavement toward the edge of the world, at this hour */
  readonly rim: number;
  private readonly on: Walker[][];
  /** stretches of each walk nobody goes along: a photo was taken across them, or a house stands on them */
  private readonly shut: Cut[];
  /** how far one gets into each walk from its end and from its start, on and on, before there is nothing but the way back */
  private readonly deep: [Float32Array, Float32Array];
  private readonly p: At = { x: 0, z: 0, dx: 0, dz: 0 };
  /** how many each walk would have at the busiest hour, to 100 m: where most go is where most turn to */
  private readonly much: Float32Array; private readonly full: number;

  /** `most`: how many people a world can have on foot. Where more would be about, those far from its middle are the ones left out. `grown`: flower beds and hedges. */
  constructor(readonly walks: Walks, readonly roads: Roads, private readonly traffic: Traffic, private readonly ground: Ground, hour: number, folk?: FolkDoc, kept: (x: number, z: number, r?: number) => boolean = () => false, first: Clear = () => false, most = 4200, private readonly pass: Clear = first, life: Life = 'busy', private readonly grown: Clear = () => false) {
    const all = walks.walks, sum: number[] = [], full = folk?.street ?? 1, h = byHour(folk?.hours.street ?? HOURS, hour) * full;
    this.on = all.map(() => []);
    this.full = full || 1;
    let cut = CUTS.get(walks);
    if (!cut) { const shut = all.map((w) => this.cuts(w, kept)); CUTS.set(walks, (cut = { shut, deep: this.ends(shut) })); }
    this.shut = cut.shut;
    this.deep = cut.deep;
    // few set out where there is no going on, unless it is where all have come to stand
    // where there is always a crowd it keeps hours of its own
    const usual = Math.max(0.02, h / Math.max(full, 1e-6)), much = (this.much = Float32Array.from(all, (w) => Math.max(w.busy * full, w.crush ? (w.crush.n * (folk?.usual ?? 1) * byHour(w.crush.by.hours, hour)) / usual : 0)));
    const ask = all.map((w) => (life === 'still' && w.crush ? 1 : Math.min(1, (this.deep[0][w.id] + this.deep[1][w.id]) / 160)) * ((w.len - this.shut[w.id].reduce((q, [a, b]) => q + b - a, 0)) / 100) * much[w.id]), far = all.map((w) => Math.hypot(w.x[w.n >> 1], w.z[w.n >> 1]));
    // as many as there would be for as far out as they last, and ever fewer beyond; by the busiest hour, so that whoever is about at a quiet one is there at a busy one too
    let r = 1e5;
    const thin = (i: number): number => ask[i] * Math.min(1, (r / Math.max(1, far[i])) ** 2);
    if (ask.reduce((a, b) => a + b, 0) > most) for (let lo = 0, hi = 4000, k = 0; k < 24; k++) { r = (lo + hi) / 2; let q = 0; for (let i = 0; i < ask.length; i++) q += thin(i); if (q > most) hi = r; else lo = r; }
    let total = 0;
    for (let i = 0; i < all.length; i++) sum.push((total += thin(i)));
    // most go alone, so 1.45 people to a party
    const n = Math.round(full ? (total * Math.max(h / full, all.some((w) => w.crush) ? 0.02 : 0)) / 1.45 : 0);
    for (let i = 0; i < n; i++) {
      const at = hash(i, 31) * total;
      let lo = 0, hi = sum.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < at) lo = m + 1; else hi = m; }
      const w = all[lo], u = hash(i, 32), s = hash(i, 33) * w.len, g = hash(i, 34);
      if (w.over.some((o) => s > o.s0 - 0.5 && s < o.s1 + 0.5) || this.shut[w.id].some(([a, b]) => s > a - 1.5 && s < b + 1.5)) continue;
      const size = g < 0.68 ? 1 : g < 0.92 ? 2 : g < 0.98 ? 3 : 4;
      // out in the country a path is there to be walked along
      const open = w.c === 'path' || w.c === 'track' || w.c === 'steps' || w.c === 'bridleway' || w.c === 'shoulder' || !!w.axis, fate = life === 'busy' ? 0 : hash(i, 60);
      if (life === 'still' || fate >= (open ? 0.5 : GOES)) { if (life === 'still' || fate < (open ? 0.6 : GOES + STOPS)) this.halt(i, w, s, size, (x, z, r) => kept(x, z, r) || first(x, z, r), (x, z, r) => kept(x, z, r) || pass(x, z, r)); continue; }
      // to their own side where it is narrow, anywhere where it is wide
      const side = this.roads.left ? -1 : 1, slow = w.c === 'path' || w.busy < 0.6 ? 0.9 : 1, keep = side * (w.c === 'living_street' ? 0.6 + hash(i, 35) * 0.4 : hash(i, 35) * 1.3 - 0.3); // where cars come through too, along its sides
      const k: Walker = { id: i, size, walk: w, dir: w.face && hash(i, 53) < 0.9 ? w.face : u < 0.5 ? 1 : -1, s, lat: 0, keep: hash(i, 39) < 0.3 ? -keep : keep, pace: (1.05 + hash(i, 36) * 0.5 - (size - 1) * 0.06) * slow, v: 0, came: hash(i, 37) * 40, cross: null, stand: 0.5 + hash(i, 38) * 3.4, turns: 0, rest: 0, wade: false, round: 0, half: (this.list.length & 1) as 0 | 1, luck: Math.sqrt(hash(i, 51)),
        x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oyaw: 0, tail: 0, otail: 0 };
      k.v = k.pace;
      k.lat = this.within(k, this.own(k));
      along(w, s, this.p);
      k.x = k.ox = this.p.x - this.p.dz * k.lat * k.dir;
      k.z = k.oz = this.p.z + this.p.dx * k.lat * k.dir;
      k.yaw = k.oyaw = k.tail = k.otail = Math.atan2(this.p.dx * k.dir, this.p.dz * k.dir);
      this.list.push(k);
      this.on[w.id].push(k);
    }
    const less = (CALLED * h) / Math.max(full, 1e-6), edge = all.filter((w, i) => w.c === 'pavement' && far[i] > EDGE), long = edge.reduce((q, w) => q + w.len, 0);
    this.calling = [(x, z, r) => kept(x, z, r) || first(x, z, r), (x, z, r) => kept(x, z, r) || pass(x, z, r)];
    this.more = Float32Array.from(all, (_, i) => (life === 'still' ? ((ask[i] - thin(i)) * less) / 1.45 : 0));
    this.rim = life === 'still' && long > 400 ? (edge.reduce((q, w) => q + w.len * much[w.id], 0) / long) * less : 0;
    this.idle(ground, h, new Set(folk?.spots.map((s) => s.do)), (x, z, r) => kept(x, z, r) || first(x, z, r));
  }

  /** Those who are standing within sight of a place but were too many for the world: each walk's are worked out once, when somebody first comes near, a few walks in a frame. */
  around(x: number, z: number): Stander[] {
    if (!this.waiting && Math.hypot(x - this.seenFrom.x, z - this.seenFrom.z) < AGAIN) return this.about;
    this.seenFrom.x = x; this.seenFrom.z = z;
    this.waiting = false;
    this.about.length = 0;
    let left = AT_ONCE;
    for (const w of this.walks.walks) {
      const m = w.n >> 1;
      if (this.more[w.id] <= 0 || Math.hypot(w.x[m] - x, w.z[m] - z) > CALL + w.len / 2) continue;
      let l = this.called.get(w.id);
      if (!l) {
        if (left <= 0) { this.waiting = true; continue; }
        const from = this.standing.length, n = Math.floor(this.more[w.id] + hash(w.id, 81));
        for (let k = 0; k < n; k++) {
          const i = 20000 + w.id * 41 + k, s = hash(i, 33) * w.len, g = hash(i, 34);
          if (w.over.some((o) => s > o.s0 - 0.5 && s < o.s1 + 0.5) || this.shut[w.id].some(([a, b]) => s > a - 1.5 && s < b + 1.5)) continue;
          this.halt(i, w, s, g < 0.68 ? 1 : g < 0.92 ? 2 : g < 0.98 ? 3 : 4, ...this.calling);
        }
        l = this.standing.splice(from).filter((p) => !this.round || this.round.room(p.x, p.z, 0.2));
        left -= n + 1;
        this.called.set(w.id, l);
      }
      this.about.push(...l);
    }
    return this.about;
  }

  /** One party that has stopped: a few against a wall or in a ring at the edge of the pavement, most on their way along it, wherever they would be walking. `by`: what is kept clear of those. */
  private halt(i: number, w: Walk, s: number, size: number, kept: (x: number, z: number, r?: number) => boolean, by: Clear): void {
    if (hash(i, 70) >= [0.24, 0.36, 0.5, 0.6][size - 1]) { this.pause(i, w, s, size, by); return; }
    const B = this.walks.built, T = this.ground, R = w.room, j = Math.max(0, Math.min(R[0].length - 1, Math.round(s))), at = along(w, s, this.q), fx = at.dx, fz = at.dz, x0 = at.x, z0 = at.z, side = hash(i, 61) < 0.5 ? 1 : -1;
    const spot = (o: number): [number, number] => [x0 - fz * o, z0 + fx * o];
    const free = (x: number, z: number, r: number): boolean => !kept(x, z, 0.4) && this.level(w, x, z, r);
    const alone = (x: number, z: number, r: number, gap: number): boolean => this.alone(x, z, r, gap);
    const add = (x: number, z: number, yaw: number, n: number, act?: Doable, of = 1): void => { this.standing.push({ x, z, yaw, seed: 40000 + i * 7 + n * 131, luck: Math.sqrt(hash(i, 40)), up: w.deck, act, clan: of > 1 ? i : undefined, of, nth: n, steps: w.c === 'steps' }); };
    if (size < 3 && !w.deck && (size === 1 || hash(i, 62) < 0.4)) for (const e of [side, -side]) {
      // a wall within a step of where there is room to walk, and as far off to either hand
      const wall = (along_: number): number => { for (let o = 0.4; o < R[e > 0 ? 1 : 0][j] + 1.4; o += 0.06) { const [x, z] = spot(o * e); if (B.solid(x + fx * along_, z + fz * along_)) return o; } return NaN; }, o = wall(0), a = wall(0.35), b = wall(-0.35);
      if (!(Math.abs(a - b) < 0.5 && Math.abs((a + b) / 2 - o) < 0.12)) continue;
      const [px, pz] = spot((o - 0.27) * e);
      if (!alone(px, pz, size > 1 ? 0.65 : 0.35, 1.6 + 5 * hash(i, 69) ** 2)) continue;
      this.halts.add(px, pz, { x: px, z: pz, r: size > 1 ? 0.65 : 0.35 });
      // (which way it runs: they stand square to it)
      const skew = Math.atan2((a - b) * e, 0.7), yaw = Math.atan2(fz * e, -fx * e) - skew;
      for (let n = 0; n < size; n++) {
        const m = (n - (size - 1) / 2) * 0.62, [x, z] = spot((o + ((a - b) / 0.7) * m - 0.27) * e), X = x + fx * m, Z = z + fz * m;
        if (kept(X, Z, 0.4) || T.classAt(X, Z) === ASPHALT || B.solid(X, Z)) continue;
        add(X, Z, yaw + (size > 1 ? (n ? -1 : 1) * e * 0.35 : 0), n, size > 1 && n ? 'leanTalk' : hash(i, 63) < 0.45 ? 'leanPhone' : hash(i, 63) < 0.7 ? 'lean' : 'leanRest');
      }
      return;
    }
    const wide = R[side > 0 ? 1 : 0][j], [cx, cz] = spot(side * Math.max(0, wide - (size > 1 ? 0.35 : 0.05))), r = [0, 0.42, 0.5, 0.58][size - 1], turn = hash(i, 64) * 6.283;
    if (!alone(cx, cz, r + 0.3, 0.45) || !free(cx, cz, 0.3)) { this.pause(i, w, s, size, by); return; }
    this.halts.add(cx, cz, { x: cx, z: cz, r: r + 0.3 });
    if (size === 1) { add(cx, cz, hash(i, 65) < 0.5 ? turn : Math.atan2(fz * side, -fx * side) + (turn - 3.14) * 0.3, 0, rest(i * 7, false)); return; }
    const l = Array.from({ length: size }, (_, n) => { const a = turn + (n / size) * 6.283 + (hash(i * 5 + n, 66) - 0.5) * 0.4; return [cx + Math.sin(a) * r, cz + Math.cos(a) * r, a + Math.PI + (hash(i * 5 + n, 67) - 0.5) * 0.5]; }).filter(([x, z]) => free(x, z, 0.28));
    if (l.length > 1) l.forEach(([x, z, yaw], n) => add(x, z, yaw, n, undefined, l.length));
  }

  /** Room to stand, off the road and on ground no steeper than the pavements of San Francisco, or on the stairs. */
  private level(w: Walk, x: number, z: number, r: number): boolean {
    const B = this.walks.built, T = this.ground;
    // (on a bridge no further than its pavement goes: the street that comes to it is often broader, and people hung in the air beside Colmar's)
    if (w.deck) return this.borne(x, z, r);
    return T.classAt(x, z) !== ASPHALT && !this.grown(x, z, r) && ![0, 1.57, 3.14, 4.71].some((a) => B.solid(x + Math.sin(a) * r, z + Math.cos(a) * r)) && Math.abs(T.height(x + 0.4, z) - T.height(x - 0.4, z)) + Math.abs(T.height(x, z + 0.4) - T.height(x, z - 0.4)) < (w.c === 'steps' ? 1 : 0.45);
  }
  /** Wholly on the pavement of a bridge's deck. */
  private borne(x: number, z: number, r: number): boolean {
    const D = this.roads.decks;
    return D.paved(x, z) && [0, 1.57, 3.14, 4.71].every((a) => D.paved(x + Math.sin(a) * r, z + Math.cos(a) * r));
  }
  /** Parties leave each other room, and few share a wall: a row of people along it looks like a police line. */
  private alone(x: number, z: number, r: number, gap: number): boolean {
    let ok = true;
    this.halts.near(x, z, r + gap + 0.6, (p) => { if ((p.x - x) ** 2 + (p.z - z) ** 2 < (r + gap + p.r) ** 2) ok = false; });
    return ok;
  }

  /** One party on its way along the pavement that has come to a stop there, as in a picture of a street: strung along it as those who walk are, alone or side by side, looking
   *  where they go or at each other, many with one foot before the other. Where somebody is already they are a few steps on. */
  private pause(i: number, w: Walk, s0: number, size: number, kept: Clear): void {
    const R = w.room, dir = w.face && hash(i, 53) < 0.9 ? w.face : hash(i, 32) < 0.5 ? 1 : -1, right = dir > 0 ? 1 : 0, hand = this.roads.left ? -1 : 1, own = hand * (w.c === 'living_street' ? 0.6 + hash(i, 35) * 0.4 : hash(i, 35) * 1.3 - 0.3), side0 = hash(i, 39) < 0.3 ? -own : own;
    for (let n = 0; n < 12; n++) {
      // (where it is full they stand closer, and farther to the one hand or the other)
      const keep = n < 4 ? side0 : 1.8 * hash(i * 13 + n, 80) - 0.9, s = s0 + (n & 1 ? 1 : -1) * ((n + 1) >> 1) * (2.2 + hash(i, 71));
      if (s < 0.5 || s > w.len - 0.5 || w.over.some((o) => s > o.s0 - 0.5 && s < o.s1 + 0.5) || this.shut[w.id].some(([a, b]) => s > a - 1.5 && s < b + 1.5)) continue;
      const j = Math.max(0, Math.min(R[0].length - 1, Math.round(s))), a = -R[1 - right][j], b = R[right][j], lat = w.crush ? a + ((keep + 1) / 2) * (b - a) : Math.max(a, Math.min(b, keep * w.half)), at = along(w, s, this.q), fx = at.dx * dir, fz = at.dz * dir, r = size > 1 ? 0.6 : 0.3;
      let x = at.x - fz * lat, z = at.z + fx * lat;
      // (one may walk along the edge of a road without a pavement, but whoever stops there steps off it)
      if (!w.deck && this.ground.classAt(x, z) === ASPHALT) for (let o = 1; o < 13; o++) {
        const off = lat + (o & 1 ? 1 : -1) * ((o + 1) >> 1) * 0.5, X = at.x - fz * off, Z = at.z + fx * off;
        if (this.ground.classAt(X, Z) !== ASPHALT && this.level(w, X, Z, r)) { x = X - fz * Math.sign(off - lat) * r * 0.6; z = Z + fx * Math.sign(off - lat) * r * 0.6; break; }
      }
      if (!this.alone(x, z, r, (0.5 + 1.3 * hash(i, 72)) * (n < 6 ? 1 : 0.4))) continue;
      const wide = w.half > 0.55 ? 1 : 0.35, l: [x: number, z: number, side: number][] = [];
      for (let m = 0; m < size; m++) {
        const row = m >> 1, pair = size - row * 2 > 1, side = pair ? (m % 2 ? -0.36 : 0.36) * wide : 0, back = wide < 1 ? m * 1.0 : row * 1.05 + (pair && m % 2 ? hash(i, 93) * 0.25 : 0), X = x - fz * side - fx * back, Z = z + fx * side - fz * back;
        if (!kept(X, Z, 0.4) && this.level(w, X, Z, 0.28)) l.push([X, Z, side]);
      }
      if (l.length < (n < 8 ? size : 1)) continue;
      this.halts.add(x, z, { x, z, r });
      const way = Math.atan2(fx, fz), looks = size === 1 && hash(i, 73) < 0.16;
      l.forEach(([X, Z, side], m) => {
        const q = i * 5 + m, goes = !looks && hash(q, 74) < 0.62;
        // (some have stopped for a window or for what is over the road)
        const yaw = looks ? way + (hash(i, 75) < 0.5 ? 1.57 : -1.57) + (hash(i, 76) - 0.5) : way + (hash(q, 76) - 0.5) * 0.4 + Math.sign(side) * hash(q, 77) * (goes ? 0.3 : 0.7);
        this.standing.push({ x: X, z: Z, yaw, seed: 40000 + i * 7 + m * 131, luck: Math.sqrt(hash(i, 40)), up: w.deck, act: goes || size > 1 ? undefined : rest(i * 7, false), clan: l.length > 1 ? i : undefined, of: l.length, nth: m, go: goes ? (hash(q, 78) < 0.5 ? 0 : 0.5) + 0.03 + 0.07 * hash(q, 79) : undefined, steps: w.c === 'steps' });
      });
      return;
    }
  }

  /** Those on foot, by where they are, for whoever drives. */
  private feet(): void { this.traffic.feet = new Cells(12); for (const k of this.list) this.traffic.feet.add(k.x, k.z, k); }

  /** As somebody arrives, whoever is right before them has just gone; others may come by. */
  makeWay(): void {
    for (const k of this.list.filter((k) => this.pass(k.x, k.z, 0.3 * k.size, k.walk.c === 'steps' ? STAIRS : 0))) {
      this.list.splice(this.list.indexOf(k), 1);
      const l = this.on[k.walk.id]; l.splice(l.indexOf(k), 1);
      if (k.cross) k.cross.on--;
    }
  }

  /** Take over from those of another hour: whoever is here too is where they had got to. */
  follow(was: Walkers): void {
    const old = new Map(was.list.map((k) => [k.id, k]));
    this.steps = was.steps;
    this.list.forEach((k, i) => {
      const o = old.get(k.id);
      if (!o) return;
      old.delete(k.id);
      const l = this.on[k.walk.id]; l.splice(l.indexOf(k), 1);
      this.on[o.walk.id].push(o);
      this.list[i] = o;
      o.half = (i & 1) as 0 | 1;
    });
    for (const o of old.values()) if (o.cross) o.cross.on--;
  }

  private ends(shut: Cut[]): [Float32Array, Float32Array] {
    const all = this.walks.walks, C = this.walks.corners, deep: [Float32Array, Float32Array] = [new Float32Array(all.length), new Float32Array(all.length)];
    for (const w of all) { const l = shut[w.id]; deep[1][w.id] = l.length ? l[0][0] : 1e4; deep[0][w.id] = l.length ? w.len - l[l.length - 1][1] : 1e4; }
    for (let k = 0; k < 14; k++) for (const w of all) if (!shut[w.id].length) for (const f of [1, 0]) {
      const at = f ? w.b : w.a;
      let on = 0;
      for (const o of C[at].walks) if (o !== w) on = Math.max(on, deep[o.a === at ? 1 : 0][o.id]);
      deep[f][w.id] = Math.min(1e4, w.len + on);
    }
    return deep;
  }

  private cuts(w: Walk, kept: (x: number, z: number, r?: number) => boolean): Cut {
    const l: Cut = [];
    for (let s = 0; ; s = Math.min(w.len, s + 1)) {
      along(w, s, this.p);
      // what is left between two of them is too short to walk in
      if (kept(this.p.x, this.p.z, w.half + 0.4) || w.walled.has(Math.round(s)) || (Math.round(s) % 4 === 2 && this.amid(w))) { const e = l[l.length - 1]; if (e && e[1] >= s - 16) e[1] = s; else l.push([s < 9 ? 0 : s, s]); }
      if (s >= w.len) break;
    }
    const e = l[l.length - 1];
    if (e && w.len - e[1] < 9) e[1] = w.len;
    return l;
  }
  /** Whether a pavement at `p` is the strip between the two halves of a broad street. Nobody comes there but to cross. */
  private amid(w: Walk): boolean {
    if (w.c !== 'pavement' || w.deck) return false;
    const { x, z, dx, dz } = this.p, tar: Road[] = [];
    let wide = 0;
    for (const e of [1, -1]) {
      let o = 0;
      while (o < ISLAND && this.ground.classAt(x - dz * e * o, z + dx * e * o) !== ASPHALT) o += 0.5;
      if ((wide += o) >= ISLAND) return false;
      const r = this.roads.beside(x - dz * e * (o + 1.5), z + dx * e * (o + 1.5), 14)?.road;
      if (!r || r.rank < 2) return false; // (a yard or a drive behind it)
      tar.push(r);
    }
    return tar[0] !== tar[1];
  }
  /** The side they keep to; a crowd has all the width there is. */
  private own(k: Walker): number {
    const w = k.walk;
    if (!w.crush) return k.keep * w.half;
    const i = Math.max(0, Math.min(w.room[0].length - 1, Math.round(k.s))), right = k.dir > 0 ? 1 : 0, a = -w.room[1 - right][i], b = w.room[right][i];
    return a + ((k.keep + 1) / 2) * (b - a);
  }
  /** As far to one side as there is room for, going the way it goes. */
  private within(k: Walker, lat: number): number {
    const R = k.walk.room, i = Math.max(0, Math.min(R[0].length - 1, Math.round(k.s))), right = k.dir > 0 ? 1 : 0;
    return Math.max(-R[1 - right][i], Math.min(R[right][i], lat));
  }

  /** People who are not going anywhere: at bus stops, by benches, talking outside shops. */
  private idle(ground: Ground, h: number, told: Set<string>, kept: (x: number, z: number, r?: number) => boolean): void {
    const B = this.walks.built, put = (x: number, z: number, yaw: number, seed: number, up = true): void => {
      if (kept(x, z, 0.4) || ground.classAt(x, z) === ASPHALT || [0, 1.57, 3.14, 4.71].some((a) => B.solid(x + Math.sin(a) * 0.3, z + Math.cos(a) * 0.3))) return;
      // nobody talks to a wall
      for (let i = 0; i < 4 && B.solid(x + Math.sin(yaw) * 0.9, z + Math.cos(yaw) * 0.9); i++) yaw += 1.57;
      this.standing.push({ x, z, yaw, seed, up, luck: Math.sqrt(hash(seed, 52)) });
    };
    this.roads.doc.things.forEach(([k, x, , z], i) => {
      // where the world itself says who waits and who sits, nobody is guessed
      if ((k !== 'stop' || told.has('wait')) && (k !== 'bench' || told.has('bench'))) return;
      const town = Math.min(1, this.walks.built.density(x, z) / 0.3), n = Math.round((k === 'stop' ? 5 : 0.8) * hash(i, 41) * h * (0.3 + town));
      const r = this.roads.beside(x, z, 14);
      for (let j = 0; j < n; j++) {
        if (k === 'stop' && r) {
          // a row under the shelter's roof, in front of its bench, and past its ends when it is full
          const row = (j - (n - 1) / 2) * 0.85 + (hash(i * 9 + j, 43) - 0.5) * 0.3, off = r.road.w / 2 + 0.8 + hash(i * 9 + j, 42) * 0.5, s = r.s + row + (Math.abs(row) > 1.45 ? Math.sign(row) * 0.7 : 0);
          along(r.road.line, s, this.p);
          put(this.p.x - this.p.dz * off * r.side, this.p.z + this.p.dx * off * r.side, Math.atan2(this.p.dz * r.side, -this.p.dx * r.side) + (hash(i * 9 + j, 44) - 0.5) * 1.6, 5000 + i * 9 + j);
        } else if (k === 'bench') put(x + (hash(i * 9 + j, 42) - 0.5) * 2.2, z + (hash(i * 9 + j, 43) - 0.5) * 2.2, hash(i * 9 + j, 44) * 6.28, 5000 + i * 9 + j);
      }
    });
    for (const w of this.walks.walks) {
      const at = along(w, w.len / 2, this.p), shops = this.walks.built.shops(at.x, at.z), n = Math.floor((w.len / 100) * w.busy * h * 0.06 * (0.5 + shops) + hash(w.id, 45));
      if (w.len < 9 || w.over.length || w.busy < 1) continue;
      for (let i = 0; i < n; i++) {
        const s = 2 + hash(w.id * 31 + i, 46) * (w.len - 4), side = hash(w.id * 31 + i, 47) < 0.5 ? 1 : -1, a = hash(w.id * 31 + i, 48) * 6.28, two = hash(w.id * 31 + i, 49) < 0.6;
        along(w, s, this.p);
        const x = this.p.x - this.p.dz * side * (w.half + 0.55), z = this.p.z + this.p.dx * side * (w.half + 0.55), q = 0.45;
        if (w.deck && !this.borne(x, z, 0.5)) continue;
        put(x, z, a, 9000 + w.id * 31 + i, w.deck);
        if (two) put(x + Math.sin(a) * 2 * q, z + Math.cos(a) * 2 * q, a + Math.PI + 0.2, 9500 + w.id * 31 + i, w.deck);
      }
    }
  }

  private may(c: Cross, width: number, time: number, k: Walker): boolean {
    const m = c.arm?.cross ?? c, g = m.node?.signal;
    // where everybody crosses at once nobody steps off before the last car is out of the way; but one that is stuck there doesn't hold them for ever
    if (g?.all && walkTime(g, 0, time)[0] < 16 && !this.traffic.emptied(g)) return false;
    // on red, some look whether anything comes at all, and go
    if (g && (m.arm || g.all)) return m.cars === 0 && (walkAt(g, m.arm?.phase ?? 0, width, time) === 1 || (!g.all && width < 13 && k.v < 0.1 && hash(k.id * 17 + k.turns, 94) < (this.roads.doc.traffic?.rules ? this.roads.doc.traffic.jaywalk * 0.4 : 0) && !this.traffic.near(m, 1 + width / 1.3)));
    m.want = 1;
    if (m.patience > 8 || m.cars) return false;
    if (!m.arm && this.traffic.near(m)) return false;
    if (!m.arm) for (const d of [0, 1] as const) for (const l of m.road.lanes[d]) for (const x of l.crosses) if (x.cross === m && this.traffic.threat(l, x.s, m.jay ? 1 + m.road.w / 2.6 : 0.8)) return false;
    return true;
  }

  private steps = 0;
  /** how hard it rains: some make haste then */
  hard = 0;
  /** strolling companies near any walk, by where they are now */
  private bands: Cells<Band> | null = null;
  /** whoever looks on, while they stand or walk among them: nobody comes right up to a stranger's face */
  visitor: Band | null = null;
  /** where whoever looks on stands, while they have not gone a step yet since they were set down at one of the place's own views: nobody walks up to it */
  fresh: { x: number; z: number } | null = null;
  private things: Round | null = null;
  /** which metres of each walk have something standing on them or beside them */
  private readonly near: (Uint8Array | undefined)[] = [];
  /** what else stands about: lamps, tables, stalls, people in company */
  set round(r: Round | null) { this.things = r; this.near.length = 0; }
  private by(w: Walk, s: number): boolean {
    let m = this.near[w.id];
    if (!m) {
      m = this.near[w.id] = new Uint8Array(Math.ceil(w.len) + 1);
      for (let i = 0; i < m.length; i++) { along(w, Math.min(i, w.len), this.q); if (!this.things!.room(this.q.x, this.q.z, w.half + 1)) m[i] = 1; }
    }
    return m[Math.max(0, Math.min(m.length - 1, Math.round(s)))] === 1;
  }
  private readonly q: At = { x: 0, z: 0, dx: 0, dz: 0 };

  /** Where somebody looks from, and which way (a flat arrow), how wide (the cosine of half of it), and how far off people are drawn at all; null: nobody
   *  is spared a step.
   *
   *  Times Square has 5,860 people on foot and Soho 5,700, of whom a thousand at most are drawn, and their steps were half of what the page did in a
   *  frame there (GitHub's Mac, 2026-12-24). So whoever is not looked at goes on in fewer, longer steps: those behind one's back or out of sight on the
   *  side every fourth time, those further off than people are drawn every sixth. Those in view and past EVERY metres take every second, and past FAINT every third.
   *  A long step is taken at once and shown over the whole of its time (`along`), so nobody halts and jumps. All else is as it was: the same ways, lights, kerbs and corners.
   *  Everybody within EVERY metres takes every step. Pictures taken with `&hold` or `&still` do without this; so does `?walkers=all`. */
  glance: { x: number; z: number; /** metres over the street */ up: number; fx: number; fz: number; cos: number; reach: number } | null = null;
  /** Whether these are the steps that were taken before the street is first seen (street.ts). */
  warming = false;
  /** ... and more than the last few seconds of them are still to come: whoever will be behind one's back or too far to be drawn stands somewhere along
   *  their way already, and sets out only then. */
  early = false;
  /** seconds in the step that is being taken */
  private dt = DT;
  /** how many tenths of a second somebody's next step may take */
  private spared(k: Walker): number {
    const g = this.glance;
    if (!g) return 1;
    const dx = k.x - g.x, dz = k.z - g.z, q = dx * dx + dz * dz + g.up * g.up;
    // before anybody looks nobody is shown between two steps, and all that counts is that they have come apart and stand where they would
    if (this.warming) return q < EVERY * EVERY ? 2 : q > g.reach * g.reach || dx * g.fx + dz * g.fz < g.cos * Math.sqrt(q) ? 6 : 3;
    if (q < EVERY * EVERY) return 1;
    return q > g.reach * g.reach ? 6 : dx * g.fx + dz * g.fz < g.cos * Math.sqrt(q) ? 4 : q < FAINT * FAINT ? 2 : 3;
  }

  /** How far somebody is between the last two places it stood at, when `a` of this tenth of a second has gone by. */
  static along(k: Walker, a: number): number { return k.long! > 1 ? (k.gone! + a) / k.long! : a; }

  /** A tenth of a second on, for one half of them: the other half goes a twentieth later, so that no one frame has all the work. */
  step(time: number, half: 0 | 1): void {
    if (!half && this.steps++ % 3 === 0) this.feet();
    if (!half) for (const c of this.roads.crosses) {
      c.want = 0;
      // cars that have waited long enough get their turn
      if (c.patience > 8 && (c.patience += DT) > (c.on ? 40 : 14)) c.patience = 0;
    }
    if (!half && this.things?.bands) { this.bands = new Cells(8); for (const b of this.things.bands(time)) this.bands.add(b.x, b.z, b); }
    for (let i = 0; i < this.list.length; i++) {
      const k = this.list[i];
      // (not by where they are in the list: once somebody before them had been taken out of it they moved in the one half and were shown between the steps of the other,
      // back and forth twenty times a second)
      if (k.half !== half) continue;
      if (k.long! > 1 && ++k.gone! < k.long!) continue;
      const long = this.spared(k);
      if (this.early && long === 6) { k.long = 1 + ((i >> 1) % 6); k.gone = 0; continue; }
      this.dt = DT * (k.long = long === k.long ? long : 1 + ((i >> 1) % long)); // (or all of them would take their long step in the same frame)
      k.gone = 0;
      k.ox = k.x; k.oz = k.z; k.oyaw = k.yaw; k.otail = k.tail;
      if (k.size > 1) k.tail += Math.max(-1.1 * this.dt, Math.min(1.1 * this.dt, Math.atan2(Math.sin(k.yaw - k.tail), Math.cos(k.yaw - k.tail))));
      this.one(k, time);
    }
  }

  private one(k: Walker, time: number): void {
    const w = k.walk, dt = this.dt;
    if (time < k.rest) { this.stay(k, time); return; }
    let want = (w.c === 'steps' ? k.pace * 0.55 : k.pace) * (this.hard > 0.2 ? (k.luck > 0.85 ? 1.45 : 1.08) : 1) * (w.crush ? 1 - 0.28 * Math.min(1, w.crush.n / 160) : 1);
    for (const o of w.over) {
      const near = k.dir > 0 ? o.s0 : o.s1, far = k.dir > 0 ? o.s1 : o.s0, d = (near - k.s) * k.dir, past = (k.s - far) * k.dir, m = o.cross.arm?.cross ?? o.cross;
      if (k.cross === m) {
        want = Math.max(want, 1.25);
        if (past > 0.2) {
          // where the next road begins at once there is nowhere to wait
          const q = w.over.find((v) => v !== o && Math.abs((k.dir > 0 ? v.s0 : v.s1) - far) < 2);
          m.on--;
          k.wade = !q;
          k.cross = q ? q.cross.arm?.cross ?? q.cross : null;
          if (k.cross) k.cross.on++;
        }
      } else if (past < 0 && d < k.stand && d > -0.6) {
        // nobody comes over the road and steps up onto the pavement right before whoever has just arrived
        if (this.fresh && !k.cross && !k.wade) {
          along(w, Math.max(0, Math.min(w.len, far)), this.p);
          if (this.pass(this.p.x, this.p.z) && !this.pass(k.x, k.z)) { if (this.stay(k, time)) return; k.dir = -k.dir as 1 | -1; k.lat = -k.lat; break; }
        }
        // the far half of a wide road is crossed in the same go
        if (k.cross || (k.wade &&= this.ground.classAt(k.x, k.z) === ASPHALT) || this.may(o.cross, o.s1 - o.s0, time, k)) { if (k.cross) k.cross.on--; k.cross = m; m.on++; } else want = 0;
      }
    }
    // where a photo looks, and where a house stands on the way, people stop a while and turn back
    for (const [a, b] of this.shut[w.id]) {
      const d = k.dir > 0 ? a - k.s : k.s - b;
      if (d < 1 && d > -0.6 && ((a + b) / 2 - k.s) * k.dir > 0 && !k.cross) { if (this.stay(k, time)) return; k.dir = -k.dir as 1 | -1; k.lat = -k.lat; break; }
    }
    if (this.fresh && !k.cross && k.v > 0) {
      const next = Math.max(1.2, 1.3 * k.v * this.dt);
      along(w, Math.max(0, Math.min(w.len, k.s + k.dir * next)), this.p);
      // those who come toward it each at a distance of their own, and where there are many without a halt, or they would stand there in a row; whoever goes by from side to side only keeps off
      const u = this.fresh.x - k.x, v = this.fresh.z - k.z, own = w.c === 'steps' ? STAIRS : (u * this.p.dx + v * this.p.dz) * k.dir > 0.6 * Math.hypot(u, v) ? hash(k.id, 57) * 45 : 0;
      // (whoever set out nearer than that distance of their own stops where all do, or would walk right up to one's face)
      const into = (more: number): boolean => this.pass(k.x + this.p.dx * k.dir * next, k.z + this.p.dz * k.dir * next, 0, more) && !this.pass(k.x, k.z, 0, more);
      if (into(own) || (own && into(0))) { if ((!w.crush || w.axis) && this.stay(k, time)) return; k.dir = -k.dir as 1 | -1; k.lat = -k.lat; }
    }
    // keep off whoever is coming, and off the heels of whoever is slower
    let lat = this.own(k);
    for (const o of this.on[w.id]) {
      if (o === k) continue;
      const d = (o.s - k.s) * k.dir;
      if (d < 0 || d > 2.6 || (d < 0.4 && k.id < o.id && o.dir === k.dir)) continue;
      const side = o.lat * o.dir * k.dir - k.lat, room = 0.3 + 0.18 * (k.size + o.size);
      if (Math.abs(side) > room || (o.dir === k.dir && o.v >= k.v)) continue;
      lat = k.lat + (side > 0 ? -1 : 1) * room;
      if (o.dir === k.dir && d < 1.1) want = Math.min(want, o.v);
    }
    // at a corner, let whoever is right ahead go first
    const ends = k.s < 3 ? w.a : k.s > w.len - 3 ? w.b : -1;
    if (ends >= 0) for (const q of this.walks.corners[ends].walks) if (q !== w && this.on[q.id].length) for (const o of this.on[q.id]) {
      const u = o.x - k.x, v = o.z - k.z, d = u * u + v * v;
      if (d > 2.2 || u * Math.sin(k.yaw) + v * Math.cos(k.yaw) < 0.25 * Math.sqrt(d) || (d < 0.5 && k.id < o.id)) continue;
      want = Math.min(want, o.v < 0.3 && k.id < o.id ? want : 0.35);
      if (o.v < 0.3) lat = k.lat + (k.id & 1 ? 0.6 : -0.6);
    }
    const lim = w.crush ? 6 : w.half + (w.half > 0.5 ? 0.2 : 0);
    lat = this.within(k, Math.max(-lim, Math.min(lim, lat)));
    if (this.things && k.v > 0 && !k.cross && this.by(w, k.s + k.dir * 1.6)) {
      // round a lamp, a table or a party in the way, on whichever side is nearer; they look up for that a few times a second
      if ((this.steps + k.id) % 4 === 0) {
        k.round = 0;
        along(w, k.s + k.dir * 1.6, this.p);
        const at = (l: number): [number, number] => [this.p.x - this.p.dz * l * k.dir, this.p.z + this.p.dx * l * k.dir], [x, z] = at(lat);
        if (!this.things.room(x, z, 0.3)) for (const d of [0.5, -0.5, 1, -1, 1.5, -1.5, 2.1, -2.1]) { const [u, v] = at(lat + d); if (Math.abs(lat + d) < lim + 0.7 && this.things.free(u, v, 0.32, 1)) { k.round = d; break; } }
      }
      // (on a bridge no further than the deck goes)
      lat = w.deck ? this.within(k, lat + k.round) : lat + k.round;
    } else k.round = 0;
    // round a company that stands or strolls across the way, or behind it until there is room
    if (this.bands && k.v > 0 && !k.cross) {
      const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
      this.bands.near(k.x + fx * 1.6, k.z + fz * 1.6, 1.6, (b) => {
        const u = b.x - k.x, v = b.z - k.z, on = u * fx + v * fz, side = u * fz - v * fx, room = b.r + 0.12 + 0.2 * k.size;
        if (on < -0.2 || on > 2.4 + b.r || Math.abs(side) > room) return;
        // `lat` counts to one hand of the way they go, `side` to the other
        const go = k.lat + (side > 0 ? 1 : -1) * (room - Math.abs(side) + 0.1), other = k.lat - (side > 0 ? 1 : -1) * (room + Math.abs(side) + 0.1), a = this.within(k, Math.max(-lim - 0.6, Math.min(lim + 0.6, go)));
        if (Math.abs(a - go) < 0.25) lat = a; else { const c = this.within(k, Math.max(-lim - 0.6, Math.min(lim + 0.6, other))); if (Math.abs(c - other) < 0.25) lat = c; }
        if (on > 0 && on < b.r + 0.9 && Math.abs(side) < b.r + 0.1) want = Math.min(want, 0.45);
      });
    }
    // and round the visitor from further off, on the side where there is more room, as far out as the way allows
    let quick = 0.7;
    const g = this.visitor, u = g ? g.x - k.x : 9, v = g ? g.z - k.z : 9;
    if (g && k.v > 0 && u * u + v * v < 49) {
      along(w, k.s, this.p);
      const fx = this.p.dx * k.dir, fz = this.p.dz * k.dir, on = u * fx + v * fz, side = u * fz - v * fx, room = g.r + 0.2 * (k.size - 1);
      if (on > -room && on < 6.5 && Math.abs(side) < room) {
        const to = [1, -1].map((h) => { const l = k.lat - side + h * room, a = this.within(k, l); return Math.abs(a - l) > 0.2 && this.things?.step?.(g.x - fz * h * room, g.z + fx * h * room) ? l : a; }), off = to.map((l) => Math.abs(l - k.lat + side));
        // whoever has begun to pass on one side stays on it
        lat = to[Math.abs(off[0] - off[1]) < 0.3 ? (side > 0 ? 0 : 1) : off[0] > off[1] ? 0 : 1];
        quick = 1.1;
      }
    }
    k.lat += Math.max(-quick * dt, Math.min(quick * dt, lat - k.lat));
    k.v += Math.max(-2.5 * dt, Math.min(1.6 * dt, want - k.v));
    if (k.v < 0.02) k.v = 0;
    if (!k.v) {
      // whoever waits to cross looks up the street or down it, or to whoever is beside them
      along(w, k.s, this.p);
      const to = Math.atan2(this.p.dx * k.dir, this.p.dz * k.dir) + (hash(k.id, 90) - 0.5) * (k.size > 1 ? 0.9 : hash(k.id, 91) < 0.35 ? 3 : 1.6), turn = Math.atan2(Math.sin(to - k.yaw), Math.cos(to - k.yaw));
      if (!want && Math.abs(turn) > 0.05) k.yaw += Math.max(-0.9 * dt, Math.min(0.9 * dt, turn));
      return;
    }
    // walk toward a point a stride ahead: corners round themselves off
    along(w, k.s + k.dir * 1.1, this.p);
    let tx = this.p.x, tz = this.p.z;
    const over = k.dir > 0 ? k.s + 1.1 - w.len : 1.1 - k.s;
    if (over > 0) { along(w, k.dir > 0 ? w.len : 0, this.p); tx = this.p.x + this.p.dx * k.dir * over * 0.2; tz = this.p.z + this.p.dz * k.dir * over * 0.2; }
    tx -= this.p.dz * k.lat * k.dir; tz += this.p.dx * k.lat * k.dir;
    const ex = tx - k.x, ez = tz - k.z, d = Math.hypot(ex, ez) || 1, go = k.v * dt;
    const yaw = Math.atan2(ex, ez), turn = Math.atan2(Math.sin(yaw - k.yaw), Math.cos(yaw - k.yaw));
    if (d > 0.15) k.yaw += Math.max(-4 * dt, Math.min(4 * dt, turn));
    // whoever goes back turns on the spot first
    if (Math.abs(turn) > 1.4 && d > 0.15) { k.v = Math.min(k.v, 0.25); return; }
    k.x += (ex / d) * Math.min(go, d);
    k.z += (ez / d) * Math.min(go, d);
    k.came += go;
    k.s += k.dir * go * (d > 2 ? 0.4 : 1);
    const early = !k.cross && w.len > 3 && this.walks.corners[k.dir > 0 ? w.b : w.a].tar ? 1.3 : 0;
    if (k.dir > 0 ? k.s >= w.len - early : k.s <= early) this.turn(k, time);
  }

  /** Stopping at the end of one's way: true while it lasts. */
  private stay(k: Walker, time: number): boolean {
    const dt = this.dt;
    if (!k.rest) k.rest = time + 2 + hash(k.id * 7 + k.turns++, 89) * 14;
    k.v = Math.max(0, k.v - 2.5 * dt);
    if (k.v) { const go = k.v * dt; k.x += Math.sin(k.yaw) * go; k.z += Math.cos(k.yaw) * go; k.came += go; k.s += k.dir * go; }
    if (time < k.rest) return true;
    k.rest = 0;
    return false;
  }

  private turn(k: Walker, time: number): void {
    const w = k.walk, c = this.walks.corners[k.dir > 0 ? w.b : w.a], from = k.dir > 0 ? w.b : w.a;
    along(w, k.dir > 0 ? w.len : 0, this.p);
    const hx = this.p.dx * k.dir, hz = this.p.dz * k.dir;
    let sum = 0;
    const out = c.walks.map((o) => {
      const fwd = o.a === from;
      along(o, fwd ? 0 : o.len, this.p);
      const cos = (this.p.dx * hx + this.p.dz * hz) * (fwd ? 1 : -1), v = o === w && c.walks.length > 1 ? 0 : (this.much[o.id] / this.full + 0.03) * (1.25 + cos) * (o.face && o.face !== (fwd ? 1 : -1) ? 0.1 : 1) + 1e-4; // at the edge of a road one walks towards the cars
      // hardly anybody goes where they cannot get through
      const end = this.deep[fwd ? 1 : 0][o.id], q = end < 9 ? 0 : end < 120 ? v * end * 0.002 : v;
      sum += q;
      return q;
    });
    let r = hash(k.id * 131 + k.turns++, 88) * sum, i = sum ? 0 : c.walks.indexOf(w);
    while (sum && i < out.length - 1 && (r -= out[i]) > 0) i++;
    const o = c.walks[i], dir: 1 | -1 = o === w ? (-k.dir as 1 | -1) : o.a === from ? 1 : -1;
    if (o === w && !k.cross && this.stay(k, time)) return;
    // where the next begins with a road to cross, one waits for it here
    const wait = o !== w && !k.cross && !(k.wade &&= this.ground.classAt(k.x, k.z) === ASPHALT) && o.over.find((v) => (dir > 0 ? v.s0 : o.len - v.s1) < 0.8);
    if (wait) {
      if (!this.may(wait.cross, wait.s1 - wait.s0, time, k)) { k.turns--; k.v = 0; k.x = k.ox; k.z = k.oz; k.s = Math.max(0.01, Math.min(w.len - 0.01, k.s - k.dir * 0.02)); return; }
      k.cross = wait.cross.arm?.cross ?? wait.cross;
      k.cross.on++;
    }
    const l = this.on[w.id];
    l.splice(l.indexOf(k), 1);
    this.on[o.id].push(k);
    k.walk = o; k.dir = dir; k.s = dir > 0 ? 0 : o.len;
    // a crossing drawn in pieces is still one crossing: nobody waits in the middle of a road
    if (!k.cross) return;
    const q = o.over.find((v) => (dir > 0 ? v.s0 : o.len - v.s1) < 1);
    k.cross.on--;
    k.cross = q ? q.cross.arm?.cross ?? q.cross : null;
    if (k.cross) k.cross.on++;
  }
}
