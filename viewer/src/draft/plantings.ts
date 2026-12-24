// BEDS ALONG THE FRONTS OF HOUSES ON LAWNS: nobody mows up to the wall. Bark and shrubs lie along half to four fifths of a front there, and
// stop at the garage and the door. The map tells none of it; what grows in them is what gardeners of such a climate plant most (BEDS in photocopy/garden.py).
import type { PlantsDoc } from '../load';
import { dice, type Plot, type Yards } from './plot';
import { PORCHED } from './yards';

type Rgb = [number, number, number];
type Kind = NonNullable<PlantsDoc['garden']>['kinds'][number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return +(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(4); }) as Rgb;

/** form, leaf, height, metres from one to the next, share, flowers, the months of them, what it is in winter; `back`: it stands against the wall */
type Row = [name: string, form: string, leaf: string, h: [number, number], apart: number, share: number, bloom?: string[], months?: [number, number], winter?: string];
const BACK: Record<string, Row[]> = {
  snowy: [['Green Velvet box', 'sclero', '#44662c', [0.55, 0.9], 0.85, 3], ['yew', 'sclero', '#2f4a26', [0.7, 1.15], 1.05, 2], ['smooth hydrangea', 'hydrangea', '#4c7434', [0.8, 1.2], 1.05, 1.4, ['#e6e8d4'], [6, 9], 'twigs'], ['shrub rose', 'briar', '#3f6530', [0.7, 1.05], 0.95, 1.1, ['#c21e4a', '#d8628c'], [6, 10], 'twigs']],
  warm: [['Indian hawthorn', 'sclero', '#46622f', [0.6, 0.95], 0.95, 3], ['dwarf yaupon holly', 'sclero', '#3f5f2c', [0.55, 0.9], 0.85, 2.4], ['loropetalum', 'sclero', '#4f2c34', [0.7, 1.15], 1.05, 1.1], ['shrub rose', 'briar', '#3f6530', [0.7, 1.05], 0.95, 1, ['#c21e4a', '#e07a3c'], [4, 11], 'green']],
  dry: [['Texas sage', 'sclero', '#7d8a74', [0.7, 1.1], 1.3, 2], ['rosemary', 'lavender', '#5c7050', [0.5, 0.9], 1.2, 1.5]],
  south: [['coastal rosemary', 'sclero', '#74836a', [0.6, 1.0], 0.95, 2.4], ['lilly pilly', 'sclero', '#48672f', [0.8, 1.3], 0.95, 2.4], ['lavender', 'lavender', '#83907a', [0.45, 0.7], 0.65, 1, ['#7a68b8'], [9, 2]]],
};
const FRONT: Record<string, Row[]> = {
  snowy: [['orange coneflower', 'aster', '#4a6c30', [0.45, 0.65], 0.42, 1, ['#e6a41c'], [7, 10], 'gone'], ['catmint', 'lavender', '#788a68', [0.35, 0.5], 0.55, 1, ['#8478bc'], [5, 9], 'gone'], ['wax begonia', 'geranium', '#5a7a34', [0.2, 0.3], 0.3, 1, ['#c41e2c', '#ece2e0'], [5, 10], 'gone']],
  warm: [['lantana', 'geranium', '#4f7030', [0.3, 0.5], 0.5, 1, ['#e6a41c', '#d8622c'], [4, 11], 'gone'], ['Mexican sage', 'lavender', '#6f8262', [0.4, 0.6], 0.6, 0.7, ['#7a5cae'], [6, 11], 'gone']],
  dry: [], south: [['agapanthus', 'aster', '#4c7034', [0.5, 0.75], 0.5, 1, ['#7f86cc', '#e8e8ec'], [11, 2]]],
};
const REACH = 260;

