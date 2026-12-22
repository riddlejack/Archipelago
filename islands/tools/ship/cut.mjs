// The upload: a staged build (site/dist after astro build and stage-renditions) cut to what a visitor can reach, as
// APFS clones (no space until changed), into <outDir>. tools/ship/deploy.sh runs it on every deploy.
//
//   node tools/ship/cut.mjs <dist> <fetchedDir> <outDir> [--kind preview|production] [--site <origin>] [--keep-lab]
//
// Left out:
//   - island files (/_islands/**) that no run of fetched.mjs asked for and whose file name appears in no built page,
//     script, style or JSON (so a file the code can still name ships; a rejected bake nothing names does not); but
//     every file directly in an island's fallback folder ships (FALLBACK below);
//   - the lab pages (/lab/**), but on main the islands page and what is under it (/lab/islands/, its sources page
//     included); at release the islands page is /photography/ and every lab page is left out (ISLANDS_HREF,
//     islands-href.mjs; --keep-lab keeps all);
//   - superseded or held pages linked from nothing (SUPERSEDED below: /photography/hallstatt/, replaced by High places
//     on October 3, 2026; /projects/hedonics/, a draft held out of the launch).
// Written (round nine, October 16, 2026), by kind (default preview):
//   preview     robots.txt: no robot reads any of it;
//   production  robots.txt: everything but /lab/ (on main the islands page and its sources page allowed), and the
//               sitemap's line; sitemap.xml: every page of the upload that carries no noindex and is not under /lab/, absolute
//               against --site (default astro.config's, https://jackriddle.com).
// A robots.txt or sitemap.xml the build has of its own is kept. Also written: <outDir>-CUT.txt beside it (what was
// left out and why, the sizes). Prints the upload's size, its file count and its largest files.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { ISLANDS_HREF, ISLANDS_IN_LAB } from './islands-href.mjs';

const argv = process.argv.slice(2);
const keepLab = argv.includes('--keep-lab');
const flag = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i === -1 ? dflt : argv[i + 1]; };
const kind = flag('kind', 'preview');
const site = flag('site', 'https://jackriddle.com').replace(/\/$/, '');
const [dist, fetchedDir, out] = argv.filter((a, i) => !a.startsWith('--') && !['--kind', '--site'].includes(argv[i - 1]));
if (!dist || !fetchedDir || !out || !['preview', 'production'].includes(kind)) { console.error('usage: cut.mjs <dist> <fetchedDir> <outDir> [--kind preview|production] [--site <origin>] [--keep-lab]'); process.exit(2); }
/** The islands page's pictures, films and trips for every window and for a machine that cannot run an island
 *  (site/src/islands/page/fallback.ts, trip.ts, components/Trip.astro): /_islands/<id>/fallback/<file>, the file
 *  chosen at run time from fallbacks.json by the window's shape and size (wide or tall, poster-<h>, trip-a-<h> ...),
 *  so a visit at one window fetches a few of them and names none. All ship, but the capture's record (fallback.json)
 *  and anything in a folder below (a capture written one level too deep). Until October 21 the cut kept only what
 *  fetched.mjs's 2000 x 1200 visits fetched: a phone's film, the wide film and stills, the smaller posters and the
 *  trips at other heights were left out (about 540 MB). */
const FALLBACK = /^\/_islands\/[^/]+\/fallback\/(?!fallback\.json$)[^/]+$/;
/** Pages superseded or held, and linked from nothing: never uploaded (their folder, every file in it). Hedonics is held
 *  out of the launch (brief 1.6, November 23, 2026): its record is a draft (lib/projects.ts), so a publish build makes
 *  an empty page nothing links to. Take it out of this list when Jack approves its words. */
const SUPERSEDED = ['/photography/hallstatt/', '/projects/hedonics/'];
if (existsSync(out)) { console.error(`${out} exists: remove it first`); process.exit(2); }

