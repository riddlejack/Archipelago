// Moving cars, and whoever goes among them on two wheels, stepped forward a tenth of a second at a time from a seeded start. The
// whole near ring drives, wherever the camera is, so that what happens depends on the time alone.
import { Cells, along, hash, lampsAt, type At, type Built, type Cross, type Lane, type Path, type Roads, type Signal, type Turn, nearestOn, shores } from './roads';
import { BIG, PEDAL, PLAIN, SIZE, TWO } from './vehicles';
import { alike, type Pick } from './parking';
import { atOnce } from './breath';

export const DT = 0.1;
/** how many a lane of each kind of road carries at the busiest hour, for a hundred metres and about */
const FLOW: Record<string, number> = { motorway: 16, trunk: 15, primary: 11, secondary: 9, tertiary: 6.5, unclassified: 4, residential: 3.4, living_street: 1, service: 0.6, unknown: 0.4 };
/** A lane that leads to a ranch or two out in the country is empty nearly all day, whatever a town's street of that kind carries. */
const flow = (r: { c: string; open: boolean; private: boolean }): number => (FLOW[r.c] ?? 1) * (r.open && (FLOW[r.c] ?? 1) < 3.9 ? 0.05 : 1) * (!r.private ? 1 : r.open ? 0.02 : 0.15);
/** Where a town has more cars than can be drawn, the streets round the place itself have all of theirs, and those farther off go short. */
export function crowd(wish: number[], far: number[], room: number): number[] {
  let a = 0, b = 1e6;
  const with_ = (k: number): number[] => wish.map((v, i) => v * Math.min(1, k / (1 + (far[i] / 120) ** 3)));
  for (let i = 0; i < 50; i++) { const k = (a + b) / 2; if (with_(k).reduce((s, v) => s + v, 0) > room) b = k; else a = k; }
  return with_(a);
}
export const byHour = (table: number[], hour: number): number => { const h = ((hour % 24) + 24) % 24, i = Math.floor(h); return table[i] + (table[(i + 1) % 24] - table[i]) * (h - i); };

/** What holds somebody back, for whoever asks why they stand. */
export type Why = '' | 'queue' | 'lights' | 'junction' | 'people' | 'oncoming' | 'no way' | 'quiet';
/** A spot that no moving vehicle comes nearer than `r` metres. */
export interface Quiet { x: number; z: number; r: number }
/** What whoever arrives looks out over, and which way: nobody drives across it in the first seconds, as a van right before the lens hides the place. Past it, along the way they look, all goes on;
 *  but a small street that they stand in themselves is empty as far as the eye takes it in, or a car comes at them out of the middle of the picture. */
export interface Opening extends Quiet { dx: number; dz: number }
interface Eye { x: number; z: number; dx: number; dz: number }
/** That many seconds. */
const ARRIVE = 4;
/** On a great avenue a car eight meters off fills a quarter of the picture: its lanes right beside whoever arrives, as far ahead as `NEAR`, stay empty for so many seconds. */
const WARY = 160, NEAR = 16;
/** and how many metres of a small street before them nobody drives in then */
const LOOK = 32;
/** The street has gone on for a quarter of a minute before anybody looks (street.ts): only so many seconds before that is it cleared, or it is seen drained. */
const CLEAR = 3;
/** (who rides on two wheels fills no picture until the last two seconds: with four of them kept free there was nobody on the streets of Hanoi) */
const SOON = CLEAR + 1.8;
/** those one cannot see over */
const TALL = new Set(['van', 'pickup', 'pickup_big', 'box_truck', 'truck', 'bus', 'minibus', 'keivan']);

export interface Car {
  id: number; kind: string; colour: number; len: number; wid: number; seed: number; keen: number;
  /** on two wheels: does not take up a lane */ two: boolean;
  lane: Lane; turn: Turn | null; /** the pieces it came by, latest first */ prev: Path[];
  /** the turns ahead; the first `sure` of them are its own to take */
  plan: Turn[]; sure: number;
  /** junctions it is in or has the right to enter, and how far it will have come when its tail is clear of each */
  held: { turn: Turn; till: number }[];
  s: number; v: number; brake: 0 | 1; came: number;
  /** how far to the right of the lane's line, how fast that grows along the way, and where it would rather be */
  lat: number; skew: number; bias: number;
  /** the lane it is leaving, while part of it is still there */ tail: Lane | null;
  /** seconds at the line, and whether it is something other than cross traffic that keeps it there */
  wait: number; stuck: boolean; /** seconds given to someone in the road */ patience: number; why: Why; /** whom it waits for, as far as it is anybody */ foe: number;
  /** now and a step ago: middle of the car, the way it points */
  x: number; z: number; yaw: number; ox: number; oz: number; oyaw: number;
  /** how high the road lies there: which of two that cross one over the other it is on */ y: number;
  /** on two wheels, now and a step ago: how far it leans to its right, radians, and how far a foot is down, 0 to 1 */
  lean: number; olean: number; down: number; odown: number;
}

const COMFORT = 2.2;
/** seconds a car stops at a stop sign for */
const HALT = 0.9;

/** Is it on a bridge, or just coming to one? */
export const aloft = (c: Car): boolean => (c.turn ? c.turn.from.road.deck || c.turn.to.road.deck : c.lane.road.deck);

interface Foot { x: number; z: number; v: number; walk?: { deck: boolean } }
/** Part of something on rails that nobody gets past by waiting: where, the way it goes, how fast, and how far to each side it reaches. */
export interface Heavy { x: number; z: number; dx: number; dz: number; v: number; r: number }

/** about as long as a cab */
const ALIKE = new Set(['sedan', 'hatch', 'suv', 'suv_small', 'wagon', 'minivan']);

export class Traffic {
  readonly cars: Car[] = [];
  /** those on two wheels */
  readonly riders: Car[] = [];
  /** cars on each lane, first in front; those on two wheels, in no order; and cars with a side still in it that have moved over */
  readonly on: Car[][];
  readonly by: Car[][];
  private readonly ghosts: Car[][];
  private readonly pending: number[];
  private readonly holds: { car: Car; turn: Turn }[][];
  private readonly entries: Lane[];
  private readonly look;
  /** people near a road, for drivers to look out for */
  feet = new Cells<Foot>(12);
  /** trams (trams.ts) */
  heavy: Cells<Heavy> | null = null;
  private outside: { car: Car; till: number }[] = [];
  private rolls = 0;
  private readonly f: At = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly r: At = { x: 0, z: 0, dx: 0, dz: 0 };

