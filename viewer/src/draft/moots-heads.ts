// WHAT STANDS ON A MEDIEVAL TOWER, and what is of another stone on a town hall: the head of white travertine that swells out on long brackets (Siena), the crown on four
// columns (Florence), a smaller stage on the first (Volterra), a clock tower's lantern of copper (Bologna), bells between posts of brick (Perugia); clocks, the sun of San
// Bernardino, marble figures before a door, and a fan of steps. The bells hang where one sees through.
import { ACCENT, BLANK, GILT, IRON, LEVEL, PITCHED, SHEET, TRIM, type Mesh, type Pt } from './houses-mesh';
import type { Edge, House } from './houses-raise';
import type { Bells, Hall, Head } from './moots-known';
import { Side, arch, furnished, head, inner, machicoulis, overhang, type P2 } from './moots';
import { figure } from './figures';
import { flare, teeth, wider } from './palaces';

/** Every side of an outline as a wall of its own, `y0` and `high` for the lie of its picture. */
export function sides(M: Mesh, r: ArrayLike<number>, y0: number, high: number): Side[] {
  const n = r.length, out: Side[] = [];
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, L = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (L > 0.05) out.push(new Side(M, { x: r[i], z: r[i + 1], dx: (r[j] - r[i]) / L, dz: (r[j + 1] - r[i + 1]) / L, L } as Edge, y0, high));
  }
  return out;
}
/** Which way a wall looks, and how far that is from another way, in degrees. */
export const looks = (e: Pick<Edge, 'dx' | 'dz'>): number => (Math.atan2(-e.dz, -e.dx) * 180) / Math.PI;
export const turned = (a: number, b: number): number => Math.abs(((a - b + 540) % 360 + 360) % 360 - 180);
const toward = (M: Mesh, r: ArrayLike<number>, way: number, y0: number, high: number): Side => sides(M, r, y0, high).filter((s) => s.e.L > 2).reduce((a, b) => (turned(looks(b.e), way) < turned(looks(a.e), way) ? b : a));

/** Four corners of a flat piece that looks the way of n, in whatever order they are told. */
export function piece(M: Mesh, q: [number, number, number][], n: readonly number[], kind: number): void {
  const u = q[1].map((v, k) => v - q[0][k]), v = q[2].map((m, k) => m - q[0][k]), out = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2], l = Math.hypot(n[0], n[1], n[2]) || 1;
  M.flat4(out > 0 ? q : [...q].reverse(), n[0] / l, n[1] / l, n[2] / l, kind);
}
/** A stage with an arch in every side that one sees the sky through. */
function open(M: Mesh, r: number[], y0: number, y1: number, wide: number, foot: number, top: number, thick: number, rise = 0.5): void {
  for (const S of sides(M, r, y0, y1 - y0)) {
    const L = S.e.L, box: P2[] = [[0, y0], [0, y1], [L, y1], [L, y0]], w = Math.min(wide, L * 0.7), g = head(L / 2, w, foot, top - w * rise, rise, 7);
    S.plate(box, 0, BLANK, [g]); S.plate(box, -thick, BLANK, [g], true); S.rim(g, 0, -thick, BLANK);
    S.band(arch(L / 2, w, top - w * rise, rise, 7), arch(L / 2, w + 0.5, top - w * rise, (w * rise + 0.25) / (w + 0.5), 7), 0.12, TRIM);
    S.box(L / 2 - w / 2 - 0.2, L / 2 + w / 2 + 0.2, foot - 0.18, foot, -thick, 0.15, TRIM);
  }
  M.level([r], y0 + 0.05); M.level([wider(r, -0.05)], y1 - 0.02, BLANK, false);
}
function bell(M: Mesh, x: number, z: number, y: number, r: number): void { M.turned(x, z, [[r, y], [0.93 * r, y + 0.18 * r], [0.7 * r, y + 0.9 * r], [0.55 * r, y + 1.6 * r], [0.2 * r, y + 1.95 * r], [0, y + 2 * r]], 12, IRON); }

