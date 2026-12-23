// The sound of a place, worked out from what is in it: the cars that pass, the wind of that hour, the animals that live there, the waves as
// they break, the people, the bells. Nothing is recorded and nothing is fetched. Off until somebody asks for it.
import type { App } from './app';
import { sun } from './astro';
import { CarsHeard, type Ear, type Goer } from './sound-cars';
import { Desk, Loop, Shot, gainOf, type Spot } from './sound-desk';
import { mulberry } from './random';
import { hash } from './roads';
import { belled, choirs, hoots, owls, ready, says, singers, siren, towers, type Air, type Says, type Tower } from './sound-who';
import { byHour } from './traffic';
import { BIG } from './vehicles';
import type { WaterDoc } from './water';

export type Ground = 'asphalt' | 'stone' | 'earth' | 'grass' | 'gravel' | 'sand' | 'snow' | 'wood' | 'water';
export interface Ride { v: number; pedalling: number; kind: 'bicycle' | 'ebike' | 'scooter' | 'motorcycle'; brake: number; surface: 'asphalt' | 'stone' | 'earth' }

/** what each class of ground is to walk on (plant-ground.ts, roads.ts) */
const UNDER: Ground[] = ['earth', 'grass', 'earth', 'asphalt', 'stone', 'sand', 'stone', 'gravel', 'earth', 'snow', 'grass', 'gravel', 'stone', 'earth', 'gravel', 'earth', 'grass'];
/** seconds between two looks at what is near, and between two turns of the knobs */
const LOOK = 0.5, TURN = 0.03;
/** how loud all of it is let out */
const VOLUME = 0.55;
/** Westminster's four bells and the great one, against the bell of sound-town.ts; and what they play at each quarter */
const CHIME = [0.944, 0.841, 0.749, 0.561], TUNES = [[0, 1, 2, 3], [2, 0, 1, 3], [2, 1, 0, 2], [0, 2, 1, 3], [3, 1, 0, 2]], QUARTERS = [[1, 2, 3, 4], [0], [1, 2], [3, 4, 0]];
const TRADE = [0.1, 0.07, 0.05, 0.05, 0.08, 0.2, 0.5, 0.85, 1, 0.9, 0.85, 0.85, 0.9, 0.9, 0.9, 0.95, 1, 1, 0.95, 0.8, 0.6, 0.45, 0.32, 0.2];
const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));

interface Beast { name: string; says: Says; n: number; /** where they are, and how far they go round it */ at: { x: number; y: number; z: number; r: number }[]; bells: boolean }
interface Shore { x: number; y: number; z: number; sea: boolean; /** how fast it runs */ v: number; /** a little way out from it, where a wave still stands */ ox: number; oz: number }

export class Sound implements Ear {
  /** Set by whoever rides, each frame; null on foot. */
  ride: Ride | null = null;
  private asked = false;
  private desk: Desk | null = null;
  private L!: Record<'city' | 'wind' | 'leaves' | 'rain' | 'sea' | 'brook' | 'falls' | 'few' | 'many' | 'choir' | 'choir2' | 'cable' | 'roll' | 'whine' | 'ticks' | 'chain' | 'scrape', Loop>;
  private cars!: CarsHeard;
  private readonly shots: { s: Shot; wide: number }[] = [];
  private readonly later: { t: number; f: () => void }[] = [];
  private readonly r = mulberry(4711);
  /** a place to write in */
  private readonly q: Spot = { gain: 0, pan: 0, cut: 20000, send: 0 };
  // the ear: where, which way, how fast
  private x = 0; private y = 0; private z = 0; private fx = 0; private fz = -1; private vx = 0; private vz = 0; private pace = 0; private over = 2;
  private gone = 0; private looked = 9; private time = 0; private since = 0; private fresh = true;
  // what is near, as last looked
  private readonly air: Air;
  private hour = 12; private closed = 0; private town = 0; private roads = 0; private busy = 1; private blow = 3; private trees = 0; private near: number[] = []; private readonly wood = { x: 0, z: 0 };
  private readonly waves: { at: Shore | null; was: number; up: boolean; next: number }[] = [0, 1, 2].map(() => ({ at: null, was: 0, up: false, next: 0 }));
  private sea: Shore | null = null; private brook: Shore | null = null; private pool: Shore | null = null; private choir: { what: string; db: number; rate: number }[] = [];
  private shores: Shore[] = []; private beasts: Beast[] = []; private bells: Tower[] = []; private rails: [number, number, number][] = []; private cabled = false; private wants: [string, number][] = [];
  private rung = NaN; private set = NaN; private rest = 0; private foot = 0; private left = 1; private readonly own: Goer[] = []; private readonly lists: (readonly Goer[])[] = [];

  /** `desk`: somebody else's, for whoever renders this away from a page. */
  constructor(private readonly app: App, private readonly given: BaseAudioContext | null = null) {
    const { doc } = app;
    this.air = { lat: doc.anchor.lat, lon: doc.anchor.lon, cc: (doc.place.cc ?? '').toUpperCase(), month: 6, sun: 30, rising: true, warm: 15, wet: 0, wind: 3, wood: 0, grass: 0, pond: 1e9, town: 0 };
  }

