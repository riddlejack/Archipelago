// THE DRAFT'S PLOT: all that is known of a place once its tiles are in, in metres of its own frame. Every part of the draft
// (ground.ts, houses.ts, roads.ts, trees.ts, water.ts) works from this and hands back files and a piece of world.json.
import type { Laid } from './facts-lay';
import type { Seen } from './sat';
import type { WorldDoc } from '../load';
import { Frame, merc } from './frame';
import { read, type Props } from './mvt';
import { ask } from '../ask';
import { sources } from '../sources';
import { PMTiles } from './pmtiles';

export type Rgb = [number, number, number];

/** What a place has in common with its neighbours: photocopy/kits.py makes it, docs/photocopy/KITS.md says what is in it. */
export interface Kit {
  /** cloud, damp and the height of the clouds' base on a fair day of its month (photocopy/kitsky.py) */ sky?: { rh: number; low: number; mid: number; high: number; base: number };
  kit: number; id: string; at: [number, number]; cc: string; rc: string; kind: string; month: number; /** the land's, as the ecoregions count them; 8 is temperate grassland */ biome: number; /** metres above the sea where the last trees stand; below it all where none grow */ line?: number; place: Record<string, string>;
  doc: Pick<WorldDoc, 'facing' | 'materials' | 'plants' | 'floor' | 'life' | 'roads' | 'traffic' | 'folk' | 'column'> & { flora?: unknown };
  /** what its traffic is like away from the city it stands for (`_drive` in photocopy/kits.py) */ beyond?: Partial<NonNullable<WorldDoc['traffic']>>;
  paving: { laid: (string | null)[]; skins: { steep: number; list: unknown[] }; runs: { row: number[]; share: number }[]; carriage: number[][] };
  sections: Record<string, { w: number; x?: [number, number, string, -1 | 0 | 1][] }>;
  trees: { library: unknown[]; kinds: { kind: number; where: 'wood' | 'street' | 'garden' | 'scrub' | 'shore'; share: number; h: [number, number]; r: number; colour: Rgb }[] };
  rock: unknown;
  houses: KitHouse[]; /** houses that somebody named for one place, out of this kit or another (facts-put.ts) */ lent?: KitHouse[];
  shops: { n?: string | null; k: number; c: string }[];
  /** the colours walls were seen to have hereabouts (square roots of what they send back), how common each is, and how much that weighs against the kit's own; the browser puts it in */
  hues?: { pot: [string, number][]; weight: number; wide: boolean; /** seen on so many houses */ of: number };
  ground: { colour: Record<string, Rgb> };
  receipt: WorldDoc['receipt']; credits: WorldDoc['credits'];
}
export interface KitHouse {
  /** a building's record, `stride` numbers: see photocopy/buildings.py */
  facts: number[]; family: string; use: string; h: number; area: number; wide: number; deep: number; floors: number;
  roof: 'flat' | 'gabled' | 'hipped' | 'mansard'; pitch: number; eaves: number; thick: number; upstand: number; bay: number; first: number; storey: number; crown: number;
  row: boolean; where: 'centre' | 'street' | 'edge' | 'country'; share: number;
  front: number[]; side: number[]; back: number[]; items: number[][];
}

/** One thing of the map. Points and lines are x, z, x, z…; an area is its outer ring first and then the holes in it, the outer one wound so that +x turns to +z. */
export interface Shape { layer: string; kind: 1 | 2 | 3; p: Float64Array[]; props: Props; id: string; /** cut off by the edge of what was fetched */ cut?: boolean }

/** A square of heights: metres over the ground of the spot, the Earth's curve taken off, row after row from the northwest. */
export interface Land { half: number; cell: number; n: number; h: Float32Array }

/** What a part hands back: files by name, and what it says in world.json. */
export type Files = Record<string, ArrayBuffer | ArrayBufferView<ArrayBuffer> | Blob>;
export interface Part { files: Files; doc: Partial<WorldDoc> }

/** Half-widths and cells of the four squares, as `photocopy make` has them. */
export const RINGS = [{ half: 512, n: 1024 }, { half: 4096, n: 1024 }, { half: 32768, n: 2048 }, { half: 131072, n: 1024 }] as const;

