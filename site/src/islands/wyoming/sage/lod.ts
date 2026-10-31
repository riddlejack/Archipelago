// Level of detail, and the triangle budget.
//
// A plant's blades are in an order whose every prefix is the whole plant thinned evenly (grow.ts). A plant on screen
// keeps the first n of them and draws each larger by sqrt(all / n), so its cover, outline, mean colour and dark
// inside hold while n runs from everything down to a dozen: there are no models to swap and nothing to pop.
//
// n follows the plant's size on screen: device pixels per metre at its foot, from the camera's projection alone, so
// the same rule holds under a perspective orbit and under a straight-down orthographic camera. At FULL pixels per
// metre or more a plant keeps all its blades; below that the count falls with the square of the scale (a blade
// keeps its size in pixels). If a view would still ask for more triangles than the budget, one factor g < 1 is
// found for the whole view, which is FULL raised by 1 / sqrt(g): the plants that stand larger than that keep every
// blade, the rest are thinned to the one blade size in pixels. So the thinning is taken from the middle and far
// distance, never from the bush under the horse, and the budget holds by construction, in any view.
//
// A draw can only issue one blade count for all its instances, so the counts are rounded up to tiers a factor
// sqrt(2) apart (each tier one draw); the blades between a plant's n and its tier are collapsed in the vertex shader.
//
// A view low in the stand asks for far more than any budget (the bend's first view: 7.6 million blades at g = 1, the
// 68 shrubs within 14 m alone 1.2 million), so g is about 0.02 there and a kept blade is drawn some 20 times larger.
// Drawn as a leaf that is a shard; from 2.2 times larger it turns into a spray instead, a card facing the eye, rounded
// and cut into small leaves (materials.ts BLOB0), so thinning reads as coarser foliage, never as blown-up leaves.

/** device pixels per metre at which a plant keeps every blade it has (a sage leaf is then about three pixels wide) */
export const FULL = 300;
/** below this many device pixels per metre a shrub is not drawn (a metre of crown is then under 40 pixels), and below GRASS_CUT a tuft of grass */
export const SHRUB_CUT = 40;
export const GRASS_CUT = 80;
/** the fewest blades a drawn plant keeps */
export const FEWEST = 10;

/**
 * A tuft of grass is not thinned under GRASS_WHOLE of its blades (Jack, October 29: grass drew only in a ring close around the viewer). Thinned as a shrub is, a tuft 15 m out kept a tenth of its blades,
 * each a little wider: a few pale sticks that read as no grass at all, so the tufts seemed to stop a few metres from
 * the eye. Under that share whole tufts are left out instead, each by its own fixed draw (grassDraw) against the
 * share it would have kept, so the meadow thins by its number of tufts with distance and the blades drawn are the
 * same as before, on average, for the same budget. A tuft whose draw is near the share grows in from GRASS_SINK of
 * its size as the eye comes toward it, so none pops.
 */
export const GRASS_WHOLE = 0.4;
export const GRASS_SINK = 0.25;
/** a tuft's own number in 0..1 from its place (east, north): its draw for GRASS_WHOLE */
export function grassDraw(e: number, n: number): number {
  const v = Math.sin(e * 91.7311 + n * 37.1729) * 43758.5453;
  return v - Math.floor(v);
}
/**
 * The blades a tuft of `all` keeps where the view's level would keep `want`, 0 where it is left out (`whole`: the
 * share it is not thinned under, GRASS_WHOLE; 0 thins it as a shrub, as before October 29); and in `grown` how far
 * it has grown in (0..1).
 */
export function grassKept(want: number, all: number, draw: number, whole: number, grown?: { v: number }, cap = Infinity): number {
  const least = Math.min(all, Math.max(FEWEST, all * whole));
  const w = Math.min(all, want);
  if (w >= least) { if (grown) grown.v = 1; return Math.min(w, cap); }
  const share = w / least;
  if (draw >= share) return 0;
  if (grown) grown.v = Math.min(1, (share - draw) / (0.3 * share));
  return Math.min(least, cap);
}

/**
 * FAR GRASS (October 30). The leaf material draws a blade of grass no narrower on screen than GRASS_MIN_PX and shows
 * fewer of a tuft's blades where it widens them (materials.ts), so of a tuft at `sc` device px to a metre of its own
 * frame it shows about all * GRASS_W * sc / GRASS_MIN_PX (GRASS_W: a blade record's mean width, metres). A tuft keeps
 * no more than that, with GRASS_SPARE over (each blade is shown by its own number against the share): a tuft 30 m out
 * keeps about a third of its blades where it had kept 0.4 of them and shown none. Never more than grassKept gives.
 */
export const GRASS_W = 0.0016, GRASS_MIN_PX = 1, GRASS_SPARE = 1.3;
export function grassCap(all: number, sc: number, minPx = GRASS_MIN_PX): number {
  return Math.min(all, Math.max(FEWEST, Math.ceil(all * Math.min(1, (GRASS_W * sc) / minPx) * GRASS_SPARE)));
}

/** the blade counts a draw may issue, ascending, each sqrt(2) times the last, ending at `most` */
export function tierSizes(least: number, most: number): number[] {
  const out: number[] = [];
  for (let n = least; n < most * 0.99; n *= Math.SQRT2) out.push(Math.round(n));
  out.push(most);
  return out;
}

/** the first tier that holds n */
export function tierOf(sizes: number[], n: number): number {
  let lo = 0, hi = sizes.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sizes[mid] >= n) hi = mid; else lo = mid + 1; }
  return lo;
}

/**
 * The factor g (0..1) on every plant's blade count that brings the view within `budget` triangles.
 * want[i] is plant i's count at g = 1 before its own cap, all[i] its whole blade count; count is how many are listed.
 */
export function solve(want: Float32Array, all: Float32Array, count: number, sizes: number[], budget: number): number {
  const total = (g: number): number => {
    let t = 0;
    for (let i = 0; i < count; i++) t += sizes[tierOf(sizes, Math.max(FEWEST, Math.min(all[i], want[i] * g)))];
    return t;
  };
  if (total(1) <= budget) return 1;
  let lo = 1e-4, hi = 1;
  for (let k = 0; k < 14; k++) { const mid = Math.sqrt(lo * hi); if (total(mid) <= budget) lo = mid; else hi = mid; }
  return lo;
}

/** the narrowest a leaf is drawn, device pixels: under it a card is cut into fewer leaves, each this wide (materials.ts) */
export const FINE_PX = 1.6;
/**
 * A thinned plant draws each kept blade larger by sqrt(all / kept) (the leaf material then cuts an enlarged leaf into
 * leaves and pays for the cutting itself). `scale`: device pixels to a metre of the plant's own frame.
 * The instance's one number for both: 64 * the enlargement + 8192 * (the narrowest leaf in quarter-millimetres).
 */
export function packLod(all: number, kept: number, scale: number): number {
  const grow = Math.min(126, Math.sqrt(all / (kept * 0.925)));
  return Math.round(grow * 64) + 8192 * Math.min(1000, Math.round(FINE_PX / (Math.max(scale, 1) * 0.00025)));
}
