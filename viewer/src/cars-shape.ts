// The kinds of car as numbers: design tables and the curves worked out of them, for the lofts (cars-body.ts) and for what is
// painted over them (cars-paint.ts), which a worker does without three (aside-jobs.ts).
//
// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// (js/cars.js, js/vehicles.js, js/bus.js). The shapes are unbranded.

export type P2 = [number, number];
type Curve = P2[];
export type Tip = Record<'halfWidth' | 'edge' | 'crown' | 'sill' | 'shoulder', [number, number, number]>;
interface Lamp { inner: [number, number, number]; outer: [number, number, number]; round: number }

/** Curves are [z, value] with z forward; nose and tail entries are [length, value at the tip, exponent] of a rounding. */
export interface Spec {
  name: string;
  zFront: number; zRear: number;
  wheelRadius: number; wheelZ: number; wheelX: number; rearWheelZ?: number;
  archGap: number; archPower?: number; archFlare: number; tuck: number;
  lowerRound?: number; upperRound?: number; upperSamples?: number[]; step?: number;
  halfWidth: Curve; sill: Curve; shoulder: Curve; edge: Curve; crown: Curve; tumble: Curve;
  nose: Tip; tail: Tip;
  noseRake: { length: number; y: Curve; plan: number }; tailRake: { length: number; y: Curve; plan: number };
  cabin?: {
    cowl: number; roofFront: number; roofRear: number; deck: number; roofY: Curve; rail: P2;
    inset: number; bulge: number; roofEdge: number; roofCrown: number; roofRound: number; pillars: number[]; glassEnd: number;
  };
  cargo?: { rise: Curve; roofEdge: number; roofRound: number; bumper: [number, number, number] };
  doors: number[]; handles: number[];
  // outlines are the right half, [|x|, y], anticlockwise; lamps are [u, bottom, top] at their inner and outer ends, u being
  // |x| across the face carried on round the corner along the side
  front: {
    lamp: Lamp & { drl: 'none' | 'top' | 'hook' | 'under' | 'clamp'; projectors: number[] };
    hood: number; grille?: { outline: P2[]; mesh: 'bars' | 'comb'; frame: number; bars?: number[] };
    intake?: P2[]; fogs?: [number, number, number, number]; skid?: P2[]; bumper?: P2; lip?: number;
  };
  rear: {
    lamp: Lamp & { led: 'c' | 'loop' | 'stack' | 'blade' }; lid: P2; pocket?: boolean;
    crease?: number; reflector?: [number, number, number, number]; diffuser?: number; exhaust?: P2; skid?: P2[]; bumper?: P2; handle?: number;
    barn?: number;
  };
  plates: P2; chrome?: boolean; cladding?: number; sign?: boolean; rails?: boolean; rearWiper?: boolean; bed?: boolean; tinted?: boolean;
  sliding?: [number, number, number];
  mirror?: [number, number, number];
  /** seat backs, front row first; a wall behind the front seats */
  seats: number[]; bulkhead?: number;
  /** a bus: glass all round in one loft */
  bus?: { glass: P2; doors: P2[] };
}

