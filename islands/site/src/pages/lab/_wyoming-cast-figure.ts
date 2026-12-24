// The cast, drawn: the fisherman. Jack's father, from DSC_8152 (August 9, 2025, mid-cast across the pond) and the
// closer frames of the same week (DSC_8047, DSC_8050, DSC_8056): a solid man in his fifties, a light blue fishing
// shirt with two flapped chest pockets and the sleeves rolled to the forearm, bloused over a brown belt, jeans that
// break over his boots, sunglasses, a short grey beard, a watch on his left wrist, and in the family frames a black
// felt hat with a wide brim and a chin cord. He casts right-handed and is seen from his left, as in DSC_8152: facing
// the water at the left with his chest turned toward the viewer, the rod arm on the far side, the line hand near.
//
// The rig is a skeleton in metres (x forward toward the water, y up, z toward the viewer), 1.8 m tall: a pelvis that
// carries his weight between two planted feet (the far, right foot forward and pointing at the water; the near, left
// foot back and turned out), legs solved to them, a spine that leans, shoulders that turn over hips that follow by a
// third, arms solved to the hands with the elbow leading where the hand is going, a head that turns on its own.
//
// It is drawn in the pen hand of the place, as an engraver draws a small figure: forms as lofted sections (the torso
// and the head are stacks of ellipses turned with the body, so they are round from any side), a contour heavier on
// the side away from the sun (upper left, a little toward the viewer), and shade laid as cross-contour strokes that
// wrap each form on its shadow side and leave the lit side as paper. Every stroke is keyed to the body (a row of the
// torso, a ring of a limb), never re-randomised, so nothing shimmers while he moves and nothing moves while he rests.
// A few decisive darks: the hat, the far leg, under the belly's overhang, under the jaw, the boots. His shirt is in
// the second ink, the blue of the shirt; everything else in the drawing's ink.
//
// Parts are drawn back to front: the rod, the far (rod) arm and hand, the far leg, the hips, the near leg, the shirt,
// the neck and head and hat, the near (line) arm and hand. The running line and the line are drawn by the caller.
import { FEET, M, NEAR_DROP } from './_wyoming-cast-sheet';
import { type Pose, type V3, REST, rodPoints, ROD } from './_wyoming-cast-line';

export type P2 = [number, number];
export const proj = (p: V3): P2 => [FEET.x - p[0] * M, FEET.y - p[1] * M + p[2] * NEAR_DROP * M];

// --- vectors -------------------------------------------------------------------------------------------------------
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const norm2 = (a: P2): P2 => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
/** a stable pseudo-random value (so nothing is re-randomised from frame to frame) */
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** toward the light: the sun at the upper left of the sheet, a little toward the viewer */
const LIGHT: V3 = norm([0.55, 0.62, 0.56]);
/** toward the viewer (the direction the projection flattens) */
const VIEW: V3 = norm([0, NEAR_DROP, 1]);

/** his facing at a turn psi (rad from the cast's direction toward the viewer), and his left */
const facing = (psi: number): V3 => [Math.cos(psi), 0, Math.sin(psi)];
const leftOf = (psi: number): V3 => [-Math.sin(psi), 0, Math.cos(psi)];

// --- the skeleton ----------------------------------------------------------------------------------------------
/** the hips' and shoulders' turn at rest: the chest turned toward the viewer, as in DSC_8152 */
const PSI0 = 0.6;
const THIGH = 0.44;
const SHIN = 0.43;
const UPPER = 0.3;
const FORE = 0.26; // elbow to wrist
const WR = 0.075; // wrist to the middle of the fist
const SH_H = 0.53; // the shoulder joints above the hip joints
const NECK_H = 0.6;
const ANKLE_H = 0.09;
const F0 = facing(PSI0);
const L0 = leftOf(PSI0);
/** the feet, planted a shoulder apart: the far (right) foot a little forward pointing at the water, the near (left)
 * foot a little back and turned out */
const FOOT_R: V3 = add(add(mul(L0, -0.18), mul(F0, 0.07)), [0, ANKLE_H, 0]);
const FOOT_L: V3 = add(add(mul(L0, 0.18), mul(F0, -0.05)), [0, ANKLE_H, 0]);
const FOOT_R_YAW = PSI0 - 0.55;
const FOOT_L_YAW = PSI0 + 0.2;

/** two-bone reach from a to b, the middle joint bending toward `pole` */
function ik(a: V3, b: V3, l1: number, l2: number, pole: V3): V3 {
  const ab = sub(b, a);
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, len(ab)));
  const u = norm(ab);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = norm(sub(pole, mul(u, dot(pole, u))));
  return add(add(a, mul(u, x)), mul(p, h));
}

export interface Skeleton {
  pelvis: V3;
  up: V3;
  psiH: number;
  psiS: number;
  hipL: V3;
  hipR: V3;
  kneeL: V3;
  kneeR: V3;
  neck: V3;
  head: V3;
  /** the head's frame: forward (where he looks), up, his left */
  hf: V3;
  hu: V3;
  hl: V3;
  shL: V3;
  shR: V3;
  elL: V3;
  elR: V3;
  wrL: V3;
  wrR: V3;
  handL: V3;
  handR: V3;
}

export function skeleton(p: Pose): Skeleton {
  const psiH = PSI0 + p.tw * 0.35;
  const psiS = PSI0 + p.tw;
  const pelvis: V3 = [p.px, 0.97 - p.kn, -p.px * 0.45];
  const fh = facing(psiH);
  const lh = leftOf(psiH);
  const up = norm([Math.sin(p.ln) * fh[0], Math.cos(p.ln), Math.sin(p.ln) * fh[2]]);
  const hipL = add(pelvis, mul(lh, 0.095));
  const hipR = add(pelvis, mul(lh, -0.095));
  const kneeL = ik(hipL, FOOT_L, THIGH, SHIN, add(fh, mul(lh, 0.35)));
  const kneeR = ik(hipR, FOOT_R, THIGH, SHIN, add(fh, mul(lh, -0.12)));
  const fs = facing(psiS);
  const ls = leftOf(psiS);
  const spine = (h: number) => add(pelvis, mul(up, h));
  const neck = spine(NECK_H);
  const shL = add(add(spine(SH_H), mul(ls, 0.185)), mul(fs, -0.015));
  const shR = add(add(spine(SH_H), mul(ls, -0.185)), mul(fs, -0.015));
  const handR: V3 = [p.hx, p.hy, p.hz];
  const handL: V3 = [p.lhx, p.lhy, p.lhz];
  const arm = (sh: V3, grip: V3, pole: V3) => {
    const e0 = ik(sh, grip, UPPER, FORE + WR, pole);
    const wr = sub(grip, mul(norm(sub(grip, e0)), WR));
    return { el: ik(sh, wr, UPPER, FORE, pole), wr };
  };
  // the rod arm's elbow hangs down and out to his right, and leads where the hand is going
  const lead = p.ev ?? [0, 0, 0];
  // (raised for a back cast, the elbow comes forward and up in front of the shoulder)
  const up01 = clamp01((handR[1] - 1.2) / 0.4);
  const R = arm(shR, handR, add(add([0.05 + 0.9 * up01, -1 + 0.4 * up01, 0], mul(ls, -0.6)), mul(lead, 9)));
  const L = arm(shL, handL, add([0.1, -1, 0], mul(ls, 0.55)));
  const head = add(add(neck, mul(up, 0.06)), mul(fs, 0.028));
  const yaw = p.hw ?? REST.hw;
  const pitch = p.hd + (p.ln - REST.ln) * 0.4;
  const hf: V3 = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
  const hu: V3 = [-Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.sin(yaw) * Math.sin(pitch)];
  const hl = leftOf(yaw);
  return { pelvis, up, psiH, psiS, hipL, hipR, kneeL, kneeR, neck, head, hf, hu, hl, shL, shR, elL: L.el, elR: R.el, wrL: L.wr, wrR: R.wr, handL, handR };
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
    if (poly.length >= 6) this.cur.erase.push(poly);
  }
}
const flat = (pts: P2[]) => pts.flatMap((q) => q);
const P = (v: V3) => proj(v);

