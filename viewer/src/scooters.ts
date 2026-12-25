// Motor scooters and motorcycles, parked: what they look like, how many a country has, and where they are left.
import { crushAt } from './crush';
import { ASPHALT, along, hash, stony, type At, type Built, type Ground, type Road, type Roads, type Slot } from './roads';
import { GLOW, both, type Kit, type Prop } from './props';

/** How much of what stands at a kerb goes on two wheels, and how much of that is a motorcycle and no scooter. */
const SHARE: [string, number, number][] = [
  ['VN', 0.9, 0.12], ['TW', 0.7, 0.08], ['ID MV KH LA MM', 0.72, 0.2], ['TH PH LK MY', 0.5, 0.25], ['IN NP BD PK', 0.55, 0.6], ['BJ TG BF UG RW TZ KE NG CM ML', 0.45, 0.85], ['DO CO PY HT', 0.35, 0.8], ['PE BO EC', 0.07, 0.8],
  ['GR IT MT', 0.26, 0.2], ['ES PT HR ME AL MC SM VA CY', 0.17, 0.22], ['FR CN MA TN DZ BR AR EG TR HK SG', 0.12, 0.4], ['JP KR', 0.1, 0.25], ['GB IE NL BE CH AT DE LU', 0.05, 0.6],
];
export const twoWheeled = (cc: string): [share: number, motorcycles: number] => { const r = SHARE.find(([c]) => c.split(' ').includes(cc.toUpperCase())); return r ? [r[1], r[2]] : [0.02, 0.7]; };
export const TINTS = [0xd9d9d5, 0x1b1c1e, 0x7d1c1a, 0x22365c, 0x83888c, 0xd9d9d5, 0x3a3f45, 0xa9b3b5, 0x1b1c1e, 0x1b1c1e, 0x54585c, 0x3f5650, 0x4d1a22, 0x25272a];

/** what bicycles are painted: most are black where everybody has one to get about on */
export const FRAMES = [0x17181a, 0x17181a, 0x1c1d1f, 0x2b2d30, 0x7d8386, 0x2b4f86, 0x9b2420, 0xd9d9d4, 0x2f5b4a, 0x5d3a2a, 0xc79a3a, 0x3c4a6a];

/** Draws one with whatever kit it is handed: `tint` is that kit's word for the colour of the one drawn, `lamp` for what is lit after dark. */
export type Draw = (k: Kit, near: boolean, tint?: number, lamp?: number) => void;

