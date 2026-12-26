// What hangs on each wall, and where: read from the same rows the facade shader draws windows from, chosen by the
// building's family, the country and the seed. Nothing here knows how any of it is drawn.
import { dress } from './chains';
import { ASPHALT } from './roads';
import { ROUND, ROUND_SHARE, SHOP_HIGH, bricked, BACK, FRONT, GARAGE, LANES, HOUSE, LOBBY, SHOPS, SHUT, SIDE, atHome, balconied, bare, doorway, kept, lot, opening, readFacts, readWall, rollers, shutBy, shutLeaves, windowAt, type Facts, type Wall } from './openings';
import { CUT, TILE } from './trimmings-shapes';
import { STACKED, shown, stacked } from './signs';
import { GHOSTS, asides, type Aside } from './sign-words';
import type { WorldDoc } from './load';

export const PARTS = ['box', 'ledge', 'moulding', 'arch', 'peak', 'bracket', 'post', 'pole', 'windowUnit', 'fanUnit', 'awning', 'blind', 'dish', 'lantern', 'swanNeck', 'leaves', 'sheet', 'board', 'ghost', 'pool'] as const;
export type Part = (typeof PARTS)[number];
/** numbers for one thing: x y z yaw, width height depth shear, r g b code, pitch, out from the wall, extra, how far off it is seen + 256 x quarter metres over the ground */
export const EACH = 16;
/** what a solid is made of */
/** where the cloth over a shop window is stretched on a frame with closed ends */
const CHEEKED = new Set(['US', 'CA', 'MX', 'PH', 'KR', 'JP', 'TW', 'HK', 'MO', 'CN', 'VN', 'TH']);
export const SKIN = { plain: 0, stone: 1, timber: 2, iron: 3, gallery: 4, stucco: 5, brick: 6, cloth: 8, stripes: 9, slats: 10, rubble: 11 };
/** how a sign is made: painted, raised letters, a lit box, letters with light behind them, neon; +8 stands out from the wall, +16 is read upward */
export const SIGN = { painted: 0, raised: 1, lit: 2, halo: 3, neon: 4, blade: 8, upright: 16 };

type Rgb = readonly number[];
type Cell = Record<Part, number[]>;
interface More { yaw?: number; shear?: number; pitch?: number; extra?: number; code?: number }
export interface Place { height(x: number, z: number): number; classAt(x: number, z: number): number }

const set = (s: string): Set<string> => new Set(s.split(' '));
/** what nobody may hang up on a famous old square: dishes, machines, washing */
const NOT_THERE = new Set<Part>(['dish', 'windowUnit', 'fanUnit', 'sheet']);
/** where outdoor units hang on walls and washing hangs on balconies, where a dish is on every other roof, where boxes of flowers are on every sill */
const SPLIT = set('MV GE AM AZ TR GR CY BG RO MK AL RS BA ME HR IT ES PT MT IL PS JO LB EG MA TN DZ LY SA AE QA OM KW BH YE IQ IR PK IN BD LK NP CN TW HK MO JP KR VN TH KH LA MM MY SG ID PH BR MX AR CL CO PE UA RU KZ UZ');
const WASHING = set('MV GE AM AZ TR GR IT ES PT MT CU BR MX CO PE EC CN HK MO IN BD LK NP VN KH MM TH ID PH EG MA TN DZ LB AL RS BG RO');
/** where the lower half of a shutter is hinged at the top and pushed out for air: Genoa's way, and the ports it traded with */
const AJAR = set('IT SM MC MT HR ME AL GR LY TN');
const DISHES = set('GE AM AZ TR GR AL MK RS BG RO IT PT EG MA TN DZ LY SA IQ IR PK IN BD GB IE PL UA BR MX CO');
/** where little lamps on bent necks lean over a painted board */
const NECKS = set('GB IE US CA');
const FLOWERS = set('CH AT DE LI FR IT SI NL BE');
/** and where a few people do; in Kanazawa or Nashik nobody hangs geraniums out of a window */
const SOME = set('GB IE US CA AU NZ LU DK SE NO FI PL CZ SK HU ES PT GR HR RS BA RO BG AL MK ME LT LV EE UA RU GE');
/** where no house of brick has balconies of concrete */
const NO_TUBS = set('US CA AU NZ GB IE');
/** where windows on the street have iron before them, on the ground floor */
const CAGED = set('MX GT SV HN NI CR PA CO VE EC PE BO PY BR CU DO ES MA DZ TN LY EG LB SY JO IQ KE UG TZ NG GH ET CM SN CI IN PK BD LK NP PH ID KH VN');
/** and those where the rooms upstairs have them as well */
const CAGED_ALL = set('MA DZ TN EG NG GH UG IN BD NP');
/** where windows have a slab of concrete over them */
const SLABBED = set('IN PK BD NP LK MV');
/** where a lantern by the front door is usual */
const CARRIAGE = set('US CA GB IE FR BE LU NL DE AT CH LI DK SE NO FI IS IT ES PT MT CZ SK HU PL SI HR AU NZ ZA');
/** where tall boards stand out from the walls over the shops, a tenant's name on each, its letters one under another */
const TOWERS = set('JP KR CN TW HK MO');
/** and where whoever is upstairs has a board across the wall under the windows */
const BOARDED = set('IN PK BD NP LK EG VN TH PH ID MY KH MM NG GH KE ET TZ UG MX PE EC BO CO GT PY DO TR IQ JO');
/** where most shops of a trading street hang a second sign out over the pavement, balconies above it or not */
const LETTERED = set('PE EC BO CO MX CL CU GT');
const linear = (hex: string): Rgb => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Rgb;
const JUT = set('VN TH KH LA MM MY SG ID PH IN BD LK NP EG MA');
/** where a roof hung from the front runs over the pavement from shop to shop */
const ROOFED = set('AU NZ');
/** Where nearly every shop has a printed sheet lit from behind for a board. */
const SHEETS = set('IN PK BD NP LK TH LA KH VN MM ID PH MY CN KE TZ UG RW ET NG GH CI SN CM EG MA DZ TN BR PE BO CO EC');
const LACE = set('GE AM AZ TR IR'), IRON_LACE = set('AU NZ'), ANDES = set('PE BO EC CO');

const IRON: Rgb = [0.012, 0.013, 0.015], STEEL: Rgb = [0.33, 0.34, 0.35], CASING: Rgb = [0.60, 0.59, 0.55];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], dim = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
/** How long a line of writing comes out on a board, in heights of its letters. */
const spread = (s: string): number => { let n = 0; for (const c of s) n += /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1.05 : /[\p{Lu}\d]/u.test(c) ? 0.72 : /[\s.,'’il]/.test(c) ? 0.34 : 0.58; return n; };
const light = (c: Rgb): number => c[0] * 0.21 + c[1] * 0.72 + c[2] * 0.07;
/** a colour in one number, square roots in 8 bits each */
export const pack = (c: Rgb): number => c.reduce((s, v) => s * 256 + Math.round(Math.sqrt(Math.max(0, Math.min(1, v))) * 255), 0);
const pick = <T>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))];

/** which of FACES (signs.ts), and which ways of making it, suit each kind of shop */
const FACE_OF = [[2, 4, 5, 1, 0], [2, 4, 5, 6], [5, 1, 4], [1, 0, 1], [3, 6, 0, 3], [4, 6, 3], [0, 1], [2, 0, 5, 6], [3, 2, 6]];
const MADE_OF = [[SIGN.raised, SIGN.painted, SIGN.lit], [SIGN.painted, SIGN.raised], [SIGN.neon, SIGN.raised, SIGN.painted], [SIGN.lit, SIGN.lit, SIGN.painted], [SIGN.halo, SIGN.raised, SIGN.raised], [SIGN.painted, SIGN.lit, SIGN.raised], [SIGN.lit, SIGN.raised], [SIGN.painted, SIGN.raised], [SIGN.halo, SIGN.raised]];
export const faceOf = (kind: number, shop: number): number => pick(FACE_OF[kind] ?? FACE_OF[7], lot(shop, 1, 5));

/** The small words on the signs of a world; the i-th is lettered after the last of the shops' names. */
export const asidesOf = (doc: WorldDoc): Aside[] => [...asides(doc.buildings?.shops ?? [], (doc.place.cc ?? '').toUpperCase(), doc.era ?? new Date(doc.time.utc).getUTCFullYear(), (i, k) => lot(i, k, 11)),
  ...(TOWERS.has((doc.place.cc ?? '').toUpperCase()) || BOARDED.has((doc.place.cc ?? '').toUpperCase()) ? (doc.buildings?.shops ?? []).flatMap((s, shop) => (s.up ?? []).map((n) => ({ shop, text: shown(n), up: true }))) : [])];

/** the plastic of a lit board and what is written on it */
const BOXES: [Rgb, Rgb][] = [[[0.80, 0.79, 0.75], [0.36, 0.012, 0.012]], [[0.80, 0.79, 0.75], [0.015, 0.015, 0.02]], [[0.80, 0.79, 0.75], [0.012, 0.04, 0.22]], [[0.50, 0.015, 0.015], [0.85, 0.84, 0.80]], [[0.02, 0.02, 0.022], [0.80, 0.72, 0.45]], [[0.72, 0.44, 0.02], [0.10, 0.01, 0.01]], [[0.012, 0.10, 0.36], [0.85, 0.85, 0.83]], [[0.015, 0.20, 0.08], [0.85, 0.85, 0.80]]];

/** Paper on a wall, bleached by some weeks of sun, and what is printed on it. */
const BILLS: Rgb[] = [[0.62, 0.60, 0.53], [0.66, 0.60, 0.30], [0.60, 0.42, 0.36], [0.40, 0.52, 0.56], [0.64, 0.63, 0.58]], INKS: Rgb[] = [[0.42, 0.06, 0.04], [0.05, 0.10, 0.28], [0.07, 0.07, 0.07], [0.10, 0.26, 0.10], [0.50, 0.24, 0.03]];

export class Layout {
  private readonly small = new Map<number, number[]>();
  private readonly over = new Map<number, number[]>();
  private readonly cc: string;
  /** a hot dry corner of America, where many shops keep the sun off the pavement with a roof, as Australian ones do */
  private readonly desert: boolean;
  private readonly shut: number;
  private readonly rails: number[];
  /** the houses that have a fire escape, by what tells one from another: its back has a record of its own (photocopy/flanks.py) */
  private readonly escapes = new Set<string>();
  private readonly hung = new Map<string, string>();
  private readonly facts = new Map<number, Facts>();
  private w!: Wall;
  private cell!: Cell;
  private yaw = 0;
  private reach = 1;

  constructor(private readonly doc: WorldDoc, private readonly rows: Float32Array, private readonly F: Float32Array, private readonly stride: number, private readonly ground: Place, private readonly solid: (x: number, z: number) => boolean, private readonly tops: (x: number, z: number) => number = (x, z) => (solid(x, z) ? Infinity : -Infinity)) {
    this.cc = (doc.place.cc ?? '').toUpperCase();
    this.desert = this.cc === 'US' && doc.anchor.lat < 37.5 && doc.anchor.lon < -98 && doc.anchor.lon > -116.8;
    asidesOf(doc).forEach((a, i) => { const to = a.up ? this.over : this.small; to.set(a.shop, [...(to.get(a.shop) ?? []), (doc.buildings?.shops.length ?? 0) + i]); });
    this.shut = shutBy(doc);
    [this.down] = rollers(doc);
    // (a parapet of concrete round a balcony is one in five, and two in five where cement is cheaper than iron: in Manila tubs hung over every shop, and bars are what is there)
    const cast = (doc.place.cc ?? '').toUpperCase(); this.rails = [CUT.bars, /^(IN|PK|BD|EG|NG|GH|SN|CI|CM|LK|NP)$/.test(cast) ? CUT.solid : CUT.bars, (doc.era ?? 2000) < 2000 ? CUT.bars : CUT.glass, CUT.bars, /^(PH|TH|VN|KH|LA|ID|MY)$/.test(cast) ? CUT.bars : CUT.solid];
    const n = doc.buildings!.shop_row;
    for (let r = 0; r < n; r++) if (Math.round(rows[r * 16 + 9]) >= 32) this.escapes.add(this.same(rows[r * 16]));
    this.painted = (doc.buildings?.shops.length ?? 0) + asidesOf(doc).length;
  }
  private readonly painted: number;
  /** the share of shops behind a roller */
  private readonly down: number;
  private same(b: number): string { return `${this.F[b * this.stride + 39]}:${this.F[b * this.stride + 33]}:${this.F[b * this.stride + 32]}`; }
  static cell(): Cell { return Object.fromEntries(PARTS.map((p) => [p, [] as number[]])) as Cell; }

  // ----------------------------------------------------------------------------------------------------- putting a thing up

  /** On a famous old square, where nobody may hang up a dish, a machine or a bill. */
  private kept_(): boolean { const w = this.w; return !!this.doc.folk?.clear?.some(([x, z, r]) => Math.hypot(w.x0 + (w.dx * w.L) / 2 - x, w.z0 + (w.dz * w.L) / 2 - z) < r + 70); }

  /** Put a part on the wall in hand: its middle u metres along, its foot at height y, starting `out` metres from the wall. */
  private put(part: Part, u: number, y: number, out: number, sx: number, sy: number, sz: number, c: Rgb, skin: number, reach: number, m: More = {}): void {
    if (this.bare && reach * this.reach < 160) return;
    if (NOT_THERE.has(part) && this.kept_()) return;
    const w = this.w, above = Math.max(0, Math.min(4000, Math.round((y - w.ground) * 4)));
    this.cell[part].push(w.x0 + w.dx * u, y, w.z0 + w.dz * u, this.yaw + (m.yaw ?? 0), sx, sy, sz, m.shear ?? 0, c[0], c[1], c[2], m.code ?? skin, m.pitch ?? 0, out, m.extra ?? 0, Math.min(255, Math.floor(reach * this.reach)) + 256 * above);
  }
  /** The same for what runs out from the wall: its middle `out` metres from it, its thickness across. */
  private across(part: Part, u: number, y: number, out: number, long: number, sy: number, thick: number, c: Rgb, skin: number, reach: number, m: More = {}): void {
    if (this.bare && reach * this.reach < 160) return;
    if (NOT_THERE.has(part) && this.kept_()) return;
    const w = this.w, above = Math.max(0, Math.min(4000, Math.round((y - w.ground) * 4)));
    this.cell[part].push(w.x0 + w.dx * u - w.dz * out, y, w.z0 + w.dz * u + w.dx * out, this.yaw - Math.PI / 2, long, sy, thick, m.shear ?? 0, c[0], c[1], c[2], m.code ?? skin, m.pitch ?? 0, -thick / 2, m.extra ?? 0, Math.min(255, Math.floor(reach * this.reach)) + 256 * above);
  }
  /** A cut-out: rail, lace, grating, washing. */
  private cut(k: number, u: number, y: number, out: number, sx: number, sy: number, c: Rgb, reach: number, m: More & { side?: boolean; flat?: boolean; whole?: boolean; sway?: boolean } = {}): void {
    const [tw, th] = TILE[k], nx = m.whole ? 1 : Math.max(0.5, Math.round((sx / tw) * 2) / 2), ny = k === CUT.ladder || k === CUT.grating ? Math.max(1, Math.round(sy / th)) : 1;
    const more: More = { ...m, code: k + (m.sway ? 32 : 0), extra: ny, pitch: m.flat ? Math.PI / 2 : m.pitch };
    if (m.side) this.across('sheet', u, y, out, sx, sy, 0, c, 0, reach, more); else this.put('sheet', u, y, out, sx, sy, nx, c, 0, reach, more);
    if (m.side && !(this.bare && reach * this.reach < 160)) this.cell.sheet[this.cell.sheet.length - 10] = nx;
  }
  private at(u: number, out: number): [number, number] { const w = this.w; return [w.x0 + w.dx * u - w.dz * out, w.z0 + w.dz * u + w.dx * out]; }
  private level(u: number, out: number): number { const [x, z] = this.at(u, out); return this.ground.height(x, z); }
  /** Would this hang right over whoever has just come to a rough draft? The eyes of its first views are put where there is room, before anybody knows what hangs there. */
  private lens(u: number, r: number): boolean { const [x, z] = this.at(u, 0.8); return this.doc.views?.slice(0, 4).some((v) => v.score !== undefined && Math.hypot(v.x - x, v.z - z) < r) ?? false; }
  /** Is there air in front of this stretch of wall, so many metres out? Asked beyond the cornices, which look solid from above. */
  private free(u0: number, u1: number, out: number): boolean {
    const n = Math.max(1, Math.ceil((u1 - u0) / 0.9));
    for (let i = 0; i <= n; i++) for (let o = Math.max(1.3, out + 0.25); o >= 1.3; o -= 0.7) if (this.solid(...this.at(u0 + ((u1 - u0) * i) / n, o))) return false;
    return true;
  }
  /** Is this on a square of lit boards? Shops there have signs to the edge of their windows, and hardly ever an awning. */
  private square(u: number): boolean {
    const [x, z] = this.at(u, 1);
    return (this.doc.screens ?? []).some((b) => b[7] !== 6 && b[5] * b[6] > 12 && Math.hypot(b[0] - x, b[2] - z) < 45);
  }
  /** Would what stands `sx` out from the wall there cut into one of the great lit boards? */
  private screened(u: number, y: number, sy: number, sx: number): boolean {
    const [x, z] = this.at(u, 0.2 + sx / 2);
    return (this.doc.screens ?? []).some(([bx, by, bz, rx, rz, w, h]) => Math.abs(y + sy / 2 - by) < (h + sy) / 2 + 0.1 && Math.abs((x - bx) * rx + (z - bz) * rz) < w / 2 + 0.35 && Math.abs((x - bx) * rz - (z - bz) * rx) < sx / 2 + 0.5);
  }
  /** The same draw for the whole building, for a wall of it, and for a window. */
  private bare = false;
  private house(k: number): number { return lot(k, 7, Math.round(this.w.f.seed * 997) + 3000); }
  private r(k: number, j = 0): number { return lot(k + 100, j, this.w.row); }

