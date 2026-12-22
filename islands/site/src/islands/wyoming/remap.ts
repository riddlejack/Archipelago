// Wyoming island: frames and the two cuts.
//
// REAL SPACE is the record's frame (data/record.json, `frame`): east, north, up in metres at the ranch gate, the
// origin the ground at the gate, the Earth's curvature already in `up`.
//
// DISPLAY SPACE is what is drawn. With the true cut it is real space. With the hill cut (forced perspective: the
// island) every point is pulled toward a saddle point S (an eye: by default the cover photograph's, on the hill
// where he stood) along its own line of sight: with r the horizontal distance from S,
//     r' = r                              for r <= R0   (the hill, at true scale)
//     r' = R0 + s * ln(1 + (r - R0) / s)  beyond        (the apron: the valley, and the range at its rim)
// and the whole vector from S (east, north and up alike) is scaled by r' / r. Every direction seen from S is
// unchanged, so from S both cuts give the same picture (the same skyline at the same elevation angle); from
// anywhere else the far ground has come close and shrunk. Light is always computed with real-space normals and
// the real sun.
//
// s IS NOT ONE LENGTH: it follows the bearing, so that a rectangle of real ground (`box.real`: west to behind the
// Teton crest, east, south and north to the sheets' edges) lands exactly on the slab's rectangle (`box.display`),
// whatever their two shapes. On a bearing where the slab's side is T' beyond R0 and the real side T beyond it,
//     s = T' / L,   L the root of (e^L - 1) / L = T / T'   (three turns of L <- ln(1 + L T / T'), from ln(T / T') + 2)
// so every line of sight reaches the slab's rim where it reaches the real rectangle's, the range stands along
// the whole far rim, and no corner of the slab asks for ground the sheets do not hold. (One s for every bearing
// gives a rectangle whose corners lie many times farther off than its sides: the first diorama, kept by nobody.)
// L only has to be the same number on the way in and on the way out (sFor here, sOf in ground.ts); it is not
// required to be the exact root.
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

/** Reach from the saddle, metres: west, east, south, north. */
export type Reach = [number, number, number, number];

export interface Cut {
  diorama: boolean;
  /** The saddle in real space: east, north, up of the eye. */
  saddle: [number, number, number];
  R0: number;
  /** The squeeze's length where there is no box (the true cut: unused). */
  s: number;
  /** The hill cut: how far the slab reaches from the saddle, and how far the real ground it holds does. */
  box: { display: Reach; real: Reach } | null;
  /** The slab's rectangle in display space. */
  rect: Rect;
  /** Display east and north of the world's origin. */
  e0: number;
  n0: number;
  /** World size: across x (north to south) and along z (east to west). */
  width: number;
  depth: number;
}

/** Metres from the saddle to a box's side along (de, dn), any length: `r` is that length. */
const sideAlong = (b: Reach, de: number, dn: number, r: number): number => r / Math.max(-de / b[0], de / b[1], -dn / b[2], dn / b[3]);

/** The squeeze's length on the bearing of (de, dn) from the saddle (the head of this file). */
export function sFor(c: Cut, de: number, dn: number): number {
  if (!c.box) return c.s;
  const r = Math.hypot(de, dn);
  if (r < 1e-6) return c.s;
  const t1 = sideAlong(c.box.display, de, dn, r) - c.R0;
  const q = Math.max(1.0001, (sideAlong(c.box.real, de, dn, r) - c.R0) / t1);
  let l = Math.log(q) + 2;
  for (let i = 0; i < 3; i++) l = Math.log(1 + q * l);
  return t1 / l;
}

/** r' for r, with the bearing's s. */
export function squeeze(c: Cut, r: number, s: number = c.s): number {
  if (!c.diorama || r <= c.R0) return r;
  return c.R0 + s * Math.log(1 + (r - c.R0) / s);
}

/** r for r', with the bearing's s. */
export function stretch(c: Cut, rd: number, s: number = c.s): number {
  if (!c.diorama || rd <= c.R0) return rd;
  return c.R0 + s * (Math.exp(Math.min(40, (rd - c.R0) / s)) - 1);
}

/** Real (east, north, up) to display, written into `out`. */
export function toDisplay(c: Cut, e: number, n: number, u: number, out: number[] | Float64Array = [0, 0, 0]): number[] | Float64Array {
  const de = e - c.saddle[0];
  const dn = n - c.saddle[1];
  const r = Math.hypot(de, dn);
  const k = c.diorama && r > c.R0 ? squeeze(c, r, sFor(c, de, dn)) / r : 1;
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
  const q = c.diorama && rd > c.R0 ? stretch(c, rd, sFor(c, de, dn)) / rd : 1;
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
  const r = c.diorama && rd > c.R0 ? Math.min(cap, stretch(c, rd, sFor(c, de, dn))) : rd;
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
  return finish({ diorama: false, saddle, R0: 1e9, s: 1, box: null, rect: { ...slab } });
}

/** The hill cut's slab, metres from the saddle (west, east, south, north), unless the address says otherwise. */
export const HILL_SLAB: Reach = [470, 300, 300, 380];
/** The hill cut's true radius. */
export const HILL_R0 = 200;
/**
 * The real line the slab's far rim stands on: the true cut's own west edge, behind the Teton crest (the summits lie
 * east of -22,500). At -25,000 the gate's skyline lost ridges that stand behind the crest in its gaps (9 px there).
 */
export const HILL_BACK = -26000;

/**
 * The hill cut: the ground within `R0` of the saddle at true scale, and beyond it the real rectangle from `back`
 * (an east coordinate behind the range) to the sheets' other three edges folded onto a slab that reaches `slab`
 * metres from the saddle. The slab must hold the true circle with room to spare on every side.
 */
export function hillCut(data: Rect, saddle: [number, number, number], R0: number, slab: Reach, back: number): Cut {
  const display: Reach = [Math.max(slab[0], R0 + 20), Math.max(slab[1], R0 + 20), Math.max(slab[2], R0 + 20), Math.max(slab[3], R0 + 20)];
  const real: Reach = [saddle[0] - Math.max(back, data.west + 60), data.east - 60 - saddle[0], saddle[1] - (data.south + 60), data.north - 60 - saddle[1]];
  return finish({
    diorama: true,
    saddle,
    R0,
    s: 40,
    box: { display, real },
    rect: { west: saddle[0] - display[0], east: saddle[0] + display[1], south: saddle[1] - display[2], north: saddle[1] + display[3] },
  });
}
