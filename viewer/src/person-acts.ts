// What people do besides walk and stand about: sitting, eating, working, praying, swimming, playing. Each is a short loop
// written as where the trunk is and where hands and feet go at a moment of it; the limbs follow (person-rig.ts). Lengths
// are for somebody 1.75 m tall, whom everybody else is a larger or smaller copy of.
import { BONES, ANKLE, ARM_OUT, BONE, Body, FORE, HIP_X, HIP_Y, PELVIS_Y, Q, SHIN, SIDES, THIGH, UPPER, V, basis, clamp, handTurn, lerp, qx, qy, qz, smooth, type Laying, type Q4, type V3 } from './person-rig';

type P3 = [number, number, number];
/** turn to their left, bend forward, lean to their right */
type Turn = [yaw: number, pitch: number, roll?: number];
interface Hand { /** the wrist: out from the middle, up, forward */ at: P3; /** which way the elbow points */ elbow?: P3; fingers?: P3; palm?: P3; /** a bone to measure from, as if the body stood upright; the world when left out */ on?: number }

const PI = Math.PI, sin = (u: number, k = 1, ph = 0) => Math.sin((u * k + ph) * PI * 2);
const v3 = (a: P3) => new V(a[0], a[1], a[2]);
const aim = (t: Turn): Q4 => qy(t[0]).multiply(qx(t[1])).multiply(qz(t[2] ?? 0));
const mix3 = (a: P3, b: P3, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** Between moments of a loop, setting off and arriving gently. */
function keys(u: number, k: [number, number][]): number {
  const n = k.length;
  u -= Math.floor(u);
  let i = n - 1;
  while (i >= 0 && k[i][0] > u) i--;
  const a = k[(i + n) % n], b = k[(i + 1) % n], span = b[0] - a[0] + (b[0] <= a[0] ? 1 : 0), d = u - a[0] + (u < a[0] ? 1 : 0);
  return lerp(a[1], b[1], ease(clamp(d / span)));
}

/** From where a hand's bone is to the middle of what it holds: along the fingers and out of the palm. */
export const GRIP_ALONG = 0.085, GRIP_OUT = 0.032;
/** how far a wrist bends, and a forearm turns over from where it hangs */
const BEND = 1.15, TWIST = 1.9;

export class Pose extends Body {
  /** how high the seat and the table are, as this body's size makes them */
  seat: number; readonly table: number;
  /** how much farther ahead than on a chair the feet are when somebody sits */
  ahead = 0;
  /** what is remembered of the arms while an act is gone through, and what is said of them the second time */
  heard: Swing | null = null; said: Swing | null = null;
  constructor(female: boolean) {
    super(female);
    this.seat = female ? 0.505 : 0.468;
    this.table = female ? 0.80 : 0.745;
  }

  /** The trunk: where the hips are and how hips, chest and head are turned, all against the world. */
  trunk(hip: P3, hips: Turn, chest: Turn, head: Turn | Q4): void {
    this.put(BONE.PELVIS, aim(hips), v3(hip));
    this.put(BONE.CHEST, aim(chest), this.from(BONE.PELVIS, BONE.CHEST));
    this.put(BONE.HEAD, Array.isArray(head) ? aim(head) : head, this.from(BONE.CHEST, BONE.HEAD));
  }
  /** A place on the body, given where it is when the body stands as it was modelled. */
  on(bone: number, at: P3): P3 {
    const p = v3(at).sub(this.j[bone]).applyQuaternion(this.q[bone]).add(this.p[bone]);
    return [p.x, p.y, p.z];
  }

  /** A leg to an ankle, its knee toward `knee`. Everything outward is given as for the left. Returns the ankle it could reach. */
  shank(i: number, at: P3, knee: P3): V3 {
    const s = SIDES[i], T = BONE.THIGH_L + i * 4, root = this.from(BONE.PELVIS, T), to = new V(s * at[0], at[1], at[2]), pole = new V(s * knee[0], knee[1], knee[2]);
    return this.limb(T, T + 1, root, to, THIGH, SHIN, pole, bent(root, to, pole, THIGH, SHIN), 0, 0.012);
  }
  /** A foot on the ground, or near it: yaw outward, pitch toes down. */
  step(i: number, at: P3, yaw = 0.12, pitch = 0, toe = 0, knee: P3 = [0.12, 0.35, 1]): void {
    this.foot(i, this.shank(i, at, knee), SIDES[i] * yaw, pitch, toe);
  }
  /** A foot anyhow: which way its toes point and its upper side faces. */
  sole(i: number, at: P3, toes: P3, up: P3, knee: P3, toe = 0): void {
    const s = SIDES[i], F = BONE.FOOT_L + i * 4, end = this.shank(i, at, knee), z = new V(s * toes[0], toes[1], toes[2]).normalize(), y = new V(s * up[0], up[1], up[2]);
    y.addScaledVector(z, -y.dot(z));
    const q = basis(y, z);
    this.put(F, q, end);
    this.put(F + 1, q.clone().multiply(qx(toe)), this.from(F, F + 1));
  }

  /** An arm to a wrist. Without fingers and palm the hand goes on in line with the forearm. */
  arm(i: number, h: Hand): void {
    const s = SIDES[i], U = BONE.UPPER_L + i * 2, side = (a: P3): P3 => [s * a[0], a[1], a[2]], b = h.on;
    const at = b === undefined ? v3(side(h.at)) : v3(this.on(b, side(h.at))), pole = v3(side(h.elbow ?? [0.55, -1, -0.35])), root = this.from(BONE.CHEST, U);
    if (b !== undefined) pole.applyQuaternion(this.q[b]);
    const chest = this.q[BONE.CHEST];
    if (this.said) pole.copy(this.said.pole[i]).applyQuaternion(chest);
    if (this.heard) { const d = at.clone().sub(root).normalize(); this.heard.pole[i].copy(pole).normalize().addScaledVector(d, -pole.clone().normalize().dot(d)).normalize().applyQuaternion(chest.clone().invert()); }
    const end = this.limb(U, U + 1, root, at, UPPER, FORE, pole, bent(root, at, pole, UPPER, FORE).negate(), s * 0.14, 0.01);
    let q = this.q[U + 1].clone();
    if (h.fingers) { q = handTurn(s, side(h.fingers), side(h.palm ?? [-1, 0, 0])); if (b !== undefined) q.premultiply(this.q[b]); this.wind(U + 1, i, q); }
    this.put(BONE.HAND_L + i, q, end);
  }
  /** Keeps a hand to what a wrist can do, and lets the forearm take half of how far it is turned over. */
  private wind(fore: number, i: number, q: Q4): void {
    const s = SIDES[i], F = this.q[fore], D0 = new V(s * Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0), ax = D0.clone().applyQuaternion(F), d = D0.clone().applyQuaternion(q), a = ax.angleTo(d);
    if (a > BEND) q.premultiply(new Q().setFromAxisAngle(new V().crossVectors(d, ax).normalize(), a - BEND));
    // what is left once the bend is taken out is turn about the forearm
    const r = F.clone().invert().multiply(q), t = 2 * Math.atan2(r.x * D0.x + r.y * D0.y + r.z * D0.z, r.w), w = t - Math.round(t / (2 * PI)) * 2 * PI, k = this.said ? this.said.turn[i] : clamp(w, -TWIST, TWIST);
    if (this.heard) this.heard.turn[i] = k;
    if (k !== w) q.premultiply(new Q().setFromAxisAngle(ax, k - w));
    F.multiply(new Q().setFromAxisAngle(D0, k * 0.5));
  }
  /** A hand closed round a bar at `at` (world, not mirrored) that runs along `axis`. */
  grip(i: number, at: P3, axis: P3, palm: P3, elbow: P3 = [0.6, -1, -0.4]): void {
    const s = SIDES[i], a = v3(axis).normalize(), f = new V(), n = new V(), w = v3(at);
    // the hand goes on from the forearm as far as it can and still lie across the bar
    for (let k = 0; k < 4; k++) {
      const U = BONE.UPPER_L + i * 2;
      if (k) f.copy(this.p[BONE.HAND_L + i]).sub(this.p[U + 1]); else f.copy(w).sub(this.from(BONE.CHEST, U));
      f.normalize().addScaledVector(a, -f.dot(a) * 0.85).normalize();
      n.crossVectors(a, f).normalize();
      if (n.dot(v3(palm)) < 0) n.negate();
      w.set(...at).addScaledVector(f, -GRIP_ALONG).addScaledVector(n, -GRIP_OUT);
      this.arm(i, { at: [s * w.x, w.y, w.z], elbow, fingers: [s * f.x, f.y, f.z], palm: [s * n.x, n.y, n.z] });
    }
  }
  /** A hand laid on its own thigh, t of the way to the knee. */
  lap(i: number, t: number, inward = 0.25, lift = 0.0, other = i): void {
    const s = SIDES[i], T = BONE.THIGH_L + other * 4, q = this.q[T], up = new V(0, 0, 1).applyQuaternion(q), along = new V(0, -1, 0).applyQuaternion(q), at = this.p[T].clone().addScaledVector(along, THIGH * t).addScaledVector(up, 0.098 + lift);
    // the palm goes on past the wrist
    this.arm(i, { at: [s * at.x + 0.01, at.y, at.z], elbow: [0.75, -0.35, -0.75], fingers: [s * along.x - inward, along.y, along.z], palm: [-up.x * s, -up.y, -up.z] });
  }
  /** An arm left to hang, slightly bent. */
  loose(i: number, flex = 0.03, elbow = 0.22, out = 0.125, cross = 0): void { this.hang(i, flex, elbow, out, -SIDES[i] * cross); }
  knee(i: number): V3 { return this.p[BONE.SHIN_L + i * 4]; }
}

/** Where both elbows point, seen from the chest, and how far both forearms are turned over. */
interface Swing { pole: V3[]; turn: number[] }
/** An elbow or a wrist that would snap round from one frame to the next is given the frames about it to come round in. */
function eased(l: Swing[], most: number): Swing[] {
  const n = l.length;
  for (const i of [0, 1]) for (let k = 0; k < 90; k++) {
    let far = false;
    const was = l.map((q) => ({ p: q.pole[i].clone(), t: q.turn[i] }));
    for (let f = 0; f < n; f++) {
      const a = was[(f + n - 1) % n], b = was[(f + 1) % n], c = was[f];
      if (Math.max(a.p.angleTo(c.p), b.p.angleTo(c.p)) > most) { far = true; l[f].pole[i].copy(a.p).add(b.p).addScaledVector(c.p, 1.02).normalize(); }
      if (Math.max(Math.abs(a.t - c.t), Math.abs(b.t - c.t)) > most) { far = true; l[f].turn[i] = (a.t + b.t + c.t) / 3; }
    }
    if (!far) break;
  }
  return l;
}

/** The same for a whole arm whose hand goes close by its own shoulder: what it does there it does over a few frames more, and its hand is a little off its mark in them. */
function spread(p: Pose, l: { q: Q4[]; p: V3[] }[], most: number): void {
  const n = l.length, C = BONE.CHEST;
  for (const i of [0, 1]) {
    const bones = [BONE.UPPER_L + i * 2, BONE.FORE_L + i * 2, BONE.HAND_L + i];
    let any = false;
    for (const b of bones) {
      const q = l.map((o) => o.q[C].clone().invert().multiply(o.q[b]));
      for (let k = 0; k < 90; k++) {
        const was = q.map((o) => o.clone());
        let far = false;
        q.forEach((o, f) => { const a = was[(f + n - 1) % n], c = was[(f + 1) % n]; if (Math.max(a.angleTo(o), c.angleTo(o)) > most) { far = any = true; o.slerp(a.clone().slerp(c, 0.5), 0.6); } });
        if (!far) break;
      }
      l.forEach((o, f) => o.q[b].copy(o.q[C]).multiply(q[f]));
    }
    if (any) for (const o of l) { p.q.splice(0, BONES, ...o.q); p.p.splice(0, BONES, ...o.p); const [u, f, h] = bones; o.p[f] = p.from(u, f); p.p[f] = o.p[f]; o.p[h] = p.from(f, h); }
  }
}

/** The way a bent limb's first bone faces: square to it, on the side it bends to. */
function bent(root: V3, to: V3, pole: V3, l1: number, l2: number): V3 {
  const d = to.clone().sub(root), dist = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9999);
  d.normalize();
  const b = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), c = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
  return b.multiplyScalar(c).addScaledVector(d, -Math.sqrt(Math.max(0, 1 - c * c)));
}

type Make = (p: Pose, u: number) => void;
/** What is in a hand: nothing, a telephone, or whatever a closed hand holds. */
export const enum Holds { OPEN, PHONE, FIST }
export interface ActDef { frames: number; /** how long once round takes, or how many metres when `metres` is set */ seconds: number; metres?: boolean; hands?: [Holds, Holds]; make: Make }

const act = (frames: number, seconds: number, make: Make, hands?: [Holds, Holds]): ActDef => ({ frames, seconds, make, hands });
const by = (frames: number, metres: number, make: Make, hands?: [Holds, Holds]): ActDef => ({ frames, seconds: metres, metres: true, make, hands });
const { OPEN, PHONE, FIST } = { OPEN: 0 as Holds.OPEN, PHONE: 1 as Holds.PHONE, FIST: 2 as Holds.FIST };
const L = 0, R = 1;

// ------------------------------------------------------------------------------------------------ on a chair or a bench

/** Sitting on something: how far back the trunk leans, and the feet. The seat is under the hips at z = 0. */
function seated(p: Pose, u: number, o: { hips?: Turn; chest?: Turn; head?: Turn; z?: number; feet?: 'flat' | 'tucked' | 'out' | 'none'; still?: number } = {}): void {
  const b = sin(u, 3) * 0.007, w = sin(u, 1, 0.1) * 0.012 * (o.still ?? 1), h = o.hips ?? [0, -0.2], c = o.chest ?? [0, -0.12], g = o.head ?? [0.1 * sin(u, 1, 0.4) + 0.06 * sin(u, 2, 0.1), 0.06];
  p.trunk([w * 0.6, p.seat + 0.128, o.z ?? 0], [h[0], h[1], (h[2] ?? 0) - w * 0.6], [c[0], c[1] + b, (c[2] ?? 0) + w], g);
  const feet = o.feet ?? 'flat';
  if (feet === 'flat' || (feet === 'tucked' && p.ahead)) { p.step(L, [0.125, ANKLE, 0.455 + p.ahead], 0.2); p.step(R, [0.115, ANKLE, 0.50 + p.ahead], 0.14); }
  else if (feet === 'tucked') { p.step(L, [0.115, ANKLE, 0.42], 0.16); p.step(R, [0.09, ANKLE + 0.035, 0.27], 0.06, 0.32, -0.3); }
  else if (feet === 'out') { p.step(L, [0.10, ANKLE + 0.005, 0.70], 0.22, -0.22); p.step(R, [0.08, ANKLE + 0.01, 0.66], 0.12, -0.18); }
}

/** One knee over the other: the right over the left. */
function crossed(p: Pose, swing: number): void {
  p.step(L, [0.05, ANKLE, 0.44], 0.05);
  const k = p.knee(L);
  p.sole(R, [-0.150 - 0.015 * swing, p.seat - 0.205 + 0.02 * swing, 0.60 + 0.03 * swing], [-0.35, -0.42 - 0.15 * swing, 0.85], [-0.2, 0.9, 0.45], [-(k.x - 0.055), 1.15, 0.9]);
}

