// The heightfield the engine draws and reads: the two files pipeline/island_heights.py writes (layout in
// types.ts), any width x height. Heights are kept in world metres (the file's metres less the datum).
// Detail windows (`def.detail`, ROUND TWO): finer rasters over rectangles, laid over the file's heights while
// loaded (cdlod.ts loads and frees them by the camera). `heightAt` reads them where they are loaded, so picks,
// the camera's clearance and the pan follow the ground as drawn; `baseHeightAt` is the file's heights alone.
import type { DetailWindow, HeightsMeta } from './types';

/** A detail window, loaded: its samples in world metres over its rectangle. */
export interface HeightWindow {
  readonly name: string;
  /** World metres x0, z0, x1, z1. */
  readonly rect: readonly [number, number, number, number];
  readonly nx: number;
  readonly nz: number;
  /** World y of every sample, row-major, row 0 at z0 (the file's layout). */
  readonly y: Float32Array;
  /** Metres between samples (the larger way). */
  readonly spacing: number;
  /** Metres inside its border over which it blends into the ground under it (the same rule on the GPU). */
  readonly blend: number;
}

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
  /** World y at (x, z), bilinear between samples; outside the slab, the nearest border's. Loaded detail
   *  windows are read where they lie (blended in over their border band; the finest wins). */
  heightAt: (x: number, z: number) => number;
  /** The file's heights alone, whatever windows are loaded. */
  baseHeightAt: (x: number, z: number) => number;
  /** Loaded detail windows, coarsest first (so a finer one laid after it wins where they overlap). */
  readonly windows: readonly HeightWindow[];
  addWindow: (w: HeightWindow) => void;
  removeWindow: (name: string) => void;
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
  const baseHeightAt = (x: number, z: number): number => bilinear(y, nx, nz, (x + width / 2) * sx, (z + depth / 2) * sz);
  const windows: HeightWindow[] = [];
  const heightAt = (x: number, z: number): number => {
    let h = baseHeightAt(x, z);
    for (const w of windows) h = layWindow(w, x, z, h);
    return h;
  };
  const addWindow = (w: HeightWindow): void => {
    const at = windows.findIndex((o) => o.name === w.name);
    if (at >= 0) windows.splice(at, 1);
    windows.push(w);
    windows.sort((a, b) => b.spacing - a.spacing);
  };
  const removeWindow = (name: string): void => {
    const at = windows.findIndex((o) => o.name === name);
    if (at >= 0) windows.splice(at, 1);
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
  return { nx, nz, width, depth, y, minY, maxY, heightAt, baseHeightAt, windows, addWindow, removeWindow, normalAt };
}

/** Bilinear between the four samples round (u, v), in samples, clamped to the raster (as the GPU's is). */
export function bilinear(y: Float32Array, nx: number, nz: number, u0: number, v0: number): number {
  const u = Math.min(nx - 1, Math.max(0, u0));
  const v = Math.min(nz - 1, Math.max(0, v0));
  const i = Math.min(nx - 2, Math.floor(u));
  const j = Math.min(nz - 2, Math.floor(v));
  const fu = u - i;
  const fv = v - j;
  const k = j * nx + i;
  const a = y[k] + (y[k + 1] - y[k]) * fu;
  const b = y[k + nx] + (y[k + nx + 1] - y[k + nx]) * fu;
  return a + (b - a) * fv;
}

/** How much of a window lies at (x, z): 0 outside, 1 a blend's width inside its border, smooth between. */
export function windowWeight(w: HeightWindow, x: number, z: number): number {
  const [x0, z0, x1, z1] = w.rect;
  const e = Math.min(x - x0, x1 - x, z - z0, z1 - z);
  if (e <= 0) return 0;
  const t = Math.min(1, e / w.blend);
  return t * t * (3 - 2 * t);
}

/** The ground at (x, z) with window `w` laid over `h` (what lies under it there). */
export function layWindow(w: HeightWindow, x: number, z: number, h: number): number {
  const k = windowWeight(w, x, z);
  if (k <= 0) return h;
  const [x0, z0, x1, z1] = w.rect;
  const hw = bilinear(w.y, w.nx, w.nz, ((x - x0) / (x1 - x0)) * (w.nx - 1), ((z - z0) / (z1 - z0)) * (w.nz - 1));
  return h + (hw - h) * k;
}

/** Decode a heights file's samples (uint16 little-endian) into world metres. */
function decode(buf: ArrayBuffer, n: number, what: string): Uint16Array {
  if (buf.byteLength < n * 2) throw new Error(`island heights: ${what} holds ${buf.byteLength} bytes, ${n * 2} wanted`);
  // little-endian by the file's contract, whatever the machine
  const view = new DataView(buf);
  const values = new Uint16Array(n);
  for (let k = 0; k < n; k++) values[k] = view.getUint16(k * 2, true);
  return values;
}

/**
 * Fetch a detail window (ROUND TWO, `def.detail`): its heights in the engine's format, in world metres less the
 * same datum as the slab's. It lies over `rect`; its own `size_m` is not read. It blends into the ground under it
 * over a band inside its border: 3 m, or a fifth of its shorter side if that is less, and never under two of
 * its samples.
 */
export async function loadWindow(d: DetailWindow, datum: number, signal?: AbortSignal): Promise<HeightWindow> {
  const { width: nx, height: nz } = d.meta;
  const [x0, z0, x1, z1] = d.rect;
  if (!(nx >= 2 && nz >= 2) || !(x1 > x0 && z1 > z0)) throw new Error(`island detail ${d.name}: ${nx} x ${nz} samples over ${d.rect.join(', ')}`);
  const res = await fetch(d.bin, { signal });
  if (!res.ok) throw new Error(`island detail ${d.name}: ${d.bin} answered ${res.status}`);
  const values = decode(await res.arrayBuffer(), nx * nz, d.bin);
  const span = d.meta.max_m - d.meta.min_m;
  const y = new Float32Array(nx * nz);
  for (let k = 0; k < y.length; k++) y[k] = d.meta.min_m + (values[k] / 65535) * span - datum;
  const spacing = Math.max((x1 - x0) / (nx - 1), (z1 - z0) / (nz - 1));
  const blend = Math.max(2 * spacing, Math.min(3, 0.2 * Math.min(x1 - x0, z1 - z0)));
  return { name: d.name, rect: [x0, z0, x1, z1], nx, nz, y, spacing, blend };
}

/** Fetch heights.bin and read it with heights.json's numbers. */
export async function loadHeightfield(bin: string, meta: HeightsMeta, datum: number): Promise<Heightfield> {
  const res = await fetch(bin);
  if (!res.ok) throw new Error(`island heights: ${bin} answered ${res.status}`);
  return makeHeightfield(decode(await res.arrayBuffer(), meta.width * meta.height, bin), meta, datum);
}
