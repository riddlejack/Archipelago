// The aurora's arithmetic. What the key light needs is written twice, once in numbers (its direction is worked
// out on the CPU from the same folds the GPU draws) and once as TSL nodes, over one integer hash, so the two
// agree; nothing here reads a texture.
//
// Also the tone curve, inverted. The engine tone-maps every island with three's ACES filmic curve, which turns
// a bright saturated green into a pale yellow. The curtains are designed in display-linear light (the
// photograph's own colours) and written to the frame as the scene-linear light that the curve turns back into
// them. For the saturated core that light has a negative red, as the 557.7 nm line has in sRGB's primaries;
// the frame is half-float, and the curve's own input matrix brings it back inside.
import { Fn, dot, floor, int, mix, sqrt, uint, vec3 } from 'three/tsl';
import type { F as N, V3 } from './tsl-types';

// --- the hash (PCG, as three's own `hash`), on an integer -------------------------------------------------

export function hash1(i: number): number {
  const s = (Math.imul(i | 0, 747796405) + 2891336453) >>> 0;
  let w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  w = ((w >>> 22) ^ w) >>> 0;
  return w / 4294967296;
}

/** The same hash of a float that holds a whole number (negative ones too). */
export const hashN = Fn(([n]: [N]) => {
  const state = int(n).toUint().mul(uint(747796405)).add(uint(2891336453));
  const word = state.shiftRight(state.shiftRight(uint(28)).add(uint(4))).bitXor(state).mul(uint(277803737));
  return word.shiftRight(uint(22)).bitXor(word).toFloat().mul(1 / 4294967296);
});

// --- noise ------------------------------------------------------------------------------------------------

const quint = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
const quintN = (f: N) => f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));

/** Value noise on a line, 0 to 1. */
export const vnoiseN = Fn(([x]: [N]) => {
  const i = floor(x);
  return mix(hashN(i), hashN(i.add(1)), quintN(x.sub(i)));
});

/** Gradient noise on a line, about -1 to 1, zero at the whole numbers. */
export const gnoiseN = Fn(([x]: [N]) => {
  const i = floor(x);
  const f = x.sub(i);
  const u = quintN(f);
  const g0 = hashN(i).mul(2).sub(1);
  const g1 = hashN(i.add(1)).mul(2).sub(1);
  return g0.mul(f).mul(u.oneMinus()).add(g1.mul(f.sub(1)).mul(u)).mul(2.2);
});

/** Value noise on a plane, 0 to 1, that repeats in y after `period` (a whole number; y is never negative). */
export function pnoise(x: number, y: number, period: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const ux = quint(x - ix);
  const uy = quint(y - iy);
  const y0 = (iy % period) * 7919;
  const y1 = ((iy + 1) % period) * 7919;
  const a = hash1(ix + y0);
  const b = hash1(ix + 1 + y0);
  const c = hash1(ix + y1);
  const d = hash1(ix + 1 + y1);
  return a + (b - a) * ux + (c + (d - c) * ux - (a + (b - a) * ux)) * uy;
}
export const pnoiseN = Fn(([x, y, period]: [N, N, N]) => {
  const ix = floor(x);
  const iy = floor(y);
  const ux = quintN(x.sub(ix));
  const uy = quintN(y.sub(iy));
  const y0 = iy.mod(period).mul(7919);
  const y1 = iy.add(1).mod(period).mul(7919);
  const a = hashN(ix.add(y0));
  const b = hashN(ix.add(1).add(y0));
  const c = hashN(ix.add(y1));
  const d = hashN(ix.add(1).add(y1));
  return mix(mix(a, b, ux), mix(c, d, ux), uy);
});

// --- the tone curve, inverted (three's acesFilmicToneMapping at exposure 1) -------------------------------

// the inverses of its input and output matrices, by rows
const IN_INV = [
  [1.76474, -0.67578, -0.08896],
  [-0.14703, 1.16025, -0.01322],
  [-0.03634, -0.16244, 1.19877],
];
const OUT_INV = [
  [0.64304, 0.31119, 0.04578],
  [0.05927, 0.93144, 0.00929],
  [0.00596, 0.06393, 0.93012],
];
/** where the curve's fit crosses zero: black is this much light, not none */
const V0 = 0.0032530259;
/** the fit's ceiling is 1.0165; a little under it, so the brightest light stays finite */
const A_MAX = 0.972;
const A_MIN = -0.00038;

const unfit = (a: number) => {
  const c = Math.min(A_MAX, Math.max(A_MIN, a));
  const A = 1 - 0.983729 * c;
  const B = 0.0245786 - 0.432951 * c;
  const C = 0.000090537 + 0.238081 * c;
  return (-B + Math.sqrt(Math.max(0, B * B + 4 * A * C))) / (2 * A);
};

/**
 * The scene-linear light that, added to black, the tone curve shows as the display-linear colour d. Nothing
 * for black. `out` is written and returned.
 */
export function beforeAces(d: ArrayLike<number>, out: number[] = [0, 0, 0]): number[] {
  const v0 = unfit(OUT_INV[0][0] * d[0] + OUT_INV[0][1] * d[1] + OUT_INV[0][2] * d[2]) - V0;
  const v1 = unfit(OUT_INV[1][0] * d[0] + OUT_INV[1][1] * d[1] + OUT_INV[1][2] * d[2]) - V0;
  const v2 = unfit(OUT_INV[2][0] * d[0] + OUT_INV[2][1] * d[1] + OUT_INV[2][2] * d[2]) - V0;
  for (let r = 0; r < 3; r++) out[r] = (IN_INV[r][0] * v0 + IN_INV[r][1] * v1 + IN_INV[r][2] * v2) * 0.6;
  return out;
}

const rowN = (m: number[][], r: number) => vec3(m[r][0], m[r][1], m[r][2]);
/**
 * The same as nodes. `deep` (0 to 1) holds back the two channels of the curve's own space that carry a green's
 * paleness, by up to half: one sheet of bright green then shows a little deeper than asked, and two or three
 * lying over one another, whose light the curve adds and bleaches, come out the green that was asked for
 * instead of mint.
 */
export const beforeAcesN = Fn(([d, deep]: [V3, N]) => {
  const a = vec3(dot(d, rowN(OUT_INV, 0)), dot(d, rowN(OUT_INV, 1)), dot(d, rowN(OUT_INV, 2))).clamp(A_MIN, A_MAX);
  const A = a.mul(-0.983729).add(1);
  const B = a.mul(-0.432951).add(0.0245786);
  const C = a.mul(0.238081).add(0.000090537);
  const hold = deep.mul(0.5).oneMinus();
  const v = sqrt(B.mul(B).add(A.mul(C).mul(4)).max(0)).sub(B).div(A.mul(2)).sub(V0).mul(vec3(hold, 1, hold));
  return vec3(dot(v, rowN(IN_INV, 0)), dot(v, rowN(IN_INV, 1)), dot(v, rowN(IN_INV, 2))).mul(0.6);
});

/** sRGB's slope at a display-linear level: how much linear light one code value of the 8-bit frame is. */
export const codeValueN = Fn(([d]: [V3]) => {
  const x = d.max(0.0031308);
  // d(linear)/d(code) = (1/255) / (1.055/2.4 * x^(1/2.4 - 1)), and 1/(255*12.92) on the linear toe
  return x.pow(0.58333).mul(0.008921).max(0.0003035);
});
