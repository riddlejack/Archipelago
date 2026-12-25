// THE DRAFT'S HOUSES: every outline of the map gets the house of the kit that suits it best, stood on its own ground, turned to its
// own street and as high as the map, or else its neighbours, say. photocopy/buildings.py does the same with more to go by; the
// tables written here are its own (docs of the numbers are there and in facade.ts), so the viewer draws both alike.
import { LAWNED } from './ground';
import { boardOf, keeping, tenants, GONE, trade } from './trade-words';
import { back, dice, roadClass, turn, within, type Kit, type KitHouse, type Part, type Plot, type Shape } from './plot';
import { BUSTLE } from './crowds';
import { WALLED } from './fronts';
import { Mesh, ROW } from './houses-mesh';
import { walks } from './houses-fronts';
import { spanning, type Span } from './houses-spans';
import { BACK, FRONT, SIDE, raise, roll, type Edge, type House, type RoofShape } from './houses-raise';

/** metres out to which a house has all it can have, and to which it is more than walls and a roof */
const CLOSE = 380, NEAR = 900;

// ------------------------------------------------------------------------------------------------------------ what the map says

const n0 = (v: unknown): number => { const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN; return Number.isFinite(n) ? n : 0; };
const NAMED: Record<string, string> = { white: 'eceae4', black: '2b2b2d', grey: '8d8d8d', gray: '8d8d8d', red: '9c4637', brown: '7a5540', beige: 'd9c8a7', yellow: 'd9b968', orange: 'c4793f', green: '6f8465', blue: '6b87a3', pink: 'd8a59b', silver: 'b9bcbf', tan: 'cbb189', maroon: '6b2f2c' };
const linear = (hex: string): number[] => [0, 2, 4].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** A colour somebody typed is purer and brighter than paint that has stood in the weather. */
function colour(v: unknown): number[] | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().replace(/^#/, ''), hex = NAMED[s] ?? (/^[0-9a-f]{3}$/.test(s) ? [...s].map((c) => c + c).join('') : s);
  if (!/^[0-9a-f]{6}$/.test(hex)) return null;
  const c = linear(hex), grey = 0.21 * c[0] + 0.72 * c[1] + 0.07 * c[2], hi = Math.max(...c), pure = (hi - Math.min(...c)) / Math.max(hi, 1e-3), slate = pure < 0.5 && c[2] >= c[1] && c[1] >= c[0] ? 0.3 : 1; // (a grey that leans to blue is what people pick from a list for stone and concrete in the shade)
  const [r, g, b] = c.map((q) => Math.min(0.8, Math.max(0.012, grey + (q - grey) * slate * (1 - 0.55 * pure ** 1.5))) * (1 - 0.25 * pure)), low = 0.13 * Math.max(r, g, b);
  if (g > r && g > b) return [Math.max(r, 0.74 * g), g * 0.92, Math.max(b, 0.56 * g)]; // (a green house is sage, olive or pistachio, never a lawn)
  return [Math.max(r, low), Math.max(g, low, 0.36 * b), Math.max(b, low * 0.6)]; // (no paint for walls is as pure as a word for a colour, blue least of all)
}

const SHAPES: Record<string, RoofShape> = { flat: 'flat', gabled: 'gabled', gambrel: 'gabled', saltbox: 'gabled', round: 'gabled', hipped: 'hipped', half_hipped: 'hipped', 'hipped-and-gabled': 'hipped', mansard: 'mansard', pyramidal: 'pyramidal', cone: 'pyramidal', dome: 'dome', spherical: 'dome', onion: 'onion', skillion: 'skillion', lean_to: 'skillion', sawtooth: 'flat' };
/** Lands with a monsoon or rain all year, where paint has to last longer than it does. */
const DAMP = /^(IN|BD|LK|NP|MM|TH|VN|KH|LA|PH|ID|MY|PG|NG|GH|CI|BJ|TG|LR|SL|GN|CM|CD|CG|GA|GQ|UG|RW|BI|KE|TZ|MZ|MG|EC|CO|VE|PA|CR|NI|HN|GT|SV|BZ|CU|DO|HT|JM|BR|SR|GY)$/, DRY = /^IN-(RJ|GJ)$/;
/** where the desert's dust lies on every wall, and none stays yellow for long */
const DUSTY = /^(EG|LY|SD|IQ|SY|JO|SA|YE|DZ|TN|PK|AF|IR)$/;
const CHURCH = /^(church|cathedral|chapel|monastery|basilica|religious)$/, TEMPLE = /^(shrine|temple|synagogue|wayside_shrine)$/, EAST = /^(JP|KR|KP|CN|TW|HK|MO|VN|TH|LA|KH|MM|BT|MN|SG)$/, SHED = /^(warehouse|industrial|garage|garages|shed|hangar|barn|farm_auxiliary|carport|stable|sty|cowshed|greenhouse|hut|factory|storage_tank|silo|manufacture|boathouse|outbuilding|agricultural)$/;
const CIVIC = /^(government|townhall|courthouse|library|museum|palace|civic|public|castle|train_station|stadium|grandstand|parliament)$/, HOME = /^(house|detached|semidetached_house|residential|bungalow|cabin|farm|terrace|villa|static_caravan|houseboat)$/, FLATS = /^(apartments|dormitory|hotel|hospital|school|college|university|kindergarten)$/, SHOPPY = /^(retail|commercial|supermarket|kiosk|service|shop)$/;
/** Where a house of prayer with no more said of it is a mosque; and where its minaret is a square tower with a smaller one on top. */
const ISLAM = /^(MA|DZ|TN|LY|EG|EH|MR|SD|SO|DJ|KM|SA|AE|QA|KW|BH|OM|YE|JO|SY|IQ|IR|AF|PK|BD|TR|AZ|TM|UZ|TJ|KG|KZ|ID|MY|BN|MV|SN|ML|NE|GM|GN|XK|PS)$/, MAGHREB = /^(MA|DZ|TN|EH)$/;
/** What the map's words say a house is for; nothing if they don't. */
function useOf(s: Shape, cc: string): string {
  for (const w of [String(s.props.class ?? ''), String(s.props.subtype ?? '')]) {
    if (!w) continue;
    if (w === 'mosque') return 'mosque';
    if (w === 'religious' && ISLAM.test(cc)) return 'mosque';
    if (TEMPLE.test(w) || (w === 'religious' && EAST.test(cc))) return 'temple';
    if (CHURCH.test(w)) return 'church';
    if (CIVIC.test(w)) return 'civic';
    if (SHED.test(w)) return 'shed';
    if (FLATS.test(w)) return 'flats';
    if (HOME.test(w)) return 'house';
    if (SHOPPY.test(w)) return 'shop';
    if (w === 'office') return 'office';
  }
  return '';
}

// what a trade's sign is painted in: photocopy/facades.py's own
/** A wall of raw or tarred boards, and one of painted ones. */
const BOARDS = 15, CLAPS = 17, ASHLAR = 19;
const FASCIA = ['6b1f1a 1f2a24 2a211b 8a4a1c 18181a', 'e3d7bd 3b2a20 2f4a44 d8c4a4 7a4a30', '17261f 1a1a1d 3a1c18 22303f', '1f5a34 a5261d d9a21b 1d4a7a', '141416 e6e3dc 2b2b2d 8a7a68', 'caa9a4 2a2a2c e6e0d4 5a7a7a', '1d3a6a 1f5a4a a5261d e6e3dc', '22303f 7a5a2c 2f4a3a 4a2030 c9b48c', '1a1a1d 3a2c1e 22303f'].map((s) => s.split(' '));
const PLAIN = 'd8d4c8 b9b6ae 8d9194 55585a 2b2b2d 6a4a36 e6e3dc 7d8f99 2f4a55 7a2f28'.split(' ');
/** who else puts up a sign, from upstairs */
const UPSTAIRS = /dent|clinic|school|tutor|language|accountant|real_estate|travel|insurance|photo|yoga|karaoke|dance|music|optometr|chiro|acupunct|agency/;

// ------------------------------------------------------------------------------------------------------------ the outlines

/** A ring without the points that say nothing. */
function plain(p: ArrayLike<number>, tol: number): number[] {
  const q: number[] = [];
  for (let i = 0; i < p.length; i += 2) if (!q.length || Math.hypot(p[i] - q[q.length - 2], p[i + 1] - q[q.length - 1]) > 0.2) q.push(p[i], p[i + 1]);
  while (q.length > 2 && Math.hypot(q[0] - q[q.length - 2], q[1] - q[q.length - 1]) <= 0.2) q.length -= 2;
  for (let go = true; go && q.length > 6;) {
    go = false;
    for (let i = 0; i < q.length && q.length > 6; i += 2) {
      const n = q.length, a = (i + n - 2) % n, b = (i + 2) % n, dx = q[b] - q[a], dz = q[b + 1] - q[a + 1], l = Math.hypot(dx, dz);
      const off = l < 0.01 ? 0 : Math.abs((q[i] - q[a]) * dz - (q[i + 1] - q[a + 1]) * dx) / l;
      if (off < tol) { q.splice(i, 2); go = true; i -= 2; }
    }
  }
  return q;
}

interface Lot { rings: number[][]; x: number; z: number; area: number; around: number; s: Shape; seed: number; far: 0 | 1 | 2; use: string; /** a roof on posts */ open: boolean; /** height the map tells, floors it tells */ told: number; floors: number; from: number; rise: number; roof: RoofShape | null; part: boolean; who: number; group: string; /** one of the steps in which a house goes down a hillside: a floor or two high */ step?: boolean; /** a shop on the main street of an American town */ main?: boolean; /** part of a bridge the map draws as a building, and whether of its body */ span?: { of: Span; body: boolean; first: boolean } }

/** Which building stands on each square of the plan, counted from 1. */
class Floorplan {
  readonly id: Uint16Array;
  readonly n: number;
  readonly half: number;
  readonly cell: number;
  constructor(half: number, cell: number) { this.half = half; this.cell = cell; this.n = Math.ceil((half * 2) / cell); this.id = new Uint16Array(this.n * this.n); }
  at(x: number, z: number): number {
    const i = Math.floor((x + this.half) / this.cell), j = Math.floor((z + this.half) / this.cell);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? 0 : this.id[j * this.n + i];
  }
  /** where the outline's edges cross each row of squares; kept between outlines */
  private readonly cuts: number[][] = [];
  put(rings: number[][], who: number): void {
    const { half, cell, n, id, cuts } = this;
    let j0 = n, j1 = -1;
    for (const p of rings) for (let i = 0, m = p.length, k = m - 2; i < m; k = i, i += 2) {
      const up = p[i + 1] > p[k + 1], lo = up ? k : i, hi = up ? i : k, z0 = p[lo + 1], z1 = p[hi + 1];
      const a = Math.max(0, Math.ceil((z0 + half) / cell - 0.5)), b = Math.min(n - 1, Math.ceil((z1 + half) / cell - 0.5) - 1);
      if (b < a) continue;
      const by = ((p[hi] - p[lo]) / (z1 - z0)) * cell;
      let x = p[lo] + ((a + 0.5) * cell - half - z0) * (by / cell);
      for (let j = a; j <= b; j++, x += by) (cuts[j] ??= []).push(x);
      if (a < j0) j0 = a;
      if (b > j1) j1 = b;
    }
    for (let j = j0; j <= j1; j++) {
      const cut = cuts[j];
      if (!cut?.length) continue;
      if (cut.length === 2) { if (cut[0] > cut[1]) { const t = cut[0]; cut[0] = cut[1]; cut[1] = t; } } else cut.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cut.length; c += 2) {
        const a = Math.max(0, Math.ceil((cut[c] + half) / cell - 0.5)), b = Math.min(n - 1, Math.floor((cut[c + 1] + half) / cell - 0.5));
        for (let i = j * n + a, e = j * n + b; i <= e; i++) id[i] = who;
      }
      cut.length = 0;
    }
  }
}

/** Things by where they are, in squares. */
class Cells<T> {
  private readonly m = new Map<number, T[]>();
  readonly s: number;
  constructor(s: number) { this.s = s; }
  add(x: number, z: number, t: T): void { const k = Math.floor(x / this.s) * 65536 + Math.floor(z / this.s), l = this.m.get(k); if (l) l.push(t); else this.m.set(k, [t]); }
  /** Everything in the squares within `r` of a spot. */
  near(x: number, z: number, r: number, f: (t: T) => void): void {
    const { s, m } = this, i1 = Math.floor((x + r) / s), j1 = Math.floor((z + r) / s);
    for (let i = Math.floor((x - r) / s); i <= i1; i++) for (let j = Math.floor((z - r) / s); j <= j1; j++) { const l = m.get(i * 65536 + j); if (l) for (const t of l) f(t); }
  }
}

