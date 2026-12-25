// A WORLD'S WORK DONE ASIDE. Most of what it takes to open a world is the page's one thread working out ground, trees and
// textures, one after another. A job here (aside-jobs.ts) is done in one of a few workers instead, beside the others and
// beside the page; its answer is the same to the bit. Ask as early as what it needs is there, and await it where it is used.
//
//   const tiles = aside('cliffs', { points, quads }, [points.buffer]);   // (the second list: buffers given away, not copied)
//   ...
//   use(await tiles);
//
// Switch: ?aside=off does every job on the page's thread. A browser that can't start the worker does the same.
import Aside from './aside-worker?worker&inline'; // (inside the page's own script, so that a world saved as one file has it too)
import { JOBS } from './aside-jobs';

type Jobs = typeof JOBS;
export type Job = keyof Jobs;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Run<J extends Job> = Jobs[J] extends (...a: any) => unknown ? Jobs[J] : never;
/** `page`: the page's address, which the jobs' own switches are read from */
export type AsideAsk = { id: number; job: string; ask: unknown; page: string };
export type AsideAnswer = { id: number; got?: unknown; error?: string };

const ON = typeof Worker !== 'undefined' && (typeof location === 'undefined' || new URLSearchParams(location.search).get('aside') !== 'off');
/** the page's own thread keeps a core */
const MOST = Math.max(1, Math.min(6, (typeof navigator === 'undefined' ? 2 : navigator.hardwareConcurrency || 4) - 1));
/** an idle worker goes after this long, ms: the load is over */
const IDLE = 8000;

/** jobs a worker has at once: the one it does, and the next, so that it need not wait for it */
const DEEP = 2;
/** jobs that take seconds: nothing waits behind one of them while another worker could have it */
const LONG = new Set<Job>(['paved', 'treeSheet']);
/** Whose turn is first: what the first picture can't be without; then what else it shows; then what is only seen from near by, which comes in while one is on the way down (App.bring). */
const TURN: Partial<Record<Job, number>> = {
  ground: 0, treeField: 0, treeSheet: 0, cliffTiles: 0, bulge: 0, standing: 0, airTables: 0, noisePixels: 0, unturn: 0, leans: 0, cutLayers: 0,
  paved: 2, surface: 3, pebbles: 4, heap: 4, coarser: 4, sprayPixels: 4, letterEdges: 4, goodsPixels: 5, bakePoses: 5, patternPixels: 5, soundOf: 6,
};
const turn = (job: Job): number => TURN[job] ?? 1;
/** Until the first picture is there, what it doesn't need gets one worker at most: else all of them were at the pictures of brick when the ground came in to be laid. */
let first = false;
export function firstThings(on: boolean): void { first = on; hand(); }

interface One { worker: Worker; busy: number }
interface Wait { id: number; job: Job; rank: number; ask: unknown; give: Transferable[]; done: (a: AsideAnswer) => void }
const pool: One[] = [], queue: Wait[] = [], out = new Map<number, { rank: number; one: One; load: number; done: (a: AsideAnswer) => void }>();
let asked = 0, timer = 0;
/** whether workers can be had at all: known when the first of them has spoken */
let alive: Promise<boolean> | null = null;

function idle(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (out.size || queue.length || held) return;
    for (const { worker } of pool.splice(0)) worker.terminate();
  }, IDLE);
}

function hire(): Promise<boolean> {
  return new Promise((spoke) => {
    let one: One;
    try { one = { worker: new Aside(), busy: 0 }; } catch { return spoke(false); }
    one.worker.onmessage = (e: MessageEvent<AsideAnswer>) => {
      const w = out.get(e.data.id);
      if (!w) return spoke(true); // (its first word)
      out.delete(e.data.id);
      one.busy -= w.load;
      w.done(e.data);
      hand();
    };
    one.worker.onerror = (e) => {
      spoke(false);
      const k = pool.indexOf(one);
      if (k >= 0) pool.splice(k, 1);
      for (const [id, w] of [...out]) if (w.one === one) { out.delete(id); w.done({ id, error: e.message || 'the worker stopped' }); }
      hand();
    };
    pool.push(one);
  });
}

