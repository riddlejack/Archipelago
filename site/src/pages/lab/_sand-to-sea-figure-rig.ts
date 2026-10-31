// Jack doing the worm walk: the timing and the skeleton. No drawing here (that is _sand-to-sea-figure-jack.ts).
//
// From IMG_1603 (Morocco, April 3, 2025; 8.9 s at 120 fps, seen from behind): a couple of plain steps, a
// sideways step that drags a foot round in an arc through the sand, a pause, a shuffle, a little hop, arms out
// for balance. Here the same beats are played funnier and more deliberate than life, one way only:
//
//   0.0  stand                     4.85 tiptoe, tiptoe, tiptoe (heels up, knees high, wrists limp)
//   0.1  step, step                6.95 a little hop, feet together
//   1.4  sliiide: the near foot    7.5  one plain step, and he is standing as he began, 300 cm on
//        drags an arc out and round
//   2.75 freeze (crouched, arms out); 3.35 he glances at you; 4.1 he checks the other way
//
// Units are centimetres, y up, x the way he walks, z toward the viewer. Jack is about 180 tall.
// The feet are placed in the world: between moves a foot does not move at all (the ball of the foot is its
// position; heel raises pivot about the ball), so nothing slides. The pelvis is held low enough that every
// planted foot is within reach of its leg.

import { type Frame, type V3, Track, WORLD, add, at, clamp, clamp01, dirIn, ik3, lerp, mix3, mul, smin, smooth, smoother, sub, turn, win, len } from './_sand-to-sea-figure-ink';

export const T = 8; // seconds per loop of the walk
export const D = 300; // cm travelled per loop
export const THIGH = 45;
export const SHIN = 44;
export const HIP_W = 9.2;
export const SPINE = 53;
export const SH_W = 17.5;
export const UPPER = 29.5;
export const FORE = 26;
/** ankle relative to the ball of the foot (forward, up), heel and toe tip */
export const ANKLE: [number, number] = [-14.5, 8.2];
export const HEEL = -19.5;
export const TOE = 7;

export interface FootPose {
  x: number;
  z: number;
  yaw: number;
  /** height of the ball above the sand */
  lift: number;
  /** heel raise about the ball (+), or toes up about the heel (−), radians */
  beta: number;
  /** 0 the toes flat on the sand (planted) .. 1 following the foot (in the air) */
  air: number;
}
export interface Pose {
  P: V3;
  pyaw: number;
  proll: number;
  spitch: number;
  sroll: number;
  twist: number;
  shrug: number;
  hyaw: number;
  hpitch: number;
  hroll: number;
  /** hand targets from the shoulder in the chest's frame: forward, up, out (away from the body) */
  arm: [V3, V3];
  splay: number;
  limp: number;
  /** the near hand to the lips, finger up */
  shh: number;
  eye: number;
  blink: number;
  brow: number;
  smile: number;
  open: number;
  purse: number;
  look: number;
  /** squash (−) and stretch (+) of the torso along the spine, about 0.1 at most */
  sq: number;
  feet: [FootPose, FootPose]; // near (his left, walking right), far
}

// ---------- the feet ----------
type Kind = 'step' | 'drag' | 'tip' | 'hop';
interface Move {
  foot: 0 | 1;
  t0: number;
  t1: number;
  to: [number, number, number]; // x, z, yaw
  lift: number;
  kind: Kind;
  /** drag: the ball's way through the sand */
  path?: [number, number][];
  yawMid?: number;
}
const INIT: [number, number, number][] = [
  [-16, 11, 0.1],
  [2, -10, -0.04],
];
export const MOVES: Move[] = [
  { foot: 0, t0: 0.14, t1: 0.64, to: [36, 10, 0.06], lift: 10, kind: 'step' },
  { foot: 1, t0: 0.72, t1: 1.22, to: [84, -10, -0.04], lift: 10, kind: 'step' },
  { foot: 0, t0: 1.42, t1: 2.75, to: [150, 28, 0.32], lift: 6, kind: 'drag', path: [[52, 34], [76, 62], [106, 72], [134, 56]], yawMid: 1.15 },
  { foot: 1, t0: 4.85, t1: 5.5, to: [186, -8, 0], lift: 24, kind: 'tip' },
  { foot: 0, t0: 5.62, t1: 6.2, to: [226, 10, 0.06], lift: 21, kind: 'tip' },
  { foot: 1, t0: 6.28, t1: 6.78, to: [254, -9, -0.02], lift: 15, kind: 'tip' },
  { foot: 0, t0: 6.95, t1: 7.32, to: [284, 11, 0.1], lift: 9, kind: 'hop' },
  { foot: 1, t0: 6.95, t1: 7.32, to: [276, -9, -0.04], lift: 9, kind: 'hop' },
  { foot: 1, t0: 7.48, t1: 7.9, to: [302, -10, -0.04], lift: 8, kind: 'step' },
];
// heel raise while a foot is planted (in the air the move decides)
const HEEL_TR: [Track, Track] = [
  new Track(
    [
      [0, 0.4], [0.14, 0.5], [0.64, -0.28], [0.78, 0], [1.25, 0], [1.42, 0.9],
      [2.75, 0.25], [2.88, 0], [4.55, 0], [4.85, 0.78], [5.62, 0.82], [6.2, 0.72], [6.7, 0.72], [6.9, 0.2],
      [7.32, 0.3], [7.44, 0], [7.62, 0.04], [7.92, 0.4],
    ],
    T,
  ),
  new Track(
    [
      [0, 0], [0.58, 0], [0.72, 0.45], [1.22, -0.28], [1.36, 0], [4.55, 0], [4.85, 0.6], [5.5, 0.78],
      [6.28, 0.82], [6.78, 0.72], [6.86, 0.2], [6.95, 0.3], [7.32, 0.3], [7.38, 0.1], [7.48, 0.45], [7.9, -0.2],
    ],
    T,
  ),
];
const catmull = (p: [number, number][], u: number): [number, number] => {
  const n = p.length - 1;
  const x = clamp(u, 0, 1) * n;
  const k = Math.min(n - 1, Math.floor(x));
  const s = x - k;
  const g = (i: number) => p[Math.max(0, Math.min(n, i))];
  const p0 = g(k - 1);
  const p1 = g(k);
  const p2 = g(k + 1);
  const p3 = g(k + 2);
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (-a + 3 * b - 3 * c + d) * s * s * s);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
};
/** A three-key curve through (0, a), (m, b), (1, c), smooth. */
const thru = (u: number, a: number, m: number, b: number, c: number) => (u < m ? lerp(a, b, smoother(u / m)) : lerp(b, c, smoother((u - m) / (1 - m))));

