// THE FACTS OF A PLACE PUT INTO A DRAFT: what a photo shows (facts.ts, laid out by facts-lay.ts) takes the place of what the engine would have guessed, where the photo looks and as far as it
// tells. Without a file of facts nothing here does anything.
import { check } from './facts';
import { Kits, layOut, type HousePut, type Laid, type RoadPut, type Sight } from './facts-lay';
import type { Leaves } from './facts';
import type { Frame } from './frame';
import { within, type Kit, type KitHouse, type Plot, type Shape } from './plot';

type Pt = [number, number];
export { saw } from './facts-lay';
export const linear = (s: string): [number, number, number] => [1, 3, 5].map((i) => { const v = parseInt(s.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];

/** What a draft was told, for its papers: how many of each, and what of it could not be used. */
export interface Heard { houses: number; gone: number; added: number; streets: number; trees: number; things: number; unused: string[] }
/** Reads the facts, lays them out on the map of a draft and puts its houses right. Null if they are of another place; `unused` says what makes no sense or finds no place. */
export async function tell(raw: unknown, map: Plot['map'], frame: Frame, kit: Kit, rows: { id: string; at: [number, number]; cc: string }[], open: (id: string) => Promise<Kit>): Promise<{ laid: Laid | null; heard: Heard }> {
  const heard: Heard = { houses: 0, gone: 0, added: 0, streets: 0, trees: 0, things: 0, unused: [] };
  try {
    const { facts, said } = check(raw), off = Math.hypot(...frame.plan(facts.at.lat, facts.at.lon));
    heard.unused = said;
    if (off > 400) { said.push(`the camera stood ${Math.round(off)} m from here`); return { laid: null, heard }; }
    const kits = new Kits(kit, rows, frame, open), laid = await layOut(facts, map, frame, kits, kit.cc ?? '', said);
    if (laid.shift) for (const q of map.segment ?? []) q.p = q.p.map((l) => l.map((v, i) => v + laid.shift![i & 1]) as typeof l); // (all of them together, so that they still meet)
    await housesTold(laid, map, kit, kits, said);
    await treesTold(laid, kit, kits, said);
    laid.sight.walls = wallsOf(laid.sight, map.building ?? []);
    const { put } = laid;
    Object.assign(heard, { houses: laid.houses.filter((h) => !h.gone && !h.add).length, gone: laid.houses.filter((h) => h.gone).length, added: laid.houses.filter((h) => h.add).length, streets: laid.roads?.length ?? 0, trees: laid.trees?.length ?? 0, things: put.lamps.length + put.poles.length + put.signs.length + put.things.length + put.fences.length + put.solids.length + (laid.hedges?.length ?? 0) + (laid.bushes?.length ?? 0) });
    return { laid, heard };
  } catch (e) { heard.unused.push(e instanceof Error ? e.message : String(e)); console.warn('draft: no use of the facts', e); return { laid: null, heard }; }
}
/** How far one sees over the ground till a house stands in the way, for each degree of a photo's breadth. */
function wallsOf(s: Sight, houses: Shape[]): number[] {
  const n = Math.max(1, Math.round(2 * s.half)) + 1, out = new Array<number>(n).fill(1e4);
  for (const b of houses) {
    if (b.kind !== 3 || !b.p[0] || within(b.p, s.x, s.z)) continue;
    const p = b.p[0];
    let by = Infinity;
    for (let i = 0; i < p.length; i += 2) by = Math.min(by, Math.hypot(p[i] - s.x, p[i + 1] - s.z));
    if (by > s.reach + 40) continue;
    for (let k = 0; k < n; k++) {
      const a = ((s.yaw - s.half + k) * Math.PI) / 180, u = Math.sin(a), v = -Math.cos(a);
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { // (where the ray meets each of its walls)
        const ax = p[j] - s.x, az = p[j + 1] - s.z, dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], c = u * dz - v * dx;
        if (Math.abs(c) < 1e-9) continue;
        const t = (ax * dz - az * dx) / c, w = (ax * v - az * u) / c;
        if (t > 0 && w >= 0 && w <= 1 && t < out[k]) out[k] = t;
      }
    }
  }
  return out.map((v) => Math.round(v * 10) / 10);
}

// ------------------------------------------------------------------------------------------------ houses
/** What is said of one house, on its shape's props as `@told`: goes with it to whoever puts it up. */
export interface HouseTold { like?: number; wall?: number; roof?: number; colors?: [number, string][]; facts?: [number, number][]; house?: Partial<KitHouse>; /** its walls end there, whatever such houses do */ eaves?: number; rise?: number }
function which(all: Shape[], w: HousePut): Shape | null {
  const s = all.find((b) => b.id === w.id || String(b.props.id ?? '') === w.id);
  return s ?? (w.spot ? all.filter((b) => b.kind === 3 && within(b.p, ...w.spot!)).sort((a, b) => a.p[0].length - b.p[0].length)[0] ?? null : null);
}
const LAID = [56, 60, 62, 66, 68];
type Facing = Kit['doc']['facing'];
/** The facts of a house out of another kit, for this one. A surface goes by its number in its own kit's list: one that is not here is put at the end of it, so that no number of this kit's own changes. */
function relaid(ours: Facing, theirs: Facing, facts: readonly number[]): { facing: Facing; facts: number[] } {
  if (!theirs) return { facing: ours, facts: facts.map((v, i) => (LAID.includes(i) ? 0 : v)) };
  const list = [...(ours?.list ?? [])], first = (id: string): number => { let n = 1; for (const s of list) { if (s.id === id) return n; n += s.sizes.length; } return 0; };
  const here = (v: number): number => { let n = 1; const s = theirs.list.find((q) => { n += q.sizes.length; return v < n; }); if (v < 1 || !s) return 0; if (!first(s.id)) list.push(s); return first(s.id) + v - (n - s.sizes.length); };
  const out = facts.map((v, i) => (LAID.includes(i) ? here(v) : v));
  return { facing: { ...theirs, ...ours, list }, facts: out };
}
/** Houses, their kinds and their places. */
async function housesTold(t: Laid, map: Plot['map'], kit: Kit, kits: Kits, said: string[]): Promise<void> {
  const parts = (s: Shape): Shape[] => (map.building_part ?? []).filter((q) => String(q.props.building_id ?? '') === String(s.props.id ?? s.id)), cut = (s: Shape): void => { for (const q of parts(s)) map.building_part!.splice(map.building_part!.indexOf(q), 1); }, had = new Map<string, number | undefined>();
  /** Such a house of a kit goes to the end of this kit's, with what its walls are laid in. */
  const lend = async (name: string | undefined): Promise<number | undefined> => {
    if (!name || had.has(name)) return name ? had.get(name) : undefined;
    const at = name.lastIndexOf('/'), by = await kits.open(name.slice(0, at)), k = by.houses[Number(name.slice(at + 1))], own = by === kit ? null : relaid(kit.doc.facing, by.doc.facing, k.facts);
    if (own) kit.doc.facing = own.facing;
    had.set(name, (kit.lent ??= []).push({ ...k, facts: own?.facts ?? k.facts }) - 1);
    return had.get(name);
  };
  for (const h of t.houses) {
    let s = h.add ? null : which(map.building ?? [], h);
    if (!s && !h.add) { said.push(`houses: none here is called ${h.id}`); continue; }
    if (h.gone) { cut(s!); map.building = map.building.filter((q) => q !== s); continue; }
    if (!s) map.building = [...(map.building ?? []), (s = { layer: 'building', kind: 3, id: `told/${h.id}`, p: [ringed(h.outline!)], props: { id: `told/${h.id}` } as Shape['props'] })];
    else if (h.outline) s.p = [ringed(h.outline)];
    if (h.outline || h.height || h.floors) cut(s); // (what the map has of its parts is not what was seen)
    if (h.height) { s.props.height = h.height; delete s.props['@measured']; delete s.props.min_height; }
    if (h.floors) s.props.num_floors = h.floors;
    for (const q of [s, ...parts(s)]) if (h.roof) q.props.roof_shape = h.roof;
    if (h.rise !== undefined) s.props.roof_height = h.rise;
    const more: HouseTold = { like: await lend(h.like), wall: await lend(h.wall_like), roof: await lend(h.roof_like), colors: h.colors, facts: h.facts, house: h.house, eaves: h.eaves, rise: h.rise };
    for (const q of [s, ...parts(s)]) q.props['@told'] = more as never;
  }
}
function ringed(p: number[]): Float64Array<ArrayBuffer> {
  const n = p.length, q = p[0] === p[n - 2] && p[1] === p[n - 1] ? p.slice(0, n - 2) : [...p];
  let a = 0;
  for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) a += q[j] * q[i + 1] - q[i] * q[j + 1];
  if (a < 0) { const r: number[] = []; for (let i = q.length - 2; i >= 0; i -= 2) r.push(q[i], q[i + 1]); return Float64Array.from(r); } // (+x turns to +z, as the map's do)
  return Float64Array.from(q);
}
export const ofHouse = (s: Shape): HouseTold | undefined => s.props['@told'] as unknown as HouseTold | undefined;
/** Its facts as they were told, over all that the engine made of them. `flat`: the roof it got. */
export function retold(f: Float32Array, h: HouseTold, kit: Kit, k: KitHouse, sloped: boolean): void {
  const ROOF = [4, 5, 6, 7, 28, 50, 62, 63, 64, 65, 66, 67];
  if (h.like !== undefined) for (let i = 0; i < k.facts.length; i++) if (!(ROOF.includes(i) && (k.roof !== 'flat') !== sloped) && !(i >= 32 && i <= 39) && i !== 11) f[i] = k.facts[i];
  const from = (n: number | undefined, at: number[]): void => { const o = n === undefined ? undefined : kit.lent?.[n]; if (o) for (const q of at) f[q] = o.facts[q]; };
  from(h.wall, [0, 1, 2, 3, 44, 45, 46, 56, 57, 58, 59, 60, 61]);
  from(h.roof, ROOF);
  for (const [q, c] of h.colors ?? []) linear(c).forEach((v, i) => { f[q + i] = v; });
  for (const [q, v] of h.facts ?? []) f[q] = v;
}

