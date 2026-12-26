// SAINT MARK'S SQUARE. "Venice" is among the first names anybody types, and what the map tells of its square is a church in twenty pieces with five domes, a tower in seven slices,
// and a palace of 24 metres. By the rules for Italy that was a brick parish church, a dark slab and an office block. Five things are drawn here as they are: the basilica with its
// five doors, mosaics, crests and domes of lead; the bell tower of brick and white stone under a green spire; the Doge's Palace, whose wall of pink and white stands on two storeys of
// arches; and the arcades round the square. Measured from the map's own outline of each.
import { ACCENT, BLANK, GILT, LEVEL, PITCHED, SHEET, TIMBER, TRIM, type Mesh, type Pt } from './houses-mesh';
import { pinnacle } from './belfries';
import { cross } from './cathedral';
import { row } from './harmonic';
import type { Edge, House } from './houses-raise';
import type { Lot } from './houses';

type P = (u: number, o: number) => Pt;
type V3 = [number, number, number];
/** A limb from one point to another, thick at each end as told: an animal's leg, a bar that lies aslant. */
export function limb(M: Mesh, a: V3, b: V3, r0: number, r1: number, kind: number, k = 6, wide = 1): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1, [x, y, z] = d.map((q) => q / L), f = Math.hypot(x, z), s: V3 = f > 0.05 ? [-z / f, 0, x / f] : [1, 0, 0], t: V3 = [y * s[2] - z * s[1], z * s[0] - x * s[2], x * s[1] - y * s[0]];
  const on = (c: V3, r: number, i: number): V3 => { const w = (i * 2 * Math.PI) / k, p = Math.cos(w) * r * wide, q = Math.sin(w) * r; return [c[0] + s[0] * p + t[0] * q, c[1] + s[1] * p + t[1] * q, c[2] + s[2] * p + t[2] * q]; };
  for (let i = 0; i < k; i++) { const w = ((i + 0.5) * 2 * Math.PI) / k, p = Math.cos(w), q = Math.sin(w); M.flat4([on(a, r0, i), on(a, r0, i + 1), on(b, r1, i + 1), on(b, r1, i)], s[0] * p + t[0] * q, s[1] * p + t[1] * q, s[2] * p + t[2] * q, kind); }
}
/** Walls that arcades stand before, which are no house's front any more. */
export const arcaded = (h: House, e: Edge): boolean => h.venice?.is === 'arcade' && walked(e, h.venice.x, h.venice.z) > 0;
/** The lion with wings, in relief on a slab: `H` how high it stands, looking along the wall. */
function lion(M: Mesh, p: P, m: number, y: number, H: number, kind: number): void {
  const q = (u: number, v: number, o = 0.16): V3 => { const c = p(m + u * H, o * H); return [c[0], y + v * H, c[1]]; }, l = (a: [number, number], b: [number, number], r0: number, r1: number, o = 0.16): void => limb(M, q(a[0], a[1], o), q(b[0], b[1], o), r0 * H, r1 * H, kind, 8);
  l([-0.62, 0.55], [0, 0.56], 0.17, 0.15); l([0, 0.56], [0.42, 0.62], 0.16, 0.22); l([-0.62, 0.55], [-0.78, 0.52], 0.17, 0.05); // the trunk
  l([0.4, 0.64], [0.6, 0.84], 0.24, 0.23, 0.2); l([0.6, 0.84], [0.66, 0.98], 0.23, 0.08, 0.2); l([0.62, 0.82], [0.88, 0.78], 0.15, 0.09, 0.26); // mane, brow and muzzle
  for (const [a, b, c, o] of [[-0.6, -0.72, -0.62, 0.1], [-0.5, -0.46, -0.38, 0.24], [0.34, 0.28, 0.4, 0.1]] as const) { l([a, 0.5], [b, 0.24], 0.12, 0.07, o); l([b, 0.24], [b + 0.02, 0.03], 0.07, 0.055, o); l([b, 0.04], [c, 0.03], 0.06, 0.045, o); }
  l([0.46, 0.52], [0.72, 0.42], 0.09, 0.06, 0.26); { const c = p(m + 0.84 * H, 0.2 * H), a = p(1, 0), b = p(0, 0); M.box(c[0], c[1], a[0] - b[0], a[1] - b[1], 0.15 * H, 0.05 * H, y + 0.28 * H, y + 0.55 * H, kind); } // (a paw on the open book)
  for (let i = 0; i < 6; i++) l([0.16 - i * 0.02, 0.66], [-0.2 - i * 0.13, 1.16 - i * 0.075], 0.05, 0.03, 0.24 - i * 0.02); // the wing
  l([-0.78, 0.55], [-0.98, 0.76], 0.035, 0.03); l([-0.98, 0.76], [-0.9, 1], 0.03, 0.05);
}
/** One of the four horses, walking out over the great door with a foreleg lifted. */
function horse(M: Mesh, p: P, u: number, y: number, turn: number): void {
  const q = (o: number, v: number, w = 0): V3 => { const c = p(u + w, o); return [c[0], y + v, c[1]]; }, l = (a: V3, b: V3, r0: number, r1: number, wide = 1, k = 8): void => limb(M, a, b, r0, r1, GILT, k, wide);
  l(q(-2.25, 1.3), q(-1.9, 1.34), 0.22, 0.34); l(q(-1.9, 1.34), q(-1.35, 1.3), 0.34, 0.31); l(q(-1.35, 1.3), q(-0.85, 1.36), 0.31, 0.34); l(q(-0.85, 1.36), q(-0.62, 1.42), 0.34, 0.16); // rump, belly, chest
  l(q(-0.9, 1.5), q(-0.52, 2.02, turn * 0.06), 0.27, 0.17, 0.7); l(q(-0.55, 1.98, turn * 0.06), q(-0.3, 2.14, turn * 0.12), 0.18, 0.14, 0.75); // the neck, arched
  l(q(-0.36, 2.16, turn * 0.12), q(-0.02, 1.74, turn * 0.2), 0.15, 0.075, 0.8); for (const s of [-1, 1]) l(q(-0.36, 2.22, turn * 0.12 + s * 0.06), q(-0.34, 2.4, turn * 0.12 + s * 0.07), 0.035, 0.01, 1, 4); // head and ears
  l(q(-0.98, 1.72), q(-0.42, 2.27, turn * 0.09), 0.05, 0.07, 0.6, 6); // the mane, cropped
  for (const [o, s, up] of [[-0.86, -1, turn < 0 ? 1 : 0], [-0.86, 1, turn > 0 ? 1 : 0], [-2, -1, 0], [-1.92, 1, 0]] as const) {
    if (up) { l(q(o, 1.2, s * 0.17), q(o + 0.34, 0.98, s * 0.17), 0.13, 0.075); l(q(o + 0.34, 0.98, s * 0.17), q(o + 0.2, 0.6, s * 0.17), 0.07, 0.05); l(q(o + 0.2, 0.6, s * 0.17), q(o + 0.28, 0.48, s * 0.17), 0.06, 0.07); continue; }
    const hind = o < -1.5, k = hind ? -0.1 : 0.02; l(q(o, 1.2, s * 0.17), q(o + k + 0.05, 0.68, s * 0.17), hind ? 0.17 : 0.13, 0.07); l(q(o + k + 0.05, 0.68, s * 0.17), q(o + k, 0.12, s * 0.17), 0.065, 0.045); l(q(o + k, 0.12, s * 0.17), q(o + k + 0.05, 0, s * 0.17), 0.06, 0.08);
  }
  l(q(-2.25, 1.4), q(-2.45, 1.05), 0.06, 0.08, 1, 6); l(q(-2.45, 1.05), q(-2.42, 0.5), 0.08, 0.03, 1, 6);
}
/** A picture in gold under an arch: a border, Our Lord or a saint in the middle, and people to both sides who stand lower the farther out they are. */
function mosaic(M: Mesh, p: P, m: number, r: number, y: number, o: number, low: number): void {
  const a = p(1, 0), b = p(0, 0), dx = a[0] - b[0], dz = a[1] - b[1], nx = -dz, nz = dx, at = (u: number, v: number, f: number): V3 => { const c = p(u, o + f); return [c[0], v, c[1]]; };
  const flat = (q: V3[], kind: number): void => { const s = p(0, 1), t = p(0, 0); M.flat4(q, s[0] - t[0], 0, s[1] - t[1], kind); }; void nx; void nz;
  lunette(M, p, m, r, y, o, GILT, 10); for (const [R, w, kind] of [[r * 0.98, r * 0.03, ACCENT], [r * 0.9, r * 0.025, TRIM]] as const) for (let i = 0; i < 12; i++) { const s = (Math.PI * i) / 12, t = s + Math.PI / 12, c = (v: number, e: number): V3 => at(m + Math.cos(v) * e, y + Math.sin(v) * e, 0.03); flat([c(s, R - w), c(s, R), c(t, R), c(t, R - w)], kind); }
  const man = (u: number, foot: number, H: number, kind: number): void => {
    const w = H * 0.15; flat([at(u - w * 1.15, foot, 0.04), at(u + w * 1.15, foot, 0.04), at(u + w * 0.85, foot + H * 0.78, 0.04), at(u - w * 0.85, foot + H * 0.78, 0.04)], kind); flat([at(u - w * 0.25, foot + H * 0.1, 0.05), at(u + w * 0.5, foot + H * 0.1, 0.05), at(u + w * 0.7, foot + H * 0.6, 0.05), at(u - w * 0.5, foot + H * 0.72, 0.05)], kind === TRIM ? TIMBER : TRIM);
    const h = foot + H * 0.88; for (const [q, k, f] of [[H * 0.12, TRIM, 0.045], [H * 0.075, TIMBER, 0.055]] as const) flat([at(u - q, h - q * 0.8, f), at(u + q, h - q * 0.8, f), at(u + q * 0.8, h + q, f), at(u - q * 0.8, h + q, f)], k);
  };
  const foot = low + r * 0.1; { const c = [at(m - r * 0.95, low, 0.035), at(m + r * 0.95, low, 0.035), at(m + r * 0.95, foot, 0.035), at(m - r * 0.95, foot, 0.035)]; flat(c, ACCENT); }
  man(m, foot, y + r * 0.8 - foot, ACCENT); const kinds = [TRIM, SHEET, ACCENT, TIMBER];
  for (const s of [-1, 1]) for (let i = 1; i < 5; i++) { const u = i * 0.19 * r + r * 0.05, tall = y + Math.sqrt(Math.max(0, (r * 0.84) ** 2 - (u + r * 0.06) ** 2)) - foot; if (tall > r * 0.24) man(m + s * u, foot, Math.min(tall, (y + r * 0.62 - foot) * (1 - i * 0.05)), kinds[(i + (s > 0 ? 1 : 0)) % 4]); }
}
const STONE = 19, BRICK = 16, GLASS = 11, AT = [45.434567, 12.339907] as const, E: Pt = [0.9487, -0.3162]; // the middle dome, and the way to the altar
export interface Venice { is: 'basilica' | 'tower' | 'palace' | 'arcade' | 'mast' | 'column' | 'clock'; x: number; z: number }
const face = (cx: number, cz: number, nx: number, nz: number): P => (u, o) => [cx + nz * u + nx * o, cz - nx * u + nz * o];

