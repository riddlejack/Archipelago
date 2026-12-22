// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// How people move: the walk of its PersonRig (planted feet, two-bone legs, hips that ride over the standing leg), worked
// out once over one steady cycle and kept as a picture of bone transforms. Nobody has a rig of their own: a walker is a
// place in that picture, found from the distance walked, so a planted foot stays where it was put.
import * as THREE from 'three/webgpu';

const V = THREE.Vector3, Q = THREE.Quaternion;
type V3 = THREE.Vector3;
type Q4 = THREE.Quaternion;

export const BONE = {
  PELVIS: 0, CHEST: 1, HEAD: 2, UPPER_L: 3, FORE_L: 4, UPPER_R: 5, FORE_R: 6, THIGH_L: 7, SHIN_L: 8, FOOT_L: 9, TOE_L: 10,
  THIGH_R: 11, SHIN_R: 12, FOOT_R: 13, TOE_R: 14, HAND_L: 15, HAND_R: 16,
};
export const BONES = 17;
/** Poses are kept for a person this tall and scaled to everyone else. */
export const TALL = 1.75;

// The pose the body is modelled in: standing, facing +z, their left at +x, arms hanging a little out
export const THIGH = 0.42, SHIN = 0.42, ANKLE = 0.08, HIP_X = 0.09, UPPER = 0.3, FORE = 0.255, ARM_OUT = 0.14, PELVIS_Y = 0.96;
const HIP_Y = ANKLE + SHIN + THIGH, SIDES = [1, -1];

export const shoulder = (female: boolean): [number, number, number] => (female ? [0.165, 1.415, -0.015] : [0.185, 1.43, -0.015]);

export function bindJoints(female: boolean): V3[] {
  const j: V3[] = [], [sx, sy, sz] = shoulder(female), ax = Math.sin(ARM_OUT), ay = Math.cos(ARM_OUT);
  j[BONE.PELVIS] = new V(0, PELVIS_Y, 0);
  j[BONE.CHEST] = new V(0, 1.12, -0.01);
  j[BONE.HEAD] = new V(0, 1.52, -0.012);
  SIDES.forEach((s, k) => {
    j[BONE.UPPER_L + k * 2] = new V(s * sx, sy, sz);
    j[BONE.FORE_L + k * 2] = new V(s * (sx + ax * UPPER), sy - ay * UPPER, sz);
    j[BONE.HAND_L + k] = new V(s * (sx + ax * (UPPER + FORE)), sy - ay * (UPPER + FORE), sz);
    j[BONE.THIGH_L + k * 4] = new V(s * HIP_X, HIP_Y, 0);
    j[BONE.SHIN_L + k * 4] = new V(s * HIP_X, ANKLE + SHIN, 0);
    j[BONE.FOOT_L + k * 4] = new V(s * HIP_X, ANKLE, 0);
    j[BONE.TOE_L + k * 4] = new V(s * HIP_X, 0.02, 0.135);
  });
  return j;
}

// Reference walk (% of the gait cycle from heel strike): the knee bends ~15-20 degrees taking the weight, straightens
// by mid-stance, bends ~40 degrees while the heel rises before toe-off at ~60% and peaks near 60 degrees early in the
// swing. The pelvis rides highest over the stance foot and lowest just after each heel strike, ~4 cm apart.
const DUTY = 0.6, SPREAD = 0.074, TOE_OUT = 0.08, STRIKE = -0.28, TOE_OFF = 0.72, HEEL_ROLL = 0.14, HEEL_OFF = 0.44, LEAD = 0.36, BOB = 0.018;
const HEEL = new V(0, -ANKLE, -0.07), TOE = new V(0, 0.02 - ANKLE, 0.135);

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
const qx = (a: number) => new Q().setFromAxisAngle(X, a), qy = (a: number) => new Q().setFromAxisAngle(Y, a), qz = (a: number) => new Q().setFromAxisAngle(Z, a);

/** Rotation whose +y points along `up` and whose +z leans toward `front`. */
function basis(up: V3, front: V3): Q4 {
  const y = up.clone().normalize(), z = front.clone().addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  z.normalize();
  return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V().crossVectors(y, z), y, z));
}

