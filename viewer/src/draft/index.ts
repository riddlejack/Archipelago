// A ROUGH DRAFT OF ANY PLACE ON EARTH, made in the visitor's own browser in some seconds, with no server and no agent: heights, map and colour
// are read straight from open archives, and what a place has in common with its neighbours comes from kits made ahead (photocopy/kits.py).
//
//   const files = await draft(41.8986, 12.4769, { data: './data/', onStep: console.log });
//   // file name -> address, 'world.json' among them: what load.ts takes as `packed`, and stage.ts as an answer to `draft`
import Maker from './maker?worker';
import type { Coming, Warm } from '../load';
import type { Made, Step } from './make';
import type { Ask, Ready, Word } from './maker';
import type { WorldDoc } from '../load';
import type { Paper } from './paper';
import { lent } from './shelf';

export type { Step };
/** Files of drafts that lie in this page's memory, by address (load.ts reads them). */
const warm: Warm = (globalThis as { photocopyWarm?: Warm }).photocopyWarm ??= new Map();
let kept = 0;
export interface Options { /** where kits/ and lib/ lie */ data: string; /** the library's pictures in half their size, a quarter of the bytes: for phones and slow lines */ half?: boolean; name?: string; stories?: Ask['stories']; onStep?: (s: Step) => void; /** what the place has in common with its neighbours, long before the draft is there */ onKit?: (c: Coming) => void; /** its ground, its water and its sky as soon as they are there: files that make a world with `lies` in its papers (load.ts). They are among those of the draft later on. */ onLies?: (files: Record<string, string>) => void; /** and then what that lacks, piece by piece: more files, and what its papers say of them */ onPiece?: (files: Record<string, string>, doc: Partial<WorldDoc>) => void; /** a paper model of it, piece by piece, some seconds after the start (paper.ts) */ onPaper?: (p: Paper) => void; signal?: AbortSignal }

/** A maker that has started and asked what every draft asks first, before anybody has chosen a place. */
let spare: { w: Worker; since: number } | null = null;
/** THE FIRST SECOND AND A HALF OF A DRAFT, done while somebody still types: the maker and its hands start, and ask which release of the map there is, how each of its
 *  files begins and which kits there are, all of it one question after another over the whole line, and the same for every place. `at`: a place somebody looks
 *  at, whose parts of those files' tables are looked up as well. Half a megabyte in all, and nothing of the place itself. `firm`: they have rested on that place, and what a
 *  draft fetches of it (5 to 40 MB) is fetched now. Switch: ?ready=off. */
export function ready(data: string, at: { lat: number; lon: number } | null = null, firm = false, half = false): void {
  if (new URLSearchParams(location.search).get('ready') === 'off') return;
  if (spare && performance.now() - spare.since > 1.8e6) { spare.w.terminate(); spare = null; } // (a tab that was left open: there may be a newer map)
  if (!spare) { const w = new Maker(); spare = { w, since: performance.now() }; w.onerror = () => { if (spare?.w === w) spare = null; w.terminate(); }; }
  spare.w.postMessage({ ready: new URL(data.replace(/\/?$/, '/'), location.href).href, at, firm, half } satisfies Ready);
}

export async function draft(lat: number, lon: number, o: Options): Promise<Record<string, string>> {
  const data = new URL(o.data.replace(/\/?$/, '/'), location.href).href, w = spare?.w ?? new Maker();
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
      w.onmessage = (e: MessageEvent<Word>) => { if ('step' in e.data) o.onStep?.(e.data.step); else if ('kit' in e.data) { const { lib, whole, ...kit } = e.data.kit; o.onKit?.({ ...kit, files: shared(JSON.stringify(kit), lib, whole) }); } else if ('paper' in e.data) o.onPaper?.(e.data.paper); else if ('lies' in e.data) { take(e.data.lies); o.onLies?.({ ...out }); } else if ('piece' in e.data) { const { files, doc, lib, whole } = e.data.piece, more = shared(JSON.stringify(doc), lib, whole); lay(files); for (const [n, at] of Object.entries(more)) out[n] ??= at; o.onPiece?.(Object.fromEntries([...Object.keys(files), ...Object.keys(more)].map((n) => [n, out[n]])), doc); } else if ('made' in e.data) done(e.data.made); else no(new Error(e.data.error)); };
      w.postMessage({ lat, lon, data, half: o.half, name: o.name, stories: o.stories, lies: !!o.onLies, paper: !!o.onPaper } satisfies Ask);
    });
    console.info('draft made, ms from the start:', JSON.stringify(made.took));
    take(made);
    return out;
  } catch (e) { forget(out); throw e; } finally { w.terminate(); }
}

/** Let go of a draft's memory once no page looks at it. */
export function forget(files: Record<string, string>): void { for (const a of Object.values(files)) if (a.startsWith('warm:')) warm.delete(a); else if (a.startsWith('blob:')) URL.revokeObjectURL(a.replace(/#raw$/, '')); }
