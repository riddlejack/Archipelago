// The Alcaraz tile's toy, drawn (alcaraz-toy, November 5, 2026): a lazy tennis player, his chair, his racket and the
// ball, in the kit's figure manner: flat fills, one ink line round each silhouette (lines under, fills over, so a limb
// and its hand read as one form and a near limb over a far one gets its own line), at the kit's 1.5 px whatever the
// tile's size, finer 1 px lines inside.
//
// Everything is in the tile's design units, the loop's own frame: 1280 x 720, y down, the floor at FLOOR. The figure
// has its own frame, x along the way he faces, y up from the floor, so a pose reads as a body does: heights and reach.
// A pose (Pose) is numbers only, so two blend with lerp; the figure solves its knees and elbows with two-bone IK.
//
// No DOM here beyond the 2D context. The controller (_alcaraz-toy.ts) owns time, input and the loop.

export type P = [number, number];

export const W = 1280;
export const H = 720;
/** where his feet stand: the floor's middle depth */
export const FLOOR = 640;
/** the chair's middle */
export const CHAIR_X = 214;

// ---------------------------------------------------------------- the palette
// The tile's own colours (the loop's last frame, sampled: ground #faf7f6, surround #3a8fd2, Sinner's amber #cb9553,
// Djokovic's slate #425f7c) and the kit's ramp (tokens.css: --g12 ink, --g1, --g5, --g7, --g8). Skin and hair are the
// figure's own.
export const C = {
  ground: '#faf7f6',
  ink: '#1e1c1a',
  court: '#3a8fd2',
  courtFar: '#5f9fd8',
  courtLine: '#f4f7fb',
  amber: '#cb9553',
  slate: '#425f7c',
  slateDark: '#34506b',
  shirt: '#fdfcfa',
  shirtShade: '#e9e5e1',
  skin: '#e7b48e',
  skinShade: '#d39d78',
  cheek: '#e39a82',
  hair: '#3a2a21',
  sole: '#ccc6c1',
  frame: '#e5e1dd',
  frameShade: '#ccc6c1',
  pad: '#2f74b5',
  strings: '#b9b2ac',
  ball: '#d3df45',
  ballShade: '#b9c637',
  seam: '#f7f8e6',
  shadow: 'rgba(30, 28, 26, 0.13)',
  eyeWhite: '#fdfcfa',
};

// ---------------------------------------------------------------- the body (units)
export const BODY = {
  thigh: 96,
  shin: 92,
  ankle: 13,
  heel: 13,
  toe: 42,
  torso: 112,
  neck: 15,
  headR: 33,
  upper: 74,
  fore: 64,
  handR: 9.5,
  /** from the grip to the racket's throat, the throat's length, the head's length and width */
  grip: 50,
  throat: 20,
  rHeadL: 82,
  rHeadW: 60,
  ballR: 9,
};
/** the hip's height standing straight */
export const HIP = BODY.ankle + BODY.shin + BODY.thigh - 2;
/** the chair: seat height and depth, back height */
export const CHAIR = { seat: 104, depth: 104, back: 150 };

// ---------------------------------------------------------------- the pose
/** One instant of the figure, numbers only (lerp-able). Positions are in his frame: x along the way he faces from his
 *  anchor, y up from the floor. Hands are relative to the shoulder. Angles in degrees, measured from straight down
 *  toward forward (0 down, 90 forward, 180 up, -90 back). */
export interface Pose {
  /** pelvis: forward offset and height above the floor */
  px: number;
  py: number;
  /** the spine's lean from upright, forward positive */
  lean: number;
  /** the torso turned toward the viewer: 0 side on, 1 square to the viewer */
  twist: number;
  /** the head's roll, forward positive (a nod), on top of the spine */
  nod: number;
  /** the face turned: added to the gaze's own turn (-1 looking back past the viewer .. 1 profile forward) */
  yaw: number;
  /** ankles: [x, height, foot angle] (foot angle 0 flat, + toes up) */
  fF: [number, number, number];
  fB: [number, number, number];
  /** hands relative to the shoulder: [x forward, y up] */
  hF: P;
  hB: P;
  /** the elbows' pole: a direction the elbow leans toward ([x, y]) */
  eF: P;
  eB: P;
  /** the racket's angle from the near hand */
  rk: number;
  /** 1: the racket lies across his lap, not in his hand */
  lap: number;
  /** 1: the near arm passes behind the head (hands behind it) */
  behind: number;
  /** 1: the racket passes behind his back (the follow-through over the far shoulder) */
  rBack: number;
  /** the far hand on the racket's throat (two-handed): 0..1 */
  two: number;
  /** face: lids (0 open, 1 shut), brows (-1 down .. 1 up), mouth (-1 smile .. 0 .. 1 open) */
  lids: number;
  brows: number;
  mouth: number;
  /** the back heel lifted onto its toes (degrees the foot pivots) */
  heelB: number;
  /** a turn's middle (r4): the body square to the viewer, -1..1. Its size spreads the shoulders and hips sideways and
   *  shortens the feet; its sign is the side the near shoulder goes to, so a pose and its mirror (moves.ts mirror) draw
   *  the same picture facing the other way, and a turn flips which way he faces there without a jump. 0: side on. */
  front: number;
}

export function lerpPose(a: Pose, b: Pose, k: number): Pose {
  const o = {} as Record<string, unknown>;
  // the racket turns the short way round
  const d = ((((b.rk - a.rk) % 360) + 540) % 360) - 180;
  o.rk = a.rk + d * k;
  for (const key of Object.keys(a) as (keyof Pose)[]) {
    if (key === 'rk') continue;
    const x = a[key] as unknown;
    const y = b[key] as unknown;
    if (Array.isArray(x)) o[key] = (x as number[]).map((v, i) => v + ((y as number[])[i] - v) * k);
    else o[key] = (x as number) + ((y as number) - (x as number)) * k;
  }
  return o as unknown as Pose;
}

