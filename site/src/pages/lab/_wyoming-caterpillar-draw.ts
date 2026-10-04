// The Wyoming room's caterpillar: the drawing (the pose is _wyoming-caterpillar-rig.ts, the behaviour
// _wyoming-caterpillar.ts). Tone first, line second: there is no outline. The body is flat tones with hard, shaped
// edges (the waxy bloom on the crown of every segment, a lighter and a middle green down the flank, two deeper ones
// in the creases and underneath), and a thin ink line only where an edge needs one, its weight changing along it: firm
// under the belly and low in the creases, a hair along the lit back. The small things (studs, knobs, feet) are drawn
// the same way: two tones and a line on the shaded side.
//
// Every colour is sampled from Jack's photograph IMG_3289 (the archive file, 5,780 px): the body's greens are the
// flank's own, sorted by lightness (#b1cfba the bloom, #99bea1, #83b08c, #729f7c, #5c915e, #49814d, #366b33 the
// creases); the knobs' yellows (#feea3b, #f0e108, #c1ae02) and their blue-black (#071326); the studs' white (#ebf0fa)
// and the navy ring they stand on (#001246); the prolegs' yellow (#d0d02d to #a7a702) and the teal of their feet
// (#4c757c to #182a36); the end plate's yellow-green (#d1d401, #b9c763); the twig's rust browns (#765640 to #311d12);
// the leaf's greens (#8aae87 to #476848), its pale rib (#b8ba9d) and the brown, tan and yellow of its chewed edge.
// The head is not in the photograph (the twig hides it): its shape is a giant silk moth caterpillar's, from Judy
// Gallagher's photograph of one (Wikimedia Commons, CC BY 2.0): a small smooth capsule the body's green, drawn half
// under the first segment, the dark mouthparts low on its front.
//
// The canvas is set to the twig's frame before these are called (x the way he walks, y up, one unit about a
// hundredth of his length), so every number here is in those units; `px` is one CSS pixel in units.
import { type Leg, type Pose, type Pt, N, TAU, clamp, clamp01, hash, lerp, segNormal, segPoint, smooth } from './_wyoming-caterpillar-rig';

export const PAL = {
  // the body, light to dark
  bloom: '#b7d6c4',
  light: '#90c0a3',
  body: '#6baa82',
  shade: '#4d9069',
  deep: '#397a57',
  under: '#286041',
  // lines: the firm one, a softer one, and the hair along the lit back
  ink: '#153625',
  inkSoft: '#2c5b43',
  hair: '#578c72',
  // the back's knobs and their pale collars
  yellow: '#fbe73c',
  yellowShade: '#dcc61c',
  yellowInk: '#8c7716',
  collar: '#f0efe2',
  collarShade: '#cfd3c3',
  // the four knobs of the thorax
  knob: '#f2e01a',
  knobShade: '#c8b40c',
  knobFar: '#d6c41a',
  knobFarShade: '#ad9c0e',
  knobBlack: '#0a1526',
  knobGlint: '#7f93b8',
  // the studs
  studWhite: '#f0f3f8',
  studShade: '#c5d2e2',
  navy: '#0b1c52',
  navyInk: '#3d5080',
  spiracle: '#e2ede6',
  // the legs
  sock: '#d6d222',
  sockShade: '#a9a90c',
  sockFar: '#858c12',
  teal: '#4a7a84',
  tealDark: '#1f3d4a',
  plate: '#c8d23a',
  plateShade: '#9dae2c',
  leg: '#aeb822',
  legShade: '#858f12',
  legTip: '#3e3018',
  mouth: '#3a2a19',
  // the twig
  twig: '#684531',
  twigLit: '#8a6447',
  twigDark: '#44291b',
  twigInk: '#2a170e',
  twigSpeck: '#b08b66',
  // leaves
  leaf: '#5d8f61',
  leafLit: '#78a476',
  leafDark: '#467450',
  leafInk: '#264a31',
  leafRib: '#c6c8ab',
  stalk: '#93a455',
  chewBrown: '#5a4a2b',
  chewTan: '#b29a7c',
  chewYellow: '#a3a548',
} as const;

export interface Pen {
  /** one CSS pixel, in units */
  px: number;
}
/** A half-width: `u` units, and never less than `minCss` CSS pixels. */
const lw = (pen: Pen, u: number, minCss = 0.3) => Math.max(u, minCss * pen.px);

type Ctx = CanvasRenderingContext2D;
type PathLike = { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void };

/** A smooth open curve through points, added to a path (Catmull-Rom); `move` starts a new subpath. */
function through(p: PathLike, pts: Pt[], move: boolean) {
  const n = pts.length;
  if (!n) return;
  if (move) p.moveTo(pts[0][0], pts[0][1]);
  else p.lineTo(pts[0][0], pts[0][1]);
  if (n === 2) {
    p.lineTo(pts[1][0], pts[1][1]);
    return;
  }
  const T = 1 / 6;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    p.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * T, p1[1] + (p2[1] - p0[1]) * T, p2[0] - (p3[0] - p1[0]) * T, p2[1] - (p3[1] - p1[1]) * T, p2[0], p2[1]);
  }
}
/** Points along a Catmull-Rom curve through `pts`, `m` to a span. */
function sample(pts: Pt[], m: number): Pt[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const out: Pt[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let j = 0; j < m; j++) {
      const t = j / m;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}
/** A line whose weight changes along it: a filled ribbon through `pts`, half-width `w(t)` at t 0..1. */
function ribbon(ctx: Ctx, pts: Pt[], w: (t: number) => number) {
  const n = pts.length;
  if (n < 2) return;
  ctx.beginPath();
  const back: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const h = w(i / (n - 1));
    if (i === 0) ctx.moveTo(pts[i][0] - ty * h, pts[i][1] + tx * h);
    else ctx.lineTo(pts[i][0] - ty * h, pts[i][1] + tx * h);
    back.push(pts[i][0] + ty * h, pts[i][1] - tx * h);
  }
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(back[2 * i], back[2 * i + 1]);
  ctx.closePath();
  ctx.fill();
}
const rot = (v: Pt, a: number): Pt => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
const add = (a: Pt, b: Pt, k = 1): Pt => [a[0] + b[0] * k, a[1] + b[1] * k];
/** An ellipse whose long axis lies along `d`. */
function oval(ctx: Ctx, c: Pt, d: Pt, along: number, across: number) {
  ctx.beginPath();
  ctx.ellipse(c[0], c[1], along, across, Math.atan2(d[1], d[0]), 0, TAU);
}
/** The shaded side of such an ellipse: the crescent between its edge on the side `u` (1: the side a quarter turn
 * on from `d`, -1 the other) and a flatter curve inside it (`k` of the way out, -1..1). */
function crescent(ctx: Ctx, c: Pt, d: Pt, along: number, across: number, k: number, u: number) {
  const r = Math.atan2(d[1], d[0]);
  ctx.beginPath();
  if (u > 0) {
    ctx.ellipse(c[0], c[1], along, across, r, 0, Math.PI, false);
    if (k >= 0) ctx.ellipse(c[0], c[1], along, across * k, r, Math.PI, 0, true);
    else ctx.ellipse(c[0], c[1], along, across * -k, r, Math.PI, TAU, false);
  } else {
    ctx.ellipse(c[0], c[1], along, across, r, 0, -Math.PI, true);
    if (k >= 0) ctx.ellipse(c[0], c[1], along, across * k, r, -Math.PI, 0, false);
    else ctx.ellipse(c[0], c[1], along, across * -k, r, Math.PI, 0, true);
  }
  ctx.closePath();
}
/** Which side of a thing standing out along `d` is its underside: 1 the side a quarter turn on from `d`, else -1. */
const underOf = (d: Pt) => (d[0] < 0 ? 1 : -1);

// How much the creases and everything on the flank lean toward the tail at mid-height: the body is seen a little
// from the front, as in the photograph, so each ring of it is an arc.
const BOW = 0.17;
/** A point on the near flank of segment `i` (a along it, b -1 belly .. 1 back), the bow applied. */
function surf(P: Pose, i: number, a: number, b: number): Pt {
  const p = segPoint(P, i, a, b);
  const n = segNormal(P, i, a);
  const k = BOW * (1 - b * b) * P.R[i];
  // toward the tail: the back's normal turned a quarter round
  return [p[0] - n[1] * k, p[1] + n[0] * k];
}

// ------------------------------------------------------------------------------------------------ the body

const A7 = [0, 0.1, 0.26, 0.44, 0.64, 0.86, 1];

