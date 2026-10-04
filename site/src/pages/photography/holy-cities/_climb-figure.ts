// Jack, climbing: the figure for the passage "Between the two shells" (_climb.ts).
//
// A small skeleton in three dimensions (metres; x east, y up, z away from the viewer), seen square on like the section
// it stands in, so he can turn on a spiral stair, face the viewer or turn his back without a second drawing. He is
// 1.83 m tall at the drawing's own scale (about 75 px at 2000 px wide). His look is from the photographs of him in the
// site's content ("Jack on the wall at the viewpoint", athens-meteora-20250504-008, three weeks after this climb, and
// "Jack holding a sled dog", abisko-20250323-006): brown hair swept across and full at the sides, a dark navy knitted
// polo, pale linen trousers, sand suede loafers, the black camera on its strap at his chest.
//
// The walk is made from footholds (_climb-route.ts): one hold a step. The standing foot stays exactly on its hold
// while the other travels from the hold behind to the hold ahead, lifting over the nosing; the hips ride between the
// feet and over the standing foot at mid-step, legs solved from hip to ankle; shoulders counter the hips, arms swing
// against the legs, the camera swings on its strap. Up, he leans into the stair and the knee leads; down, he sits back
// and the toe finds the tread first. Where the stair between the shells is steep his hands take the steps above him.
// At rest nothing in the pose depends on time, so he is perfectly still.
import type { Hold } from './_climb-route';
import { OUTER_IN } from './_climb-route';

export type V = [number, number, number];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): V => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (t: number) => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};
const sstep = (a: number, b: number, v: number) => ease((v - a) / (b - a));
const UP: V = [0, 1, 0];
const fwdOf = (h: number): V => [Math.cos(h), 0, Math.sin(h)];
/** the walker's left for a heading (facing east, north is on his left) */
const leftOf = (h: number): V => [-Math.sin(h), 0, Math.cos(h)];

// ---- his measures (metres) -------------------------------------------------------------------------------------------
const M = {
  ankle: 0.075,
  shin: 0.44,
  thigh: 0.45,
  hip: 0.085,
  spine: 0.5,
  shoulder: 0.165,
  upper: 0.28,
  fore: 0.26,
  neck: 0.075,
  head: 0.124,
  stance: 0.08,
};

export interface Foot {
  /** the ball of the foot on the ground, its heading, and how far the heel is lifted (radians, toe down) */
  p: V;
  h: number;
  pitch: number;
}
/** What the legs and the walk give: everything below the acts. */
export interface Base {
  pelvis: V;
  heading: number;
  footL: Foot;
  footR: Foot;
  /** spine: forward lean, roll toward his left, and a lean in the world toward the dome's axis (between the shells) */
  lean: number;
  roll: number;
  leanIn: number;
  /** shoulders' twist against the hips */
  twist: number;
  /** arms' swing forward (radians), elbows' bend */
  armL: number;
  armR: number;
  elbow: number;
  /** hands on the stair or the wall: world targets with weights */
  gripL?: { p: V; w: number };
  gripR?: { p: V; w: number };
  /** the camera's swing on its strap: fore and aft, side to side (radians) */
  cam: [number, number];
  duck: number;
}
/** What an act adds. */
export interface Ctl {
  yaw?: number;
  headYaw?: number;
  headPitch?: number;
  bend?: number;
  crouch?: number;
  camUp?: number;
  handL?: { p: V; w: number };
  handR?: { p: V; w: number };
  /** a hand to the same side's knee, 0..1 */
  kneeR?: number;
  /** a wave of the hand nearer the viewer: weight and phase */
  wave?: number;
  wavePhase?: number;
  /** forearms on a rail at this height, 0..1 */
  rail?: { y: number; x: number; w: number };
  breath?: number;
  flash?: number;
  smile?: number;
}
export interface Pose {
  pelvis: V;
  hipL: V;
  hipR: V;
  kneeL: V;
  kneeR: V;
  ankleL: V;
  ankleR: V;
  heelL: V;
  heelR: V;
  toeL: V;
  toeR: V;
  chest: V;
  shL: V;
  shR: V;
  elL: V;
  elR: V;
  haL: V;
  haR: V;
  neck: V;
  head: V;
  /** the head's forward, left and up */
  hf: V;
  hl: V;
  hu: V;
  cam: V;
  camF: V;
  camL: V;
  camU: V;
  strapL: V;
  strapR: V;
  flash: number;
  smile: number;
}

