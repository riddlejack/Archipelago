// THE STREETS OF A DRAFT as photocopy/surface.py, lanes.py and carriage.py have them: how wide each road is, what it holds from
// kerb to kerb, which pieces follow each other as one way, and where ways meet.
import type { OnRoad } from './facts-put';
import type { RoadLook, TrafficLook } from '../road-doc';
import type { StripUse } from '../load';
import { dice, roadClass, told, within, type Kit, type Plot, type Shape, type Yards } from './plot';

export type Strip = [number, number, StripUse, -1 | 0 | 1];
/** How a country lays its streets: `Habit` in photocopy/paving.py, brought by the kit. */
export interface Habit {
  walk: [number, number][]; tint: number[][]; kerb: number[]; kerb2: number[] | null; band: number; painted: number; wide: number; high: number;
  /** an old town: one stone for its streets, squares and yards alike */ one?: boolean; /** the map tells its slabs from its setts */ told?: boolean; /** where yards are tarred or cemented over whenever somebody has the money, and dusty all year */ rough?: boolean;
  foot: [number, number][]; shared: number; /** what a street of stones between kerbs is laid with, and what the map calls setts */ setts: number; hewn?: number; /** the color of bricks on edge, where a town is laid with them from wall to wall */ brick?: number[]; /** its broad old streets have a lane of setts between walks of slabs */ carts?: boolean; sett: number[] | null; /** the color of stones as they were found */ cobble?: number[] | null; ramps: number; mat: number; guide: number;
}
const PLAIN: Habit = { walk: [[0, 1]], tint: [[0.3, 0.29, 0.27]], kerb: [0.36, 0.35, 0.33], kerb2: null, band: 0, painted: 0, wide: 1, high: 0.12, foot: [[6, 2], [3, 2]], shared: 0, setts: 3, sett: null, ramps: 0.7, mat: 0, guide: 0 };
export const habit = (kit: Kit): Habit => (kit.paving as { habit?: Habit } | null)?.habit ?? PLAIN;
/** Quarters that keep to a stone of their own, which the kit of their region cannot know: latitude, longitude, kilometres round it, how pavements are laid there and in what color (MIDDLE in photocopy/paving.py has the same). */
const BRICKS: Partial<Habit> = { walk: [[5, 3], [0, 1]], tint: [[0.155, 0.094, 0.077], [0.14, 0.092, 0.08], [0.17, 0.107, 0.086]] }, BLUE: Partial<Habit> = { walk: [[6, 1], [0, 1]], tint: [[0.172, 0.18, 0.186], [0.2, 0.202, 0.203], [0.238, 0.234, 0.226]] };
const YORK: Partial<Habit> = { walk: [[6, 6], [1, 1]], tint: [[0.222, 0.207, 0.177], [0.186, 0.176, 0.156], [0.24, 0.224, 0.193]], kerb: [0.27, 0.265, 0.26] };
const QUARTERS: [number, number, number, Partial<Habit>][] = [
  ...([[39.944, -75.153, 1.7], [42.3555, -71.07, 1.1], [42.3735, -71.1175, 0.7], [38.9075, -77.064, 1], [38.886, -76.996, 1.3], [38.8048, -77.043, 0.9], [32.7785, -79.932, 1.1], [39.283, -76.594, 0.7], [43.657, -70.254, 0.6], [38.978, -76.491, 0.6], [32.076, -81.092, 1], [35.687, -105.938, 0.6]] as const).map(([a, b, c]): [number, number, number, Partial<Habit>] => [a, b, c, BRICKS]),
  [40.696, -73.995, 0.7, BLUE], [40.677, -73.985, 1.8, BLUE], [50.0614, 19.938, 1, { walk: [[6, 3], [3, 1]], tint: [[0.25, 0.247, 0.24], [0.225, 0.222, 0.215]] }], [-22.975, -43.195, 8, { walk: [[3, 6], [0, 1]] }],
  ...([[51.5115, -0.133, 2.6], [51.514, -0.088, 1.5], [51.496, -0.165, 2.2], [51.383, -2.361, 1], [55.953, -3.196, 1.6], [51.753, -1.255, 1.2], [52.205, 0.118, 1], [53.959, -1.081, 1], [53.344, -6.262, 1.2]] as const).map(([a, b, c]): [number, number, number, Partial<Habit>] => [a, b, c, YORK]),
];
/** What stones look like that lay about, by the rock of the country they were picked up in (FIELD in photocopy/paving.py). */
const BROWN = [0.215, 0.178, 0.137], PALE = [0.3, 0.272, 0.23], FIELD: Record<string, number[]> = { gneiss: BROWN, slate: BROWN, turbidite: BROWN, sandstone: BROWN, limestone: PALE, karst: PALE, chalk: PALE }, GREYISH = [0.2, 0.185, 0.163];
/** Towns the map is silent on, whose streets of such stones are in a photo (SEEN in photocopy/paving.py says which): latitude, longitude, kilometres round it. */
const SEEN = [[19.944, -103.759, 1], [23.691, -100.886, 0.6], [14.839, -89.156, 0.6], [41.245, 32.693, 0.7], [40.176, 29.172, 0.4]];
const LANES = /^(pedestrian|residential|living_street|unclassified|service|tertiary|secondary)$/;
const HEREABOUTS = 600, away = ({ frame: { lat, lon } }: Plot, a: number, b: number): number => Math.hypot(lat - a, (lon - b) * Math.cos((lat * Math.PI) / 180)) * 111.2;
/** How much of the streets hereabouts that anybody described is laid with stones as they were found, by length, where those outdo the hewn ones; else 0 (`rough` in photocopy/paving.py). */
function found(plot: Plot): number {
  const much = new Map<string, number>();
  for (const s of plot.map.segment ?? []) if (s.props.subtype === 'road' && LANES.test(roadClass(s))) for (const r of told<Rule[]>(s.props, 'road_surface') ?? []) {
    const v = String(r.value), [a, b] = r.between ?? [0, 1];
    if (v !== 'unknown') for (const p of s.p) if (Math.hypot(p[0], p[1]) < HEREABOUTS) much.set(v, (much.get(v) ?? 0) + ((b ?? 1) - (a ?? 0)) * lengthOf(p));
  }
  const of = much.get('unhewn_cobblestone') ?? 0;
  if (of > Math.max(150, much.get('sett') ?? 0)) return of / [...much.values()].reduce((a, b) => a + b);
  return SEEN.some(([a, b, km]) => away(plot, a, b) < km) ? 0.5 : 0;
}
/** What an old town's walked streets are laid with, by the length of those that somebody described: SETTS (3) where small stones outdo slabs, STONE (6) where slabs do, 0 where too
 *  little is told. Dinan, Troyes, Colmar or Bruges have three to ten times as much of the one, Bordeaux and Salamanca twice as much of the other. */
export function trodden(plot: Plot): number {
  const much = [0, 0, 0, 0]; // small stones and slabs, where one walks; and in all lanes
  for (const s of plot.map.segment ?? []) if (s.props.subtype === 'road' && LANES.test(roadClass(s))) for (const r of told<Rule[]>(s.props, 'road_surface') ?? []) {
    const v = String(r.value), [a, b] = r.between ?? [0, 1], k = v === 'sett' || v === 'cobblestone' ? 0 : v === 'paving_stones' ? 1 : -1;
    if (k >= 0) for (const p of s.p) if (Math.hypot(p[0], p[1]) < HEREABOUTS) { const l = ((b ?? 1) - (a ?? 0)) * lengthOf(p); much[k + 2] += l; if (/^(pedestrian|living_street)$/.test(roadClass(s))) much[k] += l; }
  }
  const [small, slabs] = much[0] + much[1] > 250 ? much : much.slice(2);
  return small + slabs < 250 ? 0 : small > slabs ? 3 : 6;
}
/** In an old town: how many of its narrow streets are laid with stone, going by those that somebody described. An old town where nobody did is mostly stone on
 *  the continent of Europe and in what Spain and Portugal built overseas; elsewhere it is as its country has it. */
