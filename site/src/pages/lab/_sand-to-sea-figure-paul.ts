// Paul Atreides on the worm's back, as in the riding scene of Dune: Part Two: a hooded figure in a desert
// cloak, feet braced wide on the ringed back, leaning hard back against two taut lines that run forward and
// down from his fists to the hooks set in the worm ahead of his feet. The wind of the worm's speed streams his
// cloak out behind him in three long tails (the hood's wrap, the cloak from the shoulders, the cloak's skirt),
// each flying on its own clock, now and then snapping as a kink runs down it and cracks off the end.
// Seen against the light: a dark shape with a warm rim where the low sun from the upper right catches it.
// Drawn to read at 14 to 30 px tall: the lean, the braced legs, the two lines and the flying tails carry it.
//
// Units are cm, y up, x the way the worm goes; his feet are at the origin. He is about 176 tall.

import { type P2, ik3, norm2, smoothPath } from './_sand-to-sea-figure-ink';

export type PaulState = 'ride' | 'rest';
export interface PaulPose {
  /** the clock the cloth flies on (seconds) */
  t: number;
  /** the body's lean from upright (rad, − back) */
  lean: number;
  /** how far the hips sink into the brace (cm) */
  drop: number;
  /** 0..1: how hard he hauls on the lines */
  tug: number;
  headTilt: number;
  /** 0 the cloth hanging (no wind) .. 1 flying flat out */
  fly: number;
  sway: number;
}
const TAU = Math.PI * 2;
/** The worm's surge (2.3 s) and a slower roll (3.7 s); gusts in the cloth (4.1 s). They never quite repeat. */
export function paulPose(t: number, state: PaulState): PaulPose {
  if (state === 'rest') return { t, lean: -0.3, drop: 4, tug: 0, headTilt: 0.06, fly: 0, sway: 0 };
  const surge = Math.sin((TAU * t) / 2.3);
  const surge2 = Math.sin((TAU * t) / 3.7 + 1.3);
  return {
    t,
    lean: -0.5 + 0.07 * surge + 0.03 * surge2,
    drop: 7 + 4 * Math.sin((TAU * t) / 2.3 - 0.9) + 1.5 * surge2,
    tug: 0.5 + 0.5 * Math.sin((TAU * t) / 2.3 + 0.6),
    headTilt: 0.16 + 0.05 * Math.sin((TAU * t) / 2.9 + 2),
    fly: 0.82 + 0.18 * Math.sin((TAU * t) / 4.1),
    sway: 1.2 * surge2,
  };
}

export const PAUL = {
  dark: 'rgb(44,31,26)',
  cloak: 'rgb(66,46,34)',
  rim: 'rgb(255,210,150)',
  line: 'rgb(34,24,20)',
};

interface Tail {
  /** length (cm), width at the root (cm, half) */
  len: number;
  w: number;
  /** flap frequency (Hz), waves along it, phase */
  hz: number;
  k: number;
  ph: number;
  /** the snap's period (s) and phase */
  snap: number;
  sph: number;
  /** how far above straight back it flies (rad) */
  rise: number;
}
const TAILS: Tail[] = [
  { len: 84, w: 5.5, hz: 2.3, k: 1.5, ph: 0.0, snap: 1.9, sph: 0.3, rise: 0.22 }, // the hood's wrap
  { len: 136, w: 22, hz: 1.45, k: 1.0, ph: 2.1, snap: 2.9, sph: 1.4, rise: 0.12 }, // the cloak from the shoulders
  { len: 112, w: 18, hz: 1.75, k: 1.2, ph: 4.0, snap: 2.3, sph: 0.9, rise: -0.04 }, // the skirt
];

