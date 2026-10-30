// Wyoming island, the bend's bar: where its stones stand, worked out on the CPU with the shader's own numbers (bar.ts
// barCobbles and layer), for cobbles.ts to stand them up. In a worker (cobbles.worker.ts), so it imports nothing that
// draws: the lattices from bar-lattice.ts, the lattice's type from creek.ts.
import { BAR, COBBLE, LARGE, PEBBLE, type Lat } from './bar-lattice';
import type { Lattice } from './creek';

/** The tiles (metres) and how far past the farthest stone's reach they are worked out ahead of the eye. */
export const TILE = 4;
/** A stone is drawn where the painted bar's weight is at least this. */
export const BAR_MIN = 0.5;
/** The lattices drawn as stones (bar.ts), in its order: the pebbles' (set 0) and the cobbles' and large cobbles' (set 1). */
export const SOLID: { lat: Lat; kind: 'peb' | 'cob' | 'large' }[] = [
  { lat: PEBBLE[0], kind: 'peb' },
  { lat: PEBBLE[1], kind: 'peb' },
  { lat: COBBLE[0], kind: 'cob' },
  { lat: COBBLE[1], kind: 'cob' },
  { lat: LARGE, kind: 'large' },
];
/** A stone's record: 5 vec4 (see `stone` below). */
export const STRIDE = 20;
/** A stone's outline over its painted ellipse's (which has a soft edge a twentieth of its radius wide). */
const OUTLINE = 1.05;
/** A stone with its centre under a later lattice's stone (coveredAt) stands this share of its height; one overlapping
 *  it less, more, to whole where they no longer overlap. */
const COVERED = 0.4;
/** The largest stone's radius in each set (m): the pebbles', the cobbles' and large cobbles'. */
export const R_SET = [Math.max(...PEBBLE.map((l) => l.r[1] * l.cell)) * OUTLINE, Math.max(...COBBLE.map((l) => l.r[1] * l.cell), LARGE.r[1] * LARGE.cell) * OUTLINE];

const f = Math.fround;
const fr = (x: number): number => f(x - Math.floor(x));
/** creek.ts `hash` in single precision, as the GPU has it. */
function hash(cx: number, cy: number, ox: number, oy: number, out: Float64Array, o: number): void {
  const px = f(f(cx - Math.floor(cx / 1024) * 1024) + f(ox));
  const py = f(f(cy - Math.floor(cy / 1024) * 1024) + f(oy));
  const a = fr(f(px * f(0.1031)));
  const b = fr(f(py * f(0.103)));
  const c = fr(f(px * f(0.0973)));
  const k = f(33.33);
  const d = f(f(f(a * f(b + k)) + f(b * f(c + k))) + f(c * f(a + k)));
  const qx = f(a + d), qy = f(b + d), qz = f(c + d);
  out[o] = fr(f(f(qx + qy) * qz));
  out[o + 1] = fr(f(f(qx + qz) * qy));
}
const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** What the bar's paint reads (bar.ts barCobbles), as data. */
export interface CobbleSource {
  lat: Lattice;
  /** bar.png with the shore's heights filled in (bend.ts), 1 cm a level, 255 off the bar */
  hand: Uint8Array;
  /** the place's masks A (sage, grass, gravel, tracks) and B (wet, willow, meadow, 0 on the shore's cells), RGBA */
  a: Uint8Array;
  /** the breakup (ground.ts noiseTexture): 512 square, RGBA */
  noise: Uint8Array;
  /** the bar's middle (east, north): the lattices' origin */
  centre: [number, number];
  /** the slab's mesh heights (creek.ts latticeMesh, 1 m: vertex (i north, j east) at j * nx + i) over `rect` */
  slab: { heights: Float32Array; rect: { west: number; south: number; east: number; north: number } };
  /** the water's surface and the bed under it (1 m sheets), to leave the stones under the water painted */
  water: { surface: { data: Float32Array; width: number; height: number; rect: { west: number; south: number }; cell: number }; channel: { data: Float32Array } } | null;
  e0: number;
  n0: number;
}

