// Where the heath's plants stand: read from the ground at load (heights at runtime, so any cut), seeded, the same
// at a point whoever asks.
//
// The mapped vegetation (DEECA's EVC mapping and the 1998 park plan, read in australia-log.md): Coastal Tussock
// Grassland with patches of Coastal Headland Scrub under 0.5 m, about half shrubs, 15 to 35% tussocks, a tenth moss
// and lichen. From the edge inland: a ragged soil-slip edge (no bare strip at cliffs this high), coast tussock grass
// (Poa poiformis, about 1 m, bluish grey-green) with white-grey cushion bush (Leucophyta brownii, round cushions 0.3
// to 1 m), Leucopogon heath about 1 m, and shrubs: Olearia (grey-green, to 2 m), Rhagodia (shiny green over grey),
// wind-shorn Alyxia (dark green), all sheared into rounded clumps that lean away from the prevailing wind; bower
// spinach and pigface trailing over the edge. At the cliff's foot the debris aprons are "vegetated bluffs": dense
// dark-green shrubs on the talus under the overhang.
//
// A shrub is a few lobes (ellipsoids, half buried), low on the windward side and high on the leeward, so it is a
// wind-shorn wedge; a cushion is one round lobe; a mat is a flat lobe or two; a tussock is a fountain of blades
// (one record). Everything the canopy, the lobes and the cards draw comes from these records.
import type { Heightfield } from '../../heightfield';

export const KIND = {
  TUSSOCK: 0,
  CUSHION: 1,
  OLEARIA: 2,
  RHAGODIA: 3,
  ALYXIA: 4,
  LEUCOPOGON: 5,
  MAT: 6,
  SLUMP: 7,
  DEAD: 8,
} as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
/**
 * A record's yaw is 0 to 2 pi; one from SKIN_YAW to 8 (the same angles again, cos and sin wrap) marks a lobe of a
 * closed mass (the alcove's thicket, sheet.ts), and is the mass's outward normal there (atan2(nz, nx) + 2 pi: the
 * thicket's stations face 0.75 to 1.52 rad): lobes.ts shades the lobe toward that normal, so the mass reads as one
 * skin, not a heap of balls (lobes.ts SKIN_FLAT).
 */
export const SKIN_YAW = 6.4;
/**
 * Such a lobe's record carries its colour close up (green, as his thicket is from the beach); from 80 to 220 m off it
 * takes SKIN_FAR times that, the fit to his cover from his spot (sheet.ts THICKET_RGB (80, 58, 4) over THICKET_RGB_NEAR
 * (54, 72, 18) in linear light): one albedo could not be both (round one's read brown at foot and P4).
 */
export const SKIN_FAR: [number, number, number] = [2.3743, 0.6215, 0.0366];

/** A lobe record: cx, cy, cz (world metres, the ellipsoid's centre), yaw + 8 * kind (yaw in radians, 0..2 pi: the
 *  axis of `ra`), ra, rb (horizontal radii along and across the yaw), rv (vertical radius), colour (sRGB 0..255 packed
 *  r + 256 g + 65536 b: the albedo as shown in his frames, before the tone curve's inverse). */
export const LOBE = 8;
/** A tuft record: x, y, z (the foot on the ground), yaw + 8 * (dead share, 0..1, quantised to 0..7), height, spread
 *  (radius of the blades' tips), lean (metres the tips are carried downwind per metre of height), colour (packed). */
export const TUFT = 8;
/** A plant record (Plants.shrubs): x, z (the foot), R (crown radius, m), H (height, m), kind, tint (0..1), d (metres
 *  to the brink), steep (0..1, the slope's ramp). (Round four, heath-seed: this was 6 while eight were written, so each
 *  record's d and steep were overwritten by the next record's x and z, and the kit read those as d and steep.) */
export const PLANT = 8;

/** The albedo of each kind as shown in his frames (sRGB), and how far a plant may wander from it. Read from the
 *  cover (australia-20260317-003: the clifftop's lit tops 196,195,151 over 62,64,52 in its gaps; the slump in the
 *  cliff's shade 19,24,25) and his heath frames 010, 015 and 018 (grey-green Olearia 104,110,86 lit; the bright
 *  Rhagodia-Leucopogon greens 116,125,55 and 137,161,92; the cushion bush's silver 164,171,138; dark Alyxia 104,102,83
 *  lit over 37,40,37). These are albedos: what the light of his minute and the neutral curve turn into those. */
export const PALETTE: Record<number, { base: [number, number, number]; alt: [number, number, number] }> = {
  // (round three, the heath's second pass: the shrubs bluer and greyer, from the foliage of 010, 015 and 018 as a
  // whole, linear r/g about 0.88 and b/g about 0.62 (the four crops' mean: 010 left and right, 015's right, 018) where round two's read 0.89 and 0.46 with the heath all one olive; the grey kinds carry it,
  // the bright Leucopogon green stays yellow-green as in 010's foreground)
  [KIND.TUSSOCK]: { base: [115, 120, 106], alt: [159, 132, 98] }, // blue-grey green, straw
  [KIND.CUSHION]: { base: [148, 150, 138], alt: [134, 137, 126] }, // silver grey
  [KIND.OLEARIA]: { base: [121, 124, 106], alt: [140, 138, 126] }, // grey-green, felted
  [KIND.RHAGODIA]: { base: [113, 113, 92], alt: [129, 122, 98] }, // mealy grey-green
  [KIND.ALYXIA]: { base: [67, 70, 54], alt: [80, 80, 60] }, // dark green
  [KIND.LEUCOPOGON]: { base: [109, 116, 74], alt: [125, 128, 80] }, // bright green
  [KIND.MAT]: { base: [108, 112, 68], alt: [129, 108, 70] }, // pigface green, a little reddened
  [KIND.SLUMP]: { base: [57, 72, 44], alt: [69, 82, 48] }, // dark green thicket
  [KIND.DEAD]: { base: [123, 100, 90], alt: [110, 92, 84] }, // grey-brown dead wood
};

export interface Lobes {
  data: Float32Array;
  count: number;
}

export interface Ground {
  hf: Heightfield;
  /** metres a sample */
  cell: number;
  /** per sample: slope in degrees */
  slope: Float32Array;
  /** per sample: 1 on the mainland's top (where the heath grows), else 0 */
  top: Uint8Array;
  /** per sample on the top: metres to the brink (the nearest sample off the top); else 0 */
  brink: Float32Array;
  /** per sample: the highest ground within about 6 m (for the foot of a wall) */
  above: Float32Array;
  /** the top's extent in world metres: x0, z0, x1, z1 */
  bounds: [number, number, number, number];
}

export interface Plants {
  ground: Ground;
  /** shrubs, cushions and mats on the clifftop (the canopy draws these far off) */
  heath: Lobes;
  /** mats trailing over the brink, and the slump's curtain against the wall (always lobes, never canopy) */
  edge: Lobes;
  /** the thicket at the cliff's foot */
  slump: Lobes;
  /** tussocks */
  tufts: Lobes;
  /** the clifftop's shrubs and cushions as plants, one record each (PLANT floats: x, z, R, H, kind, tint 0..1, d, steep), as
   *  addShrub and the cushions were asked for them, with the brink's distance: what the plant kit grows from (heath/kit.ts) */
  shrubs: Lobes;
  /** shrubs (plants, not lobes), cushions, mats, tussocks, slump plants: for the report */
  counts: Record<string, number>;
  ms: number;
}