function bodyPath(P: Pose): Path2D {
  const p = new Path2D();
  // the back, rear to front: one swell to a segment, a notch at every crease
  const A = [0, 0.08, 0.2, 0.34, 0.5, 0.66, 0.8, 0.92, 1];
  const t0: Pt = [P.nrm[0][1], -P.nrm[0][0]]; // the way the spine runs at the rear tip
  const d0 = segPoint(P, 0, 0, 1);
  const v0 = segPoint(P, 0, 0, -1);
  p.moveTo(v0[0], v0[1]);
  // the rear end: rounded, the plate's edge
  p.bezierCurveTo(v0[0] - t0[0] * 3.2, v0[1] - t0[1] * 3.2, d0[0] - t0[0] * 3.6, d0[1] - t0[1] * 3.6, d0[0], d0[1]);
  for (let i = 0; i < N; i++)
    through(
      p,
      A.map((a) => segPoint(P, i, a, 1)),
      false,
    );
  // the front of the first thoracic segment, where the head sits
  const dN = segPoint(P, N - 1, 1, 1);
  const vN = segPoint(P, N - 1, 1, -1);
  const tN: Pt = [P.nrm[N][1], -P.nrm[N][0]];
  p.bezierCurveTo(dN[0] + tN[0] * 3.4, dN[1] + tN[1] * 3.4, vN[0] + tN[0] * 2.6, vN[1] + tN[1] * 2.6, vN[0], vN[1]);
  for (let i = N - 1; i >= 0; i--)
    through(
      p,
      A.map((a) => segPoint(P, i, 1 - a, -1)),
      false,
    );
  p.closePath();
  return p;
}

// Where one tone gives way to the next down the flank, as b at `a` along segment `i`. Every edge dips at the
// segment's fullest (a little behind its middle, where the light falls) and climbs into the creases; no two
// segments' edges are quite alike.
const dip = (a: number) => Math.pow(Math.sin(Math.PI * Math.pow(a, 0.84)), 0.85);
const wob = (i: number, k: number) => hash(i * 7.31 + k * 3.7) - 0.5;
const E_BLOOM = (i: number, a: number) => 1.0 - (0.4 + 0.08 * wob(i, 1)) * dip(a);
const E_LIGHT = (i: number, a: number) => 0.9 - (0.5 + 0.09 * wob(i, 2)) * dip(a);
const E_SHADE = (i: number, a: number) => 0.14 - (0.44 + 0.08 * wob(i, 3)) * dip(a);
const E_DEEP = (i: number, a: number) => -0.42 - (0.3 + 0.06 * wob(i, 4)) * dip(a);

/** One tone the length of the body: everything above (or below) an edge. `turn` is how far the edge moves up on a
 * segment whose back is turned away from the light (the hunched thorax). */
function band(ctx: Ctx, P: Pose, edge: (i: number, a: number) => number, above: boolean, turn: number, away: number[]) {
  ctx.beginPath();
  let first = true;
  for (let i = 0; i < N; i++) {
    const up = turn * away[i];
    through(
      ctx,
      A7.map((a) => surf(P, i, a, Math.min(1.05, edge(i, a) + up))),
      first,
    );
    first = false;
  }
  const out = above ? 1.7 : -1.7;
  for (let i = N - 1; i >= 0; i--) {
    const a = segPoint(P, i, 1, out);
    const b = segPoint(P, i, 0, out);
    ctx.lineTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  ctx.closePath();
  ctx.fill();
}

/** The shade a segment's front takes from the one ahead of it, at every crease: one path of wedges, `wide` of the
 * segment at their widest, from b0 down to b1. */
function wedges(ctx: Ctx, P: Pose, wide: number, b0: number, b1: number) {
  ctx.beginPath();
  const B: number[] = [];
  for (let k = 0; k <= 4; k++) B.push(lerp(b0, b1, k / 4));
  const mid = (b0 + b1) / 2 - 0.08;
  const half = (b0 - b1) / 2 + 0.06;
  for (let i = 0; i < N - 1; i++) {
    const w = wide * (i >= 10 ? 0.7 : 1) * (0.75 + 0.5 * clamp01(1.5 - P.squeeze[i])) * (1 + 0.3 * wob(i, 5));
    const edge = B.map((b) => surf(P, i, 1, b));
    const inner = B.map((b) => surf(P, i, 1 - w * Math.pow(Math.max(0, 1 - Math.pow((b - mid) / half, 2)), 0.75), b));
    through(ctx, edge, true);
    through(ctx, inner.reverse(), false);
    ctx.closePath();
  }
  ctx.fill();
}

function bodyTones(ctx: Ctx, P: Pose) {
  // how far each segment's back is turned from the light (0 the abdomen, toward 1 the curled-under thorax)
  const away: number[] = [];
  for (let i = 0; i < N; i++) away.push(clamp01(1 - segNormal(P, i, 0.5)[1]));
  ctx.fillStyle = PAL.shade;
  band(ctx, P, E_SHADE, false, 0.5, away);
  ctx.fillStyle = PAL.deep;
  band(ctx, P, E_DEEP, false, 0.5, away);
  ctx.fillStyle = PAL.light;
  band(ctx, P, E_LIGHT, true, 0.55, away);
  // behind each crease the front of the segment is in the shade of the one ahead; ahead of it the rear of the next
  // one catches the light
  ctx.fillStyle = PAL.shade;
  wedges(ctx, P, 0.2, 0.8, -0.34);
  ctx.fillStyle = PAL.deep;
  wedges(ctx, P, 0.13, 0.42, -0.8);
  ctx.fillStyle = PAL.under;
  wedges(ctx, P, 0.1, -0.3, -1.0);
  ctx.fillStyle = PAL.light;
  ctx.beginPath();
  for (let i = 1; i < N; i++) {
    const B = [0.6, 0.48, 0.34, 0.2, 0.06];
    const edge = B.map((b) => surf(P, i, 0, b));
    const inner = B.map((b, k) => surf(P, i, 0.085 * Math.sin((Math.PI * (k + 0.6)) / 5.2), b));
    through(ctx, edge, true);
    through(ctx, inner.reverse(), false);
    ctx.closePath();
  }
  ctx.fill();
  ctx.fillStyle = PAL.bloom;
  band(ctx, P, E_BLOOM, true, 0.4, away);
}

function creases(ctx: Ctx, P: Pose, pen: Pen) {
  // one line down each crease: a hair where it leaves the back, firmest low on the flank
  ctx.fillStyle = PAL.ink;
  const B = [0.985, 0.84, 0.62, 0.36, 0.08, -0.22, -0.5, -0.76, -0.95];
  for (let i = 1; i < N; i++) {
    const heavy = i >= 10 ? 0.8 : 1;
    const pts = sample(
      B.map((b) => surf(P, i, 0, b)),
      2,
    );
    const w1 = lw(pen, 0.19, 0.36) * heavy;
    const w0 = lw(pen, 0.05, 0.13);
    ribbon(ctx, pts, (t) => Math.max(w0, w1 * (0.3 + 0.7 * Math.sin(Math.PI * Math.pow(t, 1.3)))));
  }
  // a second, fainter fold inside each abdominal segment, low on the flank
  ctx.fillStyle = PAL.under;
  for (let i = 2; i < 10; i++) {
    const pts = sample(
      [-0.34, -0.5, -0.66, -0.8].map((b) => surf(P, i, 0.3, b)),
      2,
    );
    ribbon(ctx, pts, (t) => lw(pen, 0.1, 0.2) * Math.sin(Math.PI * Math.max(0.1, t)));
  }
}

// ------------------------------------------------------------------------------------------------ the legs

/** A proleg: the fleshy lobe of the flank it hangs from, the soft yellow cone below it, and the teal foot that
 * grips the twig. */
function proleg(ctx: Ctx, P: Pose, L: Leg, pen: Pen, far: boolean, clasper = false) {
  const i = L.seg;
  const dx = far ? 1.2 : 0;
  const fx = L.foot[0] + dx;
  const fy = L.foot[1] + (far ? 0.3 : 0);
  const r0 = segPoint(P, i, clasper ? 0.2 : 0.17, -0.8);
  const f0 = segPoint(P, i, clasper ? 1 : 0.83, -0.8);
  const tr: Pt = [r0[0] + dx, r0[1]];
  const tf: Pt = [f0[0] + dx, f0[1]];
  const curl = 1 - 0.25 * L.off; // let go, the foot draws in
  const hw = (clasper ? 2.5 : 2.3) * curl; // the cone's half-width where it leaves the lobe
  const nw = hw * 0.58; // and at the foot
  const base = fy + 0.6; // the top of the foot
  const top = Math.min(tr[1], tf[1]);
  const sh = clamp(top - base - 0.9, 1.3, clasper ? 4.2 : 5.4); // the cone's height
  const ank = base + sh;
  // the lobe: a fold of the flank, rounder and wider than the cone it holds
  ctx.fillStyle = far ? PAL.under : PAL.shade;
  ctx.beginPath();
  ctx.moveTo(tr[0], tr[1]);
  ctx.bezierCurveTo(tr[0] - 0.2, lerp(tr[1], ank, 0.5), fx - hw * 1.22, ank + 1.0, fx - hw * 1.08, ank - 0.4);
  ctx.quadraticCurveTo(fx, ank - 1.1, fx + hw * 1.08, ank - 0.4);
  ctx.bezierCurveTo(fx + hw * 1.22, ank + 1.0, tf[0] + 0.2, lerp(tf[1], ank, 0.5), tf[0], tf[1]);
  ctx.closePath();
  ctx.fill();
  if (!far) {
    // its rear side, in shade
    ctx.fillStyle = PAL.deep;
    ctx.beginPath();
    ctx.moveTo(tr[0], tr[1]);
    ctx.bezierCurveTo(tr[0] - 0.2, lerp(tr[1], ank, 0.5), fx - hw * 1.22, ank + 1.0, fx - hw * 1.08, ank - 0.4);
    ctx.quadraticCurveTo(fx - hw * 0.7, ank - 0.8, fx - hw * 0.34, ank - 0.9);
    ctx.bezierCurveTo(fx - hw * 0.7, ank + 1.2, tr[0] + 1.3, lerp(tr[1], ank, 0.45), tr[0] + 1.6, tr[1] + 0.2);
    ctx.closePath();
    ctx.fill();
  }
  // the cone: its top an arc, as the yellow comes out of the green; narrower at the foot
  ctx.fillStyle = far ? PAL.sockFar : clasper ? PAL.plate : PAL.sock;
  ctx.beginPath();
  ctx.moveTo(fx - hw, ank - 0.3);
  ctx.bezierCurveTo(fx - hw * 0.45, ank + 0.85, fx + hw * 0.45, ank + 0.85, fx + hw, ank - 0.05);
  ctx.bezierCurveTo(fx + hw * 1.12, ank - sh * 0.4, fx + nw * 1.5, base + sh * 0.3, fx + nw, base);
  ctx.lineTo(fx - nw, base);
  ctx.bezierCurveTo(fx - nw * 1.5, base + sh * 0.3, fx - hw * 1.12, ank - sh * 0.4, fx - hw, ank - 0.3);
  ctx.closePath();
  ctx.fill();
  if (!far) {
    // its shaded side, toward the tail
    ctx.fillStyle = clasper ? PAL.plateShade : PAL.sockShade;
    ctx.beginPath();
    ctx.moveTo(fx - hw, ank - 0.3);
    ctx.quadraticCurveTo(fx - hw * 0.72, ank + 0.22, fx - hw * 0.4, ank + 0.42);
    ctx.bezierCurveTo(fx - hw * 0.26, ank - sh * 0.4, fx - nw * 0.56, base + sh * 0.3, fx - nw * 0.3, base);
    ctx.lineTo(fx - nw, base);
    ctx.bezierCurveTo(fx - nw * 1.5, base + sh * 0.3, fx - hw * 1.12, ank - sh * 0.4, fx - hw, ank - 0.3);
    ctx.closePath();
    ctx.fill();
  }
  // the foot: teal, flaring to the twig; let go, it cups
  const rw = nw + lerp(1.15, 0.45, L.off);
  const dn = lerp(0.35, 0.8, L.off);
  ctx.fillStyle = far ? PAL.tealDark : PAL.teal;
  ctx.beginPath();
  ctx.moveTo(fx - nw * 1.08, base + 0.2);
  ctx.quadraticCurveTo(fx, base + 0.5, fx + nw * 1.08, base + 0.2);
  ctx.quadraticCurveTo(fx + rw * 1.02, base - 0.1, fx + rw, fy - dn);
  ctx.lineTo(fx - rw, fy - dn);
  ctx.quadraticCurveTo(fx - rw * 1.02, base - 0.1, fx - nw * 1.08, base + 0.2);
  ctx.closePath();
  ctx.fill();
  if (far) return;
  ctx.fillStyle = PAL.tealDark;
  ctx.beginPath();
  ctx.moveTo(fx - rw * 0.98, fy + 0.12);
  ctx.quadraticCurveTo(fx - rw * 0.1, fy + 0.3, fx + rw * 0.98, fy + 0.05);
  ctx.lineTo(fx + rw, fy - dn);
  ctx.lineTo(fx - rw, fy - dn);
  ctx.closePath();
  ctx.fill();
  // line: down the rear of the leg and under the foot, a hair down the front of the cone
  ctx.fillStyle = PAL.ink;
  ribbon(
    ctx,
    sample(
      [tr, [lerp(tr[0], fx - hw * 1.14, 0.72), lerp(tr[1], ank, 0.72)], [fx - hw * 1.06, ank - 0.4], [fx - hw * 0.96, ank - sh * 0.45], [fx - nw * 1.08, base + 0.2], [fx - rw, fy - dn + 0.1]],
      3,
    ),
    (t) => lw(pen, 0.09, 0.2) * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.1 + t))),
  );
  ribbon(
    ctx,
    [
      [fx - rw, fy - dn + 0.04],
      [fx, fy - dn],
      [fx + rw, fy - dn + 0.04],
    ],
    (t) => lw(pen, 0.11, 0.26) * (0.5 + 0.5 * Math.sin(Math.PI * t)),
  );
  ctx.fillStyle = clasper ? PAL.inkSoft : PAL.yellowInk;
  ribbon(
    ctx,
    sample(
      [
        [fx + hw, ank - 0.1],
        [fx + hw * 0.96, ank - sh * 0.45],
        [fx + nw * 1.06, base + 0.2],
      ],
      3,
    ),
    (t) => lw(pen, 0.045, 0.12) * (0.4 + 0.6 * t),
  );
}

