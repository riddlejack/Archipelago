// One sled dog as data: an Alaskan husky as the dog yard's were (Jack's photographs of 24 March 2025), lean and
// leggy, 0.6 m at the withers, a deep chest to the elbow and a tucked waist, a wedge head with pricked ears, a
// brush of a tail; and its gallop. No three here: plain arrays, so the gait can be checked with numbers.
//
// The dog lives in its own sagittal plane: x forward, y up from the ground, z to its right, metres. Its skeleton
// is twenty-three bones that only move in that plane (an origin and an angle each). The gallop is worked out
// once on the CPU for PHASES moments of one stride: paws planted (in stance a paw goes back exactly as fast as
// the team goes forward), legs solved by two-bone IK from where the paw is, the back flexing between a tucked
// pelvis and the chest. It is written to a small table, one row a bone, one column a moment: (cos, sin, tx, ty),
// the rigid motion from the bind pose. The vertex stage reads two rows per vertex and blends them.

const TAU = Math.PI * 2;
const fr = (x: number) => x - Math.floor(x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

/** The team's pace: metres a second, strides a second, the share of a stride a paw is down. */
export const GAIT = { speed: 7, freq: 2.5, duty: 0.2 };
const STRIDE = GAIT.speed / GAIT.freq;
/** how far the ground goes by under a planted paw */
const STANCE = STRIDE * GAIT.duty;

export const PHASES = 64;
export const BONE = { root: 0, pelvis: 1, lumbar: 2, thorax: 3, chest: 4, neck: 5, head: 6, tail: 7, hl: 11, hr: 14, fl: 17, fr: 20 } as const;
export const BONES = 23;

type P2 = [number, number];

// ---- the bind pose: the dog at a run, legs straight down from their joints ----
const HIP: P2 = [-0.25, 0.43];
const SHO: P2 = [0.22, 0.395];
const HIND = [0.19, 0.2, 0.13];
const FORE = [0.165, 0.205, 0.105];
const NECK: P2 = [0.3, 0.5];
const ATLAS: P2 = [0.455, 0.562];
const TAIL: P2 = [-0.365, 0.505];
const TAIL_SEG = 0.09;
const TAIL_DIR: P2 = [-0.96, -0.28];
const SPINE0 = Math.atan2(SHO[1] - HIP[1], SHO[0] - HIP[0]);

/** A rotary gallop: left hind, right hind, then the fores the other way round, and two moments in the air. */
const TOUCH = { hl: 0, hr: 0.07, fr: 0.44, fl: 0.52 };

/** A smooth curve round the stride through (phase, value) keys. */
function keyed(keys: [number, number][]) {
  const k = keys.slice().sort((a, b) => a[0] - b[0]);
  const n = k.length;
  return (ph: number) => {
    const p = fr(ph);
    let i = n - 1;
    for (let j = 0; j < n; j++) if (k[j][0] <= p) i = j;
    const a = k[i], b = k[(i + 1) % n], z = k[(i - 1 + n) % n], c = k[(i + 2) % n];
    const ta = a[0] > p ? a[0] - 1 : a[0];
    let tb = b[0]; while (tb <= ta) tb += 1;
    let tz = z[0]; while (tz >= ta) tz -= 1;
    let tc = c[0]; while (tc <= tb) tc += 1;
    const u = (p - ta) / (tb - ta);
    const ma = ((b[1] - z[1]) / (tb - tz)) * (tb - ta);
    const mb = ((c[1] - a[1]) / (tc - ta)) * (tb - ta);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * ma + (-2 * u3 + 3 * u2) * b[1] + (u3 - u2) * mb;
  };
}

// ---- the body over a stride ----
// The pelvis comes forward under the dog as the hind paws reach (the back arched), and goes back as they drive.
const hipX = keyed([[0.0, 0.04], [0.12, 0.008], [0.27, -0.036], [0.44, -0.034], [0.62, -0.008], [0.8, 0.026], [0.93, 0.042]]);
const hipY = (ph: number) => 0.416 - 0.022 * Math.cos(TAU * (ph - 0.135)) + 0.005 * Math.cos(TAU * 2 * (ph - 0.9));
const chestX = keyed([[0.0, -0.006], [0.2, 0.008], [0.38, 0.018], [0.5, 0.016], [0.66, -0.004], [0.8, -0.016], [0.92, -0.014]]);
const shoY = (ph: number) => 0.383 - 0.026 * Math.cos(TAU * (ph - 0.59)) + 0.004 * Math.cos(TAU * 2 * (ph - 0.34));
/** the back's arch above the line from hip to shoulder: roached when gathered, a shade hollow at full stretch */
const arch = keyed([[0.0, 0.036], [0.14, 0.012], [0.3, -0.01], [0.44, -0.012], [0.6, 0.004], [0.78, 0.03], [0.9, 0.044]]);
/** the shoulder blade swings with its leg: forward as the paw reaches, back as it leaves (by the leg's own phase) */
const blade = keyed([[0.0, 0.03], [0.1, 0.0], [0.2, -0.03], [0.34, -0.032], [0.6, -0.006], [0.8, 0.022], [0.92, 0.034]]);

// ---- the distal segments' angles by the leg's own phase (0 at touchdown): radians from straight down, the paw
// ahead of its joint positive ----
const D = GAIT.duty;
const hockAng = keyed([[0, 0.3], [D * 0.5, -0.08], [D, -0.62], [D + 0.08, -1.0], [0.46, -1.28], [0.66, -0.85], [0.84, -0.05], [0.95, 0.33]]);
const wristAng = keyed([[0, 0.52], [D * 0.5, 0.3], [D, -0.42], [D + 0.1, -1.5], [0.48, -1.95], [0.66, -1.2], [0.83, 0.05], [0.94, 0.58]]);

/** a swing's travel 0..1 with the paw still going back as it leaves and already coming back as it lands */
const swingE = (s: number, m: number) => m * (s * s * s - 2 * s * s + s) + (-2 * s * s * s + 3 * s * s) + m * (s * s * s - s * s);

interface Leg { hind: boolean; touch: number; len: number[]; centre: number }
const LEGS: Leg[] = [
  { hind: true, touch: TOUCH.hl, len: HIND, centre: HIP[0] + 0.015 },
  { hind: true, touch: TOUCH.hr, len: HIND, centre: HIP[0] + 0.015 },
  { hind: false, touch: TOUCH.fl, len: FORE, centre: SHO[0] + 0.05 },
  { hind: false, touch: TOUCH.fr, len: FORE, centre: SHO[0] + 0.05 },
];

/**
 * A stride's four footfalls, for what the paws do to the snow: the phase each touches at, where it stands then
 * (metres ahead of the dog's station and to its side), and whether it is a hind paw. In stance a paw stays where
 * it landed, so this is where its mark is.
 */
export const FOOTFALLS: { touch: number; x: number; z: number; hind: boolean }[] = [
  { touch: TOUCH.hl, x: HIP[0] + 0.015 + STANCE / 2 + 0.012, z: 0.068, hind: true },
  { touch: TOUCH.hr, x: HIP[0] + 0.015 + STANCE / 2 + 0.012, z: -0.068, hind: true },
  { touch: TOUCH.fl, x: SHO[0] + 0.05 + STANCE / 2 + 0.012, z: 0.074, hind: false },
  { touch: TOUCH.fr, x: SHO[0] + 0.05 + STANCE / 2 + 0.012, z: -0.074, hind: false },
];

/** where a paw is, in the dog's frame, by its leg's phase */
function pawAt(leg: Leg, psi: number): P2 {
  const a = leg.centre + STANCE / 2;
  if (psi < D) return [a - STANCE * (psi / D), 0];
  const s = (psi - D) / (1 - D);
  if (leg.hind) {
    // the hind paw comes forward low and early, to land under the belly
    const e = swingE(Math.pow(s, 0.9), -1.5);
    return [a - STANCE + STANCE * e, 0.105 * Math.pow(Math.sin(Math.PI * s), 0.85) + 0.02 * Math.sin(TAU * s)];
  }
  // the fore paw folds up behind the wrist, then reaches
  const e = swingE(Math.pow(s, 1.15), -2);
  return [a - STANCE + STANCE * e, 0.15 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.9)), 0.85)];
}

