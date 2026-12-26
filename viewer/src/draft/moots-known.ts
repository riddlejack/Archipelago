// HALLS THAT EVERYBODY KNOWS FROM PICTURES: what no rule can tell of them and hardly any map does. How high their walls and towers stand, where their doors and rows of
// windows are, which stone they are of. Read off photographs against the map's own lengths, in metres over the ground and along the wall from its left end as one looks
// at it. Everything not told here is as moots.ts builds it for the region.
import type { Frame } from './frame';
import type { Shape } from './plot';

export type P2 = readonly [number, number];
type RGB = readonly [number, number, number];
/** A row of windows: how high its sills lie, how high and wide one is, of how many lights; where their middles are, or how far apart; how much of its breadth the arch rises
 *  over them; `gable`: a pointed hood of stone; `bare`: the lights have no arch in common; from and to where along the wall. */
export interface Row { y: number; high: number; wide: number; lights: number; at?: readonly number[]; step?: number; rise?: number; gable?: boolean; bare?: boolean; from?: number; to?: number }
/** What people go in by. `deep`: it stands open, a vault so many metres deep; `splay`: how broad the carved ring round it is; `steps`: under it; `frame`: a front of stone of so
 *  many metres' height with a statue over the door; `up`: how high its sill lies */
export interface Gate { at: number; wide: number; high: number; rise: number; deep?: number; splay?: number; steps?: number; up?: number; frame?: number }
/** One side of a hall, by the way it looks (degrees from north). `arches`: men walk or trade under them. `arms`: the coats of arms of those who ruled there. */
export interface Front { faces: number; within?: number; rows: readonly Row[]; strings?: readonly number[]; gates?: readonly Gate[]; arches?: { wide: number; high: number; step: number; rise: number; from?: number; to?: number; /** half columns between them */ columns?: boolean }; arms?: { y: number; many: number }; /** a balcony all along it, from which the town was spoken to: how high its floor lies */ balcony?: number }
export type Crown = 'eaves' | 'arches' | 'frieze' | 'flat' | 'walk' | 'rail';
export type Head = 'cage' | 'siena' | 'columns' | 'stages' | 'lantern' | 'frame';
/** `from`: where its shaft ends and its head begins; `dial`: how high, how big, which way */
export interface Bells { at: P2; /** half its breadth, where the map draws none */ half?: number; from: number; tip: number; head: Head; dial?: readonly [number, number, number]; /** its stone, if not the hall's */ wall?: RGB }
export interface Hall {
  /** a spot inside its outline, and in those of pieces that belong to it */
  at: P2; also?: readonly P2[];
  high: number; crown?: Crown; round?: boolean;
  /** its stone and what is carved of a better one; whether it is smooth; and what its foot is of, up to where */
  wall?: RGB; trim?: RGB; smooth?: boolean; brick?: boolean; foot?: { to: number; wall: RGB };
  fronts?: readonly Front[]; bells?: readonly Bells[];
  /** a block that stands higher than the rest: a spot in it, how high; a disc with a sun on it, how high, how big, which way */
  block?: { at: P2; high: number; sun?: readonly [number, number, number]; cots?: number };
  /** how far it goes back from its front, and how high stands what was built on behind, which has neither teeth nor walk */
  deep?: readonly [number, number];
  /** a clock on its wall: how far along, how high, how big, which way */
  clock?: readonly [number, number, number, number];
  /** marble figures before the door, over life size */
  giants?: { front: number; at: readonly number[]; out: number };
}
/** What stands before one and is on no map as what it is. `fan`: round steps up to a door, from the wall they lean on, with a terrace to one side and a stair to a balcony
 *  over arches to the other; how far each reaches from the door. `basin`: a fountain of two basins and a bowl of bronze; `giant`: a pool with eight sides round a sea god of marble. `r`: how far out it reaches */
export interface Extra { at: P2; is: 'fan' | 'basin' | 'giant'; r: number; high: number; faces: number; left?: number; right?: number }

