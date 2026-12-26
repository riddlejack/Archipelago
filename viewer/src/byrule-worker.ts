// The worker that raises a finished world's great buildings (byrule.ts).
import { memory } from './draft/give';
import { founded, type Mesh } from './draft/great/find';
import { raise } from './draft/great/index';
import type { Raising, Sites } from './byrule';

function raiseAll(sites: Sites): Raising {
  const all: Mesh[] = [], spans: number[] = [];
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

self.onmessage = (e: MessageEvent<Sites>) => { const m = raiseAll(e.data); (self as unknown as Worker).postMessage(m, memory(m)); };
