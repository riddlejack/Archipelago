// A husky's pose, as numbers, and how it becomes the skeleton's rotations.
//
// The skeleton is the one pipeline/abisko_dogs.py writes (the wolf's, leaned): every joint's bind frame is the
// identity rotation at its place, in the dog's own frame (x forward, y up, z to its right, metres, the origin on
// the ground under the middle of its back). So a pose is plain: a rotation per bone in its parent's axes.
//
// A Pose is the few numbers an animator would touch: where the pelvis is, how the back bends, the neck, the
// head and the jaw, the ears, the tail, and for each leg where its foot is (in the dog's frame, or in the
// girdle's own frame when the leg is off the ground) with the angle of the foot's long bone and the toes.
// Legs are solved by two-bone IK in their girdle's plane. Poses blend by plain interpolation of these numbers,
// so an act is a few key poses and a clock. No three here beyond its maths.
import { Quaternion, Vector3 } from 'three/webgpu';

export const SPINE = ['Back', 'Torso', 'Torso2', 'Torso3'] as const;
export const NECK = ['Neck1', 'Neck2', 'Neck3'] as const;
export const TAILS = 8;
/** hind left, hind right, fore left, fore right */
export const LEGS = 4;

export interface Leg {
  /** the foot's place: the hind's fetlock (IKBackLeg), the fore's pastern foot (IKFrontLeg), metres */
  x: number; y: number; z: number;
  /** 0: in the dog's frame; 1: in the girdle's own frame, from the hip or shoulder joint (a leg in the air) */
  body: number;
  /** the long bone above the foot (metatarsus, metacarpus), radians from straight down in the girdle's plane, + forward */
  da: number;
  /** the toes, radians from straight down in the girdle's plane */
  toe: number;
  /** the leg turned out from the body, radians (about the body's long axis) */
  splay: number;
}

export interface Pose {
  /** the pelvis joint (Back) in the dog's frame */
  hip: [number, number, number];
  /** the whole body turned about its long axis (on its back: PI) and about the vertical, at the pelvis */
  roll: number;
  yaw: number;
  /** per spine bone (Back, Torso, Torso2, Torso3), radians relative to its parent: up, to the right, a twist */
  pitch: number[];
  bend: number[];
  twist: number[];
  /** per neck bone (Neck1..3) and the head: pitch (nose up), yaw (nose to the right), roll */
  neck: number[];
  head: [number, number, number];
  /** the jaw dropped, radians; the tongue out, 0 in the mouth .. 1 hanging */
  jaw: number;
  tongue: number;
  /** the ears: 0 pricked, 1 laid flat back */
  ears: number;
  /** per tail bone: pitch (up), yaw (to the right) relative to its parent */
  tail: number[];
  /** the shoulder blades' swing, radians (the fore legs' reach comes from it), left and right */
  blade: [number, number];
  legs: Leg[];
}

export function blankPose(): Pose {
  return {
    hip: [0, 0, 0], roll: 0, yaw: 0,
    pitch: [0, 0, 0, 0], bend: [0, 0, 0, 0], twist: [0, 0, 0, 0],
    neck: [0, 0, 0, 0, 0, 0, 0, 0, 0], head: [0, 0, 0], jaw: 0, tongue: 0, ears: 0,
    tail: new Array(TAILS * 2).fill(0), blade: [0, 0],
    legs: Array.from({ length: LEGS }, () => ({ x: 0, y: 0, z: 0, body: 0, da: 0, toe: 0, splay: 0 })),
  };
}

export function copyPose(a: Pose, out: Pose): Pose {
  out.hip[0] = a.hip[0]; out.hip[1] = a.hip[1]; out.hip[2] = a.hip[2];
  out.roll = a.roll; out.yaw = a.yaw;
  for (let i = 0; i < 4; i++) { out.pitch[i] = a.pitch[i]; out.bend[i] = a.bend[i]; out.twist[i] = a.twist[i]; }
  for (let i = 0; i < 9; i++) out.neck[i] = a.neck[i];
  out.head[0] = a.head[0]; out.head[1] = a.head[1]; out.head[2] = a.head[2];
  out.jaw = a.jaw; out.tongue = a.tongue; out.ears = a.ears;
  for (let i = 0; i < TAILS * 2; i++) out.tail[i] = a.tail[i];
  out.blade[0] = a.blade[0]; out.blade[1] = a.blade[1];
  for (let k = 0; k < LEGS; k++) Object.assign(out.legs[k], a.legs[k]);
  return out;
}