  // ------------------------------------------------------------------------------------------------------------- a wall

  /** `bare`: from far off, only what shapes the front, its balconies and fire escapes. */
  dress(row: number, cell: Cell, bare = false): void {
    const b = this.rows[row * 16];
    let f = this.facts.get(b);
    if (!f) this.facts.set(b, (f = readFacts(this.F, this.stride, b)));
    const w = (this.w = readWall(this.rows, row, f));
    if (!f.near || w.L < 0.9) return;
    this.cell = cell;
    this.yaw = Math.atan2(-w.dz, w.dx);
    this.reach = w.face === FRONT ? 1 : 0.7;
    if (f.type === 3) return; // a church has its own stone
    // the sides of a bay window, and dormers, are walls too but nothing hangs there except round the glass
    const facet = w.face === FRONT && w.first <= w.ground && w.door < 0;
    if (bare) { if ((w.balcony || w.escape >= 0) && !facet) { this.bare = true; this.fixtures(facet); this.bare = false; } return; }
    const taken = this.fixtures(facet);
    if (w.bays > 0) this.windows(facet, taken);
    if (facet) return;
    if (w.face === SIDE && !w.bays && w.b >= this.doc.buildings!.count) this.ghost();
    if (w.face === SIDE && !w.bays) this.flank();
    this.courses();
    if (w.low === SHOPS && w.face === FRONT && Math.round(w.door) !== -3) this.shops(); // (-3: at the back of a covered walk, and its boards hang at the street)
    if (w.low === LOBBY && w.face === FRONT) this.lobby();
    if ((w.face === FRONT || (w.face === BACK && !!this.doc.old)) && w.door >= 0 && (w.low === HOUSE || w.low === GARAGE)) this.door();
    this.pipes(taken);
    this.odds();
    this.roof();
  }

  /** The big things first; returns which window bays, floor by floor, have something in front of them: 1 balcony, 2 fire escape. */
  private fixtures(facet: boolean): (floor: number, bay: number) => number {
    const w = this.w, got = new Uint8Array(Math.max(1, (w.floors + 1) * Math.max(1, w.bays)));
    const mark = (k: number, c0: number, c1: number, v: number): void => { for (let c = Math.max(0, c0); c <= Math.min(w.bays - 1, c1); c++) got[(k + 1) * w.bays + c] = v; };
    if (!facet && w.bays > 0 && w.floors > 0) {
      const back = w.face === BACK && this.escapes.has(this.same(w.b)) && w.floors >= 3 && w.floors <= 7 && w.L > 4.5 && this.r(1) < 0.45;
      if (w.escape >= 0) this.escape(Math.min(w.escape, w.bays - 1), mark);
      else if (back) this.escape(Math.floor(w.bays / 2), mark);
      if (w.balcony) { this.balconies(mark, got); this.stepOut(got); }
    }
    return (floor, bay) => got[(floor + 1) * w.bays + bay] ?? 0;
  }

  // ----------------------------------------------------------------------------------------------------------- windows

  private windows(facet: boolean, taken: (floor: number, bay: number) => number): void {
    const { w } = this, f = w.f, front = w.face === FRONT, curtain = f.type === 1, shed = f.type === 2, us = this.cc === 'US' || this.cc === 'CA';
    const stone = f.skin === 16 || f.skin === 19 || f.surround >= 2 ? SKIN.stone : SKIN.plain, trim = f.surround ? f.trim : mix(f.wall, f.trim, 0.6), hoods = f.surround === 3, warm = SPLIT.has(this.cc) || Math.abs(this.doc.anchor.lat) < 33;
    if (curtain) return;
    const back0 = f.proud; // a tall building's windows lie behind its frame
    const iron = front && f.type === 0 && f.band >= 0.9 && f.band < 2 && f.surround === 1 && w.bw < 2.6; // a front cast in iron (from 2 up the band says where boards begin over a floor of stone)
    for (let k = w.low === HOUSE && w.first - w.ground > 1 ? -1 : 0; k < w.floors; k++) {
      const under = k < 0, y0 = under ? w.ground : w.first + k * w.storey, usual = opening(w, under);
      for (let i = 0; i < w.bays; i++) {
        if (under && i === w.door) continue;
        if (!under && i < 24 && (w.mask >> i) & 1) continue;
        if (!kept(w, i, k) || balconied(w, i, k)) continue;
        const o = windowAt(w, i, k, usual), top = y0 + o.sill + o.wh, u = o.u, y = y0 + o.sill, there = taken(k, i), span = o.ww + 0.24;
        if ((f.surround || !shed) && !(back0 > 0.02 && (!under || f.skin === 16))) { // (piers of brick come down to the pavement, and the sill lies behind them)
          const deep = !f.surround ? 0.05 : hoods ? 0.13 : 0.10;
          if (o.sill > 0.2 && there !== 1) this.put('ledge', u, y - (f.surround ? 0.12 : 0.055), 0, span, f.surround ? 0.12 : 0.055, deep, trim, stone, front ? 105 : 62);
        }
        if (there === 1 && o.sill > 0.45 && o.ww > 0.63 && !f.shutters) for (const e of [-1, 1]) this.put('box', u + (e * o.ww) / 4, y0 + 0.17, 0.03, o.ww / 2 - 0.21, o.sill - 0.29, 0.014, f.sash, SKIN.plain, 45); // the raised panel of a balcony's door
        const crowned = front && !facet && f.frieze > 0 && k === w.floors - 1; // the band over the top row is all the hood it has
        if (front && f.surround && !crowned) {
          const wide = o.ww + 0.28, arch = f.arched && k === w.floors - f.arched ? 2 : f.arch, drop = arch === 1 ? o.ww * 0.1 : arch === 2 ? -o.ww * 0.5 : 0;
          if (f.surround >= 2) {
            if (drop && f.striped) { /* the wall's own rings of brick (facade.ts) */ } else if (drop) this.put('arch', u, top, 0, wide, 0.24, hoods ? 0.15 : 0.06, trim, stone, 75, { extra: drop });
            else if (hoods && f.peaked) this.put('peak', u, top + 0.02, 0, wide + 0.12, 0.42, 0.15, trim, stone, 110);
            else if (hoods && f.arch === 0.25) { // a brow of pressed iron: a moulded curve over a flat head, on two scrolls
              const rise = o.ww * 0.15;
              this.put('arch', u, top + rise, 0, wide + 0.02, 0.19, 0.09, trim, stone, 75, { extra: rise });
              this.put('arch', u, top + rise * 1.1 + 0.17, 0, wide + 0.18, 0.10, 0.21, trim, stone, 95, { extra: rise * 1.1 });
              for (const e of [-1, 1]) this.put('bracket', u + e * (wide / 2 + 0.01), top - 0.20, 0, 0.10, 0.30, 0.13, trim, stone, 48);
            } else if (hoods && !(under && w.mask)) {
              // a hood on two brackets
              this.put('moulding', u, top + 0.10, 0, wide + 0.10, 0.17, 0.19, trim, stone, 95);
              this.put('ledge', u, top, 0, wide, 0.11, 0.045, trim, stone, 60);
              for (const e of [-1, 1]) this.put('bracket', u + e * (wide / 2 - 0.02), top - 0.13, 0, 0.085, 0.23, 0.13, trim, stone, 48);
            } else this.put('ledge', u, top, 0, wide, 0.24, 0.05, trim, stone, 90);
          } else if (!drop) this.put('moulding', u, top + 0.02, 0, wide, 0.12, 0.09, trim, SKIN.plain, 80);
        }
        // a slab of concrete over every window, or one the whole length of the floor, against the high sun and the monsoon
        if (SLABBED.has(this.cc) && !under && !there && !shed && f.arch !== 2 && this.house(33) < 0.8) {
          const c = mix(f.trim, [0.42, 0.40, 0.36], 0.35 + 0.4 * this.house(34));
          if (this.house(35) > 0.35) this.put('ledge', u, y + o.wh + 0.12, 0, Math.min(w.bw, o.ww + 0.42), 0.075, 0.46, c, SKIN.plain, 160);
          else if (!i) this.put('ledge', w.L / 2, y + o.wh + 0.12, 0, w.L, 0.09, 0.52, c, SKIN.plain, 200);
        }
        if (bricked(w, i, k)) continue;
        // iron before the windows on the street, straight in one house and in scrolls in the next: Oaxaca, Ronda, Kampala, Tunis
        if (front && !facet && !shed && there !== 1 && w.floors < 6 && CAGED.has(this.cc) && this.house(36) < (under ? 0.8 : CAGED_ALL.has(this.cc) ? (this.doc.old ? (this.cc === 'IN' ? 0.12 : 0.85) : 0.5) : 0)) // (in a medina hardly a window is without)
          this.cut(this.house(37) < 0.6 ? CUT.bars : CUT.scroll, u, y - 0.03, under && this.house(38) < 0.4 ? 0.16 : 0.05, o.ww + 0.1, o.wh + 0.05, pick([IRON, IRON, [0.02, 0.035, 0.03], mix(f.sash, IRON, 0.4)], this.house(39)), 120);
        // a small roof of tiles on two arms over each window in the hills of Morocco
        if (front && !facet && this.cc === 'MA' && this.doc.old && this.house(33) < 0.55) this.put('box', u, top + 0.2, 0, o.ww + 0.5, 0.06, 0.42, pick([[0.30, 0.12, 0.06], [0.05, 0.16, 0.09], [0.26, 0.11, 0.06]], this.house(34)), SKIN.slats, 120, { pitch: 0.5 });
        if (f.shutters && !facet && !under && there !== 1 && f.arch !== 2) this.shutters(i, k, u, y, o.ww, o.wh);
        // things that people put there
        const r = this.r(i, k), unit = w.ac && !shed;
        if (unit && us && !under && there !== 1 && o.ww > 0.74 && r < (front ? 0.13 : 0.2)) {
          const c = mix(CASING, [0.42, 0.40, 0.34], this.r(i + 40, k));
          this.put('windowUnit', u, y + 0.03, -0.04 - (under ? 0 : back0), Math.min(o.ww - 0.06, 1.15), 1, 1, c, SKIN.plain, 80);
        } else if (warm && !facet && !under && w.storey < 4.4 /* (nobody hangs one on a palace or a town hall) */ && back0 < 0.12 && there !== 2 && r < (w.ac ? 0.26 : 0.07) * (front ? 0.8 : 1.3)) {
          // hung beside the window where there is wall enough, or under it
          const side = (w.bw - o.ww) / 2, spot = Math.min(u + o.ww / 2 + side - 0.02, w.L - 0.52), beside = side > 0.62 && !f.shutters && !there && spot > u + o.ww / 2 + 0.44; // (none past the corner)
          if (beside) this.put('fanUnit', spot, y0 + 0.35, 0, 1, 1, 1, CASING, SKIN.plain, 85);
          else if (o.sill > 0.78 && !there && !(k === 0 && w.low === SHOPS)) this.put('fanUnit', u + (r < 0.1 ? 0.12 : -0.12), y - 0.72, 0, 1, 1, 1, CASING, SKIN.plain, 85);
        }
        // or a line under the sill, out on two arms, with the day's washing
        if (WASHING.has(this.cc) && !there && !facet && k >= 1 && o.sill > 0.4 && f.type === 0 && w.floors >= 2 && w.floors < 11 && w.storey < 4.4 && this.house(24) < 0.6 && this.r(i + 90, k) < (front ? 0.09 : 0.13) * (this.south ? 2 : 1) && this.free(u - o.ww, u + o.ww, 0.5)) {
          this.washing(u - o.ww / 2 - 0.3, u + o.ww / 2 + 0.3, y - 0.15, 0.48, i * 5 + k);
          continue;
        }
        if (front && w.storey < 3.55 && !there && !facet && o.sill > 0.3 && f.type === 0 && this.house(20) < (this.doc.flowers ? 0.7 : /^(BE|NL)$/.test(this.cc) ? 0.13 : this.cc === 'FR' ? 0.3 : FLOWERS.has(this.cc) ? 0.6 : SOME.has(this.cc) ? 0.07 : 0) && this.r(i + 60, k) < (this.doc.flowers ? (k ? 0.62 : 0.92) : FLOWERS.has(this.cc) ? 0.55 : 0.16) && r > (this.doc.flowers ? 0.12 : 0.35)) this.planter(u, y, 0.03, Math.min(o.ww, 1.3));
      }
    }
    if (iron) this.ironFront();
  }

  /** Half columns on the piers of an iron front, a floor at a time, each floor closed by its own cornice. */
  private ironFront(): void {
    const { w } = this, f = w.f, o = opening(w, false), pier = w.bw - o.ww, r = Math.min(0.19, pier * 0.42);
    if (pier < 0.2) return;
    for (let k = 0; k < w.floors; k++) {
      const y0 = w.first + k * w.storey + 0.2, h = w.storey - 0.36;
      for (let i = 0; i <= w.bays; i++) {
        const end = i === 0 || i === w.bays, u = end ? (i ? w.L - r - 0.03 : r + 0.03) : i * w.bw;
        this.put('post', u, y0, end ? 0.02 : 0.05, r, h, r, f.trim, SKIN.plain, 95);
      }
      this.put('moulding', w.L / 2, w.first + (k + 1) * w.storey - 0.18, 0, w.L, 0.34, 0.30, f.trim, SKIN.plain, 130);
    }
  }

  /** (the lowest leaves hang a fifth of the way up the space they fill: they begin inside the pot, or the plant floats over it) */
  private planter(u: number, y: number, out: number, wide: number): void {
    const s = this.house(21), pot: Rgb = s < 0.45 ? [0.30, 0.11, 0.055] : s < 0.8 ? [0.10, 0.065, 0.04] : [0.55, 0.53, 0.48];
    this.put('ledge', u, y, out, wide * 0.92, 0.16, 0.19, pot, SKIN.plain, 60);
    const bloom = pick([[0.62, 0.02, 0.03], [0.70, 0.10, 0.22], [0.75, 0.72, 0.66], [0.40, 0.08, 0.42], [0.80, 0.42, 0.03]], this.r(70 + u));
    if (this.doc.flowers) { // geraniums: they fill the sill and hang down before it, more flower than leaf
      const red = pick<Rgb>([[0.56, 0.012, 0.014], [0.50, 0.012, 0.03], [0.62, 0.05, 0.13], [0.66, 0.20, 0.30]], this.r(70 + u) * this.r(71 + u) + 0.3 * this.house(22)), long = 0.42 + 0.3 * this.r(72 + u);
      // (they stand in the box and spill over its front, no farther out than a hand: seen along the wall they hung in the air beside it. Rothenburg)
      this.put('leaves', u, y + 0.24 - long * 0.5, out - 0.02, wide * 1.02, long, 0.27, [0.055, 0.125, 0.03], 0, 75, { extra: pack(red) });
      for (const e of wide > 0.8 ? [-1, 1] : [0]) this.put('leaves', u + e * wide * (0.2 + 0.08 * this.r(73 + e, y)), y + 0.25 - long * (0.42 + 0.2 * this.r(74 + e, y)), out + 0.02, wide * (e ? 0.52 : 0.9), long * 0.72, 0.24, dim(red, 0.75 + 0.35 * this.r(75 + e, y)), 0, 110, { extra: pack(red) });
      return;
    }
    this.put('leaves', u, y + 0.06, out - 0.02, wide * 0.95, 0.34, 0.25, [0.055, 0.115, 0.028], 0, 55, { extra: pack(bloom) });
  }

  // ------------------------------------------------------------------------------------------------- lines along the wall

  /** What somebody told of: courses of darker brick at the feet and heads of the windows, and a smooth band over the top row. */
  private belts(): void {
    const { w } = this, f = w.f, usual = opening(w, false), dark = dim(f.wall, 0.34);
    for (let k = 0; k < w.floors; k++) {
      const y = w.first + k * w.storey, last = k === w.floors - 1;
      if (f.belts) this.put('ledge', w.L / 2, y + usual.sill - 0.17, 0, w.L, 0.075, 0.03, dark, SKIN.brick, 90);
      if (f.frieze > 0 && last) { this.put('ledge', w.L / 2, y + usual.sill + usual.wh, 0, w.L, f.frieze, 0.05, f.trim, SKIN.stone, 160); continue; }
      let from = 0; // between the windows, under the ears of their hoods
      for (let i = 0; f.belts && i <= w.bays; i++) {
        const o = i < w.bays ? windowAt(w, i, k, usual) : null, to = o ? o.u - o.ww / 2 - 0.1 : w.L;
        if (to - from > 0.1) this.put('ledge', (from + to) / 2, y + usual.sill + usual.wh - 0.31, 0, to - from, 0.075, 0.03, dark, SKIN.brick, 90);
        if (o) from = o.u + o.ww / 2 + 0.1;
      }
    }
  }

