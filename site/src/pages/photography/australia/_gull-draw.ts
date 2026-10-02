// The silver gull's body and its drawing (used by _gull.ts), in the hand of Abisko's sled team (the same brush and
// paper tooth, _team/ink.ts): an ink contour heavier on the shadow side and broken where it faces the light, flat
// washes inside it, the paper's grain knocked out of the ink.
//
// Modelled on Untitled-29 (the gull in its hollow at Gibson Steps beach, 1:47 pm): a white head and breast, pale
// blue-grey wings with black tips and white spots on the black, a red bill, red legs, a pale eye with a red ring.
// Sizes are a silver gull's, in centimetres (about 16 in long, a 37 in span).
//
// The figure is a small 3D rig seen from slightly above (16°), drawn orthographically, so it can turn on the spot
// through every angle instead of flipping: the body, neck and head are strings of ellipsoid beads whose projected
// outlines merge into one silhouette (contour under, fills over, so only the outer edge is inked); the wings are
// planforms that fold along the body and open into flight; the legs are two bones each with webbed feet planted on
// the ground.
import { type Pt, TAU, clamp01, contour, lerp, smooth, smoothPath, spline } from '../abisko/_team/ink';

export type V3 = [number, number, number];

export interface WingPose {
  /** 0 folded along the body .. 1 open in flight */
  spread: number;
  /** the wing's angle above the horizontal when open (rad) */
  dihedral: number;
  /** the hand's bend at the wrist, relative to the arm (rad, + up) */
  hand: number;
  /** a stretch: the wing reaching down and back beside the tail (0..1) */
  stretch: number;
  /** the hand swept back from the wrist (rad-ish, 0..1.2): the upstroke, wrist leading */
  sweep?: number;
}
export interface FootPose {
  /** world, cm: x along the strip, y up, z toward the viewer */
  p: V3;
  yaw: number;
  /** 0 flat and spread .. 1 toes folded together, hanging */
  curl: number;
}
export interface GullPose {
  x: number;
  z: number;
  yaw: number;
  /** the body's centre above the ground, cm */
  bodyY: number;
  pitch: number;
  roll: number;
  /** 0 hunched .. 1 stretched up */
  neck: number;
  /** the long call: the neck thrown forward and down (0..1), then up */
  neckFwd: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  bill: number;
  blink: number;
  wings: [WingPose, WingPose]; // the bird's left, right
  feet: [FootPose, FootPose]; // left, right
  /** 0 standing on its legs .. 1 legs tucked (sitting or flying) */
  tuck: number;
  /** the hollow it sits in: 0 none .. 1 sat deep (the sand's lip drawn in front) */
  hollow: number;
  /** the preen: head turned back into the wing's coverts (0..1) */
  preen: number;
  tail: number;
}

export interface View {
  /** px per cm */
  S: number;
  /** screen x of world x = 0 */
  ox: number;
  /** screen y of the ground at z = 0 */
  gy: number;
  /** the camera's pitch down (rad) */
  alpha: number;
  dpr: number;
  /** where the silhouette's tracing grid is anchored, in this canvas's px (default 0, 0). The flight layer anchors it
   *  where the strip canvas's origin is on the screen, so the bird is traced identically on both at the hand-off. */
  gridX?: number;
  gridY?: number;
}

const INK = 'rgba(24,27,34,0.92)';
const WHITE_TOP = [252, 251, 248];
const WHITE_MID = [238, 240, 242];
const WHITE_LOW = [196, 205, 216];
const WING = [182, 194, 204];
const WING_LIGHT = [208, 216, 224];
const WING_SHADE = [146, 160, 176];
const BLACK = 'rgba(28,30,36,0.96)';
const RED = [212, 58, 44];
const RED_DARK = [140, 34, 30];
const LEG = [205, 70, 56];
const rgb = (c: number[], a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// ---- small vector helpers ----
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** Rotate v about the unit axis k by angle t (Rodrigues). */
function rot(v: V3, k: V3, t: number): V3 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const kv = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
}
/** A frame: forward, up, left (unit vectors, world). */
interface Frame {
  F: V3;
  U: V3;
  L: V3;
}
const yawV = (v: V3, t: number): V3 => [v[0] * Math.cos(t) - v[2] * Math.sin(t), v[1], v[0] * Math.sin(t) + v[2] * Math.cos(t)];
function bodyFrame(yaw: number, pitch: number, roll: number): Frame {
  let F: V3 = [1, 0, 0];
  let U: V3 = [0, 1, 0];
  let L: V3 = [0, 0, -1];
  // roll about F, pitch about L, yaw about world up
  const U1 = add(mul(U, Math.cos(roll)), mul(L, Math.sin(roll)));
  const L1 = sub(mul(L, Math.cos(roll)), mul(U, Math.sin(roll)));
  const F2 = add(mul(F, Math.cos(pitch)), mul(U1, Math.sin(pitch)));
  const U2 = sub(mul(U1, Math.cos(pitch)), mul(F, Math.sin(pitch)));
  F = yawV(F2, yaw);
  U = yawV(U2, yaw);
  L = yawV(L1, yaw);
  return { F, U, L };
}
const at = (o: V3, fr: Frame, a: number, b: number, c: number): V3 => add(o, add(mul(fr.F, a), add(mul(fr.U, b), mul(fr.L, c))));

// ---- projection ----
export function project(v: View, p: V3): Pt {
  return [v.ox + p[0] * v.S, v.gy - (p[1] * Math.cos(v.alpha) - p[2] * Math.sin(v.alpha)) * v.S];
}
/** Toward the viewer (larger is nearer). */
export const depth = (v: View, p: V3) => p[2] * Math.cos(v.alpha) + p[1] * Math.sin(v.alpha);
const projVec = (v: View, d: V3): Pt => [d[0] * v.S, -(d[1] * Math.cos(v.alpha) - d[2] * Math.sin(v.alpha)) * v.S];

