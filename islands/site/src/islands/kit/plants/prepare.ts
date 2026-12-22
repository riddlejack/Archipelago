// The plants of a mapped cut made ready off the main thread (wyoming/sage prepare.ts; round three, builder L: the room appearing piece by piece, ISLANDS 12: the island appears once, whole, within 2 s).
//
//   const prep = preparePlants({ library, fields, place, bed, lattice, fallback, sun }); // as soon as the masks are decoded
//   placement = await prep.placement;                                        // the same Placement placeFromField gives
//   createPlants({ ..., library, placement, prepared: prep });               // cells and far blocks already worked out
// (Rasters only: a placement from records (place.ts placeFromRecords) is given to createPlants as it is, and its
// cells are worked out on the main thread in slices.)
//
// What it does, all in workers (worker.ts), beside the island's own ground work on the main thread:
//   the library  grown and packed (pack.ts, about a second of script);
//   the strips   the cut split north to south into a few strips on far-block lines (CELL * CHUNK metres), each placed
//                with a margin (strip.ts), its owned rows' plants answered first (the placement, joined here layer by
//                layer: the whole cut's run, plant for plant, in order); then, once the library's plants are known, its
//                cells (Field.cell) and far blocks (FarChunks.build), so the sage never works out a cell on the main
//                thread and every far card is in place before the island is first drawn.
// Nothing here changes what is drawn: the same code makes the same numbers, in other threads.
import type { Library } from './library';
import { buildLibrary, libraryKey, warmLibrary } from './library';
import { wyomingLibrary, type LibrarySpec } from './species';
import type { Cell } from './field';
import { CELL } from './field';
import { CHUNK } from './pack';
import type { FieldRasters, PlaceOptions, Placement, Raster } from './place';
import type { BedSheet, StripCells, StripJob, StripPlaced, StripPlants } from './strip';

export interface PrepareOptions {
  seed?: number;
  /** the library (species.ts); Wyoming's with this seed if absent */
  library?: LibrarySpec;
  /** the masks, as for placeFromField (whole rasters; each strip is sent its crop) */
  fields: FieldRasters;
  /** as for placeFromField; its bounds are the sage's bounds too */
  place: PlaceOptions & { bounds: [number, number, number, number] };
  /** the ground: the heights sheet, the cut's 1 m lattice over it and the height off the sheet (strip.ts latticeHeights: the
   *  heightAt the sage is given must be the same function) */
  bed: BedSheet;
  lattice: { west: number; south: number; east: number; north: number };
  fallback: number;
  /** unit vector towards the sun: east, north, up (createPlants's `sun`) */
  sun: [number, number, number];
  /** the far level's blocks too (createPlants's `far`, default true) */
  far?: boolean;
  /** strips (workers) at once; default from the machine's cores, 2 to 4 */
  strips?: number;
}

/** The cells and far blocks, keyed "ci:cj" as field.ts and far.ts key them. */
export interface PreparedCells {
  cells: Map<string, Cell>;
  blocks: { ci: number; cj: number; count: number; box: [number, number, number, number, number, number]; cards: Float32Array; shade: Float32Array }[];
  /** milliseconds: the slowest strip's placing, and its cells */
  placeMs: number;
  cellsMs: number;
}

export interface PreparedPlants {
  seed: number;
  /** the library's key (library.ts libraryKey): createPlants takes the prepared library only for the same spec */
  libraryKey: string;
  bounds: [number, number, number, number];
  /** the sun as the sage's uniforms hold it (x east, y up, z south) */
  sun: [number, number, number];
  far: boolean;
  library: Promise<Library>;
  placement: Promise<Placement>;
  /** null where no worker could be made: the sage then works its cells out as before */
  cells: Promise<PreparedCells | null>;
  /** milliseconds from preparePlants to each part's arrival */
  timings: Record<string, number>;
}

/** A crop of a raster to the north range [n0, n1] (two pixels' slack) where north runs along its rows or its columns;
 *  null where it cannot be cropped (the strip is then sent the whole raster, copied). */
