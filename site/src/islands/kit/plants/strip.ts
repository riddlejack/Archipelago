// One worker's strip of a mapped cut (prepare.ts says why and how they are split). No three.js here.
//
// 1. place: placeFromField over the grid rows of the strip and a margin each side (place.ts placeRows), keeping the
//    plants of the rows the strip owns, layer by layer, so that the strips' runs laid end to end are the whole cut's
//    run plant for plant, in the same order.
// 2. cells: once the library's plants are known (their radius, top, height, foot), every cell the strip owns, worked
//    out by the same Field.cell the main thread would run, and every far block (far.ts FarChunks.build) it owns.
// Away from its edges the strip's own placement holds the same plants as the whole cut's in the same order (each
// cell's plants are the whole run's restricted to the cell), so its cells and blocks are the main thread's to the bit.
import { CELL, Field, PLACED, type Lists, P_E, P_HUE, P_N, P_PLANT, P_SCALE, P_SLOPE_E, P_SLOPE_N, P_UP, P_VAL, P_YAW } from './field';
import { CHUNK, packYaw, type PlantInfo } from './pack';
import { LAYER_PITCH, placeRows, type FieldRasters, type PlaceOptions, type Placement } from './place';

/** A heights sheet (creek.ts Sheet: column i north from rect.south, row j east from rect.west, `cell` metres), or a
 *  crop of one: `data` holds columns col0.. of every row, `stride` to a row (width and height stay the sheet's). */
export interface BedSheet {
  data: Float32Array;
  width: number;
  height: number;
  rect: { west: number; south: number; east: number; north: number };
  cell: number;
  col0?: number;
  stride?: number;
}

/** creek.ts sampleSheet, reading a crop */
function sampleBed(s: BedSheet, e: number, n: number): number {
  const fi = (n - s.rect.south) / s.cell;
  const fj = (e - s.rect.west) / s.cell;
  if (fi < 0 || fj < 0 || fi > s.width - 1 || fj > s.height - 1) return NaN;
  const i = Math.min(s.width - 2, Math.floor(fi));
  const j = Math.min(s.height - 2, Math.floor(fj));
  const a = fi - i;
  const b = fj - j;
  const d = s.data, W = s.stride ?? s.width;
  const k = j * W + i - (s.col0 ?? 0);
  const top = d[k] + (d[k + 1] - d[k]) * a;
  const bot = d[k + W] + (d[k + W + 1] - d[k + W]) * a;
  return top + (bot - top) * b;
}

/**
 * The ground's height as a 1 m lattice over the sheet draws it (bend.ts meshH: the ground mesh's own bilinear over
 * its 1 m vertices, each the sheet's height there, or `fallback` off the sheet). `rect` is the lattice's (the cut's).
 */
export function latticeHeights(bed: BedSheet, rect: { west: number; south: number; east: number; north: number }, fallback: number): (e: number, n: number) => number {
  const H1 = (e: number, n: number): number => {
    const v = sampleBed(bed, e, n);
    return Number.isFinite(v) ? v : fallback;
  };
  return (e: number, n: number): number => {
    const fe = e - rect.west;
    const fn = n - rect.south;
    const j = Math.max(0, Math.min(Math.floor(fe), rect.east - rect.west - 1));
    const i = Math.max(0, Math.min(Math.floor(fn), rect.north - rect.south - 1));
    const a = Math.min(1, Math.max(0, fn - i));
    const b = Math.min(1, Math.max(0, fe - j));
    const h00 = H1(rect.west + j, rect.south + i);
    const h01 = H1(rect.west + j, rect.south + i + 1);
    const h10 = H1(rect.west + j + 1, rect.south + i);
    const h11 = H1(rect.west + j + 1, rect.south + i + 1);
    return (h00 + (h01 - h00) * a) * (1 - b) + (h10 + (h11 - h10) * a) * b;
  };
}

export interface StripJob {
  seed: number;
  fields: FieldRasters;
  place: PlaceOptions;
  /** the north range the strip owns, metres, multiples of CELL * CHUNK (-Infinity and Infinity at the cut's ends) */
  strip: [number, number];
  /** metres worked each side of it */
  margin: number;
  bed: BedSheet;
  lattice: { west: number; south: number; east: number; north: number };
  fallback: number;
}

