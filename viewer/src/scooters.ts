// Motor scooters and motorcycles, parked: what they look like, how many a country has, and where they are left.
import { ASPHALT, along, hash, type At, type Built, type Ground, type Road, type Roads, type Slot } from './roads';
import { GLOW, both, type Prop } from './props';

/** How much of what stands at a kerb goes on two wheels, and how much of that is a motorcycle and no scooter. */
const SHARE: [string, number, number][] = [
  ['VN', 0.9, 0.12], ['TW', 0.7, 0.08], ['ID MV KH LA MM', 0.72, 0.2], ['TH PH LK MY', 0.5, 0.25], ['IN NP BD PK', 0.55, 0.6], ['BJ TG BF UG RW TZ KE NG CM ML', 0.45, 0.85], ['DO CO PY BO PE HT', 0.35, 0.8],
  ['GR IT MT', 0.26, 0.2], ['ES PT HR ME AL MC SM VA CY', 0.17, 0.22], ['FR CN MA TN DZ BR AR EG TR HK SG', 0.12, 0.4], ['JP KR', 0.1, 0.25], ['GB IE NL BE CH AT DE LU', 0.05, 0.6],
];
export const twoWheeled = (cc: string): [share: number, motorcycles: number] => { const r = SHARE.find(([c]) => c.split(' ').includes(cc.toUpperCase())); return r ? [r[1], r[2]] : [0.02, 0.7]; };
const TINTS = [0xd9d9d5, 0x1b1c1e, 0x7d1c1a, 0x22365c, 0x83888c, 0xd9d9d5, 0x3a3f45, 0xa9b3b5, 0x1b1c1e, 0x1b1c1e, 0x54585c, 0x3f5650, 0x4d1a22, 0x25272a];

