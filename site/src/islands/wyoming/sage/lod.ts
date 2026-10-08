// Level of detail by size on screen, in device pixels per metre at the bush (so a crown a metre across is that many
// pixels wide), from the camera's projection alone: the same rule under the island's perspective orbit and under
// the room's straight-down orthographic camera. It is per metre, not per crown, so that a small bush beside a large
// one is drawn with the same size of leaf.
import type * as THREE from 'three/webgpu';

/** at or above this many device pixels per metre a bush gets level 0, 1, 2, 3; below the last, level 4 */
export const LOD_PIXELS = [550, 200, 70, 28] as const;
export const LODS = 5;

/**
 * Device pixels per metre at a world point, for a viewport heightPx tall. With clip = P * V * p, a metre across the
 * view covers P[1][1] / clip.w of half the viewport's height: w is the view depth for a perspective camera and 1 for
 * an orthographic one, so nothing here asks which it is.
 */
export function pixelsPerMetre(camera: THREE.Camera, heightPx: number, x: number, y: number, z: number): number {
  const v = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
  const vx = v[0] * x + v[4] * y + v[8] * z + v[12], vy = v[1] * x + v[5] * y + v[9] * z + v[13], vz = v[2] * x + v[6] * y + v[10] * z + v[14];
  const w = p[3] * vx + p[7] * vy + p[11] * vz + p[15];
  return (0.5 * heightPx * p[5]) / Math.max(w, 1e-3);
}

/** the level for px device pixels per metre; prev (if given) is kept until px has moved 12% past a threshold */
export function pickLod(px: number, prev = -1): number {
  let l: number = LOD_PIXELS.length;
  for (let i = 0; i < LOD_PIXELS.length; i++) if (px >= LOD_PIXELS[i]) { l = i; break; }
  if (prev < 0 || prev === l) return l;
  const edge = LOD_PIXELS[Math.min(prev, l)];
  return Math.abs(px - edge) / edge < 0.12 ? prev : l;
}

/** whether a ball of radius r metres at a world point touches the view, with a margin in metres (for what casts shadows into it) */
export function inView(camera: THREE.Camera, x: number, y: number, z: number, r: number, margin = 0): boolean {
  const v = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
  const vx = v[0] * x + v[4] * y + v[8] * z + v[12], vy = v[1] * x + v[5] * y + v[9] * z + v[13], vz = v[2] * x + v[6] * y + v[10] * z + v[14];
  const w = p[3] * vx + p[7] * vy + p[11] * vz + p[15];
  const reach = r + margin;
  if (w < -reach) return false;
  const ww = Math.max(w, 1e-3);
  const cx = (p[0] * vx + p[4] * vy + p[8] * vz + p[12]) / ww, cy = (p[1] * vx + p[5] * vy + p[9] * vz + p[13]) / ww;
  const rx = (p[0] * reach) / ww, ry = (p[5] * reach) / ww;
  return Math.abs(cx) < 1 + rx && Math.abs(cy) < 1 + ry;
}
