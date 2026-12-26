// What a photo says of its own lens and tilt: a network (GeoCalib, Veicht et al. 2024, Apache 2.0) draws at every pixel which way is up in the picture and how far over
// or under the horizon it looks. Under the right lens both agree with one camera. So every lens is tried, with the tilt that suits it best, and the table of how badly
// each fits tells what the lens can be: sharply for a street, hardly at all for a wall seen straight on. On 93 photos with known lenses it was right to 3.5 percent in the middle
// for the sharpest quarter and to 22 percent for the dullest; under the right lens the pitch came out to 0.9 degrees and the roll to 0.3.

const RAD = Math.PI / 180, SOFT = 0.05;
/** The network's answer on its own grid: up as x and y, the angle over the horizon in radians, and how sure it is of each. */
export interface Fields { w: number; h: number; up: Float32Array; upSure: Float32Array; over: Float32Array; overSure: Float32Array }
/** For lenses from short to long, in pixels of the photo: the tilt that goes with each, in degrees, and what choosing it costs (0 for the best, 1 for one that cannot be). */
export interface Lensed { f: number[]; pitch: number[]; roll: number[]; cost: number[] }

export function lensed(a: Fields, w: number, h: number): Lensed {
  const every = 8, X: number[] = [], Y: number[] = [], ux: number[] = [], uy: number[] = [], up: number[] = [], over: number[] = [], at: number[] = [], n = a.w * a.h;
  for (let y = every >> 1; y < a.h; y += every) for (let x = every >> 1; x < a.w; x += every) { const i = y * a.w + x; X.push((x + 0.5) / a.w * w - w / 2); Y.push((y + 0.5) / a.h * h - h / 2); ux.push(a.up[i]); uy.push(a.up[i + n]); up.push(Math.sqrt(a.upSure[i])); over.push(a.over[i]); at.push(Math.sqrt(a.overSure[i])); }
  const m = X.length, all = up.reduce((s, v) => s + v * v, 0) || 1, r = [0, 1, 2].map(() => new Float64Array(3 * m)), sx = a.w / w, sy = a.h / h;
  const misses = (f: number, pitch: number, roll: number, out: Float64Array) => { // (the picture is stretched a little for the network, and up with it)
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), gx = -sr * cp, gy = -cr * cp, gz = sp;
    for (let i = 0; i < m; i++) {
      const x = X[i] / f, y = Y[i] / f, p = (gx - x * gz) * sx, q = (gy - y * gz) * sy, l = Math.hypot(p, q) + 1e-9;
      out[i] = (p / l - ux[i]) * up[i]; out[i + m] = (q / l - uy[i]) * up[i]; out[i + 2 * m] = (Math.asin(Math.max(-1, Math.min(1, (x * gx + y * gy + gz) / Math.sqrt(x * x + y * y + 1)))) - over[i]) * at[i];
    }
  };
  const sum = (v: Float64Array) => { let s = 0; for (const q of v) s += Math.sqrt(1 + (q / SOFT) ** 2) - 1; return (2 * SOFT * SOFT * s) / all; };
  const out: Lensed = { f: [], pitch: [], roll: [], cost: [] }, long = Math.max(w, h), D = 1e-3; let last = [0, 0];
  for (let k = 0; k < 44; k++) {
    const f = long * 0.28 * Math.exp(k * 0.075); let best = Infinity, tilt = [0, 0];
    for (const from of [[0, 0], last]) {
      let [p, q] = from;
      for (let t = 0; t < 7; t++) {
        misses(f, p, q, r[0]); misses(f, p + D, q, r[1]); misses(f, p, q + D, r[2]); let aa = 1e-9, ab = 0, bb = 1e-9, ac = 0, bc = 0;
        for (let i = 0; i < 3 * m; i++) { const c = r[0][i], u = (r[1][i] - c) / D, v = (r[2][i] - c) / D, g = 1 / Math.sqrt(1 + (c / SOFT) ** 2); aa += g * u * u; ab += g * u * v; bb += g * v * v; ac += g * u * c; bc += g * v * c; }
        const d = aa * bb - ab * ab; if (!(Math.abs(d) > 1e-12)) break; p -= Math.max(-0.5, Math.min(0.5, (bb * ac - ab * bc) / d)); q -= Math.max(-0.5, Math.min(0.5, (aa * bc - ab * ac) / d));
      }
      misses(f, p, q, r[0]); const s = sum(r[0]); if (s < best) { best = s; tilt = [p, q]; }
    }
    last = tilt; out.f.push(f); out.pitch.push(tilt[0] / RAD); out.roll.push(tilt[1] / RAD); out.cost.push(best);
  }
  const low = Math.min(...out.cost); out.cost = out.cost.map((c) => 1 - Math.exp(-(c - low) / 3e-4)); return out;
}
/** The table read at any lens: pitch, roll, cost. */
export function at(l: Lensed, f: number): [pitch: number, roll: number, cost: number] {
  const x = Math.max(0, Math.min(l.f.length - 1.001, Math.log(f / l.f[0]) / Math.log(l.f[1] / l.f[0]))), i = Math.floor(x), t = x - i, g = (a: number[]) => a[i] * (1 - t) + a[i + 1] * t;
  return [g(l.pitch), g(l.roll), g(l.cost)];
}
/** The lenses worth trying, likeliest first. */
export function likely(l: Lensed, most: number): number[] {
  const order = l.f.map((_, i) => i).filter((i) => l.cost[i] < 0.45).sort((a, b) => l.cost[a] - l.cost[b]), out: number[] = [];
  for (const i of order) { if (out.length >= most) break; if (!out.some((f) => Math.abs(Math.log(f / l.f[i])) < 0.2)) out.push(l.f[i]); }
  return out;
}
