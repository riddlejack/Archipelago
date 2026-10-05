// The cast, drawn: the fisherman. Modelled on Jack's father in DSC_8152 (August 9, 2025): bareheaded, dark hair,
// sunglasses, a light blue shirt with the sleeves rolled to the forearm, tucked into jeans with a belt, a watch on the
// left wrist, standing square on the bank with his feet apart, the right foot back. (The photograph shows no hat; one
// can be put on him with the `hat` option.)
//
// The rig is a skeleton in metres (x forward, y up, z toward the viewer), 1.8 m tall: pelvis, a spine that leans and
// turns, two-bone arms and legs solved to the hands and the planted feet (the feet never move), a head that looks
// along the line. It is drawn in the pen hand of the place: every part a closed form whose silhouette clears what is
// behind it (so the drawing is never seen through him), a contour heavier on the side away from the sun at the upper
// left, and shade laid in short cross-contour strokes that ride on the part (keyed to the part, never re-randomised,
// so nothing shimmers while he moves). The shirt's shade is in the second ink, the blue of his shirt; the jeans' in
// the same blue, closer, with the drawing's ink in the deepest folds.
//
// Parts are drawn back to front: the far arm, the far leg, the seat of his jeans, the near leg, the shirt, the head,
// the near arm, the rod, the rod hand. The line and the rings are drawn by the caller after him.
import { FEET, M, NEAR_DROP } from './_wyoming-cast-sheet';
import { type Pose, type V3, rodPoints, ROD } from './_wyoming-cast-line';

export type P2 = [number, number];
export const proj = (p: V3): P2 => [FEET.x - p[0] * M, FEET.y - p[1] * M + p[2] * NEAR_DROP * M];

// --- the skeleton ---------------------------------------------------------------------------------------------
const THIGH = 0.44;
const SHIN = 0.43;
const UPPER = 0.3;
const FORE = 0.33; // elbow to the middle of the fist
const SH_W = 0.18;
const FOOT_F: V3 = [0.17, 0.085, -0.12]; // the left (far) ankle, forward
const FOOT_B: V3 = [-0.15, 0.085, 0.13]; // the right (near) ankle, back
const FOOT_F_DIR = 0.12; // rad: the front foot points nearly at the water
const FOOT_B_DIR = 0.75; // rad: the back foot turned out toward the viewer

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));

/** two-bone reach from a to b, the middle joint bending toward `pole` */
function ik(a: V3, b: V3, l1: number, l2: number, pole: V3): V3 {
  const ab = sub(b, a);
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, len(ab)));
  const u = norm(ab);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = sub(pole, mul(u, dot(pole, u)));
  p = norm(p);
  return add(add(a, mul(u, x)), mul(p, h));
}

export interface Skeleton {
  pelvis: V3;
  hipL: V3;
  hipR: V3;
  kneeL: V3;
  kneeR: V3;
  ankleL: V3;
  ankleR: V3;
  neck: V3;
  head: V3;
  shL: V3;
  shR: V3;
  elL: V3;
  elR: V3;
  handL: V3;
  handR: V3;
  /** the spine's lean (rad, forward +) and the head's pitch */
  lean: number;
  pitch: number;
  twist: number;
}

export function skeleton(p: Pose): Skeleton {
  const pelvis: V3 = [p.px, 0.9 - p.kn, 0];
  const yawP = p.tw * 0.35;
  const hipL = add(pelvis, [Math.sin(yawP) * 0.095, 0, -Math.cos(yawP) * 0.095]);
  const hipR = add(pelvis, [-Math.sin(yawP) * 0.095, 0, Math.cos(yawP) * 0.095]);
  const kneeL = ik(hipL, FOOT_F, THIGH, SHIN, [1, 0.1, -0.1]);
  const kneeR = ik(hipR, FOOT_B, THIGH, SHIN, [1, 0.05, 0.35]);
  const lean = p.ln;
  const neck = add(pelvis, [Math.sin(lean) * 0.58, Math.cos(lean) * 0.58, 0]);
  const tw = p.tw;
  const shR = add(neck, [-Math.sin(tw) * SH_W - 0.015, -0.035, Math.cos(tw) * SH_W]);
  const shL = add(neck, [Math.sin(tw) * SH_W - 0.015, -0.035, -Math.cos(tw) * SH_W]);
  const handR: V3 = [p.hx, p.hy, p.hz];
  const handL: V3 = [p.lhx, p.lhy, p.lhz];
  const elR = ik(shR, handR, UPPER, FORE, [0.3, -1, 0.55]);
  const elL = ik(shL, handL, UPPER, FORE, [-0.2, -1, -0.25]);
  const pitch = p.hd + lean * 0.4;
  const head = add(neck, [Math.sin(lean * 0.6) * 0.07 + 0.018, 0.045, 0]);
  return { pelvis, hipL, hipR, kneeL, kneeR, ankleL: FOOT_F, ankleR: FOOT_B, neck, head, shL, shR, elL, elR, handL, handR, lean, pitch, twist: tw };
}