/** A first-order lag, run round a loop until it has forgotten where it started. */
function lag(a: Float64Array, tau: number): Float64Array {
  const n = a.length, out = new Float64Array(n), k = 1 - Math.exp(-1 / (tau * n));
  let v = a[0];
  for (let i = 0; i < n * 4; i++) out[i % n] = v += (a[i % n] - v) * k;
  return out;
}

// ------------------------------------------------------------------------------------------------ one pose

interface Reach { at: V3; pole: V3; hand?: Q4 }
export type ArmStyle = 'swing' | 'pocket' | 'pockets' | 'phone' | 'strap' | 'bag';
export const ARMS: ArmStyle[] = ['swing', 'pocket', 'pockets', 'phone', 'strap', 'bag'];
export const IDLES = ['left', 'right', 'pockets', 'phone', 'crossed', 'clasped', 'strap', 'talk', 'photo', 'hip', 'bag', 'behind'] as const;
export type IdleStyle = (typeof IDLES)[number];

/** Turns a hand so that its fingers point along d and its palm faces n. Side 1 is the left hand. */
function handTurn(side: number, d: [number, number, number], n: [number, number, number]): Q4 {
  // in the bind pose the fingers point down the arm and the palm faces the thigh
  const D = new V(...d).normalize(), N = new V(...n);
  N.addScaledVector(D, -N.dot(D)).normalize();
  const D0 = new V(side * Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0), N0 = new V(-side * Math.cos(ARM_OUT), -Math.sin(ARM_OUT), 0);
  const to = new THREE.Matrix4().makeBasis(D, N, new V().crossVectors(D, N)), from = new THREE.Matrix4().makeBasis(D0, N0, new V().crossVectors(D0, N0));
  return new Q().setFromRotationMatrix(to.multiply(from.transpose()));
}

class Body {
  readonly j: V3[];
  readonly q: Q4[] = [];
  readonly p: V3[] = [];
  constructor(readonly female: boolean) {
    this.j = bindJoints(female);
  }

  put(b: number, q: Q4, p: V3): void {
    this.q[b] = q.clone();
    this.p[b] = p.clone();
  }

  /** Where joint `child` is once its parent bone has been put. */
  from(parent: number, child: number): V3 {
    return this.j[child].clone().sub(this.j[parent]).applyQuaternion(this.q[parent]).add(this.p[parent]);
  }

