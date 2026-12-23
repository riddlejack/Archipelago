// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// What the shapes of people are worked out with: the figure under the clothes, curves and folds, and the list of grids that
// person-body.ts (heads, hair, hands) and person-cloth.ts (all that is worn) add to and that is written into one texture.
import * as THREE from 'three/webgpu';
import { ARM_OUT, BONE, shoulder } from './person-rig';

export const enum Part { TOP, COLLAR, SLEEVE, PANTS, SKIRT, LEG, ARM, HEAD, EYE, HAIR, HAT, HAND, SHOE, BAG, PHONE, STRAP, VEIL, DRAPE }
/** What is chosen on its own: any top goes with any bottom, and with whatever is laid over both. */
export const enum Set { TOP, HEAD, HAIR, HAT, SHOE, PROP, HAND_L, HAND_R, BOTTOM, DRAPE }
export const SETS = 10;

const { sin, cos, abs, max, min, PI, sign, exp, floor } = Math;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = a === b ? (x < a ? 0 : 1) : clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const bell = (x: number, c: number, w: number) => { const d = (x - c) / w; return d > 3 || d < -3 ? 0 : exp(-d * d); };
/** a bump round the body at angle a0 */
export const lobe = (a: number, a0: number, w: number) => {
  let d = a - a0;
  d -= Math.round(d / (PI * 2)) * PI * 2;
  return d > 3 * w || d < -3 * w ? 0 : exp(-(d * d) / (w * w));
};
export const pw = (v: number, e: number) => sign(v) * abs(v) ** e;

export const hash = (i: number, j: number, s: number) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s + 11, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise -1..1; u wraps after `wrap` cells. */
export function noise(u: number, v: number, wrap: number, s: number): number {
  const i = floor(u), j = floor(v), a = u - i, b = v - j, x = a * a * (3 - 2 * a), y = b * b * (3 - 2 * b), m = (k: number) => ((k % wrap) + wrap) % wrap;
  return lerp(lerp(hash(m(i), j, s), hash(m(i + 1), j, s), x), lerp(hash(m(i), j + 1, s), hash(m(i + 1), j + 1, s), x), y) * 2 - 1;
}
/** Folds: rounded crests with sharp valleys. */
export const folds = (u: number, v: number, wrap: number, s: number) => 1 - 2 * abs(noise(u, v, wrap, s)) ** 0.8;

