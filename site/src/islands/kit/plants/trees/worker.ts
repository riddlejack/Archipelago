// The trees' worker (wyoming/trees worker.ts): grow and pack a share of one library spec (pack.ts growPart) and answer once.
import { growPart } from './pack';
import type { TreeLibrarySpec } from './species';

self.onmessage = async (e: MessageEvent) => {
  const d = e.data as { spec: TreeLibrarySpec; cot: number; far: boolean; k: number; of: number };
  const post = (msg: unknown, transfer: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(msg, transfer);
  try {
    const p = await growPart(d.spec, d.cot, d.far, d.k, d.of);
    post(p, [...p.trees.flatMap((t) => [t.blades.buffer, t.wood.buffer, t.shadow.buffer, ...(t.far ? [t.far.buffer] : [])]), ...(p.atlas ? [p.atlas.data.buffer] : [])]);
  } catch (err) {
    post({ error: String((err as Error)?.stack ?? err) }, []);
  }
};