const sedan: Spec = {
  name: 'sedan',
  zFront: 2.3, zRear: -2.36, wheelRadius: 0.34, wheelZ: 1.41, wheelX: 0.81, archGap: 0.036, archFlare: 0.022, tuck: 0.07,
  halfWidth: [[2.3, 0.9], [1.4, 0.918], [0, 0.926], [-1.4, 0.922], [-2.36, 0.908]],
  sill: [[2.3, 0.245], [1.2, 0.225], [-1.2, 0.225], [-2.36, 0.27]],
  shoulder: [[2.3, 0.68], [1.75, 0.76], [1.4, 0.772], [0, 0.782], [-1.4, 0.795], [-2.36, 0.77]],
  edge: [[2.14, 0.79], [1.6, 0.858], [0.86, 0.945], [0.3, 0.97], [-0.4, 0.985], [-1.2, 1.0], [-1.6, 1.0], [-1.95, 0.985], [-2.2, 0.965]],
  crown: [[2.14, 0.045], [0.95, 0.038], [0.72, 0.004], [-1.72, 0.004], [-1.96, 0.018], [-2.36, 0.014]],
  tumble: [[2.3, 0.12], [0.9, 0.1], [-1.6, 0.1], [-2.36, 0.115]],
  nose: { halfWidth: [0.36, 0.66, 2.7], edge: [0.17, 0.70, 2.4], crown: [0.17, 0.012, 2], sill: [0.16, 0.29, 2], shoulder: [0.24, 0.6, 2.6] },
  tail: { halfWidth: [0.32, 0.71, 2.8], edge: [0.1, 0.93, 3], crown: [0.1, 0.008, 2], sill: [0.16, 0.35, 2], shoulder: [0.22, 0.7, 2.6] },
  noseRake: { length: 0.6, y: [[0.25, 0.05], [0.36, 0], [0.54, 0.004], [0.66, 0.045], [0.76, 0.12], [0.86, 0.18]], plan: 0.1 },
  tailRake: { length: 0.42, y: [[0.27, 0.085], [0.44, 0], [0.56, 0], [0.62, 0.014], [0.78, 0.022], [0.96, 0.01]], plan: 0.075 },
  cabin: {
    cowl: 0.88, roofFront: -0.06, roofRear: -1.08, deck: -1.98, roofY: [[-0.06, 1.405], [-0.5, 1.44], [-1.08, 1.405]], rail: [0.605, 0.58],
    inset: 0.03, bulge: 0.014, roofEdge: 0.055, roofCrown: 0.038, roofRound: 3.4, pillars: [-0.36], glassEnd: -1.58,
  },
  doors: [0.84, -0.36, -1.02], handles: [-0.2, -0.9],
  front: {
    lamp: { inner: [0.44, 0.622, 0.698], outer: [1.02, 0.652, 0.748], round: 0.024, drl: 'hook', projectors: [0.3, 0.52] },
    hood: 0.752, grille: { outline: [[0, 0.5], [0.34, 0.5], [0.42, 0.585], [0.4, 0.69], [0, 0.69]], mesh: 'bars', frame: 0.012 },
    intake: [[0, 0.3], [0.5, 0.3], [0.56, 0.4], [0, 0.42]], fogs: [0.71, 0.4, 0.05, 0.04],
  },
  rear: {
    lamp: { inner: [0.42, 0.77, 0.868], outer: [1.02, 0.772, 0.898], round: 0.026, led: 'c' }, lid: [0.62, 0.555], pocket: true,
    crease: 0.525, reflector: [0.74, 0.45, 0.05, 0.011], diffuser: 0.4, exhaust: [0.5, 0.36],
  },
  plates: [0.42, 0.66], chrome: true, seats: [-0.52, -1.3],
};

const suv: Spec = {
  name: 'suv',
  zFront: 2.28, zRear: -2.31, wheelRadius: 0.37, wheelZ: 1.4, wheelX: 0.835, archGap: 0.046, archFlare: 0.03, tuck: 0.065,
  halfWidth: [[2.28, 0.925], [1.4, 0.95], [0, 0.955], [-1.4, 0.952], [-2.31, 0.93]],
  sill: [[2.28, 0.34], [1.2, 0.3], [-1.2, 0.3], [-2.31, 0.38]],
  shoulder: [[2.28, 0.78], [1.75, 0.86], [1.4, 0.875], [0, 0.9], [-1.4, 0.93], [-2.31, 0.92]],
  edge: [[2.12, 0.945], [1.65, 1.02], [1.1, 1.06], [0.82, 1.075], [0, 1.095], [-0.95, 1.12], [-1.55, 1.15], [-1.9, 1.17], [-2.2, 1.165], [-2.31, 1.14]],
  crown: [[2.12, 0.048], [0.95, 0.042], [0.7, 0.004], [-2.31, 0.004]],
  tumble: [[2.28, 0.125], [0.9, 0.105], [-1.6, 0.11], [-2.31, 0.125]],
  nose: { halfWidth: [0.36, 0.7, 2.7], edge: [0.16, 0.86, 2.5], crown: [0.16, 0.015, 2], sill: [0.16, 0.39, 2], shoulder: [0.22, 0.68, 2.6] },
  tail: { halfWidth: [0.3, 0.75, 2.8], edge: [0.06, 1.12, 3], crown: [0.06, 0.004, 2], sill: [0.16, 0.44, 2], shoulder: [0.2, 0.84, 2.6] },
  noseRake: { length: 0.62, y: [[0.32, 0.085], [0.46, 0], [0.72, 0.012], [0.88, 0.075], [1.0, 0.15]], plan: 0.085 },
  tailRake: { length: 0.42, y: [[0.35, 0.09], [0.52, 0], [0.64, 0], [0.74, 0.022], [1.0, 0.03], [1.16, 0.035]], plan: 0.055 },
  cabin: {
    cowl: 0.86, roofFront: -0.14, roofRear: -1.66, deck: -2.17, roofY: [[-0.14, 1.65], [-0.75, 1.675], [-1.66, 1.6]], rail: [0.655, 0.62],
    inset: 0.035, bulge: 0.014, roofEdge: 0.055, roofCrown: 0.034, roofRound: 3.6, pillars: [-0.38, -1.2], glassEnd: -1.86,
  },
  doors: [0.82, -0.38, -1.06], handles: [-0.2, -0.93],
  front: {
    lamp: { inner: [0.44, 0.812, 0.872], outer: [1.06, 0.815, 0.93], round: 0.018, drl: 'top', projectors: [0.36, 0.56] },
    hood: 0.928, grille: { outline: [[0, 0.6], [0.46, 0.6], [0.52, 0.69], [0.42, 0.862], [0, 0.862]], mesh: 'comb', frame: 0.014 },
    intake: [[0, 0.43], [0.52, 0.43], [0.56, 0.54], [0, 0.54]], fogs: [0.74, 0.52, 0.07, 0.045], skid: [[0, 0.345], [0.36, 0.345], [0.42, 0.42], [0, 0.42]],
  },
  rear: {
    lamp: { inner: [0.48, 0.95, 1.03], outer: [1.1, 0.935, 1.05], round: 0.022, led: 'loop' }, lid: [0.6, 0.62], pocket: true,
    reflector: [0.8, 0.56, 0.06, 0.012], skid: [[0, 0.355], [0.38, 0.355], [0.44, 0.44], [0, 0.44]], exhaust: [0.56, 0.42],
  },
  plates: [0.5, 0.79], cladding: 0.42, rails: true, rearWiper: true, tinted: true, seats: [-0.5, -1.36],
};

