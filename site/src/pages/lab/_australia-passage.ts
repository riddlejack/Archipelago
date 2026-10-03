// The water passage's geometry and the iris's motion, as plain functions (no DOM, no GL): how tall the sea is
// and where its parts lie; how far the page has scrolled into the opening, how that follows the hand, and what
// the opening looks like at each moment. The water module (_australia-water.ts) runs the follower and hands the
// look to its shader as uniforms; the room (_coast-water.ts) reads the same look to mask the library's drawn
// plan, so the two always agree. Checked by a Node script (see the coast handover).
//
// The sea, top to bottom, in viewport heights. It was drawn on 2.8 screens; on October 3 (Jack wanted extra sea above it, so the water can be enjoyed once the title has gone) open water was let in between the bank and the
// second reef. Everything above OPEN_AT_VH is laid out from the sea's top exactly as it was drawn, everything below
// it from the sea's foot exactly as it was drawn (shifted down by OPEN_VH), so the reef the iris opens onto, the
// bank, the second reef, the shallows, the swash and the beach keep their size, shape and look at any SEA_SCREENS:
//   0.1 - 0.75   the reef the iris opens onto (its knot under the dais, at 0.33), with a reef off to the right
//   0.8 - 1.5    open swell over a broad bank about 5 m down: the bigger crests of a set cap and spill in lines
//   1.5 - 3.1    open water off the bank's foot, 6 to 8 m, and across it, at a slant, a wide deep channel (about
//                18 m) where the swell runs clean and quick and the sets read as they pass (OPEN_VH, new)
//   foot - 1.3 - foot - 0.95   the second reef, toward the right (and its outlier at the edge)
//   foot - 0.8   the sandy shallows begin; foot - 0.78 the sand bar with its rip gap; foot - 0.5 the beach; then
//                swash, wet and dry sand, the ground
//
// The pan: 1:1 with the page once the gap's top has passed the screen's top; before that (while the plan holds
// and the iris opens) the sea drifts in from rest, so its top never comes below 0.45 screens down.

/** The sea is this many viewport heights tall; the room's gap is exactly that tall (_room.ts reads it). At 4.4, with
 *  the title gone 1.04 screens past the gap's top (_water-timing.ts), the shallows come up the screen's foot 1.56
 *  screens of scroll later and the first swash 1.8 screens later, at any window size. */
export const SEA_SCREENS = 4.4;
/** the sea as it was drawn: its top's features are measured from the top on it, its foot's from the foot */
export const DRAWN_SCREENS = 2.8;
/** where the open water is let in, viewport heights from the sea's top (between the bank and the second reef) */
export const OPEN_AT_VH = 1.5;
/** how much open water is let in: whatever the sea has beyond the one it was drawn on */
export const OPEN_VH = Math.max(0, SEA_SCREENS - DRAWN_SCREENS);
/** the beach (the mean shoreline) above the sea's foot, viewport heights */
export const SHORE_FROM_FOOT_VH = 0.5;
/** the dry sand's edge above the sea's foot, viewport heights */
export const DRY_FROM_FOOT_VH = 0.3;
/** the pan's ease-in length before the gap's top reaches the screen's top, viewport heights */
export const PAN_EASE_VH = 0.45;

/** The sea's world y at the screen's top (CSS px) for the gap's top at `gapTop` on screen: -gapTop once it has
 *  passed the screen's top; above that an ease from rest, C1 at 0. */