const talkSeat = (d: number): Make => (p, u) => {
  // turned to whoever sits on that side, one hand saying half of it
  const g = keys(u, [[0, 0], [0.08, 1], [0.17, 0.55], [0.25, 1], [0.36, 0.1], [0.5, 0], [0.62, 0.7], [0.70, 0.35], [0.80, 0]]), n = 0.05 * keys(u, [[0.36, 0], [0.42, 1], [0.46, 0], [0.50, 0.8], [0.55, 0]]);
  seated(p, u, { hips: [0.18 * d, -0.08], chest: [0.36 * d, 0.02 + 0.04 * g, 0.03 * d], head: [0.80 * d + 0.12 * sin(u, 1, 0.3), 0.04 + n, 0.03 * sin(u, 2)], feet: d > 0 ? 'flat' : 'tucked' });
  const a = d > 0 ? R : L, b = 1 - a;
  p.lap(b, 0.62);
  p.arm(a, { on: BONE.CHEST, at: [lerp(0.13, 0.20, g), lerp(1.02, 1.17, g) + 0.018 * sin(u, 9) * g, lerp(0.24, 0.31, g)], elbow: [0.6, -1, -0.3], fingers: [-0.35 + 0.2 * g, 0.05 + 0.35 * g, 0.9], palm: [-0.8 + 0.35 * g, lerp(-0.6, 0.65, g), 0.05] });
};

/** One of LAYINGS, with -1 as in a mirror. Hands lie a finger's breadth higher than on bare legs, for the cloth under them; arms and legs keep still, and only the head goes about. */
const inRobe = (how: Laying, w: 1 | -1) => act(20, 14 + (how.charCodeAt(0) + (w > 0 ? 0 : 3)) % 5, (p, u) => {
  const l = w > 0 ? L : R, r = 1 - l, [hips, chest, bow]: [Turn, Turn, number] = how === 'Lap' ? [[0, -0.15], [0.03 * w, -0.05], 0.05] : how === 'Rest' ? [[0, -0.02], [-0.05 * w, 0.17, 0.02 * w], 0.02] : how === 'Clasp' ? [[0, -0.12], [-0.02 * w, 0.0], 0.10] : [[0.08 * w, -0.10], [0.24 * w, 0.0, 0.05 * w], 0.04];
  seated(p, u, { hips, chest, head: [(how === 'Turn' ? 0.30 * w : 0) + 0.10 * sin(u, 1, 0.4) + 0.06 * sin(u, 2, 0.1), bow], still: 0.3, feet: 'none' });
  const wide = how === 'Clasp' ? 0.02 : 0;
  p.step(l, [0.125 - wide, ANKLE, 0.455], 0.2); p.step(r, [0.115 - wide, ANKLE, 0.50], 0.14);
  if (how === 'Clasp') {
    p.arm(l, { on: BONE.CHEST, at: [0.088, 1.052, 0.262], elbow: [0.9, -0.8, -0.35], fingers: [-0.86, -0.22, 0.42], palm: [-0.2, -0.35, -0.9] });
    p.arm(r, { on: BONE.CHEST, at: [0.096, 1.076, 0.290], elbow: [0.9, -0.8, -0.35], fingers: [-0.88, -0.30, 0.32], palm: [-0.2, -0.45, -0.85] });
  } else {
    const [a, b, c, d] = how === 'Lap' ? [0.50, 0.62, 0.72, 0.28] : how === 'Rest' ? [0.80, 0.24, 0.70, 0.40] : [0.66, 0.30, 0.68, 0.50];
    p.lap(l, a, b, 0.042); p.lap(r, c, d, 0.042);
  }
});

const mouth = (p: Pose): P3 => p.on(BONE.HEAD, [0, 1.553, 0.10]);

/** The same on broad steps: the seat is STAIR above the feet, which stand a tread or two farther down. */
export const STAIR = 0.37, /** … and their heels are so far ahead of it */ HEEL = 0.53;
const onSteps = (m: Make): Make => (p, u) => { p.seat = STAIR; p.ahead = 0.15; m(p, u); };

const SEATS = {
  sit: act(20, 14, (p, u) => { seated(p, u); p.lap(L, 0.56, 0.45); p.lap(R, 0.50, 0.7); }),
  sitLean: act(20, 13, (p, u) => {
    const n = 0.04 * sin(u, 2, 0.2);
    seated(p, u, { hips: [0, 0.42], chest: [0.03, 1.02], head: [0.16 * sin(u, 1, 0.2) + 0.08 * sin(u, 2), 0.30 + n], z: -0.03 });
    for (const i of [L, R]) { const k = p.knee(i); p.arm(i, { at: [0.022, k.y - 0.012 + (i ? 0.022 : 0), k.z + 0.135], elbow: [1, -0.35, -0.6], fingers: [-0.45, -0.55, 0.7], palm: [-0.75, 0.25, -0.35] }); }
  }),
  sitPhone: act(20, 12, (p, u) => {
    const n = 0.02 * sin(u, 4), sc = Math.max(0, sin(u, 5)) * 0.008;
    seated(p, u, { hips: [0, -0.12], chest: [0, 0.14], head: [0.02 * sin(u, 1), 0.52 + n], feet: 'tucked' });
    p.arm(R, { on: BONE.CHEST, at: [0.085, 1.105 + sc, 0.255], elbow: [0.5, -1, -0.2], fingers: [-0.42, 0.62, 0.66], palm: [0.02, 0.72, -0.62] });
    p.lap(L, 0.45, 0.6);
  }, [OPEN, PHONE]),
  /** under an umbrella: it goes with the chest, which is kept upright for it */
  sitBrolly: act(20, 13, (p, u) => {
    seated(p, u, { hips: [0, -0.04], chest: [0.02 * sin(u, 1, 0.4), 0.015], head: [0.14 * sin(u, 1, 0.2) + 0.08 * sin(u, 2, 0.5), 0.10] });
    p.arm(L, { on: BONE.CHEST, at: [0.135, 1.245, 0.155], elbow: [0.55, -1, -0.15], fingers: [-0.25, 0.9, -0.1], palm: [0, -0.1, -1] });
    p.lap(R, 0.50, 0.7);
  }, [FIST, OPEN]),
  /** hands folded in the lap */
  sitFold: act(20, 14, (p, u) => {
    seated(p, u, { hips: [0, -0.14], chest: [0, -0.02], head: [0.10 * sin(u, 1, 0.4) + 0.06 * sin(u, 2, 0.1), 0.06], still: 0.3 });
    p.arm(L, { on: BONE.CHEST, at: [0.092, 1.000, 0.232], elbow: [0.9, -0.8, -0.35], fingers: [-0.86, -0.22, 0.42], palm: [-0.2, -0.35, -0.9] });
    p.arm(R, { on: BONE.CHEST, at: [0.100, 1.022, 0.258], elbow: [0.9, -0.8, -0.35], fingers: [-0.88, -0.30, 0.32], palm: [-0.2, -0.45, -0.85] });
  }),
  /** hands on the thighs, one further on than the other */
  sitKnees: act(20, 15, (p, u) => {
    seated(p, u, { hips: [0, -0.16], chest: [0, -0.06], head: [0.12 * sin(u, 1, 0.1) + 0.05 * sin(u, 2, 0.3), 0.04], still: 0.3 });
    p.lap(L, 0.74, 0.22, 0.012); p.lap(R, 0.52, 0.55, 0.012);
  }),
  // in a robe, which was laid on somebody who sits just so (tools/robes.py)
  sitLap: inRobe('Lap', 1), sitRest: inRobe('Rest', 1), sitClasp: inRobe('Clasp', 1), sitTurn: inRobe('Turn', 1),
  sitLapW: inRobe('Lap', -1), sitRestW: inRobe('Rest', -1), sitClaspW: inRobe('Clasp', -1), sitTurnW: inRobe('Turn', -1),
  sitTalkL: act(40, 11, talkSeat(1)),
  sitTalkR: act(40, 12, talkSeat(-1)),
  sitCross: act(20, 13, (p, u) => {
    seated(p, u, { hips: [0.04, -0.2], chest: [-0.04, -0.12], head: [0.18 * sin(u, 1, 0.6) + 0.1 * sin(u, 2, 0.2), 0.05], feet: 'none' });
    crossed(p, 0.5 + 0.5 * sin(u, 3));
    p.lap(R, 0.70, 0.75); p.lap(L, 0.58, 0.9, 0.055, R);
  }),
  sitArm: act(20, 14, (p, u) => {
    // an arm along the top of the back rest, on their left
    seated(p, u, { hips: [0.10, -0.24], chest: [0.16, -0.20, -0.04], head: [0.45 + 0.25 * sin(u, 1, 0.1), 0.03], feet: 'out' });
    p.arm(L, { at: [0.62, p.seat + 0.455, -0.235], elbow: [0, -0.35, -1], fingers: [0.93, -0.32, 0.12], palm: [-0.25, -0.95, 0.1] });
    p.lap(R, 0.42, 0.5);
  }),
  sitRead: act(20, 15, (p, u) => {
    seated(p, u, { hips: [0, -0.18], chest: [0, 0.02], head: [0.10 * sin(u, 2), 0.50 + 0.03 * sin(u, 4)], feet: 'none' });
    crossed(p, 0.3);
    for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.115, 1.09, 0.27], elbow: [0.6, -1, -0.2], fingers: [-0.35, 0.45, 0.8], palm: [-0.35, 0.75, -0.5] });
  }),
  /** a child whose feet do not reach the ground */
  sitDangle: act(32, 4, (p, u) => {
    const seat = 0.69, b = 0.012 * sin(u, 1);
    p.trunk([0.01 * sin(u, 1), seat + 0.128, 0], [0, 0.04], [0, 0.16 + b], [0.35 * sin(u, 1, 0.2), 0.08]);
    for (const i of [L, R]) {
      const f = sin(u, 2, i * 0.5);
      p.sole(i, [0.085, seat - 0.30 + 0.05 * Math.abs(f), 0.44 + 0.13 * f], [0.05, -0.35 + 0.35 * f, 1], [0, 1, 0.2], [0, 1, 0.6]);
      p.arm(i, { at: [0.215, seat + 0.045, 0.10], elbow: [0.6, 0, -1], fingers: [0.1, -0.35, 0.9], palm: [0, -1, -0.3] });
    }
  }),

  // ---- at a table, whose edge is 26 cm in front of the hips
  eat: act(52, 11, (p, u) => {
    const up = keys(u, [[0, 0], [0.10, 0], [0.19, 1], [0.23, 1], [0.33, 0], [0.50, 0], [0.59, 1], [0.63, 1], [0.73, 0]]), stir = (1 - up) * sin(u, 9) * 0.014;
    seated(p, u, { hips: [0, 0.04], chest: [0, 0.22 + 0.05 * up], head: [0.22 * keys(u, [[0.28, 0], [0.38, 1], [0.46, 0], [0.8, -0.8], [0.92, 0]]), 0.34 - 0.20 * up - 0.16 * keys(u, [[0.28, 0], [0.38, 1], [0.44, 0], [0.76, 0], [0.84, 1], [0.94, 0]])], feet: 'tucked' });
    const m = mouth(p), rest: P3 = [-0.14 + stir, p.table + 0.075, 0.30 + stir * 0.6], at = mix3(rest, [m[0] - 0.085, m[1] - 0.035, m[2] + 0.13], up);
    p.arm(R, { at: [-at[0], at[1], at[2]], elbow: [0.85, -0.7, -0.3], fingers: [lerp(-0.45, -0.75, up), lerp(-0.25, 0.25, up), lerp(0.85, -0.45, up)], palm: [-0.4, lerp(-0.8, -0.2, up), lerp(0.1, -0.75, up)] });
    p.arm(L, { at: [0.15, p.table + 0.035, 0.27], elbow: [0.9, -0.4, -0.5], fingers: [-0.55, 0.0, 0.8], palm: [0, -1, 0] });
  }, [OPEN, FIST]),
  drink: act(52, 15, (p, u) => {
    // a cup by the right hand: held, lifted, tipped, put down
    const up = keys(u, [[0.10, 0], [0.22, 1], [0.29, 1], [0.39, 0]]), tip = keys(u, [[0.20, 0], [0.24, 1], [0.27, 1], [0.32, 0]]);
    seated(p, u, { hips: [0, -0.02], chest: [0.05, 0.13 - 0.03 * up], head: [0.40 * keys(u, [[0.36, 0], [0.48, 1], [0.70, 0.8], [0.84, -0.4], [0.96, 0]]) * (1 - up), 0.10 - 0.14 * tip] });
    const m = mouth(p), at = mix3([-0.20, p.table + 0.055, 0.32], [m[0] - 0.075, m[1] - 0.075, m[2] + 0.075], up);
    p.arm(R, { at: [-at[0], at[1], at[2]], elbow: [0.8, -0.85, -0.25], fingers: [-0.75, lerp(0.05, 0.35, up) + 0.1 * tip, lerp(0.7, 0.1, up)], palm: [-0.6, 0, lerp(-0.75, -0.65, up)] });
    p.arm(L, { at: [0.12, p.table + 0.035, 0.25], elbow: [0.9, -0.4, -0.5], fingers: [-0.8, 0.0, 0.6], palm: [0, -1, 0] });
  }, [OPEN, FIST]),
  tableTalk: act(52, 12, (p, u) => {
    const g = keys(u, [[0, 0], [0.07, 0.9], [0.14, 0.4], [0.21, 1], [0.29, 0.5], [0.36, 0], [0.55, 0], [0.63, 0.8], [0.70, 0.3], [0.77, 0.9], [0.88, 0]]), k = keys(u, [[0.05, 0], [0.2, 1], [0.32, 0], [0.62, 0], [0.74, 0.7], [0.86, 0]]);
    seated(p, u, { hips: [0, 0.10], chest: [0.05 * sin(u, 1), 0.24 + 0.05 * k], head: [0.28 * sin(u, 1, 0.15), 0.06 + 0.05 * sin(u, 5) * g, 0.04 * sin(u, 2)] });
    p.arm(R, { at: [lerp(0.13, 0.19, g), p.table + lerp(0.035, 0.17, g) + 0.012 * sin(u, 8) * g, lerp(0.27, 0.39, g)], elbow: [0.6, -0.9, -0.3], fingers: [lerp(-0.6, -0.15, g), lerp(0, 0.40, g), 0.9], palm: [lerp(0, -0.75, g), lerp(-1, 0.45, g), 0] });
    p.arm(L, { at: [lerp(0.12, 0.18, k), p.table + lerp(0.035, 0.10, k), 0.28 + 0.08 * k], elbow: [0.6, -0.8, -0.3], fingers: [lerp(-0.7, -0.2, k), 0.35 * k, 0.75], palm: [-0.7 * k, lerp(-1, 0.4, k), 0] });
  }),
  tableListen: act(20, 14, (p, u) => {
    // chin on the right hand
    const n = 0.05 * keys(u, [[0.3, 0], [0.36, 1], [0.42, 0], [0.48, 1], [0.55, 0]]);
    seated(p, u, { hips: [0, 0.18], chest: [-0.06, 0.42, 0.07], head: [0.16 * sin(u, 1), 0.06 + n, 0.10], z: -0.02, still: 0.4 });
    const c = p.on(BONE.HEAD, [-0.03, 1.515, 0.055]);
    p.arm(R, { at: [-c[0] + 0.045, c[1] - 0.105, c[2] + 0.045], elbow: [0.55, -1, 0.15], fingers: [-0.35, 0.9, -0.15], palm: [-0.25, 0.2, -0.95] });
    p.arm(L, { at: [-0.03, p.table + 0.035, 0.30], elbow: [1, -0.3, -0.3], fingers: [-0.97, 0.0, 0.2], palm: [0, -1, 0] });
  }),
} satisfies Record<string, ActDef>;