  /** `most`: how many cars, but for great bridges, and at most as many again on two wheels. `riding` leaves those out where there is no shape for them:
   *  nobody should wait behind what cannot be seen. */
  constructor(readonly roads: Roads, built: Built, hour: number, pick: Pick, { most = 200, weekend = false, riding = true, quiet = null as Quiet | null, opening = null as Opening | null } = {}) {
    const look = (this.look = { ...PLAIN, ...roads.doc.traffic });
    this.on = roads.lanes.map(() => []);
    this.by = roads.lanes.map(() => []);
    this.ghosts = roads.lanes.map(() => []);
    this.pending = roads.lanes.map(() => 0);
    this.holds = roads.nodes.map(() => []);
    this.entries = roads.lanes.filter((l) => (l.driven || l.ridden || l.bus) && !l.pocket && roads.nodes[l.dir ? l.road.b : l.road.a].gate);
    this.opening = opening;
    this.anchor = opening ? { x: opening.x + opening.dx * 30, z: opening.z + opening.dz * 30 } : null;
    const small = look.bodies_open.motorcycle + look.bodies_open.scooter || 0;
    this.thronged = small > 0.3 || (look.busy ?? 1) >= 1.5;
    this.hush(quiet);
    const lanes = roads.lanes.filter((l) => (l.driven || l.ridden) && l.use !== 'bus' && !l.pocket && l.len > 9), town = (l: Lane): number => { const p = along(l, l.len / 2, this.f); return Math.min(1, (l.road.deck ? shores(built, p.x, p.z) : built.density(p.x, p.z)) / 0.3); };
    // out in the country it is the land's cars that count, not the street's trade: few where they are old, or where most ride something smaller
    if (opening) {
      const about = lanes.filter((l) => { if (l.road.rank < 2 || l.road.deck || town(l) < 0.5) return false; const s = nearestOn(l, opening.x, opening.z); along(l, s.s, this.f); return s.d < 16 && Math.abs(this.f.dx * opening.dx + this.f.dz * opening.dz) > 0.8; }).map((l) => l.road);
      const names = new Set(about.map((q) => q.name).filter((n) => n)), more = this.thronged ? 5 : 3;
      for (const q of roads.roads) if (about.includes(q) || (q.name && names.has(q.name))) this.liked.set(q, 1 + (more - 1) * Math.min(1, 9 / Math.max(flow(q), 1)));
    }
    const far = Math.max(0.35, Math.min(1, (20 - (look.age ?? 12)) / 8, 1.1 - 1.5 * small));
    // (and a lesser street of shops fuller than its kind; where most ride something small, any street there)
    // the avenue that somebody chose to look along, in the thick of a town, is as full as such a one is on any photo of it
    const thick = (l: Lane): number => { const main = l.road.rank >= 4; if (!opening || l.road.rank < (small > 0.3 ? 1 : 3) || l.road.deck || l.road.line.len < (main ? 60 : 30) || town(l) < 0.5) return 1; const p = along(l, l.len / 2, this.f); return 1 + (main ? 4 : 2.4) * Math.max(0, 1 - Math.hypot(p.x - opening.x - opening.dx * 40, p.z - opening.z - opening.dz * 40) / 170); };
    const lent = (r: Lane['road']): number => r.known / Math.max(1, r.lanes[0].concat(r.lanes[1]).filter((l) => l.use === 'cars' && l.driven && !l.pocket).length);
    const wish = lanes.map((l) => (l.use === 'cars' && l.driven ? (l.len / 100) * Math.max(lent(l.road), flow(l.road) / 2.7) * (l.road.open ? far : 1) * (0.25 + 0.75 * town(l)) * thick(l) : 0)), h = byHour(look.by_hour[weekend ? 1 : 0], hour) * (look.busy ?? 1), total = wish.reduce((a, b) => a + b, 0) * h;
    // the emptiest road in the hills has somebody on it now and then
    const open = lanes.reduce((s, l) => s + (l.road.rank > 1 && l.use === 'cars' ? l.len : 0), 0), all = Math.max(total, look.carless ? 0 : Math.min(3, open / 700));
    const share = (b: Record<string, number>): number => { let q = 0, s = 0; for (const k in b) { s += b[k]; if (TWO.has(k)) q += b[k]; } return q / (s || 1); }, two = riding ? share(look.bodies) : 0;
    // (and a street of which more is known than its class has what is known)
    // a great bridge is on the way of a whole city, not of the streets by it: it has as many as it carries, besides those there
    const great = lanes.map((l) => l.road.known > 0 || (l.road.deck && l.road.line.len > 300 && l.road.rank >= 4)), over = wish.reduce((s, v, i) => s + (great[i] ? v : 0), 0) * h * (1 - two);
    const room = Math.max(0, Math.min(most, all * (1 - two) - over)), theirs = wish.map((v, i) => (great[i] ? 0 : v)), k = h * (1 - two);
    this.fill(lanes, total * (1 - two) - over > room ? crowd(theirs, lanes.map((l) => { const p = along(l, l.len / 2, this.f); return Math.hypot(p.x, p.z); }), room / Math.max(k, 1e-6)) : theirs, Math.round(room), pick, false);
    this.fill(lanes, wish.map((v, i) => (great[i] ? v : 0)), Math.round(Math.min(most * 0.9, over)), pick, false, 250000);
    this.hail();
    if (two) { const w = lanes.map((l) => (l.ridden && l.road.known ? (l.len / 100) * lent(l.road) : 0)); this.fill(lanes, w, Math.round(Math.min(most / 3, w.reduce((a, b) => a + b, 0) * Math.min(1, h * 1.5) * two)), pick, true, 750000); }
    // before the eyes of whoever comes first there are as many as such a street has: a town's worth spread over all its lanes left Hanoi's with none
    if (opening && this.thronged) {
      const near = lanes.map((l) => { if (l.road.rank < 2 || l.road.deck || town(l) < 0.5) return 0; const p = along(l, l.len / 2, this.f), x = p.x - opening.x, z = p.z - opening.z, d = Math.hypot(x, z); return d < 150 ? (l.len / 100) * (this.liked.has(l.road) ? 4 : 1) : 0; }), long = near.reduce((a, b) => a + b, 0), full = Math.min(1, h);
      // (four times as thick on the street looked along as on those beside it, which nobody sees)
      // (among the first of them what a country is known by: jeepneys, danfos, matatus, rickshaws. Luck alone left many a view without one)
      const local = ['minibus', 'rickshaw'].filter((k) => { let all = 0; for (const q in look.bodies) if (!TWO.has(q)) all += look.bodies[q]; return (look.bodies[k as keyof typeof look.bodies] ?? 0) > 0.05 * all; });
      this.fill(lanes, near.map((v, i) => (lanes[i].use === 'cars' && lanes[i].driven ? v : 0)), Math.round(Math.min(18, long * 6 * (1 - two) * full)), pick, false, 1000000, local);
      if (two) this.fill(lanes, near.map((v, i) => (lanes[i].ridden ? v : 0)), Math.round(Math.min(48, long * 34 * two * full)), pick, true, 1250000);
    }
    // and once the spot itself is clear, a breath before anybody looks, whoever has left that street by then is made up for: what one arrives to is the street as it is, not its tail
    if (opening) this.refill = () => {
      this.behind(opening);
      const o = opening, near = lanes.map((l) => { if (!this.liked.has(l.road) || l.road.deck || nearestOn(l, o.x - o.dx * (o.r + 2), o.z - o.dz * (o.r + 2)).d < 2.6) return 0; let m = 0; for (let s = 2; s < l.len; s += 4) { along(l, s, this.f); const x = this.f.x - o.x, z = this.f.z - o.z, ahead = x * o.dx + z * o.dz; if (ahead > 8 && ahead < 90 && Math.abs(x * o.dz - z * o.dx) < 0.5 * (ahead + 12)) m += 4; } return m / 100; });
      const full = Math.min(1, h), there = (list: Car[]): number => list.reduce((n, c) => { const x = c.x - o.x, z = c.z - o.z, ahead = x * o.dx + z * o.dz; return n + (ahead > 8 && ahead < 90 && Math.abs(x * o.dz - z * o.dx) < 0.5 * (ahead + 12) ? 1 : 0); }, 0);
      const sum = (f: (l: Lane) => boolean): [number[], number] => { const w = near.map((v, i) => (f(lanes[i]) ? v : 0)); return [w, w.reduce((a, b) => a + b, 0)]; };
      const [cw, cl] = sum((l) => l.use === 'cars' && l.driven), [rw, rl] = sum((l) => l.ridden);
      this.fill(lanes, cw, Math.min(10, Math.round(cl * (this.thronged ? 7 : 3.4) * (1 - two) * full) - there(this.cars)), pick, false, 1500000);
      if (two && this.thronged) this.fill(lanes, rw, Math.min(30, Math.round(rl * 34 * two * full) - there(this.riders)), pick, true, 1750000);
    };
    // on two wheels they keep to small streets and to their own strips more than cars do
    if (two) this.fill(lanes, lanes.map((l) => (l.ridden ? (l.len / 100) * (0.25 + 0.75 * town(l)) * (l.use === 'cycle' ? 6 : (1.5 + flow(l.road) * (l.road.cycles[l.dir] ? 0.05 : 0.35)) * thick(l) * (this.thronged && opening ? 1 + 4 * Math.exp(-((Math.hypot(l.x[l.n >> 1] - opening.x, l.z[l.n >> 1] - opening.z) / 190) ** 2)) : 1)) : 0)), Math.round(Math.min(most * (this.thronged ? 2.4 : 1), all * two, (most * two) / Math.max(0.05, 1 - two))), pick, true);
  }

  /** Who would come from behind and pass at an arm's length in the first ten seconds goes off by another street, and is met again farther on. */
  private behind(o: Opening): void {
    const ex = o.x - o.dx * (o.r + 2), ez = o.z - o.dz * (o.r + 2);
    for (const c of [...this.riders, ...this.cars]) {
      if (c.s < -1e5 || c.turn || c.tail) continue;
      const x = c.x - ex, z = c.z - ez, on = x * o.dx + z * o.dz, off = Math.abs(x * o.dz - z * o.dx);
      // (nor does a van drive by at the curb: for a moment it would be a third of the picture)
      const wall = TALL.has(c.kind) && on > -75 && on < 90 && off < 6 + 0.06 * Math.abs(on) && nearestOn(c.lane, ex, ez).d < 5.5;
      // (nor does anybody drive up to the eye of who stands in a lane without a pavement, and wait there with the picture full of its bonnet)
      const mine = on > -30 && on < 70 && off < 8 && nearestOn(c.lane, ex, ez).d < 2.6;
      // (nor does one stand at an arm's length waiting for a light, or roll by in those first seconds: it cannot stop short of a street that was shut before its nose)
      const held = this.brushes(o, c.x, c.z, Math.sin(c.yaw) * c.v, Math.cos(c.yaw) * c.v, c.len, c.two ? 7.5 : 7, CLEAR - 0.5, c.two ? SOON : CLEAR + ARRIVE);
      if (wall || mine || held) { this.away(c); continue; }
      if (!this.thronged && !c.two) continue;
      if (on > 9 || on < -75 || Math.sin(c.yaw) * o.dx + Math.cos(c.yaw) * o.dz < 0.6 || off > 5 + 0.06 * Math.abs(on)) continue;
      const l = c.lane, eye = nearestOn(l, ex, ez);
      if (on > -30 && eye.d > 5.5) continue;
      this.away(c);
    }
  }
  /** Whether something going that way comes within `near` metres of whoever looks, from the moment they do until the spot is let go: seen from the last breath before. */
  private brushes(o: Opening, x: number, z: number, vx: number, vz: number, len: number, near: number, from: number, till: number): boolean {
    const ex = o.x - o.dx * (o.r + 2), ez = o.z - o.dz * (o.r + 2);
    for (let t = from; t <= till; t += 0.5) { const u = x + vx * t - ex, v = z + vz * t - ez, on = u * o.dx + v * o.dz; if (on > -2 - len / 2 && Math.hypot(Math.max(0, Math.abs(on) - len / 2), u * o.dz - v * o.dx) < near) return true; }
    return false;
  }
  /** And whoever turned a corner into the picture since, or changed lanes, or went faster than was thought, is gone when the first look falls on the street. */
  private sweep(o: Opening): void {
    for (const c of [...this.riders, ...this.cars]) if (c.s > -1e5 && this.brushes(o, c.x, c.z, Math.sin(c.yaw) * c.v, Math.cos(c.yaw) * c.v, c.len, c.two ? 6 : 6.5, 0, 1.5)) this.away(c);
  }
  private away(c: Car): void {
    if (c.turn) { this.pending[c.turn.to.id] -= this.size(c); c.lane = c.turn.to; c.turn = null; } else { this.out(c); this.whole(c); }
    while (c.held.length) this.clear(c);
    c.s = -1e6; c.plan = []; c.prev = [];
    this.outside.push({ car: c, till: 12 + 40 * this.roll() });
  }

