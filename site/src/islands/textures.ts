// Image textures decoded off the main thread, and the shared maps drawn first from their previews.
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
//
// PREVIEWS (October 9, 2026). A shared ground map (`/_islands/_textures/<set>/<map>.webp`, 2048 px) is first
// drawn from its preview beside it (`<map>.mip3.webp`: the map's own mip level 3, 256 px, lossless; written by
// pipeline/island_textures.py from the map itself), repeated 8 times each way back to 2048 px. The GPU's mip
// chain of that image is the map's own from level 3 down (each 8x8 block is one texel, and a box of equal
// texels is that texel), and the texture keeps the full map's size, so a material's explicit levels (log2 of the
// width, as ground.ts and the islands' rock take their "own blur") mean what they meant. A frame that samples
// no level finer than 3 (a 2 m repeat seen from more than about 25 m, a 16 m one from more than 200) is
// unchanged. The full maps are fetched and decoded once the engine marks its first frame
// (`island:first-frame`) and put in place one address per animation frame: the island appears without them
// (Australia's first paint drops from 26.5 MB to 14.1 MB) and has them before a wheel can bring the camera
// close. A load asked for after that first frame takes the full map at once.
//   ?maps=full      no previews: every map whole before the first frame (the old way; for comparing at 1:1)
//   ?maps=preview   the previews only, never the full maps (to check what the first frame samples); the swap
//                   by hand is window.__islandTextures.swap() there (it returns how many addresses wait)
// A map without a preview beside it is loaded whole (a set fetched before October 9: run
// `python -m pipeline.island_textures previews`, no network).
// `loadTexture(url, { preview })` names a preview for any other map (a file the same size divided by 2**3,
// made as the pipeline makes these), or `preview: false` keeps a shared map whole from the start.
//
// KTX2 does not pay here (measured October 9 on brown_mud_leaves_01 with basisu 2.50): UASTC with RDO and zstd
// is 5.3 to 5.6 MB a 2K map with its mips against 1.8 to 3.0 MB of WebP; ETC1S is 1.1 MB but the colour map
// falls from 37.9 to 29.0 dB against the source (the WebP's error 2.5 levels a texel, ETC1S's 6.7), which shows
// at 1:1 on the sand and the heath. It would save GPU memory (BC7 is a quarter of RGBA8), not bytes on the wire.
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Texture, type ColorSpace, type Wrapping } from 'three/webgpu';
import { maxDetail } from './detail';

export interface TextureOptions {
  /** Default SRGBColorSpace (a colour map); NoColorSpace for data (normals, masks, heights). */
  colorSpace?: ColorSpace | string;
  /** Default RepeatWrapping both ways. */
  wrap?: Wrapping;
  /** Default true (trilinear). */
  mipmaps?: boolean;
  anisotropy?: number;
  name?: string;
  /** The map's level-3 preview to draw first (see the head of this file). Default: the shared maps' own
   *  (`<map>.mip3.webp` beside `/_islands/_textures/<set>/<map>.webp`), none for any other address; false for none. */
  preview?: string | false;
  /** One Texture (so one GPU texture) for every load of this address with these same options that also asks to
   *  share, while the island is mounted (ONE TEXTURE A FILE, below). Only for a caller that changes nothing on the
   *  texture it is given (its sampler and data are the others' too). */
  share?: boolean;
}

/**
 * ONE TEXTURE A FILE (November 10, 2026, the low-end plan's L1). Each load made its own Texture, so its own GPU
 * texture with a full mip chain: Australia's cliff and stacks drew the same five maps (cliff_side and
 * worn_rock_natural_01, diff and nor; the rock relief) twice over, High places' relief, rock and grass maps the same
 * files as its ground's. Loads that ask to share (`share: true`) with the same address and the same colour space,
 * wrap, mipmaps, anisotropy and preview get one Texture: the same texels sampled the same way, uploaded once. A
 * Texture's sampler is its own, so loads that sample differently (another anisotropy) keep their own. ?sharetex=off:
 * one Texture a load, as before.
 */
const SHARE = ((): boolean => {
  try {
    return new URLSearchParams(location.search).get('sharetex') !== 'off';
  } catch {
    return true;
  }
})();
const shared = new Map<string, Promise<Texture>>();

/** How far down the chain a preview is: its side is the map's divided by 2**PREVIEW_LEVEL. */
const PREVIEW_LEVEL = 3;
const SHARED_MAP = /^(.*\/_islands\/_textures\/[^/]+\/)(diff|nor|arm)\.webp$/;
const DECODE: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

const mode = ((): 'full' | 'preview' | null => {
  try {
    const q = new URLSearchParams(location.search);
    const m = q.get('maps');
    // MAX DETAIL (detail.ts): every map whole before the first frame, as ?maps=full
    return m === 'full' || m === 'preview' ? m : maxDetail(q) ? 'full' : null;
  } catch {
    return null;
  }
})();

const abs = (url: string): string => new URL(url, location.href).href;

/** The preview a shared map is drawn from first, or null. */
export function previewOf(url: string): string | null {
  const m = SHARED_MAP.exec(abs(url));
  return m ? `${m[1]}${m[2]}.mip${PREVIEW_LEVEL}.webp` : null;
}

const bitmaps = new Map<string, Promise<ImageBitmap>>();

