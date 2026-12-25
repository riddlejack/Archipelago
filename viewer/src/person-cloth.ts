// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// All that is worn, cut: tops with their sleeves and collars, trousers and skirts, cloth that is wound or laid over them.
// A garment is a few measures and one shared grid of points, so a T-shirt, a sari's blouse and a coat to the ankle are the
// same grid holding other numbers. Cloth is let fall from whatever stands out above it. Hats, shoes and bags: person-gear.ts.
import * as THREE from 'three/webgpu';
import { LAID, Part, Set, WAIST, along, armRing, armSkin, bell, clamp, every, folds, grid, hipSkin, legSkin, lerp, lobe, noise, pw, round, scalp, smooth, type Frame, type Point } from './person-form';
import { AROUND, Fold, ROWS, leg, legX, overShoulder, robe, shoulderDown, swell, trunk, trunkAt, trunkRow } from './person-figure';
import { BONE, LAYINGS, shoulder } from './person-rig';

const { sin, cos, abs, max, min, PI, hypot, sign, asin, exp } = Math;
const V = THREE.Vector3;

// ------------------------------------------------------------------------------------------------ the measures

export interface Hang {
  frame: Frame;
  /** cloth over skin; how much it hangs straight from what stands out above, 0 to 1; how much wider the hem is, and from where down */
  ease: number; fall: number; flare?: number; from?: number;
  hem: number;
  /** tied or belted at this height */
  tie?: number;
}
export type Collar = 'none' | 'rib' | 'roll' | 'shirt' | 'band' | 'lapel' | 'funnel' | 'hood' | 'wrap';
export interface Top extends Hang {
  /** how far down the arm, metres: 0.18 a T-shirt, 0.552 the wrist, 0 none; and its room at the shoulder, at the end across, and fore and aft */
  sleeve: number; room: [number, number, number?];
  /** how rumpled; how deep the folds it hangs in, and how many */
  crumple: number; pleat: number; many?: number; quilt?: number;
  collar: Collar;
  /** the neck hole: how low in front and behind, half its width on the shoulder, and its shape: 1 a V, 2 round, 4 square */
  neck: [front: number, back: number, wide: number, shape: number];
  /** worn open: half the width of the gap by height, falling */
  open?: [number, number][];
  /** the hem is this much higher at the sides */
  tail?: number;
}
export interface Bottom {
  frame: Frame;
  /** trousers: where they end, 0 for none, and their room at thigh, knee and end */
  leg?: number; ease?: [thigh: number, knee: number, end: number];
  /** gathered at the end; breaking over the shoe */
  cuff?: boolean; stack?: number;
  /** skin from here down: the bare leg is drawn too */
  bare?: boolean;
  /** a gown as it fell on somebody who sits: its name in robes.bin */
  laid?: string;
  /** a skirt */
  skirt?: Hang & { top?: number; pleat: number; many?: number; shape?: 'knife' | 'sari' | 'fold' | 'tube' };
}

const L = 0.552;
const N = { crew: [1.452, 1.497, 0.082, 2.2], round: [1.425, 1.490, 0.092, 2.2], scoop: [1.395, 1.475, 0.100, 2.4], vee: [1.375, 1.495, 0.080, 1.15], shirt: [1.432, 1.504, 0.066, 1.1], tank: [1.385, 1.42, 0.092, 2.6], shut: [1.500, 1.506, 0.066, 2], band: [1.468, 1.504, 0.064, 1.6], deep: [1.355, 1.42, 0.100, 2.6], boat: [1.462, 1.490, 0.122, 3] } satisfies Record<string, [number, number, number, number]>;
const t = (frame: Frame, ease: number, fall: number, hem: number, sleeve: number, room: [number, number, number?], collar: Collar, neck: keyof typeof N, crumple = 0.8, pleat = 0.6, more: Partial<Top> = {}): Top => ({ frame, ease, fall, hem, sleeve, room, collar, neck: N[neck], crumple, pleat, ...more });
/** a jacket's gap, from the neck to its hem */
const gap = (top: number, chest: number, hem: number, end: number): [number, number][] => [[1.50, top], [1.30, chest], [1.05, (chest + hem) / 2], [end, hem]];
const LAPEL: [number, number][] = [[1.50, 0.066], [1.44, 0.074], [1.36, 0.062], [1.24, 0.030], [1.165, 0.004], [1.10, 0.004], [0.99, 0.012], [0.82, 0.050]];
const LONGLAPEL: [number, number][] = [[1.50, 0.062], [1.44, 0.066], [1.34, 0.052], [1.24, 0.044], [1.0, 0.055], [0.80, 0.075], [0.40, 0.105]];

