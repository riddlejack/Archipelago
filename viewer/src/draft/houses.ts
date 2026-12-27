// THE DRAFT'S HOUSES: every outline of the map gets the house of the kit that suits it best, stood on its own ground, turned to its
// own street and as high as the map, or else its neighbours, say. photocopy/buildings.py does the same with more to go by; the
// tables written here are its own (docs of the numbers are there and in facade.ts), so the viewer draws both alike.
import { belfries } from './belfries';
import { borne } from './borne';
import { marbled } from './marble';
import { LAWNED } from './ground';
import { resembling, suiting, standing, supposing, type Looks, type Supposed } from './looks';
import { era, unlike, type Stuff } from './registers';
import { NO_SHOP, trades } from './shops';
import { back, dice, roadClass, turn, within, type Kit, type KitHouse, type Part, type Plot, type Shape, GALLERIES } from './plot';
import { BUSTLE } from './crowds';
import { Mesh, ROW } from './houses-mesh';
import { walks } from './houses-fronts';
import { spanning, type Span } from './houses-spans';
import { BACK, FRONT, SIDE, raise, roll, type Edge, type House, type RoofShape } from './houses-raise';
import { POINTED } from './houses-church';
import { capitols, hued, stately, type Capitol } from './capitols';
import { lights, whitened, type Light } from './lighthouse';
import { venetian } from './venice';
import { spanish } from './spain';
import { crowned } from './steeples';
import { walled, ward, warded, type Ward } from './wardtowers';
import { bodied, castled, shaft, towered, untold, type Fort } from './palaces';
import { hides } from './moots';
import { looks, turned } from './moots-heads';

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

/** A wall of raw or tarred boards, and one of painted ones. */
const BOARDS = 15, CLAPS = 17, ASHLAR = 19;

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

