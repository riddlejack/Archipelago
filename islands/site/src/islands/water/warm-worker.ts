// The warm start's fetch and decode off the main thread (warm.ts): the file's inflating and its sixteen channels'
// decoding took 95 to 135 ms of Australia's main thread inside the load. The mount posts the file's address, the bed
// and the still surface; the four textures come back transferred, not copied.
import { unpackState } from './warm';

interface Ask {
  url: string;
  bed: Float32Array;
  rest: Float32Array | null;
  level: number;
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage: (m: unknown, transfer?: Transferable[]) => void };
scope.onmessage = async (e) => {
  const { url, bed, rest, level } = e.data;
  try {
    const t0 = performance.now();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    const bytes = await res.arrayBuffer();
    const t1 = performance.now();
    const lv = Math.fround(level);
    const w = await unpackState(bytes, bed, rest ? (k) => rest[k] : () => lv);
    const t2 = performance.now();
    scope.postMessage({ header: w.header, tex: w.tex, bytes: bytes.byteLength, fetch: t1 - t0, decode: t2 - t1 }, w.tex.map((t) => t.buffer));
  } catch (err) {
    scope.postMessage({ error: String((err as Error)?.message ?? err) });
  }
};
