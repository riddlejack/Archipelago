// WHERE IN A TOWN A PHOTO WAS TAKEN, from openly licensed photos of the same streets whose places are known. All in the visitor's browser: the photo goes nowhere,
// only small pieces of the index come here (locate/browser.py writes them).
//
//   const { spots, sure } = await findStreet({ picture, places: [{ lat, lon, radius: 1 }], data: 'data/' });
//
// It answers with at most three spots, each some tens of metres, for people or lineUp to choose from. Many people give their photo the place of what it shows, not of
// where they stood, so many points in common prove the right building and not the right corner: 'yes' means within a hundred metres nine times in ten, never that
// this is the very spot. With 'no' the spots are only the most alike of what there is. A place without an
// index is told by one small file, before anything else is fetched.
import machine from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import Finder from './finder?worker';
import type { Ask, Credit, Look, Word } from './finder';
import type { Place } from './sums';
export type { Place } from './sums';
export type { Credit } from './finder';

export interface Spot { lat: number; lon: number; /** metres, two times in three */ error: number; /** degrees clockwise from north, where it is known which way a photo it rests on looked; ten off at most in 15 of 18 */ bearing?: number; /** the photos it rests on, best first: name them wherever they are shown */ credit: Credit[]; /** how many points the best of them has in common with this photo */ points: number }
export interface Answer { spots: Spot[]; sure: 'yes' | 'maybe' | 'no'; /** milliseconds since the start at which each step was done */ took: Record<string, number>; /** fetched for this photo */ bytes: number }
type Picture = ImageBitmap | HTMLImageElement | HTMLCanvasElement;
export interface FindStreet { /** upright (createImageBitmap turns it by itself) */ picture: Picture; /** circles to look in, radius in kilometres */ places: Place[]; /** the site's data folder: the index is in its `street` */ data: string; signal?: AbortSignal }

/** The photo drawn w by h, or the middle of it, as the networks take it: red, green, blue, each 0 to 1. */
function look(p: Picture, w: number, h: number, w1 = w, h1 = h): Look {
  const c = document.createElement('canvas'); c.width = w1; c.height = h1;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(p, -Math.floor((w - w1) / 2), -Math.floor((h - h1) / 2), w, h);
  const d = g.getImageData(0, 0, w1, h1).data, n = w1 * h1, data = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) data[k * n + i] = d[4 * i + k] / 255;
  return { data, w: w1, h: h1 };
}

let worker: Worker | null = null, turn: Promise<unknown> = Promise.resolve();
/** Lets the networks and their memory go. The next photo loads them again. */
export function release(): void { worker?.terminate(); worker = null; }

export function findStreet(ask: FindStreet): Promise<Answer> {
  const mine = turn.then(() => search(ask));
  turn = mine.catch(() => undefined);
  return mine;
}
function search({ picture: p, places, data, signal }: FindStreet): Promise<Answer> {
  return new Promise((yes, no) => {
    const stopped = () => new DOMException('stopped', 'AbortError');
    if (signal?.aborted) { no(stopped()); return; }
    const w = (worker ??= new Finder()), end = () => { signal?.removeEventListener('abort', stop); w.onmessage = w.onerror = null; }, stop = () => { end(); release(); no(stopped()); };
    signal?.addEventListener('abort', stop, { once: true });
    w.onerror = (e) => { end(); release(); no(new Error(e.message || 'the worker failed')); };
    w.onmessage = ({ data: d }: MessageEvent<Word>) => {
      end();
      if ('error' in d) { no(new Error(d.error)); return; }
      const best = d.spots[0];
      yes({ sure: !best || best.points < FEW ? 'no' : best.points < MANY ? 'maybe' : 'yes', took: d.took, bytes: d.bytes, spots: d.spots.map(({ weight, spread, ...s }) => ({ ...s, error: s.points >= MANY ? 50 : s.points >= FEW ? 120 : 500 })) });
    };
    const wide = p instanceof HTMLImageElement ? p.naturalWidth : p.width, high = p instanceof HTMLImageElement ? p.naturalHeight : p.height, k = 384 / Math.min(wide, high), a = Math.round(wide * k), b = Math.round(high * k), l = 640 / Math.max(wide, high), of32 = (v: number): number => Math.max(32, Math.round((v * l) / 32) * 32);
    const m: Ask = { print: look(p, a, b, Math.min(a, 640), Math.min(b, 640)), points: look(p, of32(wide), of32(high)), places, from: new URL('street/', new URL(data, location.href)).href, machine: new URL(machine, location.href).href };
    w.postMessage(m, [m.print.data.buffer, m.points.data.buffer]);
  });
}
/** Points in common below which nothing is said, and from which it is the right street. In Chicago, 70 photos of streets that are not in the index had 14 at most; of 103
 *  that belong there 63 had 16 or more. From 45 on, 30 of 32 were right within 100 m. */
const FEW = 16, MANY = 45;
