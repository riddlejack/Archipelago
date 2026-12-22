// Wyoming island: the five baked sheets (data/record.json, `sheets`) read into numbers, and what is derived from
// them at load: one continuous ground, its slopes, the sun's cast shadow for one instant, how open each place is
// to the sky, and a coarse grid of bounds and roughness for choosing level of detail. No three.js here.
//
// The PNGs are decoded by hand (DecompressionStream and the five PNG filters) rather than through a canvas, so
// nothing can colour-manage or premultiply the 16 bits packed in R and G.
//
// ONE GROUND. near-h (10 m: the hill, the ranch flat, the river) is mixed over slab-h the same way, by a weight that
// falls to 0 over BLEND metres inside each of its four edges (`nearWeight`). range-h (10 m) and slab-h (30 m) are both read bilinearly at texel centres and mixed by a weight
// that is 1 in the range block and falls to 0 over BLEND metres inside its east and west edges, where the
// record's `checks.overlap` says the two differ by up to 5.9 m and 14.6 m: no step where they meet.
import record from './data/record.json';
import { DATA, NEAR, RANGE, type Rect } from './remap';
import { hollows, lateSnow } from './snow';

export const BLEND = 600;

export interface Grid {
  w: number;
  h: number;
  /** East of the west edge, north of the north edge, metres per texel. */
  west: number;
  north: number;
  cell: number;
}

export interface HeightSheet extends Grid {
  /** up, metres, row-major from the north-west texel. */
  data: Float32Array;
}

export interface Sheets {
  range: HeightSheet;
  slab: HeightSheet;
  /** near-h: 10 m over the hill, the ranch flat and the river. It and range-h do not overlap. */
  near: HeightSheet;
  /** range-snow on range's grid, 0..255. */
  snow: Uint8Array;
  /** slab-cover: WorldCover's class codes on a 10 m grid over slab's extent. */
  cover: Uint8Array;
  coverGrid: Grid;
}

// ---------------------------------------------------------------------------------------------------------
// PNG

interface Png {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
}

