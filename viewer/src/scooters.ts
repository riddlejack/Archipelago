// Motor scooters and motorcycles, parked: what they look like, how many a country has, and where they are left.
import { crushAt } from './crush';
import { ASPHALT, along, hash, stony, type At, type Built, type Ground, type Road, type Roads, type Slot } from './roads';
import { GLOW, both, type Prop } from './props';
import { twoWheeler, type Model } from './two-wheels';

/** How much of what stands at a kerb goes on two wheels, and how much of that is a motorcycle and no scooter. */
const SHARE: [string, number, number][] = [
  ['VN', 0.9, 0.12], ['TW', 0.7, 0.08], ['ID MV KH LA MM', 0.72, 0.2], ['TH PH LK MY', 0.5, 0.25], ['IN NP BD PK', 0.55, 0.6], ['BJ TG BF UG RW TZ KE NG CM ML', 0.45, 0.85], ['DO CO PY HT', 0.35, 0.8], ['PE BO EC', 0.07, 0.8],
  ['GR IT MT', 0.26, 0.2], ['ES PT HR ME AL MC SM VA CY', 0.17, 0.22], ['FR CN MA TN DZ BR AR EG TR HK SG', 0.12, 0.4], ['JP KR', 0.1, 0.25], ['GB IE NL BE CH AT DE LU', 0.05, 0.6],
];
export const twoWheeled = (cc: string): [share: number, motorcycles: number] => { const r = SHARE.find(([c]) => c.split(' ').includes(cc.toUpperCase())); return r ? [r[1], r[2]] : [0.02, 0.7]; };
export const TINTS = [0xd9d9d5, 0x1b1c1e, 0x7d1c1a, 0x22365c, 0x83888c, 0xd9d9d5, 0x3a3f45, 0xa9b3b5, 0x1b1c1e, 0x1b1c1e, 0x54585c, 0x3f5650, 0x4d1a22, 0x25272a];

/** what bicycles are painted: most are black where everybody has one to get about on */
export const FRAMES = [0x17181a, 0x17181a, 0x1c1d1f, 0x2b2d30, 0x7d8386, 0x2b4f86, 0x9b2420, 0xd9d9d4, 0x2f5b4a, 0x5d3a2a, 0xc79a3a, 0x3c4a6a];

/** Of a hundred scooters, how many are of the old round kind and how many are the light motorcycle with a low back that most of South East Asia rides. */
const KIND: [string, number, number][] = [
  ['VN', 6, 52], ['TH LA KH MM MY', 5, 70], ['ID PH', 7, 45], ['TW', 5, 4], ['JP', 5, 34], ['IN LK NP BD PK', 14, 3], ['GR CY', 9, 38], ['IT SM VA', 34, 1], ['FR MC ES PT', 14, 3], ['GB IE US CA AU NZ', 34, 5], ['DE AT CH NL BE', 30, 2], ['BJ TG BF UG RW TZ KE NG CM ML', 2, 60],
];
const mix = (cc: string): [number, number] => { const r = KIND.find(([c]) => c.split(' ').includes(cc.toUpperCase())); return r ? [r[1] / 100, r[2] / 100] : [0.12, 0.08]; };
/** Which model one of them is, `r` from 0 to 1. The angular kind came in the nineteen eighties. */
export const modelOf = (cc: string, r: number, year = 2020): Model => { const [old, cub] = mix(cc); if (year < 1985) r *= old + cub; return r < old ? 'classic' : r < old + cub ? 'cub' : 'scooter'; };
/** The models that are worth having ready in a country. */
export const modelsOf = (cc: string, year = 2020): Model[] => { const [old, cub] = mix(cc); return [...(year < 1985 ? [] : ['scooter' as const]), ...(old > 0.04 ? ['classic' as const] : []), ...(cub > 0.04 ? ['cub' as const] : [])]; };

const parked = (model: Model, lean = 0) => (): Prop => both((k, near) => { twoWheeler(k, model, { near, tint: GLOW.tint, lamp: 0, stood: true }); if (lean) k.lean(lean); }, 17, 150, 0.6, 1.1);
export const PARKED: Record<Model, () => Prop> = { scooter: parked('scooter'), classic: parked('classic'), cub: parked('cub', -0.06), motorcycle: parked('motorcycle', -0.1) };