// ---- the walk ------------------------------------------------------------------------------------------------------------
const at = (H: Hold[], i: number) => H[Math.min(H.length - 1, Math.max(0, i))];
const posOf = (p: Hold): V => [p.x, p.y, p.z];
function along(H: Hold[], q: number): { p: V; h: number; slope: number; lean: number; duck: number } {
  const i = Math.floor(q);
  const t = q - i;
  const a = at(H, i);
  const b = at(H, i + 1);
  return { p: mix(posOf(a), posOf(b), t), h: lerp(a.h, b.h, t), slope: lerp(a.slope, b.slope, t), lean: lerp(a.lean, b.lean, t), duck: lerp(a.duck, b.duck, t) };
}
const outerX = (y: number) => OUTER_IN.cx + Math.sqrt(Math.max(0, OUTER_IN.r ** 2 - (y - OUTER_IN.cy) ** 2));

/** The pose's base `u` holds along a run of holds (u = n + s: standing on hold n, s of the way through the step). */
export function walk(H: Hold[], u: number, hurry = 0): Base {
  const N = H.length - 1;
  const uu = clamp(u, 0, N);
  let n = Math.floor(uu);
  let s = uu - n;
  if (n >= N) {
    n = N;
    s = 0;
  }
  const leftStance = n % 2 === 0;
  const st = at(H, n);
  const from = at(H, n - 1);
  const to = at(H, n + 1);
  const kindTo = to.kind;
  const up = kindTo === 'up' || (n >= N && st.kind === 'up');
  const down = kindTo === 'down' || (n >= N && st.kind === 'down');
  const side = (p: Hold, left: boolean): V => add(posOf(p), mul(leftOf(p.h), (left ? 1 : -1) * M.stance));
  // the standing foot: flat on its hold; its heel comes up late in the step, as the weight goes forward
  const moving = n < N;
  const stance: Foot = { p: side(st, leftStance), h: st.h, pitch: moving ? (up ? 0.5 : down ? 0.25 : 0.42) * sstep(0.62, 1, s) : 0 };
  // the travelling foot: holds, lifts, travels, lands. Up: it rises first and goes forward late. Down: forward first.
  const A = side(from, !leftStance);
  const B = side(to, !leftStance);
  const e = sstep(0.1, 0.88, s);
  const rise = to.y - from.y;
  const ey = rise > 0.02 ? sstep(0.1, 0.62, s) : rise < -0.02 ? sstep(0.4, 0.9, s) : e;
  const ex = rise > 0.02 ? sstep(0.24, 0.88, s) : rise < -0.02 ? sstep(0.1, 0.7, s) : e;
  const lift = Math.sin(Math.PI * e) * (up || down ? 0.055 : 0.07);
  const sp: V = [lerp(A[0], B[0], ex), lerp(A[1], B[1], ey) + lift, lerp(A[2], B[2], ex)];
  const startPitch = n > 0 ? (from.kind === 'up' || st.kind === 'up' ? 0.5 : st.kind === 'down' ? 0.25 : 0.42) : 0;
  const landPitch = down ? 0.32 : up ? 0.06 : -0.22;
  const swingPitch = s < 0.1 ? startPitch : lerp(lerp(startPitch + 0.25, landPitch, e), 0, sstep(0.86, 1, s) * (down ? 0.6 : 1));
  const swing: Foot = { p: n === 0 && from === st ? side(st, !leftStance) : sp, h: lerp(from.h, to.h, ex), pitch: n >= N ? 0 : swingPitch };
  if (n >= N) swing.p = side(st, !leftStance);
  // the hips: between the feet at each footfall, over the standing foot at mid-step; they rise as the leg straightens
  const bias = up ? 0.1 : down ? -0.08 : 0;
  const c = along(H, uu - 0.5 + (moving ? bias : 0.5));
  const steep = sstep(0.82, 1.08, Math.abs(c.slope));
  const tall = up ? lerp(0.895, 0.9, steep) : down ? lerp(0.875, 0.87, steep) : 0.925;
  const bob = moving ? (up ? 0.012 : 0.022) * Math.cos(2 * Math.PI * s) : 0;
  const L = leftOf(c.h);
  const shift = moving ? Math.sin(Math.PI * s) * 0.022 * (leftStance ? 1 : -1) : 0;
  // between the shells the hips stand off the stair (toward the outer shell) and the spine leans in with the space
  const off = c.lean * 0.34;
  const pelvis: V = [c.p[0] + L[0] * shift + off, c.p[1] + tall - bob - hurry * 0.02, c.p[2] + L[2] * shift];
  const sw = moving ? Math.cos(Math.PI * s) * (leftStance ? 1 : -1) : 0;
  const amp = (up || down ? 0.3 : 0.45) + hurry * 0.3;
  const base: Base = {
    pelvis,
    heading: along(H, uu).h,
    footL: leftStance ? stance : swing,
    footR: leftStance ? swing : stance,
    lean: (up ? 0.2 : down ? -0.07 : 0.06) + hurry * 0.12,
    roll: moving ? Math.sin(Math.PI * s) * 0.035 * (leftStance ? 1 : -1) : 0,
    leanIn: c.lean * (down ? 0.4 : 0.72),
    twist: -sw * 0.14,
    // the arm on the travelling leg's side starts forward and goes back as the leg comes through
    armL: -sw * amp,
    armR: sw * amp,
    elbow: 0.32 + hurry * 0.75 + (up ? 0.12 : 0),
    cam: moving ? [Math.sin(2 * Math.PI * s) * 0.1 * (1 + hurry), Math.sin(Math.PI * s) * 0.2 * (leftStance ? 1 : -1) * (1 + hurry * 0.6)] : [0, 0],
    duck: c.duck,
  };
  // hands: on the steep stair going up they take the steps above him, hand over hand; going down they keep to the
  // outer shell, which leans over him
  if (steep > 0.01 && up) {
    const grip = (offset: number): { p: V; w: number } => {
      const g = (uu + offset) / 2;
      const gi = Math.floor(g);
      const gt = ease((g - gi) / 0.45);
      const a = at(H, gi * 2 + 5);
      const b = at(H, gi * 2 + 7);
      const p = mix(posOf(a), posOf(b), gt);
      return { p: [p[0] + 0.02, p[1] + 0.03 + Math.sin(Math.PI * gt) * 0.06, p[2]], w: steep };
    };
    const gl = grip(1);
    const gr = grip(0);
    gl.p[2] += 0.1;
    gr.p[2] -= 0.1;
    base.gripL = gl;
    base.gripR = gr;
  } else if (c.lean > 0.01 && down) {
    const y = pelvis[1] + 0.52;
    const w = sstep(0.1, 0.35, c.lean);
    // heading east: his left is north (away from the viewer)
    // only while the shell is within reach
    const gx = outerX(y + 0.12) - 0.04;
    base.gripL = { p: [gx, y + 0.12, 0.12], w: w * 0.9 * (1 - sstep(0.5, 0.68, gx - pelvis[0])) };
  }
  return base;
}

