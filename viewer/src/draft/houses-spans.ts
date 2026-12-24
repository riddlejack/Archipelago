// BRIDGES THAT ARE BUILDINGS. The map draws a few bridges as houses, down to their steps and shops: the Rialto, a covered bridge of stone. Raised as
// a house such a one stands in the river like a mill, with windows down to the water. Here it is what it is: a body of stone that climbs from
// both banks, open below in one arch, with parapets, and on it whatever the map puts there, its walls opened in arcades.
import { BLANK, IRON, TRIM, type Mesh, type Pt } from './houses-mesh';
import { face } from './houses-fronts';
import type { Edge } from './houses-raise';
import type { Plot } from './plot';

export interface Span {
  /** its middle, the way across the water, how far it reaches along that and to each side */
  x: number; z: number; u: number; v: number; far: number; wide: number;
  /** from where to where along it there is water, and how high that stands; from where to where its top is level */
  wet: [number, number]; water: number; level: [number, number];
  /** the ground at its two ends, and how much higher its top is */
  banks: [number, number]; high: number;
}
interface Part { ring: ArrayLike<number>; told: number; flat: boolean }

/** Whether that building is a bridge: longer than the water under it is broad, which is most of what lies under it. `body`: the parts it stands on. */
export function spanning(plot: Plot, ring: ArrayLike<number>, body: readonly Part[]): Span | null {
  const S = plot.shore;
  if (!S || !body.length) return null;
  const wet = (x: number, z: number): number | null => { const i = Math.floor(x) + 512, j = Math.floor(z) + 512; return i >= 0 && j >= 0 && i < 1024 && j < 1024 && S.wet[j * 1024 + i] ? S.level[j * 1024 + i] : null; };
  let best: { u: number; v: number; a: number[]; size: number } | null = null;
  for (let i = 0, n = ring.length; i < n; i += 2) {
    const dx = ring[(i + 2) % n] - ring[i], dz = ring[(i + 3) % n] - ring[i + 1], L = Math.hypot(dx, dz);
    if (L < 2) continue;
    const u = dx / L, v = dz / L, a = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0; k < n; k += 2) { const s = ring[k] * u + ring[k + 1] * v, t = ring[k + 1] * u - ring[k] * v; a[0] = Math.min(a[0], s); a[1] = Math.max(a[1], s); a[2] = Math.min(a[2], t); a[3] = Math.max(a[3], t); }
    const size = (a[1] - a[0]) * (a[3] - a[2]);
    if (!best || size < best.size) best = { u, v, a, size };
  }
  if (!best) return null;
  let { u, v } = best;
  const s0 = (best.a[0] + best.a[1]) / 2, t0 = (best.a[2] + best.a[3]) / 2, x = u * s0 - v * t0, z = v * s0 + u * t0;
  let far = (best.a[1] - best.a[0]) / 2, wide = (best.a[3] - best.a[2]) / 2;
  // (it goes the way that has land at both ends)
  const dry = (a: number, b: number, r: number): boolean => [-1, 1].every((q) => wet(x + a * q * (r + 1), z + b * q * (r + 1)) === null);
  if (!dry(u, v, far)) { if (!dry(-v, u, wide)) return null; [u, v] = [-v, u]; [far, wide] = [wide, far]; }
  let a = Infinity, b = -Infinity, under = 0, water = 0, n = 0;
  for (let s = -far; s <= far; s += 0.5) { const y = wet(x + u * s, z + v * s); n++; if (y === null) continue; under++; water = y; a = Math.min(a, s); b = Math.max(b, s); }
  if (under < 0.35 * n || b - a < 6) return null;
  const level: [number, number] = [Infinity, -Infinity];
  for (const q of body) if (q.flat) for (let i = 0; i < q.ring.length; i += 2) { const s = (q.ring[i] - x) * u + (q.ring[i + 1] - z) * v; level[0] = Math.min(level[0], s); level[1] = Math.max(level[1], s); }
  if (level[0] > level[1]) level[0] = level[1] = 0;
  return { x, z, u, v, far, wide, wet: [a, b], water, level, banks: [plot.ground(x - u * (far + 1), z - v * (far + 1)), plot.ground(x + u * (far + 1), z + v * (far + 1))], high: Math.max(...body.map((q) => q.told)) };
}