/** A true leg: a slender pointed cone, yellow-green, a dark claw; short of its full length it bends, the knee
 * forward. */
function trueLeg(ctx: Ctx, P: Pose, L: Leg, pen: Pen, far: boolean) {
  const i = L.seg;
  const dx = far ? 0.9 : 0;
  const hip = add(segPoint(P, i, 0.5, -0.92), [dx, 0]);
  const LEN = 6.7;
  let vx = L.foot[0] + dx - hip[0];
  let vy = L.foot[1] + (far ? 0.3 : 0) - hip[1];
  const d = Math.hypot(vx, vy) || 1;
  vx /= d;
  vy /= d;
  const reach = Math.min(d, LEN);
  const bend = Math.sqrt(Math.max(0, LEN * LEN - reach * reach)) * 0.3;
  const tip: Pt = [hip[0] + vx * reach, hip[1] + vy * reach];
  const mid: Pt = [hip[0] + vx * reach * 0.52 - vy * bend, hip[1] + vy * reach * 0.52 + vx * bend];
  const pts = sample([hip, mid, tip], 5);
  const wide = (t: number) => lerp(1.2, 0.13, Math.pow(t, 0.8));
  if (!far) {
    // the line: under the leg and behind it only
    const o = lw(pen, 0.1, 0.22);
    ctx.fillStyle = PAL.ink;
    ribbon(
      ctx,
      pts.map((q) => [q[0] - o * 0.85, q[1] - o * 0.5] as Pt),
      wide,
    );
  }
  ctx.fillStyle = far ? PAL.legShade : PAL.leg;
  ribbon(ctx, pts, wide);
  // the dark claw
  ctx.fillStyle = PAL.legTip;
  ribbon(ctx, pts.slice(-3), (t) => lerp(0.3, 0.07, t));
}

// ------------------------------------------------------------------------------------------------ knobs and studs

/** A tapering hair. */
function bristle(ctx: Ctx, from: Pt, dir: Pt, len: number, w: number, bend = 0) {
  const side: Pt = [-dir[1], dir[0]];
  ribbon(ctx, [add(from, dir, -len * 0.15), add(from, dir, len * 0.5), add(add(from, dir, len), side, bend * len)], (t) => lerp(w, w * 0.12, t));
}

