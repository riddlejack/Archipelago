// THE GREAT FRONTS WITH TWO FLAT TOWERS, of which Notre-Dame is the one the whole world knows. Three doors of nearly one size sunk between four buttresses, over them a row of kings from
// one end to the other, the rose with a pair of windows on either side under one arch, an open arcade one sees the sky through, and the towers with two tall slits each. Its storeys run
// through the towers and what is between them, so that it is one drawing: the map gives the place, the breadth and the height.
import { BLANK, LEVEL, PITCHED, TRIM, type Mesh, type Pt } from './houses-mesh';
import { arched, traceried, wheel } from './cathedral';
import { lancet, pinnacle } from './belfries';
import { portal } from './westfront';
import type { House } from './houses-raise';

/** The heights at which its storeys end, in parts of the whole: doors, kings, rose, open arcade, rail. */
interface Kind { rows: readonly [number, number, number, number, number]; /** the needle over the crossing: how far behind the front, its foot and its tip in metres */ needle?: readonly [number, number, number] }
/** Where the middle of its front stands, the way it looks, the middles of its towers to either side, half the breadth of one, the ground and the top. */
export interface Front extends Kind { x: number; z: number; ax: number; az: number; off: number; half: number; base: number; tip: number }
const KNOWN: readonly (readonly [number, number, Kind])[] = [
  [48.8532, 2.3492, { rows: [0.262, 0.322, 0.535, 0.64, 0.668], needle: [72, 42, 96] }], // Paris, Notre-Dame
];
type P = (u: number, o: number) => Pt;
/** Those within sight. */
export function fronts(lat: number, lon: number): (Kind & { x: number; z: number })[] {
  const k = 111195 * Math.cos((lat * Math.PI) / 180);
  return KNOWN.map(([a, b, kind]) => ({ ...kind, x: (b - lon) * k, z: (lat - a) * 111195 })).filter((f) => Math.hypot(f.x, f.z) < 3000);
}

/** A row of pointed arches on slender columns from `a` to `b`, with somebody of stone in each if `kings`. */
export function row(M: Mesh, p: P, a: number, b: number, y0: number, y1: number, each: number, o: number, thick: number, kings: number, fine: boolean): void {
  const n = Math.max(1, Math.round((b - a) / each)), W = (b - a) / n, half = W / 2 - thick, spring = y1 - 0.35 - 1.73 * half * 0.92, [c, d] = [p(0, 0), p(1, 0)], ux = d[0] - c[0], uz = d[1] - c[1], k = fine ? 4 : 2;
  const g = (u: number, y: number, q: number): [number, number, number] => { const e = p(u, q); return [e[0], y, e[1]]; }, over = (s: number): number => spring + 0.92 * Math.sqrt(Math.max(0, 4 * half * half - (half + Math.abs(s)) ** 2));
  for (let i = 0; i <= n; i++) { const e = p(a + W * i, o); M.turned(e[0], e[1], [[thick * 1.7, y0], [thick * 1.7, y0 + 0.2], [thick, y0 + 0.32], [thick * 0.94, spring - 0.25], [thick * 1.9, spring - 0.02], [thick * 1.9, spring + 0.1]], fine ? 7 : 4, TRIM); }
  for (let i = 0; i < n; i++) {
    const m = a + W * (i + 0.5);
    for (let j = 0; j < 2 * k; j++) { const s = -half + (half * j) / k, t = s + half / k; for (const w of [1, -1]) { const A = g(m + s, 0, o + 0.16 * w), B = g(m + t, 0, o + 0.16 * w); if (w > 0) M.upright(A[0], A[2], B[0], B[2], over(s), y1, y1, TRIM, 0, 0, over(t)); else M.upright(B[0], B[2], A[0], A[2], over(t), y1, y1, TRIM, 0, 0, over(s)); } }
    for (const s of [-1, 1]) { const A = p(m + s * half, o + 0.16), B = p(m + s * (W / 2), o + 0.16), [q, r] = s < 0 ? [B, A] : [A, B]; M.upright(q[0], q[1], r[0], r[1], spring, y1, y1, TRIM); }
    if (kings) { const e = p(m, o - kings), H = y1 - y0 - 0.9, f = Math.min(0.42, W * 0.27); M.turned(e[0], e[1], [[f * 1.1, y0], [f * 1.1, y0 + 0.25], [f * 0.92, y0 + 0.3], [f * 1.05, y0 + H * 0.55], [f * 1.12, y0 + H * 0.72], [f * 0.42, y0 + H * 0.8], [f * 0.5, y0 + H * 0.88], [f * 0.52, y0 + H * 0.94], [f * 0.3, y0 + H]], fine ? 8 : 5, TRIM); }
  }
  const e = p((a + b) / 2, o); M.box(e[0], e[1], ux, uz, (b - a) / 2, 0.3, y1, y1 + 0.3, TRIM);
}