/** A tail's centre line and half-widths, from its root, at time t. */
function tailLine(T: Tail, root: P2, p: PaulPose, minW: number): { c: P2[]; w: number[]; n: P2[] } {
  const N = 14;
  const fly = p.fly;
  const L = T.len * (0.62 + 0.38 * fly);
  // straight back with the wind; with no wind it hangs down behind
  const th = Math.PI - T.rise * fly + (1 - fly) * 1.3;
  const c: P2[] = [];
  const w: number[] = [];
  const n0: P2 = [-Math.sin(th), Math.cos(th)];
  const amp = 0.085 * L * (0.35 + 0.65 * fly);
  // the snap: a kink that runs root to tip in ~0.45 s once a period, its side alternating
  const cyc = (p.t + T.sph * T.snap) / T.snap;
  const k0 = Math.floor(cyc);
  const pp = cyc - k0;
  const sgn = k0 % 2 ? 1 : -1;
  const run = pp / 0.16; // 0..1 over the first 16% of the period
  for (let j = 0; j <= N; j++) {
    const s = j / N;
    // gravity bends a slack tail down along its length
    const a = th + (1 - fly) * 0.5 * s * s;
    const base: P2 = [root[0] + L * s * Math.cos(a) * (1 - 0.06 * s), root[1] + L * s * Math.sin(a)];
    const phase = TAU * T.hz * p.t - TAU * T.k * s + T.ph;
    let off = amp * Math.pow(s, 1.35) * (Math.sin(phase) + 0.35 * Math.sin(1.7 * phase + 1.1));
    if (run < 1.3 && fly > 0.2) {
      const g = Math.exp(-(((s - run) / 0.13) ** 2));
      off += sgn * 0.13 * L * s * g * fly;
    }
    c.push([base[0] + n0[0] * off, base[1] + n0[1] * off]);
    // the cloth twists as it flaps, so its width as seen breathes; it tapers to a point
    const tw = 0.5 + 0.5 * Math.abs(Math.cos(phase * 0.5 + s));
    w.push(Math.max(minW * (1 - s * 0.8), T.w * (1 - 0.92 * Math.pow(s, 1.1)) * (0.6 + 0.4 * tw)));
  }
  const n: P2[] = c.map((q, j) => {
    const a = c[Math.max(0, j - 1)];
    const b = c[Math.min(N, j + 1)];
    const d = norm2([b[0] - a[0], b[1] - a[1]]);
    return [-d[1], d[0]];
  });
  return { c, w, n };
}

