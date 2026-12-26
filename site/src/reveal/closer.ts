// A SECOND LOOK: an AI that sees a photo names the right street, but holds it against no map, and is a few hundred meters off. With a map of the place beside the photo it
// finds the corner: fourteen photos from around the world went from 178 to 15 meters in the middle (blind, 2026-12-26). An AI that can run commands draws such maps by
// itself (guesses.ts tells it how); for one in a chat the page draws the same map here, to be handed over by the visitor like the question before.
import { sheet, SIZE } from '../../../tools/spot/sheet.mjs';
import type { Eyed, Guess } from './guesses';

/** Nearer than this, kilometers, a map tells an AI nothing more. */
export const NEAR = 0.05;
const inflate = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
/** A place on a map that carries a number, for "this corner in the photo is 37". */
export interface Point { n: number; lat: number; lon: number; /** meters over the sea */ h?: number; what: string }
export interface Drawn { picture: Blob; /** what is named on it */ words: string; points: Point[] }
/** The map round a guess, with the view the AI had in mind once it is that close. */
export const closer = (g: Guess, eyed: Eyed | undefined, signal: AbortSignal): Promise<Drawn> => drawn(g, Math.min(1.5, Math.max(0.2, 1.2 * g.radius)), { across: eyed?.across ?? 60 }, signal);
/** `km`: from its middle to its edge; `across`: the view is drawn in as a cone so many degrees wide; `numbers`: so many places on it carry one, counted `from`. */
export async function drawn(g: { lat: number; lon: number; bearing?: number }, km: number, { across, numbers = 0, from = 1 }: { across?: number; numbers?: number; from?: number }, signal: AbortSignal): Promise<Drawn> {
  const get = async (url: string): Promise<Response | null> => { const r = await fetch(url, { signal }); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw new Error(`${r.status}`); return r; };
  const { svg, named, points } = await sheet({ lat: g.lat, lon: g.lon, km, marks: across && g.bearing !== undefined ? [[g.lat, g.lon, g.bearing, across]] : [], plain: true, numbers, from, get, inflate });
  const image = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    image.src = url;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), c = canvas.getContext('2d')!;
    c.fillStyle = '#f4f1ea';
    c.fillRect(0, 0, SIZE, SIZE);
    c.drawImage(image, 0, 0, SIZE, SIZE);
    const picture = await new Promise<Blob | null>((f) => canvas.toBlob(f, 'image/png'));
    if (!picture) throw new Error('no picture');
    return { picture, words: named.slice(0, 40).map((n) => n.line).join('\n'), points };
  } finally { URL.revokeObjectURL(url); }
}
