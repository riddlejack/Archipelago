// AMERICA'S CAPITOLS. A town with one is known by it, and its great avenue ends in it: a long house of stone on a lawn, with columns under a gable at its middle, and over
// that a drum ringed with columns, a ribbed dome, a lantern and somebody of bronze or gold on top. The map tells their heights now and then, their walls hardly ever:
// Austin's stood at the end of Congress Avenue like a block of flats with a cap on it, and Madison's as one box of 87 metres.
import { BLANK, GILT, SHEET, TRIM, type Mesh, type Pt } from './houses-mesh';
import type { House } from './houses-raise';
import type { Lot } from './houses';
import { within, type KitHouse, type Plot } from './plot';

const GLASS = 11, STONE = 19, BRICK = 16;
type Rgb = readonly [number, number, number];
/** what they are built of, as light comes back from it */
const WALLS = { marble: [0.64, 0.625, 0.58], limestone: [0.53, 0.485, 0.4], granite: [0.41, 0.4, 0.38], sandstone: [0.46, 0.375, 0.26], red: [0.4, 0.245, 0.185], brick: [0.225, 0.1, 0.068] } satisfies Record<string, Rgb>;
/** and what their domes are covered with; `stone` is the wall's own */
const DOMES = { gold: null, stone: null, white: [0.62, 0.615, 0.59], lead: [0.33, 0.34, 0.345], copper: [0.17, 0.095, 0.06], dark: [0.075, 0.07, 0.062], green: [0.2, 0.33, 0.27] } satisfies Record<string, Rgb | null>;
/** Where, how high to the tip in metres (List of state and territorial capitols, Wikipedia), the walls, the dome, and whoever stands on it. */
export const CAPITOLS: [number, number, number, keyof typeof WALLS, keyof typeof DOMES, 'gold' | 'bronze'][] = [
  [32.3777, -86.3006, 36, 'marble', 'white', 'bronze'], [33.4482, -112.097, 28, 'sandstone', 'copper', 'gold'], [34.7467, -92.289, 70, 'limestone', 'stone', 'gold'], [38.5766, -121.4933, 75, 'marble', 'lead', 'gold'],
  [39.7393, -104.9848, 83, 'granite', 'gold', 'gold'], [41.7642, -72.6823, 78, 'marble', 'gold', 'gold'], [33.749, -84.388, 83, 'limestone', 'gold', 'bronze'], [43.6178, -116.1996, 63, 'sandstone', 'stone', 'gold'],
  [39.7983, -89.6546, 110, 'limestone', 'lead', 'bronze'], [39.7686, -86.1626, 78, 'limestone', 'green', 'bronze'], [41.5912, -93.6039, 84, 'sandstone', 'gold', 'gold'], [39.0481, -95.678, 99, 'limestone', 'copper', 'bronze'],
  [38.1867, -84.8753, 64, 'limestone', 'stone', 'bronze'], [44.3072, -69.7817, 56, 'granite', 'copper', 'gold'], [42.3582, -71.0637, 48, 'brick', 'gold', 'gold'], [42.7336, -84.5555, 82, 'limestone', 'white', 'bronze'],
  [44.9551, -93.1022, 68, 'marble', 'stone', 'gold'], [32.3039, -90.1821, 55, 'limestone', 'stone', 'gold'], [38.5791, -92.1729, 73, 'limestone', 'stone', 'bronze'], [46.5857, -112.0184, 50, 'sandstone', 'copper', 'bronze'],
  [39.164, -119.7663, 34, 'sandstone', 'lead', 'bronze'], [43.2067, -71.5382, 46, 'granite', 'gold', 'gold'], [40.2043, -74.77, 44, 'limestone', 'gold', 'gold'], [35.7804, -78.6391, 30, 'granite', 'green', 'bronze'],
  [35.4922, -97.5033, 82, 'limestone', 'stone', 'bronze'], [40.2643, -76.8836, 83, 'granite', 'green', 'gold'], [41.8309, -71.4149, 68, 'marble', 'stone', 'gold'], [34.0003, -81.0332, 55, 'granite', 'copper', 'bronze'],
  [44.3672, -100.3461, 49, 'limestone', 'dark', 'bronze'], [30.2747, -97.7404, 92, 'red', 'stone', 'bronze'], [40.7774, -111.8882, 87, 'granite', 'copper', 'bronze'], [44.2623, -72.5806, 41, 'granite', 'gold', 'bronze'],
  [47.0358, -122.9049, 87, 'sandstone', 'stone', 'bronze'], [38.3363, -81.6123, 89, 'limestone', 'gold', 'gold'], [43.0747, -89.3842, 87, 'marble', 'stone', 'gold'], [41.1402, -104.8203, 45, 'sandstone', 'gold', 'gold'],
  [38.8899, -77.0091, 88, 'marble', 'white', 'bronze'], [23.1353, -82.3596, 92, 'limestone', 'gold', 'gold'],
];
const NAMED = /\b(capitol|capitolio|state ?house)\b/i;