// --- the pen ---------------------------------------------------------------------------------------------------
export interface PenStroke {
  pts: number[];
  w: number;
  ink: 0 | 1;
  a: number;
}
export interface Part {
  name: string;
  erase: number[][];
  strokes: PenStroke[];
}

/** the sun at the upper left: a contour facing away from it is in shade */
const LIGHT: P2 = [-0.78, -0.62];
const PX = M; // sheet px a metre

class Pen {
  parts: Part[] = [];
  cur!: Part;
  begin(name: string) {
    this.cur = { name, erase: [], strokes: [] };
    this.parts.push(this.cur);
  }
  line(pts: number[], w: number, ink: 0 | 1 = 0, a = 1) {
    if (pts.length >= 4) this.cur.strokes.push({ pts, w, ink, a });
  }
  erase(poly: number[]) {
    this.cur.erase.push(poly);
  }
}

/** a stable pseudo-random value for a part and an index (so hatching never shimmers) */
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

interface TubeOpts {
  /** contour weight on the light and shade sides */
  wl?: number;
  ws?: number;
  /** caps drawn at A, B (a joint inside another part is left open) */
  capA?: boolean;
  capB?: boolean;
  /** shade: spacing (sheet px), depth (share of the radius from the shaded edge), ink */
  hatch?: { gap: number; depth: number; ink: 0 | 1; w?: number; a?: number; slant?: number };
  /** a second, darker shade */
  hatch2?: { gap: number; depth: number; ink: 0 | 1; w?: number; a?: number; slant?: number };
  seed: number;
  /** the contour's lit side broken (a gap of paper in the light) */
  brokenLit?: boolean;
}

/** A limb as a tapered tube between two sheet points of radii rA and rB (sheet px). */
function tube(pen: Pen, A: P2, B: P2, rA: number, rB: number, o: TubeOpts) {
  const dx = B[0] - A[0];
  const dy = B[1] - A[1];
  const L = Math.hypot(dx, dy) || 1e-3;
  const d: P2 = [dx / L, dy / L];
  let n: P2 = [-d[1], d[0]];
  // n is the shaded side
  if (n[0] * LIGHT[0] + n[1] * LIGHT[1] > 0) n = [-n[0], -n[1]];
  const side = (s: number, r0: number, r1: number) => {
    const out: number[] = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const r = r0 + (r1 - r0) * t;
      out.push(A[0] + dx * t + n[0] * r * s, A[1] + dy * t + n[1] * r * s);
    }
    return out;
  };
  const cap = (C: P2, r: number, dir: number) => {
    // a half circle beyond the end C, from the shaded side round to the lit side
    const out: number[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI;
      const c = Math.cos(a);
      const s = Math.sin(a);
      out.push(C[0] + n[0] * r * c + d[0] * r * s * dir, C[1] + n[1] * r * c + d[1] * r * s * dir);
    }
    return out;
  };
  // the clearing: the whole form with round ends
  const shade = side(1, rA, rB);
  const lit = side(-1, rA, rB);
  const capB = cap(B, rB, 1);
  const capA = cap(A, rA, -1);
  const litRev: number[] = [];
  for (let i = lit.length - 2; i >= 0; i -= 2) litRev.push(lit[i], lit[i + 1]);
  pen.erase([...shade, ...capB.slice(2, -2), ...litRev, ...capA.slice(2, -2)]);
  // the contour
  pen.line(shade, o.ws ?? 0.95);
  if (o.brokenLit) {
    const cut = 2 + Math.floor(hash(o.seed, 1) * 3) * 2;
    pen.line(lit.slice(0, cut), o.wl ?? 0.55);
    pen.line(lit.slice(cut + 2), o.wl ?? 0.55);
  } else pen.line(lit, o.wl ?? 0.55);
  if (o.capB) pen.line(capB, ((o.ws ?? 0.8) + (o.wl ?? 0.55)) / 2);
  if (o.capA) pen.line(capA, ((o.ws ?? 0.8) + (o.wl ?? 0.55)) / 2);
  // shade: cross-contour strokes from the shaded edge in, bowed like the form's section, slanted a little
  for (const h of [o.hatch, o.hatch2]) {
    if (!h) continue;
    const count = Math.max(1, Math.floor(L / h.gap));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5 + (hash(o.seed, k) - 0.5) * 0.3) / count;
      const r = rA + (rB - rA) * t;
      const cx = A[0] + dx * t;
      const cy = A[1] + dy * t;
      const depth = h.depth * (0.8 + 0.4 * hash(o.seed + 3, k));
      const sl = (h.slant ?? 0.35) * r;
      const x0 = cx + n[0] * r * 0.92;
      const y0 = cy + n[1] * r * 0.92;
      const x1 = cx + n[0] * r * (0.92 - 2 * depth) + d[0] * sl;
      const y1 = cy + n[1] * r * (0.92 - 2 * depth) + d[1] * sl;
      const mx = (x0 + x1) / 2 + d[0] * r * 0.18;
      const my = (y0 + y1) / 2 + d[1] * r * 0.18;
      pen.line([x0, y0, mx, my, x1, y1], h.w ?? 0.42, h.ink, h.a ?? 1);
    }
  }
}