function footAt(i: 0 | 1, tau: number): FootPose {
  let x = INIT[i][0];
  let z = INIT[i][1];
  let yaw = INIT[i][2];
  for (const m of MOVES) {
    if (m.foot !== i) continue;
    if (tau < m.t0) break;
    if (tau < m.t1) {
      const u = (tau - m.t0) / (m.t1 - m.t0);
      const b0 = HEEL_TR[i].at(m.t0);
      const b1 = HEEL_TR[i].at(m.t1);
      if (m.kind === 'drag') {
        // up onto the pointed toe, the toe drawn round through the sand, set down
        const pts: [number, number][] = [[x, z], ...m.path!, [m.to[0], m.to[1]]];
        const a = smooth((u - 0.05) / 0.12);
        const e = smooth((u - 0.86) / 0.14);
        const v = smoother(clamp01((u - 0.1) / 0.78));
        const [px, pz] = catmull(pts, v);
        const pointe = 0.95;
        const beta = lerp(lerp(b0, pointe, smooth(u / 0.1)), b1, e);
        const lift = 6.2 * Math.sin(beta) * (1 - e) + 3.5 * Math.sin(Math.PI * clamp01(u / 0.14)) * (1 - a * 0.0) * (u < 0.14 ? 1 : 0);
        const yw = thru(v, yaw, 0.5, m.yawMid ?? yaw, m.to[2]);
        return { x: px, z: pz, yaw: yw, lift: Math.max(0, lift), beta, air: 1 - e };
      }
      const s = m.kind === 'tip' ? smoother(u) : smooth(u) * 0.35 + smoother(u) * 0.65;
      const fx = lerp(x, m.to[0], s);
      const fz = lerp(z, m.to[1], s) + (m.kind === 'tip' ? 3 * Math.sin(Math.PI * u) * (i === 0 ? 1 : -1) : 0);
      const peak = m.kind === 'tip' ? 0.42 : m.kind === 'hop' ? 0.5 : 0.38;
      const h = u < peak ? Math.sin((Math.PI / 2) * smooth(u / peak)) : Math.cos((Math.PI / 2) * smooth((u - peak) / (1 - peak)));
      let beta: number;
      if (m.kind === 'step') beta = u < 0.8 ? thru(u / 0.8, b0, 0.4, 0.75, -0.32) : lerp(-0.32, b1, smooth((u - 0.8) / 0.2));
      else if (m.kind === 'tip') beta = thru(u, b0, 0.5, 1.05, b1);
      else beta = thru(u, b0, 0.5, 0.55, b1);
      const air = win(u, 0, 1, 0.12);
      return { x: fx, z: fz, yaw: lerp(yaw, m.to[2], s), lift: m.lift * h, beta, air };
    }
    x = m.to[0];
    z = m.to[1];
    yaw = m.to[2];
  }
  return { x, z, yaw, lift: 0, beta: HEEL_TR[i].at(tau), air: 0 };
}

