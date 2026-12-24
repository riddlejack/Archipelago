// The picture of how a finer survey's ground leans (photocopy/relief.py `_leans`) as texels, worked out aside (aside.ts) for relief.ts.
/** Two grey squares one under the other, lean to x and lean to z, as pairs of bytes. */
export function leans({ image }: { image: ImageBitmap }): Uint8Array {
  const n = image.width, out = new Uint8Array(n * n * 2), strip = 512, g = new OffscreenCanvas(n, strip).getContext('2d', { willReadFrequently: true })!;
  // (a strip at a time: read back whole it is a hundred and thirty megabytes)
  for (let k = 0; k < 2; k++) for (let y = 0; y < n; y += strip) {
    g.drawImage(image, 0, -k * n - y);
    const d = g.getImageData(0, 0, n, Math.min(strip, n - y)).data;
    for (let i = 0, o = y * n * 2 + k; i < d.length; i += 4, o += 2) out[o] = d[i];
  }
  image.close();
  return out;
}
