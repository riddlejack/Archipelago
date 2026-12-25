// What is drawn flat enough and wide enough to stand on, over the ground: decks and terraces whose maker told the list of decks (decks.ts) nothing of
// them. Whoever walks or rides stands on what they see, and not in the street below it.
import type * as THREE from 'three/webgpu';

/** squares the faces are filed under, metres */
const CELL = 4;
/** how far to each side it has to reach, for a foot or a wheel to find it there */
const WIDE = 0.45;
/** half as broad as a walker's shoulders, metres */
const SHOULDER = 0.2;
/** a face lower than this is a moulding or a step, and stops nobody */
const TALL = 0.3;

export class Slabs {
  /** x, y, z of the three corners of each face that looks up */
  private readonly at: Float32Array;
  private readonly cells = new Map<number, number[]>();
  /** The same of each face that stands, as walls, columns and statues have: whoever walks into one is stopped, and an arch between them has none. */
  private readonly upright: Float32Array;
  private readonly walls = new Map<number, number[]>();

  /** where the level bars of railings lie */
  private readonly rails = new Map<number, number[]>();

  private readonly bars: number[];

  constructor(parts: { geometry: THREE.BufferGeometry }[], bars: number[] = []) {
    this.bars = bars;
    for (let k = 0; k < bars.length; k += 6) {
      const [ax, , az, bx, , bz] = bars.slice(k, k + 6);
      for (let i = Math.floor((Math.min(ax, bx) - SHOULDER) / CELL); i <= Math.floor((Math.max(ax, bx) + SHOULDER) / CELL); i++) for (let j = Math.floor((Math.min(az, bz) - SHOULDER) / CELL); j <= Math.floor((Math.max(az, bz) + SHOULDER) / CELL); j++) {
        const l = this.rails.get(i * 65536 + j);
        if (l) l.push(k); else this.rails.set(i * 65536 + j, [k]);
      }
    }
    const out: number[] = [], up: number[] = [];
    for (const { geometry: g } of parts) {
      const p = g.attributes.position.array, f = g.index!.array;
      for (let i = 0; i < f.length; i += 3) {
        const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3;
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const flat = ny >= 0.02 && ny * ny >= 0.85 * (nx * nx + ny * ny + nz * nz); // (small ones are ornament)
        if (!flat && (ny * ny > 0.5 * (nx * nx + ny * ny + nz * nz) || Math.max(p[a + 1], p[b + 1], p[c + 1]) - Math.min(p[a + 1], p[b + 1], p[c + 1]) < TALL)) continue;
        const list = flat ? out : up, cells = flat ? this.cells : this.walls, k = list.length;
        for (const q of [a, b, c]) list.push(p[q], p[q + 1], p[q + 2]);
        const m = flat ? 0 : SHOULDER, x = [list[k], list[k + 3], list[k + 6]], z = [list[k + 2], list[k + 5], list[k + 8]];
        for (let i = Math.floor((Math.min(...x) - m) / CELL); i <= Math.floor((Math.max(...x) + m) / CELL); i++) for (let j = Math.floor((Math.min(...z) - m) / CELL); j <= Math.floor((Math.max(...z) + m) / CELL); j++) {
          const l = cells.get(i * 65536 + j);
          if (l) l.push(k); else cells.set(i * 65536 + j, [k]);
        }
      }
    }
    this.at = Float32Array.from(out);
    this.upright = Float32Array.from(up);
  }

  /** The highest face over this spot between two heights, or null. */
  private face(x: number, z: number, from: number, to: number): number | null {
    const { at } = this;
    let best: number | null = null;
    for (const k of this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) ?? []) {
      const ax = at[k], az = at[k + 2], bx = at[k + 3], bz = at[k + 5], cx = at[k + 6], cz = at[k + 8], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const s = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, t = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (!(s >= -1e-4 && t >= -1e-4 && s + t <= 1.0001)) continue;
      const y = s * at[k + 1] + t * at[k + 4] + (1 - s - t) * at[k + 7];
      if (y >= from && y <= to && (best === null || y > best)) best = y;
    }
    return best;
  }

  /** Whether one would have something of it in one's belly or before one's head, standing here at this height; on `wheels` not even at one's knees, where a boat drawn up on the grass or a bench is. */
  low(x: number, z: number, y: number, wheels = false): boolean { return this.face(x, z, y + (wheels ? 0.25 : 0.5), y + 2.1) !== null || this.wall(x, z, y, wheels ? [0.38, 0.7, 1.3] : [0.7, 1.3]); }

  /** Whether the bar of a railing passes within a shoulder of this spot, as high as one's hips. */
  rail(x: number, z: number, y: number): boolean {
    const b = this.bars;
    for (const k of this.rails.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) ?? []) {
      const dx = b[k + 3] - b[k], dz = b[k + 5] - b[k + 2], t = Math.max(0, Math.min(1, ((x - b[k]) * dx + (z - b[k + 2]) * dz) / (dx * dx + dz * dz))), h = b[k + 1] + (b[k + 4] - b[k + 1]) * t - y;
      if (h > 0.6 && h < 1.4 && Math.hypot(b[k] + dx * t - x, b[k + 2] + dz * t - z) < SHOULDER) return true;
    }
    return false;
  }

  /** Whether a wall passes within a shoulder of this spot, so high over one's feet: at the height of one's hips or one's chest. */
  private wall(x: number, z: number, y: number, at: number[]): boolean {
    const w = this.upright, l = this.walls.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
    if (l) for (const h of at.map((d) => y + d)) for (const k of l) {
      // where the face crosses that height it is a line; how near does that come?
      let n = 0, ax = 0, az = 0, bx = 0, bz = 0;
      for (let e = 0; e < 3 && n < 2; e++) {
        const i = k + e * 3, j = k + ((e + 1) % 3) * 3, p = w[i + 1] - h, q = w[j + 1] - h;
        if (p > 0 === q > 0) continue;
        const t = p / (p - q), u = w[i] + (w[j] - w[i]) * t, v = w[i + 2] + (w[j + 2] - w[i + 2]) * t;
        if (n++) { bx = u; bz = v; } else { ax = u; az = v; }
      }
      if (n < 2) continue;
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < SHOULDER) return true;
    }
    return false;
  }

  /** How high the highest of them lies here between two heights, if it reaches so `wide` about it. */
  top(x: number, z: number, from: number, to: number, wide = WIDE): number | null {
    const y = this.face(x, z, from, to);
    if (y === null) return null;
    // (on its edge one side may be missing; along a rail there are two; on a stair the next step up and the next step down count, for no tread is as deep as that)
    const slack = Math.max(0.36, 0.12 + wide * 0.12);
    return [[wide, 0], [-wide, 0], [0, wide], [0, -wide]].filter(([i, j]) => this.face(x + i, z + j, y - slack, y + slack) !== null).length > 2 ? y : null;
  }
}
