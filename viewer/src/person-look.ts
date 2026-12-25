// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// How each person is painted: the shader that makes cloth, skin, faces and hair from the row person-dress.ts wrote. The way a
// jacket, a face or a pair of jeans is painted in the modelled pose began as slop-newyork's.
import { flat } from './flat';
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, cross, dot, exp, float, floor, fract, frontFacing, fwidth, int, ivec2, length, max, mix, normalWorld, normalize, oneMinus, positionWorld, property, select, sin, smoothstep, step, texture,
  textureLoad, transformNormalToView, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import { FOLLOWED, beat, stepped } from './motion';
import { HANDS, TEX_W, Part, Set } from './person-body';
import { BodyLight, bodyOf, Kind, headAt, paintFoot, paintHair, paintHand, paintHead, type Bare } from './person-face';
import { HATS, handPoint } from './person-gear';
import { HEAD_TEXELS, type Kit } from './person-kit';
import { FOLD_H, FOLD_W, Fold, folds } from './person-figure';
import { ARM_SPREAD, LAID, WAIST } from './person-form';
import { ABREAST, ARM_OUT, FORE, HIP_X, UPPER, bindJoints } from './person-gait';
import { BONE, BONES } from './person-rig';
import { Cut, Low, ShoePaint, paintBag, paintBottom, paintDrape, paintHat, paintShoe, paintTop, type Paint } from './person-weave';
import { lampShape } from './lamplight';
import { mulberry, noiseTexture } from './noise';
import { TOP } from './brolly';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Whoever is nearer to the eye than this, metres, is seen without head, chest and shoulders: for one who looks out over arms of their own (ride.ts). */
export const blind = uniform(0);

const unpack = (f: N): N => {
  const b = floor(f.div(65536)), rg = f.sub(b.mul(65536)), g = floor(rg.div(256)), c = vec3(rg.sub(g.mul(256)), g, b).div(255);
  return c.mul(c);
};

// ------------------------------------------------------------------------------------------------ cloth

let cloth: THREE.DataArrayTexture | null = null;
/** How cloth lies: rg the slope across and up, b how deep. First a square of creases that repeats, most of them across; then the folds of bodies.bin, a picture for each kind of garment. */
function clothTexture(): THREE.DataArrayTexture {
  if (cloth) return cloth;
  const S = 256, h = new Float32Array(S * S), r = mulberry(77);
  for (let i = 0; i < 150; i++) {
    // one crease: a bent line with a crest beside a valley
    const cx = r() * S, cy = r() * S, a = (r() - 0.5) * 1.5 + (r() < 0.18 ? 1.3 : 0), L = 16 + r() * 60, w = 2.6 + r() * 5.5, bend = (r() - 0.5) * 0.02, amp = (0.4 + r() * 0.6) * w * 0.17, c = Math.cos(a), s = Math.sin(a), R = Math.ceil(L + w * 4);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const u = x * c + y * s, v = -x * s + y * c - bend * u * u;
      if (Math.abs(u) > L || Math.abs(v) > w * 3.5) continue;
      const k = ((Math.floor(cy) + y + S * 4) % S) * S + ((Math.floor(cx) + x + S * 4) % S);
      h[k] += amp * (1 - (u / L) ** 2) ** 2 * (Math.exp(-((v / w) ** 2)) - 0.7 * Math.exp(-(((v - w * 1.5) / w) ** 2)));
    }
  }
  // the square twice, for the others are twice as tall
  const layer = FOLD_W * FOLD_H * 4, d = new Uint8Array(layer + (folds?.length ?? layer * Fold.JACKET));
  if (folds) d.set(folds, layer); else for (let i = layer; i < d.length; i++) d[i] = 128;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const q = (i: number, j: number) => h[((j + S) % S) * S + ((i + S) % S)], k = (y * S + x) * 4;
    d[k] = Math.max(0, Math.min(255, 128 + (q(x + 1, y) - q(x - 1, y)) * 150));
    d[k + 1] = Math.max(0, Math.min(255, 128 + (q(x, y + 1) - q(x, y - 1)) * 150));
    d[k + 2] = Math.max(0, Math.min(255, 160 + q(x, y) * 60));
    d[k + 3] = 255;
  }
  d.copyWithin(layer / 2, 0, layer / 2);
  cloth = new THREE.DataArrayTexture(d, FOLD_W, FOLD_H, d.length / layer);
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping;
  cloth.magFilter = THREE.LinearFilter;
  cloth.minFilter = THREE.LinearMipmapLinearFilter;
  cloth.generateMipmaps = true;
  cloth.anisotropy = 4;
  cloth.needsUpdate = true;
  return cloth;
}

// ------------------------------------------------------------------------------------------------ shaders

/** Hats that sit so high that a man's hair shows at his temples. */
const GRIP = new THREE.Vector3(); handPoint(true, 0.09, 0.004, -0.030, GRIP); // where a bag's handle goes through a fist (person-gear.ts)
const MITRE = Object.keys(HATS).indexOf('mitre');
const HIGH = Object.entries(HATS).flatMap(([name, h], i) => (h.crown && (h.edge[1] >= 1.68 || name === 'mitre') ? [i] : []));
const HEART = vec3(0, 1.628, -0.012);
/** A crowd is one draw because everybody has every part there is: two hats, a skirt, a cloak, a veil. Of what somebody has not got on all points are nought and its triangles fold up
 *  to nothing, but each point was still dressed, bent and turned like the others: 37 to 41 in 100 of all points in Times Square. Now the first read of a point says so, and it is done.
 *  `?unworn=worked`: as before. */
const UNWORN = new URLSearchParams(globalThis.location?.search ?? '').get('unworn') !== 'worked';
export interface Tables { shapes: THREE.DataTexture; poses: THREE.DataTexture; looks: THREE.DataTexture; clock: N; /** how hard it rains on them, 0 to 1 */ rain: N; /** and how much snow lies on them */ snow: N; kit: Kit; /** where the sun is, for what throws their shadows */ sun?: N }

const qrot = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** Per person: pa = x y z yaw, pb = the two frames of the pose, how far between them, scale, pc = look, hands, a standing frame and how much of it. */
export const pa = () => attribute('pa', 'vec4') as N, pb = () => attribute('pb', 'vec4') as N, pc = () => attribute('pc', 'vec4') as N;
/** pt = how far they lean over to their right and back with what they ride, and how many rows of the poses they went on in this frame. */
const pt = () => attribute('pt', 'vec3') as N;
/** pm = how far they went in this frame, metres, and how far round (motion.ts). */
const pm = () => attribute('pm', 'vec4') as N;

const pose = (T: Tables, bone: N, k: number, row: N): N => textureLoad(T.poses, ivec2(row.mod(ABREAST).mul(BONES * 2).add(bone.mul(2)).add(k), row.div(ABREAST)), int(0));

/** The middle of the neck, which a head turns about. */
const NECK = vec3(0, 1.505, -0.022);
const qmul = (a: N, b: N): N => vec4(a.xyz.mul(b.w).add(b.xyz.mul(a.w)).add(cross(a.xyz, b.xyz)), a.w.mul(b.w).sub(dot(a.xyz, b.xyz)));
/** Where somebody looks while the rest of them stays as it is: for some seconds one way, then another; mostly ahead, and now and then down. `how` holds how
 *  far they turn at most (0 to 3) and a number of their own (people.ts). */