/** How many storeys of arches a wall has, by the side of the square it stands on: the Procuratie three, the library on the little square two. */
function walked(e: Edge, X: number, Z: number): number {
  const x = e.x + (e.dx * e.L) / 2 - X, z = e.z + (e.dz * e.L) / 2 - Z, u = x * E[0] + z * E[1], v = -x * E[1] + z * E[0], nu = -e.dz * E[0] + e.dx * E[1], nv = e.dz * E[1] + e.dx * E[0];
  if (e.L < 9 || Math.abs(u + 150) > 90) return 0;
  return (nv > 0.9 && u < -70 && v > -36 && v < 2) || (nv < -0.9 && u < -85 && v > 44 && v < 64) || (nu > 0.9 && u < -215 && u > -236 && v > 0 && v < 66) ? 3 : nu > 0.9 && u > -82 && u < -65 && v > 44 && v < 136 ? 2 : 0;
}

/** Finds them among the houses. The basilica and the tower are raised once, for all their pieces. */
export function venetian(all: House[], owner: readonly Lot[], lat: number, lon: number): void {
  const X = (AT[1] - lon) * 111195 * Math.cos((lat * Math.PI) / 180), Z = (lat - AT[0]) * 111195;
  if (Math.hypot(X, Z) > 2500) return;
  const gone = new Set<House>(), paint = (h: House, wall: readonly number[], skin: number, trim: readonly number[], roof?: readonly number[]): void => { const f = h.facts; for (const q of [0, 1, 2]) { f[q] = f[44 + q] = wall[q]; f[8 + q] = trim[q]; f[12 + q] = 0.03; f[16 + q] = [0.03, 0.032, 0.036][q]; if (roof) f[4 + q] = roof[q]; } f[3] = skin; f[48] = 0.2; };
  const at = (h: House): [number, number] => { const a = h.x - X, b = h.z - Z; return [a * E[0] + b * E[1], -a * E[1] + b * E[0]]; }; // (toward the altar, and to its right)
  const name = new Map(all.map((h, i) => [h, String(owner[i]?.s.props['@name'] ?? '')]));
  let church: House | null = null, tower: House | null = null;
  for (const h of all) {
    const [u0, v0] = at(h), near = (a: number, b: number, r: number): boolean => Math.hypot(u0 - a, v0 - b) < r, once = (is: Venice['is']): void => { if (all.some((o) => o.venice?.is === is && Math.hypot(o.x - h.x, o.z - h.z) < 3)) gone.add(h); else h.venice = { is, x: h.x, z: h.z }; };
    if (h.area < 14 && (near(-69.3, 13, 3) || near(-73.3, -15.7, 3) || near(-71.2, -1.3, 3))) { once('mast'); paint(h, [0.36, 0.05, 0.04], 18, [0.5, 0.48, 0.43]); continue; }
    if (h.area < 24 && (near(-63.4, 129.2, 3) || near(-42.2, 128.6, 3))) { once('column'); paint(h, u0 < -50 ? [0.4, 0.33, 0.3] : [0.33, 0.32, 0.31], 18, [0.52, 0.5, 0.45]); continue; }
    if (near(-65.9, -41, 3.6)) { if (h.area < 52 && h.eave > 20) { h.venice = { is: 'clock', x: X - 65.7 * E[0] + 41 * E[1], z: Z - 65.7 * E[1] - 41 * E[0] }; paint(h, [0.47, 0.45, 0.4], STONE, [0.58, 0.56, 0.5]); h.facts[16] = 0.012; h.facts[17] = 0.035; h.facts[18] = 0.16; h.facts[15] = 3; } else gone.add(h); continue; }
    const [u, v] = at(h), a = Math.hypot(u + 82.5, v - 35); // (the tower: 82 m before the dome and 35 m to the right)
    if (a < 5 && h.area < 260) { if (!tower || (!h.hung && tower.hung)) { if (tower) gone.add(tower); tower = h; } else gone.add(h); }
    else if (u > -79 && u < -58 && v > 24 && v < 46 && h.area < 260) gone.add(h); // (Sansovino's Loggetta at its foot, drawn with it)
    else if (u > -50 && u < 46 && v > -37 && v < 34 && !/ducale/i.test(name.get(h)!) && (h.use === 'church' || h.area < 60)) { if (!church || (!h.hung && h.area > church.area)) { if (church) gone.add(church); church = h; } else gone.add(h); }
    else if (u > -34 && u < 62 && v > 30 && v < 124 && (h.area > 700 || /palazzo ducale/i.test(name.get(h)!))) { if (h.area > 700) h.venice = { is: 'palace', x: X, z: Z }; else gone.add(h); } // (its four wings)
    else if (!h.hung && h.edges.some((e) => walked(e, X, Z))) { h.venice = { is: 'arcade', x: X, z: Z }; paint(h, [0.42, 0.4, 0.35], STONE, [0.55, 0.53, 0.47]); }
  }
  if (church) { church.venice = { is: 'basilica', x: X, z: Z }; paint(church, [0.47, 0.44, 0.385], 18, [0.6, 0.575, 0.51], [0.3, 0.32, 0.335]); church.facts[7] = 21; church.facts[15] = 0; church.facts[16] = 0.02; church.facts[17] = 0.034; church.facts[18] = 0.07; // (bronze doors, and the blue in the mosaics)
    }
  if (tower) { const c = tower; c.venice = { is: 'tower', x: X - 82.5 * E[0] - 34.7 * E[1], z: Z - 82.5 * E[1] + 34.7 * E[0] }; paint(c, [0.36, 0.165, 0.105], BRICK, [0.62, 0.6, 0.54], [0.19, 0.275, 0.235]); c.facts[15] = 3; }
  for (const h of all) if (h.venice?.is === 'palace') paint(h, [0.56, 0.435, 0.37], STONE, [0.6, 0.58, 0.52], [0.3, 0.13, 0.08]);
  if (gone.size) all.splice(0, all.length, ...all.filter((h) => !gone.has(h)));
}

