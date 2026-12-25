// THE TOWN AS IT STOOD THEN. A tower that is younger than the photo stands before what the photo shows, and no camera fits. Some towns and countries hand
// anybody's browser the year each house was built; where one does, what is younger than the photo is left out before the camera is looked for.
//
//   const then = await stood(scene.houses, frame, 'US', 2012);   // null: nobody knows the years here
//   lineUp({ picture, scene: { ...scene, houses: then.houses }, guess, … })
//   const sift = await ledger(frame, 'US', 2012);                // the same, asked for before there are any houses
import { ask } from '../ask';
import type { Frame } from '../draft/frame';
import { within } from '../draft/plot';
import { registers, REGISTERS } from '../draft/registers';
import type { House } from './types';

/** meters out, each way: past that a tower is small in the picture */
const HALF = 2000;
interface List {
  credit: string;
  /** south, west, north, east */
  box: [number, number, number, number];
  url: (box: string, year: number) => string;
  year: string;
  /** the last year the list was kept up: a house that is not on it is younger. Without it such a house is one nobody wrote down */
  ends?: number;
  /** how many floors it had when the list was made, and about when most of what has replaced such houses was built: a tower on the plot of a house of three floors is not that house */
  floors?: string; replaced?: number;
}
const LISTS: List[] = [
  { credit: 'Building Footprints, City of Chicago', box: [41.64, -87.95, 42.03, -87.52], year: 'year_built', ends: 2015, floors: 'stories', replaced: 2010,
    url: (box) => `https://data.cityofchicago.org/resource/syp8-uezg.json?$select=year_built,stories,the_geom&$where=within_box(the_geom,${box})&$limit=20000` },
  { credit: 'Building Footprints, City of New York', box: [40.49, -74.27, 40.92, -73.68], year: 'construction_year',
    url: (box, year) => `https://data.cityofnewyork.us/resource/5zhs-2jue.json?$select=construction_year,the_geom&$where=within_box(the_geom,${box}) AND construction_year>=${year}&$limit=20000` },
];
interface Row { the_geom?: { coordinates: number[][][][] }; [k: string]: unknown }
interface Entry { rings: number[][]; year: number; floors: number; x0: number; x1: number; z0: number; z1: number }

/** A few points well inside an outline: its middle, and spots a good part of the way from there to its corners. */
function inside(ring: ArrayLike<number>): [number, number][] {
  let x = 0, z = 0; const n = ring.length / 2, out: [number, number][] = [];
  for (let i = 0; i < n; i++) { x += ring[2 * i] / n; z += ring[2 * i + 1] / n; }
  out.push([x, z]);
  for (let i = 0; i < n; i += Math.max(1, n >> 3)) out.push([x + (ring[2 * i] - x) * 0.7, z + (ring[2 * i + 1] - z) * 0.7]);
  return out.filter(([a, b]) => within([ring], a, b));
}

export interface Then { houses: House[]; younger: number; credit: string }
/** The houses that stood already when a photo of `year` was taken, how many were left out, and whose list said so; null where nobody hands out the years. */
export const stood = async (houses: House[], frame: Frame, cc: string, year: number): Promise<Then | null> => (await ledger(frame, cc, year))?.(houses) ?? null;

/** Fetches who was built when round a spot, and gives what tells the houses of the time from the younger ones. */
export async function ledger(frame: Frame, cc: string, year: number): Promise<((houses: House[]) => Then) | null> {
  const list = LISTS.find(({ box: [s, w, n, e] }) => frame.lat > s && frame.lat < n && frame.lon > w && frame.lon < e), told = (houses: House[], young: Set<House>, credit: string): Then => ({ houses: houses.filter((h) => !young.has(h)), younger: young.size, credit });
  if (list) {
    if (list.ends && year > list.ends + 1) return (houses) => told(houses, new Set(), list.credit); // (it knows of nothing younger)
    const [n, w] = frame.spot(-HALF, -HALF), [s, e] = frame.spot(HALF, HALF), S = 50, cells = new Map<number, Entry[]>(), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
    const rows = await ask(list.url([n, w, s, e].map((v) => v.toFixed(5)).join(','), year), (r) => r.json() as Promise<Row[]>);
    if (!rows.length && list.ends) return null;
    for (const row of rows) for (const shape of row.the_geom?.coordinates ?? []) {
      const rings = shape.map((ring) => ring.flatMap(([lon, lat]) => frame.plan(lat, lon))), q: Entry = { rings, year: Number(row[list.year]) || 0, floors: Number(row[list.floors ?? '']) || 0, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
      for (let i = 0; i < rings[0].length; i += 2) { q.x0 = Math.min(q.x0, rings[0][i]); q.x1 = Math.max(q.x1, rings[0][i]); q.z0 = Math.min(q.z0, rings[0][i + 1]); q.z1 = Math.max(q.z1, rings[0][i + 1]); }
      for (let i = Math.floor(q.x0 / S); i <= Math.floor(q.x1 / S); i++) for (let j = Math.floor(q.z0 / S); j <= Math.floor(q.z1 / S); j++) { const k = key(i, j), l = cells.get(k); if (l) l.push(q); else cells.set(k, [q]); }
    }
    return (houses) => {
      const young = new Set<House>();
      for (const h of houses) {
        const points = inside(h.ring), votes = new Map<Entry, number>(), tall = h.roof - h.foot; let on = 0;
        if (!points.length || Math.max(Math.abs(points[0][0]), Math.abs(points[0][1])) > HALF - 60) continue;
        for (const [x, z] of points) { const q = cells.get(key(Math.floor(x / S), Math.floor(z / S)))?.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && within(r.rings, x, z)); if (q) { on++; votes.set(q, (votes.get(q) ?? 0) + 1); } }
        let built = list.ends ? list.ends + 1 : 0;
        if (on * 2 >= points.length) {
          const [of] = [...votes].sort((a, b) => b[1] - a[1])[0];
          built = list.replaced && of.year < 2000 && of.floors && of.floors <= 12 && tall > 60 && tall > 8 * of.floors + 20 ? list.replaced : of.year;
        }
        if (built >= year) young.add(h);
      }
      return told(houses, young, list.credit);
    };
  }
  if (cc in REGISTERS) {
    const known = (await registers(frame, cc)).filter((k) => k.year);
    return (houses) => {
      const young = new Set<House>();
      for (const h of houses) { const own = known.filter((k) => Math.abs(k.x - h.ring[0]) < 100 && Math.abs(k.z - h.ring[1]) < 100 && within([h.ring], k.x, k.z)); if (own.length && own.every((k) => k.year >= year)) young.add(h); }
      return told(houses, young, REGISTERS[cc]);
    };
  }
  return null;
}
