// Round seven: the kit's scanned rock laid round the sea stacks (stacks/kit.ts mounts it; this file is the laying,
// pure: no three, no page, so it runs in a worker, stacks/kit-worker.ts).
//
// The sheet. Each stack's lofted mesh (stacks/loft.ts, from the bake) is read back as a polar sheet about the
// survey's centre (the loft itself is polar about it): for each of NB bearings and every DYS metres of height, the
// outermost point of its wall (faces turned outward and not flat: the treads, the bench and the crown left out),
// with the loft's own paint there (tint, sky, sun, wet). Gaps are filled along the ring; under the foot the sheet may
// flare out at most FLARE a step (so the bench's lip and the skirt do not drag it out); a dent deeper than DENT
// under the ring's own envelope low down (B's sea cave) is left to the loft. Two versions: the raw one (the loft's
// own outline, smoothed over a few decimetres; its normal is each vertex's far normal, fnor, what the rock shades with
// from the middle distance on) and the blurred one (SHEET_SIG, as the wall's: the rock follows
// slopes, not shelves). Where his camera's line of sight grazes the sheet (his silhouettes from the vantage, stacks/
// camera.ts) the raw one is used and the relief is pressed into SIL_RELIEF, so from P1 each outline stays his.
//
// The laying (cliff/kit.ts's, bent onto a ring instead of a wall): tiers TIER.step high, each cut round the girth
// into pieces LEN long overlapping OVER, the last overlapping the first; a piece's vertex at (u, v, d) in its scan
// goes to arc length s round the ring (as a share of the tier's girth, so a piece narrows with the stack), height y,
// and d along the sheet's normal there. Edges dive EDGE behind over the outer half of their overlaps; the relief is
// GAIN times the scan's and pressed into RELIEF. Where the sheet is not covered (the foot under FOOT, the cap within
// CAP of the crown, the cave) the rock goes under the loft, which stays where it was there; elsewhere the loft sinks
// SINK behind the rock along its own radius, so it still casts the stack's shadow (less SINK) and shows only in the
// deepest cracks.
//
// Copied from cliff/kit.ts (r6/r7, to share after both land): the window choice (ROUGH, the 16 tries), the bias, the
// edge dive, the tanh relief, the per-piece remap and area-weighted normals, the constants TIER, LEN, OVER, EDGE,
// GAIN, RELIEF, MIX. New here: the polar sheet, the wrap round the girth, the cover, the silhouette press, the sink.
import { photoCamera } from './camera';
import type { HeightsMeta } from '../../types';

export interface Level { verts: number; tris: number; pos: number; uv: number; index: number; cols: number }
export interface ScanMeta { id: string; x0: number; x1: number; y0: number; y1: number; ncol: number; top: number[]; foot: number[]; levels: Level[]; mean: number[] }
export interface KitMeta { q: number; scans: ScanMeta[] }

export interface StackIn { name: string; x: number; z: number; box: number[] }
export interface LayInput {
  pos: Float32Array;
  tint: Float32Array;
  shade: Float32Array;
  /** pitted, clay cap, weed, stain (loft.ts) */
  mark: Float32Array;
  index: Uint32Array;
  stacks: StackIn[];
  meta: HeightsMeta;
  datum: number;
  /** The sea's still level (world y). */
  level: number;
  seed: number;
  sink: number;
  /** Which of the library's levels to lay (0 fine, 1 coarse). */
  lod: number;
  debug: string | null;
  /** Measure the silhouettes from his camera, before against after. */
  sil: boolean;
  /** (r7 stacks-near) Shade by the relief without the edges' dive: the normals from the vertices before they dive
   *  behind (the dive's slope, EDGE over half an overlap, about 45 degrees, lit as a crisp pale or dark rim round
   *  every piece where it shows in front of its neighbour: the panels). The positions dive as before. */
  undive?: boolean;
  /** (r7 stacks-near) Each piece's own lean taken off its normals: the mean of (normal - the sheet's far normal) over
   *  the piece, by area, subtracted from every normal of it, so a piece whose scan leans up or out (lit paler or darker
   *  as a whole: a panel) sits in the light as the sheet there does; its relief within is kept. */
  detilt?: boolean;
}
export interface KitChunk { stack: string; k: number; sec: number; level: number; pos: Float32Array; /** the morph to the far shape: (target - position) / MO, and the stack's index / 16 */ kmo: Int16Array; nor: Int8Array; fnor: Int8Array; uv: Uint16Array; col: Uint8Array; lit: Uint8Array; index: Uint16Array | Uint32Array; tris: number; box: number[] }
export interface SilRow { stack: string; rows: number; maxL: number; maxR: number; p95: number; out: number; dump?: number[][] }
export interface LayOutput {
  chunks: KitChunk[];
  /** Loft vertices moved and by how much (x, z) */
  sinkIdx: Uint32Array;
  sinkD: Float32Array;
  /** Which stack (index into the input's stacks) each moved vertex belongs to */
  sinkK: Uint8Array;
  /** The loft's paint per pixel (r7, stacks-3): every stack's sheet of (bearing, height) in one atlas, NB wide, the
   *  stacks' rows one over another. a: tint r, g, b and the bed coordinate (half floats); b: sky, sun, pitted, clay
   *  (bytes). st: per input stack, its centre x, z, its rows' lowest world y and its first row (all 0 if none). */
  paint: { w: number; h: number; a: Uint16Array; b: Uint8Array; st: number[] };
  report: { ms: number; sheetMs: number; layMs: number; pieces: number; triangles: number; vertices: number; stacks: Record<string, { pieces: number; triangles: number; girth: number; top: number }>; sil: SilRow[] };
}

const TAU = Math.PI * 2;
/** The sheet's paint channels: tint (3), sky, sun, wet, bed coordinate, pitted, clay. */
const AC = 9;
/** The morph's delta is stored over this (metres) in 16 bits. */
export const MO = 4;
/** At the far end of the morph (stacks/kit.ts) the relief is kept at this share, and the loft sinks this share of
 *  its near sink: enough that overlapping pieces and the loft never meet in one depth. */
