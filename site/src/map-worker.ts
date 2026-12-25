// Reads tiles of the open map (Overture Maps) and turns them into flat lists of lines, aside from the page.
import { PMTiles } from '../../viewer/src/draft/pmtiles';
import { read, type Raw } from '../../viewer/src/draft/mvt';
import { pm, release } from '../../viewer/src/draft/plot';
import { settle } from '../../viewer/src/sources';
import { ashore } from './shore';

export type Theme = 'streets' | 'land' | 'houses';
/** Lines or outlines of one sort, in shares of the tile: x, y, x, y… with the index at which each of them begins. */
export interface Sort { name: string; xy: Float32Array; starts: Uint32Array; closed: boolean }
/** Where a street's name may be written: the middle of its longest straight piece, which way that runs, and how long it is. */
export interface Name { text: string; x: number; y: number; turn: number; long: number; rank: number }
export interface MapTile { sorts: Sort[]; names: Name[]; count: number }
export interface MapAsk { id: number; theme: Theme; z: number; x: number; y: number }
/** Where to stand for a name that lies in the water. */
export interface ShoreAsk { id: number; shore: { lat: number; lon: number } }
export type MapAnswer = { id: number; tile: MapTile | null; error?: string } | { id: number; shore: { lat: number; lon: number } | null };

const FILE: Record<Theme, string> = { streets: 'transportation', land: 'base', houses: 'buildings' };
const LAYERS: Record<Theme, Set<string>> = { streets: new Set(['segment']), land: new Set(['water', 'land_cover', 'land_use']), houses: new Set(['building']) };
const RANK: Record<string, number> = { motorway: 5, trunk: 5, primary: 4, secondary: 4, tertiary: 3, residential: 2, unclassified: 2, living_street: 2, pedestrian: 2, service: 1 };

let file: Promise<(theme: string) => PMTiles> | null = null;
const open = () => (file ??= release().then((r) => (t: string) => pm(`https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/${r}/${t}.pmtiles`)));

function sortOf(theme: Theme, layer: string, f: Raw): string | null {
  const c = String(f.props.class ?? ''), s = String(f.props.subtype ?? '');
  if (theme === 'houses') return f.kind === 3 ? 'house' : null;
  if (theme === 'streets') {
    if (f.kind !== 2 || s === 'water') return null;
    if (s === 'rail' || /gauge|tram|subway|rail|funicular/.test(c)) return 'rail';
    const k = RANK[c];
    return k === undefined ? (c === '' ? 'road2' : 'path') : k > 3 ? 'road4' : k === 3 ? 'road3' : k === 2 ? 'road2' : 'road1';
  }
  if (f.kind !== 3) return layer === 'water' && f.kind === 2 && /river|stream|canal/.test(c || s) ? 'stream' : null;
  if (layer === 'water') return c === 'swimming_pool' || s === 'physical' || // (a bay lies over the sea, and twice over is not at all)
     s === 'human_made' && c !== 'reservoir' ? null : 'water';
  if (layer === 'land_cover') return s === 'forest' || s === 'mangrove' ? 'wood' : s === 'snow' ? 'snow' : null;
  return s === 'park' || c === 'park' || c === 'garden' || c === 'grass' ? 'park' : null;
}

async function tile({ theme, z, x, y }: MapAsk): Promise<MapTile | null> {
  const b = await (await open())(FILE[theme]).tile(z, x, y);
  if (!b) return null;
  const bag = new Map<string, { xy: number[]; starts: number[]; closed: boolean }>(), named = new Map<string, Name>();
  let count = 0;
  for (const [layer, { extent, features }] of Object.entries(read(b, LAYERS[theme]))) for (const f of features) {
    const name = sortOf(theme, layer, f);
    if (!name) continue;
    count++;
    let to = bag.get(name);
    if (!to) bag.set(name, (to = { xy: [], starts: [], closed: f.kind === 3 }));
    const text = theme === 'streets' && z > 13 ? f.props['@name'] : undefined;
    for (const p of f.parts) {
      if (p.length < 4) continue;
      to.starts.push(to.xy.length / 2);
      for (const v of p) to.xy.push(v / extent);
      if (typeof text !== 'string' || !text) continue;
      for (let i = 0; i + 3 < p.length; i += 2) { // a piece goes on as long as it hardly bends
        let j = i + 2;
        const way = Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]);
        while (j + 3 < p.length && Math.abs(Math.sin(Math.atan2(p[j + 3] - p[j + 1], p[j + 2] - p[j]) - way)) < 0.12) j += 2;
        const dx = (p[j] - p[i]) / extent, dy = (p[j + 1] - p[i + 1]) / extent, long = Math.hypot(dx, dy), mx = p[i] / extent + dx / 2, my = p[i + 1] / extent + dy / 2;
        if (mx > 0 && mx < 1 && my > 0 && my < 1 && long > (named.get(text)?.long ?? 0.012)) named.set(text, { text, x: mx, y: my, turn: Math.atan2(dy, dx), long, rank: RANK[String(f.props.class)] ?? 0 });
      }
    }
  }
  return { count, names: [...named.values()].sort((a, c) => c.rank - a.rank || c.long - a.long).slice(0, 160), sorts: [...bag].map(([name, s]) => ({ name, closed: s.closed, xy: Float32Array.from(s.xy), starts: Uint32Array.from(s.starts) })) };
}

self.onmessage = (e: MessageEvent<MapAsk | ShoreAsk | { settle: string }>) => {
  if ('settle' in e.data) return void settle(e.data.settle);
  const { id } = e.data;
  if ('shore' in e.data) return void ashore(e.data.shore.lat, e.data.shore.lon, (theme, z, x, y) => tile({ id, theme, z, x, y })).catch(() => null).then((shore) => (self as unknown as Worker).postMessage({ id, shore }));
  const post = (a: { id: number; tile: MapTile | null; error?: string }) => (self as unknown as Worker).postMessage(a, a.tile ? a.tile.sorts.flatMap((s) => [s.xy.buffer, s.starts.buffer]) : []);
  tile(e.data).then((t) => post({ id, tile: t }), (err) => post({ id, tile: null, error: String(err) }));
};
