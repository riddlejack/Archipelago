// FROM WHAT A PHOTO SHOWS (facts.ts: plain words, meters along a street) TO WHAT THE ENGINE CAN PUT UP (facts-put.ts: x east, z south, houses of the kits), by the same rules for every place.
// Each rule that is not plain mends a fault that was seen in a drawing (2026-12-27, twelve places).
import type { Frame } from './frame';
import { ARCH, SURROUND } from './facts';
import type { CameraFix, Facts, HouseFact, Leaves, Spot2, StreetFact } from './facts';
import { WHERE } from './facts-where';
import type { Kit, KitHouse, Plot, Shape } from './plot';

type Pt = [number, number];
/** What the photo looks at: from a spot, so far to either side of a compass bearing, and so far away. `walls`: how far that is till a house stands in the way, for each degree of it from the left. */
export interface Sight { x: number; z: number; yaw: number; half: number; reach: number; walls?: number[] }
/** Kinds of things that whoever looked has told of, be it that there are none. */
export type Kinds = 'lamps' | 'poles' | 'wires' | 'signs' | 'signals' | 'things' | 'fences';
export interface HousePut {
  id: string; spot?: Pt; gone?: boolean; add?: boolean; outline?: number[]; eaves?: number; /** to the top of its roof */ height?: number; floors?: number; roof?: string; rise?: number;
  /** drawn as that house of a kit, "kit/n" */ like?: string; /** with the wall, the roof of another */ wall_like?: string; roof_like?: string; /** [where in its numbers, "#rrggbb"] */ colors: [number, string][]; facts: [number, number][]; house?: Partial<KitHouse>;
}
export interface RoadPut { at: Pt[]; name?: string; w?: number; surface?: string; age?: number; kerb?: boolean; oneway?: boolean; /** which way one looks for whom left and right are told */ facing: number; walk?: Pt; to_wall?: boolean; lanes?: number; parking?: Pt; parked?: number; lines?: { at: number; w: number; color: string; dash?: Pt }[] }
export interface Put {
  lamps: { x: number; z: number; yaw: number; kind: string; color?: string }[]; poles: { x: number; z: number; yaw: number; /** with a transformer, as the country has them */ can?: 1; h?: number; r?: number; color?: string }[];
  /** x, height over the ground, z */ wires: { a: [number, number, number]; b: [number, number, number]; sag: number; r?: number }[]; things: { kind: string; x: number; z: number; yaw: number }[];
  signs: { x: number; z: number; yaw: number; h: number; w: number; tall: number; color: string; shape: string; face?: string; text?: string; ink?: string }[]; fences: { line: number[]; h: number; style: string; color: string }[];
  solids: { x: number; z: number; yaw: number; up: number; w: number; d: number; h: number; color: string; made?: string; kind?: string; color2?: string; top?: string; panes?: number[]; fill?: string; text?: string; ink?: string }[];
}
/** The facts of a place, laid out in the draft's own meters. It goes to its helpers and to the page as it is. */
export interface Laid {
  sight: Sight; told: Kinds[]; put: Put; houses: HousePut[]; shops?: { at: Pt; name: string; category: string }[]; /** by how much the map's streets lie beside the real ones */ shift?: Pt; roads?: RoadPut[]; crossings?: Pt[]; ground: { ring: number[]; class: string }[]; /** somebody looked at what lies beside the street */ floor: boolean;
  trees?: { x: number; z: number; h: number; r?: number; kind?: string; color?: string; leaves?: Leaves }[]; leaves?: Leaves; /** when that was seen, 1 to 13 */ month?: number; hedges?: { line: number[]; h: number; color?: string }[]; bushes?: { x: number; z: number; h: number; w: number; form: string; color?: string; bloom?: string }[];
  /** the photo's camera, put right */ camera: { x: number; z: number; up?: number; yaw: number; pitch: number; roll: number; vfov?: number };
}