/** A frame in the sheet: origin, `up` (unit), `fwd` (unit, toward his front); local metres to sheet px */
interface Frame2 {
  o: P2;
  up: P2;
  fwd: P2;
}
const frameAt = (o: P2, up: P2): Frame2 => {
  const l = Math.hypot(up[0], up[1]) || 1;
  const u: P2 = [up[0] / l, up[1] / l];
  // he faces sheet-left: forward is up turned a quarter to the left
  return { o, up: u, fwd: [u[1], -u[0]] };
};
const loc = (F: Frame2, x: number, y: number): P2 => [F.o[0] + (F.fwd[0] * x + F.up[0] * y) * PX, F.o[1] + (F.fwd[1] * x + F.up[1] * y) * PX];
const path = (F: Frame2, pts: [number, number][]) => pts.flatMap(([x, y]) => loc(F, x, y));
/** the shirt's forms are drawn a little turned toward the viewer (wider) and set on a belt at the waist */
const pathT = (F: Frame2, pts: [number, number][]) => pts.flatMap(([x, y]) => loc(F, x * 1.22, 0.05 + y * 0.91));
const pathS = (F: Frame2, pts: [number, number][]) => pts.flatMap(([x, y]) => loc(F, x * 1.18, y + 0.045 * Math.max(0, Math.min(1, (y + 0.14) / 0.2))));
/** the head a shade larger than life, as an illustrator draws a small figure */
const HK = 1.14;
const pathH = (F: Frame2, pts: [number, number][]) => pts.flatMap(([x, y]) => loc(F, x * HK, y * HK));

