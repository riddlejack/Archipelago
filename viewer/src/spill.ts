// What shines out onto the pavement: shop windows and lit boards. A lamp is a point that hangs over the street and makes a pool; these
// are walls of light, strong at their foot and long gone across the road. Each is a stretch of upright light with a foot and a top, and
// what the ground before it gets is the share of all it can see that the stretch fills. castLamps lays them on the lamps' own map.
import type { Buildings } from './facade';
import type { Board } from './screens';

export interface Pane {
  /** its middle, and the way it runs: it faces (-dz, dx) */
  x: number; z: number; dx: number; dz: number;
  wide: number;
  /** its lower and upper edge over the ground, metres */
  low: number; high: number;
  /** how light it is, for an eye to which white is 1 */
  tone: [number, number, number];
  /** how high the ground before it lies, and which of the world's boards it is, where it is one */
  ground?: number; board?: number;
}

/** A screen's light against white paper as the eye is open there. No picture can show it: a board of 700 candela a square metre hangs there under a
 *  sky of 20, and on Times Square the boards give the pavement about four times what the sky does. The eye closes for them (app.ts, `meter`), so they themselves look no brighter for it. */
export const BRIGHT = 8;

/** What each lit board throws at this moment, by its number: the colour of the picture it shows (screens.ts tells). */
export const TELLS: ([number, number, number] | undefined)[] = [];

const TONES: [number, number, number][] = [[1, 0.72, 0.64], [0.68, 0.84, 1], [1, 0.88, 0.7], [0.95, 0.74, 0.96], [0.95, 0.95, 1], [0.72, 1, 0.9]];
const by = (c: number[], k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k];

/** The lit boards. A screen is lighter than any picture of it can show, and what it throws says so; a printed sheet has only its lamps. `ground`: how high the street lies there. */
export function boardPanes(boards: Board[] | undefined, ground: (x: number, z: number) => number): Pane[] {
  return (boards ?? []).flatMap(([x, y, z, dx, dz, w, h, shape, printed, seed], board) => {
    if (shape === 4) return [];
    const l = Math.hypot(dx, dz) || 1, g = ground(x - (dz / l) * 5, z + (dx / l) * 5);
    return [{ x, z, dx: dx / l, dz: dz / l, wide: w, low: Math.max(0.2, y - h / 2 - g), high: y + h / 2 - g, tone: TELLS[board] ?? by(TONES[seed % TONES.length], printed ? 1 : BRIGHT), ground: g, board }];
  });
}

/** The shops' windows and the lobbies of towers (their numbers: facade.ts). Which of them have the roller down only the shader knows, so all give a little less. */
export function shopPanes(b: Buildings | null, count: number, step = 16): Pane[] {
  const out: Pane[] = [], R = b?.rows;
  if (!R) return out;
  for (let r = 0; r < count; r++) {
    const o = r * step, L = R[o + 1], first = R[o + 3], foot = R[o + 2], code = R[o + 7], low = Math.floor(code / 4) % 4;
    if (code < 0 || L < 2.5 || (low !== 1 && low !== 3)) continue;
    const many = low === 3 ? 1 : Math.max(1, Math.floor(code / 32)), w = L / many;
    for (let i = 0; i < many; i++) {
      const s = (i + 0.5) * w, at = Math.round(R[o + 11]) + i, sort = low === 3 || at < 0 ? 4 : R[at * step + 3];
      // tubes over goods, dim lamps over tables
      out.push({ x: R[o + 12] + R[o + 14] * s, z: R[o + 13] + R[o + 15] * s, dx: R[o + 14], dz: R[o + 15], wide: Math.max(1, w - 0.6), low: 0.4, high: Math.max(2, Math.min(first - foot, 3.6) - 0.8), tone: sort < 2.5 ? [0.85, 0.60, 0.36] : [0.95, 0.86, 0.72], ground: foot });
    }
  }
  return out;
}

/** Light on level ground `d` metres before the middle of one and `s` aside, as a share of what it would be under a whole sky as light. */
export function spilt(p: Pane, d: number, s: number): number {
  if (d <= 0) return 0;
  const mid = (p.low + Math.min(p.high, p.low + d)) / 2, r = Math.hypot(d, mid);
  return 0.5 * (d / Math.hypot(d, p.low) - d / Math.hypot(d, p.high)) * (Math.atan((s + p.wide / 2) / r) - Math.atan((s - p.wide / 2) / r)) / Math.PI;
}
