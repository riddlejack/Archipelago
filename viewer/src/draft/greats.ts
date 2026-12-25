// OVER THE SQUARE. What a town is known by is seldom a street: it is the front of one great house, seen from the far side of the square before it. The map tells which
// house that is by the number of languages that have a name for it, and where the squares are.
import type { ViewDoc } from '../load';
import { within, type Plot, type Shape } from './plot';

interface Great { x: number; z: number; high: number; wide: number; fame: number; name: string; ring: ArrayLike<number>; ids: Set<string> }
interface Wall { x: number; z: number; r: number; p: ArrayLike<number>; top: number; id: string }

const OPEN = /^(plaza|pedestrian|marketplace|square)$/, GRAND = /^(church|cathedral|basilica|chapel|monastery|religious|mosque|temple|shrine|synagogue|government|townhall|courthouse|library|museum|palace|civic|public|castle|parliament|theatre|tower|entertainment)$/;
const n0 = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0), FOV = 27.5;

/** In how many languages somebody has written its name down. */
export const tongues = (s: Shape): number => { const m = /"common":\s*\{([^}]*)\}/.exec(String(s.props.names ?? '')); return m ? (m[1].match(/":\s*"/g) ?? []).length : 0; };

/** The view over a square to the greatest house on it; null where there is no such square or no such house. */
export function overSquare(plot: Plot, trees: number[][], spoils: (v: Pick<ViewDoc, 'x' | 'z' | 'yaw' | 'pitch'>, lookout?: boolean) => number): ViewDoc | null {
  const all = plot.map.building ?? [], parts = new Map<string, Shape[]>(), greats: Great[] = [], walls: Wall[] = [];
  for (const s of plot.map.building_part ?? []) { const k = String(s.props.building_id ?? ''); if (k) (parts.get(k) ?? (parts.set(k, []), parts.get(k)!)).push(s); }
  for (const s of all) {
    if (s.kind !== 3 || !s.p.length || s.props.is_underground === true) continue;
    const p = s.p[0], id = String(s.props.id ?? s.id);
    if (Math.hypot(p[0], p[1]) > 620) continue;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = Math.hypot(x1 - x0, z1 - z0) / 2, mine = parts.get(id) ?? [], told = Math.max(n0(s.props.height), n0(s.props.num_floors) * 3.4, ...mine.map((q) => n0(q.props.height)));
    walls.push({ x, z, r, p, top: Math.max(6, Math.min(told || 9, 26)), id });
    const kind = [s.props.class, s.props.subtype].map((v) => String(v ?? '')), fame = Math.max(tongues(s), ...mine.map(tongues));
    const grand = kind.some((k) => GRAND.test(k));
    if (r < 9 || (grand ? fame < 2 && r < 22 : fame < 5)) continue;
    greats.push({ x, z, high: told || Math.min(30, 8 + r * 0.6), wide: r, fame, name: String(s.props['@name'] ?? ''), ring: p, ids: new Set([id]) });
  }
  if (!greats.length) return null;
  greats.sort((a, b) => b.fame - a.fame); greats.length = Math.min(greats.length, 14);
  const squares = ['land_use', 'land', 'infrastructure'].flatMap((l) => plot.map[l] ?? []).filter((s) => s.kind === 3 && OPEN.test(String(s.props.class ?? s.props.subtype ?? '')) && s.p[0]);
  /** How much of a line from an eye to a far spot is free: whether some house stands before it. */
  const free = (x: number, z: number, y: number, X: number, Z: number, Y: number, g: Great, by: Wall[]): boolean => {
    const dx = X - x, dz = Z - z, L = dx * dx + dz * dz;
    for (const w of by) {
      if (g.ids.has(w.id)) continue;
      const t = Math.max(0, Math.min(1, ((w.x - x) * dx + (w.z - z) * dz) / L));
      if (Math.hypot(w.x - x - dx * t, w.z - z - dz * t) > w.r) continue;
      for (let i = 0, j = w.p.length - 2; i < w.p.length; j = i, i += 2) {
        const ax = w.p[j] - x, az = w.p[j + 1] - z, bx = w.p[i] - w.p[j], bz = w.p[i + 1] - w.p[j + 1], d = dx * bz - dz * bx;
        if (Math.abs(d) < 1e-6) continue;
        const u = (ax * bz - az * bx) / d, v = (ax * dz - az * dx) / d;
        if (u > 0.01 && u < 0.99 && v >= 0 && v <= 1 && y + (Y - y) * u < plot.ground(w.x, w.z) + w.top) return false;
      }
    }
    return true;
  };
  let best: (ViewDoc & { worth: number }) | null = null;
  for (const s of squares) {
    const p = s.p[0];
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, area = 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); area += (p[j] * p[i + 1] - p[i] * p[j + 1]) / 2; }
    if (Math.abs(area) < 900 || Math.max(Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)) > 470) continue;
    const step = Math.max(6, Math.sqrt(Math.abs(area)) / 10), known = tongues(s), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2;
    const mine = greats.filter((g) => Math.hypot(g.x - cx, g.z - cz) < R + 260 && (!best || 1.2 * Math.log2(1 + Math.min(40, g.fame + 0.5 * known)) > best.worth));
    if (!mine.length) continue;
    const by = walls.filter((w) => Math.hypot(w.x - cx, w.z - cz) < R + 260 + w.r).sort((a, b) => b.r - a.r), beside = by.filter((w) => w.x + w.r > x0 - 4 && w.x - w.r < x1 + 4 && w.z + w.r > z0 - 4 && w.z - w.r < z1 + 4);
    for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
      if (!within(s.p, x, z) || beside.some((w) => Math.hypot(w.x - x, w.z - z) < w.r + 4 && (within([w.p], x, z) || [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([a, b]) => within([w.p], x + a, z + b))))) continue;
      const y = plot.ground(x, z) + 1.62;
      for (const g of mine) {
        const d = Math.hypot(g.x - x, g.z - z), off = d - g.wide * 0.7;
        if (off < 22 || d > 260) continue;
        const foot = plot.ground(g.x, g.z), up = (Math.atan2(foot + g.high - y, d) * 180) / Math.PI, across = (2 * Math.atan2(g.wide * 0.75, d) * 180) / Math.PI;
        // (as large as may be, and yet all of it in the picture)
        const size = Math.min(1, up / 24) * Math.min(1, across / 26) * (up > 42 ? 0.55 : up > 34 ? 0.8 : 1) * (across > 75 ? 0.6 : 1);
        let worth = 1.2 * Math.log2(1 + Math.min(40, g.fame + (off < 90 ? 0.5 * known : 0))) * size; // (and a famous square lends some of its name to the great house on it)
        if (worth < 1.2 || (best && worth <= best.worth)) continue;
        const ux = (g.x - x) / d, uz = (g.z - z) / d;
        let seen = 0;
        for (const a of [-0.55, 0, 0.55]) for (const h of [0.3, 0.75]) seen += free(x, z, y, g.x - uz * a * g.wide - ux * g.wide * 0.3, g.z + ux * a * g.wide - uz * g.wide * 0.3, foot + g.high * h, g, by) ? 1 / 6 : 0;
        let shut = 0;
        for (const [X, Z, , r, h] of trees) { const f = (X - x) * ux + (Z - z) * uz; if (f > 1 && f < off && h > 3) shut += Math.max(0, 1 - Math.abs((X - x) * uz - (Z - z) * ux) / (r + 0.25 * f)) * Math.min(1, (3 * r) / f); }
        worth *= seen ** 1.5 * Math.max(0.15, 1 - 0.6 * shut);
        if (worth < 1.2 || (best && worth <= best.worth)) continue;
        const yaw = ((Math.atan2(ux, -uz) * 180) / Math.PI + 360) % 360, pitch = Math.max(2, Math.min(15, up + 3 - FOV)) , v = { x: +x.toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(1), pitch: +(up + 3 > FOV ? pitch : Math.min(7, Math.max(2, up * 0.32))).toFixed(1) };
        worth *= Math.max(0.2, 1 - spoils(v, true));
        if (best && worth <= best.worth) continue;
        best = { ...v, y: +y.toFixed(2), name: g.name ? `Over the square to ${g.name}` : 'Over the square', score: +worth.toFixed(2), worth };
      }
    }
  }
  if (!best) return null;
  const { worth: _, ...view } = best;
  void _;
  return view;
}
