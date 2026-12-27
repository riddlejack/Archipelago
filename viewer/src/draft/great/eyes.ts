// SEVERAL EYES. A look at one photograph takes a third of a second of one processor (eye.ts), a cathedral is looked at a dozen times, and one after another that was half of all the
// time a copy took: 5.5 s of 11 at Lisbon's cathedral, 3.4 s at Milan's (an M5 Pro, 2026-12-26). While it went on the maker could do nothing else either. So a few look side by side, each in
// a worker of its own. It is the same net on the same kind of processor, and they say the same. Where there is little memory or few processors, or a worker can't be had, one looks as before.
import { ready, see as here } from './eye';
import type { Asked, Said } from './eye-worker';
import type { Seen } from './reading';

/** at the most: more than are asked for at once (facts.ts, four) would have nothing to do */
const MOST = 4;
/** how many there is room for, beside the page, the maker and whoever lines up the photo */
export function room(n = navigator as { hardwareConcurrency?: number; deviceMemory?: number }): number {
  const cores = n.hardwareConcurrency || 2;
  return cores < 8 || (n.deviceMemory ?? 8) < 8 ? 0 : Math.min(MOST, cores >> 1);
}

export interface Eyes { see(i: ImageBitmap): Promise<Seen | null>; close(): void }

/** They wake at once, so that the net is there when the first picture is. `from` the folder of the net, with its slash. */
export function eyes(from: string, most = room()): Eyes {
  type One = { w: Worker; asks: Map<number, { ok: (s: Seen | null) => void; no: (e: Error) => void }> };
  let id = 0, all: One[] = [], shut = false;
  const gone = (o: One, why: string): void => { all = all.filter((x) => x !== o); o.w.terminate(); for (const a of o.asks.values()) a.no(new Error(why)); o.asks.clear(); };
  const ask = (o: One, picture?: ImageBitmap): Promise<Seen | null> => new Promise((ok, no) => {
    o.asks.set(++id, { ok, no });
    o.w.postMessage({ id, from, picture } satisfies Asked); // (a copy: its colors are still to be measured here)
  });
  const one = (): One | null => {
    try {
      const o: One = { w: new Worker(new URL('./eye-worker.ts', import.meta.url), { type: 'module' }), asks: new Map() };
      o.w.onmessage = ({ data: s }: MessageEvent<Said>) => { const a = o.asks.get(s.id); o.asks.delete(s.id); if (s.failed) a?.no(new Error(s.failed)); else a?.ok(s.seen ?? null); };
      o.w.onerror = () => gone(o, 'it could not begin');
      all.push(o);
      return o;
    } catch { return null; }
  };
  // (the first fetches the net, and the others have it from the browser's own store)
  const first = most > 1 ? one() : null;
  if (first) void ask(first).then(() => { if (!shut) for (let k = 1; k < most; k++) { const o = one(); if (o) void ask(o).catch(() => gone(o, 'it could not begin')); } }).catch(() => gone(first, 'it could not begin'));
  else void ready(from).catch(() => undefined);
  return {
    async see(i) {
      const o = all.reduce<One | null>((a, b) => (!a || b.asks.size < a.asks.size ? b : a), null);
      if (o) try { return await ask(o, i); } catch { if (shut) return null; }
      return here(i, from);
    },
    close() { shut = true; for (const o of [...all]) gone(o, 'no longer asked for'); },
  };
}
export { willing } from './eye';
