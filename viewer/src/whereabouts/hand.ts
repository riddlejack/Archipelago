// The worker that lends finder.ts a hand with its sums.
import type { Ground, Outline } from './fit';
import { work, type Done, type Task } from './sums';

const grounds = new Map<string, Ground>(), post = (d: Done): void => (self as unknown as Worker).postMessage(d);
const outlines: Outline[] = [];
self.onmessage = ({ data: t }: MessageEvent<Task>) => {
  if ('outline' in t) { outlines[t.of] = t.outline; return; }
  if ('ground' in t) { grounds.set(t.name, t.ground); return; }
  try { post({ id: t.id, got: work(grounds.get(t.on)!, outlines[t.of], t.job) }); } catch (e) { post({ id: t.id, error: String(e) }); }
};