// ---- small seeded things
export function hash2(i: number, j: number, s: number): number {
  let h = (Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s | 0, 1274126177)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
/** Smooth value noise, 0..1, at (x, z) in lattice units. */
export function vnoise(x: number, z: number, s: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = smooth(x - i);
  const fz = smooth(z - j);
  const a = hash2(i, j, s);
  const b = hash2(i + 1, j, s);
  const c = hash2(i, j + 1, s);
  const d = hash2(i + 1, j + 1, s);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}
/** Three octaves of value noise at a wavelength in metres, 0..1 (mean 0.5). */
export function fbm(x: number, z: number, wavelength: number, s: number): number {
  const u = x / wavelength;
  const v = z / wavelength;
  return (vnoise(u, v, s) * 0.57 + vnoise(u * 2.03 + 17.1, v * 2.03 - 9.3, s + 1) * 0.29 + vnoise(u * 4.1 - 3.7, v * 4.1 + 5.9, s + 2) * 0.14);
}
export function ramp(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return smooth(t);
}
/** A stream of draws that starts again at each place (round four, heath-seed). `at(i, j, layer)` seeds it from a
 *  lattice cell's integer coordinates and the layer's own number, so what grows in one cell never depends on how
 *  many draws another cell took. Until then the heath drew from one stream run across the whole island, and any
 *  change to the ground anywhere (a few clifftop cells lowered in a rebake) reshuffled every plant on it: Australia's
 *  lead measured his vantage moving by 1.28 levels with no cell changed within 200 m of it, against 0.002 with the
 *  heath off. Now a plant changes only where the ground it reads did. */
function placeStream(): { at: (i: number, j: number, layer: number) => void; rand: () => number } {
  let a = 0;
  return {
    at: (i, j, layer) => {
      a = (hash2(i, j, SEED + layer) * 4294967296) >>> 0;
    },
    rand: () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}
/** The layers' own numbers for `at`, apart from the noise's (SEED + 3 to SEED + 85). */
const LAYER = { SHRUB: 201, CUSHION: 202, MAT: 203, TUSSOCK: 204, DRAPE: 205, SLUMP: 206 } as const;

/** A growable list of records. */
export class Records {
  data: Float32Array;
  count = 0;
  readonly stride: number;
  constructor(stride: number, cap = 1024) {
    this.stride = stride;
    this.data = new Float32Array(cap * stride);
  }
  push(...v: number[]): void {
    if ((this.count + 1) * this.stride > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    this.data.set(v, this.count * this.stride);
    this.count++;
  }
  done(): Lobes {
    return { data: this.data.subarray(0, this.count * this.stride), count: this.count };
  }
}

export function packColour(r: number, g: number, b: number): number {
  const c = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  return c(r) + 256 * c(g) + 65536 * c(b);
}

/** A plant's colour: its kind's base drawn toward its alternative by `t`, lightened or darkened by `v` (-1..1). */
export function plantColour(kind: number, t: number, v: number): number {
  const p = PALETTE[kind] ?? PALETTE[KIND.OLEARIA];
  const k = 1 + v * 0.13;
  return packColour((p.base[0] + (p.alt[0] - p.base[0]) * t) * k, (p.base[1] + (p.alt[1] - p.base[1]) * t) * k, (p.base[2] + (p.alt[2] - p.base[2]) * t) * k);
}

// ---- the ground

/** Van Herk / Gil-Werman running maximum over a window of 2r + 1 along one axis. */
function runningMax(src: Float32Array, n: number, count: number, stride: number, step: number, r: number, out: Float32Array): void {
  const w = 2 * r + 1;
  const g = new Float32Array(n + w);
  const h = new Float32Array(n + w);
  for (let line = 0; line < count; line++) {
    const base = line * stride;
    const at = (k: number): number => (k < 0 || k >= n ? -Infinity : src[base + k * step]);
    const m = n + 2 * r;
    for (let k = 0; k < m; k++) {
      const v = at(k - r);
      g[k] = k % w === 0 ? v : Math.max(g[k - 1], v);
    }
    for (let k = m - 1; k >= 0; k--) {
      const v = at(k - r);
      h[k] = k % w === w - 1 || k === m - 1 ? v : Math.max(h[k + 1], v);
    }
    for (let k = 0; k < n; k++) out[base + k * step] = Math.max(h[k], g[k + 2 * r]);
  }
}

export function readGround(hf: Heightfield): Ground {
  const { nx, nz, y, width, depth } = hf;
  const cell = width / (nx - 1);
  const n = nx * nz;
  const slope = new Float32Array(n);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(nx - 1, i + 1);
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(nz - 1, j + 1);
      const gx = (y[j * nx + i1] - y[j * nx + i0]) / ((i1 - i0) * cell);
      const gz = (y[j1 * nx + i] - y[j0 * nx + i]) / ((j1 - j0) * cell);
      slope[j * nx + i] = (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
    }
  }
  // the mainland: ground above 6 m joined to the far edge (as def.ts reads it); its top is where it is not a wall
  const main = new Uint8Array(n);
  const stack: number[] = [];
  for (let i = 0; i < nx; i++) if (y[i] > 6) { main[i] = 1; stack.push(i); }
  while (stack.length) {
    const k = stack.pop()!;
    const i = k % nx;
    const j = (k - i) / nx;
    if (i > 0 && !main[k - 1] && y[k - 1] > 6) { main[k - 1] = 1; stack.push(k - 1); }
    if (i < nx - 1 && !main[k + 1] && y[k + 1] > 6) { main[k + 1] = 1; stack.push(k + 1); }
    if (j > 0 && !main[k - nx] && y[k - nx] > 6) { main[k - nx] = 1; stack.push(k - nx); }
    if (j < nz - 1 && !main[k + nx] && y[k + nx] > 6) { main[k + nx] = 1; stack.push(k + nx); }
  }
  const top = new Uint8Array(n);
  for (let k = 0; k < n; k++) top[k] = main[k] && slope[k] < 50 && y[k] > 8 ? 1 : 0;
  // metres to the brink: a two-pass chamfer distance from every top sample that touches one off the top (the slab's
  // own border is not a brink: the heath runs on past the cut)
  const INF = 1e9;
  const brink = new Float32Array(n).fill(INF);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!top[k]) { brink[k] = 0; continue; }
      if ((i > 0 && !top[k - 1]) || (i < nx - 1 && !top[k + 1]) || (j > 0 && !top[k - nx]) || (j < nz - 1 && !top[k + nx])) brink[k] = cell * 0.5;
    }
  }
  const a = cell;
  const d = cell * Math.SQRT2;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!top[k]) continue;
      let v = brink[k];
      if (i > 0) v = Math.min(v, brink[k - 1] + a);
      if (j > 0) {
        v = Math.min(v, brink[k - nx] + a);
        if (i > 0) v = Math.min(v, brink[k - nx - 1] + d);
        if (i < nx - 1) v = Math.min(v, brink[k - nx + 1] + d);
      }
      brink[k] = v;
    }
  }
  for (let j = nz - 1; j >= 0; j--) {
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      if (!top[k]) continue;
      let v = brink[k];
      if (i < nx - 1) v = Math.min(v, brink[k + 1] + a);
      if (j < nz - 1) {
        v = Math.min(v, brink[k + nx] + a);
        if (i < nx - 1) v = Math.min(v, brink[k + nx + 1] + d);
        if (i > 0) v = Math.min(v, brink[k + nx - 1] + d);
      }
      brink[k] = v;
    }
  }
  // the highest ground within about 6 m (a square window), for the foot of a wall
  const r = Math.max(1, Math.round(6 / cell));
  const tmp = new Float32Array(n);
  const above = new Float32Array(n);
  runningMax(y, nx, nz, nx, 1, r, tmp);
  runningMax(tmp, nz, nx, 1, nx, r, above);
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!top[j * nx + i]) continue;
      const x = i * cell - width / 2;
      const z = j * cell - depth / 2;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  }
  return { hf, cell, slope, top, brink, above, bounds: [x0, z0, x1, z1] };
}

/** Nearest sample's value of a per-sample array at (x, z). */
function sampleAt<T extends { [k: number]: number }>(g: Ground, arr: T, x: number, z: number): number {
  const { hf, cell } = g;
  const i = Math.min(hf.nx - 1, Math.max(0, Math.round((x + hf.width / 2) / cell)));
  const j = Math.min(hf.nz - 1, Math.max(0, Math.round((z + hf.depth / 2) / cell)));
  return arr[j * hf.nx + i];
}
/** Bilinear brink distance (0 off the top). */
function brinkAt(g: Ground, x: number, z: number): number {
  const { hf, cell, brink } = g;
  const u = Math.min(hf.nx - 1.001, Math.max(0, (x + hf.width / 2) / cell));
  const v = Math.min(hf.nz - 1.001, Math.max(0, (z + hf.depth / 2) / cell));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const k = j * hf.nx + i;
  const q = (b: number) => (b > 1e8 ? 0 : b);
  const A = q(brink[k]) + (q(brink[k + 1]) - q(brink[k])) * fu;
  const B = q(brink[k + hf.nx]) + (q(brink[k + hf.nx + 1]) - q(brink[k + hf.nx])) * fu;
  return A + (B - A) * fv;
}

// ---- the plants

export interface Wind {
  /** unit vector the wind blows toward, world x and z */
  to: [number, number];
  speed: number;
}

