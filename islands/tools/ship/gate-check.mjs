// The preview's password checked on the cut, here, before any upload (tools/ship/deploy.sh preview runs it; no
// Cloudflare account is used): `wrangler pages dev` serves <root>/upload with <root>/functions (the gate,
// tools/ship/functions/_middleware.js) on 127.0.0.1:<port>, a throwaway user and password given as bindings. Fails
// (exit 1) unless:
//   - / without a credential answers 401 with `WWW-Authenticate: Basic` and no-store; with a wrong password 401; with
//     the right one 200, HTML;
//   - the islands page (<islandsPath>) with it: 200; /robots.txt without one: 200, Disallow: /;
//   - a film (the largest .mp4 of the upload) asked for bounded and suffix ranges with it: 206 with the exact
//     bytes and length; a range past EOF answers 416, and a range without the credential answers 401;
//   - an island .bin with it: Content-Type application/x-protobuf (tools/ship/_headers through the function);
//   - an /_astro/ bundle with it: Cache-Control immutable; a photograph under /photos/ with it: 200;
//   - an address that does not exist, with it: 404; a lab page (/lab/covers/) at release: 404.
// With --production (November 21, 2026: production's films answer ranges through functions-live/_middleware.js, which
// <root>/upload/_routes.json routes only media to) the same checks without any credential, and instead of the
// password: / and the islands page 200 without one, no 401 anywhere, robots.txt production's (no Disallow: /), a film
// fetched whole says Accept-Ranges: bytes.
//
//   node tools/ship/gate-check.mjs <root> <port> [islandsPath] [--production]
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, openSync, readSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const production = process.argv.includes('--production');
const [root, port, islands = '/lab/islands/'] = process.argv.slice(2).filter((a) => a !== '--production');
if (!root || !port) { console.error('usage: gate-check.mjs <root> <port> [islandsPath] [--production]'); process.exit(2); }
const upload = join(root, 'upload');
if (!existsSync(join(root, 'functions', '_middleware.js'))) { console.error(`no ${join(root, 'functions', '_middleware.js')}`); process.exit(1); }

const walk = (d, acc = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p, acc); else if (e.isFile()) acc.push(p); } return acc; };
const files = walk(upload).map((p) => ({ abs: p, path: '/' + relative(upload, p), size: statSync(p).size }));
const pick = (re, by = (a, b) => b.size - a.size) => files.filter((f) => re.test(f.path)).sort(by)[0];
const film = pick(/\.mp4$/);
const bin = pick(/^\/_islands\/.*\.bin$/, (a, b) => a.size - b.size);
const bundle = pick(/^\/_astro\/.*\.js$/, (a, b) => a.size - b.size);
const photo = pick(/^\/photos\/.*\.(webp|jpg|avif)$/, (a, b) => a.size - b.size);

const user = 'gate';
const password = randomBytes(12).toString('hex');
const base = `http://127.0.0.1:${port}`;
const child = spawn('npx', ['-y', 'wrangler@4', 'pages', 'dev', 'upload', '--ip', '127.0.0.1', '--port', String(port),
  '--compatibility-date', '2026-10-01', '--binding', `PREVIEW_USER=${user}`, '--binding', `PREVIEW_PASSWORD=${password}`],
{ cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
let log = '';
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });
const stop = () => { try { process.kill(-child.pid, 'SIGTERM'); } catch {} };
process.on('exit', stop);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const auth = (u, p) => ({ Authorization: `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}` });
const get = (path, headers = {}) => fetch(base + path, { headers, redirect: 'manual' });

let up = false;
for (let i = 0; i < 240 && !up; i++) {
  try { await get('/robots.txt'); up = true; } catch { await sleep(500); }
  if (child.exitCode !== null) break;
}
if (!up) { console.error(`wrangler pages dev did not come up on ${port}:\n${log.slice(-2000)}`); process.exit(1); }

const problems = [];
const lines = [];
const expect = (name, cond, got) => { lines.push(`  ${cond ? 'ok  ' : 'FAIL'} ${name}: ${got}`); if (!cond) problems.push(name); };
const bytesOf = (f, start, end) => { const b = Buffer.alloc(end - start + 1); const fd = openSync(f.abs, 'r'); readSync(fd, b, 0, b.length, start); closeSync(fd); return b; };

