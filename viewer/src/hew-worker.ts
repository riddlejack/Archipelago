// hewn.ts' worker: it is handed the wall square by square, and cuts one at a time.
import './hypot';
import { Hew, type Cut, type Rock, type Wall } from './hew';

export type HewAsk = { wall: Wall } | { rock: Rock } | { id: number; which: number; cuts: Uint8Array };
export type HewAnswer = { id: number; cut?: Cut; error?: string };

let hew: Hew | null = null;
const say = (a: HewAnswer, give: ArrayBuffer[] = []): void => (self as unknown as Worker).postMessage(a, give);
self.onmessage = ({ data: q }: MessageEvent<HewAsk>) => {
  if ('wall' in q) hew = new Hew(q.wall);
  else if ('rock' in q) hew!.add(q.rock);
  else try {
    const cut = hew!.finer(q.which, q.cuts);
    say({ id: q.id, cut }, [cut.at, cut.idx, ...cut.rest.map((r) => r.a)].map((a) => a.buffer as ArrayBuffer));
  } catch (e) { say({ id: q.id, error: String(e) }); }
};