async function inflate(parts: Uint8Array[]): Promise<Uint8Array> {
  const stream = new Blob(parts as BlobPart[]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** An 8-bit grey, RGB or RGBA PNG, not interlaced, as its rows unfiltered. */
export async function decodePng(buf: ArrayBuffer): Promise<Png> {
  const b = new Uint8Array(buf);
  const view = new DataView(buf);
  let o = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Uint8Array[] = [];
  while (o < b.length) {
    const len = view.getUint32(o);
    const type = String.fromCharCode(b[o + 4], b[o + 5], b[o + 6], b[o + 7]);
    if (type === 'IHDR') {
      width = view.getUint32(o + 8);
      height = view.getUint32(o + 12);
      const depth = b[o + 16];
      const colour = b[o + 17];
      if (depth !== 8 || (colour !== 0 && colour !== 2 && colour !== 6) || b[o + 20] !== 0) {
        throw new Error(`wyoming sheets: PNG depth ${depth}, colour type ${colour}, interlace ${b[o + 20]} not handled`);
      }
      channels = colour === 0 ? 1 : colour === 2 ? 3 : 4;
    } else if (type === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = await inflate(idat);
  const stride = width * channels;
  if (raw.length < (stride + 1) * height) throw new Error('wyoming sheets: PNG data is short');
  const data = new Uint8Array(stride * height);
  const c = channels;
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const s = y * (stride + 1) + 1;
    const d = y * stride;
    const up = d - stride;
    if (f === 0) data.set(raw.subarray(s, s + stride), d);
    else if (f === 1) {
      for (let x = 0; x < c; x++) data[d + x] = raw[s + x];
      for (let x = c; x < stride; x++) data[d + x] = raw[s + x] + data[d + x - c];
    } else if (f === 2) {
      if (y === 0) data.set(raw.subarray(s, s + stride), d);
      else for (let x = 0; x < stride; x++) data[d + x] = raw[s + x] + data[up + x];
    } else if (f === 3) {
      for (let x = 0; x < stride; x++) {
        const a = x >= c ? data[d + x - c] : 0;
        const p = y > 0 ? data[up + x] : 0;
        data[d + x] = raw[s + x] + ((a + p) >> 1);
      }
    } else if (f === 4) {
      for (let x = 0; x < stride; x++) {
        const a = x >= c ? data[d + x - c] : 0;
        const p = y > 0 ? data[up + x] : 0;
        const q = x >= c && y > 0 ? data[up + x - c] : 0;
        const e = a + p - q;
        const pa = Math.abs(e - a);
        const pb = Math.abs(e - p);
        const pc = Math.abs(e - q);
        data[d + x] = raw[s + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? p : q);
      }
    } else throw new Error(`wyoming sheets: PNG filter ${f}`);
  }
  return { width, height, channels, data };
}

type SheetRecord = { width: number; height: number; metres_per_texel: number; edges: Rect; u_min?: number; step_m?: number };

function heights(png: Png, r: SheetRecord): HeightSheet {
  if (png.width !== r.width || png.height !== r.height || png.channels < 3) throw new Error('wyoming sheets: a height sheet is not as the record says');
  const n = r.width * r.height;
  const data = new Float32Array(n);
  const c = png.channels;
  const u0 = r.u_min as number;
  const step = r.step_m as number;
  for (let k = 0, o = 0; k < n; k++, o += c) data[k] = u0 + (png.data[o] * 256 + png.data[o + 1]) * step;
  return { w: r.width, h: r.height, west: r.edges.west, north: r.edges.north, cell: r.metres_per_texel, data };
}

/**
 * A height sheet packed for the wire (<name>.hz.bin, pipeline/height_sheet_pack.py; islands-load-r8, October 13):
 * gzip of b"HZ01", width, height (little-endian uint32), then the zigzagged residuals of the median edge predictor
 * (LOCO-I) as a plane of low bytes and a plane of high bytes. The same 16-bit values as the PNG's R and G, a third
 * fewer bytes on the wire (range-h 6.27 MB to 4.23). Null if it is not one, so the PNG is read instead.
 */
async function decodeHz(buf: ArrayBuffer, r: SheetRecord): Promise<Uint16Array | null> {
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  const b = new Uint8Array(await new Response(stream).arrayBuffer());
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = r.width;
  const h = r.height;
  const n = w * h;
  if (b.length !== 12 + 2 * n || b[0] !== 72 || b[1] !== 90 || b[2] !== 48 || b[3] !== 49 || view.getUint32(4, true) !== w || view.getUint32(8, true) !== h) return null;
  const v = new Uint16Array(n);
  for (let y = 0, k = 0; y < h; y++) {
    for (let x = 0; x < w; x++, k++) {
      const z = b[12 + k] | (b[12 + n + k] << 8);
      const res = (z >>> 1) ^ -(z & 1);
      let p: number;
      if (y === 0) p = x ? v[k - 1] : 0;
      else if (x === 0) p = v[k - w];
      else {
        const a = v[k - 1];
        const c = v[k - w - 1];
        const u = v[k - w];
        const lo = a < u ? a : u;
        const hi = a < u ? u : a;
        p = c >= hi ? lo : c <= lo ? hi : a + u - c;
      }
      v[k] = p + res;
    }
  }
  return v;
}

function heightsOf(v: Uint16Array, r: SheetRecord): HeightSheet {
  const n = r.width * r.height;
  const data = new Float32Array(n);
  const u0 = r.u_min as number;
  const step = r.step_m as number;
  for (let k = 0; k < n; k++) data[k] = u0 + v[k] * step;
  return { w: r.width, h: r.height, west: r.edges.west, north: r.edges.north, cell: r.metres_per_texel, data };
}

function grey(png: Png, r: SheetRecord): Uint8Array {
  if (png.width !== r.width || png.height !== r.height) throw new Error('wyoming sheets: a grey sheet is not as the record says');
  if (png.channels === 1) return png.data;
  const out = new Uint8Array(r.width * r.height);
  for (let k = 0, o = 0; k < out.length; k++, o += png.channels) out[k] = png.data[o];
  return out;
}

/** Fetch and decode the four sheets. `base` ends with a slash ('/_islands/wyoming/'). */
export async function loadSheets(base: string, read: (url: string) => Promise<ArrayBuffer> = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`wyoming sheets: ${url} answered ${res.status}`);
  return res.arrayBuffer();
}): Promise<Sheets> {
  const s = record.sheets;
  // the height sheets packed for the wire (decodeHz), the PNG where there is none or ?sheets=png
  const png = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sheets') === 'png';
  const height = async (r: SheetRecord & { file: string }): Promise<HeightSheet> => {
    if (!png) {
      const v = await read(base + r.file.replace(/\.png$/, '.hz.bin')).then((b) => decodeHz(b, r)).catch(() => null);
      if (v) return heightsOf(v, r);
    }
    return heights(await decodePng(await read(base + r.file)), r);
  };
  const [range, slab, sn, cv, near] = await Promise.all([
    height(s.range_h),
    height(s.slab_h),
    read(base + s.range_snow.file).then(decodePng),
    read(base + s.slab_cover.file).then(decodePng),
    height(s.near_h),
  ]);
  const cover = s.slab_cover;
  return {
    range,
    slab,
    near,
    snow: grey(sn, s.range_snow),
    cover: grey(cv, cover),
    coverGrid: { w: cover.width, h: cover.height, west: cover.edges.west, north: cover.edges.north, cell: cover.metres_per_texel },
  };
}

// ---------------------------------------------------------------------------------------------------------
// the ground on the CPU

const smooth01 = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/** How much of the ground at this east is range-h's (the rest is slab-h's). */
export const rangeWeight = (e: number): number => smooth01((RANGE.east - e) / BLEND) * smooth01((e - RANGE.west) / BLEND);

/**
 * How much of the ground at this place is near-h's: 1 inside the block, falling to 0 over BLEND metres inside each
 * of its four edges (the record's `checks.overlap_near`: the 30 m mean stands off by up to 5.3 m where it ends).
 */
export const nearWeight = (e: number, n: number): number =>
  smooth01((NEAR.east - e) / BLEND) * smooth01((e - NEAR.west) / BLEND) * smooth01((NEAR.north - n) / BLEND) * smooth01((n - NEAR.south) / BLEND);

function bilinear(s: HeightSheet, e: number, n: number): number {
  let fi = (e - s.west) / s.cell - 0.5;
  let fj = (s.north - n) / s.cell - 0.5;
  fi = fi < 0 ? 0 : fi > s.w - 1 ? s.w - 1 : fi;
  fj = fj < 0 ? 0 : fj > s.h - 1 ? s.h - 1 : fj;
  const i = Math.min(s.w - 2, Math.floor(fi));
  const j = Math.min(s.h - 2, Math.floor(fj));
  const a = fi - i;
  const b = fj - j;
  const k = j * s.w + i;
  const d = s.data;
  const top = d[k] + (d[k + 1] - d[k]) * a;
  const bot = d[k + s.w] + (d[k + s.w + 1] - d[k + s.w]) * a;
  return top + (bot - top) * b;
}

/** d(up)/d(east) and d(up)/d(north) at every texel, by central differences: [dE, dN] interleaved. */
export function slopes(s: HeightSheet): Float32Array {
  const { w, h, data: d, cell } = s;
  const out = new Float32Array(w * h * 2);
  for (let j = 0; j < h; j++) {
    const jn = j > 0 ? j - 1 : j;
    const js = j < h - 1 ? j + 1 : j;
    const ky = 1 / ((js - jn) * cell);
    for (let i = 0; i < w; i++) {
      const iw = i > 0 ? i - 1 : i;
      const ie = i < w - 1 ? i + 1 : i;
      const o = (j * w + i) * 2;
      out[o] = (d[j * w + ie] - d[j * w + iw]) / ((ie - iw) * cell);
      out[o + 1] = (d[jn * w + i] - d[js * w + i]) * ky;
    }
  }
  return out;
}

/** The mean of a (2r+1) square about every texel (edges: the mean of what is there), by running sums. */
export function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    let acc = 0;
    const row = j * w;
    for (let i = -r; i < w; i++) {
      if (i + r < w) acc += src[row + i + r];
      if (i - r - 1 >= 0) acc -= src[row + i - r - 1];
      if (i >= 0) tmp[row + i] = acc / (Math.min(w - 1, i + r) - Math.max(0, i - r) + 1);
    }
  }
  const col = new Float64Array(w);
  for (let j = -r; j < h; j++) {
    if (j + r < h) {
      const a = (j + r) * w;
      for (let i = 0; i < w; i++) col[i] += tmp[a + i];
    }
    if (j - r - 1 >= 0) {
      const a = (j - r - 1) * w;
      for (let i = 0; i < w; i++) col[i] -= tmp[a + i];
    }
    if (j >= 0) {
      const k = 1 / (Math.min(h - 1, j + r) - Math.max(0, j - r) + 1);
      const a = j * w;
      for (let i = 0; i < w; i++) out[a + i] = col[i] * k;
    }
  }
  return out;
}

