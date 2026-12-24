// A worker that makes ground-tex.ts's drawn fields, the grown cut's crack network (net-grow.ts loadGrownNet: it
// fetches the lake's raster itself and grows the network from the seed) and the pine's growth (tree-grow.ts growHero) off the main thread (bake.ts startFields): it takes a list of
// [producer, arguments], makes each with the very same code, and posts [producer, arguments, field] back with the
// fields' buffers transferred.
import { crackNet, jagTile, snowTile, tillGrain, windField } from './ground-tex';
import { growHero } from './tree-grow';
import { grownNetAt, grownNetFromLake } from './net-grow';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MAKERS: Record<string, (...a: any[]) => unknown> = { snowTile, windField, crackNet, jagTile, tillGrain, growHero, grownNet: grownNetFromLake, grownNetAt };

const buffers = (v: unknown, out: Set<ArrayBuffer>): Set<ArrayBuffer> => {
  if (ArrayBuffer.isView(v)) out.add(v.buffer as ArrayBuffer);
  else if (Array.isArray(v)) for (const x of v) buffers(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) buffers(x, out);
  return out;
};

self.onmessage = async (e: MessageEvent<[string, unknown[]][]>) => {
  // (a maker may be async: the grown network fetches its raster first)
  const made = await Promise.all(e.data.map(async ([name, args]) => [name, args, await MAKERS[name](...args)]));
  (self as unknown as Worker).postMessage(made, [...buffers(made, new Set())]);
};