/** The door of a garage: the middle of its foot, the way out of it, half its width; and how much of the wall is the garage's, to either side of that. */
export interface Garage { x: number; z: number; nx: number; nz: number; half: number; a: number; b: number; /** how far along the wall from its middle the front door is, and how much farther back than the garage */ door?: number; back?: number; /** no garage, but the end of a lane that comes over the pavement to the street */ lane?: true; /** where people walk as much as cars go, and slabs run on into it */ paved?: boolean; /** a porch over its front door (1), or all along that wall (2): how deep it is, PORCHED in yards.ts */ porch?: 1 | 2; /** the walls that look on the street, out of which the way is to the right */ front?: { x: number; z: number; dx: number; dz: number; L: number }[] }
/** Whose garage it is: a house by its number on the map. */
export type Yards = Record<string, Garage>;
export type Living = 'city' | 'suburb' | 'country';
/** Water of the near square, on its cells. `level` counts only where `wet` does. */
export interface Shore { banks: Float64Array[]; wet: Uint8Array; level: Float32Array; firm: Uint8Array | null; walls: Quay[]; /** the banks of rivers that are but lines on the map */ brooks?: Float64Array[]; /** where boats lie, and how long they are */ moored?: [number, number, number][]; /** houses that float there (arks.ts) */ arks?: { x: number; z: number; u: number; v: number; far: number; wide: number; level: number }[]; /** what of the ground is a pier or a mole that stands in the water */ piers?: Uint8Array }
/** A wall along the water: points of the bank, the way inland at each, the water's level and the ground's behind it. */
export interface Quay { p: [number, number][]; n: [number, number][]; low: number[]; top: number[]; /** how much higher the pavement behind it lies than the ground */ up?: number[]; /** and how far behind it that begins; 0 where it doesn't */ to?: number[] }

export interface Plot {
  /** what a photo shows of it (facts-put.ts) */ facts?: Laid;
  frame: Frame;
  kit: Kit;
  /** how people live on the spot: between walls, on lawns, or far apart */
  living: Living;
  /** an old town with a face of its own (photocopy/oldtowns.py): its houses stand on the street, no garden before them */
  old: boolean;
  /** the garages of a suburb; nothing where a house's own kit says whether it has one */
  yards: Yards | null;
  /** the map knows this town's shops (places.ts): a house without one has none */ known?: boolean;
  /** the quiet streets, by their seeds, that the map has a pavement beside */ walked?: Set<number>;
  seed: number;
  /** the satellite's picture of the middle square */ seen?: Seen | null;
  /** one a ring, all round the spot */
  lands: Land[];
  /** the water of the near square: its banks, which cells lie under it and how high it stands there; and where the ground behind a quay is firm */
  shore: Shore | null;
  /** the middle square's cells that are paved behind a river's wall */
  quayed?: Uint8Array;
  /** metres of the sea's level in this frame, at the spot */
  sea: number;
  /** how high the road of a great bridge lies at a spot of it (made.ts) */
  roadway?: ((x: number, z: number) => number | null) | null;
  /** the open land here is vineyards: what the coarse cover calls scrub or crops past the near map is more of them (vineyards.ts) */
  wine?: boolean;
  /** by layer: building, building_part, segment, water, land, land_use, land_cover, infrastructure, place */
  map: Record<string, Shape[]>;
  /** how far out the houses, and how far out the streets, are fetched in full */
  reach: number;
  /** where the sun stands when the draft is opened, in degrees; nothing before that is settled */
  sun: { alt: number; az: number } | null;
  /** height of the ground: from the finest square that has the spot */
  ground(x: number, z: number): number;
}

