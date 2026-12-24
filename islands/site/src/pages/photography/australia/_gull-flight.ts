// The gull's flight and its state machine, as plain functions with no DOM (used by _gull.ts; tested in Node).
//
// Two layers draw the gull. On the ground (sitting, walking, eating) it is drawn in its strip's canvas, which scrolls
// with the page and sits under the gull photograph in z-order, inside the photograph's edges. From the take-off run
// until it has landed again it is drawn on a flight layer: a small canvas fixed to the viewport, above the
// photographs and the water passage, moved by a transform. Both layers project the same pose with the same scale, so
// at the frame of transfer every point of the bird lands on the same viewport pixel (`flightView`).
//
// The departure climbs from where the run left the sand, up and away toward the sea (which is above the strip in the
// page), getting smaller, and leaves the viewport at the top or the side; its y never increases. The return comes in
// from above the top edge, descends, and ends exactly on the strip's own glide (the blend weight reaches 1 before the
// flare), so the landing and the hand-back happen at the strip's position, wherever the page has been scrolled.
//
// The cameo (below) uses the same flight: the bird's strip changes while it is away, and nothing else does.

export type Mode =
  | "sit"
  | "rise"
  | "stand"
  | "walk"
  | "scrape"
  | "settle"
  | "alarm"
  | "run"
  | "fly"
  | "away"
  | "land"
  | "forage";
export const MODES: readonly Mode[] = [
  "sit",
  "rise",
  "stand",
  "walk",
  "scrape",
  "settle",
  "alarm",
  "run",
  "fly",
  "away",
  "land",
  "forage",
];

/** Every transition the behaviour makes (the debug API's forced modes aside). _gull.ts warns in development if it
 *  makes one that is not listed here. */
export const EDGES: Record<Mode, readonly Mode[]> = {
  sit: ["rise", "alarm", "run"],
  rise: ["walk", "stand", "alarm", "run"],
  stand: ["walk", "scrape", "forage", "alarm", "run", "away"],
  walk: ["stand", "scrape", "forage", "alarm", "run"],
  scrape: ["settle", "rise", "alarm", "run"],
  settle: ["sit", "rise", "alarm", "run"],
  alarm: ["run"],
  run: ["fly"],
  fly: ["away"],
  away: ["land"],
  land: ["stand", "alarm"],
  forage: ["stand", "alarm"],
};

/** Modes that end on their own after a fixed time (s): the sim uses these numbers. */
export const TIMED = {
  alarm: 0.42,
  run: 0.55,
  rise: 0.75,
  scrape: 2.3,
  settle: 1.2,
  landFold: 1.0,
} as const;
/** The departure gives up (and the bird is gone) after this long, whatever the path's length. */
export const DEPART_MAX_S = 6;
/** The return's glide begins this far (cm, along the strip) beyond the touch-down point; the viewport blend
 *  reaches the strip's own path at FLARE_CM, before the feet reach the sand. */
export const RETURN_CM = 300;
export const FLARE_CM = 60;

/** On the sand (or about to leave it on foot): a click on the bird sends it off from any of these. */
export const GROUNDED: readonly Mode[] = [
  "sit",
  "rise",
  "stand",
  "walk",
  "scrape",
  "settle",
  "forage",
];

/** Which layer draws the bird: the flight layer from the take-off run until the landing's wings are folded. */
export const onFlightLayer = (m: Mode) =>
  m === "run" || m === "fly" || m === "land";

/** A click or tap on the bird: the alarm (then the run and the take-off) from any grounded state, and from a landing
 *  once its feet are down; nothing while it is already leaving or gone. */
export function pressBird(m: Mode, touchedDown: boolean): Mode | null {
  if (GROUNDED.includes(m)) return "alarm";
  if (m === "land" && touchedDown) return "alarm";
  return null;
}

/** Seed lands on the sand: what that does to the bird's state at once. (Landed seed then draws it to forage through
 *  `wantsForage`; while it is away the absence is cut short.) */
export function seedEffect(m: Mode): {
  mode: Mode | null;
  foraging: boolean;
  shortenAway: boolean;
} {
  if (m === "away") return { mode: null, foraging: false, shortenAway: true };
  if (m === "fly" || m === "land" || m === "run" || m === "alarm")
    return { mode: null, foraging: false, shortenAway: false };
  if (m === "sit" || m === "settle" || m === "scrape")
    return { mode: "rise", foraging: true, shortenAway: false };
  return { mode: null, foraging: true, shortenAway: false };
}

/** Seed on the sand and the bird on its feet: it goes to eat. */
export function wantsForage(
  m: Mode,
  food: boolean,
  settleAfter: boolean,
  foraging: boolean,
): boolean {
  if (!food) return false;
  if (m === "stand") return true;
  if (m === "walk") return !settleAfter || foraging;
  return false;
}

/** How long it stays away (s): a short absence if seed is waiting. */
export const awayTime = (seedWaiting: boolean, r: number) =>
  seedWaiting ? 1.4 : 6 + 5 * r;

// ---- the two layers ----