/** Its height over the ground told, the head from `y` up to `tip`: gives the highest point of it. */
export function headed(M: Mesh, h: House, is: Head, y: number, tip: number): number {
  const p = h.rings[0], R = tip - y, s = Math.sqrt(h.area), at = (t: number): number => y + R * t, turn = Math.PI / 4 + Math.atan2(h.way[1], h.way[0]);
  if (is === 'siena') {
    const k = R / 24.7, u = (t: number): number => y + (t - 62.6) * k, out = 1.15 * k, a = wider(p, out), b = wider(p, -0.9 * k), spring = u(68.3), floor = u(72.8);
    // seven long brackets to a side, that lean out and carry arches; the wall between them leans out as well, a little behind
    const lean = wider(p, 0.55 * out);
    flare(M, p, lean, y, spring, BLANK); flare(M, lean, lean, spring, floor, ACCENT);
    const A = sides(M, a, y, R);
    sides(M, p, y, R).forEach((S, i) => {
      const T = A[i], n = 5, step = T.e.L / n, w = 0.3 * k;
      for (let j = 0; j <= n; j++) {
        const x = Math.min(Math.max(step * j, w), T.e.L - w), m = S.e.L / 2 + ((x - T.e.L / 2) * S.e.L) / T.e.L, q = (o: number, v: number, e: number): [number, number, number] => { const c = S.at(m + e * w, o); return [c[0], v, c[1]]; }, foot = u(63.2);
        for (const e of [1, -1]) piece(M, [q(0, y, e), q(0, spring, e), q(out, spring, e), q(0.17 * k, foot, e)], [S.e.dx * e, 0, S.e.dz * e], BLANK);
        piece(M, [q(0.17 * k, foot, -1), q(0.17 * k, foot, 1), q(out, spring, 1), q(out, spring, -1)], [S.nx * (spring - foot), -out, S.nz * (spring - foot)], BLANK);
      }
      const L = T.e.L, line: P2[] = [[0, spring], [0, floor], [L, floor], [L, spring]];
      for (let j = n - 1; j >= 0; j--) line.push(...[...arch(step * (j + 0.5), step * 0.66, spring + 0.3 * k, 0.62, 6)].reverse().flatMap((c, i2, all) => (i2 === 0 ? [[c[0], spring] as P2, c] : i2 === all.length - 1 ? [c, [c[0], spring] as P2] : [c])));
      T.plate(line, 0, BLANK);
      for (let j = 0; j < n; j++) T.rim([[step * (j + 0.17), spring], ...arch(step * (j + 0.5), step * 0.66, spring + 0.3 * k, 0.62, 6), [step * (j + 0.83), spring]], 0, -0.5 * k, BLANK);
      for (const [y0, y1, o] of [[70.4, 70.65, 0.2], [71.2, 71.4, 0.28]] as const) T.box(-0.12, L + 0.12, u(y0), u(y1), 0, o * k, TRIM);
      for (const x of [0.3, 0.7]) T.plate([[L * x - 0.4 * k, u(72.5)], [L * x + 0.4 * k, u(72.5)], [L * x + 0.4 * k, u(72)], [L * x, u(71.55)], [L * x - 0.4 * k, u(72)]], 0.06, ACCENT);
    });
    M.level([a], floor, LEVEL); teeth(M, a, floor, 1.45 * k, 1.6 * k, 0.5);
    open(M, b, floor - 0.3, u(85.6), 1.9 * k, u(75), u(80), 0.9 * k);
    for (const S of sides(M, b, floor, 13 * k)) { for (const x of [0.35 * k, S.e.L - 0.35 * k]) S.box(x - 0.35 * k, x + 0.35 * k, floor - 0.3, u(82.4), 0, 0.14, BLANK, false); S.box(-0.12, S.e.L + 0.12, u(79.1) - 0.1, u(79.1) + 0.1, 0, 0.12, TRIM); }
    const c = wider(b, 0.4 * k); machicoulis(M, b, c, 0.38 * k, u(84.4), 1.3 * k, 0.95 * k); M.level([c], u(84.4), TRIM, false); flare(M, c, c, u(84.4), u(85.7), BLANK); M.level([c], u(85.6)); teeth(M, c, u(85.6), 1 * k, 1.7 * k, 0.45);
    // the great bell on the roof, under hoops of iron
    bell(M, h.x, h.z, u(75.9), 0.9 * k); bell(M, h.x, h.z, u(87), 1.05 * k);
    for (const t of [0.78, 2.35]) { const dx = Math.cos(t), dz = Math.sin(t); let o: Pt = [-2 * k, u(85.6)]; for (let i = 0; i <= 8; i++) { const f = (Math.PI * i) / 8, q: Pt = [-2 * k * Math.cos(f), u(87.6) + 2.4 * k * Math.sin(f)]; rod(M, [h.x + dx * o[0], o[1], h.z + dz * o[0]], [h.x + dx * q[0], q[1], h.z + dz * q[0]], 0.09); o = q; } rod(M, [h.x + dx * 2 * k, u(87.6), h.z + dz * 2 * k], [h.x + dx * 2 * k, u(85.6), h.z + dz * 2 * k], 0.09); }
    M.box(h.x, h.z, 1, 0, 0.05, 0.05, u(90), u(93), IRON);
    return tip;
  }
  if (is === 'columns') {
    const out = 0.16 * s, a = wider(p, out), floor = at(0.1), wall = at(0.3), b = wider(p, -0.16 * s), top = at(0.61), spring = top - 0.03 * R - 0.25 * (Math.hypot(b[2] - b[0], b[3] - b[1]) - 0.26 * s) * 2;
    machicoulis(M, p, a, out, floor, 0.17 * R, 0.19 * s); M.level([a], floor, TRIM, false); flare(M, a, a, floor, wall, BLANK); M.level([a], wall - 0.4); teeth(M, a, wall, 0.13 * s + 0.35, 0.1 * s + 0.6, 0.45);
    for (const S of sides(M, a, floor, wall - floor)) for (const x of [0.25, 0.5, 0.75]) { const q = head(S.e.L * x, 0.7, floor + 0.35 * (wall - floor), floor + 0.6 * (wall - floor), 0.5, 4); S.dark(q, 0.02); }
    // four columns as thick as a man is tall, and a crown on them
    for (let i = 0; i < b.length; i += 2) M.turned(b[i], b[i + 1], [[0.13 * s, wall - 0.4], [0.13 * s, wall + 0.6], [0.105 * s, wall + 0.8], [0.1 * s, spring - 1.1], [0.16 * s, spring - 0.25], [0.16 * s, spring]], 14, BLANK);
    const c = wider(b, 0.12 * s), d = wider(c, 0.09 * s), high = at(0.76), lip = at(0.7);
    // (a round arch from each to the next)
    for (const S of sides(M, c, spring, top - spring)) { const L = S.e.L, line: P2[] = [[0, spring], [0, top], [L, top], [L, spring], ...[...arch(L / 2, L - 0.5 * s, spring, 0.5, 8)].reverse()]; S.plate(line, 0, BLANK); S.plate(line, -0.22 * s, BLANK, [], true); S.rim(arch(L / 2, L - 0.5 * s, spring, 0.5, 8), 0, -0.22 * s, BLANK); S.band(arch(L / 2, L - 0.5 * s, spring, 0.5, 8), arch(L / 2, L - 0.5 * s + 0.5, spring, 0.5, 8), 0.1, TRIM); for (const q of [[0, 0.25 * s], [L - 0.25 * s, L]]) S.box(q[0], q[1], spring - 0.05, spring + 0.12, -0.22 * s, 0.1, TRIM); }
    M.level([wider(c, -0.05)], top - 0.03, TRIM, false); flare(M, c, c, top, lip, BLANK); machicoulis(M, c, d, 0.09 * s, lip, 0.09 * R, 0.15 * s); M.level([d], lip, TRIM, false); flare(M, d, d, lip, high, BLANK); M.level([d], high - 0.2); teeth(M, d, high, 0.1 * s + 0.2, 0.08 * s + 0.4, 0.35);
    bell(M, h.x, h.z, wall + 0.42 * (top - wall), 0.12 * s);
    M.turned(h.x, h.z, [[0.4 * s, high - 0.2], [0, tip]], 4, SHEET, turn); M.box(h.x, h.z, 1, 0, 0.06, 0.06, tip - 0.2, tip + 2.4, IRON); M.turned(h.x, h.z, [[0, tip - 0.1], [0.36, tip + 0.1], [0.5, tip + 0.45], [0.36, tip + 0.8], [0, tip + 1]], 10, GILT);
    // (the lion that holds the lily, as a vane)
    M.box(h.x, h.z, h.way[0], h.way[1], 0.75, 0.05, tip + 2.3, tip + 2.95, GILT); M.box(h.x + h.way[0] * 0.65, h.z + h.way[1] * 0.65, h.way[0], h.way[1], 0.28, 0.06, tip + 2.8, tip + 3.45, GILT); M.box(h.x - h.way[0] * 0.6, h.z - h.way[1] * 0.6, h.way[0], h.way[1], 0.1, 0.05, tip + 2.9, tip + 3.7, GILT);
    return tip;
  }
  if (is === 'cage') { // a parapet, and on the roof behind it a smaller room of stone for the bell, flat on top, with an arch in every side
    const b = wider(p, -0.2 * s), q = wider(b, 0.16), end = tip - 0.5, w = 0.34 * s;
    flare(M, p, p, y, y + 0.7, BLANK); const r = wider(p, -0.4), back = [r[6], r[7], r[4], r[5], r[2], r[3], r[0], r[1]]; M.level([p], y + 0.7, TRIM); if (p.length === 8) flare(M, back, back, y, y + 0.7, BLANK);
    open(M, b, y, end, w, y + 1.3, end - 0.7, 0.13 * s); M.level([q], end, TRIM, false); flare(M, q, q, end, end + 0.28, TRIM); M.level([q], end + 0.28, TRIM);
    bell(M, h.x, h.z, y + 1.9, 0.09 * s); M.box(h.x, h.z, 1, 0, 0.03, 0.03, end, tip + 1.6, IRON);
    return tip;
  }
  if (is === 'frame') {
    const b = wider(p, -0.1), top = at(0.72), o = 0.17 * s;
    M.level([p], y, TRIM); M.level([wider(p, 0.2)], y - 0.3, TRIM, false); flare(M, wider(p, 0.2), wider(p, 0.2), y - 0.3, y, TRIM); M.level([wider(p, 0.2)], y, TRIM);
    for (let i = 0; i < b.length; i += 2) { const x = b[i] + (h.x - b[i]) * 0.17, z = b[i + 1] + (h.z - b[i + 1]) * 0.17; M.box(x, z, h.way[0], h.way[1], o / 1.6, o / 1.6, y, top, BLANK); }
    flare(M, b, b, top, top + 0.07 * R, BLANK); M.level([b], top, BLANK, false);
    const e = wider(b, 0.9); M.level([e], top + 0.07 * R, PITCHED, false); flare(M, e, e, top + 0.07 * R, top + 0.09 * R, PITCHED); M.turned(h.x, h.z, [[0.707 * (s + 1.6), top + 0.09 * R], [0, tip]], 4, PITCHED, turn);
    bell(M, h.x, h.z, at(0.32), 0.17 * s);
    return tip;
  }
  if (is === 'lantern') {
    const k = R / 15, u = (t: number): number => y + (t - 31) * k, a = wider(p, 0.55 * k), oct = (r: number): number[] => Array.from({ length: 8 }, (_, i) => { const t = turn - Math.PI / 8 - (i * Math.PI) / 4; return [h.x + r * Math.cos(t), h.z + r * Math.sin(t)]; }).flat();
    machicoulis(M, p, a, 0.53 * k, u(33), 1.7 * k, 1.35 * k); M.level([a], u(33), TRIM, false); flare(M, a, a, u(33), u(33.7), BLANK); const e = wider(a, 0.25); M.level([e], u(33.7), TRIM, false); flare(M, e, e, u(33.7), u(34.1), TRIM); M.level([e], u(34.1), TRIM);
    const o = oct(2.75 * k); open(M, o, u(34), u(38.4), 1 * k, u(35.2), u(37.6), 0.4);
    const f = oct(3.1 * k); M.level([f], u(38.4), TRIM, false); flare(M, f, f, u(38.4), u(38.8), TRIM);
    M.turned(h.x, h.z, [[3.1 * k, u(38.8)], [2.75 * k, u(39.5)], [2 * k, u(40.3)], [1.75 * k, u(40.6)]], 8, SHEET, turn + Math.PI / 8);
    // the walk round the upper lantern, its posts, its cap
    M.turned(h.x, h.z, [[1.75 * k, u(40.6)], [1.75 * k, u(41.3)], [1.5 * k, u(41.3)]], 8, TRIM, turn + Math.PI / 8); M.level([oct(1.55 * k)], u(40.8), TRIM);
    for (let i = 0; i < 8; i++) { const t = turn + (i * Math.PI) / 4; M.turned(h.x + 1.05 * k * Math.cos(t), h.z + 1.05 * k * Math.sin(t), [[0.15 * k, u(40.8)], [0.13 * k, u(43)], [0.2 * k, u(43.2)]], 6, TRIM); }
    M.level([oct(1.35 * k)], u(43.2), TRIM, false);
    M.turned(h.x, h.z, [[1.35 * k, u(43.2)], [1.35 * k, u(43.6)], [1.3 * k, u(43.7)], [1.1 * k, u(44.4)], [0.55 * k, u(45)], [0.15 * k, u(45.2)], [0.1 * k, u(45.6)]], 8, SHEET, turn + Math.PI / 8);
    M.turned(h.x, h.z, [[0, u(45.5)], [0.34 * k, u(45.8)], [0, u(46.1)]], 8, GILT); M.box(h.x, h.z, 1, 0, 0.05, 0.05, u(46), u(47.6), GILT);
    return tip;
  }
  // a gallery on brackets, a smaller stage on it with an arch in every side, both with teeth
  const a = wider(p, 0.07 * s), b = wider(p, -0.12 * s), c = wider(b, 0.05 * s);
  machicoulis(M, p, a, 0.07 * s, at(0.1), 0.09 * R, 0.17 * s); M.level([a], at(0.1), TRIM, false); flare(M, a, a, at(0.1), at(0.18), BLANK); M.level([a], at(0.16)); teeth(M, a, at(0.18), 0.16 * s, 0.09 * R, 0.4);
  open(M, b, at(0.14), at(0.9), 0.36 * s, at(0.32), at(0.68), 0.12 * s, 0.7);
  machicoulis(M, b, c, 0.05 * s, at(0.86), 0.06 * R, 0.13 * s); M.level([c], at(0.86), TRIM, false); flare(M, c, c, at(0.86), at(0.92), BLANK); M.level([c], at(0.9)); teeth(M, c, at(0.92), 0.12 * s, 0.08 * R, 0.3);
  bell(M, h.x, h.z, at(0.4), 0.1 * s); M.box(h.x, h.z, 1, 0, 0.04, 0.04, at(0.9), tip + 1.6, IRON);
  return tip;
}
/** A bar of iron from one spot to another. */
function rod(M: Mesh, a: readonly number[], b: readonly number[], r: number): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, w = d.map((v) => v / l), f = Math.hypot(w[0], w[2]) || 1, side = f < 1e-3 ? [1, 0, 0] : [-w[2] / f, 0, w[0] / f], up = [w[1] * side[2] - w[2] * side[1], w[2] * side[0] - w[0] * side[2], w[0] * side[1] - w[1] * side[0]], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const [s, t] = c[i], [S, T] = c[(i + 1) % 4], at = (p: readonly number[], x: number, y: number): [number, number, number] => [p[0] + (side[0] * x + up[0] * y) * r, p[1] + (side[1] * x + up[1] * y) * r, p[2] + (side[2] * x + up[2] * y) * r], n = [0, 1, 2].map((k) => side[k] * (s + S) * 0.5 + up[k] * (t + T) * 0.5), q = [at(a, s, t), at(a, S, T), at(b, S, T), at(b, s, t)];
    piece(M, q, n, IRON);
  }
}