  /** An old trade's name on the bare brick over the next roof. */
  private ghost(): void {
    const { w } = this, top = w.first + w.floors * w.storey, k = Math.floor(this.r(71) * GHOSTS.length) % GHOSTS.length, [big, small] = GHOSTS[k];
    if ((this.cc !== 'US' && this.cc !== 'CA') || w.L < 6.5 || top - w.ground < 9 || this.r(70) > 0.3) return;
    const long = Math.min(w.L * 0.84, 13), h = Math.min(long / (big.length * 0.62), 1.9), h2 = Math.min(h * 0.5, (long * 0.9) / (small.length * 0.6)), y = top - 1.3 - h - (this.r(72) < 0.5 ? h2 + 0.35 : 0), under = this.r(72) < 0.5;
    const ground: Rgb = ([[0.03, 0.03, 0.035], [0.05, 0.075, 0.13], [0.16, 0.035, 0.025]] as Rgb[])[Math.floor(this.r(73) * 3) % 3], panel = this.r(74) < 0.55, ink: Rgb = panel || this.r(75) < 0.7 ? [0.72, 0.68, 0.58] : [0.045, 0.04, 0.04];
    const from = under ? y - h2 - 0.45 : y - 0.2, to = under ? y + h + 0.25 : y + h + h2 + 0.55;
    if (panel) this.put('ghost', w.L / 2, from, 0.012, Math.min(long + 0.8, w.L - 0.3), to - from, 1, [pack(ground), pack(ground), 1], 0, 200, { code: 0, extra: -1 });
    this.put('ghost', w.L / 2, y, 0.02, long, h, 1, [pack(ground), pack(ink), 0], 0, 200, { code: h * 0.9, extra: this.painted + 2 * k });
    this.put('ghost', w.L / 2, under ? y - h2 - 0.2 : y + h + 0.25, 0.02, long, h2, 1, [pack(ground), pack(ink), 0], 0, 200, { code: h2 * 0.9, extra: this.painted + 2 * k + 1 });
  }

  /** The free wall at a house's side is never bare for long: the small windows of its bathrooms with the pipe they share, and where a lower
   *  house once leaned on it, the line of that one's roof over plaster of another age. */
  private flank(): void {
    const { w } = this, f = w.f, top = w.first + w.floors * w.storey;
    if (this.cc === 'US' || this.cc === 'CA' || f.type || w.L < 4.2 || top - w.ground < 5) return;
    // how high the wall is hidden there, by the ground or by the house before it
    const hid = (u: number): number => { const g = this.level(u, 0.3); return Math.max(g, ...[1, 1.7].map((o) => this.tops(...this.at(u, o)))); };
    const right = this.r(90) < 0.5, from = (u: number): number => (right ? w.L - u : u);
    let leant = this.r(91) < 0.34 && w.floors >= 3;
    if (leant) {
      const long = w.L * (0.5 + 0.35 * this.r(92)), y = w.first + w.storey * Math.max(1, Math.round((w.floors - 1.4) * this.r(93))) - 0.4, rise = Math.min(1.5, top - y - 1), old = mix(f.wall, [0.40, 0.37, 0.32], 0.4 + 0.3 * this.r(94));
      leant = [0.1, 0.5, 0.9].every((k) => hid(from(long * k)) < w.ground + 1.5);
      if (leant) {
        this.put('ghost', from(long / 2 + 0.02), w.ground, 0.012, long, y - w.ground, 1, [pack(old), pack(old), 1], 0, 200, { code: 0, extra: -1 });
        this.put('ledge', from(long / 2), y + rise / 2, 0, long + 0.12, 0.13, 0.05, dim(f.wall as Rgb, 0.55), SKIN.plain, 130, { shear: ((right ? 1 : -1) * rise) / long });
      }
    }
    if (this.r(95) > 0.85) return;
    const spots = leant ? [0.86] : [0.24 + 0.2 * this.r(96), 0.62 + 0.1 * this.r(96), 0.8], u = spots.map((k) => from(w.L * k)).find((q) => q > 0.6 && q < w.L - 1.1 && hid(q) < top - 2.6);
    if (u === undefined) return;
    const low = hid(u), warm = SPLIT.has(this.cc) || Math.abs(this.doc.anchor.lat) < 33, wide = 0.5 + 0.14 * this.r(97), tall = 0.62 + 0.3 * this.r(98), gray: Rgb = this.house(25) < 0.5 ? [0.30, 0.30, 0.29] : mix(f.wall, f.trim, 0.5);
    for (let k = w.low === SHOPS || w.low === LOBBY ? 0 : -1; k < w.floors; k++) {
      const y = (k < 0 ? w.first - w.storey : w.first + k * w.storey) + 1.25;
      if (y < w.ground + 1.4 || y < low + 0.4 || y + tall > top - 0.25) continue;
      this.put('ledge', u, y - 0.05, 0, wide + 0.14, tall + 0.1, 0.03, f.trim, SKIN.plain, 90);
      this.put('ledge', u, y, 0.03, wide, tall, 0.006, [0.035, 0.042, 0.046], SKIN.plain, 90);
      this.put('ledge', u, y + tall * 0.52, 0.036, wide, 0.035, 0.012, f.sash, SKIN.plain, 50);
      this.put('ledge', u, y - 0.12, 0, wide + 0.2, 0.06, 0.09, f.trim, SKIN.plain, 60);
      this.put('ledge', u + 0.36 + wide / 2, y - 0.35, 0.03, 0.44, 0.07, 0.07, gray, SKIN.plain, 55, { shear: -0.25 }); // the branch down to the pipe
      if (warm && u > wide / 2 + 1.3 && this.r(99, k) < 0.4) this.put('fanUnit', u - wide / 2 - 0.75, y - 0.3, 0, 1, 1, 1, CASING, SKIN.plain, 85);
    }
    const pipe = u + wide / 2 + 0.6, foot = Math.max(low, this.level(pipe, 0.2)) + 0.05;
    this.put('pole', pipe, foot, 0.09, 0.055, top - foot - 0.1, 0.055, gray, SKIN.plain, 120);
    for (let y = foot + 1; y < top - 0.6; y += 2.4) this.put('ledge', pipe, y, 0, 0.16, 0.05, 0.15, dim(gray, 0.8), SKIN.plain, 40);
  }

  private courses(): void {
    const { w } = this, f = w.f;
    if (w.face === BACK || f.type === 1 || f.type === 2 || (w.face === SIDE && !w.bays)) return; // (a wall without windows was built against a neighbour, and nobody dresses that)
    if (w.face === FRONT && w.bays > 0 && (f.belts || f.frieze > 0)) this.belts();
    // the line between floors stands out as much as it is drawn strong
    if (f.band >= 0.3 && f.band < 2 && !(f.band >= 0.9 && f.surround === 1)) for (let k = f.band >= 0.7 && w.face === FRONT ? 1 : 0; k <= w.floors - (w.f.out ? 1 : 0); k++) this.put('moulding', w.L / 2, w.first + k * w.storey, 0, w.L, 0.2, 0.05 + f.band * 0.09, mix(f.wall, f.trim, 0.94), SKIN.stone, 110);
    // brackets under the cornice, in pairs or one by one: they end where the wide mould begins, a third of the way down (buildings.py _wall), and stay behind its face
    if (w.face === FRONT && f.flat && f.brackets && f.out > 0.3 && w.L > 1.4) {
      // a tall one is built like an old temple's: at its foot three thin steps under a ledge, over them a frieze of sunk panels,
      // wide and narrow by turns, and over every pier between the windows, and at the ends, a great console from the frieze to the underside of the gutter's mould
      const big = f.tall > 0.9, top = w.first + w.floors * w.storey + Math.max(f.tall, 0.2), foot = top - f.tall * (big ? 0.80 : 1.12), h = f.tall * (big ? 0.51 : 0.83), pairs = !big && this.house(22) < 0.4, n = big ? Math.max(1, Math.round(w.L / 1.9)) : Math.max(2, Math.round(w.L / (pairs ? 1.35 : 0.72))), a = big ? 0.24 : 0.16;
      for (let i = 0; i <= n; i++) for (const e of pairs ? [-0.1, 0.1] : [0]) {
        const u = a + ((w.L - 2 * a) * i) / n + e;
        if (u > 0.05 && u < w.L - 0.05) this.put('bracket', u, foot, 0, big ? 0.22 : 0.12, h, f.out * 0.8, f.crown as Rgb, SKIN.plain, 105);
      }
      if (big) {
        const y0 = top - f.tall * 1.03, step = f.tall * 0.052;
        for (let k = 0; k < 3; k++) this.put('ledge', w.L / 2, y0 + k * step, 0, w.L, step * 0.86, 0.05 + k * 0.035, f.crown as Rgb, SKIN.plain, 110);
        this.put('ledge', w.L / 2, y0 + 3 * step, 0, w.L, 0.055, 0.21, f.crown as Rgb, SKIN.plain, 140);
        const y = y0 + 3 * step + 0.10, high = f.tall * 0.27, stile = 0.09;
        for (let i = 0; i < n; i++) {
          const x0 = a + ((w.L - 2 * a) * i) / n + 0.2, room = (w.L - 2 * a) / n - 0.4, m = Math.max(1, Math.round(room / 2.2)) * 2 - 1, unit = room / ((m + 1) / 2 + ((m - 1) / 2) * 0.55);
          for (let k = 0, x = x0; k < m; k++) {
            const wide = unit * (k % 2 ? 0.55 : 1), u = x + wide / 2, in_ = wide - stile;
            for (const [du, dy, sx, sy] of [[0, 0, in_, 0.05], [0, high - 0.05, in_, 0.05], [-in_ / 2 + 0.025, 0, 0.05, high], [in_ / 2 - 0.025, 0, 0.05, high]]) this.put('ledge', u + du, y + dy, 0, sx, sy, 0.085, f.crown as Rgb, SKIN.plain, 60);
            x += wide;
          }
        }
        this.put('ledge', w.L / 2, y + high + 0.03, 0, w.L, 0.06, 0.14, f.crown as Rgb, SKIN.plain, 90);
        // three small ones between each two, under the ledge of the gutter
        for (let i = 0; i < n; i++) for (let k = 1; k < 4; k++) this.put('bracket', a + ((w.L - 2 * a) * (i + k / 4)) / n, top - f.tall * 0.44, 0, 0.10, f.tall * 0.20, f.out * 0.66, f.crown as Rgb, SKIN.plain, 60);
      }
      // small blocks between them
      if (f.tall > 0.7 && !big) for (let i = 0, m = Math.round(w.L / 0.24); i < m; i++) this.put('ledge', ((i + 0.5) * w.L) / m, top - f.tall * 0.45 - 0.09, f.out * 0.3, 0.11, 0.09, f.out * 0.28, f.crown as Rgb, SKIN.plain, 48);
    }
  }

  /** Where a pipe comes down from this wall's gutter, if one does: nobody hangs a shop's board over it. */
  private drain(): number | null {
    const { w } = this, us = this.cc === 'US' || this.cc === 'CA';
    if (this.doc.old && /^(MA|DZ|TN|LY|EG|YE|SA|OM|JO|SY|IQ|IR|UZ)$/.test(this.cc) && this.house(27) > 0.12) return null; // (a medina's flat roofs shed their little rain through a spout)
    if (w.L < 3.4 || w.f.type === 1 || w.floors < 1 || w.first <= w.ground || this.house(23) > (w.face === FRONT ? (us ? 0.05 : 0.65) : 0.6)) return null;
    return this.house(24) < 0.5 ? w.L - 0.13 : 0.13;
  }

  private pipes(taken: (floor: number, bay: number) => number): void {
    const { w } = this, f = w.f, us = this.cc === 'US' || this.cc === 'CA';
    const at = this.drain(); if (at === null) return;
    const right = at > w.L / 2, last = Math.min(23, w.bays - 1), col = right ? last : 0;
    if (w.bays && ((w.mask >> col) & 1 || taken(0, col))) return;
    const u = at, top = w.first + w.floors * w.storey - 0.15, foot = this.level(u, 0.3) + 0.12 /* (past the shops too: one that stopped over them led the rain nowhere) */, zinc = LACE.has(this.cc) || this.house(25) < 0.4, dark = f.wall[0] * 0.3 + f.wall[1] * 0.6 + f.wall[2] * 0.1 < 0.09, c: Rgb = dark || (us && w.face === FRONT) ? mix([0.055, 0.036, 0.026], [0.16, 0.075, 0.04], this.house(26)) : zinc ? STEEL : mix(f.wall, f.trim, this.house(26) * 0.4); // brown or copper on dark timber
    if (top - foot < 2) return;
    this.put('pole', u, foot, 0.09, 0.042, top - foot, 0.042, c, zinc ? SKIN.iron : SKIN.plain, 120);
    this.put('ledge', u, top - 0.02, 0.0, 0.22, 0.24, 0.2, c, zinc ? SKIN.iron : SKIN.plain, 90);
    for (let y = foot + 1; y < top - 0.6; y += 2.1) this.put('ledge', u, y, 0, 0.115, 0.03, 0.14, dim(c, 0.8), SKIN.iron, 45);
  }

  /** What hangs on a plain wall within reach: the meter and its pipe, a grating, a cable from house to house, and where walls are free to all, bills. */
  private odds(): void {
    const { w } = this, f = w.f, low = w.first > w.ground + 1 ? -1 : 0, high = low ? w.first - w.ground : w.storey;
    if (f.type || high < 2.3 || w.L < 2.2 || w.low === SHOPS || w.low === LOBBY) return;
    // the stretches between its windows and doors
    const holes: [number, number][] = [];
    if (w.bays > 0 && (!low || w.low === HOUSE || w.low === GARAGE)) for (let i = 0; i < w.bays; i++) {
      if (i === w.door || (low && w.low === GARAGE)) { holes.push([(i + 0.5) * w.bw - 0.9, (i + 0.5) * w.bw + 0.9]); continue; }
      if (!low && i < 24 && (w.mask >> i) & 1 || !kept(w, i, low)) continue;
      const o = windowAt(w, i, low, opening(w, low < 0));
      holes.push([o.u - o.ww / 2 - 0.15, o.u + o.ww / 2 + 0.15]);
    }
    holes.push([w.L - 0.35, 1e9]); holes.sort((a, b) => a[0] - b[0]);
    const free = SPLIT.has(this.cc) && !/^(JP|KR|TW|SG|AE|QA|BH|OM|KW)$/.test(this.cc), top = w.ground + high, casing: Rgb[] = [[0.36, 0.36, 0.34], [0.52, 0.51, 0.47], [0.24, 0.27, 0.27], f.wall as Rgb];
    let from = 0.35, met = 0;
    for (const [a, b] of holes) {
      const wide = a - from, n = Math.floor(wide / 3.6 + 0.6);
      for (let i = 0; i < n; i++) {
        const u = from + ((i + 0.5) * wide) / n, k = Math.round(u * 7), r = this.r(210, k), v = this.r(211, k);
        if (wide < 0.8 || !this.free(u - 0.4, u + 0.4, 0.4)) continue;
        const g = this.level(u, 0.3), c = casing[Math.floor(this.r(212, k) * casing.length)];
        if (r < 0.34 && met < 2) { // a meter, with what feeds it
          met++;
          // (of gray tin or plastic with a lid, a door and a pane to read it by: painted like the wall it was a blank block on a stick)
          const tin = mix(pick([[0.36, 0.37, 0.36], [0.52, 0.52, 0.49], [0.25, 0.27, 0.27]] as Rgb[], (v * 7) % 1), c, 0.15), y = g + 0.95 + 0.4 * v, wide1 = 0.27 + 0.1 * v;
          this.put('box', u, y, 0, wide1, 0.4, 0.12, tin, SKIN.plain, 45);
          this.put('ledge', u, y + 0.4, 0, wide1 + 0.03, 0.025, 0.14, dim(tin, 0.8), SKIN.plain, 40);
          this.put('ledge', u, y + 0.035, 0.12, wide1 - 0.05, 0.33, 0.006, dim(tin, 1.12), SKIN.plain, 30);
          this.put('ledge', u, y + 0.2, 0.126, 0.13, 0.1, 0.004, [0.03, 0.035, 0.04], SKIN.plain, 25);
          this.put('ledge', u + wide1 * 0.33, y + 0.1, 0.126, 0.018, 0.035, 0.006, [0.05, 0.05, 0.05], SKIN.plain, 12);
          this.put('pole', u + 0.05, v < 0.6 ? y + 0.42 : g, 0.03, 0.016, v < 0.6 ? Math.max(0.4, top - y - 0.5) : y - g, 0.016, dim(tin, 0.8), SKIN.plain, 30);
        } else if (r < 0.52) { // the breath of a kitchen or a cellar
          const y = v < 0.5 ? g + 0.22 : g + Math.min(high - 0.35, 2.35);
          this.put('ledge', u, y, 0, 0.30, 0.20, 0.018, dim(c, 0.9), SKIN.plain, 40);
          for (let q = 0; q < 4; q++) this.put('ledge', u, y + 0.03 + q * 0.043, 0.016, 0.24, 0.016, 0.004, [0.02, 0.02, 0.02], SKIN.plain, 14);
        } else if (r < (free ? 0.86 : 0.6) && wide > 1.4 && !this.kept_()) { // bills, in a row or alone, the new one over the old
          const many = 1 + Math.floor(v * Math.min(4, wide / n / 0.6)), size = 0.36 + 0.16 * this.r(213, k);
          for (let q = 0; q < many; q++) {
            const at = u + (q - (many - 1) / 2) * (size + 0.05), t = this.r(214, k * 5 + q), y = g + 1.15 + 0.3 * v + 0.06 * (t - 0.5), tone = BILLS[Math.floor(this.r(215, k + (v < 0.5 ? 0 : q)) * BILLS.length)];
            this.put('ledge', at, y, 0.002, size, size * 1.42, 0.004 + 0.002 * q, tone, SKIN.plain, 60);
            this.put('ledge', at, y + size * 1.0, 0.007 + 0.002 * q, size * 0.8, size * 0.2, 0.002, INKS[Math.floor(t * INKS.length)], SKIN.plain, 45);
            this.put('ledge', at, y + size * 0.36, 0.007 + 0.002 * q, size * (0.5 + 0.3 * t), size * 0.5, 0.002, INKS[Math.floor(((t * 7) % 1) * INKS.length)], SKIN.plain, 45);
            for (let l = 0; l < 3; l++) this.put('ledge', at, y + size * (0.08 + 0.08 * l), 0.007 + 0.002 * q, size * (0.7 - 0.12 * l), size * 0.03, 0.002, [0.06, 0.06, 0.07], SKIN.plain, 18);
          }
        }
      }
      from = Math.max(from, b);
    }
    // (where wires run along the fronts, not under the street: from one fixing to the next, hanging a little between them)
    if (free && w.L > 3 && this.house(41) < 0.4) {
      const n = Math.max(1, Math.round(w.L / 2.6)) * 2, run = w.L / n, y = top - 0.2, c = mix([0.04, 0.04, 0.04], f.wall as Rgb, 0.3);
      for (let i = 0; i < n; i++) { const sag = 0.03 + 0.05 * this.r(216, i >> 1), way = i & 1 ? 1 : -1; this.put('ledge', (i + 0.5) * run, y - sag / 2, 0.012, run, 0.014, 0.014, c, SKIN.plain, 28, { shear: (way * sag) / run }); }
      if (this.house(42) < 0.5) { const u = this.house(43) < 0.5 ? 0.22 : w.L - 0.22; if (this.free(u - 0.1, u + 0.1, 0.1)) this.put('box', u, y - 0.12, 0, 0.13, 0.17, 0.07, casing[0], SKIN.plain, 30); }
    }
  }