/** a smooth open polyline through sheet points (Catmull-Rom, `per` points a span) */
function smooth2(pts: P2[], per = 3, closed = false): P2[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const out: P2[] = [];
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

// --- rings: the sections of a lofted form ------------------------------------------------------------------------
/** an elliptical section: centre o, forward f and left l (units), the ellipse offset c forward, half-depth d along
 * f, half-breadth b along l */
interface Ring {
  o: V3;
  f: V3;
  l: V3;
  c: number;
  d: number;
  b: number;
}
const ringPt = (R: Ring, t: number): V3 => add(R.o, add(mul(R.f, R.c + R.d * Math.cos(t)), mul(R.l, R.b * Math.sin(t))));
const ringN = (R: Ring, t: number): V3 => norm(add(mul(R.f, Math.cos(t) / R.d), mul(R.l, Math.sin(t) / R.b)));
/** the ring's two extremes on the sheet (left: tL, right: tL + pi) and the way round its visible half */
function ringEdges(R: Ring): { tL: number; dir: number } {
  const tL = Math.atan2(R.l[0] * R.b, R.f[0] * R.d);
  const dir = dot(ringN(R, tL + Math.PI / 2), VIEW) >= 0 ? 1 : -1;
  return { tL, dir };
}
/** the visible half of a ring, sheet-left extreme to sheet-right extreme, as t values */
const arcT = (R: Ring, q: number) => {
  const e = ringEdges(R);
  return e.tL + e.dir * Math.PI * q;
};

interface Shade {
  /** row gap, sheet px */
  gap: number;
  /** lit value under which every row is shaded, and every other row */
  core: number;
  half: number;
  ink: 0 | 1;
  w: number;
  a: number;
}

/** cross-contour shade on a ring's visible half: from each edge inward while the surface is turned from the sun */
function shadeRing(pen: Pen, R: Ring, thr: number, w: number, ink: 0 | 1, a: number, from: 'both' | 'right' = 'both', q0 = 0, q1 = 1) {
  const n = 16;
  const e = ringEdges(R);
  const pt = (q: number) => e.tL + e.dir * Math.PI * q;
  // from the right edge (q = 1) inward
  const run = (start: number, step: number) => {
    const out: P2[] = [];
    for (let k = 0; k <= n; k++) {
      const q = start + step * (k / n);
      if (q < q0 - 1e-6 || q > q1 + 1e-6) break;
      const t = pt(q);
      const v = dot(ringN(R, t), LIGHT);
      if (v >= thr) {
        if (out.length && k) {
          // end the stroke where the value crosses the threshold
          out.push(P(ringPt(R, pt(q - step * 0.5 / n))));
        }
        break;
      }
      out.push(P(ringPt(R, t)));
    }
    if (out.length >= 2) pen.line(flat(out), w, ink, a);
  };
  run(Math.min(1, q1), -1);
  if (from === 'both') run(Math.max(0, q0), 1);
}

// --- limbs -----------------------------------------------------------------------------------------------------
interface LimbOpts {
  wl: number;
  ws: number;
  capA?: boolean;
  capB?: boolean;
  /** keep the end caps out of the clearing (a limb that runs on into another form) */
  eraseCapA?: boolean;
  shade?: Shade;
  /** a darker layer: strokes slanting across the whole visible width where the form is darker than `thr` */
  cross?: { gap: number; thr: number; ink: 0 | 1; w: number; a: number };
  /** shade as strokes running along the form (cloth hanging: denim), `n` across its visible width */
  along?: { n: number; thr: number; ink: 0 | 1; w: number; a: number; off?: number }[];
  seed: number;
  /** break the lit contour (paper in the light) */
  brokenLit?: boolean;
  /** contours: draw the lit side / the shade side */
  noLit?: boolean;
  noShade?: boolean;
}

/** A limb along 3D points with radii (m), drawn as a rounded form: contour, caps, shade wrapping it. */
function limb(pen: Pen, pts: V3[], radii: number[], o: LimbOpts) {
  // sample the axis
  const S: { c: V3; r: number; A: V3 }[] = [];
  let total2 = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = P(pts[i - 1]);
    const b = P(pts[i]);
    total2 += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const A = norm(sub(b, a));
    const pa = P(a);
    const pb = P(b);
    const segPx = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const n = Math.max(2, Math.ceil(segPx / 1.4));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      // a little fullness in the middle of each segment (muscle under cloth)
      const r = lerp(radii[i - 1], radii[i], t) * (1 + 0.06 * Math.sin(Math.PI * t));
      S.push({ c: lerp3(a, b, t), r, A });
    }
  }
  if (S.length < 2) return;
  const sideDir = (A: V3) => {
    let vt = sub(VIEW, mul(A, dot(VIEW, A)));
    if (len(vt) < 1e-3) vt = [0, 1, 0];
    vt = norm(vt);
    return { vt, s: norm(cross(A, vt)) };
  };
  const plus: P2[] = [];
  const minus: P2[] = [];
  let litPlus = 0;
  for (const smp of S) {
    const { s } = sideDir(smp.A);
    plus.push(P(add(smp.c, mul(s, smp.r))));
    minus.push(P(sub(smp.c, mul(s, smp.r))));
    litPlus += dot(s, LIGHT);
  }
  const shadeIsPlus = litPlus < 0;
  // caps
  const cap = (end: P2, other: P2, rpx: number, sideA: P2, sideB: P2) => {
    // a half round beyond `end`, from sideA round to sideB
    const d = norm2([end[0] - other[0], end[1] - other[1]]);
    const out: P2[] = [];
    const ca: P2 = [sideA[0] - end[0], sideA[1] - end[1]];
    for (let k = 0; k <= 6; k++) {
      const ang = (k / 6) * Math.PI;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      out.push([end[0] + ca[0] * c + d[0] * rpx * s, end[1] + ca[1] * c + d[1] * rpx * s]);
    }
    void sideB;
    return out;
  };
  const e0 = P(S[0].c);
  const e0b = P(S[1].c);
  const e1 = P(S[S.length - 1].c);
  const e1b = P(S[S.length - 2].c);
  const capB = cap(e1, e1b, S[S.length - 1].r * M, plus[plus.length - 1], minus[minus.length - 1]);
  const capA = cap(e0, e0b, S[0].r * M, minus[0], plus[0]);
  pen.erase(flat([...plus, ...(o.eraseCapA === false ? [] : []), ...capB.slice(1, -1), ...minus.slice().reverse(), ...(o.eraseCapA === false ? [] : capA.slice(1, -1))]));
  const shadeSide = shadeIsPlus ? plus : minus;
  const litSide = shadeIsPlus ? minus : plus;
  if (!o.noShade) pen.line(flat(smooth2(shadeSide, 1)), o.ws);
  if (!o.noLit) {
    if (o.brokenLit && litSide.length > 8) {
      const cut = Math.floor(litSide.length * (0.3 + 0.3 * hash(o.seed, 1)));
      const gapN = Math.max(2, Math.floor(litSide.length * 0.18));
      pen.line(flat(litSide.slice(0, cut)), o.wl);
      pen.line(flat(litSide.slice(cut + gapN)), o.wl);
    } else pen.line(flat(litSide), o.wl);
  }
  if (o.capB) pen.line(flat(capB), (o.wl + o.ws) / 2);
  if (o.capA) pen.line(flat(capA), (o.wl + o.ws) / 2);
  // shade: rings across the limb, from the edges inward
  const sh = o.shade;
  if (sh) {
    let acc = 0;
    let next = sh.gap * (0.5 + 0.3 * hash(o.seed, 7));
    let row = 0;
    for (let i = 1; i < S.length; i++) {
      const a = P(S[i - 1].c);
      const b = P(S[i].c);
      acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
      while (acc >= next) {
        const smp = S[i];
        const { vt, s } = sideDir(smp.A);
        const thr = row % 2 === 0 ? sh.half : sh.core;
        for (const sg of [1, -1]) {
          const out: P2[] = [];
          for (let k = 0; k <= 8; k++) {
            const phi = (Math.PI / 2) * (1 - k / 8);
            const nrm = add(mul(s, sg * Math.sin(phi)), mul(vt, Math.cos(phi)));
            if (dot(nrm, LIGHT) >= thr) break;
            out.push(P(add(smp.c, mul(nrm, smp.r * 0.96))));
          }
          if (out.length >= 2) pen.line(flat(out), sh.w, sh.ink, sh.a);
        }
        row++;
        next += sh.gap;
      }
    }
  }
  const cr = o.cross;
  if (cr) {
    let acc = 0;
    let next = cr.gap * 0.5;
    for (let i = 1; i < S.length; i++) {
      const a = P(S[i - 1].c);
      const b = P(S[i].c);
      acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
      while (acc >= next) {
        const j = Math.min(S.length - 1, i + Math.max(1, Math.round((S[i].r * M * 0.9) / 1.4)));
        const s0 = S[i];
        const s1 = S[j];
        const { vt, s } = sideDir(s0.A);
        const out: P2[] = [];
        for (let k = 0; k <= 8; k++) {
          const phi = -Math.PI / 2 + (Math.PI * k) / 8;
          const nrm = add(mul(s, Math.sin(phi)), mul(vt, Math.cos(phi)));
          if (dot(nrm, LIGHT) > cr.thr) continue;
          const c = lerp3(s0.c, s1.c, k / 8);
          out.push(P(add(c, mul(nrm, lerp(s0.r, s1.r, k / 8) * 0.95))));
        }
        if (out.length >= 2) pen.line(flat(out), cr.w, cr.ink, cr.a);
        next += cr.gap;
      }
    }
  }
  for (const al of o.along ?? []) {
    for (let j = 0; j < al.n; j++) {
      const sphi = -1 + (2 * (j + 0.5 + (al.off ?? 0))) / al.n;
      if (sphi <= -1 || sphi >= 1) continue;
      const phi = Math.asin(sphi);
      // a little irregular, as a hand draws: each line's threshold and ends wander
      const thr = al.thr + 0.12 * (hash(o.seed + 17, j) - 0.5);
      let run: P2[] = [];
      const flush = () => {
        if (run.length >= 3) {
          const cut = Math.floor(hash(o.seed + 19, j + run.length) * 2);
          const r2 = run.slice(cut, run.length - Math.floor(hash(o.seed + 23, j) * 2));
          if (r2.length >= 2) pen.line(flat(r2), al.w, al.ink, al.a);
        }
        run = [];
      };
      for (const smp of S) {
        const { vt, s } = sideDir(smp.A);
        const nrm = add(mul(s, sphi), mul(vt, Math.cos(phi)));
        if (dot(nrm, LIGHT) < thr) run.push(P(add(smp.c, mul(nrm, smp.r * 0.97))));
        else flush();
      }
      flush();
    }
  }
  void total2;
}

