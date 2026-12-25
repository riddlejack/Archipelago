// The people of a place and what they are doing there: sitting outside cafes, on the beach, at the market, up the path.
// The builder says who, where and how many (folk.ts); here parties are made up from seeds, and each frame those near
// enough to see are put where the clock says they are.
import * as THREE from 'three/webgpu';
import { crowdOf, type FolkDoc, type Doing, type SpotDoc, type Weather } from './folk';
import { Things } from './doings-gear';
import { Cast, Hands, live, rest, type Party, type Role } from './doings-cast';
import { games } from './doings-games';
import { settle, type Ctx } from './doings-lay';
import { travel } from './doings-lines';
import type { Site } from './doings-site';
import type { Trimmings } from './trimmings';
import type { Life } from './walkers';
import type { People, PersonAt } from './people';
import type { Doable } from './person-gait';
import { hash } from './roads';
import { byHour } from './traffic';

/** how far parties are drawn */
const REACH = 250;
/** metres the eye may go before everybody is gone through again, and faster than which nobody goes */
const SLACK = 12, FAST = 10;
/** What share of those who do this go on with it in the rain; of all else a tenth. Who goes away does so where nobody sees it (`rain`). */
const STAY: Partial<Record<Doing, number>> = { steps: 0.12, guard: 1, stall: 0.8, market: 0.6, queue: 0.75, wait: 0.6, cafe: 0, look: 0.35, talk: 0.25, stroll: 0.35, promenade: 0.25, photo: 0.3, football: 0.4, jog: 0.5, hike: 0.5, climb: 0.3, cycle: 0.4, ride: 0.6, fish: 0.6, surf: 1, pray: 0.6, camp: 0.3, farm: 0.6, herd: 1, ski: 1, skate: 0.5, dig: 0.5, bench: 0.04, sit: 0.04, play: 0.05, picnic: 0, sunbathe: 0, swim: 0.15, wade: 0.05, perform: 0.1 };

export interface Kept { party: Party; /** the spot they are of, and they are there once more than so many of its people are */ of: Crew; nth: number; here: boolean; /** out at this hour if it is dry; away when it rains, and whether they are now */ due: boolean; /** how much rain it takes to send them in: they go if this is no less than their spot's `stay` */ nerve: number; gone: boolean; /** there only while it rains */ dry?: boolean; /** how far off they are, less how far they spread */ d: number; /** a luck of their own, for who is drawn of a crowd too large for it */ luck: number; /** how high the ground is where they stay */ y: number; /** seconds before which they cannot have come into reach */ until: number; /** how they stand while nobody goes about */ still?: Still }
/** A party at a stand: the moment, where each is, and what those were at who would be on their way (nobody of them: nothing). */
interface Still { time: number; at: number[]; was: (Partial<PersonAt> | null)[]; any: boolean }

/** A spot with those who have been made up for it so far. */
interface Crew { spot: SpotDoc; key: number; table: number[]; /** how many there are to call on, and how many of them are here in the busiest hour of a day like this */ made: number; want: number; stay: number }

/** those who are on their way through a place, not busy at a spot in it */
const ABOUT = /^(stroll|promenade|jog|hike)$/;
/** what nobody does at a stand, and what goes on in the water or on a rock face, where nobody stands about instead */
const FAST_ONES = /^(jog|cycle|ride|skate|ski|surf|football|basketball|tennis)$/, AFLOAT = /^(swim|wade|paddle|row|climb)$/;
export class Doings {
  readonly group: THREE.Group;
  /** how many there can be, in the busiest hour of each doing, and how many there are now */
  size = 0;
  here = 0;
  readonly all: Kept[] = [];
  private readonly near: Kept[] = [];
  /** those within reach of where the eye was when they were last gone through, and when and with how wide a view that was */
  private some: Kept[] = [];
  private readonly from = { x: Infinity, z: 0, t: 0, far: 0 };
  private readonly things = new Things();
  private readonly hands: Hands;
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();

  private readonly crews: Crew[] = [];
  /** those of whom there must be more than have been made up yet */
  private readonly short: Crew[] = [];
  private readonly ctx: Ctx;
  private now: number;

