// Pictures handed to the graphics card by the page itself, in Safari.
//
// A browser can copy a decoded picture or a canvas straight to the card (copyExternalImageToTexture). In Safari's engine the card now and
// then hangs on the next thing done with it, the system starts it anew, and the page has lost its world. The pixels read out and
// written by the page arrive safely, and are the same ones. It costs a few milliseconds a picture, so other browsers keep the short way.
// `?byhand=on` and `?byhand=off` choose.
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Every browser on an iPhone too: they all have Safari's engine inside. */
const safari = (): boolean => /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent);

export function byHand(renderer: THREE.WebGPURenderer): void {
  const queue = (renderer.backend as N).device?.queue, asked = new URLSearchParams(location.search).get('byhand');
  if (!queue || asked === 'off' || (asked !== 'on' && !safari())) return;
  const straight = queue.copyExternalImageToTexture;
  let pen: OffscreenCanvasRenderingContext2D | null = null;
  queue.copyExternalImageToTexture = function (from: N, to: N, size: N): void {
    const w: number = size.width ?? size[0], h: number = size.height ?? size[1] ?? 1, x = from.origin?.x ?? 0, y = from.origin?.y ?? 0;
    if (!to.texture.format.startsWith('rgba8unorm') || to.premultipliedAlpha) return straight.call(this, from, to, size);
    let of = from.source instanceof OffscreenCanvas || from.source instanceof HTMLCanvasElement ? from.source.getContext('2d') as OffscreenCanvasRenderingContext2D | null : null;
    if (!of) {
      pen ??= new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
      pen.canvas.width = w; pen.canvas.height = h; // (which also wipes it)
      pen.drawImage(from.source, -x, -y);
      of = pen;
    }
    const px = of === pen ? of.getImageData(0, 0, w, h).data : of.getImageData(x, y, w, h).data;
    if (from.flipY) for (let a = 0, b = h - 1; a < b; a++, b--) { const row = px.slice(a * w * 4, (a + 1) * w * 4); px.copyWithin(a * w * 4, b * w * 4, (b + 1) * w * 4); px.set(row, b * w * 4); }
    queue.writeTexture({ texture: to.texture, mipLevel: to.mipLevel ?? 0, origin: to.origin ?? {} }, px, { bytesPerRow: w * 4, rowsPerImage: h }, { width: w, height: h });
    if (of === pen) pen!.canvas.width = pen!.canvas.height = 1;
  };
}
