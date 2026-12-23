// Moving cars, stepped forward a tenth of a second at a time from a seeded start. The whole near ring drives, wherever the
// camera is, so that what happens depends on the time alone.
import type { CarKind } from './cars';
import { Cells, along, hash, lampsAt, type At, type Built, type Cross, type Lane, type Path, type Roads, type Turn } from './roads';

export const DT = 0.1;
/** length and width, metres */
export const SIZE: Record<string, [number, number]> = { sedan: [4.7, 1.86], suv: [4.65, 1.92], hatch: [4.1, 1.8], minivan: [4.95, 1.95], van: [5.7, 2], pickup: [5.7, 2.02], taxi: [4.7, 1.86], bus: [12, 2.55] };
const FLOW: Record<string, number> = { motorway: 16, trunk: 15, primary: 11, secondary: 9, tertiary: 6.5, unclassified: 4, residential: 3.4, living_street: 1, service: 0.6, unknown: 0.4 };
const HOURS = [0.25, 0.15, 0.1, 0.08, 0.1, 0.2, 0.45, 0.8, 1, 0.9, 0.8, 0.8, 0.85, 0.85, 0.85, 0.9, 1, 1, 0.95, 0.8, 0.65, 0.5, 0.4, 0.3];
export const byHour = (table: number[], hour: number): number => { const h = ((hour % 24) + 24) % 24, i = Math.floor(h); return table[i] + (table[(i + 1) % 24] - table[i]) * (h - i); };

export interface Car {
  id: number; kind: CarKind; colour: number; len: number; wid: number; seed: number; keen: number;
  lane: Lane; turn: Turn | null; /** the pieces it came by, latest first */ prev: Path[];
  /** the turns ahead; the first `sure` of them are its own to take */
  plan: Turn[]; sure: number;
  /** junctions it is in or has the right to enter, and how far it will have come when its tail is clear of each */
  held: { turn: Turn; till: number }[];
  s: number; v: number; brake: 0 | 1; came: number;
  /** seconds at the line, and whether it is something other than cross traffic that keeps it there */
  wait: number; stuck: boolean; /** seconds given to someone in the road */ patience: number;
  /** now and a step ago: middle of the car, the way it points */
  x: number; z: number; yaw: number; ox: number; oz: number; oyaw: number;
}

const COMFORT = 2.2;

/** Is it on a bridge, or just coming to one? */
export const aloft = (c: Car): boolean => (c.turn ? c.turn.from.road.deck || c.turn.to.road.deck : c.lane.road.deck);

export class Traffic {
  readonly cars: Car[] = [];
  /** cars on each lane, first in front */
  readonly on: Car[][];
  private readonly pending: number[];
  private readonly holds: { car: Car; turn: Turn }[][];
  private readonly entries: Lane[];
  /** people near a road, for drivers to look out for */
  feet = new Cells<{ x: number; z: number; v: number; walk?: { deck: boolean } }>(12);
  private outside: { car: Car; till: number }[] = [];
  private rolls = 0;
  private readonly f: At = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly r: At = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(readonly roads: Roads, built: Built, hour: number, pick: (seed: number) => { kind: CarKind; colour: number }, most = 200) {
    this.on = roads.lanes.map(() => []);
    this.pending = roads.lanes.map(() => 0);
    this.holds = roads.nodes.map(() => []);
    this.entries = roads.lanes.filter((l) => l.driven && roads.nodes[l.dir ? l.road.b : l.road.a].gate);
    const lanes = roads.lanes.filter((l) => l.driven && l.len > 9), wish = lanes.map((l) => {
      const p = along(l, l.len / 2, this.f), town = Math.min(1, built.density(p.x, p.z) / 0.3);
      return (l.len / 100) * ((FLOW[l.road.c] ?? 1) / 2.7) * (0.25 + 0.75 * town);
    });
    const total = wish.reduce((a, b) => a + b, 0) * byHour(HOURS, hour);
    // the emptiest road in the hills has somebody on it now and then
    const open = lanes.reduce((s, l) => s + (l.road.rank > 1 ? l.len : 0), 0), n = Math.round(Math.min(most, Math.max(total, Math.min(3, open / 700))));
    if (!n) return;
    const sum: number[] = [];
    wish.reduce((a, b, i) => (sum[i] = a + b), 0);
    for (let i = 0, tries = 0, seed = 1000; i < n && tries < n * 6; tries++) {
      const r = hash(tries, 77) * sum[sum.length - 1], l = lanes[sum.findIndex((v) => v >= r)], s = 4 + hash(tries, 78) * Math.max(0.1, l.len - 9);
      const k = l.bus && hash(tries, 80) < 0.05 ? { kind: 'bus' as CarKind, colour: [0xe9e9e6, 0x2a5a94, 0xb3261e, 0x3f7d52][Math.floor(hash(0, l.road.id % 3) * 4)] } : pick(seed), [len, wid] = SIZE[k.kind] ?? SIZE.sedan;
      if (k.kind === 'bus' && !l.bus) { seed++; continue; }
      if (this.on[l.id].some((c) => Math.abs(c.s - s) < (c.len + len) / 2 + 5)) continue;
      const c: Car = { id: i, kind: k.kind, colour: k.colour, len, wid, seed: seed++, keen: 0.88 + hash(i, 79) * 0.24, lane: l, turn: null, prev: [], plan: [], sure: 0, held: [], s, v: 0, brake: 0, came: 0, wait: 0, stuck: false, patience: 0,
        x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oyaw: 0 };
      c.v = l.v[Math.min(l.n - 1, Math.floor(s / l.step))] * 0.6;
      this.on[l.id].push(c);
      this.on[l.id].sort((a, b) => b.s - a.s);
      this.cars.push(c);
      this.place(c);
      c.ox = c.x; c.oz = c.z; c.oyaw = c.yaw;
      i++;
    }
  }

