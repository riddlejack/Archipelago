// THE TOWN HALLS AND CASTLES OF ITALY'S FREE TOWNS, 1200 to 1400, wall by wall: a foot of stone with pointed or round arches, over it one to three rows of windows of
// two or three lights on thin columns under one arch, small arches on brackets under the battlements. Left to the kit's houses they were tenements of sixty sash windows,
// with washing and machines for cool air. As photocopy/communes.py tells them by region; the sizes are those of Siena's (photocopy/marvels/siena.py), and grow and
// shrink with the wall. And the open chapel that stands at such a hall's foot.
import { ACCENT, BLANK, IRON, LEVEL, TIMBER, TRIM, cut, type Mesh } from './houses-mesh';
import { figure } from './figures';
import { giant, looks, piece, turned } from './moots-heads';
import { roll, type Edge, type Grid, type House } from './houses-raise';

/** Brick on a foot of travertine, in and round Siena; brown stone all over, in the hills; brick over open halls, on the plain of the Po. */
export type Way = 'siena' | 'stone' | 'plain';
export const wayOf = (lat: number, lon: number): Way => (Math.hypot(lat - 43.318, (lon - 11.331) * 0.73) < 0.12 ? 'siena' : lat < 44.15 ? 'stone' : 'plain');

import type { Extra, Front } from './moots-known';
export type P2 = readonly [number, number];
export const within = (r: ArrayLike<number>, x: number, z: number): boolean => { let is = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) is = !is; return is; };
/** Which stretches of its walls stand behind something else, its own tower or a chapel: no window looks out there. */
export function hides(h: House, all: readonly House[]): void {
  const by = all.filter((q) => q !== h && !q.fort?.extra && Math.hypot(q.x - h.x, q.z - h.z) < 1.2 * (Math.sqrt(h.area) + Math.sqrt(q.area)));
  for (const e of h.edges) for (const q of by) {
    let from = -1;
    const end = (u: number): void => { if (from >= 0) (e.hid ??= []).push([from, u, q.hung ? q.foot : -1e6, q.fort ? 1e6 * Number(q.fort.is === 'tower') + q.ground + q.eave + 1.6 : q.ground + q.eave]); from = -1; };
    for (let u = 0; u <= e.L; u += 0.35) {
      const on = [0.3, 0.9, -0.3].some((o) => within(q.rings[0], e.x + e.dx * u - e.dz * o, e.z + e.dz * u + e.dx * o));
      if (on && from < 0) from = u; else if (!on) end(u);
    }
    end(e.L);
  }
}
const GLASS = 11, HOLE = 19;

/** The tallest of stone have a floor that stands out all round on arches, as Florence's: so much of their height it takes. */
export const overhang = (h: House): number => ((h.fort?.hall?.crown ?? 'walk') === 'walk' && h.fort?.way === 'stone' && !h.hung && h.eave > 32 && h.area > 600 ? Math.min(7, 0.16 * h.eave) : 0);
/** How its floors lie between the ground and the foot of its battlements: a tall one with doors, and rows of windows over it. */
export function floorsOf(ground: number, top: number): Grid {
  const H = Math.max(top - 0.6 - ground, 3);
  if (H < 9) return { ground, first: ground, storey: H, floors: 1 };
  const rows = Math.max(1, Math.round((H * 0.62) / 7.65)), low = H * (rows > 1 ? 0.38 : 0.46);
  return { ground, first: ground + low, storey: (H - low) / rows, floors: rows };
}

/** An arch from its left foot to its right one, that rises `rise` of its breadth: a half is a round one, more a pointed one, less a flat one. */
export function arch(x: number, w: number, spring: number, rise: number, n: number): P2[] {
  const h = w / 2, e = w * rise, r = (h * h + e * e) / (2 * h), end = rise > 0.5 ? Math.asin(Math.min(1, e / r)) : rise === 0.5 ? Math.PI / 2 : 0, right: P2[] = [];
  if (rise < 0.5) { const R = (h * h + e * e) / (2 * e), a = Math.asin(h / R); return Array.from({ length: 2 * n + 1 }, (_, i) => { const t = -a + (a * i) / n; return [x + R * Math.sin(t), spring + e - R + R * Math.cos(t)] as const; }); }
  for (let i = 0; i <= n; i++) { const t = (end * i) / n; right.push([x + h - r + r * Math.cos(t), spring + r * Math.sin(t)]); }
  return [...right.map(([u, y]) => [2 * x - u, y] as const), ...right.slice(0, -1).reverse()];
}
/** An opening under one. */
export const head = (x: number, w: number, foot: number, spring: number, rise: number, n: number): P2[] => [[x - w / 2, foot], ...arch(x, w, spring, rise, n), [x + w / 2, foot]];

/** One wall, told in metres along it, heights as in the world, and metres out from it. */
export class Side {
  readonly nx: number; readonly nz: number;
  /** whether nothing stands before a stretch of it: its middle, its breadth, from and up to which height */
  seen: (x: number, w: number, y: number, Y: number) => boolean = () => true;
  constructor(readonly M: Mesh, readonly e: Edge, readonly y0: number, readonly H: number) { this.nx = -e.dz; this.nz = e.dx; }
  at(u: number, o: number): [number, number] { return [this.e.x + this.e.dx * u + this.nx * o, this.e.z + this.e.dz * u + this.nz * o]; }
  private one(u: number, y: number, o: number, n: readonly [number, number, number], kind: number, tu: number, tv: number): number { const [x, z] = this.at(u, o); return this.M.corner(x, y, z, n[0], n[1], n[2], tu, tv, kind, 0); }
  /** A flat piece of any outline, with holes, its face so far out; `back` turns it round to look into the house. */
  plate(p: readonly P2[], o: number, kind: number, holes: readonly (readonly P2[])[] = [], back = false, lay?: (u: number, y: number) => P2): void {
    const all = [p, ...holes], flat = all.flatMap((r) => r.flatMap(([u, y]) => [u, y])), from: number[] = [], s = back ? -1 : 1, n = [this.nx * s, 0, this.nz * s] as const, k = this.M.K.n;
    let c = p.length;
    for (const h of holes) { from.push(c); c += h.length; }
    for (const r of all) for (const [u, y] of r) { const [tu, tv] = lay ? lay(u, y) : [Math.max(0, u), Math.min(1, Math.max(0, (y - this.y0) / this.H))]; this.one(u, y, o, n, kind, tu, tv); }
    // (seen from outside the way along the wall runs to the right: anticlockwise there is clockwise on a plan)
    for (const [a, b, d] of cut(flat, from, back)) this.M.tri(k + a, k + b, k + d);
  }
  /** What is seen of a wall's thickness round an opening or along a band: from `o` back to `to`. `out`: it looks away from the middle of the line. */
  rim(line: readonly P2[], o: number, to: number, kind: number, out = false): void {
    for (let i = 0; i + 1 < line.length; i++) {
      const [au, ay] = line[i], [bu, by] = line[i + 1], l = Math.hypot(bu - au, by - ay);
      if (l < 1e-3) continue;
      const s = out ? -1 : 1, du = (s * (by - ay)) / l, dy = (-s * (bu - au)) / l, n = [this.e.dx * du, dy, this.e.dz * du] as const, k = this.M.K.n, q: [number, number, number][] = [[au, ay, o], [bu, by, o], [bu, by, to], [au, ay, to]];
      if (!out) q.reverse();
      q.forEach(([u, y, d]) => this.one(u, y, d, n, kind, Math.max(0, u + d), 0.5));
      this.M.quad(k);
    }
  }
  /** A band that follows an arch, standing out from the wall. */
  band(a: readonly P2[], b: readonly P2[], o: number, kind: number): void { this.plate([...b, ...[...a].reverse()], o, kind); this.rim(b, o, 0, kind, true); this.rim(a, o, 0, kind); }
  box(u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, kind: number, under = true): void { const [x, z] = this.at((u0 + u1) / 2, (o0 + o1) / 2); this.M.box(x, z, this.e.dx, this.e.dz, (u1 - u0) / 2, Math.abs(o1 - o0) / 2, y0, y1, kind, kind, under); }
  dark(p: readonly P2[], o: number): void {
    const u = p.map((q) => q[0]), y = p.map((q) => q[1]), u0 = Math.min(...u), w = Math.max(...u) - u0, v0 = Math.min(...y), h = Math.max(...y) - v0, kx = Math.min(31, Math.max(1, Math.round(w * 4))), ky = Math.min(19, Math.max(1, Math.round(h)));
    this.plate(p, o, HOLE, [], false, (a, b) => [kx * 20 + ((a - u0) / w) * kx * 0.249, ky * 32 + ((b - v0) / h) * ky * 0.99]);
  }
}

