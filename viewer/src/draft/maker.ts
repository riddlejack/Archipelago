// The worker a draft is made in.
import type { Aside } from './ground';
import Hand from './hand?worker';
import { picture } from './helper';
import { make, type Made, type Step } from './make';

export type Ask = { lat: number; lon: number; data: string; name?: string };
export type Word = { step: Step } | { made: Made } | { error: string };
const post = (w: Word, give: Transferable[] = []): void => (self as unknown as Worker).postMessage(w, give);

// two or three hands at a time, so that a phone's memory lasts
const most = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)), waiting: (() => void)[] = [];
let busy = 0;
async function aside(a: Aside): Promise<Blob> {
  if (busy >= most) await new Promise<void>((f) => waiting.push(f));
  busy++;
  try {
    const got = await new Promise<Blob | null>((done) => {
      let h: Worker;
      try { h = new Hand(); } catch { return done(null); }
      h.onmessage = (e: MessageEvent<Blob | null>) => { done(e.data); h.terminate(); };
      h.onerror = () => { done(null); h.terminate(); };
      h.postMessage(a);
    });
    return got ?? await picture(a);
  } finally { busy--; waiting.shift()?.(); }
}

self.onmessage = (e: MessageEvent<Ask>) => {
  const { lat, lon, data, name } = e.data;
  make(lat, lon, { data, name, aside }, (step) => post({ step })).then((made) => {
    const give = new Set<ArrayBuffer>();
    for (const f of Object.values(made.files)) { if (f instanceof ArrayBuffer) give.add(f); else if (ArrayBuffer.isView(f)) give.add(f.buffer); }
    post({ made }, [...give]);
  }, (err) => post({ error: err instanceof Error ? `${err.message}\n${err.stack}` : String(err) }));
};