export interface Borders { /** the ground they are dug in, a ring each */ rings: number[][]; kinds: Kind[]; rows: number[] }
/** `solid`: a house stands there; `hard`: something is laid there that nobody digs up. */
export function borders(plot: Plot, garages: Yards, solid: (x: number, z: number) => boolean, hard: (x: number, z: number) => boolean): Borders {
  const out: Borders = { rings: [], kinds: [], rows: [] }, { lat } = plot.frame, { cc, month, biome } = plot.kit, which = lat < 0 || cc === 'AU' || cc === 'NZ' ? 'south' : biome === 13 ? 'dry' : lat < 34.6 ? 'warm' : 'snowy', known = new Map<string, number>();
  const on = (m?: [number, number]): boolean => !m || (m[0] <= m[1] ? month >= m[0] && month <= m[1] : month >= m[0] || month <= m[1]);
  const kindOf = (r: Row, hue: number): number => {
    const key = `${r[0]} ${hue}`, had = known.get(key);
    if (had !== undefined) return had;
    const bare = r[8] === 'twigs' && [12, 1, 2, 3].includes(month);
    out.kinds.push({ name: r[0], form: bare ? 'twigs' : r[1], leaf: bare ? [0.07, 0.054, 0.044] : rgb(r[2]), bloom: r[5] && r[6] && on(r[7]) ? rgb(r[6][hue]) : null, h: r[3], ...(r[7] ? { months: r[7] } : {}), winter: r[8] ?? 'green' } as Kind);
    known.set(key, out.kinds.length - 1);
    return out.kinds.length - 1;
  };
  const choose = (l: Row[], u: number): Row | undefined => { let v = u * l.reduce((a, r) => a + r[5], 0); for (const r of l) if ((v -= r[5]) < 0) return r; return l[l.length - 1]; };
  for (const [id, g] of Object.entries(garages)) {
    if (!g.front || Math.max(Math.abs(g.x), Math.abs(g.z)) > REACH || dice(id, 'bare') < 0.1) continue;
    const back = [choose(BACK[which], dice(id, 'back 1'))!, choose(BACK[which], dice(id, 'back 2'))!], low = dice(id, 'low') < 0.6 ? choose(FRONT[which].filter((r) => r[8] !== 'gone' || on(r[7])), dice(id, 'low kind')) : undefined, share = 0.5 + 0.35 * dice(id, 'share'), broad = 1.25 + 0.6 * dice(id, 'broad');
    for (const [q, w] of g.front.entries()) {
      const nx = -w.dz, nz = w.dx, at = (u: number, v: number): [number, number] => [w.x + w.dx * u + nx * v, w.z + w.dz * u + nz * v], m = (g.x - w.x) * w.dx + (g.z - w.z) * w.dz, own = Math.abs((g.x - w.x) * nx + (g.z - w.z) * nz) < 0.3, door = g.door === undefined || Math.abs((g.x - w.x) * nx + (g.z - w.z) * nz - (g.back ?? 0)) > 0.3 ? null : m + g.door, porch = door === null ? 0 : g.porch ?? 0;
      // (in half metres: what is free of garage, door, walks and other houses, and how far out)
      const n = Math.floor((w.L - 0.3) / 0.5), deep: number[] = [], base = (i: number): number => (porch === 2 && !(own && (g.a + m > 2.6 ? 0.4 + i * 0.5 > m + g.a : 0.4 + i * 0.5 < m + g.b)) ? PORCHED[2] : 0);
      for (let i = 0; i < n; i++) {
        const u = 0.4 + i * 0.5;
        let d = 0;
        if (!(own && u > m + g.a - 0.3 && u < m + g.b + 0.3) && !(door !== null && Math.abs(u - door) < (porch === 1 ? 1.35 : 0.95))) while (d < broad && ![d + 0.3, d + 0.6].some((v) => { const s = at(u, base(i) + v); return solid(...s) || hard(...s); })) d += 0.3;
        deep.push(d >= 0.6 ? d : 0);
      }
      let left = Math.round(share * w.L * 2);
      for (let a = 0; a < n && left > 2;) {
        if (!deep[a]) { a++; continue; }
        let b = a;
        while (b < n && deep[b] && base(b) === base(a) && b - a < left) b++;
        if (b - a >= 3) {
          const outer: number[] = [], inner: number[] = [], thick = Math.min(...deep.slice(a, b)), ends = Math.min(0.35, thick / 3), from = base(a);
          for (let i = a; i < b; i++) { const v = Math.max(thick, Math.min(deep[i], thick + 0.4)) - (i === a || i === b - 1 ? ends : 0); outer.push(...at(0.4 + i * 0.5 + (i === a ? -0.25 : i === b - 1 ? 0.25 : 0), from + v)); inner.unshift(...at(0.4 + i * 0.5 + (i === a ? -0.25 : i === b - 1 ? 0.25 : 0), from ? from + 0.05 : -0.2)); }
          // (a ring's points go by pairs: the inner ones were put in back to front)
          out.rings.push([...outer, ...inner]);
          const L = (b - a) * 0.5, u0 = 0.15 + a * 0.5, put = (r: Row, v: number, seed: number): void => {
            const k = Math.max(1, Math.floor(L / r[4]));
            for (let i = 0; i < k; i++) {
              const hue = r[6] ? Math.floor(dice(id, q, seed, r[4] < 0.6 ? i : 0) * r[6].length) : 0, [x, z] = at(u0 + ((i + 0.5) * L) / k + (dice(id, q, i, seed) - 0.5) * 0.14, from + v + (dice(id, i, q, seed) - 0.5) * 0.1), h = r[3][0] + (r[3][1] - r[3][0]) * (0.7 * dice(id, seed) + 0.3 * dice(id, q, i, seed, 'h'));
              if (!solid(x, z)) out.rows.push(kindOf(r, hue), x, z, h, dice(id, i, seed, 'turn') * 6.28, 0.92 + 0.2 * dice(id, i, seed, 'w'), 0.9 + 0.2 * dice(id, i, seed, 'l'));
            }
          };
          put(back[q ? 1 : 0], thick > 1.1 ? 0.55 : thick * 0.5, 3 + a);
          if (low && thick > 1.1) put(low, thick - 0.42, 90 + a);
          left -= b - a;
        }
        a = b + 1;
      }
    }
  }
  return out;
}
