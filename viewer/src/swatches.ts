/** What each colour of the drawn world is in the photo: this pale sand is that orange, this grey sea that blue. */
import * as THREE from 'three/webgpu';

const N = 14; // shades a side
const LIGHT = 0.11, HUE = 0.07; // how far off a colour may be and still be the same stuff

const table = (v?: Float32Array): THREE.Data3DTexture => {
  const px = new Uint16Array(N ** 3 * 4);
  if (v) for (let i = 0; i < v.length; i++) px[i] = THREE.DataUtils.toHalfFloat(v[i]);
  const t = new THREE.Data3DTexture(px, N, N, N);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};

export const UNTOUCHED = table();
/** From a colour to its place in the table. */
export const SCALE = (N - 1) / N, SHIFT = 0.5 / N;

/**
 * What to add to every colour, learnt from the world and the photo side by side, both seen from the photo's own spot.
 * Things are a little out of place and some are missing, so no pixel is believed alone: each colour moves by what all
 * the pixels like it need on the whole. That keeps the grain of the sand and the shading of the rock, and a colour the photo
 * has nothing to say about stays as it is. With `says`, 1 for a pixel whose colour is known and 0 for one whose is not, the
 * table's fourth number is how far a colour is known.
 */
export function swatches(world: ArrayLike<number>, photo: ArrayLike<number>, use: ArrayLike<number>, tone: (c: number[]) => number[], says?: ArrayLike<number>): THREE.Data3DTexture {
  const P: number[][] = [];
  for (let i = 0; i < use.length; i++) if (use[i]) {
    const a = tone([world[i * 4] / 255, world[i * 4 + 1] / 255, world[i * 4 + 2] / 255]);
    P.push([(a[0] + a[1] + a[2]) / 3, a[0] - a[1], a[2] - a[1], ...[0, 1, 2].map((c) => photo[i * 4 + c] / 255 - a[c]), says?.[i] ?? 1]);
  }
  const out = new Float32Array(N ** 3 * 4), few = Math.max(4, P.length * 0.0015);
  for (let b = 0, i = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++, i += 4) {
    const [R, G, B] = [r, g, b].map((v) => v / (N - 1)), l = (R + G + B) / 3, sum = [0, 0, 0, 0];
    let n = 0;
    for (const p of P) {
      const w = Math.exp(-(((p[0] - l) / LIGHT) ** 2 + ((p[1] - R + G) / HUE) ** 2 + ((p[2] - B + G) / HUE) ** 2) / 2);
      if (w < 1e-3) continue;
      n += w;
      for (let c = 0; c < 4; c++) sum[c] += w * p[3 + c];
    }
    const k = Math.min(1, l / 0.1) / (n + few); // black stays black
    for (let c = 0; c < 3; c++) out[i + c] = Math.min(0.3, Math.max(-0.3, sum[c] * k));
    out[i + 3] = sum[3] / (n + few);
  }
  return table(out);
}
