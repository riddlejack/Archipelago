// WHAT STANDS BETWEEN A HOUSE AND ITS STREET: a low wall and a hedge before a British semi, a paling fence in Australia, a high wall round a villa
// in the Cape, nothing but lawn in America, where instead a board fence closes the gap from house to house. The map draws a few of them, and those
// stand where it has them (photocopy/garden.py and fences.py); of the others it only says whose garden it is and where the pavement ends, and the
// custom of the country says the rest.
import { linear, saw } from './facts-put';
import { LAWNED } from './ground';
import { keeping } from './trade-words';
import { dice, turn, type Plot, type Shape } from './plot';
import { builtOf, facing, type Quad } from './quays';
import type { Field } from './roads-field';
import { POINT, type Kerbs } from './roads-kerbs';
import { Files as Filed, type Way } from './roads-net';

type Style = 'brick' | 'stone' | 'plaster' | 'boards' | 'hedge' | 'both' | 'block' | 'slats' | 'open';
interface Custom { /** of a hundred gardens, what each has along the street */ front: [Style, number][]; /** how high, metres */ high: number; /** what closes the gap between two houses */ side: 'boards' | 'plaster' | 'hedge' | 'block' | 'brick' | null }
const HAS: Record<string, Custom> = {
  GB: { front: [['brick', 30], ['both', 15], ['hedge', 23], ['boards', 6], ['open', 26]], high: 0.75, side: 'boards' }, IE: { front: [['plaster', 38], ['both', 12], ['hedge', 20], ['open', 30]], high: 0.8, side: 'boards' },
  AU: { front: [['brick', 20], ['boards', 18], ['hedge', 14], ['open', 48]], high: 0.8, side: 'boards' }, NZ: { front: [['boards', 28], ['hedge', 22], ['plaster', 8], ['open', 42]], high: 1.1, side: 'boards' },
  ZA: { front: [['plaster', 62], ['brick', 22], ['hedge', 8], ['open', 8]], high: 1.85, side: 'plaster' },
  US: { front: [['hedge', 4], ['boards', 3], ['open', 93]], high: 0.95, side: 'boards' }, CA: { front: [['hedge', 8], ['boards', 3], ['open', 89]], high: 0.95, side: 'boards' },
  FR: { front: [['plaster', 30], ['both', 26], ['hedge', 30], ['open', 14]], high: 0.85, side: 'hedge' }, BE: { front: [['hedge', 34], ['brick', 28], ['open', 38]], high: 0.7, side: 'hedge' }, NL: { front: [['hedge', 48], ['brick', 14], ['open', 38]], high: 0.6, side: 'boards' },
  DE: { front: [['hedge', 36], ['boards', 18], ['stone', 10], ['open', 36]], high: 0.95, side: 'hedge' }, DK: { front: [['hedge', 66], ['open', 34]], high: 0.9, side: 'hedge' }, SE: { front: [['hedge', 48], ['boards', 14], ['open', 38]], high: 0.95, side: 'hedge' },
  NO: { front: [['hedge', 34], ['boards', 22], ['open', 44]], high: 0.95, side: 'boards' }, FI: { front: [['hedge', 46], ['open', 54]], high: 0.95, side: 'hedge' }, 
};
/** Where houses stand close as in a city and yet each behind a wall of its own, on lanes without a kerb: walls of concrete blocks, a few courses with
 *  slats of aluminium over them, a clipped hedge; or nothing, where the car stands. */
const LANES: Record<string, Custom> = {
  JP: { front: [['block', 28], ['slats', 20], ['plaster', 10], ['hedge', 12], ['both', 8], ['open', 22]], high: 1.45, side: 'block' },
  KR: { front: [['brick', 40], ['block', 20], ['plaster', 14], ['slats', 6], ['open', 20]], high: 1.75, side: 'block' }, TW: { front: [['plaster', 24], ['block', 18], ['brick', 12], ['open', 46]], high: 1.8, side: 'block' },
};
/** And where a home has a wall round it wherever it stands, as in most of the world: a high one with a gate of sheet iron, or in the south of Europe a low
 *  one with a railing or a hedge on it. */
const ROUND: [RegExp, Custom][] = [
  [/^(NG|GH|CI|SN|CM|BJ|TG|ML|BF|NE|GN|SL|LR|GM|CD|CG|GA|AO)$/, { front: [['plaster', 66], ['block', 20], ['open', 14]], high: 2.25, side: 'plaster' }],
  [/^(KE|TZ|UG|RW|BI|ET|ZM|ZW|MZ|MW|BW|NA|MG)$/, { front: [['plaster', 40], ['hedge', 22], ['block', 12], ['brick', 6], ['open', 20]], high: 2, side: 'plaster' }],
  [/^(IN|PK|BD|LK|NP)$/, { front: [['plaster', 60], ['brick', 16], ['open', 24]], high: 1.55, side: 'plaster' }],
  [/^(TH|LA|KH|MM|VN)$/, { front: [['plaster', 46], ['block', 12], ['slats', 16], ['open', 26]], high: 1.7, side: 'plaster' }],
  [/^(ID|MY|PH|SG|BN)$/, { front: [['plaster', 42], ['slats', 22], ['hedge', 6], ['open', 30]], high: 1.5, side: 'plaster' }],
  [/^(MX|BR|CO|VE|EC|PE|BO|PY|GT|HN|SV|NI|DO)$/, { front: [['plaster', 64], ['slats', 10], ['brick', 8], ['open', 18]], high: 2.2, side: 'plaster' }],
  [/^(AR|UY|CL)$/, { front: [['plaster', 32], ['slats', 20], ['hedge', 18], ['open', 30]], high: 1.45, side: 'plaster' }],
  [/^(EG|LY|MA|DZ|TN|JO|LB|SY|IQ|IR|SA|AE|QA|KW|BH|OM|YE|AF)$/, { front: [['plaster', 72], ['block', 8], ['open', 20]], high: 2.3, side: 'plaster' }],
  [/^(IT|ES|PT|GR|CY|MT|IL|TR|HR|ME|AL)$/, { front: [['plaster', 26], ['slats', 22], ['hedge', 18], ['stone', 10], ['both', 6], ['open', 18]], high: 1.4, side: 'hedge' }],
  [/^(PL|CZ|SK|HU|RO|BG|RS|SI|BA|MK|LT|LV|EE)$/, { front: [['slats', 40], ['hedge', 24], ['boards', 8], ['open', 28]], high: 1.35, side: 'hedge' }],
];
/** In Bali a family lives in many small houses inside one wall, of orange brick and grey tuff, and one goes in between the halves of a split tower. */
const BALI: Custom = { front: [['brick', 62], ['stone', 14], ['plaster', 10], ['hedge', 4], ['open', 10]], high: 1.9, side: 'brick' };
const BEDS = /^(US|CA|AU|NZ|GB|IE|DE|NL|BE|DK|SE|NO|FI|CH|AT|FR|SG)$/, NO_BED = /retail|commercial|supermarket|shop|industrial|warehouse|garage|parking|roof|station|hangar|church|cathedral|stadium|shed|barn|kiosk|carport/;
const HOME = /^(|house|detached|semidetached_house|residential|bungalow|farm|terrace|villa)$/;
const STONE = 1, CONCRETE = 2, METAL = 5, WOOD = 8, BRICK = 9, PLASTER = 11, REACH = 380, N = 1024, HALF = 512, DRY = -1e4; // (under -1.5e4 it says other things to bridges.ts, and stone and plaster alike came out as boards)
const tone = (hex: string, f = 1): number[] => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return Math.min(255, Math.round(Math.sqrt((v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * f) * 255)); });
const BRICKS: Record<string, string[]> = { GB: ['#8f4a37', '#a0563f', '#7d4434', '#a88a62'], BALI: ['#b5613c', '#a85838', '#bd6e48'], AU: ['#94503a', '#a3634a', '#b08a68'], NL: ['#7a4b3c', '#6b3a2e'] }, RENDER = ['#e6e0d2', '#d9d0bd', '#e9e6dd', '#cfc6b4', '#c9c5ba'], GATES = ['#2f3a36', '#3a3f45', '#5b3b2c', '#6d7274', '#1f3a4a', '#4a2620'], BLOCKS = ['#a5a39c', '#b3afa5', '#97958f', '#bdb7a8', '#8d8a84'], SLATS = ['#a9abab', '#6b6259', '#4a4744', '#c4c2ba'], COPE = tone('#a9a398');
const PALES: Record<string, string[]> = { GB: ['#7d6248', '#8d7a62', '#6f6456'], IE: ['#7d6248', '#8d7a62'], US: ['#9a7f60', '#8b8073', '#a88c68', '#7f766b'], CA: ['#9a7f60', '#8b8073'], AU: ['#8a8378', '#5f6660', '#c9c0ac', '#4f5558'] }, WHITE = '#e9e6dc';