const ring = (x: number, y: number, r: number, n = 24): P2[] => Array.from({ length: n }, (_, i) => [x - r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n)] as const);
/** A clock, or the sun with the name of Jesus that San Bernardino had put up. */
export function dial(S: Side, x: number, y: number, r: number, sun: boolean): void {
  const p = (a: number, d: number, b = 0): P2 => [x + d * Math.sin(a) + b * Math.cos(a), y + d * Math.cos(a) - b * Math.sin(a)], outer = ring(x, y, r);
  S.rim([...outer, outer[0]], 0.2, 0, TRIM, true); S.plate(outer, 0.2, ACCENT); S.plate(ring(x, y, r * 0.93), 0.23, BLANK);
  const ray = (a: number, d0: number, d1: number, b0: number, b1: number, o: number): void => S.plate([p(a, d0, -b0), p(a, d1, -b1), p(a, d1, b1), p(a, d0, b0)], o, IRON);
  if (sun) { for (let k = 0; k < 24; k++) ray((k * Math.PI) / 12, r * 0.38, r * (k & 1 ? 0.55 : 0.74), r * 0.045, r * 0.008, 0.26); S.plate(ring(x, y, r * 0.42), 0.27, IRON, [ring(x, y, r * 0.34).reverse()]); for (const [u, a, b] of [[-0.17, -0.18, 0.2], [0, -0.18, 0.3], [0.17, -0.18, 0.2]]) S.plate([[x + (u - 0.03) * r, y + a * r], [x + (u - 0.03) * r, y + b * r], [x + (u + 0.03) * r, y + b * r], [x + (u + 0.03) * r, y + a * r]], 0.27, IRON); return; }
  for (let k = 0; k < 12; k++) ray((k * Math.PI) / 6, r * 0.68, r * 0.85, r * (k % 3 ? 0.022 : 0.045), r * (k % 3 ? 0.022 : 0.045), 0.26);
  ray(0.95, -r * 0.12, r * 0.45, r * 0.04, r * 0.02, 0.27); ray(3.75, -r * 0.12, r * 0.66, r * 0.03, r * 0.012, 0.28);
}
/** A man of marble twice as high as one, on his block. */
export function giant(M: Mesh, x: number, z: number, y: number, dx: number, dz: number, turn: number): void {
  M.box(x, z, dx, dz, 1.15, 1.15, y - 0.5, y + 0.35, TRIM); M.box(x, z, dx, dz, 0.85, 0.85, y + 0.35, y + 1.9, BLANK); M.box(x, z, dx, dz, 1, 1, y + 1.9, y + 2.1, TRIM);
  figure(M, 'hero', x, z, y + 2.1, dx, dz, 5.1, BLANK, turn);
}

