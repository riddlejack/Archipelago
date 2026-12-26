// GREAT BUILDINGS OF A FINISHED WORLD, raised by rule as it opens. Its papers hold no more than the record of each site (`great` in world.json: outline, pieces, age, manner), a kilobyte or
// two; the same masons that serve rough copies (draft/great) build them here beside the page's own work, and they are drawn with what carries the bridges.
import type { WorldDoc } from './load';
import type { Mesh } from './draft/great/find';

export type Sites = NonNullable<WorldDoc['great']>;
/** All of them in one mesh where they stand, with the box of each: first corner of its triangles, how many, low corner, high corner. */
export interface Raising extends Mesh { spans: Float32Array }

/** In whoever's thread it is called. */
export async function raiseAll(sites: Sites): Promise<Raising> {
  const [{ raise }, { founded }] = await Promise.all([import('./draft/great/index'), import('./draft/great/find')]), all: Mesh[] = [], spans: number[] = [];
  for (const { site, x, y, z, fine, deep } of sites) {
    try {
      const it = raise(site, fine); if (!it) continue;
      const m = founded(site, it, deep), p = m.position; for (let i = 0; i < p.length; i += 3) { p[i] += x; p[i + 1] += y; p[i + 2] += z; }
      all.push(m);
    } catch (e) { console.warn('could not raise', site.id, e); }
  }
  const n = all.reduce((s, m) => s + m.position.length / 3, 0), t = all.reduce((s, m) => s + m.index.length, 0), out: Raising = { position: new Float32Array(n * 3), normal: new Int8Array(n * 3), stuff: new Uint8Array(n), colour: new Uint8Array(n * 3), size: new Uint8Array(n), arc: new Float32Array(n), water: new Float32Array(n), index: new Uint32Array(t), spans: new Float32Array() };
  let v = 0, i = 0;
  for (const m of all) {
    out.position.set(m.position, v * 3); out.normal.set(m.normal, v * 3); out.colour.set(m.colour, v * 3); out.stuff.set(m.stuff, v); out.size.set(m.size, v); out.arc.set(m.arc, v); out.water.set(m.water, v);
    for (let k = 0; k < m.index.length; k++) out.index[i + k] = m.index[k] + v;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < m.position.length; k++) { const e = k % 3; lo[e] = Math.min(lo[e], m.position[k]); hi[e] = Math.max(hi[e], m.position[k]); }
    spans.push(i, m.index.length, ...lo, ...hi); v += m.position.length / 3; i += m.index.length;
  }
  out.spans = Float32Array.from(spans);
  return out;
}

/** In a worker of its own, or here where none can be had. */
export function raising(sites: Sites): Promise<Raising> {
  return new Promise<Raising>((done, no) => {
    const w = new Worker(new URL('./byrule-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Raising>) => { w.terminate(); done(e.data); };
    w.onerror = (e) => { w.terminate(); no(new Error(e.message)); };
    w.postMessage(sites);
  }).catch((e) => { console.warn('no worker for the great buildings', e); return raiseAll(sites); });
}
