// The light a sunlit wall throws on the wall across the street. In a street of tall houses half of what a shaded front sees is
// not sky but the fronts opposite, and where the sun is on them they light it more warmly than the sky does.
//
// Worked out on a plan of the near ring, for one place of the sun at a time. Every stretch of wall with sun on it, from the line
// of shade up to its top, is written into the cells before it: which way it lies and how wide it stands there, between which
// heights it is lit, how far off it is and what colour. A shader then needs two looks at the plan and the height it is at.
// Pavement in the sun does the same for the shaded fronts along it, from below: a third look tells how much of it lies before them.
import { TOWN, TOWN_HIGH, TOWN_SIDE, floorKey, hollowed, openMap, thrownKey, thrownMap, townMap } from './lamplight';
import type { Buildings } from './facade';
import type { Ring } from './load';
import type { Sky } from './sky';
import { aside } from './aside';
import { PLAN, thrownCast, thrownOpen, townPlan } from './thrown-sums';

const EACH = 16, STRETCH = 6;
/** how much light a street's floor sends back: stone, worn asphalt and dust, one with another */
const PAVED = 0.28;

export class Thrown {
  private readonly cell: number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly tops = new Float32Array(PLAN * PLAN).fill(-1e6);
  private readonly feet = new Float32Array(PLAN * PLAN);
  /** middle, normal, length, foot, top, colour */
  private readonly W: Float64Array;
  private readonly at = [0, 0, 0];
  /** a sum is under way; which one it is */
  private busy = false;
  private turn = 0;
  private laid = false;
  private seen: '' | 'asked' | 'done' = '';
  /** every wall as far as the glass of towers looks (across-town.ts), until the plan of them is laid out */
  private town: Float32Array | null = null;

  constructor(private readonly ring: Ring, b: Buildings, count: number, private readonly sky: Sky) {
    const cell = (this.cell = (ring.half * 2) / PLAN), x0 = (this.x0 = ring.cx - ring.half), z0 = (this.z0 = ring.cz - ring.half), R = b.rows, F = b.facts, walls: number[] = [];
    for (let r = 0; r < count; r++) {
      const o = r * EACH, f = R[o] * b.stride, L = R[o + 1], dx = R[o + 14], dz = R[o + 15], x = R[o + 12], z = R[o + 13], foot = R[o + 2], top = R[o + 3] + R[o + 4] * R[o + 5];
      if (!(L > 0.8) || !(top > foot + 2) || Math.abs(x - ring.cx) > ring.half || Math.abs(z - ring.cz) > ring.half) continue;
      for (let s = 0.5; s < L; s += cell * 0.5) for (const d of [0.6, 0.6 + cell]) {
        const i = Math.floor((x + dx * s + dz * d - x0) / cell), j = Math.floor((z + dz * s - dx * d - z0) / cell);
        if (i >= 0 && j >= 0 && i < PLAN && j < PLAN) { this.tops[j * PLAN + i] = Math.max(this.tops[j * PLAN + i], top); this.feet[j * PLAN + i] = foot; }
      }
      // a fifth of a front is dark glass
      const n = Math.max(1, Math.round(L / STRETCH)), glass = R[o + 6] > 0.5 ? 0.8 : 1;
      for (let k = 0; k < n; k++) { const s = ((k + 0.5) * L) / n; walls.push(x + dx * s, z + dz * s, -dz, dx, L / n, foot, top, F[f] * glass, F[f + 1] * glass, F[f + 2] * glass); }
    }
    this.W = Float64Array.from(walls);
    const far: number[] = [], reach = TOWN / 2;
    let tall = false;
    for (let r = 0; r < count; r++) {
      const o = r * EACH, f = R[o] * b.stride, x = R[o + 12], z = R[o + 13], top = R[o + 3] + R[o + 4] * R[o + 5];
      if (!(R[o + 1] > 0.8) || !(top > R[o + 2] + 2) || Math.abs(x - ring.cx) > reach || Math.abs(z - ring.cz) > reach) continue;
      if (top - R[o + 2] > 30 && Math.abs(x - ring.cx) < ring.half && Math.abs(z - ring.cz) < ring.half) tall = true;
      far.push(x, z, R[o + 14], R[o + 15], R[o + 1], R[o + 2], top, F[f], F[f + 1], F[f + 2]);
    }
    if (tall) this.town = Float32Array.from(far); // (a village has no such glass)
  }

  /** `now`: all at once and here, for a picture; otherwise in a worker, begun again when the sun has moved. */
  update(now = false): void {
    hollowed.value = this.sky.hollowed;
    if (!this.W.length) return;
    const d = this.sky.sunDir.value, moved = Math.acos(Math.min(1, d.x * this.at[0] + d.y * this.at[1] + d.z * this.at[2])), { tops, feet, cell, x0, z0, ring, W } = this;
    if (this.seen !== 'done' && (now || !this.seen)) {
      const ask = { tops, feet, cell }, take = (m: ReturnType<typeof thrownOpen>): void => { if (this.seen !== 'done') openMap(m.high, m.far, ring); this.seen = 'done'; };
      this.seen = 'asked';
      if (now) take(thrownOpen(ask)); else void aside('thrownOpen', ask).then(take, (e: unknown) => console.warn('light between houses:', e));
    }
    if (this.town) {
      const ask = { walls: this.town, x: ring.cx, z: ring.cz, wide: TOWN, side: TOWN_SIDE, full: TOWN_HIGH }, take = (m: ReturnType<typeof townPlan>): void => townMap(m, ring.cx, ring.cz, ring);
      this.town = null;
      if (now) take(townPlan(ask)); else void aside('townPlan', ask).then(take, (e: unknown) => console.warn('glass over the roofs:', e));
    }
    if (moved > 0.025 && !this.busy || now && this.busy) {
      this.at[0] = d.x; this.at[1] = d.y; this.at[2] = d.z;
      const ask = { W, tops, feet, cell, x0, z0, sun: [d.x, d.y, d.z] as [number, number, number] }, turn = ++this.turn;
      const take = (m: ReturnType<typeof thrownCast>): void => { if (turn !== this.turn) return; thrownMap(m.a, m.b, m.floor, ring); this.laid = true; this.busy = false; };
      this.busy = true;
      if (now) take(thrownCast(ask)); else void aside('thrownCast', ask).then(take, (e: unknown) => { this.busy = false; console.warn('light between houses:', e); });
    }
    if (this.laid) { thrownKey.value.copy(this.sky.key.value); floorKey.value.copy(this.sky.key.value).multiplyScalar(PAVED * Math.max(0, d.y)); } // nothing is thrown before there is a plan of it
  }
}