/** out = a + (b - a) t, every number of the pose */
export function lerpPose(a: Pose, b: Pose, t: number, out: Pose): Pose {
  const l = (x: number, y: number) => x + (y - x) * t;
  for (let i = 0; i < 3; i++) out.hip[i] = l(a.hip[i], b.hip[i]);
  out.roll = l(a.roll, b.roll); out.yaw = l(a.yaw, b.yaw);
  for (let i = 0; i < 4; i++) { out.pitch[i] = l(a.pitch[i], b.pitch[i]); out.bend[i] = l(a.bend[i], b.bend[i]); out.twist[i] = l(a.twist[i], b.twist[i]); }
  for (let i = 0; i < 9; i++) out.neck[i] = l(a.neck[i], b.neck[i]);
  for (let i = 0; i < 3; i++) out.head[i] = l(a.head[i], b.head[i]);
  out.jaw = l(a.jaw, b.jaw); out.tongue = l(a.tongue, b.tongue); out.ears = l(a.ears, b.ears);
  for (let i = 0; i < TAILS * 2; i++) out.tail[i] = l(a.tail[i], b.tail[i]);
  out.blade[0] = l(a.blade[0], b.blade[0]); out.blade[1] = l(a.blade[1], b.blade[1]);
  for (let k = 0; k < LEGS; k++) {
    const p = a.legs[k], q = b.legs[k], o = out.legs[k];
    o.x = l(p.x, q.x); o.y = l(p.y, q.y); o.z = l(p.z, q.z); o.body = l(p.body, q.body);
    o.da = l(p.da, q.da); o.toe = l(p.toe, q.toe); o.splay = l(p.splay, q.splay);
  }
  return out;
}

/** The skeleton as the glTF has it: names, parents (before children), joints' places in the dog's frame. */
export interface Skel {
  names: string[];
  parent: number[];
  rest: Vector3[];
  at(name: string): number;
}

export function makeSkel(names: string[], parent: number[], rest: Vector3[]): Skel {
  // three's loader drops the dots from node names (Ear1.L is Ear1L): look names up the same way
  const key = (n: string) => n.replace(/\./g, '');
  const idx = new Map(names.map((n, i) => [key(n), i]));
  return {
    names, parent, rest,
    at(name) {
      const i = idx.get(key(name));
      if (i === undefined) throw new Error(`dogs: no bone ${name}`);
      return i;
    },
  };
}

/** What a dog's leg is made of: its bones' indices and lengths, and their rest angles in the girdle's plane. */
interface LegRig {
  hind: boolean;
  girdle: number; joint: number; mid: number; low: number; foot: number; toe: number;
  /** lengths: upper, middle, long bone, toes */
  l1: number; l2: number; l3: number; l4: number;
  /** rest angles from straight down of the four segments */
  r1: number; r2: number; r3: number; r4: number;
  side: number;
}

const down = (dx: number, dy: number) => Math.atan2(dx, -dy);

/** Turns poses into bone rotations for one skeleton. */
export class Poser {
  readonly skel: Skel;
  readonly legs: LegRig[];
  /** per bone, written by solve(): the local rotation; and the local offsets of the bones that move */
  readonly local: Quaternion[];
  readonly offset: Vector3[];
  /** per bone, the solved rotation and place in the dog's frame */
  readonly abs: Quaternion[];
  readonly pos: Vector3[];
  private readonly restLocal: Vector3[];
  private readonly ix: Record<string, number>;
  private readonly tails: number[];
  private readonly ears: number[];
  /** the shoulder blade's pivot (the top of the scapula), relative to Torso3's joint */
  private readonly bladePivot: Vector3;