export function seaPanPx(gapTop: number, vh: number): number {
  if (!Number.isFinite(gapTop)) return 0;
  if (gapTop <= 0) return -gapTop;
  const w = PAN_EASE_VH * vh;
  return -w * (1 - Math.exp(-gapTop / w));
}
//
// The opening, in three parts (Jack, October 1: an animation worthy of Apple):
//  - a beginning: a small, crisp point of water-light at the dais with a soft bloom round it, and the amber of the
//    reading room's lamps breathing once;
//  - a middle: the octagon grows slowly at first, then opens with confidence;
//  - an end: a long ease-out, the last corners of the screen clearing gently, the water settling from 97.5% to
//    its own scale.
// Scroll sets a target progress p (linear in the page's position, so it never blocks or delays the wheel). The
// iris follows p with a critically damped spring (time constant TAU_S) whose speed is capped, so that however
// fast the page jumps, closed to open takes at least MIN_OPEN_S, and it is always seen to come out of the centre.
// The radius is then a designed easing of the followed p. The dynamics are odd-symmetric, so closing is the
// opening run backwards.

/** the spring's time constant (s): attached to the hand, but a wheel's steps are smoothed */
export const TAU_S = 0.15;
/** closed to fully open takes at least this long (s), however fast the page is scrolled */
export const MIN_OPEN_S = 0.8;
/** the first glint's radius, in viewport heights */
export const GLINT_VH = 0.011;
/** the water inside the iris starts at this scale and settles to 1 at full bleed */
export const ZOOM_FROM = 0.975;

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of x in [0, 1]; monotonic for x1, x2 in [0, 1] and y1, y2 in
 *  [0, 1]. Newton steps with a bisection fallback. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-7) return sy(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 40; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}

/** The opening's radius as a share of full bleed against the followed progress: slow out of the point, confident
 *  through the middle, a long settle. */