// --- the torso ------------------------------------------------------------------------------------------------
// sections up the spine from the hip joints (m): half-breadth b, half-depth d, forward offset c. A solid man: broad
// in the shoulders, a deep chest, a belly's worth of shirt over the belt, hips in jeans narrower than the shoulders.
const TORSO: [number, number, number, number][] = [
  // h, b, d, c
  [-0.14, 0.12, 0.085, 0.0],
  [-0.08, 0.162, 0.112, 0.0],
  [0.0, 0.176, 0.122, 0.006],
  [0.05, 0.174, 0.13, 0.014],
  [0.085, 0.172, 0.135, 0.019],
  [0.105, 0.18, 0.158, 0.044],
  [0.15, 0.182, 0.166, 0.052],
  [0.22, 0.177, 0.156, 0.04],
  [0.3, 0.178, 0.142, 0.026],
  [0.38, 0.192, 0.14, 0.024],
  [0.44, 0.205, 0.136, 0.016],
  [0.49, 0.214, 0.124, 0.004],
  [0.53, 0.206, 0.106, -0.008],
  [0.565, 0.16, 0.088, -0.012],
  [0.6, 0.085, 0.066, -0.006],
];
function torsoRing(sk: Skeleton, h: number): Ring {
  let i = 1;
  while (i < TORSO.length - 1 && TORSO[i][0] < h) i++;
  const a = TORSO[i - 1];
  const b = TORSO[i];
  const k = clamp01((h - a[0]) / (b[0] - a[0]));
  const s = k * k * (3 - 2 * k);
  const psi = lerp(sk.psiH, sk.psiS, smoothstep(0.05, 0.45, h));
  const f0 = facing(psi);
  const f = norm(sub(f0, mul(sk.up, dot(f0, sk.up))));
  return { o: add(sk.pelvis, mul(sk.up, h)), f, l: leftOf(psi), c: lerp(a[3], b[3], s), d: lerp(a[2], b[2], s), b: lerp(a[1], b[1], s) };
}
/** the torso's outline between two heights: its left edge up, its right edge down */
function torsoEdges(sk: Skeleton, h0: number, h1: number, step = 0.02) {
  const left: P2[] = [];
  const right: P2[] = [];
  const n = Math.max(2, Math.ceil((h1 - h0) / step));
  for (let i = 0; i <= n; i++) {
    const h = h0 + ((h1 - h0) * i) / n;
    const R = torsoRing(sk, h);
    const e = ringEdges(R);
    left.push(P(ringPt(R, e.tL)));
    right.push(P(ringPt(R, e.tL + Math.PI)));
  }
  return { left, right };
}
/** the visible front half of a torso ring as sheet points between shares q0..q1 of the way left to right */
function ringArc(R: Ring, q0 = 0, q1 = 1, n = 12): P2[] {
  const out: P2[] = [];
  for (let k = 0; k <= n; k++) out.push(P(ringPt(R, arcT(R, lerp(q0, q1, k / n)))));
  return out;
}
/** a point on the torso's surface at a height and an angle round it (0 his front, + toward his left), and whether
 * the viewer sees it */
function onTorso(sk: Skeleton, h: number, t: number, out = 0): { p: V3; seen: boolean; lit: number } {
  const R = torsoRing(sk, h);
  const n = ringN(R, t);
  return { p: add(ringPt(R, t), mul(n, out)), seen: dot(n, VIEW) > 0.04, lit: dot(n, LIGHT) };
}

// --- the head --------------------------------------------------------------------------------------------------
// sections up the head from the top of the neck (m, in the head's frame): v, front u_f, back u_b, half-breadth w
const HEAD: [number, number, number, number][] = [
  [-0.04, 0.066, 0.0, 0.03],
  [-0.025, 0.09, -0.03, 0.052],
  [0.0, 0.1, -0.05, 0.062],
  [0.03, 0.1, -0.072, 0.067],
  [0.06, 0.096, -0.09, 0.071],
  [0.09, 0.094, -0.1, 0.075],
  [0.115, 0.099, -0.103, 0.078],
  [0.14, 0.092, -0.1, 0.078],
  [0.165, 0.074, -0.088, 0.072],
  [0.185, 0.044, -0.064, 0.056],
  [0.198, 0.005, -0.03, 0.03],
];
function headRing(sk: Skeleton, v: number, grow = 0): Ring {
  let i = 1;
  while (i < HEAD.length - 1 && HEAD[i][0] < v) i++;
  const a = HEAD[i - 1];
  const b = HEAD[i];
  const k = clamp01((v - a[0]) / (b[0] - a[0]));
  const uf = lerp(a[1], b[1], k);
  const ub = lerp(a[2], b[2], k);
  const w = lerp(a[3], b[3], k);
  return { o: add(sk.head, mul(sk.hu, v)), f: sk.hf, l: sk.hl, c: (uf + ub) / 2, d: (uf - ub) / 2 + grow, b: w + grow };
}
/** a point in the head's frame: u forward, v up, w to his left */
const headPt = (sk: Skeleton, u: number, v: number, w: number): V3 => add(sk.head, add(mul(sk.hf, u), add(mul(sk.hu, v), mul(sk.hl, w))));

export interface PaintOpts {
  hat?: boolean;
}

/** Draw him (into Parts: clearings and strokes in sheet px) for a pose. */
export function paint(
  p: Pose,
  opts: PaintOpts = {},
): { parts: Part[]; sk: Skeleton; rod: P2[]; tip: P2; box: [number, number, number, number]; running: number[][]; runningBehind: number[][] } {
  const sk = skeleton(p);
  const pen = new Pen();
  const hat = opts.hat !== false;

  // --- the rod and reel: behind his far arm ---
  const rod3 = rodPoints([p.hx, p.hy, p.hz], p.th, p.ps, p.bend);
  const rod = rod3.map(P);
  pen.begin('rod');
  drawRod(pen, rod, rod3, p);

  // --- the far arm (the rod arm) and its hand ---
  pen.begin('armR');
  arm(pen, sk, sk.shR, sk.elR, sk.wrR, true);
  pen.begin('handR');
  rodFist(pen, sk.wrR, sk.handR, rod3);

  // --- the far leg ---
  pen.begin('legR');
  leg(pen, sk.hipR, sk.kneeR, FOOT_R, FOOT_R_YAW, true, 31);

  // --- the hips in jeans, the belt ---
  pen.begin('hips');
  hips(pen, sk);

  // --- the near leg ---
  pen.begin('legL');
  leg(pen, sk.hipL, sk.kneeL, FOOT_L, FOOT_L_YAW, false, 33);

  // --- the shirt ---
  pen.begin('shirt');
  shirt(pen, sk);

  // --- the neck, the head, the hat ---
  pen.begin('head');
  head(pen, sk, hat);
  if (hat) {
    pen.begin('hat');
    drawHat(pen, sk);
  }

  // --- the near arm (the line hand) ---
  pen.begin('armL');
  arm(pen, sk, sk.shL, sk.elL, sk.wrL, false);
  pen.begin('handL');
  lineFist(pen, sk.wrL, sk.handL);

  // the running line: from the stripping guide, pinched under a finger of the rod hand at rest, to the line hand,
  // and the slack he has stripped hanging from the line hand in a loop back to the reel
  const running = runningLine(sk, rod3, p);

  // the box of everything drawn (sheet px), for the caller's clearing of the last frame
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  const take = (pts: number[]) => {
    for (let i = 0; i < pts.length; i += 2) {
      if (pts[i] < x0) x0 = pts[i];
      if (pts[i] > x1) x1 = pts[i];
      if (pts[i + 1] < y0) y0 = pts[i + 1];
      if (pts[i + 1] > y1) y1 = pts[i + 1];
    }
  };
  for (const part of pen.parts) {
    for (const s of part.strokes) take(s.pts);
    for (const e of part.erase) take(e);
  }
  for (const r of running.front) take(r);
  for (const r of running.behind) take(r);
  return { parts: pen.parts, sk, rod, tip: rod[rod.length - 1], box: [x0 - 3, y0 - 3, x1 + 3, y1 + 3], running: running.front, runningBehind: running.behind };
}