  get on(): boolean { return this.asked; }

  /** Only from a click or a key: no page may make a noise before it is touched. */
  async start(): Promise<void> {
    this.asked = true;
    if (!this.desk) {
      this.desk = new Desk(this.given ?? new AudioContext({ latencyHint: 'balanced' }), !!this.given);
      this.survey(this.desk);
      if (!this.given) document.addEventListener('visibilitychange', () => { const c = this.desk!.ctx as AudioContext; if (document.hidden) void c.suspend(); else if (this.asked) void c.resume(); });
    }
    const { ctx, out } = this.desk;
    if ('resume' in ctx && !this.given) await (ctx as AudioContext).resume();
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(this.asked ? VOLUME : 0, ctx.currentTime, 0.5);
  }

  stop(): void {
    this.asked = false;
    const d = this.desk;
    if (!d) return;
    d.out.gain.cancelScheduledValues(d.ctx.currentTime);
    d.out.gain.setTargetAtTime(0, d.ctx.currentTime, 0.08);
    if (!this.given) setTimeout(() => { if (!this.asked) void (d.ctx as AudioContext).suspend(); }, 500);
  }

  /** What is heard, for a clip that is being taken; none while it is quiet. */
  track(): MediaStreamTrack | null {
    const d = this.desk;
    if (!this.asked || !d || this.given) return null;
    const to = (d.ctx as AudioContext).createMediaStreamDestination(), [t] = to.stream.getAudioTracks(), end = t.stop.bind(t);
    d.out.connect(to);
    t.stop = () => { end(); d.out.disconnect(to); };
    return t;
  }

  // ---------------------------------------------------------------- what there is to hear here

  private survey(desk: Desk): void {
    const { app } = this, { doc } = app, l = (what: string, seed = 1): Loop => new Loop(desk, what, seed);
    this.L = { city: l('city'), wind: l('wind'), leaves: l('leaves'), rain: l('rain'), sea: l('sea'), brook: l('babble'), falls: l('falls'), few: l('talk-few'), many: l('talk-many'), choir: l('crickets-field'), choir2: l('hoppers', 2), cable: l('cable'), roll: l('tyres', 2), whine: l('whine', 2), ticks: l('ticks-34'), chain: l('chain'), scrape: l('scrape') };
    this.cars = new CarsHeard(desk, this, this.air.cc + (doc.place.region ?? ''), doc.traffic?.year ?? new Date(doc.time.utc).getUTCFullYear(), (c) => { this.say('sigh', 66, c.x, c.y + 1, c.z); });
    this.bells = towers(doc);
    // the animals: those that found a place are heard from it, a small bird that found none sings from a tree
    for (const s of doc.life?.species ?? []) {
      const say = says(s.name, s.form);
      if (!say) continue;
      const at = app.life.roll.filter((q) => q.name === s.name).map((q) => ({ x: q.at[0], y: q.at[1] + s.size * 0.6, z: q.at[2], r: /foot|standing|afloat/.test(q.how) ? 2 : q.how === 'line' ? 70 : 18 }));
      if (!at.length && !(say.perch && s.plan === 'bird')) continue;
      this.beasts.push({ name: s.name, says: say, n: s.count, at, bells: belled(doc, s.name) });
      for (const c of new Set(say.call)) this.wants.push([c, 1]);
    }
    // where water meets land in the near ring
    const W = app.water.near0, ring = doc.rings[0], sea = (doc.water as WaterDoc | undefined)?.sea;
    if (W) for (let h = Math.max(5, ring.half / 90), z = ring.cz - ring.half + h; z < ring.cz + ring.half - h; z += h) for (let x = ring.cx - ring.half + h; x < ring.cx + ring.half - h; x += h) {
      if (!W.wet(x, z) || (W.wet(x + h, z) && W.wet(x, z + h) && W.wet(x - h, z) && W.wet(x, z - h))) continue;
      const y = app.water.top(x, z) ?? app.terrain.height(x, z);
      let ox = 0, oz = 0;
      for (let a = 0; a < 6.2; a += 0.785) if (W.wet(x + Math.cos(a) * 16, z + Math.sin(a) * 16)) { ox += Math.cos(a); oz += Math.sin(a); }
      const n = 13 / (Math.hypot(ox, oz) || 1);
      this.shores.push({ x, y, z, sea: !!sea && Math.abs(y - sea.level) < 0.8, v: W.speed(x, z), ox: x + ox * n, oz: z + oz * n });
    }
    // rails in the street, and San Francisco's rope under it
    this.cabled = /san francisco/i.test(`${doc.place.locality ?? ''} ${doc.place.county ?? ''}`);
    for (const s of doc.streets) if (this.cabled ? /^(powell|hyde|mason|california|jackson|washington) st/i.test(s.n ?? '') : s.x?.some((q) => q[2] === 'tram')) for (let i = 0; i + 2 < s.p.length; i += 3) this.rails.push([s.p[i], s.p[i + 1], s.p[i + 2]]);
    if (this.rails.length || doc.trams) this.wants.push([this.cabled ? 'bell-cable' : 'bell-tram', 1]);
    if (this.bells.length) this.wants.unshift(['bell', 1], ['bell', 2]);
    this.wants.push(['step-asphalt', 1], ['step-stone', 1], ['step-grass', 1], ['bell-cycle', 1]);
  }

