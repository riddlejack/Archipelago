// The cast, drawn: the casts. Each is a choreography: keyed tracks for his body, his rod hand, the rod's angle and
// the line hand, and a list of phases for the line, which is shaped deliberately (never simulated): a fly line is
// driven by the rod tip and by the loop that travels down it.
//
// World units are metres: x forward (toward the water), y up from the bank at his feet, z toward the viewer.
//
// The rod: an angle in its stroke plane (0 forward level, 90 upright, 180 back level) and the plane's tilt from
// upright (8 degrees out for an overhead cast, 62 for a side-arm cast). It loads by its own motion: the tip deflects
// against the stroke in proportion to the rod's speed over the last 60 ms, and straightens as soon as the hand stops.
//
// The line, N points by length from the tip:
//   hang   lying on the water from a contact point to the fly, hanging to it from the tip in a curve; as the tip
//          rises the curve lengthens and the line slides in across the water (the length is kept). With `bg` 1 the
//          curve swings behind the rod as the roll cast's D.
//   pull   during a stroke: the near line follows the tip at once, the far line later, and it straightens toward its
//          far end; off the water from the tip outward.
//   loop   after a stop: the rod leg runs straight from the tip to the loop, the loop (a half turn of radius r) travels
//          in the direction of the stop, and the fly leg is the line as it lay at the stop, carried round through the
//          loop; when the fly leg is spent the loop opens and the leader turns over. The line drops as it hangs, the
//          rod leg most where the loop passed it longest ago.
//   fall   the lay-down: from the unrolled line to the line lying on the water, the far end first; the fly lands and
//          rings spread from it.
// The water is a floor: nothing of the line goes under it.
import { WATER_H } from './_wyoming-cast-sheet';

export type V3 = [number, number, number];
export const N = 72;
const G = 2.6; // m/s²: how fast a line in the air settles (lighter than free fall: air holds it)
export const ROD = 2.6; // m from the hand to the tip (a 9 ft rod held at the cork)
export const BUTT = 0.2; // m of rod below the hand: the rest of the grip and the reel seat
export const LEADER = 2.4; // m of leader at the end of the line
const YW = WATER_H; // the water's surface, metres (below his feet: the bank stands a little over it)

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// --- tracks ---------------------------------------------------------------------------------------------------
/** how a segment between two keys is travelled: `in` accelerates to a dead stop (a casting stroke), `out` slows to
 * the key, `io` both, `lin` steady */