/** How many bicycles stand about in a town, where people get about on them: against walls, along the water, by the kerb. After counts of what share of the
 * ways people go is ridden (ITDP, Eurostat). */
const PEDALS: [string, number][] = [['NL', 1], ['DK', 0.7], ['BE', 0.3], ['DE CH JP', 0.27], ['SE FI', 0.22], ['AT CN', 0.15], ['HU SI IT FR NO', 0.09], ['GB IE PL CZ EE LV LT', 0.05]];
export const pedalled = (cc: string): number => PEDALS.find(([c]) => c.split(' ').includes(cc.toUpperCase()))?.[1] ?? 0;
export type Put = (kind: Model | 'bicycle', x: number, z: number, yaw: number, tint: number, /** on the road, right beside the kerb */ road?: boolean) => boolean | void; // (false where nothing could be left there)

/** Rows of them: some instead of a parked car, some wherever a street has a strip to spare between its traffic and its walls. */
export class Rows {
  readonly share: number;
  private readonly heavy: number;
  private n = 0;
  /** where each stands already, by squares of four metres */
  private readonly stood = new Map<number, [number, number, number][]>();
  /** where few have one, one or two stand by themselves in a town's streets, and nobody has ever seen a row */
  private readonly few: boolean;
  constructor(private readonly cc: string, private readonly roads: Roads, private readonly ground: Ground, private readonly built: Built) {
    [this.share, this.heavy] = twoWheeled(cc);
    this.few = this.share < 0.1;
    this.share *= roads.doc.traffic?.ridden ?? 1;
  }

  /** How far before the first view a spot lies, in the middle of its picture; 0 where one does not see it well. */
  private ahead(x: number, z: number): number {
    const v = this.roads.doc.views?.[0];
    if (!v) return 0;
    const a = (v.yaw * Math.PI) / 180, dx = x - v.x, dz = z - v.z, f = dx * Math.sin(a) - dz * Math.cos(a);
    return f > 11 && f < 42 && Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < 4 + 0.4 * f ? f : 0;
  }

  /** Whether one sees a spot from there, no wall between: near enough to count what stands in it. */
  private plain(x: number, z: number): boolean {
    const v = this.roads.doc.views?.[0], f = this.ahead(x, z);
    if (!v || !f || f > 34) return false;
    for (let k = 2, n = Math.ceil(Math.hypot(x - v.x, z - v.z)); k < n; k++) if (this.built.solid(v.x + ((x - v.x) * k) / n, v.z + ((z - v.z) * k) / n)) return false;
    return true;
  }

  /** Which of the places for a car are full of these instead. They keep together, a few places in a row. */
  taken(slots: Slot[]): Set<number> {
    const out = new Set<number>();
    slots.forEach((s, i) => { const run = this.few ? i : Math.floor(i / 3), town = this.built.density(s.x, s.z), k = this.few ? Math.max(0, Math.min(1, (town - 0.12) / 0.15)) : Math.max(0.15, Math.min(1, town / 0.25)); if (hash(run, 401) < this.share * 0.8 * k) out.add(i); });
    // (where half of what is ridden has two wheels no street is seen without a row of them: one stands in the first view)
    const ahead = (s: Slot): number => this.ahead(s.x, s.z);
    if (this.roads.doc.views?.length && this.share > 0.3 && !slots.some((s, i) => out.has(i) && ahead(s))) {
      let best = 99, at = -1;
      slots.forEach((s, i) => { const f = ahead(s); if (f && Math.abs(f - 18) < best) { best = Math.abs(f - 18); at = i; } });
      if (at >= 0) for (const i of [at, at + 1]) if (i < slots.length && Math.hypot(slots[i].x - slots[at].x, slots[i].z - slots[at].z) < 9) out.add(i);
    }
    return out;
  }