const along = (S: Span, x: number, z: number): number => (x - S.x) * S.u + (z - S.z) * S.v;
/** How high one walks on it, and how high the arch stands there; nothing where it stands on the ground. */
const top = (S: Span, s: number): number => { const f = (s + S.far) / (2 * S.far); return S.banks[0] * (1 - f) + S.banks[1] * f + S.high * Math.max(0, Math.min(1, s < S.level[0] ? (s + S.far) / (S.level[0] + S.far) : s > S.level[1] ? (S.far - s) / (S.far - S.level[1]) : 1)); };
const arch = (S: Span, s: number): number | null => { const m = (S.wet[0] + S.wet[1]) / 2, r = (S.wet[1] - S.wet[0]) / 2 - 0.4, t = (s - m) / r; return Math.abs(t) >= 1 ? null : S.water + Math.max(1.5, top(S, m) - 1.1 - S.water) * (1 - t * t) ** 0.62; };

/** A part of the body: its walls down to the arch and the ground, what one walks on, and once, `first`, the vault below. */
export function pier(M: Mesh, S: Span, ring: readonly number[], edges: readonly Edge[], first: boolean): void {
  for (const e of edges) {
    const mx = e.x + (e.dx * e.L) / 2, mz = e.z + (e.dz * e.L) / 2, side = Math.abs(e.dx * S.u + e.dz * S.v) > 0.7, out = Math.abs((mz - S.z) * S.u - (mx - S.x) * S.v);
    if (!side || out < S.wide - 1.5) continue; // (what lies between two parts)
    const n = Math.max(1, Math.ceil(e.L / 0.8)), nx = -e.dz, nz = e.dx, at = (i: number, o = 0): Pt => [e.x + (e.dx * e.L * i) / n + nx * o, e.z + (e.dz * e.L * i) / n + nz * o];
    for (let i = 0; i < n; i++) {
      const p = at(i), q = at(i + 1), s = along(S, ...p), t = along(S, ...q), y0 = top(S, s), y1 = top(S, t), a = arch(S, s), b = arch(S, t), foot = S.water - 1.5, h = 0.95;
      M.upright(p[0], p[1], q[0], q[1], a ?? foot, y0 + h, y1 + h, BLANK, 0, 0, b ?? foot);
      // the parapet from inside, its coping, and the string course at its foot
      const [P, Q] = [at(i, -0.32), at(i + 1, -0.32)];
      M.upright(Q[0], Q[1], P[0], P[1], y1, y1 + h, y0 + h, BLANK, 0, 0, y0);
      const [c, d, C, D] = [at(i, 0.08), at(i + 1, 0.08), at(i, -0.4), at(i + 1, -0.4)];
      M.upright(c[0], c[1], d[0], d[1], y0 + h, y0 + h + 0.14, y1 + h + 0.14, TRIM, 0, 0, y1 + h);
      face(M, [[c[0], y0 + h + 0.14, c[1]], [d[0], y1 + h + 0.14, d[1]], [D[0], y1 + h + 0.14, D[1]], [C[0], y0 + h + 0.14, C[1]]], [0, 1, 0], TRIM);
      const [g, k] = [at(i, 0.12), at(i + 1, 0.12)];
      M.upright(g[0], g[1], k[0], k[1], y0 - 0.22, y0, y1, TRIM, 0, 0, y1 - 0.22);
      face(M, [[g[0], y0, g[1]], [k[0], y1, k[1]], [q[0], y1, q[1]], [p[0], y0, p[1]]], [0, 1, 0], TRIM);
      // the ring of its arch
      if (a !== null || b !== null) { const [l, r] = [at(i, 0.07), at(i + 1, 0.07)], A = a ?? S.water - 0.3, B = b ?? S.water - 0.3; M.upright(l[0], l[1], r[0], r[1], A - 0.02, A + 0.8, B + 0.8, TRIM, 0, 0, B - 0.02); }
    }
  }
  const pts: number[][] = [];
  for (let i = 0; i < ring.length; i += 2) pts.push([ring[i], top(S, along(S, ring[i], ring[i + 1])), ring[i + 1]]);
  face(M, pts as [number, number, number][], [0, 1, 0], TRIM);
  if (!first) return;
  const n = 40, m = (S.wet[0] + S.wet[1]) / 2, r = (S.wet[1] - S.wet[0]) / 2 - 0.4, w = S.wide, spot = (s: number, t: number, y: number): [number, number, number] => [S.x + S.u * s - S.v * t, y, S.z + S.v * s + S.u * t];
  for (let i = 0; i < n; i++) {
    const s = m + r * -Math.cos((i / n) * Math.PI), t = m + r * -Math.cos(((i + 1) / n) * Math.PI), a = arch(S, s) ?? S.water - 0.5, b = arch(S, t) ?? S.water - 0.5, k = Math.hypot(t - s, b - a) || 1, up = (b - a) / k;
    face(M, [spot(s, -w, a), spot(t, -w, b), spot(t, w, b), spot(s, w, a)], [S.u * up, -(t - s) / k, S.v * up], BLANK);
  }
}

