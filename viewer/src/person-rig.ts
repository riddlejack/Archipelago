// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// The bones people are posed with, and how one pose is worked out: a trunk that is put somewhere and two-bone limbs that
// reach. person-gait.ts walks with them, person-acts.ts does everything else.
import { Matrix4, Quaternion, Vector3 } from './three-math';

export const V = Vector3, Q = Quaternion;
export type V3 = Vector3;
export type Q4 = Quaternion;

export const BONE = {
  PELVIS: 0, CHEST: 1, HEAD: 2, UPPER_L: 3, FORE_L: 4, UPPER_R: 5, FORE_R: 6, THIGH_L: 7, SHIN_L: 8, FOOT_L: 9, TOE_L: 10,
  THIGH_R: 11, SHIN_R: 12, FOOT_R: 13, TOE_R: 14, HAND_L: 15, HAND_R: 16,
};
export const BONES = 17;
/** Poses are kept for a person this tall and scaled to everyone else. */
export const TALL = 1.75;

// The pose the body is modelled in: standing, facing +z, their left at +x, arms hanging a little out
export const THIGH = 0.42, SHIN = 0.42, ANKLE = 0.08, HIP_X = 0.09, UPPER = 0.3, FORE = 0.255, ARM_OUT = 0.14, PELVIS_Y = 0.96;
export const HIP_Y = ANKLE + SHIN + THIGH, SIDES = [1, -1];

export const shoulder = (female: boolean): [number, number, number] => (female ? [0.163, 1.400, -0.015] : [0.182, 1.402, -0.015]);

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

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
export const qx = (a: number) => new Q().setFromAxisAngle(X, a), qy = (a: number) => new Q().setFromAxisAngle(Y, a), qz = (a: number) => new Q().setFromAxisAngle(Z, a);

/** Rotation whose +y points along `up` and whose +z leans toward `front`. */
export function basis(up: V3, front: V3): Q4 {
  const y = up.clone().normalize(), z = front.clone().addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  z.normalize();
  return new Q().setFromRotationMatrix(new Matrix4().makeBasis(new V().crossVectors(y, z), y, z));
}

/** A first-order lag, run round a loop until it has forgotten where it started. */
export function lag(a: Float64Array, tau: number): Float64Array {
  const n = a.length, out = new Float64Array(n), k = 1 - Math.exp(-1 / (tau * n));
  let v = a[0];
  for (let i = 0; i < n * 4; i++) out[i % n] = v += (a[i % n] - v) * k;
  return out;
}

// ------------------------------------------------------------------------------------------------ one pose

export interface Reach { at: V3; pole: V3; hand?: Q4 }

/** Turns a hand so that its fingers point along d and its palm faces n. Side 1 is the left hand. */
export function handTurn(side: number, d: [number, number, number], n: [number, number, number]): Q4 {
  // in the bind pose the fingers point down the arm and the palm faces the thigh
  const D = new V(...d).normalize(), N = new V(...n);
  N.addScaledVector(D, -N.dot(D)).normalize();
  const D0 = new V(side * Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0), N0 = new V(-side * Math.cos(ARM_OUT), -Math.sin(ARM_OUT), 0);
  const to = new Matrix4().makeBasis(D, N, new V().crossVectors(D, N)), from = new Matrix4().makeBasis(D0, N0, new V().crossVectors(D0, N0));
  return new Q().setFromRotationMatrix(to.multiply(from.transpose()));
}

export class Body {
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
    const qL = new Q().setFromRotationMatrix(new Matrix4().makeBasis(new V().crossVectors(y, z), y, z));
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

  /** An arm whose wrist goes somewhere, given in the frame of `bone` as if the body stood in its modelled pose; or, with no bone, where it is. */
  reach(i: number, r: Reach, bone: number): void {
    const s = SIDES[i], U = BONE.UPPER_L + i * 2, q = bone < 0 ? new Q() : this.q[bone];
    const at = bone < 0 ? r.at.clone() : r.at.clone().sub(this.j[bone]).applyQuaternion(q).add(this.p[bone]), pole = r.pole.clone().applyQuaternion(q);
    // the arm's own front looks away from where the elbow points
    // reaching across, a shoulder comes round and down with its arm
    const over = bone === BONE.CHEST ? clamp((0.12 - s * r.at.x) / 0.18, 0, 1) : 0, root = this.from(BONE.CHEST, U).add(new V(-s * 0.016, -0.010, 0.014).multiplyScalar(over).applyQuaternion(q));
    const end = this.limb(U, U + 1, root, at, UPPER, FORE, pole, pole.clone().negate(), s * ARM_OUT, 0.01);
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

/** The ways somebody in a wide robe sits (`inRobe` in person-acts.ts): hands on the thighs, bent forward a little, hands folded, turned to a neighbour; and with a W each as in a mirror. */
export const LAYINGS = ['Lap', 'Rest', 'Clasp', 'Turn', 'LapW', 'RestW', 'ClaspW', 'TurnW'] as const;
export type Laying = (typeof LAYINGS)[number];
