// The six islands' turns as one film (R10, October 23, 2026), for the strip and the ring (site/src/components/
// IslandStrip.astro, IslandRing.astro, island-strip.ts). Six films playing at once halved the island's frame rate on the
// islands page (tools/page-checks/enter.mjs under the timing lock, Sand to sea: the flight's median frame 33.3 ms with
// the six playing, 16.7 with one or none; the multiply blend made no difference), so the page plays one: the six
// turn.mp4 of tools/ship/nav-loops.mjs side by side in the islands' order (words.ts ORDER), 240 x 160 each, and the
// strip draws each island's part of every frame into its own canvas (one decoder; the same 16.7 ms with all six
// turning). Re-run after nav-loops.mjs.
//
//   node tools/ship/nav-turns.mjs [--crf 26]
//
// Writes site/public/_islands/nav/turns.mp4 and merges `film` ({ v, order, tile, bytes, crf }) into
// site/src/islands/page/nav-loops.json. Needs ffmpeg (libx264) on the PATH.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = join(ROOT, 'site');
const argv = process.argv.slice(2);
const i = argv.indexOf('--crf');
const CRF = i >= 0 ? Number(argv[i + 1]) : 26;
// the islands page's order (site/src/islands/page/words.ts ORDER); a tile's place in the film is its index here
const words = readFileSync(join(SITE, 'src/islands/page/words.ts'), 'utf8');
const ORDER = JSON.parse(/export const ORDER = (\[[^\]]+\])/.exec(words)[1].replace(/'/g, '"'));
const manifestPath = join(SITE, 'src/islands/page/nav-loops.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const [w, h] = manifest.size ?? [240, 160];
const inputs = ORDER.flatMap((id) => ['-i', join(SITE, 'public/_islands', id, 'nav', 'turn.mp4')]);
const out = join(SITE, 'public/_islands/nav/turns.mp4');
mkdirSync(dirname(out), { recursive: true });
const stack = `${ORDER.map((_, k) => `[${k}:v]scale=${w}:${h}[v${k}]`).join(';')};${ORDER.map((_, k) => `[v${k}]`).join('')}hstack=inputs=${ORDER.length},format=yuv420p`;
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', stack, '-c:v', 'libx264', '-preset', 'slower', '-crf', String(CRF), '-profile:v', 'high', '-pix_fmt', 'yuv420p',
  // the colour tags as nav-loops.mjs (and fallback-capture.mjs) write them: BT.709, the sRGB transfer, in the stream
  '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=13:matrix_coefficients=1:video_full_range_flag=0',
  '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-an', out]);
const bytes = statSync(out).size;
const v = createHash('sha1').update(readFileSync(out)).digest('hex').slice(0, 8);
manifest.film = { v, order: ORDER, tile: [w, h], bytes, crf: CRF };
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`turns.mp4: ${ORDER.length} tiles of ${w} x ${h}, ${(bytes / 1024).toFixed(0)} KB at CRF ${CRF}, v ${v}`);
