// Where the plants stand: on a cut whose cover is MAPPED (placeFromField, wyoming/sage place.ts as it was), or from
// RECORDS, one per plant (placeFromRecords: an island's own list of crowns). No three.js here.
//
// The fields are rasters baked from the aerial imagery (NAIP 0.6 m, 19 July 2022; another task bakes them), each
// 0..1 with a GDAL geotransform into the island's ENU metres at the gate (east, north):
//   density  how much of the full sagebrush stand grows there (the brush's cover seen from above)
//   trail    1 on a bare trail, falling to 0 a stride off it (no crown stands where it is over a half)
//   grass    how much dry bunchgrass is between the crowns
//   rabbit   how likely a crown there is rubber rabbitbrush rather than sage
//   wet      (optional) 1 at a wet margin (the creek's braids, the willows, a pond), 0 on the dry flat
//
// What comes back is every plant of the cut as instances (east, north, crown radius, kind, and two numbers of its
// own), in one pass at load, so the sage module never decides placement per frame.
//
// How: four layers as the flat's own (big crowns, middle, small, tufts of grass), each a set of candidates jittered
// over a whole cell of its pitch, so no lattice survives; a candidate is kept by the fields and a CLUMPING field
// (patches of old big brush and open gaps a few metres to a few tens across, the way his flat is never even); then
// a crown stands unless a higher-ranked candidate of its own layer, or a crown of a layer above that stood, is
// closer than their radii allow (a Poisson disc whose disc is the two crowns' own size): inhibition at the scale
// of a bush, clumping at the scale of a patch, nothing regular at any scale. Crowns are larger where the stand is
// dense (old brush) and smaller where it thins. Rabbitbrush comes in its own patches, toward the wet margins.
import { hash2, valueNoise } from './rng';
import type { LibrarySpec } from './species';

/** A 0..1 raster with a GDAL geotransform (pixel corner origin): east = g0 + col g1 + row g2, north = g3 + col g4 + row g5. */
export interface Raster {
  data: ArrayLike<number>;
  width: number;
  height: number;
  /** what 1 is in `data` (255 for bytes; 1 for floats, the default) */
  scale?: number;
  geo: [number, number, number, number, number, number];
  /** a crop (prepare.ts, a worker's strip): `data` holds rows row0.. and columns col0.. of the raster, `stride` values
   *  to a row; width, height and geo stay the whole raster's */
  row0?: number;
  col0?: number;
  stride?: number;
}

export interface FieldRasters {
  density: Raster;
  trail?: Raster;
  grass?: Raster;
  rabbit?: Raster;
  wet?: Raster;
}

export interface PlaceOptions {
  /** nothing stands outside [east0, north0, east1, north1] */
  bounds: [number, number, number, number];
  seed?: number;
  /** a factor on every layer's keep (1: the flat of "Pointing the way through the sage" where density is 1) */
  stand?: number;
  /** a factor on every shrub's crown radius (1: as the layers have it); the disc between crowns grows with it */
  crown?: number;
}

/** kinds of placed plant */
export const BIG = 0, MIDDLE = 1, SMALL = 2, GRASS = 3, RABBIT = 4;

export interface Placement {
  count: number;
  east: Float32Array;
  north: Float32Array;
  /** crown radius, metres */
  radius: Float32Array;
  kind: Uint8Array;
  /** two numbers 0..1 of each plant's own: which library plant of its size, and its rank (tone, yaw) */
  h: Float32Array;
  rank: Float32Array;
  bounds: [number, number, number, number];
  /** milliseconds it took */
  ms: number;
  /** (placeFromRecords) per plant, -1 where not given: the library entry to pick from, a library plant named outright */
  entry?: Int16Array;
  plant?: Int32Array;
  /** (placeFromRecords) per plant, NaN where not given: the wanted height (m), the yaw (radians), hue and value (-1..1) */
  height?: Float32Array;
  yaw?: Float32Array;
  hue?: Float32Array;
  val?: Float32Array;
}

