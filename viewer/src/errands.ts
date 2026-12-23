// Errands: something to bring to somebody a few streets away, in whatever place this is. The way there goes along the lanes that two wheels may
// use, one-way streets and all, and shows on the phone; whoever waits for it stands at the kerb and waves. Nobody has to hurry. Streets and their
// names are the real ones; who waits and for what is made up, and the receipt says so.
import type { App } from './app';
import type { PersonAt } from './people';
import { along, hash, type Lane, type Turn } from './roads';

/** What the ride has to do with one: the turns to take, and where to stop. */
export interface Way { from: { lane: Lane; s: number }; turns: Set<Turn>; lane: Lane; s: number; /** x, z of every bend from where it was worked out to the end */ line: number[]; len: number }
const THINGS = ['Flowers', 'Fresh bread', 'A birthday cake', 'A letter', 'Hot soup', 'A borrowed book', 'A jar of honey', 'The keys they forgot', 'A basket of fruit', 'Something wrapped up'];
const NEAR = 260, FAR = 900, HERE = 7;

export interface Rider { x: number; z: number; v: number; lane(): { lane: Lane; s: number } | null; /** and the others near by, the closest first */ lanes(): { lane: Lane; s: number }[]; route: Way | null; /** the way ahead has changed */ reroute(): void }

export class Errands {
  private way: Way | null = null;
  private who: PersonAt | null = null;
  private spot = { x: 0, z: 0 };
  private what = ''; private street = '';
  private began = 0; private length = 0; private lost = 0; private rest = -1;
  private last = '';
  done = 0;
  onSay: (text: string, ms: number) => void = () => {};
  onDone: () => void = () => {};

  constructor(private readonly app: App, private readonly rider: Rider) {}

  get on(): boolean { return this.way !== null || this.rest >= 0; }
  /** What the phone shows of it. */
  get told(): { line: number[]; x: number; z: number; left: number } | null {
    return this.way && { line: [this.rider.x, this.rider.z, ...this.way.line.slice(this.nearest().i + 2)], x: this.spot.x, z: this.spot.z, left: this.left() };
  }

  /** Off to somebody new; false where there is nowhere to go. */
  begin(miles: boolean): boolean {
    // a lane that ends with no way on, as at a square: then from the next one over; and in a small village somebody close by will do
    const near = this.rider.lanes();
    return [NEAR, 120].some((least) => near.some((from) => this.out(from, least, miles)));
  }
  private out(from: { lane: Lane; s: number }, least: number, miles: boolean): boolean {
    const roads = this.app.street.roads, r = this.app.doc.rings[0];
    if (!roads) return false;
    const { far, by } = this.spread(from, least < NEAR), inside = (x: number, z: number): boolean => Math.abs(x - r.cx) < r.half - 70 && Math.abs(z - r.cz) < r.half - 70;
    const picks: { lane: Lane; s: number; k: number }[] = [], n = this.done * 31 + Math.floor(this.app.clock * 7);
    for (const [lane, d] of far) {
      const s = lane.len * 0.55, a = along(lane, s, { x: 0, z: 0, dx: 0, dz: 0 });
      if (lane.len < 24 || !lane.road.name || lane.road.name === from.lane.road.name || lane.road.name === this.last || lane.road.rank > 4 || lane.use !== 'cars' || lane.pocket) continue;
      if (d + s < least || d + s > FAR || !inside(a.x, a.z)) continue;
      picks.push({ lane, s, k: hash(lane.id, n) });
    }
    picks.sort((a, b) => a.k - b.k);
    for (const p of picks.slice(0, 24)) {
      const kerb = this.kerb(p.lane, p.s);
      if (!kerb) continue;
      this.way = this.route(from, p, by);
      if (!this.way) continue;
      this.spot = kerb;
      this.rider.route = this.way;
      this.rider.reroute();
      this.street = this.last = p.lane.road.name!;
      this.what = THINGS[Math.floor(hash(p.lane.id, n + 5) * THINGS.length)];
      this.length = this.way.len; this.began = this.app.clock; this.lost = 0; this.rest = -1;
      this.who = { x: kerb.x, y: this.app.street.footing(kerb.x, kerb.z, this.app.terrain.height(kerb.x, kerb.z)), z: kerb.z, yaw: 0, speed: 0, phase: 0, seed: 5e6 + Math.floor(hash(p.lane.id, n + 9) * 1e6), child: false };
      this.app.street.guest = this.who;
      this.onSay(`${this.what} for somebody on ${this.street}, ${reach(this.length, miles)} away. Follow the blue line, or press G to be taken there`, 7000);
      return true;
    }
    return false;
  }

  end(): void { this.way = this.rider.route = null; this.rest = -1; this.who = this.app.street.guest = null; }