export const TOPS: Record<string, Top> = {
  // ---- nothing, or as good as
  mBare: t('m', 0, 0, 0.93, 0, [0, 0], 'none', 'shut', 0, 0), fBare: t('f', 0, 0, 0.93, 0, [0, 0], 'none', 'shut', 0, 0), cBare: t('c', 0, 0, 0.93, 0, [0, 0], 'none', 'shut', 0, 0),
  // ---- light
  mTee: t('m', 0.012, 0.72, 0.900, 0.190, [0.012, 0.016], 'rib', 'crew'), mTeeWide: t('m', 0.024, 0.92, 0.865, 0.245, [0.022, 0.034], 'rib', 'crew', 0.9, 1.0), mTank: t('m', 0.010, 0.7, 0.895, 0, [0, 0], 'none', 'tank'),
  mPolo: t('m', 0.012, 0.68, 0.900, 0.200, [0.012, 0.013], 'shirt', 'shirt'), mShirtShort: t('m', 0.016, 0.82, 0.880, 0.225, [0.015, 0.026], 'shirt', 'shirt', 0.9, 0.8, { tail: 0.012 }),
  mShirt: t('m', 0.014, 0.66, 0.870, L - 0.012, [0.012, 0.010], 'shirt', 'shirt', 1.1, 0.8, { tail: 0.030 }), mShirtIn: t('m', 0.013, 0.62, 0.988, L - 0.012, [0.011, 0.010], 'shirt', 'shirt', 1.0, 0.7), mShirtShortIn: t('m', 0.014, 0.66, 0.988, 0.225, [0.014, 0.024], 'shirt', 'shirt', 0.9, 0.7),
  mJersey: t('m', 0.018, 0.85, 0.885, 0.235, [0.018, 0.028], 'rib', 'crew', 0.7, 0.9), mHoop: t('m', 0.020, 0.9, 0.875, 0, [0, 0], 'none', 'tank', 0.7, 1.0),
  fTee: t('f', 0.008, 0.42, 0.925, 0.160, [0.008, 0.010], 'rib', 'round', 0.7, 0.5), fTeeWide: t('f', 0.020, 0.88, 0.880, 0.230, [0.018, 0.030], 'rib', 'crew', 0.9, 1.0), fTank: t('f', 0.005, 0.34, 0.935, 0, [0, 0], 'none', 'deep', 0.6, 0.4),
  fTeeIn: t('f', 0.009, 0.45, 0.988, 0.165, [0.009, 0.012], 'rib', 'round', 0.7, 0.5), fShirt: t('f', 0.013, 0.66, 0.885, L - 0.012, [0.012, 0.011], 'shirt', 'shirt', 1.0, 0.8, { tail: 0.026 }), fBlouse: t('f', 0.015, 0.62, 0.988, L - 0.03, [0.014, 0.020], 'none', 'vee', 0.9, 0.9), fShort: t('f', 0.013, 0.7, 0.900, 0.215, [0.014, 0.024], 'none', 'vee', 0.8, 0.9),
  fJersey: t('f', 0.015, 0.8, 0.900, 0.215, [0.016, 0.024], 'rib', 'crew', 0.7, 0.9), fSport: t('f', 0.005, 0.30, 0.955, 0, [0, 0], 'none', 'deep', 0.5, 0.2), fLongSport: t('f', 0.007, 0.35, 0.930, L, [0.005, 0.004], 'funnel', 'shut', 0.7, 0.3),
  cTee: t('c', 0.013, 0.85, 0.880, 0.195, [0.013, 0.020], 'rib', 'crew', 0.9, 0.7), cPolo: t('c', 0.013, 0.8, 0.885, 0.200, [0.013, 0.018], 'shirt', 'shirt', 0.8, 0.7), cShirt: t('c', 0.014, 0.8, 0.975, L - 0.012, [0.012, 0.012], 'shirt', 'shirt', 1.0, 0.7),
  // ---- warm
  mKnit: t('m', 0.020, 0.72, 0.905, L + 0.004, [0.015, 0.010], 'rib', 'crew', 1.0, 0.35), mHood: t('m', 0.024, 0.80, 0.905, L + 0.004, [0.018, 0.013], 'hood', 'crew', 1.2, 0.35),
  fKnit: t('f', 0.020, 0.76, 0.890, L + 0.010, [0.016, 0.012], 'rib', 'crew', 1.0, 0.4), fRoll: t('f', 0.018, 0.70, 0.905, L + 0.006, [0.014, 0.010], 'roll', 'shut', 0.9, 0.4), fHood: t('f', 0.024, 0.85, 0.895, L + 0.010, [0.019, 0.014], 'hood', 'crew', 1.2, 0.35), cHood: t('c', 0.022, 0.85, 0.890, L, [0.018, 0.013], 'hood', 'crew', 1.2, 0.3), cKnit: t('c', 0.019, 0.8, 0.890, L, [0.015, 0.012], 'rib', 'crew', 1.0, 0.3),
  mBlazer: t('m', 0.022, 0.50, 0.835, L - 0.006, [0.014, 0.013], 'lapel', 'vee', 0.45, 0.2, { flare: 0.010, open: LAPEL }), fBlazer: t('f', 0.020, 0.52, 0.830, L - 0.006, [0.014, 0.013], 'lapel', 'vee', 0.45, 0.2, { flare: 0.010, open: LAPEL }),
  mJacket: t('m', 0.026, 0.62, 0.925, L, [0.020, 0.013], 'band', 'band', 0.9, 0.2, { open: gap(0.040, 0.045, 0.062, 0.9) }), mZip: t('m', 0.025, 0.72, 0.905, L, [0.019, 0.013], 'funnel', 'shut', 0.9, 0.25), mRain: t('m', 0.032, 0.88, 0.800, L + 0.008, [0.026, 0.020], 'hood', 'shut', 0.9, 0.3),
  fJacket: t('f', 0.020, 0.50, 0.950, L, [0.015, 0.012], 'band', 'band', 0.8, 0.2, { open: gap(0.038, 0.045, 0.065, 0.92) }), fCardigan: t('f', 0.020, 0.80, 0.800, L, [0.015, 0.013], 'none', 'vee', 1.0, 0.7, { open: gap(0.050, 0.055, 0.085, 0.78) }), fChompa: t('f', 0.017, 0.62, 0.984, L, [0.015, 0.013], 'none', 'vee', 0.9, 0.8), fRain: t('f', 0.028, 0.80, 0.760, L + 0.008, [0.022, 0.018], 'hood', 'shut', 0.9, 0.3, { flare: 0.012 }),
  mCoat: t('m', 0.032, 0.74, 0.540, L + 0.006, [0.022, 0.020], 'lapel', 'vee', 0.55, 0.45, { flare: 0.016 }), mCoatOpen: t('m', 0.031, 0.74, 0.545, L + 0.006, [0.022, 0.020], 'lapel', 'vee', 0.55, 0.45, { flare: 0.016, open: LONGLAPEL }),
  fCoat: t('f', 0.028, 0.62, 0.460, L + 0.008, [0.020, 0.018], 'lapel', 'vee', 0.55, 0.5, { flare: 0.030 }), fCoatOpen: t('f', 0.027, 0.66, 0.470, L + 0.008, [0.020, 0.018], 'lapel', 'vee', 0.55, 0.5, { flare: 0.026, open: LONGLAPEL }), fTrench: t('f', 0.024, 0.60, 0.480, L + 0.008, [0.019, 0.018], 'lapel', 'vee', 0.7, 0.8, { flare: 0.040, tie: 1.115 }),
  mPuffer: t('m', 0.042, 0.84, 0.890, L, [0.032, 0.024], 'funnel', 'shut', 0.5, 0, { quilt: 0.013 }), fPuffer: t('f', 0.036, 0.78, 0.895, L, [0.028, 0.022], 'funnel', 'shut', 0.5, 0, { quilt: 0.012 }), cPuffer: t('c', 0.040, 0.9, 0.870, L, [0.030, 0.024], 'funnel', 'shut', 0.5, 0, { quilt: 0.013 }),
  mPark: t('m', 0.042, 0.86, 0.740, L + 0.008, [0.032, 0.026], 'hood', 'shut', 0.85, 0.15), fPark: t('f', 0.038, 0.78, 0.680, L + 0.010, [0.028, 0.024], 'hood', 'shut', 0.85, 0.2, { flare: 0.010 }), fDown: t('f', 0.040, 0.78, 0.420, L + 0.008, [0.030, 0.024], 'hood', 'shut', 0.5, 0, { quilt: 0.012, flare: 0.008 }),
  mSki: t('m', 0.038, 0.88, 0.830, L + 0.006, [0.030, 0.026], 'funnel', 'shut', 0.8, 0.15), fSki: t('f', 0.034, 0.76, 0.840, L + 0.006, [0.027, 0.023], 'funnel', 'shut', 0.8, 0.15), cSki: t('c', 0.036, 0.9, 0.840, L, [0.028, 0.024], 'funnel', 'shut', 0.8, 0.15),
  mWork: t('m', 0.026, 0.84, 0.870, L, [0.022, 0.018], 'shirt', 'shirt', 1.2, 0.4), fWork: t('f', 0.022, 0.78, 0.870, L, [0.018, 0.016], 'shirt', 'shirt', 1.1, 0.4),
  // ---- dresses
  fDress: t('f', 0.008, 0.30, 0.475, 0.150, [0.010, 0.014], 'none', 'scoop', 0.4, 1.1, { flare: 0.085, from: 1.10 }), fSun: t('f', 0.008, 0.36, 0.300, 0, [0, 0], 'none', 'deep', 0.4, 1.4, { flare: 0.120, from: 1.10 }), fShift: t('f', 0.012, 0.62, 0.520, 0.200, [0.012, 0.018], 'none', 'round', 0.6, 0.5, { flare: 0.015 }), fMidi: t('f', 0.010, 0.40, 0.260, L - 0.02, [0.012, 0.014], 'none', 'vee', 0.5, 1.3, { flare: 0.110, from: 1.10, tie: 1.12 }),
  cDress: t('c', 0.010, 0.5, 0.500, 0.150, [0.012, 0.018], 'none', 'round', 0.4, 1.3, { flare: 0.090, from: 1.12 }),
  // ---- loose and covered: a long blouse over trousers, a dress to the ankle
  fTunic: t('f', 0.018, 0.80, 0.600, L, [0.016, 0.018], 'none', 'crew', 0.7, 0.9, { flare: 0.028 }), fMaxi: t('f', 0.017, 0.68, 0.100, L, [0.016, 0.020], 'none', 'crew', 0.6, 1.2, { flare: 0.085 }), fSwim: t('f', 0.008, 0.62, 0.660, L, [0.006, 0.005], 'none', 'shut', 0.6, 0.7, { flare: 0.030 }), cTunic: t('c', 0.016, 0.85, 0.600, L, [0.015, 0.017], 'none', 'crew', 0.7, 0.9, { flare: 0.03 }),
  mRobe: t('m', 0.024, 0.86, 0.075, L + 0.006, [0.020, 0.024], 'shirt', 'band', 0.6, 0.9, { flare: 0.012 }), mKanzu: t('m', 0.026, 0.92, 0.075, L + 0.004, [0.024, 0.034], 'none', 'crew', 0.7, 1.2, { flare: 0.024 }), cRobe: t('c', 0.022, 0.92, 0.090, L, [0.020, 0.024], 'band', 'band', 0.6, 0.9, { flare: 0.015 }),
  fAbaya: t('f', 0.034, 0.96, 0.060, L + 0.010, [0.034, 0.045, 0.070], 'none', 'crew', 0.4, 1.5, { flare: 0.060 }), mDjellaba: t('m', 0.036, 0.95, 0.120, L + 0.006, [0.034, 0.045, 0.055], 'none', 'vee', 0.6, 1.0, { flare: 0.030 }), fDjellaba: t('f', 0.030, 0.90, 0.090, L + 0.004, [0.028, 0.035, 0.045], 'none', 'vee', 0.5, 1.0, { flare: 0.036 }),
  fKaftan: t('f', 0.026, 0.88, 0.090, L - 0.05, [0.030, 0.060, 0.080], 'none', 'vee', 0.5, 1.2, { flare: 0.060 }), fBoubou: t('f', 0.055, 1, 0.080, 0.43, [0.075, 0.10, 0.17], 'none', 'boat', 0.6, 2.2, { flare: 0.110 }), mKaftan: t('m', 0.026, 0.92, 0.540, L, [0.024, 0.026], 'none', 'crew', 0.8, 1.0, { flare: 0.010 }),
  mKurta: t('m', 0.020, 0.84, 0.545, L - 0.004, [0.018, 0.020], 'band', 'band', 0.9, 0.9, { flare: 0.020 }), mKameez: t('m', 0.028, 0.94, 0.500, L, [0.024, 0.026], 'shirt', 'shirt', 0.9, 1.2, { flare: 0.030 }), fKameez: t('f', 0.012, 0.52, 0.510, 0.420, [0.012, 0.018], 'none', 'round', 0.6, 0.8, { flare: 0.034 }), cKurta: t('c', 0.018, 0.88, 0.560, L, [0.017, 0.019], 'band', 'band', 0.8, 0.8, { flare: 0.024 }),
  fCholi: t('f', 0.003, 0, 0.960, 0.215, [0.003, 0.004], 'none', 'scoop', 0.4, 0), fWrapTop: t('f', 0.010, 0.38, 0.905, 0.250, [0.016, 0.040, 0.030], 'none', 'boat', 0.4, 1.0, { flare: 0.036, from: 1.12 }), fKaba: t('f', 0.009, 0.36, 0.120, 0.230, [0.014, 0.034, 0.026], 'none', 'scoop', 0.4, 0.9, { flare: 0.030, from: 0.62 }),
  fEingyi: t('f', 0.010, 0.46, 0.965, 0.420, [0.009, 0.010], 'none', 'crew', 0.6, 0.4), fHuipil: t('f', 0.026, 0.85, 0.985, 0.260, [0.034, 0.042], 'none', 'boat', 0.6, 0.6),
  mShuka: t('m', 0.024, 0.92, 0.480, 0, [0, 0], 'none', 'shut', 0.8, 2.0, { flare: 0.022 }), fShuka: t('f', 0.022, 0.86, 0.300, 0, [0, 0], 'none', 'shut', 0.8, 2.0, { flare: 0.030 }),
  mDeel: t('m', 0.030, 0.62, 0.300, L + 0.020, [0.026, 0.020], 'band', 'shut', 0.8, 0.8, { flare: 0.034, tie: 1.075 }), fDeel: t('f', 0.024, 0.55, 0.260, L + 0.020, [0.022, 0.018], 'band', 'shut', 0.8, 0.8, { flare: 0.036, tie: 1.095 }),
  mChuba: t('m', 0.034, 0.70, 0.380, L + 0.030, [0.034, 0.034], 'wrap', 'vee', 0.8, 0.9, { flare: 0.034, tie: 1.050 }), fChuba: t('f', 0.018, 0.46, 0.110, L - 0.01, [0.012, 0.012], 'wrap', 'vee', 0.5, 0.6, { flare: 0.014, tie: 1.110 }),
  fAodai: t('f', 0.004, 0.16, 0.230, L, [0.004, 0.006], 'band', 'shut', 0.4, 0.5, { flare: 0.020 }),
  mYukata: t('m', 0.022, 0.62, 0.110, L - 0.05, [0.034, 0.050, 0.150], 'wrap', 'vee', 0.5, 0.35, { tie: 1.010 }), fYukata: t('f', 0.020, 0.60, 0.090, L - 0.06, [0.034, 0.045, 0.190], 'wrap', 'vee', 0.4, 0.3, { tie: 1.150 }),
  fJeogori: t('f', 0.018, 0.75, 1.270, L, [0.030, 0.020, 0.070], 'wrap', 'vee', 0.5, 0.3), mJeogori: t('m', 0.032, 0.9, 0.930, L, [0.034, 0.030, 0.060], 'wrap', 'vee', 0.7, 0.6),
  mMonk: t('m', 0.026, 0.86, 0.200, 0, [0, 0], 'none', 'shut', 0.9, 1.8, { flare: 0.020 }), mAlb: t('m', 0.014, 0.80, 0.055, L + 0.004, [0.007, 0.030], 'none', 'crew', 0.6, 1.5, { flare: 0.062 }), mAlbIn: t('m', 0.012, 0.66, 0.930, L + 0.004, [0.001, 0.013], 'band', 'shut', 0.6, 0.35), mCassockIn: t('m', 0.012, 0.52, 0.930, L, [0.014, 0.014], 'band', 'shut', 0.5, 0.4), mCassock: t('m', 0.018, 0.52, 0.070, L, [0.014, 0.014], 'band', 'shut', 0.5, 0.8, { flare: 0.060, tie: 1.110 }), fHabit: t('f', 0.028, 0.86, 0.110, L, [0.028, 0.040, 0.050], 'none', 'shut', 0.5, 1.2, { flare: 0.050 }),
};
export const TOP_NAMES = Object.keys(TOPS);

const b = (frame: Frame, leg: number, ease: [number, number, number], more: Partial<Bottom> = {}): Bottom => ({ frame, leg, ease, bare: leg > 0.3, ...more });
const s = (frame: Frame, hem: number, flare: number, pleat: number, many = 8, more: Partial<NonNullable<Bottom['skirt']>> = {}): Bottom => ({ frame, bare: true, skirt: { frame, ease: 0.006, fall: 0.55, flare, from: 0.99, hem, pleat, many, ...more } });
export const BOTTOMS: Record<string, Bottom> = {
  none: { frame: 'm' }, mLegs: { frame: 'm', bare: true }, fLegs: { frame: 'f', bare: true }, cLegs: { frame: 'c', bare: true },
  ...Object.fromEntries(LAYINGS.map((how): [string, Bottom] => [`mGown${how}`, { frame: 'm', bare: true, laid: `gown-sit${how}` }])),
  mStraight: b('m', 0.048, [0.010, 0.016, 0.025], { stack: 1 }), mSlim: b('m', 0.056, [0.006, 0.010, 0.013], { stack: 1.2 }), mWide: b('m', 0.040, [0.018, 0.034, 0.050], { stack: 0.8 }), mDress: b('m', 0.042, [0.011, 0.018, 0.028], { stack: 0.5 }), mJogger: b('m', 0.090, [0.014, 0.024, 0.012], { cuff: true }), mCargo: b('m', 0.050, [0.018, 0.028, 0.030], { stack: 1.1 }),
  mShorts: b('m', 0.520, [0.016, 0.030, 0.030]), mTrunks: b('m', 0.600, [0.016, 0.030, 0.034]), mKit: b('m', 0.590, [0.020, 0.036, 0.044]), mSalwar: b('m', 0.075, [0.036, 0.046, 0.026], { cuff: true }), mChuri: b('m', 0.060, [0.010, 0.006, 0.006], { stack: 1.6 }), mSkiPants: b('m', 0.045, [0.022, 0.034, 0.044], { stack: 0.5 }),
  fSkinny: b('f', 0.090, [0.003, 0.003, 0.004]), fStraight: b('f', 0.070, [0.006, 0.012, 0.020], { stack: 0.7 }), fWide: b('f', 0.035, [0.014, 0.036, 0.058], { stack: 0.4 }), fFlare: b('f', 0.035, [0.004, 0.006, 0.052], { stack: 0.5 }), fMom: b('f', 0.110, [0.012, 0.018, 0.018]), fJogger: b('f', 0.090, [0.012, 0.022, 0.010], { cuff: true }),
  fShorts: b('f', 0.680, [0.010, 0.026, 0.026]), fKit: b('f', 0.640, [0.014, 0.034, 0.034]), fBrief: b('f', 0.620, [0, 0, 0]), fSalwar: b('f', 0.075, [0.026, 0.036, 0.020], { cuff: true }), fChuri: b('f', 0.075, [0.004, 0.003, 0.004], { stack: 1.2 }), fSkiPants: b('f', 0.045, [0.016, 0.028, 0.038], { stack: 0.5 }),
  cShorts: b('c', 0.540, [0.016, 0.030, 0.030]), cLong: b('c', 0.055, [0.012, 0.018, 0.022], { stack: 0.9 }), cBrief: b('c', 0.620, [0, 0, 0]), cSkirt: s('c', 0.520, 0.075, 1.0, 16, { shape: 'knife' }),
  fKnee: s('f', 0.480, 0.060, 0.8, 9), fPencil: s('f', 0.460, 0, 0.12, 6, { fall: 0.35, shape: 'tube' }), fMidiSkirt: s('f', 0.270, 0.095, 1.3, 10), fMaxiSkirt: s('f', 0.080, 0.110, 1.4, 10), fPleated: s('f', 0.250, 0.075, 1.0, 22, { shape: 'knife' }), fGym: s('f', 0.520, 0.065, 1.0, 18, { shape: 'knife' }),
  fSari: s('f', 0.045, 0.040, 1.0, 9, { shape: 'sari', fall: 0.5 }), fSarong: s('f', 0.090, 0.006, 0.35, 7, { shape: 'fold', fall: 0.45 }), mSarong: s('m', 0.105, 0.012, 0.6, 7, { shape: 'fold', fall: 0.8, ease: 0.010 }), mLungi: s('m', 0.500, 0.020, 0.9, 8, { shape: 'fold', fall: 0.85, ease: 0.012 }),
  fWrap: s('f', 0.110, 0.010, 0.5, 7, { shape: 'fold', fall: 0.55 }), fPollera: s('f', 0.420, 0.170, 1.3, 20, { fall: 0.8, ease: 0.014, from: 0.95 }), fChima: s('f', 0.045, 0.230, 1.6, 12, { top: 1.285, from: 1.27, fall: 0.9 }), fCorte: s('f', 0.110, 0.030, 0.6, 9),
};
export const BOTTOM_NAMES = Object.keys(BOTTOMS);

