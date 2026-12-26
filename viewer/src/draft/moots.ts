// THE TOWN HALLS AND CASTLES OF ITALY'S FREE TOWNS, 1200 to 1400, wall by wall: a foot of stone with pointed or round arches, over it one to three rows of windows of
// two or three lights on thin columns under one arch, small arches on brackets under the battlements. Left to the kit's houses they were tenements of sixty sash windows,
// with washing and machines for cool air. As photocopy/communes.py tells them by region; the sizes are those of Siena's (photocopy/marvels/siena.py), and grow and
// shrink with the wall. And the open chapel that stands at such a hall's foot.
import { ACCENT, BLANK, IRON, LEVEL, TIMBER, TRIM, cut, type Mesh } from './houses-mesh';
import { roll, type Edge, type Grid, type House } from './houses-raise';

/** Brick on a foot of travertine, in and round Siena; brown stone all over, in the hills; brick over open halls, on the plain of the Po. */
export type Way = 'siena' | 'stone' | 'plain';
export const wayOf = (lat: number, lon: number): Way => (Math.hypot(lat - 43.318, (lon - 11.331) * 0.73) < 0.12 ? 'siena' : lat < 44.15 ? 'stone' : 'plain');

type P2 = readonly [number, number];
export const within = (r: ArrayLike<number>, x: number, z: number): boolean => { let is = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) is = !is; return is; };
/** Which stretches of its walls stand behind something else, its own tower or a chapel: no window looks out there. */
export function hides(h: House, all: readonly House[]): void {
  const by = all.filter((q) => q !== h && Math.hypot(q.x - h.x, q.z - h.z) < 1.2 * (Math.sqrt(h.area) + Math.sqrt(q.area)));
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
export const overhang = (h: House): number => (h.fort?.way === 'stone' && !h.hung && h.eave > 32 && h.area > 600 ? Math.min(7, 0.16 * h.eave) : 0);
/** How its floors lie between the ground and the foot of its battlements: a tall one with doors, and rows of windows over it. */
export function floorsOf(ground: number, top: number): Grid {
  const H = Math.max(top - 0.6 - ground, 3);
  if (H < 9) return { ground, first: ground, storey: H, floors: 1 };
  const rows = Math.max(1, Math.round((H * 0.62) / 7.65)), low = H * (rows > 1 ? 0.38 : 0.46);
  return { ground, first: ground + low, storey: (H - low) / rows, floors: rows };
}

/** An arch from its left foot to its right one, that rises `rise` of its breadth: a half is a round one, more a pointed one, less a flat one. */
function arch(x: number, w: number, spring: number, rise: number, n: number): P2[] {
  const h = w / 2, e = w * rise, r = (h * h + e * e) / (2 * h), end = rise > 0.5 ? Math.asin(Math.min(1, e / r)) : rise === 0.5 ? Math.PI / 2 : 0, right: P2[] = [];
  if (rise < 0.5) { const R = (h * h + e * e) / (2 * e), a = Math.asin(h / R); return Array.from({ length: 2 * n + 1 }, (_, i) => { const t = -a + (a * i) / n; return [x + R * Math.sin(t), spring + e - R + R * Math.cos(t)] as const; }); }
  for (let i = 0; i <= n; i++) { const t = (end * i) / n; right.push([x + h - r + r * Math.cos(t), spring + r * Math.sin(t)]); }
  return [...right.map(([u, y]) => [2 * x - u, y] as const), ...right.slice(0, -1).reverse()];
}
/** An opening under one. */
const head = (x: number, w: number, foot: number, spring: number, rise: number, n: number): P2[] => [[x - w / 2, foot], ...arch(x, w, spring, rise, n), [x + w / 2, foot]];

/** One wall, told in metres along it, heights as in the world, and metres out from it. */
class Side {
  readonly nx: number; readonly nz: number;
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
function lights(S: Side, x: number, w: number, foot: number, high: number, many: number, rise: number, close: boolean, brick: boolean): P2[] {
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
  if (close && many === 3) { const a = spring + w * rise * 0.62, r = 0.17; S.plate([[x - r, a], [x - r, a - 1.3 * r], [x, a - 2.7 * r], [x + r, a - 1.3 * r], [x + r, a]], -0.14, IRON); } // the city's arms, black and white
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
  const way = h.fort?.way ?? 'stone', L = e.L, g = floorsOf(h.ground, h.ground + h.eave - overhang(h)), hung = h.hung || g.first === g.ground, low = h.hung ? h.foot : g.first, y0 = foot === 'over' ? low : h.foot, y1 = foot === 'foot' ? low : top;
  if (L < 0.05 || y1 <= y0) return;
  const S = new Side(M, e, h.foot, top - h.foot), holes: P2[][] = [], close = h.far < 1 && Math.hypot(h.x, h.z) < 260, clear = Math.max(e.beside, -1e6) + 0.5, [s0, s1] = e.seen ?? [0, L];
  const whole = (): void => { const p: P2[] = [[0, y0], [0, y1], [L, y1], [L, y0]]; S.plate(p, 0, BLANK, holes); };
  if (e.beside > top - 2.2 || L < 3) { whole(); return; }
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

/** Small pointed arches on brackets, under what stands out from a wall by `out` at the height y. */
export function machicoulis(M: Mesh, ring: ArrayLike<number>, out: number, y: number, tall: number, step = 1.1, kind = BLANK): void {
  /** how far past the corner at j the band runs, to meet the next side's there: the walls before and after it, i to j and j to k */
  const past = (i: number, j: number, k: number): number => {
    const ax = ring[j] - ring[i], az = ring[j + 1] - ring[i + 1], bx = ring[k] - ring[j], bz = ring[k + 1] - ring[j + 1], turn = Math.atan2(az * bx - ax * bz, ax * bx + az * bz);
    return Math.max(-out, Math.min(1.5 * out, out * Math.tan(Math.max(-1.5, Math.min(1.5, turn / 2)))));
  };
  for (let i = 0, m = ring.length; i < m; i += 2) {
    const j = (i + 2) % m, L = Math.hypot(ring[j] - ring[i], ring[j + 1] - ring[i + 1]);
    if (L < 1.2) continue;
    const e = { x: ring[i], z: ring[i + 1], dx: (ring[j] - ring[i]) / L, dz: (ring[j + 1] - ring[i + 1]) / L, L } as Edge, S = new Side(M, e, y - 20, 20), n = Math.max(1, Math.round(L / step)), s = L / n, a0 = -past((i + m - 2) % m, i, j), a1 = L + past(i, j, (j + 2) % m);
    const p: P2[] = [[a0, y], [a1, y], [a1, y - tall]];
    for (let k = n - 1; k >= 0; k--) { const a = arch(s * (k + 0.5), s * 0.7, y - tall * 0.6, 0.6, 3); p.push([s * (k + 0.85), y - tall], ...[...a].reverse(), [s * (k + 0.15), y - tall]); }
    p.push([a0, y - tall]);
    S.plate(p, out, kind);
    for (const [a, b] of [[a0, 0], [L, a1]]) if (b - a > 0.05) S.box(a, b, y - tall, y - tall + 0.06, 0, out, kind);
    for (let k = 0; k < n; k++) S.rim([[s * (k + 0.15), y - tall], ...arch(s * (k + 0.5), s * 0.7, y - tall * 0.6, 0.6, 3), [s * (k + 0.85), y - tall]], out, 0, kind);
    for (let k = 0; k <= n; k++) { const a = Math.max(0, s * (k - 0.15)), b = Math.min(L, s * (k + 0.15)); if (b - a > 0.05) S.box(a, b, y - tall - 0.35, y - tall, 0, out * 0.6, kind); }
  }
}

/** The open chapel at such a hall's foot: an arch of marble in every side that no house stands against, a cornice, a low roof of lead. Gives its height. */
export function openchapel(M: Mesh, h: House, top: number): number {
  const p = h.rings[0], low = h.foot, floor = h.ground + 0.25, deep = 0.9;
  for (const e of h.edges) {
    const S = new Side(M, e, low, top - low), L = e.L, box: P2[] = [[0, low], [0, top], [L, top], [L, low]];
    if (L < 0.05) continue;
    if (e.beside > h.ground + 3 || L < 2.6) { S.plate(box, 0, BLANK); S.plate(box, -0.32, BLANK); continue; }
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