  private fill(lanes: Lane[], wish: number[], n: number, pick: Pick, two: boolean, salt = two ? 500000 : 0, local: string[] = []): void {
    const sum: number[] = [], list = two ? this.riders : this.cars;
    wish.reduce((a, b, i) => (sum[i] = a + b), 0);
    if (n < 1 || !sum.length || !sum[sum.length - 1]) return;
    for (let i = 0, tries = 0, seed = 1000 + salt; i < n && tries < n * 8; tries++) {
      const at = hash(tries + salt, 77) * sum[sum.length - 1], l = lanes[sum.findIndex((v) => v >= at)], s = 4 + hash(tries + salt, 78) * Math.max(0.1, l.len - 9);
      let k = pick(seed++, (q) => TWO.has(q) === two && this.may(q, l) && !(salt === 1500000 && TALL.has(q)), !l.road.town);
      // (a queue of three gray saloons is seen nowhere: of the cars about it none has both its shape and its paint, and few have the paint)
      if (!two) {
        along(l, s, this.f);
        const about = this.cars.filter((c) => Math.hypot(c.x - this.f.x, c.z - this.f.z) < 32), same = (): boolean => about.some((c) => alike(c.colour, k.colour) && (c.kind === k.kind || Math.hypot(c.x - this.f.x, c.z - this.f.z) < 14));
        for (let j = 0; j < 5 && !k.kind.includes('taxi') && same(); j++) k = pick(seed++, (q) => TWO.has(q) === two && this.may(q, l), !l.road.town);
      }
      if (local.length && i < 2 * local.length) k = pick(seed++, (q) => q === local[i % local.length] && this.may(q, l), !l.road.town);
      const [len, wid] = SIZE[k.kind] ?? SIZE.sedan;
      if (TWO.has(k.kind) !== two || !this.may(k.kind, l)) continue;
      const z = this.shut.get(l);
      if (z && s > z[0] - (l.road.rank > 3 ? 4 : this.thronged ? 14 : 60) && s < z[1] + len) continue;
      if (salt >= 1500000 && this.opening) { along(l, s, this.f); const v = 5; if (this.brushes(this.opening, this.f.x, this.f.z, this.f.dx * v, this.f.dz * v, len, two ? 7.5 : 7, CLEAR - 0.5, two ? SOON : CLEAR + ARRIVE)) continue; }
      if (this.opening && (along(l, s, this.f), Math.min(Math.hypot(this.f.x - this.opening.x, this.f.z - this.opening.z), this.wary ? Math.hypot(this.f.x - this.wary.x, this.f.z - this.wary.z) - 1 : 99) < 7 + len / 2)) continue; // (none stands right before the eye, or beside it)
      // (on two wheels they go two and three abreast, and past the cars: kept in one file, a street of Hanoi had room for four)
      const bias = (hash(i + salt, 81) - 0.5) * (1.15 - this.look.lane_discipline), lat = two ? this.rest({ kind: k.kind, two, bias, wid } as Car, l) : 0;
      const side = two && !!this.anchor && (along(l, s, this.f), Math.hypot(this.f.x - this.anchor.x, this.f.z - this.anchor.z) < 110);
      if ([...this.on[l.id], ...(two ? this.by[l.id] : [])].some((c) => Math.abs(c.s - s) < (c.len + len) / 2 + (two ? 1.5 : 5) && (!side || Math.abs(c.lat - lat) < (c.wid + wid) / 2 + (c.two ? 0.25 : 0.35))) || (l.shared === 2 && this.meets(l))) continue;
      const c: Car = { id: i + salt, kind: k.kind, colour: k.colour, len, wid, seed: seed - 1, keen: 0.88 + hash(i + salt, 79) * 0.24, two, lane: l, turn: null, prev: [], plan: [], sure: 0, held: [], s, v: 0, brake: 0, came: 0, lat: 0, skew: 0,
        bias, tail: null, wait: 0, stuck: false, patience: 0, why: '', foe: -1, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oyaw: 0, y: 0, lean: 0, olean: 0, down: 0, odown: 0 };
      c.v = this.pace(c, l, s) * 0.6;
      c.lat = this.rest(c, l);
      if (two) this.by[l.id].push(c); else { this.on[l.id].push(c); this.on[l.id].sort((a, b) => b.s - a.s); }
      list.push(c);
      this.all.set(c.id, c);
      this.place(c);
      c.ox = c.x; c.oz = c.z; c.oyaw = c.yaw;
      i++;
    }
  }

