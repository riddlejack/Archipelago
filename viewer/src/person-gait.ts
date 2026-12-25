// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// How people move: the walk of its PersonRig (planted feet, two-bone legs, hips that ride over the standing leg), worked
// out once over one steady cycle and kept as a picture of bone transforms. Nobody has a rig of their own: a walker is a
// place in that picture, found from the distance walked, so a planted foot stays where it was put.
import { ANKLE, BONE, BONES, Body, HIP_Y, PELVIS_Y, SHIN, SIDES, THIGH, V, bindJoints, clamp, handTurn, lag, lerp, qx, qy, qz, smin, smooth, type Reach, type V3 } from './person-rig';
import { ACTS, bakeAct, type Act, type ActDef } from './person-acts';

export { ARM_OUT, BONE, BONES, FORE, HIP_X, TALL, THIGH, UPPER, bindJoints, shoulder } from './person-rig';

// Reference walk (% of the gait cycle from heel strike): the knee bends ~15-20 degrees taking the weight, straightens
// by mid-stance, bends ~40 degrees while the heel rises before toe-off at ~60% and peaks near 60 degrees early in the
// swing. The pelvis rides highest over the stance foot and lowest just after each heel strike, ~4 cm apart.
const DUTY = 0.6, SPREAD = 0.074, TOE_OUT = 0.08, STRIKE = -0.28, TOE_OFF = 0.72, HEEL_ROLL = 0.14, HEEL_OFF = 0.44, LEAD = 0.36, BOB = 0.018;
const HEEL = new V(0, -ANKLE, -0.07), TOE = new V(0, 0.02 - ANKLE, 0.135);

export type ArmStyle = 'swing' | 'pocket' | 'pockets' | 'phone' | 'strap' | 'bag';
/** what arms do in the ways of walking below */
type Load = ArmStyle | 'head' | 'shoulder' | 'push' | 'hold' | 'held' | 'wade' | 'poles';
export const ARMS: ArmStyle[] = ['swing', 'pocket', 'pockets', 'phone', 'strap', 'bag'];
export const IDLES = ['left', 'right', 'pockets', 'phone', 'crossed', 'clasped', 'strap', 'talk', 'photo', 'hip', 'bag', 'behind'] as const;
export type IdleStyle = (typeof IDLES)[number];

// ------------------------------------------------------------------------------------------------ where hands go

const P = (s: number, x: number, y: number, z: number) => new V(s * x, y, z);

const pocket = (s: number): Reach => ({ at: P(s, 0.205, 0.985, 0.045), pole: P(s, 0.55, 0.1, -1), hand: handTurn(s, [-s * 0.42, -0.85, 0.32], [-s, 0, -0.3]) });
const strapHold = (s: number, sway = 0): Reach => ({ at: P(s, 0.135, 1.245 + sway, 0.155), pole: P(s, 0.55, -1, -0.15), hand: handTurn(s, [-s * 0.25, 0.9, -0.1], [0, -0.1, -1]) });
// the phone lies on the palm, and the palm looks at the face
const phoneHold = (s: number, dy = 0): Reach => ({ at: P(s, 0.115, 1.175 + dy, 0.265), pole: P(s, 0.5, -1, -0.35), hand: handTurn(s, [-s * 0.42, 0.62, 0.66], [s * 0.02, 0.72, -0.62]) });

const DOWN_LOOK = 0.42;

// ------------------------------------------------------------------------------------------------ the walk

interface Walk { speed: number; arm: number; stoop: number; stride: number }
/** elder, slow, normal, brisk: metres a second for someone 1.75 m tall; and one short step, for whoever has stopped with one foot before the other (HALTED) */
export const WALKS: Walk[] = [
  { speed: 0.8, arm: 0.65, stoop: 0.15, stride: 0.86 }, { speed: 0.95, arm: 0.85, stoop: 0, stride: 1 }, { speed: 1.35, arm: 1, stoop: 0, stride: 1 }, { speed: 1.75, arm: 1.12, stoop: 0, stride: 0.97 },
  { speed: 0.5, arm: 0.45, stoop: 0, stride: 0.9 },
];
export const HALTED = 4;
const FINE = 160;
export const FRAMES = 32, IDLE_FRAMES = 24, IDLE_SECONDS = 16;

