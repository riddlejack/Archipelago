// THE CATHEDRALS OF SPAIN, where the rules for the north go wrong. Palma's is one outline on the map with one height in it: a hall forty-four metres high held up by two rows of
// piers like towers, with a wheel of glass over its choir, and it stood there as a warehouse. And beside Seville's, Toledo's or Granada's lie long low wings that were built two
// centuries later: sacristies, chapter houses and courts in the manner of Rome, pale stone between flat pilasters, a heavy cornice, a balustrade and a vase over every pilaster.
import { BLANK, IRON, LEVEL, TRIM, type Mesh, type Pt } from './houses-mesh';
import { lancet, pinnacle } from './belfries';
import { cross, traceried, wheel, within } from './cathedral';
import { coping, portal } from './westfront';
import type { Edge, House } from './houses-raise';

type P = (u: number, o: number) => Pt;
const GLASS = 11, PALMA = [39.5675, 2.6483] as const, D: Pt = [0.8496, 0.5274], MID = 7.05; // (along its nave to the choir)
export interface Spain { is: 'palma' | 'wing' | 'giralda'; x: number; z: number }

/** Finds them. Of a great church's pieces those are wings that are low and flat and broad, and stand where they can be seen. */
export function spanish(all: House[], cc: string, lat: number, lon: number): void {
  if (!/^(ES|PT|MX|PE|EC|CO|BO|GT)$/.test(cc)) return;
  const X = (PALMA[1] - lon) * 111195 * Math.cos((lat * Math.PI) / 180), Z = (lat - PALMA[0]) * 111195, church = all.filter((h) => h.use === 'church' && !h.hung), great = church.filter((h) => h.eave > 21 && h.area > 500);
  if (Math.hypot(X, Z) < 2500) {
    const own = all.filter((h) => { const x = h.x - X, z = h.z - Z, t = x * D[0] + z * D[1], n = -x * D[1] + z * D[0]; return t > -54 && t < 68 && n > -38 && n < 36 && h.use === 'church'; }).sort((p, q) => q.area - p.area);
    if (own[0]?.area > 2500) {
      const h = own[0], f = h.facts; h.spain = { is: 'palma', x: X, z: Z }; h.gothic = undefined; h.dome = ''; h.towered = true;
      for (const q of [0, 1, 2]) { f[q] = f[44 + q] = [0.55, 0.41, 0.27][q]; f[8 + q] = [0.58, 0.455, 0.32][q]; f[16 + q] = 0.028; } f[3] = 19; f[4] = 0.42; f[5] = 0.33; f[6] = 0.23; f[7] = 14; f[48] = 0.25;
      if (own.length > 1) { const gone = new Set(own.slice(1)); all.splice(0, all.length, ...all.filter((o) => !gone.has(o))); }
    }
  }
  { // Seville's tower, which its Moorish builders left of brick and in lozenges, and to which the cathedral gave a house of bells
    const x = (-5.99254 - lon) * 111195 * Math.cos((lat * Math.PI) / 180), z = (lat - 37.38618) * 111195, own = all.filter((h) => Math.hypot(h.x - x, h.z - z) < 5 && h.area < 260);
    if (own.length) {
      const h = own.sort((p, q) => Number(p.hung) - Number(q.hung) || q.area - p.area)[0], f = h.facts, long = [...h.edges].sort((p, q) => q.L - p.L)[0]; h.spain = { is: 'giralda', x: long.dx, z: long.dz }; h.gothic = undefined; h.belfry = undefined; h.dome = ''; h.towered = true;
      for (const q of [0, 1, 2]) { f[q] = f[44 + q] = [0.5, 0.335, 0.21][q]; f[8 + q] = [0.6, 0.5, 0.36][q]; f[16 + q] = 0.03; } f[3] = 16; f[48] = 0.2;
      const gone = new Set(own.slice(1)); all.splice(0, all.length, ...all.filter((o) => !gone.has(o)));
    }
  }
  for (const h of church) {
    if (h.spain || h.belfry || h.area < 240 || h.area > 2600 || h.eave > 15 || h.roof !== 'flat' || h.far > 1) continue;
    const by = great.filter((g) => Math.hypot(g.x - h.x, g.z - h.z) < 80).sort((p, q) => q.area - p.area)[0];
    if (!by || church.some((g) => g !== h && g.eave > 16 && g.area > 90 && within(h.rings[0], g.x, g.z))) continue; // (León's aisles, which the map draws in one piece round the nave, are no wing)
    h.spain = { is: 'wing', x: 0, z: 0 }; h.gothic = undefined; h.towered = true; h.eave = Math.max(h.eave, 11.5);
    for (const q of [0, 1, 2]) { h.facts[q] = h.facts[44 + q] = Math.min(0.62, by.facts[q] * 1.1); h.facts[8 + q] = Math.min(0.66, by.facts[q] * 1.2); } h.facts[3] = 19; h.facts[48] = 0.2;
  }
}