  constructor(skel: Skel) {
    this.skel = skel;
    const n = skel.names.length;
    this.local = Array.from({ length: n }, () => new Quaternion());
    this.offset = Array.from({ length: n }, () => new Vector3());
    this.abs = Array.from({ length: n }, () => new Quaternion());
    this.pos = Array.from({ length: n }, () => new Vector3());
    this.restLocal = skel.rest.map((p, i) => (skel.parent[i] >= 0 ? p.clone().sub(skel.rest[skel.parent[i]]) : p.clone()));
    // every bone by the pipeline's name (with its dot) and by the loader's
    const ix: Record<string, number> = new Proxy({} as Record<string, number>, { get: (_t, nm: string) => skel.at(nm) });
    this.ix = ix;
    this.tails = Array.from({ length: TAILS }, (_, k) => ix[`Tail${k + 1}`]);
    this.ears = ['L', 'R'].map((s) => ix[`Ear1.${s}`]);
    const R = skel.rest;
    const leg = (hind: boolean, s: 'L' | 'R'): LegRig => {
      const names = hind
        ? [`BackShoulder.${s}`, `BackLeg.${s}`, `BackUpperLeg.${s}`, `BackLowerLeg.${s}`, `IKBackLeg.${s}`, `FFB.${s}`]
        : [`FrontShoulder.${s}`, `FrontUpperLeg.${s}`, `FrontLowerLeg.${s}`, `Wrist.${s}`, `IKFrontLeg.${s}`, `FF.${s}`];
      const [g, j, m, l, f, t] = names.map((nm) => ix[nm]);
      const seg = (a: number, b: number) => [R[b].x - R[a].x, R[b].y - R[a].y] as const;
      const s1 = seg(j, m), s2 = seg(m, l), s3 = seg(l, f), s4 = seg(f, t);
      return {
        hind, girdle: g, joint: j, mid: m, low: l, foot: f, toe: t,
        l1: Math.hypot(...s1), l2: Math.hypot(...s2), l3: Math.hypot(...s3), l4: Math.hypot(...s4),
        r1: down(...s1), r2: down(...s2), r3: down(...s3), r4: down(...s4),
        side: s === 'L' ? -1 : 1,
      };
    };
    this.legs = [leg(true, 'L'), leg(true, 'R'), leg(false, 'L'), leg(false, 'R')];
    // the top of the shoulder blade: above the shoulder joint, toward the withers
    const sj = R[ix['FrontUpperLeg.L']], t3 = R[ix.Torso3];
    this.bladePivot = new Vector3(sj.x - 0.06, t3.y + 0.06, 0).sub(t3);
  }

  /** the rest place of a joint, dog frame */
  rest(name: string): Vector3 { return this.skel.rest[this.ix[name]]; }
  index(name: string): number { return this.ix[name]; }

  /** The pose's rotations (local, and in the dog's frame) and the moved bones' offsets. */
  solve(p: Pose): void {
    const { skel, local, abs, pos, offset, restLocal, ix } = this;
    const n = skel.names.length;
    for (let i = 0; i < n; i++) { local[i].identity(); offset[i].copy(restLocal[i]); }
    const qa = _q1, qb = _q2;
    const euler = (q: Quaternion, pitch: number, yaw: number, roll: number) => {
      // yaw about y, then roll about x, then pitch about z (pitch applied first to the bone's own points)
      q.setFromAxisAngle(Y, yaw);
      qa.setFromAxisAngle(X, roll);
      q.multiply(qa);
      qa.setFromAxisAngle(Z, pitch);
      return q.multiply(qa);
    };
    // the body: the pelvis placed and turned, the back bent bone by bone
    offset[ix.Back].set(p.hip[0], p.hip[1], p.hip[2]);
    euler(local[ix.Back], p.pitch[0], p.yaw + p.bend[0], p.roll + p.twist[0]);
    for (let k = 1; k < 4; k++) euler(local[ix[SPINE[k]]], p.pitch[k], p.bend[k], p.twist[k]);
    for (let k = 0; k < 3; k++) euler(local[ix[NECK[k]]], p.neck[k * 3], p.neck[k * 3 + 1], p.neck[k * 3 + 2]);
    euler(local[ix.Head], p.head[0], p.head[1], p.head[2]);
    local[ix.Jaw].setFromAxisAngle(Z, -p.jaw);
    // the tongue slides forward and hangs over the lower lip
    offset[ix.Tongue].x += 0.05 * p.tongue;
    offset[ix.Tongue].y -= 0.008 * p.tongue;
    local[ix.Tongue].setFromAxisAngle(Z, -0.5 * p.tongue);
    for (let k = 0; k < TAILS; k++) euler(local[this.tails[k]], p.tail[k * 2], p.tail[k * 2 + 1], 0);
    for (let s = 0; s < 2; s++) {
      // laid back: the ear turns back and out
      euler(local[this.ears[s]], 0.9 * p.ears, (s ? 0.35 : -0.35) * p.ears, (s ? 0.3 : -0.3) * p.ears);
    }
    // the shoulder blades swing about their tops, carrying the shoulder joints
    for (let s = 0; s < 2; s++) {
      const j = this.legs[2 + s].joint;
      const g = this.legs[2 + s].girdle;
      // the joint's place relative to the girdle stub's own joint, about the pivot (relative to Torso3)
      const fromT3 = _v1.copy(skel.rest[j]).sub(skel.rest[ix.Torso3]);
      const piv = this.bladePivot;
      const dx = fromT3.x - piv.x, dy = fromT3.y - piv.y, c = Math.cos(p.blade[s]), sn = Math.sin(p.blade[s]);
      const nx = piv.x + dx * c - dy * sn, ny = piv.y + dx * sn + dy * c;
      offset[j].set(nx - (skel.rest[g].x - skel.rest[ix.Torso3].x), ny - (skel.rest[g].y - skel.rest[ix.Torso3].y), restLocal[j].z);
    }
    // the girdles' stubs take the splay
    for (let k = 0; k < LEGS; k++) local[this.legs[k].girdle].setFromAxisAngle(X, this.legs[k].side * -p.legs[k].splay);

    // forward through the skeleton; the legs are solved as their girdles are reached
    for (let i = 0; i < n; i++) {
      const pa = skel.parent[i];
      if (pa < 0) { abs[i].copy(local[i]); pos[i].copy(offset[i]); continue; }
      const leg = this.legs.findIndex((l) => l.joint === i);
      if (leg >= 0) this.solveLeg(leg, p.legs[leg]);
      abs[i].multiplyQuaternions(abs[pa], local[i]);
      pos[i].copy(offset[i]).applyQuaternion(abs[pa]).add(pos[pa]);
    }
    void qb;
  }