/** A step-through scooter, nose toward +z. Its panels take the instance's colour. */
export const scooterOn: Draw = (k, near, tint = GLOW.tint, lamp = 0) => {
  const n = near ? 20 : 8, s = near ? 12 : 6;
  k.paint(0x121314, 0.85);
  for (const z of [-0.62, 0.64]) k.turns(0.245, z, 1 / 0.24).ring(0.19, 0.05, 0, 0.245, z, n, Math.PI * 2, Math.PI / 2, near ? 8 : 4);
  k.paint(0xa4a8aa, 0.35, 0.8);
  for (const z of [-0.62, 0.64]) {
    k.turns(0.245, z, 1 / 0.24).loft([[0.245, z - 0.001, 0.045, 0.14], [0.245, z, 0.045, 0.14]], s, 2).ring(0.13, 0.02, 0, 0.245, z, n, Math.PI * 2, Math.PI / 2, 4);
    if (near) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.bar([[0, 0.245, z], [0, 0.245 + Math.cos(a) * 0.135, z + Math.sin(a) * 0.135]], 0.02, 0.014, 5); }
  }
  k.turns();
  k.paint(0x26282a, 0.6, 0.3).loft([[0.29, -0.16, 0.07, 0.07], [0.27, -0.35, 0.1, 0.09], [0.25, -0.62, 0.085, 0.06]], s); // engine and swing arm
  if (near) k.paint(0x8a8d8f, 0.3, 0.9).loft([[0.27, -0.42, 0.03, 0.03], [0.29, -0.6, 0.055, 0.055], [0.33, -0.95, 0.05, 0.05]], 8).paint(0x55585a, 0.4, 0.8).bar([[0.1, 0.02, -0.28], [0.1, 0.24, -0.22]], 0.012, 0.012, 5).bar([[-0.1, 0.02, -0.28], [-0.1, 0.24, -0.22]], 0.012, 0.012, 5);
  k.paint(0xffffff, 0.22, 0.05, tint);
  k.loft([[0.44, 0.0, 0.1, 0.13], [0.5, -0.12, 0.15, 0.18], [0.56, -0.36, 0.185, 0.18], [0.61, -0.62, 0.17, 0.14], [0.67, -0.84, 0.11, 0.08], [0.7, -0.93, 0.05, 0.035]], near ? 16 : 6); // tail
  k.paint(0x1c1d1f, 0.7).loft([[0.36, 0.02, 0.11, 0.07], [0.41, -0.15, 0.155, 0.1], [0.46, -0.4, 0.175, 0.1], [0.54, -0.66, 0.15, 0.09]], near ? 14 : 6).box(0.05, 0.3, 0.02, 0, 0.68, 0.468, -0.02).paint(0xffffff, 0.22, 0.05, tint);
  k.loft([[0.3, 0.33, 0.13, 0.03], [0.4, 0.4, 0.2, 0.035], [0.62, 0.43, 0.215, 0.045], [0.84, 0.4, 0.17, 0.06], [0.95, 0.36, 0.1, 0.05]], near ? 16 : 6); // leg shield
  k.loft([[0.4, 0.42, 0.055, 0.03], [0.47, 0.52, 0.075, 0.03], [0.5, 0.64, 0.08, 0.03], [0.46, 0.8, 0.07, 0.025], [0.38, 0.89, 0.05, 0.02]], near ? 12 : 5); // mudguard
  k.loft([[0.97, 0.26, 0.09, 0.045], [1.0, 0.34, 0.14, 0.065], [0.98, 0.43, 0.12, 0.06], [0.96, 0.47, 0.07, 0.04]], near ? 14 : 6); // headset
  k.paint(0x2a2c2e, 0.45, 0.5).bar([[0.05, 0.245, 0.64], [0.055, 0.44, 0.52], [0, 0.62, 0.44]], 0.022, 0.026, near ? 7 : 3).bar([[-0.05, 0.245, 0.64], [-0.055, 0.44, 0.52], [0, 0.62, 0.44]], 0.022, 0.026, near ? 7 : 3);
  k.paint(0x303234, 0.75).loft([[0.3, 0.34, 0.14, 0.03], [0.29, 0.18, 0.16, 0.035], [0.31, 0.0, 0.15, 0.04]], s).paint(0x17181a, 0.55).loft([[0.73, 0.0, 0.08, 0.03], [0.775, -0.1, 0.13, 0.045], [0.775, -0.34, 0.145, 0.05], [0.81, -0.46, 0.15, 0.05], [0.81, -0.7, 0.12, 0.045], [0.78, -0.82, 0.06, 0.03]], near ? 14 : 6);
  k.paint(0x141516, 0.7).bar([[-0.34, 1.0, 0.2], [-0.2, 1.01, 0.32], [0.2, 1.01, 0.32], [0.34, 1.0, 0.2]], 0.016, 0.016, near ? 7 : 3);
  if (!near) return;
  for (const x of [-1, 1]) k.bar([[x * 0.22, 1.02, 0.31], [x * 0.27, 1.13, 0.27]], 0.005, 0.005, 4).ball(0.05, 0.034, 0.012, x * 0.28, 1.155, 0.265, 10);
  k.paint(0xdfe5e6, 0.08, 0.2, lamp).ball(0.062, 0.045, 0.03, 0, 0.97, 0.485, 12).paint(0x9c1712, 0.2, 0, lamp).ball(0.07, 0.03, 0.02, 0, 0.68, -0.935, 10).paint(0xeceeec, 0.5).box(0.18, 0.12, 0.006, 0, 0.5, -0.93, 0.25).paint(0x1a1b1c, 0.7).box(0.1, 0.16, 0.01, 0, 0.55, -0.91, 0.25);
};
export const scooter = (): Prop => both((k, near) => scooterOn(k, near), 45, 150, 0.6, 1.1);