const at = (e: Edge): P => (u, o) => [e.x + e.dx * u - e.dz * o, e.z + e.dz * u + e.dx * o];
/** A vase of stone with a flame, on its pedestal. */
const vase = (M: Mesh, c: Pt, dx: number, dz: number, y: number, tall: number, fine: boolean): void => { const q = tall * 0.13; M.box(c[0], c[1], dx, dz, q * 1.25, q * 1.25, y, y + tall * 0.34, BLANK, TRIM); M.turned(c[0], c[1], [[q * 0.85, y + tall * 0.34], [q * 0.42, y + tall * 0.38], [q * 0.66, y + tall * 0.46], [q * 0.92, y + tall * 0.55], [q * 0.94, y + tall * 0.6], [q * 0.7, y + tall * 0.66], [q * 0.4, y + tall * 0.72], [q * 0.34, y + tall * 0.82], [q * 0.5, y + tall * 0.87], [q * 0.5, y + tall * 0.92], [0, y + tall]], fine ? 9 : 5, TRIM); };

/** A wing in the manner of Rome. */
function wing(M: Mesh, h: House): number {
  const top = h.ground + h.eave, fine = h.far === 0;
  for (const e of h.edges) {
    if (e.L < 0.05 || e.beside > top - 1.5) continue;
    const p = at(e), g = Math.max(e.ga, e.gb), foot = Math.min(h.foot, e.ga, e.gb), H = top - g, up = (a: number, b: number, o: number, y0: number, y1: number, kind = BLANK): void => { const A = p(a, o), B = p(b, o); M.upright(A[0], A[1], B[0], B[1], y0, y1, y1, kind, 0, a); }, block = (u: number, o: number, l: number, w: number, y0: number, y1: number, kind = TRIM): void => { const c = p(u, o); M.box(c[0], c[1], e.dx, e.dz, l, w, y0, y1, kind); };
    up(0, e.L, 0, foot, top);
    M.ledge(p(0, 0), p(e.L, 0), top - 0.35, top, 0.75); M.ledge(p(0, 0), p(e.L, 0), top - 0.75, top - 0.35, 0.42); M.ledge(p(0, 0), p(e.L, 0), top - 2, top - 1.72, 0.2);
    if (e.beside < g + 1) { block(e.L / 2, 0.12, e.L / 2, 0.16, foot, g + 0.9, BLANK); M.ledge(p(0, 0.2), p(e.L, 0.2), g + 0.9, g + 1.15, 0.12); }
    if (e.L < 2.4) continue;
    const n = Math.max(1, Math.round(e.L / 5)), W = e.L / n;
    for (let i = 0; i <= n; i++) {
      const u = Math.min(e.L - 0.55, Math.max(0.55, W * i)); block(u, 0.12, 0.5, 0.17, g + 1.1, top - 2, BLANK); block(u, 0.14, 0.62, 0.24, g + 1.1, g + 1.6); block(u, 0.14, 0.6, 0.26, top - 2.45, top - 2); // (the pilaster, its foot and its head)
      block(u, 0.2, 0.55, 0.26, top - 1.72, top - 0.75, BLANK); const c = p(u, 0.1); vase(M, c, e.dx, e.dz, top, 3, fine);
      if (i === n) break;
      const m = W * (i + 0.5), half = Math.min(0.72, W * 0.17), y0 = g + H * 0.42, y1 = g + H * 0.66;
      if (W > 3) {
        up(m - half, m + half, 0.03, y0, y1, GLASS); if (fine) { for (let k = 1; k < 6; k++) block(m - half + (k * half) / 3, 0.1, 0.02, 0.02, y0, y1, IRON); for (let k = 1; k < 7; k++) block(m, 0.1, half, 0.015, y0 + ((y1 - y0) * k) / 7 - 0.015, y0 + ((y1 - y0) * k) / 7 + 0.015, IRON); }
        for (const s of [-1, 1]) block(m + s * (half + 0.14), 0.1, 0.15, 0.13, y0 - 0.1, y1 + 0.15); block(m, 0.1, half + 0.3, 0.13, y1, y1 + 0.32); M.ledge(p(m - half - 0.55, 0), p(m + half + 0.55, 0), y1 + 0.5, y1 + 0.68, 0.34); M.ledge(p(m - half - 0.5, 0), p(m + half + 0.5, 0), y0 - 0.36, y0 - 0.12, 0.36);
        // over it a flat curve of stone, under it a panel
        const k = fine ? 8 : 4, R = half + 0.55, rise = 0.55, c0 = p(0, 0), c1 = p(0, 1), q = (j: number, o: number, d: number): [number, number, number] => { const s = -R + (2 * R * j) / k, c = p(m + s, o); return [c[0], y1 + 0.68 + rise * (1 - (s / R) ** 2) + d, c[1]]; };
        for (let j = 0; j < k; j++) { M.flat4([q(j, 0.34, -0.02), q(j + 1, 0.34, -0.02), q(j + 1, 0.34, 0.16), q(j, 0.34, 0.16)], c1[0] - c0[0], 0, c1[1] - c0[1], TRIM); M.flat4([q(j, 0.34, 0.16), q(j + 1, 0.34, 0.16), q(j + 1, 0, 0.16), q(j, 0, 0.16)], 0, 1, 0, TRIM); M.flat4([q(j, 0, -0.02), q(j + 1, 0, -0.02), q(j + 1, 0.34, -0.02), q(j, 0.34, -0.02)], 0, -1, 0, TRIM); }
        for (const [a, b] of [[g + 1.75, y0 - 0.75], [y1 + 1.75, top - 2.5]]) if (b - a > 0.6) { for (const y of [a, b]) block(m, 0.03, W / 2 - 0.95, 0.05, y - 0.05, y + 0.05); for (const s of [-1, 1]) block(m + s * (W / 2 - 0.95), 0.03, 0.05, 0.05, a, b); }
      }
      // the balustrade between two vases
      block(m, 0.1, W / 2 - 0.4, 0.17, top, top + 0.16); block(m, 0.1, W / 2 - 0.4, 0.17, top + 0.84, top + 1);
      const k = Math.max(2, Math.round((W - 1) / (fine ? 0.36 : 0.6))); for (let j = 0; j < k; j++) { const c = p(W * i + 0.5 + ((W - 1) * (j + 0.5)) / k, 0.1); M.turned(c[0], c[1], [[0.07, top + 0.16], [0.13, top + 0.36], [0.05, top + 0.6], [0.08, top + 0.84]], fine ? 6 : 4, TRIM); }
    }
  }
  M.level(h.rings, top - 0.05, LEVEL);
  return top + 3;
}

