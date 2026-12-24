// The map of what street lamps, shop windows and lit boards throw on the ground, worked out aside (lamplight.ts lays it out).
import { spilt, type Pane } from './spill';

interface Lamp { x: number; y: number; z: number; ground: number; lumen: number; tone: [number, number, number] }
export interface LampsAsk {
  /** points along a side, the map's first corner, and metres to a point */
  size: number; x0: number; z0: number; cell: number;
  lights: Lamp[];
  /** what the panes throw, if that is known; else the panes */
  spill: Float32Array | null; panes: Pane[];
}

/** What the panes throw before them, once and for all. */
function castPanes({ size, x0, z0, cell, panes }: LampsAsk): Float32Array {
  const sum = new Float32Array(size * size * 3);
  for (const p of panes) {
    // as far as a fiftieth of its light still falls
    const tall = p.high - p.low, R = Math.min(60, 3 + 2.2 * Math.sqrt(tall * p.wide)), nx = -p.dz, nz = p.dx, W = p.wide / 2 + R, at = [x0, z0];
    const a = [p.x, p.z].map((v, k) => { const n = k ? nz : nx, t = k ? p.dz : p.dx, to = [v + Math.min(0, n * R) - Math.abs(t) * W, v + Math.max(0, n * R) + Math.abs(t) * W]; return [Math.max(0, Math.floor((to[0] - at[k]) / cell)), Math.min(size - 1, Math.ceil((to[1] - at[k]) / cell))]; });
    for (let j = a[1][0]; j <= a[1][1]; j++) for (let i = a[0][0]; i <= a[0][1]; i++) {
      const ax = x0 + (i + 0.5) * cell - p.x, az = z0 + (j + 0.5) * cell - p.z, d = ax * nx + az * nz;
      if (d <= 0 || d >= R) continue;
      // (power and the sheet's own scale taken off again: what falls on white is as light as the share says)
      const e = spilt(p, Math.max(d, 0.4), ax * p.dx + az * p.dz) * (1 - (d / R) ** 2) * (2 / 15), k = (j * size + i) * 3;
      for (let c = 0; c < 3; c++) sum[k + c] += e * p.tone[c];
    }
  }
  return sum;
}

export function lampsCast(ask: LampsAsk): { lamps: Uint8Array; spill: Float32Array } {
  const { size, x0, z0, cell, lights } = ask, spill = ask.spill ?? castPanes(ask), sum = spill.slice(), head = new Uint8Array(size * size), wide = Math.max(0.9, cell * 1.8);
  for (const l of lights) {
    const h = Math.max(2.5, l.y - l.ground), R = Math.min(26, h * 3.4), i0 = Math.max(0, Math.floor((l.x - R - x0) / cell)), i1 = Math.min(size - 1, Math.ceil((l.x + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((l.z - R - z0) / cell)), j1 = Math.min(size - 1, Math.ceil((l.z + R - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = (x0 + (i + 0.5) * cell - l.x) ** 2 + (z0 + (j + 0.5) * cell - l.z) ** 2, edge = 1 - d2 / (R * R);
      if (edge <= 0) continue;
      head[j * size + i] = Math.max(head[j * size + i], 255 * (1 - Math.sqrt(d2) / wide));
      // a lamp straight above, so that its light lies in a pool, faded to nothing at the edge
      const e = ((l.lumen * 81 * h) / (h * h + d2) ** 1.5 / 9) * edge, k = (j * size + i) * 3;
      for (let c = 0; c < 3; c++) sum[k + c] += e * l.tone[c];
    }
  }
  const lamps = new Uint8Array(size * size * 4);
  for (let k = 0; k < size * size; k++) {
    for (let c = 0; c < 3; c++) lamps[k * 4 + c] = Math.min(255, Math.sqrt(sum[k * 3 + c] / 2) * 255);
    lamps[k * 4 + 3] = head[k];
  }
  return { lamps, spill };
}
