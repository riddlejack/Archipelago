// The places on Earth where there is always a crowd (photocopy/crush.py): how thick it is here, walking and standing.

export interface CrushDoc {
  name: string;
  /** its middle, or a street from one end to the other: x, z, x, z */
  at: number[];
  /** metres round it where it is at its thickest; it thins out beyond */
  r: number;
  /** people on their way to a metre of pavement, and people standing about to a square metre of open ground, at the busiest hour */
  walk: number; stand: number;
  /** share of the busiest hour, by local hour 0..23 */
  hours: number[];
  /** nobody has paved the way there: people walk and stand on the bare earth beside the road */
  bare?: boolean;
  /** outlines nobody stops in: x, z, x, z, … */
  off?: number[][];
  /** a junction in it where everybody crosses at once, every which way */
  scramble?: [number, number];
}

/** The class of bare soil on the ground's map. */
export const BARE = 0;
/** How far a crowd reaches past its edge, metres. */
export const EDGE = 26;

/** People come to see something, by day: not a district with a stream of people on every pavement. */
export const sight = (c: CrushDoc): boolean => c.hours[11] > 0.9 && c.hours[6] < 0.2 && !c.scramble;

/** 1 in the thick of it, less and less past its edge. */
export function thick(c: CrushDoc, x: number, z: number): number {
  const [ax, az, bx = ax, bz = az] = c.at, dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
  const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - c.r;
  return d <= 0 ? 1 : d > EDGE * 4 ? 0 : Math.exp(-d / EDGE);
}

/** The crowd that has most to say about a spot, and how much of it there is. */
export function crushAt(all: CrushDoc[], x: number, z: number, of: 'walk' | 'stand'): { by: CrushDoc; n: number } | null {
  let by: CrushDoc | null = null, n = 0;
  for (const c of all) if (c[of] > n) { const v = c[of] * thick(c, x, z); if (v > n) { n = v; by = c; } }
  return by && { by, n };
}