// A family hatchback: four metres long, upright tail, the glass drawn well back over the wheel.
const hatch: Spec = {
  name: 'hatch',
  zFront: 2.02, zRear: -2.06, wheelRadius: 0.32, wheelZ: 1.27, wheelX: 0.785, archGap: 0.036, archFlare: 0.024, tuck: 0.065,
  halfWidth: [[2.02, 0.87], [1.27, 0.888], [0, 0.893], [-1.27, 0.892], [-2.06, 0.872]],
  sill: [[2.02, 0.25], [1.1, 0.225], [-1.1, 0.225], [-2.06, 0.29]],
  shoulder: [[2.02, 0.69], [1.6, 0.77], [1.27, 0.785], [0, 0.8], [-1.27, 0.835], [-2.06, 0.82]],
  edge: [[1.9, 0.815], [1.5, 0.885], [1.0, 0.95], [0.7, 0.965], [0, 0.985], [-0.8, 1.015], [-1.4, 1.045], [-1.75, 1.05], [-1.96, 1.04], [-2.06, 1.02]],
  crown: [[1.9, 0.045], [1.1, 0.04], [0.84, 0.004], [-2.06, 0.004]],
  tumble: [[2.02, 0.12], [0.9, 0.1], [-1.4, 0.105], [-2.06, 0.12]],
  nose: { halfWidth: [0.36, 0.63, 2.6], edge: [0.18, 0.72, 2.4], crown: [0.18, 0.012, 2], sill: [0.16, 0.3, 2], shoulder: [0.24, 0.6, 2.5] },
  tail: { halfWidth: [0.3, 0.69, 2.7], edge: [0.07, 0.99, 3], crown: [0.07, 0.004, 2], sill: [0.16, 0.37, 2], shoulder: [0.2, 0.75, 2.6] },
  noseRake: { length: 0.58, y: [[0.25, 0.055], [0.36, 0], [0.55, 0.004], [0.68, 0.05], [0.78, 0.13], [0.9, 0.19]], plan: 0.11 },
  tailRake: { length: 0.4, y: [[0.29, 0.09], [0.45, 0], [0.58, 0], [0.66, 0.02], [0.86, 0.03], [1.04, 0.05]], plan: 0.075 },
  cabin: {
    cowl: 0.98, roofFront: 0.06, roofRear: -1.42, deck: -1.94, roofY: [[0.06, 1.435], [-0.45, 1.47], [-1.42, 1.4]], rail: [0.6, 0.555],
    inset: 0.032, bulge: 0.016, roofEdge: 0.06, roofCrown: 0.038, roofRound: 3.4, pillars: [-0.24, -1.0], glassEnd: -1.5,
  },
  doors: [0.92, -0.24, -0.92], handles: [-0.08, -0.79],
  front: {
    lamp: { inner: [0.44, 0.655, 0.728], outer: [1.02, 0.68, 0.815], round: 0.04, drl: 'under', projectors: [0.32, 0.58] },
    hood: 0.79, grille: { outline: [[0, 0.625], [0.4, 0.635], [0.41, 0.712], [0, 0.712]], mesh: 'comb', frame: 0.008 },
    intake: [[0, 0.3], [0.44, 0.3], [0.54, 0.5], [0, 0.52]], fogs: [0.69, 0.4, 0.045, 0.04],
  },
  rear: {
    lamp: { inner: [0.5, 0.78, 0.93], outer: [1.0, 0.8, 0.95], round: 0.035, led: 'c' }, lid: [0.58, 0.56], pocket: true,
    crease: 0.53, reflector: [0.7, 0.45, 0.045, 0.012], diffuser: 0.4, exhaust: [0.46, 0.35],
  },
  plates: [0.4, 0.7], rearWiper: true, seats: [-0.34, -1.12],
};