export interface Pose {
  /** per bone: origin x, y and angle */
  bones: Float32Array;
  /** the four paws: left hind, right hind, left fore, right fore */
  paws: P2[];
  /** how far each leg fell short of its paw's place (0 when it reaches) */
  short: number[];
}

/** The bind pose's origins (angles all zero). */
export function bind(): Float32Array {
  const b = new Float32Array(BONES * 3);
  const set = (i: number, p: P2) => { b[i * 3] = p[0]; b[i * 3 + 1] = p[1]; };
  for (let k = 0; k < 4; k++) set(BONE.pelvis + k, [lerp(HIP[0], SHO[0], k / 3), lerp(HIP[1], SHO[1], k / 3)]);
  set(BONE.neck, NECK);
  set(BONE.head, ATLAS);
  for (let k = 0; k < 4; k++) set(BONE.tail + k, [TAIL[0] + TAIL_DIR[0] * TAIL_SEG * k, TAIL[1] + TAIL_DIR[1] * TAIL_SEG * k]);
  for (const [base, j, len] of [[BONE.hl, HIP, HIND], [BONE.hr, HIP, HIND], [BONE.fl, SHO, FORE], [BONE.fr, SHO, FORE]] as const) {
    set(base, [j[0], j[1]]);
    set(base + 1, [j[0], j[1] - len[0]]);
    set(base + 2, [j[0], j[1] - len[0] - len[1]]);
  }
  return b;
}

