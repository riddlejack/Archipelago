// WHAT IS KNOWN OF A GREAT BUILDING before anybody draws it: its outline and the pieces the map has of it, the words people gave it, what the world's
// open catalogue of things says of its age and manner, what stands round it. The whole generator (index.ts) works from this record alone, so that a rough
// copy, a finished place and the test bench all build the same thing.
import type { Rising } from './skyline';
import { turn, within, type Shape } from '../plot';

export type Ring = number[];
/** A piece of it as the map tells it: metres over the ground at the foot. */
export interface Piece { rings: Ring[]; low: number; high: number; /** of that, the roof's own height */ rise: number; roof: string; colour?: string; roofColour?: string; stuff?: string; roofStuff?: string }
/** What the catalogue holds (Wikidata, CC0): `kind` in its own words, manners in the order it has them, metres, the year it was begun. */
export interface Known { kind: string; name?: string; styles: string[]; year?: number; height?: number; /** read out of its article or the catalogue by facts.ts, each only if it was really found: how many towers, spires, domes, minarets it has; metres to its highest tip, to the vault or roof of the nave, across the dome, outer length and width; bays of the nave, aisles, storeys; its materials in plain words (`brick`, `red sandstone`, `white marble`, `limestone`, `slate`, `copper`); colors measured off its photograph */ towers?: number; spires?: number; domes?: number; minarets?: number; top?: number; nave?: number; dome?: number; length?: number; width?: number; bays?: number; aisles?: number; storeys?: number; stuff?: string; wall?: string; roof?: string; /** words that say how it is built: `twin towers`, `crossing tower`, `campanile`, `flat roof`, `hall church`, `rose window`, `portico`, `rebuilt 1950`; from its photograph `pointed spires`, `flat-topped towers`, `domed towers` ... */ says?: string[]; /** its tower as measured against the sky of its photograph */ rises?: Rising }
export interface Site {
  id: string; name: string; lat: number; lon: number; cc: string;
  /** the map's words: cathedral, church, mosque, lighthouse, palace ... or '' */ kind: string;
  /** outer ring first, +x turning to +z, metres east and south of `at` */ rings: Ring[]; pieces: Piece[];
  /** metres to the eave or the top, as the map tells it; 0 if it doesn't */ height: number; floors: number; roof: string; rise: number;
  colour?: string; roofColour?: string; stuff?: string; roofStuff?: string;
  known?: Known;
  /** the walls of its neighbours within 40 m: outline, height */ round: { p: Ring; h: number }[];
  /** streets and squares near by: a line or an area, how much of a place it is (3 a square, 2 a street, 1 a path) */ ways: { p: Ring; w: number; area?: boolean }[];
  /** the ground at a spot over that at the middle; level if unknown */ ground?: (x: number, z: number) => number;
  /** the nearest open water: whether it stands in it, the way there, metres (lights.ts) */ sea?: { wet: boolean; x: number; z: number; d: number };
  /** the map has but a dot of it, and the outline is made up */ point?: boolean;
}

const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; }, str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
export const middle = (p: ArrayLike<number>): [number, number] => {
  let a = 0, x = 0, z = 0;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const c = p[j] * p[i + 1] - p[i] * p[j + 1]; a += c; x += (p[j] + p[i]) * c; z += (p[j + 1] + p[i + 1]) * c; }
  return Math.abs(a) < 1e-6 ? [p[0], p[1]] : [x / (3 * a), z / (3 * a)];
};
const reach = (p: ArrayLike<number>, x: number, z: number): number => { let r = 0; for (let i = 0; i < p.length; i += 2) r = Math.max(r, Math.hypot(p[i] - x, p[i + 1] - z)); return r; };
const near = (p: ArrayLike<number>, x: number, z: number): number => {
  let d = Infinity;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const ax = p[j], az = p[j + 1], dx = p[i] - ax, dz = p[i + 1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); }
  return d;
};
export const highOf = (s: Shape): number => num(s.props.height) || num(s.props.num_floors) * 3.4;