  /** Two bones from `root` toward `target`, the joint between them bending toward `pole`. Returns the end reached. */
  limb(upper: number, lower: number, root: V3, target: V3, l1: number, l2: number, pole: V3, front: V3, tilt: number, soft: number): V3 {
    const d = target.clone().sub(root), len = d.length(), most = l1 + l2;
    d.normalize();
    const free = most * (1 - soft * 1.15);
    let dist = soft && len > free ? free + most * soft * (1 - Math.exp(-(len - free) / (most * soft))) : len;
    dist = clamp(dist, Math.abs(l1 - l2) + 1e-3, most * 0.9999);
    const bend = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const c = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
    const mid = root.clone().addScaledVector(d, l1 * c).addScaledVector(bend, l1 * Math.sqrt(Math.max(0, 1 - c * c))), end = root.clone().addScaledVector(d, dist);
    const qU = basis(root.clone().sub(mid), front), hinge = X.clone().applyQuaternion(qU);
    const y = mid.clone().sub(end).normalize(), z = new V().crossVectors(hinge, y).normalize();
    const qL = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V().crossVectors(y, z), y, z));
    this.put(upper, qU.multiply(qz(-tilt)), root);
    this.put(lower, qL.multiply(qz(-tilt)), mid);
    return end;
  }

  leg(i: number, ankle: V3, yaw: number): { knee: V3; ankle: V3 } {
    const pole = new V(Math.sin(yaw), 0, Math.cos(yaw) + 1), T = BONE.THIGH_L + i * 4;
    const end = this.limb(T, T + 1, this.from(BONE.PELVIS, T), ankle, THIGH, SHIN, pole, new V(Math.sin(yaw) * 1.5, 0, Math.cos(yaw) * 1.5 + 0.5), 0, 0.012);
    return { knee: this.p[T + 1], ankle: end };
  }

  foot(i: number, ankle: V3, yaw: number, pitch: number, toe: number): void {
    const F = BONE.FOOT_L + i * 4, q = qy(yaw).multiply(qx(pitch));
    this.put(F, q, ankle);
    this.put(F + 1, q.clone().multiply(qx(toe)), this.from(F, F + 1));
  }

  /** An arm that hangs and swings: flex is forward, elbow bends. */
  hang(i: number, flex: number, elbow: number, out: number, cross: number, curl = 0.06): void {
    const s = SIDES[i], U = BONE.UPPER_L + i * 2, qC = this.q[BONE.CHEST];
    this.put(U, qC.clone().multiply(qz(s * (out - ARM_OUT))).multiply(qy(cross)).multiply(qx(-flex)), this.from(BONE.CHEST, U));
    this.put(U + 1, this.q[U].clone().multiply(qx(-elbow)), this.from(U, U + 1));
    this.put(BONE.HAND_L + i, this.q[U + 1].clone().multiply(qx(-curl)).multiply(qy(-s * 0.35)), this.from(U + 1, BONE.HAND_L + i));
  }

  /** An arm whose wrist goes somewhere, given in the frame of `bone` as if the body stood in its modelled pose. */
  reach(i: number, r: Reach, bone: number): void {
    const s = SIDES[i], U = BONE.UPPER_L + i * 2, q = this.q[bone];
    const at = r.at.clone().sub(this.j[bone]).applyQuaternion(q).add(this.p[bone]), pole = r.pole.clone().applyQuaternion(q);
    // the arm's own front looks away from where the elbow points
    const end = this.limb(U, U + 1, this.from(BONE.CHEST, U), at, UPPER, FORE, pole, pole.clone().negate(), s * ARM_OUT, 0.01);
    this.put(BONE.HAND_L + i, r.hand ? q.clone().multiply(r.hand) : this.q[U + 1], end);
  }

  write(out: Float32Array, o: number, prev: number): void {
    for (let b = 0; b < BONES; b++) {
      const q = this.q[b], k = o + b * 8;
      // neighbouring frames keep their quaternions on the same side, so they can be mixed
      const f = prev >= 0 && q.x * out[prev + b * 8] + q.y * out[prev + b * 8 + 1] + q.z * out[prev + b * 8 + 2] + q.w * out[prev + b * 8 + 3] < 0 ? -1 : 1;
      const t = this.p[b].clone().sub(this.j[b].clone().applyQuaternion(q));
      out[k] = q.x * f; out[k + 1] = q.y * f; out[k + 2] = q.z * f; out[k + 3] = q.w * f;
      out[k + 4] = t.x; out[k + 5] = t.y; out[k + 6] = t.z;
    }
  }
}

// ------------------------------------------------------------------------------------------------ where hands go

const P = (s: number, x: number, y: number, z: number) => new V(s * x, y, z);

const pocket = (s: number): Reach => ({ at: P(s, 0.205, 0.985, 0.045), pole: P(s, 0.55, 0.1, -1), hand: handTurn(s, [-s * 0.42, -0.85, 0.32], [-s, 0, -0.3]) });
const strapHold = (s: number, sway = 0): Reach => ({ at: P(s, 0.135, 1.245 + sway, 0.155), pole: P(s, 0.55, -1, -0.15), hand: handTurn(s, [-s * 0.25, 0.9, -0.1], [0, -0.1, -1]) });
// the phone lies on the palm, and the palm looks at the face
const phoneHold = (s: number, dy = 0): Reach => ({ at: P(s, 0.115, 1.175 + dy, 0.265), pole: P(s, 0.5, -1, -0.35), hand: handTurn(s, [-s * 0.42, 0.62, 0.66], [s * 0.02, 0.72, -0.62]) });

const DOWN_LOOK = 0.42;

// ------------------------------------------------------------------------------------------------ the walk

