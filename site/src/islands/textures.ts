// Image textures decoded off the main thread.
//
// three's TextureLoader hands the renderer an <img>. Chrome decodes an <img> on the main thread when it is first
// uploaded (WebGPU's copyExternalImageToTexture, WebGL's texImage2D), inside the frame that first draws it: on
// October 8 that was 1.77 s of Australia's first frame (seventeen 2048 px WebP maps, 90 to 220 ms each, five of
// them the same files loaded twice) and 0.56 s of High places'. createImageBitmap on a Blob decodes on a worker,
// so the upload is a copy.
//
//   import { loadTexture } from '../textures';
//   const t = await loadTexture(url);                      // a Texture whose image is an ImageBitmap
//   const n = await loadTexture(url, { colorSpace: NoColorSpace });
//
// The bitmap is flipped as it is decoded and the texture's flipY is false, so it samples exactly as a
// TextureLoader texture (flipY true) does on both backends (WebGL ignores UNPACK_FLIP_Y for an ImageBitmap).
// Pixels are taken as stored: no colour-profile conversion and no premultiplied alpha (data maps stay data).
// One decode per address while an island is mounted: two loads of the same file share the bitmap (each gets
// its own Texture, so wrapping, filtering and colour space stay the caller's). The engine forgets them at
// dispose; a texture keeps its bitmap for as long as it lives (three re-uploads from it after needsUpdate).
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Texture, type ColorSpace, type Wrapping } from 'three/webgpu';

export interface TextureOptions {
  /** Default SRGBColorSpace (a colour map); NoColorSpace for data (normals, masks, heights). */
  colorSpace?: ColorSpace | string;
  /** Default RepeatWrapping both ways. */
  wrap?: Wrapping;
  /** Default true (trilinear). */
  mipmaps?: boolean;
  anisotropy?: number;
  name?: string;
}

const bitmaps = new Map<string, Promise<ImageBitmap>>();

/** The decoded image at an address (shared while the island is mounted). */
export function loadBitmap(url: string): Promise<ImageBitmap> {
  const key = new URL(url, location.href).href;
  let p = bitmaps.get(key);
  if (!p) {
    p = fetch(key)
      .then((r) => {
        if (!r.ok) throw new Error(`island texture: ${url}: ${r.status}`);
        return r.blob();
      })
      .then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    bitmaps.set(key, p);
    p.catch(() => bitmaps.delete(key));
  }
  return p;
}

/** A texture from an image file, decoded off the main thread (see the head of this file). */
export async function loadTexture(url: string, o: TextureOptions = {}): Promise<Texture> {
  const bmp = await loadBitmap(url);
  const t = new Texture(bmp as unknown as HTMLImageElement);
  t.name = o.name ?? url.split('/').slice(-2).join('/');
  t.flipY = false;
  t.colorSpace = (o.colorSpace ?? SRGBColorSpace) as ColorSpace;
  t.wrapS = t.wrapT = o.wrap ?? RepeatWrapping;
  const mips = o.mipmaps !== false;
  t.generateMipmaps = mips;
  t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  t.magFilter = LinearFilter;
  if (o.anisotropy !== undefined) t.anisotropy = o.anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Begin decoding these addresses now (the engine, before the ground asks for them). */
export function prefetchTextures(urls: readonly string[]): void {
  for (const u of urls) void loadBitmap(u).catch(() => undefined);
}

/** Drop the shared bitmaps (the engine, when an island is disposed; textures still alive keep theirs). */
export function forgetTextures(): void {
  bitmaps.clear();
}
