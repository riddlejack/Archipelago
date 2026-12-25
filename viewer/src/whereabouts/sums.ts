// The sums that finder.ts deals out: spots to be swept, fits to be settled. In a worker (hand.ts) or on the spot.
import { settle, sweep, type Fit, type Ground, type Outline, type Rough } from './fit';

export type Settled = Fit & { g: number };
export type Job = { sweep: { gi: number; spots: Float64Array; focals: number[]; keep: number; grid: number } } | { settle: { list: Rough[]; spacing: number; lens?: number; quick: boolean } };
export type Got<J extends Job> = J extends { sweep: unknown } ? Rough[] : Settled[];
export type Task = { outline: Outline; of: number } | { ground: Ground; name: string } | { id: number; on: string; of: number; job: Job };
export interface Done { id: number; got?: Rough[] | Settled[]; error?: string }

export function work<J extends Job>(g: Ground, o: Outline, job: J): Got<J> {
  if ('sweep' in job) { const { gi, spots, focals, keep, grid } = job.sweep; return sweep(g, gi, spots, o, focals, keep, grid) as Got<J>; }
  const { list, spacing, lens, quick } = (job as Extract<Job, { settle: unknown }>).settle;
  return list.map((r) => ({ ...settle(g, r, o, spacing, lens, quick), g: r.g })) as Got<J>;
}
