// One of several that look at photographs beside each other (eyes.ts).
import { ready, see } from './eye';
import type { Seen } from './reading';

export type Asked = { id: number; from: string; picture?: ImageBitmap };
export type Said = { id: number; seen?: Seen | null; failed?: string };
onmessage = async ({ data: q }: MessageEvent<Asked>) => {
  try {
    if (!q.picture) { await ready(q.from); postMessage({ id: q.id } satisfies Said); return; }
    const seen = await see(q.picture, q.from).finally(() => q.picture!.close());
    postMessage({ id: q.id, seen } satisfies Said);
  } catch (e) { postMessage({ id: q.id, failed: String(e) } satisfies Said); }
};