interface Occupancy {
  grid: Uint8Array;
  nx: number;
  nz: number;
  x0: number;
  z0: number;
  res: number;
}
function occupancy(b: [number, number, number, number], res: number): Occupancy {
  // on a lattice fixed in the world, so a change in the top's extent does not shift every plant's test
  const x0 = Math.floor((b[0] - 4) / res) * res;
  const z0 = Math.floor((b[1] - 4) / res) * res;
  const nx = Math.ceil((b[2] + 4 - x0) / res) + 1;
  const nz = Math.ceil((b[3] + 4 - z0) / res) + 1;
  return { grid: new Uint8Array(nx * nz), nx, nz, x0, z0, res };
}
/** The share of a disc's samples already taken (nine points). */
function taken(o: Occupancy, x: number, z: number, r: number): number {
  let n = 0;
  for (let k = 0; k < 9; k++) {
    const a = (k * Math.PI * 2) / 8;
    const rr = k === 8 ? 0 : r * 0.72;
    const i = Math.round((x + Math.cos(a) * rr - o.x0) / o.res);
    const j = Math.round((z + Math.sin(a) * rr - o.z0) / o.res);
    if (i < 0 || j < 0 || i >= o.nx || j >= o.nz) continue;
    if (o.grid[j * o.nx + i]) n++;
  }
  return n / 9;
}
function mark(o: Occupancy, x: number, z: number, r: number): void {
  const i0 = Math.max(0, Math.floor((x - r - o.x0) / o.res));
  const i1 = Math.min(o.nx - 1, Math.ceil((x + r - o.x0) / o.res));
  const j0 = Math.max(0, Math.floor((z - r - o.z0) / o.res));
  const j1 = Math.min(o.nz - 1, Math.ceil((z + r - o.z0) / o.res));
  const r2 = r * r;
  for (let j = j0; j <= j1; j++) {
    const dz = j * o.res + o.z0 - z;
    for (let i = i0; i <= i1; i++) {
      const dx = i * o.res + o.x0 - x;
      if (dx * dx + dz * dz <= r2) o.grid[j * o.nx + i] = 1;
    }
  }
}

const SEED = 20260317;

/** The shrubs' kinds, weighted by how exposed the ground is (0 sheltered inland, 1 at the brink). */
function shrubKind(x: number, z: number, e: number, u: number): number {
  const w = [
    [KIND.OLEARIA, (1.15 - 0.9 * e) * (0.25 + 1.5 * fbm(x, z, 23, SEED + 41))],
    [KIND.RHAGODIA, (0.35 + 0.9 * e) * (0.25 + 1.5 * fbm(x, z, 19, SEED + 43))],
    [KIND.ALYXIA, (0.45 + 0.7 * e) * (0.25 + 1.5 * fbm(x, z, 17, SEED + 47))],
    [KIND.LEUCOPOGON, (1.0 - 0.4 * e) * (0.25 + 1.5 * fbm(x, z, 21, SEED + 53))],
    [KIND.DEAD, 0.16],
  ];
  let sum = 0;
  for (const [, v] of w) sum += v;
  let t = u * sum;
  for (const [k, v] of w) {
    t -= v;
    if (t <= 0) return k;
  }
  return KIND.LEUCOPOGON;
}

/** A place kept clear: where he stood (nothing within `radius`), and in front of it, along `facing` (a unit x, z) for
 *  `reach` metres in a cone of `half` radians, only grass. */
export interface Clearing {
  x: number;
  z: number;
  radius: number;
  facing?: [number, number];
  reach?: number;
  half?: number;
}

/** Where his photographs show the slump thick (world x, z on this cut, radius in metres). */
export interface SlumpSite {
  x: number;
  z: number;
  radius: number;
}

/** The thick slumps his frames show, by latitude and longitude (GDA2020): the cover's lower right, under the near
 *  promontory's overhang (found by casting the cover's pixels from the solved vantage onto the lookout cut). */
export const SLUMP_SITES: { lat: number; lon: number; radius: number }[] = [{ lat: -38.66297, lon: 143.102255, radius: 26 }];

/** A latitude and longitude as world x, z on a cut whose centre and up bearing are given. */
export function siteToWorld(centre: { lat: number; lon: number }, upDeg: number, lat: number, lon: number): [number, number] {
  const north = (lat - centre.lat) * 111320;
  const east = (lon - centre.lon) * 111320 * Math.cos((centre.lat * Math.PI) / 180);
  const a = (upDeg * Math.PI) / 180;
  // forward (-z) is the up bearing, right (+x) a quarter turn clockwise from it
  const fwd = east * Math.sin(a) + north * Math.cos(a);
  const right = east * Math.cos(a) - north * Math.sin(a);
  return [right, -fwd];
}

/** Where nothing is planted (the lookout's decks, steps and paths: ../lookout.ts keepOff): true when a plant of crown
 *  radius r (metres) at (x, z) would reach onto them; `low` for the mats and tussocks, which may brush their edge. */
export type KeepOff = (x: number, z: number, r: number, low: boolean) => boolean;

/** Metres up over which the closed heath comes in (grow's `closed`): the clifftop is 40 to 70 m up; the dune and the
 *  talus terraces at the cliff's foot (his start view stands on one at 9 to 12 m, its tussocks and few shrubs as he
 *  approved them) keep round three's field. */
export const CLOSED_FROM: [number, number] = [22, 32];

/**
 * THE CLOSED HEATH (November 6, builder australia-polish-heath; Jack, October 9: "they look like a rock covered with a
 * couple twigs"). Round three's drifts (heath3) covered about half the clifftop, with red-brown soil, a few tussocks
 * and the cushion bush between them: from the boardwalk, from 60 m up and from straight above the clifftop read as
 * soil with shrubs on it (measured on the grown cut, crowns at 0.85 of their width: soil 36% of the top, tussocks 19,
 * dead shrubs 8, living shrubs 38). His frames read otherwise wherever the ground is flat: 018 inland, 009's
 * foreground, 010 and the cover's clifftop (003, top right) are one canopy of grey-green, yellow-green and olive with
 * grey dead crowns in it, no soil showing; only the cap's slumped seaward shoulder (003's left) and the slip scallops
 * at the brink are red-brown with shrubs scattered on them. So with `closed` at 1 the drifts' threshold falls from
 * 0.5 (+ 0.07 at the brink) to 0.37 (+ 0.05): about nine tenths of the ground is drift (the noise's quantiles,
 * measured), and inland the drifts' shrubs are asked for at 3.4 times their share where they were 2.4; the open
 * between is tussock more than soil inland, and the moss-and-lichen patches half as many there. What stays open: the
 * slip's scallops at the brink, steep ground, the tracks and the paths (lookout.ts keeps the plants off those, and
 * here only a shrub's middle is kept off, the kit trimming the plants it grows from it to the path's edge). Measured
 * the same way (in the page, __heath.coverIn, paths left out): inland (x 150 to 300, z -240 to -160) soil 13% of the
 * top, tussocks 6, dead 9, living shrubs 72; the October ground (x 0 to 150, z -150 to -60) soil 18%; the lookout's
 * headland with its brink (x 340 to 440, z -125 to -55) 29%; from round three's field, about twice those. The kit
 * grows 108,000 plants from it where it grew 114,000: 39,000 shrub records for 25,000, 27,000 tufts of grass for
 * 68,000 (the tussocks' blades cost more than the shrubs' leaves: no pose measured slower). 0 is
 * round three's field exactly (?heath=open). Only the clifftop is closed: the field comes in over CLOSED_FROM metres
 * up, so the dune and talus terraces at the cliff's foot, his start view's among them, are round three's field.
 *
 * THE LIP (November 6, builder australia-polish-bank; `lip`, from heath.ts unless ?shoulder=open). The closed heath
 * still kept the brink's first metres open: scallops where the slip noise is over 0.56 (a third of the brink) up to
 * 6.8 m deep, 0.35 to 1.25 m bare elsewhere, the drifts thinner toward the edge (their threshold 0.05 higher) and
 * steep ground at 0.55 of its heath, so with the cliff's bank (cliff/bank.ts) the brink read as a brown shoulder from
 * the boardwalk, the clifftop wide and the sea. His cover's clifftop is heath to the edge, denser toward it as coastal
 * heath is (lower and wind-shorn: the kit's heights at the brink, unchanged); the bare soil his cover shows at the
 * edge is the bank's slip, below the brink, and its crest is grown over. So with `lip` at 1, on the closed clifftop:
 * the scallops where the noise is over 0.7 (about a tenth of the brink) and at most 3.2 m deep, 0.12 to 0.42 m bare
 * elsewhere and full 0.7 m further in; within 12 m of the brink (`rim`, 1 at the edge) the drifts' threshold up to 0.1
 * lower, their shrubs asked for at up to 1.3 more, and the steep crest keeps seven tenths of what it lost. Away from
 * the brink nothing changes; at 0 it is the closed heath exactly.
 */