  private roll(): number { return hash(this.rolls++, 4242); }

  /** Which way next: mostly on, mostly along the bigger road, never into a lane there is no way out of. */
  private choose(c: Car, l: Lane): Turn | null {
    if (l.node.gate) return null;
    let sum = 0;
    const w = (t: Turn): number => {
      if (!t.to.driven) return 0;
      const bus = c.kind === 'bus' && !t.to.bus ? 0.0001 : 1;
      return (FLOW[t.to.road.c] ?? 1) * (t.hand === 0 ? 2.2 : t.hand < 0 ? 1 : 0.7) * bus * (this.room(t.to) < c.len + 3 && t.to.stop > c.len + 1.4 ? 0.1 : 1) + 1e-6;
    };
    for (const t of l.turns) sum += w(t);
    let r = this.roll() * sum;
    for (const t of l.turns) { r -= w(t); if (w(t) > 0 && r <= 0) return t; }
    return null;
  }

  /** Think at least n turns ahead, as far as the map goes. */
  private think(c: Car, n: number): void {
    while (c.plan.length < n) {
      const t = this.choose(c, c.plan.length ? c.plan[c.plan.length - 1].to : c.turn ? c.turn.to : c.lane);
      if (!t) return;
      c.plan.push(t);
    }
  }

  /** Room left at the start of a lane, less what is already on its way there. */
  private room(l: Lane): number {
    const q = this.on[l.id], c = q[q.length - 1];
    return (c ? c.s - c.len / 2 : l.node.gate ? 99 : l.stop + 1.9) - this.pending[l.id];
  }

  private weight(t: Turn): number {
    return t.node.signal ? (t.hand > 0 ? 0 : 1) : t.from.road.rank * 2 + (t.hand > 0 ? 0 : 1);
  }

  private lamp(l: Lane, time: number): 0 | 1 | 2 {
    const n = l.node;
    return n.signal ? lampsAt(n.signal, n.arms.find((x) => x.road === l.road && x.end === (l.dir ? 0 : 1))!.phase, time) : 0;
  }

  /** The crossings a turn drives over. */
  private over(t: Turn): (Cross | null)[] {
    const n = t.node, a = n.arms.find((x) => x.road === t.from.road && x.end === (t.from.dir ? 0 : 1)), b = n.arms.find((x) => x.road === t.to.road && x.end === (t.to.dir ? 1 : 0));
    return [a?.cross ?? null, b?.cross ?? null];
  }

