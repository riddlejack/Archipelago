// How upright the drawn ground is (drawn-up.ts), worked out from a detail window's own heights. No three.js here:
// the worker imports it.

/** A running box filter of half-width r along rows (step 1) or columns (step nx), in place through `tmp`. */
function box(a: Float32Array, tmp: Float32Array, nx: number, nz: number, r: number, alongRows: boolean): void {
  const n = alongRows ? nx : nz, lines = alongRows ? nz : nx;
  const step = alongRows ? 1 : nx;
  for (let l = 0; l < lines; l++) {
    const o = alongRows ? l * nx : l;
    let sum = 0;
    // (clamped at the ends: the edge sample repeated)
    for (let k = -r; k <= r; k++) sum += a[o + Math.min(Math.max(k, 0), n - 1) * step];
    for (let i = 0; i < n; i++) {
      tmp[o + i * step] = sum / (2 * r + 1);
      sum += a[o + Math.min(i + r + 1, n - 1) * step] - a[o + Math.max(i - r, 0) * step];
    }
  }
  a.set(tmp);
}

/** The unit normal's y at every sample of a window, from its heights one sample either side, then softened over about
 *  a metre and a half (two box passes of `r` samples each way): the window's heights are drawn from a coarser lattice
 *  in places, and the normal straight off them is one value per lattice cell, a patchwork of parallelograms. Packed
 *  0..255 (255 level, 0 a wall). `dx`, `dz`: metres between samples each way. */
export function uprightField(y: Float32Array, nx: number, nz: number, dx: number, dz: number, r = 3): Uint8Array {
  const up = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const j0 = j > 0 ? j - 1 : j, j1 = j < nz - 1 ? j + 1 : j;
    const row = j * nx, r0 = j0 * nx, r1 = j1 * nx, ez = (j1 - j0) * dz;
    for (let i = 0; i < nx; i++) {
      const i0 = i > 0 ? i - 1 : i, i1 = i < nx - 1 ? i + 1 : i;
      const gx = (y[row + i1] - y[row + i0]) / ((i1 - i0) * dx);
      const gz = (y[r1 + i] - y[r0 + i]) / ez;
      const v = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      up[row + i] = Number.isFinite(v) ? v : 1;
    }
  }
  if (r > 0) {
    const tmp = new Float32Array(nx * nz);
    for (let pass = 0; pass < 2; pass++) {
      box(up, tmp, nx, nz, r, true);
      box(up, tmp, nx, nz, r, false);
    }
  }
  const out = new Uint8Array(nx * nz);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.min(Math.max(up[i], 0), 1) * 255);
  return out;
}