// ---------- the body ----------
const tr = (keys: [number, number][], offset = 0) => new Track(keys, T, offset);
const TR = {
  // the stand (0 and the end of the loop): his weight on the far foot, the near leg easy with its heel up,
  // the hip on that side dropped and the shoulders tilted against it
  px: tr([[0, -10.5], [0.14, -10], [0.64, 18], [0.72, 24], [1.22, 58], [1.38, 62], [1.5, 70], [2.0, 80], [2.4, 98], [2.75, 112], [2.9, 116], [4.6, 116], [4.85, 119], [5.5, 160], [5.62, 166], [6.2, 202], [6.28, 207], [6.78, 238], [6.95, 247], [7.32, 266], [7.48, 270], [7.9, 288.5]], D),
  // 1.22..1.42: he coils (down, hunched, turned away, arms in) before the sliiide flings him open;
  // 2.75: the freeze lands, overshoots and settles
  py: tr([[0, 93.6], [0.2, 93], [0.38, 92.5], [0.64, 88.6], [0.95, 92], [1.22, 88.6], [1.38, 84.8], [1.52, 86.4], [1.8, 81], [2.3, 79.5], [2.75, 81.5], [2.86, 77.4], [3.02, 81], [3.16, 80], [3.3, 80.2], [4.6, 80.2], [4.85, 86], [5.15, 93], [5.5, 89], [5.85, 93], [6.2, 89], [6.5, 91.5], [6.78, 88], [6.95, 83.5], [7.12, 101], [7.32, 84.5], [7.45, 88.5], [7.7, 91.5], [7.95, 93.5]]),
  pz: tr([[0, -4], [0.38, -2.5], [0.97, 2.5], [1.42, -1], [1.7, -5], [2.4, -3], [2.75, 3], [2.9, 4], [4.6, 4], [5.15, 4.5], [5.9, -3.5], [6.5, 3.5], [6.95, 0], [7.3, 0], [7.7, 1], [7.95, -3.8]]),
  pyaw: tr([[0, 0.05], [0.14, 0.04], [0.64, -0.12], [1.22, 0.12], [1.38, -0.1], [1.78, 0.85], [2.4, 0.95], [2.75, 0.72], [2.9, 0.55], [4.6, 0.55], [4.85, 0.2], [5.5, 0.12], [6.2, -0.1], [6.78, 0.1], [7.1, 0], [7.32, 0], [7.9, 0.06]]),
  proll: tr([[0, 0.06], [0.45, 0], [1.42, 0], [1.9, -0.08], [2.6, -0.05], [2.9, 0], [4.6, 0], [5.15, 0.04], [5.9, -0.04], [6.5, 0.03], [6.95, 0], [7.6, 0], [7.95, 0.06]]),
  spitch: tr([[0, 0.05], [0.64, 0.08], [1.22, 0.08], [1.38, 0.18], [1.55, 0.0], [1.9, -0.06], [2.4, 0.0], [2.75, 0.14], [2.86, 0.25], [3.02, 0.12], [3.16, 0.17], [3.3, 0.16], [4.6, 0.16], [4.85, 0.26], [6.78, 0.26], [6.95, 0.36], [7.12, 0.02], [7.32, 0.22], [7.6, 0.07], [7.9, 0.05]]),
  sroll: tr([[0, -0.1], [0.45, 0], [1.42, 0], [1.95, -0.2], [2.5, -0.1], [2.75, 0.05], [3.0, 0.03], [4.6, 0.03], [4.85, 0], [5.15, 0.06], [5.9, -0.06], [6.5, 0.05], [6.9, 0], [7.6, 0], [7.95, -0.1]]),
  twist: tr([[0, -0.04], [0.64, 0.1], [1.22, -0.1], [1.38, -0.2], [2.0, 0.05], [2.75, 0.05], [3.0, 0.02], [3.35, 0.02], [3.6, 0.12], [4.0, 0.12], [4.25, -0.4], [4.5, -0.4], [4.72, -0.1], [5.5, 0.1], [6.2, -0.1], [6.78, 0.05], [7.2, 0], [7.9, -0.05]]),
  shrug: tr([[0, 0], [1.22, 0], [1.36, 0.4], [1.6, 0], [2.75, 0], [2.86, 1.15], [3.02, 0.85], [3.3, 0.8], [3.6, 0.3], [4.6, 0.3], [4.85, 0.5], [6.78, 0.5], [6.95, 0], [7.9, 0]]),
  hyaw: tr([[0, 0], [1.42, 0], [2.0, -0.25], [2.75, -0.1], [2.9, -0.2], [3.4, -0.2], [3.58, 0.56], [3.72, 0.46], [4.06, 0.48], [4.2, -1.24], [4.34, -1.1], [4.5, -1.15], [4.7, -0.3], [4.85, 0], [6.9, 0], [7.35, 0.15], [7.6, 0.15], [7.9, 0]]),
  hpitch: tr([[0, 0.02], [1.22, 0.05], [1.38, 0.16], [1.6, 0.05], [2.1, 0.3], [2.75, 0.15], [2.86, -0.17], [3.02, -0.04], [3.16, -0.09], [3.35, -0.08], [3.6, 0.02], [4.0, 0.02], [4.2, 0.08], [4.5, 0.08], [4.85, 0.32], [6.78, 0.32], [6.95, 0.12], [7.12, -0.12], [7.4, 0.05], [7.9, 0.02]]),
  hroll: tr([[0, 0.05], [0.45, 0], [2.9, 0], [3.1, 0.06], [3.55, 0.06], [3.8, 0.16], [4.0, 0.16], [4.2, 0], [7.0, 0], [7.12, -0.1], [7.4, 0], [7.6, 0], [7.95, 0.05]]),
  aNx: tr([[0, 2], [0.14, 2], [0.64, -13], [1.22, 15], [1.38, -5], [1.9, 6], [2.75, 6], [2.9, 3], [4.6, 3], [4.85, 17], [5.5, 20], [6.2, 15], [6.78, 18], [6.95, -8], [7.12, 8], [7.32, 6], [7.6, -6], [7.9, 2]]),
  aFx: tr([[0, -2], [0.14, -2], [0.64, 15], [1.22, -13], [1.38, -9], [1.9, 6], [2.75, 6], [2.9, 3], [4.6, 3], [4.85, 15], [5.5, 13], [6.2, 19], [6.78, 16], [6.95, -8], [7.12, 8], [7.32, 6], [7.6, 6], [7.9, -2]]),
  aNy: tr([[0, -53], [0.64, -51], [1.22, -50], [1.38, -55], [1.9, -24], [2.75, -21], [2.86, -10], [3.02, -20], [3.16, -17], [3.6, -18], [4.0, -20], [4.2, -26], [4.6, -24], [4.85, -22], [5.5, -20], [6.2, -24], [6.78, -22], [6.95, -40], [7.12, -8], [7.32, -26], [7.6, -46], [7.9, -52]]),
  aFy: tr([[0, -53], [0.64, -50], [1.22, -51], [1.38, -55], [1.9, -26], [2.75, -22], [2.86, -10], [3.02, -19], [3.16, -16.5], [4.6, -17], [4.85, -22], [5.5, -24], [6.2, -20], [6.78, -22], [6.95, -40], [7.12, -8], [7.32, -26], [7.6, -46], [7.9, -52]]),
  aNz: tr([[0, 6], [1.22, 6], [1.38, 3], [1.95, 46], [2.35, 40], [2.75, 42], [2.86, 50], [3.02, 43], [3.16, 45.5], [4.0, 45], [4.2, 34], [4.6, 34], [4.85, 10], [6.78, 10], [6.95, 14], [7.12, 34], [7.32, 22], [7.6, 9], [7.9, 6]]),
  aFz: tr([[0, 6], [1.22, 6], [1.38, 3], [1.95, 44], [2.35, 38], [2.75, 40], [2.86, 48], [3.02, 41], [3.16, 43.5], [4.6, 43], [4.85, 10], [6.78, 10], [6.95, 14], [7.12, 32], [7.32, 22], [7.6, 9], [7.9, 6]]),
  splay: tr([[0, 0], [1.42, 0], [1.8, 1], [4.6, 1], [4.85, 0], [6.95, 0], [7.1, 0.8], [7.4, 0.2], [7.7, 0]]),
  limp: tr([[0, 0], [4.6, 0], [4.95, 1], [6.78, 1], [6.95, 0], [7.9, 0]]),
  eye: tr([[0, 1], [2.75, 1], [2.86, 1.4], [3.3, 1.3], [3.55, 1.0], [4.0, 1.0], [4.15, 0.82], [4.5, 0.82], [4.85, 0.78], [6.78, 0.78], [7.12, 1.2], [7.5, 1]]),
  brow: tr([[0, 0], [1.22, 0], [1.38, -0.4], [1.6, 0], [2.75, 0], [2.86, 1], [3.4, 0.8], [3.55, 0.5], [3.62, 0.8], [3.75, 0.5], [4.0, 0.5], [4.15, -0.6], [4.5, -0.6], [4.85, -0.3], [6.78, -0.3], [7.12, 0.6], [7.5, 0.2], [7.9, 0]]),
  smile: tr([[0, 0.3], [2.75, 0.1], [2.85, -0.2], [3.4, -0.1], [3.55, 0.4], [4.0, 0.6], [4.15, -0.25], [4.5, -0.25], [4.85, -0.35], [6.78, -0.35], [7.12, 0.7], [7.6, 0.45], [7.9, 0.3]]),
  open: tr([[0, 0], [2.75, 0], [2.86, 0.75], [3.3, 0.5], [3.55, 0], [6.95, 0], [7.12, 0.55], [7.35, 0.3], [7.6, 0], [7.9, 0]]),
  // the eyes lead the head and dart: to you, away, back to you; then snap the other way before the head goes
  look: tr([[0, 0], [3.28, 0], [3.34, 0.75], [3.5, 0.6], [3.55, 0.12], [3.65, 0.12], [3.7, 0.6], [3.82, 0.55], [3.87, 0.2], [4.0, 0.25], [4.05, -0.8], [4.18, -0.6], [4.25, -0.15], [4.33, -0.15], [4.38, -0.7], [4.52, -0.6], [4.62, 0.15], [4.85, 0], [7.9, 0]]),
  // squash and stretch: the coil, the freeze's landing, the hop (crouch, take-off, apex, fall, landing)
  sq: tr([[0, 0], [1.22, 0], [1.38, -0.06], [1.6, 0.05], [1.85, 0], [2.75, 0], [2.86, -0.09], [3.02, 0.04], [3.16, 0], [6.8, 0], [6.95, -0.1], [7.03, 0.13], [7.12, 0.03], [7.24, 0.1], [7.33, -0.13], [7.43, 0.03], [7.55, 0], [7.9, 0]]),
};
const BLINKS = [1.05, 3.92, 5.9, 7.62];

