// The rough draft of a place: made by viewer/src/draft/ in the visitor's own browser. While that is not there, a stand-in plays
// it with a world that is lying about (site/tools/serve.mjs --stub FOLDER).
import { lean } from '../../viewer/src/lean';
import type { Coming, WorldDoc } from '../../viewer/src/load';
import { settle, type Sources } from '../../viewer/src/sources';
import type { Top } from '../../viewer/src/draft/maker';
import type { Paper } from '../../viewer/src/draft/paper';
import { DATA, type Story } from './places';

export interface Step { part: 'heights' | 'map' | 'colour' | 'ground' | 'houses' | 'roads' | 'trees' | 'water'; done: number; say?: string; /** what the place is called */ name?: string }
export interface Ask { data: string; /** heights of houses that were read off a photo */ tops?: Top[]; /** those of a photo that is still being looked at (site/src/begun.ts) */ later?: Promise<Top[]>; /** what a photo of it shows, as viewer/src/draft/facts.ts has it */ facts?: unknown; half?: boolean; name?: string; stories?: Story[]; onStep?: (s: Step) => void; /** what the place has in common with its neighbours, long before the draft is there */ onKit?: (c: Coming) => void; /** its ground and its water, before its houses are made */ onLies?: (files: Record<string, string>) => void; /** and then the rest of it piece by piece */ onPiece?: (files: Record<string, string>, doc: Partial<WorldDoc>) => void; /** a paper model of it, piece by piece, long before that */ onPaper?: (p: Paper) => void; signal?: AbortSignal }
type Draft = (lat: number, lon: number, o: Ask) => Promise<Record<string, string>>;

/** What a copy is called, and what people have told of it. */
export type Told = Pick<Ask, 'name' | 'stories'>;
const real = import.meta.glob<{ draft: Draft; ready: (data: string, at?: { lat: number; lon: number } | null, firm?: boolean, half?: boolean, copy?: Told) => void; forget: (files: Record<string, string>) => void }>('../../viewer/src/draft/index.ts');

/** Where the open maps are read just now, and whether rough copies are made at all. */
export const from: Promise<Sources> = settle(DATA);
/** No copy now, for a reason that passes. */
export class Rest extends Error { constructor(/** when it may be asked for again; 0: nobody knows */ readonly until: number) { super('resting'); } }
/** THE MAPS ARE FREE because nobody takes too much of them: so many copies an hour for one visitor. */
const HOURLY = 60, TRIED = 150;
function tally(most: number, what = 'copies'): void {
  let l: number[] = [];
  try { l = (JSON.parse(localStorage.getItem(what) ?? '[]') as number[]).filter((t) => t > Date.now() - 3.6e6 && t <= Date.now()); } catch { /* kept by nobody: then it isn't counted */ }
  if (l.length >= most) throw new Rest(l[l.length - most] + 3.6e6);
  try { localStorage.setItem(what, JSON.stringify([...l, Date.now()])); } catch { /* as above */ }
}

export async function draft(lat: number, lon: number, { trial, ...o }: Omit<Ask, 'data'> & { /** only its paper is wanted, to hold a photo against, or nobody knows yet whether the copy will be (then `kept` counts it) */ trial?: boolean }): Promise<Record<string, string>> {
  const { drafts, hourly } = await from;
  if (drafts === 'resting') throw new Rest(0);
  // (one photo may look at five places before it is made into a copy, and is counted once, with the copy; those places have a count of their own)
  if (trial) tally(TRIED, 'tries'); else tally(hourly ?? HOURLY);
  const load = Object.values(real)[0], ask = { ...o, data: DATA, half: lean() };
  if (load && !new URLSearchParams(location.search).has('stub')) return (await load()).draft(lat, lon, ask);
  return stub(ask);
}

/** A copy that was begun as a trial is wanted. */
export async function kept(): Promise<void> { tally((await from).hourly ?? HOURLY); }

/** Somebody may soon want a draft, or looks at a place that could be the one: what a draft asks first is asked now. `firm`: they have rested on it, so its map is fetched too.
 *  `copy`: and the whole copy is begun, under that name. */
export async function ready(at: { lat: number; lon: number } | null = null, firm = false, copy?: Told): Promise<void> {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData || new URLSearchParams(location.search).has('stub')) return;
  if ((await from).drafts !== 'resting') (await Object.values(real)[0]?.())?.ready(DATA, at, firm && !lean(), lean(), copy);
}

/** Let go of what a draft was made of. */
export async function forget(files: Record<string, string>): Promise<void> { (await Object.values(real)[0]?.())?.forget(files); }

async function stub(o: Ask): Promise<Record<string, string>> {
  const at = new URL('./stub/', location.href).href, r = await fetch(`${at}world.json`);
  if (!r.ok) throw new Error('This copy of the site was built without the part that makes drafts.');
  const text = await r.text(), files: Record<string, string> = { 'world.json': `${at}world.json` };
  for (const m of text.matchAll(/"([\w-]+(?:\.[\w-]+)*\.(?:gzb|webp))"/g)) files[m[1]] = at + m[1];
  const wait = (ms: number) => new Promise((f, no) => { setTimeout(f, ms); o.signal?.addEventListener('abort', () => no(new DOMException('', 'AbortError'))); });
  const say: [Step['part'], string, number][] = [['heights', 'Measured by laser, a point every metre', 700], ['map', '18,909 houses, 2,646 streets', 900], ['colour', 'Sentinel-2, 3 July 2025', 500], ['ground', 'Dry earth and straw-coloured grass', 500], ['roads', 'Small dark stones, as laid in Rome', 700], ['houses', 'Lime plaster and pantiles', 900], ['trees', 'Stone pines, Aleppo pines, cypresses', 500], ['water', 'The Tiber', 300]];
  for (const [part, words, ms] of say) { for (const done of [0, 0.5]) { o.onStep?.({ part, done }); await wait(ms / 2); } o.onStep?.({ part, done: 1, say: words }); }
  return files;
}