const HEWN = /^(IT|SM|VA|MT|ES|PT|FR|BE|LU|NL|DE|AT|CH|CZ|SK|PL|HU|SI|HR|BA|ME|AL|MK|GR|RS|RO|BG|EE|LV|LT|UA|MX|GT|NI|CU|DO|PA|CO|EC|PE|BO|BR|UY)$/;
function stony(plot: Plot, plain: number): number {
  let stone = 0, tar = 0;
  for (const s of plot.map.segment ?? []) if (s.props.subtype === 'road' && /^(residential|living_street|unclassified|service)$/.test(roadClass(s))) for (const r of told<Rule[]>(s.props, 'road_surface') ?? []) {
    const v = String(r.value), [a, b] = r.between ?? [0, 1], is = /sett|cobble|paving_stones|brick/.test(v);
    if (is || /asphalt|concrete/.test(v)) for (const p of s.p) if (Math.hypot(p[0], p[1]) < HEREABOUTS) { const l = ((b ?? 1) - (a ?? 0)) * lengthOf(p); if (is) stone += l; else tar += l; }
  }
  const share = (stone + 400 * (HEWN.test(plot.kit.cc) ? 0.75 : plain)) / (stone + tar + 400); // (a street or two prove little)
  return share > 0.55 ? 1 : share < 0.25 ? Math.min(0.1, plain) : share;
}
/** Nobody cut small granite there: what a lane has that is not tar was cast in blocks. (Jaipur and Ubud had the setts of Prague.) */
export const CAST = /^(IN|PK|BD|LK|NP|MM|TH|VN|KH|LA|ID|PH|MY|NG|GH|BJ|TG|CI|SN|CM|KE|UG|TZ|RW|ET|MW|ZM|ZW|MZ|AO|CD|MG)$/;
export const quarter = (told_: Habit, plot: Plot): Habit => {
  const plain = CAST.test(plot.kit.cc) && told_.setts === 3 ? { ...told_, setts: 5, hewn: told_.hewn ?? 3, foot: told_.foot.map(([k, n]): [number, number] => [k === 3 ? 5 : k, n]) } : told_;
  const h = { ...plain, ...(plot.old ? { shared: stony(plot, plain.shared) } : {}), ...QUARTERS.find(([a, b, km]) => away(plot, a, b) < km)?.[3] };
  const kind = (plot.kit.rock as { kind?: string } | null)?.kind, c = h.cobble ?? FIELD[kind ?? ''] ?? GREYISH, share = found(plot);
  if (!share) return { ...h, cobble: c };
  const times = (k: number): number[] => c.map((v) => v * k), foot = h.foot.filter((q) => q[0] !== 8);
  return {
    ...h, ...(share > 0.5 ? { walk: [[6, 3], [0, 1]], tint: [times(1.12), times(1.3)], kerb: times(1.2), high: 0.11, painted: 0 } : {}),
    setts: 8, foot: [[8, foot.reduce((a, q) => a + q[1], 0) * Math.min(share / Math.max(1 - share, 0.1), 9)], ...foot], shared: Math.max(h.shared, share), cobble: c,
  };
};

export const CARRIAGE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'living_street', 'unclassified', 'service', 'unknown']);
const WIDTH: Record<string, number> = { motorway: 15, trunk: 13, primary: 12, secondary: 10.5, tertiary: 9, residential: 8, living_street: 6, unclassified: 6, service: 4.5, pedestrian: 6, track: 3, footway: 2, path: 1.4, cycleway: 2.4, bridleway: 2, steps: 2.2, unknown: 5 };
const WIDE: Record<string, number> = { residential: 11, tertiary: 13, secondary: 15, primary: 17, unclassified: 8 };
const WIDE_LANDS = new Set(['US', 'CA', 'AU', 'NZ', 'MX', 'AR', 'UY', 'PY', 'ZA']);
/** towns where a garden, an area or a stoop lies between the houses and the pavement, and the streets that may be wider than most */
const YARDED = new Set(['US', 'CA', 'GB', 'IE', 'NL', 'BE', 'DE', 'DK', 'SE', 'NO', 'FI', 'AU', 'NZ', 'JP']), ROOMY = new Set(['residential', 'unclassified', 'tertiary', 'secondary', 'primary']);
const ONE_OPEN: Record<string, number> = { trunk: 9.5, primary: 8, secondary: 7 };
/** a pavement's usual width beside each */
export const WALK: Record<string, number> = { motorway: 0, trunk: 2.4, primary: 4.2, secondary: 3.8, tertiary: 3.4, residential: 2.9, unclassified: 2.6 };
export const BIG = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
const BUSY = new Set(['motorway', 'trunk', 'primary', 'secondary']);
export const LOOSE = new Set(['unpaved', 'gravel', 'dirt', 'grass', 'ground', 'sand', 'fine_gravel', 'compacted', 'earth', 'mud', 'wood']);
const RANKS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'unknown'];
export const rank = (c: string): number => { const i = RANKS.indexOf(c); return i < 0 ? 9 : i; };

export interface Road {
  /** what somebody saw of it (facts-put.ts) */ told?: OnRoad;
  cls: string; sub: string; name: string | null; p: number[]; w: number; one: -1 | 0 | 1;
  /** on a bridge, under the ground */
  up: boolean; deep: boolean;
  /** a footway with walls close on both sides, as in an old town */
  alley?: boolean;
  /** through open country; and with no town round about either */
  country: boolean; apart: boolean;
  said: Set<string>; seed: number; kerbed: boolean; /** grass comes up to its kerb */ lawn?: boolean; /** how full of parked cars its kerb is by day, where it has shops */ full?: number; /** km/h */ limit?: number; x: Strip[] | null; rail: boolean;
  /** places along it, in metres, where the map joins it to others */
  joins: { id: string; at: number }[];
  /** all of its line and what joins it, where its ends are laid as drives over a pavement */ whole?: { p: number[]; joins: { id: string; at: number }[] };
}

// ------------------------------------------------------------------------------------------------ lines