export function grow(hf: Heightfield, wind: Wind, seaLevel: number, clearings: Clearing[] = [], sites: SlumpSite[] = [], keepOff: KeepOff | null = null, closed = 1, lip = 0): Plants {
  const t0 = performance.now();
  const C = Math.min(1, Math.max(0, closed));
  const LIP = Math.min(1, Math.max(0, lip));
  const g = readGround(hf);
  const { cell } = g;
  const W = hf.width;
  const D = hf.depth;
  const heightAt = hf.heightAt;
  // every draw from the stream of its own place (placeStream): `at` at the top of each cell
  const { at, rand } = placeStream();
  /** A layer's candidate lattice over the top: integer cells i, j at (i step, j step), fixed in the world, so a cell
   *  keeps its numbers (and its draws) whatever the top's extent. */
  const lattice = (step: number): [number, number, number, number] => [
    Math.floor(g.bounds[0] / step),
    Math.floor(g.bounds[1] / step),
    Math.ceil(g.bounds[2] / step),
    Math.ceil(g.bounds[3] / step),
  ];
  const heath = new Records(LOBE, 65536);
  const edge = new Records(LOBE, 4096);
  const slump = new Records(LOBE, 4096);
  const tufts = new Records(TUFT, 65536);
  const shrubs = new Records(PLANT, 16384);
  const counts: Record<string, number> = { shrubs: 0, cushions: 0, mats: 0, tussocks: 0, drapes: 0, slump: 0, curtain: 0 };
  const [wx, wz] = wind.to;
  const windYaw = Math.atan2(wz, wx);
  const occ = occupancy(g.bounds, 0.25);
  const inSlab = (x: number, z: number, m: number) => Math.abs(x) < W / 2 - m && Math.abs(z) < D / 2 - m;
  /** 1 where anything may grow, 0.5 where only grass may (in front of a vantage), 0 where nothing may */
  const clear = (x: number, z: number): number => {
    let v = 1;
    for (const c of clearings) {
      const dx = x - c.x;
      const dz = z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.radius) return 0;
      if (c.facing && d < (c.reach ?? 0) && (dx * c.facing[0] + dz * c.facing[1]) / d > Math.cos(c.half ?? 0.4)) v = 0.5;
    }
    return v;
  };

  /** How much grows at (x, z) on the top, 0..1, and how exposed it is. Zero off the top. */
  const site = (x: number, z: number) => {
    if (!sampleAt(g, g.top, x, z)) return null;
    const d = brinkAt(g, x, z);
    const s = sampleAt(g, g.slope, x, z);
    // (the closed heath on the clifftop only: CLOSED_FROM)
    const c = C * ramp(CLOSED_FROM[0], CLOSED_FROM[1], heightAt(x, z));
    // the soil-slip edge: bare scallops where the cap has slumped away, a few metres deep, between stretches where
    // the heath runs to the brink. (THE LIP, below: with `lip` the scallops a tenth of the brink, not a third, and
    // at most 3 m deep, the heath elsewhere to within a quarter metre of it)
    const slipN = fbm(x, z, 15, SEED + 3);
    const L = LIP * c;
    const margin0 = 0.35 + 5.5 * ramp(0.56, 0.84, slipN) + 0.9 * fbm(x, z, 3.1, SEED + 4);
    const margin = L > 0 ? margin0 * (1 - L) + (0.12 + 2.8 * ramp(0.7, 0.88, slipN) + 0.3 * fbm(x, z, 3.1, SEED + 4)) * L : margin0;
    const atEdge = ramp(margin, margin + 1.6 - 0.9 * L, d);
    /** (THE LIP) 1 at the brink, 0 from 12 m in: where the heath closes toward the edge */
    const rim = L * (1 - ramp(3, 12, d));
    // tracks: two networks of thin meandering lines, and bare patches with moss and lichen
    const p1 = Math.abs(fbm(x, z, 31, SEED + 5) - 0.5);
    const p2 = Math.abs(fbm(x + 300, z - 170, 47, SEED + 6) - 0.5);
    const path = ramp(0.006, 0.017, p1) * ramp(0.005, 0.014, p2);
    const e = 1 - ramp(0, 22, d);
    // (the closed heath: inland, the bare patches where the noise is over 0.72 rather than 0.67, about 6% of the
    // ground in place of 12%; at the brink as before)
    const bareAt = 0.05 * c * (1 - e);
    const bare = ramp(0.67 + bareAt, 0.77 + bareAt, fbm(x, z, 8.5, SEED + 7));
    const v = atEdge * path * (1 - 0.9 * bare);
    const steep = ramp(18, 42, s);
    return { d, s, v, e, steep, margin, c, rim };
  };

  /** Drifts (round three, heath3): his scrub from the lookout is continuous low canopy in irregular clumps and drifts,
   *  with red-brown soil and bare patches between and on the seaward shoulder, never a field of evenly spaced domes.
   *  1 inside a drift, 0 in the open between; the outline a warped noise at about 14 and 5 m, so drifts merge and
   *  break irregularly; the open widens toward the brink. Shrubs grow only in drifts (a lone shrub on open ground was
   *  the pebble); the open is soil, grass in patches and the cushion bush. */
  const drift = (x: number, z: number, e: number, c: number, rim = 0): number => {
    const wx = (fbm(x, z, 9, SEED + 81) - 0.5) * 7;
    const wz = (fbm(x + 41, z - 23, 9, SEED + 82) - 0.5) * 7;
    const n = fbm(x + wx, z + wz, 14, SEED + 83) * 0.7 + fbm(x - wz, z + wx, 4.8, SEED + 84) * 0.3;
    // (the closed heath, above: 0.37 + 0.05 at the brink, where round three's was 0.5 + 0.07; THE LIP: 0.1 lower at
    // the brink, so the drifts close toward it)
    const t = (0.5 + 0.07 * e) * (1 - c) + (0.37 + 0.05 * e) * c - 0.1 * rim;
    return ramp(t - 0.035, t + 0.035, n);
  };

  // ---- shrubs: jittered grid; within a drift they overlap and close into one lumpy canopy, between drifts a few stand
  // apart on open ground
  const shrubStep = 1.25;
  const sL = lattice(shrubStep);
  for (let j = sL[1]; j <= sL[3]; j++) {
    for (let i = sL[0]; i <= sL[2]; i++) {
      at(i, j, LAYER.SHRUB);
      const x = i * shrubStep;
      const z = j * shrubStep;
      const px = x + (rand() - 0.5) * shrubStep;
      const pz = z + (rand() - 0.5) * shrubStep;
      const u = rand();
      const st = site(px, pz);
      if (!st || st.v <= 0.01 || clear(px, pz) < 1) continue;
      const comm = fbm(px, pz, 42, SEED + 11) * 0.7 + fbm(px, pz, 13, SEED + 12) * 0.3;
      const clump = fbm(px, pz, 6.5, SEED + 13);
      const dr = drift(px, pz, st.e, st.c, st.rim);
      // his heath (010, 018, the cover's clifftops) is closed within its drifts: shrubs touching and overlapping (the
      // closed heath: inland, 3.4 in place of 2.4, so the drifts' own gaps close too)
      // (THE LIP: toward the brink the drifts' shrubs asked for at up to 1.3 more, and the crest's steep ground
      // keeps most of its heath)
      const cover = st.v * (0.62 + 0.5 * ramp(0.2, 0.6, comm)) * (1 - 0.45 * st.steep * (1 - 0.7 * st.rim)) * (0.7 + 0.6 * clump) * (2.4 + st.c * (1 - st.e) + 1.3 * st.rim) * dr;
      const inland = 1 - st.e;
      let R = (0.75 + 1.1 * rand() * rand() + 0.55 * inland * rand()) * (1 - 0.12 * st.e) * (0.85 + 0.2 * dr);
      const p = Math.min(0.97, (cover * shrubStep * shrubStep) / (Math.PI * R * R * 0.8));
      if (u > p) continue;
      if (!inSlab(px, pz, 0.2)) continue;
      // (the closed heath: only the shrub's middle is kept off the paths here, 0.3 of its crown; the kit keeps each of
      // the plants it grows from the record off them (kit.ts), so the heath comes to the boardwalk's edge, as at the
      // lookout, where at 1.2 of the crown a drift's big records left a bare band of a few metres along every path)
      if (keepOff?.(px, pz, R * (1.2 - 0.9 * st.c), false)) continue;
      const room = 0.5 + 0.12 * dr;
      if (taken(occ, px, pz, R) > room) {
        R *= 0.72;
        if (taken(occ, px, pz, R) > room) continue;
      }
      const kind = shrubKind(px, pz, st.e, rand());
      const tall = kind === KIND.OLEARIA ? 1.25 : kind === KIND.ALYXIA ? 0.8 : kind === KIND.RHAGODIA ? 0.85 : 1;
      const H = Math.max(0.3, R * (0.8 + 0.5 * rand()) * tall * (1 - 0.42 * st.e) * (1 - 0.25 * st.steep));
      shrubs.push(px, pz, R, H, kind, hash2(Math.round(px * 16), Math.round(pz * 16), SEED + 61), st.d, st.steep);
      addShrub(heath, px, pz, R, H, kind, windYaw, heightAt, rand);
      mark(occ, px, pz, R * 0.9);
      counts.shrubs++;
    }
  }

  // ---- cushion bush: round, white-grey, more toward the edge
  const cStep = 1.2;
  const cL = lattice(cStep);
  for (let j = cL[1]; j <= cL[3]; j++) {
    for (let i = cL[0]; i <= cL[2]; i++) {
      at(i, j, LAYER.CUSHION);
      const x = i * cStep;
      const z = j * cStep;
      const px = x + (rand() - 0.5) * cStep;
      const pz = z + (rand() - 0.5) * cStep;
      const u = rand();
      const st = site(px, pz);
      if (!st || st.v <= 0.01 || clear(px, pz) < 1) continue;
      const R = 0.16 + 0.32 * rand() * (0.6 + 0.4 * st.e);
      const cover = 0.075 * st.v * (0.35 + 1.1 * st.e) * (0.4 + 1.2 * fbm(px, pz, 11, SEED + 21)) * (0.3 + 0.7 * drift(px, pz, st.e, st.c, st.rim));
      if (u > (cover * cStep * cStep) / (Math.PI * R * R)) continue;
      if (!inSlab(px, pz, 0.2) || taken(occ, px, pz, R) > 0.12) continue;
      if (keepOff?.(px, pz, R, false)) continue;
      const rv = R * (0.72 + 0.2 * rand());
      const y0 = heightAt(px, pz);
      heath.push(px, y0 + rv * 0.12, pz, rand() * 6.283 + 8 * KIND.CUSHION, R * (1.05 + 0.1 * rand()), R * (0.95 + 0.1 * rand()), rv, plantColour(KIND.CUSHION, rand(), rand() * 2 - 1));
      shrubs.push(px, pz, R * 1.05, rv * 1.12, KIND.CUSHION, hash2(Math.round(px * 16), Math.round(pz * 16), SEED + 61), st.d, st.steep);
      mark(occ, px, pz, R);
      counts.cushions++;
    }
  }

  // ---- mats of pigface and bower spinach on the edge's lip, and trailing over it
  const mStep = 1.0;
  const mL = lattice(mStep);
  for (let j = mL[1]; j <= mL[3]; j++) {
    for (let i = mL[0]; i <= mL[2]; i++) {
      at(i, j, LAYER.MAT);
      const x = i * mStep;
      const z = j * mStep;
      const px = x + (rand() - 0.5) * mStep;
      const pz = z + (rand() - 0.5) * mStep;
      const u = rand();
      if (!sampleAt(g, g.top, px, pz)) continue;
      const d = brinkAt(g, px, pz);
      if (d > 7) continue;
      const st = site(px, pz)!;
      const patch = ramp(0.38, 0.62, fbm(px, pz, 9, SEED + 31));
      const lip = ramp(0, 0.6, d) * (1 - ramp(st.margin + 1.2, st.margin + 4.5, d));
      const cover = 0.6 * patch * lip;
      const R = 0.35 + 0.6 * rand();
      if (u > (cover * mStep * mStep) / (Math.PI * R * R)) continue;
      if (!inSlab(px, pz, 0.2) || taken(occ, px, pz, R) > 0.45) continue;
      if (keepOff?.(px, pz, R * 0.8, true)) continue;
      const kindT = rand();
      const n = 1 + Math.floor(rand() * 2.5);
      for (let k = 0; k < n; k++) {
        const ax = px + (rand() - 0.5) * R;
        const az = pz + (rand() - 0.5) * R;
        const rv = 0.09 + 0.1 * rand();
        heath.push(ax, heightAt(ax, az) - rv * 0.25, az, rand() * 6.283 + 8 * KIND.MAT, R * (0.6 + 0.3 * rand()), R * (0.45 + 0.25 * rand()), rv, plantColour(KIND.MAT, kindT, rand() * 2 - 1));
      }
      mark(occ, px, pz, R * 0.8);
      counts.mats++;
    }
  }

  // ---- tussocks fill what is left
  const tStep = 0.55;
  const tL = lattice(tStep);
  for (let j = tL[1]; j <= tL[3]; j++) {
    for (let i = tL[0]; i <= tL[2]; i++) {
      at(i, j, LAYER.TUSSOCK);
      const x = i * tStep;
      const z = j * tStep;
      const px = x + (rand() - 0.5) * tStep;
      const pz = z + (rand() - 0.5) * tStep;
      const u = rand();
      const st = site(px, pz);
      if (!st) continue;
      const cl = clear(px, pz);
      if (cl <= 0) continue;
      const comm = fbm(px, pz, 42, SEED + 11) * 0.7 + fbm(px, pz, 13, SEED + 12) * 0.3;
      // grass to the brink where the slip has not taken the edge, and in the shrubs' gaps
      const v = Math.max(st.v, 0.55 * ramp(st.margin * 0.6, st.margin * 0.6 + 0.8, st.d) * ramp(0.006, 0.017, Math.abs(fbm(px, pz, 31, SEED + 5) - 0.5)));
      // (between the drifts the ground is mostly bare soil with grass in patches, barer toward the brink)
      const open = 1 - drift(px, pz, st.e, st.c, st.rim);
      // (the closed heath: inland the open between the drifts is grass more than soil, the soil's patches a third
      // as many and the grass in them at 0.7 of a drift's, not 0.35; at the brink as before)
      const inl = st.c * (1 - st.e);
      const bareSoil = open * ramp(0.4, 0.62, fbm(px, pz, 7, SEED + 85)) * (0.55 + 0.45 * st.e) * (1 - 0.65 * inl);
      const cover = v * (0.6 + 0.45 * (1 - ramp(0.3, 0.7, comm)) + 0.3 * st.steep + 0.2 * st.e) * (0.7 + fbm(px, pz, 5, SEED + 23)) * (1 - 0.9 * bareSoil) * (0.35 + 0.35 * inl + (0.65 - 0.35 * inl) * (1 - open));
      const h = (0.4 + 0.4 * rand() * (1 - 0.35 * st.e)) * (cl < 1 ? 0.75 : 1);
      const R = 0.2 + 0.12 * rand();
      if (u > (cover * tStep * tStep) / (Math.PI * R * R)) continue;
      if (!inSlab(px, pz, 0.2) || taken(occ, px, pz, R) > 0.0) continue;
      if (keepOff?.(px, pz, R, true)) continue;
      const dead = Math.min(7, Math.floor((0.06 + 0.35 * rand() * rand() + 0.15 * st.e) * 8));
      tufts.push(px, heightAt(px, pz), pz, rand() * 6.283 + 8 * dead, h, h * (0.55 + 0.35 * rand()), 0.06 + 0.1 * st.e, plantColour(KIND.TUSSOCK, rand() * 0.6, rand() * 2 - 1));
      mark(occ, px, pz, R * 0.85);
      counts.tussocks++;
    }
  }

  // ---- drapes: where the lip's mats reach the brink and the face below is steep, a chain of flat lobes down it
  drapes(g, edge, at, rand, counts, inSlab);

  // ---- the slump at the cliff's foot
  slumpAt(g, slump, edge, at, rand, counts, seaLevel, windYaw, inSlab, sites);

  return { ground: g, heath: heath.done(), edge: edge.done(), slump: slump.done(), tufts: tufts.done(), shrubs: shrubs.done(), counts, ms: performance.now() - t0 };
}