/** What stands on it: a wall with a row of open arches, between that wall's foot and its eaves. */
export function arcade(M: Mesh, S: Span, e: Edge, eaves: number): void {
  if (e.L < 2.2) return;
  const n = Math.max(1, Math.round(e.L / (eaves - top(S, along(S, e.x, e.z)) > 6.5 ? 6 : 3.4))), bay = e.L / n, nx = -e.dz, nz = e.dx, K = 10;
  for (let i = 0; i < n; i++) {
    const c = bay * (i + 0.5), foot = top(S, along(S, e.x + e.dx * c, e.z + e.dz * c)), r = Math.min(bay / 2 - 0.45, (eaves - foot) * 0.3), spring = Math.min(foot + 2.6 * r, eaves - r - 0.55);
    if (r < 0.5 || spring < foot + 0.8) continue;
    const at = (s: number, y: number, o: number): [number, number, number] => [e.x + e.dx * (c + s) + nx * o, y, e.z + e.dz * (c + s) + nz * o], bow = (q: number, k: number): [number, number] => { const a = Math.PI * (1 - k / K); return [Math.cos(a) * q, spring + Math.sin(a) * q]; };
    const round = Array.from({ length: K + 1 }, (_, k) => bow(r, k));
    face(M, [[-r, foot], ...round, [r, foot]].map(([s, y]) => at(s, y, 0.02)), [nx, 0, nz], IRON); // (deep shade: what is behind is a shop's shutter or a stair)
    const R = r + 0.24;
    for (let k = 0; k < K; k++) { const [a, b] = [bow(r, k), bow(r, k + 1)], [p, q] = [bow(R, k), bow(R, k + 1)]; face(M, [at(a[0], a[1], 0.09), at(b[0], b[1], 0.09), at(q[0], q[1], 0.09), at(p[0], p[1], 0.09)], [nx, 0, nz], TRIM); }
    for (const s of [-1, 1]) M.box(...(([x, , z]) => [x, z] as const)(at(s * (r + 0.13), 0, 0.05)), e.dx, e.dz, 0.15, 0.07, foot, spring, TRIM);
  }
  M.ledge([e.x, e.z], [e.x + e.dx * e.L, e.z + e.dz * e.L], eaves - 0.35, eaves - 0.05, 0.22);
}