/**
 * How open each texel is to the sky, 0..255 (255: open ground or a crest). Not a horizon integral: how far the
 * ground lies under the mean of its surroundings at two radii (about 50 m and 250 m), which darkens gullies,
 * couloirs and the feet of walls and leaves ridges alone. It only ever multiplies the sky's fill light.
 *
 * `deeper`, for the range: metres each texel lies under its nearest surroundings (snow.ts, `hollows`: a 70 m
 * window). A couloir is narrower than the 50 m radius can see; this closes it to the sky as well.
 */
export function openness(s: HeightSheet, deeper?: Float32Array): Uint8Array {
  const { w, h, data, cell } = s;
  const r1 = Math.max(2, Math.round(50 / cell));
  const r2 = Math.max(6, Math.round(250 / cell));
  const m1 = boxMean(data, w, h, r1);
  const m2 = boxMean(data, w, h, r2);
  const out = new Uint8Array(w * h);
  const k1 = 1.5 / (r1 * cell);
  const k2 = 1.3 / (r2 * cell);
  for (let k = 0; k < out.length; k++) {
    const a = Math.max(0, m1[k] - data[k]) * k1;
    const b = Math.max(0, m2[k] - data[k]) * k2;
    // ridges and spurs catch a little more of the sky than a plain does: kept in the top eighth of the range
    const up = Math.min(1, Math.max(0, data[k] - m2[k]) * k2) * 0.12;
    const c = deeper ? Math.min(0.3, Math.max(0, deeper[k]) * 0.03) : 0;
    out[k] = Math.round(255 * Math.min(1, Math.max(0.22, 0.88 - a - b - c + up)));
  }
  return out;
}