function glance(clock: N, how: N): N {
  const much = how.mod(4).toVar(), own = floor(how.div(4)).toVar(), t = clock.div(fract(own.mul(0.137)).mul(4).add(3.5)).add(own.mul(1.7)).toVar(), i = floor(t).toVar(), k = smoothstep(0, 0.28, fract(t)).toVar(); // (a second or two: a head that whips round is a smear on a slow computer)
  const luck = (n: N, by: number): N => fract(sin(n.mod(977).mul(12.9898).add(own.mul(by))).mul(4375.85)), side = (n: N): N => { const h = luck(n, 4.137).mul(2).sub(1).toVar(); return h.sign().mul(smoothstep(0.25, 1.05, abs(h))); };
  const yaw = mix(side(i.sub(1)), side(i), k).mul(much).mul(0.62).mul(0.5), nod = mix(smoothstep(0.80, 0.90, luck(i.sub(1), 7.31)), smoothstep(0.80, 0.90, luck(i, 7.31)), k).mul(0.34).sub(0.05).mul(much.min(1)).mul(0.5);
  return qmul(vec4(0, sin(yaw), 0, cos(yaw)), vec4(sin(nod), 0, 0, cos(nod)));
}

/** Whoever only stands or sits there is written once (`leave` in people.ts) and goes on by the clock: B.y under nought says how many rows their loop has and how long it takes, B.z where in
 *  it they are, C.w under nought that they have another way of holding their arms, from C.z on. Each has it half of the time, half a minute or so, and goes over in a second or two;
 *  before and after that it costs no more than one pose. Puts into B and C what they are for everybody else; 1 while they go over. */
function goesOn(T: Tables, B: N, C: N, far: boolean): N {
  const over = float(0).toVar();
  If(B.y.lessThan(0).or(C.w.lessThan(0)), () => {
    const base = B.x.toVar(), j = float(0).toVar(), next = float(0).toVar(), some = C.w.lessThan(0).toVar(), t = far ? float(0) : T.clock;
    If(B.y.lessThan(0), () => {
      const n = B.y.negate().toVar(), rows = n.mod(256).toVar(), u = fract(t.div(floor(n.div(256)).div(8)).add(B.z)).mul(rows).toVar();
      j.assign(floor(u).min(rows.sub(1))); next.assign(j.add(1).mod(rows)); B.z.assign(fract(u));
    });
    C.w.assign(0);
    If(some, () => {
      const own = floor(C.y.div(16384)).mod(256).toVar(), long = fract(own.mul(0.371)).mul(24).add(24).toVar(), f = fract(t.div(long).add(own.mul(0.597))).toVar(), e = float(1.6).div(long).toVar();
      const w = smoothstep(0, e, f).mul(oneMinus(smoothstep(0.5, e.add(0.5), f))).toVar();
      If(w.greaterThan(0.999), () => { base.assign(C.z); }).ElseIf(w.greaterThan(0.001), () => { C.w.assign(w); over.assign(1); });
      C.z.addAssign(j);
    });
    B.x.assign(base.add(j)); B.y.assign(base.add(next));
  });
  return over;
}

/** What a bone does to the body now: a turn and a shift; `look` is how the head is turned on its neck. */
function boneAt(T: Tables, bone: N, B: N, C: N, look?: N): { q: N; t: N } {
  const r0 = int(B.x.add(0.5)), r1 = int(B.y.add(0.5));
  const q = mix(pose(T, bone, 0, r0), pose(T, bone, 0, r1), B.z).toVar(), t = mix(pose(T, bone, 1, r0).xyz, pose(T, bone, 1, r1).xyz, B.z).toVar();
  If(C.w.greaterThan(0.001), () => {
    const s = int(C.z.add(0.5)), qs = pose(T, bone, 0, s).toVar();
    q.assign(mix(q, qs.mul(select(dot(q, qs).lessThan(0), float(-1), float(1))), C.w));
    t.assign(mix(t, pose(T, bone, 1, s).xyz, C.w));
  });
  if (look) If(bone.equal(int(BONE.HEAD)), () => { const w = normalize(q).toVar(); q.assign(qmul(w, look)); t.addAssign(qrot(w, NECK).sub(qrot(q, NECK))); });
  return { q: normalize(q), t };
}

/** Halfway between two poses each bone is turned halfway; were it also put halfway, the forearm of an arm that hangs in one pose and is bent in the other would lie half a metre
 *  from its elbow. So of the arm that a point is on (`b0` and `b1`: its bones) only the shoulder is put there, and the rest hangs from it: `between` in person-gait.ts is the same in
 *  numbers. What comes back mends what boneAt says of a bone. */
function arms(T: Tables, b0: N, b1: N, B: N, C: N): (bone: N, g: { q: N; t: N }) => { q: N; t: N } {
  const from = int(-1).toVar(), hand = int(-1).toVar(), t0 = vec3(0).toVar(), t1 = vec3(0).toVar(), t2 = vec3(0).toVar();
  If(C.w.greaterThan(0.001), () => {
    const m = select(b0.lessThan(int(BONE.UPPER_L)), b1, b0).toVar(), left = m.equal(int(BONE.UPPER_L)).or(m.equal(int(BONE.FORE_L))).or(m.equal(int(BONE.HAND_L))).toVar();
    If(left.or(m.equal(int(BONE.UPPER_R))).or(m.equal(int(BONE.FORE_R))).or(m.equal(int(BONE.HAND_R))), () => {
      from.assign(select(left, int(BONE.UPPER_L), int(BONE.UPPER_R))); hand.assign(select(left, int(BONE.HAND_L), int(BONE.HAND_R)));
      const r0 = int(B.x.add(0.5)), r1 = int(B.y.add(0.5)), r2 = int(C.z.add(0.5)), slim = C.y.mod(32).greaterThan(HANDS.length - 0.5), [m0, w0] = [false, true].map((f) => bindJoints(f)[BONE.UPPER_L]);
      const s = select(left, float(1), float(-1)).toVar(), J = select(slim, vec3(...w0.toArray()), vec3(...m0.toArray())).mul(vec3(s, 1, 1)).toVar(), down = vec3(s.mul(Math.sin(ARM_OUT)), -Math.cos(ARM_OUT), 0).toVar();
      const put = (r: N): N => qrot(pose(T, from, 0, r), J).add(pose(T, from, 1, r).xyz);
      const at = mix(mix(put(r0), put(r1), B.z), put(r2), C.w).toVar(), elbow = J.add(down.mul(UPPER)).toVar(), wrist = elbow.add(down.mul(FORE)).toVar();
      const q0 = boneAt(T, from, B, C).q.toVar(), q1 = boneAt(T, from.add(1), B, C).q.toVar(), q2 = boneAt(T, hand, B, C).q;
      t0.assign(at.sub(qrot(q0, J)));
      at.addAssign(qrot(q0, down.mul(UPPER))); t1.assign(at.sub(qrot(q1, elbow)));
      at.addAssign(qrot(q1, down.mul(FORE))); t2.assign(at.sub(qrot(q2, wrist)));
    });
  });
  return (bone, g) => ({ q: g.q, t: select(bone.equal(from), t0, select(bone.equal(from.add(1)).and(from.greaterThan(0)), t1, select(bone.equal(hand), t2, g.t))).toVar() });
}

/** What is left of the sky for whoever stands among others, by how high on them: bodies half a metre apart hide it from each other, and little of what light
 *  gets down there comes back up. `thick`: 0 alone, 1 among people who sit, 2 where some stand about, 3 in a throng; `up`: how much it faces the sky. */
export function thicket(thick: N, y: N, up: N): N {
  const deep = select(thick.equal(1), float(1.20), float(1.54)).sub(y).max(0), much = select(thick.lessThan(0.5), float(0), select(thick.equal(2), float(1.2), select(thick.equal(1), float(2.2), float(3.2))));
  return exp(deep.negate().mul(much).mul(oneMinus(up.clamp(0, 1).mul(0.35))));
}

const look = (T: Tables, k: number, row: N): N => textureLoad(T.looks, ivec2(int(k), row), int(0));

