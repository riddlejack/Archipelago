// The heightfield the engine draws and reads: the two files pipeline/island_heights.py writes (layout in
// types.ts), any width x height. Heights are kept in world metres (the file's metres less the datum).
import type { HeightsMeta } from './types';

export interface Heightfield {
  /** Samples across (x) and down (z). */
  readonly nx: number;
  readonly nz: number;
  /** The slab in metres: across x and along z. */
  readonly width: number;
  readonly depth: number;
  /** World y of every sample, row-major, row 0 at -z. */
  readonly y: Float32Array;
  readonly minY: number;
  readonly maxY: number;
  /** World y at (x, z), bilinear between samples; outside the slab, the nearest border's. */
  heightAt: (x: number, z: number) => number;
  /** The ground's unit normal at sample (i, j), from central differences, written into `out` at `o`. */
  normalAt: (i: number, j: number, out: Float32Array | number[], o: number) => void;
}

export function makeHeightfield(values: Uint16Array, meta: HeightsMeta, datum: number): Heightfield {
  const nx = meta.width;
  const nz = meta.height;
  if (!(nx >= 2 && nz >= 2) || values.length !== nx * nz) {
    throw new Error(`island heights: ${values.length} samples for ${nx} x ${nz}`);
  }
  const [width, depth] = meta.size_m;
  const span = meta.max_m - meta.min_m;
  const y = new Float32Array(nx * nz);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let k = 0; k < y.length; k++) {
    const v = meta.min_m + (values[k] / 65535) * span - datum;
    y[k] = v;
    if (v < minY) minY = v;
    if (v > maxY) maxY = v;
  }
  const sx = (nx - 1) / width;
  const sz = (nz - 1) / depth;
  const heightAt = (x: number, z: number): number => {
    const u = Math.min(nx - 1, Math.max(0, (x + width / 2) * sx));
    const v = Math.min(nz - 1, Math.max(0, (z + depth / 2) * sz));
    const i = Math.min(nx - 2, Math.floor(u));
    const j = Math.min(nz - 2, Math.floor(v));
    const fu = u - i;
    const fv = v - j;
    const k = j * nx + i;
    const a = y[k] + (y[k + 1] - y[k]) * fu;
    const b = y[k + nx] + (y[k + nx + 1] - y[k + nx]) * fu;
    return a + (b - a) * fv;
  };
  const normalAt = (i: number, j: number, out: Float32Array | number[], o: number): void => {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(nx - 1, i + 1);
    const j0 = Math.max(0, j - 1);
    const j1 = Math.min(nz - 1, j + 1);
    const dydx = ((y[j * nx + i1] - y[j * nx + i0]) * sx) / (i1 - i0);
    const dydz = ((y[j1 * nx + i] - y[j0 * nx + i]) * sz) / (j1 - j0);
    const l = 1 / Math.hypot(dydx, 1, dydz);
    out[o] = -dydx * l;
    out[o + 1] = l;
    out[o + 2] = -dydz * l;
  };
  return { nx, nz, width, depth, y, minY, maxY, heightAt, normalAt };
}

/** Fetch heights.bin and read it with heights.json's numbers. */
export async function loadHeightfield(bin: string, meta: HeightsMeta, datum: number): Promise<Heightfield> {
  const res = await fetch(bin);
  if (!res.ok) throw new Error(`island heights: ${bin} answered ${res.status}`);
  const buf = await res.arrayBuffer();
  const n = meta.width * meta.height;
  if (buf.byteLength < n * 2) throw new Error(`island heights: ${bin} holds ${buf.byteLength} bytes, ${n * 2} wanted`);
  // little-endian by the file's contract, whatever the machine
  const view = new DataView(buf);
  const values = new Uint16Array(n);
  for (let k = 0; k < n; k++) values[k] = view.getUint16(k * 2, true);
  return makeHeightfield(values, meta, datum);
}