/** The walk at walk-clock w (seconds; the loop repeats every T, D further on). */
export function walkPose(w: number): Pose {
  const cyc = Math.floor(w / T);
  const tau = w - cyc * T;
  const feet = [footAt(0, tau), footAt(1, tau)] as [FootPose, FootPose];
  for (const f of feet) f.x += cyc * D;
  let blink = 0;
  for (const b of BLINKS) blink = Math.max(blink, win(tau, b - 0.07, b + 0.07, 0.06));
  return {
    P: [TR.px.at(w), TR.py.at(tau), TR.pz.at(tau)],
    pyaw: TR.pyaw.at(tau),
    proll: TR.proll.at(tau),
    spitch: TR.spitch.at(tau),
    sroll: TR.sroll.at(tau),
    twist: TR.twist.at(tau),
    shrug: TR.shrug.at(tau),
    hyaw: TR.hyaw.at(tau),
    hpitch: TR.hpitch.at(tau),
    hroll: TR.hroll.at(tau),
    arm: [
      [TR.aNx.at(tau), TR.aNy.at(tau), TR.aNz.at(tau)],
      [TR.aFx.at(tau), TR.aFy.at(tau), TR.aFz.at(tau)],
    ],
    splay: clamp01(TR.splay.at(tau)),
    limp: clamp01(TR.limp.at(tau)),
    shh: 0,
    eye: TR.eye.at(tau),
    blink,
    brow: TR.brow.at(tau),
    smile: TR.smile.at(tau),
    open: Math.max(0, TR.open.at(tau)),
    purse: 0,
    look: TR.look.at(tau),
    sq: TR.sq.at(tau),
    feet,
  };
}

// ---------- marks in the sand ----------
export interface Mark {
  /** 'foot' a whole print, 'toe' the ball and toes only (tiptoe), 'drag' a groove drawn by the toe */
  kind: 'foot' | 'toe' | 'drag';
  side: 'L' | 'R';
  /** cm along his line of travel, and toward the viewer, of the print's centre (or the groove's last point) */
  x: number;
  z: number;
  /** the way the foot points, radians from the line of travel (+ toward the viewer) */
  angle: number;
  /** walk-clock seconds when it was made */
  t: number;
  /** 0..1 how deep: a hop's landing is deepest */
  depth: number;
  /** drag: the groove's points [x, z] (cm) */
  path?: [number, number][];
}
interface CycleMark extends Mark {
  tau: number;
}
const DRAG_STEP = 1 / 30;
/** Every mark in one loop, by the time in the loop it is made. */
export const CYCLE_MARKS: CycleMark[] = (() => {
  const out: CycleMark[] = [];
  for (const m of MOVES) {
    const side = m.foot === 0 ? 'L' : 'R';
    if (m.kind === 'drag') {
      // the toe's groove, emitted in short pieces as it is drawn
      let prev: [number, number] | null = null;
      for (let t = m.t0 + (m.t1 - m.t0) * 0.1; t <= m.t0 + (m.t1 - m.t0) * 0.9 + 1e-6; t += DRAG_STEP) {
        const f = footAt(m.foot, t);
        const tip: [number, number] = [f.x + Math.cos(f.yaw) * TOE * Math.cos(f.beta), f.z + Math.sin(f.yaw) * TOE * Math.cos(f.beta)];
        if (prev) out.push({ kind: 'drag', side, x: tip[0], z: tip[1], angle: f.yaw, t: 0, tau: t, depth: 0.6, path: [prev, tip] });
        prev = tip;
      }
      const f = footAt(m.foot, m.t1 + 0.2);
      out.push({ kind: 'foot', side, x: f.x - 7 * Math.cos(f.yaw), z: f.z - 7 * Math.sin(f.yaw), angle: f.yaw, t: 0, tau: m.t1, depth: 0.55 });
      continue;
    }
    const f = footAt(m.foot, m.t1 + 1e-4);
    const kind = m.kind === 'tip' ? 'toe' : 'foot';
    const c = kind === 'toe' ? 2 : -7;
    out.push({ kind, side, x: f.x + c * Math.cos(f.yaw), z: f.z + c * Math.sin(f.yaw), angle: f.yaw, t: 0, tau: m.t1, depth: m.kind === 'hop' ? 1 : m.kind === 'tip' ? 0.7 : 0.6 });
  }
  return out.sort((a, b) => a.tau - b.tau);
})();
/** Marks made while the walk clock went from w0 (exclusive) to w1 (inclusive). */
export function marksBetween(w0: number, w1: number): Mark[] {
  const out: Mark[] = [];
  if (!(w1 > w0)) return out;
  const c0 = Math.floor(w0 / T);
  const c1 = Math.floor(w1 / T);
  for (let c = c0; c <= c1; c++) {
    for (const m of CYCLE_MARKS) {
      const t = c * T + m.tau;
      if (t > w0 && t <= w1) {
        const { tau: _tau, ...rest } = m;
        out.push({ ...rest, t, x: m.x + c * D, path: m.path?.map((p) => [p[0] + c * D, p[1]] as [number, number]) });
      }
    }
  }
  return out;
}

// ---------- the skeleton ----------
export interface FootGeo {
  ball: V3;
  ankle: V3;
  heel: V3;
  tip: V3;
  /** the foot's frame at the ball: forward along the sole, up, out */
  F: Frame;
  /** the toes' frame at the ball (flat on the sand when planted) */
  T: Frame;
  contact: number;
}
export interface Skeleton {
  pose: Pose;
  pelvis: Frame;
  chest: Frame;
  head: Frame;
  hip: [V3, V3];
  knee: [V3, V3];
  ankle: [V3, V3];
  foot: [FootGeo, FootGeo];
  shoulder: [V3, V3];
  elbow: [V3, V3];
  wrist: [V3, V3];
  neckBase: V3;
  neckTop: V3;
  /** the largest planted-foot slip this frame (cm): the leg could not reach */
  slip: number;
}