/** `body`: the house, whose long fronts have a portico at the middle; `dome`: what stands over it, up to `tip` metres over the ground, its drum so wide. `way`: how the house lies. */
export interface Capitol { is: 'body' | 'dome'; tip: number; r: number; wall: Rgb; stuff: number; dome: keyof typeof DOMES; top: 'gold' | 'bronze'; way: Pt; /** the middle of the dome */ x: number; z: number; /** how long and how deep the whole is */ long: number; deep: number }

const circle = (x: number, z: number, r: number, n: number): number[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i * 2 * Math.PI) / n) * r, z + Math.sin((i * 2 * Math.PI) / n) * r]).flat();

/** Which way an outline lies: along its longer side, and how long and how deep it is. */
export function lie(p: ArrayLike<number>): { way: Pt; long: number; deep: number } {
  let c = 0, s = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], a = 4 * Math.atan2(dz, dx), L = Math.hypot(dx, dz); c += L * L * Math.cos(a); s += L * L * Math.sin(a); }
  const a0 = Math.atan2(s, c) / 4, span = (ux: number, uz: number): number => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < p.length; i += 2) { const d = p[i] * ux + p[i + 1] * uz; lo = Math.min(lo, d); hi = Math.max(hi, d); } return hi - lo; };
  const way: Pt = [Math.cos(a0), Math.sin(a0)], long = span(...way), deep = span(-way[1], way[0]);
  return deep > long ? { way: [-way[1], way[0]], long: deep, deep: long } : { way, long, deep };
}
/** How high the dome of the capitol of that name at that spot rises; 0 where there is none. */
export function tipOf(plot: Plot, name: string, x: number, z: number): number {
  if (!NAMED.test(name)) return 0;
  for (const [la, lo, tip] of CAPITOLS) { const [X, Z] = plot.frame.plan(la, lo); if (Math.hypot(X - x, Z - z) < 120) return tip; }
  return 0;
}