const NS = 512;
/** The breakup at (u, v), level 0, repeat, bilinear: its four channels into out[0..3]. */
function noiseAt(d: Uint8Array, u: number, v: number, out: Float64Array): void {
  const x = u * NS - 0.5, y = v * NS - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  const i0 = ((x0 % NS) + NS) % NS, j0 = ((y0 % NS) + NS) % NS, i1 = (i0 + 1) % NS, j1 = (j0 + 1) % NS;
  const k00 = (j0 * NS + i0) * 4, k10 = (j0 * NS + i1) * 4, k01 = (j1 * NS + i0) * 4, k11 = (j1 * NS + i1) * 4;
  for (let c = 0; c < 4; c++) {
    const top = d[k00 + c] + (d[k10 + c] - d[k00 + c]) * tx;
    const bot = d[k01 + c] + (d[k11 + c] - d[k01 + c]) * tx;
    out[c] = (top + (bot - top) * ty) / 255;
  }
}

/** The fields the paint lays its stones by, at one place. */
interface Field {
  /** the paint's weight over the ground's colour (barW) */
  bar: number;
  /** the height over the water, wobbled (inH) */
  h: number;
  /** the pebbles', the cobbles' and the large cobbles' shares */
  sPeb: number;
  sCob: number;
  sLarge: number;
}

function fieldAt(S: CobbleSource, e: number, n: number, nz: Float64Array, F: Field): void {
  const L = S.lat, W = L.width, Hh = L.height;
  // the lattice's sheets, bilinear between texel centres, clamped (creek.ts latUv)
  const x = Math.min(W - 1, Math.max(0, (n - L.rect_en.south) * 2));
  const y = Math.min(Hh - 1, Math.max(0, (e - L.rect_en.west) * 2));
  const i0 = Math.min(W - 2, Math.floor(x)), j0 = Math.min(Hh - 2, Math.floor(y)), tx = x - i0, ty = y - j0;
  const k00 = j0 * W + i0, k10 = k00 + 1, k01 = k00 + W, k11 = k01 + 1;
  const bil = (d: Uint8Array, s: number, c: number): number => {
    const top = d[k00 * s + c] + (d[k10 * s + c] - d[k00 * s + c]) * tx;
    const bot = d[k01 * s + c] + (d[k11 * s + c] - d[k01 * s + c]) * tx;
    return (top + (bot - top) * ty) / 255;
  };
  const gravel = bil(S.a, 4, 2);
  const hand = bil(S.hand, 1, 0) * 2.55;
  noiseAt(S.noise, e / 3.1 + 0.53, n / 3.1 + 0.29, nz);
  const bar = sstep(0.25, 0.75, gravel + (nz[0] - 0.5) * 0.25);
  noiseAt(S.noise, e / 2.7 + 0.71, n / 2.7 + 0.05, nz);
  const m2r = nz[0], m2g = nz[1], m2b = nz[2];
  noiseAt(S.noise, e / 7.3 + 0.29, n / 7.3 + 0.83, nz);
  const m3r = nz[0], m3g = nz[1], m3a = nz[3];
  noiseAt(S.noise, e / 19 + 0.61, n / 19 + 0.17, nz);
  const m4r = nz[0], m4g = nz[1];
  const edge = hand + (m2b - 0.5) * 0.12 + (m3a - 0.5) * 0.16;
  F.bar = Math.max(bar, (1 - sstep(0.15, 0.4, edge)) * (2.5 >= hand ? 1 : 0));
  const h = hand + (m2r - 0.5) * 0.22 + (m3g - 0.5) * 0.3;
  F.h = h;
  const dry = sstep(0.55, 1.2, h);
  F.sPeb = 1 - dry * 0.7 - sstep(0.55, 0.85, m2g * 0.6 + m4r * 0.4) * 0.15;
  F.sCob = 1.05 - sstep(0.3, 1.0, h) * 0.9 + (m3r - 0.5) * 0.3;
  F.sLarge = 0.55 - sstep(0.15, 0.8, h) * 0.5 + (m4g - 0.5) * 0.3;
}

/** How far a stone of lattice `li` at q (east, north from the bar's middle; radius rOwn) is from under the stones of
 *  the later lattices (bar.ts draws them in SOLID's order, each over the last), those standing where it is (their share
 *  by the fields at q): its centre's distance outside their rim in shares of 0.8 of its radius; under 0, its centre
 *  lies under one, over 1 it is clear of them. */