  private one(put: Put, x: number, z: number, yaw: number, road = false): boolean {
    if (this.roads.doc.folk?.clear?.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)) return false;
    const i = this.n++, cx = Math.floor(x / 4), cz = Math.floor(z / 4), at = (a: number, b: number): number => a * 4096 + b;
    // (two streets that meet each have a row of their own: no two stand in the same spot)
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const [X, Z, w] of this.stood.get(at(cx + a, cz + b)) ?? []) { const s = Math.sin(w), c = Math.cos(w); if (Math.abs((x - X) * s + (z - Z) * c) < 1.8 && Math.abs((x - X) * c - (z - Z) * s) < 0.55) return false; }
    const here = this.stood.get(at(cx, cz)) ?? [], set = put(hash(i, 402) < this.heavy ? 'motorcycle' : modelOf(this.cc, hash(i, 404), this.roads.doc.traffic?.year), x, z, yaw + (hash(i, 403) - 0.5) * (this.share > 0.6 ? 0.18 : 0.36) /* (packed in where everybody rides; elsewhere no two stand quite alike) */, TINTS[Math.floor(hash(i, 404) * TINTS.length)], road) !== false;
    if (set) { here.push([x, z, yaw]); this.stood.set(at(cx, cz), here); }
    return set;
  }

  bays(slots: Slot[], which: Set<number>, put: Put): void {
    for (const i of which) {
      const s = slots[i], fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), across = s.yaw + (s.side ? 1 : -1) * (this.few ? 0.85 : 1.2) /* (backed to the kerb and turned to where they will ride off: one that stood square to it looked left across the lane) */ * (hash(i, 405) < 0.85 ? 1 : -1), full = this.few ? 0.1 + hash(i, 406) * 0.3 : 0.45 + hash(i, 406) * 0.5;
      const row = this.few ? 0 : 4 + Math.floor(hash(i, 408) * 4); // (where everybody rides they stand side by side: one alone in a car's place in Savannakhet seemed left in the lane)
      for (let j = 0; j < 7; j++) if (row ? j < row : hash(i * 9 + j, 407) < full) { const u = (j - 3) * 0.74; this.one(put, s.x + fx * u, s.z + fz * u, across, true); }
    }
  }

  /** Bicycles left in a town's streets: one or two or a whole row together, along the walls or with their wheels to the kerb. */
  bicycles(cc: string, put: Put, free: (x: number, z: number, road: Road) => boolean, span: (r: Road) => [number, number]): void {
    const much = pedalled(cc);
    if (!much) return;
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const r of this.roads.roads) {
      if (!['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary', 'pedestrian', 'service'].includes(r.c) || r.line.len < 14 || r.deck) continue;
      const [s0, s1] = span(r);
      for (const side of [0, 1] as const) {
        const walk = r.walls - r.w / 2, sign = side ? 1 : -1;
        if (walk < 1.5) continue;
        for (let s = s0 + hash(r.id * 2 + side, 420) * 7, run = 0; s < s1; run++) {
          const id = r.id * 149 + side * 61 + run, busy = this.built.density(along(r.line, s, p).x, p.z), many = 1 + Math.floor(hash(id, 421) ** 2.2 * 11 * (0.4 + 0.6 * much));
          if (hash(id, 422) < (0.12 + 0.72 * much) * Math.min(1, busy / 0.22)) {
            // a row stands across, a few lean along the wall; and by the kerb where the pavement is broad enough to pass
            const row = many > 3, kerb = walk > 2.9 && hash(id, 423) < 0.6, off = kerb ? r.w / 2 + (row ? 1.15 : 0.55) : r.walls - (row ? 1.05 : 0.4), gap = row ? 0.46 : 1.95;
            for (let j = 0; j < many && s < s1; j++, s += gap) {
              along(r.line, s, p);
              const x = p.x - p.dz * off * sign, z = p.z + p.dx * off * sign, i = this.n++;
              if (hash(i, 424) < 0.15 || this.built.solid(x, z) || this.ground.classAt(x, z) === ASPHALT || !free(x, z, r) || this.roads.crosses.some((c) => c.road === r && Math.abs(c.s - s) < 4)) continue;
              put('bicycle', x, z, Math.atan2(p.dx, p.dz) + (row ? (Math.PI / 2) * (hash(i, 425) < 0.8 ? 1 : -1) : hash(i, 425) < 0.5 ? Math.PI : 0) + (hash(i, 426) - 0.5) * 0.3, FRAMES[Math.floor(hash(i, 427) * FRAMES.length)]);
            }
          }
          s += 2 + hash(id, 428) * (9 + 16 * (1 - much));
        }
      }
    }
  }

  /** On a square they stand in rows a few steps out from the houses, past where cafés have their tables, wheels to the wall; and one row where whoever arrives sees it.
   *  (Delft's market had none, and there are dozens.) */
  squares(cc: string, put: Put, free: (x: number, z: number) => boolean): void {
    const much = pedalled(cc), laid = (x: number, z: number): boolean => stony(this.ground.classAt(x, z)) && !this.built.solid(x, z);
    if (much < 0.2) return;
    const near: [number, number, number, number, number][] = [], CELL = 7, HALF = 245, looks = this.roads.doc.views?.length ? this.roads.doc.views : [{ x: 0, z: 0 }];
    for (let j = -HALF; j < HALF; j += CELL) for (let i = -HALF; i < HALF; i += CELL) {
      const id = i * 7919 + j, x = i + hash(id, 440) * 4, z = j + hash(id, 441) * 4;
      if (!laid(x, z)) continue;
      let wall = 99, to = 0;
      for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8; for (let d = 1; d < Math.min(wall, 11); d++) if (this.built.solid(x + Math.sin(a) * d, z + Math.cos(a) * d)) { wall = d; to = a; break; } }
      if (wall < 6 || wall > 10) continue;
      let open = true;
      for (const t of [-0.6, 0, 0.6]) for (let d = 3; d < 19; d += 4) if (!laid(x - Math.sin(to + t) * d, z - Math.cos(to + t) * d)) open = false; // (no street: a square goes on behind them)
      if (open) near.push([x, z, to, this.ahead(x, z), id]);
    }
    const far = (q: (typeof near)[0]): number => Math.min(...looks.map((o) => Math.hypot(o.x - q[0], o.z - q[1])));
    near.sort((a, b) => far(a) - far(b)); // (there are so many and no more: where somebody looks first)
    const row = ([x, z, to, , id]: (typeof near)[0], least = 0): number => {
      const many = Math.max(least, 3 + Math.floor(hash(id, 442) * 9)), ux = Math.cos(to), uz = -Math.sin(to);
      let n = 0;
      for (let k = 0; k < many; k++) {
        const u = (k - many / 2) * 0.55, i = this.n++, a = x + ux * u, b = z + uz * u;
        if (hash(i, 424) < 0.12 || !laid(a, b) || !free(a, b)) continue;
        if (put('bicycle', a, b, to + (hash(i, 425) < 0.8 ? 0 : Math.PI) + (hash(i, 426) - 0.5) * 0.25, FRAMES[Math.floor(hash(i, 427) * FRAMES.length)]) !== false) n++;
      }
      return n;
    };
    let left = Math.round(90 * much), seen = 0;
    const first = near.filter((q) => q[3] && q[3] < 32 && this.plain(q[0], q[1])).sort((a, b) => Math.abs(a[3] - 20) - Math.abs(b[3] - 20)), done = new Set<number>();
    for (const q of first) if (seen < 5 * much) { const n = row(q, 6); seen += n; left -= n; done.add(q[4]); }
    for (const q of near) if (left > 0 && !done.has(q[4]) && hash(q[4], 443) < 0.3 * much) left -= row(q);
  }

  /** Streets too narrow for a row of cars. `free` says whether a spot is still empty and open. */
  strips(put: Put, free: (x: number, z: number, road: Road, onRoad: boolean) => boolean, span: (r: Road) => [number, number]): void {
    if (this.few || this.share <= 0) return;
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 }, bustle = (this.roads.doc.folk?.crush ?? []).filter((c) => c.bare);
    const elsewhere = (x: number, z: number, r: Road): boolean => { const o = this.roads.beside(x, z, 9); return !!o && o.road !== r && o.d < o.road.w / 2 + 0.5; };
    // (half of what is ridden there has two wheels, and yet the one street a visitor looks along may have drawn no row: it is gone over again then, and six stand side by side on the first pavement that leaves two metres to walk)
    const sees = this.share > 0.3 && !!this.roads.doc.views?.length;
    let before = 0;
    for (const sure of sees ? [false, true] : [false]) for (const r of this.roads.roads) {
      if (!['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary', 'service', 'unknown'].includes(r.c) || r.line.len < 14 || r.deck) continue;
      if (sure && before > 5) return;
      const [s0, s1] = span(r);
      for (const side of [0, 1] as const) {
        // (in Hanoi, Taipei or Denpasar they fill the pavement too, cars at the kerb or not)
        const packed = !!r.bays[side];
        if (packed && this.share < 0.6 && !sure) continue;
        // what is left beside the outermost cars, to the kerb; or else the outer edge of a broad pavement
        const sign = side ? 1 : -1, lane = Math.max(0, ...r.strips.filter((q) => q[2] === 'cars' || q[2] === 'bus').map((q) => ((q[0] + q[1]) / 2) * sign)), strip = r.w / 2 - lane - 1.15;
        const [way, off, gap, on] = sure ? [1.2, r.w / 2 + 1.25, 0.78, false] : packed ? [0, 0, 0, false] : strip > 1.75 ? [1.2, r.w / 2 - 1.0, 0.78, true] : strip > 1.2 ? [0.75, r.w / 2 - 0.72, 0.95, true] : strip > 0.62 ? [0.08, r.w / 2 - 0.5, 2.05, true] : [0, 0, 0, false];
        for (let s = s0 + hash(r.id * 2 + side, 410) * 6, run = 0; s < s1; run++) {
          const id = r.id * 131 + side * 57 + run, busy = this.built.density(along(r.line, s, p).x, p.z), seen = sees && this.ahead(p.x, p.z) > 0 /* (the street a visitor first looks along has a row of them) */, many = sure ? (seen ? 6 - before : 0) : (seen ? 2 : 0) + (this.share < 0.6 ? 2 + Math.floor(hash(id, 411) * (r.known ? 6 : 4)) : (r.known ? 5 : 2) + Math.floor(hash(id, 411) ** 2 * 14));
          if (sure || hash(id, 412) < this.share * (r.known ? 2 : 1 /* (a main street that is looked at) */) * Math.min(1, busy / 0.22) * (bustle.length && crushAt(bustle, p.x, p.z, 'walk') ? 1.7 : 1) * (seen ? 1.8 : 1)) for (let j = 0; j < many && s < s1; j++, s += gap) {
            along(r.line, s, p);
            let out = off, turn = way;
            if (!gap) {
              // a lane with no room beside its traffic: they stand before the houses, a step from the wall and what a shop has set out there, on stones or tar alike
              let wall = r.w / 2 + 0.3;
              while (wall < r.w / 2 + 5 && !this.built.solid(p.x - p.dz * wall * sign, p.z + p.dx * wall * sign)) wall += 0.3;
              const room = wall - r.w / 2, across = room > 3;
              if (room < 1.7 || (room > 4.8 && this.ground.classAt(p.x - p.dz * (r.w / 2 + 1.05) * sign, p.z + p.dx * (r.w / 2 + 1.05) * sign) !== ASPHALT)) { s += 1.5; continue; } // (nor across the only pavement there is, with nobody's door behind it)
              out = room > 4.8 ? r.w / 2 + 1.05 : wall - (across ? 2 : 1.25); turn = across ? Math.PI / 2 : 0.08; s += across ? 0.76 : 2.05;
            }
            const x = p.x - p.dz * out * sign, z = p.z + p.dx * out * sign, tar = this.ground.classAt(x, z) === ASPHALT;
            if (sure && [1.6, 2.6, 3.4].some((o) => this.built.solid(x - p.dz * (o - 1.25) * sign, z + p.dx * (o - 1.25) * sign))) continue;
            if (on && elsewhere(x - p.dz * 2.4 * sign, z + p.dx * 2.4 * sign, r)) continue; // (the middle of a divided road is nobody's kerb)
            if (this.built.solid(x, z) || (tar && !on && gap > 0) || !free(x, z, r, on || (tar && !gap && !elsewhere(x, z, r))) || this.roads.crosses.some((c) => c.road === r && Math.abs(c.s - s) < 4)) continue;
            if (hash(id * 17 + j, 413) < 0.12) continue; // somebody has just left
            if (this.one(put, x, z, Math.atan2(p.dx, p.dz) - sign * turn, on) && sees && gap && gap < 1 && this.plain(x, z)) before++;
          }
          s += sure ? 2 : 3 + hash(id, 414) * 16;
        }
      }
    }
  }

  /** An old town's lanes, where nobody drives and everybody comes home on two wheels all the same: one to three together, along the wall between two doors (Trastevere, the medina of Marrakech). */
  lanes(put: Put, free: (x: number, z: number) => boolean): void {
    if (this.few || this.share <= 0) return;
    for (const [id0, r] of this.roads.doc.streets.entries()) {
      if (r.c !== 'pedestrian' || r.b) continue;
      let next = hash(id0, 440) * 8, gone = 0;
      for (let i = 0; i + 5 < r.p.length; i += 3) {
        const [ax, , az, bx, , bz] = r.p.slice(i, i + 6), long = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / long, dz = (bz - az) / long;
        for (; next < gone + long; ) {
          const id = id0 * 139 + Math.round(next * 4), s = next - gone, x0 = ax + dx * s, z0 = az + dz * s;
          let run = 0;
          for (const sign of [-1, 1]) if (hash(id, sign + 441) < (this.ahead(x0, z0) ? 0.5 + this.share : this.share * 1.2) * Math.min(1, this.built.density(x0, z0) / 0.2)) for (let j = 0, many = 1 + Math.floor(hash(id, sign + 443) * 3); j < many && s + j * 2 < long; j++) {
            const at = (o: number): [number, number] => [x0 + dx * j * 2 - dz * o * sign, z0 + dz * j * 2 + dx * o * sign];
            let wall = 0.6;
            while (wall < 12 && !this.built.solid(...at(wall))) wall += 0.2;
            // (whoever walks by still has two metres)
            const [x, z] = at(wall - 0.62);
            if (wall >= 12 || wall < 1.5 || this.built.solid(x, z) || !stony(this.ground.classAt(x, z)) || !free(x, z) || hash(id * 23 + j, 445) < 0.1) continue;
            this.one(put, x, z, Math.atan2(dx, dz) + (hash(id, 444) < 0.5 ? Math.PI : 0) - sign * 0.06);
            run = Math.max(run, j * 2);
          }
          next += run + 6 + hash(id, 446) * 12;
        }
        gone += long;
      }
    }
  }

  /** Where houses stand well back from a street's kerb, the paving before their shops is where whoever comes on two wheels leaves them: rows of them, a pace or two from the doors, or along the kerb. */
  courts(put: Put, free: (x: number, z: number, road: Road) => boolean, span: (r: Road) => [number, number]): void {
    if (this.share < 0.18) return;
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const r of this.roads.roads) {
      if (!['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary'].includes(r.c) || r.line.len < 14 || r.deck) continue;
      const [s0, s1] = span(r);
      for (const side of [0, 1] as const) {
        const sign = side ? 1 : -1;
        for (let s = s0 + hash(r.id * 2 + side, 430) * 5, run = 0; s < s1; run++) {
          const id = r.id * 137 + side * 59 + run, many = this.share < 0.6 ? 3 + Math.floor(hash(id, 431) * 5) : 4 + Math.floor(hash(id, 431) * 10), busy = this.built.density(along(r.line, s, p).x, p.z);
          if (hash(id, 432) < Math.min(0.8, this.share * 1.7) * Math.min(1, busy / 0.2)) for (let j = 0; j < many && s < s1; j++, s += 0.76) {
            along(r.line, s, p);
            const at = (o: number): [number, number] => [p.x - p.dz * o * sign, p.z + p.dx * o * sign];
            let wall = r.w / 2 + 5;
            if (this.built.solid(...at(wall - 2.5)) || this.built.solid(...at(wall))) { s += 1.5; continue; }
            while (wall < r.w / 2 + 14 && !this.built.solid(...at(wall))) wall += 0.4;
            // (paving broader than that is nobody's forecourt: they stand along its kerb, noses to the street, and so do some where it is half as broad)
            const kerb = wall >= r.w / 2 + 14 || (wall > r.w / 2 + 8 && hash(id, 435) < 0.5);
            const [x, z] = at(kerb ? r.w / 2 + 1.4 : wall - 2.7);
            if (kerb && (!stony(this.ground.classAt(x, z)) || !(stony(this.ground.classAt(...at(r.w / 2 + 6))) || this.ground.classAt(...at(r.w / 2 + 6)) === ASPHALT) || this.built.solid(...at(r.w / 2 + 3)) || this.roads.crosses.some((c) => c.road === r && Math.abs(c.s - s) < 4))) { s += 1.5; continue; }
            if (hash(id * 19 + j, 433) < 0.14 || !free(x, z, r)) continue;
            this.one(put, x, z, Math.atan2(p.dx, p.dz) - (sign * Math.PI) / 2);
          }
          s += 2.5 + hash(id, 434) * 9;
        }
      }
    }
  }
}