/** Walking with something to carry, push or lean on, or on a slope: which walk, what the arms do, how much the ground climbs a metre. */
const WAYS = {
  headload: { walk: 1, arm: 'head' }, shoulder: { walk: 2, arm: 'shoulder' }, push: { walk: 2, arm: 'push' }, hold: { walk: 1, arm: 'hold' }, held: { walk: 2, arm: 'held' }, wade: { walk: 0, arm: 'wade' },
  hike: { walk: 2, arm: 'poles' }, hikeUp: { walk: 2, arm: 'poles', grade: 0.22 }, hikeDown: { walk: 2, arm: 'poles', grade: -0.20 },
  up: { walk: 2, arm: 'swing', grade: 0.17 }, steep: { walk: 2, arm: 'swing', grade: 0.42 }, down: { walk: 2, arm: 'swing', grade: -0.17 }, drop: { walk: 2, arm: 'swing', grade: -0.40 },
} satisfies Record<string, { walk: number; arm: Load; grade?: number }>;
export type Way = keyof typeof WAYS;
/** Running: metres a second and metres a cycle for someone 1.75 m tall. */
const RUNS = { jog: { speed: 2.7, cycle: 2.0 }, run: { speed: 4.6, cycle: 3.1 } };
export type Run = keyof typeof RUNS;
const WAY_FRAMES = 32;

/** Metres walked in one cycle of two steps. */
export const cycleOf = (w: number) => (WALKS[w].speed * 1.12 * WALKS[w].stride) / WALKS[w].speed ** 0.48;

function ankleAt(px: number, pz: number, yaw: number, pitch: number, pivot: V3): V3 {
  const c = Math.cos(pitch), s = Math.sin(pitch), f = pivot.z - pivot.y * s - pivot.z * c;
  return new V(px + Math.sin(yaw) * f, pivot.y + ANKLE - pivot.y * c + pivot.z * s, pz + Math.cos(yaw) * f);
}

interface Foot { a: V3; pitch: number; toe: number; swing: number; contact: number }

/** Both feet at each moment of the cycle, in the walker's own frame: the ground slides back under them. */
function steps(L: number, speed: number, spread: number, grade = 0): Foot[][] {
  const scale = smooth(0.15, 1.35, speed), T = L / speed, tSwing = (1 - DUTY) * T, off = TOE_OFF * (0.45 + 0.55 * scale);
  const stance = (u: number, s: number): Foot => {
    const pitch = u < HEEL_ROLL ? STRIKE * (1 - u / HEEL_ROLL) ** 2 : u > HEEL_OFF ? off * ((u - HEEL_OFF) / (1 - HEEL_OFF)) ** 1.22 : 0;
    const a = ankleAt(s * spread, L * DUTY * (LEAD - u), s * TOE_OUT, pitch, pitch > 0 ? TOE : HEEL);
    return { a, pitch, toe: pitch > 0 ? -pitch : 0, swing: -1, contact: 1 - 0.75 * smooth(HEEL_OFF, 1, u) };
  };
  const flat = Array.from({ length: FINE }, (_, f) => SIDES.map((s, i): Foot => {
    const lp = (f / FINE + i * 0.5) % 1;
    if (lp < DUTY) return stance(lp / DUTY, s);
    // swing: from where the toes left the ground to where the heel comes down, folding at the knee on the way
    const w = (lp - DUTY) / (1 - DUTY), from = stance(1, s), to = stance(0, s), w2 = w * w, w3 = w2 * w, dz = to.a.z - from.a.z;
    const m0 = Math.max(-speed * tSwing * 0.26, -(dz * 0.45 + 0.04)), m1 = Math.max(-speed * tSwing * 0.32, -(dz * 1.05 + 0.04));
    const a = from.a.clone().lerp(to.a, w2 * (3 - 2 * w));
    a.z = (2 * w3 - 3 * w2 + 1) * from.a.z + (w3 - 2 * w2 + w) * m0 + (3 * w2 - 2 * w3) * to.a.z + (w3 - w2) * m1;
    const clear = 0.022 + 0.036 * Math.min(1, dz / 0.8);
    a.y = lerp(from.a.y, to.a.y, smooth(0, 0.96, w)) + clear * (0.72 * Math.sin(Math.PI * w ** 0.72) + 0.28 * Math.sin(Math.PI * w));
    a.x += s * 0.012 * Math.sin(Math.PI * w);
    const pitch = from.pitch * (1 - smooth(0, 0.5, w)) + STRIKE * smooth(0.55, 1, w) - 0.12 * Math.sin(Math.PI * w);
    a.y = Math.max(a.y, ANKLE + Math.max(Math.sin(pitch) * 0.14, -Math.sin(pitch) * 0.08));
    return { a, pitch, toe: from.toe * (1 - smooth(0, 0.3, w)), swing: w, contact: Math.max(0.25 * (1 - smooth(0, 0.2, w)), smooth(0.82, 1, w)) };
  }));
  // a slope is the same steps with the ground tipped under them, and the foot lifted further over what is ahead
  if (grade) for (const f of flat) for (const q of f) { q.a.y += grade * q.a.z + (q.swing >= 0 ? Math.sin(Math.PI * q.swing) * Math.abs(grade) * 0.16 : 0); q.pitch -= Math.atan(grade); }
  return flat;
}

