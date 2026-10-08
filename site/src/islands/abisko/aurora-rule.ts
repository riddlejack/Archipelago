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

export interface SkyRule {
  /** 1 for a camera on or near the slab, 0 for the orbit's */
  inside: N;
  /** metres past the slab's centre at which the line of sight along the unit vector `dir` comes down to the height y */
  beyond(dir: V3, y?: number): N;
  /** 0 to 1: how much of the sky shows along `dir`, for this camera */
  seen(dir: V3): N;
}

/** The rule as nodes for one material (either stage). `scale` is the slab's width over 60 m. */
export function skyRule(scale: number): SkyRule {
  const flat = length(cameraPosition.xz).max(1e-3);
  const toward = cameraPosition.xz.div(flat).negate();
  const inside = smoothstep(INSIDE_M[0] * scale, INSIDE_M[1] * scale, length(cameraPosition)).oneMinus();
  const beyond = (dir: V3, y = 0): N =>
    dot(dir.xz, toward).mul(cameraPosition.y.sub(y).max(0.01)).div(dir.y.negate().max(1e-5)).sub(flat);
  const seen = (dir: V3): N => {
    const onIce = smoothstep(BEYOND_M[0] * scale, BEYOND_M[1] * scale, beyond(dir));
    const overRim = smoothstep(OVER_RIM_M[0] * scale, OVER_RIM_M[1] * scale, beyond(dir, RIM_TOP_M * scale));
    return mix(max(min(onIce, overRim), step(0, dir.y)), float(1), inside);
  };
  return { inside, beyond, seen };
}