function lots(plot: Plot): Lot[] {
  const out: Lot[] = [], parts = new Map<string, Shape[]>();
  for (const s of plot.map.building_part ?? []) { const k = String(s.props.building_id ?? ''); if (k) (parts.get(k) ?? (parts.set(k, []), parts.get(k)!)).push(s); }
  const make = (s: Shape, whole: Shape, part: boolean): Lot | null => {
    if (s.kind !== 3 || s.props.is_underground === true || !s.p.length) return null;
    const p0 = s.p[0], ax = p0[0], az = p0[1];
    if (Math.hypot(ax, az) > plot.reach + 200 && !s.props['@far']) return null;
    const away = Math.hypot(ax, az), tol = away < NEAR ? 0.14 : 0.45, rings = [plain(p0, tol)];
    if (rings[0].length < 6) return null;
    let area = turn(rings[0]), cx = 0, cz = 0;
    if (Math.abs(area) < 5 || (away > NEAR && Math.abs(area) < 24)) return null;
    // the middle of it, and the way round that the walls want
    const o = rings[0];
    for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) { const c = (o[j] - ax) * (o[i + 1] - az) - (o[i] - ax) * (o[j + 1] - az); cx += (o[j] + o[i] - 2 * ax) * c; cz += (o[j + 1] + o[i + 1] - 2 * az) * c; }
    cx = ax + cx / (3 * area); cz = az + cz / (3 * area);
    if (area > 0) flip(o);
    area = Math.abs(area) / 2;
    if (Math.hypot(cx, cz) > plot.reach && !s.props['@far']) return null;
    for (const h of s.p.slice(1)) { const q = plain(h, tol), a = q.length < 6 ? 0 : turn(q) / 2; if (Math.abs(a) < (away < NEAR ? 9 : 60)) continue; if (a < 0) flip(q); rings.push(q); area -= Math.abs(a); }
    const far = Math.hypot(cx, cz), pr = s.props, told = n0(pr.height), from = n0(pr.min_height) || n0(pr.min_floor) * 3.1;
    let round = 0;
    for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) round += Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]);
    return {
      rings, x: cx, z: cz, area, around: round, s, seed: Math.floor(dice(part ? whole.id : s.id) * 4294967296) | 0, far: far < CLOSE ? 0 : far < NEAR ? 1 : 2, use: useOf(whole, plot.kit.cc), open: /^(roof|canopy|shelter|carport)$/.test(String(whole.props.class ?? '')), told: told > 1.5 ? told : 0, floors: Math.min(120, n0(pr.num_floors)),
      from, rise: n0(pr.roof_height), roof: SHAPES[String(pr.roof_shape ?? '')] ?? null, part, who: 0, group: part ? whole.id : s.id,
    };
  };
  for (const s of plot.map.building ?? []) {
    const cls = String(s.props.class ?? '');
    if (cls === 'bridge_structure' || n0(s.props.level) < 0) continue;
    const mine = parts.get(String(s.props.id ?? '')), whole = make(s, s, false);
    if (!whole) continue;
    if (mine?.length) {
      const got = mine.map((q) => make(q, s, true)).filter((q): q is Lot => !!q), low = got.filter((q) => q.from < 1), cover = low.reduce((a, q) => a + q.area, 0) / whole.area;
      for (const q of got) if (!q.told && q.floors) q.told = q.floors * 3.3;
      const h = got.filter((q) => q.told).map((q) => q.told);
      if (got.length && h.length) {
        for (const q of got) if (!q.told) q.told = Math.max(q.from + 2.5, whole.told && q.from < 1 ? Math.min(whole.told, Math.max(...h)) : Math.min(...h));
        const level = Math.min(...mine.map((q) => n0(q.props.level))), bed = got.filter((q) => q.from < 1 && n0(q.s.props.level) === level), bridge = whole.far < 2 ? spanning(plot, whole.rings[0], bed.map((q) => ({ ring: q.rings[0], told: q.told, flat: q.roof !== 'skillion' }))) : null;
        if (bridge) for (const q of got) q.span = { of: bridge, body: bed.includes(q), first: q === bed[0] };
        if (cover > 0.55) { out.push(...got); continue; }
        // the parts are only what rises over it: the outline stands under them
        const body = low.length ? Math.min(...low.map((q) => q.told)) : Math.min(...got.map((q) => (q.from > 2 ? q.from : q.told)));
        whole.told = Math.min(whole.told || Infinity, Math.max(body, 3)); whole.floors = 0; whole.roof = 'flat'; whole.part = true;
        // (from its roof up: lower down their walls would lie in the outline's own)
        out.push(whole);
        for (const q of got) if (q.told > whole.told + 0.4) { q.from = Math.max(q.from, whole.told); out.push(q); }
        continue;
      }
    }
    out.push(whole);
  }
  // the count of a house is two bytes in the files: the nearest have it
  if (out.length > 65000) { out.sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z); out.length = 65000; }
  return out;
}
/** What of an outline lies between two lines: `from` to `to` metres along (ux, uz). */
function slab(p: number[], ux: number, uz: number, from: number, to: number): number[] {
  for (const [s, lim] of [[1, from], [-1, -to]]) {
    const q: number[] = [], f = (i: number): number => s * (p[i] * ux + p[i + 1] * uz) - lim;
    for (let i = 0, n = p.length; i < n; i += 2) {
      const j = (i + 2) % n, a = f(i), b = f(j);
      if (a >= 0) q.push(p[i], p[i + 1]);
      if (a >= 0 !== b >= 0) { const t = a / (a - b); q.push(p[i] + (p[j] - p[i]) * t, p[i + 1] + (p[j + 1] - p[i + 1]) * t); }
    }
    p = q;
    if (p.length < 6) return [];
  }
  return p;
}
/** The kinds of houses an old town is known by, those that make up its streets, and how high the highest of each is. */
function own(kit: Kit): Map<string, number> {
  const K = kit.houses.filter((k) => (k.where === 'centre' || k.where === 'street') && k.use !== 'tower' && k.use !== 'church' && k.use !== 'civic'), sum = new Map<string, number>(), top = new Map<string, number>();
  let whole = 0;
  for (const k of K) { sum.set(k.family, (sum.get(k.family) ?? 0) + k.share); whole += k.share; }
  for (const k of K) if (sum.get(k.family)! > 0.15 * whole) top.set(k.family, Math.max(top.get(k.family) ?? 0, bodyOf(k)));
  return top;
}
/** Old towns are low, and most heights in them were guessed from space, where a narrow court between tall eaves looks like a roof. A height far over
 *  what is built there is not believed, unless somebody counted the floors: such a house is as high as those round it. */
function lowered(all: Lot[], plot: Plot): void {
  // (nor is a house of one room six floors high, unless the map says what it is: that was a mast, a tree or its neighbour)
  for (const l of all) if (!l.part && !l.floors && !l.use && !l.s.props['@name'] && l.told > 11 && l.told > 1.7 * Math.sqrt(l.area) + 2) l.told = 0;
  // (and nobody lives or works in a needle, whatever its name)
  for (const l of all) if (!l.part && /^(house|flats|shop|office|shed)?$/.test(l.use) && l.told > 14 && l.told > 5 * Math.sqrt(l.area)) l.told = l.floors && l.floors * 3.2 < 5 * Math.sqrt(l.area) ? l.floors * 3.2 : 0;
  const most = Math.max(0, ...own(plot.kit).values());
  if (!most) return;
  for (const l of all) if (!l.part && !l.floors && !l.s.props['@name'] && l.told > 1.2 * most + 1 && l.area < 2500) l.told = 0;
}

/** The shops of an American town that stand at the pavement with others beside them: a Main Street, not a row of stores behind its parking. */
function main(all: Lot[], plot: Plot, streets: Cells<Line>): void {
  if (!/^(US|CA)$/.test(plot.kit.cc) || !plot.kit.houses.some((k) => k.use === 'shop' && k.roof === 'flat')) return;
  const doors = new Cells<[number, number]>(32), got: [Lot, number][] = [];
  for (const s of plot.map.place ?? []) if (s.p[0]) doors.add(s.p[0][0], s.p[0][1], [s.p[0][0], s.p[0][1]]);
  for (const l of all) {
    if (l.far > 1 || l.part || l.open || l.from > 1 || l.area < 70 || l.area > 3000 || !/^(house|flats|shop|office|)$/.test(l.use) || l.told > 21 || l.floors > 6 || (l.roof && l.roof !== 'flat')) continue;
    const o = l.rings[0];
    let near = false, trade = 0;
    for (let i = 0; i < o.length && !near; i += 2) streets.near(o[i], o[i + 1], 24, (s) => { near ||= offLine(s, o[i], o[i + 1]) < s.half + 10; });
    if (near) doors.near(l.x, l.z, 60, ([x, z]) => { if (inside(o, x, z) || rim(o, x, z) < 6) trade++; });
    if (near && trade) got.push([l, trade]);
  }
  // (one shop by itself in a street of homes is a house with a shop in it)
  for (const [l] of got) l.main = got.reduce((n, [q, m]) => n + (Math.hypot(q.x - l.x, q.z - l.z) < 75 ? Math.min(m, 1 + q.area / 150) : 0), 0) > 4;
}
const offLine = (s: Line, x: number, z: number): number => { const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t); };
const rim = (o: number[], x: number, z: number): number => { let d = Infinity; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) d = Math.min(d, offLine({ ax: o[j], az: o[j + 1], bx: o[i], bz: o[i + 1], half: 0 }, x, z)); return d; };
const inside = (o: number[], x: number, z: number): boolean => { let is = false; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) if (o[i + 1] > z !== o[j + 1] > z && x < ((o[j] - o[i]) * (z - o[i + 1])) / (o[j + 1] - o[i + 1]) + o[i]) is = !is; return is; };

/** Houses round a yard that the map draws as one ring (Cusco has whole blocks of them): one beside the other along its street and its back, and wings between. */
function wings(l: Lot): Lot[] | null {
  if (l.far > 1 || l.part || l.open || l.from > 1 || l.area < 260 || l.area > 7000 || l.told > 15 || l.floors > 4 || !/^(house|flats|shop|)$/.test(l.use) || l.s.props['@name']) return null;
  const o = l.rings[0], yard = l.rings.slice(1).reduce((a, b) => (Math.abs(turn(b)) > Math.abs(turn(a)) ? b : a));
  if (Math.abs(turn(yard)) / 2 < 30) return null;
  let L = 0, ux = 1, uz = 0;
  for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length, d = Math.hypot(o[j] - o[i], o[j + 1] - o[i + 1]); if (d > L) { L = d; ux = (o[j] - o[i]) / d; uz = (o[j + 1] - o[i + 1]) / d; } }
  const span = (p: number[]): [number, number, number, number] => { const q: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < p.length; i += 2) { const a = p[i] * ux + p[i + 1] * uz, b = p[i + 1] * ux - p[i] * uz; q[0] = Math.min(q[0], a); q[1] = Math.max(q[1], a); q[2] = Math.min(q[2], b); q[3] = Math.max(q[3], b); } return q; };
  const [a0, a1, b0, b1] = span(o), h = span(yard), ha0 = Math.max(h[0], a0 + 4.5), ha1 = Math.min(h[1], a1 - 4.5), hb0 = Math.max(h[2], b0 + 4.5), hb1 = Math.min(h[3], b1 - 4.5);
  if (a1 - a0 < 20 || ha1 - ha0 < 3 || hb1 - hb0 < 3) return null;
  const got: Lot[] = [], put = (p0: number, p1: number, q0: number, q1: number, along: boolean): void => {
    const W = along ? p1 - p0 : q1 - q0, m = Math.max(1, Math.round(W / (9 + 4 * dice(l.group, 'wing', got.length))));
    for (let k = 0; k < m; k++) {
      const at = (i: number): number => (i <= 0 ? -1 : i >= m ? W + 1 : (W * (i + 0.4 * (dice(l.group, 'wing', got.length - k, i) - 0.5))) / m), edge = (v: number, lo: number, hi: number, open0: boolean, open1: boolean): number => (v < 0 ? (open0 ? lo - 1 : lo) : v > hi - lo ? (open1 ? hi + 1 : hi) : lo + v);
      const [c0, c1] = along ? [edge(at(k), p0, p1, true, true), edge(at(k + 1), p0, p1, true, true)] : [p0, p1], [d0, d1] = along ? [q0, q1] : [edge(at(k), q0, q1, false, false), edge(at(k + 1), q0, q1, false, false)];
      const one = slab(o, ux, uz, c0, c1), two = one.length < 6 ? one : slab(one, -uz, ux, d0, d1), r = two.length < 6 ? two : plain(two, 0.14), area = r.length < 6 ? 0 : Math.abs(turn(r)) / 2;
      if (area < 14) continue;
      let x = 0, z = 0, around = 0;
      for (let i = 0; i < r.length; i += 2) { const e = (i + 2) % r.length; x += r[i]; z += r[i + 1]; around += Math.hypot(r[e] - r[i], r[e + 1] - r[i + 1]); }
      const n = got.length;
      got.push({ ...l, rings: [r], x: x / (r.length / 2), z: z / (r.length / 2), area, around, seed: Math.floor(dice(l.group, 'plot', n) * 4294967296) | 0, told: l.told * (0.9 + 0.22 * dice(l.group, 'high', n)), rise: 0, group: `${l.group}/w${n}` });
    }
  };
  put(a0, a1, b0 - 1, hb0, true); put(a0, a1, hb1, b1 + 1, true); put(a0 - 1, ha0, hb0, hb1, false); put(ha1, a1 + 1, hb0, hb1, false);
  return got.length > 2 ? got : null;
}