/** A line one can go along: x, z at so many metres, and so far to the right. */
export class Line {
  readonly n: number; readonly x: Float64Array; readonly z: Float64Array; readonly s: Float64Array; readonly rx: Float64Array; readonly rz: Float64Array;
  /** its points again, x and z by turns, as they can be sent to another worker */
  points(): Float64Array { return Float64Array.from({ length: this.n * 2 }, (_, i) => (i & 1 ? this.z : this.x)[i >> 1]); }
  constructor(p: ArrayLike<number>) {
    const x: number[] = [], z: number[] = [];
    for (let i = 0; i < p.length; i += 2) if (!x.length || Math.hypot(p[i] - x[x.length - 1], p[i + 1] - z[z.length - 1]) > 0.02) { x.push(p[i]); z.push(p[i + 1]); }
    if (x.length < 2) { x.push(x[0] + 0.01); z.push(z[0]); }
    const n = (this.n = x.length), s = (this.s = new Float64Array(n)), ux = new Float64Array(n), uz = new Float64Array(n);
    this.x = Float64Array.from(x); this.z = Float64Array.from(z);
    for (let i = 1; i < n; i++) { const dx = x[i] - x[i - 1], dz = z[i] - z[i - 1], l = Math.hypot(dx, dz); s[i] = s[i - 1] + l; ux[i - 1] = dx / l; uz[i - 1] = dz / l; }
    ux[n - 1] = ux[n - 2]; uz[n - 1] = uz[n - 2];
    this.rx = new Float64Array(n); this.rz = new Float64Array(n);
    for (let i = 0; i < n; i++) { // at a corner the edges of its two sides meet
      const j = Math.max(0, i - 1), ax = -uz[j], az = ux[j], mx = ax - uz[i], mz = az + ux[i], k = Math.max(mx * ax + mz * az, 0.5);
      this.rx[i] = mx / k; this.rz[i] = mz / k;
    }
  }
  get length(): number { return this.s[this.n - 1]; }
  private find(s: number): number {
    let a = 0, b = this.n - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.s[m] <= s) a = m; else b = m; }
    return a;
  }
  at(s: number, t = 0): [number, number] {
    s = Math.min(Math.max(s, 0), this.length);
    const i = this.find(s), f = (s - this.s[i]) / (this.s[i + 1] - this.s[i]), g = 1 - f;
    return [this.x[i] * g + this.x[i + 1] * f + t * (this.rx[i] * g + this.rx[i + 1] * f), this.z[i] * g + this.z[i + 1] * f + t * (this.rz[i] * g + this.rz[i + 1] * f)];
  }
  /** which way it runs there, seen over a metre */
  way(s: number, over = 0.5): [number, number] {
    const a = this.at(s - over), b = this.at(s + over), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  /** the nearest place on it: how far along, how far to the right, how far off */
  near(x: number, z: number): { s: number; t: number; d: number } {
    let best = 0, at = 0, far = Infinity;
    for (let i = 0; i + 1 < this.n; i++) {
      const dx = this.x[i + 1] - this.x[i], dz = this.z[i + 1] - this.z[i], l2 = dx * dx + dz * dz, f = Math.min(1, Math.max(0, ((x - this.x[i]) * dx + (z - this.z[i]) * dz) / l2)), ox = x - this.x[i] - dx * f, oz = z - this.z[i] - dz * f, d = ox * ox + oz * oz;
      if (d < far) { far = d; best = i; at = f; }
    }
    const dx = this.x[best + 1] - this.x[best], dz = this.z[best + 1] - this.z[best], l = Math.sqrt(dx * dx + dz * dz);
    return { s: this.s[best] + l * at, t: (dx * (z - this.z[best] - dz * at) - dz * (x - this.x[best] - dx * at)) / l, d: Math.sqrt(far) };
  }
}

export function lengthOf(p: ArrayLike<number>): number { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; }

/** The part of a line between two places along it. */
export function part(p: ArrayLike<number>, from: number, to: number): number[] {
  const out: number[] = [];
  let s = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), a = (from - s) / (l || 1), b = (to - s) / (l || 1);
    if (b > 0 && a < 1) {
      if (!out.length) { const f = Math.max(a, 0); out.push(p[i] + (p[i + 2] - p[i]) * f, p[i + 1] + (p[i + 3] - p[i + 1]) * f); }
      const f = Math.min(b, 1);
      out.push(p[i] + (p[i + 2] - p[i]) * f, p[i + 1] + (p[i + 3] - p[i + 1]) * f);
    }
    s += l;
  }
  return out;
}

/** What of a line lies in the square of so many metres each way: from and to, along it. */
export function inside(p: ArrayLike<number>, half: number): [number, number][] {
  const out: [number, number][] = [];
  let s = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz);
    let a = 0, b = 1;
    for (const [d, q] of [[-dx, p[i] + half], [dx, half - p[i]], [-dz, p[i + 1] + half], [dz, half - p[i + 1]]]) { if (d === 0) { if (q < 0) b = -1; } else if (d < 0) a = Math.max(a, q / d); else b = Math.min(b, q / d); }
    if (b > a) { const last = out[out.length - 1]; if (last && a === 0 && Math.abs(last[1] - s) < 1e-6) last[1] = s + b * l; else out.push([s + a * l, s + b * l]); }
    s += l;
  }
  return out;
}

/** Things filed under where they are. */
export class Files<T> {
  private readonly m = new Map<number, T[]>();
  readonly size: number;
  /** how many have been put in */
  many = 0;
  constructor(size: number) { this.size = size; }
  private key(i: number, j: number): number { return (i + 4096) * 8192 + j + 4096; }
  put(v: T, x0: number, z0: number, x1 = x0, z1 = z0): void {
    this.many++;
    const s = this.size;
    for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) { const k = this.key(i, j), l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]); }
  }
  at(x: number, z: number): readonly T[] { return this.m.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? NONE as T[]; }
  /** Of whatever is filed as a spot within r, the one nearest to this one, the first of them if two are as near; no list of them is made. `far` says how far one is, squared. */
  nearest(x: number, z: number, r: number, far: (v: T) => number): { v: T | null; d: number } {
    const s = this.size, i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s), j1 = Math.floor((z + r) / s);
    let v: T | null = null, d = r * r;
    for (let j = Math.floor((z - r) / s); j <= j1; j++) {
      const dz = Math.max(0, j * s - z, z - (j + 1) * s);
      for (let i = i0; i <= i1; i++) {
        const dx = Math.max(0, i * s - x, x - (i + 1) * s);
        if (dx * dx + dz * dz >= d) continue;
        const l = this.m.get(this.key(i, j));
        if (l) for (let k = 0; k < l.length; k++) { const e = far(l[k]); if (e < d) { d = e; v = l[k]; } }
      }
    }
    return { v, d };
  }
  /** the same as `near`, one by one and with no list made of them */
  each(x: number, z: number, r: number, see: (v: T) => void): void {
    const s = this.size, i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s), j1 = Math.floor((z + r) / s);
    for (let j = Math.floor((z - r) / s); j <= j1; j++) for (let i = i0; i <= i1; i++) { const l = this.m.get(this.key(i, j)); if (l) for (let k = 0; k < l.length; k++) see(l[k]); }
  }
  /** the same from the nearest square outwards; `see` says how far off the nearest thing is by now, and squares farther than that are passed over */
  closing(x: number, z: number, r: number, see: (v: T) => number): void {
    const s = this.size, i = Math.floor(x / s), j = Math.floor(z / s), n = Math.ceil(r / s);
    let best = r;
    for (let k = 0; k <= n; k++) { // (ring by ring; the k-th is k - 1 squares off and more)
      if ((k - 1) * s > best) return;
      for (let b = j - k; b <= j + k; b++) {
        const dz = Math.max(0, b * s - z, z - (b + 1) * s);
        if (dz > best) continue;
        for (let a = i - k; a <= i + k; a += k && b > j - k && b < j + k ? 2 * k : 1) {
          const dx = Math.max(0, a * s - x, x - (a + 1) * s);
          if (dx * dx + dz * dz > best * best) continue;
          const l = this.m.get(this.key(a, b));
          if (l) for (let h = 0; h < l.length; h++) best = see(l[h]);
        }
      }
    }
  }
  /** whatever is filed within r; some of it twice */
  near(x: number, z: number, r: number): readonly T[] {
    const s = this.size, i1 = Math.floor((x + r) / s), j1 = Math.floor((z + r) / s);
    let one: readonly T[] | null = null, all: T[] | null = null;
    for (let j = Math.floor((z - r) / s); j <= j1; j++) for (let i = Math.floor((x - r) / s); i <= i1; i++) {
      const l = this.m.get(this.key(i, j));
      if (!l) continue;
      if (all) for (let k = 0; k < l.length; k++) all.push(l[k]); else if (one) all = one.concat(l); else one = l;
    }
    return all ?? one ?? (NONE as T[]);
  }
}
const NONE: unknown[] = [];

// ------------------------------------------------------------------------------------------------ houses, as streets see them

export type Side = [number, number, number, number];
export class Houses {
  readonly sides = new Files<Side>(8);
  readonly mids = new Files<[number, number]>(32);
  readonly rings: Float64Array[][] = [];
  /** the sides of houses longer than five metres, by their middles */
  readonly fronts = new Files<Side>(32);
  /** squares of 16 m: whether a house stands in them */
  private readonly n: number; private readonly built: Float32Array; private readonly about: Float32Array; private readonly half: number;

