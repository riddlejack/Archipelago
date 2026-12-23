// How far off the houses stand to either side of a car and how high, for what its paint mirrors; and which cars they hide.
import type { Buildings } from './facade';
import type { Plan } from './buildings-plan';
import type { Ring } from './load';
import { wall } from './cars-material';

const CELL = 2, FAR = 34, WAYS = 24;
type Spot = { x: number; y: number; z: number };

export interface Walls {
  /** what stands to a car's left and right, as cars-material.ts packs it */
  sides(x: number, z: number, yaw: number): [left: number, right: number];
  /** Is all of a car there out of sight behind houses, from an eye that may since have gone a step to either side? */
  hides(eye: Spot, car: Spot & { kind?: string }): boolean;
}

export function wallsOf(ring: Ring, plan: Plan, buildings: Buildings | null, height: (x: number, z: number) => number): Walls {
  const n = Math.ceil((ring.half * 2) / CELL), x0 = ring.cx - ring.half, z0 = ring.cz - ring.half, top = new Float32Array(n * n).fill(-1e9), seen = new Map<number, Uint16Array>();
  // the roofs, from above
  for (const c of buildings?.group.children ?? []) {
    const g = (c as unknown as { geometry?: { index: { array: Uint32Array } | null; attributes: { position?: { array: Float32Array } } } }).geometry, P = g?.attributes.position?.array, I = g?.index?.array;
    if (P && I) for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3, ax = (P[a] - x0) / CELL, az = (P[a + 2] - z0) / CELL, bx = (P[b] - x0) / CELL, bz = (P[b + 2] - z0) / CELL, cx = (P[d] - x0) / CELL, cz = (P[d + 2] - z0) / CELL;
      const D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (D > -0.02) continue; // upright, or facing down
      for (let v = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5)); v <= Math.min(n - 1, Math.max(az, bz, cz) - 0.5); v++) for (let u = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); u <= Math.min(n - 1, Math.max(ax, bx, cx) - 0.5); u++) {
        const x = u + 0.5 - ax, z = v + 0.5 - az, s = (x * (cz - az) - z * (cx - ax)) / D, t = ((bx - ax) * z - (bz - az) * x) / D;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const y = P[a + 1] + (P[b + 1] - P[a + 1]) * s + (P[d + 1] - P[a + 1]) * t;
        if (y > top[v * n + u]) top[v * n + u] = y;
      }
    }
  }
  const roof = (x: number, z: number): number => { const u = Math.floor((x - x0) / CELL), v = Math.floor((z - z0) / CELL); return u >= 0 && v >= 0 && u < n && v < n ? top[v * n + u] : -1e9; };
  const blocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    for (let s = 2; s < L - 1; s += 1.2) { const k = s / L, x = ax + dx * k, z = az + dz * k; if (roof(x, z) > ay + (by - ay) * k && plan.solid(x, z)) return true; }
    return false;
  };
  /** all round a spot, once for every few metres of street */
  const round = (x: number, z: number): Uint16Array => {
    const key = Math.floor(x / 4) * 65536 + Math.floor(z / 4);
    let a = seen.get(key);
    if (a) return a;
    a = new Uint16Array(WAYS);
    const g = height(x, z);
    for (let w = 0; w < WAYS; w++) {
      const s = Math.sin((w / WAYS) * Math.PI * 2), c = Math.cos((w / WAYS) * Math.PI * 2);
      let d = 2, high = 4; // nothing there: a hedge, trees, the lie of the land
      for (; d < FAR; d += 0.75) if (plan.solid(x + s * d, z + c * d)) {
        for (let e = 0; e < 7; e += 2) high = Math.max(high, roof(x + s * (d + e), z + c * (d + e)) - g);
        break;
      }
      a[w] = wall(d < FAR ? d : 60, Math.max(3, high));
    }
    seen.set(key, a);
    return a;
  };
  const sides = (x: number, z: number, yaw: number): [number, number] => {
    const a = round(x, z), at = (t: number): number => {
      // the nearest of three looks out to that side: a gap between two houses is not the whole side
      let best = 9999;
      for (const o of [-1, 0, 1]) { const v = a[((Math.round((t / (Math.PI * 2)) * WAYS) + o) % WAYS + WAYS) % WAYS]; if (v % 100 < best % 100) best = v; }
      return best;
    };
    return [at(yaw + Math.PI / 2), at(yaw - Math.PI / 2)];
  };
  const hides = (e: Spot, c: Spot & { kind?: string }): boolean => {
    const w = c.kind === 'bus' || c.kind === 'truck' ? 6.5 : 3, dx = c.x - e.x, dz = c.z - e.z, L = Math.hypot(dx, dz);
    if (L < 30) return false; // its shadow may lie in sight
    const sx = -dz / L, sz = dx / L, y = c.y + 2.6, ray = (a: number, b: number): boolean => blocked(e.x + sx * a, e.y, e.z + sz * a, c.x + sx * b, y, c.z + sz * b);
    return ray(0, 0) && ray(1.3, w) && ray(-1.3, -w) && ray(1.3, -w) && ray(-1.3, w);
  };
  return { sides, hides };
}