/** Height out of the finest square, by the four points round the spot. */
export function overland(lands: Land[]): Plot['ground'] {
  return (x, z) => {
    for (const l of lands) {
      if (Math.max(Math.abs(x), Math.abs(z)) > l.half - l.cell) continue;
      const u = (x + l.half) / l.cell - 0.5, v = (z + l.half) / l.cell - 0.5, i = Math.max(0, Math.min(l.n - 2, Math.floor(u))), j = Math.max(0, Math.min(l.n - 2, Math.floor(v))), s = u - i, t = v - j, o = j * l.n + i;
      return (l.h[o] * (1 - s) + l.h[o + 1] * s) * (1 - t) + (l.h[o + l.n] * (1 - s) + l.h[o + l.n + 1] * s) * t;
    }
    return 0;
  };
}

/** A number from 0 to 1 that is always the same for the same words or numbers. */
export function dice(...of: (string | number)[]): number {
  let h = 2166136261;
  for (const w of of) { const s = String(w); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ 31, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Twice the area inside a ring, more than zero where +x turns to +z. */
export function turn(p: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return a;
}
/** Whether a spot lies in an area (its holes left out). */
export function within(rings: ArrayLike<number>[], x: number, z: number): boolean {
  let yes = false;
  for (const p of rings) for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) {
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) yes = !yes;
  }
  return yes;
}

const OVERTURE = 'https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/';
/** The newest release of the map; the one this was written with if the list can't be had. */
let newest: Promise<string> | null = null;
export function release(): Promise<string> {
  return (newest ??= sources().then((s) => s.release ?? ask(`${OVERTURE.replace(/tiles\/$/, '')}?list-type=2&delimiter=/&prefix=tiles/`, (r) => r.text())
    .then((t) => [...t.matchAll(/<Prefix>tiles\/(\d{4}-\d\d-\d\d\.\d+)\/<\/Prefix>/g)].map((m) => m[1]).sort().pop() ?? '2026-12-16.0')).catch(() => '2026-12-16.0'));
}
/** Takes over which release somebody else has found to be the newest: the whole answer comes from Oregon, and everything of the map waits for it. */
export const heardOf = (r: string): void => { newest ??= Promise.resolve(r); };

const open = new Map<string, PMTiles>();
export const pm = (url: string): PMTiles => open.get(url) ?? (open.set(url, new PMTiles(url)), open.get(url)!);

/** The six files of the map a draft reads. */
const THEMES = ['buildings', 'transportation', 'base', 'places', 'divisions', 'addresses'];
/** What a survey asks first of all, one question after another over the whole line: which release there is, and how each file begins. It is the same for every
 *  place; with a spot, where its tiles lie in the files as well. A few hundred kilobytes. */
export async function ready(frame?: Frame): Promise<void> {
  const from = `${OVERTURE}${await release()}/`;
  await Promise.all(THEMES.map(async (theme) => {
    const file = pm(`${from}${theme}.pmtiles`), [, max] = await file.zooms();
    if (!frame) return;
    const [u, v] = merc(frame.lat, frame.lon);
    await file.weigh([14, 13, 12].filter((z) => z <= max).map((z) => [z, Math.floor(u * 2 ** z), Math.floor(v * 2 ** z)]));
  }));
}

/** Everything of some layers of one theme within `half` metres of the spot. Of several zooms that would do, the one with the fewest bytes to fetch is taken. `later`: what
 *  else is asked for comes first. `keep`: what lies past so many metres need not be handed over, though some of it may be. */