export interface Lot { /** a tower of the town's old wall (wardtowers.ts) */ ward?: Ward; /** a lighthouse (lighthouse.ts) */ light?: Light; /** a piece of a capitol (capitols.ts) */ capitol?: Capitol; rings: number[][]; x: number; z: number; area: number; around: number; s: Shape; seed: number; far: 0 | 1 | 2; use: string; /** a roof on posts */ open: boolean; /** cut stone: a gate, a temple */ hewn?: boolean; /** height the map tells, floors it tells */ told: number; floors: number; /** what a register of houses has of it: 0 and '' where nothing (registers.ts) */ year: number; stuff: Stuff | ''; from: number; rise: number; roof: RoofShape | null; part: boolean; who: number; group: string; /** one of the steps in which a house goes down a hillside: a floor or two high */ step?: boolean; /** a shop on the main street of an American town */ main?: boolean; /** part of a bridge the map draws as a building, and whether of its body */ span?: { of: Span; body: boolean; first: boolean }; /** an old palace with battlements, or its tower (palaces.ts) */ fort?: Fort; /** no windows: a column, or a temple of the ancients */ blind?: boolean; /** what somebody's photo shows of it (looks.ts) */ looks?: readonly number[]; /** what the map leads one to suppose of it (guess.ts) */ odds?: readonly number[]; /** and what was drawn for it from that */ supposed?: Supposed; /** whether its roof is flat, where that is sure */ flat?: boolean; /** how high it is supposed to stand to the top of its roof, where nothing tells (looks.ts: standing) */ stands?: number }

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
export class Cells<T> {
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

/** where a house the map draws with a dozen columns is most likely two thousand years old */
/** What everybody knows the color of, where the map doesn't tell it. */
const COATS: [RegExp, string][] = [[/^White House$/, '#eceae3'], [/^Casa Rosada$/, '#cf9086'], [/^(Зимний дворец|Winter Palace)$/, '#7fa696'], [/^Schloss Schönbrunn$/, '#e0bd72'], [/^(Palácio Nacional de Belém)$/, '#d99a94'], [/^Istana Merdeka$/, '#eceae3']];
const ANTIQUE = /^(GR|IT|TR|CY|MT|EG|LY|TN|DZ|SY|LB|JO)$/;
function lots(plot: Plot): Lot[] {
  const out: Lot[] = [], parts = new Map<string, Shape[]>();
  for (const s of plot.map.building_part ?? []) { const k = String(s.props.building_id ?? ''); if (k) (parts.get(k) ?? (parts.set(k, []), parts.get(k)!)).push(s); }
  const make = (s: Shape, whole: Shape, part: boolean): Lot | null => {
    if (s.kind !== 3 || s.props.is_underground === true || !s.p.length) return null;
    const p0 = s.p[0], ax = p0[0], az = p0[1];
    if (Math.hypot(ax, az) > plot.reach + 200 && !s.props['@far']) return null;
    const away = Math.hypot(ax, az), height = n0(s.props.height) - n0(s.props.min_height), slim = part && height > 2.5 && p0.length > 10 && Math.abs(turn(p0)) / 2 < Math.min(24, height ** 2 / 7);
    // (a column stays round, and so do the ends of the walls between the columns: the Brandenburg Gate stood on planks)
    const tol = away < NEAR ? (slim ? 0.03 : 0.14) : 0.45, rings = [plain(p0, tol)];
    if (rings[0].length < 6) return null;
    let area = turn(rings[0]), cx = 0, cz = 0;
    // (twice its area. A column is a part of its own: without them what they carry hung in the air at the Parthenon)
    if (Math.abs(area) < (part && n0(s.props.height) - n0(s.props.min_height) > 2.5 ? 0.6 : 5) || (away > NEAR && Math.abs(area) < 24)) return null;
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
      rings, x: cx, z: cz, area, around: round, s, seed: Math.floor(dice(part ? whole.id : s.id) * 4294967296) | 0, far: far < CLOSE ? 0 : far < NEAR ? 1 : 2, use: useOf(whole, plot.kit.cc), open: /^(roof|canopy|shelter|carport)$/.test(String(whole.props.class ?? '')), told: told > 1.5 ? told : 0, floors: Math.min(120, n0(pr.num_floors)), year: n0(whole.props['@year']), stuff: (whole.props['@stuff'] as Stuff | undefined) ?? '', looks: whole.props['@looks'] ? String(whole.props['@looks']).split(' ').map(Number) : undefined, odds: whole.props['@odds'] ? String(whole.props['@odds']).split(' ').map(Number) : undefined,
      from, rise: n0(pr.roof_height), roof: SHAPES[String(pr.roof_shape ?? '')] ?? null, part, who: 0, group: part ? whole.id : s.id,
    };
  };
  for (const s of plot.map.building ?? []) {
    const cls = String(s.props.class ?? '');
    if (n0(s.props.height) > 0 && n0(s.props.height) < 2.3 && !cls && !s.props['@name'] && Math.abs(turn(s.p[0])) / 2 < 40) continue; // (the cheeks of a stair, and no house: two of brick stood before the White House)
    const coat = COATS.find(([word]) => word.test(String(s.props['@name'] ?? '')))?.[1];
    if (coat) for (const q of [s, ...(parts.get(String(s.props.id ?? '')) ?? [])]) q.props.facade_color ??= coat;
    if (cls === 'bridge_structure' || n0(s.props.level) < 0 || s.props.made /* (somebody built it by hand: made.ts) */) continue;
    const mine = parts.get(String(s.props.id ?? '')), whole = make(s, s, false);
    if (!whole) continue;
    if (mine?.length) {
      const got = mine.map((q) => make(q, s, true)).filter((q): q is Lot => !!q), low = got.filter((q) => q.from < 1), cover = low.reduce((a, q) => a + q.area, 0) / whole.area;
      for (const q of got) if (!q.told && q.floors) q.told = q.floors * 3.3;
      const posts = got.filter((q) => q.area < 7 && q.told - q.from > Math.max(2.5, 1.6 * Math.sqrt(q.area)));
      for (const q of posts.length > 11 && ANTIQUE.test(plot.kit.cc) ? [whole, ...got] : posts) q.blind = true;
      const h = got.filter((q) => q.told).map((q) => q.told);
      // (a gate or a temple told column by column, with less on top of the columns than they are high: all of it is cut stone. The Brandenburg Gate stood there as a block of flats)
      // (a tile of the map has room for four corners of a column and no more: each is turned round again)
      if (whole.far < 2) for (const q of posts) if (q.area < 4.5 && q.around ** 2 < 19 * q.area) { const r = Math.sqrt(q.area / Math.PI) * 1.12; q.rings = [Array.from({ length: 24 }, (_, i) => (i & 1 ? q.z - r * Math.sin(((i >> 1) / 12) * 2 * Math.PI) : q.x + r * Math.cos(((i >> 1) / 12) * 2 * Math.PI)))]; }
      const over = got.find((q) => q.from > 2.5 && q.area > 0.6 * whole.area && low.length > 3 && Math.abs(q.from - Math.max(...low.map((o) => o.told))) < 0.8);
      if (over && cover < 0.75 && low.every((q) => q.told) && Math.max(...h) - over.from < 0.9 * over.from) { for (const q of got) { q.blind = q.hewn = true; q.told ||= q.from + 1; q.roof ??= 'flat'; } out.push(...got); continue; }
      if (got.length && h.length) {
        for (const q of got) if (!q.told) q.told = Math.max(q.from + 2.5, whole.told && q.from < 1 ? Math.min(whole.told, Math.max(...h)) : Math.min(...h, q.from < 1 && plot.old ? untold(whole, Math.max(...h), true) : Infinity)); // (what is untold in an old town's church is not as high as its dome)
        const level = Math.min(...mine.map((q) => n0(q.props.level))), bed = got.filter((q) => q.from < 1 && n0(q.s.props.level) === level), bridge = whole.far < 2 ? spanning(plot, whole.rings[0], bed.map((q) => ({ ring: q.rings[0], told: q.told, flat: q.roof !== 'skillion' }))) : null;
        if (bridge) for (const q of got) q.span = { of: bridge, body: bed.includes(q), first: q === bed[0] };
        if (cover > 0.55) { out.push(...got); continue; }
        // (and where nothing but a tower stands on the ground beside it, the house is not as high as that)
        const under = bodied(whole, low, !!plot.old);
        if (under) {
          whole.told = under; whole.floors = 0; whole.roof ??= plot.old ? 'hipped' : 'flat'; whole.rise = whole.roof === 'flat' ? 0 : Math.min(5, 0.3 * under); whole.part = true;
          out.push(whole);
          for (const q of got) if (q.told > under + 0.4) { q.from = Math.max(q.from, under - (whole.rise ? whole.rise + 0.5 : 0)); out.push(q); } // (from its eaves up: Bruges' belfry stands at the edge of its hall, and hung in the air over the low side of the roof)
          continue;
        }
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
  borne(out);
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
  // (whoever counts floors in France counts the ones over the shop: "one" on the main street of Rouen is two or three)
  if (plot.kit.cc === 'FR') for (const l of all) if (!l.part && !l.told && l.area > 34 && (l.floors === 1 || l.floors === 2) && /^(house|flats|shop|office|)$/.test(l.use)) l.floors += l.floors === 1 ? (l.area > 45 && roll(l.seed, 93) < 0.55 ? 2 : 1) : roll(l.seed, 93) < 0.6 ? 1 : 0;
  // (and in a town of two and three floors the fifth is under the roof: a row of plaster stood like a cliff behind the timbers of Troyes)
  if (plot.kit.cc === 'FR') {
    const n = all.filter((l) => !l.part && !l.told && l.floors > 0 && l.area > 34 && Math.hypot(l.x, l.z) < 400).map((l) => l.floors).sort((a, b) => a - b), half = n[n.length >> 1] ?? 9;
    if (half < 3.5) for (const l of all) if (!l.part && !l.told && l.floors > 3.5 && l.floors < 7 && l.area < 600) l.floors = l.floors > 4.5 ? 4 : roll(l.seed, 94) < 0.5 ? 3 : 4;
  }
  if (all.some((l) => l.s.props['@laser'])) return; // (nobody guessed them)
  for (const l of all) if (!l.part && !l.floors && !l.use && !l.s.props['@name'] && l.told > 11 && l.told > 1.7 * Math.sqrt(l.area) + 2) l.told = 0;
  // (and nobody lives or works in a needle, whatever its name)
  for (const l of all) if (!l.part && /^(house|flats|shop|office|shed)?$/.test(l.use) && l.told > 14 && l.told > 5 * Math.sqrt(l.area)) l.told = l.floors && l.floors * 3.2 < 5 * Math.sqrt(l.area) ? l.floors * 3.2 : 0;
  const most = Math.max(0, ...own(plot.kit).values());
  if (!most) return;
  for (const l of all) if (!l.part && !l.floors && !l.s.props['@name'] && l.told > 1.2 * most + 1 && l.area < 2500) l.told = 0;
}

/** Heights of American houses were learnt from pictures taken from above, and come out alike: 4.5 to 5.5 m, whether they have one floor or two. Laser surveys of
 *  fourteen suburbs (700 houses, 2011 to 2022) say which have two: those of the Middle West and the northeast, over their cellars, far more often than those of the
 *  south and west; those on small ground; and those told as higher. Naperville: 57 of 58 in truth, and 5 by the map; Plano: 8 of 53. It is right three times in four. */
function twofold(all: Lot[], plot: Plot): void {
  const { lat, lon } = plot.frame, cold = lat > 38.2 && lon > -97, capes = plot.kit.houses.some((k) => k.family === 'cape cod house') ? 0.18 : 1; // (Levittown's have their upper rooms under the roof)
  if (plot.living === 'city' || plot.old || !/^(US|CA)$/.test(plot.kit.cc)) return;
  for (const l of all) {
    if (l.s.props['@laser'] || l.part || l.floors || l.main || l.from || !l.told || l.told > 6.6 || l.told < 3.6 || l.area < 90 || l.area > 450 || !/^(house|)$/.test(l.use) || l.s.props['@name']) continue;
    const odds = (cold ? 1.22 : -0.83) + 0.43 * (l.told - 5) - 0.82 * Math.log(l.area / 200), share = (capes * (l.told < 4.9 && l.area < 190 ? 0.3 : 1)) / (1 + Math.exp(-odds)); // (the last: the small capes of the forties)
    // (a tract was built from a few plans: neighbours are mostly alike)
    const tract = dice('tract', Math.floor(l.x / 130), Math.floor(l.z / 130)), own = dice(l.group, 'two');
    if ((dice(l.group, 'plan') < 0.6 ? tract : own) < share) l.told = 7.1 + 0.7 * dice(l.group, 'top');
    else l.told = Math.min(l.told, 5.3);
  }
}

/** The shops of an American town that stand at the pavement with others beside them: a Main Street, not a row of stores behind its parking. */
function main(all: Lot[], plot: Plot, streets: Cells<Line>): void {
  if (!/^(US|CA)$/.test(plot.kit.cc) || !plot.kit.houses.some((k) => k.use === 'shop' && k.roof === 'flat')) return;
  const doors = new Cells<[number, number]>(32), got: [Lot, number][] = [];
  for (const s of plot.map.place ?? []) if (s.p[0]) doors.add(s.p[0][0], s.p[0][1], [s.p[0][0], s.p[0][1]]);
  for (const l of all) {
    if (l.far > 1 || l.part || l.open || '@known' in l.s.props || l.from > 1 || l.area < 70 || l.area > 3000 || !/^(house|flats|shop|office|)$/.test(l.use) || l.told > 21 || l.floors > 6 || (l.roof && l.roof !== 'flat')) continue;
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
  if (l.far > 1 || l.part || l.open || '@known' in l.s.props || l.from > 1 || l.area < 260 || l.area > 7000 || l.told > 15 || l.floors > 4 || !/^(house|flats|shop|)$/.test(l.use) || l.s.props['@name']) return null;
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
      got.push({ ...l, rings: [r], x: x / (r.length / 2), z: z / (r.length / 2), area, around, seed: Math.floor(dice(l.group, 'plot', n) * 4294967296) | 0, told: l.s.props['@laser'] ? l.told : l.told * (0.9 + 0.22 * dice(l.group, 'high', n)), rise: 0, group: `${l.group}/w${n}` });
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
    if ((plot.living === 'suburb' && !l.main) || l.far > 1 || l.part || l.open || '@known' in l.s.props || l.from > 1 || l.rings.length > 1 || l.area < (plot.living === 'city' || plot.old ? 100 : 200) || l.area > (lively ? 30000 : plot.old ? 7000 : 3000) || (lively && l.told > 29) || !(l.main || /^(house|flats|shop)$/.test(l.use) || (!l.use && (lively || plot.old || (plot.living === 'city' && l.told < 17)))) || l.told > (lively ? 29 : 21) || l.floors > (lively ? 8 : 6) || (l.s.props['@name'] && !lively)) { out.push(l); continue; }
    let L = 0, ux = 1, uz = 0;
    for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length, dx = o[j] - o[i], dz = o[j + 1] - o[i + 1], d = Math.hypot(dx, dz); if (d > L) { L = d; ux = dx / d; uz = dz / d; } }
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let i = 0; i < o.length; i += 2) { const a = o[i] * ux + o[i + 1] * uz, b = o[i + 1] * ux - o[i] * uz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    // (a plaza with a name is one owner's, up to some 28 m of street. Longer ones were added to and let off in stretches, and nobody painted them all in one year:
    // Kampala's stood there as one front copied for eighty metres)
    if (l.s.props['@name'] && a1 - a0 < 28) { out.push(l); continue; }
    const long = a1 - a0, deep = b1 - b0, block = (lively || plot.old) && deep > 26;
    const front = (plot.living === 'city' || plot.old) && long > 17 && deep > 5.5 && l.area > 0.55 * long * deep && along((a0 + a1) / 2 * ux - (b0 + b1) / 2 * uz, (a0 + a1) / 2 * uz + (b0 + b1) / 2 * ux, ux, uz, deep);
    if ((deep > 42 && !block) || long < 0.8 * deep || (!front && (long < 21 || l.area < 200 || l.area < (block ? 0.6 : 0.78) * long * deep))) { out.push(l); continue; }
    if (!plot.old && !lively) {
      let n = 0;
      doorsBy.near(((a0 + a1) / 2) * ux - ((b0 + b1) / 2) * uz, ((a0 + a1) / 2) * uz + ((b0 + b1) / 2) * ux, (long + deep) / 2 + 8, ({ 0: x, 1: z }) => { const a = x * ux + z * uz, b = z * ux - x * uz; if (a > a0 - 3 && a < a1 + 3 && b > b0 - 4 && b < b1 + 4) n++; });
      if (n < (long > 40 && l.use !== 'flats' ? 1 : 2)) { out.push(l); continue; }
    }
    const m = Math.max(2, Math.round(long / (Math.max(l.told, 3.2 * l.floors) > 14 && lively ? 9 + 6 * dice(l.group, 'plot') : 8 + 4 * dice(l.group, 'plot')))), cut = (k: number): number => (k <= 0 ? a0 - 1 : k >= m ? a1 + 1 : a0 + (long * (k + 0.5 * (dice(l.group, 'cut', k) - 0.5))) / m), got: Lot[] = [];
    // (what was seen from space of a row drawn as one is the height of its highest. Among them stand houses of two and three floors that nobody has built up yet)
    const uneven = (l: Lot, q: number, long: number): number => {
      if (l.s.props['@laser']) return l.told;
      const v = dice(l.group, 'high', q);
      if (!lively || long < 26 || l.told < 9) return l.told * (0.92 + 0.2 * v);
      return dice(l.group, 'small', q) < 0.4 ? Math.max(6.8, l.told * (0.36 + 0.3 * v)) : l.told * (0.78 + 0.32 * v);
    };
    // (a whole block drawn as one: houses back to back, as deep as each has light for)
    // (how many of the floors told of the whole one of them lacks. In a lively town they are unequal: a straight eave down a whole street is Europe's)
    const lacks = (q: number): number => (l.floors < 3 || dice(l.group, 'low', q) >= (lively ? 0.46 : 0.28) ? 0 : lively && l.floors > 3 && dice(l.group, 'lower', q) < 0.45 ? 2 : 1);
    const rows = block ? Math.max(2, Math.round(deep / 17)) : 1;
    for (let q = 0; q < m * rows; q++) {
      const k = q % m, j = (q - k) / m, one = slab(o, ux, uz, cut(k), cut(k + 1)), strip = rows > 1 && one.length > 5 ? slab(one, -uz, ux, j ? b0 + (deep * j) / rows : b0 - 1, j < rows - 1 ? b0 + (deep * (j + 1)) / rows : b1 + 1) : one;
      const r = strip.length < 6 ? strip : plain(strip, 0.14), area = r.length < 6 ? 0 : Math.abs(turn(r)) / 2;
      if (area < 12) continue;
      let x = 0, z = 0, around = 0;
      for (let i = 0; i < r.length; i += 2) { const e = (i + 2) % r.length; x += r[i]; z += r[i + 1]; around += Math.hypot(r[e] - r[i], r[e + 1] - r[i + 1]); }
      got.push({ ...l, rings: [r], x: x / (r.length / 2), z: z / (r.length / 2), area, around, seed: Math.floor(dice(l.group, 'plot', q) * 4294967296) | 0, floors: l.floors - lacks(q), told: l.floors ? l.told - (lacks(q) * l.told) / (l.floors + 0.4) : uneven(l, q, long), rise: 0, group: `${l.group}/p${q}` });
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
function terraces(all: Lot[], plot: Plot, /** hears how: whose steps run which way, and how many there are */ how: number[] = []): Lot[] {
  const flat = plot.kit.houses.filter((k) => k.roof === 'flat').length > 0.4 * plot.kit.houses.length, out: Lot[] = [], tall = high(plot);
  // (in the Alps and the north a house is dug into its hill under one broad roof; only what is very large goes down in steps, and then in large ones. In small ones a barn at Wengen was a heap of fourteen huts)
  const dug = /^(CH|AT|DE|LI|SI|CZ|SK|PL|NO|SE|FI|IS|DK|EE|LV|LT)$/.test(plot.kit.cc);
  for (const [who, l] of all.entries()) {
    const o = l.rings[0], broad = dug || l.use === 'shed';
    if (l.far > 1 || l.part || l.open || '@known' in l.s.props || l.from > 1 || l.area < 34 || l.use === 'church' || l.use === 'civic' || l.use === 'mosque' || l.area > 2500) { out.push(l); continue; }
    // how the ground falls under it, by all its corners and the middles of its walls
    let lo = Infinity, hi = -Infinity, xx = 0, xz = 0, zz = 0, xy = 0, zy = 0, mean = 0;
    const at: [number, number, number][] = [];
    for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length; for (const [x, z] of [[o[i], o[i + 1]], [(o[i] + o[j]) / 2, (o[i + 1] + o[j + 1]) / 2]]) { const y = plot.ground(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); mean += y; at.push([x - l.x, z - l.z, y]); } }
    const fall = hi - lo;
    if (fall < Math.max(broad ? 7 : flat ? 3.2 : 5.6, 3.2 * tall)) { out.push(l); continue; }
    mean /= at.length;
    for (const [x, z, y] of at) { xx += x * x; xz += x * z; zz += z * z; xy += x * (y - mean); zy += z * (y - mean); }
    const det = xx * zz - xz * xz || 1, gx = (xy * zz - zy * xz) / det, gz = (zy * xx - xy * xz) / det, G = Math.hypot(gx, gz);
    if (G < 0.12) { out.push(l); continue; }
    // the steps run with the wall that lies most nearly along the slope
    let ux = gx / G, uz = gz / G, best = 0.8;
    for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length, dx = o[j] - o[i], dz = o[j + 1] - o[i + 1], L = Math.hypot(dx, dz); if (L > 3) for (const [a, b] of [[dx / L, dz / L], [-dx / L, -dz / L], [-dz / L, dx / L], [dz / L, -dx / L]]) { const c = (a * gx + b * gz) / G; if (c > best) { best = c; ux = a; uz = b; } } }
    const reach = (ax: number, az: number): [number, number] => { let a = Infinity, b = -Infinity; for (let i = 0; i < o.length; i += 2) { const v = o[i] * ax + o[i + 1] * az; a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; };
    const [a0, a1] = reach(ux, uz), [b0, b1] = reach(-uz, ux), n = Math.max(2, Math.min(9, Math.round(fall / ((broad ? 6 : 3) * tall)), Math.floor((a1 - a0) / 3.2))), m = b1 - b0 > (broad ? 20 : 13) ? Math.round((b1 - b0) / (broad ? 14 : 8)) : 1, got: Lot[] = [];
    if (a1 - a0 < (broad ? 13 : 6.4)) { out.push(l); continue; }
    how.push(who, ux, uz, n);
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

/** Where a slender old tower with no name is a belfry or a gate's, and not a block of flats. */
const STEEPLED = /^(AT|BE|CH|CZ|DE|DK|EE|ES|FR|GB|HR|HU|IE|IT|LT|LU|LV|MT|NL|NO|PL|PT|RO|SE|SI|SK|UA)$/;
/** The kit's own house for a lot. */
const RAW = /^((unfinished|raw|bare) brick|red brick frame)/, EARTH = /^(medina|arid earth|adobe|kasbah|sahel|mud)/, CLAD = /^iron clad/;
/** Houses that say where one is, in countries whose streets are otherwise full of plain walls that could stand anywhere. */
/** where every house is painted another color than those beside it */
const MOTLEY = /^alsatian/;
/** Houses of towns that climb a cliff: two and three floors over each other's roofs. */
const SHEER = /^(amalfi|ligurian)/;
const TIMBERS = /^(alsatian house|half timbered)$/;
/** Where houses in a row turn their eaves to the street, and a gable there is a barn's: the Mediterranean, and what Spain and Portugal built overseas. */
const EAVED = /^(IT|SM|ES|PT|MT|HR|GR|MX|GT|HN|SV|NI|CR|PA|CO|VE|EC|PE|BO|CL|AR|UY|PY|CU|DO|PR|BR)$/;
const OWN = /^(half timbered|alsatian house|machiya|iron clad house|iron hill house|falu cottage|nordic timber|shophouse|yellow shophouse|brazilian colonial|colonial town|hanok|khmer row house|swahili house|ottoman house|spanish main house|creole house|canal house|dutch town house|flemish house|log izba|medina)/;
/** the shops of the streetcar streets out West: boards behind a false front, painted, a floor or two */
const STORE = /^west storefront$/;
/** In the big towns of Africa and Asia the house of one to three floors its owner began with still stands beside the block of six its neighbour has put up since:
 *  how high such a one is, where nobody has measured it (0: none). They all came out as high as each other, like a street in Europe. */
const humble = (plot: Plot, l: Lot): number => (plot.living !== 'city' || plot.old || l.told || l.floors || l.part || l.main || l.area < 40 || l.area > 420 || (l.use && l.use !== 'house' && l.use !== 'shop') || !BUSTLE.test(plot.kit.cc) || roll(l.seed, 91) > 0.36 ? 0 : 3.3 * (1 + Math.floor(roll(l.seed, 92) * 2.7)));

/** and rows that a quarter is known by and mostly made of: a first view looks for them, though nobody has to sow them */
const FAMED = /^(brownstone|west storefront|hanse brick house|brussels house|brussels brick|tenement|painted tenement|terrace lace|sf victorian|sf edwardian|london stucco|bath stone terrace|haussmann|pera house|creole townhouse|gruenderzeit)$/;
const GUILD = /^guild house/;
/** The great squares of the Low Countries' south, where the guilds had their houses. */
const GUILDS = /\b(grote markt|grand[- ’']?place|place des h[ée]ros|korenmarkt|graslei|korenlei)\b/i;
function chooser(plot: Plot, shown: Looks | null) {
  const K = plot.kit.houses.filter((k) => k.facts.length > 60), bad = new Float64Array(K.length), fam = K.map((k) => dice(k.family) * 4294967296 | 0), bureau = K.map((k) => k.use !== 'tower' && ((k.facts[3] === ASHLAR && k.facts[0] > 0.35) || /office|curtain|loft|modern/.test(k.family))), wall = K.map((k) => bodyOf(k)), time = K.map((k) => era(k.family)), any = new Set(K.map((k) => k.use));
  const guilds = K.some((k) => GUILD.test(k.family)) ? (plot.map.land_use ?? []).concat(plot.map.segment ?? []).filter((s) => GUILDS.test(String(s.props['@name'] ?? ''))).flatMap((s) => s.p.map((p) => ({ p, far: s.kind === 3 ? 6 : 11 }))) : [];
  /** Does this house stand on such a square? */
  const guilded = (l: Lot): boolean => l.area < 2500 && (!l.use || /^(house|flats|shop|office|hotel)$/.test(l.use)) && guilds.some(({ p, far }) => { for (let i = 0; i + 3 < p.length; i += 2) { const [ax, az, bx, bz] = [p[i], p[i + 1], p[i + 2], p[i + 3]], q = (bx - ax) ** 2 + (bz - az) ** 2 || 1; for (let j = 0; j < l.rings[0].length; j += 2) { const x = l.rings[0][j], z = l.rings[0][j + 1], t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / q)); if (Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) < far) return true; } } return false; });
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
  const inns = K.map((k) => /hotel$/.test(k.family));
  const plate = plot.living === 'city' && /^(AR|UY)$/.test(plot.kit.cc), fits = suiting(K);
  let usual = 0;
  for (let i = 0, n = 0; i < mids.length; i++) { n += mids[i][1]; usual = mids[i][0]; if (n > 0.68 * whole) break; }
  return (l: Lot, c: Company, flat: boolean, party: number, beside: KitHouse[] = []): KitHouse => {
    const la = Math.log(l.area), block = (Math.floor((l.x - ex) / 70) * 7919 + Math.floor((l.z - ez) / 70)) | 0, h = l.told || (l.floors ? l.floors * 3.2 : 0), low = humble(plot, l), guess = low || h || (l.stands ? wallsUp(l, flat) : c.high), sure = h || low ? 1 : l.stands ? 0.6 : 0.35 * c.sure, high = h > 45 && any.has('tower') && !/^(church|mosque|temple)$/.test(l.use);
    const want = l.main ? 'shop' : l.use === 'office' ? (h > 34 ? 'tower' : 'flats') : l.use === 'mosque' ? 'church' : l.use === 'temple' ? (EAST.test(plot.kit.cc) ? 'house' : 'church') : l.use, pitched = l.roof ? l.roof !== 'flat' : l.use === 'temple';
    // (a church's tower is a church's, however high: Krakow's wore the windows of an office tower)
    const lone = plot.living === 'city' && !l.part && l.area > 320 && guess > 13 && !/^(church|mosque|temple|shed)$/.test(l.use);
    // (what covers a whole block of such a city as one outline is its market or its plaza of shops: bands of windows, not two hundred balconies. Lagos, Tejuosho market)
    const plaza = plot.living === 'city' && !plot.old && l.area > 7000 && guess > 9 && guess < 40 && (!l.use || l.use === 'shop' || l.use === 'office') && BUSTLE.test(plot.kit.cc);
    const bells = want === 'church' && any.has('church') && ((h > 13 && h > 1.3 * Math.sqrt(l.area)) || (l.use === 'church' && (l.part || !!plot.old)));
    const cell = (Math.floor((l.x - ex) / 30) * 7919 + Math.floor((l.z - ez) / 30)) | 0, here = c.where < 2 && plot.living !== 'country' && roll(cell, 71) < 0.55, lead = named[Math.floor(roll(cell, 72) * named.length)];
    const inn = l.area > 170 && /hotel|resort|guest_?house|hostel|grandhotel|kurhaus/i.test(`${l.s.props.class ?? ''} ${l.s.props['@name'] ?? ''}`);
    let shops = 0;
    for (const q of raw) if ((q[0] - l.x) ** 2 + (q[1] - l.z) ** 2 < 4900) shops++;
    const guild = guilds.length > 0 && guilded(l);
    let best = Infinity, who = 0;
    bad.fill(Infinity);
    for (let i = 0; i < K.length; i++) {
      const k = K[i], u = k.use;
      if (bells && u !== 'church') continue;
      // (a tower is not picked by what is common in the old streets round it, nor by the ground it covers: its likes stand in every part of a big city)
      let s = high && u === 'tower' ? 0.25 * like[i] + tallest(k.family, guess, l.seed) : like[i] + 1.1 * Math.min(2.6, Math.abs(la - size[i])) + 0.75 * Math.abs(at[i] - c.where);
      // (on an old town's main street its own kind of house is built a floor or two higher)
      const own_ = guess > wall[i] && (known?.has(k.family) ? guess < 15.5 : here && says[i] && l.area < 700 && k.family === lead && guess < Math.min(17.5, 1.7 * most.get(k.family)!)) ? 0.4 : 1;
      if (guess && !(high && u === 'tower')) s += (0.7 * own_ * sure * Math.min(14, Math.abs(guess - wall[i]))) / Math.max(2.2, guess * 0.16);
      if (guess > 1.6 * most.get(k.family)! + 2.5) s += (high && u !== 'tower' ? 12 : 3) * (high && u === 'tower' ? 0 : sure);
      // (in an old town a broad house is a bigger one of its own kind, not a block of flats)
      if (known?.size && !known.has(k.family) && h < 1.4 * Math.max(...known.values()) && (u === 'house' || u === 'flats' || u === 'shop')) s += 5;
      // (nobody piled up earth and lime for five floors and more: what is that high among them was poured in the last sixty years)
      if (!h && !low && !l.stands && c.where === 0 && plot.living === 'city' && !l.part && l.area > 45) s += (2.2 * Math.max(0, 0.62 * (guess || usual) - wall[i])) / Math.max(2.5, 0.2 * (guess || usual));
      if (known?.has(k.family) && TIMBERS.test(k.family) && guess < 15.5 && l.area < 420) s -= plot.kit.id === 'fr-dijon' ? 0.7 : plot.kit.cc === 'FR' && !MOTLEY.test(k.family) ? 2.2 : 1.2; // (carpenters went up to three and four floors there: the higher half of the houses is not all plaster; but Burgundy's dukes and lawyers built in stone, and timber is one house in five there)
      // (two of seven in Antwerp are of red brick banded with stone)
      if (GUILD.test(k.family)) s += guild && !l.part ? (k.facts[3] === BRICK ? (roll(l.seed, 171) < 0.3 ? -18 : 14) : -12) : 14;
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
      // (where the region has a kind of house for its inns, what the map calls one is built so, and no hut is. Wengen's hotels are pale and plastered among brown chalets)
      if (inns[i]) s += inn ? -4 : l.area < 170 ? 2.5 : 0;
      // (the shops of a small American town are of brick behind a cornice, whatever its houses are of)
      if (l.main) s += STORE.test(k.family) ? -1.1 : (u === 'shop' ? 0 : 2) + (k.roof === 'flat' ? 0 : 5) + (k.facts[3] === BRICK ? (wooden ? 0.5 : bricky) : k.facts[3] === BOARDS || k.facts[3] === CLAPS ? 4 : 0);
      // (what stands on a whole plot of a city's middle, five floors and more, and is nobody's home, was built for offices: in pale stone or the plain grids of later)
      if (bureau[i] && l.area > 350 && guess > 13 && guess < 45 && (l.use === 'office' || l.use === 'shop' || !l.use) && plot.living === 'city') s -= 1.3;
      if (l.use === 'temple' && want === 'house' && k.roof === 'flat') s += 9;
      if (flat ? k.roof !== 'flat' : pitched && k.roof === 'flat') s += 0.7; else if (l.roof && k.roof === l.roof) s -= 0.5;
      if (k.row !== party > 0.18) s += 0.4;
      // (in a town's middle hardly two that lean on each other are of one builder and one year)
      for (const q of beside) s += q === k ? 1.6 : q.family === k.family ? 0.3 : 0;
      // (and in Flanders a plastered front stands between brick ones: five in a row and nobody knew it for Ghent)
      // (a terrace of London stands four floors high and its mansions five: what is told to be taller is a block of flats of our time. Camden's canal had a Georgian cliff of eight)
      if ((l.floors > 5.5 || l.told > 19) && /^(london stock|red london brick|british semi|english )/.test(k.family)) s += 4 + 2 * Math.max(0, l.floors - 6);
      if (k.family === 'flemish house' && k.facts[3] !== BRICK) for (const q of beside) s += q.facts[3] !== BRICK ? 1.7 : 0;
      // (in a town's middle one of them stands in every stretch of thirty metres or so)
      if (here && says[i]) s -= (k.family === lead ? 2.1 : 0.5) * (l.area > 700 ? 0 : 1); // (a block of flats is no farmhouse of the old kind, however broad)
      // (a kind of house that is built of brick is of brick in nine cases of ten, and rendered over in the tenth)
      if (k.facts[3] === RENDER && / brick$/.test(k.family) && plot.living === 'suburb') s += 3;
      // (what is low in the grid of a city on the Plate is older than concrete: tall doors, hoods and a cornice, seven of ten. Plaza Serrano's corner was a green box)
      if (plate && c.where < 2 && guess < 13.5 && /^(flat|painted) concrete$/.test(k.family) && l.area > 45 && roll(l.seed, 61) < 0.72) s += 2.4;
      // (a homestead with green shutters is no block in the middle of Cape Town)
      if (k.family === 'cape dutch' && plot.living === 'city') s += guess > 7 || l.area > 220 ? 7 : 2;
      if (l.year || l.stuff) s += unlike(l, time[i], k.facts[3]);
      if (shown && !high && l.looks) s += shown.against(l.looks, i);
      if (plaza && /^(office grid|office ribbon|modern infill)$/.test(k.family)) s -= 14;
      // (a plaza, a hotel or a block of offices is somebody's own: four in a row in Kampala wore the same balconies, and read as one house a hundred metres long)
      s += lone ? 0.3 * roll(fam[i], block) + 2.4 * roll(l.seed, i + 100) : 0.9 * roll(fam[i], block) + 0.8 * roll(l.seed, i + 100);
      bad[i] = s;
      if (s < best) { best = s; who = i; }
    }
    // (nobody photographed it: then the map has its say, or else the street, unless a register says what it is of)
    const free = !high && !l.looks && !l.main && !l.part, other = !free ? null : l.supposed ? (/^(house|flats|shop|office)$/.test(K[who].use) ? (i: number): number => fits(l.supposed!, i) : null) : l.stuff ? null : shown?.instead(who, l.area, [211, 212, 213, 214, 215].map((q) => roll(l.seed, q))) ?? null;
    if (other) { best = Infinity; bad.forEach((b, i) => { const s = b + other(i); if (s < best) { best = s; who = i; } }); }
    return K[who];
  };
}
const WALLTOWER = /(turm|türmlein|türmchen|tor|törlein|tower|gate|toren|poort|baszta|brama|wieża|věž|brána|veža|torony|kapu|torn|port)$|^(tour|torre|porte|porta|puerta|torres|turnul|poarta|baszta|brama|wieża)\b/i;
const round = (r: number[]): number => { let P = 0; for (let i = 0, n = r.length; i < n; i += 2) P += Math.hypot(r[(i + 2) % n] - r[i], r[(i + 3) % n] - r[i + 1]); return P; };
/** How near an outline comes to a square, which has 1: a strip four times as long as it is broad has .64. */
const plump = (r: number[], area: number): number => (16 * area) / round(r) ** 2;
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
/** Lands where a brown house is one of dark boards. */
const TIMBERED = /^(CH|AT|LI|SI|SK)$/;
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
  // (and where chalets stand, the brown that people wrote down is the wood of their boards: plaster there is white, cream or yellow, seldom dark and never a full blue)
  const stained = ([r, g, b]: number[]): boolean => TIMBERED.test(kit.cc) && ((r > g && g > b && b * b < 0.62 * r * r && r < 0.72) || Math.max(r, g, b) < 0.68 || b > r + 0.2);
  // (in Japan and Korea a wall that somebody called blue is a grayish tile: full blues and greens are a shop's there, not a house's)
  const loud = ([r, g, b]: number[]): boolean => /^(JP|KR)$/.test(kit.cc) && Math.max(g, b) > r + 0.07;
  // (black is a new villa here and there, which its own entry on the map tells, and no custom)
  // (what is common somewhere in the country need not be so here; and in a street of brick the odd bright front is what people wrote down)
  const pot = h.pot.map(([c, w]) => ({ c: [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), w })).filter((q) => !clay(q.c) && !stained(q.c) && !loud(q.c) && Math.max(...q.c) > 0.33 && (!h.wide || off(q.c) < 2.4 * spread)), all = pot.reduce((a, q) => a + q.w, 0);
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
/** A square stack of brick, plastered or not, under a slab: with no pots on it (Alsace, the Alps, carpenters' towns outside England). */
const lucarnes = (cc: string, family: string): { dormers?: [number, boolean] } => (cc === 'FR' && /^(half timbered|(french|burgundian) town house|old french town|breton granite|harled house)$/.test(family) ? { dormers: [0.58, true] } : /^(DE|FR)$/.test(cc) && /^(half timbered|franconian|alsatian)/.test(family) ? { dormers: [0.45, false] } : {});
const PLAIN_STACK = /^(alsatian|franconian|half timbered|german house|alpine)|chalet/;
/** Where every parish church has a dome of glazed tiles, green and yellow round Naples and in Sicily, blue on Valencia's coast, over walls washed white or cream. */
const glazedDomes = (cc: string, lat: number, lon: number): number[] | null => (cc === 'IT' && lat < 41.35 && lon > 12 && !(lon > 15.9 && lat > 39.9) ? [0.2, 0.25, 0.085] : cc === 'ES' && lat > 37.8 && lat < 40.4 && lon > -1 && lon < 1 ? [0.05, 0.11, 0.24] : null);
/** Where big churches have a dome over the middle, and of what sort. */
function domed(cc: string, area: number, u: number, glazed: boolean): House['dome'] {
  if (glazed) return area > 170 ? 'dome' : '';
  if (/^(GE|AM)$/.test(cc)) return area > 90 ? 'cone' : '';
  if (/^(RU|UA|BY)$/.test(cc)) return area > 120 ? 'onion' : '';
  if (/^(GR|CY|BG|RS|MK|ME|RO|MD|AL|XK|EG|ET)$/.test(cc)) return area > 90 ? 'dome' : '';
  return /^(IT|MT|VA|SM|ES|PT|HR|MX|GT|CO|PE|EC|BO|CU|AR|CL|VE|BR|PH)$/.test(cc) && area > 650 && u < 0.6 ? 'dome' : '';
}
/** How high a kit house's walls are, its gable left out. */
/** How high the walls are of a house that is supposed to stand so high with its roof. */
const wallsUp = (l: Lot, flat: boolean, pitch = 0.6): number => Math.max(2.6, l.stands! - (flat ? 0.45 : Math.min(0.22 * Math.sqrt(l.area) * pitch, l.stands! * 0.35)));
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

/** No house ends in a blade: where two long walls meet at less than a third of a right angle, or little more, a corner nobody leans on is cut off where the house is
 *  still broad enough for a wall. Seen from beside it, such a corner stood against the sky as a sheet of paper. */
const KEEN = 0.66, NOSE = 1.8;
function blunted(all: Lot[]): void {
  const near = new Cells<Lot>(16);
  for (const l of all) if (l.far < 1) for (let i = 0, o = l.rings[0]; i < o.length; i += 2) near.add(o[i], o[i + 1], l);
  for (const l of all) {
    if (l.far > 0 || l.area < 20) continue;
    const o = l.rings[0], q: number[] = [], n = o.length, way = Math.sign(turn(o));
    for (let i = 0; i < n; i += 2) {
      const a = (i + n - 2) % n, b = (i + 2) % n, ax = o[a] - o[i], az = o[a + 1] - o[i + 1], bx = o[b] - o[i], bz = o[b + 1] - o[i + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      const angle = Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb || 1)))), d = NOSE / (2 * Math.sin(angle / 2) || 1e-6);
      let cut = angle < KEEN && Math.sign(bx * az - bz * ax) === way && d < 0.6 * Math.min(la, lb);
      // (a corner that touches the house next door stays: the two are one wall there)
      if (cut) near.near(o[i], o[i + 1], 30, (t) => { if (cut && t !== l && beside(t.rings[0], o[i], o[i + 1]) < 0.6) cut = false; });
      if (cut) q.push(o[i] + (ax / la) * d, o[i + 1] + (az / la) * d, o[i] + (bx / lb) * d, o[i + 1] + (bz / lb) * d); else q.push(o[i], o[i + 1]);
    }
    if (q.length > n) { l.rings[0] = q; l.area = Math.abs(turn(q)) / 2 - l.rings.slice(1).reduce((s, h) => s + Math.abs(turn(h)) / 2, 0); }
  }
}
/** How far a spot is from an outline's walls. */
function beside(p: number[], x: number, z: number): number {
  let least = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1)));
    least = Math.min(least, Math.hypot(p[j] + dx * t - x, p[j + 1] + dz * t - z));
  }
  return least;
}

