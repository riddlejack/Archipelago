// The worker that finds a photo's spot (index.ts asks it): fetches the heights of all the places at once, sweeps them on the graphics card, or with a few
// more workers where there is none, and lets those settle the best.
import { card } from './card';
import { latOf, lonOf, type Ground } from './fit';
import { outlineOf } from './outline';
import { search, type Found, type Place } from './search';
import { heard, settle as sources } from '../sources';
import Hand from './hand?worker';
import { work, type Done, type Got, type Job, type Task } from './sums';
import { close, wide } from './terrain';

export interface Ask { photo: { data: Uint8ClampedArray; w: number; h: number }; places: Place[]; lens?: number; skyline?: ArrayLike<number> | null; data?: string; /** false: leave the graphics card alone */ card?: boolean }
export type Word = { part: number } | { found: Found; took: Record<string, number>; card: boolean } | { error: string };
const post = (w: Word): void => (self as unknown as Worker).postMessage(w);

// Hired before there is anything to do: a worker can't start one of its own while it is busy itself. A phone's memory lasts for three.
interface Hired { worker: Worker; busy: number }
const cores = navigator.hardwareConcurrency || 2, hands: Hired[] = [], out = new Map<number, { by: Hired; done: (d: Done) => void }>();
let asked = 0;
for (let i = 0; i < Math.max(1, Math.min(8, cores > 6 ? cores - 2 : 3)); i++) try {
  const h: Hired = { worker: new Hand(), busy: 0 };
  h.worker.onmessage = ({ data }: MessageEvent<Done>) => { const w = out.get(data.id); out.delete(data.id); h.busy--; w?.done(data); };
  h.worker.onerror = (e) => { hands.splice(hands.indexOf(h) >>> 0, 1); for (const [id, w] of [...out]) if (w.by === h) { out.delete(id); w.done({ id, error: e.message || 'it did not start' }); } };
  hands.push(h);
} catch { break; }
const tell = (t: Task): void => { for (const h of hands) h.worker.postMessage(t); };

async function find({ photo, places, lens, skyline, data, card: may = true }: Ask): Promise<void> {
  if (data) heard(sources(data));
  const t0 = performance.now(), took: Record<string, number> = {}, since = (what: string): void => { took[what] = Math.round(performance.now() - t0); };
  const o = outlineOf(photo.data, photo.w, photo.h, skyline);
  // less than a third of the photo's width with an edge of the sky: nothing to go by
  if (o.w.reduce((n, w) => n + (w > 0 ? 1 : 0), 0) < o.w.length / 3) { post({ found: { spots: [], sure: 'no', ahead: 0 }, took, card: false }); return; }
  tell({ outline: o });
  since('outline');
  const gpu = may ? card(o).catch(() => null) : null, grounds = new Map<string, Ground>();
  const lay = (name: string, g: Ground): Ground => { grounds.set(name, g); tell({ ground: g, name }); return g; };
  const laid = places.map((p, i) => wide(p.lat, p.lon, p.radius * 1000).then((g) => lay(`${i}`, g)));
  void Promise.all(laid).then(() => since('heights'), () => undefined);
  const lend = async <J extends Job>(on: string, job: J): Promise<Got<J>> => {
    const by = hands.reduce<Hired | null>((a, b) => (a && a.busy <= b.busy ? a : b), null);
    if (by) { by.busy++; const id = ++asked, d = await new Promise<Done>((done) => { out.set(id, { by, done }); by.worker.postMessage({ id, on, job } satisfies Task); }); if (!d.error) return d.got as Got<J>; }
    return work(grounds.get(on)!, o, job);
  };
  /** the list dealt out so that nobody waits long for the last */
  const deal = async <T, U>(l: T[], size: number, to: (part: T[]) => Promise<U[]>): Promise<U[]> => { const jobs: Promise<U[]>[] = []; for (let i = 0; i < l.length; i += size) jobs.push(to(l.slice(i, i + size))); return (await Promise.all(jobs)).flat(); };
  let drew = false, trusted: boolean | null = null;
  const found = await search(places, o, {
    first: (await gpu) ? 250 : 500,
    async sweep(gi, spots, focals, keep, grid) {
      const g = await laid[gi], c = trusted === false ? null : await gpu;
      if (c) try {
        const got = await c.sweep(g, gi, spots, focals, keep, grid), top = got[0];
        // a card that does its sums wrong is found out by doing its best one over again
        const same = top && work(g, o, { sweep: { gi, spots: Float64Array.of(top.x, top.y), focals, keep: 1, grid } })[0];
        if (same && Math.abs(same.score - top.score) < 2) { drew = trusted = true; return got; }
        trusted = false;
      } catch { trusted = false; }
      const pairs = Array.from({ length: spots.length / 2 }, (_, i) => i);
      return (await deal(pairs, 256, (l) => lend(`${gi}`, { sweep: { gi, spots: Float64Array.from(l.flatMap((i) => [spots[2 * i], spots[2 * i + 1]])), focals, keep, grid } }))).sort((a, b) => b.score - a.score).slice(0, keep);
    },
    async settle(list, spacing, how, lens) {
      if (how !== 'fine') return (await Promise.all(places.map((_, g) => deal(list.filter((r) => r.g === g), 3, (l) => lend(`${g}`, { settle: { list: l, spacing, lens, quick: how === 'quick' } }))))).flat();
      since('swept');
      return (await Promise.all(list.map(async (r, k) => {
        const name = `near ${k}`; lay(name, await close(latOf(r.y), lonOf(r.x)));
        return lend(name, { settle: { list: [r], spacing, lens, quick: false } });
      }))).flat();
    },
  }, lens, (part) => post({ part }));
  since('settled');
  post({ found, took, card: drew });
}
self.onmessage = ({ data }: MessageEvent<Ask>) => { find(data).catch((e) => post({ error: e instanceof Error ? e.message : String(e) })); };
