// Which stones a street is laid with. The map's tiles fold hewn setts, cobbles and concrete pavers into "paving_stones" and stones as they were found into
// "unknown" (with wood, metal and rock); a small table of OpenStreetMap's own words, counted in squares of a fiftieth of a degree, says where round ones are
// at home (viewer/tools/laid.py bakes it: photocopy/sources/laid.py knows it street by street for a finished place).
import type { Frame } from './frame';
import type { Shape } from './plot';

const CELL = 0.02;
interface Stones { /** as they were found */ found: number; /** "cobblestone", where that means the same */ round: number; hewn: number }
let table: Promise<Map<number, Stones>> | null = null;
const read = (): Promise<Map<number, Stones>> => (table ??= import('./laid-table').then(({ default: text }) => {
  const b = Uint8Array.from(atob(text), (c) => c.charCodeAt(0)), n = new DataView(b.buffer).getUint32(0, true), out = new Map<number, Stones>(), many = (v: number): number => 2 ** v - 1;
  for (let i = 0, o = 4 + 2 * n, key = 0; i < n; i++) {
    for (let by = 1; ; by *= 128) { const c = b[o++]; key += (c & 127) * by; if (c < 128) break; }
    out.set(key, { found: many(b[4 + i] >> 4), round: many(b[4 + i] & 15), hewn: many(b[4 + n + i]) });
  }
  return out;
}));

/** How many streets there are of each round a spot: in the four squares nearest to it, for a street begins in one and ends in the next. */
function counted(t: Map<number, Stones>, lat: number, lon: number): Stones {
  const all = { found: 0, round: 0, hewn: 0 };
  for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) {
    const c = t.get(Math.floor((lat + 90) / CELL + u) * 18000 + ((Math.floor((lon + 180) / CELL + v) + 18000) % 18000));
    if (c) { all.found += c.found; all.round += c.round; all.hewn += c.hewn; }
  }
  return all;
}
const ROUND = '"unhewn_cobblestone"', WALKED = /^(tertiary|secondary|residential|living_street|unclassified|service|pedestrian|footway|steps)$/;

/** Give the streets the word OpenStreetMap has for their stones, where that can be told. */
export async function worded(frame: Frame, streets: Shape[]): Promise<Shape[]> {
  const t = await read().catch((e) => { console.warn('draft: no table of stones', e); return null; });
  if (t) for (const s of streets) {
    const said = s.props.road_surface;
    if (typeof said !== 'string' || !/"(unknown|paving_stones)"/.test(said) || !WALKED.test(String(s.props.class)) || !s.p[0]?.length) continue;
    const p = s.p[0], m = (p.length >> 2) * 2, { found, round, hewn } = counted(t, ...frame.spot(p[m], p[m + 1]));
    s.props.road_surface = said.replace(/"unknown"/g, found ? ROUND : '"unknown"').replace(/"paving_stones"/g, round > hewn ? ROUND : '"paving_stones"');
  }
  return streets;
}
