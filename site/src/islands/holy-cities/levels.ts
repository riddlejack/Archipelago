// The Holy Cities island's ground levels: how high the paving stands at any point, metres above the paving at the
// obelisk's foot, in frame.ts's site coordinates (metres along the axis from the obelisk, east positive; metres
// south of it). One function, so the square, the colonnade, the corridors and the basilica's steps agree.
//
// THE OVAL: PROVISIONAL (October 8, 2026): not surveyed. What it rests on:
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
//  - WEST OF THE OVAL: SURVEYED (round three, October 8, 2026). The PST LiDAR of 2 May 2008 (1 m DTM and first-return
//    DSM, pipeline/holy_cities_lidar.py; terrain_cache/source/holy-cities/lidar-site.npz, heights above the obelisk's
//    paving), read on the axis and at 10 to 45 m either side:
//     . THE STRAIGHT SQUARE falls from 4.02 m at the foot of the steps (along -126) through 3.47 (-115), 2.42 (-90)
//       to 2.10 at the oval's western edge (RETTA_KNOTS: four knots hold every 5 m reading to 0.05 m). The oval's rim
//       stays at 1.1 (above), so the last 40 m ease down by the 1.0 m difference (RETTA_BLEND): the oval's own dish
//       is still the estimate and wants the survey too (at along -60 it reads 1.5 to 1.9, the dish has about 0.8).
//     . THE SIDE RAMPS beside the platform (more than 37 m from the axis) rise west at 4.64 percent from the foot of
//       the steps, 6.5 m at along -180 (north and south agree within 0.25 m): RAMP. West of along -200, under and
//       round the basilica's body, the ramp's level there is held (7.43 m): not read.
//     . THE PLATFORM (PLATFORM, platformY: 37 m either side of the axis, the LiDAR's edges at along -160 and in the
//       steps' drop) stands on that ground as a solid (basilica-front.ts): the landing before the portico at the
//       floor (frame.ts FLOOR_Y, 10.2) easing to 9.88 at along -174.8; a flight of 8 risers down to 8.62 at -170.6;
//       the sagrato falling 4.5 percent to 7.17 at -138.6; then the three flights Bernini's steps are, 7 risers to
//       5.87 at -135.0, a 2 m landing, 7 risers to 4.43 at -128.6, a 2 m landing, 2 risers to the square at -126.
//       Every edge from the DTM's profiles, good to about half a metre along (its cells are 0.83 by 1.11 m);
//       the risers' count is the rise over a step's usual 0.155 to 0.165 m, but for the two long flights, which his
//       DSC_6834 and the day's broadcast show with seven each (November 29).
//    So `groundY` is the paving's heightfield (the square, the ramps, and the ramp's level under the platform, which
//    the solid covers) and `standY` is where a foot is set down (the platform's tread where it stands, else groundY).
import { AXIS_S, FLOOR_Y, site } from './frame';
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

/** The straight square from the survey (the header): [along, metres] knots, straight between. */
export const RETTA_KNOTS: readonly (readonly [number, number])[] = [[-126, 4.02], [-115, 3.47], [-90, 2.42], [-OVAL_HALF.along, 2.1]];
/** The survey stands this much over the oval's rim at its western edge; eased out over the straight square's last
 *  stretch, from `from` to the oval. */
export const RETTA_BLEND = { drop: 2.1 - DISH.rim, from: -115 } as const;
/** The side ramps (and the paving under the platform and round the body): `y` at `at`, rising `slope` westward, held
 *  west of `west`. */
export const RAMP = { at: -126, y: 4.02, slope: 0.0464, west: -200 } as const;
/** The ramp's level at a point along the axis. */
export const rampY = (along: number): number => RAMP.y + RAMP.slope * (RAMP.at - Math.max(along, RAMP.west));
/** The straight square's ends: `to` is the foot of the basilica's steps (`from` is kept for the corridors' old
 *  reckoning and is not used for heights). */
export const RETTA = { from: -OVAL_HALF.along + DISH.rim / RISE, to: RAMP.at } as const;
/** The paving at the foot of the basilica's steps. */
export const STEPS_FOOT_Y = RAMP.y;
/** The paving at the façade's two ends (the ramps at along -186): where the basilica's body and the façade's outer
 *  bays come down to. */
export const BODY_GROUND_Y = rampY(-186);

/** The platform before the façade (the header): 37 m either side of the axis, from inside the façade to the foot of
 *  the steps. `runs` are its pieces from the west: a slope from (a0, y0) to (a1, y1), or a flight of `n` risers. */
