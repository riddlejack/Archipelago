// Vineyards, where the map has them. A hillside of vines is one area there; on the ground it is a hundred parcels, each with its own rows, a cart track between one
// and the next. On the Rhine, the Mosel and in Alsace the rows of a slope run straight down it, round the Mediterranean they follow it, and on level ground they lie
// along the parcel. Near by every vine is a plant (plants.ts grows them where one stands: `vines`), farther off the ground is painted with their rows.
import type { PlantsDoc } from '../load';
import { dice, type Plot, type Shape } from './plot';
import { fill } from './roads-field';

/** a parcel: its outline and its holes, which way its rows run, how light it is, and whether grass is sown between them */
export interface Parcel { p: number[][]; way: [number, number]; tone: number; grass: boolean }
export interface Paint { parcels: Parcel[]; leaf: [number, number, number]; bare: boolean }

const APART = 2.0, TRACK = 0.8, LANE = 1.5; // metres from row to row; from a parcel's edge to its first vine; half the cart track between two
const ROW = 5; // metres of a row in one piece (LONG in plant-trellis.ts)
const FAR = 1700; // metres round the middle in which each row of a vineyard is drawn
const PARCEL = [72, 124] as const, WHOLE = 7000; // metres across and along; what is smaller than this many square metres is left in one
const DOWN = /^(DE|LU|AT|CH|CZ|SK)$/;
/** Where the rows run down the hill. Alsace has the habit of the other bank of the Rhine. */
const falls = (plot: Plot): boolean => DOWN.test(plot.kit.cc) || (plot.kit.cc === 'FR' && plot.frame.lat > 47.4 && plot.frame.lon > 6.8);
/** pruned to the wood from November to March, south of the equator half a year later */
const bareIn = (plot: Plot): boolean => { const m = plot.frame.lat > 0 ? plot.kit.month : ((plot.kit.month + 5) % 12) + 1; return m > 10 || m < 4; };
/** the grapes, from the time they colour to the harvest: white ones in the north, blue ones elsewhere */
const ripe = (plot: Plot): [number, number, number] | null => { const m = plot.frame.lat > 0 ? plot.kit.month : ((plot.kit.month + 5) % 12) + 1; return m < 8 || m > 10 ? null : Math.abs(plot.frame.lat) > 47.2 ? [0.235, 0.260, 0.070] : [0.034, 0.028, 0.062]; };
const LEAF: [number, number, number] = [0.068, 0.110, 0.029], WOOD: [number, number, number] = [0.115, 0.092, 0.072];

const area = (p: ArrayLike<number>): number => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2; };

/** What of a ring lies on the near side of a line: u x + v z < d. */
function cut(p: number[], u: number, v: number, d: number): number[] {
  const out: number[] = [];
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const a = p[j] * u + p[j + 1] * v - d, b = p[i] * u + p[i + 1] * v - d;
    if (a < 0 !== b < 0) { const t = a / (a - b); out.push(p[j] + (p[i] - p[j]) * t, p[j + 1] + (p[i + 1] - p[j + 1]) * t); }
    if (b < 0) out.push(p[i], p[i + 1]);
  }
  return out;
}

/** The way most of an outline runs: its sides, each as strong as it is long, turned to where they agree. */
function along(p: ArrayLike<number>): [number, number] {
  let c = 0, s = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const x = p[i] - p[j], z = p[i + 1] - p[j + 1], l = Math.hypot(x, z); if (l > 0.1) { c += (x * x - z * z) / l; s += (2 * x * z) / l; } }
  const a = Math.atan2(s, c) / 2;
  return [Math.cos(a), Math.sin(a)];
}

