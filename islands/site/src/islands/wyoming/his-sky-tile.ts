// Wyoming island, his sky's high layer (his-sky.ts, E19): the tile's fields, with no imports, so the worker
// (his-sky.worker.ts) and the page share it. R altocumulus puffs (a wrapped Worley field, three octaves), G fine fluff
// (value noise), B the patches' cover (low value noise), A streaks (noise stretched along u); every channel repeats.
const hh = (i: number, j: number, s: number): number => {
  let x = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
};
const vnoise = (u: number, v: number, fu: number, fv: number, s: number): number => {
  const x = u * fu, y = v * fv;
  const i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const ax = fx * fx * (3 - 2 * fx), ay = fy * fy * (3 - 2 * fy);
  const i0 = ((i % fu) + fu) % fu, j0 = ((j % fv) + fv) % fv, i1 = (i0 + 1) % fu, j1 = (j0 + 1) % fv;
  const a = hh(i0, j0, s), b = hh(i1, j0, s), c = hh(i0, j1, s), d = hh(i1, j1, s);
  return a + (b - a) * ax + (c - a) * ay + (a - b - c + d) * ax * ay;
};
const vfbm = (u: number, v: number, fu: number, fv: number, oct: number, s: number): number => {
  let sum = 0, amp = 0.5, norm = 0;
  for (let k = 0; k < oct; k++) { sum += amp * vnoise(u, v, fu << k, fv << k, s + k * 31); norm += amp; amp *= 0.5; }
  return sum / norm;
};
/** Wrapped Worley F1 over a c x c grid of jittered points, as 1 at a point falling to 0 at `reach` cells. */
const worley = (u: number, v: number, c: number, s: number, reach: number): number => {
  const x = u * c, y = v * c, i = Math.floor(x), j = Math.floor(y);
  let best = 9;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const ci = i + di, cj = j + dj, wi = ((ci % c) + c) % c, wj = ((cj % c) + c) % c;
    const px = ci + 0.15 + 0.7 * hh(wi, wj, s), py = cj + 0.15 + 0.7 * hh(wi, wj, s + 7);
    const dd = (px - x) * (px - x) + (py - y) * (py - y);
    if (dd < best) best = dd;
  }
  return Math.max(0, 1 - Math.sqrt(best) / reach);
};
export function highTileData(n: number): Uint8Array {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n;
    const w1 = worley(u, v, 18, 3, 0.85), w2 = worley(u, v, 36, 11, 0.8), w3 = worley(u, v, 72, 23, 0.75);
    const puff = Math.min(1, (0.55 * w1 + 0.35 * w2 + 0.22 * w3) * (0.55 + 0.9 * vfbm(u, v, 8, 8, 4, 5)));
    const fluff = vfbm(u, v, 24, 24, 4, 19);
    const cover = vfbm(u, v, 3, 3, 3, 41);
    const streak = vfbm(u, v, 2, 20, 3, 59);
    const k = (y * n + x) * 4;
    d[k] = Math.round(255 * puff); d[k + 1] = Math.round(255 * fluff); d[k + 2] = Math.round(255 * cover); d[k + 3] = Math.round(255 * streak);
  }
  return d;
}
