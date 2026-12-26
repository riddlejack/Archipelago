// Going through a place on wheels: a bicycle, or whatever two wheels most people there ride, on its own streets and over its own
// hills. What it weighs, what the legs give and what the slope and the air take decide how fast it goes. Seen from the
// saddle or from behind; steered by keys, a finger or a gamepad, or left to find its own way along the streets.
import * as THREE from 'three/webgpu';
import { Horizon } from './horizon';
import type { App } from './app';
import type { Rig } from './controls';
import { hash, nearestOn, along, lampsAt, type At, type Lane, type Path, type Turn } from './roads';
import { GRAVEL, SAND } from './plant-ground';
import type { CarAt } from './cars';
import { SIZE } from './vehicles';
import type { Mount } from './street';
import { Cockpit } from './cockpit';
import type { Way, Errands } from './errands';
import type { Stories } from './stories';

const G = 9.81, D = Math.PI / 180, STEP = 1 / 120;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const turnOf = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const EMPTY: At = { x: 0, z: 0, dx: 0, dz: 0 };

/** What each does: kilos with whoever is on it; watts given, and flat out; the most push, m/s²; square metres of air it moves (Cd·A); how high the eyes are,
 *  and how far ahead of the middle; the least circle it turns in. */
const KINDS = {
  bicycle: { mass: 86, power: 330, sprint: 760, push: 2.3, air: 0.42, eye: 1.55, ahead: -0.05, circle: 2.1 },
  ebike: { mass: 98, power: 560, sprint: 900, push: 2.6, air: 0.45, eye: 1.55, ahead: -0.05, circle: 2.1 },
  scooter: { mass: 185, power: 5200, sprint: 7600, push: 3.2, air: 0.62, eye: 1.48, ahead: -0.10, circle: 2.4 },
  motorcycle: { mass: 230, power: 9000, sprint: 15000, push: 4.2, air: 0.66, eye: 1.50, ahead: -0.10, circle: 2.7 },
};
export type Kind = keyof typeof KINDS;

/** The two wheels people there go about on most, by what drives in its streets. */
export function usual(app: App): Kind {
  const b = app.doc.traffic?.bodies ?? {}, w = { bicycle: (b.bicycle ?? 0) + (b.cargo_bike ?? 0) + 0.02, ebike: b.ebike ?? 0, scooter: b.scooter ?? 0, motorcycle: (b.motorcycle ?? 0) * 0.8 };
  return (Object.keys(w) as Kind[]).reduce((a, k) => (w[k] > w[a] * 1.15 ? k : a), 'bicycle');
}

export class Ride {
  on = false;
  kind: Kind = 'bicycle';
  /** by itself along the streets: whoever wants to go faster or stop does so, and only steering takes it off them */
  led = false;
  /** Yours to steer, until you say otherwise: it does not fall in with a street again. */
  loose = false;
  /** stopped, to look about */
  private rest = false;
  /** seconds since it was last steered, and whether it went by itself before that */
  private since = 0;
  private was = false;
  /** from the saddle; else from behind */
  own = true;
  v = 0;
  /** metres come so far */
  came = 0;
  /** what those on foot and the ear are told of it */
  brake = 0;
  pushed = 0;
  /** the street it is on, for whoever shows its name */
  street: string | null = null;
  x = 0; private y = 0; z = 0;
  /** radians as cars count them: 0 faces +z, toward +x */
  private yaw = 0;
  private lean = 0;
  private steer = 0;
  private slope = 0;
  /** looking aside, degrees, and seconds since the hand last did */
  private readonly look = { yaw: 0, pitch: 0, t: 9 };
  /** seconds since one got on: at first the eye is held level */
  private age = 0;
  private readonly back = new THREE.Vector3();
  private left = 0;
  private mount: Mount | null = null;
  private cockpit: Cockpit | null = null;
  /** the hour on the phone, as the page tells it */
  hour: () => number = () => 12;
  /** an errand's way, for the phone and for being taken along it */
  errands: Errands | null = null;
  stories: Stories | null = null;
  route: Way | null = null;
  /** the lane it is on */
  lane(): { lane: Lane; s: number } | null { return this.nearestLane(this.x, this.z, 40, this.yaw); }
  /** The lane one is on, and then the closest of the others: at most six. */
  lanes(): { lane: Lane; s: number }[] {
    const own = this.lane(), all = (this.app.street.roads?.lanes ?? []).filter((l) => l !== own?.lane && (l.ridden || l.use !== 'bus') && !l.pocket && l.len >= 6 && l.road.rank < 7).map((lane) => ({ lane, ...nearestOn(lane, this.x, this.z) })).filter((q) => q.d < 90).sort((a, b) => a.d - b.d);
    return [...(own ? [own] : []), ...all.slice(0, 5)];
  }
  private trunks: Map<number, number[]> | null = null;
  private bumped = 0;
  onBump: (hard: number) => void = () => {};
  /** it knows no way on by itself */
  onEnd: () => void = () => {};
  /** it has got off its street, or no further for a while: whoever listens has it put back (`again`) */
  onStray: () => void = () => {};

  constructor(private readonly app: App, private readonly rig: Rig) {}
  /** The ground has changed, or what stands on it. */
  forget(): void { this.broken.clear(); }

  /** Get on, near where the eye is: on the closest street, facing about the way one looks. */
  async start(kind: Kind = usual(this.app), led = false): Promise<boolean> {
    await this.app.all(); // (the street that stands there until then has no lanes)
    const { street } = this.app, p = this.rig.mode === 'air' ? this.rig.ahead() : this.rig.pos;
    this.kind = kind;
    this.mount = await street.mount(kind).catch(() => null);
    this.fit();
    // (from far out one comes back to the finished part)
    const r = this.app.doc.rings[0], u = clamp(p.x, r.cx - r.half + 20, r.cx + r.half - 20), w = clamp(p.z, r.cz - r.half + 20, r.cz + r.half - 20), out = Math.hypot(u - p.x, w - p.z) > 1;
    this.x = u; this.z = w; this.yaw = out ? Math.atan2(r.cx - u, r.cz - w) : Math.PI - this.rig.yaw * D;
    this.way = null;
    this.sight = this.facing(u, w, out ? street.upper(u, w) + 1.65 : p.y, this.yaw);
    const at = this.spot(u, w, led);
    if (!at) return false;
    this.x = at.x; this.z = at.z; this.yaw = at.yaw;
    this.roaming = null;
    this.lift = 0;
    const far = Math.hypot(at.x - p.x, at.z - p.z) > 25; // (how high the eye is says nothing of the ground there)
    const under = street.footing(this.x, this.z, p.y);
    // (whoever stood under a bridge gets on up in the street, and not on the deck below it)
    this.y = at.y !== undefined ? at.y : far || this.rig.mode === 'air' || street.deep(this.x, this.z, under) > 0.35 ? street.upper(this.x, this.z) : under;
    this.loose = this.rest = this.was = false;
    this.age = 0;
    this.v = this.came = this.lean = this.steer = this.left = this.often = this.dodged = 0;
    this.dodge = null;
    this.stray = { on: false, off: 0, came: 0, idle: 0 };
    this.look.yaw = this.look.pitch = 0;
    this.back.set(NaN, 0, 0);
    this.on = true;
    street.rider = this.mount;
    this.show(0);
    return true;
  }

