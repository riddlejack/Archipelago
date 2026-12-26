// The finding runs here, beside the page, so that the page stays smooth meanwhile.
import type { Fields } from './lens';
import { beside, both, camera, kinds, nearness, under } from './net';
import { type Picture, reading } from './reading';
import { find } from './run';
import type { Guess, Reading, Scene } from './types';

export type Ask = { id: number; what: 'warm'; net: string } | { id: number; what: 'read'; photo: Picture; net: string | null } | { id: number; what: 'find'; photo: Picture; scene: Scene; guess: Guess; net: string | null } | { id: number; what: 'stop' };
const stopped = new Set<number>(), read = new Map<string, { depth: Promise<{ near: Float32Array; w: number; h: number } | null>; shows: Promise<NonNullable<Reading['shows']> | null>; lens: Promise<Fields | null> }>();
/** The same photo is asked for twice (to be read, then to be found): the networks look once. */
const seen = (p: Picture, net: string) => {
  let k = p.w * 31 + p.h; for (let i = 0; i < p.data.length; i += 997) k = (k * 33 + p.data[i]) >>> 0;
  const key = `${p.w}x${p.h}.${k}`; if (!read.has(key)) { read.clear(); const depth = nearness(p, net).catch(() => null), shows = depth.then(() => kinds(p, beside(net))).catch(() => null); read.set(key, { depth, shows, lens: shows.then(() => camera(p, under(net))).catch(() => null) }); } return read.get(key)!;
};
onmessage = async ({ data: q }: MessageEvent<Ask>) => {
  const say = (m: object) => postMessage({ id: q.id, ...m });
  try {
    if (q.what === 'stop') { stopped.add(q.id); return; }
    if (q.what === 'warm') { await both(q.net); say({ done: true }); return; }
    if (q.what === 'read') { const s = q.net ? seen(q.photo, q.net) : null; say({ done: reading(q.photo, s && await s.depth, s && await s.shows, s && await s.lens) }); return; }
    const { net } = q;
    say({ done: await find(q.photo, q.scene, q.guess, { depth: net ? (p) => seen(p, net).depth : undefined, shows: net ? (p) => seen(p, net).shows : undefined, lens: net ? (p) => seen(p, net).lens : undefined, stopped: () => stopped.has(q.id), onStep: (step, part, now) => say({ step, part, now }) }) });
  } catch (e) { say({ failed: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }); }
};
