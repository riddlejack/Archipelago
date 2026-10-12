// The stacks' kit laid off the main thread (stacks/kitlay.ts is the laying, stacks/kit.ts the mount): fetches the
// kit's library (the same files as cliff/kit.ts, so the second request comes from the cache), lays the rock round
// each stack at the library's coarse level and sends the chunks back by transfer; then stays, and lays a chunk's
// fine level when the mount asks for it ({ fine: [stack, sector] }) as the camera comes near.
import { layStacks, type KitChunk, type KitMeta, type LayInput } from './kitlay';

let fine: ((k: number, sec: number) => KitChunk | null) | null = null;
const send = (msg: unknown, chunks: KitChunk[], extra: ArrayBuffer[] = []): void => {
  const transfer = [...extra];
  for (const c of chunks) for (const a of [c.pos, c.kmo, c.nor, c.fnor, c.uv, c.col, c.lit, c.index]) transfer.push(a.buffer as ArrayBuffer);
  (self as unknown as Worker).postMessage(msg, transfer);
};

self.onmessage = async (e: MessageEvent<{ base: string; input: LayInput } | { fine: [number, number] }>) => {
  try {
    if ('fine' in e.data) {
      const [k, sec] = e.data.fine;
      const t0 = performance.now();
      const c = fine ? fine(k, sec) : null;
      send({ ok: true, fine: [k, sec], chunk: c, ms: performance.now() - t0 }, c ? [c] : []);
      return;
    }
    const { base, input } = e.data;
    const t0 = performance.now();
    const [kit, bytes] = await Promise.all([
      fetch(`${base}/kit.json`).then((r) => r.json() as Promise<KitMeta>),
      fetch(`${base}/kit.bin`).then(async (r) => new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())),
    ]);
    const fetchMs = performance.now() - t0;
    const { fine: f, ...out } = layStacks(input, kit, bytes);
    fine = f;
    send({ ok: true, out, fetchMs }, out.chunks, [out.sinkIdx.buffer as ArrayBuffer, out.sinkD.buffer as ArrayBuffer, out.sinkK.buffer as ArrayBuffer, out.paint.a.buffer as ArrayBuffer, out.paint.b.buffer as ArrayBuffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: String((err as Error)?.stack ?? err) });
  }
};
