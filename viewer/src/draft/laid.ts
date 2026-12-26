// Which stones a street is laid with. The map's tiles fold hewn setts, cobbles and concrete pavers into "paving_stones" and stones as they were found into
// "unknown" (with wood, metal and rock); a small table of OpenStreetMap's own words, counted in squares of a fiftieth of a degree, says where round ones are
// at home (viewer/tools/laid.py bakes it: photocopy/sources/laid.py knows it street by street for a finished place).
import type { Frame } from './frame';
import { bytes, json } from '../ask';
import { told, type Shape } from './plot';
import { Files, Line } from './roads-net';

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

/** The streets round a place whose stones OpenStreetMap names, each by its middle: set ones and round ones, in squares of two and a half degrees (viewer/tools/laid.py
 *  bakes them too: how many are set ones, then all, the set ones first, in 65536ths of the square to the north and to the east). */
const WIDE = 2.5;
let list: Promise<Set<string>> | null = null;
export async function middles(data: string, frame: Frame, far: number): Promise<[x: number, z: number, word: string][]> {
  const have = await (list ??= json<string[]>(`${data}tall/laid/index.json`).then((v) => new Set(v), () => new Set())), out: [number, number, string][] = [], some = new Set<string>();
  for (const u of [-far, far]) for (const v of [-far, far]) { const [lat, lon] = frame.spot(u, v); some.add(`${Math.floor((lat + 90) / WIDE)}_${Math.floor((((lon + 540) % 360)) / WIDE)}`); }
  await Promise.all([...some].filter((k) => have.has(k)).map(async (k) => {
    const [i, j] = k.split('_').map(Number), b = new Uint32Array(await bytes(`${data}tall/laid/${k}.bin`));
    for (let o = 1; o < b.length; o++) {
      const [x, z] = frame.plan(i * WIDE - 90 + (((b[o] >>> 16) + 0.5) / 65536) * WIDE, j * WIDE - 180 + (((b[o] & 65535) + 0.5) / 65536) * WIDE);
      if (Math.max(Math.abs(x), Math.abs(z)) < far) out.push([x, z, o <= b[0] ? 'sett' : 'unhewn_cobblestone']);
    }
  }));
  return out;
}

type Rule = { value?: string; between?: [number | null, number | null] | null };
const FOLDED = /^(paving_stones|unknown)$/;
/** The word of each middle goes to the street it lies on, or to that piece of it, and to what goes on under the same name. Whatever says "paving_stones" after that is flat slabs or blocks. */
export function matched(at: [x: number, z: number, word: string][], streets: Shape[]): void {
  const own = streets.flatMap((s) => { const said = told<Rule[]>(s.props, 'road_surface'); return said?.some((r) => FOLDED.test(r.value ?? '')) && WALKED.test(String(s.props.class)) && s.p.length ? [{ s, said, lines: s.p.map((p) => new Line(p)) }] : []; });
  const names = new Map<string, Map<string, number>>(), done = new Set<Shape>(), near = new Files<[(typeof own)[number], Line]>(24);
  for (const q of own) for (const l of q.lines) for (let i = 1; i < l.n; i++) near.put([q, l], Math.min(l.x[i - 1], l.x[i]) - 7, Math.min(l.z[i - 1], l.z[i]) - 7, Math.max(l.x[i - 1], l.x[i]) + 7, Math.max(l.z[i - 1], l.z[i]) + 7);
  for (const [x, z, word] of at) {
    let best = 7, to: { q: (typeof own)[number]; t: number | null } | null = null; // (a middle is told to four metres)
    for (const [q, l] of near.at(x, z)) { const n = l.near(x, z); if (n.d < best) { best = n.d; to = { q, t: q.lines.length > 1 ? null : n.s / l.length }; } }
    if (!to) continue;
    const { q: { s, said, lines }, t } = to;
    for (const r of said) if (FOLDED.test(r.value ?? '') && (t === null || !r.between || ((r.between[0] ?? 0) <= t && (r.between[1] ?? 1) >= t))) r.value = word;
    done.add(s);
    const name = s.props['@name'];
    if (typeof name === 'string') { const m = names.get(name) ?? new Map<string, number>(); m.set(word, (m.get(word) ?? 0) + lines.reduce((a, l) => a + l.length, 0)); names.set(name, m); }
  }
  for (const { s, said } of own) {
    const word = done.has(s) ? undefined : [...(names.get(String(s.props['@name'])) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (word) for (const r of said) if (FOLDED.test(r.value ?? '')) r.value = word;
    s.props.road_surface = JSON.stringify(said);
  }
}

/** Give the streets the word OpenStreetMap has for their stones, where that can be told. */
export async function worded(frame: Frame, streets: Shape[], data: string, far: number): Promise<Shape[]> {
  const at = await middles(data, frame, far).catch((e) => { console.warn('draft: no list of stones', e); return []; });
  if (at.length) { matched(at, streets); return streets; }
  const t = await read().catch((e) => { console.warn('draft: no table of stones', e); return null; });
  if (t) for (const s of streets) {
    const said = s.props.road_surface;
    if (typeof said !== 'string' || !/"(unknown|paving_stones)"/.test(said) || !WALKED.test(String(s.props.class)) || !s.p[0]?.length) continue;
    const p = s.p[0], m = (p.length >> 2) * 2, { found, round, hewn } = counted(t, ...frame.spot(p[m], p[m + 1]));
    s.props.road_surface = said.replace(/"unknown"/g, found ? ROUND : '"unknown"').replace(/"paving_stones"/g, round > hewn ? ROUND : '"paving_stones"');
  }
  return streets;
}