  // -------------------------------------------------------------------------------------------------------------- roofs

  private roof(): void {
    const { w } = this, f = w.f;
    const top = w.first + w.floors * w.storey + (f.flat ? Math.max(f.tall, 0.2) : 0);
    // a dish near the top of a wall, looking for its satellite (England's listed old streets are kept clear of them)
    if (DISHES.has(this.cc) && w.L > 3 && w.floors >= 1 && this.r(80) < (w.face === FRONT ? 0.14 : 0.22) * (this.doc.old && this.cc === 'GB' ? 0.12 : 1)) {
      const u = this.r(81) < 0.5 ? 0.45 : w.L - 0.45, y = w.first + w.storey * (w.floors - 1) + w.storey * 0.62;
      if (!w.mask && !w.balcony) this.put('dish', u, y, 0, 1, 1, 1, [0.55, 0.55, 0.53], SKIN.plain, 70);
    }
    // machines on a flat roof
    if (w.face === FRONT && f.flat && w.L > 6 && f.out && top > w.ground + 5 && this.house(30) < 0.5) {
      const up = f.tall > 0.45 ? 0.9 : 0.45, y = top - up, u = w.L * (0.3 + 0.4 * this.r(82));
      for (let i = 0; i < 2; i++) {
        const v = u + i * 1.5 - 0.75, d = -3.4;
        if (![[-0.7, -0.8], [0.7, -0.8], [-0.7, 0.8], [0.7, 0.8]].every(([a, b]) => this.solid(...this.at(v + a, d + b)))) continue;
        this.put('box', v, y - 0.05, d - 0.45, 1.05, 1.15, 0.9, [0.42, 0.42, 0.40], SKIN.plain, 170);
        this.put('ledge', v, y + 0.35, d + 0.45, 0.9, 0.6, 0.02, [0.03, 0.03, 0.03], SKIN.plain, 90);
      }
    }
  }

  // --------------------------------------------------------------------------------------------------------- the way in

  private door(): void {
    const { w } = this, f = w.f, u = (w.door + 0.5) * w.bw, sill = w.ground + w.lift, { dw, dh } = doorway(w), wide = dw * 2 + 0.36, stone = f.skin === 16 || f.skin === 19 || f.skin === 17 ? SKIN.stone : SKIN.plain;
    this.steps(u, sill, dw + 0.2);
    // over the door: a moulded head, on brackets where the windows have hoods
    const head = sill + dh + 0.6, round = !!this.doc.old && f.surround > 0 && f.type < 3 && !(w.storey > 3.55 && w.floors >= 4) && lot(ROUND, 0, w.row) < ROUND_SHARE;
    if (round) this.put('arch', u, sill + dh + 0.42, 0, dw * 2 + 0.28, 0.2, 0.08, f.trim, stone, 90, { extra: -dw });
    else if (head + 0.25 < w.first - (w.mask ? 0.3 : 0)) {
      const grand = f.surround === 3, deep = grand ? 0.42 : 0.16;
      if (f.surround) this.put('moulding', u, head, 0, wide + 0.3, 0.2, deep, f.trim, stone, 110);
      if (grand) for (const e of [-1, 1]) this.put('bracket', u + e * (dw + 0.13), head - 0.36, 0, 0.13, 0.38, 0.34, f.trim, stone, 70);
    }
    // (posts of stone carry a stone, also where the ceiling leaves no room for a moulded head. Dinan)
    const bare = f.surround >= 2 && this.house(40) < 0.6 && !round && head + 0.25 >= w.first - (w.mask ? 0.3 : 0);
    if (bare) this.put('ledge', u, sill + Math.min(dh + 0.6, w.first - sill - 0.04) - 0.02, 0, dw * 2 + 0.44, 0.22, 0.09, f.trim, stone, 60);
    if (f.surround >= 2 && this.house(40) < 0.6) for (const e of [-1, 1]) this.put('ledge', u + e * (dw + 0.09), sill, 0, 0.17, round ? dh + 0.44 - dw : Math.min(dh + 0.6, w.first - sill - 0.04), 0.07, f.trim, stone, 60);
    // a warehouse that is flats and offices now has an awning out over its steps, and a lamp on either side
    const loft = w.face === FRONT && f.type === 0 && w.storey > 3.55 && w.floors >= 4 && (this.cc === 'US' || this.cc === 'CA') && w.L > 14;
    if (loft && this.house(96) < 0.7) this.marquee(u, Math.max(sill + dh + 0.12, this.level(u, 1.8) + 2.5), wide + 0.5, 2.2);
    if (loft || this.house(41) < (!this.cc || CARRIAGE.has(this.cc) ? 0.62 : 0.14)) {
      const two = loft || this.house(42) < 0.35, y = sill + 1.75;
      for (const e of two ? [-1, 1] : [this.house(43) < 0.5 ? -1 : 1]) {
        const v = u + e * (dw + 0.36);
        if (v < 0.12 || v > w.L - 0.12) continue;
        this.put('lantern', v, y, 0, 1, 1, 1, IRON, SKIN.iron, 60);
        this.put('pool', v, y - 1.25, 0.10, 1.9, 2.3, 1, f.wall, 0, 90, { extra: 0 });
      }
    }
    // a pot or two by the step
    if (!w.lift && this.house(44) < 0.3) for (const e of this.house(45) < 0.5 ? [1] : [-1, 1]) {
      const v = u + e * (dw + 0.45);
      if (v < 0.85 || v > w.L - 0.85) continue; // clear of the steps next door
      const y = this.level(v, 0.25) - 0.02;
      this.put('box', v, y, 0.08, 0.36, 0.4, 0.36, [0.27, 0.11, 0.06], SKIN.stone, 60);
      this.put('leaves', v, y + 0.19, 0.03, 0.5, 0.75, 0.46, [0.045, 0.10, 0.028], 0, 60, { extra: pack([0.6, 0.55, 0.5]) });
    }
  }

  /** An awning on poles from a door out over the pavement. False where there is no room for one. */
  private marquee(u: number, y: number, W: number, D: number): boolean {
    if (!this.free(u - W / 2, u + W / 2, D)) return false;
    const c: Rgb = pick([[0.015, 0.05, 0.03], [0.02, 0.025, 0.06], [0.10, 0.012, 0.018], [0.02, 0.02, 0.022], [0.012, 0.045, 0.16]], this.house(91));
    this.put('box', u, y, 0, W, 0.32, D, c, SKIN.plain, 130);
    this.across('box', u, y + 0.30, D / 2, D, 0.16, W * 0.62, c, SKIN.plain, 130);
    for (const e of [0.15 - W / 2, W / 2 - 0.15]) { const p = this.level(u + e, D - 0.12); this.put('pole', u + e, p - 0.05, D - 0.12, 0.03, y - p + 0.1, 0.03, [0.42, 0.36, 0.22], SKIN.iron, 110); }
    return true;
  }

  /** What shelters the way into a tall building: a slab on rods, or an awning on poles out over the pavement. */
  private lobby(): void {
    const { w } = this, f = w.f, zone = w.first - w.ground, many = Math.max(1, Math.floor(w.L / 4.2 + 0.5)), W = w.L / many, u = (Math.floor(many / 2) + 0.5) * W;
    if (zone < 2.9 || w.L < 5) return;
    const g = this.level(u, 1), cloth = f.type === 0 && (this.cc === 'US' || this.cc === 'CA') && this.house(90) < 0.55, y = Math.max(g + 2.55, w.first - 0.75 - (cloth ? 0.9 : 0.1));
    if (cloth) {
      if (!this.marquee(u, y, 2.1, 2.6)) return;
    } else {
      const wide = Math.min(w.L - 0.6, W * (this.house(92) < 0.4 ? 3 : 1) + 0.5), D = 1.5 + this.house(93) * 0.9, c: Rgb = this.house(94) < 0.5 ? mix(f.trim, [0.4, 0.39, 0.36], 0.4) : [0.06, 0.062, 0.066];
      if (!this.free(u - wide / 2, u + wide / 2, D)) return;
      this.put('box', u, y, 0, wide, 0.24, D, c, SKIN.stone, 150);
      this.put('box', u, y - 0.03, 0.12, wide - 0.3, 0.03, D - 0.25, [0.5, 0.48, 0.43], SKIN.plain, 90);
      for (const e of [-1, 1]) this.put('ledge', u + e * (wide / 2 - 0.3), y + 0.2, D - 0.15, 0.03, Math.hypot(D, 0.9), 0.03, STEEL, SKIN.iron, 90, { pitch: -Math.atan2(D, 0.9) });
    }
    for (const e of [-1, 1]) { // a planter each side
      const v = u + e * 1.75, p = this.level(v, 0.5) - 0.03;
      if (v < 0.5 || v > w.L - 0.5 || this.house(95) < 0.3) continue;
      this.put('box', v, p, 0.12, 0.7, 0.6, 0.5, [0.12, 0.12, 0.12], SKIN.plain, 70);
      this.put('leaves', v, p + 0.38, 0.05, 0.9, 0.8, 0.65, [0.045, 0.10, 0.028], 0, 70, { extra: pack([0.6, 0.55, 0.5]) });
    }
  }

  /** Steps from a door's sill at `top` down to whatever the pavement does there: straight out where there is room, else along the wall. */
  private steps(u: number, top: number, half: number): void {
    if (this.w.deck) return; // the door opens on a deck
    const { w } = this, f = w.f, door = this.level(u, 0.35);
    if (top - door < 0.11) return;
    const rich = top - door > 0.7, deep = rich ? 1.0 : 0.42, wide = half + (rich ? 0.12 : 0.05), brown = f.skin === 19 || f.skin === 16;
    const works = w.floors >= 5 && w.storey > 3.55; // a warehouse has steps of gray granite, whatever its bricks
    const c: Rgb = works ? [0.29, 0.285, 0.27] : brown && light(f.wall) < 0.2 ? mix(f.wall, f.trim, 0.5) : [0.42, 0.40, 0.36], R = rich ? 340 : 110; // a tall flight tells from across a harbor
    const walk = (u1: number, o1: number, run: number, way: number, least = 1): { m: number; rise: number } => {
      // risers enough that none is too high, counted where the last one lands
      let m = least, h = 0;
      for (; m < 22; m++) {
        h = way ? this.level(u1 + way * ((m - 1) * run + 0.15), o1) : this.level(u1, o1 + (m - 1) * run + 0.15);
        if (top - h <= m * 0.182) break;
      }
      return { m, rise: (top - h) / m };
    };
    const low = (a: number, b: number): number => Math.min(this.level(u - half, a), this.level(u + half, a), this.level(u - half, b), this.level(u + half, b)) - 0.12;
    const out = walk(u, deep, 0.29, 0), end = deep + (out.m - 1) * 0.29;
    const room = (): boolean => { if (LANES.has(this.cc) && f.type === 0) return false; for (let o = 0.4; o <= end + 1.5; o += 0.5) { const [x, z] = this.at(u, o); if (this.ground.classAt(x, z) === ASPHALT) return false; } return this.free(u - half, u + half, end); };
    if (!rich || room()) {
      const foot = low(0.1, deep);
      this.put('box', u, foot, 0, wide * 2, top - foot, deep, c, SKIN.stone, R);
      for (let i = 1; i < out.m; i++) {
        const y = top - i * out.rise, o = deep + (i - 1) * 0.29, g = Math.min(y - 0.05, low(o, o + 0.3));
        this.put('box', u, g, o - 0.02, wide * 2, y - g, 0.31, c, SKIN.stone, R);
        this.put('ledge', u, y - 0.04, o + 0.28, wide * 2, 0.045, 0.03, dim(c, 1.08), SKIN.stone, 40);
      }
      this.put('ledge', u, top - 0.045, deep - 0.01, wide * 2, 0.05, 0.035, dim(c, 1.08), SKIN.stone, 40);
      if (!rich) return;
      const run = (out.m - 1) * 0.29, slope = -out.rise / 0.29, solid = !brown || this.house(46) < 0.25;
      for (const e of [-1, 1]) {
        const v = u + e * (wide + (solid ? 0.09 : -0.05)), side = f.wall;
        if (solid) {
          // walls either side that fall with the steps, capped
          const g = low(deep, end);
          this.across('box', v, g, deep / 2, deep, top + 0.62 - g, 0.18, side, SKIN.stucco, R);
          this.across('box', v, top + 0.62, deep / 2, deep + 0.04, 0.07, 0.24, f.trim, SKIN.plain, R);
          // the wall under the slope is one piece that goes on down into the ground, so that no seam shows on its side
          const tall = top + 0.58 - Math.min(g, low(end, end)), mid = top - (run * -slope) / 2 + 0.58;
          this.across('box', v, mid - tall, deep + run / 2, run, tall, 0.18, side, SKIN.stucco, R, { shear: slope });
          this.across('box', v, mid, deep + run / 2, run + 0.05, 0.07, 0.24, f.trim, SKIN.plain, R, { shear: slope });
          const y = top - run * -slope, foot2 = this.level(v, end) - 0.1;
          this.across('box', v, foot2, end + 0.02, 0.26, y + 0.78 - foot2, 0.26, f.trim, SKIN.plain, R);
          this.across('box', v, y + 0.76, end + 0.02, 0.34, 0.06, 0.34, f.trim, SKIN.plain, R);
        } else this.stairRail(v, top, deep, run, slope, end);
      }
      return;
    }
    // along the wall, whichever way has more of it
    const right = w.L - u - wide, left = u - wide, way = right >= left ? 1 : -1, have = Math.max(right, left) - 0.05, D = 1.12;
    let run = 0.28, a = walk(u + way * wide, D / 2, run, way);
    if ((a.m - 1) * run > have) { run = Math.max(0.2, have / Math.max(1, a.m - 1)); a = walk(u + way * wide, D / 2, run, way); }
    // steps lead somewhere: where the ground breaks off at their foot or right beside them there are none, and the door opens on a little balcony
    const last = u + way * (wide + (a.m - 1) * run), stand = top - (a.m - 1) * a.rise, edge = [0.7, 1.3].some((o) => stand - this.level(last + way * o, D / 2) > 0.45 + o * 0.5) && stand - this.level(last, D + 0.9) > 0.7;
    if (a.m >= 22 || edge || top - this.level(u, D + 0.5) > 3.6) {
      const ir = pick([IRON, IRON, [0.02, 0.035, 0.028]], this.house(47));
      this.put('box', u, top - 0.14, -0.02, wide * 2 + 0.3, 0.14, 0.86, dim(f.wall, 0.9), SKIN.stucco, R);
      this.cut(CUT.bars, u, top, 0.8, wide * 2 + 0.25, 0.95, ir, 260);
      this.put('box', u, top + 0.93, 0.78, wide * 2 + 0.25, 0.04, 0.05, ir, SKIN.iron, 260);
      for (const e of [-1, 1]) this.cut(CUT.bars, u + e * (wide + 0.12), top, 0.41, 0.82, 0.95, ir, 260, { side: true });
      return;
    }
    // round the Mediterranean the flight is of fieldstone, or rendered with the house, under treads of cut slab
    const old = LANES.has(this.cc) && f.type === 0, stony = old && (this.house(49) < 0.6 || top - stand > 1.5), body: Rgb = stony ? [0.27, 0.25, 0.22] : old ? dim(f.wall, 0.94) : c, under = stony ? SKIN.rubble : old ? SKIN.stucco : SKIN.stone;
    const base = low(0.1, D);
    this.put('box', u, base, 0, wide * 2, top - base, D, body, under, R);
    if (old) this.put('box', u, top - 0.05, -0.02, wide * 2 + 0.05, 0.055, D + 0.05, c, SKIN.stone, R);
    for (let i = 1; i < a.m; i++) {
      const v = u + way * (wide + (i - 0.5) * run), y = top - i * a.rise, g = Math.min(y - 0.05, Math.min(this.level(v, 0.1), this.level(v, D)) - 0.12);
      this.put('box', v, g, 0, run + (old ? 0 : 0.03), y - g, D, body, under, R);
      if (old) this.put('box', v, y - 0.045, -0.02, run + 0.05, 0.05, D + 0.045, c, SKIN.stone, 60);
    }
    const long = (a.m - 1) * run, drop = a.rise / run, mid = u + way * (wide + long / 2), ir = pick([IRON, IRON, [0.02, 0.035, 0.028]], this.house(47));
    this.cut(CUT.bars, u, top, D - 0.05, wide * 2, 0.92, ir, 260);
    this.put('box', u, top + 0.9, D - 0.075, wide * 2, 0.04, 0.05, ir, SKIN.iron, 260);
    this.cut(CUT.bars, u - way * wide, top, D / 2, D, 0.92, ir, 260, { side: true });
    this.cut(CUT.bars, mid, top - (long * drop) / 2, D - 0.05, long, 0.92, ir, 260, { shear: -way * drop });
    this.put('box', mid, top - (long * drop) / 2 + 0.9, D - 0.075, long, 0.04, 0.05, ir, SKIN.iron, 260, { shear: -way * drop });
  }