// ------------------------------------------------------------------------------------------------ on the ground

const GROUND = {
  tailor: act(20, 14, (p, u) => { tailor(p, u); for (const i of [L, R]) { const k = p.knee(i); p.arm(i, { at: [Math.abs(k.x) - 0.105, k.y + 0.085, k.z - 0.055], elbow: [0.45, -0.7, -0.7], fingers: [0.25, -0.35, 0.9], palm: [0, -1, -0.35] }); } }),
  tailorTalk: act(40, 11, (p, u) => {
    const g = keys(u, [[0, 0], [0.08, 1], [0.16, 0.5], [0.25, 1], [0.36, 0.1], [0.55, 0], [0.65, 0.8], [0.73, 0.4], [0.84, 0]]);
    tailor(p, u, 0.35 * sin(u, 1, 0.1));
    const k = p.knee(L);
    p.arm(L, { at: [k.x - 0.105, k.y + 0.085, k.z - 0.06], elbow: [0.45, -0.7, -0.7], fingers: [0.1, -0.35, 0.9], palm: [0, -1, -0.35] });
    p.arm(R, { on: BONE.CHEST, at: [0.19, lerp(1.0, 1.17, g) + 0.015 * sin(u, 9) * g, lerp(0.22, 0.30, g)], elbow: [0.6, -1, -0.3], fingers: [-0.2, 0.1 + 0.3 * g, 0.9], palm: [-0.6, lerp(-0.4, 0.7, g), 0] });
  }),
  tailorEat: act(52, 10, (p, u) => {
    const up = keys(u, [[0.08, 0], [0.20, 1], [0.27, 1], [0.38, 0], [0.52, 0], [0.63, 1], [0.70, 1], [0.82, 0]]);
    tailor(p, u, 0.25 * sin(u, 1, 0.3), 0.06 + 0.12 * (1 - up));
    const m = mouth(p), at = mix3([-0.05, 0.27, 0.36], [m[0] - 0.05, m[1] - 0.09, m[2] + 0.10], up);
    p.arm(R, { at: [-at[0], at[1], at[2]], elbow: [0.8, -0.8, -0.2], fingers: [-0.4, lerp(-0.3, 0.75, up), lerp(0.8, -0.35, up)], palm: [-0.5, lerp(-0.6, 0.1, up), -0.7 * up] });
    p.arm(L, { at: [0.11, 0.255, 0.30], elbow: [0.8, -0.6, -0.4], fingers: [-0.7, -0.05, 0.7], palm: [0, 0.6, -0.6] });
  }, [OPEN, FIST]),
  kneesUp: act(20, 14, (p, u) => {
    // arms round the shins, looking out
    p.trunk([0.006 * sin(u), 0.128, 0], [0, -0.05, 0], [0.02, 0.34 + 0.008 * sin(u, 3)], [0.32 * sin(u, 1, 0.2) + 0.1 * sin(u, 2, 0.6), 0.02]);
    p.step(L, [0.10, ANKLE, 0.42], 0.14); p.step(R, [0.09, ANKLE, 0.46], 0.10);
    for (const i of [L, R]) { const k = p.knee(i); p.arm(i, { at: [-0.015 + 0.02 * i, 0.315 - 0.035 * i, k.z + 0.155 - 0.02 * i], elbow: [1, 0.1, -0.35], fingers: [-0.9, -0.3, 0.12], palm: [0.05, -0.1, -1] }); }
  }),
  legsOut: act(20, 14, (p, u) => {
    // leaning back on both hands, ankles crossed
    p.trunk([0, 0.125, 0], [0, -0.42], [0, -0.40 + 0.008 * sin(u, 3)], [0.35 * sin(u, 1, 0.3), 0.02 + 0.03 * sin(u, 2)]);
    p.sole(L, [0.03, 0.068, 0.835], [0.35, 0.90, 0.22], [0.1, -0.1, -1], [0.25, 1, 0.1]);
    p.sole(R, [-0.045, 0.145, 0.80], [0.40, 0.88, 0.28 + 0.06 * sin(u, 4)], [0.1, -0.2, -1], [0.1, 1, 0.1]);
    for (const i of [L, R]) p.arm(i, { at: [0.265, 0.05, -0.385 - 0.03 * i], elbow: [0.1, 0.1, -1], fingers: [0.55, -0.15, -0.8], palm: [0, -1, 0.1] });
  }),
  squat: act(20, 13, (p, u) => { squat(p, u); for (const i of [L, R]) { const k = p.knee(i); p.arm(i, { at: [0.05, k.y - 0.055 + 0.03 * i, k.z + 0.215], elbow: [0.9, -0.5, -0.3], fingers: [-0.45, -0.75, 0.45], palm: [-0.6, 0.1, -0.6] }); } }),
  squatTalk: act(40, 11, (p, u) => {
    const g = keys(u, [[0, 0], [0.1, 1], [0.18, 0.4], [0.27, 1], [0.4, 0], [0.6, 0], [0.7, 0.7], [0.82, 0]]);
    squat(p, u, 0.3 * sin(u, 1, 0.1));
    const k = p.knee(L), r = p.knee(R);
    p.arm(L, { at: [k.x - 0.10, k.y - 0.02, k.z + 0.20], elbow: [0.9, -0.5, -0.3], fingers: [-0.2, -0.85, 0.35], palm: [-0.6, 0.1, -0.6] });
    p.arm(R, { at: [-r.x - 0.03, r.y + lerp(0.0, 0.15, g) + 0.012 * sin(u, 9) * g, r.z + lerp(0.21, 0.18, g)], elbow: [0.9, -0.7, -0.2], fingers: [-0.1, lerp(-0.7, 0.45, g), 0.7], palm: [-0.7, 0.5 * g, -0.2] });
  }),
  kneel: act(20, 14, (p, u) => { kneel(p, u, 0); p.lap(L, 0.46, 0.5); p.lap(R, 0.46, 0.5); }),
  /** hands open before the chest */
  kneelPray: act(20, 16, (p, u) => {
    kneel(p, u, 0, 0.36);
    for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.085, 1.19, 0.275], elbow: [0.6, -1, 0], fingers: [-0.25, 0.65, 0.7], palm: [-0.3, 0.6, -0.75] });
  }),
  /** from sitting on the heels down to the ground and up again */
  bow: act(52, 20, (p, u) => {
    const d = keys(u, [[0.12, 0], [0.24, 1], [0.44, 1], [0.56, 0]]);
    kneel(p, u, d);
    for (const i of [L, R]) {
      const T = BONE.THIGH_L + i * 4, th = p.p[T], k = p.knee(i), s = SIDES[i], up = mix3([0.13, lerp(th.y, k.y, 0.62) + 0.10, lerp(th.z, k.z, 0.62)], [0.20, 0.035, 0.60], d);
      up[1] += 0.10 * Math.sin(PI * d) * (1 - d * 0.4); up[0] += 0 * s;
      p.arm(i, { at: up, elbow: [0.9, lerp(-0.35, 0.45, d), -0.6], fingers: [-0.12, lerp(-0.25, 0, d), 1], palm: [0, -1, -0.15] });
    }
  }),
  lieBack: act(20, 16, (p, u) => {
    const b = 0.006 * sin(u, 4);
    p.trunk([0, 0.118, -0.06], [0, -PI / 2 + 0.05], [0, -PI / 2 + 0.03 + b], [0.16 + 0.05 * sin(u), -PI / 2 + 0.16]);
    p.sole(L, [0.13, 0.065, 0.77], [0.55, 0.80, 0.15], [0, 0, -1], [0.3, 1, 0]);
    p.step(R, [0.12, ANKLE, 0.42], 0.08, 0, 0, [0.1 + 0.05 * sin(u), 1, 0.3]);
    p.arm(L, { on: BONE.CHEST, at: [0.02, 1.13, 0.155], elbow: [1, -0.2, -0.75], fingers: [-0.95, -0.2, -0.15], palm: [0, 0, -1] });
    p.arm(R, { on: BONE.HEAD, at: [0.075, 1.60, -0.115], elbow: [1, 0.35, -0.12], fingers: [-0.9, 0.35, 0], palm: [0, 0, 1] });
  }),
  lieFlat: act(20, 15, (p, u) => {
    const b = 0.006 * sin(u, 4);
    p.trunk([0, 0.118, -0.06], [0, -PI / 2 + 0.05], [0, -PI / 2 + 0.03 + b], [-0.35 + 0.03 * sin(u), -PI / 2 + 0.10]);
    p.sole(L, [0.12, 0.065, 0.775], [0.6, 0.78, 0.15], [0, 0, -1], [0.35, 1, 0]);
    p.sole(R, [0.14, 0.065, 0.77], [0.7, 0.70, 0.15], [0, 0, -1], [0.4, 1, 0]);
    p.arm(L, { at: [0.36, 0.045, 0.03], elbow: [0.7, 0.05, -0.2], fingers: [0.1, -0.05, 1], palm: [-0.3, -1, 0] });
    p.arm(R, { at: [0.40, 0.045, -0.02], elbow: [0.7, 0.05, -0.2], fingers: [0.2, -0.05, 1], palm: [-0.2, -1, 0] });
  }),
  lieFront: act(20, 15, (p, u) => {
    // cheek on folded arms
    const b = 0.006 * sin(u, 4), c = PI / 2 - 0.06;
    p.trunk([0, 0.112, -0.06], [0, PI / 2 - 0.02], [0, c + b], aim([0, c - 0.12]).multiply(qy(1.05)));
    p.sole(L, [0.12, 0.085, -0.938], [0.35, -0.30, -0.9], [0.1, -1, 0.3], [0.1, -1, 0]);
    p.sole(R, [0.10, 0.085, -0.938], [0.25, -0.30, -0.9], [0.1, -1, 0.3], [0.1, -1, 0]);
    p.arm(L, { at: [-0.05, 0.05, 0.60], elbow: [1, 0.1, 0.25], fingers: [-0.95, 0, 0.12], palm: [0, -1, 0] });
    p.arm(R, { at: [-0.02, 0.075, 0.655], elbow: [1, 0.1, 0.25], fingers: [-0.95, 0, 0.12], palm: [0, -1, 0] });
  }),
  lieRead: act(32, 12, (p, u) => {
    // up on both elbows over a book, a foot in the air
    const k = 0.5 + 0.5 * sin(u, 2), a = PI / 2 - 0.02;
    p.trunk([0, 0.112, -0.10], [0, a], [0, 0.93], [0.10 * sin(u), 0.58]);
    p.sole(L, [0.10, lerp(0.38, 0.485, k), lerp(-0.86, -0.71, k)], [0.05, 0.75, -0.6], [0, -0.7, -0.7], [0, -1, 0.1]);
    p.sole(R, [0.09, 0.085, -0.978], [0.2, -0.30, -0.9], [0.1, -1, 0.3], [0.1, -1, 0]);
    for (const i of [L, R]) p.arm(i, { at: [0.085, 0.065, 0.66], elbow: [0.65, -1, -0.45], fingers: [-0.3, 0.05, 0.95], palm: [-0.4, 0.6, 0] });
  }),
  lieSide: act(20, 14, (p, u) => {
    // on the right side, head on a hand: the body lies toward their own left and right
    const b = 0.006 * sin(u, 4);
    p.trunk([0, 0.165, 0], [0.06, 0, 1.50], [0.10, 0.08 + b, 1.02], [0.12 + 0.12 * sin(u), 0.10, 0.72]);
    p.sole(R, [-0.80, 0.075, 0.03], [-0.55, -0.35, 0.75], [-0.8, 0.3, -0.5], [0.1, 0, 1]);
    p.sole(L, [0.70, 0.165, 0.12], [0.55, -0.35, 0.75], [0.8, 0.3, -0.5], [0, 0.35, 1]);
    const h = p.on(BONE.HEAD, [-0.085, 1.60, -0.01]);
    p.arm(R, { at: [-h[0] + 0.05, h[1] - 0.10, h[2] + 0.03], elbow: [0.35, -1, 0.05], fingers: [-0.4, 0.85, -0.25], palm: [-0.85, 0.45, -0.1] });
    p.arm(L, { on: BONE.PELVIS, at: [0.20, 0.93, 0.13], elbow: [0.7, 0.2, 0.9], fingers: [-0.1, -0.95, 0.25], palm: [-1, 0, -0.1] });
  }),
  /** on a sun bed whose back is up: seat 30 cm above the ground */
  recline: act(20, 15, (p, u) => {
    const y = 0.315, b = 0.006 * sin(u, 4);
    p.trunk([0, y + 0.118, 0], [0, -0.86], [0, -0.84 + b], [0.22 * sin(u, 1, 0.3), -0.42]);
    p.sole(L, [0.09, y + 0.062, 0.83], [0.4, 0.88, 0.2], [0, 0, -1], [0.3, 1, 0]);
    p.step(R, [0.10, y + ANKLE, 0.50], 0.08, 0, 0, [0.15, 1, 0.3]);
    p.arm(R, { on: BONE.HEAD, at: [0.080, 1.60, -0.110], elbow: [1, 0.35, -0.12], fingers: [-0.9, 0.35, 0], palm: [0, 0, 1] });
    p.arm(L, { on: BONE.CHEST, at: [0.03, 1.10, 0.155], elbow: [1, -0.2, -0.7], fingers: [-0.9, -0.35, -0.12], palm: [0, 0, -1] });
  }),
  reclineRead: act(20, 15, (p, u) => {
    const y = 0.315;
    p.trunk([0, y + 0.118, 0], [0, -0.86], [0, -0.72 + 0.006 * sin(u, 4)], [0.06 * sin(u, 2), -0.12]);
    p.sole(L, [0.08, y + 0.062, 0.83], [0.4, 0.88, 0.2], [0, 0, -1], [0.3, 1, 0]);
    p.step(R, [0.10, y + ANKLE, 0.46], 0.08, 0, 0, [0.12, 1, 0.3]);
    for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.115, 1.17, 0.30], elbow: [0.6, -1, -0.2], fingers: [-0.35, 0.75, 0.55], palm: [-0.35, 0.45, -0.8] });
  }),
} satisfies Record<string, ActDef>;

function tailor(p: Pose, u: number, look = 0.25 * sin(u, 1, 0.2) + 0.08 * sin(u, 2, 0.5), down = 0.04): void {
  const b = 0.007 * sin(u, 3);
  p.trunk([0.008 * sin(u), 0.128, 0], [0, 0.0], [0.03 * sin(u, 1, 0.3), 0.16 + b, 0.015 * sin(u)], [look, down]);
  p.sole(L, [-0.055, 0.062, 0.235], [-0.92, -0.12, 0.35], [0.15, -0.35, 0.9], [1, 0.62, 0.95]);
  p.sole(R, [-0.03, 0.068, 0.375], [-0.92, -0.12, 0.35], [0.15, -0.35, 0.9], [1, 0.62, 0.95]);
}

/** Down on flat feet, the seat just off the heels. */
function squat(p: Pose, u: number, look = 0.3 * sin(u, 1, 0.2), pitch = 0.86, head = 0.08): void {
  const b = 0.007 * sin(u, 3), w = 0.01 * sin(u);
  p.trunk([w, 0.285, -0.185], [0, 0.50], [0.02, pitch + b], [look, head]);
  p.step(L, [0.155, ANKLE, 0.02], 0.38, 0, 0, [0.42, 0.75, 1]); p.step(R, [0.145, ANKLE, -0.01], 0.34, 0, 0, [0.38, 0.75, 1]);
}