/** a smooth closed outline through local points (Catmull-Rom, a few points between each) */
function smoothPath(pts: [number, number][], closed: boolean, per = 3): [number, number][] {
  const out: [number, number][] = [];
  const n = pts.length;
  const get = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

// --- the forms, in their own frames (metres) -------------------------------------------------------------------
// the shirt, from the belt up: his front at +x (toward the water), his back at -x
const SHIRT: [number, number][] = [
  [0.112, 0.055],
  [0.128, 0.12],
  [0.136, 0.22],
  [0.134, 0.32],
  [0.124, 0.41],
  [0.112, 0.478],
  [0.085, 0.53],
  [0.045, 0.556],
  [-0.04, 0.562],
  [-0.095, 0.535],
  [-0.128, 0.475],
  [-0.136, 0.39],
  [-0.128, 0.28],
  [-0.118, 0.18],
  [-0.108, 0.1],
  [-0.104, 0.055],
];
// the seat of his jeans, belt to crotch
const SEAT: [number, number][] = [
  [0.116, 0.06],
  [0.122, 0.0],
  [0.112, -0.07],
  [0.07, -0.13],
  [-0.05, -0.14],
  [-0.118, -0.09],
  [-0.128, -0.02],
  [-0.108, 0.06],
];
// the head in profile, from the nape round the crown to the throat (origin at the top of the neck)
const HEAD: [number, number][] = [
  [-0.055, 0.0],
  [-0.075, 0.045],
  [-0.092, 0.1],
  [-0.085, 0.155],
  [-0.055, 0.2],
  [-0.005, 0.222],
  [0.045, 0.214],
  [0.08, 0.18],
  [0.092, 0.142],
  [0.094, 0.118],
  [0.113, 0.088],
  [0.097, 0.075],
  [0.099, 0.058],
  [0.094, 0.042],
  [0.09, 0.022],
  [0.068, 0.006],
  [0.035, 0.0],
];
// the dark hair over the crown and the back of the head
const HAIR: [number, number][] = [
  [-0.07, 0.07],
  [-0.096, 0.11],
  [-0.088, 0.165],
  [-0.058, 0.208],
  [-0.004, 0.232],
  [0.05, 0.224],
  [0.088, 0.19],
  [0.084, 0.17],
  [0.05, 0.188],
  [0.01, 0.18],
  [-0.02, 0.15],
  [-0.03, 0.105],
  [-0.05, 0.075],
];
// a shoe in its own frame: x along the foot, y up, origin at the ankle
const SHOE: [number, number][] = [
  [-0.075, -0.06],
  [0.16, -0.085],
  [0.205, -0.07],
  [0.2, -0.045],
  [0.12, -0.02],
  [0.05, 0.0],
  [0.0, 0.03],
  [-0.06, 0.02],
  [-0.085, -0.03],
];

export interface PaintOpts {
  hat?: boolean;
}

/** Draw him (into Parts: clearings and strokes in sheet px) for a pose. */
export function paint(p: Pose, opts: PaintOpts = {}): { parts: Part[]; sk: Skeleton; rod: P2[]; tip: P2; box: [number, number, number, number] } {
  const sk = skeleton(p);
  const pen = new Pen();
  const P = proj;
  const r = (m: number) => m * PX;

  // --- the far arm (the line hand): behind the shirt ---
  pen.begin('armL');
  tube(pen, P(sk.shL), P(sk.elL), r(0.05), r(0.044), { ws: 0.75, wl: 0.6, seed: 11, hatch: { gap: 1.0, depth: 0.7, ink: 1, w: 0.42 } });
  const cuffL = lerp3(sk.elL, sk.handL, 0.45);
  tube(pen, P(sk.elL), P(cuffL), r(0.044), r(0.04), { ws: 0.75, wl: 0.6, seed: 12, hatch: { gap: 1.0, depth: 0.7, ink: 1, w: 0.42 } });
  tube(pen, P(cuffL), P(sk.handL), r(0.03), r(0.026), { ws: 0.7, wl: 0.5, seed: 13, capB: false, hatch: { gap: 1.4, depth: 0.45, ink: 0, w: 0.38, a: 0.7 } });
  cuffBand(pen, P(sk.elL), P(cuffL), r(0.046));
  // the watch at the wrist
  {
    const w0 = P(lerp3(sk.elL, sk.handL, 0.86));
    const w1 = P(lerp3(sk.elL, sk.handL, 0.92));
    pen.line([w0[0], w0[1], w1[0], w1[1]], 2.0, 0, 1);
  }
  fist(pen, P(sk.handL), P(add(sk.handL, sub(sk.handL, sk.elL))), r(0.042), 21);

  // --- the far leg ---
  pen.begin('legL');
  leg(pen, P(sk.hipL), P(sk.kneeL), P(sk.ankleL), 31, true);
  shoe(pen, sk.ankleL, FOOT_F_DIR, 41, true);

  // --- the seat of the jeans, and the near leg ---
  const pelvisS = P(sk.pelvis);
  const neckS = P(sk.neck);
  const Ft = frameAt(pelvisS, [neckS[0] - pelvisS[0], neckS[1] - pelvisS[1]]);
  pen.begin('seat');
  {
    const out = smoothPath(SEAT, true, 3);
    pen.erase(pathS(Ft, out));
    const back = smoothPath(SEAT.slice(4), false, 4);
    pen.line(pathS(Ft, back), 0.85);
    pen.line(pathS(Ft, smoothPath(SEAT.slice(0, 4), false, 4)), 0.6);
    // the back pocket and the yoke's seam; the front pocket's curve
    pen.line(pathS(Ft, [[-0.122, 0.035], [-0.07, 0.022], [-0.03, 0.03]]), 0.4, 1);
    pen.line(pathS(Ft, [[-0.112, -0.005], [-0.06, -0.012], [-0.058, -0.075], [-0.11, -0.07]]), 0.4, 1, 0.9);
    pen.line(pathS(Ft, [[0.112, 0.045], [0.07, 0.0], [0.068, -0.03]]), 0.4, 1, 0.9);
    // the denim's tone across the seat (as on the legs), closer and longer toward the back, in shade
    for (let k = 0; k < 13; k++) {
      const y = 0.055 - k * 0.0145;
      const xb = -0.118 + 0.002 * k;
      const xf = 0.1 - (k > 8 ? (k - 8) * 0.012 : 0);
      pen.line(pathS(Ft, [[xb, y], [xb + 0.06, y - 0.01], [xb + 0.11, y - 0.008]]), 0.42, 1);
      if (k % 2 === 0) pen.line(pathS(Ft, [[xf - 0.07, y - 0.004], [xf - 0.02, y - 0.012]]), 0.4, 1, 0.75);
    }
  }
  pen.begin('legR');
  leg(pen, P(sk.hipR), P(sk.kneeR), P(sk.ankleR), 33, false);
  shoe(pen, sk.ankleR, FOOT_B_DIR, 43, false);

  // --- the shirt ---
  pen.begin('shirt');
  {
    const out = smoothPath(SHIRT, true, 3);
    pen.erase(pathT(Ft, out));
    // the front (lit) contour broken at the chest, the back (shade) heavier
    const front = smoothPath(SHIRT.slice(0, 8), false, 3);
    pen.line(pathT(Ft, front.slice(0, 7)), 0.62);
    pen.line(pathT(Ft, front.slice(9)), 0.6);
    pen.line(pathT(Ft, smoothPath(SHIRT.slice(8), false, 3)), 1.05);
    // the collar open at the throat
    pen.line(pathT(Ft, [[0.045, 0.556], [0.07, 0.515], [0.052, 0.5]]), 0.5);
    pen.line(pathT(Ft, [[-0.03, 0.566], [-0.005, 0.528], [0.03, 0.535]]), 0.5);
    // the placket and its buttons, down his front
    pen.line(pathT(Ft, [[0.088, 0.5], [0.112, 0.4], [0.122, 0.28], [0.118, 0.16], [0.108, 0.08]]), 0.36, 1, 0.8);
    // the shirt bloused over the belt: a few folds
    pen.line(pathT(Ft, [[0.1, 0.11], [0.06, 0.085], [0.02, 0.09]]), 0.42, 1);
    pen.line(pathT(Ft, [[-0.1, 0.12], [-0.06, 0.09], [-0.02, 0.1]]), 0.42, 1);
    pen.line(pathT(Ft, [[-0.04, 0.2], [-0.07, 0.15], [-0.08, 0.1]]), 0.4, 1, 0.8);
    // the side seam
    pen.line(pathT(Ft, [[-0.02, 0.43], [-0.025, 0.3], [-0.02, 0.16], [-0.015, 0.08]]), 0.36, 1, 0.7);
    // shade down his back: curved strokes in blue, longer toward the waist and under the shoulder blade
    for (let k = 0; k < 26; k++) {
      const y = 0.08 + k * 0.0175;
      const xb = edgeAt(SHIRT.slice(8), y);
      const deep = 0.035 + 0.035 * Math.abs(Math.sin(k * 0.37 + 0.5)) + (y < 0.2 ? 0.02 : 0);
      pen.line(pathT(Ft, [[xb + 0.006, y], [xb + deep * 0.6, y - 0.006], [xb + deep, y - 0.004]]), 0.42, 1);
    }
    // and a little under the chest's curve, in the light
    for (let k = 0; k < 7; k++) {
      const y = 0.12 + k * 0.022;
      const xf = edgeAt(SHIRT.slice(0, 8), y);
      pen.line(pathT(Ft, [[xf - 0.004, y], [xf - 0.022, y - 0.005]]), 0.38, 1, 0.7);
    }
    // the belt
    pen.line(pathT(Ft, [[0.116, 0.062], [0.0, 0.058], [-0.106, 0.062]]), 0.55);
    pen.line(pathT(Ft, [[0.117, 0.035], [0.0, 0.03], [-0.11, 0.035]]), 0.55);
    for (let k = 0; k < 12; k++) {
      const x = 0.1 - k * 0.018;
      pen.line(pathT(Ft, [[x, 0.058], [x - 0.004, 0.034]]), 0.4, 0, 0.9);
    }
    pen.line(pathT(Ft, [[0.122, 0.064], [0.128, 0.03]]), 0.9);
  }

  // --- the head and neck ---
  pen.begin('head');
  {
    const N0 = P(sk.neck);
    const H0 = P(sk.head);
    tube(pen, N0, H0, r(0.052), r(0.047), { ws: 0.65, wl: 0.5, seed: 51, hatch: { gap: 1.4, depth: 0.5, ink: 0, w: 0.38, a: 0.7 } });
    // the head's frame: up tilted forward by the pitch (negative: looking down at the water)
    const Fh = frameAt(H0, [Math.sin(sk.pitch), -Math.cos(sk.pitch)]);
    const out = smoothPath(HEAD, true, 3);
    pen.erase(pathH(Fh, out));
    // the face's line: brow, nose, lips, chin
    pen.line(pathH(Fh, smoothPath(HEAD.slice(6, 17), false, 3)), 0.62);
    // the back of the head and the nape, in shade
    pen.line(pathH(Fh, smoothPath(HEAD.slice(0, 7), false, 3)), 0.8);
    // the hair: a dark mass, its strokes swept back from the brow
    pen.erase(pathH(Fh, smoothPath(HAIR, true, 2)));
    pen.line(pathH(Fh, smoothPath(HAIR, true, 2)), 0.5);
    for (let k = 0; k < 22; k++) {
      const t = k / 21;
      const x0 = 0.075 - t * 0.155;
      const y0 = 0.205 + 0.02 * Math.sin(t * 3) - t * 0.03;
      const l = 0.04 + 0.03 * hash(61, k);
      pen.line(pathH(Fh, [[x0, y0], [x0 - l * 0.5, y0 - l * 0.55], [x0 - l * 0.7, y0 - l * 1.05]]), 0.45);
    }
    // the ear, the sunglasses and their arm, the cheek's shade
    pen.line(pathH(Fh, [[-0.01, 0.115], [-0.03, 0.12], [-0.035, 0.095], [-0.018, 0.075]]), 0.5);
    pen.erase(pathH(Fh, [[0.06, 0.138], [0.092, 0.136], [0.09, 0.114], [0.062, 0.114]]));
    pen.line(pathH(Fh, [[0.062, 0.128], [0.09, 0.127]]), 1.25);
    pen.line(pathH(Fh, [[0.064, 0.12], [0.086, 0.12]]), 1.0);
    pen.line(pathH(Fh, [[0.062, 0.13], [0.0, 0.125], [-0.02, 0.118]]), 0.4);
    pen.line(pathH(Fh, [[0.0, 0.07], [0.03, 0.03], [0.06, 0.012]]), 0.4, 0, 0.8);
    if (opts.hat) hat(pen, Fh);
  }

  // --- the near arm (the rod arm): in front of him, its shadow on the shirt behind it ---
  pen.begin('armShadow');
  {
    const S = P(sk.shR);
    const E = P(sk.elR);
    const d = norm2([E[0] - S[0], E[1] - S[1]]);
    let n: P2 = [-d[1], d[0]];
    if (n[0] * LIGHT[0] + n[1] * LIGHT[1] > 0) n = [-n[0], -n[1]];
    const L = Math.hypot(E[0] - S[0], E[1] - S[1]);
    for (let k = 1; k < L / 1.1; k++) {
      const c: P2 = [S[0] + d[0] * k * 1.1, S[1] + d[1] * k * 1.1];
      const o = r(0.056) + 0.4;
      pen.line([c[0] + n[0] * o, c[1] + n[1] * o, c[0] + n[0] * (o + 2.2) + d[0] * 0.8, c[1] + n[1] * (o + 2.2) + d[1] * 0.8], 0.42, 1);
    }
  }
  pen.begin('armR');
  {
    const S = P(sk.shR);
    const E = P(sk.elR);
    const cuff = lerp3(sk.elR, sk.handR, 0.42);
    tube(pen, S, E, r(0.064), r(0.05), { ws: 1.05, wl: 0.7, capA: true, seed: 71, brokenLit: true, hatch: { gap: 0.95, depth: 0.7, ink: 1, w: 0.45 } });
    tube(pen, E, P(cuff), r(0.05), r(0.045), { ws: 1.05, wl: 0.7, seed: 72, hatch: { gap: 0.95, depth: 0.7, ink: 1, w: 0.45 } });
    cuffBand(pen, E, P(cuff), r(0.05));
    tube(pen, P(cuff), P(sk.handR), r(0.033), r(0.028), { ws: 0.75, wl: 0.5, seed: 73, hatch: { gap: 1.5, depth: 0.45, ink: 0, w: 0.38, a: 0.7 } });
    // a fold at the inside of the elbow and at the shoulder seam
    const e2 = P(lerp3(sk.shR, sk.elR, 0.88));
    const e3 = P(lerp3(sk.elR, sk.handR, 0.12));
    pen.line([e2[0], e2[1], (E[0] + e2[0] + e3[0]) / 3, (E[1] + e2[1] + e3[1]) / 3 + 0.5], 0.42, 1);
    const s1 = P(lerp3(sk.shR, sk.elR, 0.16));
    pen.line([s1[0] - 2.4, s1[1] - 1.2, s1[0] + 2.4, s1[1] + 0.4], 0.4, 1, 0.8);
  }

  // --- the rod, then the hand round its grip ---
  const rod3 = rodPoints([p.hx, p.hy, p.hz], p.th, p.ps, p.bend);
  const rod = rod3.map(P);
  pen.begin('rod');
  {
    // the reel below the hand
    const butt = rod[0];
    const g = rod[1];
    const ax = norm2([g[0] - butt[0], g[1] - butt[1]]);
    const nn: P2 = [-ax[1], ax[0]];
    const reel: P2 = [butt[0] + ax[0] * 2.2 + nn[0] * 2.4, butt[1] + ax[1] * 2.2 + nn[1] * 2.4];
    const rr = r(0.042);
    const circ: number[] = [];
    for (let k = 0; k <= 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      circ.push(reel[0] + Math.cos(a) * rr, reel[1] + Math.sin(a) * rr * 0.92);
    }
    pen.erase(circ);
    pen.line(circ, 0.7);
    pen.line([reel[0] - rr * 0.5, reel[1], reel[0] + rr * 0.5, reel[1]], 0.5);
    // the rod: a tapering line, butt to tip, heavier at the cork, with a narrow clearing along it
    {
      const half = (i: number) => (1.7 - (1.25 * i) / (rod.length - 1)) / 2 + 1.1;
      const left: number[] = [];
      for (let i = 0; i < rod.length; i++) {
        const a = rod[Math.max(0, i - 1)];
        const b = rod[Math.min(rod.length - 1, i + 1)];
        const dd = norm2([b[0] - a[0], b[1] - a[1]]);
        left.push(rod[i][0] - dd[1] * half(i), rod[i][1] + dd[0] * half(i));
      }
      const back: number[] = [];
      for (let i = rod.length - 1; i >= 0; i--) {
        const a = rod[Math.max(0, i - 1)];
        const b = rod[Math.min(rod.length - 1, i + 1)];
        const dd = norm2([b[0] - a[0], b[1] - a[1]]);
        back.push(rod[i][0] + dd[1] * half(i), rod[i][1] - dd[0] * half(i));
      }
      pen.erase([...left, ...back]);
    }
    for (let i = 0; i < rod.length - 1; i++) {
      const w = 1.7 - (1.25 * i) / (rod.length - 2);
      pen.line([rod[i][0], rod[i][1], rod[i + 1][0], rod[i + 1][1]], Math.max(0.45, w));
    }
    // the cork grip above the hand: a little thicker, with its rings
    const c0 = rod[1];
    const c1 = P(add([p.hx, p.hy, p.hz], mul(norm(sub(rod3[2], rod3[1])), 0.12)));
    pen.line([c0[0], c0[1], c1[0], c1[1]], 2.1);
  }
  pen.begin('handR');
  fist(pen, P(sk.handR), rod[2], r(0.046), 81);

  // the box of everything drawn (sheet px) for the caller's clearing of the last frame
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const part of pen.parts) {
    for (const s of part.strokes) {
      for (let i = 0; i < s.pts.length; i += 2) {
        if (s.pts[i] < x0) x0 = s.pts[i];
        if (s.pts[i] > x1) x1 = s.pts[i];
        if (s.pts[i + 1] < y0) y0 = s.pts[i + 1];
        if (s.pts[i + 1] > y1) y1 = s.pts[i + 1];
      }
    }
  }
  return { parts: pen.parts, sk, rod, tip: rod[rod.length - 1], box: [x0 - 3, y0 - 3, x1 + 3, y1 + 3] };
}