  /** Two-bone IK in the girdle's plane; writes the leg's four local rotations. Called once the girdle is placed. */
  private solveLeg(k: number, L: Leg): void {
    const rig = this.legs[k];
    const { abs, pos, local, offset, skel } = this;
    const g = rig.girdle;
    // the girdle stub's frame in the dog's frame, and the hip or shoulder joint in it
    const gq = _q3.multiplyQuaternions(abs[skel.parent[g]], local[g]);
    const gp = _v2.copy(offset[g]).applyQuaternion(abs[skel.parent[g]]).add(pos[skel.parent[g]]);
    const jp = _v3.copy(offset[rig.joint]).applyQuaternion(gq).add(gp);
    // the foot's target, in the girdle's frame, relative to the joint
    const inv = _q4.copy(gq).invert();
    const tw = _v4.set(L.x, L.y, L.z).sub(jp).applyQuaternion(inv);
    const tb = _v5.set(L.x, L.y, L.z);
    const t = tw.lerp(tb, L.body);
    // the long bone above the foot: from the target back up to the hock or the wrist
    const ex = t.x - rig.l3 * Math.sin(L.da), ey = t.y + rig.l3 * Math.cos(L.da);
    let dx = ex, dy = ey;
    const far = Math.hypot(dx, dy) || 1e-6;
    const d = Math.min(rig.l1 + rig.l2 - 1e-4, Math.max(Math.abs(rig.l1 - rig.l2) + 1e-3, far));
    dx /= far; dy /= far;
    const along = (rig.l1 * rig.l1 - rig.l2 * rig.l2 + d * d) / (2 * d);
    // the stifle bends forward, the elbow back
    const off = Math.sqrt(Math.max(0, rig.l1 * rig.l1 - along * along)) * (rig.hind ? 1 : -1);
    const kx = dx * along - dy * off, ky = dy * along + dx * off;
    const mx = dx * d, my = dy * d;
    const a1 = down(kx, ky), a2 = down(mx - kx, my - ky);
    // each segment's turn from its rest angle, in the girdle's plane, made relative to the one above it
    const t1 = a1 - rig.r1, t2 = a2 - rig.r2, t3 = L.da - rig.r3, t4 = L.toe - rig.r4;
    local[rig.joint].setFromAxisAngle(Z, t1);
    local[rig.mid].setFromAxisAngle(Z, t2 - t1);
    local[rig.low].setFromAxisAngle(Z, t3 - t2);
    local[rig.foot].setFromAxisAngle(Z, t4 - t3);
  }
}

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const _q1 = new Quaternion(), _q2 = new Quaternion(), _q3 = new Quaternion(), _q4 = new Quaternion();
const _v1 = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _v4 = new Vector3(), _v5 = new Vector3();
