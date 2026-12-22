// Jack, drawn: the cel hand of _sand-to-sea-figure-ink.ts over the skeleton of _sand-to-sea-figure-rig.ts.
// His clothes from IMG_1603: a boxy short-sleeved knit shirt in vertical sage and cream stripes with a sage
// collar, cuffs and hem band, loose cream trousers, bare feet, dark tousled hair with a tuft at the crown,
// a dark cord on his wrist. Lit from the upper right, warm, as the dunes were late that afternoon.
//
// The camera looks straight across his line of travel from a little above (PHI); his body is turned a little
// toward the viewer (the rig's yaw bias), so his face and the stripes on his chest show as he crosses.

import {
  type Frame,
  type P2,
  type Part,
  type Style,
  type V3,
  add,
  at,
  castOn,
  clamp,
  dirIn,
  dot,
  drawLayer,
  hull,
  paperFor,
  lerp,
  mix3,
  mul,
  norm,
  norm2,
  smooth,
  smoothPath,
  strokeLine,
  sub,
  thin,
  tube,
} from './_sand-to-sea-figure-ink';
import { type Skeleton, HEEL, TOE, ANKLE } from './_sand-to-sea-figure-rig';

export const PHI = 0.2; // the camera's look down (rad)
const CP = Math.cos(PHI);
const SP = Math.sin(PHI);
/** toward the camera */
const CAM: V3 = [0, SP, CP];

export const COL = {
  // keyed to the photograph's late afternoon: warm skin and creams, shadows a warm brown, the line the colour
  // of the deepest shade in the ripples
  ink: 'rgb(98,58,32)',
  skin: 'rgb(241,194,150)',
  lips: 'rgb(198,112,90)',
  hair: 'rgb(92,61,40)',
  hairShade: 'rgb(178,146,126)',
  hairLit: 'rgba(168,118,76,0.9)',
  cream: 'rgb(247,234,206)',
  sage: 'rgb(141,147,104)',
  band: 'rgb(122,129,90)',
  trousers: 'rgb(245,233,207)',
  cord: 'rgb(52,36,30)',
  eye: 'rgb(40,26,22)',
  shade: 'rgb(222,192,170)',
  far: 'rgb(244,232,220)',
  blush: 'rgba(232,118,86,0.22)',
  fold: 'rgba(160,112,78,0.55)',
  bounce: 'rgba(132,78,30,0.38)',
};

export interface View {
  /** screen px of the world origin (the sand at x = 0, z = 0) */
  ox: number;
  oy: number;
  /** px per cm */
  s: number;
  facing: 1 | -1;
}
export const proj = (v: V3): P2 => [v[0], -v[1] * CP + v[2] * SP];
export const groundToScreen = (view: View, x: number, z: number): P2 => [view.ox + view.facing * view.s * x, view.oy + view.s * z * SP];

/** Line weight in px for a figure drawn at s px per cm: about 1 px at 120 px tall, 2.4 at 420. */
export const linePx = (s: number) => 0.5 + 0.78 * s;

/** How far the cloth and hair trail their joints (cm, world), from the figure's springs. */
export interface Lag {
  hair: V3;
  hem: [V3, V3];
  shirt: V3;
}
export interface DrawOpts {
  /** device px per css px of the context drawn into (for the soft edges) */
  dev?: number;
  /** a shadow cast on the sand toward the lower left, and contact shadows under the feet, drawn into this
   *  context (in the same coordinates as the figure); null: none */
  shadowCtx?: CanvasRenderingContext2D | null;
  /** the shadow context multiplies over the photograph (its canvas has mix-blend-mode: multiply): the shadow is
   *  then a tint, the photograph's own shade; otherwise it is laid on with alpha */
  shadowMultiply?: boolean;
  /** colour of the cast shadow (a multiply tint, or an rgba with alpha) */
  shadowColor?: string;
  lag?: Lag | null;
  /** the painted finish (grain, soft shadow edges, bounce, broken line); false: flat */
  paint?: boolean;
  /** a scratch context the size of `ctx`'s canvas, for the soft shadow shapes */
  scratch?: CanvasRenderingContext2D | null;
}
const ZERO: V3 = [0, 0, 0];
const lag2 = (v: V3, max: number): P2 => {
  const p = proj(v);
  const l = Math.hypot(p[0], p[1]);
  return l > max ? [(p[0] / l) * max, (p[1] / l) * max] : p;
};