/** Makes a capitol out of whatever the map has of one: its walls as they are drawn, at the height most of them have, and one dome over its middle. */
export function capitols(all: Lot[], plot: Plot): Lot[] {
  const { lat, lon } = plot.frame;
  for (const [la, lo, tip, wall, dome, top] of CAPITOLS) {
    if (Math.abs(la - lat) > 0.06 || Math.abs(lo - lon) > 0.08) continue;
    // (a house told in parts is none of the lots itself: its outline and its name are the map's)
    const [x0, z0] = plot.frame.plan(la, lo), sheet = (r: ArrayLike<number>): number => { let v = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) v += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(v / 2); };
    const found = (plot.map.building ?? []).filter((q) => q.kind === 3 && NAMED.test(String(q.props['@name'] ?? '')) && Math.hypot(q.p[0][0] - x0, q.p[0][1] - z0) < 200).map((q) => ({ q, area: sheet(q.p[0]) })).sort((a, b) => b.area - a.area)[0], one = found && all.find((l) => l.group === found.q.id);
    if (!one || found.area < 700) continue;
    let line = Array.from(found.q.p[0]); let sx = 0, sz = 0, sa = 0, around = 0;
    for (let i = 0, j = line.length - 2; i < line.length; j = i, i += 2) { const v = line[j] * line[i + 1] - line[i] * line[j + 1]; sa += v; sx += (line[j] + line[i]) * v; sz += (line[j + 1] + line[i + 1]) * v; around += Math.hypot(line[i] - line[j], line[i + 1] - line[j + 1]); }
    // (round the way the lots' own outlines go, or its walls would face inward)
    const own = one.rings[0]; let turn = 0; for (let i = 0, j = own.length - 2; i < own.length; j = i, i += 2) turn += own[j] * own[i + 1] - own[i] * own[j + 1];
    if (turn * sa < 0) { const back: number[] = []; for (let i = line.length - 2; i >= 0; i -= 2) back.push(line[i], line[i + 1]); line = back; }
    const whole: Lot = all.find((l) => l.group === found.q.id && !l.part) ?? { ...one, rings: [line], x: sx / (3 * sa), z: sz / (3 * sa), area: found.area, around, told: 0, part: true };
    const mine = all.filter((l) => l.group === whole.group || within([line], l.x, l.z) || (l.part && l.area > 25 && Math.hypot(l.x - whole.x, l.z - whole.z) < 0.35 * Math.sqrt(whole.area)));
    // the middle: a round piece of it says where, or else the outline does
    const round = mine.filter((l) => l !== whole && l.area > 40 && l.rings[0].length >= 22 && l.area > 0.86 * (l.around ** 2 / (4 * Math.PI)) && Math.hypot(l.x - whole.x, l.z - whole.z) < 0.4 * Math.sqrt(whole.area)).sort((a, b) => b.told - a.told || b.area - a.area), mid = round[0] ?? whole;
    // which way it lies, and how long it is
    const { way, long, deep } = lie(whole.rings[0]);
    // how high its walls stand: as most of what is told, never as high as the dome
    const low = mine.filter((l) => l.from < 1 && l.told > 9 && l.told < 0.52 * tip && l.area > 0.05 * whole.area).sort((a, b) => a.told - b.told);
    let half = low.reduce((q, l) => q + l.area, 0) / 2, body = Math.min(34, Math.max(0.4 * Math.min(tip, 50), 0.29 * tip));
    for (const l of low) if ((half -= l.area) <= 0) { body = l.told; break; }
    // (Sacramento's is told at two thirds of what it is: nearly all of them stand to 0.3 of their tip)
    const more = body < 0.27 * tip ? (0.3 * tip) / body : 1; if (more > 1) { body *= more; for (const l of low) l.told = Math.min(0.36 * tip, l.told * more); }
    const lit = round.filter((l) => l.told > 0.6 * tip).map((l) => Math.sqrt(l.area / Math.PI)).filter((r) => r > 0.085 * tip && r < 0.15 * tip), r = Math.min(0.3 * deep, lit.length ? Math.max(...lit) : 0.12 * tip), spec = { tip, r, wall: WALLS[wall], stuff: wall === 'brick' ? BRICK : STONE, dome, top, way, x: mid.x, z: mid.z, long, deep };
    // what stays of it: the pieces of its walls, or the one outline
    const walls = low.filter((l) => l.part && l !== whole), kept = walls.reduce((q, l) => q + l.area, 0) > 0.55 * whole.area && walls.length < 30 ? walls : [whole];
    for (const l of kept) { l.told = kept.length > 1 ? Math.min(l.told, body + 5) : body; l.from = 0; l.floors = 0; l.roof = 'flat'; l.rise = 0; l.use = 'civic'; l.capitol = { ...spec, is: 'body' }; }
    const ring = circle(spec.x, spec.z, 1.36 * r, 24), stay = new Set(kept), base = Math.min(...kept.map((l) => l.told));
    const gone = new Set(mine), high: Lot = { ...whole, rings: [ring], x: spec.x, z: spec.z, area: Math.PI * (1.36 * r) ** 2, around: 2 * Math.PI * 1.36 * r, told: tip, from: base - 0.6, floors: 0, rise: 0, roof: 'flat', use: 'civic', part: true, capitol: { ...spec, is: 'dome' } };
    all = [...all.filter((l) => !gone.has(l) && l !== whole), ...stay, high];
  }
  return all;
}