/** A window of so many lights: thin columns, a slab of white stone cut into small arches over them, all under one arch. */
function lights(S: Side, x: number, w: number, foot: number, high: number, many: number, rise: number, close: boolean, brick: boolean, hood = false): P2[] {
  const spring = foot + high - w * rise, g = head(x, w, foot, spring, rise, close ? 6 : 4), one = w / many, low = spring - 0.02 * w, wide = one * 0.8, M = S.M, h = many === 3 ? 0.85 : 0.6;
  S.rim(g, 0, -0.42, BLANK);
  S.plate(g, -0.42, GLASS, [], false, (u, y) => [2 + u - x, y - foot]);
  const slab: P2[] = [[x - w / 2, low], ...arch(x, w, spring, rise, close ? 6 : 4), [x + w / 2, low]];
  const lit = Array.from({ length: many }, (_, i) => arch(x + one * (i - (many - 1) / 2), wide, low, h, close ? 4 : 3));
  S.plate([...slab, ...lit.reverse().flatMap((a) => [...a].reverse())], -0.16, TRIM);
  for (const a of lit) S.rim(a, -0.16, -0.42, TRIM);
  for (let i = 0; i + 1 < many; i++) {
    const [a, b] = S.at(x + one * (i - (many - 2) / 2), -0.28);
    if (close) M.turned(a, b, [[0.13, foot], [0.13, foot + 0.1], [0.07, foot + 0.2], [0.066, low - 0.28], [0.15, low - 0.05], [0.15, low + 0.03]], 6, TRIM); else M.box(a, b, S.e.dx, S.e.dz, 0.08, 0.08, foot, low, TRIM);
  }
  const over = (by: number): P2[] => arch(x, w + 2 * by, spring, (w * rise + by) / (w + 2 * by), 6);
  if (brick) { S.band(over(0.02), over(0.2), 0.08, ACCENT); if (close) S.band(over(0.2), over(0.36), 0.14, BLANK); } else S.band(over(0.02), over(0.26), 0.09, close ? BLANK : TRIM);
  if (hood) { // a gable of rosy stone on two thin shafts, a flower on its tip
    const e = w / 2 + 0.34, foot_ = spring + 0.1 * w, tip = spring + w * rise + 0.62;
    S.plate([[x - e, foot_], [x, tip + 0.3], [x + e, foot_], [x + e - 0.2, foot_], [x, tip], [x - e + 0.2, foot_]], 0.16, TRIM); S.rim([[x - e, foot_], [x, tip + 0.3], [x + e, foot_]], 0.16, 0, TRIM, true);
    for (const u of [x - e + 0.09, x + e - 0.09]) S.box(u - 0.09, u + 0.09, foot, foot_, 0, 0.16, TRIM);
    S.box(x - 0.06, x + 0.06, tip + 0.2, tip + 0.85, 0.02, 0.16, TRIM);
  }
  if (close && many === 3 && !hood) { const a = spring + w * rise * 0.62, r = 0.17; S.plate([[x - r, a], [x - r, a - 1.3 * r], [x, a - 2.7 * r], [x + r, a - 1.3 * r], [x + r, a]], -0.14, IRON); } // the city's arms, black and white
  S.box(x - w / 2 - 0.14, x + w / 2 + 0.14, foot - 0.16, foot, -0.42, 0.13, TRIM);
  return g;
}

/** A door in the stone foot of Siena's: a flat arch, over it a pointed one in pale and dark stone. */
function sienese(S: Side, x: number, ground: number, low: number, span: number, close: boolean, open: boolean): P2[] {
  const s = Math.min(1.25, low / 9.3), w = Math.min(2.3 * s, span * 0.5), top = 4.6 * s, g = head(x, w, ground, ground + top - 0.32 * w, 0.32, 4), W = Math.min(3.3 * s, span - 1.3 * s), y = ground + 5.4 * s;
  S.rim(g, 0, -0.6, BLANK);
  if (open) S.dark(g, -0.5); else {
    S.plate(g, -0.6, TIMBER);
    if (close) { for (let i = 1; i < 6; i++) S.box(x - w / 2 + (w * i) / 6 - 0.02, x - w / 2 + (w * i) / 6 + 0.02, ground + 1, ground + top - 0.05, -0.42, -0.38, IRON, false); for (let v = 1.5; v < top - 0.4; v += 0.95) S.box(x - w / 2, x + w / 2, ground + v, ground + v + 0.04, -0.42, -0.37, IRON); S.box(x - w / 2, x + w / 2, ground - 0.3, ground + 1, -0.55, -0.25, BLANK); }
  }
  const ring = (by: number): P2[] => arch(x, W + 2 * by, y, (W * 0.78 + by) / (W + 2 * by), 7);
  S.band(ring(0.34 * s), ring(0.62 * s), 0.2, BLANK); S.band(ring(0.08 * s), ring(0.34 * s), 0.1, ACCENT); S.band(ring(-0.1 * s), ring(0.08 * s), 0.16, BLANK);
  if (close) { const a = y + W * 0.42, r = 0.32 * s; S.plate([[x - r, a], [x - r, a - 1.6 * r], [x, a - 3 * r], [x + r, a - 1.6 * r], [x + r, a]], 0.08, TRIM); }
  S.box(x - W / 2 - 0.62 * s, x + W / 2 + 0.62 * s, y - 0.2, y, 0, 0.18, TRIM);
  return g;
}

/** One wall of such a hall, up to `top`. `foot`: only its ground floor, or only what is over that; without it the whole. */
export function hallwall(M: Mesh, h: House, e: Edge, top: number, foot: 'foot' | 'over' | '' = ''): void {
  const way = h.fort?.way ?? 'stone', L = e.L, g = floorsOf(h.ground, h.ground + h.eave - overhang(h)), hung = h.hung || g.first === g.ground, low = h.hung ? h.foot : h.fort?.hall?.foot ? h.ground + h.fort.hall.foot.to : g.first, y0 = foot === 'over' ? low : h.foot, y1 = foot === 'foot' ? low : top;
  if (L < 0.05 || y1 <= y0) return;
  const S = new Side(M, e, h.foot, top - h.foot), holes: P2[][] = [], close = h.far < 1 && Math.hypot(h.x, h.z) < 260, clear = Math.max(e.beside, -1e6) + 0.5, [s0, s1] = e.seen ?? [0, L];
  const whole = (): void => { const p: P2[] = [[0, y0], [0, y1], [L, y1], [L, y0]]; S.plate(p, 0, BLANK, holes); };
  if (e.beside > top - 2.2 || L < 3) { whole(); return; }
  const told = h.fort?.hall, side = told && !h.fort?.block ? told.fronts?.filter((f) => turned(looks(e), f.faces) <= (f.within ?? 40)).sort((a, b) => turned(looks(e), a.faces) - turned(looks(e), b.faces) || (a.within ?? 40) - (b.within ?? 40))[0] : undefined, sun = h.fort?.block ? told?.block?.sun : undefined;
  if (sun && turned(looks(e), sun[2]) < 40) (e.hid ??= []).push([L / 2 - sun[1] - 0.6, L / 2 + sun[1] + 0.6, -1e6, 1e6]);
  if (side) { S.seen = (x, w, y, Y) => x - w / 2 > s0 - 0.1 && x + w / 2 < s1 + 0.1 && y > clear && !e.hid?.some((q) => q[0] < x + w / 2 + 0.15 && q[1] > x - w / 2 - 0.15 && q[2] < Y && q[3] > y); elevated(S, h, side, holes, y0, y1, foot, close, told?.trim !== undefined || !told?.brick); whole(); return; }
  const n = Math.max(1, Math.round(L / (hung ? 8 : 5.4))), span = L / n, xs = Array.from({ length: n }, (_, i) => (i + 0.5) * span), seen = (x: number, w: number, y: number, Y: number): boolean => x - w / 2 > s0 - 0.1 && x + w / 2 < s1 + 0.1 && !e.hid?.some((q) => q[0] < x + w / 2 + 0.15 && q[1] > x - w / 2 - 0.15 && q[2] < Y && q[3] > y);
  /** a moulding along the wall, wherever nothing stands before it */
  const string = (y: number, Y: number, out: number): void => {
    let u = 0;
    for (const [a, b] of [...(e.hid ?? []).filter((q) => q[2] < Y && q[3] > y).sort((p, q) => p[0] - q[0]), [L, L]]) { if (a - u > (e.hid?.length ? 2.5 : 0.05)) S.box(u, a, y, Y, 0, out, TRIM); u = Math.max(u, b); }
  };
  if (foot !== 'over' && !hung) {
    const deep = g.first - g.ground, street = e.face === 3;
    const main = street && h.edges.reduce((a, b) => (b.face === 3 && b.L > a.L ? b : a), e) === e ? n >> 1 : -1;
    xs.forEach((x, i) => {
      const at = Math.max(e.ga, e.gb) - 0.3 < g.ground ? Math.min(e.ga, e.gb) + 0.04 : e.ga + ((e.gb - e.ga) * x) / L + 0.04, room = g.first - at; // (its floors lie level, and its doors where the street is)
      if (room < 4.4 || at < clear || !seen(x, 2.4, at, g.first) || e.gap < 1.6) return;
      if (way === 'siena') { if (span > 3.4) holes.push(sienese(S, x, at, room, span, close, roll(h.seed, 140 + i) < 0.3)); return; }
      if (way === 'plain' && street) { // men met under these, and sold grain
        const w = span * 0.68, high = Math.min(room - 1, 5.6), a = head(x, w, at, at + high - w * 0.6, 0.6, 6);
        S.rim(a, 0, -0.6, BLANK); S.dark(a, -0.5); S.band(arch(x, w, at + high - w * 0.6, 0.6, 6), arch(x, w + 0.56, at + high - w * 0.6, (w * 0.6 + 0.28) / (w + 0.56), 6), 0.12, close ? BLANK : TRIM); holes.push(a); return;
      }
      if (i === main) {
        const w = Math.min(2.8, span * 0.55), high = Math.min(4.8, room * 0.62), a = head(x, w, at, at + high - w / 2, 0.5, 6);
        S.rim(a, 0, -0.6, BLANK); S.plate(a, -0.6, TIMBER); if (close) { S.box(x - 0.03, x + 0.03, at, at + high - 0.05, -0.62, -0.57, IRON); for (const v of [0.18, 0.5, 0.82]) S.box(x - w / 2, x + w / 2, at + (high - w / 2) * v, at + (high - w / 2) * v + 0.07, -0.62, -0.56, IRON); }
        S.band(arch(x, w, at + high - w / 2, 0.5, 6), arch(x, w + 1.3, at + high - w / 2, 0.5, 6), 0.1, BLANK); S.box(x - w / 2 - 0.5, x + w / 2 + 0.5, at - 0.7, at + 0.1, 0, 0.5, TRIM); holes.push(a);
      }
      const v = at + deep * 0.66, a: P2[] = [[x - 0.45, v], [x - 0.45, v + 1.15], [x + 0.45, v + 1.15], [x + 0.45, v]];
      if (v + 1.6 < g.first && i !== main) { S.rim([...a], 0, -0.4, BLANK); S.plate(a, -0.35, GLASS, [], false, (u, y) => [2 + u - x, y - v]); if (close) for (const u of [-0.2, 0, 0.2]) S.box(x + u - 0.02, x + u + 0.02, v, v + 1.15, -0.16, -0.12, IRON, false); holes.push(a); }
    });
  }
  if (foot !== 'foot') {
    const many = way === 'stone' || hung ? 2 : 3, rise = way === 'siena' ? 0.72 : way === 'plain' ? 0.62 : 0.5;
    for (let r = 0; r < (h.hung ? 1 : g.floors); r++) {
      const from = (h.hung ? h.foot : g.first) + r * g.storey, step = h.hung ? top - 0.6 - h.foot : g.storey, w = hung ? 1.35 : Math.min(way === 'stone' ? 1.95 : 2.05, span * 0.46), high = Math.min(way === 'stone' ? 3.7 : 4.3, step - (hung ? 2.2 : 2.4)), sill = h.hung ? top - 2.2 - high : from + (hung ? 0.55 : 0.75);
      if (high < 1.5) continue;
      for (const x of xs) if (sill > clear && seen(x, w, sill, sill + high)) holes.push(lights(S, x, w, sill, high, many, rise, close, way !== 'stone'));
      if (!hung && from + 0.6 > clear) string(from + (r ? 0.35 : -0.12), from + (r ? 0.53 : 0.12), r ? 0.12 : 0.2);
    }
    // the holes of the scaffold, that the masons never closed
    if (close && !hung) for (let y = low + 1.2, k = 0; y < top - overhang(h) - 2.2; y += 1.9, k++) for (let u = 0.9 + 0.8 * ((k * 0.37) % 1); u < L - 0.4; u += 2.15) if (y > clear && seen(u, 0.2, y, y + 0.2) && !holes.some((q) => { const b = q.map((p) => p[0]), v = q.map((p) => p[1]); return u > Math.min(...b) - 0.6 && u < Math.max(...b) + 0.6 && y > Math.min(...v) - 0.5 && y < Math.max(...v) + 0.6; })) S.plate([[u - 0.07, y], [u - 0.07, y + 0.17], [u + 0.07, y + 0.17], [u + 0.07, y]], 0.012, IRON);
  }
  whole();
}