/** A bead: an ellipsoid with three semi-axis vectors. Its outline on screen is the ellipse M Mᵀ. */
interface Bead {
  c: V3;
  ax: [V3, V3, V3];
}
interface Ell {
  x: number;
  y: number;
  r1: number;
  r2: number;
  a: number;
}
function beadEllipse(v: View, b: Bead): Ell {
  const [cx, cy] = project(v, b.c);
  const m = b.ax.map((a) => projVec(v, a));
  // C = M Mᵀ
  let c11 = 0;
  let c12 = 0;
  let c22 = 0;
  for (const [x, y] of m) {
    c11 += x * x;
    c12 += x * y;
    c22 += y * y;
  }
  const tr = c11 + c22;
  const det = c11 * c22 - c12 * c12;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(0, tr / 2 - disc);
  const a = Math.abs(c12) < 1e-9 ? (c11 >= c22 ? 0 : Math.PI / 2) : Math.atan2(l1 - c11, c12);
  return { x: cx, y: cy, r1: Math.sqrt(l1), r2: Math.sqrt(l2), a };
}

// ---- the body's stations, cm from the body's centre along its axis: [a, centre height, half-height, half-width] ----
const BODY: [number, number, number, number][] = [
  [10.4, 1.4, 2.2, 2.0],
  [9.2, 0.9, 4.8, 4.0],
  [7.0, 0.4, 6.4, 5.4],
  [4.0, 0.0, 7.0, 6.0],
  [0.5, -0.2, 6.9, 6.0],
  [-3.0, 0.1, 6.1, 5.4],
  [-6.5, 0.8, 4.6, 4.2],
  [-9.5, 1.5, 3.0, 3.0],
  [-12.0, 2.0, 1.8, 2.0],
  [-13.4, 2.2, 1.0, 1.3],
];
function bodyAt(a: number): [number, number, number] {
  for (let i = 1; i < BODY.length; i++) {
    const p = BODY[i - 1];
    const q = BODY[i];
    if (a <= p[0] && a >= q[0]) {
      const k = smooth((p[0] - a) / (p[0] - q[0]));
      return [lerp(p[1], q[1], k), lerp(p[2], q[2], k), lerp(p[3], q[3], k)];
    }
  }
  return [0, 0.5, 0.5];
}
/** The head's stations along its own axis (cm from the head's centre): [a, centre height, half-height, half-width]. */
const HEAD_K = 1.16; // the photograph's bird: a large rounded head
const HEAD: [number, number, number, number][] = [
  [-3.9, 0.1, 2.4, 2.4],
  [-3.2, 0.15, 3.3, 3.0],
  [-2.4, 0.2, 3.9, 3.5],
  [-1.4, 0.3, 4.25, 3.75],
  [-0.2, 0.3, 4.3, 3.8],
  [1.0, 0.25, 4.0, 3.5],
  [2.0, 0.1, 3.4, 3.0],
  [2.9, -0.15, 2.5, 2.3],
  [3.6, -0.35, 1.7, 1.6],
];

export interface Drawn {
  /** the bird's outline on screen, for the pointer and the keyboard ring (css px) */
  box: { x0: number; y0: number; x1: number; y1: number };
}

/** Geometry for one wing (side +1 the bird's left, −1 its right): its outline and its black tip, in world space. */
function wingGeom(o: V3, fr: Frame, w: WingPose, side: number) {
  const sp = clamp01(w.spread);
  const lat = mul(fr.L, side);
  const back = mul(fr.F, -1);
  // the folded frame: the span along the body, a little down and in toward the tips; the chord downward
  const e1f = norm(add(add(mul(back, 1), mul(fr.U, 0.11)), mul(lat, -0.1)));
  const e2f = norm(add(mul(fr.U, -1), mul(back, 0.12)));
  // the open frame: the span out to the side at the dihedral, the chord backward
  const e1o = norm(add(mul(lat, Math.cos(w.dihedral)), mul(fr.U, Math.sin(w.dihedral))));
  const e2o = back;
  // the stretch: the wing reaching down and back beside the tail
  const e1s = norm(add(add(mul(back, 0.9), mul(fr.U, -0.45)), mul(lat, 0.3)));
  const e2s = norm(add(mul(fr.U, -0.55), mul(back, -0.45)));
  const k = smooth(sp);
  let e1 = norm(mix3(e1f, e1o, k));
  let e2 = mix3(e2f, e2o, k);
  if (w.stretch > 0) {
    e1 = norm(mix3(e1, e1s, w.stretch));
    e2 = mix3(e2, e2s, w.stretch);
  }
  // orthogonalise the chord against the span
  e2 = norm(sub(e2, mul(e1, dot(e2, e1))));
  const ko = Math.max(k, w.stretch * 0.22); // a stretched wing is slim: opened only a little, reaching back
  const spanL = lerp(27.5, 45, Math.max(k, w.stretch * 0.35));
  const chordK = 1 - 0.32 * w.stretch;
  // the root: at the shoulder, on the body's side
  const root = at(o, fr, lerp(6.0, 3.2, k), lerp(4.6, 4.4, k), side * lerp(5.3, 2.6, k));
  // the hand bends at the wrist about the chord axis
  const wristS = 0.44;
  const hand = w.hand * k;
  let e1h = norm(rot(e1, e2, -side * hand * (dot(e1, lat) >= 0 ? 1 : -1)));
  // a gull's hand sweeps back from the wrist in flight, more on the upstroke (wrist leading, primaries trailing)
  e1h = norm(add(e1h, mul(back, 0.42 * k + (w.sweep ?? 0) * k)));
  // planform: leading and trailing edges (u, cm back from the leading line) along the span s (0..1)
  const S0 = [0, 0.2, 0.42, 0.52, 0.66, 0.8, 0.92, 1];
  // folded: a long tapering blade with a pointed tip; open: the arm's broad chord, the wrist forward, the hand
  const LEf = [0.6, -0.2, -0.4, -0.35, -0.2, 0.3, 0.7, 1.1];
  const TEf = [5.6, 7.4, 6.8, 6.2, 5.2, 3.6, 2.4, 1.4];
  // open: a broad arm, the wrist's bump on the leading edge, a narrow hand tapering to a pointed tip, the trailing
  // edge a little concave along the hand
  const LEo = [0, -0.7, -1.9, -1.7, -0.6, 1.0, 2.7, 4.3];
  const TEo = [11, 10.6, 9.6, 8.1, 6.9, 5.7, 4.8, 4.4];
  const LE = LEf.map((x, i) => lerp(x, LEo[i], ko));
  const TE = TEf.map((x, i) => lerp(x, TEo[i], ko));
  const P = (s: number, u: number): V3 => {
    const sa = Math.min(s, wristS);
    let p = add(root, mul(e1, sa * spanL));
    if (s > wristS) p = add(p, mul(e1h, (s - wristS) * spanL));
    return add(p, mul(e2, u * chordK));
  };
  const lead: V3[] = [];
  const trail: V3[] = [];
  for (let i = 0; i < S0.length; i++) {
    lead.push(P(S0[i], LE[i]));
    trail.push(P(S0[i], TE[i]));
  }
  // the root's trailing edge tucks under the body
  const outline = [...lead, ...trail.reverse()];
  // the black tip: everything beyond s = 0.66; and two white spots on it
  const tipLead: V3[] = [];
  const tipTrail: V3[] = [];
  for (let i = 0; i <= 6; i++) {
    const s = 0.7 + (i / 6) * 0.3;
    const j = S0.findIndex((x) => x >= s);
    const j0 = Math.max(1, j);
    const kk = (s - S0[j0 - 1]) / (S0[j0] - S0[j0 - 1]);
    tipLead.push(P(s, lerp(LE[j0 - 1], LE[j0], kk) - 0.2));
    tipTrail.push(P(s, lerp(TE[j0 - 1], TE[j0], kk) + 0.2));
  }
  const tip = [...tipLead, ...tipTrail.reverse()];
  // the mirror: a white spot on the outer primary near its tip; and a small white tip
  const spots = [P(0.88, lerp(LE[4], TE[4], 0.55)), P(0.985, lerp(LE[6], TE[6], 0.5))];
  // a pale band along the secondaries' trailing edge (the white crescent of the folded tertials)
  const band: V3[] = [];
  for (let i = 0; i <= 5; i++) band.push(P(0.05 + i * 0.11, lerp(TE[0], TE[3], i / 5) - 1.3));
  // the upper surface's normal (the left wing's e1 × e2 points up; the right wing's down)
  const normal = mul(norm(cross(e1, e2)), side);
  return { outline, tip, spots, band, root, normal, e1, k };
}

