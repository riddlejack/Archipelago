// The share pictures (lib/share.ts): /share/<id>.jpg, 1200 px wide JPEG, made at build time from what is already in
// public/: the islands page's from the poster of the island its plain address opens (lib/share.ts firstIsland:
// public/_islands/<id>/fallback/poster-1200.jpg, 2400 x 1200), a
// room's from its cover's widest WebP rendition. Nothing new is photographed or cropped: the source's own shape.
import type { APIRoute, GetStaticPaths } from 'astro';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { SHARE_W, firstIsland, shareCover, shareIds, type ShareId } from '../../lib/share';

// the site's folder: astro runs there (dev and build alike); the bundled module's own URL is not under src/
const PUBLIC = join(process.cwd(), 'public') + '/';

export const getStaticPaths: GetStaticPaths = () => shareIds().map((id) => ({ params: { id } }));

export const GET: APIRoute = async ({ params }) => {
  const id = params.id as ShareId;
  let src: string;
  if (id === 'islands') src = `${PUBLIC}_islands/${firstIsland()}/fallback/poster-1200.jpg`;
  else {
    const p = shareCover(id);
    if (!p) return new Response(null, { status: 404 });
    const widest = [...p.renditions.sizes].sort((a, b) => b.w - a.w)[0];
    src = PUBLIC + widest.webp.replace(/^\//, '');
  }
  const jpg = await sharp(await readFile(src)).resize({ width: SHARE_W }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
};