const rot = (p: P2, a: number): P2 => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };

/** The skeleton at a moment of the stride. */
export function pose(ph: number): Pose {
  const b = new Float32Array(BONES * 3);
  const set = (i: number, p: P2, a: number) => { b[i * 3] = p[0]; b[i * 3 + 1] = p[1]; b[i * 3 + 2] = a; };
  const B0 = bind();
  const at0 = (i: number): P2 => [B0[i * 3], B0[i * 3 + 1]];

  // the back: a curve from the hip joint to the chest, its middle lifted by the arch
  const H: P2 = [HIP[0] + hipX(ph), hipY(ph)];
  const C: P2 = [SHO[0] + chestX(ph), shoY(ph)];
  const ca = Math.atan2(C[1] - H[1], C[0] - H[0]);
  const up = arch(ph);
  const M: P2 = [(H[0] + C[0]) / 2 - Math.sin(ca) * up * 2, (H[1] + C[1]) / 2 + Math.cos(ca) * up * 2];
  const ang: number[] = [];
  for (let k = 0; k < 4; k++) {
    const t = k / 3;
    const p: P2 = [(1 - t) * (1 - t) * H[0] + 2 * t * (1 - t) * M[0] + t * t * C[0], (1 - t) * (1 - t) * H[1] + 2 * t * (1 - t) * M[1] + t * t * C[1]];
    const tx = (1 - t) * (M[0] - H[0]) + t * (C[0] - M[0]);
    const ty = (1 - t) * (M[1] - H[1]) + t * (C[1] - M[1]);
    ang[k] = Math.atan2(ty, tx) - SPINE0;
    set(BONE.pelvis + k, p, ang[k]);
  }
  const pelvisA = ang[0];
  const chestA = ang[3];
  const inPelvis = (p: P2): P2 => { const r = rot([p[0] - HIP[0], p[1] - HIP[1]], pelvisA); return [H[0] + r[0], H[1] + r[1]]; };
  const inChest = (p: P2): P2 => { const r = rot([p[0] - SHO[0], p[1] - SHO[1]], chestA); return [C[0] + r[0], C[1] + r[1]]; };

  // the neck gives against the chest so the head rides nearly level, low, with a nod as the fores land
  const neckA = -0.62 * chestA + 3.0 * (0.383 - C[1]) + 0.035 * Math.sin(TAU * (ph - 0.2));
  const neckO = inChest(NECK);
  set(BONE.neck, neckO, neckA);
  const headA = 0.3 * neckA + 0.05 * Math.sin(TAU * (ph - 0.5));
  const a0 = rot([ATLAS[0] - NECK[0], ATLAS[1] - NECK[1]], neckA);
  set(BONE.head, [neckO[0] + a0[0], neckO[1] + a0[1]], headA);

  // the tail streams: each joint follows the one before it a little late, so a wave runs down the brush
  let tp = inPelvis(TAIL);
  for (let k = 0; k < 4; k++) {
    const a = pelvisA * (0.7 - 0.15 * k) + (0.07 + 0.075 * k) * Math.sin(TAU * (ph - 0.33 - 0.085 * k)) + (0.015 + 0.02 * k) * Math.sin(TAU * 2 * (ph - 0.1 - 0.07 * k)) + 0.03 * k;
    set(BONE.tail + k, tp, a);
    const d = rot([TAIL_DIR[0] * TAIL_SEG, TAIL_DIR[1] * TAIL_SEG], a);
    tp = [tp[0] + d[0], tp[1] + d[1]];
  }

  // the legs
  const paws: P2[] = [];
  const short: number[] = [];
  LEGS.forEach((leg, i) => {
    const psi = fr(ph - leg.touch);
    const paw = pawAt(leg, psi);
    paws.push(paw);
    const [l1, l2, l3] = leg.len;
    const da = leg.hind ? hockAng(psi) : wristAng(psi);
    const J: P2 = leg.hind ? H : [C[0] + blade(psi), C[1] + 0.012 * Math.sin(TAU * (psi - 0.05))];
    const Dj: P2 = [paw[0] - l3 * Math.sin(da), paw[1] + l3 * Math.cos(da)];
    let dx = Dj[0] - J[0], dy = Dj[1] - J[1];
    const far = Math.hypot(dx, dy);
    const d = Math.min(l1 + l2 - 0.002, Math.max(Math.abs(l1 - l2) + 0.01, far));
    short.push(Math.max(0, far - d));
    dx /= far; dy /= far;
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const off = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * (leg.hind ? 1 : -1);
    // the stifle bends forward, the elbow back
    const K: P2 = [J[0] + dx * along - dy * off, J[1] + dy * along + dx * off];
    const E: P2 = [J[0] + dx * d, J[1] + dy * d];
    const base = [BONE.hl, BONE.hr, BONE.fl, BONE.fr][i];
    set(base, J, Math.atan2(K[0] - J[0], -(K[1] - J[1])));
    set(base + 1, K, Math.atan2(E[0] - K[0], -(E[1] - K[1])));
    set(base + 2, E, da);
  });
  void at0;
  return { bones: b, paws, short };
}