/** One shrub as a few half-buried lobes: low on the windward side, high on the leeward, the whole elongated
 *  downwind, so it is a wind-shorn wedge with a lumpy top and a broken outline. */
export function addShrub(out: Records, px: number, pz: number, R: number, H: number, kind: number, windYaw: number, heightAt: (x: number, z: number) => number, rand: () => number): void {
  const n = Math.max(2, Math.min(6, Math.round(1.3 + R * 2.4 + rand())));
  const cw = Math.cos(windYaw);
  const sw = Math.sin(windYaw);
  const tint = rand();
  const tone = rand() * 2 - 1;
  for (let k = 0; k < n; k++) {
    const a = rand() * Math.PI * 2;
    const r = k === 0 ? 0 : R * 0.58 * Math.sqrt(rand());
    const along = Math.cos(a) * r * 1.25;
    const across = Math.sin(a) * r * 0.85;
    const x = px + along * cw - across * sw;
    const z = pz + along * sw + across * cw;
    const s = Math.max(-1, Math.min(1, along / (R * 0.75)));
    const hT = H * (0.6 + 0.4 * (s + 1) * 0.5) * (0.86 + 0.28 * rand());
    const rh = R * (0.46 + 0.26 * rand()) * (k === 0 ? 1.15 : 1);
    const rv = Math.max(hT * 0.58, (hT + 0.12) / 2);
    const y = heightAt(x, z) + hT - rv;
    const yaw = (((windYaw + (rand() - 0.5) * 0.9) % 6.283) + 6.283) % 6.283;
    out.push(x, y, z, yaw + 8 * kind, rh * 1.12, rh * 0.9, rv, plantColour(kind, Math.min(1, tint + (rand() - 0.5) * 0.3), tone + (rand() - 0.5) * 0.25));
  }
}

