// Growing trees as numbers: a branch skeleton that reaches clumps of leaf, and sprays of leaf on the clumps. No three, no
// DOM. Every species shares one layout (so many sprays, so many limbs), which is what lets a whole forest be one draw call:
// the shader looks each tree's parts up in a texture. Sprays come in a shuffled order, so the first n of them are always a
// fair thinning of the tree: seen from further off a tree is the same tree with fewer, larger sprays.
import { mulberry } from './random';

type R = () => number;
type V3 = [number, number, number];

export const CARDS = 2800, RINGS = 20, SIDES = 9, LIMBS = 900, LRINGS = 6;
export const CARD_TEXELS = 3, RING_TEXELS = 2;
export const TRUNK_AT = CARDS * CARD_TEXELS, LIMB_AT = TRUNK_AT + RINGS * RING_TEXELS;
export const TEXELS = LIMB_AT + LIMBS * LRINGS * RING_TEXELS;

/** Which picture on the leaf sheet a spray wears. */
export const CELL = { oak: 0, aspen: 1, cottonwood: 2, spruce: 3, pine: 4, cypress: 5, olive: 6, eucalyptus: 7, tropical: 8, palm: 9, willow: 10, sage: 11, maquis: 12, shrub: 13, cedar: 14, bare: 15, plane: 16, feather: 17, blossom: 18, fan: 19, heart: 20 } as const;

type Rgb = [number, number, number];
export interface Species {
  /** in young leaf: how large its twigs are, against what they will be */ small?: number;
  id: number; name: string;
  /** a usual tree's height and crown radius, metres */
  h: number; r: number;
  form: 'limbs' | 'spire' | 'column' | 'palm' | 'bush';
  /** low ones have as big a head as tall ones, and only a shorter stem */
  headed?: boolean;
  /** where the crown starts, share of the height */
  base: number;
  /** crown outline: how far up it is widest, and how full it is below and above that (2 is an ellipse, 1 a cone) */
  peak: number; low: number; high: number;
  /** how uneven the outline is, 0 to 1 */
  uneven: number;
  clumps: number;
  /** a clump's radius as a share of the crown's, and how flat it is */
  clump: number; flat: number;
  /** how far up the trunk stays a trunk, share of the height */
  leader: number;
  /** the least a limb climbs for its length: -1 hangs, 0 level, 1 straight up */
  climb: number;
  stems: number;
  /** trunk radius at breast height, metres, and its lean */
  trunk: number; lean: number;
  cards: number;
  /** half the length and half the width of a spray, metres */
  size: number; wide: number;
  /** where sprays point: 1 up, -1 down */
  lift: number;
  cell: number;
  /** linear reflectance of a leaf, its lights and shades; how much light comes through; how it shines */
  leaf: Rgb; through: number; gloss: number;
  bark: [Rgb, Rgb];
  /** 0 furrowed, 1 smooth and pale with dark marks, 2 plated, 3 ringed, 4 smooth and peeling in patches */
  skin: number;
  /** what its leaves turn before they fall; a kind without keeps them */
  turns?: Rgb[];
  /** what colour its twigs are, and its flowers */
  twig?: Rgb; bloom?: Rgb;
}

const D = { uneven: 0.35, flat: 0.75, stems: 1, lean: 0.03, lift: 0.25, through: 0.5, gloss: 0.35, skin: 0 };

