// A sheet of goods (viewer/public/goods, made by library/make/goods) as two layers of texels, worked out aside for goods.ts.

import { unsealed, type Sealed } from './lean';

/** how wide and high one layer is */
export const GOODS_W = 1024, GOODS_H = 768;

/** Colour comes with its outline, or its depth, in rows further down the same picture: here they are put together. A picture of a front row
 *  alone, colour over outline, makes one layer; one with shelves too makes two. */
export async function goodsPixels({ image: sealed }: { image: Sealed }): Promise<Uint8Array<ArrayBuffer>> {
  const image = await unsealed(sealed);
  const W = GOODS_W, H = GOODS_H, two = image.height > H * 2, rows = two ? H * 3 + H / 2 : H * 2, g = new OffscreenCanvas(W, rows).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  image.close();
  const a = g.getImageData(0, 0, W, rows).data, n = W * H * 4 * (two ? 2 : 1), out = new Uint8Array(n);
  out.set(a.subarray(0, n));
  for (let i = 0; i < W * H; i++) out[i * 4 + 3] = a[n + i * 4];
  if (two) for (let j = 0, k = W * H * 12, o = W * H * 4; j < H; j++) for (let i = 0; i < W; i++) out[o + (j * W + i) * 4 + 3] = a[k + ((j >> 1) * W + (i >> 1)) * 4];
  return out;
}