/** A street of shops was built house by house, and where the map draws a length of it as one outline there still stand several side by side, each with
 *  its own front, windows and roof. */
function plots(all: Lot[], plot: Plot): Lot[] {
  const doors = (plot.map.place ?? []).map((s) => s.p[0]).filter((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < 560), out: Lot[] = [];
  const lively = plot.living === 'city' && BUSTLE.test(plot.kit.cc); // (there hardly a shop is on the map)
  if (!doors.length && !plot.old && !lively) return all;
  const doorsBy = new Cells<ArrayLike<number>>(32);
  for (const p of doors) doorsBy.add(p[0], p[1], p);
  const ways = new Cells<Line>(32);
  for (const q of plot.map.segment ?? []) if (q.kind === 2 && /^(primary|secondary|tertiary|residential|unclassified|pedestrian|living_street)$/.test(String(q.props.class))) for (const p of q.p) for (let i = 2; i < p.length; i += 2) if (Math.hypot(p[i], p[i + 1]) < 500) for (let t = 0, m = Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 24); t < m; t++) ways.add(p[i - 2] + ((p[i] - p[i - 2]) * (t + 0.5)) / m, p[i - 1] + ((p[i + 1] - p[i - 1]) * (t + 0.5)) / m, { ax: p[i - 2], az: p[i - 1], bx: p[i], bz: p[i + 1], half: 0 });
  /** Does a street run along the long side of it? (Hanoi's houses are as long, and stand with their narrow end to it.) */
  const along = (x: number, z: number, ux: number, uz: number, deep: number): boolean => {
    let is = false;
    ways.near(x, z, deep / 2 + 26, (w) => { const L = Math.hypot(w.bx - w.ax, w.bz - w.az) || 1; if (Math.abs(((w.bx - w.ax) * ux + (w.bz - w.az) * uz) / L) > 0.9 && offLine(w, x, z) < deep / 2 + 14) is = true; });
    return is;
  };
  for (const l of all) {
    const o = l.rings[0], round_ = (plot.old || lively) && l.rings.length > 1 ? wings(l) : null;
    if (round_) { out.push(...round_); continue; }
    if ((plot.living === 'suburb' && !l.main) || l.far > 1 || l.part || l.open || l.from > 1 || l.rings.length > 1 || l.area < (plot.living === 'city' || plot.old ? 100 : 200) || l.area > (plot.old || lively ? 7000 : 3000) || (lively && l.told > 25) || !(l.main || /^(house|flats|shop)$/.test(l.use) || (!l.use && (lively || plot.old || (plot.living === 'city' && l.told < 17)))) || l.told > (lively ? 25 : 21) || l.floors > (lively ? 7 : 6) || l.s.props['@name']) { out.push(l); continue; }
    let L = 0, ux = 1, uz = 0;
    for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length, dx = o[j] - o[i], dz = o[j + 1] - o[i + 1], d = Math.hypot(dx, dz); if (d > L) { L = d; ux = dx / d; uz = dz / d; } }
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let i = 0; i < o.length; i += 2) { const a = o[i] * ux + o[i + 1] * uz, b = o[i + 1] * ux - o[i] * uz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const long = a1 - a0, deep = b1 - b0, block = (lively || plot.old) && deep > 26;
    const front = (plot.living === 'city' || plot.old) && long > 17 && deep > 5.5 && l.area > 0.55 * long * deep && along((a0 + a1) / 2 * ux - (b0 + b1) / 2 * uz, (a0 + a1) / 2 * uz + (b0 + b1) / 2 * ux, ux, uz, deep);
    if ((deep > 42 && !block) || long < 0.8 * deep || (!front && (long < 21 || l.area < 200 || l.area < (block ? 0.6 : 0.78) * long * deep))) { out.push(l); continue; }
    if (!plot.old && !lively) {
      let n = 0;
      doorsBy.near(((a0 + a1) / 2) * ux - ((b0 + b1) / 2) * uz, ((a0 + a1) / 2) * uz + ((b0 + b1) / 2) * ux, (long + deep) / 2 + 8, ({ 0: x, 1: z }) => { const a = x * ux + z * uz, b = z * ux - x * uz; if (a > a0 - 3 && a < a1 + 3 && b > b0 - 4 && b < b1 + 4) n++; });
      if (n < (long > 40 && l.use !== 'flats' ? 1 : 2)) { out.push(l); continue; }
    }
    const m = Math.max(2, Math.round(long / (Math.max(l.told, 3.2 * l.floors) > 14 && lively ? 13 + 8 * dice(l.group, 'plot') : 8 + 4 * dice(l.group, 'plot')))), cut = (k: number): number => (k <= 0 ? a0 - 1 : k >= m ? a1 + 1 : a0 + (long * (k + 0.5 * (dice(l.group, 'cut', k) - 0.5))) / m), got: Lot[] = [];
    // (a whole block drawn as one: houses back to back, as deep as each has light for)
    const low = (q: number): boolean => dice(l.group, 'low', q) < 0.28;
    const rows = block ? Math.max(2, Math.round(deep / 17)) : 1;
    for (let q = 0; q < m * rows; q++) {
      const k = q % m, j = (q - k) / m, one = slab(o, ux, uz, cut(k), cut(k + 1)), strip = rows > 1 && one.length > 5 ? slab(one, -uz, ux, j ? b0 + (deep * j) / rows : b0 - 1, j < rows - 1 ? b0 + (deep * (j + 1)) / rows : b1 + 1) : one;
      const r = strip.length < 6 ? strip : plain(strip, 0.14), area = r.length < 6 ? 0 : Math.abs(turn(r)) / 2;
      if (area < 12) continue;
      let x = 0, z = 0, around = 0;
      for (let i = 0; i < r.length; i += 2) { const e = (i + 2) % r.length; x += r[i]; z += r[i + 1]; around += Math.hypot(r[e] - r[i], r[e + 1] - r[i + 1]); }
      got.push({ ...l, rings: [r], x: x / (r.length / 2), z: z / (r.length / 2), area, around, seed: Math.floor(dice(l.group, 'plot', q) * 4294967296) | 0, floors: l.floors > 2 && low(q) ? l.floors - 1 : l.floors, told: l.floors ? l.told - (l.floors > 2 && low(q) ? l.told / (l.floors + 0.4) : 0) : l.told * (0.92 + 0.2 * dice(l.group, 'high', q)), rise: 0, group: `${l.group}/p${q}` });
    }
    out.push(...(got.length > 1 ? got : [l]));
  }
  return out;
}

/** Floors of one step of a hillside house: one where they build low, more where houses are towers. */
function high(plot: Plot): number {
  const f = plot.kit.houses.filter((k) => k.use === 'house' && k.where !== 'country' && k.where !== 'edge').map((k) => k.floors).sort((a, b) => a - b);
  return Math.max(1, (f[f.length >> 1] ?? 2) - 1);
}
/** On a hillside nobody builds one block from the lowest corner to a roof as high as the highest: the house goes down it in steps, each a floor
 *  or two on its own ground, and what the map draws as one long outline there is several houses side by side. */
function terraces(all: Lot[], plot: Plot): Lot[] {
  const flat = plot.kit.houses.filter((k) => k.roof === 'flat').length > 0.4 * plot.kit.houses.length, out: Lot[] = [], tall = high(plot);
  for (const l of all) {
    const o = l.rings[0];
    if (l.far > 1 || l.part || l.open || l.from > 1 || l.area < 34 || l.use === 'church' || l.use === 'civic' || l.use === 'mosque' || l.area > 2500) { out.push(l); continue; }
    // how the ground falls under it, by all its corners and the middles of its walls
    let lo = Infinity, hi = -Infinity, xx = 0, xz = 0, zz = 0, xy = 0, zy = 0, mean = 0;
    const at: [number, number, number][] = [];
    for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length; for (const [x, z] of [[o[i], o[i + 1]], [(o[i] + o[j]) / 2, (o[i + 1] + o[j + 1]) / 2]]) { const y = plot.ground(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); mean += y; at.push([x - l.x, z - l.z, y]); } }
    const fall = hi - lo;
    if (fall < Math.max(flat ? 3.2 : 5.6, 3.2 * tall)) { out.push(l); continue; }
    mean /= at.length;
    for (const [x, z, y] of at) { xx += x * x; xz += x * z; zz += z * z; xy += x * (y - mean); zy += z * (y - mean); }
    const det = xx * zz - xz * xz || 1, gx = (xy * zz - zy * xz) / det, gz = (zy * xx - xy * xz) / det, G = Math.hypot(gx, gz);
    if (G < 0.12) { out.push(l); continue; }
    // the steps run with the wall that lies most nearly along the slope
    let ux = gx / G, uz = gz / G, best = 0.8;
    for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length, dx = o[j] - o[i], dz = o[j + 1] - o[i + 1], L = Math.hypot(dx, dz); if (L > 3) for (const [a, b] of [[dx / L, dz / L], [-dx / L, -dz / L], [-dz / L, dx / L], [dz / L, -dx / L]]) { const c = (a * gx + b * gz) / G; if (c > best) { best = c; ux = a; uz = b; } } }
    const reach = (ax: number, az: number): [number, number] => { let a = Infinity, b = -Infinity; for (let i = 0; i < o.length; i += 2) { const v = o[i] * ax + o[i + 1] * az; a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; };
    const [a0, a1] = reach(ux, uz), [b0, b1] = reach(-uz, ux), n = Math.max(2, Math.min(9, Math.round(fall / (3 * tall)), Math.floor((a1 - a0) / 3.2))), m = b1 - b0 > 13 ? Math.round((b1 - b0) / 8) : 1, got: Lot[] = [];
    if (a1 - a0 < 6.4) { out.push(l); continue; }
    for (let j = 0; j < m; j++) {
      const jog = m > 1 ? (dice(l.group, 'jog', j) - 0.5) * 0.7 * ((a1 - a0) / n) : 0; // neighbours' steps do not line up
      for (let i = 0; i < n; i++) {
        const cut = (k: number): number => (k <= 0 ? a0 - 1 : k >= n ? a1 + 1 : a0 + ((a1 - a0) * k) / n + jog), strip = slab(slab(o, ux, uz, cut(i), cut(i + 1)), -uz, ux, j ? b0 + ((b1 - b0) * j) / m : b0 - 1, j < m - 1 ? b0 + ((b1 - b0) * (j + 1)) / m : b1 + 1);
        const r = strip.length < 6 ? strip : plain(strip, 0.14), area = r.length < 6 ? 0 : Math.abs(turn(r)) / 2;
        if (area < 5) continue;
        let x = 0, z = 0, around = 0;
        for (let k = 0; k < r.length; k += 2) { const q = (k + 2) % r.length; x += r[k]; z += r[k + 1]; around += Math.hypot(r[q] - r[k], r[q + 1] - r[k + 1]); }
        got.push({ ...l, rings: [r], x: x / (r.length / 2), z: z / (r.length / 2), area, around, seed: Math.floor(dice(l.group, i, j) * 4294967296) | 0, told: 0, floors: 0, rise: 0, group: `${l.group}/${i}/${j}`, step: true });
      }
    }
    out.push(...(got.length > 1 ? got : [l]));
  }
  return out;
}
function flip(p: number[]): void { const q = Float64Array.from(p); back(q); for (let i = 0; i < p.length; i++) p[i] = q[i]; }

// ------------------------------------------------------------------------------------------------------------ which house of the kit

type Part_ = KitHouse['where'];
const PLACES: Part_[] = ['centre', 'street', 'edge', 'country'];

