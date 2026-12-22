// The stacks' kit laid off the main thread (stacks/kitlay.ts is the laying, stacks/kit.ts the mount): fetches the
// kit's library (the same files as cliff/kit.ts, so the second request comes from the cache), lays the rock round
// each stack at the library's coarse level and sends the chunks back by transfer; then stays, and lays a chunk's
// fine level when the mount asks for it ({ fine: [stack, sector] }) as the camera comes near. (r7 download) The
// library from ../kit-lib.ts: the coarse level before the laying, the fine level's file fetched once the laying is
// sent (or before it, under `?stackkitlod=0`, which lays the fine level); a fine sector asked for before it is in
// waits for it.
import { loadKitLib } from '../kit-lib';
import { layStacks, type KitChunk, type KitMeta, type LayInput } from './kitlay';

let fine: ((k: number, sec: number) => KitChunk | null) | null = null;
let fineIn: (() => Promise<void>) | null = null;
const send = (msg: unknown, chunks: KitChunk[], extra: ArrayBuffer[] = []): void => {
  const transfer = [...extra];
  for (const c of chunks) for (const a of [c.pos, c.kmo, c.nor, c.fnor, c.uv, c.col, c.lit, c.index]) transfer.push(a.buffer as ArrayBuffer);
  (self as unknown as Worker).postMessage(msg, transfer);
};

self.onmessage = async (e: MessageEvent<{ base: string; input: LayInput } | { fine: [number, number] }>) => {
  try {
    if ('fine' in e.data) {
      const [k, sec] = e.data.fine;
      if (fineIn) await fineIn();
      const t0 = performance.now();
      const c = fine ? fine(k, sec) : null;
      send({ ok: true, fine: [k, sec], chunk: c, ms: performance.now() - t0 }, c ? [c] : []);
      return;
    }
    const { base, input } = e.data;
    const t0 = performance.now();
    const { kit, bytes, fine: lib } = await loadKitLib<KitMeta>(base, input.lod === 0);
    fineIn = lib;
    const fetchMs = performance.now() - t0;
    const { fine: f, ...out } = layStacks(input, kit, bytes);
    fine = f;
    send({ ok: true, out, fetchMs }, out.chunks, [out.sinkIdx.buffer as ArrayBuffer, out.sinkD.buffer as ArrayBuffer, out.sinkK.buffer as ArrayBuffer, out.paint.a.buffer as ArrayBuffer, out.paint.b.buffer as ArrayBuffer]);
    void lib().catch(() => undefined);
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: String((err as Error)?.stack ?? err) });
  }
};