// The first five keep the numbers they had when there were only five.
export const SPECIES: Species[] = [
  { ...D, id: 0, name: 'oak or maple', h: 16, r: 6.2, form: 'limbs', base: 0.20, peak: 0.42, low: 2.3, high: 2.0, clumps: 58, clump: 0.23, leader: 0.42, climb: 0.10, trunk: 0.33, cards: 2800, size: 0.505, wide: 0.47, cell: CELL.oak, leaf: [0.070, 0.124, 0.021], bark: [[0.15, 0.125, 0.10], [0.045, 0.036, 0.028]] },
  { ...D, id: 1, name: 'spruce or fir', h: 22, r: 2.9, form: 'spire', base: 0.07, peak: 0.06, low: 2, high: 1.12, uneven: 0.4, clumps: 0, clump: 0, leader: 1, climb: -0.35, trunk: 0.19, lean: 0.01, cards: 2800, size: 0.487, wide: 0.365, lift: 0, cell: CELL.spruce, leaf: [0.026, 0.056, 0.024], through: 0.15, gloss: 0.3, bark: [[0.115, 0.092, 0.075], [0.04, 0.031, 0.026]], skin: 2 },
  { ...D, id: 2, name: 'palm', h: 11, r: 3.0, form: 'palm', base: 0.7, peak: 0.5, low: 2, high: 2, clumps: 0, clump: 0, leader: 1, climb: 0, trunk: 0.19, lean: 0.10, cards: 470, size: 0.45, wide: 0.46, cell: CELL.palm, leaf: [0.062, 0.110, 0.030], through: 0.35, gloss: 0.6, bark: [[0.25, 0.21, 0.165], [0.10, 0.08, 0.06]], skin: 3 },
  { ...D, id: 3, name: 'Italian cypress', h: 14, r: 1.15, form: 'column', base: 0.035, peak: 0.30, low: 2.4, high: 1.55, uneven: 0.25, clumps: 0, clump: 0, leader: 0.8, climb: 0.9, trunk: 0.13, lean: 0.01, cards: 2800, size: 0.261, wide: 0.174, lift: 0.9, cell: CELL.cypress, leaf: [0.022, 0.046, 0.018], through: 0.08, gloss: 0.2, bark: [[0.19, 0.16, 0.13], [0.07, 0.055, 0.045]] },
  { ...D, id: 4, name: 'shrub', h: 2.2, r: 1.25, form: 'bush', base: 0.05, peak: 0.42, low: 2.2, high: 2.1, uneven: 0.4, clumps: 26, clump: 0.32, leader: 0.03, climb: 0.35, stems: 5, trunk: 0.025, cards: 850, size: 0.175, wide: 0.155, lift: 0.4, cell: CELL.shrub, leaf: [0.055, 0.105, 0.024], bark: [[0.14, 0.115, 0.09], [0.05, 0.04, 0.03]] },
  { ...D, id: 5, name: 'cottonwood or poplar', h: 22, r: 4.1, form: 'limbs', base: 0.21, peak: 0.52, low: 1.75, high: 1.7, uneven: 0.62, clumps: 50, clump: 0.27, flat: 1.2, leader: 0.72, climb: 0.52, trunk: 0.27, lean: 0.045, cards: 2800, size: 0.40, wide: 0.365, lift: 0.45, cell: CELL.cottonwood, leaf: [0.090, 0.146, 0.026], through: 0.6, gloss: 0.55, bark: [[0.36, 0.34, 0.295], [0.115, 0.10, 0.085]] },
  { ...D, id: 6, name: 'aspen or birch', h: 15, r: 2.2, form: 'limbs', base: 0.34, peak: 0.45, low: 1.9, high: 1.7, uneven: 0.45, clumps: 46, clump: 0.28, flat: 0.95, leader: 0.93, climb: 0.30, trunk: 0.12, lean: 0.03, cards: 2400, size: 0.313, wide: 0.287, cell: CELL.aspen, leaf: [0.092, 0.155, 0.030], through: 0.65, gloss: 0.5, bark: [[0.55, 0.53, 0.47], [0.05, 0.043, 0.037]], skin: 1 },
  { ...D, id: 7, name: 'pine', h: 20, r: 3.3, form: 'limbs', base: 0.34, peak: 0.20, low: 1.6, high: 1.12, uneven: 0.6, clumps: 60, clump: 0.20, flat: 0.34, leader: 0.97, climb: -0.02, trunk: 0.26, lean: 0.02, cards: 2700, size: 0.313, wide: 0.313, lift: 0.5, cell: CELL.pine, leaf: [0.042, 0.080, 0.030], through: 0.2, gloss: 0.4, bark: [[0.235, 0.135, 0.082], [0.055, 0.034, 0.026]], skin: 2 },
  { ...D, id: 8, name: 'umbrella pine', h: 17, r: 5.4, form: 'limbs', base: 0.75, peak: 0.30, low: 1.3, high: 2.3, uneven: 0.25, clumps: 58, clump: 0.21, flat: 0.5, leader: 0.60, climb: 0.42, trunk: 0.30, lean: 0.05, cards: 2800, size: 0.348, wide: 0.348, lift: 0.7, cell: CELL.pine, leaf: [0.046, 0.090, 0.030], through: 0.2, gloss: 0.4, bark: [[0.235, 0.150, 0.105], [0.08, 0.05, 0.038]], skin: 2 },
  { ...D, id: 9, name: 'olive', h: 6, r: 2.7, form: 'limbs', base: 0.25, peak: 0.45, low: 2.1, high: 1.9, uneven: 0.5, clumps: 44, clump: 0.27, flat: 0.8, leader: 0.24, climb: 0.25, trunk: 0.20, lean: 0.09, cards: 1600, size: 0.27, wide: 0.235, cell: CELL.olive, leaf: [0.108, 0.142, 0.078], through: 0.25, gloss: 0.45, bark: [[0.21, 0.19, 0.165], [0.06, 0.052, 0.045]] },
  { ...D, id: 10, name: 'eucalyptus', h: 25, r: 4.8, form: 'limbs', base: 0.40, peak: 0.55, low: 1.6, high: 1.8, uneven: 0.7, clumps: 40, clump: 0.24, flat: 0.7, leader: 0.58, climb: 0.48, trunk: 0.32, lean: 0.05, cards: 2700, size: 0.452, wide: 0.374, lift: -0.55, cell: CELL.eucalyptus, leaf: [0.064, 0.098, 0.045], through: 0.35, gloss: 0.5, bark: [[0.50, 0.44, 0.37], [0.21, 0.15, 0.115]], skin: 4 },
  { ...D, id: 11, name: 'tropical broadleaf', h: 24, r: 6.6, form: 'limbs', base: 0.46, peak: 0.45, low: 1.9, high: 2.4, uneven: 0.45, clumps: 58, clump: 0.23, flat: 0.62, leader: 0.56, climb: 0.26, trunk: 0.33, cards: 2800, size: 0.557, wide: 0.522, lift: 0.3, cell: CELL.tropical, leaf: [0.054, 0.104, 0.018], through: 0.4, gloss: 0.7, bark: [[0.27, 0.245, 0.205], [0.09, 0.08, 0.065]], skin: 4 },
  { ...D, id: 12, name: 'willow or riparian scrub', h: 3.4, r: 1.7, form: 'bush', base: 0.04, peak: 0.55, low: 1.7, high: 2.0, uneven: 0.5, clumps: 36, clump: 0.28, flat: 1.2, leader: 0.03, climb: 0.62, stems: 7, trunk: 0.03, cards: 1150, size: 0.235, wide: 0.175, lift: 0.75, cell: CELL.willow, leaf: [0.112, 0.160, 0.046], through: 0.6, gloss: 0.4, bark: [[0.19, 0.155, 0.10], [0.07, 0.055, 0.04]] },
  { ...D, id: 13, name: 'dry evergreen shrub', h: 1.4, r: 0.95, form: 'bush', base: 0.10, peak: 0.55, low: 1.9, high: 2.2, uneven: 0.55, clumps: 26, clump: 0.32, flat: 0.8, leader: 0.03, climb: 0.35, stems: 6, trunk: 0.028, cards: 850, size: 0.13, wide: 0.10, lift: 0.7, cell: CELL.sage, leaf: [0.140, 0.158, 0.098], through: 0.25, gloss: 0.2, bark: [[0.17, 0.15, 0.125], [0.06, 0.05, 0.04]] },
  { ...D, id: 14, name: 'juniper', h: 4.8, r: 2.0, form: 'limbs', base: 0.10, peak: 0.34, low: 2.4, high: 1.7, uneven: 0.45, clumps: 44, clump: 0.28, flat: 1.1, leader: 0.55, climb: 0.35, trunk: 0.16, lean: 0.05, cards: 1500, size: 0.23, wide: 0.18, lift: 0.6, cell: CELL.cedar, leaf: [0.058, 0.080, 0.036], through: 0.10, gloss: 0.2, bark: [[0.23, 0.18, 0.14], [0.08, 0.06, 0.045]] },
  // what towns plant; photocopy/kerbside.py says which town plants what
  { ...D, id: 15, name: 'plane', h: 21, r: 6.6, form: 'limbs', base: 0.25, peak: 0.44, low: 2.1, high: 1.9, uneven: 0.42, clumps: 56, clump: 0.24, flat: 0.85, leader: 0.50, climb: 0.30, trunk: 0.36, lean: 0.035, cards: 2800, size: 0.52, wide: 0.50, lift: 0.1, cell: CELL.plane, leaf: [0.078, 0.128, 0.030], through: 0.55, bark: [[0.33, 0.31, 0.225], [0.125, 0.115, 0.075]], skin: 4 },
  { ...D, id: 16, name: 'lime', h: 17, r: 4.3, form: 'limbs', base: 0.17, peak: 0.28, low: 2.3, high: 1.55, uneven: 0.22, clumps: 60, clump: 0.25, flat: 0.95, leader: 0.72, climb: 0.28, trunk: 0.27, lean: 0.02, cards: 2800, size: 0.40, wide: 0.38, lift: 0.0, cell: CELL.heart, leaf: [0.060, 0.118, 0.026], through: 0.5, bark: [[0.17, 0.155, 0.135], [0.06, 0.052, 0.045]] },
  { ...D, id: 17, name: 'honey locust or acacia', h: 14, r: 4.8, form: 'limbs', base: 0.32, peak: 0.60, low: 1.7, high: 2.1, uneven: 0.55, clumps: 44, clump: 0.25, flat: 0.55, leader: 0.40, climb: 0.45, trunk: 0.20, lean: 0.05, cards: 2300, size: 0.42, wide: 0.42, lift: 0.1, cell: CELL.feather, leaf: [0.076, 0.150, 0.030], through: 0.7, bark: [[0.17, 0.145, 0.12], [0.055, 0.045, 0.038]] },
  { ...D, id: 18, name: 'cherry or pear', h: 7.5, r: 2.9, form: 'limbs', base: 0.24, peak: 0.55, low: 1.8, high: 2.0, uneven: 0.4, clumps: 44, clump: 0.28, flat: 0.8, leader: 0.30, climb: 0.42, trunk: 0.13, lean: 0.05, cards: 2000, size: 0.27, wide: 0.24, cell: CELL.shrub, leaf: [0.062, 0.104, 0.028], bark: [[0.155, 0.095, 0.080], [0.05, 0.033, 0.03]], skin: 3 },
  { ...D, id: 19, name: 'jacaranda or rain tree', h: 13, r: 6.2, form: 'limbs', base: 0.36, peak: 0.55, low: 1.6, high: 2.3, uneven: 0.4, clumps: 56, clump: 0.22, flat: 0.45, leader: 0.36, climb: 0.38, trunk: 0.28, lean: 0.05, cards: 2700, size: 0.46, wide: 0.44, lift: 0.2, cell: CELL.feather, leaf: [0.060, 0.118, 0.026], through: 0.55, bark: [[0.24, 0.215, 0.18], [0.085, 0.075, 0.062]] },
  { ...D, id: 20, name: 'fig or laurel', h: 13, r: 5.6, form: 'limbs', base: 0.22, peak: 0.45, low: 2.5, high: 2.5, uneven: 0.18, clumps: 62, clump: 0.25, flat: 0.9, leader: 0.32, climb: 0.32, trunk: 0.38, lean: 0.03, cards: 2800, size: 0.42, wide: 0.40, lift: 0.35, cell: CELL.maquis, leaf: [0.036, 0.078, 0.020], through: 0.25, gloss: 0.75, bark: [[0.21, 0.20, 0.178], [0.10, 0.092, 0.078]], skin: 4 },
  { ...D, id: 21, name: 'orange or privet', h: 4.6, r: 1.55, form: 'limbs', base: 0.42, peak: 0.48, low: 2.3, high: 2.3, uneven: 0.12, clumps: 34, clump: 0.34, flat: 0.95, leader: 0.45, climb: 0.35, trunk: 0.085, lean: 0.02, cards: 1500, size: 0.17, wide: 0.155, lift: 0.3, cell: CELL.maquis, leaf: [0.044, 0.094, 0.022], through: 0.25, gloss: 0.7, bark: [[0.22, 0.20, 0.17], [0.09, 0.08, 0.065]], skin: 4 },
  { ...D, id: 22, name: 'ginkgo', h: 15, r: 3.0, form: 'limbs', base: 0.20, peak: 0.34, low: 1.9, high: 1.35, uneven: 0.6, clumps: 52, clump: 0.24, flat: 0.8, leader: 0.94, climb: 0.38, trunk: 0.20, lean: 0.02, cards: 2500, size: 0.32, wide: 0.30, lift: 0.3, cell: CELL.fan, leaf: [0.082, 0.146, 0.038], through: 0.6, bark: [[0.22, 0.20, 0.175], [0.08, 0.07, 0.06]] },
  { ...D, id: 23, name: 'elm or zelkova', h: 17, r: 6.0, form: 'limbs', base: 0.22, peak: 0.70, low: 1.45, high: 2.2, uneven: 0.35, clumps: 58, clump: 0.23, flat: 0.7, leader: 0.26, climb: 0.60, trunk: 0.30, lean: 0.03, cards: 2800, size: 0.44, wide: 0.40, lift: 0.0, cell: CELL.shrub, leaf: [0.056, 0.108, 0.024], through: 0.5, bark: [[0.20, 0.185, 0.165], [0.075, 0.066, 0.056]] },
];
export const KINDS = SPECIES.length;