/** A side as pictures show it (moots-known.ts): its rows of windows, its great door, arches to trade under, the arms of its masters. */
function elevated(S: Side, h: House, f: Front, holes: P2[][], y0: number, y1: number, foot: 'foot' | 'over' | '', close: boolean, stone: boolean): void {
  const L = S.e.L, G = h.ground, here = (y: number): boolean => y >= y0 - 0.05 && y < y1, lie = (u: number): number => S.e.ga + ((S.e.gb - S.e.ga) * u) / L, n = close ? 7 : 4;
  const spots = (at: readonly number[] | undefined, step: number, from: number, to: number): number[] => { if (at && L > Math.max(...at) + 0.8) return [...at]; const a = Math.max(0, from), b = Math.min(L, to), m = Math.floor((b - a + 0.35 * step) / step) || (b - a > 3 ? 1 : 0); return Array.from({ length: m }, (_, i) => a + ((i + 0.5) * (b - a)) / m); };
  const taken: number[][] = [], free = (x: number, w: number, y: number, Y: number): boolean => S.seen(x, w, y, Y) && !taken.some((t) => t[0] < x + w / 2 && t[1] > x - w / 2 && t[2] < Y && t[3] > y);
  const line = (p: P2[], out = 0.24, kind = stone ? TRIM : ACCENT): void => { const w = p[p.length - 1][0] - p[0][0], y = p[0][1], r = Math.max(...p.map((q) => q[1])) - y; S.band(p, arch((p[0][0] + p[p.length - 1][0]) / 2, w + 2 * out, y, (r + out) / (w + 2 * out), (p.length - 1) >> 1), 0.09, kind); };
  for (const g of f.gates ?? []) {
    const at = g.up ? G + g.up : lie(Math.min(g.at, L)) + 0.03 + 0.16 * (g.steps ?? 0), y = at + g.high - g.wide * g.rise, x = g.at;
    if (!here(at) || L < x + g.wide / 2 + 0.3) continue;
    const a = head(x, g.wide, at, y, g.rise, close ? 10 : 6), over = (by: number): P2[] => arch(x, g.wide + 2 * by, y, (g.wide * g.rise + by) / (g.wide + 2 * by), close ? 10 : 6);
    taken.push([x - g.wide / 2 - (g.frame ? 3 : g.splay ?? 0.3) - 0.2, x + g.wide / 2 + (g.frame ? 3 : g.splay ?? 0.3) + 0.2, at - 1, g.frame ? G + g.frame : at + g.high + (g.splay ?? 0.3)]);
    if (g.deep) {
      // a vault that stands open: benches along its walls, a door at its back
      S.rim(a, 0, -0.7, BLANK); // (what is behind that is of plaster: `inner`)
    } else {
      S.rim(a, 0, -0.7, BLANK); S.plate(a, -0.7, TIMBER);
      S.box(x - 0.03, x + 0.03, at, y + g.wide * g.rise * 0.9, -0.71, -0.66, IRON); if (close) for (let v = 0.5; v < g.high * 0.7; v += 0.75) for (const q of [-0.25, 0.25]) S.box(x + g.wide * (q - 0.19), x + g.wide * (q + 0.19), at + v, at + v + 0.55, -0.71, -0.64, TIMBER);
    }
    // the rings of its arch, one outside the other, on shafts
    const wide = g.splay ?? 0.3, m = wide > 1 ? 4 : wide > 0.5 ? 2 : 1;
    for (let i = 0; i < m; i++) { const r0 = (wide * i) / m, r1 = (wide * (i + 1)) / m, o = 0.12 + 0.07 * i; S.band(over(r0), over(r1), o, i % 2 ? BLANK : TRIM); for (const q of [-1, 1]) { const u = x + q * (g.wide / 2 + (r0 + r1) / 2), w = (r1 - r0) / 2; S.box(u - w, u + w, at, y, 0, o, i % 2 ? BLANK : TRIM); } }
    if (wide > 1) S.box(x - g.wide / 2 - wide - 0.15, x + g.wide / 2 + wide + 0.15, y - 0.18, y + 0.05, 0, 0.5, TRIM);
    for (let i = 0; i < (g.steps ?? 0); i++) S.box(x - g.wide / 2 - 0.8 - 0.35 * i, x + g.wide / 2 + 0.8 + 0.35 * i, at - 0.6 - 0.16 * i, at - 0.16 * i, 0, 0.9 + 0.36 * i, TRIM);
    if (g.frame) {
      // a front of stone: two columns to a side, a beam, the same again round a niche with the man who gave it, a bow over all
      const Y = G + g.frame, mid = at + g.high + 1.3, b = g.wide / 2 + 2.6;
      for (const [f0, f1] of [[at - 0.3, mid], [mid + 0.9, Y - 2.6]]) for (const q of [-1, 1]) { S.box(x + q * (b - 1) - 1, x + q * (b - 1) + 1, f0, f0 + 1.2, 0, 0.7, TRIM); for (const d of [0.45, 1.55]) { const [cx, cz] = S.at(x + q * (b - d), 0.38); S.M.turned(cx, cz, [[0.32, f0 + 1.2], [0.27, f1 - 0.4], [0.4, f1]], close ? 12 : 6, TRIM); } }
      for (const y2 of [mid, Y - 2.6]) { S.box(x - b, x + b, y2, y2 + 0.6, 0, 0.75, TRIM); S.box(x - b - 0.2, x + b + 0.2, y2 + 0.6, y2 + 0.9, 0, 0.95, TRIM); }
      S.plate([[x - b, at - 0.3], [x - b, Y - 2.6], [x + b, Y - 2.6], [x + b, at - 0.3]], 0.03, TRIM, [[...a].map(([u, y]) => [u, Math.max(y, at - 0.25)] as const)]);
      const niche = head(x, 2.4, mid + 1.2, Y - 4.6, 0.5, 8); S.plate(niche, 0.05, ACCENT); S.band(arch(x, 2.4, Y - 4.6, 0.5, 8), arch(x, 3, Y - 4.6, 0.5, 8), 0.3, TRIM);
      const [cx, cz] = S.at(x, 0.42), f0 = mid + 1.25; S.box(x - 0.95, x + 0.95, f0 - 0.1, f0 + 0.15, 0.05, 1.3, TRIM); S.box(x - 0.75, x + 0.75, f0 + 0.15, f0 + 2.6, 0.06, 0.24, IRON); figure(S.M, 'pope', cx, cz, f0 + 0.15, S.e.dx, S.e.dz, Math.min(4.2, (Y - 4.6 - f0) * 1.05), IRON, 1, close);
      const bow = arch(x, 2 * b, Y - 1.7, 0.17, 8); S.plate(bow, 0.6, TRIM); S.rim(bow, 0.6, 0, TRIM, true);
    }
    holes.push(a);
  }
  const r = f.arches, has = (f.gates ?? []).some((g) => L >= g.at + g.wide / 2 + 0.3); // (what ends beside the great door goes on to the corner where there is none)
  if (r && foot !== 'over') for (const x of spots(undefined, r.step, r.from ?? 0, has ? r.to ?? L : L)) {
    const at = lie(x) + 0.04, y = at + r.high - r.wide * r.rise;
    if (!free(x, r.wide, at, at + r.high) || at + r.high > y1 - 0.5 || S.e.gap < 1.6) continue;
    const a = head(x, r.wide, at, y, r.rise, n);
    S.rim(a, 0, -0.7, BLANK); if (!close) S.dark(a, -0.6); // (near by one looks into the walk behind them: `inner`)
    line(arch(x, r.wide, y, r.rise, n), 0.3); holes.push(a);
  }
  if (f.balcony && here(G + f.balcony)) {
    const y = G + f.balcony; S.box(0, L, y - 0.3, y, 0, 0.95, TRIM); S.box(0, L, y + 0.85, y + 1.02, 0.7, 0.95, TRIM);
    for (let u = 0.3, k = 0; u < L; u += 0.34, k++) S.box(u - (k % 9 ? 0.07 : 0.2), u + (k % 9 ? 0.07 : 0.2), y, y + 0.85, 0.74, 0.9, TRIM, false);
    for (let u = 0.8; u < L; u += 1.1) S.box(u - 0.12, u + 0.12, y - 0.75, y - 0.3, 0, 0.7, TRIM);
  }
  if (r?.columns) {
    // half columns between the arches, and flat ones over them
    const all = spots(undefined, r.step, 0, L), gap = all.length > 1 ? all[1] - all[0] : r.step, [s0 = 9, s1 = s0 + 0.9, s2 = 99] = f.strings ?? [], end = Math.min(y1, G + s2);
    for (let i = 0; i <= all.length; i++) {
      const u = Math.min(L - 0.4, Math.max(0.4, (all[0] ?? 0) - gap / 2 + gap * i)), foot0 = lie(u), [cx, cz] = S.at(u, 0.12);
      if (S.e.gap >= 1.6 && foot !== 'over') { S.box(u - 0.62, u + 0.62, foot0 - 0.2, foot0 + 1.1, 0, 0.8, TRIM); S.M.turned(cx, cz, [[0.54, foot0 + 1.1], [0.46, foot0 + 1.35], [0.4, G + s0 - 1.1], [0.46, G + s0 - 1], [0.62, G + s0 - 0.25], [0.62, G + s0]], close ? 14 : 8, BLANK); }
      if (foot === 'foot') continue;
      S.box(u - 0.42, u + 0.42, G + s1, end - 0.7, 0, 0.16, TRIM, false); S.box(u - 0.55, u + 0.55, end - 0.7, end, 0, 0.26, TRIM);
    }
  }
  for (const w of f.rows) {
    const y = G + w.y, rise = w.rise ?? 0.5;
    if (!here(y) || y + w.high > y1 - 0.3) continue;
    for (const x of spots(w.at, w.step ?? 5.4, w.from ?? 0, has ? w.to ?? L : L)) {
      if (!free(x, w.wide + 0.4, y - 0.2, y + w.high + 0.2)) continue;
      if (w.lights > 1 && !w.bare) { holes.push(lights(S, x, w.wide, y, w.high, w.lights, rise, close, !stone, w.gable)); continue; }
      const m = w.lights, one = w.wide / m, wide = m > 1 ? one * 0.8 : w.wide;
      for (let i = 0; i < m; i++) {
        const u = x + one * (i - (m - 1) / 2), top = y + w.high - (rise ? wide * rise : 0), a: P2[] = rise ? head(u, wide, y, top, rise, 4) : [[u - wide / 2, y], [u - wide / 2, y + w.high], [u + wide / 2, y + w.high], [u + wide / 2, y]];
        S.rim(a, 0, -0.38, BLANK); S.plate(a, -0.36, GLASS, [], false, (p, q) => [2 + p - u, q - y]); holes.push(a);
        if (rise) line(arch(u, wide, top, rise, 4), m > 1 ? 0.1 : 0.24); else S.box(u - wide / 2 - 0.15, u + wide / 2 + 0.15, y + w.high, y + w.high + 0.24, 0, 0.07, TRIM);
        if (close && m === 1) for (const q of [-0.17, 0.17]) S.box(u + q * wide - 0.02, u + q * wide + 0.02, y, top, -0.3, -0.27, IRON, false);
      }
      S.box(x - w.wide / 2 - 0.12, x + w.wide / 2 + 0.12, y - 0.16, y, -0.36, 0.12, TRIM);
    }
  }
  for (const y of f.strings ?? []) if (here(G + y)) { let u = 0; for (const [a, b] of [...taken.filter((t) => t[2] < G + y + 0.2 && t[3] > G + y).map((t) => [t[0], t[1]]), ...(S.e.hid ?? []).filter((q) => q[2] < G + y + 0.2 && q[3] > G + y).map((q) => [q[0], q[1]]), [L, L]].sort((p, q) => p[0] - q[0])) { if (a - u > 0.6) S.box(u, a, G + y, G + y + 0.22, 0, 0.16, TRIM); u = Math.max(u, b); } }
  // the arms of those who ruled there, wreathed and painted, or cut in stone
  if (f.arms && close && here(G + f.arms.y)) for (let i = 0; i < f.arms.many; i++) {
    const x = ((i + 0.5 + 0.5 * (roll(h.seed, 170 + i) - 0.5)) * L) / f.arms.many, y = G + f.arms.y + 1.1 * (roll(h.seed, 190 + i) - 0.5), t = 0.34 + 0.16 * roll(h.seed, 210 + i);
    if (!free(x, 2 * t + 0.2, y - t, y + t)) continue;
    const disc = (d: number): P2[] => Array.from({ length: 12 }, (_, k) => [x - d * Math.cos((k * Math.PI) / 6), y + d * Math.sin((k * Math.PI) / 6)] as const);
    if (roll(h.seed, 230 + i) < 0.6) { S.plate(disc(t), 0.05, ACCENT); S.plate(disc(t * 0.72), 0.08, TRIM); S.plate([[x - 0.35 * t, y + 0.4 * t], [x + 0.35 * t, y + 0.4 * t], [x + 0.32 * t, y - 0.1 * t], [x, y - 0.5 * t], [x - 0.32 * t, y - 0.1 * t]], 0.1, IRON); } else S.plate([[x - t, y - 0.8 * t], [x - t, y + 0.8 * t], [x + t, y + 0.8 * t], [x + t, y - 0.8 * t]], 0.06, TRIM);
  }
  // the holes of the scaffold, that the masons never closed
  if (close) for (let y = y0 + 1.6, k = 0; y < y1 - 1.6; y += 1.95, k++) for (let u = 0.9 + 0.8 * ((k * 0.37) % 1); u < L - 0.4; u += 2.6) if (roll(h.seed, k * 40 + Math.round(u)) < 0.6 && free(u, 0.2, y, y + 0.2) && !holes.some((q) => { const b = q.map((p) => p[0]), v = q.map((p) => p[1]); return u > Math.min(...b) - 0.7 && u < Math.max(...b) + 0.7 && y > Math.min(...v) - 0.5 && y < Math.max(...v) + 0.9; })) S.plate([[u - 0.07, y], [u - 0.07, y + 0.17], [u + 0.07, y + 0.17], [u + 0.07, y]], 0.012, IRON);
}