/**
 * A plant as an island lists it (australia/heath field.ts's records, sand-to-sea's crowns):
 *   east, north   its foot, metres
 *   species       the name of a species in the library (species.ts Species.name: its entry's plants are picked
 *                 from, nearest in size), or `plant` a library plant's index outright
 *   width         metres across the crown (its radius picks the plant; the plant is scaled to it within 0.84..1.18)
 *   height        (optional) metres: among the plants near the width, the one nearest this height at that width
 *   yaw           (optional) radians, the turn about up (field.ts: +x of the plant towards east at 0, north at pi/2);
 *                 a wind-shorn species wants leeYaw. Absent: its own from its seed.
 *   hue, value    (optional) -1..1: the plant's tint (hue: negative greyer, positive greener; value: darker, lighter).
 *                 Absent: from the field's slow patches, as the sage's.
 */
export interface PlantRecord { east: number; north: number; species?: string; plant?: number; width: number; height?: number; yaw?: number; hue?: number; value?: number }

/**
 * The yaw that turns a wind-shorn plant (types.ts ShrubSpec.shear: grown leeward to +x) downwind of a wind blowing
 * FROM the compass bearing fromDeg, plus `jitter` radians. (yaw a turns +x to east cos a + north sin a.)
 */
export function leeYaw(fromDeg: number, jitter = 0): number {
  const to = ((fromDeg + 180) * Math.PI) / 180; // the bearing it blows towards, clockwise from north
  const a = Math.atan2(Math.cos(to), Math.sin(to)) + jitter;
  return ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
}

/**
 * A Placement from records: each record is one plant, nothing thinned or moved. Records outside the bounds are left
 * out. A record's entry is found by its species' name in the library spec; its role sets its kind (a tuft is GRASS,
 * the second shrub RABBIT, any other MIDDLE), which only the seeded layers' cuts read.
 */
export function placeFromRecords(records: readonly PlantRecord[], spec: LibrarySpec, bounds: [number, number, number, number], seed = 811): Placement {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const [e0, n0, e1, n1] = bounds;
  const keep = records.filter((q) => q.east >= e0 && q.east <= e1 && q.north >= n0 && q.north <= n1);
  const n = keep.length;
  const P: Placement = {
    count: n, east: new Float32Array(n), north: new Float32Array(n), radius: new Float32Array(n), kind: new Uint8Array(n), h: new Float32Array(n), rank: new Float32Array(n), bounds, ms: 0,
    entry: new Int16Array(n).fill(-1), plant: new Int32Array(n).fill(-1), height: new Float32Array(n).fill(NaN), yaw: new Float32Array(n).fill(NaN), hue: new Float32Array(n).fill(NaN), val: new Float32Array(n).fill(NaN),
  };
  const named = new Map(spec.entries.map((E, g) => [E.species.name, g]));
  keep.forEach((q, i) => {
    const g = q.species !== undefined ? named.get(q.species) : undefined;
    if (q.species !== undefined && g === undefined) throw new Error(`placeFromRecords: no species '${q.species}' in the library`);
    const E = g !== undefined ? spec.entries[g] : undefined;
    const role = E ? E.role ?? (E.species.form === 'tuft' ? 'tuft' : 'shrub') : 'shrub';
    P.east[i] = q.east; P.north[i] = q.north; P.radius[i] = q.width / 2;
    P.kind[i] = role === 'tuft' ? GRASS : role === 'second' ? RABBIT : MIDDLE;
    const gx = Math.round(q.east * 16), gy = Math.round(q.north * 16);
    P.h[i] = hash2(gx, gy, seed + 1); P.rank[i] = hash2(gx, gy, seed + 5);
    P.entry![i] = g ?? -1; P.plant![i] = q.plant ?? -1;
    if (q.height !== undefined) P.height![i] = q.height;
    if (q.yaw !== undefined) P.yaw![i] = q.yaw;
    if (q.hue !== undefined) P.hue![i] = q.hue;
    if (q.value !== undefined) P.val![i] = q.value;
  });
  P.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  return P;
}

