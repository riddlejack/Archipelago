// Life on the street: works out where cars stand and drive and where people walk, and has them drawn. What happens depends
// on the time it is given and nothing else, so that a still or a film comes out the same twice.
import * as THREE from 'three/webgpu';
import { Cars, pickCar, type CarAt } from './cars';
import { People, type PersonAt } from './people';
import { loadKit } from './person-kit';
import { Furniture } from './furniture';
import { Plan } from './buildings-plan';
import { PAVING, Roads, hash } from './roads';
import { Decks } from './decks';
import { Rows } from './scooters';
import { Walks } from './walks';
import { DT, Traffic, aloft, byHour, type Car } from './traffic';
import { Walkers, type Walker } from './walkers';
import type { Buildings } from './facade';
import type { WorldDoc } from './load';
import type { Sky } from './sky';
import type { Terrain } from './terrain';
import type { Trees } from './trees';
import { BED } from './plant-ground';
import type { Water } from './water';
import { Doings } from './doings';
import { Site, kept } from './doings-site';
import { stoops } from './stoops';

/** steps run before anything is seen, so that queues have formed and nobody starts from a standstill */
const WARM = 150;
/** how far cars and people are drawn, and how many at most */
const CAR_REACH = 420, CARS = 120, FOOT_REACH = 260, FOOT = 560;

export class Street {
  readonly group = new THREE.Group();
  /** What here was made up, for the world's receipt. */
  readonly notes: WorldDoc['receipt'] = [];
  private cars: Cars | null = null;
  private people: People | null = null;
  private furniture: Furniture | null = null;
  /** everybody who is doing something other than walking down the street */
  doings: Doings | null = null;
  /** share of children among those out and about */
  private young = 0.1;
  private traffic!: Traffic;
  private walkers!: Walkers;
  private start: () => void = () => {};
  /** what of it goes by too fast to be built up over frames; people stand about too much to be left as rough as that leaves them */
  get movers(): THREE.Object3D[] { return this.cars ? [this.cars.group] : []; }
  private terrain!: Terrain;
  /** how far a pavement stands over the ground */
  private lift: (x: number, z: number) => number = () => 0;
  private decks: Decks | null = null;
  /** the buildings from above */
  plan: Plan | null = null;
  /** steps done, and the time the first of them stood for */
  private k = 0;
  private t0 = 0;
  private readonly moving: CarAt[] = [];
  private readonly walking: PersonAt[] = [];
  private readonly shownCars: CarAt[] = [];
  private readonly shownPeople: PersonAt[] = [];

