// The Wyoming room's caterpillar: the skeleton and how it moves (used by _wyoming-caterpillar.ts, drawn by
// _wyoming-caterpillar-draw.ts). No drawing and no time here: computePose() takes the state of the gait and of the
// front end and returns where every joint, foot and knob base is.
//
// Units: the body at rest is about 100 long. The frame is the twig's: x runs along the twig the way he walks, y is
// up from the twig's top edge. Segments are numbered from the rear, because the wave of the walk starts there.
//
// Which end is which (worked out from IMG_3289): the four large bristled knobs sit on the second and third segments
// behind the head, the thorax, with the three pairs of small pointed true legs under them; the four pairs of fleshy
// yellow prolegs are under the middle of the abdomen and the last pair, the claspers, under the yellow-green end
// plate. So the knobbed, hunched end in the photograph is the front, the head tucked down under it.
//
// The walk is a caterpillar's: nothing slides. Every point of the body has a place along the twig that is fixed
// while its feet grip; a wave of release runs from the claspers to the head, and as it passes a point that point
// lets go, lifts, travels one stride and grips again. Between the part that has moved and the part that has not, the
// segments are pressed short and swell (computePose() keeps their volume), which is the hump.

export type Pt = [number, number];
export const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** Seeded hash, 0..1. */
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface Seg {
  name: string;
  /** length at rest */
  len: number;
  /** half-height at its fullest */
  r: number;
  /** the way it points at rest, degrees above the twig */
  pitch: number;
  proleg?: boolean;
  tleg?: boolean;
  thorax?: boolean;
}
/** Rear to front: ten abdominal segments (A10 the last), then the thorax. The pitches and radii are the photograph's
 * posture seen from the side: the back climbs from a low, tapering rear to its highest over A3 to A1 (about a third
 * of his length above the twig), and the thorax curls over and down from there, so the head hangs just clear of the
 * twig with the true legs bunched behind it. The gait only ever adds to this. */
export const SEGS: readonly Seg[] = [
  { name: 'A10', len: 6.6, r: 5.8, pitch: 36 },
  { name: 'A9', len: 5.9, r: 7.5, pitch: 23 },
  { name: 'A8', len: 7.6, r: 8.9, pitch: 13 },
  { name: 'A7', len: 8.1, r: 9.9, pitch: 8 },
  { name: 'A6', len: 8.5, r: 10.7, pitch: 5, proleg: true },
  { name: 'A5', len: 8.6, r: 11.4, pitch: 5, proleg: true },
  { name: 'A4', len: 8.7, r: 12.0, pitch: 5, proleg: true },
  { name: 'A3', len: 8.8, r: 12.6, pitch: 5, proleg: true },
  { name: 'A2', len: 8.9, r: 13.1, pitch: 5 },
  { name: 'A1', len: 8.8, r: 13.4, pitch: 0 },
  { name: 'T3', len: 7.4, r: 12.9, pitch: -20, tleg: true, thorax: true },
  { name: 'T2', len: 6.4, r: 11.3, pitch: -44, tleg: true, thorax: true },
  { name: 'T1', len: 5.4, r: 9.0, pitch: -62, tleg: true, thorax: true },
];
export const N = SEGS.length;
export const HEAD = { len: 3.0, r: 4.0, pitch: -58 };
/** The belly is flatter than the back; it lifts clear of the twig under A2 and A1 (the arch between the first
 * prolegs and the true legs) and comes down again under the thorax, where the legs are: the share of the half-height
 * that lies below the spine, at each joint (rear tip to the neck). */
export const BELLY = 0.9;
const BELLY_J = [0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.84, 0.7, 0.96, 1.18, 1.08, 0.8];
/** The belly's share at `a` along segment `i`. */
export const bellyAt = (i: number, a: number) => lerp(BELLY_J[i], BELLY_J[i + 1], a);
/** Where each true leg stands on the twig (T3, T2, T1), from the middle of its segment: bunched under the hunched
 * thorax, behind the head. */
const TFOOT = [-2.0, -4.2, -4.0];
/** The belly's clearance over the twig under the middle segments. */
const CLEAR = 5.8;