export const easeOpen = cubicBezier(0.5, 0.0, 0.25, 1.0);

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const sm = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** Scroll progress into the opening, 0 (closed: the first glint) .. 1 (full bleed), linear in the page position.
 *  `pos` is any page coordinate that decreases as the page scrolls down (the water gap's top on screen, px);
 *  the opening runs while it goes from `start` down to `start - span`. */
export function irisScrollProgress(pos: number, start: number, span: number): number {
  if (!(span > 0) || !Number.isFinite(pos)) return 0;
  return clamp01((start - pos) / span);
}

/** Where the opening runs, for the room on a wide screen: the plan holds at the centre of the screen from the
 *  moment its stage's top reaches the screen's top (the water gap's top then at `holdStartGap`, px); the first
 *  glint comes LEAD_VH after that, and full bleed SPAN_VH later. */
export const LEAD_VH = 0.1;
export const SPAN_VH = 1.3;
export function irisRangeWide(holdStartGap: number, vh: number): { start: number; span: number } {
  return { start: holdStartGap - LEAD_VH * vh, span: SPAN_VH * vh };
}
/** On a narrow screen the plan is not held: the opening begins as the plan's centre passes the screen's centre
 *  (`gapMinusPlanCentre` = the gap's top minus the plan's centre, a fixed page distance) and runs one screen. */
export const SPAN_NARROW_VH = 1.0;
export function irisRangeNarrow(gapMinusPlanCentre: number, vh: number): { start: number; span: number } {
  return { start: vh / 2 + Math.max(0, gapMinusPlanCentre), span: SPAN_NARROW_VH * vh };
}

export interface IrisFollow {
  /** followed progress 0..1 */
  p: number;
  /** its rate, per second */
  v: number;
}

/** One step of the follower: a critically damped spring toward `target`, its speed capped at 1 / MIN_OPEN_S, and
 *  never past the target (if a step would cross it, it lands on it at rest). Odd-symmetric: following 1 - target
 *  from 1 - p gives 1 - the result. */
export function followIris(s: IrisFollow, target: number, dt: number, tau = TAU_S, minOpen = MIN_OPEN_S): IrisFollow {
  const tgt = clamp01(Number.isFinite(target) ? target : 0);
  let p = clamp01(Number.isFinite(s.p) ? s.p : 0);
  let v = Number.isFinite(s.v) ? s.v : 0;
  if (!(dt > 0)) return { p, v };
  const w = 1 / tau, vmax = 1 / minOpen;
  let rem = Math.min(dt, 0.25);
  while (rem > 1e-9) {
    const h = Math.min(rem, 1 / 240);
    const e0 = tgt - p;
    const a = w * w * e0 - 2 * w * v;
    v += a * h;
    if (v > vmax) v = vmax;
    else if (v < -vmax) v = -vmax;
    const pn = p + v * h;
    const e1 = tgt - pn;
    if (e0 === 0 || (e0 > 0 && e1 <= 0) || (e0 < 0 && e1 >= 0)) {
      // reached (or would pass) the target: land on it, at rest
      p = tgt;
      v = 0;
    } else p = pn;
    rem -= h;
  }
  if (Math.abs(tgt - p) < 1e-4 && Math.abs(v) < 1e-3) {
    p = tgt;
    v = 0;
  }
  return { p, v };
}

export interface IrisLook {
  /** followed progress */
  p: number;
  /** the octagon's half-width (its inscribed radius), CSS px; 0 closed */
  a: number;
  /** the half-width at which the octagon has cleared every corner of the canvas, with its soft rim */
  aFull: number;
  /** width of the rim's soft edge, CSS px: crisp as a point, softer as it grows */
  soft: number;
  /** the bright bevel on the rim (0..1) */
  bevel: number;
  /** the faint shadow just inside the rim (0..1) */
  shadow: number;
  /** the soft bloom of water-light round the first point (0..1) */
  bloom: number;
  /** the amber glow of the reading room round the opening (0..1, about 0.12 at its breath) */
  glow: number;
  /** the water's scale inside the iris: ZOOM_FROM .. 1 */
  zoom: number;
  /** 1 exactly at full bleed: the shader then draws the water alone */
  full: number;
}

/** The rim's soft width for a half-width a (CSS px) and viewport height vh. */
export const rimSoft = (a: number, vh: number) => 0.6 + 0.0007 * vh + 0.02 * a;

/** The opening's half-width needed to clear a W x H canvas whose centre is the iris's, with its soft rim. The
 *  octagon's metric is max(|x|, |y|, (|x| + |y|) / sqrt 2). */
export function irisFullA(W: number, H: number, vh: number): number {
  const hx = W / 2, hy = H / 2;
  const corner = Math.max(hx, hy, (hx + hy) * Math.SQRT1_2);
  // solve a - 2.2 * soft(a) >= corner (rim, bevel and inner shadow all past the corner), then a margin
  return (corner + 2.2 * (0.6 + 0.0007 * vh) + 8) / (1 - 2.2 * 0.02);
}

/** What the opening looks like at followed progress p on a W x H canvas (CSS px). */
export function irisLook(p: number, W: number, H: number, vh: number): IrisLook {
  const q = clamp01(Number.isFinite(p) ? p : 0);
  const aFull = irisFullA(W, H, vh);
  const e = easeOpen(q);
  const glint = GLINT_VH * vh * sm(q / 0.025);
  const a = q <= 0 ? 0 : Math.max(glint, e * aFull);
  const full = q >= 1 ? 1 : 0;
  return {
    p: q,
    a,
    aFull,
    soft: rimSoft(a, vh),
    bevel: q <= 0 ? 0 : 1 - sm((q - 0.7) / 0.3),
    shadow: q <= 0 ? 0 : 1 - sm((q - 0.75) / 0.25),
    bloom: sm(q / 0.02) * (1 - sm((q - 0.04) / 0.3)),
    glow: 0.12 * Math.pow(Math.sin(Math.PI * clamp01(q / 0.5)), 2),
    zoom: 1 - (1 - ZOOM_FROM) * (1 - e),
    full,
  };
}

/** The octagon's signed distance at (x, y) from its centre (negative inside), CSS px. */
export const octagonD = (x: number, y: number, a: number) => {
  const ax = Math.abs(x), ay = Math.abs(y);
  return Math.max(ax, ay, (ax + ay) * Math.SQRT1_2) - a;
};