  /** `buildings` keeps people out of walls and says where a place is busy; without it everywhere is open country. Nothing is put where `trees` has a trunk. */
  static async load(doc: WorldDoc, terrain: Terrain, sky: Sky, buildings: Buildings | null = null, trees: Trees | null = null, water: Water | null = null, lift: (x: number, z: number) => number = () => 0): Promise<Street> {
    const s = new Street();
    s.terrain = terrain;
    s.lift = lift;
    s.offset = doc.time.offset_h;
    if (!doc.streets.length && !doc.things.length && !doc.folk?.spots.length) return s;
    const heads = loadKit().catch((e: unknown) => { console.warn('nobody can be drawn:', e); return null; });
    const cc = (doc.place.cc ?? '').toUpperCase(), at = new Date(doc.time.utc), hour = at.getUTCHours() + at.getUTCMinutes() / 60 + doc.time.offset_h;
    const plan = (s.plan = new Plan(doc.rings[0], buildings, doc.decks)), roads = new Roads(doc, plan), walks = new Walks(doc, roads, terrain, plan);
    roads.lay();
    s.decks = roads.decks;
    const slots = roads.slots(terrain), rows = new Rows(cc, roads, terrain, plan), bikes = rows.taken(slots);
    s.start = () => {
      for (const c of roads.crosses) c.on = c.want = c.cars = c.patience = 0;
      s.traffic = new Traffic(roads, plan, hour, (seed) => pickCar(cc, seed));
      s.walkers = new Walkers(walks, roads, s.traffic, terrain, hour, doc.folk, kept(doc));
      s.among();
    };
    s.start();

    if (s.traffic.cars.length || slots.length) {
      s.cars = new Cars(sky, cc);
      s.group.add(s.cars.group);
      const home = byHour([1, 1, 1, 1, 1, 1, 0.95, 0.88, 0.8, 0.8, 0.82, 0.85, 0.85, 0.85, 0.85, 0.85, 0.85, 0.88, 0.92, 0.95, 1, 1, 1, 1], hour), parked: CarAt[] = [];
      slots.forEach((p, i) => {
        if (bikes.has(i)) return;
        if (hash(i, 90) > (0.25 + 0.6 * Math.min(1, plan.density(p.x, p.z) / 0.3)) * home) return;
        const pick = pickCar(cc, 20000 + i);
        if (pick.kind === 'bus') return;
        const off = (hash(i, 91) - 0.5) * 0.16, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), c: CarAt = { x: p.x + fx * off * 3 + fz * off, y: 0, z: p.z + fz * off * 3 - fx * off, yaw: p.yaw + (hash(i, 92) - 0.5) * 0.05, pitch: 0, kind: pick.kind, colour: pick.colour, seed: 20000 + i, lights: 0, brake: 0, speed: 0 };
        s.settle(c);
        parked.push(c);
      });
      s.cars.setParked(parked);
      if (parked.length) s.notes.push({ part: 'parked cars', how: 'invented', source: 'Photocopy', detail: `${parked.length} along kerbs wide enough to park at, clear of junctions, crossings, hydrants and stops` });
      if (s.traffic.cars.length) s.notes.push({ part: 'traffic', how: 'invented', source: 'Photocopy', detail: `${s.traffic.cars.length} cars, as many as the size of each road and the hour suggest, on the ${roads.left ? 'left' : 'right'}; lights where the map has them, their timing made up` });
    }
    const kit = s.walkers.list.length || s.walkers.standing.length || doc.folk?.spots.length ? await heads : null;
    if (kit) {
      s.people = new People(sky, kit, doc.folk ? { air: doc.folk.air, kin: doc.folk.kin, cc } : undefined, doc.folk?.spots);
      s.young = doc.folk?.kin[0]?.ages[0] ?? 0.1;
      s.group.add(s.people.group);
    }
    if (kit && s.walkers.list.length + s.walkers.standing.length) {
      s.notes.push({ part: 'people', how: 'invented', source: 'Photocopy', detail: `${s.walkers.list.reduce((n, w) => n + w.size, 0) + s.walkers.standing.length} on pavements and paths, as many as the hour and what is round them suggest` });
    }
    const trunks: [number, number][] = [], low: [number, number, number][] = [], ring = doc.rings[0];
    if (trees?.data) for (let i = 0; i < trees.data.length; i += 12) {
      const [x, , z, h, crown] = trees.data.subarray(i, i + 5);
      if (Math.abs(x - ring.cx) >= ring.half || Math.abs(z - ring.cz) >= ring.half) continue;
      if (h > 1.5) trunks.push([x, z]);
      // nobody stands in a bush, or with their head in a low tree
      low.push([x, z, h < 6 ? Math.max(0.4, Math.abs(crown) * (h < 3.5 ? 0.85 : 0.5)) : 0.4]);
    }
    const f = (s.furniture = new Furniture(doc, { height: (x, z) => s.ground(x, z, true), classAt: (x, z) => terrain.classAt(x, z) }, sky, roads, walks, plan, trunks, slots, rows, bikes)), n = f.count;
    s.group.add(f.group);
    if (s.people) {
      s.site = new Site(doc, terrain, plan, water, [...low, ...stoops(doc, buildings, terrain)], f.benches, roads, (x, z, r) => f.clear(x, z, r), lift);
      s.among();
    }
    if (doc.folk?.spots.length && s.people && s.site) {
      const l = (s.doings = new Doings(doc.folk, s.people, s.site, cc, Math.PI - (doc.sun.az * Math.PI) / 180, hour));
      s.among();
      s.group.add(l.group);
      if (l.size) s.notes.push({ part: 'people', how: 'invented', source: 'Photocopy', detail: `${l.size} at the busiest, at ${[...new Set(doc.folk.spots.map((q) => q.do))].join(', ')}: made up, where the map and the hour suggest them` });
    }
    if (n.lamps + n.mapped) s.notes.push({ part: 'street furniture', how: 'mapped', source: 'OpenStreetMap contributors, via Overture Maps', detail: `where ${n.lamps + n.mapped} lamps, benches, stops, hydrants and the like stand; how they look is the usual for the country` });
    if (n.bikes) s.notes.push({ part: 'parked scooters and motorcycles', how: 'invented', source: 'Photocopy', detail: `${n.bikes}, as many as the country rides` });
    if (n.filled) s.notes.push({ part: 'street lamps', how: 'invented', source: 'Photocopy', detail: `${n.filled} at the usual spacing where the map has none` });
    if (n.poles + n.signs + n.covers) s.notes.push({ part: 'poles, wires, signs and covers', how: 'invented', source: 'Photocopy', detail: `${n.poles} poles, ${n.signs} signs and ${n.covers} covers and drains, where such streets usually have them` });
    return s;
  }

  /** How high one stands here: on the bridge for those who are `up` on it, and for all where it has come down to the street; else on the ground, or its pavement. */
  private ground(x: number, z: number, up: boolean, foot = true): number {
    const g = this.terrain.height(x, z), d = this.decks?.any ? this.decks.height(x, z, foot) : null;
    return d !== null && (up || d - g < 1.1) ? d : g + (foot ? this.lift(x, z) : 0);
  }

  /** The map has some riverside paths a step out from the quay they run on, at the foot of its wall in the water. */
  private astray(x: number, z: number): boolean {
    const T = this.terrain, c = T.classAt(x, z);
    return c === BED || (c === PAVING && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => T.classAt(x + i, z + j) === BED && T.height(x, z) < T.height(x + i, z + j) + 0.5));
  }

  private site: Site | null = null;
  /** Those on the pavement keep clear of whoever has sat down there. */
  private among(): void {
    const g = this.site, w = this.walkers;
    if (!g) return;
    w.round = g;
    w.standing.splice(0, w.standing.length, ...w.standing.filter((p) => g.empty(p.x, p.z, 0.3)));
  }

  /** Stand a car on the ground, on both its axles. */
  private settle(c: CarAt, up = false): void {
    const at = (x: number, z: number): number => this.ground(x, z, up, false);
    const b = c.kind === 'bus' ? 3 : 1.35, fx = Math.sin(c.yaw) * b, fz = Math.cos(c.yaw) * b, h = at(c.x + fx, c.z + fz), k = at(c.x - fx, c.z - fz);
    // where the ground also falls away sideways, better a wheel a little deep than one in the air
    const l = at(c.x + Math.cos(c.yaw) * 0.8, c.z - Math.sin(c.yaw) * 0.8), r = at(c.x - Math.cos(c.yaw) * 0.8, c.z + Math.sin(c.yaw) * 0.8);
    c.y = (h + k) / 2 - Math.min(0.12, Math.abs(l - r) * 0.3);
    c.pitch = Math.atan2(h - k, 2 * b); // nose up
  }

  /** Step the street up to a time. Going back, or far ahead, begins it again there. */
  private reach(time: number): number {
    let want = Math.ceil((time - this.t0) / DT);
    if (!this.k || want < this.k - 1 || want > this.k + 300) {
      if (this.k) this.start();
      this.t0 = Math.floor(time / DT) * DT - WARM * DT;
      this.k = 0;
      want = Math.ceil((time - this.t0) / DT);
    }
    for (; this.k < want; this.k++) {
      const t = this.t0 + (this.k + 1) * DT;
      this.walkers.step(t);
      this.traffic.step(t);
    }
    return Math.max(0, Math.min(1, 1 - (this.t0 + this.k * DT - time) / DT));
  }

  /** The hour by the clock there: who is out changes with it. */
  hour(ms: number): void {
    const at = new Date(ms);
    this.doings?.hour((at.getUTCHours() + at.getUTCMinutes() / 60 + this.offset + 24) % 24);
  }
  private offset = 0;

  /** No car is drawn nearer the eye than this: whoever took a photo from the road had it to themselves for a moment. */
  berth = 5;

  update(camera: THREE.PerspectiveCamera, time: number, height = innerHeight): void {
    if (!this.furniture) return;
    this.furniture.update(camera, time, height);
    if (!this.cars && !this.people) return;
    const e = camera.position, a = this.reach(time);
    if (this.cars) {
      this.nearest(this.traffic.cars.filter((c) => c.s > -1e5 && Math.hypot(c.x - e.x, c.z - e.z) > this.berth), e.x, e.z, CAR_REACH, CARS, this.shownCars, this.moving, (c: Car, o) => {
        o.x = c.ox + (c.x - c.ox) * a; o.z = c.oz + (c.z - c.oz) * a;
        o.yaw = c.oyaw + Math.atan2(Math.sin(c.yaw - c.oyaw), Math.cos(c.yaw - c.oyaw)) * a;
        o.kind = c.kind; o.colour = c.colour; o.seed = c.seed; o.brake = c.brake; o.speed = c.v;
        this.settle(o, aloft(c));
      }, (): CarAt => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, kind: 'sedan', colour: 0, seed: 0, lights: 1, brake: 0, speed: 0 }));
      this.cars.setMoving(this.shownCars);
      this.cars.update(camera, time);
    }
    if (this.people) {
      this.crowd(camera, a, time);
      this.people.set(this.shownPeople);
      this.people.update(camera, time);
    }
  }

  private readonly near: { d: number; o: unknown }[] = [];
  /** Leave the people out of the next drawings, or have them back: a photo must not stick to somebody passing by. */
  empty(yes: boolean): void {
    if (this.people) this.people.group.visible = !yes;
    if (this.doings) this.doings.group.visible = !yes;
  }

  /** The closest of a list, written into objects that are used again. */
  private nearest<T extends { x: number; z: number }, O>(all: T[], x: number, z: number, reach: number, most: number, out: O[], pool: O[], write: (t: T, o: O) => void, make: () => O): void {
    const near = this.near;
    near.length = 0;
    for (const o of all) {
      const d = (o.x - x) ** 2 + (o.z - z) ** 2;
      if (d < reach * reach) near.push({ d, o });
    }
    if (near.length > most) { near.sort((p, q) => p.d - q.d); near.length = most; }
    out.length = 0;
    near.forEach((n, i) => { const o = (pool[i] ??= make()); write(n.o as T, o); out.push(o); });
  }

  /** People go in ones, twos and small groups: two abreast where there is room, one behind the other where there is not. */
  private crowd(camera: THREE.PerspectiveCamera, a: number, time: number): void {
    const e = camera.position, out = this.shownPeople, pool = this.walking, near = this.near;
    near.length = out.length = 0;
    // those doing something first; whoever walks by has what is left
    this.doings?.update(camera, time, out);
    // in a crowd, those behind the camera's back are the first to be left out
    const [bx, , bz] = camera.matrixWorld.elements.slice(8, 11);
    const see = (w: { x: number; z: number }): void => {
      const dx = w.x - e.x, dz = w.z - e.z, d = dx * dx + dz * dz;
      if (d < FOOT_REACH ** 2) near.push({ d: d > 400 && dx * bx + dz * bz > 0 ? d * 9 : d, o: w });
    };
    this.walkers.list.forEach(see);
    this.walkers.standing.forEach(see);
    near.sort((p, q) => p.d - q.d);
    let n0 = 0;
    const put = (x: number, z: number, yaw: number, speed: number, phase: number, seed: number, pace: number, clan?: number, blood?: boolean, child?: boolean, female?: boolean, up = false): void => {
      if (!up && this.astray(x, z)) return;
      const o = (pool[n0++] ??= { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed: 0 }) as PersonAt;
      o.x = x; o.y = this.ground(x, z, up); o.z = z; o.yaw = yaw; o.speed = speed; o.phase = phase; o.seed = seed % 1000; o.pace = pace; o.clan = clan; o.blood = blood; o.child = child; o.female = female;
      out.push(o);
    };
    for (const n of near) {
      if (out.length > FOOT - 4) break;
      const w = n.o as Walker;
      if (!w.walk) { const s = n.o as { x: number; z: number; yaw: number; seed: number; up?: boolean }; put(s.x, s.z, s.yaw, 0, 0, s.seed, 1.3, undefined, undefined, undefined, undefined, s.up); continue; }
      const x = w.ox + (w.x - w.ox) * a, z = w.oz + (w.z - w.oz) * a, yaw = w.oyaw + Math.atan2(Math.sin(w.yaw - w.oyaw), Math.cos(w.yaw - w.oyaw)) * a, came = w.came - w.v * DT * (1 - a);
      const wide = w.walk.half > 0.55 ? 1 : 0.35, fx = Math.sin(yaw), fz = Math.cos(yaw);
      // some that go together are a family, the grown ones first; the rest are of an age
      const kids = w.size > 1 && hash(w.id, 95) < Math.min(0.55, this.young * 2.2) ? (w.size > 2 && hash(w.id, 96) < 0.6 ? 2 : 1) : 9;
      for (let i = 0; i < w.size; i++) {
        // side by side in pairs, the second pair a step behind
        const row = i >> 1, pair = w.size - row * 2 > 1, side = pair ? (i % 2 ? 0.33 : -0.33) * wide : 0, back = row * 0.95 + (pair && i % 2 ? (1 - wide) * 1.2 + hash(w.id, 93) * 0.22 : 0);
        put(x - fz * side - fx * back, z + fx * side - fz * back, yaw, w.v, came + hash(w.id * 5 + i, 94) * 1.4, w.id * 7 + i * 131, w.pace, w.size > 1 ? w.id : undefined, kids < 9, i >= kids, kids < 9 && i < kids ? (kids > 1 ? i === 0 : hash(w.id, 97) < 0.7) : undefined, w.walk.deck);
      }
    }
  }
}