export async function survey(frame: Frame, theme: string, layers: string[], half: number, zoom: number | number[], later: boolean | Promise<void> = false, keep = 0): Promise<Shape[]> {
  const file = pm(`${OVERTURE}${await release()}/${theme}.pmtiles`), want = new Set(layers), [, max] = await file.zooms();
  const round = (r: number): [number, number, number, number] => {
    let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const [u, v] = merc(...frame.spot(x * r, y * r)); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    return [u0, v0, u1, v1];
  };
  const [u0, v0, u1, v1] = round(half);
  const cover = (z: number): [number, number, number][] => {
    const n = 2 ** z, out: [number, number, number][] = [];
    for (let y = Math.floor(v0 * n); y <= Math.floor(v1 * n); y++) for (let x = Math.floor(u0 * n); x <= Math.floor(u1 * n); x++) out.push([z, x, y]);
    return out;
  };
  const wrap = ([z, x, y]: [number, number, number]): [number, number, number] => [z, ((x % 2 ** z) + 2 ** z) % 2 ** z, y], ways = [zoom].flat().map((z) => cover(Math.min(z, max)));
  const sizes = ways.length > 1 ? await Promise.all(ways.map((l) => file.weigh(l.map(wrap)))) : [0], tiles = ways[sizes.indexOf(Math.min(...sizes))], z = tiles[0][0];
  await later;
  // (a hand's breadth more than that: the sides of such a square are not quite straight on the map)
  const kept = keep ? round(keep * 1.01 + 10) : null, n = 2 ** z;
  const jobs = tiles.map((t) => file.tile(...wrap(t), !!later).then((b) => (b ? { x: t[1], y: t[2], got: read(b, want, kept ? [kept[0] * n - t[1], kept[1] * n - t[2], kept[2] * n - t[1], kept[3] * n - t[2]] : undefined) } : null)));
  const pieces = new Map<string, { whole: Shape | null; parts: Shape[]; runs: Run[] }>();
  let bare = 0;
  for (const t of await Promise.all(jobs)) {
    if (!t) continue;
    const place = placer(frame, z, t.x, t.y);
    for (const [layer, { extent, features }] of Object.entries(t.got)) for (const f of features) {
      const id = `${layer}/${String(f.props.id ?? `${t.x}/${t.y}/${bare++}`)}`;
      if (!f.kind) continue;
      let had = pieces.get(id);
      if (had?.whole) continue;
      let out = false;
      for (const p of f.parts) for (const c of p) if (c < 0 || c > extent) { out = true; break; }
      const s: Shape = { layer, kind: f.kind, props: f.props, id, p: [] };
      if (f.kind === 1) {
        if (out) continue; // (the neighbour has it)
        s.p = f.parts.map((p) => place(p, extent));
      } else if (f.kind === 2) {
        for (const p of f.parts) for (const q of out ? clip(p, extent) : [p]) if (q.length >= 4) s.p.push(place(q, extent));
        if (!s.p.length) continue;
        if (out) s.cut = true;
      } else {
        s.p = f.parts.filter((p) => p.length >= 6).map((p) => place(p, extent));
        if (!s.p.length) continue;
        if (out) s.cut = true;
      }
      if (!had) pieces.set(id, (had = { whole: null, parts: [], runs: [] }));
      // an area that lies whole within one tile's margin is taken from there; a line's halves meet at the tiles' edge
      const past = extent * 0.0155;
      if (f.kind === 3 && out && f.parts.every((p) => p.every((c) => c > -past && c < extent + past))) out = false;
      if (!out) had.whole = s; else had.parts.push(s);
      if (out && /^building/.test(layer)) for (const p of f.parts) for (const r of inTile(p, extent)) had.runs.push({ p: place(r.p, extent), ring: r.ring });
    }
  }
  const all: Shape[] = [];
  for (const { whole, parts, runs } of pieces.values()) {
    if (whole) { delete whole.cut; all.push(...areas(whole)); } else if (parts[0].kind === 2) all.push(join(parts)); else if (parts.length > 1 && runs.length) all.push(...areas({ ...parts[0], p: glued(runs) })); else for (const s of parts) all.push(...areas(s));
  }
  return all;
}

/** From a tile's own numbers to metres. */
function placer(frame: Frame, z: number, tx: number, ty: number): (p: number[], extent: number) => Float64Array {
  const n = 2 ** z, D = Math.PI / 180, big = n < 2048;
  const lat = (v: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) / D;
  // over a tile this small a place is all but straight in the tile's numbers: found at nine points and joined by parabolas
  const at = [0, 0.5, 1].map((b) => [0, 0.5, 1].map((a) => frame.plan(lat(ty + b), ((tx + a) / n) * 360 - 180)));
  const q = (a: number, b: number, c: number, t: number) => a * (1 - t) * (1 - 2 * t) + 4 * b * t * (1 - t) + c * t * (2 * t - 1);
  return (p, extent) => {
    const out = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 2) {
      const s = p[i] / extent, t = p[i + 1] / extent;
      if (big) { const r = frame.plan(lat(ty + t), ((tx + s) / n) * 360 - 180); out[i] = r[0]; out[i + 1] = r[1]; continue; }
      for (const k of [0, 1]) out[i + k] = q(q(at[0][0][k], at[0][1][k], at[0][2][k], s), q(at[1][0][k], at[1][1][k], at[1][2][k], s), q(at[2][0][k], at[2][1][k], at[2][2][k], s), t);
    }
    return out;
  };
}

