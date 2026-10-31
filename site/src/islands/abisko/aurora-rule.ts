// Where the island's sky may be seen from. One rule, used by the curtains (which of them are lit), by the frame's
// one layer of their light (aurora-compose.ts, where it is the last word) and by the stars.
//
// From outside the slab the sky is only above the line of the island's far rim. A line of sight that rises is
// sky. One that goes down is sky only if it comes down to the lake's ice (y = 0) well beyond the slab's far
// side: measured along the level line from the camera through the slab's centre, nothing nearer than
// BEYOND_M[0] past the centre, everything from BEYOND_M[1], whatever its offset to the side. The same is asked
// of it at the height of the highest ground (RIM_TOP_M), so the line stands clear of the snow's own rim from a
// low camera as it does from a high one. Lines of equal distance are level across the window, so nothing of the
// sky ever lies in front of the slab, beside it at its own level, over a cut face or the plinth, or below.
//
// For a camera on or near the slab (the view from the pine) the whole sky stays; the two are blended as the
// camera's distance from the slab's centre passes INSIDE_M.
import { cameraPosition, dot, float, length, max, min, mix, smoothstep, step } from 'three/tsl';
import type { F as N, V3 } from './tsl-types';

/** metres past the slab's centre, for a slab 60 m wide: where a line of sight may come down to the ice */
export const BEYOND_M = [55, 85] as const;
/** the highest ground of either cut, metres over the ice, and where a line of sight may come down to that height */
export const RIM_TOP_M = 4.5;
export const OVER_RIM_M = [44, 74] as const;
/** the camera is on or near the slab inside the first distance from its centre, outside by the second */
export const INSIDE_M = [45, 75] as const;
/**
 * A grown cut (SkyFrame): a camera can stand over the slab far higher than the curtains' feet, and the whole sky
 * would then hang curtains below the horizon, in the void beside the island. Between these heights over the ice
 * the whole sky gives way to the sky over the horizon (the orbit's rule, which it is the rest of the way down),
 * and the horizon is soft over these sines of elevation (about -1 to 3 degrees), as the stars' is.
 */
export const HIGH_M = [40, 150] as const;
const HORIZON = [-0.02, 0.05] as const;

/**
 * A grown cut's sky (GROWTH.md C.6): the curtains, the stars and the key light are the inset's (the cut they were
 * set for), scaled by `k` about where he stood for the cover and set down on the larger slab there, so the cover's
 * sky keeps its angles; the rule is the larger slab's, about its own centre. A point of the inset's frame `p` lies at
 * `p * k + t` in the world.
 */
export interface SkyFrame {
  /** the larger slab's width over 60 m: the rule's scale */
  slab: number;
  /** the highest ground over the ice, metres: the inset's, not scaled with the slab */
  rimTop: number;
  k: number;
  t: [number, number, number];
}

export interface SkyRule {
  /** 1 for a camera on or near the slab, 0 for the orbit's */
  inside: N;
  /** 1 where the whole sky shows, however a line of sight falls: `inside`, and on a grown cut only near the ice */
  open: N;
  /** 0 to 1: how far the unit vector `dir` rises (a step at the horizon; a grown cut's is soft) */
  rising(dir: V3): N;
  /** metres past the slab's centre at which the line of sight along the unit vector `dir` comes down to the height y */
  beyond(dir: V3, y?: number): N;
  /** 0 to 1: how much of the sky shows along `dir`, for this camera */
  seen(dir: V3): N;
  /** the height of the rim the rule asks a line of sight to clear, metres */
  rimTop: number;
}

/** The rule as nodes for one material (either stage). `scale` is the slab's width over 60 m; `rimTop` the highest
 *  ground (a grown cut's is the inset's, not scaled with the slab); `grown`, a grown cut's (HIGH_M). */
export function skyRule(scale: number, rimTop = RIM_TOP_M * scale, grown = false): SkyRule {
  const flat = length(cameraPosition.xz).max(1e-3);
  const toward = cameraPosition.xz.div(flat).negate();
  const inside = smoothstep(INSIDE_M[0] * scale, INSIDE_M[1] * scale, length(cameraPosition)).oneMinus();
  const open = grown ? inside.mul(smoothstep(HIGH_M[0], HIGH_M[1], cameraPosition.y).oneMinus()) : inside;
  const rising = (dir: V3): N => (grown ? smoothstep(HORIZON[0], HORIZON[1], dir.y) : step(0, dir.y));
  const beyond = (dir: V3, y = 0): N =>
    dot(dir.xz, toward).mul(cameraPosition.y.sub(y).max(0.01)).div(dir.y.negate().max(1e-5)).sub(flat);
  const seen = (dir: V3): N => {
    const onIce = smoothstep(BEYOND_M[0] * scale, BEYOND_M[1] * scale, beyond(dir));
    const overRim = smoothstep(OVER_RIM_M[0] * scale, OVER_RIM_M[1] * scale, beyond(dir, rimTop));
    return mix(max(min(onIce, overRim), rising(dir)), float(1), open);
  };
  return { inside, open, rising, beyond, seen, rimTop };
}
