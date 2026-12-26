// ASKED FOR AGAIN: files over a line that now and then fails.
import { moved } from './sources';

export class Missing extends Error {}

/** A STORE THAT TAKES THE CALL AND SAYS NOTHING would keep a visitor waiting for good. While something is asked of it, a count goes up every five seconds and begins again with
 *  each of its answers. At `HUSH` of them all that waits for it is asked for once more: a line that was gone for a moment, as when a laptop changes its network, loses every question
 *  that was under way, and nobody ever answers those. At `MUTE` it is given up, and from then on the store gets a third of the time until it answers once. (Counted, not timed: a worker
 *  that was busy for a minute has not listened, which is no silence.) The site's own files are left to take their time. */
const HUSH = 2, MUTE = 9;
class Again extends Error {}
interface Store { waiting: Set<AbortController>; mute: number; silent: boolean; /** all was asked for a second time, and nothing has come whole since */ second: boolean; /** milliseconds its last answers took, whole */ took: number[] }
const stores = new Map<string, Store>();
let clock: ReturnType<typeof setInterval> | null = null;
/** The store an address belongs to, each of its doors (draft/pmtiles.ts) for itself; null for the site. */
function store(url: string): Store | null {
  if (!/^https?:/.test(url) || typeof location === 'undefined' || url.startsWith(location.origin)) return null;
  const { host } = new URL(url);
  return stores.get(host) ?? (stores.set(host, { waiting: new Set(), mute: 0, silent: false, second: false, took: [] }), stores.get(host)!);
}
function listen(s: Store): AbortController {
  const c = new AbortController();
  if (!s.waiting.size) s.mute = 0;
  s.waiting.add(c);
  clock ??= setInterval(() => {
    let any = 0;
    for (const t of stores.values()) {
      any += t.waiting.size;
      if (!t.waiting.size || ++t.mute < (t.silent ? MUTE / 3 : t.second ? MUTE : HUSH)) continue;
      const again = !t.silent && !t.second;
      t.mute = 0;
      if (again) t.second = true; else t.silent = true;
      for (const w of t.waiting) w.abort(again ? new Again('no answer yet') : new Error('no answer, 504'));
    }
    if (!any && clock) { clearInterval(clock); clock = null; }
  }, 5000);
  return c;
}

/** ONE IN A HUNDRED ANSWERS TAKES TEN TIMES AS LONG AS THE REST, and everybody waits for the last tile. What takes `LATE` times as long as the store's quicker answers do, and more than a second, is asked for
 *  once more beside it, by another door, and a third time if that is late as well; whichever is here first counts. (By the same one it would stand behind the first in the browser's own store, which lets nobody else ask for what is on its way.)
 *  A slow line has slow answers all along, and asks for nothing twice. A store that has said too little to tell is judged by the others, and before any has answered `UNTOLD` milliseconds are enough:
 *  on Jack's MacBook one lost question of a store's first four kept a suburb waiting for its heights for five seconds, and Soho for its colors for six (2026-12-25). */
const LATE = 4, UNTOLD = 1500;
/** what an answer that was in no way held up takes: one of the quicker ones, for in a chain of late ones every other is late */
const quick = (l: number[]): number => [...l].sort((a, b) => a - b)[l.length >> 2];
function usual(from: Store): number {
  if (from.took.length >= 4) return LATE * quick(from.took);
  const all = [...stores.values()].flatMap((s) => s.took);
  return all.length >= 4 ? LATE * quick(all) : UNTOLD;
}
async function sooner<T>(one: (signal: AbortSignal | undefined, beside: number) => Promise<T>, from: Store | null, signal: AbortSignal | undefined): Promise<T> {
  if (!from) return one(signal, 0);
  const each = [0, 1, 2].map(() => new AbortController()), stop = () => each.forEach((c) => c.abort(signal?.reason));
  signal?.addEventListener('abort', stop, { once: true });
  if (signal?.aborted) stop();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const go = async (beside: number): Promise<T> => { // (each is timed by itself: one that was asked for late is no slow answer)
    const t0 = performance.now(), got = await one(each[beside].signal, beside);
    from.took.push(performance.now() - t0);
    if (from.took.length > 16) from.took.shift();
    return got;
  };
  const first = go(0);
  try {
    const wait = Math.max(1000, usual(from));
    // (the third for the case that the second is late as well; one that fails leaves it to the others)
    return await Promise.race([first, ...[1, 2].map((k) => new Promise<T>((done, no) => { timers.push(setTimeout(() => void go(k).then(done, () => void first.then(done, no)), wait * k)); }))]);
  } finally {
    timers.forEach(clearTimeout);
    signal?.removeEventListener('abort', stop);
    stop();
  }
}

/** What `read` makes of a file, asked for again if the line fails: one lost request among hundreds must not cost a visitor the whole place. `by`: under which address it is asked for, the first time and after each failure, and `beside` one that is late. */
export async function ask<T>(url: string, read: (r: Response) => Promise<T>, init: RequestInit = {}, by: (go: number, beside?: number) => string = () => url): Promise<T> {
  const at = await moved(url), from = store(at);
  for (let go = 0; ; go++) {
    const c = from && listen(from), stop = () => c?.abort(init.signal?.reason);
    init.signal?.addEventListener('abort', stop, { once: true });
    if (init.signal?.aborted) stop();
    try {
      const got = await sooner(async (signal, beside) => {
        const to = at === url ? by(go, beside) : at, r = await fetch(to, { ...init, ...(signal ? { signal } : {}), ...(beside && to === (at === url ? by(go) : at) ? { cache: 'no-store' as const } : {}) });
        if (from) { from.mute = 0; from.silent = false; }
        if (r.status === 404 || r.status === 403) throw new Missing(`${url}: ${r.status}`);
        if (!r.ok) throw new Error(`${r.status}`);
        return read(r);
      }, from, c?.signal);
      if (from) from.second = false;
      return got;
    } catch (e) {
      if (e instanceof Missing || init.signal?.aborted) throw e;
      if (c?.signal.aborted) { if (c.signal.reason instanceof Again) continue; throw e; }
      if (go > 2) throw new Error(`${url}: ${(e as Error).message}`);
      await new Promise((f) => setTimeout(f, 300 * 3 ** go));
    } finally {
      init.signal?.removeEventListener('abort', stop);
      if (from && c) { from.mute = 0; from.waiting.delete(c); }
    }
  }
}
export const json = <T>(url: string): Promise<T> => ask(url, (r) => r.json() as Promise<T>);
/** An answer whole, as a blob. A big one by way of the page's own memory: with little room left on a disk Chrome gives up an answer of over ten megabytes that it is asked to make a blob of, each time anew, and
 *  its owner could not open a great city at all (12 MB of Delft's houses, on a disk with 2.5 GB free). */
export async function blob(r: Response): Promise<Blob> {
  const size = +(r.headers.get('content-length') ?? 0), packed = r.headers.get('content-encoding');
  return size && !packed && size < 2e6 ? r.blob() : new Blob([await r.arrayBuffer()], { type: r.headers.get('content-type') ?? '' });
}
export const bytes = (url: string): Promise<ArrayBuffer> => ask(url, (r) => r.arrayBuffer());
