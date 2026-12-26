// THE TWO TOWERS OF A GOTHIC CATHEDRAL THAT END IN SPIRES OF OPEN STONE. A map tells such a pair in dozens of slices, each tower in other ones, and raised slice by slice the
// one never looks like the other (Cologne). They were built from one drawing, so they are raised from one: three square storeys with great windows under pierced
// gables, buttresses that step back and leave a pinnacle at every step, an eight-sided storey between four turrets, and the spire. Only the place, the breadth and
// the height come from the map.
import { BLANK, LEVEL, TRIM, type Mesh, type Pt } from './houses-mesh';
import { traceried } from './cathedral';
import { pinnacle, spire } from './belfries';
import { coping } from './westfront';
import type { House } from './houses-raise';

/** Its middle, the way it looks to the west, half its breadth with its buttresses, the ground, the tip. */
export interface Twin { x: number; z: number; ax: number; az: number; half: number; base: number; tip: number }
type P = (u: number, o: number) => Pt;

/** A steep gable one sees through, over a window: two copings, a wheel, leaves up its edges and a flower on it. */
export function wimperg(M: Mesh, p: P, mid: number, half: number, spring: number, peak: number, o: number, fine: boolean): void {
  const n = fine ? Math.max(3, Math.round((peak - spring) / 1.5)) : 0, t = Math.min(0.42, half * 0.22), inner = half * 0.62, y = spring + (peak - spring) * 0.12;
  coping(M, p, mid - half, spring, mid, peak, o, t, n, 0.26); coping(M, p, mid, peak, mid + half, spring, o, t, n, 0.26);
  if (fine && half > 1.2) { coping(M, p, mid - inner, y, mid, peak - (peak - spring) * 0.24, o - 0.12, t * 0.5, 0, 0.14); coping(M, p, mid, peak - (peak - spring) * 0.24, mid + inner, y, o - 0.12, t * 0.5, 0, 0.14); ringed(M, p, mid, spring + (peak - spring) * 0.4, half * 0.3, o - 0.1); }
  const c = p(mid, o - 0.2); M.turned(c[0], c[1], [[t * 0.4, peak - 0.2], [t * 0.35, peak + half * 0.3], [t * 1.3, peak + half * 0.42], [t * 0.5, peak + half * 0.56], [t * 0.9, peak + half * 0.66], [0, peak + half * 0.8]], 6, TRIM);
}

/** A circle of stone in the open gable, with three smaller ones in it. */
export function ringed(M: Mesh, p: P, mid: number, y: number, R: number, o: number): void {
  const [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1], one = (cu: number, cy: number, r0: number, r1: number, m: number): void => { for (let i = 0; i < m; i++) { const q = (r: number, e: number): [number, number, number] => { const v = (e * 2 * Math.PI) / m, c = p(mid + cu + r * Math.cos(v), o); return [c[0], y + cy + r * Math.sin(v), c[1]]; }; M.flat4([q(r0, i), q(r1, i), q(r1, i + 1), q(r0, i + 1)], -uz, 0, ux, TRIM); } };
  one(0, 0, R * 0.84, R, 14); for (let i = 0; i < 3; i++) { const e = Math.PI / 2 + (i * 2 * Math.PI) / 3; one(R * 0.42 * Math.cos(e), R * 0.42 * Math.sin(e), R * 0.27, R * 0.38, 8); }
}

/** Slender shafts side by side on a wall, with a small arch from each to the next: the web of lines a Gothic wall is made of. */
function shafts(M: Mesh, p: P, a: number, b: number, y0: number, y1: number, ux: number, uz: number): void {
  const L = b - a, n = Math.round(L / 0.95);
  if (n < 1 || y1 - y0 < 2) return;
  for (let i = 0; i <= n; i++) { const c = p(a + (L * i) / n, 0.07); M.box(c[0], c[1], ux, uz, 0.075, 0.09, y0, y1, TRIM); }
  const w = L / n / 2, g = (u: number, y: number): [number, number, number] => { const c = p(u, 0.13); return [c[0], y, c[1]]; };
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) { // the spandrels over a pointed arch
    const m = a + (L * (i + 0.5)) / n, e = m + k * w, q = [g(e, y1 - 1.5 * w), g(m + k * w * 0.55, y1 - 0.5 * w), g(m, y1), g(e, y1)];
    M.flat4(k < 0 ? [q[0], q[1], q[2], q[3]] : [q[0], q[3], q[2], q[1]], -uz, 0, ux, TRIM);
  }
}