/** On the knees, sitting on the heels; `down` bends to put the forehead on the ground. */
function kneel(p: Pose, u: number, down: number, head = 0.12): void {
  const b = 0.006 * sin(u, 4) * (1 - down), arch = Math.sin(PI * down);
  p.trunk([0.004 * sin(u), lerp(0.262, 0.415, down) + 0.05 * arch, lerp(-0.13, -0.02, down)], [0, lerp(0.02, 1.50, down)], [0, lerp(0.05, 2.22, down) + b], [0, lerp(head, 2.42, down)]);
  for (const i of [L, R]) p.sole(i, [0.062, 0.058, -0.155], [-0.12, -0.12, -1], [0, -1, 0.12], [0.18, 0.16, 1]);
}

// ------------------------------------------------------------------------------------------------ work

interface Tool { /** its handle's end and its head, metres */ butt: P3; head: P3 }
const between = (t: Tool, d: number): P3 => { const a = v3(t.butt), b = v3(t.head).sub(a).normalize(); a.addScaledVector(b, d); return [a.x, a.y, a.z]; };
const axisOf = (t: Tool): P3 => [t.head[0] - t.butt[0], t.head[1] - t.butt[1], t.head[2] - t.butt[2]];
/** Both hands on a long tool: the right by its end, the left `span` further down. */
function handle(p: Pose, t: Tool, span: number, first = 0.10): void {
  const a = axisOf(t);
  p.grip(R, between(t, first), a, [0.2, -0.7, 0.6], [0.8, -0.5, -0.7]);
  p.grip(L, between(t, first + span), a, [-0.4, 0.6, 0.3], [0.8, -0.8, -0.2]);
}
const mixTool = (a: Tool, b: Tool, t: number): Tool => ({ butt: mix3(a.butt, b.butt, t), head: mix3(a.head, b.head, t) });

/** The stance of standing work: left foot ahead, knees soft. */
function braced(p: Pose, hip: P3, hips: Turn, chest: Turn, head: Turn, ahead = 0.24): void {
  p.trunk([hip[0], PELVIS_Y + hip[1], hip[2]], hips, chest, head);
  p.step(L, [0.14, ANKLE, ahead], 0.15); p.step(R, [0.14, ANKLE, -0.16], 0.45);
}

const WORK = {
  /** squatting, hands busy at the ground */
  weed: act(40, 6, (p, u) => {
    const g = keys(u, [[0, 0], [0.12, 1], [0.24, 0.2], [0.36, 1], [0.5, 0], [0.62, 1], [0.76, 0.2], [0.88, 1]]), x = 0.07 * sin(u, 1);
    squat(p, u, x * 1.5, 1.12, 0.75);
    p.arm(R, { at: [0.02 - x, 0.13 - 0.045 * g, 0.42 + 0.05 * sin(u, 2)], elbow: [0.9, 0.15, -0.6], fingers: [-0.25, -0.75, 0.55], palm: [-0.6, -0.3, -0.5] });
    p.arm(L, { at: [0.10 + x, 0.11 + 0.03 * g, 0.44], elbow: [0.9, 0.15, -0.6], fingers: [-0.4, -0.7, 0.45], palm: [-0.6, -0.3, -0.5] });
  }),
  /** bent double over a crop, one hand holding a bunch */
  stoop: act(40, 5, (p, u) => {
    const g = keys(u, [[0, 0], [0.18, 1], [0.32, 1], [0.5, 0], [0.68, 1], [0.82, 1]]), side = sin(u, 1);
    p.trunk([0.02 * side, 0.735, -0.22], [0.03 * side, 1.02], [0.08 * side, 1.86 + 0.07 * g], [0.1 * side, 1.25]);
    p.step(L, [0.15, ANKLE, 0.10], 0.22); p.step(R, [0.15, ANKLE, -0.10], 0.26);
    p.arm(R, { at: [0.04 - 0.09 * side, lerp(0.27, 0.18, g), 0.36 + 0.03 * g], elbow: [1, 0.1, -0.5], fingers: [-0.15, -0.95, 0.2], palm: [-0.5, 0, -0.8] });
    p.arm(L, { at: [0.13, 0.36, 0.30], elbow: [1, 0, -0.5], fingers: [-0.45, -0.75, 0.3], palm: [-0.6, 0.3, -0.6] });
  }, [FIST, OPEN]),
  hoe: act(40, 2.8, (p, u) => {
    // up easily, down hard, then drawn back
    const up = keys(u, [[0, 0], [0.10, 0], [0.48, 1], [0.56, 1], [0.72, 0]]), pull = keys(u, [[0, 0], [0.14, 1], [0.40, 0], [0.72, 0]]);
    braced(p, [0, -0.055 + 0.02 * up, lerp(0.03, -0.02, up)], [-0.08, lerp(0.34, 0.10, up)], [-0.16, lerp(0.90, 0.10, up)], [0, lerp(0.62, 0.20, up)]);
    handle(p, mixTool({ butt: [-0.13, 1.00, lerp(0.16, 0.08, pull)], head: [0.03, 0.03, lerp(1.08, 0.88, pull)] }, { butt: [-0.12, 1.15, 0.16], head: [0.02, 2.12, 0.96] }, up), 0.36, 0.08);
  }, [FIST, FIST]),
  dig: act(52, 5, (p, u) => {
    // step on it, lean back on it, lift, throw it left
    const down = keys(u, [[0.02, 0], [0.10, 0.4], [0.22, 1], [0.32, 1], [0.42, 0.6], [0.55, 0], [0.98, 0]]), lift = keys(u, [[0.36, 0], [0.54, 1], [0.66, 1], [0.86, 0]]), toss = keys(u, [[0.50, 0], [0.64, 1], [0.72, 1], [0.88, 0]]), foot = keys(u, [[0.04, 0], [0.11, 1], [0.24, 1], [0.34, 0]]);
    p.trunk([0.03 * foot, PELVIS_Y - 0.06 - 0.05 * lift * (1 - toss), 0.0], [0.45 * toss, 0.30 + 0.20 * Math.max(down, lift) * (1 - toss)], [0.95 * toss - 0.08, lerp(0.62, 1.02, Math.max(down, lift * 0.6)) * (1 - 0.35 * toss)], [0.75 * toss, 0.55 - 0.15 * toss]);
    p.step(L, [0.14, ANKLE, -0.05], 0.3);
    p.step(R, mix3([0.13, ANKLE, 0.06], [0.02, 0.30 - 0.16 * down, 0.38], foot), 0.12, 0.1 * foot);
    const dig: Tool = { butt: [-0.02, lerp(1.10, 0.92, down), lerp(0.30, 0.16, keys(u, [[0.22, 0], [0.34, 1], [0.5, 0]]))], head: [0.0, lerp(0.10, -0.13, down), 0.44] };
    const held: Tool = { butt: [-0.16, 0.86, 0.16], head: [0.10, 0.52, 0.98] }, thrown: Tool = { butt: [-0.02, 0.98, 0.30], head: [0.92, 0.72, 0.55] };
    const t = mixTool(mixTool(dig, held, lift), thrown, toss * lift), a = axisOf(t);
    p.grip(R, between(t, 0.03), a, [0.2, -0.9, 0.2], [0.8, -0.4, -0.7]);
    p.grip(L, between(t, 0.31), a, [-0.4, 0.6, 0.3], [0.8, -0.8, -0.2]);
  }, [FIST, FIST]),
  sweep: act(40, 2.4, (p, u) => {
    const x = sin(u), lift = Math.max(0, sin(u, 1, 0.25)) * 0.05;
    braced(p, [0.015 * x, -0.03, 0], [0.12 * x, 0.16], [0.30 * x, 0.42], [0.22 * x, 0.58], 0.16);
    handle(p, { butt: [-0.12 + 0.05 * x, 1.24, 0.24], head: [0.05 + 0.40 * x, 0.05 + lift, 0.92 - 0.06 * x * x] }, 0.34, 0.08);
  }, [FIST, FIST]),
  /** behind a stall: handing things over, taking money, waiting */
  sell: act(44, 13, (p, u) => {
    const g = keys(u, [[0.05, 0], [0.13, 1], [0.21, 1], [0.31, 0]]), t = keys(u, [[0.40, 0], [0.47, 1], [0.53, 0.5], [0.60, 1], [0.70, 0]]);
    p.trunk([0.02 * sin(u), PELVIS_Y - 0.008, 0], [0, 0.05 + 0.10 * g], [-0.12 * g, 0.10 + 0.24 * g + 0.006 * sin(u, 4)], [0.25 * sin(u, 1, 0.4), 0.10 + 0.05 * t]);
    p.step(L, [0.12, ANKLE, 0.03], 0.16); p.step(R, [0.12, ANKLE, -0.02], 0.2);
    const r = mix3([0.20, 0.99, 0.30], [0.10, 1.10, 0.52], g), q = mix3(r, [0.20, 1.18, 0.32], t);
    p.arm(R, { at: [q[0], q[1] + 0.012 * sin(u, 8) * t, q[2]], elbow: [0.6, -1, -0.4], fingers: [-0.2, lerp(-0.1, 0.3, Math.max(g, t)), 0.9], palm: [-0.4 * t, lerp(-1, 0.9, Math.max(g, t)), 0] });
    p.arm(L, { at: [0.22, 1.0, 0.31], elbow: [0.7, -0.6, -0.6], fingers: [-0.3, -0.12, 0.9], palm: [0, -1, 0] });
  }),
  /** over pots on a fire: round and round in one, a look into the next, and a ladleful out */
  cook: act(40, 8, (p, u) => {
    const lift = keys(u, [[0.56, 0], [0.66, 1], [0.76, 1], [0.88, 0]]), w = u * 7 * 2 * PI, stir = 1 - lift;
    p.trunk([0.02 * sin(u), PELVIS_Y - 0.02, -0.03], [0, 0.10], [-0.10 + 0.25 * lift, 0.32 - 0.08 * lift], [0.25 * lift, 0.42 - 0.12 * lift]);
    p.step(L, [0.13, ANKLE, 0.03], 0.16); p.step(R, [0.13, ANKLE, -0.05], 0.24);
    p.arm(R, { at: [0.12 + 0.045 * Math.cos(w) * stir - 0.22 * lift, 1.07 + 0.10 * lift, 0.44 + 0.045 * Math.sin(w) * stir], elbow: [0.75, -0.8, -0.4], fingers: [-0.45, -0.25, 0.85], palm: [-0.5, -0.8, 0.1] });
    p.arm(L, { at: mix3([0.24, 0.99, 0.34], [0.10, 1.08, 0.46], lift), elbow: [0.7, -0.7, -0.5], fingers: [-0.35, -0.1, 0.9], palm: mix3([0, -1, 0], [-0.3, 0.9, 0], lift) });
  }, [OPEN, FIST]),
  /** in front of a stall: leaning in, picking something up, looking at it */
  browse: act(52, 14, (p, u) => {
    const in_ = keys(u, [[0, 0], [0.12, 1], [0.50, 0.9], [0.62, 0.25], [0.86, 0.2], [0.97, 0]]), g = keys(u, [[0.10, 0], [0.20, 1], [0.26, 0.8], [0.34, 1], [0.44, 1], [0.56, 0]]), up = keys(u, [[0.44, 0], [0.56, 1], [0.80, 1], [0.92, 0]]);
    p.trunk([0.015 * sin(u), PELVIS_Y - 0.012 - 0.02 * in_, -0.03 - 0.07 * in_], [0, 0.05 + 0.24 * in_], [0.06 * sin(u, 1), 0.08 + 0.40 * in_], [0.22 * sin(u, 2) * (1 - up), 0.32 + 0.30 * in_]);
    p.step(L, [0.11, ANKLE, 0.05], 0.14); p.step(R, [0.12, ANKLE, -0.05], 0.22);
    const at = mix3(mix3([0.21, 0.90, 0.14], [0.08 + 0.06 * sin(u, 3), 1.0, 0.50], g), [0.10, 1.13, 0.33], up);
    p.arm(R, { at, elbow: [0.65, -1, -0.4], fingers: [-0.25, lerp(lerp(-0.7, -0.3, g), 0.35, up), 0.85], palm: [-0.4, lerp(-0.6, 0.6, up), -0.2] });
    p.loose(L, 0.06 + 0.35 * in_, 0.35, 0.12);
  }),
} satisfies Record<string, ActDef>;

// ------------------------------------------------------------------------------------------------ standing

/** Standing with the weight on one leg: lean 1 is all on the left. */
function stand(p: Pose, u: number, lean: number, o: { chest?: Turn; head?: Turn; hips?: Turn; low?: number; wide?: number } = {}): void {
  const l = lean + 0.08 * sin(u, 1, 0.1), roll = 0.055 * l, wide = o.wide ?? (p.female ? 0.075 : 0.095), c = o.chest ?? [0, 0.012], h = o.hips ?? [0, 0.025];
  // as high as the leg that carries it lets the hip be
  const foot = (i: number) => { const free = clamp(-SIDES[i] * l); return [wide + 0.03 * free, 0.055 * free - 0.012 * (1 - free)] as const; }, on = foot(l < 0 ? 1 : 0), off = on[0] - HIP_X - 0.045 * Math.abs(l) * 1;
  p.trunk([0.045 * l, ANKLE + Math.sqrt((THIGH + SHIN) ** 2 * 0.995 - off * off - on[1] * on[1]) + PELVIS_Y - HIP_Y - 0.001 * Math.abs(l) - (o.low ?? 0), 0], [h[0] - 0.05 * l, h[1], roll], [c[0], c[1] + 0.006 * sin(u, 4), (c[2] ?? 0) - 0.35 * roll], o.head ?? [0.2 * sin(u, 1, 0.2) + 0.1 * sin(u, 2, 0.1), 0.03]);
  for (const i of [L, R]) { const q = foot(i); p.step(i, [q[0], ANKLE, q[1]], 0.12 + 0.16 * clamp(-SIDES[i] * l)); }
}
const ready = (p: Pose, u: number, o: { low?: number; chest?: number; hop?: number; yaw?: number } = {}): void => {
  const h = Math.max(0, sin(u, 2)) * (o.hop ?? 0), low = o.low ?? 0.10;
  p.trunk([0.012 * sin(u), PELVIS_Y - low + h, -0.05], [o.yaw ?? 0, 0.24], [(o.yaw ?? 0) * 1.4, o.chest ?? 0.42], [0, 0.04]);
  p.step(L, [0.23, ANKLE + 0.02 + h, 0.02], 0.25, 0.14, -0.14); p.step(R, [0.23, ANKLE + 0.02 + h, -0.02], 0.25, 0.14, -0.14);
};

const palms = (p: Pose, y: number, z: number): void => { for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.022, y, z], elbow: [0.9, -0.8, 0.05], fingers: [-0.03, 0.95, 0.28], palm: [-1, 0, 0] }); };

/** Hips and shoulders back on a wall behind them, the left foot out before it and the right one up on it, or down too. */
function against(p: Pose, u: number, look: number, bent = 0, down = false): void {
  p.trunk([0.006 * sin(u), PELVIS_Y - 0.035, -0.07], [0, -0.07], [0, -0.05 + 0.006 * sin(u, 3)], [look * sin(u, 1, 0.2), 0.04 + bent]);
  p.step(L, [0.085, ANKLE, 0.13], 0.18);
  if (down) p.step(R, [0.10, ANKLE, 0.19], 0.24); else p.sole(R, [0.095, 0.38, -0.18], [0.06, -1, -0.04], [0, 0, 1], [0.18, 0.2, 1]);
}