// ---- the body at rest ----
const REST: Pt[] = [];
{
  // built from the rear tip, then set down so the belly under the prolegs clears the twig by CLEAR
  let x = 0;
  let y = 0;
  REST.push([x, y]);
  for (const s of SEGS) {
    x += s.len * Math.cos(s.pitch * D2R);
    y += s.len * Math.sin(s.pitch * D2R);
    REST.push([x, y]);
  }
  let low = Infinity;
  for (let i = 0; i < SEGS.length; i++) if (SEGS[i].proleg) low = Math.min(low, (REST[i][1] + REST[i + 1][1]) / 2 - SEGS[i].r * BELLY);
  for (const p of REST) p[1] += CLEAR - low;
}
const REST_HEAD: Pt = [REST[N][0] + HEAD.len * Math.cos(HEAD.pitch * D2R), REST[N][1] + HEAD.len * Math.sin(HEAD.pitch * D2R)];
/** From the rear tip to the foremost point of the head, at rest. */
export const BODY_LEN = REST_HEAD[0] + HEAD.r;
/** Where along the body (0 rear .. 1 head) a point at rest x sits: the wave reaches it in that order. */
const sigmaOf = (x: number) => clamp01(x / REST_HEAD[0]);

// ---- the walk ----
/** One stride, at the walk. */
export const STRIDE = 12;
/** Seconds for the wave to run from the claspers to the head, and for one point of the body to let go, travel and
 * grip again. The wave is over at TRAVEL + SWING. */
export const TRAVEL = 1.3;
export const SWING = 0.65;
/** After a point grips again it sinks a little under its own weight and comes back: this long. */
export const SETTLE = 0.3;
export const WAVE = TRAVEL + SWING + SETTLE;
/** The rest between two waves. */
export const PAUSE = 0.3;
/** How far a point has travelled, 0..1, by `p` of its swing: a quick let-go, a steady carry, a soft landing. */
function carry(p: number): number {
  const a = 0.22; // the share of the swing spent speeding up, and again slowing down
  const v = 1 / (1 - a);
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (p < a) return (v * p * p) / (2 * a);
  if (p > 1 - a) return 1 - (v * (1 - p) * (1 - p)) / (2 * a);
  return v * (p - a / 2);
}
/** How far through its swing the point at `sigma` is, `t` seconds into the wave. */
const swingAt = (sigma: number, t: number) => clamp01((t - sigma * TRAVEL) / SWING);
/** Off the twig: 0 gripping, 1 at the top of the swing. Up fast, down with care. */
const liftOf = (p: number) => (p <= 0 || p >= 1 ? 0 : Math.sin(Math.PI * Math.pow(p, 0.82)));
const HUMP = 2.3;
/** The sink after landing, in units below rest: `t` seconds into the wave, at `sigma` along the body. */
const sinkAt = (sigma: number, t: number) => {
  const q = (t - sigma * TRAVEL - SWING) / SETTLE;
  return q <= 0 || q >= 1 ? 0 : 0.75 * Math.sin(Math.PI * Math.pow(q, 0.6)) * (1 - q);
};

// ---- the front end, lifted ----
/** How much of the front end's lift each segment has taken by its own direction (A3 keeps its grip; the turn is
 * spread over A2, A1 and the thorax). */
const LIFT_W = [0, 0, 0, 0, 0, 0, 0, 0, 0.2, 0.5, 0.78, 0.93, 1.0];
/** The reach, for eating: the hunch straightens and the front comes up a little, the mouth going up and forward. */
const REACH_W = [0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.42, 0.8, 1.0, 1.0];