export type Ease = 'io' | 'in' | 'out' | 'lin';
export type Key = [number, number, Ease?];
const easeOf = (e: Ease | undefined, u: number) => {
  switch (e) {
    case 'in':
      return Math.pow(u, 2.3);
    case 'out':
      return 1 - (1 - u) * (1 - u);
    case 'lin':
      return u;
    default:
      return u * u * (3 - 2 * u);
  }
};
export function track(keys: Key[], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return lerp(v0, v1, easeOf(e, (t - t0) / Math.max(1e-6, t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
}

// He is right-handed and seen from his left, as his father is in DSC_8152: facing the water at the left with his
// chest turned toward the viewer, the rod hand on the far side (z < 0), the line hand on the near side (z > 0).
// Channels: th, ps the rod's angle and its plane's tilt (negative: out to his right, away from the viewer); hx, hy,
// hz the rod hand (the grip); px the pelvis forward (weight to the front foot); kn the knees' give; ln the spine's lean
// forward; tw the shoulders' turn (rad, + toward his left, opening to the viewer; the hips follow by a third); lhx,
// lhy, lhz the line hand; bg the roll cast's D; hd the head's pitch (rad, + up); hw the head's turn (rad, absolute:
// 0 looks along the cast, + toward the viewer, - over his right shoulder).
export const CHANNELS = ['th', 'ps', 'hx', 'hy', 'hz', 'px', 'kn', 'ln', 'tw', 'lhx', 'lhy', 'lhz', 'bg', 'hd', 'hw'] as const;
export type Channel = (typeof CHANNELS)[number];
/** a pose; `ev` is where the rod hand is going (its travel over the next 70 ms), so the elbow can lead it */
export type Pose = Record<Channel, number> & { L: number; bend: number; ev: V3 };

/** at rest: planted, knees soft, weight a little forward; the rod low toward his line, the line pinched under a
 * finger of the rod hand and held in the line hand at his belt */
export const REST: Record<Channel, number> = {
  th: -10,
  ps: -8,
  hx: 0.42,
  hy: 0.99,
  hz: -0.12,
  px: 0.03,
  kn: 0.034,
  ln: 0.12,
  tw: 0,
  lhx: 0.25,
  lhy: 0.94,
  lhz: 0.13,
  bg: 0,
  hd: -0.26,
  hw: 0.12,
};

// --- the rod --------------------------------------------------------------------------------------------------
const RAD = Math.PI / 180;
/** a direction in the stroke plane: angle a (deg) from forward, plane tilted ps (deg) toward the viewer */
export const inPlane = (a: number, ps: number): V3 => [Math.cos(a * RAD), Math.sin(a * RAD) * Math.cos(ps * RAD), Math.sin(a * RAD) * Math.sin(ps * RAD)];

/** the rod's centreline, butt to tip (13 points), for a hand, angle, tilt and bend (rad at the tip) */
export function rodPoints(h: V3, th: number, ps: number, bend: number): V3[] {
  const d = inPlane(th, ps);
  const out: V3[] = [[h[0] - d[0] * BUTT, h[1] - d[1] * BUTT, h[2] - d[2] * BUTT]];
  let p: V3 = [h[0], h[1], h[2]];
  out.push(p);
  const n = 11;
  for (let i = 1; i <= n; i++) {
    const s = (i - 0.5) / n;
    const a = th + (bend / RAD) * s * s;
    const di = inPlane(a, ps);
    p = [p[0] + (di[0] * ROD) / n, p[1] + (di[1] * ROD) / n, p[2] + (di[2] * ROD) / n];
    out.push(p);
  }
  return out;
}

// --- shapes ---------------------------------------------------------------------------------------------------
export type Shape = Float32Array; // N * 3

/** resample a dense polyline (with its total) to N points at s_i = L i / (N-1); past its end it runs straight on */
function resample(pts: V3[], L: number, out: Shape = new Float32Array(N * 3)): Shape {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  let j = 1;
  for (let i = 0; i < N; i++) {
    const s = (L * i) / (N - 1);
    while (j < pts.length - 1 && cum[j] < s) j++;
    const a = pts[j - 1];
    const b = pts[j];
    const seg = Math.max(1e-6, cum[j] - cum[j - 1]);
    const k = (s - cum[j - 1]) / seg;
    out[i * 3] = a[0] + (b[0] - a[0]) * k;
    out[i * 3 + 1] = a[1] + (b[1] - a[1]) * k;
    out[i * 3 + 2] = a[2] + (b[2] - a[2]) * k;
  }
  return out;
}

/** the point of a shape at arc length s (by index; the shape's points are evenly spaced over L) */
function at(sh: Shape, L: number, s: number): V3 {
  const f = Math.max(0, Math.min(N - 1, (s / L) * (N - 1)));
  const i = Math.min(N - 2, Math.floor(f));
  const k = f - i;
  return [lerp(sh[i * 3], sh[i * 3 + 3], k), lerp(sh[i * 3 + 1], sh[i * 3 + 4], k), lerp(sh[i * 3 + 2], sh[i * 3 + 5], k)];
}

/** where the hanging line meets the water, for a tip and the D's share */
function contact(T: V3, hand: V3, bg: number): V3 {
  const h = Math.max(0.05, T[1] - YW);
  const lay = T[0] + 1.5 * h + 0.45;
  const d = hand[0] + 0.7;
  return [lerp(lay, d, bg), YW, lerp(T[2] * 0.6, hand[2] * 0.5, bg)];
}

/** the line hanging from the tip and lying on the water toward the target (fly) */
export function hang(T: V3, hand: V3, L: number, target: V3, bg: number, out?: Shape): Shape {
  const h = Math.max(0.05, T[1] - YW);
  const C = contact(T, hand, bg);
  let dx = target[0] - C[0];
  let dz = target[2] - C[2];
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl;
  dz /= dl;
  // the curve: leaving the tip downward (forward when laid, back for the D), arriving along the water
  // laid: the line sags from the tip in one easy curve and meets the water flat; the D: it swings back behind the
  // rod and comes round to the water in front of him
  const span = Math.max(0.3, C[0] - T[0]);
  const p1: V3 = [T[0] + lerp(0.3 * span, -0.62 * h, bg), T[1] - lerp(0.22, 0.42, bg) * h, T[2] + lerp(0, 0.1, bg)];
  // (the D's belly hangs behind him in the air, at about his waist, not down on the bank)
  const p2: V3 = [C[0] - lerp(dx * 0.38 * span, 0.5 * h, bg), YW + lerp(0, 0.42, bg) * h, C[2] - dz * 0.38 * span * (1 - bg)];
  const pts: V3[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const b0 = u * u * u;
    const b1 = 3 * u * u * t;
    const b2 = 3 * u * t * t;
    const b3 = t * t * t;
    pts.push([b0 * T[0] + b1 * p1[0] + b2 * p2[0] + b3 * C[0], b0 * T[1] + b1 * p1[1] + b2 * p2[1] + b3 * C[1], b0 * T[2] + b1 * p1[2] + b2 * p2[2] + b3 * C[2]]);
  }
  // on the water: straight toward the fly, with the slight slack of a line that has settled
  const lay = Math.max(0.5, L);
  for (let k = 1; k <= 12; k++) {
    const s = (lay * k) / 12;
    const wob = 0.05 * Math.sin(s * 1.9 + 0.6) * Math.min(1, s / 1.5);
    pts.push([C[0] + dx * s - dz * wob, YW, C[2] + dz * s + dx * wob]);
  }
  return resample(pts, L, out);
}

/** the air part's length of a hanging line (so a fly can be laid on a target: L = this + |target - contact|) */
export function hangAir(T: V3, hand: V3, target: V3): number {
  const sh = hang(T, hand, 40, target, 0);
  const C = contact(T, hand, 0);
  // the first point on the water
  for (let i = 1; i < N; i++) {
    if (sh[i * 3 + 1] <= YW + 1e-4) {
      const s = (40 * i) / (N - 1);
      const back = Math.hypot(sh[i * 3] - C[0], sh[i * 3 + 2] - C[2]);
      return s - back;
    }
  }
  return 2;
}

function floor(sh: Shape) {
  for (let i = 0; i < N; i++) if (sh[i * 3 + 1] < YW) sh[i * 3 + 1] = YW;
  return sh;
}

// --- phases ---------------------------------------------------------------------------------------------------
export type Phase =
  | { t: number; kind: 'hang'; target: 'from' | 'to' }
  | { t: number; kind: 'pull'; dur: number }
  | { t: number; kind: 'loop'; a: number; r: number; dur: number; anchor?: boolean }
  | { t: number; kind: 'fall'; dur: number };

export interface Rings {
  t: number;
  at: V3;
  /** 3 for the fly landing, 1 for a trout rising */
  n: number;
  big: number;
  seed: number;
}

export type Kind = 'overhead' | 'roll' | 'side' | 'long';
export const KINDS: Kind[] = ['overhead', 'roll', 'side', 'long'];

export interface Lay {
  L: number;
  target: V3;
}

export interface Cast {
  kind: Kind;
  dur: number;
  tracks: Partial<Record<Channel, Key[]>>;
  Lk: Key[];
  phases: Phase[];
  rings: Rings[];
  from: Lay;
  to: Lay;
}

// --- the rig's frame: what a pose puts where ---------------------------------------------------------------------
export function poseAt(c: Cast | null, t: number, rest: Lay): Pose {
  const p = {} as Pose;
  for (const ch of CHANNELS) {
    const k = c?.tracks[ch];
    p[ch] = k ? track(k, t) : REST[ch];
  }
  p.L = c ? track(c.Lk, t) : rest.L;
  // the rod's load: against its own motion over the last 60 ms
  if (c?.tracks.th) {
    const w = 0.06;
    const om = (track(c.tracks.th, t) - track(c.tracks.th, t - w)) / w; // deg/s
    p.bend = -om * RAD * 0.034;
    p.bend = Math.max(-0.75, Math.min(0.75, p.bend));
  } else p.bend = 0;
  // where the rod hand is going
  if (c) {
    const tr = c.tracks;
    const ahead = (ch: 'hx' | 'hy' | 'hz') => (tr[ch] ? track(tr[ch]!, t + 0.07) - p[ch] : 0);
    p.ev = [ahead('hx'), ahead('hy'), ahead('hz')];
  } else p.ev = [0, 0, 0];
  return p;
}
export const handOf = (p: Pose): V3 => [p.hx, p.hy, p.hz];
export function tipOf(p: Pose): V3 {
  const r = rodPoints(handOf(p), p.th, p.ps, p.bend);
  return r[r.length - 1];
}

// --- the line at a time ------------------------------------------------------------------------------------------
export class LineMachine {
  private starts: (Shape | null)[] = [];
  constructor(private c: Cast) {}
  private tip(t: number) {
    return tipOf(poseAt(this.c, t, this.c.from));
  }
  private L(t: number) {
    return track(this.c.Lk, t);
  }
  /** the shape at t, as phase i computes it */
  private phaseShape(i: number, t: number, out?: Shape): Shape {
    const c = this.c;
    const ph = c.phases[i];
    const pose = poseAt(c, t, c.from);
    const T = tipOf(pose);
    const L = this.L(t);
    const tau = t - ph.t;
    switch (ph.kind) {
      case 'hang': {
        const lay = ph.target === 'from' ? c.from : c.to;
        return floor(hang(T, handOf(pose), L, lay.target, pose.bg, out));
      }
      case 'pull': {
        const old = this.startShape(i);
        const Ts = this.tip(ph.t);
        const Ls = this.L(ph.t);
        const sh = out ?? new Float32Array(N * 3);
        const fly = at(old, Ls, Ls);
        let fx = fly[0] - T[0];
        let fy = fly[1] - T[1];
        let fz = fly[2] - T[2];
        const fl = Math.hypot(fx, fy, fz) || 1;
        fx /= fl;
        fy /= fl;
        fz /= fl;
        const u = tau / ph.dur;
        for (let k = 0; k < N; k++) {
          const s = (L * k) / (N - 1);
          const q = s / L;
          const o = at(old, Ls, Math.min(Ls, s));
          const drag = Math.pow(1 - q, 1.5);
          const dx = o[0] + (T[0] - Ts[0]) * drag;
          const dy = o[1] + (T[1] - Ts[1]) * drag;
          const dz = o[2] + (T[2] - Ts[2]) * drag;
          // the near line straightens first, the fly last
          const w = smooth((u - 0.55 * q) / 0.45) * 0.92;
          sh[k * 3] = lerp(dx, T[0] + fx * s, w);
          sh[k * 3 + 1] = lerp(dy, T[1] + fy * s, w);
          sh[k * 3 + 2] = lerp(dz, T[2] + fz * s, w);
        }
        return floor(sh);
      }
      case 'loop': {
        const old = this.startShape(i);
        const T0 = this.tip(ph.t);
        const L0 = this.L(ph.t);
        const pose0 = poseAt(c, ph.t, c.from);
        const u = inPlane(ph.a, pose0.ps);
        // the loop opens on the side the line lay at the stop
        const mid = at(old, L0, L0 * 0.5);
        const v: V3 = [mid[0] - T0[0], mid[1] - T0[1], mid[2] - T0[2]];
        const vu = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
        let n: V3 = [v[0] - u[0] * vu, v[1] - u[1] * vu, v[2] - u[2] * vu];
        const nl = Math.hypot(n[0], n[1], n[2]);
        n = nl > 1e-3 ? [n[0] / nl, n[1] / nl, n[2] / nl] : [0, 1, 0];
        const P = 1.45;
        const x = clamp01(tau / ph.dur);
        const a = L * (1 - Math.pow(1 - x, P));
        const r = Math.max(0, Math.min(ph.r, a * 0.45, (L - a) / Math.PI));
        const Lp: V3 = [T0[0] + u[0] * a, T0[1] + u[1] * a, T0[2] + u[2] * a];
        const root: V3 = [Lp[0] + n[0] * 2 * r, Lp[1] + n[1] * 2 * r, Lp[2] + n[2] * 2 * r];
        const shoot = L - L0; // line let go through the guides since the stop: it joins the rod leg
        const sOld0 = Math.max(0, a + Math.PI * r - shoot);
        const o0 = at(old, L0, Math.min(L0, sOld0));
        const sh = out ?? new Float32Array(N * 3);
        const flyDrop = 0.5 * G * 0.45 * tau * tau;
        for (let k = 0; k < N; k++) {
          const s = (L * k) / (N - 1);
          let px: number;
          let py: number;
          let pz: number;
          if (s <= a && a > 1e-4) {
            const f = s / a;
            px = lerp(T[0], Lp[0], f);
            py = lerp(T[1], Lp[1], f);
            pz = lerp(T[2], Lp[2], f);
            // dropped by how long since the loop passed here
            const xp = 1 - Math.pow(Math.max(0, 1 - s / L), 1 / P);
            const since = Math.max(0, tau - xp * ph.dur);
            py -= 0.5 * G * since * since * Math.min(1, s / 0.7);
          } else if (s <= a + Math.PI * r && r > 1e-4) {
            const phi = (s - a) / r;
            px = Lp[0] + n[0] * r * (1 - Math.cos(phi)) + u[0] * r * Math.sin(phi);
            py = Lp[1] + n[1] * r * (1 - Math.cos(phi)) + u[1] * r * Math.sin(phi) - flyDrop;
            pz = Lp[2] + n[2] * r * (1 - Math.cos(phi)) + u[2] * r * Math.sin(phi);
          } else if (ph.anchor) {
            // the roll cast's lower leg: taut from the loop back down to the fly where it sits on the water, until
            // the loop comes to it and lifts it
            const A = at(old, L0, L0);
            const leg = Math.max(1e-3, L - a - Math.PI * r);
            const ax = A[0] - root[0];
            const ay = A[1] - root[1];
            const az = A[2] - root[2];
            const dl = Math.hypot(ax, ay, az) || 1e-3;
            const reachK = Math.min(1, leg / dl);
            const f = (s - a - Math.PI * r) / leg;
            // the leg leaves the loop steeply and flattens into the water as it peels off it
            const E: V3 = [root[0] + ax * reachK, root[1] + ay * reachK, root[2] + az * reachK];
            const Cc: V3 = [E[0] + (root[0] - E[0]) * 0.32, E[1] + (root[1] - E[1]) * 0.08, E[2] + (root[2] - E[2]) * 0.32];
            const u1 = 1 - f;
            px = u1 * u1 * root[0] + 2 * u1 * f * Cc[0] + f * f * E[0];
            py = u1 * u1 * root[1] + 2 * u1 * f * Cc[1] + f * f * E[1];
            pz = u1 * u1 * root[2] + 2 * u1 * f * Cc[2] + f * f * E[2];
          } else {
            const so = Math.min(L0, Math.max(0, s - shoot));
            const o = at(old, L0, so);
            px = root[0] + o[0] - o0[0];
            py = root[1] + o[1] - o0[1] - flyDrop;
            pz = root[2] + o[2] - o0[2];
          }
          sh[k * 3] = px;
          sh[k * 3 + 1] = py;
          sh[k * 3 + 2] = pz;
        }
        return floor(sh);
      }
      case 'fall': {
        const prev = this.phaseShape(i - 1, t);
        const lay = c.to;
        const fin = floor(hang(T, handOf(pose), L, lay.target, 0));
        const sh = out ?? new Float32Array(N * 3);
        for (let k = 0; k < N; k++) {
          const q = k / (N - 1);
          // it falls nearly flat, the leader and fly a moment ahead
          const w = smooth((tau - (1 - q) * 0.1 * ph.dur) / (0.9 * ph.dur));
          sh[k * 3] = lerp(prev[k * 3], fin[k * 3], w);
          sh[k * 3 + 1] = lerp(prev[k * 3 + 1], fin[k * 3 + 1], w);
          sh[k * 3 + 2] = lerp(prev[k * 3 + 2], fin[k * 3 + 2], w);
        }
        return floor(sh);
      }
    }
  }
  /** the shape as it stood when phase i began (kept: every phase's start is computed once) */
  private startShape(i: number): Shape {
    const got = this.starts[i];
    if (got) return got;
    const ph = this.c.phases[i];
    const sh = i === 0 ? this.phaseShape(0, ph.t) : this.phaseShape(i - 1, ph.t);
    this.starts[i] = sh;
    return sh;
  }
  at(t: number, out?: Shape): Shape {
    const ps = this.c.phases;
    let i = 0;
    while (i + 1 < ps.length && ps[i + 1].t <= t) i++;
    return this.phaseShape(i, t, out);
  }
}

/** the line at rest: lying on the water toward its target */
export function restLine(rest: Lay, out?: Shape): Shape {
  const p = poseAt(null, 0, rest);
  return floor(hang(tipOf(p), handOf(p), rest.L, rest.target, 0, out));
}

// --- targets ----------------------------------------------------------------------------------------------------
export const MIN_L = 4.2;
export const MAX_L = 12.2;
/** the line length beyond the tip that lays the fly on this target from the rest pose */
export function lengthFor(target: V3): number {
  const p = poseAt(null, 0, { L: 7, target });
  return hangAir(tipOf(p), handOf(p), target) + Math.hypot(target[0] - contact(tipOf(p), handOf(p), 0)[0], target[2] - contact(tipOf(p), handOf(p), 0)[2]);
}
/** a target brought within reach: the fly no nearer than MIN_L allows, no farther than MAX_L */
export function reach(target: V3): Lay {
  const p = poseAt(null, 0, { L: 7, target });
  const T = tipOf(p);
  const C = contact(T, handOf(p), 0);
  let dx = target[0] - C[0];
  let dz = target[2] - C[2];
  let d = Math.hypot(dx, dz) || 1;
  dx /= d;
  dz /= d;
  const air = hangAir(T, handOf(p), target);
  d = Math.max(MIN_L - air, Math.min(MAX_L - air, d));
  const t: V3 = [C[0] + dx * d, YW, C[2] + dz * d];
  return { L: air + d, target: t };
}
export const DEFAULT_TARGET: V3 = [9.2, YW, 0.1];

// --- the choreographies ----------------------------------------------------------------------------------------
/** A builder for keyed tracks: `k(ch, t, v, e)` adds a key; every channel starts and ends at rest. */
class Score {
  tracks: Partial<Record<Channel, Key[]>> = {};
  k(ch: Channel, t: number, v: number, e?: Ease) {
    (this.tracks[ch] ??= [[0, REST[ch]]]).push([t, v, e]);
    return this;
  }
  /** many channels at once */
  set(t: number, vals: Partial<Record<Channel, number>>, e?: Ease) {
    for (const [ch, v] of Object.entries(vals)) this.k(ch as Channel, t, v as number, e);
    return this;
  }
  /** hold each of these channels at its last key until t (so the next key's ease starts there) */
  hold(t: number, chs: Channel[] = BODY) {
    for (const ch of chs) {
      const k = (this.tracks[ch] ??= [[0, REST[ch]]]);
      const lastK = k[k.length - 1];
      if (lastK[0] < t - 1e-4) k.push([t, track(k, t), 'lin']);
    }
    return this;
  }
  end(t: number, e: Ease = 'io') {
    for (const ch of Object.keys(this.tracks) as Channel[]) this.k(ch, t, REST[ch], e);
    return this;
  }
}

const BODY: Channel[] = ['th', 'ps', 'hx', 'hy', 'hz', 'px', 'kn', 'ln', 'tw', 'hd'];
const HAND_BACK = { hx: 0.11, hy: 1.67, hz: -0.29 };
const HAND_FWD = { hx: 0.52, hy: 1.34, hz: -0.25 };
/** a key for the head's turn (the caller keeps them in time order) */
const look = (S: Score, t: number, v: number, e: Ease = 'io') => S.k('hw', t, v, e);

/** An overhead cast: pick-up, `falses` false casts, a lay-down; `haul` how far the line hand pulls on each stroke
 * (a double haul when large), the final delivery shooting line to the target. The body carries it: on each back
 * stroke the weight goes to the back foot and the shoulders turn to his right, the head turning after the stop to
 * watch the loop go back (all the way on the first, a glance after); he waits for it; on the forward stroke the
 * weight comes onto the front foot, the shoulders turn back through and he leans into it, eyes on the loop. */
function overhead(from: Lay, to: Lay, falses: number, haul: number, kind: Kind, seed: number): Cast {
  const S = new Score();
  const ph: Phase[] = [{ t: 0, kind: 'hang', target: 'from' }];
  const carry = Math.min(7.0, to.L, Math.max(MIN_L, from.L));
  const Lk: Key[] = [[0, from.L]];
  const big = kind === 'long';
  // the pick-up: the rod rises slowly, the line slides in; line stripped to the carrying length
  let t = 0.55;
  S.set(t, { th: 32, hx: 0.36, hy: 1.12, hz: -0.14, px: 0.01, ln: 0.06, tw: -0.06, lhx: 0.18, lhy: 0.98, lhz: 0.12, hd: -0.18 }, 'io');
  look(S, t, 0.04);
  Lk.push([t, carry, 'io']);
  const backD = 0.62;
  const fwdD = 0.62;
  const stroke = big ? 0.27 : 0.24;
  for (let i = 0; i <= falses; i++) {
    // the back stroke: accelerate to a stop at one o'clock
    S.hold(t);
    const t1 = t + stroke;
    ph.push({ t, kind: 'pull', dur: stroke });
    S.set(t1, { th: big ? 122 : 116, ...HAND_BACK, px: -0.09, kn: 0.04, ln: -0.01, tw: big ? -0.5 : -0.42, hd: 0.08 }, 'in');
    S.set(t1, { lhx: 0.1 - haul * 0.25, lhy: 0.92 - haul * 0.55, lhz: 0.17 }, 'in');
    ph.push({ t: t1, kind: 'loop', a: big ? 160 : 162, r: 0.3, dur: backD });
    const back = i === 0 ? -1.25 : -0.7;
    look(S, t1 - 0.04, i === 0 ? 0.04 : 0.14);
    look(S, t1 + 0.24, back);
    // the pause: the rod drifts a little back while the loop unrolls behind; the line hand gives line back
    const t2 = t1 + backD * 0.94;
    S.set(t1 + 0.22, { th: big ? 128 : 123, hy: 1.7, hx: 0.09 }, 'out');
    S.set(t2, { lhx: 0.12, lhy: 1.18, lhz: 0.1 }, 'io');
    look(S, t2 - 0.02, back * 0.9);
    // the forward stroke: weight onto the front foot, accelerate to a stop at ten o'clock
    const last = i === falses;
    const t3 = t2 + stroke + 0.02;
    S.hold(t2);
    ph.push({ t: t2, kind: 'pull', dur: t3 - t2 });
    S.set(t3, { th: last ? 54 : 62, ...HAND_FWD, px: 0.095, kn: 0.06, ln: 0.17, tw: big ? 0.28 : 0.22, hd: -0.08 }, 'in');
    S.set(t3, { lhx: 0.24 - haul * 0.1, lhy: 0.95 - haul * 0.6, lhz: 0.17 }, 'in');
    look(S, t3 + 0.1, 0.16);
    ph.push({ t: t3, kind: 'loop', a: last ? -9 : 7, r: 0.28, dur: last ? fwdD + 0.12 : fwdD });
    if (last) {
      // shoot: the line hand lets go and the loop carries the line out to the target
      Lk.push([t3, carry, 'lin']);
      Lk.push([t3 + fwdD + 0.1, to.L, 'out']);
      // follow the line down to the water
      const tf = t3 + fwdD * 0.86;
      ph.push({ t: tf, kind: 'fall', dur: 0.55 });
      S.set(t3 + 0.25, { th: 40, hx: 0.5, hy: 1.18 }, 'out');
      S.k('hd', tf + 0.3, -0.34, 'io');
      S.set(tf + 0.75, { th: REST.th, hx: REST.hx, hy: REST.hy, hz: REST.hz, px: 0.04, ln: 0.1, tw: 0 }, 'io');
      S.set(tf + 0.75, { lhx: REST.lhx, lhy: REST.lhy, lhz: REST.lhz }, 'io');
      const land = tf + 0.55 * 0.9;
      const rings: Rings[] = [{ t: land, at: to.target, n: 3, big: 1, seed }];
      const end = landEnd(land, rings, seed, to);
      S.end(end - 0.5);
      return { kind, dur: end, tracks: S.tracks, Lk, phases: ph, rings, from, to };
    }
    // a false cast: drift a little forward, then back again as the loop straightens
    t = t3 + fwdD * 0.94;
    S.set(t3 + 0.2, { th: 57, hy: 1.27 }, 'out');
    S.set(t, { lhx: 0.12, lhy: 1.16, lhz: 0.1 }, 'io');
  }
  throw new Error('unreachable');
}

/** after the fly lands: the rings run their course, and now and then a trout rises near the fly */
function landEnd(land: number, rings: Rings[], seed: number, to: Lay): number {
  let end = land + 2.6;
  const r = ((seed * 9301 + 49297) % 233280) / 233280;
  if (r < 0.34) {
    const off = 0.55 + r * 1.3;
    rings.push({ t: land + 1.3 + r, at: [to.target[0] + off * (r < 0.17 ? 1 : -1), to.target[1], to.target[2] + 0.4 - r], n: 1, big: 1.5, seed: seed + 7 });
    end = land + 1.3 + r + 3.2;
  }
  return end;
}

/** The roll cast: the rod drawn slowly back to one o'clock, the line sliding in across the water and hanging behind
 * the rod as a D (he glances back at it); a short pause; a crisp forward stroke; the loop rolls out over the water
 * and lays the line out. */
function roll(from: Lay, to: Lay, seed: number): Cast {
  const S = new Score();
  const carry = Math.min(7.6, Math.max(MIN_L + 1, from.L));
  const Lk: Key[] = [
    [0, from.L],
    [1.3, carry, 'io'],
  ];
  const ph: Phase[] = [{ t: 0, kind: 'hang', target: 'from' }];
  S.set(1.3, { th: 104, ps: -24, hx: 0.0, hy: 1.44, hz: -0.3, px: -0.075, ln: 0.01, tw: -0.32, bg: 1, lhx: 0.14, lhy: 1.02, lhz: 0.12, hd: -0.1 }, 'io');
  look(S, 0.45, 0.08);
  look(S, 1.2, -0.8);
  // the D hangs; then the forward stroke, accelerating to a stop
  S.set(1.55, { th: 107, hy: 1.46 }, 'out');
  S.hold(1.6);
  look(S, 1.6, -0.62);
  const stop = 1.89;
  S.set(stop, { th: 40, ps: -14, hx: 0.52, hy: 1.16, hz: -0.24, px: 0.095, ln: 0.19, tw: 0.2, lhx: 0.22, lhy: 0.84, lhz: 0.16, hd: -0.2 }, 'in');
  look(S, stop + 0.08, 0.16);
  ph.push({ t: stop, kind: 'loop', a: -21, r: 0.3, dur: 0.95, anchor: true });
  Lk.push([stop, carry, 'lin']);
  Lk.push([stop + 0.9, to.L, 'out']);
  const tf = stop + 0.82;
  ph.push({ t: tf, kind: 'fall', dur: 0.5 });
  S.set(stop + 0.3, { th: 34, hy: 1.12 }, 'out');
  S.k('hd', tf + 0.25, -0.32, 'io');
  S.set(tf + 0.7, { th: REST.th, ps: REST.ps, hx: REST.hx, hy: REST.hy, hz: REST.hz, px: 0.04, ln: 0.1, tw: 0, bg: 0, lhx: REST.lhx, lhy: REST.lhy, lhz: REST.lhz }, 'io');
  const land = tf + 0.5 * 0.9;
  const rings: Rings[] = [{ t: land, at: to.target, n: 3, big: 0.9, seed }];
  const end = landEnd(land, rings, seed, to);
  S.end(end - 0.5);
  // during the drawback and the stroke the line hangs (the D); the bg channel swings it behind
  return { kind: 'roll', dur: end, tracks: S.tracks, Lk, phases: ph, rings, from, to };
}

/** The side-arm cast: the rod laid over to his right, the loops travelling low and flat across the water, one false
 * cast and the delivery, as under branches; the turn is in the shoulders, the arm sweeping round at his side. */
function side(from: Lay, to: Lay, seed: number): Cast {
  const S = new Score();
  const carry = Math.min(6.8, to.L, Math.max(MIN_L, from.L));
  const Lk: Key[] = [
    [0, from.L],
    [0.5, carry, 'io'],
  ];
  const ph: Phase[] = [{ t: 0, kind: 'hang', target: 'from' }];
  const PS = -56;
  let t = 0.5;
  S.set(t, { th: 24, ps: PS, hx: 0.38, hy: 1.06, hz: -0.36, px: 0.0, ln: 0.09, tw: -0.08, lhx: 0.2, lhy: 0.96, lhz: 0.13, hd: -0.2 }, 'io');
  look(S, t, 0.04);
  const stroke = 0.25;
  const D = 0.55;
  for (let i = 0; i < 2; i++) {
    S.hold(t);
    const t1 = t + stroke;
    ph.push({ t, kind: 'pull', dur: stroke });
    S.set(t1, { th: 150, hx: -0.04, hy: 1.24, hz: -0.48, px: -0.085, tw: -0.46, ln: 0.05, lhx: 0.06, lhy: 0.84, lhz: 0.17 }, 'in');
    ph.push({ t: t1, kind: 'loop', a: 166, r: 0.26, dur: D });
    const back = i === 0 ? -1.0 : -0.6;
    look(S, t1 - 0.04, i === 0 ? 0.04 : 0.12);
    look(S, t1 + 0.2, back);
    S.set(t1 + 0.2, { th: 158 }, 'out');
    const t2 = t1 + D * 0.95;
    S.set(t2, { lhx: 0.14, lhy: 1.02, lhz: 0.1 }, 'io');
    look(S, t2 - 0.02, back * 0.9);
    const last = i === 1;
    const t3 = t2 + stroke;
    S.hold(t2);
    ph.push({ t: t2, kind: 'pull', dur: stroke });
    S.set(t3, { th: last ? 22 : 28, hx: 0.5, hy: 1.12, hz: -0.42, px: 0.09, tw: 0.2, ln: 0.15, lhx: 0.22, lhy: 0.86, lhz: 0.17 }, 'in');
    look(S, t3 + 0.1, 0.12);
    ph.push({ t: t3, kind: 'loop', a: last ? 2 : 6, r: 0.24, dur: last ? D + 0.1 : D });
    if (last) {
      Lk.push([t3, carry, 'lin']);
      Lk.push([t3 + D + 0.1, to.L, 'out']);
      const tf = t3 + D * 0.82;
      ph.push({ t: tf, kind: 'fall', dur: 0.45 });
      S.set(t3 + 0.25, { th: 12 }, 'out');
      S.k('hd', tf + 0.25, -0.32, 'io');
      S.set(tf + 0.75, { th: REST.th, ps: REST.ps, hx: REST.hx, hy: REST.hy, hz: REST.hz, px: 0.04, ln: 0.1, tw: 0, lhx: REST.lhx, lhy: REST.lhy, lhz: REST.lhz }, 'io');
      const land = tf + 0.45 * 0.9;
      const rings: Rings[] = [{ t: land, at: to.target, n: 3, big: 0.85, seed }];
      const end = landEnd(land, rings, seed, to);
      S.end(end - 0.5);
      return { kind: 'side', dur: end, tracks: S.tracks, Lk, phases: ph, rings, from, to };
    }
    t = t3 + D * 0.94;
    S.set(t3 + 0.2, { th: 20 }, 'out');
  }
  throw new Error('unreachable');
}

/** A cast of a kind from where the line lies to a target (its lay). */
export function makeCast(kind: Kind, from: Lay, to: Lay, seed: number): Cast {
  switch (kind) {
    case 'roll':
      return roll(from, to, seed);
    case 'side':
      return side(from, to, seed);
    case 'long':
      return overhead(from, to, 2, 0.34, 'long', seed);
    default:
      return overhead(from, to, 2, 0.12, 'overhead', seed);
  }
}
/** where each kind lays the fly when the visitor has not chosen: the long cast reaches out, the roll cast short */
export function defaultLay(kind: Kind, i: number): Lay {
  const x = kind === 'long' ? 12.4 : kind === 'roll' ? 7.6 : kind === 'side' ? 8.6 : 9.4;
  const z = [0.1, -0.9, 0.7, -0.4][i % 4];
  return reach([x, YW, z]);
}