// ---------------------------------------------------------------------------------------------------- small maths

const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dir = (r: R): V3 => { const z = r() * 2 - 1, a = r() * 6.2832, q = Math.sqrt(1 - z * z); return [q * Math.cos(a), z, q * Math.sin(a)]; };
/** v with its part along unit n taken out */
const square = (v: V3, n: V3): V3 => { const d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; return norm(add(v, n, -d)); };

/** Two numbers of 0..1 (or one unit vector) in one float, exactly. */
const pack3 = (a: number, b: number, c: number) => Math.round(Math.min(1, Math.max(0, a)) * 255) * 65536 + Math.round(Math.min(1, Math.max(0, b)) * 255) * 256 + Math.round(Math.min(1, Math.max(0, c)) * 255);
const packDir = (n: V3) => pack3(n[0] * 0.5 + 0.5, n[1] * 0.5 + 0.5, n[2] * 0.5 + 0.5);

interface Card { c: V3; u: V3; v: V3; tone: number; sway: number; cell: number; slice: number; n?: V3; out?: V3 }
/** how far along a limb each of its rings is */
const ALONG = Array.from({ length: LRINGS }, (_, k) => k / (LRINGS - 1));
interface Limb { p: V3[]; r: number[]; load: number }

// ---------------------------------------------------------------------------------------------------- the grower

