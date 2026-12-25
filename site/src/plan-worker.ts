// Draws the map aside from the page. A city's streets take a tenth of a second and more to put down, and the globe has to go on moving meanwhile.
import latin from './fonts/libre-franklin-latin-wght-normal.woff2?url';
import more from './fonts/libre-franklin-latin-ext-wght-normal.woff2?url';
import type { MapTile, Theme } from './map-worker';
import { Plan, type View } from './plan';

export interface Drawn { id: number; picture: ImageBitmap | null; /** something is still coming up */ moving: boolean; /** there is land and water all over it */ whole: boolean }
export type PlanAsk = { add: string; theme: Theme; z: number; x: number; y: number; tile: MapTile | null } | { drop: string[] } | { id: number; view: View; r: number; calm: boolean };

const plan = new Plan(), fonts = (self as unknown as { fonts?: FontFaceSet }).fonts;
for (const [url, range] of [[latin, 'U+0000-00FF, U+2000-206F'], [more, 'U+0100-02BA, U+1E00-1E9F']]) try { void new FontFace('Franklin', `url(${url})`, { weight: '100 900', unicodeRange: range }).load().then((f) => fonts?.add(f), () => {}); } catch { /* the names stand in the browser's own letters */ }
let cv: OffscreenCanvas | null = null, g: OffscreenCanvasRenderingContext2D | null = null;
self.onmessage = (e: MessageEvent<PlanAsk>) => {
  const q = e.data;
  if ('add' in q) return plan.add(q.add, q, q.tile);
  if ('drop' in q) return plan.drop(q.drop);
  const w = Math.round(q.view.w * q.r), h = Math.round(q.view.h * q.r);
  if (!cv || cv.width !== w || cv.height !== h) { cv = new OffscreenCanvas(w, h); g = cv.getContext('2d', { willReadFrequently: true }); } // (put down by this worker itself: the graphics card has the globe to draw)
  let moving = false, picture: ImageBitmap | null = null;
  if (g) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); moving = plan.draw(g, q.r, q.view, q.calm); picture = cv.transferToImageBitmap(); }
  (self as unknown as Worker).postMessage({ id: q.id, picture, moving, whole: plan.ready(q.view) } satisfies Drawn, picture ? [picture] : []);
};