/**
 * The sun's cast shadow on a sheet for one direction (the unit vector toward the sun: east, north, up), 0..255
 * (255: in the sun). Rays are followed exactly along the sun's bearing: the sheet is walked column by column
 * (or row by row, whichever the bearing is nearer to) away from the sun on lines parallel to it, each line
 * carrying the height of the shadow's upper surface, max(ground, what it was one step back less the sun's drop);
 * a texel reads the two lines either side of it. Nothing is re-interpolated along the way, so a shadow keeps its
 * edge however long it is. `soft` is the height in metres over which the edge fades.
 */
export function castShadow(s: HeightSheet, sun: [number, number, number], soft = s.cell * 0.7): Uint8Array {
  const { w, h, data, cell } = s;
  const out = new Uint8Array(w * h);
  const [sE, sN, sU] = sun;
  if (sU <= 1e-4) return out;
  const horiz = Math.hypot(sE, sN);
  if (horiz < 1e-6) return out.fill(255);
  // in index space (i east, j south) the shadow runs along (-sE, sN)
  const alongI = Math.abs(sE) >= Math.abs(sN);
  const nA = alongI ? w : h; // steps along the walk
  const nB = alongI ? h : w; // lines across it
  const sa = alongI ? 1 : w; // strides in `data`
  const sb = alongI ? w : 1;
  const pa = alongI ? -sE : sN; // the shadow's run along the walk axis, and across it
  const pb = alongI ? sN : -sE;
  const fwd = pa > 0;
  const m = pb / Math.abs(pa); // lines shift by m across per step along
  const drop = ((cell * horiz) / Math.abs(pa)) * (sU / horiz);
  const cmin = Math.floor(Math.min(0, -m * (nA - 1))) - 1;
  const cmax = Math.ceil(nB - 1 + Math.max(0, -m * (nA - 1))) + 1;
  const lines = cmax - cmin + 1;
  const top = new Float32Array(lines).fill(-1e9);
  const over = new Float32Array(lines);
  const inv = 1 / Math.max(1e-3, soft);
  for (let t = 0; t < nA; t++) {
    const a = fwd ? t : nA - 1 - t;
    const shift = m * t;
    const base = Math.floor(shift);
    const f = shift - base;
    const col = a * sa;
    // line c stands at b = c + cmin + shift on this step
    for (let c = 0; c < lines; c++) {
      const b0 = c + cmin + base;
      if (b0 < 0 || b0 + 1 > nB - 1) {
        if (b0 === nB - 1 && f === 0) {
          const g = data[col + b0 * sb];
          const tp = Math.max(g, top[c] - drop);
          top[c] = tp;
          over[c] = tp - g;
        } else {
          top[c] = -1e9;
          over[c] = 0;
        }
        continue;
      }
      const g0 = data[col + b0 * sb];
      const g = g0 + (data[col + (b0 + 1) * sb] - g0) * f;
      const tp = Math.max(g, top[c] - drop);
      top[c] = tp;
      over[c] = tp - g;
    }
    for (let b = 0; b < nB; b++) {
      const cc = b - shift - cmin;
      const c0 = Math.floor(cc);
      const fc = cc - c0;
      const x = (over[c0] + (over[c0 + 1] - over[c0]) * fc) * inv;
      out[col + b * sb] = Math.round(255 * (1 - smooth01(x)));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// bounds and roughness for level of detail

/** Cells of the coarse grid, metres. */
export const COARSE = 160;
/** Sample spacings the roughness is kept for: 20, 40, 80, 160, 320 m. */
export const ROUGH_LEVELS = 5;

export interface Coarse {
  cols: number;
  rows: number;
  min: Float32Array;
  max: Float32Array;
  /** rough[k - 1][cell]: the most the ground departs, in metres, from itself sampled every 10 * 2^k metres. */
  rough: Float32Array[];
}

function coarse(range: HeightSheet, slab: HeightSheet, near: HeightSheet): Coarse {
  const cols = Math.ceil((DATA.east - DATA.west) / COARSE);
  const rows = Math.ceil((DATA.north - DATA.south) / COARSE);
  const min = new Float32Array(cols * rows).fill(Infinity);
  const max = new Float32Array(cols * rows).fill(-Infinity);
  const rough: Float32Array[] = [];
  for (let k = 0; k < ROUGH_LEVELS; k++) rough.push(new Float32Array(cols * rows));
  const cellOf = (g: Grid, step: number, n: number, east: boolean): Int32Array => {
    const out = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const p = east ? g.west + (i * step + 0.5) * g.cell - DATA.west : DATA.north - (g.north - (i * step + 0.5) * g.cell);
      out[i] = Math.min((east ? cols : rows) - 1, Math.max(0, Math.floor(p / COARSE)));
    }
    return out;
  };
  for (const s of [range, slab, near]) {
    const ci = cellOf(s, 1, s.w, true);
    const cj = cellOf(s, 1, s.h, false);
    for (let j = 0; j < s.h; j++) {
      const row = cj[j] * cols;
      for (let i = 0; i < s.w; i++) {
        const v = s.data[j * s.w + i];
        const c = row + ci[i];
        if (v < min[c]) min[c] = v;
        if (v > max[c]) max[c] = v;
      }
    }
  }
  // what is lost when every second sample is dropped, level after level, as the largest loss in each cell
  const losses = (s: HeightSheet, levels: number, skip: (e: number) => boolean): Float32Array[] => {
    const out: Float32Array[] = [];
    let d = s.data;
    let w = s.w;
    let h = s.h;
    let step = 1;
    for (let k = 0; k < levels; k++) {
      const loss = new Float32Array(cols * rows);
      const ci = cellOf(s, step, w, true);
      const cj = cellOf(s, step, h, false);
      for (let j = 0; j < h; j++) {
        const jo = j & 1;
        const ja = j > 0 ? j - 1 : j + 1;
        const jb = j < h - 1 ? j + 1 : j - 1;
        const row = cj[j] * cols;
        for (let i = jo ? 0 : 1; i < w; i += jo ? 1 : 2) {
          const io = i & 1;
          const ia = i > 0 ? i - 1 : i + 1;
          const ib = i < w - 1 ? i + 1 : i - 1;
          const v = d[j * w + i];
          let e: number;
          if (io && !jo) e = Math.abs(v - (d[j * w + ia] + d[j * w + ib]) / 2);
          else if (!io && jo) e = Math.abs(v - (d[ja * w + i] + d[jb * w + i]) / 2);
          else {
            // a quad's centre lies on one diagonal or the other, whichever way it is split
            const e1 = Math.abs(v - (d[ja * w + ia] + d[jb * w + ib]) / 2);
            const e2 = Math.abs(v - (d[ja * w + ib] + d[jb * w + ia]) / 2);
            e = e1 > e2 ? e1 : e2;
          }
          if (skip(s.west + (i * step + 0.5) * s.cell)) continue;
          const c = row + ci[i];
          if (e > loss[c]) loss[c] = e;
        }
      }
      out.push(loss);
      const w2 = (w + 1) >> 1;
      const h2 = (h + 1) >> 1;
      const d2 = new Float32Array(w2 * h2);
      for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) d2[j * w2 + i] = d[j * 2 * w + i * 2];
      d = d2;
      w = w2;
      h = h2;
      step *= 2;
    }
    return out;
  };
  const rl = losses(range, ROUGH_LEVELS, () => false);
  const nl = losses(near, ROUGH_LEVELS, () => false);
  // slab-h's own levels are 60, 120, 240, 480 m; its bilinear patches are met exactly only by a 10 m lattice,
  // so 20 and 40 m take the 60 m loss, 80 takes 120, 160 takes 240, 320 takes 480. In the range block's core
  // slab-h is not the ground.
  const sl = losses(slab, 4, (e) => e > RANGE.west + BLEND && e < RANGE.east - BLEND);
  const slabLevel = [0, 0, 1, 2, 3];
  for (let c = 0; c < cols * rows; c++) {
    let accR = 0;
    let accN = 0;
    const accS = [0, 0, 0, 0];
    let run = 0;
    for (let k = 0; k < 4; k++) {
      run += sl[k][c];
      accS[k] = run;
    }
    for (let k = 0; k < ROUGH_LEVELS; k++) {
      accR += rl[k][c];
      accN += nl[k][c];
      rough[k][c] = Math.max(accR, accN, accS[slabLevel[k]]);
    }
    if (min[c] === Infinity) {
      min[c] = 0;
      max[c] = 0;
    }
  }
  return { cols, rows, min, max, rough };
}

/** Cells of the fine grid of bounds, metres: what the view's own horizon is marched through (ground.ts). */
export const FINE = 40;

export interface Fine {
  cols: number;
  rows: number;
  /** Lowest and highest ground in each cell, a little wide of the truth (the surface between texels). */
  min: Float32Array;
  max: Float32Array;
}

function fine(range: HeightSheet, slab: HeightSheet, near: HeightSheet): Fine {
  const cols = Math.ceil((DATA.east - DATA.west) / FINE);
  const rows = Math.ceil((DATA.north - DATA.south) / FINE);
  const min = new Float32Array(cols * rows).fill(Infinity);
  const max = new Float32Array(cols * rows).fill(-Infinity);
  const put = (c: number, v: number): void => {
    if (v < min[c]) min[c] = v;
    if (v > max[c]) max[c] = v;
  };
  const col = (e: number): number => Math.min(cols - 1, Math.max(0, Math.floor((e - DATA.west) / FINE)));
  const row = (n: number): number => Math.min(rows - 1, Math.max(0, Math.floor((DATA.north - n) / FINE)));
  for (const s of [range, near]) {
    const ci = new Int32Array(s.w);
    for (let i = 0; i < s.w; i++) ci[i] = col(s.west + (i + 0.5) * s.cell);
    for (let j = 0; j < s.h; j++) {
      const r = row(s.north - (j + 0.5) * s.cell) * cols;
      for (let i = 0; i < s.w; i++) put(r + ci[i], s.data[j * s.w + i]);
    }
  }
  {
    // a 30 m texel's patch reaches into every cell within half a texel of its centre
    const s = slab;
    const half = s.cell / 2;
    for (let j = 0; j < s.h; j++) {
      const n = s.north - (j + 0.5) * s.cell;
      const r0 = row(n + half);
      const r1 = row(n - half);
      for (let i = 0; i < s.w; i++) {
        const e = s.west + (i + 0.5) * s.cell;
        if (e > RANGE.west + BLEND && e < RANGE.east - BLEND) continue;
        const v = s.data[j * s.w + i];
        const c0 = col(e - half);
        const c1 = col(e + half);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) put(r * cols + c, v);
      }
    }
  }
  for (let c = 0; c < min.length; c++) {
    if (min[c] === Infinity) {
      min[c] = 0;
      max[c] = 0;
      continue;
    }
    const slack = (max[c] - min[c]) / 8 + 0.5;
    min[c] -= slack;
    max[c] += slack;
  }
  return { cols, rows, min, max };
}

