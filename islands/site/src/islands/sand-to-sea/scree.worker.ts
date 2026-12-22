// The cape's scree worked out off the main thread (scree.ts, scree-core.ts): the sheets fetched and decoded here.
import { screeField, type ScreeIn } from './scree-core';
import { gritPixels } from './scree-grit';

async function pixels(url: string): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, bmp.width, bmp.height, { colorSpace: 'srgb' });
  bmp.close();
  return { data: d.data, w: d.width, h: d.height };
}

self.onmessage = async (ev: MessageEvent<Omit<ScreeIn, 'cover' | 'tones'> & { coverUrl: string; tonesUrl: string }>) => {
  try {
    const { coverUrl, tonesUrl, ...rest } = ev.data;
    const [cover, tones] = await Promise.all([pixels(coverUrl), pixels(tonesUrl)]);
    const out = screeField({ ...rest, cover, tones });
    (self as unknown as Worker).postMessage(out, [out.data.buffer, out.tiles.buffer, out.box.buffer, out.bed.buffer]);
    // (round four: the grit's tile after the field, so the stones do not wait on it)
    if (rest.grit) {
      const grit = gritPixels(rest.sun);
      (self as unknown as Worker).postMessage({ grit }, [grit.data.buffer]);
    }
  } catch (e) {
    (self as unknown as Worker).postMessage({ error: String(e) });
  }
};
