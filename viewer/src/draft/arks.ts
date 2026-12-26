// ARKS: the map draws a houseboat as it draws any house, so one stood in the river on brick walls, the water at its windows. Along the canals
// and rivers of north-western Europe such a small, low house in open water floats: a dark hull, a wooden house on it, a plank to the bank.
import { dice, type Plot } from './plot';
import type { Quad } from './quays';

const CONCRETE = 2, PLATE = 3, PANE = 7, WOOD = 8, HALF = 512, N = 1024, DRY = -1e4;
const FLOAT = /^(NL|BE|FR|GB|IE|DE|DK|CH|AT|CZ|HU)$/;
const tone = (hex: string): number[] => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return Math.round(Math.sqrt(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 255); });
export type Ark = NonNullable<NonNullable<Plot['shore']>['arks']>[number];

/** Takes them out of the houses, before anything else is built. */
export function arks(plot: Plot): void {
  const S = plot.shore, all = plot.map.building;
  if (!S || !all || !FLOAT.test(plot.kit.cc ?? '')) return;
  const got: Ark[] = [], gone = new Set<string>();
  plot.map.building = all.filter((b) => {
    const r = b.p[0], n = r?.length ?? 0, told = Number(b.props.height ?? 0) || Number(b.props.num_floors ?? 0) * 3;
    if (b.kind !== 3 || n < 8 || told > 8 || b.props.is_underground === true) return true;
    let any = false;
    for (let i = 0; i < n && !any; i += 2) any = wetAt(S, r[i], r[i + 1]);
    if (!any) return true;
    // the smallest box round it, the long way first
    let best: { u: number; v: number; a: number[]; size: number } | null = null, area = 0;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], L = Math.hypot(dx, dz);
      area += (r[i] * r[j + 1] - r[j] * r[i + 1]) / 2;
      if (L < 1.5) continue;
      const u = dx / L, v = dz / L, a = [Infinity, -Infinity, Infinity, -Infinity];
      for (let k = 0; k < n; k += 2) { const s = r[k] * u + r[k + 1] * v, t = r[k + 1] * u - r[k] * v; a[0] = Math.min(a[0], s); a[1] = Math.max(a[1], s); a[2] = Math.min(a[2], t); a[3] = Math.max(a[3], t); }
      const size = (a[1] - a[0]) * (a[3] - a[2]);
      if (!best || size < best.size) best = { u, v, a, size };
    }
    area = Math.abs(area);
    if (!best || area < 24 || area > 420 || area < 0.6 * best.size) return true;
    let { u, v } = best, far = (best.a[1] - best.a[0]) / 2, wide = (best.a[3] - best.a[2]) / 2;
    const s = (best.a[0] + best.a[1]) / 2, t = (best.a[2] + best.a[3]) / 2, x = u * s - v * t, z = v * s + u * t;
    if (far < wide) { [u, v] = [-v, u]; [far, wide] = [wide, far]; }
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 30 || wide > 7) return true;
    let wet = 0, dots = 0, level = NaN;
    for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) {
      const a = x + (u * far * i) / 4.2 - (v * wide * j) / 2.2, c = z + (v * far * i) / 4.2 + (u * wide * j) / 2.2;
      dots++;
      if (wetAt(S, a, c)) { wet++; const o = Math.floor(c + HALF) * N + Math.floor(a + HALF); if (Number.isFinite(S.level[o])) level = S.level[o]; }
    }
    if (wet < 0.85 * dots || !Number.isFinite(level)) return true;
    got.push({ x, z, u, v, far, wide, level });
    if (b.props.id !== undefined) gone.add(String(b.props.id));
    return false;
  });
  if (!got.length) return;
  S.arks = got;
  if (gone.size) plot.map.building_part = plot.map.building_part?.filter((p) => !gone.has(String(p.props.building_id ?? '')));
}
const wetAt = (S: NonNullable<Plot['shore']>, x: number, z: number): boolean => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return i >= 0 && j >= 0 && i < N && j < N && S.wet[j * N + i] === 1; };