const tops = Object.values(TOPS), bottoms = Object.values(BOTTOMS);

// ------------------------------------------------------------------------------------------------ how cloth hangs

/** How far a point of cloth stands off the leg behind it: it falls by as much where the leg lies level. */
const off = (O: Hang, heavy: number, p: THREE.Vector3): number => (p.y > 0.98 ? 0 : max(0, hypot(p.x, p.z) - trunk(O.frame, heavy, Math.atan2(p.x, p.z), p.y) - 0.008) * smooth(0.98, 0.90, p.y));

const AN = AROUND + 1, SA = Float64Array.from({ length: AN }, (_, k) => sin((k * PI) / AROUND)), CA_ = Float64Array.from({ length: AN }, (_, k) => cos((k * PI) / AROUND)), chain = new Int16Array(AN + 2);
/** Cloth is taut from one thing that stands out to the next: a ring, half of it, brought toward the least that goes round it without a hollow. */
function taut(r: Float32Array, o: number, much: number): void {
  // points in order of angle, one more at each end from the other half
  const x = (k: number) => (k < 0 ? -SA[1] * r[o + 1] : k > AROUND ? -SA[AROUND - 1] * r[o + AROUND - 1] : SA[k] * r[o + k]), z = (k: number) => (k < 0 ? CA_[1] * r[o + 1] : k > AROUND ? CA_[AROUND - 1] * r[o + AROUND - 1] : CA_[k] * r[o + k]);
  let n = 0;
  for (let k = -1; k <= AN; k++) {
    while (n > 1) { const a = chain[n - 2], b = chain[n - 1], ax = x(a), az = z(a); if ((x(b) - ax) * (z(k) - az) - (z(b) - az) * (x(k) - ax) >= 0) n--; else break; }
    chain[n++] = k;
  }
  for (let i = 0; i < n - 1; i++) {
    const a = chain[i], b = chain[i + 1];
    if (b - a < 2) continue;
    const ax = x(a), az = z(a), dx = x(b) - ax, dz = z(b) - az, top = ax * dz - az * dx;
    for (let k = max(a + 1, 0); k < min(b, AN); k++) { const d = SA[k] * dz - CA_[k] * dx; if (abs(d) > 1e-6) hollow[k] = top / d; }
    for (let k = max(a + 1, 0); k < min(b, AN); k++) if (hollow[k] > r[o + k]) r[o + k] += (hollow[k] - r[o + k]) * much;
  }
}
const hollow = new Float32Array(AN);
const hung = new Map<Hang, Float32Array[]>();
/** The cloth at every height, half way round: the figure and its ease, taut across what is hollow, let fall from what stands out. */
function clothed(O: Hang, heavy: number): Float32Array {
  let l = hung.get(O);
  if (!l) hung.set(O, (l = []));
  if (l[heavy]) return l[heavy];
  const n = ROWS.length, T = (l[heavy] = new Float32Array(n * AN)), way = lerp(0.60, 0.015, O.fall ** 0.6), from = O.from ?? 0.99, was = new Float32Array(AN), much = clamp(O.ease * 45 - 0.1) * (0.55 + 0.45 * O.fall);
  for (let i = 0; i < n; i++) {
    const y = ROWS[i], o = i * AN, B = trunkRow(O.frame, heavy, i);
    if (!O.ease) { T.set(B, o); continue; }
    if (y < O.hem - 0.07) { T.copyWithin(o, o - AN, o); continue; }
    const e = 0.0015 + O.ease * smooth(1.50, 1.40, y), slope = way * (ROWS[max(i - 1, 0)] - y), g = O.tie ? bell(y, O.tie, 0.045) : 0;
    for (let k = 0; k < AN; k++) T[o + k] = B[k] + e;
    if (much > 0 && y < 1.43 && y > 0.79) taut(T, o, much * smooth(1.43, 1.36, y));
    for (let k = 0; k < AN; k++) {
      let v = T[o + k];
      // it comes in under what it hangs from only as fast as it is cut to
      if (y < lerp(1.36, 1.29, SA[k])) v = max(v, was[k] - slope * (CA_[k] < 0 ? 1 - 0.6 * CA_[k] : 1));
      if (g) v = lerp(v, B[k] + 0.010 + O.ease * 0.25, g);
      was[k] = v; T[o + k] = v;
    }
    const fl = (O.flare ?? 0) * max(0, (from - y) / (from - O.hem)) ** 1.15;
    if (fl) for (let k = 0; k < AN; k++) T[o + k] += fl;
  }
  // from the waist over the hips in one line, not from bone to bone
  if (O.ease) for (let pass = 0; pass < 3; pass++) for (let i = 2; i < n - 1; i++) {
    const y = ROWS[i], o = i * AN; if (y > 1.03 || y < max(0.72, O.hem)) continue;
    for (let k = 0; k < AN; k++) T[o + k] = max(T[o + k], (T[o + k - AN] + T[o + k + AN]) / 2);
  }
  return T;
}
/** How far a garment is from the middle at angle a and height y. */
function wide(O: Hang, heavy: number, a: number, y: number): number {
  const T = clothed(O, heavy), f = trunkAt(y), i = Math.floor(f), v = f - i;
  let q = abs(a) % (2 * PI); if (q > PI) q = 2 * PI - q;
  const c = min((q / PI) * AROUND, AROUND - 1e-6), j = Math.floor(c), u = c - j, o = i * AN + j;
  return (T[o] * (1 - u) + T[o + 1] * u) * (1 - v) + (T[o + AN] * (1 - u) + T[o + AN + 1] * u) * v;
}

/** A point of a garment at angle a: 0 ahead, + to their left. */
export function lies(O: Hang, heavy: number, a: number, y: number, o: THREE.Vector3): THREE.Vector3 {
  const r = wide(O, heavy, a, y);
  return o.set(sin(a) * r, y, cos(a) * r);
}
const _a = new V(), _b = new V(), _c = new V(), _d = new V();
/** Which way a garment faces there. */
function faces(O: Hang, heavy: number, a: number, y: number, o: THREE.Vector3): THREE.Vector3 {
  lies(O, heavy, a + 0.05, y, _a).sub(lies(O, heavy, a - 0.05, y, _b)); lies(O, heavy, a, y + 0.008, _c).sub(lies(O, heavy, a, y - 0.008, _d));
  return o.crossVectors(_a, _c).normalize();
}
/** The angle at which a garment is this far from the middle. */
function atX(O: Hang, heavy: number, x: number, y: number): number {
  let was = 0;
  for (let k = 1; k <= AROUND / 2; k++) { const a = (k * PI) / AROUND, q = sin(a) * wide(O, heavy, a, y); if (q >= x) return ((k - 1 + (x - was) / (q - was)) * PI) / AROUND; was = q; }
  return PI / 2;
}

/** How high the neck hole's edge is over a point x from the middle. */
export const neckEdge = (K: Top['neck'], x: number, front: boolean): number => { const at = front ? K[0] : K[1]; return at + (1.506 - at) * min((abs(x) / K[2]) ** K[3], 3); };
/** Where that edge crosses the garment at angle a. */
function edgeAt(O: Top, heavy: number, a: number): number {
  let hi = 1.535, lo = 1.33;
  for (let i = 0; i < 9; i++) { const y = (hi + lo) / 2; lies(O, heavy, a, y, _a); if (y > neckEdge(O.neck, _a.x, cos(a) > 0)) hi = y; else lo = y; }
  return (hi + lo) / 2;
}

// ------------------------------------------------------------------------------------------------ tops

/** Which cloth a top creases like, and how much. */
const folding = (O: Top): [Fold, number] => (!O.ease || O.quilt ? [Fold.NONE, 0]
  : O.hem < 0.32 ? [Fold.ROBE, clamp(0.26 + 0.36 * O.pleat, 0, 0.85)]
    : O.hem < 0.75 ? (O.ease > 0.022 && O.sleeve > 0.4 ? [Fold.COAT, 0.45 + 0.6 * O.pleat] : [Fold.ROBE, clamp(0.30 + 0.45 * O.pleat, 0, 1.0)])
      : O.sleeve > 0.4 && (O.collar === 'hood' || O.collar === 'rib' || O.collar === 'roll') ? [Fold.KNIT, 1]
        : O.collar === 'lapel' ? [Fold.JACKET, 0.5] : O.sleeve > 0.4 ? [O.ease > 0.0185 ? Fold.JACKET : Fold.SHIRT, 1] : [Fold.TEE, 1]);

// closer together in front, where there is most to see
const TURN = [0, 5, 10, 16, 23, 31, 40, 50, 61, 73, 86, 99, 112, 125, 137, 148, 159, 170, 180].map((d) => (d * PI) / 180);
const TC = 36, TR = 30, HALF = TC / 2;
const HEAD_ROWS = [1.530, 1.515, 1.500, 1.485, 1.468, 1.446, 1.415, 1.378, 1.34, 1.30];
const rowsOf = new Map<number, number[]>();
/** Heights of a top's rows: more of them where hips and knees bend. */
function heights(from: number, hem: number, n: number): number[] {
  const key = from * 1e4 + hem + n;
  let l = rowsOf.get(key);
  if (l) return l;
  const S = 200, sum = [0];
  for (let i = 0; i < S; i++) { const y = lerp(from, hem, (i + 0.5) / S); sum.push(sum[i] + 1 + (hem < 0.7 ? 1.3 * bell(y, 0.90, 0.08) + 1.1 * bell(y, 0.50, 0.08) : 0)); }
  l = Array.from({ length: n }, (_, k) => { const w = (sum[S] * (k + 1)) / n; let i = 0; while (i < S && sum[i + 1] < w - 1e-9) i++; return lerp(from, hem, (i + (w - sum[i]) / (sum[i + 1] - sum[i])) / S); });
  rowsOf.set(key, l);
  return l;
}
/** Folds that hang: few and deep, sharper in than out. */
const tubes = (a: number, y: number, many: number, seed: number): number => { const n = noise((a / PI) * many * 0.5, y * 0.9 + seed, many, seed), m = noise((a / PI) * many, y * 1.7 + seed, many * 2, seed + 7); return 1.1 * n - 0.35 * abs(n) + 0.4 * m; };

function gapAt(O: Top, y: number): number { let i = 0; const l = O.open!; if (y >= l[0][0]) return l[0][1]; while (i < l.length - 2 && y < l[i + 1][0]) i++; return lerp(l[i][1], l[i + 1][1], clamp((l[i][0] - y) / (l[i][0] - l[i + 1][0]))); }

/** How much of the shoulder goes with the arm: the chest and the sleeve agree on it, or they would part when an arm is lifted. */
const shared = (x: number, y: number): number => 0.90 * smooth(0.090, 0.206, abs(x)) * smooth(1.21, 1.44, y);
/** What the upper body carries: chest, arms and neck above, hips and thighs below. */
function trunkSkin(x: number, y: number, hem: number): Point['s'] {
  if (y > 1.17) return { a: BONE.CHEST, b: x > 0 ? BONE.UPPER_L : BONE.UPPER_R, c: BONE.HEAD, wb: shared(x, y), wc: 0.30 * smooth(1.485, 1.520, y) };
  if (y > 0.985) return { a: BONE.PELVIS, b: BONE.CHEST, c: BONE.PELVIS, wb: smooth(1.03, 1.17, y), wc: 0 };
  return hipSkin(x, y, lerp(0.13, 0.055, smooth(0.9, 0.62, y)), hem > 0.8 ? 0.75 : 1);
}

