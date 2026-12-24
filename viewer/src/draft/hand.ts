// The worker that lends the maker a hand.
import '../hypot';
import type { Aside } from './ground';
import { picture, raise, type Sent } from './helper';
import type { Files, Part } from './plot';

export type Task = { picture: Aside } | { raise: Sent };
export type Done = Blob | Part | null;
const post = (d: Done, give: Transferable[] = []): void => (self as unknown as Worker).postMessage(d, give);
/** The memory behind some files, to be handed over and not copied. */
export function memory(files: Files): ArrayBuffer[] {
  const give = new Set<ArrayBuffer>();
  for (const f of Object.values(files)) { if (f instanceof ArrayBuffer) give.add(f); else if (ArrayBuffer.isView(f)) give.add(f.buffer as ArrayBuffer); }
  return [...give];
}

self.onmessage = (e: MessageEvent<Task>) => {
  const t = e.data;
  ('picture' in t ? picture(t.picture).then((b) => post(b)) : raise(t.raise).then((p) => post(p, memory(p.files)))).catch((err) => { console.warn('draft: a hand let go', err); post(null); });
};