  /** Where to get on: the street close by; else where one stands, or the nearest free ground; else the nearest street, however far (who stands by the
   *  canal of the Taj Mahal or in the stream under a waterfall has neither). Who is to be taken along must get somewhere from there. */
  private spot(x: number, z: number, led: boolean): { x: number; z: number; yaw: number; y?: number } | null {
    const near = this.kerb(x, z, 120);
    const { street, terrain } = this.app, first = this.app.doc.views?.[0];
    if (near && !(led && first && Math.hypot(near.x - x, near.z - z) > 40 && Math.hypot(first.x - x, first.z - z) < 250 && !this.kerb(first.x, first.z, 120))) return near;
    let to = this.sight!;
    // (with a wall right in front there is nowhere to go to over open ground)
    // (nor down a mountainside, where no road is)
    const h = (i: number, j: number): number => terrain.height(x + i, z + j), hill = Math.hypot(h(6, 0) - h(-6, 0), h(0, 6) - h(0, -6)) / 12;
    // (nor out of a walled garden to the road behind it: there it stays on the garden's paths)
    const paths = (x: number, z: number): boolean => Array.from({ length: 32 }, (_, i) => i * 2).some((r) => [0, 1, 2, 3, 4, 5, 6, 7].some((i) => this.laid(x + Math.sin(i * 0.785) * r, z + Math.cos(i * 0.785) * r)));
    const garden = hill < 0.15 && paths(x, z);
    // (and there it sets out from the place's first view, toward what one has come for)
    if (garden && led && first && Math.hypot(first.x - x, first.z - z) < 250 && paths(first.x, first.z)) {
      ({ x, z } = first);
      to = this.sight = this.facing(x, z, street.upper(x, z) + 1.65, Math.PI - first.yaw * D);
    }
    if (near && !garden) return near;
    const far = led && !garden && (to.d < 45 || hill > 0.15) ? this.kerb(x, z, 1500) : null;
    if (far) return far;
    let on: { x: number; z: number; yaw: number } | null = null;
    // (on a path rather than on the grass beside it)
    for (const path of [true, false]) for (let r = 0; r < (path ? 30 : 60); r += 3) for (let i = 0, n = Math.max(1, Math.round(r * 1.5)); i < n; i++) {
      const a = (i / n) * 2 * Math.PI, u = x + Math.sin(a) * r, v = z + Math.cos(a) * r;
      if ((path && !this.laid(u, v)) || !this.open(u, v, null) || (r && this.wood(u, v))) continue;
      const yaw = Math.atan2(to.x - u, to.z - v);
      on ??= { x: u, z: v, yaw };
      // (with a wheel down a bank it would not go)
      const y = street.footing(u, v, terrain.height(u, v)), level = (w: number): boolean => Math.abs(street.footing(u + Math.sin(w), v + Math.cos(w), y) - street.footing(u - Math.sin(w), v - Math.cos(w), y)) < 0.3;
      const o = (led ? [0, 0.2, -0.2, 0.4, -0.4, ...(to.d < 45 ? [0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2, -2, 2.4, -2.4, 2.8, -2.8, 3.1] : [])] : [0]).find((o) => level(yaw + o) && (!led || this.clear(u, v, y, yaw + o, false) > 25));
      if (o !== undefined) return { x: u, z: v, yaw: yaw + o };
    }
    return this.kerb(x, z, 1500) ?? on;
  }
  /** Not down in a hole, or in the slope of one: a survey may miss the piece of a street that lies on an arch (Chicago's behind its bridges). */
  private free(x: number, z: number, y: number): boolean {
    return [2, 5].every((d) => [0, 1, 2, 3].filter((k) => { const a = k * 1.571, h = this.app.street.footing(x + Math.sin(a) * d, z + Math.cos(a) * d, y); return Math.abs(h - y) > 0.35 * d; }).length < 2);
  }
  private readonly broken = new Map<Lane, boolean>();
  /** How high the street itself lies there: under a bridge the ground says something else. */
  private high(l: Lane, s: number): number { return this.app.street.roads!.level(l.road, l.r0 + (l.r1 - l.r0) * (s / l.len)); }

  /** Whether a street can be ridden from end to end: some have a step or a pit in them that nobody would ride down. */
  private torn(l: Lane): boolean {
    let is = this.broken.get(l);
    if (is === undefined) {
      const { street, doc } = this.app, r = doc.rings[0], off = this.edge(l);
      let y = NaN;
      const last: number[] = []; // (the last few metres: a street that climbs more than two in five goes over a heap the survey has where it runs under a bridge)
      is = false;
      for (let s = 0; s <= l.len && !is; s += 1) {
        const a = this.at(l, s, off);
        if (Math.abs(a.x - r.cx) > r.half - 3 || Math.abs(a.z - r.cz) > r.half - 3) { y = NaN; last.length = 0; continue; }
        const h = street.footing(a.x, a.z, Number.isNaN(y) ? this.high(l, s) + 0.3 : y);
        is = Math.abs(h - y) > 0.55 || (h < this.app.terrain.height(a.x, a.z) + 1.2 && street.deep(a.x, a.z, h) > 0.35) || !!street.slabs?.low(a.x, a.z, h) || (last.length > 3 && Math.abs(h - last[last.length - 4]) > 1.65);
        last.push(y = h);
      }
      this.broken.set(l, is);
    }
    return is;
  }

  /** How many metres of street one gets to from this one, counted up to 250: a stub behind a house is no place to begin. */
  private reach(l: Lane): number {
    const seen = new Set([l]);
    let sum = 0;
    for (const q of seen) { if ((sum += q.len) >= 250) break; for (const t of this.onward(q)) seen.add(t.to); }
    return sum;
  }
  /** On the closest street, and where that is shut just there the next free spot along it, before or behind. */
  private kerb(x: number, z: number, most: number): { x: number; z: number; yaw: number; y: number } | null {
    const { street } = this.app, l = this.nearestLane(x, z, most, this.yaw, false, (l) => (this.reach(l) < 250 ? 80 : 0));
    // (the street itself says how high it lies: where it goes out onto a bridge the ground is a deck lower)
    const high = (w: Lane, s: number, q: At): number => { const y = this.high(w, s), f = street.footing(q.x, q.z, y + 0.3); return Math.abs(f - y) < 1 ? f : y; };
    // (and nobody sets out in the dark under another one)
    const roof = (q: At, y: number): boolean => Math.max(street.upper(q.x, q.z), street.roads?.decks.height(q.x, q.z, true, 1e4) ?? -1e9) > y + 2;
    // (nor in a car or right behind one that is parked, if there is another spot)
    const car = (q: At, y: number): boolean => { return [0, 2, 4].some((d) => this.car(q.x + q.dx * d, q.z + q.dz * d, y)); };
    // (best with an open street before one: no car waiting there, and no lights to wait at oneself; past the crossing, if it is close by)
    if (l) {
      const spots: [Lane, number, number][] = [];
      for (let d = 0; d < 60; d += 3) for (const s of d ? [l.s + d, l.s - d] : [l.s]) if (s >= 0 && s <= l.lane.len) spots.push([l.lane, s, d]);
      // (at a big crossing the streets come in short pieces: on over a few of them)
      const next: [Lane, number][] = [[l.lane, l.lane.len - l.s]], seen = new Set([l.lane]);
      for (const [w, from] of next) for (const t of this.onward(w)) {
        const d = from + t.len + (t.hand ? 60 : 0);
        if (d > 130 || seen.has(t.to)) continue;
        seen.add(t.to);
        next.push([t.to, d + t.to.len]);
        for (let s = 6; s < 60 && s < t.to.len; s += 3) spots.push([t.to, s, d + s]);
      }
      const good = spots.filter((q) => q[2] < 130).sort((a, b) => a[2] - b[2]).find(([w, s]) => {
        const q = this.at(w, s, this.edge(w)), y = high(w, s, q);
        return (!w.node.signal || w.stop - s > 45) && w.len - s > 25 && !roof(q, y) && this.open(q.x, q.z, y) && this.free(q.x, q.z, y) && !car(q, y) && !this.queue(w, s);
      });
      if (good) { const q = this.at(good[0], good[1], this.edge(good[0])); return { x: q.x, z: q.z, yaw: Math.atan2(q.dx, q.dz), y: high(good[0], good[1], q) }; }
    }
    if (l) for (const [empty, light] of [[true, true], [false, true], [true, false], [false, false]]) for (let d = 0; d < Math.max(60, most / 3); d += 3) {
      const a = [l.s + d, l.s - d].filter((s) => s >= 0 && s <= l.lane.len).map((s) => { const q = { ...this.at(l.lane, s, this.edge(l.lane)) }; return { q, y: high(l.lane, s, q) }; }).find(({ q, y }) => !(light && roof(q, y)) && this.open(q.x, q.z, y) && this.free(q.x, q.z, y) && !(empty && car(q, y)));
      if (a) return { x: a.q.x, z: a.q.z, yaw: Math.atan2(a.q.dx, a.q.dz), y: a.y };
    }
    return null;
  }

