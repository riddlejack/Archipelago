// Packs the built site with its data into one folder that opens on a computer with nothing but Node on it, or can be put on any static host.
//   node site/tools/pack.mjs OUT --data DIR [--worlds DIR] [--earth DIR] [--built DIR [--beside DIR]]
//   --built is what `photocopy publish` made: worlds/, files/ and atlas.json
//   --beside lays that into a folder of its own instead, called "Finished places", for a download that would be too large in one: it is found when it lies beside OUT
// OUT/site is what a host serves. "Open Photocopy.command" (macOS, Linux) and "Open Photocopy.bat" (Windows) serve it here and open the browser.
import { chmod, cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lacks, told } from './data.mjs';

const here = fileURLToPath(new URL('..', import.meta.url)), arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1]; }, out = process.argv[2];
if (!out || out.startsWith('--') || !arg('data')) { console.error('node site/tools/pack.mjs OUT --data DIR [--worlds DIR] [--earth DIR] [--built DIR [--beside DIR]]'); process.exit(1); }
if ((await readdir(out).catch(() => [])).length) { console.error(`${out} is not empty`); process.exit(1); }
console.log(told(await lacks(resolve(arg('data')))));
const site = join(resolve(out), 'site'), apart = arg('beside');
if (apart && (!basename(resolve(apart)).startsWith('Finished places') || (await readdir(apart).catch(() => [])).length)) { console.error('--beside takes a new folder called "Finished places"'); process.exit(1); }
await mkdir(site, { recursive: true });
await cp(join(here, 'dist'), site, { recursive: true });
await cp(join(here, 'host/_headers'), join(site, '_headers'));
await mkdir(join(site, 'data'), { recursive: true });
await cp(fileURLToPath(new URL('../host/sources.json', import.meta.url)), join(site, 'data', 'sources.json')); // where the open maps are read (viewer/src/sources.ts)
for (const d of ['kits', 'lib', 'places']) await cp(join(arg('data'), d), join(site, 'data', d), { recursive: true });
if (await stat(join(arg('data'), 'half')).catch(() => null)) await cp(join(arg('data'), 'half'), join(site, 'data', 'half'), { recursive: true }); // the library's pictures for phones and slow lines
if (await stat(join(arg('data'), 'lineup')).catch(() => null)) await cp(join(arg('data'), 'lineup'), join(site, 'data', 'lineup'), { recursive: true }); // the network that helps to line up a photo (tools/network.mjs)
if (await stat(join(arg('data'), 'street')).catch(() => null)) await cp(join(arg('data'), 'street'), join(site, 'data', 'street'), { recursive: true }); // what a town's streets are told by in a photo (locate/browser.py)
if (await stat(join(arg('data'), 'sight')).catch(() => null)) await cp(join(arg('data'), 'sight'), join(site, 'data', 'sight'), { recursive: true }); // famous sights, known from thousands of people's photos (viewer/src/sight/)
if (await stat(join(arg('data'), 'eye')).catch(() => null)) await cp(join(arg('data'), 'eye'), join(site, 'data', 'eye'), { recursive: true }); // what reads a great building's photo (viewer/src/draft/great/eye.ts)
if (await stat(join(arg('data'), 'cost')).catch(() => null)) await cp(join(arg('data'), 'cost'), join(site, 'data', 'cost'), { recursive: true }); // what a place costs, as measured (src/cost.ts)
else { await mkdir(join(site, 'data', 'cost')); await writeFile(join(site, 'data', 'cost', 'cost.json'), '{"rows":[]}'); } // nothing measured: the page asks all the same, and says nothing of it
if (await stat(join(arg('data'), 'skies')).catch(() => null)) await cp(join(arg('data'), 'skies'), join(site, 'data', 'skies'), { recursive: true }); // which satellite pictures are clear (tools/skies.mjs)
if (await stat(join(arg('data'), 'tall')).catch(() => null)) await cp(join(arg('data'), 'tall'), join(site, 'data', 'tall'), { recursive: true }); // the towers behind the drafts
for (const d of ['worlds', 'earth']) if (arg(d) && await stat(arg(d)).catch(() => null)) await cp(arg(d), join(site, d), { recursive: true });
// what `photocopy publish` laid out: worlds/, files/ and atlas.json beside each other, as they name one another
for (const d of ['worlds', 'files', 'atlas.json']) if (arg('built') && await stat(join(arg('built'), d)).catch(() => null)) await cp(join(arg('built'), d), join(apart ?? site, d), { recursive: true, ...(apart ? { filter: (f) => !f.endsWith('.half.webp') } : {}) });
// (a download is opened on a computer, which has no use for the small pictures made for phones)
if (apart) for (const w of JSON.parse(await readFile(join(apart, 'worlds/index.json'), 'utf8'))) {
  const f = join(apart, w.path, 'world.json'), doc = JSON.parse(await readFile(f, 'utf8'));
  await writeFile(f, JSON.stringify({ ...doc, halves: [] }));
}
await writeFile(join(out, 'serve.mjs'), `// Serves the folder "site" to this computer only, and opens the browser on it.
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('./site', import.meta.url))), beside = resolve(root, '../..');
// places built in full, which come as downloads of their own: every folder "Finished places..." beside this one. A Mac unpacks a download in two
// halves into two folders, so each file is looked for in all of them, and first in the newest that has a list of the places. What was too
// much for that download lies in the folder "site" itself
const folders = [];
for (const e of await readdir(beside, { withFileTypes: true }).catch(() => [])) {
  const at = join(beside, e.name);
  if (e.isDirectory() && e.name.startsWith('Finished places')) folders.push({ at, made: (await stat(join(at, 'worlds/index.json')).catch(() => null))?.mtimeMs ?? 0 });
}
folders.sort((a, b) => b.made - a.made);
const places = folders[0]?.made ? folders.map((f) => f.at) : [];
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  let path;
  try { path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); } catch { r.writeHead(400); return r.end(); }
  let file, s = null;
  for (const from of /^[\\\\/](worlds[\\\\/]|files[\\\\/]|atlas\\.json$)/.test(path) && places.length ? [...places, root] : [root]) {
    file = resolve(join(from, path === '/' ? 'index.html' : path));
    s = file.startsWith(from + sep) ? await stat(file).catch(() => null) : null;
    if (s?.isFile()) break;
  }
  if (!s?.isFile()) { r.writeHead(404, { 'content-type': 'text/plain' }); return r.end('not here'); }
  r.writeHead(200, { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream', 'content-length': s.size, 'cache-control': 'no-cache' });
  if (q.method === 'HEAD') r.end(); else createReadStream(file).pipe(r);
});
let port = 8484;
server.on('error', (e) => { if (e.code === 'EADDRINUSE' && port < 8500) server.listen(++port, '127.0.0.1'); else throw e; });
server.on('listening', () => {
  const url = \`http://127.0.0.1:\${port}/\`;
  console.log(\`Photocopy is at \${url}\\n\${places.length ? 'With the finished places.' : 'Without "Finished places": put that folder beside this one to have them.'}\\nClose this window to stop it.\`);
  if (!process.env.QUIET) spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [url], { stdio: 'ignore' }).on('error', () => {});
});
server.listen(port, '127.0.0.1');
`);
await writeFile(join(out, 'Open Photocopy.command'), `#!/bin/bash -l
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "This needs Node: https://nodejs.org"; read -r; exit 1; fi
exec node serve.mjs
`);
await chmod(join(out, 'Open Photocopy.command'), 0o755);
await writeFile(join(out, 'Open Photocopy.bat'), '@cd /d "%~dp0"\r\n@node serve.mjs\r\n@pause\r\n');
console.log(`${out} is ready${apart ? `, and ${apart}` : ''}`);
