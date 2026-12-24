// The kit's laying (round seven, r7-kit-walls): everything cliff/kit.ts did on the main thread to lay the scanned rock,
// now in cliff/kit-worker.ts, generalised from the one stretch of wall A to every wall of the cut. kit.ts's head is the
// manual (the rock, the laying, the colour, the levels); this file is its arithmetic. It imports nothing that pulls in
// three (the worker's bundle stays small): what it needs of face.ts (field, offsetAt, pointAt, occAt, bedY, REF) is
// copied here, byte for byte in what it computes, and material.ts's albedos come in the init message.
//
// Runs. A run is a wall's stretch of rock with two ends. `?kitwalls=stretch` lays round six's one run (wall A from the
// gully at s 22.4 to the gully at 226.1, its tiers a fixed eleven from y -1.6) exactly as before; the default lays one
// run per wall, from where the face starts lying on the bake's wall at one cut plane (its `fade` past FADE_END) to the
// same at the other. At a cut plane the ends' runs (END, HIDE) are CUT_SCALE as long: the rock goes under the painted
// face, which lies on the bake's wall there, so the slab's cut face shows the ground's own section (no shell of rock
// standing in front of it), and the painted face's share at the plane stays short. Tiers per piece: from TIER.y0 up,
// as many as the run's highest brink needs; a piece wholly under the sand or the talus, or over the brink, is not laid.
//
// Levels: 0 fine, 1 coarse (kit.bin's two), 2 far (far.bin: the coarse level's vertices under a coarser index,
// pipeline/australia_rock/kit/bake_far.mjs).

/** Round six's stretch (wall A's stations: his frame is s0 to s1; the pieces from gully to gully). */
export const STRETCH = { wall: 'A', s0: 34, s1: 186, lay0: 22.4, lay1: 226.1 };
const END = 14;
const END_DIVE = 1.8;
const HIDE = { in: 3, out: 20, gap: 0.25, sheet: [12, 22] };
/** (r7 look 4) Where the rock's own look comes in at a run's end (kend; kit.ts toFace), in the same metres as HIDE.
 *  The rock comes out of the painted face from HIDE.in to HIDE.out, but the face stays unsunk until HIDE.sheet[0], so
 *  there the relief crosses the face along a ragged line (W5 and every cut end); with the look coming in on the
 *  geometry's ramp the rock showing through it was half the rock's look and stood as an edge. Now the rock keeps the
 *  face's look until the face starts to sink and takes its own over the sink and a little past. `?kitlook4=0`: HIDE's. */
const END_LOOK = [12, 26];
/** (r7) A run ends where the face's fade (face.ts: 1 where it lies on the bake's wall at a cut plane) passes this, and
 *  its ends' runs there are CUT_SCALE of a gully end's. */
const FADE_END = 0.5;
const CUT_SCALE = 0.5;
const TIER = { y0: -1.6, step: 4.6, over: 2.4, jitter: 0.6, n: 11 };
const LEN = [8, 15];
const OVER = 3.0;
const EDGE = 1.5;
export const SINK = 2.2;
const GAIN = 0.55;
const RELIEF = [0.9, 0.5];
/** (r7 look) His softness: the relief's gain and pressing (GAIN, RELIEF) as the look lays them. */
export const RELIEF_LOOK = [0.35, 0.6, 0.35];
const SHEET_SIG = [2, 1];
/** (r7 look 4) The bands on a sunlit wall (W1, wall A's s 400 to 480): the measured sheet bulges 4 m over a few
 *  stations and its heading swings 20 degrees over 40 m, so the rock bent onto it turned to the sun in vertical strips
 *  20 to 30 m apart, and the sheet's sky occlusion dipped at single stations (0.68 at s 454, taken to the power 1.6).
 *  The geometry stays; the light is taken off the bulges: the occlusion the rock reads is blurred along s over `occ`
 *  stations (its sigma), and every vertex normal is turned by the rotation from the sheet's normal (the one the rock
 *  is bent on) to a smoother sheet's (its points blurred along s over `smooth` stations), so the scan's own relief still lights
 *  but the wall's bends at under ~20 m do not. `nrow` is the grid's height step (m), `maxTurn` caps the turn (radians).
 *  At W1 the band measure (the std of the lower wall's column-mean luminance after a 300 px trend) was 6.5 before,
 *  2.26 with the occlusion's blur alone, 1.98 with the turn too (6.3 with the turn alone: the dips were most of it).
 *  Not in `?kitwalls=stretch`; `?kitlook4=0` lays as before; `?kitband=occ:smooth` for trials. */
export const BAND = { occ: 6, smooth: 8, nrow: 1, maxTurn: 0.6 };
export const CHUNK = 24;
const DARK_SPAN = 0.8;
const DARK_MAX = 0.68;
const CH = { stain: [1.14, 0.985, 0.74], stainLow: [1.16, 0.97, 0.8], wash: [1.0, 1.0, 0.96], moss: [0.76, 1.08, 0.9], flow: [0.98, 0.99, 1.17] };
/** (r7) Beyond his frame (the face's photo weight 0) the rock's chroma is taken toward the buff as material.ts takes the
 *  painted face's there (R5.desat, between its near 0.41 and far 0.55; R5.buff), so the far walls read as the same rock
 *  the painted face was calibrated to (his faces at 100 to 300 m in 002 and 008). Not in `?kitwalls=stretch`. */
const DESAT = 0.45;
const BUFF = [1.08, 1.0, 0.76];
/** (r7) The slots and clefts beyond his frame (make_face.py's, which the painted face cuts per pixel: face.ts slotMap)
 *  carved into the rock: a groove each, its floor DEPTH times the slot's own depth back (behind the sunk sheet, whose own
 *  slot then shows in it), its sides from GROOVE[0] to GROOVE[1] of its half-width, its rock darker by DARK and its sky
 *  and beach light down by SHADE (the painted face's slots are its far rock's buttresses and dark recesses, 002 and
 *  008; under the rock they were lost). Not in `?kitwalls=stretch`; `?kitslots=0` leaves them out. */
const SLOT = { depth: 1, groove: [0.45, 1.0], dark: 0.3, shade: 0.5, taper: 2 };
/** (r7 look) The kit's colour fitted to his cover at his vantage (Enter's last 3D frame against the covered frame that
 *  follows it, region by region of his face: kitdebug=units draws the regions): linear gains on the units' albedos the
 *  rock is coloured from (material.ts ALBEDO stays the painted face's), and on his marks. `?kitlook=0` lays the colour as
 *  before (no gains); `?kitfit=gold:r:g:b,...` overrides entries for fitting. */