function walk(female: boolean, which: number, style: Load, out: Float32Array, row: number, frames = FRAMES, grade = 0): void {
  const W = WALKS[which], L = cycleOf(which) * (1 - Math.abs(grade) * 0.75), T = L / W.speed, body = new Body(female), feet = steps(L, W.speed, female ? 0.058 : SPREAD, grade);
  const arr = (fn: (i: number) => number) => Float64Array.from({ length: FINE }, (_, i) => fn(i));
  const sway = lag(arr((i) => {
    const [l, r] = feet[i];
    return ((l.contact * l.a.x + r.contact * r.a.x) / (l.contact + r.contact)) * 0.42;
  }), 0.12 / T);
  const roll = lag(arr((i) => (female ? 0.058 : 0.042) * (feet[i][0].contact - feet[i][1].contact)), 0.10 / T);
  const stand = ANKLE + (THIGH + SHIN) * 0.997 + (PELVIS_Y - HIP_Y), ratio = L / 2 / 0.72, tilt = 0.045 + W.stoop * 0.3 + (grade > 0 ? grade * 0.42 : grade * -0.08), sunk = grade < 0 ? -grade * 0.12 : 0;
  let split = arr((i) => feet[i][0].a.z - feet[i][1].a.z), solved = split.slice();
  for (let pass = 0; pass < 2; pass++) {
    const yaw = lag(arr((i) => clamp((female ? -0.15 : -0.13) * split[i], -0.16, 0.16)), 0.06 / T);
    const swing = lag(split, 0.06 / T);
    const turn = (i: number) => qy(yaw[i]).multiply(qz(roll[i])).multiply(qx(tilt));
    // the hips ride no higher than the legs can reach
    const height = lag(arr((i) => {
      let y = stand - sunk - BOB * ratio * (0.5 + 0.5 * Math.cos(4 * Math.PI * (i / FINE - 0.13))) - W.stoop * 0.06;
      feet[i].forEach((f, k) => {
        const h = body.j[BONE.THIGH_L + k * 4].clone().sub(body.j[BONE.PELVIS]).applyQuaternion(turn(i));
        const flat = Math.hypot(f.a.x - sway[i] - h.x, f.a.z - h.z), top = f.a.y + Math.sqrt(Math.max(0, (0.84 * 0.997) ** 2 - flat * flat)) - h.y;
        const slack = f.swing >= 0 ? Math.min(1.4 * f.swing ** 2, 0.55 * (1 - f.swing) ** 2) : 0.018 * smooth(0.45, 1, 1 - f.contact);
        y = smin(y, Math.max(stand - 0.12 - Math.abs(grade) * 0.4, top + slack), 0.016);
      });
      return y;
    }), 0.045 / T);
    for (let i = 0; i < FINE; i++) {
      body.put(BONE.PELVIS, turn(i), new V(sway[i], height[i], 0));
      let knees = 0, ankles = 0;
      feet[i].forEach((f, k) => {
        const s = SIDES[k], g = body.leg(k, f.a, s * TOE_OUT);
        knees += s * g.knee.z;
        ankles += s * g.ankle.z;
        let pitch = f.pitch;
        if (f.swing >= 0) {
          const shin = Math.atan2(g.knee.z - g.ankle.z, g.knee.y - g.ankle.y);
          pitch = clamp(lerp(pitch, shin * 0.9, Math.sin(Math.PI * f.swing) * 0.5), shin - 0.42, shin + 0.6);
        }
        body.foot(k, g.ankle, s * TOE_OUT, pitch, f.toe);
      });
      solved[i] = clamp(0.62 * (knees / THIGH) + 0.38 * (ankles / 0.62), -1.35, 1.35);
      if (pass === 0) continue;
      const slow = style === 'phone' ? 0.7 : 1;
      body.put(BONE.CHEST, body.q[BONE.PELVIS].clone().multiply(qy(-1.75 * yaw[i] * slow)).multiply(qx(0.01 + W.stoop + (grade > 0 ? grade * 0.35 : 0))).multiply(qz(-0.85 * roll[i])), body.from(BONE.PELVIS, BONE.CHEST));
      const nod = 0.006 * Math.cos(4 * Math.PI * (i / FINE - 0.1));
      body.put(BONE.HEAD, qy(yaw[i] * -0.15).multiply(qx(0.02 + nod + W.stoop * 0.6 + (style === 'phone' ? DOWN_LOOK : grade ? 0.10 + Math.abs(grade) * 0.35 : 0))).multiply(qz(style === 'shoulder' ? -0.10 : 0)), body.from(BONE.CHEST, BONE.HEAD));
      const drive = lerp(swing[i], split[i], 0.5) * W.arm;
      for (let k = 0; k < 2; k++) {
        const s = SIDES[k], d = -s * drive, fwd = 0.5 * (d + Math.sqrt(d * d + 0.015)), right = k === 1;
        const held = (style === 'pockets') || (style === 'pocket' && right);
        if (held) {
          const r = pocket(s);
          r.at.z += d * 0.014;
          body.reach(k, r, BONE.PELVIS);
        } else if (style === 'phone' && right) body.reach(k, phoneHold(s, nod * 0.8), BONE.CHEST);
        else if (style === 'strap' && !right) body.reach(k, strapHold(s, nod * 0.6), BONE.CHEST);
        else if (style === 'bag' && right) {
          body.hang(k, d * 0.16, 0.08, 0.17, 0, 0);
          body.q[BONE.HAND_R] = qx(-d * 0.1).multiply(qy(0.1)); // a bag hangs straight whatever the arm does
        } else if (style === 'push') body.reach(k, { at: P(s, 0.215, 1.045, 0.375), pole: P(s, 0.55, -1, -0.5), hand: handTurn(s, [-s * 0.12, -0.05, 1], [0, -1, -0.1]) }, -1);
        else if (style === 'head' && right) body.reach(k, { at: P(s, 0.185, 1.80, 0.03), pole: P(s, 1, -0.35, 0.1), hand: handTurn(s, [-s * 0.45, 0.85, 0.1], [-s, -0.1, 0]) }, BONE.HEAD);
        else if (style === 'shoulder' && right) body.reach(k, { at: P(s, 0.145, 1.535, 0.225), pole: P(s, 0.55, -1, 0.25), hand: handTurn(s, [-s * 0.15, 0.85, -0.45], [0, -0.45, -0.85]) }, BONE.CHEST);
        else if (style === 'hold' && right) body.reach(k, { at: P(s, 0.30, 0.875, 0.05 + d * 0.05), pole: P(s, 0.2, -0.3, -1), hand: handTurn(s, [s * 0.25, -0.95, 0.12], [-s * 0.7, -0.15, -0.6]) }, -1);
        else if (style === 'held' && !right) body.reach(k, { at: P(s, 0.40, 1.30, 0.07 + d * 0.05), pole: P(s, 0.35, -1, -0.45), hand: handTurn(s, [s * 0.35, 0.93, 0.05], [-s * 0.6, 0.2, 0.7]) }, -1);
        else if (style === 'wade') body.reach(k, { at: P(s, 0.42, 1.16 + 0.04 * d, 0.14 + 0.12 * d), pole: P(s, 0.4, -1, -0.6), hand: handTurn(s, [s * 0.35, -0.05, 0.9], [0, -1, 0]) }, BONE.CHEST);
        else if (style === 'poles') body.reach(k, { at: P(s, 0.245, 1.06 + 0.07 * d, 0.235 + 0.19 * d), pole: P(s, 0.5, -0.9, -0.8), hand: handTurn(s, [-s * 0.10, -0.12, 1], [-s * 0.98, -0.2, 0]) }, BONE.CHEST);
        else {
          const ease = style === 'phone' ? 0.6 : 1;
          body.hang(k, d * 0.46 * ease, 0.16 + 0.42 * fwd * ease, female ? 0.125 : 0.105, -s * 0.05 * Math.min(1.1, fwd));
        }
      }
      if (i % (FINE / frames) === 0) {
        const f = row + i / (FINE / frames);
        body.write(out, f * BONES * 8, i ? (f - 1) * BONES * 8 : -1);
      }
    }
    split = solved.slice();
  }
}