export const PLATFORM = {
  half: 37,
  west: -192,
  east: -126,
  runs: [
    { a0: -192, a1: -182, y0: FLOOR_Y - 0.02, y1: FLOOR_Y - 0.02, n: 0 },
    { a0: -182, a1: -174.8, y0: FLOOR_Y - 0.02, y1: 9.88, n: 0 },
    { a0: -174.8, a1: -170.6, y0: 9.88, y1: 8.62, n: 8 },
    { a0: -170.6, a1: -138.6, y0: 8.62, y1: 7.17, n: 0 },
    { a0: -138.6, a1: -135.0, y0: 7.17, y1: 5.87, n: 7 },
    { a0: -135.0, a1: -133.0, y0: 5.87, y1: 5.75, n: 0 },
    { a0: -133.0, a1: -128.6, y0: 5.75, y1: 4.43, n: 7 },
    { a0: -128.6, a1: -126.6, y0: 4.43, y1: 4.33, n: 0 },
    { a0: -126.6, a1: -126.0, y0: 4.33, y1: 4.02, n: 2 },
  ],
} as const;

/** The platform's tread at a point along the axis (whatever the distance across). */
export function platformProfile(along: number): number {
  const a = Math.min(PLATFORM.east, Math.max(PLATFORM.west, along));
  for (const r of PLATFORM.runs) {
    if (a > r.a1) continue;
    if (!r.n) return r.y0 + ((a - r.a0) / (r.a1 - r.a0)) * (r.y1 - r.y0);
    // a flight down eastward: its top edge at a0, its last tread the level below
    const k = a <= r.a0 ? 0 : Math.min(r.n, Math.floor(((a - r.a0) / (r.a1 - r.a0)) * r.n) + 1);
    return r.y0 - (k * (r.y0 - r.y1)) / r.n;
  }
  return PLATFORM.runs[PLATFORM.runs.length - 1].y1;
}
/** The platform's tread where it stands, else null. */
export function platformY(along: number, south = 0): number | null {
  if (Math.abs(south) > PLATFORM.half || along < PLATFORM.west || along >= PLATFORM.east) return null;
  return platformProfile(along);
}
/** Where a foot is set down: the fan's tread, the platform's, else the paving. */
export function standY(along: number, south = 0): number {
  return Math.max(platformY(along, south) ?? groundY(along, south), fanY(along, south) ?? -Infinity);
}

/** THE FAN (November 29; Jack: "an additional layer ... the normal stairs that are kind of going this way parallel lines
 *  but then the stone on top is kind of going outward like this"). Over the middle of the three flights lies a ramp of
 *  long low treads (a cordonata) that spreads from the sagrato's edge into a half disc of travertine past the steps'
 *  foot. THE SOURCES:
 *   . Its form, from the PST LiDAR (the header): on its axis 6.75 m at along -136, 6.38, 6.16, 5.77, 5.45, 5.17 at
 *     -126, 4.21 at -120, the paving at -115.5, symmetrical, falling to the steps' own level 12 m out at their foot.
 *     A ruled surface fits it to 0.07 m: every line of it runs straight from the sagrato's edge (7.17 m) to the disc's
 *     rim, from an apex `apex` m west of that edge. (5 cm over it in its upper half, LIFT: his frame's lane
 *     and bushes.)
 *   . Its rim, from OpenStreetMap: the arc of seventeen bollards before the steps is a circle of 11.65 m (to 13 mm),
 *     about a point 11.41 m east of the sagrato's edge, with a gap on its axis; they stand at its rim. The national
 *     orthophotos (PCN, 1988 to 2012) show the half disc, and the grey lane on its axis as wide as that gap.
 *   . Its sides and the lines of its dressing, from DSC_6834 through the fitted camera (pipeline/holy_cities_vantage):
 *     the diagonal where it rises out of the straight steps is the circle's own tangent from the apex, to 4 cm.
 *  ITS AXIS is the door's (frame.ts AXIS_S), straight up from the crowd's aisle to the canopy (Jack, November 29: "100% this
 *  gray part heads right up here from the path"; the day's broadcast, from above and up the axis, has it so). It had been
 *  bent 8 m south at its head to meet his frame through a camera solved 9 m too far south (the log).
 *  x: metres east of the sagrato's edge; w: metres south of the axis. */
export const FAN = { a0: -138.6, y0: 7.17, s: AXIS_S, apex: 4.3, centre: 11.41, radius: 11.2 } as const;
const FAN_D = FAN.apex + FAN.centre, FAN_TAN = FAN.radius / Math.sqrt(FAN_D * FAN_D - FAN.radius * FAN.radius);
const FAN_XT = FAN.centre - (FAN.radius * FAN.radius) / FAN_D;
/** The fan's length along its axis. */
export const FAN_LENGTH = FAN.centre + FAN.radius;
/** How far the fan reaches either side of its axis, x metres east of the sagrato's edge. */
export function fanHalf(x: number): number {
  if (x < FAN_XT) return (x + FAN.apex) * FAN_TAN;
  return Math.sqrt(Math.max(0, FAN.radius * FAN.radius - (x - FAN.centre) * (x - FAN.centre)));
}
/** Whether a point of the paving is on the fan, or within `pad` of it. */
export function onFan(along: number, south: number, pad = 0): boolean {
  const x = along - FAN.a0, w = Math.abs(south - FAN.s);
  if (x < -pad) return false;
  return Math.hypot(x - FAN.centre, w) < FAN.radius + pad || (x < FAN_XT && w < (x + FAN.apex) * FAN_TAN + pad);
}
/** The steps' nosings as one slope (the platform's runs, straight from edge to edge), then the paving. */
function nosingY(along: number): number {
  if (along >= PLATFORM.east) return groundY(along, 0);
  for (const r of PLATFORM.runs) if (along <= r.a1) return r.y0 + ((along - r.a0) / (r.a1 - r.a0)) * (r.y1 - r.y0);
  return STEPS_FOOT_Y;
}
/** The fan's ruled surface (its treads' lips left out) and the steps' slope under it, at a point of its own (x, w). LIFT: a
 *  hand over the ruled one in its upper half (version 5: 5 cm, where his lane's two edges in DSC_6834 stand 1.24 and 1.29 m
 *  either side of the axis and four of his bushes on the broadcast's plan to a few decimetres; the LiDAR on the axis wants 0 to 3 cm.
 *  It had been 20 cm, made to fit a lens taken a metre too high, 15 to 25 cm over the LiDAR). */
