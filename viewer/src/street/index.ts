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
import type { RawCamera } from '../sight/find';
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

const next = <T>(go: () => Promise<T>): Promise<T> => { const mine = turn.then(go); turn = mine.catch(() => undefined); return mine; };
const ask = (p: Picture, data: string, places: Place[], sights: boolean, signal?: AbortSignal): Promise<Exclude<Word, { error: string }>> => new Promise((yes, no) => {
  const stopped = () => new DOMException('stopped', 'AbortError');
  if (signal?.aborted) { no(stopped()); return; }
  const w = (worker ??= new Finder()), end = () => { signal?.removeEventListener('abort', stop); w.onmessage = w.onerror = null; }, stop = () => { end(); release(); no(stopped()); };
  signal?.addEventListener('abort', stop, { once: true });
  w.onerror = (e) => { end(); release(); no(new Error(e.message || 'the worker failed')); };
  w.onmessage = ({ data: d }: MessageEvent<Word>) => { end(); if ('error' in d) no(new Error(d.error)); else yes(d); };
  const wide = p instanceof HTMLImageElement ? p.naturalWidth : p.width, high = p instanceof HTMLImageElement ? p.naturalHeight : p.height, k = 384 / Math.min(wide, high), a = Math.round(wide * k), b = Math.round(high * k), l = 640 / Math.max(wide, high), of32 = (v: number): number => Math.max(32, Math.round((v * l) / 32) * 32);
  const at = (folder: string): string => new URL(folder, new URL(data, location.href)).href, m: Ask = { print: look(p, a, b, Math.min(a, 640), Math.min(b, 640)), points: look(p, of32(wide), of32(high)), places, from: at('street/'), machine: new URL(machine, location.href).href, size: [wide * l, high * l], ...(sights ? { sights: at('sight/') } : {}) };
  w.postMessage(m, [m.print.data.buffer, m.points.data.buffer]);
});

export const findStreet = ({ picture, places, data, signal }: FindStreet): Promise<Answer> => next(async () => {
  const d = await ask(picture, data, places, false, signal) as Extract<Word, { spots: unknown }>, best = d.spots[0];
  return { sure: !best || best.points < FEW ? 'no' : best.points < MANY ? 'maybe' : 'yes', took: d.took, bytes: d.bytes, spots: d.spots.map(({ weight, spread, ...s }) => ({ ...s, error: s.points >= MANY ? 50 : s.points >= FEW ? 120 : 500 })) };
});

/** The photo's very camera, if it shows one of the world's much photographed sights: no town needs to be known. */
export interface Sighted { lat: number; lon: number; /** metres above the ground most who photograph the sight stand on (not the ground at this very spot, and not the sea) */ up: number; bearing: number; pitch: number; roll: number; /** degrees, from the top of the photo to its foot */ vfov: number; /** metres it may be off, two times in three */ error: number; /** 'maybe': the page asks before it believes it */ sure: 'yes' | 'maybe' | 'no'; sight: string; points: number; credit: Credit[] }
export const findSight = ({ picture, data, signal }: Omit<FindStreet, 'places'>): Promise<{ camera: Sighted | null; /** this site has no sights, or not the networks for them: the photo was not looked at */ lacks?: true; took: Record<string, number>; bytes: number; /** what the sums said, for tests */ raw: RawCamera | null }> => next(async () => {
  const d = await ask(picture, data, [], true, signal) as Extract<Word, { camera: unknown }>, c = d.camera, wide = picture instanceof HTMLImageElement ? picture.naturalWidth : picture.width, high = picture instanceof HTMLImageElement ? picture.naturalHeight : picture.height;
  if (!c || c.first < 14) return { camera: null, ...(d.lacks ? { lacks: d.lacks } : {}), took: d.took, bytes: d.bytes, raw: c };
  return { camera: { lat: c.lat, lon: c.lon, up: c.up, bearing: c.bearing, pitch: c.pitch, roll: c.roll, vfov: (2 * Math.atan((high / Math.max(wide, high)) / 2 / c.focal) * 180) / Math.PI, error: Math.hypot(3 * c.loose, c.tied, 2), sure: c.near >= 80 || c.loose >= 10 || c.rival >= 0.75 ? 'no' : c.first >= 30 ? 'yes' : 'maybe', sight: c.sight, points: c.points, credit: c.credit }, took: d.took, bytes: d.bytes, raw: c };
});
/** Points in common below which nothing is said, and from which it is the right street. In Chicago, 70 photos of streets that are not in the index had 14 at most; of 103
 *  that belong there 63 had 16 or more. From 45 on, 30 of 32 were right within 100 m. */
const FEW = 16, MANY = 45;
