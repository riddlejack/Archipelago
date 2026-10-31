// Which intro film each window takes, by the page's own choice (flight28, October 28, 2026; site/src/islands/page/
// intro-films.ts chooseFilm, intro.ts). No browser: the choice is pure.
//
//   node tools/page-checks/intro-cover.mjs [island] [--fps 60|72] [--json <out>]
//
// For every window in screens.mjs (CSS size and device pixels, browser chrome taken off where a visitor's window has it)
// and for two browsers, one that plays HEVC (Safari, iOS, Chrome on a Mac, Chrome and Edge on Windows with the
// hardware) and one that plays only H.264 (Firefox, Chrome on Linux): the film it takes, the scale it is drawn at (its
// height in the window's canvas over the film's own: over 1 is enlarged), or `live` (no film fits: the island comes up
// as before). Then the totals and the bytes of each rendition.
import { readFileSync } from 'node:fs';
import { MAX_UP, chooseFilm } from '../../site/src/islands/page/intro-films.ts';
import { framedHeight } from '../../site/src/islands/widest.ts';
import { WINDOWS } from './screens.mjs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const id = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')) ?? 'high-places';
const fps = Number(opt('fps', 60));
const intros = JSON.parse(readFileSync(new URL('../../site/src/islands/page/intros.json', import.meta.url), 'utf8'));
const it = intros[id];
if (!it?.films) { console.error(`${id}: no renditions in intros.json`); process.exit(2); }

const HEVC = () => true;
const AVC = (mime) => mime.includes('avc1');
const rows = [];
let n = 0, liveH = 0, liveA = 0, softH = 0, softA = 0;
const fmt = (f, need) => (f ? `${f.file.replace(/^intro-/, '').replace(/\.mp4$/, '')} x${(need / f.h).toFixed(2)}` : 'live');
for (const [label, w, h, dpr] of WINDOWS) {
  // the height the film is fitted by: the window's, past 12:5 the live lens's taller frame (widest.ts)
  const need = framedHeight(w, h) * Math.min(dpr, 2);
  const a = chooseFilm(it.films, w, h, dpr, fps, HEVC), b = chooseFilm(it.films, w, h, dpr, fps, AVC);
  n++;
  if (!a) liveH++;
  else if (need / a.h > 1.02) softH++;
  if (!b) liveA++;
  else if (need / b.h > 1.02) softA++;
  rows.push({ label, w, h, dpr, aspect: Math.round((w / h) * 100) / 100, canvas: need, hevc: a?.file ?? null, hevcScale: a ? Math.round((need / a.h) * 100) / 100 : null, avc: b?.file ?? null, avcScale: b ? Math.round((need / b.h) * 100) / 100 : null });
  console.log(`${label.padEnd(44)} ${String(w).padStart(4)}x${String(h).padEnd(4)} @${String(dpr).padEnd(4)} ${(w / h).toFixed(2)}  canvas ${String(Math.round(need)).padStart(4)}  HEVC: ${fmt(a, need).padEnd(22)} H.264 only: ${fmt(b, need)}`);
}
console.log(`\n${id} at ${fps} fps, ${n} windows: HEVC browsers ${n - liveH} with a film (${softH} drawn over 1.02x, at most ${MAX_UP}x), ${liveH} live; H.264-only browsers ${n - liveA} with a film (${softA} over 1.02x), ${liveA} live`);
console.log('\nrenditions:');
for (const f of it.films) console.log(`  ${f.file.padEnd(28)} ${String(f.w).padStart(4)} x ${String(f.h).padEnd(4)} ${f.fps} fps  ${(f.bytes / 1e6).toFixed(2)} MB`);
console.log(`  all: ${(it.films.reduce((t, f) => t + f.bytes, 0) / 1e6).toFixed(1)} MB in ${it.films.length} files`);
if (opt('json')) (await import('node:fs')).writeFileSync(opt('json'), JSON.stringify({ id, fps, rows, films: it.films }, null, 1));