// ------------------------------------------------------------------------------------------------ trees
/** The trees of other kits' libraries that the list names go to the end of this kit's. A kind is "kit/name", and becomes a number of tree-grow.ts. */
async function treesTold(t: Laid, kit: Kit, kits: Kits, said: string[]): Promise<void> {
  if (!t.trees) return;
  const lib = [...kit.trees.library] as { id?: string; leaves?: Leaves }[];
  kit.trees = { ...kit.trees, library: lib };
  for (const q of t.trees) {
    if (!q.kind) continue;
    const cut = q.kind.lastIndexOf('/'), name = q.kind.slice(cut + 1);
    let i = lib.findIndex((b) => b.id === name);
    if (i < 0) { const got = ((await kits.open(q.kind.slice(0, cut))).trees.library as unknown as typeof lib).find((b) => b.id === name); if (got) i = lib.push(got) - 1; }
    if (i < 0) said.push(`trees: none is called ${name}`);
    // (one that stands otherwise than the rest of its kind is a kind of its own)
    if (i >= 0 && q.leaves && q.leaves !== t.leaves) { const as = `${name}~${q.leaves}`, had = lib.findIndex((b) => b.id === as); i = had < 0 ? lib.push({ ...lib[i], id: as, leaves: q.leaves }) - 1 : had; }
    q.kind = i < 0 ? undefined : String(64 + i);
  }
}