/** A step-through scooter on its stand, nose toward +z. Its panels take the instance's colour. */
export const scooter = (): Prop => both((k, near) => {
  const n = near ? 20 : 8, s = near ? 12 : 6;
  k.paint(0x121314, 0.85);
  for (const z of [-0.62, 0.64]) k.ring(0.19, 0.05, 0, 0.245, z, n, Math.PI * 2, Math.PI / 2, near ? 8 : 4);
  k.paint(0xa4a8aa, 0.35, 0.8);
  for (const z of [-0.62, 0.64]) k.loft([[0.245, z - 0.001, 0.045, 0.14], [0.245, z, 0.045, 0.14]], s, 2).ring(0.13, 0.02, 0, 0.245, z, n, Math.PI * 2, Math.PI / 2, 4);
  k.paint(0x26282a, 0.6, 0.3).loft([[0.29, -0.16, 0.07, 0.07], [0.27, -0.35, 0.1, 0.09], [0.25, -0.62, 0.085, 0.06]], s); // engine and swing arm
  if (near) k.paint(0x8a8d8f, 0.3, 0.9).loft([[0.27, -0.42, 0.03, 0.03], [0.29, -0.6, 0.055, 0.055], [0.33, -0.95, 0.05, 0.05]], 8).paint(0x55585a, 0.4, 0.8).bar([[0.1, 0.02, -0.28], [0.1, 0.24, -0.22]], 0.012, 0.012, 5).bar([[-0.1, 0.02, -0.28], [-0.1, 0.24, -0.22]], 0.012, 0.012, 5);
  k.paint(0xffffff, 0.22, 0.05, GLOW.tint);
  k.loft([[0.44, 0.0, 0.1, 0.13], [0.5, -0.12, 0.15, 0.18], [0.56, -0.36, 0.185, 0.18], [0.61, -0.62, 0.17, 0.14], [0.67, -0.84, 0.11, 0.08], [0.7, -0.93, 0.05, 0.035]], near ? 16 : 6); // tail
  k.paint(0x1c1d1f, 0.7).loft([[0.36, 0.02, 0.11, 0.07], [0.41, -0.15, 0.155, 0.1], [0.46, -0.4, 0.175, 0.1], [0.54, -0.66, 0.15, 0.09]], near ? 14 : 6).box(0.05, 0.3, 0.02, 0, 0.68, 0.468, -0.02).paint(0xffffff, 0.22, 0.05, GLOW.tint);
  k.loft([[0.3, 0.33, 0.13, 0.03], [0.4, 0.4, 0.2, 0.035], [0.62, 0.43, 0.215, 0.045], [0.84, 0.4, 0.17, 0.06], [0.95, 0.36, 0.1, 0.05]], near ? 16 : 6); // leg shield
  k.loft([[0.4, 0.42, 0.055, 0.03], [0.47, 0.52, 0.075, 0.03], [0.5, 0.64, 0.08, 0.03], [0.46, 0.8, 0.07, 0.025], [0.38, 0.89, 0.05, 0.02]], near ? 12 : 5); // mudguard
  k.loft([[0.97, 0.26, 0.09, 0.045], [1.0, 0.34, 0.14, 0.065], [0.98, 0.43, 0.12, 0.06], [0.96, 0.47, 0.07, 0.04]], near ? 14 : 6); // headset
  k.paint(0x2a2c2e, 0.45, 0.5).bar([[0.05, 0.245, 0.64], [0.055, 0.44, 0.52], [0, 0.62, 0.44]], 0.022, 0.026, near ? 7 : 3).bar([[-0.05, 0.245, 0.64], [-0.055, 0.44, 0.52], [0, 0.62, 0.44]], 0.022, 0.026, near ? 7 : 3);
  k.paint(0x303234, 0.75).loft([[0.3, 0.34, 0.14, 0.03], [0.29, 0.18, 0.16, 0.035], [0.31, 0.0, 0.15, 0.04]], s).paint(0x17181a, 0.55).loft([[0.73, 0.0, 0.08, 0.03], [0.775, -0.1, 0.13, 0.045], [0.775, -0.34, 0.145, 0.05], [0.81, -0.46, 0.15, 0.05], [0.81, -0.7, 0.12, 0.045], [0.78, -0.82, 0.06, 0.03]], near ? 14 : 6);
  k.paint(0x141516, 0.7).bar([[-0.34, 1.0, 0.2], [-0.2, 1.01, 0.32], [0.2, 1.01, 0.32], [0.34, 1.0, 0.2]], 0.016, 0.016, near ? 7 : 3);
  if (!near) return;
  for (const x of [-1, 1]) k.bar([[x * 0.22, 1.02, 0.31], [x * 0.27, 1.13, 0.27]], 0.005, 0.005, 4).ball(0.05, 0.034, 0.012, x * 0.28, 1.155, 0.265, 10);
  k.paint(0xdfe5e6, 0.08, 0.2).ball(0.062, 0.045, 0.03, 0, 0.97, 0.485, 12).paint(0x9c1712, 0.2).ball(0.07, 0.03, 0.02, 0, 0.68, -0.935, 10).paint(0xeceeec, 0.5).box(0.18, 0.12, 0.006, 0, 0.5, -0.93, 0.25).paint(0x1a1b1c, 0.7).box(0.1, 0.16, 0.01, 0, 0.55, -0.91, 0.25);
}, 45, 150, 0.6, 1.1);

