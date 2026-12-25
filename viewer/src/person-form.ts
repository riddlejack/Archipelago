// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// What the shapes of people are worked out with: the figure under the clothes, curves and folds, and the list of grids that
// person-body.ts (heads, hair, hands) and person-cloth.ts (all that is worn) add to and that is written into one texture.
import * as THREE from 'three/webgpu';
import { BONE } from './person-rig';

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

export { ARM_SPREAD, armRing, type Frame } from './person-figure';

/** The head and neck that hats, veils and collars are shaped round: y, half width, front, back. A modelled head may be a little smaller, not larger. */
export const SCALP: number[][] = [
  [1.750, 0.004, -0.014, -0.030], [1.747, 0.026, 0.025, -0.056], [1.738, 0.0455, 0.055, -0.077], [1.722, 0.0615, 0.0768, -0.093], [1.700, 0.0720, 0.0882, -0.1025], [1.680, 0.0760, 0.0905, -0.106], [1.660, 0.0772, 0.0902, -0.1065],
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
/** Above this height of a top, `loose` says how near the arm hole is; below it, how far the cloth stands off the leg. The shader and the shapes must agree on
 *  which side each point lies, so it is no round number: a row of points at just that height would be taken for the other kind, and fall 1.5 m when they lie down. */
export const WAIST = 0.97937;
export interface Point { p: THREE.Vector3; ao: number; u: number; v: number; crease: number; s: Skin;
  /** which of the pictures of folds it wears (person-figure.ts), and how deep, 0 to 1.8 */ fold: number; deep: number;
  /** which way it faces, where the grid itself cannot tell */ n: THREE.Vector3 | null;
  /** how far cloth stands off the leg under it, metres: what falls when the leg lies down */ loose: number;
  /** for what a heavy body does not change: the way hair runs, or where a nail is */ x: THREE.Vector3 }
export type At = (model: number, heavy: number, c: number, r: number, side: number, out: Point) => boolean;
export interface Level { cols: number[]; rows: number[] }
export interface Grid { part: Part; set: Set; side: number; cols: number; rows: number; at: At; near: boolean; mid?: Level; far?: Level; puff?: number;
  /** so fine that only those who wear it are drawn with it: near by it is a mesh of its own */ apart?: boolean;
  /** not a grid at all but `cols` + 1 loose points and the triangles between them, near and at the middle distance */ mesh?: [near: ArrayLike<number>, mid?: ArrayLike<number>, second?: ArrayLike<number>] }

/** The crease of a point that belongs to a robe laid on somebody who sits, and up to 0.4 more or less by how far it is before or behind. */
export const LAID = 5;

export const grids: Grid[] = [];
export const grid = (part: Part, set: Set, cols: number, rows: number, at: At, mid?: Level, far?: Level, o: { mirror?: boolean; near?: boolean; puff?: number; setR?: Set; apart?: boolean } = {}) => {
  for (const side of o.mirror ? [1, -1] : [1]) grids.push({ part, set: side < 0 ? o.setR ?? set : set, side, cols, rows, at, near: !o.apart && (o.near ?? true), mid, far, puff: o.puff, apart: o.apart });
};
/** Points with triangles of their own. They must say which way they face. */
export const mesh = (part: Part, set: Set, count: number, at: At, near: ArrayLike<number>, o: { mid?: ArrayLike<number>; second?: ArrayLike<number>; mirror?: boolean; setR?: Set } = {}) => {
  for (const side of o.mirror ? [1, -1] : [1]) grids.push({ part, set: side < 0 ? o.setR ?? set : set, side, cols: count - 1, rows: 0, at, near: true, mesh: [near, o.mid, o.second] });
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
