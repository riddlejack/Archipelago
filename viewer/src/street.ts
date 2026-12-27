// Life on the street: works out where cars stand and drive and where people walk, and has them drawn. What happens depends
// on the time it is given and nothing else, so that a still or a film comes out the same twice.
import * as THREE from 'three/webgpu';
import { atOnce, breath, inSpells } from './breath';
import { Cars, type CarAt, type CarKind } from './cars';
import { People, type PersonAt } from './people';
import { loadKit } from './person-kit';
import { loadRobes } from './person-figure';
import { Furniture } from './furniture';
import { Plan } from './buildings-plan';
import { ASPHALT, Cells, PAVING, Roads, along, hash, stony, type At } from './roads';
import { STEP_ON, type Decks } from './decks';
import type { Slabs } from './slabs';
import { cycleOf } from './person-gait';
import { UPRIGHT, footed, smooth } from './doings-cast';
import { Rows } from './scooters';
import { Riders, type Placed } from './riders';
import type { OuterStreets } from './outskirt-street';
import { fullness, parked, parking, type Pick } from './parking';
import { stations } from './docks';
import { FOUR, colourOf } from './vehicle-choice';
import { PLAIN, TWO, drawn, kindOf, sized } from './vehicles';
import { Walks, type Walk } from './walks';
import { Railway } from './railway';
import { Trains } from './trains';
import { DT, Traffic, aloft, byHour, type Car, type Quiet } from './traffic';
import { Walkers, type Life, type Stander, type Walker } from './walkers';
import { untangle, type Aside } from './untangle';
import type { Trimmings } from './trimmings';
import type { Buildings } from './facade';
import type { WorldDoc } from './load';
import type { Sky } from './sky';
import type { Terrain } from './terrain';
import type { Trees } from './trees';
import { BED } from './plant-ground';
import type { Water } from './water';
import { Trams } from './trams';
import { wallsOf, type Walls } from './vehicle-walls';
import { Doings } from './doings';
import { Wares } from './wares';
import { chooseGlints, chooseSheen, setSheen } from './glint';
import { castLamps, paneGlow, setPanes } from './lamplight';
import { boardPanes, shopPanes } from './spill';
import { Site, arrival, beside, company, eyes, filled, kept, passing } from './doings-site';
import { Throng, stageWear } from './throng';
import { Boats } from './boats';
import { basins } from './fountains';
import { scalding } from './springs';
import { stoops } from './stoops';
import { outIn, type Weather } from './folk';

/** Baldwin Street in Dunedin climbs 35 in a hundred. */
const STEEPEST = 0.42;
/** How high a car is put that is not to be seen. */
const GONE = -4000;

/** steps run before anything is seen, so that queues have formed and nobody starts from a standstill */
const WARM = 150;
/** how far cars and people are drawn, and how many at most */
const CAR_REACH = 420, CARS = 160, FOOT_REACH = 260, FOOT = 1000, FOOT_CRUSH = 1300, RIDE_REACH = 240, RIDERS = 160, FEW_REACH = 160, FEW = 64;
/** everybody nearer than this is drawn; of those farther off, fewer the farther, when there are too many */
const ALL = 45;
/** from higher up than this nobody more is called to where one is */
const CALL_UP = 150;
/** walkers take their steps in two halves, one after the other */
const HALF = DT / 2;

/** What somebody who rides through the place sits on, and where it is: the car's own fields say how it goes (traffic.ts). */
export interface Mount { car: Car; at: CarAt; placed?: Placed }

/** Somebody who may have to make way: whether they can, and how far they are about to. */
/** ways of standing that need neither a seat nor a stall */
const LOOSE = /^(left|right|pockets|crossed|clasped|hip|behind|talk|phone|photo|photoHigh|shade|point|wave|cheer)$/;

/** Which vehicle comes next: by what the world says is driven there, of the kinds that have a shape. */
function picker(doc: WorldDoc): Pick {
  sized(doc.place.cc ?? '');
  const can = (k: string): boolean => FOUR.has(k) || TWO.has(k), town = drawn(doc.traffic?.bodies ?? PLAIN.bodies, can), open = drawn(doc.traffic?.bodies_open ?? PLAIN.bodies_open, can);
  return (seed, fit, out) => { const kind = kindOf(out ? open : town, seed, fit) ?? 'sedan'; return { kind, colour: colourOf(doc, kind as CarKind, seed) }; };
}

/** The plan of a street's houses, its roads, the steps before its doors, and how near its walls are (Street.begin). */
export interface Begun { plan: Plan; roads: Roads; steps: ReturnType<typeof stoops>; walls: Walls }

export class Street {
  readonly group = new THREE.Group();
  /** What here was made up, for the world's receipt. */
  readonly notes: WorldDoc['receipt'] = [];
  private cars: Cars | null = null;
  private people: People | null = null;
  private mounts: Riders | null = null;
  private furniture: Furniture | null = null;
  /** what runs overhead, where there is an elevated railway */
  trains: Trains | null = null;
  trams: Trams | null = null;
  /** everybody who is doing something other than walking down the street */
  doings: Doings | null = null;
  /** what the shops have set out before their doors */
  wares: Wares | null = null;
  /** those who fill a whole square at some hour (throng.ts) */
  throng: Throng | null = null;
  private boats: Boats | null = null;
  /** share of children among those out and about */
  private young = 0.1;
  /** who is here, in the weather there is */
  private folk: WorldDoc['folk'];
  /** weather that everybody is still being dressed for */
  private coming: Weather | null = null;
  private traffic!: Traffic;
  /** What the people do (walkers.ts, `Life`); cars, trams and boats go on. It can be changed at any time, and `?life=move` begins with it.
   *  At first nobody goes anywhere: they stand, sit, talk, wait and lean, which costs nothing on the page while the eye keeps where it is. Whoever is on two wheels goes on with the cars.
   *  In `none` only whoever rides with the visitor is drawn. */
  get life(): Life { return this.living; }
  set life(to: Life) {
    const was = this.living;
    if (to === was) return;
    this.living = to;
    this.live();
    if (Street.goes(to) !== Street.goes(was) || to === 'busy' || was === 'busy') this.stale = true;
  }
  private static goes(l: Life): boolean { return l === 'busy' || l === 'move'; }
  private live(): void {
    const { living: l } = this;
    this.halted = null;
    this.seen.fill(NaN);
    if (this.doings) { this.doings.life = l; this.doings.hour(this.now); }
    if (this.throng) { this.throng.still = !Street.goes(l); this.throng.group.visible = l !== 'none'; }
    // (no car should wait behind a bicycle nobody sees)
    if (this.mounts && this.riding !== (l !== 'none')) { this.riding = !this.riding; this.stale = this.again = true; }
  }
  private living: Life = (/[?&]life=(busy|move|none)\b/.exec(location.search)?.[1] as Life | undefined) ?? 'still';
  /** the moment at which they came to a stand */
  private halted: number | null = null;
  /** what the eye saw when they were last put where they are, how many that was, and for how many frames nothing has changed since */
  private readonly seen = new Float64Array(33).fill(NaN); private placed = 0; private quietly = 0;
  /** Whether the eye is where it was. */
  private stayed(camera: THREE.PerspectiveCamera): boolean {
    const { seen } = this, m = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, hard = this.hard();
    let same = seen[32] === hard;
    seen[32] = hard;
    for (let i = 0; i < 16; i++) { if (seen[i] !== m[i] || seen[i + 16] !== p[i]) same = false; seen[i] = m[i]; seen[i + 16] = p[i]; }
    return same;
  }
  private walkers!: Walkers;
  private start: () => void = () => {};
  private crew: () => void = () => {};
  /** what of it goes by too fast to be built up over frames; people stand about too much to be left as rough as that leaves them */
  get movers(): THREE.Object3D[] { return [...[this.cars, this.mounts, this.boats, this.trains, this.trams].flatMap((q) => (q ? [q.group] : [])), ...(this.people?.bodies ?? [])]; }
  /** Is anybody about, on foot or on wheels, further than `d` from `e`? */
  beyond(e: THREE.Vector3, d: number): boolean {
    const off = (q: { x: number; z: number }) => Math.hypot(q.x - e.x, q.z - e.z) > d;
    return this.shownCars.some(off) || this.shownPeople.some(off) || !!this.trains?.spots.some(off) || !!this.trams?.spots.some(off);
  }
  /** goes up when others of a great crowd throw shadows far off */
  get thronged(): number { return this.throng?.settled ?? 0; }
  /** the cars, and the people, that were drawn last */
  get passing(): readonly CarAt[] { return this.shownCars; }
  get about(): readonly PersonAt[] { return this.shownPeople; }
  /** everybody and everything here that goes from place to place */
  get goers(): THREE.Object3D[] { return [this.cars, this.people, this.mounts, this.boats, this.trains, this.trams].flatMap((q) => (q ? [q.group] : [])); }
  /** Whether anybody goes on two wheels: not if nobody can be drawn, for no car should wait behind what cannot be seen. */
  riding = true;
  /** those on two wheels as they are now: kind, x, z, yaw, y (the road's height), v, brake, colour and seed of each */
  get riders(): readonly Car[] { return this.traffic?.riders ?? []; }
  private terrain!: Terrain;
  private sky!: Sky;
  private doc!: WorldDoc;
  /** the streets as lanes and junctions; null where there are none */
  roads: Roads | null = null;
  /** where cars stand */
  parked: readonly CarAt[] = [];
  /** has the cars at the kerbs past the near ring chosen for where one is */
  private outer: ((eye: THREE.Vector3) => void) | null = null;
  private farther: OuterStreets | null = null;
  /** whoever rides through the place, as the hand steers them (ride.ts) */
  rider: Mount | null = null;
  /** where that is in the world being drawn, if it is drawn from elsewhere than where one is now (app.ts, foresee) */
  ridden: CarAt | null = null;
  /** somebody who waits at a kerb for the visitor (errands.ts) */
  guest: PersonAt | null = null;
  /** how far a pavement stands over the ground */
  private lift: (x: number, z: number) => number = () => 0;
  /** where whoever comes is set down */
  private eyes: { x: number; z: number }[] = [];
  /** how far the road does */
  private crown: (x: number, z: number) => number = () => 0;
  private decks: Decks | null = null;
  /** the buildings from above */
  plan: Plan | null = null;
  /** Does no lamp, bench or sign stand within `r` of a spot? */
  clear(x: number, z: number, r: number): boolean { return this.furniture?.clear(x, z, r) ?? true; }
  /** the lights of the streets past these */
  afar(lamps: Float32Array): void { this.furniture?.afar(lamps); }
  /** Does a table, a bench or a party of people have its place here? */
  set(x: number, z: number, r: number): boolean { return !(this.site?.empty(x, z, r) ?? true); }
  /** steps done, and the time the first of them stood for */
  private k = 0;
  private t0 = 0;
  private readonly moving: CarAt[] = [];
  private readonly walking: PersonAt[] = [];
  private readonly shownCars: CarAt[] = [];
  private readonly shownPeople: PersonAt[] = [];