/** A field read at (east, north): bilinear, 0 outside the raster. */
export function sampler(R: Raster | undefined, fallback = 0): (e: number, n: number) => number {
  if (!R) return () => fallback;
  const [g0, g1, g2, g3, g4, g5] = R.geo;
  const det = g1 * g5 - g2 * g4;
  const k = 1 / (R.scale ?? 1), W = R.width, H = R.height, d = R.data, o0 = R.row0 ?? 0, q0 = R.col0 ?? 0, S = R.stride ?? R.width;
  return (e, n) => {
    const x = e - g0, y = n - g3;
    const col = (g5 * x - g2 * y) / det - 0.5, row = (-g4 * x + g1 * y) / det - 0.5;
    if (col < -0.5 || row < -0.5 || col > W - 0.5 || row > H - 0.5) return 0;
    const c0 = Math.max(0, Math.min(W - 1, Math.floor(col))), r0 = Math.max(0, Math.min(H - 1, Math.floor(row)));
    const c1 = Math.min(W - 1, c0 + 1), r1 = Math.min(H - 1, r0 + 1);
    const fx = Math.max(0, Math.min(1, col - c0)), fy = Math.max(0, Math.min(1, row - r0));
    const a = d[(r0 - o0) * S + c0 - q0], b = d[(r0 - o0) * S + c1 - q0], c = d[(r1 - o0) * S + c0 - q0], e2 = d[(r1 - o0) * S + c1 - q0];
    return (a + (b - a) * fx + (c - a) * fy + (a - b - c + e2) * fx * fy) * k;
  };
}

interface Layer { pitch: number; keep: number; r0: number; r1: number; kind: number; touch: number }
// the closed flat (look a of field.ts), its crowns touching where the stand is full
const LAYERS: Layer[] = [
  { pitch: 1.9, keep: 0.95, r0: 0.6, r1: 1.0, kind: BIG, touch: 0.7 },
  { pitch: 0.95, keep: 0.95, r0: 0.38, r1: 0.62, kind: MIDDLE, touch: 0.7 },
  { pitch: 0.58, keep: 0.85, r0: 0.25, r1: 0.38, kind: SMALL, touch: 0.72 },
  { pitch: 0.4, keep: 1, r0: 0.11, r1: 0.26, kind: GRASS, touch: 0.5 },
];
/** each layer's grid pitch, metres (prepare.ts: which grid rows a strip owns) */
export const LAYER_PITCH: number[] = LAYERS.map((L) => L.pitch);

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function placeFromField(f: FieldRasters, o: PlaceOptions): Placement {
  return placeRows(f, o, null).placement;
}

/** placeFromField's work over the grid rows that touch [north0, north1] only (the whole cut when null), with each plant's
 *  layer and grid row: a worker's strip (prepare.ts). A row's candidates and the crowns that stand in it depend only on
 *  the field within about 25 m of it, so a strip worked out with a margin holds, away from its edges, exactly the
 *  plants the whole cut's run does, in the same order. */