export interface ViewLike {
  S: number;
  ox: number;
  gy: number;
  alpha: number;
}
/** The strip canvas's point p (css px) on the viewport: the canvas's top-left is at (left, top). */
export function stripToViewport(
  left: number,
  top: number,
  p: readonly [number, number],
): [number, number] {
  return [left + p[0], top + p[1]];
}
/** The strip view's projection of the body's centre (canvas px). */
export function bodyOnStrip(
  v: ViewLike,
  x: number,
  y: number,
  z: number,
): [number, number] {
  return [
    v.ox + x * v.S,
    v.gy - (y * Math.cos(v.alpha) - z * Math.sin(v.alpha)) * v.S,
  ];
}
/**
 * The flight layer's view: the same pose drawn at scale k (1 = the strip's), its body's centre at `local` (the flight
 * canvas's px). Writes into `out` (no allocation).
 */
export function flightView(
  base: ViewLike,
  out: ViewLike,
  x: number,
  y: number,
  z: number,
  local: readonly [number, number],
  k: number,
): ViewLike {
  const S = base.S * k;
  out.S = S;
  out.alpha = base.alpha;
  out.ox = local[0] - x * S;
  out.gy = local[1] + (y * Math.cos(base.alpha) - z * Math.sin(base.alpha)) * S;
  return out;
}

// ---- the departure ----

