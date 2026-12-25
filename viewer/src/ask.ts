// ASKED FOR AGAIN: files over a line that now and then fails.
import { moved } from './sources';

export class Missing extends Error {}

/** A STORE THAT TAKES THE CALL AND SAYS NOTHING would keep a visitor waiting for good. While something is asked of it, a count goes up every five seconds and begins again with
 *  each of its answers; at `MUTE` of them all that waits for it is given up, and from then on it gets a third of the time until it answers once. (Counted, not timed: a worker that was
 *  busy for a minute has not listened, which is no silence.) The site's own files are left to take their time. */
const MUTE = 9;
interface Store { waiting: Set<AbortController>; mute: number; silent: boolean }
const stores = new Map<string, Store>();
let clock: ReturnType<typeof setInterval> | null = null;
/** The store an address belongs to, each of its doors (draft/pmtiles.ts) for itself; null for the site. */
function store(url: string): Store | null {
  if (!/^https?:/.test(url) || typeof location === 'undefined' || url.startsWith(location.origin)) return null;
  const { host } = new URL(url);
  return stores.get(host) ?? (stores.set(host, { waiting: new Set(), mute: 0, silent: false }), stores.get(host)!);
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

/** What `read` makes of a file, asked for again if the line fails: one lost request among hundreds must not cost a visitor the whole place. `by`: under which address it is asked for, the first time and after each failure. */
export async function ask<T>(url: string, read: (r: Response) => Promise<T>, init: RequestInit = {}, by: (go: number) => string = () => url): Promise<T> {
  const at = await moved(url), from = store(at);
  for (let go = 0; ; go++) {
    const c = from && listen(from), stop = () => c?.abort(init.signal?.reason);
    init.signal?.addEventListener('abort', stop, { once: true });
    if (init.signal?.aborted) stop();
    try {
      const r = await fetch(at === url ? by(go) : at, c ? { ...init, signal: c.signal } : init);
      if (from) { from.mute = 0; from.silent = false; }
      if (r.status === 404 || r.status === 403) throw new Missing(`${url}: ${r.status}`);
      if (!r.ok) throw new Error(`${r.status}`);
      return await read(r);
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