/**
 * THE BACK-BEACH SCRUB (?apron=1, November 19, 2026, the cliff lane: docs/photography-run/islands/
 * australia-cliff-2026-11-19/SHAPE.md section 4 and shape-targets.json `green_apron`; PATCH-GREEN.md). His cover's
 * lower right is low scrub and tussock, 0 to 3 m tall (median about 0.9 m), on the beach-level ground at the foot of
 * the headland under his lookout, 125 to 150 m out from his eye; his phone frame IMG_8260 shows it running from under
 * the lookout over the back of the beach to wall A's foot. No layer above plants it (the top needs ground over 8 m,
 * the slump 14 m of wall over it), so the island drew bare sand there.
 *
 * Where (round two, from his full-size frames: SHAPE-FULLRES.md section 6, shape-fullres/green-apron-fullres.json):
 * inside APRON, the measured 0.5 contour of plant pixels on the island's ground (DSC_9082's lower right through his
 * cover's camera), wall A's stations s 295.6 to 339.3, o up to 32.7 m. Where the contour runs behind the island's
 * foot (to 7.6 m behind it: the island's wall stands too far out there) it is held at the foot + 1.5 m, and the
 * outline closes along that line. On ground from sea + 2.5 m to about 10 m and under about 30 degrees. The sward
 * closes within 3 m of the outline, its edge warped by noise of about 6 m so it is ragged, never ruled, and single
 * tussocks spill onto the sand in the sun up to SPILL m beyond it (his edge), each on its own floor. Sand patches of about 7 m open in it, more of them
 * further from his eye (his plant share falls from 1.0 at 110 to 120 m to 0.65 at 140 to 150 m): APRON_OPEN.
 *
 * What: tussocks of Poa and low shrubs of the heath's own species (heath/species.ts), as the kit grows the clifftop's:
 * records of APRON_STRIDE floats (x, z, width, height, species: an index of APRON_SPECIES, hue and value -1..1 as the
 * kit's PlantRecord takes them, and a share 0..1 of how far in it stands). Grass at the fringe and in the open, scrub
 * in drifts from 7 m in, and in the wall's lee from a metre or two (his cover and his full-size DSC_9082: grass in the
 * sun, a closed dark mass of scrub in the wall's shadow), a few silver cushion bushes among it. The tone from his
 * pixels: dark grey-green and olive, not the slump's teal (hue below 0 greyer, value below 0 darker); the grass his lit
 * straw-green (BEACH_POA). 0.3 to 1.6 m tall, lowest at the seaward fringe, median about 0.8.
 *
 * Shade: the kit's leaves do not take the island's shadow map, so each plant's top is tested against the sun over the
 * ground (ApronOptions.sun) and one in the cliff's shadow is given its shaded species (species.ts shaded). heath/kit.ts
 * grows the records as their own plants (mountApron), so the clifftop's are drawn exactly as with the switch off.
 */
export const APRON: [number, number][] = [
  [256.6, -136.3], [255.6, -133.3], [254.6, -130.3], [251.6, -129.3], [249.6, -127.3], [247.6, -125.3],
  [246.6, -122.3], [245.6, -119.3], [244.6, -116.3], [244.4, -112.3], [243.3, -110.3], [241.4, -108.3],
  [242.1, -108.3], [244.3, -108.3], [244.6, -104.3], [244.6, -100.3], [242.6, -98.3], [242.3, -94.3], [239.6, -93.1],
  [236.8, -92.3], [233.6, -91.4], [231.2, -92.3], [228.4, -94.3], [225.6, -96.0], [223.6, -97.6], [222.5, -100.3],
  [220.7, -102.3], [218.9, -104.3], [217.6, -106.8], [215.6, -108.7], [213.6, -111.7], [213.2, -113.7],
  [214.8, -114.3], [216.5, -114.7], [218.2, -115.5], [220.0, -116.3], [221.9, -117.1], [223.6, -118.3],
  [226.3, -117.4], [228.4, -117.8], [227.9, -122.3], [229.0, -123.6], [230.3, -124.6], [231.4, -125.6],
  [232.4, -126.7], [233.6, -127.5], [234.6, -128.5], [235.7, -129.5], [236.8, -130.2], [238.1, -131.0],
  [240.0, -130.6], [241.7, -130.9], [242.8, -132.2], [244.6, -132.6], [247.6, -131.4], [246.4, -136.2],
  [247.8, -137.2], [248.9, -138.5], [253.6, -135.3], [255.2, -135.7], [256.0, -136.8], [256.3, -136.7]
];
export const APRON_SPECIES = ['beach-poa', 'beard-heath', 'manuka', 'daisy-bush', 'dead', 'cushion',
  'beach-poa-shade', 'beard-heath-shade', 'manuka-shade', 'daisy-bush-shade', 'dead-shade', 'cushion-shade'] as const;
/** a plant of APRON_SPECIES index i in the cliff's shadow is index i + APRON_SHADE (species.ts shaded) */
export const APRON_SHADE = 6;
export const APRON_STRIDE = 8;
/** his eye (arrival.ts VANTAGE): the sand patches are graded by the distance from it */
const HIS_EYE: [number, number] = [361.55, -116.76];
/** the share of the inside left as sand patches, by metres from his eye (his plant share by distance, inside the
 *  0.5 contour: near 1.0 at 110 to 120 m, 0.65 at 140 to 150 m counting the edge's spill) */
export const APRON_OPEN: { d: number[]; share: number[] } = { d: [115, 125, 135, 145, 155], share: [0.06, 0.1, 0.16, 0.24, 0.3] };
/** metres beyond the outline the edge's tussocks spill onto the sand */
const SPILL = 1.5;

/** Inside a polygon (even-odd), and the distance to its outline (metres). */
function polyDist(poly: [number, number][], x: number, z: number): { inside: boolean; d: number } {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const ex = xj - xi, ez = zj - zi;
    const t = Math.max(0, Math.min(1, ((x - xi) * ex + (z - zi) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - xi - ex * t, z - zi - ez * t));
  }
  return { inside, d: best };
}

export interface ApronOptions {
  /** the share of the shrubs and tussocks kept, 0..1 (lab: ?apronKeep=) */
  keep?: number;
  /** unit vector towards the sun in the island's frame (x east, y up, z south): a plant whose top is in the ground's
   *  shadow (the cliff's, on the beach) is given its shaded species (APRON_SHADE). Absent: none is. */
  sun?: [number, number, number];
}