/** A curve through rows of [y, ...values], y falling. Whoever asks again for the same height, as every point of a ring does, gets the same list. */
export function along(table: number[][] & { y?: number; v?: number[] }, y: number): number[] {
  if (table.y === y) return table.v!;
  table.y = y;
  return (table.v = curve(table, y));
}
function curve(table: number[][], y: number): number[] {
  let i = 0;
  const n = table.length;
  if (y >= table[0][0]) return table[0];
  if (y <= table[n - 1][0]) return table[n - 1];
  while (y < table[i + 1][0]) i++;
  const a = table[max(i - 1, 0)], b = table[i], c = table[i + 1], d = table[min(i + 2, n - 1)], t = (b[0] - y) / (b[0] - c[0]), t2 = t * t, t3 = t2 * t;
  const o = new Array<number>(b.length);
  for (let k = 0; k < b.length; k++) o[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
  return o;
}

// ------------------------------------------------------------------------------------------------ the figure under the clothes

export type Frame = 'm' | 'f' | 'c';

// y, half width, front, back, centre z
export const TORSO: Record<Frame, number[][]> = {
  m: [
    [1.53, 0.060, 0.050, 0.062, -0.016], [1.505, 0.088, 0.058, 0.074, -0.020], [1.485, 0.126, 0.068, 0.082, -0.022], [1.465, 0.162, 0.080, 0.088, -0.022], [1.44, 0.183, 0.095, 0.094, -0.019],
    [1.40, 0.182, 0.109, 0.097, -0.014], [1.34, 0.172, 0.118, 0.097, -0.010], [1.27, 0.160, 0.115, 0.092, -0.006], [1.20, 0.149, 0.106, 0.086, -0.002], [1.13, 0.143, 0.101, 0.082, 0],
    [1.06, 0.147, 0.098, 0.086, 0], [0.99, 0.158, 0.096, 0.100, 0], [0.935, 0.164, 0.093, 0.110, 0], [0.885, 0.162, 0.086, 0.108, 0], [0.83, 0.156, 0.078, 0.092, 0],
  ],
  f: [
    [1.53, 0.051, 0.045, 0.055, -0.014], [1.505, 0.074, 0.051, 0.065, -0.018], [1.485, 0.106, 0.060, 0.073, -0.020], [1.465, 0.139, 0.071, 0.078, -0.020], [1.44, 0.159, 0.084, 0.083, -0.017],
    [1.40, 0.158, 0.098, 0.085, -0.012], [1.34, 0.150, 0.114, 0.085, -0.006], [1.27, 0.139, 0.109, 0.080, -0.002], [1.20, 0.127, 0.093, 0.075, 0], [1.13, 0.122, 0.087, 0.074, 0],
    [1.06, 0.140, 0.090, 0.084, 0], [0.99, 0.163, 0.093, 0.104, 0], [0.935, 0.172, 0.092, 0.117, 0], [0.885, 0.171, 0.087, 0.114, 0], [0.83, 0.164, 0.080, 0.094, 0],
  ],
  c: [
    [1.53, 0.050, 0.046, 0.054, -0.014], [1.505, 0.072, 0.052, 0.064, -0.018], [1.485, 0.104, 0.062, 0.073, -0.020], [1.465, 0.137, 0.074, 0.080, -0.020], [1.44, 0.157, 0.088, 0.086, -0.017],
    [1.40, 0.156, 0.102, 0.089, -0.012], [1.34, 0.150, 0.111, 0.089, -0.006], [1.27, 0.144, 0.112, 0.087, -0.002], [1.20, 0.140, 0.113, 0.084, 0], [1.13, 0.138, 0.114, 0.083, 0],
    [1.06, 0.142, 0.110, 0.088, 0], [0.99, 0.150, 0.102, 0.098, 0], [0.935, 0.155, 0.095, 0.107, 0], [0.885, 0.155, 0.088, 0.104, 0], [0.83, 0.150, 0.080, 0.088, 0],
  ],
};
// y, half width, front, back, centre z: a bare leg about its own axis
export const LEGS: Record<Frame, number[][]> = {
  m: [[0.86, 0.082, 0.087, 0.090, 0.002], [0.77, 0.077, 0.083, 0.082, 0.006], [0.67, 0.069, 0.074, 0.071, 0.008], [0.59, 0.060, 0.064, 0.060, 0.007], [0.535, 0.054, 0.058, 0.054, 0.007], [0.50, 0.053, 0.058, 0.052, 0.007], [0.465, 0.050, 0.052, 0.052, 0.003],
    [0.415, 0.050, 0.047, 0.060, -0.002], [0.355, 0.051, 0.045, 0.066, -0.006], [0.29, 0.046, 0.042, 0.058, -0.006], [0.22, 0.038, 0.038, 0.045, -0.004], [0.16, 0.032, 0.036, 0.038, -0.002], [0.11, 0.032, 0.037, 0.038, 0], [0.07, 0.035, 0.045, 0.042, 0]],
  f: [[0.86, 0.086, 0.086, 0.093, 0.002], [0.77, 0.079, 0.080, 0.081, 0.006], [0.67, 0.068, 0.070, 0.068, 0.008], [0.59, 0.056, 0.059, 0.056, 0.007], [0.535, 0.049, 0.053, 0.049, 0.007], [0.50, 0.048, 0.053, 0.047, 0.007], [0.465, 0.045, 0.047, 0.047, 0.003],
    [0.415, 0.045, 0.042, 0.053, -0.002], [0.355, 0.046, 0.041, 0.058, -0.005], [0.29, 0.041, 0.038, 0.050, -0.005], [0.22, 0.033, 0.034, 0.039, -0.003], [0.16, 0.027, 0.031, 0.033, -0.001], [0.11, 0.027, 0.032, 0.033, 0], [0.07, 0.030, 0.040, 0.037, 0]],
  c: [[0.86, 0.080, 0.080, 0.084, 0.002], [0.77, 0.072, 0.075, 0.074, 0.006], [0.67, 0.062, 0.065, 0.063, 0.008], [0.59, 0.053, 0.056, 0.053, 0.007], [0.535, 0.050, 0.055, 0.050, 0.007], [0.50, 0.050, 0.056, 0.049, 0.007], [0.465, 0.046, 0.048, 0.047, 0.003],
    [0.415, 0.045, 0.042, 0.051, -0.002], [0.355, 0.045, 0.041, 0.054, -0.005], [0.29, 0.041, 0.039, 0.048, -0.005], [0.22, 0.035, 0.036, 0.040, -0.003], [0.16, 0.031, 0.034, 0.035, -0.001], [0.11, 0.031, 0.035, 0.035, 0], [0.07, 0.034, 0.043, 0.039, 0]],
};
// distance down the arm (as -d, so it falls), across, front to back, and the axis' own lean out and forward
export const ARMS: number[][] = [
  [0.022, 0.024, 0.032, -0.026, 0], [0.008, 0.040, 0.049, -0.015, 0], [-0.012, 0.047, 0.055, -0.009, 0], [-0.05, 0.049, 0.053, -0.003, 0], [-0.10, 0.046, 0.049, 0.000, 0.001], [-0.16, 0.043, 0.046, 0.001, 0.003], [-0.23, 0.039, 0.041, 0, 0],
  [-0.272, 0.036, 0.038, 0, -0.003], [-0.30, 0.036, 0.038, 0, -0.005], [-0.328, 0.038, 0.039, 0, -0.002], [-0.37, 0.039, 0.039, 0, 0], [-0.43, 0.035, 0.034, 0, 0], [-0.49, 0.027, 0.029, 0, 0], [-0.535, 0.021, 0.028, 0, 0], [-0.56, 0.021, 0.029, 0, 0],
];

export const heavyFront = (y: number) => 0.090 * bell(y, 1.08, 0.13) + 0.022 * bell(y, 1.32, 0.14), heavySide = (y: number) => 0.050 * bell(y, 1.05, 0.20) + 0.014 * bell(y, 1.35, 0.12);
export const heavyBack = (y: number) => 0.022 * bell(y, 1.12, 0.12) + 0.018 * bell(y, 0.92, 0.10);
export const ARM_SPREAD = 0.026; // how far a heavy body holds its arms out

/** The head and neck that hats, veils and collars are shaped round: y, half width, front, back. A modelled head may be a little smaller, not larger. */
export const SCALP: number[][] = [
  [1.750, 0.004, -0.016, -0.030], [1.747, 0.026, 0.020, -0.056], [1.738, 0.0455, 0.050, -0.077], [1.722, 0.0615, 0.0725, -0.093], [1.700, 0.0720, 0.0862, -0.1025], [1.680, 0.0760, 0.0900, -0.106], [1.660, 0.0772, 0.0902, -0.1065],
  [1.640, 0.0765, 0.0865, -0.104], [1.620, 0.0745, 0.0845, -0.097], [1.600, 0.0722, 0.0852, -0.088], [1.580, 0.0688, 0.0862, -0.078], [1.560, 0.0640, 0.0862, -0.071], [1.545, 0.0596, 0.0850, -0.068], [1.532, 0.0560, 0.0830, -0.067],
  [1.523, 0.0550, 0.0740, -0.067], [1.516, 0.0550, 0.0580, -0.068], [1.508, 0.0550, 0.0470, -0.069], [1.490, 0.0560, 0.0410, -0.071], [1.465, 0.0590, 0.0400, -0.075], [1.440, 0.0620, 0.0400, -0.078],
];

export const HEAD_Z = -0.012;
/** A point of the plain head at angle a (0 ahead, + to their left) and height y. */
export function scalp(a: number, y: number, o: THREE.Vector3, thin = 1): THREE.Vector3 {
  const r = along(SCALP, y), n = lerp(1, thin, smooth(1.545, 1.505, y)), s = sin(a), c = cos(a), e = 2 / 2.05;
  return o.set(pw(s, e) * r[1] * n, y, HEAD_Z + pw(c, e) * (c >= 0 ? r[2] - HEAD_Z : HEAD_Z - r[3]) * n);
}

// ------------------------------------------------------------------------------------------------ grids

export interface Skin { a: number; b: number; c: number; wb: number; wc: number }
export interface Point { p: THREE.Vector3; ao: number; u: number; v: number; crease: number; s: Skin;
  /** which way it faces, where the grid itself cannot tell */ n: THREE.Vector3 | null;
  /** how far cloth stands off the leg under it, metres: what falls when the leg lies down */ loose: number;
  /** for what a heavy body does not change: the way hair runs, or where a nail is */ x: THREE.Vector3 }
export type At = (model: number, heavy: number, c: number, r: number, side: number, out: Point) => boolean;
export interface Level { cols: number[]; rows: number[] }
export interface Grid { part: Part; set: Set; side: number; cols: number; rows: number; at: At; near: boolean; mid?: Level; far?: Level; puff?: number;
  /** not a grid at all but `cols` + 1 loose points and the triangles between them, near and at the middle distance */ mesh?: [near: ArrayLike<number>, mid?: ArrayLike<number>] }

export const grids: Grid[] = [];
export const grid = (part: Part, set: Set, cols: number, rows: number, at: At, mid?: Level, far?: Level, o: { mirror?: boolean; near?: boolean; puff?: number; setR?: Set } = {}) => {
  for (const side of o.mirror ? [1, -1] : [1]) grids.push({ part, set: side < 0 ? o.setR ?? set : set, side, cols, rows, at, near: o.near ?? true, mid, far, puff: o.puff });
};
/** Points with triangles of their own. They must say which way they face. */
export const mesh = (part: Part, set: Set, count: number, at: At, near: ArrayLike<number>, o: { mid?: ArrayLike<number>; mirror?: boolean; setR?: Set } = {}) => {
  for (const side of o.mirror ? [1, -1] : [1]) grids.push({ part, set: side < 0 ? o.setR ?? set : set, side, cols: count - 1, rows: 0, at, near: true, mesh: [near, o.mid] });
};
/** The angle of a ring's column, with the seam behind. */
export const round = (c: number, n: number) => ((c * 2) / n - 1) * PI;
export const every = (n: number, last: number) => [...Array.from({ length: Math.ceil(last / n) }, (_, i) => i * n), last];
export const one = (b: number): Skin => ({ a: b, b, c: b, wb: 0, wc: 0 });

/** Below the waist: what the hips carry and what each thigh does, so that a coat or a skirt is led by the legs under it. */
export function hipSkin(x: number, y: number, spread: number, much: number): Skin {
  const w = smooth(0.985, 0.77, y) * much, l = smooth(-spread, spread, x);
  return { a: BONE.PELVIS, b: BONE.THIGH_L, c: BONE.THIGH_R, wb: w * l, wc: w * (1 - l) };
}
export const legSkin = (y: number, side: number): Skin => {
  const T = side > 0 ? BONE.THIGH_L : BONE.THIGH_R;
  return y > 0.33 ? { a: T, b: T + 1, c: T, wb: smooth(0.575, 0.425, y), wc: 0 } : { a: T + 1, b: T + 2, c: T, wb: 0.6 * smooth(0.13, 0.05, y), wc: 0 };
};
export const armSkin = (d: number, side: number): Skin => {
  const U = side > 0 ? BONE.UPPER_L : BONE.UPPER_R;
  if (d < 0.10) return { a: U, b: BONE.CHEST, c: U, wb: lerp(0.62, 0, smooth(-0.03, 0.09, d)), wc: 0 };
  if (d < 0.42) return { a: U, b: U + 1, c: U, wb: smooth(0.235, 0.365, d), wc: 0 };
  return wristSkin(d, side);
};
/** The forearm's end and the hand's root bend as one. */
export const wristSkin = (d: number, side: number): Skin => ({ a: side > 0 ? BONE.FORE_L : BONE.FORE_R, b: side > 0 ? BONE.HAND_L : BONE.HAND_R, c: BONE.CHEST, wb: smooth(0.525, 0.595, d), wc: 0 });
export const headSkin = (y: number): Skin => ({ a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: smooth(1.545, 1.475, y), wc: 0 });

/** A ring round the arm, d down it from the shoulder. */
export function armRing(f: Frame, heavy: number, d: number, a: number, more: number, o: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(f !== 'm'), k = f === 'm' ? 1 : f === 'f' ? 0.84 : 0.86, b = along(ARMS, -d), s = sin(a), c = cos(a), fat = heavy * 0.010 * smooth(0.0, 0.1, d) * smooth(0.52, 0.3, d);
  // u across (out from the body), z ahead
  const u = b[3] * k + s * (b[1] * k + more + fat), z = sz + b[4] + c * (b[2] * k + more + fat), n = cos(ARM_OUT), t = sin(ARM_OUT);
  o.set(sx + t * d + n * u + heavy * ARM_SPREAD * smooth(-0.02, 0.2, d), sy - n * d + t * u, z);
}