/** Palma, "La Seu". Along the nave `t` from the west front (-49) to the end of the choir (67), across it `n` from the middle. */
function palma(M: Mesh, h: House, v: Spain): number {
  const g = h.ground, f = h.foot, fine = h.far < 2, w = (t: number, n: number): Pt => [v.x + D[0] * t - D[1] * (n + MID), v.z + D[1] * t + D[0] * (n + MID)];
  const box = (t0: number, t1: number, n0: number, n1: number, y0: number, y1: number, kind = BLANK, top = kind): void => { const c = w((t0 + t1) / 2, (n0 + n1) / 2); M.box(c[0], c[1], D[0], D[1], (t1 - t0) / 2, (n1 - n0) / 2, y0, y1, kind, top); };
  const belt = (t0: number, t1: number, n0: number, n1: number, y: number, far = 0.18, tall = 0.35): void => box(t0 - far, t1 + far, n0 - far, n1 + far, y - tall, y, TRIM);
  const flank = (s: number, out: number): P => (u, o) => w(s * u, s * (out + o)), west: P = (u, o) => w(-48.5 - o, u), east = (t: number): P => (u, o) => w(t + o, -u);
  const spike = (t: number, n: number, q: number, y: number, tall: number): void => { const c = w(t, n); pinnacle(M, c[0], c[1], D[0], D[1], q, y, tall); };
  const T0 = -48, T1 = 32.4, N = 8, W = (T1 - T0) / N, CH = 27.4, AI = 19.4, NA = 10.2, y20 = g + 18.6, y30 = g + 30.4, y44 = g + 43.6;
  box(T0, T1, -CH, CH, f, y20, BLANK, LEVEL); box(T0, T1, -AI, AI, y20, y30, BLANK, LEVEL); box(T0, T1, -NA, NA, y30, y44, BLANK, LEVEL);
  for (const s of [-1, 1]) {
    const low = flank(s, CH), mid = flank(s, AI), high = flank(s, NA), U = (t: number): number => s * t;
    for (let i = 0; i <= N; i++) { // the great piers: towers as deep as the chapels, in courses, some of them ending in a pair of spikes
      const t = Math.min(T1 - 1.2, Math.max(T0 + 1.2, T0 + W * i)), a = s > 0 ? AI + 0.2 : -CH - 0.9, b = s > 0 ? CH + 0.9 : -AI - 0.2, end = i === N || i === 0, tip = g + (i % 2 ? 37.4 : 36.2) + (end ? 1.5 : 0);
      box(t - 1.25, t + 1.25, a, b, f, tip); for (const y of [9.5, 18.6, 24, 29.5, 34]) belt(t - 1.25, t + 1.25, a, b, g + y, 0.14, 0.3); belt(t - 1.25, t + 1.25, a, b, tip, 0.22, 0.4);
      if (end) for (const n of [0.18, 0.82]) spike(t, a + (b - a) * n, 0.75, tip, 7.5);
      // two arches in the air from every pier to the nave
      for (const [y0, y1, thick] of [[31.2, 35, 1], [36.2, 40.6, 1]] as const) { const k = fine ? 7 : 4, y = (e: number): number => g + (y1 - ((y1 - y0) * (1 - Math.cos((e * Math.PI) / 2)))) , n = (e: number): number => s * (NA + (AI + 0.6 - NA) * e);
        for (let j = 0; j < k; j++) { const e0 = j / k, e1 = (j + 1) / k, A = w(t - 0.4, n(e0)), B = w(t - 0.4, n(e1)), C = w(t + 0.4, n(e1)), E_ = w(t + 0.4, n(e0)), ya = y(e0), yb = y(e1), over = (e: number): number => g + y1 + 1.1 - (y1 - y0) * 0.75 * e;
          const [L0, L1, R0, R1] = s > 0 ? [A, B, C, E_] : [E_, C, B, A], yl = [ya, yb]; void thick;
          M.upright(L0[0], L0[1], L1[0], L1[1], yl[0], over(e0), over(e1), BLANK, 0, 0, yl[1]); M.upright(R0[0], R0[1], R1[0], R1[1], yl[1], over(e1), over(e0), BLANK, 0, 0, yl[0]);
          M.flat4([[A[0], over(e0), A[1]], [B[0], over(e1), B[1]], [C[0], over(e1), C[1]], [E_[0], over(e0), E_[1]]], 0, 1, 0, TRIM); M.flat4([[A[0], ya, A[1]], [E_[0], ya, E_[1]], [C[0], yb, C[1]], [B[0], yb, B[1]]], 0, -1, 0, BLANK); } }
      if (!end) spike(t, s * (NA + 0.3), 0.5, y44, 4.2);
      if (i === N) break;
      const door = i === 2 && s > 0, m = T0 + W * (i + 0.5);
      if (door) portal(M, low, U(m), 3.1, g, g + 17.6, fine, W / 2 - 1.3); else {
        // between them on the chapels' wall three thin ones, close as the pipes of an organ, each with its own spike
        for (const k of [-0.5, 0, 0.5]) { const t1 = m + k * (W - 2.5), n0 = s > 0 ? CH : -CH - 1.1; box(t1 - 0.42, t1 + 0.42, n0, n0 + 1.1, f, y20 - 1); for (const y of [7, 13]) belt(t1 - 0.42, t1 + 0.42, n0, n0 + 1.1, g + y, 0.08, 0.22); spike(t1, n0 + 0.55, 0.4, y20 - 1, 4); }
        for (const k of [-0.75, -0.25, 0.25, 0.75]) lancet(M, low, U(m + k * (W - 2.5)), 0.4, g + 8, g + 16, false, fine);
      }
      M.ledge(low(U(m) - W / 2, 0), low(U(m) + W / 2, 0), y20 - 0.4, y20, 0.3); traceried(M, mid, U(m), 1.5, y20 + 2, y30 - 1, fine); traceried(M, high, U(m), 1.7, y30 + 3.4, y44 - 1.6, fine);
    }
    for (const [p, y] of [[mid, y30], [high, y44]] as const) { const a = p(Math.min(U(T0), U(T1)), 0), b = p(Math.max(U(T0), U(T1)), 0); M.ledge(a, b, y - 0.45, y, 0.35); M.ledge(a, b, y + 0.75, y + 1, 0.12); }
  }
  // ---- the west front: a gable between two slim round-cornered turrets with spires, a deep door, a wheel over it, and lower turrets at the outer corners
  portal(M, west, 0, 3.9, g, g + 22, fine, 9); wheel(M, west, 0, g + 33, 4.2, fine); for (const s of [-1, 1]) coping(M, west, s < 0 ? -9 : 0, y44 + (s < 0 ? 0 : 9), s < 0 ? 0 : 9, y44 + (s < 0 ? 9 : 0), 0.3, 0.5, fine ? 7 : 3);
  for (let i = 0; i < 6; i++) { const a = -9 + 3 * i, b = a + 3, y = (u: number): number => y44 + 9 * (1 - Math.abs(u) / 9), A = west(a, 0), B = west(b, 0); M.upright(A[0], A[1], B[0], B[1], y44 - 0.3, y(a), y(b), BLANK); const C = west(b, -0.8), E_ = west(a, -0.8); M.upright(C[0], C[1], E_[0], E_[1], y44 - 0.3, y(b), y(a), BLANK); }
  { const c = west(0, -0.2); cross(M, c[0], c[1], -D[1], D[0], y44 + 9, 2); }
  const turret = (t: number, n: number, r: number, y0: number, y1: number, tip: number): void => { const c = w(t, n), k = 8; M.turned(c[0], c[1], [[r, y0], [r, y1]], k, BLANK, Math.PI / 8); for (let y = y0 + 9; y < y1 - 2; y += 6.5) M.turned(c[0], c[1], [[r, y - 0.3], [r + 0.18, y - 0.1], [r, y + 0.15]], k, TRIM, Math.PI / 8); M.turned(c[0], c[1], [[r, y1 - 0.6], [r + 0.35, y1 - 0.3], [r + 0.35, y1], [r * 0.86, y1 + 0.05], [r * 0.12, tip - 1.4], [r * 0.3, tip - 1.1], [0, tip]], k, TRIM, Math.PI / 8); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; pinnacle(M, c[0] + Math.cos(a) * r * 0.98, c[1] + Math.sin(a) * r * 0.98, D[0], D[1], r * 0.13, y1, r * 1.7); if (fine) for (let j = 1; j < 6; j++) { const q = 1 - j / 6.4; M.turned(c[0] + Math.cos(a) * r * 0.9 * q, c[1] + Math.sin(a) * r * 0.9 * q, [[0, y1 + (tip - y1) * (j / 6.4)], [0.2, y1 + (tip - y1) * (j / 6.4) + 0.25], [0, y1 + (tip - y1) * (j / 6.4) + 0.6]], 4, TRIM); } } };
  for (const s of [-1, 1]) { turret(-48, s * 10.6, 2.1, f, g + 47, g + 66); turret(-48, s * 26.6, 1.8, f, g + 34, g + 50); }
  // ---- the east wall of the nave with the greatest wheel of all, over the choir's roof
  { const p = east(T1), y = g + 35.3; wheel(M, p, 0, y, 6.3, true); for (const s of [-1, 1]) { const t = T1 - 0.4; box(t - 1.5, t + 1.5, s * (NA + 0.4) - 1.4, s * (NA + 0.4) + 1.4, y30, y44 + 3); belt(t - 1.5, t + 1.5, s * (NA + 0.4) - 1.4, s * (NA + 0.4) + 1.4, y44 + 3); const c = w(t, s * (NA + 0.4)); pinnacle(M, c[0], c[1], D[0], D[1], 1.05, y44 + 3, 9); } M.ledge(p(-NA, 0), p(NA, 0), y44 - 0.4, y44, 0.35); const k = 14; for (let i = 0; i < k; i++) { const c = p(-NA + (2 * NA * (i + 0.5)) / k, -0.1); M.box(c[0], c[1], -D[1], D[0], 0.14, 0.12, y44, y44 + 1.1, TRIM); } M.ledge(p(-NA, 0), p(NA, 0), y44 + 1.1, y44 + 1.35, 0.1); }
  // ---- the choir: a chapel as broad as the nave, ended by three sides, and a lower one to either side of it
  const apse = (t0: number, n: number, r: number, long: number, y1: number, holes: number): void => {
    const ring = [[t0, n - r], [t0 + long, n - r], [t0 + long + r * 0.72, n - r * 0.42], [t0 + long + r * 0.72, n + r * 0.42], [t0 + long, n + r], [t0, n + r]].map(([a, b]) => w(a, b));
    for (let i = 0; i + 1 < ring.length; i++) {
      const B = ring[i], A = ring[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / L, dz = (B[1] - A[1]) / L, p: P = (u, o) => [A[0] + dx * u - dz * o, A[1] + dz * u + dx * o], k = Math.max(1, Math.round(L / holes)), S = L / k;
      M.upright(A[0], A[1], B[0], B[1], f, y1, y1, BLANK); M.ledge(p(0, 0), p(L, 0), y1 - 0.4, y1, 0.3); M.ledge(p(0, 0), p(L, 0), y1 + 0.9, y1 + 1.1, 0.1);
      for (let j = 0; j < k; j++) traceried(M, p, S * (j + 0.5), Math.min(1.5, S * 0.22), g + (y1 - g) * 0.4, y1 - 1.6, fine);
      for (let j = 0; j <= k; j++) { const c = p(S * j, 0.7); M.box(c[0], c[1], dx, dz, 0.75, 1.5, f, y1 - 2.4, BLANK, TRIM); const d = p(S * j, 0.2); M.box(d[0], d[1], dx, dz, 0.6, 0.8, y1 - 2.4, y1 + 1, BLANK, TRIM); pinnacle(M, d[0], d[1], dx, dz, 0.55, y1 + 1, 5.6); if (fine) for (const y of [0.3, 0.55, 0.8]) { const Y = g + (y1 - g) * y; M.box(c[0], c[1], dx, dz, 0.85, 1.6, Y - 0.25, Y, TRIM); } }
    }
    M.level([ring.flat()], y1, LEVEL);
  };
  apse(T1, 0, 8.9, 22, g + 27.6, 7.4); for (const s of [-1, 1]) apse(T1, s * 18, 6.6, 7.5, g + 21, 6);
  // ---- the bell tower on the north side, square and never finished, and the low chapter house behind
  { const t0 = -10, n0 = -42, r = 6.4, y = g + 47.5, c: Pt = [t0 + r, n0 + r]; box(t0, t0 + 2 * r, n0, n0 + 2 * r, f, y, BLANK, LEVEL); for (const q of [10, 19, 28, 37.5, 47.5]) belt(t0, t0 + 2 * r, n0, n0 + 2 * r, g + q, 0.25, 0.45); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const d = w(c[0] + a * r, c[1] + b * r); M.box(d[0], d[1], D[0], D[1], 0.9, 0.9, f, y + 0.6, BLANK, TRIM); pinnacle(M, d[0], d[1], D[0], D[1], 0.7, y + 0.6, 3.4); }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = w(c[0] + a * r, c[1] + b * r), nx = D[0] * a - D[1] * b, nz = D[1] * a + D[0] * b, p: P = (u, e) => [o[0] + nz * u + nx * e, o[1] - nx * u + nz * e]; for (const u of [-2.6, 2.6]) for (const [p0, p1] of [[20.5, 26.5], [29.5, 36]]) lancet(M, p, u, 1.05, g + p0, g + p1, true, fine); lancet(M, p, 0, 1.5, g + 39.4, g + 46, true, fine); } }
  box(6, 34, -47, -28, f, g + 12.5, BLANK, LEVEL); belt(6, 34, -47, -28, g + 12.5, 0.3, 0.4);
  return g + 66;
}