export const FIT: Record<string, number[]> = {
  gold: [0.96, 1.05, 1.22],
  mid: [1.2, 1.23, 1.28],
  pale: [1.02, 1.12, 1.45],
  grey: [1.25, 1.35, 1.56],
  burrowed: [1.25, 1.35, 1.56],
  dark: [1, 1, 1],
  stain: [1.9],
  flow: [1],
};
const MIX = [
  [0.1, 0.3, 0.6],
  [0.15, 0.35, 0.5],
  [0.2, 0.4, 0.4],
  [0.25, 0.45, 0.3],
  [0.25, 0.45, 0.3],
  [0.3, 0.45, 0.25],
];
/** (r7 look 3) The scans' shares per tier as the look lays them (MIX before; `?kitlook2=0`). coastal_cliff_04 (k 1) is
 *  the blocky one, and every piece carries its scan's foot (the scans are 8.5 to 10 m tall, a piece H = 8.2 m): in _04
 *  that is a 1 m deep notch at v 1 to 3 with a jagged forward layer over it, which stood partway up the wall at every
 *  tier as pale points (wall B, s 68, tier 4). So _04 keeps its share at the foot (tier 0, where its notch is the
 *  undercut foot) and gives most of it to _01 above; where it stays above the foot its window starts NOTCH04 metres
 *  over its foot (the window stretched up to 1.6 to fill the piece). `?kitmix=a:b:c` forces the shares of tiers 1 up. */
const MIX_LOOK2 = [
  [0.1, 0.3, 0.6],
  [0.3, 0.12, 0.58],
  [0.35, 0.12, 0.53],
  [0.35, 0.12, 0.53],
  [0.35, 0.12, 0.53],
  [0.35, 0.12, 0.53],
];
const NOTCH04 = 3.2;
/** Floats a vertex carries besides its position, normal and uv: colour 3, light 4, seaward 2, beach occlusion, s,
 *  (r7) how much of the rock's own look is kept at the ends (1 inside a run, 0 where it is under the painted face), and
 *  (r7 look) his dark stain's darkening (the colour's luminance without it over with it, 1 where there is none: kit.ts
 *  lifts it up close, where the stain map's few pixels a metre read as a smear, into the rock's own recesses). */
export const STRIDE = 13;
/** face.ts REF (the regional bed coordinate's levels). */
const REF = { grey: 21.5, pale: 24.6, c: 32.2, b: 34.6, a: 37.6 };

export interface FaceMetaLite {
  rows: { y0: number; dy: number; n: number };
  station_fields: string[];
  walls: { name: string; stations: number; station_offset: number; offsets_offset: number; kind_offset: number; slots?: { s: number; r0: number; n: number; offset: number }[]; occ?: { offset: number; y0: number; dy: number; n: number }; stain?: { s0: number; ds: number; ns: number; y0: number; dy: number; ny: number; offset: number; channels?: string[] } }[];
}
export interface WallD {
  name: string;
  index: number;
  n: number;
  st: Float32Array;
  off: Int16Array;
  kind: Uint8Array;
  rows: { y0: number; dy: number; n: number };
  occ: Uint8Array | null;
  occRows: { y0: number; dy: number; n: number } | null;
}
export interface Run { wall: number; lay0: number; lay1: number; sc: [number, number] }
interface Level { verts: number; tris: number; pos: number; uv: number; index: number; cols: number }
export interface ScanMeta { id: string; x0: number; x1: number; y0: number; y1: number; ncol: number; top: number[]; foot: number[]; levels: Level[]; mean: number[] }
export interface KitMeta { q: number; scans: ScanMeta[] }
export interface FarMeta { scans: { id: string; tris: number; wide: boolean; index: number; cols: number }[] }
export interface Lib { pos: Int16Array; uv: Uint16Array; index: Uint32Array | Uint16Array; cols: Uint32Array; remap: Int32Array }
export interface Piece { k: number; s: number; len: number; y: number; h: number; u0: number; v0: number; sv: number; mirror: boolean; bias: number; tier: number; id: number; run: number }
export interface ChunkArrays { pos: Float32Array; nor: Float32Array; uv: Float32Array; at: Float32Array; index: Uint16Array | Uint32Array; tris: number; box: number[]; sphere: number[] }
export interface LayParams { mode: 'walls' | 'stretch'; seed: number; sink: number; debug: string | null; albedo: Record<string, number>; slots?: boolean; fit?: Record<string, number[]> | null; relief?: number[] | null; look2?: boolean; mix?: number[] | null; look4?: boolean; band?: number[] | null; shapeBand?: number[] | null }

let F: Record<string, number> = {};
let NF = 0;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hex = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
const mix3 = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function readWalls(meta: FaceMetaLite, buf: ArrayBuffer): WallD[] {
  NF = meta.station_fields.length;
  F = Object.fromEntries(meta.station_fields.map((k, i) => [k, i]));
  return meta.walls.map((w, index) => ({
    name: w.name,
    index,
    n: w.stations,
    st: new Float32Array(buf, w.station_offset, w.stations * NF),
    off: new Int16Array(buf, w.offsets_offset, w.stations * meta.rows.n),
    kind: new Uint8Array(buf, w.kind_offset, w.stations * meta.rows.n),
    rows: meta.rows,
    occ: w.occ ? new Uint8Array(buf, w.occ.offset, w.stations * w.occ.n * 2) : null,
    occRows: w.occ ? { y0: w.occ.y0, dy: w.occ.dy, n: w.occ.n } : null,
  }));
}