/** A wall from `a` to `b` with one arch in it, as thick as `deep`. */
export function arch(M: Mesh, p: P, a: number, b: number, m: number, r: number, y0: number, spring: number, top: number, o: number, deep: number, kind = BLANK, pointed = false, k = 7): void {
  const over = (s: number): number => spring + (pointed ? 0.88 * Math.sqrt(Math.max(0, 4 * r * r - (r + Math.abs(s)) ** 2)) : Math.sqrt(Math.max(0, r * r - s * s)));
  const wall = (u0: number, u1: number, y: number, t = top, y1 = y): void => { if (u1 - u0 < 0.02) return; const A = p(u0, o), B = p(u1, o); M.upright(A[0], A[1], B[0], B[1], y, t, t, kind, 0, u0, y1); };
  wall(a, m - r, y0); wall(m + r, b, y0);
  for (let i = 0; i < 2 * k; i++) {
    const g = (j: number): number => (pointed ? -r + (r * j) / k : -r * Math.cos((Math.PI * j) / (2 * k))), s = g(i), t = g(i + 1); wall(m + s, m + t, over(s), top, over(t));
    const A = p(m + s, o), B = p(m + t, o), C = p(m + t, o - deep), D = p(m + s, o - deep), c = (s + t) / 2, n = p(1, 0), z = p(0, 0), l = Math.hypot(c, r) || 1;
    if (deep > 0.05) M.flat4([[A[0], over(s), A[1]], [D[0], over(s), D[1]], [C[0], over(t), C[1]], [B[0], over(t), B[1]]], (-(n[0] - z[0]) * c) / l, -r / l, (-(n[1] - z[1]) * c) / l, kind);
  }
  if (deep > 0.05) for (const s of [-1, 1]) { const A = p(m + s * r, o), B = p(m + s * r, o - deep), [q, w] = s < 0 ? [A, B] : [B, A]; M.upright(q[0], q[1], w[0], w[1], y0, spring, spring, kind); }
}
/** A half-round picture, or a window: what stands under an arch. */
function lunette(M: Mesh, p: P, m: number, r: number, y: number, o: number, kind: number, k = 8): void {
  const c = p(m, o), a = p(0, 0), b = p(0, 1);
  for (let i = 0; i < k; i++) { const s = (Math.PI * i) / k, t = (Math.PI * (i + 1)) / k, A = p(m + Math.cos(s) * r, o), B = p(m + Math.cos(t) * r, o); M.flat4([[c[0], y, c[1]], [A[0], y + Math.sin(s) * r, A[1]], [B[0], y + Math.sin(t) * r, B[1]], [B[0], y + Math.sin(t) * r, B[1]]], b[0] - a[0], 0, b[1] - a[1], kind); }
}
/** A band that follows a round arch. */
function band(M: Mesh, p: P, m: number, r: number, wide: number, y: number, o: number, kind = TRIM, k = 9): void {
  const a = p(0, 0), b = p(0, 1), n: Pt = [b[0] - a[0], b[1] - a[1]];
  for (let i = 0; i < k; i++) {
    const g = (j: number, q: number, e: number): [number, number, number] => { const t = Math.PI - (Math.PI * j) / k, c = p(m + Math.cos(t) * q, e); return [c[0], y + Math.sin(t) * q, c[1]]; };
    M.flat4([g(i, r, o), g(i + 1, r, o), g(i + 1, r + wide, o), g(i, r + wide, o)], n[0], 0, n[1], kind);
    M.flat4([g(i, r + wide, o), g(i + 1, r + wide, o), g(i + 1, r + wide, o - 0.35), g(i, r + wide, o - 0.35)], 0, 1, 0, kind);
  }
}
const post = (M: Mesh, c: Pt, r: number, y0: number, y1: number, fine: boolean, kind = TRIM): void => M.turned(c[0], c[1], [[r * 1.6, y0], [r * 1.6, y0 + r], [r, y0 + r * 1.6], [r * 0.92, y1 - r * 2.6], [r * 1.15, y1 - r * 2.4], [r * 1.8, y1 - r * 0.5], [r * 1.8, y1]], fine ? 8 : 5, kind);
/** Somebody of stone. */
const saint = (M: Mesh, c: Pt, y: number, H: number, kind = TRIM): void => {
  const f = H * 0.17; M.turned(c[0], c[1], [[f * 1.25, y], [f * 1.25, y + H * 0.05], [f * 1.02, y + H * 0.06], [f * 0.78, y + H * 0.3], [f * 0.72, y + H * 0.5], [f * 0.95, y + H * 0.68], [f * 0.98, y + H * 0.76], [f * 0.36, y + H * 0.82], [f * 0.34, y + H * 0.85], [f * 0.5, y + H * 0.89], [f * 0.48, y + H * 0.95], [0, y + H]], 8, kind);
  for (const s of [-1, 1]) { const x = c[0] - E[1] * s * f * 1.05, z = c[1] + E[0] * s * f * 1.05; M.box(x, z, E[0], E[1], f * 0.32, f * 0.24, y + H * (s > 0 ? 0.5 : 0.42), y + H * 0.77, kind); M.box(x - E[0] * f * 0.5, z - E[1] * f * 0.5, E[0], E[1], f * 0.6, f * 0.2, y + H * (s > 0 ? 0.52 : 0.44), y + H * (s > 0 ? 0.6 : 0.52), kind); }
};

/** A crest over an arch: it leaves the arch and sweeps up to a point, with leaves along its edge. */
function crest(M: Mesh, p: P, m: number, r: number, spring: number, back: number, fine: boolean): void {
  const R = r + 0.55, H = r * 0.95, K = fine ? 12 : 7, line = (t: number): Pt => { const c = Math.abs(t); return [t * R, spring + Math.sqrt(Math.max(0, 1 - c * c)) * R + H * (1 - c) ** 3.2]; };
  const n0 = p(0, 0), n1 = p(0, 1), N: Pt = [n1[0] - n0[0], n1[1] - n0[1]];
  for (let j = 0; j < 2 * K; j++) {
    const s = line(-1 + j / K), t = line(-1 + (j + 1) / K), low = (u: number): number => spring + Math.sqrt(Math.max(0, r * r - Math.min(r, Math.abs(u)) ** 2)), G = (u: number, y: number, o: number): [number, number, number] => { const c = p(m + u, o); return [c[0], y, c[1]]; };
    M.flat4([G(s[0], low(s[0]), back + 0.3), G(t[0], low(t[0]), back + 0.3), G(t[0], t[1] + 0.25, back + 0.3), G(s[0], s[1] + 0.25, back + 0.3)], N[0], 0, N[1], TRIM);
    M.flat4([G(t[0], low(t[0]), back - 0.3), G(s[0], low(s[0]), back - 0.3), G(s[0], s[1] + 0.25, back - 0.3), G(t[0], t[1] + 0.25, back - 0.3)], -N[0], 0, -N[1], TRIM);
    M.flat4([G(s[0], s[1] + 0.25, back + 0.3), G(t[0], t[1] + 0.25, back + 0.3), G(t[0], t[1] + 0.25, back - 0.3), G(s[0], s[1] + 0.25, back - 0.3)], 0, 1, 0, TRIM);
    if (fine && j % 2 === 1) { const c = p(m + t[0], back); M.turned(c[0], c[1], [[0, t[1] + 0.1], [0.34, t[1] + 0.55], [0.22, t[1] + 0.8], [0, t[1] + 1.25]], 5, TRIM); }
  }
}

