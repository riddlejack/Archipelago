// A ROUGH DRAFT OF ANY PLACE ON EARTH, made in the visitor's own browser in some seconds, with no server and no agent: heights, map and colour
// are read straight from open archives, and what a place has in common with its neighbours comes from kits made ahead (photocopy/kits.py).
//
//   const files = await draft(41.8986, 12.4769, { data: './data/', onStep: console.log });
//   // file name -> address, 'world.json' among them: what load.ts takes as `packed`, and stage.ts as an answer to `draft`
import Maker from './maker?worker';
import type { Coming, Warm } from '../load';
import type { Made, Step } from './make';
import type { Ask, Ready, Shown, Top, Word } from './maker';
import type { WorldDoc } from '../load';
import type { Paper } from './paper';
import { lent } from './shelf';

export type { Step };
/** Files of drafts that lie in this page's memory, by address (load.ts reads them). */
const warm: Warm = (globalThis as { photocopyWarm?: Warm }).photocopyWarm ??= new Map();
let kept = 0;
export interface Options { /** where kits/ and lib/ lie */ data: string; /** what a photo shows of the place, as facts.ts has it: whatever it says there takes the place of a guess */ facts?: unknown; /** the library's pictures in half their size, a quarter of the bytes: for phones and slow lines */ half?: boolean; name?: string; stories?: Ask['stories']; tops?: Ask['tops']; /** the same, where the draft is begun before the photo has been read: its houses wait for that */ later?: Promise<Top[]>; onStep?: (s: Step) => void; /** what the place has in common with its neighbours, long before the draft is there */ onKit?: (c: Coming) => void; /** its ground, its water and its sky as soon as they are there: files that make a world with `lies` in its papers (load.ts). They are among those of the draft later on. */ onLies?: (files: Record<string, string>) => void; /** and then what that lacks, piece by piece: more files, and what its papers say of them */ onPiece?: (files: Record<string, string>, doc: Partial<WorldDoc>) => void; /** a paper model of it, piece by piece, some seconds after the start (paper.ts) */ onPaper?: (p: Paper) => void; signal?: AbortSignal }

/** A maker that has started and asked what every draft asks first, before anybody has chosen a place; or one that is at a draft already, and what it has said so far. */
let spare: { w: Worker; since: number; at?: string; as?: string; said?: Word[]; end?: number } | null = null;
const spot = (lat: number, lon: number): string => `${lat},${lon}`, called = (o: Told): string => JSON.stringify([!!o.half, o.name, o.stories?.length ? o.stories : 0, o.tops?.length ? o.tops : 0]);
type Told = Pick<Ask, 'half' | 'name' | 'stories' | 'tops'>;
function drop(): void { if (spare) { clearTimeout(spare.end); spare.w.terminate(); } spare = null; }
/** THE FIRST SECOND AND A HALF OF A DRAFT, done while somebody still types: the maker and its hands start, and ask which release of the map there is, how each of its
 *  files begins and which kits there are, all of it one question after another over the whole line, and the same for every place. `at`: a place somebody looks
 *  at, whose parts of those files' tables are looked up as well. Half a megabyte in all, and nothing of the place itself. `firm`: they have rested on that place, and what a
 *  draft fetches of it (5 to 40 MB) is fetched now. `copy`: they have clicked on it, or have the computer for it, and THE WHOLE DRAFT IS BEGUN, under this name: `draft` goes on
 *  where it has got to, and somebody who took two seconds between looking and clicking has them back. One place at a time; not asked for in a minute and a half, it is let go. Switch: ?ready=off. */
export function ready(data: string, at: { lat: number; lon: number } | null = null, firm = false, half = false, copy?: Told): void {
  if (new URLSearchParams(location.search).get('ready') === 'off' || new URLSearchParams(location.search).has('facts')) return;
  if (spare?.at && (!at || !firm || spare.at === spot(at.lat, at.lon))) return; // (somebody who only passes over another place may well come back)
  if (spare && (spare.at || performance.now() - spare.since > 1.8e6)) drop(); // (a tab that was left open: there may be a newer map)
  if (!spare) { const w = new Maker(); spare = { w, since: performance.now() }; w.onerror = () => { if (spare?.w === w) spare = null; w.terminate(); }; }
  const from = new URL(data.replace(/\/?$/, '/'), location.href).href, me = spare;
  if (!at || !firm || !copy) return me.w.postMessage({ ready: from, at, firm, half } satisfies Ready);
  const said: Word[] = [];
  Object.assign(me, { at: spot(at.lat, at.lon), as: called(copy), said, end: window.setTimeout(() => { if (spare === me) drop(); }, 9e4) });
  me.w.onmessage = (e: MessageEvent<Word>) => { said.push(e.data); };
  me.w.postMessage({ ...at, data: from, half: copy.half, name: copy.name, stories: copy.stories, lies: true, paper: true } satisfies Ask);
}