/** What each lot is told by those round it: how thickly it is built there, and how high the houses are that somebody has measured. */
interface Company { where: number; high: number; sure: number }
function company(all: Lot[]): Company[] {
  const cells = new Cells<Lot>(50), sums = new Map<number, { n: number; area: number; h: number; w: number }>(), key = (i: number, j: number) => i * 65536 + j;
  for (const l of all) {
    if (l.part && l.from > 1) continue;
    cells.add(l.x, l.z, l);
    const k = key(Math.floor(l.x / 50), Math.floor(l.z / 50)), s = sums.get(k) ?? { n: 0, area: 0, h: 0, w: 0 };
    s.n++; s.area += l.area;
    sums.set(k, s);
  }
  return all.map((l) => {
    let n = 0, area = 0, h = 0, w = 0;
    const i = Math.floor(l.x / 50), j = Math.floor(l.z / 50);
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { if (a * a + b * b > 10) continue; const s = sums.get(key(i + a, j + b)); if (s) { n += s.n; area += s.area; } }
    if (!l.told && !l.floors) cells.near(l.x, l.z, 60, (q) => {
      const t = q.told || (q.floors ? q.floors * 3.2 + 0.6 : 0);
      if (!t || q.use === 'church' || q.use === 'civic' || t > 40) return;
      const d = Math.hypot(q.x - l.x, q.z - l.z), s = 1 / (1 + (d / 35) ** 2) / (1 + 1.5 * Math.abs(Math.log(q.area / l.area)));
      h += t * s; w += s;
    });
    const cover = area / 82500; // the squares counted are this many metres
    return { where: n < 26 && cover < 0.3 ? 3 : cover > 0.36 || n > 140 ? 0 : cover > 0.13 || n > 60 ? 1 : 2, high: w ? h / w : 0, sure: Math.min(1, w) };
  });
}

/** The kit's own house for a lot. */
const RAW = /^(unfinished|raw|bare) brick/, EARTH = /^(medina|arid earth|adobe|kasbah|sahel|mud)/, CLAD = /^iron clad/;
/** Houses that say where one is, in countries whose streets are otherwise full of plain walls that could stand anywhere. */
const OWN = /^(half timbered|machiya|iron clad house|iron hill house|falu cottage|nordic timber|shophouse|yellow shophouse|brazilian colonial|colonial town|hanok|khmer row house|swahili house|ottoman house|spanish main house|creole house|canal house|flemish house|log izba|medina)/;
/** the shops of the streetcar streets out West: boards behind a false front, painted, a floor or two */
const STORE = /^west storefront$/;
/** and rows that a quarter is known by and mostly made of: a first view looks for them, though nobody has to sow them */
const FAMED = /^(brownstone|west storefront|hanse brick house|brussels house|brussels brick|tenement|painted tenement|terrace lace|sf victorian|sf edwardian|london stucco|bath stone terrace|haussmann|pera house|creole townhouse|gruenderzeit)$/;
function chooser(plot: Plot) {
  const K = plot.kit.houses.filter((k) => k.facts.length > 60), fam = K.map((k) => dice(k.family) * 4294967296 | 0), bureau = K.map((k) => k.use !== 'tower' && ((k.facts[3] === ASHLAR && k.facts[0] > 0.35) || /office|curtain|loft|modern/.test(k.family))), wall = K.map((k) => bodyOf(k)), any = new Set(K.map((k) => k.use));
  const at = K.map((k) => PLACES.indexOf(k.where)), many = new Map<string, number>(), size = K.map((k) => Math.log(Math.max(k.area, 4)));
  // how common a house is there, and how common its family: a few new blocks do not make an old town a new one
  // (and what is common among the houses of two floors says nothing of the tall ones: each has a count of its own)
  const TALL = 12, kin = (k: KitHouse, i: number): string => `${k.family}/${k.where}/${wall[i] > TALL}`, sort = (k: KitHouse, i: number): string => `${k.where}/${wall[i] > TALL}`;
  K.forEach((k, i) => { for (const w of [kin(k, i), sort(k, i)]) many.set(w, (many.get(w) ?? 0) + k.share); });
  // how high people go on building in each manner: bare brick and mud end after a few floors, and what is taller is something else
  const known = plot.old ? own(plot.kit) : null;
  // (an American Main Street is of brick, but for the hot Southwest's, which its kit shows plastered)
  const flats = K.filter((k) => k.use === 'shop' && k.roof === 'flat'), bricky = flats.filter((k) => k.facts[3] === BRICK).length >= 0.5 * flats.length ? -1.2 : 0, wooden = K.some((k) => STORE.test(k.family));
  // (among the shops of a town's middle walls get their render and paint: bare brick is for the streets where people build their own)
  const raw = K.some((k) => RAW.test(k.family)) && plot.living === 'city' ? (plot.map.place ?? []).filter((q) => q.kind === 1).map((q) => q.p[0]) : [];
  const most = new Map<string, number>();
  K.forEach((k, i) => most.set(k.family, Math.max(most.get(k.family) ?? 0, wall[i])));
  const [ex, ez] = plot.frame.corner, like = K.map((k, i) => { const all = many.get(sort(k, i))!; return -0.3 * Math.log(k.share / all + 0.004) - 0.45 * Math.log(many.get(kin(k, i))! / all + 0.004); });
  const says = K.map((k, i) => OWN.test(k.family) && many.get(kin(k, i))! > 0.03 * many.get(sort(k, i))!), named = [...new Set(K.filter((_, i) => says[i]).map((k) => k.family))];
  // (how high a house in the middle of such a town usually is: where nobody has measured one, it is not taken for a box of one floor among tall ones. One stood on Istanbul's grandest street)
  const mids = K.map((k, i) => [wall[i], k.share, k] as const).filter(([, , k]) => k.where === 'centre' && /^(house|flats|shop)$/.test(k.use)).sort((a, b) => a[0] - b[0]), whole = mids.reduce((n, q) => n + q[1], 0);
  let usual = 0;
  for (let i = 0, n = 0; i < mids.length; i++) { n += mids[i][1]; usual = mids[i][0]; if (n > 0.68 * whole) break; }
  return (l: Lot, c: Company, flat: boolean, party: number, beside: KitHouse[] = []): KitHouse => {
    const la = Math.log(l.area), block = (Math.floor((l.x - ex) / 70) * 7919 + Math.floor((l.z - ez) / 70)) | 0, h = l.told || (l.floors ? l.floors * 3.2 : 0), guess = h || c.high, sure = h ? 1 : 0.35 * c.sure, high = h > 45 && any.has('tower');
    const want = l.main ? 'shop' : l.use === 'office' ? (h > 34 ? 'tower' : 'flats') : l.use === 'mosque' ? 'church' : l.use === 'temple' ? (EAST.test(plot.kit.cc) ? 'house' : 'church') : l.use, pitched = l.roof ? l.roof !== 'flat' : l.use === 'temple';
    const cell = (Math.floor((l.x - ex) / 30) * 7919 + Math.floor((l.z - ez) / 30)) | 0, here = c.where < 2 && plot.living !== 'country' && roll(cell, 71) < 0.55, lead = named[Math.floor(roll(cell, 72) * named.length)];
    let shops = 0;
    for (const q of raw) if ((q[0] - l.x) ** 2 + (q[1] - l.z) ** 2 < 4900) shops++;
    let best = Infinity, who = 0;
    for (let i = 0; i < K.length; i++) {
      const k = K[i], u = k.use;
      // (a tower is not picked by what is common in the old streets round it, nor by the ground it covers: its likes stand in every part of a big city)
      let s = high && u === 'tower' ? 0.25 * like[i] + tallest(k.family, guess, l.seed) : like[i] + 1.1 * Math.min(2.6, Math.abs(la - size[i])) + 0.75 * Math.abs(at[i] - c.where);
      // (on an old town's main street its own kind of house is built a floor or two higher)
      const own_ = guess > wall[i] && (known?.has(k.family) ? guess < 15.5 : here && says[i] && l.area < 700 && k.family === lead && guess < Math.min(17.5, 1.7 * most.get(k.family)!)) ? 0.4 : 1;
      if (guess && !(high && u === 'tower')) s += (0.7 * own_ * sure * Math.min(14, Math.abs(guess - wall[i]))) / Math.max(2.2, guess * 0.16);
      if (guess > 1.6 * most.get(k.family)! + 2.5) s += (high && u !== 'tower' ? 12 : 3) * (high && u === 'tower' ? 0 : sure);
      // (in an old town a broad house is a bigger one of its own kind, not a block of flats)
      if (known?.size && !known.has(k.family) && h < 1.4 * Math.max(...known.values()) && (u === 'house' || u === 'flats' || u === 'shop')) s += 5;
      // (nobody piled up earth and lime for five floors and more: what is that high among them was poured in the last sixty years)
      if (!h && c.where === 0 && plot.living === 'city' && !l.part && l.area > 45) s += (2.2 * Math.max(0, 0.62 * (guess || usual) - wall[i])) / Math.max(2.5, 0.2 * (guess || usual));
      if (shops > 5 && RAW.test(k.family)) s += Math.min(4, 0.4 * shops);
      if (h > 13.5 && EARTH.test(k.family)) s += 6 + (known?.size ? 5 : 0);
      if (guess > 12 && c.where < 2 && (k.facts[3] === BOARDS || k.facts[3] === CLAPS) && !l.part) s += 5; // (no fire brigade lets a town build five floors of boards)
      if (guess > 10.5 && CLAD.test(k.family)) s += 5; // (nor hangs iron sheets on a frame of more than three)
      if (u === 'tower' && guess < 34 && l.area < 6000) s += 4; // (a block of eight floors in an old street is an old one)
      if (high && u === 'tower') s -= 3;
      // (a great hall in the thick of a town is a market or a department store: works are out where there is room)
      else if (want && any.has(want)) { if (u !== want) s += want === 'church' || want === 'shed' || want === 'civic' ? 6 : u === 'church' || u === 'civic' || u === 'shed' ? 6 : 1; }
      else if (u === 'church' || u === 'civic') s += 9; else if (u === 'shed') s += (c.where > 0 && l.area > (c.where > 1 ? 1500 : 5000)) || (l.area < 26 && c.where > 1) ? 0.6 : c.where < 2 ? 6 : 3.4; else if (u === 'tower') s += (h || guess) > 30 ? 0 : 8;
      if (want === 'house' && u === 'flats' && l.area < 260) s += 1.5;
      // (the shops of a small American town are of brick behind a cornice, whatever its houses are of)
      if (l.main) s += STORE.test(k.family) ? -1.1 : (u === 'shop' ? 0 : 2) + (k.roof === 'flat' ? 0 : 5) + (k.facts[3] === BRICK ? (wooden ? 0.5 : bricky) : k.facts[3] === BOARDS || k.facts[3] === CLAPS ? 4 : 0);
      // (what stands on a whole plot of a city's middle, five floors and more, and is nobody's home, was built for offices: in pale stone or the plain grids of later)
      if (bureau[i] && l.area > 350 && guess > 13 && guess < 45 && (l.use === 'office' || l.use === 'shop' || !l.use) && plot.living === 'city') s -= 1.3;
      if (l.use === 'temple' && want === 'house' && k.roof === 'flat') s += 9;
      if (flat ? k.roof !== 'flat' : pitched && k.roof === 'flat') s += 0.7; else if (l.roof && k.roof === l.roof) s -= 0.5;
      if (k.row !== party > 0.18) s += 0.4;
      // (in a town's middle hardly two that lean on each other are of one builder and one year)
      for (const q of beside) s += q === k ? 1.6 : q.family === k.family ? 0.3 : 0;
      // (in a town's middle one of them stands in every stretch of thirty metres or so)
      if (here && says[i]) s -= (k.family === lead ? 2.1 : 0.5) * (l.area > 700 ? 0 : 1); // (a block of flats is no farmhouse of the old kind, however broad)
      s += 0.9 * roll(fam[i], block) + 0.8 * roll(l.seed, i + 100);
      if (s < best) { best = s; who = i; }
    }
    return K[who];
  };
}
/** Where a house on a slope stands on a foot of rough stone, as the page draws one that has over 60 cm of it; elsewhere its wall goes down to the ground. */
const FIELDSTONE = /^(IT|SM|ES|PT|AD|GR|CY|MT|TR|FR|MC|CH|AT|LI|HR|SI|ME|AL|XK|MK|BA|RS|BG|GE|AM|MA|DZ|GB|IE|NO|IS|FO|NP|BT|PE|BO|LB|IL|PS|JO|YE)$/;
/** Of a hundred houses in a town, how many have a flat roof to sit and hang the washing on, where most do. Who draws a map writes down the pitched ones, so its own
 *  counts say half as many. */