/** Standing square on a hold. */
export function stand(p: V, heading: number): Base {
  const L = leftOf(heading);
  return {
    pelvis: [p[0], p[1] + 0.925, p[2]],
    heading,
    footL: { p: add(p, mul(L, M.stance)), h: heading, pitch: 0 },
    footR: { p: add(p, mul(L, -M.stance)), h: heading, pitch: 0 },
    lean: 0.03,
    roll: 0,
    leanIn: 0,
    twist: 0,
    armL: 0,
    armR: 0,
    elbow: 0.22,
    cam: [0, 0],
    duck: 0,
  };
}

/** Turning on the spot from heading h0 to h1 (r 0..1): the feet step round one after the other, never sliding. */
export function turn(p: V, h0: number, h1: number, r: number): Base {
  const b = stand(p, lerp(h0, h1, ease(r)));
  const ra = ease(r / 0.55);
  const rb = ease((r - 0.45) / 0.55);
  const ha = lerp(h0, h1, ra);
  const hb = lerp(h0, h1, rb);
  // turning to his left, the left foot leads
  const leftFirst = h1 > h0;
  const hL = leftFirst ? ha : hb;
  const hR = leftFirst ? hb : ha;
  const rL = leftFirst ? ra : rb;
  const rR = leftFirst ? rb : ra;
  b.footL = { p: add(add(p, mul(leftOf(hL), M.stance)), [0, Math.sin(Math.PI * rL) * 0.05, 0]), h: hL, pitch: Math.sin(Math.PI * rL) * 0.3 };
  b.footR = { p: add(add(p, mul(leftOf(hR), -M.stance)), [0, Math.sin(Math.PI * rR) * 0.05, 0]), h: hR, pitch: Math.sin(Math.PI * rR) * 0.3 };
  b.pelvis[1] -= Math.sin(Math.PI * r) * 0.012;
  b.twist = Math.sin(Math.PI * r) * 0.25 * (leftFirst ? 1 : -1);
  return b;
}

/** Blend two bases (for easing between a walk's last frame and a stand, or the reverse). */
export function blendBase(a: Base, b: Base, t: number): Base {
  const f = (p: Foot, q: Foot): Foot => ({ p: mix(p.p, q.p, t), h: lerp(p.h, q.h, t), pitch: lerp(p.pitch, q.pitch, t) });
  return {
    pelvis: mix(a.pelvis, b.pelvis, t),
    heading: lerp(a.heading, b.heading, t),
    footL: f(a.footL, b.footL),
    footR: f(a.footR, b.footR),
    lean: lerp(a.lean, b.lean, t),
    roll: lerp(a.roll, b.roll, t),
    leanIn: lerp(a.leanIn, b.leanIn, t),
    twist: lerp(a.twist, b.twist, t),
    armL: lerp(a.armL, b.armL, t),
    armR: lerp(a.armR, b.armR, t),
    elbow: lerp(a.elbow, b.elbow, t),
    gripL: a.gripL || b.gripL ? { p: mix((a.gripL ?? b.gripL)!.p, (b.gripL ?? a.gripL)!.p, t), w: lerp(a.gripL?.w ?? 0, b.gripL?.w ?? 0, t) } : undefined,
    gripR: a.gripR || b.gripR ? { p: mix((a.gripR ?? b.gripR)!.p, (b.gripR ?? a.gripR)!.p, t), w: lerp(a.gripR?.w ?? 0, b.gripR?.w ?? 0, t) } : undefined,
    cam: [lerp(a.cam[0], b.cam[0], t), lerp(a.cam[1], b.cam[1], t)],
    duck: lerp(a.duck, b.duck, t),
  };
}

