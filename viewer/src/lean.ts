// WHO GETS THE SMALL PICTURES: large pictures of walls, bark, leaves and stone lie beside themselves once more at half the size, a quarter of the bytes
// (photocopy/library.py `halve`). Whoever takes one draws it as large as the whole one, so nothing else has to know.

/** The window with the address and the downloads in it: a frame of stage.ts has them in the page round it. */
const outer = (): Window & typeof globalThis => {
  try { return new URLSearchParams(location.search).has('joined') && parent.location.origin === location.origin ? parent as Window & typeof globalThis : window; } catch { return window; }
};

/** Whether this is a phone or a slow line, where 30 MB of pictures would take too long: by what the page has downloaded so far. `?half` and `?half=no` settle it. */
export function lean(w = outer()): boolean {
  const q = new URLSearchParams(w.location.search).get('half'), line = (navigator as Navigator & { connection?: { saveData?: boolean; downlink?: number } }).connection;
  if (q !== null) return q !== 'no';
  if (line?.saveData || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600)) return true;
  // (what came out of the browser's cache has no size here, and tells nothing)
  const came = (w.performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.transferSize > 60e3 && r.responseEnd > r.responseStart).map((r) => (r.transferSize * 8) / (r.responseEnd - r.responseStart) / 1000);
  return came.length ? Math.max(...came) < 60 : (line?.downlink ?? 10) < 5; // megabits a second (a street in the small ones can hardly be told from one in the large)
}

/** A picture that is only wanted in a worker, still as it came: opened there (`unsealed`), and the page never unpacks it. (Opened on the page and handed over,
 *  Safari unpacks it on the page while it hands it over: three seconds of a street's opening.) */
export interface Sealed { file: Blob; half: boolean }
export async function unsealed({ file, half }: Sealed): Promise<ImageBitmap> {
  const im = await createImageBitmap(file, { colorSpaceConversion: 'none' });
  return half ? whole(im) : im;
}

/** A small picture as large as the whole one. */
export async function whole(im: ImageBitmap): Promise<ImageBitmap> {
  const large = await createImageBitmap(im, { resizeWidth: im.width * 2, resizeHeight: im.height * 2, resizeQuality: 'medium' });
  im.close();
  return large;
}