// ---------------------------------------------------------------------------------------------------------

export interface Derived {
  /** [dE, dN] per texel. */
  rangeSlope: Float32Array;
  slabSlope: Float32Array;
  /** 0..255, 255 in the sun. */
  rangeShadow: Uint8Array;
  slabShadow: Uint8Array;
  nearSlope: Float32Array;
  nearShadow: Uint8Array;
  nearOpen: Uint8Array;
  /** 0..255, 255 open to the sky. */
  rangeOpen: Uint8Array;
  slabOpen: Uint8Array;
  /** On range-h's grid, 0..255 (snow.ts): the mapped glaciers, their edges eased; and how well the ground holds late snow (128: it lies). */
  rangeIce: Uint8Array;
  rangeLate: Uint8Array;
}

export class Terrain {
  readonly sheets: Sheets;
  readonly coarse: Coarse;
  readonly fine: Fine;
  /** `made`: the cells already made from these sheets (r10-wymount: by terrain.worker.ts, the same code off the page's thread). */
  constructor(sheets: Sheets, made?: { coarse: Coarse; fine: Fine }) {
    this.sheets = sheets;
    this.coarse = made ? made.coarse : coarse(sheets.range, sheets.slab, sheets.near);
    this.fine = made ? made.fine : fine(sheets.range, sheets.slab, sheets.near);
  }

