// THE FAMOUS PLACES FIRST: thousands of people stood where the visitor did, and their photos, solved together, know the very camera of one more (viewer/src/sight/). No town has
// to be named for it. All of it runs in the visitor's browser; where the site has no such files, it ends after one small question.
import { DATA } from '../places';
import type { Fit } from './tries';

/** The camera of a photo that shows one of them, null for any other. */
export async function sight(url: string): Promise<Fit | null> {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return null;
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  const { findSight } = await import('../../../viewer/src/street/index'), { camera: c, took } = await findSight({ picture, data: DATA });
  console.debug('sight:', c ? `${c.sure ? 'yes' : 'maybe'} ${c.sight}` : 'no', JSON.stringify(took), JSON.stringify(c));
  // (somebody on a tower stands on it; everybody else on the ground, whatever the sums say of a meter more or less)
  return c?.sure ? { lat: c.lat, lon: c.lon, error: c.error, bearing: ((c.bearing % 360) + 360) % 360, pitch: c.pitch, roll: c.roll, vfov: c.vfov, eye: c.up > 7 ? c.up : Math.min(3, Math.max(1.2, c.up)), loose: 0, sure: 'yes', score: 0, match: 0, agree: 1, tops: [], own: [], name: c.sight, near: c.error, credit: [c.credit].flat() as Fit['credit'] } : null;
}