  /** One with nobody and nothing in it, for as long as the real one is being put up (App.furnish): it knows how high one stands. */
  static bare(doc: WorldDoc, terrain: Terrain, sky: Sky, lift: (x: number, z: number) => number, crown: (x: number, z: number) => number): Street {
    const s = new Street();
    s.terrain = terrain;
    s.sky = sky;
    s.doc = doc;
    s.folk = doc.folk;
    s.lift = lift;
    s.crown = crown;
    s.offset = doc.time.offset_h;
    return s;
  }

  /** What a street begins with, for a world whose hour and crowd are not known yet: a draft tells them last (App.start), and this would be half a second for
   *  which everybody waits then. Only what a crowd takes from the traffic asks for them, and then it is worked out again (`load`). */
  static async begin(doc: WorldDoc, terrain: Terrain, buildings: Buildings | null): Promise<Begun> {
    const plan = new Plan(doc.rings[0], buildings, doc.decks, doc.rims);
    await breath();
    const roads = new Roads(doc, plan);
    await breath();
    const steps = stoops(doc, buildings, terrain);
    await breath();
    return { plan, roads, steps, walls: wallsOf(doc.rings[0], plan, buildings, (x, z) => terrain.height(x, z)) };
  }

  /** `buildings` keeps people out of walls and says where a place is busy; without it everywhere is open country. Nothing is put where `trees` has a trunk. `planted`: what grows in beds and hedges (Plants.planted). */
  static async load(doc: WorldDoc, terrain: Terrain, sky: Sky, buildings: Buildings | null = null, trees: Trees | null = null, water: Water | null = null, lift: (x: number, z: number) => number = () => 0, crown: (x: number, z: number) => number = () => 0, begun: Begun | null = null, outer: OuterStreets | null = null, planted: Float32Array = new Float32Array(0)): Promise<Street> {
    const s = Street.bare(doc, terrain, sky, lift, crown);
    let walls: Walls | null = begun?.walls ?? null;
    const overhead = (): void => {
      if (!doc.elevated?.tracks.length) return;
      s.group.add((s.trains = new Trains(doc, sky, (x, z) => terrain.height(x, z), walls)).group);
      s.notes.push({ part: 'elevated trains', how: 'invented', source: 'Photocopy', detail: `trains of the kinds that run there on ${doc.elevated.tracks.length} tracks, some minutes apart; which line, how full and when are made up` });
    };
    if (doc.railways?.lines.length) { const r = new Railway(doc.railways, terrain, lift); if (r.group.children.length) s.group.add(r.group); }
    if (!doc.streets.length && !doc.things.length && !doc.folk?.spots.length) { overhead(); return s; }
    const worn = stageWear(doc.folk?.throngs ?? []);
    const heads = loadKit().catch((e: unknown) => { console.warn('nobody can be drawn:', e); return null; });
    const cc = (doc.place.cc ?? '').toUpperCase(), at = new Date(doc.time.utc), hour = at.getUTCHours() + at.getUTCMinutes() / 60 + doc.time.offset_h;
    s.now = hour;
    await breath();
    const full = filled(doc), told = new Cells<[number, number, number]>(4);
    for (const q of full) { const [i0, i1, j0, j1] = [q[0] - q[2], q[0] + q[2], q[1] - q[2], q[1] + q[2]].map((v, k) => Math.floor((v + (k % 2 ? 0.25 : -0.25)) / 4)); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) told.add(i * 4 + 2, j * 4 + 2, q); }
    // nobody stands in a flower bed or a hedge
    const sown = new Cells<[x: number, z: number]>(2);
    for (let i = 0; i < planted.length; i += 8) if (planted[i + 3] > 0.2) sown.add(planted[i + 1], planted[i + 2], [planted[i + 1], planted[i + 2]]);
    const grown = (x: number, z: number, r = 0.3): boolean => { let on = false; sown.near(x, z, r + 0.35, (q) => { on ||= Math.hypot(q[0] - x, q[1] - z) < r + 0.35; }); return on; };
    const amid = (x: number, z: number): boolean => { let on = false; told.near(x, z, 0, (q) => { on ||= Math.hypot(q[0] - x, q[1] - z) < q[2] + 0.25; }); return on; };
    if (begun && (doc.folk?.crush?.some((c) => c.scramble) || doc.folk?.spots.some((q) => q.road && q.at))) begun = { ...begun, roads: new Roads(doc, begun.plan) }; // (people who stand in the road take lanes from it)
    const plan = (s.plan = begun?.plan ?? new Plan(doc.rings[0], buildings, doc.decks, doc.rims)), roads = begun?.roads ?? new Roads(doc, plan), steps = begun?.steps ?? stoops(doc, buildings, terrain), hot = scalding(doc), pools = basins(doc), walks = new Walks(plan, (x, z) => (water?.near0?.wet(x, z) ?? false) || hot(x, z) || pools.in(x, z), lift, amid,
      (x, z) => { let on = !doc.springs?.vents.length && !pools.by(x, z, 1.01) && (water?.dry(x - 1.01, z - 1.01, x + 1.01, z + 1.01) ?? true); if (on) told.near(x, z, 0, () => { on = false; }); return on; });
    await breath();
    await inSpells(walks.find(doc, roads, terrain, steps));
    await inSpells(roads.lay());
    await breath();
    s.decks = roads.decks;
    s.roads = roads;
    await breath();
    const first = arrival(doc), pick = picker(doc), rails = doc.trams?.tracks.length ? ((walls ??= wallsOf(doc.rings[0], plan, buildings, (x, z) => terrain.height(x, z))), new Trams(doc, sky, roads, (x, z, by) => s.footing(x, z, by), walls, [...doc.photos.map((p): [number, number] => [p.pose.position[0], p.pose.position[2]]), ...(doc.stands ?? []).map(([x, z]): [number, number] => [x, z]), ...eyes(doc).slice(0, 1).map((e): [number, number] => [e.x, e.z]), [0, 0]])) : null;
    await breath();
    const abreast = beside(doc), room = parking(roads, terrain, pick).filter((p) => !rails?.fouls(p.x, p.z, p.wid) && !first(p.x, p.z, 2.2) && !abreast(p.x, p.z));
    await breath();
    const hired = stations(doc, roads, room), slots = room.filter((p) => !hired.gone.has(p)), rows = new Rows(cc, roads, terrain, plan), bikes = rows.taken(slots);
    await breath();
    // from a view somebody chose the street right ahead is clear for the first moment
    const v = doc.photos.length ? undefined : (doc.views?.find((q) => q.told || q.score === undefined) ?? doc.views?.[0]), a = ((v?.yaw ?? 0) * Math.PI) / 180, opening = v ? { x: v.x + Math.sin(a) * 12, z: v.z - Math.cos(a) * 12, r: 10, dx: Math.sin(a), dz: -Math.cos(a) } : null;
    s.start = () => {
      for (const c of roads.crosses) c.on = c.want = c.cars = c.patience = 0;
      s.traffic = new Traffic(roads, plan, s.now, pick, { weekend: [0, 6].includes(new Date(at.getTime() + doc.time.offset_h * 3.6e6).getUTCDay()), riding: s.riding, quiet: s.quiet, opening });
      s.crew();
      s.among();
      if (rails) { rails.reset(); s.track(); }
    };
    s.quiets = [...doc.photos.map((p) => ({ x: p.pose.position[0], z: p.pose.position[2], r: 26 })), ...(doc.stands ?? []).map(([x, z]) => ({ x, z, r: 1.5 }))];
    s.quiet = s.quiets[0] ?? null; // where it opens
    s.eyes = eyes(doc);
    const off = kept(doc);
    s.crew = () => { s.walkers = new Walkers(walks, roads, s.traffic, terrain, s.now, s.folk, off, company(doc), doc.folk?.crush ? 11000 : undefined, passing(doc), s.life === 'none' ? 'still' : s.life, grown); };
    await breath();
    s.start();
    await breath();
    if (rails) {
      s.group.add((s.trams = rails).group);
      s.track();
      s.notes.push({ part: rails.cable ? 'cable cars' : 'trams', how: 'invented', source: 'Photocopy', detail: `${rails.count} on the tracks and with the stops the map has; when they come, how full they are and, but for the best known, their paint are made up` });
    }

