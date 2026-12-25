// The whole finding, step after step, in one place: called by the worker, and by the tests without one.
import { type View } from './camera';
import { AWAY, Draw } from './draw';
import { Finder, type Found } from './find';
import { type Picture, reading } from './reading';
import type { Guess, Lined, Placed, Scene } from './types';

export interface Steps { depth?: (p: Picture) => Promise<{ near: Float32Array; w: number; h: number } | null>; onStep?: (name: string, done: number, now?: Placed) => void; stopped?: () => boolean; rest?: () => Promise<void>; plan?: typeof PLAN }
/** How many views are climbed from, how far apart they are, and for both climbs how many cameras a round and how many rounds. */
const PLAN = { starts: 14, metres: 9, first: [10, 8], second: [6, 12, 12] };
/** So many meters to each side the best camera is tried again; and by how much the fit drops there where the spot is just about told (measured on 29 finds in Chicago: 0.1 or less where the
 *  camera was 27 to 48 m off, 0.2 to 1 where it was right). */
const SLIDE = 25, DROP = 0.17;
/** Lets waiting messages in. A timer would cost 4 ms each time. */
function breath(): () => Promise<void> { const { port1, port2 } = new MessageChannel(); let on: (() => void) | null = null; port1.onmessage = () => { on?.(); on = null; }; return () => new Promise<void>((r) => { on = r; port2.postMessage(0); }); }
const turned = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** The likeliest that are not the same place and direction over again. */
function apart(all: Found[], most: number, metres: number, degrees: number): Found[] {
  const out: Found[] = [];
  for (const f of all) { if (out.length >= most) break; if (!out.some((o) => Math.hypot(o.view[0] - f.view[0], o.view[2] - f.view[2]) < metres && turned(o.view[3], f.view[3]) < degrees)) out.push(f); }
  return out;
}
/** The browser may take the card away in the middle (Safari does at times): then all is drawn anew, once. */
export async function find(photo: Picture, scene: Scene, guess: Guess, by: Steps = {}, kept?: Draw): Promise<Lined> {
  try { return await search(photo, scene, guess, by, kept); } catch (e) { if (kept || !(e instanceof Error) || e.message !== AWAY) throw e; const l = await search(photo, scene, guess, by); l.seconds.again = 1; return l; }
}
async function search(photo: Picture, scene: Scene, guess: Guess, by: Steps, kept?: Draw): Promise<Lined> {
  const seconds: Record<string, number> = {}; let last = performance.now();
  const tick = (name: string) => { const t = performance.now(); seconds[name] = (seconds[name] ?? 0) + (t - last) / 1000; last = t; };
  const rest = by.rest ?? breath();
  const depth = by.depth ? await by.depth(photo).catch(() => null) : null; tick('network');
  const read = reading(photo, depth), draw = kept ?? new Draw(scene, [guess.x, guess.z]); tick('ready');
  try {
    const f = new Finder(draw, scene, photo, read, guess), placed = (v: View): Placed => ({ position: [v[0], v[1], v[2]], yaw: ((v[3] % 360) + 360) % 360, pitch: v[4], roll: v[5], vfov: f.vfov(v) }); tick('tilt');
    const go = async <T>(g: Generator<number, T>, name: string): Promise<T> => { for (;;) { const s = g.next(); if (s.done) { tick(name); return s.value; } by.onStep?.(name, s.value); await rest(); if (by.stopped?.()) throw new DOMException('stopped', 'AbortError'); } };
    const seen = await go(f.closer(await go(f.around(f.spots()), 'around'), 12, f.step), 'around'), { starts, metres, first, second } = by.plan ?? PLAN, picks = apart(seen, starts, Math.min(metres, Math.max(5, guess.error / 2)), 10);
    if (!picks.length) throw new Error('nothing to stand on there');
    by.onStep?.('around', 1, placed(picks[0].view));
    const order = (a: Found[]) => a.sort((p, q) => q.score - p.score), alike = (v: View[]) => f.alike(v, 4), wide = Math.min(9, Math.max(3, guess.error / 2));
    let best = order(await go(f.climb(picks.map((p) => p.view), first[1], [wide, 3, 1, 0.14], alike, 1, first[0]), 'climb'));
    by.onStep?.('climb', 0.5, placed(best[0].view));
    best = order(await go(f.climb(apart(best, second[0], 4, 5).map((p) => p.view), second[2], [wide * 0.55, 1.8, 0.7, 0.05], alike, 1, second[1]), 'climb'));
    by.onStep?.('climb', 1, placed(best[0].view)); const other = best.slice();
    const lead = apart(best, 4, 4, 5), both = (reach: number) => (v: View[]) => { const l = f.along(v, reach), a = f.alike(v, 2); return l.map((q, i) => 3 * q + a[i]); };
    let sharp = await go(f.climb(lead.map((l) => l.view), 11, [2.5, 0.8, 0.5, 0.03], both(5)), 'lines');
    by.onStep?.('lines', 0.5, placed(sharp.reduce((a, b) => (b.score > a.score ? b : a)).view));
    sharp = await go(f.climb(sharp.map((l) => l.view), 9, [0.8, 0.25, 0.2, 0.01], both(2)), 'lines');
    // Where all that is seen stands far off, a step forward looks like a longer lens, and the picture fits as well from somewhere else. So the best one is tried from
    // SLIDE meters off on each side: what is better there is taken, and how much worse it gets tells how far off the spot may be.
    const found = order(sharp)[0], round = f.aside(found.view, SLIDE), slid = !round.length ? [] : await go(f.climb(round, 8, [SLIDE * 0.15, 0.8, 0.5, 0.03], (v) => both(2)(v).map((s, i) => s - (Math.hypot(v[i][0] - found.view[0], v[i][2] - found.view[2]) < SLIDE * 0.75 ? 5 : 0))), 'slide');
    const drop = Math.abs(found.score - Math.max(...slid.map((l) => l.score), -9)), loose = Math.round(Math.min(60, SLIDE * Math.sqrt(DROP / Math.max(drop, 0.01))));
    const views = [...sharp, ...slid].map((s) => s.view), shape = f.alike(views), line = f.along(views, 2), sum = views.map((_, i) => shape[i] + 3 * line[i] - (line[i] < 0.12 ? 0.5 : 0)), top = sum.map((_, i) => i).sort((a, b) => sum[b] - sum[a]), a = top[0];
    tick('judge');
    // how much of what scored well looks the same way: the direction is often sure when the spot is not
    const votes = [...other.map((o) => [o.score - other[0].score, o.view[3]]), ...sum.slice(0, sharp.length).map((q, i) => [q - sum[a], views[i][3]])].map(([d, yaw]) => [Math.exp(d / 0.15), yaw]), agree = votes.reduce((t, [q, yaw]) => t + (turned(yaw, views[a][3]) < 10 ? q : 0), 0) / votes.reduce((t, [q]) => t + q, 0);
    // on fifty photos of Chicago 18 of 19 with a sum over 2.6 whose rivals all looked the same way were right, and no sum alone could tell. Lines alone never
    // make a 'yes': no right one had a shape under 1.77, and among white blocks one at 1.61 stood 35 m off
    const sure = depth && sum[a] > 2.6 && shape[a] > 1.7 && agree > 0.9 ? 'yes' : sum[a] > 2.2 && agree > 0.75 ? 'maybe' : 'no';
    seconds.drawings = f.drawn; seconds.millions = draw.drawn / 1e6; seconds.card = draw.busy;
    return { pose: placed(views[a]), sure, match: line[a], shape: shape[a], agree, loose, others: top.slice(1, 4).map((i) => placed(views[i])), net: !!depth, seconds };
  } finally { if (!kept) draw.close(); }
}
