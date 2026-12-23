// A second pair of hands for the maker of drafts: one sum at a time, its answer as a picture. (The page opens a picture of any kind, whatever its name ends in.)
import { work, type Aside } from './ground';

export async function picture(a: Aside): Promise<Blob> {
  const px = work(a), w = Math.round(Math.sqrt(px.length / 4)), c = new OffscreenCanvas(w, w);
  c.getContext('2d')!.putImageData(new ImageData(px, w, w), 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
}