const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const norm2 = (a: P2): P2 => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
/** the x of an outline's edge at a height (the outline running monotonically in y) */
function edgeAt(pts: [number, number][], y: number): number {
  let best = pts[0][0];
  let bd = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if ((y - y0) * (y - y1) <= 0 && y0 !== y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    const d = Math.abs(y - y0);
    if (d < bd) {
      bd = d;
      best = x0;
    }
  }
  return best;
}

/** the rolled sleeve's edge: a band across the forearm */
function cuffBand(pen: Pen, E: P2, C: P2, rr: number) {
  const d = norm2([C[0] - E[0], C[1] - E[1]]);
  const n: P2 = [-d[1], d[0]];
  const a: P2 = [C[0] - d[0] * 1.6, C[1] - d[1] * 1.6];
  pen.line([a[0] + n[0] * rr, a[1] + n[1] * rr, a[0] - n[0] * rr, a[1] - n[1] * rr], 0.5);
  pen.line([C[0] + n[0] * rr * 0.95, C[1] + n[1] * rr * 0.95, C[0] + d[0] * 0.4, C[1] + d[1] * 0.4, C[0] - n[0] * rr * 0.95, C[1] - n[1] * rr * 0.95], 0.7);
}

/** a fist round a grip: a small rounded form along the grip's direction, the knuckles and the thumb on top */
function fist(pen: Pen, C: P2, toward: P2, rr: number, seed: number) {
  const d = norm2([toward[0] - C[0], toward[1] - C[1]]);
  const n: P2 = [-d[1], d[0]];
  const pts: number[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const ex = Math.cos(a) * rr * 1.05;
    const ey = Math.sin(a) * rr * 0.82;
    pts.push(C[0] + d[0] * ex + n[0] * ey, C[1] + d[1] * ex + n[1] * ey);
  }
  pen.erase(pts);
  pen.line(pts, 0.7);
  // knuckles and the thumb along the grip
  const k0: P2 = [C[0] + n[0] * rr * 0.3 - d[0] * rr * 0.5, C[1] + n[1] * rr * 0.3 - d[1] * rr * 0.5];
  pen.line([k0[0], k0[1], k0[0] + d[0] * rr * 0.9, k0[1] + d[1] * rr * 0.9], 0.4, 0, 0.8);
  pen.line([C[0] - n[0] * rr * 0.6, C[1] - n[1] * rr * 0.6, C[0] - n[0] * rr * 0.55 + d[0] * rr * 1.2, C[1] - n[1] * rr * 0.55 + d[1] * rr * 1.2], 0.5);
  void seed;
}

