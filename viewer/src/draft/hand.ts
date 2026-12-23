// The worker that lends the maker a hand.
import type { Aside } from './ground';
import { picture } from './helper';

self.onmessage = (e: MessageEvent<Aside>) => { picture(e.data).then((b) => (self as unknown as Worker).postMessage(b), () => (self as unknown as Worker).postMessage(null)); };