  /** up at (east, north), metres: the one ground, as the mesh draws it at its finest. Outside the sheets: their edge. */
  heightAt(e: number, n: number): number {
    const wn = nearWeight(e, n);
    if (wn >= 1) return bilinear(this.sheets.near, e, n);
    if (wn > 0) {
      // near-h and range-h do not overlap: under near-h's edge the other ground is slab-h's alone
      const s = bilinear(this.sheets.slab, e, n);
      return s + (bilinear(this.sheets.near, e, n) - s) * wn;
    }
    const w = rangeWeight(e);
    if (w >= 1) return bilinear(this.sheets.range, e, n);
    const s = bilinear(this.sheets.slab, e, n);
    return w <= 0 ? s : s + (bilinear(this.sheets.range, e, n) - s) * w;
  }

  /** The ground's unit normal (east, north, up) at a point, from heights 2 * `d` metres apart. */
  normalAt(e: number, n: number, d = 10, out: number[] = [0, 0, 1]): number[] {
    const dE = (this.heightAt(e + d, n) - this.heightAt(e - d, n)) / (2 * d);
    const dN = (this.heightAt(e, n + d) - this.heightAt(e, n - d)) / (2 * d);
    const l = 1 / Math.hypot(dE, dN, 1);
    out[0] = -dE * l;
    out[1] = -dN * l;
    out[2] = l;
    return out;
  }