/** A small motorcycle leaning on its stand. */
export const motorcycle = (parked = true): Prop => both((k, near) => {
  const n = near ? 24 : 9, s = near ? 12 : 6;
  k.paint(0x121314, 0.85);
  for (const z of [-0.64, 0.66]) k.ring(0.255, 0.04, 0, 0.3, z, n, Math.PI * 2, Math.PI / 2, near ? 8 : 4);
  k.paint(0x8f9395, 0.35, 0.8);
  for (const z of [-0.64, 0.66]) {
    k.ring(0.205, 0.012, 0, 0.3, z, n, Math.PI * 2, Math.PI / 2, 4).loft([[0.3, z - 0.001, 0.06, 0.05], [0.3, z, 0.06, 0.05]], 8, 2);
    if (near) for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI; k.box(0.005, 0.4, 0.006, 0, 0.3, z, a, 0, 0); }
  }
  k.paint(0x303335, 0.45, 0.6).loft([[0.36, 0.2, 0.09, 0.1], [0.36, 0.02, 0.13, 0.14], [0.37, -0.2, 0.11, 0.12]], s).paint(0x8c9092, 0.4, 0.7).loft([[0.44, 0.12, 0.08, 0.07], [0.62, 0.2, 0.085, 0.075]], s); // crankcase, cylinder
  if (near) for (let i = 0; i < 5; i++) k.box(0.2, 0.008, 0.17, 0, 0.47 + i * 0.03, 0.14 + i * 0.012, 0.4);
  k.paint(0x1b1c1e, 0.5, 0.4);
  for (const x of [-0.085, 0.085]) k.bar([[x, 0.3, 0.66], [x, 0.86, 0.4]], 0.02, 0.022, near ? 7 : 3).bar([[x, 0.3, -0.64], [x * 0.9, 0.36, -0.2]], 0.016, 0.016, 4).bar([[x * 1.3, 0.34, -0.6], [x * 1.2, 0.7, -0.44]], 0.022, 0.016, near ? 7 : 3);
  k.bar([[0, 0.84, 0.4], [0, 0.42, 0.24]], 0.024, 0.024, 5).bar([[0, 0.8, 0.36], [0, 0.72, -0.5]], 0.022, 0.022, 5);
  k.paint(0x9b9ea0, 0.22, 0.95).bar([[0.09, 0.52, 0.24], [0.11, 0.24, 0.26], [0.13, 0.2, 0.0], [0.14, 0.26, -0.3]], 0.018, 0.02, near ? 7 : 3).loft([[0.26, -0.28, 0.03, 0.03], [0.29, -0.4, 0.045, 0.045], [0.33, -0.86, 0.04, 0.04]], 8);
  k.paint(0xffffff, 0.18, 0.1, GLOW.tint).loft([[0.8, 0.4, 0.05, 0.05], [0.83, 0.32, 0.12, 0.11], [0.84, 0.12, 0.14, 0.12], [0.78, -0.06, 0.08, 0.07]], near ? 16 : 6).loft([[0.52, 0.42, 0.05, 0.015], [0.63, 0.54, 0.06, 0.015], [0.66, 0.68, 0.06, 0.015], [0.6, 0.84, 0.05, 0.015]], near ? 10 : 4)
    .loft([[0.62, -0.3, 0.09, 0.09], [0.66, -0.52, 0.09, 0.08], [0.71, -0.78, 0.06, 0.05], [0.72, -0.92, 0.04, 0.02]], near ? 12 : 5);
  k.paint(0x151617, 0.6).loft([[0.79, -0.02, 0.08, 0.03], [0.79, -0.2, 0.13, 0.045], [0.81, -0.5, 0.125, 0.045], [0.83, -0.76, 0.07, 0.03]], near ? 14 : 6).bar([[-0.36, 0.98, 0.16], [-0.24, 1.02, 0.32], [0.24, 1.02, 0.32], [0.36, 0.98, 0.16]], 0.014, 0.014, near ? 7 : 3);
  k.ball(0.09, 0.09, 0.08, 0, 0.89, 0.5, near ? 14 : 6);
  if (near) {
    for (const x of [-1, 1]) k.bar([[x * 0.24, 1.02, 0.3], [x * 0.29, 1.13, 0.27]], 0.005, 0.005, 4).ball(0.048, 0.034, 0.012, x * 0.3, 1.155, 0.265, 10).ball(0.02, 0.02, 0.03, x * 0.15, 0.86, 0.44, 6);
    k.paint(0xdfe5e6, 0.08, 0.2).plate(0.078, 16, 0.02, 0, 0.89, 0.575).paint(0x9c1712, 0.2).ball(0.05, 0.035, 0.02, 0, 0.72, -0.93, 8).paint(0xeceeec, 0.5).box(0.18, 0.13, 0.006, 0, 0.55, -0.93, 0.2);
  }
  if (parked) k.lean(-0.15);
}, 45, 150, 0.6, 1.1);