/** One of the yellow knobs along the back: a capsule on a pale collar, a hair at its tip. */
function dorsalKnob(ctx: Ctx, base: Pt, d: Pt, s: number, pen: Pen, dotted = false) {
  const side: Pt = [-d[1], d[0]];
  const u = underOf(d);
  const at = (al: number, ac: number): Pt => [base[0] + (d[0] * al + side[0] * ac * u) * s, base[1] + (d[1] * al + side[1] * ac * u) * s];
  // the collar
  ctx.fillStyle = PAL.collar;
  ctx.beginPath();
  const c0 = at(-0.4, 0.86);
  const c1 = at(1.5, 0.7);
  const c2 = at(1.5, -0.7);
  const c3 = at(-0.4, -0.86);
  ctx.moveTo(c0[0], c0[1]);
  ctx.lineTo(c1[0], c1[1]);
  ctx.lineTo(c2[0], c2[1]);
  ctx.lineTo(c3[0], c3[1]);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAL.collarShade;
  ctx.beginPath();
  const c4 = at(-0.4, 0.2);
  const c5 = at(1.5, 0.2);
  ctx.moveTo(c0[0], c0[1]);
  ctx.lineTo(c1[0], c1[1]);
  ctx.lineTo(c5[0], c5[1]);
  ctx.lineTo(c4[0], c4[1]);
  ctx.closePath();
  ctx.fill();
  // the knob
  const c = at(3.05, 0);
  ctx.fillStyle = PAL.yellow;
  oval(ctx, c, d, 1.95 * s, 1.04 * s);
  ctx.fill();
  ctx.fillStyle = PAL.yellowShade;
  crescent(ctx, c, d, 1.95 * s, 1.04 * s, 0.3, u);
  ctx.fill();
  if (dotted) {
    ctx.fillStyle = PAL.yellowInk;
    for (const [al, ac] of [
      [2.3, -0.3],
      [3.1, 0.15],
      [3.7, -0.45],
      [4.1, 0.25],
    ] as const) {
      const q = at(al, ac);
      ctx.beginPath();
      ctx.arc(q[0], q[1], 0.2 * s, 0, TAU);
      ctx.fill();
    }
  }
  // a line under it, and the hair
  ctx.fillStyle = PAL.yellowInk;
  ribbon(ctx, sample([at(1.3, 0.62), at(2.2, 0.98), at(3.4, 1.03), at(4.5, 0.7), at(4.95, 0.2)], 2), (t) => lw(pen, 0.07 * s, 0.16) * Math.sin(Math.PI * Math.max(0.1, t)));
  ctx.fillStyle = PAL.knobBlack;
  bristle(ctx, at(4.9, 0), d, 1.3 * s, 0.13 * s + 0.03, 0.2 * u);
}

/** The big knobs' markings: along, across (+ the underside), two radii and a tilt. */
const MARKS: readonly (readonly [number, number, number, number, number])[][] = [
  [
    [4.7, 0.5, 0.26, 0.2, 0.4],
    [1.5, 0.3, 0.22, 0.16, 0],
  ],
  [
    [3.3, 0.55, 0.78, 0.56, 0.5],
    [4.3, -0.5, 0.46, 0.36, -0.3],
    [2.5, -0.75, 0.3, 0.24, 0],
    [1.4, 0.2, 0.2, 0.15, 0],
  ],
  [
    [3.7, -0.3, 0.7, 0.5, -0.5],
    [2.75, 0.75, 0.42, 0.32, 0.3],
    [4.6, 0.6, 0.3, 0.24, 0],
    [2.3, -0.8, 0.22, 0.18, 0],
  ],
];

/** One of the four large knobs of the thorax: a yellow globe on a short neck, spotted blue-black, a ring of short
 * black bristles round its crown. */
function bigKnob(ctx: Ctx, base: Pt, d: Pt, s: number, pen: Pen, far: boolean, seed: number, kind: number) {
  const side: Pt = [-d[1], d[0]];
  const u = underOf(d);
  const at = (al: number, ac: number): Pt => [base[0] + (d[0] * al + side[0] * ac * u) * s, base[1] + (d[1] * al + side[1] * ac * u) * s];
  // the bristles first, so the globe covers their roots
  ctx.fillStyle = PAL.knobBlack;
  const fan = [-86, -58, -30, -4, 24, 52, 80];
  for (let k = 0; k < fan.length; k++) {
    const a = (fan[k] + (hash(seed + k) - 0.5) * 12) * (Math.PI / 180);
    const dir: Pt = [d[0] * Math.cos(a) + side[0] * u * Math.sin(a), d[1] * Math.cos(a) + side[1] * u * Math.sin(a)];
    const root = at(3.5 + 1.45 * Math.cos(a), 1.4 * Math.sin(a));
    bristle(ctx, root, dir, (0.85 + 0.45 * hash(seed * 3 + k)) * s, 0.15 * s, (hash(seed + k * 7) - 0.5) * 0.3);
  }
  const O: Pt[] = [at(-0.1, 1.04), at(0.9, 0.94), at(1.7, 1.02), at(2.4, 1.4), at(3.5, 1.64), at(4.5, 1.34), at(5.02, 0.6), at(5.14, 0), at(5.02, -0.6), at(4.5, -1.34), at(3.5, -1.64), at(2.4, -1.4), at(1.7, -1.02), at(0.9, -0.94), at(-0.1, -1.04)];
  const club = new Path2D();
  through(club, O, true);
  club.closePath();
  ctx.fillStyle = far ? PAL.knobFar : PAL.knob;
  ctx.fill(club);
  ctx.save();
  ctx.clip(club);
  // its underside
  ctx.fillStyle = far ? PAL.knobFarShade : PAL.knobShade;
  ctx.beginPath();
  through(ctx, [at(-0.3, 0.4), at(1.3, 0.38), at(2.4, 0.62), at(3.6, 0.88), at(4.7, 0.62), at(5.6, 0.1), at(5.8, 2.6), at(-0.3, 2.6)], true);
  ctx.closePath();
  ctx.fill();
  // the blue-black markings, as on the photograph's: a band across one, blotches and speckles on the others
  ctx.fillStyle = PAL.knobBlack;
  if (kind === 0) {
    ctx.beginPath();
    through(ctx, [at(2.5, 1.9), at(2.75, 0.9), at(3.0, 0.1), at(2.8, -0.75), at(3.3, -1.2), at(3.95, -0.6), at(3.85, 0.3), at(3.6, 1.2), at(3.5, 1.9)], true);
    ctx.closePath();
    ctx.fill();
  }
  const marks = kind === 0 ? MARKS[0] : kind === 1 ? MARKS[1] : MARKS[2];
  for (const [al, ac, ra, rb, tilt] of marks) {
    oval(ctx, at(al, ac), rot(d, tilt), ra * s, rb * s);
    ctx.fill();
  }
  ctx.restore();
  if (far) return;
  // a line under it, and the dark ring where the neck leaves the body
  ctx.fillStyle = PAL.yellowInk;
  ribbon(ctx, sample(O.slice(0, 7), 2), (t) => lw(pen, 0.09 * s, 0.2) * (0.35 + 0.65 * Math.sin(Math.PI * t)));
  ctx.fillStyle = PAL.ink;
  ribbon(ctx, [at(0, 1.1), at(0.16, 0), at(0, -1.1)], (t) => lw(pen, 0.09, 0.2) * (0.4 + 0.6 * Math.sin(Math.PI * t)));
}

/** A white stud on its navy ring, standing out from the flank along `d`. */
function stud(ctx: Ctx, base: Pt, d: Pt, s: number, pen: Pen, hair: boolean) {
  const side: Pt = [-d[1], d[0]];
  const u = underOf(d);
  // the ring
  ctx.fillStyle = PAL.navy;
  oval(ctx, add(base, d, 0.25 * s), side, 1.12 * s, 0.82 * s);
  ctx.fill();
  const c = add(base, d, 1.62 * s);
  ctx.fillStyle = PAL.studWhite;
  oval(ctx, c, d, 1.55 * s, 0.88 * s);
  ctx.fill();
  ctx.fillStyle = PAL.studShade;
  crescent(ctx, c, d, 1.55 * s, 0.88 * s, 0.28, u);
  ctx.fill();
  ctx.fillStyle = PAL.navyInk;
  const at = (al: number, ac: number): Pt => [c[0] + (d[0] * al + side[0] * ac * u) * s, c[1] + (d[1] * al + side[1] * ac * u) * s];
  ribbon(ctx, sample([at(-1.2, 0.6), at(-0.3, 0.87), at(0.8, 0.76), at(1.45, 0.3)], 2), (t) => lw(pen, 0.06 * s, 0.14) * Math.sin(Math.PI * Math.max(0.12, t)));
  if (hair) {
    ctx.fillStyle = PAL.knobBlack;
    bristle(ctx, add(c, d, 1.5 * s), d, 1.0 * s, 0.11 * s + 0.03, 0.25 * u);
  }
}
/** A stud seen end on, low on the flank: a white bead, its navy ring showing as a crescent above and behind it. */
function bead(ctx: Ctx, c: Pt, up: Pt, s: number, pen: Pen) {
  const side: Pt = [-up[1], up[0]];
  ctx.fillStyle = PAL.navy;
  oval(ctx, add(add(c, up, 0.36 * s), side, 0.34 * s), side, 1.14 * s, 0.98 * s);
  ctx.fill();
  ctx.fillStyle = PAL.studWhite;
  oval(ctx, c, side, 1.1 * s, 0.94 * s);
  ctx.fill();
  ctx.fillStyle = PAL.studShade;
  crescent(ctx, c, side, 1.1 * s, 0.94 * s, 0.25, -1);
  ctx.fill();
  ctx.fillStyle = PAL.navyInk;
  ribbon(ctx, sample([add(add(c, side, -0.9 * s), up, -0.5 * s), add(c, up, -0.94 * s), add(add(c, side, 0.9 * s), up, -0.5 * s)], 3), (t) => lw(pen, 0.05 * s, 0.13) * Math.sin(Math.PI * Math.max(0.12, t)));
}

