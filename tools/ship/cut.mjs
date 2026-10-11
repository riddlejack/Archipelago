// The upload: a staged build (site/dist after astro build and stage-renditions) cut to what a visitor can reach, as
// APFS clones (no space until changed), into <outDir>.
//
//   node tools/ship/cut.mjs <dist> <fetchedDir> <outDir> [--keep-lab]
//
// Left out:
//   - island files (/_islands/**) that no run of fetched.mjs asked for and whose file name appears in no built page,
//     script, style or JSON (so a file the code can still name ships; a rejected bake nothing names does not);
//   - the lab pages (/lab/**) but the islands page (/lab/islands/), until the release moves it (--keep-lab keeps all).
// Written: <outDir>/robots.txt (no robot reads any of it: a preview) unless the build has one; CUT.txt (what was left
// out and why, the sizes). Prints the upload's size, its file count and its largest files.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const argv = process.argv.slice(2);
const keepLab = argv.includes('--keep-lab');
const [dist, fetchedDir, out] = argv.filter((a) => !a.startsWith('--'));
if (!dist || !fetchedDir || !out) { console.error('usage: cut.mjs <dist> <fetchedDir> <outDir> [--keep-lab]'); process.exit(2); }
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
  if (f.path.startsWith('/_islands/') && !fetched.has(f.path) && !named(f.path)) why = 'island file never fetched and named nowhere';
  else if (!keepLab && f.path.startsWith('/lab/') && !f.path.startsWith('/lab/islands/')) why = 'lab page';
  (why ? left : ship).push({ ...f, why });
}
mkdirSync(out, { recursive: true });
for (const f of ship) {
  const to = join(out, f.path);
  mkdirSync(join(to, '..'), { recursive: true });
  execFileSync('cp', ['-c', f.abs, to]);
}
if (!existsSync(join(out, 'robots.txt'))) writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
const mb = (n) => (n / 1e6).toFixed(1);
const sum = (l) => l.reduce((a, f) => a + f.size, 0);
const lines = [`upload ${mb(sum(ship))} MB, ${ship.length} files; left out ${mb(sum(left))} MB, ${left.length} files`];
const byWhy = new Map();
for (const f of left) byWhy.set(f.why, (byWhy.get(f.why) ?? 0) + f.size);
for (const [w, n] of byWhy) lines.push(`  left out: ${w}: ${mb(n)} MB`);
lines.push('largest files shipped:');
for (const f of [...ship].sort((a, b) => b.size - a.size).slice(0, 10)) lines.push(`  ${mb(f.size)} ${f.path}`);
lines.push('', 'left out:', ...left.map((f) => `  ${f.path} (${f.why})`));
writeFileSync(join(out, '..', `${basename(out)}-CUT.txt`), lines.join('\n') + '\n');
console.log(lines.slice(0, 15).join('\n'));