grid(Part.TOP, Set.TOP, TC, TR, (m, heavy, c, r, _s, o) => {
  const O = tops[m], last = TR - 2, under = max(0, r - last), rr = min(r, last), n = HEAD_ROWS.length, y0 = rr < n ? HEAD_ROWS[rr] : heights(1.30, O.hem, last - n + 1)[rr - n];
  let y = max(y0, O.hem), i = abs(c - HALF), a = TURN[i];
  const side = sign(c - HALF);
  let deep = 0;
  if (O.open) {
    // two layers in front: what is worn under it, then the edge of the jacket itself and all the rest
    const e = atX(O, heavy, gapAt(O, y), y);
    a = i < 2 ? i * e : e + (PI - e) * ((TURN[i] - TURN[2]) / (PI - TURN[2]));
    if (i < 2) deep = 0.013 + (i ? 0 : -0.002);
  }
  a *= side || 1;
  const sn = sin(a), co = cos(a);
  if (O.tail) y += O.tail * abs(sn) ** 3 * smooth(O.hem + 0.12, O.hem, y);
  lies(O, heavy, a, y, o.p);
  // below the belt the hidden layer of an open coat is the inside of its back, seen between the legs
  const lining = deep > 0 && y < 0.945;
  if (lining) { lies(O, heavy, PI - 0.62 * i, y, o.p); o.p.x *= side; o.p.z += 0.022; deep = 0; }
  const R = hypot(o.p.x, o.p.z), low = smooth(1.33, max(O.hem, 0.7), y), nearHem = bell(y, O.hem + 0.05, 0.05), tied = O.tie ? 1 - 0.8 * bell(y, O.tie, 0.05) : 1;
  let d = 0;
  const [fold, deepness] = folding(O), long = O.hem < 0.75;
  if (long) d += deepness * tied * 1.15 * swell(fold, a, (1.36 - y) / (1.36 - O.hem));
  else if (O.pleat) d += 0.6 * O.pleat * tied * tubes(a, y, O.many ?? 10, 5) * 0.0075 * low;
  o.fold = deep || lining ? Fold.NONE : fold; o.deep = deepness;
  if (O.crumple) {
    d += 0.0042 * O.crumple * ((O.hem > 0.7 ? nearHem : 0) + 0.6 * bell(y, 1.13, 0.08)) * folds((a / PI) * 3, y * 15, 6, 9);
    // creases that run from the arm holes in toward the chest and the back
    d += 0.0012 * O.crumple * bell(y, 1.35, 0.06) * smooth(0.45, 0.85, abs(sn)) * folds((a / PI) * 4, y * 15 + abs(a) * 5, 8, 12);
    if (O.tie) d += 0.006 * (bell(y, O.tie + 0.07, 0.04) + bell(y, O.tie - 0.07, 0.04)) * folds((a / PI) * 9, y * 5, 18, 15);
  }
  if (O.quilt) d += O.quilt * (abs(sin(((y - 0.03 * abs(co)) * PI) / 0.075)) ** 0.5 - 0.6) * smooth(1.49, 1.44, y);
  if ((O.collar === 'hood' || O.collar === 'rib') && O.ease > 0.017 && O.ease < 0.03 && O.sleeve > 0.4) d += 0.011 * bell(y, O.hem + 0.075, 0.042) * (0.55 + 0.45 * folds((a / PI) * 3, y * 9 + 4, 6, 19)) - 0.010 * bell(y, O.hem + 0.012, 0.022); // it lies over its ribbed waistband
  if (deep) d = d * 0.4 - deep;
  if (!O.ease || lining) d = 0;
  const k = 1 + d / max(R, 0.05);
  o.p.x *= k; o.p.z *= k;
  if (under) {
    // turned up inside, so that the edge has a thickness and hides what is above it
    const q = under === 1 ? 1 - (O.ease ? 0.007 : 0.002) / R : 1 - 0.03 / R;
    o.p.x *= q; o.p.z *= q; o.p.y += under === 1 ? 0.001 : 0.045;
  }
  y = o.p.y;
  const pit = smooth(0.8, 0.98, abs(sn)) * bell(y, 1.27, 0.05);
  o.ao = (1 - 0.40 * pit) * (1 - 0.22 * smooth(1.13, 0.98, y) * smooth(0.85, 1, abs(sn))) * (under ? 0.35 : 1) * (1 - 0.22 * clamp(-d * 90) * (deep ? 0 : 1)) * lerp(1, 0.75, smooth(0.8, 0.5, y)) * (deep ? 0.62 : 1);
  if (lining) o.ao = 0.5; else if (!O.ease) o.ao = 1 - 0.40 * pit;
  // the shade a hood throws round itself on the back
  if (O.collar === 'hood' && co < 0 && y < 1.47 && y > 1.24) { const near = hypot(o.p.x / 0.122, (1.468 - y) / 0.150); o.ao *= 1 - 0.50 * smooth(1.55, 1.02, near); }
  o.u = a * 0.16754 + (lining ? 20 : deep ? 10 : 0); o.v = y; o.crease = O.quilt ? 0.12 : (deep ? 0.20 : 0.14) * O.crumple;
  // above the waist: how near it is to where the sleeve is sewn on, 1 there and 0 inside it, where nothing is drawn
  o.loose = y < WAIST ? (O.hem < 0.88 ? off(O, heavy, o.p) : 0) : y > 1.2 && !under ? round_(O, heavy, a, y) : 1.5;
  o.s = trunkSkin(o.p.x, y, O.hem);
  return true;
}, { cols: [0, 4, 8, 11, 14, 16, 18, 20, 22, 25, 28, 32, 36], rows: [1, 4, 6, 9, 14, 18, 22, 25, 28] }, { cols: [0, 6, 12, 18, 24, 30, 36], rows: [1, 5, 15, 20, 24, 28] });

// --------------------------------------------- sleeves

const AC = 16, SC = 18, SR = 20, _q = new V(), _n = new V();
/** Where the arm hole is sewn: a loop on the garment from the shoulder's point round under the arm. */
function hole(O: Top, heavy: number, a: number): [number, number] {
  const up = sin(a), y = lerp(holeLow(O, heavy), seam(O.frame, heavy), (up * 1.09 + 1) / 2);
  return [PI / 2 - cos(a) * 1.09 * lerp(0.50, 0.62, smooth(0.6, -0.4, up)), y];
}
function round_(O: Top, heavy: number, a: number, y: number): number {
  const lo = holeLow(O, heavy), u = ((y - lo) / (seam(O.frame, heavy) - lo)) * 2 - 1;
  return min(hypot((abs(abs(a) - PI / 2)) / lerp(0.50, 0.62, smooth(0.6, -0.4, u)), u), 1.5);
}
const holeLow = (O: Hang, heavy: number): number => (O.frame === 'm' ? 1.285 : 1.300) - heavy * 0.02 - O.ease * 0.9;
const tip: Record<string, number> = {};
/** How high the shoulder's point is, a little in from where the arm turns. */
function seam(f: Frame, heavy: number): number {
  return (tip[f + heavy] ??= (() => { const x = shoulder(f !== 'm')[0] - 0.014; let y = 1.52; while (y > 1.40 && trunk(f, heavy, PI / 2, y) < x) y -= 0.002; return y; })());
}
grid(Part.SLEEVE, Set.TOP, SC, SR, (m, heavy, c, r, side, o) => {
  const O = tops[m], a = round(c, SC) + PI / 2, last = SR - 2, under = max(0, r - last), rr = min(r, last), sn = sin(a), cz = cos(a), end = O.sleeve || 0.20, long = O.sleeve > 0.4;
  const [ha, hy] = hole(O, heavy, a), d0 = lerp(0.080, 0.002, (sn + 1) / 2), row = rr < 5 ? [0, 0.012, 0.030, 0.052, 0.078][rr] : lerp(0.078, 1, (rr - 4) / (last - 4)), d = rr < 5 ? d0 + row * smooth(-0.2, 1.4, end * 4) : lerp(d0 + 0.078, end, (rr - 4) / (last - 4)), tt = clamp((d - 0.06) / (end - 0.06));
  const [up, across, aft] = O.room, w1 = smooth(0.15, 1, tt);
  let more = lerp(up * (O.quilt || !long ? 0.85 : 0.6), across, w1), back = (aft ?? across) - across;
  if (long && (O.collar === 'hood' || O.collar === 'rib' || O.collar === 'roll' || O.quilt)) more -= min(up * 0.8, across) * smooth(end - 0.045, end - 0.028, d); // a ribbed cuff
  more *= lerp(0.40, 1, smooth(0, 0.17, d)); // it is cut close where it is sewn on
  const point = O.sleeve ? smooth(0.1, 0.9, sn) : 0; more *= 1 - 0.65 * point * bell(d, 0.035, 0.045); // and closest over the shoulder's point, or it stands up as a corner
  if (O.sleeve === 0) more = 0;
  const Q = (a / PI) * 3;
  let w = 0.0060 * folds(Q, d * 21, 6, 51 + side) * bell(d, 0.30, 0.075) * (0.75 + 0.4 * cz) + 0.0050 * folds(Q, d * 24, 6, 61 + side) * bell(d, end - 0.075, 0.05) * (long ? 1 : 0.25) + 0.0030 * folds(Q, d * 9, 6, 71 + side) * smooth(0.05, 0.12, d);
  w *= O.crumple * (O.quilt ? 0.4 : 0.35);
  if (O.sleeve && !O.quilt) { o.fold = Fold.SLEEVE; o.deep = (long ? 1.3 : 0.7) * lerp(0.6, 1, O.crumple); }
  if (O.quilt) w += O.quilt * 0.75 * (abs(sin((d * PI) / 0.066)) ** 0.5 - 0.6) * smooth(0.05, 0.11, d) * smooth(end - 0.035, end - 0.06, d);
  if (under && O.sleeve) w -= under === 1 ? 0.005 : 0.012;
  armRing(O.frame, heavy, under > 1 ? d - 0.03 : d, a, more + w + (O.sleeve ? 0.001 : 0), o.p);
  // a wide sleeve hangs behind the arm more than before it
  if (back) o.p.z += cz * back * w1 - back * 0.55 * w1;
  // off the arm hole and over the shoulder
  const j = rr < 4 ? [0, 0.42, 0.80, 0.97][rr] : 1;
  o.n = null;
  if (j < 1) {
    lies(O, heavy, ha, hy, _q);
    o.p.lerp(_q, 1 - j);
    if (rr) overShoulder(O.frame, heavy, more * j + O.ease * lerp(0.6, 0.45, point) * (1 - j) + 0.002, o.p);
    if (rr === 0) { faces(O, heavy, ha, hy, _n); o.p.addScaledVector(_n, -0.001); o.n = _n; }
  }
  const inner = smooth(0.1, -0.8, sn), A = armSkin(under > 1 ? d - 0.03 : d, side);
  o.ao = (1 - (O.sleeve ? 0.5 : 0.35) * inner * smooth(0.55, 0.05, d) * smooth(0, 4, rr)) * (under ? 0.22 : 1) * (1 - 0.22 * clamp(-w * 140)); o.u = (a + side * 7) * 0.05; o.v = rr < 5 ? shoulderDown(O.frame, o.p) : d; o.crease = O.quilt ? 0.12 : 0.14 * O.crumple;
  if (rr < 7) { const U = side > 0 ? BONE.UPPER_L : BONE.UPPER_R, S = shared(o.p.x, o.p.y); o.s = { a: U, b: BONE.CHEST, c: U, wb: 1 - lerp(S, max(S, smooth(0.02, 0.12, d)), smooth(-0.5, 6, rr)), wc: 0 }; if (d > 0.24) o.s.wb = A.wb, o.s.b = A.b; } else o.s = A;
  return true;
}, { cols: [0, 2, 4, 6, 9, 12, 14, 16, 18], rows: [0, 1, 2, 3, 5, 9, 11, 14, 18] }, { cols: [0, 6, 12, 18], rows: [0, 4, 18] }, { mirror: true });