export function drawJack(ctx: CanvasRenderingContext2D, sk: Skeleton, prev: Skeleton | null, dt: number, view: View, o: DrawOpts = {}) {
  const s = view.s;
  const lw = linePx(s) / s;
  const L: P2 = norm2([0.62 * view.facing, -0.78]);
  const dev = (o.dev ?? 1) * s;
  const P = proj;
  const pose = sk.pose;
  const lag = o.lag ?? { hair: ZERO, hem: [ZERO, ZERO], shirt: ZERO };
  const paint = o.paint ?? true;
  const pp = paint ? paperFor(ctx, COL.ink) : null;
  const px0 = sk.pelvis.o[0];
  const st: Style = {
    lw,
    ink: COL.ink,
    L,
    shade: COL.shade,
    far: COL.far,
    dev,
    soft: paint ? 0.5 : 0,
    bounce: paint ? COL.bounce : undefined,
    bounceW: 3.4,
    box: [px0 - 170, -270, 340, 320],
    // the grain fades at small sizes, where it would only be noise
    paper: pp ? { ...pp, scale: 0.16, k: 0.32 * clamp((dev - 1) / 3, 0.25, 1) } : null,
    scratch: o.scratch ?? null,
  };
  const ang = (a: P2, b: P2) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  ctx.save();
  ctx.translate(view.ox, view.oy);
  ctx.scale(s * view.facing, s);

  // ---------- build the parts ----------
  // legs and feet
  const legs: Path2D[] = [];
  const legParts: Part[][] = [[], []];
  const footParts: Part[][] = [[], []];
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    const g = sk.foot[i];
    footParts[i].push({ path: smoothPath(thin(hull(footPoints(g, side).map(P)), 0.35)), fill: COL.skin, shade: 1.0, far: i === 1, anchor: [P(g.ball)[0], P(g.ball)[1], 0] });
    const leg = trouserLeg(sk, i as 0 | 1, lag2(lag.hem[i], 4.5), lw);
    legs.push(leg.path);
    legParts[i].push({ path: leg.path, fill: COL.trousers, shade: 3.4, far: i === 1, anchor: leg.anchor, bounce: 1, after: leg.folds });
  }
  // the seat between the legs' tops (with the far leg)
  const seatPts: P2[] = [];
  for (const h of [-6, 0, 6]) for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    seatPts.push(P(at(sk.pelvis, 9.6 * Math.cos(a) + 0.5, h, 13.5 * Math.sin(a))));
  }
  const seat = smoothPath(thin(hull(seatPts), 0.6));
  const pel2 = P(sk.pelvis.o);
  legParts[1].push({ path: seat, fill: COL.trousers, shade: 3.4, anchor: [pel2[0], pel2[1], 0] });

  // torso: rings round a spine that bends, so the shirt bends, twists and bunches with him
  const T = torsoRings(sk, lag2(lag.shirt, 2.5));
  const torso = torsoPath(T);
  const spineA = ang(P(T[0].F.o), P(T[T.length - 1].F.o));

  // arms
  const arm = [0, 1].map((i) => armParts(sk, i as 0 | 1, lw));

  // head, hair
  const H = headParts(sk, prev, dt, lw, lag.hair);
  const hd2 = P(sk.head.o);

  // ---------- the shadow on the sand ----------
  if (o.shadowCtx) {
    const sc = o.shadowCtx;
    sc.save();
    sc.translate(view.ox, view.oy);
    sc.scale(s * view.facing, s);
    // the sun is low in the upper right of the photograph: the shadow falls to the lower left
    // DOMMatrix(a, b, c, d, e, f): x' = a x + c y + e, y' = b x + d y + f; y is negative going up
    const sh = new Path2D();
    // (about as long as he is tall, at this sun height, and lying well down the slope toward us: a shape, not a sliver)
    const m = new DOMMatrix([1, 0, (1.0 * view.facing) / CP, -0.36 / CP, 0, 0]);
    for (const p of [...legs, seat, torso, H.head, H.hair, H.neck, ...arm.map((a) => a.arm), ...arm.map((a) => a.sleeve), ...arm.map((a) => a.hand), ...footParts.flat().map((f) => f.path)]) sh.addPath(p, m);
    const mult = o.shadowMultiply ?? false;
    const col = o.shadowColor ?? (mult ? 'rgb(176,140,104)' : 'rgba(92,54,20,0.34)');
    // denser at his feet, opening out toward the head's end
    const feetX = (P(sk.foot[0].ball)[0] + P(sk.foot[1].ball)[0]) / 2;
    const gr = sc.createLinearGradient(feetX, 0, feetX - 1.2 * view.facing * 190, 0);
    gr.addColorStop(0, col);
    gr.addColorStop(1, mult ? mixRGB(col, 'rgb(255,255,255)', 0.45) : withAlpha(col, 0.55));
    if (mult) sc.globalCompositeOperation = 'multiply';
    sc.filter = `blur(${Math.max(0.8, 2.0 * dev).toFixed(2)}px)`;
    sc.fillStyle = gr;
    sc.fill(sh);
    sc.filter = 'none';
    // contact: a tight dark under each foot that touches the sand
    for (let i = 0; i < 2; i++) {
      const g = sk.foot[i];
      if (g.contact <= 0.02) continue;
      const a = P([g.ball[0] - 6 * g.F.f[0], 0, g.ball[2] - 6 * g.F.f[2]]);
      const rg = sc.createRadialGradient(a[0], a[1], 0, a[0], a[1], 15);
      if (mult) {
        rg.addColorStop(0, mixRGB('rgb(150,110,74)', 'rgb(255,255,255)', 1 - g.contact));
        rg.addColorStop(1, 'rgb(255,255,255)');
      } else {
        rg.addColorStop(0, `rgba(78,44,16,${(0.5 * g.contact).toFixed(3)})`);
        rg.addColorStop(1, 'rgba(78,44,16,0)');
      }
      sc.fillStyle = rg;
      sc.save();
      sc.translate(a[0], a[1]);
      sc.scale(1, 0.22);
      sc.translate(-a[0], -a[1]);
      sc.beginPath();
      sc.arc(a[0], a[1], 15, 0, Math.PI * 2);
      sc.fill();
      sc.restore();
    }
    sc.restore();
  }

  // ---------- paint, far to near ----------
  const soft = (k: number) => (paint ? k * dev : 0);
  drawLayer(ctx, arm[1].armL, st);
  drawLayer(ctx, [{ ...arm[1].sleeveP, ink: 0.8 }], st);
  // each foot, the shadow of its hem on it, then the trouser leg over both
  for (const i of [1, 0]) {
    drawLayer(ctx, footParts[i], st);
    castOn(ctx, legs[i], footParts[i][0].path, -L[0] * 1.2, -L[1] * 1.2 + 1.0, COL.shade, soft(0.5));
    drawLayer(ctx, legParts[i], st);
  }
  // the shirt's shadow on the trousers
  for (const lp of legs) castOn(ctx, torso, lp, -L[0] * 2.4, -L[1] * 2.4 + 1.6, COL.shade, soft(0.9));
  castOn(ctx, torso, seat, -L[0] * 2.4, -L[1] * 2.4 + 1.6, COL.shade, soft(0.9));
  // the hair behind his head, then the neck
  drawLayer(ctx, [{ path: H.hairBack, fill: COL.hair, shade: 1.2, shadeColor: COL.hairShade, anchor: [hd2[0], hd2[1], 0], grain: 0.35 }], st);
  drawLayer(ctx, [{ path: H.neck, fill: COL.skin, shade: 2.2, anchor: [hd2[0], hd2[1], 0] }], st);
  castOn(ctx, H.head, H.neck, -L[0] * 1.5, -L[1] * 1.5 + 1.5, COL.shade, soft(0.6));
  // shirt
  drawLayer(ctx, [{ path: torso, fill: (c, p) => paintShirt(c, p, T, sk), shade: 4.4, anchor: [pel2[0], pel2[1], spineA + Math.PI / 2], bounce: 1.2, after: (c) => shirtFolds(c, T, sk, torso, lw) }], st);
  // the neck again inside the open collar, in the collar's shadow
  {
    ctx.save();
    ctx.clip(H.opening);
    ctx.fillStyle = COL.skin;
    ctx.fill(H.neck);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = COL.shade;
    ctx.fill(H.opening);
    ctx.restore();
  }
  drawLayer(ctx, [{ path: H.collar, fill: COL.band, shade: 1.2, ink: 0.7, anchor: [hd2[0], hd2[1], 0] }], st);
  // head
  drawLayer(ctx, [{ path: H.head, fill: COL.skin, shade: 2.6, after: H.face, anchor: [hd2[0], hd2[1], 0], bounce: 0.5 }], st);
  if (H.ear) drawLayer(ctx, [{ path: H.ear, fill: COL.skin, shade: 1.0, ink: 0.6, after: H.earIn }], st);
  castOn(ctx, H.hair, H.head, -L[0] * 1.4, -L[1] * 1.4 + 0.6, COL.shade, soft(0.5));
  drawLayer(ctx, [{ path: H.hair, fill: COL.hair, shade: 1.2, shadeColor: COL.hairShade, after: H.hairIn, anchor: [hd2[0], hd2[1], 0], grain: 0.35 }], st);
  // near arm
  drawLayer(ctx, arm[0].armL, st);
  castOn(ctx, arm[0].sleeve, arm[0].arm, -L[0] * 1.6, -L[1] * 1.6 + 0.8, COL.shade, soft(0.5));
  drawLayer(ctx, [{ ...arm[0].sleeveP, ink: 0.8 }], st);
  if (pose.shh > 0.6) drawLayer(ctx, [arm[0].fingerP], st);
  ctx.restore();
  void P;
}
function rgbOf(c: string): number[] {
  return (c.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']).map(Number);
}
function mixRGB(a: string, b: string, k: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return `rgb(${[0, 1, 2].map((i) => Math.round(lerp(x[i], y[i], k))).join(',')})`;
}
function withAlpha(c: string, k: number): string {
  const x = rgbOf(c);
  return `rgba(${x[0]},${x[1]},${x[2]},${((x[3] ?? 1) * k).toFixed(3)})`;
}

// ---------- the trousers ----------
// Loose straight-leg cotton: straight thigh and shin, a knee that makes a corner in front and tucks behind, a
// straight-cut hem wider than the ankle that sits on the instep in front (the break) and hangs lower at the
// heel, and the hem trailing the foot's motion. Folds behind the knee and down the thigh come and go with the
// bend.
function trouserLeg(sk: Skeleton, i: 0 | 1, lagP: P2, lw: number) {
  const P = proj;
  const h = P(sk.hip[i]);
  const k = P(sk.knee[i]);
  const a = P(sk.ankle[i]);
  const dT = norm2(sub2(k, h));
  const dS = norm2(sub2(a, k));
  // the front: the way the foot points, as seen
  const fwd = norm2(sub2(P(add(sk.knee[i], sk.foot[i].F.f)), k));
  const perp = (d: P2): P2 => {
    const n: P2 = [-d[1], d[0]];
    return dot2(n, fwd) >= 0 ? n : [-n[0], -n[1]];
  };
  const nT = perp(dT);
  const nS = perp(dS);
  const nK = norm2(add2(nT, nS));
  const bend = Math.acos(clamp(dot2(dT, dS), -1, 1));
  const hem = add2(add2(a, mul2(dS, 2.2)), lagP);
  const lagMid = mul2(lagP, 0.45);
  const wH = 9.4;
  const wT = 8.7;
  const wK = 7.7;
  const wS = 7.5;
  const wHem = 8.1;
  const thighMid = lerp2v(h, k, 0.5);
  const shinMid = add2(lerp2v(k, a, 0.5), lagMid);
  const F0 = add2(add2(h, mul2(nT, wH)), mul2(dT, -9));
  const F1 = add2(thighMid, mul2(nT, wT));
  const F2 = add2(k, mul2(nK, wK + 0.9 * bend));
  const F3 = add2(shinMid, mul2(nS, wS));
  const F4 = add2(add2(hem, mul2(nS, wHem)), mul2(dS, -1.6));
  const H4 = add2(add2(hem, mul2(nS, 0)), mul2(dS, 1.2));
  const B4 = add2(add2(hem, mul2(nS, -wHem)), mul2(dS, 3.0));
  const B3 = add2(shinMid, mul2(nS, -wS * 0.98));
  const B2 = add2(k, mul2(nK, -(wK - 1.9 * Math.min(1.2, bend))));
  const B1 = add2(thighMid, mul2(nT, -wT));
  const B0 = add2(add2(h, mul2(nT, -wH)), mul2(dT, -9));
  const out: P2[] = [F0, F1, lerp2v(F1, F2, 0.75), F2, lerp2v(F2, F3, 0.3), F3, lerp2v(F3, F4, 0.7), F4, lerp2v(F4, H4, 0.5), H4, lerp2v(H4, B4, 0.5), B4, lerp2v(B4, B3, 0.3), B3, lerp2v(B3, B2, 0.7), B2, lerp2v(B2, B1, 0.3), B1, B0];
  const path = smoothPath(out, true, 0.55);
  const folds = (c: CanvasRenderingContext2D) => {
    c.save();
    c.clip(path);
    c.fillStyle = COL.fold;
    const w = lw * 0.5;
    // the break: cloth resting on the instep
    strokeLine(c, [add2(add2(hem, mul2(nS, wHem - 0.6)), mul2(dS, -5.2)), add2(add2(hem, mul2(nS, wHem * 0.25)), mul2(dS, -3.4)), add2(add2(hem, mul2(nS, -wHem * 0.3)), mul2(dS, -4.6))], w, 0.4, 0.5);
    // behind the knee: two creases fanning from the crook, longer the more it bends
    const kb = clamp((bend - 0.12) / 0.8, 0, 1);
    if (kb > 0.02) {
      strokeLine(c, [add2(B2, mul2(nK, 0.6)), add2(add2(k, mul2(nK, -2.5)), mul2(dS, 4 + 4 * kb)), add2(add2(k, mul2(nK, 1.5)), mul2(dS, 7 + 7 * kb))], w * (0.6 + 0.5 * kb), 0.3, 0.5);
      strokeLine(c, [add2(B2, mul2(nK, 0.8)), add2(add2(k, mul2(nK, -2.0)), mul2(dT, -(4 + 4 * kb))), add2(add2(k, mul2(nK, 1.8)), mul2(dT, -(7 + 6 * kb)))], w * (0.5 + 0.5 * kb), 0.3, 0.5);
    }
    // a long fold down the front of the shin, from the knee toward the hem
    strokeLine(c, [add2(F2, add2(mul2(nS, -2.4), mul2(dS, 3))), add2(F3, mul2(nS, -3.0)), add2(F4, add2(mul2(nS, -3.2), mul2(dS, -6)))], w * 0.7, 0.4, 0.4);
    // the pull across the thigh from the seat toward the knee, when the leg reaches forward
    const reach = clamp((dot2(dT, fwd) - 0.12) / 0.4, 0, 1);
    if (reach > 0.02) strokeLine(c, [add2(B0, add2(mul2(dT, 10), mul2(nT, 1.5))), add2(thighMid, mul2(nT, -1)), add2(F2, add2(mul2(nT, -2.5), mul2(dT, -4)))], w * (0.5 + 0.5 * reach), 0.4, 0.4);
    c.restore();
  };
  return { path, folds, anchor: [h[0], h[1], Math.atan2(dT[1], dT[0])] as [number, number, number] };
}
const HIPW_T = 6.5;
const add2 = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]];
const sub2 = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const mul2 = (a: P2, k: number): P2 => [a[0] * k, a[1] * k];
const rot2 = (a: P2, r: number): P2 => [a[0] * Math.cos(r) - a[1] * Math.sin(r), a[0] * Math.sin(r) + a[1] * Math.cos(r)];