// --- the rod ----------------------------------------------------------------------------------------------------
function drawRod(pen: Pen, rod: P2[], rod3: V3[], p: Pose) {
  // the reel below the grip
  const butt = rod[0];
  const g = rod[1];
  const ax = norm2([g[0] - butt[0], g[1] - butt[1]]);
  let nn: P2 = [-ax[1], ax[0]];
  if (nn[1] < 0) nn = [-nn[0], -nn[1]];
  const reel: P2 = [butt[0] + ax[0] * 3.2 + nn[0] * 2.6, butt[1] + ax[1] * 3.2 + nn[1] * 2.6];
  const rr = 0.045 * M;
  const circ: number[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    circ.push(reel[0] + Math.cos(a) * rr * 0.55, reel[1] + Math.sin(a) * rr);
  }
  pen.erase(circ);
  pen.line(circ, 0.75);
  pen.line([reel[0] + rr * 0.15, reel[1] - rr * 0.8, reel[0] + rr * 0.3, reel[1], reel[0] + rr * 0.15, reel[1] + rr * 0.8], 0.6, 0, 0.9);
  // the rod: a tapering line, butt to tip, with a narrow clearing along it
  const half = (i: number) => (1.7 - (1.25 * i) / (rod.length - 1)) / 2 + 1.0;
  const left: number[] = [];
  const back: number[] = [];
  for (let i = 0; i < rod.length; i++) {
    const a = rod[Math.max(0, i - 1)];
    const b = rod[Math.min(rod.length - 1, i + 1)];
    const dd = norm2([b[0] - a[0], b[1] - a[1]]);
    left.push(rod[i][0] - dd[1] * half(i), rod[i][1] + dd[0] * half(i));
  }
  for (let i = rod.length - 1; i >= 0; i--) {
    const a = rod[Math.max(0, i - 1)];
    const b = rod[Math.min(rod.length - 1, i + 1)];
    const dd = norm2([b[0] - a[0], b[1] - a[1]]);
    back.push(rod[i][0] + dd[1] * half(i), rod[i][1] - dd[0] * half(i));
  }
  pen.erase([...left, ...back]);
  for (let i = 0; i < rod.length - 1; i++) {
    const w = 1.6 - (1.2 * i) / (rod.length - 2);
    pen.line([rod[i][0], rod[i][1], rod[i + 1][0], rod[i + 1][1]], Math.max(0.45, w));
  }
  // the cork grip above the reel: thicker, with its rings
  const c0 = rod[0];
  const c1 = P(add([p.hx, p.hy, p.hz], mul(norm(sub(rod3[2], rod3[1])), 0.13)));
  pen.line([c0[0], c0[1], c1[0], c1[1]], 2.0);
}

// --- arms -----------------------------------------------------------------------------------------------------
function arm(pen: Pen, sk: Skeleton, S: V3, E: V3, W: V3, far: boolean) {
  // the sleeve to a roll a third of the way down the forearm, then the bare forearm
  const cuff = lerp3(E, W, 0.36);
  const roll = lerp3(E, W, 0.46);
  const shirtShade: Shade = { gap: 1.05, core: far ? 0.45 : 0.2, half: far ? 0.7 : 0.45, ink: 1, w: 0.42, a: 1 };
  const shoulder = add(S, mul(sk.up, 0.012));
  limb(pen, [shoulder, E, cuff], [0.062, 0.05, 0.052], { wl: 0.6, ws: 0.95, seed: far ? 71 : 81, brokenLit: !far, shade: shirtShade });
  // the roll: a band, its two edges across the arm
  limb(pen, [cuff, roll], [0.055, 0.05], { wl: 0.6, ws: 0.85, seed: far ? 72 : 82, shade: { ...shirtShade, core: 0.3, half: 0.55 } });
  for (const [q, w] of [[0, 0.55], [1, 0.75]] as [number, number][]) {
    const c = lerp3(cuff, roll, q);
    const A = norm(sub(roll, cuff));
    const sd = norm(cross(A, VIEW));
    const a = P(add(c, mul(sd, 0.054)));
    const b = P(sub(c, mul(sd, 0.054)));
    const m = P(add(c, mul(A, 0.006)));
    pen.line([a[0], a[1], m[0], m[1], b[0], b[1]], w, 1, 1);
  }
  // the forearm: skin, a little shade on the side from the sun
  limb(pen, [roll, W], [0.043, 0.031], { wl: 0.5, ws: 0.75, seed: far ? 73 : 83, shade: { gap: 1.3, core: far ? 0.25 : 0.05, half: far ? 0.45 : 0.25, ink: 0, w: 0.38, a: 0.75 } });
  // a crease at the inside of the elbow
  const ei = P(lerp3(E, cuff, 0.25));
  const eo = P(lerp3(sk.shR === S ? sk.shR : S, E, 0.86));
  pen.line([eo[0], eo[1], (ei[0] + eo[0]) / 2 + 0.6, (ei[1] + eo[1]) / 2 + 0.4], 0.42, 1, 0.9);
  if (!far) {
    // the watch on his left wrist
    const w0 = P(lerp3(roll, W, 0.8));
    const w1 = P(lerp3(roll, W, 0.92));
    pen.line([w0[0], w0[1], w1[0], w1[1]], 2.3, 0, 1);
  }
}

/** the rod hand round the cork: knuckles over the grip, the thumb along its top */
function rodFist(pen: Pen, W: V3, G: V3, rod3: V3[]) {
  const along = norm(sub(rod3[2], rod3[1]));
  const toG = norm(sub(G, W));
  const back = sub(G, mul(toG, 0.035));
  const front = add(G, mul(toG, 0.02));
  limb(pen, [W, back, front], [0.028, 0.038, 0.034], { wl: 0.55, ws: 0.8, capA: false, capB: true, seed: 91, shade: { gap: 1.3, core: 0.15, half: 0.35, ink: 0, w: 0.38, a: 0.8 } });
  // the knuckles' line and the thumb laid along the cork
  const k0 = P(add(back, mul(along, 0.01)));
  const k1 = P(add(front, mul(along, 0.012)));
  pen.line([k0[0], k0[1], k1[0], k1[1]], 0.4, 0, 0.8);
  const t0 = P(add(G, mul(along, 0.015)));
  const t1 = P(add(G, mul(along, 0.06)));
  pen.line([t0[0], t0[1], t1[0], t1[1]], 1.1, 0, 1);
}

/** the line hand: a loose fist round the line */
function lineFist(pen: Pen, W: V3, G: V3) {
  const toG = norm(sub(G, W));
  const front = add(G, mul(toG, 0.025));
  limb(pen, [W, G, front], [0.029, 0.038, 0.032], { wl: 0.55, ws: 0.8, capB: true, seed: 95, shade: { gap: 1.3, core: 0.1, half: 0.3, ink: 0, w: 0.38, a: 0.8 } });
  const k0 = P(add(G, [0, 0.02, 0]));
  const k1 = P(add(front, [0, 0.018, 0]));
  pen.line([k0[0], k0[1], k1[0], k1[1]], 0.4, 0, 0.8);
}

