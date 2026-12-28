// What stands on the pavement and where: things the map has, turned to face the road, and lamps, signs, wires and covers
// put where that country would have them.
import { BED } from './plant-ground';
import * as THREE from 'three/webgpu';
import * as P from './props';
import { Litter } from './litter';
import { ahead } from './doings-site';
import * as S from './roadside-shapes';
import { PARKED, Rows, type Put } from './scooters';
import { platesOf } from './bike-plates';
import { Glow, Lid, Stock, halos, plates, propMaterial, wires, type Halo, type Plate, type Wire } from './instances';
import { castLamps, lampPower, paned, paneGlow, type Light } from './lamplight';
import { fountainLights } from './fountains';
import { ASPHALT, PAVING, Cells, along, hash, lampsAt, walkAt, walkTime, type Arm, type At, type Built, type Ground, type Node, type Road, type Roads, type Signal, type Slot } from './roads';
import { paint, sideOf, type Side } from './roadside-look';
import { UMBRELLA, leaves, pole, poleLook, strings, type Can, type Line } from './roadside-poles';
import { openRoad } from './roadside-open';
import { kiosks } from './kiosks';
import { Signs } from './roadside-signs';
import { HALF, Iron, feet, sheets, type Foot, type Sheet } from './sidewalk-iron';
import type { Floor } from './floor';
import { Maps, PITCH, POST, dock, hire, kiosk, wand, type Post, type Station } from './docks';
import type { Walks } from './walks';
import type { WorldDoc } from './load';
import type { Sky } from './sky';
import { hushed } from './hushed';
import { stand } from './told-things';

const set = (s: string): Set<string> => new Set(s.split(' '));
const GRATES = set('FR BE LU CH ES PT IT AR UY CL CN KR SG AE QA'), LONG = set('US CA'); // who lays iron round a street tree, and who gives it a long bed of soil
/** old towns, with lanes too narrow for posts: lamps on the walls, or on wires between the houses. The table of roads does not say */
const OLD = set('GB IE FR DE NL BE LU ES PT IT CH AT DK SE NO FI IS PL CZ SK HU SI HR RS BA ME MK AL GR BG RO MD UA BY LT LV EE RU GE AM AZ TR CY MT MC AD SM VA LI XK MA TN DZ IL');
const COBBLE = 12;
/** what dirt gathers round the foot of, and how broad that is */
const FOOT: [RegExp, number][] = [[/^lamp/, 0.17], [/^(pole|mast)/, 0.16], [/^(post|walk post|sign post|meter)/, 0.05], [/^(hydrant|bollard|bin)/, 0.16], [/^sacks/, 0.8], [/^(cabinet|cupboard)/, 0.3]];
/** where a street of shops has its wires hung from house to house */
const STRUNG = new Set('IN BD NP PK LK'.split(' '));
const EAST = set('JP KR TW');
/** where a lamp on a wall is an iron lantern; elsewhere it is a plain head on an arm */
const LANTERNS = new Set([...OLD, ...set('MX GT NI CR PA CU DO PR CO EC PE BO CL AR UY PY BR EG SY JO')]);
const WEST = set('US-CA US-WA US-OR US-HI US-NV US-AZ US-NM US-TX US-ID US-AK');
/** diodes in most of their street lamps by now, whatever the table says of the country */
const CHANGED = set('US-CA US-NY US-MA US-WA US-IL US-DC');

/** which of seven bars make each figure: top, upper right, lower right, foot, lower left, upper left, middle */
const BARS = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
/** Seconds still to go of the time to finish crossing in, or -1. As walkAt in roads.ts has it. */
function walkLeft(g: Signal, phase: 0 | 1, width: number, time: number): number {
  const [u, len] = walkTime(g, phase, time);
  return walkAt(g, phase, width, time) === 2 ? Math.floor(len - 5 - u) : -1;
}

export interface Spot { x: number; z: number; yaw: number }
const facing = (dx: number, dz: number): number => Math.atan2(dx, dz);

/** Is a spot within an outline, x z x z ...? */
function inside(q: number[], x: number, z: number): boolean {
  let on = false;
  for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > z !== q[j + 1] > z && x < ((q[j] - q[i]) * (z - q[i + 1])) / (q[j + 1] - q[i + 1]) + q[i]) on = !on;
  return on;
}