function footPoints(g: Skeleton['foot'][0], side: number): V3[] {
  const F = g.F;
  const Tt = g.T;
  const out: V3[] = [];
  for (const z of [-1, 1]) {
    out.push(at(F, HEEL + 1.8, 0.2, z * 3.0));
    out.push(at(F, HEEL - 0.2, 2.4, z * 2.6));
    out.push(at(F, HEEL + 1.5, 6.5, z * 2.8));
    out.push(at(F, -8, 0.6, z * 3.7));
    out.push(at(F, -1, 0.2, z * 4.4));
    out.push(at(F, ANKLE[0] + 1, ANKLE[1] + 2.2, z * 3.1));
    out.push(at(F, -6, 6.3, z * 3.3));
    out.push(at(F, -1.5, 3.4, z * 3.9));
    out.push(at(Tt, 3.5, 0.25, z * 4.0));
    out.push(at(Tt, TOE - 0.6, 0.5, z * 2.6));
    out.push(at(Tt, 5, 2.3, z * 3.2));
  }
  out.push(at(Tt, TOE + 0.3, 1.0, side * 1.6));
  return out;
}

// ---------- the shirt ----------
interface Ring {
  F: Frame;
  rx: number;
  rz: number;
  pts: V3[];
  h: number;
}
const RINGS: [number, number, number, number][] = [
  // height above the hip joints, half-depth, half-width, forward
  [2, 11.8, 17.0, 0.4],
  [8, 11.6, 16.8, 0.5],
  [15, 11.3, 16.5, 0.8],
  [22, 11.2, 16.4, 1.0],
  [29, 11.6, 16.8, 1.5],
  [36, 12.2, 17.4, 2.0],
  [41, 12.0, 18.8, 1.7],
  [45, 11.2, 19.6, 1.2],
  [50, 8.8, 16.0, 0.4],
  [53.2, 6.2, 8.4, 0.6],
];
/** The torso's rings round a spine that curves from the pelvis (upright) to the chest (pitched, rolled,
 *  twisted), stretched or squashed along it, the hem trailing the hips by `hemLag`. */