/** Draw the gull. Returns its box. `paper` is the ground colour (for the sand lip of the hollow). */
export function drawGull(ctx: CanvasRenderingContext2D, v: View, P: GullPose, paper: number[], seed: number): Drawn {
  const fr = bodyFrame(P.yaw, P.pitch, P.roll);
  const O: V3 = [P.x, P.bodyY, P.z];
  const S = v.S;
  const lw = Math.max(0.9, 0.44 * S); // the contour's weight, px
  const xs: number[] = [];
  const ys: number[] = [];
  const pushBox = (e: Ell) => {
    const r = Math.max(e.r1, e.r2);
    xs.push(e.x - r, e.x + r);
    ys.push(e.y - r, e.y + r);
  };

  // ---- beads: body, neck, head ----
  const body: Bead[] = [];
  for (let a = 10.4; a >= -13.4; a -= 0.45) {
    const [bc, h, w] = bodyAt(a);
    const ah = Math.min(3.4, Math.max(0.8, Math.min(h, w) * 0.9));
    body.push({ c: at(O, fr, a, bc, 0), ax: [mul(fr.F, ah), mul(fr.U, h), mul(fr.L, w)] });
  }
  // the neck: from the shoulders to under the head, a curve bent by the stretch and the call
  const nk = clamp01(P.neck);
  const nf = clamp01(P.neckFwd);
  const base = at(O, fr, 6.4, 2.6, 0);
  let headC = at(O, fr, lerp(8.9, 10.4, nk), lerp(9.4, 14.2, nk), 0);
  headC = mix3(headC, at(O, fr, 15.5, 4.0, 0), nf);
  // the preen: the head swings back over the near shoulder into the coverts
  const preenSide = 1; // over its left shoulder (toward its wing nearest the viewer when facing left)
  if (P.preen > 0) headC = mix3(headC, at(O, fr, -1.5, 6.2, preenSide * 4.2), smooth(P.preen));
  const ctrl = mix3(add(base, mul(fr.U, 3.5)), at(O, fr, 12, 6, 0), nf * 0.7);
  const neck: Bead[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const p = add(add(mul(base, (1 - t) * (1 - t)), mul(ctrl, 2 * t * (1 - t))), mul(headC, t * t));
    // sunk into its shoulders (sitting, as in the photograph) the neck's feathers fluff out
    const r = lerp(4.8, 3.5, t) * lerp(1.12, 0.88, nk);
    neck.push({ c: p, ax: [mul(fr.F, r), mul(fr.U, r), mul(fr.L, r * 0.92)] });
  }
  // the head's frame: the body's, turned by the head's yaw and pitch
  let hF = fr.F;
  let hU = fr.U;
  let hL = fr.L;
  {
    const yaw = P.headYaw + (P.preen > 0 ? smooth(P.preen) * 2.6 : 0);
    hF = rot(hF, fr.U, yaw);
    hL = rot(hL, fr.U, yaw);
    const pitch = P.headPitch - nf * 0.35 + (P.preen > 0 ? -0.5 * smooth(P.preen) : 0);
    hF = rot(hF, hL, -pitch);
    hU = rot(hU, hL, -pitch);
    hU = rot(hU, hF, P.headRoll);
    hL = rot(hL, hF, P.headRoll);
  }
  const hfr: Frame = { F: hF, U: hU, L: hL };
  const head: Bead[] = [];
  for (let i = 0; i < HEAD.length - 1; i++) {
    const p = HEAD[i];
    const q = HEAD[i + 1];
    const n = Math.max(1, Math.round((q[0] - p[0]) / 0.3));
    for (let j = 0; j < n + (i === HEAD.length - 2 ? 1 : 0); j++) {
      const k = j / n;
      const a = lerp(p[0], q[0], k);
      const fluff = 1 + 0.1 * (1 - nk) * (1 - nf);
      const h = lerp(p[2], q[2], k) * fluff;
      const w = lerp(p[3], q[3], k) * fluff;
      head.push({ c: at(headC, hfr, (a + 0.4) * HEAD_K, lerp(p[1], q[1], k) * HEAD_K, 0), ax: [mul(hF, Math.min(2.8, Math.max(0.6, h * 0.55 * HEAD_K))), mul(hU, h * HEAD_K), mul(hL, w * HEAD_K)] });
    }
  }

  // ---- legs (hidden when tucked) ----
  const legs = [1, -1].map((side, i) => {
    const hip = at(O, fr, -0.6, -4.6, side * 2.1);
    const foot = P.feet[i];
    const ankle = add(foot.p, [0, 0.55, 0]);
    // two bones in the plane of the hip, the ankle and the body's forward; the joint bends backward
    const l1 = 5.4;
    const l2 = 4.8;
    const d = sub(ankle, hip);
    const dist = Math.min(l1 + l2 - 0.05, Math.max(Math.abs(l1 - l2) + 0.05, Math.hypot(d[0], d[1], d[2])));
    const dn = norm(d);
    // the bend direction: backward, perpendicular to the leg's line
    let bend = sub(mul(fr.F, -1), mul(dn, dot(mul(fr.F, -1), dn)));
    bend = norm(bend);
    const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const hgt = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const knee = add(add(hip, mul(dn, along)), mul(bend, hgt));
    return { side, hip, knee, ankle, foot, i };
  });

  // ---- wings ----
  const wings = [1, -1].map((side, i) => ({ side, i, g: wingGeom(O, fr, P.wings[i], side) }));

  // ---- paint order: far things first ----
  type Part = { z: number; draw: () => void; name?: string };
  const parts: Part[] = [];
  const bodyZ = depth(v, O);
  const tuck = clamp01(P.tuck);
  // legs
  for (const lg of legs) {
    if (tuck > 0.97) continue;
    const z = depth(v, lg.knee) + (lg.side === 1 ? 0 : 0) - 0.01;
    parts.push({
      z,
      draw: () => {
        ctx.globalAlpha = 1 - tuck;
        drawLeg(ctx, v, lg, lw);
        ctx.globalAlpha = 1;
      },
    });
  }
  // wings: a wing on the far side of the body goes under it
  for (const wg of wings) {
    // behind the body when most of it lies further from the viewer than the body's middle (the far wing; both
    // wings when the bird faces the viewer)
    const z = wg.g.outline.reduce((acc, p) => acc + depth(v, p), 0) / wg.g.outline.length;
    const behind = z < bodyZ - 0.8;
    parts.push({ name: `wing${wg.i}`, z: behind ? bodyZ - 30 + z * 0.01 : bodyZ + 0.5 + z * 0.01, draw: () => drawWing(ctx, v, wg.g, lw, seed + wg.i * 7, P.wings[wg.i]) });
  }
  // the tail: white, under the wing tips
  const tailPts: V3[] = [at(O, fr, -11, 3.2, 1.9), at(O, fr, -17.2 - P.tail, 3.0, 1.2 + P.tail), at(O, fr, -17.6 - P.tail, 2.2, 0), at(O, fr, -17.2 - P.tail, 3.0, -1.2 - P.tail), at(O, fr, -11, 3.2, -1.9), at(O, fr, -11, 0.4, 0)];
  parts.push({
    z: bodyZ - 0.2,
    draw: () => {
      const pts = tailPts.map((p) => project(v, p));
      ctx.fillStyle = INK;
      inkContour(ctx, v, pts, lw * 0.85, seed + 31, { top: 0.6, bottom: 1.3, breaks: 0.35 });
      ctx.fillStyle = rgb(WHITE_MID);
      ctx.fill(smoothPath(pts));
    },
  });
  // the body, neck and head: one silhouette
  parts.push({
    z: bodyZ,
    draw: () => {
      const all = [...body, ...neck, ...head].map((b) => beadEllipse(v, b));
      all.forEach(pushBox);
      // a bill pointing away goes behind the head
      drawHead(ctx, v, headC, hfr, P, lw, seed, 'far');
      // the one outline of body, neck and head, traced from the beads' union; the brush goes round it once,
      // swelling on the shadow side, thinning and breaking where the light falls
      const sil = silhouette(all, Math.max(0.9, S * 0.3), v.gridX ?? 0, v.gridY ?? 0);
      if (sil.length < 8) return;
      const silPath = new Path2D();
      sil.forEach((q, i) => (i ? silPath.lineTo(q[0], q[1]) : silPath.moveTo(q[0], q[1])));
      silPath.closePath();
      ctx.fillStyle = INK;
      inkContour(ctx, v, sil, lw * 1.1, seed + 1, { top: 0.3, bottom: 1.55, breaks: 0.62 });
      // the wash: white, warming a little toward the top where the sun is, a soft cool shade gathering under the
      // belly and the breast
      const top = Math.min(...sil.map((q) => q[1]));
      const bot = Math.max(...sil.map((q) => q[1]));
      const g = ctx.createLinearGradient(0, top, 0, bot);
      g.addColorStop(0, rgb(WHITE_TOP));
      g.addColorStop(0.6, rgb(WHITE_MID));
      g.addColorStop(1, rgb(WHITE_LOW));
      ctx.fillStyle = g;
      ctx.fill(silPath);
      ctx.save();
      ctx.clip(silPath);
      {
        // a soft inner shade along the lower edge: the outline stroked wide and blurred, fading out toward the top
        const sg = ctx.createLinearGradient(0, top, 0, bot);
        sg.addColorStop(0, 'rgba(120,136,158,0)');
        sg.addColorStop(0.45, 'rgba(120,136,158,0)');
        sg.addColorStop(1, 'rgba(120,136,158,0.42)');
        // (no canvas blur filter, which is costly every frame: three strokes of falling weight make the softness)
        ctx.strokeStyle = sg;
        ctx.translate(0, S * 0.8);
        for (const [wk, ak] of [
          [3.6, 0.35],
          [2.4, 0.35],
          [1.2, 0.4],
        ]) {
          ctx.globalAlpha = ak;
          ctx.lineWidth = S * wk;
          ctx.stroke(silPath);
        }
        ctx.globalAlpha = 1;
        ctx.translate(0, -S * 0.8);
        // the near wing's shadow on the flank
        const near = wings.reduce((a, b) => (centroidZ(v, a.g.outline) > centroidZ(v, b.g.outline) ? a : b));
        if (P.wings[near.i].spread < 0.5 && Math.abs(fr.F[0]) > 0.3) {
          const wp = near.g.outline.map((p) => project(v, p));
          ctx.fillStyle = 'rgba(110,124,146,0.1)';
          const wpath = smoothPath(wp);
          for (const oy of [0.5, 0.9, 1.3]) {
            ctx.translate(0, S * oy);
            ctx.fill(wpath);
            ctx.translate(0, -S * oy);
          }
        }
        ctx.filter = 'none';
      }
      ctx.restore();
      // the mantle: a pale grey saddle on the back between the wings, seen when it faces up
      {
        const pts = [at(O, fr, 6, 4.8, 3.2), at(O, fr, -2, 6.3, 3.6), at(O, fr, -10, 3.6, 2.4), at(O, fr, -10, 3.6, -2.4), at(O, fr, -2, 6.3, -3.6), at(O, fr, 6, 4.8, -3.2)].map((p) => project(v, p));
        ctx.save();
        ctx.beginPath();
        for (const e of body.map((b) => beadEllipse(v, b))) ctx.ellipse(e.x, e.y, e.r1, e.r2, e.a, 0, TAU);
        ctx.clip('nonzero');
        const side = Math.abs(fr.F[0]);
        ctx.fillStyle = rgb(WING, 0.7 * smooth((side - 0.25) / 0.5));
        ctx.fill(smoothPath(pts));
        ctx.restore();
      }
      // a cold wash under the chin and down the breast's shadow side
      ctx.save();
      ctx.beginPath();
      for (const e of all) ctx.ellipse(e.x, e.y, e.r1, e.r2, e.a, 0, TAU);
      ctx.clip('nonzero');
      const chin = project(v, at(headC, hfr, 0.6, -3.2, 0));
      const g2 = ctx.createRadialGradient(chin[0], chin[1] + 2.4 * S, 0, chin[0], chin[1] + 2.4 * S, 5.5 * S);
      g2.addColorStop(0, 'rgba(150,166,186,0.28)');
      g2.addColorStop(1, 'rgba(150,166,186,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(chin[0] - 7 * S, chin[1] - 5 * S, 14 * S, 14 * S);
      ctx.restore();
      ctx.filter = 'none';
      // the head's details: the eye, the bill
      drawHead(ctx, v, headC, hfr, P, lw, seed, 'near');
    },
  });
  parts.sort((a, b) => a.z - b.z);
  const skip = (globalThis as unknown as { __gullSkip?: string[] }).__gullSkip;
  for (const p of parts) if (!skip?.includes(p.name ?? '')) p.draw();
  for (const wg of wings)
    for (const p of wg.g.outline) {
      const q = project(v, p);
      xs.push(q[0]);
      ys.push(q[1]);
    }
  return { box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } };
}

