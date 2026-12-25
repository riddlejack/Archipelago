// OPEN COUNTRY: while somebody looks at the map for a photo that doesn't say its place, the line its hills, islands and coast draw against the sky is held
// against the land round the place that was typed. All of it runs in the visitor's browser (viewer/src/whereabouts/).
import type { Spot } from '../../../viewer/src/whereabouts';
import { DATA } from '../places';

/** So far round what was typed a photo of it may have been taken, kilometers: people name the mountain and not the meadow. */
const AROUND = 25;
export interface Hills { spots: Spot[]; sure: 'yes' | 'maybe' }
/** Null where the hills tell nothing: a street, a forest, flat country. */
export async function hills(picture: HTMLImageElement, at: { lat: number; lon: number }, /** degrees over the photo's long side, where its file says so */ across: number | null, signal: AbortSignal): Promise<Hills | null> {
  const [{ findSpot }, { readPhoto }] = await Promise.all([import('../../../viewer/src/whereabouts'), import('../../../viewer/src/lineup')]);
  const skyline = await readPhoto(picture, new URL('lineup/near.onnx', DATA).href, signal).then((r) => r.skyline, () => null);
  if (signal.aborted) return null;
  const t0 = performance.now(), r = await findSpot({ picture, places: [{ ...at, radius: AROUND }], across, skyline, data: DATA, signal });
  console.debug('hills:', r.sure, Math.round(performance.now() - t0), r.card ? 'card' : 'no card', JSON.stringify(r.spots.slice(0, 3)));
  return r.sure === 'no' || !r.spots.length ? null : { spots: r.spots.slice(0, 3), sure: r.sure };
}
