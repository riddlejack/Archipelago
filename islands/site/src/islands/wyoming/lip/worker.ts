// His lip's worker: grows the bush, the bank and the thistles off the page's main thread (grow.ts) and hands the
// arrays back without copying.
import { growLip, type LipInput, type Part } from './grow';

self.onmessage = (e: MessageEvent<LipInput>) => {
  try {
    const out = growLip(e.data);
    const parts: Part[] = [out.bush, out.wood, out.bank, out.thistle];
    const transfer: Transferable[] = [];
    for (const p of parts) transfer.push(p.position.buffer, p.normal.buffer, p.color.buffer, p.side.buffer, p.sway.buffer);
    (self as unknown as Worker).postMessage(out, transfer);
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: String((err as Error)?.stack ?? err) });
  }
};