// --- legs and boots ---------------------------------------------------------------------------------------------
function leg(pen: Pen, H: V3, K: V3, A: V3, yaw: number, far: boolean, seed: number) {
  boot(pen, A, yaw, far);
  const hem = add(A, [0, -0.018, 0]);
  const hip = add(H, [0, 0.04, 0]);
  limb(pen, [hip, K, lerp3(K, hem, 0.55), hem], [0.09, 0.064, 0.058, 0.066], {
    wl: far ? 0.75 : 0.6,
    ws: far ? 1.0 : 1.05,
    seed,
    brokenLit: !far,
    eraseCapA: false,
    along: far
      ? [{ n: 15, thr: 0.95, ink: 0, w: 0.45, a: 0.95 }]
      : [
          { n: 9, thr: 0.95, ink: 0, w: 0.38, a: 0.55 },
          { n: 9, thr: 0.45, ink: 0, w: 0.42, a: 0.95, off: 0.5 },
        ],
    cross: far ? { gap: 2.2, thr: 0.45, ink: 0, w: 0.4, a: 0.8 } : { gap: 2.6, thr: 0.05, ink: 0, w: 0.4, a: 0.75 },
  });
  // the knee: creases behind it, a fold across the front of the thigh
  const kd = norm(sub(K, H));
  const kn = norm(sub(A, K));
  const bendDir = norm(sub(kd, kn));
  const kb = add(K, mul(bendDir, -0.05));
  for (let k = 0; k < 3; k++) {
    const c = add(kb, mul(kd, -0.02 - k * 0.028));
    const a = P(add(c, mul(bendDir, -0.02)));
    const b = P(add(c, mul(bendDir, -0.05)));
    pen.line([a[0], a[1], b[0], b[1] + 0.4], 0.42, 0, 0.9);
  }
  // the jeans break over the boot: stacked folds at the hem
  for (let k = 0; k < 3; k++) {
    const c = P(add(hem, [0, 0.03 + k * 0.035, 0]));
    const r = 0.06 * M;
    pen.line([c[0] - r * 0.8, c[1] - 0.4 + k * 0.2, c[0] - r * 0.1, c[1] + 0.7, c[0] + r * 0.7, c[1] - 0.2], 0.45, 0, 0.9);
  }
}

/** a boot planted at an ankle, pointing `yaw`: dark leather, a heel, the toe catching the light */
function boot(pen: Pen, A: V3, yaw: number, far: boolean) {
  const f: V3 = [Math.cos(yaw), 0, Math.sin(yaw)];
  const l: V3 = [-Math.sin(yaw), 0, Math.cos(yaw)];
  // profile along the foot (x forward of the ankle, y up from the ground) with its half-width
  const prof: [number, number, number, number][] = [
    // x, y bottom, y top, half-width
    [-0.072, 0.0, 0.1, 0.034],
    [-0.035, 0.0, 0.105, 0.04],
    [0.02, 0.012, 0.11, 0.044],
    [0.08, 0.008, 0.08, 0.047],
    [0.15, 0.004, 0.056, 0.043],
    [0.2, 0.005, 0.042, 0.034],
    [0.232, 0.012, 0.03, 0.018],
  ];
  const ground = A[1] - ANKLE_H;
  const pt = (x: number, y: number, w: number): V3 => add(add([A[0], ground + y, A[2]], mul(f, x)), mul(l, w));
  const cloud: P2[] = [];
  for (const [x, yb, yt, w] of prof) {
    for (const s of [-1, 1]) {
      cloud.push(P(pt(x, yb, s * w)));
      cloud.push(P(pt(x, yt, s * w * 0.9)));
    }
  }
  const outline = hull2(cloud);
  pen.erase(flat(outline));
  pen.line(flat([...outline, outline[0]]), 0.8);
  // the sole: a heavy line along the ground, the heel block
  const s0 = P(pt(-0.075, 0.0, 0));
  const s1 = P(pt(0.235, 0.008, 0));
  pen.line([s0[0], s0[1] + 0.3, s1[0], s1[1] + 0.3], 1.1);
  // dark leather: close strokes along the boot, the vamp's top left in the light on the near boot
  for (let k = 0; k < 9; k++) {
    const y = 0.006 + k * 0.0105;
    const x1 = Math.min(0.225, 0.235 - Math.max(0, y - 0.025) * 2.6);
    const lit = k >= 5 && !far;
    const a = P(pt(-0.068, y, 0.02));
    const b = P(pt(lit ? x1 - 0.06 : x1, y + 0.003, 0.02));
    pen.line([a[0], a[1], b[0], b[1]], 0.5, 0, 1);
  }
  // the heel's front edge
  const h0 = P(pt(-0.018, 0.0, 0.03));
  const h1 = P(pt(-0.012, 0.022, 0.03));
  pen.line([h0[0], h0[1], h1[0], h1[1]], 0.6, 0, 1);
}

