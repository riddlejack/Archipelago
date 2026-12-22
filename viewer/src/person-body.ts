// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// What people are made of. The torso, leg and arm profiles started as its lofted figure; here every part is a grid of
// points worked out by a function, so a parka, a dress and a bare arm are the same grid holding different shapes. All
// shapes go into one texture and one draw can hold a whole crowd. Simpler levels are the same points with most left out.
import * as THREE from 'three/webgpu';
import { ARM_OUT, BONE, FORE, HIP_X, UPPER, shoulder } from './person-gait';

export const enum Part { TOP, COLLAR, SLEEVE, PANTS, SKIRT, LEG, ARM, HEAD, EAR, HAIR, HAT, HAND, SHOE, BAG, PHONE, STRAP }
export const enum Set { BODY, HEAD, HAIR, HAT, SHOE, PROP, HAND_L, HAND_R }
const SETS = 8;

const { sin, cos, abs, max, min, PI, hypot, sign, exp, floor, sqrt } = Math;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const t = a === b ? (x < a ? 0 : 1) : clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bell = (x: number, c: number, w: number) => exp(-(((x - c) / w) ** 2));
/** a bump round the body at angle a0 */
const lobe = (a: number, a0: number, w: number) => {
  let d = a - a0;
  d -= Math.round(d / (PI * 2)) * PI * 2;
  return exp(-(d * d) / (w * w));
};
const pw = (v: number, e: number) => sign(v) * abs(v) ** e;

const hash = (i: number, j: number, s: number) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s + 11, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise -1..1; u wraps after `wrap` cells. */
function noise(u: number, v: number, wrap: number, s: number): number {
  const i = floor(u), j = floor(v), a = u - i, b = v - j, x = a * a * (3 - 2 * a), y = b * b * (3 - 2 * b), m = (k: number) => ((k % wrap) + wrap) % wrap;
  return lerp(lerp(hash(m(i), j, s), hash(m(i + 1), j, s), x), lerp(hash(m(i), j + 1, s), hash(m(i + 1), j + 1, s), x), y) * 2 - 1;
}
/** Folds: rounded crests with sharp valleys. */
const folds = (u: number, v: number, wrap: number, s: number) => 1 - 2 * abs(noise(u, v, wrap, s)) ** 0.8;

/** A curve through rows of [y, ...values], y falling. */
function along(table: number[][], y: number): number[] {
  let i = 0;
  const n = table.length;
  if (y >= table[0][0]) return table[0];
  if (y <= table[n - 1][0]) return table[n - 1];
  while (y < table[i + 1][0]) i++;
  const a = table[max(i - 1, 0)], b = table[i], c = table[i + 1], d = table[min(i + 2, n - 1)], t = (b[0] - y) / (b[0] - c[0]), t2 = t * t, t3 = t2 * t;
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3));
}

// ------------------------------------------------------------------------------------------------ the figure under the clothes

type Frame = 'm' | 'f' | 'c';

