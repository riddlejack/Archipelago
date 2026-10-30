// The bar's stones worked out off the page's thread (cobbles.ts): a tile's sets on request, from the bar's sheets
// sent once (cobbles-field.ts, the same code as on the page). A tile took up to 12 ms on the page's thread, a dropped
// frame or two as the eye came to new ground.
import { TILE, makeSet, tileHasBar, type CobbleSource, type TileSet } from './cobbles-field';

type Job = { job: 'source'; source: CobbleSource } | { job: 'tile'; i: number; j: number; sets: number[]; generous: number; pebFade: number };

let S: CobbleSource | null = null;
self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data;
  if (m.job === 'source') {
    S = m.source;
    return;
  }
  if (!S) return;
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
