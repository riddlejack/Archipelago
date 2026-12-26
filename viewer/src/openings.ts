// Where a wall's openings are. The facade shader draws windows, doors and shopfronts from a wall's row; whatever is hung
// round them (trimmings.ts) reads the same row here. The two must say the same thing: change one, change the other.
import { float, int, uint } from './nodes';
import type { WorldDoc } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const ROW = 16;
export const BACK = 1, SIDE = 2, FRONT = 3;
export const HOUSE = 0, SHOPS = 1, GARAGE = 2, LOBBY = 3;
/** A shopfront is no higher than this, sign and all, however high the ground floor: bare wall over it. */
export const SHOP_HIGH = 4.1;

/** A wall's row, taken apart. */
export interface Wall {
  row: number; b: number; L: number; ground: number; first: number; storey: number; floors: number; bays: number; face: number; low: number; units: number;
  door: number; balcony: number; stoop: boolean; ac: boolean; escape: number; /** how many windows its landings run past, 0: as many as they need */ over: number; mask: number; deck: boolean; shop: number; x0: number; z0: number; dx: number; dz: number;
  /** width of a bay, and how high the house door stands over the ground */
  bw: number; lift: number; f: Facts;
}
export interface Facts {
  wall: number[]; trim: number[]; sash: number[]; accent: number[]; roof: number[]; skin: number; type: number; shutters: boolean; ww: number; wh: number; sill: number; arch: number;
  surround: number; band: number; base: number; flat: boolean; balcony: number; seed: number; near: boolean; top: number;
  /** how far the cornice stands out and how tall it is, metres, and if it is carried on brackets; nothing in older worlds */
  out: number; tall: number; brackets: boolean;
  /** a tall building's: how windows share the wall, how far its frame stands out, which bays have balconies cut into the wall or hung on it */
  rhythm: number; proud: number; slab: number; balconies: number;
  /** what somebody told of it: the colour of its cornice, every how many windows one is bricked up, which floor from the top has round heads */
  crown: number[]; blind: number; arched: number;
  /** hoods cut to a low peak; dark courses at the feet and heads of the windows; the metres of smooth band over the top row */
  peaked: boolean; belts: boolean; frieze: number;
  /** the paint of its fire escape: 1 black, 2 rust, 3 as the trim; string courses and arches of darker brick */
  iron: number; striped: boolean;
}

export function readFacts(F: Float32Array, stride: number, b: number): Facts {
  const told = stride > 64, say = told ? Math.max(0, Math.round(F[b * stride + 55])) : 0;
  const o = b * stride, at = (i: number): number => F[o + i], c = Math.round(at(28)), out = (c % 100) / 100;
  return {
    wall: [at(0), at(1), at(2)], skin: at(3), roof: [at(4), at(5), at(6)], trim: [at(8), at(9), at(10)], sash: [at(12), at(13), at(14)], type: at(15), accent: [at(16), at(17), at(18)], shutters: at(19) > 0.5,
    ww: at(20), wh: at(21), sill: at(22), arch: at(23), surround: at(27), band: at(29), base: at(30), top: at(33), near: at(35) > 0.5, flat: at(37) > 0.5, balcony: at(38), seed: at(39),
    out, tall: (Math.floor(c / 100) % 1000) / 100, brackets: c >= 100000,
    rhythm: stride > 40 ? at(40) % 8 : 0, proud: stride > 40 ? at(41) : 0, slab: stride > 40 ? at(42) : 0, balconies: stride > 40 ? Math.round(at(49)) : 0,
    crown: told && at(52) >= 0 ? [at(52), at(53), at(54)] : [at(8), at(9), at(10)], blind: say % 8, arched: (say >> 4) & 7,
    peaked: ((say >> 7) & 1) > 0, belts: ((say >> 8) & 1) > 0, frieze: ((say >> 9) & 15) / 10, iron: (say >> 13) & 3, striped: ((say >> 3) & 1) > 0,
  };
}