export const FAR_KEEP = 0.15;
export const FAR_SINK = 0.2;
/** The sheet's bearings and its height step (metres). */
const NB = 512;
const DYS = 0.25;
/** The blurred sheet's sigma along the ring and up (metres), and the raw one's (a few decimetres). */
const SHEET_SIG = [2, 1];
const RAW_SIG = [0.15, 0];
/** How far the sheet may flare out a step going down (metres per DYS): the flared foot passes, the bench's lip does not. */
const FLARE = 0.45;
/** A dent this deep under the ring's envelope (ENV metres along), under DENT_Y over the sea, is a cave: the loft's. */
const DENT = 2.2;
const ENV = 5;
const DENT_Y = 10;
/** The rock's foot over the still level, and how far under the crown it stops (metres): cover eases over 1 m. */
const FOOT = 0.7;
const CAP = [2.2, 0.9];
/** Copied from cliff/kit.ts. */
const TIER = { step: 4.6, over: 2.4, jitter: 0.6 };
const LEN = [8, 15];
const OVER = 3.0;
const EDGE = 1.5;
const GAIN = 0.55;
const RELIEF = [0.9, 0.5];
/** At his silhouettes: the relief kept within this behind and in front of the loft's own outline (metres). */
const SIL_RELIEF = [0.3, 0.12];
/** Where his line of sight meets the sheet at less than this (|n.v|), the silhouette's press is whole; gone by SIL[1]. */
const SIL = [0.12, 0.4];
/** Where the rock goes under the loft (cover falling), it lies this far under it. */
const GAP = 0.2;
/** In his silhouettes' band the loft sinks only (1 - SIL_KEEP) of SINK: where the rock has a hole there, the outline
 *  stays near his. */
const SIL_KEEP = 0.8;
const MIX = [
  [0.1, 0.3, 0.6],
  [0.2, 0.4, 0.4],
  [0.3, 0.45, 0.25],
];

/** A float to a half float's bits (round to nearest; the paint's range only, no denormals). */
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
function half(x: number): number {
  f32[0] = x;
  const b = u32[0];
  const sgn = (b >>> 16) & 0x8000;
  const e = ((b >>> 23) & 0xff) - 112;
  if (e <= 0) return sgn;
  if (e >= 31) return sgn | 0x7c00;
  return sgn | Math.min(0x7bff, (e << 10) + (((b & 0x7fffff) + 0x1000) >>> 13));
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Lib { pos: Int16Array; uv: Uint16Array; index: Uint32Array; cols: Uint32Array; remap: Int32Array }
interface Piece { k: number; s: number; len: number; y: number; h: number; u0: number; v0: number; sv: number; mirror: boolean; bias: number; G: number; sec: number }

interface Sheet {
  cx: number;
  cz: number;
  yLo: number;
  NY: number;
  /** final radius, its normal (3), the paint (tint 3, sky, sun, wet), the silhouette weight, the cover, raw radius */
  R: Float32Array;
  N: Float32Array;
  /** the far normal (3): the loft's own outline's (raw, its ledges and beds kept), what the rock shades with where a
   *  pixel covers more than the scan resolves (stacks/kit.ts) */
  NF: Float32Array;
  A: Float32Array;
  W: Float32Array;
  C: Float32Array;
  Rraw: Float32Array;
  /** cumulative arc per row (NB + 1 each) and the girth */
  arc: Float32Array;
  G: Float32Array;
  top: number;
  /** the crown's rim per bearing (world y) */
  yTop: Float32Array;
}

/** Gaussian blur of a (NY x NB) field: along the ring (wrapping) with sigma in metres at each row's own bin size, then up. */
function blurField(f: Float32Array, NY: number, G: Float32Array, sigA: number, sigY: number): Float32Array {
  const tmp = new Float32Array(f.length);
  for (let r = 0; r < NY; r++) {
    const sb = Math.max(0.25, sigA / Math.max(1e-3, G[r] / NB));
    const Rk = Math.ceil(sb * 2.5);
    const k: number[] = [];
    let ks = 0;
    for (let t = -Rk; t <= Rk; t++) (k.push(Math.exp((-t * t) / (2 * sb * sb))), (ks += k[k.length - 1]));
    for (let b = 0; b < NB; b++) {
      let s = 0;
      for (let t = -Rk; t <= Rk; t++) s += f[r * NB + ((b + t + NB * 8) % NB)] * k[t + Rk];
      tmp[r * NB + b] = s / ks;
    }
  }
  if (sigY <= 0) return tmp;
  const out = new Float32Array(f.length);
  const sy = Math.max(0.3, sigY / DYS);
  const Ry = Math.ceil(sy * 2.5);
  for (let r = 0; r < NY; r++) {
    for (let b = 0; b < NB; b++) {
      let s = 0;
      let w = 0;
      for (let t = -Ry; t <= Ry; t++) {
        const rr = Math.max(0, Math.min(NY - 1, r + t));
        const kk = Math.exp((-t * t) / (2 * sy * sy));
        s += tmp[rr * NB + b] * kk;
        w += kk;
      }
      out[r * NB + b] = s / w;
    }
  }
  return out;
}

function arcOf(R: Float32Array, NY: number): { arc: Float32Array; G: Float32Array } {
  const arc = new Float32Array(NY * (NB + 1));
  const G = new Float32Array(NY);
  for (let r = 0; r < NY; r++) {
    let acc = 0;
    arc[r * (NB + 1)] = 0;
    for (let b = 0; b < NB; b++) {
      const t0 = (b / NB) * TAU;
      const t1 = ((b + 1) / NB) * TAU;
      const r0 = R[r * NB + b];
      const r1 = R[r * NB + ((b + 1) % NB)];
      acc += Math.hypot(r1 * Math.cos(t1) - r0 * Math.cos(t0), r1 * Math.sin(t1) - r0 * Math.sin(t0));
      arc[r * (NB + 1) + b + 1] = acc;
    }
    G[r] = acc;
  }
  return { arc, G };
}

/** The bearing (in bins, fractional) at arc length `a` round row r. */
function bearingAt(sh: Sheet, r: number, a: number): number {
  const o = r * (NB + 1);
  const G = sh.G[r];
  a = ((a % G) + G) % G;
  let lo = 0;
  let hi = NB;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sh.arc[o + m] <= a) lo = m;
    else hi = m;
  }
  const d = sh.arc[o + lo + 1] - sh.arc[o + lo];
  return lo + (d > 1e-6 ? (a - sh.arc[o + lo]) / d : 0);
}

/** Bilinear read of a (NY x NB x w) field at bearing bin `b` (wrapping) and row `ry` (fractional). */
function read(f: Float32Array, w: number, NY: number, b: number, ry: number, c: number): number {
  const r0 = Math.max(0, Math.min(NY - 2, Math.floor(ry)));
  const fr = Math.max(0, Math.min(1, ry - r0));
  const bb = ((b % NB) + NB) % NB;
  const b0 = Math.floor(bb);
  const fb = bb - b0;
  const b1 = (b0 + 1) % NB;
  const a = f[(r0 * NB + b0) * w + c] * (1 - fb) + f[(r0 * NB + b1) * w + c] * fb;
  const d = f[((r0 + 1) * NB + b0) * w + c] * (1 - fb) + f[((r0 + 1) * NB + b1) * w + c] * fb;
  return a * (1 - fr) + d * fr;
}

