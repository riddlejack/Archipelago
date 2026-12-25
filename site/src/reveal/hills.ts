// OPEN COUNTRY: while somebody looks at the map for a photo that doesn't say its place, the line its hills, islands and coast draw against the sky is held
// against the land round the place that was typed. All of it runs in the visitor's browser (viewer/src/whereabouts/).
import type { Credit } from '../../../viewer/src/street/index';
import { DATA } from '../places';

/** So far round what was typed a photo of it may have been taken, kilometers: people name the mountain and not the meadow. */
const AROUND = 25;
/** A spot it may have been: `error` in meters, and which way and how wide it looked, where that is told as well; `credit`: the open photos it was told by. */
export interface Guessed { lat: number; lon: number; error: number; bearing?: number; vfov?: number; credit?: Credit[] }
/** Where a photo may have been taken, and what told it: the line of its hills, or other photos of the same street. */
export interface Hint { by: 'hills' | 'street'; spots: Guessed[]; sure: 'yes' | 'maybe' }
/** Null where the hills tell nothing: a street, a forest, flat country. */
export async function hills(picture: HTMLImageElement, at: { lat: number; lon: number }, /** degrees over the photo's long side, where its file says so */ across: number | null, signal: AbortSignal): Promise<Hint | null> {
  const [{ findSpot }, { readPhoto }] = await Promise.all([import('../../../viewer/src/whereabouts'), import('../../../viewer/src/lineup')]);
  const skyline = await readPhoto(picture, new URL('lineup/near.onnx', DATA).href, signal).then((r) => r.skyline, () => null);
  if (signal.aborted) return null;
  const t0 = performance.now(), r = await findSpot({ picture, places: [{ ...at, radius: AROUND }], across, skyline, data: DATA, signal });
  console.debug('hills:', r.sure, Math.round(performance.now() - t0), r.card ? 'card' : 'no card', JSON.stringify(r.spots.slice(0, 3)));
  return r.sure === 'no' || !r.spots.length ? null : { by: 'hills', spots: r.spots.slice(0, 3), sure: r.sure };
}

/** So far round what was typed a street is looked for, kilometers: "Chicago" is a point in the middle of it, and "Singapore" one in the woods north of it. Only the
 *  middle of a town has photos to hold against, so farther costs hardly more. */
const TOWN = 15;
/** IN A TOWN: the photo is held against openly licensed photos of the same streets (viewer/src/street/). Null where nobody has laid out such photos, which one small file tells. */
export async function street(picture: HTMLImageElement, at: { lat: number; lon: number }, signal: AbortSignal): Promise<Hint | null> {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return null;
  const { findStreet, release } = await import('../../../viewer/src/street/index');
  try {
    const r = await findStreet({ picture, places: [{ ...at, radius: TOWN }], data: DATA, signal });
    console.debug('street:', r.sure, JSON.stringify(r.took), Math.round(r.bytes / 1e6), 'MB', JSON.stringify(r.spots.map(({ lat, lon, error, points }) => ({ lat, lon, error, points }))));
    return r.sure === 'no' || !r.spots.length ? null : { by: 'street', spots: r.spots, sure: r.sure };
  } finally { release(); }
}
