// ground.ts's normal textures made off the page's thread (speed build, lever 5): the heights in, the bytes back
// (transferred). The same function as the page's (normal-bytes.ts), so the same bytes.
import { normalBytes } from './normal-bytes';

interface Ask { id: number; w: number; h: number; W: number; D: number; ground: Float32Array; wide: boolean }
const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage: (m: unknown, transfer?: Transferable[]) => void };
scope.onmessage = (e) => {
  const { id, w, h, W, D, ground, wide } = e.data;
  try {
    const px = normalBytes(w, h, W, D, ground, wide);
    scope.postMessage({ id, px }, [px.buffer]);
  } catch (err) {
    scope.postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