/** What a clipped hedge is of where winters are mild, where there are none, and where they are hard: its leaf's colour, how long it is, how it is set (HEDGES and LEAVES in photocopy/garden.py). */
const LEAF: Record<string, [string, [number, number, number], number, number]> = { mild: ['privet', [0.056, 0.1055, 0.0296], 0.034, 2], warm: ['orange jasmine', [0.0353, 0.1081, 0.0303], 0.036, 2], hard: ['yew', [0.0296, 0.0802, 0.0232], 0.022, 3] };
type Hedges = NonNullable<import('../load').PlantsDoc['garden']>;
/** A run of what one can't see over or hardly: its points, how high it is, how much of a picture it may fill (little, if that is not said) and which wall it is part of. */
export type Screen = [p: number[][], high: number, may?: number, whose?: string];
export interface Fronts { hedges: Omit<Hedges, 'file'> | null; rows: Float32Array<ArrayBuffer>; screens: Screen[]; /** where every wall, fence and hedge of theirs runs */ lines: number[][][]; /** where gates stand that only this part of the world has, x and z by turns */ signs: number[]; /** metres of each, by the map and by custom */ told: number; made: number }

interface Side { x: number; z: number; ex: number; ez: number; who: number }

/** Do people there put a wall round a home? */
export const WALLED = (cc: string): boolean => !!LANES[cc] || ROUND.some(([c]) => c.test(cc));