/** The kit's house such walls are: of cut stone, in three or four tall floors, with a cornice. */
export function stately(k: KitHouse, c: Capitol, high: number): KitHouse {
  const f = [...k.facts], first = high > 17 ? 6.6 : 5, floors = Math.max(1, Math.round((high - first - 1.6) / 6)), storey = (high - first - 1.6) / floors;
  f[3] = c.stuff; f[11] = 0; f[19] = 0; f[20] = 1.45; f[21] = Math.min(3.5, storey * 0.58); f[22] = Math.min(1.3, storey * 0.2); f[23] = 1; f[24] = 2; f[25] = 2; f[26] = 0.3; f[27] = 1; f[28] = 13070; f[29] = 0.8; f[31] = first; f[37] = 1; f[38] = 0; f[48] = 0.12; f[51] = 0.1;
  return { ...k, family: 'capitol', use: 'civic', facts: f, roof: 'flat', bay: 4.7, storey, first, crown: 1.3, upstand: 0.4, front: [2, 0, 0, 0, 0], side: [2, 0, 0, 0, 0], back: [2, 0, 0, 0, 0], items: [] };
}
/** Its colors, whatever the kit's are. */
export function hued(f: Float32Array, c: Capitol): void {
  const pale = c.stuff === BRICK ? ([0.6, 0.58, 0.52] as Rgb) : c.wall, skin = DOMES[c.dome];
  for (const q of [0, 1, 2]) { f[q] = f[44 + q] = c.wall[q]; f[8 + q] = Math.min(0.72, pale[q] * 1.1); f[12 + q] = 0.8 * pale[q]; f[16 + q] = skin ? skin[q] : pale[q]; f[4 + q] = [0.2, 0.195, 0.185][q]; }
  f[3] = c.stuff; f[48] = 0.12;
}