// ---------------------------------------------------------------- math
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number) => clamp(x, 0, 1);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const easeIn = (x: number) => clamp01(x) ** 2;
export const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 2;
export const easeIn3 = (x: number) => clamp01(x) ** 3;
export const easeOut3 = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const R = Math.PI / 180;
/** degrees the head tips at full pitch (r4: 14, from 6, so looking up at the board or down at the floor reads) */
const PITCH_DEG = 14;
/** the direction of an angle in his frame (0 down, 90 forward, 180 up) */
export const dir = (deg: number): P => [Math.sin(deg * R), -Math.cos(deg * R)];
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const mul = (a: P, k: number): P => [a[0] * k, a[1] * k];
const len = (a: P) => Math.hypot(a[0], a[1]);
const norm = (a: P): P => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l];
};
const perp = (a: P): P => [-a[1], a[0]];

/** Two-bone IK: the middle joint for a chain from a (lengths l1, l2) reaching for t, on the side the pole points to. */
export function ik(a: P, t: P, l1: number, l2: number, pole: P): P {
  const d0 = sub(t, a);
  const d = clamp(len(d0), Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.01);
  const u = norm(d0);
  const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sa = Math.sqrt(1 - ca * ca);
  const n = perp(u);
  const side = n[0] * pole[0] + n[1] * pole[1] >= 0 ? 1 : -1;
  return add(a, add(mul(u, l1 * ca), mul(n, side * l1 * sa)));
}

// ---------------------------------------------------------------- the solved skeleton
export interface Skel {
  pelvis: P;
  shoulder: P;
  neck: P;
  head: P;
  headAng: number;
  spine: P;
  kneeF: P;
  kneeB: P;
  ankleF: P;
  ankleB: P;
  footF: number;
  footB: number;
  elbowF: P;
  elbowB: P;
  handF: P;
  handB: P;
  shoulderB: P;
  /** the near shoulder (the spine's top, moved sideways in a turn's middle) and the hips */
  shoulderF: P;
  hipF: P;
  hipB: P;
  racket: { grip: P; dir: P };
}

/** The racket on his lap: along the near thigh, the head toward his knees, its frame a little over the thigh. */
function lapRacket(s: { pelvis: P; kneeF: P }): { grip: P; dir: P } {
  const along = norm(sub(s.kneeF, s.pelvis));
  const up = perp(along); // in his frame perp of a forward-down vector points up-forward
  const lift: P = up[1] > 0 ? up : mul(up, -1);
  return { grip: add(add(s.pelvis, mul(along, 6)), mul(lift, 20)), dir: norm(add(along, mul(lift, 0.08))) };
}

export function solve(p: Pose): Skel {
  const B = BODY;
  const pelvis: P = [p.px, p.py];
  const spine = dir(180 - p.lean); // lean forward tips the spine toward +x
  const shoulder = add(pelvis, mul(spine, B.torso));
  const neck = add(shoulder, mul(spine, 6));
  const headAng = p.lean * 0.55 + p.nod;
  const hd = dir(180 - headAng);
  const head = add(neck, mul(hd, B.neck + B.headR * 0.78));
  // legs: the ankles where the pose puts them, the knees forward
  const ankleF: P = [p.fF[0], p.fF[1]];
  const ankleB: P = [p.fB[0], p.fB[1]];
  // a turn's middle spreads the hips and shoulders sideways (the near side toward -front), square to the viewer
  const fr = clamp(p.front, -1, 1);
  const side = 1 - Math.abs(fr);
  const hipF = add(pelvis, [3 * side - 11 * fr, 0]);
  const hipB = add(pelvis, [-4 * side + 11 * fr, 1]);
  // the knees bend forward; square to the viewer they bend toward him, so they sit on the line from hip to ankle
  const knee = (hip: P, ankle: P) => {
    const k = ik(hip, ankle, B.thigh, B.shin, [1, 0.15]);
    const onLine = add(hip, mul(sub(ankle, hip), B.thigh / (B.thigh + B.shin)));
    return side >= 1 ? k : add(onLine, mul(sub(k, onLine), side));
  };
  const kneeF = knee(hipF, ankleF);
  const kneeB = knee(hipB, ankleB);
  // arms: the far shoulder sits a little behind the near one, further as the torso turns to the viewer
  const shoulderF = add(shoulder, [-24 * fr, -2 * Math.abs(fr)]);
  const shoulderB = add(shoulder, [(-4 - 10 * p.twist) * side + 24 * fr, 2]);
  const handF = add(shoulderF, p.hF);
  const handB = add(shoulderB, p.hB);
  const elbowF = ik(shoulderF, handF, B.upper, B.fore, norm(p.eF));
  const elbowB = ik(shoulderB, handB, B.upper, B.fore, norm(p.eB));
  const s = { pelvis, shoulder, neck, head, headAng, spine, kneeF, kneeB, ankleF, ankleB, footF: p.fF[2], footB: p.fB[2], elbowF, elbowB, handF, handB, shoulderB, shoulderF, hipF, hipB } as Skel;
  const inHand = { grip: handF, dir: dir(p.rk) };
  const lap = lapRacket(s);
  const k = clamp01(p.lap);
  s.racket = k <= 0 ? inHand : k >= 1 ? lap : { grip: add(mul(inHand.grip, 1 - k), mul(lap.grip, k)), dir: norm(add(mul(inHand.dir, 1 - k), mul(lap.dir, k))) };
  return s;
}

/** The racket head's middle, in his frame (where the ball meets the strings). */
export function racketCentre(s: Skel): P {
  return add(s.racket.grip, mul(s.racket.dir, BODY.grip * 0.35 + BODY.throat + BODY.rHeadL * 0.5));
}

// ---------------------------------------------------------------- the painter
type Ctx = CanvasRenderingContext2D;
interface Ink {
  /** the outline's width in units (the kit's 1.5 px at this scale) */
  w: number;
  /** a fine inner line's width in units (1 px) */
  fine: number;
}