const walk = (d, acc = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p, acc); else if (e.isFile()) acc.push(p); } return acc; };
const files = walk(dist).map((p) => ({ abs: p, path: '/' + relative(dist, p), size: statSync(p).size }));

const fetched = new Set();
for (const f of readdirSync(fetchedDir).filter((f) => f.endsWith('.json'))) {
  for (const r of JSON.parse(readFileSync(join(fetchedDir, f), 'utf8')).requests) {
    if (!r.failed && (r.status ?? 0) < 400) fetched.add(decodeURIComponent(r.url.split('?')[0]));
  }
}
// every name the built code could ask for: the text of every page, script, style and JSON outside the island data
const text = files.filter((f) => /\.(html|js|mjs|css|json)$/.test(f.path) && !f.path.startsWith('/_islands/') && !f.path.startsWith('/photos/'))
  .map((f) => readFileSync(f.abs, 'utf8')).join('\n');
const named = (p) => text.includes(basename(p));

const left = [];
const ship = [];
for (const f of files) {
  let why = null;
  if (f.path.startsWith('/_islands/') && !fetched.has(f.path) && !named(f.path) && !FALLBACK.test(f.path)) why = 'island file never fetched and named nowhere';
  else if (!keepLab && f.path.startsWith('/lab/') && !(ISLANDS_IN_LAB && f.path.startsWith(ISLANDS_HREF))) why = 'lab page';
  else if (SUPERSEDED.some((d) => f.path.startsWith(d))) why = 'superseded or held page, linked from nothing';
  (why ? left : ship).push({ ...f, why });
}
mkdirSync(out, { recursive: true });
for (const f of ship) {
  const to = join(out, f.path);
  mkdirSync(join(to, '..'), { recursive: true });
  execFileSync('cp', ['-c', f.abs, to]);
}
// what a robot may read, and (production) the sitemap of what it should
const pages = ship.filter((f) => f.path.endsWith('.html'));
const indexable = pages.filter((f) => !f.path.startsWith('/lab/') && !/<meta[^>]+name=["']?robots["']?[^>]+noindex/i.test(readFileSync(f.abs, 'utf8')));
const pageUrl = (p) => site + p.replace(/index\.html$/, '');
if (!existsSync(join(out, 'robots.txt'))) {
  writeFileSync(join(out, 'robots.txt'), kind === 'preview'
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\n${ISLANDS_IN_LAB ? `Allow: ${ISLANDS_HREF}\n` : ''}Disallow: /lab/\n\nSitemap: ${site}/sitemap.xml\n`);
}
if (kind === 'production' && !existsSync(join(out, 'sitemap.xml'))) {
  const urls = indexable.map((f) => pageUrl(f.path)).sort();
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
}
const mb = (n) => (n / 1e6).toFixed(1);
const sum = (l) => l.reduce((a, f) => a + f.size, 0);
const lines = [`${kind} upload ${mb(sum(ship))} MB, ${ship.length} files (${pages.length} pages; ${kind === 'production' ? `${indexable.length} in the sitemap` : 'robots: none'}); left out ${mb(sum(left))} MB, ${left.length} files`];
const byWhy = new Map();
for (const f of left) byWhy.set(f.why, (byWhy.get(f.why) ?? 0) + f.size);
for (const [w, n] of byWhy) lines.push(`  left out: ${w}: ${mb(n)} MB`);
lines.push('largest files shipped:');
for (const f of [...ship].sort((a, b) => b.size - a.size).slice(0, 10)) lines.push(`  ${mb(f.size)} ${f.path}`);
lines.push('', 'pages:', ...pages.map((f) => `  ${f.path}${indexable.includes(f) ? '' : ' (not indexed)'}`));
lines.push('', 'left out:', ...left.map((f) => `  ${f.path} (${f.why})`));
writeFileSync(join(out, '..', `${basename(out)}-CUT.txt`), lines.join('\n') + '\n');
console.log(lines.slice(0, 15).join('\n'));