/** The back-beach scrub's records (above), on the heightfield's ground. */
export function growApron(g: Ground, seaLevel: number, keepOff: KeepOff | null = null, opts: ApronOptions = {}): { data: Float32Array; count: number; shrubs: number; tufts: number; shaded: number; ms: number } {
  const t0 = performance.now();
  const { hf } = g;
  const keep = Number.isFinite(opts.keep) ? Math.min(1, Math.max(0, opts.keep!)) : 1;
  const out = new Records(APRON_STRIDE, 4096);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of APRON) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x0 -= SPILL; z0 -= SPILL; x1 += SPILL; z1 += SPILL;
  // the sand patches' noise, its quantiles over the inside, so a share of it can be opened where asked (APRON_OPEN)
  const patchAt = (x: number, z: number) => fbm(x + 37, z - 11, 7.5, SEED + 303);
  const qs: number[] = [];
  for (let z = z0; z <= z1; z += 1.5) for (let x = x0; x <= x1; x += 1.5) if (polyDist(APRON, x, z).inside) qs.push(patchAt(x, z));
  qs.sort((a, b) => a - b);
  const quantile = (f: number) => qs.length ? qs[Math.min(qs.length - 1, Math.max(0, Math.round(f * (qs.length - 1))))] : 1;
  const openAt = (x: number, z: number): number => {
    const d = Math.hypot(x - HIS_EYE[0], z - HIS_EYE[1]);
    const { d: D, share: F } = APRON_OPEN;
    let f = F[0];
    for (let k = 1; k < D.length; k++) if (d > D[k - 1]) f = F[k - 1] + (F[k] - F[k - 1]) * Math.min(1, (d - D[k - 1]) / (D[k] - D[k - 1]));
    const t = quantile(1 - f);
    return ramp(t - 0.015, t + 0.015, patchAt(x, z));
  };
  const occ = occupancy([x0, z0, x1, z1], 0.25);
  // THE CLIFF'S SHADOW: a plant's top (0.7 of its height) marched towards the sun over the ground, 0.5 m steps
  // growing with the distance, out to 400 m; under the ground anywhere on the way, it is in shadow. The edge is
  // softened over a metre of the march's own noise, as the island's shadow map draws the sand's (a texel is metres).
  const sun = opts.sun;
  const inShadow = (x: number, y: number, z: number, jit: number): boolean => {
    if (!sun || sun[1] <= 0.01) return false;
    for (let t = 0.6 + jit; t < 400; t += Math.max(0.5, t * 0.012)) {
      const px = x + sun[0] * t, pz = z + sun[2] * t, py = y + sun[1] * t;
      const h = hf.heightAt(px, pz);
      if (Number.isFinite(h) && h > py) return true;
      if (py > 80) return false;
    }
    return false;
  };
  let shaded = 0;
  /** how much grows at (x, z), 0..1, and how far in it stands (0 at the outline, 1 from 7 m in) */
  const where = (x: number, z: number): { v: number; inner: number; deep: number; lee: number; open: number; spill: boolean } | null => {
    const p = polyDist(APRON, x, z);
    if (!p.inside && p.d > SPILL) return null;
    const y = hf.heightAt(x, z);
    const s = sampleAt(g, g.slope, x, z);
    const ground = ramp(seaLevel + 2.1, seaLevel + 2.9, y) * (1 - ramp(9.5, 11.5, y)) * (1 - ramp(24, 32, s));
    // the sward closes within 3 m of the outline, the edge warped by noise of about 6 and 2 m so it is ragged (his
    // edge: dense grass to within a metre or two, then single tussocks onto the sand); `deep` brings the shrubs in
    // from 7 to 16 m (his lit fringe is grass), and the tussocks grow wider with it until they close (his shaded
    // scrub is a closed dark mass, DSC_9082)
    const warp = (fbm(x, z, 6, SEED + 301) - 0.5) * 6 + (fbm(x, z, 2.2, SEED + 302) - 0.5) * 2.5;
    // beyond the outline: single tussocks spilling onto the sand, fewer further out
    if (!p.inside) return { v: 0.12 * ground * (1 - ramp(0, SPILL, p.d + 0.4 * warp)), inner: 0, deep: 0, lee: 0, open: 0, spill: true };
    const inner = ramp(-0.5, 3, p.d + warp);
    const deep = ramp(7, 16, p.d + 1.5 * warp);
    // the sand between: patches of about 7 m, their share by the distance from his eye (APRON_OPEN)
    const open = openAt(x, z);
    return { v: inner * ground * (1 - 0.95 * open), inner, deep, lee: ramp(1, 6, p.d + warp), open, spill: false };
  };
  let shrubs = 0, tufts = 0;
  // ---- shrubs, in drifts inside: a jittered 1.1 m lattice
  const sStep = 1.1;
  for (let j = Math.floor(z0 / sStep); j <= Math.ceil(z1 / sStep); j++) {
    for (let i = Math.floor(x0 / sStep); i <= Math.ceil(x1 / sStep); i++) {
      const r = (k: number) => hash2(i, j, SEED + 310 + k);
      const px = (i + r(0) - 0.5) * sStep, pz = (j + r(1) - 0.5) * sStep;
      const w = where(px, pz);
      if (!w || w.spill || w.v <= 0.01) continue;
      // drifts: scrub where the slow noise is high, more of it further in (the fringe is grass); the cover high, as
      // from his spot the kit's budget thins the small grass first and the shrubs' far cards are what close the mass
      // (in the wall's lee, the scrub comes out to within a metre or two of the edge: his cover's lower right is grass
      // in the sun and a closed dark mass of scrub in the wall's shadow, DSC_9082 the same; the lee is tested as the
      // wall's shadow at the ground)
      const lee = inShadow(px, hf.heightAt(px, pz) + 0.3, pz, 1.5 * r(11));
      const deep = lee ? Math.max(w.deep, w.lee) : w.deep;
      const drift = ramp(0.15, 0.35, fbm(px, pz, 16, SEED + 311) * 0.75 + fbm(px, pz, 5, SEED + 312) * 0.25) * deep;
      const W = 0.75 + 0.75 * r(2) * r(3) + 0.2 * drift;
      const cover = 3.0 * w.v * drift;
      if (r(4) > Math.min(0.97, (cover * sStep * sStep) / (Math.PI * (W / 2) ** 2 * 0.85)) || r(5) > keep) continue;
      if (taken(occ, px, pz, W / 2) > 0.45) continue;
      if (keepOff?.(px, pz, W / 2, false)) continue;
      // manuka (dark grey-green) the most, beard-heath made darker and greyer, a few daisy-bush (grey, made olive)
      // and dead crowns (his IMG_8260: the scrub under the lookout reads dark grey-green with paler grey among it), and
      // a few silver cushion bushes (his full-size DSC_9082 has one in the lit green near the fringe)
      const u = r(6);
      const sp = u < 0.3 ? 1 : u < 0.73 ? 2 : u < 0.92 ? 3 : u < 0.95 ? 5 : 4;
      const H = Math.min(1.6, Math.max(0.4, W * (0.38 + 0.22 * r(7)) * (0.55 + 0.55 * deep)));
      const hue = sp === 3 ? 0.55 + 0.3 * r(8) : sp === 5 ? -0.1 + 0.2 * r(8) : -0.55 + 0.35 * r(8);
      const value = sp === 5 ? -0.3 + 0.3 * r(9) : -0.85 + 0.45 * r(9);
      const dark = inShadow(px, hf.heightAt(px, pz) + 0.7 * H, pz, 1.5 * r(10));
      if (dark) shaded++;
      out.push(px, pz, W, H, dark ? sp + APRON_SHADE : sp, hue, value, deep);
      mark(occ, px, pz, W * 0.42);
      shrubs++;
    }
  }
  // ---- tussocks of Poa fill: the fringe and the open between drifts, thinning onto the sand
  const tStep = 0.5;
  for (let j = Math.floor(z0 / tStep); j <= Math.ceil(z1 / tStep); j++) {
    for (let i = Math.floor(x0 / tStep); i <= Math.ceil(x1 / tStep); i++) {
      const r = (k: number) => hash2(i, j, SEED + 320 + k);
      const px = (i + r(0) - 0.5) * tStep, pz = (j + r(1) - 0.5) * tStep;
      const w = where(px, pz);
      if (!w || w.v <= 0.01) continue;
      // (round two: smaller, lower and closer, so from his spot the sward is a mass over its floor, not tufts on sand;
      // the spill's single tussocks larger)
      const W = w.spill ? 0.4 + 0.25 * r(2) : (0.38 + 0.25 * r(2)) * (1 + 0.6 * w.deep);
      const cover = 2.8 * w.v * (0.75 + 0.5 * fbm(px, pz, 4, SEED + 321));
      if (r(3) > Math.min(0.97, (cover * tStep * tStep) / (Math.PI * (W / 2) ** 2)) || r(4) > keep) continue;
      if (taken(occ, px, pz, W / 2) > 0.6) continue;
      if (keepOff?.(px, pz, W / 2, true)) continue;
      const H = w.spill ? 0.35 + 0.2 * r(5) : Math.min(0.75, Math.max(0.22, (0.28 + 0.22 * r(5)) * (0.8 + 0.5 * w.deep)));
      const dark = inShadow(px, hf.heightAt(px, pz) + 0.7 * H, pz, 1.5 * r(8));
      // (no spill in the cliff's shadow: his shaded edge is the dark mass's own, clean on the sand; there a lone
      // tussock drew as a few dark blades on the shaded sand)
      if (w.spill && dark) continue;
      if (dark) shaded++;
      // (the last float: how far in, or -1 for the spill's tussocks on the sand)
      out.push(px, pz, W, H, dark ? APRON_SHADE : 0, 0.3 + 0.2 * r(6), -0.05 + 0.2 * r(7), w.spill ? -1 : w.deep);
      mark(occ, px, pz, W * 0.4);
      tufts++;
    }
  }
  const done = out.done();
  return { data: done.data, count: done.count, shrubs, tufts, shaded, ms: performance.now() - t0 };
}