/** A line's pieces inside the tile itself, without its margin. */
function clip(p: number[], E: number): number[][] {
  const out: number[][] = [];
  let run: number[] | null = null;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const [ax, ay, bx, by] = [p[i], p[i + 1], p[i + 2], p[i + 3]], dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1, ok = true;
    for (const [d, q] of [[-dx, ax], [dx, E - ax], [-dy, ay], [dy, E - ay]]) {
      if (d === 0) { if (q < 0) ok = false; } else { const t = q / d; if (d < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); }
    }
    if (!ok || t0 > t1) { run = null; continue; }
    if (!run || t0 > 0) out.push((run = [ax + dx * t0, ay + dy * t0]));
    run.push(ax + dx * t1, ay + dy * t1);
    if (t1 < 1) run = null;
  }
  return out;
}

/** A stretch of a building's outline inside one tile, or a whole ring that never leaves it. */
interface Run { p: Float64Array; ring: boolean }

/** What of a building's ring lies inside the tile itself, without its margin, and without what runs along the tile's edge: that is where it was cut and no wall. */
export function inTile(p: number[], E: number): { p: number[]; ring: boolean }[] {
  let q = p;
  for (const [k, at, sign] of [[0, 0, 1], [0, E, -1], [1, 0, 1], [1, E, -1]]) {
    const out: number[] = [], n = q.length;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, a = (q[i + k] - at) * sign, b = (q[j + k] - at) * sign;
      if (a >= 0) out.push(q[i], q[i + 1]);
      if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const t = a / (a - b), c = [q[i] + (q[j] - q[i]) * t, q[i + 1] + (q[j + 1] - q[i + 1]) * t]; c[k] = at; out.push(c[0], c[1]); }
    }
    q = out;
  }
  const n = q.length / 2, on = (i: number): boolean => { const a = 2 * (i % n), b = 2 * ((i + 1) % n); return [0, 1].some((k) => (q[a + k] === 0 && q[b + k] === 0) || (q[a + k] === E && q[b + k] === E)); };
  if (n < 3) return [];
  const first = Array.from({ length: n }, (_, i) => i).find(on);
  if (first === undefined) return [{ p: q, ring: true }];
  const runs: number[][] = [];
  let run: number[] | null = null;
  for (let i = first + 1; i <= first + n; i++) { // (from the end of a cut round to it again)
    if (on(i)) { run = null; continue; }
    if (!run) runs.push((run = [q[2 * (i % n)], q[2 * (i % n) + 1]]));
    run.push(q[2 * ((i + 1) % n)], q[2 * ((i + 1) % n) + 1]);
  }
  return runs.map((r) => ({ p: r, ring: false }));
}

/** A building that reaches over the edge of a tile came as two that overlapped, each with a roof and a door of its own. Its rings are put together where the tiles meet: every stretch goes on
 *  with the one that begins nearest to its end. The outer ring first. */
export function glued(runs: Run[]): Float64Array[] {
  const rings = runs.filter((r) => r.ring).map((r) => r.p), left = runs.filter((r) => !r.ring).map((r) => [...r.p]);
  while (left.length) {
    const ring = left.shift()!;
    for (;;) {
      const x = ring[ring.length - 2], z = ring[ring.length - 1];
      let best = -1, d = Math.hypot(ring[0] - x, ring[1] - z);
      left.forEach((r, i) => { const e = Math.hypot(r[0] - x, r[1] - z); if (e < d) { d = e; best = i; } });
      if (best < 0) break;
      const next = left.splice(best, 1)[0];
      ring.push(...(d < 0.6 ? next.slice(2) : next));
    }
    const n = ring.length;
    if (n > 6 && Math.hypot(ring[0] - ring[n - 2], ring[1] - ring[n - 1]) < 0.6) ring.length = n - 2;
    if (ring.length >= 6) rings.push(Float64Array.from(ring));
  }
  return rings.sort((a, b) => Math.abs(turn(b)) - Math.abs(turn(a)));
}