/** A band that follows an arch on a wall which lies back at D. */
const hoop = (S: Side, D: number, a: readonly P2[], b: readonly P2[], o: number, kind: number): void => { S.plate([...b, ...[...a].reverse()], o, kind); S.rim(b, o, D, kind, true); S.rim(a, o, D, kind); };
/** What one sees through the open arches of a known hall, of pale plaster: the walk behind them with its doors and windows, or a vault with steps up to a door and an old
 *  painting over it. False where it has none. */
export function inner(M: Mesh, h: House, top: number): boolean {
  let any = false;
  for (const e of h.edges) {
    const f = h.fort?.hall?.fronts?.filter((q) => turned(looks(e), q.faces) <= (q.within ?? 40)).sort((a, b) => turned(looks(e), a.faces) - turned(looks(e), b.faces) || (a.within ?? 40) - (b.within ?? 40))[0], L = e.L;
    if (!f || L < 3 || e.gap < 1.6) continue;
    const S = new Side(M, e, h.foot, top - h.foot), lie = (u: number): number => e.ga + ((e.gb - e.ga) * u) / L, flat = (u0: number, u1: number, o0: number, o1: number, y: number, up: number, kind: number): void => piece(M, [[u0, o0], [u1, o0], [u1, o1], [u0, o1]].map(([u, o]) => { const q = S.at(u, o); return [q[0], y, q[1]] as [number, number, number]; }), [0, up, 0], kind);
    for (const g of f.gates ?? []) {
      if (!g.deep || L < g.at + g.wide / 2 + 0.3) continue;
      any = true;
      const x = g.at, at = lie(x) + 0.03 + 0.16 * (g.steps ?? 0), y = at + g.high - g.wide * g.rise, a = head(x, g.wide, at, y, g.rise, 10), D = -g.deep, w = g.wide / 2, up = 0.17, many = 5;
      S.rim(a, -0.7, D, BLANK); S.plate(a, D, BLANK); flat(x - w, x + w, 0.02, D + 0.38 * many, at, 1, TRIM);
      for (let i = 0; i < many; i++) S.box(x - w, x + w, at, at + up * (i + 1), D + 0.02, D + 0.38 * (many - i), TRIM);
      const f0 = at + up * many, m = Math.min(2.1, 0.3 * g.wide);
      S.plate(head(x, m, f0, f0 + 1.7, 0.5, 8), D + 0.05, TIMBER); hoop(S, D, arch(x, m, f0 + 1.7, 0.5, 8), arch(x, m + 0.5, f0 + 1.7, 0.5, 8), D + 0.1, ACCENT); for (const q of [-1, 1]) S.plate([[x + q * (m / 2 + 0.125) - 0.125, f0], [x + q * (m / 2 + 0.125) - 0.125, f0 + 1.7], [x + q * (m / 2 + 0.125) + 0.125, f0 + 1.7], [x + q * (m / 2 + 0.125) + 0.125, f0]], D + 0.1, ACCENT);
      S.plate([[x - 0.42 * w, y + 0.12 * w], [x - 0.42 * w, y + 0.6 * w], [x + 0.42 * w, y + 0.6 * w], [x + 0.42 * w, y + 0.12 * w]], D + 0.03, ACCENT); S.plate([[x - 0.36 * w, y + 0.16 * w], [x - 0.36 * w, y + 0.56 * w], [x + 0.36 * w, y + 0.56 * w], [x + 0.36 * w, y + 0.16 * w]], D + 0.05, TRIM);
      for (const q of [-1, 1]) { const u = x + q * (w - 0.25); S.box(u - 0.25, u + 0.25, at, at + 0.5, D + 0.38 * many, -0.8, TRIM); }
    }
    const r = f.arches;
    if (!r || h.far > 0 || Math.hypot(h.x, h.z) > 260) continue;
    // the walk: as far as its arches go, its doors before every second one
    const has = (f.gates ?? []).some((g) => L >= g.at + g.wide / 2 + 0.3), u0 = Math.max(0, r.from ?? 0), u1 = has ? Math.min(L, r.to ?? L) : L, D = -4.2, n = Math.max(1, Math.floor((u1 - u0 + 0.35 * r.step) / r.step)), s = (u1 - u0) / n, low = Math.min(lie(u0), lie(u1)) - 0.3, high = Math.max(lie(u0), lie(u1)) + r.high + 0.35;
    if (u1 - u0 < 3) continue;
    any = true;
    S.plate([[u0, low], [u0, high], [u1, high], [u1, low]], D, BLANK); flat(u0, u1, -0.7, D, high, -1, BLANK);
    for (let i = 0; i < n; i++) { const a = u0 + s * i, y = lie(a + s / 2) + 0.04; flat(a, a + s, 0.02, D, y, 1, TRIM); }
    for (const [u, q] of [[u0 + 0.02, 1], [u1 - 0.02, -1]]) piece(M, [[-0.7, low], [D, low], [D, high], [-0.7, high]].map(([o, y]) => { const c = S.at(u, o); return [c[0], y, c[1]] as [number, number, number]; }), [e.dx * q, 0, e.dz * q], BLANK);
    for (let i = 0; i < n; i++) {
      const x = u0 + s * (i + 0.5), y = lie(x) + 0.04, w = Math.min(2.6, 0.6 * r.wide), shop = i % 2 === 1, t = y + Math.min(3.6, 0.62 * r.high) - w / 2, a = head(x, w, y, t, 0.5, 6);
      S.plate(a, D + 0.05, shop ? GLASS : TIMBER, [], false, shop ? (u, v) => [2 + u - x, v - y] : undefined); hoop(S, D, arch(x, w, t, 0.5, 6), arch(x, w + 0.5, t, 0.5, 6), D + 0.12, ACCENT);
      for (const q of [-1, 1]) S.box(x + q * (w / 2 + 0.12) - 0.12, x + q * (w / 2 + 0.12) + 0.12, y, t, D, D + 0.12, ACCENT);
      if (shop) { S.box(x - 0.04, x + 0.04, y, t + w / 2 - 0.05, D + 0.04, D + 0.1, TIMBER); S.box(x - w / 2, x + w / 2, y, y + 0.6, D + 0.04, D + 0.12, TIMBER); S.box(x - w / 2, x + w / 2, t - 0.06, t + 0.06, D + 0.04, D + 0.1, TIMBER); }
      if (i) { const c = u0 + s * i; S.box(c - 0.3, c + 0.3, high - 0.5, high, D, -0.7, TRIM); } // (the arch that carries the vault from pier to pier)
      if (i % 2) { const [cx, cz] = S.at(x, D / 2 - 0.3); M.box(cx, cz, 1, 0, 0.015, 0.015, high - 1.5, high, IRON); M.turned(cx, cz, [[0.16, high - 2.1], [0.24, high - 1.6], [0.05, high - 1.45]], 6, IRON); }
    }
  }
  return any;
}

