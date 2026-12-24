// A height field's normals as RGBA8 bytes (xyz * 0.5 + 0.5), row 0 the far edge: ground.ts normalTexture's arithmetic,
// shared by the page and its worker (normal-worker.ts) so the two make the same bytes (speed build, lever 5).
/** `wide`: each slope averaged over the two cells either side across it (weights 1 2 2 2 1): ground.ts THE STEPS'
 *  FACING. */
export function normalBytes(w: number, h: number, W: number, D: number, ground: ArrayLike<number>, wide: boolean): Uint8Array {
  const y = (i: number): number => ground[i];
  const dx = W / (w - 1), dz = D / (h - 1);
  const px = new Uint8Array(w * h * 4);
  const WT = [1, 2, 2, 2, 1];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = j * w + i;
      let nx: number, nz: number;
      if (wide && i > 0 && i < w - 1 && j > 0 && j < h - 1) {
        let sx = 0, sz = 0, sw = 0;
        for (let k = -2; k <= 2; k++) {
          const jj = Math.min(h - 1, Math.max(0, j + k)), ii = Math.min(w - 1, Math.max(0, i + k));
          sx += WT[k + 2] * (y(jj * w + i + 1) - y(jj * w + i - 1));
          sz += WT[k + 2] * (y((j + 1) * w + ii) - y((j - 1) * w + ii));
          sw += WT[k + 2];
        }
        nx = -sx / sw / (2 * dx);
        nz = -sz / sw / (2 * dz);
      } else {
        const l = y(o - (i > 0 ? 1 : 0)), r = y(o + (i < w - 1 ? 1 : 0));
        const u = y(o - (j > 0 ? w : 0)), dn = y(o + (j < h - 1 ? w : 0));
        nx = -(r - l) / ((i > 0 && i < w - 1 ? 2 : 1) * dx);
        nz = -(dn - u) / ((j > 0 && j < h - 1 ? 2 : 1) * dz);
      }
      const k = 1 / Math.hypot(nx, 1, nz);
      px[o * 4] = Math.round((nx * k * 0.5 + 0.5) * 255);
      px[o * 4 + 1] = Math.round((k * 0.5 + 0.5) * 255);
      px[o * 4 + 2] = Math.round((nz * k * 0.5 + 0.5) * 255);
      px[o * 4 + 3] = 255;
    }
  }
  return px;
}
