// The whole finding, step after step, in one place: called by the worker, and by the tests without one.
import { type View } from './camera';
import { Draw } from './draw';
import { Finder, type Found } from './find';
import { type Picture, reading } from './reading';
import type { Guess, Lined, Placed, Scene } from './types';

export interface Steps { depth?: (p: Picture) => Promise<{ near: Float32Array; w: number; h: number } | null>; onStep?: (name: string, done: number, now?: Placed) => void; stopped?: () => boolean; rest?: () => Promise<void> }
const turned = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** The likeliest that are not the same place and direction over again. */
function apart(all: Found[], most: number, metres: number, degrees: number): Found[] {
  const out: Found[] = [];
  for (const f of all) { if (out.length >= most) break; if (!out.some((o) => Math.hypot(o.view[0] - f.view[0], o.view[2] - f.view[2]) < metres && turned(o.view[3], f.view[3]) < degrees)) out.push(f); }
  return out;
}
export async function find(photo: Picture, scene: Scene, guess: Guess, by: Steps = {}, kept?: Draw): Promise<Lined> {
  const seconds: Record<string, number> = {}; let last = performance.now();
  const tick = (name: string) => { const t = performance.now(); seconds[name] = (seconds[name] ?? 0) + (t - last) / 1000; last = t; };
  const rest = by.rest ?? (() => new Promise<void>((r) => setTimeout(r)));
  const depth = by.depth ? await by.depth(photo).catch(() => null) : null; tick('network');
  const read = reading(photo, depth), draw = kept ?? new Draw(scene, [guess.x, guess.z]); tick('ready');
  try {
    const f = new Finder(draw, scene, photo, read, guess), placed = (v: View): Placed => ({ position: [v[0], v[1], v[2]], yaw: ((v[3] % 360) + 360) % 360, pitch: v[4], roll: v[5], vfov: f.vfov(v) }); tick('tilt');
    const go = async <T>(g: Generator<number, T>, name: string): Promise<T> => { for (;;) { const s = g.next(); if (s.done) { tick(name); return s.value; } by.onStep?.(name, s.value); await rest(); if (by.stopped?.()) throw new DOMException('stopped', 'AbortError'); } };
    const seen = await go(f.around(f.spots()), 'around'), picks = apart(seen, 12, Math.min(30, Math.max(5, guess.error / 2)), 12);
    if (!picks.length) throw new Error('nothing to stand on there');
    by.onStep?.('around', 1, placed(picks[0].view));
    const order = (a: Found[]) => a.sort((p, q) => q.score - p.score), alike = (v: View[]) => f.alike(v), wide = Math.min(9, Math.max(3, guess.error / 2));
    let best = order(await go(f.climb(picks.map((p) => p.view), 9, [wide, 3, 1, 0.08], alike), 'climb'));
    best = order(await go(f.climb(apart(best, 5, 4, 5).map((p) => p.view), 14, [wide * 0.55, 1.8, 0.7, 0.05], alike), 'climb'));
    by.onStep?.('climb', 1, placed(best[0].view));
    const lead = apart(best, 3, 4, 5), rough = lead.map((l) => l.score);
    let sharp = await go(f.climb(lead.map((l) => l.view), 11, [2.5, 0.8, 0.5, 0.03], (v) => f.along(v, 5), 3), 'lines');
    sharp = await go(f.climb(sharp.map((l) => l.view), 9, [0.8, 0.25, 0.2, 0.01], (v) => f.along(v, 2), 3), 'lines');
    const views = sharp.map((s) => s.view), shape = f.alike(views), line = f.along(views, 2), sum = views.map((_, i) => shape[i] + (line[i] > 0.2 ? line[i] : -0.5)), top = sum.map((_, i) => i).sort((a, b) => sum[b] - sum[a]), a = top[0], lone = top.length < 2 ? 1 : sum[a] - sum[top[1]];
    const good = depth ? 1.85 : 1.6, sure = shape[a] > good && line[a] > 0.3 && lone > 0.12 ? 'yes' : shape[a] > good - 0.25 && line[a] > 0.2 ? 'maybe' : 'no'; tick('judge'); void rough;
    seconds.drawings = f.drawn; seconds.millions = draw.drawn / 1e6; seconds.card = draw.busy;
    return { pose: placed(views[a]), sure, match: line[a], shape: shape[a], others: top.slice(1).map((i) => placed(views[i])), net: !!depth, seconds };
  } finally { if (!kept) draw.close(); }
}