export function readWall(R: Float32Array, row: number, f: Facts): Wall {
  const o = row * ROW, at = (i: number): number => R[o + i], code = Math.round(at(7)), dress = Math.round(at(9)), L = Math.max(at(1), 0.3), bays = at(6), stoop = (dress >> 3) % 2 === 1, own = Math.max(0, Math.round(-at(11)));
  if (own) f = { ...f, ww: (own % 512) * 0.05, wh: (Math.floor(own / 512) % 512) * 0.05, sill: (Math.floor(own / 262144) % 16) * 0.25, arch: Math.floor(own / 4194304) }; // (a wall with windows of its own: masses.py `own`)
  return {
    row, b: at(0), L, ground: at(2), first: at(3), storey: Math.max(at(4), 1), floors: at(5), bays, face: code % 4, low: (code >> 2) % 4, units: Math.max(1, code >> 5),
    door: at(8), balcony: dress % 8, stoop, ac: (dress >> 4) % 2 === 1, escape: ((dress >> 5) & 15) - 1, over: dress >> 9, mask: Math.round(at(10)), deck: at(10) % 1 > 0.1, shop: Math.round(at(11)), x0: at(12), z0: at(13), dx: at(14), dz: at(15),
    bw: L / Math.max(bays, 1), lift: stoop ? 1.05 : 0, f,
  };
}

/** The size of the windows on a floor, and how high their feet are over it. The ground floor is `under`. */
export function opening(w: Wall, under: boolean): { ww: number; wh: number; sill: number } {
  const curtain = w.f.type === 1, ch = under ? w.first - w.ground : w.storey;
  const ww = Math.max(0.3, Math.min(w.f.ww * (w.face <= 1.5 ? 0.86 : 1), w.bw - (curtain ? 0.05 : 0.36)));
  const wh = Math.max(0.4, Math.min(w.f.wh, ch - w.f.sill - (curtain ? 0.02 : 0.28)));
  return { ww, wh, sill: Math.max(0.05, Math.min(w.f.sill + (under ? w.lift : 0), ch - wh - 0.1)) };
}

/** Has this bay a balcony, at this floor? */
export function balconied(w: Wall, bay: number, floor: number): boolean {
  const c = w.f.balconies, each = c % 16;
  return each > 0 && floor > 0 && w.bw > 2.2 && w.bays > 1 && (Math.min(bay, w.bays - 1 - bay) + (Math.floor(c / 16) % 16)) % each === 0;
}

/** Where one window is: its middle along the wall, and its size, which on a tall building go by turns. */
export function windowAt(w: Wall, bay: number, floor: number, o = opening(w, floor < 0)): { u: number; ww: number; wh: number; sill: number } {
  const side = (w.bw - o.ww) / 2, r = floor < 0 ? 0 : w.f.rhythm, last = bay === w.bays - 1, sym = Math.min(bay, w.bays - 1 - bay);
  let a = side, b = side + o.ww, { wh, sill } = o;
  if (r === 1) { const m = Math.max(side - 0.2, 0) * (bay % 2 ? -1 : last ? 0 : 1); a += m; b += m; }
  if (r === 2 && sym % 2 === 1 && w.bays > 2) { a += o.ww * 0.24; b -= o.ww * 0.24; sill += wh * 0.3; wh *= 0.7; }
  if (r === 3) { a = bay ? 0 : 0.45; b = w.bw - (last ? 0.45 : 0); }
  if (r === 4 && w.bays > 2) { if (!bay) a = 0.05; if (last) b = w.bw - 0.05; }
  return { u: bay * w.bw + (a + b) / 2, ww: b - a, wh, sill };
}

/** Half the width of the house door, and its height. */
/** Towns of lanes round the Mediterranean, where the stairs up to a door run along the house, not out across the way. */
export const LANES = new Set(['IT', 'GR', 'ES', 'PT', 'HR', 'ME', 'AL', 'MT', 'TR', 'CY', 'MA', 'TN']);

export function doorway(w: Wall): { dw: number; dh: number } {
  return { dw: Math.min(w.f.type >= 2.5 ? 0.78 : 0.52, w.bw * 0.42), dh: Math.min(w.f.type >= 2.5 ? 3 : 2.15, w.first - w.ground - w.lift - 0.35) };
}

