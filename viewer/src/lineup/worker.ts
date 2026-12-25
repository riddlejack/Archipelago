// The finding runs here, beside the page, so that the page stays smooth meanwhile.
import { nearness, warm } from './net';
import { type Picture, reading } from './reading';
import { find } from './run';
import type { Guess, Scene } from './types';

export type Ask = { id: number; what: 'warm'; net: string } | { id: number; what: 'read'; photo: Picture; net: string | null } | { id: number; what: 'find'; photo: Picture; scene: Scene; guess: Guess; net: string | null } | { id: number; what: 'stop' };
const stopped = new Set<number>(), read = new Map<string, Promise<{ near: Float32Array; w: number; h: number } | null>>();
/** The same photo is asked for twice (to be read, then to be found): the network looks once. */
const depth = (p: Picture, net: string) => {
  let k = p.w * 31 + p.h; for (let i = 0; i < p.data.length; i += 997) k = (k * 33 + p.data[i]) >>> 0;
  const key = `${p.w}x${p.h}.${k}`; if (!read.has(key)) { read.clear(); read.set(key, nearness(p, net).catch(() => null)); } return read.get(key)!;
};
onmessage = async ({ data: q }: MessageEvent<Ask>) => {
  const say = (m: object) => postMessage({ id: q.id, ...m });
  try {
    if (q.what === 'stop') { stopped.add(q.id); return; }
    if (q.what === 'warm') { await warm(q.net); say({ done: true }); return; }
    if (q.what === 'read') { say({ done: reading(q.photo, q.net ? await depth(q.photo, q.net) : null) }); return; }
    const { net } = q;
    say({ done: await find(q.photo, q.scene, q.guess, { depth: net ? (p) => depth(p, net) : undefined, stopped: () => stopped.has(q.id), onStep: (step, part, now) => say({ step, part, now }) }) });
  } catch (e) { say({ failed: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }); }
};