export function footGeo(f: FootPose, side: 1 | -1): FootGeo {
  const yawF = rotYaw(f.yaw);
  // flat frame at the ball's ground point; heel raise about the ball (or toes up about the heel)
  const base: Frame = { o: [f.x, 0, f.z], f: yawF.f, u: [0, 1, 0], s: yawF.s };
  let F: Frame;
  if (f.beta >= 0) {
    F = turn(base, 0, f.beta, 0, [f.x, f.lift, f.z]);
  } else {
    // pivot about the heel: the heel stays where a flat foot's heel would be
    const heelFlat = at(base, HEEL, 0, 0);
    const Fh = turn(base, 0, f.beta, 0, heelFlat);
    const ballFromHeel = at(Fh, -HEEL, 0, 0);
    F = { ...Fh, o: [ballFromHeel[0], ballFromHeel[1] + f.lift, ballFromHeel[2]] };
  }
  // toes: flat while planted, following the foot (a little curled) in the air
  const flatT: Frame = { o: F.o, f: base.f, u: base.u, s: base.s };
  const airT = turn(F, 0, 0.15, 0);
  const k = clamp01(f.air);
  const T_: Frame = { o: F.o, f: normed(mix3(flatT.f, airT.f, k)), u: normed(mix3(flatT.u, airT.u, k)), s: F.s };
  void side;
  return { ball: F.o, ankle: at(F, ANKLE[0], ANKLE[1], 0), heel: at(F, HEEL, 1.2, 0), tip: at(T_, TOE, 0.8, 0), F, T: T_, contact: 1 - clamp01(f.lift / 4) };
}
const normed = (v: V3): V3 => mul(v, 1 / (len(v) || 1));
function rotYaw(yaw: number): { f: V3; s: V3 } {
  return { f: [Math.cos(yaw), 0, Math.sin(yaw)], s: [-Math.sin(yaw), 0, Math.cos(yaw)] };
}

/** His body is turned a little toward the viewer as he crosses (the path itself runs straight across). */
export const YAW_BIAS = 0.16;
const CHEST_BIAS = 0.08;
const HEAD_BIAS = 0.12;
export function solve(p: Pose): Skeleton {
  const feet = [footGeo(p.feet[0], 1), footGeo(p.feet[1], -1)] as [FootGeo, FootGeo];
  let P = p.P;
  let pelvis = turn(WORLD, p.pyaw + YAW_BIAS, 0, p.proll, P);
  const sides = [1, -1];
  // hold the hips within reach of every planted foot
  for (let iter = 0; iter < 2; iter++) {
    let y = P[1];
    for (let i = 0; i < 2; i++) {
      if (p.feet[i].lift > 3) continue;
      const hip = at(pelvis, 0, 0, sides[i] * HIP_W);
      const a = feet[i].ankle;
      const h = Math.hypot(hip[0] - a[0], hip[2] - a[2]);
      const L = (THIGH + SHIN) * 0.982;
      const maxY = a[1] + Math.sqrt(Math.max(1, L * L - h * h)) - (hip[1] - P[1]);
      y = smin(y, maxY, 2.2);
    }
    P = [P[0], y, P[2]];
    pelvis = turn(WORLD, p.pyaw + YAW_BIAS, 0, p.proll, P);
  }
  const hip: [V3, V3] = [at(pelvis, 0, 0, HIP_W), at(pelvis, 0, 0, -HIP_W)];
  const knee: [V3, V3] = [hip[0], hip[1]];
  const ankle: [V3, V3] = [feet[0].ankle, feet[1].ankle];
  let slip = 0;
  for (let i = 0; i < 2; i++) {
    const pole = add(feet[i].F.f, [0, 0.2, sides[i] * 0.12]);
    const r = ik3(hip[i], feet[i].ankle, THIGH, SHIN, pole);
    knee[i] = r.mid;
    const miss = sub(r.end, feet[i].ankle);
    const m = len(miss);
    if (m > 0.01) {
      if (p.feet[i].lift <= 3) slip = Math.max(slip, m);
      // the foot follows the leg (only ever in the air in practice)
      feet[i] = shiftFoot(feet[i], miss);
    }
    ankle[i] = feet[i].ankle;
  }
  const chest = turn(pelvis, p.twist + CHEST_BIAS, p.spitch, p.sroll, P);
  const sq = 1 + p.sq;
  const shoulder: [V3, V3] = [at(chest, -1.5, (SPINE - 4) * sq + p.shrug * 4.2, SH_W * (1 - p.sq * 0.4)), at(chest, -1.5, (SPINE - 4) * sq + p.shrug * 4.2, -SH_W * (1 - p.sq * 0.4))];
  const neckBase = at(chest, 0.5, (SPINE + 1.5) * sq - p.shrug * 1.6, 0);
  const head0 = turn(chest, p.hyaw + HEAD_BIAS, p.hpitch - p.spitch * 0.55, p.hroll);
  const neckDir = normed(add(chest.u, head0.u));
  const neckTop = add(neckBase, mul(add(neckDir, mul(chest.f, 0.2)), 6.2 - p.shrug * 2.8));
  const head: Frame = { ...head0, o: neckTop };
  const elbow: [V3, V3] = [shoulder[0], shoulder[1]];
  const wrist: [V3, V3] = [shoulder[0], shoulder[1]];
  for (let i = 0; i < 2; i++) {
    const s = sides[i];
    const a = p.arm[i];
    let target = add(shoulder[i], dirIn(chest, a[0], a[1], s * a[2]));
    if (i === 0 && p.shh > 0) {
      // the finger to the lips: the hand just in front of the mouth
      // (the drawing's head is 1.1 times the rig's)
      const lips = at(head, 12.6, 4.2, 0.6);
      target = mix3(target, add(lips, dirIn(head, 2.0, -9.5, 1.2)), smooth(p.shh));
    }
    const k = i === 0 ? smooth(p.shh) : 0;
    // the elbow points back and out; for the shush, down in front of the chest
    const pole = dirIn(chest, lerp(-0.7, 0.2, k), lerp(-0.45, -1, k), s * lerp(0.75, 0.35, k));
    const r = ik3(shoulder[i], target, UPPER, FORE, pole);
    elbow[i] = r.mid;
    wrist[i] = r.end;
  }
  return { pose: { ...p, P }, pelvis, chest, head, hip, knee, ankle, foot: feet, shoulder, elbow, wrist, neckBase, neckTop, slip };
}
function shiftFoot(g: FootGeo, d: V3): FootGeo {
  const mv = (v: V3) => add(v, d);
  return { ...g, ball: mv(g.ball), ankle: mv(g.ankle), heel: mv(g.heel), tip: mv(g.tip), F: { ...g.F, o: mv(g.F.o) }, T: { ...g.T, o: mv(g.T.o) } };
}

