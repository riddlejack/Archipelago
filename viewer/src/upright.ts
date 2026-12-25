import type { Pose } from './load';

/**
 * A look up at a tower the way it is photographed: the camera stays nearly level and its lens rises, so that houses at the sides stand upright instead of
 * leaning in over the street. The picture reaches as far up and down as before.
 */
export function upright(p: Pose): Pose {
  if (p.pitch <= 5 || p.pitch + p.vfov / 2 > 78) return p;
  const R = Math.PI / 180, pitch = 5 + (p.pitch - 5) * 0.2, off = p.pitch - pitch;
  const top = Math.tan((off + p.vfov / 2) * R), foot = Math.tan((off - p.vfov / 2) * R), tall = top - foot;
  return { ...p, pitch, vfov: (2 * Math.atan(tall / 2)) / R, slide: [0, -(top + foot) / 2 / tall] };
}