/** The wall of the floor that stands out on them, from `y` to `top`, a small window in it over every second arch. */
export function walk(M: Mesh, ring: ArrayLike<number>, y: number, top: number, close: boolean): void {
  for (let i = 0, m = ring.length; i < m; i += 2) {
    const j = (i + 2) % m, L = Math.hypot(ring[j] - ring[i], ring[j + 1] - ring[i + 1]);
    if (L < 0.05) continue;
    const S = new Side(M, { x: ring[i], z: ring[i + 1], dx: (ring[j] - ring[i]) / L, dz: (ring[j + 1] - ring[i + 1]) / L, L } as Edge, y, top - y), n = L > 5 ? Math.round(L / 3.4) : 0, holes: P2[][] = [], foot = y + (top - y) * 0.34;
    for (let k = 0; k < n; k++) {
      const x = ((k + 0.5) * L) / n, a = head(x, 0.95, foot, foot + 1.35, 0.5, close ? 5 : 3);
      S.rim(a, 0, -0.35, BLANK); S.plate(a, -0.35, GLASS, [], false, (u, v) => [2 + u - x, v - foot]); holes.push(a);
      if (close) S.band(arch(x, 0.97, foot + 1.35, 0.5, 5), arch(x, 1.45, foot + 1.35, 0.5, 5), 0.07, BLANK);
    }
    S.plate([[0, y], [0, top], [L, top], [L, y]], 0, BLANK, holes); S.box(0, L, foot - 0.2, foot, 0, 0.1, TRIM);
  }
}

/** Small pointed arches on brackets, under what stands out from a wall by `out` at the height y; `wide` is its outline, corner for corner. */
export function machicoulis(M: Mesh, ring: ArrayLike<number>, wide: ArrayLike<number>, out: number, y: number, tall: number, step = 1.1, kind = BLANK): void {
  for (let i = 0, m = ring.length; i < m; i += 2) {
    const j = (i + 2) % m, L = Math.hypot(ring[j] - ring[i], ring[j + 1] - ring[i + 1]);
    if (L < 0.4) continue;
    const e = { x: ring[i], z: ring[i + 1], dx: (ring[j] - ring[i]) / L, dz: (ring[j + 1] - ring[i + 1]) / L, L } as Edge, S = new Side(M, e, y - 20, 20), n = Math.max(1, Math.round(L / step)), s = L / n, rise = Math.min(0.6, (0.52 * tall) / (0.7 * s)) /* (never through its own top) */, along = (k: number): number => (wide[k] - ring[i]) * e.dx + (wide[k + 1] - ring[i + 1]) * e.dz, a0 = along(i), a1 = along(j); // (from corner to corner of what they carry)
    const p: P2[] = [[a0, y], [a1, y], [a1, y - tall]];
    for (let k = n - 1; k >= 0; k--) { const a = arch(s * (k + 0.5), s * 0.7, y - tall * 0.6, rise, 3); p.push([s * (k + 0.85), y - tall], ...[...a].reverse(), [s * (k + 0.15), y - tall]); }
    p.push([a0, y - tall]);
    S.plate(p, out, kind);
    for (const [a, b] of [[a0, 0], [L, a1]]) if (b - a > 0.05) S.box(a, b, y - tall, y - tall + 0.06, 0, out, kind);
    for (let k = 0; k < n; k++) S.rim([[s * (k + 0.15), y - tall], ...arch(s * (k + 0.5), s * 0.7, y - tall * 0.6, rise, 3), [s * (k + 0.85), y - tall]], out, 0, kind);
    for (let k = 0; k <= n; k++) { const a = Math.max(0, s * (k - 0.15)), b = Math.min(L, s * (k + 0.15)); if (b - a > 0.05) S.box(a, b, y - tall - 0.35, y - tall, 0, out * 0.6, kind); }
  }
}

/** A wall of a family's tower: nothing on it but the holes its builders' beams left, by twos, and here and there a slit. */
export function towerwall(M: Mesh, h: House, e: Edge, top: number, foot: 'foot' | 'over' | '' = ''): void {
  const L = e.L, low = foot === 'over' ? h.ground + h.fort!.hall!.foot!.to : h.foot, S = new Side(M, e, low, top - low);
  if (L < 0.05) return;
  S.plate([[0, low], [0, top], [L, top], [L, low]], 0, BLANK);
  if (h.far > 0 || L < 2) return;
  const hole = (x: number, y: number, w: number, t: number): void => S.dark([[x - w / 2, y], [x - w / 2, y + t], [x + w / 2, y + t], [x + w / 2, y]], 0.012);
  if (h.fort?.bells) { // (a hall's own: a slit to a floor)
    for (let y = Math.max(h.ground + 11, low + 4), i = 0; y < top - 4; y += 8.6, i++) hole(L * (i & 1 ? 0.44 : 0.56), y, 0.36, 1.25);
    for (let y = Math.max(h.ground + 9, low + 2), i = 0; y < top - 1.4; y += 3.9, i++) for (const q of [0.2, 0.8]) hole(L * q + 0.12 * Math.sin(i * 7.3 + q * 9 + e.x), y, 0.14, 0.16);
    return;
  }
  for (let y = h.ground + 5.2, i = 0; y < top - 1.2; y += 2.15, i++) for (const q of [0.22, 0.78]) hole(L * q + 0.12 * Math.sin(i * 7.3 + q * 9 + e.x), y + 0.1 * Math.sin(i * 3.1 + e.z), 0.2, 0.22);
  for (let y = h.ground + 11, i = 0; y < top - 5; y += 9.5, i++) hole(L * (i & 1 ? 0.42 : 0.56), y, 0.32, 1.3);
}