/** The parcels of the map's vineyards that reach into a square this far each way. */
export function parcels(plot: Plot, shapes: Shape[], half: number): Parcel[] {
  const out: Parcel[] = [], down = falls(plot), [ex, ez] = plot.frame.corner;
  for (const s of shapes) {
    if (s.kind !== 3 || s.props.class !== 'vineyard' || !s.p[0] || s.p[0].length < 6) continue;
    const rings = s.p.map((r) => Array.from(r)), [u, v] = along(rings[0]), big = half < 5000 && Math.abs(area(rings[0])) > WHOLE; // (miles off a parcel is less than a dot)
    const add = (p: number[][]): void => {
      const first = p[0];
      if (!first || Math.abs(area(first)) < 60) return;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let q = 0; q < first.length; q += 2) { x0 = Math.min(x0, first[q]); x1 = Math.max(x1, first[q]); z0 = Math.min(z0, first[q + 1]); z1 = Math.max(z1, first[q + 1]); }
      if (x0 > half || x1 < -half || z0 > half || z1 < -half) return;
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2, e = 15, gx = (plot.ground(x + e, z) - plot.ground(x - e, z)) / (2 * e), gz = (plot.ground(x, z + e) - plot.ground(x, z - e)) / (2 * e), steep = Math.hypot(gx, gz);
      const seed = `${Math.round(x - ex)},${Math.round(z - ez)}`; // (by where it lies on the Earth)
      let way: [number, number] = [u, v];
      if (steep > (down ? 0.07 : 0.14)) way = down ? [gx / steep, gz / steep] : [-gz / steep, gx / steep];
      else if (big && dice(seed, 'turned') < 0.3) way = [-v, u];
      out.push({ p, way: way.map((q) => +q.toFixed(4)) as [number, number], tone: +(0.74 + 0.5 * dice(seed, 'tone')).toFixed(3), grass: dice(seed, 'grass') < 0.7 });
    };
    if (!big) { add(rings); continue; }
    // (strips across the area, each cut into lengths that do not line up with those beside it)
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    const p = rings[0];
    for (let q = 0; q < p.length; q += 2) { const a = p[q] * u + p[q + 1] * v, b = p[q + 1] * u - p[q] * v; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const [w, l] = PARCEL, far = half * 1.5 + l;
    for (let j = Math.floor(Math.max(b0, -far) / w); j * w < Math.min(b1, far); j++) {
      const strip = rings.map((r) => cut(cut(r, -v, u, (j + 1) * w - LANE), v, -u, -j * w - LANE)).filter((r) => r.length > 5);
      if (!strip.length) continue;
      const off = l * dice(j, 'strip');
      for (let i = Math.floor((Math.max(a0, -far) - off) / l); i * l + off < Math.min(a1, far); i++) {
        const one = strip.map((r) => cut(cut(r, u, v, (i + 1) * l + off - LANE), -u, -v, -i * l - off - LANE)).filter((r) => r.length > 5);
        if (one.length) add(one);
      }
    }
  }
  return out;
}

/** Whether this is a country of wine: within the near square vineyards are half of what is not a wood, a street or a house. */
export function wine(plot: Plot, half: number): boolean {
  const n = 128, on = new Uint8Array(n * n), paint = (v: number, s: Shape): void => fill(s.p, half, n, (j, a, e) => { on.fill(v, j * n + a, j * n + e + 1); });
  for (const s of plot.map.land_use ?? []) if (s.kind === 3 && s.props.class !== 'vineyard' && /^(residential|commercial|industrial|retail|cemetery|park|school|recreation|education|medical|pitch)$/.test(String(s.props.class ?? s.props.subtype))) paint(2, s);
  for (const s of plot.map.land_cover ?? []) if (s.kind === 3 && /^(forest|urban|mangrove)$/.test(String(s.props.subtype ?? s.props.class))) paint(2, s);
  for (const s of plot.map.land_use ?? []) if (s.kind === 3 && s.props.class === 'vineyard') paint(1, s);
  let vines = 0, open = 0;
  for (const v of on) { if (v === 1) vines++; if (v !== 2) open++; }
  return vines > 0.12 * n * n && vines > 0.5 * open;
}
/** A country of vineyards no map tells apart, as squares of a quarter of a mile, the parcels of each turned its own way. */
export function quarters(half: number): Shape[] {
  const out: Shape[] = [], size = 410, n = Math.ceil(half / size);
  for (let j = -n - 1; j < n; j++) for (let i = -n - 1; i < n; i++) {
    const bend = (a: number, b: number): number[] => [(a + 0.5 * dice(a, b, 'east')) * size, (b + 0.5 * dice(a, b, 'south')) * size]; // (their corners are where four meet, and no net of squares)
    out.push({ layer: 'land_use', kind: 3, id: `${i},${j}`, p: [Float64Array.from([...bend(i, j), ...bend(i + 1, j), ...bend(i + 1, j + 1), ...bend(i, j + 1)])], props: { class: 'vineyard' } } as unknown as Shape);
  }
  return out;
}

export const paintOf = (plot: Plot, shapes: Shape[], half: number): Paint | null => {
  const got = parcels(plot, shapes, half);
  return got.length ? { parcels: got, leaf: bareIn(plot) ? WOOD : LEAF, bare: bareIn(plot) } : null;
};

/** Between the rows of more than half of the parcels grass is sown; only a strip under the vines is kept open. */
export function sown(k: Uint8Array, n: number, half: number, soil: number, grass: number, all: Parcel[], low: Uint8Array): void {
  const cell = (2 * half) / n;
  for (const { p, way: [a, b], grass: green } of all) if (green) fill(p, half, n, (j, from, to) => {
    const z = (j + 0.5) * cell - half;
    for (let i = from; i <= to; i++) { const d = (z * a - ((i + 0.5) * cell - half) * b) / APART; if (k[j * n + i] === soil && Math.abs(d - Math.round(d)) * APART > 0.36) { k[j * n + i] = grass; low[((j * 1024) / n | 0) * 1024 + ((i * 1024) / n | 0)] = 254; /* (and mown) */ } }
  });
}