export function placeRows(f: FieldRasters, o: PlaceOptions, rows: [number, number] | null): { placement: Placement; layer: Uint8Array; gy: Int32Array } {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const seed = o.seed ?? 811, stand = o.stand ?? 1, crown = o.crown ?? 1;
  const [E0, N0, E1, N1] = o.bounds;
  const dens = sampler(f.density), trail = sampler(f.trail), grass = sampler(f.grass, 0.5), rabbit = sampler(f.rabbit), wet = sampler(f.wet);
  // patches: old brush and openings, 4 to 25 m across, two scales and turned so no axis shows
  const clump = (e: number, n: number) => {
    const u = e * 0.8 + n * 0.6, v = n * 0.8 - e * 0.6;
    return smooth(0.22, 0.78, valueNoise(u / 9.5 + 17, v / 9.5 + 3, seed + 71) * 0.62 + valueNoise(u / 3.7 + 5, v / 3.7 + 41, seed + 72) * 0.38);
  };
  // and the openings between patches: grass with a few small bushes, 6 to 30 m across
  const c2 = (e: number, n: number) => smooth(0.18, 0.62, valueNoise(e / 14 + 51, n / 14 + 29, seed + 75) * 0.7 + valueNoise(e / 5.5 + 3, n / 5.5 + 8, seed + 76) * 0.3);
  const rabbitPatch = (e: number, n: number) => smooth(0.45, 0.8, valueNoise(e / 6.5 + 9, n / 6.5 + 77, seed + 73) * 0.7 + valueNoise(e / 2.3, n / 2.3, seed + 74) * 0.3);

  const E: number[] = [], Nn: number[] = [], Rr: number[] = [], K: number[] = [], Hh: number[] = [], Rk: number[] = [], Ly: number[] = [], Gy: number[] = [];
  // the crowns that stood, in a hash of 2 m buckets, for the layers below to keep clear of
  const BUCKET = 2, bw = Math.ceil((E1 - E0) / BUCKET) + 1, bh = Math.ceil((N1 - N0) / BUCKET) + 1;
  const stood: number[][] = Array.from({ length: bw * bh }, () => []);
  const bucket = (e: number, n: number) => Math.max(0, Math.min(bh - 1, Math.floor((n - N0) / BUCKET))) * bw + Math.max(0, Math.min(bw - 1, Math.floor((e - E0) / BUCKET)));

  LAYERS.forEach((L, li) => {
    const s = seed * 31 + li * 977;
    const gx0 = Math.floor(E0 / L.pitch), gx1 = Math.ceil(E1 / L.pitch);
    // (the rows worked: the cut's, or those of a strip)
    const gy0 = rows ? Math.max(Math.floor(N0 / L.pitch), Math.floor(rows[0] / L.pitch)) : Math.floor(N0 / L.pitch);
    const gy1 = rows ? Math.min(Math.ceil(N1 / L.pitch), Math.ceil(rows[1] / L.pitch)) : Math.ceil(N1 / L.pitch);
    if (gy1 <= gy0) return;
    const gw = gx1 - gx0;
    // candidates: one per grid square, anywhere in it; each with its own tests already passed (NaN: none)
    const ce = new Float32Array((gx1 - gx0) * (gy1 - gy0)).fill(NaN), cn = new Float32Array(ce.length), cr = new Float32Array(ce.length), crank = new Float32Array(ce.length), ck = new Uint8Array(ce.length);
    for (let gy = gy0; gy < gy1; gy++) for (let gx = gx0; gx < gx1; gx++) {
      const e = (gx + hash2(gx, gy, s)) * L.pitch, n = (gy + hash2(gx, gy, s + 1)) * L.pitch;
      if (e < E0 || n < N0 || e > E1 || n > N1) continue;
      const d = dens(e, n), tr = trail(e, n);
      let keep: number, r: number, kind = L.kind;
      const u = hash2(gx, gy, s + 4);
      if (L.kind === GRASS) {
        // tufts in the gaps, more where the brush is thin, and along a trail's verge but not on its tread
        keep = L.keep * grass(e, n) * (0.6 + 0.4 * (1 - d)) * (tr > 0.6 ? 0.1 : 1) * (0.75 + 0.5 * valueNoise(e / 1.7, n / 1.7, s + 9));
        r = L.r0 + (L.r1 - L.r0) * u;
      } else {
        if (tr > 0.5) continue;
        const c = clump(e, n);
        // the big crowns are the old brush of the dense patches; the small fill where the big are thin
        const share = (L.kind === BIG ? 0.2 + 1.2 * c : L.kind === MIDDLE ? 0.45 + 0.8 * c : 0.95 - 0.2 * c) * (0.3 + 0.95 * c2(e, n));
        keep = L.keep * stand * Math.min(1, share) * Math.min(1, d * 1.15) ** 1.3 * (1 - tr) ** 2;
        r = (L.r0 + (L.r1 - L.r0) * u ** 1.3) * (0.82 + 0.3 * d) * crown;
        if (L.kind !== BIG) {
          const pr = rabbit(e, n) * (0.55 + 0.9 * wet(e, n)) * (0.3 + 1.2 * rabbitPatch(e, n));
          if (hash2(gx, gy, s + 3) < pr) { kind = RABBIT; r = 0.24 + 0.3 * u; keep = Math.max(keep, 0.8 * Math.min(1, pr)); }
        }
      }
      if (hash2(gx, gy, s + 2) >= keep) continue;
      const q = (gy - gy0) * gw + (gx - gx0);
      ce[q] = e; cn[q] = n; cr[q] = r; crank[q] = hash2(gx, gy, s + 5); ck[q] = kind;
    }
    // a candidate stands unless a higher-ranked one of its layer is too close, or a crown above stood there
    const reachG = Math.ceil((2 * L.r1 * 1.2 * L.touch) / L.pitch) + 1;
    const add: number[] = [];
    for (let gy = gy0; gy < gy1; gy++) for (let gx = gx0; gx < gx1; gx++) {
      const q = (gy - gy0) * gw + (gx - gx0);
      const e = ce[q];
      if (Number.isNaN(e)) continue;
      const n = cn[q], r = cr[q], rk = crank[q], grassy = L.kind === GRASS;
      let ok = true;
      for (let dy = -reachG; dy <= reachG && ok; dy++) for (let dx = -reachG; dx <= reachG && ok; dx++) {
        const yy = gy + dy, xx = gx + dx;
        if ((!dx && !dy) || yy < gy0 || yy >= gy1 || xx < gx0 || xx >= gx1) continue;
        const p = (yy - gy0) * gw + (xx - gx0);
        const pe = ce[p];
        if (Number.isNaN(pe) || crank[p] <= rk) continue;
        const dd = (r + cr[p]) * L.touch;
        if ((pe - e) ** 2 + (cn[p] - n) ** 2 < dd * dd) ok = false;
      }
      if (!ok) continue;
      const b0x = Math.floor((e - E0) / BUCKET), b0y = Math.floor((n - N0) / BUCKET);
      for (let by = b0y - 1; by <= b0y + 1 && ok; by++) for (let bx = b0x - 1; bx <= b0x + 1 && ok; bx++) {
        if (by < 0 || by >= bh || bx < 0 || bx >= bw) continue;
        for (const j of stood[by * bw + bx]) {
          // grass stands in the gaps and under a crown's edge, never in its middle; crowns keep their distance
          const dd = grassy ? Rr[j] * 0.8 : (r + Rr[j]) * L.touch;
          if ((E[j] - e) ** 2 + (Nn[j] - n) ** 2 < dd * dd) { ok = false; break; }
        }
      }
      if (!ok) continue;
      E.push(e); Nn.push(n); Rr.push(r); K.push(ck[q]); Hh.push(hash2(gx, gy, s + 6)); Rk.push(rk);
      if (rows) { Ly.push(li); Gy.push(gy); }
      if (!grassy) add.push(E.length - 1);
    }
    for (const j of add) stood[bucket(E[j], Nn[j])].push(j);
  });

  return {
    placement: {
      count: E.length,
      east: Float32Array.from(E), north: Float32Array.from(Nn), radius: Float32Array.from(Rr), kind: Uint8Array.from(K), h: Float32Array.from(Hh), rank: Float32Array.from(Rk),
      bounds: [E0, N0, E1, N1],
      ms: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
    },
    layer: Uint8Array.from(Ly), gy: Int32Array.from(Gy),
  };
}

/** The placement's plants by the sage module's square cells of `cell` metres: key "ci:cj" to indices. */
export function binPlacement(p: Placement, cell: number): Map<string, number[]> {
  const bins = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = Math.floor(p.east[i] / cell) + ':' + Math.floor(p.north[i] / cell);
    let b = bins.get(k);
    if (!b) bins.set(k, (b = []));
    b.push(i);
  }
  return bins;
}