/** Shops in a hill town of stone: round arches in the wall that its masons left there for a workshop, closed with dark wood and glass. From `u0` to `u1` along the wall, up to `top`. */
export function botteghe(M: Mesh, h: House, e: Edge, u0: number, u1: number, units: number, first: number, top: number): void {
  const S = new Side(M, e, h.foot, Math.max(top - h.foot, 1)), W = (u1 - u0) / units, holes: P2[][] = [], close = h.far < 1 && Math.hypot(h.x, h.z) < 240, m = Math.max(1, Math.round(W / 3.5)), s = W / m;
  for (let i = 0; i < units * m; i++) {
    const x = u0 + s * (i + 0.5), at = e.ga + ((e.gb - e.ga) * x) / e.L + 0.03, w = Math.min(2.3, s * 0.62) * (0.88 + 0.12 * roll(h.seed, 250 + i)), high = Math.min(first - 0.5 - at, 1.75 + w / 2), rise = high - 1.75 >= w * 0.49 ? 0.5 : 0.28, t = at + high - w * rise, door = i % m === (m >> 1);
    if (high < 1.9 || w < 0.9) continue;
    const a = head(x, w, at, t, rise, close ? 8 : 4), D = -0.42;
    S.rim(a, 0, D, BLANK); S.plate(a, D, GLASS, [], false, (u, v) => [2 + u - x, v - at]); holes.push(a);
    S.band(arch(x, w, t, rise, close ? 8 : 4), arch(x, w + 0.56, t, (w * rise + 0.28) / (w + 0.56), close ? 8 : 4), 0.035, TRIM);
    // its frame: posts, a beam where the arch begins, boards to the knee; one half of a door stands in the middle one
    const bar = (a0: number, a1: number, y0: number, y1: number, o = 0.07): void => S.box(x + a0, x + a1, y0, y1, D, D + o, TIMBER, false);
    bar(-w / 2, w / 2, t - 0.05, t + 0.05); bar(-w / 2, -w / 2 + 0.08, at, t); bar(w / 2 - 0.08, w / 2, at, t); bar(-0.03, 0.03, at, at + high - 0.06);
    if (door) { bar(-0.5, -0.42, at, t); bar(0.42, 0.5, at, t); bar(-0.5, 0.5, at, at + 0.3); if (close) S.box(x + 0.1, x + 0.13, at + 0.95, at + 1.2, D + 0.07, D + 0.12, IRON); }
    for (const q of door ? [[-w / 2, -0.5], [0.5, w / 2]] : [[-w / 2, w / 2]]) if (q[1] - q[0] > 0.1) bar(q[0], q[1], at, at + 0.62, 0.09);
    S.box(x - w / 2 - 0.05, x + w / 2 + 0.05, at - 0.25, at + 0.03, D, 0.12, TRIM);
  }
  S.plate([[u0, h.foot], [u0, first], [u1, first], [u1, h.foot]], 0, BLANK, holes);
}

/** The open chapel at such a hall's foot: an arch of marble in every side that no house stands against, a cornice, a low roof of lead. Gives its height. */
export function openchapel(M: Mesh, h: House, top: number): number {
  if (h.fort?.bays) return loggia(M, h, top);
  const p = h.rings[0], low = h.foot, floor = h.ground + 0.25, deep = 0.9;
  for (const e of h.edges) {
    const S = new Side(M, e, low, top - low), L = e.L, box: P2[] = [[0, low], [0, top], [L, top], [L, low]];
    if (L < 0.05) continue;
    if (e.beside > h.ground + 3 || L < 2.6) { S.plate(box, 0, BLANK); S.plate(box, -0.32, BLANK, [], true); continue; }
    const pier = Math.min(1.7, L * 0.2), w = L - 2 * pier, crown = top - Math.min(1, 0.1 * (top - floor)), spring = Math.max(floor + 1.5, crown - w / 2), g = head(L / 2, w, floor, spring, Math.min(0.5, (crown - spring) / w), 9);
    S.plate(box, 0, BLANK, [g]); S.plate(box, -deep, BLANK, [g], true); S.rim(g, 0, -deep, BLANK);
    const ring = (by: number): P2[] => arch(L / 2, w + 2 * by, spring, 0.5, 9);
    if (crown - spring > w * 0.49) { S.band(ring(0), ring(0.36), 0.13, TRIM); S.band(ring(0.12), ring(0.24), 0.18, TRIM); }
    // its piers, in three storeys with a saint in a niche of each of the lower two; at a corner the mouldings of both sides meet
    for (const right of [false, true]) {
      const u = right ? L - pier / 2 : pier / 2, band = (y0: number, y1: number, out: number): void => S.box(right ? L - pier + 0.04 : -out, right ? L + out : pier - 0.04, y0, y1, 0, out, TRIM);
      band(low, floor + 0.7, 0.3);
      for (const t of [0.33, 0.6, 0.84]) { const y = floor + (top - floor) * t; band(y, y + 0.12, 0.14); band(y + 0.12, y + 0.24, 0.24); }
      for (const t of [0.12, 0.39]) {
        const y = floor + (top - floor) * t, m = Math.min(0.85, pier * 0.5), tall = Math.min(1.25, (top - floor) * 0.14), q = head(u, m, y, y + tall, 0.6, 4);
        S.plate(q, 0.015, ACCENT); S.band(arch(u, m, y + tall, 0.6, 4), arch(u, m + 0.22, y + tall, (m * 0.6 + 0.11) / (m + 0.22), 4), 0.14, TRIM);
        if (h.far < 1) { const [a, b] = S.at(u, 0.1), k = tall / 1.25; M.turned(a, b, [[0.17, y], [0.19, y + 0.12], [0.15, y + 0.6 * k], [0.19, y + 1.05 * k], [0.13, y + 1.2 * k], [0.06, y + 1.24 * k], [0.1, y + 1.34 * k], [0.09, y + 1.48 * k], [0, y + 1.55 * k]], 8, TRIM); }
      }
    }
    // a low wall between them, open in the middle of the side that people come to
    const gate = e.face === 3 && L > 5 ? w * 0.22 : 0;
    for (const [a, b] of gate ? [[pier, L / 2 - gate], [L / 2 + gate, L - pier]] : [[pier, L - pier]]) S.box(a, b, low, floor + 1.15, -0.65, -0.3, TRIM);
  }
  M.level([Array.from(p)], floor, TRIM); M.level([Array.from(p)], top - 0.45, TRIM, false);
  // the cornice, and the roof that runs up behind it
  const n = p.length, c = [h.x, h.z];
  for (const e of h.edges) if (e.beside <= h.ground + 3 && e.L > 0.4) { for (const [y0, y1, out] of [[-0.05, 0.45, 0.16], [0.45, 0.75, 0.32], [0.75, 1.1, 0.62]]) M.ledge([e.x - e.dx * out, e.z - e.dz * out], [e.x + e.dx * (e.L + out), e.z + e.dz * (e.L + out)], top + y0, top + y1, out); }
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, x = p[i], z = p[i + 1], X = p[j], Z = p[j + 1], L = Math.hypot(X - x, Z - z), nx = -(Z - z) / L, nz = (X - x) / L, run = Math.abs((c[0] - x) * nx + (c[1] - z) * nz) || 1, l = Math.hypot(1.4, run), k = M.K.n;
    M.corner(x, top + 1.05, z, (nx * 1.4) / l, run / l, (nz * 1.4) / l, 300, 300, LEVEL, 0); M.corner(X, top + 1.05, Z, (nx * 1.4) / l, run / l, (nz * 1.4) / l, 300 + L, 300, LEVEL, 0); M.corner(c[0], top + 2.45, c[1], (nx * 1.4) / l, run / l, (nz * 1.4) / l, 300 + L / 2, 300 + run, LEVEL, 0);
    M.tri(k, k + 1, k + 2);
  }
  return top + 2.45;
}