  constructor(all: Shape[], reach: number) {
    this.half = reach;
    const n = (this.n = Math.ceil((2 * reach) / 16)), g = new Float32Array(n * n);
    for (const s of all) {
      if (s.kind !== 3 || s.props.is_underground) continue;
      const o = s.p[0];
      let a = 0, mx = 0, mz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) { a += o[j] * o[i + 1] - o[i] * o[j + 1]; mx += o[i]; mz += o[i + 1]; x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1]); }
      if (Math.abs(a) / 2 < 12) continue;
      mx /= o.length / 2; mz /= o.length / 2;
      for (let j = Math.max(0, Math.floor((z0 + reach) / 16)); j <= Math.min(n - 1, Math.floor((z1 + reach) / 16)); j++) for (let i = Math.max(0, Math.floor((x0 + reach) / 16)); i <= Math.min(n - 1, Math.floor((x1 + reach) / 16)); i++) g[j * n + i] = 1;
      if (Math.max(Math.abs(mx), Math.abs(mz)) > 640) continue;
      this.mids.put([mx, mz], mx, mz);
      this.rings.push(s.p);
      for (const r of s.p) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const q: Side = [r[j], r[j + 1], r[i], r[i + 1]];
        this.sides.put(q, Math.min(q[0], q[2]), Math.min(q[1], q[3]), Math.max(q[0], q[2]), Math.max(q[1], q[3]));
        if (r === o && Math.hypot(q[2] - q[0], q[3] - q[1]) > 5) this.fronts.put(q, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2);
      }
    }
    this.built = blur(g, n, 50 / 16); this.about = blur(g, n, 250 / 16);
  }
  private read(g: Float32Array, x: number, z: number): number { const c = (v: number) => Math.min(this.n - 1, Math.max(0, Math.floor((v + this.half) / 16))); return g[c(z) * this.n + c(x)]; }
  /** share of built up squares within a hundred metres, and within some hundreds */
  close(x: number, z: number): number { return this.read(this.built, x, z); }
  wide(x: number, z: number): number { return this.read(this.about, x, z); }
  /** how many stand within r */
  count(x: number, z: number, r: number): number { let n = 0; for (const [a, b] of this.mids.near(x, z, r)) if (Math.hypot(a - x, b - z) < r) n++; return n; }
  /** how far it is to the nearest wall, up to `most` */
  wall(x: number, z: number, most: number): number {
    let best = most;
    this.sides.closing(x, z, most, (q) => {
      const ax = q[0], az = q[1], dx = q[2] - ax, dz = q[3] - az, f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(ax + dx * f - x, az + dz * f - z));
      return best;
    });
    return best;
  }
  /** how far one gets that way before a wall; Infinity if none is hit */
  ray(x: number, z: number, dx: number, dz: number, most: number): number { return this.hits(this.sides, x, z, dx, dz, most); }
  /** the edges of quays, where a pavement ends though one sees on */
  readonly edges = new Files<Side>(8);
  /** how far one can walk that way: to a wall, or to the edge of a quay */
  room(x: number, z: number, dx: number, dz: number, most: number): number { return Math.min(this.ray(x, z, dx, dz, most), this.hits(this.edges, x, z, dx, dz, most)); }
  private hits(sides: Files<Side>, x: number, z: number, dx: number, dz: number, most: number): number {
    let best = Infinity;
    const see = (q: Side): void => {
      const ax = q[0], az = q[1], ex = q[2] - ax, ez = q[3] - az, det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) return;
      const u = ((ax - x) * ez - (az - z) * ex) / det, v = ((ax - x) * dz - (az - z) * dx) / det;
      if (u >= 0 && u <= most && v >= 0 && v <= 1) best = Math.min(best, u);
    };
    // (a wall that is hit is filed where the ray hits it, so once one is this far behind none that is nearer is to come)
    for (let s = 0; s < most + 7 && best > s - 4; s += 7) sides.each(x + dx * Math.min(s, most), z + dz * Math.min(s, most), 4, see);
    return best;
  }
}

/** A blur of so many cells, by three boxes. */
export function blur(g: Float32Array, n: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  let a: Float32Array = g, b: Float32Array = new Float32Array(n * n);
  for (let k = 0; k < 6; k++) { // rows and columns by turns
    for (let j = 0; j < n; j++) { let s = 0; for (let i = -r; i <= r; i++) s += i >= 0 && i < n ? a[j * n + i] : 0; for (let i = 0; i < n; i++) { b[i * n + j] = s / (2 * r + 1); s += (i + r + 1 < n ? a[j * n + i + r + 1] : 0) - (i - r >= 0 ? a[j * n + i - r] : 0); } }
    [a, b] = [b, k ? a : new Float32Array(n * n)];
  }
  return a;
}

// ------------------------------------------------------------------------------------------------ the map's roads

type Rule = { value?: string | number | { value: number }; values?: string[]; between?: [number | null, number | null] | null };