  /** WorldCover's class at a point (10 forest, 30 the sage and grass flat, 60 bare, 80 water, ...). */
  coverAt(e: number, n: number): number {
    const g = this.sheets.coverGrid;
    const i = Math.min(g.w - 1, Math.max(0, Math.floor((e - g.west) / g.cell)));
    const j = Math.min(g.h - 1, Math.max(0, Math.floor((g.north - n) / g.cell)));
    return this.sheets.cover[j * g.w + i];
  }

  /**
   * Lowest and highest ground in a real rectangle, and how rough it is at a sample spacing: [min, max, loss].
   * Conservative: whole coarse cells. A spacing over 320 m takes the rectangle's own relief as its loss.
   */
  stats(r: Rect, spacing: number, out: number[] = [0, 0, 0]): number[] {
    const c = this.coarse;
    const i0 = Math.min(c.cols - 1, Math.max(0, Math.floor((r.west - DATA.west) / COARSE)));
    const i1 = Math.min(c.cols - 1, Math.max(0, Math.floor((r.east - DATA.west) / COARSE)));
    const j0 = Math.min(c.rows - 1, Math.max(0, Math.floor((DATA.north - r.north) / COARSE)));
    const j1 = Math.min(c.rows - 1, Math.max(0, Math.floor((DATA.north - r.south) / COARSE)));
    const k = Math.ceil(Math.log2(Math.max(1, spacing / 10) - 1e-9));
    const rough = k <= 0 ? null : k <= ROUGH_LEVELS ? c.rough[k - 1] : null;
    let lo = Infinity;
    let hi = -Infinity;
    let loss = 0;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const o = j * c.cols + i;
        if (c.min[o] < lo) lo = c.min[o];
        if (c.max[o] > hi) hi = c.max[o];
        if (rough && rough[o] > loss) loss = rough[o];
      }
    }
    out[0] = lo;
    out[1] = hi;
    out[2] = k <= 0 ? 0 : rough ? loss : hi - lo;
    return out;
  }

  /** Slopes, the cast shadow for `sun` (toward the sun: east, north, up) and openness, for both sheets. */
  derive(sun: [number, number, number]): Derived {
    const { range, slab, near } = this.sheets;
    const rangeSlope = slopes(range);
    const hol = hollows(range);
    const snow = lateSnow(range, rangeSlope, this.sheets.snow, hol);
    return {
      nearSlope: slopes(near),
      nearShadow: castShadow(near, sun),
      nearOpen: openness(near),
      rangeSlope,
      slabSlope: slopes(slab),
      rangeShadow: castShadow(range, sun),
      slabShadow: castShadow(slab, sun),
      rangeOpen: openness(range, hol.c3),
      slabOpen: openness(slab),
      rangeIce: snow.ice,
      rangeLate: snow.late,
    };
  }
}