  /** Try for the next turn, and with it as many as it takes to reach a lane long enough to stand in. */
  private ask(c: Car, left: number, time: number): void {
    let n = c.sure;
    c.stuck = false;
    for (;;) {
      this.think(c, n + 1);
      const t = c.plan[n];
      if (!t) return;
      const lamp = n > c.sure ? 0 : this.lamp(t.from, time); // too short a piece to stop in belongs to the lights before it
      if (lamp === 2 || (lamp === 1 && left > (c.v * c.v) / 7)) { c.stuck = true; return; }
      for (const x of this.over(t)) if (x && c.wait > x.patience) x.patience = c.wait;
      for (const x of this.over(t)) if (x && ((x.on && x.patience < 25) || (!t.node.signal && x.want && x.patience < 9))) { c.stuck = true; return; }
      if (!this.free(c, t, time)) { return; }
      n++;
      if (t.to.stop > c.len + 1.4 || t.to.node.gate) {
        if (this.room(t.to) < c.len + 2.9) { c.stuck = true; return; }
        break;
      }
      // whoever stands in that short piece needs the next junction before this car may have it
      const q = this.on[t.to.id], o = q[q.length - 1];
      if (o && !o.sure) { c.stuck = true; return; }
      if (n > c.sure + 4) break;
    }
    for (; c.sure < n; c.sure++) {
      const t = c.plan[c.sure];
      c.held.push({ turn: t, till: Infinity });
      this.holds[t.node.id].push({ car: c, turn: t });
      this.pending[t.to.id] += c.len + 1.9;
      for (const x of this.over(t)) if (x) { x.cars++; x.patience = 0; }
    }
  }

  /** Is the way through the junction clear of other cars, and is it this one's go? */
  private free(c: Car, t: Turn, time: number): boolean {
    const n = t.node;
    for (const h of this.holds[n.id]) if (h.car !== c && h.turn.from !== t.from && t.clash.has(h.turn.id)) return false;
    // whoever has waited longest at the line goes next; failing that, whoever has the right of way
    const mine = this.weight(t);
    for (const l of n.into) {
      if (l === t.from) continue;
      const f = this.on[l.id][0];
      if (!f || f.sure || !f.plan.length || f.stuck || !t.clash.has(f.plan[0].id) || this.lamp(l, time)) continue;
      if (f.wait > 7 && f.wait > c.wait + 1) return false;
      if (c.wait < 11 && this.weight(f.plan[0]) > mine && (l.stop - f.s - f.len / 2) / Math.max(f.v, 1.5) < 3.6) return false;
    }
    return true;
  }

  /** Speed after a step: free road, a leader `gap` metres off at speed u, never harder than a driver would. */
  private follow(c: Car, want: number, gap: number, u: number): number {
    const free = c.v <= want ? 1.9 * (1 - (c.v / Math.max(want, 0.1)) ** 4) : Math.max(-3.2, (want - c.v) / 0.5);
    let a = free;
    if (gap < 90) {
      const s = 1.9 + Math.max(0, c.v * 1.15 + (c.v * (c.v - u)) / (2 * Math.sqrt(1.9 * COMFORT)));
      a = Math.min(free, 1.9 * (1 - (c.v / Math.max(want, 0.1)) ** 4 - (s / Math.max(gap, 0.05)) ** 2));
      a = Math.min(a, free);
    }
    a = Math.max(-7.5, a);
    c.brake = a < -0.7 || c.v < 0.15 ? 1 : 0;
    return Math.max(0, c.v + a * DT);
  }

