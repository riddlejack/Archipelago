// Paints one angle's row of the forest's drawn trees off the main thread (tree-sheets.ts; trees.ts starts five).
import { paintRow } from './tree-sheets';

self.onmessage = (ev: MessageEvent<number>) => {
  const { look, high, boxes } = paintRow(ev.data);
  (self as unknown as Worker).postMessage({ k: ev.data, look, high, boxes }, [look.buffer, high.buffer]);
};