// y, half width, front, back, centre z
const TORSO: Record<Frame, number[][]> = {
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
const LEGS: Record<Frame, number[][]> = {
  m: [[0.86, 0.082, 0.087, 0.090, 0.002], [0.77, 0.077, 0.083, 0.082, 0.006], [0.67, 0.069, 0.074, 0.071, 0.008], [0.59, 0.060, 0.064, 0.060, 0.007], [0.535, 0.054, 0.058, 0.054, 0.007], [0.50, 0.053, 0.058, 0.052, 0.007], [0.465, 0.050, 0.052, 0.052, 0.003],
    [0.415, 0.050, 0.047, 0.060, -0.002], [0.355, 0.051, 0.045, 0.066, -0.006], [0.29, 0.046, 0.042, 0.058, -0.006], [0.22, 0.038, 0.038, 0.045, -0.004], [0.16, 0.032, 0.036, 0.038, -0.002], [0.11, 0.032, 0.037, 0.038, 0], [0.07, 0.035, 0.045, 0.042, 0]],
  f: [[0.86, 0.086, 0.086, 0.093, 0.002], [0.77, 0.079, 0.080, 0.081, 0.006], [0.67, 0.068, 0.070, 0.068, 0.008], [0.59, 0.056, 0.059, 0.056, 0.007], [0.535, 0.049, 0.053, 0.049, 0.007], [0.50, 0.048, 0.053, 0.047, 0.007], [0.465, 0.045, 0.047, 0.047, 0.003],
    [0.415, 0.045, 0.042, 0.053, -0.002], [0.355, 0.046, 0.041, 0.058, -0.005], [0.29, 0.041, 0.038, 0.050, -0.005], [0.22, 0.033, 0.034, 0.039, -0.003], [0.16, 0.027, 0.031, 0.033, -0.001], [0.11, 0.027, 0.032, 0.033, 0], [0.07, 0.030, 0.040, 0.037, 0]],
  c: [[0.86, 0.080, 0.080, 0.084, 0.002], [0.77, 0.072, 0.075, 0.074, 0.006], [0.67, 0.062, 0.065, 0.063, 0.008], [0.59, 0.053, 0.056, 0.053, 0.007], [0.535, 0.050, 0.055, 0.050, 0.007], [0.50, 0.050, 0.056, 0.049, 0.007], [0.465, 0.046, 0.048, 0.047, 0.003],
    [0.415, 0.045, 0.042, 0.051, -0.002], [0.355, 0.045, 0.041, 0.054, -0.005], [0.29, 0.041, 0.039, 0.048, -0.005], [0.22, 0.035, 0.036, 0.040, -0.003], [0.16, 0.031, 0.034, 0.035, -0.001], [0.11, 0.031, 0.035, 0.035, 0], [0.07, 0.034, 0.043, 0.039, 0]],
};
// distance down the arm (as -d, so it falls), across, front to back, and the axis' own lean out and forward
const ARMS: number[][] = [
  [0.022, 0.024, 0.032, -0.026, 0], [0.008, 0.040, 0.049, -0.015, 0], [-0.012, 0.047, 0.055, -0.009, 0], [-0.05, 0.049, 0.053, -0.003, 0], [-0.10, 0.046, 0.049, 0.000, 0.001], [-0.16, 0.043, 0.046, 0.001, 0.003], [-0.23, 0.039, 0.041, 0, 0],
  [-0.272, 0.036, 0.038, 0, -0.003], [-0.30, 0.036, 0.038, 0, -0.005], [-0.328, 0.038, 0.039, 0, -0.002], [-0.37, 0.039, 0.039, 0, 0], [-0.43, 0.035, 0.034, 0, 0], [-0.49, 0.027, 0.029, 0, 0], [-0.535, 0.021, 0.028, 0, 0], [-0.56, 0.021, 0.029, 0, 0],
];

const heavyFront = (y: number) => 0.090 * bell(y, 1.08, 0.13) + 0.022 * bell(y, 1.32, 0.14), heavySide = (y: number) => 0.050 * bell(y, 1.05, 0.20) + 0.014 * bell(y, 1.35, 0.12);
const heavyBack = (y: number) => 0.022 * bell(y, 1.12, 0.12) + 0.018 * bell(y, 0.92, 0.10);
const ARM_SPREAD = 0.026; // how far a heavy body holds its arms out

// ------------------------------------------------------------------------------------------------ clothes

export interface Outfit {
  frame: Frame;
  /** cloth over skin, how much it hangs straight from the chest, how far it flares, where it ends */
  ease: number; hang: number; flare: number; hem: number;
  /** along the arm: 0.15 a T-shirt, 0.55 the wrist */
  sleeve: number; sleeveEase: number;
  /** how rumpled, and how much it folds in hanging pleats */
  crumple: number; pleat: number; quilt?: number;
  collar: 'crew' | 'shirt' | 'hood' | 'jacket' | 'funnel' | 'scarf' | 'scoop';
  /** where trousers end; 0 for none (a dress, or bare legs under a skirt) */
  leg: number; legEase: [thigh: number, knee: number, ankle: number];
  /** a skirt of its own, from the waist down to here */
  skirt?: number; skirtFlare?: number;
}

const SHORT = 0.17, LONG = 0.552;
export const OUTFITS: Record<string, Outfit> = {
  mTee: { frame: 'm', ease: 0.010, hang: 0.62, flare: 0.00, hem: 0.885, sleeve: 0.20, sleeveEase: 0.013, crumple: 0.8, pleat: 0.7, collar: 'crew', leg: 0.055, legEase: [0.008, 0.012, 0.022] },
  mTeeShorts: { frame: 'm', ease: 0.010, hang: 0.62, flare: 0.00, hem: 0.885, sleeve: 0.20, sleeveEase: 0.013, crumple: 0.8, pleat: 0.7, collar: 'crew', leg: 0.50, legEase: [0.014, 0.026, 0.03] },
  mShirt: { frame: 'm', ease: 0.012, hang: 0.55, flare: 0.00, hem: 0.865, sleeve: LONG - 0.012, sleeveEase: 0.009, crumple: 1.1, pleat: 0.8, collar: 'shirt', leg: 0.05, legEase: [0.008, 0.011, 0.018] },
  mHood: { frame: 'm', ease: 0.020, hang: 0.72, flare: -0.012, hem: 0.905, sleeve: LONG, sleeveEase: 0.011, crumple: 1.2, pleat: 0.35, collar: 'hood', leg: 0.05, legEase: [0.008, 0.012, 0.020] },
  mBlazer: { frame: 'm', ease: 0.018, hang: 0.45, flare: 0.012, hem: 0.835, sleeve: LONG - 0.008, sleeveEase: 0.010, crumple: 0.5, pleat: 0.25, collar: 'jacket', leg: 0.045, legEase: [0.009, 0.014, 0.028] },
  mCoat: { frame: 'm', ease: 0.028, hang: 0.72, flare: 0.030, hem: 0.56, sleeve: LONG + 0.006, sleeveEase: 0.016, crumple: 0.6, pleat: 0.7, collar: 'jacket', leg: 0.045, legEase: [0.008, 0.013, 0.024] },
  mParka: { frame: 'm', ease: 0.036, hang: 0.80, flare: 0.000, hem: 0.80, sleeve: LONG + 0.006, sleeveEase: 0.024, crumple: 0.9, pleat: 0.2, collar: 'hood', leg: 0.05, legEase: [0.008, 0.012, 0.020] },
  mPuffer: { frame: 'm', ease: 0.036, hang: 0.85, flare: -0.010, hem: 0.90, sleeve: LONG, sleeveEase: 0.026, crumple: 0.5, pleat: 0.0, quilt: 0.012, collar: 'funnel', leg: 0.05, legEase: [0.007, 0.011, 0.018] },
  fTee: { frame: 'f', ease: 0.008, hang: 0.45, flare: 0.00, hem: 0.915, sleeve: SHORT, sleeveEase: 0.010, crumple: 0.7, pleat: 0.6, collar: 'scoop', leg: 0.085, legEase: [0.004, 0.005, 0.008] },
  fTeeShorts: { frame: 'f', ease: 0.008, hang: 0.5, flare: 0.00, hem: 0.93, sleeve: SHORT, sleeveEase: 0.010, crumple: 0.7, pleat: 0.6, collar: 'scoop', leg: 0.66, legEase: [0.012, 0.03, 0.03] },
  fKnit: { frame: 'f', ease: 0.018, hang: 0.72, flare: -0.004, hem: 0.875, sleeve: LONG + 0.012, sleeveEase: 0.014, crumple: 1.0, pleat: 0.4, collar: 'crew', leg: 0.09, legEase: [0.004, 0.005, 0.006] },
  fJacket: { frame: 'f', ease: 0.016, hang: 0.45, flare: 0.006, hem: 0.925, sleeve: LONG, sleeveEase: 0.011, crumple: 0.8, pleat: 0.2, collar: 'jacket', leg: 0.075, legEase: [0.005, 0.007, 0.010] },
  fWide: { frame: 'f', ease: 0.012, hang: 0.40, flare: 0.00, hem: 0.985, sleeve: LONG - 0.01, sleeveEase: 0.013, crumple: 0.8, pleat: 0.6, collar: 'shirt', leg: 0.035, legEase: [0.014, 0.034, 0.058] },
  fDress: { frame: 'f', ease: 0.007, hang: 0.12, flare: 0.075, hem: 0.52, sleeve: 0.13, sleeveEase: 0.010, crumple: 0.4, pleat: 1.5, collar: 'scoop', leg: 0, legEase: [0, 0, 0] },
  fSkirt: { frame: 'f', ease: 0.010, hang: 0.3, flare: 0.00, hem: 0.985, sleeve: 0.34, sleeveEase: 0.010, crumple: 0.7, pleat: 0.5, collar: 'scoop', leg: 0, legEase: [0, 0, 0], skirt: 0.42, skirtFlare: 0.085 },
  fCoat: { frame: 'f', ease: 0.026, hang: 0.40, flare: 0.050, hem: 0.50, sleeve: LONG + 0.008, sleeveEase: 0.014, crumple: 0.6, pleat: 0.7, collar: 'jacket', leg: 0.08, legEase: [0.004, 0.005, 0.007] },
  fParka: { frame: 'f', ease: 0.032, hang: 0.70, flare: 0.004, hem: 0.72, sleeve: LONG + 0.008, sleeveEase: 0.022, crumple: 0.9, pleat: 0.2, collar: 'hood', leg: 0.08, legEase: [0.004, 0.005, 0.007] },
  fPuffer: { frame: 'f', ease: 0.030, hang: 0.70, flare: 0.004, hem: 0.89, sleeve: LONG, sleeveEase: 0.023, crumple: 0.5, pleat: 0, quilt: 0.011, collar: 'scarf', leg: 0.08, legEase: [0.004, 0.006, 0.008] },
  mScarf: { frame: 'm', ease: 0.028, hang: 0.70, flare: 0.024, hem: 0.64, sleeve: LONG + 0.006, sleeveEase: 0.016, crumple: 0.6, pleat: 0.6, collar: 'scarf', leg: 0.045, legEase: [0.008, 0.012, 0.022] },
  cTee: { frame: 'c', ease: 0.012, hang: 0.8, flare: 0.006, hem: 0.865, sleeve: 0.22, sleeveEase: 0.014, crumple: 0.9, pleat: 0.7, collar: 'crew', leg: 0.53, legEase: [0.016, 0.028, 0.03] },
  cHood: { frame: 'c', ease: 0.020, hang: 0.85, flare: -0.006, hem: 0.875, sleeve: LONG, sleeveEase: 0.017, crumple: 1.2, pleat: 0.3, collar: 'hood', leg: 0.05, legEase: [0.012, 0.016, 0.022] },
  cDress: { frame: 'c', ease: 0.009, hang: 0.5, flare: 0.085, hem: 0.52, sleeve: 0.15, sleeveEase: 0.012, crumple: 0.4, pleat: 1.4, collar: 'scoop', leg: 0, legEase: [0, 0, 0] },
  cPuffer: { frame: 'c', ease: 0.036, hang: 0.9, flare: -0.004, hem: 0.865, sleeve: LONG, sleeveEase: 0.027, crumple: 0.5, pleat: 0, quilt: 0.012, collar: 'funnel', leg: 0.05, legEase: [0.010, 0.014, 0.018] },
};
export const OUTFIT_NAMES = Object.keys(OUTFITS);

// ------------------------------------------------------------------------------------------------ heads

interface Face { w: number; jaw: number; long: number; nose: number; noseW: number; cheek: number; brow: number; lips: number; chin: number; age: number; neck: number; child: number }
const face = (w: number, jaw: number, long: number, nose: number, noseW: number, cheek: number, brow: number, lips: number, chin: number, age: number, neck: number, child = 0): Face => ({ w, jaw, long, nose, noseW, cheek, brow, lips, chin, age, neck, child });
/** Six men, six women, two children: the seventh of each sort below is old. */
export const FACES: Face[] = [
  face(1.00, 1.00, 0, 1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 0.1, 1.0), face(1.03, 1.10, -0.003, 0.95, 1.22, 0.3, 0.9, 1.6, 0.9, 0.1, 1.08), face(0.96, 0.94, 0.005, 1.18, 0.92, -0.4, 1.2, 0.8, 1.2, 0.3, 0.96),
  face(1.05, 1.13, 0, 0.9, 1.1, 1.2, 0.8, 1.0, 0.8, 0.3, 1.2), face(0.99, 0.98, 0.002, 0.82, 1.12, 0.5, 0.6, 1.1, 0.9, 0.0, 1.0), face(0.98, 1.0, 0.003, 1.2, 1.12, -0.6, 1.2, 0.6, 1.0, 1.0, 0.95),
  face(0.955, 0.86, 0, 0.76, 0.86, 0.4, 0.3, 1.3, 0.8, 0.0, 0.84), face(0.97, 0.90, -0.002, 0.74, 1.08, 0.8, 0.3, 1.8, 0.7, 0.0, 0.86), face(0.93, 0.84, 0.004, 0.92, 0.85, -0.1, 0.4, 1.0, 1.0, 0.1, 0.80),
  face(0.99, 0.96, 0, 0.72, 0.95, 1.4, 0.3, 1.2, 0.7, 0.2, 0.98), face(0.955, 0.88, 0.001, 0.68, 1.0, 0.6, 0.2, 1.1, 0.8, 0.0, 0.83), face(0.95, 0.91, 0.002, 0.95, 1.0, -0.2, 0.4, 0.7, 0.9, 1.0, 0.84),
  face(1.00, 0.86, -0.006, 0.52, 0.86, 1.3, 0.1, 1.2, 0.5, 0.0, 0.70, 1), face(0.98, 0.84, -0.005, 0.50, 0.84, 1.1, 0.1, 1.3, 0.5, 0.0, 0.68, 1),
];
export const HEAD_Z = -0.012;
// y, half width, front, back (absolute z)
const SKULL: number[][] = [
  [1.750, 0.004, -0.018, -0.030], [1.747, 0.026, 0.014, -0.056], [1.738, 0.0455, 0.042, -0.077], [1.722, 0.0615, 0.066, -0.093], [1.700, 0.0720, 0.082, -0.1025], [1.680, 0.0760, 0.0885, -0.106], [1.660, 0.0772, 0.0902, -0.1065],
  [1.640, 0.0765, 0.0865, -0.104], [1.620, 0.0745, 0.0845, -0.097], [1.600, 0.0722, 0.0852, -0.088], [1.580, 0.0688, 0.0862, -0.078], [1.560, 0.0640, 0.0862, -0.071], [1.545, 0.0596, 0.0850, -0.068], [1.532, 0.0560, 0.0830, -0.067],
  [1.523, 0.0550, 0.0740, -0.067], [1.516, 0.0550, 0.0580, -0.068], [1.508, 0.0550, 0.0470, -0.069], [1.490, 0.0560, 0.0410, -0.071], [1.465, 0.0590, 0.0400, -0.075], [1.440, 0.0620, 0.0400, -0.078],
];

/** The face without its features: a point at angle a (0 ahead, + to their left) and height y. */
function skull(F: Face, a: number, y: number, o: THREE.Vector3): THREE.Vector3 {
  const r = along(SKULL, y), neck = smooth(1.53, 1.505, y), jawed = smooth(1.60, 1.545, y);
  const w = r[1] * lerp(lerp(F.w, F.jaw, jawed), F.neck, neck) * (1 + F.child * 0.05 * bell(y, 1.68, 0.05)), front = r[2] * lerp(1, F.neck, neck) + F.child * (0.004 * bell(y, 1.68, 0.03) - 0.006 * bell(y, 1.545, 0.03)), back = r[3] * lerp(1, F.neck, neck * 0.7);
  const s = sin(a), c = cos(a), ex = 2 / lerp(2.12, 1.95, jawed), zc = HEAD_Z;
  o.set(pw(s, ex) * w, y, zc + (c >= 0 ? pw(c, ex) * (front - zc) : pw(c, ex) * (zc - back)));
  // the jaw's edge climbs from the chin to under the ear, and the neck is set back beneath it
  const d = abs(a - Math.round(a / (PI * 2)) * PI * 2);
  if (y < 1.58 && y > 1.45 && d < 2.0) {
    const edge = lerp(1.521, 1.556, smooth(0.45, 1.45, d)) - 0.003 * (F.jaw - 0.95) * 10 * smooth(0.6, 1.3, d), in_ = smooth(0.001, 0.021, edge - y) * smooth(2.0, 1.55, d) * smooth(1.45, 1.50, y);
    const R = hypot(o.x, o.z - zc), k = 1 - (in_ * lerp(0.004, 0.0165, smooth(0.25, 0.7, d)) * lerp(1, 0.55, smooth(1.0, 1.6, d))) / R;
    o.x *= k; o.z = zc + (o.z - zc) * k;
    // and the bone itself is a little proud
    o.x *= 1 + 0.03 * bell(y, edge + 0.008, 0.010) * smooth(0.6, 1.1, d) * smooth(1.75, 1.4, d) * F.jaw;
  }
  // full cheeks and jowls
  const side = abs(o.x);
  o.x *= 1 + F.cheek * 0.045 * bell(y, 1.572, 0.026) * smooth(0, 0.05, o.z);
  o.z += F.cheek * 0.0028 * bell(side, 0.04, 0.02) * bell(y, 1.580, 0.022) * smooth(0, 0.04, o.z) + F.age * 0.002 * bell(side, 0.036, 0.012) * bell(y, 1.545, 0.014);
  return o;
}

function facePoint(F: Face, a: number, y: number, o: THREE.Vector3): THREE.Vector3 {
  skull(F, a, y, o);
  if (cos(a) < 0.2) return o;
  const x = abs(o.x), nose = [[1.655, 0.0005], [1.642, 0.0025], [1.632, 0.0065], [1.620, 0.0125], [1.606, 0.0170], [1.596, 0.0202], [1.5895, 0.0208], [1.584, 0.0172], [1.579, 0.0092], [1.574, 0.0024], [1.566, 0]];
  const h = along(nose, y)[1] * F.nose, wide = lerp(0.0072, 0.0100, smooth(1.63, 1.59, y)) * lerp(1, F.noseW, smooth(1.62, 1.59, y));
  let d = h * exp(-((x / wide) ** 2.4));
  d += 0.0018 * bell(x, 0, 0.007) * bell(y, 1.591, 0.006) + 0.0078 * bell(x, 0.0128 * F.noseW, 0.0045) * bell(y, 1.5862, 0.0056) * lerp(0.7, 1, F.nose);
  // eyes: a hollow under the brow, a ball in it
  d += -0.0115 * bell(x, 0.030, 0.0165) * bell(y, 1.6345, 0.0105) + 0.0072 * bell(x, 0.0318, 0.0118) * bell(y, 1.6325, 0.0072);
  d += (0.0022 + 0.0026 * F.brow) * bell(x, 0.024, 0.022) * bell(y, 1.6510, 0.0062);
  d += 0.0040 * bell(x, 0.046, 0.015) * bell(y, 1.606, 0.013);
  // mouth
  const lip = 0.0024 * F.lips;
  d += (0.0018 + lip) * bell(x, 0, 0.0195) * bell(y, 1.5615, 0.0042) + (0.0022 + lip) * bell(x, 0, 0.0170) * bell(y, 1.5505, 0.0045) - 0.0042 * bell(x, 0, 0.0235) * bell(y, 1.5562, 0.0019);
  d += 0.0030 * bell(x, 0, 0.026) * bell(y, 1.557, 0.014) - 0.0012 * bell(x, 0, 0.0035) * bell(y, 1.569, 0.005) - 0.0022 * bell(x, 0.0262, 0.005) * bell(y, 1.556, 0.005);
  d += -0.0030 * bell(x, 0, 0.018) * bell(y, 1.5415, 0.0045) + 0.0060 * F.chin * bell(x, 0, 0.016) * bell(y, 1.5300, 0.0085);
  // the fold from nose to mouth, and what years add
  const fold = abs(x - lerp(0.0185, 0.029, clamp((1.583 - y) / 0.03)));
  d -= (0.0006 + 0.0016 * F.age) * exp(-((fold / 0.003) ** 2)) * smooth(1.592, 1.58, y) * smooth(1.548, 1.556, y);
  d -= F.age * 0.0022 * bell(x, 0.032, 0.012) * bell(y, 1.617, 0.004);
  o.z += d;
  o.y += F.long * smooth(1.63, 1.54, y) * -1 * smooth(1.50, 1.53, y);
  return o;
}

// ------------------------------------------------------------------------------------------------ hair and hats

interface Hair {
  /** thickness on top, at the sides and at the edge */
  top: number; side: number; rough: number;
  /** how far the hairline has gone back; how far hair hangs below it, and how full it hangs */
  back?: number; hang?: number; full?: number;
  /** hair gathered behind: centre y, z and size, and how long its tail is */
  knot?: [y: number, z: number, size: number, tail: number]; part?: number;
}
export const HAIRS: Record<string, Hair> = {
  none: { top: 0, side: 0, rough: 0 },
  buzz: { top: 0.0035, side: 0.003, rough: 0.0 },
  crop: { top: 0.013, side: 0.006, rough: 0.0035 },
  sidePart: { top: 0.022, side: 0.009, rough: 0.003, part: 0.028 },
  curly: { top: 0.026, side: 0.015, rough: 0.0085 },
  thin: { top: 0.007, side: 0.007, rough: 0.002, back: 0.034 },
  wavyMan: { top: 0.025, side: 0.019, rough: 0.0065 },
  bob: { top: 0.018, side: 0.014, rough: 0.0025, hang: 0.105, full: 1.0, part: 0.02 },
  long: { top: 0.016, side: 0.012, rough: 0.0025, hang: 0.27, full: 0.9, part: 0.0 },
  wavy: { top: 0.022, side: 0.020, rough: 0.006, hang: 0.22, full: 1.35, part: -0.022 },
  pony: { top: 0.009, side: 0.007, rough: 0.0015, knot: [1.655, -0.135, 0.026, 0.23] },
  bun: { top: 0.009, side: 0.007, rough: 0.0015, knot: [1.695, -0.125, 0.036, 0] },
  afro: { top: 0.046, side: 0.040, rough: 0.012 },
  lowBun: { top: 0.011, side: 0.009, rough: 0.002, knot: [1.590, -0.118, 0.034, 0], part: 0.0 },
  child: { top: 0.016, side: 0.011, rough: 0.005 },
};
export const HAIR_NAMES = Object.keys(HAIRS);

/** Where hair begins, all round the head. */
const hairline = (a: number, back: number) => {
  const d = (abs(a) * 180) / PI;
  return along([[0, 1.708], [-22, 1.7075], [-40, 1.700], [-54, 1.688], [-64, 1.668], [-73, 1.640], [-80, 1.613], [-86, 1.612], [-92, 1.640], [-100, 1.648], [-114, 1.632], [-130, 1.585], [-150, 1.553], [-180, 1.548]], -d)[1] + back * smooth(75, 30, d);
};

export const HATS = ['none', 'beanie', 'cap', 'sunHat'] as const;

// ------------------------------------------------------------------------------------------------ grids

interface Skin { a: number; b: number; c: number; wb: number; wc: number }
interface Point { p: THREE.Vector3; ao: number; u: number; v: number; crease: number; s: Skin }
type At = (model: number, heavy: number, c: number, r: number, side: number, out: Point) => boolean;
interface Level { cols: number[]; rows: number[] }
interface Grid { part: Part; set: Set; side: number; cols: number; rows: number; at: At; near: boolean; mid?: Level; far?: Level; puff?: number }

const grids: Grid[] = [];
const grid = (part: Part, set: Set, cols: number, rows: number, at: At, mid?: Level, far?: Level, o: { mirror?: boolean; near?: boolean; puff?: number; setR?: Set } = {}) => {
  for (const side of o.mirror ? [1, -1] : [1]) grids.push({ part, set: side < 0 ? o.setR ?? set : set, side, cols, rows, at, near: o.near ?? true, mid, far, puff: o.puff });
};
/** The angle of a ring's column, with the seam behind. */
const round = (c: number, n: number) => ((c * 2) / n - 1) * PI;
const every = (n: number, last: number) => [...Array.from({ length: Math.ceil(last / n) }, (_, i) => i * n), last];
const one = (b: number): Skin => ({ a: b, b, c: b, wb: 0, wc: 0 });

/** Below the waist: what the hips carry and what each thigh does, so that a coat or a skirt is led by the legs under it. */
function hipSkin(x: number, y: number, spread: number, much: number): Skin {
  const w = smooth(0.985, 0.77, y) * much, l = smooth(-spread, spread, x);
  return { a: BONE.PELVIS, b: BONE.THIGH_L, c: BONE.THIGH_R, wb: w * l, wc: w * (1 - l) };
}
const legSkin = (y: number, side: number): Skin => {
  const T = side > 0 ? BONE.THIGH_L : BONE.THIGH_R;
  return y > 0.33 ? { a: T, b: T + 1, c: T, wb: smooth(0.575, 0.425, y), wc: 0 } : { a: T + 1, b: T + 2, c: T, wb: 0.6 * smooth(0.13, 0.05, y), wc: 0 };
};
const armSkin = (d: number, side: number): Skin => {
  const U = side > 0 ? BONE.UPPER_L : BONE.UPPER_R;
  if (d < 0.10) return { a: U, b: BONE.CHEST, c: U, wb: lerp(0.62, 0, smooth(-0.03, 0.09, d)), wc: 0 };
  if (d < 0.42) return { a: U, b: U + 1, c: U, wb: smooth(0.235, 0.365, d), wc: 0 };
  return wristSkin(d, side);
};
/** The forearm's end and the hand's root bend as one. */
const wristSkin = (d: number, side: number): Skin => ({ a: side > 0 ? BONE.FORE_L : BONE.FORE_R, b: side > 0 ? BONE.HAND_L : BONE.HAND_R, c: BONE.CHEST, wb: smooth(0.525, 0.595, d), wc: 0 });
const headSkin = (y: number): Skin => ({ a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: smooth(1.545, 1.475, y), wc: 0 });

const outfits = Object.values(OUTFITS);

/** The torso in its clothes at any height, as [half width, front, back, centre]: cloth falls from what stands out above it. */
const hung = new Map<number, Float64Array>();
const HY0 = 1.54, HSTEP = 0.01;
function clothed(model: number, heavy: number, y: number): [number, number, number, number] {
  const key = model * 2 + heavy;
  let t = hung.get(key);
  if (!t) {
    const O = outfits[model], n = 130;
    hung.set(key, (t = new Float64Array(n * 4)));
    let mx = 0, mf = 0, mb = 0;
    for (let i = 0; i < n; i++) {
      const yy = HY0 - i * HSTEP, b = along(TORSO[O.frame], yy), low = smooth(1.38, 1.24, yy), on = smooth(1.515, 1.43, yy), hang = lerp(O.hang, 1, smooth(0.95, 0.86, yy));
      const rx = b[1] + heavy * heavySide(yy), rf = b[2] + b[4] + heavy * heavyFront(yy), rb = b[3] - b[4] + heavy * heavyBack(yy);
      mx = max(mx * (yy < 0.9 ? 1 : 0.9995), yy < 1.40 ? rx - 0.012 : 0); mf = max(mf, rf); mb = max(mb, rb);
      const fl = O.flare * max(0, 1.02 - yy) / 0.45, e = O.ease * on + 0.003;
      t[i * 4] = lerp(rx, max(rx, mx), hang * low) + e + fl;
      t[i * 4 + 1] = lerp(rf, max(rf, mf), hang * low) + e + fl * 1.1;
      t[i * 4 + 2] = lerp(rb, max(rb, mb - 0.01), hang * low * 0.8) + e + fl * 1.1;
      t[i * 4 + 3] = 0;
    }
  }
  const f = clamp((HY0 - y) / HSTEP, 0, 128.99), i = floor(f), k = f - i;
  return [0, 1, 2, 3].map((c) => lerp(t![i * 4 + c], t![i * 4 + 4 + c], k)) as [number, number, number, number];
}

/** A point of the garment on the trunk at angle a. */
function garment(model: number, heavy: number, a: number, y: number, o: THREE.Vector3): void {
  const O = outfits[model], [rx, rf, rb] = clothed(model, heavy, y), s = sin(a), c = cos(a);
  const ex = 2 / (y > 1.47 ? 2 : lerp(2, lerp(2.45, 2.15, smooth(1.2, 0.95, y)), smooth(1.47, 1.40, y)));
  o.set(pw(s, ex) * rx, y, pw(c, ex) * (c >= 0 ? rf : rb));
  let d = 0;
  if (O.frame === 'f') d += 0.024 * bell(y, 1.325, 0.052) * (lobe(a, 0.52, 0.36) + lobe(a, -0.52, 0.36)) * (1 - O.ease * 9) - 0.006 * bell(y, 1.33, 0.05) * lobe(a, 0, 0.2);
  if (O.frame === 'm') d += 0.006 * bell(y, 1.36, 0.05) * (lobe(a, 0.45, 0.35) + lobe(a, -0.45, 0.35));
  d += 0.007 * bell(y, 1.36, 0.06) * (lobe(a, PI - 0.55, 0.35) + lobe(a, PI + 0.55, 0.35)) - 0.007 * bell(y, 1.28, 0.16) * lobe(a, PI, 0.22) * (1 - O.hang * 0.6);
  const seat = 0.012 * bell(y, 0.92, 0.055) * (1 - smooth(0.02, 0.05, O.ease));
  d += seat * (lobe(a, PI - 0.5, 0.42) + lobe(a, PI + 0.5, 0.42) - 0.7 * lobe(a, PI, 0.16));
  o.x += s * d;
  o.z += c * d;
}

const TOP_COLS = 32, TOP_ROWS = 27;
const TOP_FIXED = [1.512, 1.497, 1.483, 1.469, 1.452, 1.43, 1.40, 1.365, 1.33, 1.29];
grid(Part.TOP, Set.BODY, TOP_COLS, TOP_ROWS, (m, heavy, c, r, _s, o) => {
  const O = outfits[m], a = round(c, TOP_COLS), last = TOP_ROWS - 3, n = TOP_FIXED.length;
  const under = max(0, r - last), rr = min(r, last);
  let y = rr < n ? TOP_FIXED[rr] : lerp(1.29, O.hem, (rr - n + 1) / (last - n + 1));
  garment(m, heavy, a, y, o.p);
  // the neck hole drops at the front
  if (rr < 6) o.p.y -= (O.collar === 'scoop' ? 0.050 : O.collar === 'crew' ? 0.026 : 0.018) * max(0, cos(a)) ** 3 * (1 - rr / 6);
  const s = sin(a), co = cos(a), low = smooth(1.33, O.hem, y), R = hypot(o.p.x, o.p.z), nearHem = bell(y, O.hem + 0.05, 0.05);
  let d = 0.013 * O.pleat * low * folds((a / PI) * 5, y * 1.3 + 3, 10, 5) * (y < 0.95 ? 1.25 : 1);
  d += 0.0065 * O.crumple * (nearHem + 0.6 * bell(y, 1.14, 0.09)) * folds((a / PI) * 3, y * 15, 6, 9);
  // creases that run from the arm holes in toward the chest and the back
  d += 0.0045 * O.crumple * bell(y, 1.34, 0.07) * smooth(0.45, 0.85, abs(s)) * folds((a / PI) * 4, y * 17 + abs(a) * 4, 8, 12);
  if (O.quilt) d += O.quilt * (abs(sin((y - 0.04 * abs(co)) * PI / 0.062)) ** 0.5 - 0.6) * smooth(1.49, 1.44, y);
  if (O.collar === 'hood' && !O.quilt && O.ease < 0.03) d -= 0.010 * bell(y, O.hem + 0.012, 0.022); // ribbed waistband
  const k = 1 + d / max(R, 0.05);
  o.p.x *= k; o.p.z *= k;
  if (under) {
    // turned up inside, so that the edge has a thickness and hides what is above it
    const q = under === 1 ? 1 - 0.010 / R : 1 - 0.03 / R;
    o.p.x *= q; o.p.z *= q; o.p.y += under === 1 ? 0.001 : 0.045;
  }
  y = o.p.y;
  const pit = smooth(0.8, 0.98, abs(s)) * bell(y, 1.31, 0.10);
  o.ao = (1 - 0.45 * pit) * (1 - 0.25 * smooth(1.13, 0.98, y) * smooth(0.85, 1, abs(s))) * (under ? 0.35 : 1) * (1 - 0.22 * clamp(-d * 90)) * lerp(1, 0.75, smooth(0.8, 0.5, y));
  o.u = a * 0.16; o.v = y; o.crease = O.quilt ? 0.35 : 0.35 * O.crumple + 0.5 * nearHem * O.crumple;
  if (y > 1.17) {
    const U = o.p.x > 0 ? BONE.UPPER_L : BONE.UPPER_R, w = 0.22 * smooth(0.13, 0.17, abs(o.p.x)) * smooth(1.30, 1.40, y);
    o.s = { a: BONE.CHEST, b: U, c: BONE.HEAD, wb: w, wc: 0.30 * smooth(1.485, 1.515, y) };
  } else if (y > 0.985) o.s = { a: BONE.PELVIS, b: BONE.CHEST, c: BONE.PELVIS, wb: smooth(1.03, 1.17, y), wc: 0 };
  else o.s = hipSkin(o.p.x, y, 0.13, O.hem > 0.8 ? 0.75 : 1);
  return true;
}, { cols: [0, 4, 8, 12, 16, 20, 24, 28, 32], rows: [0, 3, 5, 9, 14, 19, 24] }, { cols: [0, 8, 16, 24, 32], rows: [1, 5, 14, 24] });

/** The skin of the neck, that collars stand round. */
const neckAt = (f: Frame, a: number, y: number, o: THREE.Vector3) => skull(FACES[f === 'm' ? 0 : f === 'f' ? 6 : 12], a, y, o);

const COL_ROWS = 6, _n = new THREE.Vector3(), _g = new THREE.Vector3(), _h = new THREE.Vector3();
grid(Part.COLLAR, Set.BODY, 24, COL_ROWS, (m, heavy, c, row, _s, o) => {
  const O = outfits[m], r = O.collar === 'shirt' || O.collar === 'jacket' ? COL_ROWS - row : row, a = round(c, 24), t = r / COL_ROWS, front = max(0, cos(a)), back = max(0, -cos(a)), f3 = front ** 3;
  const drop = (O.collar === 'scoop' ? 0.050 : O.collar === 'crew' ? 0.026 : 0.018) * f3;
  garment(m, heavy, a, 1.505, _g);
  _g.y -= drop;
  const edge = hypot(_g.x, _g.z), ring = (y: number, out: number) => {
    neckAt(O.frame, a, y, _n);
    const R = hypot(_n.x, _n.z);
    o.p.set(_n.x * (1 + out / R), y, _n.z * (1 + out / R));
  };
  neckAt(O.frame, a, 1.495, _n);
  const bare = hypot(_n.x, _n.z);
  /** Where the garment lies `out` from the neck, and `up` above it. */
  const lie = (out: number, up: number) => {
    let hi = 1.53, lo = 1.40;
    for (let i = 0; i < 9; i++) {
      const mid = (hi + lo) / 2;
      garment(m, heavy, a, mid, _h);
      if (hypot(_h.x, _h.z) < bare + out) hi = mid; else lo = mid;
    }
    o.p.set(_n.x * (1 + out / bare), (hi + lo) / 2 + up - drop * smooth(0.055, 0, out), _n.z * (1 + out / bare));
  };
  o.ao = 1; o.u = a * 0.07; o.v = t * 0.05; o.crease = 0.15;
  if (O.collar === 'crew' || O.collar === 'scoop') {
    const w = PI * t, thick = O.ease > 0.015 ? 0.006 : 0.003; // a rib laid round the neck hole
    const k = 1 + (0.010 - 0.020 * t + thick * sin(w)) / edge;
    o.p.set(_g.x * k, _g.y - 0.006 + 0.013 * t + thick * sin(w), _g.z * k);
    if (r === COL_ROWS) o.p.y -= 0.014;
  } else if (O.collar === 'shirt' || (O.collar === 'jacket' && front > 0.42)) {
    // stands up, turns over and falls to two points
    const point = lobe(a, 0.40, 0.18) + lobe(a, -0.40, 0.18), gap = lobe(a, 0, 0.17), out = 0.037 + 0.015 * point - 0.024 * gap;
    if (r === 0) lie(0.006, -0.002);
    else if (r < 4) { lie(0.006, 0); ring(max(o.p.y + 0.012, lerp(1.494, 1.523, smooth(0.6, -0.7, cos(a)))) + [0, -0.006, 0, -0.004][r], [0, 0.006, 0.010, 0.014][r]); }
    else lie(r === 4 ? 0.014 + (out - 0.014) * 0.55 : out, [0.010, 0.0045, -0.004][r - 4]);
  } else if (O.collar === 'jacket') {
    const top = lerp(1.503, 1.526, smooth(0.42, -0.3, cos(a)));
    if (r === 0) lie(0.012, -0.002);
    else if (r < 4) ring([0, top - 0.004, top + 0.002, top - 0.004][r], [0, 0.013, 0.018, 0.024][r]);
    else lie([0.040, 0.056, 0.055][r - 4], [0.009, 0.006, -0.004][r - 4]);
  } else if (O.collar === 'funnel') {
    const w = PI * t;
    ring(1.468 + 0.078 * sin(w) ** 0.7 * (1 - 0.1 * f3) - 0.012 * f3 + 0.008 * t, 0.036 - 0.028 * t + 0.012 * sin(w));
    o.p.z += 0.006 * front;
  } else if (O.collar === 'scarf') {
    const w = t * PI * 1.25, th = 0.028 + 0.004 * noise((a / PI) * 3, 0.5, 6, 2);
    ring(1.505 + 0.036 * sin(w) + 0.008 * back + 0.006 * folds((a / PI) * 2 + t * 2, 1.3, 4, 8) - 0.012 * f3, 0.030 + th * (0.2 - cos(w + 2.6)) * 0.55);
    o.crease = 0.8;
  } else {
    // a hood lying on the back
    const w = PI * 1.15 * t, fat = 0.012 + 0.030 * smooth(0.1, -0.7, cos(a)), fall = 0.055 * smooth(-0.1, -0.9, cos(a));
    ring(1.492 + fat * 0.9 * sin(w) - fall * smooth(0.25, 0, t) - drop * 0.7, 0.020 + fat * (0.75 * cos(w) + 0.55));
    const rumple = 0.004 * folds((a / PI) * 4, t * 3, 8, 4) * back;
    o.p.y += rumple; o.p.z -= rumple;
    o.crease = 0.6;
  }
  o.ao = lerp(1, 0.55, smooth(0.6, 1, t)) * (r === 0 ? 0.6 : 1);
  if (O.collar !== 'shirt' && O.collar !== 'jacket') o.ao = lerp(1, 0.55, smooth(0.7, 1, t));
  else o.ao = r < 2 ? 0.55 : 1;
  o.p.y = max(o.p.y, 1.36);
  o.s = { a: BONE.CHEST, b: BONE.HEAD, c: BONE.CHEST, wb: 0.42 * smooth(1.47, 1.54, o.p.y), wc: 0 };
  return true;
});

// --------------------------------------------- trousers: each leg an outer half from the waist and an inner one from the crotch

const CROTCH = 0.832, PANT_ROWS = 28, OUT = 14, IN = 6;
const pantY = (r: number, end: number) => {
  // rows gather at the crotch, the knee and the break over the shoe
  const top = [1.015, 0.985, 0.95, 0.915, 0.875, CROTCH, 0.80, 0.76, 0.71];
  if (r < top.length) return max(top[r], end);
  const n = PANT_ROWS - 1 - top.length, t = (r - top.length + 1) / n;
  if (end > 0.4) return lerp(0.71, end, min(t * 1.35, 1));
  const y = [0.66, 0.61, 0.565, 0.53, 0.50, 0.47, 0.43, 0.38, 0.33, 0.285, 0.24, 0.20, 0.165, 0.135, 0.108, 0.082, 0.055][min(r - top.length, 16)];
  return max(y, end);
};
function pant(m: number, heavy: number, phi: number, r: number, side: number, o: Point, inner: boolean): boolean {
  const O = outfits[m];
  if (!O.leg) return false;
  const last = PANT_ROWS - 1, y = pantY(min(r, last), O.leg), F = LEGS[O.frame], b = along(F, y), wide = y > 0.5 ? lerp(O.legEase[1], O.legEase[0], smooth(0.5, 0.8, y)) : lerp(O.legEase[2], O.legEase[1], smooth(O.leg, 0.5, y));
  const s = abs(sin(phi)) < 1e-6 ? 0 : sin(phi), c = cos(phi), h = heavy * lerp(0.004, 0.020, smooth(0.45, 0.85, y));
  // cloth falls from the thigh and the calf, and does not follow the hollow of the knee
  const calf = y < 0.40 && O.legEase[2] > 0.012 ? along(F, 0.355) : b, k = O.legEase[2] > 0.012 ? smooth(0.355, 0.30, y) * 0.55 : 0;
  const rx = max(b[1], lerp(b[1], calf[1], k)) + wide + h, rf = max(b[2], lerp(b[2], calf[2], k)) + wide + h, rb = max(b[3], lerp(b[3], calf[3], k)) + wide + h;
  // the thighs' insides lie against each other for a hand's breadth
  const lx = HIP_X + s * (s < 0 ? lerp(rx, max(rx, HIP_X), smooth(0.62, 0.72, y)) : rx), lz = b[4] + c * (c >= 0 ? rf : rb);
  if (y >= CROTCH) {
    // the seat and hips, one half of one ring
    const T = along(TORSO[O.frame], y), w = T[1] + heavy * heavySide(y) * 0.8 + 0.006 + O.legEase[0] * 0.5, f = T[2] + heavy * heavyFront(y) * 0.5 + 0.004, bk = T[3] + heavy * heavyBack(y) + 0.004;
    const e = 2 / 2.2;
    o.p.set(inner ? 0 : pw(s, e) * w, y, pw(c, e) * (c >= 0 ? f : bk));
    const seat = 0.013 * bell(y, 0.915, 0.055) * (lobe(phi, PI - 0.5, 0.42) - 0.7 * lobe(phi, PI, 0.2));
    o.p.x += s * seat; o.p.z += c * seat;
  } else {
    o.p.set(lx, y, lz);
    const j = smooth(0.64, CROTCH - 0.01, y); // drawn together toward the crotch
    if (j > 0) {
      const T = along(TORSO[O.frame], CROTCH), w = T[1] + 0.006 + O.legEase[0] * 0.5, e = 2 / 2.2;
      _h.set(s >= 0 ? pw(s, e) * w : 0, y, pw(c, e) * (c >= 0 ? T[2] : T[3]));
      if (s < 0) _h.y = y + 0.012 * (1 - abs(c));
      o.p.lerp(_h, j);
    }
    o.p.x = max(o.p.x, 0.0003);
  }
  const N = (phi / PI) * 3;
  let d = 0.0055 * folds(N, y * 16, 6, 21 + side) * (bell(y, 0.49, 0.055) * (0.55 - 0.45 * c) + bell(y, 0.80, 0.05) * 0.8 * max(0, c));
  if (O.leg < 0.2) d += (0.0035 + O.legEase[2] * 0.20) * folds(N * 1.0, y * 23 + 2, 6, 31 + side) * smooth(0.24, 0.10, y);
  d += O.legEase[1] * 0.16 * folds(N, y * 2.1, 6, 41 + side) * smooth(0.8, 0.6, y);
  if (O.legEase[1] < 0.006) d *= 0.45;
  if (r >= last) { d -= 0.009; o.p.y += 0.012; } // the hem's inside
  const cx = y >= CROTCH ? 0 : HIP_X, q = hypot(o.p.x - cx, o.p.z) || 1;
  o.p.x += ((o.p.x - cx) / q) * d; o.p.z += (o.p.z / q) * d;
  o.ao = (1 - (y >= CROTCH ? 0 : 0.5 * smooth(0.1, -0.8, s) * smooth(0.55, 0.78, y))) * (r >= last ? 0.4 : 1) * (1 - 0.3 * smooth(0.16, 0.05, y)) * (1 - 0.2 * clamp(-d * 150));
  o.u = (phi + 4) * 0.075; o.v = y; o.crease = 0.25 + 0.7 * bell(y, 0.49, 0.07) + 0.6 * bell(y, 0.82, 0.06) + (O.leg < 0.2 ? 0.7 * smooth(0.24, 0.1, y) : 0);
  if (y > 0.66) {
    const H = hipSkin(o.p.x, y, 0.035, 1), L = side > 0;
    o.s = L ? H : { ...H, b: BONE.THIGH_R, c: BONE.THIGH_L };
  } else o.s = legSkin(y, side);
  return true;
}
grid(Part.PANTS, Set.BODY, OUT, PANT_ROWS, (m, h, c, r, s, o) => pant(m, h, (c / OUT) * PI, r, s, o, false), { cols: [0, 4, 7, 11, 14], rows: [2, 5, 9, 13, 18, 26] }, { cols: [0, 7, 14], rows: [2, 13, 26] }, { mirror: true });
grid(Part.PANTS, Set.BODY, IN, PANT_ROWS - 5, (m, h, c, r, s, o) => pant(m, h, PI + (c / IN) * PI, r + 5, s, o, true), { cols: [0, 3, 6], rows: [0, 4, 8, 13, 21] }, { cols: [0, 6], rows: [1, 8, 21] }, { mirror: true });

grid(Part.SKIRT, Set.BODY, 28, 10, (m, heavy, c, r, _s, o) => {
  const O = outfits[m];
  if (!O.skirt) return false;
  const a = round(c, 28), y = r > 8 ? O.skirt + 0.04 : lerp(1.02, O.skirt, (r / 8) ** 0.9), s = sin(a), co = cos(a);
  const T = along(TORSO[O.frame], max(y, 0.93)), low = smooth(1.0, O.skirt, y), fl = O.skirtFlare! * low;
  const w = T[1] + heavy * heavySide(max(y, 0.93)) + 0.008 + fl, f = T[2] + heavy * heavyFront(max(y, 0.93)) * 0.7 + 0.008 + fl, b = T[3] + heavy * heavyBack(max(y, 0.93)) + 0.008 + fl;
  let d = 0.020 * low * cos(a * 11 + 0.6 * sin(a * 3)) * 0.6 + 0.007 * low * folds((a / PI) * 6, y * 1.5, 12, 3);
  if (r > 8) d -= 0.02;
  o.p.set(pw(s, 0.92) * w + s * d, y, pw(co, 0.92) * (co >= 0 ? f : b) + co * d);
  o.ao = (r > 8 ? 0.35 : 1) * (0.86 + 0.14 * clamp(d * 60 + 0.5)); o.u = a * 0.17; o.v = y; o.crease = 0.2;
  o.s = hipSkin(o.p.x, y, 0.12, 1);
  return true;
}, { cols: [0, 4, 7, 10, 14, 18, 21, 24, 28], rows: [0, 3, 8] }, { cols: [0, 7, 14, 21, 28], rows: [0, 8] });

grid(Part.LEG, Set.BODY, 12, 13, (m, heavy, c, r, _s, o) => {
  const O = outfits[m];
  if (O.leg && O.leg < 0.3) return false;
  const top = O.leg ? min(O.leg + 0.10, 0.80) : 0.80, a = round(c, 12), y = lerp(top, 0.075, r / 13), b = along(LEGS[O.frame], y), s = sin(a), co = cos(a), h = heavy * lerp(0.002, 0.015, smooth(0.1, 0.8, y));
  const cap = (O.frame === 'm' ? 0.004 : 0.003) * bell(y, 0.505, 0.022) * lobe(a, 0, 0.5) - 0.003 * bell(y, 0.465, 0.02) * lobe(a, 0, 0.7);
  o.p.set(HIP_X + s * (b[1] + h), y, b[4] + co * ((co >= 0 ? b[2] : b[3]) + h + cap));
  o.ao = (1 - 0.6 * smooth(top - 0.12, top, y)) * (1 - 0.35 * smooth(0.02, -0.03, o.p.x - HIP_X) * smooth(0.45, 0.7, y)); o.u = a * 0.05; o.v = y; o.crease = 0;
  o.s = legSkin(y, _s);
  return true;
}, { cols: [0, 3, 6, 9, 12], rows: [0, 5, 9, 13] }, { cols: [0, 4, 8, 12], rows: [0, 13] }, { mirror: true });

/** A ring round the arm, d down it from the shoulder. */
function armRing(f: Frame, heavy: number, d: number, a: number, more: number, o: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(f !== 'm'), k = f === 'm' ? 1 : f === 'f' ? 0.84 : 0.86, b = along(ARMS, -d), s = sin(a), c = cos(a), fat = heavy * 0.010 * smooth(0.0, 0.1, d) * smooth(0.52, 0.3, d);
  // u across (out from the body), z ahead
  const u = b[3] * k + s * (b[1] * k + more + fat), z = sz + b[4] + c * (b[2] * k + more + fat), n = cos(ARM_OUT), t = sin(ARM_OUT);
  o.set(sx + t * d + n * u + heavy * ARM_SPREAD * smooth(-0.02, 0.2, d), sy - n * d + t * u, z);
}
const SL_COLS = 14, SL_ROWS = 19;
grid(Part.SLEEVE, Set.BODY, SL_COLS, SL_ROWS, (m, heavy, c, r, side, o) => {
  const O = outfits[m], a = round(c, SL_COLS) + PI / 2, last = SL_ROWS - 2, under = max(0, r - last), rr = min(r, last);
  const head = [-0.022, -0.012, 0.004, 0.026, 0.055], d = rr < 5 ? head[rr] : lerp(0.055, O.sleeve, (rr - 4) / (last - 4)), t = clamp((d - 0.06) / (LONG - 0.06)), long = O.sleeve > 0.4;
  let more = O.sleeveEase * smooth(-0.03, 0.04, d) + 0.002;
  if (long) more *= lerp(1, 0.75, smooth(0.4, 1, t));
  if (long && (O.collar === 'hood' || O.quilt || m === OUTFIT_NAMES.indexOf('fKnit'))) more -= O.sleeveEase * 0.75 * smooth(O.sleeve - 0.045, O.sleeve - 0.03, d); // a ribbed cuff
  const N = (a / PI) * 3, s = sin(a), cz = cos(a);
  let w = 0.0060 * folds(N, d * 21, 6, 51 + side) * bell(d, 0.30, 0.075) * (0.75 + 0.4 * cz) + 0.0050 * folds(N, d * 24, 6, 61 + side) * bell(d, O.sleeve - 0.075, 0.05) * (long ? 1 : 0.35) + 0.0030 * folds(N, d * 9, 6, 71 + side) * smooth(0.0, 0.08, d);
  w *= O.crumple * (O.quilt ? 0.4 : 1);
  if (O.quilt) w += O.quilt * 0.75 * (abs(sin(d * PI / 0.056)) ** 0.5 - 0.6) * smooth(0, 0.06, d) * smooth(O.sleeve - 0.035, O.sleeve - 0.06, d);
  if (under) w -= under === 1 ? 0.006 : 0.012;
  armRing(O.frame, heavy, under > 1 ? d - 0.03 : d, a, more + w, o.p);
  const inner = smooth(0.1, -0.8, s);
  o.ao = (1 - 0.55 * inner * smooth(0.5, 0.05, d)) * (under ? 0.4 : 1) * (1 - 0.22 * clamp(-w * 140)); o.u = (a + side * 7) * 0.05; o.v = d; o.crease = O.quilt ? 0.3 : O.crumple * (0.3 + 0.7 * bell(d, 0.30, 0.09) + (long ? 0.4 * bell(d, O.sleeve - 0.08, 0.06) : 0));
  o.s = armSkin(under > 1 ? d - 0.03 : d, side);
  return true;
}, { cols: [0, 4, 7, 10, 14], rows: [0, 3, 8, 11, 17] }, { cols: [0, 5, 9, 14], rows: [1, 17] }, { mirror: true });

grid(Part.ARM, Set.BODY, 10, 10, (m, heavy, c, r, side, o) => {
  const O = outfits[m];
  if (O.sleeve > 0.5) return false;
  const a = round(c, 10) + PI / 2, d = lerp(O.sleeve - 0.05, 0.562, r / 10);
  armRing(O.frame, heavy, d, a, r === 10 ? -0.008 : -0.001, o.p); // ending inside the hand
  o.ao = (1 - 0.45 * smooth(0.1, -0.8, sin(a)) * smooth(0.5, 0.05, d)) * (1 - 0.5 * smooth(O.sleeve + 0.03, O.sleeve - 0.02, d)); o.u = a * 0.04; o.v = d; o.crease = 0;
  o.s = armSkin(d, side);
  return true;
}, { cols: [0, 3, 7, 10], rows: [0, 4, 10] }, { cols: [0, 3, 7, 10], rows: [0, 10] }, { mirror: true });

// --------------------------------------------- head

const HEAD_A = [0, 4, 8, 12, 16.5, 21, 25.5, 30, 35, 41, 48, 56, 66, 78, 92, 108, 126, 145, 163, 180];
const HEAD_COLS = (HEAD_A.length - 1) * 2;
const headA = (c: number, n = HEAD_A.length - 1) => ((c <= n ? HEAD_A[c] : 360 - HEAD_A[2 * n - c]) * PI) / 180;
const HEAD_Y = [1.750, 1.746, 1.736, 1.720, 1.700, 1.680, 1.664, 1.656, 1.6505, 1.645, 1.640, 1.636, 1.632, 1.628, 1.6235, 1.618, 1.611, 1.603, 1.596, 1.590, 1.5855, 1.581, 1.5765, 1.571, 1.566, 1.5615, 1.558, 1.5555, 1.553, 1.549, 1.545, 1.540, 1.534, 1.528, 1.522, 1.516, 1.509, 1.495, 1.475, 1.450];
grid(Part.HEAD, Set.HEAD, HEAD_COLS, HEAD_Y.length - 1, (m, _w, c, r, _s, o) => {
  const a = headA(c), y = HEAD_Y[r];
  facePoint(FACES[m], a, y, o.p);
  const x = abs(o.p.x), front = smooth(0.02, 0.05, o.p.z);
  o.ao = (1 - 0.40 * bell(x, 0.031, 0.017) * bell(y, 1.638, 0.010) * front) * (1 - 0.30 * bell(x, 0.004, 0.012) * bell(y, 1.5765, 0.0036) * front) * (1 - 0.20 * bell(x, 0, 0.018) * bell(y, 1.5425, 0.004) * front)
    * (1 - 0.55 * smooth(1.522, 1.505, y) * smooth(1.42, 1.49, y)) * (1 - 0.16 * bell(x, 0.0185, 0.005) * bell(y, 1.588, 0.012) * front);
  // features are painted where they belong on this face, so u and v say where that is on the plain one
  o.u = o.p.x; o.v = y; o.crease = y - hairline(a > PI ? a - PI * 2 : a, 0);
  o.s = headSkin(y);
  return true;
}, { cols: [0, 4, 9, 14, 19, 24, 29, 34, 38], rows: [0, 3, 6, 11, 19, 27, 33, 38] }, { cols: [0, 10, 19, 28, 38], rows: [0, 19, 38] });

grid(Part.EAR, Set.HEAD, 12, 4, (m, _w, c, r, side, o) => {
  const F = FACES[m], a = (c / 12) * PI * 2, t = [0, 0.45, 0.80, 1, 1.02][r], x0 = skull(F, 1.62, 1.610, _h).x;
  // an oval leaning back and standing off the head at its rear edge; the last ring goes back to the skull
  const h = cos(a) * 0.0295 * t * (1 + F.age * 0.08), l = -sin(a) * (cos(a) > 0 ? 0.0185 : 0.0150) * t, rim = r === 2 ? 0.0065 : r === 3 ? 0.0045 : r === 1 ? -0.001 : -0.002;
  const lean = 0.18, z = -0.016 + l - h * lean, y = 1.610 + h - l * lean * 0.5, off = 0.003 + (-l + 0.012) * 0.36;
  o.p.set(r === 4 ? x0 - 0.012 : x0 + off + rim, y, z * 1 + (r === 4 ? 0.004 : 0));
  o.ao = [0.45, 0.6, 0.95, 1, 0.5][r]; o.u = l; o.v = h; o.crease = 0;
  o.s = one(BONE.HEAD);
  return true;
}, undefined, undefined, { mirror: true });

// --------------------------------------------- hair

const HAIR_COLS = 34, SHELL = 9, HANG = 7, hairs = Object.values(HAIRS);
/** Hair stands off a scalp point by this much. f runs from the crown (0) to the hairline (1). */
function shellAt(H: Hair, a: number, f: number, o: THREE.Vector3): void {
  const line = hairline(a, H.back ?? 0), crown = 1.750, y = crown + (line - crown) * f, C = cos(a), S = abs(sin(a));
  skull(FACES[4], a, y, o);
  const s0 = o.x, side = smooth(1.735, 1.66, y);
  let t = lerp(H.top, H.side, side) * (1 - 0.92 * smooth(C > 0 ? 0.52 : 0.72, 1, f) ** 1.3);
  if (H.top > 0.02 && C > 0) t += (H.hang || H.knot || H.rough > 0.007 ? 0 : 0.005) * bell(f, 0.45, 0.28) * C; // lifted off the forehead
  if (H.side > 0.03) t = max(0, 0.134 - hypot(o.x, (y - 1.668) * 1.02, o.z - HEAD_Z)) * sqrt(max(0, 1 - f ** 2.2)); // a ball of it
  t += H.rough * (0.7 * noise((a / PI) * 7, y * 60, 14, 3) + 0.5 * noise((a / PI) * 13, y * 110, 26, 6)) * smooth(1, 0.8, f) * smooth(0, 0.3, f);
  t -= 0.003 * smooth(0.06, 0, f); // no point at the crown
  if (H.part !== undefined) t -= 0.006 * bell(s0, H.part, 0.006) * smooth(-0.07, -0.02, o.z) * smooth(0.02, 0.1, f);
  if (H.back) t *= lerp(1, smooth(0.45, 0.8, S + max(0, -C)), smooth(1.67, 1.70, y)) * 0.98 + 0.02;
  const cy = 1.645, dx = o.x, dy = o.y - cy, dz = o.z - HEAD_Z, L = hypot(dx, dy, dz) || 1, k = 1 + max(t, -0.002) / L;
  o.set(dx * k, cy + dy * k, HEAD_Z + dz * k);
}
grid(Part.HAIR, Set.HAIR, HAIR_COLS, SHELL + HANG, (m, _w, c, r, _s, o) => {
  const H = hairs[m], a = round(c, HAIR_COLS);
  if (!H.top) return false;
  const f = [0, 0.06, 0.18, 0.34, 0.5, 0.66, 0.80, 0.91, 1, 1][min(r, SHELL)];
  shellAt(H, a, f, o.p);
  o.ao = lerp(0.95, 0.75, smooth(0.6, 1, f)); o.u = (a * 0.09) + 3; o.v = f * 0.16; o.crease = smooth(0.80, 1, f) * (H.side > 0.03 ? 0.4 : 1);
  o.s = one(BONE.HEAD);
  if (r === SHELL || (!H.hang && r > SHELL)) { o.p.z = lerp(o.p.z, HEAD_Z, 0.06); o.p.x *= 0.94; o.ao = 0.5; } // tucked in at the edge
  if (H.hang && r > SHELL - 3) {
    // from the temples back it goes on down, over the ears, to the shoulders or beyond
    const ad = abs(a), open = H.hang < 0.06 ? smooth(1.75, 2.2, ad) : smooth(0.95, 1.35, ad), t = (r - SHELL + 3) / (HANG + 3), s = sin(a), co = cos(a), full = H.full ?? 1;
    if (open <= 0) return true;
    shellAt(H, a, 0.66, _g);
    const line = hairline(a, 0), start = _g.y, end = lerp(line - 0.01, line - H.hang * lerp(0.86, 1, smooth(1.4, 2.4, ad)), open), y = lerp(start, end, t), e = 2 / 2.15;
    const swell = 0.013 * sin(PI * clamp(t * 1.05 + 0.1)) * full * (1 + 0.5 * noise((a / PI) * 6, y * 22, 12, 7) * (H.rough > 0.004 ? 1.6 : 0.5)), away = smooth(0, 0.35, t);
    let x = pw(s, e) * (0.0785 + H.side + swell - 0.020 * smooth(1.60, 1.52, y) * (H.hang < 0.15 ? 1 : 0.4)), z = HEAD_Z + pw(co, e) * (co > 0 ? 0.045 : 0.096 + H.side + swell - 0.026 * smooth(1.63, 1.54, y));
    // long hair rests on the shoulders and the back
    const rest = smooth(1.56, 1.47, y);
    if (rest > 0) { z = lerp(z, HEAD_Z + min(co, 0) * 0.122 - 0.012 + (co > 0 ? 0.03 * co : 0), rest); x = lerp(x, s * (0.100 + 0.01 * full), rest); }
    if (y > 1.572 && H.hang > 0.06) x = sign(x) * max(abs(x), 0.0995 * smooth(0.95, 1.5, ad) * smooth(PI, 1.9, ad)); // clear of the ears
    if (ad < 1.2) { x = sign(s) * 0.058; z = HEAD_Z + 0.030; } // the front of the fall turns in toward the neck
    if (r === SHELL + HANG) { x *= 0.84; z = lerp(z, HEAD_Z, 0.16); }
    o.p.set(lerp(_g.x + s * 0.012 * full * t, x, away), y, lerp(_g.z, z, away));
    o.v = 0.106 + (start - y); o.crease = 0.9 * smooth(0.80, 1, t);
    o.ao = lerp(0.95, 0.70, t) * (co > -0.2 ? 0.88 : 1);
    o.s = { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: 0.85 * smooth(1.55, 1.44, y), wc: 0 };
  }
  return true;
}, { cols: [0, 4, 8, 13, 17, 21, 26, 30, 34], rows: [0, 3, 8, 12, 16] }, { cols: [0, 9, 17, 25, 34], rows: [2, 16] });

grid(Part.HAIR, Set.HAIR, 10, 9, (m, _w, c, r, _s, o) => {
  const H = hairs[m];
  if (!H.knot) return false;
  const [y0, z0, size, tail] = H.knot, a = (c / 10) * PI * 2, t = r / 9, w = PI * t;
  const y = tail ? y0 + size * 0.7 - (tail + size) * t : y0 + size * cos(w), R = tail ? size * (0.35 + 0.75 * sin(PI * t ** 0.55)) * (1 - 0.35 * t) * (r === 9 ? 0.25 : r === 0 ? 0.3 : 1) : size * sin(w);
  const z = tail ? z0 + 0.014 * bell(t, 0, 0.2) - 0.022 * sin(PI * t * 0.8) + 0.018 * t : z0, b = 1 + 0.08 * noise((a / PI) * 3, t * 6, 6, 5);
  o.p.set(sin(a) * R * b, y, z + cos(a) * R * b * 0.85);
  o.ao = 0.9 - 0.25 * max(0, cos(a)); o.u = a * 0.05 + 1; o.v = t * (tail || 0.09); o.crease = tail ? smooth(0.7, 1, t) : 0;
  o.s = one(BONE.HEAD);
  return true;
}, { cols: [0, 3, 7, 10], rows: [0, 3, 9] });

grid(Part.HAT, Set.HAT, 28, 12, (m, _w, c, r, _s, o) => {
  if (!m) return false;
  const a = round(c, 28), C = cos(a), S = sin(a), kind = HATS[m];
  const low = kind === 'beanie' ? 1.668 - 0.062 * (1 - C) * 0.5 : kind === 'cap' ? 1.690 - 0.030 * (1 - C) * 0.5 : 1.690 - 0.024 * (1 - C) * 0.5, crown = kind === 'beanie' ? 1.774 : 1.772;
  const f = clamp(r / 8), w = f * PI * 0.5, th = kind === 'beanie' ? 0.011 + 0.006 * smooth(0.70, 0.76, f) : 0.015;
  // a dome over the skull, standing on the ring where the hat ends
  skull(FACES[3], a, low, o.p);
  const L = hypot(o.p.x, o.p.z - HEAD_Z), y = low + (crown - low) * cos(w) ** 0.9, slouch = kind === 'beanie' ? 0.016 * cos(w) : 0;
  // and never closer than the skull, which is widest above that ring
  skull(FACES[3], a, min(y, 1.735), _h);
  const R = max((L + th) * sin(w) ** (kind === 'beanie' ? 0.80 : 0.72), (hypot(_h.x, _h.z - HEAD_Z) + th) * smooth(1.785, 1.735, y));
  o.p.set((o.p.x / L) * R, y, HEAD_Z + ((o.p.z - HEAD_Z) / L) * R - slouch);
  o.ao = 1; o.u = a * 0.09; o.v = o.p.y; o.crease = kind === 'beanie' ? 0.4 : 0.15;
  if (r > 8) {
    const t = (r - 8) / 4;
    if (kind === 'beanie') { o.p.x *= 1 - 0.09 * t; o.p.z = HEAD_Z + (o.p.z - HEAD_Z) * (1 - 0.09 * t); o.p.y += 0.004 * t; o.ao = 0.4; }
    else {
      const reach = kind === 'cap' ? 0.072 * smooth(0.42, 0.80, C) : 0.075, k = min(t * 1.5, 1), back = t > 0.8 ? 1 : 0;
      o.p.x += S * reach * k * (kind === 'cap' ? 0.55 : 1); o.p.z += C * reach * k;
      o.p.y -= (kind === 'cap' ? 0.018 * k * k + 0.10 * o.p.x * o.p.x * 12 * k : 0.020 * k * k) + 0.0025 * (t > 0.7 ? 1 : 0);
      if (back) { o.p.x -= S * reach; o.p.z -= C * reach; o.p.y += 0.012; o.ao = 0.4; }
      else o.ao = 1;
    }
  }
  o.s = one(BONE.HEAD);
  return true;
}, { cols: [0, 3, 8, 14, 20, 25, 28], rows: [0, 4, 8, 11] });

// --------------------------------------------- hands

export const HANDS = ['easy', 'phone', 'fist'] as const;
/** Six shapes: each way of holding for a man, then for a woman. */
const HAND_MODELS = 6;
/** From the hand's own directions (down the fingers, toward the thumb, out of the back) to the modelled pose. */
function handPoint(woman: boolean, d: number, f: number, s: number, o: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(woman), k = woman ? 0.90 : 1, n = cos(ARM_OUT), t = sin(ARM_OUT), D = UPPER + FORE + d * k;
  o.set(sx + t * D + n * s * k, sy - n * D + t * s * k, sz + f * k);
}
const handBone = (side: number) => one(side > 0 ? BONE.HAND_L : BONE.HAND_R);
const handAt = (fn: (pose: number, woman: boolean, c: number, r: number, o: Point) => boolean, down?: (c: number, r: number) => number): At => (m, heavy, c, r, side, o) => {
  o.ao = 1; o.u = 0; o.v = 0; o.crease = 0;
  if (!fn(m % 3, m > 2, c, r, o)) return false;
  o.p.x += heavy * ARM_SPREAD;
  o.s = down ? wristSkin(down(c, r), side) : handBone(side);
  return true;
};
const PALM = [[-0.006, 0.0275, 0.0195], [0.018, 0.029, 0.0175], [0.040, 0.035, 0.0165], [0.062, 0.040, 0.0155], [0.082, 0.0415, 0.0135], [0.097, 0.0400, 0.0115], [0.107, 0.034, 0.003]];
grid(Part.HAND, Set.HAND_L, 12, 6, handAt((pose, w, c, r, o) => {
  const a = (c / 12) * PI * 2, [d, wide, thick] = PALM[r], S = sin(a), C = cos(a), under = smooth(0, -0.6, S), cup = pose ? 0.006 : 0.003;
  const f = pw(C, 0.8) * wide + 0.002, s = pw(S, 0.8) * thick - cup * (r / 6) * (1 - (f / 0.045) ** 2) * lerp(1, 0.2, under) - under * 0.004 * bell(d, 0.03, 0.02) * smooth(0, 0.03, f);
  handPoint(w, d, f, s, o.p);
  o.ao = 1 - 0.25 * under; o.u = f; o.v = d;
  return true;
}, (c, r) => UPPER + FORE + PALM[r][0]), undefined, undefined, { mirror: true, setR: Set.HAND_R });
const FINGERS = [[0.0305, 0.070, 0.0088], [0.0105, 0.079, 0.0090], [-0.0098, 0.073, 0.0085], [-0.0285, 0.057, 0.0074]];
FINGERS.forEach(([f0, len, rad], i) => grid(Part.HAND, Set.HAND_L, 6, 6, handAt((pose, w, c, r, o) => {
  const a = (c / 6) * PI * 2, t = [0, 0.22, 0.44, 0.60, 0.80, 0.95, 1][r];
  // three joints curling toward the palm
  const curl = [[0.30 + i * 0.09, 0.45 + i * 0.07, 0.25], [0.42 + i * 0.12, 0.70, 0.45], [1.25, 1.55, 0.8]][pose], seg = [0.44, 0.31, 0.25];
  let d = 0.094 - abs(i - 1) * 0.004, s = -0.001, ang = 0, left = t;
  for (let k = 0; k < 3; k++) {
    ang += curl[k];
    const go = min(left, seg[k]);
    d += cos(ang) * go * len; s -= sin(ang) * go * len;
    left -= go;
    if (left <= 1e-6) break;
  }
  const R = rad * (r === 6 ? 0.25 : r === 5 ? 0.78 : 1 - 0.22 * t) * (1 + 0.07 * bell(t, 0.44, 0.08)), nd = sin(ang), ns = cos(ang), S = sin(a), C = cos(a);
  handPoint(w, d + nd * S * R, f0 * (1 + (pose === 0 ? 0.1 * t : -0.05 * t)) + C * R, s + ns * S * R, o.p);
  o.ao = (S < 0 ? 0.7 : 1) * (1 - 0.35 * abs(C) * (1 - t)); o.u = 0.1 + i; o.v = t;
  return true;
}), undefined, undefined, { mirror: true, setR: Set.HAND_R }));
grid(Part.HAND, Set.HAND_L, 6, 5, handAt((pose, w, c, r, o) => {
  const a = (c / 6) * PI * 2, t = [0, 0.3, 0.58, 0.88, 1][min(r, 4)], S = sin(a), C = cos(a);
  const path = [[[0.014, 0.018, -0.004], [0.050, 0.043, -0.013], [0.072, 0.047, -0.020], [0.098, 0.044, -0.026]], [[0.014, 0.018, -0.006], [0.048, 0.046, -0.022], [0.068, 0.042, -0.040], [0.088, 0.026, -0.044]], [[0.014, 0.018, -0.006], [0.050, 0.036, -0.026], [0.072, 0.024, -0.044], [0.082, 0.002, -0.048]]][pose];
  const u = t * 3, i = min(floor(u), 2), k = u - i, P = path[i].map((v, q) => lerp(v, path[i + 1][q], k)), R = 0.0115 * (1 - 0.18 * t) * (r === 5 ? 0.3 : r === 4 ? 0.7 : 1);
  handPoint(w, P[0] + (r === 5 ? 0.004 : 0), P[1] + C * R, P[2] + S * R, o.p);
  o.ao = 0.9; o.u = 5; o.v = t;
  return true;
}), undefined, undefined, { mirror: true, setR: Set.HAND_R });
// from a distance a hand is one shape
grid(Part.HAND, Set.HAND_L, 4, 3, handAt((pose, w, c, r, o) => {
  const a = (c / 4) * PI * 2, d = [-0.006, 0.05, pose === 2 ? 0.10 : 0.125, pose === 2 ? 0.115 : 0.172][r], R = [0.026, 0.040, 0.040, 0.016][r];
  handPoint(w, d, cos(a) * R, sin(a) * R * 0.45 - [0, 0.004, 0.018, 0.038][r], o.p);
  return true;
}), { cols: [0, 1, 2, 3, 4], rows: [0, 2, 3] }, undefined, { mirror: true, setR: Set.HAND_R, near: false });
grid(Part.PHONE, Set.HAND_L, 8, 5, handAt((pose, w, c, r, o) => {
  if (pose !== 1) return false;
  // a slab lying along the fingers
  const X0 = [-1, -0.8, 0.8, 1, 1, 0.8, -0.8, -1, -1][c], S0 = [-1, -1, -1, -1, 1, 1, 1, 1, -1][c], t = [0, 0, 0.03, 0.97, 1, 1][r], in_ = r === 0 || r === 5 ? 0 : r === 1 || r === 4 ? 0.93 : 1;
  handPoint(w, 0.036 + 0.148 * t, 0.004 + X0 * 0.036 * in_, -0.036 + S0 * 0.0042 * in_, o.p);
  o.u = X0; o.v = t; o.ao = S0 > 0 ? 0.6 : 1;
  return true;
}), undefined, undefined, { mirror: true, setR: Set.HAND_R });

// --------------------------------------------- shoes

export const SHOES = ['sneaker', 'leather', 'boot', 'flat'] as const;
// z from the ankle, half width, top, sole
const LAST = [[-0.082, 0.018, 0.002, -0.070], [-0.074, 0.030, 0.012, -0.0795], [-0.050, 0.0385, 0.020, -0.08], [-0.015, 0.0390, 0.022, -0.08], [0.015, 0.0385, 0.018, -0.08], [0.045, 0.0410, 0.004, -0.08], [0.075, 0.0455, -0.013, -0.08], [0.105, 0.0490, -0.027, -0.08], [0.135, 0.0495, -0.036, -0.08], [0.160, 0.0465, -0.041, -0.079], [0.180, 0.0390, -0.045, -0.077], [0.194, 0.0265, -0.051, -0.073], [0.201, 0.012, -0.058, -0.068]];
grid(Part.SHOE, Set.SHOE, 14, 14, (m, _w, c, r, side, o) => {
  const kind = SHOES[m % 4], w = m > 3, k = w ? 0.90 : 1, i = clamp(r - 1, 0, 12), b = LAST[i], a = (c / 14) * PI * 2, S = sin(a), C = cos(a), end = r === 0 || r === 14 ? 0.05 : 1, t = i / 12;
  const slim = kind === 'leather' ? 0.93 : kind === 'flat' ? 0.92 : kind === 'boot' ? 1.05 : 1.04, long = kind === 'leather' ? 1.05 : 1;
  const top = (kind === 'flat' ? min(b[2], lerp(-0.018, -0.052, smooth(0.0, 0.5, t))) : b[2] + (kind === 'sneaker' ? 0.005 : 0)) , mid = lerp(b[3], top, 0.36);
  // straight sides on a flat sole, a rounded top
  const lat = pw(C, 0.62) * b[1] * k * slim * (S < 0 ? 1.03 : 1 - 0.12 * S * S), y = S >= 0 ? mid + (top - mid) * S ** 0.85 : mid - (mid - b[3]) * (-S) ** 0.38;
  const inward = 0.007 * smooth(0.05, 0.2, b[0]);
  o.p.set(HIP_X + lat * end - inward, 0.08 + lerp(mid, y, end), b[0] * k * (b[0] > 0.1 ? long : 1) + (r === 0 ? -0.004 : r === 14 ? 0.003 : 0));
  o.ao = lerp(0.55, 1, smooth(0.0, 0.03, o.p.y)) * (S > 0 ? lerp(0.75, 1, smooth(0.03, 0.09, b[0])) : 1); o.u = o.p.x - HIP_X; o.v = o.p.y; o.crease = 0;
  const F = side > 0 ? BONE.FOOT_L : BONE.FOOT_R;
  o.s = { a: F, b: F + 1, c: F, wb: smooth(0.075, 0.155, b[0]), wc: 0 };
  return true;
}, { cols: [0, 3, 7, 11, 14], rows: [1, 4, 8, 13] }, { cols: [0, 7, 14], rows: [2, 13] }, { mirror: true });
grid(Part.SHOE, Set.SHOE, 12, 4, (m, _w, c, r, side, o) => {
  const kind = SHOES[m % 4], k = m > 3 ? 0.90 : 1;
  if (kind === 'flat') return false;
  const a = (c / 12) * PI * 2, high = kind === 'boot' ? 0.215 : 0.098, t = [0, 0.55, 1, 1, 0.8][r], y = lerp(0.075, high, t), R = (kind === 'boot' ? 0.0435 + 0.006 * t : 0.0385) * (kind === 'boot' ? 1 : k) * (r === 3 ? 0.88 : r === 4 ? 0.86 : 1) - (kind === 'boot' ? 0.002 * sin(t * 6) : 0);
  o.p.set(HIP_X + sin(a) * R * 0.92, y + 0.010 * -cos(a) * (kind === 'boot' ? 0.4 : 1), -0.004 + cos(a) * R * 1.12);
  o.ao = r > 2 ? 0.35 : 0.9; o.u = sin(a) * R; o.v = o.p.y; o.crease = kind === 'boot' ? 0.5 : 0;
  o.s = legSkin(max(y - 0.03, 0.05), side);
  if (y < 0.12) o.s = one(side > 0 ? BONE.FOOT_L : BONE.FOOT_R);
  return true;
}, undefined, undefined, { mirror: true });

// --------------------------------------------- bags

export const PROPS = ['none', 'backpack', 'tote', 'handbag', 'shopping', 'crossbody'] as const;
grid(Part.BAG, Set.PROP, 16, 10, (m, heavy, c, r, _s, o) => {
  if (!m) return false;
  const a = (c / 16) * PI * 2, w = (r / 10) * PI, S = sin(a), C = cos(a), kind = PROPS[m];
  // width, height, depth, squareness, and where its middle is
  const [W, H, D, e, x, y, z] = kind === 'backpack' ? [0.145, 0.215, 0.072, 0.55, 0, 1.255, -0.205 - heavy * 0.02] : kind === 'tote' ? [0.055, 0.155, 0.165, 0.5, 0.232 + heavy * 0.05, 0.985, -0.085]
    : kind === 'crossbody' ? [0.045, 0.085, 0.115, 0.5, -0.232 - heavy * 0.05, 0.955, 0.035] : kind === 'handbag' ? [0.062, 0.105, 0.140, 0.45, 0, 0, 0] : [0.060, 0.170, 0.155, 0.28, 0, 0, 0];
  const paper = kind === 'shopping', v = paper ? [0.93, 0.93, 1, 0.96, 0.5, 0, -0.5, -0.95, -0.995, -1, -1][r] : pw(cos(w), 0.45), h = paper ? [0, 0.96, 0.985, 1, 1.01, 1.02, 1.01, 1, 0.97, 0.8, 0][r] : pw(sin(w), 0.35), top = kind === 'handbag' || kind === 'tote' ? 1 - 0.45 * smooth(-0.3, 1, v) : paper ? 1 - 0.12 * v : 1 - 0.12 * v;
  const sag = 1 + (paper ? 0 : 0.06) * noise(a * 1.5 + 9, v * 2, 9, 4) - 0.15 * (v > 0 ? v * v : 0) * (kind === 'backpack' ? 1 : 0);
  o.p.set(pw(S, e) * W * h * (kind === 'backpack' ? 1 : top) * sag, v * H, pw(C, e) * D * h * (kind === 'backpack' ? top : 1) * sag);
  o.ao = 0.85 + 0.15 * v; o.u = a * 0.1; o.v = v * H; o.crease = paper ? 0.08 : 0.4;
  if (kind === 'handbag' || kind === 'shopping') {
    // hangs from the right hand
    const q = o.p.x, rr = o.p.y, zz = o.p.z;
    handPoint(m > 0, 0.09, 0.004, -0.030, _h);
    o.p.set(-(_h.x + heavy * ARM_SPREAD) + q, _h.y - (kind === 'handbag' ? 0.215 : 0.29) + rr, _h.z + zz);
    o.s = one(BONE.HAND_R);
  } else {
    o.p.x += x; o.p.y += y; o.p.z += z;
    o.s = kind === 'backpack' ? one(BONE.CHEST) : { a: BONE.PELVIS, b: BONE.CHEST, c: BONE.PELVIS, wb: 0.5, wc: 0 };
  }
  return true;
}, { cols: [0, 4, 8, 12, 16], rows: [0, 3, 7, 10] });

type P3 = [number, number, number];
const strapLine = (kind: string, side: number, heavy: number): P3[] | null => {
  const g = (a: number, y: number, out: number, f: Frame = 'm'): P3 => {
    const T = along(TORSO[f], y), s = sin(a), c = cos(a), w = T[1] + heavy * heavySide(y) + out, z = c > 0 ? T[2] + T[4] + heavy * heavyFront(y) + out : T[3] - T[4] + heavy * heavyBack(y) + out;
    return [pw(s, 0.85) * w, y, pw(c, 0.85) * z];
  };
  if (kind === 'backpack') return [[side * 0.070, 1.43, -0.150], [side * 0.082, 1.498, -0.088], [side * 0.090, 1.518, -0.030], [side * 0.097, 1.492, 0.040], [side * 0.106, 1.44, 0.095], ...[1.38, 1.31, 1.24].map((y, i): P3 => g(side * (0.62 + i * 0.13), y, 0.024)), g(side * 1.45, 1.17, 0.026), g(side * 2.1, 1.12, 0.024), [side * 0.11, 1.085, -0.150]];
  if (kind === 'tote') return side > 0 ? [[0.235 + heavy * 0.05, 1.10, 0.015], [0.205, 1.22, 0.055], [0.165, 1.36, 0.075], [0.138, 1.462, 0.045], [0.128, 1.506, -0.015], [0.135, 1.470, -0.075], [0.160, 1.36, -0.120], [0.200, 1.22, -0.125], [0.225, 1.15, -0.130], [0.232, 1.12, -0.13], [0.235 + heavy * 0.05, 1.10, -0.13]] : null;
  if (kind === 'crossbody') return side > 0 ? [[-0.200 - heavy * 0.05, 1.03, 0.06], g(-0.85, 1.10, 0.026), g(-0.45, 1.19, 0.024), g(0.0, 1.29, 0.024), g(0.45, 1.39, 0.024), [0.115, 1.475, 0.066], [0.112, 1.514, -0.015], [0.095, 1.46, -0.118], g(PI, 1.32, 0.030), g(PI + 0.7, 1.15, 0.028), [-0.205 - heavy * 0.05, 1.03, 0.0]] : null;
  return null;
};
grid(Part.STRAP, Set.PROP, 4, 20, (m, heavy, c, r, side, o) => {
  const kind = PROPS[m];
  o.ao = 1; o.u = c / 4; o.v = r / 20; o.crease = 0;
  if (kind === 'handbag' || kind === 'shopping') {
    // a handle: a loop from the bag's top through the fist
    if (side < 0 && kind === 'handbag') return false;
    const t = (r / 20) * PI, a = (c / 4) * PI * 2 + 0.78, up = kind === 'handbag' ? 0.115 : 0.13, wz = 0.062;
    handPoint(true, 0.09, 0.004, -0.030, _h);
    const z = cos(t) * wz, y = -up + up * sin(t) ** 0.6, R = 0.0055;
    o.p.set(-(_h.x + heavy * ARM_SPREAD) + sin(a) * R + (kind === 'shopping' ? side * 0.028 * (1 - sin(t)) : 0), _h.y + y + cos(a) * R * sin(t), _h.z + z + cos(a) * R * cos(t));
    o.p.x *= side; // the grid's mirroring is undone: both handles hang from one hand
    o.s = one(BONE.HAND_R);
    return true;
  }
  const L = m ? strapLine(kind, side, heavy) : null;
  if (!L) return false;
  const u = (r / 20) * (L.length - 1), at = (x: number): P3 => { const i = min(floor(x), L.length - 2), k = x - i, A = L[max(i - 1, 0)], B = L[i], C = L[i + 1], D = L[min(i + 2, L.length - 1)]; return [0, 1, 2].map((q) => 0.5 * (2 * B[q] + (C[q] - A[q]) * k + (2 * A[q] - 5 * B[q] + 4 * C[q] - D[q]) * k * k + (3 * B[q] - A[q] - 3 * C[q] + D[q]) * k ** 3)) as P3; };
  const p = at(u), q = at(min(u + 0.2, L.length - 1.001)), b = at(max(u - 0.2, 0)), dir = new THREE.Vector3(q[0] - b[0], q[1] - b[1], q[2] - b[2]).normalize();
  const nrm = new THREE.Vector3(p[0] * 0.9, p[1] > 1.45 ? 0.35 : 0, p[2] + 0.01).addScaledVector(dir, -new THREE.Vector3(p[0] * 0.9, p[1] > 1.45 ? 0.35 : 0, p[2] + 0.01).dot(dir)).normalize(), across = new THREE.Vector3().crossVectors(dir, nrm);
  const wide = kind === 'backpack' ? 0.024 : kind === 'tote' ? 0.017 : 0.011, W = [-1, 1, 1, -1, -1][c] * wide, T = [1, 1, -1, -1, 1][c] * 0.005;
  o.p.set(p[0], p[1], p[2]).addScaledVector(across, W).addScaledVector(nrm, T);
  o.p.x *= side; // the line is already on its own side
  o.s = p[1] > 1.15 ? one(BONE.CHEST) : { a: BONE.PELVIS, b: BONE.CHEST, c: BONE.PELVIS, wb: 0.6, wc: 0 };
  return true;
}, undefined, undefined, { mirror: true });

// ------------------------------------------------------------------------------------------------ into a texture

const MODELS = [outfits.length, FACES.length, hairs.length, HATS.length, 8, PROPS.length, HAND_MODELS, HAND_MODELS];
export const TEX_W = 2048;
/** Texels a point takes in the shape texture. */
export const TEXELS = 4;

export interface Shapes {
  texture: THREE.DataTexture;
  /** near, middle, far. Attribute `at`: first texel of the point, texels from one model to the next, which set, which part. */
  levels: THREE.BufferGeometry[];
}

/** Which way round a grid's faces go is found from the shape itself: its normals should leave its middle. */
export function buildShapes(): Shapes {
  const count = new Array(SETS).fill(0), first = grids.map((g) => {
    const v = count[g.set];
    count[g.set] += (g.cols + 1) * (g.rows + 1);
    return v;
  });
  const base: number[] = [];
  let total = 0;
  for (let s = 0; s < SETS; s++) {
    base[s] = total;
    total += count[s] * MODELS[s] * TEXELS;
  }
  const data = new Float32Array(TEX_W * Math.ceil(total / TEX_W) * 4);
  const o: Point = { p: new THREE.Vector3(), ao: 1, u: 0, v: 0, crease: 0, s: one(0) }, e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3(), flips: boolean[] = [];
  grids.forEach((g, gi) => {
    const nc = g.cols + 1, nr = g.rows + 1, P = new Float32Array(nc * nr * 3), closed = (g.part !== Part.PANTS);
    for (let m = 0; m < MODELS[g.set]; m++) {
      const at = (base[g.set] + (m * count[g.set] + first[gi]) * TEXELS) * 4;
      let there = true;
      for (let r = 0; r < nr && there; r++) for (let c = 0; c < nc; c++) {
        const i = r * nc + c, k = at + i * TEXELS * 4;
        if (!(there = g.at(m, 0, c, r, g.side, o))) break;
        P[i * 3] = data[k] = o.p.x * g.side; P[i * 3 + 1] = data[k + 1] = o.p.y; P[i * 3 + 2] = data[k + 2] = o.p.z;
        data[k + 3] = o.ao;
        data[k + 7] = o.s.a + o.s.b * 32 + o.s.c * 1024;
        data[k + 11] = o.s.wb;
        data[k + 12] = o.s.wc; data[k + 13] = o.u; data[k + 14] = o.v; data[k + 15] = o.crease;
        g.at(m, 1, c, r, g.side, o);
        data[k + 8] = o.p.x * g.side - P[i * 3]; data[k + 9] = o.p.y - P[i * 3 + 1]; data[k + 10] = o.p.z - P[i * 3 + 2];
      }
      if (!there) continue; // left at nought: every triangle folds up to nothing
      const pt = (c: number, r: number, out: THREE.Vector3) => out.fromArray(P, (r * nc + c) * 3);
      let volume = 0;
      const N = new Float32Array(nc * nr * 3), past = (c: number, r: number, out: THREE.Vector3) => { g.at(m, 0, c, r, g.side, o); return out.set(o.p.x * g.side, o.p.y, o.p.z); };
      for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
        const c0 = c > 0 ? c - 1 : closed ? nc - 2 : 0, c1 = c < nc - 1 ? c + 1 : closed ? 1 : nc - 1, r0 = max(r - 1, 0), r1 = min(r + 1, nr - 1);
        if (!closed && (c === 0 || c === nc - 1)) past(c ? c : 1, r, e1).sub(past(c ? c - 1 : -1, r, nn)), c && e1.add(past(nc, r, e2)).sub(pt(c, r, nn));
        else pt(c1, r, e1).sub(pt(c0, r, nn));
        pt(c, r1, e2).sub(pt(c, r0, nn));
        if (e1.lengthSq() < 1e-10) { const q = r === 0 ? 1 : r === nr - 1 ? nr - 2 : r; pt(c1, q, e1).sub(pt(c0, q, nn)); }
        nn.crossVectors(e2, e1);
        if (nn.lengthSq() < 1e-14) nn.set(0, r === 0 ? 1 : -1, 0); else nn.normalize();
        nn.toArray(N, (r * nc + c) * 3);
      }
      // the points of a ring that has shrunk to nothing share one normal
      for (const r of [0, nr - 1]) {
        let spread = 0;
        for (let c = 1; c < nc; c++) spread = max(spread, pt(c, r, e1).distanceTo(pt(0, r, e2)));
        if (spread > 0.006 || !closed) continue;
        nn.set(0, 0, 0);
        const q = r ? nr - 2 : 1;
        for (let c = 0; c < nc - 1; c++) nn.add(e1.fromArray(N, (q * nc + c) * 3));
        if (nn.lengthSq() > 1e-6) { nn.normalize(); for (let c = 0; c < nc; c++) nn.toArray(N, (r * nc + c) * 3); }
      }
      if (flips[gi] === undefined) {
        e2.set(0, 0, 0);
        for (let i = 0; i < nc * nr; i++) e2.add(e1.fromArray(P, i * 3));
        e2.divideScalar(nc * nr);
        for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
          pt(c, r, e1);
          let cx = e2.x, cy = e2.y, cz = e2.z;
          if (g.part === Part.PANTS) { cx = g.side * HIP_X * (e1.y > CROTCH ? 0.4 : 1); cz = 0; cy = e1.y; }
          else if (g.part !== Part.EAR && g.part !== Part.STRAP && g.part !== Part.PHONE && g.part !== Part.BAG) {
            let sx = 0, sy = 0, sz = 0;
            for (let q = 0; q < nc - 1; q++) { pt(q, r, nn); sx += nn.x; sy += nn.y; sz += nn.z; }
            cx = sx / (nc - 1); cy = sy / (nc - 1); cz = sz / (nc - 1);
          }
          e1.set(e1.x - cx, e1.y - cy, e1.z - cz);
          volume += e1.dot(nn.fromArray(N, (r * nc + c) * 3)) * 100;
        }
        if (g.part === Part.EAR) { volume = 0; for (let c = 0; c < nc; c++) volume += N[(2 * nc + c) * 3] * g.side; }
        if (g.part === Part.STRAP) { volume = 0; for (let r = 4; r < nr - 4; r++) { pt(0, r, e1).add(pt(1, r, nn)).sub(pt(2, r, nn)).sub(pt(3, r, nn)); for (const c of [0, 1]) volume += e1.dot(nn.fromArray(N, (r * nc + c) * 3)) * 100; } }
        flips[gi] = volume < 0;
      }
      const f = flips[gi] ? -1 : 1;
      for (let i = 0; i < nc * nr; i++) for (let q = 0; q < 3; q++) data[at + i * TEXELS * 4 + 4 + q] = N[i * 3 + q] * f;
    }
  });
  const texture = new THREE.DataTexture(data, TEX_W, data.length / TEX_W / 4, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;

  const levels = [0, 1, 2].map((level) => {
    const at: number[] = [], index: number[] = [];
    grids.forEach((g, gi) => {
      const L = level === 0 ? (g.near ? { cols: every(1, g.cols), rows: every(1, g.rows) } : undefined) : level === 1 ? g.mid : g.far;
      if (!L) return;
      const v0 = at.length / 4, nc = L.cols.length;
      for (const r of L.rows) for (const c of L.cols) at.push(base[g.set] + (first[gi] + r * (g.cols + 1) + c) * TEXELS, count[g.set] * TEXELS, g.set, g.part);
      for (let r = 0; r < L.rows.length - 1; r++) for (let c = 0; c < nc - 1; c++) {
        const a = v0 + r * nc + c, b = a + 1, d = a + nc, e = d + 1;
        // rows go down and columns to the left of the one who wears them
        if (flips[gi]) index.push(a, b, d, b, e, d); else index.push(a, d, b, b, d, e);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('at', new THREE.Float32BufferAttribute(at, 4));
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((at.length / 4) * 3), 3));
    geo.setIndex(index);
    return geo;
  });
  hung.clear();
  return { texture, levels };
}