const minivan: Spec = {
  name: 'minivan',
  zFront: 2.42, zRear: -2.52, wheelRadius: 0.355, wheelZ: 1.47, wheelX: 0.84, archGap: 0.042, archFlare: 0.02, tuck: 0.06,
  halfWidth: [[2.42, 0.925], [1.47, 0.96], [0, 0.968], [-1.47, 0.965], [-2.52, 0.945]],
  sill: [[2.42, 0.3], [1.2, 0.28], [-1.2, 0.28], [-2.52, 0.35]],
  shoulder: [[2.42, 0.72], [1.5, 0.8], [0, 0.82], [-1.5, 0.84], [-2.52, 0.84]],
  edge: [[2.28, 0.86], [1.9, 0.94], [1.55, 0.99], [0.8, 1.03], [-0.5, 1.06], [-1.6, 1.1], [-2.2, 1.12], [-2.45, 1.1]],
  crown: [[2.28, 0.035], [1.6, 0.03], [1.4, 0.004], [-2.52, 0.004]],
  tumble: [[2.42, 0.12], [1.5, 0.1], [-1.5, 0.1], [-2.52, 0.12]],
  nose: { halfWidth: [0.38, 0.68, 2.6], edge: [0.17, 0.82, 2.4], crown: [0.17, 0.012, 2], sill: [0.18, 0.34, 2], shoulder: [0.24, 0.62, 2.5] },
  tail: { halfWidth: [0.26, 0.8, 2.8], edge: [0.07, 1.06, 3], crown: [0.07, 0.004, 2], sill: [0.16, 0.42, 2], shoulder: [0.2, 0.82, 2.6] },
  noseRake: { length: 0.6, y: [[0.28, 0.08], [0.43, 0], [0.62, 0.004], [0.75, 0.05], [0.9, 0.14]], plan: 0.09 },
  tailRake: { length: 0.42, y: [[0.35, 0.08], [0.5, 0], [0.7, 0], [0.85, 0.02], [1.1, 0.05]], plan: 0.055 },
  cabin: {
    cowl: 1.5, roofFront: 0.4, roofRear: -2.08, deck: -2.4, roofY: [[0.4, 1.73], [-0.6, 1.775], [-1.5, 1.765], [-2.08, 1.725]], rail: [0.75, 0.71],
    inset: 0.03, bulge: 0.012, roofEdge: 0.06, roofCrown: 0.03, roofRound: 4, pillars: [0.24, -0.98], glassEnd: -1.96,
  },
  doors: [1.02, 0.24, -0.98], handles: [0.38, 0.1],
  front: {
    lamp: { inner: [0.44, 0.71, 0.785], outer: [1.08, 0.735, 0.822], round: 0.03, drl: 'under', projectors: [0.36, 0.6] },
    hood: 0.825, grille: { outline: [[0, 0.4], [0.4, 0.4], [0.47, 0.6], [0, 0.62]], mesh: 'bars', frame: 0.012 }, fogs: [0.7, 0.46, 0.05, 0.035], lip: 0.315,
  },
  rear: {
    lamp: { inner: [0.56, 0.93, 1.03], outer: [1.12, 0.92, 1.05], round: 0.022, led: 'c' }, lid: [0.64, 0.7], pocket: true,
    reflector: [0.78, 0.48, 0.012, 0.045], crease: 0.58, diffuser: 0.42,
  },
  plates: [0.47, 0.82], rearWiper: true, tinted: true, sliding: [0.24, -0.98, 9], seats: [0.14, -0.8, -1.76],
};