/** A town bicycle, upright, nose toward +z; its frame takes the instance's colour. */
export const bicycle = (parked = true): Prop => both((k, near) => {
  const n = near ? 28 : 10, t = near ? 7 : 3;
  k.paint(0x121314, 0.85);
  for (const z of [-0.51, 0.55]) k.ring(0.33, 0.017, 0, 0.347, z, n, Math.PI * 2, Math.PI / 2, near ? 6 : 3);
  k.paint(0xa4a8aa, 0.3, 0.9);
  for (const z of [-0.51, 0.55]) {
    k.ring(0.311, 0.008, 0, 0.347, z, n, Math.PI * 2, Math.PI / 2, 3).bar([[-0.05, 0.347, z], [0.05, 0.347, z]], 0.022, 0.022, t);
    if (near) for (let i = 0; i < 9; i++) k.box(0.002, 0.62, 0.002, 0, 0.347, z, (i / 9) * Math.PI, 0, 0);
  }
  k.bar([[0, 0.74, -0.24], [0, 0.93, -0.3]], 0.013, 0.013, t).bar([[0, 0.93, 0.37], [0, 1.02, 0.35]], 0.013, 0.013, t).bar([[-0.29, 1.03, 0.14], [-0.24, 1.05, 0.32], [0, 1.02, 0.36], [0.24, 1.05, 0.32], [0.29, 1.03, 0.14]], 0.011, 0.011, t);
  k.paint(0xffffff, 0.25, 0.1, GLOW.tint);
  k.bar([[0, 0.29, -0.07], [0, 0.78, -0.25]], 0.016, 0.016, t).bar([[0, 0.29, -0.07], [0, 0.80, 0.41]], 0.018, 0.018, t).bar([[0, 0.72, -0.23], [0, 0.89, 0.38]], 0.015, 0.015, t).bar([[0, 0.94, 0.37], [0, 0.76, 0.42]], 0.02, 0.02, t);
  for (const x of [-1, 1]) k.bar([[x * 0.05, 0.347, 0.55], [x * 0.045, 0.68, 0.455], [0, 0.77, 0.42]], 0.011, 0.011, t).bar([[x * 0.055, 0.347, -0.51], [x * 0.03, 0.29, -0.07]], 0.009, 0.009, t).bar([[x * 0.055, 0.347, -0.51], [0, 0.74, -0.24]], 0.008, 0.008, t);
  k.paint(0x17181a, 0.6).loft([[0.93, -0.12, 0.022, 0.02], [0.94, -0.24, 0.05, 0.025], [0.945, -0.36, 0.085, 0.03], [0.95, -0.43, 0.05, 0.02]], near ? 12 : 5);
  k.paint(0x3a3c3e, 0.45, 0.7).ring(0.095, 0.006, 0.045, 0.29, -0.07, near ? 20 : 8, Math.PI * 2, Math.PI / 2, 3).bar([[0.06, 0.29, -0.07], [0.075, 0.15, 0.02]], 0.01, 0.01, t).bar([[-0.06, 0.29, -0.07], [-0.075, 0.43, -0.16]], 0.01, 0.01, t).box(0.09, 0.02, 0.06, 0.125, 0.145, 0.02).box(0.09, 0.02, 0.06, -0.125, 0.435, -0.16);
  if (!near) return;
  k.bar([[0.045, 0.385, -0.07], [0.045, 0.385, -0.51]], 0.004, 0.004, 3).bar([[0.045, 0.195, -0.07], [0.045, 0.31, -0.51]], 0.004, 0.004, 3); // chain
  k.paint(0x17181a, 0.7).bar([[-0.29, 1.03, 0.14], [-0.28, 1.035, 0.24]], 0.017, 0.017, 7).bar([[0.29, 1.03, 0.14], [0.28, 1.035, 0.24]], 0.017, 0.017, 7).paint(0x9c1712, 0.2).ball(0.03, 0.03, 0.015, 0, 0.82, -0.31, 8).paint(0xdfe5e6, 0.1, 0.2).ball(0.03, 0.03, 0.02, 0, 0.94, 0.43, 8);
  if (parked) k.lean(-0.12);
}, 45, 150, 0.6, 1.1);

/**
 * Where a rider goes, in the vehicle's own metres: x to its left, y up from the road, z ahead of its middle. `seat` is under the hips, `hand` and
 * `foot` those of the left, the right being the same with x turned round; `lean` how far the back stoops, in radians. The pedals of a
 * bicycle turn: `crank` is their axle and the length of the arm.
 */
export interface Ride { seat: [number, number, number]; pillion?: [number, number, number]; hand: [number, number, number]; foot: [number, number, number]; lean: number; crank?: [y: number, z: number, arm: number] }
export const RIDES: Record<'scooter' | 'motorcycle' | 'bicycle', Ride> = {
  scooter: { seat: [0, 0.82, -0.22], pillion: [0, 0.86, -0.58], hand: [0.32, 1.0, 0.21], foot: [0.13, 0.35, 0.18], lean: 0.05 },
  motorcycle: { seat: [0, 0.83, -0.2], pillion: [0, 0.86, -0.56], hand: [0.34, 0.99, 0.18], foot: [0.2, 0.36, -0.05], lean: 0.2 },
  bicycle: { seat: [0, 0.97, -0.33], hand: [0.285, 1.04, 0.17], foot: [0.125, 0.16, 0.02], lean: 0.22, crank: [0.29, -0.07, 0.17] },
};