  constructor(readonly folk: FolkDoc, people: People, private readonly site: Site, cc: string, sun: number, hour: number) {
    this.group = this.things.group;
    this.hands = new Hands(people, this.things);
    this.now = hour;
    this.ctx = { site, people, things: this.things, folk, cc, sun };
    // whoever needs a particular place comes first, and those who go about step round them
    const rank = (d: string): number => (/^(bench|guard|photo|steps)$/.test(d) ? 0 : /^(football|basketball|tennis|market)$/.test(d) ? 1 : /^(stroll|play|swim|wade|paddle|surf|hike|jog|cycle|ride|promenade|climb|row|ski|skate)$/.test(d) ? 3 : 2);
    folk.spots.map((spot, i) => ({ spot, i })).sort((a, b) => rank(a.spot.do) - rank(b.spot.do) || a.i - b.i).forEach(({ spot, i }) => {
      const table = folk.hours[spot.hours] ?? folk.hours.street;
      if (!table) return;
      const w: Crew = { spot, key: i * 7919 + 17, table, made: 0, want: spot.n, stay: STAY[spot.do] ?? 0.1 };
      this.crews.push(w);
    });
  }

  /** Make them all up, spot by spot; it can be put down at every `yield` (breath.ts). */
  *gather(): Generator<void, void> {
    for (const w of this.crews) if (w.spot.n > 0) { this.make(w, w.spot.n); yield; }
    this.hour(this.now);
  }

  /** Make up `n` more for a spot. */
  private make(w: Crew, n: number): void {
    const spot = { ...w.spot, n }, key = w.key + (w.made ? 3571 : 0), c = spot.road ? { ...this.ctx, site: this.site.inRoad() } : this.ctx, parties = [...settle(c, spot, key), ...games(c, spot, key), ...travel(c, spot, key)];
    let at = w.made;
    parties.forEach((party, k) => {
      const m = party.people.length;
      this.all.push({ party, of: w, nth: at + m * hash(k, key), here: false, due: false, nerve: hash(k, key + 3), gone: false, d: 0, luck: Math.sqrt(hash(k, key + 2)), y: NaN, until: -Infinity });
      at += m;
      if (!party.find) for (const p of party.people) p.brace = this.footing(p);
    });
    this.size += at - w.made;
    // as many as were asked for, though there be no room for all: they are not to be asked for again
    w.made = Math.max(at, w.made + n);
  }

  /** Another day's weather: more or fewer sit outside, lie on the beach or skate. Those there were none of are made up spot by spot, one a frame unless `now`. */
  weather(w: Weather, now = false): void {
    this.short.length = 0;
    for (const c of this.crews) { c.want = crowdOf(c.spot, w, this.folk); if (c.want > c.made * 1.1 + 0.5 || (c.want > 0.05 && !c.made)) this.short.push(c); }
    this.ctx.folk = { ...this.folk, air: w.air };
    this.snowy = w.air.snow;
    while (now && this.short.length) this.more();
    this.hour(this.now);
  }
  /** Whether all are there who should be. */
  get settled(): boolean { return !this.short.length; }
  private more(): void { const c = this.short.shift(); if (c) this.make(c, c.want - c.made); }

  /** How somebody stands who stands on a slope: by which way it climbs as they face. */
  private footing(p: PersonAt): Doable | undefined {
    const e = 0.35, h = (x: number, z: number): number => this.site.height(p.x + x, p.z + z), gx = (h(e, 0) - h(-e, 0)) / (2 * e), gz = (h(0, e) - h(0, -e)) / (2 * e);
    if (gx * gx + gz * gz < 0.13 * 0.13) return undefined;
    const ahead = gx * Math.sin(p.yaw) + gz * Math.cos(p.yaw), left = gx * Math.cos(p.yaw) - gz * Math.sin(p.yaw);
    return Math.abs(ahead) > Math.abs(left) ? (ahead > 0 ? 'slopeUp' : 'slopeDown') : left > 0 ? 'slopeL' : 'slopeR';
  }