/** The pieces of one line from several tiles, put end to end again where they meet. */
function join(parts: Shape[]): Shape {
  const runs = parts.flatMap((s) => s.p.map((p) => [...p])), near = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by) < 1.2;
  for (let go = true; go;) {
    go = false;
    for (let i = 0; i < runs.length && !go; i++) for (let j = 0; j < runs.length && !go; j++) {
      const a = runs[i], b = runs[j];
      if (i !== j && near(a[a.length - 2], a[a.length - 1], b[0], b[1])) { a.push(...b.slice(2)); runs.splice(j, 1); go = true; }
    }
  }
  return { ...parts[0], p: runs.map((r) => Float64Array.from(r)) };
}

/** One shape an outer ring, its holes with it. */
function areas(s: Shape): Shape[] {
  if (s.kind !== 3) return [s];
  const out: Shape[] = [];
  let first = 0;
  for (const p of s.p) {
    const a = turn(p);
    if (!first) first = Math.sign(a) || 1;
    if (Math.sign(a) === first || !out.length) out.push({ ...s, p: [p] }); else out[out.length - 1].p.push(p);
  }
  for (const q of out) q.p.forEach((p, i) => { if (turn(p) > 0 !== (i === 0)) back(p); });
  return out;
}
/** The same ring the other way about. */
export function back(p: Float64Array): void {
  for (let i = 0, j = p.length - 2; i < j; i += 2, j -= 2) { const x = p[i], z = p[i + 1]; p[i] = p[j]; p[i + 1] = p[j + 1]; p[j] = x; p[j + 1] = z; }
}

/** What a road is, from the map's own words. */
export function roadClass(s: Shape): string { return String(s.props.class ?? s.props.subtype ?? 'unknown'); }

/** The map's words that come as text inside text. */
export function told<T>(props: Props, name: string): T | null {
  const v = props[name];
  if (typeof v !== 'string') return (v as T) ?? null;
  try { return JSON.parse(v) as T; } catch { return null; }
}

/** Where the wires have long gone under the streets of a town, however many still hang in its villages. */
const BURIED = /^(FR|GB|IE|IT|ES|PT|DE|AT|CH|BE|LU|DK|NO|SE|FI|PL|CZ|SK|HU|SI|HR|EE|LV|LT|MC|SG|HK|MO|IL)$/;
/** Where they went from the suburbs as well: no wooden pole stands in Munich's. */
const SUNK = /^(DE|NL|DK|CH|AT|LU|SE|MC|SG|HK|MO)$/;
/** And where at least the old towns that people travel to see are rid of them. */
const SHOWN = /^(VN|CN|JP|KR|TW|MX|CO|EC|CU|PA|DO|PR|BR|HR|ME|MY|CA|UZ)$/;
/** The share of streets with wires over them. */
export const wiresOf = (plot: Plot): number => ((plot.living === 'city' && BURIED.test(plot.kit.cc)) || (plot.living === 'suburb' && SUNK.test(plot.kit.cc)) || (plot.old && SHOWN.test(plot.kit.cc)) ? 0 : (plot.kit.doc.roads as { wires?: number } | undefined)?.wires ?? 0);

/** Something the draft can do without, if it has not come by now. */
export const byNow = <T,>(p: Promise<T[]>): Promise<T[]> => Promise.race([p, new Promise<T[]>((f) => setTimeout(f, 1200, []))]);

/** Balconies as wide as the front on every floor, one over another: how deep, and whether they are cast iron on posts that stand at the kerb, or masonry; and how
 *  many of a hundred such fronts have them. The rest have a slab over the shop, or nothing. */
export const GALLERIES: Record<string, [number, boolean, number]> = { 'creole townhouse': [1.9, true, 0.6], 'khmer row house': [1.5, false, 0.17] };