/** A tapered capsule from a (radius ra) to b (radius rb). */
function capsule(path: Path2D, a: P, b: P, ra: number, rb: number) {
  const d = sub(b, a);
  const L = len(d);
  if (L < 0.01) {
    path.moveTo(a[0] + ra, a[1]);
    path.arc(a[0], a[1], ra, 0, Math.PI * 2);
    return;
  }
  const ang = Math.atan2(d[1], d[0]);
  const s = clamp((ra - rb) / L, -0.99, 0.99);
  const phi = Math.acos(s);
  path.moveTo(a[0] + ra * Math.cos(ang + phi), a[1] + ra * Math.sin(ang + phi));
  path.arc(a[0], a[1], ra, ang + phi, ang - phi + Math.PI * 2, false);
  path.arc(b[0], b[1], rb, ang - phi, ang + phi, false);
  path.closePath();
}

/** a smooth closed curve through points (Catmull-Rom as Béziers) */
function closedCurve(path: Path2D, pts: P[], tension = 0.5) {
  const n = pts.length;
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1: P = [p1[0] + ((p2[0] - p0[0]) * tension) / 3, p1[1] + ((p2[1] - p0[1]) * tension) / 3];
    const c2: P = [p2[0] - ((p3[0] - p1[0]) * tension) / 3, p2[1] - ((p3[1] - p1[1]) * tension) / 3];
    path.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p2[0], p2[1]);
  }
  path.closePath();
}

/** Draw a group of parts as one form: every outline first, then every fill. */
function group(ctx: Ctx, ink: Ink, parts: [Path2D, string][]) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = ink.w * 2;
  for (const [p] of parts) ctx.stroke(p);
  for (const [p, fill] of parts) {
    ctx.fillStyle = fill;
    ctx.fill(p);
  }
}

function line(ctx: Ctx, w: number, color: string, pts: P[], close = false) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

// ---- parts

function legParts(s: Skel, near: boolean, p: Pose, heelLift: number): [Path2D, string][] {
  const hip = near ? s.hipF : s.hipB;
  const knee = near ? s.kneeF : s.kneeB;
  const ankle = near ? s.ankleF : s.ankleB;
  const footAng = (near ? s.footF : s.footB) - heelLift;
  const skin = near ? C.skin : C.skinShade;
  const shorts = near ? C.slate : C.slateDark;
  const B = BODY;
  // the shin to the sock
  const shin = new Path2D();
  capsule(shin, knee, ankle, 11, 7.5);
  const thigh = new Path2D();
  capsule(thigh, hip, knee, 16, 11.5);
  // the shorts' leg: over the thigh to 55% of it, a little wider, square at its hem
  const hem = add(hip, mul(sub(knee, hip), 0.56));
  const sl = new Path2D();
  capsule(sl, hip, hem, 20, 16.5);
  // the sock: the last fifth of the shin
  const sockTop = add(ankle, mul(sub(knee, ankle), 0.22));
  const sock = new Path2D();
  capsule(sock, sockTop, ankle, 8.6, 8);
  // the shoe: heel behind the ankle, toe ahead, the sole flat in the foot's own frame
  const fd = dir(90 + footAng); // the foot's forward
  const upv = perp(fd); // its up
  // seen from the front in a turn's middle the foot is short
  const fs = 1 - 0.6 * Math.abs(clamp(p.front, -1, 1));
  const heel = add(add(ankle, mul(fd, -B.heel * fs)), mul(upv, -B.ankle + 2));
  const toe = add(add(ankle, mul(fd, B.toe * fs)), mul(upv, -B.ankle + 4));
  const shoe = new Path2D();
  closedCurve(
    shoe,
    [
      add(heel, mul(upv, 2)),
      add(add(heel, mul(fd, 6 * fs)), mul(upv, -1.5)),
      add(add(toe, mul(fd, -10 * fs)), mul(upv, -1.5)),
      add(toe, mul(upv, 3)),
      add(add(toe, mul(fd, -14 * fs)), mul(upv, 14)),
      add(add(ankle, mul(fd, 4 * fs)), mul(upv, 9)),
      add(add(ankle, mul(fd, -8 * fs)), mul(upv, 10)),
      add(add(heel, mul(fd, -1 * fs)), mul(upv, 10)),
    ],
    0.45,
  );
  return [
    [shin, skin],
    [sock, near ? C.shirt : C.shirtShade],
    [shoe, near ? C.shirt : C.shirtShade],
    [thigh, skin],
    [sl, shorts],
  ];
}

function shoeDetail(ctx: Ctx, ink: Ink, s: Skel, near: boolean, heelLift: number, front = 0) {
  const ankle = near ? s.ankleF : s.ankleB;
  const footAng = (near ? s.footF : s.footB) - heelLift;
  const fd = dir(90 + footAng);
  const upv = perp(fd);
  const fs = 1 - 0.6 * Math.abs(clamp(front, -1, 1));
  const a = add(add(ankle, mul(fd, (-BODY.heel + 3) * fs)), mul(upv, -BODY.ankle + 5.5));
  const b = add(add(ankle, mul(fd, (BODY.toe - 6) * fs)), mul(upv, -BODY.ankle + 6.5));
  line(ctx, ink.fine, C.sole, [a, b]);
}