function cropNorth(R: Raster, n0: number, n1: number): Raster | null {
  const [, , , g3, g4, g5] = R.geo;
  const W = R.width, H = R.height;
  if (R.row0 !== undefined || R.col0 !== undefined || !(R.data instanceof Uint8Array || R.data instanceof Float32Array)) return null;
  const src = R.data;
  // the sampler's column (or row) at a north: (n - g3) / g - 0.5
  const range = (g: number, most: number): [number, number] => {
    const a = (n0 - g3) / g - 0.5, b = (n1 - g3) / g - 0.5;
    return [Math.max(0, Math.floor(Math.min(a, b)) - 2), Math.max(0, Math.min(most, Math.ceil(Math.max(a, b)) + 2))];
  };
  if (g5 === 0 && g4 !== 0) {
    // north along a row: keep columns c0..c1 of every row
    const [c0, c1] = range(g4, W - 1);
    const cw = c1 - c0 + 1;
    const out = src instanceof Uint8Array ? new Uint8Array(cw * H) : new Float32Array(cw * H);
    for (let r = 0; r < H; r++) out.set(src.subarray(r * W + c0, r * W + c1 + 1), r * cw);
    return { ...R, data: out, col0: c0, row0: 0, stride: cw };
  }
  if (g4 === 0 && g5 !== 0) {
    const [r0, r1] = range(g5, H - 1);
    return { ...R, data: src.slice(r0 * W, (r1 + 1) * W), row0: r0, col0: 0, stride: W };
  }
  return null;
}

/** a crop of a heights sheet (column i north) to the north range [n0, n1], two samples' slack */
function cropBed(s: BedSheet, n0: number, n1: number): BedSheet {
  const i0 = Math.max(0, Math.floor((n0 - s.rect.south) / s.cell) - 2), i1 = Math.min(s.width - 1, Math.ceil((n1 - s.rect.south) / s.cell) + 2);
  const cw = i1 - i0 + 1;
  const out = new Float32Array(cw * s.height);
  for (let j = 0; j < s.height; j++) out.set(s.data.subarray(j * s.width + i0, j * s.width + i1 + 1), j * cw);
  return { data: out, width: s.width, height: s.height, rect: { ...s.rect }, cell: s.cell, col0: i0, stride: cw };
}

const MARGIN = 32;

/** how many strips (workers) at once on this machine */
const stripsFor = (): number => {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  return Math.max(2, Math.min(4, cores - 2));
};
/** strip workers started ahead (warmPlants): a worker needs its page's main thread free for a moment to start, so one made
 *  while the ground's long tasks run would sit idle until they end (measured: 0.87 s) */
const pool: Worker[] = [];
const spawn = (): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

/** Begin the library and start the strips' workers now, while the page still waits on its downloads. */
export function warmPlants(spec: LibrarySpec = wyomingLibrary()): void {
  warmLibrary(spec);
  if (typeof Worker === 'undefined' || pool.length) return;
  try {
    for (let k = stripsFor(); k > 0; k--) pool.push(spawn());
  } catch {
    for (const w of pool.splice(0)) w.terminate();
  }
}