/** The rows on the ground's picture, sRGB bytes: green and between them earth or grass; where a dot is wider than a row, what the two come to. `soil`: the kind of ground they stand on. */
export function rowed(out: Uint8ClampedArray, k: Uint8Array, n: number, half: number, soil: number, { parcels: all, leaf, bare }: Paint): void {
  const cell = (2 * half) / n, wide = bare ? 0.35 : 1.15, linear = (b: number): number => (b / 255) ** 2.2, byte = (v: number): number => 255 * Math.max(0, v) ** (1 / 2.2), TURF = [0.072, 0.098, 0.040], EARTH = [1.34, 0.96, 0.62];
  // (from far off the satellite's own light and dark fields show through)
  let sum = 0, many = 0;
  const far = cell > 0.6 * APART, light = (q: number): number => 0.3 * linear(out[q]) + 0.6 * linear(out[q + 1]) + 0.1 * linear(out[q + 2]);
  if (far) for (let o = 0; o < k.length; o += 7) if (k[o] === soil) { sum += light(o * 4); many++; }
  const mean = many ? sum / many : 1;
  for (const { p, way: [a, b], tone, grass } of all) fill(p, half, n, (j, from, to) => {
    const z = (j + 0.5) * cell - half;
    for (let i = from; i <= to; i++) {
      const o = j * n + i;
      if (k[o] !== soil) continue;
      const x = (i + 0.5) * cell - half, d = (z * a - x * b) / APART, off = Math.abs(d - Math.round(d)) * APART;
      if (!far) { // (the vines stand there, so this is what lies under them: hoed earth, whatever a satellite made of it and the leaves over it)
        const q = o * 4, dim = Math.min(0.135, Math.max(0.07, light(q))) * (off < 0.4 ? 0.86 : 1);
        for (let c = 0; c < 3; c++) { const was = linear(out[q + c]); out[q + c] = byte(was + (EARTH[c] * dim - was) * 0.85); }
        continue;
      }
      const stand = !bare && Math.max(Math.abs(x), Math.abs(z)) < FAR, much = stand ? 0.4 /* (the rows themselves stand there, and these are their shadows) */ : wide / APART, q = o * 4, own = Math.min(1.4, Math.max(0.7, light(q) / mean));
      for (let c = 0; c < 3; c++) { const was = linear(out[q + c]), between = grass ? was * 0.35 + TURF[c] * 0.65 : was; out[q + c] = byte(between + (leaf[c] * (stand ? 0.3 : bare ? 0.82 : 1.15 /* (seen from the side, their sunny tops) */) * tone * own - between) * much); }
    }
  });
}

type Vines = NonNullable<PlantsDoc['vines']>;
/** no part of it reaches into the near square */
const outside = (r: number[], half: number): boolean => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); } return x0 > half || x1 < -half || z0 > half || z1 < -half; };
/** The vines a visitor walks among: what they are, and the parcels they stand in, with those round about. `had`: how many kinds the gardens have already. */
export function vines(plot: Plot, half: number, had: number, mid: Shape[] = []): { kinds: NonNullable<PlantsDoc['garden']>['kinds']; vines: NonNullable<PlantsDoc['vines']> } | null {
  // (as far as rows are seen, vine-rows.ts)
  const told = [...(plot.map.land_use ?? []), ...mid], got = parcels(plot, told, half), bare = bareIn(plot), short = (r: number[]): number[] => r.map((v) => +v.toFixed(2));
  const around: Parcel[] = parcels(plot, told, FAR).filter((q) => outside(q.p[0], half)), wild = plot.wine ? parcels(plot, quarters(FAR), FAR).filter((q) => outside(q.p[0], half)) : [];
  if (!got.length && !around.length && !wild.length) return null;
  return {
    kinds: bare ? [{ form: 'stock', leaf: WOOD, bloom: null, h: [1.28, 1.36], reach: 110 }] : [{ form: 'trellis', leaf: LEAF, bloom: ripe(plot), h: falls(plot) ? [1.95, 2.15] : [1.66, 1.82], reach: 72 /* (from there on they are one wall, vine-rows.ts) */ }],
    vines: { kind: had, apart: APART, along: bare ? 1.0 : ROW, edge: TRACK, parcels: [...got, ...around].map(({ p, way, tone }): Vines['parcels'][number] => ({ p: p.map(short), way, tone })).concat(wild.map(({ p, way, tone }) => ({ p: p.map(short), way, tone, wild: true as const }))) },
  };
}