// ------------------------------------------------------------------------------------------------ streets
export const GROUNDS: Record<string, number> = { soil: 0, grass: 1, forest: 2, asphalt: 3, paving: 4, sand: 5, rock: 6, gravel: 7, field: 8, snow: 9, scrub: 10, cobble: 12 };
const near = (p: ArrayLike<number>, x: number, z: number): [number, number, number] => {
  let best = Infinity, u = 0, v = 0;
  for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz) || 1, s = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / (l * l))), d = Math.hypot(x - p[i] - dx * s, z - p[i + 1] - dz * s); if (d < best) { best = d; u = dx / l; v = dz / l; } }
  return [best, u, v];
};
export interface OnRoad extends RoadPut { /** looked at the other way round than its line runs */ turned: boolean; n: number }
/** What is said of a street, on every piece of it: those that one of its spots lies on, and those that have its name. */
export function roadsTold<R extends { p: number[]; name: string | null; w: number; said: Set<string>; one: -1 | 0 | 1; told?: OnRoad; rail: boolean }>(t: Laid, all: R[]): void {
  for (const [n, q] of (t.roads ?? []).entries()) {
    const met = new Set<R>();
    for (const [x, z] of q.at) { let best: R | null = null, d = 8; for (const r of all) if (!r.rail) { const v = near(r.p, x, z)[0]; if (v < d) { d = v; best = r; } } if (best) met.add(best); }
    if (q.name) for (const r of all) if (r.name === q.name && near(r.p, t.sight.x, t.sight.z)[0] < 2 * t.sight.reach) met.add(r);
    for (const r of met) {
      const a = (q.facing * Math.PI) / 180, [, u, v] = near(r.p, ...q.at[0]);
      r.told = { ...q, turned: u * Math.sin(a) - v * Math.cos(a) < 0, n };
      if (q.w) r.w = q.w;
      if (q.surface) r.said = new Set([q.surface]);
      if (q.oneway === false) r.one = 0;
    }
  }
}
/** Left and right as they are told, by the way the line runs: [left of it, right of it]. */
export const sides = (v: Pt, turned: boolean): Pt => (turned ? [v[1], v[0]] : v);
/** How such a street is parted, across: from, to, for what, which way. `was`: as the engine would. */
export function lanesOf(o: OnRoad, w: number, one: -1 | 0 | 1, left: boolean, was: readonly [number, number, string, -1 | 0 | 1][]): [number, number, string, -1 | 0 | 1][] {
  const stands = (r: (typeof was)[number] | undefined): number => (r && /^(park|angled|square|half)$/.test(r[2]) ? r[1] - r[0] : 0), [a, b] = o.parking ? sides(o.parking, o.turned) : [stands(was[0]), stands(was[was.length - 1])];
  const out: [number, number, string, -1 | 0 | 1][] = [], from = -w / 2 + a, to = w / 2 - b, keep = left ? -1 : 1, n = o.lanes ?? (one || to - from < 4.9 ? 1 : 2), use = (d: number): string => (d > 4 ? 'square' : 'park');
  if (to - from < 2) return [...was];
  if (a) out.push([-w / 2, from, use(a), 0]);
  for (let i = 0; i < n; i++) out.push([from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n, 'cars', one || (n === 1 ? 0 : i < n / 2 ? (-keep as -1 | 1) : (keep as -1 | 1))]);
  if (b) out.push([to, w / 2, use(b), 0]);
  return out;
}