/** Every road of the map that runs through the near square, in pieces that are one thing each: on a bridge or not, of one surface. */
export function roadsOf(plot: Plot, houses: Houses, half: number): Road[] {
  const look = plot.kit.doc.roads as RoadLook & { width_open?: Record<string, number> }, cc = plot.kit.cc ?? '', out: Road[] = [], alike = new Map<string, Road[]>(), guessed: [Road, string][] = [];
  for (const s of plot.map.segment ?? []) {
    if (s.kind !== 2 || (s.props.subtype !== 'road' && s.props.subtype !== 'rail')) continue;
    const cls = roadClass(s), rail = s.props.subtype === 'rail';
    if (!rail && !(cls in WIDTH)) continue;
    const said = told<Rule[]>(s.props, 'road_surface') ?? [], flags = told<Rule[]>(s.props, rail ? 'rail_flags' : 'road_flags') ?? [], levels = told<Rule[]>(s.props, 'level_rules') ?? [];
    if (flags.some((f) => f.values?.includes('is_indoor') || f.values?.includes('is_under_construction') || f.values?.includes('is_abandoned'))) continue;
    const joins = told<{ connector_id: string; at: number }[]>(s.props, 'connectors') ?? [], widths = told<Rule[]>(s.props, 'width_rules') ?? [];
    const one = ((): -1 | 0 | 1 => {
      for (const r of told<{ access_type?: string; when?: Record<string, unknown>; between?: unknown }[]>(s.props, 'access_restrictions') ?? []) {
        const w = r.when ?? {};
        if (r.access_type === 'denied' && w.heading && !r.between && !['mode', 'using', 'during', 'recognized', 'vehicle'].some((k) => w[k])) return w.heading === 'backward' ? 1 : -1;
      }
      return 0;
    })();
    const most = told<{ max_speed?: { value: number; unit?: string } | null; when?: unknown; between?: unknown }[]>(s.props, 'speed_limits')?.find((r) => r.max_speed?.value && !r.when && !r.between)?.max_speed;
    const limit = most ? Math.round(most.value * (most.unit === 'mph' ? 1.609 : 1)) : undefined;
    const name = typeof s.props['@name'] === 'string' ? (s.props['@name'] as string) : null;
    for (const p of s.p) {
      const L = lengthOf(p), cuts = new Set([0, 1]);
      if (L < 0.5) continue;
      for (const r of [...flags, ...levels, ...said]) if (r.between) { cuts.add(r.between[0] ?? 0); cuts.add(r.between[1] ?? 1); }
      // (one house that stands out into a street makes it narrow there, and not from one crossing to the next; and it is a street there too)
      const tight = plot.living === 'city' && s.kind === 2 && CARRIAGE.has(cls) && !rail ? pinches(p, houses) : [];
      for (const [a, b] of tight) { cuts.add(a / L); cuts.add(b / L); }
      const edge = [...cuts].sort((a, b) => a - b);
      for (const [from, to] of inside(p, half)) for (let i = 0; i + 1 < edge.length; i++) {
        const a = Math.max(from, edge[i] * L), b = Math.min(to, edge[i + 1] * L), m = (a + b) / 2 / L;
        if (b - a < 0.8) continue;
        const holds = (r: Rule): boolean => !r.between || ((r.between[0] ?? 0) <= m && (r.between[1] ?? 1) >= m);
        const is = (f: string): boolean => flags.some((r) => holds(r) && r.values?.includes(f)), level = Number(levels.find((r) => holds(r) && r.value)?.value ?? 0);
        const q = part(p, a, b), deep = is('is_tunnel') || (level < 0 && !is('is_bridge')), n = Math.max(1, Math.round((b - a) / 12)), line = new Line(q), close: number[] = [], wide: number[] = [];
        for (let k = 0; k < n; k++) { const [x, z] = line.at(((k + 0.5) / n) * line.length); close.push(houses.close(x, z)); wide.push(houses.wide(x, z)); }
        const mid = (v: number[]) => v.sort((c, d) => c - d)[v.length >> 1], country = mid(close) < (/^(footway|path|steps)$/.test(cls) ? 0.3 : plot.living === 'city' ? 0.045 : 0.12), apart = country && mid(wide) < 0.16;
        const r: Road = {
          cls, sub: String(s.props.subclass ?? ''), name, p: q, w: 0, one, up: !deep && (is('is_bridge') || level > 0), deep, country, apart, rail, kerbed: false, x: null, limit,
          said: new Set(said.filter(holds).map((v) => String(v.value)).filter((v) => v !== 'unknown')), seed: 0,
          joins: s.cut && s.p.length > 1 ? [] : joins.filter((j) => j.at * L >= a - 0.1 && j.at * L <= b + 0.1).map((j) => ({ id: j.connector_id, at: Math.min(b, Math.max(a, j.at * L)) - a })),
        };
        r.seed = seedOf(name ?? `${s.id}/${i}`);
        const told_ = widths.find((v) => typeof v.value === 'number' || (v.value && typeof v.value === 'object'))?.value, own = typeof told_ === 'object' ? told_.value : Number(told_ ?? 0);
        r.w = rail ? 3.4 : fit(r, own, houses, cc, look.width_open ?? {}, plot.living === 'city');
        if (tight.some(([c, d]) => c <= m * L && m * L <= d)) r.w = Math.max(r.w, 4.6);
        out.push(r);
        if (!own && !r.up && CARRIAGE.has(cls)) { const k = `${name ?? ''}|${cls}|${one !== 0}|${r.sub}`; if (name) { const l = alike.get(k); if (l) l.push(r); else alike.set(k, [r]); } guessed.push([r, k]); }
      }
    }
  }
  abreast(out);
  unsaid(plot, out);
  // one street is about as wide all along, and no wider than most of it can be (one without a name too, as far as its pieces follow each other)
  const ends = new Map<string, { r: Road; u: readonly number[] }[]>(), next = new Map<Road, Road[]>(guessed.map(([r]) => [r, []]));
  for (const [r, k] of guessed) {
    const line = new Line(r.p), L = line.length;
    for (const e of [1, -1]) { const w = line.way(e > 0 ? 0 : L, 4), [x, z] = line.at(e > 0 ? 0 : L), q = `${k}|${Math.round(x * 2)},${Math.round(z * 2)}`, l = ends.get(q), it = { r, u: [w[0] * e, w[1] * e] }; if (l) l.push(it); else ends.set(q, [it]); }
  }
  for (const l of ends.values()) for (const a of l) for (const b of l) if (a.r !== b.r && a.u[0] * b.u[0] + a.u[1] * b.u[1] < -0.85) next.get(a.r)!.push(b.r);
  const met = new Set<Road>();
  for (const [r] of guessed) if (!r.name && !met.has(r)) { const l = [r]; met.add(r); for (const a of l) for (const b of next.get(a)!) if (!met.has(b)) { met.add(b); l.push(b); } alike.set(`#${met.size}`, l); }
  for (const l of alike.values()) if (l.length > 1) {
    const by = l.map((r) => ({ w: r.w, l: lengthOf(r.p) })).sort((a, b) => a.w - b.w), all = by.reduce((a, q) => a + q.l, 0);
    let a = 0, w = 0;
    for (const q of by) { a += q.l; w = q.w; if (a >= 0.45 * all) break; }
    for (const r of l) r.w = Math.min(r.w, w);
  }
  // (and nobody built it three metres broader for the length of two houses: its kerb went out and back in like a bite)
  for (let k = 0; k < 4; k++) for (const [r] of guessed) if (lengthOf(r.p) < 45) for (const o of next.get(r)!) if (r.w > o.w + 3) r.w = o.w + 1.5;
  streetcars(out);
  return out;
}

/** Light rail that goes down the middle of a street or between its carriageways is a tram there, its rails level with the ground (Mesa's ran on loose sleepers through town). */
function streetcars(roads: Road[]): void {
  const rails = roads.filter((r) => r.rail && r.cls === 'light_rail' && !r.up && !r.deep);
  if (!rails.length) return;
  const at = new Files<[number, number, number, number]>(24);
  for (const r of roads) if (!r.rail && !r.up && !r.deep && /^(primary|secondary|tertiary|residential|unclassified|pedestrian|living_street)$/.test(r.cls)) { const l = new Line(r.p); for (let s = 0; s <= l.length; s += 8) { const [x, z] = l.at(s), w = l.way(s, 1); at.put([x, z, w[0], w[1]], x - 4, z - 4, x + 4, z + 4); } }
  for (const r of rails) {
    const l = new Line(r.p);
    let in_ = 0, all = 0;
    for (let s = 2; s <= l.length || !all; s += 8) { const [x, z] = l.at(Math.min(s, l.length)), w = l.way(Math.min(s, l.length), 1); all++; if (at.near(x, z, 14).some((q) => Math.hypot(q[0] - x, q[1] - z) < 14 && Math.abs(q[2] * w[0] + q[3] * w[1]) > 0.94)) in_++; }
    if (in_ > 0.6 * all) { r.cls = 'tram'; r.sub = 'median'; }
  }
  // (a short piece between two of those that the map has a storey higher is a slip of whoever drew it: Mesa's track stood on loose sleepers for a block, among the lanes)
  const ends = rails.filter((r) => r.sub === 'median').flatMap((r) => [[r.p[0], r.p[1]], [r.p[r.p.length - 2], r.p[r.p.length - 1]]]), joins = (x: number, z: number): boolean => ends.some((e) => Math.hypot(e[0] - x, e[1] - z) < 1);
  for (const r of roads) if (r.rail && r.cls === 'light_rail' && r.up && !r.deep && lengthOf(r.p) < 220 && joins(r.p[0], r.p[1]) && joins(r.p[r.p.length - 2], r.p[r.p.length - 1])) { r.up = false; r.cls = 'tram'; r.sub = 'median'; }
}