/** A run: a foot under the hips for a third of each cycle at most, off the ground between, arms bent. */
function run(female: boolean, which: Run, out: Float32Array, row: number): void {
  const L = RUNS[which].cycle, fast = which === 'run', duty = fast ? 0.29 : 0.36, body = new Body(female), stand = ANKLE + THIGH + SHIN + (PELVIS_Y - HIP_Y);
  const reach = L * duty, front = reach * (fast ? 0.42 : 0.44), heel = fast ? 0.56 : 0.36, lift = fast ? 0.26 : 0.15, spread = 0.045;
  // where an ankle is through its swing: height and reach at even moments between leaving and landing
  const foot = (lp: number): { y: number; z: number; pitch: number; down: number } => {
    if (lp < duty) {
      const u = lp / duty, roll = smooth(0.42, 1, u) ** 1.3, pitch = (1 - smooth(0, 0.16, u)) * (fast ? -0.04 : -0.14) + roll * 0.92;
      const c = Math.cos(pitch), s = Math.sin(pitch), at = front - reach * u, pivot = pitch > 0 ? TOE : HEEL;
      return { y: pivot.y + ANKLE - pivot.y * c + pivot.z * s, z: at + (pivot.z - pivot.y * s - pivot.z * c), pitch, down: 1 };
    }
    const w = (lp - duty) / (1 - duty), a = foot(duty - 1e-6), b = foot(0), v = -L * (1 - duty);
    const h = (p0: number, m0: number, p1: number, m1: number) => { const w2 = w * w, w3 = w2 * w; return (2 * w3 - 3 * w2 + 1) * p0 + (w3 - 2 * w2 + w) * m0 + (3 * w2 - 2 * w3) * p1 + (w3 - w2) * m1; };
    const z = h(a.z, v * 0.42, b.z, v * 0.30), up = Math.sin(Math.PI * Math.min(1, w / 0.86) ** 0.72) ** 1.35 * heel * (1 - smooth(0.45, 1, w) * (1 - lift / heel) * 0.6);
    return { y: h(a.y, 0.25, b.y, -0.10) + up, z, pitch: lerp(a.pitch + 0.55 * Math.sin(Math.PI * clamp(w / 0.6)), b.pitch, smooth(0.30, 0.95, w)), down: 0 };
  };
  const mid = duty * 0.5;
  for (let f = 0; f < WAY_FRAMES; f++) {
    const u = f / WAY_FRAMES, step2 = Math.cos(4 * Math.PI * (u - mid)), turn = Math.cos(2 * Math.PI * (u + 0.03)), side = Math.cos(2 * Math.PI * (u - mid));
    const yaw = (fast ? 0.16 : 0.11) * turn, lean = fast ? 0.17 : 0.135;
    body.put(BONE.PELVIS, qy(-yaw).multiply(qz(0.045 * side)).multiply(qx(lean)), new V(0.012 * side, stand - (fast ? 0.070 : 0.058) - (fast ? 0.032 : 0.036) * step2, 0));
    SIDES.forEach((s, k) => {
      const q = foot((u + k * 0.5) % 1), g = body.leg(k, new V(s * spread, q.y, q.z), s * 0.06);
      body.foot(k, g.ankle, s * 0.06, q.pitch, q.down && q.pitch > 0 ? -q.pitch : 0);
    });
    body.put(BONE.CHEST, qy(1.35 * yaw).multiply(qx(lean + 0.05)).multiply(qz(-0.02 * side)), body.from(BONE.PELVIS, BONE.CHEST));
    body.put(BONE.HEAD, qy(yaw * 0.15).multiply(qx(0.05)), body.from(BONE.CHEST, BONE.HEAD));
    for (let k = 0; k < 2; k++) {
      const s = SIDES[k], d = -s * turn;
      body.hang(k, 0.10 + d * (fast ? 0.82 : 0.52), 1.45 + 0.30 * d, 0.16, -s * (0.20 + 0.22 * d), 0.1);
    }
    body.write(out, (row + f) * BONES * 8, f ? (row + f - 1) * BONES * 8 : -1);
  }
}