/** Did the photo show what is there? `slack`: how far behind the first house's wall it still did; `beside`: how far beside the picture's edges. */
export function saw(s: Sight | undefined, x: number, z: number, slack = 3, beside = 4): boolean {
  if (!s) return false;
  const u = x - s.x, v = z - s.z, d = Math.hypot(u, v);
  if (d < Math.max(5, beside + 1)) return true;
  if (d > s.reach) return false;
  const off = ((((Math.atan2(u, -v) * 180) / Math.PI - s.yaw) % 360) + 540) % 360 - 180, over = Math.abs(off) - s.half;
  if (over > 0 && (over > 80 || d * Math.sin((over * Math.PI) / 180) > beside)) return false;
  return !s.walls || d < s.walls[Math.max(0, Math.min(s.walls.length - 1, Math.round(off + s.half)))] + slack;
}

// ------------------------------------------------------------------------------------------------ where: `a` along the street and `l` to the right of the camera, and x and z
const D = Math.PI / 180, turn = (d: number): number => (((d % 360) + 540) % 360) - 180;
const SMALL = new Set(['footway', 'path', 'steps', 'cycleway', 'service', 'track', 'pedestrian']), FOOT = new Set(['footway', 'path', 'steps', 'cycleway']);
const driven = (map: Plot['map']): Shape[] => (map.segment ?? []).filter((s) => s.kind === 2 && s.props.subtype === 'road');
/** The way of the street that one stands in, turned to where the photo looks; one that looks across its street has `a` run away from it. */
export function axisOf(map: Plot['map'], x: number, z: number, yaw: number): number {
  let best = Infinity, b = yaw;
  for (const s of driven(map)) for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
    const u = p[i + 2] - p[i], v = p[i + 3] - p[i + 1], n = u * u + v * v;
    if (n < 0.25) continue;
    const t = Math.max(0, Math.min(1, ((x - p[i]) * u + (z - p[i + 1]) * v) / n));
    let d = Math.hypot(p[i] + t * u - x, p[i + 1] + t * v - z) + (SMALL.has(String(s.props.class)) ? 12 : 0), w = Math.atan2(u, -v) / D;
    if (Math.abs(turn(w - yaw)) > 90) w += 180;
    if (Math.abs(turn(w - yaw)) > 45) d += 15;
    if (d < best) { best = d; b = w; }
  }
  const e = turn(b - yaw);
  return (((Math.abs(e) <= 45 ? b : e > 0 ? b - 90 : b + 90) % 360) + 360) % 360;
}
class Street {
  readonly axis: number; readonly camera: Laid['camera']; private readonly A: Pt; private readonly L: Pt;
  constructor(facts: Facts, map: Plot['map'], frame: Frame) {
    const [x, z] = frame.plan(facts.at.lat, facts.at.lon), f: CameraFix = facts.camera ?? {}, p = facts.photo, yaw = p.yaw + (f.turn ?? 0);
    this.axis = facts.axis ?? axisOf(map, x, z, yaw);
    const b = this.axis * D;
    this.A = [Math.sin(b), -Math.cos(b)]; this.L = [Math.cos(b), Math.sin(b)];
    const [a, l] = [f.ahead ?? 0, f.right ?? 0];
    this.camera = { x: x + a * this.A[0] + l * this.L[0], z: z + a * this.A[1] + l * this.L[1], up: f.up ?? p.up, yaw: ((yaw % 360) + 360) % 360, pitch: (p.pitch ?? 0) + (f.tilt ?? 0), roll: (p.roll ?? 0) + (f.roll ?? 0), vfov: f.lens ?? p.vfov };
  }
  to(a: number, l: number): Pt { return [this.camera.x + a * this.A[0] + l * this.L[0], this.camera.z + a * this.A[1] + l * this.L[1]].map((v) => Math.round(v * 100) / 100) as Pt; }
  ring(q: Spot2[]): number[] { return q.flatMap(([a, l]) => this.to(a, l)); }
  from(x: number, z: number): Pt { const u = x - this.camera.x, v = z - this.camera.z; return [u * this.A[0] + v * this.A[1], u * this.L[0] + v * this.L[1]]; }
  /** A way along the street, turned to x and z. */
  way(a: number, l: number): Pt { return [a * this.A[0] + l * this.L[0], a * this.A[1] + l * this.L[1]]; }
}