/** Marble, copper and white plaster on a hall or its tower, which stand in a record of their own: gives the colors of it (wall, trim, sheet), or nothing if there is none. */
export function pale(M: Mesh, h: House, top: number, hall: Hall | undefined, bells: Bells | undefined, is: Head | undefined, tip: number, /** once more, for the clock of a tower whose head is of brick */ clock = false): { wall: readonly number[]; trim: readonly number[]; sheet?: readonly number[]; brick?: boolean; /** smooth, no joints */ bare?: boolean; accent?: readonly number[] } | null {
  const p = h.rings[0], WHITE = [0.68, 0.65, 0.57], STONE = [0.6, 0.555, 0.46];
  if (clock && is !== 'lantern') return null;
  if (is === 'siena') { headed(M, h, is, top, tip); if (bells?.dial) { const S = toward(M, p, bells.dial[2], h.ground, 50); dial(S, S.e.L / 2, h.ground + bells.dial[0], bells.dial[1], false); } return { wall: STONE, trim: WHITE }; }
  if (is === 'lantern' && !clock) { headed(M, h, is, top, tip); return { wall: [0.36, 0.225, 0.155], trim: [0.5, 0.44, 0.35], sheet: [0.2, 0.36, 0.29], brick: true }; }
  if (bells?.dial && h.fort?.is === 'tower') { const S = toward(M, p, bells.dial[2], h.ground, 50); dial(S, S.e.L / 2, h.ground + bells.dial[0], bells.dial[1], false); return { wall: WHITE, trim: STONE, bare: true }; }
  if (h.fort?.is === 'chapel') return furnished(M, h, top) ? (h.fort.bays ? { wall: [0.82, 0.71, 0.54], trim: [0.9, 0.87, 0.8], bare: true } : { wall: [0.62, 0.48, 0.32], trim: [0.7, 0.6, 0.38], accent: [0.3, 0.17, 0.1], bare: true }) : null;
  const sun = h.fort?.block ? hall?.block?.sun : undefined;
  if (sun) { const S = toward(M, p, sun[2], h.ground, 50); dial(S, S.e.L / 2, h.ground + sun[0], sun[1], true); return { wall: WHITE, trim: STONE, bare: true }; }
  if (hall?.clock && h.fort?.is === 'body' && !h.fort.block) { const [u, y, r, way] = hall.clock; dial(toward(M, p, way, h.ground, 50), u, h.ground + y, r, false); return { wall: WHITE, trim: STONE, bare: true }; }
  if (h.fort?.is === 'body' && !h.fort.block && hall?.fronts && inner(M, h, top)) return hall.at[0] > 44 ? { wall: [0.56, 0.42, 0.27], trim: [0.42, 0.37, 0.3], accent: [0.42, 0.36, 0.28], bare: true } : { wall: [0.8, 0.67, 0.47], trim: [0.46, 0.39, 0.3], accent: [0.3, 0.22, 0.15], bare: true };
  if (hall?.giants && !h.fort?.block) {
    // the arms of the city and its quarters, painted under every arch of the walk
    const y = top - overhang(h);
    for (const e of h.edges) { const n = Math.round(e.L / 1.75), S = new Side(M, e, h.ground, 50); if (n > 3 && e.beside < y - 3) for (let i = 0; i < n; i++) { const u = ((i + 0.5) * e.L) / n, a = 0.4, t = y - 1, is = i % 4, sh = (k: number): P2[] => [[u - a * k, t], [u - a * k, t - 0.5 * k], [u - 0.6 * a * k, t - 0.85 * k], [u, t - 1.02 * k], [u + 0.6 * a * k, t - 0.85 * k], [u + a * k, t - 0.5 * k], [u + a * k, t]]; S.plate(sh(1), 0.05, is === 3 ? ACCENT : BLANK); if (is === 0) { S.plate([[u - 0.07, t - 0.93], [u - 0.07, t], [u + 0.07, t], [u + 0.07, t - 0.93]], 0.07, ACCENT); S.plate([[u - a, t - 0.47], [u - a, t - 0.32], [u + a, t - 0.32], [u + a, t - 0.47]], 0.08, ACCENT); } else if (is === 1) S.plate([[u, t - 0.9], [u - 0.2, t - 0.45], [u, t - 0.08], [u + 0.2, t - 0.45]], 0.07, ACCENT); else if (is === 2) S.plate([[u, t - 0.98], [u, t], [u + a, t], [u + a, t - 0.5], [u + 0.6 * a, t - 0.84]], 0.07, ACCENT); else S.plate([[u - 0.2, t - 0.6], [u - 0.2, t - 0.2], [u + 0.2, t - 0.2], [u + 0.2, t - 0.6]], 0.07, BLANK); } } const g = hall.giants, S = toward(M, p, g.front, h.ground, 50); g.at.forEach((u, i) => { const [x, z] = S.at(u, g.out), y = h.ground + 0.15; giant(M, x, z, y, S.e.dx, S.e.dz, i ? -1 : 1); }); return { wall: WHITE, trim: STONE, accent: [0.42, 0.045, 0.03], bare: true }; }
  return null;
}