function coveredAt(qx: number, qy: number, li: number, rOwn: number, F: Field, hs: Float64Array): number {
  let least = Infinity;
  for (let lj = li + 1; lj < SOLID.length; lj++) {
    const { lat: o, kind } = SOLID[lj];
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    const gx = (qx * c - qy * s + o.off[0]) / o.cell, gy = (qx * s + qy * c + o.off[1]) / o.cell;
    const ix = Math.floor(gx), iy = Math.floor(gy);
    hash(ix, iy, o.seed, o.seed * 1.7, hs, 0);
    const share = kind === 'peb' ? F.sPeb : kind === 'large' ? F.sLarge : F.sCob;
    if (hs[1] > share) continue;
    hash(ix, iy, o.seed + 37.2, o.seed + 91.7, hs, 2);
    hash(ix, iy, o.seed + 11.3, o.seed + 5.9, hs, 4);
    const r = o.r[0] + (o.r[1] - o.r[0]) * hs[2] * hs[2];
    // (a smaller stone over it, as the paint has it, stands in it: it is not laid low for one)
    if (r * o.cell < rOwn * 0.8) continue;
    const asp = 0.6 + hs[3] * 0.4;
    const dx = gx - ix - ((hs[0] - 0.5) * (1 - r * 2.05) + 0.5), dy = gy - iy - ((hs[1] - 0.5) * (1 - r * 2.05) + 0.5);
    const ang = hs[4] * Math.PI * 2, ax = Math.cos(ang), ay = Math.sin(ang);
    const u = dx * ax + dy * ay, v = (dx * ay - dy * ax) / asp;
    // (its centre's distance outside that one's rim, in shares of 0.8 of its own radius: under 0 within it)
    least = Math.min(least, (Math.sqrt(u * u + v * v) / r - 1) / ((0.8 * rOwn) / (r * o.cell)));
  }
  return least;
}

/** Whether a stone's share reaches its draw anywhere on it (its rim's four points, a radius out each way). */
function partlyThere(S: CobbleSource, e: number, n: number, rad: number, kind: string, draw: number, nz: Float64Array, F: Field): boolean {
  for (const [de, dn] of [[rad, 0], [-rad, 0], [0, rad], [0, -rad]]) {
    fieldAt(S, e + de, n + dn, nz, F);
    const share = kind === 'peb' ? F.sPeb : kind === 'large' ? F.sLarge : F.sCob;
    if (draw <= share && F.bar >= BAR_MIN) return true;
  }
  return false;
}

/** The kinds' albedos (bar.ts BAR.kinds by BAR.steps). */
function kindOf(u: number): number[] {
  let k = 0;
  for (let i = 0; i < BAR.steps.length; i++) if (u >= BAR.steps[i]) k = i + 1;
  return BAR.kinds[k];
}

/** The slab's surface at (east, north): its height and slope east and north (creek.ts latticeMesh's two triangles a
 *  cell, as sage/lattice-ground.ts heightAt). */
function groundOf(S: CobbleSource, e: number, n: number, out: Float64Array): void {
  const sr = S.slab.rect, SH = S.slab.heights;
  const snx = Math.round(sr.north - sr.south) + 1, snz = Math.round(sr.east - sr.west) + 1;
  const fn = n - sr.south, fe = e - sr.west;
  const i = Math.max(0, Math.min(Math.floor(fn), snx - 2)), j = Math.max(0, Math.min(Math.floor(fe), snz - 2));
  const a = Math.min(1, Math.max(0, fn - i)), b = Math.min(1, Math.max(0, fe - j));
  const h00 = SH[j * snx + i], h01 = SH[j * snx + i + 1], h10 = SH[(j + 1) * snx + i], h11 = SH[(j + 1) * snx + i + 1];
  if (a + b <= 1) { out[0] = h00 + (h01 - h00) * a + (h10 - h00) * b; out[2] = h01 - h00; out[1] = h10 - h00; }
  else { out[0] = h11 + (h10 - h11) * (1 - a) + (h01 - h11) * (1 - b); out[2] = h11 - h10; out[1] = h11 - h01; }
}
const gTmp = new Float64Array(3);
export const groundAt = (S: CobbleSource, e: number, n: number): number => {
  groundOf(S, e, n, gTmp);
  return gTmp[0];
};