function torsoRings(sk: Skeleton, hemLag: P2): Ring[] {
  const p = sk.pose;
  const sq = 1 + p.sq;
  const wide = 1 - p.sq * 0.5;
  const L = SPINE_T * sq;
  const P0 = sk.pelvis.o;
  const P3 = add(P0, mul(sk.chest.u, L));
  const P1 = add(P0, mul(sk.pelvis.u, L * 0.42));
  const P2_ = add(P3, mul(sk.chest.u, -L * 0.42));
  const bez = (t: number): V3 => {
    const u = 1 - t;
    return add(add(mul(P0, u * u * u), mul(P1, 3 * u * u * t)), add(mul(P2_, 3 * u * t * t), mul(P3, t * t * t)));
  };
  // the hem's lag is a 2D offset; bring it back to the world (it lies across the camera)
  const lag3: V3 = [hemLag[0], -hemLag[1] / CP, 0];
  const out: Ring[] = [];
  for (const [h, rx, rz, fw] of RINGS) {
    const k = smooth((h - 2) / 36);
    const f = norm(mix3(sk.pelvis.f, sk.chest.f, k));
    const u = norm(mix3(sk.pelvis.u, sk.chest.u, k));
    const s = norm(mix3(sk.pelvis.s, sk.chest.s, k));
    const t = (h * sq) / L;
    let o = t <= 1 ? bez(t) : add(P3, mul(sk.chest.u, (t - 1) * L));
    // the shoulders rise in a startle
    o = add(o, mul(u, p.shrug * 4.2 * smooth((h - 36) / 12)));
    o = add(o, mul(f, fw));
    o = add(o, mul(lag3, 1 - smooth(h / 16)));
    const F: Frame = { o, f, u, s };
    const RX = rx * wide;
    const RZ = rz * wide;
    const pts: V3[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      pts.push(at(F, RX * Math.cos(a), 0, RZ * Math.sin(a)));
    }
    out.push({ F, rx: RX, rz: RZ, pts, h });
  }
  return out;
}
const SPINE_T = 53;
/** One shape from the rings: neighbouring rings hulled in pairs, so the outline can bend in at the waist. */
function torsoPath(R: Ring[]): Path2D {
  const p = new Path2D();
  for (let i = 0; i < R.length - 1; i++) smoothPath(thin(hull([...R[i].pts, ...R[i + 1].pts].map(proj)), 0.8), true, 1, p);
  return p;
}
/** Creases across the front of the waist when he bends or squashes; one down the back when he arches. */
function shirtFolds(c: CanvasRenderingContext2D, R: Ring[], sk: Skeleton, path: Path2D, lw: number) {
  const p = sk.pose;
  const bunch = clamp((p.spitch - 0.07) / 0.16, 0, 1) + clamp(-p.sq / 0.08, 0, 1) * 0.7;
  if (bunch < 0.03) return;
  const F = R[3].F;
  const a0 = Math.atan2(dot(CAM, F.s) * R[3].rz, dot(CAM, F.f) * R[3].rx);
  c.save();
  c.clip(path);
  c.fillStyle = COL.fold;
  const k = Math.min(1, bunch);
  for (const [h, a1, a2] of [
    [11, -0.1, 0.9],
    [16.5, 0.1, 1.1],
    [22, -0.05, 0.7],
  ] as [number, number, number][]) {
    const r = ringAt(R, h);
    const pts: P2[] = [];
    // from the front round toward the camera, sagging a little in the middle
    const from = 0 + a1 * Math.sign(a0 || 1);
    const to = lerp(from, a0, a2);
    for (let j = 0; j <= 4; j++) {
      const a = lerp(from, to, j / 4);
      const sag = Math.sin((Math.PI * j) / 4) * 1.4 * k;
      pts.push(proj(at(r.F, r.rx * 1.01 * Math.cos(a), -sag, r.rz * 1.01 * Math.sin(a))));
    }
    strokeLine(c, pts, lw * 0.5 * (0.5 + 0.5 * k), 0.4, 0.4);
  }
  c.restore();
}
function paintShirt(c: CanvasRenderingContext2D, path: Path2D, R: Ring[], sk: Skeleton) {
  c.save();
  c.clip(path);
  c.fillStyle = COL.cream;
  c.fill(path);
  // where on the rings the camera looks straight in
  const F = R[3].F;
  const a0 = Math.atan2(dot(CAM, F.s) * R[3].rz, dot(CAM, F.f) * R[3].rx);
  const N = 30;
  const per = (Math.PI * 2) / N;
  const body = R.filter((r) => r.h <= 50);
  c.fillStyle = COL.sage;
  for (let k = 0; k < N; k++) {
    const a = k * per + 0.04;
    let d = a - a0;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) > 1.75) continue;
    const hw = per * 0.27;
    const left: P2[] = [];
    const right: P2[] = [];
    for (const r of body) {
      left.push(proj(at(r.F, r.rx * Math.cos(a - hw), 0, r.rz * Math.sin(a - hw))));
      right.push(proj(at(r.F, r.rx * Math.cos(a + hw), 0, r.rz * Math.sin(a + hw))));
    }
    const p = new Path2D();
    smoothPath([...left, ...right.reverse()], true, 0.5, p);
    c.fill(p);
  }
  // the hem band and a seam line over it
  const band = (h0: number, h1: number, col: string) => {
    const lo = ringAt(R, h0);
    const hi = ringAt(R, h1);
    const pts0: P2[] = [];
    const pts1: P2[] = [];
    for (let i = 0; i <= 24; i++) {
      const a = a0 - 1.9 + (3.8 * i) / 24;
      pts0.push(proj(at(lo.F, lo.rx * 1.02 * Math.cos(a), 0, lo.rz * 1.02 * Math.sin(a))));
      pts1.push(proj(at(hi.F, hi.rx * 1.02 * Math.cos(a), 0, hi.rz * 1.02 * Math.sin(a))));
    }
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(pts0[0][0], pts0[0][1] + 4);
    for (const q of pts0) c.lineTo(q[0], q[1] + 0.0);
    c.lineTo(pts0[pts0.length - 1][0], pts0[pts0.length - 1][1] + 4);
    c.lineTo(pts0[pts0.length - 1][0], pts0[pts0.length - 1][1] + 8);
    for (let i = pts1.length - 1; i >= 0; i--) c.lineTo(pts1[i][0], pts1[i][1]);
    c.closePath();
    c.fill();
  };
  // fill from the hem up to the band's top edge
  band(-4, 6.0, COL.band);
  c.restore();
  void sk;
}
function ringAt(R: Ring[], h: number): Ring {
  if (h <= R[0].h) {
    const r = R[0];
    return { ...r, F: { ...r.F, o: add(r.F.o, mul(r.F.u, h - r.h)) } };
  }
  for (let i = 0; i < R.length - 1; i++) {
    const a = R[i];
    const b = R[i + 1];
    if (h <= b.h) {
      const k = (h - a.h) / (b.h - a.h);
      return {
        F: { o: mix3(a.F.o, b.F.o, k), f: norm(mix3(a.F.f, b.F.f, k)), u: norm(mix3(a.F.u, b.F.u, k)), s: norm(mix3(a.F.s, b.F.s, k)) },
        rx: lerp(a.rx, b.rx, k),
        rz: lerp(a.rz, b.rz, k),
        pts: [],
        h,
      };
    }
  }
  return R[R.length - 1];
}