/** Standing on a slope that climbs so much to their left and ahead: a foot on each height, the knee over the higher one bent. */
function footing(p: Pose, u: number, side: number, ahead: number): void {
  const F: P3[] = [[0.12, 0, 0.09], [0.12, 0, -0.07]], y = F.map((f, i) => side * SIDES[i] * f[0] + ahead * f[2]), low = Math.min(...y), lean = 0.02 * sin(u);
  p.trunk([lean + (y[0] < y[1] ? 0.03 : -0.03), PELVIS_Y + low - 0.006, 0.01], [0, 0.03 + ahead * 0.2, 0], [0.03 * sin(u, 1, 0.2), 0.02 + ahead * 0.25 + 0.006 * sin(u, 2)], [0.24 * sin(u, 1, 0.3) + 0.1 * sin(u, 2), 0.03]);
  for (const i of [L, R]) p.sole(i, [F[i][0], ANKLE + y[i], F[i][2]], [0.16, 0, 1], [-side * SIDES[i], 1, -ahead], [0.12, 0.35, 1]);
  p.arm(L, { on: BONE.PELVIS, at: [0.205, 1.045, -0.035], elbow: [1, 0.1, -0.7], fingers: [-0.12, -0.42, 0.9], palm: [-1, -0.15, -0.1] });
  p.loose(R);
}

const rodAt = (dip: number, swing = 0): Tool => ({ butt: [-0.17, 0.99, 0.02], head: [0.02 + swing, 1.13 + dip, 0.52] });

const STAND = {
  // where the ground climbs a quarter of a metre in one: ahead of them, behind them, to their left, to their right
  slopeUp: act(10, 15, (p, u) => footing(p, u, 0, 0.25)),
  slopeDown: act(10, 15, (p, u) => footing(p, u, 0, -0.25)),
  slopeL: act(10, 15, (p, u) => footing(p, u, 0.25, 0)),
  slopeR: act(10, 15, (p, u) => footing(p, u, -0.25, 0)),
  fish: act(40, 16, (p, u) => {
    // the rod in the right hand, its end under the forearm, the left on the reel; now and then lifted a little
    const tug = keys(u, [[0.42, 0], [0.47, 1], [0.52, 0.2], [0.56, 0.9], [0.64, 0]]), wind = keys(u, [[0.55, 0], [0.60, 1], [0.84, 1], [0.90, 0]]);
    stand(p, u, 0.5, { chest: [0.08, 0.02 - 0.05 * tug], head: [0.06 * sin(u), 0.10], wide: 0.13 });
    const t = rodAt(0.06 * sin(u, 1) + 0.22 * tug), a = axisOf(t), r = between(t, 0.22);
    p.grip(R, r, a, [0.2, 0.9, 0.0], [0.45, -1, -0.5]);
    const w = u * 17 * 2 * PI, c = between(t, 0.33);
    p.arm(L, { at: [c[0] + 0.105 + 0.02 * Math.cos(w) * wind, c[1] - 0.045 + 0.03 * Math.sin(w) * wind, c[2] - 0.035 + 0.03 * Math.cos(w) * wind], elbow: [0.6, -1, -0.4], fingers: [-0.85, 0.1, 0.45], palm: [-0.2, 0.55, -0.6] });
  }, [FIST, FIST]),
  /** once: back over the shoulder and out */
  cast: act(40, 3, (p, u) => {
    const back = keys(u, [[0.05, 0], [0.34, 1], [0.44, 1], [0.54, -0.25], [0.68, -0.1], [0.95, 0]]), b = Math.max(0, back), f = Math.max(0, -back);
    p.trunk([0.03 - 0.03 * b, PELVIS_Y - 0.02, -0.05 * b + 0.10 * f], [-0.30 * b, 0.05 - 0.05 * b + 0.2 * f], [-0.75 * b + 0.3 * f, 0.04 - 0.10 * b + 0.5 * f], [-0.15 * b, 0.02]);
    p.step(L, [0.12, ANKLE, 0.20], 0.1); p.step(R, [0.13, ANKLE + 0.03 * f, -0.14], 0.4, 0.3 * f, -0.3 * f);
    const t = back >= 0 ? mixTool(rodAt(0), { butt: [-0.24, 1.36, 0.10], head: [-0.42, 1.62, -0.30] }, b) : mixTool(rodAt(0), { butt: [-0.10, 1.28, 0.32], head: [-0.03, 1.44, 0.80] }, Math.min(1, f * 4)), a = axisOf(t), r = between(t, 0.22);
    p.grip(R, r, a, mix3([0.2, 0.9, 0], [0.5, 0.6, 0.6], b), [0.6, -0.8, -0.3]);
    p.arm(L, { on: BONE.CHEST, at: [0.12 - 0.06 * b, 1.13 + 0.1 * b, 0.27], elbow: [0.6, -1, -0.4], fingers: [-0.7, 0.3, 0.45], palm: [-0.4, 0.3, -0.6] });
  }, [FIST, FIST]),
  point: act(32, 9, (p, u) => {
    const g = keys(u, [[0.05, 0], [0.16, 1], [0.52, 1], [0.66, 0]]);
    stand(p, u, -0.6, { chest: [-0.12 * g, 0.0], head: [keys(u, [[0.05, 0], [0.16, -0.22], [0.30, -0.22], [0.36, 0.5], [0.46, 0.5], [0.54, -0.2], [0.70, 0]]), 0.0] });
    const a = p.on(BONE.CHEST, [-0.345, 1.465, 0.51]), r = mix3([0.26, 0.90, 0.06], [-a[0], a[1] + 0.01 * sin(u, 5), a[2]], g);
    p.arm(R, { at: r, elbow: [0.6, -0.9, -0.3], fingers: [lerp(0, 0.38, g), lerp(-1, 0.07, g), lerp(0.1, 0.92, g)], palm: [lerp(-1, -0.6, g), -0.6 * g, 0] });
    p.loose(L);
  }),
  /** a hand against the sun */
  shade: act(20, 14, (p, u) => {
    stand(p, u, 0.7, { head: [0.45 * sin(u) + 0.12 * sin(u, 2, 0.2), 0.0] });
    p.arm(R, { on: BONE.HEAD, at: [0.135, 1.665, 0.095], elbow: [1, -0.55, 0.35], fingers: [-0.93, 0.18, 0.12], palm: [0.0, -0.85, -0.45] });
    p.arm(L, { on: BONE.PELVIS, at: [0.205, 1.045, -0.035], elbow: [1, 0.1, -0.7], fingers: [-0.12, -0.42, 0.9], palm: [-1, -0.15, -0.1] });
  }),
  /** forearms on a rail 1.05 m up */
  rail: act(20, 14, (p, u) => {
    p.trunk([0.03 * sin(u), PELVIS_Y - 0.02, -0.12], [0, 0.22, 0.05], [0, 0.42 + 0.006 * sin(u, 4)], [0.4 * sin(u, 1, 0.3) + 0.1 * sin(u, 2), 0.05]);
    p.step(L, [0.08, ANKLE, 0.02], 0.12); p.step(R, [0.10, ANKLE + 0.045, -0.22], 0.05, 0.45, -0.45);
    p.arm(L, { at: [-0.10, 1.10, 0.36], elbow: [0.9, -0.5, 0.1], fingers: [-0.95, -0.12, 0.25], palm: [0, -1, 0] });
    p.arm(R, { at: [-0.05, 1.125, 0.40], elbow: [0.9, -0.5, 0.1], fingers: [-0.95, -0.12, 0.25], palm: [0, -1, 0] });
  }),
  /** on a running board, the left hand round an upright rail; the car sways them */
  pole: act(12, 6, (p, u) => {
    const sway = 0.022 * Math.cos(u * Math.PI * 2);
    p.trunk([0.02 + sway, PELVIS_Y - 0.012, -0.035], [0, 0.02], [0.10, -sway], [-0.05 + 8 * sway, 0.02]);
    p.step(L, [0.12, ANKLE, 0.05], 0.16); p.step(R, [0.12, ANKLE, -0.06], 0.16);
    p.arm(L, { at: [0.335, 1.36, 0.245], elbow: [0.8, -0.9, -0.2], fingers: [-0.8, 0.12, 0.55], palm: [-0.45, 0, 0.9] });
    p.loose(R);
  }, [FIST, OPEN]),
  /** back against a wall, a hand's breadth and a half behind them, the sole of one shoe on it */
  lean: act(12, 13, (p, u) => {
    against(p, u, 0.3);
    for (const i of [L, R]) p.arm(i, { at: [0.035, i ? 0.955 : 0.985, 0.13], elbow: [1, -0.5, -0.3], fingers: [-0.75, -0.65, 0.1], palm: [-0.2, 0.1, -1] });
  }),
  leanRest: act(12, 15, (p, u) => {
    against(p, u, 0.45, 0, true);
    for (const i of [L, R]) p.arm(i, { at: [0.035, i ? 0.955 : 0.985, 0.13], elbow: [1, -0.5, -0.3], fingers: [-0.75, -0.65, 0.1], palm: [-0.2, 0.1, -1] });
  }),
  leanPhone: act(12, 13, (p, u) => {
    against(p, u, 0.05, 0.42);
    p.arm(R, { at: [0.045 + 0.003 * sin(u, 3), 1.17, 0.25], elbow: [0.9, -0.9, -0.1], fingers: [-0.05, 1, 0.75], palm: [0, 0.7, -1] });
    p.arm(L, { on: BONE.PELVIS, at: [0.205, 0.93, 0.0], elbow: [1, -0.1, -0.5], fingers: [-0.1, -0.9, 0.3], palm: [-1, -0.15, -0.1] });
  }, [OPEN, PHONE]),
  /** the same in company: turned to who stands beside them */
  leanTalk: act(20, 9, (p, u) => {
    against(p, u, 0.5);
    p.loose(L);
    p.arm(R, { on: BONE.CHEST, at: [0.20 + 0.03 * sin(u, 2), 1.13 + 0.03 * sin(u, 3), 0.27], elbow: [0.8, -1, -0.4], fingers: [-0.35, 0.25 + 0.15 * sin(u, 3), 0.9], palm: [-0.6, 0.6, 0.1] });
  }),
  wave: act(32, 5, (p, u) => {
    const g = keys(u, [[0.02, 0], [0.16, 1], [0.74, 1], [0.90, 0]]), w = sin(u, 5) * g;
    stand(p, u, 0.5, { chest: [0, -0.01, -0.05 * g], head: [0, -0.03, 0.03 * w] });
    p.arm(R, { at: mix3([0.27, 0.90, 0.05], [0.36 + 0.09 * w, 1.80 - 0.02 * Math.abs(w), 0.10], g), elbow: [0.9, -0.8, -0.1], fingers: [lerp(0, 0.05 + 0.45 * w, g), lerp(-1, 1, smooth(0.35, 0.75, g)), 0.1 + 0.8 * g * (1 - g) * 4 * 0.5], palm: [lerp(-1, 0, g), 0, g] });
    p.loose(L);
  }),
  /** a phone held up over the heads of those in front, in both hands; now and then brought down to see what came of it */
  photoHigh: act(48, 17, (p, u) => {
    const g = keys(u, [[0.03, 0], [0.12, 1], [0.80, 1], [0.92, 0]]), w = sin(u, 3) * 0.012;
    stand(p, u, 0.25, { chest: [0, -0.05 * g], head: [0.05 * sin(u, 2), lerp(0.36, -0.20, g)] });
    p.arm(R, { at: mix3([0.075, 1.18, 0.27], [0.055 + w, 1.79 + w, 0.27], g), elbow: [0.9, -0.9, -0.1], fingers: [-0.05, 1, lerp(0.75, 0.12, g)], palm: [0, lerp(0.7, 0, g), -1] });
    p.arm(L, { at: mix3([0.15, 1.06, 0.20], [0.085 - w, 1.81 + w, 0.275], g), elbow: [0.9, -0.9, -0.1], fingers: [-0.35, 0.9, lerp(0.6, 0.12, g)], palm: [-0.5, 0, -0.8] });
  }, [OPEN, PHONE]),
  dance: act(40, 4, (p, u) => {
    const x = sin(u, 1), b = Math.abs(sin(u, 2)), t = sin(u, 1, 0.12);
    p.trunk([0.075 * x, PELVIS_Y - 0.035 - 0.035 * b, 0], [0.16 * t, 0.03, 0.10 * x], [-0.22 * t, 0.06, -0.09 * x], [0.12 * t, 0.06 + 0.05 * sin(u, 4), -0.05 * x]);
    SIDES.forEach((s, i) => { const free = clamp(-s * x), l = 0.05 * Math.max(0, sin(u, 1, i ? 0 : 0.5)); p.step(i, [0.13, ANKLE + l, 0.03], 0.22, 0.30 * free, -0.30 * free); });
    for (const i of [L, R]) { const q = sin(u, 2, i * 0.5); p.arm(i, { on: BONE.CHEST, at: [0.23 + 0.04 * q, 1.17 + 0.07 * q, 0.27 + 0.05 * sin(u, 1, i * 0.5)], elbow: [0.45, -1, -0.5], fingers: [-0.15, 0.40 + 0.2 * q, 0.85], palm: [-0.7, -0.3, 0] }); }
  }),
  danceUp: act(40, 4, (p, u) => {
    const x = sin(u, 2), t = sin(u, 1);
    p.trunk([0.06 * x, PELVIS_Y - 0.03 - 0.03 * Math.abs(sin(u, 4)), 0], [0.30 * t, 0.02, 0.09 * x], [0.15 * t, 0.0, -0.08 * x], [0.2 * t, -0.08, -0.06 * x]);
    SIDES.forEach((s, i) => { const free = clamp(-s * x); p.step(i, [0.11, ANKLE + 0.03 * free, 0.02], 0.2, 0.28 * free, -0.28 * free); });
    for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.33 + 0.07 * sin(u, 2, i * 0.3), 1.72 + 0.05 * sin(u, 4, i * 0.25), 0.08], elbow: [1, -0.5, 0], fingers: [-0.2 + 0.3 * sin(u, 2), 1, 0.15], palm: [-0.7, 0, 0.6] });
  }),
  /** palms together */
  pray: act(20, 16, (p, u) => { stand(p, u, 0.15, { chest: [0, 0.03], head: [0, 0.38 + 0.02 * sin(u, 2)] }); palms(p, 1.235, 0.20); }),
  /** open hands, looking down into them */
  prayOpen: act(20, 16, (p, u) => { stand(p, u, 0.1, { chest: [0, 0.01], head: [0, 0.30 + 0.02 * sin(u, 2)] }); for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.085, 1.21, 0.27], elbow: [0.6, -1, 0], fingers: [-0.25, 0.62, 0.7], palm: [-0.25, 0.7, -0.7] }); }),
  /** a grown-up with a child at their right */
  standHold: act(20, 13, (p, u) => {
    stand(p, u, 0.55, { chest: [0, 0.02, 0.02], head: [-0.30 + 0.35 * sin(u, 1, 0.2), 0.10 + 0.06 * sin(u, 1, 0.7)] });
    p.arm(R, { at: [0.30, 0.875 + 0.008 * sin(u, 2), 0.05], elbow: [0.2, -0.3, -1], fingers: [0.25, -0.95, 0.12], palm: [-0.7, -0.15, -0.6] });
    p.loose(L);
  }),
  /** and the child */
  standHeld: act(20, 9, (p, u) => {
    stand(p, u, 0.4 * sin(u), { chest: [0.05, 0, -0.03], head: [0.35 * sin(u, 1, 0.3) + 0.1, -0.12 + 0.1 * sin(u, 2)] });
    p.arm(L, { at: [0.40, 1.30, 0.07], elbow: [0.35, -1, -0.45], fingers: [0.35, 0.93, 0.05], palm: [-0.6, 0.2, 0.7] });
    p.loose(R, 0.03 + 0.05 * sin(u), 0.3, 0.14);
  }),
  guard: act(20, 16, (p, u) => {
    p.trunk([0, PELVIS_Y - 0.004, 0], [0, 0.0], [0, -0.03 + 0.005 * sin(u, 4)], [0.03 * sin(u), 0.0]);
    p.step(L, [0.045, ANKLE, 0], 0.35); p.step(R, [0.045, ANKLE, 0], 0.35);
    p.loose(L, 0, 0.06, 0.09); p.loose(R, 0, 0.06, 0.09);
  }),
  guitar: act(40, 4, (p, u) => {
    // the neck to their left; the right hand goes over the strings
    const s = sin(u, 4), b = Math.abs(sin(u, 2));
    stand(p, u, 0.4 + 0.15 * sin(u, 2), { low: 0.008 * b, chest: [0.05, 0.05], head: [0.30 + 0.10 * sin(u, 1), 0.20 + 0.05 * sin(u, 4)] });
    p.arm(R, { on: BONE.CHEST, at: [0.115, 1.115 + 0.035 * s, 0.215], elbow: [1, -0.35, -0.15], fingers: [-0.85, -0.45 + 0.1 * s, 0.05], palm: [0, 0.1, -1] });
    const k = keys(u, [[0, 0], [0.22, 0], [0.27, 1], [0.47, 1], [0.52, 0.4], [0.72, 0.4], [0.77, 1.3], [0.95, 1.3]]);
    p.arm(L, { on: BONE.CHEST, at: [0.37 - 0.05 * k, 1.235 - 0.012 * k, 0.215], elbow: [0.5, -1, 0], fingers: [-0.15, 0.75, 0.55], palm: [-0.2, 0.55, -0.8] });
  }, [OPEN, OPEN]),
  /** slow, from foot to foot, as one does in a park in the morning */
  taichi: act(32, 18, (p, u) => {
    const x = keys(u, [[0, -1], [0.10, -1], [0.45, 1], [0.60, 1], [0.95, -1]]), t = keys(u, [[0.05, -1], [0.50, 1], [0.55, 1]]), a = 0.5 + 0.5 * t;
    p.trunk([0.17 * x, PELVIS_Y - 0.165 - 0.02 * (1 - x * x), 0], [0.42 * t, 0.02], [0.72 * t, 0.03], [0.85 * t, 0.02]);
    p.step(L, [0.31, ANKLE, 0], 0.45); p.step(R, [0.31, ANKLE, 0], 0.45);
    p.arm(L, { on: BONE.CHEST, at: [lerp(-0.06, 0.18, a), lerp(1.06, 1.38, a), lerp(0.28, 0.42, a)], elbow: [0.9, -0.8, 0.1], fingers: [lerp(-0.9, -0.2, a), lerp(0.05, 0.9, a), 0.4], palm: [lerp(0, -0.1, a), lerp(1, 0.2, a), lerp(-0.2, 1, a)] });
    p.arm(R, { on: BONE.CHEST, at: [lerp(0.18, -0.06, a), lerp(1.38, 1.06, a), lerp(0.42, 0.28, a)], elbow: [0.9, -0.8, 0.1], fingers: [lerp(-0.2, -0.9, a), lerp(0.9, 0.05, a), 0.4], palm: [lerp(-0.1, 0, a), lerp(0.2, 1, a), lerp(1, -0.2, a)] });
  }),
  stretch: act(36, 14, (p, u) => {
    const up = keys(u, [[0, 0], [0.14, 1], [0.78, 1], [0.94, 0]]), s = keys(u, [[0.16, 0], [0.30, 1], [0.38, 1], [0.54, -1], [0.62, -1], [0.76, 0]]);
    p.trunk([-0.05 * s, PELVIS_Y - 0.02, 0], [0, 0.02, 0.06 * s], [0, 0.0, 0.42 * s], [0, -0.05, 0.40 * s]);
    p.step(L, [0.21, ANKLE, 0], 0.2); p.step(R, [0.21, ANKLE, 0], 0.2);
    for (const i of [L, R]) {
      const a = p.on(BONE.CHEST, [SIDES[i] * 0.045, 1.955, 0.02]);
      p.arm(i, { at: mix3([0.27, 0.90, 0.04], [a[0] * SIDES[i] + 0.42 * Math.sin(PI * up), a[1], a[2]], up), elbow: [1, -0.2, -0.25], fingers: [lerp(0, -0.6, up), lerp(-1, 0.8, smooth(0.3, 0.7, up)), 0.6 * Math.sin(PI * up)], palm: [-1, 0, 0.1] });
    }
  }),
} satisfies Record<string, ActDef>;