/** A small motorcycle, upright. */
export const motorcycleOn: Draw = (k, near, tint = GLOW.tint, lamp = 0) => {
  const n = near ? 24 : 9, s = near ? 12 : 6;
  k.paint(0x121314, 0.85);
  for (const z of [-0.64, 0.66]) k.turns(0.3, z, 1 / 0.295).ring(0.255, 0.04, 0, 0.3, z, n, Math.PI * 2, Math.PI / 2, near ? 8 : 4);
  k.paint(0x8f9395, 0.35, 0.8);
  for (const z of [-0.64, 0.66]) {
    k.turns(0.3, z, 1 / 0.295).ring(0.205, 0.012, 0, 0.3, z, n, Math.PI * 2, Math.PI / 2, 4).loft([[0.3, z - 0.001, 0.06, 0.05], [0.3, z, 0.06, 0.05]], 8, 2);
    if (near) for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI; k.box(0.005, 0.4, 0.006, 0, 0.3, z, a, 0, 0); }
  }
  k.turns().paint(0x303335, 0.45, 0.6).loft([[0.36, 0.2, 0.09, 0.1], [0.36, 0.02, 0.13, 0.14], [0.37, -0.2, 0.11, 0.12]], s).paint(0x8c9092, 0.4, 0.7).loft([[0.44, 0.12, 0.08, 0.07], [0.62, 0.2, 0.085, 0.075]], s); // crankcase, cylinder
  if (near) for (let i = 0; i < 5; i++) k.box(0.2, 0.008, 0.17, 0, 0.47 + i * 0.03, 0.14 + i * 0.012, 0.4);
  k.paint(0x1b1c1e, 0.5, 0.4);
  for (const x of [-0.085, 0.085]) k.bar([[x, 0.3, 0.66], [x, 0.86, 0.4]], 0.02, 0.022, near ? 7 : 3).bar([[x, 0.3, -0.64], [x * 0.9, 0.36, -0.2]], 0.016, 0.016, 4).bar([[x * 1.3, 0.34, -0.6], [x * 1.2, 0.7, -0.44]], 0.022, 0.016, near ? 7 : 3);
  k.bar([[0, 0.84, 0.4], [0, 0.42, 0.24]], 0.024, 0.024, 5).bar([[0, 0.8, 0.36], [0, 0.72, -0.5]], 0.022, 0.022, 5);
  k.paint(0x9b9ea0, 0.22, 0.95).bar([[0.09, 0.52, 0.24], [0.11, 0.24, 0.26], [0.13, 0.2, 0.0], [0.14, 0.26, -0.3]], 0.018, 0.02, near ? 7 : 3).loft([[0.26, -0.28, 0.03, 0.03], [0.29, -0.4, 0.045, 0.045], [0.33, -0.86, 0.04, 0.04]], 8);
  k.paint(0xffffff, 0.18, 0.1, tint).loft([[0.8, 0.4, 0.05, 0.05], [0.83, 0.32, 0.12, 0.11], [0.84, 0.12, 0.14, 0.12], [0.78, -0.06, 0.08, 0.07]], near ? 16 : 6).loft([[0.52, 0.42, 0.05, 0.015], [0.63, 0.54, 0.06, 0.015], [0.66, 0.68, 0.06, 0.015], [0.6, 0.84, 0.05, 0.015]], near ? 10 : 4)
    .loft([[0.62, -0.3, 0.09, 0.09], [0.66, -0.52, 0.09, 0.08], [0.71, -0.78, 0.06, 0.05], [0.72, -0.92, 0.04, 0.02]], near ? 12 : 5);
  k.paint(0x151617, 0.6).loft([[0.79, -0.02, 0.08, 0.03], [0.79, -0.2, 0.13, 0.045], [0.81, -0.5, 0.125, 0.045], [0.83, -0.76, 0.07, 0.03]], near ? 14 : 6).bar([[-0.36, 0.98, 0.16], [-0.24, 1.02, 0.32], [0.24, 1.02, 0.32], [0.36, 0.98, 0.16]], 0.014, 0.014, near ? 7 : 3);
  k.ball(0.09, 0.09, 0.08, 0, 0.89, 0.5, near ? 14 : 6);
  if (near) {
    for (const x of [-1, 1]) k.bar([[x * 0.24, 1.02, 0.3], [x * 0.29, 1.13, 0.27]], 0.005, 0.005, 4).ball(0.048, 0.034, 0.012, x * 0.3, 1.155, 0.265, 10).ball(0.02, 0.02, 0.03, x * 0.15, 0.86, 0.44, 6);
    k.paint(0xdfe5e6, 0.08, 0.2, lamp).plate(0.078, 16, 0.02, 0, 0.89, 0.575).paint(0x9c1712, 0.2, 0, lamp).ball(0.05, 0.035, 0.02, 0, 0.72, -0.93, 8).paint(0xeceeec, 0.5).box(0.18, 0.13, 0.006, 0, 0.55, -0.93, 0.2);
  }
};
/** Leaning on its stand. */
export const motorcycle = (): Prop => both((k, near) => { motorcycleOn(k, near); k.lean(-0.15); }, 45, 150, 0.6, 1.1);