  step(time: number): void {
    for (const c of this.cars) { c.ox = c.x; c.oz = c.z; c.oyaw = c.yaw; }
    for (const l of this.roads.lanes) {
      const q = this.on[l.id];
      for (let i = 0; i < q.length; i++) this.drive(q[i], i ? q[i - 1] : null, time);
    }
    for (const c of this.cars) if (c.turn) this.drive(c, null, time);
    for (const c of this.cars) {
      while (c.turn ? c.s >= c.turn.len : c.s >= c.lane.len) {
        if (c.turn) {
          const t = c.turn, h = c.held.find((x) => x.turn === t)!;
          c.s -= t.len; c.turn = null; c.lane = t.to; c.prev = [t, ...c.prev.slice(0, 2)]; c.wait = 0;
          h.till = c.came - c.s + c.len / 2 + 1;
          this.on[t.to.id].push(c);
          this.pending[t.to.id] -= c.len + 1.9;
        } else if (c.sure) {
          const q = this.on[c.lane.id];
          q.splice(q.indexOf(c), 1);
          c.s -= c.lane.len; c.turn = c.plan.shift()!; c.prev = [c.lane, ...c.prev.slice(0, 2)]; c.sure--;
        } else break;
      }
      while (c.held.length && c.came > c.held[0].till) this.clear(c);
      if (!c.turn && c.lane.node.gate && c.s > c.lane.len + 8) {
        const q = this.on[c.lane.id];
        if (q[0] !== c) continue;
        q.shift();
        while (c.held.length) this.clear(c);
        this.outside.push({ car: c, till: time + 2 + this.roll() * 12 });
        c.s = -1e6;
      }
    }
    this.enter(time);
    for (const c of this.cars) if (c.s > -1e5) this.place(c);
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

  private drive(c: Car, ahead: Car | null, time: number): void {
    const p: Path = c.turn ?? c.lane, half = c.len / 2;
    let want = c.turn ? c.turn.v : c.lane.v[Math.max(0, Math.min(c.lane.n - 1, Math.round(c.s / c.lane.step)))], gap = 1e9, u = 0, line = 1e9;
    want *= c.keen;
    const see = (g: number, v: number): void => { if (g < gap) { gap = g; u = v; } };
    const reach = 14 + half + c.v * 1.6 + (c.v * c.v) / (2 * COMFORT);
    this.think(c, c.sure + 1);
    if (ahead) see(ahead.s - c.s - (ahead.len + c.len) / 2, ahead.v);
    if (c.turn) for (const h of this.holds[c.turn.node.id]) if (h.car !== c && h.turn.from === c.turn.from) {
      const o = this.gone(h);
      if (o > c.s || (o === c.s && h.car.id < c.id)) see(o - c.s - (h.car.len + c.len) / 2, h.car.v);
    }
    // look along the way it will go: whoever is in front, the next bend, the next line it may not cross yet
    let far = p.len - c.s, l: Lane = c.turn ? c.turn.to : c.lane, i = 0, first = !ahead;
    if (c.turn) {
      const o = this.on[l.id][this.on[l.id].length - 1];
      if (o) { see(far + o.s - (o.len + c.len) / 2, o.v); first = false; }
      want = Math.min(want, Math.sqrt((l.v[0] * c.keen) ** 2 + 3.6 * far));
      far += l.len;
    }
    while (far < reach) {
      const t = c.plan[i];
      if (!t) break;
      want = Math.min(want, Math.sqrt(t.v ** 2 + 3.6 * Math.max(0, far)));
      // whoever left this lane last is still in front, tail and all
      for (const h of this.holds[t.node.id]) if (h.car !== c && h.turn.from === t.from) { const o = this.gone(h); if (o >= 0) see(far + o - (h.car.len + c.len) / 2, h.car.v); }
      if (i >= c.sure) {
        line = far - l.len + l.stop - half;
        const pace = t.node.signal || t.node.arms.length < 3 ? 1e9 : t.node.arms.some((a) => a.road.rank > l.road.rank) ? 2.5 : t.clash.size ? 7 + c.v * 0.4 : 1e9;
        const queue = this.on[l.id][0], mine = first || (l === c.lane && t.node.signal !== null && queue !== c && queue?.sure > 0 && this.on[l.id][1] === c);
        if (mine && line < Math.min(pace, (c.v * c.v) / (2 * COMFORT) + 7 + c.v * 0.6)) this.ask(c, line, time);
        if (i >= c.sure) { see(line + 1.4, 0); break; } // drivers pull right up to a line, unlike to a bumper
      }
      for (const h of this.holds[t.node.id]) if (h.car !== c) {
        if (h.turn.from !== t.from && h.car.turn === h.turn && h.turn.to === t.to && !h.turn.clash.has(t.id)) see(far + t.len - (h.turn.len - h.car.s) - (h.car.len + c.len) / 2, h.car.v);
      }
      far += t.len;
      l = t.to;
      const o = this.on[l.id][this.on[l.id].length - 1];
      if (o && o !== c) { see(far + o.s - (o.len + c.len) / 2, o.v); first = false; }
      far += l.len;
      i++;
    }
    c.wait = line < 5 && c.v < 0.6 ? c.wait + DT : 0;
    // nobody sits behind a jam for ever when there is another way
    if (c.stuck && c.wait > 0 && Math.floor(c.wait / 6) !== Math.floor((c.wait - DT) / 6)) c.plan.length = c.sure;
    if (c.wait && c.plan[c.sure]) for (const x of this.over(c.plan[c.sure])) if (x) x.patience = Math.max(x.patience, c.wait);
    if (!c.turn) for (const x of c.lane.crosses) {
      const g = x.s - 2.4 - c.s - half;
      if (g < -0.4 || !(x.cross.on || (x.cross.want && x.cross.patience < 8)) || g < (c.v * c.v) / 9 - 0.3) continue;
      see(g + 1, 0);
      if (c.v < 0.4) x.cross.patience += DT;
      break;
    }
    // somebody in the road is somebody to stop for, though not for ever
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), ahead_ = half + 2 + (c.v * c.v) / 5;
    let foot = false;
    if (c.patience >= 0) this.feet.near(c.x + fx * (half + 3), c.z + fz * (half + 3), 5, (o) => {
      if (!o.v || (o.walk?.deck ?? false) !== aloft(c)) return;
      const ex = o.x - c.x, ez = o.z - c.z, f = ex * fx + ez * fz, h = Math.abs(ez * fx - ex * fz);
      if (f > half - 0.6 && f < ahead_ && h < c.wid / 2 + 0.3) { see(f - half - 0.4, 0); foot = true; }
    });
    if (c.patience < 0) c.patience = Math.min(0, c.patience + DT);
    else if (foot && c.v < 0.5 && (c.patience += DT) > 3) c.patience = -5;
    else if (!foot) c.patience = Math.max(0, c.patience - DT);
    c.v = this.follow(c, want, gap, u);
    // nobody rolls over a line that is not theirs
    const d = Math.min(c.v * DT, Math.max(0, line));
    c.s += d;
    c.came += d;
  }

