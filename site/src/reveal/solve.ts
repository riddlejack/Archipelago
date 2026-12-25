// LINING UP BY HAND: each corner of the drawing that somebody has pulled to its place in the photo is held there, and the camera is the one that holds them all while
// it departs as little as it can from what was known of it. The first corner turns it; the second sets the tilt and the lens; the third begins to move it about.
import { axes, focal, angle, type Camera, type Rect } from './view';

/** A spot of the world, and where in the photo it is: from the middle, in heights of the photo, to the right and down. */
export interface Pin { p: [number, number, number]; u: number; v: number }
/** How far off each of these may be, one time in three: meters, degrees, and shares of the lens. */
export interface Trust { ground: number; height: number; yaw: number; pitch: number; roll: number; lens: number }

/** One over so much of the photo's height is how well somebody hits a corner. */
const HAND = 1 / 350;

export function solve(start: Camera, first: Camera, pins: Pin[], t: Trust, ground: (x: number, z: number) => number): Camera {
  const r: Rect = { x: -0.5, y: -0.5, w: 1, h: 1 }, high = first.y - ground(first.x, first.z), f0 = Math.log(focal(first.vfov, 1));
  const make = (q: Float64Array): Camera => { const x = first.x + q[0] * t.ground, z = first.z + q[1] * t.ground; return { x, z, y: ground(x, z) + high + q[2] * t.height, yaw: first.yaw + q[3] * t.yaw, pitch: Math.max(-89, Math.min(89, first.pitch + q[4] * t.pitch)), roll: first.roll + q[5] * t.roll, vfov: angle(Math.exp(f0 + q[6] * t.lens), 1) }; };
  const round = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
  let q = Float64Array.from([(start.x - first.x) / t.ground, (start.z - first.z) / t.ground, (start.y - ground(start.x, start.z) - high) / t.height, round(start.yaw - first.yaw) / t.yaw, (start.pitch - first.pitch) / t.pitch, (start.roll - first.roll) / t.roll, (Math.log(focal(start.vfov, 1)) - f0) / t.lens]);
  const N = q.length, M = pins.length * 2 + N;
  const miss = (a: Float64Array): Float64Array => {
    const c = make(a), A = axes(c), f = focal(c.vfov, r.h), out = new Float64Array(M);
    pins.forEach(({ p, u, v }, i) => {
      const x = p[0] - c.x, y = p[1] - c.y, z = p[2] - c.z, w = A[6] * x + A[7] * y + A[8] * z;
      // (what lies behind is pushed round to the front)
      const k = f / Math.max(w, 0.05 * Math.hypot(x, y, z));
      out[2 * i] = ((A[0] * x + A[1] * y + A[2] * z) * k - u) / HAND; out[2 * i + 1] = (-(A[3] * x + A[4] * y + A[5] * z) * k - v) / HAND;
    });
    for (let i = 0; i < N; i++) out[2 * pins.length + i] = a[i];
    return out;
  };
  const sum = (e: Float64Array): number => e.reduce((s, v) => s + v * v, 0);
  let e = miss(q), cost = sum(e), damp = 1e-3;
  for (let turn = 0; turn < 40; turn++) {
    const J: Float64Array[] = [];
    for (let i = 0; i < N; i++) { const b = q.slice(), d = 1e-4; b[i] += d; const m = miss(b); J.push(m.map((v, k) => (v - e[k]) / d)); }
    const H = J.map((a) => J.map((b) => { let s = 0; for (let k = 0; k < M; k++) s += a[k] * b[k]; return s; })), g = J.map((a) => { let s = 0; for (let k = 0; k < M; k++) s += a[k] * e[k]; return s; });
    let better = false;
    for (let tries = 0; tries < 8 && !better; tries++) {
      const step = cholesky(H.map((row, i) => row.map((v, j) => (i === j ? v * (1 + damp) + 1e-9 : v))), g), b = q.map((v, i) => v - step[i]), m = miss(b), c = sum(m);
      if (c < cost) { better = true; const gain = cost - c; q = b; e = m; cost = c; damp = Math.max(1e-7, damp * 0.3); if (gain < 1e-6 * (1 + c)) return make(q); } else damp *= 8;
    }
    if (!better) break;
  }
  return make(q);
}

/** H x = g, for an H that is the same both ways. */
function cholesky(H: number[][], g: number[]): number[] {
  const n = g.length, L = H.map((r) => r.slice()), x = g.slice();
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = L[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j]; }
  for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= L[i][k] * x[k]; x[i] /= L[i][i]; }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= L[k][i] * x[k]; x[i] /= L[i][i]; }
  return x;
}