/**
 * One tree, written into `out` (TEXELS of rgba) in units of its own height and crown radius. Specimen 0 grew in the open and
 * kept its low boughs; the last grew in a closed wood and lost them.
 */
export function grow(kind: Species, seed: number, out: Float32Array, at: number): void {
  const sp = { ...kind, base: kind.base * (kind.form === 'limbs' && kind.base < 0.38 ? [0.45, 0.90, 1.30] : [0.9, 1, 1.1])[seed % 3] };
  const r = mulberry(sp.id * 977 + seed * 131 + 7), cards: Card[] = [], limbs: Limb[] = [];
  const H = sp.h, RR = sp.r;
  // the crown's outline is pushed in and out by a few slow waves round it and up it
  const w = Array.from({ length: 4 }, (_, i) => [1 + (i % 3), 1.5 + r() * 4, r() * 6.28, r() * 6.28, 0.5 + r() * 0.5]);
  const lobe = (a: number, t: number) => 1 + sp.uneven * 0.42 * (w.reduce((s, q) => s + Math.sin(a * q[0] + q[2]) * Math.sin(t * q[1] * 2 + q[3]) * q[4], 0) - 0.25);
  const outline = (t: number) => (t < sp.peak ? (1 - ((sp.peak - t) / sp.peak) ** sp.low) ** (1 / sp.low) : (1 - Math.min(1, (t - sp.peak) / (1 - sp.peak)) ** sp.high) ** (1 / sp.high));
  const bend = r() * 6.28, lean = sp.lean * H * (0.5 + r()), wob = [r() * 6.28, r() * 6.28];
  const heart = (y: number): V3 => { // the trunk's line at a height
    const t = y / H, s = lean * t + Math.sin(t * 5 + wob[0]) * 0.012 * H * t, q = Math.sin(t * 7 + wob[1]) * 0.010 * H * t;
    return [Math.cos(bend) * s - Math.sin(bend) * q, y, Math.sin(bend) * s + Math.cos(bend) * q];
  };

  let trunk: V3[] = [], trunkR: number[] = [];
  const top = H * Math.min(sp.leader, 0.985);
  for (let i = 0; i < RINGS; i++) {
    const f = (i / (RINGS - 1)) ** 1.25, y = -0.02 * H + (top + 0.02 * H) * f;
    trunk.push(heart(y));
  }

  if (sp.form === 'limbs' || sp.form === 'bush') {
    // clumps of leaf spread through the crown, each as far from the rest as chance allows
    const clumps: { c: V3; r: number; t: number }[] = [];
    const inside = (t: number, a: number, k: number): V3 => {
      const y = H * (sp.base + (1 - sp.base) * t), q = RR * outline(t) * Math.max(0.35, lobe(a, t)) * k, o = heart(y);
      return [o[0] + Math.cos(a) * q, y, o[2] + Math.sin(a) * q];
    };
    const flatY = (H * (1 - sp.base)) / (RR * 2); // so spacing is even in a tall crown too
    for (let i = 0; i < sp.clumps; i++) {
      let best: V3 | null = null, far = -1, bt = 0;
      for (let k = 0; k < 14; k++) {
        const t = 0.05 + 0.86 * r(), a = r() * 6.2832, c = inside(t, a, (sp.form === 'bush' ? 0.72 : 0.78) * Math.sqrt(0.10 + 0.9 * r()));
        if (r() > outline(t) + 0.25) continue;
        let d = 1e9;
        for (const o of clumps) d = Math.min(d, Math.hypot(c[0] - o.c[0], (c[1] - o.c[1]) / Math.sqrt(flatY), c[2] - o.c[2]) / (0.7 + o.r / RR));
        if (d > far) { far = d; best = c; bt = t; }
      }
      if (best) clumps.push({ c: best, r: RR * sp.clump * (0.70 + r() * 0.65) * (1 - 0.35 * bt), t: bt });
    }
    if (sp.leader > 0.9) for (const [t, q] of [[0.985, 0.45], [0.93, 0.6], [0.87, 0.75]]) clumps.push({ c: inside(t, r() * 6.28, 0.25), r: RR * sp.clump * q, t });
    // the skeleton: every clump is reached from the nearest wood below it
    interface Node { p: V3; d: V3; limb: number; k: number; run: number }
    const nodes: Node[] = [];
    if (sp.stems > 1) for (let i = 0; i < sp.stems; i++) {
      const a = (i / sp.stems) * 6.283 + r(), q = RR * 0.16 * Math.sqrt(r());
      nodes.push({ p: [Math.cos(a) * q, -0.01 * H, Math.sin(a) * q], d: norm([Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5]), limb: -1, k: 0, run: 0 });
    } else for (let i = 0; i < 26; i++) {
      const f = i / 25, y = H * sp.base * 0.72 + (top - H * sp.base * 0.72) * f;
      nodes.push({ p: heart(y), d: [0, 1, 0], limb: -1, k: Math.round(((y + 0.02 * H) / (top + 0.02 * H)) ** 0.8 * (RINGS - 1)), run: y * 0.2 });
    }
    const order = clumps.map((c, i) => ({ i, d: Math.hypot(c.c[0], c.c[2]) + Math.abs(c.c[1] - Math.min(c.c[1], top)) })).sort((a, b) => a.d - b.d);
    for (const { i } of order.slice(0, LIMBS)) {
      const c = clumps[i].c;
      let best = nodes[0], cost = 1e9;
      for (const n of nodes) {
        const d = sub(c, n.p), l = len(d) + 1e-3, rise = d[1] / l;
        const q = l * (1 + 2.2 * Math.max(0, sp.climb + 0.08 - rise) + 0.6 * Math.max(0, rise - 0.93)) + 0.22 * n.run + (n.limb < 0 ? 0 : 0.10 * RR);
        if (q < cost) { cost = q; best = n; }
      }
      const d = sub(c, best.p), l = len(d), out2 = norm([d[0] + 1e-4, d[1] * (sp.climb < 0.1 ? 0.7 : 0.35), d[2]]);
      const st = norm(add(add([out2[0], out2[1], out2[2]], best.d, best.limb < 0 ? 0.25 : 0.7), dir(r), 0.22));
      const m = add(add(best.p, st, l * 0.5), dir(r), l * 0.06), p: V3[] = [];
      for (let k = 0; k < LRINGS; k++) {
        const t = k / (LRINGS - 1), a = (1 - t) * (1 - t), b = 2 * t * (1 - t), e = t * t;
        p.push([best.p[0] * a + m[0] * b + c[0] * e, best.p[1] * a + m[1] * b + c[1] * e, best.p[2] * a + m[2] * b + c[2] * e]);
      }
      const li = limbs.length;
      limbs.push({ p, r: [], load: 0 });
      parents.push(best);
      for (let k = 1; k < LRINGS; k++) nodes.push({ p: p[k], d: norm(sub(p[k], p[k - 1])), limb: li, k, run: best.run + (l * k) / (LRINGS - 1) });
      // what a limb carries, its forebears carry too
      const own = clumps[i].r ** 2;
      let q: Node | null = best;
      limbs[li].load += own;
      while (q && q.limb >= 0) { limbs[q.limb].load += own; q = parents[q.limb]; }
    }
    const all = clumps.reduce((s, c) => s + c.r ** 2, 0), foot = sp.stems > 1 ? sp.trunk * Math.sqrt(sp.stems) : sp.trunk;
    limbs.forEach((l, i) => {
      const q = parents[i], room = q.limb >= 0 ? limbs[q.limb].r[Math.min(q.k, LRINGS - 1)] * 0.92 : 1e9;
      const r0 = Math.min(room, foot * Math.sqrt(l.load / all) * 0.95);
      for (let k = 0; k < LRINGS; k++) l.r.push(r0 * (1 - 0.72 * (k / (LRINGS - 1)) ** 0.8));
    });
    parents.length = 0;
    // sprays on every clump, most of them on its outside
    const share = clumps.map((c) => c.r ** 2 * (0.75 + r() * 0.5)), sum = share.reduce((a, b) => a + b, 0);
    clumps.forEach((cl, i) => {
      const n = Math.round((sp.cards * share[i]) / sum), shade = r(), o = heart(cl.c[1]);
      const away = norm([cl.c[0] - o[0], (cl.t - 0.42) * RR * 1.4, cl.c[2] - o[2]]);
      for (let k = 0; k < n; k++) {
        let d = dir(r);
        if (d[1] < -0.25 && r() < 0.6) d = [d[0], -d[1] * 0.7, d[2]];
        const rad = cl.r * (0.25 + 0.80 * Math.sqrt(r()));
        const p: V3 = [cl.c[0] + d[0] * rad, cl.c[1] + d[1] * rad * sp.flat, cl.c[2] + d[2] * rad];
        spray(p, norm(add(add(add(d, away, 0.55), [0, 1, 0], sp.lift * 1.3), dir(r), 0.65)), 0.55 * shade + 0.45 * r(), 0.45 + 0.5 * cl.t, norm(add(d, away, 0.5)));
      }
    });
  } else if (sp.form === 'spire') {
    // boughs in loose whorls: long, sagging and lifting again at the tip; some short, some gone
    const y0 = H * (sp.base + r() * 0.06), boughs = 200, big: { l: Limb; L: number }[] = [];
    for (let i = 0; i < boughs; i++) {
      const f = ((i + r() * 1.3) / boughs) ** 0.95, y = y0 + (H * 0.985 - y0) * Math.min(f, 0.995), a = i * 2.39996 + (r() - 0.5) * 1.1, t = (y - y0) / (H - y0);
      let L = RR * ((1 - t) ** (1 / 1.12) * lobe(a, t) * (0.70 + r() * 0.45) + 0.035) * (t < 0.10 ? 0.55 + 4.5 * t : 1);
      if (r() < 0.10 * sp.uneven * 2) L *= 0.45;
      const o = heart(y), dx = Math.cos(a), dz = Math.sin(a), sag = (0.16 + 0.30 * (1 - t)) * (0.75 + r() * 0.5) * (t > 0.86 ? -1.6 : 1), up = 0.20 + r() * 0.14;
      const pt = (s: number): V3 => [o[0] + dx * L * s, y - L * (sag * s * 1.25 - up * s * s * s), o[2] + dz * L * s];
      const p = ALONG.map((s) => pt(s * 0.92));
      big.push({ L, l: { p, r: ALONG.map((s) => (1 - 0.8 * s) * (0.010 * L + 0.006)), load: L } });
      const n = Math.max(3, Math.round(4 + 10 * (L / RR))), shade = r();
      for (let k = 0; k < n; k++) {
        const s = 1 - 0.93 * ((k + r() * 0.8) / n) ** 0.9, side = k % 2 ? 1 : -1, q = pt(s), e = pt(Math.min(1.05, s + 0.12)), ax = norm(sub(e, q));
        const sz = sp.size * (0.30 + 0.80 * Math.min(1, L / RR + 0.05)) * (0.8 + r() * 0.4) * (0.75 + 0.35 * (1 - s) * 2);
        if (k === 0 || r() < 0.24) { // out along the bough, and what hangs from it
          const hang = k > 0, v = norm(add(ax, [0, -1, 0], hang ? 0.55 : 0)), u = hang ? square([0, 1, 0], v) : square([-dz, (r() - 0.5) * 0.5, dx], v);
          put(add(q, v, sz * 0.35), u, v, sz * (hang ? 0.85 : 0.9), sz * 0.72, 0.45 * shade + 0.55 * r(), 0.35 + 0.4 * s);
        } else {
          const v = norm([ax[0] * 0.75 - dz * side * 0.85, ax[1] - 0.10 - r() * 0.22, ax[2] * 0.75 + dx * side * 0.85]);
          put(add(q, v, sz * 0.72), square([-v[2], (r() - 0.5) * 0.7, v[0]], v), v, sz, sz * 0.70, 0.45 * shade + 0.55 * r(), 0.35 + 0.4 * s);
        }
      }
    }
    for (let k = 0; k < 9; k++) put(heart(H * (0.94 + 0.045 * r())), norm([r() - 0.5, 0, r() - 0.5]), norm([(r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5]), sp.size * 0.42, sp.size * 0.20, r(), 0.8);
    big.sort((a, b) => b.L - a.L);
    for (const b of big.slice(0, LIMBS)) limbs.push(b.l);
  } else if (sp.form === 'column') {
    for (let k = 0; k < sp.cards; k++) {
      const t = r() ** 0.85, a = r() * 6.2832, y = H * (sp.base + (0.965 - sp.base) * t), o = heart(y), q = RR * outline(t) * lobe(a, t) * (0.30 + 0.60 * Math.sqrt(r()));
      const ox = Math.cos(a), oz = Math.sin(a);
      spray([o[0] + ox * q, y, o[2] + oz * q], norm(add([ox * 0.42, 1, oz * 0.42], dir(r), 0.28)), r(), 0.5 * t);
    }
    for (let k = 0; k < 14; k++) spray(heart(H * (0.92 + 0.04 * r())), norm(add([0, 1, 0], dir(r), 0.12)), r(), 0.6);
  } else {
    palm();
  }

  // trunk: thick at the foot, thinning with what is left to carry
  for (let i = 0; i < RINGS; i++) {
    const y = trunk[i][1], t = Math.max(0, y) / top, flare = 1 + 0.55 * Math.exp(-Math.max(0, y) / (sp.trunk * 2.2));
    const taper = sp.form === 'palm' ? 1 - 0.28 * t : sp.leader > 0.9 ? 1 - 0.95 * t ** 1.1 : 1 - (sp.form === 'bush' ? 0.8 : 0.52) * t;
    trunkR.push(sp.trunk * flare * Math.max(taper, 0.03) * (sp.form === 'bush' ? 0.8 : 1));
  }

  write();

  // -- helpers that share the tree --
  function put(c: V3, u: V3, v: V3, half: number, wide: number, tone: number, sway: number, cell = sp.cell, slice = 0, n?: V3, out?: V3): void {
    if (cards.length < CARDS) cards.push({ c, u: [u[0] * wide, u[1] * wide, u[2] * wide], v: [v[0] * half, v[1] * half, v[2] * half], tone, sway, cell, slice, n, out });
  }
  function spray(p: V3, v: V3, tone: number, sway: number, out?: V3): void {
    const s = 0.72 + r() * 0.56, u = square(dir(r), v);
    put(add(p, v, sp.size * s * 0.45), u, v, sp.size * s, sp.wide * s, tone, sway, sp.cell, 0, undefined, out);
  }
  function palm(): void {
    const crown = heart(top), n = 44, SEG = 5;
    for (let i = 0; i < n; i++) {
      const f = i / n, a = i * 2.39996 + (r() - 0.5) * 0.3, dx = Math.cos(a), dz = Math.sin(a), old = f > 0.86;
      // young ones stand, older ones arch, the oldest hang against the trunk
      const el = old ? -1.05 : 1.25 - f * 1.55, L = RR * (old ? 0.62 : 1.12) * (0.88 + r() * 0.24), fall = old ? 0.35 : 0.85 + 0.5 * f;
      let p: V3 = [crown[0] + dx * 0.08, crown[1], crown[2] + dz * 0.08], e = el, roll = (r() - 0.5) * 0.6;
      for (let s = 0; s < SEG; s++) {
        const q: V3 = [p[0] + dx * Math.cos(e) * (L / SEG), p[1] + Math.sin(e) * (L / SEG), p[2] + dz * Math.cos(e) * (L / SEG)], v = norm(sub(q, p));
        const u0: V3 = [-dz, 0, dx], nn = cross(u0, v), m: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], up = nn[1] > 0 ? 1 : -1, tone = old ? 0 : 0.25 + r() * 0.55;
        for (const fold of [-0.42, 0.42]) put(m, norm(add(u0, nn, roll + fold)), v, (L / SEG) * 0.505, sp.wide * RR * 0.36, tone, 0.4 + s * 0.12, sp.cell, 1 + s, norm(add(add([dx * 0.35, 0.8, dz * 0.35], nn, 0.5 * up), u0, fold * up)));
        p = q;
        e -= (fall / SEG) * (1 + s * 0.35);
        roll *= 1.15;
      }
    }
    for (let k = 0; k < 40; k++) { // the stubs of old fronds under the crown
      const a = r() * 6.283, y = top - r() * 0.9;
      limbsStub(a, y);
    }
  }
  function limbsStub(a: number, y: number): void {
    if (limbs.length >= LIMBS) return;
    const o = heart(y), q = sp.trunk * 0.7, dx = Math.cos(a), dz = Math.sin(a);
    limbs.push({ p: ALONG.map((s) => [o[0] + dx * (q + 0.30 * s), y + 0.34 * s, o[2] + dz * (q + 0.30 * s)] as V3), r: ALONG.map((s) => 0.05 - 0.038 * s ** 2), load: 1 });
  }

  /** How open each spray is to the sky, found by looking out through the crown it is in; then everything into the texture. */
  function write(): void {
    const n = 14, grid = new Float32Array(n * n * n), lo: V3 = [-RR * 1.35, -0.02 * H, -RR * 1.35], sz: V3 = [(RR * 2.7) / n, (H * 1.06) / n, (RR * 2.7) / n];
    const cellOf = (p: V3) => {
      const x = Math.floor((p[0] - lo[0]) / sz[0]), y = Math.floor((p[1] - lo[1]) / sz[1]), z = Math.floor((p[2] - lo[2]) / sz[2]);
      return x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= n ? -1 : (y * n + z) * n + x;
    };
    const vol = sz[0] * sz[1] * sz[2];
    for (const c of cards) { const i = cellOf(c.c); if (i >= 0) grid[i] += (len(c.u) * len(c.v) * 4 * 0.5 * 0.5) / vol; } // leaf area facing any one way, per metre
    const looks: { d: V3; w: number }[] = [];
    for (let i = 0; i < 14; i++) { const y = 1 - (i + 0.5) / 14 * 1.45, a = i * 2.39996, q = Math.sqrt(1 - y * y); looks.push({ d: [q * Math.cos(a), y, q * Math.sin(a)], w: 0.35 + 0.65 * Math.max(0, y) }); }
    const step = Math.max(sz[0], RR * 0.16), W = looks.reduce((s, q) => s + q.w, 0);
    const open = (p: V3): { n: V3; o: number } => {
      const s: V3 = [0, 0, 0];
      let o = 0;
      for (const { d, w } of looks) {
        let depth = 0;
        for (let k = 0.6; k < 9; k++) {
          const i = cellOf(add(p, d, step * k));
          if (i < 0) break;
          depth += grid[i] * step;
          if (depth > 6) break;
        }
        const t = Math.exp(-0.85 * depth) * w;
        o += t;
        s[0] += d[0] * t; s[1] += d[1] * t; s[2] += d[2] * t;
      }
      return { n: norm(add(s, [0, 1e-3, 0])), o: o / W };
    };
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    const scale = Math.cbrt(H * RR * RR);
    cards.forEach((c, i) => {
      const k = (at + i * CARD_TEXELS) * 4, q = open(c.c), face = c.n ?? (c.out ? norm(add(q.n, c.out, 0.9)) : q.n);
      out.set([c.c[0] / RR, c.c[1] / H, c.c[2] / RR, pack3(q.o, c.tone, c.sway),
        c.u[0] / scale, c.u[1] / scale, c.u[2] / scale, c.cell + 64 * c.slice, c.v[0] / scale, c.v[1] / scale, c.v[2] / scale, packDir(face)], k);
    });
    const tube = (p: V3[], rr: number[], o: number, sway: number) => { let side = dir(r), run = 0; p.forEach((q, i) => {
      const t = norm(sub(p[Math.min(i + 1, p.length - 1)], p[Math.max(i - 1, 0)])), k = (at + o + i * RING_TEXELS) * 4;
      // one seam all the way along: each ring's first side is the last ring's, turned as little as may be
      side = square(side, t);
      if (i) run += len(sub(q, p[i - 1]));
      out.set([q[0] / RR, q[1] / H, q[2] / RR, rr[i] / scale, packDir(t), pack3(open(q).o, 0, sway * (q[1] / H)), run / scale, packDir(side)], k);
    }); };
    tube(trunk, trunkR, TRUNK_AT, 0.25);
    // thickest first, so that the first few are the ones that show from far off
    limbs.sort((a, b) => b.r[0] * len(sub(b.p[LRINGS - 1], b.p[0])) - a.r[0] * len(sub(a.p[LRINGS - 1], a.p[0])));
    limbs.slice(0, LIMBS).forEach((l, i) => tube(l.p, l.r, LIMB_AT + i * LRINGS * RING_TEXELS, 0.4));
  }
}

