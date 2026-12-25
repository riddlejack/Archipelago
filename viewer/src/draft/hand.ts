// The worker that lends the maker a hand.
import '../hypot';
import { settle } from '../sources';
import { memory } from './give';
import type { Close } from './heights';
import { here, type Ask, type Job } from './helper';

export type Task = { id: number; job: Job; ask: Ask<Job> };
export type Done = { id: number; got?: unknown; step?: number; close?: Close; error?: string };
const post = (d: Done, give: ArrayBuffer[] = []): void => (self as unknown as Worker).postMessage(d, give);

self.onmessage = ({ data }: MessageEvent<Task | { settle: string }>) => {
  if ('settle' in data) return void settle(data.settle);
  const { id, job, ask } = data;
  here(job, ask, (step, close) => post({ id, step, close }, close ? memory(close) : [])).then((got) => post({ id, got }, memory(got)), (err) => { console.warn('draft: a hand let go', err); post({ id, error: String(err) }); });
};