/** the strip's owned plants, layer by layer */
export interface StripPlaced {
  count: number;
  east: Float32Array; north: Float32Array; radius: Float32Array; kind: Uint8Array; h: Float32Array; rank: Float32Array;
  /** plants of each layer, in order */
  layers: number[];
  ms: number;
}

/** what the cells need of the library: per plant its radius, top, height, foot's half-width and species; the species' lists */
export interface StripPlants {
  /** grass: a tuft (the tufts' cut, never a far card) */
  plants: { radius: number; top: number; height: number; footHalf: number; grass: boolean }[];
  lists: Lists;
  /** unit vector to the sun in the sage's frame (x east, y up, z south), as index.ts holds it, for the far shade's reach */
  sun: [number, number, number];
  far: boolean;
  /** the sage's bounds [east0, north0, east1, north1] */
  bounds: [number, number, number, number];
}

export interface StripCells {
  /** per cell: ci, cj */
  keys: Int32Array;
  counts: Int32Array;
  low: Float64Array;
  high: Float64Array;
  /** PLACED floats per plant, the cells' plants one after another */
  plants: Float32Array;
  /** per far block: ci, cj, count, x0, x1, y0, y1, z0, z1 (count 0: an empty block) */
  blocks: Float64Array;
  cards: Float32Array[];
  shade: Float32Array[];
  ms: number;
}

export class Strip {
  private local: Placement | null = null;
  private readonly heightAt: (e: number, n: number) => number;
  constructor(private readonly job: StripJob) {
    this.heightAt = latticeHeights(job.bed, job.lattice, job.fallback);
  }

  place(): StripPlaced {
    const t0 = performance.now();
    const J = this.job, [B0, B1] = J.strip;
    const [, N0, , N1] = J.place.bounds;
    const region: [number, number] = [Math.max(N0, B0) - J.margin, Math.min(N1, B1) + J.margin];
    const { placement, layer, gy } = placeRows(J.fields, J.place, region);
    this.local = placement;
    const keep: number[] = [];
    const layers = LAYER_PITCH.map(() => 0);
    for (let k = 0; k < placement.count; k++) {
      const p = LAYER_PITCH[layer[k]];
      if ((Number.isFinite(B0) && gy[k] < Math.floor(B0 / p)) || (Number.isFinite(B1) && gy[k] >= Math.floor(B1 / p))) continue;
      keep.push(k);
      layers[layer[k]]++;
    }
    const pick = <T extends Float32Array | Uint8Array>(a: T): T => {
      const out = new (a.constructor as new (n: number) => T)(keep.length);
      for (let i = 0; i < keep.length; i++) out[i] = a[keep[i]];
      return out;
    };
    return {
      count: keep.length,
      east: pick(placement.east), north: pick(placement.north), radius: pick(placement.radius), kind: pick(placement.kind), h: pick(placement.h), rank: pick(placement.rank),
      layers, ms: performance.now() - t0,
    };
  }