type Built = Part & { /** where the houses stand that a region is known by, x and z by turns */ signs?: number[] };
/** `laid`: when the ground lies as the streets left it. Which houses there are hangs on nothing but the map, and is found out before that; and which of them go down a hillside in steps
 *  hangs on the ground as it was leveled for the streets (`leveled`), and hardly ever on what is done to it after that: so all of them are thought out then, and once more if it was another. */
export async function houses(plot: Plot, laid?: Promise<void>, leveled?: Promise<void>): Promise<Built> {
  const said = lots(plot);
  // (a village hall in Bali or Laos is a house of the place: columns and a cornice are what Europe gave its town halls, and only great ones wear them elsewhere)
  if (/^(ID|TH|LA|KH|VN|MM|MY|PH|JP|KR|CN|TW|NP|BT|LK|BD|MA|DZ|TN|EG|TR|IR|YE|OM|SA|GH|NG|KE|UG|TZ|RW|ET|SN|ML|BF|CI|CM|MG|MZ|ZM|MW)$/.test(plot.kit.cc)) for (const l of said) if (l.use === 'civic' && l.area < 900) l.use = '';
  // (the tower of a town hall, or of a town's old wall, has a stair in it and a clock or bells on top, and nobody's bedroom windows: Kraków's stood there as a block of flats)
  const naves = said.filter((l) => l.use === 'church' && l.area > 90).map((l) => [l.x, l.z, Math.sqrt(l.area)] as const), wards: Lot[] = [];
  // (many a tower on the wall has its name on the map and no height: as high as such towers are for their breadth)
  if (plot.old && STEEPLED.test(plot.kit.cc)) for (const l of said) if (!l.part && !l.told && l.area > 14 && l.area < 190 && l.rings.length === 1 && /^(|civic)$/.test(l.use) && WALLTOWER.test(String(l.s.props['@name'] ?? '')) && plump(l.rings[0], l.area) > 0.6) { l.told = Math.min(34, 3.5 * Math.sqrt(l.area)); l.use = ''; wards.push(l); }
  // (nor a church: the bay of the White House had lancets)
  for (const l of said) if (!/^(US|CA|AU|NZ)$/.test(plot.kit.cc) && (l.use === 'civic' || (l.use === '' && plot.old && STEEPLED.test(plot.kit.cc))) && l.told > 19 && l.told < 165 && l.area > 12 && l.area < 340 && l.told > 2.3 * Math.sqrt(l.area)) {
    if (l.use === '' && !l.part && !l.hewn && !l.roof?.match(/dome|onion/) && l.told < 58 && l.area < 190 && l.rings.length === 1 && warded(l.x, l.z, l.area, naves)) wards.push(l); // (one that stands by itself is the wall's)
    l.use = 'church';
  }
  // (a tower told of in parts is one building: where a part of it is a church's, the shaft under it is no block of flats. And its whole outline, told as high as the tip, is no
  // part of it, or it hides the tower that stands in it. Utrecht's Dom, 112 m)
  const holy = new Map<string, Lot[]>();
  if (plot.old && STEEPLED.test(plot.kit.cc)) for (const l of said) if (l.part && (l.use === 'church' || !l.use)) { const g = holy.get(l.group); if (g) g.push(l); else holy.set(l.group, [l]); }
  for (const g of holy.values()) {
    if (g.length < 2 || !g.some((l) => l.use === 'church' && l.told > 30)) continue;
    const tip = Math.max(...g.map((l) => l.told)), broad = Math.max(...g.map((l) => l.area)), husk = g.length > 2 ? g.find((l) => l.told > 45 && l.told >= tip - 0.1 && l.area > 0.9 * broad) : undefined;
    for (const l of g) l.use = 'church';
    if (husk) said.splice(said.indexOf(husk), 1);
  }
  lights(said, plot); // (before anybody parts them into houses)
  const near = roads(plot);
  // (and a long thin strip of a building in a town that has such towers is the wall between them, with the watch's walk under its roof)
  const strips = wards.length > 1 ? said.filter((l) => !l.use && !l.part && l.rings.length === 1 && l.told < 12 && l.area > 40 && l.area < 1400 && plump(l.rings[0], l.area) < 0.3 && l.area / round(l.rings[0]) < 1.7) : [];
  for (const l of strips) { l.blind = true; l.told ||= 7; l.ward = { way: null, toothed: false, high: l.told, wall: true }; }
  for (const l of wards) if (l.use === 'church') { const under: Line[] = []; near.near(l.x, l.z, 16, (t) => under.push(t)); l.ward = ward(l.x, l.z, l.area, plot.kit.cc, l.told, plot.frame.lat, under); }
  main(said, plot, near);
  const apart = plots(said, plot);
  if (laid) {
    await leveled;
    const before: number[] = [], after: number[] = [];
    let again: Lot[] = [];
    const built = await up(terraces(apart.map((l) => ({ ...l, rings: [...l.rings] })), plot, before), plot, near, laid.then(() => { again = terraces(apart, plot, after); return after.length === before.length && after.every((v, i) => v === before[i]); }));
    return built ?? (await up(again, plot, near))!;
  }
  return (await up(terraces(apart, plot), plot, near))!;
}