export class Furniture {
  readonly group = new THREE.Group();
  /** how many of each came from the map and how many did not */
  readonly count = { lamps: 0, filled: 0, mapped: 0, poles: 0, signals: 0, signs: 0, covers: 0, bikes: 0, markers: 0, rails: 0, small: 0, docks: 0, hired: 0, litter: 0 };
  /** how this country does it */
  readonly side: Side;
  readonly signs: Signs;
  /** poles that lights hang from, for whatever else can be fixed to them */
  readonly masts: { x: number; y: number; z: number; yaw: number; node: Node }[] = [];
  /** things made in one piece, to be drawn as they are */
  readonly whole: THREE.InstancedBufferGeometry[] = [];
  private readonly stocks = new Map<string, Stock>();
  /** what is put up now is what a photo shows there */ private telling = false;
  /** every street lamp's light */
  readonly lights: Light[] = [];
  /** how far night has fallen, 0 to 1 */
  get night(): number { return this.sky.darkness.value; }
  readonly glows: Halo[] = [];
  readonly lines: Wire[] = [];
  private readonly covers: Plate[] = [];
  private readonly sheets: Sheet[] = [];
  private readonly scraps = new Litter();
  private readonly clocks: { g: Signal; phase: 0 | 1; width: number }[] = [];
  private readonly taken = new Cells<{ x: number; z: number; r: number; lamp: boolean }>(16);
  private readonly paths = new Cells<{ x: number; z: number; dx: number; dz: number; half: number }>(8);
  glow!: Glow;
  private halo: THREE.Mesh | null = null;
  private beyond: THREE.Mesh | null = null;
  private maps: Maps | null = null;
  private readonly posts: Post[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private readonly p: At = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly cc: string;
  private readonly rc: string;
  readonly keep: number;
  /** where the benches stand, for whoever sits on them */
  readonly benches: { x: number; y: number; z: number; yaw: number }[] = [];

  constructor(readonly doc: WorldDoc, readonly ground: Ground & { /** how far the pavement stands over the road here */ lift?(x: number, z: number): number; /** is there a bridge overhead? */ under?(x: number, z: number): boolean; /** how high the street lies, whatever passes over it */ bare?(x: number, z: number): number; /** the earth that lies about */ lying?: Floor | null }, private readonly sky: Sky, readonly roads: Roads, private readonly walks: Walks, readonly built: Built) {
    this.cc = (doc.place.cc ?? '').toUpperCase();
    this.rc = (doc.place.rc ?? '').toUpperCase();
    this.keep = roads.left ? -1 : 1;
    this.side = sideOf(doc, roads.left);
    this.signs = new Signs(this);
    if (doc.told) { const p = this.signs.plates, face = p.face.bind(p), words = p.words.bind(p); p.face = (b, q, k) => { if (this.telling || !hushed(doc.told, 'sign', q.x, q.z)) face(b, q, k); }; p.words = (w, q, ...more) => { if (this.telling || !hushed(doc.told, 'sign', q.x, q.z)) words(w, q, ...more); }; }
  }

  /** Put everything where it belongs, and make it; it can be put down at every `yield` (breath.ts). */
  *place(trunks: [number, number][] = [], slots: Slot[] = [], rows: Rows | null = null, bikes: Set<number> = new Set(), stations: Station[] = []): Generator<void, void> {
    const { doc, built } = this;
    for (const w of this.walks.walks) for (let s = 0; s <= w.len; s += 2) { along(w, s, this.p); this.paths.add(this.p.x, this.p.z, { ...this.p, half: w.half }); }
    yield;
    for (const [x, z] of trunks) this.take(x, z, 0.35);
    for (const [x, z] of doc.drives?.mouths ?? []) this.take(x, z, 2.9); // nothing stands before a drive
    this.mapped();
    yield;
    for (const q of stations) this.station(q);
    this.signals();
    yield;
    this.signs.lay();
    yield;
    this.poles();
    yield;
    this.fill();
    yield;
    kiosks(this, this.cc);
    yield;
    if (rows) this.twoWheelers(rows, slots, bikes);
    yield;
    openRoad(this);
    yield;
    this.pavement();
    yield;
    this.lids();
    yield;
    this.litter();
    yield;
    this.pits(trunks);
    yield;
    if (this.doc.told) { this.telling = true; stand(this, this.doc.told); }
    this.glow = new Glow(this.sky, this.clocks.length, this.side.american);
    const mat = propMaterial(this.glow, false, this.plated), glass = propMaterial(this.glow, true);
    for (const [k, s] of this.stocks) { s.build(k === 'glass' ? glass : mat, this.group); yield; }
    this.scraps.build(mat, this.group);
    for (const g of this.whole) { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.group.add(m); }
    this.signs.build();
    yield;
    if (this.lines.length) this.group.add(wires(this.lines, this.glow));
    if (this.covers.length) this.group.add(plates(this.covers, this.cc, this.ground.lying));
    yield;
    if (this.sheets.length) this.group.add(sheets(this.sheets));
    const dirty: Foot[] = [];
    for (const [kind, s] of this.stocks) { const r = FOOT.find(([k]) => k.test(kind))?.[1]; if (r) for (let i = 0; i < s.at.length; i += 4) dirty.push({ x: s.at[i], y: s.at[i + 1], z: s.at[i + 2], r, seed: hash(i, 91) }); }
    if (dirty.length) this.group.add(feet(dirty));
    yield;
    if (this.posts.length) this.group.add((this.maps = new Maps(doc, this.posts, (x, z) => built.solid(x, z))).mesh);
    yield;
    if (this.glows.length) { this.halo = halos(this.glows, this.glow); this.group.add(this.halo); }
    yield;
    this.lights.push(...fountainLights(doc.fountains));
    if (this.lights.length || paned()) castLamps(this.lights, doc.rings[0], paneGlow(this.sky));
  }

  // ------------------------------------------------------------------------------------------------------- finding room

  stock(kind: string, make: () => P.Prop): Stock {
    let s = this.stocks.get(kind);
    if (!s) {
      const mine = (s = new Stock(make())), add = mine.add.bind(mine);
      if (this.doc.told) mine.add = (x, y, z, yaw, more) => { if (this.telling || !hushed(this.doc.told, kind, x, z)) add(x, y, z, yaw, more); };
      this.stocks.set(kind, s);
    }
    return s;
  }
  take(x: number, z: number, r: number, lamp = false): void { this.taken.add(x, z, { x, z, r, lamp }); }
  /** Where a photo looks out over whatever would stand tall: nothing is made up that it shows not to be there. */
  private overlooked(x: number, z: number): boolean {
    this.seen ??= (this.doc.overlooked ?? []).map((o) => ({ ...o, on: Uint8Array.from(atob(o.bits), (c) => c.charCodeAt(0)) }));
    return (this.ahead ??= ahead(this.doc))(x, z) || this.seen.some((o) => {
      const i = Math.floor((x - o.x) / o.cell), j = Math.floor((z - o.z) / o.cell), k = j * o.n + i;
      return i >= 0 && j >= 0 && i < o.n && j < o.n && ((o.on[k >> 3] >> (7 - (k & 7))) & 1) === 1;
    });
  }
  private ahead: ReturnType<typeof ahead> | null = null;
  private seen: { x: number; z: number; cell: number; n: number; on: Uint8Array }[] | null = null;
  clear(x: number, z: number, r: number): boolean {
    let ok = true;
    this.taken.near(x, z, r + 3, (t) => { if (Math.hypot(t.x - x, t.z - z) < r + t.r) ok = false; });
    return ok;
  }
  /** Where people walk along a street. */
  onWalk(x: number, z: number): boolean {
    let on = false;
    this.paths.near(x, z, 4, (p) => { if (Math.hypot(p.x - x, p.z - z) < p.half + 0.15) on = true; });
    return on;
  }
  /** How high a road on the ground lies here: a rail beside it stays under the bridge that crosses it. */
  low(x: number, z: number): number { return this.ground.bare && this.ground.under?.(x, z) ? this.ground.bare(x, z) : this.ground.height(x, z); }

  open(x: number, z: number, road: Road | null = null): boolean {
    if (this.built.solid(x, z) || this.before(x, z) || this.doc.bare?.some((q) => inside(q, x, z))) return false;
    if (road && !road.deck && this.ground.under?.(x, z)) return false; // what belongs to the street below would come up through the bridge
    if (this.up(x, z)) { // but bricks and setts are road
      const r = this.ground.lift!(x, z) < 0.095 ? this.roads.beside(x, z, 9) : null;
      return !r || r.d > r.road.w / 2 - 0.6;
    }
    if (this.ground.classAt(x, z) === BED) return false; // a street drawn past the water's edge
    // off the kerb is on the road, this one's or another's
    const r = this.roads.beside(x, z, 9), kerbed = this.kerbed(x, z);
    if (kerbed && road || r && r.d < (kerbed ? r.road.drawn / 2 + 0.2 : r.road.w / 2)) return false;
    return this.ground.classAt(x, z) !== ASPHALT || (road !== null && road.w < road.drawn);
  }
  /** Tar that belongs to no street: the yard before a row of shops. */
  private yard(x: number, z: number): boolean {
    if (this.ground.classAt(x, z) !== ASPHALT || this.built.solid(x, z) || this.before(x, z)) return false;
    const r = this.roads.beside(x, z, 9);
    return !r || r.d > Math.max(r.road.w, r.road.drawn) / 2 + 1.5;
  }
  /** On a kerbed pavement; carriageways laid in brick or stone stand a finger's breadth up too. */
  private up(x: number, z: number): boolean { return (this.ground.lift?.(x, z) ?? 0) > 0.045; }
  /** Is there a pavement within three metres? */
  private kerbed(x: number, z: number): boolean {
    if (this.ground.lift) for (const r of [1.2, 2.8]) for (let a = 0; a < 8; a++) if (this.up(x + Math.sin((a * Math.PI) / 4) * r, z + Math.cos((a * Math.PI) / 4) * r)) return true;
    return false;
  }
  /** only what stands low is being set down */
  private squat = false;
  /** and stands no broader than a bin: from how many meters on it may */
  private small = 0;
  /** A pole there would stand before the great house at the end of the street one looks down first (a lamp's arm lay right across the belfry of Bruges). */
  private hides(x: number, z: number): boolean {
    return !!this.doc.views?.some(({ x: X, z: Z, great: first, shows }) => [first, ...(shows ?? [])].some((great) => {
      if (!great) return false;
      const a = great[0] - X, b = great[1] - Z, d = Math.hypot(a, b), f = ((x - X) * a + (z - Z) * b) / d;
      return f > 1 && f < Math.min(d, 90) && Math.abs((x - X) * b - (z - Z) * a) / d < 1.9 + (great[2] * f) / d;
    }));
  }
  /** Right before the eyes of somebody standing where the world opens: nothing made up goes there. */
  before(x: number, z: number): boolean {
    for (const v of this.doc.views ?? []) {
      const u = x - v.x, w = z - v.z, d = Math.hypot(u, w), a = (v.yaw * Math.PI) / 180, ahead = (u * Math.sin(a) - w * Math.cos(a)) / d;
      // (nor is one of them cut in half by the edge of a broad picture)
      if (this.squat && d * ahead > 1 && d * ahead < 11 && Math.abs(d * Math.sqrt(Math.max(0, 1 - ahead * ahead)) - 0.925 * d * ahead) < 1.1) return true;
      // (what stands low and to one side, as a row of motorcycles does, hides nothing: without them the first steps of a street in Hanoi were swept bare)
      if (this.squat && d * ahead > 5.5 && d * d * (1 - ahead * ahead) > 2.4 ** 2) continue;
      // (but out on a square a bin stands before the palace: Siena)
      if (this.small && v.great && v.pitch > 6 && d < 26 && ahead > 0.72) return true;
      // (a bin or a post at the kerb, a few steps on, is what a street has there: bare paving is what it hasn't)
      if (this.small && d * ahead > this.small && d * d * (1 - ahead * ahead) > Math.max(0.8, (0.12 * d * ahead) ** 2)) continue;
      // (a bicycle right beside one shows half a wheel in the corner of the picture)
      if (d < (this.squat ? 3.2 : 1.2) || (d < 16 && ahead > (d < 6 ? 0.5 : d < 12 ? 0.68 : 0.78))) return true;
    }
    return false;
  }
  /** On the pavement beside a road, `out` metres from the kerb, looking at the road. */
  kerb(r: Road, s: number, side: number, out: number): Spot {
    along(r.line, s, this.p);
    const { x, z, dx, dz } = this.p, real = r.walls < r.w / 2 + 2.9;
    let edge = r.w / 2;
    // where the stones are laid, the first of them; the map's widths are only near it
    // the kerb, which stands higher than a street of bricks or setts does; it is known to half a metre, and is never nearer than it seems
    if (this.ground.lift) find: for (const high of this.ground.lift(x, z) > 0.03 ? [this.ground.lift(x, z) + 0.035] : [0.075, 0.045]) for (let o = Math.max(1, r.w / 2 - 1.2); o < r.drawn / 2 + 3; o += 0.12) if (this.ground.lift(x - dz * o * side, z + dx * o * side) > high) { edge = o + 0.3; break find; }
    const off = Math.min(edge + out, real ? Math.max(r.walls, edge + 0.6) - 0.35 : 1e9);
    return { x: x - dz * off * side, z: z + dx * off * side, yaw: facing(dz * side, -dx * side) };
  }
  /** The nearest spot that is neither road nor house. */
  private aside(x: number, z: number, reach = 4): { x: number; z: number } | null {
    if (this.open(x, z)) return { x, z };
    for (let r = 0.5; r <= reach; r += 0.5) for (let a = 0; a < 12; a++) {
      const u = x + Math.sin((a * Math.PI) / 6) * r, v = z + Math.cos((a * Math.PI) / 6) * r;
      if (this.open(u, v)) return { x: u, z: v };
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------------- things on the map

  private mapped(): void {
    const { cc, rc } = this, stops: Spot[] = [];
    this.doc.things.forEach(([k, x, , z, how], i) => {
      const b = this.roads.beside(x, z, 12), kerbside = b !== null && b.d < b.road.w / 2 + 4;
      let at: Spot = { x, z, yaw: hash(i, 60) * 6.28 };
      if (b && kerbside) {
        // a thing mapped in the road stands at its edge
        const out = { hydrant: 0.5, post: 0.75, bin: 0.6, lamp: 0.55, bollard: 0.4, racks: 0.75, bench: 0.9, stop: 0.6 }[k] ?? 0.6, had = b.d - b.road.w / 2;
        at = this.kerb(b.road, b.s, b.side, had < out ? out : Math.min(had, 3.5));
        if (had >= out) { at.x = x; at.z = z; }
      } else {
        let best = 7, near: { x: number; z: number; dx: number; dz: number; half: number } | null = null;
        this.paths.near(x, z, 7, (p) => { const d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; near = p; } });
        if (near) {
          const q = near as { x: number; z: number; dx: number; dz: number; half: number }, h = (x - q.x) * -q.dz + (z - q.z) * q.dx, side = Math.abs(h) > 0.05 ? Math.sign(h) : hash(i, 61) < 0.5 ? 1 : -1;
          at.yaw = facing(q.dz * side, -q.dx * side);
          const least = q.half + 0.45, short = least - Math.abs(h);
          if (short > 0 && k !== 'bollard') { at.x -= q.dz * side * short; at.z += q.dx * side * short; }
        }
      }
      if (k === 'signal' || k === 'docks') return;
      if (how) { this.lamp(how.sort as P.LampKind, { x, z, yaw: at.yaw }, i, 0, how); this.count.lamps++; return; } // somebody has seen it stand there
      if (k === 'stop') { if (b) stops.push(at); return; }
      this.small = k === 'bin' ? 9 : k === 'racks' || k === 'bench' ? 7.5 : k === 'bollard' || k === 'hydrant' ? 5 : 0;
      const free = this.open(at.x, at.z, b?.road ?? null), q = free ? at : k === 'bollard' && kerbside ? null : this.aside(at.x, at.z, 3); // (one of a row does not step out of it)
      this.small = 0;
      if (!q) return;
      at.x = q.x; at.z = q.z;
      if (k === 'lamp') { this.lamp(this.style(at, kerbside ? b!.road : null), at, i); this.count.lamps++; return; }
      const y = this.ground.height(at.x, at.z);
      if (!this.clear(at.x, at.z, k === 'bollard' ? 0.1 : k === 'racks' || k === 'bench' ? 0.75 : 0.3)) return;
      if (k === 'hydrant') this.stock('hydrant', () => P.hydrant(cc, rc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'bench') { this.stock('bench', () => P.bench(cc)).add(at.x, y, at.z, at.yaw); this.benches.push({ x: at.x, y, z: at.z, yaw: at.yaw }); }
      else if (k === 'bin') this.stock('bin', () => P.bin(cc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'bollard') this.stock('bollard', () => P.bollard(cc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'post') this.stock('post', () => P.letters(cc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'pole') this.stock('pole 0', () => pole(this.side, 0)).add(at.x, y, at.z, at.yaw);
      else if (k === 'racks') this.rack(at, i);
      else return;
      this.count.mapped++;
      this.take(at.x, at.z, k === 'racks' ? 1.1 : k === 'bench' ? 0.8 : 0.3);
    });
    for (const [i, at] of stops.entries()) this.stop(at, i, stops);
  }

  private plated: THREE.DataTexture | null = null;
  /** Scooters and motorcycles, where the country has them. */
  private twoWheelers(rows: Rows, slots: Slot[], bikes: Set<number>): void {
    const stood: [number, number][] = [], put: Put = (kind, x0, z0, yaw, tint, road) => {
      const at = this.freed({ x: x0, z: z0, yaw }, kind === 'bicycle' ? 0.87 : 1.02, 0, road);
      if (!at) return false;
      const { x, z } = at;
      // what stands on two wheels and a prop is not left on a slope
      // (the step of a kerb beside it is no slope: on two sides of every street none ever stood for that)
      let y = this.ground.height(x, z);
      const lift = this.ground.lift;
      if (road && lift && lift(x, z) > 0.03) { // (the pavement is told in squares that reach over its kerb: what stands on the tar beside it hung at its height)
        const by = [0, 1, 2, 3, 4, 5, 6, 7].map((k): [number, number] => [x + Math.sin((k * Math.PI) / 4) * 0.7, z + Math.cos((k * Math.PI) / 4) * 0.7]).find(([u, w]) => lift(u, w) < 0.03);
        if (!by) return false;
        y = this.ground.height(...by);
      }
      const rise = (dx: number, dz: number): number => Math.min(Math.abs(this.ground.height(x + dx, z + dz) - y), Math.abs(this.ground.height(x - dx, z - dz) - y));
      if (Math.hypot(rise(1, 0), rise(0, 1)) > 0.12) return false;
      if (this.before(x, z)) return false;
      (kind === 'bicycle' ? this.cycle(hash(Math.round(x * 10), Math.round(z * 10))) : this.stock(kind, PARKED[kind])).add(x, y, z, yaw, { tint });
      this.count.bikes++; stood.push([x, z]);
      return true;
    };
    this.squat = true;
    this.plated = platesOf(this.doc);
    rows.bays(slots, bikes, put);
    rows.strips(put, (x, z, r, on) => this.clear(x, z, 0.35) && (on || this.open(x, z, r)), (r) => this.span(r, 3));
    rows.courts(put, (x, z, r) => this.clear(x, z, 0.35) && (this.open(x, z, r) || this.yard(x, z)), (r) => this.span(r, 3));
    rows.lanes(put, (x, z) => this.clear(x, z, 0.35) && this.open(x, z));
    rows.bicycles(this.cc, put, (x, z, r) => this.clear(x, z, 0.3) && this.open(x, z, r), (r) => this.span(r, 3));
    rows.squares(this.cc, put, (x, z) => this.clear(x, z, 0.3) && this.open(x, z));
    this.squat = false;
    for (const [x, z] of stood) this.take(x, z, 0.55); // (or a café puts its chairs among them)
  }

  /** What is ridden, and as long as that: brought forward or back until half a metre is left between its wheels and any wall, or nowhere. `wide`: how far others like it reach
   *  to both sides, `road`: it stands on one. */
  private freed(at: Spot, half: number, wide = 0, road = false): Spot | null {
    const s = Math.sin(at.yaw), c = Math.cos(at.yaw), clear = (d: number): boolean => [-1, 1].every((e) => [half + 0.5, half + 0.2, half * 0.6].every((v) => (wide ? [-wide, 0, wide] : [-0.15, 0.15]).every((u) => !this.built.solid(at.x + s * (d + e * v) + c * u, at.z + c * (d + e * v) - s * u))));
    for (let k = 0; k < 13; k++) {
      const d = Math.ceil(k / 2) * 0.2 * (k % 2 ? 1 : -1), x = at.x + s * d, z = at.z + c * d;
      if (clear(d) && (!k || road || this.open(x, z))) return { x, z, yaw: at.yaw };
    }
    return null;
  }
  /** A parked bicycle of one kind or the other: upright ones with a low frame are most of them in the Low Countries, Denmark, northern Germany and Japan, and few in America. */
  private cycle(h: number): ReturnType<Furniture['stock']> {
    const upright = /^(NL|BE|DK|JP|CN)$/.test(this.cc) ? 0.75 : /^(DE|SE|FI|NO|AT|CH|IT)$/.test(this.cc) ? 0.45 : /^(US|CA|AU|NZ)$/.test(this.cc) ? 0.1 : 0.25;
    return h < upright ? this.stock('roadster', P.roadster) : this.stock('bicycle', P.bicycle);
  }

  /** Hoops, and whichever bicycles are locked to them. */
  private rack(from: Spot, i: number): void {
    // (a rack is mapped to a metre or two, and by a wall: at Troyes the back wheels of all of them stood in the house)
    const at = this.freed(from, 1, 0.9);
    if (!at) return;
    const y = this.ground.height(at.x, at.z);
    if (this.doc.views?.some((v) => Math.hypot(at.x - v.x, at.z - v.z) < 4.2)) return; // (half a wheel in the corner of the first picture)
    this.stock('racks', P.racks).add(at.x, y, at.z, at.yaw);
    const c = Math.cos(at.yaw), s = Math.sin(at.yaw), town = Math.min(1, this.built.density(at.x, at.z) / 0.3);
    for (const u of [-0.9, 0.9]) this.take(at.x + c * u, at.z - s * u, 0.8);
    for (let j = 0; j < 6; j++) {
      if (hash(i * 7 + j, 62) > 0.25 + town * 0.35) continue;
      const u = (Math.floor(j / 2) - 1) * 0.9 + (j % 2 ? 0.13 : -0.13), v = (hash(i * 7 + j, 63) - 0.5) * 0.25, x = at.x + c * u + s * v, z = at.z - s * u + c * v;
      this.cycle(hash(i * 7 + j, 66)).add(x, this.ground.height(x, z), z, at.yaw + (j % 2 ? Math.PI : 0) + (hash(i * 7 + j, 64) - 0.5) * 0.14, { tint: [0x1c1d1f, 0x9b2420, 0x2b4f86, 0xd9d9d4, 0x2f6b4a, 0x7d8386, 0xd2a32a, 0x1c1d1f][Math.floor(hash(i * 7 + j, 65) * 8)] });
    }
  }

  /** A row of docks, the bicycles that nobody has out, and the post at its end. */
  private station(q: Station): void {
    const { id, n } = q, b = q.by, wheel = 0.96, full = 0.3 + 0.6 * hash(id, 481), ebikes = 0.15 + 0.25 * hash(id, 482), row: Spot[] = [];
    // along a road each dock looks for the kerb by itself, so that the row bends with it; elsewhere it is straight, the way it is drawn on the map
    const spot = (u: number): Spot => {
      if (b) return this.kerb(b.road, (b.from + b.to) / 2 + u, b.side, b.lane ? -2.22 : 0.42);
      const yaw = (q.lies ?? hash(id, 483) * 3.14) + Math.PI / 2;
      return { x: q.x + Math.cos(yaw) * u, z: q.z - Math.sin(yaw) * u, yaw };
    };
    const level = (s: Spot): number => { const h = this.ground.height(s.x, s.z); return h - q.y > 2.4 ? q.y : h; }; // on the street, not on the bridge over it
    const back = (s: Spot, d: number): [number, number] => [s.x - Math.sin(s.yaw) * d, s.z - Math.cos(s.yaw) * d];
    const free = (s: Spot, d: number): boolean => { const [x, z] = back(s, d); return this.clear(x, z, 0.3) && !this.before(x, z) && (b?.lane || this.open(x, z, b?.road ?? null)); };
    const long = n * PITCH + POST, end = b && b.side < 0 ? -1 : 1; // the post stands at the end one comes to first with the traffic
    for (let i = 0; i < n; i++) { const s = spot(end * (-long / 2 + (i + 0.5) * PITCH)); if (free(s, 0) && free(s, wheel) && free(s, 1.7)) row.push(s); }
    if (row.length < 5) return;
    for (const [i, s] of row.entries()) {
      const y = level(s), k = id * 131 + i;
      this.stock('dock', dock).add(s.x, y, s.z, s.yaw);
      this.take(...back(s, 0.4), 0.5); this.take(...back(s, 1.3), 0.5);
      if (hash(k, 484) > full) continue;
      const [x, z] = back(s, wheel);
      this.stock('hire', hire).add(x, y + 0.03, z, s.yaw + (hash(k, 485) - 0.5) * 0.05, { tint: hash(k, 486) < ebikes ? 0xdfe2e0 : q.hue });
      this.count.hired++;
    }
    const s = spot((end * (long - POST)) / 2), y = level(s);
    if (free(s, 0) && free(s, 0.4)) {
      this.stock('kiosk', kiosk).add(s.x, y, s.z, s.yaw, { tint: q.hue });
      this.posts.push({ x: s.x, y, z: s.z, yaw: s.yaw });
      this.take(s.x, s.z, 0.8);
    }
    if (b?.lane) for (let u = -long / 2 - 0.5, i = 0, k = Math.ceil((long + 1) / 6), step = (long + 1) / k; i <= k; i++, u += step) { const w = this.kerb(b.road, (b.from + b.to) / 2 + u, b.side, -2.66); this.stock('wand', wand).add(w.x, this.ground.height(w.x, w.z), w.z, w.yaw); }
    this.count.docks++;
    this.count.mapped++;
  }

  private stop(at: Spot, i: number, all: Spot[]): void {
    for (let j = 0; j < i; j++) if (Math.hypot(all[j].x - at.x, all[j].z - at.z) < 9) return;
    const b = this.roads.beside(at.x, at.z, 14);
    if (!b) return;
    this.count.mapped++;
    const room = b.road.walls - b.road.w / 2, near = b.road.line.len, s = Math.max(3, Math.min(near - 3, b.s));
    if (room > 2.8 && hash(i, 66) < 0.7 && b.road.rank >= 2) {
      const q = this.kerb(b.road, s, b.side, 1.45), y = this.ground.height(q.x, q.z);
      const c = Math.cos(q.yaw), n = Math.sin(q.yaw);
      if ([-1.9, 0, 1.9].every((u) => this.open(q.x + c * u, q.z - n * u, b.road)) && this.clear(q.x, q.z, 1.5)) {
        this.stock('shelter', P.shelter).add(q.x, y, q.z, q.yaw, { tint: 0xfff4e2, power: 0.35 });
        this.stock('glass', P.shelterGlass).add(q.x, y, q.z, q.yaw);
        for (const u of [-1.5, 0, 1.5]) this.take(q.x + c * u, q.z - n * u, 1);
      }
    }
    const q = this.kerb(b.road, Math.min(near - 1, s + 2.8), b.side, 0.45);
    if (!this.open(q.x, q.z, b.road)) return;
    this.stock('stop', () => P.stopPole(this.cc)).add(q.x, this.ground.height(q.x, q.z), q.z, q.yaw + Math.PI / 2);
    this.take(q.x, q.z, 0.3);
  }

  // --------------------------------------------------------------------------------------------------------------- lamps

  private style(at: { x: number; z: number }, r: Road | null): P.LampKind {
    const { cc, side } = this, old = OLD.has(cc) || cc === '';
    if (!r && this.doc.lamps && this.doc.lamps in P.LAMPS) return this.doc.lamps as P.LampKind; // somebody has looked
    if (!r && old && this.great(at.x, at.z)) return 'candelabrum';
    if (!r) return side.diamond && !EAST.has(cc) ? 'acorn' : old ? 'column' : 'acorn';
    // the light is one thing for the length of a street
    const white = +this.doc.time.utc.slice(0, 4) >= 2012 && (side.lamp[1] === 'white' || CHANGED.has(this.rc) || side.lamp[1] === 'mixed' && hash([...(r.name ?? '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, r.name ? 7 : r.id), 660) < 0.5); // lamps of diodes came to streets in the 2010s
    if (side.american) return white ? 'led' : 'cobra';
    // streets with walls close on both sides have no room for posts
    if (r.rank < 4 && r.walls < 3.2) return 'wall';
    if (r.rank < 4 && r.walls < 4.6 && old) return 'span';
    if (r.c === 'living_street' && old) return 'column';
    if (side.lamp[0] === 'slim') return 'slim';
    if (side.lamp[0] === 'globe' || side.lamp[0] === 'lantern') return 'column';
    return white ? 'blade' : 'bracket';
  }

  /** out on a wide paved square */
  private great(x: number, z: number): boolean {
    for (let i = 0; i < 8; i++) for (const d of [12, 26]) if (this.built.solid(x + Math.cos(i * 0.785) * d, z + Math.sin(i * 0.785) * d) ? d === 12 : ![ASPHALT, PAVING, COBBLE].includes(this.ground.classAt(x + Math.cos(i * 0.785) * d, z + Math.sin(i * 0.785) * d))) return false;
    return true;
  }

  lamp(kind: P.LampKind, at: Spot, seed: number, dy = 0, how: { sort?: string; colour?: string; letters?: string } = {}): void {
    if (!how.sort && this.hides(at.x, at.z)) return;
    if (!how.sort && this.doc.unlit?.some(([x, z, r]) => Math.hypot(at.x - x, at.z - z) < r)) return; // somebody has seen that none stands there
    const own = kind === 'crook' ? ` ${how.colour ?? ''} ${how.letters ?? ''}` : '', shape = this.shapes[kind + own] ??= own ? P.crook(how.colour ? parseInt(how.colour.slice(1), 16) : undefined, how.letters)() : P.LAMPS[kind](), y = this.ground.height(at.x, at.z) + dy, power = 0.85 + hash(seed, 67) * 0.3, c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    const [lx, ly, lz] = shape.light, x = at.x + lx * c + lz * s, z = at.z - lx * s + lz * c;
    const hex = (Math.round(Math.sqrt(shape.tone[0]) * 255) << 16) | (Math.round(Math.sqrt(shape.tone[1]) * 255) << 8) | Math.round(Math.sqrt(shape.tone[2]) * 255);
    this.stock(`lamp ${kind}${own}`, () => shape).add(at.x, y, at.z, at.yaw, { tint: hex, power });
    this.lights.push({ x, y: y + ly, z, ground: this.ground.height(x, z), lumen: shape.lumen * power, tone: shape.tone });
    const down = kind !== 'acorn' && kind !== 'globe' && kind !== 'twin' && kind !== 'saucer' && kind !== 'column' && kind !== 'candelabrum' && kind !== 'wall';
    this.glows.push({ x, y: y + ly, z, r: down ? 0.95 : 0.7, power: power * (down ? 1.1 : 0.8), tone: shape.tone, face: down ? [0, -1, 0] : [0, 0, 0], back: down ? 0.45 : 1, glow: P.GLOW.lamp, clock: 0 });
    this.take(at.x, at.z, 0.35, true);
  }
  private readonly shapes: Record<string, P.LampShape> = {};

  /** The lamps of the streets past these (outskirt-street.ts), as the lights they are from the air: x, y, z of each foot. In the colours of those that stand here. */
  afar(at: Float32Array): void {
    const own = this.glows.filter((h) => h.glow === P.GLOW.lamp), n = at.length / 3;
    if (!own.length || !n) return;
    this.beyond = halos(Array.from({ length: n }, (_, i) => { const like = own[Math.floor(hash(i, 71) * own.length)]; return { ...like, x: at[i * 3], y: at[i * 3 + 1] + 8.2, z: at[i * 3 + 2] }; }), this.glow, 70);
    this.beyond.visible = this.sky.darkness.value > 0.01;
    this.group.add(this.beyond);
  }

  private lampNear(x: number, z: number, r: number): boolean {
    let near = false;
    this.taken.near(x, z, r, (t) => { if (t.lamp && Math.hypot(t.x - x, t.z - z) < r) near = true; });
    return near;
  }

  /** Would nobody have put lamps here? A road through open country has them where it goes through a village, not past a house. */
  private dark(r: Road, s: number): boolean {
    const at = (d: number): number => { const p = along(r.line, Math.max(0, Math.min(r.line.len, s + d)), this.p); return this.built.density(p.x, p.z); };
    return r.open ? [-90, -45, 0, 45, 90].reduce((q, d) => q + at(d), 0) / 5 < 0.07 : at(0) < 0.03;
  }

  /** Lamps where the map has none: along streets on alternate sides, and through parks. */
  private fill(): void {
    let id = 0;
    const known = this.count.lamps > 0;
    // corners first, being where light is wanted most: one, or two across from each other where there are signals
    for (const n of this.roads.nodes) {
      const arms = n.arms.filter((a) => a.road.rank > 0 && a.road.c !== 'motorway');
      if (n.arms.length < 3 || arms.length < 2 || arms.every((a) => this.dark(a.road, a.end ? a.road.line.len : 0))) continue;
      let left = n.signal ? 2 : 1;
      for (const a of arms.sort((p, q) => q.road.rank - p.road.rank || p.road.id - q.road.id)) {
        if (!left) break;
        const L = a.road.line.len, wired = this.wiredOn.get(a.road);
        if (this.lit.has(a.road)) { left--; continue; }
        const kind = this.style({ x: n.x, z: n.z }, a.road), at = this.kerb(a.road, a.end ? L - a.cut - 4.6 : a.cut + 4.6, wired ? -wired : (a.end ? 1 : -1) * this.keep, 0.55);
        id++;
        if (kind === 'wall' || kind === 'span' || (known && this.mappedNear(at.x, at.z)) || !this.open(at.x, at.z, a.road) || !this.clear(at.x, at.z, 0.45) || this.overlooked(at.x, at.z) || this.lampNear(at.x, at.z, 15)) continue;
        this.lamp(kind, at, id + 7000);
        this.count.filled++;
        left--;
      }
    }
    for (const r of this.roads.roads) {
      if (r.c === 'service' || r.c === 'unknown' || !r.open && this.dark(r, r.line.len / 2)) continue;
      along(r.line, r.line.len / 2, this.p);
      const kind = this.style(this.p, r), gap = { cobra: 36, led: 36, bracket: 33, blade: 33, slim: 31, acorn: 28, globe: 28, twin: 28, saucer: 28, crook: 28, column: 24, candelabrum: 28, wall: 22, span: 27, poled: 30 }[kind], both = r.w > 15;
      const [s0, s1] = this.span(r, 2.5), n = Math.max(1, Math.round((s1 - s0) / gap)), wired = this.wiredOn.get(r), start = hash(r.id, 68) < 0.5 ? 1 : -1;
      if (s1 - s0 < 4) continue;
      for (let i = 0; i < n; i++) for (const e of both ? [0, 1] : [0]) {
        const s = s0 + ((i + 0.5 + (both && e ? 0.25 : 0)) / n) * (s1 - s0), side = both ? (e ? 1 : -1) : wired && !EAST.has(this.cc) ? -wired : i % 2 ? start : -start;
        id++;
        if (this.lit.has(r) || r.open && this.dark(r, s)) continue; // its lamps hang on the wires' poles
        let at = this.kerb(r, s, side, 0.55), done = false;
        // where the map marks some lamps, a gap in them near by is more likely real
        if (known && this.mappedNear(at.x, at.z)) continue;
        if (kind === 'span') { along(r.line, s, this.p); this.hang({ x: this.p.x, z: this.p.z, yaw: at.yaw }, id); continue; }
        if (kind === 'wall') { this.bracketed(r, s, side, id, 12); continue; }
        for (const d of [0, 1.5, -1.5, 3, -3, 5, -5]) {
          at = this.kerb(r, s + d, side, 0.55);
          if (!this.open(at.x, at.z, r) || !this.clear(at.x, at.z, 0.5) || this.overlooked(at.x, at.z) || this.lampNear(at.x, at.z, both ? 11 : 17)) continue;
          done = true;
          break;
        }
        if (done) { this.lamp(kind, at, id); this.count.filled++; }
      }
    }
    for (const w of this.walks.walks) {
      if (!['footway', 'path', 'pedestrian', 'steps'].includes(w.c)) continue;
      const kind = this.style({ x: 0, z: 0 }, null), gap = 27, n = Math.floor(w.len / gap + hash(w.id, 69));
      for (let i = 0; i < n; i++) {
        const s = ((i + 0.5) / n) * w.len, side = i % 2 ? 1 : -1;
        along(w, s, this.p);
        const { dx, dz } = this.p, off = w.half + 0.5, x = this.p.x - dz * off * side, z = this.p.z + dx * off * side;
        id++;
        // built-up on some side, or it is a wood and has none; and not in the light of a street
        // (a town on the rim of a gorge does not light the path at its foot)
        const h = this.ground.height(x, z), near = [[0, 0], [90, 0], [-90, 0], [0, 90], [0, -90]].map(([a, b]) => (Math.abs(this.ground.height(x + a, z + b) - h) < 14 ? this.built.density(x + a, z + b) : 0));
        if (Math.max(...near) < (this.doc.lamps ? 0.02 : 0.08)) continue;
        if (!this.open(x, z) || !this.clear(x, z, 0.5) || this.overlooked(x, z) || this.lampNear(x, z, 20)) continue;
        const b = this.roads.beside(x, z, 16), by = this.roads.beside(x, z, 60);
        if (by?.road.open && this.built.density(x, z) < 0.08) continue; // a path in the country
        if (b && b.road.c !== 'service' && b.d < b.road.w / 2 + 8) continue;
        this.lamp(kind, { x, z, yaw: facing(dz * side, -dx * side) }, id);
        this.count.filled++;
      }
    }
  }
  private mappedNear(x: number, z: number): boolean {
    for (const [k, u, , v] of this.doc.things) if (k === 'lamp' && Math.abs(u - x) < 40 && Math.abs(v - z) < 40 && Math.hypot(u - x, v - z) < 24) return true;
    return false;
  }

  /** The part of a road clear of its junctions. */
  span(r: Road, more: number): [number, number] {
    const cut = (n: Node, e: 0 | 1): number => n.arms.find((a) => a.road === r && a.end === e)!.cut;
    return [cut(this.roads.nodes[r.a], 0) + more, r.line.len - cut(this.roads.nodes[r.b], 1) - more];
  }
  /** Where the houses beside a road begin, those with a wall `tall` enough for what is to hang there: at Bruges a street's name hung in the sky over the plinth of a statue. */
  wall(r: Road, s: number, side: number, most: number, tall: number): number {
    along(r.line, s, this.p);
    for (let o = 0.6; o < most; o += 0.1) if (this.eaves(this.p.x - this.p.dz * o * side, this.p.z + this.p.dx * o * side) >= tall) return o;
    return 0;
  }
  /** how far over the ground what stands there ends */
  private eaves(x: number, z: number): number { return this.built.solid(x, z) ? this.built.top(x, z) - this.ground.height(x, z) : -Infinity; }
  onWall(r: Road, s: number, side: number, most: number, tall: number): Spot | null {
    const o = this.wall(r, s, side, most, tall);
    if (!o) return null;
    const { x, z, dx, dz } = this.p;
    return { x: x - dz * (o - 0.05) * side, z: z + dx * (o - 0.05) * side, yaw: facing(dz * side, -dx * side) };
  }
  /** A lamp on the wall of a house, on that side if it can be; none within `apart` of another. */
  private bracketed(r: Road, s: number, side: number, id: number, apart: number): void {
    const old = LANTERNS.has(this.cc) || this.cc === '', tall = old ? 4.8 : 5.6, w = this.onWall(r, s, side, 5, tall) ?? this.onWall(r, s, -side, 5, tall);
    if (!w || (apart && this.lampNear(w.x, w.z, apart))) return;
    this.lamp(old ? 'wall' : 'poled', w, id);
    this.count.filled++;
  }
  /** A lamp on a wire from house to house. */
  private hang(at: Spot, id: number): void {
    const b = this.roads.beside(at.x, at.z, 6);
    if (!b || this.lampNear(at.x, at.z, 14)) return;
    const o = [1, -1].map((side) => this.wall(b.road, b.s, side, 8, 6.6));
    if (!o[0] || !o[1]) { this.bracketed(b.road, b.s, 1, id, 0); return; }
    const { x, z, dx, dz } = this.p, y = this.ground.height(x, z) + 6.35, end = (d: number): [number, number, number] => [x - dz * d, y + 0.2, z + dx * d];
    this.lamp('span', { x, z, yaw: at.yaw }, id, 0.1);
    this.lines.push({ a: end(o[0]), b: end(-o[1]), sag: 0.35, r: 0.014 }); // (as thick as a finger: with a thinner one the lamps of Reykjavik floated in the sky)
    this.count.filled++;
  }

  // ------------------------------------------------------------------------------------------------------ signals and signs

  private clock(g: Signal, phase: 0 | 1, width: number): number {
    const i = this.clocks.findIndex((c) => c.g === g && c.phase === phase && c.width === width);
    return i >= 0 ? i : this.clocks.push({ g, phase, width }) - 1;
  }
  private head(x: number, y: number, z: number, dx: number, dz: number, clock: number, kind: string, make: () => P.Prop, across: boolean, lens: number): void {
    this.stock(kind, make).add(x, y, z, facing(dx, dz), { clock });
    for (let i = 0; i < 3; i++) {
      const c = lens * 1.17, u = across ? (i - 1) * c * (this.roads.left ? -1 : 1) : 0, v = across ? -c / 2 : -c * (i + 0.5);
      this.glows.push({ x: x + dz * u + dx * 0.15, y: y + v, z: z - dx * u + dz * 0.15, r: 0.16 + lens * 0.7, power: 0.7, tone: [1, 1, 1], face: [dx, 0, dz], back: 0, glow: P.GLOW.red + i, clock });
    }
    this.count.signals++;
  }

  /** Lights where the map has them, working the clock the traffic obeys. */
  private signals(): void {
    const { side } = this, { mount, housing, backplate } = side.signals, across = mount === 'horizontal', city = this.rc === 'US-NY' && /Manhattan|Brooklyn|Queens|Bronx|Staten|New York/.test(Object.values(this.doc.place).join(' '));
    const wired = mount === 'wire' && side.american && !city, arm = mount === 'mast_arm' || across || mount === 'wire' && side.american, board = backplate[0] ? (backplate[1] === 'none' ? null : backplate[1]) : undefined;
    const look = (lens: number, flat = false): S.HeadLook => ({ housing: paint(housing), board, across: flat, lens, left: this.roads.left }), big = `head${across ? ' across' : ''}`, make = (): P.Prop => S.head(look(0.3, across)), small = 'head small', less = (): P.Prop => S.head(look(side.diamond ? 0.3 : 0.21));
    const grey = this.cc === 'ZA' || this.cc === 'NA' ? paint('yellow') : side.american ? P.GALV : ['GB', 'IE', 'HK'].includes(this.cc) ? 0x3a3d40 : 0x74797b;
    for (const g of this.roads.signals) for (const n of g.nodes) {
      const span = wired && n.arms.length > 2 ? this.spanWire(n) : null;
      for (const a of n.arms) {
        const lanes = a.road.lanes[a.end ? 0 : 1];
        if (a.road.line.len < 32 && this.roads.nodes[a.end ? a.road.a : a.road.b].signal === g) continue; // inside the junction
        const tx = -a.dx, tz = -a.dz, rx = -tz * this.keep, rz = tx * this.keep;
        if (a.cross) this.people(a, g);
        if (!lanes.length || n.arms.length < 3) continue;
        const clock = this.clock(g, a.phase, 0), L = a.road.line.len;
        const pole = (x: number, z: number): void => {
          const q = this.aside(x, z, 2.5);
          if (!q) return;
          const y = this.ground.height(q.x, q.z);
          this.stock('signal post', () => S.post(3.35, grey)).add(q.x, y, q.z, facing(a.dx, a.dz));
          this.head(q.x + a.dx * 0.13, y + 3.36, q.z + a.dz * 0.13, a.dx, a.dz, clock, small, less, false, side.diamond ? 0.3 : 0.21);
          this.take(q.x, q.z, 0.4);
        };
        // beyond the junction
        const opp = n.arms.find((o) => o !== a && o.dx * tx + o.dz * tz > 0.8), far = (): [number, number] => {
          if (opp) { along(opp.road.line, opp.end ? opp.road.line.len - opp.cut - 0.2 : opp.cut + 0.2, this.p); return [this.p.x + rx * (opp.road.w / 2 + 0.75), this.p.z + rz * (opp.road.w / 2 + 0.75)]; }
          const D = Math.max(...n.arms.filter((o) => o !== a).map((o) => o.road.w / 2)) + 1.3;
          return [n.x + tx * D + rx * Math.min(a.road.w / 2, 3), n.z + tz * D + rz * Math.min(a.road.w / 2, 3)];
        };
        if (span) { this.hung(span, n, a, lanes.length, rx, rz, clock, big, make); continue; }
        if (!arm) {
          // at the line, on the driver's own side; with two lanes or more, on the other side too
          along(a.road.line, a.end ? L - a.cut - 0.7 : a.cut + 0.7, this.p);
          const c = { ...this.p }, o = a.road.w / 2 + 0.65;
          for (const k of lanes.length > 1 && a.road.oneway ? [1, -1] : [1]) pole(c.x + rx * k * o, c.z + rz * k * o);
          if (mount === 'post_far' || this.cc === 'GB' || this.cc === 'IE') pole(...far());
          continue;
        }
        const q = this.aside(...far());
        if (!q) continue;
        const y = this.ground.height(q.x, q.z), over = lanes.map((l) => { along(l, l.len, this.p); return (this.p.x - q.x) * -rx + (this.p.z - q.z) * -rz; }).filter((d) => d > 1.2 && d < 13), reach = Math.max(2.4, ...over) + 0.4, yaw = facing(-rx, -rz);
        this.stock('mast', () => S.mast(city)).add(q.x, y, q.z, yaw, { stretch: reach - 0.4 });
        for (const d of over) this.head(q.x - rx * d + a.dx * 0.13, y + (across ? 6.18 : 6.45), q.z - rz * d + a.dz * 0.13, a.dx, a.dz, clock, big, make, across, 0.3);
        if (!across) this.head(q.x + a.dx * 0.25, y + 3.75, q.z + a.dz * 0.25, a.dx, a.dz, clock, big, make, false, 0.3);
        this.masts.push({ x: q.x, y, z: q.z, yaw, node: n });
        this.take(q.x, q.z, 0.45);
      }
    }
    // the cupboard that runs them
    for (const g of this.roads.signals) {
      const a = g.nodes[0].arms.find((o) => o.road.rank > 0 && o.road.line.len > 20);
      if (!a) continue;
      for (const back of [5, 7, 9]) {
        const k = this.kerb(a.road, a.end ? a.road.line.len - a.cut - back : a.cut + back, a.end ? 1 : -1, 0.95);
        if (!this.open(k.x, k.z, a.road) || !this.clear(k.x, k.z, 0.5)) continue;
        this.stock('cabinet', () => (side.american ? S.cabinet(0xa0a5a7, 0.62, 1.32, 0.44) : S.cabinet(0x6f7a72, 0.8, 1.15, 0.36))).add(k.x, this.ground.height(k.x, k.z), k.z, k.yaw + Math.PI);
        this.take(k.x, k.z, 0.5); this.count.small++;
        break;
      }
    }
  }

  /** Two poles at corners across from each other with a cable between, as in the east and the south of America. */
  private spanWire(n: Node): Wire | null {
    const real = [...n.arms].sort((p, q) => Math.atan2(p.dz, p.dx) - Math.atan2(q.dz, q.dx)), at: { x: number; z: number }[] = [];
    real.forEach((a, i) => {
      const b = real[(i + 1) % real.length], s = Math.abs(a.dx * b.dz - a.dz * b.dx);
      if (s < 0.4) return;
      const u = (b.road.w / 2 + 2) / s, v = (a.road.w / 2 + 2) / s, q = this.aside(n.x + a.dx * u + b.dx * v, n.z + a.dz * u + b.dz * v, 3);
      if (q) at.push(q);
    });
    let best: [{ x: number; z: number }, { x: number; z: number }] | null = null, long = 9;
    for (const p of at) for (const q of at) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (d > long) { long = d; best = [p, q]; } }
    if (!best) return null;
    const ends = best.map(({ x, z }) => {
      const y = this.ground.height(x, z);
      this.stock('span pole', () => S.post(8.4, 0x6b5b49, 0.15)).add(x, y, z, 0);
      this.masts.push({ x, y, z, yaw: facing(n.x - x, n.z - z), node: n });
      this.take(x, z, 0.4);
      return [x, y + 7.7, z] as [number, number, number];
    });
    const w: Wire = { a: ends[0], b: ends[1], sag: long * 0.03, r: 0.008 };
    this.lines.push(w, { a: [w.a[0], w.a[1] - 1.75, w.a[2]], b: [w.b[0], w.b[1] - 1.75, w.b[2]], sag: long * 0.012, r: 0.005 });
    return w;
  }
  /** Lights for one arm on such a cable, over its own lanes. */
  private hung(w: Wire, n: Node, a: Arm, lanes: number, rx: number, rz: number, clock: number, kind: string, make: () => P.Prop): void {
    const la = (w.a[0] - n.x) * rx + (w.a[2] - n.z) * rz, lb = (w.b[0] - n.x) * rx + (w.b[2] - n.z) * rz, mid = a.road.oneway ? 0 : a.road.w * 0.22;
    for (const e of [-1, 1]) {
      const t = Math.max(0.1, Math.min(0.9, (mid + e * Math.max(0.9, lanes * 0.8) - la) / (lb - la || 1e-6))), x = w.a[0] + (w.b[0] - w.a[0]) * t, z = w.a[2] + (w.b[2] - w.a[2]) * t, y = w.a[1] + (w.b[1] - w.a[1]) * t - 4 * w.sag * t * (1 - t) - 0.32;
      this.lines.push({ a: [x, y + 0.32, z], b: [x, y, z], sag: 0, r: 0.012 });
      this.head(x, y, z, a.dx, a.dz, clock, kind, make, false, 0.3);
    }
  }

  /** A figure at each end of a crossing, for whoever is on the other side. */
  private people(a: Arm, g: Signal): void {
    const c = a.cross!, us = this.side.american, clock = this.clock(g, a.phase, Math.round(a.road.w * 2) / 2 || 1);
    for (const side of [1, -1]) {
      const k = this.kerb(a.road, c.s + (a.end ? -1 : 1) * 1.9, side, 0.5), q = this.aside(k.x, k.z, 2);
      if (!q || !this.clear(q.x, q.z, 0.1)) continue;
      const y = this.ground.height(q.x, q.z), fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
      this.stock('walk post', () => S.post(2.75, us ? 0x83888c : 0x4a4f52)).add(q.x, y, q.z, k.yaw);
      this.stock('walk head', () => S.walkHead(us)).add(q.x + fx * 0.1, y + 2.72, q.z + fz * 0.1, k.yaw, { clock });
      if (us || hash(g.nodes[0].id, 450) < 0.6) {
        // it faces those who wait along the kerb
        const b = k.yaw + Math.PI / 2;
        this.stock('button', () => S.button(this.side)).add(q.x, y, q.z, b);
        if (us) this.signs.plates.face(this.signs.atlas.board('button'), { x: q.x + Math.sin(b) * 0.066, y: y + 1.24, z: q.z + Math.cos(b) * 0.066, yaw: b, seed: hash(this.count.signals, 451) });
      }
      this.take(q.x, q.z, 0.35);
    }
  }
  /** The globe that marks a British zebra. */
  beacon(at: Spot, seed: number): void {
    this.stock('beacon', S.beacon).add(at.x, this.ground.height(at.x, at.z), at.z, at.yaw, { tint: 0xff9a1e, power: 0.07 + hash(seed, 452) * 0.02 });
    this.take(at.x, at.z, 0.3);
    this.count.small++;
  }

  // ------------------------------------------------------------------------------------------------------ poles and wires

  /** which side of a road its poles are on, and the roads whose lamps hang on them */
  private readonly wiredOn = new Map<Road, 1 | -1>();
  private readonly lit = new Set<Road>();

  private poles(): void {
    const { side } = this, us = side.american, look = poleLook(side), east = EAST.has(this.cc), lampsOnPoles = !us && look.arms > 0 && (east || look.swags || !look.material.startsWith('wood')), ribs = UMBRELLA.has(this.cc);
    if (side.wires < 0.03) return;
    // (from Manila to São Paulo the main streets have more of them than any other)
    const bright = this.doc.screens ?? [], hung = !us && side.wires >= 0.8;
    const ends = new Map<string, number[]>(), wires1 = strings(side), high = leaves(side), row0 = (r: Road): number => (r.name ? [...r.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) : r.id);
    for (const r of this.roads.roads) {
      const m = along(r.line, r.line.len / 2, this.p), town = this.built.density(m.x, m.z); let way: 1 | -1 = -m.dz * 0.53 + m.dx * 0.85 >= 0 ? 1 : -1;
      const rural = town < 0.02 || r.open && this.dark(r, r.line.len / 2); // the same side the whole street long
      // (nor does anybody plant them between the halves of a divided road: in Mesa they stood among the rails of its tram)
      if (r.oneway) { const inner = (w: 1 | -1): boolean => [2, 6, 10].some((d) => { const k = this.kerb(r, r.line.len / 2, w, d), o = this.roads.beside(k.x, k.z, 14); return !!o && o.road !== r && !!o.road.oneway && !this.built.solid(k.x, k.z); }); if (inner(way)) way = -way as 1 | -1; if (inner(way)) continue; }
      if (hung && STRUNG.has(this.cc) && !r.deck && !r.buried && town > 0.12) this.strands(r);
      if (r.rank < 1 || r.deck || r.buried || r.rank > (rural ? 5 : hung ? 4 : 3) || r.oneway && r.w > (hung ? 13 : 9) || r.walls < (east || hung ? 1.9 : 2.6) || rural && r.rank < 2) continue; // (the lanes of Tokyo have theirs against the walls)
      // where the ground is worth most the wires went under it long ago; in the west of America later than in the east
      if (us && town > (WEST.has(this.rc) ? (r.rank > 2 ? 0.25 : 1) : 0.22)) continue;
      // and a street at the edge of a downtown, by a lake say, had its wires buried with the rest
      if (us && !WEST.has(this.rc) && !rural && [[250, 0], [-250, 0], [0, 250], [0, -250]].some(([a, b]) => this.built.density(m.x + a, m.z + b) > 0.4)) continue;
      if (bright.some((b) => Math.hypot(b[0] - m.x, b[2] - m.z) < 70 + r.line.len / 2)) continue; // nor has a square of lit boards any
      if (hash(row0(r), 661) > side.wires * (rural ? 0.75 : 1.15)) continue;
      const [s0, s1] = this.span(r, 1.6), L = s1 - s0, gap = rural ? 52 : east ? 30 : us ? 40 : 35;
      if (L < 3) continue;
      const n = L < 20 ? 0 : Math.max(1, Math.round(L / gap)), row: number[][] = [], out = rural ? 2.6 : 0.5;
      // one gap in the line where a photo sees past it says that there is no line
      if (Array.from({ length: Math.ceil(L / 4) + 1 }, (_, i) => this.kerb(r, Math.min(s1, s0 + i * 4), way, out)).some((k) => this.overlooked(k.x, k.z))) continue;
      for (let i = 0; i <= n; i++) for (const d of east ? [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6] : [0, 1.5, -1.5, 3, -3]) {
        const s = n ? s0 + (L * i) / n : (s0 + s1) / 2, id = r.id * 17 + i;
        let k = this.kerb(r, s + d, way, out);
        // (balconies hang out a good metre over a narrow pavement: a pole keeps clear of them, right at the kerb if need be. In São Paulo and Kampala one ran up through the floor of them)
        const under = (q: Spot): boolean => [0.9, 1.4].some((o) => this.built.solid(q.x - Math.sin(q.yaw) * o, q.z - Math.cos(q.yaw) * o) || this.built.solid(q.x + Math.sin(q.yaw) * o, q.z + Math.cos(q.yaw) * o));
        if (!rural && !east && under(k)) { k = this.kerb(r, s + d, way, 0.22); if (under(k)) continue; }
        // (in a lane without pavements, tarred from wall to wall, it stands against a wall)
        if (!this.open(k.x, k.z, r) && !(east && !rural && this.against(r, s + d, way, k)) || !this.clear(k.x, k.z, rural ? 0.6 : 1.1)) continue;
        const y = this.ground.height(k.x, k.z), u = hash(id, 70), can: Can = ribs || rural && u > 0.1 || !look.arms ? 0 : us ? (u < 0.3 ? 1 : 0) : east ? (u < 0.34 ? 3 : u < 0.46 ? 1 : 0) : u < 0.18 ? 1 : 0;
        this.stock(`pole ${can}`, () => pole(side, can)).add(k.x, y, k.z, k.yaw + (hash(id, 662) - 0.5) * 0.05);
        if (look.swags && hash(id, 663) < 0.35 && !rural) this.stock('coil', S.coil).add(k.x, y, k.z, k.yaw + hash(id, 664) * 6.28);
        this.take(k.x, k.z, 0.35);
        this.count.poles++;
        row.push([k.x, y, k.z, Math.sin(k.yaw), Math.cos(k.yaw)]);
        if (lampsOnPoles && !rural) { this.lamp('poled', k, id); this.count.filled++; this.lit.add(r); }
        if (!rural) { if (ribs) this.ribs(k, y + high, id); else this.drop(k, y + high, r, s + d, way, id); }
        break;
      }
      if (!row.length) continue;
      this.wiredOn.set(r, way);
      for (let i = 1; i < row.length; i++) this.string(row[i - 1], row[i], wires1);
      ends.set(`${r.id}:0`, row[0]);
      ends.set(`${r.id}:1`, row[row.length - 1]);
    }
    // over the junctions, on to the next street
    for (const n of this.roads.nodes) for (const a of n.arms) for (const b of n.arms) {
      const p = ends.get(`${a.road.id}:${a.end}`), q = ends.get(`${b.road.id}:${b.end}`);
      if (p && q && a.road.id < b.road.id && a.dx * b.dx + a.dz * b.dz < -0.93 && Math.hypot(p[0] - q[0], p[2] - q[2]) < 60) this.string(p, q, wires1);
    }
  }
  /** The slack lines of a bazaar: from house to house over the street at any slant, and along the fronts from one to the next. No pole is needed for them, and few such streets have room for one. */
  private strands(r: Road): void {
    const [s0, s1] = this.span(r, 1), end = (s: number, side: number, high: number): [number, number, number] | null => {
      const o = this.wall(r, s, side, r.w / 2 + 6, 3.2);
      if (!o) return null;
      const x = this.p.x - this.p.dz * (o - 0.05) * side, z = this.p.z + this.p.dx * (o - 0.05) * side, up = this.eaves(this.p.x - this.p.dz * (o + 0.3) * side, this.p.z + this.p.dx * (o + 0.3) * side);
      return up > 3.6 ? [x, this.ground.height(x, z) + Math.min(high, up - 0.15), z] : null;
    };
    for (let s = s0 + 3, i = 0; s < s1 - 2; i++) {
      const u = (k: number): number => hash(r.id * 31 + i, 670 + k), across = u(0) < 0.62, side = u(1) < 0.5 ? 1 : -1, on = across ? (u(2) - 0.5) * 9 : 6 + u(2) * 9, a = end(s, side, 5.4 + u(3) * 2.2), b = a && end(Math.min(s1, Math.max(s0, s + on)), across ? -side : side, 5.4 + u(4) * 2.2);
      if (a && b) { const d = Math.hypot(a[0] - b[0], a[2] - b[2]), least = Math.min(a[1], b[1]); for (let k = 0, n = 1 + Math.floor(u(5) * 3.4); k < n; k++) this.lines.push({ a: [a[0], a[1] + k * 0.07, a[2]], b: [b[0], b[1] + k * 0.05, b[2]], sag: Math.min(d * (0.035 + 0.05 * hash(r.id * 31 + i, 680 + k)), least - this.ground.height(a[0], a[2]) - 4.5 > 0 ? least - this.ground.height(a[0], a[2]) - 4.5 : 0.1), r: k ? 0.006 : 0.011 }); }
      s += 5 + u(6) * 9;
    }
  }
  string(p: number[], q: number[], list: Line[]): void {
    const d = Math.hypot(p[0] - q[0], p[2] - q[2]);
    // both ends keep their arms the same way round
    const f = p[3] * q[3] + p[4] * q[4] < 0 ? -1 : 1, own = Math.round(d * 10 + p[0] * 7);
    list.forEach(([side, h, r, slack], i) => this.lines.push({ a: [p[0] + p[3] * side, p[1] + h, p[2] + p[4] * side], b: [q[0] + q[3] * side * f, q[1] + h, q[2] + q[4] * side * f], sag: Math.min(Math.max(0.15, h - 4.3), slack * d * d * (0.8 + hash(i, own) * 0.45) + hash(i, own + 1) * (r > 0.01 ? 0.16 : 0.04)) /* a lorry goes under the loosest */, r }));
  }
  /** Move a spot against the wall of a lane that has no pavement; false where there is no room for a pole beside whoever drives there. */
  private against(r: Road, s: number, side: number, k: Spot): boolean {
    const o = this.wall(r, s, side, r.w / 2 + 4, 2.4) || r.w / 2 + 1.1, off = o - 0.32;
    along(r.line, s, this.p);
    const x = this.p.x - this.p.dz * off * side, z = this.p.z + this.p.dx * off * side;
    if (off < r.w / 2 + 0.2 || this.built.solid(x, z) || this.before(x, z) || this.up(x, z) || (this.roads.beside(x, z, 9)?.d ?? 9) < r.w / 2 + 0.15) return false;
    k.x = x; k.z = z;
    return true;
  }
  /** The line into a house. */
  private drop(k: Spot, y: number, r: Road, s: number, side: number, seed: number): void {
    for (const e of [1, -1]) for (const two of [0, 1]) {
      if (hash(seed + two * 977, 72 + e) > (two ? 0.4 : 0.75)) continue;
      const o = this.wall(r, s + (hash(seed + two * 977, 74) - 0.5) * 12, side * e, r.w / 2 + 11, 2.4);
      if (!o) continue;
      const at = (o: number): [number, number] => [this.p.x - this.p.dz * o * side * e, this.p.z + this.p.dx * o * side * e], [x, z] = at(o - 0.05);
      this.lines.push({ a: [k.x, y, k.z], b: [x, this.ground.height(x, z) + Math.min(4.4 + hash(seed + two, 75) * 1.2, this.eaves(...at(o)) - 0.1), z], sag: 0.25 + o * 0.02, r: 0.008 });
    }
  }
  /** Lines to every house round a pole. */
  private ribs(k: Spot, y: number, seed: number): void {
    for (let i = 0; i < 9; i++) {
      const a = ((i + hash(seed, 680 + i) * 0.7) / 9) * Math.PI * 2, u = Math.sin(a), v = Math.cos(a);
      for (let o = 3; o < 26; o += 0.4) if (this.eaves(k.x + u * o, k.z + v * o) > 2.4) { const x = k.x + u * (o - 0.1), z = k.z + v * (o - 0.1), top = this.eaves(k.x + u * o, k.z + v * o) - 0.1; if (o > 4.5) this.lines.push({ a: [k.x, y - (i % 3) * 0.06, k.z], b: [x, this.ground.height(x, z) + Math.min(4.7 + hash(seed, 690 + i) * 0.7, top), z], sag: 0.12 + o * 0.016, r: 0.005 }); break; }
    }
  }

  // -------------------------------------------------------------------------------------------------------- small things

  /** In America's newer neighbourhoods the post is brought by van: a letter box at the kerb beside every drive. */
  private boxes(): void {
    for (const [i, [x, z]] of (this.doc.drives?.mouths ?? []).entries()) {
      const b = this.roads.beside(x, z, 12);
      if (!b || !b.road.lawns || !b.road.buried) continue;
      const e = hash(this.roads.roads.indexOf(b.road), 497) < 0.5 ? 1 : -1, k = this.kerb(b.road, Math.max(0, Math.min(b.road.line.len, b.s + e * 3.95)), b.side, 0.36), u = hash(i, 498);
      if (Math.hypot(k.x - x, k.z - z) > 6 || !this.clear(k.x, k.z, 0.3)) continue;
      this.stock(`post box ${u < 0.68 ? 0 : u < 0.86 ? 1 : 2}`, () => S.mailbox(u < 0.68 ? 0x17181a : u < 0.86 ? 0xd9d9d4 : 0x23402f, u < 0.68 ? 0x7d6b55 : 0xcfcbbf)).add(k.x, this.ground.height(k.x, k.z), k.z, k.yaw + (hash(i, 499) - 0.5) * 0.14);
      this.take(k.x, k.z, 0.25);
      this.count.small++;
    }
  }

  /** What people who live on lawns have out by their drives: bins at the kerb on the day the lorry comes, which is the same for a whole street; here and there a basket. */
  private yards(): void {
    const { cars = [], mouths = [] } = this.doc.drives ?? {}, down = this.cc === 'AU' || this.cc === 'NZ', first = this.doc.views?.[0];
    const [body, lids] = down ? [0x1d3a2b, [0xa3231d, 0xd0a51c]] : [0x23282a, [0x23282a, 0x1f4b8c]];
    for (const [i, [x, z]] of mouths.entries()) {
      const b = this.roads.beside(x, z, 12);
      if (!b || !b.road.lawns || (first && Math.hypot(first.x - x, first.z - z) < 7)) continue;
      const road = this.roads.roads.indexOf(b.road), e = hash(road, 497) < 0.5 ? -1 : 1;
      if (hash(road, 501) < 0.4 && hash(i, 502) < 0.8) for (const two of [0, 1]) {
        if (two && hash(i, 503) > 0.65) continue;
        const k = this.kerb(b.road, Math.max(0, Math.min(b.road.line.len, b.s + e * (3.5 + two * 0.95 + hash(i + two, 504) * 0.2))), b.side, 0.62), lid = lids[two];
        if (Math.hypot(k.x - x, k.z - z) > 6.5 || !this.clear(k.x, k.z, 0.35)) continue;
        this.stock(`cart ${two}`, () => S.cart(two && !down ? lid : body, lid)).add(k.x, this.ground.height(k.x, k.z), k.z, k.yaw + (hash(i + two, 505) - 0.5) * 0.4);
        this.take(k.x, k.z, 0.4);
        this.count.small++;
      }
    }
    if (down) return;
    for (const [i, [x, z]] of cars.entries()) {
      if (hash(i, 506) > 0.09) continue;
      const m = mouths.reduce<[number, number] | null>((a, q) => (Math.hypot(q[0] - x, q[1] - z) < Math.hypot((a ?? [1e9, 0])[0] - x, (a ?? [0, 1e9])[1] - z) ? q : a), null), L = m ? Math.hypot(x - m[0], z - m[1]) : 0;
      if (!m || L < 5 || L > 30) continue;
      const ux = (x - m[0]) / L, uz = (z - m[1]) / L, e = hash(i, 507) < 0.5 ? 1 : -1, t = Math.max(4.5, L - 4), bx = m[0] + ux * t - uz * e * 3.4, bz = m[1] + uz * t + ux * e * 3.4;
      if (!this.clear(bx, bz, 0.5)) continue;
      this.stock('basket', () => S.basket()).add(bx, this.ground.height(bx, bz), bz, Math.atan2(uz * e, -ux * e));
      this.take(bx, bz, 0.5);
      this.count.small++;
    }
  }

  /** What else stands along the kerb of a town: something to pay for the parking with, cupboards, the morning's rubbish. */
  private pavement(): void {
    if (this.cc === 'US') this.boxes();
    if (/^(US|CA|AU|NZ)$/.test(this.cc)) this.yards();
    const { side } = this, at = new Date(this.doc.time.utc), hour = (at.getUTCHours() + at.getUTCMinutes() / 60 + this.doc.time.offset_h + 24) % 24, us = side.american, ny = this.rc === 'US-NY', then = this.doc.traffic?.year ?? 2020, bags = ny && (hour > 16.5 || hour < 7 || then < 1999);
    for (const r of this.roads.roads) {
      const m = along(r.line, r.line.len / 2, this.p), town = this.built.density(m.x, m.z), shops = this.built.shops(m.x, m.z), [s0, s1] = this.span(r, 5);
      if (r.rank < 1 || r.rank > 5 || r.deck || town < 0.05 || s1 - s0 < 12) continue;
      const put = (kind: string, make: () => P.Prop, s: number, e: number, out: number, room: number, turn = 0, more = {}): boolean => {
        const k = this.kerb(r, s, e, out);
        if ((kind === 'meter' || kind === 'cupboard') && this.doc.views?.some((v) => Math.hypot(k.x - v.x, k.z - v.z) < 15)) return false; // (a gray box on a post before the first shop window)
        if (!this.open(k.x, k.z, r) || !this.clear(k.x, k.z, room) || Math.abs(this.ground.height(k.x, k.z) - this.roads.level(r, s)) > 1.2) return false;
        this.stock(kind, make).add(k.x, this.ground.height(k.x, k.z), k.z, k.yaw + turn, more);
        this.take(k.x, k.z, room);
        this.count.small++;
        return true;
      };
      const paid = (r.bays[0] || r.bays[1]) && shops > (r.lawns ? 0.4 : 0.05) && hash(r.id, 460) < (us ? 0.75 : 0.5);
      if (paid) for (const e of [1, -1]) if (r.bays[e > 0 ? 1 : 0]) {
        if (us && !(ny && then > 2005)) for (let s = s0 + 3; s < s1 - 2; s += 6.2) put('meter', () => S.meter(side), s, e, 0.42, 0.12, Math.PI);
        else for (let s = s0 + 8 + hash(r.id, 461 + e) * 14; s < s1; s += us ? 44 : 65) put('meter', () => S.meter({ ...side, american: false }), s, e, 0.6, 0.35, Math.PI);
      }
      if (!us && !EAST.has(this.cc) && side.priority !== 'none') for (let s = s0 + hash(r.id, 463) * 90, i = 0; s < s1; s += 90, i++) if (hash(r.id * 7 + i, 464) < 0.4) put('cupboard', () => S.cabinet(this.cc === 'GB' || this.cc === 'IE' ? 0x2c4a38 : 0x8d9188, 0.75, 1.1, 0.32), s, hash(r.id, 465) < 0.5 ? 1 : -1, 0.7, 0.55, Math.PI);
      if (bags && r.rank < 5) for (const e of [1, -1]) for (let s = s0 + 2 + hash(r.id, 466 + e) * 12, i = 0; s < s1; s += 13 + hash(r.id * 11 + i, 468) * 22, i++) {
        const u = hash(r.id * 11 + i * 2 + e, 469), blue = u < 0.22;
        if (u < 0.72) put(blue ? 'sacks pale' : 'sacks', () => S.sacks(blue ? 0x9db0bb : 0x101113), s, e, 0.85, 0.85, hash(r.id * 11 + i, 470) * 0.6 - 0.3 + (i % 2 ? Math.PI : 0));
      }
      // what is let into the pavement: in New York hatches over cellars by the walls and the railway's gratings by the kerb, everywhere small lids over taps and cables
      const lay = (kind: Iron, s: number, e: number, out: number, n: number): void => {
        const [along_, across] = HALF[kind], k = this.kerb(r, s, e, out), g = this.ground, h = 0.7, fx = Math.sin(k.yaw), fz = Math.cos(k.yaw), high = this.ground.lift?.(k.x, k.z) ?? 0;
        if (high < 0.05 || !this.clear(k.x, k.z, Math.max(along_, across) + 0.1)) return;
        for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = k.x + fz * a * along_ * 1.1 + fx * b * across * 1.1, z = k.z - fx * a * along_ * 1.1 + fz * b * across * 1.1; if (Math.abs((g.lift?.(x, z) ?? 0) - high) > 0.05 || g.classAt(x, z) !== PAVING) return; }
        this.sheets.push({ x: k.x, y: g.height(k.x, k.z), z: k.z, yaw: k.yaw, nx: (g.height(k.x - h, k.z) - g.height(k.x + h, k.z)) / (2 * h), nz: (g.height(k.x, k.z - h) - g.height(k.x, k.z + h)) / (2 * h), kind, seed: hash(r.id * 5 + n, 481) });
        this.take(k.x, k.z, along_ * 0.8);
      };
      for (const e of [1, -1]) {
        if (ny && shops > 0.1) for (let s = s0 + 5 + hash(r.id, 482 + e) * 18, i = 0; s < s1 - 4; s += 15 + hash(r.id * 7 + i, 484) * 24, i++) lay(Iron.hatch, s, e, 2.3, i * 2 + (e > 0 ? 1 : 0));
        if (ny && r.w > 12 && hash(r.id, 485 + e) < 0.45) for (let s = s0 + 8 + hash(r.id, 487) * 20, i = 0; s < s1 - 12; s += 42 + hash(r.id * 3 + i, 488) * 40, i++) for (let q = 0; q < 3; q++) lay(Iron.vent, s + q * 3.08, e, 1.35, i * 3 + q);
        if (!r.lawns) for (let s = s0 + 2 + hash(r.id, 489 + e) * 9, i = 0; s < s1; s += (us ? 13 : 6) + hash(r.id * 9 + i, 491) * 14, i++) lay(hash(r.id * 9 + i, 492) < (us ? 0.6 : 0.25) ? Iron.valve : Iron.box, s, e, 0.55 + hash(r.id * 9 + i, 493) * 1.1, 900 + i);
      }
      if (hash(r.id, 471) < 0.02) for (let i = 0; i < 3; i++) put('cone', S.cone, s0 + 6 + i * 1.6 + hash(r.id, 472) * 10, 1, 0.35, 0.2);
    }
  }

  /** The square of soil or iron that a tree on paved ground stands in. */
  private pits(trunks: [number, number][]): void {
    const iron = GRATES.has(this.cc), g = this.ground, e = 0.7;
    trunks.forEach(([x, z], i) => {
      const k = g.classAt(x, z);
      if (k !== ASPHALT && k !== PAVING) return;
      let near = 9, yaw = 0, kerb = false;
      this.paths.near(x, z, 9, (t) => { const d = Math.hypot(t.x - x, t.z - z); if (d < near) { near = d; yaw = facing(-t.dz, t.dx); kerb = true; } });
      this.covers.push({ x, y: g.height(x, z), z, yaw, nx: (g.height(x - e, z) - g.height(x + e, z)) / (2 * e), nz: (g.height(x, z - e) - g.height(x, z + e)) / (2 * e), kind: iron ? Lid.iron : kerb && LONG.has(this.cc) ? Lid.bed : Lid.soil, seed: hash(i, 81) });
    });
  }

  // --------------------------------------------------------------------------------------------------------- in the road

  /** What was dropped, where wind and water leave it: most of it lies in the gutter, in drifts, and thins out toward the walls. */
  private litter(): void {
    const much = this.doc.roads?.litter ?? 0;
    if (much <= 0) return;
    for (const r of this.roads.roads) {
      const m = along(r.line, r.line.len / 2, this.p), town = this.built.density(m.x, m.z), shops = this.built.shops(m.x, m.z), [s0, s1] = this.span(r, 1.5);
      if (r.rank < 1 || r.rank > 6 || r.deck || town < 0.05 || s1 - s0 < 6) continue;
      const each = much * (0.55 + Math.min(1.2, shops * 2)) * 2.8; // to a drift of ten metres; two in three of those hold next to none
      for (const e of [1, -1]) for (let d = 0; d * 10 < s1 - s0; d++) {
        const own = r.id * 131 + d * 2 + (e > 0 ? 1 : 0), n = Math.floor(each * 3 * hash(own, 701) ** 2 + hash(own, 702));
        for (let i = 0; i < Math.min(n, 14); i++) {
          const id = own * 17 + i, u = hash(id, 703), s = s0 + d * 10 + 5 + (hash(id, 704) - 0.5) * (hash(own, 705) * 7 + 3), out = u < 0.62 ? -0.32 - 0.3 * hash(id, 706) ** 1.7 : 0.25 + 2.6 * hash(id, 706);
          if (s > s1) continue;
          const k = this.kerb(r, s, e, out), low = out < 0 ? this.kerb(r, s, e, out - 0.3) : k;
          this.shed(k.x, k.z, id, low.x, low.z);
        }
      }
      // and round the corners, where the water turns and the wind lets go of it
      if (this.ground.lift) for (const e of [1, -1]) for (const end of [0, 1]) {
        const own = r.id * 131 + 7919 + e + end * 3, n = Math.floor(each * 5 * hash(own, 701) + hash(own, 702)), line = n ? this.bend(r, end ? s1 : s0, e, end ? 1 : -1) : [];
        for (let i = 0; i < Math.min(n, 14) && line.length; i++) {
          const id = own * 17 + i, q = line[Math.floor(hash(id, 704) * line.length)], out = hash(id, 703) < 0.8 ? 0.02 + 0.32 * hash(id, 706) ** 1.7 : -0.4 - 1.6 * hash(id, 706), o = (hash(id, 710) - 0.5) * 0.4;
          const x = q[0] - q[2] * out + q[3] * o, z = q[1] - q[3] * out - q[2] * o, low = out > 0 ? 0.35 : 0;
          this.shed(x, z, id, x - q[2] * low, z - q[3] * low);
        }
      }
    }
  }
  /** (How high the ground is just by a kerb is not known to a hand's breadth: what lies in the gutter lies as high as the road a step out, at `a`, `b`.) */
  private shed(x: number, z: number, id: number, a: number, b: number): void {
    if (this.built.solid(x, z) || !this.clear(x, z, 0.05) || this.ground.under?.(x, z)) return;
    this.scraps.add(x, this.ground.height(a, b) + 0.004, z, hash(id, 708) * 6.283, hash(id, 707), hash(id, 709));
    this.count.litter++;
  }
  /** The kerb from where a road's own ends, on toward the next: points in the gutter, half a step apart, each with the way to the pavement. */
  private bend(r: Road, s: number, side: number, on: number): [number, number, number, number][] {
    const k = this.kerb(r, s, side, -0.45), out: [number, number, number, number][] = [];
    along(r.line, s, this.p);
    let x = k.x, z = k.z, hx = this.p.dx * on, hz = this.p.dz * on;
    const turn = side * on; // the pavement lies always to the same hand
    for (let i = 0; i < 24; i++) {
      const nx = -hz * turn, nz = hx * turn;
      x += hx * 0.45; z += hz * 0.45;
      let o = -0.5;
      while (o < 0.8 && !this.up(x + nx * o, z + nz * o)) o += 0.06;
      if (o >= 0.8 || o === -0.5) break; // it is lowered here, or an island begins
      const px = x + nx * (o - 0.08), pz = z + nz * (o - 0.08), last = out[out.length - 1];
      if (last) { const u = px - last[0], v = pz - last[1], l = Math.hypot(u, v) || 1, a = hx + 0.8 * u / l, b = hz + 0.8 * v / l, m = Math.hypot(a, b); hx = a / m; hz = b / m; }
      x = px; z = pz;
      out.push([x, z, nx, nz]);
    }
    return out;
  }

  private lids(): void {
    const spots = new Cells<{ x: number; z: number }>(4), lay = (r: Road, s: number, off: number, kind: Lid, seed: number): void => {
      along(r.line, s, this.p);
      const x = this.p.x - this.p.dz * off, z = this.p.z + this.p.dx * off, g = this.ground, e = 0.7, grate = kind === Lid.drain;
      if (g.classAt(x, z) !== ASPHALT) return;
      if (grate) { // it lies where the tar ends: not where the street goes on into a circle or a car park, nor in what is paved over the kerb
        const o = Math.sign(off) * 1.6;
        if (g.classAt(x - this.p.dz * o, z + this.p.dx * o) === ASPHALT || this.up(x, z)) return;
      }
      let ok = true;
      if (!grate) spots.near(x, z, 1.3, (q) => { if (Math.hypot(q.x - x, q.z - z) < 1.3) ok = false; });
      if (!ok) return;
      spots.add(x, z, { x, z });
      // by the kerb only what lies toward the road tells how it leans: on the other side the pavement stands up
      const { dx, dz } = this.p, h = g.height(x, z), to = off > 0 ? -1 : 1, up = (g.height(x + dx * e, z + dz * e) - g.height(x - dx * e, z - dz * e)) / (2 * e), over = (g.height(x - dz * e * to, z + dx * e * to) - h) * (to / e);
      this.covers.push({ x, y: h + (grate ? 0.012 : 0), z, yaw: facing(-dz, dx) + (grate ? 0 : (hash(seed, 76) - 0.5) * 0.16), /* whoever cut round it cut along the street */ nx: dz * over - dx * up, nz: -dx * over - dz * up, kind, seed: hash(seed, 77) });
      this.count.covers++;
    };
    const d = this.doc.paving?.drains ?? [], h = (x: number, z: number): number => this.ground.height(x, z);
    for (let i = 0; i < d.length; i += 4) {
      const [x, z, ox, oz] = d.slice(i, i + 4), over = (h(x + ox * 0.4, z + oz * 0.4) - h(x - ox * 0.4, z - oz * 0.4)) / 0.8, on = (h(x - oz * 0.4, z + ox * 0.4) - h(x + oz * 0.4, z - ox * 0.4)) / 0.8;
      if (this.built.solid(x, z) || Math.abs(over) > 0.2) continue;
      this.covers.push({ x, y: h(x, z) + 0.022, z, yaw: facing(ox, oz), nx: -ox * over + oz * on, nz: -oz * over - ox * on, kind: Lid.sump, seed: hash(i, 77) });
      this.count.covers++;
    }
    // where mains cross there is a lid for each of them, and a small one over every valve
    for (const q of this.roads.nodes) {
      const near = q.arms.filter((a) => a.road.rank >= 1 && !a.road.deck), dense = this.built.density(q.x, q.z);
      if (near.length < 3 || dense < 0.03) continue;
      for (let i = 0, n = Math.round((dense > 0.2 ? 6 : 3) * (0.6 + hash(q.id, 90) * 0.8)); i < n; i++) {
        const a = near[i % near.length], id = q.id * 31 + i, r = a.road, s = (0.1 + hash(id, 91) * 1.1) * Math.max(a.cut, r.w / 2);
        if (s < r.line.len) lay(r, a.end ? r.line.len - s : s, (hash(id, 92) - 0.5) * r.w * 0.7, hash(id, 93) < 0.45 ? Lid.valve : Lid.cover, id);
      }
    }
    for (const r of this.roads.roads) {
      if (r.rank < 1) continue;
      const m = along(r.line, r.line.len / 2, this.p), [s0, s1] = this.span(r, 1), dense = this.built.density(m.x, m.z);
      if (dense < 0.03 || s1 - s0 < 6) continue;
      const n = Math.max(1, Math.round((s1 - s0) / (r.lawns ? 75 : dense > 0.2 ? 13 : dense > 0.1 ? 22 : 38)));
      for (let i = 0; i < n; i++) lay(r, s0 + ((i + 0.1 + hash(r.id * 23 + i, 78) * 0.8) / n) * (s1 - s0), (hash(r.id * 23 + i, 79) - 0.5) * Math.min(7, r.w * 0.55), hash(r.id * 23 + i, 94) < 0.35 ? Lid.valve : Lid.cover, r.id * 23 + i);
      const k = Math.max(1, Math.round((s1 - s0) / 70));
      // a drain lies along a straight kerb, clear of the corner's curve
      const bends = (s: number): boolean => { const a = along(r.line, s - 2.5, this.p), dx = a.dx, dz = a.dz, b = along(r.line, s + 2.5, this.p); return dx * b.dx + dz * b.dz < 0.994; }, from = s0 + 5, room = s1 - s0 - 10;
      if (room > 0) for (let i = 0; i <= k; i++) {
        let s = from + (room * i) / k;
        for (let n = 0; n < 5 && bends(s); n++) s += (i < k / 2 ? 1 : -1) * 2.5;
        if (!bends(s) && s > s0 && s < s1) for (const side of [1, -1]) lay(r, s, side * (r.w / 2 - (r.lawns ? 0.3 : 0.36)), Lid.drain, r.id * 31 + i * 2 + side);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------------------- each frame

  update(camera: THREE.PerspectiveCamera, time: number, height: number): void {
    const g = this.glow, tan = Math.tan((camera.fov * Math.PI) / 360);
    g.screen.value = 1 / this.sky.exposure;
    g.pixel.value = (2 * tan) / height;
    lampPower(this.sky);
    this.scraps.update(camera.position);
    if (this.beyond) this.beyond.visible = this.sky.darkness.value > 0.01;
    if (this.halo) this.halo.visible = this.sky.darkness.value > 0.01;
    // the lights change
    const px = g.states.image.data as Uint8Array, blink = Math.floor(time * 2) % 2 === 0, us = this.side.american;
    let changed = false;
    this.clocks.forEach((c, i) => {
      let v: number = c.width ? walkAt(c.g, c.phase, c.width, time) : lampsAt(c.g, c.phase, time);
      if (c.width && v === 2) v = blink ? (us ? 0 : 1) : 3;
      if (px[i * 4] !== v) { px[i * 4] = v; changed = true; }
      if (!us || !c.width) return;
      // the seconds left to cross, once the hand has begun to flash
      const left = walkLeft(c.g, c.phase, c.width, time), tens = left > 9 ? BARS[Math.floor(left / 10) % 10] : 0, ones = left >= 0 ? BARS[left % 10] : 0;
      if (px[i * 4 + 1] !== tens || px[i * 4 + 2] !== ones) { px[i * 4 + 1] = tens; px[i * 4 + 2] = ones; changed = true; }
    });
    if (changed) g.states.needsUpdate = true;

    const e = camera.position, dir = camera.getWorldDirection(new THREE.Vector3());
    if (this.last.distanceTo(e) < 2 && this.lastDir.dot(dir) > 0.9985) return;
    this.last.copy(e);
    this.lastDir.copy(dir);
    const half = Math.atan(tan * Math.hypot(1, camera.aspect)) + 0.2, cosH = Math.cos(Math.min(half, Math.PI)), zoom = Math.min(3, Math.tan((25 * Math.PI) / 180) / tan);
    for (const s of this.stocks.values()) s.fill(e, dir, cosH, zoom);
    this.signs.fill(e, dir, cosH, zoom);
    this.maps?.near(e);
  }
}
