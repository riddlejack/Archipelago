// THE TOWN'S LINES, laid out by a hand while the maker sees to the water: streets are moved to the middle between their houses (centre.ts), houses that a machine drew over a lane
// are cut back (cleared.ts), and the streets of the map become roads, each of so many metres (`roadsOf` in roads-net.ts). None of that asks how high anything lies or where water is.
import { centre } from './centre';
import { cleared } from './cleared';
import { pack, type Parcel } from './parcel';
import type { Plot, Shape } from './plot';
import { Houses, roadsOf, type Road } from './roads-net';

/** What is asked of a house there: nothing of its walls and roofs. */
export const ASKED = ['@name', 'has_parts', 'class', 'height', 'is_underground'];
export interface Lines {
  /** the streets where they lie now, one after another as the map has them, and nothing said of them */
  streets: Parcel;
  /** the houses that were cut back, by their number, and those of which nothing is left */
  houses: [number, Float64Array | null][];
  roads: Road[];
}

export function linesOf(plot: Plot, half: number): Lines {
  const all = plot.map.building ?? [], was = all.map((b) => b.p);
  centre(plot);
  cleared(plot);
  const left = new Set(plot.map.building ?? []), houses: Lines['houses'] = [];
  all.forEach((b, i) => { if (!left.has(b)) houses.push([i, null]); else if (b.p !== was[i]) houses.push([i, b.p[0].slice()]); });
  return { streets: pack(plot.map.segment ?? [], []), houses, roads: roadsOf(plot, new Houses(plot.map.building ?? [], plot.reach), half) };
}

/** Has the maker's own map lie as they do. */
export function lined(map: Plot['map'], { streets: { ring, p }, houses }: Lines): void {
  let r = 0;
  for (const s of map.segment ?? []) for (let k = 0; k < s.p.length; k++, r++) {
    const to = p.subarray(ring[r], ring[r + 1]);
    if (to.length === s.p[k].length) s.p[k].set(to); else s.p[k] = to.slice();
  }
  const all = map.building ?? [], gone = new Set<Shape>();
  for (const [i, to] of houses) if (to) all[i].p = [to]; else gone.add(all[i]);
  if (gone.size) map.building = all.filter((b) => !gone.has(b));
}
