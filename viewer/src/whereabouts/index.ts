// WHERE A PHOTO OF OPEN COUNTRY WAS TAKEN, from the line its hills, islands and coast draw against the sky. Given a few places it may be (circles of some tens
// of kilometres), it finds the spot in them, which way the photo looks and how wide, all in the visitor's browser: the photo goes nowhere.
//
//   const { spots, sure } = await findSpot({ picture, places: [{ lat, lon, radius: 25, chance: 0.6 }, …], skyline: (await readPhoto(picture, net)).skyline });
//
// `sure` is 'yes' where one spot fits far better than every other in all the places, 'maybe' where it is ahead by a little (show the spots and let the person
// choose), 'no' where nothing stands out: flat country, a street, a forest. Then the spots are only the best of nothing. Places that come
// with `near` are held to it: a 'maybe' then only makes the likeliest place more exact, so on 'no' keep that place and on the others take the first spot.
import Finder from './finder?worker';
import type { Ask, Word } from './finder';
import type { Place, Spot as Whole } from './search';
import type { Stretch } from './outline';
export type { Place } from './search';

export type Spot = Omit<Whole, 'fit' | 'score'> & { /** degrees from the top of the photo to its bottom */ vfov: number; /** degrees the bearing and `vfov` may be off, four times in five */ bearingError: number; vfovError: number; /** metres above the sea */ eye: number;
  /** the line the land draws in the photo from there, for the first three spots: rows as shares of the photo's height, at even steps from its left side to its right */ ridge?: number[] };
export interface Answer { spots: Spot[]; sure: 'yes' | 'maybe' | 'no'; /** milliseconds since the start at which each step was done */ took: Record<string, number>; /** whether the graphics card did it */ card: boolean;
  /** the edge of the sky in the photo that was held against the land, told as `ridge` is; null: left out */ read: (number | null)[] }
type Picture = ImageBitmap | ImageData | HTMLImageElement | HTMLCanvasElement;
export interface FindSpot {
  /** upright (createImageBitmap turns it by itself) */
  picture: Picture; places: Place[];
  /** degrees across the photo's long side, where its file says so */
  across?: number | null;
  /** or what somebody thinks who looked at the photo: it may be a third off. Without it photos through a long lens (under some 25 degrees) are not found. */
  about?: number | null;
  /** the lowest row of the sky in each column of the photo, NaN where there is none (lineup's readPhoto); without it the edge is looked for here, which trees and clouds mislead sooner */
  skyline?: ArrayLike<number> | null;
  /** where the sky ends at far land (hills, coast, islands), and not at trees, roofs, wires or clouds, as somebody who looked at the photo says: from and to, shares of its
   *  width. Everything else is left out. Clouds and trees are what most often leads this astray. */
  land?: Stretch[];
  /** better still, that edge traced by eye: points as shares of the photo's width and height, one list for each unbroken stretch. It is moved to the sharpest edge close by. */
  line?: [number, number][][];
  /** the site's data folder (sources.ts) */
  data?: string;
  signal?: AbortSignal; onStep?: (part: number) => void; /** false: without the graphics card */ card?: boolean;
}

/** Longer sides than this only cost time. */
const LARGE = 1024;
function pixels(p: Picture): Ask['photo'] {
  const w0 = p instanceof HTMLImageElement ? p.naturalWidth : p.width, h0 = p instanceof HTMLImageElement ? p.naturalHeight : p.height, k = Math.min(1, LARGE / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  if (p instanceof ImageData && k === 1) return { data: p.data, w, h };
  const draw = (w: number, h: number, to: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; to(g); return c; };
  const from = p instanceof ImageData ? draw(w0, h0, (g) => g.putImageData(p, 0, 0)) : p;
  return { data: draw(w, h, (g) => g.drawImage(from, 0, 0, w, h)).getContext('2d')!.getImageData(0, 0, w, h).data, w, h };
}
/** A skyline told in another size of the photo, in this one's pixels. */
function sized(line: ArrayLike<number>, w: number, k: number): Float32Array {
  return Float32Array.from({ length: w }, (_, x) => line[Math.min(line.length - 1, Math.floor(((x + 0.5) * line.length) / w))] * k);
}

export function findSpot({ picture, places, across, about, skyline, land, line, data, signal, onStep, card }: FindSpot): Promise<Answer> {
  return new Promise((yes, no) => {
    const stopped = () => new DOMException('stopped', 'AbortError');
    if (signal?.aborted) { no(stopped()); return; }
    const w = new Finder(), stop = () => { end(); no(stopped()); }, end = () => { w.terminate(); signal?.removeEventListener('abort', stop); };
    signal?.addEventListener('abort', stop, { once: true });
    w.onerror = (e) => { end(); no(new Error(e.message || 'the worker failed')); };
    const photo = pixels(picture), tall = photo.h / Math.max(photo.w, photo.h);
    w.onmessage = ({ data: d }: MessageEvent<Word>) => {
      if ('part' in d) { onStep?.(d.part); return; }
      end();
      if ('error' in d) { no(new Error(d.error)); return; }
      yes({ sure: d.found.sure, took: d.took, card: d.card, read: d.read, spots: d.found.spots.map(({ fit, score, ...s }, i) => ({ ...s, ridge: d.ridges[i], eye: fit.eye, vfov: (2 * Math.atan(tall / fit.focal) * 180) / Math.PI, bearingError: across ? 3 : 5, vfovError: across ? 1 : 5 })) });
    };
    w.postMessage({ photo, places, guess: about && !across ? 1 / Math.tan((about * Math.PI) / 360) : undefined, land, line, data, card, lens: across ? 1 / Math.tan((across * Math.PI) / 360) : undefined, skyline: skyline ? sized(skyline, photo.w, photo.w / skyline.length) : null } satisfies Ask);
  });
}
