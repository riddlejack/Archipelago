// What is asked about great buildings before they are raised. Apart from find.ts, so that the workers that only raise them carry none of it.
import { FIRST, type Great } from './find';
import type { Listed } from './known';

/** What their articles and photographs tell (facts.ts): how many towers, how high, of what stone and color. The masons wait for it a moment and no longer; without an answer they work from the map. */
export async function learn(all: readonly Great[], list: readonly Listed[], data: string, wait = 9000): Promise<void> {
  const some = all.slice(0, FIRST).filter((g) => g.reach > 5); if (!some.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  let late = false; const work = (async (): Promise<void> => {
    const [{ fetchFacts, fitting, merge }, eye] = await Promise.all([import('./facts'), import('./eye')]), see = eye.willing() ? (i: ImageBitmap, kind: string) => (/church|cathedral|basilica|abbey|chapel|monastery/.test(kind) ? eye.towers(i, `${data}eye/`) : Promise.resolve(null)) : undefined, found = await fetchFacts(some.map(({ site: s }) => { const q = list.find((l) => l.known === s.known); return q ? { id: q.id, cc: s.cc, kind: q.known.kind } : { name: s.name, lat: s.lat, lon: s.lon, cc: s.cc, kind: s.kind }; }), { wait: 4000, see });
    if (late) return; some.forEach(({ site: s }, i) => { const f = found[i]; if (f) s.known = merge(s.known ?? { kind: s.kind, styles: [] }, fitting(f.known, s.rings[0], s.height)); });
  })();
  await Promise.race([work.catch((e) => console.warn('draft: no facts', e)), new Promise((ok) => setTimeout(ok, wait))]); late = true;
}
