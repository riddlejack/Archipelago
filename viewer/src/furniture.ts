// What stands on the pavement and where: things the map has, turned to face the road, and lamps, signs, wires and covers
// put where that country would have them.
import * as THREE from 'three/webgpu';
import * as P from './props';
import { Rows, motorcycle, scooter } from './scooters';
import { Glow, Lid, Stock, halos, plates, propMaterial, wires, type Halo, type Plate, type Wire } from './instances';
import { castLamps, lampPower, type Light } from './lamplight';
import { ASPHALT, PAVING, Cells, along, hash, lampsAt, walkAt, type Arm, type At, type Built, type Ground, type Node, type Road, type Roads, type Signal, type Slot } from './roads';
import type { Walks } from './walks';
import type { WorldDoc } from './load';
import type { Sky } from './sky';

const set = (s: string): Set<string> => new Set(s.split(' '));
const AMERICA = set('US CA');
const GRATES = set('FR BE LU CH ES PT IT AR UY CL CN KR SG AE QA'), LONG = set('US CA'); // who lays iron round a street tree, and who gives it a long bed of soil
/** a slim column, signals before the junction */
const EUROPE = set('GB IE FR DE NL BE LU ES PT IT CH AT DK SE NO FI IS PL CZ SK HU SI HR RS BA ME MK AL GR BG RO MD UA BY LT LV EE RU GE AM AZ TR CY MT MC AD SM LI XK MA TN DZ IL');
/** lamps on the poles that carry the wires, signals lying on their side */
const EAST = set('JP KR TW');
/** where wires still run overhead along ordinary streets */
const WIRED = set('JP TW KR PH TH VN ID IN BD LK NP MM KH LA BR MX CO PE EC BO CL AR UY PY VE GT HN SV NI CR PA DO JM GE AM AZ UA TR RO BG GR AL MD RS MK AU NZ ZA NG GH KE EG LB');
const WEST = set('US-CA US-WA US-OR US-HI US-NV US-AZ US-NM US-TX US-ID US-AK');
const DARK_HEADS = set('US-CA US-NV US-AZ US-UT US-CO US-OR US-WA US-HI US-FL US-MD US-VA US-DC');

interface Spot { x: number; z: number; yaw: number }
const facing = (dx: number, dz: number): number => Math.atan2(dx, dz);

export class Furniture {
  readonly group = new THREE.Group();
  /** how many of each came from the map and how many did not */
  readonly count = { lamps: 0, filled: 0, mapped: 0, poles: 0, signals: 0, signs: 0, covers: 0, bikes: 0 };
  private readonly stocks = new Map<string, Stock>();
  /** every street lamp's light */
  readonly lights: Light[] = [];
  private readonly glows: Halo[] = [];
  private readonly lines: Wire[] = [];
  private readonly covers: Plate[] = [];
  private readonly clocks: { g: Signal; phase: 0 | 1; width: number }[] = [];
  private readonly taken = new Cells<{ x: number; z: number; r: number; lamp: boolean }>(16);
  private readonly paths = new Cells<{ x: number; z: number; dx: number; dz: number; half: number }>(8);
  private readonly glow: Glow;
  private halo: THREE.Mesh | null = null;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private readonly p: At = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly cc: string;
  private readonly rc: string;
  private readonly keep: number;
  /** where the benches stand, for whoever sits on them */
  readonly benches: { x: number; y: number; z: number; yaw: number }[] = [];

  constructor(private readonly doc: WorldDoc, private readonly ground: Ground, private readonly sky: Sky, private readonly roads: Roads, private readonly walks: Walks, private readonly built: Built, trunks: [number, number][] = [], slots: Slot[] = [], rows: Rows | null = null, bikes: Set<number> = new Set()) {
    this.cc = (doc.place.cc ?? '').toUpperCase();
    this.rc = (doc.place.rc ?? '').toUpperCase();
    this.keep = roads.left ? -1 : 1;
    for (const w of walks.walks) for (let s = 0; s <= w.len; s += 2) { along(w, s, this.p); this.paths.add(this.p.x, this.p.z, { ...this.p, half: w.half }); }
    for (const [x, z] of trunks) this.take(x, z, 0.35);
    this.mapped();
    this.signals();
    this.signs();
    this.poles();
    this.fill();
    if (rows) this.twoWheelers(rows, slots, bikes);
    this.lids();
    this.pits(trunks);

    this.glow = new Glow(sky, this.clocks.length, AMERICA.has(this.cc));
    const mat = propMaterial(this.glow), glass = propMaterial(this.glow, true);
    for (const [k, s] of this.stocks) s.build(k === 'glass' ? glass : mat, this.group);
    if (this.lines.length) this.group.add(wires(this.lines, this.glow));
    if (this.covers.length) this.group.add(plates(this.covers));
    if (this.glows.length) { this.halo = halos(this.glows, this.glow); this.group.add(this.halo); }
    if (this.lights.length) castLamps(this.lights, doc.rings[0]);
  }