/** One outline of the map as a site. `map` holds building, building_part and segment round it, in metres of one frame. */
export function siteOf(s: Shape, map: Record<string, Shape[]>, spot: (x: number, z: number) => [number, number], cc: string, known?: Known): Site {
  const [cx, cz] = middle(s.p[0]), R = reach(s.p[0], cx, cz), here = (p: ArrayLike<number>): Ring => { const o = Array.from(p, (v, i) => v - (i % 2 ? cz : cx)); if (o.length > 4 && o[0] === o[o.length - 2] && o[1] === o[o.length - 1]) o.length -= 2; return o; }, P = s.props;
  const mine = (q: Shape): boolean => { const [x, z] = middle(q.p[0]); if (Math.hypot(x - cx, z - cz) > R + 2) return false; if (within([s.p[0]], x, z)) return true; let n = 0; for (let i = 0; i < q.p[0].length; i += 2) if (within([s.p[0]], q.p[0][i], q.p[0][i + 1]) || near(s.p[0], q.p[0][i], q.p[0][i + 1]) < 0.4) n++; return n > 0.35 * q.p[0].length; };
  const pieces = (map.building_part ?? []).filter((q) => q.kind === 3 && q.p[0]?.length >= 6 && q.props.is_underground !== true && mine(q)).map((q): Piece => ({
    rings: q.p.map(here), low: num(q.props.min_height) || num(q.props.min_floor) * 3.4, high: highOf(q), rise: num(q.props.roof_height), roof: str(q.props.roof_shape) ?? '', colour: str(q.props.facade_color), roofColour: aged(str(q.props.roof_color)), stuff: str(q.props.facade_material), roofStuff: str(q.props.roof_material) }));
  const round = (map.building ?? []).filter((q) => q !== s && q.kind === 3 && q.p[0]?.length >= 6 && Math.abs(turn(q.p[0])) > 16).filter((q) => { const [x, z] = middle(q.p[0]); return Math.hypot(x - cx, z - cz) < R + 90 && Array.from({ length: q.p[0].length / 2 }, (_, i) => near(s.p[0], q.p[0][i * 2], q.p[0][i * 2 + 1])).some((d) => d < 40); }).map((q) => ({ p: here(q.p[0]), h: highOf(q) || 8 }));
  const ways: Site['ways'] = [];
  for (const q of map.segment ?? []) if (q.kind === 2 && q.p[0] && (q.props.subtype ?? 'road') === 'road') {
    const c = String(q.props.class), w = /pedestrian/.test(c) ? 3 : /footway|path|steps|cycleway|track|service/.test(c) ? 1 : 2;
    for (const p of q.p) if (Array.from({ length: p.length / 2 }, (_, i) => Math.hypot(p[i * 2] - cx, p[i * 2 + 1] - cz)).some((d) => d < R + 60)) ways.push({ p: here(p), w });
  }
  for (const q of map.land_use ?? []) if (q.kind === 3 && /plaza|pedestrian/.test(String(q.props.class)) && near(q.p[0], cx, cz) < R + 40) ways.push({ p: here(q.p[0]), w: 3, area: true });
  const [lat, lon] = spot(cx, cz), kind = String(P.class ?? P.subtype ?? '');
  return { id: String(P.id ?? s.id), name: str(P['@name']) ?? known?.name ?? '', lat, lon, cc, kind, rings: s.p.map(here), pieces, height: num(P.height), floors: num(P.num_floors), roof: str(P.roof_shape) ?? '', rise: num(P.roof_height),
    colour: str(P.facade_color), roofColour: aged(str(P.roof_color)), stuff: str(P.facade_material), roofStuff: str(P.roof_material), known, round, ways };
}

/** The map says "green" and means copper that has stood in the rain: a pure green or blue is drawn toward verdigris. */
function aged(c?: string): string | undefined {
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return c; const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), most = Math.max(...v); if (v[0] === most || most - Math.min(...v) < most * 0.5) return c;
  return `#${v.map((x, i) => Math.round(x * 0.25 + [143, 167, 156][i] * 0.75).toString(16).padStart(2, '0')).join('')}`;
}

/** The outline a spot of the catalogue means: the one it lies in, or the likeliest near by. */
export function outlineAt(all: Shape[], x: number, z: number, name = '', least = 30): Shape | undefined {
  const words = (t?: string | null): Set<string> => new Set((t ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3)), mine = words(name);
  let best: Shape | undefined, most = -Infinity;
  for (const s of all) {
    if (s.kind !== 3 || !s.p[0] || s.p[0].length < 6) continue;
    const a = Math.abs(turn(s.p[0])) / 2; if (a < least) continue;
    const d = within([s.p[0]], x, z) ? 0 : near(s.p[0], x, z); if (d > 60) continue;
    const kind = /cathedral|church|chapel|mosque|temple|synagogue|shrine|monastery|religious|palace|castle|lighthouse|train_station|museum|government|civic|opera|theat|tower/.test(`${s.props.class} ${s.props.subtype}`), own = [...words(Object.entries(s.props).filter(([k]) => k === '@name' || k === 'names').map(([, v]) => String(v)).join(' '))].filter((w) => mine.has(w)).length;
    const score = -d * 0.09 + (d === 0 ? 1.5 : 0) + (kind ? 2 : 0) + Math.min(own, 2) * 1.5 + Math.min(1, Math.log10(a / 100));
    if (score > most) { most = score; best = s; }
  }
  return most > 0 ? best : undefined;
}