// ---------- arms and hands ----------
function armParts(sk: Skeleton, i: 0 | 1, lw: number) {
  const P = proj;
  const pose = sk.pose;
  const far = i === 1;
  const sh = sk.shoulder[i];
  const el = sk.elbow[i];
  const wr = sk.wrist[i];
  const S = P(sh);
  const E = P(el);
  const W = P(wr);
  const armOut = tube([S, E, W], [4.5, 3.8, 2.6], [4.5, 3.8, 2.6], 0.4, 0.2);
  const arm = smoothPath(armOut);
  // the hand, built on the forearm's line
  let d = norm2(sub2(W, E));
  const limp = i === 0 ? pose.limp * (1 - pose.shh) : pose.limp;
  if (limp > 0) {
    // the wrist drops: turn the hand toward the ground
    const ang = Math.atan2(d[1], d[0]);
    const down = Math.PI / 2;
    let diff = down - ang;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    d = rot2(d, clamp(diff, -1.5, 1.5) * 0.85 * limp);
  }
  const shh = i === 0 ? smooth((pose.shh - 0.3) / 0.5) : 0;
  const hand = new Path2D();
  const handPts: P2[][] = [];
  const nrm: P2 = [-d[1], d[0]];
  const palmEnd = add2(W, mul2(d, lerp(6.4, 4.6, shh)));
  handPts.push(tube([add2(W, mul2(d, -0.5)), add2(W, mul2(d, 3.2)), palmEnd], [2.4, 3.2, 2.8], [2.4, 3.2, 2.8], 0.5, 0.6));
  const splay = pose.splay * (1 - shh);
  // which side of the hand the thumb is on, as seen: toward the body's front
  const fwd = proj(add(sh, sk.chest.f));
  const fs = Math.sign(dot2(sub2(fwd, S), nrm)) || 1;
  for (let k = 0; k < 4; k++) {
    const off = (k - 1.5) * 1.35 * fs;
    const base = add2(palmEnd, mul2(nrm, off * 0.9));
    const curl = lerp(0.55, 0.05, Math.max(splay, limp * 0.6)) * (1 + shh * 2.2);
    const spread = (k - 1.5) * 0.3 * splay * fs;
    const l = [4.2, 4.9, 4.6, 3.6][k] * (1 - shh * 0.55);
    const d1 = rot2(d, spread + curl * 0.5 * -fs);
    const d2 = rot2(d1, curl * -fs);
    const m = add2(base, mul2(d1, l * 0.55));
    const tip = add2(m, mul2(d2, l * 0.5));
    handPts.push(tube([base, m, tip], [0.95, 0.85, 0.7], [0.95, 0.85, 0.7], 0.2, 0.9));
  }
  // thumb
  const tb = add2(W, add2(mul2(d, 2.4), mul2(nrm, 2.4 * fs)));
  const td = rot2(d, (0.75 + 0.5 * splay) * fs);
  handPts.push(tube([tb, add2(tb, mul2(td, 2.4)), add2(tb, mul2(rot2(td, -0.35 * fs), 4.4))], [1.2, 1.05, 0.85], [1.2, 1.05, 0.85], 0.3, 0.9));
  for (const hp of handPts) smoothPath(hp, true, 1, hand);
  // shh: the index finger straight up, in front of the lips
  let finger = new Path2D();
  if (shh > 0) {
    const up: P2 = norm2(lerp2v(d, [0, -1], 0.92));
    const b = add2(palmEnd, mul2(nrm, -1.3 * fs));
    smoothPath(tube([b, add2(b, mul2(up, 4.0)), add2(b, mul2(up, 7.8))], [1.1, 1.0, 0.9], [1.1, 1.0, 0.9], 0.2, 0.9), true, 1, finger);
  }
  // the sleeve: boxy, to above the elbow, with a sage cuff
  const ad = norm(sub(el, sh));
  const s0 = add(sh, add(mul(ad, -1.5), mul(sk.chest.u, -0.5)));
  const s1 = add(sh, mul(sub(el, sh), 0.5));
  const sleeveOut = tube([P(s0), P(add(sh, mul(ad, 6))), P(s1)], [5.6, 6.0, 5.9], [5.6, 6.0, 5.9], 0.5, 0.02);
  const sleeve = smoothPath(sleeveOut);
  const S1 = P(s1);
  const S0 = P(s0);
  const sd = norm2(sub2(S1, S0));
  const sn: P2 = [-sd[1], sd[0]];
  const sleeveP: Part = {
    path: sleeve,
    fill: (c, p) => {
      c.save();
      c.clip(p);
      c.fillStyle = COL.cream;
      c.fill(p);
      // stripes running down the sleeve
      c.fillStyle = COL.sage;
      for (const k of [-5.6, -1.9, 1.9, 5.6]) {
        const a = add2(S0, mul2(sn, k));
        const b = add2(S1, mul2(sn, k * 0.92));
        c.beginPath();
        c.moveTo(a[0] + sn[0] * 0.95, a[1] + sn[1] * 0.95);
        c.lineTo(b[0] + sn[0] * 0.95, b[1] + sn[1] * 0.95);
        c.lineTo(b[0] - sn[0] * 0.95, b[1] - sn[1] * 0.95);
        c.lineTo(a[0] - sn[0] * 0.95, a[1] - sn[1] * 0.95);
        c.closePath();
        c.fill();
      }
      // cuff
      c.fillStyle = COL.band;
      const cb = add2(S1, mul2(sd, -2.4));
      c.beginPath();
      c.moveTo(cb[0] + sn[0] * 8, cb[1] + sn[1] * 8);
      c.lineTo(cb[0] - sn[0] * 9, cb[1] - sn[1] * 9);
      c.lineTo(cb[0] - sn[0] * 9 + sd[0] * 6, cb[1] - sn[1] * 9 + sd[1] * 6);
      c.lineTo(cb[0] + sn[0] * 9 + sd[0] * 6, cb[1] + sn[1] * 9 + sd[1] * 6);
      c.closePath();
      c.fill();
      c.restore();
    },
    shade: 2.4,
    far,
    anchor: [S0[0], S0[1], Math.atan2(sd[1], sd[0])],
    bounce: 0.6,
  };
  const armL: Part[] = [
    {
      path: arm,
      fill: COL.skin,
      shade: 1.7,
      far,
      anchor: [S[0], S[1], Math.atan2(E[1] - S[1], E[0] - S[0])],
      bounce: 0.5,
      after: (c) => {
        if (far) return;
        // the cord on his wrist
        c.fillStyle = COL.cord;
        const ew = norm2(sub2(W, E));
        const n2: P2 = [-ew[1], ew[0]];
        const b = add2(W, mul2(ew, -1.6));
        strokeLine(c, [add2(b, mul2(n2, 2.75)), add2(b, mul2(ew, 0.25)), add2(b, mul2(n2, -2.75))], 0.5, 0.05, 0.05);
      },
    },
    { path: hand, fill: COL.skin, shade: 1.0, far, anchor: [W[0], W[1], 0] },
  ];
  void lw;
  return { arm, sleeve, hand, armL, sleeveP, fingerP: { path: finger, fill: COL.skin, shade: 0.8 } as Part };
}
const dot2 = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const lerp2v = (a: P2, b: P2, k: number): P2 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

