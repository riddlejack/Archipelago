// How far off the houses stand to either side of a car and how high, for what its paint mirrors.
import type { Buildings } from './facade';
import type { Plan } from './buildings-plan';
import type { Ring } from './load';
import { wall } from './cars-material';

const CELL = 3, FAR = 34, WAYS = 24;

export function wallsOf(ring: Ring, plan: Plan, buildings: Buildings | null, height: (x: number, z: number) => number): (x: number, z: number, yaw: number) => [number, number] {
  const n = Math.ceil((ring.half * 2) / CELL), x0 = ring.cx - ring.half, z0 = ring.cz - ring.half, top = new Float32Array(n * n).fill(-1e9), seen = new Map<number, Uint16Array>();
  for (const c of buildings?.group.children ?? []) {
    const P = (c as unknown as { geometry?: { attributes: { position?: { array: Float32Array } } } }).geometry?.attributes.position?.array;
    if (P) for (let i = 0; i < P.length; i += 3) {
      const u = Math.floor((P[i] - x0) / CELL), v = Math.floor((P[i + 2] - z0) / CELL);
      if (u >= 0 && v >= 0 && u < n && v < n && P[i + 1] > top[v * n + u]) top[v * n + u] = P[i + 1];
    }
  }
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
        for (let e = 0; e < 7; e += 2) { const u = Math.floor((x + s * (d + e) - x0) / CELL), v = Math.floor((z + c * (d + e) - z0) / CELL); if (u >= 0 && v >= 0 && u < n && v < n) high = Math.max(high, top[v * n + u] - g); }
        break;
      }
      a[w] = wall(d < FAR ? d : 60, Math.max(3, high));
    }
    seen.set(key, a);
    return a;
  };
  return (x, z, yaw) => {
    const a = round(x, z), at = (t: number): number => {
      // the nearest of three looks out to that side: a gap between two houses is not the whole side
      let best = 9999;
      for (const o of [-1, 0, 1]) { const v = a[((Math.round((t / (Math.PI * 2)) * WAYS) + o) % WAYS + WAYS) % WAYS]; if (v % 100 < best % 100) best = v; }
      return best;
    };
    return [at(yaw + Math.PI / 2), at(yaw - Math.PI / 2)];
  };
}