// ------------------------------------------------------------------------------------------------ standing

function idle(female: boolean, style: IdleStyle, out: Float32Array, row: number): void {
  const body = new Body(female), stand = ANKLE + (THIGH + SHIN) * 0.997 + (PELVIS_Y - HIP_Y);
  const wide = style === 'photo' ? 0.105 : female ? 0.075 : 0.095, base = { left: 1, right: -1, pockets: 0.35, phone: -0.7, crossed: 0.55, clasped: 0.15, strap: 0.7, talk: -0.45, photo: 0.1, hip: -0.95, bag: 0.6, behind: -0.2 }[style];
  for (let f = 0; f < IDLE_FRAMES; f++) {
    const t = (f / IDLE_FRAMES) * Math.PI * 2, breathe = Math.sin(t * 4), drift = Math.sin(t + 0.7), still = style === 'photo' ? 0.25 : 1;
    const lean = base + (0.10 * drift + 0.05 * Math.sin(t * 2 + 2)) * still;
    const roll = 0.055 * lean;
    body.put(BONE.PELVIS, qy(-0.05 * lean).multiply(qz(roll)).multiply(qx(0.025)), new V(0.045 * lean, stand - 0.004 - 0.010 * Math.abs(lean), 0.004 * Math.sin(t * 2) * still));
    SIDES.forEach((s, k) => {
      // the leg without the weight stands a little ahead and turned out, its knee loose
      const free = clamp(-s * lean), yaw = s * (0.12 + 0.16 * free), a = new V(s * (wide + 0.03 * free), ANKLE, 0.055 * free - 0.012 * (1 - free));
      body.foot(k, body.leg(k, a, yaw).ankle, yaw, 0, 0);
    });
    body.put(BONE.CHEST, body.q[BONE.PELVIS].clone().multiply(qy(0.03 * lean)).multiply(qx(0.012 + breathe * 0.006 + (style === 'phone' ? 0.05 : style === 'photo' ? -0.03 : 0))).multiply(qz(-1.35 * roll)), body.from(BONE.PELVIS, BONE.CHEST));
    const look = { photo: 0, phone: 0.03, talk: 0.10 }[style as string] ?? 0.24, down = style === 'phone' ? DOWN_LOOK + 0.03 : style === 'photo' ? -0.01 : 0.03;
    const gaze = look * (Math.sin(t + 1.1) * 0.6 + Math.sin(t * 2 + 0.3) * 0.5);
    body.put(BONE.HEAD, qy(gaze).multiply(qx(down + 0.02 * Math.sin(t * 3) * still)).multiply(qz(0.03 * drift * still - 0.02 * lean)), body.from(BONE.CHEST, BONE.HEAD));
    for (let k = 0; k < 2; k++) {
      const s = SIDES[k], right = k === 1, rest = () => body.hang(k, 0.03 + 0.01 * breathe, 0.2 + 0.05 * clamp(s * lean), (female ? 0.13 : 0.115) + 0.03 * clamp(s * lean), 0);
      const to = (r: Reach, b = BONE.CHEST) => body.reach(k, r, b);
      if (style === 'pockets') to(pocket(s), BONE.PELVIS);
      else if (style === 'phone' && right) to(phoneHold(s, 0.004 * breathe));
      else if (style === 'crossed') to(right ? { at: P(s, -0.080, 1.190, female ? 0.200 : 0.188), pole: P(s, 0.45, -1, 0.28), hand: handTurn(s, [0.92, 0.12, -0.30], [0, -0.25, -1]) } : { at: P(s, -0.070, 1.235, female ? 0.238 : 0.226), pole: P(s, 0.45, -1, 0.28), hand: handTurn(s, [-0.92, 0.05, -0.28], [0, -0.2, -1]) });
      else if (style === 'clasped') to({ at: P(s, 0.075, 0.955, right ? 0.175 : 0.19), pole: P(s, 0.7, -0.4, -0.7), hand: handTurn(s, [-s * 0.75, -0.6, 0.16], [0, -0.15, -1]) });
      else if (style === 'behind') to({ at: P(s, 0.07, 0.965, right ? -0.185 : -0.205), pole: P(s, 0.9, 0, -0.7), hand: handTurn(s, [-s * 0.75, -0.62, 0], [0, 0, right ? -1 : 1]) });
      else if (style === 'strap' && !right) to(strapHold(s));
      else if (style === 'hip' && !right) to({ at: P(s, 0.205, 1.045, -0.035), pole: P(s, 1, 0.1, -0.7), hand: handTurn(s, [-s * 0.12, -0.42, 0.9], [-s, -0.15, -0.1]) }, BONE.PELVIS);
      else if (style === 'bag' && right) {
        body.hang(k, 0.02, 0.08, 0.17, 0, 0);
        body.q[BONE.HAND_R] = qy(0.1);
      } else if (style === 'talk') {
        const g = right ? 0.5 + 0.5 * Math.sin(t * 3 + 0.5) : 0.35 + 0.35 * Math.sin(t * 2 + 2.2);
        to({ at: P(s, 0.185 + 0.03 * g, 1.075 + 0.085 * g, 0.225 + 0.03 * Math.sin(t * 5 + k)), pole: P(s, 0.55, -1, -0.45), hand: handTurn(s, [-s * 0.25, 0.10 + 0.3 * g, 0.9], [-s * 0.75, 0.6, 0]) });
      } else if (style === 'photo') to(right
        ? { at: P(s, 0.035, 1.495 + 0.002 * breathe, 0.375), pole: P(s, 0.55, -1, 0.05), hand: handTurn(s, [0.10, 1, 0.10], [0.05, 0.05, -1]) }
        : { at: P(s, 0.075, 1.47 + 0.002 * breathe, 0.37), pole: P(s, 0.6, -1, 0.05), hand: handTurn(s, [-0.45, 0.88, 0.12], [-0.6, 0, -0.75]) });
      else rest();
    }
    body.write(out, (row + f) * BONES * 8, f ? (row + f - 1) * BONES * 8 : -1);
  }
}