interface Walk { speed: number; arm: number; stoop: number; stride: number }
/** elder, slow, normal, brisk: metres a second for someone 1.75 m tall */
export const WALKS: Walk[] = [
  { speed: 0.8, arm: 0.65, stoop: 0.15, stride: 0.86 }, { speed: 0.95, arm: 0.85, stoop: 0, stride: 1 }, { speed: 1.35, arm: 1, stoop: 0, stride: 1 }, { speed: 1.75, arm: 1.12, stoop: 0, stride: 0.97 },
];
const FINE = 160;
export const FRAMES = 40, IDLE_FRAMES = 32, IDLE_SECONDS = 16;
/** Metres walked in one cycle of two steps. */
export const cycleOf = (w: number) => (WALKS[w].speed * 1.12 * WALKS[w].stride) / WALKS[w].speed ** 0.48;

function ankleAt(px: number, pz: number, yaw: number, pitch: number, pivot: V3): V3 {
  const c = Math.cos(pitch), s = Math.sin(pitch), f = pivot.z - pivot.y * s - pivot.z * c;
  return new V(px + Math.sin(yaw) * f, pivot.y + ANKLE - pivot.y * c + pivot.z * s, pz + Math.cos(yaw) * f);
}

interface Foot { a: V3; pitch: number; toe: number; swing: number; contact: number }