  /** What people do (Street.life): all go about who would, or some of them, or nobody. */
  life: Life = 'still';
  private stays(k: Kept): boolean {
    const { do: what } = k.of.spot;
    if (this.life === 'still' || this.life === 'none') return !FAST_ONES.test(what);
    return this.life === 'busy' || !k.party.find || !ABOUT.test(what) || hash(k.of.key + Math.round(k.nth * 97), 61) < 0.35;
  }
  /** Whoever would be on their way stands there instead, with whoever they are with; all others are as they were at that moment. Worked out once for it. */
  private rest(k: Kept, time: number): boolean {
    const { people } = k.party;
    let s = k.still;
    if (s?.time === time) { people.forEach((o, i) => { o.x = s!.at[i * 4]; o.y = s!.at[i * 4 + 1]; o.z = s!.at[i * 4 + 2]; o.yaw = s!.at[i * 4 + 3]; }); return s.any; }
    this.wake(k);
    k.party.move(time - 0.4);
    const x = people.map((o) => [o.x, o.z]);
    k.party.move(time);
    const goes = people.map((o, i) => !AFLOAT.test(k.of.spot.do) && ((o.speed || 0) > 0.1 || Math.hypot(o.x - x[i][0], o.z - x[i][1]) > 0.08)), l = people.filter((_, i) => goes[i]), cx = l.reduce((q, o) => q + o.x, 0) / (l.length || 1), cz = l.reduce((q, o) => q + o.z, 0) / (l.length || 1);
    s = k.still = { time, at: [], was: people.map((o, i) => (goes[i] ? { act: o.act, turn: o.turn, next: o.next, nextTurn: o.nextTurn, over: o.over, speed: o.speed, phase: o.phase } : null)), any: l.length > 0 };
    l.forEach((o, i) => {
      const own = (hash(o.seed, 504) - 0.5) * (l.length > 1 ? 0.8 : 2.4), says = l.length > 1 && i === o.seed % l.length;
      if (l.length > 1) o.yaw = Math.atan2(cx - o.x, cz - o.z) + own; else o.yaw += own;
      Object.assign(o, { act: k.of.spot.do === 'guard' ? 'behind' : rest(o.seed, l.length > 1, o.child), turn: undefined, next: says ? 'talk' : undefined, nextTurn: hash(o.seed, 505), over: says ? 0.9 : 0, speed: 0, phase: 0 });
    });
    for (const o of people) s.at.push(o.x, o.y, o.z, o.yaw);
    return s.any;
  }
  private wake(k: Kept): void {
    const s = k.still;
    if (!s) return;
    k.party.people.forEach((o, i) => { if (s.was[i]) Object.assign(o, s.was[i]); });
    k.still = undefined;
  }
  /** Move the clock: who is out follows the hour. */
  hour(h: number): void {
    this.now = h;
    this.here = 0;
    this.from.x = Infinity;
    for (const k of this.all) if ((k.here = (k.due = k.nth < k.of.want * byHour(k.of.table, h) && this.stays(k)) && !k.gone)) this.here += k.party.people.length;
  }

