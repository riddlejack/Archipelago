// Boxes that somebody saw in a photo and that are of the same stuff as walls (draft/facts.ts, `made`): plaster, brick, stone or wood. They are drawn with the trimmings of the houses (trimmings.ts), in the
// surfaces those have, and not with what stands in the street: in a street's smooth paint a wall looked like cardboard.
import { EACH, SKIN } from './trimmings-skins';
import type { Put } from './draft/facts-lay';

type Told = Put['solids'][number];
const OF: Record<string, number> = { plaster: SKIN.stucco, brick: SKIN.brick, stone: SKIN.stone, rubble: SKIN.rubble, wood: SKIN.timber };
const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** What such a box is laid in, or null for what is painted or of metal. Not told: a broad one of no strong color is a piece of wall, a chimney is of brick. */
export function laidIn(q: Told): number | null {
  if (q.kind && q.kind !== 'chimney') return null;
  if (q.made) return OF[q.made] ?? null;
  if (q.kind) return SKIN.brick;
  const c = [1, 3, 5].map((i) => parseInt(q.color.slice(i, i + 2), 16)), most = Math.max(...c), [a, b] = [q.w, q.d, q.h].sort((x, y) => y - x);
  return a * b > 2 && b > 0.4 && (most - Math.min(...c)) / Math.max(1, most) < 0.45 ? SKIN.stucco : null;
}
/** How high the body of a chimney is: the rest are its head and its pots (told-parts.ts). */
export const stack = (h: number): number => h - Math.min(0.32, h * 0.25) - 0.2;

/** Such a box as the trimmings hold one, EACH numbers. */
export function row(q: Told, height: (x: number, z: number) => number): number[] | null {
  const skin = laidIn(q);
  if (skin === null) return null;
  const a = Math.PI - (q.yaw * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), stands = q.kind ? 0.9 : 1, w = q.w * stands, d = q.d * stands, g = height(q.x, q.z);
  // (what stands on the ground goes down to the lowest of it under its corners)
  const foot = q.up ? g + q.up : Math.min(g, ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => height(q.x + (i * w * c + j * d * s) / 2, q.z + (-i * w * s + j * d * c) / 2))) - 0.15, top = g + q.up + (q.kind ? stack(q.h) : q.h);
  const out = [q.x - (s * d) / 2, foot, q.z - (c * d) / 2, a, w, top - foot, d, 0, ...[1, 3, 5].map((i) => linear(parseInt(q.color.slice(i, i + 2), 16) / 255)), skin, 0, 0, 0, 255 + 256 * Math.max(0, Math.min(4000, Math.round(q.up * 4)))];
  return out.length === EACH ? out : null;
}
