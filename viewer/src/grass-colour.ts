// What colour grass is where the satellite saw some of it, some earth and some of last year's straw: for the tufts about the eye (plant-tuft.ts)
// and for the ground too far off to have any (terrain.ts), so that a plain is one plain from the feet to the horizon.
import { clamp, float, max, min, mix, oneMinus, smoothstep, vec3 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type C3 = [number, number, number];

/** Leaves alive, and withered: what the satellite sees of dry grass is some of both. */
export const GREEN: C3 = [0.085, 0.125, 0.038], STRAW: C3 = [0.36, 0.27, 0.14];
/** the same where leaves are felted or waxed against the drought */
export const GREY: C3 = [0.112, 0.126, 0.066];
/** How much of its own green the grass on a kind of ground (surface.py's number) has, where the builder does not say; on any other `REST` */
export const OWN: Readonly<Record<number, number>> = { 0: 0.5, 2: 0.6, 5: 0.6, 6: 0.5, 7: 0.6, 10: 0.25, 13: 0.55, 16: 0.12 }, REST = 0.12;

/** How much of the grass is dead where the ground is seen to be of this colour, and its live leaves are `leaf`. */
export const withered = (c: N, leaf: N): N => { const q = c.r.div(max(c.g, 1e-3)); return clamp(q.mul(leaf.g).sub(leaf.r).div(max(float(STRAW[0]).sub(leaf.r).sub(q.mul(float(STRAW[1]).sub(leaf.g))), 0.02)), 0.02, 0.96); };

/**
 * Ground seen from above as `seen`, with its grass standing on it as one sees it from the side. `kind`: how tall the grass is there, how full,
 * its own green, how much of it is dead at the least; `grey`: how grey its green is; `down`: how steeply the eye looks down on it (0 to 1).
 */
export function clothed(seen: N, kind: N, grey: N, down: N): N {
  const lum = seen.dot(vec3(0.3, 0.6, 0.1)).toVar(), base = max(mix(seen, vec3(0.65, 1.02, 0.31).mul(min(lum, 0.12)), kind.z), vec3(0.004)).toVar();
  const alive = mix(vec3(...GREEN), vec3(...GREY), grey.mul(1.2).min(1)).toVar(), dry = max(withered(base, alive), kind.w).toVar();
  const ratio = vec3(...STRAW).div(alive).toVar(), leaf = base.div(mix(vec3(1), ratio, dry)).toVar();
  // (as the tufts have it: part of the red seen from above was the earth's, and withered grass is straw wherever it grows)
  const sward = mix(leaf, mix(leaf.mul(ratio), vec3(...STRAW).mul(0.8), dry.mul(0.6)), dry);
  // the taller it is and the flatter one looks, the less earth shows between
  const bare = oneMinus(kind.y.min(0.98)).toVar(), all = oneMinus(bare.pow(kind.x.mul(2.2).div(max(down, 0.06)).add(1).min(12))).toVar();
  // (on ground much redder than any straw there is no taking the one for the other: what stood there was seen from above already, and only what a flatter look adds is laid over it)
  const above = bare.pow(kind.x.mul(2.2).add(1)).toVar(), full = mix(all, all.sub(oneMinus(above)).div(max(above, 0.02)).clamp(0, 1), smoothstep(1.45, 1.8, seen.r.div(max(seen.g, 1e-3))));
  // (and the flatter, the more it is the sunlit tips of the blades that one sees, and not the shade between them)
  const tips = mix(smoothstep(0.12, 0.5, kind.x).mul(0.5).add(1.55), float(1), smoothstep(0, 0.7, down));
  return mix(seen, sward.mul(tips), full.mul(smoothstep(0.02, 0.12, kind.x)).mul(smoothstep(0.30, 0.21, lum)));
}