/** The Giralda: a shaft of brick with nets of lozenges to either side of its windows, bells behind five arches, and lanterns one on the other up to the bronze woman who turns with the wind. */
function giralda(M: Mesh, h: House, v: Spain): number {
  const g = h.ground, fine = h.far < 2, r = Math.sqrt(h.area) / 2, [dx, dz] = [v.x, v.z], block = (q: number, y0: number, y1: number, kind = BLANK, top = TRIM): void => M.box(h.x, h.z, dx, dz, q, q, g + y0, g + y1, kind, top), belt = (q: number, y: number, tall: number): void => M.box(h.x, h.z, dx, dz, q, q, g + y - tall, g + y, TRIM, TRIM, true);
  block(r - 0.12, -0.6, 60); M.box(h.x, h.z, dx, dz, r + 0.1, r + 0.1, g - 0.6, g + 3.4, TRIM);
  for (const [nx, nz] of [[dz, -dx], [-dz, dx], [dx, dz], [-dx, -dz]] as const) {
    const o = [h.x + nx * (r - 0.12), h.z + nz * (r - 0.12)], p: P = (u, e) => [o[0] + nz * u + nx * e, o[1] - nx * u + nz * e], bar = (u0: number, y0: number, u1: number, y1: number, w: number): void => { const l = Math.hypot(u1 - u0, y1 - y0), a = (-(y1 - y0) / l) * w, b = ((u1 - u0) / l) * w, q = (u: number, y: number): [number, number, number] => { const c = p(u, 0.09); return [c[0], g + y, c[1]]; }; M.flat4(u1 > u0 ? [q(u0 - a, y0 - b), q(u1 - a, y1 - b), q(u1 + a, y1 + b), q(u0 + a, y0 + b)] : [q(u0 + a, y0 + b), q(u1 + a, y1 + b), q(u1 - a, y1 - b), q(u0 - a, y0 - b)], nx, 0, nz, TRIM); };
    const post = (u: number, w: number, y0: number, y1: number, e = 0.08, thick = 0.1): void => { const c = p(u, e); M.box(c[0], c[1], nz, -nx, w, thick, g + y0, g + y1, TRIM); };
    for (const u of [-r + 0.45, r - 0.45]) post(u, 0.42, 3.4, 47.5, 0.06, 0.08);
    // the middle strip: a pair of arches under one, with a balcony, five times over each other
    for (const y of [9, 17, 25, 33]) { for (const s of [-1, 1]) lancet(M, p, s * 0.62, 0.42, g + y, g + y + 3, false, fine); post(0, 1.6, y + 3.7, y + 3.9); post(0, 1.6, y - 0.4, y - 0.15); for (const s of [-1, 1]) post(s * 1.55, 0.09, y - 0.3, y + 3.8); const c = p(0, 0.45); M.box(c[0], c[1], nz, -nx, 1.3, 0.45, g + y - 0.35, g + y - 0.15, TRIM); if (fine) for (let i = 0; i <= 8; i++) post(-1.2 + 0.3 * i, 0.03, y - 0.15, y + 0.7, 0.82, 0.03); post(0, 1.25, y + 0.66, y + 0.75, 0.82, 0.05); }
    // the nets to either side, in two storeys
    for (const s of [-1, 1]) for (const [y0, y1] of [[20, 31], [32.6, 43.6]]) { const a = s * 2.05, b = s * (r - 1.15), lo = Math.min(a, b), hi = Math.max(a, b), n = 3, W = (hi - lo) / n, S = W * 1.5; post(lo - 0.08, 0.09, y0, y1); post(hi + 0.08, 0.09, y0, y1); post((lo + hi) / 2, (hi - lo) / 2 + 0.17, y1, y1 + 0.2); post((lo + hi) / 2, (hi - lo) / 2 + 0.17, y0 - 0.2, y0); for (let i = 0; i < n; i++) for (let y = y0; y + S <= y1 + 0.01; y += S) { bar(lo + W * i, y, lo + W * (i + 0.5), y + S / 2, 0.075); bar(lo + W * (i + 1), y, lo + W * (i + 0.5), y + S / 2, 0.075); bar(lo + W * (i + 0.5), y + S / 2, lo + W * i, y + S, 0.075); bar(lo + W * (i + 0.5), y + S / 2, lo + W * (i + 1), y + S, 0.075); } }
    // a row of blind arches, and the house of the bells
    for (let i = 0; i < 10; i++) { const W = (2 * r - 1.6) / 10; lancet(M, p, -r + 0.8 + W * (i + 0.5), W * 0.3, g + 44.6, g + 46.8, false, false); }
    const W = (2 * r - 1.8) / 5; for (let i = 0; i < 5; i++) { const w = i === 2 ? 0.42 : 0.34; lancet(M, p, -r + 0.9 + W * (i + 0.5), W * w, g + 50, g + (i === 2 ? 57.6 : 56), true, fine); }
    for (let i = 0; i <= 5; i++) post(-r + 0.9 + W * i, 0.2, 49, 58.2, 0.14, 0.18);
    const n = 16; for (let i = 0; i < n; i++) { const c = p(-r + (2 * r * (i + 0.5)) / n, 0.2); M.turned(c[0], c[1], [[0.09, g + 60.5], [0.16, g + 60.8], [0.08, g + 61.4]], 5, TRIM); }
    for (const [q, y0, y1, holes] of [[4.3, 60.5, 69.6, 3], [3.3, 70.4, 78, 1]] as const) { const t: P = (u, e) => [h.x + nx * (q + e) + nz * u, h.z + nz * (q + e) - nx * u]; for (let i = 0; i < holes; i++) lancet(M, t, (i - (holes - 1) / 2) * 2.5, 0.75, g + y0 + 1.6, g + y1 - 1.8, true, fine); for (const s of [-1, 1]) { const c = t(s * (q - 0.35), 0.1); M.box(c[0], c[1], nz, -nx, 0.3, 0.16, g + y0, g + y1 - 0.8, TRIM); } }
  }
  for (const [y, q, t] of [[47.9, r + 0.25, 0.5], [48.6, r + 0.05, 0.3], [59, r + 0.2, 0.7], [60.5, r + 0.6, 0.6], [61.6, r + 0.35, 0.18]] as const) belt(q, y, t);
  for (const s of [-1, 1]) for (const t of [-1, 1]) { const c: Pt = [h.x + (dx * s - dz * t) * r, h.z + (dz * s + dx * t) * r]; vase(M, c, dx, dz, g + 60.5, 3.6, fine); M.turned(c[0], c[1], [[0.1, g + 63.6], [0.75, g + 64.6], [0.2, g + 64.8], [0, g + 65.6]], 6, IRON); }
  block(4.3, 60.4, 69); belt(4.7, 69.6, 0.6); block(3.3, 69.6, 77.4); belt(3.7, 78, 0.6); for (const [q, y] of [[4.4, 69.6], [3.4, 78]]) for (const s of [-1, 1]) for (const t of [-1, 1]) vase(M, [h.x + (dx * s - dz * t) * q, h.z + (dz * s + dx * t) * q], dx, dz, g + y, 2.2, fine);
  M.turned(h.x, h.z, [[2.3, g + 78], [2.3, g + 83.4], [2.7, g + 83.6], [2.7, g + 84.1], [1.7, g + 84.2], [1.7, g + 87], [2, g + 87.2], [1.9, g + 87.8], [1.4, g + 89.4], [0.5, g + 90.4], [0.45, g + 91]], fine ? 20 : 10, BLANK); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; M.turned(h.x + Math.cos(a) * 2.35, h.z + Math.sin(a) * 2.35, [[0.2, g + 78], [0.17, g + 83.4]], 6, TRIM); }
  M.turned(h.x, h.z, [[0, g + 91], [0.75, g + 91.5], [0.75, g + 92.1], [0, g + 92.7]], 10, IRON); M.turned(h.x, h.z, [[0.5, g + 92.5], [0.42, g + 93.4], [0.55, g + 94.8], [0.2, g + 95.3], [0.27, g + 95.7], [0, g + 96.2]], 8, IRON); M.box(h.x + dx * 0.9, h.z + dz * 0.9, dx, dz, 0.5, 0.05, g + 93.2, g + 95, IRON); M.box(h.x + dx * 0.42, h.z + dz * 0.42, dx, dz, 0.05, 0.05, g + 92.6, g + 96.6, IRON);
  return g + 96;
}