/** The two carriageways of one street lie side by side, and neither is wider than the way to the other's middle: drawn over each other they left no lane to drive in. */
function abreast(roads: Road[]): void {
  const at = new Map<number, [x: number, z: number, dx: number, dz: number, r: Road][]>(), key = (x: number, z: number): number => Math.floor((x + 8192) / 16) * 1024 + Math.floor((z + 8192) / 16), ways = roads.filter((r) => r.one && CARRIAGE.has(r.cls) && !r.up && !r.deep && !r.rail && r.cls !== 'service');
  const on = (r: Road, by: number, f: (x: number, z: number, dx: number, dz: number) => void): void => { for (let i = 0; i + 3 < r.p.length; i += 2) { const dx = r.p[i + 2] - r.p[i], dz = r.p[i + 3] - r.p[i + 1], d = Math.hypot(dx, dz); for (let s = Math.min(by, d) / 2; s < d; s += by) f(r.p[i] + (dx * s) / d, r.p[i + 1] + (dz * s) / d, dx / d, dz / d); } };
  for (const r of ways) on(r, 5, (x, z, dx, dz) => { const k = key(x, z), l = at.get(k); if (l) l.push([x, z, dx, dz, r]); else at.set(k, [[x, z, dx, dz, r]]); });
  for (const r of ways) {
    const gaps: number[] = [];
    let n = 0;
    on(r, 7, (x, z, dx, dz) => {
      n++;
      let best = 15;
      for (const a of [-16, 0, 16]) for (const b of [-16, 0, 16]) for (const [u, v, ex, ez, o] of at.get(key(x + a, z + b)) ?? []) if (o !== r && Math.abs(dx * ex + dz * ez) > 0.94 && Math.abs((u - x) * dx + (v - z) * dz) < 4) { const d = Math.abs((u - x) * dz - (v - z) * dx); if (d > 2.4 && d < best) best = d; }
      if (best < 15) gaps.push(best);
    });
    if (gaps.length > 0.5 * n) { gaps.sort((c, d) => c - d); r.w = +Math.min(r.w, Math.max(3.2, gaps[Math.floor(gaps.length * 0.35)] - 0.3)).toFixed(2); }
  }
}

/** What roads nobody described are laid with: as those of their kind round here that somebody did, each street the same from end to end. */
function unsaid(plot: Plot, roads: Road[]): void {
  const lot = (c: string): string => (['motorway', 'trunk', 'primary', 'secondary'].includes(c) ? 'main' : ['residential', 'living_street', 'unclassified'].includes(c) ? 'street' : c), had = new Map<string, Map<string, number>>();
  for (const s of plot.map.segment ?? []) if (s.props.subtype === 'road' && CARRIAGE.has(roadClass(s))) for (const r of told<Rule[]>(s.props, 'road_surface') ?? []) {
    const v = String(r.value), k = v === 'unknown' ? null : LOOSE.has(v) ? (v === 'dirt' || v === 'earth' || v === 'ground' || v === 'mud' ? 'dirt' : 'gravel') : v === 'unhewn_cobblestone' ? v : /stone|sett|cobble|brick/.test(v) ? 'paving_stones' : 'paved';
    if (k) { const c = lot(roadClass(s)), m = had.get(c) ?? new Map<string, number>(); m.set(k, (m.get(k) ?? 0) + 1); had.set(c, m); }
  }
  for (const r of roads) {
    const m = had.get(lot(r.cls));
    if (r.said.size || r.rail || r.up || !m || !CARRIAGE.has(r.cls)) continue;
    let all = 5, u = dice('laid', r.name ?? r.seed.toFixed(6)); // (sealed, as far as five would tell)
    for (const n of m.values()) all += n;
    for (const k of ['paving_stones', 'unhewn_cobblestone', 'gravel', 'dirt']) { u -= (m.get(k) ?? 0) / all; if (u < 0) { r.said.add(k); break; } }
  }
}

/** The number a street goes by: its name's, so that all pieces of it are alike. */
/** A drive ends where it comes to a street that people walk in: the map leads it to the street's middle, and its gravel or tar lay across the slabs there. */
export function trimmed(all: Road[]): Road[] {
  const strolls = all.filter((r) => r.cls === 'pedestrian' && !r.up && !r.deep && r.w > 4).map((r) => ({ l: new Line(r.p), h: r.w / 2 }));
  if (!strolls.length) return all;
  return all.filter((r) => {
    if (r.cls !== 'service' || r.sub !== 'driveway' || r.up || r.deep) return true;
    const l = new Line(r.p), on = (s: number): boolean => { const [x, z] = l.at(s); return strolls.some((q) => q.l.near(x, z).d < q.h); };
    let a = 0, b = l.length;
    while (a < b && on(a)) a += 0.5;
    while (b > a && on(b)) b -= 0.5;
    if (b - a < 2.5) return false;
    if (a || b < l.length) r.p = part(r.p, a, b);
    return true;
  });
}
/** Where a lane between houses comes to a street the pavement goes on over it, and the kerb is only let down: such an end is cut off the lane and handed back, to be laid like the drive of a garage. */
export function crossovers(drive: Road[]): Yards {
  const out: Yards = {}, streets = new Files<{ r: Road; l: Line }>(32), ends = new Map<string, number>();
  for (const r of drive) {
    for (const j of r.joins) ends.set(j.id, (ends.get(j.id) ?? 0) + 1);
    if (!r.kerbed || r.up || r.country) continue;
    const l = new Line(r.p);
    for (let i = 1; i < l.n; i++) streets.put({ r, l }, Math.min(l.x[i - 1], l.x[i]) - 1, Math.min(l.z[i - 1], l.z[i]) - 1, Math.max(l.x[i - 1], l.x[i]) + 1, Math.max(l.z[i - 1], l.z[i]) + 1);
  }
  for (const r of drive) {
    if (r.kerbed || !(r.cls === 'service' ? r.w <= 5 : r.cls === 'living_street' && r.w <= 7) || r.up || r.deep || r.sub === 'parking_aisle') continue;
    const l = new Line(r.p), cut = [0, l.length];
    for (const end of [0, 1]) {
      const [x, z] = l.at(end * l.length), q = streets.at(x, z).find((v) => v.l.near(x, z).d < 0.8);
      if (!q) continue;
      const far = q.r.w / 2 + 5.4, s = end ? l.length - far : far, [tx, tz] = l.at(s), n = Math.hypot(x - tx, z - tz), nx = (x - tx) / n, nz = (z - tz) / n, [ux, uz] = q.l.way(q.l.near(x, z).s);
      // (not where it comes in aslant, winds, or meets another lane before it is out)
      if (n < 0.96 * far || Math.abs(nx * ux + nz * uz) > 0.5 || r.joins.some((j) => { const d = end ? l.length - j.at : j.at; return d > 0.5 && d < far + 1 && (ends.get(j.id) ?? 0) > 1; })) continue;
      cut[end] = s;
      out[`over/${r.seed}/${Math.round(x)}/${Math.round(z)}`] = { x: tx, z: tz, nx, nz, half: r.w / 2 - 0.35, a: 0, b: 0, lane: true, paved: r.cls === 'living_street' || !!r.name };
    }
    if (cut[0] === 0 && cut[1] === l.length) continue;
    if (cut[1] - cut[0] < 3) { for (const end of [0, 1]) { const [x, z] = l.at(end * l.length); delete out[`over/${r.seed}/${Math.round(x)}/${Math.round(z)}`]; } continue; }
    r.whole = { p: r.p, joins: r.joins };
    r.p = part(r.p, cut[0], cut[1]);
    r.joins = r.joins.filter((j) => j.at >= cut[0] - 0.1 && j.at <= cut[1] + 0.1).map((j) => ({ id: j.id, at: j.at - cut[0] }));
  }
  return out;
}
function seedOf(n: string): number {
  let h = 0, i = 0;
  for (const ch of n) h += ch.codePointAt(0)! * (i++ * 7 + 3);
  return (h * 0.61803398875) % 1;
}
export const luckOf = (u: number) => (n: number): number => (u * (7.31 + 3.77 * n) + 0.137 * n) % 1;

