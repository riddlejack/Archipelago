// Paints a grown tree's far frames off the main thread (forest-bake.ts; forest.ts starts a few). The first message
// is the leaf atlas; each after it a grown tree, answered with its two sheets and its frames' fits.
import { bakeTree } from './forest-bake';
import type { Grown } from './forest-grow';

let atlas: Uint8Array | null = null, atlasPx = 0, frame = 0;
self.onmessage = (ev: MessageEvent<{ atlas?: Uint8Array; atlasPx?: number; frame?: number; grown?: Grown }>) => {
  const d = ev.data;
  if (d.atlas) { atlas = d.atlas; atlasPx = d.atlasPx!; frame = d.frame!; return; }
  if (!d.grown || !atlas) return;
  const { look, facing, fits } = bakeTree(d.grown, atlas, atlasPx, frame);
  (self as unknown as Worker).postMessage({ look, facing, fits }, [look.buffer, facing.buffer, fits.buffer]);
};