/** One set of a tile's stones (records of STRIDE floats, the largest first) and its extent. */
export interface TileSet {
  data: Float32Array;
  count: number;
  /** the largest stone's radius, m; the lowest and highest the stones reach (up) */
  rMax: number;
  yLo: number;
  yHi: number;
}
/** Whether any of the tile [e, e + TILE) x [n, n + TILE) is bar enough for a stone (a 0.25 m grid). */
export function tileHasBar(S: CobbleSource, te: number, tn: number): boolean {
  const nz = new Float64Array(4);
  const F: Field = { bar: 0, h: 0, sPeb: 0, sCob: 0, sLarge: 0 };
  for (let y = 0.125; y < TILE; y += 0.25) for (let x = 0.125; x < TILE; x += 0.25) {
    fieldAt(S, te + x, tn + y, nz, F);
    if (F.bar >= BAR_MIN - 0.05) return true;
  }
  return false;
}

/**
 * One set's stones whose centres fall in the tile [e, e + TILE) x [n, n + TILE), the largest first.
 * A record: iA (x, ground, z, turn of the long axis from east toward north), iB (long and short radius, height,
 * profile exponent), iC (the ground's slope east and north, seed, its relief's sizes on screen over FADE_PX), iD
 * (albedo, linear, the bar's gain and wetness in it; the cobbles' share there), iE (lattice, cell x, cell y; the large
 * cobbles' share there).
 */
