// The map of what street lamps, shop windows and lit boards throw on the ground, worked out aside (lamplight.ts lays it out).
import { spilt, type Pane } from './spill';

interface Lamp { x: number; y: number; z: number; ground: number; lumen: number; tone: [number, number, number] }
/** The most light the sheet has a number for, where 2 is all that a lamp of the street gives right under it: beside a great board it is more. */
export const MOST = 8;
/** and what boards throw on upright things */
const MOST_UPRIGHT = 16;

export interface LampsAsk {
  /** points along a side, the map's first corner, and metres to a point */
  size: number; x0: number; z0: number; cell: number;
  lights: Lamp[];
  /** what the panes throw, if that is known; else the panes */
  spill: Float32Array | null; panes: Pane[];
  /** how much they count beside the lamps at this hour */
  glow?: number;
}

/** What the panes throw before them, once and for all. */
function castPanes({ size, x0, z0, cell, panes }: LampsAsk): Float32Array {
  const sum = new Float32Array(size * size * 3);
  for (const p of panes) {
    // a window's light as far as a fiftieth of it still falls; a board's about twice as far as it is tall: past that it is one of many
    const tall = p.high - p.low, R = Math.min(60, p.board === undefined ? 3 + 2.2 * Math.sqrt(tall * p.wide) : 6 + 2 * tall), nx = -p.dz, nz = p.dx, W = p.wide / 2 + R, at = [x0, z0], gray = p.tone[0] * 0.25 + p.tone[1] * 0.6 + p.tone[2] * 0.15;
    const a = [p.x, p.z].map((v, k) => { const n = k ? nz : nx, t = k ? p.dz : p.dx, to = [v + Math.min(0, n * R) - Math.abs(t) * W, v + Math.max(0, n * R) + Math.abs(t) * W]; return [Math.max(0, Math.floor((to[0] - at[k]) / cell)), Math.min(size - 1, Math.ceil((to[1] - at[k]) / cell))]; });
    for (let j = a[1][0]; j <= a[1][1]; j++) for (let i = a[0][0]; i <= a[0][1]; i++) {
      const ax = x0 + (i + 0.5) * cell - p.x, az = z0 + (j + 0.5) * cell - p.z, d = ax * nx + az * nz;
      if (d <= 0 || d >= R) continue;
      // (power and the sheet's own scale taken off again: what falls on white is as light as the share says)
      const e = spilt(p, Math.max(d, 0.4), ax * p.dx + az * p.dz) * (1 - (d / R) ** 2) * (2 / 15), k = (j * size + i) * 3;
      // the lights of a square run into one another: a board tints the ground at its own foot, and a few steps on there is only light
      const pure = p.board === undefined ? 1 : 0.12 + 0.24 * Math.exp(-((d / 7) ** 2));
      for (let c = 0; c < 3; c++) sum[k + c] += e * (gray + (p.tone[c] - gray) * pure);
    }
  }
  return sum;
}

/** How far a lit board still counts for the walls round about, metres. */
const CARRY = 90;
/**
 * What lit boards throw on whatever stands upright before them: fronts across the street, people, cars. For each spot of a plan it says
 * which way most of it comes from and how strong it is, as one arrow (its length is the root of a sixteenth), and how high the middle of it hangs, in quarter metres.
 */
export function boardsCast({ size, x0, z0, cell, panes }: Pick<LampsAsk, 'size' | 'x0' | 'z0' | 'cell' | 'panes'>, side: number): Uint8Array {
  const out = new Uint8Array(side * side * 3).fill(128), sum = new Float32Array(side * side * 4), step = (size * cell) / side;
  for (const p of panes) {
    if (p.board === undefined) continue;
    const nx = -p.dz, nz = p.dx, mid = (p.low + p.high) / 2, area = p.wide * (p.high - p.low), much = p.tone[0] * 0.25 + p.tone[1] * 0.6 + p.tone[2] * 0.15, R = Math.min(CARRY, 8 * Math.sqrt(area));
    const i0 = Math.max(0, Math.floor((p.x - R - x0) / step)), i1 = Math.min(side - 1, Math.ceil((p.x + R - x0) / step)), j0 = Math.max(0, Math.floor((p.z - R - z0) / step)), j1 = Math.min(side - 1, Math.ceil((p.z + R - z0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ax = x0 + (i + 0.5) * step - p.x, az = z0 + (j + 0.5) * step - p.z, d = ax * nx + az * nz, r2 = ax * ax + az * az;
      if (d <= 0.3 || r2 >= R * R) continue;
      const r = Math.sqrt(r2), e = ((much * area * d) / r / (Math.PI * r2 + area)) * (1 - r2 / (R * R)), k = (j * side + i) * 4;
      sum[k] -= (e * ax) / r; sum[k + 1] -= (e * az) / r; sum[k + 2] += e * mid; sum[k + 3] += e;
    }
  }
  for (let k = 0; k < side * side; k++) {
    const x = sum[k * 4], z = sum[k * 4 + 1], e = Math.hypot(x, z), all = sum[k * 4 + 3];
    if (e < 1e-4) continue;
    const l = Math.min(1, Math.sqrt(e / MOST_UPRIGHT)) / e;
    out[k * 3] = Math.round(128 + 127 * x * l); out[k * 3 + 1] = Math.round(128 + 127 * z * l); out[k * 3 + 2] = Math.min(255, (sum[k * 4 + 2] / all) * 4);
  }
  return out;
}

export function lampsCast(ask: LampsAsk): { lamps: Uint8Array; spill: Float32Array; boards: Uint8Array | null } {
  const { size, x0, z0, cell, lights } = ask, spill = ask.spill ?? castPanes(ask), sum = ask.glow === undefined ? spill.slice() : spill.map((v) => v * ask.glow!), head = new Uint8Array(size * size), wide = Math.max(0.9, cell * 1.8);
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
    for (let c = 0; c < 3; c++) lamps[k * 4 + c] = Math.min(255, Math.sqrt(sum[k * 3 + c] / MOST) * 255);
    lamps[k * 4 + 3] = head[k];
  }
  return { lamps, spill, boards: ask.spill ? null : boardsCast(ask, 512) };
}