export interface Cross { x: number; z: number; nx: number; nz: number; half: number; top: number; deep: number }
/** The front of a transept: between two panelled piers a deep door under a steep gable, blind arches row on row, a wheel over them and a crest of points. */
export function raiseCross(M: Mesh, c: Cross, h: House): void {
  const g = h.ground, H = c.top - g, fine = h.far === 0, W = c.half, dx = c.nz, dz = -c.nx, p: P = (u, o) => [c.x + dx * u + c.nx * o, c.z + dz * u + c.nz * o], peak = g + H * 0.66, y = g + H * 0.81, R = Math.min(W * 0.36, H * 0.1);
  const m = p(0, -c.deep / 2); M.box(m[0], m[1], dx, dz, W, c.deep / 2, g - 0.6, c.top, TRIM, LEVEL);
  portal(M, p, 0, W * 0.36, g, peak, fine, 0); wheel(M, p, 0, y, R, fine);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { const u = s * W * (0.62 + k * 0.17); for (let r = 0; r < 6; r++) { const y0 = g + 2.5 + r * (H * 0.115), y1 = y0 + H * 0.1; lancet(M, p, u, W * 0.055, y0, y1 - 0.4, false, fine, false); } }
  for (const q of [0.68, 0.715, 0.945]) M.ledge(p(-W, 0), p(W, 0), g + H * q, g + H * q + 0.3, 0.35);
  for (const s of [-1, 1]) { const e = p(s * W, 0.5); for (const [y0, y1, w] of [[-0.6, H * 0.36, 1.75], [H * 0.36, H * 0.7, 1.5], [H * 0.7, H + 1.4, 1.2]]) { M.box(e[0], e[1], dx, dz, w, w, g + y0, g + y1, BLANK, TRIM); M.box(e[0], e[1], dx, dz, w + 0.18, w + 0.18, g + y1 - 0.35, g + y1, TRIM); for (const v of [-0.5, 0.5]) for (let q = Math.max(1.5, y0 + 0.8); q + 4 < y1; q += 4.6) { const b = (u: number, o: number): Pt => p(s * W + u, 0.5 + w + o); lancet(M, b, v * w, w * 0.26, g + q, g + q + 3.8, false, false); } } pinnacle(M, e[0], e[1], dx, dz, 0.85, g + H + 1.4, 6.4); for (const v of [-1, 1]) { const q = p(s * W + v * 0.95, 1.4); pinnacle(M, q[0], q[1], dx, dz, 0.34, g + H + 1.2, 3.4); } }
  const n = Math.round(W * 2.2); M.ledge(p(-W, 0), p(W, 0), c.top - 0.3, c.top, 0.3); for (let i = 0; i < n; i++) { const q = p(-W + (2 * W * (i + 0.5)) / n, 0); M.box(q[0], q[1], dx, dz, 0.13, 0.13, c.top, c.top + 0.9, TRIM); M.turned(q[0], q[1], [[0.14, c.top + 0.85], [0.3, c.top + 1.15], [0, c.top + 1.8]], 4, TRIM); } M.ledge(p(-W, 0), p(W, 0), c.top + 0.8, c.top + 0.95, 0.12);
}

/** Raises one of them whole. */
export const spain = (M: Mesh, h: House, v: Spain): number => (v.is === 'palma' ? palma(M, h, v) : v.is === 'giralda' ? giralda(M, h, v) : wing(M, h));