/** The gallop as a table: BONES rows of PHASES texels, (cos, sin, tx, ty) taking a bind-pose point to its place. */
export function bake(): Float32Array {
  const out = new Float32Array(BONES * PHASES * 4);
  const B0 = bind();
  for (let p = 0; p < PHASES; p++) {
    const P = pose(p / PHASES).bones;
    for (let i = 0; i < BONES; i++) {
      const o = (i * PHASES + p) * 4;
      if (i === BONE.root) { out[o] = 1; continue; }
      const c = Math.cos(P[i * 3 + 2]), s = Math.sin(P[i * 3 + 2]);
      out[o] = c;
      out[o + 1] = s;
      out[o + 2] = P[i * 3] - (c * B0[i * 3] - s * B0[i * 3 + 1]);
      out[o + 3] = P[i * 3 + 1] - (s * B0[i * 3] + c * B0[i * 3 + 1]);
    }
  }
  return out;
}

// ---- the dog's surface ----
export const PART = { body: 0, leg: 1, tail: 2, ear: 3, mouth: 4, tongue: 5, line: 6 } as const;

export interface DogMesh {
  position: Float32Array;
  normal: Float32Array;
  /** the two bones a vertex hangs on and the second's share */
  skin: Float32Array;
  /** how far toward the underside's colour (0 the back, 1 belly, socks, muzzle); the part; round the body: cos and sin from the top */
  coat: Float32Array;
  /** x: rows to add when the dog leads with the other side (legs only); y: 1 where a line's end is on the gangline */
  rig: Float32Array;
  index: Uint16Array;
  triangles: number;
}