/** The head: a small smooth capsule, the body's green, the dark mouthparts low on its front. Drawn before the body,
 * so the first segment covers the back of it. */
function head(ctx: Ctx, P: Pose, pen: Pen) {
  const h = P.head;
  const d: Pt = [Math.cos(h.ang), Math.sin(h.ang)];
  const side: Pt = [-d[1], d[0]]; // toward the crown
  const at = (along: number, across: number): Pt => [h.c[0] + (d[0] * along + side[0] * across) * h.r, h.c[1] + (d[1] * along + side[1] * across) * h.r];
  const O: Pt[] = [at(-0.95, 0.4), at(-0.5, 0.92), at(0.24, 1.0), at(0.84, 0.66), at(1.08, 0.02), at(0.9, -0.6), at(0.34, -0.95), at(-0.4, -0.94), at(-0.94, -0.44)];
  const cap = new Path2D();
  through(cap, [...O, O[0]], true);
  cap.closePath();
  ctx.fillStyle = PAL.body;
  ctx.fill(cap);
  ctx.save();
  ctx.clip(cap);
  // the crown, lit; under the chin, in shade
  ctx.fillStyle = PAL.light;
  ctx.beginPath();
  through(ctx, [at(-1.2, 0.5), at(-0.3, 0.44), at(0.42, 0.3), at(0.86, -0.08), at(1.3, -0.1), at(1.3, 1.3), at(-1.2, 1.3)], true);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAL.shade;
  ctx.beginPath();
  through(ctx, [at(-1.2, -0.42), at(-0.3, -0.56), at(0.36, -0.66), at(0.7, -1.0), at(0.7, -1.4), at(-1.2, -1.4)], true);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // the seam down the face, a hair
  ctx.fillStyle = PAL.inkSoft;
  ribbon(ctx, sample([at(0.02, 0.8), at(0.5, 0.36), at(0.78, -0.2)], 3), (t) => lw(pen, 0.05, 0.12) * Math.sin(Math.PI * Math.max(0.1, t)));
  // the mouthparts: the pale lip and the dark jaw under it
  ctx.fillStyle = PAL.mouth;
  ctx.beginPath();
  through(ctx, [at(1.0, -0.3), at(1.02, -0.52), at(0.88, -0.8), at(0.62, -0.96), at(0.5, -0.86), at(0.7, -0.7), at(0.84, -0.5), at(0.9, -0.3), at(1.0, -0.3)], true);
  ctx.fill();
  // its line: under the chin and round the face, nothing over the crown
  ctx.fillStyle = PAL.ink;
  ribbon(ctx, sample([O[3], O[4], O[5], O[6], O[7], O[8]], 3), (t) => lw(pen, 0.11, 0.26) * (0.3 + 0.7 * Math.sin(Math.PI * Math.pow(t, 0.8))));
  ctx.fillStyle = PAL.hair;
  ribbon(ctx, sample([O[8], O[0], O[1], O[2], O[3]], 3), () => lw(pen, 0.05, 0.14));
}

/** The knobs' and studs' places: which segment, how far along it, and how they lean. */
const KNOB_LEAN = 0.5; // the back's knobs and studs lean toward the tail (radians; + is toward the tail)
const FLICK = 1.05; // as a ripple passes under one it tips this far forward, and back
const WAG = 0.34; // the big knobs' wag while the front legs paddle, each a beat behind the last
const BIG = [
  // segment, how far along it, lean (- is toward the head), size, far side, which markings: the four fan forward
  // over the head
  { seg: 11, a: 0.74, lean: -0.7, s: 0.94, far: true, k: 2 },
  { seg: 10, a: 0.82, lean: -0.3, s: 0.98, far: true, k: 1 },
  { seg: 11, a: 0.42, lean: -0.36, s: 1.04, far: false, k: 0 },
  { seg: 10, a: 0.46, lean: 0.04, s: 1.08, far: false, k: 1 },
] as const;