/** One of the two. Returns how high it is. */
export function raiseTwin(M: Mesh, h: House, t: Twin): number {
  const T = t.tip - t.base, fine = h.far === 0, r = t.half * 0.84, bw = r * 0.2, y = (k: number): number => t.base + T * k, at = [0, 0.125, 0.29, 0.47], deep = [0.19, 0.15, 0.11].map((v) => v * t.half + 0.25), top = y(0.655);
  const way = (k: number): [number, number] => [[t.ax, t.az], [-t.az, t.ax], [-t.ax, -t.az], [t.az, -t.ax]][k] as [number, number];
  for (let f = 0; f < 4; f++) {
    const [nx, nz] = way(f), ux = nz, uz = -nx, front = f === 0;
    for (let s = 0; s < 3; s++) {
      const y0 = y(at[s]), y1 = y(at[s + 1]), R = r * (1 - s * 0.025), p: P = (u, o) => [t.x + ux * u + nx * (R + o), t.z + uz * u + nz * (R + o)], tall = y1 - y0, free = R - bw * 1.15;
      const a = p(-R, 0), b = p(R, 0);
      M.upright(a[0], a[1], b[0], b[1], s ? y0 : t.base - 1, y1, y1, BLANK);
      const mids = s === 1 ? [-free * 0.5, free * 0.5] : [0], half = s === 1 ? free * 0.3 : s === 2 ? free * 0.46 : free * 0.36;
      if (s || !front) for (const m of mids) {
        const hi = y1 - half * 1.1, lo = y0 + tall * (s ? 0.12 : 0.34);
        traceried(M, p, m, half, lo, hi, fine);
        wimperg(M, p, m, half * 1.42, hi - half * 1.9, y1 + half * 1.5, 0.55, fine);
      }
      if (fine && (s || !front)) { // what the windows leave of the wall
        const cuts = [-free, ...mids.flatMap((m) => [m - half * 1.42, m + half * 1.42]), free];
        for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 0.6) shafts(M, p, cuts[i], cuts[i + 1], y0 + 1.4, y1 - 1.4, ux, uz);
      }
      if (fine && !s && front) for (const k of [-1, 1]) { const u = [k * t.half * 0.47, k * free].sort((m, n) => m - n); shafts(M, p, u[0], u[1], y0 + 1.6, y1 - 1.2, ux, uz); } // (its portal stands between them)
      M.ledge(a, b, y0 + 0.5, y0 + 0.85, 0.22); M.ledge(a, b, y1 - 0.5, y1, 0.42);
      if (fine) { for (let u = -free; u <= free + 0.01; u += (free * 2) / Math.max(4, Math.round(free * 2.2))) { const c = p(u, 0.3); M.box(c[0], c[1], ux, uz, 0.09, 0.09, y1, y1 + 1.15, TRIM); } const c = p(0, 0.3); M.box(c[0], c[1], ux, uz, free, 0.13, y1 + 1.1, y1 + 1.3, TRIM); } // the rail
      // its buttresses, two to a corner, each with a canopy half way up and a pinnacle where it steps back
      for (const k of [-1, 1]) {
        const d = deep[s], u = k * (R - bw / 2), c = p(u, d / 2), e = p(u, d);
        M.box(c[0], c[1], ux, uz, bw / 2, d / 2, s ? y0 - 0.5 : t.base - 1, y1 - tall * 0.05, BLANK, TRIM);
        M.box(p(u, d / 2 + 0.06)[0], p(u, d / 2 + 0.06)[1], ux, uz, bw / 2 + 0.12, d / 2 + 0.12, y0 + 0.5, y0 + 0.9, TRIM);
        const g: P = (v, o) => p(u + v, d + o);
        if (fine) { for (const [v0, v1] of [[0.06, 0.46], [0.5, 0.9]] as const) { shafts(M, g, -bw * 0.4, bw * 0.4, y0 + tall * v0 + 0.8, y0 + tall * v1 - 0.6, ux, uz); coping(M, g, -bw * 0.56, y0 + tall * v1 - 0.7, 0, y0 + tall * v1 + bw * 0.9, 0.2, 0.22, 2); coping(M, g, 0, y0 + tall * v1 + bw * 0.9, bw * 0.56, y0 + tall * v1 - 0.7, 0.2, 0.22, 2); } }
        pinnacle(M, e[0] - nx * bw * 0.42, e[1] - nz * bw * 0.42, ux, uz, bw * 0.36, y1 - tall * 0.05, T * (s === 2 ? 0.1 : 0.075));
      }
    }
  }
  // the floor the eight-sided storey stands on, that storey, and four turrets beside it
  const q = r * 0.95, y0 = y(at[3]), tall = top - y0; M.level([[...[1, 2, 3, 0].flatMap((k) => { const [a, b] = way(k), [c, d] = way((k + 1) % 4); return [t.x + (a + c) * q, t.z + (b + d) * q]; })].reverse()], y0, LEVEL);
  const R8 = r * 0.84, side = R8 * Math.tan(Math.PI / 8), turn = Math.atan2(t.az, t.ax);
  for (let f = 0; f < 8; f++) {
    const g = turn + (f * Math.PI) / 4, nx = Math.cos(g), nz = Math.sin(g), ux = nz, uz = -nx, p: P = (u, o) => [t.x + ux * u + nx * (R8 + o), t.z + uz * u + nz * (R8 + o)], a = p(-side, 0), b = p(side, 0), half = side * 0.6, hi = top - half * 1.1;
    M.upright(a[0], a[1], b[0], b[1], y0, top, top, BLANK);
    traceried(M, p, 0, half, y0 + tall * 0.1, hi, fine);
    wimperg(M, p, 0, half * 1.35, hi - half * 1.9, top + tall * 0.16, 0.45, fine);
    M.ledge(a, b, top - 0.45, top, 0.4); M.ledge(a, b, y0 + tall * 0.06, y0 + tall * 0.075, 0.2);
    M.turned(a[0], a[1], [[side * 0.17, y0], [side * 0.17, top - 0.3], [side * 0.26, top - 0.1], [side * 0.26, top + 0.4], [side * 0.15, top + 0.5], [side * 0.15, top + tall * 0.1], [side * 0.24, top + tall * 0.11], [0, top + tall * 0.3]], 6, TRIM);
  }
  for (let k = 0; k < 4; k++) {
    const g = turn + Math.PI / 4 + (k * Math.PI) / 2, d = r * 1.08, x = t.x + Math.cos(g) * d, z = t.z + Math.sin(g) * d, w = r * 0.19, line: Pt[] = [[w, y0 - 0.5]];
    for (let i = 1; i <= 4; i++) { const v = y0 + tall * 0.2 * i, c = w * (1 - i * 0.05); line.push([c, v - 0.5], [c * 1.22, v - 0.3], [c * 1.22, v], [c * 0.95, v + 0.1]); }
    line.push([w * 0.2, y0 + tall * 1.1], [w * 0.45, y0 + tall * 1.12], [0, y0 + tall * 1.17]);
    M.turned(x, z, line, 8, TRIM);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) { // its small windows
      const v = y0 + tall * 0.2 * i, e = (j * Math.PI) / 4 + Math.PI / 8, c = w * (1 - i * 0.05) * 0.925 + 0.03, m: Pt = [x + Math.cos(e) * c, z + Math.sin(e) * c], l = w * 0.09;
      M.upright(m[0] + Math.sin(e) * -l * -1, m[1] - Math.cos(e) * l, m[0] - Math.sin(e) * l, m[1] + Math.cos(e) * l, v + tall * 0.05, v + tall * 0.13, v + tall * 0.13, M.glass);
    }
  }
  const ring: number[] = [], S = r * 0.74; for (let i = 7; i >= 0; i--) { const g = turn + ((i + 0.5) * Math.PI) / 4; ring.push(t.x + (Math.cos(g) * S) / Math.cos(Math.PI / 8), t.z + (Math.sin(g) * S) / Math.cos(Math.PI / 8)); }
  spire(M, { ...h, x: t.x, z: t.z, area: 3.31 * S * S, rise: t.tip - top, ground: t.base, eave: top - t.base, way: [t.az, -t.ax] }, { borne: 0, open: 'stone', bell: false }, ring, top);
  M.turned(t.x, t.z, [[0.2, t.tip - 6.4], [0.95, t.tip - 5.6], [1.5, t.tip - 4.7], [0.5, t.tip - 4.4], [0.35, t.tip - 3.4], [1.05, t.tip - 2.6], [0.3, t.tip - 2.3], [0, t.tip]], 8, TRIM); // the great flower on it
  return t.tip;
}
