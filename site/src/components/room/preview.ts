// A photograph's blurred preview, drawn in its frame until the picture itself has loaded and decoded (site-2em,
// November 6, 2026: after a fling on his laptop four of six of Elevation's February photographs were flat colour boxes
// for about half a second; jack-review D, "After a fling, every strip and scene already has something in it"). Built
// once per photograph at build time from its smallest rendition: a 16 px webp (about 100 bytes) inside an SVG whose
// Gaussian blur is drawn at the frame's own size, so it reads as the photograph out of focus at any window, with no
// blocks. The lqip colour stays under it (a missing file or a browser without SVG filters keeps today's look).
// Build-time only (Node: sharp is Astro's own image library, in node_modules through astro).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Photo } from '../../lib/content';

const cache = new Map<string, string>();

/** The CSS background for a photograph's frame: its blurred preview over its lqip colour. */
export async function frameBackground(p: Photo): Promise<string> {
  const flat = p.renditions.lqip_hex;
  const smallest = [...p.renditions.sizes].sort((a, b) => a.w - b.w)[0];
  const key = smallest?.webp ?? p.id; // (a crop of it has files of its own)
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let out = flat;
  try {
    const file = smallest && join(process.cwd(), 'public', smallest.webp);
    if (file && existsSync(file)) {
      const { data, info } = await sharp(readFileSync(file))
        .resize(16, 16, { fit: 'inside' })
        .webp({ quality: 50 })
        .toBuffer({ resolveWithObject: true });
      const w = info.width;
      const h = info.height;
      // the blur in the tiny image's own units (about a fifth of its short side); the alpha pinned to 1 so the
      // blur does not fade the edges into the ground
      const sd = (Math.min(w, h) / 5).toFixed(2);
      const svg =
        `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' preserveAspectRatio='none'>` +
        `<filter id='b' color-interpolation-filters='sRGB' x='0' y='0' width='1' height='1'>` +
        `<feGaussianBlur stdDeviation='${sd}' edgeMode='duplicate'/>` +
        `<feComponentTransfer><feFuncA type='discrete' tableValues='1 1'/></feComponentTransfer></filter>` +
        `<image width='${w}' height='${h}' preserveAspectRatio='none' filter='url(#b)' ` +
        `href='data:image/webp;base64,${data.toString('base64')}'/></svg>`;
      // only the characters a data URL needs escaped (the SVG's own quotes are single), about half encodeURIComponent's size
      const esc = svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E');
      out = `${flat} url("data:image/svg+xml;charset=utf-8,${esc}") center / 100% 100% no-repeat`;
    }
  } catch {
    out = flat;
  }
  cache.set(key, out);
  return out;
}
