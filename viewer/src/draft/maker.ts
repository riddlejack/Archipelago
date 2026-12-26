// The worker a draft is made in.
import '../hypot';
import { memory } from './give';
import type { Done, Task } from './hand';
import Hand from './hand?worker';
import { here, type Ask as AskOf, type Got, type Job, type Lend, type Sooner } from './helper';
import { settle } from '../sources';
import { make, ready, type Common, type Made, type Step } from './make';
import type { Paper } from './paper';
import { release } from './plot';

/** How high a house stands over its foot, meters, as a photo of it shows: told by the first corner of its outline and the ground it covers. */
export interface Top { lat: number; lon: number; area: number; high: number; /** and so many meters farther east and south than the map has it */ move?: [number, number]; /** how high it was thought to be, foot to roof: parts of a tower stand one over the other on the same outline */ was?: number }
export type Ask = { lat: number; lon: number; data: string; half?: boolean; name?: string; /** what people have told of spots there */ stories?: { title: string; text: string; lat: number; lon: number }[]; /** whether to hand it over piece by piece, each as soon as it is there */ lies?: boolean; /** whether to hand over a paper model of it as well, long before it is there */ paper?: boolean; /** heights that were read off a photo */ tops?: Top[]; /** those are still being read: a `Shown` says them, and the houses wait for it */ later?: boolean };
/** What a photo showed of the houses, once a draft that was begun before that is wanted. */
export interface Shown { shown: Top[] }
export type Word = { step: Step } | { kit: Common } | { lies: Omit<Made, 'took'> } | { piece: Omit<Made, 'took'> } | { paper: Paper } | { made: Made } | { error: string };
/** Before a place is chosen: have at hand what every draft asks first, and with a spot, what one of that spot does. */
export interface Ready { ready: string; at: { lat: number; lon: number } | null; /** they have rested on it: fetch its map too (make.ts, `ready`) */ firm?: boolean; half?: boolean }
const post = (w: Word, give: Transferable[] = []): void => (self as unknown as Worker).postMessage(w, give);

// Two or three hands, so that a phone's memory lasts, and five where there are cores for them. They are hired before there is anything to do: a worker can't start one of its own while it is busy itself.
interface Hired { worker: Worker; busy: number }
const most = Math.max(1, Math.min((navigator.hardwareConcurrency || 2) > 7 && !/Mobi|Android/.test(navigator.userAgent) ? 5 : 3, (navigator.hardwareConcurrency || 2) - 1)), hands: Hired[] = [], out = new Map<number, { by: Hired; step?: (done: number, part?: unknown) => void; done: (d: Done) => void }>();
let asked = 0;
function hire(data: string): void {
  let h: Hired;
  try { h = { worker: new Hand(), busy: 0 }; } catch { return; }
  h.worker.onmessage = ({ data }: MessageEvent<Done>) => {
    const w = out.get(data.id);
    if (data.step !== undefined) return w?.step?.(data.step, data.part);
    out.delete(data.id); h.busy--;
    w?.done(data);
  };
  h.worker.onerror = (e) => {
    const k = hands.indexOf(h);
    if (k >= 0) hands.splice(k, 1);
    for (const [id, w] of [...out]) if (w.by === h) { out.delete(id); w.done({ id, error: e.message || 'it did not start' }); }
  };
  h.worker.postMessage({ settle: data });
  hands.push(h);
}
/** What goes to whoever did another job before: the ground far off to who has fetched it, and fetching it to who knows where it lies, the houses to who knows where they stand, the shops to who has read the lists, the blocks of the farther town to who has its outlines. */
const AFTER: Partial<Record<Job, Job>> = { beyond: 'toward', afar: 'beyond', leveled: 'stand', raise: 'stand', shops: 'trade', afield: 'outer' }, did = new Map<Job, Hired>();
/** One job to whoever has the least to do; done here if nobody can be had, or it failed there. */
const lend: Lend = async <J extends Job>(job: J, ask: AskOf<J>, step?: (done: number, part?: Sooner<J>) => void): Promise<Got<J>> => {
  const last = did.get(AFTER[job] ?? job), by = AFTER[job] && last && hands.includes(last) ? last : hands.reduce<Hired | null>((a, b) => (a && a.busy <= b.busy ? a : b), null);
  if (by) did.set(job, by);
  if (by) {
    by.busy++;
    const id = ++asked, d = await new Promise<Done>((done) => { out.set(id, { by, step: step as (done: number, part?: unknown) => void, done }); by.worker.postMessage({ id, job, ask } satisfies Task); });
    if (!d.error) return d.got as Got<J>;
  }
  return here(job, ask, step);
};

let shown!: (t: Top[]) => void;
const later = new Promise<Top[]>((f) => { shown = f; });
self.onmessage = (e: MessageEvent<Ask | Ready | Shown>) => {
  if ('shown' in e.data) return shown(e.data.shown);
  const from = 'ready' in e.data ? e.data.ready : e.data.data;
  void settle(from);
  if (most > 1 && !hands.length) { for (let i = 0; i < most; i++) hire(from); void release().then((r) => { for (const h of hands) h.worker.postMessage({ release: r }); }); }
  // (what it could not have now is asked for again when it is needed)
  if ('ready' in e.data) { const { ready: data, at, firm, half } = e.data; void Promise.all([ready(data, at, firm ? lend : null, half), firm ? null : lend('ready', at)]).catch(() => undefined); return; }
  const { lat, lon, data, half, name, stories, lies, paper, tops } = e.data, had: Record<string, unknown> = {};
  make(lat, lon, { data, half, name, stories, tops, later: e.data.later ? later : undefined, lend, free: () => hands.filter((h) => !h.busy).length, kit: (kit) => post({ kit }), ...(paper ? { paper: (p: Paper) => post({ paper: p }, memory(p)) } : {}), ...(lies ? { lies: (m) => { Object.assign(had, m.files); post({ lies: m }); }, piece: (m) => { Object.assign(had, m.files); post({ piece: m }); } } : {}) }, (step) => post({ step })).then((made) => {
    for (const h of hands) h.worker.terminate();
    for (const [n, f] of Object.entries(had)) if (made.files[n] === f) delete made.files[n]; // (the page has it)
    post({ made }, memory(made.files));
  }, (err) => post({ error: err instanceof Error ? `${err.message}\n${err.stack}` : String(err) }));
};
