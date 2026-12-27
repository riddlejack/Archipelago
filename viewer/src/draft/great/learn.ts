// What is asked about great buildings before they are raised. Apart from find.ts, so that the workers that only raise them carry none of it.
import { FIRST, type Great } from './find';
import type { Eyes } from './eyes';
import type { Listed } from './known';

/** of what kinds of building a photograph is looked at */
const LOOKED = /lighthouse|church|cathedral|basilica|abbey|chapel|monastery|castle|fort|palace|mansion|town ?hall|city ?hall|opera|theatre|museum|parliament/;

/** What their articles and photographs tell (facts.ts): how many towers, how high, of what stone and color, in whose manner. The masons wait for it a moment and no longer; without an answer they work from the map. */
export async function learn(all: readonly Great[], list: readonly Listed[], data: string, wait = 9000): Promise<void> {
  const some = all.slice(0, FIRST).filter((g) => g.reach > 5); if (!some.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  let late = false, look: Eyes | null = null; const work = (async (): Promise<void> => {
    const [{ fetchFacts, fitting, merge }, { eyes, willing }, { sighted }] = await Promise.all([import('./facts'), import('./eyes'), import('./reading')]);
    const wanted = some.map(({ site: s }) => { const q = list.find((l) => l.known === s.known); return q ? { id: q.id, cc: s.cc, kind: q.known.kind } : { name: s.name, lat: s.lat, lon: s.lon, cc: s.cc, kind: s.kind }; });
    // (the net wakes while the encyclopedias are asked, not after them)
    if (willing() && !late && wanted.some((q) => LOOKED.test(q.kind ?? ''))) look = eyes(`${data}eye/`);
    const see = willing() ? (i: ImageBitmap, kind: string) => (look && LOOKED.test(kind) ? look.see(i) : Promise.resolve(null)) : undefined, found = await fetchFacts(wanted, { wait: 4000, see });
    if (late) return; some.forEach(({ site: s }, i) => { const f = found[i]; if (!f) return; s.known = merge(s.known ?? { kind: s.kind, styles: [] }, fitting(f.known, s.rings[0], s.height)); if (f.seen) s.known = sighted(s, f.seen); });
  })();
  await Promise.race([work.catch((e) => console.warn('draft: no facts', e)), new Promise((ok) => setTimeout(ok, wait))]); late = true; (look as Eyes | null)?.close();
}