/** Draws the walls and fences, and hands back the hedges for the plants to grow. `many`: how many runs are pavements, the lanes come after; `solid`: a house stands there; `bare`: streets without a kerb. */
export function fronts(plot: Plot, K: Kerbs, many: number, field: Field, solid: (x: number, z: number) => boolean, draw: Quad, bare: Way[]): Fronts {
  const cc = plot.kit.cc ?? '', bali = cc === 'ID' && plot.frame.lat > -8.9 && plot.frame.lat < -8.05 && plot.frame.lon > 114.42 && plot.frame.lon < 115.73;
  const lanes = plot.living === 'country' || plot.old ? undefined : bali ? BALI : LANES[cc] ?? ROUND.find(([c]) => c.test(cc))?.[1], has = lanes ?? (plot.living === 'suburb' && !plot.old ? HAS[cc] : undefined), step = LANES[cc] ? 1.25 : 1.7, quad = facing(draw), rows: number[] = [], kinds: Hedges['kinds'] = [], known = new Map<number, number>(), out = { told: 0, made: 0 };
  const lat = Math.abs(plot.frame.lat), [name, leaf, blade, set] = LEAF[lat < 29 ? 'warm' : lat > 58 ? 'hard' : 'mild'];

  // (where a photo shows what stands there, none of these does but that, at the end)
  const told = plot.facts, seen_ = told?.told.includes('fences') ? told.sight : undefined, green = told?.hedges ? told.sight : undefined;
  let telling: { color?: string } | null = null;
  const hush = (p: number[][], f: typeof seen_): boolean => !telling && !!f && p.some((q) => saw(f, q[0], q[1]));
  // ---- how each is built, along points a step apart
  const heights = (p: number[][]): number[] => { const g = p.map(([x, z]) => plot.ground(x, z)); return g.map((_, i) => { let a = 0, b = 0; for (let d = -2; d <= 2; d++) if (g[i + d] !== undefined) { a += g[i + d]; b++; } return Math.max(a / b, g[i] - 0.1); }); };
  const wall = (p: number[][], up: number, thick: number, stuff: number, col: number[], size: number, lid: boolean): void => {
    if (hush(p, seen_)) return;
    const g = heights(p), m = p.length, w = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    const at = (i: number, t: number, y: number): number[] => [p[i][0] + w[i][0] * t, g[i] + y, p[i][1] + w[i][1] * t], t = thick / 2, o = t + 0.035, top = lid ? up - 0.06 : up;
    for (let i = 0; i + 1 < m; i++) {
      const j = i + 1;
      for (const s of [1, -1]) {
        const look = [w[i][0] * s, 0, w[i][1] * s];
        quad(look, [at(i, t * s, -0.3), at(i, t * s, top), at(j, t * s, top), at(j, t * s, -0.3)], DRY, stuff, col, size);
        if (lid) quad(look, [at(i, o * s, top), at(i, o * s, up), at(j, o * s, up), at(j, o * s, top)], DRY, CONCRETE, COPE, 0);
      }
      const e = lid ? o : t;
      quad([0, 1, 0], [at(i, e, up), at(i, -e, up), at(j, -e, up), at(j, e, up)], DRY, lid ? CONCRETE : stuff, lid ? COPE : col, lid ? 0 : size);
    }
    for (const [i, k] of [[0, 1], [m - 1, m - 2]]) { const e = lid ? o : t; quad([p[i][0] - p[k][0], 0, p[i][1] - p[k][1]], [at(i, -e, -0.3), at(i, -e, up), at(i, e, up), at(i, e, -0.3)], DRY, stuff, col, size); }
  };
  /** A gate of sheet iron: leaves in frames of angle iron, stiffened by ribs or bars, spikes along the top of many. */
  const gate_ = (p: number[][], up: number, col: number[], make: number): void => {
    if (hush(p, seen_)) return;
    wall(p, up, 0.03, METAL, col, 0, false);
    const g = heights(p), a = p[0], b = p[p.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.7) return;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, leaves = Math.max(1, Math.round(L / 1.45)), broad = L / leaves, frame = col.map((v) => v * 0.72), y = (s: number): number => { const t = (Math.min(L, Math.max(0, s)) / L) * (p.length - 1), i = Math.min(p.length - 2, Math.floor(t)); return g[i] + (g[i + 1] - g[i]) * (t - i); };
    const bar = (s0: number, s1: number, y0: number, y1: number, out = 0.045): void => {
      const at = (s: number, h: number, t: number): number[] => [a[0] + ux * s - uz * t, y(s) + h, a[1] + uz * s + ux * t];
      for (const e of [1, -1]) {
        const o = out * e;
        quad([-uz * e, 0, ux * e], [at(s0, y0, o), at(s0, y1, o), at(s1, y1, o), at(s1, y0, o)], DRY, METAL, frame, 0);
        quad([0, 1, 0], [at(s0, y1, 0), at(s0, y1, o), at(s1, y1, o), at(s1, y1, 0)], DRY, METAL, frame, 0);
        quad([-ux, 0, -uz], [at(s0, y0, 0), at(s0, y1, 0), at(s0, y1, o), at(s0, y0, o)], DRY, METAL, frame, 0); quad([ux, 0, uz], [at(s1, y0, 0), at(s1, y1, 0), at(s1, y1, o), at(s1, y0, o)], DRY, METAL, frame, 0);
      }
    };
    for (let k = 0; k < leaves; k++) {
      const s0 = k * broad + 0.015, s1 = (k + 1) * broad - 0.015, w = s1 - s0;
      bar(s0, s0 + 0.06, 0.06, up); bar(s1 - 0.06, s1, 0.06, up);
      for (const h of [0.06, make < 0.5 ? 0.98 : 0.5, ...(make < 0.5 ? [] : [up - 0.62]), up - 0.05]) bar(s0 + 0.06, s1 - 0.06, h, h + 0.05);
      const ribs = Math.max(2, Math.round(w / (make < 0.5 ? 0.2 : 0.42)));
      for (let i = 1; i < ribs; i++) bar(s0 + (w * i) / ribs - 0.012, s0 + (w * i) / ribs + 0.012, 0.11, up - 0.05, 0.03);
      if (make > 0.25) for (let i = 0, n = Math.round(w / 0.13); i < n; i++) { const s = s0 + ((i + 0.5) * w) / n; bar(s - 0.009, s + 0.009, up, up + 0.13, 0.009); }
    }
  };
  const pier = (x: number, z: number, dx: number, dz: number, up: number, col: number[]): void => {
    if (hush([[x, z]], seen_)) return;
    const y = plot.ground(x, z), c = (a: number, b: number, r: number, h: number): number[] => [x + dx * a * r - dz * b * r, y + h, z + dz * a * r + dx * b * r];
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const [p, q] = a ? [[a, -1], [a, 1]] : [[-1, b], [1, b]], look = [dx * a - dz * b, 0, dz * a + dx * b]; quad(look, [c(p[0], p[1], 0.17, -0.3), c(p[0], p[1], 0.17, up), c(q[0], q[1], 0.17, up), c(q[0], q[1], 0.17, -0.3)], DRY, BRICK, col, 4); quad(look, [c(p[0], p[1], 0.21, up), c(p[0], p[1], 0.21, up + 0.07), c(q[0], q[1], 0.21, up + 0.07), c(q[0], q[1], 0.21, up)], DRY, CONCRETE, COPE, 0); }
    quad([0, 1, 0], [c(-1, -1, 0.21, up + 0.07), c(1, -1, 0.21, up + 0.07), c(1, 1, 0.21, up + 0.07), c(-1, 1, 0.21, up + 0.07)], DRY, CONCRETE, COPE, 0);
  };
  /** Half of a Balinese split gate: tiers of brick between courses of tuff, each a step farther back, but sheer on the side one goes in by. (dx, dz): the way its wall runs off. */
  const candi = (x: number, z: number, dx: number, dz: number, up: number, col: number[]): void => {
    if (hush([[x, z]], seen_)) return;
    // (it stands free, clear of the eaves: in Ubud two were pushed up under a shop's)
    for (let k = 0; k < 8; k++) if (solid(x + 0.5 * dx + 1.9 * Math.cos((k * Math.PI) / 4), z + 0.5 * dz + 1.9 * Math.sin((k * Math.PI) / 4))) return;
    const y = plot.ground(x, z), tuff = tone('#77736a');
    let y0 = -0.3, out = 0.95, deep = 0.42;
    const tier = (y1: number, by: number, stuff: number, c: number[]): void => {
      const u0 = -0.02, u1 = out + by, d = deep + by, at = (u: number, w: number, h: number): number[] => [x + dx * u - dz * w, y + h, z + dz * u + dx * w];
      const size = stuff === BRICK ? 4 : 10;
      for (const w of [1, -1]) quad([-dz * w, 0, dx * w], [at(u0, d * w, y0), at(u0, d * w, y1), at(u1, d * w, y1), at(u1, d * w, y0)], DRY, stuff, c, size);
      for (const [u, w] of [[u0, -1], [u1, 1]]) quad([dx * w, 0, dz * w], [at(u, -d, y0), at(u, -d, y1), at(u, d, y1), at(u, d, y0)], DRY, stuff, c, size);
      quad([0, 1, 0], [at(u0, -d, y1), at(u0, d, y1), at(u1, d, y1), at(u1, -d, y1)], DRY, stuff, c, size);
      y0 = y1;
    };
    tier(0.42, 0.09, STONE, tuff);
    tier(up - 0.1, 0, BRICK, col);
    for (let k = 0; k < 4; k++) { tier(y0 + 0.13, 0.1, STONE, tuff); out *= 0.7; deep *= 0.78; tier(y0 + 0.34 - 0.04 * k, 0, k === 3 ? STONE : BRICK, k === 3 ? tuff : col); }
  };
  /** Pieces set end to end (`plant` in photocopy/garden.py). */
  const hedge = (p: number[][], up: number, seed: number): void => {
    if (hush(p, green)) return;
    const h = [0.6, 0.8, 1, 1.3, 1.6, 2].reduce((a, b) => (Math.abs(Math.log(b / up)) < Math.abs(Math.log(a / up)) ? b : a)), long = +Math.min(1.5, 0.36 + 0.62 * h).toFixed(2), wide = +(0.26 + 0.3 * h).toFixed(2);
    const as = telling?.color ? h + parseInt(telling.color.slice(1), 16) * 10 : h, leaf_ = telling?.color ? (linear(telling.color).map((v) => v * 0.45) as typeof leaf) : leaf;
    let kind = known.get(as);
    if (kind === undefined) {
      known.set(as, (kind = kinds.length));
      for (const box of [[long, wide], [wide, 0.2]]) kinds.push({ form: 'hedge', name: `${name} hedge`, leaf: leaf_, bloom: null, h: [h, h], box: [...box, 0.012, blade, set] } as Hedges['kinds'][number]);
    }
    const far = [0];
    for (let i = 1; i < p.length; i++) far.push(far[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const L = far[far.length - 1], n = Math.max(1, Math.ceil(L / (long * 0.96))), edge = Math.max(0, L - long) / 2, at = (s: number): number[] => { let i = 0; while (i < far.length - 2 && far[i + 1] < s) i++; const t = (s - far[i]) / (far[i + 1] - far[i] || 1); return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]; };
    for (let k = 0; k < n; k++) { const s = L / 2 + (n > 1 ? (2 * k) / (n - 1) - 1 : 0) * edge, [x, z] = at(s), a = at(s - long / 2), b = at(s + long / 2); rows.push(kind, x, z, h * (0.985 + 0.03 * dice(seed, k)), Math.atan2(b[1] - a[1], b[0] - a[0]) + (dice(k, seed) < 0.5 ? Math.PI : 0), 1, 0.92 + 0.16 * dice(seed, k, 'l')); }
    // a piece is in leaf along its sides alone: a thin one stands across either end, or one would look into the bare middle
    for (const s of [L / 2 - edge - long / 2 + 0.06, L / 2 + edge + long / 2 - 0.06]) { const [x, z] = at(s), a = at(s - 0.15), b = at(s + 0.15); rows.push(kind + 1, x, z, h * 0.985, Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, 1, 1); }
  };
  /** Slats that lie one over the other between posts. */
  const slats = (p: number[][], low: number, up: number, col: number[]): void => {
    if (hush(p, seen_)) return;
    const q = p.filter((_, i) => i % 3 === 0 || i === p.length - 1), g = heights(q), n = Math.max(2, Math.round((up - low) / 0.13)), tall = (up - low) / n;
    for (let i = 0; i + 1 < q.length; i++) {
      const [a, b] = [q[i], q[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], at = (k: number, t: number, y: number): number[] => [q[k][0] + w[0] * t, g[k] + y, q[k][1] + w[1] * t];
      for (let k = 0; k < n; k++) { const y0 = low + k * tall + 0.03, y1 = low + (k + 1) * tall; for (const s of [1, -1]) quad([w[0] * s, 0, w[1] * s], [at(i, 0.012 * s, y0), at(i, 0.012 * s, y1), at(i + 1, 0.012 * s, y1), at(i + 1, 0.012 * s, y0)], DRY, METAL, col, 0); quad([0, 1, 0], [at(i, 0.012, y1), at(i, -0.012, y1), at(i + 1, -0.012, y1), at(i + 1, 0.012, y1)], DRY, METAL, col, 0); }
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      for (const s of [1, -1]) quad([w[0] * s, 0, w[1] * s], [[-1, low - 0.05], [-1, up + 0.02], [1, up + 0.02], [1, low - 0.05]].map(([e, y]) => { const c = at(i, 0.03 * s, y); return [c[0] + u[0] * 0.03 * (e + 1), c[1], c[2] + u[1] * 0.03 * (e + 1)]; }), DRY, METAL, col, 0);
    }
  };
  /** Posts and two rails, or three: what stands along a path, a paddock or a brink, and hides nothing. */
  const rails = (p: number[][], up: number, col: number[]): void => {
    if (hush(p, seen_)) return;
    const q = p.filter((_, i) => i % 2 === 0 || i === p.length - 1), g = heights(q), n = up > 1.15 ? 3 : 2;
    for (let i = 0; i < q.length; i++) {
      const [a, b] = i + 1 < q.length ? [q[i], q[i + 1]] : [q[i - 1], q[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], w = [-u[1], u[0]];
      const at = (k: number, along: number, off: number, y: number): number[] => [q[k][0] + u[0] * along + w[0] * off, g[k] + y, q[k][1] + u[1] * along + w[1] * off];
      for (const [e, f] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { // the post
        const c = (t: number, y: number): number[] => at(i, 0.06 * (e + f * t), 0.06 * (f - e * t), y);
        quad([u[0] * e + w[0] * f, 0, u[1] * e + w[1] * f], [c(-1, -0.3), c(-1, up), c(1, up), c(1, -0.3)], DRY, WOOD, col, 0);
      }
      quad([0, 1, 0], [at(i, -0.06, -0.06, up), at(i, -0.06, 0.06, up), at(i, 0.06, 0.06, up), at(i, 0.06, -0.06, up)], DRY, WOOD, col, 0);
      if (i + 1 < q.length) for (let k = 0; k < n; k++) {
        const y1 = up - 0.09 - (k * (up - 0.25)) / n, y0 = y1 - 0.11;
        for (const s of [1, -1]) quad([w[0] * s, 0, w[1] * s], [at(i, 0, 0.025 * s, y0), at(i, 0, 0.025 * s, y1), at(i + 1, 0, 0.025 * s, y1), at(i + 1, 0, 0.025 * s, y0)], DRY, WOOD, col, 0);
        quad([0, 1, 0], [at(i, 0, 0.025, y1), at(i, 0, -0.025, y1), at(i + 1, 0, -0.025, y1), at(i + 1, 0, 0.025, y1)], DRY, WOOD, col, 0);
      }
    }
  };
  /** Iron bars between posts, or a net of wire on them. */
  const bars = (p: number[][], up: number, col: number[], net: boolean): void => {
    const g = heights(p);
    let run = 0;
    const box = (a: number[], b: number[], y0: number, y1: number, half: number): void => { // from a to b over the ground, so thick
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], w = [-u[1], u[0]], at = (q: number[], t: number, y: number): number[] => [q[0] + w[0] * t, q[2] + y, q[1] + w[1] * t];
      for (const e of [1, -1]) quad([w[0] * e, 0, w[1] * e], [at(a, half * e, y0), at(a, half * e, y1), at(b, half * e, y1), at(b, half * e, y0)], DRY, METAL, col, 0);
      quad([0, 1, 0], [at(a, half, y1), at(a, -half, y1), at(b, -half, y1), at(b, half, y1)], DRY, METAL, col, 0);
      for (const [q, e] of [[a, -1], [b, 1]] as const) quad([u[0] * e, 0, u[1] * e], [at(q, half, y0), at(q, half, y1), at(q, -half, y1), at(q, -half, y0)], DRY, METAL, col, 0);
    };
    const stake = (x: number, z: number, y: number, ux: number, uz: number, r: number, top: number): void => box([x - ux * r, z - uz * r, y], [x + ux * r, z + uz * r, y], -0.1, top, r);
    for (let i = 0; i + 1 < p.length; i++) {
      const a = [...p[i], g[i]], b = [...p[i + 1], g[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      if (run % 4 === 0 || i + 2 === p.length) stake(a[0], a[1], a[2], u[0], u[1], 0.03, up + 0.05);
      run++;
      if (net) { for (let y = 0.08; y < up; y += 0.12) box(a, b, y, y + 0.005, 0.0025); for (let s = 0.06; s < l; s += 0.12) stake(a[0] + u[0] * s, a[1] + u[1] * s, a[2] + ((b[2] - a[2]) * s) / l, u[0], u[1], 0.0025, up); }
      else { for (const y of [0.12, up - 0.14]) box(a, b, y, y + 0.035, 0.015); for (let s = 0.06; s < l; s += 0.12) stake(a[0] + u[0] * s, a[1] + u[1] * s, a[2] + ((b[2] - a[2]) * s) / l, u[0], u[1], 0.008, up); }
    }
  };
  const screens: Fronts['screens'] = [], lines: number[][][] = [], signs: number[] = [];
  const build = (style: Style, p: number[][], up: number, id: string, piers: boolean): void => {
    if (p.length < 2 || hush(p, style === 'hedge' ? green : seen_)) return;
    lines.push(p);
    if (style === 'hedge') { // (it is broad: who stands a step from its line has its end before them)
      const side = (t: number): number[][] => p.map((q, i) => { const e = p[Math.max(0, i - 1)], f = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1, ux = (f[0] - e[0]) / l, uz = (f[1] - e[1]) / l, on = i ? (i === p.length - 1 ? 0.35 : 0) : -0.35; return [q[0] - uz * t + ux * on, q[1] + ux * t + uz * on]; });
      const ring = [...side(0.55), ...side(-0.55).reverse()];
      screens.push([[...ring, ring[0]], up < 1.3 ? 1.6 : up + 0.15]);
    } else if (style !== 'open') screens.push([p, up]);
    const pick = (l: string[]): string => telling?.color ?? l[Math.floor(dice(id, 'paint') * l.length)], a = p[0], b = p[p.length - 1], n = p.length;
    if (style === 'both' && LANES[cc]) wall(p, 0.4, 0.13, STONE, tone(pick(BLOCKS)), 10, true);
    else if (style === 'both' && lanes) wall(p, 0.5, 0.2, PLASTER, tone(pick(RENDER)), 0, true);
    else if (style === 'brick' || style === 'both') {
      const col = tone(pick(BRICKS[bali ? 'BALI' : cc] ?? BRICKS.GB)), low = style === 'both' ? Math.min(up, 0.55) : up;
      wall(p, low, 0.22, BRICK, col, 4, true);
      if (bali && low > 1.3) { for (const [q, r] of piers ? [[a, p[1]], [b, p[n - 2]]] : []) { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; candi(q[0], q[1], (r[0] - q[0]) / l, (r[1] - q[1]) / l, low, col); } return; }
      if (piers && low < 1.3) for (const [q, r] of [[a, p[1]], [b, p[n - 2]]]) { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; pier(q[0], q[1], (r[0] - q[0]) / l, (r[1] - q[1]) / l, low + 0.18, col); }
    } else if (style === 'block' || style === 'slats') {
      // so many courses of blocks 20 cm high; and over them slats, on low ones always and on high ones here and there
      const over = style === 'slats' || dice(id, 'over') < 0.3, low = (style === 'slats' ? 2 + Math.floor(3 * dice(id, 'low')) : Math.max(4, Math.round(up / 0.2) - (over ? 3 : 0))) * 0.2;
      wall(p, low, 0.13, STONE, tone(pick(BLOCKS)), 10, dice(id, 'cap') < 0.7);
      if (over) slats(p, low, Math.max(low + 0.55, Math.min(1.75, up)), tone(pick(SLATS)));
    } else if (style === 'plaster') wall(p, up, 0.2, PLASTER, tone(pick(RENDER)), 0, up < 1.4 || dice(id, 'lid') < 0.4);
    else if (style === 'stone') { const w = builtOf(cc); wall(p, up * 0.8, 0.35, w.stuff, w.face, Math.min(w.course, 10), true); }
    else if (style === 'boards') {
      const white = up < 1.2 && dice(id, 'white') < 0.45, col = tone(white ? WHITE : pick(PALES[cc] ?? PALES.GB));
      wall(p, up, 0.035, WOOD, col, up < 1.2 ? 4 : 6, false);
      // the posts it hangs on, two steps apart
      for (let i = 0; i < n; i += i + 3 < n ? 3 : Math.max(1, n - 1 - i)) { const k = Math.min(n - 1, i), q = p[k ? k - 1 : 1], l = Math.hypot(p[k][0] - q[0], p[k][1] - q[1]) || 1, ux = (p[k][0] - q[0]) / l, uz = (p[k][1] - q[1]) / l, e = [-1, 1].map((t) => [p[k][0] + ux * 0.05 * t, p[k][1] + uz * 0.05 * t]); wall(e, up + 0.09, 0.1, WOOD, col, 0, false); }
    }
    else if (style === 'hedge' && (!LAWNED.test(cc) || Math.hypot(b[0] - a[0], b[1] - a[1]) > 5)) hedge(p, up < 1.3 ? (LAWNED.test(cc) ? 0.6 + 0.4 * dice(id, 'tall') : 0.85 + 0.75 * dice(id, 'tall')) : up, Math.floor(dice(id) * 1e6)); // (on lawns a short piece of one is a green box)
  };
  const steps = (a: number[], b: number[], step = 1.2): number[][] => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };

  // ---- the ones that the map has (and nobody lays a wall of brick where the houses are of stone: Edinburgh, Bath)
  const homes_ = plot.kit.houses.filter((k) => k.use !== 'shed' && k.use !== 'tower'), bricks = homes_.filter((k) => k.facts[3] === 16).length > 0.25 * homes_.length;
  const mapped = new Uint8Array(N * N), cell = (x: number, z: number): number => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  // (a fence of boards closes a garden; out on the headland by the Golden Gate one hid the view that people climb up for)
  const roofs = new Filed<[number, number]>(32);
  // (a hall as great as an opera house keeps no garden: a board fence stood before Sydney's)
  for (const s of plot.map.building ?? []) if (s.kind === 3 && Math.max(Math.abs(s.p[0][0]), Math.abs(s.p[0][1])) < REACH + 100 && Math.abs(turn(s.p[0])) / 2 < 1500) roofs.put([s.p[0][0], s.p[0][1]], s.p[0][0], s.p[0][1]);
  const homely = (x: number, z: number): boolean => roofs.near(x, z, 32).some(([a, b]) => Math.hypot(a - x, b - z) < 32);
  for (const s of plot.map.infrastructure ?? []) {
    const w = String(s.props.class ?? '');
    if (s.kind === 1 || !/^(hedge|wall|fence|retaining_wall)$/.test(w) || (plot.living === 'city' && w === 'fence')) continue;
    const high = Math.min(3, Math.max(0.4, Number(s.props.height) || (w === 'hedge' ? 1.3 : w === 'fence' ? 1.6 : 1.15)));
    for (const r of s.p) {
      let run: number[][] = [];
      const done = (): void => { if (run.length > 1 && w === 'fence' && ![0.1, 0.5, 0.9].some((t) => homely(run[Math.floor(t * run.length)][0], run[Math.floor(t * run.length)][1]))) { if (run.length > 2) rails(run, Math.min(1.25, high), tone(['#857a6c', '#7a6e60', '#8c8579'][Math.floor(dice(s.id, 'rail') * 3)])); out.told += run.length * 1.2; } else if (run.length > 1) { build(w === 'hedge' ? 'hedge' : w === 'fence' ? 'boards' : cc === 'NL' || cc === 'AU' || (cc === 'GB' && bricks) ? 'brick' : cc === 'GB' ? 'stone' : (HAS[cc] ?? ROUND.find(([c]) => c.test(cc))?.[1])?.front.some(([q, n]) => q === 'plaster' && (!!HAS[cc] || n > 35)) ? 'plaster' : 'stone', run, high, s.id, false); out.told += run.length * 1.2; } run = []; };
      for (let i = 0; i + 3 < r.length; i += 2) for (const q of steps([r[i], r[i + 1]], [r[i + 2], r[i + 3]]).slice(i ? 1 : 0)) {
        // (and in a city none a step or two before a house: that is where its shop opens on the pavement)
        const before = plot.living === 'city' && w !== 'retaining_wall' && [0, 1, 2, 3, 4, 5, 6, 7].some((k) => solid(q[0] + 3.4 * Math.cos((k * Math.PI) / 4), q[1] + 3.4 * Math.sin((k * Math.PI) / 4)));
        if (before || Math.max(Math.abs(q[0]), Math.abs(q[1])) > REACH + 60 || field.read(q[0], q[1]) < 0.15 || solid(q[0], q[1])) { done(); continue; }
        run.push(q);
        for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const o = cell(q[0] + a, q[1] + b); if (o >= 0) mapped[o] = 1; }
      }
      done();
    }
  }

  // ---- what is clipped along the foot of flats and offices that stand back from their street, clear of the middle, where the door is
  if (BEDS.test(cc) && plot.living !== 'country') {
    const trade = new Filed<[number, number]>(16);
    for (const q of plot.map.place ?? []) if (q.kind === 1) trade.put([q.p[0][0], q.p[0][1]], q.p[0][0], q.p[0][1]);
    for (const s of plot.map.building ?? []) {
      const p = s.p[0];
      if (s.kind !== 3 || Math.max(Math.abs(p[0]), Math.abs(p[1])) > 330 || NO_BED.test(`${s.props.class ?? ''} ${s.props.subtype ?? ''}`) || s.props.is_underground === true) continue;
      const area = turn(p) / 2, way = area > 0 ? 1 : -1;
      if (Math.abs(area) < 260 || dice(s.id, 'bed') > 0.6) continue;
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length, ex = p[j] - p[i], ez = p[j + 1] - p[i + 1], L = Math.hypot(ex, ez);
        if (L < 7 || dice(s.id, i, 'side') > 0.7) continue;
        const u = ex / L, v = ez / L, nx = v * way, nz = -u * way, high = 0.6 + 0.4 * dice(s.id, 'tall');
        for (const [a, b] of [[0.7, 0.36 * L], [0.64 * L, L - 0.7]]) {
          let run: number[][] = [];
          for (const q of [...steps([p[i] + u * a, p[i + 1] + v * a], [p[i] + u * b, p[i + 1] + v * b], 0.6), null]) {
            const at = q && ((d: number): [number, number] => [q[0] + nx * d, q[1] + nz * d]), o = at ? cell(...at(0.7)) : -1;
            if (at && o >= 0 && !mapped[o] && [0.7, 1.5, 2.4, 3.4].every((d) => !solid(...at(d))) && field.read(...at(3)) > 1.4 && !trade.near(q[0], q[1], 7).some(([c, d]) => Math.hypot(c - q[0], d - q[1]) < 7)) { run.push(at(0.7)); continue; }
            if (run.length > 3) { hedge(run, high, Math.floor(dice(s.id, i, a) * 1e6)); out.made += run.length * 0.6; }
            run = [];
          }
        }
      }
    }
  }

  // ---- and those that everybody has there
  if (has) {
    const homes: Shape[] = [], sides = new Filed<Side>(8), drives = new Filed<[number, number, number, number, number]>(16);
    // where shops and offices are, houses open on the pavement; and what the map has standing there is not walled in
    const trade = new Filed<[number, number]>(32), stand = new Filed<[number, number]>(8);
    for (const q of plot.map.place ?? []) if (q.kind === 1) trade.put([q.p[0][0], q.p[0][1]], q.p[0][0], q.p[0][1]);
    for (const q of plot.map.infrastructure ?? []) if (q.kind === 1) stand.put([q.p[0][0], q.p[0][1]], q.p[0][0], q.p[0][1]);
    const within = (p: ArrayLike<number>, x: number, z: number): boolean => { let odd = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd; return odd; };
    const busy = (p: ArrayLike<number>): boolean => {
      let x = 0, z = 0, near = 0;
      const n = p.length / 2;
      for (let i = 0; i < p.length; i += 2) { x += p[i] / n; z += p[i + 1] / n; }
      for (const [a, b] of trade.near(x, z, 32)) { const d = Math.hypot(a - x, b - z); if (d < (lanes ? 6 : 9) || (lanes && within(p, a, b))) return true; if (d < 32) near++; }
      return near > (lanes ? 9 : 3);
    };
    const among = keeping(plot);
    /** (what is that long is a row of several houses, houses.ts, and each of them draws for itself whether it keeps a shop: no one wall stands before them all) */
    const broad = (p: ArrayLike<number>): boolean => { for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]) > 15) return true; return false; };
    for (const s of plot.map.building ?? []) {
      const p = s.p[0];
      if (s.kind !== 3 || Math.max(Math.abs(p[0]), Math.abs(p[1])) > REACH + 50) continue;
      const home = !busy(p) && !(plot.living === 'city' && (dice(s.id, 'shop') < Math.max(among(s), 0.3) || (among(s) > 0.12 && broad(p)))) && HOME.test(String(s.props.class ?? '')) && (!s.props.subtype || s.props.subtype === 'residential') ? homes.push(s) - 1 : -1;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) sides.put({ x: p[j], z: p[j + 1], ex: p[i] - p[j], ez: p[i + 1] - p[j + 1], who: home }, Math.min(p[i], p[j]), Math.min(p[i + 1], p[j + 1]), Math.max(p[i], p[j]), Math.max(p[i + 1], p[j + 1]));
    }
    for (const g of Object.values(plot.yards ?? {})) for (let s = 0; s < 26; s += 6) drives.put([g.x, g.z, g.nx, g.nz, g.half + 0.6], g.x + g.nx * s, g.z + g.nz * s);
    /** Whose wall one comes to that way, and how far it is. */
    const ray = (x: number, z: number, dx: number, dz: number, most: number): [who: number, far: number] => {
      let far = most, who = -1;
      for (let s = 0; s < most + 6 && s < far + 6; s += 6) for (const w of sides.near(x + dx * s, z + dz * s, 4)) {
        const det = dx * w.ez - dz * w.ex;
        if (Math.abs(det) < 1e-9) continue;
        const u = ((w.x - x) * w.ez - (w.z - z) * w.ex) / det, v = ((w.x - x) * dz - (w.z - z) * dx) / det;
        if (u >= 0 && u < far && v >= 0 && v <= 1) { far = u; who = w.who; }
      }
      return far < most ? [who, far] : [-1, most];
    };
    const driven = (x: number, z: number): boolean => { for (const [a, b, u, v, w] of drives.near(x, z, 8)) { const s = (x - a) * u + (z - b) * v; if (s > -0.5 && s < 30 && Math.abs((z - b) * u - (x - a) * v) < w) return true; } return false; };
    const free = (x: number, z: number): boolean => { const o = cell(x, z); return o >= 0 && !mapped[o] && field.read(x, z) > 0.3 && !solid(x, z) && !driven(x, z) && ![...stand.near(x, z, 2.2)].some(([a, b]) => Math.hypot(a - x, b - z) < 2.2); };
    const wears = (id: string): Style => { const all = has.front.reduce((a, q) => a + q[1], 0); let u = dice(id, 'front') * all; for (const [s, n] of has.front) { u -= n; if (u < 0) return s; } return 'open'; };
    const pieces = (p: number[][], style: Style, up: number, id: string, piers: boolean): void => { let run: number[][] = []; for (const q of [...p, null]) { if (q && free(q[0], q[1])) { run.push(q); continue; } if (run.length > 2) { build(style, run, up, id, piers); out.made += run.length * 0.6; } run = []; } };
    const P = K.p, STEP = 0.6;
    interface Spot { x: number; z: number; u: number; v: number; who: number; far: number }
    const lined: Spot[][] = [];
    for (const [first, n] of K.runs.slice(0, many)) {
      if (n < 3 || Math.max(Math.abs(P[first * POINT]), Math.abs(P[first * POINT + 1])) > REACH + 60 || P[first * POINT + 4] < 0.6) continue; // (kerbs with grass behind them have their walk apart)
      const l: Spot[] = [];
      for (let i = first; i + 1 < first + n; i++) {
        const o = i * POINT, q = o + POINT, L = Math.hypot(P[q] - P[o], P[q + 1] - P[o + 1]), m = Math.max(1, Math.round(L / STEP));
        for (let k = 0; k < m; k++) {
          const t = k / m, at = (e: number): number => P[o + e] * (1 - t) + P[q + e] * t, u = at(2), v = at(3), c = Math.hypot(u, v) || 1, w = at(4) + 0.24, x = at(0) + (u / c) * w, z = at(1) + (v / c) * w;
          if (P[o + 7] > 0.5 || P[o + 4] < 0.6 || Math.max(Math.abs(x), Math.abs(z)) > REACH) { l.push({ x, z, u: u / c, v: v / c, who: -2, far: 0 }); continue; }
          const [who, far] = ray(x, z, u / c, v / c, 19);
          let over = false; // (from an island in the road one looks at the houses beyond it)
          for (let s = 1; s < far && !over; s += 1.5) over = field.read(x + (u / c) * s, z + (v / c) * s) < -0.3;
          l.push({ x, z, u: u / c, v: v / c, who: over ? -2 : who, far: over ? 0 : far });
        }
      }
      lined.push(l);
    }
    // (on a street without a kerb they stand a step off the tar, which people walk on)
    if (lanes) for (const q of bare) for (const side of [-1, 1]) {
      const l: Spot[] = [], m = Math.round(q.line.length / STEP);
      for (let k = 0; k <= m; k++) {
        const s = (q.line.length * k) / m, [x, z] = q.line.at(s, side * (q.half + step)), [a, b] = q.line.at(s), c = Math.hypot(x - a, z - b) || 1, u = (x - a) / c, v = (z - b) / c;
        if (Math.max(Math.abs(x), Math.abs(z)) > REACH || solid(x, z)) { l.push({ x, z, u, v, who: -2, far: 0 }); continue; }
        const [who, far] = ray(x, z, u, v, 17);
        l.push({ x, z, u, v, who, far });
      }
      if (l.length > 3) lined.push(l);
    }
    // (between the shops of a Balinese street lie the ways into the families' courts, each through its split gate in a wall of brick)
    if (bali) for (const l of lined) for (let a = 0; a < l.length;) {
      if (l[a].who === -2 || l[a].far < 5) { a++; continue; }
      let b = a;
      while (b < l.length && l[b].who !== -2 && l[b].far >= 5) b++;
      const gap = l.slice(a, b), id = `court ${Math.round(l[a].x)} ${Math.round(l[a].z)}`, long = gap.length * STEP;
      a = b;
      if (long < 2.6 || long > 26 || dice(id, 'open') < 0.2) continue;
      const door = (0.35 + 0.3 * dice(id, 'door')) * gap.length;
      for (const run of [gap.filter((_, i) => i < door - 0.62 / STEP), gap.filter((_, i) => i > door + 0.62 / STEP)]) pieces(run.map((q) => [q.x, q.z]), 'brick', 1.75 + 0.3 * dice(id, 'high'), id, true);
      for (const q of gap) q.who = -2;
      const at = gap[Math.min(gap.length - 1, Math.floor(door))]; signs.push(Math.round(at.x), Math.round(at.z));
    }
    for (const l of lined) {
      // the gaps between houses are shared out among the neighbours
      for (let a = 0; a < l.length;) {
        if (l[a].who !== -1) { a++; continue; }
        let b = a;
        while (b < l.length && l[b].who === -1) b++;
        const left = a ? l[a - 1].who : -2, right = b < l.length ? l[b].who : -2, m = b - a, take = Math.min(m, Math.round(5 / STEP));
        if (left >= 0 && right >= 0 && m * STEP < 11) for (let i = a; i < b; i++) l[i].who = i < (a + b) / 2 ? left : right;
        else { if (left >= 0) for (let i = a; i < a + take; i++) l[i].who = left; if (right >= 0) for (let i = b - 1; i >= b - take; i--) if (l[i].who < 0) l[i].who = right; }
        a = b;
      }
      let before: { who: number; far: number } | null = null;
      for (let a = 0; a < l.length;) {
        const who = l[a].who;
        let b = a;
        while (b < l.length && l[b].who === who) b++;
        const some = l.slice(a, b), deep = some.map((s) => s.far).filter((d) => d > 0 && d < 19).sort((p, q) => p - q), far = deep[deep.length >> 1] ?? 0;
        if (who >= 0 && far > (lanes ? 0.7 : 1.1) && (b - a) * STEP > (lanes ? 2.4 : 3)) {
          const id = homes[who].id, worn = wears(id), style: Style = worn === 'boards' && far < 2.2 ? 'open' : worn, up = has.high * (0.85 + 0.35 * dice(id, 'high')), dug = some.some((s) => driven(s.x, s.z));
          if (style !== 'open') {
            // a gap for whoever comes on foot, unless they walk up the drive
            const gate = dug && dice(id, 'gate') < 0.6 ? -9 : (0.25 + 0.5 * dice(id, 'door')) * some.length, tall = !!lanes && up > 1.5 && style !== 'hedge' && style !== 'slats', car = lanes && far > 2 && some.length * STEP > 6 && dice(id, 'car') < (tall ? 0.75 : 0.5) ? (dice(id, 'end') < 0.5 ? 0 : some.length - 2.7 / STEP) : -99, line = some.map((s, i) => (Math.abs(i - gate) * STEP < 0.62 || (i >= car && i < car + 2.7 / STEP) ? null : [s.x, s.z]));
            // (before a high wall both are shut with gates of sheet iron, or most are)
            if (tall && dice(id, 'shut') < 0.85) for (let i = 0; i < line.length; i++) if (!line[i]) {
              let j = i;
              while (j < line.length && !line[j]) j++;
              const p = some.slice(Math.max(0, i - 1), j + 1).map((s) => [s.x, s.z]);
              if (p.length > 1 && p.every((q) => free(q[0], q[1]))) { gate_(p, up - 0.08, tone(GATES[Math.floor(dice(id, 'gates') * GATES.length)]), dice(id, 'make')); screens.push([p, up]); }
              i = j;
            }
            let run: number[][] = [];
            for (const q of [...line, null]) { if (q) { run.push(q); continue; } pieces(run, style, up, id, true); if (style === 'both') pieces(run.map((e, i) => { const s = some[Math.min(some.length - 1, i)]; return [e[0] + s.u * 0.55, e[1] + s.v * 0.55]; }), 'hedge', 1.2, id, false); run = []; }
          }
          // between two gardens it runs on from the street to the houses; and behind their fronts a tall one keeps the back to themselves
          if (before && before.who >= 0 && before.who !== who) {
            const s = l[a], near = Math.min(far, before.far), other = wears(homes[before.who].id), kind = style !== 'open' ? style : other;
            if (kind !== 'open' && near > (style !== 'open' && other !== 'open' ? 2.5 : 4.5)) pieces(steps([s.x + s.u * 0.5, s.z + s.v * 0.5], [s.x + s.u * near, s.z + s.v * near], STEP), kind === 'both' ? 'hedge' : kind, up, id, false);
            if (has.side) {
              const d = Math.max(far, before.far) + 1.4 + 2 * dice(id, 'back'), x = s.x + s.u * d, z = s.z + s.v * d, A = ray(x, z, -s.v, s.u, 8), B = ray(x, z, s.v, -s.u, 8);
              if (!solid(x, z) && A[1] + B[1] > 1.2 && A[1] < 8 && B[1] < 8) pieces(steps([x - s.v * (A[1] - 0.05), z + s.u * (A[1] - 0.05)], [x + s.v * (B[1] - 0.05), z - s.u * (B[1] - 0.05)], STEP), has.side, has.side === 'hedge' ? 1.6 : 1.75, id, false);
            }
          }
        }
        before = who >= 0 ? { who, far } : null;
        a = b;
      }
    }
  }
  // ---- and what somebody saw stand there
  const points = (l: number[]): number[][] => { const q: number[][] = []; for (let i = 0; i + 3 < l.length; i += 2) q.push(...steps([l[i], l[i + 1]], [l[i + 2], l[i + 3]], 0.6).slice(i ? 1 : 0)); return q; };
  for (const [i, f] of (told?.put.fences ?? []).entries()) {
    telling = { color: f.color };
    const p = points(f.line), col = tone(f.color), id = `told/${i}`;
    if (/^(rails|gate|railings|mesh)$/.test(f.style)) {
      if (f.style === 'rails') rails(p, f.h, col); else if (f.style === 'gate') gate_(p, f.h, col, 0.2); else bars(p, f.h, col, f.style === 'mesh');
      if (f.style !== 'gate') screens.push([p, f.h]);
      lines.push(p);
    } else build(f.style as Style, p, f.h, id, false);
  }
  for (const [i, f] of (told?.hedges ?? []).entries()) { telling = { color: f.color }; const p = points(f.line); hedge(p, f.h, 100 + i); lines.push(p); screens.push([p, f.h]); }
  telling = null;
  for (const q of told?.bushes ?? []) {
    const n = kinds.length;
    kinds.push({ form: q.form ?? 'sclero', name: 'bush', leaf: q.color ? (linear(q.color).map((v) => v * 0.45) as typeof leaf) : leaf, bloom: q.bloom ? linear(q.bloom) : null, h: [q.h, q.h] } as unknown as Hedges['kinds'][number]);
    rows.push(n, q.x, q.z, q.h, 6.28 * dice(q.x, q.z), q.w ? q.w / Math.max(0.2, q.h) : 1, 1);
  }
  return { hedges: rows.length ? { kinds } : null, rows: new Float32Array(rows), screens, lines, signs, ...out };
}