    const bays = parked((!doc.traffic?.carless && doc.bays) || [], pick, byHour([0.1, 0.1, 0.1, 0.1, 0.1, 0.12, 0.2, 0.4, 0.6, 0.7, 0.72, 0.72, 0.72, 0.72, 0.7, 0.66, 0.6, 0.5, 0.42, 0.35, 0.28, 0.2, 0.15, 0.12], hour));
    await breath();
    if (s.traffic.cars.length || slots.length || bays.length || doc.elevated) walls ??= wallsOf(doc.rings[0], plan, buildings, (x, z) => terrain.height(x, z));
    await breath();
    overhead();
    await breath();
    if (s.traffic.cars.length || slots.length || bays.length) {
      const cars = (s.cars = await Cars.load(sky, doc, (walls ??= wallsOf(doc.rings[0], plan, buildings, (x, z) => terrain.height(x, z)))));
      s.group.add(cars.group);
      const home = byHour([1, 1, 1, 1, 1, 1, 0.95, 0.88, 0.8, 0.8, 0.82, 0.85, 0.85, 0.85, 0.85, 0.85, 0.85, 0.88, 0.92, 0.95, 1, 1, 1, 1], hour), standing: CarAt[] = [];
      // (a car park the map draws over a basin's edge, a quay's lane under the river's level: nobody leaves a car where water stands over the ground)
      const sunk = (c: CarAt): boolean => { if (!water || water.dry(c.x - 0.5, c.z - 0.5, c.x + 0.5, c.z + 0.5)) return false; const y = water.top(c.x, c.z); return y !== null && y > c.y + 0.25; };
      slots.forEach((p, i) => {
        if (bikes.has(i) || doc.traffic?.carless) return;
        if (p.luck > Math.max(fullness(roads, home, plan.density(p.x, p.z)), p.road.trade * (hour > 8 && hour < 20 ? 1 : 0.5))) return;
        // `steer` and `roll` are for whoever draws them: wheels turned to the kerb on a hill, and two of them up on a pavement
        const c: CarAt = { x: p.x, y: 0, z: p.z, yaw: p.yaw, pitch: 0, kind: p.kind as CarKind, colour: p.colour, seed: p.seed, lights: 0, brake: 0, speed: 0, steer: p.steer };
        s.settle(c);
        if (p.roll) { c.roll! += p.roll; c.y += (Math.abs(Math.sin(p.roll)) * p.wid) / 2; }
        if (c.y > GONE / 2 && !sunk(c)) standing.push(c);
      });
      const kerbside = standing.length;
      for (const p of bays) {
        if (first(p.x, p.z, 2.2) || abreast(p.x, p.z)) continue;
        const c: CarAt = { x: p.x, y: 0, z: p.z, yaw: p.yaw, pitch: 0, kind: p.kind as CarKind, colour: p.colour, seed: p.seed, lights: 0, brake: 0, speed: 0 };
        if (p.y === undefined) s.settle(c); else c.y = p.y;
        if (c.y > GONE / 2 && !sunk(c)) standing.push(c);
      }
      await breath();
      cars.setParked(standing);
      await breath();
      s.parked = standing;
      // past the near ring as many stand at the kerb as in it: as large a share of the bays, and fewer where even here hardly a kerb has any, for every house has its drive
      let kerbs = 0;
      for (const r of roads.roads) if (r.rank > 0) kerbs += 2 * r.line.len;
      const room = slots.length - bikes.size, full = Math.min(0.97, kerbside / (room || 1)) * Math.min(1, (room * 6.5) / (kerbs * 0.35 || 1));
      s.farther = outer;
      s.outer = outer && ((eye) => { const more = outer.standing(eye, pick, full, (c) => s.settle(c)); if (more) { cars.setAround(more); s.parked = [...standing, ...more]; } });
      await cars.ready([...standing, ...s.traffic.cars as { kind: CarKind; seed: number }[]]);
      if (kerbside) s.notes.push({ part: 'parked cars', how: 'invented', source: 'Photocopy', detail: `${kerbside} in the bays each street has room for, as the country parks, clear of junctions, crossings, hydrants and stops` });
      if (s.traffic.cars.length) s.notes.push({ part: 'traffic', how: 'invented', source: 'Photocopy', detail: `${s.traffic.cars.length} cars${s.traffic.riders.length ? ` and ${s.traffic.riders.length} on two wheels` : ''}, of the kinds the country drives and as many as the size of each road and the hour suggest, on the ${roads.left ? 'left' : 'right'}; lights where the map has them, their timing made up` });
    }
    if (doc.boats) s.group.add((s.boats = new Boats(doc.boats, water, hour)).group);
    const kit = s.traffic.riders.length || s.boats?.list.length || s.walkers.list.length || s.walkers.standing.length || doc.folk?.spots.length ? await heads : null;
    if (kit && worn.some((w) => /vestment|bishop|choir/.test(w))) await loadRobes();
    await breath();
    if (kit) {
      if (doc.folk) await inSpells(People.ahead(kit, { air: doc.folk.air, kin: doc.folk.kin, cc, year: doc.folk.year })); // (what most of them have on)
      s.people = new People(sky, kit, doc.folk ? { air: doc.folk.air, kin: doc.folk.kin, cc, year: doc.folk.year } : undefined, [...(doc.folk?.spots ?? []), ...worn.map((wear) => ({ wear }))]);
      s.stood(s.people);
      s.young = doc.folk?.kin[0]?.ages[0] ?? 0.1;
      s.group.add(s.people.group);
    }
    await breath();
    if (kit && s.traffic.riders.length) { s.group.add((s.mounts = new Riders(s.people!, doc)).group); await inSpells(s.mounts.fit()); }
    else if (s.traffic.riders.length) { s.riding = false; s.start(); }
    if (kit && s.walkers.list.length + s.walkers.standing.length) {
      s.notes.push({ part: 'people', how: 'invented', source: 'Photocopy', detail: `${s.walkers.list.reduce((n, w) => n + w.size, 0) + s.walkers.standing.length} on pavements and paths, as many as the hour and what is round them suggest` });
    }
    await breath();
    const trunks: [number, number][] = [], low: [number, number, number][] = [], ring = doc.rings[0];
    if (trees?.data) for (let i = 0; i < trees.data.length; i += 12) {
      const [x, , z, full, crown] = trees.data.subarray(i, i + 5), h = full - trees.sunk[i / 12];
      if (Math.abs(x - ring.cx) >= ring.half || Math.abs(z - ring.cz) >= ring.half) continue;
      if (h > 1.5) trunks.push([x, z]);
      // nobody stands in a bush, or with their head in a low tree
      low.push([x, z, h < 6 ? Math.max(0.4, Math.abs(crown) * (h < 3.5 ? 0.85 : 0.5)) : 0.4]);
    }
    const shops = shopPanes(buildings, doc.buildings?.shop_row ?? 0), throw_ = (): void => {
      const all = [...boardPanes(doc.screens, (x, z) => terrain.height(x, z)), ...shops];
      setPanes(all);
      setSheen(all);
    };
    throw_();
    s.ring = ring;
    await breath();
    if (doc.screens?.length) s.told = () => { throw_(); s.lit = -1; s.lamps(); };
    const f = (s.furniture = new Furniture(doc, { height: (x, z) => s.ground(x, z, true), even: () => false, classAt: (x, z) => terrain.classAt(x, z), lift: (x, z) => s.lift(x, z), under: (x, z) => (roads.decks.height(x, z) ?? -1e9) - terrain.height(x, z) > 1.1, bare: (x, z) => s.ground(x, z, false), lying: terrain.lying }, sky, roads, walks, plan)), n = f.count;
    await breath();
    await inSpells(f.place(trunks, slots, rows, bikes, hired.list));
    s.group.add(f.group);
    await breath();
    s.trams?.hang(f.glow, (x, z) => plan.solid(x, z) && plan.top(x, z) - terrain.height(x, z) > 6.4, (x, z) => s.lift(x, z) > 0.05 && !f.before(x, z)); // (Edinburgh's castle stood behind a post that carries the tram's wire)
    if (s.people) {
      s.site = new Site(doc, terrain, plan, water, [...low, ...steps, ...full], f.benches, roads, (x, z, r) => f.clear(x, z, r) && !grown(x, z, r), lift, s.decks);
      await breath();
      s.among();
      await breath();
    }
    if (doc.folk?.spots.length && s.people && s.site) {
      const l = (s.doings = new Doings(doc.folk, s.people, s.site, cc, Math.PI - (doc.sun.az * Math.PI) / 180, hour));
      await inSpells(l.gather());
      await breath();
      s.among();
      await breath();
      s.group.add(l.group);
      s.lamps();
      if (l.size) s.notes.push({ part: 'people', how: 'invented', source: 'Photocopy', detail: `${l.size} at the busiest, at ${[...new Set(doc.folk.spots.map((q) => q.do))].join(', ')}: made up, where the map and the hour suggest them` });
    }
    if (buildings?.rows && doc.buildings?.shops.length && s.site) {
      const site = s.site, bare = doc.folk?.crush?.some((c) => c.bare);
      const w = (s.wares = new Wares(doc, buildings, (x, z) => site.height(x, z), (x, z, r) => { const c = terrain.classAt(x, z); return (c === PAVING || c === 12 || (c === 0 && bare === true)) && site.room(x, z, r) && !plan.solid(x, z); }, (x, z, r) => site.take(x, z, r)));
      await breath();
      if (w.list.length) { s.group.add(w.group); w.hour(hour); s.notes.push({ part: 'goods before shops', how: 'invented', source: 'Photocopy', detail: `${w.list.length} crates, rails, boards and pots, by what each shop sells and how much is set out in that country` }); }
      await breath();
    }
    await breath();
    const crush = doc.folk?.crush ?? [], bid = doc.folk?.throngs ?? [];
    if ((bid.length || crush.some((c) => c.stand > 0)) && s.people && s.site) {
      s.throng = new Throng(bid, s.people, s.site, sky.sun, s.living === 'busy' ? 'busy' : 'move');
      await inSpells(s.throng.gather(hour, crush, walks.walks));
      s.among();
      s.group.add(s.throng.group);
      if (s.throng.bidden) s.notes.push({ part: 'a full square', how: 'invented', source: 'Photocopy', detail: `${s.throng.bidden} people find room for ${bid.map((q) => q.name).join(', ')}; the chairs, the barriers and who stands where are made up` });
      if (s.throng.loose) s.notes.push({ part: 'a crowd', how: 'invented', source: 'Photocopy', detail: `${s.throng.loose} people stand about at the busiest hour at ${crush.map((q) => q.name).join(', ')}: who they are, where and what they do is made up` });
    }
    if (n.lamps + n.mapped) s.notes.push({ part: 'street furniture', how: 'mapped', source: 'OpenStreetMap contributors, via Overture Maps', detail: `where ${n.lamps + n.mapped} lamps, benches, stops, hydrants and the like stand; how they look is the usual for the country` });
    if (n.bikes) s.notes.push({ part: 'parked scooters and motorcycles', how: 'invented', source: 'Photocopy', detail: `${n.bikes}, as many as the country rides` });
    if (n.docks) s.notes.push({ part: 'shared bicycles', how: 'mapped', source: 'OpenStreetMap contributors, via Overture Maps', detail: `where ${n.docks} stations are and how many docks they have; the ${n.hired} bicycles that stand in them are made up` });
    if (n.filled) s.notes.push({ part: 'street lamps', how: 'invented', source: 'Photocopy', detail: `${n.filled} at the usual spacing where the map has none` });
    if (n.poles + n.signs + n.covers) s.notes.push({ part: 'poles, wires, signs and covers', how: 'invented', source: 'Photocopy', detail: `${n.poles} poles, ${n.signs} signs and ${n.covers} covers and drains, where such streets usually have them; the names on them are the map's` });
    if (n.markers + n.rails + n.small) s.notes.push({ part: 'what stands along the kerb and the open road', how: 'invented', source: 'Photocopy', detail: `${n.small} meters, cupboards, sacks and cones, ${n.markers} marker posts and ${Math.round(n.rails)} m of guard rail, by the custom of the country and the lie of the ground` });
    await breath();
    // (they may begin at a stand)
    s.live();
    return s;
  }

  /** How far what one stands on lies over the ground: the road as it rises to its middle, and for those on foot the pavement. */
  private stand(x: number, z: number, foot: boolean): number { const h = this.lift(x, z); return h ? (foot ? h : 0) : this.crown(x, z); }
  /** How high one stands here: on the bridge for those who are `up` on it, and for all where it has come down to the street; else on the ground, or its pavement. */
  private ground(x: number, z: number, up: boolean, foot = true, by?: number): number {
    const g = this.terrain.height(x, z), d = this.decks?.any ? (up && foot && by === undefined ? this.decks.aboard(x, z) : this.decks.height(x, z, foot, by)) : null;
    return d !== null && (up || d - g < STEP_ON) ? d : g + this.stand(x, z, foot);
  }

  /** Decks and terraces that only their picture knows of (slabs.ts); whoever lets people loose in the place has them found. */
  slabs: Slabs | null = null;
  /** How much water stands over a height here. */
  deep: (x: number, z: number, y: number) => number = () => 0;
  /** How high wheels and feet stand here that were at `by` a moment ago: on the deck they are on, not on one over them. */
  footing(x: number, z: number, by: number): number {
    const g = this.terrain.height(x, z) + this.stand(x, z, true), d = this.decks?.any ? this.decks.height(x, z, true, by) : null;
    const y = d !== null && d > g - 0.3 && (d < by + 0.9 || d - g < STEP_ON) ? d : g;
    return Math.max(y, this.slabs?.top(x, z, y + 0.06, by + 0.5) ?? y);
  }
  /** Whether feet or wheels have a road, a path or a paved place here, and be it one that only its picture knows of. */
  laid(x: number, z: number): boolean {
    const c = this.terrain.classAt(x, z), y = this.terrain.height(x, z);
    return this.isRoad(c) || stony(c) || (this.slabs?.top(x, z, y - 0.05, y + 1.2) ?? null) !== null;
  }
  /** The street one sees here from above: where one lies over another the upper one, and not what somebody could only be under. */
  upper(x: number, z: number): number {
    const g = this.terrain.height(x, z), wet = this.deep(x, z, g), by = g + wet + 9;
    // (over a river, however high ships want the bridge)
    const d = wet > 0.5 && this.decks?.any ? this.decks.height(x, z, true, by) : null, y = d !== null && d > g + wet ? d : this.footing(x, z, by);
    return this.slabs?.top(x, z, y + 0.06, by, 2) ?? y;
  }
  isRoad(c: number): boolean { return c === ASPHALT; }
  isPaved(c: number): boolean { return stony(c); }

  /** What people have under their shoes. */
  private stood(p: People): void {
    const sward = (this.doc.plants?.sward ?? []) as number[][];
    p.ground = (x, z) => this.ground(x, z, false);
    p.turf = (x, z) => { const g = sward[this.terrain.classAt(x, z)]; return g && g[1] > 0.3 && this.lift(x, z) < 0.01 ? Math.min(0.06, g[0] * 0.7) : 0; };
  }

  /** Something to ride, with somebody of that place on it. */
  async mount(kind: Car['kind']): Promise<Mount | null> {
    if (!this.people) {
      const kit = await loadKit(), f = this.doc.folk;
      this.people = new People(this.sky, kit, f ? { air: f.air, kin: f.kin, cc: (this.doc.place.cc ?? '').toUpperCase(), year: f.year } : undefined, f?.spots);
      this.stood(this.people);
      this.group.add(this.people.group);
    }
    if (!this.mounts) this.group.add((this.mounts = new Riders(this.people, this.doc)).group);
    this.mounts.ready(kind);
    const car = { id: 7919, kind, colour: 0x2f5b4a, seed: 7919, two: true, v: 0, brake: 0, came: 0, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oyaw: 0, y: 0, lean: 0, olean: 0, down: 1, odown: 1 } as Partial<Car> as Car;
    return { car, at: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, kind: kind as CarKind, colour: 0, seed: 7919, lights: 1, brake: 0, speed: 0 } };
  }

  /** Something that goes along on the visitor's own bicycle. */
  saddled(o: THREE.Object3D): void { this.mounts?.group.add(o); }

  /** How far p is over the ground, or over or beside the deck of a bridge, which the ground knows nothing of. */
  over(p: THREE.Vector3): number {
    const g = Math.max(0, p.y - this.terrain.height(p.x, p.z));
    return this.decks?.any && g > 3 ? Math.min(g, this.decks.from(p)) : g;
  }

  /** The map has some riverside paths a step out from the quay they run on, at the foot of its wall in the water. */
  private astray(x: number, z: number): boolean {
    const T = this.terrain, c = T.classAt(x, z);
    if (this.decks?.any && this.decks.low(x, z, T.height(x, z))) return true; // (with their heads in a bridge)
    return c === BED || (c === PAVING && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => T.classAt(x + i, z + j) === BED && T.height(x, z) < T.height(x + i, z + j) + 0.5));
  }

  private site: Site | null = null;
  /** Those on the pavement keep clear of whoever has sat down there. */
  private among(): void {
    const g = this.site, w = this.walkers;
    if (!g) return;
    const about = this.doings?.all.filter((k) => k.party.band && k.party.find).map((k) => ({ k, x: 0, z: 0, r: k.party.band! })) ?? [];
    w.round = { room: (x, z, r) => g.room(x, z, r), free: (x, z, r, steep) => g.free(x, z, r, steep), step: (x, z) => g.free(x, z, 0.3, 1, true), bands: (time) => about.filter((b) => { if (!b.k.here) return false; b.k.party.find!(time); b.x = b.k.party.x; b.z = b.k.party.z; return true; }) };
    w.standing.splice(0, w.standing.length, ...w.standing.filter((p) => (p.of ? g.room(p.x, p.z, 0.2) : g.empty(p.x, p.z, 0.3)) && !g.wet(p.x, p.z)));
  }

  /** Stand a car on the ground, on both its axles; of two decks one over the other, on the one about as high as `by`. */
  private settle(c: CarAt, up = false, by?: number): void {
    const at = (x: number, z: number): number => this.ground(x, z, up, false, by);
    const b = c.kind === 'bus' ? 3 : TWO.has(c.kind) ? 0.6 : 1.35, fx = Math.sin(c.yaw) * b, fz = Math.cos(c.yaw) * b, h = at(c.x + fx, c.z + fz), k = at(c.x - fx, c.z - fz);
    const l = at(c.x + Math.cos(c.yaw) * 0.8, c.z - Math.sin(c.yaw) * 0.8), r = at(c.x - Math.cos(c.yaw) * 0.8, c.z + Math.sin(c.yaw) * 0.8);
    c.y = (h + k) / 2;
    // no street is as steep as this: one axle is over the end of a deck, or a wall, and there a car hung in the air on its tail. Nor does one go on along the street under a bridge it has not come down from
    if (Math.abs(h - k) > STEEPEST * 2 * b || (up && by !== undefined && c.y < by - 4 && (this.decks?.height(c.x, c.z, false, by) ?? null) === null)) { c.y = GONE; c.pitch = c.roll = 0; return; }
    c.pitch = Math.atan2(h - k, 2 * b); // nose up
    c.roll = Math.max(-0.2, Math.min(0.2, Math.atan2(l - r, 1.6))); // its left side up
  }

  /** Step the street up to a time. The same time finds the same street, whatever was asked for before: it begins at nought in
   *  the first minutes, and later on, for a page left alone and come back to, at the last full minute. */
  private reach(time: number): void { atOnce(this.going(time)); }
  /** The same for a frame to come, in spells (breath.ts). */
  *steps(camera: THREE.PerspectiveCamera, time: number, unseen = false): Generator<void, void> {
    if (!this.cars && !this.people && !this.trams) return;
    this.hush(camera.position);
    yield* this.going(time, camera, unseen);
  }
  /** when the street was first looked at, by the page's clock */
  private first = 0;
  /** `unseen`: nobody else asks for this street meanwhile, so a step may be put down halfway. */
  private *going(time: number, camera?: THREE.PerspectiveCamera, unseen = false): Generator<void, void> {
    const want = (): number => Math.ceil((time - this.t0) / HALF) + 1;
    if (!this.k || want() < this.k - 1 || want() > this.k + 60 / HALF || (this.stale && (this.again || time === this.at || Math.abs(time - this.at) > 1))) {
      if (this.k || this.stale) this.start();
      if (unseen) yield;
      this.t0 = (time < 180 ? 0 : Math.floor(time / 60) * 60) - WARM * DT;
      this.k = 0;
      this.stale = this.again = false;
      this.traffic.since = this.first = time;
    }
    // while the clock is dragged about, whoever is out at both hours goes on from where they were
    if (this.stale) { const was = this.walkers; this.crew(); this.walkers.follow(was); this.among(); this.stale = false; this.seen.fill(NaN); }
    // the quarter of a minute the street has been going on for before anybody looks is walked in long strides too, by those who have only just been made
    if (camera) this.glance(camera);
    this.at = time;
    const { x, y, z } = this.eye, up = y - this.terrain.height(x, z);
    if (up < 60) this.traffic.anchor = { x, z };
    // (who is still coming down has not arrived)
    if (up > 12 && this.traffic.arriving && time < this.first + 15) this.traffic.since = time;
    this.walkers.visitor = up > 0.4 && up < 3.2 && !this.rider ? { x, z, r: 1.3 } : null;
    // (and while one still looks down from the air the first view is kept clear, or whoever has walked into it by then stands before one's face on landing)
    this.walkers.fresh = (!this.rider && (this.eyes.find((v) => Math.hypot(v.x - x, v.z - z) < 1.5) ?? (up > 12 ? this.eyes[0] : null))) || null;
    for (const n = want(); this.k < n; this.k++) {
      const t = this.t0 + (this.k + 1) * HALF, half = (this.k & 1) as 0 | 1;
      // (the long strides before anybody looks take some of them over the edge of what is kept clear)
      if (this.k === WARM * 2 && (this.t0 < 0 || this.walkers.fresh)) this.walkers.makeWay();
      const feet = this.traffic.feet;
      this.walkers.early = !!camera && this.k < WARM * 2 - 90;
      this.walkers.warming = !!camera && this.k < WARM * 2 - 12; // (the last steps are as short as those to come)
      this.walkers.step(t, half);
      // drivers look out for whoever rides among them too
      if (this.rider && this.traffic.feet !== feet) this.traffic.feet.add(this.rider.car.x, this.rider.car.z, this.rider.car);
      if (half) {
        if (unseen) { yield; yield* this.traffic.stepping(t); yield; } else this.traffic.step(t);
        if (this.trams && this.traffic.landed) { this.trams.aside(this.traffic.landed); this.traffic.landed = null; }
        if (this.trams && this.took && Math.hypot(this.took.x - this.eye.x, this.took.z - this.eye.z) < 8) this.trams.aside(this.took);
        if (this.trams) { this.trams.step(t, this.traffic.cars, this.traffic.riders, this.traffic.feet, this.eye); this.track(); }
      }
      yield;
    }
  }
  /** Where the visitor is who has got on a cable car (trams.ts), at a time that may not have been drawn yet. */
  aboard(time: number): ReturnType<Trams['aboard']> { if (!this.trams) return null; this.reach(time); return this.trams.aboard(this.back(time, 1)); }
  /** Have the cars know where the trams are. */
  private track(): void { if (this.trams) this.trams.mark((this.traffic.heavy = new Cells(12))); }
  /** How far back from the last step of one half, or of the cars, a time is: 0 at it, 1 at the one before. */
  private back(time: number, half: 0 | 1): number {
    const last = this.k - 1 - ((this.k - 1 - half) & 1);
    return Math.max(0, Math.min(1, (this.t0 + (last + 1) * HALF - time) / DT));
  }

  /** The hour by the clock there: who is out changes with it. */
  hour(ms: number): void {
    const at = new Date(ms), h = (at.getUTCHours() + at.getUTCMinutes() / 60 + this.offset + 24) % 24;
    this.doings?.hour(h); this.seen.fill(NaN);
    this.wares?.hour(h);
    this.throng?.hour(h);
    this.boats?.hour(h);
    this.lamps();
    // the street is begun again for every quarter of an hour the clock is moved
    if (Math.abs(((h - this.now + 36) % 24) - 12) >= 0.24) { this.now = h; this.stale = true; }
  }
  private ring: WorldDoc['rings'][0] | null = null;
  private lit = 0;
  /** The light of the lamps people have hung up over what they sell joins that of the street's, for as long as they are there. */
  private lamps(): void {
    if (!this.ring) return;
    const own = (this.doings?.all ?? []).flatMap((k) => (k.here && k.party.lamp ? [k.party.lamp] : []));
    // who is there comes and goes in one order, so that as many are the same
    // (what windows and boards throw beside the lamps follows the hour, in steps of an eighth)
    const glow = paneGlow(this.sky), step = own.length + Math.round(Math.log(glow) * 8) / 100;
    if (step !== this.lit) castLamps([...(this.furniture?.lights ?? []), ...own], this.ring, glow);
    this.lit = step;
  }
  /** The lit boards show their pictures now: the pavement before them takes the colours. */
  told = (): void => undefined;
  private at = NaN;
  /** hours that the clocks there are before Greenwich's, on the day it is */
  offset = 0;
  private now = 12;
  private stale = false;

  /** Another day's weather: everybody has on what one wears in it, and as many are out as would be. Being drawn as they are, people have it ready within a second or two
   *  and then all have it at once; `now` has it done before this returns. Call it when the day changes, or the warmth by some degrees: what falls from the sky by the minute is `hard`. */
  weather(w: Weather, now = false): void {
    if (!this.folk) return;
    this.people?.weather(w.air, now);
    this.coming = w;
    if (now || !this.people) this.turn(now);
  }
  /** Whether everybody has on what the weather last told asks for. */
  get dressed(): boolean { return !this.coming && (this.people?.dressed ?? true) && (this.doings?.settled ?? true); }
  /** They have changed: now for how many there are. */
  private turn(now = false): void {
    const w = this.coming, was = this.doc.folk;
    if (!w || !was) return;
    this.coming = null;
    // places that are full every day are so in most weather (photocopy/crush.py has the same share)
    const out = w.out ?? outIn(w.air), then = Math.max(0.15, was.out ?? outIn(was.air)), usual = (0.35 + 0.65 * out) / (0.35 + 0.65 * then);
    this.folk = { ...was, air: w.air, street: was.street * Math.min(2.5, out / then), usual };
    this.doings?.weather(w, now); this.seen.fill(NaN);
    if (this.throng) { this.throng.usual = usual; this.throng.hour(this.now); }
    this.lamps();
    this.stale = true;
  }

  /** a great storm has shut the streets: nobody drives, though the cars go on in secret, and are back when it is cleared */
  shut = false;
  /** How fast the quickest of those who drive or cycle by goes across the view of who stands at `e` and looks along `d`, radians a second at the most: nearer and faster is more. */
  goesBy(e: THREE.Vector3, d: THREE.Vector3): number {
    let most = 0;
    if (!this.shut) for (const all of [this.traffic.cars, this.traffic.riders]) for (const c of all) {
      if (c.v < 0.5 || c.s <= -1e5) continue;
      const x = c.x - e.x, z = c.z - e.z, off = Math.hypot(x, z), near = Math.max(1, Math.hypot(off, c.y - e.y) - c.len / 2);
      if (c.v / near > most && x * d.x + z * d.z > off * 0.3 - c.len / 2) most = c.v / near;
    }
    return most;
  }
  /** How hard it rains or snows now, 0 to 1 (rain.ts). */
  hard: () => number = () => 0;
  /** what people can take shelter under (trimmings.ts) */
  awnings: Trimmings['awnings'] = () => {};
  /** No car's middle is drawn nearer the eye than this, and a lorry's not till all of it is as far off. */
  private readonly berth = 5;
  /** Where a photographer stood: while the eye is there no traffic comes by, as nobody takes a photo with a van before the lens. A place
   *  somebody only named has its street as it is, but for the lane they would be run over in. */
  private quiets: Quiet[] = [];
  private quiet: Quiet | null = null;
  private readonly eye = new THREE.Vector3(NaN, 0, 0);
  /** Which of them the eye is at: within a few metres of it, and then until it has gone some way. */
  private hush(e: THREE.Vector3): void {
    const off = (q: Quiet): number => Math.hypot(q.x - e.x, q.z - e.z), was = this.quiet, now = was && off(was) < 8 ? was : this.quiets.reduce<Quiet | null>((a, q) => (off(q) < 4 && (!a || off(q) < off(a)) ? q : a), null);
    // from one place to another in no time: the street there has been kept clear for a while already
    const cut = !(this.eye.distanceTo(e) < 25);
    this.eye.copy(e);
    if (now === was) return;
    this.quiet = now;
    if (cut) { this.stale = true; this.again = true; } else this.traffic.hush(now);
  }
  private again = false;
  /** where somebody's own photo was taken, in a copy that didn't know of it */
  private took: { x: number; z: number } | null = null;
  /** Somebody's photo was taken there: the traffic keeps away as it does from a finished place's photos, and while the eye is there no tram drives over it. */
  photographed(x: number, z: number): void {
    if (this.took && Math.hypot(this.took.x - x, this.took.z - z) < 2) return;
    this.quiets = [{ x, z, r: 26 }, ...this.quiets.filter((q) => q !== this.took)];
    this.took = this.quiets[0];
    this.quiet = null;
    this.eye.x = NaN;
  }

  update(camera: THREE.PerspectiveCamera, time: number, height = innerHeight): void {
    this.trains?.update(camera, time);
    if (!this.furniture) return;
    this.furniture.update(camera, time, height);
    chooseGlints(camera, this.furniture.lights, this.shownCars, this.furniture.night);
    chooseSheen(camera, this.furniture.night * paneGlow(this.sky));
    if (!this.people) this.boats?.update(camera, time, null);
    if (!this.cars && !this.people && !this.trams) return;
    const e = camera.position;
    this.hush(e);
    this.glance(camera);
    this.reach(time);
    if (this.cars) {
      const a = 1 - this.back(time, 1);
      this.nearest(this.traffic.cars.filter((c) => !this.shut && c.s > -1e5 && Math.hypot(c.x - e.x, c.z - e.z) > (this.rider ? 1.5 : this.berth + Math.max(0, c.len / 2 - 2.4))), e.x, e.z, CAR_REACH, CARS, this.shownCars, this.moving, (c: Car, o) => {
        this.between(c, o, a);
        o.kind = c.kind as CarKind; o.colour = c.colour; o.seed = c.seed; o.brake = c.brake; o.speed = c.v;
        this.settle(o, aloft(c), c.y);
      }, (): CarAt => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, kind: 'sedan', colour: 0, seed: 0, lights: 1, brake: 0, speed: 0 }));
      this.cars.setMoving(this.shownCars);
      this.outer?.(e);
      this.cars.update(camera, time);
    }
    if (this.people) {
      const hard = this.hard();
      if (this.coming && this.people.dressed) this.turn();
      this.people.raining(hard);
      this.walkers.hard = hard;
      this.doings?.rain(hard, time, camera, this.awnings);
      this.throng?.rain();
      const none = this.life === 'none', still = !Street.goes(this.life), l = this.shownPeople, was = l.length > this.placed;
      if (!still) { this.placed = 0; this.crowd(camera, time); }
      else {
        this.halted ??= time;
        camera.updateMatrixWorld();
        // (bodies and clothes may still be on their way for a while after the eye has come to rest)
        if (!this.stayed(camera) || !this.dressed || this.walkers.waiting) this.quietly = 0; else this.quietly++;
        if (this.quietly < 2) { this.crowd(camera, this.halted); this.placed = l.length; }
        l.length = this.placed;
      }
      this.ride(camera, time);
      this.boats?.update(camera, time, none ? null : l);
      this.trams?.update(camera, this.back(time, 1), none ? null : l);
      if (!still || this.quietly < 90 || !this.people.ready) { this.people.set(l); this.people.update(camera, this.halted ?? time, time, still ? this.placed : 0); }
      // (while all else is at a stand only whoever is on two wheels, in a boat or in a tram is seen to)
      else if (was || l.length > this.placed) { this.people.set(l); this.people.update(camera, this.halted ?? time, time, this.placed, true); }
      else this.people.look(time);
    } else this.trams?.update(camera, this.back(time, 1), null);
  }

  private readonly shownRiders: CarAt[] = [];
  private readonly wheeling: CarAt[] = [];
  /** Those on two wheels, after everybody on foot: nobody on the pavement steps aside for them. */
  private ride(camera: THREE.PerspectiveCamera, time: number): void {
    if (!this.mounts) return;
    const e = camera.position, a = 1 - this.back(time, 1), few = !Street.goes(this.life); // (where people stand, riders are nearly all there is to do in a frame)
    this.mounts.begin(camera);
    this.nearest(this.traffic.riders.filter((c) => !this.shut && c.s > -1e5 && Math.hypot(c.x - e.x, c.z - e.z) > (this.rider ? 0.7 : 2)), e.x, e.z, few ? FEW_REACH : RIDE_REACH, few ? FEW : RIDERS, this.shownRiders, this.wheeling, (c: Car, o) => {
      this.between(c, o, a);
      o.kind = c.kind as CarKind;
      this.settle(o, aloft(c), c.y);
      this.mounts!.put(c, a, o, time, this.shownPeople);
    }, (): CarAt => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, kind: 'sedan', colour: 0, seed: 0, lights: 1, brake: 0, speed: 0 }));
    if (this.rider) this.mounts.put(this.rider.car, 1, this.ridden ?? this.rider.at, time, this.shownPeople, this.rider.placed);
    this.mounts.end();
    if (this.guest && Math.hypot(this.guest.x - e.x, this.guest.z - e.z) < 260) this.shownPeople.push(this.guest);
  }
  /** Where one is `a` of the way through a step. */
  private between(c: Car, o: CarAt, a: number): void {
    o.x = c.ox + (c.x - c.ox) * a; o.z = c.oz + (c.z - c.oz) * a;
    o.yaw = c.oyaw + Math.atan2(Math.sin(c.yaw - c.oyaw), Math.cos(c.yaw - c.oyaw)) * a;
  }

  private readonly near: { d: number; o: unknown }[] = [];
  /** Leave the people out of the next drawings, or have them back: a photo must not stick to somebody passing by. */
  empty(yes: boolean): void {
    if (this.people) this.people.group.visible = !yes;
    if (this.mounts) this.mounts.group.visible = !yes;
    if (this.trains) this.trains.group.visible = !yes;
    if (this.doings) this.doings.group.visible = !yes;
    if (this.wares) this.wares.group.visible = !yes;
    if (this.throng) this.throng.group.visible = !yes && this.life !== 'none';
    if (this.boats) this.boats.group.visible = !yes;
    this.trams?.empty(yes);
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

  private readonly tally = new Uint32Array(512);
  /** How near somebody counts as being, when not everybody can be drawn: nobody close by is ever left out, and beyond that those with the least luck are first. */
  private static rank(d: number, luck: number): number { return d < ALL ? 0 : ALL + (d - ALL) * luck; }

  private readonly hills = new Map<number, Float32Array | null>();
  /** How a walk climbs at each metre, or nothing where it is all but level. */
  private hill(w: Walk): Float32Array | null {
    let g = this.hills.get(w.id);
    if (g === undefined) {
      const n = Math.floor(w.len) + 1, h = new Float32Array(n), a: At = { x: 0, z: 0, dx: 0, dz: 0 };
      for (let i = 0; i < n; i++) { along(w, i, a); h[i] = this.ground(a.x, a.z, w.deck); }
      const over = (i: number, r: number): number => { const p = Math.max(0, i - r), q = Math.min(n - 1, i + r); return (h[q] - h[p]) / Math.max(1, q - p); };
      // (a flight of steps begins at once. A street that seems to drop for two metres and no more has a fault in its survey, and nobody on it leans back)
      g = h.map((_, i) => { const near = over(i, 2), far = w.c === 'steps' ? near : over(i, 6); return near * far > 0 ? Math.sign(near) * Math.min(Math.abs(near), Math.abs(far)) : 0; });
      this.hills.set(w.id, g.some((v) => Math.abs(v) > 0.07) ? g : (g = null));
    }
    return g;
  }
  /** Walking up or down: feet that find the ground where it is, and a back that leans to it. */
  private climb(o: PersonAt, g: number): void {
    const s = this.people!.scale(o), k = smooth(0.06, 0.12, Math.abs(g)), way = g > 0.3 ? 'steep' : g > 0 ? 'up' : g < -0.29 ? 'drop' : 'down', still = 1 - smooth(0.1, 0.5, o.speed);
    // one length of stride the whole way, a little short for the flat and a little long for the slope
    o.pace = 1.3 * s; o.phase /= 0.94;
    if (!k) return;
    const turn = o.phase / (cycleOf(2) * s);
    if (k > 0.5) { o.act = way; o.turn = turn; o.next = 'left'; o.nextTurn = 0; o.over = still; }
    else { o.next = way; o.nextTurn = turn; o.over = k * (1 - still); }
  }
  /** People go in ones, twos and small groups: two abreast where there is room, one behind the other where there is not. */
  /** Tell those on foot who is looked at: a little wider and further than they are drawn (crowd). */
  private glance(camera: THREE.PerspectiveCamera): void {
    const M = camera.matrixWorld.elements, fx = -M[8], fz = -M[10], n = Math.hypot(fx, fz), t = Math.tan((camera.fov * Math.PI) / 360), wide = Math.atan(t * Math.max(1, camera.aspect) * 1.1) + Math.asin(Math.min(1, Math.abs(M[9]))) + 0.35;
    this.walkers.glance = Street.every ? null : { x: camera.position.x, z: camera.position.z, up: Math.max(0, camera.position.y - this.terrain.height(camera.position.x, camera.position.z) - 3), fx: fx / (n || 1), fz: fz / (n || 1), cos: wide > 1.5 || n < 0.5 ? -2 : Math.cos(wide), reach: FOOT_REACH * Math.max(1, Math.tan((25 * Math.PI) / 180) / t) + 30 };
  }
  private static readonly every = /[?&](hold|still|walkers=all)\b/.test(location.search);

  private crowd(camera: THREE.PerspectiveCamera, time: number): void {
    const e = camera.position, out = this.shownPeople, pool = this.walking, near = this.near, all = this.tally, { rank } = Street;
    near.length = out.length = 0;
    all.fill(0);
    const doing = this.doings?.about(camera, time) ?? [];
    // (chairs and stalls stay where they are when nobody is there)
    if (this.life === 'none') { this.doings?.show(camera, time, () => false, out); this.wares?.show(camera); out.length = 0; return; }
    // where a crowd fills the square nobody strolls or sits about
    if (this.throng) for (let i = doing.length - 1; i >= 0; i--) if (this.throng.holds(doing[i].party.x, doing[i].party.z)) doing.splice(i, 1);
    for (const k of doing) if (k.here) all[Math.min(511, Math.floor(rank(k.d, k.luck)))] += k.party.people.length;
    // of those on their way, whoever is out of view and throws no shadow into it is not wanted
    const M = camera.matrixWorld.elements, bx = -M[8], by = -M[9], bz = -M[10], n0 = Math.hypot(bx, bz), wide = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect) * 1.1) + Math.asin(Math.min(1, Math.abs(by))), cos = wide > 1.5 || n0 < 0.5 ? -2 : Math.cos(wide) * n0;
    const reach = (FOOT_REACH * Math.max(1, Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360))) ** 2, see = (w: { x: number; z: number }, size: number, luck: number): void => {
      const dx = w.x - e.x, dz = w.z - e.z, q = dx * dx + dz * dz;
      if (q > reach || this.throng?.holds(w.x, w.z)) return;
      const d = Math.sqrt(q);
      if (d > ALL && dx * bx + dz * bz < cos * d) return;
      const r = rank(d, luck);
      near.push({ d: r, o: w });
      all[Math.min(511, Math.floor(r))] += size;
    };
    for (const w of this.walkers.list) see(w, w.size, w.luck);
    for (const w of this.walkers.standing) see(w, 1, w.luck);
    if (e.y - this.terrain.height(e.x, e.z) < CALL_UP) {
      for (const w of this.walkers.around(e.x, e.z)) see(w, 1, w.luck);
      for (const w of this.farther?.folk(e, this.walkers.rim) ?? []) see(w, 1, w.luck);
    }
    let line = 0;
    for (let n = 0; line < 512 && (n += all[line]) <= (this.doc.folk?.crush ? FOOT_CRUSH : FOOT); line++);
    line = Math.max(line, 1); // nobody close by is left out, though they alone be more than that
    this.doings?.show(camera, time, (k) => rank(k.d, k.luck) < line, out);
    this.wares?.show(camera);
    // whoever stands in a crowd is there before those on their way come by and step round them
    const alone = out.length;
    this.throng?.show(camera, time, out);
    let used = 0;
    const put = (x: number, z: number, yaw: number, speed: number, phase: number, seed: number, pace: number, clan?: number, blood?: boolean, child?: boolean, female?: boolean, up = false, name: number | object = seed, rests = false): PersonAt => {
      this.high[used] = up; this.names[used] = name; this.rests[used] = rests;
      const o = (pool[used++] ??= { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed: 0 }) as PersonAt;
      o.act = undefined; o.turn = undefined; o.halted = undefined; o.over = 0;
      o.x = x; o.y = this.ground(x, z, up); o.z = z; o.yaw = yaw; o.speed = speed; o.phase = phase; o.seed = seed; o.pace = pace; o.clan = clan; o.nth = undefined; o.blood = blood; o.child = child; o.female = female; o.brolly = undefined;
      out.push(o);
      return o;
    };
    const A = [1 - this.back(time, 0), 1 - this.back(time, 1)], wetness = smooth(0.05, 0.45, this.people!.rain.value as number);
    for (const n of near) {
      if (n.d >= line) continue;
      const w = n.o as Walker;
      if (!w.walk) { const s = n.o as Stander; if (s.up || !this.astray(s.x, s.z)) this.stop(put(s.x, s.z, s.yaw, 0, 0, s.seed, 1.3, s.clan, undefined, undefined, undefined, s.up, s, true), s, time); continue; }
      const a = Walkers.along(w, A[w.half]), x = w.ox + (w.x - w.ox) * a, z = w.oz + (w.z - w.oz) * a, yaw = w.oyaw + Math.atan2(Math.sin(w.yaw - w.oyaw), Math.cos(w.yaw - w.oyaw)) * a, came = w.came - w.v * DT * (w.long ?? 1) * (1 - a);
      const hill = this.hill(w.walk), wide = w.walk.half > 0.55 ? 1 : 0.35, tail = w.otail + (w.tail - w.otail) * a, fx = Math.sin(tail), fz = Math.cos(tail);
      // some that go together are a family, the grown ones first; the rest are of an age
      const kids = w.size > 1 && hash(w.id, 95) < Math.min(0.55, this.young * 2.2) ? (w.size > 2 && hash(w.id, 96) < 0.6 ? 2 : 1) : 9;
      // two under one umbrella go close together, and those who each have one keep it off the other's
      const one = w.size === 2 && kids > 1 && hash(w.id, 98) < 0.5, apart = 0.33 + (one ? -0.07 : 0.14) * wetness;
      for (let i = 0; i < w.size; i++) {
        // side by side in pairs, the second pair a step behind; on a narrow pavement one behind the other
        const row = i >> 1, pair = w.size - row * 2 > 1, side = pair ? (i % 2 ? apart : -apart) * wide : 0, back = wide < 1 ? i * 0.92 + hash(w.id * 5 + i, 93) * 0.16 : row * 0.95 + (pair && i % 2 ? hash(w.id, 93) * 0.22 : 0);
        const X = x - fz * side - fx * back, Z = z + fx * side - fz * back;
        if (!w.walk.deck && this.astray(X, Z)) continue;
        const o = put(X, Z, yaw, w.v, came + hash(w.id * 5 + i, 94) * 1.4, w.id * 7 + i * 131, w.pace, w.size > 1 ? w.id : undefined, kids < 9, i >= kids, kids < 9 && i < kids ? (kids > 1 ? i === 0 : hash(w.id, 97) < 0.7) : undefined, w.walk.deck, w.id * 8 + i);
        if (w.walk.c === 'steps') o.y += 0.1; // the treads lie over the slope that is under them
        o.nth = i;
        if (one) o.brolly = i === 1;
        if (hill && !(wetness && this.people!.shelters(o))) this.climb(o, hill[Math.max(0, Math.min(hill.length - 1, Math.round(w.s)))] * w.dir);
      }
    }
    const from = out.length - used, raw = this.raw;
    for (let i = 0; i < out.length; i++) { raw[i * 3] = out[i].x; raw[i * 3 + 1] = out[i].y; raw[i * 3 + 2] = out[i].z; }
    this.apart(out, from, e, 48 * Math.max(1, Math.sqrt(reach) / FOOT_REACH));
    if (this.rider) this.dodge(out, from, this.rider.car);
    this.elbow(out, alone, from, e);
    untangle(this.order, this.asides);
    this.slide(out, from, e, time);
  }
  /** where everybody was before they made room for each other, and who those on the pavement are */
  private readonly raw: number[] = [];
  private readonly names: (number | object)[] = [];
  /** how far out of their way each was in the last picture */
  private lately = new Map<number | object, [x: number, z: number]>();
  private former = new Map<number | object, [x: number, z: number]>();
  private slid = NaN;
  /** Nobody is here in one picture and a step to the side in the next. Who makes room for whom is worked out afresh for each, and a hair's breadth can turn it
   *  round: they were seen to twitch by up to a metre. So they move over from where they were at the pace of a side step, and those next to the eye a little faster. */
  private slide(out: PersonAt[], from: number, e: THREE.Vector3, time: number): void {
    const went = time - this.slid, fresh = !(went >= 0 && went < 1), dt = this.halted !== null ? 1 / 30 : went, { raw, lately, former } = this;
    this.slid = time;
    former.clear();
    for (let i = 0; i < out.length; i++) {
      const o = out[i], key = i < from ? o : this.names[i - from], was = fresh ? undefined : lately.get(key), x = raw[i * 3], z = raw[i * 3 + 2];
      let mx = o.x - x, mz = o.z - z;
      if (was) {
        const u = mx - was[0], v = mz - was[1], d = Math.hypot(u, v), most = dt * (Math.hypot(x - e.x, z - e.z) < 5 ? 2.4 : 0.8);
        if (d > most) {
          mx = was[0] + (u / d) * most; mz = was[1] + (v / d) * most;
          const up = i >= from && this.high[i - from];
          o.x = x + mx; o.z = z + mz; o.y = raw[i * 3 + 1] + this.ground(o.x, o.z, up) - this.ground(x, z, up);
        }
      }
      if (mx || mz || was) former.set(key, [mx, mz]);
    }
    this.lately = former; this.former = lately;
  }
  /** How somebody stands who has stopped on their way: as they were told, or in a ring in which one after another has the word. */
  private stop(o: PersonAt, s: Stander, time: number): void {
    o.act = s.act; o.nth = s.of! > 1 ? s.nth : undefined;
    if (s.steps) o.y += 0.1;
    if (s.foot === undefined) s.foot = (!s.up && footed((x, z) => this.ground(x, z, false), s.x, s.z, s.yaw)) || null;
    // (one foot higher than the other, or the lower one hangs in the air)
    if (s.foot && (!s.act || UPRIGHT.has(s.act))) { o.act = s.foot; return; }
    if (s.go !== undefined) { o.halted = s.go; return; }
    if (!(s.of! > 1) || s.act) return;
    const t = time / 7 + hash(s.clan!, 68) * 40, u = t % 1;
    if (Math.floor(t) % s.of! === s.nth) { o.next = 'talk'; o.nextTurn = time / this.people!.round('talk') + s.nth! * 0.31; o.over = smooth(0, 0.1, u) * (1 - smooth(0.9, 1, u)); }
  }
  private readonly order: Aside[] = [];
  private readonly asides = (p: Aside, most: number): void => this.aside(p, most);
  /** which of those on the pavement are up on a bridge */
  private readonly high: boolean[] = [];
  /** and which of them stand there */
  private readonly rests: boolean[] = [];
  private readonly meet: number[] = [];
  /** Nobody walks through anybody: whoever is on their way steps aside for those they meet, a little for one who does the same and
   *  more for one who stands or is busy. How far depends only on where all are, so that it grows and goes as they pass. */
  private apart(out: PersonAt[], from: number, eye: THREE.Vector3, sharp: number): void {
    const l = this.order, SHOULDERS = 0.58 + 0.22 * smooth(0.05, 0.45, this.people!.rain.value as number), CLOSE = 0.46;
    let m = 0;
    for (let i = 0; i < out.length; i++) {
      const o = out[i];
      // further off nobody can tell
      if (Math.abs(o.x - eye.x) > sharp || Math.abs(o.z - eye.z) > sharp || Math.abs(o.y - eye.y) > sharp) continue;
      const e = (l[m++] ??= { o, free: false, held: false, up: false, x: 0, z: 0, mx: 0, mz: 0 });
      e.o = o; e.free = i >= from && !this.rests[i - from]; e.held = i >= from ? !e.free : !!o.act && !LOOSE.test(o.act); e.up = i >= from && this.high[i - from]; e.x = o.x; e.z = o.z;
    }
    l.length = m;
    l.sort((p, q) => p.x - q.x);
    // those near enough to meet, found once
    const near = this.meet;
    let n = 0;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && l[j].x - l[i].x < 1.9; j++) {
      const p = l[i], q = l[j];
      if ((p.free || q.free) && Math.abs(q.z - p.z) < 1.9 && Math.abs(q.o.y - p.o.y) < 1.2) { near[n++] = i; near[n++] = j; }
    }
    const give = (p: Aside, q: Aside, turn: number): void => {
      if (!p.free) return;
      const { o } = p, dx = q.o.x - o.x, dz = q.o.z - o.z, goes = o.speed > 0.05, moves = q.o.speed > 0.05, both = q.free && goes === moves ? 0.5 : 1;
      if (turn === 0 && goes) {
        if (o.clan !== undefined && o.clan === q.o.clan) return;
        // on whichever side is nearer already
        const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), f = dx * fx + dz * fz, r = dx * fz - dz * fx, k = (SHOULDERS - Math.abs(r)) * smooth(1.45, 0.45, Math.abs(f)) * both;
        if (k > 0) { const w = r > 0 || (r === 0 && o.seed > q.o.seed) ? -k : k; p.mx += fz * w; p.mz -= fx * w; }
      } else if (goes || !q.free || !moves) {
        const d = Math.hypot(dx, dz) || 1e-3, k = (CLOSE - d) * both;
        if (k > 0) { p.mx -= (dx / d) * k; p.mz -= (dz / d) * k; }
      }
    };
    // first past each other's shoulders; then whoever came too near to somebody else by it, their own company too, makes room again
    for (let turn = 0; turn < 3; turn++) {
      for (const p of l) p.mx = p.mz = 0;
      for (let k = 0; k < n; k += 2) { const p = l[near[k]], q = l[near[k + 1]]; give(p, q, turn); give(q, p, turn); }
      for (const p of l) this.aside(p, turn ? 0.25 : 0.5);
    }
  }
  /** Out of the way of whoever comes riding: to the side they are on already, the nearer it is the further. */
  private dodge(out: PersonAt[], from: number, c: Car): void {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    for (let i = from; i < out.length; i++) {
      const o = out[i], dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz;
      if (f < -1.4 || f > 7 + c.v || Math.abs(o.y - c.y) > 1.5) continue;
      const r = dz * fx - dx * fz, k = (1.05 - Math.abs(r)) * smooth(7 + c.v, 1.5 + c.v * 0.35, f) * smooth(-1.4, -0.4, f);
      if (k <= 0) continue;
      const w = r > 0 || (r === 0 && o.seed & 1) ? k : -k;
      this.aside({ o, free: true, up: this.high[i - from], x: o.x, z: o.z, mx: -fz * w, mz: fx * w }, 1.05);
    }
  }
  /** In a crowd people make room for whoever looks on among them, as for anybody else who stands there. */
  private elbow(out: PersonAt[], from: number, walking: number, e: THREE.Vector3): void {
    // whoever stood within 3.4 m stands between 2.2 and 3.4 m off, so that nobody ends up in another; whoever sits keeps their chair
    for (let i = from; i < out.length; i++) {
      const o = out[i], dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz), sits = /^sit/.test(o.act ?? ''), ROOM = sits ? 0.8 : 3.4, NEAREST = sits ? 0.8 : 2.2;
      if (d >= ROOM || e.y < o.y - 0.3 || e.y > o.y + 2.6) continue;
      const k = (NEAREST + d * (1 - NEAREST / ROOM) - d) * smooth(2.6, 2.0, e.y - o.y), a = hash(o.seed, 99) * 6.283, ux = d > 0.05 ? dx / d : Math.sin(a), uz = d > 0.05 ? dz / d : Math.cos(a);
      this.aside({ o, free: true, up: i >= walking && this.high[i - walking], x: o.x, z: o.z, mx: ux * k, mz: uz * k }, NEAREST);
    }
  }
  /** One step to the side, no further than the wall or the kerb. */
  private aside(p: Aside, most: number): void {
    const { o, mx, mz } = p, m = Math.hypot(mx, mz);
    if (m < 1e-3) return;
    const x = o.x, z = o.z, ux = mx / m, uz = mz / m, T = this.terrain, road = p.up || T.classAt(x, z) === ASPHALT;
    const shut = (d: number): boolean => !!this.plan?.solid(x + ux * (d + 0.25), z + uz * (d + 0.25)) || (!road && T.classAt(x + ux * d, z + uz * d) === ASPHALT);
    let far = Math.min(most, m);
    if (shut(far)) { let h = far / 2; for (far = 0; h > 0.02; h /= 2) if (!shut(far + h)) far += h; }
    o.x += ux * far; o.z += uz * far;
    o.y += this.ground(o.x, o.z, p.up) - this.ground(x, z, p.up);
  }
}