/** How many trees stand in a grove, and how much broader it is than one of them: more of the slender ones. */
export const stand = (sp: Species): { many: number; wide: number } => (sp.r / sp.h < 0.22 ? { many: 19, wide: 4.2 } : { many: 7, wide: 2.6 });
/**
 * A clump of one kind's specimens written as if it were one tree, for woods too far off to count the trees in: the same
 * number of sprays shared among them, their trunks as its limbs. `from` says where the specimens begin.
 */
export function grove(sp: Species, from: number[], out: Float32Array, at: number): void {
  const { many: STAND, wide: GROVE } = stand(sp);
  const r = mulberry(sp.id * 31 + 3), s0 = Math.cbrt(sp.h * sp.r * sp.r), sg = Math.cbrt(sp.h * (sp.r * GROVE) ** 2), n = Math.floor(sp.cards / STAND), big = STAND ** 0.44;
  const open = (v: number): V3 => { const a = Math.floor(v / 65536), b = Math.floor((v - a * 65536) / 256); return [a / 255, b / 255, (v - a * 65536 - b * 256) / 255]; };
  for (let j = 0; j < STAND; j++) {
    const src = from[j % 2 ? 1 : from.length - 1], outer = j > 6 ? 2 : j ? 1 : 0;
    const a = ((outer > 1 ? j - 7 + 0.5 : j - 1) / (outer > 1 ? 12 : 6)) * 6.283 + (r() - 0.5) * (0.6 / Math.max(1, outer)), q = sp.r * 1.62 * outer * (0.88 + 0.24 * r()), ox = Math.cos(a) * q, oz = Math.sin(a) * q;
    const tall = j === 1 ? 1 : 0.74 + 0.25 * r(), wide = 0.92 + 0.26 * r(), turn = r() * 6.283, cs = Math.cos(turn), sn = Math.sin(turn), k = (Math.cbrt(tall * wide * wide) * s0) / sg;
    const spin = (x: number, y: number, z: number): V3 => [x * cs - z * sn, y, x * sn + z * cs];
    const dirOf = (v: number) => { const d = open(v); return packDir(spin(d[0] * 2 - 1, d[1] * 2 - 1, d[2] * 2 - 1)); };
    const foot = (o: number): V3 => { const p = spin(out[o] * sp.r * wide, out[o + 1] * tall, out[o + 2] * sp.r * wide); return [(p[0] + ox) / (sp.r * GROVE), p[1], (p[2] + oz) / (sp.r * GROVE)]; };
    const shade = (v: number, y: number) => { const o = open(v); return pack3(o[0] * (j ? 0.62 : 0.40) + o[0] * (j ? 0.38 : 0.60) * Math.min(1, Math.max(0, y) * 1.15) ** 1.5, o[1], o[2]); };
    for (let i = 0; i < n; i++) {
      const o = (src + i * CARD_TEXELS) * 4, w = (at + (i * STAND + j) * CARD_TEXELS) * 4, p = foot(o), m = k * big;
      const u = spin(out[o + 4], out[o + 5], out[o + 6]), v = spin(out[o + 8], out[o + 9], out[o + 10]);
      out.set([...p, shade(out[o + 3], p[1]), u[0] * m, u[1] * m, u[2] * m, out[o + 7], v[0] * m, v[1] * m, v[2] * m, dirOf(out[o + 11])], w);
    }
    const ring = (o0: number, w0: number) => {
      const o = (src + o0) * 4, w = (at + w0) * 4, p = foot(o);
      out.set([...p, out[o + 3] * k, dirOf(out[o + 4]), shade(out[o + 5], p[1]), out[o + 6] * k, dirOf(out[o + 7])], w);
    };
    if (!j) for (let i = 0; i < RINGS; i++) ring(TRUNK_AT + i * RING_TEXELS, TRUNK_AT + i * RING_TEXELS);
    else for (let i = 0; i < LRINGS; i++) ring(TRUNK_AT + Math.round((i * (RINGS - 1)) / (LRINGS - 1)) * RING_TEXELS, LIMB_AT + ((j - 1) * LRINGS + i) * RING_TEXELS);
    for (let l = 0; l < Math.floor((LIMBS + 1) / STAND) - 1; l++) for (let i = 0; i < LRINGS; i++) ring(LIMB_AT + (l * LRINGS + i) * RING_TEXELS, LIMB_AT + ((STAND - 1 + l * STAND + j) * LRINGS + i) * RING_TEXELS);
  }
}

