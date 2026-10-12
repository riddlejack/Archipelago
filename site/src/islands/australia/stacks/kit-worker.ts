// The stacks' kit laid off the main thread (stacks/kitlay.ts is the laying, stacks/kit.ts the mount): fetches the
// kit's library (the same files as cliff/kit.ts, so the second request comes from the cache), lays the rock round
// each stack and sends the chunks back by transfer.
import { layStacks, type KitMeta, type LayInput } from './kitlay';

self.onmessage = async (e: MessageEvent<{ base: string; input: LayInput }>) => {
  try {
    const { base, input } = e.data;
    const t0 = performance.now();
    const [kit, bytes] = await Promise.all([
      fetch(`${base}/kit.json`).then((r) => r.json() as Promise<KitMeta>),
      fetch(`${base}/kit.bin`).then(async (r) => new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())),
    ]);
    const fetchMs = performance.now() - t0;
    const out = layStacks(input, kit, bytes);
    const transfer: ArrayBuffer[] = [out.sinkIdx.buffer as ArrayBuffer, out.sinkD.buffer as ArrayBuffer];
    for (const c of out.chunks) for (const a of [c.pos, c.nor, c.uv, c.col, c.lit, c.index]) transfer.push(a.buffer as ArrayBuffer);
    (self as unknown as Worker).postMessage({ ok: true, out, fetchMs }, transfer);
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: String((err as Error)?.stack ?? err) });
  }
};