// ---- face.ts's field, copied
function field(w: WallD, s: number, k: number): number {
  const i = Math.max(0, Math.min(w.n - 1, s));
  const i0 = Math.min(w.n - 2, Math.floor(i));
  const f = i - i0;
  return w.st[i0 * NF + k] * (1 - f) + w.st[(i0 + 1) * NF + k] * f;
}
function offsetAt(w: WallD, s: number, y: number): number {
  const { y0, dy, n } = w.rows;
  const i = Math.max(0, Math.min(w.n - 1, s));
  const i0 = Math.min(w.n - 2, Math.floor(i));
  const fi = i - i0;
  const r = Math.max(0, Math.min(n - 1, (y - y0) / dy));
  const r0 = Math.min(n - 2, Math.floor(r));
  const fr = r - r0;
  const a = w.off[i0 * n + r0] * (1 - fr) + w.off[i0 * n + r0 + 1] * fr;
  const b = w.off[(i0 + 1) * n + r0] * (1 - fr) + w.off[(i0 + 1) * n + r0 + 1] * fr;
  return (a * (1 - fi) + b * fi) * 0.01;
}
/** face.ts pointAt's point (the field's, no relief), into out. */
function pointAt(w: WallD, s: number, y: number, out: number[]): number[] {
  const lo = field(w, s, F.y_lo);
  const hi = field(w, s, F.y_hi);
  const yy = Math.min(hi, Math.max(lo, y));
  const o = offsetAt(w, s, yy);
  out[0] = field(w, s, F.x) + field(w, s, F.nx) * o;
  out[1] = yy;
  out[2] = field(w, s, F.z) + field(w, s, F.nz) * o;
  return out;
}
function occAt(w: WallD, s: number, y: number, ch: number): number {
  if (!w.occ || !w.occRows) return 1;
  const { y0, dy, n } = w.occRows;
  const i = Math.max(0, Math.min(w.n - 1, s));
  const i0 = Math.min(w.n - 2, Math.floor(i));
  const fi = i - i0;
  const r = Math.max(0, Math.min(n - 1, (y - y0) / dy));
  const r0 = Math.min(n - 2, Math.floor(r));
  const fr = r - r0;
  const o = w.occ;
  const a = o[(i0 * n + r0) * 2 + ch] * (1 - fr) + o[(i0 * n + r0 + 1) * 2 + ch] * fr;
  const b = o[((i0 + 1) * n + r0) * 2 + ch] * (1 - fr) + o[((i0 + 1) * n + r0 + 1) * 2 + ch] * fr;
  return (a * (1 - fi) + b * fi) / 255;
}
function bedY(y: number, grey: number, pale: number, c: number, b: number, a: number): number {
  const ks = [grey, Math.max(pale, grey + 0.5), Math.max(c, pale + 1), Math.max(b, c + 0.5), Math.max(a, b + 0.5)];
  const rs = [REF.grey, REF.pale, REF.c, REF.b, REF.a];
  if (y <= ks[0]) return y - ks[0] + rs[0];
  for (let i = 0; i < 4; i++) if (y <= ks[i + 1]) return rs[i] + ((y - ks[i]) / (ks[i + 1] - ks[i])) * (rs[i + 1] - rs[i]);
  return y - ks[4] + rs[4];
}

// ---- runs, the sink, the sheet
export function runsFor(mode: 'walls' | 'stretch', walls: WallD[]): Run[] {
  if (mode === 'stretch') {
    const A = walls.findIndex((w) => w.name === STRETCH.wall);
    return A < 0 ? [] : [{ wall: A, lay0: STRETCH.lay0, lay1: STRETCH.lay1, sc: [1, 1] }];
  }
  return walls.map((w, wall) => {
    // where the fade passes FADE_END from each end (linear between stations); an end with no fade is open
    let lay0 = 0;
    let lay1 = w.n - 1;
    const f = (s: number): number => field(w, s, F.fade);
    const cut0 = f(0) >= FADE_END;
    const cut1 = f(w.n - 1) >= FADE_END;
    if (cut0) for (let s = 0; s < w.n - 1; s++) if (f(s + 1) < FADE_END) {
      lay0 = s + (f(s) - FADE_END) / Math.max(1e-6, f(s) - f(s + 1));
      break;
    }
    if (cut1) for (let s = w.n - 1; s > 0; s--) if (f(s - 1) < FADE_END) {
      lay1 = s - (f(s) - FADE_END) / Math.max(1e-6, f(s) - f(s - 1));
      break;
    }
    return { wall, lay0, lay1, sc: [cut0 ? CUT_SCALE : 1, cut1 ? CUT_SCALE : 1] as [number, number] };
  });
}
/** How far s is from its run's nearer end, in a gully end's metres (the ends' runs are shorter at a cut plane). */
const eEndOf = (r: Run, s: number): number => Math.min((s - r.lay0) / r.sc[0], (r.lay1 - s) / r.sc[1]);

/** The old sheet sunk SINK behind the run (its face rows), coming back at the ends over HIDE.sheet. In place. */
export function sinkWall(w: WallD, r: Run, sink: number): void {
  const nr = w.rows.n;
  for (let i = Math.max(0, Math.floor(r.lay0) - 2); i <= Math.min(w.n - 1, Math.ceil(r.lay1) + 2); i++) {
    const k = smooth(r.lay0 + HIDE.sheet[0] * r.sc[0], r.lay0 + HIDE.sheet[1] * r.sc[0], i) * (1 - smooth(r.lay1 - HIDE.sheet[1] * r.sc[1], r.lay1 - HIDE.sheet[0] * r.sc[1], i));
    if (k <= 0) continue;
    for (let rr = 0; rr < nr; rr++) if (w.kind[i * nr + rr] === 0) w.off[i * nr + rr] -= Math.round(sink * 100 * k);
  }
}

/** The sheet the laying reads: the measured one (unsunk), its face rows blurred over SHEET_SIG (rows under and over the
 *  face first take the nearest face row's offset, so the talus and the cap do not bleed in). */
function blurredSheet(w: WallD, r: Run, occSig = 0): WallD {
  const sheet: WallD = { ...w, off: w.off.slice() };
  const nr0 = w.rows.n;
  const a0 = Math.max(0, Math.floor(r.lay0) - 10);
  const a1 = Math.min(w.n - 1, Math.ceil(r.lay1) + 10);
  const ns = a1 - a0 + 1;
  const col = new Float32Array(ns * nr0);
  for (let i = a0; i <= a1; i++) {
    let lo = -1;
    let hi = -1;
    for (let q = 0; q < nr0; q++) if (w.kind[i * nr0 + q] === 0) (lo < 0 && (lo = q)), (hi = q);
    for (let q = 0; q < nr0; q++) col[(i - a0) * nr0 + q] = w.off[i * nr0 + (lo < 0 ? q : Math.max(lo, Math.min(hi, q)))];
  }
  const blur = (src: Float32Array, along: boolean, sig: number): Float32Array => {
    const out = new Float32Array(src.length);
    const R = Math.ceil(sig * 2.5);
    const kern = new Float32Array(2 * R + 1);
    for (let t = -R; t <= R; t++) kern[t + R] = Math.exp((-t * t) / (2 * sig * sig));
    for (let i = 0; i < ns; i++) for (let q = 0; q < nr0; q++) {
      let sum = 0;
      let wt = 0;
      for (let t = -R; t <= R; t++) {
        const ii = along ? Math.max(0, Math.min(ns - 1, i + t)) : i;
        const qq = along ? q : Math.max(0, Math.min(nr0 - 1, q + t));
        const k = kern[t + R];
        sum += src[ii * nr0 + qq] * k;
        wt += k;
      }
      out[i * nr0 + q] = sum / wt;
    }
    return out;
  };
  const sm2 = blur(blur(col, true, SHEET_SIG[0]), false, SHEET_SIG[1] / w.rows.dy);
  for (let i = a0; i <= a1; i++) for (let q = 0; q < nr0; q++) if (w.kind[i * nr0 + q] === 0) sheet.off[i * nr0 + q] = Math.round(sm2[(i - a0) * nr0 + q]);
  if (occSig > 0 && w.occ && w.occRows) {
    // (r7 look 4) the sky occlusion the rock reads, blurred along s over BAND.occ stations (a copy; the face keeps its own)
    const no = w.occRows.n;
    const R = Math.ceil(occSig * 2.5);
    const kern = new Float32Array(2 * R + 1);
    for (let t = -R; t <= R; t++) kern[t + R] = Math.exp((-t * t) / (2 * occSig * occSig));
    const occ = w.occ.slice();
    for (let i = a0; i <= a1; i++) for (let q = 0; q < no * 2; q++) {
      let sum = 0;
      let wt = 0;
      for (let t = -R; t <= R; t++) {
        const ii = Math.max(0, Math.min(w.n - 1, i + t));
        sum += w.occ[ii * no * 2 + q] * kern[t + R];
        wt += kern[t + R];
      }
      occ[i * no * 2 + q] = Math.round(sum / wt);
    }
    sheet.occ = occ;
  }
  return sheet;
}

