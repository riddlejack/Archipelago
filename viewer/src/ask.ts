// ASKED FOR AGAIN: files over a line that now and then fails.
import { moved } from './sources';

export class Missing extends Error {}

/** A STORE THAT TAKES THE CALL AND SAYS NOTHING would keep a visitor waiting for good. While something is asked of it, a count goes up every five seconds and begins again with
 *  each of its answers; at `MUTE` of them all that waits for it is given up, and from then on it gets a third of the time until it answers once. (Counted, not timed: a worker that was
 *  busy for a minute has not listened, which is no silence.) The site's own files are left to take their time. */
const MUTE = 9;
interface Store { waiting: Set<AbortController>; mute: number; silent: boolean; /** milliseconds its last answers took, whole */ took: number[] }
const stores = new Map<string, Store>();
let clock: ReturnType<typeof setInterval> | null = null;
/** The store an address belongs to, each of its doors (draft/pmtiles.ts) for itself; null for the site. */
function store(url: string): Store | null {
  if (!/^https?:/.test(url) || typeof location === 'undefined' || url.startsWith(location.origin)) return null;
  const { host } = new URL(url);
  return stores.get(host) ?? (stores.set(host, { waiting: new Set(), mute: 0, silent: false, took: [] }), stores.get(host)!);
}
function listen(s: Store): AbortController {
  const c = new AbortController();
  if (!s.waiting.size) s.mute = 0;
  s.waiting.add(c);
  clock ??= setInterval(() => {
    let any = 0;
    for (const t of stores.values()) {
      any += t.waiting.size;
      if (!t.waiting.size || ++t.mute < (t.silent ? MUTE / 3 : MUTE)) continue;
      t.mute = 0; t.silent = true;
      for (const w of t.waiting) w.abort(new Error('no answer, 504'));
    }
    if (!any && clock) { clearInterval(clock); clock = null; }
  }, 5000);
  return c;
}

/** ONE IN A HUNDRED ANSWERS TAKES TEN TIMES AS LONG AS THE REST, and everybody waits for the last tile. What takes `LATE` times as long as the store's answers usually do, and more than a second, is asked for
 *  once more beside it, and whichever is here first counts. A slow line has slow answers all along, and asks for nothing twice. */
const LATE = 4;
async function sooner<T>(one: (signal: AbortSignal | undefined) => Promise<T>, from: Store | null, signal: AbortSignal | undefined): Promise<T> {
  if (!from) return one(signal);
  const t0 = performance.now(), known = from.took.length >= 4 ? [...from.took].sort((a, b) => a - b)[from.took.length >> 1] : null, both = [new AbortController(), new AbortController()], stop = () => both.forEach((c) => c.abort(signal?.reason));
  signal?.addEventListener('abort', stop, { once: true });
  if (signal?.aborted) stop();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = one(both[0].signal);
  try {
    const got = await (known === null ? first : Promise.race([first, new Promise<T>((done, no) => { timer = setTimeout(() => void one(both[1].signal).then(done, () => void first.then(done, no)), Math.max(1000, LATE * known)); })]));
    from.took.push(performance.now() - t0);
    if (from.took.length > 16) from.took.shift();
    return got;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    stop();
  }
}

/** What `read` makes of a file, asked for again if the line fails: one lost request among hundreds must not cost a visitor the whole place. `by`: under which address it is asked for, the first time and after each failure. */
export async function ask<T>(url: string, read: (r: Response) => Promise<T>, init: RequestInit = {}, by: (go: number) => string = () => url): Promise<T> {
  const at = await moved(url), from = store(at);
  for (let go = 0; ; go++) {
    const c = from && listen(from), stop = () => c?.abort(init.signal?.reason);
    init.signal?.addEventListener('abort', stop, { once: true });
    if (init.signal?.aborted) stop();
    try {
      return await sooner(async (signal) => {
        const r = await fetch(at === url ? by(go) : at, signal ? { ...init, signal } : init);
        if (from) { from.mute = 0; from.silent = false; }
        if (r.status === 404 || r.status === 403) throw new Missing(`${url}: ${r.status}`);
        if (!r.ok) throw new Error(`${r.status}`);
        return read(r);
      }, from, c?.signal);
    } catch (e) {
      if (e instanceof Missing || init.signal?.aborted || c?.signal.aborted) throw e;
      if (go > 2) throw new Error(`${url}: ${(e as Error).message}`);
      await new Promise((f) => setTimeout(f, 300 * 3 ** go));
    } finally {
      init.signal?.removeEventListener('abort', stop);
      if (from && c) { from.mute = 0; from.waiting.delete(c); }
    }
  }
}
export const json = <T>(url: string): Promise<T> => ask(url, (r) => r.json() as Promise<T>);
export const bytes = (url: string): Promise<ArrayBuffer> => ask(url, (r) => r.arrayBuffer());
