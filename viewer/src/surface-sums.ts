// One size of a surface of the library as texels, worked out aside (aside.ts) for materials.ts.
import { unsealed, type Sealed } from './lean';

export const SIDE = 1024;

/** `tall`: how far it is from its lowest point to its highest, in tiles. */
export async function surface(ask: { colour: Sealed; relief: Sealed; tall: number }): Promise<{ colour: Uint8ClampedArray; relief: Uint8Array }> {
  const [colour, relief] = await Promise.all([unsealed(ask.colour), unsealed(ask.relief)]), { tall } = ask;
  const p = pixels(relief), out = new Uint8Array(SIDE * SIDE * 4);
  if (relief.height === 3 * relief.width) { // three grey pictures under one another, since a lossy picture is sharp only in its grey
    const k = SIDE * SIDE * 4;
    for (let j = 0; j < k; j += 4) { out[j] = p[j]; out[j + 1] = p[k + j]; out[j + 2] = p[2 * k + j]; }
  } else out.set(p);
  hollows(out, tall);
  return { colour: pixels(colour), relief: out };
}

function pixels(b: ImageBitmap): Uint8ClampedArray {
  const tall = Math.round((SIDE * b.height) / b.width), g = new OffscreenCanvas(SIDE, tall).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(b, 0, 0, SIDE, tall);
  b.close();
  return g.getImageData(0, 0, SIDE, tall).data;
}

/** Writes into alpha how a point lies among those round it: half is level, less a hollow, more an edge. `tall` is the height's full swing in tiles. */
function hollows(p: Uint8Array, tall: number): void {
  const M = SIDE / 4, low = new Float32Array(M * M);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) low[(j >> 2) * M + (i >> 2)] += p[(j * SIDE + i) * 4 + 2] / 16;
  const R = 5; // of 256: a fiftieth of the tile
  let a = low;
  for (const [u, v] of [[1, 0], [0, 1], [1, 0], [0, 1]]) {
    const b = new Float32Array(M * M), wrap = (q: number) => (q + M) & (M - 1);
    for (let j = 0; j < M; j++) {
      let s = 0;
      const at = (k: number) => (u ? a[j * M + wrap(k)] : a[wrap(k) * M + j]);
      for (let k = -R; k <= R; k++) s += at(k);
      for (let i = 0; i < M; i++) {
        if (u) b[j * M + i] = s / (2 * R + 1); else b[i * M + j] = s / (2 * R + 1);
        s += at(i + R + 1) - at(i - R);
      }
    }
    a = v || u ? b : a;
  }
  const much = tall * (M / R) * 0.9; // the drop, in shares of the distance it is measured over
  for (let j = 0; j < SIDE; j++) {
    const y = j / 4 - 0.375, y0 = Math.floor(y), fy = y - y0, r0 = ((y0 + M) & (M - 1)) * M, r1 = ((y0 + 1) & (M - 1)) * M;
    for (let i = 0; i < SIDE; i++) {
      const x = i / 4 - 0.375, x0 = Math.floor(x), fx = x - x0, c0 = (x0 + M) & (M - 1), c1 = (x0 + 1) & (M - 1), k = (j * SIDE + i) * 4;
      const mean = (a[r0 + c0] * (1 - fx) + a[r0 + c1] * fx) * (1 - fy) + (a[r1 + c0] * (1 - fx) + a[r1 + c1] * fx) * fy;
      p[k + 3] = Math.max(0, Math.min(255, 127.5 + (p[k + 2] - mean) * much));
    }
  }
}

/** Pictures `N` a side cut out of a sheet of them, one after another, `most` at most. */
export async function cutLayers({ image: sealed, N, most }: { image: Sealed; N: number; most: number }): Promise<{ data: Uint8Array<ArrayBuffer>; layers: number }> {
  const image = await unsealed(sealed);
  const cols = image.width / N, rows = image.height / N, layers = Math.min(cols * rows, most), g = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  image.close();
  const data = new Uint8Array(N * N * 4 * layers);
  for (let i = 0; i < layers; i++) data.set(g.getImageData((i % cols) * N, Math.floor(i / cols) * N, N, N).data, i * N * N * 4);
  return { data, layers };
}