export function personMaterial(T: Tables, level: 0 | 1 | 2): THREE.MeshStandardNodeMaterial {
  const mat = solid(new THREE.MeshStandardNodeMaterial({ metalness: 0 })), near = level === 0, kit = T.kit;
  mat.userData.snow = false;
  // where a robe hangs open one sees its inside; from a few metres on
  if (level < 2) mat.side = THREE.DoubleSide; // where a sleeve meets the chest so few points leave a slit, and cloth behind it is better than sky
  const vP = varyingProperty('vec4', 'pP') as N, vN = varyingProperty('vec4', 'pN') as N, vU = varyingProperty('vec4', 'pU') as N, vA = varyingProperty('vec3', 'pA') as N, vW = varyingProperty('float', 'pW') as N, vX = varyingProperty('vec4', 'pX') as N, vM = varyingProperty('vec2', 'pM') as N;

  const stands = (cast: boolean): N => Fn((builder: { context: { pixelShare?: object } }) => {
    const at = attribute('at', 'vec4') as N, A = pa(), B = pb().toVar(), C = pc().toVar(), row = int(C.x.add(0.5)), which = int(at.z.add(0.5));
    const l0 = look(T, 0, row).toVar(), l1 = look(T, 1, row).toVar(), l9 = look(T, 9, row).toVar(), part = at.w.toVar(), isV = (k: number) => part.equal(k);
    const hands = C.y.mod(1024), right = floor(hands.div(32)), left = hands.sub(right.mul(32)), place = A.xyz.toVar(), swaps = goesOn(T, B, C, level === 2);
    const model = select(which.lessThan(Set.SHOE), select(which.lessThan(Set.HAIR), select(which.equal(Set.TOP), l0.x, l0.y), select(which.equal(Set.HAIR), l0.z, l0.w)),
      select(which.lessThan(Set.HAND_L), select(which.equal(Set.SHOE), l1.x, l1.y), select(which.lessThan(Set.BOTTOM), select(which.equal(Set.HAND_L), left, right), select(which.equal(Set.BOTTOM), l9.x, l9.y))));
    const first = int(at.x.add(0.5)).add(int(model.add(0.5)).mul(int(at.y.add(0.5)))).toVar(), tx = first.mod(TEX_W), ty = first.div(TEX_W);
    const shape = (k: number) => textureLoad(T.shapes, ivec2(tx.add(k), ty), int(0));
    const s0 = shape(0).toVar(), head = isV(Part.HEAD).or(isV(Part.EYE)).toVar();
    const dress = (): void => {
    const lH = look(T, 7, row).toVar(), l16 = look(T, 16, row).toVar(), eyes = glance(T.clock, floor(C.y.div(4096)).mod(1024)).toVar(), s1 = shape(1).toVar(), s2 = shape(2).toVar(), s3 = shape(3).toVar();
    // heads are kept another way; what is on them, on hands and on feet no weight changes, and hands only hang further out
    const same = isV(Part.HAIR).or(isV(Part.HAND)).or(isV(Part.SHOE)).toVar(), extra = vec4(s2.xyz, 0).toVar();
    const p = s0.xyz.add(select(same, vec3(s0.x.sign().mul(isV(Part.HAND).select(ARM_SPREAD, 0)), 0, 0), s2.xyz).mul(l1.z)).toVar(), n = s1.xyz.toVar(), code = int(s1.w.add(0.5).mod(32768)).toVar();
    // what lies on a head has the number of the point under it, and goes where that point goes
    const on = isV(Part.HAT).or(isV(Part.VEIL)).select(floor(s3.x), 0).toVar();
    If(head.or(on.greaterThan(0.5)), () => {
      const h = headAt(kit, T.clock, level, int(select(head, at.x, on.sub(1).mul(HEAD_TEXELS)).add(0.5)), select(head, at.y, float(0)), (k) => look(T, k, row), C.y);
      If(head, () => {
        p.assign(h.p); n.assign(h.n); s0.assign(vec4(h.at, h.sky)); extra.assign(h.extra);
        // a neck ends inside whatever it rises from
        p.xz.assign(p.xz.sub(vec2(0, -0.016)).mul(oneMinus(smoothstep(1.506, 1.468, h.at.y).mul(0.26))).add(vec2(0, -0.016)));
        // under a scarf ears and hair lie flat
        If(l16.z.greaterThan(0.1), () => { p.assign(p.sub(HEART).mul(oneMinus(smoothstep(-0.002, 0.018, h.crease).mul(level ? 0.16 : 0.07))).add(HEART)); p.x.subAssign(p.x.sign().mul(abs(h.at.x).sub(0.0725).max(0))); });
        s3.assign(vec4(0, h.uv, h.crease)); s2.w.assign(smoothstep(1.545, 1.475, h.at.y)); code.assign(BONE.HEAD + BONE.CHEST * 32 + BONE.HEAD * 1024);
      }).Else(() => { p.addAssign(h.p.sub(h.at).mul(isV(Part.HAT).select(1, smoothstep(1.505, 1.545, p.y)))); });
    });
    // cloth is rumpled finer than so few points can follow: they would make ribs of it
    if (level) If(isV(Part.TOP).or(isV(Part.SLEEVE)), () => { const chest = isV(Part.TOP).select(smoothstep(1.42, 1.33, s0.y), 0.6); n.assign(normalize(vec3(n.x, n.y.mul(oneMinus(chest.mul(0.8))), n.z))); });
    // nor does hair lie as smooth as a cap
    if (level) If(isV(Part.HAIR), () => { const own = look(T, 5, row).w.mul(31), lump = sin(s3.y.mul(23).add(own)).add(sin(s3.y.mul(51).sub(own).add(s0.y.mul(70)))).add(sin(s0.y.mul(95).add(own.mul(1.7)))); p.addAssign(n.mul(lump.mul(0.0032).mul(oneMinus(s3.w.clamp(0, 1))))); });
    // a robe that was laid on them (laid in person-cloth.ts) is not led by anything under it
    const free = isV(Part.DRAPE).or(isV(Part.SKIRT)).and(s3.w.greaterThan(LAID - 0.6)).toVar();
    const y0 = s0.y.toVar(), ease = look(T, 8, row).x.toVar(), loose = select(on.greaterThan(0.5), float(0), floor(s3.x).div(1000)).toVar();
    // which folds it has and how deep, and how far the knee or the elbow is bent
    const folds = floor(s1.w.add(0.5).div(32768)).toVar();
    If(folds.greaterThan(0.5).and(head.not()).and(same.not()), () => {
      const kind = folds.mod(16), bend = float(0).toVar();
      extra.assign(vec4(2, kind, floor(folds.div(16)).div(8), 0));
      if (near) {
        If(isV(Part.SLEEVE).or(isV(Part.PANTS)), () => {
          const u = select(isV(Part.SLEEVE), select(s0.x.greaterThan(0), int(BONE.UPPER_L), int(BONE.UPPER_R)), select(s0.x.greaterThan(0), int(BONE.THIGH_L), int(BONE.THIGH_R))).toVar();
          const upper = qrot(boneAt(T, u, B, C).q, vec3(0, 1, 0)), fore = qrot(boneAt(T, u.add(1), B, C).q, vec3(0, 1, 0));
          bend.assign(smoothstep(0.92, 0.10, dot(upper, fore)));
        });
      }
      extra.w.assign(bend);
    }).ElseIf(isV(Part.TOP).or(isV(Part.DRAPE)), () => { extra.assign(vec4(2, 0, 0, 0)); });
    // high on a top it is something else: how near the arm hole is
    If(isV(Part.TOP).or(isV(Part.DRAPE).and(loose.greaterThan(0.001))).and(y0.greaterThan(WAIST)), () => {
      if (level === 1) p.subAssign(n.mul(smoothstep(1.0, 0.6, loose)).mul(step(0.001, loose)).mul(0.022)); // so few points cut corners, and the chest would come through the sleeve
      extra.assign(vec4(loose, extra.yzw)); loose.assign(0);
    });
    // the plain head comes through hair this coarse unless it stands off a little
    if (level) If(isV(Part.HAIR), () => { p.addAssign(n.mul(smoothstep(0.7, 0.2, s3.w)).mul(0.0055)); });
    // hair lies flat under a hat, though not in a hood
    const worn = (high: number) => HIGH.map((k) => l0.w.sub(k).abs().lessThan(0.5)).reduce((x, y) => x.or(y)).select(float(high), float(0)).add(l0.w.sub(MITRE).abs().lessThan(0.5).select(0.012, 0));
    If(isV(Part.HAIR).and(l0.w.greaterThan(0.5)).and(l16.z.lessThan(0.5)), () => { const up = worn(0.040).toVar(); p.assign(p.sub(vec3(0, 1.63, -0.012)).mul(mix(float(1), float(0.82), smoothstep(up.add(1.622), up.mul(0.8).add(1.672), p.y))).add(vec3(0, 1.63, -0.012))); });
    // under a hood only what shows at the brow keeps its height; long hair falls behind a hood that lies on the back
    If(isV(Part.HAIR).and(l16.z.greaterThan(0.9)), () => { const mid = vec3(0, 1.63, -0.012); p.assign(p.sub(mid).mul(oneMinus(smoothstep(0.075, 0.035, p.z).mul(smoothstep(1.56, 1.62, p.y)).mul(0.13))).add(mid)); });
    If(isV(Part.HAIR).and(l16.z.lessThan(0.5)).and(abs(look(T, 7, row).y.sub(1.5)).lessThan(0.6)), () => { p.z.subAssign(smoothstep(1.575, 1.50, p.y).mul(smoothstep(0.0, -0.03, p.z)).mul(0.062)); });
    // whatever is worn below keeps inside what hangs over it, and trousers go into boots
    If(isV(Part.PANTS).or(isV(Part.SKIRT)).or(isV(Part.LEG)).and(free.not()), () => {
      const open = step(9.5, look(T, 11, row).w).toVar();
      p.subAssign(vec3(n.x.mul(step(0.002, abs(p.x))), n.yz).mul(smoothstep(lH.x.sub(0.014), lH.x.add(0.018), y0).mul(step(lH.x, 0.8).mul(0.006).add(0.012)).mul(mix(float(1), float(0.3), open)).mul(step(0.001, ease))));
      const axis = vec2(p.x.sign().mul(HIP_X), -0.004).toVar();
      If(isV(Part.SKIRT), () => { p.xz.mulAssign(oneMinus(smoothstep(lH.x.sub(0.01), lH.x.add(0.05), y0).mul(0.07))); });
      If(isV(Part.LEG), () => { const end = fract(look(T, 11, row).z).mul(2); p.xz.assign(mix(p.xz, axis, smoothstep(end.min(lH.x), end.min(lH.x).add(0.07), y0).mul(0.45))); });
      If(isV(Part.PANTS).and(lH.x.lessThan(0.8)).and(open.lessThan(0.5)), () => { p.xz.assign(mix(p.xz, axis, smoothstep(lH.x.sub(0.13), lH.x.add(0.05), y0).mul(0.34))); });
      If(isV(Part.PANTS).and(l16.x.greaterThan(0.1)), () => { p.xz.assign(mix(p.xz, axis, smoothstep(l16.x.add(0.03), l16.x.sub(0.03), p.y).mul(0.5))); });
    });
    // an umbrella opens: from a roll along its stick, its ribs go out
    If(isV(Part.BAG).and(look(T, 15, row).y.greaterThan(6.5)), () => {
      const at = fract(look(T, 15, row).y), open = smoothstep(at, at.add(0.07), T.rain), out = p.xz.sub(vec2(TOP[0], TOP[2])).toVar(), q = length(out).div(0.49).toVar(), far = open.mul(open).mul(float(3).sub(open.mul(2)));
      p.assign(mix(vec3(...TOP).add(vec3(out.x.mul(0.07), q.mul(-0.54), out.y.mul(0.07).add(q.mul(0.082)))), p, far));
      // clear ones are drawn apart (brolly.ts)
      if (level < 2) If(floor(look(T, 15, row).y.div(10)).equal(1), () => { p.assign(vec3(...TOP)); });
    });
    // far off nothing else is carried
    if (level > 1) If(isV(Part.BAG).and(look(T, 15, row).y.lessThan(6.5)), () => { p.assign(vec3(0.05, 1, 0.05)); });
    // a bare waist goes into whatever begins there
    If(isV(Part.TOP).and(look(T, 5, row).x.equal(Cut.SWIM)), () => { p.xz.mulAssign(oneMinus(smoothstep(1.018, 0.985, y0).mul(0.08))); });
    // and a shirt inside a cloak
    If(isV(Part.TOP).and(l9.y.greaterThan(0.5)), () => { const lay = look(T, 14, row).w; p.xz.mulAssign(oneMinus(smoothstep(1.40, 1.15, y0).mul(select(abs(lay.sub(0.3)).lessThan(0.05), float(0.26), select(abs(lay.sub(0.4)).lessThan(0.05), float(0.07), select(abs(lay.sub(0.5)).lessThan(0.05), smoothstep(0.26, 0.42, y0).mul(0.24), float(0))))))); });
    // its shoulders and upper sleeves keep under the wide gown over them
    If(isV(Part.TOP).or(isV(Part.SLEEVE)).and(y0.greaterThan(1.15)), () => { const lay = look(T, 14, row).w; p.subAssign(n.mul(smoothstep(1.15, 1.25, y0).mul(smoothstep(0.055, 0.095, abs(p.x))).mul(select(abs(lay.sub(0.4)).greaterThan(0.05).and(abs(lay.sub(0.4)).lessThan(0.15)), float(0.026), float(0))))); });
    // a strap or a shawl lies on whatever is worn under it, and over a woman's chest; a hood that is up is not also down
    If(isV(Part.STRAP).or(isV(Part.BAG)).or(isV(Part.DRAPE)).and(free.not()), () => { p.xz.addAssign(normalize(p.xz).mul(ease.sub(0.013).max(0).add(isV(Part.STRAP).select(l16.z.mul(0.022).mul(smoothstep(1.20, 1.27, p.y)).add(look(T, 6, row).w.mul(smoothstep(1.13, 1.20, p.y)).mul(smoothstep(1.37, 1.29, p.y)).mul(smoothstep(0.0, 0.05, p.z)).mul(0.020)), 0)).mul(select(isV(Part.DRAPE), step(1.05, p.y), smoothstep(0.80, 0.95, p.y).mul(1.3))).mul(isV(Part.DRAPE).select(oneMinus(smoothstep(1.44, 1.50, p.y).mul(0.5)), 1)))); });
    If(isV(Part.VEIL), () => { p.xz.addAssign(normalize(p.xz).mul(ease.sub(0.010).max(0).mul(smoothstep(1.54, 1.46, p.y)))); });
    If(isV(Part.COLLAR).and(l16.z.greaterThan(0.5)), () => { p.assign(vec3(0, 1.45, -0.01)); });
    // what only throws a shadow keeps under the skin of who is drawn in full
    if (level) p.addAssign(n.mul(level === 1 ? select(C.y.mod(4096).greaterThan(2047), select(free, float(-0.022), float(-0.004)), float(0.0025)) : 0.006));
    if (level) If(isV(Part.VEIL), () => { p.addAssign(n.mul(level === 1 ? 0.007 : 0.014)); });
    if (level > 1) If(isV(Part.HAT), () => { p.addAssign(n.mul(0.007)); });
    If(head.or(isV(Part.HAIR)).or(isV(Part.HAT)).or(isV(Part.VEIL).and(p.y.greaterThan(1.52))), () => { p.assign(p.sub(vec3(0, 1.52, -0.012)).mul(l1.w).add(vec3(0, 1.52, -0.012))); });
    const wb = s2.w.toVar(), wc = fract(s3.x).toVar(), wa = oneMinus(wb.add(wc)).toVar(), b1 = code.div(32).mod(32).toVar(), b2 = code.div(1024).toVar(), hung = arms(T, code.mod(32), b1, B, C);
    // (a collar stays as it lies while the neck turns in it, and a neck turns the less the lower down)
    const looks = select(isV(Part.COLLAR).or(isV(Part.TOP)), vec4(0, 0, 0, 1), select(head, normalize(mix(vec4(0, 0, 0, 1), eyes, smoothstep(1.470, 1.545, y0))), eyes)).toVar(), a = hung(code.mod(32), boneAt(T, code.mod(32), B, C, looks)), out = qrot(a.q, p).add(a.t).mul(wa).toVar(), no = qrot(a.q, n).mul(wa).toVar(), axis = isV(Part.HAIR).select(extra.xyz, vec3(0, 1, 0)).toVar(), up = qrot(a.q, axis).mul(wa).toVar();
    // straight out from the leg, or from both side by side
    const from = isV(Part.PANTS).select(p.x.sign().mul(HIP_X), p.x.clamp(-HIP_X, HIP_X)), ray = vec3(p.x.sub(from), 0, p.z), rad = ray.div(length(ray).max(0.001)).toVar(), away = qrot(a.q, rad).mul(wa).toVar();
    const more = (b: N, w: N) => If(w.greaterThan(0.002), () => {
      const g = hung(b, boneAt(T, b, B, C, looks));
      out.addAssign(qrot(g.q, p).add(g.t).mul(w)); no.addAssign(qrot(g.q, n).mul(w)); up.addAssign(qrot(g.q, axis).mul(w)); away.addAssign(qrot(g.q, rad).mul(w));
    });
    // cloth over the knees goes with the shins from there down
    const shin = isV(Part.TOP).or(isV(Part.SKIRT)).or(isV(Part.DRAPE)).select(smoothstep(0.60, 0.40, y0), 0).mul(select(b1.equal(BONE.THIGH_L), 1, 0)).toVar();
    more(b1, wb.mul(oneMinus(shin)));
    // a shoulder turns about its joint, part of the way with the arm: halfway between two places it would cave in when the arm goes up
    const b0 = code.mod(32).toVar(), arm = max(b0, b1).toVar();
    If(b0.add(b1).equal(arm.add(BONE.CHEST)).and(arm.equal(BONE.UPPER_L).or(arm.equal(BONE.UPPER_R))).and(wb.greaterThan(0.002)).and(wa.greaterThan(0.002)), () => {
      const c = boneAt(T, int(BONE.CHEST), B, C), g = hung(arm, boneAt(T, arm, B, C)), all = wa.add(wb).toVar(), k = select(b0.equal(BONE.CHEST), wb, wa).div(all).mul(oneMinus(smoothstep(1.395, 1.455, p.y).mul(0.75))).toVar(), s = select(arm.equal(BONE.UPPER_L), float(1), float(-1)).toVar(), J = vec3(s.mul(0.172), 1.401, -0.015).toVar();
      // the way round it went up: outward and ahead, never through the ribs
      const r = g.q.xyz.mul(c.q.w).sub(c.q.xyz.mul(g.q.w)).sub(cross(c.q.xyz, g.q.xyz)), way = select(dot(c.q, g.q).add(r.z.mul(s).mul(0.4)).sub(r.x.mul(0.3)).lessThan(0), float(-1), float(1)), q = normalize(mix(c.q, g.q.mul(way), k)).toVar();
      out.assign(mix(qrot(c.q, J).add(c.t), qrot(g.q, J).add(g.t), k).add(qrot(q, p.sub(J))).mul(all)); no.assign(qrot(q, n).mul(all)); up.assign(qrot(q, axis).mul(all));
    });
    more(b2, wc.mul(oneMinus(shin)));
    // what is held in a hand hangs straight down from it, whichever way the hand is turned; before the body its flat side is to them
    If(isV(Part.BAG).or(isV(Part.STRAP)).and(b0.equal(BONE.HAND_R)), () => {
      const at0 = vec3(float(GRIP.x).add(l1.z.mul(ARM_SPREAD)).negate(), GRIP.y, GRIP.z).toVar(), fist = qrot(a.q, at0).add(a.t).toVar(), flat = qrot(a.q, vec3(1, 0, 0)).toVar(), before = smoothstep(0.20, 0.10, abs(fist.x)).mul(smoothstep(0.04, 0.12, fist.z));
      const x = normalize(mix(normalize(vec3(flat.x.add(0.001), 0, flat.z)), vec3(0, 0, 1), before)).toVar(), z = cross(x, vec3(0, 1, 0)).toVar(), d = p.sub(at0).toVar();
      out.assign(fist.add(x.mul(d.x)).add(z.mul(d.z)).add(vec3(0, d.y, 0))); no.assign(x.mul(n.x).add(z.mul(n.z)).add(vec3(0, n.y, 0)));
    });
    If(shin.greaterThan(0.01), () => { more(b1.add(1), wb.mul(shin)); more(b2.add(1), wc.mul(shin)); });
    // and falls: where a leg lies down, what stood off it comes to rest on it, and hangs at its sides
    If(loose.greaterThan(0.001), () => {
      const lie = smoothstep(0.92, 0.35, normalize(up).y).mul(loose).toVar(), nn = away;
      // below a bent knee it hangs from the knee, and no longer from the hips
      If(shin.greaterThan(0.3).and(loose.greaterThan(0.03)), () => { const lap = smoothstep(0.90, 0.40, qrot(boneAt(T, b1, B, C).q, vec3(0, 1, 0)).y); lie.assign(max(lie, lap.mul(loose).mul(0.62))); });
      out.subAssign(nn.mul(lie)); out.y.subAssign(lie.mul(oneMinus(abs(nn.y)).mul(0.55)));
    });
    out.y.assign(max(out.y, float(0.010)).toVar());
    const tilt = pt(), cr = cos(tilt.x), sr = sin(tilt.x), cp = cos(tilt.y), sp = sin(tilt.y), over = (v: N) => { const x = v.x.mul(cr).sub(v.y.mul(sr)), y = v.y.mul(cr).add(v.x.mul(sr)); return vec3(x, y.mul(cp).add(v.z.mul(sp)), v.z.mul(cp).sub(y.mul(sp))); };
    const cs = cos(A.w), sn = sin(A.w), turn = (q: N) => { const v = over(q); return vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn))); };
    vP.assign(vec4(select(free, vec3(s3.y, s3.z, s3.w.sub(LAID).mul(0.5)), s0.xyz), s0.w));
    vU.assign(vec4(s3.yz, select(free, float(0.05), s3.w), at.w));
    vN.assign(vec4(turn(normalize(no)), thicket(floor(C.y.div(4194304)), out.y.mul(B.w), no.y)));
    vA.assign(turn(up));
    vW.assign(C.x);
    vX.assign(vec4(extra.xy, select(free, float(0), extra.z), extra.w));
    place.assign(turn(out).mul(B.w).add(A.xyz));
    // For the sun's maps: a leg is thinner than a pixel of the second one, and its shadow would be lost between the feet and the shadow of the body. So what throws
    // it is broader by about half a pixel (`stout` in people.ts), but only across the light, and as much further from it, so that nobody's own skin is in its shade.
    if (cast && T.sun) { const m = normalize(vN.xyz), s = T.sun; place.addAssign(m.sub(s.mul(dot(m, s))).sub(s.mul(0.7)).mul(pt().z)); }
    // where this point was in the last frame: they stood elsewhere, and near by it is seen that the limb it is on hung otherwise too. That goes by the one
    // bone which moves it most. Only for the eye's picture (temporal.ts), not for a shadow or a mirror.
    if (!cast && FOLLOWED && builder.context.pixelShare) {
      const M = pm().toVar(), was = out.toVar();
      if (level < 2) If(abs(tilt.z).greaterThan(0.001), () => {
        const b = select(wb.greaterThan(wa), b1, code.mod(32)).toVar(), g = boneAt(T, b, B, C), h = boneAt(T, b, vec4(B.xy, B.z.sub(tilt.z), B.w), C);
        was.addAssign(qrot(h.q, p).add(h.t).sub(qrot(g.q, p)).sub(g.t));
      });
      // Nor was their head turned as it is now: that goes by the clock, also of those of whom nothing else moves, and a face three metres off went a finger's breadth a frame
      // over its own past: two pairs of eyes, one paler than the other.
      if (!level) {
        const up = select(code.mod(32).equal(int(BONE.HEAD)), wa, select(b1.equal(int(BONE.HEAD)), wb, float(0))).toVar();
        If(up.greaterThan(0.01).and(beat.since.greaterThan(0)), () => {
          const none = vec4(0, 0, 0, 1), old = glance(T.clock.sub(beat.since), floor(C.y.div(4096)).mod(1024)).toVar();
          const then = select(isV(Part.COLLAR).or(isV(Part.TOP)), none, select(head, normalize(mix(none, old, smoothstep(1.470, 1.545, y0))), old)).toVar(), from = p.sub(NECK).toVar();
          was.addAssign(qrot(boneAt(T, int(BONE.HEAD), B, C).q, qrot(then, from).sub(qrot(looks, from))).mul(up));
        });
      }
      const c = cos(M.w), s = sin(M.w), then = turn(was).toVar();
      vM.assign(stepped(place, place.sub(vec3(then.x.mul(c).sub(then.z.mul(s)), then.y, then.z.mul(c).add(then.x.mul(s))).mul(B.w).add(A.xyz).sub(M.xyz))));
      // (an arm on its way from one pose to another goes too far to be followed by one bone's rows: only that it moves is said)
      if (!level) { const arm = (b: N): N => b.greaterThanEqual(int(BONE.UPPER_L)).and(b.lessThanEqual(int(BONE.FORE_R))).or(b.greaterThanEqual(int(BONE.HAND_L))); If(swaps.greaterThan(0).and(arm(code.mod(32)).or(arm(b1))), () => { vM.assign(vec2(1e4)); }); }
    }
    // A strap, and a hood or collar on the back, lie on cloth that swells as it likes: they are drawn a little nearer, along the line of sight, so they never sink in.
    // So is a robe that was laid over a gown, by less than a finger.
    if (level < 2) place.addAssign(normalize(cameraPosition.sub(place)).mul(select(isV(Part.STRAP), float(0.045), select(free.and(isV(Part.DRAPE)), float(0.008), select(isV(Part.COLLAR), smoothstep(1.50, 1.45, y0).mul(smoothstep(-0.03, -0.06, s0.z)).mul(0.035).add(0.016), float(0))))));
    // and the neck of a robe lies over that collar
    if (level < 2) place.addAssign(normalize(cameraPosition.sub(place)).mul(select(free.and(isV(Part.DRAPE)), smoothstep(1.42, 1.46, s0.y).mul(0.022), float(0))));
    };
    if (UNWORN) If(head.or(abs(s0).dot(vec4(1)).greaterThan(0)), dress); else dress();
    return place;
  })();
  mat.positionNode = stands(false);
  if (level && T.sun) (mat as unknown as { castShadowPositionNode: N }).castShadowPositionNode = stands(true);

  // what the painting leaves for the light
  const row = int(vW.add(0.5)), l = (k: number) => look(T, k, row);
  const part = floor(vU.w.add(0.5)), q = vP.xyz, sky = vN.w, inside = level < 2 ? frontFacing.not() : float(0).greaterThan(1), ao = (level < 2 ? select(inside, max(vP.w, 0.75), vP.w) : vP.w).mul(sky), is = (k: number) => part.equal(k);
  const rough = property('float', 'oR'), slope = property('vec2', 'oS'), worn = property('vec3', 'oC'), kinds = property('vec3', 'oK');

  // what throws a robe's shadow has far fewer points than the robe: in a steep fold its corners would lie before the cloth and darken it in steps
  if (level < 2) mat.receivedShadowPositionNode = positionWorld.add(normalize(vN.xyz).mul(select(is(Part.DRAPE).or(is(Part.SKIRT)).and(inside.not()), float(0.05), float(0)))) as never;

  mat.colorNode = Fn(() => {
    const lC = l(2).toVar(), lE = l(4).toVar(), lF = l(5).toVar(), lG = l(6).toVar(), lH = l(7).toVar(), foot = floor(l(11).z).toVar();
    const facing = dot(normalize(vN.xyz), normalize(cameraPosition.sub(positionWorld))).clamp(0, 1).toVar();
    const c = vec3(0.5).toVar(), ax = abs(q.x).toVar(), y = q.y.toVar(), w = max(fwidth(y), 0.00035).toVar(), seed = lF.w, bared = float(0).toVar();
    const front = smoothstep(0.02, 0.06, q.z).toVar();
    const edge = (d: N, soft: N | number = 0) => smoothstep(w.add(soft), w.negate().sub(soft), d); // 1 where d < 0
    const line = (d: N, half: number) => smoothstep(w.mul(1.2).add(half), float(half).sub(w.mul(0.2)).max(0), abs(d)).mul(clamp(float(half * 2.5).div(w), 0.15, 1));
    const fine = near ? smoothstep(0.0035, 0.0012, w).toVar() : float(0);
    rough.assign(0.86);
    slope.assign(vec2(0));
    kinds.assign(vec3(0));
    const uv = vU.xy, fuzz = near ? texture(noiseTexture(), uv.mul(9.5).add(seed)).b.toVar() : float(0.5);

    // skin is less yellow than a picture of it
    const tone = unpack(lC.x), flesh = mix(vec3(dot(tone, vec3(0.3, 0.6, 0.1))), tone, 1.06).max(0.005).mul(0.94).toVar();
    If(is(Part.HEAD).or(is(Part.EYE)).not(), () => { flesh.assign(bodyOf(flesh)); });

    const K: Paint = { l, unpack, c, flesh, rough, slope, uv, q, ax, y, w, front, seed, fuzz, fine, near, facing, is, edge, line, bared, hole: vX.x, laid: vU.z.lessThan(0.06).and(part.equal(Part.DRAPE)) }, B: Bare = { ...K, kit, clock: T.clock, x: vX, crease: vU.z, kinds, level };
    If(is(Part.TOP).or(is(Part.SLEEVE)).or(is(Part.COLLAR)), () => { paintTop(K); })
      .ElseIf(is(Part.PANTS).or(is(Part.SKIRT)), () => { paintBottom(K);
    }).ElseIf(is(Part.LEG).or(is(Part.ARM)).or(is(Part.HAND)), () => {
      c.assign(flesh);
      rough.assign(0.60);
      If(is(Part.LEG), () => {
        c.mulAssign(oneMinus(smoothstep(0.03, 0.0, abs(y.sub(0.50))).mul(smoothstep(0.0, 0.04, q.z)).mul(0.10)));
        // socks, in shoes that hide the foot
        c.assign(mix(c, unpack(lE.w), step(y, mix(float(0.165), float(0.118), lG.w)).mul(foot.lessThan(ShoePaint.FLAT).or(foot.greaterThan(ShoePaint.SLIPPER)).select(1, 0))));
        If(lE.z.greaterThan(-0.5), () => { c.assign(mix(unpack(lE.z), unpack(lC.x), facing.pow(2).mul(0.16))); });
        kinds.x.assign(1);
      }).ElseIf(is(Part.HAND), () => { paintHand(B); }).Else(() => { kinds.x.assign(1); });
    }).ElseIf(is(Part.HEAD).or(is(Part.EYE)), () => { paintHead(B);
    }).ElseIf(is(Part.HAIR), () => { paintHair(B);
    }).ElseIf(is(Part.HAT).or(is(Part.VEIL)), () => { paintHat(K); })
      .ElseIf(is(Part.SHOE), () => { paintShoe(K, near ? (skin) => paintFoot(B, skin) : undefined); })
      .ElseIf(is(Part.DRAPE), () => { paintDrape(K); })
      .ElseIf(is(Part.PHONE), () => { c.assign(vec3(0.012)); rough.assign(0.18); })
      .Else(() => { paintBag(K); });

    kinds.x.assign(max(kinds.x, bared));
    // cloth creases: finer than the mesh, and the light and dark they make
    const cloth_ = part.lessThan(Part.LEG - 0.5).or(is(Part.HAT)).or(is(Part.BAG)).or(part.greaterThan(Part.STRAP + 0.5)).select(1, 0).mul(select(is(Part.PANTS).and(lF.y.equal(Low.TIGHT)), float(0.35), float(1))).mul(oneMinus(bared)).toVar();
    const amt = select(is(Part.VEIL), float(0.22), vU.z).mul(cloth_).toVar(), weft = float(1).toVar();
    if (near) {
      const tile = (v: N): N => texture(clothTexture(), vec2(v.x, v.y.mul(0.5))).depth(int(0));
      const a = tile(uv.mul(1.9).add(vec2(seed.mul(0.37), seed.mul(0.61)))), b = tile(vec2(uv.x.mul(4.75), uv.y.mul(4.1)).add(seed.mul(0.23)));
      slope.addAssign(a.rg.sub(0.502).mul(1.5).add(b.rg.sub(0.502).mul(0.55)).mul(amt)); weft.assign(a.b);
    }
    // so many of a crowd are seen from ten or thirty metres that they need them too
    {
      // the folds of the garment itself, unrolled: round it from the middle of the back, and down from its top
      const sleeve = is(Part.SLEEVE), pants = is(Part.PANTS), skirt = is(Part.SKIRT), scarf = is(Part.VEIL), laid = is(Part.DRAPE), wide = vX.y.greaterThan(14.5), kind = select(wide, float(Fold.SKIRT), floor(vX.y.add(0.5))).toVar(), way = select(sleeve, uv.x.sign(), select(pants, q.x.sign(), select(is(Part.TOP), fract(seed.mul(7.31)).sub(0.5).sign(), float(1)))).toVar(), belt = select(skirt, select(lH.x.greaterThan(1.2), float(1.285), float(1.02)), float(1.50));
      const round = select(sleeve, uv.x.div(0.05).sub(way.mul(7)), select(pants, uv.x.div(0.075).sub(4), select(laid, uv.x.div(0.22), select(scarf, uv.x.div(mix(float(0.095), float(0.17), smoothstep(0.1, 0.5, uv.y))), select(wide, uv.x.mul(0.5), uv.x).sub(floor(uv.x.div(10).add(0.5)).mul(10)).div(0.16754).mul(way))))).div(6.28318).add(0.5);
      const down = select(sleeve, uv.y.div(0.56), select(pants, float(1.02).sub(y).div(0.97), select(laid, float(1.50).sub(y).div(1.42), select(scarf, vU.z, belt.sub(y).div(belt.sub(select(skirt, fract(l(11).z).mul(2), lH.x)).max(0.1)))))).clamp(0.003, 0.997);
      const at = (k: N): N => texture(clothTexture(), vec2(round, down)).depth(int(k)).rgb, lies = at(kind), fold = (near ? mix(lies, at(kind.add(sleeve.or(pants).select(1, 0))), vX.w) : lies).sub(0.502).toVar(), much = vX.z.mul(cloth_).toVar();
      slope.addAssign(fold.rg.mul(vec2(way, 1)).mul(near ? 2.4 : 3.2).mul(much));
      c.mulAssign(fold.b.mul(near ? 1.5 : 2.4).mul(much).add(1).clamp(0.45, 1.2));
    }
    if (near) {
      slope.addAssign(vec2(fuzz.sub(0.5), 0).mul(cloth_).mul(0.10));
      c.mulAssign(mix(float(1), weft.mul(1.1).add(0.31).min(1.12), amt.min(1).mul(0.75)));
      // wool and cotton are never one flat colour
      c.mulAssign(mix(float(1), fuzz.mul(0.5).add(0.75), cloth_.mul(select(lF.y.equal(Low.JEANS).and(is(Part.PANTS)), float(0.8), float(0.24)))));
    }
    // snow falls on what faces up: hat, hair and shoulders, unless there is an umbrella over them; more on those who have been out longer
    If(T.snow.greaterThan(0.001), () => {
      const roof = is(Part.BAG).toVar(), cover = step(6.5, l(15).y).toVar(), high = smoothstep(1.02, 1.30, y).mul(0.75).add(0.25);
      const on = select(is(Part.HAT).or(is(Part.VEIL).and(uv.y.greaterThan(0.006))).or(roof), float(1), select(is(Part.HAIR), select(l(0).w.greaterThan(0.5), float(0), float(0.8)), select(part.lessThan(Part.SLEEVE + 0.5).or(is(Part.DRAPE)).or(is(Part.STRAP)), high, select(is(Part.SHOE), float(0.5), float(0))))).mul(select(roof, float(1), oneMinus(cover))).toVar();
      const much = T.snow.mul(fract(seed.mul(3.7)).mul(0.6).add(0.4)).mul(on).toVar(), grain = near ? texture(noiseTexture(), q.xz.add(q.y.mul(0.7)).mul(17).add(seed)).b.sub(0.5).mul(0.55).add(texture(noiseTexture(), q.xz.mul(4.1).sub(seed)).b.sub(0.5).mul(0.35)) : level === 1 ? fract(sin(dot(floor(q.mul(70)), vec3(12.99, 41.7, 78.23))).mul(4375.85)).sub(0.5).mul(0.62) : float(0);
      const white = smoothstep(float(0.98).sub(much.mul(0.46)), float(1.30).sub(much.mul(0.42)), normalize(vN.xyz).y.add(grain)).mul(much.mul(3).min(1)).mul(0.92).toVar();
      c.assign(mix(c, vec3(0.78, 0.82, 0.88), white));
      rough.assign(mix(rough, float(0.95), white));
      kinds.x.mulAssign(oneMinus(white));
    });
    const grazing = oneMinus(facing);
    c.mulAssign(grazing.pow(3).mul(0.30).mul(cloth_).add(1));
    if (level < 2) c.mulAssign(select(inside, float(0.80), float(1)));
    worn.assign(c.mul(vP.w.mul(0.45).add(0.55)).mul(sky.mul(0.86).add(0.14)));
    return worn;
  })();
  mat.normalNode = Fn(() => {
    const n = normalize(vN.xyz).toVar();
    {
      const t = normalize(cross(vA, n).add(vec3(1e-5, 0, 0))), b = cross(n, t);
      n.assign(normalize(n.sub(t.mul(slope.x)).sub(b.mul(slope.y))));
    }
    if (level < 2) n.mulAssign(select(inside, float(-1), float(1)));
    return transformNormalToView(n);
  })();
  // under an open jacket there is a shirt as far as the belt, and nothing behind the gap of a waistcoat; hair ends in strands, not in an edge
  mat.maskNode = Fn(() => {
    const gone = vU.x.greaterThan(0.9).and(part.equal(Part.DRAPE).or(part.equal(Part.VEIL)).or(part.equal(Part.TOP).and(vU.x.lessThan(19.4)).and(q.y.lessThan(0.945).or(vU.x.greaterThan(10.6))))).toVar();
    const kind = l(7).y, slit = part.equal(Part.TOP).and(kind.greaterThan(3.5)).and(abs(q.x).greaterThan(0.08)).and(abs(q.z.add(0.004)).lessThan(select(kind.greaterThan(4.5), smoothstep(1.03, 0.25, q.y).mul(0.055), smoothstep(0.80, 0.50, q.y).mul(0.022))));
    gone.assign(gone.or(slit).or(part.equal(Part.TOP).and(vX.x.lessThan([0.84, 0.05, 0.4][level])).or(part.equal(Part.DRAPE).and(vX.x.lessThan(1.04)))));
    // of oneself: no head, chest or bag, but both arms from near the shoulder on. (In the pose of the mould they hang a little out, so a slanting line parts them from the ribs.)
    const off = length(cameraPosition.sub(positionWorld)).toVar(), ribs = float(0.118).add(float(1.4).sub(q.y).mul(0.141));
    gone.assign(gone.or(off.lessThan(blind).and(off.lessThan(select(part.equal(Part.SLEEVE), float(0.12), float(0.47))).or(part.equal(Part.STRAP)).or(part.equal(Part.BAG)).or(q.y.greaterThan(1.33)).or(q.y.greaterThan(0.93).and(part.notEqual(Part.SLEEVE)).and(abs(q.x).lessThan(ribs))))));
    if (near) gone.assign(gone.or(frontFacing.not().and(part.notEqual(Part.DRAPE)).and(part.notEqual(Part.SKIRT))));
    if (level > 1) return gone.not();
    gone.assign(gone.or(part.equal(Part.HAT).and(vU.x.greaterThan(1.2))));
    // seen along its edge hair is single strands with air between them, never the edge of a shell
    const rim = dot(normalize(vN.xyz), normalize(cameraPosition.sub(positionWorld))), wild = texture(noiseTexture(), vec2(vU.x.mul(near ? 61 : 40), vU.y.mul(2.3).add(vW.mul(0.37)))).b;
    gone.assign(gone.or(part.equal(Part.HAIR).and(vP.y.greaterThan(1.52)).and(rim.lessThan(wild.mul(near ? 0.62 : 0.72).sub(near ? 0.14 : 0.16))).and(rim.greaterThan(level === 1 ? -0.2 : -1))));
    if (!near) return gone.or(part.equal(Part.HAIR).and(vU.z.greaterThan(0.6))).not();
    // a lock is as many hairs as there are in its picture, and what is under the locks thins out toward its edge
    // each lash its own length and lean, and none thinner than what can be seen
    const la = vU.x.mul(34).add(vU.y.mul(sin(vU.x.mul(9))).mul(0.8)), li = floor(la), lr = fract(sin(li.mul(12.99)).mul(437.5)), ll = vU.y.div(lr.mul(0.55).add(0.45)), blur = fwidth(vU.x.mul(34)), lashes = max(abs(fract(la).sub(0.5).add(lr.sub(0.5).mul(0.3))).lessThan(oneMinus(ll).mul(0.26).add(blur.mul(0.12))).select(1, 0), blur.greaterThan(1.1).select(1, 0)).greaterThan(0.5).and(ll.lessThan(mix(float(1), float(0.35), smoothstep(0.5, 1.4, blur))));
    const lock = texture(kit.marks, vU.xy).r, loose = texture(noiseTexture(), vec2(vU.x.mul(27), vU.y.mul(1.6))).b, lash = part.equal(Part.EYE).and(vX.w.sub(Kind.LASH).abs().lessThan(0.5));
    const hair = select(vU.z.greaterThan(1.9), lock.greaterThan(loose.sub(0.5).mul(0.25).add(0.42)), loose.mul(1.5).greaterThan(vU.z.mul(1.6)).and(vU.z.lessThan(0.74)));
    return gone.not().and(part.notEqual(Part.HAIR).or(hair))
      .and(part.notEqual(Part.EYE).or(vX.w.lessThan(Kind.BEARD - 0.5)).or(lock.greaterThan(loose.sub(0.5).mul(0.25).add(0.40))))
      .and(lash.not().or(vX.z.greaterThan(2.5)).or(lashes));
  })();
  mat.roughnessNode = rough;
  if (level < 2) mat.setupLightingModel = () => new BodyLight(worn, kinds, vA) as never;
  mat.aoNode = ao;
  mat.emissiveNode = worn.mul(lampShape(positionWorld, normalWorld, q.y)).mul(ao);
  mat.userData.step = vM;
  return mat;
}