// ---- solving the body ------------------------------------------------------------------------------------------------
function ik(S: V, T: V, a: number, b: number, pole: V): { mid: V; end: V } {
  let d = sub(T, S);
  let l = len(d);
  const max = a + b - 0.004;
  const min = Math.abs(a - b) + 0.02;
  if (l > max) {
    d = mul(d, max / l);
    l = max;
  } else if (l < min) {
    d = mul(norm(len(d) > 1e-6 ? d : ([0, -1, 0] as V)), min);
    l = min;
  }
  const dir = mul(d, 1 / l);
  const x = (a * a - b * b + l * l) / (2 * l);
  const h = Math.sqrt(Math.max(0, a * a - x * x));
  let pp = sub(pole, mul(dir, dot(pole, dir)));
  if (len(pp) < 1e-5) pp = [0, 0, -1];
  pp = norm(pp);
  return { mid: add(add(S, mul(dir, x)), mul(pp, h)), end: add(S, d) };
}

export function solve(b: Base, c: Ctl = {}): Pose {
  const hp = b.heading - b.twist * 0.6;
  const F = fwdOf(b.heading);
  const Lp = leftOf(hp);
  const breath = c.breath ?? 0;
  const pelvis: V = [b.pelvis[0], b.pelvis[1] - (c.crouch ?? 0), b.pelvis[2]];
  const hipL = add(pelvis, mul(Lp, M.hip));
  const hipR = add(pelvis, mul(Lp, -M.hip));
  // feet
  const foot = (f: Foot) => {
    const ff = fwdOf(f.h);
    const cp = Math.cos(f.pitch);
    const sp = Math.sin(f.pitch);
    const toe = add(f.p, mul(ff, 0.075));
    // the foot turns about its ball: the heel and the ankle rise as it pitches toe-down
    const heel: V = add(f.p, [-(ff[0] * 0.14) * cp, 0.14 * sp, -(ff[2] * 0.14) * cp]);
    const ankle: V = add(f.p, [-(ff[0] * 0.095) * cp - ff[0] * M.ankle * sp * 0.4, 0.095 * sp + M.ankle * cp, -(ff[2] * 0.095) * cp - ff[2] * M.ankle * sp * 0.4]);
    if (f.pitch < 0) {
      // toe up: turn about the heel instead
      toe[1] += 0.25 * -sp;
      ankle[1] = f.p[1] + M.ankle;
      heel[1] = f.p[1];
    }
    return { toe, heel, ankle };
  };
  const fl = foot(b.footL);
  const fr = foot(b.footR);
  const kneePole: V = [F[0], 0.25, F[2]];
  const legL = ik(hipL, fl.ankle, M.thigh, M.shin, kneePole);
  const legR = ik(hipR, fr.ankle, M.thigh, M.shin, kneePole);
  // if a leg cannot reach, the foot stays and the ankle is where the leg ends (the heel lifts)
  // spine
  const lean = b.lean + (c.bend ?? 0);
  const hc = b.heading + b.twist + (c.yaw ?? 0);
  const Fc = fwdOf(hc);
  const Lc = leftOf(hc);
  const spine = norm([F[0] * Math.sin(lean) + Lp[0] * Math.sin(b.roll) - Math.sin(b.leanIn), Math.cos(lean), F[2] * Math.sin(lean) + Lp[2] * Math.sin(b.roll)]);
  const chest = add(add(pelvis, mul(spine, M.spine)), [0, breath * 0.012, 0]);
  const shL = add(chest, mul(Lc, M.shoulder));
  const shR = add(chest, mul(Lc, -M.shoulder));
  const neck = add(chest, mul(spine, M.neck));
  // head
  const hh = hc + (c.headYaw ?? 0);
  const pitch = (c.headPitch ?? 0) - b.duck * 0.5 - lean * 0.25;
  const hf: V = [Math.cos(hh) * Math.cos(pitch), Math.sin(pitch), Math.sin(hh) * Math.cos(pitch)];
  const hl = leftOf(hh);
  const hu = norm(sub(UP, mul(hf, dot(UP, hf))));
  const head = add(add(neck, mul(norm(mix(spine, UP, 0.5)), 0.135 - b.duck * 0.05)), mul(hf, 0.02 + b.duck * 0.07));
  // camera
  const camUp = c.camUp ?? 0;
  const anchor = add(chest, mul(spine, 0.03));
  const hang = norm([Fc[0] * Math.sin(b.cam[0]) + Lc[0] * Math.sin(b.cam[1]), -1, Fc[2] * Math.sin(b.cam[0]) + Lc[2] * Math.sin(b.cam[1])]);
  const camHang = add(add(anchor, mul(hang, 0.3)), mul(Fc, 0.125 + Math.max(0, lean) * 0.1));
  const camEye = add(add(head, mul(hf, 0.165)), mul(hu, -0.005));
  const cam = mix(camHang, camEye, ease(camUp));
  const camF = norm(mix(norm([Fc[0], -0.25, Fc[2]]), hf, ease(camUp)));
  const camL = norm(mix(Lc, hl, ease(camUp)));
  const camU = norm(sub(UP, mul(camF, dot(UP, camF))));
  // arms
  const arm = (sh: V, swing: number, leftSide: boolean, grip?: { p: V; w: number }, over?: { p: V; w: number }) => {
    const out = mul(Lc, (leftSide ? 1 : -1) * 0.07);
    const d1 = norm([Fc[0] * Math.sin(swing) + out[0], -Math.cos(swing), Fc[2] * Math.sin(swing) + out[2]]);
    const el0 = add(sh, mul(d1, M.upper));
    const a2 = swing + b.elbow + Math.max(0, swing) * 0.5;
    const d2 = norm([Fc[0] * Math.sin(a2) + out[0] * 0.3, -Math.cos(a2), Fc[2] * Math.sin(a2) + out[2] * 0.3]);
    let hand = add(el0, mul(d2, M.fore));
    let w = 0;
    if (grip && grip.w > 0) {
      hand = mix(hand, grip.p, grip.w);
      w = Math.max(w, grip.w);
    }
    if (over && over.w > 0) {
      hand = mix(hand, over.p, ease(over.w));
      w = Math.max(w, over.w);
    }
    if (w <= 0) return { el: el0, ha: hand };
    const pole: V = add(add(mul(Fc, -0.5), [0, -1, 0]), mul(Lc, (leftSide ? 1 : -1) * 0.5));
    const r = ik(sh, hand, M.upper, M.fore, pole);
    return { el: mix(el0, r.mid, Math.min(1, w * 1.5)), ha: r.end };
  };
  // act targets for the hands
  let oL = c.handL;
  let oR = c.handR;
  if (camUp > 0) {
    const gl = add(add(cam, mul(camL, 0.085)), mul(camU, -0.03));
    const gr = add(add(cam, mul(camL, -0.085)), mul(camU, -0.03));
    oL = { p: gl, w: camUp };
    oR = { p: gr, w: camUp };
  }
  if (c.rail && c.rail.w > 0) {
    oL = { p: [c.rail.x + 0.1, c.rail.y + 0.05, chest[2] + Lc[2] * 0.1], w: c.rail.w };
    oR = { p: [c.rail.x + 0.16, c.rail.y + 0.05, chest[2] - Lc[2] * 0.1], w: c.rail.w };
  }
  if (c.kneeR && c.kneeR > 0) oR = { p: add(legR.mid, mul(Fc, 0.04)), w: c.kneeR };
  if (c.wave && c.wave > 0) {
    // the hand nearer the viewer
    const nearLeft = Lc[2] < 0;
    const sh = nearLeft ? shL : shR;
    const sgn = nearLeft ? 1 : -1;
    const ph = c.wavePhase ?? 0;
    const p: V = add(sh, add(add(mul(Lc, sgn * (0.2 + 0.07 * Math.sin(ph))), [0, 0.3 + 0.02 * Math.cos(ph), 0]), mul(Fc, 0.14)));
    if (nearLeft) oL = { p, w: c.wave };
    else oR = { p, w: c.wave };
  }
  const aL = arm(shL, b.armL, true, b.gripL, oL);
  const aR = arm(shR, b.armR, false, b.gripR, oR);
  return {
    pelvis,
    hipL,
    hipR,
    kneeL: legL.mid,
    kneeR: legR.mid,
    ankleL: legL.end,
    ankleR: legR.end,
    heelL: fl.heel,
    heelR: fr.heel,
    toeL: fl.toe,
    toeR: fr.toe,
    chest,
    shL,
    shR,
    elL: aL.el,
    elR: aR.el,
    haL: aL.ha,
    haR: aR.ha,
    neck,
    head,
    hf,
    hl,
    hu,
    cam,
    camF,
    camL,
    camU,
    strapL: add(neck, mul(Lc, 0.055)),
    strapR: add(neck, mul(Lc, -0.055)),
    flash: c.flash ?? 0,
    smile: c.smile ?? 0,
  };
}

