// Wyoming island: frames and the two cuts.
//
// REAL SPACE is the record's frame (data/record.json, `frame`): east, north, up in metres at the ranch gate, the
// origin the ground at the gate, the Earth's curvature already in `up`.
//
// DISPLAY SPACE is what is drawn. With the true cut it is real space. With the diorama cut (forced perspective)
// every point is pulled toward a saddle point S (an eye: by default 1.6 m over the gate) along its own line of
// sight: with r the horizontal distance from S,
//     r' = r                              for r <= R0
//     r' = R0 + s * ln(1 + (r - R0) / s)  beyond,
// and the whole vector from S (east, north and up alike) is scaled by r' / r. Every direction seen from S is
// unchanged, so from S both cuts give the same picture; from anywhere else the far ground has come close and
// shrunk. Light is always computed with real-space normals and the real sun.
//
// WORLD (the engine's: metres, y up, the slab centred on the origin, -z the far edge) from display space:
//     x = north' - n0      (+x is north: the right edge)
//     y = up'              (the datum is the gate's ground)
//     z = east' - e0       (-z is west: the far edge faces the range, bearing 270)
// with (e0, n0) the display rectangle's centre. It is right-handed: x cross y = z, as north cross up = east.
import record from './data/record.json';

export interface Rect {
  west: number;
  east: number;
  south: number;
  north: number;
}

/** Where there is ground at all: slab-h's extent. */
export const DATA: Rect = { ...record.sheets.slab_h.edges };
/** The 10 m block. */
export const RANGE: Rect = { ...record.sheets.range_h.edges };
/** The second 10 m block: the hill where he stood, the ranch flat, the river (near-h). */
export const NEAR: Rect = { ...record.sheets.near_h.edges };
/** The slab of the true cut unless the address says otherwise. */
export const DEFAULT_SLAB: Rect = { west: -26000, east: 13500, south: -17000, north: 16000 };

/** Terrestrial refraction as the record's checks take it: a point d metres off appears k d^2 / (2 R) higher. */
export const REFRACTION = { k: record.frame.refraction_used_by_checks.k, R: record.frame.refraction_used_by_checks.r_earth_m };
/** The lift holds for a camera within this of the target's height and is gone by twice it (see `lift`). */
export const REFRACTION_FADE = 3000;

export interface Cut {
  diorama: boolean;
  /** The saddle in real space: east, north, up of the eye. */
  saddle: [number, number, number];
  R0: number;
  s: number;
  /** The slab's rectangle in display space. */
  rect: Rect;
  /** Display east and north of the world's origin. */
  e0: number;
  n0: number;
  /** World size: across x (north to south) and along z (east to west). */
  width: number;
  depth: number;
}

/** r' for r. */
export function squeeze(c: Cut, r: number): number {
  if (!c.diorama || r <= c.R0) return r;
  return c.R0 + c.s * Math.log(1 + (r - c.R0) / c.s);
}

/** r for r'. */
export function stretch(c: Cut, rd: number): number {
  if (!c.diorama || rd <= c.R0) return rd;
  return c.R0 + c.s * (Math.exp(Math.min(40, (rd - c.R0) / c.s)) - 1);
}

/** Real (east, north, up) to display, written into `out`. */
export function toDisplay(c: Cut, e: number, n: number, u: number, out: number[] | Float64Array = [0, 0, 0]): number[] | Float64Array {
  const de = e - c.saddle[0];
  const dn = n - c.saddle[1];
  const r = Math.hypot(de, dn);
  const k = r > 1e-6 ? squeeze(c, r) / r : 1;
  out[0] = c.saddle[0] + de * k;
  out[1] = c.saddle[1] + dn * k;
  out[2] = c.saddle[2] + (u - c.saddle[2]) * k;
  return out;
}

/** Display (east', north') to real (east, north), and k = r' / r, written into `out`. */
export function toRealEN(c: Cut, ed: number, nd: number, out: number[] | Float64Array = [0, 0, 0]): number[] | Float64Array {
  const de = ed - c.saddle[0];
  const dn = nd - c.saddle[1];
  const rd = Math.hypot(de, dn);
  const r = stretch(c, rd);
  const q = rd > 1e-6 ? r / rd : 1;
  out[0] = c.saddle[0] + de * q;
  out[1] = c.saddle[1] + dn * q;
  out[2] = 1 / q;
  return out;
}