grid(Part.ARM, Set.TOP, AC, 9, (m, heavy, c, r, side, o) => {
  const O = tops[m], end = O.sleeve || 0.20;
  if (O.sleeve > 0.5) return false;
  const a = round(c, AC) + PI / 2, d = lerp(end - (O.sleeve ? 0.05 : 0.02), 0.562, r / 9), bare = !O.sleeve;
  armRing(O.frame, heavy, d, a, r === 9 ? -0.008 : bare ? -0.0005 : -0.001, o.p); // ending inside the hand
  o.ao = (1 - 0.45 * smooth(0.1, -0.8, sin(a)) * smooth(0.5, 0.05, d)) * (bare ? 1 : 1 - 0.5 * smooth(end + 0.03, end - 0.02, d)); o.u = a * 0.04; o.v = d; o.crease = 0;
  o.s = armSkin(d, side);
  return true;
}, { cols: [0, 5, 11, 16], rows: [0, 4, 9] }, { cols: [0, 5, 11, 16], rows: [0, 9] }, { mirror: true });

// --------------------------------------------- collars

const COL = 24, CR = 6, CA = [0, 0.13, 0.30, 0.46, 0.66, 0.92, 1.22, 1.55, 1.88, 2.2, 2.52, 2.84, PI];
/** The neck, at an angle about the trunk's middle and not about its own. */
const neckAt = (f: Frame, a: number, y: number, o: THREE.Vector3): THREE.Vector3 => {
  const thin = f === 'm' ? 1 : f === 'f' ? 0.84 : 0.78, A = abs(a);
  let q = A;
  for (let i = 0; i < 4; i++) { scalp(q, y, o, thin); q = clamp(q + A - Math.atan2(o.x, o.z), 0, PI); }
  scalp(q, y, o, thin);
  if (a < 0) o.x = -o.x;
  return o;
};
const _e = new V(), _f = new V(), _g = new V(), _g2 = new V();
/** The garment's back this far beside the middle, at height y. */
function onBack(O: Hang, heavy: number, x: number, y: number, o: THREE.Vector3): void { let lo = PI / 2, hi = PI; for (let i = 0; i < 12; i++) { const a = (lo + hi) / 2; lies(O, heavy, a, y, o); if (o.x > x) lo = a; else hi = a; } }
/** How high a garment is where it is this far from the middle, on the shoulders. */
function atR(O: Hang, heavy: number, a: number, R: number): number { let y = 1.52; while (y > 1.33 && wide(O, heavy, a, y) < R) y -= 0.004; return y; }
grid(Part.COLLAR, Set.TOP, COL, CR, (m, heavy, c, row, _s, o) => {
  // those that turn over begin at the other end, so that every one is worked round the same way
  const O = tops[m], kind = O.collar, r = kind === 'shirt' || kind === 'lapel' || kind === 'hood' ? CR - row : row, i = abs(c - COL / 2), slit = !O.open ? 0 : kind === 'lapel' ? atX(O, heavy, max(gapAt(O, 1.45) - 0.010, 0.02), 1.45) - 0.13 : asin(clamp(gapAt(O, 1.49) / 0.062, 0, 0.95)), q = r / CR;
  if (kind === 'none' || kind === 'wrap') return false;
  let A = slit + CA[i] * (1 - slit / PI);
  // the front edge of a shirt's collar runs out to its point
  if (kind === 'shirt' && i) A += 0.30 * [0, 0, 0, 0.12, 0.62, 1, 1][r] * exp(-(CA[i] - 0.13) / 0.30);
  const a = A * (sign(c - COL / 2) || 1), front = max(0, cos(a)), back = max(0, -cos(a)), y0 = edgeAt(O, heavy, a), e = O.ease;
  /** on the garment at height y, this far off it; never inside the neck */
  const lay = (y: number, out: number): void => {
    lies(O, heavy, a, y, o.p); neckAt(O.frame, a, max(y, 1.47), _f);
    const R = hypot(o.p.x, o.p.z), Rn = hypot(_f.x, _f.z) + 0.006, k = max(R + out, y > 1.47 ? Rn : 0) / R;
    o.p.x *= k; o.p.z *= k; o.p.y = y + out * smooth(1.42, 1.48, y);
  };
  /** by the neck, but never inside the shoulders it rises from */
  const stand = (y: number, out: number): void => {
    neckAt(O.frame, a, y, _f); lies(O, heavy, a, min(y, 1.535), _e);
    let on = y < 1.535 ? hypot(_e.x, _e.z) + (kind === 'shirt' ? 0.005 + 0.009 * abs(sin(a)) : kind === 'lapel' ? 0.004 + 0.006 * abs(sin(a)) : 0.0035) : 0;
    const R = hypot(_f.x, _f.z);
    // a hood stays by the neck where broad shoulders rise beside it, and lies on them instead
    if (kind === 'hood' && on > R + out + 0.020) { on = R + out + 0.020; y = max(y, atR(O, heavy, a, on) + 0.006); }
    const k = max(R + out, on) / R; o.p.set(_f.x * k, y, _f.z * k);
  };
  o.ao = 1; o.u = a * 0.07; o.v = q * 0.05; o.crease = 0.15; o.n = null;
  if (kind === 'rib') {
    // a band round the neck hole
    const wide = e > 0.015 ? 0.026 : 0.017, th = e > 0.015 ? 0.006 : 0.0028, w = PI * q;
    lay(y0 - wide * (1 - q) + 0.002, th * sin(w) ** 0.7 + 0.0005);
    if (r === CR) lay(y0 - 0.010, -0.006);
    o.ao = lerp(1, 0.5, smooth(0.8, 1, q));
  } else if (kind === 'roll') {
    const w = PI * q, top = 1.527 - 0.010 * front;
    stand(lerp(top - 0.050, top, q === 0 ? 0 : min(q * 1.4, 1)) - (r === CR ? 0.02 : 0), 0.003 + 0.010 * sin(w) ** 0.6);
    if (r === 0) stand(top - 0.056, 0.004);
  } else if (kind === 'shirt' || kind === 'lapel') {
    // stands up, turns over and falls: a shirt's to two points, a jacket's into its lapels
    const L_ = kind === 'lapel', turn = smooth(0.35, 1.9, A), top = y0 + lerp(L_ ? 0.012 : 0.014, 0.027, turn), from = y0 - (L_ ? lerp(0.026, 0.012, turn) : lerp(0.012, 0.014, turn)) - (L_ ? 0 : 0.040 * exp(-(CA[i] - 0.13) / 0.20)), off = L_ ? 0.005 + e * 0.12 : 0.003,
      // on the shoulder it ends by the neck, however flat that is
      end = lerp(from, max(from, atR(O, heavy, a, hypot(neckAt(O.frame, a, 1.50, _f).x, _f.z) + 0.022)), smooth(0.5, 1.0, abs(sin(a))));
    const thick = L_ ? 0.0065 : 0.0075;
    if (i === 0 || (L_ && i < 2)) { lay(min(y0, 1.47) - 0.012, -0.006); o.ao = 0.5; }
    else if (r === 0) stand(y0 - 0.003, 0.0005);
    else if (r === 1) stand(top - 0.003, off);
    else if (r === 2) stand(top + 0.001, off + thick * 0.5);
    else if (r === 3) stand(top - 0.007, off + thick);
    else if (r === 4) { const x = lerp(top, end, 0.55), g = new V(); stand(x, off + thick); g.copy(o.p); lay(x, thick * 0.9); if (hypot(o.p.x, o.p.z) < hypot(g.x, g.z)) o.p.copy(g); }
    else lay(end - (r === 6 ? -0.004 : 0), r === 6 ? -0.002 : thick * 0.8);
    if (i > 0) o.ao = r < 2 ? 0.55 : r === 6 ? 0.7 : 1;
    if (r > 4) o.n = faces(O, heavy, a, clamp(end, 1.30, 1.50), _n);
  } else if (kind === 'band') {
    // stands and stops: a kurta, a jacket with nothing to turn over
    const high = O.hem > 0.88 ? 0.024 : 0.030, y = min(y0 + 0.004, 1.500) - 0.004, priest = O.neck === N.shut, off = 0.004 + e * 0.12 + (priest ? 0.006 : 0), top = max(y + high, 1.494 + 0.026 * back) - (priest ? 0.009 * front : 0); // (a chin comes down on it)
    if (i === 0 && O.neck !== N.shut && !O.open) lay(y0 - 0.006, -0.004); else if (i === 0 && O.open) o.p.set(0, 1.485, -0.02);
    else if (r === 0) lay(y - 0.006, 0.001); else if (r < 4) stand(lerp(y, top, r / 3), off + (r === 3 ? 0.002 : 0.003)); else stand(top - (r - 3) * 0.012, off - 0.002);
    o.ao = r > 3 ? 0.5 : 1;
  } else if (kind === 'funnel') {
    const w = PI * q, th = 0.008 + e * 0.35, top = 1.532 - 0.014 * front;
    stand(lerp(1.470, top, sin(min(w, PI / 2)) ** 0.8) - (w > PI / 2 ? 0.03 * (1 - sin(w)) : 0), 0.010 + th * (1 + cos(w)) * 0.5 + 0.004 * sin(w));
    o.p.z += 0.006 * front; o.ao = lerp(1, 0.5, smooth(0.6, 1, q));
  } else {
    // a hood lying on the back: a roll that stands by the neck and falls outward, deepest behind
    const side = smooth(0.35, 1.15, A), bk = smooth(0.05, -0.80, cos(a)), low = smooth(0.0, -1.0, cos(a)) ** 1.6, reach = hypot(neckAt(O.frame, a, 1.49, _f).x, _f.z) + lerp(0.044, 0.112, bk), rim = lerp(y0 + 0.006, lerp(1.516, 1.524, bk), side), end = lerp(y0 - 0.020, max(lerp(1.478, 1.340, low), atR(O, heavy, a, reach) - 0.05 * low), side), fat = lerp(0.007, lerp(0.014, 0.042, bk), side), ru = (0.007 * folds((a / PI) * 4, q * 2.2, 8, 4) + 0.006 * sin(A * 6.3 + q * 2.5)) * bk;
    if (r === 0) { if (side < 0.3) lay(rim - 0.012, 0.001); else stand(rim - 0.034, 0.004); }
    else if (r < 3) { if (side < 0.3) lay(rim - (r - 1) * 0.004, r === 1 ? fat * 0.8 : fat * 1.2); else stand(rim + (r - 1) * 0.004, 0.006 + e * 0.3 + (r === 1 ? 0.15 : 0.62) * fat); }
    else if (r === CR) lay(end, -0.003);
    else {
      const u = (r - 3) / 2; lay(lerp(rim - 0.010, end + 0.012, 0.25 + u * 0.75), fat * [1, 1.1, 0.72][r - 3] + ru); _e.copy(o.p);
      // on broad shoulders it lies as near the neck as on others, and does not follow them out
      const R = hypot(o.p.x, o.p.z), most = reach + 0.010;
      if (R > most) { o.p.x *= most / R; o.p.z *= most / R; o.p.y = max(o.p.y, atR(O, heavy, a, most) + fat * [0.8, 0.8, 0.4][r - 3]); }
      if (side > 0.3) { const over = atR(O, heavy, a, min(R, most)) + fat * [1.3, 1.1, 0.5][r - 3] + 0.004; o.p.y = lerp(min(o.p.y, over), o.p.y, smooth(0.5, 1, bk)); }
    }
    // behind it is a pouch: narrow by the neck's sides, round below, fullest where it hangs lowest
    let lip = 1;
    if (r > 2 && A > 1.0) {
      const t = clamp((A - 1.0) / (PI - 1.0)) * PI / 2, sg = sign(a), u = [0.22, 0.55, 0.88, 1][r - 3], mix_ = smooth(1.0, 1.45, A), full = lerp(0.016, 0.046, sin(t)) * [1.50 - 1.1 * sin(t) ** 4, 0.75, 1.40, 0][r - 3];
      stand(rim + 0.004, 0.006 + e * 0.3 + 0.62 * fat); _g.copy(o.p);
      const x = lerp(abs(_g.x), 0.120 * cos(t) ** 0.86, u ** 0.9), y = lerp(_g.y, lerp(1.468, 1.318, sin(t) ** 1.1), u ** 1.15) + ru * u;
      onBack(O, heavy, x, y, _g2);
      const z = min(lerp(_g.z, _g2.z, smooth(0, 0.7, u)), _g2.z) - full - ru + (r === CR ? 0.004 : 0);
      if (mix_ < 1) { if (r === CR) lay(end, -0.003); else o.p.copy(_e); }
      _g.set(sg * x, max(y, atR(O, heavy, a, hypot(x, z) - full) + full * 0.6 - 0.02 * u - 0.4 * smooth(0.25, 0.7, sin(t))), z); if (mix_ >= 1) o.p.copy(_g); else o.p.lerp(_g, mix_);
      // its cloth is as wide and as long as it lies there, and is not drawn out from the neck
      o.u = lerp(o.u, sg * x, mix_); o.v = lerp(o.v, 0.03 + 0.21 * u * sin(t), mix_); lip = 1 - (r === 3 ? 0.5 * sin(t) ** 4 : r === 4 ? 0.30 * sin(t) : 0) * mix_; // (where one would look into it)
    }
    o.crease = 0.6; o.ao = r === 0 ? 0.4 : r === 1 ? 0.7 : r === CR ? lerp(0.6, 0.30, bk) : r === 5 ? 0.80 : lip;
  }
  // out on the shoulders it goes with the arms as much as what it lies on, or that would come through it
  { const arm = shared(o.p.x, o.p.y); o.s = { a: BONE.CHEST, b: o.p.x > 0 ? BONE.UPPER_L : BONE.UPPER_R, c: BONE.HEAD, wb: arm, wc: 0.42 * smooth(1.47, 1.54, o.p.y) * (1 - arm) }; }
  return true;
});