function basilica(M: Mesh, h: House, v: Venice): number {
  const fine = h.far === 0, g = h.ground, F: P = face(v.x - 46.2 * E[0] - -1.9 * E[1] * 1, v.z - 46.2 * E[1] - 1.9 * E[0], -E[0], -E[1]);
  const wall = (p: P, a: number, b: number, o: number, y0: number, y1: number, kind = BLANK): void => { const A = p(a, o), B = p(b, o); M.upright(A[0], A[1], B[0], B[1], g + y0, g + y1, g + y1, kind); };
  const slab = (p: P, a: number, b: number, o0: number, o1: number, y: number, kind = LEVEL): void => M.level([[...p(a, o0), ...p(a, o1), ...p(b, o1), ...p(b, o0)]], g + y, kind);
  const ledge = (p: P, a: number, b: number, o: number, y: number, far = 0.35, tall = 0.4): void => M.ledge(p(a, o), p(b, o), g + y - tall, g + y, far);
  // ---- five doors. The middle one is higher than the terrace over the others
  const doors = [[-24, -15.1, -18.5, 3.35, 5.3], [-15.1, -6.2, -10.6, 3.2, 5.3], [-6.2, 6.2, 0, 4.9, 7.7], [6.2, 15.1, 10.6, 3.2, 5.3], [15.1, 24, 18.5, 3.35, 5.3]] as const, T = 10.4;
  for (const [i, [a, b, m, r, spring]] of doors.entries()) {
    const top = i === 2 ? 13.6 : T;
    arch(M, F, a, b, m, r, g - 0.6, g + spring, g + top, 0, 1.3, BLANK, false, fine ? 9 : 5); arch(M, F, m - r, m + r, m, r * 0.8, g - 0.6, g + spring - r * 0.1, g + spring + r, -1.3, 1.3, BLANK, false, fine ? 8 : 5);
    band(M, F, m, r, 0.55, g + spring, 0.12, TRIM, fine ? 12 : 7); band(M, F, m, r * 0.8, r * 0.14, g + spring - r * 0.1, -1.2, TRIM, fine ? 10 : 6);
    // under the arch a picture of gold, a beam, and the door of bronze
    wall(F, m - r, m + r, -2.6, -0.6, spring); mosaic(M, F, m, r * 0.86, g + spring - r * 0.1, -2.52, g + spring - r * 0.1); ledge(F, m - r * 0.8, m + r * 0.8, -2.6, spring - r * 0.05, 0.3, 0.5);
    { const w = r * 0.42, A = F(m - w, -2.5), B = F(m + w, -2.5); M.upright(A[0], A[1], B[0], B[1], g, g + spring * 0.78, g + spring * 0.78, TIMBER); for (const s of [-1, 1]) { const c = F(m + s * (w + 0.2), -2.45); M.box(c[0], c[1], -E[1], E[0], 0.2, 0.2, g, g + spring * 0.78, TRIM); } }
    for (const [u, o] of [[r * 0.93, -0.35], [r * 0.93, -0.95], [r * 0.74, -1.7]] as const) for (const s of [-1, 1]) for (const [y0, y1] of [[0.4, spring * 0.5], [spring * 0.54, spring]] as const) post(M, F(m + s * u, o), fine ? 0.2 : 0.24, g + y0, g + y1, fine);
  }
  for (const s of [-1, 1]) { const A = F(s * 24, s < 0 ? -6.7 : 0), B = F(s * 24, s < 0 ? 0 : -6.7); M.upright(A[0], A[1], B[0], B[1], g - 1, g + T, g + T, BLANK); const C = F(s * 24, s < 0 ? -6.7 : -5.6), D = F(s * 24, s < 0 ? -5.6 : -6.7); M.upright(C[0], C[1], D[0], D[1], g + T, g + 17.6, g + 17.6, BLANK); }
  // crowds of columns between them, in two storeys
  for (const [a, b] of [[-24, -22.2], [-14.9, -14], [-7.3, -5.2], [5.2, 7.3], [14, 14.9], [22.2, 24]]) { const n = Math.max(1, Math.round((b - a) / 0.62)); for (let i = 0; i <= n; i++) for (const [y0, y1] of [[0.5, 4.3], [4.7, 8.6]]) post(M, F(a + ((b - a) * i) / n, 0.42), 0.2, g + y0, g + y1, fine); const c = F((a + b) / 2, 0.4); for (const [y0, y1] of [[-0.6, 0.5], [4.3, 4.7], [8.6, 9]]) M.box(c[0], c[1], -E[1], E[0], (b - a) / 2 + 0.4, 0.55, g + y0, g + y1, TRIM); }
  // ---- the terrace with its rail, and the four horses
  for (const [a, b] of [[-24, -6], [6, 24]]) { ledge(F, a, b, 0.1, T, 0.75, 0.55); row(M, F, a + 0.2, b - 0.2, g + T, g + T + 1.15, 0.62, 0.55, 0.06, 0, false); } slab(F, -24, 24, -5.6, 0, T); band(M, F, 0, 5.45, 0.5, g + 7.7, 0.4, TRIM, 12); slab(F, -6.2, 6.2, -5.6, 0, 13.6);
  if (fine) { const A = F(-6.2, 0), B = F(-6.2, -5.6), C = F(6.2, 0), D = F(6.2, -5.6); M.upright(B[0], B[1], A[0], A[1], g + T, g + 13.6, g + 13.6, BLANK); M.upright(C[0], C[1], D[0], D[1], g + T, g + 13.6, g + 13.6, BLANK); }
  for (const u of [-3, -1.15, 1.15, 3]) { horse(M, F, u, g + 13.95, Math.abs(u) > 2 ? -Math.sign(u) : Math.sign(u)); const c = F(u, -1.35); M.box(c[0], c[1], -E[1], E[0], 0.42, 1.25, g + 13.5, g + 13.96, TRIM, TRIM); } // (each pair turns its heads to one another)
  // ---- the upper storey: a great window between four pictures, each under a crest of leaves with somebody on top
  const back = -5.6, ups = [[-24, -14.6, -18.9, 3.5, 13.4], [-14.6, -6, -10.3, 3.4, 13.4], [-6, 6, 0, 4.9, 15.2], [6, 14.6, 10.3, 3.4, 13.4], [14.6, 24, 18.9, 3.5, 13.4]] as const;
  for (const [i, [a, b, m, r, spring]] of ups.entries()) {
    const top = spring + r + 1; arch(M, F, a, b, m, r, g + T, g + spring, g + top, back, 0.9, BLANK, false, fine ? 9 : 5); band(M, F, m, r, 0.5, g + spring, back + 0.14, TRIM, 12);
    wall(F, m - r, m + r, back - 0.9, T, spring, i === 2 ? GLASS : GILT); if (i === 2) lunette(M, F, m, r, g + spring, back - 0.88, GLASS, 10); else mosaic(M, F, m, r, g + spring, back - 0.88, g + T + 1.4);
    if (i === 2) { for (const s of [-0.5, 0, 0.5]) post(M, F(s * r, back - 0.75), 0.14, g + 13.6, g + spring, fine); band(M, F, 0, r * 0.62, 0.22, g + spring, back - 0.7); for (let j = 1; j < 8; j++) { const t = (j * Math.PI) / 8, A = F(Math.cos(t) * r, back - 0.76), c = F(Math.cos(t) * r * 0.1, back - 0.76); limb(M, [c[0], g + spring + Math.sin(t) * r * 0.1, c[1]], [A[0], g + spring + Math.sin(t) * r, A[1]], 0.07, 0.07, TRIM, 4); } ledge(F, -r, r, back - 0.86, spring + 0.1, 0.2, 0.2); }
    crest(M, F, m, r, g + spring, back, fine);
    saint(M, F(m, back), g + spring + r * 1.95 + 0.75, i === 2 ? 2.7 : 2.1, i === 2 ? GILT : TRIM);
  }
  for (const u of [-24, -14.6, -6, 6, 14.6, 24]) { const c = F(u, back + 0.5); for (const s of [-1, 1]) for (const t of [-1, 1]) { const q = F(u + s * 0.55, back + 0.5 + t * 0.5); post(M, q, 0.13, g + 14.2, g + 17.4, fine); } M.box(c[0], c[1], -E[1], E[0], 0.75, 0.75, g + T, g + 14.2, BLANK, TRIM); saint(M, c, g + 14.3, 2.4); M.box(c[0], c[1], -E[1], E[0], 0.8, 0.8, g + 17.4, g + 17.8, TRIM, TRIM, true); pinnacle(M, c[0], c[1], -E[1], E[0], 0.72, g + 17.8, 5.4); }
  // ---- the body behind: a cross with a dome on each arm and one over the middle, lower chapels in its corners
  const block = (u0: number, u1: number, o0: number, o1: number, y: number, kind = SHEET): void => { wall((a, b) => F(a, b), u0, u1, o1, -1, y); const c = F((u0 + u1) / 2, (o0 + o1) / 2); M.box(c[0], c[1], -E[1], E[0], (u1 - u0) / 2, (o1 - o0) / 2, g - 1, g + y, BLANK, kind); };
  block(-24.4, 24.2, -22, -6.6, 14.2); block(-24.4, 24.2, -76, -22, 13); block(-11, 13, -84, -6.7, 18.2); block(-32.5, 34, -58.5, -34, 18.2);
  { const q = F(1, -84), k = 8; for (let i = 0; i < k; i++) { const s = -Math.PI / 2 + (Math.PI * i) / k, t = s + Math.PI / k, A = [q[0] + (E[0] * Math.cos(s) - E[1] * Math.sin(s)) * 8.5, q[1] + (E[1] * Math.cos(s) + E[0] * Math.sin(s)) * 8.5], B = [q[0] + (E[0] * Math.cos(t) - E[1] * Math.sin(t)) * 8.5, q[1] + (E[1] * Math.cos(t) + E[0] * Math.sin(t)) * 8.5]; M.upright(B[0], B[1], A[0], A[1], g - 1, g + 16, g + 16, BLANK); } }
  // the ends of the cross and the sides: tall arches with stone screens in them, a round eye above
  for (const s of [-1, 1]) {
    const c = F(0.75 + s * 33.3, -46.2), q = face(c[0], c[1], -E[1] * s, E[0] * s), d = F(s * 24.4, -20), w = face(d[0], d[1], -E[1] * s, E[0] * s);
    for (const [p, list] of [[q, [[-6.4, 3], [0, 3], [6.4, 3]]], [w, [[-9, 3.1], [-1.5, 3.1], [6, 3.1]]]] as const) for (const [m, r] of list) { lunette(M, p, m, r, g + 6, 0.06, GLASS); { const A = p(m - r, 0.05), B = p(m + r, 0.05); M.upright(A[0], A[1], B[0], B[1], g + 0.6, g + 6, g + 6, GLASS); const C = p(m, 0.1); M.box(C[0], C[1], p(1, 0)[0] - p(0, 0)[0], p(1, 0)[1] - p(0, 0)[1], r, 0.2, g, g + 3, BLANK, TRIM); M.ledge(p(m - r, 0.2), p(m + r, 0.2), g + 2.9, g + 3.15, 0.15); for (const t of [-0.4, 0, 0.4]) post(M, p(m + t * r, 0.15), 0.12, g + 3.1, g + 6 + r * 0.8, fine); } band(M, p, m, r, 0.5, g + 6, 0.3); for (const t of [-1, 1]) for (const [y0, y1] of [[0.3, 3], [3.2, 6]]) post(M, p(m + t * (r + 0.25), 0.3), 0.2, g + y0, g + y1, fine); }
    for (const p of [q, w]) { ledge(p, -12, 12, 0, 10.4, 0.6, 0.5); lunette(M, p, 0, 3.6, g + 12.4, 0.07, GLASS); band(M, p, 0, 3.6, 0.55, g + 12.4, 0.25); if (fine) row(M, p, -12, 12, g + 10.4, g + 11.4, 0.7, 0.3, 0.06, 0, false); }
  }
  for (const s of [-1, 1]) { // the same crests go round the corner over the first two bays of each side
    const d = F(s * 24.4, -14.5), w = face(d[0], d[1], -E[1] * s, E[0] * s);
    for (const m of [-4.4, 4.4]) { arch(M, w, m - 4.4, m + 4.4, m, 3.4, g + T, g + 13.4, g + 17.6, 0.4, 0.38, BLANK, false, fine ? 8 : 5); mosaic(M, w, m, 3.4, g + 13.4, 0.1, g + 13.4); { const A = w(m - 3.4, 0.09), B = w(m + 3.4, 0.09); M.upright(A[0], A[1], B[0], B[1], g + T, g + 13.4, g + 13.4, GLASS); } for (let j = 0; j <= 5; j++) post(M, w(m - 3.2 + j * 1.28, 0.25), 0.12, g + T, g + 13.4, fine); band(M, w, m, 3.4, 0.5, g + 13.4, 0.52); crest(M, w, m, 3.4, g + 13.4, 0.2, fine); saint(M, w(m, 0.2), g + 13.4 + 3.4 * 1.95 + 0.75, 2.1); }
    for (const m of [0, 9]) { const c = w(m * -s * s, 0.3); M.box(c[0], c[1], -E[0], -E[1], 0.75, 0.75, g + T, g + 17.6, BLANK, TRIM); M.box(c[0], c[1], -E[0], -E[1], 0.8, 0.8, g + 17.4, g + 17.8, TRIM, TRIM, true); pinnacle(M, c[0], c[1], -E[0], -E[1], 0.72, g + 17.8, 5.4); }
  }
  for (const s of [-1, 1]) { const w = (u: number, o: number): Pt => F(u, o - 34); const m = 0.75 + s * 28.7; for (const y of [2.2, 10.4]) { M.upright(...w(m - 1.5, 0.06), ...w(m + 1.5, 0.06), g + y, g + y + 3.4, g + y + 3.4, GLASS); lunette(M, w, m, 1.5, g + y + 3.4, 0.06, GLASS, 6); band(M, w, m, 1.5, 0.4, g + y + 3.4, 0.2); for (const t of [-1, 1]) post(M, w(m + t * 1.7, 0.2), 0.16, g + y, g + y + 3.4, fine); post(M, w(m, 0.12), 0.1, g + y, g + y + 4.6, fine); } M.ledge(w(m - 4.4, 0), w(m + 4.4, 0), g + 9.2, g + 9.7, 0.4); M.ledge(w(m - 4.8, 0), w(m + 4.8, 0), g + 17.8, g + 18.3, 0.5); }
  // ---- the domes: a drum full of little windows, and over it a taller dome of lead with a turban of its own
  const n = fine ? 32 : 18;
  for (const [u, o, r, top] of [[-0.1 + 2, -46.2, 7.2, 43], [0, -27.4, 6.9, 39.5], [0.5 + 2, -63.9, 6.6, 39.5], [-17.6, -46, 6.3, 39], [22, -46.5, 6.1, 39]] as const) {
    const c = F(u, o), y0 = g + 17.6, d0 = y0 + 3.6, R = r * 1.1, high = g + top - 7.6 - d0;
    M.turned(c[0], c[1], [[r + 0.7, y0 - 0.4], [r + 0.7, y0 + 0.5], [r, y0 + 0.6], [r, d0]], n, BLANK);
    for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, p = face(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, Math.cos(a), Math.sin(a)), A = p(-0.5, 0.08), B = p(0.5, 0.08); M.upright(A[0], A[1], B[0], B[1], y0 + 1, y0 + 2.5, y0 + 2.5, GLASS); lunette(M, p, 0, 0.5, y0 + 2.5, 0.08, GLASS, 4); }
    const line: Pt[] = [[R + 0.25, d0 - 0.1], [R + 0.25, d0 + 0.2]]; for (let i = 0; i <= 11; i++) { const t = (i / 11) * Math.PI * 0.485; line.push([R * Math.cos(t) ** 0.8, d0 + 0.2 + high * Math.sin(t) ** 1.06]); } M.turned(c[0], c[1], line, n, PITCHED);
    if (fine) for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; for (let j = 1; j + 2 < line.length; j += 2) { const A = line[j], B = line[j + 2] ?? line[j + 1], m = (A[0] + B[0]) / 2; M.turned(c[0] + Math.cos(a) * m, c[1] + Math.sin(a) * m, [[0.09, A[1]], [0.09, B[1]]], 3, PITCHED); } }
    const t = g + top - 7.5, q = r * 0.2; M.turned(c[0], c[1], [[q * 1.2, t - 0.3], [q, t], [q, t + 1.8], [q * 1.35, t + 1.95], [q * 1.75, t + 2.9], [q * 1.5, t + 3.9], [q * 0.6, t + 5], [0.12, t + 5.8], [0.1, t + 6]], 12, PITCHED);
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; M.turned(c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q, [[0.1, t], [0.1, t + 1.8]], 4, TRIM); }
    M.turned(c[0], c[1], [[0, t + 5.8], [0.3, t + 6.1], [0, t + 6.4]], 8, GILT); cross(M, c[0], c[1], -E[1], E[0], t + 6.4, 1.5);
  }
  return g + 45;
}