// ------------------------------------------------------------------------------------------------ play

const PLAY = {
  /** on their toes, waiting for it */
  ready: act(20, 1.8, (p, u) => { ready(p, u, { hop: 0.018 }); for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.21, 1.10 + 0.012 * sin(u, 2), 0.29], elbow: [0.9, -0.8, -0.5], fingers: [-0.2, 0.25, 0.95], palm: [-0.8, 0.1, 0.3] }); }),
  /** once, right-footed: struck at 0.42 */
  kick: act(32, 1.1, (p, u) => {
    const x = keys(u, [[0, 0], [0.26, -1], [0.42, 0.45], [0.56, 1], [0.80, 0.15], [0.96, 0]]), b = Math.max(0, -x), f = Math.max(0, x);
    p.trunk([0.045, PELVIS_Y - 0.055 + 0.03 * f, 0.03], [0.30 * b * -1 + 0.30 * f, 0.10 - 0.16 * f], [0.35 * b - 0.22 * f, 0.20 - 0.05 * f, 0.02], [0, 0.45 - 0.25 * f]);
    p.step(L, [0.07, ANKLE, 0.02], 0.12);
    const at: P3 = x < 0 ? mix3([0.10, ANKLE, 0], [0.14, 0.42, -0.42], b) : mix3([0.10, ANKLE, 0], [0.02, 0.52, 0.60], f);
    if (x > 0) at[1] = Math.max(ANKLE, ANKLE + 0.44 * f * f);
    p.step(R, at, 0.1, x < 0 ? 0.9 * b : 0.15 - 0.45 * f, 0, [0.15, 0.3, 1]);
    p.arm(L, { on: BONE.CHEST, at: [0.42 - 0.08 * f, 1.20 + 0.05 * b, lerp(-0.05, 0.22, 0.5 - 0.5 * x)], elbow: [0.5, -0.6, -1], fingers: [0.6, -0.2, 0.5], palm: [-0.3, -1, 0] });
    p.arm(R, { on: BONE.CHEST, at: [0.32, 1.12, lerp(-0.18, 0.12, 0.5 + 0.5 * -b) - 0.2 * f], elbow: [0.6, -0.4, -1], fingers: [0.4, -0.6, 0.4], palm: [-0.7, -0.6, 0] });
  }),
  /** once, over the right shoulder: let go at 0.46 */
  toss: act(32, 1.4, (p, u) => {
    const x = keys(u, [[0, 0], [0.32, -1], [0.50, 1], [0.66, 0.9], [0.94, 0]]), b = Math.max(0, -x), f = Math.max(0, x);
    p.trunk([0.02 * f, PELVIS_Y - 0.035, -0.07 * b + 0.09 * f], [-0.45 * b + 0.15 * f, 0.04 + 0.1 * f], [-0.95 * b + 0.35 * f, 0.02 - 0.05 * b + 0.30 * f], [-0.1 * b, 0.02]);
    p.step(L, [0.10, ANKLE, 0.20 * (0.4 + 0.6 * f)], 0.05); p.step(R, [0.11, ANKLE + 0.05 * f, -0.16], 0.4, 0.5 * f, -0.5 * f);
    const c: P3 = [0.12, 1.12, 0.30], back: P3 = [0.36, 1.58, -0.18], fore: P3 = [0.10, 1.52, 0.52];
    p.arm(R, { on: BONE.CHEST, at: x < 0 ? mix3(c, back, b) : mix3(c, fore, f), elbow: mix3([0.7, -1, -0.3], [1, -0.55, -0.1], b), fingers: mix3([-0.3, 0.3, 0.9], b > 0 ? [-0.1, 0.9, -0.4] : [-0.1, -0.1, 1], Math.max(b, f)), palm: mix3([-0.8, 0.3, 0], b > 0 ? [-0.2, 0.3, 0.9] : [0, -1, 0.1], Math.max(b, f)) });
    p.arm(L, { on: BONE.CHEST, at: mix3([0.12, 1.12, 0.30], b > 0 ? [0.12, 1.36, 0.46] : [0.22, 1.05, 0.10], Math.max(b, f)), elbow: [0.8, -0.9, -0.3], fingers: [-0.2, 0.2, 0.9], palm: [-0.8, -0.3, 0] });
  }),
  /** once: hands out to it at 0.5, then in to the chest */
  catch: act(20, 1.1, (p, u) => {
    const x = keys(u, [[0, 0], [0.42, 1], [0.52, 1], [0.78, 0.3], [0.97, 0]]);
    ready(p, u, { low: 0.075, chest: 0.20 + 0.10 * x });
    for (const i of [L, R]) p.arm(i, { on: BONE.CHEST, at: [0.115, lerp(1.10, 1.30, x), lerp(0.28, 0.44, x)], elbow: [0.9, -0.9, -0.2], fingers: [0.05, 0.6, 0.75], palm: [-0.7, -0.1, 0.6] });
  }),
  /** the ball meets the hand at 0 and the floor at 0.5 */
  dribble: act(20, 0.75, (p, u) => {
    const y = 0.5 + 0.5 * Math.cos(u * 2 * PI);
    ready(p, u, { low: 0.13, chest: 0.46, yaw: -0.15 });
    p.arm(R, { at: [0.30, 0.80 + 0.13 * y, 0.30], elbow: [0.7, -0.2, -1], fingers: [-0.1, -0.12 - 0.3 * (1 - y), 0.95], palm: [0, -1, -0.1] });
    p.arm(L, { on: BONE.CHEST, at: [0.28, 1.12, 0.27], elbow: [1, -0.5, -0.4], fingers: [-0.5, 0.2, 0.8], palm: [-0.5, -0.4, 0.4] });
  }),
  /** once: a jump shot, let go at 0.5 */
  shoot: act(36, 1.6, (p, u) => {
    const low = keys(u, [[0, 0], [0.20, 1], [0.38, 0], [0.70, 0], [0.78, 0.6], [0.95, 0]]), jump = u > 0.36 && u < 0.72 ? Math.sin(((u - 0.36) / 0.36) * PI) * 0.26 : 0, up = keys(u, [[0.08, 0], [0.36, 0.75], [0.50, 1], [0.66, 1], [0.92, 0]]), wrist = keys(u, [[0.44, 0], [0.54, 1], [0.70, 1], [0.9, 0]]);
    p.trunk([0, PELVIS_Y - 0.03 - 0.17 * low + jump, -0.06 * low], [0, 0.05 + 0.25 * low], [0, 0.05 + 0.25 * low], [0, -0.18]);
    const t = clamp(jump * 6);
    p.step(L, [0.12, ANKLE + jump + 0.02 * t, 0.02], 0.1, 0.6 * t, -0.25 * t); p.step(R, [0.12, ANKLE + jump + 0.02 * t, 0.06], 0.1, 0.6 * t, -0.25 * t);
    p.arm(R, { on: BONE.CHEST, at: mix3([0.08, 1.12, 0.30], [0.13, 1.90, 0.22], up), elbow: [0.45, -1, 0.3], fingers: mix3([0, 0.8, 0.5], [0, lerp(0.8, -0.3, wrist), lerp(-0.5, 0.95, wrist)], up), palm: mix3([-0.5, 0.2, 0.8], [0, lerp(0.7, -0.9, wrist), 0.7], up) });
    p.arm(L, { on: BONE.CHEST, at: mix3([0.10, 1.13, 0.30], [0.10, 1.74, 0.24], up), elbow: [0.9, -0.8, 0.2], fingers: [-0.1, 0.9, 0.3], palm: [-0.9, 0.1, 0.2] });
  }),
  /** once, from the right: struck at 0.45 */
  forehand: act(32, 1.5, (p, u) => {
    const x = keys(u, [[0, 0], [0.26, -1], [0.34, -1], [0.45, 0.15], [0.60, 1], [0.94, 0]]), b = Math.max(0, -x), f = Math.max(0, x);
    p.trunk([-0.05 * b + 0.05 * f, PELVIS_Y - 0.08 + 0.02 * f, 0], [-0.55 * b + 0.35 * f, 0.12], [-1.05 * b + 0.75 * f, 0.18], [0, 0.10]);
    p.step(L, [0.16, ANKLE, 0.10 + 0.08 * b], 0.1); p.step(R, [0.20, ANKLE + 0.04 * f, -0.12], 0.5, 0.45 * f, -0.45 * f);
    p.arm(R, { on: BONE.CHEST, at: x < 0 ? mix3([0.20, 1.12, 0.28], [0.52, 1.14, 0.02], b) : mix3([0.20, 1.12, 0.28], [-0.20, 1.44, 0.28], f), elbow: [0.6, -0.9, -0.4], fingers: x < 0 ? mix3([-0.3, 0.35, 0.9], [0.75, 0.25, -0.35], b) : mix3([-0.3, 0.35, 0.9], [-0.8, 0.45, -0.1], f), palm: x < 0 ? mix3([-1, 0, 0], [0.2, -0.1, 0.9], b) : [-0.5, -0.3, -0.6] });
    p.arm(L, { on: BONE.CHEST, at: mix3([0.16, 1.14, 0.30], b > 0 ? [0.02, 1.30, 0.44] : [0.30, 1.12, 0.08], Math.max(b, f)), elbow: [0.9, -0.7, -0.3], fingers: [-0.3, 0.3, 0.9], palm: [-0.8, -0.2, 0] });
  }, [OPEN, FIST]),
  backhand: act(32, 1.5, (p, u) => {
    const x = keys(u, [[0, 0], [0.26, -1], [0.34, -1], [0.45, 0.2], [0.60, 1], [0.94, 0]]), b = Math.max(0, -x), f = Math.max(0, x);
    p.trunk([0.05 * b - 0.05 * f, PELVIS_Y - 0.08, 0], [0.55 * b - 0.25 * f, 0.12], [1.0 * b - 0.45 * f, 0.18], [0, 0.10]);
    p.step(R, [0.16, ANKLE, 0.10 + 0.08 * b], 0.1); p.step(L, [0.20, ANKLE + 0.04 * f, -0.12], 0.5, 0.45 * f, -0.45 * f);
    p.arm(R, { on: BONE.CHEST, at: x < 0 ? mix3([0.20, 1.12, 0.28], [-0.12, 1.12, 0.26], b) : mix3([0.20, 1.12, 0.28], [0.44, 1.42, 0.26], f), elbow: [0.6, -0.9, 0], fingers: x < 0 ? mix3([-0.3, 0.35, 0.9], [-0.85, 0.15, -0.2], b) : mix3([-0.3, 0.35, 0.9], [0.6, 0.6, 0.5], f), palm: x < 0 ? [-0.3, 0, -0.9] : [-0.6, 0, -0.6] });
    p.arm(L, { on: BONE.CHEST, at: mix3([0.16, 1.14, 0.30], b > 0 ? [0.20, 1.14, 0.26] : [0.36, 1.16, -0.05], Math.max(b, f)), elbow: [0.9, -0.7, -0.3], fingers: [-0.3, 0.2, 0.8], palm: [-0.8, -0.2, 0] });
  }, [OPEN, FIST]),
  /** address, swing, watch it go */
  golf: act(52, 9, (p, u) => {
    const x = keys(u, [[0, 0], [0.42, 0], [0.55, -1], [0.58, -1], [0.635, 0.05], [0.72, 1], [0.86, 1], [0.98, 0]]), b = Math.max(0, -x), f = Math.max(0, x), wag = (1 - b) * (1 - f) * 0.02 * sin(u, 6);
    p.trunk([-0.03 * b + 0.10 * f, PELVIS_Y - 0.09 + 0.07 * f, -0.10 + 0.08 * f], [-0.7 * b + 1.25 * f, 0.36 - 0.34 * f], [-1.45 * b + 1.75 * f, 0.64 - 0.6 * f], [0.05 + 1.25 * smooth(0.4, 1, f), 0.62 - 0.55 * smooth(0.3, 1, f)]);
    p.step(L, [0.20, ANKLE, 0], 0.25); p.step(R, [0.20, ANKLE + 0.09 * f, 0], 0.1 - 0.5 * f, 0.75 * f, -0.6 * f);
    const rest: Tool = { butt: [0.03, 0.88, 0.20], head: [0.02 + wag * 2, 0.03, 0.74] }, up: Tool = { butt: [-0.30, 1.52, 0.02], head: [0.34, 1.95, -0.35] }, done: Tool = { butt: [0.36, 1.45, 0.10], head: [0.0, 1.75, -0.60] };
    // the club goes round, not through
    const mid: Tool = { butt: [-0.32, 1.05, 0.26], head: [-1.1, 1.25, 0.3] }, through: Tool = { butt: [0.36, 1.05, 0.26], head: [1.2, 1.2, 0.3] };
    const path = (z: Tool, m: Tool, e: Tool, t: number) => mixTool(mixTool(z, m, clamp(t * 2)), e, clamp(t * 2 - 1)), t = x < 0 ? path(rest, mid, up, b) : path(rest, through, done, f), a = axisOf(t);
    // palms and elbows go round with the chest
    const w = -1.45 * b + 1.75 * f, c = Math.cos(w), q = Math.sin(w), round = (x: number, z: number): [number, number] => [x * c + z * q, z * c - x * q];
    for (const i of [L, R]) { const o = SIDES[i], [px, pz] = round(-0.8 * o, 0), [ex, ez] = round(0.7 * o, 0.2); p.grip(i, between(t, i ? 0.17 : 0.07), a, [px, 0, pz], [ex * o, -0.6, ez]); }
  }, [FIST, FIST]),
  /** a child's delight */
  cheer: act(32, 1.6, (p, u) => {
    const c = keys(u, [[0, 1], [0.22, 0], [0.62, 0], [0.80, 1]]), j = u > 0.16 && u < 0.66 ? Math.sin(((u - 0.16) / 0.5) * PI) * 0.15 : 0, t = clamp(j * 9);
    p.trunk([0, PELVIS_Y - 0.02 - 0.12 * c + j, -0.02], [0, 0.04 + 0.12 * c], [0, 0.02 + 0.12 * c], [0.1 * sin(u), -0.15]);
    for (const i of [L, R]) {
      p.step(i, [0.11, ANKLE + j + 0.02 * t, 0.02], 0.15, 0.6 * t, -0.3 * t);
      p.arm(i, { on: BONE.CHEST, at: mix3([0.32, 1.88, 0.05], [0.27, 1.22, 0.22], c), elbow: [1, -0.4, 0], fingers: [0.25, 1, 0.1], palm: [-0.3, 0, 1] });
    }
  }),
} satisfies Record<string, ActDef>;

