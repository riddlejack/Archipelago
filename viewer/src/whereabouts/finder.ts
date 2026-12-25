// The worker that finds a photo's spot (index.ts asks it): fetches the heights of all the places at once, sweeps them on the graphics card, or with a few
// more workers where there is none, and lets those settle the best.
import { card } from './card';
import { latOf, lonOf, type Ground, type Outline } from './fit';
import { outlineOf } from './outline';
import { LENSES, search, weigh, type Found, type Place } from './search';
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

/** The share of the width in which two outlines are not the same. */
const unlike = (a: Outline, b: Outline): number => a.x.reduce((n, _, i) => n + (!a.w[i] !== !b.w[i] || (a.w[i] && Math.abs(a.y[i] - b.y[i]) > 0.012) ? 1 : 0), 0) / a.x.length;

async function find({ photo, places, lens, skyline, data, card: may = true }: Ask): Promise<void> {
  if (data) heard(sources(data));
  const t0 = performance.now(), took: Record<string, number> = {}, since = (what: string): void => { took[what] = Math.round(performance.now() - t0); };
  // Two ways to read the line: the network's and the plain one. Clouds fool either now and then, and rarely both alike; where they differ, both are looked for.
  // (less than a third of the photo's width with an edge of the sky: nothing to go by)
  const lines = [...(skyline ? [outlineOf(photo.data, photo.w, photo.h, skyline)] : []), outlineOf(photo.data, photo.w, photo.h)].filter((o) => o.w.reduce((n, w) => n + (w > 0 ? 1 : 0), 0) >= o.w.length / 3);
  if (skyline && lines.length > 1 && unlike(lines[0], lines[1]) < 0.12) lines.pop();
  if (!lines.length || !places.length) { post({ found: { spots: [], sure: 'no', ahead: 0 }, took, card: false }); return; }
  lines.forEach((outline, of) => tell({ outline, of }));
  since('outline');
  const gpu = may ? card().catch(() => null) : null, grounds = new Map<string, Ground>();
  const lay = (name: string, g: Ground): Ground => { grounds.set(name, g); tell({ ground: g, name }); return g; };
  const laid = places.map((p, i) => wide(p.lat, p.lon, p.radius * 1000).then((g) => lay(`${i}`, g)));
  void Promise.all(laid).then(() => since('heights'), () => undefined);
  const lend = async <J extends Job>(on: string, of: number, job: J): Promise<Got<J>> => {
    const by = hands.reduce<Hired | null>((a, b) => (a && a.busy <= b.busy ? a : b), null);
    if (by) { by.busy++; const id = ++asked, d = await new Promise<Done>((done) => { out.set(id, { by, done }); by.worker.postMessage({ id, on, of, job } satisfies Task); }); if (!d.error) return d.got as Got<J>; }
    return work(grounds.get(on)!, lines[of], job);
  };
  /** the list dealt out so that nobody waits long for the last */
  const deal = async <T, U>(l: T[], size: number, to: (part: T[]) => Promise<U[]>): Promise<U[]> => { const jobs: Promise<U[]>[] = []; for (let i = 0; i < l.length; i += size) jobs.push(to(l.slice(i, i + size))); return (await Promise.all(jobs)).flat(); };
  let drew = false, trusted: boolean | null = null;
  // how fine the first grid may be: a card that would need more than about two seconds for one of 250 m takes the one of 500 m, as workers do
  let first = 500;
  const c0 = await gpu, g0 = c0 && (await laid[0]);
  if (c0 && g0) try {
    const { x0, y0, w, h, round } = g0.reliefs[0], some = Float64Array.from({ length: 2048 }, (_, i) => (i % 2 ? y0 + h * (0.4 + (0.2 * (i >> 1)) / 1024) : x0 + w * (0.4 + (0.2 * (((i >> 1) * 37) % 1024)) / 1024)) / round);
    await c0.sweep(lines[0], g0, 0, some.subarray(0, 8), LENSES, 1, 250); // (its programs and heights are on the card after this)
    const t = performance.now(); await c0.sweep(lines[0], g0, 0, some, lens ? [lens, lens] : LENSES, 1, 250);
    const all = lines.length * places.reduce((n, p) => n + Math.PI * (p.radius * 4) ** 2, 0);
    took.probe = Math.round(performance.now() - t);
    if ((all * (performance.now() - t)) / 1024 < 2200) first = 250;
  } catch { trusted = false; }
  const parts = lines.map(() => 0), all = await Promise.all(lines.map((o, of) => search(places, o, {
    first,
    async sweep(gi, spots, focals, keep, grid) {
      const g = await laid[gi], c = trusted === false ? null : await gpu;
      if (c) try {
        const got = await c.sweep(o, g, gi, spots, focals, keep, grid), top = got[0];
        // a card that does its sums wrong is found out by doing its best one over again
        const same = top && work(g, o, { sweep: { gi, spots: Float64Array.of(top.x, top.y), focals, keep: 1, grid } })[0];
        if (same && Math.abs(same.score - top.score) < 2) { drew = trusted = true; return got; }
        trusted = false;
      } catch { trusted = false; }
      const pairs = Array.from({ length: spots.length / 2 }, (_, i) => i);
      return (await deal(pairs, 256, (l) => lend(`${gi}`, of, { sweep: { gi, spots: Float64Array.from(l.flatMap((i) => [spots[2 * i], spots[2 * i + 1]])), focals, keep, grid } }))).sort((a, b) => b.score - a.score).slice(0, keep);
    },
    async settle(list, spacing, how, lens) {
      if (how !== 'fine') return (await Promise.all(places.map((_, g) => deal(list.filter((r) => r.g === g), 3, (l) => lend(`${g}`, of, { settle: { list: l, spacing, lens, quick: how === 'quick' } }))))).flat();
      since('swept');
      return (await Promise.all(list.map(async (r, k) => {
        const name = `near ${of} ${k}`; lay(name, await close(latOf(r.y), lonOf(r.x)));
        return lend(name, of, { settle: { list: [r], spacing, lens, quick: false } });
      }))).flat();
    },
  }, lens, (part) => { parts[of] = part; post({ part: parts.reduce((a, b) => a + b, 0) / parts.length }); })));
  since('settled');
  post({ found: weigh(all), took, card: drew });
}
self.onmessage = ({ data }: MessageEvent<Ask>) => { find(data).catch((e) => post({ error: e instanceof Error ? e.message : String(e) })); };