const PALE: RGB = [0.57, 0.485, 0.385], ROSE: RGB = [0.54, 0.38, 0.295];
/** The limestone of San Gimignano's towers. */
export const GRAY: RGB = [0.42, 0.375, 0.315];
export const HALLS: readonly Hall[] = [
  { // Palazzo Pubblico, Siena (as photocopy/marvels/siena.py has it)
    at: [43.31806, 11.33207], high: 25, block: { at: [43.31806, 11.331996], high: 33.6, sun: [28.7, 2.05, 315], cots: 5 },
    bells: [{ at: [43.31828, 11.332194], from: 62.6, tip: 87.3, head: 'siena', dial: [31, 2.35, 315] }],
  },
  { // Palazzo Vecchio, Florence: as high as it is broad
    at: [43.76926, 11.256346], high: 40.5, crown: 'walk', deep: [30, 31], giants: { front: 262, at: [16.6, 23.6], out: 2.6 },
    fronts: [{ faces: 262, rows: [{ y: 14.2, high: 4.1, wide: 2.5, lights: 2, step: 5.6 }, { y: 23.6, high: 4.1, wide: 2.5, lights: 2, step: 5.6 }, { y: 7.6, high: 1.2, wide: 0.9, lights: 1, step: 5.6 }], strings: [13.6, 23], gates: [{ at: 20.1, wide: 3.1, high: 5.6, rise: 0.5, splay: 0.9, steps: 4 }] }],
    bells: [{ at: [43.769296, 11.255998], from: 66, tip: 94, head: 'columns', dial: [48.6, 1.9, 262] }],
  },
  { // Palazzo dei Priori, Volterra, the oldest of them, of 1239
    at: [43.401845, 10.859474], high: 26.8, crown: 'flat', round: true, wall: [0.37, 0.3, 0.205], trim: [0.34, 0.28, 0.2],
    fronts: [
      { faces: 65, strings: [9.4, 16.8], arms: { y: 7.3, many: 13 }, gates: [{ at: 11.5, wide: 2.1, high: 4.3, rise: 0.62, splay: 0.45 }],
        rows: [{ y: 9.7, high: 3.1, wide: 2.05, lights: 2, rise: 0.6, at: [3.2, 7, 10.7, 15.2, 26.6] }, { y: 17.1, high: 2.6, wide: 1.75, lights: 2, rise: 0.6, at: [5.7, 14.2, 24.8] }, { y: 22.4, high: 2, wide: 1.45, lights: 2, rise: 0.6, at: [5.9, 14, 25.2] }, { y: 4.3, high: 1.7, wide: 0.9, lights: 1, rise: 0, at: [5.2, 17.6, 25.4] }] },
      { faces: 65, within: 181, strings: [9.4, 16.8], rows: [{ y: 9.7, high: 3.1, wide: 2.05, lights: 2, rise: 0.6, step: 10 }, { y: 17.1, high: 2.6, wide: 1.75, lights: 2, rise: 0.6, step: 10 }, { y: 22.4, high: 2, wide: 1.45, lights: 2, rise: 0.6, step: 10 }, { y: 4.3, high: 1.7, wide: 0.9, lights: 1, rise: 0, step: 10 }] }],
    bells: [{ at: [43.401899, 10.859476], half: 2.7, from: 33, tip: 45, head: 'stages' }], clock: [17.6, 24.6, 1.15, 65],
  },
  { // Palazzo dei Priori, Perugia: smooth pale stone from Assisi, its door over a fan of steps
    at: [43.11174, 12.388554], high: 25.7, crown: 'frieze', wall: PALE, trim: ROSE, smooth: true,
    fronts: [
      { faces: 14, strings: [10.9, 17.1], gates: [{ at: 9.1, wide: 3.1, high: 5.9, rise: 0.8, splay: 1.5, up: 4.7 }],
        rows: [{ y: 17.35, high: 3.6, wide: 2.35, lights: 3, rise: 0.6, gable: true, at: [4.5, 9, 13.4, 20.4, 24.9] }, { y: 19.4, high: 2.1, wide: 1.25, lights: 1, rise: 0.5, at: [17.7, 27.7] }, { y: 7.6, high: 2.6, wide: 2.1, lights: 3, bare: true, at: [4.5, 13.6] }] },
      { faces: 104, within: 60, strings: [10.9, 17.1], arches: { wide: 1.9, high: 3.6, step: 3.5, rise: 0.7 }, rows: [{ y: 17.35, high: 3.6, wide: 2.35, lights: 3, rise: 0.6, gable: true, step: 4.3 }, { y: 7.9, high: 2.7, wide: 1.9, lights: 3, bare: true, step: 3.5 }] },
      { faces: 239, within: 80, strings: [10.9, 17.1], rows: [{ y: 17.35, high: 3.4, wide: 2.1, lights: 2, rise: 0.6, step: 6 }, { y: 7.9, high: 2.2, wide: 1.2, lights: 1, rise: 0.5, step: 6 }] }],
    bells: [{ at: [43.11155, 12.38858], half: 2.5, from: 32.5, tip: 39.5, head: 'frame' }],
  },
  { // Palazzo d'Accursio, Bologna: arches at its left, the pope's great door, windows of baked clay
    at: [44.494, 11.342307], also: [[44.493658, 11.342282]], high: 21, crown: 'frieze', brick: true,
    fronts: [{ faces: 100, strings: [8.3], arches: { wide: 4.2, high: 6.6, step: 5.5, rise: 0.62, to: 16.4 }, gates: [{ at: 21, wide: 3.3, high: 6.4, rise: 0.5, frame: 19 }],
      rows: [{ y: 10.1, high: 2.3, wide: 1.6, lights: 2, rise: 0.4, step: 5.5, to: 16.4 }, { y: 15.2, high: 2.3, wide: 1.6, lights: 2, rise: 0.4, step: 5.5, to: 16.4 }, { y: 9.2, high: 4.7, wide: 2.4, lights: 2, rise: 0.75, step: 4.9, from: 27 }, { y: 16.6, high: 1.5, wide: 1.5, lights: 1, rise: 0.3, step: 4.9, from: 27 }] }],
    bells: [{ at: [44.493644, 11.342202], half: 4.3, from: 31, tip: 46, head: 'lantern', dial: [26.4, 2.3, 100] }],
  },
  { // Palazzo del Podestà, Bologna, which got a new front in 1484
    at: [44.494117, 11.343239], high: 19, crown: 'eaves', wall: [0.39, 0.3, 0.215], trim: [0.5, 0.42, 0.32], smooth: true, foot: { to: 9, wall: [0.47, 0.39, 0.295] },
    fronts: [{ faces: 190, strings: [9, 9.9, 17.4], balcony: 9.9, arches: { wide: 4.4, high: 7.2, step: 6.6, rise: 0.5, columns: true }, rows: [{ y: 10.1, high: 5.4, wide: 2.6, lights: 1, rise: 0.5, step: 6.6 }] }],
  },
  { // Palazzo Vecchio del Podestà, San Gimignano, with the vault where it was cool on the hottest day
    at: [43.467781, 11.043548], high: 13.6, crown: 'flat', wall: [0.4, 0.26, 0.175], brick: true, trim: [0.41, 0.35, 0.26], foot: { to: 7.7, wall: [0.4, 0.34, 0.25] },
    fronts: [{ faces: 255, gates: [{ at: 10.2, wide: 7.6, high: 6.6, rise: 0.5, deep: 7, splay: 0.6 }, { at: 3, wide: 1.9, high: 3, rise: 0.4, splay: 0.4 }], rows: [{ y: 8.4, high: 2.2, wide: 1.5, lights: 1, rise: 0.3, at: [2.6, 6.5, 11] }] },
      { faces: 170, rows: [{ y: 8.4, high: 2.2, wide: 1.5, lights: 1, rise: 0.3, step: 5.4 }, { y: 4, high: 1.4, wide: 0.9, lights: 1, rise: 0.4, step: 5.4 }] }],
    bells: [{ at: [43.467855, 11.043534], half: 2.9, from: 45, tip: 52, head: 'cage', wall: GRAY }], // the Rognosa, over which no family might build
  },
];
/** What stands beside them and has no height on the map. */
const TOWERS: readonly (readonly [number, number, number])[] = [
  [43.468186, 11.04309, 41], [43.468096, 11.043151, 42], // the twins of the Salvucci, San Gimignano, seen against the Chigi's of 30 m
  [43.401872, 10.859344, 13.5], // the back of the cathedral, Volterra, beside its hall
];
/** Families' towers of brick over a foot of stone, and how high that goes. */
export const BRICKED: readonly (readonly [number, number, number])[] = [[43.467956, 11.043408, 10.5]]; // the Chigi's, San Gimignano, of 1280
export const EXTRAS: readonly Extra[] = [
  { at: [43.111918, 12.388624], is: 'fan', r: 7.6, high: 4.7, faces: 14, left: 9.4, right: 21.6 }, // to the door of Palazzo dei Priori, Perugia
  { at: [43.112142, 12.388806], is: 'basin', r: 6.9, high: 6.4, faces: 0 }, // the Fontana Maggiore before it, of 1278
  { at: [43.7696, 11.2559], is: 'giant', r: 5.8, high: 8, faces: 300 }, // Neptune at the corner of Palazzo Vecchio, Florence
];
/** What else one looks at there, and half its breadth: no lamp stands before it. */
export const SHOWN: readonly (readonly [number, number, number])[] = [[43.7696, 11.2559, 3], [43.76921, 11.25555, 13], [43.46770, 11.04348, 6], [43.112142, 12.388806, 6]];
/** Huts and other boxes that the map has where none stands. */
const NONE: readonly P2[] = [
  [44.493793, 11.342736], // on Bologna's great square
  [43.769962, 11.255541], [43.769951, 11.255707], // the awnings of cafés before Palazzo Vecchio, Florence
];