export interface PoseIn {
  /** seconds into the wave (at the walk's own pace), or -1 between waves */
  wave: number;
  /** this wave's stride */
  stride: number;
  /** the front end lifted off the twig: 0 down, 1 reared, a little more in the sway */
  lift: number;
  /** -1 leaning forward and low .. 1 arched back */
  lean: number;
  /** the head's own tilt, radians (+ up) */
  nod: number;
  /** 0..1: the hunch straightened and the mouth carried up and forward (eating) */
  reach: number;
  /** where a ripple is, 1.25 (not yet at the head) down to -0.25 (past the tail), or null */
  ripple: number | null;
  /** how hard he is stepping: 1 at the walk, more in the scoot (a higher hump, feet lifted higher) */
  vigor?: number;
  /** the lifted front legs paddling: a phase in radians, or null when they are held still */
  paddle?: number | null;
  /** how hard they paddle, 0..1 (an act brings it in and takes it out gently); 1 if not given */
  paddleAmp?: number;
}
export const REST_POSE_IN: PoseIn = { wave: -1, stride: STRIDE, lift: 0, lean: 0, nod: 0, reach: 0, ripple: null };

export interface Leg {
  /** the segment it hangs from */
  seg: number;
  /** where the foot is */
  foot: Pt;
  /** 0 gripping the twig .. 1 clear of it */
  off: number;
}
export interface Pose {
  /** N+1 joints, rear tip to the neck */
  C: Pt[];
  /** unit normal (toward the back) at each joint */
  nrm: Pt[];
  /** half-height at each joint (the crease) and at each segment's fullest */
  rc: number[];
  R: number[];
  /** each segment's length now over its length at rest */
  squeeze: number[];
  head: { c: Pt; ang: number; r: number };
  mouth: Pt;
  prolegs: Leg[];
  clasper: Leg;
  tlegs: Leg[];
  /** how far the front end is off the twig, 0..1 (legs and knobs read it) */
  lifted: number;
  /** each segment's share of a ripple passing through it, 0..1 (the knobs on its back tip forward as it goes by) */
  flick: number[];
  /** the paddle's phase and strength while the front legs paddle (the big knobs wag in time), or null */
  wag: { at: number; amp: number } | null;
  /** the body's box, with room for knobs and bristles */
  box: { x0: number; y0: number; x1: number; y1: number };
}

const norm = (x: number, y: number): Pt => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