// ---- drawing him -----------------------------------------------------------------------------------------------------
// Line and flat tone: a warm ivory line of the section's own ink round each part, so he reads on the dark of the
// building and on the sky alike; the parts farther from the viewer a tone darker.
const LINE = 'rgb(244 232 206)';
const COL = {
  polo: [52, 64, 98],
  trousers: [226, 215, 192],
  skin: [228, 176, 140],
  hair: [112, 74, 46],
  shoe: [178, 150, 110],
  camera: [30, 30, 34],
  lens: [70, 72, 80],
  strap: [22, 22, 24],
};
const tone = (c: number[], k = 1) => `rgb(${Math.round(c[0] * k)} ${Math.round(c[1] * k)} ${Math.round(c[2] * k)})`;

export interface View {
  /** device px per metre, and the device-px place of the world's origin */
  k: number;
  ox: number;
  oy: number;
  /** device px per CSS px */
  dpr: number;
}

export function drawJack(ctx: CanvasRenderingContext2D, P: Pose, v: View) {
  const X = (p: V) => v.ox + p[0] * v.k;
  const Y = (p: V) => v.oy - p[1] * v.k;
  const o = Math.max(1.1, 0.72 * v.dpr); // the line's weight, device px
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const limb = (pts: V[], w: number, col: string) => {
    ctx.beginPath();
    ctx.moveTo(X(pts[0]), Y(pts[0]));
    for (let i = 1; i < pts.length; i++) ctx.lineTo(X(pts[i]), Y(pts[i]));
    ctx.strokeStyle = LINE;
    ctx.lineWidth = w * v.k + 2 * o;
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = w * v.k;
    ctx.stroke();
  };
  const over = (pts: V[], w: number, col: string) => {
    ctx.beginPath();
    ctx.moveTo(X(pts[0]), Y(pts[0]));
    for (let i = 1; i < pts.length; i++) ctx.lineTo(X(pts[i]), Y(pts[i]));
    ctx.strokeStyle = col;
    ctx.lineWidth = w * v.k;
    ctx.stroke();
  };
  const disc = (p: V, r: number, col: string, line = true) => {
    if (line) {
      ctx.beginPath();
      ctx.arc(X(p), Y(p), r * v.k + o, 0, 7);
      ctx.fillStyle = LINE;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(X(p), Y(p), r * v.k, 0, 7);
    ctx.fillStyle = col;
    ctx.fill();
  };
  const zmid = (...ps: V[]) => ps.reduce((s, p) => s + p[2], 0) / ps.length;
  const parts: { z: number; pri: number; draw: () => void }[] = [];
  const zc = P.chest[2];
  const leg = (hip: V, knee: V, ankle: V, heel: V, toe: V) => {
    const far = zmid(hip, knee, ankle) > P.pelvis[2] + 0.01 ? 0.86 : 1;
    parts.push({
      z: zmid(hip, knee, ankle),
      pri: 1,
      draw: () => {
        // shoe, then the trouser leg over its top
        limb([add(heel, [0, 0.04, 0]), add(toe, [0, 0.036, 0])], 0.074, tone(COL.shoe, far));
        limb([hip, knee, ankle], 0.112, tone(COL.trousers, far));
        over([hip, knee], 0.135, tone(COL.trousers, far));
      },
    });
  };
  leg(P.hipL, P.kneeL, P.ankleL, P.heelL, P.toeL);
  leg(P.hipR, P.kneeR, P.ankleR, P.heelR, P.toeR);
  // torso: the hips' block in the trousers' cloth, the polo over it from the shoulders to just under the belt
  parts.push({
    z: zmid(P.pelvis, P.chest) + 0.001,
    pri: 3,
    draw: () => {
      limb([P.hipL, P.hipR], 0.17, tone(COL.trousers));
      const belt = mix(P.pelvis, P.chest, 0.1);
      const bl = add(belt, mul(sub(P.hipL, P.pelvis), 1.05));
      const br = add(belt, mul(sub(P.hipR, P.pelvis), 1.05));
      const sl = mix(P.chest, P.shL, 0.72);
      const sr = mix(P.chest, P.shR, 0.72);
      const quad = () => {
        ctx.beginPath();
        ctx.moveTo(X(bl), Y(bl));
        ctx.lineTo(X(sl), Y(sl));
        ctx.lineTo(X(sr), Y(sr));
        ctx.lineTo(X(br), Y(br));
        ctx.closePath();
      };
      const w = 0.2 * v.k;
      quad();
      ctx.strokeStyle = LINE;
      ctx.lineWidth = w + 2 * o;
      ctx.stroke();
      quad();
      ctx.strokeStyle = tone(COL.polo);
      ctx.fillStyle = tone(COL.polo);
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.fill();
    },
  });
  const arm = (sh: V, el: V, ha: V) => {
    const z = zmid(sh, el, ha);
    const far = z > zc + 0.02 ? 0.86 : 1;
    parts.push({
      z,
      pri: 4,
      draw: () => {
        limb([sh, el, ha], 0.068, tone(COL.skin, far));
        disc(ha, 0.043, tone(COL.skin, far));
        over([el, ha], 0.062, tone(COL.skin, far));
        // the sleeve: to just above the elbow
        const cuff = mix(sh, el, 0.62);
        over([sh, cuff], 0.092, tone(COL.polo, far * 1.04));
      },
    });
  };
  arm(P.shL, P.elL, P.haL);
  arm(P.shR, P.elR, P.haR);
  // camera and strap
  parts.push({
    z: P.cam[2],
    pri: 5,
    draw: () => {
      const s = 1.1 * v.dpr;
      const top = add(P.cam, mul(P.camU, 0.035));
      ctx.strokeStyle = tone(COL.strap);
      ctx.lineWidth = s;
      for (const [a, side] of [[P.strapL, 1], [P.strapR, -1]] as [V, number][]) {
        const b = add(top, mul(P.camL, side * 0.05));
        ctx.beginPath();
        ctx.moveTo(X(a), Y(a));
        ctx.lineTo(X(b), Y(b));
        ctx.stroke();
      }
      // body: the hull of its eight corners; the lens a short barrel
      const pts: [number, number][] = [];
      for (const a of [-1, 1]) for (const b2 of [-1, 1]) for (const c2 of [-1, 1]) {
        const p = add(add(add(P.cam, mul(P.camL, a * 0.062)), mul(P.camU, b2 * 0.042)), mul(P.camF, c2 * 0.026));
        pts.push([X(p), Y(p)]);
      }
      const hull = convex(pts);
      const body = () => {
        ctx.beginPath();
        hull.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
      };
      const lensA = add(P.cam, mul(P.camF, 0.03));
      const lensB = add(P.cam, mul(P.camF, 0.085));
      const lensToward = P.camF[2] < -0.3;
      if (!lensToward) limb([lensA, lensB], 0.058, tone(COL.camera));
      body();
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 2 * o + 1.5 * v.dpr;
      ctx.stroke();
      body();
      ctx.fillStyle = tone(COL.camera);
      ctx.strokeStyle = tone(COL.camera);
      ctx.lineWidth = 1.5 * v.dpr;
      ctx.stroke();
      ctx.fill();
      if (lensToward) {
        disc(lensB, 0.04, tone(COL.camera));
        disc(lensB, 0.026, tone(COL.lens), false);
        disc(add(lensB, [0.008, 0.008, 0]), 0.009, 'rgb(190 200 220)', false);
      } else if (P.camF[2] <= 0.3) {
        over([mix(lensA, lensB, 0.8), lensB], 0.058, tone(COL.lens));
      }
    },
  });
  // head
  parts.push({
    z: P.head[2] - 0.002,
    pri: 6,
    draw: () => {
      const R = M.head;
      const hp = (f: number, u: number, l: number): V => add(add(add(P.head, mul(P.hf, f)), mul(P.hu, u)), mul(P.hl, l));
      // hair: full on top and at the back, swept across the brow from a parting on his left, down over the ears
      const hair: { p: V; r: number }[] = [
        { p: hp(-0.03, 0.05, 0), r: R * 0.9 },
        { p: hp(-0.062, 0.0, 0), r: R * 0.84 },
        { p: hp(-0.075, -0.05, 0), r: R * 0.5 },
        { p: hp(0.03, 0.088, -0.03), r: R * 0.5 },
        { p: hp(0.066, 0.078, -0.04), r: R * 0.3 },
        { p: hp(-0.045, 0.035, 0.078), r: R * 0.4 },
        { p: hp(-0.045, 0.035, -0.078), r: R * 0.4 },
        { p: hp(-0.05, 0.1, 0.02), r: R * 0.46 },
      ];
      const hz = P.head[2];
      limb([P.chest, mix(P.neck, P.head, 0.5)], 0.085, tone(COL.skin, 0.93));
      over([add(P.strapL, [0, -0.035, 0]), add(P.strapR, [0, -0.035, 0])], 0.075, tone(COL.polo, 1.1));
      // seen from the front the crown's hair stays in front of the skull, cut at the hairline
      const facing = sstep(0.2, 0.6, -P.hf[2]);
      const crown = facing > 0 ? hair.slice(0, 2) : [];
      const rest = facing > 0 ? hair.slice(2) : hair;
      const behind = rest.filter((h) => h.p[2] > hz + 0.012);
      const front = rest.filter((h) => h.p[2] <= hz + 0.012);
      const blobs = (hs: { p: V; r: number }[]) => {
        ctx.fillStyle = LINE;
        for (const h of hs) {
          ctx.beginPath();
          ctx.arc(X(h.p), Y(h.p), h.r * v.k + o, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle = tone(COL.hair);
        for (const h of hs) {
          ctx.beginPath();
          ctx.arc(X(h.p), Y(h.p), h.r * v.k, 0, 7);
          ctx.fill();
        }
      };
      if (behind.length) blobs(behind);
      // face: the skull and the nose under one line
      const nose = hp(R * 0.98, -0.022, 0);
      const jaw = hp(R * 0.42, -R * 0.62, 0);
      ctx.fillStyle = LINE;
      for (const [p, r] of [[P.head, R], [nose, 0.02], [jaw, R * 0.52]] as [V, number][]) {
        ctx.beginPath();
        ctx.arc(X(p), Y(p), r * v.k + o, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = tone(COL.skin);
      for (const [p, r] of [[P.head, R], [nose, 0.02], [jaw, R * 0.52]] as [V, number][]) {
        ctx.beginPath();
        ctx.arc(X(p), Y(p), r * v.k, 0, 7);
        ctx.fill();
      }
      // eyes: seen only from in front of the face
      for (const sgn of [1, -1]) {
        const e = hp(R * 0.86, 0.004, sgn * 0.042);
        if (e[2] < hz - 0.012) {
          ctx.beginPath();
          ctx.ellipse(X(e), Y(e), Math.max(0.9, 0.011 * v.k), Math.max(1.1, 0.016 * v.k), 0, 0, 7);
          ctx.fillStyle = 'rgb(46 30 22)';
          ctx.fill();
          // brow
          const b0 = hp(R * 0.84, 0.036, sgn * 0.022);
          const b1 = hp(R * 0.8, 0.04, sgn * 0.062);
          if (v.k > 60) {
            ctx.beginPath();
            ctx.moveTo(X(b0), Y(b0));
            ctx.lineTo(X(b1), Y(b1));
            ctx.strokeStyle = tone(COL.hair, 0.8);
            ctx.lineWidth = Math.max(1, 0.008 * v.k);
            ctx.stroke();
          }
        }
      }
      if (P.hf[2] < -0.55) {
        // facing the viewer: a small mouth
        const m0 = hp(R * 0.9, -0.05, 0.022);
        const m1 = hp(R * 0.9, -0.058 - 0.008 * P.smile, 0);
        const m2 = hp(R * 0.9, -0.05, -0.022);
        ctx.beginPath();
        ctx.moveTo(X(m0), Y(m0));
        ctx.quadraticCurveTo(X(m1), Y(m1), X(m2), Y(m2));
        ctx.strokeStyle = 'rgb(150 86 70)';
        ctx.lineWidth = Math.max(1, 0.008 * v.k);
        ctx.stroke();
      }
      if (crown.length) {
        const line = hp(0, lerp(R, 0.062, facing), 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(X(P.head) - 3 * R * v.k, Y(line) - 3 * R * v.k, 6 * R * v.k, 3 * R * v.k);
        ctx.clip();
        blobs(crown);
        ctx.restore();
      }
      blobs(front);
    },
  });
  // the shutter: a small four-pointed flash at the lens (behind him, and smaller, when the camera points away)
  const flash = (size: number) => {
    if (P.flash <= 0.01) return;
    const p = add(P.cam, mul(P.camF, 0.1));
    flashAt(ctx, X(p), Y(p), P.flash, size, v);
  };
  // far parts first; legs always under the torso, the head over it unless an arm or the camera is nearer still
  const key = (p: { z: number; pri: number }) => (p.pri === 1 ? p.z + 2 : p.z - p.pri * 0.03);
  parts.sort((a, b) => key(b) - key(a));
  const away = P.camF[2] > 0.3;
  if (away) flash(0.5);
  for (const p of parts) p.draw();
  if (!away) flash(P.camF[2] < -0.3 ? 1 : 0.7);
}

function flashAt(ctx: CanvasRenderingContext2D, x: number, y: number, f: number, size: number, v: View) {
  {
    const r = (0.08 + 0.3 * f) * v.k * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,250,235,${0.8 * f})`);
    g.addColorStop(0.25, `rgba(255,240,205,${0.3 * f})`);
    g.addColorStop(1, 'rgba(255,236,190,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,252,240,${f})`;
    ctx.lineWidth = Math.max(1, 0.9 * v.dpr);
    const L = (0.15 + 0.5 * f) * v.k * size;
    ctx.beginPath();
    ctx.moveTo(x - L, y);
    ctx.lineTo(x + L, y);
    ctx.moveTo(x, y - L * 0.8);
    ctx.lineTo(x, y + L * 0.8);
    ctx.stroke();
  }
}

function convex(pts: [number, number][]): [number, number][] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const hi: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  lo.pop();
  hi.pop();
  return lo.concat(hi);
}