  // ---------------------------------------------------------------- the ear

  /** How something at xyz is heard that makes so many decibels at ten metres. `wide`: metres of it, for a shore or a crowd, whose sound falls off more slowly while one is by it. */
  place(q: Spot, x: number, y: number, z: number, db: number, wide = 0): void {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z, flat = Math.hypot(dx, dz), d = Math.max(1.5, Math.hypot(flat, dy)), plan = this.app.street?.plan;
    let wall = 0;
    // a house between takes most of it, and the top first
    if (plan && flat > 7 && this.over < 25 && dy < 6 + flat * 0.25) { const n = Math.min(16, Math.ceil(flat / 4)); for (let i = 1; i < n && wall < 2; i++) if (plan.solid(this.x + (dx * i) / n, this.z + (dz * i) / n)) wall++; wall /= 2; }
    const by = wide > 10 ? 10 * Math.log10(Math.min(Math.max(d, 4), wide) / 10) + 20 * Math.log10(Math.max(1, d / wide)) : 20 * Math.log10(d / 10);
    const ahead = (dx * this.fx + dz * this.fz) / d;
    q.gain = gainOf(db - by - 8 * wall);
    q.pan = ((dz * this.fx - dx * this.fz) / Math.max(flat, wide ? 12 : 4)) * (wide ? 0.55 : 0.85);
    q.cut = Math.max(350, 18000 * Math.exp(-d / 330) * (ahead < 0 ? 1 + ahead * 0.35 : 1) * (1 - 0.7 * wall));
    q.send = clamp(0.2 + d / 80 + wall * 0.4);
  }
  /** Doppler's: how much higher something is heard that comes nearer. */
  pitch(x: number, y: number, z: number, vx: number, vz: number): number {
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, y - this.y, dz) || 1;
    return clamp((343 + (this.vx * dx + this.vz * dz) / d) / (343 + (vx * dx + vz * dz) / d), 0.8, 1.25);
  }
  /** In one's own ear. */
  private at(db: number, cut = 18000, pan = 0, send = 0.05): Spot { const { q } = this; q.gain = gainOf(db); q.cut = cut; q.pan = pan; q.send = send; return q; }

  /** One call from a place. False if there was none to be had. */
  private say(what: string, db: number, x: number, y: number, z: number, o: { seed?: number; rate?: number; last?: number; vx?: number; vz?: number; wide?: number } = {}): boolean {
    const d = this.desk!;
    this.place(this.q, x, y, z, db, o.wide);
    if (this.q.gain < 0.004) return false;
    const s = Shot.play(d, what, o.seed ?? 1 + Math.floor(this.r() * 4), o.rate ?? 0.97 + this.r() * 0.06, o.last);
    if (!s) return false;
    s.x = x; s.y = y; s.z = z; s.db = db; s.vx = o.vx ?? 0; s.vz = o.vz ?? 0;
    if (o.last) { this.q.gain = 0; s.line.to(this.q, 0, true); } else s.line.to(this.q, 0, true);
    this.shots.push({ s, wide: o.wide ?? 0 });
    return true;
  }
  /** One sound in one's own ear. */
  private here(what: string, db: number, pan = 0, seed = 1 + Math.floor(this.r() * 5), rate = 0.95 + this.r() * 0.1, send = 0.12): void {
    const s = this.desk && this.asked ? Shot.play(this.desk, what, seed, rate) : null;
    if (!s) return;
    s.own = true;
    s.line.to(this.at(db, 18000, pan, send), 0, true);
    this.shots.push({ s, wide: 0 });
  }
  private soon(t: number, f: () => void): void { this.later.push({ t: this.time + t, f }); }

  // ---------------------------------------------------------------- what others may ask for

  /** The bell on the handlebars, or what a machine has instead. */
  /** two small notes for something found */
  found(): void { this.here('bell-cycle', 74, 0, 1, 1.5, 0.12); }
  bell(): void { if (this.ride?.kind === 'motorcycle') this.here('horn-beep', 78, 0, 1, 1, 0.5); else this.here('bell-cycle', 72, 0, 1, 1, 0.35); }
  /** One footstep. */
  step(surface: Ground): void { this.left = -this.left; this.here(`step-${surface}`, surface === 'gravel' || surface === 'snow' ? 55 : 51, this.left * 0.1); }

  // ---------------------------------------------------------------- each frame

  update(dt: number): void {
    if (!this.desk || !this.asked) return;
    this.time += dt; this.gone += dt; this.looked += dt; this.since += dt;
    if (this.gone < TURN) return;
    const t = this.gone, { app, desk } = this, c = app.camera, m = c.matrixWorld.elements, p = c.position;
    this.gone = 0;
    // where the ear is and how fast it goes; from one place to another in no time is not going
    const vx = (p.x - this.x) / t, vz = (p.z - this.z) / t, v = Math.hypot(vx, vz), k = v > 90 || this.fresh ? 0 : 1 - Math.exp(-t * 7);
    if (v > 90) this.vx = this.vz = 0; else { this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k; }
    this.fresh = false;
    this.x = p.x; this.y = p.y; this.z = p.z;
    const n = Math.hypot(m[8], m[10]) || 1; this.fx = -m[8] / n; this.fz = -m[10] / n;
    this.pace = Math.hypot(this.vx, this.vz);
    if (this.looked >= LOOK) { this.look(); this.looked = 0; }
    for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i].t <= this.time) this.later.splice(i, 1)[0].f();
    this.weather(t); this.water(t); this.people(t); this.wild(t); this.streets(t); this.riding(t);
    if (!this.ride) this.walking(t);
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const { s, wide } = this.shots[i];
      if (s.done) { this.shots.splice(i, 1); continue; }
      if (s.own) continue;
      s.x += s.vx * t; s.z += s.vz * t;
      this.place(this.q, s.x, s.y, s.z, s.db, wide);
      s.line.to(this.q, s.vx || s.vz ? 0.5 : 0.08);
      if (s.vx || s.vz) s.src.playbackRate.setTargetAtTime(this.pitch(s.x, s.y, s.z, s.vx, s.vz), desk.ctx.currentTime, 0.2);
    }
  }

  /** Look round, twice a second. */
  private look(): void {
    const { app, air, x, z } = this, { doc } = app, w = app.now?.record ?? doc.weather ?? {}, plan = app.street?.plan, ring = doc.rings[0], inside = Math.abs(x - ring.cx) < ring.half && Math.abs(z - ring.cz) < ring.half;
    if (this.wants.length) { const [what, seed] = this.wants[0]; if (this.desk!.get(what, seed)) this.wants.shift(); }
    this.over = app.street?.over(app.camera.position) ?? this.y - app.terrain.height(x, z);
    // the clock there: it goes on from where it was set
    const ms = app.ms || Date.parse(doc.time.utc), at = new Date(ms + app.offset(ms) * 3.6e6 + this.since * 1000), then = new Date(Date.parse(doc.time.utc) + doc.time.offset_h * 3.6e6);
    if (ms !== this.set) { this.set = ms; this.since = 0; this.rest = this.time; }
    this.hour = at.getUTCHours() + at.getUTCMinutes() / 60 + at.getUTCSeconds() / 3600;
    const s = sun(air.lat, air.lon, ms), m = at.getUTCMonth() + 1;
    air.sun = s.alt; air.rising = s.az < 180; air.month = air.lat < 0 ? ((m + 5) % 12) + 1 : m;
    const swing = (h: number): number => 4 * Math.cos(((h - 15) / 12) * Math.PI);
    air.warm = (w.temperature_2m ?? 15) + (app.now ? 0 : swing(this.hour) - swing(then.getUTCHours())); air.wet = Math.max(air.warm > 1 ? w.precipitation ?? 0 : 0, 7 * (app.rain?.falling.value ?? 0) ** 1.5); air.wind = this.blow = w.wind_speed_10m ?? (doc.water as WaterDoc | undefined)?.wind ?? 3;
    this.toll();
    // walls round one, in twelve directions
    let hit = 0;
    if (plan && this.over < 30) for (let i = 0; i < 12; i++) for (let d = 3; d < 27; d += 2) if (plan.solid(x + Math.cos(i * 0.5236) * d, z + Math.sin(i * 0.5236) * d)) { hit += 1 - d / 60; break; }
    this.closed = (hit / 12) * clamp(1 - (this.over - 5) / 25);
    this.desk!.walls(this.closed);
    // the town: how thick it stands, how big its roads are, and how much goes on them now
    this.town = air.town = plan && inside ? clamp(plan.density(x, z) / 0.42) : 0;
    const table = doc.traffic?.by_hour?.[[0, 6].includes(at.getUTCDay()) ? 1 : 0];
    this.busy = byHour(table?.length === 24 ? table : TRADE, this.hour) * (doc.traffic?.carless ? 0.15 : doc.traffic?.busy ?? 1);
    if (!this.roads) { let sum = 1e-6; for (const q of doc.streets) sum += ({ motorway: 6, trunk: 5, primary: 3, secondary: 1.6, tertiary: 0.7 }[q.c] ?? 0.1) * q.p.length; this.roads = clamp(Math.log10(sum) / 3.3); }
    this.leafy();
    this.shore();
    this.choir = choirs(air);
  }

  private wasAt = [1e9, 0];
  /** The trees near, gone through again when one has moved on. */
  private leafy(): void {
    const { app, x, z } = this, T = app.trees?.data as Float32Array | undefined, [a, b] = this.wasAt;
    if (Math.hypot(x - a, z - b) < 4) return;
    this.wasAt = [x, z];
    this.near.length = 0;
    let n = 0, sx = 0, sz = 0;
    if (T) for (let i = 0; i < app.trees.count * 12; i += 12) {
      const dx = T[i] - x, dz = T[i + 2] - z, q = dx * dx + dz * dz;
      if (q > 8100) continue;
      if (T[i + 3] > 3) { if (this.near.length < 400) this.near.push(i); else if (i % 7 === 0) this.near[(i / 12) % 400] = i; }
      const k = (Math.min(T[i + 3], 18) / 10) * Math.min(1, 200 / (q + 60));
      n += k; sx += dx * k; sz += dz * k;
    }
    this.trees = n;
    this.wood.x = n ? sx / n : 0; this.wood.z = n ? sz / n : 0;
    let green = 0;
    for (let i = 0; i < 16; i++) { const c = app.terrain.classAt(x + Math.cos(i * 2.4) * (4 + i * 3), z + Math.sin(i * 2.4) * (4 + i * 3)); if (c === 1 || c === 10 || c === 16 || c === 8) green++; }
    this.air.wood = clamp(this.near.length / 60); this.air.grass = green / 16;
  }

  /** The nearest water of each sort. */
  private shore(): void {
    const { x, z, air } = this, off = [1e9, 1e9, 1e9];
    let sea = 1e9, brook = 1e9, pool = 1e9;
    this.sea = this.brook = this.pool = null;
    for (const w of this.waves) w.at = null;
    for (const s of this.shores) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (s.sea) {
        if (d < sea) { sea = d; this.sea = s; }
        const i = Math.floor(((Math.atan2(s.z - z, s.x - x) / Math.PI + 1) * 1.5) % 3);
        if (d < off[i]) { off[i] = d; this.waves[i].at = s; }
      } else { const run = s.v > 0.28; if (run && d < brook) { brook = d; this.brook = s; } if (!run && d < pool) { pool = d; this.pool = s; } }
    }
    air.pond = Math.min(brook, pool);
  }

  // ---------------------------------------------------------------- air, water

  private weather(dt: number): void {
    const { L, air, time } = this, gust = 1 + 0.28 * Math.sin(time * 0.43) * Math.sin(time * 0.17 + 1) + 0.14 * Math.sin(time * 1.31 + 2);
    // it blows less near the ground and between walls (a law of logarithms); and what one goes at blows in one's face
    const u = this.blow * clamp(Math.log(Math.max(1.6, this.over) / 0.4) / 3.2, 0.3, 1.5) * (1 - 0.55 * this.closed) * gust, v = Math.hypot(u, Math.min(this.pace, 32) * 0.9);
    L.wind.set(this.at(16 + 47 * Math.log10(Math.max(0.6, v)), 170 + 75 * v, 0, 0), 0.9 + 0.012 * v, dt, 0.35);
    // leaves, fewer of them in the cold half of the year away from the tropics
    const bare = Math.abs(air.lat) > 33 && (air.month > 10 || air.month < 4) ? 0.35 : 1, l = this.trees * bare;
    this.at(l < 0.05 ? 0 : 23 + 30 * Math.log10(1 + this.blow * gust * 0.9) + 8 * Math.log10(l) - Math.max(0, this.over - 20) * 0.3, 9000, (this.wood.z * this.fx - this.wood.x * this.fz) / 60, 0.15);
    L.leaves.set(this.q, 1, dt, 0.4);
    L.rain.set(this.at(air.wet > 0.05 ? 50 + 13 * Math.log10(air.wet + 0.15) - Math.max(0, this.over - 40) * 0.05 : 0, 13000, 0, 0.1), 1, dt, 0.5);
    // the town as a whole; from the roofs one hears more of it, from high up less
    const h = this.over, town = this.town * this.roads + 0.12 * this.roads;
    L.city.set(this.at(town < 0.02 ? 0 : 30 + 25 * Math.sqrt(clamp(town)) + 9 * Math.log10(Math.max(0.04, this.busy)) + (h < 60 ? h * 0.05 : 3 - 14 * Math.log10(h / 60)), 1500 + 1800 * town * (1 - this.closed * 0.5), 0, 0.1), 1, dt, 0.6);
  }

  private water(dt: number): void {
    const { L, app, q, sea, brook, pool } = this, d = app.doc.water as WaterDoc | undefined, swell = d?.sea?.swell ?? 0.4, surf = !!sea && swell > 0.12 && d?.sea?.ice === undefined;
    if (surf) this.place(q, sea.x, sea.y, sea.z, 54 + 20 * Math.log10(swell / 0.5), 160); else q.gain = 0;
    q.cut *= 0.6;
    L.sea.set(q, clamp(1.15 - swell * 0.12, 0.7, 1.15), dt, 0.4);
    if (surf) for (const w of this.waves) {
      if (!w.at || Math.hypot(w.at.x - this.x, w.at.z - this.z) > 320) continue;
      // each wave is heard as it is seen: when the crest stands at the shore (water.ts, `lift`); if none can be told, in its time
      const h = app.water.lift(w.at.ox, w.at.oz, app.clock), period = d?.sea?.period ?? 9;
      const crest = w.up && h < w.was && w.was > swell * 0.3;
      if ((crest && this.time > w.next - period * 0.95) || this.time > w.next) {
        if (w.next) this.say('wave', 62 + 20 * Math.log10(Math.max(0.15, crest ? w.was / 0.5 : (swell / 0.5) * (0.5 + this.r() * 0.6))), w.at.x + (this.r() - 0.5) * 16, w.at.y, w.at.z + (this.r() - 0.5) * 16, { wide: 60, rate: clamp(1.18 - swell * 0.16, 0.7, 1.15) });
        w.next = this.time + period * (crest ? 1.5 : 0.9 + this.r() * 0.3) * (w.next ? 1 : this.r());
      }
      w.up = h > w.was; w.was = h;
    }
    if (brook) this.place(q, brook.x, brook.y, brook.z, 47 + 17 * Math.log10(brook.v / 0.5), 40); else q.gain = 0;
    L.brook.set(q, brook ? clamp(1.12 - brook.v * 0.1, 0.8, 1.1) : 1, dt, 0.3);
    if ((pool || (sea && !surf)) && this.r() < dt * (0.1 + 0.05 * this.blow)) { const p = (sea && !surf ? sea : pool)!; this.say('lap', 44 + this.blow, p.x, p.y, p.z); }
    // the fall that is loudest from here
    let top = 0, at = -1;
    const F = d?.falls?.each ?? [];
    for (let i = 0; i < F.length; i++) { const f = F[i], g = 10 * Math.log10(Math.max(1, (f.flow ?? 1) * f.wide * 0.6 * f.high)); this.place(q, f.foot[0], f.foot[1] + 3, f.foot[2], 48 + g, Math.max(f.high * 0.4, 12)); if (q.gain > top) { top = q.gain; at = i; } }
    if (at >= 0) { const f = F[at]; this.place(q, f.foot[0], f.foot[1] + 3, f.foot[2], 48 + 10 * Math.log10(Math.max(1, (f.flow ?? 1) * f.wide * 0.6 * f.high)), Math.max(f.high * 0.4, 12)); } else q.gain = 0;
    L.falls.set(q, at < 0 ? 1 : clamp(1.15 - Math.log10(1 + F[at].high) * 0.16, 0.75, 1.1), dt, 0.4);
  }

  // ---------------------------------------------------------------- people

  private people(dt: number): void {
    const { L, app, q } = this, folk = app.street?.about ?? [];
    let near = 0, all = 0, sx = 0, sz = 0, n = 0;
    for (const p of folk) {
      const dx = p.x - this.x, dz = p.z - this.z, d2 = Math.max(4, dx * dx + dz * dz + (p.y + 1.5 - this.y) ** 2);
      if (d2 > 6400) continue;
      const k = ((p.clan !== undefined || p.speed < 0.1 ? 1 : 0.12) * 100) / d2; // those who go alone say little
      all += k; sx += dx * k; sz += dz * k;
      if (d2 < 500) near += k; else n += k;
    }
    const day = this.air.sun < -8 && !app.street?.throng?.here ? 0.7 : 1, side = all ? ((sz * this.fx - sx * this.fz) / all / 14) * 0.7 : 0;
    L.few.set(this.at(near > 0.05 ? 41 + 10 * Math.log10(near * day) : 0, 7000, side, 0.25), 1, dt, 0.35);
    // a full square is heard as one
    const t = app.street?.throng?.here ? app.doc.folk?.throngs?.[0] : undefined;
    let many = all > 0.8 ? 38 + 10 * Math.log10((all + n) * day) : 0;
    if (t) { let x = 0, z = 0; const m = t.area.length / 2; for (let i = 0; i < t.area.length; i += 2) { x += t.area[i] / m; z += t.area[i + 1] / m; } this.place(q, x, this.y, z, 44 + 10 * Math.log10(app.street.throng!.here * 0.3 + 1), 60); many = Math.max(many, 0); q.gain = Math.max(q.gain, gainOf(many)); q.pan *= 0.5; } else this.at(many, 4200, side * 0.6, 0.35);
    L.many.set(q, 1, dt, 0.4);
  }

  /** Feet, when one goes on one's own. */
  private walking(dt: number): void {
    if (this.app.show?.rig.mode !== 'walk' || this.pace < 0.4 || this.pace > 40 || this.over > 3.5) { this.foot = 0.3; return; }
    if ((this.foot -= dt * clamp(1.15 + this.pace * 0.32, 1.4, 3.1)) > 0) return;
    this.foot += 1;
    const wet = this.app.water.near0?.wet(this.x, this.z);
    this.step(wet && this.over < 2.2 ? 'water' : UNDER[this.app.terrain.classAt(this.x, this.z)] ?? 'earth');
  }

  // ---------------------------------------------------------------- animals

  private wild(dt: number): void {
    const { L, air, r } = this, high = clamp(1 - (this.over - 60) / 160);
    [L.choir, L.choir2].forEach((l, i) => { const c = this.choir[i]; if (c) l.as(c.what); l.set(this.at(c && this.over < 120 ? c.db - Math.max(0, this.over - 4) * 0.25 : 0, 15000, i ? 0.25 : -0.15, 0.2), c?.rate ?? 1, dt, 0.8); });
    if (!high) return;
    for (const b of this.beasts) {
      const w = ready(b.says.when, air);
      if (w && r() < (dt * w * Math.min(4, Math.sqrt(b.n)) * high) / b.says.every) this.cry(b.says, b.at);
      if (b.bells && b.at.length && r() < dt * 0.35 * Math.min(4, b.n)) { const p = b.at[Math.floor(r() * b.at.length)]; this.say('bell-cow', 62, p.x + (r() - 0.5) * 24, p.y, p.z + (r() - 0.5) * 24, { rate: 0.8 + r() * 0.5 }); }
    }
    // those in the trees whom nobody sees: many at daybreak in spring, one now and then at other times
    const song = ready('song', air);
    if (song && r() < dt * song * 0.16 * air.wood) { const l = singers(air); if (l.length) this.cry({ call: [l[Math.floor(r() * l.length)]], db: 65, every: 0, when: 'song', perch: true }, []); }
    if (air.sun < -6 && r() < dt / 38) { const l = owls(air); if (l.length) this.cry({ call: [l[Math.floor(r() * l.length)]], db: 71, every: 0, when: 'night', perch: true }, [], 45); }
  }
  /** One of them calls, from where it is. */
  private cry(s: Says, at: Beast['at'], least = 0): void {
    const { r } = this, T = this.app.trees?.data as Float32Array | undefined, call = s.call[Math.floor(r() * s.call.length)], p = at.length ? at[Math.floor(r() * at.length)] : null;
    if (s.perch && T && this.near.length && (!p || r() < 0.6)) for (let i = 0; i < 5; i++) {
      const k = this.near[Math.floor(r() * this.near.length)], x = T[k], z = T[k + 2], d = Math.hypot(x - this.x, z - this.z);
      if (d >= least && d > 5) { this.say(call, s.db, x, T[k + 1] + T[k + 3] * 0.8, z); return; }
    }
    if (!p) return;
    const a = this.time * 0.35 + r() * 0.8;
    this.say(call, s.db, p.x + Math.cos(a) * p.r, p.y, p.z + Math.sin(a) * p.r);
  }

  // ---------------------------------------------------------------- the street and the town

  private streets(dt: number): void {
    const { app, r, lists, own } = this, { street } = app, cc = this.air.cc;
    lists.length = 0; own.length = 0;
    if (street) { lists.push(street.passing as readonly Goer[], street.riders as readonly Goer[]); if (street.trains) lists.push(street.trains.heard); if (street.trams) lists.push(street.trams.heard); }
    // one's own engine is a car like the others, a little way under the ear
    if (this.ride?.kind === 'motorcycle') { this.mine.x = this.x; this.mine.y = this.y - 14; this.mine.z = this.z; this.mine.yaw = Math.atan2(this.vx, this.vz); this.mine.speed = this.ride.v; own.push(this.mine); lists.push(own); }
    this.cars.update(lists, this.x, this.y, this.z, dt);
    const town = this.town * this.busy;
    // somebody who waits leans on the horn; or somebody streets away
    if (town > 0.02 && r() < (dt * hoots(cc, `${app.doc.place.locality ?? ''} ${app.doc.place.region ?? ''}`) * Math.min(1, town * 1.6)) / 60) {
      const c = street?.passing.filter((q) => q.speed < 1.5), near = c?.length && r() < 0.45 ? c[Math.floor(r() * c.length)] : null, a = r() * 6.283, d = 130 + r() * 260;
      this.say(near && BIG.has(near.kind) ? 'horn-big' : r() < 0.5 ? 'horn-beep' : 'horn-car', near ? 82 : 88, near?.x ?? this.x + Math.cos(a) * d, near ? near.y + 1 : this.y, near?.z ?? this.z + Math.sin(a) * d);
    }
    // a siren goes by some streets off, once in several minutes, in a big town
    if (this.town > 0.45 && !this.wailing && r() < (dt * (0.3 + 0.7 * this.busy)) / 330) this.wail();
    if (this.rails.length || street?.trams) this.rail(dt);
  }
  private readonly mine: Goer & { speed: number } = { x: 0, y: 0, z: 0, yaw: 0, kind: 'motorcycle', seed: 990001, brake: 0, speed: 0 };
  private wailing = false;
  /** Send a siren by. */
  wail(): void {
    const { r } = this, a = r() * 6.283, off = 130 + r() * 230, v = 12 + r() * 6, last = 20 + r() * 12, dx = Math.cos(a), dz = Math.sin(a), what = siren(this.air.cc, r());
    this.wailing = this.say(what, 97, this.x - dz * off - dx * v * last * 0.5, this.y, this.z + dx * off - dz * v * last * 0.5, { last, vx: dx * v, vz: dz * v, seed: 1, rate: 1 });
    if (this.wailing) { this.soon(last - 2.5, () => { for (const { s } of this.shots) if (s.vx) s.db = -40; }); this.soon(last + 60, () => { this.wailing = false; }); }
  }
  private rail(dt: number): void {
    const { rails, r, q } = this;
    let best = 1e9, at = rails[0] ?? [1e6, 0, 0];
    for (const p of rails) { const d = Math.hypot(p[0] - this.x, p[2] - this.z); if (d < best) { best = d; at = p; } }
    if (this.cabled) { this.place(q, at[0], at[1], at[2], 37, 30); this.L.cable.set(q, 1, dt, 0.4); }
    // where they run one hears the bell of the one that rings it; else now and then one some streets off
    const rung = this.app.street?.trams?.rung;
    if (rung) { for (const b of rung.splice(0)) if (Math.hypot(b.x - this.x, b.z - this.z) < 420) this.say(b.cable ? 'bell-cable' : 'bell-tram', 84, b.x, b.y, b.z); return; }
    if (this.hour < 1 || this.hour > 6) if (r() < dt / 75) { const p = rails[Math.floor(r() * rails.length)], d = Math.hypot(p[0] - this.x, p[2] - this.z); if (d > 50 && d < 420) this.say(this.cabled ? 'bell-cable' : 'bell-tram', 84, p[0], p[1] + 3, p[2]); }
  }

  /** The hours, as the clock passes them, or as somebody turns it past them. */
  private toll(): void {
    const q = Math.floor(this.hour * 4);
    if (this.time - this.rest < 0.7) return; // (wait until the hand has let go of it)
    if (Number.isNaN(this.rung)) { this.rung = q; return; }
    if (q === this.rung || !this.bells.length) { this.rung = q; return; }
    const whole = Math.floor(q / 4) !== Math.floor(this.rung / 4), h = Math.floor(q / 4);
    this.rung = q;
    if ((h < 7 || h > 22) && !(h === 0 && whole)) return; // people sleep
    let t: Tower | null = null, best = 900;
    for (const b of this.bells) { const d = Math.hypot(b.x - this.x, b.z - this.z); if (d < best) { best = d; t = b; } }
    if (!t) return;
    const own = t, size = 0.62 + 0.42 * hash(own.name.length * 31 + Math.round(own.x), 5), ring = (at: number, rate: number, db = 97): void => this.soon(at, () => { this.say('bell', db, own.x, own.y, own.z, { seed: 1 + (rate > 0.8 ? 1 : 0), rate, wide: 0 }); });
    let at = 0.1, big = size;
    if (!own.church && ['GB', 'US', 'CA', 'AU', 'NZ', 'IE'].includes(this.air.cc)) { for (const tune of QUARTERS[q % 4]) { for (const b of TUNES[tune]) { ring(at, CHIME[b], 93); at += 0.95; } at += 0.7; } at += 2; big = 0.375; }
    else if (!whole) for (let i = 0; i < q % 4; i++) { ring(at, size * 1.5, 92); at += 1.3; }
    if (!whole) return;
    for (let i = 0; i < (h % 12 || 12); i++) { ring(at, big); at += 2.5; }
    // at noon and in the evening where the angelus is rung, two bells that swing
    if (own.church && (h === 12 || h === 19) && ['IT', 'ES', 'PT', 'FR', 'AT', 'DE', 'PL', 'IE', 'SK', 'SI', 'HR', 'MT', 'CH', 'BE', 'MX', 'PE', 'CO'].includes(this.air.cc)) { at += 3; for (let i = 0; i < 26; i++) { ring(at + i * 1.13, size * 1.19, 90 + 3 * Math.sin((Math.PI * i) / 26)); if (i > 3) ring(at + i * 1.42, size * 0.94, 90); } }
  }

  // ---------------------------------------------------------------- on two wheels

  private riding(dt: number): void {
    const { L, ride: R } = this, v = R?.v ?? 0, own = !!R && R.kind !== 'motorcycle', go = own && v > 0.3, lg = Math.log10(Math.max(0.3, v) / 6), s = R?.surface ?? 'asphalt';
    L.roll.as(s === 'asphalt' ? 'tyres' : s === 'stone' ? 'setts' : 'gravel');
    L.roll.set(this.at(go ? (s === 'asphalt' ? 51 : 58) + (R.kind === 'scooter' ? 4 : 0) + 24 * lg : 0, 900 + 420 * v), clamp((s === 'asphalt' ? 1.05 : 0.7) + v * (s === 'stone' ? 0.07 : 0.03), 0.6, 1.8), dt, 0.12);
    // the freewheel: some ten clicks for each metre, when nobody pedals
    const coast = go && R.kind !== 'scooter' && R.pedalling < 0.08, per = v * 10.5, w = per < 22 ? 14 : per < 52 ? 34 : 80;
    L.ticks.as(`ticks-${w}`);
    L.ticks.set(this.at(coast ? 50 + 5 * lg : 0, 14000, 0, 0.12), clamp(per / w, 0.35, 1.7), dt, 0.05);
    L.chain.set(this.at(go && R.kind !== 'scooter' && R.pedalling >= 0.08 ? 41 + 7 * clamp(R.pedalling, 0, 1.5) : 0, 9000), clamp(0.55 + v * 0.07, 0.6, 1.6), dt, 0.08);
    const push = R?.kind === 'scooter' ? 0.55 + Math.min(1, v / 7) * 0.45 : clamp(R?.pedalling ?? 0);
    L.whine.set(this.at(go && R.kind !== 'bicycle' && push > 0.05 ? (R.kind === 'scooter' ? 49 : 46) + 7 * push : 0, 5200), clamp(0.35 + v * (R?.kind === 'scooter' ? 0.17 : 0.15), 0.35, 3), dt, 0.1);
    L.scrape.set(this.at(own && v > 0.4 && R.brake > 0.05 ? 46 + 14 * clamp(R.brake) + 6 * lg : 0, 7000), clamp(0.75 + v * 0.03, 0.7, 1.2), dt, 0.05);
  }
}
