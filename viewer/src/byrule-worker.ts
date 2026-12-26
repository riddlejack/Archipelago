// The worker that raises a finished world's great buildings (byrule.ts).
import { memory } from './draft/give';
import { raiseAll, type Sites } from './byrule';

self.onmessage = (e: MessageEvent<Sites>) => { void raiseAll(e.data).then((m) => (self as unknown as Worker).postMessage(m, memory(m))); };