/** The outline of such a thing: along the wall to the right as one looks at it, and out from it. */
export function plan(e: Extra): P2[] {
  if (e.is !== 'fan') return Array.from({ length: 24 }, (_, i) => [-e.r * Math.cos((i * Math.PI) / 12), e.r * Math.sin((i * Math.PI) / 12)] as const);
  const a = Math.acos(3.3 / e.r), arc = Array.from({ length: 13 }, (_, i) => { const t = a + ((Math.PI - 2 * a) * i) / 12 - Math.PI / 2; return [e.r * Math.sin(t), e.r * Math.cos(t)] as const; });
  return [[-(e.left ?? e.r), 0.05], [-(e.left ?? e.r), 3.3], ...arc, [e.right ?? e.r, 3.3], [e.right ?? e.r, 0.05]];
}
const inside = (r: ArrayLike<number>, x: number, z: number): boolean => { let is = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) is = !is; return is; };
const near = (f: Frame, p: P2): boolean => Math.abs(p[0] - f.lat) < 0.02 && Math.abs(p[1] - f.lon) < 0.03;
/** The halls that stand in a draft, each spot in its metres. */
export const known = (f: Frame): { hall: Hall; spots: [number, number][] }[] => HALLS.filter((h) => near(f, h.at)).map((hall) => ({ hall, spots: [hall.at, ...(hall.also ?? [])].map((p) => f.plan(p[0], p[1])) }));