function armParts(s: Skel, near: boolean, p: Pose): [Path2D, string][] {
  const sh = near ? s.shoulderF : s.shoulderB;
  const el = near ? s.elbowF : s.elbowB;
  const ha = near ? s.handF : s.handB;
  const skin = near ? C.skin : C.skinShade;
  const upper = new Path2D();
  capsule(upper, sh, el, 9.5, 8);
  const fore = new Path2D();
  capsule(fore, el, ha, 8, 6.4);
  const hand = new Path2D();
  const fd = norm(sub(ha, el));
  const hc = add(ha, mul(fd, 5));
  hand.moveTo(hc[0] + BODY.handR, hc[1]);
  hand.ellipse(hc[0], hc[1], BODY.handR, BODY.handR * 0.92, Math.atan2(fd[1], fd[0]), 0, Math.PI * 2);
  // the sleeve: a short white sleeve over the top of the upper arm
  const sleeveEnd = add(sh, mul(sub(el, sh), 0.5));
  const sleeve = new Path2D();
  capsule(sleeve, add(sh, mul(norm(sub(el, sh)), -4)), sleeveEnd, 14, 12.5);
  const parts: [Path2D, string][] = [
    [upper, skin],
    [fore, skin],
    [hand, skin],
    [sleeve, near ? C.shirt : C.shirtShade],
  ];
  if (near) {
    // the wristband, amber
    const w0 = add(ha, mul(fd, -15));
    const band = new Path2D();
    capsule(band, w0, add(ha, mul(fd, -4)), 8.2, 7.6);
    parts.splice(2, 0, [band, C.amber]);
  }
  return parts;
}

function torsoParts(s: Skel, p: Pose): [Path2D, string][] {
  const B = BODY;
  const sp = s.spine;
  const fwd: P = [sp[1], -sp[0]]; // the spine's forward normal (in a y-up frame, perp(up) toward +x)
  const fw: P = fwd[0] >= 0 ? fwd : mul(fwd, -1);
  const tw = clamp01(p.twist);
  const at = (k: number) => add(s.pelvis, mul(sp, B.torso * k));
  const front = [22, 21, 25.5, 23].map((w, i) => lerp(w, [27, 27, 31, 29][i], tw));
  const back = [24, 20, 23, 21].map((w, i) => lerp(w, [27, 27, 31, 29][i], tw));
  const ks = [0.02, 0.38, 0.72, 0.98];
  const pts: P[] = [];
  for (let i = 0; i < 4; i++) pts.push(add(at(ks[i]), mul(fw, front[i])));
  pts.push(add(at(1.04), mul(fw, 8)));
  pts.push(add(at(1.04), mul(fw, -8)));
  for (let i = 3; i >= 0; i--) pts.push(add(at(ks[i]), mul(fw, -back[i])));
  const shirt = new Path2D();
  closedCurve(shirt, pts, 0.55);
  // the shorts' waist: a band over the pelvis
  const waist = new Path2D();
  const w0 = add(s.pelvis, mul(sp, -6));
  const w1 = add(s.pelvis, mul(sp, 16));
  const af = Math.abs(clamp(p.front, -1, 1));
  closedCurve(waist, [add(w0, mul(fw, 21)), add(w1, mul(fw, 22)), add(w1, mul(fw, -23 + af)), add(w0, mul(fw, -22 + af)), add(add(w0, mul(sp, -10)), mul(fw, -4 - af)), add(add(w0, mul(sp, -10)), mul(fw, 6 - af))], 0.5);
  const neck = new Path2D();
  capsule(neck, add(s.shoulder, mul(sp, -4)), add(s.neck, mul(dir(180 - s.headAng), B.neck)), 8.5, 8);
  return [
    [neck, C.skin],
    [shirt, C.shirt],
    [waist, C.slate],
  ];
}

/** the shirt's details: the collar's opening and the hem */
function torsoDetail(ctx: Ctx, ink: Ink, s: Skel, p: Pose) {
  const sp = s.spine;
  const fwd: P = [sp[1], -sp[0]];
  const fw: P = fwd[0] >= 0 ? fwd : mul(fwd, -1);
  const c = add(s.pelvis, mul(sp, BODY.torso * 0.985));
  // a V-ish collar line on the chest's front
  ctx.beginPath();
  // a turn's middle (square to the viewer): a V at the chest's middle
  const af = Math.abs(clamp(p.front, -1, 1));
  const a = add(c, mul(fw, lerp(6 + 6 * p.twist, -10, af)));
  const b = add(add(c, mul(sp, -13)), mul(fw, lerp(12 + 6 * p.twist, 0, af)));
  const d = add(add(c, mul(fw, lerp(19, 10, af))), mul(sp, -2));
  ctx.moveTo(a[0], a[1]);
  ctx.quadraticCurveTo(b[0], b[1], d[0], d[1]);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = ink.fine;
  ctx.stroke();
}