/** Round, tall and mostly columns. What it rises to in the end. */
export function rotunda(M: Mesh, h: House, c: Capitol): number {
  const y0 = h.foot, tip = h.ground + c.tip, H = tip - y0, R = c.r, { x, z } = c, near = Math.hypot(x, z) < 900, n = near ? 36 : 20, N = near ? 24 : 16, W = 1.22 * R; // (W: out to its columns)
  const at = (f: number): number => y0 + f * H, ring = (r: number, a: number, b: number, kind: number): void => M.turned(x, z, [[r, a], [r, b]], n, kind);
  /** a band that stands out, its upper side sloping away */
  const cornice = (r: number, y: number, tall: number, out: number): void => M.turned(x, z, [[r, y - 0.35 * tall], [r + 0.6 * out, y], [r + out, y + 0.1 * tall], [r + out, y + 0.65 * tall], [r * 0.96, y + tall]], n, TRIM);
  const slab = (a: number, r: number, wide: number, y: number, Y: number, kind: number): void => { const ux = Math.cos(a), uz = Math.sin(a), q = wide / 2; M.upright(x + ux * r - uz * q, z + uz * r + ux * q, x + ux * r + uz * q, z + uz * r - ux * q, y, Y, Y, kind, 0, 2); };
  // what it stands on: a plain round base with a moulding
  const a0 = at(0.12), a1 = at(0.385), a2 = at(0.48), a3 = at(0.755);
  ring(1.36 * R, y0 - 1, at(0.075), BLANK); cornice(1.36 * R, at(0.075), 0.018 * H, 0.3); ring(1.27 * R, at(0.09), a0, BLANK); M.turned(x, z, [[1.36 * R, at(0.093)], [1.27 * R, at(0.093)]], n, TRIM); M.turned(x, z, [[1.3 * R, a0], [R, a0]], n, TRIM);
  // the wall behind the columns, a tall window between every two
  ring(R, a0, a1, BLANK);
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) * 2 * Math.PI) / N, w = Math.min(1.9, ((2 * Math.PI * R) / N) * 0.46), tall = a1 - a0;
    if (near) slab(a, R * Math.cos(Math.PI / n) + 0.1, w + 0.5, a0 + 0.12 * tall, a0 + 0.84 * tall, TRIM);
    slab(a, R * Math.cos(Math.PI / n) + 0.16, w, a0 + 0.16 * tall, a0 + 0.79 * tall, GLASS);
    const b = (i * 2 * Math.PI) / N, cx = x + Math.cos(b) * W, cz = z + Math.sin(b) * W, q = Math.min(0.62, 0.052 * R), sides = near ? 10 : 6;
    M.turned(cx, cz, [[q * 1.35, a0], [q * 1.35, a0 + 0.35], [q, a0 + 0.55], [q * 0.86, a1 - 0.9], [q * 1.1, a1 - 0.75], [q * 1.45, a1 - 0.1], [q * 1.45, a1]], sides, TRIM);
  }
  // the beam they carry, its ceiling, and a balustrade
  M.turned(x, z, [[R, a1], [W * 1.06, a1]], n, TRIM); ring(W * 1.06, a1, a1 + 0.03 * H, TRIM); cornice(W * 1.06, a1 + 0.03 * H, 0.022 * H, 0.055 * R);
  if (near) { const y = a1 + 0.047 * H; for (let i = 0; i < N * 4; i++) { const a = (i * Math.PI) / (N * 2), post = i % 4 === 0; M.box(x + Math.cos(a) * W, z + Math.sin(a) * W, Math.cos(a), Math.sin(a), post ? 0.28 : 0.1, post ? 0.3 : 0.1, y, y + 1.05, TRIM); } M.turned(x, z, [[W - 0.2, y + 1.02], [W + 0.2, y + 1.02], [W + 0.2, y + 1.2], [W - 0.2, y + 1.2]], n, TRIM); }
  // the upper drum
  ring(1.03 * R, a1 + 0.04 * H, a2, BLANK);
  for (let i = 0; i < N; i++) { const a = ((i + 0.5) * 2 * Math.PI) / N, w = Math.min(1.5, ((2 * Math.PI * R) / N) * 0.4); slab(a, 1.03 * R * Math.cos(Math.PI / n) + 0.1, w, a1 + 0.058 * H, a2 - 0.022 * H, GLASS); if (near) { const b = (i * 2 * Math.PI) / N; M.box(x + Math.cos(b) * 1.04 * R, z + Math.sin(b) * 1.04 * R, Math.cos(b), Math.sin(b), 0.18, 0.35, a1 + 0.05 * H, a2, TRIM); } }
  cornice(1.03 * R, a2, 0.02 * H, 0.05 * R);
  // the dome, a little steeper than half a ball, with its ribs
  const kind = c.dome === 'gold' ? GILT : c.dome === 'stone' ? TRIM : SHEET, d0 = a2 + 0.018 * H, rise = a3 - d0, steps = near ? 12 : 7, end = Math.acos(0.2), arc = (t: number): Pt => [0.99 * R * Math.cos(end * t) ** 0.94, d0 + (rise * Math.sin(end * t)) / Math.sin(end)], line = Array.from({ length: steps + 1 }, (_, i) => arc(i / steps));
  M.turned(x, z, line, n, kind);
  const ribs = near ? 16 : 0;
  for (let i = 0; i < ribs; i++) { const a = ((i + 0.5) * 2 * Math.PI) / ribs, ux = Math.cos(a), uz = Math.sin(a); for (let s = 0; s < steps; s++) {
    const [r0, v0] = line[s], [r1, v1] = line[s + 1], l = Math.hypot(r1 - r0, v1 - v0), nr = (v1 - v0) / l, ny = (r0 - r1) / l, w0 = 0.036 * R * (0.35 + 0.65 * (r0 / R)), w1 = 0.036 * R * (0.35 + 0.65 * (r1 / R)), up = 0.022 * R;
    const pt = (r: number, v: number, w: number, o: number): [number, number, number] => [x + ux * (r + nr * o) - uz * w, v + ny * o, z + uz * (r + nr * o) + ux * w];
    M.flat4([pt(r0, v0, w0, up), pt(r0, v0, -w0, up), pt(r1, v1, -w1, up), pt(r1, v1, w1, up)], ux * nr, ny, uz * nr, kind);
    M.flat4([pt(r0, v0, w0, -0.1), pt(r0, v0, w0, up), pt(r1, v1, w1, up), pt(r1, v1, w1, -0.1)], -uz, 0, ux, kind); M.flat4([pt(r0, v0, -w0, up), pt(r0, v0, -w0, -0.1), pt(r1, v1, -w1, -0.1), pt(r1, v1, -w1, up)], uz, 0, -ux, kind);
  } }
  // the lantern: a small temple of columns with a cap of its own, and whoever stands on that
  const q = 0.17 * R, l0 = a3 - 0.004 * H, l1 = at(0.865), l2 = at(0.915), m = near ? 14 : 8;
  M.turned(x, z, [[1.5 * q, l0], [1.5 * q, l0 + 0.012 * H], [0.72 * q, l0 + 0.014 * H], [0.72 * q, l1]], m, TRIM);
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; M.box(x + Math.cos(a) * 1.12 * q, z + Math.sin(a) * 1.12 * q, Math.cos(a), Math.sin(a), 0.11 * q, 0.11 * q, l0 + 0.012 * H, l1, TRIM); slab(a + Math.PI / 8, 0.72 * q + 0.03, 0.34 * q, l0 + 0.03 * H, l1 - 0.018 * H, GLASS); }
  M.turned(x, z, [[0.6 * q, l1 - 0.01], [1.35 * q, l1], [1.35 * q, l1 + 0.012 * H], [1.05 * q, l1 + 0.014 * H], [0.86 * q, l1 + 0.032 * H], [0.36 * q, l2], [0.3 * q, l2 + 0.006 * H]], m, kind === SHEET ? SHEET : kind);
  const g = l2 + 0.006 * H, s = tip - g, hue = c.top === 'gold' ? GILT : SHEET; // (somebody in a long robe, one arm raised)
  M.turned(x, z, [[0.17 * s, g], [0.17 * s, g + 0.1 * s], [0.12 * s, g + 0.12 * s], [0.13 * s, g + 0.3 * s], [0.085 * s, g + 0.52 * s], [0.115 * s, g + 0.7 * s], [0.04 * s, g + 0.76 * s], [0.055 * s, g + 0.83 * s], [0.045 * s, g + 0.88 * s], [0, g + 0.9 * s]], 10, hue);
  M.box(x + c.way[0] * 0.13 * s, z + c.way[1] * 0.13 * s, c.way[0], c.way[1], 0.025 * s, 0.025 * s, g + 0.62 * s, tip, hue);
  return tip;
}