// ------------------------------------------------------------------------------------------------ all of them

/** Everything a body can be doing besides walking down a street: what person-acts.ts has, a way of walking, a run, or one of the stances. */
/** so many rows of poses lie side by side in their picture, which would be too tall otherwise */
export const ABREAST = 4;
export type Doable = Act | Way | Run | IdleStyle;
export interface Loop { /** its first row for a man, and for a woman or a child */ row: [number, number]; frames: number; /** seconds once round, or metres for someone 1.75 m tall */ length: number; metres: boolean; /** what each hand holds */ hands: [number, number] }
export interface Poses {
  rows: number;
  walkRow(female: boolean, walk: number, arm: ArmStyle): number; idleRow(female: boolean, idle: IdleStyle): number;
  loops: Record<Doable, Loop>;
}

/** Which rows every walk, stance and act has. */
export function layPoses(): Poses {
  const nW = WALKS.length * ARMS.length, first = 2 * (nW * FRAMES + IDLES.length * IDLE_FRAMES), loops = {} as Record<Doable, Loop>;
  let rows = first;
  const add = (k: Doable, l: Omit<Loop, 'row'>) => { loops[k] = { ...l, row: [rows, rows + l.frames] }; rows += l.frames * 2; };
  for (const k of Object.keys(WAYS) as Way[]) { const w: { walk: number; arm: Load; grade?: number } = WAYS[k], fist = w.arm === 'poles' || w.arm === 'push'; add(k, { frames: WAY_FRAMES, length: cycleOf(w.walk) * (1 - Math.abs(w.grade ?? 0) * 0.75), metres: true, hands: fist ? [2, 2] : [0, 0] }); }
  for (const k of Object.keys(RUNS) as Run[]) add(k, { frames: WAY_FRAMES, length: RUNS[k].cycle, metres: true, hands: [2, 2] });
  for (const k of Object.keys(ACTS) as Act[]) { const a: ActDef = ACTS[k]; add(k, { frames: a.frames, length: a.seconds, metres: !!a.metres, hands: a.hands ?? [0, 0] }); }
  const walkRow = (female: boolean, w: number, arm: ArmStyle) => ((female ? nW : 0) + w * ARMS.length + ARMS.indexOf(arm)) * FRAMES;
  const idleRow = (female: boolean, s: IdleStyle) => 2 * nW * FRAMES + ((female ? IDLES.length : 0) + IDLES.indexOf(s)) * IDLE_FRAMES;
  for (const s of IDLES) loops[s] = { row: [idleRow(false, s), idleRow(true, s)], frames: IDLE_FRAMES, length: IDLE_SECONDS, metres: false, hands: s === 'phone' || s === 'photo' ? [0, 1] : s === 'strap' ? [2, 0] : [0, 0] };
  // what every graphics card is sure to take: over it nobody at all is drawn
  if (rows > 8192 * ABREAST) throw new Error(`${rows} rows of poses are too many`);
  return { rows, walkRow, idleRow, loops };
}

