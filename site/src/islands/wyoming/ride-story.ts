// The ride's story (November 7; Jack's morning review, verbatim in docs/ideation/2026-11-07-morning-review.verbatim.md,
// section 3: "my family was on horseback and ... we basically stopped by the edge of the river and took pictures ...
// the horses should come along, I should get off the horse, take the picture, and then the horses maybe stop there for
// the where I stood thing"; and section 2, M20: "my family on horseback is super far away when I first load in").
//
// The file walks the trail on the island's clock exactly as before (riders.ts THE PACE) until its leader reaches U_S,
// 16 s in (after the intro film's hand-over at 7.45 s, 7.74 at 72 fps, and its half-second dissolve: the film's last
// frame and the island's first agree, as before). There the wrangler turns the file back: a walking U-turn of radius
// U_R off the trail's inland side (away from the bank's lip, onto the open sage), each horse turning where the leader
// turned (every horse follows the leader's path, SPACING behind it); back along a lane 2 x U_R inland of the trail, so
// the file passes itself side by side while its tail is still going out; onto the trail again over MERGE once the
// last horse is round; and back along the crest, past his start view toward the camera, to his spot, where it halts
// with Jack's horse on the trail behind the place he stood (S_JACK: its middle 4.5 m behind his feet, its near side
// toward them). Once the last horse is round the turn the file walks on a little faster (V_BACK), and it halts at
// A_HALT, slowing as a walk does; every horse's clip runs on the ground it covers (riders.ts), so no hoof slides, and
// stopped, nothing moves but the standing pose (riders.ts THE STAND).
//
// The path is checked against the trail's own rules (pipeline/wyoming_riders.py trail(): the bank's lip, the
// spruce, willow and shrub crowns, the slope, the cover's last frame): the turn and the lane keep 6.3 m or more from
// the lip, 5.4 m from a crown's edge and 7.3 m from a trunk, under 3 degrees of slope, and 63 degrees or more off the
// cover's axis (its frame's half-width is 35.3), so no horse comes into Enter's last frame; the trail back is the
// trail's own (72 degrees or more off it here). Probed November 7 on the bake's own maps (the wyoming worker's notes).
//
// Everything is a function of the story's clock (the island's, ?t= and __riders.hold included): the hold-clock checks
// see the same file at the same second every time.

/** trail metres at which the leader turns, the turn's radius, the lane's run back beside the trail before it closes
 *  on it, and the closing's length (m) */
export const U_S = 545;
export const U_R = 2.75;
export const LANE_BACK = 33;
export const MERGE = 12;
/** m/s on the way back once the last horse is round the turn; the walk's speeding up and its halt (m/s^2) */
export const V_BACK = 1.4;
const A_UP = 0.15;
const A_HALT = 0.22;
/** trail metres at which Jack's horse halts (its middle; his feet are 4.45 m off the trail at 479.5) */
export const S_JACK = 480.5;
/** Jack's place in the file */
export const JACK = 4;

type EN = [number, number];

export interface StoryPath {
  /** the leader's path metres at story seconds t (t <= tU: the trail's own metres, s0 + speed t) */
  lead(t: number): number;
  /** the walk's own clock at t (the file's spacing breathes on it, riders.ts): t until the turn, then slower or faster
   *  as the walk is, and stopped while the file stands */
  tau(t: number): number;
  /** the path's ground point (east, north) at path metres p */
  at(p: number, out: EN): EN;
  /** the leader's speed at t, m/s */
  speed(t: number): number;
  /** story seconds: the leader at the turn, the halt */
  readonly tU: number;
  readonly tHalt: number;
  /** path metres: the leader at the halt */
  readonly pHalt: number;
  /** for the checks: the path after the turn, (east, north) every metre */
  points(): EN[];
}

/**
 * The story's path and clock, from the trail (points every 2 m and their arc length), the file's walk (s0, speed,
 * spacing, count) and how the spacing breathes (riders.ts: 0.6 m sin(0.05 tau + 1.7 i)).
 */