function drawLeg(ctx: CanvasRenderingContext2D, v: View, lg: { side: number; hip: V3; knee: V3; ankle: V3; foot: FootPose }, lw: number) {
  const S = v.S;
  const knee = project(v, lg.knee);
  const ankle = project(v, lg.ankle);
  // the visible shank: from where it leaves the belly's feathers to the joint, then the tarsus to the foot
  const thigh = project(v, add(mul(lg.hip, 0.3), mul(lg.knee, 0.7)));
  const pts: Pt[] = [thigh, knee, ankle];
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // ink edge under, red over
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.78 * S + lw * 0.9;
  strokePts(ctx, pts);
  ctx.strokeStyle = rgb(LEG);
  ctx.lineWidth = 0.78 * S;
  strokePts(ctx, pts);
  // the joint, a touch darker
  ctx.fillStyle = rgb(RED_DARK, 0.5);
  ctx.beginPath();
  ctx.arc(knee[0], knee[1], 0.42 * S, 0, TAU);
  ctx.fill();
  drawFoot(ctx, v, lg.foot, lw);
}
function strokePts(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

/** The toes' directions and lengths (cm), outer, middle, inner, about the foot's yaw. */
const TOES: [number, number][] = [
  [0.5, 3.9],
  [0, 4.6],
  [-0.48, 3.7],
];
export function footPoints(f: FootPose, spread = 1): { heel: V3; tips: V3[]; mids: V3[] } {
  const heel = f.p;
  const c = clamp01(f.curl);
  const tips = TOES.map(([a, l]) => {
    const ang = f.yaw + a * spread * (1 - 0.7 * c);
    const len = l * (1 - 0.35 * c);
    const flat: V3 = [Math.cos(ang), 0, Math.sin(ang)];
    const dir = norm(mix3(flat, [Math.cos(f.yaw) * 0.3, -1, Math.sin(f.yaw) * 0.3], c * 0.85));
    return add(heel, mul(dir, len));
  });
  const mids = tips.map((t) => mix3(heel, t, 0.62));
  return { heel, tips, mids };
}
function drawFoot(ctx: CanvasRenderingContext2D, v: View, f: FootPose, lw: number) {
  const S = v.S;
  const { heel, tips } = footPoints(f);
  const h = project(v, heel);
  const t = tips.map((p) => project(v, p));
  // the web: between the toes, its edge drawn in a little between each pair
  const webEdge = (a: Pt, b: Pt): Pt => [lerp(a[0], b[0], 0.5) + (h[0] - lerp(a[0], b[0], 0.5)) * 0.22, lerp(a[1], b[1], 0.5) + (h[1] - lerp(a[1], b[1], 0.5)) * 0.22];
  const web: Pt[] = [h, t[0], webEdge(t[0], t[1]), t[1], webEdge(t[1], t[2]), t[2]];
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(web[0][0], web[0][1]);
  for (const p of web.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 0.8;
  ctx.stroke();
  ctx.fillStyle = rgb(RED, 0.92);
  ctx.fill();
  // the toes over it
  ctx.strokeStyle = rgb(RED_DARK, 0.85);
  ctx.lineWidth = Math.max(0.7, 0.32 * S);
  ctx.lineCap = 'round';
  for (const p of t) strokePts(ctx, [h, p]);
}

/** The brush contour of Abisko's team, drawn in units of 10 cm so its tremor has the same grain at any size. */
function inkContour(ctx: CanvasRenderingContext2D, v: View, pts: Pt[], lw: number, seed: number, o: { top?: number; bottom?: number; breaks?: number }) {
  const k = v.S * 10;
  // clockwise on screen, so the brush's outward normal is outward (its weight falls on the underside)
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    area += p[0] * q[1] - q[0] * p[1];
  }
  const ring0 = area < 0 ? [...pts].reverse() : pts;
  // start the ring at its topmost point, so the brush's tremor and breaks (seeded along the line's length) stay put from
  // one frame to the next: the line does not shimmer
  // (points traced on one grid row share a y exactly; ties are broken by order, not by float noise, so the strip and
  // the flight layer, whose coordinates differ by a translation, start the ring at the same point)
  let minY = Infinity;
  for (const p of ring0) minY = Math.min(minY, p[1]);
  let top = 0;
  while (top < ring0.length - 1 && ring0[top][1] > minY + 1e-6) top++;
  const ring = [...ring0.slice(top), ...ring0.slice(0, top)];
  // drawn relative to that point, rounded to a millionth of the brush's unit: the spline's sampling (the ceiling of
  // each segment's length) then sees the same numbers wherever the canvas's origin is, so the strip and the flight
  // layer draw the same strokes
  const [rx, ry] = ring[0];
  const q = 1e6;
  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(k, k);
  contour(ctx, spline(ring.map(([x, y]) => [Math.round(((x - rx) / k) * q) / q, Math.round(((y - ry) / k) * q) / q] as Pt), true, 0.05), lw / k, seed, o);
  ctx.restore();
}

/** An open wing is drawn as if seen from higher than the bird (up to 46°): seen truly from 16° a wing out to the
 *  side is a sliver, and a drawing of a flying gull in profile shows its wing's shape. Folded wings are not changed. */
function wingProjector(v: View, root: V3, k: number) {
  const a = lerp(v.alpha, 0.8, smooth(k));
  const r = project(v, root);
  return {
    alpha: a,
    p: (p: V3): Pt => {
      const d = sub(p, root);
      return [r[0] + d[0] * v.S, r[1] - (d[1] * Math.cos(a) - d[2] * Math.sin(a)) * v.S];
    },
  };
}

function drawWing(ctx: CanvasRenderingContext2D, v: View, g: ReturnType<typeof wingGeom>, lw: number, seed: number, w: WingPose) {
  const S = v.S;
  const W = wingProjector(v, g.root, g.k);
  const pts = g.outline.map(W.p);
  const path = smoothPath(pts);
  // which face shows: the upper (silver grey) or the under (paler, nearly white)
  const view: V3 = [0, Math.sin(W.alpha), Math.cos(W.alpha)];
  // the downstroke (a wing below the horizontal) shows its pale underside; otherwise whichever face the view sees
  const under = g.k > 0.3 && (w.dihedral < -0.05 || dot(g.normal, view) < 0);
  ctx.fillStyle = INK;
  inkContour(ctx, v, pts, lw * 1.05, seed + 3, { top: 0.35, bottom: 1.7, breaks: 0.5 });
  // the wash: lighter along the leading edge, a darker grey at the trailing edge (soft)
  const a = W.p(g.outline[2]);
  const b = W.p(g.outline[g.outline.length - 3]);
  const gr = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
  if (under) {
    gr.addColorStop(0, 'rgb(240,242,244)');
    gr.addColorStop(0.7, 'rgb(226,230,234)');
    gr.addColorStop(1, 'rgb(186,194,204)');
  } else {
    gr.addColorStop(0, rgb(WING_LIGHT));
    gr.addColorStop(0.55, rgb(WING));
    gr.addColorStop(1, rgb(WING_SHADE));
  }
  ctx.fillStyle = gr;
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  // a soft shade pooled toward the trailing edge, blurred
  ctx.strokeStyle = under ? 'rgba(150,160,174,0.16)' : 'rgba(118,132,150,0.15)';
  ctx.beginPath();
  const half = Math.floor(pts.length / 2);
  for (let i = half; i < pts.length; i++) (i === half ? ctx.moveTo(pts[i][0], pts[i][1]) : ctx.lineTo(pts[i][0], pts[i][1]));
  for (const wk of [2.4, 1.5, 0.7]) {
    ctx.lineWidth = S * wk;
    ctx.stroke();
  }
  // the black primaries, and the white mirrors on them
  const tip = g.tip.map(W.p);
  ctx.fillStyle = BLACK;
  ctx.fill(smoothPath(tip));
  ctx.fillStyle = 'rgba(250,250,248,0.95)';
  g.spots.forEach((p, i) => {
    const q = W.p(p);
    ctx.beginPath();
    ctx.ellipse(q[0], q[1], (i ? 0.22 : 0.48) * S * (w.spread > 0.5 ? 1.5 : 1), (i ? 0.18 : 0.36) * S * (w.spread > 0.5 ? 1.5 : 1), 0, 0, TAU);
    ctx.fill();
  });
  ctx.restore();
}

function drawHead(ctx: CanvasRenderingContext2D, v: View, hc: V3, fr: Frame, P: GullPose, lw: number, seed: number, phase: 'far' | 'near') {
  const S = v.S;
  const towardViewer: V3 = [0, Math.sin(v.alpha), Math.cos(v.alpha)];
  // ---- the bill: upper and lower mandibles, the lower opening about the gape ----
  const B = (a: number, b: number, c: number) => at(hc, fr, a, b, c);
  const open = clamp01(P.bill) * 0.42;
  const lowFr: Frame = { F: rot(fr.F, fr.L, -open), U: rot(fr.U, fr.L, -open), L: fr.L };
  const gape = B(3.0, -0.75, 0);
  const L = (a: number, b: number, c: number) => at(gape, lowFr, a - 3.0, b + 0.75, c);
  // the bill's outline from above and from the side: a box tapering to the hooked tip
  const upper: V3[] = [B(2.6, 0.95, 0.75), B(5.2, 0.55, 0.45), B(7.4, 0.15, 0.2), B(7.9, -0.35, 0), B(7.4, -0.55, -0.2), B(5.2, 0.55, -0.45), B(2.6, 0.95, -0.75), B(2.9, -0.65, -0.8), B(6.6, -0.35, -0.3), B(7.3, -0.6, 0), B(6.6, -0.35, 0.3), B(2.9, -0.65, 0.8)];
  const lower: V3[] = [L(2.9, -0.7, 0.75), L(5.6, -0.55, 0.4), L(6.9, -0.6, 0.15), L(7.15, -0.85, 0), L(5.9, -1.15, 0), L(3.2, -1.45, 0.5), L(3.2, -1.45, -0.5), L(5.9, -1.15, 0), L(6.9, -0.6, -0.15), L(5.6, -0.55, -0.4), L(2.9, -0.7, -0.75)];
  const hull = (pts: V3[]) => convexHull(pts.map((p) => project(v, p)));
  const up2 = hull(upper);
  const lo2 = hull(lower);
  const billNear = depth(v, B(5, 0, 0)) > depth(v, hc) - 1;
  const drawBill = () => {
    ctx.lineJoin = 'round';
    for (const [poly, top] of [
      [lo2, false],
      [up2, true],
    ] as [Pt[], boolean][]) {
      ctx.beginPath();
      poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lw * 0.75;
      ctx.stroke();
      const base = project(v, B(2.8, 0, 0));
      const tip = project(v, B(7.6, -0.3, 0));
      const g = ctx.createLinearGradient(base[0], base[1], tip[0], tip[1]);
      g.addColorStop(0, rgb(RED));
      g.addColorStop(0.62, rgb(RED));
      g.addColorStop(0.9, rgb(top ? RED : RED_DARK));
      g.addColorStop(1, rgb(RED_DARK));
      ctx.fillStyle = g;
      ctx.fill();
    }
    if (open > 0.03) {
      // the mouth's dark inside
      const m = [project(v, B(3.0, -0.6, 0)), project(v, B(6.8, -0.45, 0)), project(v, L(6.6, -0.65, 0))];
      ctx.fillStyle = 'rgba(120,30,34,0.9)';
      ctx.beginPath();
      ctx.moveTo(m[0][0], m[0][1]);
      ctx.lineTo(m[1][0], m[1][1]);
      ctx.lineTo(m[2][0], m[2][1]);
      ctx.closePath();
      ctx.fill();
    }
    // the gape line
    const gp = [project(v, B(2.6, -0.55, 0)), project(v, B(5.6, -0.4, 0)), project(v, B(7.2, -0.5, 0))];
    ctx.strokeStyle = 'rgba(70,20,18,0.7)';
    ctx.lineWidth = Math.max(0.5, 0.18 * S);
    strokePts(ctx, open > 0.03 ? gp.slice(0, 2) : gp);
  };
  if (phase === 'far') {
    if (!billNear) drawBill();
    return;
  }
  // ---- the eyes: whichever side faces the viewer ----
  for (const side of [1, -1]) {
    const n = mul(fr.L, side);
    const face = dot(n, towardViewer);
    if (face < 0.05) continue;
    const e = project(v, B(1.5, 1.05, side * 3.2));
    const k = smooth((face - 0.05) / 0.35);
    const r = 0.66 * S;
    const squash = 0.35 + 0.65 * face;
    const dirx = projVec(v, fr.F);
    const ang = Math.atan2(dirx[1], dirx[0]);
    ctx.save();
    ctx.translate(e[0], e[1]);
    ctx.rotate(ang);
    ctx.scale(squash, 1);
    ctx.globalAlpha = k;
    // a soft grey hollow round the eye, the socket's shade
    const sg = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 2.6);
    sg.addColorStop(0, 'rgba(120,130,146,0.28)');
    sg.addColorStop(1, 'rgba(120,130,146,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.6, 0, TAU);
    ctx.fill();
    // the fine red orbital ring
    ctx.fillStyle = 'rgba(200,58,44,0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.1, 0, TAU);
    ctx.fill();
    if (P.blink < 0.6) {
      // the pale iris and the pupil
      ctx.fillStyle = 'rgba(240,236,220,1)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(16,16,20,1)';
      ctx.beginPath();
      ctx.arc(r * 0.08, 0, r * 0.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(-r * 0.12, -r * 0.2, r * 0.14, 0, TAU);
      ctx.fill();
    }
    if (P.blink > 0.05) {
      // the lid, white, closing from above
      ctx.fillStyle = rgb(WHITE_MID);
      ctx.beginPath();
      ctx.ellipse(0, -r * (1.05 - 1.05 * clamp01(P.blink)), r * 1.15, r * 1.2 * clamp01(P.blink) + 0.01, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,96,108,0.6)';
      ctx.lineWidth = Math.max(0.4, 0.13 * S) / squash;
      ctx.beginPath();
      ctx.arc(0, -r * (1.05 - 2.1 * clamp01(P.blink)) * 0.5, r * 0.85, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    // the upper lid's line: a little weight over the eye, which is most of its expression
    ctx.strokeStyle = 'rgba(40,44,54,0.75)';
    ctx.lineWidth = Math.max(0.5, 0.2 * S) / squash;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, r * 0.15, r * 1.25, 1.12 * Math.PI, 1.92 * Math.PI);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  if (billNear) drawBill();
  void seed;
}

const centroidZ = (v: View, pts: V3[]) => pts.reduce((a, p) => a + depth(v, p), 0) / pts.length;

/**
 * The outline of a union of ellipses, traced by marching squares on a grid `step` px apart: the one longest loop,
 * in order. (The beads' union is the bird's silhouette; tracing it gives the brush one line to follow.)
 */
export function silhouette(ells: { x: number; y: number; r1: number; r2: number; a: number }[], step: number, gx = 0, gy = 0): Pt[] {
  if (!ells.length) return [];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const E = ells.map((e) => {
    const r = Math.max(e.r1, e.r2);
    x0 = Math.min(x0, e.x - r);
    x1 = Math.max(x1, e.x + r);
    y0 = Math.min(y0, e.y - r);
    y1 = Math.max(y1, e.y + r);
    return { ...e, c: Math.cos(e.a), s: Math.sin(e.a), r, m: Math.min(e.r1, e.r2) || 0.5 };
  });
  // the grid is fixed to the canvas (not to the bird), so a still bird is traced the same way every frame
  x0 = gx + Math.floor((x0 - gx) / step - 2) * step;
  y0 = gy + Math.floor((y0 - gy) / step - 2) * step;
  const nx = Math.ceil((x1 + step * 2 - x0) / step) + 1;
  const ny = Math.ceil((y1 + step * 2 - y0) / step) + 1;
  const F = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * step;
    const row = E.filter((e) => Math.abs(y - e.y) <= e.r + step);
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step;
      let best = 1e9;
      for (const e of row) {
        const dx = x - e.x;
        const dy = y - e.y;
        if (Math.abs(dx) > e.r + step) continue;
        const u = (dx * e.c + dy * e.s) / e.r1;
        const w = (-dx * e.s + dy * e.c) / Math.max(1e-3, e.r2);
        const d = (Math.sqrt(u * u + w * w) - 1) * e.m;
        if (d < best) best = d;
      }
      F[j * nx + i] = best;
    }
  }
  // crossings on cell edges, keyed; each cell links two (or four) of them
  const pts = new Map<number, Pt>();
  const nbr = new Map<number, number[]>();
  const hKey = (i: number, j: number) => (j * nx + i) * 2;
  const vKey = (i: number, j: number) => (j * nx + i) * 2 + 1;
  const cross = (k: number, ax: number, ay: number, fa: number, bx: number, by: number, fb: number) => {
    if (!pts.has(k)) {
      const t = fa / (fa - fb);
      pts.set(k, [ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
    return k;
  };
  const link = (a: number, b: number) => {
    (nbr.get(a) ?? nbr.set(a, []).get(a)!).push(b);
    (nbr.get(b) ?? nbr.set(b, []).get(b)!).push(a);
  };
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const f00 = F[j * nx + i];
      const f10 = F[j * nx + i + 1];
      const f01 = F[(j + 1) * nx + i];
      const f11 = F[(j + 1) * nx + i + 1];
      const c = (f00 < 0 ? 1 : 0) | (f10 < 0 ? 2 : 0) | (f11 < 0 ? 4 : 0) | (f01 < 0 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const X = x0 + i * step;
      const Y = y0 + j * step;
      const top = () => cross(hKey(i, j), X, Y, f00, X + step, Y, f10);
      const bottom = () => cross(hKey(i, j + 1), X, Y + step, f01, X + step, Y + step, f11);
      const left = () => cross(vKey(i, j), X, Y, f00, X, Y + step, f01);
      const right = () => cross(vKey(i + 1, j), X + step, Y, f10, X + step, Y + step, f11);
      switch (c) {
        case 1: case 14: link(left(), top()); break;
        case 2: case 13: link(top(), right()); break;
        case 3: case 12: link(left(), right()); break;
        case 4: case 11: link(right(), bottom()); break;
        case 6: case 9: link(top(), bottom()); break;
        case 7: case 8: link(left(), bottom()); break;
        case 5: link(left(), top()); link(right(), bottom()); break;
        case 10: link(top(), right()); link(left(), bottom()); break;
      }
    }
  // walk the loops, keep the longest
  const seen = new Set<number>();
  let best: Pt[] = [];
  for (const start of nbr.keys()) {
    if (seen.has(start)) continue;
    const loop: Pt[] = [];
    let prev = -1;
    let cur = start;
    for (let guard = 0; guard < 100000; guard++) {
      seen.add(cur);
      loop.push(pts.get(cur)!);
      const ns = nbr.get(cur)!;
      const next = ns[0] !== prev ? ns[0] : ns[1];
      if (next === undefined || next === start) break;
      prev = cur;
      cur = next;
      if (seen.has(cur)) break;
    }
    if (loop.length > best.length) best = loop;
  }
  // thin the dense loop a little (every other point) and smooth it once
  const out: Pt[] = [];
  const n = best.length;
  for (let i = 0; i < n; i += 2) {
    const a = best[(i - 1 + n) % n];
    const b = best[i];
    const c2 = best[(i + 1) % n];
    out.push([(a[0] + 2 * b[0] + c2[0]) / 4, (a[1] + 2 * b[1] + c2[1]) / 4]);
  }
  return out;
}

function convexHull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const hi: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

/** A webbed print pressed into the sand (the tracks photograph): the web's hollow, the three toes' grooves deeper,
 *  a lit lip on the side toward the sun. `a` fades it. */
export function drawPrint(ctx: CanvasRenderingContext2D, v: View, f: { x: number; z: number; yaw: number }, a: number) {
  if (a <= 0.01) return;
  const fp = footPoints({ p: [f.x, 0, f.z], yaw: f.yaw, curl: 0 }, 1.45);
  const h = project(v, fp.heel);
  // the print's own spread is drawn as if seen from higher (40°) than the bird (16°): a print seen that low is a
  // sliver; this keeps its three toes and web legible, as in the tracks photograph
  const K = 1.35;
  const k = Math.sin(0.7) * v.S * K;
  const P = (p: V3): Pt => [h[0] + (p[0] - fp.heel[0]) * v.S * K, h[1] + (p[2] - fp.heel[2]) * k];
  const t = fp.tips.map(P);
  // the web's leading edge: a shallow curve from the outer toe's tip to the inner's, drawn in a little at the middle toe
  const m = P(mix3(fp.heel, fp.tips[1], 0.78));
  const web = (dx: number, dy: number) => {
    const p = new Path2D();
    p.moveTo(h[0] + dx, h[1] + dy);
    p.lineTo(t[0][0] + dx, t[0][1] + dy);
    p.quadraticCurveTo(lerp(t[0][0], m[0], 0.6) + dx, lerp(t[0][1], m[1], 0.6) + dy, m[0] + dx, m[1] + dy);
    p.quadraticCurveTo(lerp(t[2][0], m[0], 0.6) + dx, lerp(t[2][1], m[1], 0.6) + dy, t[2][0] + dx, t[2][1] + dy);
    p.closePath();
    return p;
  };
  // the lit lip: the sand pushed up round the print, on the side toward the sun (behind the print, north)
  ctx.fillStyle = `rgba(255,247,230,${(0.6 * a).toFixed(3)})`;
  ctx.fill(web(0, 1.1));
  // the pressed hollow, deepest at the heel and along the toes, in a cool shade like the photograph's
  const top = Math.min(h[1], ...t.map((q) => q[1]));
  const bot = Math.max(h[1], ...t.map((q) => q[1]));
  const g = ctx.createLinearGradient(0, top - 1, 0, bot + 1);
  g.addColorStop(0, `rgba(104,92,94,${(0.5 * a).toFixed(3)})`);
  g.addColorStop(1, `rgba(140,118,96,${(0.32 * a).toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fill(web(0, 0));
  // the three toes: thin, tapering, deepest
  ctx.strokeStyle = `rgba(82,64,52,${(0.55 * a).toFixed(3)})`;
  ctx.lineCap = 'round';
  for (const q of t) {
    for (const [w, k2] of [
      [0.42, 0.55],
      [0.22, 1],
    ] as [number, number][]) {
      ctx.lineWidth = Math.max(0.5, w * v.S);
      ctx.beginPath();
      ctx.moveTo(h[0], h[1]);
      ctx.lineTo(lerp(h[0], q[0], k2), lerp(h[1], q[1], k2));
      ctx.stroke();
    }
  }
}
