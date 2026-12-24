// aside.ts' worker: one job at a time, by name (aside-jobs.ts). Every typed array of an answer goes back without a copy.
import './hypot';
import { JOBS } from './aside-jobs';
import type { AsideAnswer, AsideAsk } from './aside';

/** the buffers in an answer */
function buffers(v: unknown, out: Set<ArrayBuffer>): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(v)) {
    if (v.buffer instanceof ArrayBuffer) out.add(v.buffer);
  } else if (v instanceof ArrayBuffer) out.add(v);
  else if (Array.isArray(v)) {
    // (a list of numbers is looked at no further than its first)
    if (typeof v[0] !== 'number') for (const x of v) buffers(x, out);
  } else if (v && typeof v === 'object') for (const x of v instanceof Map ? v.values() : Object.values(v)) buffers(x, out);
  return out;
}

const say = (a: AsideAnswer, held: ArrayBuffer[] = []): void => (self as unknown as Worker).postMessage(a, held);
let placed = false;
let last: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent<AsideAsk>) => {
  const { id, job, ask, page } = e.data;
  // (before any job's module is loaded: `location` here is the worker's own file, without the page's ?switches)
  if (!placed) Object.defineProperty(self, 'location', { value: new URL(page), configurable: true });
  placed = true;
  last = last.then(async () => {
    try {
      const got = await (JOBS as unknown as Record<string, (a: unknown) => unknown>)[job](ask);
      say({ id, got }, [...buffers(got, new Set())]);
    } catch (err) {
      say({ id, error: String(err) });
    }
  });
};
say({ id: 0 }); // it runs