/** The whole animal, as the pose has him. Nothing here depends on time: the same pose is the same picture. */
export function drawCaterpillar(ctx: Ctx, P: Pose, pen: Pen) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // his shade on the twig: a flat darker band along its top, only where there is twig to take it
  {
    const x0 = P.C[0][0] - 0.5;
    const x1 = P.head.c[0] + P.head.r * 0.4 - 6 * P.lifted;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(34, 18, 9, 0.24)';
    ctx.beginPath();
    ctx.moveTo(x0, 0.5);
    ctx.lineTo(x1, 0.5);
    ctx.quadraticCurveTo(x1 + 1.0, -0.6, x1 - 2.4, -1.25);
    ctx.lineTo(x0 + 0.5, -1.1);
    ctx.quadraticCurveTo(x0 - 2.2, -0.6, x0, 0.5);
    ctx.fill();
    ctx.restore();
  }
  // --- behind the body: the far side's legs and knobs ---
  for (const L of P.tlegs) trueLeg(ctx, P, L, pen, true);
  for (const L of P.prolegs) proleg(ctx, P, L, pen, true);
  const wag = (k: number) => (P.wag ? WAG * P.wag.amp * Math.sin(P.wag.at + k * 1.7) : 0);
  for (const b of BIG) {
    if (!b.far) continue;
    const n = segNormal(P, b.seg, b.a);
    bigKnob(ctx, add(segPoint(P, b.seg, b.a, 0.9), n, -0.3), rot(n, b.lean + wag(b.k + 2)), b.s, pen, true, b.seg * 3 + 1, b.k);
  }
  head(ctx, P, pen);
  for (const L of P.tlegs) trueLeg(ctx, P, L, pen, false);
  // --- the body: tone, then line ---
  const body = bodyPath(P);
  ctx.fillStyle = PAL.body;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  bodyTones(ctx, P);
  // the end plate: the yellow-green lower rear of the last segment
  {
    const t0: Pt = [P.nrm[0][1], -P.nrm[0][0]];
    const q = (a: number, b: number, back = 0): Pt => {
      const p = segPoint(P, 0, a, b);
      return [p[0] - t0[0] * back, p[1] - t0[1] * back];
    };
    ctx.fillStyle = PAL.plate;
    ctx.beginPath();
    through(ctx, [q(0, 0.55, 5), q(0.08, 0.36), q(0.42, -0.08), q(0.8, -0.5), q(1, -0.78), q(1, -1.8), q(0, -1.8, 5)], true);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PAL.plateShade;
    ctx.beginPath();
    through(ctx, [q(0, -0.25, 5), q(0.3, -0.6), q(0.7, -0.92), q(1, -1.08), q(1, -1.8), q(0, -1.8, 5)], true);
    ctx.closePath();
    ctx.fill();
    // its upper edge, a fine line
    ctx.fillStyle = PAL.inkSoft;
    ribbon(ctx, sample([q(0, 0.5, 2.6), q(0.08, 0.36), q(0.42, -0.08), q(0.8, -0.5), q(1, -0.76)], 3), (t) => lw(pen, 0.07, 0.18) * Math.sin(Math.PI * Math.max(0.12, t)));
  }
  creases(ctx, P, pen);
  ctx.restore();
  // the line under the belly: the drawing's weight is on the twig side
  ctx.fillStyle = PAL.ink;
  for (let i = 0; i < N; i++) {
    const pts = sample(
      [0, 0.25, 0.5, 0.75, 1].map((a) => segPoint(P, i, a, -1)),
      3,
    );
    ribbon(ctx, pts, (t) => lw(pen, 0.1 + 0.14 * Math.sin(Math.PI * t), 0.3 + 0.2 * Math.sin(Math.PI * t)));
  }
  // round the rear end and down the front of the first segment: a lighter line
  {
    const t0: Pt = [P.nrm[0][1], -P.nrm[0][0]];
    const d0 = segPoint(P, 0, 0, 1);
    const v0 = segPoint(P, 0, 0, -1);
    ctx.fillStyle = PAL.inkSoft;
    ribbon(ctx, sample([v0, [lerp(v0[0], d0[0], 0.3) - t0[0] * 2.5, lerp(v0[1], d0[1], 0.3) - t0[1] * 2.5], [lerp(v0[0], d0[0], 0.72) - t0[0] * 2.5, lerp(v0[1], d0[1], 0.72) - t0[1] * 2.5], d0], 3), (t) => lw(pen, 0.08, 0.2) * (1 - 0.6 * t));
    const dN = segPoint(P, N - 1, 1, 1);
    const vN = segPoint(P, N - 1, 1, -1);
    const tN: Pt = [P.nrm[N][1], -P.nrm[N][0]];
    ribbon(ctx, sample([dN, [lerp(dN[0], vN[0], 0.3) + tN[0] * 2.45, lerp(dN[1], vN[1], 0.3) + tN[1] * 2.45], [lerp(dN[0], vN[0], 0.72) + tN[0] * 2.1, lerp(dN[1], vN[1], 0.72) + tN[1] * 2.1], vN], 3), (t) => lw(pen, 0.08, 0.2) * (0.4 + 0.6 * t));
  }
  // along the lit back: a hair, thinnest over each crown
  ctx.fillStyle = PAL.hair;
  for (let i = 0; i < N; i++) {
    const pts = sample(
      [0, 0.2, 0.4, 0.6, 0.8, 1].map((a) => segPoint(P, i, a, 1)),
      3,
    );
    ribbon(ctx, pts, (t) => lw(pen, 0.05, 0.11 + 0.07 * Math.abs(Math.cos(Math.PI * t))));
  }
  // --- the near legs ---
  proleg(ctx, P, P.clasper, pen, false, true);
  for (const L of P.prolegs) proleg(ctx, P, L, pen, false);
  // --- the small things on the flank ---
  for (let i = 1; i < N; i++) {
    const sq = clamp01((P.squeeze[i] - 0.5) / 0.4); // pressed short, they crowd: a little smaller
    const s = lerp(0.82, 1, sq);
    const n = segNormal(P, i, 0.5);
    // by the legs of the thorax, small ones
    if (i >= 10) bead(ctx, surf(P, i, 0.34, -0.62), n, 0.6 * s, pen);
    // the middle row
    if (i <= 11) bead(ctx, surf(P, i, 0.5, -0.24), n, (i >= 10 ? 0.92 : 1.06) * s, pen);
    // the spiracle: a pale slot ringed with a fine line
    if ((i >= 2 && i <= 9) || i === 12) {
      const c = surf(P, i, 0.66, 0.13);
      oval(ctx, c, rot(n, -0.16), 1.15 * s, 0.5 * s);
      ctx.fillStyle = PAL.spiracle;
      ctx.fill();
      ctx.strokeStyle = PAL.ink;
      ctx.lineWidth = lw(pen, 0.07, 0.17) * 2;
      ctx.stroke();
    }
    // the upper row: white studs standing out from under the back, leaning to the tail
    if (i >= 2 && i <= 11) stud(ctx, surf(P, i, 0.52, 0.58), rot(n, KNOB_LEAN + 0.34 - 0.6 * FLICK * P.flick[i]), 1.1 * s, pen, true);
  }
  // the studs of the rear end, round the plate
  {
    const n0 = segNormal(P, 0, 0.3);
    stud(ctx, segPoint(P, 0, 0.12, 0.7), rot(n0, 1.15), 0.84, pen, true);
    stud(ctx, segPoint(P, 0, 0.0, 0.0), rot(n0, 1.7), 0.8, pen, true);
    stud(ctx, segPoint(P, 1, 0.4, 1), rot(segNormal(P, 1, 0.4), 0.5), 0.9, pen, true);
  }
  // --- along the back ---
  for (let i = 3; i <= 9; i++) {
    const n = segNormal(P, i, 0.5);
    dorsalKnob(ctx, add(segPoint(P, i, 0.5, 1), n, -0.3), rot(n, KNOB_LEAN - FLICK * P.flick[i]), lerp(1.1, 1.24, smooth((i - 3) / 4)), pen);
  }
  {
    // the one large knob of the eighth segment, dotted
    const n = segNormal(P, 2, 0.5);
    dorsalKnob(ctx, add(segPoint(P, 2, 0.5, 1), n, -0.3), rot(n, KNOB_LEAN + 0.3 - FLICK * P.flick[2]), 1.34, pen, true);
  }
  // the first thoracic segment's stud, seen end on
  bead(ctx, surf(P, 12, 0.46, 0.52), segNormal(P, 12, 0.46), 0.86, pen);
  for (const b of BIG) {
    if (b.far) continue;
    const n = segNormal(P, b.seg, b.a);
    bigKnob(ctx, add(segPoint(P, b.seg, b.a, 1), n, -0.4), rot(n, b.lean + wag(b.k)), b.s, pen, false, b.seg * 3, b.k);
  }
}

// ------------------------------------------------------------------------------------------------ leaves

export interface LeafSpec {
  /** the rib, base to tip, in the twig's frame */
  rib: Pt[];
  /** the share of the rib that is bare stalk before the blade */
  stalk: number;
  /** the blade's half-width at its widest */
  half: number;
  /** 0 a bud .. 1 open */
  grow: number;
  /** which side of the rib takes the light: 1 or -1 */
  lit: number;
  /** bites out of it: discs in the twig's frame */
  bites?: { c: Pt; r: number }[];
  /** eaten down to here: the share of the rib that is left (1 whole) */
  left?: number;
  /** an old chewed notch, brown-edged (the photograph's leaf): discs in the twig's frame */
  notch?: { c: Pt; r: number }[];
  seed: number;
}

interface LeafGeom {
  rib: Pt[];
  nrm: Pt[];
  t: number[];
  hw: number[];
}
function leafGeom(L: LeafSpec): LeafGeom {
  const g = smooth(L.grow);
  // the rib so far: it comes up out of the bud
  const full = sample(L.rib, 6);
  const upto = Math.max(2, Math.round((full.length - 1) * (0.12 + 0.88 * g)) + 1);
  const rib = full.slice(0, upto);
  const n = rib.length;
  const S = [0];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(rib[i][0] - rib[i - 1][0], rib[i][1] - rib[i - 1][1]));
  const total = S[n - 1] || 1;
  const open = smooth((L.grow - 0.2) / 0.8);
  const nrm: Pt[] = [];
  const t: number[] = [];
  const hw: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = rib[Math.max(0, i - 1)];
    const b = rib[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    nrm.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]);
    const tt = S[i] / total;
    t.push(tt);
    const u = clamp01((tt - L.stalk) / (1 - L.stalk));
    hw.push(L.half * lerp(0.16, 1, open) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.74)), 0.82));
  }
  return { rib, nrm, t, hw };
}