// ------------------------------------------------------------------------------------------------ trousers: each leg an outer half from the waist and an inner one from the crotch

const CROTCH = 0.832, PR = 28, OUT = 14, IN = 6, PY = [1.015, 0.985, 0.95, 0.915, 0.875, CROTCH, 0.80, 0.76, 0.71], PZ = [0.66, 0.61, 0.565, 0.53, 0.50, 0.47, 0.43, 0.38, 0.33, 0.285, 0.24, 0.20, 0.165, 0.135, 0.108, 0.082, 0.055];
const pantY = (r: number, end: number): number => (r < 6 || (r < PY.length && end < 0.4) ? max(PY[r], end) : end > 0.4 ? lerp(CROTCH, end, (r - 5) / (PR - 6)) : max(PZ[min(r - PY.length, 16)], end));
function pant(m: number, heavy: number, phi: number, r: number, side: number, o: Point, inner: boolean): boolean {
  const O = bottoms[m];
  if (!O.leg) return false;
  const [e0, e1, e2] = O.ease!, last = PR - 1, F = O.frame, sn = abs(sin(phi)) < 1e-6 ? 0 : sin(phi), c = cos(phi), bare = !e0 && !e1, y = pantY(min(r, last), O.leg) - (bare && r >= last ? 0.014 : 0);
  let room = y > 0.5 ? lerp(e1, e0, smooth(0.5, 0.8, y)) : lerp(e2, e1, smooth(O.leg, 0.5, y));
  if (O.cuff) room = lerp(e2, e1 * 0.9, smooth(O.leg + 0.02, O.leg + 0.11, y)) * (y < 0.5 ? 1 : 0) + (y < 0.5 ? 0 : room);
  // cloth falls from the seat, the thigh and the calf, and does not follow the hollow of the knee
  const loose = e2 > 0.008 && !O.cuff, cx = legX(y), full = bare ? 0 : 0.006 + e0 * 0.5;
  const skin = (q: number, h: number): number => leg(F, heavy, q, h);
  if (y >= CROTCH) {
    const R = trunk(F, heavy, phi, y) + full;
    o.p.set(inner ? 0 : sn * R, y, c * R);
  } else {
    let R = skin(phi, y);
    if (loose) {
      if (y < 0.40) R = lerp(R, max(R, skin(phi, 0.355)), smooth(0.355, 0.30, y) * 0.5);
      else if (y < 0.68) R = max(R, skin(phi, min(y + 0.06, 0.70)) - 0.008);
    }
    const more = y > 0.70 ? lerp(room, full, smooth(0.70, CROTCH, y)) : room, back = (q: number) => (q < 0 ? 1 - 0.15 * q : 1);
    R += more * back(c);
    // the thighs' insides lie against each other for a hand's breadth
    o.p.set(cx + sn * R, y, c * R);
    const j = inner ? smooth(0.70, CROTCH - 0.01, y) : 0; // drawn together toward the crotch
    if (j) o.p.lerp(_a.set(cx * c * c, y + 0.012 * (1 - abs(c)), c * (skin(c > 0 ? 0 : PI, y) + more * back(sign(c)))), j);
    o.p.x = max(o.p.x, 0.0003);
  }
  const Q = (phi / PI) * 3;
  let d = 0;
  if (!bare) {
    d += 0.0016 * folds(Q, y * 16, 6, 21 + side) * (bell(y, 0.49, 0.055) * (0.55 - 0.45 * c) + bell(y, 0.80, 0.05) * 0.8 * max(0, c));
    // the break over the shoe: cloth that has nowhere to go lies in rings
    if (O.stack) d += O.stack * (0.0045 + e2 * 0.12) * (0.55 * folds((Q * 2) / 3, y * 21 + 2 + 0.5 * c, 4, 31 + side) + 0.45 * sin(y * 150 + c * 1.5)) * smooth(0.22, 0.08, y) * smooth(O.leg - 0.004, O.leg + 0.02, y);
    if (O.cuff) d -= min(e2, 0.006) * smooth(O.leg + 0.035, O.leg + 0.028, y);
    d += e1 * 0.08 * folds(Q, y * 2.1, 6, 41 + side) * smooth(0.8, 0.6, y);
    if (e1 < 0.006) d *= 0.45;
    // it rests on the instep in front and hangs lower behind
    if (O.stack && e2 > 0.010) o.p.y += (0.014 * c + 0.002) * smooth(0.13, O.leg, y);
  }
  if (!bare) { o.fold = Fold.JEANS; o.deep = e1 < 0.006 ? 0.5 : 0.95; }
  o.loose = O.leg > 0.4 && y < 0.80 && !bare ? max(0, room * 1.1 - 0.006) : 0;
  if (r >= last) { d -= bare ? 0.0015 : 0.008; if (!bare) o.p.y += 0.012; } // the hem's inside
  const q = hypot(o.p.x - cx, o.p.z) || 1;
  o.p.x += ((o.p.x - cx) / q) * d; o.p.z += (o.p.z / q) * d;
  o.ao = (1 - (y >= CROTCH ? 0 : 0.5 * smooth(0.1, -0.8, sn) * smooth(0.55, 0.78, y))) * (r >= last ? (bare ? 1 : 0.4) : 1) * (1 - (bare ? 0 : 0.3) * smooth(0.16, 0.05, y)) * (1 - 0.2 * clamp(-d * 150));
  o.u = (phi + 4) * 0.075; o.v = y; o.crease = bare ? 0 : 0.10 + (O.stack ? 0.35 * O.stack * smooth(0.20, 0.09, y) : 0);
  if (y > 0.66) { const H = hipSkin(o.p.x, y, 0.035, 1); o.s = side > 0 ? H : { ...H, b: BONE.THIGH_R, c: BONE.THIGH_L }; } else o.s = legSkin(y, side);
  return true;
}
/** rows of the outer side of a leg */
export const LEG_ROWS = PR;
grid(Part.PANTS, Set.BOTTOM, OUT, PR, (m, h, c, r, sd, o) => pant(m, h, (c / OUT) * PI, r, sd, o, false), { cols: [0, 3, 5, 7, 9, 11, 14], rows: [2, 5, 7, 9, 13, 16, 20, 26] }, { cols: [0, 7, 14], rows: [2, 6, 13, 26] }, { mirror: true });
grid(Part.PANTS, Set.BOTTOM, IN, PR - 5, (m, h, c, r, sd, o) => pant(m, h, PI + (c / IN) * PI, r + 5, sd, o, true), { cols: [0, 3, 6], rows: [0, 2, 4, 8, 11, 15, 21] }, { cols: [0, 6], rows: [1, 8, 21] }, { mirror: true });

// --------------------------------------------- skirts, and all that is wound round the hips

const KC = 32, KR = 20;
grid(Part.SKIRT, Set.BOTTOM, KC, KR, (m, heavy, c, r, _s, o) => {
  const S = bottoms[m].skirt;
  o.n = null;
  if (!S) return false;
  const a = round(c, KC), top = S.top ?? 1.02, last = KR - 1, y = r > last ? S.hem + 0.045 : r === 0 ? top : heights(top, S.hem, last)[r - 1], sn = sin(a), co = cos(a), low = smooth(top - 0.02, S.hem, y), sh = S.shape;
  lies(S, heavy, a, y, o.p);
  const R = hypot(o.p.x, o.p.z), fl = S.flare ?? 0;
  let d = 0;
  if (sh === 'knife') d += 0.006 * smooth(top, top - 0.25, y) * noise((a / PI) * 8, y, 16, 3);
  else if (sh === 'tube') d += 0.004 * folds((a / PI) * 3, y * 9, 6, 13) * smooth(0.95, 0.8, y);
  else if (sh === 'sari') {
    // the pleats tucked in at the navel fan out a little to the feet
    const p = lobe(a, 0.06, lerp(0.16, 0.42, low));
    d += p * (0.012 + 0.030 * low + 0.007 * cos((a - 0.06) * lerp(60, 32, low)) * 1) + 0.010 * low * tubes(a, y, 8, 3) * (1 - p);
  } else if (sh === 'fold') {
    // one end laid over the other in front, or knotted
    const f = lobe(a, S.frame === 'm' ? 0 : 0.42, 0.16);
    d += 0.012 * f * (S.frame === 'm' ? smooth(0.86, 0.78, y) : smooth(top, top - 0.05, y)) + 0.008 * low * tubes(a, y, 7, 4) * S.pleat;
  } else d += S.pleat * (0.7 + fl * 5) * swell(Fold.SKIRT, a, (top - y) / (top - S.hem));
  o.fold = fl > 0.1 ? Fold.WIDE : Fold.SKIRT; o.deep = sh === 'knife' ? 0.2 : sh === 'tube' ? 0.15 : sh === 'fold' ? 0.6 : sh === 'sari' ? 0.7 : clamp(0.35 + 0.5 * S.pleat, 0, 1.1);
  if (r > last) d -= 0.02;
  o.p.x += (o.p.x / R) * d; o.p.z += (o.p.z / R) * d;
  if (sh === 'fold') o.p.y += 0.03 * low ** 6 * smooth(0.1, -0.5, sn * co) * (r > last ? 0 : 1);
  o.ao = (r > last ? 0.35 : 1) * (0.84 + 0.16 * clamp(d * 50 + 0.5)); o.u = a * 0.16754 * (fl > 0.1 ? 2 : 1); o.v = y; o.crease = 0.10;
  o.loose = off(S, heavy, o.p);
  o.s = y > 1.02 ? trunkSkin(o.p.x, y, 0.5) : hipSkin(o.p.x, y, lerp(0.12, 0.05, smooth(0.9, 0.62, y)), 1);
  return true;
}, { cols: [0, 3, 6, 9, 12, 14, 16, 18, 20, 23, 26, 29, 32], rows: [0, 4, 8, 12, 15, 19] }, { cols: [0, 8, 16, 24, 32], rows: [0, 9, 19] });

grid(Part.LEG, Set.BOTTOM, 12, 14, (m, heavy, c, r, sd, o) => {
  const O = bottoms[m];
  if (!O.bare) return false;
  const top = O.leg ? min(O.leg + (O.ease![1] ? 0.10 : 0.010), 0.80) : 0.80, a = round(c, 12), y = lerp(top, 0.070, r / 14), R = leg(O.frame, heavy, a, y) * (r === 14 ? 0.80 : 1); // inside the foot
  o.p.set(legX(y) + sin(a) * R, y, cos(a) * R);
  o.ao = (1 - (O.ease?.[1] ? 0.6 * smooth(top - 0.12, top, y) : 0)) * (1 - 0.5 * smooth(0.1, -0.8, sin(a)) * smooth(0.55, 0.78, y)); o.u = a * 0.05; o.v = y; o.crease = 0;
  if (y > 0.60 && !(O.leg && !O.ease![1])) { const H = hipSkin(o.p.x, max(y, 0.66), 0.035, 1), k = smooth(0.60, 0.70, y), T = sd > 0 ? BONE.THIGH_L : BONE.THIGH_R; o.s = { a: H.a, b: T, c: sd > 0 ? BONE.THIGH_R : BONE.THIGH_L, wb: lerp(1, H.wb, k), wc: H.wc * k }; } else o.s = legSkin(y, sd);
  return true;
}, { cols: [0, 2, 4, 6, 8, 10, 12], rows: [0, 4, 6, 9, 14] }, { cols: [0, 4, 8, 12], rows: [0, 6, 14] }, { mirror: true });

// ------------------------------------------------------------------------------------------------ cloth laid over it all