/** Puts them up. `still`: when the ground lies for good, and whether these are still the houses on it; nothing comes of it if they are not. */
async function up(all: Lot[], plot: Plot, near: Cells<Line>, still?: Promise<boolean>): Promise<Built | null> {
  const kit = plot.kit;
  blunted(all);
  if (/^(US|CU)$/.test(kit.cc)) all = capitols(all, plot);
  for (const l of all) if (l.light) l.use = '';
  // (tanks of staves on iron legs stand on the roofs of American cities and nowhere else)
  if (kit.cc !== 'US') for (const k of kit.houses) if (k.items.some((q) => q[0] === 0)) k.items = k.items.filter((q) => q[0] !== 0);
  if (!all.length || !kit.houses.length) return { files: {}, doc: {} };
  if (plot.old) { towered(all, plot, Math.max(0, ...own(plot.kit).values())); lowered(all, plot); }
  twofold(all, plot);
  const shown = resembling(kit.houses.filter((k) => k.facts.length > 60), all.filter((l) => !l.part && l.looks).map((l) => l.looks!));
  // (a roof that a photo shows, or shows to be missing, is known, unless the map or a laser says otherwise)
  if (shown) for (const l of all) if (l.looks && !l.part) { if (!l.roof) l.flat = shown.flat(l.looks) ?? undefined; const hue = shown.hue(l.looks); if (hue) l.s.props.facade_color ??= hue; }
  // (nothing is supposed of an old town that has a kit of its own; and what stands high or covers much has the roof of its kind)
  if (!plot.old && all.some((l) => l.odds)) {
    const homes = all.filter((l) => !l.part && /^(|house|flats|shop|office)$/.test(l.use));
    supposing(homes).forEach((s, i) => { const l = homes[i]; if (!s) return; l.supposed = s; if (!l.roof && l.area < 1500 && Math.max(l.told, l.floors * 3.2) < 27) l.flat = s[1] === 0; });
    standing(homes).forEach((h, i) => { if (h) homes[i].stands = h; });
  }
  const round = company(all), choose = chooser(plot, shown), steps = high(plot);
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
      else if (l.far < 1 && L > 4) {
        // how much of it a house that stands farther out covers, from either end
        let a = 0, b = L, wa = 0, wb = 0;
        for (let u = 0.25, q = 0; u < L && (q = by(u / L)); u += 0.5) { a = u + 0.25; wa = q; }
        for (let u = L - 0.25, q = 0; u > a && (q = by(u / L)); u -= 0.5) { b = u - 0.25; wb = q; }
        if ((a > 0.7 || L - b > 0.7) && b - a > 2.6) e.seen = [a > 0.7 ? a : 0, L - b > 0.7 ? b : L, wa, wb];
      }
      edges.push(e);
    }
    return { edges, party: party / Math.max(l.around, 1) };
  });
  // ---- which house, how high, on what ground
  const tidy = plot.living !== 'city' && LAWNED.test(kit.cc); // (rain gutters of white tin on every house there)
  const covered = walks(kit.cc, plot.frame.lat, plot.frame.lon), made: House[] = [], owner: Lot[] = [], F = kit.houses[0].facts.length, by: Record<string, KitHouse[]> = { flat: kit.houses.filter((k) => k.roof === 'flat'), sloped: kit.houses.filter((k) => k.roof !== 'flat') }, same = new Map<string, KitHouse[]>();
  const damp = DAMP.test(kit.cc) && !DRY.test(kit.rc);
  const shiny = glazedDomes(kit.cc, plot.frame.lat, plot.frame.lon);
  for (const k of kit.houses) { const s = `${k.family}/${k.facts[3]}/${k.facts[56]}`; (same.get(s) ?? (same.set(s, []), same.get(s)!)).push(k); }
  const grounds = new Map<string, number>(), paint = paints(kit);
  // a house told in parts is one house: they are all built as the biggest of them is
  const chief = new Map<string, number>(), chosen = new Map<string, KitHouse>(), bulk = (l: Lot): number => l.area * Math.max(l.told - l.from, 3), shore = plot.shore;
  const hues = new Map<string, unknown>(); // the colour one part has, for those of which nothing is said
  all.forEach((l, i) => { if (l.part) { if (l.s.props.facade_color && !hues.has(l.group)) hues.set(l.group, l.s.props.facade_color); const was = chief.get(l.group); if (was === undefined || bulk(l) > bulk(all[was])) chief.set(l.group, i); } });
  // (a palace, a convent or a school of the old kind is large, but its wings round the courts are no deeper than a house, and tiled like one)
  const winged = (l: Lot): boolean => (!!plot.old || !/^(US|CA|AU|NZ|JP|KR|CN|TW|SG|HK)$/.test(kit.cc)) && (2 * l.area) / l.around < (plot.old && l.told < 14 && flats < 0.3 ? 48 : 17); // (and where a whole block is drawn as one house, it is still a block of tiles)
  // A small town with open country round it has the houses of its region, but not the heights of the city they were copied from: where nobody told a height, two
  // floors or three. (Hydra has the houses of Athens, and stood there as two thousand white towers)
  let built = 0;
  for (const l of all) if (!l.part && Math.hypot(l.x, l.z) < 1500) built += l.area;
  const little = built < 450e3;
  // Nor is a house whose height nobody told higher than nearly all of those there whose height somebody did: Stratford, copied from York, had blocks of seven floors over its cottages.
  const known = all.filter((l) => !l.part && l.area > 45 && l.use !== 'church' && l.use !== 'civic' && Math.hypot(l.x, l.z) < 700).map((l) => l.told || (l.floors ? l.floors * 3.2 + 0.6 : 0)).filter((h) => h > 3).sort((a, b) => a - b);
  const ceiling = known.length > 30 ? known[Math.floor(known.length * 0.92)] + 1.6 : Infinity;
  // (the greatest palaces of Italy's old towns have low roofs of tiles over broad eaves like every house beside them)
  const broad = (l: Lot): boolean => plot.old && /^(IT|SM|VA)$/.test(kit.cc) && !l.roof && !l.part && !l.from && !l.open && l.area > 1500 && l.area < 5200 && !/^(church|temple|mosque|shed)$/.test(l.use), tuscan = kit.cc === 'IT' && plot.frame.lat > 42.4 && plot.frame.lat < 44.15 && plot.frame.lon > 10 && plot.frame.lon < 12.6;
  const flats = terraced(plot), flatness = (l: Lot, c: Company): boolean => { const known = l.told || (l.floors ? l.floors * 3.2 + 0.6 : 0); if (broad(l)) return false; if (l.flat !== undefined && !l.open && !l.main && l.use !== 'church' && l.use !== 'temple') return l.flat; return l.open || l.main || l.roof === 'flat' || (!l.roof && l.use !== 'church' && l.use !== 'temple' && ((l.area > 1500 && !winged(l)) || (known || c.high * c.sure) > 27)) || (l.from > 1 && !l.roof) || (!l.roof && l.use !== 'church' && l.use !== 'temple' && roll(l.seed, 33) < flats); };
  const heads = new Map<number, number>();
  all.forEach((l, i) => { if (l.told > 45 && l.told > (all[heads.get(l.who)!]?.told ?? 0)) heads.set(l.who, i); });
  /** The tower that a lot leans on, of glass or concrete; not one of a few old houses round it. */
  const towering = (l: Lot, i: number): number => { for (const e of plans[i].edges) { const t = heads.get(e.beside); if (t !== undefined && all[t].told > 2.2 * l.told && all[t].area > 0.12 * l.area) return t; } return -1; };
  const coats = new Cells<number[]>(32), motleyed = new Cells<number[]>(32), motley: Record<string, number[][]> = {};
  const stood = new Map<number, KitHouse>(), mixed = plot.living === 'city' || !!plot.old || (plot.map.place ?? []).filter((q) => q.p[0] && Math.hypot(q.p[0][0], q.p[0][1]) < 200).length > 25, near_ = new Cells<{ l: Lot; k: KitHouse }>(32), beside = (i: number): KitHouse[] => {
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
    // (the steeple of a convent or a school is a steeple, whatever stands round it)
    if (l.use === 'church' && all[lead].use !== 'church') { const s = choose(l, round[i], flatly, 0); if (s.use === 'church') return s; }
    let k = chosen.get(l.group);
    if (!k) chosen.set(l.group, (k = choose(all[lead], round[lead], flatness(all[lead], round[lead]), plans[lead].party)));
    return k;
  };
  /** Does it stand at a street that has more than people on foot from its own yard? */
  const fronting = (l: Lot): boolean => { const o = l.rings[0]; let is = false; for (let q = 0; q < o.length && !is; q += 2) near.near(o[q], o[q + 1], 24, (w) => { is ||= w.half >= 2.5 && offLine(w, o[q], o[q + 1]) < w.half + 4; }); return is; };
  /** The water a spot lies under, if it does. */
  // (a street may be laid over a canal the map still knows: nobody steps out of a house there into water. Delft, Oude Langendijk)
  const drowned = (x: number, z: number): number | null => { const i = Math.floor(x) + 512, j = Math.floor(z) + 512; return shore && i >= 0 && j >= 0 && i < 1024 && j < 1024 && shore.wet[j * 1024 + i] && plot.ground(x, z) < shore.level[j * 1024 + i] + 0.12 ? shore.level[j * 1024 + i] : null; };
  // a kit tells a mansard by how steep it is: nobody carries that slope up to a point. Where the map names another shape, it is an ordinary roof
  // (in the towns of hot lands what is broad and low is a shop or a hall of concrete under a flat roof: a gable of sheet iron over all its width would make a barn of it)
  const hot = plot.living === 'city' && Math.abs(plot.frame.lat) < 31, barnish = (l: Lot, k: KitHouse): boolean => { const s = l.around / 2; return hot && !(plot.old && flats < 0.3) && k.pitch < 0.55 && l.told < 11 && !/^(church|temple|mosque|civic|shed)$/.test(k.use) && (s - Math.sqrt(Math.max(0, s * s - 4 * l.area))) / 2 > 12; };
  const tame = (k: KitHouse, told: RoofShape | null): KitHouse => (k.roof === 'hipped' && !told && /^(shingle cottage|cape cod house)$/.test(k.family) ? { ...k, roof: 'gabled' } /* (a Cape Cod house has its gables at the sides; Levittown stood under pyramids) */ : k.roof === 'hipped' && k.pitch > 1.25 ? ((told && told !== 'mansard') || !/haussmann|french|nordic|german|mansion|prewar/.test(k.family) ? { ...k, pitch: 0.75 } : { ...k, roof: 'mansard' }) : k);
  // (Spain's land register draws a house as pieces side by side, by their floors: in an old town each has its own small roof of tiles. All of Granada lay under flat ones)
  const tiled = (l: Lot): boolean => !!plot.old && flats < 0.3 && l.from < 1 && l.area > 24 && l.area < 600 && (l.told || l.floors * 3.2) < 17 && /^(house|flats|shop|)$/.test(l.use);
  const bustling = plot.living === 'city' && BUSTLE.test(plot.kit.cc);
  const theirs = all.map((l, i) => pick(l, i, flatness(l, round[i])));
  if (still && !(await still)) return null;
  all.forEach((l, i) => {
    const c = round[i], { edges, party } = plans[i], flatly = flatness(l, c);
    const holy = east && l.use === 'temple' && !flatly, k0 = l.capitol ? stately(theirs[i], l.capitol, l.told) : l.fort ? castled(theirs[i], kit, l.fort) : tame(theirs[i], l.roof), own_ = !l.part && !/^(tower|church|civic|shed)$/.test(k0.use);
    let k: KitHouse = holy ? { ...k0, pitch: Math.max(k0.pitch, 0.58), eaves: 0.5 + Math.min(1.1, Math.sqrt(l.area) * 0.07), roof: 'hipped' as const } : own_ ? { ...k0, bay: k0.bay * (0.86 + 0.32 * roll(l.seed, 51)), storey: k0.storey * (0.95 + 0.11 * roll(l.seed, 52)) } : k0;
    // (the counts of roof shapes come from houses that somebody drew one by one, which are the odd ones: in the suburbs of the North and the Midwest nearly every roof has gables)
    const sided = plot.living === 'suburb' && /^(US|CA)$/.test(kit.cc) && k.roof === 'hipped' && l.far < 2 && (/^(us house|new england house|shingle cottage|suburb house)$/.test(k.family) ? roll(l.seed, 64) < 0.88 : /^(prairie|suburb) brick$/.test(k.family) && roll(l.seed, 64) < 0.5);
    if (sided) k = { ...k, roof: 'gabled' };
    const roof: RoofShape = l.fort ? 'flat' : l.roof ?? (flatly || (l.part && l.use !== 'church' && !tiled(l)) || barnish(l, k) ? 'flat' : k.roof);
    const f = Float32Array.from(k.facts);
    // (where everybody builds for himself, whoever built next door had other windows and another balcony, or none. The carved boxes of Cusco and the bare walls of a medina are nobody's whim)
    const was = k0.front ? k0.front[2] & 7 : 0;
    if (own_ && bustling && !plot.old && was > 0 && was < 4 && k0.floors > 1 && f[3] === RENDER && !GALLERIES[k.family]?.[1]) {
      const v = roll(l.seed, 61);
      const rail = v < 0.34 ? was : v < 0.56 ? 2 : v < 0.72 ? 1 : v < 0.9 ? 0 : 3; // as its kind has them, a slab to some windows, a rail before each, nothing, or along the whole floor
      if (rail !== was) k = { ...k, front: [k0.front[0], k0.front[1], (k0.front[2] & ~7) | rail, ...k0.front.slice(3)] };
      if (rail === 0) { f[22] = 0.75 + 0.3 * roll(l.seed, 62); f[21] = Math.min(1.5, f[21]); f[20] = roll(l.seed, 63) < 0.4 ? 0.74 * k.bay : Math.min(f[20], 0.5 * k.bay); }
    }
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
    // (a hut or a small house on a steep meadow stands on a base of stone, its floor hardly under the ground at the uphill wall: two of Wengen's lay in the slope up to their eaves)
    if (!l.part && l.area < 220 && plot.living !== 'city') ground = Math.max(ground, Math.min(ground + 2, g[g.length - 1] - 0.8));
    // (parts of one building have one floor, but a block of the town mapped as one goes down the hill, and each of its houses has a door at its own street)
    let off = 0;
    if (l.part) { const was = grounds.get(l.group); if (was === undefined) grounds.set(l.group, ground); else if (l.from >= 1 || Math.abs(was - ground) < 0.8) ground = was; else off = was - ground; }
    // height, to where the walls end
    // (an outline that hangs over a cliff has its lowest corner at the cliff's foot: a villa on Positano's headland stood thirteen floors high out of the sea. The survey's squares know nothing of the ledge it stands on)
    if (!l.part && l.area < 900 && ground - lo > 11 && ground - lo > 1.1 * (l.told || 7)) return;
    const kh = bodyOf(k), gh = k.facts[31] > 1 ? k.facts[31] : k.storey;
    let eave: number;
    if (l.told) {
      eave = l.told - (l.part || l.far > 1 ? 0 : Math.min(ground - lo, 0.35 * l.told)); // (heights are given over the lowest ground at a wall)
      if (roof !== 'flat') eave -= l.rise || (roof === 'dome' || roof === 'onion' || roof === 'pyramidal' ? Math.min(eave * 0.5, Math.sqrt(l.area / Math.PI) * (roof === 'onion' ? 1.8 : 0.9)) : roof === 'mansard' ? Math.min(2.8, eave * 0.25) : plot.old && k.pitch >= 0.9 ? Math.min(0.34 * Math.sqrt(l.area) * k.pitch, eave * 0.47) /* (the tall roofs of old carpenters' towns are half of what is told: Rothenburg stood four floors high and showed none) */ : Math.min(0.22 * Math.sqrt(l.area) * (k.pitch || 0.4), eave * 0.35));
      // (a palace is as high as its tower to whoever wrote it down: the dukes of Burgundy's in Dijon stood fourteen floors high over all its courts)
      if (plot.old && !l.fort && k.use === 'civic' && !l.floors && l.from < 1 && l.area > 1200 && eave > 20) eave = 15 + 3 * roll(l.seed, 79);
      eave = Math.max(eave, l.from + 0.3, 2.2);
      // (a height read from space may be out by half a floor: taken at its word it left a shop three metres of blank wall over its glass. Nashik)
      if (roof === 'flat' && l.s.props['@measured'] && !l.part && l.area < 900 && eave < 16 && /^(house|flats|shop|office)$/.test(k.use)) eave = gh + Math.max(0, Math.round((eave - gh) / k.storey + 0.1)) * k.storey + 0.45;
    } else if (l.floors) eave = gh + (Math.max(1, Math.round(l.floors) - (l.floors > 2.5 && !(kit.cc === 'FR' && l.floors < 4.5 && k.family === 'half timbered') && (MOTLEY.test(k.family) || TIMBERS.test(k.family) || (l.floors > 3.5 && /^franconian/.test(k.family))) ? (l.floors > 4.5 && little ? 2 : 1) : 0) /* (the rooms under so tall a roof were counted too) */) - 1) * Math.max(k.storey, 2.5) + 0.35;
    else {
      // whole floors, between what such a house has and what its neighbours have
      const small = Math.min(1, l.area / (c.where < 2 && party > 0.2 ? 28 : 60)), near = c.high * (0.55 + 0.45 * small), aim = l.stands ? wallsUp(l, roof === 'flat', k.pitch || 0.4) : c.sure ? kh * (1 - 0.65 * c.sure) + near * 0.65 * c.sure : kh, jog = (roll(l.seed, 9) - 0.5) * (mixed ? 5.5 : 3.2);
      eave = holy ? Math.min(6.5, 2.6 + Math.sqrt(l.area) * 0.12) : k.use === 'church' ? Math.min(kh, 5 + Math.sqrt(l.area) * 0.42) : k.use === 'civic' || k.use === 'shed' ? Math.min(kh, 3 + Math.sqrt(l.area) * 0.35) : gh + Math.max(0, Math.round((aim + jog * (l.stands ? 0.4 : c.sure ? 0.6 : 0.2) - gh - 0.35) / k.storey)) * k.storey + 0.35;
      // (nor is what stands on the street itself: in the middle of a big town a shed there made a gap like a drawn tooth)
      if (!l.stands && !(c.where < 1 && l.area > (plot.old ? 24 : 40) && plot.living === 'city' && fronting(l)) && l.area < (plot.living === 'suburb' ? 32 : 150) && c.where < 2 && roll(l.seed, 17) < (l.area < 70 ? 0.38 : 0.16)) eave = Math.min(eave, roll(l.seed, 18) < 0.6 ? 3.4 : 6.6); // what fills up the yards
      if (l.area < 30 && party < 0.2) eave = Math.min(eave, 2.6 + roll(l.seed, 10));
      if (k.use !== 'church' && k.use !== 'civic' && !holy) while (eave > Math.max(ceiling, gh + k.storey + 0.4)) eave -= k.storey;
      const low = k.use === 'church' || holy ? 0 : humble(plot, l);
      if (low) eave = Math.min(eave, gh + Math.round(low / 3.3 - 1) * k.storey + 0.35);
      // (a Cape Cod house has its upper rooms under the roof, whatever height it is told to have. Levittown)
      if (k.family === 'cape cod house') eave = Math.min(eave, gh + 0.35 + (roll(l.seed, 19) < 0.08 ? k.storey : 0));
      eave = Math.min(eave, 2.2 * Math.sqrt(l.area) + 2);
      // (a wine village has two floors and a tall roof, whatever its one inn is counted as)
      if (little && !l.stands && !holy && (MOTLEY.test(k.family) || TIMBERS.test(k.family))) eave = Math.min(eave, gh + (l.area > 420 || roll(l.seed, 19) < 0.24 ? 2 : l.area < 55 ? (roll(l.seed, 19) < 0.6 ? 0 : 1) : 1) * k.storey + 0.35);
      if (little && !l.stands && c.sure < 0.6 && !holy && k.use !== 'church') eave = Math.min(eave, gh + (l.area > 420 ? 3 : l.area < 55 ? 1 : roll(l.seed, 19) < 0.4 ? 2 : 1) * k.storey + 0.35);
    }
    // (in a street of Leiden or Bruges two floors under a roof stand beside three and four, and no two cornices meet. The neighbors' mean made a wall of them)
    if (/^(dutch town|flemish) house$/.test(k.family) && !l.told && !(l.floors > 0) && !l.stands && !l.part && l.area < 700) { const v = roll(l.seed, 101); eave = Math.min(eave + k.storey * 0.5, gh + (v < 0.3 ? 1 : v < 0.76 ? 2 : 3) * k.storey + 0.35) + (roll(l.seed, 102) - 0.5) * 0.9; }
    // (a guild built three floors under its gable, and some four)
    // (no two cornices of a row meet: a whole floor between some, half a one between others. Antwerp's seven stood under one line)
    // (nobody put a whole roof of rooms on a single shop. Paris)
    if (roof === 'mansard' && !l.part && !l.step && l.from < 1 && l.area > 40 && eave < gh + 0.8 * k.storey) eave = gh + k.storey + 0.35;
    if (GUILD.test(k.family) && l.told < 9 && !(l.floors > 2) && l.area > 28 && !l.part) eave = gh + ((l.area > 600 ? 3 : roll(l.seed, 96) < 0.5 ? 2 : 3) + (k.family === 'guild house' ? 0 : 1)) * k.storey + 0.35 + (l.area > 600 ? 0 : (roll(l.seed, 172) - 0.35) * 1.3);
    if (l.told && off) eave = Math.max(2.2, eave + off); // (its top is told over the floor of the whole)
    if (l.step) eave = Math.min(eave, gh + 0.35 + (steps - 1 + (SHEER.test(k.family) ? (roll(l.seed, 21) < 0.4 ? 2 : roll(l.seed, 21) < 0.85 ? 1 : 0) : roll(l.seed, 21) < 0.3 ? 1 : 0)) * k.storey);
    // a house has whole floors: with half of one told or left over, one row of windows stood under two or three metres of blank wall
    if (/^(house|flats|shop|office)$/.test(k.use) && !l.part && !l.open && !l.step && !holy && l.from < 1 && l.area < 900) {
      const more = (eave - gh - 0.35) / k.storey;
      if (l.s.props['@laser']) { // (measured: its floors are as tall as fit)
        const up = Math.max(0, Math.round(more));
        if (up) k = { ...k, storey: Math.min(4.6, Math.max(2.5, (eave - gh - 0.35) / up)) }; else if (f[31] > 1) f[31] = Math.min(6, Math.max(2.3, eave - 0.35));
      } else if (more > 0.18 && more < 0.82) eave = gh + (more > 0.42 ? k.storey : 0) + 0.35;
      // (what a satellite says of a tiled house is the middle of its roof, seen through its neighbors': by the squares of old Spain's towns nobody built one floor alone. Cusco)
      if (plot.old && EAVED.test(kit.cc) && (l.told > 5.2 || (!l.told && roll(l.seed, 97) < 0.86)) && !l.floors && l.area > 60 && eave < gh + 1 && c.where < 2) eave = gh + k.storey + 0.35;
    }
    // (and what is built like a hall or a lobby, five metres to the ceiling, has two ordinary floors where it stands no higher than a house)
    if (f[31] > 4.2 && k.use !== 'church' && !holy && !l.open && eave > 5.6 && eave < 12) { f[31] = 3.6; f[21] = Math.min(f[21], 1.75); f[22] = Math.max(f[22], 0.8); if (k.storey > 3.7) k = { ...k, storey: 3.7 }; }
    // (a small canopy stands as high as a car needs: what is told of it is often the height of the house beside it)
    if (l.open) eave = Math.min(l.told || 4.2, l.area < 160 ? 4.8 : l.area < 700 ? 6.6 : 14) - 0.35;
    if (roof === 'flat') eave -= l.told && l.told > 6 && l.far < 2 ? 0.45 : 0;
    // (and a dome that begins at the ground stands on its drum: half of the Pantheon's height is wall)
    if (roof === 'dome' && l.from < 1 && l.told > 12 && eave < 0.35 * l.told) { eave = 0.5 * l.told; l.rise = 0.5 * l.told; }
    if (l.fort?.is === 'tower') eave = Math.max(l.from + 2, shaft(l.fort, l.area));
    // (a house on a slope is dug in on one side, but not up to its eaves: a door's height of it stands out of the ground there. Huts at Wengen lay in humps of earth)
    if (!l.open && !l.part && !l.step && l.from < 1 && l.far < 2 && l.area > 12) eave += Math.min(3, Math.max(0, Math.max(...g) + (l.told ? 2.1 : 2.4) - ground - eave));
    // the roof's own numbers, from a kit house that has such a roof
    if ((roof === 'flat') !== (k.roof === 'flat')) {
      const pool = roof === 'flat' ? by.flat : by.sloped, r = pool.length ? pool.reduce((a, b) => (Math.abs(b.area - l.area) + (b.family === k.family ? 0 : 300) + (b.use === 'church' || b.use === 'civic' ? 900 : 0) < Math.abs(a.area - l.area) + (a.family === k.family ? 0 : 300) + (a.use === 'church' || a.use === 'civic' ? 900 : 0) ? b : a)) : null;
      if (r) for (const q of [4, 5, 6, 7, 28, 50, 62, 63, 64, 65, 66, 67]) f[q] = r.facts[q];
      else { f[28] = 0; if (roof === 'flat') { f[4] = 0.2; f[5] = 0.195; f[6] = 0.185; f[7] = 14; f[62] = 0; f[50] = 6; } }
    }
    // (sheet metal, green with paint or age, lies on slopes and domes: on a flat roof lie felt, gravel and concrete)
    if (roof === 'flat' && f[7] === 22) { const v = 0.17 + 0.2 * roll(l.seed, 58); f[4] = v; f[5] = v * 0.975; f[6] = v * 0.93; f[7] = 14; f[62] = 0; }
    // no two of a street are painted out of one pot
    const kin = same.get(`${k.family}/${k.facts[3]}/${k.facts[56]}`) ?? [k], other = kin[Math.floor(roll(l.seed, 12) * kin.length)], infill = [0, 1, 2].every((q) => Math.abs(f[44 + q] - f[q]) < 1e-4), tone = 0.93 + 0.14 * roll(l.seed, 13), warm = 0.03 * (roll(l.seed, 14) - 0.5) * 2;
    if (roll(l.seed, 11) < 0.55) for (const q of [0, 1, 2]) f[q] = other.facts[q];
    if (own_) { // its windows, frames, trim and shutters are its own too
      const a = kin[Math.floor(roll(l.seed, 53) * kin.length)].facts, b = kin[Math.floor(roll(l.seed, 54) * kin.length)].facts, d = kin[Math.floor(roll(l.seed, 55) * kin.length)].facts;
      for (const q of [0, 1, 2]) { f[8 + q] = a[8 + q]; f[12 + q] = b[12 + q]; f[16 + q] = d[16 + q]; }
      f[19] = kit.cc === 'IT' && plot.old && f[3] === 18 && /stucco|neapolitan|amalfi/.test(k.family) ? Number(roll(l.seed, 59) < 0.82) /* (four plastered houses of five there have shutters at every window: of a few houses copied from one street two had them, and a whole quarter stood without. Trastevere) */ : d[19]; f[20] = Math.min(f[20] * (0.9 + 0.22 * roll(l.seed, 56)), 0.8 * k.bay); f[21] *= 0.93 + 0.13 * roll(l.seed, 57);
      // (and some lost their mouldings when they were done up)
      if (f[3] === RENDER && f[27] && !/^(FR|MC)$/.test(kit.cc) && l.area < 500 && roll(l.seed, 58) < 0.2) { f[27] = 0; f[29] = 0; }
    }
    if (k.use === 'tower' && f[3] === (GLAZED.test(k.family) ? 23 : f[3]) && roll(l.seed, 23) < 0.7) { const pot = GLAZED.test(k.family) ? PANES : STONES, c1 = pot[Math.floor(roll(l.seed, 24) * pot.length)]; for (const q of [0, 1, 2]) f[q] = c1[q]; }
    if (PAINTED.has(f[3]) && k.use !== 'tower' && k.use !== 'church' && k.use !== 'mosque' && !ONE_HUE.test(k.family) && roll(l.seed, 25) < paint.weight) { const c1 = paint.pick(roll(l.seed, 26)); if (c1) for (const q of [0, 1, 2]) f[q] = c1[q]; }
    const painted = colour(l.s.props.facade_color ?? (l.part ? hues.get(l.group) : undefined)), roofed = colour(l.s.props.roof_color);
    // (whoever told a cathedral's color took it from a photograph of its shaded side: no sandstone in the sun is as dark as that. Strasbourg)
    if (painted && l.use === 'church') { const lum = 0.3 * painted[0] + 0.59 * painted[1] + 0.11 * painted[2]; if (lum < 0.19) for (const q of [0, 1, 2]) painted[q] = Math.min(0.6, painted[q] * (0.19 / Math.max(lum, 0.03))); }
    if (painted && f[3] === RENDER && TIMBERED.test(kit.cc) && painted[0] > 1.7 * painted[2] && painted[0] >= painted[1] && painted[0] < 0.3) f[3] = BOARDS;
    // (whoever writes "pink" or "yellow" into the map in Marrakech means the ochre of its own walls: a warm word leans to what is warm hereabouts, and far where the law or the mud gives the whole town one color)
    if (painted && f[3] !== BRICK && f[3] !== BOARDS && /[g-z]/i.test(String(l.s.props.facade_color ?? hues.get(l.group))) && painted[0] > painted[2] && f[0] > f[1] && f[1] > f[2]) { const own = ONE_HUE.test(k.family) ? 0.82 : 0.5; for (const q of [0, 1, 2]) painted[q] = (1 - own) * painted[q] + own * f[q]; }
    // (no clay is fired blue or white: that wall was painted, and brick by brick no paint differs)
    if (painted && f[3] === BRICK && !(painted[0] > painted[1] && painted[1] > painted[2] && painted[2] < painted[0] * 0.62)) f[3] = RENDER;
    // (a great church the map calls red is of brick: nobody paints one crimson)
    if (painted && /^(church|civic)$/.test(k.use) && f[3] !== BOARDS && f[3] !== CLAPS && painted[0] > 2 * painted[1] && painted[0] > 2 * painted[2]) { f[3] = BRICK; const v = 0.85 + 0.3 * roll(l.seed, 59); painted[0] = 0.225 * v; painted[1] = 0.1 * v; painted[2] = 0.068 * v; }
    // a monsoon writes on painted walls: black runs under every sill and parapet, worse from house to house as the last coat is longer ago
    // (no English carpenter hung shutters. Stratford)
    if (kit.cc === 'GB' && TIMBERS.test(k.family)) {
      f[19] = 0;
      // (and between England's black timbers the panels are limewashed: white mostly, else cream, here and there buff or Suffolk pink)
      if (l.s.props.facade_color == null) { const v = roll(l.seed, 26), wash = v < 0.6 ? [0.79, 0.77, 0.69] : v < 0.87 ? [0.76, 0.68, 0.5] : v < 0.94 ? [0.62, 0.47, 0.27] : [0.68, 0.42, 0.33]; for (const q of [0, 1, 2]) f[q] = wash[q]; }
    }
    // (Champagne and Normandy fill theirs with ocher, rose, sage and brick beside the cream: all cream, Troyes was a row of one house)
    if (kit.cc === 'FR' && k.family === 'half timbered' && f[3] === RENDER && l.s.props.facade_color == null) {
      const v = roll(l.seed, 26), w = 0.92 + 0.16 * roll(l.seed, 97), wash = v < 0.27 ? [0.74, 0.66, 0.48] : v < 0.44 ? [0.68, 0.62, 0.5] : v < 0.62 ? [0.6, 0.4, 0.17] : v < 0.77 ? [0.66, 0.47, 0.25] : v < 0.86 ? [0.6, 0.34, 0.25] : v < 0.93 ? [0.4, 0.42, 0.27] : [0.42, 0.17, 0.1];
      for (const q of [0, 1, 2]) f[q] = wash[q] * w;
    }
    // (where every sill has its geraniums the walls are washed and painted before the rain has written on them. Colmar)
    if (f[3] === BRICK && /^(IT|ES|PT)$/.test(kit.cc)) f[48] = Math.min(f[48], 0.112); // (no coal was ever burnt there to speak of: under London's soot the rose bricks of Siena were as brown as a mill)
    if (MOTLEY.test(k.family)) f[48] = Math.max(f[48] > 0.1 ? 0.102 : 0, f[48] * (roll(l.seed, 41) < 0.8 ? 0.3 : 0.75)); // (never under a tenth: that is a house built since the war, and the walls of Strasbourg's old streets were hung with slabs)
    // (clouds of damp on every second wall read as a texture, not as age)
    if (PAINTED.has(f[3])) f[48] = Math.max(f[48] > 0.1 ? 0.102 : 0, f[48] * 0.55);
    if (damp && (f[3] === RENDER || f[3] === 19)) f[48] = Math.max(f[48], 0.12 + 0.68 * roll(l.seed, 41) ** 2.8);
    // the lime plaster in the pack is a very old wall's: most are nearly flat, and only here and there one is as lumpy as that
    if (f[3] === RENDER && f[58] > 0.006) f[58] *= 0.16 + 0.6 * roll(l.seed, 29) ** 4;
    for (const q of [0, 1, 2]) f[q] = painted ? painted[q] : Math.min(0.85, f[q] * tone * (1 + warm * (1 - q)));
    // (sooty brick in the shade came out nearly black, a third of what a photo shows of it; tarred gables of the Netherlands are as dark as that)
    if (f[3] === BRICK && !painted) { const y = 0.21 * f[0] + 0.72 * f[1] + 0.07 * f[2]; if (y > 0.045 && y < 0.115) { const up = (0.115 / y) ** 0.75; for (const q of [0, 1, 2]) f[q] *= up; } }
    if (PAINTED.has(f[3]) && f[1] > f[0] && f[1] > f[2]) { f[0] = Math.max(f[0], 0.72 * f[1]); f[2] = Math.max(f[2], 0.55 * f[1]); } // (nor is any wall as green as a lawn, whoever chose its paint)
    // (nor are an American suburb's boards orange or salmon: a barn in Naperville)
    if (!painted && f[3] === CLAPS && plot.living === 'suburb' && /^(US|CA)$/.test(kit.cc) && f[0] > 1.55 * f[2] && f[0] > 1.2 * f[1]) { const y = 0.25 * f[0] + 0.65 * f[1] + 0.1 * f[2], to = roll(l.seed, 98) < 0.5 ? [1.05, 1, 0.86] : [0.98, 1, 1.0]; for (const q of [0, 1, 2]) f[q] = Math.min(0.8, y * 1.25 * to[q]); }
    // (whole blocks of flats are seldom painted as brightly as a house is: the higher, the paler; but arcades of shops in Kampala or Lagos outdo each other)
    if (!painted && PAINTED.has(f[3]) && eave > 12 && !TIMBERS.test(k.family)) { const calm = 1 - (BUSTLE.test(kit.cc) && !DUSTY.test(kit.cc) && c.where < 2 ? 0.2 : 0.7) * Math.min(1, (eave - 12) / 6), grey = 0.25 * f[0] + 0.62 * f[1] + 0.13 * f[2]; for (const q of [0, 1, 2]) f[q] = grey * [1.06, 1, 0.9][q] * (1 - calm) + f[q] * calm; }
    // (no two next to each other are of one paint: the later one was done in a lighter or a darker coat; and in Alsace each took another color than the houses beside it, out of all that are painted there)
    if (!painted && MOTLEY.test(k.family) && l.far < 2) {
      const near: number[][] = [], from = Math.floor(roll(l.seed, 74) * 97), hues = (motley[k.family] ??= [...new Map(kit.houses.filter((q) => q.family === k.family).map((q) => [q.facts.slice(0, 3).map((v) => v.toFixed(2)).join(), q.facts.slice(0, 3)] as const)).values()]);
      motleyed.near(l.x, l.z, 30, (q) => { if (Math.hypot(q[0] - l.x, q[1] - l.z) < (Math.sqrt(l.area) + q[2]) / 2 + 14) near.push(q); });
      let best = -1, pick: ArrayLike<number> = f.slice(0, 3);
      for (let i = 0; i < hues.length; i++) { const c = hues[(i + from) % hues.length], d = Math.min(0.36, ...near.map((q) => [0, 1, 2].reduce((s, v) => s + Math.abs(Math.sqrt(q[3 + v]) - Math.sqrt(c[v])), 0))); if (d > best + 0.02) { best = d; pick = c; } }
      const age = 0.9 + 0.16 * roll(l.seed, 75);
      for (const q of [0, 1, 2]) f[q] = pick[q] * age;
      motleyed.add(l.x, l.z, [l.x, l.z, Math.sqrt(l.area), pick[0], pick[1], pick[2]]);
    } else if (!painted && mixed && !(kit.cc === 'GB' && TIMBERS.test(k.family)) && c.where < 2 && l.far < 2 && !l.part && PAINTED.has(f[3])) {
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
    // (up north a flat roof is of gravel or felt, a middling gray at the most: from its lookout one white roof was the brightest thing in all of Grindelwald)
    if (roof === 'flat' && Math.abs(plot.frame.lat) > 41 && f[7] !== RENDER) { const most = 0.17 / Math.max(0.17, 0.21 * f[4] + 0.72 * f[5] + 0.07 * f[6]); for (const q of [4, 5, 6]) f[q] *= most; }
    // (a dome that is told a color has it: warm ones are tiled, the rest are of metal. Florence's lay under gray sheet, like a tower of glass)
    const clay = roof === 'dome' && l.use === 'church' && !!roofed && roofed[0] > 1.35 * roofed[2] && roofed[0] > roofed[1] * 1.1;
    if (clay) { f[7] = 20; [f[4], f[5], f[6]] = [0.36, 0.165, 0.1].map((v, q) => 0.7 * v + 0.3 * f[4 + q]); f[8] = 0.62; f[9] = 0.59; f[10] = 0.53; } else if ((roof === 'dome' || roof === 'onion') && roofed) for (const q of [0, 1, 2]) f[16 + q] = f[4 + q];
    if ((roof === 'dome' || roof === 'onion' || l.use === 'mosque') && !roofed) { f[16] = 0.27; f[17] = 0.29; f[18] = 0.29; } // the lead of its dome
    if (shiny && l.use === 'church' && !l.part) { if (!roofed) for (const q of [0, 1, 2]) f[16 + q] = shiny[q]; if (!painted && f[3] !== BRICK) { f[3] = RENDER; for (const q of [0, 1, 2]) f[q] = [0.62, 0.57, 0.45][q] * (0.92 + 0.16 * roll(l.seed, 61)); } }
    if (l.capitol) hued(f, l.capitol);
    // (Tuscany's plaster is cream, straw and ochre: orange fronts with grass-green shutters are Liguria's)
    if (tuscan && !l.fort && f[3] === RENDER) { f[0] = Math.min(f[0], 0.66); f[1] = Math.max(f[1], 0.6 * f[0]); f[2] = Math.max(f[2], 0.34 * f[0]); if (f[17] > 1.15 * f[16] && roll(l.seed, 119) < 0.7) for (const q of [0, 1, 2]) f[16 + q] = [0.115, 0.078, 0.052][q]; }
    if (l.hewn) { f[3] = ASHLAR; if (!painted) [f[0], f[1], f[2]] = [0.5, 0.445, 0.35]; }
    if (l.light) whitened(f, l.light);
    if (l.use === 'church' && f[3] === BRICK && !painted && /^(PE|BO|EC|CO|MX|GT)$/.test(kit.cc)) f[3] = ASHLAR; // (the brown of Cusco's churches is its stone)
    f[11] = 0; f[32] = ground; f[34] = FIELDSTONE.test(kit.cc) ? lo : Math.max(lo, ground - 0.55); f[35] = l.far < 2 ? 1 : 0; f[36] = l.told ? 0.5 : 0; f[39] = roll(l.seed, 16);
    const top = ground + eave;
    if (l.from < 3) tops[l.who] = Math.max(tops[l.who], top);
    const hung = l.from > 1, stepped = roof === 'flat' && l.far < 2 && !l.part && !hung && !l.open && eave > 7 && !GLAZED.test(k.family) ? setBack(l, edges) : null;
    const over = covered(l.x, l.z);
    made.push({ rings: stepped?.rings ?? l.rings, afloat: l.open ? drowned(l.x, l.z) : null, edges: stepped?.edges ?? edges, x: l.x, z: l.z, area: l.area, base: lo, ground, eave, rise: l.rise, span: l.span, foot: hung ? ground + l.from : lo - 0.4, hung, floors: l.floors && l.told ? Math.round(l.floors) : 0, roof, ...(l.fort ? { fort: l.fort } : {}), ...(l.blind ? { blind: true } : {}), ...(tuscan && plot.old && f[3] === 24 ? { stony: true } : {}), ...(broad(l) ? { most: 3.4 } : {}), ...(l.capitol ? { capitol: l.capitol } : {}), ...(l.light ? { light: l.light } : {}), ...(l.ward ? { ward: l.ward } : {}), ...(clay ? { clay } : {}), kit: k, facts: f, seed: l.seed, far: l.far, pointed: POINTED.test(plot.kit.cc), ...(kit.cc === 'GB' ? { fronted: 0.22 } : {}), ...((EAVED.test(kit.cc) || /^(french town house|burgundian town house|old french town|dutch town house|brussels house|brussels brick|gruenderzeit)$/.test(k.family)) && roll(l.seed, 95) < (k.family === 'dutch town house' ? 0.36 : 0.88) ? { eaved: true } : {}), use: l.use === 'mosque' ? 'mosque' : l.use || (k.use === 'church' ? '' : k.use), way: [1, 0], ...(tidy && l.area < 900 && (!l.use || HOME.test(l.use) || l.use === 'house') && eave < 6.8 ? { most: Math.max(2.3, Math.min(4.4, (eave < 4 ? 6.9 : 9.4) - eave)) } : {}), ...(kit.cc === 'FR' && TIMBERS.test(k.family) && !MOTLEY.test(k.family) ? { posts: 0.42 + 0.14 * roll(l.seed, 78) } : {}), ...(plot.old && l.far < 2 && !l.part && !l.step ? lucarnes(kit.cc, k.family) : {}), guttered: tidy && l.far === 0 && !l.open && !l.part && l.area < 420 && Math.hypot(l.x, l.z) < 260, open: l.open, stacks: east || Math.abs(plot.frame.lat) < 24 ? 0.03 : /^(US|CA|AU|NZ)$/.test(kit.cc) ? 0.42 : /^(GB|IE|FR|BE|LU)$/.test(kit.cc) ? 0.86 : 0.62, stack: kit.cc !== 'GB' && PLAIN_STACK.test(k.family) ? [0, 0.42, 0.32] : kit.cc === 'FR' && !/french town$|haussmann|pavillon/.test(k.family) ? [2, 0.5, 0.26] : STACKS.find(([c]) => c.test(kit.cc))?.[1] ?? [1, 0.32, 0.27], dome: l.use === 'mosque' && MAGHREB.test(kit.cc) ? 'cone' : l.use !== 'church' || l.part ? '' : domed(kit.cc, l.area, roll(l.seed, 19), !!shiny), garage: plot.yards ? plot.yards[l.s.id] ?? null : undefined, ...(over && l.far === 0 && !l.part && !l.open && !hung && l.use !== 'church' && l.use !== 'mosque' && l.use !== 'temple' && l.use !== 'civic' && l.use !== 'shed' && plot.living === 'city' && (over.share > 0.55 ? dice('walks', Math.floor(l.x / 85), Math.floor(l.z / 85)) : roll(l.seed, 71)) < over.share /* (they run on along a block, or a scrap of one stands by itself) */ ? { walk: over } : {}) });
    owner.push(l);
  });
  // ---- which way each wall looks
  const squares = (plot.map.land_use ?? []).filter((s) => s.kind === 3 && /^(pedestrian|plaza|marketplace)$/.test(String(s.props.class ?? '')) && Math.abs(turn(s.p[0])) > 800).map((s) => ({ p: s.p, box: bounds(s.p[0]) })).filter((s) => s.box[0] < NEAR && s.box[1] < NEAR && s.box[2] > -NEAR && s.box[3] > -NEAR);
  const plazas = (plot.map.land_use ?? []).filter((s) => s.kind === 3 && /^(plaza|plazoleta|plazuela)\b/i.test(String(s.props['@name'] ?? ''))).map((s) => s.p[0]).concat(squares.map((s) => s.p[0]));
  /** is this spot in that square, or so near its edge? */
  const nigh = (p: ArrayLike<number>, x: number, z: number, m: number): boolean => { if (inside(p as Parameters<typeof inside>[0], x, z)) return true; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, ex = p[j] - p[i], ez = p[j + 1] - p[i + 1], t = Math.min(1, Math.max(0, ((x - p[i]) * ex + (z - p[i + 1]) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(x - p[i] - ex * t, z - p[i + 1] - ez * t) < m) return true; } return false; };
  made.forEach((h, i) => {
    for (const e of h.edges) if (e.beside > 0) e.beside = tops[e.beside] ?? -1e9;
    // (over a low neighbour's roof its windows are seen all the same)
    for (const e of h.edges) if (e.seen) { const low = (w: number): boolean => (tops[w] ?? -1e9) < h.eave - 2.6; if (e.seen[0] && low(e.seen[2])) e.seen[0] = 0; if (e.seen[1] < e.L && low(e.seen[3])) e.seen[1] = e.L; if (!e.seen[0] && e.seen[1] === e.L) delete e.seen; }
    if (h.far < 2) faces(h, owner[i].who, fine, near, squares);
    const front = h.edges.reduce((a, b) => (Number(b.face === FRONT) * 1000 + b.L > Number(a.face === FRONT) * 1000 + a.L ? b : a));
    h.way = [front.dx, front.dz];
    // (in the Andes people walk under arches round the squares, and along one street in five: both sides of every lane to the horizon was no town. Cusco)
    if (h.walk && /^(PE|BO|EC|CO)$/.test(kit.cc) && !plazas.some((s) => nigh(s, front.x + (front.dx * front.L) / 2, front.z + (front.dz * front.L) / 2, 26))) {
      const way = Math.round((((Math.atan2(front.dz, front.dx) * 180) / Math.PI + 360) % 180) / 20) % 9, off = Math.round((front.x * -Math.sin((way * Math.PI) / 9) + front.z * Math.cos((way * Math.PI) / 9)) / 18);
      if (roll(dice(`${way},${off}`) * 4294967296 | 0, 11) > 0.2) delete h.walk;
    }
  });
  // (its heights were read off its front: they count from the ground there, however far the street beside it falls)
  for (const h of made) { const f = h.fort?.is === 'body' && !h.fort.block ? h.fort.hall?.fronts?.[0].faces ?? h.fort.hall?.block?.sun?.[2] : undefined, e = f === undefined ? undefined : h.edges.filter((e) => e.L > 8 && turned(looks(e), f) < 35).sort((a, b) => b.L - a.L)[0]; if (!e) continue; const by = (e.ga + e.gb) / 2 - h.ground; h.ground += by; for (const q of made) if (q !== h && (q.fort?.bells || q.fort?.block) && Math.hypot(q.x - h.x, q.z - h.z) < 80) q.ground = h.ground; }
  for (const h of made) if (h.fort?.is === 'body' && h.far < 2) hides(h, made);
  // (the steps end where the hall's door is, whatever the ground does under them)
  for (const h of made) if (h.fort?.is === 'fan') h.ground = made.find((q) => q.fort?.hall && q.fort.is === 'body' && Math.hypot(q.x - h.x, q.z - h.z) < 80)?.ground ?? h.ground;
  const shops = trades(plot, made, owner);
  // ---- and up they go
  const M = new Mesh();
  if (kit.cc === 'IT') venetian(made, owner, plot.frame.lat, plot.frame.lon);
  belfries(made, kit.cc, plot.frame.lat, plot.frame.lon);
  marbled(made, plot.frame.lat, plot.frame.lon);
  spanish(made, kit.cc, plot.frame.lat, plot.frame.lon);
  walled(made);
  crowned(made, kit.cc);
  for (const h of made) raise(M, h);
  const first = M.rows.n / ROW, R = M.rows;
  for (let r = 0; r < first; r++) if (R.a[r * ROW + 11] > 0) R.a[r * ROW + 11] += first - 1;
  for (const s of shops) { R.room(ROW); R.a.fill(0, R.n, R.n + ROW); R.a.set([...linear(s.c.slice(1)), s.k + (s.n ? (s.known ? 0.1 : 0) : s.t === NO_SHOP ? 0.5 : 0.25)], R.n); R.n += ROW; }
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