/** The same draw between 0 and 1 for a window here and on the graphics card, whole numbers all the way. */
export function lot(bay: number, floor: number, row: number): number {
  let h = (Math.imul(bay + 1, 73856093) ^ Math.imul(floor + 2, 19349663) ^ Math.imul(row + 1, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0;
  return ((h ^ (h >>> 15)) & 65535) / 65536;
}
/** `lot(SHUT + shop, 0, row)`: over one less the share of shut shops, this one stands behind its roller. facade.ts and wares.ts both ask. */
export const SHUT = 300;
/** `lot(ROUND, 0, row)` under ROUND_SHARE: in an old center this wall's door, framed in stone, ends in a round arch. */
export const ROUND = 71, ROUND_SHARE = 0.45;
/** `lot(HOME + unit, 61 | 62 | 63, row)`: over 0.66 the house's own door among the shops of an old street is a gate, up to 0.5 it stands past the window, over 0.66 that window has shut boards for its bars. */
export const HOME = 420;
/** Where that door and window are: `at` the middle of the door, half its width, its height, and the window's middle, if there is one. */
export function atHome(unit: number, row: number, wide: number, zone: number): { at: number; half: number; high: number; gate: boolean; pane: number | null; boarded: boolean } {
  const two = wide >= 3.2, gate = two && lot(HOME + unit, 61, row) >= 0.66, at = two ? wide * (lot(HOME + unit, 62, row) <= 0.5 ? 0.7 : 0.3) : wide / 2;
  return { at, half: gate ? 1.02 : 0.52, high: Math.min(gate ? 2.85 : 2.2, zone - 0.3), gate, pane: two ? wide - at : null, boarded: lot(HOME + unit, 63, row) >= 0.66 };
}
export function lotNode(bay: N, floor: N, row: N): N {
  const u = (v: N, k: number): N => uint(int(v.add(k + 0.5)));
  let h = u(bay, 1).mul(uint(73856093)).bitXor(u(floor, 2).mul(uint(19349663))).bitXor(uint(row.add(int(1))).mul(uint(83492791))).toVar();
  h = h.bitXor(h.shiftRight(uint(13))).mul(uint(1540483477)).toVar();
  return float(h.bitXor(h.shiftRight(uint(15))).bitAnd(uint(65535))).div(65536);
}

/** Is there a window in this bay of this floor (-1 the ground floor)? A shed has them here and there; a side or a back lacks a few. */
export function kept(w: Wall, bay: number, floor: number): boolean {
  return (w.f.type !== 2 || lot(bay, 90, w.row) <= 0.55) && (w.face > 2.5 || w.bays > 4 || lot(bay, floor, w.row) >= 0.06) /* (in a long regular wall a gap here and there looks like a fault) */;
}

/** Has this window been bricked up? */
export function bricked(w: Wall, bay: number, floor: number): boolean {
  const e = w.f.blind;
  return e > 0 && w.face > 1.5 && floor >= 0 && (w.bays - 1 - bay) % e === e - 1;
}

/** How many windows with shutters stand shut: most of them on a warm coast through the heat of the day, and more anywhere at night. */
export function shutBy(doc: WorldDoc): number {
  const cc = (doc.place.cc ?? '').toUpperCase(), month = Number(doc.time.utc.slice(5, 7)), lat = Number(doc.place.lat), hour = (Number(doc.time.utc.slice(11, 13)) + Number(doc.time.utc.slice(14, 16)) / 60 + doc.time.offset_h + 24) % 24;
  const summer = lat < 0 ? month < 4 || month > 10 : month > 4 && month < 10, south = 'ES IT GR PT MT CY HR AL ME TN MA DZ LB TR'.includes(cc) || (cc === 'FR' && lat < 45);
  // where English is spoken they are nailed to the wall for show, but in New Orleans, where the French hung them
  if ('US CA GB IE AU NZ ZA'.includes(cc) && cc && !(Math.abs(doc.anchor.lat - 29.95) < 0.15 && Math.abs(doc.anchor.lon + 90.05) < 0.15)) return -0.3;
  const share = !cc || !south ? 0.24 : summer ? 0.56 : 0.4;
  return hour >= 21 || hour < 7 ? share + (south ? 0.25 : 0.15) : share;
}

/** Where somebody stands when the world opens, and how far round there no shop is shut: a blank steel shutter filled a quarter of the first picture of Kraków. */
export function greeted(doc: Pick<WorldDoc, 'views'>): [x: number, z: number, r: number] { const v = doc.views?.[0]; return v ? [v.x, v.z, 17] : [0, 0, -1]; }

/** How many shops stand shut behind a roller by day: few in the north, many where they close at noon or where whole streets were poor; (In America New York has them, a Main Street has none.) And how many of the rollers somebody has written on: in towns that
 *  hang geraniums out, in India, most of Africa and the Arab world hardly one;
 *  how many shutters are closed; and how many shops are shut once it is dark: hardly any round a square of lit boards, which lives by its evenings. */
export function rollers(doc: WorldDoc): [number, number, number, number] {
  const bright = (doc.screens?.length ?? 0) > 20;
  const cc = (doc.place.cc ?? '').toUpperCase(), year = Number(doc.time.utc.slice(0, 4)), hour = (Number(doc.time.utc.slice(11, 13)) + Number(doc.time.utc.slice(14, 16)) / 60 + doc.time.offset_h + 24) % 24;
  // (an old center lives on those who come to see it: by day hardly a shop is shut there, and what is scrawled on one is gone the next morning)
  const share = (doc.old && year > 1985 ? 0.1 : 1) * ('ES IT GR PT MT CY FR TN MA DZ EG LB TR'.includes(cc) ? 0.12 : 'IN PK BD LK NP KH LA NG KE GH'.includes(cc) ? 0.32 : 'TH VN ID PH MY BR AR MX CO PE EC BO'.includes(cc) ? 0.2 : cc === 'US' ? (year < 2002 ? 0.36 : Math.hypot(doc.anchor.lat - 40.73, doc.anchor.lon + 73.95) < 0.4 ? 0.09 : 0.012) : 0.05);
  return [cc && (hour < 9 || hour >= (bright ? 23 : 20)) ? Math.min(0.7, share + 0.25) : bright ? Math.min(share, 0.008) : share, cc === 'US' && year > 1972 && year < 2002 ? 0.75 : 'JP SG CH KR AE QA CN IN PK BD LK NP BT MM KH LA VN KE UG TZ RW ET GH NG SN ML CI CM MA DZ EG LY JO SY IQ IR SA OM KW BH YE UZ KZ KG TJ TM AF MN'.includes(cc) || doc.flowers ? 0.04 : doc.old && year > 1985 ? 0.07 : 0.3, shutBy(doc), bright ? 0.012 : 0.28];
}

/** What the fronts of shops are, as shares of a street: open to the street over a counter, with no glass; an opening in a wall of plaster or stone, no wider than it has
 *  to be; a wooden window of many small panes; glazed doors that slide past each other. The rest is plate glass from pier to pier, as in America. */
export function fronts(doc: WorldDoc): [open: number, walled: number, small: number, sliding: number] {
  // (in a famous old center a joiner has built most shops a front from pier to pier, long ago or in that manner; the others have a framed opening in the wall. Troyes, Lucca)
  const told = usually(doc);
  // (in the old towns that Spain built in America the shop is a room behind a door in a wall a yard thick; hardly one has a window, and none a joiner's front: Cusco, Arequipa, Cuenca)
  if (doc.old && /^(MX|PE|CO|EC|BO|PY|VE|GT|HN|NI|SV|CU|DO|PA)$/i.test(doc.place.cc ?? '')) return [0.08, 0.86, 0, 0];
  return doc.old ? [told[0], told[1] * 0.7, told[2], 0] : told;
}
function usually(doc: WorldDoc): [open: number, walled: number, small: number, sliding: number] {
  const cc = (doc.place.cc ?? '').toUpperCase(), of = (list: string): boolean => cc.length === 2 && list.includes(cc);
  if (of('IN PK BD LK NP KH LA MM NG KE GH TZ UG ET SN CI CM ML BF BJ TG MZ ZM MW RW MG AO CD SD YE AF HT')) return [0.62, 0.12, 0, 0];
  if (of('TH VN ID PH MY')) return [0.5, 0.05, 0, 0.05];
  if (of('MA DZ TN EG LY IR IQ SY JO TR LB PS')) return [0.33, 0.38, 0, 0];
  if (of('BR MX PE CO EC BO PY VE GT HN NI SV CU DO')) return [0.38, 0.3, 0, 0];
  if (of('CN HK TW MO')) return [0.3, 0, 0, 0.15];
  if (of('JP KR')) return [0.08, 0, 0, cc === 'JP' ? 0.5 : 0.25];
  if (of('GB IE')) return [0, 0.12, 0.5, 0];
  if (of('IT GR ES PT HR ME AL MT CY AR UY CL')) return [0.02, 0.68, 0, 0];
  if (of('DE AT CH CZ PL HU SI SK RO BG RS BA MK UA BY LT LV EE RU GE AM NL BE LU DK SE NO FI IS')) return [0, 0.56, 0.1, 0];
  return cc === 'FR' ? [0.01, 0.36, 0.25, 0] : [0, 0.03, cc === 'US' || cc === 'CA' ? 0.05 : 0.02, 0];
}

/** One window in eleven has lost its shutters, or never had any, where they are there to be used (`by`, the share that is shut, is below nought where they are for show). */
export const BARE = 0.91;
export function bare(w: Wall, bay: number, floor: number, by: number): boolean {
  return by >= 0 && lot(bay + 211, floor, w.row) > BARE;
}

/** Which leaves of a window's shutters are shut: the left, the right. facade.ts has the same sums. */
export function shutLeaves(w: Wall, bay: number, floor: number, by: number): [boolean, boolean] {
  const who = lot(bay + 211, floor, w.row);
  return [who <= by + 0.09, who <= by || Math.abs(who - by - 0.13) <= 0.04];
}
