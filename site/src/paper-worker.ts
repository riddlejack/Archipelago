// The paper model (paper-model.ts) in a worker of its own.
import { PaperModel, type PaperSays, type PaperWord, type Setting } from './paper-model';

const say = (w: PaperSays): void => (self as unknown as Worker).postMessage(w, 'stands' in w && w.stands ? [w.stands] : []);
let model: PaperModel | null = null;
self.onmessage = (e: MessageEvent<PaperWord | { canvas: OffscreenCanvas; as: Setting }>) => {
  if (!('canvas' in e.data)) { model?.hear(e.data); if ('quit' in e.data) self.close(); return; }
  try { model = new PaperModel(e.data.as, say, e.data.canvas); } catch { /* no card for a worker: the page tries */ }
  say({ ready: !!model && typeof requestAnimationFrame === 'function' });
};