/** Kinds that drop their leaves, and what they turn first: r, g, b of the leaf, and how far each tree goes its own way. */
const TURNS: Record<number, Rgb[]> = {
  0: [[0.30, 0.135, 0.020], [0.25, 0.060, 0.016], [0.20, 0.110, 0.030], [0.32, 0.200, 0.030]], 4: [[0.26, 0.110, 0.025], [0.22, 0.060, 0.022]],
  5: [[0.38, 0.260, 0.026], [0.33, 0.200, 0.022]], 6: [[0.42, 0.280, 0.022], [0.38, 0.210, 0.020]], 12: [[0.27, 0.190, 0.040], [0.22, 0.140, 0.040]],
  15: [[0.29, 0.195, 0.045], [0.24, 0.135, 0.040], [0.20, 0.170, 0.045]], 16: [[0.40, 0.290, 0.030], [0.33, 0.220, 0.030]], 17: [[0.44, 0.320, 0.028]], 18: [[0.30, 0.085, 0.022], [0.33, 0.140, 0.022], [0.20, 0.035, 0.020]],
  22: [[0.52, 0.370, 0.018], [0.48, 0.350, 0.024]], 23: [[0.30, 0.150, 0.026], [0.26, 0.085, 0.022], [0.33, 0.215, 0.030]],
};
for (const [id, t] of Object.entries(TURNS)) SPECIES[+id].turns = t;
export const turning = (sp: Species, k: number): Rgb | null => sp.turns?.[Math.floor(k * sp.turns.length) % sp.turns.length] ?? null;
/** The same kind with its leaves down: a haze of twigs, grey-brown, that lets most of the sky through. */
export const bared = (sp: Species): Species => ({ ...sp, cell: CELL.bare, leaf: sp.id === 12 ? [0.185, 0.130, 0.080] : [0.165, 0.145, 0.125], through: 0.04, gloss: 0.12, size: sp.size * 1.25, wide: sp.wide * 1.2, cards: Math.round(sp.cards * (sp.id < 64 ? 0.23 : 0.60)) });
/**
 * A kind that flowers before anything else about it, on the days it does: cherries and pears as the leaves come, jacarandas in
 * the spring of their own half of the world (March near the tropic, May and June further north). Null on any other day.
 */
