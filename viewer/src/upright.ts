import type { Pose } from './load';

/**
 * A look up at a tower the way it is photographed: the camera stays nearly level and its lens rises, so that houses at the sides stand upright instead of
 * leaning in over the street. The picture reaches as far up and down as before. From
 * right under a tower the lens rises as far as it may (66 degrees off its axis: beyond that the top is drawn out like rubber) and the camera looks up for the rest.
 */
export function upright(p: Pose): Pose {
  const R = Math.PI / 180, off = Math.min((p.pitch - 5) * 0.8, 66 - p.vfov / 2), pitch = p.pitch - off;
  if (off <= 0) return p;
  const top = Math.tan((off + p.vfov / 2) * R), foot = Math.tan((off - p.vfov / 2) * R), tall = top - foot;
  return { ...p, pitch, vfov: (2 * Math.atan(tall / 2)) / R, slide: [0, -(top + foot) / 2 / tall] };
}
