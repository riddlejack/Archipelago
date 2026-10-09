// A worker that makes ground-tex.ts's drawn fields and the pine's growth (tree-grow.ts growHero) off the main thread (bake.ts startFields): it takes a list of
// [producer, arguments], makes each with the very same code, and posts [producer, arguments, field] back with the
// fields' buffers transferred.
import { crackNet, jagTile, snowTile, tillGrain, windField } from './ground-tex';
import { growHero } from './tree-grow';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MAKERS: Record<string, (...a: any[]) => unknown> = { snowTile, windField, crackNet, jagTile, tillGrain, growHero };

const buffers = (v: unknown, out: Set<ArrayBuffer>): Set<ArrayBuffer> => {
  if (ArrayBuffer.isView(v)) out.add(v.buffer as ArrayBuffer);
  else if (Array.isArray(v)) for (const x of v) buffers(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) buffers(x, out);
  return out;
};

self.onmessage = (e: MessageEvent<[string, unknown[]][]>) => {
  const made = e.data.map(([name, args]) => [name, args, MAKERS[name](...args)]);
  (self as unknown as Worker).postMessage(made, [...buffers(made, new Set())]);
};