/** From where to where a street is far narrower than it is on the whole, metres along it. */
function pinches(p: ConstructorParameters<typeof Line>[0], houses: Houses): [number, number][] {
  const line = new Line(p), n = Math.floor(line.length / 5), out: [number, number][] = [];
  if (n < 5) return out;
  const d = Array.from({ length: n + 1 }, (_, i) => houses.wall(...line.at((i / n) * line.length), 20)), usual = [...d].sort((a, b) => a - b)[n >> 1], tight = d.map((v) => usual > 3.2 && 2 * v - 2.2 < 0.55 * (2 * usual - 2.2));
  if (tight.filter(Boolean).length > 0.35 * n) return out;
  for (let i = 0; i <= n; i++) if (tight[i]) { let j = i; while (j < n && tight[j + 1]) j++; out.push([Math.max(0, ((i - 0.8) / n) * line.length), Math.min(line.length, ((j + 0.8) / n) * line.length)]); i = j; }
  return out;
}

/** As mapped, else as this country builds them, and never wider than the houses on either side leave room for. */
function fit(r: Road, own: number, houses: Houses, cc: string, open: Record<string, number>, city: boolean): number {
  const lane = r.country && ['residential', 'unclassified', 'living_street'].includes(r.cls);
  let w = own > 0 ? Math.min(own, 40) : WIDTH[r.cls] ?? 4;
  if (r.cls === 'track') return Math.min(w, 6); // (a wider one is the strip of land kept for it)
  if (!CARRIAGE.has(r.cls)) return w;
  const usual: Record<string, number> = { ...open, trunk: (open.primary ?? 7) + 0.5 };
  if (!own) {
    if (r.apart && r.cls in usual) w = r.one ? Math.min(ONE_OPEN[r.cls] ?? 4.5, usual[r.cls] + 2) : usual[r.cls];
    else if (WIDE_LANDS.has(cc) && r.cls in WIDE && !r.up) w = r.one ? Math.min(WIDE[r.cls], 9.5) : WIDE[r.cls];
    else if (r.cls === 'service' && ['driveway', 'alley'].includes(r.sub)) w = r.sub === 'alley' ? 3.8 : 3.2;
    if (r.sub === 'link') w = Math.min(w, r.cls === 'motorway' || r.cls === 'trunk' ? (r.one ? 6.6 : 9) : 5.2);
  }
  if (!r.up && !r.deep) {
    const line = new Line(r.p), d: number[] = [];
    for (let s = Math.min(6, line.length / 2); s < line.length; s += 9) d.push(houses.wall(...line.at(s), 20));
    if (d.filter((v) => v < 20).length > 0.35 * d.length) { d.sort((a, b) => a - b); w = Math.min(w, Math.max(2.8, 2 * d[Math.floor(0.2 * (d.length - 1))] - 2.2)); }
    // where the houses of a town stand well back on both sides, it is the roadway that is wide there: one more row of parked cars or another lane, not slabs seven metres deep
    if (city && !own && !r.one && !r.apart && !YARDED.has(cc) && ROOMY.has(r.cls) && d.filter((v) => v < 14).length > 0.6 * d.length) w = Math.max(w, Math.min(w + 4.4, 2 * (d.sort((a, b) => a - b)[Math.floor(0.4 * (d.length - 1))] - 4.4)));
  }
  return +(lane ? Math.min(w, own || 5) : w).toFixed(2);
}

/** The laws of streets (lanes.section): bays, lanes and cycle lanes from kerb to kerb, metres to the right of the middle. */
const PARKS: Record<string, number> = { primary: 0.35, secondary: 0.6, tertiary: 0.8, residential: 1, living_street: 0.8, unclassified: 0.7 };
const DEEP: Record<string, number> = { park: 2.15, angled: 4.7, square: 4.9, half: 1.15 };
const STANDS: Record<string, string | null> = { parallel: 'park', angled: 'angled', perpendicular: 'square', half_on_pavement: 'half', none: null };
/** `trade`: shops along it for every 100 m. Whoever drives to a main street leaves the car before the shops. */
export function section(r: Road, t: TrafficLook, town: boolean, trade = 0): Strip[] {
  const c = r.cls, way = r.one, wide = r.w, keep = t.left ? -1 : 1, luck = luckOf(r.seed), left: [number, string, number][] = [], right: [number, string, number][] = [];
  let room = wide;
  const one = BUSY.has(c) ? 2.9 : 2.6, need = way ? one : ['residential', 'living_street', 'service', 'unclassified', 'unknown'].includes(c) ? one + 0.5 : 2 * one;
  const put = (side: typeof left, w: number, use: string, d = 0): void => { side.push([w, use, d]); room -= w; };
  if (!town) {
    const shoulder = wide < 5.8 ? 0 : BUSY.has(c) ? Math.min(1.5, 0.2 + Math.max(0, wide - 6.6) / 2) : 0.22;
    if (shoulder) for (const side of [left, right]) put(side, shoulder, 'edge');
  } else if (c in PARKS && luck(1) < Math.max(PARKS[c], Math.min(0.95, 0.24 * trade))) {
    // (a second row only where two cars still get by each other between them, but in the quietest streets)
    let u = luck(2), kind: string | null = STANDS[Object.keys(t.park)[0]] ?? null;
    for (const [k, v] of Object.entries(t.park)) { u -= v; if (u < 0) { kind = STANDS[k] ?? null; break; } }
    (luck(3) < 0.5 ? [left, right] : [right, left]).forEach((side, i) => {
      const k = i === 0 || kind === 'park' || kind === 'half' ? kind : 'park';
      if (k) for (const q of new Set([k, 'park'])) { const slim = q === 'park' || q === 'half'; if (room - DEEP[q] >= (slim ? (i && !way && (trade > 0.5 || luck(6) < 0.6) ? Math.max(need, 4.3) : need) : way ? 3.6 : 5.8) && (slim || wide >= (way ? 10 : 13))) { put(side, DEEP[q], q); break; } }
    });
  }
  const lane = (t.cycle.lane ?? 0) + (t.cycle.track ?? 0) * 0.5;
  if (town && ['primary', 'secondary', 'tertiary', 'residential'].includes(c) && luck(4) < lane * (c !== 'residential' ? 1.6 : 0.4)) {
    for (const [side, e] of [[right, keep], [left, -keep]] as const) if ((!way || side === (keep * way > 0 ? right : left)) && room - 1.6 >= Math.max(need, way ? one : 2 * one)) put(side, 1.6, 'cycle', way || e);
  }
  const sum = (l: typeof left) => l.reduce((a, q) => a + q[0], 0), a = -wide / 2 + sum(left), z = wide / 2 - sum(right);
  let n = Math.max(1, Math.floor(room / 3.15 + 0.12)), lanes: [string, number][];
  if (way) lanes = Array.from({ length: Math.min(n, 5) }, () => ['cars', way]);
  else if (room < 2 * 2.6 - 0.25) lanes = [['cars', 0]];
  else {
    n = Math.max(2, n);
    const middle = n >= 3 && n % 2 === 1 && town && BIG.has(c), k = Math.min(n >> 1, 4);
    lanes = [...Array.from({ length: k }, () => ['cars', -keep] as [string, number]), ...(middle ? [['turn', 0] as [string, number]] : []), ...Array.from({ length: k }, () => ['cars', keep] as [string, number])];
  }
  if (town && (c === 'primary' || c === 'secondary') && t.bus_lane && luck(5) < 0.3) {
    if (way && lanes.length >= 3) lanes[keep * way > 0 ? lanes.length - 1 : 0] = ['bus', way];
    else if (!way && lanes.length >= 4) { lanes[0] = ['bus', -keep]; lanes[lanes.length - 1] = ['bus', keep]; }
  }
  const out: [number, number, string, number][] = [];
  let at = -wide / 2;
  for (const [w, u, d] of left) { out.push([at, at + w, u, d]); at += w; }
  lanes.forEach(([u, d], i) => out.push([a + ((z - a) * i) / lanes.length, a + ((z - a) * (i + 1)) / lanes.length, u, d]));
  at = z;
  for (const [w, u, d] of right.reverse()) { out.push([at, at + w, u, d]); at += w; }
  return out.map((q) => [+q[0].toFixed(2), +q[1].toFixed(2), q[2] as StripUse, q[3] as -1 | 0 | 1]);
}