/** a leg in jeans: thigh and shin, creases at the knee, the hem breaking over the shoe */
function leg(pen: Pen, H: P2, K: P2, A: P2, seed: number, far: boolean) {
  const rr = (m: number) => m * PX;
  const hatch = { gap: 0.9, depth: far ? 0.95 : 0.7, ink: 1 as const, w: 0.42 };
  const hatch2 = { gap: 2.0, depth: far ? 0.55 : 0.32, ink: 0 as const, w: 0.4, a: 0.8, slant: -0.3 };
  tube(pen, H, K, rr(0.078), rr(0.058), { ws: 1.0, wl: 0.65, seed, hatch, hatch2, brokenLit: !far });
  const hem: P2 = [A[0], A[1] - rr(0.02)];
  tube(pen, K, hem, rr(0.058), rr(0.055), { ws: 1.0, wl: 0.65, seed: seed + 1, hatch, hatch2, capB: false });
  // creases behind the knee and across the front of the thigh
  const d = norm2([K[0] - H[0], K[1] - H[1]]);
  const n: P2 = [-d[1], d[0]];
  const s = n[0] * LIGHT[0] + n[1] * LIGHT[1] > 0 ? -1 : 1;
  for (let k = 0; k < 3; k++) {
    const b: P2 = [K[0] - d[0] * (1.5 + k * 2.2), K[1] - d[1] * (1.5 + k * 2.2)];
    pen.line([b[0] + n[0] * s * 3.2, b[1] + n[1] * s * 3.2, b[0] + n[0] * s * 0.6 + d[0] * 0.8, b[1] + n[1] * s * 0.6 + d[1] * 0.8], 0.42, 1);
  }
  // the hem's breaks
  pen.line([hem[0] - 3, hem[1] - 1.5, hem[0], hem[1] - 0.6, hem[0] + 3, hem[1] - 1.4], 0.42, 1);
}