type P3 = [a: number, y: number, out: number];
interface Drape {
  frame: Frame;
  /** a strip of cloth: its two edges, as angle, height and how far off the body, from one end to the other */
  strip?: [P3[], P3[]];
  /** or something with a hole for the head: half width by height, how far off the chest, and where its edge is, by angle */
  round?: { wide: number[][]; off: number; hem: (a: number) => number; open?: number; arm: number };
  /** or as it fell on somebody who sits: the name of a robe in robes.bin, how long it is before, and how much less at the sides */
  laid?: { name: string; long: number; side: number };
  /** or a second garment without sleeves */
  over?: Top;
  /** how it hangs in folds along its length */
  fold: number; many?: number;
}
const flip = (l: P3[]): P3[] => l.map(([a, y, o]) => [-a, y, o] as P3);
/** a strip that goes over both shoulders is given for the left one, from the middle of the front */
const both = (l: P3[]): P3[] => [...flip([...l]).reverse(), ...l.slice(1)];
const CAPE = [[1.52, 0.070], [1.495, 0.112], [1.470, 0.165], [1.44, 0.210], [1.39, 0.243], [1.30, 0.258], [1.15, 0.268], [1.0, 0.274], [0.6, 0.280]];
export const DRAPES: Record<string, Drape> = {
  none: { frame: 'm', fold: 0 },
  // a sari's end: from the right hip across to the left shoulder, and down the back
  pallu: { frame: 'f', fold: 0.8, many: 5, strip: [
    [[-2.9, 1.01, 0.004], [-1.9, 1.10, 0.010], [-1.35, 1.165, 0.012], [-0.85, 1.235, 0.010], [-0.42, 1.345, 0.008], [0.02, 1.425, 0.008], [0.62, 1.478, 0.008], [1.25, 1.503, 0.008], [1.95, 1.495, 0.010], [2.62, 1.43, 0.012], [2.98, 1.30, 0.014], [3.05, 1.10, 0.022], [3.06, 0.90, 0.030], [3.05, 0.66, 0.034]],
    [[-2.9, 0.975, 0.004], [-1.9, 0.975, 0.010], [-1.35, 0.985, 0.012], [-0.85, 1.01, 0.012], [-0.35, 1.075, 0.012], [0.15, 1.185, 0.012], [0.66, 1.315, 0.010], [1.18, 1.440, 0.010], [1.72, 1.462, 0.012], [2.06, 1.36, 0.014], [2.20, 1.24, 0.016], [2.22, 1.06, 0.026], [2.20, 0.86, 0.034], [2.22, 0.62, 0.038]]] },
  /** the same with its end drawn over the head: it is lost under the veil */
  palluUp: { frame: 'f', fold: 0.8, many: 5, strip: [
    [[-2.9, 1.01, 0.004], [-1.9, 1.10, 0.010], [-1.35, 1.165, 0.012], [-0.85, 1.235, 0.010], [-0.42, 1.345, 0.008], [0.02, 1.425, 0.008], [0.62, 1.478, 0.006], [1.25, 1.500, 0.004], [1.95, 1.480, 0.004]],
    [[-2.9, 0.975, 0.004], [-1.9, 0.975, 0.010], [-1.35, 0.985, 0.012], [-0.85, 1.01, 0.012], [-0.35, 1.075, 0.012], [0.15, 1.185, 0.012], [0.66, 1.315, 0.010], [1.18, 1.440, 0.008], [1.80, 1.440, 0.004]]] },
  // laid across the chest with both ends behind
  dupatta: { frame: 'f', fold: 0.9, many: 5, strip: [
    both([[0, 1.392, 0.008], [0.45, 1.418, 0.008], [0.85, 1.462, 0.008], [1.25, 1.500, 0.008], [1.8, 1.500, 0.010], [2.35, 1.448, 0.012], [2.62, 1.33, 0.014], [2.72, 1.15, 0.020], [2.75, 0.94, 0.030], [2.75, 0.72, 0.034]]),
    both([[0, 1.255, 0.012], [0.42, 1.285, 0.012], [0.85, 1.365, 0.012], [1.25, 1.445, 0.012], [1.72, 1.450, 0.012], [2.02, 1.36, 0.014], [2.12, 1.25, 0.016], [2.12, 1.08, 0.024], [2.12, 0.88, 0.034], [2.12, 0.66, 0.040]])] },
  // over one shoulder, hanging before and behind
  sash: { frame: 'm', fold: 1, many: 4, strip: [
    [[0.42, 0.76, 0.030], [0.40, 0.95, 0.024], [0.38, 1.12, 0.018], [0.38, 1.28, 0.014], [0.55, 1.42, 0.012], [1.05, 1.497, 0.010], [1.9, 1.497, 0.012], [2.55, 1.42, 0.014], [2.72, 1.28, 0.016], [2.74, 1.10, 0.022], [2.72, 0.92, 0.030], [2.72, 0.74, 0.034]],
    [[0.98, 0.72, 0.034], [0.96, 0.93, 0.028], [0.94, 1.10, 0.020], [0.92, 1.26, 0.014], [0.98, 1.39, 0.014], [1.25, 1.448, 0.014], [1.72, 1.450, 0.014], [2.12, 1.38, 0.014], [2.18, 1.26, 0.016], [2.18, 1.08, 0.022], [2.16, 0.90, 0.032], [2.16, 0.70, 0.036]]] },
  // a scarf: once round the neck and an end down the front
  scarf: { frame: 'm', fold: 1, many: 3, strip: [
    [[0.05, 1.18, 0.018], [0.08, 1.26, 0.020], [0.14, 1.35, 0.024], [0.20, 1.44, 0.034], [0.7, 1.515, 0.040], [1.6, 1.545, 0.030], [2.4, 1.552, 0.026], [3.14, 1.552, 0.026], [3.9, 1.552, 0.026], [4.7, 1.545, 0.030], [5.5, 1.515, 0.040], [6.28, 1.485, 0.044], [6.7, 1.49, 0.034], [7.2, 1.50, 0.014]],
    [[0.42, 1.17, 0.018], [0.46, 1.25, 0.020], [0.50, 1.335, 0.022], [0.55, 1.405, 0.024], [0.9, 1.452, 0.024], [1.6, 1.482, 0.024], [2.4, 1.468, 0.026], [3.14, 1.462, 0.028], [3.9, 1.468, 0.026], [4.7, 1.482, 0.024], [5.4, 1.440, 0.026], [6.1, 1.405, 0.032], [6.7, 1.42, 0.028], [7.2, 1.45, 0.010]]] },
  shawl: { frame: 'f', fold: 1.1, round: { wide: CAPE, off: 0.022, hem: (a) => 1.05 + 0.05 * abs(sin(a)) - 0.12 * max(0, -cos(a)), open: 0.075, arm: 0.75 } }, blanket: { frame: 'm', fold: 1.3, round: { wide: CAPE.map(([y, w]) => [y, w + (y < 1.45 ? 0.006 : 0)]), off: 0.028, hem: (a) => 0.72 + 0.04 * abs(sin(a)), open: 0.05, arm: 0.8 } },
  poncho: { frame: 'm', fold: 0.8, round: { wide: CAPE, off: 0.026, hem: (a) => 0.80 + 0.17 * abs(sin(a)) ** 1.5, arm: 0.8 } },
  // as wide as both arms, its sides open below the hands, the width lying in deep folds
  agbada: { frame: 'm', fold: 2.4, many: 14, round: { wide: [[1.52, 0.072], [1.495, 0.118], [1.475, 0.170], [1.45, 0.218], [1.40, 0.250], [1.30, 0.274], [1.15, 0.306], [1.0, 0.336], [0.85, 0.356], [0.6, 0.345], [0.3, 0.325]], off: 0.044, hem: (a) => lerp(0.34, 0.83, smooth(0.70, 0.99, abs(sin(a)))), arm: 0.62 } },
  // what a priest wears over his alb at Mass: a wide oval with a hole for the head, to the wrists at the sides and below the knees before and behind
  chasuble: { frame: 'm', fold: 1.5, many: 9, round: { wide: [[1.52, 0.070], [1.495, 0.114], [1.475, 0.166], [1.45, 0.212], [1.40, 0.244], [1.30, 0.264], [1.15, 0.284], [1.0, 0.300], [0.85, 0.312], [0.6, 0.310], [0.3, 0.300]], off: 0.038, hem: (a) => lerp(0.40, 0.80, smooth(0.45, 1, abs(sin(a)))), arm: 0.70 } },
  // worn over a cassock in choir: white, thin, to the thighs, with wide sleeves
  surplice: { frame: 'm', fold: 1.7, many: 13, round: { wide: [[1.52, 0.074], [1.495, 0.116], [1.475, 0.164], [1.45, 0.208], [1.40, 0.236], [1.30, 0.250], [1.15, 0.262], [1.0, 0.270], [0.6, 0.280]], off: 0.034, hem: () => 0.735, arm: 0.62 } },
  // `2` and `3` are other falls of the same cloth, so that neighbours differ
  ...Object.fromEntries(LAYINGS.flatMap((how): [string, Drape][] => [...['', '2'].map((n): [string, Drape] => [`chasuble${how}${n}`, { frame: 'm', fold: 0, laid: { name: `chasuble${n}-sit${how}`, long: 1.24, side: 0.60 } }]), [`surplice${how}`, { frame: 'm', fold: 0, laid: { name: `surplice-sit${how}`, long: 0.92, side: 0.34 } }]])),
  waistcoat: { frame: 'm', fold: 0.2, over: t('m', 0.026, 0.66, 0.905, 0, [0, 0], 'none', 'vee', 0, 0.2, { open: [[1.50, 0.060], [1.42, 0.058], [1.30, 0.030], [1.22, 0.006], [1.0, 0.006], [0.9, 0.030]] }) }, vest: { frame: 'm', fold: 0.3, over: t('m', 0.034, 0.88, 0.850, 0, [0, 0], 'none', 'vee', 0, 0.3, { open: [[1.50, 0.060], [1.30, 0.012], [0.85, 0.014]] }) }, vestF: { frame: 'f', fold: 0.3, over: t('f', 0.032, 0.84, 0.850, 0, [0, 0], 'none', 'vee', 0, 0.3, { open: [[1.50, 0.060], [1.30, 0.012], [0.85, 0.014]] }) },
  gilet: { frame: 'm', fold: 0, over: t('m', 0.044, 0.84, 0.885, 0, [0, 0], 'none', 'band', 0, 0, { quilt: 0.012, open: gap(0.045, 0.05, 0.07, 0.88) }) },
  apron: { frame: 'f', fold: 0.5, many: 5, strip: [[[-1.05, 1.06, 0.010], [-1.0, 0.98, 0.014], [-0.98, 0.9, 0.022], [-0.95, 0.8, 0.030], [-0.93, 0.7, 0.036], [-0.92, 0.6, 0.042], [-0.9, 0.52, 0.046]], [[1.05, 1.06, 0.010], [1.0, 0.98, 0.014], [0.98, 0.9, 0.022], [0.95, 0.8, 0.030], [0.93, 0.7, 0.036], [0.92, 0.6, 0.042], [0.9, 0.52, 0.046]]] },
  // carried on the back in a square of cloth knotted in front
  bundle: { frame: 'f', fold: 0.6, many: 4, strip: [
    [[0.10, 1.375, 0.022], [0.45, 1.43, 0.012], [0.95, 1.488, 0.010], [1.5, 1.51, 0.010], [2.2, 1.50, 0.030], [2.75, 1.485, 0.085], [3.14, 1.475, 0.105], [3.53, 1.485, 0.085], [4.08, 1.50, 0.030], [4.78, 1.51, 0.010], [5.33, 1.488, 0.010], [5.83, 1.43, 0.012], [6.18, 1.375, 0.022]],
    [[0.06, 1.335, 0.022], [0.50, 1.355, 0.012], [1.05, 1.385, 0.012], [1.55, 1.36, 0.030], [2.2, 1.17, 0.060], [2.75, 1.045, 0.120], [3.14, 1.01, 0.140], [3.53, 1.045, 0.120], [4.08, 1.17, 0.060], [4.73, 1.36, 0.030], [5.23, 1.385, 0.012], [5.78, 1.355, 0.012], [6.22, 1.335, 0.022]]] },
};
export const DRAPE_NAMES = Object.keys(DRAPES);
const drapes = Object.values(DRAPES);
export const NOMINAL: Record<Frame, Hang> = { m: { frame: 'm', ease: 0.012, fall: 0.75, hem: 0.5 }, f: { frame: 'f', ease: 0.012, fall: 0.68, hem: 0.5, flare: 0.02 }, c: { frame: 'c', ease: 0.012, fall: 0.8, hem: 0.5 } };

