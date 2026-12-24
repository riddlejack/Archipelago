// A ROUGH DRAFT OF ANY PLACE ON EARTH, made in the visitor's own browser in some seconds, with no server and no agent: heights, map and colour
// are read straight from open archives, and what a place has in common with its neighbours comes from kits made ahead (photocopy/kits.py).
//
//   const files = await draft(41.8986, 12.4769, { data: './data/', onStep: console.log });
//   // file name -> address, 'world.json' among them: what load.ts takes as `packed`, and stage.ts as an answer to `draft`
import Maker from './maker?worker';
import type { Coming } from '../load';
import type { Made, Step } from './make';
import type { Ask, Word } from './maker';
import { lent } from './shelf';

export type { Step };
export interface Options { /** where kits/ and lib/ lie */ data: string; /** the library's pictures in half their size, a quarter of the bytes: for phones and slow lines */ half?: boolean; name?: string; stories?: Ask['stories']; onStep?: (s: Step) => void; /** what the place has in common with its neighbours, long before the draft is there */ onKit?: (c: Coming) => void; /** all of it but its first views, a second or more before the draft: files that make a world with `more` to come (load.ts). They are among those of the draft later on. */ onStands?: (files: Record<string, string>) => void; signal?: AbortSignal }

export async function draft(lat: number, lon: number, o: Options): Promise<Record<string, string>> {
  const data = new URL(o.data.replace(/\/?$/, '/'), location.href).href, w = new Maker();
  /** the library's files that are named in a text, and where they lie */
  const shared = (text: string, lib: string, whole: string[] | null): Record<string, string> => { const full = whole && new Set(whole); return Object.fromEntries([...text.matchAll(/"([\w-]+(?:\.[\w-]+)*\.(?:gzb|webp))"/g)].map(([, n]) => [n, lent(data, n, lib, full)])); };
  const out: Record<string, string> = {}, put = (n: string, b: BlobPart, type = '') => { out[n] = URL.createObjectURL(new Blob([b], { type })); };
  const take = ({ files, doc, lib, whole }: Omit<Made, 'took'>): void => {
    // (`#raw`: not gzipped, as load.ts would have it otherwise)
    for (const [n, b] of Object.entries(files)) { put(n, b as BlobPart, b instanceof Blob ? b.type : ''); if (n.endsWith('.gzb')) out[n] += '#raw'; }
    const text = JSON.stringify(doc);
    for (const [n, at] of Object.entries(shared(text, lib, whole))) out[n] ??= at;
    put('world.json', text, 'application/json');
  };
  try {
    const made = await new Promise<Made>((done, no) => {
      const stop = () => no(new DOMException('', 'AbortError'));
      if (o.signal?.aborted) return stop();
      o.signal?.addEventListener('abort', stop, { once: true });
      w.onerror = (e) => no(new Error(e.message || 'the maker of drafts did not start'));
      w.onmessage = (e: MessageEvent<Word>) => { if ('step' in e.data) o.onStep?.(e.data.step); else if ('kit' in e.data) { const { lib, whole, ...kit } = e.data.kit; o.onKit?.({ ...kit, files: shared(JSON.stringify(kit), lib, whole) }); } else if ('stands' in e.data) { take(e.data.stands); o.onStands?.({ ...out }); } else if ('made' in e.data) done(e.data.made); else no(new Error(e.data.error)); };
      w.postMessage({ lat, lon, data, half: o.half, name: o.name, stories: o.stories, stands: !!o.onStands } satisfies Ask);
    });
    console.info('draft made, ms from the start:', JSON.stringify(made.took));
    take(made);
    return out;
  } catch (e) { forget(out); throw e; } finally { w.terminate(); }
}

/** Let go of a draft's memory once no page looks at it. */
export function forget(files: Record<string, string>): void { for (const a of Object.values(files)) if (a.startsWith('blob:')) URL.revokeObjectURL(a.replace(/#raw$/, '')); }