/** How many bicycles stand about in a town, where people get about on them: against walls, along the water, by the kerb. After counts of what share of the
 * ways people go is ridden (ITDP, Eurostat). */
const PEDALS: [string, number][] = [['NL', 1], ['DK', 0.7], ['BE', 0.3], ['DE CH JP', 0.27], ['SE FI', 0.22], ['AT CN', 0.15], ['HU SI IT FR NO', 0.09], ['GB IE PL CZ EE LV LT', 0.05]];
export const pedalled = (cc: string): number => PEDALS.find(([c]) => c.split(' ').includes(cc.toUpperCase()))?.[1] ?? 0;
export type Put = (kind: 'scooter' | 'motorcycle' | 'bicycle', x: number, z: number, yaw: number, tint: number) => void;

/** Rows of them: some instead of a parked car, some wherever a street has a strip to spare between its traffic and its walls. */
export class Rows {
  readonly share: number;
  private readonly heavy: number;
  private n = 0;
  /** where few have one, one or two stand by themselves in a town's streets, and nobody has ever seen a row */
  private readonly few: boolean;
  constructor(cc: string, private readonly roads: Roads, private readonly ground: Ground, private readonly built: Built) {
    [this.share, this.heavy] = twoWheeled(cc);
    this.few = this.share < 0.1;
    this.share *= roads.doc.traffic?.ridden ?? 1;
  }

  /** Which of the places for a car are full of these instead. They keep together, a few places in a row. */
  taken(slots: Slot[]): Set<number> {
    const out = new Set<number>();
    slots.forEach((s, i) => { const run = this.few ? i : Math.floor(i / 3), town = this.built.density(s.x, s.z), k = this.few ? Math.max(0, Math.min(1, (town - 0.12) / 0.15)) : Math.max(0.15, Math.min(1, town / 0.25)); if (hash(run, 401) < this.share * 0.8 * k) out.add(i); });
    // (where half of what is ridden has two wheels no street is seen without a row of them: one stands in the first view)
    const v = this.roads.doc.views?.[0], ahead = (s: Slot): number => { const a = (v!.yaw * Math.PI) / 180, dx = s.x - v!.x, dz = s.z - v!.z, f = dx * Math.sin(a) - dz * Math.cos(a); return f > 11 && f < 42 && Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < 4 + 0.4 * f ? f : 0; };
    if (v && this.share > 0.3 && !slots.some((s, i) => out.has(i) && ahead(s))) {
      let best = 99, at = -1;
      slots.forEach((s, i) => { const f = ahead(s); if (f && Math.abs(f - 18) < best) { best = Math.abs(f - 18); at = i; } });
      if (at >= 0) for (const i of [at, at + 1]) if (i < slots.length && Math.hypot(slots[i].x - slots[at].x, slots[i].z - slots[at].z) < 9) out.add(i);
    }
    return out;
  }

