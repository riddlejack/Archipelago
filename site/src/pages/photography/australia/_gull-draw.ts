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
}

const INK = 'rgba(24,27,34,0.92)';
const WHITE_TOP = [252, 251, 248];
const WHITE_MID = [238, 240, 242];
const WHITE_LOW = [196, 205, 216];
const WING = [164, 198, 216];
const WING_LIGHT = [198, 222, 234];
const WING_SHADE = [124, 160, 184];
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
  const e1s = norm(add(add(mul(back, 0.95), mul(fr.U, -0.32)), mul(lat, 0.35)));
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
  const ko = Math.max(k, w.stretch * 0.6);
  const spanL = lerp(27.5, 45, Math.max(k, w.stretch * 0.35));
  const chordK = 1;
  // the root: at the shoulder, on the body's side
  const root = at(o, fr, lerp(6.0, 3.2, k), lerp(4.6, 4.4, k), side * lerp(5.3, 2.6, k));
  // the hand bends at the wrist about the chord axis
  const wristS = 0.44;
  const hand = w.hand * k;
  let e1h = norm(rot(e1, e2, -side * hand * (dot(e1, lat) >= 0 ? 1 : -1)));
  // a gull's hand sweeps back from the wrist in flight
  e1h = norm(add(e1h, mul(back, 0.42 * k)));
  // planform: leading and trailing edges (u, cm back from the leading line) along the span s (0..1)
  const S0 = [0, 0.2, 0.44, 0.6, 0.8, 0.93, 1];
  // folded: a long tapering blade with a pointed tip; open: the arm's broad chord, the wrist forward, the hand
  const LEf = [0.6, -0.2, -0.4, -0.3, 0.2, 0.6, 1.1];
  const TEf = [5.6, 7.4, 6.8, 5.6, 3.8, 2.5, 1.4];
  const LEo = [0, -0.6, -1.6, -0.9, 0.6, 2.1, 3.3];
  const TEo = [12, 11.6, 10.4, 8.8, 6.4, 4.8, 3.6];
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
    const s = 0.66 + (i / 6) * 0.34;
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
  const normal = norm(cross(e1, e2));
  return { outline, tip, spots, band, root, normal, e1 };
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
      head.push({ c: at(headC, hfr, a + 0.4, lerp(p[1], q[1], k), 0), ax: [mul(hF, Math.min(2.4, Math.max(0.6, h * 0.55))), mul(hU, h), mul(hL, w)] });
    }
  }

  // ---- legs (hidden when tucked) ----
  const legs = [1, -1].map((side, i) => {
    const hip = at(O, fr, -0.6, -4.6, side * 2.1);
    const foot = P.feet[i];
    const ankle = add(foot.p, [0, 0.55, 0]);
    // two bones in the plane of the hip, the ankle and the body's forward; the joint bends backward
    const l1 = 6.6;
    const l2 = 5.3;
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
      // contour under: each bead grown by the line's weight and nudged down (the shadow side), in ink
      ctx.fillStyle = INK;
      ctx.beginPath();
      for (const e of all) ctx.ellipse(e.x, e.y + lw * 0.32, e.r1 + lw * 0.92, e.r2 + lw * 0.92, e.a, 0, TAU);
      ctx.fill('nonzero');
      // fills over: one wash for the whole mass, white above, a cool grey under the belly
      const top = Math.min(...all.map((e) => e.y - Math.max(e.r1, e.r2)));
      const bot = Math.max(...all.map((e) => e.y + Math.max(e.r1, e.r2)));
      const g = ctx.createLinearGradient(0, top, 0, bot);
      g.addColorStop(0, rgb(WHITE_TOP));
      g.addColorStop(0.55, rgb(WHITE_MID));
      g.addColorStop(1, rgb(WHITE_LOW));
      ctx.fillStyle = g;
      ctx.beginPath();
      for (const e of all) ctx.ellipse(e.x, e.y, e.r1, e.r2, e.a, 0, TAU);
      ctx.fill('nonzero');
      // the mantle: a pale grey saddle on the back between the wings, seen when it faces up
      {
        const pts = [at(O, fr, 6, 4.8, 3.2), at(O, fr, -2, 6.3, 3.6), at(O, fr, -10, 3.6, 2.4), at(O, fr, -10, 3.6, -2.4), at(O, fr, -2, 6.3, -3.6), at(O, fr, 6, 4.8, -3.2)].map((p) => project(v, p));
        ctx.save();
        ctx.beginPath();
        for (const e of body.map((b) => beadEllipse(v, b))) ctx.ellipse(e.x, e.y, e.r1, e.r2, e.a, 0, TAU);
        ctx.clip('nonzero');
        const side = Math.abs(fr.F[0]);
        ctx.fillStyle = rgb(WING, 0.9 * smooth((side - 0.25) / 0.5));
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
export function footPoints(f: FootPose): { heel: V3; tips: V3[]; mids: V3[] } {
  const heel = f.p;
  const c = clamp01(f.curl);
  const tips = TOES.map(([a, l]) => {
    const ang = f.yaw + a * (1 - 0.7 * c);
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
  ctx.save();
  ctx.scale(k, k);
  contour(ctx, spline(pts.map(([x, y]) => [x / k, y / k] as Pt), true, 0.05), lw / k, seed, o);
  ctx.restore();
}

function drawWing(ctx: CanvasRenderingContext2D, v: View, g: ReturnType<typeof wingGeom>, lw: number, seed: number, w: WingPose) {
  const S = v.S;
  const pts = g.outline.map((p) => project(v, p));
  const path = smoothPath(pts);
  ctx.fillStyle = INK;
  inkContour(ctx, v, pts, lw * 0.95, seed + 3, { top: 0.55, bottom: 1.4, breaks: 0.3 });
  // the wash: lighter at the leading edge, a cooler shade toward the trailing edge; the underside (seen from
  // below in flight) a shade darker
  const under = g.normal[1] < -0.2 && w.spread > 0.5;
  const a = project(v, g.outline[2]);
  const b = project(v, g.outline[g.outline.length - 3]);
  const gr = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
  gr.addColorStop(0, rgb(under ? WING : WING_LIGHT));
  gr.addColorStop(0.6, rgb(under ? WING_SHADE : WING));
  gr.addColorStop(1, rgb(WING_SHADE));
  ctx.fillStyle = gr;
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  // the pale crescent along the secondaries' edge
  const band = g.band.map((p) => project(v, p));
  ctx.strokeStyle = 'rgba(250,251,252,0.6)';
  ctx.lineWidth = 0.5 * S;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(band[0][0], band[0][1]);
  for (const p of band.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.stroke();
  // the black primaries, and the white spots on them
  const tip = g.tip.map((p) => project(v, p));
  ctx.fillStyle = BLACK;
  ctx.fill(smoothPath(tip));
  ctx.fillStyle = 'rgba(250,250,248,0.95)';
  g.spots.forEach((p, i) => {
    const q = project(v, p);
    ctx.beginPath();
    ctx.arc(q[0], q[1], (i ? 0.2 : 0.42) * S * (w.spread > 0.5 ? 1.6 : 1), 0, TAU);
    ctx.fill();
  });
  // the coverts' edges: two soft lines along the wing
  ctx.strokeStyle = 'rgba(96,118,140,0.28)';
  ctx.lineWidth = Math.max(0.5, 0.14 * S);
  for (const k of [0.38, 0.62]) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const p0 = project(v, g.outline[i]);
      const p1 = project(v, g.outline[g.outline.length - 1 - i]);
      const x = lerp(p0[0], p1[0], k);
      const y = lerp(p0[1], p1[1], k);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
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
    const r = 0.6 * S;
    const squash = 0.35 + 0.65 * face;
    const dirx = projVec(v, fr.F);
    const ang = Math.atan2(dirx[1], dirx[0]);
    ctx.save();
    ctx.translate(e[0], e[1]);
    ctx.rotate(ang);
    ctx.scale(squash, 1);
    ctx.globalAlpha = k;
    // the red ring
    ctx.fillStyle = 'rgba(196,72,52,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.06, 0, TAU);
    ctx.fill();
    if (P.blink < 0.6) {
      // the pale iris and the pupil
      ctx.fillStyle = 'rgba(246,244,236,1)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(18,18,22,1)';
      ctx.beginPath();
      ctx.arc(r * 0.06, 0, r * 0.36, 0, TAU);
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
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  if (billNear) drawBill();
  void seed;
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
  const fp = footPoints({ p: [f.x, 0, f.z], yaw: f.yaw, curl: 0 });
  const h = project(v, fp.heel);
  // the print's own spread is drawn as if seen from higher (35°) than the bird (16°): a print seen that low is a
  // sliver; this keeps its three toes and web legible, as in the tracks photograph
  const k = Math.sin(0.62) * v.S * 1.15;
  const t: Pt[] = fp.tips.map((p) => [h[0] + (p[0] - fp.heel[0]) * v.S * 1.15, h[1] + (p[2] - fp.heel[2]) * k]);
  const S = v.S;
  // the web's hollow
  ctx.fillStyle = `rgba(118,92,66,${(0.3 * a).toFixed(3)})`;
  ctx.beginPath();
  ctx.moveTo(h[0], h[1]);
  ctx.lineTo(t[0][0], t[0][1]);
  ctx.quadraticCurveTo(lerp(t[0][0], t[1][0], 0.5) + (h[0] - t[1][0]) * 0.18, lerp(t[0][1], t[1][1], 0.5) + (h[1] - t[1][1]) * 0.18, t[1][0], t[1][1]);
  ctx.quadraticCurveTo(lerp(t[1][0], t[2][0], 0.5) + (h[0] - t[1][0]) * 0.18, lerp(t[1][1], t[2][1], 0.5) + (h[1] - t[1][1]) * 0.18, t[2][0], t[2][1]);
  ctx.closePath();
  ctx.fill();
  // the toes' grooves
  ctx.strokeStyle = `rgba(92,68,48,${(0.5 * a).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.6, 0.42 * S);
  ctx.lineCap = 'round';
  for (const p of t) strokePts(ctx, [h, p]);
  // the lit lip, pushed up in front of the toes (the sun stands behind, to the north)
  ctx.strokeStyle = `rgba(255,248,232,${(0.55 * a).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.6, 0.28 * S);
  ctx.beginPath();
  ctx.moveTo(t[0][0], t[0][1] + 0.5);
  ctx.quadraticCurveTo(t[1][0], t[1][1] + 1.6, t[2][0], t[2][1] + 0.5);
  ctx.stroke();
}