const TERRACES: [RegExp, number][] = [
  [/^(EG|LY|SA|AE|QA|KW|BH|OM|YE|JO|SY|IQ|PS|DZ|TN|MA|EH|MR|MT|HK|PR)$/, 0.96], [/^(IN|PK|IR|AF|MX|PE|SN|ML|BF|NE|TD|SD|SO|DJ|CV)$/, 0.92], [/^(BD|NP|IL|LB|DO)$/, 0.9],
  [/^(GR|CY|CU|CN|TW|KR|EC|BO|GT|HT|SG)$/, 0.82], [/^(VN|KH|SV)$/, 0.62],
];
function terraced(plot: Plot): number {
  const cc = plot.kit.cc, { lat, lon } = plot.frame;
  if (plot.living === 'country') return 0;
  if (plot.old) { // (its own kit says it better than its country: Lijiang is all tiles, in a land of flat roofs)
    const known = own(plot.kit);
    let flat = 0, all = 0;
    for (const k of plot.kit.houses) if (known.has(k.family)) { all += k.share; if (k.roof === 'flat') flat += k.share; }
    return all && flat < 0.3 * all ? 0 : TERRACES.find(([c]) => c.test(cc))?.[1] ?? 0;
  }
  // (the rainy coast of Kerala and Goa is tiled, and so are the hills)
  if (cc === 'IN' && ((lat < 16 && lon < 76.7) || lat > 30.9 || lon > 91)) return 0.35;
  return TERRACES.find(([c]) => c.test(cc))?.[1] ?? 0;
}
/** Walls that are painted or rendered, and so may have any colour. */
const PAINTED = new Set([17, 18, 23]), BRICK = 16, RENDER = 18;
/** Towns of one color: Marrakech is rose by law, Fes the ochre of its lime. */
const ONE_HUE = /^(rose walk-up|medina (rose|ochre))$/;
/** What walls were seen to be painted hereabouts. Where a town keeps to one colour, as Santorini does to white, it is left at that. */
function paints(kit: Kit): { weight: number; pick: (u: number) => number[] | null } {
  const own = kit.houses.filter((k) => PAINTED.has(k.facts[3]) && k.use !== 'tower').map((k) => [0, 1, 2].map((q) => Math.sqrt(k.facts[q]))), h = kit.hues;
  if (!h?.pot.length || own.length < 5) return { weight: 0, pick: () => null };
  const mid = [0, 1, 2].map((q) => own.reduce((a, c) => a + c[q], 0) / own.length), off = (c: number[]): number => Math.hypot(...c.map((v, q) => v - mid[q])), spread = own.reduce((a, c) => a + off(c), 0) / own.length;
  // where they build in brick, there or not far off, a wall that people called brown or dark red is one, and no paint
  const bricks = kit.houses.filter((k) => k.facts[3] === BRICK).length > 0.2 * kit.houses.length, north = /^(FR|BE|LU|NL|DE|DK|PL|CZ)$/.test(kit.cc), clay = ([r, g, b]: number[]): boolean => (bricks || north) && r > g && g > b && b * b < 0.62 * r * r && 0.3 * r * r + 0.6 * g * g + 0.1 * b * b < (north ? 0.37 : 0.3);
  // (in Japan and Korea a wall that somebody called blue is a grayish tile: full blues and greens are a shop's there, not a house's)
  const loud = ([r, g, b]: number[]): boolean => /^(JP|KR)$/.test(kit.cc) && Math.max(g, b) > r + 0.07;
  // (black is a new villa here and there, which its own entry on the map tells, and no custom)
  // (what is common somewhere in the country need not be so here; and in a street of brick the odd bright front is what people wrote down)
  const pot = h.pot.map(([c, w]) => ({ c: [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), w })).filter((q) => !clay(q.c) && !loud(q.c) && Math.max(...q.c) > 0.33 && (!h.wide || off(q.c) < 2.4 * spread)), all = pot.reduce((a, q) => a + q.w, 0);
  return { weight: all ? h.weight * (h.wide && bricks ? 0.4 : 1) * Math.min(1, Math.max(0, (spread - 0.06) / 0.07)) : 0, pick: (u) => { let left = u * all; for (const q of pot) if ((left -= q.w) <= 0) return q.c.map((v) => v * v); return pot[pot.length - 1].c.map((v) => v * v); } };
}
/** What towers are faced with, by how high they are: glass above all where they are highest, stone and brick among the lower ones; and each lot its own. */
const GLAZED = /glass|curtain/, tallest = (family: string, h: number, seed: number): number => {
  const up = Math.min(1, Math.max(0, (h - 60) / 140)), old = /brick|deco|prewar|mansion|sunny|painted|rendered/.test(family);
  return (GLAZED.test(family) ? 1.6 - 2.2 * up : old ? 1.2 + 4 * up : 0.9 + 1.2 * up) + 2.6 * roll(seed, dice(family) * 1000 | 0);
};
/** The colours towers come in, as light sent back: panes and what is between them in one; and stone, brick or concrete. */
const PANES: number[][] = [[0.13, 0.18, 0.23], [0.16, 0.21, 0.21], [0.1, 0.125, 0.15], [0.24, 0.28, 0.31], [0.05, 0.055, 0.065], [0.15, 0.115, 0.085], [0.19, 0.23, 0.27]];
const STONES: number[][] = [[0.44, 0.4, 0.33], [0.37, 0.33, 0.27], [0.52, 0.49, 0.43], [0.3, 0.285, 0.27], [0.36, 0.27, 0.2], [0.42, 0.41, 0.39], [0.26, 0.19, 0.145]];
/** Chimneys: pots, half their length, half their breadth. Four pots in a row are Britain's, a long thin wall of them is Paris's; one square stack of brick with none is America's. */
const STACKS: [RegExp, [number, number, number]][] = [[/^(US|CA|AU|NZ)$/, [0, 0.42, 0.3]], [/^(GB|IE)$/, [4, 0.58, 0.24]], [/^(FR|BE|LU)$/, [5, 0.72, 0.2]], [/^(IT|ES|PT|GR|HR|MT|CY|TR|MX|AR|CL|UY)$/, [0, 0.32, 0.26]]];
/** Where big churches have a dome over the middle, and of what sort. */
function domed(cc: string, area: number, u: number): House['dome'] {
  if (/^(GE|AM)$/.test(cc)) return area > 90 ? 'cone' : '';
  if (/^(RU|UA|BY)$/.test(cc)) return area > 120 ? 'onion' : '';
  if (/^(GR|CY|BG|RS|MK|ME|RO|MD|AL|XK|EG|ET)$/.test(cc)) return area > 90 ? 'dome' : '';
  return /^(IT|MT|VA|SM|ES|PT|HR|MX|GT|CO|PE|EC|BO|CU|AR|CL|VE|BR|PH)$/.test(cc) && area > 650 && u < 0.6 ? 'dome' : '';
}
/** How high a kit house's walls are, its gable left out. */
const bodyOf = (k: KitHouse): number => (k.use === 'church' || k.use === 'civic' ? k.h : k.roof === 'flat' ? k.h : k.first > 0.5 ? k.first + (k.floors - 1) * k.storey + Math.min(k.crown, 0.6) : k.floors * k.storey + Math.min(k.crown, 0.6));

// ------------------------------------------------------------------------------------------------------------ all of them

interface Line { ax: number; az: number; bx: number; bz: number; half: number }
/** Roads that a house can front on, by where they run. */
function roads(plot: Plot): Cells<Line> {
  const cells = new Cells<Line>(32), WIDE: Record<string, number> = { motorway: 15, trunk: 13, primary: 12, secondary: 10.5, tertiary: 9, residential: 8, living_street: 6, unclassified: 6, pedestrian: 6, unknown: 5 };
  // in an old town the doors are on alleys that are too narrow for the map to call them streets
  if (plot.living === 'city') Object.assign(WIDE, { footway: 2.6, steps: 2.4, path: 2.2, service: 4 });
  for (const s of plot.map.segment ?? []) {
    if (s.kind !== 2 || (s.props.subtype && s.props.subtype !== 'road') || /sidewalk|crosswalk|parking|driveway/.test(String(s.props.subclass ?? ''))) continue;
    const c = roadClass(s), w = plot.kit.sections[c]?.w ?? WIDE[c];
    if (!WIDE[c]) continue;
    for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
      const [ax, az, bx, bz] = [p[i], p[i + 1], p[i + 2], p[i + 3]], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05 || Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)) > NEAR + 60 + L) continue;
      const n = Math.ceil(L / 24);
      for (let k = 0; k < n; k++) { const t = k / n, u = (k + 1) / n, l = { ax: ax + (bx - ax) * t, az: az + (bz - az) * t, bx: ax + (bx - ax) * u, bz: az + (bz - az) * u, half: w / 2 }; cells.add((l.ax + l.bx) / 2, (l.az + l.bz) / 2, l); }
    }
  }
  return cells;
}

/** Nobody builds a wall of fifty metres in one plane: a long front that the map draws as one line steps back a little, stretch by stretch, and forward
 *  again. It goes inward, so that nothing comes to stand on the pavement. */
function setBack(l: Lot, edges: Edge[]): { rings: number[][]; edges: Edge[] } | null {
  const long = (e: Edge): boolean => e.beside < 0 && e.L > 42 && l.area / e.L > 9;
  if (l.rings.length > 1 || edges.length > 24 || !edges.some(long)) return null;
  const ring: number[] = [], out: Edge[] = [], in_ = 0.45 + 0.5 * roll(l.seed, 51);
  const wall = (e: Edge, x: number, z: number, dx: number, dz: number, L: number): void => { ring.push(x, z); out.push({ ...e, x, z, dx, dz, L }); };
  for (const e of edges) {
    if (!long(e)) { wall(e, e.x, e.z, e.dx, e.dz, e.L); continue; }
    const n = 2 * Math.max(1, Math.round((e.L / (13 + 5 * roll(l.seed, 52)) - 1) / 2)) + 1, w = e.L / n, ix = e.dz * in_, iz = -e.dx * in_;
    for (let i = 0; i < n; i++) {
      const x = e.x + e.dx * w * i, z = e.z + e.dz * w * i;
      if (i % 2 === 0) { wall(e, x, z, e.dx, e.dz, w); continue; }
      wall(e, x, z, e.dz, -e.dx, in_);
      wall(e, x + ix, z + iz, e.dx, e.dz, w);
      wall(e, x + ix + e.dx * w, z + iz + e.dz * w, -e.dz, e.dx, in_);
    }
  }
  return { rings: [ring], edges: out };
}