export interface Departure {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** cumulative arc length at N+1 equal steps of the curve's parameter */
  lut: Float64Array;
  L: number;
  v0: number;
  v1: number;
  kEnd: number;
  /** the bird's reach from its centre at scale 1, px (for leaving the screen whole) */
  R: number;
  vw: number;
}
const N = 32;
export const newDeparture = (): Departure => ({
  x0: 0,
  y0: 0,
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 0,
  lut: new Float64Array(N + 1),
  L: 1,
  v0: 0,
  v1: 1,
  kEnd: 0.55,
  R: 100,
  vw: 1,
});
const bez = (a: number, b: number, c: number, u: number) =>
  (1 - u) * (1 - u) * a + 2 * u * (1 - u) * b + u * u * c;
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Plan the climb out from (x0, y0) (viewport px, the body's centre as the run ends), heading `dir` (+1 right).
 * A quadratic curve: it leaves level (the run's own direction), then climbs; its end is above the viewport's top by
 * more than the bird's reach at its end scale, so it leaves whole. `xMin` keeps the exit clear of the rail.
 */
export function planDeparture(
  d: Departure,
  x0: number,
  y0: number,
  dir: number,
  vw: number,
  R: number,
  v0: number,
  v1: number,
  xMin: number,
) {
  d.x0 = x0;
  d.y0 = y0;
  d.R = R;
  d.vw = vw;
  d.v0 = Math.max(0, v0);
  d.v1 = Math.max(d.v0 + 1, v1);
  const reach = Math.max(320, 0.4 * vw);
  d.x2 = Math.min(vw + R, Math.max(xMin, x0 + dir * reach));
  d.y2 = Math.min(-R * d.kEnd - 8, y0 - 40);
  d.x1 = x0 + (d.x2 - x0) * 0.5;
  d.y1 = y0;
  let px = x0;
  let py = y0;
  d.lut[0] = 0;
  for (let i = 1; i <= N; i++) {
    const u = i / N;
    const x = bez(d.x0, d.x1, d.x2, u);
    const y = bez(d.y0, d.y1, d.y2, u);
    d.lut[i] = d.lut[i - 1] + Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  d.L = Math.max(1, d.lut[N]);
}
export interface FlightPt {
  x: number;
  y: number;
  k: number;
  /** share of the path flown (0..1) */
  s: number;
  done: boolean;
}
export const newPt = (): FlightPt => ({ x: 0, y: 0, k: 1, s: 0, done: false });
/** The distance flown after t s: from the run's speed up to the flight's, px. */
export const flown = (d: Departure, t: number, tau = 0.35) =>
  d.v1 * t - (d.v1 - d.v0) * tau * (1 - Math.exp(-t / tau));
/** Where the departing bird is t s after lifting off (writes `out`). */
export function departureAt(d: Departure, t: number, out: FlightPt): FlightPt {
  const s = Math.min(d.L, flown(d, Math.max(0, t)));
  // invert the arc length
  let i = 1;
  while (i < N && d.lut[i] < s) i++;
  const a = d.lut[i - 1];
  const b = d.lut[i];
  const u = (i - 1 + (b > a ? (s - a) / (b - a) : 0)) / N;
  out.x = bez(d.x0, d.x1, d.x2, u);
  out.y = bez(d.y0, d.y1, d.y2, u);
  out.s = s / d.L;
  out.k = 1 - (1 - d.kEnd) * smooth(out.s);
  const r = d.R * out.k;
  out.done =
    s >= d.L ||
    t > DEPART_MAX_S ||
    out.y + r < 0 ||
    out.x - r > d.vw ||
    out.x + r < 0;
  return out;
}

// ---- the return ----

export interface Return {
  sx: number;
  sy: number;
  kFar: number;
  vw: number;
  vh: number;
}
export const newReturn = (): Return => ({
  sx: 0,
  sy: 0,
  kFar: 0.55,
  vw: 1,
  vh: 1,
});
/** Plan the way in: from above the viewport's top edge, to the right of the touch-down point (tx, viewport px). */
export function planReturn(
  r: Return,
  tx: number,
  vw: number,
  vh: number,
  R: number,
) {
  r.vw = vw;
  r.vh = vh;
  r.sx = Math.max(tx + 0.12 * vw, Math.min(tx + 0.3 * vw, vw - R * r.kFar));
  r.sy = -R * r.kFar - 8;
}
/** The blend weight from the strip glide's remaining distance (cm): 0 at the start, 1 from FLARE_CM on. */
export const returnWeight = (dx: number) =>
  smooth((RETURN_CM - dx) / (RETURN_CM - FLARE_CM));
/**
 * Where the returning bird is drawn: a curve from the start above the screen to (ax, ay), the strip's own glide
 * position this frame (it moves with the page), with weight w. At w = 1 it is exactly (ax, ay) at scale 1.
 */
export function returnAt(
  r: Return,
  ax: number,
  ay: number,
  w: number,
  out: FlightPt,
): FlightPt {
  const cx = r.sx + (ax - r.sx) * 0.55;
  const cy = Math.min(ay, Math.max(r.sy, ay - 0.2 * r.vh));
  out.x = bez(r.sx, cx, ax, w);
  out.y = bez(r.sy, cy, ay, w);
  out.k = r.kFar + (1 - r.kFar) * w;
  out.s = w;
  out.done = w >= 1;
  return out;
}

// ---- the bird's reach (measured from the drawing: the scratch script `extents.ts` traces drawGull over a grid of
// poses with a recording context) ----

/** In flight (wings open at every beat, bank and sweep; legs trailing): cm from the body's centre on screen. The
 *  flight canvas is sized from these, so no wing can reach its edge. */
export const FLIGHT_EXT = { l: 44, r: 44, u: 54, d: 48, padPx: 12 } as const;
/** On the ground the widest pose (a wing stretched back, the body turned 0.6 rad) reaches 27.9 cm to either side of
 *  the body's centre: the walking bounds keep that inside the photograph's edges, so nothing on the ground is cut. */
export const GROUND_HALF_CM = 28;
/**
 * The furthest toward the viewer (z, cm) the bird may stand so that its lowest point, `belowCm` under the ground line
 * on screen (1.2 for its toes, 4.7 for a stretched wing's tip), stays above the strip's 12 px gutter. The strip's
 * ground line (z = 0) is 0.2 of the strip's height above its foot, and S = height / 160 * 4.1 px per cm.
 */
export function groundZMax(
  S: number,
  belowCm: number,
  gutterPx = 12,
  alpha = (16 * Math.PI) / 180,
): number {
  const groundUp = (0.2 * 160) / 4.1; // cm on screen, the ground line above the strip's foot
  return (groundUp - belowCm - gutterPx / S) / Math.sin(alpha);
}

// ---- the cameo: once a visit, the bird turns up on the strip above the coast's last row ----
//
// Phases (logged with the modes, as `cameo:<phase>`): wait (the bird in its own strip; the cameo strip watched) ->
// on (the bird belongs to the cameo strip: it flies in from above the top edge, lands, looks round, preens, settles)
// -> over (it has left that strip, by the flight layer or unseen; it does not land there again) -> done (back in its
// own strip, where it lands again after its usual absence once that strip is on the screen).

export type CameoPhase = "wait" | "on" | "over" | "done";
/** The fog passage's progress as _mountains-fog.ts counts it: viewport heights scrolled since the fog gap's top met
 *  the viewport's bottom (0.5 the bank rising, about 1.5 the screen covered). */
export const fogProgress = (gapTop: number, vh: number) => (vh - gapTop) / vh;
/** The fog has come this far and the bird leaves. (The gap's top meets the viewport's bottom while the cameo strip is
 *  still in the lower half of a 1200 px screen, before the row under it is wholly in view; at 0.42 the strip is near
 *  the top of the screen, the row whole, and the bank's head well up from the bottom.) */
export const FOG_LEAVE = 0.42;
/** The cameo begins only while the fog is well short of that, so it is never a landing and an immediate departure. */
export const FOG_START_MAX = 0.3;
/** How long the cameo strip and the top of the row under it have been in view before the bird comes (s). */
export const CAMEO_WAIT_S = 1;
/** How much of the row under the cameo strip shows before that wait starts (px). */
export const ROW_SEEN_PX = 120;
/** The cameo strip is in view (all of it, with the top of the row under it) and the fog still low. */
export const cameoInView = (top: number, bottom: number, vh: number, fog: number) =>
  top >= 0 && bottom <= vh - ROW_SEEN_PX && fog < FOG_START_MAX;

// ---- the shadow on the sand ----

/** The bird's shadow under it, by the body's height above the sand (cm): full while it stands, fading and shrinking
 *  as it climbs, gone by about 55 cm (some 200 px up the screen). */
export function shadowOf(
  hCm: number,
  standY: number,
): { alpha: number; widthK: number } {
  const air = smooth((hCm - standY) / 42);
  return { alpha: 0.24 * (1 - air), widthK: 1 - 0.55 * air };
}