// production: no credential at all; preview: the right one
const ok = production ? {} : auth(user, password);
let r;
if (production) {
  r = await get('/');
  expect('/ without a credential', r.status === 200 && /text\/html/.test(r.headers.get('content-type') ?? ''), `${r.status} ${r.headers.get('content-type')}`);
  r = await get(islands);
  expect(`${islands} without a credential`, r.status === 200, r.status);
  r = await get('/robots.txt');
  const robots = await r.text();
  expect('/robots.txt', r.status === 200 && !/Disallow: \/\s*$/m.test(robots) && /Sitemap: /.test(robots), `${r.status} ${JSON.stringify(robots.trim())}`);
  r = await get('/sitemap.xml');
  const sitemap = await r.text();
  expect('/sitemap.xml', r.status === 200 && /<urlset/.test(sitemap) && !/\/lab\//.test(sitemap), `${r.status}, ${(sitemap.match(/<loc>/g) ?? []).length} addresses`);
} else {
  r = await get('/');
  expect('/ without a credential', r.status === 401 && /^Basic /i.test(r.headers.get('www-authenticate') ?? '') && /no-store/.test(r.headers.get('cache-control') ?? ''),
    `${r.status}, WWW-Authenticate ${r.headers.get('www-authenticate')}, Cache-Control ${r.headers.get('cache-control')}`);
  r = await get('/', auth(user, `${password}x`));
  expect('/ with a wrong password', r.status === 401, r.status);
  r = await get('/', auth(`${user}x`, password));
  expect('/ with a wrong user', r.status === 401, r.status);
  r = await get('/', ok);
  expect('/ with the credential', r.status === 200 && /text\/html/.test(r.headers.get('content-type') ?? ''), `${r.status} ${r.headers.get('content-type')}`);
  r = await get(islands, ok);
  expect(`${islands} with it`, r.status === 200, r.status);
  r = await get(islands);
  expect(`${islands} without it`, r.status === 401, r.status);
  r = await get('/robots.txt');
  const robots = await r.text();
  expect('/robots.txt without a credential', r.status === 200 && /Disallow: \/\s*$/m.test(robots), `${r.status} ${JSON.stringify(robots.trim())}`);
}
if (film) {
  for (const [range, a, b] of [
    ['bytes=0-1', 0, 1],
    ['bytes=1000-66535', 1000, Math.min(film.size - 1, 66535)],
    ['bytes=-17', Math.max(0, film.size - 17), film.size - 1],
  ]) {
    r = await get(film.path, { ...ok, Range: range });
    const body = Buffer.from(await r.arrayBuffer());
    const part = r.status === 206 && r.headers.get('content-range') === `bytes ${a}-${b}/${film.size}` &&
      Number(r.headers.get('content-length')) === b - a + 1 && body.equals(bytesOf(film, a, b));
    expect(`${film.path} ${range}`, part,
      `${r.status}, Content-Range ${r.headers.get('content-range')}, ${body.length} bytes`);
  }
  r = await get(film.path, { ...ok, Range: `bytes=${film.size}-` });
  expect(`${film.path} range past EOF`, r.status === 416 && r.headers.get('content-range') === `bytes */${film.size}`, r.status);
  if (production) {
    r = await get(film.path);
    await r.body?.cancel();
    expect(`${film.path} whole`, r.status === 200 && r.headers.get('accept-ranges') === 'bytes', `${r.status}, Accept-Ranges ${r.headers.get('accept-ranges')}`);
  } else {
    r = await get(film.path, { Range: 'bytes=0-1' });
    expect(`${film.path} range without a credential`, r.status === 401, r.status);
  }
} else expect('a film in the upload', false, 'none');
if (bin) {
  r = await get(bin.path, { ...ok, 'Accept-Encoding': 'gzip, br' });
  await r.arrayBuffer();
  expect(`${bin.path} type`, r.status === 200 && r.headers.get('content-type') === 'application/x-protobuf', `${r.status} ${r.headers.get('content-type')}, encoding ${r.headers.get('content-encoding') ?? 'none'}`);
}
if (bundle) {
  r = await get(bundle.path, ok);
  await r.arrayBuffer();
  expect(`${bundle.path} caching`, r.status === 200 && /immutable/.test(r.headers.get('cache-control') ?? ''), `${r.status} ${r.headers.get('cache-control')}`);
}
if (photo) {
  r = await get(photo.path, ok);
  await r.arrayBuffer();
  expect(`${photo.path}`, r.status === 200, `${r.status} ${r.headers.get('content-type')}`);
  if (!production) {
    r = await get(photo.path);
    expect(`${photo.path} without a credential`, r.status === 401, r.status);
  }
}
r = await get('/no-such-page/', ok);
expect('an address that does not exist', r.status === 404, r.status);
if (!islands.startsWith('/lab/')) {
  r = await get('/lab/covers/', ok);
  expect('a lab page at release (/lab/covers/)', r.status === 404, r.status);
}

stop();
console.log(`gate check${production ? ' (production)' : ''} (wrangler pages dev on ${port}): ${problems.length ? `${problems.length} failed` : 'every check passed'}`);
console.log(lines.join('\n'));
process.exit(problems.length ? 1 : 0);