export type Put = (kind: 'scooter' | 'motorcycle', x: number, z: number, yaw: number, tint: number) => void;

/** Rows of them: some instead of a parked car, some wherever a street has a strip to spare between its traffic and its walls. */
export class Rows {
  readonly share: number;
  private readonly heavy: number;
  private n = 0;
  constructor(cc: string, private readonly roads: Roads, private readonly ground: Ground, private readonly built: Built) { [this.share, this.heavy] = twoWheeled(cc); }

  /** Which of the places for a car are full of these instead. They keep together, a few places in a row. */
  taken(slots: Slot[]): Set<number> {
    const out = new Set<number>();
    slots.forEach((s, i) => { const run = Math.floor(i / 3), k = Math.max(0.15, Math.min(1, this.built.density(s.x, s.z) / 0.25)); if (hash(run, 401) < this.share * 0.8 * k) out.add(i); });
    return out;
  }

  private one(put: Put, x: number, z: number, yaw: number): void {
    const i = this.n++;
    put(hash(i, 402) < this.heavy ? 'motorcycle' : 'scooter', x, z, yaw + (hash(i, 403) - 0.5) * 0.16, TINTS[Math.floor(hash(i, 404) * TINTS.length)]);
  }

  bays(slots: Slot[], which: Set<number>, put: Put): void {
    for (const i of which) {
      const s = slots[i], fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), across = s.yaw + (s.side ? 1 : -1) * (Math.PI / 2) * (hash(i, 405) < 0.85 ? 1 : -1), full = 0.45 + hash(i, 406) * 0.5;
      for (let j = 0; j < 7; j++) if (hash(i * 9 + j, 407) < full) { const u = (j - 3) * 0.74; this.one(put, s.x + fx * u, s.z + fz * u, across); }
    }
  }

  /** Streets too narrow for a row of cars. `free` says whether a spot is still empty and open. */
  strips(put: Put, free: (x: number, z: number, road: Road, onRoad: boolean) => boolean, span: (r: Road) => [number, number]): void {
    if (this.share < 0.1) return;
    const p: At = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const r of this.roads.roads) {
      if (!['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'service'].includes(r.c) || r.line.len < 14) continue;
      const [s0, s1] = span(r), lane = r.lanes[0].length + r.lanes[1].length;
      for (const side of [0, 1] as const) {
        if (r.bays[side]) continue;
        // what is left beside the traffic, to the kerb; or else the outer edge of a broad pavement
        const strip = r.w / 2 - (lane > 1 ? r.w / 4 : 0) - 1.15, walk = r.walls - r.w / 2, sign = side ? 1 : -1;
        const [way, off, gap, on] = strip > 1.75 ? [Math.PI / 2, r.w / 2 - 1.0, 0.74, true] : strip > 1.2 ? [0.75, r.w / 2 - 0.72, 0.95, true] : strip > 0.62 ? [0.08, r.w / 2 - 0.36, 2.05, true] : walk > 2.4 ? [Math.PI / 2, r.w / 2 + 1.05, 0.76, false] : [0, 0, 0, true];
        if (!gap) continue;
        for (let s = s0 + hash(r.id * 2 + side, 410) * 6, run = 0; s < s1; run++) {
          const id = r.id * 131 + side * 57 + run, many = 2 + Math.floor(hash(id, 411) ** 2 * 14), busy = this.built.density(along(r.line, s, p).x, p.z);
          if (hash(id, 412) < this.share * Math.min(1, busy / 0.22)) for (let j = 0; j < many && s < s1; j++, s += gap) {
            along(r.line, s, p);
            const x = p.x - p.dz * off * sign, z = p.z + p.dx * off * sign, onAsphalt = this.ground.classAt(x, z) === ASPHALT;
            if (this.built.solid(x, z) || onAsphalt !== on && !on || !free(x, z, r, on) || this.roads.crosses.some((c) => c.road === r && Math.abs(c.s - s) < 4)) continue;
            if (hash(id * 17 + j, 413) < 0.12) continue; // somebody has just left
            this.one(put, x, z, Math.atan2(p.dx, p.dz) - sign * way);
          }
          s += 3 + hash(id, 414) * 16;
        }
      }
    }
  }
}
