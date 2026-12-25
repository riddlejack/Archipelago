// What is drawn flat enough and wide enough to stand on, over the ground: decks and terraces whose maker told the list of decks (decks.ts) nothing of
// them. Whoever walks or rides stands on what they see, and not in the street below it.
import type * as THREE from 'three/webgpu';

/** squares the faces are filed under, metres */
const CELL = 4;
/** how far to each side it has to reach, for a foot or a wheel to find it there */
const WIDE = 0.45;

export class Slabs {
  /** x, y, z of the three corners of each face that looks up */
  private readonly at: Float32Array;
  private readonly cells = new Map<number, number[]>();

  constructor(parts: { geometry: THREE.BufferGeometry }[]) {
    const out: number[] = [];
    for (const { geometry: g } of parts) {
      const p = g.attributes.position.array, f = g.index!.array;
      for (let i = 0; i < f.length; i += 3) {
        const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3;
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (ny < 0.02 || ny * ny < 0.85 * (nx * nx + ny * ny + nz * nz)) continue; // (small ones are ornament)
        const k = out.length;
        for (const q of [a, b, c]) out.push(p[q], p[q + 1], p[q + 2]);
        const x = [out[k], out[k + 3], out[k + 6]], z = [out[k + 2], out[k + 5], out[k + 8]];
        for (let i = Math.floor(Math.min(...x) / CELL); i <= Math.floor(Math.max(...x) / CELL); i++) for (let j = Math.floor(Math.min(...z) / CELL); j <= Math.floor(Math.max(...z) / CELL); j++) {
          const l = this.cells.get(i * 65536 + j);
          if (l) l.push(k); else this.cells.set(i * 65536 + j, [k]);
        }
      }
    }
    this.at = Float32Array.from(out);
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

  /** Whether one would have something of it in one's belly or before one's head, standing here at this height. */
  low(x: number, z: number, y: number): boolean { return this.face(x, z, y + 0.5, y + 2.1) !== null; }

  /** How high the highest of them lies here between two heights, if it reaches so `wide` about it. */
  top(x: number, z: number, from: number, to: number, wide = WIDE): number | null {
    const y = this.face(x, z, from, to);
    if (y === null) return null;
    // (on its edge one side may be missing; along a rail there are two)
    const slack = 0.12 + wide * 0.12;
    return [[wide, 0], [-wide, 0], [0, wide], [0, -wide]].filter(([i, j]) => this.face(x + i, z + j, y - slack, y + slack) !== null).length > 2 ? y : null;
  }
}
