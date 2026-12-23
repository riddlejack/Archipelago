// A sheet of goods (viewer/public/goods, made by library/make/goods) as two layers of texels, worked out aside for goods.ts.

/** how wide and high one layer is */
export const GOODS_W = 1024, GOODS_H = 768;

/** Colour comes with its outline, or its depth, in rows further down the same picture: here they are put together. */
export function goodsPixels({ image }: { image: ImageBitmap }): Uint8Array<ArrayBuffer> {
  const W = GOODS_W, H = GOODS_H, g = new OffscreenCanvas(W, H * 3 + H / 2).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  const a = g.getImageData(0, 0, W, H * 3 + H / 2).data, out = new Uint8Array(W * H * 4 * 2);
  out.set(a.subarray(0, W * H * 8));
  for (let i = 0, k = W * H * 8; i < W * H; i++) out[i * 4 + 3] = a[k + i * 4];
  for (let j = 0, k = W * H * 12, o = W * H * 4; j < H; j++) for (let i = 0; i < W; i++) out[o + (j * W + i) * 4 + 3] = a[k + ((j >> 1) * W + (i >> 1)) * 4];
  return out;
}
