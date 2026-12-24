// What the maker of drafts lets others do beside it (hand.ts, a worker): each needs nothing but what it is given, and is the same to the bit
// wherever it is done. Pictures come back as files. (The page opens a picture of any kind, whatever its name ends in.)
import { Frame } from './frame';
import { ground, work, type Aside, type Grounds, type Roofs } from './ground';
import { heights, type Heights } from './heights';
import { houses } from './houses';
import { overland, type Plot, type Shape } from './plot';
import { seen, type Seen } from './sat';

/** A plot without what can't be sent from one worker to another. */
export type Sent = Omit<Plot, 'frame' | 'ground'> & { lat: number; lon: number };
const whole = ({ lat, lon, ...p }: Sent): Plot => ({ ...p, frame: new Frame(lat, lon), ground: overland(p.lands) });

export async function picture(a: Aside): Promise<Blob> {
  const px = work(a), w = Math.round(Math.sqrt(px.length / 4)), c = new OffscreenCanvas(w, w);
  c.getContext('2d')!.putImageData(new ImageData(px, w, w), 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
}

export interface AfarAsk { plot: Sent; layers: Shape[][]; sats: (Seen | null)[]; wet: (Uint8Array | null)[]; houses: Roofs }
export const JOBS = {
  picture,
  raise: async (p: Sent): ReturnType<typeof houses> => houses(whole(p)),
  heights: ({ lat, lon }: { lat: number; lon: number }, step: (done: number) => void): Promise<Heights> => heights(new Frame(lat, lon), step),
  /** the colours of the middle square and of the far ones */
  colours: ({ lat, lon, month }: { lat: number; lon: number; month: number }): Promise<(Seen | null)[]> => { const f = new Frame(lat, lon); return Promise.all([seen(f, 4300, 860, month, 20, 2), seen(f, 33000, 660, month, 160, 5)]); },
  /** the ground past the near square, with its pictures */
  afar: async ({ plot, layers, sats, wet, houses: roofs }: AfarAsk): Promise<Grounds> => {
    const { asides, ...g } = ground(whole(plot), layers, sats, wet, null, roofs, 1, 4);
    for (const { name, ask } of asides) g.files[`${name}.webp`] = await picture(ask);
    return g;
  },
};
export type Jobs = typeof JOBS;
export type Job = keyof Jobs;
export type Ask<J extends Job> = Parameters<Jobs[J]>[0];
export type Got<J extends Job> = Awaited<ReturnType<Jobs[J]>>;
/** Has a job done by whoever is free. */
export type Lend = <J extends Job>(job: J, ask: Ask<J>, step?: (done: number) => void) => Promise<Got<J>>;
/** Does it on the spot. */
export const here: Lend = <J extends Job>(job: J, ask: Ask<J>, step: (done: number) => void = () => undefined): Promise<Got<J>> => (JOBS[job] as unknown as (a: Ask<J>, s: typeof step) => Promise<Got<J>>)(ask, step);
