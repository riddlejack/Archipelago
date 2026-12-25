// THE PHOTO'S CAMERA, and how the photo lies in the window: the same few numbers serve the paper model, the hand that lines it up and the copy itself.
import type { Pose } from '../../../viewer/src/load';

const D = Math.PI / 180;
/** Where the camera stood, in meters round the spot (x east, y up, z south), how it looked, in degrees, and how much of the height of the WHOLE photo it takes in. */
export interface Camera { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; vfov: number }
/** The photo as it lies in the window, in the page's pixels. */
export interface Rect { x: number; y: number; w: number; h: number }

/** The three ways of a camera, as rows: to the right, up, and ahead. (The order of turns is the viewer's: photo.ts, `aim`.) */
export function axes(c: { yaw: number; pitch: number; roll: number }): Float64Array {
  const a = c.yaw * D, b = c.pitch * D, r = c.roll * D, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), sr = Math.sin(r), cr = Math.cos(r);
  // before it rolls: right, up and ahead
  const R = [ca, 0, sa], U = [-sa * sb, cb, ca * sb], F = [sa * cb, sb, -ca * cb];
  return Float64Array.from([R[0] * cr - U[0] * sr, R[1] * cr - U[1] * sr, R[2] * cr - U[2] * sr, R[0] * sr + U[0] * cr, R[1] * sr + U[1] * cr, R[2] * sr + U[2] * cr, ...F]);
}
/** Pixels from the middle of the photo that something one meter to the side and one meter ahead is off it. */
export const focal = (vfov: number, h: number): number => h / 2 / Math.tan((vfov * D) / 2);
export const angle = (f: number, h: number): number => (2 * Math.atan(h / 2 / f)) / D;

/** Where a spot in the world falls in the window; the third number is how far ahead it lies. */
export function seen(c: Camera, r: Rect, p: ArrayLike<number>, A = axes(c)): [number, number, number] {
  const x = p[0] - c.x, y = p[1] - c.y, z = p[2] - c.z, w = A[6] * x + A[7] * y + A[8] * z, f = focal(c.vfov, r.h) / w;
  return [r.x + r.w / 2 + (A[0] * x + A[1] * y + A[2] * z) * f, r.y + r.h / 2 - (A[3] * x + A[4] * y + A[5] * z) * f, w];
}
/** The way of the line of sight through a pixel of the window, one meter long. */
export function way(c: Camera, r: Rect, px: number, py: number, A = axes(c)): [number, number, number] {
  const f = focal(c.vfov, r.h), u = (px - r.x - r.w / 2) / f, v = -(py - r.y - r.h / 2) / f, d = [0, 1, 2].map((k) => A[6 + k] + u * A[k] + v * A[3 + k]), l = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
}

/** What the viewer's own camera needs to show the copy exactly behind the photo, in a window of this size. */
export function posed(c: Camera, r: Rect, w: number, h: number): Pose {
  return { position: [c.x, c.y, c.z], yaw: ((c.yaw % 360) + 360) % 360, pitch: c.pitch, roll: c.roll, vfov: angle(focal(c.vfov, r.h), h), slide: [(w / 2 - r.x - r.w / 2) / h, (h / 2 - r.y - r.h / 2) / h] };
}

/** Where the photo lies: as large as it can be with some of the world to be seen round it, and clear of the words below. */
export function laid(aspect: number, w: number, h: number, foot: number): Rect {
  const small = Math.min(w, h) < 600, top = small ? 12 : Math.max(20, h * 0.045), side = small ? 0 : Math.max(24, w * 0.07), W = w - 2 * side, H = h - top - foot, k = Math.min(W, H * aspect);
  return { x: (w - k) / 2, y: top + (H - k / aspect) / 2, w: k, h: k / aspect };
}