/** Both feet at each moment of the cycle, in the walker's own frame: the ground slides back under them. */
function steps(L: number, speed: number, spread: number): Foot[][] {
  const scale = smooth(0.15, 1.35, speed), T = L / speed, tSwing = (1 - DUTY) * T, off = TOE_OFF * (0.45 + 0.55 * scale);
  const stance = (u: number, s: number): Foot => {
    const pitch = u < HEEL_ROLL ? STRIKE * (1 - u / HEEL_ROLL) ** 2 : u > HEEL_OFF ? off * ((u - HEEL_OFF) / (1 - HEEL_OFF)) ** 1.22 : 0;
    const a = ankleAt(s * spread, L * DUTY * (LEAD - u), s * TOE_OUT, pitch, pitch > 0 ? TOE : HEEL);
    return { a, pitch, toe: pitch > 0 ? -pitch : 0, swing: -1, contact: 1 - 0.75 * smooth(HEEL_OFF, 1, u) };
  };
  return Array.from({ length: FINE }, (_, f) => SIDES.map((s, i) => {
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
}

function walk(female: boolean, which: number, style: ArmStyle, out: Float32Array, row: number): void {
  const W = WALKS[which], L = cycleOf(which), T = L / W.speed, body = new Body(female), feet = steps(L, W.speed, female ? 0.058 : SPREAD);
  const arr = (fn: (i: number) => number) => Float64Array.from({ length: FINE }, (_, i) => fn(i));
  const sway = lag(arr((i) => {
    const [l, r] = feet[i];
    return ((l.contact * l.a.x + r.contact * r.a.x) / (l.contact + r.contact)) * 0.42;
  }), 0.12 / T);
  const roll = lag(arr((i) => (female ? 0.058 : 0.042) * (feet[i][0].contact - feet[i][1].contact)), 0.10 / T);
  const stand = ANKLE + (THIGH + SHIN) * 0.997 + (PELVIS_Y - HIP_Y), ratio = L / 2 / 0.72, tilt = 0.045 + W.stoop * 0.3;
  let split = arr((i) => feet[i][0].a.z - feet[i][1].a.z), solved = split.slice();
  for (let pass = 0; pass < 2; pass++) {
    const yaw = lag(arr((i) => clamp((female ? -0.15 : -0.13) * split[i], -0.16, 0.16)), 0.06 / T);
    const swing = lag(split, 0.06 / T);
    const turn = (i: number) => qy(yaw[i]).multiply(qz(roll[i])).multiply(qx(tilt));
    // the hips ride no higher than the legs can reach
    const height = lag(arr((i) => {
      let y = stand - BOB * ratio * (0.5 + 0.5 * Math.cos(4 * Math.PI * (i / FINE - 0.13))) - W.stoop * 0.06;
      feet[i].forEach((f, k) => {
        const h = body.j[BONE.THIGH_L + k * 4].clone().sub(body.j[BONE.PELVIS]).applyQuaternion(turn(i));
        const flat = Math.hypot(f.a.x - sway[i] - h.x, f.a.z - h.z), top = f.a.y + Math.sqrt(Math.max(0, (0.84 * 0.997) ** 2 - flat * flat)) - h.y;
        const slack = f.swing >= 0 ? Math.min(1.4 * f.swing ** 2, 0.55 * (1 - f.swing) ** 2) : 0.018 * smooth(0.45, 1, 1 - f.contact);
        y = smin(y, Math.max(stand - 0.12, top + slack), 0.016);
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
      body.put(BONE.CHEST, body.q[BONE.PELVIS].clone().multiply(qy(-1.75 * yaw[i] * slow)).multiply(qx(0.01 + W.stoop)).multiply(qz(-0.85 * roll[i])), body.from(BONE.PELVIS, BONE.CHEST));
      const nod = 0.006 * Math.cos(4 * Math.PI * (i / FINE - 0.1));
      body.put(BONE.HEAD, qy(yaw[i] * -0.15).multiply(qx(0.02 + nod + W.stoop * 0.6 + (style === 'phone' ? DOWN_LOOK : 0))), body.from(BONE.CHEST, BONE.HEAD));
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
        } else {
          const ease = style === 'phone' ? 0.6 : 1;
          body.hang(k, d * 0.46 * ease, 0.16 + 0.42 * fwd * ease, female ? 0.125 : 0.105, -s * 0.05 * Math.min(1.1, fwd));
        }
      }
      if (i % (FINE / FRAMES) === 0) {
        const f = row + i / (FINE / FRAMES);
        body.write(out, f * BONES * 8, i ? (f - 1) * BONES * 8 : -1);
      }
    }
    split = solved.slice();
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
      else if (style === 'crossed') to(right ? { at: P(s, -0.085, 1.195, 0.165), pole: P(s, 0.7, -1, -0.1), hand: handTurn(s, [0.92, 0.12, -0.30], [0, -0.25, -1]) } : { at: P(s, -0.075, 1.235, 0.195), pole: P(s, 0.7, -1, -0.1), hand: handTurn(s, [-0.92, 0.05, -0.28], [0, -0.2, -1]) });
      else if (style === 'clasped') to({ at: P(s, 0.075, 0.955, right ? 0.175 : 0.19), pole: P(s, 1, -0.2, -0.45), hand: handTurn(s, [-s * 0.75, -0.6, 0.16], [0, -0.15, -1]) });
      else if (style === 'behind') to({ at: P(s, 0.07, 0.965, right ? -0.185 : -0.205), pole: P(s, 0.9, 0, -0.7), hand: handTurn(s, [-s * 0.75, -0.62, 0], [0, 0, right ? -1 : 1]) });
      else if (style === 'strap' && !right) to(strapHold(s));
      else if (style === 'hip' && !right) to({ at: P(s, 0.205, 1.045, -0.035), pole: P(s, 1, 0.1, -0.7), hand: handTurn(s, [-s * 0.12, -0.42, 0.9], [-s, -0.15, -0.1]) }, BONE.PELVIS);
      else if (style === 'bag' && right) {
        body.hang(k, 0.02, 0.08, 0.17, 0, 0);
        body.q[BONE.HAND_R] = qx(0).multiply(qy(0.1));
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

/** Every walk and stance, one frame a row, two texels a bone: a turn, then where that turn leaves the bone. */
export function bakePoses(): { texture: THREE.DataTexture; data: Float32Array; walkRow(female: boolean, walk: number, arm: ArmStyle): number; idleRow(female: boolean, idle: IdleStyle): number } {
  const nW = WALKS.length * ARMS.length, rows = 2 * (nW * FRAMES + IDLES.length * IDLE_FRAMES), data = new Float32Array(rows * BONES * 8);
  const walkRow = (female: boolean, w: number, arm: ArmStyle) => ((female ? nW : 0) + w * ARMS.length + ARMS.indexOf(arm)) * FRAMES;
  const idleRow = (female: boolean, s: IdleStyle) => 2 * nW * FRAMES + ((female ? IDLES.length : 0) + IDLES.indexOf(s)) * IDLE_FRAMES;
  for (const female of [false, true]) {
    WALKS.forEach((_, w) => ARMS.forEach((a) => walk(female, w, a, data, walkRow(female, w, a))));
    IDLES.forEach((s) => idle(female, s, data, idleRow(female, s)));
  }
  const texture = new THREE.DataTexture(data, BONES * 2, rows, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return { texture, data, walkRow, idleRow };
}