// ------------------------------------------------------------------------------------------------ which house of the kits looks most like it
const WALL: Record<string, string> = { brick_red: 'brick-red-common', brick_yellow: 'brick-buff-face', brick_brown: 'brick-dutch', brick_white: 'brick-white-face', brick_painted: 'brick-painted', brick_modern: 'brick-modern', plaster: 'plaster-render', lime: 'plaster-lime', siding: 'wood-clapboard', boards: 'wood-boards', stone: 'limestone-ashlar', sandstone: 'stone-sandstone', rubble: 'rubble-coursed', granite: 'granite-ashlar', concrete: 'concrete-precast', metal: 'roof-corrugated', zinc: 'roof-zinc' };
const COVER: Record<string, string> = { tile: 'roof-pantile', flat_tile: 'roof-plain-tile', s_tile: 'roof-pantile-s', slate: 'roof-slate', shingle: 'roof-asphalt-shingle', metal: 'roof-corrugated', zinc: 'roof-zinc', felt: 'roof-felt', gravel: 'roof-gravel', stone: 'roof-stone-slab', wood: 'roof-wood-shingle', thatch: 'roof-thatch' };
const ROOF: Record<string, string> = { flat: 'flat', gable: 'gabled', hip: 'hipped', mansard: 'mansard' };
const KIN = ['brick-red-common brick-red-english brick-modern brick-dutch brick-tuscan', 'brick-buff-face brick-london-stock brick-dutch', 'plaster-render plaster-lime plaster-roughcast plaster-whitewash', 'limestone-ashlar stone-paris-limestone portland-stone stone-sandstone granite-ashlar', 'rubble rubble-coursed', 'concrete-precast concrete-board', 'wood-clapboard wood-boards', 'roof-corrugated roof-zinc'].map((s) => s.split(' '));
const LANDS = new Map(['dk se no fi is ee lv lt', 'de at ch cz pl sk hu nl be lu', 'gb ie', 'fr es pt it gr mt cy hr si al me mk rs ba bg ro', 'us ca', 'mx gt hn sv ni cr pa cu do pr co ve ec pe bo cl ar uy py br', 'jp kr tw', 'cn hk th vn la kh mm my sg id ph', 'in lk np bd pk', 'au nz', 'ru ua by kz ge am az tr', 'ma dz tn eg jo il lb sa ae ir iq', 'ng gh sn ci ke tz ug et rw za na bw zm zw mz ao cm mg'].flatMap((s, i) => s.split(' ').map((c) => [c, i] as const))), WEST = new Set([0, 1, 2, 3, 4, 5, 9, 10]);
/** (the engine gives these a porch, some or all of them) */
const PORCHED = new Set(['nordland house', 'falu cottage', 'forest cottage', 'village villa', 'coral house', 'stilt house', 'javanese house', 'new england house', 'shingle cottage', 'fort house', 'craftsman bungalow', 'southern porch house', 'adobe', 'florida block', 'prairie brick', 'suburb house', 'suburb brick', 'caribbean cottage', 'queenslander', 'federation brick', 'machiya', 'machiya plaster']);
const KIT_USE: Record<string, string> = { church: 'church', shed: 'shed', garage: 'shed', tower: 'tower', flats: 'flats', shop: 'shop', civic: 'civic' };
const rgb = (s: string): number[] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), apart = (a: string, b: string): number => { const p = rgb(a), q = rgb(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 60; };
const hexed = (v: number[]): string => `#${v.map((q) => Math.max(0, Math.min(255, Math.round(q))).toString(16).padStart(2, '0')).join('')}`, shown = (f: number[]): string => hexed(f.map((v) => 255 * Math.max(0, Math.min(1, v)) ** (1 / 2.2)));
/** How foreign a country's houses look in another. */
export function foreign(a: string, b: string): number { a = a.toLowerCase(); b = b.toLowerCase(); const p = LANDS.get(a), q = LANDS.get(b); return a === b ? 0 : p !== undefined && p === q ? 1 : p !== undefined && q !== undefined && WEST.has(p) && WEST.has(q) ? 2.2 : 5; }
interface Model { like: string; cc: string; k: KitHouse; surf: string; rsurf: string; wall: string; roofc: string }
/** The houses of a kit with what one tells them by. */
function models(kit: Kit): Model[] {
  const list = kit.doc.facing?.list ?? [], name = (v: number): string => { let n = 1; if (v >= 1) for (const s of list) { n += s.sizes.length; if (v < n) return s.id; } return ''; };
  return kit.houses.map((k, i) => ({ like: `${kit.id}/${i}`, cc: kit.cc ?? '', k, surf: name(k.facts[56] ?? 0), rsurf: name(k.facts[62] ?? 0), wall: shown(k.facts.slice(0, 3)), roofc: shown(k.facts.slice(4, 7)) }));
}
/** How unlike such a house is. Style and country count for more than its wall and its roof, for those can be lent. */
function cost(m: Model, h: HouseFact, cc: string): number {
  const { k } = m, use = KIT_USE[h.use ?? ''] ?? 'house', either = (u: string): boolean => k.use === u || use === u, shape = ROOF[h.roof ?? ''], porched = PORCHED.has(k.family), ws = WALL[h.wall ?? ''], ln = (a: number, b: number): number => Math.abs(Math.log(Math.max(0.3, a) / Math.max(0.3, b)));
  let c = 2.4 * foreign(m.cc, cc) + (h.floors ? 1.5 * Math.min(3, Math.abs(k.floors - h.floors)) : 0) + (shape && k.roof !== shape ? 0.8 : 0) + (k.use === use ? 0 : either('shed') || either('church') || either('shop') ? 2.5 : 0.8) + (h.row !== undefined && !!k.row !== h.row ? 0.7 : 0);
  c += (porched ? (h.porch ? -2 : 4) : 0) + (k.use === 'civic' || k.family === 'civic' ? 3 : 0); // (town halls and schools have a plan of their own, and don't take what is told of windows)
  if (ws) c += 0.45 * (m.surf === ws ? 0 : KIN.some((s) => s.includes(m.surf) && s.includes(ws)) ? 0.8 : 3);
  if (h.panes) c += 0.4 * (Math.abs(k.facts[24] - h.panes[0]) + Math.abs(k.facts[25] - h.panes[1]));
  if (h.wall_color) c += 0.2 * Math.min(3, apart(m.wall, h.wall_color));
  if (h.window) c += 0.6 * ln(k.facts[20], h.window[0]) + 0.5 * ln(k.facts[21], h.window[1]);
  if (h.storey) c += 0.3 * Math.abs(k.storey - h.storey);
  if (h.bay && k.bay) c += 0.3 * Math.abs(Math.log(k.bay / h.bay));
  return c;
}
/** The kits that houses may be taken from: the place's own, and as they are asked for the nearest ones and whichever has a wall, a roof or a tree that none of those has. */
export class Kits {
  private readonly had = new Map<string, Promise<Kit>>(); private pool: Promise<Model[]> | null = null;
  constructor(private readonly own: Kit, private readonly rows: { id: string; at: [number, number]; cc: string }[], private readonly at: { lat: number; lon: number }, private readonly fetch: (id: string) => Promise<Kit>, private readonly many = 8) {}
  open(id: string): Promise<Kit> { let k = this.had.get(id); if (!k) this.had.set(id, (k = id === this.own.id ? Promise.resolve(this.own) : this.fetch(id))); return k; }
  /** Those of the same country first, and then of its like. (Of 254 houses the best one of all 17,442 is as good as there, but for 2 in 100) */
  private near(): string[] {
    const { lat, lon } = this.at, cc = this.own.cc ?? '', far = ([a, o]: [number, number]): number => Math.hypot(a - lat, turn(o - lon) * Math.cos(lat * D));
    return this.rows.filter((r) => r.id !== this.own.id).map((r) => [foreign(r.cc, cc), far(r.at), r.id] as const).filter((r) => r[0] < 3).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, this.many).map((r) => r[2]);
  }
  private async all(ids: string[]): Promise<Kit[]> { return (await Promise.all(ids.map((id) => this.open(id).catch(() => null)))).filter((k): k is Kit => !!k && Array.isArray(k.houses)); }
  models(): Promise<Model[]> { return (this.pool ??= this.all([this.own.id, ...this.near()]).then((l) => l.flatMap(models))); }
  /** The one with that wall or roof whose color comes nearest. */
  async surface(what: 'wall' | 'roof', id: string, color: string | undefined): Promise<string | undefined> {
    const is = (m: Model): boolean => (what === 'wall' ? m.surf : m.rsurf) === id, cc = this.own.cc ?? '';
    let l = (await this.models()).filter(is);
    if (!l.length) l = (await this.all((WHERE[`${what} ${id}`] ?? '').split(' ').filter(Boolean))).flatMap(models).filter(is);
    const c = (m: Model): number => foreign(m.cc, cc) + (color ? apart(what === 'wall' ? m.wall : m.roofc, color) : 0);
    return l.length ? l.reduce((a, b) => (c(b) < c(a) ? b : a)).like : undefined;
  }
  /** "kit/name" of such a tree: its own kit's, or that of a kit from where one would least notice. */
  async tree(name: string): Promise<string | undefined> {
    const has = (k: Kit): boolean => (k.trees.library as unknown as { id?: string }[]).some((t) => t.id === name);
    if (has(this.own)) return `${this.own.id}/${name}`;
    for (const id of this.had.keys()) if (id !== this.own.id) { const k = await this.open(id).catch(() => null); if (k && has(k)) return `${id}/${name}`; } // (one that a house was looked for in)
    const where = (WHERE[name] ?? '').split(' ').filter(Boolean), cc = this.own.cc ?? '', of = new Map(this.rows.map((r) => [r.id, r.cc]));
    const k = (await this.all(where.sort((a, b) => foreign(of.get(a) ?? '', cc) - foreign(of.get(b) ?? '', cc)).slice(0, 1))).find(has);
    return k && `${k.id}/${name}`;
  }
}