/** Display (east', north', up') to real, for a camera: the whole vector from the saddle, capped at `cap` metres. */
export function pointToReal(c: Cut, ed: number, nd: number, ud: number, cap = 5e5): [number, number, number] {
  const de = ed - c.saddle[0];
  const dn = nd - c.saddle[1];
  const rd = Math.hypot(de, dn);
  const r = Math.min(cap, stretch(c, rd));
  const q = rd > 1e-6 ? r / rd : 1;
  return [c.saddle[0] + de * q, c.saddle[1] + dn * q, c.saddle[2] + (ud - c.saddle[2]) * q];
}

export const worldToDisplay = (c: Cut, x: number, z: number): [number, number] => [z + c.e0, x + c.n0];
export const displayToWorld = (c: Cut, ed: number, nd: number, ud: number): [number, number, number] => [nd - c.n0, ud, ed - c.e0];

/** The apparent lift of a point for a camera, both in real space (metres). */
export function lift(camE: number, camN: number, camU: number, e: number, n: number, u: number): number {
  const d2 = (e - camE) * (e - camE) + (n - camN) * (n - camN);
  const dh = Math.abs(camU - u);
  const t = Math.min(1, Math.max(0, (dh - REFRACTION_FADE) / REFRACTION_FADE));
  return ((REFRACTION.k * d2) / (2 * REFRACTION.R)) * (1 - t * t * (3 - 2 * t));
}

function finish(c: Omit<Cut, 'e0' | 'n0' | 'width' | 'depth'>): Cut {
  const { rect } = c;
  return { ...c, e0: (rect.west + rect.east) / 2, n0: (rect.south + rect.north) / 2, width: rect.north - rect.south, depth: rect.east - rect.west };
}

export function trueCut(slab: Rect, saddle: [number, number, number]): Cut {
  return finish({ diorama: false, saddle, R0: 1e9, s: 1, rect: { ...slab } });
}

/**
 * The diorama's rectangle. A rectangle in display space is the image of a pincushion in real space: its corners
 * reach much farther out than its sides. This one is the largest that stays on the sheets: its west side stands
 * where the line due west of the saddle reaches `back` (real metres west of the saddle, behind the crest), its
 * east side where the line due east reaches the true slab's east edge, and its north and south sides are pushed
 * out until a corner's real place would leave `data`.
 */
export function dioramaCut(slab: Rect, data: Rect, saddle: [number, number, number], R0: number, s: number, back: number): Cut {
  const c0 = { diorama: true, saddle, R0, s, rect: { ...slab } } as Cut;
  const inside = (ed: number, nd: number): boolean => {
    const p = toRealEN(c0, ed, nd);
    return p[0] >= data.west + 60 && p[0] <= data.east - 60 && p[1] >= data.south + 60 && p[1] <= data.north - 60;
  };
  const aW = squeeze(c0, back);
  let aE = squeeze(c0, Math.max(100, slab.east - saddle[0]));
  const grow = (sign: number, east: number): number => {
    let lo = 0;
    let hi = squeeze(c0, 40000);
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (inside(saddle[0] - aW, saddle[1] + sign * mid) && inside(saddle[0] + east, saddle[1] + sign * mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  // the east side gives way before the width does: the range is the far wall, and it wants the width
  const want = Math.min(grow(1, 0), grow(-1, 0));
  for (let i = 0; i < 40 && Math.min(grow(1, aE), grow(-1, aE)) < want * 0.98; i++) aE *= 0.94;
  const aN = grow(1, aE);
  const aS = grow(-1, aE);
  const half = Math.min(aN, aS);
  return finish({
    diorama: true,
    saddle,
    R0,
    s,
    rect: { west: saddle[0] - aW, east: saddle[0] + aE, south: saddle[1] - half, north: saddle[1] + half },
  });
}