/** `laid`: when the ground lies as the streets left it. Which houses there are hangs on nothing but the map, and is found out before that. */
export async function houses(plot: Plot, laid?: Promise<void>): Promise<Part & { /** where the houses stand that a region is known by, x and z by turns */ signs?: number[] }> {
  const said = lots(plot);
  // (a village hall in Bali or Laos is a house of the place: columns and a cornice are what Europe gave its town halls, and only great ones wear them elsewhere)
  if (/^(ID|TH|LA|KH|VN|MM|MY|PH|JP|KR|CN|TW|NP|BT|LK|BD|MA|DZ|TN|EG|TR|IR|YE|OM|SA|GH|NG|KE|UG|TZ|RW|ET|SN|ML|BF|CI|CM|MG|MZ|ZM|MW)$/.test(plot.kit.cc)) for (const l of said) if (l.use === 'civic' && l.area < 900) l.use = '';
  const near = roads(plot);
  main(said, plot, near);
  const apart = plots(said, plot), kit = plot.kit;
  await laid;
  const all = terraces(apart, plot);
  // (tanks of staves on iron legs stand on the roofs of American cities and nowhere else)
  if (kit.cc !== 'US') for (const k of kit.houses) if (k.items.some((q) => q[0] === 0)) k.items = k.items.filter((q) => q[0] !== 0);
  if (!all.length || !kit.houses.length) return { files: {}, doc: {} };
  if (plot.old) lowered(all, plot);
  const round = company(all), choose = chooser(plot), steps = high(plot);
  // ---- who stands against whom
  const fine = new Floorplan(NEAR + 60, 0.5), coarse = new Floorplan(plot.reach + 100, 1.25), groups = new Map<string, number>(), tops: number[] = [0];
  // where most of what is holy is a temple, what the map calls no more than religious is one too
  const east = EAST.test(kit.cc);
  if (east) for (const l of all) if (l.use === 'church' && !/^(church|cathedral|chapel|monastery|basilica)$/.test(String(l.s.props.class ?? ''))) l.use = 'temple';
  for (const l of all) {
    if (!groups.has(l.group)) { groups.set(l.group, tops.length); tops.push(-1e9); }
    l.who = groups.get(l.group)!;
    if (l.from > 3 || l.open) continue;
    const away = Math.hypot(l.x, l.z);
    if (away < NEAR + 120) fine.put(l.rings, l.who);
    if (away > NEAR - 120) coarse.put(l.rings, l.who);
  }
  const plans = all.map((l): { edges: Edge[]; party: number } => {
    const edges: Edge[] = [], G = l.far < 2 ? fine : coarse, out = l.far < 2 ? 0.75 : 1.5;
    let party = 0;
    for (const r of l.rings) for (let i = 0, n = r.length; i < n; i += 2) {
      const j = (i + 2) % n, x = r[i], z = r[i + 1], dx = r[j] - x, dz = r[j + 1] - z, L = Math.hypot(dx, dz) || 1e-6, e: Edge = { x, z, dx: dx / L, dz: dz / L, L, face: l.far < 2 ? BACK : SIDE, beside: -1e9, ga: 0, gb: 0, room: 9, gap: 9, shops: 0, shop: 0 };
      const by = (t: number): number => { const w = G.at(x + dx * t - e.dz * out, z + dz * t + e.dx * out); return w === l.who ? 0 : w; }, w = by(0.5);
      if (w && by(0.25) && by(0.75)) { e.beside = w; party += L; } // (its number for now; its roof below)
      edges.push(e);
    }
    return { edges, party: party / Math.max(l.around, 1) };
  });
  // ---- which house, how high, on what ground
  const tidy = plot.living !== 'city' && LAWNED.test(kit.cc); // (rain gutters of white tin on every house there)
  const covered = walks(kit.cc, plot.frame.lat, plot.frame.lon), made: House[] = [], owner: Lot[] = [], F = kit.houses[0].facts.length, by: Record<string, KitHouse[]> = { flat: kit.houses.filter((k) => k.roof === 'flat'), sloped: kit.houses.filter((k) => k.roof !== 'flat') }, same = new Map<string, KitHouse[]>();
  const damp = DAMP.test(kit.cc) && !DRY.test(kit.rc);
  for (const k of kit.houses) { const s = `${k.family}/${k.facts[3]}/${k.facts[56]}`; (same.get(s) ?? (same.set(s, []), same.get(s)!)).push(k); }
  const grounds = new Map<string, number>(), paint = paints(kit);
  // a house told in parts is one house: they are all built as the biggest of them is
  const chief = new Map<string, number>(), chosen = new Map<string, KitHouse>(), bulk = (l: Lot): number => l.area * Math.max(l.told - l.from, 3), shore = plot.shore;
  const hues = new Map<string, unknown>(); // the colour one part has, for those of which nothing is said
  all.forEach((l, i) => { if (l.part) { if (l.s.props.facade_color && !hues.has(l.group)) hues.set(l.group, l.s.props.facade_color); const was = chief.get(l.group); if (was === undefined || bulk(l) > bulk(all[was])) chief.set(l.group, i); } });
  // (a palace, a convent or a school of the old kind is large, but its wings round the courts are no deeper than a house, and tiled like one)
  const winged = (l: Lot): boolean => (!!plot.old || !/^(US|CA|AU|NZ|JP|KR|CN|TW|SG|HK)$/.test(kit.cc)) && (2 * l.area) / l.around < (plot.old && l.told < 14 && flats < 0.3 ? 48 : 17); // (and where a whole block is drawn as one house, it is still a block of tiles)
  const flats = terraced(plot), flatness = (l: Lot, c: Company): boolean => { const known = l.told || (l.floors ? l.floors * 3.2 + 0.6 : 0); return l.open || l.main || l.roof === 'flat' || (!l.roof && l.use !== 'church' && l.use !== 'temple' && ((l.area > 1500 && !winged(l)) || (known || c.high * c.sure) > 27)) || (l.from > 1 && !l.roof) || (!l.roof && l.use !== 'church' && l.use !== 'temple' && roll(l.seed, 33) < flats); };
  const heads = new Map<number, number>();
  all.forEach((l, i) => { if (l.told > 45 && l.told > (all[heads.get(l.who)!]?.told ?? 0)) heads.set(l.who, i); });
  /** The tower that a lot leans on, of glass or concrete; not one of a few old houses round it. */
  const towering = (l: Lot, i: number): number => { for (const e of plans[i].edges) { const t = heads.get(e.beside); if (t !== undefined && all[t].told > 2.2 * l.told && all[t].area > 0.12 * l.area) return t; } return -1; };
  const coats = new Cells<number[]>(32);
  const stood = new Map<number, KitHouse>(), mixed = plot.living === 'city' || !!plot.old || (plot.map.place ?? []).filter((q) => q.p[0] && Math.hypot(q.p[0][0], q.p[0][1]) < 200).length > 40, near_ = new Cells<{ l: Lot; k: KitHouse }>(32), beside = (i: number): KitHouse[] => {
    if (!mixed || round[i].where > 1) return [];
    const got = new Set(plans[i].edges.map((e) => stood.get(e.beside)).filter((q): q is KitHouse => !!q)), { x, z, area } = all[i], half = Math.sqrt(area) / 2;
    // (and across a gap one can hardly walk through: three fronts alike in a row are one builder's sheet, whether they touch or not)
    near_.near(x, z, half + 22, (q) => { if (Math.hypot(q.l.x - x, q.l.z - z) < half + Math.sqrt(q.l.area) / 2 + 8) got.add(q.k); });
    return [...got];
  };
  const pick = (l: Lot, i: number, flatly: boolean): KitHouse => {
    const lead = l.part ? chief.get(l.group)! : i;
    if (!l.part) {
      // (broad and low at a tower's foot: its podium, built with it and like it)
      const t = l.told < 32 && l.area > 500 && l.far < 2 ? towering(l, i) : -1;
      if (t < 0) { const k = choose(l, round[i], flatly, plans[i].party, beside(i)); stood.set(l.who, k); if (l.far < 2) near_.add(l.x, l.z, { l, k }); return k; }
      return choose(all[t], round[t], true, plans[t].party);
    }
    let k = chosen.get(l.group);
    if (!k) chosen.set(l.group, (k = choose(all[lead], round[lead], flatness(all[lead], round[lead]), plans[lead].party)));
    return k;
  };
  /** Does it stand at a street that has more than people on foot from its own yard? */
  const fronting = (l: Lot): boolean => { const o = l.rings[0]; let is = false; for (let q = 0; q < o.length && !is; q += 2) near.near(o[q], o[q + 1], 24, (w) => { is ||= w.half >= 2.5 && offLine(w, o[q], o[q + 1]) < w.half + 4; }); return is; };
  /** The water a spot lies under, if it does. */
  const drowned = (x: number, z: number): number | null => { const i = Math.floor(x) + 512, j = Math.floor(z) + 512; return shore && i >= 0 && j >= 0 && i < 1024 && j < 1024 && shore.wet[j * 1024 + i] ? shore.level[j * 1024 + i] : null; };
  // a kit tells a mansard by how steep it is: nobody carries that slope up to a point. Where the map names another shape, it is an ordinary roof
  // (in the towns of hot lands what is broad and low is a shop or a hall of concrete under a flat roof: a gable of sheet iron over all its width would make a barn of it)
  const hot = plot.living === 'city' && Math.abs(plot.frame.lat) < 31, barnish = (l: Lot, k: KitHouse): boolean => { const s = l.around / 2; return hot && !(plot.old && flats < 0.3) && k.pitch < 0.55 && l.told < 11 && !/^(church|temple|mosque|civic|shed)$/.test(k.use) && (s - Math.sqrt(Math.max(0, s * s - 4 * l.area))) / 2 > 12; };
  const tame = (k: KitHouse, told: RoofShape | null): KitHouse => (k.roof === 'hipped' && k.pitch > 1.25 ? ((told && told !== 'mansard') || !/haussmann|french|nordic|german|mansion|prewar/.test(k.family) ? { ...k, pitch: 0.75 } : { ...k, roof: 'mansard' }) : k);
  all.forEach((l, i) => {
    const c = round[i], { edges, party } = plans[i], flatly = flatness(l, c);
    const holy = east && l.use === 'temple' && !flatly, k0 = tame(pick(l, i, flatly), l.roof), own_ = !l.part && !/^(tower|church|civic|shed)$/.test(k0.use), k = holy ? { ...k0, pitch: Math.max(k0.pitch, 0.58), eaves: 0.5 + Math.min(1.1, Math.sqrt(l.area) * 0.07), roof: 'hipped' as const } : own_ ? { ...k0, bay: k0.bay * (0.86 + 0.32 * roll(l.seed, 51)), storey: k0.storey * (0.95 + 0.11 * roll(l.seed, 52)) } : k0, roof: RoofShape = l.roof ?? (flatly || (l.part && l.use !== 'church') || barnish(l, k) ? 'flat' : k.roof);
    const f = Float32Array.from(k.facts);
    // ground
    let lo = Infinity;
    const g: number[] = [];
    for (const e of edges) {
      e.ga = plot.ground(e.x, e.z); lo = Math.min(lo, e.ga);
      // a wall in the water has its floors over it, and nobody's door
      if (shore && l.far < 2) { const up = drowned(e.x + e.dx * 0.4 - e.dz * 0.9, e.z + e.dz * 0.4 + e.dx * 0.9); if (up !== null) e.ga = Math.max(e.ga, up + 0.9); e.wet = drowned(e.x + e.dx * e.L * 0.5 - e.dz * 0.9, e.z + e.dz * e.L * 0.5 + e.dx * 0.9) !== null; }
      g.push(e.ga);
    }
    let o = 0;
    for (const r of l.rings) { const n = r.length / 2; for (let q = 0; q < n; q++) edges[o + q].gb = edges[o + ((q + 1) % n)].ga; o += n; }
    g.sort((a, b) => a - b);
    let ground = g[g.length >> 1];
    if (l.part) { const was = grounds.get(l.group); if (was === undefined) grounds.set(l.group, ground); else ground = was; }
    // height, to where the walls end
    const kh = bodyOf(k), gh = k.facts[31] > 1 ? k.facts[31] : k.storey;
    let eave: number;
    if (l.told) {
      eave = l.told - (l.part || l.far > 1 ? 0 : Math.min(ground - lo, 0.35 * l.told)); // (heights are given over the lowest ground at a wall)
      if (roof !== 'flat') eave -= l.rise || (roof === 'dome' || roof === 'onion' || roof === 'pyramidal' ? Math.min(eave * 0.5, Math.sqrt(l.area / Math.PI) * (roof === 'onion' ? 1.8 : 0.9)) : roof === 'mansard' ? Math.min(2.8, eave * 0.25) : Math.min(0.22 * Math.sqrt(l.area) * (k.pitch || 0.4), eave * 0.35));
      eave = Math.max(eave, l.from + 0.3, 2.2);
    } else if (l.floors) eave = gh + (Math.max(1, Math.round(l.floors)) - 1) * Math.max(k.storey, 2.5) + 0.35;
    else {
      // whole floors, between what such a house has and what its neighbours have
      const small = Math.min(1, l.area / (c.where < 2 && party > 0.2 ? 28 : 60)), near = c.high * (0.55 + 0.45 * small), aim = c.sure ? kh * (1 - 0.65 * c.sure) + near * 0.65 * c.sure : kh, jog = (roll(l.seed, 9) - 0.5) * (mixed ? 5.5 : 3.2);
      eave = holy ? Math.min(6.5, 2.6 + Math.sqrt(l.area) * 0.12) : k.use === 'church' ? Math.min(kh, 5 + Math.sqrt(l.area) * 0.42) : k.use === 'civic' || k.use === 'shed' ? Math.min(kh, 3 + Math.sqrt(l.area) * 0.35) : gh + Math.max(0, Math.round((aim + jog * (c.sure ? 0.6 : 0.2) - gh - 0.35) / k.storey)) * k.storey + 0.35;
      // (nor is what stands on the street itself: in the middle of a big town a shed there made a gap like a drawn tooth)
      if (!(c.where < 1 && l.area > 40 && plot.living === 'city' && fronting(l)) && l.area < (plot.living === 'suburb' ? 32 : 150) && c.where < 2 && roll(l.seed, 17) < (l.area < 70 ? 0.38 : 0.16)) eave = Math.min(eave, roll(l.seed, 18) < 0.6 ? 3.4 : 6.6); // what fills up the yards
      if (l.area < 30 && party < 0.2) eave = Math.min(eave, 2.6 + roll(l.seed, 10));
      eave = Math.min(eave, 2.2 * Math.sqrt(l.area) + 2);
    }
    if (l.step) eave = Math.min(eave, gh + 0.35 + (steps - 1 + (roll(l.seed, 21) < 0.3 ? 1 : 0)) * k.storey);
    // (a small canopy stands as high as a car needs: what is told of it is often the height of the house beside it)
    if (l.open) eave = Math.min(l.told || 4.2, l.area < 160 ? 4.8 : l.area < 700 ? 6.6 : 14) - 0.35;
    if (roof === 'flat') eave -= l.told && l.told > 6 && l.far < 2 ? 0.45 : 0;
    // the roof's own numbers, from a kit house that has such a roof
    if ((roof === 'flat') !== (k.roof === 'flat')) {
      const pool = roof === 'flat' ? by.flat : by.sloped, r = pool.length ? pool.reduce((a, b) => (Math.abs(b.area - l.area) + (b.family === k.family ? 0 : 300) + (b.use === 'church' || b.use === 'civic' ? 900 : 0) < Math.abs(a.area - l.area) + (a.family === k.family ? 0 : 300) + (a.use === 'church' || a.use === 'civic' ? 900 : 0) ? b : a)) : null;
      if (r) for (const q of [4, 5, 6, 7, 28, 50, 62, 63, 64, 65, 66, 67]) f[q] = r.facts[q];
      else { f[28] = 0; if (roof === 'flat') { f[4] = 0.2; f[5] = 0.195; f[6] = 0.185; f[7] = 14; f[62] = 0; f[50] = 6; } }
    }
    // (sheet metal, green with paint or age, lies on slopes and domes: on a flat roof lie felt, gravel and concrete)
    if (roof === 'flat' && f[7] === 22) { const v = 0.17 + 0.2 * roll(l.seed, 58); f[4] = v; f[5] = v * 0.975; f[6] = v * 0.93; f[7] = 14; f[62] = 0; }
    // no two of a street are painted out of one pot
    const kin = same.get(`${k.family}/${k.facts[3]}/${k.facts[56]}`)!, other = kin[Math.floor(roll(l.seed, 12) * kin.length)], infill = [0, 1, 2].every((q) => Math.abs(f[44 + q] - f[q]) < 1e-4), tone = 0.93 + 0.14 * roll(l.seed, 13), warm = 0.03 * (roll(l.seed, 14) - 0.5) * 2;
    if (roll(l.seed, 11) < 0.55) for (const q of [0, 1, 2]) f[q] = other.facts[q];
    if (own_) { // its windows, frames, trim and shutters are its own too
      const a = kin[Math.floor(roll(l.seed, 53) * kin.length)].facts, b = kin[Math.floor(roll(l.seed, 54) * kin.length)].facts, d = kin[Math.floor(roll(l.seed, 55) * kin.length)].facts;
      for (const q of [0, 1, 2]) { f[8 + q] = a[8 + q]; f[12 + q] = b[12 + q]; f[16 + q] = d[16 + q]; }
      f[19] = d[19]; f[20] = Math.min(f[20] * (0.9 + 0.22 * roll(l.seed, 56)), 0.8 * k.bay); f[21] *= 0.93 + 0.13 * roll(l.seed, 57);
      // (and some lost their mouldings when they were done up)
      if (f[3] === RENDER && f[27] && !/^(FR|MC)$/.test(kit.cc) && roll(l.seed, 58) < 0.2) { f[27] = 0; f[29] = 0; }
    }
    if (k.use === 'tower' && f[3] === (GLAZED.test(k.family) ? 23 : f[3]) && roll(l.seed, 23) < 0.7) { const pot = GLAZED.test(k.family) ? PANES : STONES, c1 = pot[Math.floor(roll(l.seed, 24) * pot.length)]; for (const q of [0, 1, 2]) f[q] = c1[q]; }
    if (PAINTED.has(f[3]) && k.use !== 'tower' && k.use !== 'church' && k.use !== 'mosque' && !ONE_HUE.test(k.family) && roll(l.seed, 25) < paint.weight) { const c1 = paint.pick(roll(l.seed, 26)); if (c1) for (const q of [0, 1, 2]) f[q] = c1[q]; }
    const painted = colour(l.s.props.facade_color ?? (l.part ? hues.get(l.group) : undefined)), roofed = colour(l.s.props.roof_color);
    // (whoever writes "pink" or "yellow" into the map in Marrakech means the ochre of its own walls: a warm word leans to what is warm hereabouts, and far where the law or the mud gives the whole town one color)
    if (painted && f[3] !== BRICK && /[g-z]/i.test(String(l.s.props.facade_color ?? hues.get(l.group))) && painted[0] > painted[2] && f[0] > f[1] && f[1] > f[2]) { const own = ONE_HUE.test(k.family) ? 0.82 : 0.5; for (const q of [0, 1, 2]) painted[q] = (1 - own) * painted[q] + own * f[q]; }
    // (no clay is fired blue or white: that wall was painted, and brick by brick no paint differs)
    if (painted && f[3] === BRICK && !(painted[0] > painted[1] && painted[1] > painted[2] && painted[2] < painted[0] * 0.62)) f[3] = RENDER;
    // (a great church the map calls red is of brick: nobody paints one crimson)
    if (painted && /^(church|civic)$/.test(k.use) && f[3] !== BOARDS && f[3] !== CLAPS && painted[0] > 2 * painted[1] && painted[0] > 2 * painted[2]) { f[3] = BRICK; const v = 0.85 + 0.3 * roll(l.seed, 59); painted[0] = 0.225 * v; painted[1] = 0.1 * v; painted[2] = 0.068 * v; }
    // a monsoon writes on painted walls: black runs under every sill and parapet, worse from house to house as the last coat is longer ago
    if (damp && (f[3] === RENDER || f[3] === 19)) f[48] = Math.max(f[48], 0.22 + 0.58 * roll(l.seed, 41) ** 1.6);
    // the lime plaster in the pack is a very old wall's: most are nearly flat, and only here and there one is as lumpy as that
    if (f[3] === RENDER && f[58] > 0.006) f[58] *= 0.16 + 0.6 * roll(l.seed, 29) ** 4;
    for (const q of [0, 1, 2]) f[q] = painted ? painted[q] : Math.min(0.85, f[q] * tone * (1 + warm * (1 - q)));
    if (PAINTED.has(f[3]) && f[1] > f[0] && f[1] > f[2]) { f[0] = Math.max(f[0], 0.72 * f[1]); f[2] = Math.max(f[2], 0.55 * f[1]); } // (nor is any wall as green as a lawn, whoever chose its paint)
    // (whole blocks of flats are seldom painted as brightly as a house is: the higher, the paler; but arcades of shops in Kampala or Lagos outdo each other)
    if (!painted && PAINTED.has(f[3]) && eave > 12) { const calm = 1 - (BUSTLE.test(kit.cc) && !DUSTY.test(kit.cc) && c.where < 2 ? 0.2 : 0.7) * Math.min(1, (eave - 12) / 6), grey = 0.25 * f[0] + 0.62 * f[1] + 0.13 * f[2]; for (const q of [0, 1, 2]) f[q] = grey * [1.06, 1, 0.9][q] * (1 - calm) + f[q] * calm; }
    // (and no two next to each other are of one paint: the later one was done in a lighter or a darker coat)
    if (!painted && mixed && c.where < 2 && l.far < 2 && !l.part && PAINTED.has(f[3])) {
      let twin = 0;
      coats.near(l.x, l.z, 26, (q) => { if (Math.hypot(q[0] - l.x, q[1] - l.z) < (Math.sqrt(l.area) + q[2]) / 2 + 8 && [0, 1, 2].every((v) => Math.abs(q[3 + v] / Math.max(0.02, f[v]) - 1) < 0.13)) twin = 1; });
      if (twin) { const v = f[1] > 0.3 && roll(l.seed, 27) < 0.7 ? 0.74 : 1.24, w = roll(l.seed, 28) < 0.5 ? 0.9 : 1.07; f[0] = Math.min(0.85, f[0] * v); f[1] = Math.min(0.85, f[1] * v); f[2] = Math.min(0.85, f[2] * v * w); }
      coats.add(l.x, l.z, [l.x, l.z, Math.sqrt(l.area), f[0], f[1], f[2]]);
    }
    // (boards painted pale, or in ochre, show no grain, and raw ones are neither)
    if (f[3] === BOARDS && (Math.min(f[0], f[1]) > 0.38 || (f[1] > 0.22 && f[2] < 0.45 * f[1]))) f[3] = CLAPS;
    if (infill) for (const q of [0, 1, 2]) f[44 + q] = f[q];
    const old = 0.86 + 0.28 * roll(l.seed, 15), mean = roofed ? (roofed[0] + roofed[1] + roofed[2]) / 3 : 0;
    for (const q of [0, 1, 2]) f[4 + q] = roofed ? (roofed[q] * 0.5 + mean * 0.5) * 0.7 : f[4 + q] * old;
    if ((roof === 'dome' || roof === 'onion' || l.use === 'mosque') && !roofed) { f[16] = 0.27; f[17] = 0.29; f[18] = 0.29; } // the lead of its dome
    f[11] = 0; f[32] = ground; f[34] = FIELDSTONE.test(kit.cc) ? lo : Math.max(lo, ground - 0.55); f[35] = l.far < 2 ? 1 : 0; f[36] = l.told ? 0.5 : 0; f[39] = roll(l.seed, 16);
    const top = ground + eave;
    if (l.from < 3) tops[l.who] = Math.max(tops[l.who], top);
    const hung = l.from > 1, stepped = roof === 'flat' && l.far < 2 && !l.part && !hung && !l.open && eave > 7 && !GLAZED.test(k.family) ? setBack(l, edges) : null;
    const over = covered(l.x, l.z);
    made.push({ rings: stepped?.rings ?? l.rings, afloat: l.open ? drowned(l.x, l.z) : null, edges: stepped?.edges ?? edges, x: l.x, z: l.z, area: l.area, base: lo, ground, eave, rise: l.rise, span: l.span, foot: hung ? ground + l.from : lo - 0.4, hung, floors: l.floors && l.told ? Math.round(l.floors) : 0, roof, kit: k, facts: f, seed: l.seed, far: l.far, use: l.use === 'mosque' ? 'mosque' : l.use || (k.use === 'church' ? '' : k.use), way: [1, 0], ...(tidy && l.area < 900 && (!l.use || HOME.test(l.use) || l.use === 'house') && eave < 6.8 ? { most: Math.max(2.3, Math.min(4.4, (eave < 4 ? 6.9 : 9.4) - eave)) } : {}), guttered: tidy && l.far === 0 && !l.open && !l.part && l.area < 420 && Math.hypot(l.x, l.z) < 260, open: l.open, stacks: east || Math.abs(plot.frame.lat) < 24 ? 0.03 : /^(US|CA|AU|NZ)$/.test(kit.cc) ? 0.42 : 0.62, stack: STACKS.find(([c]) => c.test(kit.cc))?.[1] ?? [1, 0.32, 0.27], dome: l.use === 'mosque' && MAGHREB.test(kit.cc) ? 'cone' : l.use !== 'church' || l.part ? '' : domed(kit.cc, l.area, roll(l.seed, 19)), garage: plot.yards ? plot.yards[l.s.id] ?? null : undefined, ...(over && l.far === 0 && !l.part && !l.open && !hung && l.use !== 'church' && l.use !== 'mosque' && l.use !== 'temple' && l.use !== 'civic' && l.use !== 'shed' && plot.living === 'city' && (over.share > 0.55 ? dice('walks', Math.floor(l.x / 85), Math.floor(l.z / 85)) : roll(l.seed, 71)) < over.share /* (they run on along a block, or a scrap of one stands by itself) */ ? { walk: over } : {}) });
    owner.push(l);
  });
  // ---- which way each wall looks
  const squares = (plot.map.land_use ?? []).filter((s) => s.kind === 3 && /^(pedestrian|plaza|marketplace)$/.test(String(s.props.class ?? '')) && Math.abs(turn(s.p[0])) > 800).map((s) => ({ p: s.p, box: bounds(s.p[0]) })).filter((s) => s.box[0] < NEAR && s.box[1] < NEAR && s.box[2] > -NEAR && s.box[3] > -NEAR);
  made.forEach((h, i) => {
    for (const e of h.edges) if (e.beside > 0) e.beside = tops[e.beside] ?? -1e9;
    if (h.far < 2) faces(h, owner[i].who, fine, near, squares);
    const front = h.edges.reduce((a, b) => (Number(b.face === FRONT) * 1000 + b.L > Number(a.face === FRONT) * 1000 + a.L ? b : a));
    h.way = [front.dx, front.dz];
  });
  const shops = trades(plot, made, owner);
  // ---- and up they go
  const M = new Mesh();
  for (const h of made) raise(M, h);
  const first = M.rows.n / ROW, R = M.rows;
  for (let r = 0; r < first; r++) if (R.a[r * ROW + 11] > 0) R.a[r * ROW + 11] += first - 1;
  for (const s of shops) { R.room(ROW); R.a.fill(0, R.n, R.n + ROW); R.a.set([...linear(s.c.slice(1)), s.k], R.n); R.n += ROW; }
  if (!M.count) return { files: {}, doc: {} };
  const homely = plot.living === 'suburb' && LAWNED.test(plot.kit.cc);
  const files: Part['files'] = M.pack();
  if (M.items.length) files['b_items.gzb'] = Float32Array.from(M.items);
  const seen = made.filter((h, i) => h.facts[36] > 0 && owner[i].s.props['@measured']).length, told = made.filter((h) => h.facts[36] > 0).length - seen;
  return {
    files, signs: made.filter((h) => (OWN.test(h.kit.family) || FAMED.test(h.kit.family) || (homely && h.kit.use === 'house' && h.area > 60)) && h.area < 700 && Math.abs(h.x) < 480 && Math.abs(h.z) < 480).flatMap((h) => [Math.round(h.x), Math.round(h.z)]),
    doc: {
      buildings: {
        vertices: M.K.n, triangles: M.I.n / 3, count: M.count, walls: first - 1, stride: F, position: 'b_pos.gzb', origin: 'b_org.gzb', normal: 'b_nor.gzb', uv: 'b_uv.gzb', kind: 'b_kind.gzb', index: 'b_idx.gzb', building: 'b_id.gzb',
        row: 'b_row.gzb', rows: 'b_rows.gzb', facts: 'b_facts.gzb', spans: 'b_spans.gzb', shops, shop_row: first, ...(M.items.length ? { items: 'b_items.gzb' } : {}),
      },
      receipt: [
        { part: 'building outlines', how: 'mapped', source: 'Overture Maps', detail: M.count.toLocaleString('en') },
        { part: 'building heights', how: 'mapped', source: 'Overture Maps', detail: `${told.toLocaleString('en')} of ${made.length.toLocaleString('en')} buildings` },
        ...(seen ? [{ part: 'building heights', how: 'surveyed' as const, source: 'Google Open Buildings 2.5D Temporal (CC BY 4.0), read off Sentinel-2 in 2023', detail: `${seen.toLocaleString('en')} of ${made.length.toLocaleString('en')} buildings, usually to within some three meters` }] : []),
        { part: 'building heights', how: 'inferred', source: 'neighbours, size and region', detail: `${(made.length - told - seen).toLocaleString('en')} of ${made.length.toLocaleString('en')} buildings` },
        ...(paint.weight ? [{ part: 'wall colours', how: 'inferred' as const, source: 'Overture Maps', detail: `as common as on the ${kit.hues!.of.toLocaleString('en')} houses ${kit.hues!.wide ? 'of the country' : 'of the region'} whose colour people wrote down` }] : []),
        { part: 'facades', how: 'invented', source: '', detail: "windows, doors, balconies, roofs, colours, and the shops the map has no name for, which only have their trade over the door, follow each building's type, height and region, not its real face" },
      ],
    },
  };
}