/** (r7 look 4) BAND's grid on a run: per station and per BAND.nrow metres of height, the normal of the sheet the rock
 *  is bent on (nB) and of that sheet's points blurred along s over `sig` stations (nS), both turned out to sea. */
interface Bend { a0: number; ns: number; y0: number; dy: number; nk: number; nB: Float32Array; nS: Float32Array }
function bendGrid(sheet: WallD, r: Run, sig: number, shapeBand?: number[] | null): Bend {
  const R = Math.ceil(sig * 2.5);
  const a0 = Math.max(0, Math.floor(r.lay0) - 4);
  const a1 = Math.min(sheet.n - 1, Math.ceil(r.lay1) + 4);
  const ns = a1 - a0 + 1;
  const dy = BAND.nrow;
  const y0 = sheet.rows.y0;
  const nk = Math.floor((sheet.rows.n - 1) * sheet.rows.dy / dy) + 1;
  const P = new Float32Array(ns * nk * 3);
  const q = [0, 0, 0];
  for (let i = 0; i < ns; i++) for (let k = 0; k < nk; k++) {
    pointAt(sheet, a0 + i, y0 + k * dy, q);
    P.set(q, (i * nk + k) * 3);
  }
  const kern0 = new Float32Array(2 * R + 1);
  for (let t = -R; t <= R; t++) kern0[t + R] = Math.exp((-t * t) / (2 * sig * sig));
  const PS = new Float32Array(P.length);
  for (let i = 0; i < ns; i++) {
    // (?wallshape=1; cliff/shape.ts) on wall A's reshaped stretch the turn is off bends under shapeBand[4] stations only
    let kern = kern0;
    if (shapeBand && sheet.name === 'A') {
      const sa = a0 + i;
      const wS = smooth(shapeBand[0], shapeBand[1], sa) * (1 - smooth(shapeBand[2], shapeBand[3], sa));
      if (wS > 0) {
        const sg = sig + (shapeBand[4] - sig) * wS;
        kern = new Float32Array(2 * R + 1);
        for (let t = -R; t <= R; t++) kern[t + R] = Math.exp((-t * t) / (2 * sg * sg));
      }
    }
    let wt = 0;
    for (let t = -R; t <= R; t++) if (i + t >= 0 && i + t < ns) wt += kern[t + R];
    for (let k = 0; k < nk; k++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let t = -R; t <= R; t++) if (i + t >= 0 && i + t < ns) sum += P[((i + t) * nk + k) * 3 + c] * kern[t + R];
      PS[(i * nk + k) * 3 + c] = sum / wt;
    }
  }
  const normals = (X: Float32Array): Float32Array => {
    const N = new Float32Array(X.length);
    for (let i = 0; i < ns; i++) {
      const im = Math.max(0, i - 1);
      const ip = Math.min(ns - 1, i + 1);
      const nx = field(sheet, a0 + i, F.nx);
      const nz = field(sheet, a0 + i, F.nz);
      for (let k = 0; k < nk; k++) {
        const km = Math.max(0, k - 1);
        const kp = Math.min(nk - 1, k + 1);
        const o = (i * nk + k) * 3;
        const sx = X[(ip * nk + k) * 3] - X[(im * nk + k) * 3];
        const sy = X[(ip * nk + k) * 3 + 1] - X[(im * nk + k) * 3 + 1];
        const sz = X[(ip * nk + k) * 3 + 2] - X[(im * nk + k) * 3 + 2];
        const ux = X[(i * nk + kp) * 3] - X[(i * nk + km) * 3];
        const uy = (kp - km) * dy;
        const uz = X[(i * nk + kp) * 3 + 2] - X[(i * nk + km) * 3 + 2];
        let cx = sy * uz - sz * uy;
        let cy = sz * ux - sx * uz;
        let cz = sx * uy - sy * ux;
        const l = Math.hypot(cx, cy, cz) || 1;
        const sg = cx * nx + cz * nz < 0 ? -1 / l : 1 / l;
        cx *= sg;
        cy *= sg;
        cz *= sg;
        N[o] = cx;
        N[o + 1] = cy;
        N[o + 2] = cz;
      }
    }
    return N;
  };
  return { a0, ns, y0, dy, nk, nB: normals(P), nS: normals(PS) };
}
/** Bilinear in a Bend's grid, into out (not normalised). */
function bendAt(b: Bend, N: Float32Array, s: number, y: number, out: number[]): void {
  const fi = Math.max(0, Math.min(b.ns - 1, s - b.a0));
  const i0 = Math.min(b.ns - 2, Math.floor(fi));
  const a = fi - i0;
  const fk = Math.max(0, Math.min(b.nk - 1, (y - b.y0) / b.dy));
  const k0 = Math.min(b.nk - 2, Math.floor(fk));
  const c = fk - k0;
  const o00 = (i0 * b.nk + k0) * 3;
  const o10 = o00 + b.nk * 3;
  const w00 = (1 - a) * (1 - c), w01 = (1 - a) * c, w10 = a * (1 - c), w11 = a * c;
  for (let j = 0; j < 3; j++) out[j] = N[o00 + j] * w00 + N[o00 + 3 + j] * w01 + N[o10 + j] * w10 + N[o10 + 3 + j] * w11;
}

/** (r7 look 4) Turns normal i of N (unit) by the rotation taking TB's first normal for it to its second (BAND). */
function turn(N: number[], i: number, TB: number[]): void {
  const o = i * 6;
  let ax = TB[o], ay = TB[o + 1], az = TB[o + 2];
  let bx = TB[o + 3], by = TB[o + 4], bz = TB[o + 5];
  const la = Math.hypot(ax, ay, az) || 1;
  const lb = Math.hypot(bx, by, bz) || 1;
  (ax /= la), (ay /= la), (az /= la), (bx /= lb), (by /= lb), (bz /= lb);
  // the axis a x b, its sine and cosine; the angle capped at BAND.maxTurn
  let kx = ay * bz - az * by, ky = az * bx - ax * bz, kz = ax * by - ay * bx;
  const sn = Math.hypot(kx, ky, kz);
  if (sn < 1e-6) return;
  (kx /= sn), (ky /= sn), (kz /= sn);
  const th = Math.min(Math.atan2(sn, ax * bx + ay * by + az * bz), BAND.maxTurn);
  const c = Math.cos(th);
  const s = Math.sin(th);
  const vx = N[i * 3], vy = N[i * 3 + 1], vz = N[i * 3 + 2];
  const kv = kx * vx + ky * vy + kz * vz;
  N[i * 3] = vx * c + (ky * vz - kz * vy) * s + kx * kv * (1 - c);
  N[i * 3 + 1] = vy * c + (kz * vx - kx * vz) * s + ky * kv * (1 - c);
  N[i * 3 + 2] = vz * c + (kx * vy - ky * vx) * s + kz * kv * (1 - c);
}