/** The soft dark under each shoe: where the feet are comes from the same pose the body stands in. */
export function contactMaterial(T: Tables): THREE.MeshBasicNodeMaterial {
  const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  m.userData.lies = true;
  const vG = varyingProperty('vec2', 'cG') as N, vL = varyingProperty('vec4', 'cL') as N, vR = varyingProperty('vec4', 'cR') as N, vH = varyingProperty('vec2', 'cH') as N, vT = varyingProperty('float', 'cT') as N, /** from far off it lies so flat to the eye that it is less than a pixel high: there it is broader and darker */ vF = varyingProperty('float', 'cF') as N;
  m.positionNode = Fn(() => {
    const A = pa(), B = pb().toVar(), C = pc().toVar(), off = smoothstep(10, 45, length(cameraPosition.sub(A.xyz)).mul(cameraProjectionMatrix.element(1).y.reciprocal()).mul(2.145)).toVar(), g = attribute('position', 'vec3').xz.mul(1.32).mul(off.mul(0.5).add(1)).toVar(), cs = cos(A.w), sn = sin(A.w);
    goesOn(T, B, C, false);
    vG.assign(g);
    vF.assign(off);
    // of each foot: its middle, half of it from there to the toe, and how high it is
    const high: N[] = [];
    for (const [v, bone, x] of [[vL, 9, 0.09], [vR, 13, -0.09]] as [N, number, number][]) {
      const f = boneAt(T, int(bone), B, C), heel = qrot(f.q, vec3(x, 0, -0.06)).add(f.t), toe = qrot(f.q, vec3(x, 0, 0.13)).add(f.t);
      v.assign(vec4(heel.x.add(toe.x).mul(0.5), heel.z.add(toe.z).mul(0.5), toe.x.sub(heel.x).mul(0.5), toe.z.sub(heel.z).mul(0.5)));
      high.push(heel.y.min(toe.y).max(0));
    }
    vH.assign(vec2(high[0], high[1]));
    const p = vec3(g.x.mul(cs).add(g.y.mul(sn)), 0.012, g.y.mul(cs).sub(g.x.mul(sn))).mul(B.w).toVar();
    const lean = attribute('lean', 'vec3') as N;
    p.y.addAssign(p.xz.dot(lean.xy).add(lean.z));
    vT.assign(smoothstep(0.0, 0.05, lean.z));
    p.addAssign(A.xyz);
    // a little toward the eye, more from far off, so that no pebble stands through it (the bias of a material turns round where depth is reversed)
    const see = cameraPosition.sub(p).toVar(), far = length(see).toVar();
    return p.add(see.div(far).mul(far.mul(0.006).add(0.012).min(0.25)));
  })();
  m.colorNode = Fn(() => {
    // how far from the edge of the sole, which is a stroke 10 cm wide from heel to toe; a lifted foot shades less, and wider
    const one = (v: N) => {
      const ends = v.zw, along = vec2(v.x, v.y), run = vG.sub(along).toVar(), on = clamp(run.dot(ends).div(ends.dot(ends).max(1e-4)), -1, 1).toVar();
      return length(run.sub(ends.mul(on))).sub(0.042).max(0);
    };
    const under = (v: N, up: N) => exp(one(v).div(up.mul(0.9).add(0.042).add(vF.mul(0.07))).negate()).mul(oneMinus(smoothstep(0.0, 0.2, up)));
    const feet = max(under(vL, vH.x), under(vR, vH.y)).mul(0.78);
    // a grown body hides about a third of the sky from the ground right by it, and hardly any two steps off; between blades of grass it is darker still
    const r = length(vG).div(vF.mul(0.5).add(1)), body = oneMinus(smoothstep(0.12, 0.66, r)).mul(mix(float(0.36), float(0.58), max(vT, vF.mul(0.8))));
    return vec4(vec3(0), oneMinus(oneMinus(feet).mul(oneMinus(body))).mul(smoothstep(0.66, 0.5, r)));
  })();
  return m;
}