export function computePose(q: PoseIn): Pose {
  const walking = q.wave >= 0;
  // a short stride is a small step: less hump, less lift
  const amt = Math.min(1, q.stride / STRIDE + 0.25) * (q.vigor ?? 1);
  const C: Pt[] = [];
  // 1. the gait: each joint's place along the twig, and the hump
  for (let i = 0; i <= N; i++) {
    const s = sigmaOf(REST[i][0]);
    const p = walking ? swingAt(s, q.wave) : 0;
    // the rear end lifts clear and comes forward; the front reaches
    const more = 1 + 0.6 * smooth(1 - s / 0.14) - 0.35 * smooth((s - 0.7) / 0.2);
    C.push([REST[i][0] + (walking ? q.stride * carry(p) : 0), REST[i][1] + (HUMP * more * liftOf(p) - (walking ? sinkAt(s, q.wave) : 0)) * amt]);
  }
  // 2. lengths now, and the swell that keeps each segment's volume
  const cur: number[] = [];
  const squeeze: number[] = [];
  const R: number[] = [];
  for (let i = 0; i < N; i++) {
    const l = Math.hypot(C[i + 1][0] - C[i][0], C[i + 1][1] - C[i][1]);
    cur.push(l);
    squeeze.push(l / SEGS[i].len);
    R.push(SEGS[i].r * clamp(Math.pow(l / SEGS[i].len, -0.5), 0.95, i >= 9 ? 1.07 : 1.15));
  }
  // 3. a ripple: a swell running from the head to the tail, the body where it is
  const flick: number[] = [];
  for (let i = 0; i < N; i++) flick.push(0);
  if (q.ripple !== null) {
    for (let i = 0; i < N; i++) {
      const s = sigmaOf((REST[i][0] + REST[i + 1][0]) / 2);
      const d = (s - q.ripple) / 0.13;
      const pulse = Math.exp(-d * d);
      R[i] *= 1 + (i >= 9 ? 0.1 : 0.2) * pulse;
      flick[i] = pulse;
    }
    for (let i = 1; i <= N; i++) {
      const d = (sigmaOf(REST[i][0]) - q.ripple) / 0.13;
      // up as it comes, and a little down behind it
      C[i][1] += 3.6 * Math.exp(-d * d) - 0.9 * Math.exp(-(d - 1.5) * (d - 1.5));
    }
  }
  // 4. the front end: lifted (the pointer, the sway) and reaching (eating). Rebuilt joint by joint from A2 on, so
  //    the prolegs behind keep their grip.
  const lift = Math.max(0, q.lift);
  const reach = clamp01(q.reach);
  const unhunch = Math.max(clamp01(0.3 * Math.min(1, lift) + 0.3 * Math.max(0, q.lean) * Math.min(1, lift)), reach);
  const alpha = lift * (50 + 17 * q.lean) * D2R;
  const beta = reach * 29 * D2R;
  // the swing of the front end while walking: the thorax reaches forward and up a little as the wave gets there
  const front = walking ? liftOf(swingAt(0.97, q.wave)) * Math.min(1, amt) : 0;
  const frontUp = front * 7 * D2R;
  let dirHead = HEAD.pitch * D2R;
  const dir0: number[] = [];
  for (let j = 0; j < N; j++) dir0.push(Math.atan2(C[j + 1][1] - C[j][1], C[j + 1][0] - C[j][0]));
  for (let j = 8; j < N; j++) {
    const base = dir0[j];
    const straighten = SEGS[j].thorax ? -SEGS[j].pitch * D2R * (unhunch + 0.22 * front) : 0;
    const a = base + alpha * LIFT_W[j] + beta * REACH_W[j] + frontUp * REACH_W[j] + straighten * (reach > 0 ? lerp(1, 1.12, reach) : 1);
    C[j + 1] = [C[j][0] + cur[j] * Math.cos(a), C[j][1] + cur[j] * Math.sin(a)];
  }
  dirHead = HEAD.pitch * D2R * (1 - unhunch * 0.78 - 0.2 * front) + alpha + beta + frontUp + q.nod;
  const hc: Pt = [C[N][0] + HEAD.len * Math.cos(dirHead), C[N][1] + HEAD.len * Math.sin(dirHead)];
  // the mouth: low on the front of the head
  const mAng = dirHead - 38 * D2R;
  const mouth: Pt = [hc[0] + HEAD.r * 0.96 * Math.cos(mAng), hc[1] + HEAD.r * 0.96 * Math.sin(mAng)];

  // 5. normals and crease radii
  const nrm: Pt[] = [];
  const rc: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = C[Math.max(0, i - 1)];
    const b = C[Math.min(N, i + 1)];
    const t = norm(b[0] - a[0], b[1] - a[1]);
    nrm.push([-t[1], t[0]]);
    if (i === 0) rc.push(3.2);
    else if (i === N) rc.push(6.2);
    else rc.push(Math.min(R[i - 1], R[i]) * 0.865);
  }

  // 6. the legs. A foot is under its segment and moves only while its segment's swing carries it.
  const liftedFront = clamp01(lift * 1.6 + reach * 1.4);
  const prolegs: Leg[] = [];
  for (let i = 0; i < N; i++) {
    if (!SEGS[i].proleg) continue;
    const x0 = (REST[i][0] + REST[i + 1][0]) / 2;
    const p = walking ? swingAt(sigmaOf(x0), q.wave) : 0;
    const off = liftOf(p) * amt;
    prolegs.push({ seg: i, foot: [x0 + (walking ? q.stride * carry(p) : 0), off * 2.7], off });
  }
  const cx0 = REST[0][0] + 3.1;
  const cp = walking ? swingAt(sigmaOf(cx0), q.wave) : 0;
  const clasper: Leg = { seg: 0, foot: [cx0 + (walking ? q.stride * carry(cp) : 0), liftOf(cp) * amt * 3.8], off: liftOf(cp) * amt };
  const tlegs: Leg[] = [];
  for (let i = 0; i < N; i++) {
    if (!SEGS[i].tleg) continue;
    const mid: Pt = [(C[i][0] + C[i + 1][0]) / 2, (C[i][1] + C[i + 1][1]) / 2];
    // (its foot is under its hip, behind the head; its turn in the wave is its segment's, as before)
    const at = (REST[i][0] + REST[i + 1][0]) / 2 + (i - 10) * 0.5;
    const x0 = at + TFOOT[i - 10];
    const p = walking ? swingAt(sigmaOf(at), q.wave) : 0;
    const off = Math.max(liftOf(p) * amt, liftedFront);
    // gripping: on the twig ahead of its hip; lifted: held under the body, pointing forward and down
    const down: Pt = [x0 + (walking ? q.stride * carry(p) : 0) + 1.4 * liftOf(p) * amt, liftOf(p) * amt * 2.6];
    const held: Pt = [mid[0] - nrm[i][0] * (R[i] * bellyAt(i, 0.5) + 3.0) + 2.4 * Math.cos(dirHead + 0.5), mid[1] - nrm[i][1] * (R[i] * bellyAt(i, 0.5) + 3.0) + 2.4 * Math.sin(dirHead + 0.5)];
    if (q.paddle !== null && q.paddle !== undefined) {
      const w = liftedFront * 1.5 * (q.paddleAmp ?? 1);
      held[0] += w * Math.cos(q.paddle + i * 2.1);
      held[1] += w * 0.8 * Math.sin(q.paddle + i * 2.1);
    }
    tlegs.push({ seg: i, foot: [lerp(down[0], held[0], liftedFront), lerp(down[1], held[1], liftedFront)], off });
  }

  // 7. the box
  let x0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i <= N; i++) {
    const r = (i < N ? Math.max(R[i], i > 0 ? R[i - 1] : 0) : R[N - 1]) + 9.5;
    x0 = Math.min(x0, C[i][0] - r);
    x1 = Math.max(x1, C[i][0] + r);
    y1 = Math.max(y1, C[i][1] + r);
  }
  x1 = Math.max(x1, hc[0] + HEAD.r + 3);
  y1 = Math.max(y1, hc[1] + HEAD.r + 3);
  return {
    C,
    nrm,
    rc,
    R,
    squeeze,
    head: { c: hc, ang: dirHead, r: HEAD.r },
    mouth,
    prolegs,
    clasper,
    tlegs,
    lifted: liftedFront,
    flick,
    wag: q.paddle !== null && q.paddle !== undefined ? { at: q.paddle, amp: liftedFront * (q.paddleAmp ?? 1) } : null,
    box: { x0: x0 - 1, y0: -2.6, x1: x1 + 1, y1: y1 + 1 },
  };
}

