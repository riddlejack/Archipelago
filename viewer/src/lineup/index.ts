// Finds the exact camera of an outdoor photo in a world whose place is roughly known. Everything happens in the visitor's browser.
//
//   const line = await lineUp({ picture, scene, guess, net: 'data/lineup/near.onnx', signal, onGuess });
//   aim(camera, line.pose)
//
// `scene` can be white blocks (outlines with a foot and a roof, and the ground as grids) or the triangles of a place that is open already.
import type { Ask } from './worker';
import type { Picture } from './reading';
import type { Guess, Lined, Placed, Reading, Scene } from './types';
export type { Grid, Guess, House, Lined, Placed, Reading, Scene, Solid } from './types';

/** Longer sides than this only cost time. */
const LARGE = 1024;
type Answer = { id: number; done?: unknown; failed?: string; step?: string; part?: number; now?: Placed };
let worker: Worker | null = null, count = 0;
const waiting = new Map<number, { yes: (v: never) => void; no: (e: Error) => void; step?: (a: Answer) => void }>();
function ask<T>(q: Record<string, unknown>, step?: (a: Answer) => void, signal?: AbortSignal): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const lost = (e: string) => { for (const w of waiting.values()) w.no(new Error(e)); waiting.clear(); worker?.terminate(); worker = null; };
    worker.onmessage = ({ data }: MessageEvent<Answer>) => { const w = waiting.get(data.id); if (!w) return; if (data.step) { w.step?.(data); return; } waiting.delete(data.id); if (data.failed) w.no(data.failed.startsWith('AbortError') ? new DOMException('stopped', 'AbortError') : new Error(data.failed)); else w.yes(data.done as never); };
    worker.onerror = (e) => lost(e.message || 'the worker failed');
  }
  const id = ++count, to = worker;
  return new Promise<T>((yes, no) => {
    if (signal?.aborted) { no(new DOMException('stopped', 'AbortError')); return; }
    waiting.set(id, { yes: yes as never, no, step }); to.postMessage({ id, ...q } as Ask);
    signal?.addEventListener('abort', () => { if (!waiting.delete(id)) return; to.postMessage({ id, what: 'stop' } as Ask); no(new DOMException('stopped', 'AbortError')); }, { once: true });
  });
}
/** The photo's pixels, no larger than is of use. Turn it upright first (createImageBitmap does by itself). */
function pixels(p: ImageBitmap | ImageData | HTMLImageElement | HTMLCanvasElement): Picture {
  const w0 = p instanceof HTMLImageElement ? p.naturalWidth : p.width, h0 = p instanceof HTMLImageElement ? p.naturalHeight : p.height, k = Math.min(1, LARGE / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  if (p instanceof ImageData && k === 1) return { data: p.data, w, h };
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high';
  if (p instanceof ImageData) { const d = document.createElement('canvas'); d.width = w0; d.height = h0; d.getContext('2d')!.putImageData(p, 0, 0); g.drawImage(d, 0, 0, w, h); } else g.drawImage(p, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, w, h };
}
/** The worker lies elsewhere than the page, so an address is made whole here. */
const whole = (net: string | null) => (net === null ? null : new URL(net, document.baseURI).href);
/** Fetches the network ahead of time: call it as soon as somebody reaches for a photo. */
export const warmUp = (net: string): Promise<void> => ask<void>({ what: 'warm', net: whole(net) });
/** Lets go of the network, its worker and its place on the graphics card, once nothing more is looked for. The next call starts anew. */
export function release(): void { for (const w of waiting.values()) w.no(new DOMException('stopped', 'AbortError')); waiting.clear(); worker?.terminate(); worker = null; }
/** Sky, skyline and what is near, before any place is known. */
export const readPhoto = (picture: Parameters<typeof pixels>[0], net: string | null, signal?: AbortSignal): Promise<Reading> => ask<Reading>({ what: 'read', photo: pixels(picture), net: whole(net) }, undefined, signal);
export interface LineUp {
  picture: Parameters<typeof pixels>[0]; scene: Scene; guess: Guess;
  /** where the depth network lies (tools/network.mjs fetches it); without it, sky and edges have to do */
  net?: string | null;
  signal?: AbortSignal;
  /** cameras on the way: the first after a second or so, good enough to glide toward */
  onGuess?: (pose: Placed) => void;
  onStep?: (step: string, part: number) => void;
}
export function lineUp({ picture, scene, guess, net = null, signal, onGuess, onStep }: LineUp): Promise<Lined> {
  return ask<Lined>({ what: 'find', photo: pixels(picture), scene, guess, net: whole(net) }, (a) => { onStep?.(a.step!, a.part!); if (a.now) onGuess?.(a.now); }, signal);
}