  /** Whether a car stands in this lane, or crawls, within the next 40 m. */
  private queue(l: Lane, s: number): boolean {
    return this.app.street.passing.some((c) => { if (c.speed > 2) return false; const q = nearestOn(l, c.x, c.z); return q.d < 1.4 && q.s > s - 4 && q.s < s + 40 && Math.abs(c.y - this.high(l, q.s)) < 2; });
  }

  /** Whether one reads the phone on the bars. */
  get phone(): boolean { return this.own && !!this.mount?.placed; }

  /** A phone on the bars, where there are bars for one. */
  private fit(): void {
    this.cockpit?.hide();
    if (!this.mount || (this.kind !== 'bicycle' && this.kind !== 'ebike')) return;
    this.cockpit ??= new Cockpit(this.app);
    this.app.street.saddled(this.cockpit.mesh);
    this.mount.placed = this.cockpit.placed;
  }

  stop(): void {
    this.on = false;
    this.cockpit?.hide();
    this.app.street.rider = null;
    this.app.saddle = 0;
  }

  /** Back onto the nearest street, from wherever it has got to. */
  again(): boolean {
    const at = this.kerb(this.x, this.z, 1500);
    if (!at) return false;
    this.x = at.x; this.z = at.z; this.yaw = at.yaw;
    this.y = at.y;
    this.v = this.lean = this.steer = this.left = this.still = this.dodged = 0;
    this.way = this.dodge = this.roaming = this.pass = null;
    this.stray = { on: false, off: 0, came: this.came, idle: 0 };
    this.back.set(NaN, 0, 0);
    this.show(0);
    return true;
  }

  /** Where the eye will be once on it, to fly there. */
  get pose(): { position: [number, number, number]; yaw: number; pitch: number; roll: number; vfov: number } {
    this.eye(0);
    return { position: this.rig.pos.toArray() as [number, number, number], yaw: this.rig.yaw, pitch: this.rig.pitch, roll: 0, vfov: this.rig.fov };
  }

  /** Where it is, how it goes and which way, so that another world can take it up from here. `aside`: metres to the right of the middle of
   *  the lane it is on, for no two worlds have a street in the same place to the metre; null off the road. */
  get state(): { x: number; y: number; z: number; yaw: number; v: number; kind: Kind; led: boolean; own: boolean; lean: number; came: number; aside: number | null } {
    const { x, y, z, yaw, v, kind, led, own, lean, came } = this, l = this.nearestLane(x, z, 6, yaw), a = l && this.at(l.lane, l.s, 0);
    return { x, y, z, yaw, v, kind, led, own, lean, came, aside: a ? (z - a.z) * a.dx - (x - a.x) * a.dz : null };
  }
  async resume(s: Ride['state']): Promise<void> {
    this.kind = s.kind;
    await this.app.all();
    this.mount = await this.app.street.mount(s.kind).catch(() => null);
    this.fit();
    Object.assign(this, { x: s.x, z: s.z, yaw: s.yaw, v: s.v, led: s.led, own: s.own, lean: s.lean, came: s.came });
    const l = s.aside === null ? null : this.nearestLane(s.x, s.z, 16, s.yaw), a = l && this.at(l.lane, l.s, s.aside!);
    if (a) { this.x = a.x; this.z = a.z; this.yaw += turnOf(Math.atan2(a.dx, a.dz) - s.yaw) * 0.5; }
    this.y = this.app.street.footing(this.x, this.z, s.y);
    this.way = null;
    this.back.set(NaN, 0, 0);
    this.on = true;
    this.app.street.rider = this.mount;
    this.show(0);
  }

  // ---------------------------------------------------------------- hands