function leafBody(ctx: Ctx, L: LeafSpec, G: LeafGeom, pen: Pen) {
  const n = G.rib.length;
  const i0 = G.t.findIndex((t) => t >= L.stalk);
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = Math.max(0, i0 - 1); i < n; i++) {
    // the blade's edges are not quite even, nor quite alike
    const wl = G.hw[i] * (1 + 0.06 * Math.sin(i * 0.9 + L.seed));
    const wr = G.hw[i] * (1 + 0.06 * Math.sin(i * 0.7 + L.seed * 2.3));
    left.push([G.rib[i][0] + G.nrm[i][0] * wl, G.rib[i][1] + G.nrm[i][1] * wl]);
    right.push([G.rib[i][0] - G.nrm[i][0] * wr, G.rib[i][1] - G.nrm[i][1] * wr]);
  }
  const ribB = G.rib.slice(Math.max(0, i0 - 1));
  // two flat greens, parted at the rib
  ctx.fillStyle = L.lit > 0 ? PAL.leafLit : PAL.leaf;
  ctx.beginPath();
  through(ctx, left, true);
  through(ctx, ribB.slice().reverse(), false);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = L.lit > 0 ? PAL.leaf : PAL.leafLit;
  ctx.beginPath();
  through(ctx, right, true);
  through(ctx, ribB.slice().reverse(), false);
  ctx.closePath();
  ctx.fill();
  // the veins: hairs off the rib toward the tip
  ctx.fillStyle = PAL.leafDark;
  const m = ribB.length;
  for (let k = 1; k <= 5; k++) {
    const i = Math.min(m - 2, Math.round((k / 6.2) * (m - 1)));
    const gi = i + Math.max(0, i0 - 1);
    const j = Math.min(m - 1, i + Math.max(2, Math.round(m * 0.13)));
    for (const sgn of [1, -1]) {
      const e = sgn > 0 ? left[j] : right[j];
      const o = ribB[i];
      const tip: Pt = [lerp(o[0], e[0], 0.8), lerp(o[1], e[1], 0.8)];
      const mid: Pt = [lerp(o[0], tip[0], 0.5) + G.nrm[gi][0] * sgn * 0.3, lerp(o[1], tip[1], 0.5) + G.nrm[gi][1] * sgn * 0.3];
      ribbon(ctx, [o, mid, tip], (t) => lw(pen, 0.05, 0.13) * (1 - 0.7 * t));
    }
  }
  // the pale rib
  ctx.fillStyle = PAL.leafRib;
  ribbon(ctx, ribB, (t) => lerp(0.3, 0.06, t) + 0.04);
  // its line: firm along the shaded edge, a hair along the lit one
  ctx.fillStyle = PAL.leafInk;
  ribbon(ctx, L.lit > 0 ? right : left, (t) => lw(pen, 0.09, 0.22) * (0.3 + 0.7 * Math.sin(Math.PI * t)));
  ctx.fillStyle = PAL.leafDark;
  ribbon(ctx, L.lit > 0 ? left : right, () => lw(pen, 0.04, 0.11));
}
function leafStalk(ctx: Ctx, G: LeafGeom, pen: Pen, upTo: number) {
  const pts = G.rib.filter((_, i) => G.t[i] <= upTo + 1e-6);
  if (pts.length < 2) return;
  const o = lw(pen, 0.09, 0.2);
  ctx.fillStyle = PAL.leafInk;
  ribbon(
    ctx,
    pts.map((q) => [q[0] - o * 0.7, q[1] - o * 0.7] as Pt),
    (t) => lerp(0.56, 0.32, t),
  );
  ctx.fillStyle = PAL.stalk;
  ribbon(ctx, pts, (t) => lerp(0.56, 0.32, t));
}

let scratch: HTMLCanvasElement | null = null;
/** A leaf, whole or bitten. Bitten leaves are composed on a small canvas of their own, so a bite is a clean hole. */
export function drawLeaf(ctx: Ctx, L: LeafSpec, pen: Pen) {
  const G = leafGeom(L);
  const left = L.left ?? 1;
  const cut = (L.bites && L.bites.length > 0) || left < 1 || (L.notch && L.notch.length > 0);
  if (left <= L.stalk + 0.01) {
    leafStalk(ctx, G, pen, Math.max(0.08, left));
    return;
  }
  if (!cut) {
    leafStalk(ctx, G, pen, L.stalk + 0.04);
    leafBody(ctx, L, G, pen);
    return;
  }
  // its box on the canvas, in device pixels
  const M = ctx.getTransform();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < G.rib.length; i++) {
    const r = G.hw[i] + 1.5;
    for (const [dx, dy] of [
      [-r, -r],
      [r, -r],
      [-r, r],
      [r, r],
    ]) {
      const X = M.a * (G.rib[i][0] + dx) + M.c * (G.rib[i][1] + dy) + M.e;
      const Y = M.b * (G.rib[i][0] + dx) + M.d * (G.rib[i][1] + dy) + M.f;
      x0 = Math.min(x0, X);
      x1 = Math.max(x1, X);
      y0 = Math.min(y0, Y);
      y1 = Math.max(y1, Y);
    }
  }
  x0 = Math.floor(x0) - 2;
  y0 = Math.floor(y0) - 2;
  const w = Math.ceil(x1) + 2 - x0;
  const h = Math.ceil(y1) + 2 - y0;
  if (!(w > 0 && h > 0)) return;
  scratch ??= document.createElement('canvas');
  if (scratch.width < w || scratch.height < h) {
    scratch.width = Math.max(scratch.width, w);
    scratch.height = Math.max(scratch.height, h);
  }
  const g = scratch.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, scratch.width, scratch.height);
  g.setTransform(M.a, M.b, M.c, M.d, M.e - x0, M.f - y0);
  leafBody(g, L, G, pen);
  if (L.notch) {
    // an old wound: tan, then brown, at the bitten edge
    g.globalCompositeOperation = 'source-atop';
    for (const [grow, col] of [
      [1.9, PAL.chewYellow],
      [1.25, PAL.chewBrown],
      [0.34, PAL.chewTan],
    ] as const) {
      g.fillStyle = col;
      g.beginPath();
      for (const b of L.notch) {
        g.moveTo(b.c[0] + b.r + grow, b.c[1]);
        g.arc(b.c[0], b.c[1], b.r + grow, 0, TAU);
      }
      g.fill();
    }
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    for (const b of L.notch) {
      g.moveTo(b.c[0] + b.r, b.c[1]);
      g.arc(b.c[0], b.c[1], b.r, 0, TAU);
    }
    g.fill();
  }
  if (left < 1) {
    // everything beyond the last bite is gone
    const n = G.rib.length;
    const i = Math.max(1, G.t.findIndex((t) => t >= left));
    const far = G.rib.slice(i - 1);
    if (far.length >= 2) {
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      const wide = L.half + 3;
      for (let k = 0; k < far.length; k++) {
        const gi = Math.min(n - 1, i - 1 + k);
        const p: Pt = [far[k][0] + G.nrm[gi][0] * wide, far[k][1] + G.nrm[gi][1] * wide];
        if (k === 0) g.moveTo(p[0], p[1]);
        else g.lineTo(p[0], p[1]);
      }
      const tipN = G.nrm[n - 1];
      const tipT: Pt = [tipN[1], -tipN[0]];
      g.lineTo(far[far.length - 1][0] + tipN[0] * wide + tipT[0] * 4, far[far.length - 1][1] + tipN[1] * wide + tipT[1] * 4);
      g.lineTo(far[far.length - 1][0] - tipN[0] * wide + tipT[0] * 4, far[far.length - 1][1] - tipN[1] * wide + tipT[1] * 4);
      for (let k = far.length - 1; k >= 0; k--) {
        const gi = Math.min(n - 1, i - 1 + k);
        g.lineTo(far[k][0] - G.nrm[gi][0] * wide, far[k][1] - G.nrm[gi][1] * wide);
      }
      g.closePath();
      g.fill();
    }
  }
  if (L.bites && L.bites.length) {
    for (const b of L.bites) {
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.arc(b.c[0], b.c[1], b.r, 0, TAU);
      g.fill();
      // the fresh edge, inked where leaf is left beside it
      g.globalCompositeOperation = 'source-atop';
      g.strokeStyle = PAL.leafInk;
      g.lineWidth = lw(pen, 0.1, 0.24) * 2;
      g.beginPath();
      g.arc(b.c[0], b.c[1], b.r, 0, TAU);
      g.stroke();
    }
  }
  g.globalCompositeOperation = 'source-over';
  // the stalk goes under the blade, on the main canvas
  leafStalk(ctx, G, pen, L.stalk + 0.04);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(scratch, 0, 0, w, h, x0, y0, w, h);
  ctx.restore();
}
/** The box of a leaf at full size, in the twig's frame. */
export function leafBox(L: LeafSpec): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of L.rib) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  }
  const m = L.half + 2.5;
  return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
}

// ------------------------------------------------------------------------------------------------ the twig

export interface Scene {
  /** the twig's length across the strip, in units */
  len: number;
  /** room above and below the twig's top edge, in units, at the entering end and the leaving end */
  above: [number, number];
  below: [number, number];
}
/** The twig's thickness at x: a little stouter where he comes in, with a swelling at each node. */
export function twigThick(S: Scene, x: number): number {
  const f = clamp01(x / S.len);
  let t = lerp(5.5, 4.5, f);
  for (const node of NODES) {
    const d = (x - node * S.len) / 3.2;
    t += 0.7 * Math.exp(-d * d);
  }
  return t;
}
/** Where the side shoots leave the twig, as shares of its length from the end he enters at. */
const NODES = [0.13, 0.365, 0.71];

