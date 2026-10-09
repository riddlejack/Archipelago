// The library's growing and packing, free of three.js's renderer (library.ts wraps the result in textures): run in a
// worker at load (library.worker.ts), or on the main thread in slices where no worker can be made. The same code
// either way, so the plants are the same to the bit.
import { toHalfFloat } from 'three/src/extras/DataUtils.js';
import { grow, specs } from './grow';
import type { LibrarySpec } from './species';
import { BLADE_FLOATS, FOOT, WOOD_FLOATS, type PlantParams } from './types';

/** blades (or wood segments) to a texture row; three texels each */
export const ROW_SLOTS = 682;
export const TEX_W = ROW_SLOTS * 3;
/** feet tiles across the atlas */
export const FOOT_COLS = 8;

/** cells to a side of a block of far cards (far.ts) */
export const CHUNK = 8;
/** device pixels across one far picture of one plant (far.ts) */
export const FAR_T = 48;
/** an instance's fourth number: the yaw (radians, 0..2pi) and the bounding ball's radius in the kit's metres, together */
export const packYaw = (yaw: number, rho: number): number => yaw + 8 * Math.round(rho * 512);
/** the device pixels to the metre of a plant's pictures, from its ball's radius in the sage's metres */
export const bakedPx = (rho: number): number => FAR_T / (2 * Math.max(rho, 0.05));

/** a library plant as the module reads it (library.ts PlantInfo) */
export interface PlantInfo {
  params: PlantParams;
  radius: number;
  top: number;
  bladeCount: number;
  /** first row in the blade texture */
  row: number;
  woodCount: number;
  woodRow: number;
  /** thickest first: woodRadii[i] is segment i's larger radius */
  woodRadii: Float32Array;
  footHalf: number;
  /** tile in the feet atlas */
  tile: number;
}

/** The grown library before it is made textures: half-float rows of blades and wood, the feet atlas. */
export interface Packed {
  plants: PlantInfo[];
  blades: Uint16Array;
  bladeRows: number;
  wood: Uint16Array;
  woodRows: number;
  feet: Uint8Array;
  feetRows: number;
  /** milliseconds of work (not counting the pauses between slices) */
  growMs: number;
}

/** One plant grown and packed: its rows of blades and wood, its foot tile; `row` and `woodRow` are set when joined. */
export interface GrownPlant {
  index: number;
  info: PlantInfo;
  blades: Uint16Array;
  bladeRows: number;
  wood: Uint16Array;
  woodRows: number;
  footprint: Uint8Array;
}

/** The plants of the library whose index is k modulo `of` (a worker's share), grown and packed. */
export async function growPart(spec: LibrarySpec, k = 0, of = 1, pause?: () => Promise<void>, slice = 8): Promise<{ plants: GrownPlant[]; ms: number }> {
  let work = 0, mark = performance.now();
  const yieldIfDue = async () => {
    if (!pause) return;
    const now = performance.now();
    if (now - mark < slice) return;
    work += now - mark;
    await pause();
    mark = performance.now();
  };
  const list = specs(spec);
  const pack = (src: Float32Array, count: number, floats: number): { rows: number; data: Uint16Array } => {
    const rows = Math.max(1, Math.ceil(count / ROW_SLOTS));
    const data = new Uint16Array(rows * TEX_W * 4);
    for (let i = 0, n = count * floats; i < n; i++) data[i] = toHalfFloat(src[i]);
    return { rows, data };
  };
  const out: GrownPlant[] = [];
  for (let i = k; i < list.length; i += of) {
    const p = grow(list[i]);
    await yieldIfDue();
    const b = pack(p.blades, p.bladeCount, BLADE_FLOATS);
    const w = pack(p.wood, p.woodCount, WOOD_FLOATS);
    out.push({
      index: i, blades: b.data, bladeRows: b.rows, wood: w.data, woodRows: w.rows, footprint: p.footprint,
      info: { params: p.params, radius: p.radius, top: p.top, bladeCount: p.bladeCount, row: 0, woodCount: p.woodCount, woodRow: 0, woodRadii: p.woodRadii, footHalf: p.footHalf, tile: i },
    });
    await yieldIfDue();
  }
  work += performance.now() - mark;
  return { plants: out, ms: work };
}

/** The library from its plants (every index once, any order): rows laid in index order, the feet atlas. */
export function joinPlants(spec: LibrarySpec, grown: GrownPlant[], ms: number): Packed {
  const all = [...grown].sort((a, b) => a.index - b.index);
  const n = spec.entries.reduce((s, e) => s + e.count, 0);
  if (all.length !== n || all.some((g, i) => g.index !== i)) throw new Error('plant kit library: plants missing');
  const feetRows = Math.ceil(n / FOOT_COLS);
  const feet = new Uint8Array(FOOT_COLS * FOOT * feetRows * FOOT * 4);
  let row = 0, woodRow = 0;
  for (const g of all) {
    g.info.row = row; g.info.woodRow = woodRow;
    row += g.bladeRows; woodRow += g.woodRows;
    const i = g.index, tx = (i % FOOT_COLS) * FOOT, ty = Math.floor(i / FOOT_COLS) * FOOT;
    for (let y = 0; y < FOOT; y++) feet.set(g.footprint.subarray(y * FOOT * 4, (y + 1) * FOOT * 4), ((ty + y) * FOOT_COLS * FOOT + tx) * 4);
  }
  const join = (parts: Uint16Array[], rows: number): Uint16Array => {
    const data = new Uint16Array(rows * TEX_W * 4);
    let o = 0;
    for (const p of parts) { data.set(p, o); o += p.length; }
    return data;
  };
  return {
    plants: all.map((g) => g.info), blades: join(all.map((g) => g.blades), row), bladeRows: row, wood: join(all.map((g) => g.wood), woodRow), woodRows: woodRow,
    feet, feetRows, growMs: ms,
  };
}

/** Grow every plant of the library and pack it (on this thread; `pause`, if given, is awaited between plants). */
export async function growPacked(spec: LibrarySpec, pause?: () => Promise<void>, slice = 8): Promise<Packed> {
  const { plants, ms } = await growPart(spec, 0, 1, pause, slice);
  return joinPlants(spec, plants, ms);
}