/** `?facts=NAME` on the page: a file of facts that lies with the site's own (data/facts/NAME.json), to look at what comes of it. */
async function named(data: string): Promise<unknown> {
  const n = new URLSearchParams(location.search).get('facts');
  if (!n || !/^[\w-]+$/.test(n)) return undefined;
  const got = await fetch(`${data.replace(/\/?$/, '/')}facts/${n}.json`);
  if (!got.ok) throw new Error(`facts: ${n}.json is not there`);
  return got.json();
}

export async function draft(lat: number, lon: number, o: Options): Promise<Record<string, string>> {
  const facts = o.facts ?? await named(o.data);
  if (spare?.at && (facts || spare.at !== spot(lat, lon) || spare.as !== called(o) || o.later || spare.said!.some((e) => 'error' in e))) drop();
  const data = new URL(o.data.replace(/\/?$/, '/'), location.href).href, w = spare?.w ?? new Maker(), said = spare?.said;
  clearTimeout(spare?.end);
  spare = null;
  /** the library's files that are named in a text, and where they lie */
  const shared = (text: string, lib: string, whole: string[] | null): Record<string, string> => { const full = whole && new Set(whole); return Object.fromEntries([...text.matchAll(/"([\w-]+(?:\.[\w-]+)*\.(?:gzb|webp))"/g)].map(([, n]) => [n, lent(data, n, lib, full)])); };
  const out: Record<string, string> = {}, put = (n: string, b: BlobPart, type = '') => { out[n] = URL.createObjectURL(new Blob([b], { type })); };
  const lay = (files: Made['files']): void => {
    // (`#raw`: not gzipped, as load.ts would have it otherwise. A page that puts the draft up itself, in its frames, keeps the memory as it is: a hundred megabytes
    // that need not go into the browser's store and back)
    for (const [n, b] of Object.entries(files)) {
      if (o.onLies && n.endsWith('.gzb') && ArrayBuffer.isView(b)) warm.set(out[n] = `warm:${++kept}#raw`, b);
      else { put(n, b as BlobPart, b instanceof Blob ? b.type : ''); if (n.endsWith('.gzb')) out[n] += '#raw'; }
    }
  };
  const take = ({ files, doc, lib, whole }: Omit<Made, 'took'>): void => {
    lay(files);
    const text = JSON.stringify(doc);
    for (const [n, at] of Object.entries(shared(text, lib, whole))) if (!doc.lies?.late.includes(n)) out[n] ??= at; // (those are its own, and come yet)
    put('world.json', text, 'application/json');
  };
  try {
    const made = await new Promise<Made>((done, no) => {
      const stop = () => no(new DOMException('', 'AbortError'));
      if (o.signal?.aborted) return stop();
      o.signal?.addEventListener('abort', stop, { once: true });
      w.onerror = (e) => no(new Error(e.message || 'the maker of drafts did not start'));
      const hear = (e: { data: Word }): void => { if ('step' in e.data) o.onStep?.(e.data.step); else if ('kit' in e.data) { const { lib, whole, ...kit } = e.data.kit; o.onKit?.({ ...kit, files: shared(JSON.stringify(kit), lib, whole) }); } else if ('paper' in e.data) o.onPaper?.(e.data.paper); else if ('lies' in e.data) { take(e.data.lies); o.onLies?.({ ...out }); } else if ('piece' in e.data) { const { files, doc, lib, whole } = e.data.piece, more = shared(JSON.stringify(doc), lib, whole); lay(files); for (const [n, at] of Object.entries(more)) out[n] ??= at; o.onPiece?.(Object.fromEntries([...Object.keys(files), ...Object.keys(more)].map((n) => [n, out[n]])), doc); } else if ('made' in e.data) done(e.data.made); else no(new Error(e.data.error)); };
      w.onmessage = hear;
      void o.later?.then((t) => { if (!o.signal?.aborted) w.postMessage({ shown: t } satisfies Shown); });
      if (said) for (const data of said) hear({ data });
      else w.postMessage({ lat, lon, data, facts, half: o.half, name: o.name, stories: o.stories, tops: o.tops, later: !!o.later, lies: !!o.onLies, paper: !!o.onPaper } satisfies Ask);
    });
    console.info('draft made, ms from the start:', JSON.stringify(made.took));
    take(made);
    return out;
  } catch (e) { forget(out); throw e; } finally { w.terminate(); }
}

/** Let go of a draft's memory once no page looks at it. */
export function forget(files: Record<string, string>): void { for (const a of Object.values(files)) if (a.startsWith('warm:')) warm.delete(a); else if (a.startsWith('blob:')) URL.revokeObjectURL(a.replace(/#raw$/, '')); }
