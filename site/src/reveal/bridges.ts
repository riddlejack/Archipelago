// BRIDGES on the paper. The map's ground runs along the bottom under a bridge, and many a photo is taken from the middle of one: whoever stands where a street
// crosses the water stands as high as that street comes ashore.
import type { Marks } from '../../../viewer/src/draft/paper';

/** So far a bridge is followed to its two ends, meters. */
const LONG = 500;
/** So far from the water a street may still run over a low bank, meters. */
const WALK = 40, QUAY = 10;
/** The sidewalks of a bridge, which the plan of the streets leaves out. Most photos are taken from there. */
const SIDE = 4;

/** How high the deck lies over a spot where a street crosses water, NaN everywhere else; `ground` is the land's height there. */
export function spans({ half, n, px }: Marks, ground: (x: number, z: number) => number): (x: number, z: number) => number {
  const k = n / (2 * half), known = new Map<number, number>();
  const cell = (x: number, z: number): number => { const i = Math.floor((x + half) * k), j = Math.floor((z + half) * k); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  // The squares of streets with water under them; those beside it that lie hardly higher, for the walk along a river runs under the bridge as well; and the few
  // meters after them, in which the survey climbs the quay.
  const under = new Uint8Array(n * n), all: number[] = [], at = (c: number): number => ground(((c % n) + 0.5) / k - half, (Math.floor(c / n) + 0.5) / k - half);
  let edge: { c: number; water: number }[] = [];
  const spread = (meters: number, higher: number): void => {
    for (let far = 0; edge.length && far < meters * k; far++) {
      const next: typeof edge = [];
      for (const { c, water } of edge) for (const d of [1, -1, n, -n]) {
        const to = c + d;
        if (to < 0 || to >= n * n || under[to] || px[2 * to + 1] <= 127) continue;
        if (at(to) > water + higher) { last.push({ c, water }); continue; }
        under[to] = 1;
        all.push(to);
        next.push({ c: to, water });
      }
      edge = next;
    }
  };
  let last: typeof edge = [];
  for (let c = 0; c < n * n; c++) if (px[2 * c] > 127 && px[2 * c + 1] > 127) {
    under[c] = 1;
    all.push(c);
    if ([1, -1, n, -n].some((d) => px[2 * (c + d)] <= 127 && px[2 * (c + d) + 1] > 127)) edge.push({ c, water: at(c) });
  }
  spread(WALK, 3);
  [edge, last] = [last, []];
  spread(QUAY, Infinity);
  // (each square of a sidewalk knows the square of the street it goes with)
  const beside = new Map<number, number>();
  for (let far = 0, rim = all.map((c) => [c, c]); far < SIDE * k; far++) {
    const next: number[][] = [];
    for (const [c, of] of rim) for (const d of [1, -1, n, -n]) { const to = c + d; if (to >= 0 && to < n * n && !under[to] && px[2 * to + 1] <= 127 && !beside.has(to)) { beside.set(to, of); next.push([to, of]); } }
    rim = next;
  }
  const low = (x: number, z: number): boolean => { const c = cell(x, z); return c >= 0 && !!under[c]; };
  const street = (x: number, z: number): boolean => { const c = cell(x, z); return c >= 0 && px[2 * c + 1] > 127; };
  /** Along the street that way to the shore: how far it is, and how high the street lies there. */
  const shore = (x: number, z: number, dx: number, dz: number): [number, number] | null => {
    for (let t = 2, lost = 0; t < LONG; t += 2) {
      const u = x + dx * t, v = z + dz * t;
      if (cell(u, v) < 0) return null;
      if (!street(u, v)) { if (++lost > 3) return null; continue; }
      lost = 0;
      if (low(u, v)) continue;
      // (the survey rounds a quay off: the street itself begins some way in)
      let top = -Infinity;
      for (let s = 4; s <= 28; s += 4) if (!low(u + dx * s, v + dz * s)) top = Math.max(top, ground(u + dx * s, v + dz * s));
      return top > -Infinity ? [t, top] : null;
    }
    return null;
  };
  const over = (x: number, z: number): number => {
    let best = NaN, short = Infinity;
    for (let a = 0; a < 24; a++) {
      const s = Math.sin((a * Math.PI) / 24), c = Math.cos((a * Math.PI) / 24), p = shore(x, z, s, c), q = p && shore(x, z, -s, -c);
      if (p && q && p[0] + q[0] < short) { short = p[0] + q[0]; best = (p[1] * q[0] + q[1] * p[0]) / short; }
    }
    return best - ground(x, z) > 1.5 ? best : NaN;
  };
  return (x, z) => {
    const here = cell(x, z), c = here >= 0 && under[here] ? here : beside.get(here);
    if (c === undefined) return NaN;
    // (worked out for every other meter: there are thousands of them where a town has many bridges)
    const i = (c % n) >> 1, j = Math.floor(c / n) >> 1, block = j * n + i;
    let y = known.get(block);
    if (y === undefined) known.set(block, (y = over(((c % n) + 0.5) / k - half, (Math.floor(c / n) + 0.5) / k - half)));
    return y - ground(x, z) > 1.5 ? y : NaN;
  };
}

/** How high the deck of a finished world's bridge lies there, of several one over the other the one nearest to `by`; NaN where there is none. */
export function deckAt(decks: { p: number[] }[] | undefined, x: number, z: number, by: number): number {
  let best = NaN;
  for (const { p } of decks ?? []) for (let i = 0; i + 7 < p.length; i += 4) {
    const dx = p[i + 4] - p[i], dz = p[i + 6] - p[i + 2], l = dx * dx + dz * dz;
    if (l < 1e-6) continue;
    const t = Math.min(1, Math.max(0, ((x - p[i]) * dx + (z - p[i + 2]) * dz) / l));
    // (a few steps beside it still belong to it: a photo's spot is never sure to the meter)
    if (Math.hypot(x - p[i] - dx * t, z - p[i + 2] - dz * t) > p[i + 3] + (p[i + 7] - p[i + 3]) * t + 2) continue;
    const y = p[i + 1] + (p[i + 5] - p[i + 1]) * t;
    if (!(Math.abs(y - by) >= Math.abs(best - by))) best = y;
  }
  return best;
}