/** the convex hull of sheet points (for a boot's outline) */
function hull2(points: P2[]): P2[] {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

// --- the hips and the belt -------------------------------------------------------------------------------------
function hips(pen: Pen, sk: Skeleton) {
  const H0 = -0.14;
  const H1 = 0.09;
  const { left, right } = torsoEdges(sk, H0, H1, 0.02);
  const top = ringArc(torsoRing(sk, H1), 1, 0, 10);
  pen.erase(flat([...left, ...top, ...right.slice().reverse()]));
  pen.line(flat(smooth2(right, 1)), 1.0);
  pen.line(flat(smooth2(left.slice(2), 1)), 0.65);
  // the denim's tone: strokes down the form, all across lightly, closer on the side from the sun
  for (const [n, thr, w, a, off] of [
    [16, 0.95, 0.38, 0.55, 0],
    [16, 0.45, 0.42, 0.95, 0.5],
  ] as [number, number, number, number, number][]) {
    for (let j = 0; j < n; j++) {
      const q = (j + 0.5 + off) / (n + 1);
      let run: P2[] = [];
      const flush = () => {
        if (run.length >= 2) pen.line(flat(run), w, 0, a);
        run = [];
      };
      for (let h = H0 + 0.01 + 0.02 * hash(71, j); h <= 0.056; h += 0.016) {
        const R = torsoRing(sk, h);
        const t = arcT(R, q);
        if (dot(ringN(R, t), LIGHT) < thr + 0.1 * (hash(73, j) - 0.5)) run.push(P(ringPt(R, t)));
        else flush();
      }
      flush();
    }
  }
  {
    // the crotch: the jeans pulled between the legs
    const a = onTorso(sk, -0.13, 0.05);
    const b = onTorso(sk, -0.07, 0.25);
    const c = onTorso(sk, -0.02, 0.6);
    if (a.seen && b.seen && c.seen) pen.line(flat(smooth2([P(a.p), P(b.p), P(c.p)], 3)), 0.5, 0, 0.9);
  }
  const fly: P2[] = [];
  for (let h = -0.1; h <= 0.05; h += 0.025) {
    const o = onTorso(sk, h, 0.12);
    if (o.seen) fly.push(P(o.p));
  }
  if (fly.length >= 2) pen.line(flat(fly), 0.42, 0, 0.9);
  // the front pocket's curve on his left hip
  const pk: P2[] = [];
  for (let k = 0; k <= 4; k++) {
    const o = onTorso(sk, 0.05 - k * 0.018, 0.75 + k * 0.12);
    if (o.seen) pk.push(P(o.p));
  }
  if (pk.length >= 2) pen.line(flat(pk), 0.42, 0, 0.85);
  // the belt: brown leather, dark, the buckle catching the light
  const b0 = torsoRing(sk, 0.058);
  const b1 = torsoRing(sk, 0.088);
  const lo = ringArc(b0, 0, 1, 14);
  const hi = ringArc(b1, 0, 1, 14);
  pen.erase(flat([...lo, ...hi.slice().reverse()]));
  pen.line(flat(lo), 0.7);
  pen.line(flat(hi), 0.6);
  for (let k = 0; k <= 22; k++) {
    const q = k / 22;
    const a = P(ringPt(b0, arcT(b0, q)));
    const b = P(ringPt(b1, arcT(b1, q)));
    pen.line([a[0], a[1], b[0], b[1]], 0.45, 0, 0.95);
  }
  // the buckle at his front
  const bk = onTorso(sk, 0.073, 0.0, 0.004);
  if (bk.seen) {
    const c = P(bk.p);
    const R = torsoRing(sk, 0.073);
    const dl = norm2([P(ringPt(R, 0.25))[0] - c[0], P(ringPt(R, 0.25))[1] - c[1]]);
    const hw = 1.9;
    const hh = 1.25;
    const box: number[] = [
      c[0] - dl[0] * hw, c[1] - dl[1] * hw - hh,
      c[0] + dl[0] * hw, c[1] + dl[1] * hw - hh,
      c[0] + dl[0] * hw, c[1] + dl[1] * hw + hh,
      c[0] - dl[0] * hw, c[1] - dl[1] * hw + hh,
    ];
    pen.erase(box);
    pen.line([...box, box[0], box[1]], 0.55);
  }
}

// --- the shirt ------------------------------------------------------------------------------------------------
function shirt(pen: Pen, sk: Skeleton) {
  const H0 = 0.078;
  const H1 = 0.6;
  const { left, right } = torsoEdges(sk, H0, H1, 0.018);
  // the blouse at the belt: the shirt's hem as the front of the lowest section, hanging a little over the belt
  const hemR = torsoRing(sk, H0);
  const hem: P2[] = [];
  for (let k = 0; k <= 14; k++) {
    const q = k / 14;
    const pt = P(ringPt(hemR, arcT(hemR, q)));
    // the blouse sags between the belt loops
    pt[1] += 0.9 * Math.sin(Math.PI * q) + 0.35 * Math.sin(q * 17);
    hem.push(pt);
  }
  const top = ringArc(torsoRing(sk, H1), 0, 1, 8);
  pen.erase(flat([...hem, ...right.slice().reverse(), ...top.slice().reverse(), ...left]));
  // the contour: heavy on his back (the right, away from the sun), light and broken down his chest
  pen.line(flat(smooth2(right, 1)), 1.05);
  const lc = smooth2(left, 1);
  const cut = Math.floor(lc.length * 0.55);
  pen.line(flat(lc.slice(0, cut)), 0.7);
  pen.line(flat(lc.slice(cut + 3)), 0.6);
  pen.line(flat(hem), 0.75);
  // the dark under the belly's overhang, on the belt
  {
    const R = torsoRing(sk, 0.072);
    for (let j = 0; j < 2; j++) {
      const out: P2[] = [];
      for (let k = 0; k <= 12; k++) {
        const q = 0.05 + 0.9 * (k / 12);
        const pt = P(ringPt(R, arcT(R, q)));
        pt[1] += 0.9 * Math.sin(Math.PI * q) + 0.5 + j * 0.55;
        out.push(pt);
      }
      pen.line(flat(out), j === 0 ? 0.9 : 0.55, 0, 0.95);
    }
  }
  // shade in blue: cross-contour rows wrapping him on the side from the sun, closer under the chest and the arm
  let row = 0;
  for (let h = H0 + 0.012; h < 0.565; h += 0.0185, row++) {
    const R = torsoRing(sk, h);
    const under = h > 0.36 && h < 0.46 ? 0.12 : 0;
    const belly = h < 0.14 ? 0.12 : 0;
    const thr = (row % 2 === 0 ? 0.38 : 0.16) + under + belly;
    shadeRing(pen, R, thr, 0.42, 1, 1, 'right');
  }
  // the placket down his front and its buttons
  const pl: P2[] = [];
  for (let h = 0.09; h <= 0.57; h += 0.03) {
    const o = onTorso(sk, h, 0.02);
    if (o.seen) pl.push(P(o.p));
  }
  if (pl.length >= 2) pen.line(flat(pl), 0.4, 1, 0.9);
  for (let h = 0.14; h <= 0.52; h += 0.085) {
    const o = onTorso(sk, h, 0.06, 0.002);
    if (o.seen) {
      const c = P(o.p);
      pen.line([c[0], c[1], c[0] + 0.15, c[1] + 0.1], 0.75, 1, 0.9);
    }
  }
  // the two flapped chest pockets
  for (const side of [1, -1]) {
    const t0 = side * 0.25;
    const t1 = side * 0.85;
    const flapTop: P2[] = [];
    const flapBot: P2[] = [];
    const bottom: P2[] = [];
    let seen = 0;
    for (let k = 0; k <= 5; k++) {
      const t = lerp(t0, t1, k / 5);
      const a = onTorso(sk, 0.43, t, 0.003);
      const b = onTorso(sk, 0.405, t, 0.004);
      const c = onTorso(sk, 0.315, t, 0.002);
      if (a.seen && b.seen) {
        flapTop.push(P(a.p));
        flapBot.push(P(b.p));
        bottom.push(P(c.p));
        seen++;
      }
    }
    if (seen >= 3) {
      pen.line(flat(flapTop), 0.42, 1, 0.9);
      pen.line(flat(flapBot), 0.55, 1, 1);
      pen.line(flat(bottom), 0.4, 1, 0.7);
      // its sides
      const s0 = onTorso(sk, 0.405, t0, 0.003);
      const s1 = onTorso(sk, 0.315, t0, 0.002);
      const s2 = onTorso(sk, 0.405, t1, 0.003);
      const s3 = onTorso(sk, 0.315, t1, 0.002);
      if (s0.seen && s1.seen) pen.line(flat([P(s0.p), P(s1.p)]), 0.38, 1, 0.75);
      if (s2.seen && s3.seen) pen.line(flat([P(s2.p), P(s3.p)]), 0.38, 1, 0.75);
      // the shadow under the flap
      pen.line(flat(flapBot.map(([x, y]) => [x, y + 0.6] as P2)), 0.4, 1, 0.75);
    }
  }
  // folds: the shirt gathered into the belt, a pull from the far shoulder toward the belly
  for (let k = 0; k < 5; k++) {
    const t = -0.55 + k * 0.32 + 0.08 * hash(41, k);
    const a = onTorso(sk, 0.1, t, 0.002);
    const b = onTorso(sk, 0.15 + 0.03 * hash(43, k), t + 0.05, 0.002);
    if (a.seen && b.seen) pen.line(flat([P(a.p), P(b.p)]), 0.4, 1, 0.75);
  }
  {
    const a = onTorso(sk, 0.4, 1.25, 0.002);
    const b = onTorso(sk, 0.27, 0.95, 0.002);
    const c = onTorso(sk, 0.19, 0.8, 0.002);
    if (a.seen && b.seen && c.seen) pen.line(flat(smooth2([P(a.p), P(b.p), P(c.p)], 3)), 0.42, 1, 0.85);
  }
  // the side seam
  const seam: P2[] = [];
  for (let h = 0.1; h <= 0.44; h += 0.04) {
    const o = onTorso(sk, h, 1.5);
    if (o.seen) seam.push(P(o.p));
  }
  if (seam.length >= 2) pen.line(flat(seam), 0.36, 1, 0.7);
}

// --- the neck, the head, the hat --------------------------------------------------------------------------------
function head(pen: Pen, sk: Skeleton, hat: boolean) {
  // the neck, its upper part in the shadow of the jaw
  const n0 = add(sk.neck, mul(sk.up, -0.02));
  const n1 = add(sk.head, mul(sk.hu, 0.02));
  limb(pen, [n0, n1], [0.06, 0.055], { wl: 0.5, ws: 0.75, seed: 51, shade: { gap: 1.0, core: 0.55, half: 0.75, ink: 0, w: 0.4, a: 0.8 } });
  // the collar: its band round the neck, its points at the open throat
  {
    const R = torsoRing(sk, 0.605);
    const C: Ring = { ...R, d: R.d + 0.012, b: R.b + 0.012 };
    const front = ringArc(C, 0, 1, 10).map(([x, y]) => [x, y - 1.2] as P2);
    pen.line(flat(front), 0.55, 1, 1);
    for (const s of [1, -1]) {
      const a = onTorso(sk, 0.6, s * 0.15, 0.012);
      const b = onTorso(sk, 0.535, s * 0.42, 0.006);
      const c = onTorso(sk, 0.585, s * 0.75, 0.012);
      if (a.seen && b.seen) pen.line(flat([P(a.p), P(b.p), ...(c.seen ? [P(c.p)] : [])]), 0.5, 1, 1);
    }
  }
  // the head: its sections stacked from the chin to the crown, turned and tipped with his look
  const V0 = -0.04;
  const V1 = 0.198;
  const left: P2[] = [];
  const right: P2[] = [];
  const nV = 14;
  for (let i = 0; i <= nV; i++) {
    const v = V0 + ((V1 - V0) * i) / nV;
    const R = headRing(sk, v);
    const e = ringEdges(R);
    left.push(P(ringPt(R, e.tL)));
    right.push(P(ringPt(R, e.tL + Math.PI)));
  }
  const crown = P(headPt(sk, -0.012, 0.2, 0));
  const chin = P(headPt(sk, 0.035, -0.045, 0));
  const outline = [chin, ...left, crown, ...right.slice().reverse()];
  // the nose on the midline
  const faceSeen = dot(sk.hf, VIEW) > -0.25;
  const bridge = headPt(sk, 0.094, 0.098, 0);
  const tip = headPt(sk, 0.124, 0.06, 0);
  const base = headPt(sk, 0.1, 0.044, 0);
  pen.erase(flat(smooth2(outline, 2, true)));
  if (faceSeen) pen.erase(flat([P(bridge), P(tip), P(base)]));
  // the contour: the back of the head heavier
  const sideSign = Math.sign(sk.hf[0]) || 1; // + his face toward the sheet's left
  const faceSide = sideSign > 0 ? left : right;
  const backSide = sideSign > 0 ? right : left;
  pen.line(flat(smooth2(backSide, 2)), 0.85);
  pen.line(flat(smooth2([chin, ...faceSide.slice(0, 4)], 2)), 0.7);
  pen.line(flat(smooth2(faceSide.slice(3), 2)), 0.55);
  if (!hat) pen.line(flat(smooth2([...faceSide.slice(-3), crown, ...backSide.slice(-3).reverse()], 2)), 0.7);
  if (faceSeen) {
    // the nose: its ridge and wing; in profile it stands out of the face's line
    const pb = P(bridge);
    const pt = P(tip);
    const pba = P(base);
    pen.line([pb[0], pb[1], pt[0], pt[1], pba[0], pba[1]], 0.6);
    const wing = P(headPt(sk, 0.096, 0.05, 0.016));
    pen.line([pba[0], pba[1], wing[0], wing[1]], 0.4, 0, 0.8);
  }
  // shade on the side of the face and head away from the sun, and under the jaw
  for (let v = -0.03, row = 0; v < 0.18; v += 0.017, row++) {
    const R = headRing(sk, v);
    shadeRing(pen, R, row % 2 ? 0.2 : 0.38, 0.38, 0, 0.8, 'right');
  }
  {
    // under the jaw: a decisive dark on the neck
    const out: P2[] = [];
    for (let k = 0; k <= 6; k++) {
      const q = k / 6;
      out.push(P(headPt(sk, lerp(0.05, -0.04, q), -0.05 - 0.004 * Math.sin(q * Math.PI), lerp(0.02, 0.05, q))));
    }
    pen.line(flat(out), 1.0, 0, 0.95);
    for (let k = 0; k < 5; k++) {
      const a = P(headPt(sk, 0.03 - k * 0.018, -0.052, 0.03 + k * 0.006));
      const b = P(headPt(sk, 0.025 - k * 0.018, -0.09, 0.03 + k * 0.006));
      pen.line([a[0], a[1], b[0], b[1]], 0.42, 0, 0.9);
    }
  }
  // the ear on the side toward the viewer
  for (const s of [1, -1]) {
    const lz = sk.hl[2] * s;
    if (lz < 0.12) continue;
    const pts: P2[] = [
      P(headPt(sk, -0.004, 0.108, s * 0.074)),
      P(headPt(sk, -0.024, 0.112, s * 0.074)),
      P(headPt(sk, -0.034, 0.085, s * 0.074)),
      P(headPt(sk, -0.026, 0.058, s * 0.072)),
      P(headPt(sk, -0.01, 0.054, s * 0.07)),
    ];
    pen.line(flat(smooth2(pts, 2)), 0.5);
    const inner = P(headPt(sk, -0.016, 0.084, s * 0.076));
    pen.line([inner[0], inner[1], inner[0] + 0.3, inner[1] + 0.8], 0.42, 0, 0.8);
  }
  if (faceSeen) {
    // the sunglasses: dark lenses, the bridge, the arm back to the ear
    for (const s of [1, -1]) {
      const c = headPt(sk, 0.086, 0.1, s * 0.033);
      const nrm = norm(add(sk.hf, mul(sk.hl, s * 0.45)));
      if (dot(nrm, VIEW) < -0.15) continue;
      const lens: P2[] = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const q = add(c, add(mul(sk.hl, Math.cos(a) * 0.016), mul(sk.hu, Math.sin(a) * 0.011 - (Math.sin(a) < 0 ? 0.003 : 0))));
        lens.push(P(q));
      }
      // edge-on in profile: never thinner than a pen's mark
      const cx = lens.reduce((m, q) => m + q[0], 0) / lens.length;
      const wpx = Math.max(...lens.map((q) => Math.abs(q[0] - cx)));
      const k = wpx < 0.9 ? 0.9 / Math.max(0.05, wpx) : 1;
      const L2 = lens.map(([x, y]) => [cx + (x - cx) * k, y] as P2);
      pen.erase(flat(L2));
      pen.line(flat([...L2, L2[0]]), 0.6);
      for (let j = 0; j < 4; j++) {
        const y0 = Math.min(...L2.map((q) => q[1])) + 0.3 + j * 0.45;
        const xs = L2.map((q) => q[0]);
        pen.line([Math.min(...xs) + 0.2, y0, Math.max(...xs) - 0.2, y0 + 0.15], 0.55, 0, 1);
      }
    }
    const br0 = P(headPt(sk, 0.098, 0.104, 0.012));
    const br1 = P(headPt(sk, 0.098, 0.104, -0.012));
    pen.line([br0[0], br0[1], br1[0], br1[1]], 0.5);
    for (const s of [1, -1]) {
      if (sk.hl[2] * s < 0.05) continue;
      const a0 = P(headPt(sk, 0.08, 0.104, s * 0.05));
      const a1 = P(headPt(sk, 0.0, 0.1, s * 0.077));
      const a2 = P(headPt(sk, -0.02, 0.092, s * 0.076));
      pen.line([a0[0], a0[1], a1[0], a1[1], a2[0], a2[1]], 0.5);
    }
    // the short grey beard on the jaw and chin, and the moustache
    for (let k = 0; k < 30; k++) {
      const v = -0.038 + 0.075 * hash(61, k);
      const t = -1.6 + 3.2 * hash(62, k);
      const R = headRing(sk, v, 0.003);
      const n = ringN(R, t);
      if (dot(n, VIEW) < 0.12 || Math.cos(t) < -0.15) continue;
      if (v > 0.02 && Math.abs(Math.sin(t)) < 0.3) continue; // the mouth and the moustache's place
      const q = P(ringPt(R, t));
      pen.line([q[0], q[1], q[0] + 0.15, q[1] + 0.55], 0.4, 0, 0.55 + 0.35 * clamp01(-dot(n, LIGHT) + 0.4));
    }
    const m0 = P(headPt(sk, 0.104, 0.036, 0.006));
    const m1 = P(headPt(sk, 0.09, 0.03, 0.03));
    pen.line([m0[0], m0[1], m1[0], m1[1]], 0.6, 0, 0.85);
    const mo0 = P(headPt(sk, 0.1, 0.022, 0.004));
    const mo1 = P(headPt(sk, 0.088, 0.022, 0.026));
    pen.line([mo0[0], mo0[1], mo1[0], mo1[1]], 0.4, 0, 0.8);
  }
  // hair: under a hat only at the nape and the temple; bareheaded, dark and swept back over the crown
  if (hat) {
    for (let k = 0; k < 9; k++) {
      const s = Math.sign(sk.hl[2]) || 1;
      const a = P(headPt(sk, -0.05 - 0.006 * k, 0.11 - 0.007 * k, s * (0.06 - 0.002 * k)));
      const b = P(headPt(sk, -0.054 - 0.006 * k, 0.07 - 0.007 * k, s * (0.06 - 0.002 * k)));
      pen.line([a[0], a[1], b[0], b[1]], 0.42, 0, 0.9);
    }
    for (let k = 0; k < 4; k++) {
      const s = Math.sign(sk.hl[2]) || 1;
      const a = P(headPt(sk, 0.03 - k * 0.006, 0.135, s * 0.074));
      const b = P(headPt(sk, 0.026 - k * 0.006, 0.105, s * 0.075));
      pen.line([a[0], a[1], b[0], b[1]], 0.4, 0, 0.85);
    }
  } else {
    // a dark mass from the hairline over the crown to the nape: close strokes round the head behind the hairline,
    // and a few swept back over the top
    const hairline = (v: number) => (v >= 0.165 ? 0.08 : lerp(-0.035, 0.08, smoothstep(0.1, 0.165, v)));
    for (let v = 0.1, row = 0; v <= 0.212; v += 0.0075, row++) {
      const R = headRing(sk, Math.min(0.198, v), 0.007);
      let run: P2[] = [];
      const flush = () => {
        if (run.length >= 2) pen.line(flat(run), 0.5, 0, 0.95);
        run = [];
      };
      for (let k = 0; k <= 20; k++) {
        const t = arcT(R, k / 20);
        const u = R.c + R.d * Math.cos(t);
        if (u < hairline(v) - 0.006 * hash(65, row)) run.push(P(ringPt(R, t)));
        else flush();
      }
      flush();
    }
    for (let k = 0; k < 16; k++) {
      const q = k / 15;
      const w = (q - 0.5) * 0.1;
      const a = P(headPt(sk, 0.078, 0.2, w * 0.6));
      const b = P(headPt(sk, -0.06, 0.19 - Math.abs(w) * 0.6, w));
      const m = P(headPt(sk, 0.01, 0.214 - Math.abs(w) * 0.3, w * 0.9));
      pen.line([a[0], a[1], m[0], m[1], b[0], b[1]], 0.5, 0, 0.9);
    }
    const hl: P2[] = [];
    void hl;
  }
}

