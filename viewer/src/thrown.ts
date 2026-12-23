// The light a sunlit wall throws on the wall across the street. In a street of tall houses half of what a shaded front sees is
// not sky but the fronts opposite, and where the sun is on them they light it more warmly than the sky does.
//
// Worked out on a plan of the near ring, for one place of the sun at a time. Every stretch of wall with sun on it, from the line
// of shade up to its top, is written into the cells before it: which way it lies and how wide it stands there, between which
// heights it is lit, how far off it is and what colour. A shader then needs two looks at the plan and the height it is at.
import { openMap, thrownKey, thrownMap } from './lamplight';
import type { Buildings } from './facade';
import type { Ring } from './load';
import type { Sky } from './sky';

export const PLAN = 512;
/** How far it reaches, metres; the height and the distance at which a byte is full. */
const REACH = 34, HIGH = 64, DEEP = 40;
const EACH = 16, STRETCH = 6;

export class Thrown {
  private readonly cell: number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly tops = new Float32Array(PLAN * PLAN).fill(-1e6);
  private readonly feet = new Float32Array(PLAN * PLAN);
  /** middle, normal, length, foot, top, colour */
  private readonly walls: number[] = [];
  private readonly sum = new Float32Array(PLAN * PLAN * 9);
  private readonly at = [0, 0, 0];
  private work: Generator<void> | null = null;
  private laid = false;
  private seen = false;

  constructor(private readonly ring: Ring, b: Buildings, count: number, private readonly sky: Sky) {
    const cell = (this.cell = (ring.half * 2) / PLAN), x0 = (this.x0 = ring.cx - ring.half), z0 = (this.z0 = ring.cz - ring.half), R = b.rows, F = b.facts;
    for (let r = 0; r < count; r++) {
      const o = r * EACH, f = R[o] * b.stride, L = R[o + 1], dx = R[o + 14], dz = R[o + 15], x = R[o + 12], z = R[o + 13], foot = R[o + 2], top = R[o + 3] + R[o + 4] * R[o + 5];
      if (!(L > 0.8) || !(top > foot + 2) || Math.abs(x - ring.cx) > ring.half || Math.abs(z - ring.cz) > ring.half) continue;
      for (let s = 0.5; s < L; s += cell * 0.5) for (const d of [0.6, 0.6 + cell]) {
        const i = Math.floor((x + dx * s + dz * d - x0) / cell), j = Math.floor((z + dz * s - dx * d - z0) / cell);
        if (i >= 0 && j >= 0 && i < PLAN && j < PLAN) { this.tops[j * PLAN + i] = Math.max(this.tops[j * PLAN + i], top); this.feet[j * PLAN + i] = foot; }
      }
      // a fifth of a front is dark glass
      const n = Math.max(1, Math.round(L / STRETCH)), glass = R[o + 6] > 0.5 ? 0.8 : 1;
      for (let k = 0; k < n; k++) { const s = ((k + 0.5) * L) / n; this.walls.push(x + dx * s, z + dz * s, -dz, dx, L / n, foot, top, F[f] * glass, F[f + 1] * glass, F[f + 2] * glass); }
    }
  }

  private top(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= PLAN || j >= PLAN ? -1e6 : this.tops[j * PLAN + i];
  }

  /** `now`: all at once, for a picture; otherwise a few milliseconds of it a frame, begun again when the sun has moved. */
  update(now = false): void {
    const d = this.sky.sunDir.value, moved = Math.acos(Math.min(1, d.x * this.at[0] + d.y * this.at[1] + d.z * this.at[2]));
    if (!this.work && !this.seen && this.walls.length) { this.seen = true; this.work = this.look(); }
    if (!this.work && moved > 0.025 && this.walls.length) { this.at[0] = d.x; this.at[1] = d.y; this.at[2] = d.z; this.work = this.cast(d.x, d.y, d.z); }
    const till = performance.now() + (now ? 1e9 : 2.5);
    while (this.work && performance.now() < till) if (this.work.next().done) {
      this.work = null;
      if (this.at[0] || this.at[1] || this.at[2]) this.laid = true;
      else if (now) return this.update(true);
    }
    if (this.laid) thrownKey.value.copy(this.sky.key.value); // nothing is thrown before there is a plan of it
  }