const pickup: Spec = {
  name: 'pickup',
  zFront: 2.74, zRear: -2.94, wheelRadius: 0.42, wheelZ: 1.88, wheelX: 0.9, archGap: 0.056, archPower: 3.0, archFlare: 0.04, tuck: 0.065,
  upperRound: 4.4, step: 0.46,
  halfWidth: [[2.74, 0.98], [1.88, 1.0], [0, 1.005], [-1.88, 1.0], [-2.94, 0.985]],
  sill: [[2.74, 0.48], [1.4, 0.45], [-1.4, 0.45], [-2.94, 0.5]],
  shoulder: [[2.74, 1.08], [2.15, 1.14], [1.88, 1.15], [0, 1.155], [-1.88, 1.155], [-2.94, 1.14]],
  edge: [[2.6, 1.19], [2.15, 1.245], [1.4, 1.262], [1.14, 1.268], [0.1, 1.27], [-0.96, 1.275], [-1.88, 1.275], [-2.82, 1.265]],
  crown: [[2.6, 0.045], [1.35, 0.04], [1.02, 0.005], [-2.94, 0.004]],
  tumble: [[2.74, 0.1], [1.14, 0.085], [-0.96, 0.085], [-2.94, 0.09]],
  nose: { halfWidth: [0.3, 0.8, 3.1], edge: [0.14, 1.14, 3], crown: [0.14, 0.015, 2], sill: [0.18, 0.52, 2.2], shoulder: [0.18, 1.0, 2.8] },
  tail: { halfWidth: [0.22, 0.85, 3.2], edge: [0.06, 1.24, 3], crown: [0.06, 0.004, 2], sill: [0.18, 0.54, 2.2], shoulder: [0.16, 1.06, 2.8] },
  noseRake: { length: 0.36, y: [[0.47, 0.045], [0.6, 0], [1.1, 0.01], [1.2, 0.03], [1.3, 0.07]], plan: 0.045 },
  tailRake: { length: 0.3, y: [[0.5, 0.055], [0.62, 0], [0.78, 0], [0.88, 0.018], [1.26, 0.022]], plan: 0.03 },
  cabin: {
    cowl: 1.16, roofFront: 0.32, roofRear: -0.84, deck: -1.1, roofY: [[0.32, 1.88], [-0.2, 1.91], [-0.84, 1.885]], rail: [0.735, 0.72],
    inset: 0.035, bulge: 0.012, roofEdge: 0.058, roofCrown: 0.03, roofRound: 4.2, pillars: [0.06], glassEnd: -0.94,
  },
  doors: [1.08, 0.06, -0.9], handles: [0.22, -0.7],
  front: {
    lamp: { inner: [0.6, 0.98, 1.13], outer: [1.03, 0.99, 1.13], round: 0.02, drl: 'clamp', projectors: [0.42, 0.62] },
    hood: 1.165, grille: { outline: [[0, 0.8], [0.55, 0.8], [0.57, 1.14], [0, 1.14]], mesh: 'comb', frame: 0.022, bars: [0.97] },
    bumper: [0.52, 0.775], fogs: [0.76, 0.65, 0.04, 0.032], lip: 0.53,
  },
  rear: {
    lamp: { inner: [0.8, 0.84, 1.2], outer: [0.95, 0.84, 1.2], round: 0.014, led: 'stack' }, lid: [0.785, 0.775], handle: 1.18, bumper: [0.49, 0.77],
  },
  plates: [0.64, 0.63], mirror: [1.1, 1.4, 1.1], chrome: true, cladding: 0.5, bed: true, seats: [-0.08, -0.7],
};