export function storyPath(trailAt: (s: number, out: EN) => EN, s0: number, speed: number, spacing: number, count: number): StoryPath {
  const p0: EN = [0, 0], p1: EN = [0, 0];
  /** the trail's heading at s (unit, east and north) and its inland normal (left of the way out: the side away
   *  from the bank's lip on this stretch of the crest) */
  const dirAt = (s: number): EN => {
    trailAt(s - 1, p0); trailAt(s + 1, p1);
    const de = p1[0] - p0[0], dn = p1[1] - p0[1], l = Math.hypot(de, dn) || 1;
    return [de / l, dn / l];
  };
  // ---- the path after U_S, as points every 0.25 m and their metres from U_S
  const pts: EN[] = [];
  const c0 = trailAt(U_S, [0, 0]);
  const d0 = dirAt(U_S), nl0: EN = [-d0[1], d0[0]];
  const ce: EN = [c0[0] + nl0[0] * U_R, c0[1] + nl0[1] * U_R];
  const arcN = Math.ceil((Math.PI * U_R) / 0.25);
  for (let k = 0; k <= arcN; k++) {
    const th = (k / arcN) * Math.PI, c = Math.cos(th), sn = Math.sin(th);
    pts.push([ce[0] - nl0[0] * U_R * c + d0[0] * U_R * sn, ce[1] - nl0[1] * U_R * c + d0[1] * U_R * sn]);
  }
  const smooth = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  const sEnd = U_S - LANE_BACK - MERGE;
  for (let s = U_S - 0.5; s > sEnd; s -= 0.5) {
    const off = 2 * U_R * (1 - smooth((U_S - LANE_BACK - s) / MERGE));
    const d = dirAt(s), q = trailAt(s, [0, 0]);
    pts.push([q[0] - d[1] * off, q[1] + d[0] * off]);
  }
  // (then the trail's own points, back toward its start, from path index retIdx)
  const retIdx = pts.length;
  for (let s = sEnd; s >= 0; s -= 1) pts.push(trailAt(s, [0, 0]));
  const P = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) P[i] = P[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  /** path metres (from U_S) where the trail's own points take over */
  const retAt = P[retIdx];
  const at = (p: number, out: EN): EN => {
    if (p <= U_S) return trailAt(p, out);
    const c = Math.min(p - U_S, P[P.length - 1]);
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m] <= c) lo = m; else hi = m; }
    const f = (c - P[lo]) / Math.max(1e-9, P[hi] - P[lo]);
    out[0] = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f;
    out[1] = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f;
    return out;
  };
  // ---- the clock: the leader's metres and the walk's own clock, every DT from the turn, until the halt
  const tU = (U_S - s0) / speed;
  /** path metres: the last horse round the turn (with a little margin) */
  const round = U_S + Math.PI * U_R + spacing * (count - 1) + 2;
  /** path metres of Jack's horse at the halt (on the trail's way back), and the leader's ahead of it */
  const pJack = U_S + retAt + (sEnd - S_JACK);
  const DT = 1 / 30;
  let ts: Float64Array = new Float64Array(0), ps: Float64Array = new Float64Array(0), ws: Float64Array = new Float64Array(0), vs: Float64Array = new Float64Array(0);
  let pHalt = pJack + spacing * JACK;
  for (let iter = 0; iter < 4; iter++) {
    const T: number[] = [], Pp: number[] = [], W: number[] = [], V: number[] = [];
    let t = tU, p = U_S, w = tU, v = speed;
    for (let n = 0; n < 200000; n++) {
      T.push(t); Pp.push(p); W.push(w); V.push(v);
      if (v <= 0) break;
      const cruise = p >= round ? Math.min(V_BACK, v + A_UP * DT) : speed;
      const left = pHalt - p;
      v = left <= 0 ? 0 : Math.min(cruise, Math.sqrt(2 * A_HALT * left));
      if (v < 0.02 && left < 0.01) v = 0;
      p = v > 0 ? Math.min(pHalt, p + v * DT) : pHalt;
      w += (v / speed) * DT;
      t += DT;
    }
    ts = Float64Array.from(T); ps = Float64Array.from(Pp); ws = Float64Array.from(W); vs = Float64Array.from(V);
    // (Jack's horse halts at pJack with the spacing's breath at the halt: the leader's halt moved by it)
    const want = pJack + spacing * JACK + 0.6 * Math.sin(ws[ws.length - 1] * 0.05 + JACK * 1.7);
    if (Math.abs(want - pHalt) < 1e-4) break;
    pHalt = want;
  }
  const look = (arr: Float64Array, t: number): number => {
    const k = (t - tU) / DT;
    if (k >= arr.length - 1) return arr[arr.length - 1];
    const i = Math.floor(k), f = k - i;
    return arr[i] + (arr[i + 1] - arr[i]) * f;
  };
  return {
    lead: (t) => (t <= tU ? s0 + speed * t : look(ps, t)),
    tau: (t) => (t <= tU ? t : look(ws, t)),
    speed: (t) => (t <= tU ? speed : look(vs, t)),
    at,
    tU,
    tHalt: ts[ts.length - 1],
    pHalt,
    points: () => {
      const out: EN[] = [];
      for (let p = U_S; p <= U_S + P[P.length - 1]; p += 1) out.push(at(p, [0, 0]));
      return out;
    },
  };
}
