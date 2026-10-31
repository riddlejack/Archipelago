// The bar's stones worked out off the page's thread (cobbles.ts): a tile's sets on request, and the sage's shade on
// them once, from the bar's sheets sent once (cobbles-field.ts, the same code as on the page). A tile took up to 12 ms
// on the page's thread (a dropped frame or two as the eye came to new ground), the shade 100 ms.
import { TILE, makeSet, shadeRaster, tileHasBar, type CobbleSource, type ShadeCasters, type TileSet } from './cobbles-field';

type Job = { job: 'source'; source: CobbleSource } | { job: 'shade'; casters: ShadeCasters } | { job: 'tile'; i: number; j: number; sets: number[]; generous: number; pebFade: number };

let S: CobbleSource | null = null;
self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data;
  if (m.job === 'source') {
    S = m.source;
    return;
  }
  if (!S) return;
  if (m.job === 'shade') {
    const t0 = performance.now();
    const shade = shadeRaster(S, m.casters);
    (self as unknown as Worker).postMessage({ shade, ms: Math.round(performance.now() - t0) }, [shade.data.buffer as ArrayBuffer]);
    return;
  }
  const bar = tileHasBar(S, m.i * TILE, m.j * TILE);
  const sets: (TileSet | null)[] = [null, null];
  const moved: ArrayBuffer[] = [];
  for (const s of m.sets) {
    const t = bar ? makeSet(S, s, m.i * TILE, m.j * TILE, m.generous, m.pebFade) : { data: new Float32Array(0), count: 0, rMax: 0, yLo: 0, yHi: 0 };
    sets[s] = t;
    moved.push(t.data.buffer as ArrayBuffer);
  }
  (self as unknown as Worker).postMessage({ i: m.i, j: m.j, bar, sets, asked: m.sets }, moved);
};