// ---- the laying
export interface Laid {
  runs: Run[];
  pieces: Piece[];
  chunks: { id: number; run: number; s0: number; pieces: Piece[] }[];
  handed: number[];
  build: (list: Piece[], level: number) => ChunkArrays | null;
}

export function lay(meta: FaceMetaLite, buf: ArrayBuffer, kit: KitMeta, bytes: Uint8Array, far: FarMeta | null, farBytes: Uint8Array | null, P: LayParams): Laid {
  // the walls as measured (the sheets read these), and as the face will draw them (the sink; the ends read these)
  const raw = readWalls(meta, buf);
  const walls = readWalls(meta, buf.slice(0));
  const runs = runsFor(P.mode, raw);
  const sheets = new Map<number, WallD>();
  // (r7 look 4) BAND: the occlusion blurred along s, and the normals' turn off the sheet's bends
  const bandOn = !!P.look4 && P.mode !== 'stretch';
  const bandQ = [P.band?.[0] ?? BAND.occ, P.band?.[1] ?? BAND.smooth];
  const bends = new Map<number, Bend>();
  for (const r of runs) {
    sheets.set(r.wall, blurredSheet(raw[r.wall], r, bandOn ? bandQ[0] : 0));
    sinkWall(walls[r.wall], r, P.sink);
    if (bandOn && bandQ[1] > 0) bends.set(r.wall, bendGrid(sheets.get(r.wall)!, r, bandQ[1], P.shapeBand));
  }

  // his cover's marks (make_face.py's stain map), on whichever wall has them
  const stains = meta.walls.map((w) => {
    const sm = w.stain;
    if (!sm) return null;
    const nc = sm.channels?.length ?? 3;
    return { sm, nc, data: new Uint8Array(buf, sm.offset, sm.ns * sm.ny * nc) };
  });
  const stainAt = (wi: number, s: number, y: number, out: number[]): void => {
    out[0] = out[1] = out[2] = out[3] = 0;
    const S = stains[wi];
    if (!S) return;
    const { sm, nc, data } = S;
    const fs = (s - sm.s0) / sm.ds;
    const fy = (y - sm.y0) / sm.dy;
    if (fs < 0 || fy < 0 || fs > sm.ns - 1 || fy > sm.ny - 1) return;
    const i = Math.min(sm.ns - 2, Math.floor(fs));
    const j = Math.min(sm.ny - 2, Math.floor(fy));
    const a = fs - i;
    const b = fy - j;
    for (let c = 0; c < nc; c++) {
      const at = (ii: number, jj: number): number => data[(jj * sm.ns + ii) * nc + c];
      out[c] = (at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b) / 255;
    }
  };

  // (r7) the slots, per wall: centre offset, half-width and depth per occ row (cm)
  const slotsOn = P.mode !== 'stretch' && P.slots !== false;
  const slots = meta.walls.map((w) => (w.slots ?? []).filter((sl) => sl.n >= 2).map((sl) => ({ s: sl.s, r0: sl.r0, n: sl.n, v: new Int16Array(buf, sl.offset, sl.n * 3) })));
  const groove = { g: 0, d: 0 };
  const grooveAt = (w: WallD, s: number, y: number): void => {
    groove.g = groove.d = 0;
    if (!w.occRows) return;
    const fr = (y - w.occRows.y0) / w.occRows.dy;
    for (const sl of slots[w.index]) {
      if (Math.abs(s - sl.s) > 6) continue;
      const q = fr - sl.r0;
      if (q < 0 || q > sl.n - 1) continue;
      const q0 = Math.min(sl.n - 2, Math.floor(q));
      const f = q - q0;
      const at = (o: number): number => (sl.v[o + q0] * (1 - f) + sl.v[o + q0 + 1] * f) * 0.01;
      const e = Math.abs(s - (sl.s + at(0))) / Math.max(0.3, at(sl.n));
      const g = (1 - smooth(SLOT.groove[0], SLOT.groove[1], e)) * smooth(0, SLOT.taper, q) * smooth(0, SLOT.taper, sl.n - 1 - q);
      if (g > groove.g) (groove.g = g), (groove.d = at(2 * sl.n));
    }
  };

  const Q = kit.q;
  const libs: Lib[][] = kit.scans.map((sc, k) => {
    const L = sc.levels.map((Lv) => ({
      pos: new Int16Array(bytes.buffer, bytes.byteOffset + Lv.pos, Lv.verts * 3),
      uv: new Uint16Array(bytes.buffer, bytes.byteOffset + Lv.uv, Lv.verts * 2),
      index: new Uint32Array(bytes.buffer, bytes.byteOffset + Lv.index, Lv.tris * 3) as Uint32Array | Uint16Array,
      cols: new Uint32Array(bytes.buffer, bytes.byteOffset + Lv.cols, sc.ncol + 1),
      remap: new Int32Array(Lv.verts).fill(-1),
    }));
    const fm = far?.scans[k];
    if (fm && farBytes) {
      const c = L[1];
      L.push({
        pos: c.pos,
        uv: c.uv,
        index: fm.wide ? new Uint32Array(farBytes.buffer, farBytes.byteOffset + fm.index, fm.tris * 3) : new Uint16Array(farBytes.buffer, farBytes.byteOffset + fm.index, fm.tris * 3),
        cols: new Uint32Array(farBytes.buffer, farBytes.byteOffset + fm.cols, sc.ncol + 1),
        remap: new Int32Array(c.remap.length).fill(-1),
      });
    }
    return L;
  });

  // (r2) each scan's roughness per 1 m column (its coarse level)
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

  let seed = 20260317 + P.seed;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pieces: Piece[] = [];
  const H = TIER.step + TIER.over + 2 * TIER.jitter;
  runs.forEach((run, ri) => {
    const w = walls[run.wall];
    // (r7) the tiers the run's highest brink needs (the stretch: round six's eleven)
    let top = -Infinity;
    for (let s = Math.max(0, Math.floor(run.lay0)); s <= Math.min(w.n - 1, Math.ceil(run.lay1)); s++) top = Math.max(top, field(w, s, F.y_brink));
    const nt = P.mode === 'stretch' ? TIER.n : Math.ceil((top + 0.5 - TIER.y0) / TIER.step);
    for (let tier = 0; tier < nt; tier++) {
      const yT = TIER.y0 + tier * TIER.step;
      let s = run.lay0 - rand() * 6;
      while (s < run.lay1) {
        let len = LEN[0] + rand() * (LEN[1] - LEN[0]);
        if (run.lay1 - (s + len) < LEN[0] * 0.6) len = Math.max(LEN[0] * 0.6, run.lay1 - s + 0.5);
        // (r7) a piece wholly under the sand or the talus, or wholly over the brink, is not laid
        if (P.mode !== 'stretch') {
          let foot = Infinity;
          let brink = -Infinity;
          for (let q = Math.max(0, s); q <= Math.min(w.n - 1, s + len); q += 1) {
            foot = Math.min(foot, Math.max(field(w, q, F.y_ground) - 1.2, field(w, q, F.talus_top)));
            brink = Math.max(brink, field(w, q, F.y_brink) + 0.5);
          }
          if (yT - TIER.jitter + H < foot || yT - TIER.jitter > brink) {
            s += len - OVER;
            continue;
          }
        }
        const wts = P.look2 && P.mix && tier > 0 ? P.mix : (P.look2 ? MIX_LOOK2 : MIX)[Math.min(tier, MIX.length - 1)];
        let r = rand();
        let k = 0;
        while (k < wts.length - 1 && r > wts[k]) r -= wts[k++];
        const sc = kit.scans[k];
        let best: { u0: number; lo: number; hi: number; cost: number } | null = null;
        for (let tr = 0; tr < 16; tr++) {
          const u0 = sc.x0 + 0.5 + rand() * Math.max(0, sc.x1 - sc.x0 - 1 - len);
          let lo = -Infinity;
          let hi = Infinity;
          let rough = 0;
          for (let c = Math.floor(u0 - sc.x0); c < Math.min(sc.ncol, Math.ceil(u0 + len - sc.x0)); c++) {
            lo = Math.max(lo, sc.foot[c] ?? Infinity);
            hi = Math.min(hi, sc.top[c] ?? -Infinity);
            rough = Math.max(rough, ROUGH[k][c] ?? 0);
          }
          lo += 0.15;
          hi -= 0.35;
          const cost = Math.max(0, H / 1.25 - (hi - lo)) * 1.2 + rough;
          if (!best || cost < best.cost) best = { u0, lo, hi, cost };
        }
        // (r7 look 3) _04 above the foot: its window from over its notch
        if (P.look2 && k === 1 && tier > 0) best!.lo = Math.min(best!.lo + NOTCH04, best!.hi + 0.35 - H / 1.6);
        const avail = Math.max(1, best!.hi - best!.lo);
        const sv = Math.min(1.6, Math.max(1, H / avail));
        const v0 = tier === 0 ? best!.lo : best!.lo + rand() * Math.max(0, avail - H);
        const y = yT - TIER.jitter + (tier === 0 ? 0 : (rand() * 2 - 1) * TIER.jitter);
        pieces.push({ k, s, len, y, h: H, u0: best!.u0, v0, sv, mirror: rand() < 0.5, bias: 0, tier, id: pieces.length, run: ri });
        s += len - OVER;
      }
    }
  });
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

  // the frame per run: which way +s runs against the scans' +x (a reflection flips the winding)
  const handed = runs.map((r) => {
    const w = walls[r.wall];
    const sMid = P.mode === 'stretch' ? (STRETCH.s0 + STRETCH.s1) / 2 : (r.lay0 + r.lay1) / 2;
    const tx = field(w, sMid + 0.5, F.x) - field(w, sMid - 0.5, F.x);
    const tz = field(w, sMid + 0.5, F.z) - field(w, sMid - 0.5, F.z);
    return -tz * field(w, sMid, F.nx) + tx * field(w, sMid, F.nz) >= 0 ? 1 : -1;
  });

  // ---- colour of the face at (s, y): the units, and his marks
  const AL = P.albedo;
  const FT = P.fit ?? null;
  const fit = (k: string, h: number): [number, number, number] => {
    const c = hex(h);
    const g = FT?.[k];
    return g ? [c[0] * g[0], c[1] * g[1], c[2] * g[2]] : c;
  };
  const C = { gold: fit('gold', AL.gold), goldDeep: fit('gold', AL.goldDeep), pale: fit('pale', AL.pale), burrowed: fit('burrowed', AL.burrowed), grey: fit('grey', AL.grey), dark: fit('dark', AL.dark) };
  // the band between the pale bed and the gold face (the gold greyed), fitted on its own
  const gm = FT?.mid ?? [1, 1, 1];
  const fStain = FT?.stain?.[0] ?? 1;
  const fFlow = FT?.flow?.[0] ?? 1;
  const st = [0, 0, 0, 0];
  /** (r7 look) kitdebug=units: the region a vertex is in, as a flat colour (the fit's masks). */
  const UNIT = { low: [0, 1, 0], pale: [1, 1, 1], mid: [1, 1, 0], gold: [1, 0, 0], dark: [0, 0, 1], stain: [1, 0, 1], seep: [0, 1, 1] };
  let stained = 1;
  const colourAt = (w: WallD, s: number, y: number, out: Float32Array): void => {
    stained = 1;
    const yb = bedY(y, field(w, s, F.y_grey), field(w, s, F.y_pale), field(w, s, F.bed_c), field(w, s, F.bed_b), field(w, s, F.bed_a));
    const g1 = 0.5 + 0.5 * Math.sin(s * 0.19 + Math.sin(s * 0.051) * 3);
    const gold = mix3(C.goldDeep, C.gold, 0.25 + 0.6 * g1);
    const lower = mix3(C.grey, C.burrowed, smooth(REF.grey - 6.5, REF.grey - 4, yb) * 0.75);
    const m0 = smooth(REF.grey - 0.2, REF.grey + 0.2, yb);
    const m1 = smooth(REF.grey + 1.1, REF.grey + 1.6, yb);
    const m2 = smooth(REF.pale - 0.1, REF.pale + 0.5, yb);
    let f = mix3(lower, C.pale, m0);
    const gg = mix3(gold, C.grey, 0.35);
    f = mix3(f, [gg[0] * gm[0], gg[1] * gm[1], gg[2] * gm[2]], m1);
    f = mix3(f, gold, m2);
    const pulse = (a: number, b: number): number => smooth(a - 0.15, a + 0.15, yb) * (1 - smooth(b - 0.15, b + 0.15, yb));
    f = f.map((c) => c * (1 - pulse(REF.pale - 0.55, REF.pale - 0.15) * 0.45)) as [number, number, number];
    const darks = Math.min(1, pulse(REF.a - 0.25, REF.a + 0.25) + pulse(REF.b - 0.15, REF.b + 0.15) + pulse(REF.b + 0.62, REF.b + 0.88) + pulse(REF.c - 0.22, REF.c + 0.22));
    f = mix3(f, C.dark, darks * 0.3);
    stainAt(w.index, s, y, st);
    st[0] *= fStain;
    st[2] *= fFlow;
    if (P.debug === 'units') {
      const wl = 1 - m0;
      const ws = [wl, m0 * (1 - m1) * (1 - m2), m1 * (1 - m2), m2];
      let u = UNIT[(['low', 'pale', 'mid', 'gold'] as const)[ws.indexOf(Math.max(...ws))]];
      if (darks > 0.5) u = UNIT.dark;
      if (st[2] * 1.3 > 0.5) u = UNIT.seep;
      if (st[0] * DARK_SPAN > 0.35) u = UNIT.stain;
      out[0] = u[0];
      out[1] = u[1];
      out[2] = u[2];
      return;
    }
    const lowerK = 1 - smooth(REF.grey - 1, REF.grey + 2, yb);
    let kept = 1;
    const veil = (aIn: number, green: number, chroma: number[], reach: number): void => {
      const a = Math.max(0, Math.min(aIn, Math.max(0, 1 - (1 - DARK_MAX) / kept)));
      kept *= 1 - a;
      const lum = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
      const tint = mix3(chroma, CH.moss, Math.min(1, green)).map((c) => c * lum);
      f = mix3(f, tint, smooth(0, reach, a) * 0.8).map((c) => c * (1 - a)) as [number, number, number];
    };
    veil(st[3] * lowerK, 0, CH.wash, 0.3);
    const l0 = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
    veil(st[0] * DARK_SPAN, st[1] * 1.4, mix3(CH.stain, CH.stainLow, lowerK), 0.55);
    stained = Math.min(8, l0 / Math.max(1e-4, 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]));
    const lum = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
    f = mix3(f, CH.flow.map((c) => c * lum * 1.18), Math.min(1, st[2] * 1.3) * 0.6);
    if (P.mode !== 'stretch') {
      // (r7) beyond his frame, the chroma toward the buff as the painted face's (DESAT)
      const out = 1 - Math.max(0, Math.min(1, field(w, s, F.photo)));
      if (out > 0) {
        const l = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
        const bl = 0.2126 * BUFF[0] + 0.7152 * BUFF[1] + 0.0722 * BUFF[2];
        f = mix3(f, BUFF.map((c) => (c * l) / bl), DESAT * out);
      }
    }
    out[0] = f[0];
    out[1] = f[1];
    out[2] = f[2];
  };

  // ---- a chunk's geometry at a level (all its pieces on one run)
  const debug = P.debug;
  // (r7 look) the relief's gain and its pressing (kit.ts LOOK; GAIN and RELIEF without it)
  const [RG, R0, R1] = P.relief ?? [GAIN, RELIEF[0], RELIEF[1]];
  const q0 = [0, 0, 0];
  const q1 = [0, 0, 0];
  const qo = [0, 0, 0];
  const tb0 = [0, 0, 0];
  const tb1 = [0, 0, 0];
  const build = (list: Piece[], level: number): ChunkArrays | null => {
    if (!list.length) return null;
    const run = runs[list[0].run];
    const A = walls[run.wall];
    const sheet = sheets.get(run.wall)!;
    const bend = bends.get(run.wall) ?? null;
    const TB: number[] = [];
    const hd = handed[list[0].run];
    // (r7) the grain's s runs the same way against the wall's normal on every run (the shader's frame is the first
    // run's); a run the other way round carries -s, 2000 m off
    const sSign = hd === handed[0] ? 1 : -1;
    const sOff = run.wall === runs[0].wall ? 0 : 1000 * (run.wall + 1);
    const PS: number[] = [];
    const NR: number[] = [];
    const UV: number[] = [];
    const AT: number[] = [];
    const IX: number[] = [];
    const col = new Float32Array(3);
    for (const p of list) {
      const sc = kit.scans[p.k];
      const L = libs[p.k][Math.min(level, libs[p.k].length - 1)];
      const used: number[] = [];
      const base = PS.length / 3;
      const vTop = p.v0 + p.h / p.sv;
      const flip = (p.mirror ? -1 : 1) * hd < 0;
      for (let c = Math.max(0, Math.floor(p.u0 - sc.x0)); c < Math.min(sc.ncol, Math.ceil(p.u0 + p.len - sc.x0)); c++) {
        for (let t = L.cols[c] * 3; t < L.cols[c + 1] * 3; t += 3) {
          const a = L.index[t];
          const b = L.index[t + 1];
          const d = L.index[t + 2];
          const cu = (L.pos[a * 3] + L.pos[b * 3] + L.pos[d * 3]) * (Q / 3);
          const cv = (L.pos[a * 3 + 1] + L.pos[b * 3 + 1] + L.pos[d * 3 + 1]) * (Q / 3);
          if (cu < p.u0 || cu > p.u0 + p.len || cv < p.v0 || cv > vTop) continue;
          const along = p.mirror ? p.u0 + p.len - cu : cu - p.u0;
          const s = p.s + along;
          const yy = p.y + (cv - p.v0) * p.sv;
          if (s < run.lay0 - 1 || s > run.lay1 + 1) continue;
          if (yy > field(A, s, F.y_brink) + 0.5 || yy < field(A, s, F.y_ground) - 1.2) continue;
          const tri = [a, b, d];
          for (let q = 0; q < 3; q++) {
            const v = tri[q];
            if (L.remap[v] >= 0) continue;
            L.remap[v] = PS.length / 3 - base;
            used.push(v);
            const u = L.pos[v * 3] * Q;
            const vv = L.pos[v * 3 + 1] * Q;
            const dd = L.pos[v * 3 + 2] * Q;
            const al = p.mirror ? p.u0 + p.len - u : u - p.u0;
            const sv = Math.max(0, Math.min(A.n - 1, p.s + al));
            const y = p.y + (vv - p.v0) * p.sv;
            const talus = field(A, sv, F.talus_top);
            const brink = field(A, sv, F.y_brink);
            const ground = field(A, sv, F.y_ground);
            const yc = Math.min(brink, Math.max(y, ground, talus + 0.4));
            pointAt(sheet, sv, yc, q0);
            const nx = field(A, sv, F.nx);
            const nz = field(A, sv, F.nz);
            const nl = Math.hypot(nx, nz) || 1;
            const eS = Math.min(al, p.len - al);
            const eY = Math.min(y - p.y, p.y + p.h - y);
            const eEnd = eEndOf(run, sv);
            let stepY = 0;
            if (eY < TIER.over / 2) {
              const yo = y - p.y < p.y + p.h - y ? -2.5 : 2.5;
              pointAt(sheet, sv, Math.min(brink, Math.max(yc + yo, ground, talus + 0.4)), q1);
              stepY = Math.max(0, ((q0[0] - q1[0]) * nx + (q0[2] - q1[2]) * nz) / nl);
            }
            const dive = Math.max(EDGE * (1 - smooth(0, OVER / 2, eS)), (EDGE + stepY) * (1 - smooth(0, TIER.over / 2, eY)), 0.5 * smooth(brink - 0.4, brink + 0.4, y), END_DIVE * (1 - smooth(0, END, eEnd)));
            const dr = (dd + p.bias) * RG * (0.45 + 0.55 * smooth(0, END, eEnd));
            let out = (dr < 0 ? -R0 * Math.tanh(-dr / R0) : R1 * Math.tanh(dr / R1)) - dive;
            const keep = smooth(HIDE.in, HIDE.out, eEnd);
            const kend = P.look4 && P.mode !== 'stretch' ? smooth(END_LOOK[0], END_LOOK[1], eEnd) : keep;
            if (keep < 1) {
              pointAt(A, sv, yc, qo);
              const under = ((qo[0] - q0[0]) * nx + (qo[2] - q0[2]) * nz) / nl - HIDE.gap;
              if (out > under) out = under + keep * (out - under);
            }
            if (slotsOn) {
              grooveAt(A, sv, y);
              if (groove.g > 0) out -= groove.g * groove.d * SLOT.depth;
            } else groove.g = 0;
            PS.push(q0[0] + (nx / nl) * out, y, q0[2] + (nz / nl) * out);
            NR.push(0, 0, 0);
            if (bend) {
              bendAt(bend, bend.nB, sv, yc, tb0);
              bendAt(bend, bend.nS, sv, yc, tb1);
              TB.push(tb0[0], tb0[1], tb0[2], tb1[0], tb1[1], tb1[2]);
            }
            UV.push(L.uv[v * 2] / 65535, 1 - L.uv[v * 2 + 1] / 65535);
            stained = 1;
            if (debug === 'scan') {
              col[0] = p.k === 0 ? 0.8 : 0.1; col[1] = p.k === 1 ? 0.8 : 0.1; col[2] = p.k === 2 ? 0.8 : 0.1;
            } else if (debug === 'pieces') {
              const h = (p.id * 0.618034) % 1;
              col[0] = 0.2 + 0.6 * h; col[1] = 0.2 + 0.6 * ((h * 7) % 1); col[2] = 0.2 + 0.6 * ((h * 13) % 1);
            } else if (debug === 'ends') {
              col[0] = eEnd < END ? 0.8 : 0.15; col[1] = eEnd < HIDE.out ? 0.8 : 0.15; col[2] = Math.floor(sv / 5) % 2 ? 0.7 : 0.1;
            } else if (debug === 'level') {
              col[0] = level === 0 ? 0.8 : 0.1; col[1] = level === 1 ? 0.8 : 0.1; col[2] = level === 2 ? 0.8 : 0.1;
            } else if (debug === 'units') {
              colourAt(A, sv, y, col);
            } else {
              colourAt(A, sv, y, col);
              if (groove.g > 0) for (let c = 0; c < 3; c++) col[c] *= 1 - SLOT.dark * groove.g;
            }
            const lit = 1 - SLOT.shade * groove.g;
            const h = Math.max(0.05, y - ground);
            const rel = (q0[0] * nx) / nl + (q0[2] * nz) / nl + out - ((field(A, sv, F.x) * nx) / nl + (field(A, sv, F.z) * nz) / nl) - field(A, sv, F.o_foot);
            const shade = field(A, sv, F.shade_m);
            const wet = field(A, sv, F.wet_m);
            AT.push(col[0], col[1], col[2], h, Math.max(shade - rel, 0), Math.max(wet - rel, shade - rel + 1, 1), occAt(sheet, sv, yc, 0) * lit, nx / nl, nz / nl, occAt(sheet, sv, yc, 1) * lit, sOff + sSign * sv, kend, stained);
          }
          const i0 = base + L.remap[a];
          const i1 = base + L.remap[flip ? d : b];
          const i2 = base + L.remap[flip ? b : d];
          IX.push(i0, i1, i2);
          const ax = PS[i1 * 3] - PS[i0 * 3], ay = PS[i1 * 3 + 1] - PS[i0 * 3 + 1], az = PS[i1 * 3 + 2] - PS[i0 * 3 + 2];
          const bx = PS[i2 * 3] - PS[i0 * 3], by = PS[i2 * 3 + 1] - PS[i0 * 3 + 1], bz = PS[i2 * 3 + 2] - PS[i0 * 3 + 2];
          const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
          for (const i of [i0, i1, i2]) (NR[i * 3] += fx), (NR[i * 3 + 1] += fy), (NR[i * 3 + 2] += fz);
        }
      }
      for (const v of used) L.remap[v] = -1;
    }
    if (!IX.length) return null;
    const nv = PS.length / 3;
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nv; i++) {
      const l = Math.hypot(NR[i * 3], NR[i * 3 + 1], NR[i * 3 + 2]) || 1;
      NR[i * 3] /= l;
      NR[i * 3 + 1] /= l;
      NR[i * 3 + 2] /= l;
      if (bend) turn(NR, i, TB);
      for (let c = 0; c < 3; c++) (box[c] = Math.min(box[c], PS[i * 3 + c])), (box[c + 3] = Math.max(box[c + 3], PS[i * 3 + c]));
    }
    const cx = (box[0] + box[3]) / 2, cy = (box[1] + box[4]) / 2, cz = (box[2] + box[5]) / 2;
    let r2 = 0;
    for (let i = 0; i < nv; i++) r2 = Math.max(r2, (PS[i * 3] - cx) ** 2 + (PS[i * 3 + 1] - cy) ** 2 + (PS[i * 3 + 2] - cz) ** 2);
    return {
      pos: new Float32Array(PS),
      nor: new Float32Array(NR),
      uv: new Float32Array(UV),
      at: new Float32Array(AT),
      index: nv > 65535 ? Uint32Array.from(IX) : Uint16Array.from(IX),
      tris: IX.length / 3,
      box,
      sphere: [cx, cy, cz, Math.sqrt(r2)],
    };
  };

  const chunks: Laid['chunks'] = [];
  runs.forEach((run, ri) => {
    for (let s0 = run.lay0 - 8; s0 < run.lay1 + 2; s0 += CHUNK) {
      const list = pieces.filter((p) => p.run === ri && p.s + p.len / 2 >= s0 && p.s + p.len / 2 < s0 + CHUNK);
      if (list.length) chunks.push({ id: chunks.length, run: ri, s0, pieces: list });
    }
  });
  return { runs, pieces, chunks, handed, build };
}
