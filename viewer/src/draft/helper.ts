// A second pair of hands for the maker of drafts: one sum at a time and its answer as a picture, or all the houses. (The page opens a picture
// of any kind, whatever its name ends in.)
import { Frame } from './frame';
import { work, type Aside } from './ground';
import { houses } from './houses';
import { overland, type Part, type Plot } from './plot';

/** A plot without what can't be sent from one worker to another. */
export type Sent = Omit<Plot, 'frame' | 'ground'> & { lat: number; lon: number };

export async function picture(a: Aside): Promise<Blob> {
  const px = work(a), w = Math.round(Math.sqrt(px.length / 4)), c = new OffscreenCanvas(w, w);
  c.getContext('2d')!.putImageData(new ImageData(px, w, w), 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
}
export async function raise({ lat, lon, ...p }: Sent): Promise<Part> { return houses({ ...p, frame: new Frame(lat, lon), ground: overland(p.lands) }); }