  private stairRail(v: number, top: number, deep: number, run: number, slope: number, end: number): void {
    const ir = pick([IRON, IRON, IRON, [0.02, 0.035, 0.028]], this.house(47)), k = pick([CUT.bars, CUT.bars, CUT.scroll], this.house(48));
    this.cut(k, v, top, deep / 2, deep, 0.92, ir, 120, { side: true });
    this.across('box', v, top + 0.9, deep / 2, deep, 0.045, 0.055, ir, SKIN.iron, 90);
    this.cut(k, v, top + (run * slope) / 2, deep + run / 2, run, 0.92, ir, 120, { side: true, shear: slope });
    this.across('box', v, top + (run * slope) / 2 + 0.9, deep + run / 2, run, 0.045, 0.055, ir, SKIN.iron, 90, { shear: slope });
    const y = Math.min(top + run * slope, this.level(v, end)) - 0.1;
    this.put('post', v, y, end, 0.055, 1.25, 0.055, ir, SKIN.iron, 90);
    this.put('post', v, top, deep, 0.045, 1.05, 0.045, ir, SKIN.iron, 60);
  }

  // ------------------------------------------------------------------------------------------------------- fire escapes

  /** Iron platforms at two windows of every floor, a steep stair from each to the next, a ladder hung over the street and another over the cornice. */
  private escape(col: number, mark: (k: number, c0: number, c1: number, v: number) => void): void {
    const { w } = this, covered = (c: number): boolean => c < 0 || c >= w.bays || (c < 24 && ((w.mask >> c) & 1) === 1), D = 1.06;
    const o = opening(w, false);
    let c0 = col, c1 = col;
    while (w.over ? c1 - c0 + 1 < w.over : (c1 - c0 + 1) * w.bw < 3) { if (!covered(c1 + 1)) c1++; else if (!covered(c0 - 1)) c0--; else break; }
    const past = Math.max(0.12, (w.bw - o.ww) / 2 - 0.2); // (it ends a hand past the frames of its windows, and stands clear of the next house)
    let a = Math.max(c0 * w.bw + past, 0.6), b = Math.min((c1 + 1) * w.bw - past, w.L - 0.6);
    if (b - a > (w.over ? 7 : 4.6)) { const m = (a + b) / 2; const h = w.over ? 3.5 : 2.3; a = m - h; b = m + h; }
    if (b - a < 2 || !this.free(a, b, D)) return;
    const step = Math.max(0.06, o.sill - 0.34), u = (a + b) / 2, W = b - a, s = this.house(50), R = 220 / this.reach;
    const paint = w.f.iron || (s < 0.45 ? 1 : s < 0.72 ? 2 : s < 0.84 ? 4 : 5);
    const c: Rgb = paint === 1 ? IRON : paint === 2 ? [0.082, 0.032, 0.019] : paint === 3 ? w.f.trim : paint === 4 ? [0.018, 0.038, 0.028] : mix(w.f.wall, w.f.trim, 0.5), run = Math.min(W - 1.0, w.storey * 0.62);
    const last = w.floors - 1;
    for (let k = 0; k <= last; k++) {
      const y = w.first + k * w.storey + step, hold = k === 0 && w.low === SHOPS ? Math.max(0.3, Math.min(0.9, step - 0.1)) : 0.9; // (the lowest struts end over the shop's sign)
      mark(k, c0, c1, 2);
      // the platform: slats on a frame, held by two struts
      this.cut(CUT.grating, u, y, 0.02, W, D - 0.04, c, R, { flat: true });
      this.put('box', u, y - 0.07, D - 0.04, W, 0.09, 0.045, c, SKIN.iron, R);
      this.put('ledge', u, y - 0.05, 0.3, W, 0.05, 0.03, c, SKIN.iron, 70);
      this.put('ledge', u, y - 0.05, 0.66, W, 0.05, 0.03, c, SKIN.iron, 70);
      for (const v of [a + 0.03, b - 0.03]) {
        this.put('box', v, y - 0.07, 0, 0.045, 0.09, D, c, SKIN.iron, R);
        this.put('ledge', v, y - hold - 0.05, 0.01, 0.04, Math.hypot(hold, D - 0.12), 0.04, c, SKIN.iron, 110, { pitch: Math.atan2(D - 0.12, hold) });
        this.cut(CUT.bars, v, y, D / 2, D, 0.92, c, R, { side: true });
        this.put('ledge', v, y + 0.9, 0, 0.035, 0.03, D, c, SKIN.iron, 80);
      }
      this.cut(CUT.bars, u, y, D - 0.02, W, 0.92, c, R);
      this.put('box', u, y + 0.9, D - 0.045, W, 0.035, 0.05, c, SKIN.iron, 110);
      if (k === last) break;
      // the stair, turning back on itself at each floor
      const way = k % 2 ? -1 : 1, rise = w.storey / run, mid = y + w.storey / 2, v = u;
      for (const z of [0.4, 0.94]) {
        this.put('ledge', v, mid - 0.1, z, run, 0.17, 0.014, c, SKIN.iron, R, { shear: way * rise });
        this.put('ledge', v, mid + 0.74, z, run, 0.032, 0.028, c, SKIN.iron, 110, { shear: way * rise });
        for (const t of [-0.36, 0, 0.36]) this.put('ledge', v + t * run, mid + t * run * way * rise, z, 0.022, 0.76, 0.022, c, SKIN.iron, 60);
      }
      for (let i = 0, n = Math.round(w.storey / 0.26); i < n; i++) { const t = (i + 0.5) / n; this.put('ledge', v + way * (t - 0.5) * run, y + t * w.storey, 0.41, 0.17, 0.022, 0.53, c, SKIN.iron, 70); }
      if (this.r(90, k) < 0.16) this.pot(a + 0.35 + this.r(91, k) * (W - 0.7), y + 0.02, 0.62);
    }
    const y0 = w.first + step, shop = w.low === SHOPS, foot = shop ? w.first + 0.04 : Math.max(w.ground, this.level(a + 0.4, D)) + 2.75; // over a shop it is kept drawn up, clear of the sign
    if (shop || y0 - foot > 0.6) this.cut(CUT.ladder, a + 0.42, foot, D - 0.09, 0.44, y0 + (shop ? 1.9 : 0.9) - foot, c, R);
    if (w.f.flat && !w.f.iron && w.f.out < 0.55 && this.house(51) < 0.45) { // from the top one a ladder to the roof, on some; not round a great cornice
      const y = w.first + last * w.storey + step, top = w.first + w.floors * w.storey + Math.max(w.f.tall, 0.2) + 0.95, z = Math.min(0.98, Math.max(0.6, w.f.out + 0.12));
      if (top - y < 8) this.cut(CUT.ladder, b - 0.45, y, z, 0.42, top - y, c, R);
    }
  }
  private pot(u: number, y: number, out: number): void {
    this.put('ledge', u, y, out, 0.24, 0.22, 0.24, [0.28, 0.11, 0.06], SKIN.plain, 45);
    this.put('leaves', u, y + 0.07, out - 0.05, 0.4, 0.5, 0.36, [0.05, 0.11, 0.03], 0, 45, { extra: pack([0.6, 0.08, 0.1]) });
  }

  // --------------------------------------------------------------------------------------------------------- balconies

  /** Two leaves of slats to a window: folded back on the wall, or shut, with the lower half of some pushed out for air. */
  private shutters(bay: number, floor: number, u: number, y: number, ww: number, wh: number): void {
    const { w } = this, sw = Math.min(ww / 2, (w.bw - ww) / 2 - 0.05);
    if (sw < 0.22 || bare(w, bay, floor, this.shut)) return;
    const [left, right] = shutLeaves(w, bay, floor, this.shut);
    const c = this.shutterColor(bay, floor), high = wh + 0.06, foot = y - 0.03, reach = 62;
    const flap = AJAR.has(this.cc) && left && right && wh > 1 && this.r(bay + 170, floor) < 0.4 ? 0.35 + this.r(bay + 171, floor) * 0.3 : 0, low = high * 0.44;
    for (const e of [-1, 1]) {
      if (e < 0 ? left : right) {
        const at = u + (e * ww) / 4, wide = ww / 2 - 0.012;
        if (flap) {
          this.put('box', at, foot + low, 0.004, wide, high - low, 0.036, c, SKIN.slats, reach);
          this.put('box', at, foot + low - low * Math.cos(flap), low * Math.sin(flap) + 0.01, wide, low - 0.01, 0.03, c, SKIN.slats, reach, { pitch: -flap });
        } else this.put('box', at, foot, 0.004, wide, high, 0.036, c, SKIN.slats, reach);
      } else this.put('box', u + e * (ww / 2 + sw / 2 + 0.01), foot, 0.02 + this.r(bay + 172 + e, floor) * 0.04, sw - 0.02, high, 0.036, c, SKIN.slats, reach);
    }
  }

  /** People step out onto a balcony: under the glass the two leaves of a door go down to its floor, and its shutters with them. Seen as far as the balcony itself. */
  private stepOut(got: Uint8Array): void {
    const { w } = this, f = w.f, usual = opening(w, false), reach = 250 / this.reach, leaves = f.shutters && f.arch !== 2;
    for (let k = 0; k < w.floors; k++) for (let i = 0; i < w.bays; i++) {
      if (got[(k + 1) * w.bays + i] !== 1 || !kept(w, i, k) || balconied(w, i, k) || bricked(w, i, k) || (i < 24 && (w.mask >> i) & 1)) continue;
      const o = windowAt(w, i, k, usual), y0 = w.first + k * w.storey, sw = Math.min(o.ww / 2, (w.bw - o.ww) / 2 - 0.05);
      const c = this.shutterColor(i, k), hung = leaves && !bare(w, i, k, this.shut), shut = hung ? shutLeaves(w, i, k, this.shut) : [false, false], span = o.sill + o.wh - 0.02;
      [-1, 1].forEach((e, j) => {
        const at = o.u + (e * o.ww) / 4, wide = o.ww / 2 - 0.012;
        if (shut[j]) this.put('box', at, y0 + 0.05, 0.004, wide, span, 0.036, c, SKIN.slats, reach);
        else {
          if (o.sill > 0.3) this.put('box', at, y0 + 0.05, 0, wide, o.sill - 0.03, 0.03, f.sash, SKIN.plain, reach);
          if (hung && sw >= 0.22) this.put('box', o.u + e * (o.ww / 2 + sw / 2 + 0.01), y0 + 0.05, 0.02 + this.r(i + 172 + e, k) * 0.04, sw - 0.02, span, 0.036, c, SKIN.slats, reach);
        }
      });
    }
  }

  /** The color of one window's shutters, as faded as its sun has made it. */
  private shutterColor(bay: number, floor: number): Rgb {
    const aged = lot(bay + 223, floor, this.w.row) * 0.5 + lot(5, 91, this.w.row) * 0.5;
    return dim(mix(this.w.f.accent as Rgb, [0.42, 0.44, 0.40], aged * aged * 0.34), aged * 0.5 + 0.85);
  }