// A high-roofed panel van: glass in the cab only, flat sides, a flat back.
const van: Spec = {
  name: 'van',
  zFront: 2.72, zRear: -2.98, wheelRadius: 0.36, wheelZ: 1.75, wheelX: 0.86, archGap: 0.05, archFlare: 0.012, tuck: 0.05,
  lowerRound: 4, upperRound: 5, upperSamples: [1],
  halfWidth: [[2.72, 0.95], [1.75, 0.99], [0.8, 1.0], [-2.98, 1.0]],
  sill: [[2.72, 0.32], [2.05, 0.38], [1.2, 0.4], [-2.98, 0.43]],
  shoulder: [[2.72, 0.66], [2.15, 0.82], [1.6, 0.9], [-2.98, 0.92]],
  edge: [[2.56, 0.95], [2.15, 1.07], [1.72, 1.17], [1.0, 1.2], [0.4, 1.21], [-2.98, 1.21]],
  crown: [[2.56, 0.03], [1.88, 0.025], [1.6, 0.004], [-2.98, 0]],
  tumble: [[2.72, 0.1], [2.0, 0.06], [1.3, 0.015], [-2.98, 0.015]],
  nose: { halfWidth: [0.4, 0.72, 2.5], edge: [0.18, 0.91, 2.3], crown: [0.18, 0.01, 2], sill: [0.18, 0.37, 2], shoulder: [0.24, 0.62, 2.4] },
  tail: { halfWidth: [0.09, 0.93, 3.2], edge: [0.03, 1.19, 3], crown: [0.03, 0, 2], sill: [0.08, 0.46, 2], shoulder: [0.08, 0.9, 3] },
  noseRake: { length: 0.55, y: [[0.3, 0.06], [0.42, 0], [0.7, 0], [0.85, 0.05], [1.0, 0.14]], plan: 0.1 },
  tailRake: { length: 0.1, y: [[0.3, 0], [1.2, 0]], plan: 0 },
  cabin: {
    cowl: 1.72, roofFront: 1.16, roofRear: 0.46, deck: 0.4, roofY: [[1.16, 2.0], [0.46, 2.0]], rail: [0.92, 0.94],
    inset: 0, bulge: 0.006, roofEdge: 0.06, roofCrown: 0.03, roofRound: 4, pillars: [], glassEnd: 0.42,
  },
  cargo: {
    rise: [[1.16, 0], [1.03, 0.11], [0.86, 0.26], [0.67, 0.39], [0.48, 0.47], [0.26, 0.52], [0.05, 0.54], [-2.84, 0.54], [-2.98, 0.505]],
    roofEdge: 0.15, roofRound: 4, bumper: [0.38, 0.57, 0.08],
  },
  doors: [1.32, 0.4], handles: [0.52],
  front: {
    lamp: { inner: [0.5, 0.76, 0.87], outer: [1.08, 0.79, 0.95], round: 0.04, drl: 'under', projectors: [0.3, 0.5] },
    hood: 0.96, grille: { outline: [[0, 0.56], [0.4, 0.56], [0.435, 0.84], [0, 0.84]], mesh: 'comb', frame: 0.014, bars: [0.7] },
    fogs: [0.72, 0.45, 0.06, 0.035],
  },
  rear: { lamp: { inner: [0.86, 0.62, 1.16], outer: [1.0, 0.62, 1.16], round: 0.01, led: 'stack' }, lid: [0.82, 0.6], barn: 2.3 },
  plates: [0.44, 0.78], cladding: 0.5, mirror: [1.1, 2.0, 1], sliding: [0.3, -0.97, 2.22], seats: [0.6], bulkhead: 0.44,
};

// A twelve-metre low-floor town bus.
const bus: Spec = {
  name: 'bus',
  zFront: 5.95, zRear: -6.05, wheelRadius: 0.48, wheelZ: 3.3, rearWheelZ: -2.7, wheelX: 1.12, archGap: 0.07, archFlare: 0, tuck: 0.03,
  lowerRound: 3.4, upperRound: 7, upperSamples: [0.35, 0.66, 0.89, 1], step: 1.6,
  halfWidth: [[5.95, 1.27], [-6.05, 1.27]], sill: [[5.95, 0.3], [-6.05, 0.32]], shoulder: [[5.95, 1.0], [-6.05, 1.0]],
  edge: [[5.95, 2.93], [-6.05, 2.93]], crown: [[5.95, 0.05], [-6.05, 0.05]], tumble: [[5.95, 0.07], [-6.05, 0.07]],
  nose: { halfWidth: [0.32, 1.04, 2.3], edge: [0.26, 2.72, 2.1], crown: [0.26, 0.006, 2], sill: [0.1, 0.36, 2], shoulder: [0.2, 0.92, 2] },
  tail: { halfWidth: [0.22, 1.12, 2.3], edge: [0.2, 2.76, 2.1], crown: [0.2, 0.006, 2], sill: [0.1, 0.42, 2], shoulder: [0.18, 0.94, 2] },
  noseRake: { length: 0.9, y: [[0.3, 0.03], [0.6, 0], [1.05, 0.004], [1.6, 0.05], [2.4, 0.14], [2.9, 0.2]], plan: 0.06 },
  tailRake: { length: 0.6, y: [[0.32, 0.04], [0.6, 0], [1.5, 0.01], [2.9, 0.08]], plan: 0.02 },
  doors: [], handles: [],
  front: { lamp: { inner: [0.72, 0.62, 0.76], outer: [1.2, 0.68, 0.88], round: 0.04, drl: 'under', projectors: [0.25, 0.55] }, hood: 0, fogs: [0.86, 0.47, 0.05, 0.035] },
  rear: { lamp: { inner: [1.0, 0.75, 1.35], outer: [1.12, 0.75, 1.35], round: 0.02, led: 'stack' }, lid: [0.85, 0.62], reflector: [0.95, 0.52, 0.05, 0.015] },
  plates: [0.42, 0.52], seats: [2.2, 0.4, -1.4], bus: { glass: [1.02, 2.5], doors: [[4.35, 5.55], [-0.62, 0.72]] },
};