/** All of them, one frame a row, two texels a bone: a turn, then where that turn leaves the bone. It is the same for every world. */
export function bakePoses(): Float32Array<ArrayBuffer> {
  const { rows, walkRow, idleRow, loops } = layPoses(), data = new Float32Array(rows * BONES * 8);
  for (const female of [false, true]) {
    const at = (k: Doable) => loops[k].row[female ? 1 : 0];
    WALKS.forEach((_, w) => ARMS.forEach((a) => walk(female, w, a, data, walkRow(female, w, a))));
    IDLES.forEach((s) => idle(female, s, data, idleRow(female, s)));
    for (const k of Object.keys(WAYS) as Way[]) { const w: { walk: number; arm: Load; grade?: number } = WAYS[k]; walk(female, w.walk, w.arm, data, at(k), WAY_FRAMES, w.grade); }
    for (const k of Object.keys(RUNS) as Run[]) run(female, k, data, at(k));
    for (const k of Object.keys(ACTS) as Act[]) bakeAct(k, female, data, at(k), BONES * 8);
  }
  return data;
}

// ------------------------------------------------------------------------------------------------ between two poses

const JOINTS = [bindJoints(false), bindJoints(true)];
/** The bones of an arm from the shoulder down to `b`; nothing for any other bone. */
const ARM: Record<number, number[]> = Object.fromEntries([[BONE.UPPER_L, BONE.FORE_L, BONE.HAND_L], [BONE.UPPER_R, BONE.FORE_R, BONE.HAND_R]].flatMap((l) => l.map((b, i) => [b, l.slice(0, i + 1)])));
/** Where a bone is that is on its way from two rows of the poses `D` to a third: `at` as People.frame gives it. How it is turned goes into `q`, where the point `v` of it is into `v`.
 *  Halfway between two poses each bone is turned halfway; but were it also put halfway, the forearm of an arm that hangs in one and is bent in the other would lie half a metre
 *  from its elbow. So of an arm only the shoulder is put there, and the rest hangs from it. The shader does the same (`arms` in person-look.ts). */