  private balconies(mark: (k: number, c0: number, c1: number, v: number) => void, got: Uint8Array): void {
    const { w } = this, f = w.f, s = this.house(60), n = w.bays, french = f.sill < 0.35, covered = (c: number): boolean => c < 24 && ((w.mask >> c) & 1) === 1, busy = (k: number, c: number): boolean => got[(k + 1) * n + c] > 0 || covered(c);
    if (w.balcony === 4) return this.gallery(mark);
    if (w.balcony === 1 || (w.balcony === 3 && f.band >= 0.5 && french && !IRON_LACE.has(this.cc))) { // iron at each tall window, or a stone balcony at some
      const iron = pick([CUT.scroll, CUT.scroll, CUT.bars, CUT.filigree], s), o = opening(w, false), c = pick([IRON, IRON, [0.02, 0.035, 0.03]], this.house(61));
      const wide = w.balcony === 3 ? [Math.min(1, w.floors - 1), w.floors - 1] : [];
      for (let k = 0; k < w.floors; k++) {
        const y = w.first + k * w.storey;
        if (wide.includes(k) && !w.mask && this.free(0.2, w.L - 0.2, 0.8)) { this.balcony(0.12, w.L - 0.12, y, 0.72, iron, c, f.trim, 0.12, true); mark(k, 0, n - 1, 1); continue; }
        for (let i = 0; i < n; i++) {
          if (busy(k, i)) continue;
          const u = (i + 0.5) * w.bw;
          if (french) {
            const deep = w.balcony === 1 && this.house(62) < 0.6 ? 0.42 : 0.13;
            if (deep > 0.2) this.balcony(u - o.ww / 2 - 0.2, u + o.ww / 2 + 0.2, y + o.sill - 0.02, deep, iron, c, mix(f.wall, f.trim, 0.8), 0.06, false);
            else { this.cut(iron, u, y + o.sill, 0.1, o.ww + 0.1, 0.92, c, 130); this.put('ledge', u, y + o.sill + 0.9, 0.08, o.ww + 0.12, 0.04, 0.045, c, SKIN.iron, 70); }
            mark(k, i, i, 1);
          } else if (k > 0 || w.first - w.ground > (w.low === SHOPS ? 3.8 : 3.4)) {
            // the middle of the front, and every other floor or all of them
            const mid = n < 4 ? i === n >> 1 : Math.abs(i - (n - 1) / 2) < 0.6 || (this.house(63) < 0.4 && (i === 1 || i === n - 2)) || (n > 6 && i % 3 === 1); // (a long front has them all along)
            if (!mid || (this.house(64) < 0.4 && k % 2)) continue;
            if (!this.free(u - 1, u + 1, 1)) continue;
            const stone = this.house(65) < 0.35;
            this.balcony(u - o.ww / 2 - 0.42, u + o.ww / 2 + 0.42, y, 0.85, stone ? CUT.turned : iron, stone ? f.trim : c, f.trim, 0.16, true);
            mark(k, i, i, 1);
          }
        }
      }
      return;
    }
    const lace = IRON_LACE.has(this.cc) && w.balcony === 3;
    // (along the shopping streets of Sydney and Melbourne nearly every shop has a flat roof over the pavement that hangs from the wall; councils had the posts taken away after the war.
    // Lace over two floors is left on a few of them, and on half of the terraces round the corner. With it on every house a street read as New Orleans)
    if (lace && this.house(86) > (w.low === SHOPS ? 0.16 : 0.5)) {
      const D = 2.6, a = 0.03, b = w.L - 0.03;
      if (w.low !== SHOPS || b - a < 2 || !this.free(a, b, D)) return;
      const y = Math.max(w.first - 0.02, this.level(w.L / 2, D) + 2.9), c: Rgb = pick([[0.62, 0.6, 0.54], [0.05, 0.10, 0.07], [0.30, 0.05, 0.04], [0.07, 0.08, 0.10], [0.45, 0.40, 0.30]], this.house(87));
      this.put('box', w.L / 2, y, 0, b - a, 0.1, D, [0.40, 0.39, 0.37], SKIN.plain, 160);
      this.put('box', w.L / 2, y - 0.14, D - 0.04, b - a, 0.40, 0.05, c, SKIN.plain, 160); // the board along its edge
      return;
    }
    const depth = lace ? 1.5 : w.balcony === 5 ? 1.15 : w.balcony === 6 ? 0.95 : 1.25, chosen = lace ? CUT.filigree : w.balcony === 6 || (w.balcony === 2 && this.house(74) < (this.cc === 'VN' ? 0.9 : 0.55)) ? CUT.bars : pick(this.rails, s), kind = chosen === CUT.glass && f.skin === 16 ? CUT.bars : chosen; // (panes of glass before old brick are seen nowhere)
    const c: Rgb = lace ? pick([f.trim, [0.02, 0.04, 0.03], f.trim], this.house(61)) : kind === CUT.solid ? mix(f.wall, f.trim, this.house(61) < 0.5 ? 0 : 0.8) : kind === CUT.glass ? [0.5, 0.52, 0.53] : pick([IRON, STEEL, [0.45, 0.44, 0.42]], this.house(61));
    // (nobody hangs a tub of concrete on an old brick front over a shop; and where it stands out alone from one window, there are bars round it, and the door is seen)
    if (w.low === SHOPS && f.skin === 16 && !lace && NO_TUBS.has(this.cc)) return;
    // whole floors, or a stack of them up the front
    const runs: [number, number][] = [];
    if (w.balcony === 6) { // slabs along most of the front, or at one or two windows beside each other: the same on every floor, or nearly
      const long = s < 0.6, from = long ? (this.house(66) < 0.35 && n > 3 ? 1 : 0) : Math.floor(this.house(66) * n), to = long ? n - (this.house(67) < 0.35 && n > 3 ? 2 : 1) : Math.min(n - 1, from + (this.house(67) < 0.5 ? 1 : 0));
      for (let i = from; i <= to; i++) { if (covered(i)) continue; const l = runs[runs.length - 1]; if (l && l[1] === i - 1) l[1] = i; else runs.push([i, i]); }
    } else if (w.balcony === 3) for (let i = 0; i < n; i++) { if (covered(i)) continue; const l = runs[runs.length - 1]; if (l && l[1] === i - 1) l[1] = i; else runs.push([i, i]); }
    else { const every = w.balcony === 5 ? 2 : s < 0.35 || n < 3 ? 2 : 3, from = n < 3 ? 0 : this.house(66) < 0.5 ? 0 : 1; for (let i = from; i < n; i += every) if (!covered(i)) runs.push([i, i]); }
    // (one tree or lamp before a long front must not take the balconies off all of it: where the whole length has no room, by twos or one by one. Buenos Aires had
    // forty meters of wall whose windows, seen along the street, sink into it)
    const span = ([p, q]: [number, number]): boolean => this.free(Math.max(0.1, p * w.bw + 0.14), Math.min(w.L - 0.1, (q + 1) * w.bw - 0.14), depth);
    if (w.balcony === 3 && !lace) for (const r of runs.splice(0)) {
      if (r[1] - r[0] < 6 && span(r)) { runs.push(r); continue; }
      for (let i = r[0]; i <= r[1];) { const m = ([3, 2, 1].find((q) => i + q - 1 <= r[1] && span([i, i + q - 1])) ?? 0); if (m) runs.push([i, i + m - 1]); i += Math.max(1, m); }
    }
    for (const [i0, i1] of runs) {
      const a = Math.max(0.1, i0 * w.bw + 0.14), b = Math.min(w.L - 0.1, (i1 + 1) * w.bw - 0.14);
      if (b - a < 1 || !this.free(a, b, depth)) continue;
      for (let k = lace || w.balcony === 6 ? 0 : w.low === SHOPS || w.first - w.ground > 3 ? 0 : 1; k < (lace && w.floors > 2 ? 1 : w.floors); k++) { // (iron lace went up two floors, hardly ever more: a taller house has it over its shops)
        if (got[(k + 1) * n + i0] || got[(k + 1) * n + i1]) continue;
        if (i1 - i0 < 3 && Array.from({ length: i1 - i0 + 1 }, (_, i) => i0 + i).some((i) => !kept(w, i, k) || bricked(w, i, k))) continue; // (nobody could step out onto it: a balcony on a blank wall in Istanbul)
        if (w.balcony === 6 && this.house(70 + k) < 0.2) continue;
        // (nobody steps out through a wall: where this floor has no window behind it there is no balcony. Istanbul)
        if (!Array.from({ length: i1 - i0 + 1 }, (_, j) => i0 + j).some((i) => kept(w, i, k) && !bricked(w, i, k))) continue;
        const y = w.first + k * w.storey;
        mark(k, i0, i1, 1);
        if (w.balcony === 5) { this.loggia(a, b, y, depth, k, i0); continue; }
        this.balcony(a, b, y, depth, kind, c, kind === CUT.solid ? c : [0.42, 0.41, 0.38], 0.17, false);
        if (lace) {
          const m = Math.max(1, Math.round((b - a) / 2.3)), foot = k ? y - w.storey : this.level((a + b) / 2, depth);
          for (let i = 0; i <= m; i++) this.put('post', a + 0.05 + ((b - a - 0.1) * i) / m, foot, depth - 0.07, 0.055, y - 0.17 - foot, 0.055, c, SKIN.plain, 130);
          for (let i = 0; i < m; i++) this.cut(CUT.lace, a + ((b - a) * (i + 0.5)) / m, y - 0.72, depth - 0.06, (b - a) / m, 0.55, c, 140, { whole: true });
        } else this.lived(a, b, y, depth, k);
        // a blind drawn out over it
        if (!lace && this.r(100 + i0, k) < (SPLIT.has(this.cc) ? 0.16 : 0.03) && k < w.floors - 1) this.put('awning', (a + b) / 2, y + w.storey - 1.0, 0, b - a - 0.1, 0.75, depth + 0.15, pick([[0.03, 0.14, 0.07], [0.45, 0.28, 0.08], [0.50, 0.44, 0.34], [0.05, 0.10, 0.22]], this.house(67)), this.house(68) < 0.4 ? SKIN.stripes : SKIN.cloth, 250 / this.reach);
      }
    }
  }

  /** What people keep on a balcony, and hang out over it. */
  private lived(a: number, b: number, y: number, deep: number, k: number): void {
    const i = Math.round(a * 10);
    if (this.r(110 + i, k) < 0.22) this.pot(a + 0.3, y + 0.01, deep - 0.42);
    if (this.r(120 + i, k) < 0.14) this.put('box', b - 0.45, y, 0.05, 0.55, 0.8, 0.35, pick([[0.45, 0.43, 0.38], [0.06, 0.09, 0.14], [0.16, 0.09, 0.05]], this.r(121 + i, k)), SKIN.plain, 70);
    if (WASHING.has(this.cc) && this.r(130 + i, k) < (this.south ? 0.38 : 0.2)) this.washing(a + 0.1, b - 0.1, y + 1.0, deep + 0.16, i + k);
    else if (FLOWERS.has(this.cc) && this.r(140 + i, k) < 0.4) this.planter((a + b) / 2, y + 0.72, deep + 0.02, Math.min(1.6, b - a));
  }

  /** Naples, Bari and Palermo dry their linen over the street */
  private get south(): boolean { return this.cc === 'IT' && this.doc.anchor.lat < 41.6 && !!this.doc.old; }
  private washing(a: number, b: number, y: number, out: number, seed: number): void {
    const n = Math.min(7, Math.floor((b - a) / 0.55));
    if (n < 2) return;
    this.put('ledge', (a + b) / 2, y, out - 0.004, b - a, 0.008, 0.008, [0.4, 0.4, 0.38], SKIN.plain, 40);
    for (const e of [a, b]) this.put('ledge', e, y - 0.01, 0, 0.02, 0.02, out, STEEL, SKIN.iron, 40);
    for (let i = 0; i < n; i++) {
      const r = this.r(150 + seed, i), k = r < 0.36 ? CUT.towel : r < 0.72 ? CUT.shirt : r < 0.9 ? CUT.trousers : CUT.towel, wd = k === CUT.trousers ? 0.42 : k === CUT.shirt ? 0.58 : 0.4 + this.r(151 + seed, i) * 0.4, h = k === CUT.trousers ? 0.85 : k === CUT.shirt ? 0.62 : 0.55 + this.r(152 + seed, i) * 0.5;
      const c = pick([[0.62, 0.62, 0.60], [0.62, 0.62, 0.60], [0.08, 0.12, 0.25], [0.35, 0.05, 0.05], [0.45, 0.42, 0.33], [0.03, 0.03, 0.035], [0.22, 0.35, 0.42], [0.55, 0.30, 0.32]], this.r(153 + seed, i));
      this.cut(k, a + ((i + 0.5) * (b - a)) / n, y - h + 0.02, out, Math.min(wd, ((b - a) / n) * 1.02), h, c, 250 / this.reach, { // the brightest thing on such a wall, seen as far as the balcony itself
         whole: true, sway: true });
    }
  }

  /** A floor standing out from the wall with a rail round it. */
  private balcony(a: number, b: number, y: number, deep: number, k: number, rail: Rgb, slab: Rgb, thick: number, brackets: boolean): void {
    // (over a shop it is shallow and has no corbels: they came down over the letters of its board)
    if (this.w.low === SHOPS && y < this.w.first + 0.7) { deep = Math.min(deep, 0.6); brackets = false; }
    const u = (a + b) / 2, W = b - a, R = 250 / this.reach, h = k === CUT.turned ? 0.86 : 0.98, stone = k === CUT.turned, skin = stone ? SKIN.stone : k === CUT.solid ? SKIN.stucco : k === CUT.glass ? SKIN.iron : SKIN.iron;
    this.put('box', u, y - thick, 0, W, thick, deep, slab, SKIN.stone, R);
    if (brackets) {
      const n = Math.max(2, Math.round(W / 1.5));
      this.put('moulding', u, y - thick - 0.02, deep, W, 0.1, 0.05, slab, SKIN.stone, 60);
      for (let i = 0; i < n; i++) this.put('bracket', a + 0.18 + ((W - 0.36) * i) / Math.max(1, n - 1), y - thick - 0.42, 0, 0.14, 0.42, deep * 0.8, slab, SKIN.stone, 85);
    }
    if (k === CUT.solid) { // a parapet
      this.put('box', u, y, deep - 0.1, W, 0.95, 0.1, rail, SKIN.stucco, R);
      for (const v of [a + 0.05, b - 0.05]) this.put('box', v, y, 0, 0.1, 0.95, deep - 0.1, rail, SKIN.stucco, R);
      this.put('box', u, y + 0.95, deep - 0.13, W + 0.03, 0.05, 0.16, slab, SKIN.stone, 90);
      return;
    }
    this.cut(k, u, y + 0.02, deep - 0.05, W - 0.06, h, rail, R);
    for (const v of [a + 0.04, b - 0.04]) this.cut(k, v, y + 0.02, deep / 2 - 0.03, deep - 0.05, h, rail, R, { side: true });
    const t = stone ? 0.13 : 0.045;
    this.put('box', u, y + h, deep - 0.05 - t / 2, W, stone ? 0.09 : 0.035, t, rail, skin, 110);
    for (const v of [a + 0.04, b - 0.04]) {
      this.put('ledge', v, y + h, 0, t, stone ? 0.09 : 0.035, deep - 0.05, rail, skin, 90);
      this.put('ledge', v, y, deep - 0.05 - t / 2, t, h, t, rail, skin, 80);
    }
  }

  /** A box of concrete on a panel house, open, or glazed in by whoever lives there. */
  private loggia(a: number, b: number, y: number, deep: number, k: number, i: number): void {
    const { w } = this, u = (a + b) / 2, W = b - a, c = mix(w.f.wall, w.f.trim, this.house(70)), own = this.r(160 + i, k), h = w.storey - 0.17;
    this.put('box', u, y - 0.17, 0, W, 0.17, deep, dim(c, 0.95), SKIN.stone, 150);
    if (own < 0.5) this.put('box', u, y, 0.02, W - 0.04, h, deep - 0.05, pick([[0.55, 0.54, 0.50], [0.32, 0.20, 0.10], [0.20, 0.34, 0.36], [0.58, 0.55, 0.45]], this.r(170 + i, k)), SKIN.gallery, 150);
    else {
      this.put('box', u, y, deep - 0.09, W, 0.98, 0.09, own < 0.75 ? c : pick([[0.16, 0.24, 0.26], [0.36, 0.30, 0.18], c], this.r(171 + i, k)), SKIN.stucco, 150);
      for (const v of [a + 0.05, b - 0.05]) this.put('box', v, y, 0, 0.09, h, deep - 0.05, c, SKIN.stucco, 150);
      this.lived(a + 0.1, b - 0.1, y, deep, k);
    }
  }

  /** Timber in the old towns of the Andes: a short balcony to a window or two, painted blue, green or brown, on corbels, with turned balusters, and over some a little roof on posts. */
  private corbelled(mark: (k: number, c0: number, c1: number, v: number) => void): void {
    const { w } = this, f = w.f, deep = 0.72, R = 250 / this.reach, paint = f.accent, pair = this.house(81) < 0.4 && w.bays > 3 ? 2 : 1, roofed = this.house(84) < 0.45, y = w.first + 0.02, H = Math.min(2.35, w.storey - 0.25);
    for (let c = this.house(83) < 0.5 ? 0 : 1; c + pair <= w.bays; c += pair + 1) {
      const u = (c + pair / 2) * w.bw, W = Math.min(pair * w.bw - 0.3, pair * 1.9), a = u - W / 2, b = u + W / 2;
      if (W < 1.1 || a < 0.1 || b > w.L - 0.1 || !this.free(a, b, deep)) continue;
      mark(0, c, c + pair - 1, 1);
      this.put('box', u, y - 0.07, 0, W, 0.07, deep, dim(paint, 0.8), SKIN.timber, R);
      this.put('box', u, y - 0.17, deep - 0.05, W, 0.13, 0.055, paint, SKIN.timber, R);
      const n = Math.max(2, Math.round(W / 0.8));
      for (let i = 0; i <= n; i++) this.put('bracket', a + 0.08 + ((W - 0.16) * i) / n, y - 0.41, 0, 0.12, 0.34, deep * 0.78, dim(paint, 0.75), SKIN.timber, 90); // (carved and slim: square blocks under it looked as if it hung on boxes. Quito)
      // (somebody steps out on it: under each window behind it the wall is a door's lower half)
      if (f.sill > 0.12) for (let i = 0; i < pair; i++) { const v = (c + i + 0.5) * w.bw, ww = Math.min(f.ww, w.bw - 0.3); this.put('box', v, y, 0, ww, f.sill, 0.03, f.sash as Rgb, SKIN.timber, R); this.put('box', v, y + 0.08, 0.028, ww * 0.74, Math.max(0.1, f.sill - 0.18), 0.012, dim(f.sash as Rgb, 0.7), SKIN.timber, 60); }
      this.cut(CUT.spindles, u, y + 0.03, deep - 0.09, W - 0.1, 0.93, paint, R);
      for (const v of [a + 0.05, b - 0.05]) { this.cut(CUT.spindles, v, y + 0.03, deep / 2 - 0.04, deep - 0.08, 0.93, paint, R, { side: true }); this.put('ledge', v, y + 0.95, 0, 0.08, 0.055, deep - 0.06, paint, SKIN.timber, 90); this.put('post', v, y, deep - 0.09, 0.08, roofed ? H : 1.02, 0.08, paint, SKIN.timber, R); }
      this.put('box', u, y + 0.95, deep - 0.135, W, 0.055, 0.09, paint, SKIN.timber, 110);
      if (roofed) { this.put('box', u, y + H - 0.12, deep - 0.15, W, 0.12, 0.1, paint, SKIN.timber, R); this.put('box', u, y + H, 0, W + 0.3, 0.05, deep + 0.22, mix(f.roof, paint, 0.2), SKIN.timber, R, { pitch: 0.18 }); }
      this.lived(a + 0.12, b - 0.12, y, deep, 0);
    }
  }