export function makeSet(S: CobbleSource, set: number, te: number, tn: number, generous: number, pebFade = 1): TileSet {
  const recs: number[][] = [];
  const hs = new Float64Array(6);
  const nz = new Float64Array(4);
  const F: Field = { bar: 0, h: 0, sPeb: 0, sCob: 0, sLarge: 0 };
  const [cE, cN] = S.centre;
  const gs = new Float64Array(3);
  const hs2 = new Float64Array(6);
  let yLo = Infinity, yHi = -Infinity, rMax = 0;
  SOLID.forEach(({ lat: o, kind }, li) => {
    if ((kind === 'peb' ? 0 : 1) !== set) return;
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    // the tile's corners in the lattice's cells
    let gx0 = Infinity, gx1 = -Infinity, gy0 = Infinity, gy1 = -Infinity;
    for (const [de, dn] of [[0, 0], [TILE, 0], [0, TILE], [TILE, TILE]]) {
      const qx = te + de - cE, qy = tn + dn - cN;
      const gx = (qx * c - qy * s + o.off[0]) / o.cell, gy = (qx * s + qy * c + o.off[1]) / o.cell;
      gx0 = Math.min(gx0, gx); gx1 = Math.max(gx1, gx); gy0 = Math.min(gy0, gy); gy1 = Math.max(gy1, gy);
    }
    for (let iy = Math.floor(gy0); iy <= Math.floor(gy1); iy++)
      for (let ix = Math.floor(gx0); ix <= Math.floor(gx1); ix++) {
        // (bar.ts layer: the stone of the cell, its radius skewed to the small, its axis, its centre kept in its cell)
        hash(ix, iy, o.seed, o.seed * 1.7, hs, 0);
        hash(ix, iy, o.seed + 37.2, o.seed + 91.7, hs, 2);
        hash(ix, iy, o.seed + 11.3, o.seed + 5.9, hs, 4);
        const r = o.r[0] + (o.r[1] - o.r[0]) * hs[2] * hs[2];
        const asp = 0.6 + hs[3] * 0.4;
        const cx = (hs[0] - 0.5) * (1 - r * 2.05) + 0.5;
        const cy = (hs[1] - 0.5) * (1 - r * 2.05) + 0.5;
        const vx = (ix + cx) * o.cell - o.off[0], vy = (iy + cy) * o.cell - o.off[1];
        const e = vx * c + vy * s + cE, n = vy * c - vx * s + cN;
        if (e < te || e >= te + TILE || n < tn || n >= tn + TILE) continue;
        fieldAt(S, e, n, nz, F);
        if (F.bar < BAR_MIN) continue;
        const share = kind === 'peb' ? F.sPeb : kind === 'large' ? F.sLarge : F.sCob;
        // (the paint lays each pixel by the share there: a stone near its share's edge is painted in part, cut along
        // the edge; stood up whole wherever any of it is painted, over the cut paint)
        if (hs[1] > share + generous) {
          if (!(hs[1] < share + 0.2 && partlyThere(S, e, n, r * o.cell, kind, hs[1], nz, F))) continue;
          fieldAt(S, e, n, nz, F);
        }
        // under a larger stone drawn over it (a later lattice's, its centre within that one's ellipse): the paint shows
        // its rim beside that one; stood up whole it would stand through it, so it is laid low (COVERED)
        const under = coveredAt(e - cE, n - cN, li, r * o.cell, F, hs2);
        const low = under < 0 ? COVERED : under < 1 ? COVERED + under * (1 - COVERED) : 1;
        // the slab's triangle under it
        groundOf(S, e, n, gs);
        const up = gs[0];
        // (its outline a little wider than the painted one, over the paint's soft edge)
        const rM = r * o.cell * OUTLINE, rm = r * asp * o.cell * OUTLINE;
        // the dome's height as the paint has it (half its radius), each a little more or less
        const k = fr(hs[0] * 7.31 + hs[3] * 3.17 + hs[5] * 5.03);
        const ht = 0.5 * r * o.cell * (0.88 + 0.24 * k) * low;
        // under the water by more than half its height: left to the paint (the river is drawn over it)
        if (S.water) {
          const w = S.water;
          const fi = (n - w.surface.rect.south) / w.surface.cell, fj = (e - w.surface.rect.west) / w.surface.cell;
          if (fi >= 0 && fj >= 0 && fi < w.surface.width - 1 && fj < w.surface.height - 1) {
            const q = Math.round(fj) * w.surface.width + Math.round(fi);
            const lv = w.surface.data[q];
            if (lv - w.channel.data[q] > 0.015 && lv > up + ht * 0.5) continue;
          }
        }
        // its long axis (the lattice's turned back to east and north)
        const ang = hs[4] * Math.PI * 2;
        const ax = Math.cos(ang), ay = Math.sin(ang);
        const turn = Math.atan2(ay * c - ax * s, ax * c + ay * s);
        // its colour: kind, tone, the bar's gain, wet and damp low on the bar (bar.ts layer and barCobbles)
        const dry = sstep(0.55, 1.2, F.h);
        const wet = 1 - sstep(0, BAR.wetTo, F.h);
        const damp = 1 - sstep(BAR.wetTo, BAR.dampTo, F.h);
        const tone = (0.7 + hs[3] * 0.3 + hs[0] * 0.3) * (1 + dry * 0.12);
        const kd = kindOf(hs[5]);
        const g = BAR.gain * (1 + (BAR.damp + (BAR.wet - BAR.damp) * wet - 1) * damp) * tone;
        recs.push([n - S.n0, up, e - S.e0, turn, rM, rm, ht, 2 + 1.3 * fr(k * 9.7 + 0.31), gs[1], gs[2], fr(k * 31.7 + hs[4] * 3.3), kind === 'peb' ? pebFade : 1, kd[0] * g, kd[1] * g, kd[2] * g, F.sCob, li, ix, iy, F.sLarge]);
        yLo = Math.min(yLo, up - ht);
        yHi = Math.max(yHi, up + ht * 1.3);
        rMax = Math.max(rMax, rM);
      }
  });
  recs.sort((a, b) => b[4] - a[4]);
  const data = new Float32Array(recs.length * STRIDE);
  recs.forEach((r, k) => data.set(r, k * STRIDE));
  return { data, count: recs.length, rMax, yLo: Number.isFinite(yLo) ? yLo : 0, yHi: Number.isFinite(yHi) ? yHi : 0 };
}

/**
 * THE PLANTS' SHADE ON THE STONES. The sage lays its shade on the ground as strips drawn over it (sage/), which a
 * stone standing in it stands in front of: in a bush's shade the stones' tops were lit. So the shade is laid again here
 * for the stones, coarser: each shrub's crown swept down the sun's rays from near its foot to its top onto the slab (a
 * capsule of its crown's radius), the share of the sun it stops, on a SHADE_CELL grid over the bar and its shore. A
 * bush's shade on its stones matches the ground's within about a cell at its edge (checked from overhead). Not the
 * trees: laid the same way from trees.bin, their shade fell on sunlit gravel where the trees' own strips (trees/,
 * from each tree's drawn shadow) lay none; a stone in a tree's shade near the eye is lit on top, as before.
 */