  private wet = false; private snowy = false; private hard = 0; private looked = 0;
  private readonly known = new Set<string>();
  /** It rains so hard now: most who sit about go in, and come out again after it. Nobody vanishes before one's eyes: they go while they are out of view or far off, one party
   *  after another; all of them at once only if it rains from one moment to the next. */
  rain(hard: number, time: number, camera: THREE.PerspectiveCamera, awnings: Trimmings['awnings']): void {
    if (this.short.length) { this.more(); this.hour(this.now); }
    const at_once = Math.abs(hard - this.hard) > 0.3 || time < 1;
    this.hard = hard;
    this.wet = hard > (this.wet ? 0.1 : 0.25);
    if (!at_once && time - this.looked < 1.5 && time >= this.looked) return;
    this.looked = time;
    if (this.wet && !this.snowy) this.shelter(camera.position, awnings);
    let all = 0, some = false;
    for (const k of this.all) {
      // snow sends in fewer than rain does
      const gone = k.dry ? !this.wet || this.snowy : this.wet && k.nerve >= (this.snowy ? 1 - (1 - k.of.stay) * 0.4 : k.of.stay);
      if (gone !== k.gone && (at_once || !this.watched(k, camera, time))) { k.gone = gone; k.here = k.due && !gone; some = true; }
      if (k.here) all += k.party.people.length;
    }
    if (some) { this.here = all; this.from.x = Infinity; }
  }
  /** Whether somebody would be seen to come or go: far off a few at a time do so all the same. */
  private watched(k: Kept, camera: THREE.PerspectiveCamera, time: number): boolean {
    const p = k.party, e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), d = Math.hypot(p.x - e.x, p.z - e.z) - p.r;
    if (d > REACH * zoom || (d > 60 * zoom && hash(Math.floor(time), k.nth * 977) < 0.12)) return false;
    this.ball.center.set(p.x, p.y ?? this.site.height(p.x, p.z), p.z); this.ball.radius = p.r + 3;
    return d < 4 || this.frustum.intersectsSphere(this.ball);
  }

  /** Under some of the awnings near by one, two or three wait for it to pass, their backs to the shop. */
  private shelter(e: THREE.Vector3, awnings: Trimmings['awnings']): void {
    const { site, folk } = this, table = folk.hours.street ?? Object.values(folk.hours)[0];
    if (!table) return;
    awnings(e.x, e.z, 110, (x, y, z, yaw, wide, deep) => {
      const name = `${Math.round(x * 4)}:${Math.round(z * 4)}`;
      if (this.known.has(name)) return;
      this.known.add(name);
      const key = 5300000 + Math.abs(Math.round(x * 37) * 131 + Math.round(z * 41)) % 900000, ox = Math.sin(yaw), oz = Math.cos(yaw), floor = site.height(x + ox * 0.5, z + oz * 0.5);
      if (hash(key, 1) > 0.5 || y - floor > 3.4 || y - floor < 1.6 || wide < 1.6) return;
      const cast = new Cast(folk.kin, { do: 'wait', n: 3, hours: 'street' } as FolkDoc['spots'][number]), l = cast.company(key, Math.min(3, Math.floor(wide / 0.75)), {}, 0.45), roles: Role[] = [];
      // beside the door, which is in the middle of most shops
      const side = hash(key, 2) < 0.5 ? -1 : 1, out = Math.min(0.5, deep * 0.5);
      l.forEach((p, i) => {
        const u = side * (wide / 2 - 0.4 - i * 0.62), px = x + Math.cos(yaw) * u + ox * (out + hash(key, 3 + i) * 0.12), pz = z - Math.sin(yaw) * u + oz * (out + hash(key, 3 + i) * 0.12);
        if (!site.free(px, pz, 0.24, 0.4)) return;
        p.x = px; p.z = pz; p.y = site.height(px, pz); p.yaw = yaw + (hash(key, 9 + i) - 0.5) * 0.5;
        roles.push({ p, seed: key + i, calm: p.child ? ['left', 'right', 'behind'] : ['crossed', 'pockets', 'phone', 'phone', 'left', 'clasped'], say: ['talk'] });
      });
      if (!roles.length) return;
      for (const { p } of roles) site.take(p.x, p.z, 0.3);
      const at = roles[0].p, party: Party = { x: at.x, z: at.z, r: 1.6, people: roles.map((r) => r.p), move: (t) => live(roles, t, 9, key) };
      this.all.push({ party, of: { spot: cast.spot, key, table, made: roles.length, want: 1, stay: 1 }, nth: hash(key, 4) * 0.8, here: false, due: true, nerve: 0, gone: true, dry: true, d: 0, luck: Math.sqrt(hash(key, 5)), y: NaN, until: -Infinity });
    });
  }

  /** Those near enough to be seen, by now. Which of them are drawn is for the street to say, which has its walkers to draw too. */
  about(camera: THREE.PerspectiveCamera, time: number): Kept[] {
    const { near } = this, e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), far = REACH * Math.max(1, zoom);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    near.length = 0;
    // whoever stays put is gone through again only when the eye has moved; whoever goes about, when they could have got here
    const f = this.from;
    if (Math.hypot(e.x - f.x, e.z - f.z) > SLACK || time < f.t || far > f.far) {
      f.x = e.x; f.z = e.z; f.t = time; f.far = far;
      this.some = this.all.filter((k) => { const p = k.party; k.until = -Infinity; return (k.here || (p.stays && !this.away(k.of))) && (p.find || Math.hypot(p.x - e.x, p.z - e.z) < far + p.r + SLACK); });
    }
    for (const k of this.some) {
      const p = k.party;
      if (p.find) { if (time < k.until) continue; p.find(time); }
      const dx = p.x - e.x, dz = p.z - e.z, most = far + p.r, q = dx * dx + dz * dz;
      if (q > most * most) { if (p.find) k.until = time + Math.max(0, Math.sqrt(q) - most - SLACK) / FAST; continue; }
      const d = Math.sqrt(q) - p.r;
      // out of view and too far off for a shadow to reach in
      if (d > 40) {
        if (p.find || k.y !== k.y) k.y = p.y ?? this.site.height(p.x, p.z);
        this.ball.center.set(p.x, k.y, p.z); this.ball.radius = p.r + 3;
        if (!this.frustum.intersectsSphere(this.ball)) continue;
      }
      k.d = d;
      near.push(k);
    }
    return near;
  }
  /** What a spot has standing about is taken in when it is the wrong time of year for it. */
  private away(w: Crew): boolean { return w.want < w.made * 0.06; }
  /** Put these where they are, add them to `out`, and draw what they have with them, and what stays there when nobody is. */
  show(camera: THREE.PerspectiveCamera, time: number, drawn: (k: Kept) => boolean, out: PersonAt[]): void {
    const { near, things, hands } = this;
    const still = this.life === 'still' || this.life === 'none';
    things.begin(camera);
    hands.time = time;
    for (const k of near) {
      const p = k.party;
      p.stays?.(time, hands);
      if (!k.here || !drawn(k)) continue;
      // (what those have in hand who would be on their way swings with their steps)
      if (still) { if (!this.rest(k, time)) p.show?.(time, hands); }
      else { this.wake(k); p.move(time); p.show?.(time, hands); }
      for (const q of p.people) out.push(q);
    }
    things.end();
  }
}