const LIFT = 0.05;
function fanForms(x: number, w: number): [ruled: number, steps: number] {
  const up = Math.min(1, Math.max(0, x / 3)), down = Math.min(1, Math.max(0, (x - 12) / 9));
  const lift = LIFT * up * up * (3 - 2 * up) * (1 - down * down * (3 - 2 * down));
  const r = Math.hypot(x + FAN.apex, w), c = (x + FAN.apex) / r, b = -FAN_D * c;
  const far = -b + Math.sqrt(Math.max(0, b * b - (FAN_D * FAN_D - FAN.radius * FAN.radius))), near = FAN.apex / c;
  return [FAN.y0 + (nosingY(FAN.a0 - FAN.apex + far * c) - FAN.y0) * ((r - near) / (far - near)) + lift, nosingY(FAN.a0 + Math.max(0, x))];
}
const ease = (v: number): number => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
const overOf = (x: number, w: number, h: number): number => ease((fanInside(x, w) - 0.35) / 1.0) * ease((h + 0.02) / 0.16);
/** How far the fan has risen out of the straight steps there: 0 where the steps themselves show, 1 where it is the fan's own
 *  smooth treads. It rises half a metre inside its edge down the upper flight, and round the landing, whose steps stand up to
 *  the ruled surface, 2 m inside it (both as DSC_6834 has them, to 0.2 m, version 5). */
export function fanOver(x: number, w: number): number {
  const [ruled, steps] = fanForms(x, w);
  return overOf(x, w, ruled - steps);
}
/** The fan's surface, let down to the steps' own slope where it has not risen out of them, so that every straight step's
 *  nose runs on into it at one level (his frame: each riser's line carries on across the fan; read off it, the fan's noses are
 *  the steps' own heights, 0.16 m apart). */
export function fanSurface(x: number, w: number): number {
  const [ruled, steps] = fanForms(x, w);
  return steps + (ruled - steps) * overOf(x, w, ruled - steps);
}
/** How far inside the fan's edge a point of it is. */
export function fanInside(x: number, w: number): number {
  const round = FAN.radius - Math.hypot(x - FAN.centre, w);
  return x < FAN_XT ? Math.max(round, ((x + FAN.apex) * FAN_TAN - Math.abs(w)) / Math.hypot(1, FAN_TAN)) : round;
}
/** The direction (radians from its axis) and the length of the fan's rays from its apex: how far round they go, and where
 *  one leaves the sagrato's edge and reaches the rim. */
export const FAN_TURN = Math.atan(FAN_TAN);
export function fanRay(turn: number): { near: number; far: number } {
  const c = Math.cos(turn), b = FAN_D * c;
  return { near: FAN.apex / c, far: b + Math.sqrt(Math.max(0, b * b - (FAN_D * FAN_D - FAN.radius * FAN.radius))) };
}
/** The fan's surface at a point of the site, else null. */
export function fanY(along: number, south: number): number | null {
  const x = along - FAN.a0;
  if (x < 0 || x > FAN_LENGTH) return null;
  const w = south - FAN.s;
  return Math.abs(w) < fanHalf(x) && (along >= PLATFORM.east || fanOver(x, w) > 0.03) ? fanSurface(x, w) : null;
}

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
  if (along < RAMP.at) return rampY(along);
  let y = RETTA_KNOTS[RETTA_KNOTS.length - 1][1];
  for (let k = 1; k < RETTA_KNOTS.length; k++) {
    const [a0, y0] = RETTA_KNOTS[k - 1], [a1, y1] = RETTA_KNOTS[k];
    if (along <= a1) { y = y0 + ((along - a0) / (a1 - a0)) * (y1 - y0); break; }
  }
  const t = Math.min(1, Math.max(0, (along - RETTA_BLEND.from) / (-OVAL_HALF.along - RETTA_BLEND.from)));
  return y - RETTA_BLEND.drop * t * t * (3 - 2 * t);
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