export function layStacks(inp: LayInput, kit: KitMeta, bytes: Uint8Array): LayOutput & { fine: (k: number, sec: number) => KitChunk | null } {
  const t0 = performance.now();
  const { pos, tint, shade, index } = inp;
  const nv = pos.length / 3;
  const nt = index.length / 3;
  const cam = photoCamera(inp.meta, inp.datum);
  const eye = cam.eye;

  // ---- which stack each triangle is of: its centroid in the stack's box, the nearest centre among those
  const owner = new Int8Array(nt).fill(-1);
  const vOwner = new Int8Array(nv).fill(-1);
  for (let t = 0; t < nt; t++) {
    const a = index[3 * t] * 3;
    const b = index[3 * t + 1] * 3;
    const c = index[3 * t + 2] * 3;
    const x = (pos[a] + pos[b] + pos[c]) / 3;
    const y = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3;
    const z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
    let best = -1;
    let bd = Infinity;
    for (let k = 0; k < inp.stacks.length; k++) {
      const s = inp.stacks[k];
      const B = s.box;
      if (x < B[0] - 0.5 || x > B[3] + 0.5 || y < B[1] - 0.5 || y > B[4] + 0.5 || z < B[2] - 0.5 || z > B[5] + 0.5) continue;
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < bd) (bd = d), (best = k);
    }
    owner[t] = best;
    if (best >= 0) for (const v of [index[3 * t], index[3 * t + 1], index[3 * t + 2]]) vOwner[v] = best;
  }

  // ---- the sheets
  const sheets: Sheet[] = [];
  for (let k = 0; k < inp.stacks.length; k++) {
    const st = inp.stacks[k];
    const yLo = inp.level - 1.5;
    const NY = Math.ceil((st.box[4] + 1 - yLo) / DYS) + 1;
    const raw = new Float32Array(NY * NB).fill(-1);
    const A = new Float32Array(NY * NB * AC);
    // (stacks-3) the paint interpolated across the triangle (weights of its corners), so the bed coordinate's
    // whole numbers, the partings, land where the loft has them
    const splat = (x: number, y: number, z: number, ia: number, ib: number, ic: number, wa: number, wb: number, wc: number): void => {
      const dx = x - st.x;
      const dz = z - st.z;
      const r = Math.hypot(dx, dz);
      const b = Math.round(((Math.atan2(dz, dx) / TAU) * NB + NB) % NB) % NB;
      const ry = Math.round((y - yLo) / DYS);
      if (ry < 0 || ry >= NY) return;
      const i = ry * NB + b;
      if (r <= raw[i]) return;
      raw[i] = r;
      const o = i * AC;
      for (let c = 0; c < 3; c++) A[o + c] = tint[ia * 3 + c] * wa + tint[ib * 3 + c] * wb + tint[ic * 3 + c] * wc;
      for (let c = 0; c < 4; c++) A[o + 3 + c] = shade[ia * 4 + c] * wa + shade[ib * 4 + c] * wb + shade[ic * 4 + c] * wc;
      for (let c = 0; c < 2; c++) A[o + 7 + c] = inp.mark[ia * 4 + c] * wa + inp.mark[ib * 4 + c] * wb + inp.mark[ic * 4 + c] * wc;
    };
    for (let t = 0; t < nt; t++) {
      if (owner[t] !== k) continue;
      const ia = index[3 * t];
      const ib = index[3 * t + 1];
      const ic = index[3 * t + 2];
      const a = ia * 3;
      const b = ib * 3;
      const c = ic * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
      const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
      const fl = Math.hypot(fx, fy, fz);
      if (fl < 1e-9 || Math.abs(fy / fl) > 0.75) continue;
      const mx = (pos[a] + pos[b] + pos[c]) / 3 - st.x;
      const mz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - st.z;
      if ((fx * mx + fz * mz) / (fl * (Math.hypot(mx, mz) || 1)) < 0.15) continue;
      // a barycentric grid of 15 points: the bins are about as fine as the loft
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4 - i; j++) {
        const wb = i / 4, wc = j / 4, wa = 1 - wb - wc;
        splat(pos[a] * wa + pos[b] * wb + pos[c] * wc, pos[a + 1] * wa + pos[b + 1] * wb + pos[c + 1] * wc, pos[a + 2] * wa + pos[b + 2] * wb + pos[c + 2] * wc, ia, ib, ic, wa, wb, wc);
      }
    }
    // the top: per bearing, the highest row with wall
    const topRow = new Int32Array(NB).fill(-1);
    const botRow = new Int32Array(NB).fill(NY);
    for (let b = 0; b < NB; b++) for (let r = 0; r < NY; r++) if (raw[r * NB + b] > 0) ((topRow[b] = Math.max(topRow[b], r)), (botRow[b] = Math.min(botRow[b], r)));
    // fill each bearing's column up its height (linear between the rows it has; constant past its ends), so under an
    // overhang the sheet ramps from the recess to the lip; then a column with nothing from its neighbours round the ring
    let lastFilled = -1;
    const colHas = new Uint8Array(NB);
    for (let b = 0; b < NB; b++) {
      let prev = -1;
      for (let r = 0; r < NY; r++) {
        if (raw[r * NB + b] <= 0) continue;
        lastFilled = Math.max(lastFilled, r);
        const from = prev < 0 ? 0 : prev + 1;
        for (let q = from; q < r; q++) {
          const t = prev < 0 ? 1 : (q - prev) / (r - prev);
          const i = q * NB + b;
          const i0 = (prev < 0 ? r : prev) * NB + b;
          const i1 = r * NB + b;
          raw[i] = raw[i0] * (1 - t) + raw[i1] * t;
          for (let c = 0; c < AC; c++) A[i * AC + c] = A[i0 * AC + c] * (1 - t) + A[i1 * AC + c] * t;
        }
        prev = r;
      }
      if (prev < 0) continue;
      colHas[b] = 1;
      for (let q = prev + 1; q < NY; q++) {
        raw[q * NB + b] = raw[prev * NB + b];
        A.copyWithin((q * NB + b) * AC, (prev * NB + b) * AC, (prev * NB + b) * AC + AC);
      }
    }
    if (lastFilled < 0) continue;
    {
      const have: number[] = [];
      for (let b = 0; b < NB; b++) if (colHas[b]) have.push(b);
      if (have.length < 8) continue;
      for (let h = 0; h < have.length; h++) {
        const b0 = have[h];
        const b1 = have[(h + 1) % have.length];
        const gap = (b1 - b0 + NB) % NB || NB;
        for (let g = 1; g < gap; g++) {
          const t = g / gap;
          for (let r = 0; r < NY; r++) {
            const o = r * NB;
            const i = o + ((b0 + g) % NB);
            raw[i] = raw[o + b0] * (1 - t) + raw[o + b1] * t;
            for (let c = 0; c < AC; c++) A[i * AC + c] = A[(o + b0) * AC + c] * (1 - t) + A[(o + b1) * AC + c] * t;
          }
        }
      }
    }
    // under the foot the sheet flares out at most FLARE a step (top down)
    for (let r = NY - 2; r >= 0; r--) for (let b = 0; b < NB; b++) raw[r * NB + b] = Math.min(raw[r * NB + b], raw[(r + 1) * NB + b] + FLARE);
    // the raw sheet a little smoothed, the blurred one
    let { G } = arcOf(raw, NY);
    const Rr = blurField(raw, NY, G, RAW_SIG[0], RAW_SIG[1]);
    const Rb = blurField(raw, NY, G, SHEET_SIG[0], SHEET_SIG[1]);
    // a dent: the ring's envelope (the most over ENV metres along) over the raw radius, low down
    const dent = new Float32Array(NY * NB);
    for (let r = 0; r < NY; r++) {
      const y = yLo + r * DYS;
      if (y > inp.level + DENT_Y) continue;
      const W = Math.max(2, Math.round(ENV / Math.max(1e-3, G[r] / NB)));
      for (let b = 0; b < NB; b++) {
        let e = 0;
        for (let t = -W; t <= W; t++) e = Math.max(e, Rr[r * NB + ((b + t + NB * 8) % NB)]);
        dent[r * NB + b] = smooth(DENT - 0.6, DENT + 0.3, e - Rr[r * NB + b]);
      }
    }
    const dentB = blurField(dent, NY, G, 1.5, 1.0);
    // his silhouettes: the raw sheet where his line of sight grazes it
    const nrmOf = (F: Float32Array, r: number, b: number, out: number[]): void => {
      const th = (b / NB) * TAU;
      const R0 = F[r * NB + b];
      const Rp = F[r * NB + ((b + 1) % NB)];
      const Rm = F[r * NB + ((b - 1 + NB) % NB)];
      const Ru = F[Math.min(NY - 1, r + 1) * NB + b];
      const Rd = F[Math.max(0, r - 1) * NB + b];
      const dth = (2 * TAU) / NB;
      // dP/dtheta and dP/dy
      const dR = (Rp - Rm) / dth;
      const tx = dR * Math.cos(th) - R0 * Math.sin(th);
      const tz = dR * Math.sin(th) + R0 * Math.cos(th);
      const dy = (Math.min(NY - 1, r + 1) - Math.max(0, r - 1)) * DYS;
      const dRy = (Ru - Rd) / dy;
      const ux = dRy * Math.cos(th);
      const uz = dRy * Math.sin(th);
      // n = T x U, T = (tx, 0, tz) along the ring, U = (ux, 1, uz) up it
      let nx = -tz;
      let ny = tz * ux - tx * uz;
      let nz = tx;
      // outward: same side as the radius
      if (nx * Math.cos(th) + nz * Math.sin(th) < 0) (nx = -nx), (ny = -ny), (nz = -nz);
      const l = Math.hypot(nx, ny, nz) || 1;
      out[0] = nx / l;
      out[1] = ny / l;
      out[2] = nz / l;
    };
    const W = new Float32Array(NY * NB);
    const n3 = [0, 0, 0];
    for (let r = 0; r < NY; r++) {
      const y = yLo + r * DYS;
      for (let b = 0; b < NB; b++) {
        nrmOf(Rb, r, b, n3);
        const th = (b / NB) * TAU;
        const R0 = Rb[r * NB + b];
        const px = st.x + R0 * Math.cos(th);
        const pz = st.z + R0 * Math.sin(th);
        const vx = eye[0] - px, vy = eye[1] - y, vz = eye[2] - pz;
        const vl = Math.hypot(vx, vy, vz) || 1;
        W[r * NB + b] = 1 - smooth(SIL[0], SIL[1], Math.abs((n3[0] * vx + n3[1] * vy + n3[2] * vz) / vl));
      }
    }
    const Wb = blurField(W, NY, G, 0.8, 0.5);
    const R = new Float32Array(NY * NB);
    for (let i = 0; i < R.length; i++) R[i] = Rb[i] + (Rr[i] - Rb[i]) * Wb[i];
    const N = new Float32Array(NY * NB * 3);
    for (let r = 0; r < NY; r++) for (let b = 0; b < NB; b++) {
      nrmOf(R, r, b, n3);
      N.set(n3, (r * NB + b) * 3);
    }
    const NF = new Float32Array(NY * NB * 3);
    for (let r = 0; r < NY; r++) for (let b = 0; b < NB; b++) {
      nrmOf(Rr, r, b, n3);
      NF.set(n3, (r * NB + b) * 3);
    }
    // the cover: over the foot, under the crown, not in a cave
    const C = new Float32Array(NY * NB);
    const yTops = new Float32Array(NB);
    let top = -Infinity;
    for (let b = 0; b < NB; b++) {
      // the crown's rim at this bearing, a little smoothed round the ring
      let tr = 0;
      let tw = 0;
      for (let t = -6; t <= 6; t++) {
        const v = topRow[(b + t + NB) % NB];
        if (v >= 0) (tr += v), tw++;
      }
      const yTop = yLo + (tw ? tr / tw : lastFilled) * DYS;
      top = Math.max(top, yTop);
      yTops[b] = yTop;
      for (let r = 0; r < NY; r++) {
        const y = yLo + r * DYS;
        C[r * NB + b] = smooth(inp.level + FOOT, inp.level + FOOT + 1, y) * (1 - smooth(yTop - CAP[0], yTop - CAP[1], y)) * (1 - Math.min(1, dentB[r * NB + b] * 1.6));
      }
    }
    ({ G } = arcOf(R, NY));
    const { arc } = arcOf(R, NY);
    sheets.push({ cx: st.x, cz: st.z, yLo, NY, R, N, NF, A, W: Wb, C, Rraw: Rr, arc, G, top, yTop: yTops });
  }
  const sheetMs = performance.now() - t0;

  // ---- the library
  const Q = kit.q;
  const libs: Lib[][] = kit.scans.map((sc) =>
    sc.levels.map((L) => ({
      pos: new Int16Array(bytes.buffer, bytes.byteOffset + L.pos, L.verts * 3),
      uv: new Uint16Array(bytes.buffer, bytes.byteOffset + L.uv, L.verts * 2),
      index: new Uint32Array(bytes.buffer, bytes.byteOffset + L.index, L.tris * 3),
      cols: new Uint32Array(bytes.buffer, bytes.byteOffset + L.cols, sc.ncol + 1),
      remap: new Int32Array(L.verts).fill(-1),
    })),
  );
  // each scan's roughness per 1 m column (cliff/kit.ts's ROUGH, as it stands in r6)
  const ROUGH: number[][] = kit.scans.map((sc, k) => {
    const L = libs[k][1];
    const out: number[] = [];
    for (let c = 0; c < sc.ncol; c++) {
      const ds: number[] = [];
      for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t++) {
        const v = L.index[t];
        const vv = L.pos[v * 3 + 1] * Q;
        if (vv >= sc.foot[c] && vv <= sc.top[c]) ds.push(L.pos[v * 3 + 2] * Q);
      }
      if (!ds.length) {
        out.push(9);
        continue;
      }
      ds.sort((a, b) => a - b);
      const mean = ds.reduce((a, b) => a + b, 0) / ds.length;
      const nb = Math.max(1, Math.ceil((sc.top[c] - sc.foot[c]) / 0.5));
      const hit = new Uint8Array(nb);
      for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t += 3) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let q = 0; q < 3; q++) {
          const vv = L.pos[L.index[t + q] * 3 + 1] * Q;
          lo = Math.min(lo, vv);
          hi = Math.max(hi, vv);
        }
        for (let j = Math.max(0, Math.floor((lo - sc.foot[c]) / 0.5)); j <= Math.min(nb - 1, Math.floor((hi - sc.foot[c]) / 0.5)); j++) hit[j] = 1;
      }
      const holes = 1 - hit.reduce((a, b) => a + b, 0) / nb;
      out.push(2 * (ds[Math.floor(ds.length * 0.98)] - mean) + (mean - ds[Math.floor(ds.length * 0.02)]) + 12 * holes);
    }
    return out;
  });

  // ---- a chunk's geometry (a sector of a stack's girth, every tier) at a level of the library
  const piecesOf: Piece[][] = [];
  const secsOf: number[] = [];
  function buildChunk(k: number, sec: number, lv: number): KitChunk | null {
    const sh = sheets[k];
    const st = inp.stacks[k];
    const list = (piecesOf[k] ?? []).filter((p) => p.sec === sec);
    if (!sh || !list.length) return null;
      const P: number[] = [];
      // (r7 stacks-near) the vertices before the dive, for the normals only (inp.undive)
      const P0: number[] | null = inp.undive ? [] : null;
      const NR: number[] = [];
      const KM: number[] = [];
      const UV: number[] = [];
      const AT: number[] = [];
      const FN: number[] = [];
      const IX: number[] = [];
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const p of list) {
        const sc = kit.scans[p.k];
        const L = libs[p.k][lv];
        const used: number[] = [];
        const base = P.length / 3;
        const vTop = p.v0 + p.h / p.sv;
        // a ring run anticlockwise (x to z) with the scan's +u along it mirrors the scan's frame: flip unless mirrored
        const flip = !p.mirror;
        const keepV: number[] = [];
        for (let c = Math.max(0, Math.floor(p.u0 - sc.x0)); c < Math.min(sc.ncol, Math.ceil(p.u0 + p.len - sc.x0)); c++) {
          for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t += 3) {
            const a = L.index[t];
            const b = L.index[t + 1];
            const d = L.index[t + 2];
            const cu = (L.pos[a * 3] + L.pos[b * 3] + L.pos[d * 3]) * (Q / 3);
            const cv = (L.pos[a * 3 + 1] + L.pos[b * 3 + 1] + L.pos[d * 3 + 1]) * (Q / 3);
            if (cu < p.u0 || cu > p.u0 + p.len || cv < p.v0 || cv > vTop) continue;
            const tri = [a, b, d];
            for (let q = 0; q < 3; q++) {
              const v = tri[q];
              if (L.remap[v] >= 0) continue;
              L.remap[v] = P.length / 3 - base;
              used.push(v);
              const u = L.pos[v * 3] * Q;
              const vv = L.pos[v * 3 + 1] * Q;
              const dd = L.pos[v * 3 + 2] * Q;
              const al = p.mirror ? p.u0 + p.len - u : u - p.u0;
              const y = p.y + (vv - p.v0) * p.sv;
              // where on the ring: the share of the tier's girth, at this height's own girth
              const ry = Math.max(0, Math.min(sh.NY - 1.001, (y - sh.yLo) / DYS));
              const r0 = Math.min(sh.NY - 2, Math.floor(ry));
              const f = (p.s + al) / p.G;
              const bA = bearingAt(sh, r0, f * sh.G[r0]);
              let bB = bearingAt(sh, r0 + 1, f * sh.G[r0 + 1]);
              if (bB - bA > NB / 2) bB -= NB;
              else if (bA - bB > NB / 2) bB += NB;
              const fr = ry - r0;
              const bb = bA + (bB - bA) * fr;
              const th = (bb / NB) * TAU;
              const Rs = read(sh.R, 1, sh.NY, bb, ry, 0);
              const nx = read(sh.N, 3, sh.NY, bb, ry, 0);
              const ny = read(sh.N, 3, sh.NY, bb, ry, 1);
              const nz = read(sh.N, 3, sh.NY, bb, ry, 2);
              const nl = Math.hypot(nx, ny, nz) || 1;
              const w = read(sh.W, 1, sh.NY, bb, ry, 0);
              const cov = read(sh.C, 1, sh.NY, bb, ry, 0);
              const Rl = read(sh.Rraw, 1, sh.NY, bb, ry, 0);
              // the edges dive behind over the outer half of the overlaps
              const eS = Math.min(al, p.len - al);
              const eY = Math.min(y - p.y, p.y + p.h - y);
              const dive = Math.max(EDGE * (1 - smooth(0, OVER / 2, eS)), EDGE * (1 - smooth(0, TIER.over / 2, eY)));
              const dr = (dd + p.bias) * GAIN;
              const back = RELIEF[0] + (SIL_RELIEF[0] - RELIEF[0]) * w;
              const front = RELIEF[1] + (SIL_RELIEF[1] - RELIEF[1]) * w;
              const rel = dr < 0 ? -back * Math.tanh(-dr / back) : front * Math.tanh(dr / front);
              let out = rel - dive;
              // where the cover falls the rock goes under the loft (which stays where it was there)
              const under = Rl - Rs - inp.sink * cov * (1 - SIL_KEEP * w) - GAP;
              const keep = smooth(0.3, 0.85, cov);
              if (keep < 1 && out > under) out = under + keep * (out - under);
              const px = st.x + Rs * Math.cos(th) + (nx / nl) * out;
              const py = y + (ny / nl) * out;
              const pz = st.z + Rs * Math.sin(th) + (nz / nl) * out;
              P.push(px, py, pz);
              if (P0) {
                let o0 = rel;
                if (keep < 1 && o0 > under) o0 = under + keep * (o0 - under);
                P0.push(px + (nx / nl) * (o0 - out), py + (ny / nl) * (o0 - out), pz + (nz / nl) * (o0 - out));
              }
              // (stacks-3) the far shape the vertex stage morphs to (stacks/kit.ts): on the loft's own outline (the raw
              // sheet), the relief kept at FAR_KEEP, the edges still diving, under the loft where the cover falls
              {
                let oT = FAR_KEEP * rel - dive;
                const underT = -inp.sink * cov * (1 - SIL_KEEP * w) * FAR_SINK - GAP;
                if (keep < 1 && oT > underT) oT = underT + keep * (oT - underT);
                const q = 32767 / MO;
                const cl = (x: number): number => Math.max(-32767, Math.min(32767, Math.round(x * q)));
                KM.push(cl(st.x + Rl * Math.cos(th) + (nx / nl) * oT - px), cl(y + (ny / nl) * oT - py), cl(st.z + Rl * Math.sin(th) + (nz / nl) * oT - pz), Math.round((k / 16) * 32767));
              }
              box[0] = Math.min(box[0], px); box[1] = Math.min(box[1], py); box[2] = Math.min(box[2], pz);
              box[3] = Math.max(box[3], px); box[4] = Math.max(box[4], py); box[5] = Math.max(box[5], pz);
              NR.push(0, 0, 0);
              FN.push(read(sh.NF, 3, sh.NY, bb, ry, 0), read(sh.NF, 3, sh.NY, bb, ry, 1), read(sh.NF, 3, sh.NY, bb, ry, 2));
              UV.push(L.uv[v * 2], 65535 - L.uv[v * 2 + 1]);
              let c0 = read(sh.A, AC, sh.NY, bb, ry, 0);
              let c1 = read(sh.A, AC, sh.NY, bb, ry, 1);
              let c2 = read(sh.A, AC, sh.NY, bb, ry, 2);
              if (inp.debug === 'pieces') {
                const h = ((p.s * 7.13 + p.y * 3.1) * 0.618034) % 1;
                (c0 = 0.05 + 0.5 * h), (c1 = 0.05 + 0.5 * ((h * 7) % 1)), (c2 = 0.05 + 0.5 * ((h * 13) % 1));
              } else if (inp.debug === 'sil') {
                (c0 = 0.05 + 0.6 * w), (c1 = 0.05 + 0.6 * cov), (c2 = 0.05);
              }
              AT.push(c0, c1, c2, read(sh.A, AC, sh.NY, bb, ry, 3), read(sh.A, AC, sh.NY, bb, ry, 4), read(sh.A, AC, sh.NY, bb, ry, 5), w, cov);
              // nothing over the crown's rim (the loft's cap and crown are the stack's top)
              const yt = sh.yTop[Math.round(((bb % NB) + NB) % NB) % NB];
              keepV.push(y > yt - 0.6 ? -1 : cov);
            }
            const i0 = base + L.remap[a];
            const i1 = base + L.remap[flip ? d : b];
            const i2 = base + L.remap[flip ? b : d];
            // nothing of it where none of its corners is covered
            const k0 = keepV[i0 - base], k1 = keepV[i1 - base], k2 = keepV[i2 - base];
            if ((k0 < 0.02 && k1 < 0.02 && k2 < 0.02) || k0 < 0 || k1 < 0 || k2 < 0) continue;
            IX.push(i0, i1, i2);
            const PN = P0 ?? P;
            const ax = PN[i1 * 3] - PN[i0 * 3], ay = PN[i1 * 3 + 1] - PN[i0 * 3 + 1], az = PN[i1 * 3 + 2] - PN[i0 * 3 + 2];
            const bx = PN[i2 * 3] - PN[i0 * 3], by = PN[i2 * 3 + 1] - PN[i0 * 3 + 1], bz = PN[i2 * 3 + 2] - PN[i0 * 3 + 2];
            const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
            for (const i of [i0, i1, i2]) (NR[i * 3] += fx), (NR[i * 3 + 1] += fy), (NR[i * 3 + 2] += fz);
          }
        }
        for (const v of used) L.remap[v] = -1;
        if (inp.detilt) {
          // (r7 stacks-near) the piece's lean: its normals' mean departure from the sheet's, by area
          const n1 = P.length / 3;
          let sx = 0, sy = 0, sz = 0, sw = 0;
          for (let i = base; i < n1; i++) {
            const a = Math.hypot(NR[i * 3], NR[i * 3 + 1], NR[i * 3 + 2]);
            const lf = Math.hypot(FN[i * 3], FN[i * 3 + 1], FN[i * 3 + 2]) || 1;
            if (!a) continue;
            sx += NR[i * 3] - (a * FN[i * 3]) / lf;
            sy += NR[i * 3 + 1] - (a * FN[i * 3 + 1]) / lf;
            sz += NR[i * 3 + 2] - (a * FN[i * 3 + 2]) / lf;
            sw += a;
          }
          if (sw > 0) {
            (sx /= sw), (sy /= sw), (sz /= sw);
            for (let i = base; i < n1; i++) {
              const a = Math.hypot(NR[i * 3], NR[i * 3 + 1], NR[i * 3 + 2]);
              if (!a) continue;
              NR[i * 3] = NR[i * 3] / a - sx;
              NR[i * 3 + 1] = NR[i * 3 + 1] / a - sy;
              NR[i * 3 + 2] = NR[i * 3 + 2] / a - sz;
            }
          }
        }
      }
      if (!IX.length) return null;
      const nvk = P.length / 3;
      const norOut = new Int8Array(nvk * 3);
      const fnor = new Int8Array(nvk * 3);
      const col = new Uint8Array(nvk * 4);
      const lit = new Uint8Array(nvk * 4);
      const u8 = (x: number): number => Math.max(0, Math.min(255, Math.round(x * 255)));
      for (let i = 0; i < nvk; i++) {
        const l = Math.hypot(NR[i * 3], NR[i * 3 + 1], NR[i * 3 + 2]) || 1;
        norOut[i * 3] = Math.round((NR[i * 3] / l) * 127);
        norOut[i * 3 + 1] = Math.round((NR[i * 3 + 1] / l) * 127);
        norOut[i * 3 + 2] = Math.round((NR[i * 3 + 2] / l) * 127);
        const lf = Math.hypot(FN[i * 3], FN[i * 3 + 1], FN[i * 3 + 2]) || 1;
        for (let q = 0; q < 3; q++) fnor[i * 3 + q] = Math.round((FN[i * 3 + q] / lf) * 127);
        // the tint in its square root (8 bits hold the dark rock that way)
        col[i * 4] = u8(Math.sqrt(Math.max(0, AT[i * 8])));
        col[i * 4 + 1] = u8(Math.sqrt(Math.max(0, AT[i * 8 + 1])));
        col[i * 4 + 2] = u8(Math.sqrt(Math.max(0, AT[i * 8 + 2])));
        col[i * 4 + 3] = u8(AT[i * 8 + 3]);
        lit[i * 4] = u8(AT[i * 8 + 4]);
        lit[i * 4 + 1] = u8(AT[i * 8 + 5]);
        lit[i * 4 + 2] = u8(AT[i * 8 + 6]);
        lit[i * 4 + 3] = u8(AT[i * 8 + 7]);
      }
      const ix = nvk > 65535 ? Uint32Array.from(IX) : Uint16Array.from(IX);
      return { stack: st.name, k, sec, level: lv, pos: Float32Array.from(P), kmo: Int16Array.from(KM), nor: norOut, fnor, uv: Uint16Array.from(UV), col, lit, index: ix, tris: IX.length / 3, box };
  }

  // ---- the laying, stack by stack (deterministic)
  let seed = 20261012 + inp.seed;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const H = TIER.step + TIER.over + 2 * TIER.jitter;
  const chunks: KitChunk[] = [];
  const report: LayOutput['report'] = { ms: 0, sheetMs, layMs: 0, pieces: 0, triangles: 0, vertices: 0, stacks: {}, sil: [] };
  const level = Math.max(0, Math.min(1, inp.lod));
  for (let k = 0; k < sheets.length; k++) {
    const sh = sheets[k];
    const st = inp.stacks[k];
    const pieces: Piece[] = [];
    const y0 = inp.level + FOOT - 0.4;
    const nTier = Math.max(1, Math.ceil((sh.top - CAP[1] - y0) / TIER.step));
    const rowOf = (y: number): number => Math.max(0, Math.min(sh.NY - 1, Math.round((y - sh.yLo) / DYS)));
    const Gmax = Math.max(...Array.from(sh.G));
    const nSec = Math.max(1, Math.round(Gmax / 28));
    for (let tier = 0; tier < nTier; tier++) {
      const yT = y0 + tier * TIER.step;
      const Gt = sh.G[rowOf(yT + H / 2)];
      const s0 = -rand() * 6;
      let s = s0;
      const end = s0 + Gt + OVER;
      const mix = MIX[Math.min(MIX.length - 1, Math.floor((tier / Math.max(1, nTier - 1)) * MIX.length))];
      while (s < end - OVER * 0.5) {
        let len = LEN[0] + rand() * (LEN[1] - LEN[0]);
        if (end - (s + len) < LEN[0] * 0.6) len = Math.max(LEN[0] * 0.6, end - s);
        let r = rand();
        let kk = 0;
        while (kk < mix.length - 1 && r > mix[kk]) r -= mix[kk++];
        const sc = kit.scans[kk];
        let best: { u0: number; lo: number; hi: number; cost: number } | null = null;
        for (let tr = 0; tr < 16; tr++) {
          const u0 = sc.x0 + 0.5 + rand() * Math.max(0, sc.x1 - sc.x0 - 1 - len);
          let lo = -Infinity;
          let hi = Infinity;
          let rough = 0;
          for (let c = Math.floor(u0 - sc.x0); c < Math.min(sc.ncol, Math.ceil(u0 + len - sc.x0)); c++) {
            lo = Math.max(lo, sc.foot[c] ?? Infinity);
            hi = Math.min(hi, sc.top[c] ?? -Infinity);
            rough = Math.max(rough, ROUGH[kk][c] ?? 0);
          }
          lo += 0.15;
          hi -= 0.35;
          const cost = Math.max(0, H / 1.25 - (hi - lo)) * 1.2 + rough;
          if (!best || cost < best.cost) best = { u0, lo, hi, cost };
        }
        const avail = Math.max(1, best!.hi - best!.lo);
        const sv = Math.min(1.6, Math.max(1, H / avail));
        const v0 = tier === 0 ? best!.lo : best!.lo + rand() * Math.max(0, avail - H);
        const y = yT - TIER.jitter + (tier === 0 ? 0 : (rand() * 2 - 1) * TIER.jitter);
        const mid = (((s + len / 2) / Gt) % 1 + 1) % 1;
        pieces.push({ k: kk, s, len, y, h: H, u0: best!.u0, v0, sv, mirror: rand() < 0.5, bias: 0, G: Gt, sec: Math.min(nSec - 1, Math.floor(mid * nSec)) });
        s += len - OVER;
      }
    }
    for (const p of pieces) {
      const L = libs[p.k][1];
      const sc = kit.scans[p.k];
      let sum = 0;
      let n = 0;
      for (let c = Math.floor(p.u0 - sc.x0); c < Math.min(sc.ncol, Math.ceil(p.u0 + p.len - sc.x0)); c++) {
        for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t += 3) {
          const v = L.index[t];
          const vv = L.pos[v * 3 + 1] * Q;
          if (vv < p.v0 || vv > p.v0 + p.h / p.sv) continue;
          sum += L.pos[v * 3 + 2] * Q;
          n++;
        }
      }
      p.bias = n ? -sum / n : 0;
    }
    report.pieces += pieces.length;

    piecesOf[k] = pieces;
    secsOf[k] = nSec;
    let stTris = 0;
    for (let sec = 0; sec < nSec; sec++) {
      const ch = buildChunk(k, sec, level);
      if (!ch) continue;
      chunks.push(ch);
      stTris += ch.tris;
      report.vertices += ch.pos.length / 3;
    }
    report.triangles += stTris;
    report.stacks[st.name] = { pieces: pieces.length, triangles: stTris, girth: +Gmax.toFixed(1), top: +sh.top.toFixed(1) };
  }

  // ---- the loft sinks behind the rock where it covers, along its own radius
  const sIdx: number[] = [];
  const sK: number[] = [];
  const sD: number[] = [];
  for (let v = 0; v < nv; v++) {
    const k = vOwner[v];
    if (k < 0 || !sheets[k]) continue;
    const sh = sheets[k];
    const dx = pos[v * 3] - sh.cx;
    const dz = pos[v * 3 + 2] - sh.cz;
    const r = Math.hypot(dx, dz);
    if (r < 1e-3) continue;
    const ry = (pos[v * 3 + 1] - sh.yLo) / DYS;
    if (ry < 0 || ry > sh.NY - 1) continue;
    const bb = (((Math.atan2(dz, dx) / TAU) * NB) % NB + NB) % NB;
    const cov = read(sh.C, 1, sh.NY, bb, ry, 0);
    if (cov <= 0.001) continue;
    const Rl = read(sh.Rraw, 1, sh.NY, bb, ry, 0);
    // only the face itself (not a block standing off it, not the far side of a thin fin)
    const near = 1 - smooth(1.2, 2.2, Math.abs(r - Rl));
    const m = inp.sink * cov * near * (1 - SIL_KEEP * read(sh.W, 1, sh.NY, bb, ry, 0));
    if (m <= 0.001) continue;
    sIdx.push(v);
    sK.push(k);
    sD.push((-dx / r) * m, (-dz / r) * m);
  }
  report.layMs = performance.now() - t0 - sheetMs;

  // ---- his silhouettes from the vantage, before and after (rows of the 3,200 px cover)
  if (inp.sil) {
    const o = new Float64Array(3);
    const sinkOf = new Float32Array(nv * 2);
    for (let i = 0; i < sIdx.length; i++) (sinkOf[sIdx[i] * 2] = sD[i * 2]), (sinkOf[sIdx[i] * 2 + 1] = sD[i * 2 + 1]);
    const rowY = new Map<number, number>();
    const span = (rows: Map<number, [number, number]>, ax: number[], bx: number[], cx: number[], y = NaN): void => {
      const pts = [ax, bx, cx];
      const vmin = Math.ceil(Math.min(ax[1], bx[1], cx[1]));
      const vmax = Math.floor(Math.max(ax[1], bx[1], cx[1]));
      for (let v = vmin; v <= vmax; v++) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let e = 0; e < 3; e++) {
          const p = pts[e];
          const q = pts[(e + 1) % 3];
          if ((p[1] - v) * (q[1] - v) > 0) continue;
          const t = q[1] === p[1] ? 0 : (v - p[1]) / (q[1] - p[1]);
          const u = p[0] + (q[0] - p[0]) * t;
          lo = Math.min(lo, u);
          hi = Math.max(hi, u);
        }
        if (lo > hi) continue;
        if (!Number.isNaN(y) && !rowY.has(v)) rowY.set(v, y);
        const r = rows.get(v);
        if (!r) rows.set(v, [lo, hi]);
        else (r[0] = Math.min(r[0], lo)), (r[1] = Math.max(r[1], hi));
      }
    };
    const proj = (x: number, y: number, z: number): number[] => {
      cam.project(x, y, z, o);
      return [o[0], o[1], o[2]];
    };
    for (let k = 0; k < inp.stacks.length; k++) {
      const st = inp.stacks[k];
      if (!/^[A-D]$/.test(st.name)) continue;
      const before = new Map<number, [number, number]>();
      const after = new Map<number, [number, number]>();
      for (let t = 0; t < nt; t++) {
        if (owner[t] !== k) continue;
        const vs = [index[3 * t], index[3 * t + 1], index[3 * t + 2]];
        const pb = vs.map((v) => proj(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]));
        if (pb.some((p) => p[2] <= 0)) continue;
        span(before, pb[0], pb[1], pb[2], pos[vs[0] * 3 + 1]);
        const pa = vs.map((v) => proj(pos[v * 3] + sinkOf[v * 2], pos[v * 3 + 1], pos[v * 3 + 2] + sinkOf[v * 2 + 1]));
        span(after, pa[0], pa[1], pa[2]);
      }
      for (const ch of chunks) {
        if (ch.stack !== st.name) continue;
        const I = ch.index;
        const Pp = ch.pos;
        for (let t = 0; t < I.length; t += 3) {
          const pa = [I[t], I[t + 1], I[t + 2]].map((v) => proj(Pp[v * 3], Pp[v * 3 + 1], Pp[v * 3 + 2]));
          if (pa.some((p) => p[2] <= 0)) continue;
          span(after, pa[0], pa[1], pa[2]);
        }
      }
      const d: number[] = [];
      let maxL = 0;
      let maxR = 0;
      let outN = 0;
      for (const [v, b] of before) {
        const a = after.get(v);
        if (!a) continue;
        const dl = a[0] - b[0];
        const dR = a[1] - b[1];
        if (Math.abs(dl) > Math.abs(maxL)) maxL = dl;
        if (Math.abs(dR) > Math.abs(maxR)) maxR = dR;
        d.push(Math.max(Math.abs(dl), Math.abs(dR)));
        if (Math.max(Math.abs(dl), Math.abs(dR)) > 3) outN++;
      }
      d.sort((x, y) => x - y);
      const dump: number[][] = [];
      for (const [v, b] of before) {
        const a = after.get(v);
        if (a) dump.push([v, +(rowY.get(v) ?? 0).toFixed(1), +(a[0] - b[0]).toFixed(1), +(a[1] - b[1]).toFixed(1), +b[0].toFixed(1), +b[1].toFixed(1)]);
      }
      report.sil.push({ dump, stack: st.name, rows: d.length, maxL: +maxL.toFixed(2), maxR: +maxR.toFixed(2), p95: +(d[Math.floor(d.length * 0.95)] ?? 0).toFixed(2), out: outN });
    }
  }
  // ---- (stacks-3) the paint atlas: each stack's sheet of the loft's paint, its rows one over another
  const st4: number[] = new Array(inp.stacks.length * 4).fill(0);
  let PH = 0;
  for (let k = 0; k < inp.stacks.length; k++) if (sheets[k]) (st4[k * 4] = sheets[k].cx), (st4[k * 4 + 1] = sheets[k].cz), (st4[k * 4 + 2] = sheets[k].yLo), (st4[k * 4 + 3] = PH), (PH += sheets[k].NY);
  const pa = new Uint16Array(NB * PH * 4);
  const pb = new Uint8Array(NB * PH * 4);
  for (let k = 0; k < inp.stacks.length; k++) {
    const sh = sheets[k];
    if (!sh) continue;
    const o = st4[k * 4 + 3] * NB;
    for (let i = 0; i < sh.NY * NB; i++) {
      const j = (o + i) * 4;
      const A = sh.A;
      pa[j] = half(A[i * AC]), pa[j + 1] = half(A[i * AC + 1]), pa[j + 2] = half(A[i * AC + 2]), pa[j + 3] = half(A[i * AC + 6]);
      const u8 = (x: number): number => Math.max(0, Math.min(255, Math.round(x * 255)));
      pb[j] = u8(A[i * AC + 3]), pb[j + 1] = u8(A[i * AC + 4]), pb[j + 2] = u8(A[i * AC + 7]), pb[j + 3] = u8(A[i * AC + 8]);
    }
  }
  report.ms = performance.now() - t0;
  return { chunks, sinkIdx: Uint32Array.from(sIdx), sinkD: Float32Array.from(sD), sinkK: Uint8Array.from(sK), paint: { w: NB, h: PH, a: pa, b: pb, st: st4 }, report, fine: (k: number, sec: number) => buildChunk(k, sec, 0) };
}