// ------------------------------------------------------------------------------------------------ in and on the water, on wheels and snow

/** How far above the ground a saddle is, and where a bicycle's bars and cranks are (doings-props.ts draws them there). */
export const BIKE = { saddle: 0.93, saddleZ: -0.22, crankY: 0.285, crankZ: -0.06, crank: 0.17, barY: 1.02, barZ: 0.27, barX: 0.265, raceY: 0.90, raceZ: 0.41, raceX: 0.20, wheel: 0.335, axle: 0.52, /** metres a turn of the pedals takes it */ gear: 4.6 };
/** Which pedal is in front after so many turns, 1 the left and -1 the right: whoever stops keeps that foot up, and the bicycle leans the other way. */
export const haltsOn = (turns: number): number => (turns - Math.floor(turns) < 0.5 ? 1 : -1);
/** Where whoever rides a scooter or a motorcycle goes, in its own metres (scooters.ts draws them): y up from the road, z ahead of its middle, `x` out
 *  from it for the left hand and foot; and whoever sits behind them. */
interface Ride { seat: [y: number, z: number]; hand: P3; foot: P3; lean: number }
const RIDES: Record<'scooter' | 'motorcycle', Ride> = {
  scooter: { seat: [0.82, -0.24], hand: [0.31, 1.0, 0.22], foot: [0.13, 0.345, 0.20], lean: 0.06 },
  motorcycle: { seat: [0.83, -0.22], hand: [0.33, 0.99, 0.19], foot: [0.19, 0.33, -0.02], lean: 0.18 },
};
const PILLION = { seat: [0.855, -0.57], foot: [0.19, 0.31, -0.26] } as const;
const BOARD = 0.10; // a board's top above the water

const riding = (race: boolean): Make => (p, u) => {
  const B = BIKE, a = u * 2 * PI, bob = 0.004 * sin(u, 2);
  p.trunk([0.010 * sin(u), B.saddle + 0.115 + bob, B.saddleZ + 0.02], [0.04 * sin(u), race ? 0.50 : 0.22, 0.03 * sin(u)], [-0.03 * sin(u), race ? 0.98 : 0.36, -0.02 * sin(u)], [0, race ? 0.30 : 0.05]);
  for (const i of [L, R]) {
    const t = a + i * PI, y = B.crankY - Math.cos(t) * B.crank * -1, z = B.crankZ + Math.sin(t) * B.crank, pitch = 0.22 + 0.20 * Math.sin(t + 2.6);
    // the ball of the foot is on the pedal, so the ankle is behind and above it
    const f = 0.105, c = Math.cos(pitch), n = Math.sin(pitch);
    p.step(i, [0.105, y + 0.015 + ANKLE * c + f * n, z - f * c + ANKLE * n], 0.05, pitch, 0, [0.03, 0.3, 1]);
    const y1 = race ? B.raceY : B.barY, z1 = race ? B.raceZ : B.barZ, x1 = race ? B.raceX : B.barX, s = SIDES[i];
    p.grip(i, [s * x1, y1, z1], race ? [0, 0.35, 1] : [1, 0.1 * s, -0.35 * s], race ? [-s, 0, 0] : [0, -1, -0.2], [0.7, -0.6, -0.5]);
  }
};

/** Upright on a seat with both hands on the bars. `down`: waiting, still in the saddle, with one foot on the road and the other on its peg. */
const mounted = (at: Ride, down: boolean): Make => (p, u) => {
  const n = 0.004 * sin(u);
  p.trunk([down ? -0.02 : 0, at.seat[0] + (down ? 0.105 : 0.115), at.seat[1]], [0, at.lean * 0.7], [0, at.lean + 0.06 + n], [down ? 0.22 * sin(u) : 0.05 * sin(u), 0.04]);
  for (const i of [L, R]) {
    const s = SIDES[i];
    if (down && i === L) p.step(i, [0.30, ANKLE, at.seat[1] + 0.2], 0.25, 0, 0, [0.35, 0.3, 1]);
    else p.step(i, [at.foot[0], at.foot[1] + ANKLE, at.foot[2] - 0.05], 0.14, at.foot[2] > 0 ? -0.1 : 0.05, 0, [0.12, 0.6, 1]);
    p.grip(i, [s * at.hand[0], at.hand[1], at.hand[2]], [1, 0.1 * s, -0.35 * s], [0, -1, -0.2], [0.7, -0.6, -0.5]);
  }
};

