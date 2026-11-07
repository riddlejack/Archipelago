// Wyoming island, his sky's high layer made off the page's thread (his-sky.ts, E19): the tile's side in, its RGBA out.
import { highTileData } from './his-sky-tile';

self.onmessage = (e: MessageEvent<number>) => {
  const d = highTileData(e.data);
  (self as unknown as Worker).postMessage(d, [d.buffer as ArrayBuffer]);
};
