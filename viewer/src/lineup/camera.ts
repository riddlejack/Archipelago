// A camera in the world: turning, seeing, and the matrix the graphics card wants. The same sums as photocopy/camera.py.
/** East, up, south, then degrees: yaw clockwise from north, pitch up, roll; and the lens in pixels of the picture it is used with. */
export type View = [x: number, y: number, z: number, yaw: number, pitch: number, roll: number, f: number];
const RAD = Math.PI / 180;
/** Rows of world axes, columns the camera's right, up and back. */
export function rotation(yaw: number, pitch: number, roll: number): number[] {
  const a = -yaw * RAD, b = pitch * RAD, c = -roll * RAD, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [ca * cc + sa * sb * sc, -ca * sc + sa * sb * cc, sa * cb, cb * sc, cb * cc, -sb, -sa * cc + ca * sb * sc, sa * sc + ca * sb * cc, ca * cb];
}
/** What takes world meters to the card's own space; `sides` are left, right, bottom, top at a distance of 1. Row after row, for transpose = true. */
export function matrix(x: number, y: number, z: number, r: number[], sides: [number, number, number, number], near = 0.6, far = 40000): Float32Array {
  const [l, rt, b, t] = sides, p = [2 / (rt - l), 0, (rt + l) / (rt - l), 0, 0, 2 / (t - b), (t + b) / (t - b), 0, 0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near), 0, 0, -1, 0];
  const v = [r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, 0, 0, 0, 1];
  for (let i = 0; i < 3; i++) v[i * 4 + 3] = -(v[i * 4] * x + v[i * 4 + 1] * y + v[i * 4 + 2] * z);
  const m = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += p[i * 4 + k] * v[k * 4 + j]; m[i * 4 + j] = s; }
  return m;
}
export const vfov = (h: number, f: number): number => (2 * Math.atan(h / 2 / f)) / RAD;
export const lens = (h: number, v: number): number => h / 2 / Math.tan((v * RAD) / 2);