/** A point of segment `i`: `a` 0..1 from its rear crease to its front one, `b` -1 at the belly .. 1 on the back. */
export function segPoint(P: Pose, i: number, a: number, b: number): Pt {
  const c0 = P.C[i];
  const c1 = P.C[i + 1];
  const n = norm(lerp(P.nrm[i][0], P.nrm[i + 1][0], a), lerp(P.nrm[i][1], P.nrm[i + 1][1], a));
  const rcA = lerp(P.rc[i], P.rc[i + 1], a);
  // the swell: fullest a little behind the middle, steep into the creases
  const bump = Math.pow(Math.sin(Math.PI * Math.pow(a, 1.08)), 0.72);
  const rad = b >= 0 ? rcA + (P.R[i] - rcA) * bump : (rcA + (P.R[i] - rcA) * bump * 0.5) * bellyAt(i, a);
  return [lerp(c0[0], c1[0], a) + n[0] * b * rad, lerp(c0[1], c1[1], a) + n[1] * b * rad];
}
/** The outward normal on the back of segment `i` at `a`. */
export function segNormal(P: Pose, i: number, a: number): Pt {
  return norm(lerp(P.nrm[i][0], P.nrm[i + 1][0], a), lerp(P.nrm[i][1], P.nrm[i + 1][1], a));
}

/** The mouth's path as he reaches: `n` points from reach 0 to 1, relative to the foremost point of the head at
 * rest. A leaf for him is grown along it, so the mouth is on the leaf's rib at every height. */
export function reachPath(n = 28): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const P = computePose({ ...REST_POSE_IN, reach: k / (n - 1) });
    out.push([P.mouth[0] - BODY_LEN, P.mouth[1]]);
  }
  return out;
}
