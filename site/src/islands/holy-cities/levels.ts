// The Holy Cities island's ground levels: how high the paving stands at any point, metres above the paving at the
// obelisk's foot, in frame.ts's site coordinates (metres along the axis from the obelisk, east positive; metres
// south of it). One function, so the square, the colonnade, the corridors and the basilica's steps agree.
//
// PROVISIONAL (October 8, 2026). Nothing here is surveyed. What it rests on:
//  - THE DISH. The oval is a shallow dish with the obelisk at its lowest point. Inferred from one photograph, Jack's
//    frame DSC_7159 from the top of the dome, by two fits made apart (the square's and the colonnade's first
//    executors): drawn out as a level plan, the straight bands of the two lanes to the fountains veer away from the
//    camera, which read as height is about 0.2 m at 32 m from the obelisk and 0.4 to 0.6 m at 50 m (0.0002 x the
//    distance squared); the band under the mouth's bollards lies 3 to 3.6 m beyond where OpenStreetMap has those
//    bollards (about 1.0 to 1.1 m at 75 m); and the colonnade stands 1.0 to 1.5 m higher against the obelisk's foot
//    than three steps over a level square would put it. Drawn here: 0.0002 x distance squared round the obelisk,
//    easing to one level, 1.1 m (DISH.rim), on Bernini's oval. One level all round the rim is not measured: it is
//    taken because the colonnade is a level building with the same three steps all round its inner side (Villani),
//    and because 1.1 m lies inside every one of the readings above. Between the obelisk and the rim the surface's
//    form is a choice (round near the obelisk, the oval's own shape at its edge); only the cross axis to 50 m and
//    the mouth are read. The western half of the oval was under the Palm Sunday seating and is the eastern mirrored.
//  - Outside the oval the ground is level at the rim's height, except the straight square.
//  - THE STRAIGHT SQUARE (the piazza retta) rises 3 percent from the oval's western edge to the foot of the
//    basilica's steps, 150 m west of the obelisk: the Italian Wikipedia's "pendenza del 3%" between the obelisk and
//    the façade ("Piazza San Pietro"), laid over the straight square only. It now starts from the rim's 1.1 m, so
//    the foot of the steps stands at 3.35 m (it was 2.25 m over a level oval).
//  - WHAT THIS LEAVES WRONG TONIGHT. The basilica's floor should be 3.75 m above the foot of its steps (the height
//    long printed for the cross's top above the ground, 136.57 m, less Letarouilly's plates 22 and 24 above the
//    floor, 132.75 m). frame.ts FLOOR_Y stays 6 tonight, so the steps climb 2.65 m, 1.1 m short; FLOOR_Y wants
//    STEPS_FOOT_Y + 3.75 = 7.1 when the basilica can move.
//  - The open surface models (EU-DEM, SRTM, ASTER, read October 7) smear the basilica across the square and settle
//    nothing.
import { site } from './frame';
import { OVAL, RISE } from './published';

/** The dish: metres of height for each square metre of distance round the obelisk, and the level of the oval's rim.
 *  ESTIMATED (the header says from what). */
export const DISH = { k: 0.0002, rim: 1.1 } as const;
/** The paving all round the oval's edge, at the foot of the colonnade's steps. */
export const OVAL_RIM_Y = DISH.rim;

// Serlio's fourth figure (published.ts OVAL): the hemicycles' circles about (0, ±C), closed east and west by arcs of
// twice the radius about (∓CLOSE, 0)
const R = OVAL.radius, C = OVAL.centre, CLOSE = (Math.sqrt(3) / 2) * R;
/** The oval's half-length across the axis (to a hemicycle) and along it (to the mouth), as Serlio's figure has them:
 *  99.4 and 75.15 m (Bernini's 670 palmi along the axis make 74.84). */
export const OVAL_HALF = { across: R + C, along: 2 * R - CLOSE } as const;
/** Where, on the cross axis, the dish stops being 0.0002 x distance squared and eases to the rim. */
const D1 = DISH.rim / (DISH.k * OVAL_HALF.across);

/** The straight square's slope as a line: `from` is where that line, carried east, would meet the level of the
 *  obelisk's foot (it is not the oval's edge: the slope starts there, OVAL_HALF.along west of the obelisk, at the
 *  rim's height), `to` is the foot of the basilica's steps. A height on the slope is (from - along) x RISE, which is
 *  how the basilica's corridors set themselves on it. */
export const RETTA = { from: -OVAL_HALF.along + DISH.rim / RISE, to: -150 } as const;
/** The paving at the foot of the basilica's steps. */
export const STEPS_FOOT_Y = (RETTA.from - RETTA.to) * RISE;

/** How far the oval's edge is from the obelisk along the unit direction (ua, us). */
function ovalEdge(ua: number, us: number): number {
  const a = Math.abs(ua), s = Math.abs(us);
  // the arcs meet at (±CLOSE, ±2C)
  if (s * CLOSE < a * 2 * C) return -CLOSE * a + Math.sqrt(4 * R * R - CLOSE * CLOSE * s * s);
  return C * s + Math.sqrt(R * R - C * C * a * a);
}

/** The paving's height at a point of the site. */
export function groundY(along: number, south = 0): number {
  const d = Math.hypot(along, south);
  if (d < 1e-9) return 0;
  const e = ovalEdge(along / d, south / d);
  if (d < e) {
    // the dish: the distance is stretched toward the rim, so that every ray from the obelisk reaches the rim's
    // level at the oval's edge and the surface is round near the obelisk
    const x = d * (1 + (OVAL_HALF.across / e - 1) * (d / e) * (d / e));
    if (x <= D1) return DISH.k * x * x;
    const t = x - D1, l = OVAL_HALF.across - D1;
    return DISH.k * D1 * D1 + 2 * DISH.k * D1 * (t - (t * t) / (2 * l));
  }
  if (along >= -OVAL_HALF.along) return DISH.rim;
  return (RETTA.from - Math.max(along, RETTA.to)) * RISE;
}

/** The paving's unit normal at a point of the site, in the island's frame (x east, y up, z south). */
export function groundNormal(along: number, south = 0): [number, number, number] {
  const h = 0.25;
  const ga = (groundY(along + h, south) - groundY(along - h, south)) / (2 * h);
  const gs = (groundY(along, south + h) - groundY(along, south - h)) / (2 * h);
  const [ax, az] = site(1, 0), [sx, sz] = site(0, 1);
  const nx = -(ga * ax + gs * sx), nz = -(ga * az + gs * sz), l = Math.hypot(nx, 1, nz);
  return [nx / l, 1 / l, nz / l];
}