  /** Timber: carved and glazed galleries in the Caucasus, boarded balconies hung with flowers in the Alps. */
  private gallery(mark: (k: number, c0: number, c1: number, v: number) => void): void {
    const { w } = this, f = w.f, n = w.bays, east = LACE.has(this.cc), s = this.house(80), deep = east ? 1.35 : 1.15, front = w.face === FRONT, R = 250 / this.reach; // (an Alpine village seen from its lookout has its balconies too)
    if (w.floors < 1) return;
    if (ANDES.has(this.cc)) { this.corbelled(mark); return; }
    // all along the front, or the middle of it
    const part = w.L > 13 || (this.house(81) < 0.35 && n > 3), long = part ? Math.max(2, Math.round(n * 0.55)) : n, c0 = part ? Math.floor((n - long) / 2) : 0, a = Math.max(0.12, c0 * w.bw + 0.1), b = Math.min(w.L - 0.12, (c0 + long) * w.bw - 0.1);
    if (b - a < 1.8 || !this.free(a, b, deep)) return;
    const paint: Rgb = east ? pick([f.accent, f.accent, [0.42, 0.38, 0.28], [0.13, 0.27, 0.26], [0.17, 0.085, 0.04], [0.09, 0.17, 0.11]], this.house(82)) : mix(f.trim, [0.12, 0.065, 0.03], 0.35);
    const rail = east ? pick([CUT.spindles, CUT.spindles, CUT.cross, CUT.boards], this.house(83)) : pick([CUT.boards, CUT.boards, CUT.cross], this.house(83));
    const floors: number[] = [];
    for (let k = 0; k < w.floors; k++) if (w.floors <= 2 || (this.house(84) < 0.5 ? k < w.floors : k > 0 && k <= 2)) floors.push(k);
    if (w.low === SHOPS && floors[0] === 0 && floors.length > 1) floors.shift(); // the shop's sign is there
    const m = Math.max(1, Math.round((b - a) / 2.05)), post = (i: number): number => a + 0.07 + ((b - a - 0.14) * i) / m, u = (a + b) / 2, W = b - a;
    for (const k of floors) {
      const y = w.first + k * w.storey + (east ? 0.03 : 0.0), above = floors.includes(k + 1), H = w.storey - (above ? 0.2 : k === w.floors - 1 ? 0.12 : 0.1), glazed = east && (s < 0.2 || (s < 0.45 && k === floors[floors.length - 1]));
      mark(k, c0, c0 + long - 1, 1);
      // boards on joists, whose ends show, held up by struts
      this.put('box', u, y - 0.06, 0, W, 0.06, deep, dim(paint, 0.8), SKIN.timber, R);
      this.put('box', u, y - 0.2, deep - 0.05, W, 0.16, 0.055, paint, SKIN.timber, R);
      for (let i = 0; i <= m * 2; i++) this.put('ledge', a + 0.07 + ((W - 0.14) * i) / (m * 2), y - 0.2, 0, 0.1, 0.14, deep - 0.05, dim(paint, 0.7), SKIN.timber, 90);
      // struts stand between the windows, whatever the posts over them do
      if (!floors.includes(k - 1) && !(k === 0 && w.low === SHOPS)) for (let i = c0; i <= c0 + long; i++) {
        const v = Math.max(a + 0.07, Math.min(b - 0.07, i * w.bw));
        this.put('ledge', v, y - 0.2 - 0.85, 0.02, 0.1, Math.hypot(0.85, deep * 0.8), 0.1, paint, SKIN.timber, 110, { pitch: Math.atan2(deep * 0.8, 0.85) });
        this.put('ledge', v, y - 1.12, 0, 0.12, 0.95, 0.08, paint, SKIN.timber, 90);
      }
      if (glazed) this.put('box', u, y - 0.03, 0.02, W + 0.02, H + 0.03, deep - 0.005, paint, SKIN.gallery, R);
      else {
        this.cut(rail, u, y + 0.03, deep - 0.09, W - 0.1, 0.93, paint, R);
        for (const v of [a + 0.06, b - 0.06]) this.cut(rail, v, y + 0.03, deep / 2 - 0.04, deep - 0.08, 0.93, paint, R, { side: true });
        this.put('box', u, y + 0.95, deep - 0.135, W, 0.055, 0.09, paint, SKIN.timber, 110);
        for (const v of [a + 0.06, b - 0.06]) this.put('ledge', v, y + 0.95, 0, 0.08, 0.055, deep - 0.06, paint, SKIN.timber, 90);
        for (let i = 0; i <= m; i++) this.put('post', post(i), y, deep - 0.09, east ? 0.075 : 0.07, H, east ? 0.075 : 0.07, paint, SKIN.timber, R);
        this.put('box', u, y + H - 0.16, deep - 0.15, W, 0.16, 0.12, paint, SKIN.timber, R);
        if (east && this.house(85) < 0.8) {
          for (let i = 0; i < m; i++) this.cut(CUT.lace, (post(i) + post(i + 1)) / 2, y + H - 0.98, deep - 0.09, post(i + 1) - post(i) - 0.04, 0.86, paint, R, { whole: true });
          for (const v of [a + 0.07, b - 0.07]) this.cut(CUT.lace, v, y + H - 0.98, deep / 2 - 0.04, deep - 0.1, 0.86, paint, R, { whole: true, side: true });
        }
        if (!east && front) for (let i = 0; i < m; i++) if (this.r(180, i + k * 9) < 0.8) this.planter((post(i) + post(i + 1)) / 2, y + 0.66, deep - 0.04, Math.min(1.7, W / m - 0.15));
        this.lived(a + 0.15, b - 0.15, y, deep, k);
      }
      if (!above) { // a tin roof of its own, or the boards of the one over it
        const lean = 0.2, d = deep + 0.32;
        this.put('box', u, y + H, 0, W + 0.3, 0.045, d, k === w.floors - 1 && !f.flat ? dim(f.trim, 0.6) : mix(f.roof, STEEL, 0.4), k === w.floors - 1 && !f.flat ? SKIN.timber : SKIN.iron, R, { pitch: lean * 0.55 });
      }
    }
  }

  // ------------------------------------------------------------------------------------------------------------- shops