  cells(P: StripPlants): StripCells {
    const t0 = performance.now();
    const J = this.job, [B0, B1] = J.strip;
    if (!this.local) this.place();
    // (the field reads radius and top; the far blocks height, footHalf and tile, the library's index)
    const plants = P.plants.map((p, i) => ({ radius: p.radius, top: p.top, params: { height: p.height }, footHalf: p.footHalf, tile: i })) as unknown as PlantInfo[];
    const field = new Field(plants, P.lists, { seed: J.seed, look: 'a', heightAt: this.heightAt, trails: [], bounds: J.place.bounds, placement: this.local! });
    const [E0, N0, E1, N1] = J.place.bounds;
    // the cells the strip owns: every cell the sage can ask for in its rows (index.ts reaches 1.3 m past the bounds)
    const cA = Number.isFinite(B0) ? B0 / CELL : Math.floor((N0 - 2) / CELL), cB = Number.isFinite(B1) ? B1 / CELL : Math.floor((N1 + 2) / CELL) + 2;
    const iA = Math.floor((E0 - 2) / CELL), iB = Math.floor((E1 + 2) / CELL) + 2;
    const keys: number[] = [], counts: number[] = [], low: number[] = [], high: number[] = [];
    let total = 0;
    const got: Float32Array[] = [];
    for (let cj = cA; cj < cB; cj++) for (let ci = iA; ci < iB; ci++) {
      const c = field.cell(ci, cj);
      keys.push(ci, cj); counts.push(c.count); low.push(c.low); high.push(c.high);
      got.push(c.plants); total += c.plants.length;
    }
    const all = new Float32Array(total);
    let o = 0;
    for (const g of got) { all.set(g, o); o += g.length; }
    // the far blocks (far.ts FarChunks.build, to the bit): the shrubs' cards and their shade
    const blocks: number[] = [], cards: Float32Array[] = [], shade: Float32Array[] = [];
    if (P.far) {
      const shrubs = P.plants.map((p, i) => (p.grass ? -1 : i)).filter((i) => i >= 0);
      const tile = new Int16Array(P.plants.length).fill(-1), rho = new Float32Array(P.plants.length), cy = new Float32Array(P.plants.length);
      shrubs.forEach((pi, k) => {
        const p = P.plants[pi];
        tile[pi] = k;
        cy[pi] = p.top * 0.5;
        rho[pi] = Math.hypot(p.radius, p.top * 0.5) * 1.03;
      });
      // index.ts: the sun as setSun leaves it, and FarChunks' reach from it
      const [sx, sy, sz] = P.sun;
      const sunUp0 = Math.max(0.26, sy);
      const reach = Math.hypot(sx, sz) / sunUp0;
      const span = CELL * CHUNK, B = P.bounds;
      const kA = Number.isFinite(B0) ? B0 / span : Math.floor(B[1] / span), kB = Number.isFinite(B1) ? B1 / span : Math.floor(B[3] / span) + 1;
      for (let cj = kA; cj < kB; cj++) for (let ci = Math.floor(B[0] / span); ci <= Math.floor(B[2] / span); ci++) {
        let n = 0;
        for (let b = 0; b < CHUNK; b++) for (let a = 0; a < CHUNK; a++) {
          const cell = field.cell(ci * CHUNK + a, cj * CHUNK + b);
          for (let i = 0; i < cell.count; i++) if (tile[cell.plants[i * PLACED + P_PLANT]] >= 0) n++;
        }
        const C = new Float32Array(n * 12), S = new Float32Array(n * 12);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, w = 0;
        for (let b = 0; b < CHUNK; b++) for (let a = 0; a < CHUNK; a++) {
          const cell = field.cell(ci * CHUNK + a, cj * CHUNK + b);
          const Q = cell.plants;
          for (let i = 0; i < cell.count; i++) {
            const q = i * PLACED, pi = Q[q + P_PLANT], t = tile[pi];
            if (t < 0) continue;
            const p = P.plants[pi], sc = Q[q + P_SCALE];
            const x = Q[q + P_E], y = Q[q + P_UP], z = -Q[q + P_N];
            const yw = packYaw(Q[q + P_YAW], rho[pi] * sc);
            C[w] = x; C[w + 1] = y; C[w + 2] = z; C[w + 3] = yw; C[w + 4] = t; C[w + 5] = rho[pi] * sc; C[w + 6] = cy[pi] * sc; C[w + 7] = p.radius * sc;
            C[w + 8] = Q[q + P_HUE]; C[w + 9] = Q[q + P_VAL]; C[w + 10] = 0; C[w + 11] = 0;
            const tall = p.height * sc, footHalf = p.footHalf * sc;
            S[w] = x; S[w + 1] = y; S[w + 2] = z; S[w + 3] = yw; S[w + 4] = pi; S[w + 5] = footHalf; S[w + 6] = tall; S[w + 7] = footHalf * 1.42 + tall * reach + 0.1;
            S[w + 8] = Q[q + P_SLOPE_E]; S[w + 9] = -Q[q + P_SLOPE_N]; S[w + 10] = 0; S[w + 11] = 0;
            const r = rho[pi] * sc;
            x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 2 * r);
            w += 12;
          }
        }
        blocks.push(ci, cj, n, x0, x1, y0, y1, z0, z1);
        cards.push(C); shade.push(S);
      }
    }
    return { keys: Int32Array.from(keys), counts: Int32Array.from(counts), low: Float64Array.from(low), high: Float64Array.from(high), plants: all, blocks: Float64Array.from(blocks), cards, shade, ms: performance.now() - t0 };
  }
}