/** a shoe at a planted ankle, pointing `yaw` from forward toward the viewer */
function shoe(pen: Pen, ankle: V3, yaw: number, seed: number, far: boolean) {
  const f: V3 = [Math.cos(yaw), 0, Math.sin(yaw)];
  const pts: number[] = [];
  for (const [x, y] of smoothPath(SHOE, true, 2)) {
    const w = add(add(ankle, mul(f, x)), [0, y, 0]);
    const s = proj(w);
    pts.push(s[0], s[1]);
  }
  pen.erase(pts);
  pen.line(pts, 0.8);
  // dark leather: close strokes
  for (let k = 0; k < 9; k++) {
    const x = -0.06 + k * 0.026;
    const a = proj(add(add(ankle, mul(f, x)), [0, -0.075 + (x > 0.12 ? 0.01 : 0), 0]));
    const b = proj(add(add(ankle, mul(f, x - 0.02)), [0, x > 0.1 ? -0.04 : -0.005, 0]));
    pen.line([a[0], a[1], b[0], b[1]], 0.45, 0, far ? 1 : 0.9);
  }
  void seed;
}

/** the hat, if asked for: a brimmed felt hat */
function hat(pen: Pen, F: Frame2) {
  const crown: [number, number][] = [
    [-0.085, 0.17],
    [-0.08, 0.245],
    [-0.04, 0.275],
    [0.03, 0.272],
    [0.075, 0.24],
    [0.08, 0.17],
  ];
  const brim: [number, number][] = [
    [-0.16, 0.16],
    [-0.08, 0.175],
    [0.06, 0.18],
    [0.16, 0.17],
    [0.15, 0.158],
    [0.0, 0.158],
    [-0.15, 0.148],
  ];
  pen.erase(path(F, smoothPath(crown, true, 2)));
  pen.erase(path(F, smoothPath(brim, true, 2)));
  pen.line(path(F, smoothPath(crown, false, 3)), 0.8);
  pen.line(path(F, smoothPath(brim, true, 2)), 0.75);
  pen.line(path(F, [[-0.08, 0.19], [0.0, 0.195], [0.078, 0.19]]), 1.1);
  for (let k = 0; k < 10; k++) {
    const x = -0.075 + k * 0.016;
    pen.line(path(F, [[x, 0.2], [x - 0.006, 0.26 - Math.abs(x) * 0.25]]), 0.4, 0, 0.8);
  }
}

export { ROD };