/** The little hall at the foot of the bell tower: three arches between pairs of columns, red marble and white, an attic of reliefs, a rail, and a terrace before it. */
function loggetta(M: Mesh, p: P, g: number, fine: boolean): void {
  const a = p(1, 0), b = p(0, 0), dx = a[0] - b[0], dz = a[1] - b[1], W = 7.4, D = 4.6, block = (u: number, o: number, l: number, w: number, y0: number, y1: number, kind = TRIM, top = kind): void => { const c = p(u, o); M.box(c[0], c[1], dx, dz, l, w, g + y0, g + y1, kind, top); };
  block(0, D / 2 + 1.9, W + 0.7, D / 2 + 2.2, -0.8, 0.55, TRIM, LEVEL); block(0, D + 4.4, 2, 0.35, -0.5, 0.36); block(0, D + 4.75, 2.3, 0.35, -0.5, 0.18);
  const front: P = (u, o) => p(u, D + o); for (const [m, r] of [[-4.6, 1.25], [0, 1.25], [4.6, 1.25]] as const) { arch(M, front, m - 2.3 - (m < 0 ? 0.5 : 0), m + 2.3 + (m > 0 ? 0.5 : 0), m, r, g + 0.5, g + 3.6, g + 5.6, 0, 0.7, BLANK, false, fine ? 8 : 5); band(M, front, m, r, 0.22, g + 3.6, 0.08); const A = front(m - r, -1.3), B = front(m + r, -1.3); M.upright(A[0], A[1], B[0], B[1], g + 0.5, g + 5, g + 5, BLANK); const C = front(m - 0.75, -1.26), G = front(m + 0.75, -1.26); M.upright(C[0], C[1], G[0], G[1], g + 0.5, g + 3.4, g + 3.4, ACCENT); }
  for (const s of [-1, 1]) block(s * (W - 0.1), D / 2, 0.1, D / 2, 0.5, 8.1, BLANK); block(0, D / 2 - 0.4, W - 0.2, D / 2 - 0.9, 5.6, 8.1, BLANK, SHEET); block(0, D - 0.35, W, 0.35, 5.5, 8.1, BLANK, TRIM);
  for (const u of [-6.95, -2.75, -1.85, 1.85, 2.75, 6.95]) { block(u, D + 0.32, 0.34, 0.34, 0.5, 1.3); post(M, front(u, 0.32), 0.2, g + 1.3, g + 5.1, fine); block(u, D + 0.3, 0.36, 0.36, 5.1, 5.6); block(u, D + 0.12, 0.34, 0.16, 6.1, 7.7); }
  for (const u of [-2.3, 2.3, -6.3, 6.3]) saint(M, front(u, 0.16), g + 1.9, 1.7, SHEET);
  M.ledge(front(-W, 0), front(W, 0), g + 5.55, g + 6, 0.62); M.ledge(front(-W, 0), front(W, 0), g + 7.75, g + 8.15, 0.5); for (const m of [-4.6, 0, 4.6]) { block(m, D + 0.06, 1.7, 0.08, 6.2, 7.55); for (const u of [-1, -0.35, 0.35, 1]) saint(M, front(m + u, 0.12), g + 6.25, 1.2); }
  row(M, front, -W, W, g + 8.15, g + 9.05, 0.5, -0.1, 0.06, 0, false); for (const [x0, x1] of [[-W, -2.4], [2.4, W]]) row(M, (u, o) => p(u, D + 3.9 + o), x0, x1, g + 0.55, g + 1.45, 0.5, 0, 0.06, 0, false);
}

