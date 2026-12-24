// The worker that lends the maker a hand.
import '../hypot';
import { memory } from './give';
import { here, type Ask, type Job } from './helper';

export type Task = { id: number; job: Job; ask: Ask<Job> };
export type Done = { id: number; got?: unknown; step?: number; error?: string };
const post = (d: Done, give: ArrayBuffer[] = []): void => (self as unknown as Worker).postMessage(d, give);

self.onmessage = ({ data: { id, job, ask } }: MessageEvent<Task>) => {
  here(job, ask, (step) => post({ id, step })).then((got) => post({ id, got }, memory(got)), (err) => { console.warn('draft: a hand let go', err); post({ id, error: String(err) }); });
};