// ---------- states ----------
export type State = 'walk' | 'rest' | 'thump' | 'clicked' | 'fall';
export const THUMP_DUR = 6.6;
export const CLICK_DUR = 2.7;
export const REST_IN = 0.7;
export const REST_OUT = 0.5;
/** Where in the loop he may stop for a rest: both feet down and still. */
const REST_WINDOWS: [number, number][] = [
  [0, 0.1],
  [3.0, 4.6],
];
export const restWindowAt = (w: number) => {
  const tau = w - Math.floor(w / T) * T;
  return REST_WINDOWS.some(([a, b]) => tau >= a && tau <= b);
};

const NUM_KEYS = ['pyaw', 'proll', 'spitch', 'sroll', 'twist', 'shrug', 'hyaw', 'hpitch', 'hroll', 'splay', 'limp', 'shh', 'eye', 'blink', 'brow', 'smile', 'open', 'purse', 'look', 'sq'] as const;
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const o: Pose = { ...a };
  for (const key of NUM_KEYS) (o as any)[key] = lerp(a[key], b[key], k);
  o.P = mix3(a.P, b.P, k);
  o.arm = [mix3(a.arm[0], b.arm[0], k), mix3(a.arm[1], b.arm[1], k)];
  // feet: only the heel and lift blend; a planted foot keeps its place
  o.feet = [0, 1].map((i) => ({ ...a.feet[i], beta: lerp(a.feet[i].beta, b.feet[i].beta, k), lift: lerp(a.feet[i].lift, b.feet[i].lift, k) })) as [FootPose, FootPose];
  return o;
}

/**
 * Standing at ease, from wherever the walk stopped: his weight on the leading foot, the hips over it, the other
 * leg easy (knee forward, heel up), the hip on that side dropped and the shoulders tilted against it. If the
 * free foot is far from where it would stand, it takes a short step in (lifted: nothing slides).
 */
export function restPose(p: Pose): Pose & { free: 0 | 1 } {
  const sup: 0 | 1 = p.feet[0].x >= p.feet[1].x ? 0 : 1;
  const free: 0 | 1 = sup === 0 ? 1 : 0;
  const S = p.feet[sup];
  const F = p.feet[free];
  const fs = free === 0 ? 1 : -1; // the free foot's side (+ toward the viewer)
  const tx = S.x - 18;
  const tz = S.z + fs * 20;
  const far = Math.hypot(F.x - tx, F.z - tz) > 12;
  const fx = far ? tx : F.x;
  const fz = far ? tz : F.z;
  const feet = [{ ...p.feet[0] }, { ...p.feet[1] }] as [FootPose, FootPose];
  feet[sup] = { ...S, beta: 0, lift: 0, air: 0 };
  feet[free] = { x: fx, z: fz, yaw: far ? fs * 0.2 : F.yaw, beta: 0.4, lift: 0, air: 0 };
  const ankleX = S.x + ANKLE[0] * Math.cos(S.yaw);
  return {
    ...p,
    free,
    P: [ankleX + 2, 93.6, S.z * 0.4 + fz * 0.15],
    pyaw: 0.03, proll: 0.06 * fs, spitch: 0.05, sroll: -0.1 * fs, twist: -0.03, shrug: 0, hyaw: 0, hpitch: 0.03, hroll: 0.05 * fs,
    arm: [[2, -53, 6], [-2, -53, 6]],
    splay: 0, limp: 0, shh: 0, eye: 1, blink: 0, brow: 0, smile: 0.3, open: 0, purse: 0, look: 0, sq: 0,
    feet,
  };
}
/** From the walk's pose `base` to standing at ease (k 0..1), stepping the free foot in if it must. */
export function toRest(base: Pose, k: number): Pose {
  if (k <= 0) return base;
  const r = restPose(base);
  const o = blendPose(base, r, smooth(k));
  const i = r.free;
  const a = base.feet[i];
  const b = r.feet[i];
  if (Math.hypot(a.x - b.x, a.z - b.z) > 0.5) {
    const u = smoother((k - 0.04) / 0.62);
    const h = Math.sin(Math.PI * u);
    o.feet = [{ ...o.feet[0] }, { ...o.feet[1] }];
    o.feet[i] = { x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u), yaw: lerp(a.yaw, b.yaw, u), lift: 9 * h, beta: lerp(lerp(a.beta, 0.6, smooth(u / 0.3)), b.beta, smooth((u - 0.6) / 0.4)), air: win(u, 0, 1, 0.12) };
  }
  return o;
}

/** A thump somewhere: freeze, look toward `dir` (radians: 0 ahead, + toward the viewer and round behind, − the far side), tiptoe on. */
export function thumpPose(base: Pose, u: number, dir: number): Pose {
  const p: Pose = { ...base, feet: [{ ...base.feet[0] }, { ...base.feet[1] }] };
  const snap = smooth(u / 0.1);
  const alarm = snap * (1 - smooth((u - 1.85) / 0.45));
  const turnK = smooth((u - 0.45) / 0.4) * (1 - smooth((u - 1.5) / 0.35));
  const tip = smooth((u - 1.8) / 0.4) * (1 - smooth((u - 5.2) / 1.2));
  // the whole body jolts, then holds dead still
  p.shrug = Math.max(p.shrug, alarm * (1 + 0.2 * win(u, 0.02, 0.3, 0.1)));
  p.P = [p.P[0], p.P[1] - 2.5 * alarm - 2.2 * win(u, 0.03, 0.32, 0.1), p.P[2]];
  p.sq += -0.08 * win(u, 0.03, 0.3, 0.1) + 0.03 * win(u, 0.3, 0.55, 0.1);
  p.eye = lerp(p.eye, 1.45, alarm);
  p.brow = lerp(p.brow, 1, alarm);
  p.open = lerp(p.open, 0.55, alarm * (1 - smooth((u - 0.6) / 0.4)));
  p.smile = lerp(p.smile, -0.35, alarm);
  p.splay = Math.max(p.splay, alarm);
  const out: V3[] = [
    [4, -14, 46],
    [4, -15, 44],
  ];
  p.arm = [mix3(p.arm[0], out[0], alarm * 0.85), mix3(p.arm[1], out[1], alarm * 0.85)];
  // look toward the thump (eyes first)
  const hy = clamp(dir, -1.0, 1.25);
  const tw = clamp(dir - hy, -0.4, 0.6);
  p.hyaw = lerp(p.hyaw, hy, turnK);
  p.twist = p.twist + tw * turnK;
  p.look = lerp(p.look, Math.sign(dir) * 0.6, smooth((u - 0.35) / 0.15) * (1 - smooth((u - 1.5) / 0.3)));
  p.hpitch = lerp(p.hpitch, -0.06, turnK);
  // then tiptoe on: up on the balls of the feet, knees high, wrists limp
  for (let i = 0; i < 2; i++) {
    const f = p.feet[i];
    if (f.lift < 0.5 && f.air < 0.5) f.beta = Math.max(f.beta, 0.8 * tip);
    else f.lift *= 1 + 1.3 * tip;
  }
  const sneak: V3[] = [
    [17, -22, 9],
    [15, -22, 9],
  ];
  p.arm = [mix3(p.arm[0], sneak[0], tip * 0.9), mix3(p.arm[1], sneak[1], tip * 0.9)];
  p.limp = Math.max(p.limp, tip);
  p.splay *= 1 - tip;
  p.spitch += 0.14 * tip;
  p.hpitch = lerp(p.hpitch, 0.3, tip * 0.8);
  p.brow = lerp(p.brow, -0.4, tip);
  p.smile = lerp(p.smile, -0.35, tip);
  p.eye = lerp(p.eye, 0.8, tip);
  p.P = [p.P[0], p.P[1] + 3 * tip, p.P[2]];
  return p;
}
/** Walk-clock rate during a thump at time u. */
export const thumpRate = (u: number) => (u < 1.95 ? 0 : lerp(0.42, 1, smooth((u - 4.4) / 2.2)));