// ------------------------------------------------------------------------------------------------ all of it
/** The street's paint is one of twelve colors, and a grayish white came out green. */
const paint = (h: string): string => { const [r, g, b] = rgb(h); return Math.min(r, g) - b > 45 ? '#e0b030' : Math.max(r, g, b) - Math.min(r, g, b) > 70 ? h : '#dcdcd8'; };
async function house(h: HouseFact, n: number, s: Street, there: boolean, kits: Kits, cc: string): Promise<HousePut> {
  const e: HousePut = { id: h.id ?? `added${n}`, colors: [], facts: [], ...(h.spot ? { spot: s.to(...h.spot) } : {}), ...(there ? {} : { add: true }) };
  if (h.gone) return { ...e, gone: true };
  const flat = h.roof === 'flat', rise = flat ? 0 : h.rise;
  if (h.eaves) { e.eaves = h.eaves; e.height = +(h.eaves + (rise ?? (h.roof ? 2.5 : 0))).toFixed(1); }
  e.floors = h.floors ?? (h.eaves ? Math.max(1, Math.round(h.eaves / 3)) : undefined);
  if (h.outline) e.outline = s.ring(h.outline); else if (h.box) { const [a, b, l, r] = h.box; e.outline = s.ring([[a, l], [b, l], [b, r], [a, r]]); }
  const color = (at: number, c: string | undefined): void => { if (c) e.colors.push([at, c]); }, wall = h.wall_color && hexed(rgb(h.wall_color).map((v) => v * (h.wall?.startsWith('brick') || h.wall === 'rubble' ? 1.1 : 1))); // (its joints and its shadows make a wall of bricks darker than its color)
  color(0, wall); color(44, wall); color(4, h.roof_color); color(8, h.trim_color); color(12, h.frame_color); color(16, h.shutter_color);
  if (h.use === 'church' && there) return e; // (the engine builds churches itself, and better than any house of a kit is one)
  if (h.roof) e.roof = ROOF[h.roof];
  if (h.roof && (flat || h.rise !== undefined || h.eaves)) e.rise = flat ? 0 : h.rise ?? 2.5;
  const ws = WALL[h.wall ?? ''], rs = COVER[h.roof_cover ?? ''];
  if (ws || h.window || h.panes || h.storey || h.bay || h.use || h.porch !== undefined) { // (else nobody has said how it looks, and the engine's own choice is as good)
    const all = await kits.models(), of = all.map((m) => cost(m, h, cc)), m = all[of.indexOf(Math.min(...of))];
    if (m) { e.like = m.like; if (ws && m.surf !== ws) e.wall_like = await kits.surface('wall', ws, h.wall_color); if (rs && m.rsurf !== rs) e.roof_like = await kits.surface('roof', rs, h.roof_color); }
  } else if (rs) e.roof_like = await kits.surface('roof', rs, h.roof_color);
  let { sill, ground_storey: first, storey } = h;
  if (sill !== undefined && sill > 1.3) { if ((first ?? 0) - (storey ?? 2.9) < 0.5) first = (first ?? storey ?? 2.9) + sill - 0.95; sill = 0.95; } // (a raised ground floor: its windows stand high over the ground, those above don't)
  if (sill !== undefined && h.window && storey) sill = Math.max(0.05, Math.min(sill, storey - h.window[1] - 0.3));
  if (h.window && storey && h.window[1] > storey - 0.35 && (h.floors ?? 2) > 1) storey = undefined;
  if (h.window && !h.blank) e.facts.push([20, h.window[0]], [21, h.window[1]]);
  if (sill !== undefined) e.facts.push([22, +sill.toFixed(2)]);
  if (first) e.facts.push([31, +first.toFixed(2)]);
  if (h.arch) e.facts.push([23, ARCH.indexOf(h.arch)]);
  if (h.surround) e.facts.push([27, SURROUND.indexOf(h.surround)]);
  if (h.panes) e.facts.push([24, h.panes[0]], [25, h.panes[1]]);
  const own: Partial<KitHouse> = { ...(first ? { first: +first.toFixed(2) } : {}), ...(h.bay ? { bay: h.bay } : {}), ...(storey ? { storey } : {}) };
  if (h.blank) { e.facts.push([20, 0], [21, 0]); Object.assign(own, { front: [0, 0, 0, 0, 0], side: [0, 0, 0, 0, 0], back: [0, 0, 0, 0, 0] }); }
  if (Object.keys(own).length) e.house = own;
  return e;
}
/** How far a map's street lies off the one that was seen, and what is said of each. */
function streets(l: StreetFact[], s: Street, map: Plot['map'], said: string[]): { roads: RoadPut[]; shift?: Pt } {
  const lines = driven(map).flatMap((q) => q.p.map((p) => ({ q, p: Array.from({ length: p.length / 2 }, (_, i) => s.from(p[2 * i], p[2 * i + 1])) })));
  /** The piece of the map's streets nearest to a spot that runs that way. */
  const near = (a: number, r: number, way: Pt): { d: number; to: Pt; q: Shape } | null => {
    let best: { d: number; to: Pt; q: Shape } | null = null;
    for (const { q, p } of lines) for (let i = 0; i + 1 < p.length; i++) {
      const u = p[i + 1][0] - p[i][0], v = p[i + 1][1] - p[i][1], n = u * u + v * v;
      if (n < 0.04 || Math.abs(u * way[1] - v * way[0]) > 0.5 * Math.sqrt(n) * Math.hypot(...way)) continue;
      const t = Math.max(0, Math.min(1, ((a - p[i][0]) * u + (r - p[i][1]) * v) / n)), to: Pt = [p[i][0] + t * u, p[i][1] + t * v], d = Math.hypot(to[0] - a, to[1] - r) + (FOOT.has(String(q.props.class)) ? 4 : 0);
      if (!best || d < best.d) best = { d, to, q };
    }
    return best;
  };
  const roads: RoadPut[] = [], named = new Set<string>();
  let by: Pt | null = null, shift: Pt | undefined;
  for (const [n, st] of l.entries()) {
    const pts = st.line.slice(1).flatMap((B, i) => { const A = st.line[i], way: Pt = [B[0] - A[0], B[1] - A[1]]; return Math.hypot(...way) < 0.2 ? [] : Array.from({ length: 9 }, (_, k) => ({ at: [A[0] + (way[0] * k) / 8, A[1] + (way[1] * k) / 8] as Pt, way })); });
    if (!by) { // (the map's line lies beside the middle of the street: all lines are moved by what the first one is off, square to it)
      const g = pts.filter((p) => Math.hypot(...p.at) < 60).map((p) => ({ p, q: near(...p.at, p.way) })).filter((o) => o.q && o.q.d < 9), mid = (k: 0 | 1): number => g.map(({ p, q }) => p.at[k] - q!.to[k]).sort((a, b) => a - b)[g.length >> 1];
      by = g.length ? [mid(0), mid(1)] : [0, 0];
      if (g.length) shift = s.way(...by).map((v) => +v.toFixed(2)) as Pt; else said.push('streets 1: the map has no street within 9 m of it');
    }
    const on: Pt[] = [];
    let name: string | undefined, best = 99;
    for (const p of pts) { const q = near(p.at[0] - by[0], p.at[1] - by[1], p.way); if (!q || q.d >= 5) continue; on.push(s.to(...p.at)); if (q.d < best) { best = q.d; name = (q.q.props['@name'] as string | undefined) ?? undefined; } }
    if (!on.length) { said.push(`streets ${n + 1}: not on the map`); continue; }
    const a = st.line[0], z = st.line[st.line.length - 1], { line: _, lines: marks, width, ...rest } = st;
    roads.push({ at: on, facing: +((((s.axis + Math.atan2(z[1] - a[1], z[0] - a[0]) / D) % 360) + 360) % 360).toFixed(1), ...rest, ...(width ? { w: width } : {}), ...(name && !named.has(name) ? { name } : {}), ...(marks ? { lines: marks.map((q) => ({ at: +q.at.toFixed(2), w: q.w ?? 0.12, color: paint(q.color ?? '#dcdcd8'), ...(q.dash ? { dash: q.dash } : {}) })) } : {}) });
    if (name) named.add(name);
  }
  return { roads, shift };
}
/** Lays the facts of a place out on its map. What can't be used is told of in `said`. */
export async function layOut(facts: Facts, map: Plot['map'], frame: Frame, kits: Kits, cc: string, said: string[]): Promise<Laid> {
  const s = new Street(facts, map, frame), b = ((s.axis % 360) + 360) % 360, back = (b + 180) % 360, { camera } = s, reach = facts.reach ?? 120, P: Put = { lamps: [], poles: [], wires: [], things: [], signs: [], fences: [], solids: [] };
  const tall = Math.tan(((camera.vfov ?? 60) * D) / 2), half = Math.min(80, Math.atan(tall * (facts.photo.shape ?? 4 / 3)) / D), spot = (t: { a: number; l: number }): { x: number; z: number } => { const [x, z] = s.to(t.a, t.l); return { x, z }; };
  /** The way from a spot to the nearest street, a compass bearing. */
  const toStreet = (a: number, l: number): number => {
    let d = Infinity, to: Pt = [a, 0];
    for (const st of facts.streets ?? []) for (let i = 0; i + 1 < st.line.length; i++) for (let k = 0; k <= 20; k++) { const q: Pt = [0, 1].map((j) => st.line[i][j] + ((st.line[i + 1][j] - st.line[i][j]) * k) / 20) as Pt, e = Math.hypot(q[0] - a, q[1] - l); if (e < d) { d = e; to = q; } }
    return +((((b + Math.atan2(to[1] - l, to[0] - a) / D) % 360) + 360) % 360).toFixed(1);
  };
  const told = (['lamps', 'poles', 'wires', 'signs', 'signals', 'things', 'fences'] as Kinds[]).filter((k) => facts[k]);
  for (const t of facts.lamps ?? []) P.lamps.push({ ...spot(t), yaw: toStreet(t.a, t.l), kind: t.kind ?? 'cobra', color: t.color });
  for (const t of facts.poles ?? []) P.poles.push({ ...spot(t), yaw: toStreet(t.a, t.l), ...(t.transformer ? { can: 1 } : { h: t.h ?? 9, r: t.r ?? 0.14, color: t.color ?? '#6b5a48' }) });
  for (const t of facts.wires ?? []) for (let i = 0; i + 1 < t.line.length; i++) {
    const n = t.n ?? 3, high = (q: number[]): number => q[2] ?? t.h ?? 8, side = s.way(0, 1), [A, B] = [t.line[i], t.line[i + 1]], end = (q: number[], k: number): [number, number, number] => { const o = ((k % 4) - (Math.min(n, 4) - 1) / 2) * 0.28, [x, z] = s.to(q[0], q[1]); return [x + o * side[0], high(q) - Math.floor(k / 4) * 0.35 - 0.06 * (k % 4), z + o * side[1]].map((v) => +v.toFixed(2)) as [number, number, number]; };
    for (let k = 0; k < n; k++) P.wires.push({ a: end(A, k), b: end(B, k), sag: +(0.4 + 0.1 * (k % 5)).toFixed(2) });
  }
  for (const t of facts.signs ?? []) P.signs.push({ ...spot(t), yaw: t.faces === 'away' ? b : t.faces === 'street' ? toStreet(t.a, t.l) : back, h: t.h ?? 2.4, shape: t.shape ?? 'rect', w: t.w ?? 0.7, tall: t.tall ?? t.w ?? 0.7, color: t.color ?? '#c8ccce', ...(t.face || t.shape === 'octagon' ? { face: t.face ?? 'stop' } : t.text ? { text: t.text, ink: t.ink } : {}) });
  for (const t of facts.signals ?? []) { // (a mast with its box, and another box at the end of its arm)
    const h = t.h ?? (t.arm ? 5.5 : 3.5), q = spot(t), light = (p: { x: number; z: number }, up: number): void => { P.signs.push({ ...p, yaw: back, h: up, shape: 'rect', w: 0.35, tall: 1, color: '#202222' }); };
    P.poles.push({ ...q, yaw: back, h, r: 0.07, color: '#3a3c3c' }); light(q, h - 1);
    if (t.arm) { const e = spot({ a: t.a, l: t.l + t.arm }); P.wires.push({ a: [q.x, h - 0.15, q.z], b: [e.x, h - 0.1, e.z], sag: 0, r: 0.06 }); light(e, h - 0.6); }
  }
  for (const t of facts.things ?? []) P.things.push({ kind: t.kind, ...spot(t), yaw: toStreet(t.a, t.l) });
  for (const t of facts.fences ?? []) P.fences.push({ line: s.ring(t.line), h: t.h, style: t.style ?? 'boards', color: t.color ?? '#8a7a68' });
  for (const t of facts.boxes ?? []) {
    const q = { ...spot(t), h: t.h, up: t.up ?? 0, color: t.color ?? '#a0a0a0', made: t.made };
    if (!t.kind) { P.solids.push({ ...q, yaw: b, w: t.w, d: t.d }); continue; }
    // (its face is one of the box's four sides, and `w` from there on how broad that is)
    const to = t.faces === 'me' ? 180 : t.faces === 'away' ? 0 : t.faces === 'left' ? 270 : t.faces === 'right' ? 90 : (Math.round((toStreet(t.a, t.l) - b) / 90) * 90 + 720) % 360, side = to % 180 === 90;
    P.solids.push({ ...q, yaw: (b + to) % 360, w: side ? t.d : t.w, d: side ? t.w : t.d, kind: t.kind, color2: t.color2, top: t.top, panes: t.panes, fill: t.fill, text: t.text, ink: t.ink });
  }

  const ids = new Set((map.building ?? []).flatMap((q) => [q.id, String(q.props.id ?? '')])), houses: HousePut[] = [];
  for (const [n, h] of (facts.houses ?? []).entries()) {
    const there = (!!h.id && ids.has(h.id)) || !!h.spot;
    if (!there && !h.box && !h.outline) { said.push(`houses ${n + 1}: the map has no ${h.id}, and nobody has said where it stands`); continue; }
    if (!there && h.gone) continue;
    houses.push(await house(h, n, s, there, kits, cc));
  }
  const trees: Laid['trees'] = facts.trees && [];
  for (const [n, t] of (facts.trees ?? []).entries()) { const kind = t.kind && (await kits.tree(t.kind)); if (t.kind && !kind) said.push(`trees ${n + 1}: no tree here is called ${t.kind}`); trees!.push({ ...spot(t), h: t.h, r: t.r, ...(kind ? { kind } : {}), color: t.color, leaves: t.leaves }); }
  return {
    sight: { x: camera.x, z: camera.z, yaw: camera.yaw, half, reach }, told, put: P, houses, camera, trees, leaves: facts.leaves, ...(facts.photo.date ? { month: +facts.photo.date.slice(5, 7) + (+facts.photo.date.slice(8) - 1) / 31 } : {}), ...(facts.streets ? streets(facts.streets, s, map, said) : {}), crossings: facts.crossings?.map((q) => s.to(...q)), floor: !!facts.ground, ground: (facts.ground ?? []).map((g) => ({ ring: s.ring(g.ring), class: g.class })),
    shops: facts.shops?.map((q) => ({ at: s.to(q.a, q.l), name: q.name ?? '', category: q.category ?? 'shop' })), hedges: facts.hedges?.map((q) => ({ line: s.ring(q.line), h: q.h, color: q.color ?? '#4c5c36' })), bushes: facts.bushes?.map((q) => ({ ...spot(q), h: q.h, w: q.w ?? q.h, form: q.kind ?? 'sclero', color: q.color, bloom: q.bloom })),
  };
}