export function between(D: Float32Array, at: ArrayLike<number>, b: number, female: boolean, v: V3, q: { x: number; y: number; z: number; w: number; set(x: number, y: number, z: number, w: number): unknown }): V3 {
  const w = [(1 - at[4]) * (1 - at[2]), (1 - at[4]) * at[2], at[4]], J = JOINTS[female ? 1 : 0], chain = ARM[b] ?? [b], P = new V(), S = new V(), e = new V();
  chain.forEach((c, n) => {
    if (n) S.copy(J[c]).sub(J[chain[n - 1]]).applyQuaternion(q as never), P.add(S);
    let x = 0, y = 0, z = 0, u = 0, o = -1;
    for (let i = 0; i < 3; i++) {
      if (!w[i]) continue;
      const r = at[i === 2 ? 3 : i] * BONES * 8 + c * 8, g = o >= 0 && D[r] * D[o] + D[r + 1] * D[o + 1] + D[r + 2] * D[o + 2] + D[r + 3] * D[o + 3] < 0 ? -w[i] : w[i];
      if (o < 0) o = r;
      x += D[r] * g; y += D[r + 1] * g; z += D[r + 2] * g; u += D[r + 3] * g;
      if (n) continue;
      q.set(D[r], D[r + 1], D[r + 2], D[r + 3]);
      P.addScaledVector(e.copy(J[c]).applyQuaternion(q as never).add(S.set(D[r + 4], D[r + 5], D[r + 6])), w[i]);
    }
    const l = Math.hypot(x, y, z, u) || 1;
    q.set(x / l, y / l, z / l, u / l);
  });
  return v.sub(J[b]).applyQuaternion(q as never).add(P);
}