/** Its walls' own: flat pillars between the windows, and at the middle of either long front six or eight columns under a gable, over broad steps. */
export function porticoed(M: Mesh, h: House, c: Capitol, top: number): void {
  const H = h.eave, first = h.ground + (H > 17 ? 6.6 : 5), high = top - 1.3;
  if (H < 8) return;
  for (const e of h.edges) {
    if (e.L < 6 || e.beside > top - 2.2) continue;
    const n = Math.max(1, Math.round(e.L / 4.7)), nx = -e.dz, nz = e.dx;
    for (let i = 0; i <= n; i++) { const u = Math.min(e.L - 0.55, Math.max(0.55, (i * e.L) / n)), cx = e.x + e.dx * u + nx * 0.14, cz = e.z + e.dz * u + nz * 0.14; M.box(cx, cz, e.dx, e.dz, 0.46, 0.2, first, high, TRIM); }
    M.ledge([e.x, e.z], [e.x + e.dx * e.L, e.z + e.dz * e.L], first - 0.75, first - 0.1, 0.42);
  }
  // the outermost wall of either long side, right before the dome (and of all four where it lies as a cross, as Madison's does)
  const [wx, wz] = c.way, sides: [number, number, number][] = [[-wz, wx, c.deep], [wz, -wx, c.deep]];
  if (c.deep > 0.85 * c.long) sides.push([wx, wz, c.long], [-wx, -wz, c.long]);
  for (const [ox, oz, through] of sides) {
    let best: House['edges'][number] | null = null, out = -Infinity;
    for (const e of h.edges) {
      const nx = -e.dz, nz = e.dx, u = (c.x - e.x) * e.dx + (c.z - e.z) * e.dz, d = (e.x - c.x) * ox + (e.z - c.z) * oz;
      if (nx * ox + nz * oz > 0.95 && e.L > 8 && u > 1 && u < e.L - 1 && d > out) { out = d; best = e; }
    }
    if (!best || out < 0.32 * through) continue;
    const e = best, u0 = (c.x - e.x) * e.dx + (c.z - e.z) * e.dz, half = Math.min(u0 - 0.3, e.L - u0 - 0.3, Math.max(8, 0.13 * c.long)), many = half > 10 ? 8 : 6, deep = 4.2, y1 = Math.min(high - 0.4, h.ground + 0.86 * H), at = (u: number, o: number): Pt => [e.x + e.dx * (u0 + u) + ox * o, e.z + e.dz * (u0 + u) + oz * o];
    if (half < 5) continue;
    const box = (u: number, U: number, o: number, O: number, y: number, Y: number, kind = TRIM, under = false): void => { const [x, z] = at((u + U) / 2, (o + O) / 2); M.box(x, z, e.dx, e.dz, (U - u) / 2, (O - o) / 2, y, Y, kind, kind, under); };
    // steps up to the first floor's level, and the stone they lie between
    const f0 = h.base - 0.4, f1 = h.ground + Math.min(4.2, 0.17 * H), N = 14;
    box(-half, half, 0, deep, f0, f1, BLANK); for (let i = 0; i < N; i++) box(-half * 0.8, half * 0.8, deep, deep + (N - i) * 0.42, f0, f1 - ((i + 1) * (f1 - h.ground)) / (N + 1), TRIM);
    for (const s of [-1, 1]) box(s > 0 ? half * 0.8 : -half, s > 0 ? half : -half * 0.8, deep, deep + 5.2, f0, f1 - 0.6, BLANK);
    const q = Math.min(0.72, half / many / 2.4), gap = (2 * (half - 1.1)) / (many - 1);
    for (let i = 0; i < many; i++) { const [x, z] = at(-half + 1.1 + i * gap, deep - 1); M.box(x, z, e.dx, e.dz, q * 1.4, q * 1.4, f1, f1 + 0.35, TRIM); M.turned(x, z, [[q * 1.25, f1 + 0.35], [q, f1 + 0.7], [q * 0.98, f1 + 0.4 * (y1 - f1)], [q * 0.84, y1 - 1.3], [q * 1.05, y1 - 1.15], [q * 1.4, y1 - 0.25]], 14, TRIM); M.box(x, z, e.dx, e.dz, q * 1.4, q * 1.4, y1 - 0.25, y1, TRIM); }
    // the beam and the gable over it
    const beam = 0.07 * H, eaves = y1 + beam, tall = 0.27 * half;
    box(-half, half, -0.3, deep, y1, eaves, TRIM, true); box(-half - 0.5, half + 0.5, -0.3, deep + 0.5, eaves, eaves + 0.45, TRIM, true);
    const y = eaves + 0.45, [ax, az] = at(-half, deep - 0.25), [bx, bz] = at(half, deep - 0.25), [tx, tz] = at(0, deep - 0.25), o = M.corner(ax, y, az, ox, 0, oz, 0, 0, BLANK, 0); M.corner(bx, y, bz, ox, 0, oz, 2 * half, 0, BLANK, 0); M.corner(tx, y + tall, tz, ox, 0, oz, half, 1, BLANK, 0);
    M.tri(o, o + 1, o + 2); M.tri(o, o + 2, o + 1);
    const l = Math.hypot(half + 0.6, tall);
    for (const s of [-1, 1]) { // its two slopes, as thick as a cornice, back to the wall
      const n = [(e.dx * s * tall) / l, (half + 0.6) / l, (e.dz * s * tall) / l] as const, p = (u: number, v: number, w: number): [number, number, number] => { const [x, z] = at(u * s, v); return [x, w, z]; }, back = -(0.2 * through), Y = y + tall, k = 0.55;
      const face = (q_: [number, number, number][], nx: number, ny: number, nz: number, kind: number): void => M.flat4(s > 0 ? q_ : [...q_].reverse(), nx, ny, nz, kind);
      face([p(half + 0.6, deep + 0.5, y + k), p(half + 0.6, back, y + k), p(0, back, Y + k), p(0, deep + 0.5, Y + k)], ...n, TRIM);
      face([p(half + 0.6, deep + 0.5, y), p(half + 0.6, deep + 0.5, y + k), p(0, deep + 0.5, Y + k), p(0, deep + 0.5, Y)], ox, 0, oz, TRIM);
      face([p(half + 0.6, back, y), p(half + 0.6, back, y + k), p(half + 0.6, deep + 0.5, y + k), p(half + 0.6, deep + 0.5, y)], e.dx * s, 0, e.dz * s, TRIM);
      face([p(0, deep + 0.5, Y), p(0, back, Y), p(half + 0.6, back, y), p(half + 0.6, deep + 0.5, y)], -n[0], -n[1], -n[2], TRIM);
    }
  }
}