// ---------- the head ----------
const CR: V3 = [0.6, 12.6, 0]; // cranium centre in the head frame
const RX = 10.2;
const RY = 11.6;
const RZ = 9.0;
function headParts(sk: Skeleton, prev: Skeleton | null, dt: number, lw: number, hairLag: V3) {
  const P = proj;
  // the head a touch larger than life (about 7 heads tall): the face carries the acting
  const HS = 1.1;
  const Hf: Frame = { o: sk.head.o, f: mul(sk.head.f, HS), u: mul(sk.head.u, HS), s: mul(sk.head.s, HS) };
  const pose = sk.pose;
  const pt = (x: number, y: number, z: number) => P(at(Hf, x, y, z));
  // cranium samples and the face
  const pts: P2[] = [];
  for (let e = -2; e <= 6; e++) {
    const el = (e / 6) * 1.45;
    for (let k = 0; k < 18; k++) {
      const az = (k / 18) * Math.PI * 2;
      pts.push(pt(CR[0] + RX * Math.cos(el) * Math.cos(az), CR[1] + RY * Math.sin(el), CR[2] + RZ * Math.cos(el) * Math.sin(az)));
    }
  }
  const face: [number, number, number][] = [
    [8.6, -0.4, 0], [7.6, -0.1, 2.6], [7.6, -0.1, -2.6], [2.2, 2.0, 6.0], [2.2, 2.0, -6.0], [-1, 3.8, 6.6], [-1, 3.8, -6.6],
    [9.3, 2.0, 0], [10.2, 3.6, 0], [10.5, 5.0, 0], [10.4, 6.3, 0], [8.4, 6.3, 4.6], [8.4, 6.3, -4.6],
    [10.4, 11.4, 0], [9.6, 12.2, 3.6], [9.6, 12.2, -3.6], [10.0, 16, 0], [9.2, 9.8, 4.4], [9.2, 9.8, -4.4],
  ];
  for (const f of face) pts.push(pt(f[0], f[1], f[2]));
  const head = smoothPath(thin(hull(pts), 0.45));
  // the nose: a small wedge, part of the head's silhouette
  const nosePts = [pt(10.4, 10.2, 0), pt(12.6, 6.9, 0), pt(12.2, 6.2, 0), pt(10.6, 6.0, 1.3), pt(10.6, 6.0, -1.3), pt(10.4, 8.6, 1.1), pt(10.4, 8.6, -1.1)];
  head.addPath(smoothPath(hull(nosePts), true, 0.6));
  // the neck
  const nb = add(sk.neckBase, mul(sk.chest.u, -3));
  const nt = at(Hf, -0.5, 3.5, 0);
  const neck = smoothPath(tube([P(nb), P(sk.neckTop), P(nt)], [5.4, 5.0, 5.0], [5.4, 5.0, 5.0], 0.3, 0.3));
  // the collar: a sage band lying round the neck
  const collarPts: P2[] = [];
  const cf = sk.chest;
  const cO = at(cf, 0.9, 50.6, 0);
  const cF: Frame = { ...cf, o: cO };
  const camA = Math.atan2(dot(CAM, cf.s), dot(CAM, cf.f));
  const outer: P2[] = [];
  const inner: P2[] = [];
  for (let k = 0; k <= 20; k++) {
    const a = camA - 1.75 + (3.5 * k) / 20;
    // the camp collar's points open at the front
    const front = Math.max(0, Math.cos(a));
    outer.push(P(at(cF, 9.6 * Math.cos(a) + front * 1.6, -0.6 - front * 3.6, 11.6 * Math.sin(a))));
    inner.push(P(at(cF, 6.6 * Math.cos(a), 2.4 - front * 2.0, 8.0 * Math.sin(a))));
  }
  collarPts.push(...outer, ...inner.reverse());
  const collar = smoothPath(collarPts, true, 0.6);
  const opening = smoothPath(inner.slice(), true, 0.8);

  // facing: how much of the face, and each side, turns to the camera
  const fwd = sk.head.f;
  const faceTo = dot(fwd, CAM);
  const nearTo = dot(sk.head.s, CAM);
  const faceFn = (c: CanvasRenderingContext2D) => {
    if (faceTo < -0.35) return;
    const look = pose.look * 0.55;
    const open = Math.max(0, pose.eye * (1 - pose.blink));
    // a little warmth on the near cheek
    if (nearTo > -0.2) {
      const ch = pt(7.6, 6.6, 4.8);
      c.fillStyle = COL.blush;
      c.beginPath();
      c.ellipse(ch[0], ch[1], 2.6, 1.6, 0, 0, Math.PI * 2);
      c.fill();
    }
    for (const side of [1, -1]) {
      const n = norm(add(mul(fwd, 0.82), mul(sk.head.s, side * 0.57)));
      const vis = dot(n, CAM);
      if (vis < 0.12) continue;
      // the pupils travel far enough in the eye for a dart to read
      const ez = side * 3.7 + look * 2.4;
      const e = pt(9.25 - Math.abs(look) * 0.2, 9.7, ez);
      const w = clamp(0.4 + 1.1 * vis, 0.6, 1.5);
      const hgt = 1.75 * open;
      c.fillStyle = COL.eye;
      if (open > 0.18) {
        c.beginPath();
        c.ellipse(e[0], e[1], w * 0.68, hgt, 0, 0, Math.PI * 2);
        c.fill();
        // a catch of light
        c.fillStyle = 'rgba(255,248,236,0.95)';
        c.beginPath();
        c.arc(e[0] + 0.18, e[1] - hgt * 0.45, Math.min(0.42, hgt * 0.3), 0, Math.PI * 2);
        c.fill();
      } else {
        // closed: a soft downward curve
        strokeLine(c, [[e[0] - w * 0.7, e[1] - 0.1], [e[0], e[1] + 0.45], [e[0] + w * 0.7, e[1] - 0.1]], lw * 0.55, 0.3, 0.3);
      }
      // the brow: up in alarm, the inner end down when he concentrates
      c.fillStyle = COL.hair;
      const by = 12.6 + pose.brow * 1.1;
      const inner = pt(10.1, by - Math.min(0, pose.brow) * -0.5 - (pose.brow < 0 ? 0.7 * -pose.brow : 0), side * 1.7);
      const outerB = pt(8.6, by + 0.35 + Math.max(0, pose.brow) * 0.25, side * 5.0);
      const midB = pt(9.6, by + 0.7, side * 3.4);
      strokeLine(c, side * 1 === 1 ? [inner, midB, outerB] : [outerB, midB, inner], lw * 0.85, 0.35, 0.35);
    }
    // the mouth
    const sm = pose.smile;
    const mc = pt(10.3, 3.9, 0);
    const mn = pt(9.3, 4.0 + sm * 0.55, 2.4);
    const mf = pt(9.3, 4.0 + sm * 0.55, -2.4);
    c.fillStyle = COL.ink;
    if (pose.purse > 0.3) {
      const pr = pt(10.8, 3.9, 0.3);
      c.fillStyle = COL.lips;
      c.beginPath();
      c.ellipse(pr[0], pr[1], 0.8 + 0.4 * pose.purse, 0.9 + 0.3 * pose.purse, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = COL.ink;
      c.beginPath();
      c.ellipse(pr[0] + 0.15, pr[1], 0.35, 0.45, 0, 0, Math.PI * 2);
      c.fill();
    } else if (pose.open > 0.08) {
      const r = 0.5 + pose.open * 1.1;
      c.fillStyle = 'rgb(110,48,44)';
      c.beginPath();
      c.ellipse(mc[0] - 0.4, mc[1] + 0.2, r * 0.75, r, 0, 0, Math.PI * 2);
      c.fill();
    } else {
      const pts2: P2[] = [];
      if (nearTo > -0.6) pts2.push(mn);
      pts2.push(mc);
      if (nearTo < 0.6 || faceTo > 0.5) pts2.push(mf);
      if (pts2.length >= 2) strokeLine(c, pts2, lw * 0.5, 0.4, 0.4);
    }
    // the nose's shadow side, once the nose is inside the face
    if (faceTo > 0.35) {
      c.fillStyle = 'rgba(150,90,70,0.7)';
      strokeLine(c, [pt(10.6, 9.6, -0.6), pt(12.2, 7.0, -0.8), pt(11.0, 6.0, -1.2)], lw * 0.45, 0.4, 0.4);
    }
  };

  // the ear, on whichever side faces us
  let ear: Path2D | null = null;
  let earIn: ((c: CanvasRenderingContext2D) => void) | undefined;
  const earSide = nearTo >= 0 ? 1 : -1;
  if (Math.abs(nearTo) > 0.15) {
    const ec: [number, number, number] = [-0.6, 8.8, earSide * 8.7];
    const ept: P2[] = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      ept.push(pt(ec[0] + 2.1 * Math.cos(a) - 0.4 * Math.sin(a), ec[1] + 3.0 * Math.sin(a) + 0.5, ec[2] + earSide * 0.6));
    }
    ear = smoothPath(ept);
    earIn = (c) => {
      c.fillStyle = 'rgba(170,100,80,0.6)';
      strokeLine(c, [pt(ec[0] + 0.8, ec[1] + 2.2, ec[2]), pt(ec[0] - 0.6, ec[1] + 0.8, ec[2]), pt(ec[0] + 0.5, ec[1] - 1.2, ec[2])], lw * 0.4, 0.3, 0.3);
    };
  }

  // the hair: a cap over the scalp and tousled locks round it, which bob behind the head's motion
  // the hair trails the head on a spring (the figure's), overshoots and settles
  void prev;
  void dt;
  const bob: V3 = [clamp(hairLag[0] * 1.1, -3.0, 3.0), clamp(hairLag[1] * 1.1, -2.6, 2.6), clamp(hairLag[2], -1.6, 1.6)];
  const hairPath = new Path2D(); // in front of the skull, as the camera sees it
  const hairBack = new Path2D(); // behind it: drawn under the head
  const headC3 = at(Hf, CR[0], CR[1], CR[2]);
  /** which path a piece of hair goes in, by where its middle is (head-frame point) */
  const into = (x: number, y: number, z: number) => (dot(sub(at(Hf, x, y, z), headC3), CAM) < -2.5 ? hairBack : hairPath);
  const onShell = (az: number, el: number): [number, number, number] => [CR[0] + RX * Math.cos(el) * Math.cos(az), CR[1] + RY * Math.sin(el), CR[2] + RZ * Math.cos(el) * Math.sin(az)];
  // the hairline: high on the forehead, over the ears at the sides, low at the nape
  const isHair = (az: number, el: number) => {
    const fr = (1 + Math.cos(az)) / 2;
    const elMin = lerp(-0.55, 0.64, Math.pow(fr, 1.6));
    return el > elMin;
  };
  // the shell over the scalp, in overlapping slices round the head, so its edge follows the hairline
  // instead of cutting straight across the face
  const SECT = 12;
  for (let k = 0; k < SECT; k++) {
    const sect: P2[] = [];
    const a0 = (k / SECT) * Math.PI * 2;
    for (let j = -2; j <= 2; j++) {
      const az = a0 + (j / 2) * (Math.PI / SECT) * 1.35;
      for (let e = -8; e <= 12; e++) {
        const el = (e / 12) * 1.52;
        if (!isHair(az, el)) continue;
        const r = 1.06 + 0.07 * Math.max(0, Math.sin(el)) * (1 - 0.4 * Math.max(0, Math.cos(az)));
        sect.push(pt(CR[0] + RX * r * Math.cos(el) * Math.cos(az) - 0.6, CR[1] + RY * r * Math.sin(el) + 0.6, CR[2] + RZ * r * Math.cos(el) * Math.sin(az)));
      }
    }
    if (sect.length >= 3) smoothPath(thin(hull(sect), 0.3), true, 1, into(...onShell(a0, isHair(a0, 0.2) ? 0.6 : 0.9)));
  }

  // locks: [azimuth, elevation, direction (forward, up, out) in head frame, length, radius, bob, tip]
  // Soft scallops that lie along the scalp, an uneven fringe of points, and a wisp or two that will not lie
  // down; no spikes standing off the head.
  const locks: [number, number, V3, number, number, number, number][] = [
    // the fringe: five locks combed forward and down, of different lengths, so its edge is uneven
    // the front, pushed up and forward before it falls (his hair has height there)
    [0.15, 1.18, [0.6, 0.55, 0.1], 4.4, 3.8, 1.3, 0.5],
    // the top: big soft scallops lying back along the scalp
    [0.6, 1.2, [-0.8, 0.35, 0.25], 5.0, 3.2, 1.3, 0.5],
    [-0.6, 1.2, [-0.8, 0.35, -0.25], 4.8, 3.2, 1.3, 0.5],
    [1.7, 0.95, [-0.85, 0.25, 0.3], 5.0, 3.2, 1.2, 0.5],
    [-1.7, 0.95, [-0.85, 0.25, -0.3], 5.0, 3.2, 1.2, 0.5],
    // over the ears
    [1.35, 0.32, [-0.35, -0.85, 0.35], 4.4, 3.0, 0.8, 0.25],
    [-1.35, 0.32, [-0.35, -0.85, -0.35], 4.4, 3.0, 0.8, 0.25],
    // the back, down to the nape, the ends flicking out a little
    [2.5, 0.45, [-0.6, -0.75, 0.3], 5.0, 3.8, 0.9, 0.35],
    [3.14, 0.35, [-0.55, -0.82, 0], 5.4, 3.8, 0.9, 0.35],
    [-2.5, 0.45, [-0.6, -0.75, -0.3], 5.0, 3.8, 0.9, 0.35],
  ];
  // the fringe: a band lying on the forehead whose lower edge falls in uneven points
  const fringeParts: P2[][] = [];
  {
    const surf = (az: number, y: number, k = 1.07): V3 => {
      const el = Math.asin(clamp((y - CR[1]) / (RY * k), -1, 1));
      return [CR[0] + RX * k * Math.cos(el) * Math.cos(az), y, CR[2] + RZ * k * Math.cos(el) * Math.sin(az)];
    };
    const n = 12;
    const lo: P2[] = [];
    const hi: P2[] = [];
    // tip depths across the forehead (cm below the hairline), from the far temple to the near
    const tips = [0.3, 1.5, 0.5, 2.1, 0.6, 2.3, 0.8, 2.2, 0.5, 1.8, 0.4, 1.1, 0.2];
    for (let i = 0; i <= n; i++) {
      const az = -1.35 + (2.7 * i) / n;
      const fr = Math.cos(az);
      const top = 20.7 - 1.6 * (1 - fr);
      const v = add(at(Hf, ...surf(az, top - tips[i] * (0.55 + 0.45 * fr))), mul(bob, 0.6));
      lo.push(P(v));
      hi.push(P(at(Hf, ...surf(az, 22.5, 1.06))));
      if (i % 2 === 1 && i > 1 && i < n - 1) fringeParts.push([P(at(Hf, ...surf(az + 0.05, 21.5))), lo[i]]);
    }
    smoothPath([...lo, ...hi.reverse()], true, 0.55, into(...onShell(0, 0.75)));
  }
  const lockLines: P2[][] = [];
  for (const [az, el, dir, l, r, bk, tipW] of locks) {
    const base: V3 = [CR[0] + RX * 1.05 * Math.cos(el) * Math.cos(az), CR[1] + RY * 1.05 * Math.sin(el), CR[2] + RZ * 1.05 * Math.cos(el) * Math.sin(az)];
    const dn = norm(dir);
    const b3 = at(Hf, base[0], base[1], base[2]);
    const tip3 = add(add(b3, dirIn(Hf, dn[0] * l, dn[1] * l, dn[2] * l)), mul(bob, bk));
    const mid3 = add(mix3(b3, tip3, 0.5), mul(bob, 0.35 * bk));
    const B = P(b3);
    const M = P(mid3);
    const Tp = P(tip3);
    const back = add2(B, mul2(norm2(sub2(B, M)), r * 0.9));
    smoothPath(tube([back, B, M, Tp], [r * 0.75, r, r * 0.72, tipW], [r * 0.75, r, r * 0.72, tipW], 0.7, 0.3), true, 1, into(...onShell(az, el)));
    lockLines.push([B, M, Tp]);
  }
  // the wisps at the crown that would not lie down (they are in the video)
  const wisp = (o: V3, d1: V3, d2: V3, w: number, k: number) => {
    const b3 = at(Hf, o[0], o[1], o[2]);
    const tw = mul(bob, k);
    const m3 = add(add(b3, dirIn(Hf, d1[0], d1[1], d1[2])), mul(tw, 0.5));
    const t3 = add(add(b3, dirIn(Hf, d2[0], d2[1], d2[2])), tw);
    smoothPath(tube([P(b3), P(m3), P(t3)], [w, w * 0.6, 0.12], [w, w * 0.6, 0.12], 0.4, 0.5), true, 1, hairPath);
  };
  wisp([CR[0] - 2.5, CR[1] + RY * 1.08, 0.5], [-0.2, 2.6, 0.2], [1.8, 4.2, 0.5], 1.1, 0.75);
  wisp([CR[0] - 5.5, CR[1] + RY * 1.0, -1], [-2.2, 1.8, -0.2], [-2.6, 3.8, -0.4], 0.9, 0.9);
  const hairIn = (c: CanvasRenderingContext2D) => {
    // a sheen where the light from the upper right catches the top, and two partings in the fringe
    c.save();
    c.clip(hairPath);
    c.fillStyle = COL.hairLit;
    for (const L0 of [lockLines[1], lockLines[2], lockLines[3]]) strokeLine(c, [lerp2v(L0[0], L0[1], 0.1), L0[1], lerp2v(L0[1], L0[2], 0.6)], lw * 0.75, 0.5, 0.5);
    c.fillStyle = 'rgba(52,32,24,0.5)';
    for (const pr of fringeParts) strokeLine(c, pr, lw * 0.35, 0.5, 0.6);
    c.restore();
  };
  return { head, neck, collar, opening, face: faceFn, ear, earIn, hair: hairPath, hairBack, hairIn };
}

/** A box round the figure in screen px, for clicks. */
export function bounds(sk: Skeleton, view: View): { x0: number; y0: number; x1: number; y1: number } {
  const pts = [sk.foot[0].ball, sk.foot[1].ball, sk.foot[0].heel, sk.foot[1].heel, sk.wrist[0], sk.wrist[1], sk.elbow[0], sk.elbow[1], at(sk.head, 0, 26, 0), sk.hip[0], sk.hip[1], sk.knee[0], sk.knee[1]];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    const q = proj(p);
    const X = view.ox + view.facing * view.s * q[0];
    const Y = view.oy + view.s * q[1];
    x0 = Math.min(x0, X);
    x1 = Math.max(x1, X);
    y0 = Math.min(y0, Y);
    y1 = Math.max(y1, Y);
  }
  const pad = 12 * view.s;
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}