interface Ring {
  /** centre in the sagittal plane, the tube's direction there (radians from forward) */
  c: P2;
  dir: number;
  /** radii: toward the ring's own up, its down, and to each side */
  up: number;
  dn: number;
  hw: number;
  z?: number;
  bone: [number, number, number];
  /** underside colour's share at the ring's top, side and bottom */
  tone: [number, number, number];
}

/** Where a line leaves the dog and where it meets the gangline, in the dog's frame (the gangline's z is the instance's). */
export const LINES = {
  tugFrom: [-0.372, 0.535] as P2,
  tugTo: [-1.62, 0.36] as P2,
  neckFrom: [0.318, 0.44] as P2,
  neckTo: [0.345, 0.37] as P2,
};

export function dogMesh(): DogMesh {
  const pos: number[] = [], skin: number[] = [], coat: number[] = [], rig: number[] = [], idx: number[] = [];
  const vert = (x: number, y: number, z: number, bone: [number, number, number], tone: number, part: number, ca: number, sa: number, swap = 0, onLine = 0) => {
    pos.push(x, y, z);
    skin.push(bone[0], bone[1], bone[2]);
    coat.push(tone, part, ca, sa);
    rig.push(swap, onLine);
    return pos.length / 3 - 1;
  };
  /** a tube through rings, closed at both ends */
  const loft = (rings: Ring[], sides: number, part: number, swap = 0, caps: [number, number] = [0.012, 0.012], turn = 0) => {
    const first = pos.length / 3;
    for (const r of rings) {
      const ax: P2 = [Math.cos(r.dir), Math.sin(r.dir)];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU + turn;
        const ca = Math.cos(a), sa = Math.sin(a);
        const v = ca * (ca > 0 ? r.up : r.dn);
        const tone = ca > 0 ? lerp(r.tone[1], r.tone[0], ca) : lerp(r.tone[1], r.tone[2], -ca);
        vert(r.c[0] - ax[1] * v, r.c[1] + ax[0] * v, (r.z ?? 0) + sa * r.hw, r.bone, tone, part, ca, sa, swap);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) {
      const a = first + i * sides + k, b2 = first + i * sides + ((k + 1) % sides), c = a + sides, d = b2 + sides;
      idx.push(a, b2, c, b2, d, c);
    }
    const cap = (r: Ring, at: number, out: number, flip: boolean) => {
      const ax: P2 = [Math.cos(r.dir), Math.sin(r.dir)];
      const mid = (r.up - r.dn) / 2;
      const cv = vert(r.c[0] + ax[0] * out - ax[1] * mid, r.c[1] + ax[1] * out + ax[0] * mid, r.z ?? 0, r.bone, r.tone[1], part, 0, 0, swap);
      for (let k = 0; k < sides; k++) {
        const a = at + k, b2 = at + ((k + 1) % sides);
        if (flip) idx.push(cv, b2, a); else idx.push(cv, a, b2);
      }
    };
    if (caps[0] >= 0) cap(rings[0], first, -caps[0], true);
    cap(rings[rings.length - 1], first + (rings.length - 1) * sides, caps[1], false);
  };

  // ---- trunk, neck and head: one skin from the rump to the nose ----
  const spine = (x: number): [number, number, number] => {
    const t = clamp01((x - HIP[0]) / (SHO[0] - HIP[0])) * 3;
    const s = Math.min(2, Math.floor(t));
    return [BONE.pelvis + s, BONE.pelvis + s + 1, t - s];
  };
  const trunk = (x: number, top: number, bottom: number, hw: number, tone: [number, number, number], wide = 0.42): Ring => {
    const cy = lerp(top, bottom, wide);
    return { c: [x, cy], dir: 0, up: top - cy, dn: cy - bottom, hw, bone: spine(x), tone };
  };
  const body: Ring[] = [
    trunk(-0.372, 0.545, 0.455, 0.032, [0.05, 0.3, 0.7]),
    trunk(-0.335, 0.57, 0.392, 0.066, [0, 0.3, 0.75]),
    trunk(-0.26, 0.582, 0.384, 0.084, [0, 0.3, 0.9]),
    trunk(-0.16, 0.578, 0.42, 0.072, [0, 0.35, 1]),
    trunk(-0.06, 0.575, 0.408, 0.068, [0, 0.38, 1]),
    trunk(0.04, 0.579, 0.356, 0.08, [0, 0.38, 1]),
    trunk(0.13, 0.59, 0.314, 0.09, [0, 0.4, 1]),
    trunk(0.21, 0.6, 0.304, 0.092, [0, 0.42, 1]),
    trunk(0.275, 0.6, 0.33, 0.08, [0, 0.5, 1]),
    { c: [0.325, 0.5], dir: 0.2, up: 0.098, dn: 0.104, hw: 0.068, bone: [BONE.chest, BONE.neck, 0.5], tone: [0, 0.55, 1] },
    { c: [0.385, 0.535], dir: 0.36, up: 0.07, dn: 0.078, hw: 0.06, bone: [BONE.neck, BONE.neck, 0], tone: [0, 0.55, 1] },
    { c: [0.44, 0.56], dir: 0.18, up: 0.058, dn: 0.066, hw: 0.061, bone: [BONE.neck, BONE.head, 0.5], tone: [0, 0.5, 1] },
    { c: [0.494, 0.572], dir: -0.2, up: 0.057, dn: 0.058, hw: 0.078, bone: [BONE.head, BONE.head, 0], tone: [0, 0.48, 1] },
    { c: [0.542, 0.565], dir: -0.3, up: 0.045, dn: 0.052, hw: 0.066, bone: [BONE.head, BONE.head, 0], tone: [0.08, 0.72, 1] },
    { c: [0.576, 0.552], dir: -0.2, up: 0.031, dn: 0.033, hw: 0.042, bone: [BONE.head, BONE.head, 0], tone: [0.42, 0.95, 1] },
    { c: [0.622, 0.542], dir: -0.2, up: 0.027, dn: 0.023, hw: 0.034, bone: [BONE.head, BONE.head, 0], tone: [0.7, 1, 1] },
    { c: [0.662, 0.534], dir: -0.2, up: 0.022, dn: 0.017, hw: 0.026, bone: [BONE.head, BONE.head, 0], tone: [0.9, 1, 1] },
  ];
  loft(body, 10, PART.body, 0, [0.012, 0.013]);

  // ---- the lower jaw, dropped: the mouth is open at a run; and the tongue ----
  const jawB: [number, number, number] = [BONE.head, BONE.head, 0];
  loft([
    { c: [0.546, 0.522], dir: -0.52, up: 0.006, dn: 0.018, hw: 0.028, bone: jawB, tone: [1, 1, 1] },
    { c: [0.596, 0.497], dir: -0.5, up: 0.005, dn: 0.015, hw: 0.022, bone: jawB, tone: [1, 1, 1] },
    { c: [0.638, 0.476], dir: -0.45, up: 0.004, dn: 0.01, hw: 0.015, bone: jawB, tone: [1, 1, 1] },
  ], 4, PART.mouth, 0, [0.004, 0.008], Math.PI / 4);
  loft([
    { c: [0.596, 0.509], dir: -0.5, up: 0.004, dn: 0.004, hw: 0.013, bone: jawB, tone: [1, 1, 1] },
    { c: [0.658, 0.47], dir: -0.9, up: 0.004, dn: 0.004, hw: 0.012, bone: jawB, tone: [1, 1, 1] },
  ], 4, PART.tongue, 0, [0.002, 0.012], Math.PI / 4);

  // ---- ears: pricked, laid back a little by the wind of the run ----
  for (const s of [1, -1]) {
    const hb: [number, number, number] = [BONE.head, BONE.head, 0];
    const tip = vert(0.452, 0.712, s * 0.068, hb, 0.1, PART.ear, 0, s);
    const f = vert(0.518, 0.616, s * 0.04, hb, 0.1, PART.ear, 1, 0);
    const bk = vert(0.444, 0.606, s * 0.032, hb, 0.1, PART.ear, -1, 0);
    const o = vert(0.478, 0.592, s * 0.082, hb, 0.3, PART.ear, 0, s);
    const inn = vert(0.478, 0.62, s * 0.018, hb, 0.1, PART.ear, 0, -s);
    const tri = (a: number, b2: number, c: number) => (s > 0 ? idx.push(a, b2, c) : idx.push(a, c, b2));
    tri(tip, o, f); tri(tip, bk, o); tri(tip, f, inn); tri(tip, inn, bk);
  }

  // ---- the tail: a brush, fullest past its middle ----
  {
    const dir = Math.atan2(TAIL_DIR[1], TAIL_DIR[0]);
    const at = (d: number): P2 => [TAIL[0] + TAIL_DIR[0] * d, TAIL[1] + TAIL_DIR[1] * d];
    const tb = (d: number): [number, number, number] => {
      const t = Math.min(3, d / TAIL_SEG);
      const s = Math.min(2, Math.floor(t));
      return d <= 0 ? [BONE.pelvis, BONE.tail, 0.5] : [BONE.tail + s, BONE.tail + s + 1, clamp01(t - s)];
    };
    const ring = (d: number, r: number, tone: [number, number, number]): Ring => ({ c: at(d), dir, up: r, dn: r * 1.15, hw: r * 0.82, bone: tb(d), tone });
    loft([
      ring(-0.01, 0.024, [0.05, 0.3, 0.7]),
      ring(0.07, 0.04, [0.05, 0.3, 0.75]),
      ring(0.16, 0.05, [0.05, 0.35, 0.8]),
      ring(0.25, 0.048, [0.1, 0.4, 0.85]),
      ring(0.33, 0.032, [0.5, 0.8, 1]),
    ], 6, PART.tail, 0, [0.0, 0.05]);
  }

  // ---- legs: straight down from their joints in the bind pose; front is the ring's up ----
  const leg = (j: P2, z: number, base: number, len: number[], rows: [number, number, number, number][], swap: number, tones: number[]) => {
    const [l1, l2] = len;
    const rings: Ring[] = rows.map(([d, front, back, hw], i) => {
      let bone: [number, number, number];
      if (d < l1 - 0.03) bone = [base, base, 0];
      else if (d < l1 + 0.03) bone = [base, base + 1, 0.5];
      else if (d < l1 + l2 - 0.03) bone = [base + 1, base + 1, 0];
      else if (d < l1 + l2 + 0.03) bone = [base + 1, base + 2, 0.5];
      else bone = [base + 2, base + 2, 0];
      return { c: [j[0], j[1] - d], dir: -Math.PI / 2, up: front, dn: back, hw, z, bone, tone: [tones[i], tones[i], tones[i]] };
    });
    loft(rings, 5, PART.leg, swap, [-1, 0.014]);
  };
  for (const s of [1, -1]) {
    leg(HIP, s * 0.068, s > 0 ? BONE.hl : BONE.hr, HIND, [
      [-0.05, 0.062, 0.06, 0.034],
      [0.03, 0.084, 0.074, 0.05],
      [0.11, 0.066, 0.058, 0.044],
      [0.19, 0.042, 0.04, 0.031],
      [0.29, 0.027, 0.034, 0.023],
      [0.39, 0.021, 0.027, 0.019],
      [0.475, 0.017, 0.017, 0.016],
      [0.512, 0.046, 0.02, 0.027],
    ], s > 0 ? 3 : -3, [0.3, 0.3, 0.42, 0.6, 0.85, 1, 1, 1]);
    leg(SHO, s * 0.074, s > 0 ? BONE.fl : BONE.fr, FORE, [
      [-0.075, 0.05, 0.05, 0.03],
      [0.0, 0.06, 0.066, 0.042],
      [0.085, 0.046, 0.05, 0.036],
      [0.165, 0.03, 0.04, 0.027],
      [0.26, 0.024, 0.026, 0.021],
      [0.37, 0.02, 0.02, 0.018],
      [0.435, 0.017, 0.016, 0.016],
      [0.462, 0.044, 0.018, 0.026],
    ], s > 0 ? 3 : -3, [0.35, 0.4, 0.5, 0.7, 0.9, 1, 1, 1]);
  }

  // ---- the lines: the tug from the harness behind the tail to the gangline, the neck line from the collar ----
  const line = (from: P2, fromBone: number, to: P2, r: number) => {
    const first = pos.length / 3;
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const n: P2 = [-(to[1] - from[1]) / len, (to[0] - from[0]) / len];
    for (const [p, bone, on] of [[from, fromBone, 0], [to, BONE.root, 1]] as [P2, number, number][]) {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU;
        vert(p[0] + n[0] * Math.cos(a) * r, p[1] + n[1] * Math.cos(a) * r, Math.sin(a) * r, [bone, bone, 0], 0, PART.line, Math.cos(a), Math.sin(a), 0, on);
      }
    }
    for (let k = 0; k < 3; k++) {
      const a = first + k, b2 = first + ((k + 1) % 3);
      idx.push(a, b2, a + 3, b2, b2 + 3, a + 3);
    }
  };
  line(LINES.tugFrom, BONE.pelvis, LINES.tugTo, 0.007);
  line(LINES.neckFrom, BONE.neck, LINES.neckTo, 0.006);

  // smooth normals from the faces
  const position = new Float32Array(pos);
  const normal = new Float32Array(position.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b2 = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = position[b2] - position[a], uy = position[b2 + 1] - position[a + 1], uz = position[b2 + 2] - position[a + 2];
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b2, c]) { normal[o] += nx; normal[o + 1] += ny; normal[o + 2] += nz; }
  }
  for (let i = 0; i < normal.length; i += 3) {
    const l = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1;
    normal[i] /= l; normal[i + 1] /= l; normal[i + 2] /= l;
  }
  return { position, normal, skin: new Float32Array(skin), coat: new Float32Array(coat), rig: new Float32Array(rig), index: new Uint16Array(idx), triangles: idx.length / 3 };
}

/** For checks: the worst of the gait over a stride. */
export function gaitReport() {
  let short = 0, slide = 0, sink = 0;
  const n = 400;
  for (let i = 0; i < n; i++) {
    const a = pose(i / n), b = pose((i + 1) / n);
    a.short.forEach((s) => (short = Math.max(short, s)));
    LEGS.forEach((leg, k) => {
      const p0 = fr(i / n - leg.touch), p1 = fr((i + 1) / n - leg.touch);
      if (p0 < D && p1 < D && p1 > p0) {
        // the paw as the leg really carries it: the distal bone's end
        const base = [BONE.hl, BONE.hr, BONE.fl, BONE.fr][k] + 2;
        const end = (P: Pose): P2 => { const an = P.bones[base * 3 + 2]; return [P.bones[base * 3] + leg.len[2] * Math.sin(an), P.bones[base * 3 + 1] - leg.len[2] * Math.cos(an)]; };
        const e0 = end(a), e1 = end(b);
        slide = Math.max(slide, Math.abs(e1[0] - e0[0] + STRIDE / n));
        sink = Math.max(sink, Math.abs(e0[1]));
      }
    });
  }
  return { short, slidePerStep: slide, offGround: sink, stance: STANCE, stride: STRIDE };
}

void smooth;