  /** From every place in the streets, to the four quarters: what stands highest against the sky as seen from the pavement. */
  private *look(): Generator<void> {
    const { cell, tops, feet, ring } = this, H = new Float32Array(12), D = new Float32Array(12), high = new Uint8Array(PLAN * PLAN * 4), far = new Uint8Array(PLAN * PLAN * 4).fill(255), F = [], steps = Math.min(48, Math.ceil(DEEP / cell));
    for (let c = 0; c < 4; c++) for (const off of [-0.5, 0, 0.5]) F.push(Math.cos(c * Math.PI / 2 + off), Math.sin(c * Math.PI / 2 + off));
    for (let j = 0; j < PLAN; j++) {
      if (j % 4 === 3) yield;
      for (let i = 0; i < PLAN; i++) {
        const o = j * PLAN + i;
        let foot = 0, first = 1e9; // the ground here is that of the nearest house
        for (let r = 0; r < 12; r++) {
          const fx = F[r * 2], fz = F[r * 2 + 1];
          let steep = -1e9, own = -1e9;
          H[r] = -1e9; D[r] = DEEP;
          for (let s = 1; s <= steps; s++) {
            const x = Math.round(i + fx * s), z = Math.round(j + fz * s);
            if (x < 0 || z < 0 || x >= PLAN || z >= PLAN) break;
            const k = z * PLAN + x, t = tops[k];
            if (t < -1e5) continue;
            if (own < -1e8) { own = feet[k]; if (s < first) { first = s; foot = own; } }
            if ((t - own) / s > steep) { steep = (t - own) / s; H[r] = t; D[r] = s * cell; }
          }
        }
        for (let c = 0; c < 4; c++) {
          let h = 0, d = 0;
          for (let r = c * 3; r < c * 3 + 3; r++) { h += Math.max(0, H[r] - foot); d += D[r]; }
          high[o * 4 + c] = Math.min(255, (h / 3 / HIGH) * 255); far[o * 4 + c] = Math.min(255, (d / 3 / DEEP) * 255);
        }
      }
    }
    openMap(high, far, ring);
  }

  private *cast(sx: number, sy: number, sz: number): Generator<void> {
    const { walls: W, sum, cell, x0, z0 } = this, flat = Math.hypot(sx, sz), reach = Math.ceil(REACH / cell);
    sum.fill(0);
    if (sy > 0.02) for (let w = 0; w < W.length; w += 10) {
      if (w % 640 === 0) yield;
      const x = W[w], z = W[w + 1], nx = W[w + 2], nz = W[w + 3], L = W[w + 4], foot = W[w + 5], top = W[w + 6], lit = sx * nx + sz * nz;
      if (lit < 0.03) continue;
      // up to where it stands in the shade of what is before it
      let shade = foot;
      if (flat > 1e-3) for (let t = cell; t < 90 && shade < top; t += cell * 0.8) shade = Math.max(shade, this.top(x + nx * 0.7 + (sx / flat) * t, z + nz * 0.7 + (sz / flat) * t) - (t * sy) / flat);
      if (shade > top - 0.4) continue;
      const ci = Math.floor((x - x0) / cell), cj = Math.floor((z - z0) / cell);
      for (let j = Math.max(0, cj - reach); j <= Math.min(PLAN - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(PLAN - 1, ci + reach); i++) {
        const ax = x0 + (i + 0.5) * cell - x, az = z0 + (j + 0.5) * cell - z, deep = ax * nx + az * nz, r = Math.hypot(ax, az);
        if (deep < 0.6 || r > REACH) continue;
        if (r > 8 && this.top(x + ax * 0.5 + nx * 0.6, z + az * 0.5 + nz * 0.6) > (shade + top) / 2) continue; // a house stands between
        const wide = Math.min(1.6, (L * deep) / (r * r)) * 0.5 * lit * (1 - (r / REACH) ** 4), k = (j * PLAN + i) * 9;
        sum[k] -= (ax / r) * wide; sum[k + 1] -= (az / r) * wide; sum[k + 2] += wide * (shade - foot); sum[k + 3] += wide * (top - foot);
        sum[k + 4] += wide * W[w + 7]; sum[k + 5] += wide * W[w + 8]; sum[k + 6] += wide * W[w + 9]; sum[k + 7] += wide * deep; sum[k + 8] += wide;
      }
    }
    yield;
    const a = new Uint8Array(PLAN * PLAN * 4), b = new Uint8Array(PLAN * PLAN * 4), byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let i = 0; i < PLAN * PLAN; i++) {
      const s = i * 9, o = i * 4, m = sum[s + 8] || 1;
      a[o] = 128 + Math.round(Math.max(-1, Math.min(1, sum[s])) * 127); a[o + 1] = 128 + Math.round(Math.max(-1, Math.min(1, sum[s + 1])) * 127);
      a[o + 2] = byte(sum[s + 2] / m / HIGH); a[o + 3] = byte(sum[s + 3] / m / HIGH);
      for (let c = 0; c < 3; c++) b[o + c] = byte(Math.sqrt(sum[s + 4 + c] / m));
      b[o + 3] = byte(sum[s + 7] / m / DEEP);
    }
    thrownMap(a, b, this.ring);
  }
}