/** The static scene: the twig edge to edge, its side shoots and their leaves, the old chewed leaf. */
export function drawScene(ctx: Ctx, S: Scene, pen: Pen) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const x0 = -8;
  const x1 = S.len + 8;
  const step = 3;
  const top: Pt[] = [];
  const bot: Pt[] = [];
  for (let x = x0; x <= x1 + 0.01; x += step) {
    top.push([x, 0.18 * Math.sin(x * 0.11) * Math.sin(x * 0.037)]);
    bot.push([x, -twigThick(S, x) + 0.3 * Math.sin(x * 0.083 + 1)]);
  }
  // --- a shoot rising behind the twig near the end he comes in at, with two leaves ---
  const nA = NODES[0] * S.len;
  const roomA = lerp(S.above[0], S.above[1], NODES[0]);
  const reach = Math.min(1, (roomA - 5) / 44);
  const shootA: Pt[] = [
    [nA - 1.5, -2],
    [nA + 3 * reach, 5 * reach],
    [nA + 9 * reach, 13 * reach],
    [nA + 17 * reach, 20.5 * reach],
  ];
  const leafA1: LeafSpec = {
    rib: [shootA[3], [nA + 23 * reach, 25.5 * reach], [nA + 31 * reach, 31 * reach], [nA + 40 * reach, 33.5 * reach], [nA + 48 * reach, 33 * reach]],
    stalk: 0.1,
    half: 4.6 * reach,
    grow: 1,
    lit: 1,
    seed: 3,
  };
  const leafA2: LeafSpec = {
    rib: [shootA[2], [nA + 7 * reach, 19 * reach], [nA + 3.5 * reach, 26.5 * reach], [nA - 2.5 * reach, 33 * reach], [nA - 9 * reach, 37.5 * reach]],
    stalk: 0.12,
    half: 4.2 * reach,
    grow: 1,
    lit: -1,
    seed: 5,
  };
  drawLeaf(ctx, leafA2, pen);
  shoot(ctx, shootA, 1.5, 0.75, pen);
  drawLeaf(ctx, leafA1, pen);

  // --- the twig ---
  const body = new Path2D();
  through(body, top, true);
  through(body, bot.slice().reverse(), false);
  body.closePath();
  ctx.fillStyle = PAL.twig;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  // a paler top edge and a dark underside: two flat bands with uneven edges
  ctx.fillStyle = PAL.twigLit;
  ctx.beginPath();
  ctx.moveTo(x0, 2);
  for (let x = x0; x <= x1; x += step) ctx.lineTo(x, -0.8 - 0.3 * Math.sin(x * 0.31) * Math.sin(x * 0.07) - 0.22 * hash(Math.round(x)));
  ctx.lineTo(x1, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAL.twigDark;
  ctx.beginPath();
  ctx.moveTo(x0, -12);
  for (let x = x0; x <= x1; x += step) ctx.lineTo(x, -twigThick(S, x) + 1.9 + 0.4 * Math.sin(x * 0.23 + 2) * Math.sin(x * 0.05) + 0.25 * hash(Math.round(x) + 7));
  ctx.lineTo(x1, -12);
  ctx.closePath();
  ctx.fill();
  // the bark's grain: a fine stipple, pale where the light is and dark underneath (six fills: two inks at three
  // strengths, every speck of one kind in one path)
  const count = Math.round((x1 - x0) * 18);
  const dot = Math.max(0.5 * pen.px, 0.08);
  const specks: Path2D[] = [];
  for (let kind = 0; kind < 6; kind++) specks.push(new Path2D());
  for (let k = 0; k < count; k++) {
    const x = hash(k * 1.31 + 2) * (x1 - x0) + x0;
    const v = hash(k * 2.17 + 5);
    const pale = hash(k * 3.7) > 0.22 + 0.62 * v;
    const sz = dot * (0.7 + 0.8 * hash(k * 9.3));
    specks[(pale ? 0 : 3) + Math.min(2, Math.floor(hash(k * 5.1) * 3))].rect(x, -0.1 - v * (twigThick(S, x) - 0.3), sz, sz);
  }
  for (let kind = 0; kind < 6; kind++) {
    ctx.fillStyle = kind < 3 ? PAL.twigSpeck : PAL.twigInk;
    ctx.globalAlpha = (kind < 3 ? 0.36 : 0.32) + 0.14 * (kind % 3);
    ctx.fill(specks[kind]);
  }
  ctx.globalAlpha = 1;
  // the nodes: a ring's shadow where a shoot leaves
  ctx.fillStyle = PAL.twigInk;
  for (const node of NODES) {
    const x = node * S.len;
    const th = twigThick(S, x);
    ribbon(ctx, sample([[x - 0.4, -0.2], [x + 0.5, -th * 0.5], [x - 0.3, -th + 0.2]], 4), (t) => lw(pen, 0.1, 0.22) * Math.sin(Math.PI * Math.max(0.12, t)));
  }
  ctx.restore();
  // its line: a hair along the lit top, firm underneath
  ctx.fillStyle = PAL.twigInk;
  ribbon(ctx, bot, (t) => lw(pen, 0.15 + 0.05 * Math.sin(t * 40), 0.34));
  ctx.fillStyle = PAL.twigDark;
  ribbon(ctx, top, () => lw(pen, 0.045, 0.11));
  // a thorn or two, as on the twig in the photograph
  for (const [f, up] of [
    [0.255, 1],
    [0.57, 1],
    [0.86, -1],
  ] as const) {
    const x = f * S.len;
    const y = up > 0 ? 0 : -twigThick(S, x);
    ctx.fillStyle = up > 0 ? PAL.twigDark : PAL.twigInk;
    ctx.beginPath();
    ctx.moveTo(x - 0.8, y - 0.1 * up);
    ctx.quadraticCurveTo(x + 0.1, y + 1.0 * up, x + 1.2, y + 1.55 * up);
    ctx.quadraticCurveTo(x + 0.6, y + 0.4 * up, x + 0.7, y - 0.1 * up);
    ctx.closePath();
    ctx.fill();
  }

  // --- under the twig, a short shoot and the old leaf with its chewed notch, as in the photograph ---
  const nB = NODES[1] * S.len;
  const thB = twigThick(S, nB);
  const roomB = lerp(S.below[0], S.below[1], NODES[1]) - thB;
  const kB = clamp01((roomB - 1.2) / 12.6);
  if (kB > 0.35) {
    const at = (x: number, y: number): Pt => [nB + x * kB, -thB - y * kB];
    const shootB: Pt[] = [[nB - 1, -thB + 1.2], at(1.4, 1.5), at(4.4, 3.0)];
    const leafB: LeafSpec = {
      rib: [shootB[2], at(12, 5.6), at(21, 7.2), at(30, 7.6), at(38, 6.4)],
      stalk: 0.07,
      half: 4.5 * kB,
      grow: 1,
      lit: 1,
      seed: 9,
      // the old bites out of its lower edge, toward the tip: three mouthfuls and the nibbles between them
      notch: [
        { c: at(27.2, 12.1), r: 2.7 * kB },
        { c: at(30.8, 11.6), r: 2.2 * kB },
        { c: at(24.0, 12.3), r: 1.9 * kB },
        { c: at(29.2, 9.3), r: 0.75 * kB },
        { c: at(25.6, 9.9), r: 0.6 * kB },
        { c: at(32.6, 9.9), r: 0.65 * kB },
        { c: at(22.3, 10.7), r: 0.5 * kB },
      ],
    };
    shoot(ctx, shootB, 1.3, 0.7, pen);
    drawLeaf(ctx, leafB, pen);
  }

  // --- further along, a small leaf on top, behind where he walks ---
  const nC = NODES[2] * S.len;
  const roomC = lerp(S.above[0], S.above[1], NODES[2]);
  const kC = Math.min(1, (roomC - 4) / 30);
  if (kC > 0.5) {
    const leafC: LeafSpec = {
      rib: [
        [nC, -0.6],
        [nC + 2.5 * kC, 3.5 * kC],
        [nC + 8 * kC, 9.5 * kC],
        [nC + 15.5 * kC, 13.5 * kC],
        [nC + 23 * kC, 15 * kC],
      ],
      stalk: 0.16,
      half: 3.6 * kC,
      grow: 1,
      lit: 1,
      seed: 13,
    };
    drawLeaf(ctx, leafC, pen);
  }
}
/** A side shoot: a tapered stem in the twig's browns, its line underneath. */
function shoot(ctx: Ctx, pts: Pt[], w0: number, w1: number, pen: Pen) {
  const s = sample(pts, 6);
  const o = lw(pen, 0.1, 0.22);
  ctx.fillStyle = PAL.twigInk;
  ribbon(
    ctx,
    s.map((q) => [q[0] - o * 0.6, q[1] - o * 0.8] as Pt),
    (t) => lerp(w0, w1, t) * 0.5,
  );
  ctx.fillStyle = PAL.twig;
  ribbon(ctx, s, (t) => lerp(w0, w1, t) * 0.5);
  ctx.fillStyle = PAL.twigLit;
  ribbon(
    ctx,
    s.map((q, i) => [q[0] + 0.1 * lerp(w0, w1, i / (s.length - 1)), q[1] + 0.16 * lerp(w0, w1, i / (s.length - 1))] as Pt),
    (t) => lerp(w0, w1, t) * 0.18,
  );
}