  /** Cabs cruise where the people are, so they are spread more evenly than chance would have it: where one car in five is a cab, there is one
   *  among any five that stand together. Whole cars change places, and there are as many of each as before. */
  private hail(): void {
    const cab = (c: Car): boolean => c.kind === 'taxi', cabs = this.cars.filter(cab).length, many = Math.ceil(this.cars.length / Math.max(cabs, 1));
    if (cabs < 3 || many > 10) return;
    const near = [...this.cars].sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z);
    for (let i = 0; i + many <= near.length; i += many) {
      const here = near.slice(i, i + many), to = here.find((c) => ALIKE.has(c.kind) && this.may('taxi', c.lane));
      if (here.some(cab) || !to) continue;
      let from = near.length - 1; // the farthest there is, for out there nobody misses it
      while (from >= i + many && !(cab(near[from]) && this.may(to.kind, near[from].lane))) from--;
      if (from < i + many) return;
      const o = near[from], own = { kind: to.kind, colour: to.colour, len: to.len, wid: to.wid, seed: to.seed };
      Object.assign(to, { kind: o.kind, colour: o.colour, len: o.len, wid: o.wid, seed: o.seed });
      Object.assign(o, own);
    }
  }

  /** Keep clear of a spot, or of none: whoever is there already goes on, others go another way or wait short of it. */
  hush(q: Quiet | null): void {
    this.shut.clear();
    this.quiet = q;
    const beside = (e: Eye): void => this.close({ x: e.x + (e.dx * NEAR) / 2, z: e.z + (e.dz * NEAR) / 2, r: Math.hypot(NEAR / 2, 9) }, (_p, great, path) => great && nearestOn(path, e.x, e.z).d < 9);
    // (and nobody waits for that spot right beside whoever arrives: a cyclist at an arm's length was all of the picture)
    const close = (e: Eye): void => this.close({ x: e.x, z: e.z, r: 7 }, (_p, great, path) => !great && nearestOn(path, e.x, e.z).d < 5.5);
    if (this.wary) beside(this.wary);
    for (const c of [...this.cars, ...this.riders]) c.plan.length = c.sure; // think again
    if (this.opening && this.cleared) {
      const o = this.opening, ex = o.x - o.dx * (o.r + 2), ez = o.z - o.dz * (o.r + 2);
      this.close(o, (p, great) => !great && Math.abs(p.dx * o.dx + p.dz * o.dz) < 0.7);
      // (a great avenue goes on as ever, but for the lanes that somebody stands in or right beside)
      beside((this.wary = { x: ex, z: ez, dx: o.dx, dz: o.dz }));
      close(this.wary);
      this.empty(o);
    }
    if (q) this.close(q);
  }
  private quiet: Quiet | null = null;
  private opening: Opening | null;
  /** when somebody first looked, by the clock that `step` goes by: a street may be there only a while after the page began, and its first seconds are kept clear all the same */
  since = 0;
  /** whether these are they */
  get arriving(): boolean { return !!this.opening; }
  /** a land where most ride something small, or the streets are full all day */
  private readonly thronged: boolean;
  /** The street that a view was chosen for, from end to end: more turn into it than into others of its kind. (Left to chance, the main street of a town
   *  had a car a minute, for the hundred streets round it had the rest.) */
  private readonly liked = new Map<Lane['road'], number>();
  private wary: Eye | null = null;
  private cleared = false;
  private swept = false;
  /** where somebody has just taken their first look, until the trams have made way for them too (street.ts) */
  landed: { x: number; z: number } | null = null;
  private refill: (() => void) | null = null;
  /** Shut the lanes of the small street somebody looks along, from right before them to where a car is small. */
  private empty(o: Opening): void {
    const ex = o.x - o.dx * (o.r + 2), ez = o.z - o.dz * (o.r + 2);
    const look = this.thronged ? 15 : LOOK; // (in Hanoi or Lagos an empty street is the odd thing: there only the first steps are kept free)
    for (const l of this.roads.lanes) {
      if (l.road.rank > 3 || l.road.deck) continue;
      let a = Infinity, b = -Infinity;
      for (let s = 0; ; s = Math.min(l.len, s + 1)) {
        along(l, s, this.f);
        const x = this.f.x - ex, z = this.f.z - ez, far = x * o.dx + z * o.dz, off = Math.abs(x * o.dz - z * o.dx);
        if (far > 0 && far < look && off < 3.5 + 0.1 * far && Math.abs(this.f.dx * o.dx + this.f.dz * o.dz) > 0.8) { a = Math.min(a, s); b = s; }
        if (s >= l.len) break;
      }
      const had = this.shut.get(l);
      if (b >= a) this.shut.set(l, had ? [Math.min(a, had[0]), Math.max(b, had[1])] : [a, b]);
    }
  }
  /** Shut every lane and every way through a crossing that comes by a spot; of the lanes only those that run as `which` says. */
  private close(q: Quiet, which?: (there: At, great: boolean, path: Path) => boolean): void {
    const near = (p: Path, wide: number): void => {
      let a = Infinity, b = -Infinity;
      for (let s = 0; ; s = Math.min(p.len, s + 1)) {
        along(p, s, this.f);
        if (Math.hypot(this.f.x - q.x, this.f.z - q.z) < q.r + wide) { a = Math.min(a, s); b = s; }
        if (s >= p.len) break;
      }
      if (b < a) return;
      const had = this.shut.get(p); // (more than one may ask for the same lane: whoever stands there, and the view they came for)
      this.shut.set(p, had ? [Math.min(a, had[0]), Math.max(b, had[1])] : [a, b]);
    };
    for (const l of this.roads.lanes) {
      const on = nearestOn(l, q.x, q.z);
      if (on.d >= q.r + 6 || (which && (along(l, on.s, this.f), !which(this.f, l.road.rank > 3, l)))) continue;
      near(l, q.r < 3 ? -0.2 : Math.max(...l.room)); // who only stands in the street is passed on either side
    }
    for (const l of this.roads.lanes) for (const t of l.turns) {
      if (Math.hypot(t.node.x - q.x, t.node.z - q.z) >= q.r + 60 || (which && (along(t, nearestOn(t, q.x, q.z).s, this.f), !which(this.f, t.to.road.rank > 3, t)))) continue;
      near(t, q.r < 3 ? -0.2 : 1.2);
    }
  }
  private readonly shut = new Map<Path, [number, number]>();
  /** Is a turn no way to take: it goes by the spot that is kept clear, or into a lane that does before there is room to stand? */
  private barred(c: Car, t: Turn): boolean {
    if (!this.shut.size) return false;
    const z = this.shut.get(t.to);
    return this.shut.has(t) || (!!z && z[0] < c.len + 3);
  }

  private roll(): number { return hash(this.rolls++, 4242); }

  /** Does this kind belong on that lane? */
  private may(kind: string, l: Lane): boolean {
    if (l.use === 'cycle') return PEDAL.has(kind);
    if (TWO.has(kind)) return l.use === 'cars' && (kind === 'motorcycle' || l.road.rank < 6);
    if (l.road.barred.includes(kind)) return false;
    return kind === 'bus' ? l.bus : l.use === 'cars' && (!BIG.has(kind) || l.big);
  }

  /** How fast it would go there with nobody about. */
  private pace(c: Car, l: Lane, s: number): number {
    // (down a street of shops full of scooters nobody goes faster than they can look: at the speed its sign allows the same number are spread thin)
    const v = l.v[Math.max(0, Math.min(l.n - 1, Math.round(s / l.step)))] * (this.thronged && this.liked.has(l.road) && l.road.rank < 5 ? 0.6 : 1);
    if (!PEDAL.has(c.kind)) return v * c.keen * (BIG.has(c.kind) ? 0.9 : 1);
    const r = l.road, at = l.r0 + (l.r1 - l.r0) * (s / l.len), up = ((this.roads.level(r, Math.max(0, Math.min(r.line.len, at + (l.dir ? -5 : 5)))) - this.roads.level(r, Math.max(0, Math.min(r.line.len, at - (l.dir ? -5 : 5))))) / 10);
    return Math.min(v, c.keen * (c.kind === 'ebike' ? Math.max(4.2, 6.4 - 10 * up) : Math.max(1.7, Math.min(8, (c.kind === 'bicycle' ? 4.9 : 4.3) - (up > 0 ? 28 : 16) * up))));
  }

  /** Where in its lane it goes when nothing is in the way: cars in the middle, near enough; bicycles by the kerb; where both ways share a strip, the middle of that. */
  private rest(c: Car, l: Lane): number {
    const k = this.roads.left ? 0 : 1, side = k ? 1 : -1;
    if (l.use === 'cycle') return c.bias * 0.5;
    if (PEDAL.has(c.kind)) return side * Math.max(0, l.room[k] - (l.road.bays[(l.dir ^ k) as 0 | 1] ? 0.8 : 0.55) + c.bias * 0.3);
    if (c.two) return c.bias * l.room[k] * 2.2;
    const a = -l.room[0] + c.wid / 2 + 0.12, b = l.room[1] - c.wid / 2 - 0.12;
    return a > b ? (a + b) / 2 : Math.max(a, Math.min(b, c.bias));
  }

  /** where whoever looks is; there the streets are to be full, wherever cars have to come from */
  anchor: { x: number; z: number } | null = null;
  /** How gladly one goes on by a turn: back toward the middle of things from afar. A town has some thousand times more on its roads than can be drawn,
   *  and spread evenly over all of them they left an empty street before one's eyes a minute after it was opened. */
  private home(t: Turn): number {
    if (!this.anchor) return 1;
    const { x, z } = this.anchor, l = t.to, e = l.n - 1, a = Math.hypot(t.node.x - x, t.node.z - z), b = Math.hypot(l.x[e] - x, l.z[e] - z);
    if (Math.max(a, b) < 110) return 1;
    return Math.exp(Math.max(-1.6, Math.min(1.6, (a - Math.max(b, 60)) / (this.thronged ? 40 : 110))));
  }

  /** Which way next: mostly on, mostly along the bigger road, never into a lane there is no way out of. `own`: from this very lane, there being no time to change. */
  private choose(c: Car, l: Lane, own: boolean): Turn | null {
    if (l.node.gate) return null;
    const z = this.shut.get(l), dead = !!z && !(c.lane === l && c.s > z[0]); // it does not get by in this lane
    const from: [Lane, number][] = [[l, dead ? 1e-4 : 1]];
    if ((!own || dead) && !c.two && l.len > 45) for (const o of this.roads.sides(l)) if (o.pocket || this.may(c.kind, o)) from.push([o, o.pocket ? 1 : this.shut.has(o) ? 1e-4 : 0.3]);
    let sum = 0;
    const w = (t: Turn, k: number): number => {
      if (t.two && !c.two) return 0;
      if (c.two ? !t.to.ridden && t.to.use !== 'cars' : !(c.kind === 'bus' ? t.to.driven || t.to.bus : t.to.driven)) return 0;
      const fit = (this.may(c.kind, t.to) && !(c.two && !t.to.ridden) ? 1 : 0.0001) * (t.from.road.rank > 4 && !t.node.signal ? 1 / (1 + t.clash.size) : 1), // nobody weaves over a motorway for the fun of it
        strip = c.two && t.to.use === 'cycle' ? 5 : 1;
      return k * (this.shut.size && (this.shut.has(t) || this.shut.has(t.to)) ? 1e-4 : 1) * (flow(t.to.road) * (this.liked.get(t.to.road) ?? 1) * this.home(t) * (t.hand === 0 ? 2.2 : t.hand < 0 ? 1 : 0.7) * fit * strip * (!c.two && this.room(t.to) < c.len + 3 && t.to.stop > c.len + 1.4 ? 0.1 : 1) + 1e-6);
    };
    for (const [o, k] of from) for (const t of o.turns) sum += w(t, k);
    let r = this.roll() * sum;
    for (const [o, k] of from) for (const t of o.turns) { const q = w(t, k); r -= q; if (q > 0 && r <= 0) return t; }
    return null;
  }

  /** Does a car get on from this very lane? */
  private leads(c: Car, l: Lane): boolean { return l.turns.some((t) => !t.two && (t.to.driven || (c.kind === 'bus' && t.to.bus))); }

  /** Think at least n turns ahead, as far as the map goes. */
  private think(c: Car, n: number): void {
    while (c.plan.length < n) {
      const l = c.plan.length ? c.plan[c.plan.length - 1].to : c.turn ? c.turn.to : c.lane, here = !c.plan.length && !c.turn;
      const near = here && l.len - c.s < 22 && !(this.shut.size && c.v < 1 && l.turns.every((q) => this.barred(c, q)));
      const t = this.choose(c, l, near) ?? (here && !c.two ? this.choose(c, l, false) : null); // where this lane leads nowhere, squeeze over into one that does
      if (!t) return;
      c.plan.push(t);
    }
  }

  /** Is somebody coming the other way on a strip that holds one car at a time, or on the way into it? */
  private meets(l: Lane): boolean {
    const o = l.road.lanes[1 - l.dir][0];
    return !!o && (this.on[o.id].length > 0 || this.by[o.id].length > 0 || this.pending[o.id] > 0);
  }

  /** Room left at the start of a lane, less what is already on its way there. */
  private room(l: Lane): number {
    let at = l.node.gate ? 99 : l.stop + 1.9;
    const q = this.on[l.id], c = q[q.length - 1];
    if (c) at = Math.min(at, c.s - c.len / 2);
    for (const g of this.ghosts[l.id]) at = Math.min(at, this.across(g, l) - g.len / 2);
    return at - this.pending[l.id];
  }

  private weight(t: Turn): number { return (t.node.signal ? 0 : 4 - t.from.gives * 2) + (t.hand > 0 ? 0 : 1); }

  private lamp(l: Lane, time: number): 0 | 1 | 2 {
    const n = l.node;
    if (n.signal?.all && this.within(l, n.signal)) return 0; // nobody stops in the middle of where everybody crosses
    return n.signal ? lampsAt(n.signal, n.arms.find((x) => x.road === l.road && x.end === (l.dir ? 0 : 1))!.phase, time) : 0;
  }

  /** The crossings a turn drives over. */
  private over(t: Turn): (Cross | null)[] {
    const n = t.node, a = n.arms.find((x) => x.road === t.from.road && x.end === (t.from.dir ? 0 : 1)), b = n.arms.find((x) => x.road === t.to.road && x.end === (t.to.dir ? 1 : 0));
    return [a?.cross ?? null, b?.cross ?? null, ...t.inner];
  }

  /** Try for the next turn, and with it as many as it takes to reach a lane long enough to stand in. */
  private ask(c: Car, left: number, time: number): void {
    let n = c.sure;
    c.stuck = false;
    for (;;) {
      this.think(c, n + 1);
      const t = c.plan[n], l = n ? c.plan[n - 1].to : c.turn ? c.turn.to : c.lane;
      if (!t) return;
      if (t.from !== l) { if (n > c.sure) { c.plan.length = n; const own = this.choose(c, l, true); if (!own) return; c.plan.push(own); continue; } return; }
      const lamp = n > c.sure ? 0 : this.lamp(t.from, time); // too short a piece to stop in belongs to the lights before it
      if (this.barred(c, t)) { c.stuck = true; c.why = 'quiet'; return; }
      // where the law lets them, those who turn to the kerb side go on red once they have stopped and looked
      const red = lamp === 2 && this.look.turn_on_red && t.hand < 0 && c.wait > 1.4 && !c.two;
      if ((lamp === 2 && !red) || (lamp === 1 && left > (c.v * c.v) / 7)) { c.stuck = true; c.why = 'lights'; return; }
      if (t.from.gives === 2 && n === c.sure && c.wait < HALT) { c.why = 'junction'; return; }
      for (const x of this.over(t)) if (x && c.wait > x.patience) x.patience = c.wait;
      for (const x of this.over(t)) if (x && ((x.on && x.patience < 25) || ((!t.node.signal || red) && !x.jay && x.want && x.patience < 9))) { c.stuck = true; c.why = 'people'; return; }
      if (!this.free(c, t, time, red)) { c.why = 'junction'; return; }
      n++;
      if (t.to.shared === 2 && this.meets(t.to)) { c.stuck = true; c.why = 'oncoming'; return; }
      if (t.to.stop > c.len + 1.4 || t.to.node.gate) {
        if (!c.two && this.room(t.to) < c.len + 2.9) { c.foe = this.on[t.to.id][this.on[t.to.id].length - 1]?.id ?? -1; c.stuck = true; c.why = 'queue'; return; }
        break;
      }
      // whoever stands in that short piece needs the next junction before this car may have it
      const q = this.on[t.to.id], o = q[q.length - 1];
      if (o && !o.sure) { c.foe = o.id; c.stuck = true; c.why = 'queue'; return; }
      if (n > c.sure + 4) break;
    }
    for (; c.sure < n; c.sure++) {
      const t = c.plan[c.sure];
      c.held.push({ turn: t, till: Infinity });
      this.holds[t.node.id].push({ car: c, turn: t });
      this.pending[t.to.id] += this.size(c);
      for (const x of this.over(t)) if (x) { x.cars++; x.patience = 0; }
    }
  }
  private size(c: Car): number { return c.two ? 0.01 : c.len + 1.9; }

  /** Does this lane run from one junction of these lights to another? */
  private within(l: Lane, g: Signal): boolean { return l.node.signal === g && g.nodes.some((n) => n !== l.node && n.arms.some((x) => x.road === l.road && x.end === (l.dir ? 1 : 0))); }
  /** Has the last car left the junctions of these lights, and what lies between them? */
  emptied(g: Signal): boolean {
    for (const n of g.nodes) {
      if (this.holds[n.id].length) return false;
      for (const a of n.arms) for (const l of a.road.lanes.flat()) if (this.on[l.id].length && this.within(l, g)) return false;
    }
    return true;
  }

  /** Is the way through the junction clear of other cars, and is it this one's go? */
  private free(c: Car, t: Turn, time: number, red: boolean): boolean {
    const n = t.node;
    const to = Math.max(0, (c.turn ? c.turn.to : c.lane).len - c.s), left = t.len + to;
    for (const h of this.holds[n.id]) if (h.car !== c && h.turn.from !== t.from) {
      const by = h.turn.clash.get(t.id);
      if (!by || (h.car.turn !== h.turn && this.ring(c, h.car))) continue;
      // once its tail is past where the two ways part it is in nobody's way; and where it is still far off, neither
      const at = h.turn.len - this.togo(h), half = h.car.len / 2;
      if (this.gone(h) - half - 0.8 > by[1] && !BIG.has(h.car.kind)) continue;
      if (t.len > 20 && at + half < by[0] && (by[0] - at - half) / Math.max(3, Math.min(h.turn.v, h.car.v + 5)) > this.takes(c, to + t.clash.get(h.turn.id)![1] + c.len, t.v) + 2) continue;
      return this.yields(c, h.car);
    }
    // into one lane from two: not beside each other
    for (const h of this.holds[n.id]) if (t.zip.has(h.turn.id) && Math.abs(this.togo(h) - left) < (h.car.len + c.len) / 2 + 3 + c.v * 0.5 && (h.car.turn === h.turn || !this.ring(c, h.car))) return this.yields(c, h.car);
    // whoever has waited longest at the line goes next; failing that, whoever has the right of way
    const mine = red ? -1 : this.weight(t), nose = n.rule === 'none';
    for (const l of [...n.into, ...n.rides]) {
      if (l === t.from) continue;
      const f = l.use === 'cycle' ? this.by[l.id].reduce<Car | undefined>((a, b) => (!a || b.s > a.s ? b : a), undefined) : this.on[l.id][0];
      if (!f || f === c || f.sure || !f.plan.length || f.stuck || !(t.clash.has(f.plan[0].id) || t.zip.has(f.plan[0].id)) || this.lamp(l, time) || this.ring(c, f)) continue;
      if (f.wait > 7 && f.wait > c.wait + 1) return this.yields(c, f);
      const due = (l.stop - f.s - f.len / 2) / Math.max(f.v, 1.5);
      if (l.gives === 2 && t.from.gives === 2) {
        // one at a time, in the order they came to a stop
        if (f.wait > c.wait + 0.05 || (f.wait > 0 && f.wait >= c.wait - 0.05 && f.id < c.id)) return this.yields(c, f);
      } else if (n.rule === 'right') {
        // from the right goes first; when all wait for each other, somebody waves
        const a = along(t.from, t.from.len, this.f), ax = a.dx, az = a.dz, b = along(l, l.len, this.r), right = ax * b.dz - az * b.dx; // they come from the right when they head to the left of where one looks
        if (c.wait < 3 + hash(c.id, 82) * 3 && due < 3.2 && (right < -0.4 || (t.hand > 0 && right > -0.4 && right < 0.4 && f.plan[0].hand <= 0))) return this.yields(c, f);
      } else if (c.wait < 11 && this.weight(f.plan[0]) > mine && due < (nose ? 1.6 : red ? 5 : 3.6)) return this.yields(c, f);
    }
    return true;
  }

  /** Does somebody who has the right to go wait, by way of others, for this very car? Then it goes first, or nobody ever does. */
  private ring(c: Car, of: Car): boolean {
    for (let o: Car | undefined = of, k = 0; o && k < 7 && o.v < 0.3 && o.foe >= 0; k++) { if (o.foe === c.id) return true; o = this.all.get(o.foe); }
    return false;
  }
  private readonly all = new Map<number, Car>();

  /** Seconds to get d metres on, up to a speed. */
  private takes(c: Car, d: number, most: number): number {
    const a = 1.4, up = Math.max(0, (most * most - c.v * c.v) / (2 * a));
    return d < up ? (Math.sqrt(c.v * c.v + 2 * a * d) - c.v) / a : Math.max(0, (most - c.v) / a) + (d - up) / most;
  }

  private yields(c: Car, to: Car): false { c.foe = to.id; return false; }

  /** Speed after a step: free road, a leader `gap` metres off at speed u, never harder than a driver would. */
  private follow(c: Car, want: number, gap: number, u: number): number {
    const free = c.v <= want ? 1.9 * (1 - (c.v / Math.max(want, 0.1)) ** 4) : Math.max(-3.2, (want - c.v) / 0.5);
    let a = free;
    if (gap < 90) {
      const s = (c.two ? 0.8 : 1.9) + Math.max(0, c.v * Math.max(0.55, this.look.follow * 0.68) + (c.v * (c.v - u)) / (2 * Math.sqrt(1.9 * COMFORT)));
      a = Math.min(free, 1.9 * (1 - (c.v / Math.max(want, 0.1)) ** 4 - (s / Math.max(gap, 0.05)) ** 2));
    }
    a = Math.max(-7.5, a);
    c.brake = a < -0.7 || c.v < 0.15 ? 1 : 0;
    return Math.max(0, c.v + a * DT);
  }

  step(time: number): void { atOnce(this.stepping(time)); }
  /** The same with rests, for a street that nobody sees yet: a step begun has to be ended before the next. */
  *stepping(time: number): Generator<void, void> {
    const here = time - this.since;
    if (this.opening && !this.cleared && here > -CLEAR) { this.cleared = true; this.hush(this.quiet); this.refill?.(); this.refill = null; }
    if (this.opening && !this.swept && here > -DT * 1.5) { this.swept = true; this.sweep(this.opening); const o = this.opening; this.landed = { x: o.x - o.dx * (o.r + 2), z: o.z - o.dz * (o.r + 2) }; }
    if (this.opening && here > ARRIVE) { this.opening = null; this.hush(this.quiet); }
    if (this.wary && here > WARY) { this.wary = null; this.hush(this.quiet); }
    yield;
    for (const c of this.cars) { c.ox = c.x; c.oz = c.z; c.oyaw = c.yaw; }
    for (const c of this.riders) { c.ox = c.x; c.oz = c.z; c.oyaw = c.yaw; }
    for (const l of this.roads.lanes) {
      if ((l.id & 15) === 15) yield;
      const q = this.on[l.id];
      for (let i = 0; i < q.length; i++) this.drive(q[i], time);
    }
    for (const c of this.cars) if (c.turn) this.drive(c, time);
    for (const c of this.riders) if (c.s > -1e5) this.drive(c, time);
    yield;
    for (const c of this.cars) this.pass(c, time);
    for (const c of this.riders) this.pass(c, time);
    for (const c of this.cars) if (c.s > -1e5 && !c.turn && (Math.floor(time / DT + 0.5) + c.id) % 5 === 0) this.shift(c);
    yield;
    this.enter(time);
    yield;
    for (const c of this.cars) if (c.s > -1e5) this.place(c);
    for (const c of this.riders) if (c.s > -1e5) {
      this.place(c);
      c.olean = c.lean; c.odown = c.down;
      const turn = Math.atan2(Math.sin(c.yaw - c.oyaw), Math.cos(c.yaw - c.oyaw)) / DT;
      c.lean += (-Math.max(-0.5, Math.min(0.5, Math.atan((c.v * turn) / 9.81))) - c.lean) * 0.16;
      c.down += Math.max(-0.3, Math.min(0.2, (c.v < 0.7 ? 1 : c.v < 1.5 ? (1.5 - c.v) / 0.8 : 0) - c.down));
    }
  }

  private out(c: Car): void { const q = (c.two ? this.by : this.on)[c.lane.id]; q.splice(q.indexOf(c), 1); }
  /** All of it is in its new lane. */
  private whole(c: Car): void { if (!c.tail) return; const g = this.ghosts[c.tail.id]; g.splice(g.indexOf(c), 1); c.tail = null; }

  /** From lane to junction to lane, as far as it has come. */
  private pass(c: Car, time: number): void {
    if (c.s < -1e5) return;
    while (c.turn ? c.s >= c.turn.len : c.s >= c.lane.len) {
      if (c.turn) {
        const t = c.turn, h = c.held.find((x) => x.turn === t)!;
        c.s -= t.len; c.turn = null; c.lane = t.to; c.prev = [t, ...c.prev.slice(0, 2)]; c.wait = 0;
        h.till = c.came - c.s + c.len / 2 + 1;
        (c.two ? this.by : this.on)[t.to.id].push(c);
        this.pending[t.to.id] -= this.size(c);
      } else if (c.sure) {
        this.out(c); this.whole(c);
        c.s -= c.lane.len; c.turn = c.plan.shift()!; c.prev = [c.lane, ...c.prev.slice(0, 2)]; c.sure--;
      } else break;
    }
    while (c.held.length && c.came > c.held[0].till) this.clear(c);
    if (!c.turn && c.lane.node.gate && c.s > c.lane.len + (c.lane.node.short ? -c.len / 2 - 0.5 : 8)) {
      if (!c.two && this.on[c.lane.id][0] !== c) return;
      this.out(c); this.whole(c);
      while (c.held.length) this.clear(c);
      this.outside.push({ car: c, till: time + 2 + this.roll() * 12 });
      c.s = -1e6;
    }
  }

  private clear(c: Car): void {
    const { turn } = c.held.shift()!, l = this.holds[turn.node.id];
    l.splice(l.findIndex((h) => h.car === c && h.turn === turn), 1);
    for (const x of this.over(turn)) if (x) x.cars--;
  }

  /** How far past its old lane's end a car is, while its tail is still by it; -1 before it gets there. */
  private gone(h: { car: Car; turn: Turn }): number {
    return h.car.turn === h.turn ? h.car.s : !h.car.turn && h.car.lane === h.turn.to ? h.turn.len + h.car.s : -1;
  }

  /** How far whoever has the right to a turn is from the end of it. */
  private togo(h: { car: Car; turn: Turn }): number { const o = this.gone(h); return o >= 0 ? h.turn.len - o : h.turn.len + (h.car.turn ? h.car.turn.len - h.car.s + h.car.turn.to.len : h.car.lane.len - h.car.s); }

  /** How far along a lane somebody is who goes along the one next to it, and how far to the right of its line. */
  private across(c: Car, l: Lane): number { return ((c.lane.r0 + (c.lane.r1 - c.lane.r0) * (c.s / c.lane.len) - l.r0) / (l.r1 - l.r0)) * l.len; }
  private aside(c: Car, l: Lane): number {
    const a = along(l, this.across(c, l), this.r);
    return -(c.x - a.x) * a.dz + (c.z - a.z) * a.dx;
  }

  private drive(c: Car, time: number): void {
    const p: Path = c.turn ?? c.lane, half = c.len / 2;
    let want = c.turn ? Math.min(c.turn.v * c.keen, this.pace(c, c.turn.to, 0) + 1) : this.pace(c, c.lane, c.s), gap = 1e9, u = 0, line = 1e9, why: Why = '', foe = -1;
    if (PEDAL.has(c.kind)) want = Math.min(want, 7);
    const see = (g: number, v: number, w: Why = 'queue', who = -1): void => { if (g < gap) { gap = g; u = v; why = w; foe = who; } };
    const reach = 14 + half + c.v * 1.6 + (c.v * c.v) / (2 * COMFORT);
    this.think(c, c.sure + 1);
    // whoever is in front on a lane that begins `base` metres on, if they are in the way: two cars always are, and
    // whoever is on the way over from the next lane has all that lies between before them
    const beside = (o: Car, lat: number, more = 0): boolean => (!c.two && !o.two) || (c.tail ? Math.max(Math.min(c.lat, 0) - lat, lat - Math.max(c.lat, 0)) : Math.abs(lat - c.lat)) < (c.wid + o.wid) / 2 + (c.two && o.two ? 0.2 : 0.28) + more;
    const scan = (l: Lane, base: number): boolean => {
      let near = false;
      for (const o of this.on[l.id]) { const d = base + o.s; if (o !== c && d > 0 && beside(o, o.lat)) { see(d - (o.len + c.len) / 2, o.v, 'queue', o.id); near = true; } }
      for (const o of this.by[l.id]) { const d = base + o.s; if (o !== c && !c.two && !o.sure && d > 0 && beside(o, o.lat)) near = true; if (o !== c && (d > 0 || (d === 0 && o.id < c.id)) && beside(o, o.lat)) see(d - (o.len + c.len) / 2, o.v, 'queue', o.id); }
      for (const o of this.ghosts[l.id]) { const d = base + this.across(o, l); if (o !== c && d > 0 && !c.two && !o.sure) near = true; if (o !== c && d > 0 && (!c.two || beside(o, this.aside(o, l)))) see(d - (o.len + c.len) / 2, o.v, 'queue', o.id); }
      return near;
    };
    // and those on two wheels in the lane it is leaving
    if (c.tail) for (const o of this.by[c.tail.id]) { const d = this.across(o, c.lane) - c.s; if (d > 0 && beside(o, this.aside(o, c.lane))) see(d - (o.len + c.len) / 2, o.v, 'queue', o.id); }
    // the first crossing on a lane where somebody is, or wants to be
    const zebra = (l: Lane, base: number): boolean => {
      for (const x of l.crosses) {
        const g = base + x.s - 2.4 - half;
        if (g < -0.4 || !(x.cross.on || (x.cross.want && !x.cross.jay && x.cross.patience < 8)) || g < (c.v * c.v) / 9 - 0.3) continue;
        see(g + 1, 0, 'people');
        if (c.v < 0.4) x.cross.patience += DT;
        return true;
      }
      return false;
    };
    // short of the spot that is kept clear, but for whoever is too near it to stop
    const quiet = (l: Lane, base: number): void => { const z = this.shut.get(l), g = z ? base + z[0] - half : 0; if (z && g > (c.v * c.v) / 9 - 0.3) see(g + 1, 0, 'quiet'); };
    if (this.shut.size && !c.turn) quiet(c.lane, -c.s);
    let first = c.turn ? true : !scan(c.lane, -c.s), shown = !c.turn && zebra(c.lane, -c.s);
    if (c.tail) for (const o of this.on[c.tail.id]) { const d = o.s - this.across(c, c.tail); if (d > 0) see(d - (o.len + c.len) / 2, o.v, 'queue', o.id); }
    if (c.turn) for (const h of this.holds[c.turn.node.id]) if (h.car !== c && h.turn.from === c.turn.from) {
      const o = this.gone(h);
      if ((o > c.s || (o === c.s && h.car.id < c.id)) && (h.car.turn !== h.turn || beside(h.car, h.car.lat))) see(o - c.s - (h.car.len + c.len) / 2, h.car.v, 'queue', h.car.id);
    }
    if (c.turn) for (const h of this.holds[c.turn.node.id]) if (c.turn.zip.has(h.turn.id)) { const d = c.turn.len - c.s - this.togo(h); if (d > 0 || (d === 0 && h.car.id < c.id)) see(d - (h.car.len + c.len) / 2, h.car.v, 'queue', h.car.id); }
    // who had the right to come first is let through where the two ways meet, and whoever is there already is not driven into
    if (c.turn && c.turn.clash.size) {
      let after = true;
      for (const h of this.holds[c.turn.node.id]) {
        if (h.car === c) { after = false; continue; }
        const own = c.turn.clash.get(h.turn.id), its = own && h.turn.clash.get(c.turn.id);
        if (!own || !its || c.s + half > own[0] + 0.3) continue;
        const g = this.gone(h), hl = h.car.len / 2;
        if (g < 0 || g - hl > its[1] || this.ring(c, h.car)) continue;
        if (g + hl > its[0] || (after && its[0] - g - hl < h.car.v * 2 + 1)) see(own[0] - c.s - half + 0.6, 0, 'junction', h.car.id);
      }
    }
    // a car and somebody on two wheels set out side by side and need not go the same way
    if (c.turn) for (const h of this.holds[c.turn.node.id]) if (h.car !== c && h.car.turn && h.turn.from === c.turn.from && (h.car.two || c.two)) {
      const o = h.car, ex = o.x - c.x, ez = o.z - c.z, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), f = ex * fx + ez * fz, long = (o.len + c.len) / 2;
      // who is behind lets the other go; but nobody pulls across what comes up too fast to stop
      const last = o.s > c.s || (o.s === c.s && o.id < c.id), hard = (q: Car): boolean => q.v > 7;
      if (h.turn !== c.turn && (hard(o) !== hard(c) ? hard(o) : last) && this.crosses(c, o)) see(1, 0, 'queue', o.id);
      if (f > (c.two ? 0.1 : -0.4 * half) && f < long + 2 + c.v && Math.abs(ez * fx - ex * fz) < (o.wid + c.wid) / 2 + 0.3 && !this.ring(c, o)) see(f - long, o.v * Math.max(0, Math.cos(o.yaw - c.yaw)), 'queue', o.id);
    }
    // look along the way it will go: whoever is in front, the next bend, the next line it may not cross yet
    let far = p.len - c.s, l: Lane = c.turn ? c.turn.to : c.lane, i = 0;
    if (c.turn) {
      if (scan(l, far)) first = false;
      shown = zebra(l, far);
      if (this.shut.size) quiet(l, far);
      want = Math.min(want, Math.sqrt((l.v[0] * c.keen) ** 2 + 3.6 * far));
      far += l.len;
    }
    while (far < reach) {
      const t = c.plan[i];
      if (!t) { if (!l.node.gate) see(far - l.len + l.stop - half + 1.4, 0, 'no way'); break; }
      want = Math.min(want, Math.sqrt(t.v ** 2 + 3.6 * Math.max(0, far)));
      // whoever left this lane last is still in front, tail and all
      for (const h of this.holds[t.node.id]) if (h.car !== c && h.turn.from === l && l === t.from) { const o = this.gone(h); if (o >= 0 && beside(h.car, h.car.lat, h.car.two && !c.two ? 0.6 : 0)) see(far + o - (h.car.len + c.len) / 2, h.car.v, 'queue', h.car.id); }
      if (i >= c.sure || t.from !== l) {
        line = far - l.len + l.stop - half;
        const gives = l.gives, pace = t.node.signal || t.node.arms.length < 3 ? 1e9 : gives === 2 ? 3 : gives === 1 ? (t.node.rule === 'right' ? 7 : 5) + c.v * 0.5 : t.clash.size ? 9 + c.v * 0.6 : 1e9;
        // the second in line may go for it with the first, where the lights let the whole row go
        const q = this.on[l.id], mine = c.two ? !(l.shared === 2 && !first) && gap >= line - 0.3 : first || (l === c.lane && t.node.signal !== null && q[0] !== c && q[0]?.sure > 0 && q[1] === c);
        let after: Why = l === c.lane && !first ? 'queue' : t.node.signal ? 'lights' : 'junction';
        if (mine && t.from === l && line < Math.min(pace, (c.v * c.v) / (2 * COMFORT) + 7 + c.v * 0.6)) { const was: Why = why; c.why = after; this.ask(c, line, time); after = c.why; why = was; }
        if (i >= c.sure) { see(line + 1.4, 0, after, c.foe); break; } // drivers pull right up to a line, unlike to a bumper
      }
      for (const h of this.holds[t.node.id]) if (h.car !== c) {
        if (t.zip.has(h.turn.id)) { const d = far + t.len - this.togo(h); if (d > 0) see(d - (h.car.len + c.len) / 2, h.car.v, 'queue', h.car.id); } else if (h.turn.from !== t.from && h.car.turn === h.turn && h.turn.to === t.to && !h.turn.clash.has(t.id)) see(far + t.len - (h.turn.len - h.car.s) - (h.car.len + c.len) / 2, h.car.v, 'queue', h.car.id);
      }
      far += t.len;
      l = t.to;
      if (scan(l, far)) first = false;
      shown ||= zebra(l, far);
      if (this.shut.size) quiet(l, far);
      far += l.len;
      i++;
    }
    c.wait = line < 5 && c.v < 0.6 ? c.wait + DT : 0;
    // nobody sits behind a jam for ever when there is another way
    if (c.stuck && c.wait > 0 && Math.floor(c.wait / 6) !== Math.floor((c.wait - DT) / 6)) c.plan.length = c.sure;
    if (!c.turn && c.plan[0] && c.plan[0].from !== c.lane && c.lane.len - c.s < 16 && this.leads(c, c.lane)) c.plan.length = 0; // too late to change lanes
    if (c.wait && c.plan[c.sure]) for (const x of this.over(c.plan[c.sure])) if (x) x.patience = Math.max(x.patience, c.wait);
    // where in the lane: its own place, but round whoever goes along the edge
    let lat = this.rest(c, c.turn ? c.turn.to : c.lane), met = 0;
    if (!c.two) {
      const w = c.lane, lo = -w.room[0] + c.wid / 2 + 0.1, hi = w.room[1] - c.wid / 2 - 0.1;
      if (!c.turn && w.shared === 1) {
        // the middle of a strip that both ways share, and over to one's own side of it, slowly, for whoever comes
        const o = w.road.lanes[1 - w.dir][0], own = 0, mid = (w.room[1] - w.room[0]) / 2, at = c.lane.r0 + (c.lane.r1 - c.lane.r0) * (c.s / c.lane.len), go = Math.sign(c.lane.r1 - c.lane.r0);
        lat = c.s > 12 && w.len - c.s > 20 ? mid * 0.75 : own;
        if (o) for (const q of [...this.on[o.id], ...this.by[o.id]]) {
          const d = (o.r0 + (o.r1 - o.r0) * (q.s / o.len) - at) * go;
          if (d > -half - 3 && d < 55) { lat = own; met = Math.sign(mid); if (d < 26 && d > 0) want = Math.min(want, 4.2); }
        }
      }
      if (lo < hi) lat = Math.max(lo, Math.min(hi, lat));
      if (!c.turn) for (const o of this.by[c.lane.id]) {
        const d = o.s - c.s;
        if (d < -half - 1.5 || d > 16 + c.v) continue;
        const need = (c.wid + o.wid) / 2 + 0.42, to = o.lat > lat ? o.lat - need : o.lat + need;
        if (to > lo - 0.05 && to < hi + 0.05) { lat = to; if (Math.abs(o.lat - c.lat) < need + 0.3) want = Math.min(want, o.v + 4.5); }
      }
    } else lat = c.turn ? this.keep(c, c.turn, lat) : this.weave(c, lat);
    // somebody in the road is somebody to stop for, though not for ever
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), ahead_ = half + 2 + (c.v * c.v) / 5;
    let foot = false;
    if (c.patience >= 0) this.feet.near(c.x + fx * (half + 3), c.z + fz * (half + 3), 5, (o) => {
      if (!o.v || (o.walk?.deck ?? false) !== aloft(c)) return;
      const ex = o.x - c.x, ez = o.z - c.z, f = ex * fx + ez * fz, side = -ex * fz + ez * fx, h = Math.abs(side);
      if (f > -half && f < ahead_ + 8 && h > c.wid / 2 - 0.3 && h < c.wid / 2 + 0.8 && !c.turn) { const lim = c.lane.room[side > 0 ? 0 : 1] - c.wid / 2 - 0.08; lat = side > 0 ? Math.max(-lim, Math.min(lat, c.lat - 0.3)) : Math.min(lim, Math.max(lat, c.lat + 0.3)); want = Math.min(want, 5); }
      if (f > half - 0.6 && f < ahead_ && h < c.wid / 2 + 0.3) { see(f - half - 0.4, 0, 'people'); foot = true; }
    });
    this.heavy?.near(c.x + fx * (ahead_ / 2 + 4), c.z + fz * (ahead_ / 2 + 4), ahead_ / 2 + 5, (o) => {
      const ex = o.x - c.x, ez = o.z - c.z, f = ex * fx + ez * fz, with_ = o.dx * fx + o.dz * fz;
      // one that comes the other way has its own side of the street
      if (with_ < -0.7 || f < half - 1 || f > ahead_ + 9 || Math.abs(-ex * fz + ez * fx) > c.wid / 2 + 0.15 + (Math.abs(with_) > 0.7 ? o.r : 0.6)) return;
      see(f - half - 0.5 - (with_ > 0.7 ? 0.4 : o.r), Math.max(0, with_) * o.v);
    });
    if (c.patience < 0) c.patience = Math.min(0, c.patience + DT);
    else if (foot && c.v < 0.5 && (c.patience += DT) > 3) c.patience = -5;
    else if (!foot) c.patience = Math.max(0, c.patience - DT);
    if (met && lat * met > 0) lat = 0; // there is no going round anybody while somebody comes the other way
    c.v = this.follow(c, want, gap, u);
    // nobody rolls over a line that is not theirs
    const d = Math.min(c.v * DT, Math.max(0, line));
    if (d < c.v * DT - 1e-6) c.v = d / DT;
    c.why = c.v < 0.6 ? why : '';
    c.foe = foe;
    c.s += d;
    c.came += d;
    const over = Math.max(-1, Math.min(1, (lat - c.lat) * 1.6)) * Math.min(1, 0.24 * c.v) * DT;
    c.lat += Math.abs(over) > Math.abs(lat - c.lat) ? lat - c.lat : over;
    c.skew += ((d > 0.02 ? over / d : 0) - c.skew) * 0.25;
    if (c.tail && Math.abs(c.lat) + Math.abs(c.skew) * half < (c.lane.room[0] + c.lane.room[1] - c.wid) / 2 + 0.06) this.whole(c);
  }

  /** Turning beside a car one keeps one's distance to it, and moves over to one's own place only once it is past. */
  private keep(c: Car, t: Turn, lat: number): number {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), near = (o: Car): boolean => {
      if (o === c) return false;
      const ex = o.x - c.x, ez = o.z - c.z, f = ex * fx + ez * fz, right = -ex * fz + ez * fx;
      return Math.abs(f) < (o.len + c.len) / 2 + 1.2 && Math.abs(right) < (o.wid + c.wid) / 2 + 0.9 && right > 0 === lat > c.lat;
    };
    // and by the end of it one is in the lane it leads to
    const k = c.s / t.len, room = (i: 0 | 1): number => t.from.room[i] * (1 - k) + t.to.room[i] * k - c.wid / 2;
    return Math.max(-room(0), Math.min(room(1), this.on[t.from.id].slice(0, 2).some(near) || this.holds[t.node.id].some((h) => h.turn.from === t.from && near(h.car)) ? c.lat : lat));
  }

  /** Where the road parts and both ways go on: is this the one toward the kerb (-1) or away from it (1)? */
  private fork(t: Turn): -1 | 0 | 1 {
    const o = t.from.turns.find((q) => !q.hand && !q.two && q.to.road !== t.to.road);
    if (!o) return 0;
    const a = along(t.to, Math.min(6, t.to.len), this.f), x = a.x, z = a.z, b = along(o.to, Math.min(6, o.to.len), this.r), n = along(t.from, t.from.len, this.f), right = -(x - b.x) * n.dz + (z - b.z) * n.dx;
    return Math.abs(right) < 1.5 ? 0 : right > 0 === this.roads.left ? 1 : -1;
  }

  /** Two that left the line abreast and go different ways: would they touch within the next second or so? */
  private crosses(c: Car, o: Car): boolean {
    const t = c.turn!, u = o.turn!;
    for (const s of [0.4, 0.8, 1.2, 1.7]) {
      const a = along(t, c.s + c.v * s, this.f), ax = a.x - a.dz * c.lat, az = a.z + a.dx * c.lat, b = along(u, o.s + o.v * s, this.r), ex = b.x - b.dz * o.lat - ax, ez = b.z + b.dx * o.lat - az;
      const long = (c.len + o.len) / 2 + 0.2, wide = (c.wid + o.wid) / 2 + 0.2, f = ex * a.dx + ez * a.dz, g = ex * b.dx + ez * b.dz, h = -ex * a.dz + ez * a.dx, i = -ex * b.dz + ez * b.dx;
      if (Math.abs(f) < long && Math.abs(h) < wide && Math.abs(g) < long && Math.abs(i) < wide) return true;
    }
    return false;
  }

  /** On two wheels one goes round what stands in the lane, and to the front between the cars where that is done. */
  private weave(c: Car, rest: number): number {
    const l = c.lane, kerb = this.roads.left ? 0 : 1, many = l.road.lanes[l.dir].length;
    const edge = (k: 0 | 1): number => (l.use === 'cycle' ? 0 : l.road.bays[(l.dir ^ k) as 0 | 1] && (many < 2 || (k === kerb && l.index === many - 1)) ? 0.15 : -0.12), own = this.half(c, l), a = Math.max(own[0], -l.room[0] + c.wid / 2 + edge(0)), b = Math.min(own[1], l.room[1] - c.wid / 2 - edge(1)), bold = PEDAL.has(c.kind) ? 0.7 : hash(c.id, 83) < this.look.filter ? 1 : 0;
    const beside = this.roads.sides(l).filter((o) => !o.pocket);
    // about to turn off, one is on that side of the lane in good time, and does not cut across whoever goes on
    const t = c.plan[0], off = t && l.use !== 'cycle' && l.len - c.s < 40 ? t.hand || this.fork(t) : 0, turns = off ? (off < 0 === (kerb === 1) ? b : a) : 0;
    if (off) rest = rest + (turns - rest) * 0.8;
    // how far one gets along a line so far to the side, and whether one can move over to it from here
    const clear = (lat: number): number => {
      let free = 26;
      for (const o of [...this.on[l.id], ...this.by[l.id], ...this.ghosts[l.id], ...beside.flatMap((q) => [...this.on[q.id], ...this.by[q.id]])]) {
        if (o === c) continue;
        const own = o.lane === l, d = (own ? o.s : this.across(o, l)) - c.s, at = own ? o.lat : this.aside(o, l), long = (o.len + c.len) / 2, wide = (o.wid + c.wid) / 2 + 0.1;
        if (d < -long - 0.3 || d > 30) continue;
        // alongside: not through it
        if (d < long + 0.3) { if ((at > c.lat && lat > at - wide) || (at <= c.lat && lat < at + wide)) return -1; continue; }
        if (Math.abs(at - lat) < wide && (o.v < c.v + 0.5 || o.v < 3)) free = Math.min(free, d - long + o.v * 2);
      }
      return free;
    };
    let best = rest, top = -1e9;
    for (const q of bold ? [rest, a, b, a * 0.5 + b * 0.5, c.lat] : [rest, c.lat]) {
      const lat = Math.max(a, Math.min(b, q)), f = clear(lat), v = f < 0 ? -1e6 : f * bold - Math.abs(lat - rest) * (off ? 6 : 2) - Math.abs(lat - c.lat) * 1.5;
      if (v > top) { top = v; best = lat; }
    }
    return top < -1e5 ? c.lat : best;
  }

  /** Of a strip that both ways share one has the whole while nobody comes, and one's own half of it when somebody does. */
  private half(c: Car, l: Lane): [number, number] {
    const o = l.shared && l.road.lanes[1 - l.dir][0];
    if (!o) return [-99, 99];
    const at = l.r0 + (l.r1 - l.r0) * (c.s / l.len), go = Math.sign(l.r1 - l.r0), comes = (q: Car): boolean => { const d = (o.r0 + (o.r1 - o.r0) * (q.s / o.len) - at) * go; return d > -6 && d < 45; };
    if (l.len - c.s > 20 && ![...this.on[o.id], ...this.by[o.id]].some(comes)) return [-99, 99];
    const mid = (l.room[1] - l.room[0]) / 2, edge = mid - Math.sign(mid) * (c.wid / 2 + 0.12);
    return mid > 0 ? [-99, edge] : [edge, 99];
  }

  /** Over to the next lane, where the way on lies there or it goes faster, once there is a gap. */
  private shift(c: Car): void {
    if (c.tail || c.sure || c.lane.shared) return;
    const l = c.lane, to = c.plan[0]?.from, left = l.len - c.s;
    let o: Lane | undefined;
    if (to && to !== l && to.road === l.road) { const i = l.index, j = to.index, next = this.roads.sides(l); o = to.pocket && !i ? to : next.find((n) => !n.pocket && n.index === i + (to.pocket ? -1 : Math.sign(j - i))); } else if (to === l && c.v > 2 && left > 90) {
      // held up: is it better beside?
      const q = this.on[l.id], k = q.indexOf(c), f = q[k - 1];
      if (!f || f.v > this.pace(c, l, c.s) - 2.5 || f.s - c.s > 25 + c.v) return;
      o = this.roads.sides(l).find((n) => !n.pocket && this.may(c.kind, n) && n.driven && !this.on[n.id].some((e) => { const d = this.across(c, n) - e.s; return d < 0 && d > -45 && e.v < f.v + 2; }));
    }
    if (!o || !this.may(c.kind, o) || (left < 14 && !o.pocket && this.leads(c, l))) return;
    const s = nearestOn(o, c.x, c.z).s;
    if (s < c.len / 2 + (o.pocket ? 3 : 1) || s > o.stop - c.len / 2) return;
    for (const e of [...this.on[o.id], ...this.by[o.id], ...this.ghosts[o.id]]) {
      const d = (e.lane === o ? e.s : this.across(e, o)) - s, long = (e.len + c.len) / 2;
      if (d >= 0 ? d - long < (left > 14 ? 1.8 : 0.8) + c.v * 0.35 + Math.max(0, c.v - e.v) * 1.6 : -d - long < 1.6 + e.v * 0.45 + Math.max(0, e.v - c.v) * 1.8) return;
    }
    const a = along(o, s, this.r), lat = -(c.x - a.x) * a.dz + (c.z - a.z) * a.dx;
    this.out(c);
    this.ghosts[l.id].push(c);
    c.tail = l; c.lane = o; c.s = s; c.lat = lat; c.wait = 0;
    const q = this.on[o.id], i = q.findIndex((e) => e.s < s);
    q.splice(i < 0 ? q.length : i, 0, c);
    if (to === l) c.plan.length = 0;
  }

  /** Cars that drove off the edge of the map come back somewhere else on it. */
  private enter(time: number): void {
    if (!this.outside.length || !this.entries.length) return;
    this.outside = this.outside.filter((o) => {
      if (time < o.till) return true;
      const c = o.car, own = this.entries.filter((l) => this.may(c.kind, l) && (c.two ? l.ridden : l.driven || c.kind === 'bus'));
      let sum = 0;
      const short = (l: Lane): boolean => !!this.roads.nodes[l.dir ? l.road.b : l.road.a].short, w = (l: Lane): number => (short(l) ? 0.1 : 1) * (c.two && l.use === 'cycle' ? 20 : flow(l.road) * (this.liked.get(l.road) ?? 1) * Math.exp(-Math.hypot(l.x[0] - (this.anchor?.x ?? 0), l.z[0] - (this.anchor?.z ?? 0)) / 400));
      for (const l of own) sum += w(l);
      let r = this.roll() * sum, l = own[0];
      for (const e of own) { r -= w(e); if (r <= 0) { l = e; break; } }
      if (!l || this.room(l) < c.len + 9 || (this.shut.get(l)?.[0] ?? 1e9) < 40 || (l.shared === 2 && this.meets(l)) || this.by[l.id].some((e) => e.s < 6 + e.len)) return true;
      c.lane = l; c.s = short(l) ? c.len / 2 : -c.len / 2 - 1; c.v = this.pace(c, l, 0) * 0.8; c.prev = []; c.turn = null; c.wait = 0; c.plan = []; c.sure = 0; c.lat = this.rest(c, l); c.skew = 0;
      (c.two ? this.by : this.on)[l.id].push(c);
      this.place(c);
      c.ox = c.x; c.oz = c.z; c.oyaw = c.yaw;
      return false;
    });
  }

  /** A car lies between its two axles, each on its own piece of the way. */
  private place(c: Car): void {
    // on two wheels one sweeps round where the map has a corner
    const b = c.two ? 1.5 : c.len * 0.29, p: Path = c.turn ?? c.lane;
    const at = (s: number, out: At): void => {
      if (s < 0 && c.prev.length) {
        let i = 0;
        while ((s += c.prev[i].len) < 0 && i < c.prev.length - 1) i++;
        along(c.prev[i], s, out);
        return;
      }
      let q = p, i = 0, on = c.turn !== null;
      while (s > q.len) {
        const next: Path | undefined = on ? (q as Turn).to : c.plan[i++];
        if (!next || (!on && (next as Turn).from !== q)) break;
        s -= q.len; q = next; on = !on;
      }
      along(q, s, out);
    };
    at(c.s + b, this.f);
    at(c.s - b, this.r);
    const f = this.f, r = this.r, skew = Math.max(-0.3, Math.min(0.3, c.skew)), lf = c.lat + skew * b, lr = c.lat - skew * b;
    f.x -= f.dz * lf; f.z += f.dx * lf; r.x -= r.dz * lr; r.z += r.dx * lr;
    c.x = (f.x + r.x) / 2;
    c.z = (f.z + r.z) / 2;
    c.yaw = Math.atan2(f.x - r.x, f.z - r.z);
    const high = (l: Lane, s: number): number => this.roads.level(l.road, Math.max(0, Math.min(l.road.line.len, l.r0 + (l.r1 - l.r0) * (s / l.len))));
    c.y = c.turn ? (() => { const t = c.turn!, k = c.s / t.len; return high(t.from, t.from.len) * (1 - k) + high(t.to, 0) * k; })() : high(c.lane, c.s);
  }

  /** Is a car anywhere about to come over this crossing? For those that no lane keeps an eye on. */
  near(c: Cross, within = 2.2): boolean {
    if (c.inner) { this.f.x = (c.inner[0] + c.inner[2]) / 2; this.f.z = (c.inner[1] + c.inner[3]) / 2; } else along(c.road.line, c.s, this.f);
    const { x, z } = this.f, y = this.roads.level(c.road, c.s);
    for (const all of [this.cars, this.riders]) for (const o of all) {
      const ex = x - o.x, ez = z - o.z, d = Math.hypot(ex, ez);
      if (Math.abs(o.y - y) > 3) continue;
      if (d < 4 + c.road.w / 2 ? o.v > 0.3 : d < 6 + c.road.w / 2 + o.v * within && o.v > 1 && ex * Math.sin(o.yaw) + ez * Math.cos(o.yaw) > d * 0.7) return true;
    }
    return false;
  }

  /** Is a car on this lane about to be, or standing, where people cross at s? */
  threat(l: Lane, s: number, slack = 0.8): boolean {
    for (const all of [this.on[l.id], this.by[l.id]]) for (const c of all) {
      const d = s - c.s, h = c.len / 2 + 1.6;
      if (d > -h && d < h - 0.4) return true;
      if (d > 0 && c.v > 0.5 && d < h + (c.v * c.v) / 5 + c.v * slack) return true;
    }
    return false;
  }
}