/** Raises all of it. Returns how high it is. */
export function raiseFront(M: Mesh, h: House, w: Front): number {
  const fine = h.far === 0, T = w.tip - w.base, y = (k: number): number => w.base + T * k, [k0, k1, k2, k3, k4] = w.rows, out = w.off + w.half, gap = w.off - w.half, deep = 2 * w.half, bw = Math.min(2.6, w.half * 0.34);
  const dx = w.az, dz = -w.ax, face = (cx: number, cz: number, nx: number, nz: number): P => { const ux = nz, uz = -nx; return (u, o) => [cx + ux * u + nx * o, cz + uz * u + nz * o]; };
  const p = face(w.x, w.z, w.ax, w.az), wall = (q: P, a: number, b: number, o: number, y0: number, y1: number): void => { const A = q(a, o), B = q(b, o); M.upright(A[0], A[1], B[0], B[1], y0, y1, y1, BLANK); };
  const box = (u: number, o0: number, o1: number, half: number, y0: number, y1: number): void => { const c = p(u, (o0 + o1) / 2); M.box(c[0], c[1], dx, dz, half, (o1 - o0) / 2, y0, y1, BLANK, TRIM); };
  const ledge = (q: P, a: number, b: number, o: number, y1: number, far = 0.35): void => { M.ledge(q(a, o), q(b, o), y1 - 0.42, y1, far); };
  // ---- the body behind it
  const back = face(w.x - w.ax * deep, w.z - w.az * deep, -w.ax, -w.az), ends = [1, -1].map((s) => face(w.x + dx * out * s - (w.ax * deep) / 2, w.z + dz * out * s - (w.az * deep) / 2, dx * s, dz * s));
  wall(back, -out, out, 0, w.base - 1, y(k2));
  // ---- the doors, sunk between the buttresses
  const front = 3.1, piers = [-out + bw / 2, -gap - bw * 0.1, gap + bw * 0.1, out - bw / 2], bays = [[piers[0] + bw / 2, piers[1] - bw / 2], [piers[1] + bw / 2, piers[2] - bw / 2], [piers[2] + bw / 2, piers[3] - bw / 2]];
  bays.forEach(([a, b], i) => { const m = (a + b) / 2, L = (b - a) / 2, r = Math.min(i === 1 ? 3 : 2.7, (L - 0.7) / 1.6); portal(M, (u, o) => p(u, o + 0.1), m, r, w.base, y(k0), fine, L); });
  piers.forEach((u) => { box(u, 0, front + 0.35, bw / 2, w.base - 1, y(k0)); box(u, 0, front - 0.6, bw / 2, y(k0), y(k1)); box(u, 0, 2.1, bw / 2 - 0.1, y(k1), y(k2)); box(u, 0, 1.5, bw / 2 - 0.2, y(k2), y(k3)); });
  if (fine) for (const u of piers) { const c = p(u, front + 0.2), v = w.base + T * 0.12; M.turned(c[0], c[1], [[0.5, v], [0.42, v + 0.3], [0.5, v + 1.7], [0.2, v + 1.95], [0.24, v + 2.4], [0, v + 2.6]], 7, TRIM); M.box(c[0], c[1], dx, dz, 0.75, 0.5, v - 0.35, v, TRIM); pinnacle(M, c[0], c[1], dx, dz, 0.55, v + 3.2, 3.4); } // a saint under a canopy on each
  // ---- eight and twenty kings
  M.level([[...p(-out, 0), ...p(-out, front + 0.4), ...p(out, front + 0.4), ...p(out, 0)].reduce<number[]>((r, v) => (r.push(v), r), [])], y(k0) + 0.05, LEVEL);
  wall(p, -out, out, front - 0.75, y(k0), y(k1)); ledge(p, -out, out, front + 0.35, y(k0) + 0.1, 0.4);
  row(M, p, -out + 0.3, out - 0.3, y(k0) + 0.1, y(k1) - 0.3, 1.55, front + 0.2, 0.13, 0.35, fine); ledge(p, -out, out, front + 0.3, y(k1) + 0.05, 0.45);
  for (const s of [-1, 1]) { const a = p(s * out, 0), b = p(s * out, front - 0.75), [c, d] = s > 0 ? [b, a] : [a, b]; M.upright(c[0], c[1], d[0], d[1], y(k0), y(k1), y(k1), BLANK); }
  M.level([[...p(-out, 0), ...p(-out, front + 0.4), ...p(out, front + 0.4), ...p(out, 0)]], y(k1), LEVEL);
  row(M, p, -out + 0.2, out - 0.2, y(k1), y(k1) + 1.25, 0.8, front + 0.35, 0.07, 0, false); // the rail before the rose
  // ---- the rose, and beside it two windows under one arch
  const y0 = y(k1), y1 = y(k2), H = y1 - y0, R = Math.min(gap - bw * 0.55, H * 0.42, 5), eye = y0 + H * 0.52; wall(p, -out, out, 0.7, y0, y1);
  const q: P = (u, o) => p(u, o + 0.7);
  wheel(M, q, 0, eye, R, fine); if (R > 2) { M.ledge(p(-gap + bw * 0.4, 0.7), p(gap - bw * 0.4, 0.7), y1 - 1.2, y1 - 0.9, 0.25); for (const s of [-1, 1]) for (const v of [0.86, 1.02]) { const c = p(s * (gap - bw * 0.45) * v, 0.85); M.turned(c[0], c[1], [[0.16, y0], [0.16, y0 + H * 0.62], [0.3, y0 + H * 0.64]], 6, TRIM); } }
  for (const s of [-1, 1]) {
    const [a, b] = bays[s < 0 ? 0 : 2], m = (a + b) / 2, L = (b - a) / 2 - 0.35, spring = y1 - 0.9 - 1.73 * L * 0.86, l = L * 0.36, c0 = L * 0.48;
    for (const i of [0, 1, 2]) arched(M, q, m, L * 0.86 - i * 0.28, spring, 0.2, 0.45 - i * 0.14, fine ? 9 : 5);
    for (const t of [-1, 1]) { traceried(M, q, m + t * c0, l, y0 + 0.9, spring + L * 0.5, fine); for (const v of [0.9, 1.0]) { const c = q(m + t * L * v, 0.2); M.turned(c[0], c[1], [[0.15, y0], [0.15, spring - 0.2], [0.27, spring]], 6, TRIM); } }
    wheel(M, q, m, spring + L * 0.93, L * 0.19, fine);
  }
  ledge(p, -out, out, 1.6, y1 + 0.05, 0.6); ledge(p, -out, out, 0.7, y1 - 0.4, 0.5);
  M.level([[...p(-out, -deep), ...p(-out, 2.2), ...p(out, 2.2), ...p(out, -deep)]], y1, LEVEL);
  // ---- the open arcade: columns twice as high as any others, and between the towers only the sky behind them
  row(M, p, -out + 0.5, out - 0.5, y1 + 0.05, y(k3), 1.25, 1.35, 0.13, 0, fine); if (fine) row(M, p, -out + 0.5 + 0.62, out - 0.5 - 0.62, y1 + 0.05, y(k3) - 0.1, 1.25, 0.95, 0.09, 0, false);
  { const c = p(0, 1.1); M.box(c[0], c[1], dx, dz, out, 0.75, y(k3), y(k3) + 0.45, TRIM, LEVEL, true); } ledge(p, -out, out, 1.85, y(k3) + 0.45, 0.4);
  row(M, p, -out + 0.2, out - 0.2, y(k3) + 0.45, y(k4), 0.9, 1.6, 0.09, 0, false);
  if (fine) for (let i = 0; i <= 8; i++) { const c = p(-out + 0.6 + ((out - 0.6) * i) / 4, 1.9), v = y(k4); M.turned(c[0], c[1], [[0.3, v], [0.36, v + 0.7], [0.18, v + 0.95], [0.26, v + 1.3], [0, v + 1.6]], 5, TRIM); } // the beasts that look down
  // ---- the ends, and the towers
  for (const [i, e] of ends.entries()) { void i; wall(e, -w.half, w.half, 0, w.base - 1, y1); for (const [a, b] of [[0.16, 0.5], [0.56, 0.94]] as const) for (const t of [-1, 1]) traceried(M, e, t * w.half * 0.42, w.half * 0.17, w.base + (y1 - w.base) * a, w.base + (y1 - w.base) * b, fine); ledge(e, -w.half, w.half, 0, y(k0), 0.5); ledge(e, -w.half, w.half, 0, y(k1), 0.4); ledge(e, -w.half, w.half, 0, y1, 0.6); for (const t of [-1, 1]) for (const [v0, v1, o] of [[-1, k0, 2.6], [k0, k1, 2], [k1, k3, 1.4]] as const) { const c = e(t * (w.half - bw / 2), o / 2), g = e(1, 0), f = e(0, 0); M.box(c[0], c[1], g[0] - f[0], g[1] - f[1], bw / 2, o / 2, v0 < 0 ? w.base - 1 : y(v0), y(v1), BLANK, TRIM); } }
  for (const s of [-1, 1]) {
    const cx = w.x + dx * w.off * s - (w.ax * deep) / 2, cz = w.z + dz * w.off * s - (w.az * deep) / 2, r = w.half - 0.7, foot = y1, top = w.tip - 1.5, sill = y(k4) + 0.4, tall = top - sill;
    for (const [nx, nz] of [[w.ax, w.az], [dx, dz], [-w.ax, -w.az], [-dx, -dz]] as const) {
      const f = face(cx + nx * r, cz + nz * r, nx, nz), e = r * 0.34, l = r * 0.235;
      wall(f, -r, r, 0, foot, top);
      for (const t of [-1, 1]) { lancet(M, f, t * e, l, sill + 0.4, top - tall * 0.13, false, fine); for (const v of [1, 2]) arched(M, f, t * e, l + v * 0.3, top - tall * 0.13 - 1.73 * l, 0.17, 0.2 + v * 0.14, fine ? 7 : 4); for (const v of [-1, 1]) { const c = f(t * e + v * (l + 0.55), 0.22); M.turned(c[0], c[1], [[0.14, sill], [0.14, top - tall * 0.13 - 1.73 * l], [0.26, top - tall * 0.12 - 1.73 * l]], 6, TRIM); } }
      ledge(f, -r, r, 0, top - tall * 0.055, 0.3); ledge(f, -r, r, 0, top, 0.75);
      row(M, f, -r - 0.4, r + 0.4, top, w.tip, 0.95, 0.55, 0.09, 0, false);
      for (const t of [-1, 1]) for (const [v1, o, b] of [[0.55, 1.15, 0.2], [0.955, 0.8, 0.17]] as const) { const c = f(t * (r - r * b), o / 2), g = f(1, 0), n = f(0, 0); M.box(c[0], c[1], g[0] - n[0], g[1] - n[1], r * b, o / 2, foot, sill + tall * v1, BLANK, TRIM); }
    }
    M.level([[1, 1, 1, -1, -1, -1, -1, 1].reduce<number[]>((a, v, i, l) => (i % 2 ? a : (a.push(cx + (w.ax * v + dx * l[i + 1]) * r, cz + (w.az * v + dz * l[i + 1]) * r), a)), [])], top, LEVEL);
  }
  if (w.needle) { // the needle of oak and lead over the crossing: two open storeys, a slim spire with leaves up its edges
    const [d, y0_, tip] = w.needle, x = w.x - w.ax * d, z = w.z - w.az * d, a = w.base + y0_, b = w.base + tip, H8 = b - a, r = 2.5;
    M.turned(x, z, [[r * 1.3, a - 4], [r * 1.2, a]], 8, PITCHED);
    for (const [v0, v1, q0] of [[0, 0.13, 1], [0.13, 0.25, 0.82]] as const) { for (let i = 0; i < 8; i++) { const g = (i * Math.PI) / 4, c: Pt = [x + Math.cos(g) * r * q0, z + Math.sin(g) * r * q0]; M.turned(c[0], c[1], [[0.26, a + H8 * v0], [0.22, a + H8 * v1], [0.34, a + H8 * v1 + 0.3], [0, a + H8 * v1 + 2.6]], 5, PITCHED); } M.turned(x, z, [[r * q0 * 1.12, a + H8 * v1 - 0.8], [r * q0 * 1.16, a + H8 * v1 - 0.2], [r * q0 * 0.8, a + H8 * v1]], 8, PITCHED); }
    M.turned(x, z, [[r * 0.5, a], [r * 0.5, a + H8 * 0.25]], 8, PITCHED); M.turned(x, z, [[r * 0.66, a + H8 * 0.25], [0.12, b - 3], [0.42, b - 2.7], [0.1, b - 2.2], [0, b]], 8, PITCHED);
    for (let i = 0; i < 8; i++) for (let v = 1; v < (fine ? 14 : 7); v++) { const k = v / (fine ? 14 : 7), g = (i * Math.PI) / 4, q0 = r * 0.66 * (1 - k) + 0.1, e = a + H8 * (0.25 + 0.7 * k); M.turned(x + Math.cos(g) * q0, z + Math.sin(g) * q0, [[0, e - 0.15], [0.24, e + 0.2], [0, e + 0.5]], 4, PITCHED); }
  }
  return w.tip;
}