export function flowering(id: number, lat: number, elevation: number, day: number): Species | null {
  const sp = SPECIES[id], south = (((lat < 0 ? day + 182.5 : day) % 365) + 365) % 365, a = Math.abs(lat) + Math.max(0, elevation) / 125, leafing = 84 + 2 * (a - 35);
  if (id === 18 && a > 28 && south > leafing - 19 && south < leafing + 5) return { ...sp, cell: CELL.blossom, leaf: [0.62, 0.47, 0.50], through: 0.5, gloss: 0.1 };
  const late = lat < 0 ? [108, 162] : lat < 24 ? [45, 105] : [122, 178];
  if (id === 19 && Math.abs(lat) > 14 && Math.abs(lat) < 42 && south > late[0] && south < late[1]) return { ...sp, cell: CELL.blossom, leaf: [0.215, 0.160, 0.335], through: 0.5, gloss: 0.1, cards: Math.round(sp.cards * 0.85) };
  return null;
}
/**
 * How far leaves have turned, whether they are down, and how new they are, 0 to 1 each. Spring comes a day and a half later at first, and
 * three by the Arctic, and autumn's colour under two days sooner, for every degree toward the pole, and 125 m up the hill counts as a degree.
 * Europe has the Gulf Stream at its door: where the German weather service has beeches color about 12 October and drop their leaves in the first days of November, New England
 * as far north is bare by then; the lead is gone by Lapland and by Moscow. Japan lies in a warm sea that keeps its autumn back: its weather service has the maples of Kyoto red about the first of December, Tokyo's on 28 November, Sapporo's at the end of October.
 */