/** A bell tower of the lagoon: a shaft of brick with flat strips running up it, bells behind white arches, a block of brick over them and a steep spire. */
function belltower(M: Mesh, h: House, v: Venice): number {
  const g = h.ground, fine = h.far < 2, r = 6.1, sides = [[-E[0], -E[1]], [-E[1], E[0]], [E[0], E[1]], [E[1], -E[0]]] as const, box = (l: number, y0: number, y1: number, kind = TRIM): void => M.box(v.x, v.z, E[0], E[1], l, l, g + y0, g + y1, kind, kind, true);
  box(r + 1.1, -1, 0.5); box(r + 0.6, 0.5, 1); box(r - 0.45, 1, 50, BLANK);
  for (const [nx, nz] of sides) {
    const p = face(v.x + nx * (r - 0.45), v.z + nz * (r - 0.45), nx, nz), g1 = p(1, 0), g0 = p(0, 0), dx = g1[0] - g0[0], dz = g1[1] - g0[1];
    for (const [u, w] of [[-r + 0.95, 0.95], [-2.3, 0.42], [0, 0.42], [2.3, 0.42], [r - 0.95, 0.95]]) { const c = p(u, 0.22); M.box(c[0], c[1], dx, dz, w, 0.24, g + 1, g + 49, BLANK); }
    for (const [a, b] of [[-4.2, -2.72], [-1.88, -0.42], [0.42, 1.88], [2.72, 4.2]]) arch(M, p, a, b, (a + b) / 2, (b - a) / 2, g + 48.2, g + 48.2, g + 50, 0.45, 0.3, BLANK, false, 4);
    for (const [u, y] of [[1.15, 9], [-1.15, 17], [1.15, 25], [-1.15, 33], [1.15, 41]]) { const A = p(u - 0.24, 0.03), B = p(u + 0.24, 0.03); M.upright(A[0], A[1], B[0], B[1], g + y, g + y + 1.3, g + y + 1.3, GLASS); }
    // the bells' storey: four arches to a side, two and two columns deep, and the sky through them
    for (let i = 0; i < 4; i++) { const W = (2 * r - 1.8) / 4, a = -r + 0.9 + W * i; arch(M, (u, o) => p(u, o + 0.5), a, a + W, a + W / 2, W * 0.36, g + 55, g + 59.6, g + 62.6, 0, 1, TRIM, false, fine ? 7 : 4); }
    for (let i = 1; i < 4; i++) { const W = (2 * r - 1.8) / 4; for (const o of [0.35, -0.3]) post(M, p(-r + 0.9 + W * i, o), 0.24, g + 55, g + 59.6, true); }
    // the block over it with a lion of gilded stone or a lady with a sword
    const a = p(-3.6, 0.2), b = p(3.6, 0.2); M.upright(a[0], a[1], b[0], b[1], g + 67.6, g + 72.6, g + 72.6, TRIM); const c = p(0, 0.45); void c; if (Math.abs(nx * E[0] + nz * E[1]) > 0.5) lion(M, (u, o) => p(u, o + 0.2), 0, g + 68.2, 3.1, TRIM); else saint(M, p(0, 0.4), g + 68.2, 3.8);
  }
  loggetta(M, face(v.x + E[0] * (r + 0.2), v.z + E[1] * (r + 0.2), E[0], E[1]), g, fine);
  box(r + 0.35, 50, 50.8); box(r - 0.1, 50.8, 53.6); box(r + 0.7, 53.6, 54.3); box(r + 0.2, 54.3, 55);
  for (const s of [-1, 1]) for (const t of [-1, 1]) M.box(v.x + (E[0] * s - E[1] * t) * (r - 0.45), v.z + (E[1] * s + E[0] * t) * (r - 0.45), E[0], E[1], 0.55, 0.55, g + 55, g + 62.6, TRIM);
  M.turned(v.x, v.z, [[1.1, g + 57.6], [1.05, g + 57.9], [0.7, g + 58.9], [0.45, g + 59.4], [0, g + 59.6]], 12, SHEET);
  box(r + 0.25, 62.6, 64); box(r + 0.95, 64, 64.7); box(r - 0.2, 64.7, 66.2); box(r - 0.55, 66.2, 73.8, BLANK); box(r + 0.1, 73.8, 74.6);
  const q = r - 0.5, tip = g + 94.4; for (const [nx, nz] of sides) { const p = face(v.x + nx * q, v.z + nz * q, nx, nz), A = p(-q, 0), B = p(q, 0), l = Math.hypot(q, tip - g - 74.6); M.flat4([[A[0], g + 74.6, A[1]], [B[0], g + 74.6, B[1]], [v.x, tip, v.z], [v.x, tip, v.z]], (nx * (tip - g - 74.6)) / l, q / l, (nz * (tip - g - 74.6)) / l, PITCHED); }
  M.turned(v.x, v.z, [[0.3, tip - 1], [0.55, tip], [0.2, tip + 0.4]], 8, GILT); saint(M, [v.x, v.z], tip + 0.4, 3.8, GILT); for (const s of [-1, 1]) M.box(v.x + E[1] * s * 0.75, v.z - E[0] * s * 0.75, -E[1], E[0], 0.4, 0.08, tip + 2, tip + 3.7, GILT);
  return g + 98.6;
}

