// The trees' worker (round three, builder L): grow and pack a share of one library (pack.ts growPart) and answer once.
import { growPart } from './pack';

self.onmessage = async (e: MessageEvent) => {
  const d = e.data as { seed: number; cot: number; set: 'hill' | 'grove'; far: boolean; k: number; of: number };
  const post = (msg: unknown, transfer: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(msg, transfer);
  try {
    const p = await growPart(d.seed, d.cot, d.set, d.far, d.k, d.of);
    post(p, [...p.trees.flatMap((t) => [t.blades.buffer, t.wood.buffer, t.shadow.buffer, ...(t.far ? [t.far.buffer] : [])]), ...(p.atlas ? [p.atlas.data.buffer] : [])]);
  } catch (err) {
    post({ error: String((err as Error)?.stack ?? err) }, []);
  }
};