/** Give what waits to whoever has the least to do, in the order it stands in. */
function hand(): void {
  while (queue.length) {
    if (first && queue[0].rank > 1 && [...out.values()].some((o) => o.rank > 1)) return;
    let one = pool.reduce<One | null>((a, b) => (a && a.busy <= b.busy ? a : b), null);
    if ((!one || one.busy) && pool.length < MOST) { void hire(); one = pool[pool.length - 1] ?? null; }
    if (!one || one.busy >= DEEP) return;
    const w = queue.shift()!;
    const load = LONG.has(w.job) ? DEEP : 1;
    one.busy += load;
    out.set(w.id, { rank: w.rank, one, load, done: w.done });
    one.worker.postMessage({ id: w.id, job: w.job, ask: w.ask, page: location.href } satisfies AsideAsk, w.give);
  }
}

async function here<J extends Job>(job: J, ask: Parameters<Run<J>>[0]): Promise<Awaited<ReturnType<Run<J>>>> {
  const run = JOBS[job] as unknown as (a: unknown) => unknown;
  return (await run(ask)) as Awaited<ReturnType<Run<J>>>;
}

/** Do a job aside. `give`: buffers of `ask` the page does not need again. (They are gone from the page: only give what nobody
 *  else reads. A job that gave any can't be done again here if its worker fails, and is an error then.) `rank`: its turn, where that is not every such job's (TURN). */
export async function aside<J extends Job>(job: J, ask: Parameters<Run<J>>[0], give: Transferable[] = [], rank = turn(job)): Promise<Awaited<ReturnType<Run<J>>>> {
  return plainly(ask) ? once(`${job} ${ask}`, () => done(job, ask, give, rank)) : done(job, ask, give, rank);
}
/** In how many parts a long job is worth giving out. */
export const HANDS = ON ? MOST : 1;
/** Whether a job is told all by its name and a number: such ones can be done before anybody asks (`ahead`). */
const plainly = (ask: unknown): boolean => ask === undefined || typeof ask === 'number';
async function done<J extends Job>(job: J, ask: Parameters<Run<J>>[0], give: Transferable[], rank = turn(job)): Promise<Awaited<ReturnType<Run<J>>>> {
  if (!ON || !(await (alive ??= hire()))) return here(job, ask);
  const a = await new Promise<AsideAnswer>((done) => { const w = { id: ++asked, job, rank, ask, give, done }; const at = queue.findIndex((q) => q.rank > rank); queue.splice(at < 0 ? queue.length : at, 0, w); hand(); });
  idle();
  if (a.error === undefined) return a.got as Awaited<ReturnType<Run<J>>>;
  if (give.length) throw new Error(`${String(job)}, aside: ${a.error}`);
  console.warn(`${String(job)}, aside: ${a.error}; done on the page's thread`);
  return here(job, ask);
}

// What a world will need, worked out while it is still being made (App.ahead): by name, and each handed on once.
const early = new Map<string, Promise<unknown>>();
let held = false;
/** Do this now, for whoever asks for it by that name later. */
export function before(name: string, work: () => Promise<unknown>): void {
  if (early.has(name)) return;
  const p = work();
  p.catch(() => undefined); // (whoever asks for it tries again)
  early.set(name, p);
}
/** The same for a job that needs nothing, or only a number. */
export function ahead<J extends Job>(job: J, ask: Parameters<Run<J>>[0]): void { before(`${job} ${ask}`, () => done(job, ask, [])); }
/** What was done before under this name, or else done now. */
export function once<T>(name: string, work: () => Promise<T>): Promise<T> {
  const p = early.get(name) as Promise<T> | undefined;
  early.delete(name);
  return p ? p.catch(work) : work();
}
/** Whether the workers stay although nothing is asked of them: more is to come. */
export function hold(on: boolean): void { held = on; if (!on) { early.clear(); idle(); } }

const coming: Promise<unknown>[] = [], near: Promise<unknown>[] = [];
/** Something the first picture needs, but nothing before it: textures that are filled when their numbers come. `up`: seen only from near by, and until it is there
 *  something plain stands in its place; so whoever falls into a world from high above need not wait for it. */
export function later(p: Promise<unknown>, up = false): void { p.catch(() => undefined); (up ? near : coming).push(p); }
/** When all of that is there; `from` 'afar': all that shows from high above. */
export async function settled(from: 'near' | 'afar' = 'near'): Promise<void> { while (coming.length || (from === 'near' && near.length)) await Promise.all([...coming.splice(0), ...(from === 'near' ? near.splice(0) : [])]); }