function drawHat(pen: Pen, sk: Skeleton) {
  // the hat sits low, its brim just above the brow, tipped with the head
  const v0 = 0.142;
  const brim: P2[] = [];
  const brimPt = (t: number, k = 1): V3 => {
    const ru = 0.19 * k;
    const rw = 0.172 * k;
    const droop = 0.006 - 0.028 * Math.pow(Math.cos(t), 2) * Math.min(1, k) - (Math.cos(t) > 0 ? 0.006 * Math.cos(t) : 0);
    return headPt(sk, 0.004 + ru * Math.cos(t), v0 + droop * Math.max(0, (k - 0.5) / 0.5), rw * Math.sin(t));
  };
  const N = 40;
  for (let i = 0; i < N; i++) brim.push(P(brimPt((i / N) * Math.PI * 2)));
  pen.erase(flat(brim));
  // the brim's top: black felt in close strokes running round it, the lit edge left as paper
  for (let k = 0; k < 5; k++) {
    const kk = 0.55 + 0.45 * (k / 4.5);
    const arc: P2[] = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const nrm = norm(add(mul(sk.hu, 1), mul(sub(brimPt(t), sk.head), 0.6)));
      const lit = dot(nrm, LIGHT);
      if (lit > 0.8 && k > 2) {
        if (arc.length >= 2) pen.line(flat(arc), 0.42, 0, 0.8);
        arc.length = 0;
        continue;
      }
      arc.push(P(brimPt(t, kk)));
    }
    if (arc.length >= 2) pen.line(flat(arc), 0.42, 0, 0.8);
  }
  // the brim's edge: heavy, heavier on the side from the sun and along its near rim
  pen.line(flat([...brim, brim[0]]), 0.75);
  const near: P2[] = [];
  for (let i = 0; i <= 20; i++) near.push(P(brimPt(Math.PI * 0.05 + (i / 20) * Math.PI * 0.9 * (sk.hl[2] >= 0 ? 1 : -1) + (sk.hl[2] >= 0 ? 0 : Math.PI * 2))));
  pen.line(flat(near), 1.0);
  // the crown: a pinched crown with a crease, black, a narrow light down its lit side
  const cr = (v: number): Ring => {
    const k = clamp01((v - v0) / 0.112);
    return { o: add(sk.head, mul(sk.hu, v)), f: sk.hf, l: sk.hl, c: 0.002, d: lerp(0.096, 0.082, Math.pow(k, 1.5)), b: lerp(0.085, 0.07, Math.pow(k, 1.5)) };
  };
  const VT = v0 + 0.112;
  const left: P2[] = [];
  const right: P2[] = [];
  for (let i = 0; i <= 6; i++) {
    const v = v0 + 0.004 + ((VT - v0 - 0.004) * i) / 6;
    const R = cr(v);
    const e = ringEdges(R);
    left.push(P(ringPt(R, e.tL)));
    right.push(P(ringPt(R, e.tL + Math.PI)));
  }
  // the top: an oval, dented along the crease from front to back
  const topR = cr(VT);
  const topPts: P2[] = [];
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2;
    const dent = 0.016 * Math.pow(Math.cos(t), 2) + 0.01 * (Math.cos(t) > 0 ? Math.cos(t) : 0);
    topPts.push(P(add(ringPt(topR, t), mul(sk.hu, -dent))));
  }
  const base = ringArc(cr(v0 + 0.004), 1, 0, 12);
  // the crown's clearing: up the left side, over the top, down the right, back along the front of its base
  const eTop = ringEdges(topR);
  const topArcBack: P2[] = [];
  for (let k = 0; k <= 12; k++) {
    const t = eTop.tL - eTop.dir * Math.PI * (k / 12);
    const dent = 0.016 * Math.pow(Math.cos(t), 2) + 0.01 * (Math.cos(t) > 0 ? Math.cos(t) : 0);
    topArcBack.push(P(add(ringPt(topR, t), mul(sk.hu, -dent))));
  }
  pen.erase(flat([...left, ...topArcBack, ...right.slice().reverse(), ...base]));
  pen.line(flat(left), 0.7);
  pen.line(flat(right), 1.0);
  pen.line(flat(topArcBack), 0.8);
  // the near edge of the top's oval, and the crease
  const topFront: P2[] = [];
  for (let k = 0; k <= 12; k++) {
    const t = eTop.tL + eTop.dir * Math.PI * (k / 12);
    const dent = 0.016 * Math.pow(Math.cos(t), 2) + 0.01 * (Math.cos(t) > 0 ? Math.cos(t) : 0);
    topFront.push(P(add(ringPt(topR, t), mul(sk.hu, -dent))));
  }
  pen.line(flat(topFront), 0.5, 0, 0.9);
  const crease: P2[] = [];
  for (let k = 0; k <= 8; k++) {
    const u = lerp(0.07, -0.07, k / 8);
    crease.push(P(headPt(sk, u, VT - 0.022 - 0.006 * Math.sin((k / 8) * Math.PI), 0)));
  }
  pen.line(flat(crease), 0.6);
  void topPts;
  // the felt: strokes up the crown, close on the side from the sun, a strip of light left down its lit side
  const n = 40;
  for (let k = 0; k <= n; k++) {
    const q = k / n;
    const Rb = cr(v0 + 0.03);
    const t = arcT(Rb, q);
    const lit = dot(ringN(Rb, t), LIGHT);
    if (lit > 0.62 && k % 2) continue;
    const a = P(ringPt(cr(v0 + 0.024), t));
    const b = P(add(ringPt(cr(VT - 0.004), t), mul(sk.hu, -0.016 * Math.pow(Math.cos(t), 2))));
    pen.line([a[0], a[1], b[0], b[1]], 0.5, 0, lit > 0.62 ? 0.75 : 1);
  }
  // the band: two lines round the base and a dark between
  for (let j = 0; j < 4; j++) {
    const R = cr(v0 + 0.006 + j * 0.0055);
    pen.line(flat(ringArc(R, 0, 1, 12)), j === 0 || j === 3 ? 0.55 : 0.5, 0, 1);
  }
  // the chin cord: from under the brim by the ear on the near side, round under the chin
  const s = Math.sign(sk.hl[2]) || 1;
  const cord = [P(headPt(sk, -0.015, v0 - 0.01, s * 0.08)), P(headPt(sk, 0.0, 0.04, s * 0.07)), P(headPt(sk, 0.03, -0.06, s * 0.03)), P(headPt(sk, 0.05, -0.08, 0))];
  pen.line(flat(smooth2(cord, 3)), 0.38, 0, 0.85);
  // the brim's shadow across his face
  if (dot(sk.hf, VIEW) > -0.25) {
    for (let k = 0; k < 2; k++) {
      const v = v0 - 0.012 - k * 0.01;
      const R = headRing(sk, v, 0.001);
      const out: P2[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = -1.2 + 2.4 * (i / 10);
        if (dot(ringN(R, t), VIEW) < 0.05) continue;
        out.push(P(ringPt(R, t)));
      }
      if (out.length >= 2) pen.line(flat(out), 0.45, 0, 0.9 - k * 0.15);
    }
  }
}