  private one(put: Put, x: number, z: number, yaw: number): void {
    const i = this.n++;
    put(hash(i, 402) < this.heavy ? 'motorcycle' : 'scooter', x, z, yaw + (hash(i, 403) - 0.5) * (this.share > 0.6 ? 0.18 : 0.36) /* (packed in where everybody rides; elsewhere no two stand quite alike) */, TINTS[Math.floor(hash(i, 404) * TINTS.length)]);
  }

  bays(slots: Slot[], which: Set<number>, put: Put): void {
    for (const i of which) {
      const s = slots[i], fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), across = s.yaw + (s.side ? 1 : -1) * (this.few ? 0.85 : 1.2) /* (backed to the kerb and turned to where they will ride off: one that stood square to it looked left across the lane) */ * (hash(i, 405) < 0.85 ? 1 : -1), full = this.few ? 0.1 + hash(i, 406) * 0.3 : 0.45 + hash(i, 406) * 0.5;
      for (let j = 0; j < 7; j++) if (hash(i * 9 + j, 407) < full) { const u = (j - 3) * 0.74; this.one(put, s.x + fx * u, s.z + fz * u, across); }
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

  /** Streets too narrow for a row of cars. `free` says whether a spot is still empty and open. */
  strips(put: Put, free: (x: number, z: number, road: Road, onRoad: boolean) => boolean, span: (r: Road) => [number, number]): void {
    if (this.few || this.share <= 0) return;
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 }, bustle = (this.roads.doc.folk?.crush ?? []).filter((c) => c.bare);
    const elsewhere = (x: number, z: number, r: Road): boolean => { const o = this.roads.beside(x, z, 9); return !!o && o.road !== r && o.d < o.road.w / 2 + 0.5; };
    for (const r of this.roads.roads) {
      if (!['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary', 'service', 'unknown'].includes(r.c) || r.line.len < 14 || r.deck) continue;
      const [s0, s1] = span(r);
      for (const side of [0, 1] as const) {
        // (in Hanoi, Taipei or Denpasar they fill the pavement too, cars at the kerb or not)
        const packed = !!r.bays[side];
        if (packed && this.share < 0.6) continue;
        // what is left beside the outermost cars, to the kerb; or else the outer edge of a broad pavement
        const sign = side ? 1 : -1, lane = Math.max(0, ...r.strips.filter((q) => q[2] === 'cars' || q[2] === 'bus').map((q) => ((q[0] + q[1]) / 2) * sign)), strip = r.w / 2 - lane - 1.15;
        const [way, off, gap, on] = packed ? [0, 0, 0, false] : strip > 1.75 ? [1.2, r.w / 2 - 1.0, 0.78, true] : strip > 1.2 ? [0.75, r.w / 2 - 0.72, 0.95, true] : strip > 0.62 ? [0.08, r.w / 2 - 0.36, 2.05, true] : [0, 0, 0, false];
        for (let s = s0 + hash(r.id * 2 + side, 410) * 6, run = 0; s < s1; run++) {
          const id = r.id * 131 + side * 57 + run, many = this.share < 0.6 ? 2 + Math.floor(hash(id, 411) * (r.known ? 6 : 4)) : (r.known ? 5 : 2) + Math.floor(hash(id, 411) ** 2 * 14), busy = this.built.density(along(r.line, s, p).x, p.z);
          if (hash(id, 412) < this.share * (r.known ? 2 : 1 /* (a main street that is looked at) */) * Math.min(1, busy / 0.22) * (bustle.length && crushAt(bustle, p.x, p.z, 'walk') ? 1.7 : 1)) for (let j = 0; j < many && s < s1; j++, s += gap) {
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
            if (on && elsewhere(x - p.dz * 2.4 * sign, z + p.dx * 2.4 * sign, r)) continue; // (the middle of a divided road is nobody's kerb)
            if (this.built.solid(x, z) || (tar && !on && gap > 0) || !free(x, z, r, on || (tar && !gap && !elsewhere(x, z, r))) || this.roads.crosses.some((c) => c.road === r && Math.abs(c.s - s) < 4)) continue;
            if (hash(id * 17 + j, 413) < 0.12) continue; // somebody has just left
            this.one(put, x, z, Math.atan2(p.dx, p.dz) - sign * turn);
          }
          s += 3 + hash(id, 414) * 16;
        }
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