interface Square { p: ArrayLike<number>[]; box: number[] }
function bounds(p: ArrayLike<number>): number[] {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) { b[0] = Math.min(b[0], p[i]); b[1] = Math.min(b[1], p[i + 1]); b[2] = Math.max(b[2], p[i]); b[3] = Math.max(b[3], p[i + 1]); }
  return b;
}

/** Which walls look on a street, which on another house, and how much room there is before them. */
function faces(h: House, who: number, plan: Floorplan, near: Cells<Line>, squares: Square[]): void {
  for (const e of h.edges) {
    const nx = -e.dz, nz = e.dx, mx = e.x + e.dx * e.L * 0.5, mz = e.z + e.dz * e.L * 0.5;
    if (e.beside > -1e8) { e.room = e.gap = 0; continue; }
    for (let d = 0.75; d < 9; d += 0.5) { const w = plan.at(mx + nx * d, mz + nz * d); if (w && w !== who) { e.room = e.gap = d - 0.25; break; } }
    let best = 45, px = 0, pz = 0, half = 0;
    const qx = mx + nx * 0.8, qz = mz + nz * 0.8;
    near.near(qx, qz, 45, (l) => {
      const dx = l.bx - l.ax, dz = l.bz - l.az, t = Math.min(1, Math.max(0, ((qx - l.ax) * dx + (qz - l.az) * dz) / (dx * dx + dz * dz))), x = l.ax + dx * t, z = l.az + dz * t, d = Math.hypot(x - qx, z - qz);
      if (d < best) { best = d; px = x; pz = z; half = l.half; }
    });
    const clear = (x: number, z: number): boolean => {
      const dx = x - qx, dz = z - qz, d = Math.hypot(dx, dz);
      for (let t = 0.3; t < d; t += 0.6) if (plan.at(qx + (dx * t) / d, qz + (dz * t) / d)) return false;
      return true;
    };
    if (best < 45) {
      const tx = px - mx, tz = pz - mz, d = Math.max(Math.hypot(tx, tz), 1e-6), look = (tx * nx + tz * nz) / d;
      if (look > 0.5) e.room = Math.min(e.room, Math.max(d - half - 0.3, 0));
      if (look > 0.2 && d < half + 26 && clear(px, pz)) e.face = look > 0.75 && e.L > 1.2 ? FRONT : SIDE;
    }
    if (e.face !== FRONT && e.L > 1.2 && squares.length) {
      const x = mx + nx * 6, z = mz + nz * 6;
      if (squares.some((s) => x > s.box[0] && z > s.box[1] && x < s.box[2] && z < s.box[3] && within(s.p, x, z)) && clear(x, z)) e.face = FRONT;
    }
  }
  const E = h.edges;
  if (!E.some((e) => e.face === FRONT)) { // nothing on a street: its longest open wall is its front
    const f = E.reduce((a, b) => (b.beside < -1e8 && b.L > (a.beside < -1e8 ? a.L : 0) ? b : a));
    if (f.L > 2 && f.beside < -1e8) for (const e of E) if (e.beside < -1e8 && e.L > 1.2 && e.dx * f.dx + e.dz * f.dz > 0.95) e.face = FRONT;
  }
  const f = E.filter((e) => e.face === FRONT).sort((a, b) => b.L - a.L)[0];
  if (f) for (const e of E) if (e.face === BACK && Math.abs(e.dx * f.dx + e.dz * f.dz) < 0.6) e.face = SIDE;
  // nobody leaves a long wall blank that has light before it: it gets the windows of a back
  if (h.far < 2) for (const e of E) if (e.face === SIDE && e.gap >= 7 && e.L > 7 && e.beside < -1e8) e.face = BACK;
}