const CLAD = ['#3b4a40', '#5a5650', '#7a6248', '#d8d4c8', '#2f3e4c', '#6b3a30', '#8b8f8c'], TRIM = tone('#e9e6dc'), HULL = tone('#34373a'), GLASS = tone('#20282d'), DOORS = ['#2c4a3e', '#7a2f28', '#24405c', '#c9a24a'];
/** One of them, its cabin a step inside the edge of what carries it. */
export function ark(plot: Plot, draw: Quad, a: Ark): void {
  const [ex, ez] = plot.frame.corner, lot = (k: string): number => dice(Math.round(a.x - ex), Math.round(a.z - ez), k), { u, v, level } = a, at = (s: number, t: number, y: number): number[] => [a.x + u * s - v * t, level + y, a.z + v * s + u * t];
  /** Four walls, leaning by `lean` metres, and a lid if it has one. */
  const box = (s0: number, s1: number, w: number, y0: number, y1: number, stuff: number, hue: number[], lid: [number, number[]] | null, out = 0): void => {
    const c = [[s0, -w], [s1, -w], [s1, w], [s0, w]], o = c.map(([s, t]) => [s + (s === s0 ? -out : out), t + Math.sign(t) * out]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, n = [[v, 0, -u], [u, 0, v], [-v, 0, u], [-u, 0, -v]][i]; draw([at(c[i][0], c[i][1], y0), at(o[i][0], o[i][1], y1), at(o[j][0], o[j][1], y1), at(c[j][0], c[j][1], y0)], DRY, stuff, hue, 0, [n, n, n, n]); }
    if (lid) draw(o.map(([s, t]) => at(s, t, y1)).reverse(), DRY, lid[0], lid[1], 0, o.map(() => [0, 1, 0]));
  };
  const clad = tone(CLAD[Math.floor(lot('clad') * CLAD.length)]), F = a.far, W = Math.max(1.8, a.wide), cab = Math.max(1.4, W - 0.55), s0 = -F + 0.6, s1 = F - Math.min(3.2, F * 0.28), top = 2.9 + 0.35 * lot('high'), sill = 0.62;
  box(-F, F, W, -0.7, sill, CONCRETE, HULL, [WOOD, tone('#7d6a54')], 0.04);
  box(-F - 0.05, F + 0.05, W + 0.05, sill - 0.14, sill + 0.02, WOOD, TRIM, null); // the rubbing strake
  box(s0, s1, cab, sill, top, WOOD, clad, null);
  box(s0 - 0.28, s1 + 0.28, cab + 0.28, top, top + 0.2, PLATE, TRIM, [CONCRETE, tone('#55565a')]);
  draw([at(s0 - 0.28, -cab - 0.28, top), at(s1 + 0.28, -cab - 0.28, top), at(s1 + 0.28, cab + 0.28, top), at(s0 - 0.28, cab + 0.28, top)], DRY, WOOD, TRIM, 0, [0, 1, 2, 3].map(() => [0, -1, 0]));
  /** A window or a door on a wall: its frame, and what is in it. `t`: which long wall, or the short one at the deck. */
  const hole = (side: -1 | 1 | 0, m: number, w: number, y0: number, y1: number, stuff: number, hue: number[]): void => {
    const p = (q: number, y: number, o: number): number[] => (side ? at(q, side * (cab + o), y) : at(s1 + o, q, y)), n = side ? [-v * side, 0, u * side] : [u, 0, v];
    for (const [g, o, s, c] of [[0.07, 0.02, WOOD, TRIM], [0, 0.03, stuff, hue]] as [number, number, number, number[]][]) { const f = [p(m - w - g, y0 - g, o), p(m - w - g, y1 + g, o), p(m + w + g, y1 + g, o), p(m + w + g, y0 - g, o)]; draw((side || 1) > 0 !== !side ? f : f.reverse(), DRY, s, c, 0, [n, n, n, n]); }
  };
  const many = Math.max(1, Math.floor((s1 - s0) / 2.7)), step = (s1 - s0) / many;
  for (const side of [-1, 1] as const) for (let i = 0; i < many; i++) hole(side, s0 + step * (i + 0.5), Math.min(0.95, step * 0.36), 1.35, 2.5, PANE, GLASS);
  hole(0, -cab * 0.4, 0.43, sill + 0.05, 2.62, WOOD, tone(DOORS[Math.floor(lot('door') * DOORS.length)]));
  hole(0, cab * 0.42, Math.min(0.8, cab * 0.4), 1.2, 2.5, PANE, GLASS);
  // a plank from its deck to the wall, if one is near
  let best: { d: number; x: number; z: number; y: number } | null = null;
  const [dx, , dz] = at((s1 + F) / 2, 0, 0);
  for (const w of plot.shore?.walls ?? []) w.p.forEach(([x, z], i) => { const d = Math.hypot(x - dx, z - dz); if (d < 9 + W && (!best || d < best.d)) best = { d, x: x + w.n[i][0] * 0.3, z: z + w.n[i][1] * 0.3, y: w.top[i] + 0.08 }; });
  const b = best as { d: number; x: number; z: number; y: number } | null;
  if (!b) return;
  const l = Math.hypot(b.x - dx, b.z - dz) || 1, p = (b.x - dx) / l, q = (b.z - dz) / l, from = Math.max(0, Math.min(l - 0.5, W - 0.5)), e = 0.42, A = [dx + p * from, level + sill + 0.05, dz + q * from], B = [b.x, b.y, b.z], rim = (c: number[], s: number, y = 0): number[] => [c[0] - q * e * s, c[1] + y, c[2] + p * e * s];
  draw([rim(A, 1), rim(B, 1), rim(B, -1), rim(A, -1)], DRY, WOOD, tone('#8a7357'), 0, [0, 1, 2, 3].map(() => [0, 1, 0]));
  for (const s of [-1, 1]) draw([rim(A, s, -0.12), rim(A, s), rim(B, s), rim(B, s, -0.12)], DRY, WOOD, tone('#6e5a44'), 0, [0, 1, 2, 3].map(() => [-q * s, 0, p * s]));
}