/** A click on him: he startles (a hop in place), turns to you and shushes, then carries on. */
export function clickedPose(base: Pose, u: number): Pose {
  const p: Pose = { ...base, feet: [{ ...base.feet[0] }, { ...base.feet[1] }] };
  const j = u < 0.4 ? Math.sin(Math.PI * (u / 0.4)) : 0;
  const startle = win(u, 0, 0.62, 0.06);
  // straight up and straight down: the feet leave the sand and come back to the same prints
  p.P = [p.P[0], p.P[1] + 13 * j - 3 * win(u, 0.36, 0.6, 0.08), p.P[2]];
  for (const f of p.feet) f.lift += 11 * j;
  // stretch off the sand, squash on landing, settle
  p.sq += u < 0.4 ? 0.13 * Math.cos((Math.PI * u) / 0.4) * smooth(u / 0.05) : -0.13 * Math.cos(Math.min(1, (u - 0.4) / 0.3) * Math.PI * 0.5);
  p.shrug = Math.max(p.shrug, startle * 1.15);
  p.eye = lerp(p.eye, 1.55, startle);
  p.brow = lerp(p.brow, 1, startle);
  p.open = lerp(p.open, 0.75, startle);
  p.splay = Math.max(p.splay, startle);
  p.arm = [mix3(p.arm[0], [-4, 14, 30], startle), mix3(p.arm[1], [6, 16, 28], startle)];
  p.spitch -= 0.12 * startle;
  // to you
  const face = smooth((u - 0.16) / 0.3) * (1 - smooth((u - 2.15) / 0.35));
  p.hyaw = lerp(p.hyaw, 0.95, face);
  p.twist = lerp(p.twist, 0.42, face);
  p.hpitch = lerp(p.hpitch, -0.16, face);
  p.hroll = lerp(p.hroll, 0.1, face);
  // shh: the near finger to the lips, two little pushes
  const shh = smooth((u - 0.42) / 0.28) * (1 - smooth((u - 2.0) / 0.3));
  p.shh = shh;
  p.purse = shh;
  p.eye = lerp(p.eye, 0.72, shh);
  p.brow = lerp(p.brow, 0.35, shh);
  p.open = lerp(p.open, 0, shh);
  p.smile = lerp(p.smile, 0, shh);
  p.look = lerp(p.look, 0.25, face);
  const push = win(u, 0.95, 1.15, 0.08) + win(u, 1.35, 1.55, 0.08);
  p.hpitch += 0.07 * push;
  p.arm = [mix3(p.arm[0], [8, -40, 8], shh * (1 - startle)), mix3(p.arm[1], [-2, -50, 8], shh * (1 - startle))];
  // a nod and on
  p.hpitch += 0.16 * win(u, 2.05, 2.4, 0.1);
  p.blink = Math.max(p.blink, win(u, 1.72, 1.86, 0.05));
  return p;
}


// ---------- falling ----------
/** every number of a pose, feet and all (blendPose keeps a planted foot's place: here nothing is planted) */
function mixAll(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const o = blendPose(a, b, k);
  o.feet = [0, 1].map((i) => {
    const fa = a.feet[i], fb = b.feet[i];
    return { x: lerp(fa.x, fb.x, k), z: lerp(fa.z, fb.z, k), yaw: lerp(fa.yaw, fb.yaw, k), lift: lerp(fa.lift, fb.lift, k), beta: lerp(fa.beta, fb.beta, k), air: lerp(fa.air, fb.air, k) };
  }) as [FootPose, FootPose];
  return o;
}
/**
 * The sand goes from under him. `f` runs 0 standing as he was .. 1 off balance, arms windmilling .. 2 down .. 3 going
 * over; `way` is where the ground is going: +1 ahead of him (his feet go from under him: he sits down hard on his
 * backside and slides feet first, hands dug in behind him, then goes over on his back, arms and legs in the air),
 * -1 behind him (he pitches forward onto his hands and knees and claws at the slope as he is drawn back feet first,
 * then is stretched out full length, letting go). `t` (s) turns the windmilling arms and the clawing hands. `cower`
 * 0..1 lays a crouch over it: knees bent, arms over his head, looking up at what is coming down on him from `way`.
 * `aghast` 0..1, down on his backside (f 2, way +1), lifts his head to look up at what knocked him there, mouth open,
 * shoulders up (as Jack directed, October 29); `up` 0..1 gets him up from there: the
 * feet drawn in under him, up through a squat, hands pushing off his knees, to how he stood before.
 */