interface Shop { n: string | null; k: number; c: string; /** what the map calls it */ t?: string; /** who has the floors over this wall's shops */ up?: string[] }
/** Shops: those the map names, at the front nearest to where it puts them, and others where the kit's houses have them. */
function trades(plot: Plot, made: House[], owner: Lot[]): Shop[] {
  interface Front { h: House; e: Edge; have: { u: number; name: string; kind: number; t?: string }[]; up: string[]; seed: number; lot: Lot }
  const cells = new Cells<Front>(16), fronts: Front[] = [], out: Shop[] = [], names = new Set<string>();
  made.forEach((h, i) => {
    if (h.far > 1 || h.hung || h.open || h.use === 'church' || h.use === 'mosque' || h.use === 'temple' || h.use === 'civic' || h.use === 'shed' || owner[i].from > 0.5) return;
    h.edges.forEach((e, j) => {
      if (e.face !== FRONT || e.wet || e.beside > h.ground + 3 || e.L < 2.8) return;
      const f: Front = { h, e, have: [], up: [], seed: (owner[i].seed + j * 977) | 0, lot: owner[i] };
      fronts.push(f);
      for (let u = 4; u < e.L + 8; u += 8) cells.add(e.x + e.dx * Math.min(u, e.L), e.z + e.dz * Math.min(u, e.L), f);
    });
  });
  const ways = new Set((plot.map.segment ?? []).map((s) => String(s.props['@name'] ?? '').toLowerCase())); // (somebody put the street itself on the map as a place)
  const places = (plot.map.place ?? []).map((s) => ({ s, conf: n0(s.props.confidence), name: String(s.props['@name'] ?? ''), t: String(s.props.basic_category ?? s.props.category ?? '').toLowerCase() })).filter((p) => !GONE.test(p.name) && !(p.name && ways.has(p.name.toLowerCase()))).map((p) => ({ ...p, kind: trade(p.t) }))
    .filter((p) => (p.kind >= 0 || UPSTAIRS.test(p.t)) && p.name && p.name.length < 60 && p.conf > 0.55 && (p.s.props.operating_status ?? 'open') === 'open').sort((a, b) => b.conf - a.conf);
  for (const p of places) {
    const [x, z] = p.s.p[0], low = p.name.toLowerCase();
    if (Math.hypot(x, z) > NEAR || names.has(low)) continue;
    let best = 22, f = null as Front | null, at = 0;
    cells.near(x, z, 24, (q) => { const { e } = q, u = Math.min(e.L, Math.max(0, (x - e.x) * e.dx + (z - e.z) * e.dz)), d = Math.hypot(x - e.x - e.dx * u, z - e.z - e.dz * u); if (d < best) { best = d; f = q; at = u; } });
    if (!f) continue;
    if (p.kind < 0 || f.have.length >= Math.max(1, Math.min(30, Math.floor(f.e.L / 4.2)))) { if (f.up.length < 12) { names.add(low); f.up.push(p.name); } continue; }
    names.add(low);
    f.have.push({ u: at, name: p.name, kind: p.kind, t: p.t });
  }
  // Where life is lived in the street every other ground floor is a shop, one roller shutter beside the next, though the map has heard of few of them;
  // elsewhere, houses between shops mostly have one as well.
  const lively = plot.living === 'city' && BUSTLE.test(plot.kit.cc), among = keeping(plot), kept = new Map<string, Cells<[number, number]>>(), apart = lively ? 25 : 55, keep = (t: string, x: number, z: number): void => { let c = kept.get(t); if (!c) kept.set(t, (c = new Cells(apart))); c.add(x, z, [x, z]); };
  for (const { have, e } of fronts) for (const { name, t, u } of have) if (name && t) keep(t, e.x + e.dx * u, e.z + e.dz * u);
  for (const f of fronts) {
    const { h, e, lot } = f, whole = lot.group === lot.s.id, own = dice(lot.s.id, 'shop'); // (fronts.ts leaves the wall away by the same draw)
    if (!f.have.length && e.L >= 3 && (h.kit.use !== 'tower' || (lively && h.eave - h.ground < 34)) && (whole ? own : roll(f.seed, 3)) < among(lot.s)) f.have.push({ u: e.L / 2, name: '', kind: [7, 7, 3, 4, 6, 0, 1][Math.floor(roll(f.seed, 2) * 7)] });
    if (!f.have.length) {
      // the kit's house shows whether such a house has a shop; along quiet streets only some do
      if (!h.kit.front[4] || e.L < 3 || (whole && plot.living === 'city' && WALLED(plot.kit.cc) ? own * 2 : roll(f.seed, 1)) > (h.kit.where === 'centre' ? 0.6 : 0.3)) continue;
      f.have.push({ u: e.L / 2, name: '', kind: [7, 7, 3, 4, 6, 0, 1][Math.floor(roll(f.seed, 2) * 7)] });
    }
    const units = Math.min(31, Math.max(f.have.length, Math.round(e.L / (lively ? 3.7 : 6)), 1)), slot: ({ name: string; kind: number; t?: string } | null)[] = Array.from({ length: units }, () => null);
    for (const s of f.have.sort((a, b) => a.u - b.u)) {
      const want = Math.min(units - 1, Math.max(0, Math.floor((s.u / e.L) * units)));
      let free = -1;
      for (let i = 0; i < units; i++) if (!slot[i] && (free < 0 || Math.abs(i - want) < Math.abs(free - want))) free = i;
      slot[free] = s;
    }
    // a shop's floor lies at the higher end of its front, or a street that climbs along it runs over its window; the lower end stands on a foot
    const up = Math.max(e.ga, e.gb) + 0.05 - h.ground;
    if (up > 0.02 && up < 1.4 && !lot.part) { h.ground += up; h.eave += up; h.facts[32] = h.ground; h.facts[34] = Math.max(h.facts[34], h.ground - 0.55); }
    e.shops = units; e.shop = out.length; h.facts[11] = 1;
    if (plot.living === 'city') f.up.push(...tenants(plot.kit.cc, units, Math.round((h.eave - h.ground) / 3.4) - 1, f.up.length, (k) => roll(f.seed, 400 + k)));
    let last = '';
    slot.forEach((s, q) => {
      // whom the map does not name has the trade over the door, most of them
      // (and never a trade that somebody nearby has already: three butchers in one short street are none)
      const x = e.x + (e.dx * e.L * (q + 0.5)) / units, z = e.z + (e.dz * e.L * (q + 0.5)) / units, held = (t: string): boolean => { let is = false; kept.get(t)?.near(x, z, apart, ([a, b]) => { is ||= Math.hypot(a - x, b - z) < apart; }); return is; };
      let word = !s?.name && roll(f.seed, 60 + q) < 0.96 ? boardOf(plot.kit.cc, (k) => roll(f.seed, 100 + q * 7 + k)) : null;
      for (let j = 1; word && j < 6 && (word.name === last || held(word.t)); j++) word = boardOf(plot.kit.cc, (k) => roll(f.seed, 100 + j * 1009 + q * 7 + k));
      const name = s?.name || (word && word.name !== last ? word.name : null), kind = s?.name ? s.kind : word?.kind ?? s?.kind ?? f.have[0].kind, t = s?.name ? s.t : word?.t, pot = name ? FASCIA[kind] : PLAIN;
      last = name ?? '';
      if (!s?.name && name && t) keep(t, x, z);
      out.push({ n: name, k: kind, c: `#${pot[Math.floor((name ? dice(name) : roll(f.seed, 30 + q)) * pot.length)]}`, ...(t ? { t } : {}), ...(!q && f.up.length ? { up: f.up } : {}) });
    });
  }
  return out;
}
