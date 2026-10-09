// The sage's worker (round three, builder L: the island shown whole within 2 s). Two jobs, each in a worker of its own:
//   { job: 'library', seed, k, of } grow and pack the plants k, k + of, ... of the library (pack.ts growPart); answers once
//   { job: 'strip', ...StripJob }  place a strip of a mapped cut and answer { placed }; then, sent { plants }, work out
//                                  its cells and far blocks and answer { cells } (strip.ts)
import { growPart } from './pack';
import { Strip, type StripJob, type StripPlants } from './strip';

const post = (msg: unknown, transfer: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(msg, transfer);
let strip: Strip | null = null;

self.onmessage = async (e: MessageEvent) => {
  const d = e.data;
  try {
    if (d.job === 'library') {
      const p = await growPart(d.seed, d.k ?? 0, d.of ?? 1);
      post(p, p.plants.flatMap((g) => [g.blades.buffer, g.wood.buffer]));
    } else if (d.job === 'strip') {
      const got = Date.now();
      strip = new Strip(d as StripJob);
      const placed = strip.place();
      (placed as unknown as { wall: number[] }).wall = [got, Date.now()];
      post({ placed }, [placed.east.buffer, placed.north.buffer, placed.radius.buffer, placed.kind.buffer, placed.h.buffer, placed.rank.buffer]);
    } else if (d.plants && strip) {
      const cells = strip.cells(d as StripPlants);
      post({ cells }, [cells.keys.buffer, cells.counts.buffer, cells.low.buffer, cells.high.buffer, cells.plants.buffer, cells.blocks.buffer, ...cells.cards.map((c) => c.buffer), ...cells.shade.map((c) => c.buffer)]);
    }
  } catch (err) {
    post({ error: String((err as Error)?.stack ?? err) }, []);
  }
};
