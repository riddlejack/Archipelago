// OPEN COUNTRY: while somebody looks at the map for a photo that doesn't say its place, the line its hills, islands and coast draw against the sky is held
// against the land round the place that was typed. All of it runs in the visitor's browser (viewer/src/whereabouts/).
import type { Credit } from '../../../viewer/src/street/index';
import { DATA } from '../places';
import type { Eyed, Guess } from './guesses';

/** So far round what was typed a photo of it may have been taken, kilometers: people name the mountain and not the meadow. */
const AROUND = 25;
/** A spot it may have been: `error` in meters, and which way and how wide it looked, where that is told as well; `credit`: the open photos it was told by. */
export interface Guessed { lat: number; lon: number; error: number; /** an AI was asked twice, and only once it said so */ once?: boolean; bearing?: number; /** so many degrees off that may be, where the camera is to be looked for by it */ within?: number; vfov?: number; credit?: Credit[]; name?: string; /** what it was told by, where that is more than a guess: other people's photos of the same street, hills that fit for certain, or an AI that held the photo against a map (nobody names a spot to 50 meters without one) */ from?: 'street' | 'hills' | 'map' }
/** Where a photo may have been taken, and what told it: the line of its hills, other photos of the same street, the lines of its houses (tries.ts), a famous sight in it (sights.ts), or only what the visitor's AI made of it. */
export interface Hint { by: 'hills' | 'street' | 'ai' | 'lines' | 'sight'; spots: Guessed[]; sure: 'yes' | 'maybe' }
/** Null where the hills tell nothing: a street, a forest, flat country. */
export async function hills(picture: HTMLImageElement, at: { lat: number; lon: number }, /** degrees over the photo's long side, where its file says so */ across: number | null, signal: AbortSignal, all?: Guess[], eyed?: Eyed): Promise<Hint | null> {
  const [{ findSpot }, { readPhoto }] = await Promise.all([import('../../../viewer/src/whereabouts'), import('../../../viewer/src/lineup')]);
  const skyline = await readPhoto(picture, new URL('lineup/near.onnx', DATA).href, signal).then((r) => r.skyline, () => null);
  if (signal.aborted) return null;
  const t0 = performance.now(), r = await findSpot({ picture, places: all ? all.map(({ lat, lon, radius, chance }) => ({ lat, lon, near: radius, radius: Math.min(60, Math.max(4, 2 * radius)), chance })) : [{ ...at, radius: AROUND }], across, about: across ? null : eyed?.across, line: eyed?.line.length ? eyed.line : undefined, skyline, data: DATA, signal });
  console.debug('hills:', r.sure, Math.round(performance.now() - t0), r.card ? 'card' : 'no card', JSON.stringify(r.spots.slice(0, 3)));
  return r.sure === 'no' || !r.spots.length ? null : { by: 'hills', spots: r.spots.slice(0, 3).map((s): Guessed => (r.sure === 'yes' ? { ...s, from: 'hills' } : s)), sure: r.sure };
}

/** So far round what was typed a street is looked for, kilometers: "Chicago" is a point in the middle of it, and "Singapore" one in the woods north of it. Only the
 *  middle of a town has photos to hold against, so farther costs hardly more. */
const TOWN = 15;
/** IN A TOWN: the photo is held against openly licensed photos of the same streets (viewer/src/street/). Null where nobody has laid out such photos, which one small file tells. */
export async function street(picture: HTMLImageElement, at: { lat: number; lon: number }, signal: AbortSignal, all?: Guess[]): Promise<Hint | null> {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return null;
  const { findStreet, release } = await import('../../../viewer/src/street/index');
  try {
    const r = await findStreet({ picture, places: all ? all.slice(0, 2).map(({ lat, lon, radius }) => ({ lat, lon, radius: Math.min(TOWN, Math.max(1, 1.3 * radius)) })) : [{ ...at, radius: TOWN }], data: DATA, signal });
    console.debug('street:', r.sure, JSON.stringify(r.took), Math.round(r.bytes / 1e6), 'MB', JSON.stringify(r.spots.map(({ lat, lon, error, points }) => ({ lat, lon, error, points }))));
    return r.sure === 'no' || !r.spots.length ? null : { by: 'street', spots: r.spots.map((s): Guessed => ({ ...s, from: 'street' })), sure: r.sure };
  } finally { release(); }
}

/** An AI's places as they are, before anything here has looked at them. */
export const said = (all: Guess[]): Hint => ({ by: 'ai', sure: 'maybe', spots: all.map((g): Guessed => ({ lat: g.lat, lon: g.lon, error: g.radius * 1000, name: g.name, bearing: g.bearing, within: g.within, ...(g.once ? { once: true } : {}), ...(g.radius <= 0.05 ? { from: 'map' as const } : {}) })) });
/** What all three say together: a street or a line of hills that fits for certain, else the most exact of what may be. */
export async function hint(picture: HTMLImageElement, at: { lat: number; lon: number }, across: number | null, signal: AbortSignal, all?: Guess[], eyed?: Eyed): Promise<Hint | null> {
  // (side by side: the streets answer sooner, and where they know anything it is a town, whose houses tell more than its hills)
  const enough = new AbortController(), none = (e: unknown): null => { if (signal.aborted) throw e; return null; };
  const told = said(all ?? []).spots;
  // (read off a map to some meters: neither knows it better, and the buildings there are looked at at once)
  if (all && all[0].radius <= 0.1) return { by: 'ai', spots: told, sure: 'maybe' };
  const land_ = hills(picture, at, across, AbortSignal.any([signal, enough.signal]), all, eyed).catch(none);
  land_.catch(() => undefined);
  const streets = await street(picture, at, signal, all).catch(none);
  if (streets) { enough.abort(); return { ...streets, spots: [...streets.spots, ...told] }; }
  const land = await land_;
  if (land?.sure === 'yes' || !all) return land;
  if (!land) return { by: 'ai', spots: told, sure: 'maybe' };
  return { ...land, spots: [...land.spots, ...told].slice(0, 6) };
}
