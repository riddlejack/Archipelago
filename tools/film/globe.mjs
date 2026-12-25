// Films the globe: node tools/film/globe.mjs SHOTS.json --page BUILT --out DIR [--only NAME] [--stills 0,1,2]
// SHOTS.json: {"globe": [{"name", "seconds", "keys": [{"t", "lat", "lon", "span"}], "names": [...], "lights": [...], "sun": "2026-06-21T16:00Z"}]}. PAGE is made by `OUT=BUILT vite build --config vite.config.ts` in this folder.
import { spawn, execSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const ask = JSON.parse(await readFile(process.argv[2], 'utf8')), root = resolve(arg('page')), out = resolve(arg('out', 'filmed')), fps = ask.fps ?? 60;
const pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright');
await mkdir(out, { recursive: true });
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => { const f = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!(await stat(f).catch(() => null))?.isFile()) return void r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(r); }).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const s of ask.globe.filter((q) => !arg('only') || arg('only') === q.name)) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => console.log('trouble', String(e).slice(0, 300)));
  await page.addInitScript((ms) => { Date.now = () => ms; }, Date.parse(s.sun ?? '2026-06-21T16:00Z'));
  await page.goto(`http://127.0.0.1:${server.address().port}/globe.html`);
  await page.waitForFunction(() => window.globe?.earth.globe.ready && window.globe.earth.land, null, { polling: 300 });
  await page.evaluate(() => document.fonts.load('650 26px Franklin'));
  if (s.lights) await page.evaluate((l) => window.globe.shine(l), s.lights.map((l) => ({ name: '', by: [], ...l })));
  await page.evaluate((k) => window.globe.ready(k), s.keys.filter((k, i, a) => k.span < 1e6 && a.findIndex((q) => q.span === k.span && q.lat === k.lat) === i));
  const stills = arg('stills')?.split(',').map(Number), n = Math.round(s.seconds * fps);
  const show = (t) => page.evaluate(([t, s]) => window.globe.at(t, s.keys, s.names, s.shift), [t, s]);
  if (stills) { for (const t of stills) { await show(t); await page.screenshot({ path: join(out, `${s.name}-${t}.jpg`), type: 'jpeg', quality: 90 }); } continue; }
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '10', '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', join(out, `${s.name}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok) => ff.once('close', ok));
  for (let i = 0; i < n; i++) { await show(i / fps); const b = await page.screenshot({ type: 'jpeg', quality: 95 }); if (!ff.stdin.write(b)) await new Promise((ok) => ff.stdin.once('drain', ok)); }
  ff.stdin.end();
  await done;
  await page.close();
}
await browser.close();
server.close();
