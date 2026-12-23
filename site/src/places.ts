// Places that are finished already, those people have made better, and a few to begin with.

/** Where kits, their files and the place search lie. Another host will do: set VITE_DATA when building. */
export const DATA: string = new URL((import.meta.env.VITE_DATA as string | undefined) || './data/', location.href).href;

export interface Spot { name: string; lat: number; lon: number }
/** A world built in full, out of worlds/index.json. */
export interface World { id: string; name: string; at: [number, number]; within: number; path: string; picture?: string; version?: string; built?: string }
/** A place people have worked on, out of earth/index.json. */
export interface Improved { id: string; name: string; at: [number, number]; within: number; by: string[]; touches: number; things: string[]; view?: { at: [number, number]; bearing?: number } }

const D = Math.PI / 180;
export const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number =>
  Math.hypot((a.lat - b.lat) * 111132, ((((a.lon - b.lon + 540) % 360) + 360) % 360 - 180) * 111320 * Math.cos(((a.lat + b.lat) / 2) * D));

async function list<T>(url: string): Promise<T[]> {
  try {
    const r = await fetch(url);
    if (!r.ok || !/json/.test(r.headers.get('content-type') ?? 'json')) return [];
    const d: unknown = await r.json();
    const l = Array.isArray(d) ? d : (d as { worlds?: unknown; places?: unknown }).worlds ?? (d as { places?: unknown }).places;
    return Array.isArray(l) ? (l as T[]).filter((q) => Array.isArray((q as { at?: unknown }).at)) : [];
  } catch { return []; }
}

export class Places {
  worlds: World[] = [];
  improved: Improved[] = [];
  readonly ready: Promise<void>;
  constructor() {
    this.ready = Promise.all([list<World>('./worlds/index.json'), list<Improved>('./earth/index.json')]).then(([w, e]) => { this.worlds = w; this.improved = e; });
  }
  /** The finished world that has a spot in it, the one whose middle is nearest first. */
  world(at: { lat: number; lon: number }): World | null {
    return this.best(this.worlds, at);
  }
  /** What people have worked on at a spot. */
  work(at: { lat: number; lon: number }): Improved | null {
    return this.best(this.improved, at);
  }
  private best<T extends { at: [number, number]; within: number }>(l: T[], at: { lat: number; lon: number }): T | null {
    let best: T | null = null, d = Infinity;
    for (const w of l) { const m = metres({ lat: w.at[0], lon: w.at[1] }, at); if (m < Math.max(60, Math.min(w.within || 0, 450)) && m < d) { d = m; best = w; } }
    return best;
  }
}

/** On the first screen: a city, a village, a coast, a mountain, and a street that everybody knows. */
export const FIRST: Spot[] = [
  { name: 'Piazza Navona', lat: 41.89893, lon: 12.4731 },
  { name: 'Hallstatt', lat: 47.56217, lon: 13.64867 },
  { name: 'Manarola', lat: 44.10633, lon: 9.72748 },
  { name: 'Yosemite Valley', lat: 37.7213, lon: -119.6349 },
  { name: 'Lombard Street', lat: 37.8021, lon: -122.4187 },
];

/** For "Surprise me". */
export const SURPRISES: Spot[] = ([
  ['Aït Benhaddou', 31.04515, -7.13097], ['Gásadalur', 62.10974, -7.43601], ['Reine', 67.93247, 13.08877], ['Zermatt', 46.02121, 7.74925], ['Oia', 36.46221, 25.37573],
  ['Matera', 40.66615, 16.61086], ['Jaisalmer', 26.91166, 70.91249], ['Guanajuato', 21.01588, -101.25284], ['Cusco', -13.51709, -71.97854], ['Pelourinho', -12.97399, -38.51038],
  ['Valparaíso', -33.04585, -71.61967], ['Lalibela', 12.03606, 39.04568], ['Stone Town', -6.16266, 39.19001], ['Bukhara', 39.77598, 64.41515], ['Hội An', 15.87959, 108.33194],
  ['Queenstown', -45.04079, 168.71629], ['Bruges', 51.20855, 3.22677], ['Colmar', 48.07775, 7.35796], ['Rothenburg ob der Tauber', 49.37725, 10.179], ['Ronda', 36.74213, -5.16659],
  ['Dubrovnik', 42.6411, 18.1083], ['Mostar', 43.33727, 17.81509], ['Tbilisi', 41.6904, 44.8084], ['Seyðisfjörður', 65.25985, -14.0049], ['Portree', 57.41305, -6.19445],
  ['French Quarter', 29.95949, -90.06554], ['Taos Pueblo', 36.43865, -105.54457], ['Banff', 51.17508, -115.57208], ['Shibuya Crossing', 35.6595, 139.7005], ['Bagan', 21.1717, 94.8585],
  ['Chefchaouen', 35.16905, -5.2612], ['Dumbo', 40.70291, -73.99012], ['Uluru', -25.34565, 131.03715], ['Machu Picchu', -13.1631, -72.545], ['Petra', 30.3285, 35.4444],
] as [string, number, number][]).map(([name, lat, lon]) => ({ name, lat, lon }));

/** A name out of an address or a file: letters, numbers and plain points only, so that it can go into a page, a command and a prompt. */
export function plain(name: string | null | undefined, most = 60): string {
  return (name ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ,.'’()\-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most).trim();
}
