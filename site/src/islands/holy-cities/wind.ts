// The Holy Cities island's wind, as far as two things share it: the clock and the clicks' gusts, read by the fronds
// (fronds.ts) and by the paving (materials.ts), so that a click is seen on the stones at once and at the fronds when
// its front reaches them.
import { Vector4, type Node } from 'three/webgpu';
import { dot, mx_noise_float, positionWorld, smoothstep, uniform, vec2 } from 'three/tsl';

/** Island time, seconds. */
export const windTime = uniform(0);
/** The last three clicks: world x, world z, the island time each began, its strength (0 when unused). */
export const windClicks = [0, 1, 2].map(() => uniform(new Vector4(0, 0, -1e4, 0)));
/** A click's front: metres a second (a squall's front, so that it reaches the hemicycles, 80 to 97 m from the
 *  obelisk, in under four seconds), the seconds in which its strength falls to 1/e, and the turn at a frond's tip
 *  (radians) where it passes at full strength. Estimated, all three. */
export const FRONT = { speed: 26, life: 6, push: 0.8 } as const;

/** How the gusts lie across the square: a crest about every 9 m down the wind, about 30 m long across it (fronds.ts
 *  bends its fronds by the same field). Estimated. */
export const GUSTS = { along: 9, across: 30 } as const;

/** The gusts where a surface stands, 0 (the hour's mean wind) to 1 (its strongest gust): a field of noise carried
 *  downwind at 0.8 of the gust's speed. `down` is the unit vector the wind blows toward in world x, z; `gust` m/s.
 *  The same field as the fronds', so the stones show a gust as it reaches them. */
export function gustsHere(down: [number, number], gust: number): Node<'float'> {
  const here = vec2(positionWorld.x, positionWorld.z);
  const carried = dot(here, vec2(down[0], down[1])).sub(windTime.mul(gust * 0.8)).div(GUSTS.along);
  const lull = mx_noise_float(vec2(carried, dot(here, vec2(-down[1], down[0])).div(GUSTS.across).add(windTime.mul(0.04))));
  return smoothstep(-0.1, 0.55, lull);
}