export function preparePlants(o: PrepareOptions): PreparedPlants {
  const t0 = performance.now();
  const seed = o.seed ?? 811;
  const timings: Record<string, number> = { start: Math.round(t0) };
  const wall0 = Date.now();
  const lap = (k: string) => { timings[k] = Math.round(performance.now() - t0); };
  const spec = o.library ?? wyomingLibrary(seed);
  const library = buildLibrary(spec);
  void library.then(() => lap('library'));
  const l = Math.hypot(o.sun[0], o.sun[1], o.sun[2]) || 1;
  const sun: [number, number, number] = [o.sun[0] / l, o.sun[2] / l, -o.sun[1] / l];
  const far = o.far !== false;
  const B = o.place.bounds;
  const base = { seed, libraryKey: libraryKey(spec), bounds: B, sun, far, library, timings };
  const fallback = (): PreparedPlants => {
    const placement = Promise.resolve().then(() => import('./place')).then((m) => m.placeFromField(o.fields, o.place));
    return { ...base, placement, cells: Promise.resolve(null) };
  };
  if (typeof Worker === 'undefined') return fallback();

  // strips on far-block lines
  const span = CELL * CHUNK;
  const k0 = Math.floor(B[1] / span), k1 = Math.floor(B[3] / span) + 1;
  const K = Math.max(1, Math.min(o.strips ?? (pool.length || stripsFor()), k1 - k0));
  const cuts: number[] = [-Infinity];
  for (let k = 1; k < K; k++) cuts.push((k0 + Math.round(((k1 - k0) * k) / K)) * span);
  cuts.push(Infinity);

  const workers: Worker[] = [];
  try {
    for (let k = 0; k < K; k++) workers.push(pool.shift() ?? spawn());
    for (const w of pool.splice(0)) w.terminate();
  } catch {
    for (const w of workers) w.terminate();
    return fallback();
  }
  const placedAll: Promise<StripPlaced>[] = [];
  const cellsAll: Promise<StripCells>[] = [];
  workers.forEach((w, k) => {
    let placed: (p: StripPlaced) => void = () => {}, celled: (c: StripCells) => void = () => {}, failed: (e: Error) => void = () => {};
    placedAll.push(new Promise<StripPlaced>((res, rej) => { placed = res; failed = rej; }));
    cellsAll.push(new Promise<StripCells>((res, rej) => { celled = res; const f0 = failed; failed = (e) => { f0(e); rej(e); }; }));
    w.onmessage = (e: MessageEvent) => {
      const d = e.data;
      if (d.error) { w.terminate(); failed(new Error(d.error)); }
      else if (d.placed) placed(d.placed);
      else if (d.cells) { w.terminate(); celled(d.cells); }
    };
    w.onerror = (e) => { w.terminate(); failed(new Error(e.message || 'sage strip worker failed')); };
    const strip: [number, number] = [cuts[k], cuts[k + 1]];
    const nA = Math.max(B[1], strip[0]) - MARGIN - 4, nB = Math.min(B[3], strip[1]) + MARGIN + 4;
    // each strip is sent the crop of every field and of the heights it reads (made here and handed over, not copied)
    const transfer: ArrayBuffer[] = [];
    const crop = (R: Raster): Raster => {
      const c = cropNorth(R, nA, nB);
      if (!c) return R;
      transfer.push((c.data as Uint8Array | Float32Array).buffer as ArrayBuffer);
      return c;
    };
    const f = o.fields;
    const fields: FieldRasters = { density: crop(f.density) };
    if (f.trail) fields.trail = crop(f.trail);
    if (f.grass) fields.grass = crop(f.grass);
    if (f.rabbit) fields.rabbit = crop(f.rabbit);
    if (f.wet) fields.wet = crop(f.wet);
    const bed = cropBed(o.bed, nA - 2, nB + 2);
    transfer.push(bed.data.buffer as ArrayBuffer);
    const job: StripJob & { job: 'strip' } = { job: 'strip', seed, fields, place: o.place, strip, margin: MARGIN, bed, lattice: o.lattice, fallback: o.fallback };
    w.postMessage(job, transfer);
  });
  lap('sent');

  const placement = Promise.all(placedAll).then((parts) => {
    const n = parts.reduce((a, p) => a + p.count, 0);
    const east = new Float32Array(n), north = new Float32Array(n), radius = new Float32Array(n), kind = new Uint8Array(n), h = new Float32Array(n), rank = new Float32Array(n);
    let at = 0;
    const layers = parts[0].layers.length;
    const start = parts.map(() => 0);
    for (let li = 0; li < layers; li++) parts.forEach((p, s) => {
      const m = p.layers[li], a = start[s];
      east.set(p.east.subarray(a, a + m), at); north.set(p.north.subarray(a, a + m), at); radius.set(p.radius.subarray(a, a + m), at);
      kind.set(p.kind.subarray(a, a + m), at); h.set(p.h.subarray(a, a + m), at); rank.set(p.rank.subarray(a, a + m), at);
      start[s] += m; at += m;
    });
    timings['place strip ms'] = Math.round(Math.max(...parts.map((p) => p.ms)));
    (timings as Record<string, unknown>).strips = parts.map((p) => ((p as unknown as { wall: number[] }).wall ?? []).map((x) => x - wall0));
    lap('placement');
    return { count: n, east, north, radius, kind, h, rank, bounds: B, ms: performance.now() - t0 } as Placement;
  });
  placement.catch(() => workers.forEach((w) => w.terminate()));

  // the cells, once the library's plants are known
  void library.then((lib) => {
    const plants: StripPlants = {
      plants: lib.plants.map((p) => ({ radius: p.radius, top: p.top, height: p.params.height, footHalf: p.footHalf, grass: p.params.species.form === 'tuft' })),
      lists: { ...lib.roles, byEntry: lib.byEntry },
      sun, far, bounds: B,
    };
    for (const w of workers) w.postMessage(plants);
  }, () => workers.forEach((w) => w.terminate()));
  const cells = Promise.all(cellsAll).then((parts): PreparedCells => {
    const map = new Map<string, Cell>();
    const blocks: PreparedCells['blocks'] = [];
    for (const c of parts) {
      let off = 0;
      for (let k = 0; k < c.counts.length; k++) {
        const n = c.counts[k] * 12;
        map.set(c.keys[k * 2] + ':' + c.keys[k * 2 + 1], { plants: c.plants.subarray(off, off + n), count: c.counts[k], low: c.low[k], high: c.high[k] });
        off += n;
      }
      for (let k = 0; k * 9 < c.blocks.length; k++) {
        const b = c.blocks.subarray(k * 9, k * 9 + 9);
        blocks.push({ ci: b[0], cj: b[1], count: b[2], box: [b[3], b[4], b[5], b[6], b[7], b[8]], cards: c.cards[k], shade: c.shade[k] });
      }
    }
    timings['cells strip ms'] = Math.round(Math.max(...parts.map((p) => p.ms)));
    lap('cells');
    return { cells: map, blocks, placeMs: timings['place strip ms'] ?? 0, cellsMs: timings['cells strip ms'] };
  });
  return { ...base, placement, cells };
}