/** The Doge's Palace: thirty-six stout columns, twice as many slender ones over them under rings of stone, and on top of all that air the heavy wall. */
function palace(M: Mesh, h: House, v: Venice): number {
  const g = h.ground, fine = h.far === 0, top = g + 23.6, square = (e: Edge): boolean => { const x = e.x + (e.dx * e.L) / 2 - v.x, z = e.z + (e.dz * e.L) / 2 - v.z, U = x * E[0] + z * E[1], V = -x * E[1] + z * E[0]; return e.L > 9 && ((U < -20 && -e.dz * E[0] + e.dx * E[1] < -0.9) || (V > 108 && e.dz * E[1] + e.dx * E[0] > 0.9)); }; // (toward the little square, and toward the water)
  for (const e of h.edges) {
    const p: P = (u, o) => [e.x + e.dx * u - e.dz * o, e.z + e.dz * u + e.dx * o], great = square(e), up = (a: number, b: number, o: number, y0: number, y1: number, kind = BLANK): void => { const A = p(a, o), B = p(b, o); M.upright(A[0], A[1], B[0], B[1], y0, y1, y1, kind, 0, a); };
    if (!great && e.beside > top - 6) continue;
    if (!great) { up(0, e.L, 0, h.foot, top); const n = Math.floor(e.L / 5.2); for (let i = 0; i < n; i++) for (const y of [2, 8, 15.5]) { const m = (e.L * (i + 0.5)) / n, A = p(m - 0.75, 0.07), B = p(m + 0.75, 0.07); M.upright(A[0], A[1], B[0], B[1], g + y, g + y + 2.2, g + y + 2.2, GLASS); lunette(M, p, m, 0.75, g + y + 2.2, 0.07, GLASS, 5); band(M, p, m, 0.75, 0.3, g + y + 2.2, 0.16, TRIM, 6); } for (const y of [6.4, 13.2]) M.ledge(p(0, 0), p(e.L, 0), g + y - 0.3, g + y, 0.3); M.ledge(p(0, 0), p(e.L, 0), top - 0.5, top, 0.6); continue; }
    const n = Math.max(3, Math.round(e.L / 4.15)), W = e.L / n;
    // the ground floor: pointed arches on short thick columns, a dark walk behind them
    up(0, e.L, -4.6, h.foot, g + 12.4); M.level([[...p(0, -4.6), ...p(0, 0), ...p(e.L, 0), ...p(e.L, -4.6)]], g + 6.4, TRIM); M.level([[...p(0, -4.6), ...p(0, 0), ...p(e.L, 0), ...p(e.L, -4.6)]], g + 5.7, TRIM, false); M.level([[...p(0, -4.6), ...p(0, 0), ...p(e.L, 0), ...p(e.L, -4.6)]], g + 12.4, TRIM, false);
    for (let i = 0; i < n; i++) { arch(M, p, W * i, W * (i + 1), W * (i + 0.5), W * 0.42, g + 3.1, g + 3.1, g + 5.8, 0, 0.8, TRIM, true, fine ? 6 : 3); for (const y of [2.4, 8]) { const c = W * (i + 0.5); up(c - 0.6, c + 0.6, -4.5, g + (y < 5 ? 0.2 : 6.6), g + y + 1, GLASS); } }
    for (let i = 0; i <= n; i++) { const c = p(W * i, -0.4); M.turned(c[0], c[1], [[0.62, h.foot], [0.58, g + 2.15], [0.68, g + 2.2], [0.95, g + 2.85], [0.95, g + 3.12]], fine ? 12 : 7, TRIM); }
    M.ledge(p(0, 0), p(e.L, 0), g + 5.8, g + 6.4, 0.45); row(M, p, 0.1, e.L - 0.1, g + 6.4, g + 7.3, 0.52, 0.15, 0.05, 0, false);
    // the gallery: two arches to every one below, a ring with a clover in it over every column
    for (let i = 0; i < 2 * n; i++) arch(M, p, (W / 2) * i, (W / 2) * (i + 1), (W / 2) * (i + 0.5), W * 0.205, g + 9.5, g + 9.5, g + 11.05, -0.05, 0.5, TRIM, true, fine ? 5 : 3);
    for (let i = 0; i <= 2 * n; i++) { const c = p((W / 2) * i, -0.3), t = p((W / 2) * i, 0.02), a = p(1, 0), b = p(0, 0), nx = p(0, 1)[0] - b[0], nz = p(0, 1)[1] - b[1]; void a; post(M, c, 0.2, g + 6.4, g + 9.5, fine); const k = fine ? 12 : 8, G = (j: number, q: number): [number, number, number] => { const s = (j * 2 * Math.PI) / k, w = (W / 2) * i + Math.cos(s) * q, d = p(Math.min(e.L, Math.max(0, w)), 0.06); return [d[0], g + 11.55 + Math.sin(s) * q, d[1]]; }; void t; for (let j = 0; j < k; j++) { M.flat4([G(j, 0.62), G(j, 1.02), G(j + 1, 1.02), G(j + 1, 0.62)], nx, 0, nz, TRIM); } if (fine) for (let j = 0; j < 4; j++) { const s = (j * Math.PI) / 2, d = p((W / 2) * i + Math.cos(s) * 0.36, 0.05); if ((i > 0 || Math.cos(s) > -0.1) && (i < 2 * n || Math.cos(s) < 0.1)) { const y = g + 11.55 + Math.sin(s) * 0.36, l = 0.2; const A = p((W / 2) * i + Math.cos(s) * 0.36 - l, 0.05), B = p((W / 2) * i + Math.cos(s) * 0.36 + l, 0.05); void d; M.upright(A[0], A[1], B[0], B[1], y - l, y + l, y + l, ACCENT); } } }
    // the wall, and in it seven great windows and a balcony at its middle
    up(0, e.L, 0, g + 12.5, top); up(0, e.L, -0.35, g + 10.9, g + 12.5, TRIM); M.ledge(p(0, 0), p(e.L, 0), g + 12.4, g + 12.8, 0.35);
    const k = Math.max(3, Math.round(e.L / 10.6)), S = e.L / k;
    for (let i = 0; i < k; i++) {
      const m = S * (i + 0.5), mid = i === (k - 1) / 2 || i === k / 2, r = mid ? 1.9 : 1.75, y0 = g + 14.6, spring = y0 + (mid ? 3.4 : 2.7), over = (s: number): number => spring + 0.88 * Math.sqrt(Math.max(0, 4 * r * r - (r + Math.abs(s)) ** 2));
      up(m - r, m + r, 0.06, y0, spring, GLASS); for (let j = 0; j < 10; j++) { const s = -r + (r * j) / 5, t = s + r / 5, A = p(m + s, 0.06), B = p(m + t, 0.06); M.upright(A[0], A[1], B[0], B[1], spring, over(s), over(t), GLASS); }
      arch(M, p, m - r - 0.4, m + r + 0.4, m, r, y0 - 0.2, spring, over(0) + 0.5, 0.18, 0.12, TRIM, true, 6);
      for (const s of [-1, 1]) arch(M, p, m + (s < 0 ? -r : 0), m + (s < 0 ? 0 : r), m + (s * r) / 2, r * 0.42, spring - 0.3, spring - 0.3, spring + r * 0.62, 0.17, 0.1, TRIM, true, fine ? 5 : 3); for (const s of [-0.5, 0, 0.5]) post(M, p(m + s * r, 0.16), s ? 0.05 : 0.11, y0, spring - 0.3 + (s ? r * 0.6 : 0), fine && !s); band(M, p, m, r * 0.26, 0.1, spring + r * 0.95, 0.16, TRIM, 6);
      M.box(p(m, 0.5)[0], p(m, 0.5)[1], e.dx, e.dz, r + 0.4, 0.5, y0 - 0.45, y0 - 0.1, TRIM); if (mid) { for (const s of [-1, 1]) pinnacle(M, p(m + s * (r + 1), 0.3)[0], p(m + s * (r + 1), 0.3)[1], e.dx, e.dz, 0.4, over(0) + 0.4, 4); row(M, p, m - r - 0.5, m + r + 0.5, y0 - 0.1, y0 + 0.85, 0.4, 0.95, 0.05, 0, false); saint(M, p(m, 0.3), top + 0.6, 3); }
      { const R = 0.62, y = g + 21.6, c = p(m, 0.08); void c; for (let j = 0; j < 8; j++) { const a = (j * Math.PI) / 4, b = a + Math.PI / 4, A = p(m + Math.cos(a) * R, 0.07), B = p(m + Math.cos(b) * R, 0.07), C = p(m, 0.07), nn = p(0, 1), z0 = p(0, 0); M.flat4([[C[0], y, C[1]], [A[0], y + Math.sin(a) * R, A[1]], [B[0], y + Math.sin(b) * R, B[1]], [B[0], y + Math.sin(b) * R, B[1]]], nn[0] - z0[0], 0, nn[1] - z0[1], GLASS); } band(M, p, m, R, 0.25, y, 0.15, TRIM, 6); }
    }
    // a crest like flames, white against the sky
    M.ledge(p(0, 0), p(e.L, 0), top - 0.35, top, 0.35); const c = Math.round(e.L / 1.25); for (let i = 0; i < c; i++) { const m = (e.L * (i + 0.5)) / c, q = p(m, 0.05), H = i % 2 ? 1.25 : 1.9; M.box(q[0], q[1], e.dx, e.dz, 0.16, 0.12, top, top + H * 0.45, TRIM); M.turned(q[0], q[1], [[0.12, top + H * 0.4], [0.36, top + H * 0.58], [0.26, top + H * 0.75], [0, top + H]], 5, TRIM); }
    for (const u of [0, e.L]) pinnacle(M, p(u, -0.4)[0], p(u, -0.4)[1], e.dx, e.dz, 0.55, top, 4.5);
  }
  M.level(h.rings, top - 0.6, PITCHED);
  return top;
}

/** The arcades round the square: storey on storey of arches between columns, laid before the walls that stand there. */
export function arcades(M: Mesh, h: House, v: Venice): void {
  const g = h.ground, top = g + h.eave, fine = h.far === 0;
  for (const e of h.edges) {
    const rows = walked(e, v.x, v.z); if (!rows || e.beside > top - 4) continue;
    const p: P = (u, o) => [e.x + e.dx * u - e.dz * o, e.z + e.dz * u + e.dx * o], n = Math.round(e.L / (rows === 2 ? 3.7 : 3.2)), W = e.L / n, H = (top - g) / rows, up = (a: number, b: number, o: number, y0: number, y1: number, kind = BLANK): void => { const A = p(a, o), B = p(b, o); M.upright(A[0], A[1], B[0], B[1], y0, y1, y1, kind); };
    const lie = (u: number): number => Math.min(g, e.ga + (e.gb - e.ga) * Math.min(1, Math.max(0, u / e.L))) - 0.12; // (the square lies a little lower at one end, and a column stands on it)
    for (let r = 0; r < rows; r++) {
      const y = r ? g + H * r : g, k = rows === 3 && r ? 2 * n : n, w = e.L / k, R = w * (k > n ? 0.32 : 0.34), roof = g + H * (r + 1), spring = Math.min(roof - 0.9 - R, y + H * 0.66);
      up(0, e.L, 0.1, r ? y : g - 0.8, roof, BLANK);
      for (let i = 0; i < k; i++) {
        const m = w * (i + 0.5), y0 = r ? y : lie(m); arch(M, p, w * i, w * (i + 1), m, R, y0, spring, roof - 0.5, 0.75, 0.6, BLANK, false, fine ? 5 : 3); if (fine || k === n) band(M, p, m, R, 0.2, spring, 0.85, TRIM, 6);
        if (r) { // a window behind each arch, with its frame, and a rail before it
          up(w * i + w * 0.16, w * (i + 1) - w * 0.16, 0.6, y, y + 1, TRIM); up(m - R * 0.74, m + R * 0.74, 0.14, y + 0.5, spring, GLASS); lunette(M, p, m, R * 0.74, spring, 0.14, GLASS, 5); if (fine) { const c = p(m, 0.18); M.box(c[0], c[1], e.dx, e.dz, 0.045, 0.04, y + 0.5, spring + R * 0.7, TRIM); M.box(c[0], c[1], e.dx, e.dz, R * 0.74, 0.04, spring - 0.05, spring + 0.05, TRIM); }
        } else { // under the arcade a café's window or a shop's, in a frame of dark wood on a foot of stone, a door in every third; warm light over them
          const a = R * 0.86, head = y0 + Math.min(3.1, (spring - y0) * 0.92), door = i % 3 === 1; up(m - a, m + a, 0.13, y0, y0 + 0.6, door ? TIMBER : TRIM); up(m - a, m + a, 0.14, y0 + 0.6, head, GLASS); lunette(M, p, m, a * 0.9, spring, 0.14, GLASS, 6);
          for (const u of door ? [-1, -0.42, 0, 0.42, 1] : [-1, -0.34, 0.34, 1]) { const c = p(m + u * a, 0.2); M.box(c[0], c[1], e.dx, e.dz, 0.055, 0.06, y0, head, TIMBER); } for (const [v0, v1] of [[head, head + 0.42], [y0 + 0.56, y0 + 0.66]]) { const c = p(m, 0.2); M.box(c[0], c[1], e.dx, e.dz, a + 0.06, 0.07, v0, v1, TIMBER); }
        }
      }
      for (let i = 0; i <= k; i++) { const c = p(w * i, 0.95); if (!r) { const y0 = lie(w * i); M.box(c[0], c[1], e.dx, e.dz, 0.42, 0.42, y0 - 0.4, g + 0.16, TRIM, TRIM); } post(M, c, k > n ? 0.16 : 0.24, y + (r ? 0.4 : 0.14), roof - 0.6, fine); }
      M.ledge(p(0, 0), p(e.L, 0), roof - 0.55, roof, 1.25);
    }
    for (let i = 0; i <= n; i++) if (rows === 2) saint(M, p(W * i, 0.7), top + 0.9, 2.3); else { const c = p(W * i, 0.7); M.turned(c[0], c[1], [[0.2, top], [0.3, top + 0.6], [0, top + 1.4]], 5, TRIM); }
    if (rows === 2) row(M, p, 0, e.L, top, top + 0.9, 0.6, 0.7, 0.07, 0, false);
  }
}

