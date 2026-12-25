// Places that are finished already, those people have made better, and a few to begin with.
import { ask } from '../../viewer/src/ask';

/** Where kits, their files and the place search lie. Another host will do: set VITE_DATA when building. */
export const DATA: string = new URL((import.meta.env.VITE_DATA as string | undefined) || './data/', location.href).href;

export interface Story { title: string; text: string; lat: number; lon: number }
export interface Spot { name: string; lat: number; lon: number }
/** One strip of the front page. */
export interface Strip extends Spot { picture?: string }
/** A world built in full, out of worlds/index.json. */
export interface World { id: string; name: string; at: [number, number]; within: number; path: string; picture?: string; /** the same picture at twice the size */ sharp?: string; /** how many pictures before and after lie beside it */ pairs?: number; version?: string; built?: string; /** it is built in full, but doesn't count as finished yet */ begun?: boolean; /** its place in the row of the front page, from 1; where no world has one, all that are finished hang there */ row?: number; /** a photo that this world was built from, and its camera */ shot?: { url: string; position: [number, number, number]; yaw: number; pitch: number; roll: number; vfov: number; /** it may be looked at from the photo's spot, and isn't walked in */ outside?: boolean } }
/** A place people have worked on, out of earth/index.json. */
export interface Improved { id: string; name: string; at: [number, number]; within: number; by: string[]; touches: number; things: string[]; view?: { at: [number, number]; bearing?: number; /** degrees above the level */ tilt?: number; /** metres above the ground, where one doesn't stand on it */ up?: number }; stories?: { title: string; text: string; at: [number, number] }[] }

const D = Math.PI / 180;
export const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number =>
  Math.hypot((a.lat - b.lat) * 111132, ((((a.lon - b.lon + 540) % 360) + 360) % 360 - 180) * 111320 * Math.cos(((a.lat + b.lat) / 2) * D));

async function list<T>(url: string): Promise<T[]> {
  try {
    const d: unknown = await ask(url, async (r) => (/json/.test(r.headers.get('content-type') ?? 'json') ? r.json() : []));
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
  /** The world built in full that has a spot in it, the one whose middle is nearest first. */
  world(at: { lat: number; lon: number }): World | null {
    return this.best(this.worlds, at);
  }
  /** The worlds that count as finished. */
  get finished(): World[] { return this.worlds.filter((w) => !w.begun); }
  done(at: { lat: number; lon: number }): boolean { const w = this.world(at); return !!w && !w.begun; }
  /** The finished worlds, the closest first. */
  near(at: { lat: number; lon: number }, many: number): World[] {
    return this.finished.map((w) => ({ w, m: metres({ lat: w.at[0], lon: w.at[1] }, at) })).sort((a, b) => a.m - b.m).slice(0, many).map((q) => q.w);
  }
  /** What people have told of spots round here, for a draft to tell on. */
  stories(at: { lat: number; lon: number }): Story[] {
    return this.improved.flatMap((q) => (metres({ lat: q.at[0], lon: q.at[1] }, at) < 5000 && Array.isArray(q.stories) ? q.stories : []))
      .map((s) => ({ title: plain(s.title, 60), text: String(s.text ?? '').slice(0, 300), lat: Number(s.at?.[0]), lon: Number(s.at?.[1]) })).filter((s) => s.text && metres(s, at) < 700);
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

/** On the strips along the foot of the front page: streets, villages, coasts and mountains that a program copies well. The first ones are what a phone has room for. */
export const STRIPS: Spot[] = ([
  ['Manarola', 44.10633, 9.72748], ['Piazza Navona', 41.89893, 12.4731], ['Yosemite Valley', 37.7213, -119.6349], ['Shibuya Crossing', 35.6595, 139.7005], ['Hallstatt', 47.56217, 13.64867],
  ['Lombard Street', 37.8021, -122.4187], ['Grand Canyon', 36.0591, -112.1093], ['Bruges', 51.20855, 3.22677], ['Oia', 36.46221, 25.37573], ['Machu Picchu', -13.1631, -72.545],
  ['Dumbo', 40.70291, -73.99012], ['Lofoten', 67.93247, 13.08877], ['French Quarter', 29.95949, -90.06554], ['Petra', 30.3285, 35.4444],
] as [string, number, number][]).map(([name, lat, lon]) => ({ name, lat, lon }));

/** What the first visitors should meet once it is built in full (earth/front.json); such a strip hangs before the others. */
const BEST: Spot[] = ([
  ['Grand Canyon', 36.0591, -112.1093], ['Lofoten', 67.93247, 13.08877], ['Skógafoss', 63.529, -19.512], ['Times Square', 40.7566, -73.9863], ['Manarola', 44.10633, 9.72748], ['Sample Gates', 39.16654, -86.52657], ['Colosseum', 41.8902, 12.4922],
  ['Eiffel Tower', 48.858264, 2.294498], ['Dumbo', 40.70291, -73.99012], ['Taj Mahal', 27.17345, 78.04219], ['Lombard Street', 37.8021, -122.4187], ['Tower Bridge', 51.5044, -0.0785], ['Chicago River', 41.8885, -87.6249],
] as [string, number, number][]).map(([name, lat, lon]) => ({ name, lat, lon }));
/** The strips to hang: finished places and nothing else, so that a strip is never a surprise. Only where none is finished yet (somebody's own copy of this site) do places hang that are copied on the spot. */
export function row(places: Places): Strip[] {
  const chosen = places.finished.filter((w) => w.row).sort((a, b) => a.row! - b.row!), best = BEST.map((s) => places.world(s)), all = chosen.length ? chosen : [...places.finished].sort((a, b) => (best.indexOf(a) + 99) % 99 - (best.indexOf(b) + 99) % 99);
  const hung = all.slice(0, STRIPS.length).map((w): Strip => ({ ...(BEST.find((s) => places.world(s) === w) ?? { name: plain(w.name).split(/, | at /)[0], lat: w.at[0], lon: w.at[1] }), picture: w.picture }));
  return hung.length ? hung : STRIPS;
}

/** A name out of an address or a file: letters, numbers and plain points only, so that it can go into a page, a command and a prompt. */
export function plain(name: string | null | undefined, most = 60): string {
  return (name ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ,.'’()\-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most).trim();
}