// ------------------------------------------------------------------------------------------------ ways and where they meet

/** One street from end to end: pieces that follow each other and are alike. */
export interface Way {
  line: Line; x: Strip[]; cls: string; one: -1 | 0 | 1; town: boolean; kerbed: boolean; seed: number; half: number; name: string | null; roads: { r: Road; at: number }[];
  concrete: boolean; age: number;
  /** where one stops: metres along, and 1 for who drives along the line, -1 for who comes against it */
  stops: [number, number][];
  /** how far it is drawn out past its two ends, to meet what it bends into */
  out: [number, number];
  /** junctions on it */
  knots: { s: number; k: Knot }[];
  /** on a bridge: the height of its deck along it */
  deck: ((s: number) => number) | null;
}
export interface Knot { x: number; z: number; arms: { q: Way; s: number; away: 1 | -1 }[] }

const SPOT = (x: number, z: number): string => `${Math.round(x * 4)},${Math.round(z * 4)}`;

/** Pieces joined up into ways, the greater ones first. */
export function waysOf(roads: Road[], look: RoadLook, ph = false): Way[] {
  const key = (r: Road): string => `${r.name}|${r.cls}|${r.w}|${r.one}|${r.kerbed}|${r.country}|${r.up}|${[...r.said]}|${r.told?.n ?? ''}|${r.told?.turned ?? ''}`, begins = new Map<string, Road[]>(), ends = new Set<string>();
  const first = (r: Road) => `${SPOT(r.p[0], r.p[1])}|${key(r)}`, last = (r: Road) => `${SPOT(r.p[r.p.length - 2], r.p[r.p.length - 1])}|${key(r)}`;
  for (const r of roads) { const k = first(r), l = begins.get(k); if (l) l.push(r); else begins.set(k, [r]); ends.add(last(r)); }
  const left = new Set(roads), out: Way[] = [];
  const straight = (a: Road, b: Road): boolean => { const n = a.p.length, ax = a.p[n - 2] - a.p[n - 4], az = a.p[n - 1] - a.p[n - 3], bx = b.p[2] - b.p[0], bz = b.p[3] - b.p[1]; return ax * bx + az * bz > 0.8 * Math.hypot(ax, az) * Math.hypot(bx, bz); };
  for (const r of [...roads].sort((a, b) => Number(ends.has(first(a))) - Number(ends.has(first(b))))) {
    if (!left.delete(r)) continue;
    const chain = [r], p = [...r.p], parts = [{ r, at: 0 }];
    for (;;) {
      const next = begins.get(last(chain[chain.length - 1]))?.find((q) => left.has(q) && straight(chain[chain.length - 1], q));
      if (!next) break;
      left.delete(next); parts.push({ r: next, at: lengthOf(p) }); chain.push(next); p.push(...next.p.slice(2));
    }
    const line = new Line(p), luck = luckOf(r.seed), town = r.kerbed || !r.country;
    out.push({
      line, x: r.x ?? [[-r.w / 2, r.w / 2, 'cars', r.one]], cls: r.cls, one: r.one, town, kerbed: r.kerbed, seed: +r.seed.toFixed(4), half: r.w / 2, name: r.name, roads: parts, stops: [], out: [0, 0], knots: [], deck: null,
      // (the tables tell how much concrete lies in a country's roads at large; in its towns most of it has been given a coat of asphalt since)
      concrete: r.told?.surface ? /concrete/.test(r.told.surface) : town && luck(11) < look.concrete * (r.cls === 'motorway' ? 2 : ph ? 0.6 : 0.35), age: r.told?.age ?? +(r.cls === 'motorway' ? 0.5 * luck(12) : 0.25 + 0.75 * luck(12) ** 0.7).toFixed(3),
    });
  }
  return out.sort((a, b) => rank(a.cls) - rank(b.cls) || b.half - a.half || b.line.length - a.line.length);
}

/** Where ways meet: by the map's own joints, and where an end lies on another way. */
export function knotsOf(ways: Way[], half: number): Knot[] {
  const spots = new Map<string, { q: Way; s: number; x: number; z: number }[]>(), all: { q: Way; s: number; x: number; z: number }[] = [];
  for (const q of ways) for (const { r, at } of q.roads) for (const j of r.joins) { const s = Math.min(q.line.length, at + j.at), [x, z] = q.line.at(s), l = spots.get(j.id), v = { q, s, x, z }; if (l) l.push(v); else spots.set(j.id, [v]); }
  const lines = new Files<Way>(32);
  for (const q of ways) for (let i = 0; i + 1 < q.line.n; i++) lines.put(q, Math.min(q.line.x[i], q.line.x[i + 1]), Math.min(q.line.z[i], q.line.z[i + 1]), Math.max(q.line.x[i], q.line.x[i + 1]), Math.max(q.line.z[i], q.line.z[i + 1]));
  for (const l of spots.values()) if (new Set(l.map((v) => v.q)).size > 1) all.push(...l);
  for (const q of ways) for (const s of [0, q.line.length]) {
    const [x, z] = q.line.at(s);
    for (const o of new Set(lines.near(x, z, 1.2))) if (o !== q) { const n = o.line.near(x, z); if (n.d < 1.2) all.push({ q, s, x, z }, { q: o, s: n.s, x, z }); }
  }
  // joints a step apart are one junction
  const out: Knot[] = [], by = new Files<Knot>(8);
  for (const v of all) {
    if (Math.max(Math.abs(v.x), Math.abs(v.z)) > half) continue;
    let k: Knot | null = null;
    for (const o of by.near(v.x, v.z, 1.5)) if (Math.hypot(o.x - v.x, o.z - v.z) < 1.5) { k = o; break; }
    if (!k) { k = { x: v.x, z: v.z, arms: [] }; out.push(k); by.put(k, v.x, v.z); }
    for (const away of [1, -1] as const) if ((away > 0 ? v.q.line.length - v.s : v.s) > 2 && !k.arms.some((a) => a.q === v.q && a.away === away && Math.abs(a.s - v.s) < 4)) k.arms.push({ q: v.q, s: v.s, away });
  }
  for (const k of out) for (const { q, s } of k.arms) if (!q.knots.some((o) => o.k === k)) q.knots.push({ s, k });
  for (const q of ways) q.knots.sort((a, b) => a.s - b.s);
  // ways that end here and go on in each other: both are drawn out until their outer edges meet
  for (const k of out) {
    const ends = k.arms.filter((a) => k.arms.filter((b) => b.q === a.q).length === 1), way = ends.map((a) => { const w = a.q.line.way(a.s + a.away, 0.9); return [w[0] * a.away, w[1] * a.away]; });
    ends.forEach((a, i) => {
      let cos = k.arms.length === 2 ? -0.9 : 0.5;
      ends.forEach((_, j) => { if (j !== i) cos = Math.max(cos, -(way[i][0] * way[j][0] + way[i][1] * way[j][1])); });
      if (cos > (k.arms.length === 2 ? -0.9 : 0.5)) a.q.out[a.away > 0 ? 0 : 1] = Math.min(1, Math.sqrt(Math.max(0, 1 - cos) / (1 + cos))) * a.q.half;
    });
  }
  return out;
}

export { within };
export const inHouse = (h: Houses, x: number, z: number): boolean => h.ray(x, z, 1, 0, 60) !== Infinity && h.rings.some((r) => within(r, x, z));
