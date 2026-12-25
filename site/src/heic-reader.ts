// Reads one HEIC picture beside the page, with libheif (LGPL 3, https://github.com/strukturag/libheif).
import libheif from 'libheif-js/libheif-wasm/libheif-bundle.mjs';

/** No screen shows more, and no line is found better. */
const MOST = 4096;
interface Picture { get_width(): number; get_height(): number; is_primary?(): boolean; display(to: ImageData, done: (d: ImageData | null) => void): void }
self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const lib = await (libheif as unknown as () => Promise<{ HeifDecoder: new () => { decode(b: Uint8Array): Picture[] } }>)(), all = new lib.HeifDecoder().decode(new Uint8Array(await data.arrayBuffer())), p = all.find((q) => q.is_primary?.()) ?? all[0];
    if (!p) throw new Error('no picture in it');
    const w = p.get_width(), h = p.get_height(), points = new ImageData(w, h);
    await new Promise<void>((yes, no) => p.display(points, (d) => (d ? yes() : no(new Error('it could not be read')))));
    const k = Math.min(1, MOST / Math.max(w, h)), c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k)), g = c.getContext('2d')!;
    if (k === 1) g.putImageData(points, 0, 0); else { g.imageSmoothingQuality = 'high'; g.drawImage(await createImageBitmap(points), 0, 0, c.width, c.height); }
    self.postMessage(await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 }));
  } catch (e) { self.postMessage(String(e)); }
};
