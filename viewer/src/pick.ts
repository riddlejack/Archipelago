// One read where a blend would take many.
//
// Rock is laid on from three sides and at two sizes, ground from two sides and of two kinds. Reading them all and blending is six
// or eight pairs of pictures a pixel, most of them with next to no weight. The picture is built up over frames anyway (temporal.ts),
// so here each pixel throws dice every frame, takes one side, one size and one kind by their weights, and the mean of what the
// frames saw is the blend. Finer grain up close then costs what the coarse grain cost.
//
// Where one weight is nearly all, as on most of a wall, the dice change nothing and there is no noise to average.
// The slopes for a read must come from the point (dFdx, dFdy) before the choice: neighbouring pixels choose differently.
//
// Off (`?temporal=off`, where nothing averages, or `?pick=off`): the whole blend. A material asks `chance.on` as it is built.
import { screenCoordinate, uniform } from 'three/tsl';
import { float, fract, vec2 } from './nodes';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

export const chance = {
  on: false,
  /** the frame's number, 0 to 1023: another throw each frame */
  turn: uniform(0) as unknown as { value: number },
};

/** The nth throw of this pixel in this frame, 0 to 1. Even over any few neighbours (Jimenez 2014) and over any few frames:
 *  each n has its own step a frame, 0.57 to 0.655 (whole multiples of one golden step nearly stand still for some n, 6 and 10 the first). */
export function dice(n: number): N {
  const at = (screenCoordinate as N).xy.floor().add(vec2(31 * n, 71 * n));
  return fract(fract(at.dot(vec2(0.06711056, 0.00583715))).mul(52.9829189).add(float(chance.turn as N).mul(0.57 + 0.085 * ((n * 0.754877666) % 1)))).toVar();
}