export function fallPose(base: Pose, f: number, way: 1 | -1, t: number, cower = 0, aghast = 0, up = 0): Pose {
  const st: Pose = { ...base, feet: [{ ...base.feet[0] }, { ...base.feet[1] }] };
  if (f <= 0 && cower <= 0) return st;
  const x0 = base.P[0], z0 = base.P[2];
  const fz = [base.feet[0].z, base.feet[1].z];
  const ph = 9.5 * t;
  const face = { eye: 1.55, brow: 1, open: 0.85, smile: 0, blink: 0, purse: 0, shh: 0 };
  const mk = (o: Partial<Pose> & { P: V3; arm: [V3, V3]; feet: [FootPose, FootPose] }): Pose => ({ ...st, pyaw: 0, proll: 0, sroll: 0, twist: 0, hroll: 0, hyaw: 0, splay: 1, limp: 0, look: 0, sq: 0, shrug: 0.9, ...face, ...o });
  // crouched, arms over his head, looking up at it
  const crouch = mk({
    P: [x0, 60, z0], spitch: 0.42, hpitch: -0.6, hyaw: 0.55 * way, shrug: 1.2, sq: -0.08,
    arm: [[12, 31, 7], [14, 29, 5]],
    feet: [{ ...base.feet[0], lift: 0, beta: 0.25, air: 0 }, { ...base.feet[1], lift: 0, beta: 0.35, air: 0 }],
  });
  if (f <= 0) return mixAll(st, crouch, smooth(cower));
  let k1: Pose, k2: Pose, k3: Pose;
  if (way > 0) {
    // 1: thrown back on his heels, the leading foot kicking up, arms going round
    k1 = mk({
      P: [x0 - 9, 86, z0], spitch: -0.4, sroll: 0.12 * Math.sin(ph * 0.5), hpitch: -0.12, proll: 0.05,
      arm: [[14 * Math.cos(ph), 20 + 24 * Math.sin(ph), 30], [-14 * Math.cos(ph + 2.4), 20 + 24 * Math.sin(ph + 2.4), 30]],
      feet: [{ x: base.feet[0].x + 12, z: fz[0], yaw: base.feet[0].yaw, lift: 16, beta: -0.35, air: 1 }, { ...base.feet[1], lift: 0, beta: 0.1, air: 0 }],
    });
    // 2: on his backside, heels dug in ahead of him, hands in the sand behind
    k2 = mk({
      P: [x0 - 20, 17, z0], spitch: -0.5, hpitch: 0.22, shrug: 1.0, sq: -0.06,
      arm: [[-24 + 3 * Math.sin(ph), -34, 15], [-20 - 3 * Math.sin(ph), -37, 17]],
      feet: [{ x: x0 + 34, z: fz[0], yaw: 0.1, lift: 2, beta: -0.5, air: 0.6 }, { x: x0 + 48, z: fz[1], yaw: -0.1, lift: 3, beta: -0.55, air: 0.6 }],
    });
    // (aghast: leaning back on his hands, the head tipped back to look up, mouth wide, a tremble in the shoulders)
    if (aghast > 0) k2 = mixAll(k2, { ...k2, spitch: -0.62, hpitch: -0.62, shrug: 1.25 + 0.06 * Math.sin(ph * 2.3), open: 1, eye: 1.7 }, smooth(aghast));
    // 3: over on his back, arms and legs in the air
    k3 = mk({
      P: [x0 - 12, 15, z0], spitch: -1.2, hpitch: -0.35, shrug: 1.2, open: 1, eye: 1.65,
      arm: [[14 + 5 * Math.sin(ph), 44, 24], [-4 - 5 * Math.sin(ph), 49, 22]],
      feet: [{ x: x0 + 30, z: fz[0], yaw: 0.2, lift: 52 + 6 * Math.sin(ph * 0.7), beta: 0.3, air: 1 }, { x: x0 + 46, z: fz[1], yaw: -0.2, lift: 34 - 6 * Math.sin(ph * 0.7), beta: 0.2, air: 1 }],
    } as Partial<Pose> & { P: V3; arm: [V3, V3]; feet: [FootPose, FootPose] });
  } else {
    // 1: the ground goes from behind him: he lurches forward, arms going round, the back foot slipping away
    k1 = mk({
      P: [x0 + 8, 86, z0], spitch: 0.36, sroll: 0.12 * Math.sin(ph * 0.5), hpitch: -0.25, hyaw: -0.5,
      arm: [[16 + 12 * Math.cos(ph), 16 + 22 * Math.sin(ph), 28], [14 - 12 * Math.cos(ph + 2.4), 16 + 22 * Math.sin(ph + 2.4), 28]],
      feet: [{ ...base.feet[0], lift: 0, beta: 0.3, air: 0 }, { x: base.feet[1].x - 16, z: fz[1], yaw: base.feet[1].yaw, lift: 7, beta: 0.7, air: 1 }],
    });
    // 2: on his hands and knees, clawing at the slope, drawn back feet first
    k2 = mk({
      P: [x0 + 2, 33, z0], spitch: 1.0, hpitch: -0.6, shrug: 1.1,
      arm: [[36, 16 + 9 * Math.sin(ph), 10], [38, 12 - 9 * Math.sin(ph), 14]],
      feet: [{ x: x0 - 52, z: fz[0], yaw: 0, lift: 1, beta: 1.0, air: 0.5 }, { x: x0 - 66, z: fz[1], yaw: 0, lift: 1, beta: 1.1, air: 0.5 }],
    });
    // 3: stretched out full length, the hands letting go
    k3 = mk({
      P: [x0 - 2, 19, z0], spitch: 1.32, hpitch: -0.75, shrug: 1.3, open: 1, eye: 1.65,
      arm: [[47, 22 + 5 * Math.sin(ph), 8], [48, 15 - 5 * Math.sin(ph), 12]],
      feet: [{ x: x0 - 58, z: fz[0], yaw: 0, lift: 26 + 8 * Math.sin(ph * 0.7), beta: 0.9, air: 1 }, { x: x0 - 74, z: fz[1], yaw: 0, lift: 12 - 6 * Math.sin(ph * 0.7), beta: 1.0, air: 1 }],
    });
  }
  if (up > 0) {
    // getting up: the feet drawn in, still sitting, leaning forward; up through a squat, hands on his knees; standing
    const tuck = mk({
      P: [x0 - 14, 22, z0], spitch: 0.15, hpitch: -0.2, shrug: 1.0,
      arm: [[4, -36, 15], [8, -37, 17]],
      feet: [{ x: x0 + 8, z: fz[0], yaw: 0.05, lift: 0, beta: 0.1, air: 0 }, { x: x0 + 18, z: fz[1], yaw: -0.05, lift: 0, beta: 0.15, air: 0 }],
    });
    const squat = mk({
      ...face, eye: 1.2, brow: 0.6, open: 0.3,
      P: [x0 + 2, 58, z0], spitch: 0.55, hpitch: -0.15, shrug: 0.8,
      arm: [[22, -26, 13], [20, -28, 11]],
      feet: [{ ...base.feet[0], lift: 0, beta: 0.3, air: 0 }, { ...base.feet[1], lift: 0, beta: 0.35, air: 0 }],
    });
    return up < 0.3 ? mixAll(k2, tuck, smoother(up / 0.3)) : up < 0.65 ? mixAll(tuck, squat, smoother((up - 0.3) / 0.35)) : mixAll(squat, st, smoother((up - 0.65) / 0.35));
  }
  const out = f <= 1 ? mixAll(st, k1, smooth(f)) : f <= 2 ? mixAll(k1, k2, smoother(f - 1)) : mixAll(k2, k3, smooth(f - 2));
  return cower > 0 ? mixAll(out, crouch, smooth(cower)) : out;
}