function decode(key: string, label: string, make: (b: Blob) => Promise<ImageBitmap>): Promise<ImageBitmap> {
  let p = bitmaps.get(key);
  if (!p) {
    p = fetch(key)
      .then((r) => {
        if (!r.ok) throw new Error(`island texture: ${label}: ${r.status}`);
        return r.blob();
      })
      .then(make);
    bitmaps.set(key, p);
    p.catch(() => bitmaps.delete(key));
  }
  return p;
}

/** The decoded image at an address (shared while the island is mounted). */
export function loadBitmap(url: string): Promise<ImageBitmap> {
  return decode(abs(url), url, (b) => createImageBitmap(b, DECODE));
}

/** A preview decoded and repeated back to its map's size (each texel a 2**PREVIEW_LEVEL square). */
const previewKey = (url: string): string => `${abs(url)}#x${1 << PREVIEW_LEVEL}`;
function loadPreview(url: string): Promise<ImageBitmap> {
  return decode(previewKey(url), url, async (b) => {
    const small = await createImageBitmap(b, DECODE);
    const s = 1 << PREVIEW_LEVEL;
    const big = await createImageBitmap(small, { resizeWidth: small.width * s, resizeHeight: small.height * s, resizeQuality: 'pixelated', premultiplyAlpha: 'none' });
    small.close();
    return big;
  });
}

// ---- the swap: textures drawn from previews, by the full map's address, put right after the first frame
const waiting = new Map<string, { textures: Set<Texture>; preview: string }>();
let revealed = false;
let swapping = false;

/** (November 5, speed) the swap's end, as the mark `island:maps-in`: the intro film starts after it (page/intro.ts THE
 *  START), so Australia's 14 MB of maps are not fetched, decoded and uploaded in the film's first half second. */
const mapsIn = (): void => {
  try {
    performance.mark('island:maps-in');
  } catch {
    /* no marks: the film starts at its cap */
  }
};

function swapAll(): void {
  if (swapping) return;
  if (waiting.size === 0) return mapsIn();
  swapping = true;
  const jobs = [...waiting.keys()].map((url) => loadBitmap(url).then((bmp) => ({ url, bmp }), () => ({ url, bmp: null })));
  // put one address in place per animation frame, in the order they arrive, so no frame takes them all
  const ready: { url: string; bmp: ImageBitmap | null }[] = [];
  let left = jobs.length;
  for (const j of jobs) {
    void j.then((r) => {
      ready.push(r);
    });
  }
  const step = (): void => {
    const r = ready.shift();
    if (r) {
      left--;
      const w = waiting.get(r.url);
      waiting.delete(r.url);
      if (w && r.bmp) {
        // the preview's 2048 px bitmap is let go (16 MB each): a load of this address from now on takes the map
        bitmaps.delete(previewKey(w.preview));
        for (const t of w.textures) {
          t.image = r.bmp as unknown as HTMLImageElement;
          t.needsUpdate = true;
        }
      }
    }
    if (left > 0) requestAnimationFrame(step);
    else {
      swapping = false;
      if (waiting.size) swapAll();
      else mapsIn();
    }
  };
  requestAnimationFrame(step);
}

// ?maps=preview: the swap by hand, for measuring what it costs (window.__islandTextures.swap())
if (mode === 'preview') (globalThis as { __islandTextures?: unknown }).__islandTextures = { swap: () => (swapAll(), waiting.size) };

try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.name === 'island:mount') revealed = false;
      else if (e.name === 'island:first-frame') {
        revealed = true;
        if (mode !== 'preview') swapAll();
      }
    }
  }).observe({ type: 'mark' });
} catch {
  /* no observer: textures are taken whole (below) */
}

/** A texture from an image file, decoded off the main thread (see the head of this file). */
export function loadTexture(url: string, o: TextureOptions = {}): Promise<Texture> {
  if (!o.share || !SHARE) return loadOne(url, o);
  const key = [abs(url), o.colorSpace ?? SRGBColorSpace, o.wrap ?? RepeatWrapping, o.mipmaps !== false, o.anisotropy ?? '', o.preview ?? ''].join('|');
  let p = shared.get(key);
  if (!p) {
    p = loadOne(url, o);
    shared.set(key, p);
    p.catch(() => shared.delete(key));
  }
  return p;
}

async function loadOne(url: string, o: TextureOptions): Promise<Texture> {
  let pre = o.preview === false || mode === 'full' || (revealed && mode !== 'preview') ? null : (o.preview ?? previewOf(url));
  let bmp: ImageBitmap;
  try {
    bmp = await (pre ? loadPreview(pre) : loadBitmap(url));
  } catch (e) {
    // no preview beside the map (a set fetched before the previews existed): the map itself, whole
    if (!pre) throw e;
    pre = null;
    bmp = await loadBitmap(url);
  }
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
  if (pre) {
    const key = abs(url);
    let w = waiting.get(key);
    if (!w) waiting.set(key, (w = { textures: new Set(), preview: pre }));
    w.textures.add(t);
    if (revealed && mode !== 'preview') swapAll();
  }
  return t;
}

/** Begin decoding these addresses now (the engine, before the ground asks for them): what loadTexture will draw
 *  first, the preview where there is one. */
export function prefetchTextures(urls: readonly string[]): void {
  for (const u of urls) {
    const pre = mode === 'full' || revealed ? null : previewOf(u);
    void (pre ? loadPreview(pre) : loadBitmap(u)).catch(() => undefined);
  }
}

/** Drop the shared bitmaps and the waiting swaps (the engine, when an island is disposed; textures still alive keep
 *  theirs). */
export function forgetTextures(): void {
  bitmaps.clear();
  shared.clear();
  waiting.clear();
  revealed = false;
}