/** What an open chapel or a loggia has in it: walls of pale plaster, an altar under a painting, or men of marble on their blocks. */
export function furnished(M: Mesh, h: House, top: number): boolean {
  const bays = !!h.fort?.bays, floor = h.ground + (bays ? 0.5 : 0.25), roof = top - (bays ? 0.21 * (top - floor) : 0.5), shut = h.edges.filter((e) => e.L > 2 && (bays ? e.beside > h.ground + 3 || e.gap < 5 || e.L < 3.5 : e.beside > h.ground + 3)), free = h.edges.filter((e) => e.L > 5 && !shut.includes(e)).sort((a, b) => b.L - a.L)[0];
  for (const e of shut) new Side(M, e, h.foot, top - h.foot).plate([[0.35, floor], [0.35, roof], [e.L - 0.35, roof], [e.L - 0.35, floor]], bays ? -0.45 : -0.37, BLANK, [], true);
  if (!free) return shut.length > 0;
  if (bays) {
    const S = new Side(M, free, h.foot, top - h.foot), n = Math.max(1, Math.round(free.L / 5.2)); // (the Rape of the Sabine Women, Perseus, lions, women of Rome along the wall)
    for (let i = 0; i < n; i++) { const [x, z] = S.at((free.L * (i + 0.5)) / n, i % 2 ? -4.2 : -2.6), y = floor + 0.02; M.box(x, z, free.dx, free.dz, 0.7, 0.7, y, y + 0.25, TRIM); M.box(x, z, free.dx, free.dz, 0.52, 0.52, y + 0.25, y + 1.55, TRIM); M.box(x, z, free.dx, free.dz, 0.62, 0.62, y + 1.55, y + 1.7, TRIM); figure(M, 'hero', x, z, y + 1.7, free.dx, free.dz, 3.1, TRIM, i % 2 ? -1 : 1); }
    return true;
  }
  // the wall across from its mouth has the altar
  const e = shut.reduce<Edge | null>((a, b) => (b.dx * free.dx + b.dz * free.dz < -0.6 && (!a || b.L > a.L) ? b : a), null);
  if (!e) return shut.length > 0;
  const S = new Side(M, e, h.foot, top - h.foot), x = e.L / 2, w = Math.min(4.2, e.L * 0.62), y = floor + 2.1, t = Math.min(roof - 0.5, floor + 6.6) - w / 2, back = (p: P2[], o: number, k: number): void => S.plate(p, o, k, [], true);
  back(head(x, w + 0.5, y - 0.25, t, 0.5, 10), -0.42, TRIM); back(head(x, w, y, t, 0.5, 10), -0.46, ACCENT);
  // (the Virgin with saints to her left and right, gold round their heads)
  for (const [u, k] of [[0, 1.25], [-0.27, 1], [0.27, 1], [-0.42, 0.85], [0.42, 0.85]]) { const c = x + u * w, H = 1.9 * k, W = 0.3 * k; back([[c - W, y + 0.15], [c - 0.55 * W, y + 0.75 * H], [c + 0.55 * W, y + 0.75 * H], [c + W, y + 0.15]], -0.49, IRON); back(Array.from({ length: 10 }, (_, i) => [c - 0.24 * k * Math.cos((i * Math.PI) / 5), y + 0.87 * H + 0.24 * k * Math.sin((i * Math.PI) / 5)] as const), -0.5, TRIM); }
  const [ax, az] = S.at(x, -1.1); M.box(ax, az, e.dx, e.dz, 1.5, 0.5, floor, floor + 1.05, TRIM); M.box(ax, az, e.dx, e.dz, 1.65, 0.62, floor + 1.05, floor + 1.2, TRIM); for (const u of [-1, 1]) { const [cx, cz] = S.at(x + u, -0.95); M.turned(cx, cz, [[0.09, floor + 1.2], [0.03, floor + 1.35], [0.03, floor + 1.85], [0, floor + 1.95]], 6, IRON); }
  return true;
}

/** A loggia: round arches on piers bundled of shafts, shields between them, a cornice on small arches and a parapet of stone. */
function loggia(M: Mesh, h: House, top: number): number {
  const p = h.rings[0], low = h.foot, floor = h.ground + 0.5, tall = top - floor, eaves = floor + tall * 0.87, shut = (e: Edge): boolean => e.beside > h.ground + 3 || e.gap < 5 || e.L < 3.5;
  for (const e of h.edges) {
    const S = new Side(M, e, low, top - low), L = e.L, box: P2[] = [[0, low], [0, eaves], [L, eaves], [L, low]];
    if (L < 0.05) continue;
    if (shut(e)) { S.plate(box, 0, BLANK); S.plate(box, -0.4, BLANK, [], true); continue; }
    const n = Math.max(1, Math.round((L - 0.1 * tall) / (0.66 * tall))), span = L / n, pier = Math.min(0.2 * span, 0.09 * tall), w = span - 2 * pier, spring = Math.max(floor + 2.2, floor + tall * 0.72 - w / 2), holes = Array.from({ length: n }, (_, i) => head(span * (i + 0.5), w, floor, spring, Math.min(0.5, (floor + tall * 0.74 - spring) / w), 10));
    S.plate([[0, floor], [0, eaves], [L, eaves], [L, floor]], 0, BLANK, holes); S.plate([[0, floor], [0, eaves], [L, eaves], [L, floor]], -1.1, BLANK, holes, true);
    holes.forEach((g, i) => {
      const x = span * (i + 0.5), ring = (by: number): P2[] => arch(x, w + 2 * by, spring, 0.5, 10); S.rim(g, 0, -1.1, BLANK); if (floor + tall * 0.74 - spring > 0.49 * w) { S.band(ring(0), ring(0.05 * w), 0.14, TRIM); S.band(ring(0.05 * w), ring(0.08 * w), 0.22, TRIM); }
      for (const q of [-1, 1]) for (const [d, o] of [[0.35, 0.1], [1, 0.18]]) { const [a, b] = S.at(x + q * (w / 2 + pier * d * 0.9), o); M.turned(a, b, [[0.3 * pier, floor], [0.3 * pier, floor + 0.5], [0.22 * pier, floor + 0.7], [0.22 * pier, spring - 0.09 * tall], [0.34 * pier, spring - 0.02 * tall], [0.36 * pier, spring]], h.far < 1 ? 10 : 6, TRIM); }
      if (i) { const u = span * i, y = spring + 0.32 * w, r = 0.05 * w; S.plate([[u - r, y + r], [u + r, y + r], [u + r, y], [u, y - 1.2 * r], [u - r, y]], 0.12, TRIM); }
    });
    for (let i = 0; i <= n; i++) { const u = Math.min(L, Math.max(0, span * i)), a = Math.max(-0.12, u - pier), b = Math.min(L + 0.12, u + pier); S.box(a, b, low, floor + 0.35, -1.2, 0.25, TRIM); S.box(a, b, spring - 0.02 * tall, spring + 0.03 * tall, -1.15, 0.28, TRIM); }
    for (let i = 0; i < 3; i++) S.box(-0.4 * (3 - i), L + 0.4 * (3 - i), low, h.ground + 0.17 * (i + 1), 0, 0.4 * (3 - i), TRIM);
  }
  M.level([Array.from(p)], floor, TRIM); M.level([Array.from(p)], floor + tall * 0.8, BLANK, false);
  const w = Array.from(p); // the cornice, and the parapet over it
  for (const e of h.edges) { const S = new Side(M, e, low, top - low), out = shut(e) ? 0 : 0.6; if (e.L < 0.05) continue; if (out) { for (let u = 0.4; u < e.L; u += 0.95) S.box(u - 0.14, u + 0.14, eaves - 0.55, eaves, 0, 0.45, TRIM); S.box(-0.5, e.L + 0.5, eaves, eaves + 0.35, -0.3, out, TRIM); S.box(-0.3, e.L + 0.3, eaves + 0.35, eaves + 0.75, -0.3, 0.3, BLANK); if (out) for (let u = -0.1, k = 0; u < e.L + 0.2; u += 0.55, k++) S.box(u - (k % 6 ? 0.1 : 0.27), u + (k % 6 ? 0.1 : 0.27), eaves + 0.7, top - 0.15, -0.1, 0.18, BLANK); else S.box(-0.3, e.L + 0.3, eaves + 0.7, top - 0.2, -0.3, 0.3, BLANK); S.box(-0.4, e.L + 0.4, top - 0.2, top, -0.4, 0.42, TRIM); } else S.plate([[0, eaves], [0, top], [e.L, top], [e.L, eaves]], 0, BLANK); }
  M.level([w], eaves + 0.5, LEVEL);
  return top;
}

