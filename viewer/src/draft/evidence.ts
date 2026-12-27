// WHAT WAS MEASURED OR SEEN HERE, before anything is guessed: heights and roofs off a laser survey, trees where they stand, colors off pictures from the
// air and photos of a wall. photocopy/evidence.py gathers it into one small file and says which source wins over which; a draft that finds none goes on as ever.
import { json } from '../ask';
import type { RoofShape } from './houses-raise';
import type { Shape } from './plot';

export interface Fact { /** metres from the ground to the top of its roof, and how much of that is roof */ h?: number; rise?: number; roof?: RoofShape; /** the ridge runs the short way */ across?: boolean; /** how much of the roof the laser saw */ sure?: number; /** the roof's color, the wall's, and what the wall is made of */ top?: string; wall?: string; stuff?: string; floors?: number }
export interface Evidence { at: [number, number]; sources: Record<string, string>; houses: Record<string, Fact>; /** x, z, height, how far the crown reaches */ trees?: number[][]; /** metres out to which every tree is told */ covers?: number; /** how each house in somebody's photo looks: looks.ts */ looks?: Record<string, number[]> }

export const evidence = (data: string, lat: number, lon: number): Promise<Evidence | null> => json<Evidence>(`${data}evidence/${lat.toFixed(4)},${lon.toFixed(4)}.json`).catch(() => null);

/** Writes on each of the map's houses what is known of it. How many were measured, and how many colors were seen. */
export function attest(houses: Shape[], { houses: known, looks = {} }: Evidence): { measured: number; seen: number; looked: number } {
  let measured = 0, seen = 0, looked = 0;
  for (const { props: p } of houses) {
    const f = known[String(p.id ?? '')], l = looks[String(p.id ?? '')];
    if (l) { p['@looks'] = l.join(' '); looked++; }
    if (!f) continue;
    if (f.h && !p.has_parts) { // (a laser is right where a guess from space is not; who drew a house part by part knew it better)
      p.height = f.h; p['@laser'] = true; delete p['@measured']; delete p.num_floors;
      if (f.roof) { p.roof_shape = f.roof; if (f.rise) p.roof_height = f.rise; else delete p.roof_height; }
      if (f.across !== undefined) p['@across'] = f.across;
      measured++;
    }
    if (f.floors) p['@floors'] = f.floors;
    if (f.top) p.roof_color ??= f.top;
    if (f.wall) p.facade_color ??= f.wall;
    if (f.stuff) p['@stuff'] ??= f.stuff;
    if (f.top || f.wall || f.stuff) seen++;
  }
  return { measured, seen, looked };
}
