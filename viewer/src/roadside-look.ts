// What the roadside takes from the country's row in photocopy/road_tables.py, with a row to go by for worlds that came without one.
import type { WorldDoc } from './load';
import type { RoadLook } from './road-doc';

type RGB = [number, number, number];
/** What each name of a colour reflects, linear: PAINT in road_tables.py. */
export const PAINT: Record<string, RGB> = {
  white: [0.62, 0.62, 0.59], yellow: [0.60, 0.37, 0.035], orange: [0.62, 0.20, 0.02], red: [0.38, 0.025, 0.022], darkred: [0.17, 0.02, 0.018], blue: [0.02, 0.085, 0.32], lightblue: [0.12, 0.33, 0.55],
  green: [0.012, 0.17, 0.075], darkgreen: [0.012, 0.055, 0.03], lightgreen: [0.32, 0.58, 0.30], neon: [0.55, 0.72, 0.04], turquoise: [0.03, 0.33, 0.33], brown: [0.15, 0.065, 0.025], tan: [0.42, 0.32, 0.20], black: [0.018, 0.018, 0.018], dark: [0.05, 0.05, 0.05],
  grey: [0.27, 0.27, 0.27], silver: [0.42, 0.42, 0.42], steel: [0.33, 0.335, 0.34], wood: [0.19, 0.13, 0.085], purple: [0.15, 0.03, 0.22], gold: [0.50, 0.30, 0.06], concrete: [0.38, 0.365, 0.33], cream: [0.60, 0.54, 0.40],
};
const byte = (v: number): number => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
/** The first of the names where there are two, as in 'red/white'. */
export const paint = (name: string, second = false): number => {
  const n = name.split('/'), [r, g, b] = PAINT[second ? n[1] ?? n[0] : n[0]] ?? PAINT.grey;
  return (byte(r) << 16) | (byte(g) << 8) | byte(b);
};
export const css = (name: string): string => `#${paint(name).toString(16).padStart(6, '0')}`;

const set = (s: string): Set<string> => new Set(s.split(' '));
export interface Side {
  cc: string; rc: string; left: boolean; signs: RoadLook['signs']; signals: RoadLook['signals']; poles: RoadLook['poles']; wires: number; lamp: [string, string]; rail: string; chevron: [string, string]; posts: RoadLook['posts']; soil: RGB;
  priority: string;
  /** signs in words on white boards, feet and miles, or as in Canada */ american: boolean;
  /** yellow diamonds and long steel arms: the Americas and whoever copied them */ diamond: boolean;
  /** how many of ten junctions have what the rules ask for */ order: number;
}

/** Signs as Europe has them, when nobody has said. */
const PLAIN: Pick<RoadLook, 'signs' | 'signals' | 'poles' | 'wires' | 'lamp' | 'rail' | 'chevron' | 'posts' | 'soil'> = {
  signs: { post: 'steel_round', post_colour: 'steel', back_colour: 'grey', warn: ['triangle', 'white', 'red'], stop: ['octagon', 'STOP'], speed: ['ring', 'km/h'], yield_word: '', street_name: ['blue', 'white', 'wall'], direction: { motorway: ['blue', 'white'], primary: ['blue', 'white'], local: ['white', 'black'] } },
  signals: { mount: 'post_near', housing: 'black', backplate: [false, 'none'] }, poles: { material: 'wood', height: 8.5, arms: 0, notes: '' }, wires: 0.3, lamp: ['slim', 'mixed'], rail: 'w', chevron: ['red', 'white'], posts: [], soil: [0.17, 0.13, 0.09],
};
const AMERICA = { ...PLAIN, signs: { ...PLAIN.signs, post: 'u_channel', warn: ['diamond', 'yellow', 'black'], speed: ['us', 'mph'], yield_word: 'YIELD', street_name: ['green', 'white', 'pole_corner'], direction: { motorway: ['green', 'white'], primary: ['green', 'white'], local: ['green', 'white'] } } as RoadLook['signs'],
  signals: { mount: 'mast_arm', housing: 'yellow', backplate: [false, 'none'] } as RoadLook['signals'], poles: { material: 'wood', height: 12, arms: 1, notes: '' }, wires: 0.7, lamp: ['cobra', 'mixed'] as [string, string], chevron: ['yellow', 'black'] as [string, string] };
const EAST = { ...PLAIN, signals: { mount: 'horizontal', housing: 'grey', backplate: [false, 'none'] } as RoadLook['signals'], poles: { material: 'concrete_round', height: 12, arms: 2, notes: '' }, wires: 0.95 };

export function sideOf(doc: WorldDoc, left: boolean): Side {
  const cc = (doc.place.cc ?? '').toUpperCase(), rc = (doc.place.rc ?? '').toUpperCase(), r = doc.roads ?? (cc === 'US' || cc === 'CA' ? AMERICA : cc === 'JP' || cc === 'KR' || cc === 'TW' ? EAST : PLAIN);
  const priority = doc.traffic?.priority ?? (cc === 'US' || cc === 'CA' ? 'all_way_stop' : 'main'), diamond = r.signs.warn[0] === 'diamond';
  return { cc, rc, left, signs: r.signs, signals: r.signals, poles: r.poles, wires: r.wires, lamp: r.lamp, rail: r.rail, chevron: r.chevron, posts: r.posts, soil: r.soil, priority, american: r.signs.speed[0] !== 'ring', diamond, order: priority === 'none' ? 0.3 : SPARSE.has(cc) ? 0.45 : 0.9 };
}
/** where signs that ought to be there often are not */
const SPARSE = set('IN BD NP PK LK MM KH LA VN PH ID EG SD SS ET ER SO KE UG TZ RW BI MW ZM ZW MZ MG AO CD CG CM NG GH CI SN ML BF NE TD CF GA GN GW SL LR TG BJ GM MR HT BO PY HN NI GT SV AF YE IQ SY LY');
/** where the main road is told by a yellow square on its point */
export const PRIORITY = set('FR MC DE AT CH LI BE LU NL IT SM ES AD PT SE NO FI DK EE LV LT PL CZ SK HU SI HR RS BA ME MK XK AL GR BG RO MD UA RU BY GE AM AZ TR KZ KG UZ TJ TM MN MA TN DZ');