  // ------------------------------------------------------------------------------------------------------- finding room

  private stock(kind: string, make: () => P.Prop): Stock {
    let s = this.stocks.get(kind);
    if (!s) this.stocks.set(kind, (s = new Stock(make())));
    return s;
  }
  private take(x: number, z: number, r: number, lamp = false): void { this.taken.add(x, z, { x, z, r, lamp }); }
  clear(x: number, z: number, r: number): boolean {
    let ok = true;
    this.taken.near(x, z, r + 3, (t) => { if (Math.hypot(t.x - x, t.z - z) < r + t.r) ok = false; });
    return ok;
  }
  private open(x: number, z: number, road: Road | null = null): boolean {
    return !this.built.solid(x, z) && !this.before(x, z) && (this.ground.classAt(x, z) !== ASPHALT || (road !== null && road.w < road.drawn));
  }
  /** Right before the eyes of somebody standing where the world opens: nothing made up goes there. */
  private before(x: number, z: number): boolean {
    for (const v of this.doc.views ?? []) {
      const u = x - v.x, w = z - v.z, d = Math.hypot(u, w), a = (v.yaw * Math.PI) / 180, ahead = (u * Math.sin(a) - w * Math.cos(a)) / d;
      if (d < 1.2 || (d < 16 && ahead > (d < 6 ? 0.6 : 0.88))) return true;
    }
    return false;
  }
  /** On the pavement beside a road, `out` metres from the kerb, looking at the road. */
  private kerb(r: Road, s: number, side: number, out: number): Spot {
    const real = r.walls < r.w / 2 + 2.9, off = Math.min(r.w / 2 + out, real ? r.walls - 0.35 : 1e9);
    along(r.line, s, this.p);
    const { x, z, dx, dz } = this.p;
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
    this.doc.things.forEach(([k, x, , z], i) => {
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
      if (k === 'signal') return;
      if (k === 'stop') { if (b) stops.push(at); return; }
      if (!this.open(at.x, at.z, b?.road ?? null)) { const q = this.aside(at.x, at.z, 3); if (!q) return; at.x = q.x; at.z = q.z; }
      if (k === 'lamp') { this.lamp(this.style(at, kerbside ? b!.road : null), at, i); this.count.lamps++; return; }
      const y = this.ground.height(at.x, at.z);
      if (!this.clear(at.x, at.z, k === 'bollard' ? 0.1 : k === 'racks' || k === 'bench' ? 0.75 : 0.3)) return;
      if (k === 'hydrant') this.stock('hydrant', () => P.hydrant(cc, rc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'bench') { this.stock('bench', () => P.bench(cc)).add(at.x, y, at.z, at.yaw); this.benches.push({ x: at.x, y, z: at.z, yaw: at.yaw }); }
      else if (k === 'bin') this.stock('bin', () => P.bin(cc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'bollard') this.stock('bollard', () => P.bollard(cc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'post') this.stock('post', () => P.letters(cc)).add(at.x, y, at.z, at.yaw);
      else if (k === 'pole') this.stock('pole', () => P.pole(!this.concrete(), false, EAST.has(cc))).add(at.x, y, at.z, at.yaw);
      else if (k === 'racks') this.rack(at, y, i);
      else return;
      this.count.mapped++;
      this.take(at.x, at.z, k === 'racks' ? 1.1 : k === 'bench' ? 0.8 : 0.3);
    });
    for (const [i, at] of stops.entries()) this.stop(at, i, stops);
  }

  /** Scooters and motorcycles, where the country has them. */
  private twoWheelers(rows: Rows, slots: Slot[], bikes: Set<number>): void {
    const put = (kind: 'scooter' | 'motorcycle', x: number, z: number, yaw: number, tint: number): void => {
      if (this.before(x, z)) return;
      this.stock(kind, kind === 'scooter' ? scooter : motorcycle).add(x, this.ground.height(x, z), z, yaw, { tint });
      this.count.bikes++;
    };
    rows.bays(slots, bikes, put);
    rows.strips(put, (x, z, r, on) => this.clear(x, z, 0.35) && (on || this.open(x, z, r)), (r) => this.span(r, 3));
  }

  /** Hoops, and whichever bicycles are locked to them. */
  private rack(at: Spot, y: number, i: number): void {
    this.stock('racks', P.racks).add(at.x, y, at.z, at.yaw);
    const c = Math.cos(at.yaw), s = Math.sin(at.yaw), town = Math.min(1, this.built.density(at.x, at.z) / 0.3);
    for (let j = 0; j < 6; j++) {
      if (hash(i * 7 + j, 62) > 0.25 + town * 0.35) continue;
      const u = (Math.floor(j / 2) - 1) * 0.9 + (j % 2 ? 0.13 : -0.13), v = (hash(i * 7 + j, 63) - 0.5) * 0.25, x = at.x + c * u + s * v, z = at.z - s * u + c * v;
      this.stock('bicycle', P.bicycle).add(x, this.ground.height(x, z), z, at.yaw + (j % 2 ? Math.PI : 0) + (hash(i * 7 + j, 64) - 0.5) * 0.14, { tint: [0x1c1d1f, 0x9b2420, 0x2b4f86, 0xd9d9d4, 0x2f6b4a, 0x7d8386, 0xd2a32a, 0x1c1d1f][Math.floor(hash(i * 7 + j, 65) * 8)] });
    }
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
    const { cc } = this;
    if (!r) return AMERICA.has(cc) || !(EUROPE.has(cc) || cc === '') ? 'acorn' : 'column';
    if (AMERICA.has(cc)) return 'cobra';
    // streets with walls close on both sides have no room for posts
    if (r.rank < 4 && r.walls < 3.2) return 'wall';
    if (r.rank < 4 && r.walls < 4.6 && EUROPE.has(cc)) return 'span';
    if (r.c === 'living_street' && EUROPE.has(cc)) return 'column';
    return EUROPE.has(cc) || EAST.has(cc) || cc === '' ? 'slim' : 'cobra';
  }

  private lamp(kind: P.LampKind, at: Spot, seed: number, dy = 0): void {
    const shape = this.shapes[kind] ??= P.LAMPS[kind](), y = this.ground.height(at.x, at.z) + dy, power = 0.85 + hash(seed, 67) * 0.3, c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    const [lx, ly, lz] = shape.light, x = at.x + lx * c + lz * s, z = at.z - lx * s + lz * c;
    const hex = (Math.round(Math.sqrt(shape.tone[0]) * 255) << 16) | (Math.round(Math.sqrt(shape.tone[1]) * 255) << 8) | Math.round(Math.sqrt(shape.tone[2]) * 255);
    this.stock(`lamp ${kind}`, () => shape).add(at.x, y, at.z, at.yaw, { tint: hex, power });
    this.lights.push({ x, y: y + ly, z, ground: this.ground.height(x, z), lumen: shape.lumen * power, tone: shape.tone });
    const down = kind !== 'acorn' && kind !== 'column' && kind !== 'wall';
    this.glows.push({ x, y: y + ly, z, r: down ? 0.95 : 0.7, power: power * (down ? 1.1 : 0.8), tone: shape.tone, face: down ? [0, -1, 0] : [0, 0, 0], back: down ? 0.45 : 1, glow: P.GLOW.lamp, clock: 0 });
    this.take(at.x, at.z, 0.35, true);
  }
  private readonly shapes: Partial<Record<P.LampKind, P.LampShape>> = {};

  private lampNear(x: number, z: number, r: number): boolean {
    let near = false;
    this.taken.near(x, z, r, (t) => { if (t.lamp && Math.hypot(t.x - x, t.z - z) < r) near = true; });
    return near;
  }

  /** Lamps where the map has none: along streets on alternate sides, and through parks. */
  private fill(): void {
    let id = 0;
    const known = this.count.lamps > 0;
    // corners first, being where light is wanted most: one, or two across from each other where there are signals
    for (const n of this.roads.nodes) {
      const arms = n.arms.filter((a) => a.road.rank > 0 && a.road.c !== 'motorway');
      if (n.arms.length < 3 || arms.length < 2 || this.built.density(n.x, n.z) < 0.03) continue;
      let left = n.signal ? 2 : 1;
      for (const a of arms.sort((p, q) => q.road.rank - p.road.rank || p.road.id - q.road.id)) {
        if (!left) break;
        const L = a.road.line.len, wired = this.side.get(a.road);
        if (this.lit.has(a.road)) { left--; continue; }
        const kind = this.style({ x: n.x, z: n.z }, a.road), at = this.kerb(a.road, a.end ? L - a.cut - 1.2 : a.cut + 1.2, wired ? -wired : (a.end ? 1 : -1) * this.keep, 0.55);
        id++;
        if (kind === 'wall' || kind === 'span' || (known && this.mappedNear(at.x, at.z)) || !this.open(at.x, at.z, a.road) || !this.clear(at.x, at.z, 0.45) || this.lampNear(at.x, at.z, 15)) continue;
        this.lamp(kind, at, id + 7000);
        this.count.filled++;
        left--;
      }
    }
    for (const r of this.roads.roads) {
      const m = along(r.line, r.line.len / 2, this.p);
      if (r.c === 'service' || r.c === 'unknown' || this.built.density(m.x, m.z) < 0.03) continue;
      const kind = this.style(this.p, r), gap = { cobra: 36, slim: 31, acorn: 28, column: 24, wall: 22, span: 27, poled: 30 }[kind], both = r.w > 15;
      const [s0, s1] = this.span(r, 2.5), n = Math.max(1, Math.round((s1 - s0) / gap)), wired = this.side.get(r), start = hash(r.id, 68) < 0.5 ? 1 : -1;
      if (s1 - s0 < 4) continue;
      for (let i = 0; i < n; i++) for (const e of both ? [0, 1] : [0]) {
        const s = s0 + ((i + 0.5 + (both && e ? 0.25 : 0)) / n) * (s1 - s0), side = both ? (e ? 1 : -1) : wired && !EAST.has(this.cc) ? -wired : i % 2 ? start : -start;
        id++;
        if (this.lit.has(r)) continue; // its lamps hang on the wires' poles
        let at = this.kerb(r, s, side, 0.55), done = false;
        // where the map marks some lamps, a gap in them near by is more likely real
        if (known && this.mappedNear(at.x, at.z)) continue;
        if (kind === 'span') { along(r.line, s, this.p); this.hang({ x: this.p.x, z: this.p.z, yaw: at.yaw }, id); continue; }
        if (kind === 'wall') { const w = this.onWall(r, s, side) ?? this.onWall(r, s, -side); if (w && !this.lampNear(w.x, w.z, 12)) this.lamp('wall', w, id), this.count.filled++; continue; }
        for (const d of [0, 1.5, -1.5, 3, -3, 5, -5]) {
          at = this.kerb(r, s + d, side, 0.55);
          if (!this.open(at.x, at.z, r) || !this.clear(at.x, at.z, 0.5) || this.lampNear(at.x, at.z, both ? 11 : 17)) continue;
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
        if (Math.max(this.built.density(x, z), this.built.density(x + 90, z), this.built.density(x - 90, z), this.built.density(x, z + 90), this.built.density(x, z - 90)) < 0.08) continue;
        if (!this.open(x, z) || !this.clear(x, z, 0.5) || this.lampNear(x, z, 20)) continue;
        const b = this.roads.beside(x, z, 16);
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
  private span(r: Road, more: number): [number, number] {
    const cut = (n: Node, e: 0 | 1): number => n.arms.find((a) => a.road === r && a.end === e)!.cut;
    return [cut(this.roads.nodes[r.a], 0) + more, r.line.len - cut(this.roads.nodes[r.b], 1) - more];
  }
  /** Where the houses beside a road begin. */
  private wall(r: Road, s: number, side: number, most: number): number {
    along(r.line, s, this.p);
    for (let o = 0.6; o < most; o += 0.1) if (this.built.solid(this.p.x - this.p.dz * o * side, this.p.z + this.p.dx * o * side)) return o;
    return 0;
  }
  private onWall(r: Road, s: number, side: number): Spot | null {
    const o = this.wall(r, s, side, 5);
    if (!o) return null;
    const { x, z, dx, dz } = this.p;
    return { x: x - dz * (o - 0.05) * side, z: z + dx * (o - 0.05) * side, yaw: facing(dz * side, -dx * side) };
  }
  /** A lamp on a wire from house to house. */
  private hang(at: Spot, id: number): void {
    const b = this.roads.beside(at.x, at.z, 6);
    if (!b || this.lampNear(at.x, at.z, 14)) return;
    const o = [1, -1].map((side) => this.wall(b.road, b.s, side, 8));
    if (!o[0] || !o[1]) { const w = this.onWall(b.road, b.s, o[0] ? 1 : -1); if (w) { this.lamp('wall', w, id); this.count.filled++; } return; }
    const { x, z, dx, dz } = this.p, y = this.ground.height(x, z) + 6.35, end = (d: number): [number, number, number] => [x - dz * d, y + 0.2, z + dx * d];
    this.lamp('span', { x, z, yaw: at.yaw }, id, 0.1);
    this.lines.push({ a: end(o[0]), b: end(-o[1]), sag: 0.35, r: 0.006 });
    this.count.filled++;
  }

  // ------------------------------------------------------------------------------------------------------ signals and signs

  private clock(g: Signal, phase: 0 | 1, width: number): number {
    const i = this.clocks.findIndex((c) => c.g === g && c.phase === phase && c.width === width);
    return i >= 0 ? i : this.clocks.push({ g, phase, width }) - 1;
  }
  private head(x: number, y: number, z: number, dx: number, dz: number, clock: number, kind: string, make: () => P.Prop, across: boolean): void {
    this.stock(kind, make).add(x, y, z, facing(dx, dz), { clock });
    for (let i = 0; i < 3; i++) {
      const u = across ? (i - 1) * 0.3 : 0, v = across ? -0.18 : -0.2 - i * 0.3;
      this.glows.push({ x: x + dz * u + dx * 0.15, y: y + v, z: z - dx * u + dz * 0.15, r: 0.36, power: 0.7, tone: [1, 1, 1], face: [dx, 0, dz], back: 0, glow: P.GLOW.red + i, clock });
    }
    this.count.signals++;
  }

  /** Lights where the map has them, working the clock the traffic obeys. */
  private signals(): void {
    const us = AMERICA.has(this.cc), east = EAST.has(this.cc) || this.cc === 'CN', europe = EUROPE.has(this.cc) || this.roads.left && !EAST.has(this.cc);
    const dark = DARK_HEADS.has(this.rc) || !us, kind = `head${east ? ' across' : ''}`, make = (): P.Prop => P.head(dark ? 0x141617 : 0xd39a12, dark && !east, east);
    for (const g of this.roads.signals) for (const n of g.nodes) for (const a of n.arms) {
      const lanes = a.road.lanes[a.end ? 0 : 1];
      if (a.road.line.len < 32 && this.roads.nodes[a.end ? a.road.a : a.road.b].signal === g) continue; // inside the junction
      const tx = -a.dx, tz = -a.dz, rx = -tz * this.keep, rz = tx * this.keep;
      if (a.cross) this.people(a, g);
      if (!lanes.length || n.arms.length < 3) continue;
      const clock = this.clock(g, a.phase, 0), L = a.road.line.len;
      if (europe) {
        // at the line, on the driver's own side; with two lanes or more, on the other side too
        const s = a.end ? L - a.cut - 0.7 : a.cut + 0.7;
        along(a.road.line, s, this.p);
        const c = { ...this.p };
        for (const k of lanes.length > 1 && a.road.oneway ? [1, -1] : [1]) {
          const q = this.aside(c.x + rx * k * (a.road.w / 2 + 0.65), c.z + rz * k * (a.road.w / 2 + 0.65), 2.5);
          if (!q) continue;
          const y = this.ground.height(q.x, q.z);
          this.stock('signal post', () => P.post(3.35, 0x3a3f42)).add(q.x, y, q.z, facing(a.dx, a.dz));
          this.head(q.x + a.dx * 0.1, y + 3.4, q.z + a.dz * 0.1, a.dx, a.dz, clock, kind, make, false);
          this.take(q.x, q.z, 0.4);
        }
        continue;
      }
      // beyond the junction, on an arm over the lanes
      const opp = n.arms.find((o) => o !== a && o.dx * tx + o.dz * tz > 0.8);
      let bx: number, bz: number;
      if (opp) {
        along(opp.road.line, opp.end ? opp.road.line.len - opp.cut - 0.2 : opp.cut + 0.2, this.p);
        bx = this.p.x + rx * (opp.road.w / 2 + 0.75); bz = this.p.z + rz * (opp.road.w / 2 + 0.75);
      } else {
        const D = Math.max(...n.arms.filter((o) => o !== a).map((o) => o.road.w / 2)) + 1.3;
        bx = n.x + tx * D + rx * Math.min(a.road.w / 2, 3); bz = n.z + tz * D + rz * Math.min(a.road.w / 2, 3);
      }
      const q = this.aside(bx, bz);
      if (!q) continue;
      const y = this.ground.height(q.x, q.z), over = lanes.map((l) => { along(l, l.len, this.p); return (this.p.x - q.x) * -rx + (this.p.z - q.z) * -rz; }).filter((d) => d > 1.2 && d < 13), reach = Math.max(2.4, ...over) + 0.4;
      this.stock('mast', P.mast).add(q.x, y, q.z, facing(-rx, -rz), { stretch: reach - 0.4 });
      for (const d of over) this.head(q.x - rx * d + a.dx * 0.13, y + (east ? 6.1 : 6.35), q.z - rz * d + a.dz * 0.13, a.dx, a.dz, clock, kind, make, east);
      if (!east) this.head(q.x + a.dx * 0.25, y + 3.75, q.z + a.dz * 0.25, a.dx, a.dz, clock, kind, make, false);
      this.take(q.x, q.z, 0.45);
    }
  }

  /** A figure at each end of a crossing, for whoever is on the other side. */
  private people(a: Arm, g: Signal): void {
    const c = a.cross!, us = AMERICA.has(this.cc), clock = this.clock(g, a.phase, Math.round(a.road.w * 2) / 2 || 1);
    for (const side of [1, -1]) {
      const k = this.kerb(a.road, c.s + (a.end ? -1 : 1) * 1.9, side, 0.5), q = this.aside(k.x, k.z, 2);
      if (!q || !this.clear(q.x, q.z, 0.1)) continue;
      const y = this.ground.height(q.x, q.z), fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
      this.stock('walk post', () => P.post(2.75, us ? 0x83888c : 0x3a3f42)).add(q.x, y, q.z, k.yaw);
      this.stock('walk head', () => P.walkHead(us)).add(q.x + fx * 0.1, y + 2.75, q.z + fz * 0.1, k.yaw, { clock });
      this.take(q.x, q.z, 0.35);
    }
  }

  /** Who gives way where there are no lights. */
  private signs(): void {
    const us = AMERICA.has(this.cc);
    for (const n of this.roads.nodes) {
      if (n.signal || n.arms.length < 3 || this.built.density(n.x, n.z) < 0.015) continue;
      const top = Math.max(...n.arms.map((a) => a.road.rank)), real = n.arms.filter((a) => a.road.rank > 0);
      for (const a of real) {
        if (!a.road.lanes[a.end ? 0 : 1].length || (a.road.rank === top && !(us && real.length > 2 && real.every((o) => o.road.rank === top)))) continue;
        if (!us && top < 3) continue;
        const k = this.kerb(a.road, a.end ? a.road.line.len - a.cut - 0.4 : a.cut + 0.4, (a.end ? 1 : -1) * this.keep, 0.55), q = this.aside(k.x, k.z, 1.5);
        if (!q || !this.clear(q.x, q.z, 0.3)) continue;
        this.stock('sign', us ? P.stopSign : P.giveWay).add(q.x, this.ground.height(q.x, q.z), q.z, facing(a.dx, a.dz));
        this.take(q.x, q.z, 0.3);
        this.count.signs++;
      }
    }
  }

  // ------------------------------------------------------------------------------------------------------ poles and wires

  private concrete(): boolean { return !AMERICA.has(this.cc) && !set('AU NZ').has(this.cc); }
  /** which side of a road its poles are on, and the roads whose lamps hang on them */
  private readonly side = new Map<Road, 1 | -1>();
  private readonly lit = new Set<Road>();

  private poles(): void {
    const { cc, rc } = this, us = AMERICA.has(cc), lampsOnPoles = !us && WIRED.has(cc) && cc !== 'AU' && cc !== 'NZ';
    if (!us && !WIRED.has(cc)) return;
    const ends = new Map<string, number[]>(), wood = !this.concrete(), gap = cc === 'JP' || cc === 'TW' ? 30 : 37;
    for (const r of this.roads.roads) {
      const m = along(r.line, r.line.len / 2, this.p), town = this.built.density(m.x, m.z), side: 1 | -1 = -m.dz * 0.53 + m.dx * 0.85 >= 0 ? 1 : -1; // the same side the whole street long
      if (r.rank < 1 || r.rank > (us ? 3 : 3) || r.oneway && r.w > 9 || town < 0.02 || r.walls < 2.6) continue;
      if (us && !(WEST.has(rc) ? r.rank <= 2 || town < 0.25 : town < 0.22)) continue;
      const [s0, s1] = this.span(r, 1.6), L = s1 - s0;
      if (L < 3) continue;
      const n = L < 20 ? 0 : Math.max(1, Math.round(L / gap)), row: number[][] = [];
      for (let i = 0; i <= n; i++) for (const d of [0, 1.5, -1.5, 3, -3]) {
        const s = n ? s0 + (L * i) / n : (s0 + s1) / 2, k = this.kerb(r, s + d, side, 0.5);
        if (!this.open(k.x, k.z, r) || !this.clear(k.x, k.z, 1.1)) continue;
        const y = this.ground.height(k.x, k.z), can = hash(r.id * 17 + i, 70) < 0.3;
        this.stock(can ? 'pole can' : 'pole', () => P.pole(wood, can, EAST.has(cc))).add(k.x, y, k.z, k.yaw);
        this.take(k.x, k.z, 0.35);
        this.count.poles++;
        row.push([k.x, y, k.z, Math.sin(k.yaw), Math.cos(k.yaw)]);
        if (lampsOnPoles) { this.lamp('poled', k, r.id * 17 + i); this.count.filled++; this.lit.add(r); }
        this.drop(k, y, r, s + d, side, r.id * 17 + i, wood);
        break;
      }
      if (!row.length) continue;
      this.side.set(r, side);
      for (let i = 1; i < row.length; i++) this.string(row[i - 1], row[i], wood);
      ends.set(`${r.id}:0`, row[0]);
      ends.set(`${r.id}:1`, row[row.length - 1]);
    }
    // over the junctions, on to the next street
    for (const n of this.roads.nodes) for (const a of n.arms) for (const b of n.arms) {
      const p = ends.get(`${a.road.id}:${a.end}`), q = ends.get(`${b.road.id}:${b.end}`);
      if (p && q && a.road.id < b.road.id && a.dx * b.dx + a.dz * b.dz < -0.93 && Math.hypot(p[0] - q[0], p[2] - q[2]) < 60) this.string(p, q, wood);
    }
  }
  private string(p: number[], q: number[], wood: boolean): void {
    const d = Math.hypot(p[0] - q[0], p[2] - q[2]);
    // both ends keep their arms the same way round
    const f = p[3] * q[3] + p[4] * q[4] < 0 ? -1 : 1;
    P.strings(wood).forEach(([side, h, r], i) => this.lines.push({ a: [p[0] + p[3] * side, p[1] + h, p[2] + p[4] * side], b: [q[0] + q[3] * side * f, q[1] + h, q[2] + q[4] * side * f], sag: (i < 3 ? 0.00042 : 0.00065) * d * d + hash(i, Math.round(d * 10)) * 0.12, r }));
  }
  /** The line into a house. */
  private drop(k: Spot, y: number, r: Road, s: number, side: number, seed: number, wood: boolean): void {
    for (const e of [1, -1]) {
      if (hash(seed, 72 + e) > 0.75) continue;
      const o = this.wall(r, s + (hash(seed, 74) - 0.5) * 7, side * e, r.w / 2 + 11);
      if (!o) continue;
      const x = this.p.x - this.p.dz * (o - 0.05) * side * e, z = this.p.z + this.p.dx * (o - 0.05) * side * e, h = wood ? 7.9 : 7.1;
      this.lines.push({ a: [k.x, y + h, k.z], b: [x, this.ground.height(x, z) + 4.4 + hash(seed, 75) * 1.2, z], sag: 0.25 + o * 0.02, r: 0.008 });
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

  private lids(): void {
    for (const r of this.roads.roads) {
      if (r.rank < 1) continue;
      const m = along(r.line, r.line.len / 2, this.p), [s0, s1] = this.span(r, 1);
      if (this.built.density(m.x, m.z) < 0.03 || s1 - s0 < 6) continue;
      const lay = (s: number, off: number, grate: boolean, seed: number): void => {
        along(r.line, s, this.p);
        const x = this.p.x - this.p.dz * off, z = this.p.z + this.p.dx * off, g = this.ground, e = 0.7;
        if (g.classAt(x, z) !== ASPHALT) return;
        this.covers.push({ x, y: g.height(x, z), z, yaw: grate ? facing(-this.p.dz, this.p.dx) : hash(seed, 76) * 6.28, nx: (g.height(x - e, z) - g.height(x + e, z)) / (2 * e), nz: (g.height(x, z - e) - g.height(x, z + e)) / (2 * e), kind: grate ? Lid.drain : Lid.cover, seed: hash(seed, 77) });
        this.count.covers++;
      };
      const n = Math.max(1, Math.round((s1 - s0) / 38));
      for (let i = 0; i < n; i++) lay(s0 + ((i + 0.2 + hash(r.id * 23 + i, 78) * 0.6) / n) * (s1 - s0), (hash(r.id * 23 + i, 79) - 0.5) * Math.min(5, r.w * 0.45), false, r.id * 23 + i);
      const k = Math.max(1, Math.round((s1 - s0) / 70));
      for (let i = 0; i <= k; i++) for (const side of [1, -1]) lay(s0 + 1.5 + ((s1 - s0 - 3) * i) / k, side * (r.w / 2 - 0.36), true, r.id * 31 + i * 2 + side);
    }
  }

  // ---------------------------------------------------------------------------------------------------------- each frame

  update(camera: THREE.PerspectiveCamera, time: number, height: number): void {
    const g = this.glow, tan = Math.tan((camera.fov * Math.PI) / 360);
    g.screen.value = 1 / this.sky.exposure;
    g.pixel.value = (2 * tan) / height;
    lampPower(this.sky);
    if (this.halo) this.halo.visible = this.sky.darkness.value > 0.01;
    // the lights change
    const px = g.states.image.data as Uint8Array, blink = Math.floor(time * 2) % 2 === 0, us = AMERICA.has(this.cc);
    let changed = false;
    this.clocks.forEach((c, i) => {
      let v: number = c.width ? walkAt(c.g, c.phase, c.width, time) : lampsAt(c.g, c.phase, time);
      if (c.width && v === 2) v = blink ? (us ? 0 : 1) : 3;
      if (px[i * 4] !== v) { px[i * 4] = v; changed = true; }
    });
    if (changed) g.states.needsUpdate = true;

    const e = camera.position, dir = camera.getWorldDirection(new THREE.Vector3());
    if (this.last.distanceTo(e) < 2 && this.lastDir.dot(dir) > 0.9985) return;
    this.last.copy(e);
    this.lastDir.copy(dir);
    const half = Math.atan(tan * Math.hypot(1, camera.aspect)) + 0.2, cosH = Math.cos(Math.min(half, Math.PI)), zoom = Math.min(3, Math.tan((25 * Math.PI) / 180) / tan);
    for (const s of this.stocks.values()) s.fill(e, dir, cosH, zoom);
  }
}