/** One of the three masts for flags, on its foot of bronze; or one of the two columns by the water, with what stands on top of it. */
function mast(M: Mesh, h: House, v: Venice): number {
  const g = h.ground, c = (list: Pt[], n: number, kind: number): void => M.turned(v.x, v.z, list.map(([r, y]) => [r, g + y] as Pt), n, kind);
  if (v.is === 'mast') { c([[1.75, -0.5], [1.75, 0.25], [1.3, 0.25], [1.3, 0.5]], 12, TRIM); c([[1, 0.5], [0.75, 0.9], [0.62, 1.5], [0.7, 2.3], [0.85, 2.7], [0.5, 2.9], [0.3, 3.5]], 14, SHEET); c([[0.24, 3.4], [0.2, 12], [0.11, 27]], 10, BLANK); c([[0, 26.9], [0.3, 27.1], [0.3, 27.4], [0, 27.7]], 8, GILT); return g + 27.7; }
  for (let i = 0; i < 4; i++) c([[3.6 - i * 0.55, i ? i * 0.35 : -0.5], [3.6 - i * 0.55, i * 0.35 + 0.35], [0, i * 0.35 + 0.35]], 16, TRIM);
  c([[1.55, 1.4], [1.55, 1.9], [1.15, 2.2], [1.02, 2.45]], 20, TRIM); c([[1, 2.4], [0.98, 7], [0.86, 13.2]], 24, BLANK); c([[0.95, 13.2], [1.1, 13.6], [1.45, 14.4], [1.55, 14.5], [1.55, 14.9], [0, 14.9]], 16, TRIM);
  const winged = h.facts[0] < 0.36, q = (u: number, l: number, w: number, a: number, b: number): void => M.box(v.x - E[1] * u, v.z + E[0] * u, -E[1], E[0], l, w, g + a, g + b, SHEET);
  void q; if (winged) { const w: P = (u, o) => [v.x - E[1] * u + E[0] * (o - 0.3), v.z + E[0] * u + E[1] * (o - 0.3)]; lion(M, w, 0, g + 14.9, 1.9, SHEET); lion(M, (u, o) => w(u, 0.6 - o), 0, g + 14.9, 1.9, SHEET); } else { saint(M, [v.x, v.z], g + 15.2, 2.8); M.box(v.x, v.z, E[0], E[1], 1.3, 0.35, g + 14.9, g + 15.25, TRIM); const a = v.x + E[0] * 0.75, b = v.z + E[1] * 0.75; M.turned(a, b, [[0.04, g + 15.2], [0.04, g + 18.4]], 5, SHEET); }
  return g + 18;
}

/** The clock tower at the end of the arcades: a street under its arch, a blue dial with the sun's gold on it, Our Lady in a niche, a lion before the stars, and two men of bronze who strike the hour. */
function clock(M: Mesh, h: House, v: Venice): number {
  const g = h.ground, n: Pt = [0.218 * E[0] - 0.976 * E[1], 0.218 * E[1] + 0.976 * E[0]], p = face(v.x + n[0] * 4.3, v.z + n[1] * 4.3, n[0], n[1]), W = 4.1, a = p(1, 0), b = p(0, 0), dx = a[0] - b[0], dz = a[1] - b[1], panel = (u: number, w: number, y0: number, y1: number, kind: number, o = 0.06): void => { const A = p(u - w, o), B = p(u + w, o); M.upright(A[0], A[1], B[0], B[1], g + y0, g + y1, g + y1, kind); };
  M.box(v.x, v.z, dx, dz, W, 4, g + 7.2, g + 23.4, BLANK, TRIM); for (const s of [-1, 1]) { const c = p(s * 3.3, -4.3); M.box(c[0], c[1], dx, dz, 0.8, 4, g - 0.5, g + 7.2, BLANK); }
  arch(M, p, -W, W, 0, 2.4, g - 0.5, g + 4, g + 7.2, 0.06, 3, BLANK, false, 8); band(M, p, 0, 2.4, 0.45, g + 4, 0.2); panel(0, 2.4, -0.5, 6.4, SHEET, -7);
  for (const [y, far] of [[7.2, 0.5], [13.4, 0.45], [17.6, 0.45], [23.2, 0.7]] as const) M.ledge(p(-W, 0), p(W, 0), g + y - 0.2, g + y + 0.35, far);
  for (const s of [-1, 1]) for (const [y0, y1] of [[7.6, 13.2], [13.8, 17.4], [18, 23]]) { const c = p(s * 3.75, 0.15); M.box(c[0], c[1], dx, dz, 0.32, 0.18, g + y0, g + y1, TRIM); }
  const ring = (R: number, wide: number, o: number, kind: number): void => { const k = 28, G = (j: number, q: number): [number, number, number] => { const t = (j * 2 * Math.PI) / k, c = p(Math.cos(t) * q, o); return [c[0], g + 10.4 + Math.sin(t) * q, c[1]]; }; for (let j = 0; j < k; j++) M.flat4([G(j, R - wide), G(j + 1, R - wide), G(j + 1, R), G(j, R)], n[0], 0, n[1], kind); };
  ring(2.75, 0.45, 0.1, TRIM); ring(2.3, 2.3, 0.08, ACCENT); ring(2.25, 0.12, 0.12, GILT); ring(1.6, 0.14, 0.12, GILT); ring(0.5, 0.5, 0.13, GILT);
  for (let j = 0; j < 24; j++) { const t = (j * Math.PI) / 12, c = p(Math.cos(t) * 1.9, 0.12); M.box(c[0], c[1], dx, dz, 0.06, 0.03, g + 10.4 + Math.sin(t) * 1.9 - 0.13, g + 10.4 + Math.sin(t) * 1.9 + 0.13, GILT); }
  panel(0, 0.75, 14.1, 16, ACCENT); lunette(M, p, 0, 0.75, g + 16, 0.06, ACCENT, 6); band(M, p, 0, 0.75, 0.25, g + 16, 0.2, TRIM, 6); saint(M, p(0, 0.25), g + 14, 2.2, GILT); for (const s of [-1, 1]) { panel(s * 2.2, 0.6, 14.2, 16.4, ACCENT); }
  panel(0, 3.3, 18.2, 22.8, ACCENT); for (let j = 0; j < 22; j++) { const u = ((j * 0.618) % 1) * 6 - 3, y = 18.6 + ((j * 0.383) % 1) * 3.9; panel(u, 0.08, y, y + 0.16, GILT, 0.09); }
  lion(M, (u, o) => p(u, o + 0.1), 0, g + 18.7, 2.8, TRIM); { const c = p(0, 0.3); M.box(c[0], c[1], dx, dz, 2.9, 0.28, g + 18.4, g + 18.72, TRIM); }
  row(M, p, -W, W, g + 23.55, g + 24.5, 0.6, 0.2, 0.06, 0, false); M.turned(v.x, v.z, [[0.85, g + 25.2], [0.8, g + 25.5], [0.5, g + 26.4], [0.3, g + 26.8], [0, g + 26.9]], 12, SHEET); M.box(v.x, v.z, dx, dz, 0.5, 0.5, g + 23.4, g + 25.2, TRIM); for (const s of [-1, 1]) saint(M, [v.x + dx * s * 1.7, v.z + dz * s * 1.7], g + 23.6, 2.9, SHEET); cross(M, v.x, v.z, dx, dz, g + 26.9, 1);
  return g + 28;
}

/** Raises one of them whole; null where the house is raised as others are. */
export function venice(M: Mesh, h: House, v: Venice): number | null {
  return v.is === 'basilica' ? basilica(M, h, v) : v.is === 'tower' ? belltower(M, h, v) : v.is === 'palace' ? palace(M, h, v) : v.is === 'mast' || v.is === 'column' ? mast(M, h, v) : v.is === 'clock' ? clock(M, h, v) : null;
}
