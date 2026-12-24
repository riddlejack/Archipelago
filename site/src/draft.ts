// The rough draft of a place: made by viewer/src/draft/ in the visitor's own browser. While that is not there, a stand-in plays
// it with a world that is lying about (site/tools/serve.mjs --stub FOLDER).
import { DATA, type Story } from './places';

export interface Step { part: 'heights' | 'map' | 'colour' | 'ground' | 'houses' | 'roads' | 'trees' | 'water'; done: number; say?: string; /** what the place is called */ name?: string }
export interface Ask { data: string; half?: boolean; name?: string; stories?: Story[]; onStep?: (s: Step) => void; signal?: AbortSignal }
type Draft = (lat: number, lon: number, o: Ask) => Promise<Record<string, string>>;

const real = import.meta.glob<{ draft: Draft; forget: (files: Record<string, string>) => void }>('../../viewer/src/draft/index.ts');

/** Whether this is a phone or a slow line, where 30 MB of walls, bark and stone would take too long: by what the page has downloaded so far. */
function lean(): boolean {
  const q = new URLSearchParams(location.search).get('half'), line = (navigator as Navigator & { connection?: { saveData?: boolean; downlink?: number } }).connection;
  if (q !== null) return q !== 'no';
  if (line?.saveData || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600)) return true;
  // (what came out of the browser's cache has no size here, and tells nothing)
  const came = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.transferSize > 60e3 && r.responseEnd > r.responseStart).map((r) => (r.transferSize * 8) / (r.responseEnd - r.responseStart) / 1000);
  return came.length ? Math.max(...came) < 60 : (line?.downlink ?? 10) < 5; // megabits a second (a street in the small ones can hardly be told from one in the large)
}

export async function draft(lat: number, lon: number, o: Omit<Ask, 'data'>): Promise<Record<string, string>> {
  const load = Object.values(real)[0], ask = { ...o, data: DATA, half: lean() };
  if (load && !new URLSearchParams(location.search).has('stub')) return (await load()).draft(lat, lon, ask);
  return stub(ask);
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