// --- the running line ---------------------------------------------------------------------------------------------
function runningLine(sk: Skeleton, rod3: V3[], p: Pose): { front: number[][]; behind: number[][] } {
  const guide = rod3[4];
  const grip = add(sk.handR, mul(norm(sub(rod3[2], rod3[1])), 0.02));
  const hand = sk.handL;
  const rest: V3 = [REST.lhx, REST.lhy, REST.lhz];
  const pinch = clamp01(1 - len(sub(hand, rest)) / 0.14);
  const out: number[][] = [];
  // guide to the line hand, by way of the rod hand's finger when he holds it there
  const a = P(guide);
  const b = P(grip);
  const c = P(hand);
  const mid: P2 = [lerp((a[0] + c[0]) / 2, b[0], pinch), lerp((a[1] + c[1]) / 2 + 1.5, b[1], pinch)];
  out.push(flat(smooth2([a, mid, c], 4)));
  // the slack: a loop hanging from the line hand back to the reel
  const reel = add(rod3[0], [0, -0.03, 0]);
  const low = Math.min(hand[1], reel[1]) - 0.3 - 0.08 * Math.sin(p.L * 0.7);
  const ctl: V3 = [(hand[0] + reel[0]) / 2 + 0.04, low, (hand[2] + reel[2]) / 2 + 0.06];
  // the loop's fall from his hand hangs in front of him; its rise to the reel, on his far side, goes behind him
  const pts: P2[] = [];
  const back: P2[] = [];
  let lowest = 0;
  const q: V3[] = [];
  for (let k = 0; k <= 16; k++) {
    const t = k / 16;
    const u = 1 - t;
    q.push([u * u * hand[0] + 2 * u * t * ctl[0] + t * t * reel[0], u * u * hand[1] + 2 * u * t * ctl[1] + t * t * reel[1], u * u * hand[2] + 2 * u * t * ctl[2] + t * t * reel[2]]);
    if (q[k][1] < q[lowest][1]) lowest = k;
  }
  // when the reel is low (the rod held low) the whole loop is in front of him
  const split = reel[1] < 1.12 ? 16 : Math.min(16, lowest + 1);
  q.forEach((v, k) => {
    if (k <= split) pts.push(P(v));
    if (k >= split) back.push(P(v));
  });
  out.push(flat(pts));
  return { front: out, behind: back.length >= 2 ? [flat(back)] : [] };
}

export { ROD };