  update(dt: number, miles: boolean): void {
    if (this.rest >= 0) {
      if (this.who) this.wave('cheer');
      if ((this.rest -= dt) < 0 && !this.begin(miles)) { this.end(); this.onSay('That was all there is to bring round here', 4000); }
      return;
    }
    if (!this.way) return;
    const { rider, app } = this, d = Math.hypot(this.spot.x - rider.x, this.spot.z - rider.z), end = along(this.way.lane, this.way.s, { x: 0, z: 0, dx: 0, dz: 0 });
    this.wave(d < 90 ? 'wave' : null);
    if (Math.min(d, Math.hypot(end.x - rider.x, end.z - rider.z)) < HERE && Math.abs(rider.v) < 1.6) {
      const t = Math.round(app.clock - this.began);
      this.done++;
      this.way = rider.route = null;
      this.rest = 6;
      this.onDone();
      this.onSay(`Delivered in ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}. ${this.done === 1 ? 'The first one' : `${this.done} so far`}`, 5000);
      return;
    }
    // off the line for a while: another way from here
    this.lost = this.off() > 22 ? this.lost + dt : 0;
    if (this.lost < 1.2) return;
    this.lost = 0;
    for (const from of rider.lanes()) {
      const again = this.route(from, this.way, this.spread(from, true).by);
      if (!again) continue;
      this.way = rider.route = again;
      return rider.reroute();
    }
  }

  private wave(act: 'wave' | 'cheer' | null): void {
    const w = this.who!;
    w.yaw = Math.atan2(this.rider.x - w.x, this.rider.z - w.z);
    if (act) w.act = act; else delete w.act;
  }

  /** Where the pavement begins beside a lane, and somebody can stand; in a lane without one, on the verge. */
  private kerb(l: Lane, s: number): { x: number; z: number } | null {
    const { street, terrain, water } = this.app, left = street.roads!.left, side = left ? -1 : 1, a = along(l, s, { x: 0, z: 0, dx: 0, dz: 0 });
    let verge: { x: number; z: number } | null = null;
    for (let d = l.room[left ? 0 : 1] + 0.3; d < 9; d += 0.3) {
      const x = a.x - a.dz * d * side, z = a.z + a.dx * d * side;
      if (street.plan?.solid(x, z) || water?.near0?.wet(x, z)) return verge;
      if (street.isRoad(terrain.classAt(x, z))) continue;
      if (street.isPaved(terrain.classAt(x, z))) return { x: x - a.dz * 0.45 * side, z: z + a.dx * 0.45 * side };
      verge ??= { x, z };
    }
    return verge;
  }

  /** How far every lane's beginning is from here, and by which turn one comes to it: by lanes that lead round again, or `any`, as in a village with one road through. */
  private spread(from: { lane: Lane; s: number }, any = false): { far: Map<Lane, number>; by: Map<Lane, { of: Lane; turn: Turn }> } {
    const far = new Map<Lane, number>(), by = new Map<Lane, { of: Lane; turn: Turn }>(), open: { lane: Lane; d: number }[] = [{ lane: from.lane, d: -from.s }], shut = new Set<Lane>();
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (open[i].d < open[k].d) k = i;
      const { lane, d } = open[k];
      open[k] = open[open.length - 1]; open.pop();
      if (shut.has(lane) || d > FAR * 1.6) continue;
      shut.add(lane);
      for (const t of lane.turns) {
        const to = t.to;
        if (to.use === 'bus' || !(any || to.ridden || to.driven) || to.road.rank > 5) continue;
        const e = d + lane.len + t.len + (t.hand ? 4 : 0);
        if (e >= (far.get(to) ?? Infinity)) continue;
        far.set(to, e); by.set(to, { of: lane, turn: t });
        open.push({ lane: to, d: e });
      }
    }
    return { far, by };
  }

  private route(from: { lane: Lane; s: number }, to: { lane: Lane; s: number }, by: Map<Lane, { of: Lane; turn: Turn }>): Way | null {
    const back: { lane: Lane; turn: Turn }[] = [];
    if (to.lane !== from.lane || to.s < from.s) {
      let l = to.lane;
      do { const b = by.get(l); if (!b || back.length > 200) return null; back.push({ lane: l, turn: b.turn }); l = b.of; } while (l !== from.lane);
    }
    back.reverse();
    const line: number[] = [], at = { x: 0, z: 0, dx: 0, dz: 0 };
    let len = 0;
    const put = (p: Lane | Turn, a: number, b: number): void => { for (let s = a; ; s = Math.min(b, s + 4)) { along(p, s, at); line.push(at.x, at.z); if (s >= b) break; } len += Math.max(0, b - a); };
    put(from.lane, from.s, back.length ? from.lane.len : to.s);
    back.forEach((q, i) => { put(q.turn, 0, q.turn.len); put(q.lane, 0, i === back.length - 1 ? to.s : q.lane.len); });
    return { from, turns: new Set(back.map((q) => q.turn)), lane: to.lane, s: to.s, line, len };
  }

  /** Metres from the line, and to its end along it. */
  private off(): number { return this.nearest().d; }
  private left(): number {
    const { line } = this.way!, { i, d } = this.nearest();
    let m = d;
    for (let k = i; k + 3 < line.length; k += 2) m += Math.hypot(line[k + 2] - line[k], line[k + 3] - line[k + 1]);
    return m;
  }
  private nearest(): { i: number; d: number } {
    const { line } = this.way!, { x, z } = this.rider;
    let i = 0, d = Infinity;
    for (let k = 0; k < line.length; k += 2) { const q = Math.hypot(line[k] - x, line[k + 1] - z); if (q < d) { d = q; i = k; } }
    return { i, d };
  }
}

/** A distance as people there say it. */
export function reach(m: number, miles: boolean): string {
  if (miles) return m < 160 ? `${Math.max(10, Math.round((m * 3.281) / 50) * 50)} ft` : `${(m / 1609).toFixed(1)} mi`;
  return m < 1000 ? `${Math.max(5, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;
}