/** Before anything is built by the map: the boxes that are none go, and the towers get their height. */
export function recall(list: Shape[], f: Frame): Shape[] {
  const at = (p: readonly number[]): [number, number] | null => (near(f, [p[0], p[1]]) ? f.plan(p[0], p[1]) : null), gone = NONE.map(at).filter((q) => !!q), tall = TOWERS.map((t) => [at(t), t[2]] as const).filter((q) => !!q[0]);
  const more = EXTRAS.flatMap((e, i): Shape[] => { const q = at(e.at); return q ? [{ layer: 'building', kind: 3, id: `known-${i}`, p: [Float64Array.from(plan(e).flatMap(([u, o]) => { const a = (e.faces * Math.PI) / 180, nx = Math.sin(a), nz = -Math.cos(a); return [q[0] + nz * u + nx * o, q[1] - nx * u + nz * o]; }))], props: { class: 'steps', height: e.is === 'fan' ? e.high - 0.9 : e.is === 'giant' ? 1.4 : 2.6, '@known': i } }] : []; });
  if (!gone.length && !tall.length) return [...list, ...more];
  return [...more, ...list].filter((s) => {
    if (s.kind !== 3 || !s.p[0]) return true;
    for (const [q, high] of tall) if (inside(s.p[0], q![0], q![1])) s.props.height = high;
    return !gone.some((q) => inside(s.p[0], q[0], q[1]) && (Math.max(...s.p[0].filter((_, i) => !(i & 1))) - Math.min(...s.p[0].filter((_, i) => !(i & 1)))) < 13);
  });
}