  private hands(): { go: number; stop: number; turn: number; fast: boolean } {
    const k = (...c: string[]): number => (c.some((q) => this.rig.held(q)) ? 1 : 0), T = this.rig.thumb;
    const o = { go: k('KeyW', 'ArrowUp'), stop: k('KeyS', 'ArrowDown'), turn: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), fast: !!k('ShiftLeft', 'ShiftRight') };
    // two fingers or the wheel push it on, or brake
    if (this.rig.shove > 0.2) o.go = 1; else if (this.rig.shove < -0.2) o.stop = 1;
    if (T.x || T.y) {
      o.turn = clamp(Math.sign(T.x) * Math.max(0, Math.abs(T.x) - 0.12) * 1.15, -1, 1);
      if (T.y < -0.35) o.stop = 1; else { o.go = clamp(T.y * 1.5, 0, 1); o.fast = T.y > 0.9; }
    }
    for (const g of navigator.getGamepads?.() ?? []) if (g?.connected) {
      const s = g.axes[0] ?? 0;
      if (Math.abs(s) > 0.12) o.turn = clamp(s * Math.abs(s) * 1.1, -1, 1);
      o.go = Math.max(o.go, g.buttons[7]?.value ?? 0); o.stop = Math.max(o.stop, g.buttons[6]?.value ?? 0);
      o.fast ||= !!g.buttons[0]?.pressed;
      if (Math.abs(g.axes[2] ?? 0) + Math.abs(g.axes[3] ?? 0) > 0.2) { this.look.yaw = g.axes[2] * 110; this.look.pitch = -g.axes[3] * 40; this.look.t = 0; }
    }
    return o;
  }

  /** The head turned aside by the hand, degrees. */
  glance(dyaw: number, dpitch: number): void {
    if (Math.abs(dyaw) + Math.abs(dpitch) < 1e-3) return;
    this.look.yaw = clamp(this.look.yaw + dyaw, -170, 170);
    this.look.pitch = clamp(this.look.pitch + dpitch, -55, 60);
    this.look.t = 0;
  }

  // ---------------------------------------------------------------- each frame

  update(dt: number): void {
    if (!this.on) return;
    const h = this.hands();
    if (this.led) {
      if (h.stop) this.rest = true; else if (h.go) this.rest = false;
      if (Math.abs(h.turn) > 0.3) { this.led = this.rest = false; this.was = true; this.since = 0; }
    } else {
      // round the corner, and it follows the street again
      this.since = Math.abs(h.turn) > 0.05 || h.stop ? 0 : this.since + dt;
      if (h.stop) this.was = false; // (who brakes wants to stand; who was steered against a tree wants to get on)
      if (!this.loose && this.since > 0.8 && (h.go || this.was)) {
        const l = this.nearestLane(this.x, this.z, 7, this.yaw), a = l && along(l.lane, l.s, EMPTY);
        // (steered onto a lawn it does not roll on across it either, but back to the street; nor does it stay with its wheel at a shop window)
        if ((a && Math.cos(turnOf(Math.atan2(a.dx, a.dz) - this.yaw)) > 0.5) || (!l && !this.laid(this.x, this.z) && this.track) || (this.since > 1.5 && Math.abs(this.v) < 0.5 && this.track)) { this.led = true; this.way = null; }
      }
    }
    // (steered at a car it stops two steps behind it, not with one's face at its window; and is on its street again as soon as the hand lets go)
    if (!this.led && !this.loose && this.v > -0.1) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), far = Math.min(6, 2 + (this.v * this.v) / 7), at = [0.8, 1.4, 2, 2.8, 3.6, 4.6, 6].find((d) => d <= far + 0.8 && this.car(this.x + fx * d, this.z + fz * d, this.y));
      if (at !== undefined) {
        h.go = 0; h.stop = Math.max(h.stop, this.v > 0.1 ? 1 : 0);
        if (this.since > 0.6 && this.v < 0.3 && this.track) { this.led = true; this.since = 0; this.onStray(); return; }
      }
    }
    if (this.led) this.lead(h, dt, h.go > 0); else this.roaming = this.sight = null;
    this.left = Math.min(0.12, this.left + dt);
    while (this.left >= STEP) { this.left -= STEP; this.step(h); }
    this.bumped = Math.max(0, this.bumped - dt);
    this.look.t += dt;
    // eyes back on the road once it goes and the hand has let go
    if (this.look.t > (this.v > 1.2 ? 1.1 : 1e9)) { const k = Math.exp(-dt * 2.6); this.look.yaw *= k; this.look.pitch *= k; }
    this.show(dt);
  }

  private step(h: { go: number; stop: number; turn: number; fast: boolean }): void {
    const K = KINDS[this.kind], { street } = this.app, v = this.v;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    // the hill under it, over its own length
    const rise = (street.footing(this.x + fx * 0.9, this.z + fz * 0.9, this.y) - street.footing(this.x - fx * 0.9, this.z - fz * 0.9, this.y)) / 1.8;
    this.slope += (clamp(rise, -0.45, 0.45) - this.slope) * 0.10;
    const down = Math.sin(Math.atan(this.slope)) * G, roll = this.surface === 'asphalt' ? 0.007 : this.surface === 'stone' ? 0.013 : 0.03;
    let a = 0;
    if (h.go && !h.stop) a += Math.min(K.push, ((h.fast ? K.sprint : K.power) * h.go) / (K.mass * Math.max(0.8, v)));
    a -= (0.5 * 1.2 * K.air * v * Math.abs(v)) / K.mass + down;
    const drag = roll * G + (h.go || this.kind === 'bicycle' || this.kind === 'ebike' ? 0 : 0.5) + h.stop * 5.6 + (this.surface === 'earth' ? Math.max(0, v - 5) * 3 : 0); // (over stones and roots nobody goes faster than a runner)
    this.brake = v > 0.4 ? h.stop : 0;
    this.pushed = h.go;
    let n = v + a * STEP;
    n = n > 0 ? Math.max(0, n - drag * STEP) : Math.min(0, n + (drag + 2.5) * STEP); // backward it does not run away
    // from a standstill, walked back
    if (h.stop && v <= 0.02 && !this.led) n = Math.max(-1.1, v - 1.6 * STEP);
    else if (!h.go && !h.stop && Math.abs(n) < 0.05 && Math.abs(this.slope) < 0.012 || (Math.abs(n) < 0.12 && !h.go && this.led)) n = 0;
    else if (!h.go && !h.stop && v === 0 && Math.abs(this.slope) < 0.05) n = 0; // a foot on the road holds it
    this.v = Math.min(n, 24);
    // the faster, the less it can be turned: what a tyre holds
    this.steer += (h.turn - this.steer) * (1 - Math.exp(-STEP * (Math.abs(h.turn) > 0.02 ? 5.5 : 8)));
    const s = Math.abs(this.v), rate = this.steer * Math.min(s / K.circle, 4.9 / Math.max(1, s)) * Math.sign(this.v || 1);
    this.lean += (Math.atan((rate * this.v) / G) - this.lean) * (1 - Math.exp(-STEP * 9));
    this.yaw -= rate * STEP;
    this.move(this.v * STEP);
  }

  /** Go so far ahead; round what stands in the way if it is met at a slant, and else not at all. */
  private move(d: number): void {
    if (!d) return;
    const sign = Math.sign(d), at = (yaw: number): boolean => { const fx = Math.sin(yaw) * sign, fz = Math.cos(yaw) * sign; return this.open(this.x + fx * (Math.abs(d) + 0.8), this.z + fz * (Math.abs(d) + 0.8), this.y) && !this.steep(fx, fz); };
    let yaw = this.yaw;
    if (!at(yaw)) {
      const side = this.steer <= 0 ? 1 : -1;
      let free = 0;
      for (const t of [0.12, 0.25, 0.42, 0.62, 0.85, 1.1]) { for (const q of [side, -side]) if (at(this.yaw + t * q)) { free = t * q; break; } if (free) break; }
      if (this.bumped <= 0 && Math.abs(this.v) > 1.5) this.onBump(Math.min(1, (Math.abs(this.v) / 9) * (free ? Math.abs(free) : 1.2)));
      this.bumped = 0.35;
      if (!free) { this.v *= -0.12; return; }
      yaw = this.yaw + free * 0.5;
      this.v *= 1 - 0.09 * Math.abs(free);
      this.yaw += free * 0.10;
      if (!at(yaw)) yaw = this.yaw + free;
    }
    this.x += Math.sin(yaw) * d; this.z += Math.cos(yaw) * d;
    this.came += d;
    const y = this.app.street.footing(this.x, this.z, this.y);
    // wheels follow the ground, over a kerb in no more than their own radius
    this.y += (y - this.y) * (1 - Math.exp(-(Math.abs(d) * 9 + STEP * 6)));
  }

  /** Too steep ahead: more than one metre in four beside the streets (the bank of a ramp, the heap a survey has under a bridge), more than two in five on one. */
  private steep(fx: number, fz: number): boolean {
    const { street } = this.app, here = street.footing(this.x, this.z, this.y), up = street.footing(this.x + fx * 1.8, this.z + fz * 1.8, here) - here;
    return up > 0.75 || (up > 0.45 && !street.roads?.lanes.some((l) => l.road.rank < 7 && nearestOn(l, this.x, this.z).d < 4 && !this.torn(l)));
  }

  /** Can it stand here: no wall, trunk, car, water, railing or drop? */
  private open(x: number, z: number, by: number | null): boolean {
    const { street, water, terrain, doc } = this.app, r = doc.rings[0];
    if (Math.abs(x - r.cx) > r.half - 3 || Math.abs(z - r.cz) > r.half - 3) return false;
    const y = by === null ? street.upper(x, z) : street.footing(x, z, by), up = y > terrain.height(x, z) + 1.2;
    if (by !== null && (y - by > 0.6 || by - y > 1.3)) return false;
    if (street.slabs?.low(x, z, y, true)) return false;
    // (a map's pond can spill over the street beside it: a lane is dry)
    if (!up && (street.plan?.solid(x, z) || (water?.near0?.wet(x, z) && (water.deep(x, z, y) > 0.35 || !street.roads?.lanes.some((l) => nearestOn(l, x, z).d < 4))))) return false;
    if (by === null) return true;
    // (what people sit at stands where it likes on a lawn or a square; a road is kept for traffic)
    if (!up && (this.wood(x, z) || !street.clear(x, z, 0.45) || (!street.isRoad(terrain.classAt(x, z)) && street.set(x, z, 0.45)))) return false;
    return !this.car(x, z, y);
  }

  /** Does a trunk stand here? */
  wood(x: number, z: number, room = 0.3): boolean {
    if (!this.trunks) {
      this.trunks = new Map();
      const d = this.app.trees?.data, r = this.app.doc.rings[0];
      if (d) for (let i = 0; i < d.length; i += 12) if (d[i + 3] > 2.2 && Math.abs(d[i] - r.cx) < r.half && Math.abs(d[i + 2] - r.cz) < r.half) { const k = Math.floor(d[i] / 4) * 65536 + Math.floor(d[i + 2] / 4), l = this.trunks.get(k), w = clamp(d[i + 3] * 0.022, 0.12, 0.7); if (l) l.push(d[i], d[i + 2], w); else this.trunks.set(k, [d[i], d[i + 2], w]); }
    }
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = this.trunks.get((Math.floor(x / 4) + i) * 65536 + Math.floor(z / 4) + j); if (l) for (let k = 0; k < l.length; k += 3) if ((l[k] - x) ** 2 + (l[k + 1] - z) ** 2 < (l[k + 2] + room) ** 2) return true; }
    return false;
  }

  /** Is a car here? */
  car(x: number, z: number, y: number): boolean {
    const hit = (c: CarAt): boolean => {
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz > 90 || Math.abs(c.y - y) > 2.5) return false;
      const [len, wid] = SIZE[c.kind] ?? SIZE.sedan, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
      return Math.abs(dx * s + dz * k) < len / 2 + 0.15 && Math.abs(dx * k - dz * s) < wid / 2 + 0.28;
    };
    return this.app.street.parked.some(hit) || this.app.street.passing.some(hit);
  }

  /** what is under the wheels */
  get surface(): 'asphalt' | 'stone' | 'earth' {
    const c = this.app.terrain.classAt(this.x, this.z);
    return this.app.street.isRoad(c) ? 'asphalt' : this.app.street.isPaved(c) ? 'stone' : 'earth';
  }

  // ---------------------------------------------------------------- the eye

  private show(dt: number): void {
    const m = this.mount;
    if (m) {
      const c = m.car;
      c.x = c.ox = this.x; c.z = c.oz = this.z; c.yaw = c.oyaw = this.yaw; c.y = this.y; c.v = Math.abs(this.v); c.came = this.came + c.v * 0.1;
      c.lean = c.olean = this.lean; c.brake = this.brake ? 1 : 0;
      const down = clamp(1 - Math.abs(this.v) / 1.1, 0, 1);
      c.odown = c.down += (down - c.down) * (1 - Math.exp(-dt * 7));
      m.at.x = this.x; m.at.y = this.y; m.at.z = this.z; m.at.yaw = this.yaw; m.at.pitch = Math.atan(this.slope); m.at.roll = 0;
    }
    this.eye(dt);
    const near = this.app.street.roads?.find;
    let best = 12;
    if (near) near.near(this.x, this.z, 12, (q) => { const d = Math.hypot(q.x - this.x, q.z - this.z); if (d < best && q.road.name && q.road.rank < 7 && Math.abs(this.app.street.roads!.level(q.road, q.s) - this.y) < 3) { best = d; this.street = q.road.name; } });
    if (best >= 12) this.street = null;
    if (this.mount?.placed) this.cockpit?.tell({ x: this.x, z: this.z, yaw: this.yaw, v: this.v, street: this.street, miles: /^(US|GB|LR|MM)$/i.test(this.app.doc.place.cc ?? ''), hour: this.hour(), errand: this.errands?.told ?? null, stories: this.stories }, this.app.clock);
  }

  private eye(dt: number): void {
    const K = KINDS[this.kind], r = this.rig, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), yaw = 180 - this.yaw / D, tilt = Math.atan(this.slope) / D, s = Math.abs(this.v);
    const fov = 66 + 8 * clamp((s - 5) / 14, 0, 1);
    this.app.saddle = this.own && r.mode === 'ride' ? 1 : 0; // of oneself one sees arms and legs
    r.fov += (fov - r.fov) * (dt ? 1 - Math.exp(-dt * 2) : 1);
    if (this.own) {
      // the head stays more upright than the wheels, looks into the bend, and is carried along by the slope
      const out = Math.sin(this.lean) * K.eye * 0.85, ahead = K.ahead - Math.sin(tilt * D) * K.eye * (tilt < 0 ? 0.9 : 0.25); // (the frame tips with the hill, and whoever sits on it goes along: downhill nearly all of the way, or one looks at one's own arms from behind)
      r.pos.set(this.x + fx * ahead - fz * out, this.y + K.eye * Math.cos(this.lean) * Math.cos(tilt * D) + this.slope * K.ahead + (this.kind === 'bicycle' || this.kind === 'ebike' ? 0.006 * Math.sin((this.came / 4.6) * 4 * Math.PI) * clamp(this.pushed, 0, 1) : 0), this.z + fz * ahead + fx * out);
      r.yaw = yaw + this.look.yaw + this.steer * clamp(s / 3, 0, 1) * 9;
      const top = this.sight?.top;
      if (top) { const up = Math.atan2(top[1] - r.pos.y, Math.hypot(top[0] - this.x, top[2] - this.z)) / D; this.lift += (clamp(up - r.fov * 0.42 + 17, 0, 36) - this.lift) * (dt ? 1 - Math.exp(-dt * 1.2) : 0); }
      else if (s > 1) this.lift *= Math.exp(-dt * 1.5); // (whoever has stopped there goes on looking)
      r.pitch = clamp(tilt * (tilt < 0 ? 0.5 : 0.8) - 17 + this.lift + this.look.pitch, -80, 75);
      r.roll = (this.lean / D) * 0.42 * clamp((this.age += dt) / 3 - 0.5, 0, 1);
      return;
    }
    // from behind, on a spring; round corners it cuts inside, and it does not go through walls
    const want = new THREE.Vector3(this.x, this.y + 1.45, this.z), a = this.yaw - this.look.yaw * D, up = clamp(12 - this.look.pitch - tilt * 0.5, -4, 70) * D;
    let far = 4.6 + s * 0.09;
    const dx = -Math.sin(a) * Math.cos(up), dy = Math.sin(up), dz = -Math.cos(a) * Math.cos(up);
    for (let d = 0.8; d < far; d += 0.3) if (this.app.street.plan?.solid(want.x + dx * (d + 0.35), want.z + dz * (d + 0.35))) { far = d; break; }
    const to = new THREE.Vector3(want.x + dx * far, want.y + dy * far, want.z + dz * far);
    to.y = Math.max(to.y, this.app.street.footing(to.x, to.z, to.y) + 0.5);
    if (Number.isNaN(this.back.x)) this.back.copy(to);
    else { this.back.x += this.v * fx * dt; this.back.z += this.v * fz * dt; this.back.lerp(to, 1 - Math.exp(-dt * 6)); }
    r.pos.copy(this.back);
    const ex = want.x + fx * 1.5 - r.pos.x, ey = want.y - 0.1 - r.pos.y, ez = want.z + fz * 1.5 - r.pos.z;
    r.yaw = Math.atan2(ex, -ez) / D; r.pitch = Math.atan2(ey, Math.hypot(ex, ez)) / D; r.roll = (this.lean / D) * 0.12;
  }

  // ---------------------------------------------------------------- by itself

  /** the lane or the turn it follows, and how far along it is */
  private way: { p: Path; lane: Lane | null; turn: Turn | null; s: number; off: number } | null = null;
  private picks = 0;

  /** The lane nearest to a spot that runs about the way one faces, whatever two wheels may use. */
  private nearestLane(x: number, z: number, most: number, yaw: number, on = false, more: (l: Lane) => number = () => 0): { lane: Lane; s: number } | null {
    let best: { lane: Lane; s: number } | null = null, bd = most;
    for (const l of this.app.street.roads?.lanes ?? []) {
      if (!(l.ridden || l.use !== 'bus') || l.pocket || l.len < 6 || l.road.rank > 6) continue; // (nobody rides on a motorway)
      const q = nearestOn(l, x, z);
      if (q.d > bd) continue;
      const a = along(l, q.s, EMPTY), k = q.d + 9 * (1 - Math.cos(turnOf(Math.atan2(a.dx, a.dz) - yaw))) + (on && !this.onward(l).length && !this.home(l) ? 25 : 0) + (this.torn(l) ? 30 : 0) + more(l); // (`on`: rather one that goes somewhere)
      if (k < bd) { bd = k; best = { lane: l, s: q.s }; }
    }
    return best;
  }
  /** Where in a lane two wheels go: along the middle of their own strip, else a little to its outer side. */
  private edge(l: Lane): number { const k = this.app.street.roads!.left ? 0 : 1; return l.use === 'cycle' ? 0 : (k ? 1 : -1) * Math.max(0, l.room[k] - 1.0) * 0.6; }
  private at(p: Path, s: number, off: number): At { const a = along(p, clamp(s, 0, p.len), { x: 0, z: 0, dx: 0, dz: 0 }), { dx, dz } = a; a.x -= dz * off; a.z += dx * off; return a; }

  /** Whether one can be taken along from here: by a street, or over open ground. */
  get leads(): boolean { return !!this.track || this.bearing(this.x, this.z, this.y, this.yaw, this.yaw).run > 8; }
  private get track(): { lane: Lane; s: number } | null { return this.nearestLane(this.x, this.z, 60, this.yaw, true); }

  /** Made for wheels or feet, and be it of gravel. */
  private laid(x: number, z: number): boolean { const c = this.app.terrain.classAt(x, z); return c === GRAVEL || c === SAND || this.app.street.laid(x, z); }

  /** How far one could go straight on, up to 36 m: with room for the elbows, no steeper than legs can push, and nobody in the way close by. */
  private clear(x: number, z: number, y: number, yaw: number, people = true): number {
    const { street } = this.app, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const wide = !this.wood(x, z, 1.3); // (a trunk is thin, and what grows round it is in one's face)
    let most = 36, astray = 0;
    const path = !this.way && this.laid(x, z); // (who follows no street and is on a path stays on it)
    if (people) for (const p of street.about) {
      const ex = p.x - x, ez = p.z - z, f = ex * fx + ez * fz;
      if (f > 0.3 && f < 14 && Math.abs(ex * fz - ez * fx) < 1.0 && Math.abs(p.y - y) < 2) most = Math.min(most, Math.max(0, f - 1.2));
    }
    for (let d = 0.6; d <= most; d += 0.6) {
      const u = x + fx * d, v = z + fz * d;
      if (!this.open(u, v, y) || !this.open(u - fz * 0.6, v + fx * 0.6, y) || !this.open(u + fz * 0.6, v - fx * 0.6, y) || (wide && this.wood(u, v, 1.3))) return d - 0.6;
      const n = street.footing(u, v, y);
      if (n - y > 0.22 || y - n > 0.4) return d - 0.6;
      astray = path && !this.laid(u, v) ? astray + 0.6 : 0;
      if (astray > 1.5) return d - astray;
      y = n;
    }
    return most;
  }
  /** The best way over open ground for whoever wants to go toward `aim` and is turned to `yaw`: straight there if that is free. */
  private bearing(x: number, z: number, y: number, yaw: number, aim: number): { yaw: number; run: number } {
    let best = { yaw: aim, run: this.clear(x, z, y, aim) }, top = best.run - 3 * Math.abs(turnOf(aim - yaw));
    if (best.run < 30) for (const o of [0.12, -0.12, 0.26, -0.26, 0.45, -0.45, 0.7, -0.7, 1, -1]) {
      const run = this.clear(x, z, y, aim + o), k = run - 14 * Math.abs(o) - 3 * Math.abs(turnOf(aim + o - yaw));
      if (k > top) { top = k; best = { yaw: aim + o, run }; }
    }
    return best;
  }
  /** What one looks at from there: the first wall or hillside at the height of the eyes, `d` metres off, or nothing in particular far away; and the
   *  highest that is seen of it over that. */
  private facing(x: number, z: number, y: number, yaw: number): { x: number; z: number; d: number; top: [number, number, number] | null } {
    const { terrain, street } = this.app, fx = Math.sin(yaw), fz = Math.cos(yaw);
    let d = 12;
    while (d < 600 && terrain.height(x + fx * d, z + fz * d) < y + 1.6 + d * 0.05 && !street.plan?.solid(x + fx * d, z + fz * d)) d += 3;
    let top: [number, number, number] | null = null, steep = 0.05;
    const higher = (u: number, h: number, v: number): void => { const k = (h - y) / Math.max(20, Math.hypot(u - x, v - z)); if (k > steep) { steep = k; top = [u, h, v]; } };
    if (d < 600) {
      for (let e = d; e < d + 160; e += 3) for (const o of [0, -0.05, 0.05]) {
        const u = x + (fx - fz * o) * e, v = z + (fz + fx * o) * e;
        higher(u, Math.max(terrain.height(u, v), Horizon.roofs?.roughly(u, v) ?? -Infinity), v);
      }
    }
    return { x: x + fx * d, z: z + fz * d, d, top };
  }
  private sight: ReturnType<Ride['facing']> | null = null;
  /** degrees the head is lifted, over the look down at the road, to have the whole of what one rides toward in the picture */
  private lift = 0;
  /** The way one goes over open ground, looked for anew several times a second. */
  private roaming: { yaw: number; run: number; age: number; /** seconds it has stood */ idle: number; /** keeps to its bearing till it has ridden so far */ until: number; tries: number } | null = null;
  /** How far to turn from `aim` to come round what one stands before, if there is a way on from a few steps over there. */
  private aside(aim: number, to: { x: number; z: number }, people: boolean): number | undefined {
    return [0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.7, -2.7].find((o) => {
      if (this.clear(this.x, this.z, this.y, aim + o, people) < 4) return false;
      const u = this.x + Math.sin(aim + o) * 3.5, v = this.z + Math.cos(aim + o) * 3.5;
      return this.clear(u, v, this.app.street.footing(u, v, this.y), Math.atan2(to.x - u, to.z - v), false) > 9;
    });
  }
  private often = 0;
  /** Shut in before one has got anywhere: what lies the way that is free the farthest, a few times and no more. */
  private elsewhere(): ReturnType<Ride['facing']> | null {
    if (++this.often > 6) return null;
    let best: number | null = null, top = 12;
    for (let k = 0; k < 16; k++) { const a = this.yaw + (k * Math.PI) / 8, run = this.clear(this.x, this.z, this.y, a, false) - 3 * (1 - Math.cos(a - this.yaw)); if (run > top) { top = run; best = a; } }
    return best === null ? null : this.facing(this.x, this.z, this.y, best);
  }
  /** Where there is no street: toward what one was looking at, at an easy pace, round trees and people, until the ground ends. */
  private roam(h: { go: number; stop: number; turn: number }, dt: number, on: boolean): void {
    const w = (this.roaming ??= { yaw: this.yaw, run: 0, age: 0, idle: 0, until: 0, tries: 0 }), to = (this.sight ??= this.facing(this.x, this.z, this.y, this.yaw));
    const aim = Math.atan2(to.x - this.x, to.z - this.z), left = Math.hypot(to.x - this.x, to.z - this.z) - clamp(to.d * 0.25, 5, 40); // (stand back: a waterfall is nothing with one's nose in it)
    if (w.age-- <= 0 && this.came >= w.until) {
      Object.assign(w, this.bearing(this.x, this.z, this.y, this.yaw, aim), { age: 10 });
      if (w.run * Math.cos(w.yaw - aim) < 4) w.run = 0; // sideways along the wall one has come to is no way on
    }
    // shut in short of it, by a tree or by people who stay: a few metres aside, and on from there
    if (w.idle > 1.5 + 0.5 * w.tries && left > 6) {
      const o = this.aside(aim, to, true);
      w.tries++;
      w.until = 0;
      if (o !== undefined) Object.assign(w, { yaw: aim + o, run: 7, until: this.came + 3.5, idle: 0 });
    }
    const s = Math.max(1, Math.abs(this.v)), err = turnOf(w.yaw - this.yaw);
    // with a foot on the ground it is turned where it stands
    const spin = w.run > 0 && this.v < 0.6 && Math.abs(err) > 0.5;
    if (spin) this.yaw += clamp(err, -1.6 * dt, 1.6 * dt);
    h.turn = clamp((-err * 1.8) / Math.min(s / KINDS[this.kind].circle, 4.9 / s), -1, 1);
    const want = (this.rest ? 0 : on ? 1.5 : 1) * Math.min(4.4, Math.sqrt(2 * Math.max(0, Math.min(left, w.run - 2.5)))) * (spin ? 0 : Math.abs(err) > 0.5 ? 0.5 : 1);
    if (this.v < want - 0.15) h.go = clamp((want - this.v) * 0.9, 0.25, 1);
    else if (this.v > want + 0.5 || want < 0.2) h.stop = clamp((this.v - want) * 0.55 + (want < 0.2 ? 0.2 : 0), 0, 1);
    // there: on from the nearest street if there is one, else it is for the visitor to say
    w.idle = this.v < 0.15 && !spin && !this.rest ? w.idle + dt : 0;
    if (w.idle > 7 || (w.idle > 3 && (left <= 6 || (this.clear(this.x, this.z, this.y, aim, false) <= 4 && this.aside(aim, to, false) === undefined)))) { // (people go on their way sooner or later)
      const l = this.track, on = !l && left > 6 ? this.elsewhere() : null;
      this.roaming = this.sight = null;
      if (l) this.way = { p: l.lane, lane: l.lane, turn: null, s: l.s, off: this.edge(l.lane) }; else if (on) this.sight = on; else { this.led = false; this.onEnd(); }
    }
  }

  /** Steer along the streets: on at most junctions, round a corner now and then, back where the map ends; slower in bends, and behind whoever is ahead. */
  private lead(h: { go: number; stop: number; turn: number; fast: boolean }, dt: number, on: boolean): void {
    h.go = h.stop = h.turn = 0;
    if (this.lost(dt)) return this.onStray();
    if (this.dodge && this.sidestep(h, dt)) return;
    if (!this.way) {
      const l = this.roaming ? null : this.track;
      if (!l) return this.roam(h, dt, on);
      this.way = { p: l.lane, lane: l.lane, turn: null, s: l.s, off: this.edge(l.lane) };
    }
    let w = this.way;
    const q = nearestOn(w.p, this.x, this.z);
    if (q.s > w.s || this.gone.p !== w.p) this.gone = { p: w.p, came: this.came };
    w.s = Math.max(w.s, q.s);
    const then = this.after(w), round = !!w.lane && !!then?.lane; // (where the street just ends one begins to turn round before its end, or one circles about that for ever)
    if (w.s > w.p.len - (round ? Math.min(4, w.p.len / 2) : 0.6) || this.came - this.gone.came > 14) { // (or got no further in a whole circle)
      this.gone = { p: null, came: this.came };
      this.next();
      if (!this.way) return;
      w = this.way;
    }
    // a point ahead, carried over into whatever comes next
    const reach = 2.6 + Math.abs(this.v) * 0.75, spot = (d: number): At => {
      let s = w.s + d, p = w.p, off = w.off, n = this.after(w);
      for (let i = 0; i < 3 && s > p.len && n; i++) { s -= p.len; p = n.p; off = n.off; n = this.after(n); }
      return this.at(p, s, off + (this.pass?.lane === p ? this.pass.off : 0));
    };
    const a = spot(reach), fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    // a door's width clear of whatever is parked
    let left = 0, right = 0;
    for (const o of this.app.street.parked) {
      const ex = o.x - this.x, ez = o.z - this.z, f = ex * fx + ez * fz, side = ez * fx - ex * fz;
      if (f < -2 || f > 11 || Math.abs(side) > 4 || Math.abs(o.y - this.y) > 2) continue;
      const short = 1.35 - (Math.abs(side) - (SIZE[o.kind] ?? SIZE.sedan)[1] / 2);
      if (short > 0) { if (side > 0) left = Math.max(left, short); else right = Math.max(right, short); }
    }
    // (on a sidewalk, with a row of them between it and its lane, that kept it there: then through the next gap)
    const aside = q.d > 3 && w.lane ? 0 : clamp(right - left, -1.6, 1.6);
    a.x -= a.dz * aside; a.z += a.dx * aside;
    const err = turnOf(Math.atan2(a.x - this.x, a.z - this.z) - this.yaw), d = Math.hypot(a.x - this.x, a.z - this.z) || 1, rate = (2 * Math.abs(this.v) * Math.sin(err)) / d;
    const s = Math.max(1, Math.abs(this.v));
    h.turn = clamp(-rate / Math.min(s / KINDS[this.kind].circle, 4.9 / s), -1, 1);
    if (Math.abs(err) > 1.4) h.turn = -Math.sign(err);
    // how fast the bend ahead lets it go
    const b = spot(reach + 7), c = spot(reach + 12), bend = Math.abs(turnOf(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(a.dx, a.dz)));
    let want = Math.min(this.kind === 'scooter' || this.kind === 'motorcycle' ? 9.5 : 6.8, 9.5 / (0.6 + bend * 1.9)) * (on ? 1.4 : 1) * (Math.abs(err) > 0.5 ? 0.5 : 1);
    // round whoever stands in its lane, as cyclists do: on the side where there is room for it, until the last of them is behind
    const row = w.lane && this.want < 2.5 ? this.standing(w.lane, w.s) : 0;
    this.behind = row > 0 && this.v < 0.6 ? this.behind + dt : row > 0 ? this.behind : 0;
    if (row && !this.pass && this.behind > 1.2 && w.lane) { const l = w.lane, side = [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2].find((k) => this.beyond(l, w.s, w.off + k, Math.min(row + 5, l.len - w.s))); if (side !== undefined) { this.pass = { lane: l, off: side, idle: 0 }; this.behind = 0; } else this.behind = 0; }
    if (this.pass && (this.pass.lane !== w.lane || !this.standing(this.pass.lane, w.s - 5))) this.pass = null;
    let nose = false;
    for (const o of this.app.street.passing) {
      const ex = o.x - this.x, ez = o.z - this.z, f = ex * fx + ez * fz, side = Math.abs(ex * fz - ez * fx);
      if (f > 0 && f < 6.5 && side < 1.75 && this.v < 0.3 && o.speed < 0.5 && Math.cos(o.yaw - this.yaw) < 0 && Math.abs(o.y - this.y) < 2) nose = true;
      if (f > 0 && f < 7 + this.v * 1.6 && side < 1.75 && !(this.pass && o.speed < 0.3 && Math.cos(o.yaw - this.yaw) > 0) && Math.abs(o.y - this.y) < 2) want = Math.min(want, Math.max(0, (f - 4.6) * 0.9 + (Math.cos(o.yaw - this.yaw) > 0.4 ? o.speed * 0.8 : 0)));
    }
    // and it stops at a red light, as one does
    const n = w.lane?.node, g = n?.signal, arm = w.lane && n?.arms.find((q) => q.road === w.lane!.road && q.end === (w.lane!.dir ? 0 : 1));
    if (g && arm && lampsAt(g, arm.phase, this.app.clock) !== 0) { const to = w.lane!.stop - 0.6 - w.s; if (to > -1 && to < 5 + (this.v * this.v) / 5) want = Math.min(want, Math.sqrt(Math.max(0, to) * 4)); }
    // whoever waits for something is where it stops
    if (this.route && w.lane === this.route.lane) { const to = this.route.s - w.s; if (to > -4) want = Math.min(want, Math.sqrt(Math.max(0, to) * 3)); }
    if (this.pass) {
      // (between cars one goes slowly; from a standstill the wheel is turned toward the gap first, with a foot on the ground)
      want = Math.min(want, 3);
      const on = this.at(w.p, w.s, w.off + this.pass.off), shy = (on.z - this.z) * on.dx - (on.x - this.x) * on.dz;
      if (this.car(this.x + fx * 1.3, this.z + fz * 1.3, this.y)) {
        // (its corner is before the wheel: a step or two aside, and along the lane again)
        want = 0;
        const go = clamp(shy, -0.9 * dt, 0.9 * dt), u = this.x - on.dz * go, v = this.z + on.dx * go;
        if (Math.abs(shy) > 0.1 && this.v < 0.4 && this.open(u, v, this.y)) { this.x = u; this.z = v; }
        this.yaw += clamp(turnOf(Math.atan2(on.dx, on.dz) - this.yaw), -1.2 * dt, 1.2 * dt);
      } else if (this.v < 0.8 && Math.abs(err) > 0.1) this.yaw += clamp(err, -1.2 * dt, 1.2 * dt);
      if ((this.pass.idle = this.v < 0.3 ? this.pass.idle + dt : 0) > 5) { this.pass = null; this.behind = -8; }
    }
    if (this.rest) want = 0;
    this.want = want;
    this.nose = nose;
    if (this.v < want - 0.15) h.go = clamp((want - this.v) * 0.9, 0.25, 1);
    else if (this.v > want + 0.5 || want < 0.2) h.stop = clamp((this.v - want) * 0.55 + (want < 0.2 ? 0.2 : 0), 0, 1);
    // stuck against something for a while: begin again from the nearest street
    this.still = this.v < 0.15 && want > 0.5 ? this.still + dt : 0;
    if (this.came > this.past) this.dodged = 0;
    if (this.still > 1) {
      // something stands right before the wheel, a parked car mostly: turned with a foot on the ground, and past it
      const aim = Math.atan2(a.dx, a.dz), o = [0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, Math.PI].find((o) => this.clear(this.x, this.z, this.y, aim + o) > 3.5 && !this.against(aim, o));
      if (o !== undefined && ++this.dodged < 4) { this.still = 0; this.dodge = { yaw: aim + o, until: this.came + 3, left: 6 }; this.past = this.came + 12; return; }
    }
    if (this.still > 2.5) {
      this.still = this.dodged = 0;
      const l = w.lane, back = l?.road.lanes[l.dir ? 0 : 1]?.find((q) => q.use !== 'bus'), dead = [0.9, 1.8].some((d) => !this.open(this.x + fx * d, this.z + fz * d, this.y) && !this.car(this.x + fx * d, this.z + fz * d, this.y));
      this.way = null;
      if (l && dead) this.broken.set(l, true);
      // (a street that is broken off: round, and back the way one came)
      if (back && dead) { const s = nearestOn(back, this.x, this.z).s, on = along(back, s, { ...EMPTY }); this.yaw = Math.atan2(on.dx, on.dz); this.way = { p: back, lane: back, turn: null, s, off: this.edge(back) }; } else this.yaw += 0.7;
    }
  }
  /** whether it has been on its street, how long it has been off it, and how long it has got no further than `came` */
  private stray = { on: false, off: 0, came: 0, idle: 0 };
  /** Down a bank, behind a wall or on the sidewalk beyond a row of parked cars; or no further for 6 seconds though nothing ahead holds it, a red light least of all. */
  private lost(dt: number): boolean {
    const w = this.stray, d = this.way ? nearestOn(this.way.p, this.x, this.z).d : 0;
    if (!this.way || this.rest || this.route) { w.idle = w.off = 0; return false; }
    if (d < 4) w.on = true;
    w.off = !w.on || d < 3.2 ? 0 : w.off + dt * (d > 7 ? 1 : 0.4);
    if (this.came > w.came + 4) { w.came = this.came; w.idle = 0; } else if (this.nose) w.idle += 2 * dt; else if (this.want > 0.5) w.idle += dt;
    if (w.off < 1.5 && w.idle < 6) return false;
    this.stray = { on: false, off: 0, came: this.came, idle: 0 };
    return true;
  }
  private want = 0;
  /** nose to nose with a car that waits for it, as it waits for the car: neither would ever go on */
  private nose = false;
  private still = 0;
  private dodge: { yaw: number; until: number; left: number } | null = null;
  /** how often it has stepped aside without getting on */
  private dodged = 0;
  private past = 0;
  /** on its way past cars that stand in this lane: so many metres to their side */
  private pass: { lane: Lane; off: number; idle: number } | null = null;
  private behind = 0;
  /** How far ahead in the lane a car stands that goes the same way, up to 12 m; 0 for none. */
  private standing(l: Lane, s: number): number {
    let d = 0;
    for (const c of this.app.street.passing) if (c.speed < 0.3 && Math.abs(c.x - this.x) + Math.abs(c.z - this.z) < 30 && Math.abs(c.y - this.y) < 2) { const q = nearestOn(l, c.x, c.z); if (q.d < 1.6 && q.s > s && q.s < s + 12 && (!d || q.s - s < d)) d = q.s - s; }
    return d;
  }
  /** Whether one could ride on beside the lane, so far to its side. */
  private beyond(l: Lane, s: number, off: number, far: number): boolean {
    for (let d = 1.5; d <= far; d += 0.7) { const q = this.at(l, s + d, off); if (!this.open(q.x, q.z, this.y) || !(this.app.street.isRoad(this.app.terrain.classAt(q.x, q.z)) || this.y > this.app.terrain.height(q.x, q.z) + 1.2)) return false; } // (on a bridge the ground below is no road)
    const q = this.at(l, s + 2, off);
    return !this.app.street.passing.some((o) => { const ex = o.x - q.x, ez = o.z - q.z, f = ex * q.dx + ez * q.dz; return f > -12 && f < 25 && Math.abs(ex * q.dz - ez * q.dx) < 1.75 && (o.speed > 0.5 || Math.sin(o.yaw) * q.dx + Math.cos(o.yaw) * q.dz < 0) && Math.abs(o.y - this.y) < 2; });
  }
  /** Whether stepping aside by so much leads before a car that comes the other way. */
  private against(aim: number, by: number): boolean {
    const x = this.x + Math.sin(aim + by) * 3.5, z = this.z + Math.cos(aim + by) * 3.5, fx = Math.sin(aim), fz = Math.cos(aim);
    return this.app.street.passing.some((o) => { const ex = o.x - x, ez = o.z - z, f = ex * fx + ez * fz; return f > -3 && f < 25 && Math.abs(ex * fz - ez * fx) < 1.75 && Math.cos(o.yaw - aim) < 0 && Math.abs(o.y - this.y) < 2; });
  }
  /** A few metres the way that is free; whether it is still at it. */
  private sidestep(h: { go: number; stop: number; turn: number }, dt: number): boolean {
    const w = this.dodge!, err = turnOf(w.yaw - this.yaw);
    if (this.came >= w.until || (w.left -= dt) < 0 || this.rest) { this.dodge = null; return false; }
    if (Math.abs(err) > 0.12 && Math.abs(this.v) < 0.6) { this.yaw += clamp(err, -1.8 * dt, 1.8 * dt); h.stop = 0.3; return true; }
    h.turn = clamp(-err * 2, -1, 1);
    if (this.v < 1.8) h.go = 0.6; else h.stop = 0.2;
    return true;
  }
  /** the piece of the way it is on, and how far it had ridden when it last got further along it */
  private gone: { p: Path | null; came: number } = { p: null, came: 0 };

  private ahead: { of: object; to: { p: Path; lane: Lane | null; turn: Turn | null; s: number; off: number } | null } | null = null;
  /** Choose anew at the next junction; and where a way is laid down that begins in another lane, over into that one. */
  reroute(): void {
    this.ahead = null;
    const f = this.route?.from;
    if (f && this.led && this.way?.p !== f.lane) this.way = { p: f.lane, lane: f.lane, turn: null, s: f.s, off: this.edge(f.lane) };
  }
  /** Where one can go on to: streets that others use too, else whatever there is, sooner than up and down the same few houses. */
  private onward(l: Lane): Turn[] {
    const all = l.turns.filter((t) => t.to.use !== 'bus' && !t.to.pocket && t.to.road.rank < 7 && !this.torn(t.to)), used = all.filter((t) => t.to.ridden || t.to.driven);
    return used.length ? used : all;
  }
  /** The other side of the same street, to turn round into. */
  private home(l: Lane): Lane | undefined { return l.road.lanes[l.dir ? 0 : 1]?.find((q) => q.use !== 'bus' && !this.torn(q)); }
  /** What comes after a piece of the way; the same answer until it is taken. */
  private after(w: { p: Path; lane: Lane | null; turn: Turn | null }): { p: Path; lane: Lane | null; turn: Turn | null; s: number; off: number } | null {
    if (w.turn) return { p: w.turn.to, lane: w.turn.to, turn: null, s: 0, off: this.edge(w.turn.to) };
    if (this.ahead?.of === w.p) return this.ahead.to;
    const l = w.lane!, fit = this.onward(l);
    let sum = 0;
    const k = fit.map((t) => (t.hand === 0 ? 3.2 : 0.8) * (t.to.node.gate ? 0.05 : 1) * (0.4 + Math.min(1, t.to.len / 80)) * (t.to.use === 'cycle' ? 2.5 : 1) * (t.to.road.rank > 5 ? 0.1 : 1)).map((v) => (sum += v));
    const r = hash(this.picks, 611) * sum, t = l.turns.find((q) => this.route?.turns.has(q)) ?? fit[k.findIndex((v) => v >= r)], back = this.home(l);
    const to = t ? { p: t, lane: null, turn: t, s: 0, off: 0 } : back ? { p: back, lane: back, turn: null, s: 0, off: this.edge(back) } : null;
    this.ahead = { of: w.p, to };
    return to;
  }
  private next(): void {
    const n = this.after(this.way!);
    this.picks++;
    this.ahead = null;
    if (!n) { // a one-way street that ends: over to the nearest other one, or it is for the visitor to say
      const was = this.way!.lane, l = this.nearestLane(this.x, this.z, 60, this.yaw, true, (q) => (q === was ? 99 : 0));
      this.way = l && l.lane !== was ? { p: l.lane, lane: l.lane, turn: null, s: l.s, off: this.edge(l.lane) } : null;
      if (!this.way) { this.led = false; this.onEnd(); }
      return;
    }
    this.way = { ...n };
  }
}