/** What stands before a hall (moots-known.ts): steps like a fan with a terrace and a balcony over arches beside them, or a fountain. Gives its height. */
export function extra(M: Mesh, h: House, x: Extra): number {
  const low = h.foot, a = (x.faces * Math.PI) / 180, nx = Math.sin(a), nz = -Math.cos(a), G = h.ground;
  if (x.is === 'basin') {
    const c = [h.x, h.z] as const, tub = (r: number, y0: number, y1: number, n: number): void => {
      M.turned(c[0], c[1], [[r + 0.18, y0], [r + 0.18, y0 + 0.25], [r, y0 + 0.32], [r, y1 - 0.3], [r + 0.16, y1 - 0.2], [r + 0.16, y1], [r - 0.18, y1], [r - 0.18, y1 - 0.35]], n, BLANK);
      M.level([Array.from({ length: n }, (_, i) => [c[0] + (r - 0.16) * Math.cos((-i * 2 * Math.PI) / n), c[1] + (r - 0.16) * Math.sin((-i * 2 * Math.PI) / n)]).flat()], y1 - 0.22, ACCENT);
      for (let i = 0; i < n; i++) { const t = (i * 2 * Math.PI) / n, d = r * Math.cos(Math.PI / n) + 0.02, m = t + Math.PI / n, w = r * Math.sin(Math.PI / n) * 0.72, px = c[0] + Math.cos(m) * d, pz = c[1] + Math.sin(m) * d, ex = -Math.sin(m), ez = Math.cos(m); M.upright(px + ex * w, pz + ez * w, px - ex * w, pz - ez * w, y0 + 0.45, y1 - 0.42, y1 - 0.42, BLANK); M.turned(c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r, [[0.13, y0 + 0.3], [0.1, y0 + 0.45], [0.1, y1 - 0.45], [0.15, y1 - 0.3]], 6, TRIM); }
    };
    for (let i = 0; i < 5; i++) { const r = x.r - 0.42 * i, y = G + 0.2 * (i + 1); M.turned(c[0], c[1], [[r, i ? y - 0.22 : low], [r, y], [r - 0.44, y]], 24, i % 2 ? TRIM : BLANK); }
    M.level([Array.from({ length: 24 }, (_, i) => [c[0] + (x.r - 2.1) * Math.cos((-i * Math.PI) / 12), c[1] + (x.r - 2.1) * Math.sin((-i * Math.PI) / 12)]).flat()], G + 1, BLANK);
    tub(x.r - 2.5, G + 1, G + 2.5, 25); for (let i = 0; i < 12; i++) { const t = (i * Math.PI) / 6; M.turned(c[0] + 2.4 * Math.cos(t), c[1] + 2.4 * Math.sin(t), [[0.16, G + 1.5], [0.16, G + 3.1]], 6, BLANK); }
    tub(x.r - 3.8, G + 3.1, G + 4.3, 12);
    M.turned(c[0], c[1], [[0.34, G + 4], [0.28, G + 5.1], [0.5, G + 5.3], [1.25, G + 5.75], [1.32, G + 5.95], [1.2, G + 5.95], [0.4, G + 5.7]], 18, IRON);
    // three women back to back carry a jar
    for (const t of [0, 2.09, 4.19]) M.turned(c[0] + 0.2 * Math.cos(t), c[1] + 0.2 * Math.sin(t), [[0.17, G + 5.6], [0.14, G + 6.05], [0.1, G + 6.3], [0.15, G + 6.55], [0.13, G + 6.68], [0.045, G + 6.74], [0.045, G + 6.8], [0.085, G + 6.88], [0.085, G + 6.96], [0, G + 7.04]], 9, IRON);
    M.turned(c[0], c[1], [[0.05, G + 6.9], [0.2, G + 7.1], [0.24, G + 7.25], [0.1, G + 7.42], [0, G + 7.5]], 10, IRON);
    return G + 7.5;
  }
  if (x.is === 'giant') {
    const c = [h.x, h.z] as const, ring = (r: number): number[] => Array.from({ length: 8 }, (_, i) => [c[0] + r * Math.cos((-i * Math.PI) / 4), c[1] + r * Math.sin((-i * Math.PI) / 4)]).flat();
    M.turned(c[0], c[1], [[x.r, low], [x.r, G + 0.22], [x.r - 0.5, G + 0.22]], 8, BLANK); M.turned(c[0], c[1], [[x.r - 0.5, G + 0.2], [x.r - 0.6, G + 1.05], [x.r - 0.42, G + 1.2], [x.r - 0.42, G + 1.38], [x.r - 0.95, G + 1.38], [x.r - 0.95, G + 0.8]], 8, BLANK); M.level([ring(x.r - 0.9)], G + 1.05, ACCENT);
    // (bronze gods and satyrs sit round its rim)
    for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4, px = c[0] + (x.r - 0.7) * Math.cos(t), pz = c[1] + (x.r - 0.7) * Math.sin(t); M.turned(px, pz, i & 1 ? [[0.42, G + 1.38], [0.36, G + 1.7], [0.2, G + 2], [0.26, G + 2.35], [0.1, G + 2.55], [0.14, G + 2.75], [0, G + 2.88]] : [[0.24, G + 1.38], [0.18, G + 1.7], [0.24, G + 2], [0.08, G + 2.12], [0.12, G + 2.3], [0, G + 2.4]], 8, IRON); }
    M.box(c[0], c[1], nx, nz, 1.9, 1.3, G + 0.9, G + 1.6, BLANK); giant(M, c[0], c[1], G + 1.4, -nz, nx, 1);
    return G + 8.6;
  }
  // `at` is the door's foot on the wall; u runs to the right along it
  const L = x.left ?? x.r, R = x.right ?? x.r, mid = h.edges.map((e) => [e.x, e.z] as const), far = mid.reduce((p, q) => ((q[0] * nz - q[1] * nx) < (p[0] * nz - p[1] * nx) ? q : p)), wall = Math.min(...mid.map((q) => q[0] * nx + q[1] * nz)) - 0.05, along = far[0] * nz - far[1] * nx + L, ox = nz * along + nx * wall, oz = -nx * along + nz * wall, top = G + x.high;
  const S = new Side(M, { x: ox - nz * L, z: oz + nx * L, dx: nz, dz: -nx, L: L + R } as Edge, low, top + 4 - low), n = Math.round(x.high / 0.25) + 3, r0 = 2.5;
  for (let i = 0; i < n; i++) {
    const r = r0 + ((x.r - r0) * i) / (n - 4), y = top - 0.25 * i, half = Array.from({ length: 15 }, (_, k) => { const t = (Math.PI * k) / 14; const [a_, b_] = S.at(L - r * Math.cos(t), r * Math.sin(t)); return [a_, b_] as const; });
    if (y < low) break;
    for (let k = 0; k < 14; k++) M.upright(half[k + 1][0], half[k + 1][1], half[k][0], half[k][1], y - 0.27, y, y, BLANK);
    const flat = half.flat(), back = Array.from({ length: 15 }, (_, k) => [flat[28 - 2 * k], flat[29 - 2 * k]]).flat();
    let s = 0; for (let k = 0, j = 28; k < 30; j = k, k += 2) s += flat[j] * flat[k + 1] - flat[k] * flat[j + 1];
    M.level([s > 0 ? back : flat], y - (i ? 0 : 0.01), i % 5 === 4 ? TRIM : BLANK);
  }
  // the terrace to the left, panels of rose between white posts round it
  const rail = (u0: number, u1: number, o: number, y0: number, y1: number): void => { const m = Math.max(1, Math.round(Math.abs(u1 - u0) / 1.1)); for (let k = 0; k < m; k++) { const a0 = u0 + ((u1 - u0) * k) / m, a1 = u0 + ((u1 - u0) * (k + 1)) / m, b0 = y0 + ((y1 - y0) * k) / m, b1 = y0 + ((y1 - y0) * (k + 1)) / m, q: P2[] = [[a0, b0], [a0, b0 + 0.8], [a1, b1 + 0.8], [a1, b1]]; S.plate(q, o, TRIM); S.plate(q, o - 0.18, TRIM, [], true); S.box(a0 - 0.07, a0 + 0.07, b0, b0 + 0.95, o - 0.22, o + 0.04, BLANK); const c: P2[] = [[a0, b0 + 0.8], [a0, b0 + 0.95], [a1, b1 + 0.95], [a1, b1 + 0.8]]; S.plate(c, o + 0.05, BLANK); S.plate(c, o - 0.23, BLANK, [], true); piece(M, [[a0, o + 0.05, b0], [a1, o + 0.05, b1], [a1, o - 0.23, b1], [a0, o - 0.23, b0]].map(([u, d, v]) => { const p = S.at(u, d); return [p[0], v + 0.95, p[1]] as [number, number, number]; }), [0, 1, 0], BLANK); } };
  const deep = 3.2;
  S.box(0, L - r0, low, top, 0, deep, BLANK); rail(0.1, L - r0 - 0.1, deep, top, top);
  { const [ax, az] = S.at(0, 0), [bx, bz] = S.at(0, deep); for (const [y0, y1, k] of [[top, top + 0.8, TRIM], [top + 0.8, top + 0.95, BLANK]] as const) M.upright(ax, az, bx, bz, y0, y1, y1, k), M.upright(bx, bz, ax, az, y0, y1, y1, k); }
  if (R > x.r + 6) {
    // a stair up along the wall, and the balcony it leads to on round arches in stripes of rose and white
    const u0 = L + r0, u1 = u0 + 6.2, up = 2.6, m = 16, y1 = top + up, b = R + L, k = Math.max(1, Math.round((b - u1) / 4.5)), span = (b - u1) / k, w = span * 0.84;
    S.plate([[u0, low], [u0, top], [u1, y1], [u1, low]], deep, BLANK);
    for (let i = 0; i < m; i++) { const a0 = u0 + ((u1 - u0) * i) / m, y = top + (up * (i + 1)) / m; S.box(a0, a0 + (u1 - u0) / m + 0.02, y - 0.3, y, 0, deep, BLANK, false); }
    rail(u0, u1, deep, top + 0.15, y1 + 0.15); rail(u1, b - 0.05, deep, y1, y1);
    const spring = y1 - 0.6 - w / 2, holes = Array.from({ length: k }, (_, i) => head(u1 + span * (i + 0.5), w, low, spring, 0.5, 9)), box: P2[] = [[u1, low], [u1, y1], [b, y1], [b, low]];
    S.plate(box, deep, BLANK, holes); S.plate(box, deep - 0.5, BLANK, holes, true);
    holes.forEach((q, i) => { S.rim(q, deep, deep - 0.5, BLANK); const c = u1 + span * (i + 0.5), A = arch(c, w, spring, 0.5, 9), B = arch(c, w + 0.7, spring, 0.5, 9); for (let j = 0; j + 1 < A.length; j++) S.plate([A[j], B[j], B[j + 1], A[j + 1]], deep + 0.03, j % 2 ? TRIM : BLANK); });
    { const [ax, az] = S.at(b, deep), [bx, bz] = S.at(b, 0); M.upright(ax, az, bx, bz, spring + 0.5, y1, y1, BLANK); for (const [f0, f1, c] of [[y1, y1 + 0.8, TRIM], [y1 + 0.8, y1 + 0.95, BLANK]] as const) M.upright(ax, az, bx, bz, f0, f1, f1, c), M.upright(bx, bz, ax, az, f0, f1, f1, c); }
    const flat = [S.at(u1, 0), S.at(b, 0), S.at(b, deep), S.at(u1, deep)]; piece(M, flat.map((q) => [q[0], y1, q[1]] as [number, number, number]), [0, 1, 0], BLANK); piece(M, flat.map((q) => [q[0], y1 - 0.35, q[1]] as [number, number, number]), [0, -1, 0], BLANK);
    for (let i = 0; i <= k; i++) { const u = Math.min(b - 0.3, Math.max(u1 + 0.3, u1 + span * i)), [cx, cz] = S.at(u, deep - 0.25); M.turned(cx, cz, [[0.42, low], [0.42, spring - 3.2], [0.34, spring - 3], [0.32, spring - 0.45], [0.5, spring - 0.1], [0.5, spring + 0.1]], 12, BLANK); }
  }
  return top + 4;
}