export const SPECS = { sedan, suv, hatch, minivan, pickup, van, bus, taxi: { ...sedan, name: 'taxi', sign: true } } satisfies Record<string, Spec>;

// ------------------------------------------------------------------------------------------------ curves

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Monotone cubic through [x, y] points: smooth, never overshoots. */
export function smooth(points: Curve): (x: number) => number {
  const p = points.slice().sort((a, b) => a[0] - b[0]), n = p.length;
  if (n === 1) return () => p[0][1];
  const h: number[] = [], d: number[] = [];
  for (let i = 0; i < n - 1; i++) { h.push(p[i + 1][0] - p[i][0]); d.push((p[i + 1][1] - p[i][1]) / h[i]); }
  const m = [d[0]];
  for (let i = 1; i < n - 1; i++) {
    const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1];
    m.push(d[i - 1] * d[i] <= 0 ? 0 : (a + b) / (a / d[i - 1] + b / d[i]));
  }
  m.push(d[n - 2]);
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const t = (x - p[i][0]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h[i] * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

/** 1 along the body, falling to 0 at the tip along a superelliptic quarter. */
function endFactor(z: number, tip: number, length: number, power: number): number {
  const u = tip > 0 ? (z - (tip - length)) / length : (tip + length - z) / length;
  return u <= 0 ? 1 : u >= 1 ? 0 : (1 - u ** power) ** (1 / power);
}

export interface Section { z: number; W: number; yB: number; sill: number; yS: number; yE: number; yT: number; xE: number; xB: number }
export interface Cabin { z: number; beltX: number; beltY: number; railX: number; railY: number; h: number; bulge: number }

/** A spec with its curves worked out. */
export class Shape {
  readonly archR: number;
  readonly axles: [number, number];
  private readonly c: Record<'halfWidth' | 'sill' | 'shoulder' | 'edge' | 'crown' | 'tumble', (z: number) => number>;
  private readonly rakes: { tip: number; dir: number; length: number; plan: number; back: (y: number) => number }[];

  constructor(readonly spec: Spec) {
    const s = spec;
    this.archR = s.wheelRadius + s.archGap;
    this.axles = [s.wheelZ, s.rearWheelZ ?? -s.wheelZ];
    this.c = { halfWidth: smooth(s.halfWidth), sill: smooth(s.sill), shoulder: smooth(s.shoulder), edge: smooth(s.edge), crown: smooth(s.crown), tumble: smooth(s.tumble) };
    this.rakes = ([[s.noseRake, s.zFront, 1], [s.tailRake, s.zRear, -1]] as const).map(([r, tip, dir]) => ({ tip, dir, length: r.length, plan: r.plan, back: smooth(r.y) }));
  }

  private round(z: number, v: number, key: keyof Tip): number {
    const e = z > 0 ? this.spec.nose[key] : this.spec.tail[key];
    return e[1] + (v - e[1]) * endFactor(z, z > 0 ? this.spec.zFront : this.spec.zRear, e[0], e[2]);
  }

  /** Cross-section at z. `arches` cuts it up over the wheels. */
  body(z: number, arches = true): Section {
    const { spec: s, c, archR } = this;
    let flare = 0;
    for (const a of this.axles) flare = Math.max(flare, Math.max(0, 1 - ((z - a) / (archR + 0.4)) ** 2) ** 2);
    const W = this.round(z, c.halfWidth(z) + s.archFlare * flare, 'halfWidth'), sill = this.round(z, c.sill(z), 'sill'), pw = s.archPower ?? 2;
    let yB = sill;
    if (arches) for (const a of this.axles) {
      const d = Math.abs(z - a);
      if (d < archR) yB = Math.max(yB, sill + (s.wheelRadius + archR - sill) * (1 - (d / archR) ** pw) ** (1 / pw));
    }
    const yE = this.round(z, c.edge(z), 'edge'), yT = yE + Math.max(0, this.round(z, c.crown(z), 'crown'));
    const yS = Math.min(Math.max(this.round(z, c.shoulder(z), 'shoulder'), yB + 0.035), yE - 0.035);
    return { z, W, yB, sill, yS, yE, yT, xE: Math.max(W - c.tumble(z), W * 0.55), xB: W - s.tuck };
  }

  /** z after the nose and tail are leaned back, by height and by distance from the middle. */
  rake(x: number, y: number, z: number): number {
    for (const e of this.rakes) {
      const u = ((z - e.tip) * e.dir + e.length) / e.length;
      if (u > 0) return z - e.dir * (e.back(y) + e.plan * x * x) * u * u;
    }
    return z;
  }

  /** z of the nose or tail on the centreline at a height, along the flats between the rows of its cap. */
  tipZ(y: number, front: boolean): number {
    const z = front ? this.spec.zFront : this.spec.zRear, rows = halfProfile(this.body(z), 2, this.spec).map((p) => p[1]);
    for (let i = 1; i < rows.length; i++) if (rows[i] > rows[i - 1] && y >= rows[i - 1] && y <= rows[i]) {
      return lerp(this.rake(0, rows[i - 1], z), this.rake(0, rows[i], z), (y - rows[i - 1]) / (rows[i] - rows[i - 1]));
    }
    return this.rake(0, y, z);
  }

  belt(z: number): { x: number; y: number } {
    const s = this.body(z, false);
    return { x: s.xE - this.spec.cabin!.inset, y: s.yE - 0.004 };
  }

  get rails(): { front: { x: number; y: number }; mid: { x: number; y: number; z: number }; rear: { x: number; y: number } } {
    const c = this.spec.cabin!, roof = smooth(c.roofY), H = c.roofEdge + c.roofCrown, m = (c.roofFront + c.roofRear) / 2;
    return { front: { x: c.rail[0], y: roof(c.roofFront) - H }, mid: { x: (c.rail[0] + c.rail[1]) / 2, y: roof(m) - H, z: m }, rear: { x: c.rail[1], y: roof(c.roofRear) - H } };
  }

  cabin(z: number): Cabin {
    const c = this.spec.cabin!, roof = smooth(c.roofY), H = c.roofEdge + c.roofCrown, r = this.rails, b = this.belt(z);
    let railX: number, railY: number, h: number;
    if (z >= c.roofFront) {
      const t = (c.cowl - z) / (c.cowl - c.roofFront), e = this.belt(c.cowl);
      railX = lerp(e.x, r.front.x, t); railY = lerp(e.y, r.front.y, t);
      h = lerp(Math.max(0.006, this.body(c.cowl, false).yT - e.y - 0.008), H, Math.min(1, t * 1.6));
    } else if (z <= c.roofRear) {
      const t = (z - c.deck) / (c.roofRear - c.deck), e = this.belt(c.deck);
      railX = lerp(e.x, r.rear.x, t); railY = lerp(e.y, r.rear.y, t);
      h = lerp(Math.max(0.006, this.body(c.deck, false).yT - e.y - 0.008), H, Math.min(1, t * 1.6));
    } else {
      railX = lerp(r.front.x, r.rear.x, (c.roofFront - z) / (c.roofFront - c.roofRear)); railY = roof(z) - H; h = H;
    }
    return { z, beltX: Math.max(b.x, railX), beltY: Math.min(b.y, railY), railX, railY, h, bulge: c.bulge };
  }

  roofTop(c: Cabin, x: number): number {
    const n = this.spec.cabin!.roofRound;
    return c.railY + c.h * Math.sin(Math.acos(Math.min(1, Math.abs(x) / c.railX) ** (n / 2))) ** (2 / n);
  }
}

// ------------------------------------------------------------------------------------------------ cross-sections

/** Each level samples the same curves more thinly. 2 is the full car, 1 the middle one, 0 the far shell. */
export type Level = 0 | 1 | 2;

/** Right half of a cross-section: sill, round to the widest point, round to the top edge, crown. */
export function halfProfile(s: Section, level: Level, spec: Spec): P2[] {
  const n1 = spec.lowerRound ?? 2.8, n2 = spec.upperRound ?? 3.2, right: P2[] = [];
  for (const a of [[0, 1], [0, 0.5, 1], [0, 0.32, 0.64, 1]][level]) {
    const y = s.yS - (s.yS - s.yB) * Math.cos((a * Math.PI) / 2) ** (2 / n1);
    const u = Math.min(1, Math.max(0, (s.yS - y) / Math.max(s.yS - s.sill, 1e-4)));
    right.push([s.xB + (s.W - s.xB) * (1 - u ** n1) ** (1 / n1), y]);
  }
  for (const a of [[1], [0.55, 1], spec.upperSamples ?? [0.38, 0.72, 1]][level]) {
    const th = (a * Math.PI) / 2;
    right.push([s.xE + (s.W - s.xE) * Math.max(0, Math.cos(th)) ** (2 / n2), s.yS + (s.yE - s.yS) * Math.sin(th) ** (2 / n2)]);
  }
  for (const f of [[], [0.55], [0.66, 0.33]][level]) right.push([s.xE * f, s.yE + (s.yT - s.yE) * (1 - f * f)]);
  return right;
}