const WET = {
  /** front crawl; y = 0 is the water. Two strokes a round. */
  crawl: by(40, 1.9, (p, u) => {
    const roll = 0.55 * sin(u), breath = smooth(0.35, 0.95, -sin(u, 1, -0.06));
    p.trunk([0, -0.115, 0], [0, PI / 2 - 0.05, 0], [0, PI / 2 - 0.10, 0], aim([0, PI / 2 - 0.28]));
    // about the way they swim
    const spin = (b: number, k: number) => { p.q[b] = qz(-roll * k).multiply(p.q[b]); };
    spin(BONE.PELVIS, 0.6); p.p[BONE.CHEST] = p.from(BONE.PELVIS, BONE.CHEST); spin(BONE.CHEST, 1); p.p[BONE.HEAD] = p.from(BONE.CHEST, BONE.HEAD);
    p.q[BONE.HEAD] = p.q[BONE.HEAD].multiply(qy(-1.05 * breath));
    for (const i of [L, R]) {
      const k = 0.10 * sin(u, 3, i * 0.5), s = SIDES[i];
      p.sole(i, [0.075, -0.16 + k, -0.875], [-0.1, -0.12 + k * 2, -1], [0, -1, 0.15], [0, -1, 0.05]);
      // under and back for most of it, over and forward for the rest
      const t = (u + i * 0.5 + 0.30) % 1, pull = t < 0.62, a = pull ? t / 0.62 : (t - 0.62) / 0.38, sh = p.from(BONE.CHEST, BONE.UPPER_L + i * 2);
      const at: P3 = pull ? [0.17 - 0.10 * Math.sin(a * PI), -0.10 - 0.42 * Math.sin(a * PI) ** 0.8, lerp(0.95, 0.02, ease(a) * 0.5 + a * 0.5)] : [0.24 + 0.10 * Math.sin(a * PI), -0.10 + 0.27 * Math.sin(a * PI), lerp(0.02, 0.95, ease(a) * 0.4 + a * 0.6)];
      at[2] += sh.z - 0.46;
      p.arm(i, { at, elbow: pull ? [1, 0.55, 0.1] : [0.55, 1, 0.1], fingers: pull ? [-0.1, lerp(-0.1, -0.9, Math.sin(a * PI)), lerp(1, 0.1, a)] : [-0.05, -0.35, 0.4 + 0.6 * a], palm: [0, pull ? -0.4 : -0.9, -1 + 0 * s] });
    }
  }),
  breast: by(40, 1.35, (p, u) => {
    const pull = keys(u, [[0, 0], [0.30, 1], [0.45, 1], [0.62, 0]]), rise = keys(u, [[0.05, 0], [0.32, 1], [0.44, 0.9], [0.66, 0]]), tuck = keys(u, [[0.18, 0], [0.45, 1], [0.52, 1], [0.70, 0]]), out = keys(u, [[0.44, 0], [0.56, 1], [0.72, 0]]);
    p.trunk([0, -0.24, 0], [0, PI / 2 - 0.12 - 0.16 * rise], [0, PI / 2 - 0.22 - 0.36 * rise], [0, PI / 2 - 0.62 - 0.82 * rise]);
    for (const i of [L, R]) {
      p.sole(i, [0.08 + 0.10 * tuck + 0.22 * out, -0.26 - 0.04 * tuck, lerp(-0.86, -0.50, tuck) - 0.10 * out], mix3([0, -0.1, -1], [1, 0, -0.35], Math.max(tuck, out)), [0, -1, 0.1], [0.75, -0.8, 0.1]);
      const c = p.p[BONE.CHEST].z;
      p.arm(i, { at: mix3(mix3([0.03, -0.20, c + 0.80], [0.42, -0.24, c + 0.48], clamp(pull * 2)), [0.06, -0.20, c + 0.36], clamp(pull * 2 - 1)), elbow: [1, 0.2, -0.2], fingers: mix3([-0.05, 0, 1], [-0.5, -0.4, 0.8], pull), palm: mix3([0, -1, 0], [-0.4, -0.5, -0.7], pull) });
    }
  }),
  /** upright, head and shoulders out */
  tread: act(32, 3.4, (p, u) => {
    const b = 0.018 * sin(u, 2);
    p.trunk([0.01 * sin(u), -0.565 + b, 0], [0, 0.10], [0.04 * sin(u), 0.14], [0.35 * sin(u, 1, 0.2), -0.02]);
    for (const i of [L, R]) {
      const a = (u * 2 + i * 0.5) * 2 * PI, s = 0.5 + 0.5 * sin(u, 2, i * 0.08);
      p.step(i, [0.17 + 0.09 * Math.cos(a), -1.33 + 0.10 * Math.sin(a), 0.08 + 0.13 * Math.sin(a)], 0.4, 0.5, 0, [0.7, 0.4, 1]);
      p.arm(i, { at: [lerp(0.22, 0.50, s), -0.215 + b, 0.34 - 0.10 * s], elbow: [0.6, -1, -0.4], fingers: [lerp(-0.5, 0.6, s), 0, 0.8], palm: [lerp(0.35, -0.35, s), -1, 0] });
    }
  }),
  /** on their back, looking at the sky */
  float: act(20, 12, (p, u) => {
    const b = 0.02 * sin(u, 2);
    p.trunk([0, -0.115 + b, 0], [0, -PI / 2 + 0.08], [0, -PI / 2 + 0.10], [0.06 * sin(u), -PI / 2 + 0.05]);
    for (const i of [L, R]) {
      p.sole(i, [0.12, -0.12 + b + 0.03 * sin(u, 4, i * 0.5), 0.835], [0.3, 0.55, 0.8], [0, 0.8, -0.55], [0.2, 1, 0]);
      p.arm(i, { at: [0.60, -0.10 + 0.05 * sin(u, 3), -0.32 + 0.06 * sin(u, 3, 0.25)], elbow: [0, -0.2, 1], fingers: [1, 0, -0.1], palm: [0, -1, 0.1] });
    }
  }),
  /** standing on a board, y = 0 the water, the paddle on their right */
  sup: act(32, 2.6, (p, u) => {
    const r = keys(u, [[0, 0], [0.18, 1], [0.60, -1], [0.92, 0]]), dip = keys(u, [[0.10, 0], [0.20, 1], [0.54, 1], [0.64, 0]]), f = 0.5 + 0.5 * r;
    p.trunk([-0.02, BOARD + PELVIS_Y - 0.075, -0.03], [-0.10 * r, 0.12 + 0.06 * f], [0.22 * r - 0.05, lerp(0.16, 0.40, f * dip)], [0.03, 0.12]);
    p.step(L, [0.18, BOARD + ANKLE, 0], 0.1); p.step(R, [0.18, BOARD + ANKLE, 0], 0.1);
    const t: Tool = { butt: [-0.10 + 0.05 * (1 - dip), BOARD + lerp(1.44, 1.24, dip), lerp(0.22, 0.44, f)], head: [-0.36 - 0.05 * (1 - dip), lerp(0.10, -0.38, dip), lerp(-0.45, 0.85, f)] }, a = axisOf(t);
    p.grip(L, between(t, 0.02), [1, 0.2, 0], [0, -1, 0], [0.7, -0.6, 0.3]);
    p.grip(R, between(t, 0.42), a, [0.8, 0, 0.3], [0.7, -0.6, -0.4]);
  }, [FIST, FIST]),
  /** sitting low in a kayak, y = 0 the water; both blades once a round */
  kayak: act(32, 2.8, (p, u) => {
    const x = sin(u), y = sin(u, 1, 0.25), s = 0.02;
    p.trunk([0.012 * x, s + 0.125, -0.10], [0.10 * y, 0.02], [0.42 * y, 0.14, 0.03 * x], [0.06 * y, 0.05]);
    for (const i of [L, R]) p.sole(i, [0.13, s + 0.10, 0.66], [0.15, 0.85, 0.35], [0, 0.35, -0.9], [0.45, 1, 0.2]);
    // the shaft: its middle, and its left end's height and reach
    const m: P3 = [0, 0.60, 0.33], d = v3([1, -0.62 * x, 0.55 * y]).normalize(), ax: P3 = [d.x, d.y, d.z], at = (k: number): P3 => [m[0] + d.x * k, m[1] + d.y * k, m[2] + d.z * k];
    p.grip(L, at(0.31), ax, [0, -1, 0], [0.8, -0.8, -0.3]);
    p.grip(R, at(-0.31), ax, [0, -1, 0], [0.8, -0.8, -0.3]);
  }, [FIST, FIST]),
  /** on a bench in a boat, back to the bow, an oar in each hand: reach, in, lean back on them, out */
  row: act(32, 3.2, (p, u) => {
    const f = keys(u, [[0, 1], [0.10, 1], [0.48, 0], [0.56, 0], [0.96, 1]]), dip = keys(u, [[0.0, 0], [0.09, 1], [0.44, 1], [0.54, 0]]), y = p.seat;
    p.trunk([0, y + 0.128, -0.02], [0, lerp(-0.18, 0.30, f)], [0, lerp(-0.26, 0.52, f)], [0.10 * sin(u), 0.06]);
    p.step(L, [0.13, y - 0.42 + ANKLE, 0.62], 0.12, -0.35); p.step(R, [0.13, y - 0.42 + ANKLE, 0.62], 0.12, -0.35);
    const at: P3 = [0.16 + 0.05 * f, y + 0.30 + 0.09 * dip + 0.05 * (1 - f), lerp(0.24, 0.74, f)];
    p.grip(L, at, [1, -0.12, 0.25 - 0.6 * f], [0, -1, 0.1], [0.9, -0.7, -0.4]);
    p.grip(R, [-at[0], at[1], at[2]], [1, 0.12, -0.25 + 0.6 * f], [0, -1, 0.1], [0.9, -0.7, -0.4]);
  }, [FIST, FIST]),
  /** sideways on a board, left foot first, going toward +z */
  surf: act(40, 5, (p, u) => {
    const x = sin(u), y = sin(u, 2, 0.1);
    p.trunk([-0.04 + 0.03 * x, BOARD + 0.66 + 0.035 * y, -0.05], [-1.10, 0.42, 0.04 * x], [-0.70 + 0.10 * x, 0.52, 0.06 * x], [-0.10 + 0.05 * x, 0.05]);
    // feet across the board: toes to their right side
    p.sole(L, [-0.03, BOARD + ANKLE, 0.36], [-0.80, 0, 0.55], [0, 1, 0], [-0.55, 0.4, 0.75]);
    p.sole(R, [0.03, BOARD + ANKLE, -0.36], [0.98, 0, -0.1], [0, 1, 0], [0.9, 0.4, 0.25]);
    p.arm(L, { at: [-0.10 + 0.04 * x, BOARD + 1.02 + 0.05 * y, 0.72], elbow: [0.6, -0.8, 0.2], fingers: [-0.15, 0.05, 1], palm: [0, -1, 0] });
    p.arm(R, { at: [0.36 + 0.05 * x, BOARD + 1.10 - 0.06 * y, -0.42], elbow: [0.4, -0.6, -1], fingers: [0.35, 0.15, -0.9], palm: [0, -1, 0] });
  }),
  /** flat on a board, both arms digging in turn */
  prone: by(40, 1.6, (p, u) => {
    const y = BOARD + 0.112;
    p.trunk([0, y, 0], [0, PI / 2 - 0.04], [0.04 * sin(u), 1.18], [0, 0.42]);
    for (const i of [L, R]) {
      p.sole(i, [0.06, BOARD + 0.085, -0.87], [0, -0.25, -1], [0, -1, 0.25], [0.1, -1, 0]);
      const t = (u + i * 0.5) % 1, pull = t < 0.55, a = pull ? t / 0.55 : (t - 0.55) / 0.45;
      p.arm(i, { at: pull ? [0.33, BOARD - 0.02 - 0.30 * Math.sin(a * PI), lerp(0.80, 0.02, a)] : [0.38 + 0.06 * Math.sin(a * PI), BOARD - 0.02 + 0.20 * Math.sin(a * PI), lerp(0.02, 0.80, a)], elbow: [1, 0.6, -0.2], fingers: pull ? [0, lerp(-0.3, -0.7, Math.sin(a * PI)), lerp(1, -0.3, a)] : [0, -0.2, lerp(-0.2, 1, a)], palm: [0, -0.5, -1] });
    }
  }),
  /** sitting on a surfboard, waiting */
  astride: act(20, 10, (p, u) => {
    p.trunk([0.012 * sin(u), 0.045 + 0.115 + 0.012 * sin(u, 2), -0.10], [0, -0.02], [0, 0.14, 0.03 * sin(u)], [0.45 * sin(u, 1, 0.2), 0.02]);
    for (const i of [L, R]) { p.step(i, [0.36, -0.36, 0.22 + 0.05 * sin(u, 2, i * 0.5)], 0.2, 0.5, 0, [0.7, 0.8, 0.7]); p.lap(i, 0.62, 0.1); }
  }),
  bicycle: by(32, BIKE.gear, riding(false), [FIST, FIST]),
  racer: by(32, BIKE.gear, riding(true), [FIST, FIST]),
  /** waiting at the lights, off the saddle: one foot on the road, the other on whichever pedal came to a stand in front */
  bicycleHalt: by(32, BIKE.gear, (p, u) => {
    const B = BIKE, up = haltsOn(u) > 0 ? L : R, down = up === L ? R : L, s = SIDES[down], t = (u + up * 0.5) * 2 * PI, y = B.crankY + Math.cos(t) * B.crank, z = B.crankZ + Math.sin(t) * B.crank, pitch = 0.10, f = 0.105;
    p.trunk([0.045 * s, 0.93, 0.01], [0, 0.14, 0.05 * s], [0, 0.30, -0.03 * s], [0.16 * s, 0.05]);
    p.step(down, [0.235, ANKLE, 0.10], 0.24, 0, 0, [0.35, 0.2, 1]);
    p.step(up, [0.115, y + 0.015 + ANKLE * Math.cos(pitch) + f * Math.sin(pitch), z - f * Math.cos(pitch) + ANKLE * Math.sin(pitch)], 0.10, pitch, 0, [0.20, 0.3, 1]);
    for (const i of [L, R]) p.grip(i, [SIDES[i] * B.barX, B.barY, B.barZ], [1, 0.1 * SIDES[i], -0.35 * SIDES[i]], [0, -1, -0.2], [0.7, -0.6, -0.5]);
  }, [FIST, FIST]),
  scooter: act(4, 7, mounted(RIDES.scooter, false), [FIST, FIST]),
  scooterHalt: act(4, 9, mounted(RIDES.scooter, true), [FIST, FIST]),
  motorcycle: act(4, 7, mounted(RIDES.motorcycle, false), [FIST, FIST]),
  motorcycleHalt: act(4, 9, mounted(RIDES.motorcycle, true), [FIST, FIST]),
  pillion: act(4, 8, (p, u) => {
    p.trunk([0, PILLION.seat[0] + 0.115, PILLION.seat[1]], [0, 0.04], [0.05 * sin(u), 0.10], [0.35 * sin(u, 1, 0.1), 0.03]);
    for (const i of [L, R]) { p.step(i, [PILLION.foot[0], PILLION.foot[1] + ANKLE, PILLION.foot[2] - 0.04], 0.14, 0.05, 0, [0.25, 0.6, 1]); p.lap(i, 0.6, 0.15); }
  }),
  /** two turns: u 0 across the hill to their left, 0.25 the left turn's end */
  ski: act(40, 4.4, (p, u) => {
    const x = sin(u), un = Math.abs(sin(u, 1, 0.25)), low = lerp(0.24, 0.14, un ** 2);
    // hips inside the turn, shoulders over the skis
    p.trunk([0.17 * x, PELVIS_Y - low, -0.10], [0.0, 0.34, 0.30 * x], [-0.10 * x, 0.72, 0.10 * x], [-0.06 * x, 0.12]);
    for (const i of [L, R]) {
      const s = SIDES[i], inner = clamp(s * x), a = v3([0.12, ANKLE + 0.05 + 0.05 * inner, 0.02 + 0.07 * inner]);
      p.sole(i, [a.x, a.y, a.z], [0, 0, 1], [-s * 0.34 * x, 1, 0], [0.05, 0.3, 1]);
      p.arm(i, { on: BONE.CHEST, at: [0.33, 1.16 + 0.03 * s * x, 0.30], elbow: [1, -0.5, -0.5], fingers: [-0.15, -0.05, 1], palm: [-0.95, -0.2, 0] });
    }
  }, [FIST, FIST]),
  /** on skates: a long push from each foot */
  skate: by(48, 7.5, (p, u) => {
    const x = sin(u, 1, 0.02);
    p.trunk([0.13 * x, PELVIS_Y - 0.13, -0.04], [-0.10 * x, 0.36], [0.16 * x, 0.62], [0, 0.15]);
    SIDES.forEach((s, i) => {
      const t = (u + (i ? 0.5 : 0) + 0.02) % 1; // 0..0.5 gliding on it, then pushing out, then back under
      const glide = t < 0.42, push = clamp((t - 0.32) / 0.22), back = smooth(0.58, 0.98, t), out = ease(push) * (1 - back);
      p.step(i, [0.06 + 0.40 * out + (glide ? 0.03 : 0), ANKLE + 0.04 + 0.13 * Math.sin(PI * clamp((t - 0.52) / 0.46)), 0.06 - 0.34 * out], 0.10 + 0.55 * out, 0.12 * out + 0.25 * Math.sin(PI * clamp((t - 0.52) / 0.46)));
      const f = -s * x;
      p.arm(i, { on: BONE.CHEST, at: f > 0 ? mix3([0.27, 1.04, 0.12], [-0.02, 1.16, 0.38], f) : mix3([0.27, 1.04, 0.12], [0.40, 1.16, -0.38], -f), elbow: [0.7, -0.6, -0.6], fingers: f > 0 ? [-0.5, 0.1, 0.8] : [0.3, -0.3, -0.9], palm: [-0.8, -0.3, 0] });
    });
  }),
} satisfies Record<string, ActDef>;

const steps = (a: ActDef): ActDef => ({ ...a, make: onSteps(a.make) });
/** On the broad steps of a square or a museum: the same as on a seat, lower down. */
const STAIRS = { sitStair: steps(SEATS.sit), sitStairLean: steps(SEATS.sitLean), sitStairPhone: steps(SEATS.sitPhone), sitStairTalkL: steps(SEATS.sitTalkL), sitStairTalkR: steps(SEATS.sitTalkR) };

export const ACTS = { ...SEATS, ...STAIRS, ...GROUND, ...WORK, ...STAND, ...PLAY, ...WET };
export type Act = keyof typeof ACTS;

/** One act's rows, for one sex. */
export function bakeAct(name: Act, female: boolean, out: Float32Array, row: number, stride: number): void {
  const A: ActDef = ACTS[name], p = new Pose(female);
  const arms = Array.from({ length: A.frames }, (_, f) => { p.heard = { pole: [new V(0, -1, 0), new V(0, -1, 0)], turn: [0, 0] }; A.make(p, f / A.frames); return p.heard!; });
  const most = A.metres ? 0.5 : clamp((12 * A.seconds) / A.frames, 0.35, 0.8);
  eased(arms, most);
  p.heard = null;
  const all = arms.map((a, f) => { p.said = a; A.make(p, f / A.frames); return { q: p.q.map((q) => q.clone()), p: p.p.map((v) => v.clone()) }; });
  spread(p, all, most);
  for (let f = 0; f < A.frames; f++) {
    p.q.splice(0, BONES, ...all[f].q); p.p.splice(0, BONES, ...all[f].p);
    p.write(out, (row + f) * stride, f ? (row + f - 1) * stride : -1);
  }
}

/** Where a pose cannot be done by a body: hands that do not get where they were sent, wrists and necks bent too far, limbs through the ground. For checking, not for the page. */
export function faults(name: Act, female: boolean): string[] {
  const A: ActDef = ACTS[name], bad = new Map<string, number>(), p = new Pose(female), deg = (a: number) => (a * 180) / PI;
  const wet = name in WET && !/bicycle|racer|ski|skate|scooter|motorcycle|pillion/.test(name), note = (k: string, v: number) => { if (v > (bad.get(k) ?? 0)) bad.set(k, v); };
  const arm = p.arm.bind(p), shank = p.shank.bind(p);
  p.arm = (i, h) => { arm(i, h); const w = h.on === undefined ? v3([SIDES[i] * h.at[0], h.at[1], h.at[2]]) : v3(p.on(h.on, [SIDES[i] * h.at[0], h.at[1], h.at[2]])), d = w.distanceTo(p.p[BONE.HAND_L + i]); if (d > 0.025) note(`hand ${'LR'[i]} short cm`, d * 100); if (h.fingers) { const q = handTurn(SIDES[i], [SIDES[i] * h.fingers[0], h.fingers[1], h.fingers[2]], [SIDES[i] * (h.palm ?? [-1, 0, 0])[0], (h.palm ?? [-1, 0, 0])[1], (h.palm ?? [-1, 0, 0])[2]]); if (h.on !== undefined) q.premultiply(p.q[h.on]); const g = deg(q.angleTo(p.q[BONE.HAND_L + i])); if (g > 25) note(`hand ${'LR'[i]} gave deg`, g); } };
  p.shank = (i, at, k) => { const e = shank(i, at, k), d = e.distanceTo(new V(SIDES[i] * at[0], at[1], at[2])); if (d > 0.025) note(`foot ${'LR'[i]} short cm`, d * 100); return e; };
  for (let f = 0; f < A.frames; f++) {
    A.make(p, f / A.frames);
    for (const i of [L, R]) {
      const h = BONE.HAND_L + i, D0 = new V(SIDES[i] * Math.sin(0.14), -Math.cos(0.14), 0), w = deg(D0.clone().applyQuaternion(p.q[h]).angleTo(p.p[h].clone().sub(p.p[BONE.FORE_L + i * 2])));
      if (w > 72) note(`wrist ${'LR'[i]} deg`, w);
      if (!wet) { if (p.p[BONE.FORE_L + i * 2].y < 0.02) note(`elbow ${'LR'[i]} under cm`, -(p.p[BONE.FORE_L + i * 2].y - 0.04) * 100); if (p.knee(i).y < 0.03) note(`knee ${'LR'[i]} under cm`, (0.05 - p.knee(i).y) * 100); if (p.p[h].y < 0.02) note(`hand ${'LR'[i]} under cm`, (0.03 - p.p[h].y) * 100); }
      const u = p.p[BONE.UPPER_L + i * 2], e = p.p[BONE.FORE_L + i * 2], c = p.q[BONE.CHEST].clone().invert(), up = e.clone().sub(u).applyQuaternion(c).normalize();
      if (up.z < -0.85) note(`upper arm ${'LR'[i]} behind`, -up.z);
      if (up.x * SIDES[i] < -0.72) note(`upper arm ${'LR'[i]} across`, -up.x * SIDES[i]);
    }
    const nk = deg(p.q[BONE.HEAD].clone().premultiply(p.q[BONE.CHEST].clone().invert()).angleTo(qx(0)));
    if (nk > 82) note('neck deg', nk);
    const wa = deg(p.q[BONE.CHEST].clone().premultiply(p.q[BONE.PELVIS].clone().invert()).angleTo(qx(0)));
    if (wa > 62) note('waist deg', wa);
  }
  return [...bad].map(([k, v]) => `${k} ${v.toFixed(1)}`);
}
