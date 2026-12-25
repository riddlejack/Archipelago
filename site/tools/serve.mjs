// Serves the built site as a static host would, with its data and worlds from wherever they lie, and pieces of files for who asks for a range.
//   node site/tools/serve.mjs [--port 8080] [--data DIR] [--worlds DIR] [--earth DIR] [--built DIR] [--dist DIR] [--stub WORLD]
// --built is what `photocopy publish` made: worlds/, files/ and atlas.json. --data holds kits/, lib/ and places/; --worlds the finished worlds and their index.json; --stub a world to stand in for every draft (?stub).
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url)), arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const dirs = { data: arg('data', '/home/user/site-data'), worlds: arg('worlds', join(here, '../worlds')), earth: arg('earth', join(here, '../earth')), stub: arg('stub', null), ...(arg('built') ? { worlds: join(arg('built'), 'worlds'), files: join(arg('built'), 'files') } : {}) }, dist = arg('dist', join(here, 'dist')), port = Number(arg('port', 8080));
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };

createServer(async (q, r) => {
  let path;
  try { path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); } catch { r.writeHead(400); return r.end(); }
  const [, top, ...rest] = path.split('/');
  const root = resolve(dirs[top] ?? (path === '/atlas.json' && arg('built') ? arg('built') : dist)), file = resolve(join(root, dirs[top] ? rest.join('/') : path === '/' ? 'index.html' : path));
  const s = file.startsWith(root + sep) ? await stat(file).catch(() => null) : null;
  if (!s?.isFile()) { r.writeHead(404, { 'content-type': 'text/plain' }); return r.end('not here'); }
  const head = { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache' }, m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? '');
  if (!m) { r.writeHead(200, { ...head, 'content-length': s.size }); return q.method === 'HEAD' ? r.end() : createReadStream(file).pipe(r); }
  const a = m[1] ? Number(m[1]) : s.size - Number(m[2]), b = m[1] && m[2] ? Math.min(Number(m[2]), s.size - 1) : s.size - 1;
  if (a > b || a < 0) { r.writeHead(416, { 'content-range': `bytes */${s.size}` }); return r.end(); }
  r.writeHead(206, { ...head, 'content-length': b - a + 1, 'content-range': `bytes ${a}-${b}/${s.size}` });
  createReadStream(file, { start: a, end: b }).pipe(r);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