export function season(lat: number, elevation: number, day: number, lon = 0): { autumn: number; bare: number; fresh: number } {
  const a = Math.abs(lat) + Math.max(0, elevation) / 125, d = (((lat < 0 ? day + 182.5 : day) % 365) + 365) % 365;
  if (a < 28) return { autumn: 0, bare: 0, fresh: 0 };
  const japan = lat > 28 && lat < 46 && lon > 129.3 && lon < 146, mild = lat > 34 && lon > -12 && lon < 45 ? 17 * Math.min(1, Math.max(0, (66 - lat) / 12)) * Math.min(1, (45 - lon) / 30) : 0;
  const peak = japan ? 326 - 3.6 * (a - 35) : 314 - 1.7 * (a - 35) + mild, leafing = 84 + 1.35 * (a - 35) + 0.022 * (a - 35) ** 2, ramp = (x: number, s: number, e: number) => Math.min(1, Math.max(0, (x - s) / (e - s)));
  return { autumn: d > 200 ? ramp(d, peak - 22, peak + 4) : 0, bare: d > 200 ? ramp(d, peak + 8, peak + 22) : 1 - ramp(d, leafing - 12, leafing + 6), fresh: d > 200 ? 0 : 1 - ramp(d, leafing + 12, leafing + 45) };
}
export type Leaves = 'bare' | 'young' | 'full' | 'turning';
/** The time of year that a tree shows which was seen to stand like that. */
export const STATES: Record<Leaves, ReturnType<typeof season>> = { bare: { autumn: 0, bare: 1, fresh: 0 }, young: { autumn: 0, bare: 0, fresh: 1 }, full: { autumn: 0, bare: 0, fresh: 0 }, turning: { autumn: 0.75, bare: 0, fresh: 0 } };
/** How many days this year's autumn is ahead of the usual one, by how far it had come in a photo of the world's own day; two weeks at most, and none where nothing is told. */
export function ahead(doc: { anchor: { lat: number; lon: number }; time: { utc: string }; trees?: { turned?: [number, number] } }): number {
  const { lat, lon } = doc.anchor, turned = doc.trees?.turned;
  if (!turned) return 0;
  const t = new Date(doc.time.utc), day = (t.getUTCMonth() + t.getUTCDate() / 31) * 30.42;
  let best = 0, off = Infinity;
  for (let d = -14; d <= 14; d++) { // of days that look alike the one nearest the usual
    const miss = Math.abs(season(lat, turned[1], day + d, lon).autumn - turned[0]) + Math.abs(d) * 0.001;
    if (miss < off) { off = miss; best = d; }
  }
  return best;
}
const parents: { p: V3; d: V3; limb: number; k: number; run: number }[] = [];
