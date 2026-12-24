// The worker a draft is made in.
import '../hypot';
import type { Aside } from './ground';
import type { Done, Task } from './hand';
import Hand from './hand?worker';
import { picture, raise } from './helper';
import { make, type Made, type Step } from './make';
import type { Part } from './plot';

export type Ask = { lat: number; lon: number; data: string; half?: boolean; name?: string; /** what people have told of spots there */ stories?: { title: string; text: string; lat: number; lon: number }[] };
export type Word = { step: Step } | { made: Made } | { error: string };
const post = (w: Word, give: Transferable[] = []): void => (self as unknown as Worker).postMessage(w, give);

// two or three hands at a time, so that a phone's memory lasts
const most = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)), waiting: (() => void)[] = [];
let busy = 0;
/** One task in a worker of its own; null if there is none to be had, or it failed there. */
async function lend<T extends Done>(t: Task): Promise<T | null> {
  if (busy >= most) await new Promise<void>((f) => waiting.push(f));
  busy++;
  try {
    return await new Promise<T | null>((done) => {
      let h: Worker;
      try { h = new Hand(); } catch { return done(null); }
      h.onmessage = (e: MessageEvent<T | null>) => { done(e.data); h.terminate(); };
      h.onerror = () => { done(null); h.terminate(); };
      h.postMessage(t);
    });
  } finally { busy--; waiting.shift()?.(); }
}
const aside = async (a: Aside): Promise<Blob> => (await lend<Blob>({ picture: a })) ?? picture(a);
const houses: typeof raise = async (p) => (most > 1 ? await lend<Part>({ raise: p }) : null) ?? raise(p);

self.onmessage = (e: MessageEvent<Ask>) => {
  const { lat, lon, data, half, name, stories } = e.data;
  make(lat, lon, { data, half, name, stories, aside, raise: houses }, (step) => post({ step })).then((made) => {
    const give = new Set<ArrayBuffer>();
    for (const f of Object.values(made.files)) { if (f instanceof ArrayBuffer) give.add(f); else if (ArrayBuffer.isView(f)) give.add(f.buffer); }
    post({ made }, [...give]);
  }, (err) => post({ error: err instanceof Error ? `${err.message}\n${err.stack}` : String(err) }));
};