type At = (i: number, j: number, layer: number) => void;

function drapes(g: Ground, edge: Records, at: At, rand: () => number, counts: Record<string, number>, inSlab: (x: number, z: number, m: number) => boolean): void {
  const { hf, cell, top, brink } = g;
  const { nx, nz, y } = hf;
  for (let j = 2; j < nz - 2; j++) {
    for (let i = 2; i < nx - 2; i++) {
      // a brink sample: on the top, next to one off it; one in about every metre and a half of brink
      const k = j * nx + i;
      if (!top[k] || brink[k] > cell * 0.6) continue;
      if (hash2(i, j, SEED + 71) > 0.3) continue;
      at(i, j, LAYER.DRAPE);
      const x = i * cell - hf.width / 2;
      const z = j * cell - hf.depth / 2;
      const patch = ramp(0.34, 0.58, fbm(x, z, 9, SEED + 31));
      const slip = fbm(x, z, 15, SEED + 3);
      if (rand() > patch * (1 - ramp(0.52, 0.72, slip))) continue;
      // outward: down the ground's steepest fall, read over a metre either side
      const gx = y[k + 2] - y[k - 2];
      const gz = y[k + 2 * nx] - y[k - 2 * nx];
      const gl = Math.hypot(gx, gz);
      if (gl < 1e-3) continue;
      const ox = -gx / gl;
      const oz = -gz / gl;
      const y0 = y[k];
      // the face: step outward until the ground has dropped by 0.4 m, and it must keep dropping (a wall below)
      let fx = x;
      let fz = z;
      let found = false;
      for (let s = 0.05; s < 2.5; s += 0.05) {
        if (hf.heightAt(x + ox * s, z + oz * s) < y0 - 0.4) { fx = x + ox * (s - 0.05); fz = z + oz * (s - 0.05); found = true; break; }
      }
      if (!found || hf.heightAt(fx + ox * 2, fz + oz * 2) > y0 - 2.5 || !inSlab(fx, fz, 1)) continue;
      const yaw = (Math.atan2(oz, ox) + 6.283) % 6.283;
      // a mat that has grown out over the lip and hangs down the face: thin, wide, overlapping its neighbours
      const len = 0.7 + 1.3 * rand();
      const wide = 0.5 + 0.5 * rand();
      const kindT = rand();
      const n = Math.max(1, Math.round(len / 0.7));
      for (let q = 0; q < n; q++) {
        const t = (q + 0.5) / n;
        const cy = y0 + 0.08 - t * len;
        // hang from the face as it is at this height: step out until the ground is below the lobe
        let s = 0;
        while (s < 3 && hf.heightAt(fx + ox * s, fz + oz * s) > cy) s += 0.05;
        const lateral = (rand() - 0.5) * 0.25;
        edge.push(fx + ox * (s + 0.02) - oz * lateral, cy, fz + oz * (s + 0.02) + ox * lateral, yaw + 8 * KIND.MAT, 0.09 + 0.04 * rand(), wide * (1 - 0.35 * t), (len / n) * 0.75 + 0.1, plantColour(KIND.MAT, kindT, rand() * 2 - 1));
      }
      // and the mat on the lip it grows from
      edge.push(x + ox * 0.15, y0 - 0.03, z + oz * 0.15, yaw + 8 * KIND.MAT, 0.55, wide * 1.15, 0.11, plantColour(KIND.MAT, kindT, 0));
      counts.drapes++;
    }
  }
}

function slumpAt(g: Ground, slump: Records, edge: Records, at: At, rand: () => number, counts: Record<string, number>, seaLevel: number, windYaw: number, inSlab: (x: number, z: number, m: number) => boolean, sites: SlumpSite[]): void {
  const { hf, cell, top, above, slope } = g;
  const { nx, nz, y } = hf;
  // where the wall above is tall and the ground at its foot is dry and not too steep: the talus and the beach's back
  const step = Math.max(1, Math.round(1.1 / cell));
  for (let j = 0; j < nz; j += step) {
    for (let i = 0; i < nx; i += step) {
      at(i, j, LAYER.SLUMP);
      const jj = Math.min(nz - 1, j + Math.floor(rand() * step));
      const ii = Math.min(nx - 1, i + Math.floor(rand() * step));
      const k = jj * nx + ii;
      if (top[k]) continue;
      const h = y[k];
      if (h < seaLevel + 1.4 || h > 22) continue;
      if (slope[k] > 62) continue;
      const wall = above[k] - h;
      if (wall < 14) continue;
      const x = ii * cell - hf.width / 2;
      const z = jj * cell - hf.depth / 2;
      if (!inSlab(x, z, 2)) continue;
      // patches along the foot: thick in places (photographs 10 and 14), none in others, and thickest where his
      // cover has it
      let site = 0;
      for (const st of sites) site = Math.max(site, 1 - ramp(st.radius * 0.6, st.radius, Math.hypot(x - st.x, z - st.z)));
      const patch = Math.max(ramp(0.42, 0.66, fbm(x, z, 26, SEED + 61)) * (0.55 + 0.45 * fbm(x, z, 7, SEED + 62)), site * (0.85 + 0.15 * fbm(x, z, 5, SEED + 63)));
      // nearer the wall, thicker: the share of the 6 m window that is wall above this ground
      const close = ramp(14, 30, wall);
      if (rand() > patch * (0.35 + 0.65 * close)) continue;
      const R = (0.7 + 1.3 * rand() * (0.5 + 0.5 * close)) * (1 + 0.6 * site);
      // rounded, about as tall as wide: a talus of thicket, not a stand of spires
      const H = Math.min(4.5, R * (0.7 + 0.45 * rand()) * (0.8 + 0.35 * close));
      addShrub(slump, x, z, R, H, KIND.SLUMP, windYaw, hf.heightAt, rand);
      counts.slump++;
      // where it is thickest, the green climbs the wall behind it as a curtain (the cover's lower right)
      if ((patch > 0.62 && close > 0.6 && rand() < 0.35) || (site > 0.3 && rand() < 0.6)) {
        // the wall's direction: up the steepest rise
        const gx = hf.heightAt(x + 1.5, z) - hf.heightAt(x - 1.5, z);
        const gz = hf.heightAt(x, z + 1.5) - hf.heightAt(x, z - 1.5);
        const gl = Math.hypot(gx, gz);
        if (gl < 1e-3) continue;
        const ix = gx / gl;
        const iz = gz / gl;
        // the wall's foot: step in until the ground rises by 2 m
        let wx = x;
        let wz = z;
        let hit = false;
        for (let s = 0.2; s < 8; s += 0.2) {
          if (hf.heightAt(x + ix * s, z + iz * s) > h + 2) { wx = x + ix * (s - 0.3); wz = z + iz * (s - 0.3); hit = true; break; }
        }
        if (!hit) continue;
        // its top a slow wave along the wall, so the curtain is one mantle with a ragged upper edge, not columns
        const wave = fbm(wx, wz, 9, SEED + 64);
        const tall = (2 + 6 * wave * close) * (1 + 0.8 * site);
        const yaw = (Math.atan2(-iz, -ix) + 6.283) % 6.283;
        const n = Math.max(1, Math.round(tall / 0.9));
        const kt = rand();
        for (let q = 0; q < n; q++) {
          const t = (q + 0.5) / n;
          edge.push(wx - ix * 0.45, h + 0.6 + t * tall, wz - iz * 0.45, yaw + 8 * KIND.SLUMP, 0.55 + 0.25 * rand(), (1.5 + 1.1 * rand()) * (1 - 0.35 * t), 0.85 + 0.35 * rand(), plantColour(KIND.SLUMP, kt, rand() * 2 - 1));
        }
        counts.curtain++;
      }
    }
  }
}