  private shops(): void {
    const { w } = this, f = w.f, many = w.units, W = w.L / many, zone = Math.min(w.first - w.ground, SHOP_HIGH), over = w.ground + zone, first = this.doc.buildings!.shop_row, list = this.doc.buildings!.shops;
    if (zone < 2.2) return;
    const lip0 = over < w.first - 0.01 ? 0.09 : w.floors >= 2 && f.band >= 0.7 && f.band < 2 ? 0.24 : w.mask ? 0.32 : 0.09, lip = w.balcony && w.floors > 0 && over > w.first - 0.4 ? Math.max(lip0, 0.42) : lip0 /* (what stands out over a board keeps clear of its letters: Brussels) */, aloft = Math.round(w.door) === -2 /* (over a covered walk) */, y0 = aloft ? w.first - 0.26 : over - 0.95 + 0.09, y1 = aloft ? y0 + 0.36 : over - lip;
    const taken = this.upstairs(w.shop - first, many), roof = ROOFED.has(this.cc) || (this.desert && this.house(86) < 0.6) ? this.canopy(y0) : null;
    for (let i = 0; i < many; i++) {
      const row = (w.shop + i) * 16, shop = w.shop + i - first, it = list[shop];
      if (!it) continue;
      if (it.t === 'home') { this.home(i, W, zone); continue; }
      const hue: Rgb = [this.rows[row], this.rows[row + 1], this.rows[row + 2]], kind = Math.floor(this.rows[row + 3] + 0.1), u = (i + 0.5) * W, r = (k: number): number => lot(shop, k, 11), dark = light(hue) < 0.2;
      const made0 = pick(MADE_OF[kind] ?? [0], r(1)), era = this.doc.era ?? 2026, how = SHEETS.has(this.cc) && era >= 1985 && r(17) < 0.6 ? SIGN.lit : made0 === SIGN.raised && era < 2000 && r(17) < 0.75 ? SIGN.painted : made0, wide = W - 0.34, tall = y1 - y0, lamps = it.n && NECKS.has(this.cc) && (how === SIGN.painted || how === SIGN.raised) && r(2) < (how === SIGN.raised ? 0.12 : /US|CA/.test(this.cc) ? 0.4 : 0.15);
      let back: Rgb = hue, ink: Rgb = dark ? pick([[0.80, 0.76, 0.66], [0.85, 0.85, 0.83], [0.62, 0.42, 0.13], [0.80, 0.70, 0.45]], r(3)) : pick([[0.03, 0.03, 0.035], [0.04, 0.06, 0.13], [0.34, 0.03, 0.02], [0.05, 0.03, 0.02]], r(3));
      if (how === SIGN.lit) { back = r(4) < 0.5 ? [0.78, 0.77, 0.73] : light(hue) < 0.03 ? pick([[0.42, 0.02, 0.02], [0.02, 0.14, 0.36], [0.02, 0.25, 0.10], [0.62, 0.36, 0.02]], r(5)) : dim(hue, 1.3); ink = light(back) > 0.4 ? pick([[0.34, 0.012, 0.012], [0.012, 0.03, 0.15], [0.015, 0.015, 0.015], [0.01, 0.09, 0.03]], r(3)) : [0.85, 0.85, 0.82]; }
      if (how === SIGN.neon) { back = dim(hue, 0.35); ink = pick([[0.95, 0.10, 0.06], [0.95, 0.12, 0.40], [0.10, 0.60, 0.95], [0.98, 0.55, 0.18]], r(3)); }
      const worn = dress(it.n); if (worn && how !== SIGN.neon) { back = hue; ink = linear(worn.letters); }
      const depth = how === SIGN.lit && !this.doc.old ? 0.17 : 0.07;
      // a shop as wide as two or three has one board from end to end, not its name over every window
      const again = i > 0 && !!it.n && list[shop - 1]?.n === it.n;
      let along = 1;
      while (it.n && i + along < many && list[shop + along]?.n === it.n) along++;
      if (it.n && !again) {
        // (in an old center a board is no higher than 60 cm and ends soon after its name: right over the eye a longer one is a black plank with no word on it)
        const old = !!this.doc.old, high = old ? Math.min(tall, 0.45) : tall, size = Math.min(high * 0.94, 0.72), pipe = this.drain(), from = u - wide / 2, to = from + wide + (along - 1) * W, a = pipe !== null && pipe < w.L / 2 ? Math.max(from, pipe + 0.14) : from, b = pipe !== null && pipe > w.L / 2 ? Math.min(to, pipe - 0.14) : to, mid = (a + b) / 2, whole = b - a, long = old ? Math.min(whole, Math.max(1.3, spread(shown(it.n)) * size * 1.4)) : whole;
        // (and none is over the head of whoever arrives: its word would stand outside the picture)
        if (old && this.lens(mid, 1.6 + long / 2)) continue;
        // (nothing hangs across an arch: the name is on the wall over it, or, where balconies are, only on the board that stands out from a pier)
        if (aloft && w.balcony) continue;
        this.put('board', mid, y0 + (tall - high) / 2, 0, Math.max(1, long), high, depth, [pack(back), pack(ink), how], 0, 150, { code: size, extra: shop });
        // at its ends, in smaller letters, what else it has to say, where the name leaves room for it
        const free = (long - Math.min(long, shown(it.n).length * Math.min(tall * 0.94, 0.72) * 0.62)) / 2 - 0.5;
        if (free > 1.3 && how !== SIGN.neon) (this.small.get(shop) ?? []).slice(0, 2).forEach((id, j) => {
          const panel = Math.min(free, 1.9), high = Math.min(tall * 0.42, 0.34);
          this.put('board', mid + (j ? 1 : -1) * (long / 2 - 0.22 - panel / 2), y0 + (tall - high) / 2, 0, panel, high, depth + 0.004, [pack(back), pack(ink), how === SIGN.lit ? SIGN.lit : SIGN.raised], 0, 60, { code: high * 0.72, extra: id });
        });
        // the edge of the roof over the pavement says it again, for those across the street
        if (roof) this.put('board', mid, roof.y + 0.02, roof.out, Math.max(1, long + 0.2), roof.high - 0.04, 0.03, [pack(back), pack(ink), SIGN.painted], 0, 130, { code: roof.high * 0.86, extra: shop });
        if (lamps && !w.balcony && !roof) for (let j = 0, m = Math.max(2, Math.round(long / 1.7)); j < m; j++) {
          const v = mid + ((j + 0.5) / m - 0.5) * long;
          if (Math.abs(Math.abs(v - u) - (W / 2 - 0.16)) < 0.6) continue; // (there a board may hang out over the pavement)
          this.put('swanNeck', v, y1 - 0.02, 0.02, 1, 1, 1, r(6) < 0.7 ? IRON : [0.02, 0.05, 0.035], SKIN.iron, 60);
          this.put('pool', v, y0 - 0.35, depth + 0.05, (long / m) * 1.5, tall + 0.6, 1, back, 0, 110, { extra: 1 });
        }
      }
      // the top of an old shopfront is a cornice of its own
      if (it.n && !aloft && lip < 0.2 && (r(7) < 0.7 || over < w.first)) this.put('moulding', u, y1 - 0.03, 0, W - 0.04, 0.12, 0.2, dim(hue, 0.9), SKIN.plain, 110);
      const g = this.level(u, 1.3), under = over - 0.98 - g, awn = ([0.42, 0.5, 0.16, 0.45, 0.14, 0.2, 0.1, 0.28, 0.12][kind] ?? 0.2) * (this.square(u) ? 0.05 : 1);
      if (!roof && !aloft && r(8) < awn && under > 2.68 && it.t !== 'home' && !/museum|gallery|church|hotel|bank/i.test(`${it.n ?? ''} ${it.t ?? ''}`) && this.free(u - W / 2 + 0.3, u + W / 2 - 0.3, 1.2) && !this.lens(u, W / 2 + 4.5)) {
        // (cloth on a frame with cheeks belongs to America and the far East; elsewhere it is rolled out on arms, flatter and farther, and is open at the sides)
        const cheeks = CHEEKED.has(this.cc) !== r(13) < 0.12, drop = Math.min(0.85, under - 2.16) /* (a flatter one is a sliver to whoever stands on the pavement) */, c: Rgb = light(hue) < 0.02 ? pick([hue, [0.03, 0.10, 0.06], [0.22, 0.02, 0.02], [0.02, 0.05, 0.14]], r(9)) : hue;
        const old = !!this.doc.old, reach = (cheeks ? 0.95 : 1.05) * (old ? 0.75 : 1) + r(10) * (old ? 0.2 : 0.4), long = old ? Math.min(W - 0.9, 3.6) : W - 0.5;
        // (in the board's own color its stripes were loose white squares under the board: Krakow)
        const cloth = r(11) < 0.35 ? pick<Rgb>([[0.30, 0.025, 0.02], [0.03, 0.13, 0.07], [0.03, 0.07, 0.20], [0.48, 0.30, 0.05]].filter((q) => Math.abs(light(q as Rgb) - light(back)) + Math.abs(q[0] - back[0]) > 0.08) as Rgb[], r(9)) : c;
        this.put(cheeks ? 'awning' : 'blind', u, y0 - 0.12 - drop, 0.02, long, drop, reach, cloth, r(11) < 0.35 ? SKIN.stripes : SKIN.cloth, 150);
        // (from under it nobody can read the board above, so most have the name along the front edge too)
        if (it.n && W > 2.2 && r(17) < 0.75) this.put('board', u, y0 - 0.115 - drop, 0.02 + reach, long - 0.04, 0.19, 0.008, [pack(cloth), pack(light(cloth) > 0.22 ? [0.03, 0.03, 0.035] : [0.82, 0.79, 0.7]), SIGN.painted], 0, 60, { code: 0.15, extra: shop });
      }
      if (!it.n) continue;
      // a board that stands out over the pavement, for whoever comes along it
      const letters = shown(it.n).length, pile = TOWERS.has(this.cc) && w.floors > 0 && w.escape < 0 && !w.mask ? stacked(it.n).length : 0;
      if (pile && r(12) < 0.8 && W > 1.9 && !this.hung.has(`${w.b}/${it.n}`)) {
        this.hung.set(`${w.b}/${it.n}`, `${w.x0},${w.z0},${u}`);
        const v = u + (r(13) < 0.5 ? -1 : 1) * (W / 2 - 0.16);
        if (Math.abs(v - taken) > 0.7) this.tower(shop, v, pile, r);
      } else if (r(12) < (this.doc.flowers && this.doc.old ? 0.72 : this.doc.old && LETTERED.has(this.cc) ? 0.14 /* (the name on the wall, or a small sign, hardly both) */ : this.square(u) || w.escape >= 0 ? 0.08 : JUT.has(this.cc) ? (w.balcony ? 0.4 : 0.62) : w.balcony ? 0.08 : 0.3) && W > 2.4 && letters < 22 && [undefined, `${w.x0},${w.z0},${u}`].includes(this.hung.get(`${w.b}/${it.n}`))) {
        this.hung.set(`${w.b}/${it.n}`, `${w.x0},${w.z0},${u}`); // (one to a shop: round the corner its name stands over the window already)
        // (at the end of its board, not before the name on it; and letters are only stood on their heads where that can still be read, and where there are enough of them)
        // (nor beside a house that stands farther out, which hides half of it)
        const ends = [u - W / 2 + 0.16, u + (again ? 0.5 : along - 0.5) * W - 0.16], far = [0.6, 1.2, 2, 3, 4.2], hid = ends.map((q, j) => { const at = far.findIndex((d) => [0.6, 1.3].some((o) => this.solid(...this.at(q + (j ? d : -d), o)))); return at < 0 ? 9 : far[at]; }), v = ends[hid[0] === hid[1] ? (r(13) < 0.5 ? 0 : 1) : hid[0] < hid[1] ? 1 : 0], wrought = !!this.doc.flowers && !!this.doc.old && !roof, tallOne = !wrought && !roof && letters > 3 && /^[\u0000-\u052f\s\d.,'’&·-]+$/.test(shown(it.n)) && (kind === 8 || kind === 2 || kind === 0) && r(14) < (letters > 13 ? 0.8 : 0.45) && w.floors > 0 && zone > 3, made = how === SIGN.painted || how === SIGN.halo ? SIGN.raised : how;
        if (Math.max(...hid) > 1.2 && this.free(v - 0.1, v + 0.1, 1.05) && !(w.escape >= 0 && tallOne)) {
          const sy = tallOne ? Math.min(3.1, w.storey * 0.92) : letters > 11 ? 0.42 : 0.5 + r(15) * 0.2, sx = tallOne ? 0.55 : (letters > 11 ? 1.05 : 0.8) + r(16) * 0.15, y_ = tallOne ? w.first + 0.25 : roof ? roof.y - sy - 0.12 : Math.max(this.level(v, 0.7) + 2.45, w.first + (r(18) < 0.8 && w.escape < 0 && !w.mask && !w.balcony && w.floors > 0 ? 0.3 : -1.15));
          // (under floors that stand out it hangs clear of their beam and of the board's own cornice: half of a name stuck in the timber. Troyes)
          const out = this.doc.old && !w.floors ? 0.36 : 0, y = out ? Math.max(this.level(v, 0.7) + 2.2, Math.min(y_, w.first - 0.42 - sy)) : y_;
          if (y + sy < w.first + w.floors * w.storey + 0.5 && !(w.mask && tallOne) && !(roof && y < this.level(v, 0.7) + 2.2) && !this.screened(v, y, sy, sx)) {
            if (wrought) { // a small painted board on two links under an arm of wrought iron, with its scrolls over it
              const long = sx + 0.26, arm = y + sy + 0.09;
              this.across('board', v, y, 0.2 + sx / 2, sx, sy, 0.035, [pack(back), pack(ink), SIGN.painted + SIGN.blade], 0, 130, { code: Math.min(sy * 0.8, 0.36), extra: shop });
              this.across('ledge', v, arm, long / 2, long, 0.035, 0.035, IRON, SKIN.iron, 110);
              this.put('ledge', v, arm - 0.5, 0, 0.05, 0.98, 0.03, IRON, SKIN.iron, 90);
              for (const o of [0.28, sx + 0.12]) this.across('ledge', v, arm - 0.1, o, 0.015, 0.11, 0.015, IRON, SKIN.iron, 45);
              this.cut(CUT.scroll, v, arm + 0.03, long * 0.42, long * 0.8, 0.4, IRON, 70, { side: true, whole: true });
              this.across('ledge', v, arm - 0.44, long * 0.24, long * 0.46, 0.025, 0.025, IRON, SKIN.iron, 60, { shear: 0.9 });
              this.across('box', v, arm - 0.02, long + 0.02, 0.075, 0.075, 0.075, [0.55, 0.36, 0.08], SKIN.plain, 60);
              continue;
            }
            this.across('board', v, y, 0.16 + out + sx / 2, sx, sy, 0.13, [pack(back), pack(ink), made + SIGN.blade + (tallOne ? SIGN.upright : 0)], 0, 130, { code: tallOne ? 0.5 : Math.min(sy * 0.8, 0.42), extra: shop });
            for (const e of tallOne ? [0.12, 0.88] : [1.02]) this.put('ledge', v, y + sy * e, 0, 0.035, 0.035, tallOne ? 0.18 : sx + 0.2 + out, IRON, SKIN.iron, 80);
          }
        }
      }
      if (kind < 2 && r(17) < 0.35 && lot(SHUT + i, 0, w.row) < 1 - this.down) for (const e of [-1, 1]) {
        const v = u + e * (W / 2 - 0.42), y = this.level(v, 0.35) - 0.03;
        this.put('box', v, y, 0.1, 0.42, 0.5, 0.42, [0.06, 0.06, 0.065], SKIN.plain, 60);
        this.put('leaves', v, y + 0.26, 0.06, 0.55, 0.9, 0.5, [0.04, 0.085, 0.025], 0, 60, { extra: pack([0.05, 0.10, 0.03]) });
      }
    }
  }

  /** The door or gate of the house itself between the shops of an old street, and the window beside it: both in relief, in stone or a shade that stands off from the wall, with the small things that gather round a door. */
  private home(i: number, W: number, zone: number): void {
    const { w } = this, f = w.f, { at, half, high, gate, pane, boarded } = atHome(i, w.row, W, zone), g = w.ground, base = i * W, r = (k: number): number => this.r(230 + k, i), plain = f.skin === 18;
    // (a frame of the wall's own white is no frame: gray stone, or the color its woodwork has)
    const near = Math.abs(light(f.trim as Rgb) - light(f.wall as Rgb)) < 0.1, stone: Rgb = near && plain ? (this.house(71) < 0.6 ? mix([0.30, 0.275, 0.24], f.wall as Rgb, this.house(72) * 0.35) : dim(f.wall as Rgb, 0.62)) : f.trim, skin = plain && this.house(71) >= 0.6 ? SKIN.plain : SKIN.stone, u = base + at;
    const rim = 0.19, up = gate ? high - 0.44 : high;
    if (u - half - rim > 0.02 && u + half + rim < w.L - 0.02) {
      for (const e of [-1, 1]) { this.put('ledge', u + e * (half + rim / 2), g - 0.3, 0, rim, up + 0.3 + (gate ? 0.06 : 0), 0.06, stone, skin, 110); if (gate) this.put('box', u + e * (half + rim / 2), g - 0.1, 0, rim + 0.06, 0.62, 0.11, stone, skin, 80); }
      if (gate) for (let q = 0, n = 6; q < n; q++) { // the head of a gate is a shallow bow, laid stone by stone
        const x0 = -half - rim * 0.5 + ((2 * half + rim) * q) / n, x1 = x0 + (2 * half + rim) / n, y = (x: number): number => g + high - Math.min(1, Math.abs(x) / half) ** 2 * half * half * 0.42;
        this.put('ledge', u + (x0 + x1) / 2, (y(x0) + y(x1)) / 2, 0, x1 - x0 + 0.012, 0.21, 0.065, stone, skin, 110, { shear: (y(x1) - y(x0)) / (x1 - x0) });
      } else { this.put('ledge', u, g + high, 0, 2 * half + 2 * rim, 0.2, 0.062, stone, skin, 110); if (this.house(73) < 0.5) this.put('ledge', u, g + high + 0.2, 0, 2 * half + 2 * rim + 0.14, 0.06, 0.13, stone, skin, 90); }
    }
    this.put('box', u, Math.min(g, this.level(u, 0.2) + 0.1) - 0.3, 0, 2 * half + 0.3, 0.33, 0.16, [0.24, 0.23, 0.21], SKIN.stone, 70); // its step
    if (pane !== null) {
      const v = base + pane;
      for (const e of [-1, 1]) this.put('ledge', v + e * 0.53, g + 1.0, 0, 0.13, 1.38, 0.045, stone, skin, 100);
      this.put('ledge', v, g + 2.33, 0, 1.19, 0.16, 0.05, stone, skin, 100);
      this.put('ledge', v, g + 0.93, 0, 1.3, 0.09, 0.13, stone, skin, 100);
      if (!boarded) this.cut(r(1) < 0.65 ? CUT.bars : CUT.scroll, v, g + 1.02, this.house(38) < 0.5 ? 0.17 : 0.06, 1.0, 1.32, pick([IRON, IRON, [0.02, 0.035, 0.03], mix(f.sash as Rgb, IRON, 0.4)], this.house(39)), 120);
      if (r(2) < 0.3) this.planter(v, g + 1.0, 0.16, 0.8);
    }
    // the number of the house, a bell, a lamp, a meter with its pipe, and the wire that feeds them all
    const side = pane === null ? 1 : Math.sign(pane - at) || 1, beside = pane === null || Math.abs(pane - at) > half + 1.15, x = u + side * (half + 0.42);
    // (none where the window is so near that they would hang before its bars)
    if (beside) this.put('ledge', x, g + 1.95, 0, 0.2, 0.15, 0.012, pick([[0.02, 0.07, 0.24], [0.62, 0.60, 0.55], [0.03, 0.12, 0.07]] as Rgb[], this.house(74)), SKIN.plain, 40);
    if (beside) this.put('ledge', x, g + 1.99, 0.012, 0.1, 0.07, 0.003, light(f.wall as Rgb) > 0 && this.house(74) >= 0.33 && this.house(74) < 0.67 ? [0.04, 0.04, 0.05] : [0.75, 0.74, 0.7], SKIN.plain, 26);
    if (beside) this.put('ledge', x, g + 1.35, 0, 0.07, 0.12, 0.02, [0.42, 0.40, 0.36], SKIN.plain, 24);
    if (gate && r(3) < 0.6) { const v = u - side * (half + 0.45); if (v > base + 0.12 && v < base + W - 0.12) this.put('lantern', v, g + 2.1, 0, 1, 1, 1, IRON, SKIN.iron, 60); }
    const m = pane === null ? base + W - 0.3 : pane < at ? base + 0.26 : base + W - 0.26;
    if (r(4) < 0.55 && Math.abs(m - (pane === null ? u : base + pane)) > 0.85 && this.drain() === null) {
      const y = g + 1.1 + r(5) * 0.35, tin: Rgb = pick([[0.36, 0.37, 0.36], [0.52, 0.52, 0.49], [0.25, 0.27, 0.27]] as Rgb[], r(6));
      this.put('box', m, y, 0, 0.3, 0.4, 0.12, tin, SKIN.plain, 45); this.put('ledge', m, y + 0.035, 0.12, 0.25, 0.33, 0.006, dim(tin, 1.12), SKIN.plain, 30); this.put('ledge', m, y + 0.2, 0.126, 0.13, 0.1, 0.004, [0.03, 0.035, 0.04], SKIN.plain, 25);
      this.put('pole', m, y + 0.4, 0.02, 0.018, Math.max(0.3, w.first - 0.16 - y - 0.4), 0.018, dim(f.wall as Rgb, 0.7), SKIN.plain, 40);
    }
    if (SPLIT.has(this.cc) && this.house(75) < 0.6) for (let q = 0, n = Math.max(2, Math.round(W / 1.4)); q < n; q++) { const run = W / n, sag = 0.02 + 0.03 * r(7), way = q & 1 ? 1 : -1; this.put('ledge', base + (q + 0.5) * run, w.first - 0.2 - sag / 2, 0.012, run, 0.016, 0.016, mix([0.04, 0.04, 0.04], f.wall as Rgb, 0.25), SKIN.plain, 45, { shear: (way * sag) / run }); }
  }

  /** A shop's tall board in East Asia: a lit box that stands out from the wall over the pavement, from the first floor up as far as its name goes. */
  private tower(shop: number, u: number, letters: number, r: (k: number) => number): void {
    const { w } = this, sx = 0.62 + r(16) * 0.3, y = w.first + 0.2 + r(15) * 0.5, room = w.first + w.floors * w.storey - 0.3 - y, sy = Math.min(room, letters * sx * 0.86 + 0.35, 7.5);
    if (sy < 1.6 || !this.free(u - 0.1, u + 0.1, sx + (w.balcony ? 1.4 : 0.3))) return;
    const [back, ink] = pick(BOXES, r(19)), out = w.balcony ? 1.3 : 0.2;
    if (this.screened(u, y, sy, sx + out)) return;
    this.across('board', u, y, out + sx / 2, sx, sy, 0.22, [pack(back), pack(ink), SIGN.lit + SIGN.blade + SIGN.upright], 0, 170, { code: sx * 1.12, extra: shop + STACKED });
    for (let k = 0, m = Math.max(2, Math.round(sy / 1.6)); k < m; k++) this.put('ledge', u, y + sy * (0.08 + (0.84 * k) / (m - 1)), 0, 0.05, 0.05, out + 0.04, IRON, SKIN.iron, 70);
  }

  /** An Australian shopping street's roof over the pavement: flat, a hand and a half thick, held by rods from the wall, as deep as the pavement lets it. `top` is
   *  where the boards over the windows begin. */
  private canopy(top: number): { y: number; out: number; high: number } | null {
    const { w } = this, high = 0.3 + this.house(87) * 0.12, L = w.L, foot = Math.max(this.level(0.2, 1.2), this.level(L / 2, 1.2), this.level(L - 0.2, 1.2));
    if (L < 3 || w.balcony || this.house(88) > 0.9) return null;
    const y = Math.max(top - high - 0.03, foot + 2.55), road = (d: number): boolean => [0.1, 0.5, 0.9].some((q) => { const [x, z] = this.at(L * q, d); return this.ground.classAt(x, z) === ASPHALT; });
    if (y > top + 0.75) return null;
    const out = [3.2, 2.8, 2.4, 2, 1.6].find((d) => !road(d * 0.5) && !road(d + 0.45) && this.free(0.4, L - 0.4, d + 0.1));
    if (!out) return null;
    const paint = pick<Rgb>([[0.62, 0.61, 0.57], [0.50, 0.46, 0.38], [0.10, 0.12, 0.13], [0.05, 0.10, 0.08], [0.24, 0.05, 0.04]], this.house(89));
    this.put('box', L / 2, y, 0, L - 0.02, high, out, paint, SKIN.plain, 210);
    this.put('box', L / 2, y - 0.012, 0.05, L - 0.12, 0.02, out - 0.12, [0.60, 0.60, 0.58], SKIN.slats, 90); // (its ceiling, of painted boards)
    const rise = Math.min(1.5, w.first + w.floors * w.storey - y - high + 0.5);
    if (rise > 0.7) for (let i = 0, m = Math.max(2, Math.round(L / 3.4)); i < m; i++) this.put('box', ((i + 0.5) / m) * L, y + high + rise, 0.02, 0.03, 0.03, Math.hypot(rise, out - 0.35), IRON, SKIN.iron, 60, { pitch: Math.atan2(rise, out - 0.35) });
    return { y, out, high };
  }

  /** Those the map has over the shops of a wall: in East Asia their names stand one over another in a column of lit boxes at one end of it, elsewhere each has a
   *  board across the wall under its windows. Gives where along the wall the column is. */
  private upstairs(shop: number, many: number): number {
    const { w } = this, who = this.over.get(shop) ?? [], r = (k: number, j = 0): number => lot(shop + j * 31, k, 13);
    if (!who.length || w.floors < 1 || w.escape >= 0 || w.mask) return -1e9;
    if (TOWERS.has(this.cc)) {
      const u = r(1) < 0.5 ? 0.3 : w.L - 0.3, sx = 0.95 + r(2) * 0.35, h = 0.5 + r(3) * 0.28, y = w.first + 0.25, out = w.balcony ? 1.3 : 0.18, n = Math.min(who.length, Math.floor((w.floors * w.storey - 0.5) / h));
      if (n < 1 || !this.free(u - 0.1, u + 0.1, sx + out)) return -1e9;
      const same = r(4) < 0.4 ? pick(BOXES, r(5)) : null; // (some houses keep to one look for all of them)
      for (let j = 0; j < n; j++) {
        const [back, ink] = same ?? pick(BOXES, r(6, j));
        this.across('board', u, y + j * h, out + sx / 2, sx, h - 0.03, 0.24, [pack(back), pack(ink), SIGN.lit + SIGN.blade], 0, 150, { code: h * 0.82, extra: who[j] });
      }
      this.across('box', u, y - 0.04, out + sx / 2, sx + 0.05, n * h + 0.05, 0.16, [0.30, 0.30, 0.31], SKIN.plain, 170);
      for (let k = 0, m = Math.max(2, Math.round((n * h) / 1.6)); k < m; k++) this.put('ledge', u, y + n * h * (0.06 + (0.88 * k) / (m - 1)), 0, 0.06, 0.06, out + 0.04, IRON, SKIN.iron, 70);
      return u;
    }
    // (nor over the shops of Rajasthan, where a shade of stone runs along the foot of the first floor: it cut LODGING in two)
    if (w.balcony || (this.cc === 'IN' && this.doc.old && w.f.arch === 2)) return -1e9;
    const W = w.L / many, sill = Math.min(0.85, opening(w, false).sill - 0.06);
    if (sill < 0.4) return -1e9;
    who.slice(0, many * Math.min(w.floors, 3)).forEach((id, j) => {
      const [back, ink] = pick(BOXES, r(6, j)), wide = Math.min(W - 0.25, 2.2 + r(7, j) * 2.6), y = w.first + Math.floor(j / many) * w.storey;
      this.put('board', ((j % many) + 0.5) * W + (r(8, j) - 0.5) * (W - 0.25 - wide), y + 0.03, 0, wide, sill, 0.09, [pack(back), pack(ink), r(9, j) < 0.6 ? SIGN.painted : SIGN.lit], 0, 150, { code: sill * 0.86, extra: id });
    });
    return -1e9;
  }
}
