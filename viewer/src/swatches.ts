/** A change of colours, whatever it is, as a table that a shader can look up: what to add to each. */
import * as THREE from 'three/webgpu';

const N = 17; // shades a side

export function table(change?: (c: [number, number, number]) => number[]): THREE.Data3DTexture {
  const px = new Uint16Array(N ** 3 * 4);
  if (change) for (let b = 0, i = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++, i += 4) {
    const c: [number, number, number] = [r / (N - 1), g / (N - 1), b / (N - 1)], to = change(c);
    for (let k = 0; k < 3; k++) px[i + k] = THREE.DataUtils.toHalfFloat(to[k] - c[k]);
  }
  const t = new THREE.Data3DTexture(px, N, N, N);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const UNTOUCHED = table();
/** From a colour to its place in the table. */
export const SCALE = (N - 1) / N, SHIFT = 0.5 / N;