  /** Cars that drove off the edge of the map come back somewhere else on it. */
  private enter(time: number): void {
    if (!this.outside.length || !this.entries.length) return;
    this.outside = this.outside.filter((o) => {
      if (time < o.till) return true;
      let sum = 0;
      for (const l of this.entries) sum += FLOW[l.road.c] ?? 1;
      let r = this.roll() * sum, l = this.entries[0];
      for (const e of this.entries) { r -= FLOW[e.road.c] ?? 1; if (r <= 0) { l = e; break; } }
      if (this.room(l) < o.car.len + 9) return true;
      const c = o.car;
      if (c.kind === 'bus' && !l.bus) return true;
      c.lane = l; c.s = -c.len / 2 - 1; c.v = l.v[0] * 0.8; c.prev = []; c.turn = null; c.wait = 0; c.plan = []; c.sure = 0;
      this.on[l.id].push(c);
      this.place(c);
      c.ox = c.x; c.oz = c.z; c.oyaw = c.yaw;
      return false;
    });
  }

  /** A car lies between its two axles, each on its own piece of the way. */
  private place(c: Car): void {
    const b = c.len * 0.29, p: Path = c.turn ?? c.lane;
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
        if (!next) break;
        s -= q.len; q = next; on = !on;
      }
      along(q, s, out);
    };
    at(c.s + b, this.f);
    at(c.s - b, this.r);
    c.x = (this.f.x + this.r.x) / 2;
    c.z = (this.f.z + this.r.z) / 2;
    c.yaw = Math.atan2(this.f.x - this.r.x, this.f.z - this.r.z);
  }

  /** Is a car anywhere about to come over this crossing? For those that no lane keeps an eye on. */
  near(c: Cross): boolean {
    along(c.road.line, c.s, this.f);
    const { x, z } = this.f;
    for (const o of this.cars) {
      const ex = x - o.x, ez = z - o.z, d = Math.hypot(ex, ez);
      if (d < 4 + c.road.w / 2 ? o.v > 0.3 : d < 6 + c.road.w / 2 + o.v * 2.2 && o.v > 1 && ex * Math.sin(o.yaw) + ez * Math.cos(o.yaw) > d * 0.7) return true;
    }
    return false;
  }

  /** Is a car on this lane about to be, or standing, where people cross at s? */
  threat(l: Lane, s: number): boolean {
    for (const c of this.on[l.id]) {
      const d = s - c.s, h = c.len / 2 + 1.6;
      if (d > -h && d < h - 0.4) return true;
      if (d > 0 && c.v > 0.5 && d < h + (c.v * c.v) / 5 + c.v * 0.8) return true;
    }
    return false;
  }
}