function headDraw(ctx: Ctx, ink: Ink, s: Skel, p: Pose, gaze: { yaw: number; pitch: number; look: P | null }) {
  const r = BODY.headR;
  const hc = s.head;
  // the face's turn: -1 back past the viewer .. 0 square to the viewer .. 1 profile forward
  const yaw = clamp(gaze.yaw + p.yaw, -0.8, 0.92);
  const ya = yaw * 72 * R; // the face's direction as an angle round the head
  const sy = Math.sin(ya);
  const side = sy >= 0 ? 1 : -1; // the side the face is on
  const back = -side;
  // (r4) the same, continuous through the front view, for what would otherwise jump when the face passes square to
  // the viewer (a turn, or the head following the pointer past him): sc the side, prof how far toward profile
  const sc = clamp(sy / 0.3, -1, 1);
  const prof = smooth(Math.abs(sy) / 0.5);
  const pitch = clamp(gaze.pitch, -1, 1);
  ctx.save();
  ctx.translate(hc[0], hc[1]);
  ctx.rotate(-(s.headAng + pitch * PITCH_DEG) * R);
  const rx = r * 0.92;
  const ry = r * 1.05;
  // a point on the head at angle a round it (0 square to the viewer) and height v (-1 chin .. 1 crown): its place and
  // how much it faces the viewer. The face is flatter than a ball, so features keep nearer the middle.
  const on = (a: number, v: number): [number, number, number] => {
    const cv = Math.sqrt(Math.max(0, 1 - v * v));
    return [rx * 0.9 * Math.sin(a) * cv, ry * v, Math.cos(a) * cv];
  };
  // the skull and jaw: an egg, the jaw narrowing toward the chin on the face's side
  const headPath = new Path2D();
  {
    const pts: P[] = [];
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * Math.PI * 2;
      let x = Math.cos(t) * rx;
      let y = Math.sin(t) * ry;
      if (y < 0) {
        const k = -y / ry;
        x *= 1 - 0.2 * k * k;
        x += sy * rx * 0.12 * k;
        y *= 1 + 0.05 * k;
      }
      pts.push([x, y]);
    }
    closedCurve(headPath, pts, 0.5);
  }
  // the hair's volume over the crown and the back, a little proud of the skull; seen from the front, a cap over the
  // crown (the two blend, so the face passing square to the viewer moves the hair instead of flipping it)
  const tuft = new Path2D();
  {
    const profile: P[] = [
      [side * rx * 0.55, ry * 0.62],
      [side * rx * 0.1, ry + 4],
      [back * rx * 0.62, ry * 0.9],
      [back * (rx + 4), ry * 0.32],
      [back * (rx + 1.5), -ry * 0.28],
      [back * rx * 0.55, -ry * 0.1],
      [back * rx * 0.1, ry * 0.4],
    ];
    const cap: P[] = [
      [side * (rx + 2.5), ry * 0.25],
      [side * rx * 0.72, ry * 0.82],
      [0, ry + 4.5],
      [back * rx * 0.72, ry * 0.82],
      [back * (rx + 2.5), ry * 0.25],
      [back * rx * 0.6, ry * 0.42],
      [side * rx * 0.6, ry * 0.42],
    ];
    closedCurve(
      tuft,
      profile.map((q, i) => [lerp(cap[i][0], q[0], prof), lerp(cap[i][1], q[1], prof)] as P),
      0.5,
    );
  }
  // the ears: at 100 degrees either side of the face, each drawn while it is on the near half (one in profile, both
  // seen from the front)
  const earA = ya - side * 100 * R;
  const ear = on(earA, -0.08);
  const ears = [earA, ya + side * 100 * R].map((a) => ({ a, at: on(a, -0.08), w: 5 + 2.5 * Math.abs(Math.cos(a)) })).filter((e) => e.at[2] > -0.35);
  // the nose on the face's line, standing off the outline as the face turns to profile
  const nose = on(ya, -0.12);
  const out = Math.abs(sy);
  // a hook: down the bridge and round the tip, open toward the far cheek; past three-quarters it stands off the outline
  const nosePath = new Path2D();
  {
    const nx = nose[0] + sc * out * 5;
    const ny = nose[1];
    nosePath.moveTo(nx - sc * 1.5, ny + 9);
    nosePath.quadraticCurveTo(nx + sc * (3 + out * 4), ny - 1, nx + sc * (1 + out * 3), ny - 4.5);
    nosePath.quadraticCurveTo(nx - sc * 1, ny - 6.5, nx - sc * 3.5, ny - 4);
  }
  // skull and hair's volume as one form
  group(ctx, ink, [
    [headPath, C.skin],
    [tuft, C.hair],
  ]);
  // the hair inside the outline: above the band, and behind the ear down to the nape
  const bandLo = 15;
  const bandHi = 23;
  ctx.save();
  ctx.clip(headPath);
  ctx.fillStyle = C.hair;
  ctx.fillRect(-rx - 6, bandHi - 1, rx * 2 + 12, ry + 10);
  {
    // behind the ear to the nape, narrowing to nothing as the face comes square to the viewer
    const ex = ear[0];
    const hb = new Path2D();
    hb.moveTo(ex + sc * 3, bandLo + 1);
    hb.quadraticCurveTo(ex + sc * 7, 2, ex + sc * 2, -10);
    hb.quadraticCurveTo(ex - sc * 4, -ry * 0.55, lerp(ex, -sc * (rx + 2), prof), -ry * 0.5);
    hb.lineTo(lerp(ex, -sc * (rx + 8), prof), bandHi + 4);
    hb.closePath();
    ctx.fill(hb);
  }
  // the headband round the head, curving with it
  const band = new Path2D();
  band.moveTo(-rx - 2, bandLo - 2);
  band.quadraticCurveTo(0, bandLo + 2.5, rx + 2, bandLo - 2);
  band.lineTo(rx + 2, bandHi - 2);
  band.quadraticCurveTo(0, bandHi + 2.5, -rx - 2, bandHi - 2);
  band.closePath();
  ctx.fillStyle = C.amber;
  ctx.fill(band);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = ink.fine;
  ctx.stroke(band);
  ctx.restore();
  // re-ink the skull's outline over the band's ends
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = ink.w;
  ctx.stroke(headPath);
  for (const e of ears) {
    const earPath = new Path2D();
    earPath.ellipse(e.at[0], e.at[1], e.w, 9.8, 0, 0, Math.PI * 2);
    group(ctx, ink, [[earPath, C.skin]]);
    // the inner fold, open toward the face
    const toFace = e.at[0] <= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.ellipse(e.at[0] + toFace * 1.2, e.at[1], e.w * 0.42, 5, 0, -Math.PI * 0.5, Math.PI * 0.5, toFace < 0);
    ctx.strokeStyle = C.skinShade;
    ctx.lineWidth = ink.fine * 1.2;
    ctx.stroke();
  }
  // the eyes (r4): a small white round each pupil, so where he looks reads at tile size (the pupil sits against the
  // white's edge toward what he looks at, the white showing on the other side). No ring round the white, which read as
  // glasses: the upper lid's line gives the eye its shape. Two, round the face's line at +-26 degrees, each drawn while
  // it faces the viewer; the upper lid comes down over the white.
  const look = gaze.look;
  // looking up, the lids lift with the eyes (under heavy lids it read as an eye-roll)
  const lids = clamp01(p.lids - Math.max(0, -pitch) * 0.3);
  for (const k of [-1, 1]) {
    const ea = ya + k * 26 * R;
    const e = on(ea, 0.02);
    if (e[2] < 0.12) continue;
    const fore = clamp01((e[2] - 0.12) / 0.5);
    const sw = 6.4 * (0.5 + 0.5 * e[2]); // the white's half-width, narrower as it turns away
    const sh = 6.0;
    const ex = e[0];
    const ey = e[1] - pitch * 2.2;
    // the pupil: a dot, against the white's edge toward the look (the head's own frame, y up)
    const pr = 3.4 * (sw / 6.4) + 0.4;
    const pv = 3.9;
    let v: P = [sy * 0.6, -pitch * 0.6];
    if (look) v = norm(sub(look, [ex, ey]));
    const lx = v[0] * Math.max(0, sw - pr * 0.8);
    const ly = v[1] * (sh - pv * 0.75);
    const white = new Path2D();
    white.ellipse(ex, ey, sw, sh, 0, 0, Math.PI * 2);
    ctx.save();
    ctx.fillStyle = C.eyeWhite;
    ctx.fill(white);
    ctx.clip(white);
    ctx.beginPath();
    ctx.ellipse(ex + lx, ey + ly, pr, pv, 0, 0, Math.PI * 2);
    ctx.fillStyle = C.ink;
    ctx.fill();
    const top = ey + sh;
    const yl = top - lids * sh * 2;
    if (lids > 0.01) {
      ctx.beginPath();
      ctx.rect(ex - sw - 2, yl, sw * 2 + 4, sh * 2 + 4);
      ctx.fillStyle = C.skin;
      ctx.fill();
    }
    ctx.restore();
    // the upper lid's line, always: along the white's top, or the lid's edge where it is down
    // open, it arches along the white's top; as the lid comes down its edge sags a little, as a lid over a ball does
    ctx.beginPath();
    const kl = smooth((lids - 0.04) / 0.16);
    const yEnd = lerp(top - 3.2, yl + 0.6, kl);
    const yMid = lerp(top + 1.8, yl - 1.4, kl);
    ctx.moveTo(ex - sw - 0.8, yEnd);
    ctx.quadraticCurveTo(ex, yMid, ex + sw + 0.8, yEnd);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = ink.fine * 1.7;
    ctx.lineCap = 'round';
    ctx.stroke();
    // the brow
    const by = ey + sh + 4.5 + p.brows * 3;
    ctx.beginPath();
    ctx.moveTo(ex - sw * 1.05, by - 1.2);
    ctx.quadraticCurveTo(ex, by + 1.8 + p.brows * 0.6, ex + sw * 1.05, by - 1.2 - k * side * p.brows * 0.8);
    ctx.strokeStyle = C.hair;
    ctx.lineWidth = 1.6 + 1.8 * fore;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = ink.fine * 1.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(nosePath);
  // a cheek, warm, on the side toward us
  {
    const ck = on(ya - sc * 22 * R, -0.36);
    if (ck[2] > 0.3) {
      ctx.beginPath();
      ctx.ellipse(ck[0], ck[1], 6, 3.4, 0, 0, Math.PI * 2);
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = C.cheek;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  // the mouth
  {
    const m = on(ya, -0.5);
    const mw = 7 * (0.55 + 0.45 * m[2]);
    const mx = m[0] + sy * 1.5;
    const my = m[1];
    ctx.beginPath();
    if (p.mouth > 0.15) {
      ctx.ellipse(mx, my, mw * 0.6, 2.5 + 4.5 * p.mouth, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#6b3027';
      ctx.fill();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = ink.fine;
      ctx.stroke();
    } else {
      const smile = clamp(-p.mouth, 0, 1);
      ctx.moveTo(mx - mw, my + smile * 2);
      ctx.quadraticCurveTo(mx, my - 2 - smile * 4, mx + mw, my + smile * 2.5);
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = ink.fine * 1.3;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The racket: frame, strings, throat, grip. In his frame. */
function racketDraw(ctx: Ctx, ink: Ink, s: Skel) {
  const B = BODY;
  const { grip, dir: d } = s.racket;
  const n = perp(d);
  const butt = add(grip, mul(d, -14));
  const throat0 = add(grip, mul(d, B.grip * 0.35));
  const head0 = add(throat0, mul(d, B.throat));
  const hc = add(head0, mul(d, B.rHeadL * 0.5));
  const ang = Math.atan2(d[1], d[0]);
  // handle
  const handle = new Path2D();
  capsule(handle, butt, throat0, 5.2, 4.2);
  // throat: two arms opening to the head
  const th = new Path2D();
  const tA = add(head0, mul(n, B.rHeadW * 0.3));
  const tB = add(head0, mul(n, -B.rHeadW * 0.3));
  th.moveTo(throat0[0], throat0[1]);
  th.quadraticCurveTo(...add(throat0, add(mul(d, 10), mul(n, 6))), tA[0], tA[1]);
  th.moveTo(throat0[0], throat0[1]);
  th.quadraticCurveTo(...add(throat0, add(mul(d, 10), mul(n, -6))), tB[0], tB[1]);
  // head: the frame's ring
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // outline under
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 7 + ink.w * 2;
  ctx.stroke(th);
  ctx.beginPath();
  ctx.ellipse(hc[0], hc[1], B.rHeadL * 0.5, B.rHeadW * 0.5, ang, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = ink.w * 2;
  ctx.stroke(handle);
  // strings
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(hc[0], hc[1], B.rHeadL * 0.5 - 3, B.rHeadW * 0.5 - 3, ang, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(250, 247, 246, 0.35)';
  ctx.fill();
  ctx.strokeStyle = C.strings;
  ctx.lineWidth = ink.fine;
  ctx.beginPath();
  for (let i = -4; i <= 4; i++) {
    const o = add(hc, mul(n, i * 6.2));
    ctx.moveTo(...add(o, mul(d, -50)));
    ctx.lineTo(...add(o, mul(d, 50)));
  }
  for (let i = -5; i <= 5; i++) {
    const o = add(hc, mul(d, i * 7));
    ctx.moveTo(...add(o, mul(n, -40)));
    ctx.lineTo(...add(o, mul(n, 40)));
  }
  ctx.stroke();
  ctx.restore();
  // frame and throat fill
  ctx.strokeStyle = C.slate;
  ctx.lineWidth = 7;
  ctx.stroke(th);
  ctx.beginPath();
  ctx.ellipse(hc[0], hc[1], B.rHeadL * 0.5, B.rHeadW * 0.5, ang, 0, Math.PI * 2);
  ctx.stroke();
  // a band of amber at the head's top, the frame's paint
  ctx.beginPath();
  ctx.ellipse(hc[0], hc[1], B.rHeadL * 0.5, B.rHeadW * 0.5, ang, -0.5, 0.5);
  ctx.strokeStyle = C.amber;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.fillStyle = C.shirt;
  ctx.fill(handle);
  // grip wrap lines
  ctx.beginPath();
  for (let i = 1; i < 5; i++) {
    const o = add(butt, mul(d, i * 7));
    ctx.moveTo(...add(o, mul(n, -4.6)));
    ctx.lineTo(...add(add(o, mul(d, 3)), mul(n, 4.6)));
  }
  ctx.strokeStyle = C.sole;
  ctx.lineWidth = ink.fine;
  ctx.stroke();
  ctx.restore();
}

/** The chair, in profile: back on the left, facing right. In scene units. `part`: 'back' its far legs and frame,
 *  'front' the seat, near legs and towel. */
export function drawChair(ctx: Ctx, ink: Ink, cx: number, part: 'back' | 'front') {
  const g = FLOOR;
  const seatY = g - CHAIR.seat;
  const x0 = cx - CHAIR.depth * 0.5;
  const x1 = cx + CHAIR.depth * 0.5;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (part === 'back') {
    // the far legs, a step deeper (higher on the floor), and the far back post
    const parts: [Path2D, string][] = [];
    const legF = new Path2D();
    capsule(legF, [x1 - 10, seatY + 6], [x1 - 6, g - 12], 3.6, 3.6);
    const legB = new Path2D();
    capsule(legB, [x0 + 8, seatY + 6], [x0 + 4, g - 12], 3.6, 3.6);
    const post = new Path2D();
    capsule(post, [x0 + 6, seatY + 4], [x0 - 10, seatY - CHAIR.back + 6], 3.6, 3.6);
    parts.push([legF, C.frameShade], [legB, C.frameShade], [post, C.frameShade]);
    group(ctx, ink, parts);
  } else {
    // the back's pad, leaning back a little; the seat's pad; near legs and the rail
    const lean = 0.12;
    const bx0 = x0 - 2;
    const backPad = new Path2D();
    closedCurve(
      backPad,
      [
        [bx0 - 2, seatY - 18],
        [bx0 + 12, seatY - 18],
        [bx0 + 12 - CHAIR.back * lean, seatY - CHAIR.back],
        [bx0 - 2 - CHAIR.back * lean, seatY - CHAIR.back],
      ],
      0.15,
    );
    const seat = new Path2D();
    closedCurve(seat, [[x0 - 4, seatY - 2], [x1 + 4, seatY - 2], [x1 + 4, seatY + 10], [x0 - 4, seatY + 10]], 0.15);
    const legF = new Path2D();
    capsule(legF, [x1 - 4, seatY + 8], [x1 + 2, g + 6], 3.8, 3.8);
    const legB = new Path2D();
    capsule(legB, [x0 + 4, seatY + 8], [x0 - 2, g + 6], 3.8, 3.8);
    const post = new Path2D();
    capsule(post, [x0 + 2, seatY + 6], [x0 - 2 - CHAIR.back * lean + 6, seatY - CHAIR.back + 4], 3.8, 3.8);
    const rail = new Path2D();
    capsule(rail, [x0 + 1, g - 30], [x1 - 1, g - 30], 2.6, 2.6);
    group(ctx, ink, [
      [rail, C.frame],
      [legF, C.frame],
      [legB, C.frame],
      [post, C.frame],
    ]);
    group(ctx, ink, [[backPad, C.pad]]);
    group(ctx, ink, [[seat, C.pad]]);
  }
  ctx.restore();
}

/** The bottle beside the chair, a step nearer than it: drawn after him. */
export function drawChairProps(ctx: Ctx, ink: Ink, cx: number) {
  const g = FLOOR;
  const seatY = g - CHAIR.seat;
  const x0 = cx - CHAIR.depth * 0.5;
  ctx.save();
  // the bottle, on the floor at the chair's foot, a step nearer than the chair
  const bx = x0 - 40;
  const by = g + 10;
  const bottle = new Path2D();
  closedCurve(bottle, [[bx - 11, by], [bx + 11, by], [bx + 11, by - 56], [bx + 6, by - 64], [bx - 6, by - 64], [bx - 11, by - 56]], 0.2);
  const cap = new Path2D();
  closedCurve(cap, [[bx - 6, by - 63], [bx + 6, by - 63], [bx + 6, by - 74], [bx - 6, by - 74]], 0.2);
  group(ctx, ink, [[bottle, C.slate], [cap, C.shirt]]);
  ctx.beginPath();
  ctx.moveTo(bx - 11, by - 22);
  ctx.lineTo(bx + 11, by - 22);
  ctx.moveTo(bx - 11, by - 38);
  ctx.lineTo(bx + 11, by - 38);
  ctx.strokeStyle = C.shirt;
  ctx.lineWidth = ink.fine * 1.4;
  ctx.stroke();
  ctx.restore();
}

/** The board behind the court, on two posts from the floor's far edge: the stadium's screen, showing the model's call
 *  (the tile's still, which is the loop's last frame). Drawn only once the picture has loaded. */
export const BOARD = { x: 500, y: 142, w: 500, h: 281.25 };
export function drawBoard(ctx: Ctx, ink: Ink, img: CanvasImageSource | null) {
  const { x, y, w, h } = BOARD;
  const pad = 9;
  ctx.save();
  ctx.lineJoin = 'round';
  // posts
  const posts = [x + w * 0.14, x + w * 0.86].map((px) => {
    const p = new Path2D();
    p.rect(px - 5, y + h, 10, FLOOR - 46 - (y + h) + 2);
    return [p, '#3a4552'] as [Path2D, string];
  });
  group(ctx, ink, posts);
  // bezel
  const bez = new Path2D();
  bez.roundRect(x - pad, y - pad, w + pad * 2, h + pad * 2, 6);
  group(ctx, ink, [[bez, '#26313d']]);
  if (img) ctx.drawImage(img, x, y, w, h);
  else {
    ctx.fillStyle = C.ground;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** The floor: a band of the court's surround from the floor's far edge to the frame's foot, and a court line. */
export function drawFloor(ctx: Ctx, ink: Ink) {
  ctx.fillStyle = C.court;
  ctx.fillRect(0, FLOOR - 46, W, H - FLOOR + 46);
  ctx.fillStyle = C.courtLine;
  ctx.fillRect(0, FLOOR - 26, W, 5);
}

/** A ball at (x, y) in scene units, its seam turned by `spin`, squashed along `squash` ([amount 0..1, angle]). */
export function drawBall(ctx: Ctx, ink: Ink, x: number, y: number, spin = 0, squash: [number, number] = [0, 0], r = BODY.ballR) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(squash[1]);
  ctx.scale(1 + squash[0] * 0.35, 1 - squash[0] * 0.3);
  ctx.rotate(-squash[1]);
  ctx.beginPath();
  ctx.arc(0, 0, r + ink.w, 0, Math.PI * 2);
  ctx.fillStyle = C.ink;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = C.ball;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.rotate(spin);
  ctx.beginPath();
  ctx.arc(-r * 1.25, 0, r * 0.95, -0.9, 0.9);
  ctx.moveTo(r * 1.25 + Math.cos(Math.PI - 0.9) * r * 0.95, Math.sin(Math.PI - 0.9) * r * 0.95);
  ctx.arc(r * 1.25, 0, r * 0.95, Math.PI - 0.9, Math.PI + 0.9);
  ctx.strokeStyle = C.seam;
  ctx.lineWidth = Math.max(ink.fine * 1.4, r * 0.16);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/** His shadow on the floor: a flat ellipse under the pelvis, narrowing as he lifts. */
function shadow(ctx: Ctx, x0: number, x1: number, lift: number) {
  const cx = (x0 + x1) / 2;
  const rw = Math.max(30, (x1 - x0) / 2 + 26) * (1 - Math.min(0.4, lift / 300));
  ctx.beginPath();
  ctx.ellipse(cx, FLOOR + 2, rw, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = C.shadow;
  ctx.fill();
}

export interface Gaze {
  /** the head's turn from the gaze (-1..1) and its pitch (-1 up .. 1 down) */
  yaw: number;
  pitch: number;
  /** what he looks at, in scene units, or null */
  at: P | null;
}

/** Draw him at anchor x (scene units), facing f (1 right, -1 left), in pose p. */
export function drawFigure(ctx: Ctx, ink: Ink, ax: number, f: 1 | -1, p: Pose, gaze: Gaze) {
  const s = solve(p);
  // the floor shadow, in scene space
  const fx0 = ax + f * Math.min(s.ankleF[0], s.ankleB[0], s.pelvis[0]);
  const fx1 = ax + f * Math.max(s.ankleF[0], s.ankleB[0], s.pelvis[0]);
  shadow(ctx, Math.min(fx0, fx1), Math.max(fx0, fx1), Math.min(s.ankleF[1], s.ankleB[1]) - BODY.ankle);
  ctx.save();
  ctx.translate(ax, FLOOR);
  ctx.scale(f, -1);
  // what he looks at, in the head's own frame (the head is drawn rotated by its angle)
  let look: P | null = null;
  if (gaze.at) {
    const lx = (gaze.at[0] - ax) * f;
    const ly = FLOOR - gaze.at[1];
    const d = sub([lx, ly], s.head);
    const a = (s.headAng + clamp(gaze.pitch, -1, 1) * PITCH_DEG) * R;
    // rotate by +a (the head is drawn rotated by -a)
    look = [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a)];
  }
  const g2 = { yaw: gaze.yaw, pitch: gaze.pitch, look };
  const heelB = p.heelB;
  // back to front
  if (p.rBack > 0.5) racketDraw(ctx, ink, s);
  group(ctx, ink, armParts(s, false, p));
  group(ctx, ink, legParts(s, false, p, heelB));
  shoeDetail(ctx, ink, s, false, heelB, p.front);
  group(ctx, ink, torsoParts(s, p));
  torsoDetail(ctx, ink, s, p);
  group(ctx, ink, legParts(s, true, p, 0));
  shoeDetail(ctx, ink, s, true, 0, p.front);
  if (p.lap > 0.5 && p.rBack <= 0.5) racketDraw(ctx, ink, s);
  if (p.behind > 0.5) {
    group(ctx, ink, armParts(s, true, p));
    headDraw(ctx, ink, s, p, g2);
  } else {
    headDraw(ctx, ink, s, p, g2);
    if (p.lap <= 0.5 && p.rBack <= 0.5) racketDraw(ctx, ink, s);
    group(ctx, ink, armParts(s, true, p));
    // the fingers round the grip
    if (p.lap < 0.5) gripFingers(ctx, ink, s);
  }
  ctx.restore();
  return s;
}

function gripFingers(ctx: Ctx, ink: Ink, s: Skel) {
  const d = s.racket.dir;
  const n = perp(d);
  const c = add(s.handF, mul(norm(sub(s.handF, s.elbowF)), 5));
  ctx.beginPath();
  for (const k of [-3.5, 0.5, 4.5]) {
    const o = add(c, mul(d, k));
    ctx.moveTo(...add(o, mul(n, 3)));
    ctx.lineTo(...add(o, mul(n, 7.5)));
  }
  ctx.strokeStyle = C.skinShade;
  ctx.lineWidth = ink.fine;
  ctx.stroke();
}

/** a point in his frame to scene units */
export function toScene(ax: number, f: 1 | -1, p: P): P {
  return [ax + f * p[0], FLOOR - p[1]];
}