export function drawPaul(ctx: CanvasRenderingContext2D, p: PaulPose, v: { x: number; y: number; h: number; facing: 1 | -1; tilt: number }) {
  const s = v.h / 176;
  const px = (n: number) => n / s; // css px to cm at this size
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(-v.tilt * v.facing);
  ctx.scale(s * v.facing, s);
  const P = (q: P2): P2 => [q[0], -q[1]];
  const minW = px(0.55);
  const W = (cm: number) => Math.max(cm, minW);

  // ---- skeleton, 2D ----
  const footB: P2 = [-40, 0];
  const footF: P2 = [44, 0];
  const hip: P2 = [-12 + p.sway, 84 - p.drop];
  const lean = p.lean;
  const sh: P2 = [hip[0] + Math.sin(lean) * 50, hip[1] + Math.cos(lean) * 50];
  const ha = lean + p.headTilt;
  const headC: P2 = [sh[0] + Math.sin(ha) * 17, sh[1] + Math.cos(ha) * 17];
  const knee = (foot: P2, pole: [number, number, number]): P2 => {
    const r = ik3([hip[0], hip[1], 0], [foot[0], foot[1] + 7, 0], 47, 46, pole);
    return [r.mid[0], r.mid[1]];
  };
  const kB = knee(footB, [1, 0.1, 0]);
  const kF = knee(footF, [1, 0.6, 0]);
  // the hooks: set in the worm ahead of him and below his feet, where its back curves away
  const hooks: P2[] = [
    [104, -26],
    [96, -21],
  ];
  const hands: P2[] = [];
  const elbows: P2[] = [];
  for (let i = 0; i < 2; i++) {
    const reach = 53 - 3 * p.tug - i * 3;
    const dir = norm2([hooks[i][0] - sh[0], hooks[i][1] - sh[1]]);
    const h: P2 = [sh[0] + dir[0] * reach, sh[1] + dir[1] * reach];
    hands.push(h);
    const r = ik3([sh[0], sh[1], 0], [h[0], h[1], 0], 29, 27, [0.1, -1, 0]);
    elbows.push([r.mid[0], r.mid[1]]);
  }

  // ---- the shapes ----
  const tube = (pts: P2[], w: number[]): Path2D => {
    const q = pts.map(P);
    const L: P2[] = [];
    const R: P2[] = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[Math.max(0, i - 1)];
      const b = q[Math.min(q.length - 1, i + 1)];
      const d = norm2([b[0] - a[0], b[1] - a[1]]);
      L.push([q[i][0] - d[1] * w[i], q[i][1] + d[0] * w[i]]);
      R.push([q[i][0] + d[1] * w[i], q[i][1] - d[0] * w[i]]);
    }
    return smoothPath([...L, ...R.reverse()], true, 0.7);
  };
  const body = new Path2D();
  // legs: the back one bent under him, the front one driven straight into the brace
  body.addPath(tube([hip, kB, [footB[0] + 2, 8]], [W(9), W(7), W(6)]));
  body.addPath(tube([hip, kF, [footF[0] - 2, 8]], [W(9), W(7), W(6)]));
  for (const f of [footB, footF]) body.addPath(smoothPath([P([f[0] - 9, 0]), P([f[0] - 8, 12]), P([f[0] + 5, 11]), P([f[0] + 15, 2]), P([f[0] + 15, 0])], true, 0.6));
  // torso, wrapped in the cloak: broad at the shoulders
  body.addPath(tube([[hip[0] - Math.sin(lean) * 6, hip[1] - 6], hip, [hip[0] + Math.sin(lean) * 30, hip[1] + Math.cos(lean) * 30], sh], [W(13), W(14), W(15.5), W(13)]));
  // the hood: round over the crown, pulled to a peak behind, the face in shadow
  const fwd: P2 = [Math.cos(ha), -Math.sin(ha)];
  const up: P2 = [Math.sin(ha), Math.cos(ha)];
  const hp = (a: number, b: number): P2 => P([headC[0] + fwd[0] * a + up[0] * b, headC[1] + fwd[1] * a + up[1] * b]);
  body.addPath(smoothPath([hp(11, 4), hp(8, 12), hp(-1, 15.5), hp(-11, 12), hp(-19, 4), hp(-13, -3), hp(-6, -11), hp(5, -12), hp(11, -6)], true, 1));
  // arms, both reaching down the lines
  for (let i = 1; i >= 0; i--) {
    body.addPath(tube([sh, elbows[i], hands[i]], [W(6.5), W(5.2), W(4.4)]));
    const q = P(hands[i]);
    body.addPath(smoothPath(Array.from({ length: 8 }, (_, k): P2 => [q[0] + W(4.6) * Math.cos((k / 8) * TAU), q[1] + W(4.2) * Math.sin((k / 8) * TAU)]), true, 1));
  }

  // the cloak: hung from the shoulders, close down his back to the backs of the knees, then the tails
  const cloak = new Path2D();
  const back = (k: number): P2 => {
    const a: P2 = [sh[0] - 9, sh[1] + 2];
    const b: P2 = [hip[0] - 12, hip[1] - 2];
    const c: P2 = [(kB[0] + hip[0]) / 2 - 10, (kB[1] + hip[1]) / 2 - 14];
    return k < 0.55 ? [a[0] + (b[0] - a[0]) * (k / 0.55), a[1] + (b[1] - a[1]) * (k / 0.55)] : [b[0] + (c[0] - b[0]) * ((k - 0.55) / 0.45), b[1] + (c[1] - b[1]) * ((k - 0.55) / 0.45)];
  };
  {
    const pts: P2[] = [];
    for (let k = 0; k <= 1.001; k += 0.2) pts.push(P(back(k)));
    // in front: under the arms, over the hips
    pts.push(P([hip[0] + 10, hip[1] - 12]), P([hip[0] + 12, hip[1] + 6]), P([sh[0] + 9, sh[1] - 4]), P([sh[0] + 4, sh[1] + 5]));
    cloak.addPath(smoothPath(pts, true, 0.9));
  }
  const roots: P2[] = [hp(-15, 3), back(0.3), back(0.85)].map((q, i) => (i === 0 ? [q[0], -q[1]] : q));
  // under 18 px the hood's wrap would only be a whisker
  for (let i = v.h < 18 ? 1 : 0; i < TAILS.length; i++) {
    const { c, w, n } = tailLine(TAILS[i], roots[i], p, minW);
    const L: P2[] = [];
    const R: P2[] = [];
    for (let j = 0; j < c.length; j++) {
      L.push(P([c[j][0] + n[j][0] * w[j], c[j][1] + n[j][1] * w[j]]));
      R.push(P([c[j][0] - n[j][0] * w[j], c[j][1] - n[j][1] * w[j]]));
    }
    cloak.addPath(smoothPath([...L, ...R.reverse()], true, 0.8));
  }

  // the lines: taut, from the hook through the fist and a short tail of rope beyond
  const lw = Math.max(px(0.55), 1.4);
  const lines = new Path2D();
  for (let i = 0; i < 2; i++) {
    const a = P(hooks[i]);
    const h = P(hands[i]);
    const d = norm2([h[0] - a[0], h[1] - a[1]]);
    const e: P2 = [h[0] + d[0] * 9, h[1] + d[1] * 9 + 3];
    lines.addPath(smoothPath([a, h, e], false, 0.3));
  }

  // ---- paint: a lit rim, then the dark pushed away from the light, so only the rim on the lit edge is left ----
  const Lx = 0.62 * v.facing;
  const Ly = -0.78;
  const rim = Math.max(2.2, px(0.55));
  const lit = (path: Path2D, base: string, r = rim) => {
    ctx.fillStyle = PAUL.rim;
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    ctx.fillStyle = base;
    ctx.translate(-Lx * r, -Ly * r);
    ctx.fill(path);
    ctx.restore();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PAUL.line;
  ctx.lineWidth = lw;
  ctx.stroke(lines);
  lit(cloak, PAUL.cloak);
  lit(body, PAUL.dark);
  // the hooks' barbs in the worm
  ctx.fillStyle = PAUL.line;
  for (const hk of hooks) {
    const a = P(hk);
    ctx.beginPath();
    ctx.ellipse(a[0], a[1], Math.max(px(0.8), 3), Math.max(px(0.6), 2), 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}