const SHADE_CELL = 0.25;
/** The plants' shade as a raster: the sun's share stopped (0..255), W x H cells, and its texture coordinates
 *  ((east - geo[0]) * geo[2], (north - geo[1]) * geo[3]). */
export interface ShadeRaster {
  data: Uint8Array;
  W: number;
  H: number;
  geo: [number, number, number, number];
}
export interface ShadeCasters {
  /** toward the sun (east, north, up) */
  sun: [number, number, number];
  /** the sage module's plants: grass (kind 3) left out */
  shrubs: { count: number; east: ArrayLike<number>; north: ArrayLike<number>; radius: ArrayLike<number>; kind: ArrayLike<number> } | null;
}
export function shadeRaster(S: CobbleSource, C: ShadeCasters): ShadeRaster {
  // the bar's and the shore's extent (bar.png under 2.55 m), and a few metres round it
  const L = S.lat, W0 = L.width;
  let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity;
  for (let k = 0; k < S.hand.length; k++) {
    if (S.hand[k] === 255) continue;
    const i = k % W0, j = (k - i) / W0;
    const n = L.rect_en.south + i * 0.5, e = L.rect_en.west + j * 0.5;
    if (e < e0) e0 = e; if (e > e1) e1 = e; if (n < n0) n0 = n; if (n > n1) n1 = n;
  }
  if (!Number.isFinite(e0)) { e0 = e1 = L.rect_en.west; n0 = n1 = L.rect_en.south; }
  e0 -= 4; n0 -= 4; e1 += 4; n1 += 4;
  const W = Math.ceil((e1 - e0) / SHADE_CELL), H = Math.ceil((n1 - n0) / SHADE_CELL);
  const cover = new Float32Array(W * H);
  const [sx, sy, sz] = C.sun;
  const run = 1 / Math.max(sz, 0.15);
  // where the sun's ray through (e, n) at `up` (absolute) meets the slab (twice refined: a crown on the bank's top
  // throws its shade farther onto the bar below it)
  const meet = (e: number, n: number, up: number): [number, number] => {
    let x = e, y = n;
    for (let k = 0; k < 3; k++) {
      const drop = Math.max(0, up - groundAt(S, x, y));
      x = e - sx * run * drop;
      y = n - sy * run * drop;
    }
    return [x, y];
  };
  // a crown of radius r over (e, n) from hb to ht over its foot (absolute), stopping `dark` of the sun
  const lay = (e: number, n: number, foot: number, r: number, hb: number, ht: number, dark: number): void => {
    const [ax, ay] = meet(e, n, foot + hb), [bx, by] = meet(e, n, foot + ht);
    const dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy || 1e-9;
    const soft = Math.max(0.12, r * 0.25);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - soft - e0) / SHADE_CELL)), i1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + r + soft - e0) / SHADE_CELL));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r - soft - n0) / SHADE_CELL)), j1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + r + soft - n0) / SHADE_CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = e0 + (i + 0.5) * SHADE_CELL, py = n0 + (j + 0.5) * SHADE_CELL;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / ll));
        const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
        const c = dark * Math.max(0, Math.min(1, (r + soft / 2 - d) / soft));
        const k = j * W + i;
        if (c > cover[k]) cover[k] = c;
      }
  };
  if (C.shrubs) {
    const P = C.shrubs;
    for (let q = 0; q < P.count; q++) {
      if (P.kind[q] === 3) continue;
      const e = P.east[q], n = P.north[q], r = P.radius[q];
      if (e < e0 - 3 || e > e1 + 3 || n < n0 - 3 || n > n1 + 3) continue;
      // (a shrub about as tall as it is wide: sage/place.ts's stand)
      lay(e, n, groundAt(S, e, n), r * 0.85, r * 0.3, r * 1.6, 0.8);
    }
  }
  const d = new Uint8Array(W * H);
  for (let k = 0; k < d.length; k++) d[k] = Math.round(cover[k] * 255);
  return { data: d, W, H, geo: [e0, n0, 1 / (W * SHADE_CELL), 1 / (H * SHADE_CELL)] };
}
