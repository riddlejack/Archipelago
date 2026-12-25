// Small shared textures: tileable noise, and a seeded random.
import * as THREE from 'three/webgpu';
import { aside, later } from './aside';
import { floor, fract, texture } from './nodes';

export { mulberry } from './random';

/** The numbers of a texture are worked out aside, and laid in when they come. */
export function filled(t: THREE.Texture, out: Uint8Array | Uint16Array, job: 'noisePixels' | 'bubblePixels' | 'heapPixels' | 'strandPixels' | 'ripplePixels' | 'lacePixels'): Promise<void> {
  const p = aside(job, undefined).then((d) => { out.set(d); t.needsUpdate = true; });
  later(p);
  return p;
}

let cached: THREE.DataTexture | null = null, there: Promise<void> | null = null;
/** For whoever draws with it before the first picture. */
export const noiseReady = (): Promise<void> => { noiseTexture(); return there!; };

/** 256 x 256, tileable: r smooth fbm, g billowy fbm, b fine fbm, a white. Each spans about 0..1 with a mean of 0.5. */
export function noiseTexture(): THREE.DataTexture {
  if (cached) return cached;
  const N = 256, out = new Uint16Array(256 * 256 * 4);
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  there = filled(t, out, 'noisePixels');
  return (cached = t);
}

/** The noise with its texel grid smoothed away, for looking at it far larger than life. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function smoothNoise(uv: any): any {
  const x = uv.mul(256).add(0.5), i = floor(x), f = fract(x);
  return texture(noiseTexture(), i.add(f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10))).sub(0.5).div(256)).level(0);
}

let bubbles: THREE.Data3DTexture | null = null;
/** 64 cubed, tileable: r, g and b heaped-up bubbles at 4, 8 and 16 to a side, a smooth drifts. What gives cloud its bulges. */
export function bubbleTexture(): THREE.Data3DTexture {
  if (bubbles) return bubbles;
  const N = 64, out = new Uint8Array(64 * 64 * 64 * 4);
  const t = new THREE.Data3DTexture(out, N, N, N);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true; // (empty until they are here: for a texture that was never sent three.js puts a flat one in its place, and the card throws away every frame that reads it)
  void filled(t, out, 'bubblePixels');
  return (bubbles = t);
}

/** 512 square, tileable: where cloud heaps up, from 0 in the clear gaps to 1 at the heart of the tallest. */
export function heapTexture(): THREE.DataTexture {
  const N = 512, out = new Uint8Array(512 * 512 * 4);
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  void filled(t, out, 'heapPixels');
  return t;
}

/** 512 square, tileable: r ice combed out into fibres along x, g where there is any. */
export function strandTexture(): THREE.DataTexture {
  const N = 512, out = new Uint8Array(512 * 512 * 4);
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  void filled(t, out, 'strandPixels');
  return t;
}