/** A place on an edge's way, t from 0 to 1. */
function onWay(l: P3[], t_: number, o: number[]): number[] {
  const u = clamp(t_) * (l.length - 1), i = min(Math.floor(u), l.length - 2), k = u - i, a = l[max(i - 1, 0)], p = l[i], q = l[i + 1], d = l[min(i + 2, l.length - 1)], k2 = k * k, k3 = k2 * k;
  for (let c = 0; c < 3; c++) o[c] = 0.5 * (2 * p[c] + (q[c] - a[c]) * k + (2 * a[c] - 5 * p[c] + 4 * q[c] - d[c]) * k2 + (3 * p[c] - a[c] - 3 * q[c] + d[c]) * k3);
  return o;
}
const DC = 48, DR = 30, e0 = [0, 0, 0], e1 = [0, 0, 0];
function onStrip(D: Drape, heavy: number, u: number, v: number, o: THREE.Vector3): THREE.Vector3 {
  onWay(D.strip![0], v, e0); onWay(D.strip![1], v, e1);
  const a = lerp(e0[0], e1[0], u);
  let y = lerp(e0[1], e1[1], u) + 0.006 * sin(PI * u);
  // round a neck it stays by the neck, a soft roll that rests on the shoulders
  const wound = D === DRAPES.scarf ? smooth(0.30, 0.85, abs(Math.atan2(sin(a), cos(a)))) * smooth(1.36, 1.44, y) : 0, roll = lerp(0.074, 0.104, u) + 0.013 * sin(PI * u);
  if (wound) y = lerp(y, max(y, atR(NOMINAL[D.frame], heavy, a, roll) + 0.006), wound);
  const out = lerp(e0[2], e1[2], u) + D.fold * 0.0045 * cos(u * PI * 2 * (D.many ?? 4)) * (0.6 + 0.4 * sin(v * 9 + u * 3));
  lies(NOMINAL[D.frame], heavy, a, y, o);
  const R = hypot(o.x, o.z), k = lerp(R + out, min(R + out, roll + out * 0.3), wound) / R;
  o.x *= k; o.z *= k; o.y += out * smooth(1.40, 1.50, y);
  return o;
}
/** A robe that lies as it fell on somebody who sits. It is painted by where each point is on the cloth itself, spread out flat: `flat` says so by angle and by how far down. */
function laid(name: string, gown: boolean, heavy: number, c: number, r: number, o: Point, flat: (a: number, v: number) => [x: number, y: number]): boolean {
  // a name that ends in W is one of the others in a mirror
  const w = name.endsWith('W') ? -1 : 1, base = w < 0 ? name.slice(0, -1) : name, R = robe(base) ?? robe(base.replace(/\d/, ''));
  if (!R) return false;
  // after the hem comes one row more, turned in, which gives the edge its thickness
  const hem = R.rows - 1, row = min(r, hem), v = row / hem, a0 = (c / (R.cols - 1) - 0.5) * 2 * PI, a = gown ? a0 : a0 + 0.08 * sin(2 * a0), k = (row * R.cols + (w < 0 ? R.cols - 1 - c : c)) * 8, t = R.t;
  // (a gown keeps a little back where a robe lies over it)
  const big = heavy * smooth(0, 0.3, v) * (gown ? 0.004 : lerp(0.032, 0.012, smooth(0.30, 0.55, v))) + (gown ? -0.006 * smooth(0.62, 0.50, v) : 0.005 * smooth(0.22, 0.35, v)), e = k / 8 * 3;
  _n.set(w * t[k + 3], t[k + 4], t[k + 5]);
  o.p.set(w * t[k], t[k + 1], t[k + 2]).addScaledVector(_n, r > hem ? -0.002 : 0);
  o.p.x += w * R.out[e] * big; o.p.y += R.out[e + 1] * big; o.p.z += R.out[e + 2] * big;
  o.n = _n; o.ao = (0.45 + 0.55 * t[k + 7] ** 1.6);
  [o.u, o.v] = flat(a, v); o.crease = LAID + cos(a) * 0.4;
  o.s = { a: BONE.PELVIS, b: BONE.CHEST, c: BONE.PELVIS, wb: t[k + 6], wc: 0 };
  return true;
}
/** What lies as cloth, by its number in the set. */
export const isLaid = (set: Set, m: number): boolean => !!(set === Set.DRAPE ? drapes[m]?.laid : set === Set.BOTTOM ? bottoms[m]?.laid : undefined);
// (as many points as LAID in viewer/tools/robes.py, and the row that is turned in)
grid(Part.DRAPE, Set.DRAPE, 160, 52, (m, heavy, c, r, _s, o) => {
  const D = drapes[m].laid;
  o.loose = 0;
  return !!D && laid(D.name, false, heavy, c, r, o, (a, v) => { const d = v ** 1.15 * (D.long - D.side * smooth(0.12, 0.92, abs(sin(a)))); return [(0.092 + d) * sin(a), 1.50 - d * abs(cos(a))]; });
}, { cols: every(4, 160), rows: every(3, 51) }, { cols: every(20, 160), rows: [0, 10, 20, 30, 40, 51] }, { apart: true });
grid(Part.SKIRT, Set.BOTTOM, 96, 28, (m, heavy, c, r, _s, o) => {
  const W = bottoms[m].laid;
  o.loose = 0;
  return !!W && laid(W, true, heavy, c, r, o, (a, v) => [a * lerp(0.17, 0.28, v), lerp(1.02, 0.015, v)]);
}, { cols: every(8, 96), rows: every(5, 27) }, { cols: every(24, 96), rows: [0, 14, 27] }, { apart: true });

grid(Part.DRAPE, Set.DRAPE, DC, DR, (m, heavy, c, r, _s, o) => {
  const D = drapes[m];
  o.n = null; o.loose = 0; o.crease = 0.3;
  if (D.strip) {
    // out along one face and back along the other
    const n = DC / 2, back = c > n, u = back ? 2 - c / n : c / n, v = r / DR, k = 0.02;
    onStrip(D, heavy, u, v, o.p);
    onStrip(D, heavy, min(u + k, 1), v, _a).sub(onStrip(D, heavy, max(u - k, 0), v, _b)); onStrip(D, heavy, u, min(v + k, 1), _c).sub(onStrip(D, heavy, u, max(v - k, 0), _d));
    _e.crossVectors(_a, _c).normalize(); if (_e.x * o.p.x + _e.z * o.p.z + _e.y * (o.p.y - 1.25) * 0.4 < 0) _e.negate();
    const edge = c === 0 || c === n || c === DC;
    if (!edge) o.p.addScaledVector(_e, back ? -0.0035 : 0.0015);
    _n.copy(_e).multiplyScalar(back ? -1 : 1); o.n = _n;
    const len = D.strip[0].length * 0.1;
    o.u = u * 0.5; o.v = v * len; o.ao = back ? 0.5 : 0.9 + 0.1 * cos(u * PI * 2 * (D.many ?? 4));
    o.s = trunkSkin(o.p.x, o.p.y, 0.5);
    if (o.p.y > 1.17) o.s.wb *= 1.3;
    if (o.p.y > 1.495) o.s.wc = min(o.s.wc, 0.3);
    if (D === DRAPES.scarf && o.p.y > 1.45) o.s = { a: BONE.CHEST, b: BONE.HEAD, c: BONE.CHEST, wb: 0.4 * smooth(1.45, 1.55, o.p.y), wc: 0 };
    if (D === DRAPES.pallu || D === DRAPES.dupatta || D === DRAPES.apron) o.loose = 0.5 * max(0, hypot(o.p.x, o.p.z) - 0.10) * smooth(0.95, 0.85, o.p.y);
    return true;
  }
  if (D.over) {
    const O = D.over, i = abs(c - DC / 2), sd = sign(c - DC / 2) || 1, last = DR - 2, rr = min(r, last), under = max(0, r - last), y = rr < 7 ? lerp(1.506, 1.34, rr / 6) : lerp(1.34, O.hem, (rr - 6) / (last - 6)), e = atX(O, heavy, gapAt(O, y), y), a = sd * (i < 1 ? 0 : e + (PI - e) * ((i - 1) / (DC / 2 - 1)));
    lies(O, heavy, a, y, o.p);
    // open where the arms come through
    if (y > WAIST) o.loose = round_(O, heavy, a, y);
    if (o.loose < 1.45) overShoulder(O.frame, heavy, 0.022, o.p);
    if (O.quilt) { const R = hypot(o.p.x, o.p.z), q = 1 + (O.quilt * (abs(sin((y * PI) / 0.075)) ** 0.5 - 0.6)) / R; o.p.x *= q; o.p.z *= q; }
    // nothing across the gap: the middle hides inside
    if (i < 1) o.p.z -= 0.06;
    if (under) { const R = hypot(o.p.x, o.p.z), q = 1 - (under === 1 ? 0.008 : 0.03) / R; o.p.x *= q; o.p.z *= q; o.p.y += under === 1 ? 0.001 : 0.04; }
    o.u = a * 0.16754 + (i < 1 ? 999 : 0); o.v = y; o.ao = (1 - 0.35 * smooth(0.8, 0.98, abs(sin(a))) * bell(y, 1.31, 0.10)) * (under || i < 1 ? 0.4 : 1);
    o.s = trunkSkin(o.p.x, y, O.hem);
    return true;
  }
  if (D.round) {
    const O = D.round, i = abs(c - DC / 2), sd = sign(c - DC / 2) || 1, last = DR - 1, rr = min(r, last), under = r > last, sweep = (i / (DC / 2)) ** 1.05;
    let a = sweep * PI; const gapA = O.open ? 0.30 : 0; if (O.open) a = i < 1 ? 0 : gapA + (PI - gapA) * ((i - 1) / (DC / 2 - 1));
    const hem = O.hem(a), f = rr / last, y = lerp(1.518, hem, f ** 1.25), sn = sin(a), co = cos(a), W = along(O.wide, y)[1] + heavy * 0.03, bx = wide(NOMINAL[D.frame], heavy, PI / 2, y), rf = wide(NOMINAL[D.frame], heavy, 0, y), rb = wide(NOMINAL[D.frame], heavy, PI, y);
    // over the shoulders, then straight down off the arms, front and back
    const low = smooth(1.47, 1.30, y), z = (co >= 0 ? rf + 0.012 * low : rb + 0.012 * low) + O.off * smooth(1.52, 1.40, y), e = 2 / lerp(2, 2.2, low);
    o.p.set(sd * pw(sn, e) * max(W, bx + 0.01), y, pw(co, e) * z);
    const R = hypot(o.p.x, o.p.z), amp = D.fold * 0.011 * smooth(1.47, 1.22, y) * lerp(1, 1.6, smooth(1.1, 0.5, y)), d = amp * 0.4 * max(tubes(sd * a, y, D.many ?? 11, 8), -0.25) + (D.fold > 1 ? 1.5 : 0.5) * swell(Fold.ROBE, sd * a, (1.36 - y) / 1.28) * smooth(1.44, 1.30, y) - (under ? 0.012 : 0);
    o.fold = Fold.ROBE; o.deep = D.fold > 1 ? 1 : 0.5;
    o.p.x += (o.p.x / R) * d; o.p.z += (o.p.z / R) * d; if (under) o.p.y += 0.03;
    if (O.open && i < 1) { o.p.z -= 0.07; }
    o.u = sd * a * 0.22 + (O.open && i < 1 ? 999 : 0); o.v = y; o.ao = (under || (O.open && i < 1) ? 0.4 : 1) * (0.86 + 0.14 * clamp(0.5 + d * 40));
    const arm = O.arm * smooth(0.13, 0.25, abs(o.p.x)) * smooth(1.47, 1.36, y), T = trunkSkin(o.p.x, y, 0.5);
    // what is out beside the legs stays by the hips when they go forward
    if (y <= 0.985) { const by = 1 - 0.92 * smooth(0.19, 0.28, abs(o.p.x)); T.wb *= by; T.wc *= by; }
    // over the lap of who sits it comes to rest, and hangs down from the knees
    o.loose = min(off(NOMINAL[D.frame], heavy, o.p), 0.16);
    o.s = arm > 0.02 && y > 0.985 ? { a: y > 1.1 ? BONE.CHEST : BONE.PELVIS, b: o.p.x > 0 ? BONE.UPPER_L : BONE.UPPER_R, c: BONE.CHEST, wb: arm, wc: y > 1.1 ? 0 : (1 - arm) * 0.5 } : T;
    return true;
  }
  return false;
}, { cols: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48], rows: [0, 5, 10, 15, 20, 25, 29] }, { cols: [0, 9, 17, 24, 31, 39, 48], rows: [0, 8, 15, 22, 29] });

/** The garments' tables of falls are only for building. */
export const doneHanging = (): void => { hung.clear(); rowsOf.clear(); };
