// Films worlds frame by frame, on any computer; best on one with a graphics card.
//   node tools/film/film.mjs SHOTS.json --web photocopy/web --worlds DIR --out DIR [--shots a,b] [--part 1/2] [--soft] [--draft] [--sound]
// SHOTS.json: {"size": [1920, 1080], "ratio": 1.5, "subs": 3, "shots": [{"name", "world": folder under --worlds, "seconds", "keys": [...] , ...}]} (page.js says what a shot may hold).
// Each shot becomes OUT/NAME.mp4; one with "only": [seconds, ...], or with --draft, comes out as OUT/NAME-FRAME.jpg instead.
// --sound works out what is heard along the way instead: OUT/NAME.wav (no graphics card needed).
// "whole": a shot longer than one Mac's hour may be cut in parts with "first" and "last" (frames).
import { spawn, execSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; }, has = (n) => process.argv.includes(`--${n}`);
const ask = JSON.parse(await readFile(process.argv[2], 'utf8')), web = resolve(arg('web', 'photocopy/web')), all = resolve(arg('worlds', 'worlds')), out = resolve(arg('out', 'filmed'));
const soft = has('soft'), draft = has('draft'), [part, parts] = arg('part', '1/1').split('/').map(Number), want = arg('shots', '').split(',').filter(Boolean);
const need = createRequire(process.env.PW_HOME ?? `${execSync('npm root -g').toString().trim()}/`);
let pw;
try { pw = need('playwright-core'); } catch { pw = need('playwright'); }
await mkdir(out, { recursive: true });
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm' };
let came = async () => {};
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (q.method === 'POST') {
    const b = [];
    for await (const c of q) b.push(c);
    const n = /^\/film\/[^/]+\/(\d+)$/.exec(path);
    if (n) await came(Number(n[1]), Buffer.concat(b));
    else if (path.endsWith('/sound')) await writeFile(join(out, `${path.split('/')[2]}.wav`), Buffer.concat(b));
    return void r.writeHead(204).end();
  }
  const [root, rest] = path.startsWith('/worlds/') ? [all, path.slice(8)] : [web, path.slice(1) || 'index.html'], f = resolve(join(root, rest)), s = f.startsWith(root + sep) ? await stat(f).catch(() => null) : null;
  if (!s?.isFile()) return void r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream', 'content-length': s.size });
  createReadStream(f).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const home = `http://127.0.0.1:${server.address().port}`, T0 = Date.now(), log = (...w) => console.log(`${((Date.now() - T0) / 1000).toFixed(1)} s`, ...w);
const shots = ask.shots.filter((s) => !want.length || want.includes(s.name)).filter((_, i) => i % parts === part - 1);
let bad = 0;
for (const raw of shots) {
  const s = { size: ask.size ?? [1920, 1080], ratio: ask.ratio, subs: ask.subs, fps: ask.fps ?? 60, ...raw };
  if (draft) { s.size = [960, 540]; s.ratio = 1; s.subs = 4; s.only ??= [0, 0.25, 0.5, 0.75, 1].map((k) => Math.min(k * s.seconds, s.seconds - 1 / s.fps)); }
  const args = ['--hide-scrollbars', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(process.env.CHROME_FLAGS ?? '').split(' ').filter(Boolean)];
  const browser = soft ? await pw.chromium.launch({ args: [...args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
    : await pw.chromium.launch({ channel: process.env.CHROME ? undefined : 'chrome', executablePath: process.env.CHROME, headless: !has('seen'), args });
  const page = await browser.newPage({ viewport: { width: s.size[0], height: s.size[1] } });
  page.setDefaultTimeout(0);
  const trouble = [];
  if (process.env.TALK) page.on('console', (m) => log(m.type(), m.text().slice(0, 300)));
  page.on('pageerror', (e) => trouble.push(String(e.stack ?? e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'info') log(`${s.name}: ${m.text()}`); else if (m.type() === 'error' || (m.type() === 'warning' && /GPU|shader/i.test(m.text()))) trouble.push(m.text().slice(0, 400)); });
  await page.addInitScript({ path: join(import.meta.dirname, 'page.js') });
  let ff = null, done = null;
  if (!s.only && !has('sound')) {
    ff = spawn(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(s.fps), '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', String(ask.crf ?? 14), '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', join(out, `${s.name}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
    done = new Promise((ok) => ff.once('close', ok));
  }
  let n = 0;
  came = async (i, b) => {
    n++;
    if (n === 5 || n % 60 === 0) log(`${s.name}: ${n} frames`);
    if (ff) { if (!ff.stdin.write(b)) await new Promise((ok) => ff.stdin.once('drain', ok)); } else await writeFile(join(out, `${s.name}-${String(i).padStart(4, '0')}.jpg`), b);
  };
  try {
    await page.goto(`${home}/?world=/worlds/${s.world}/&hold&show&join=off&clouds=${soft ? 1024 : 2048}${soft ? '&webgl' : ''}${s.query ?? ''}`, { waitUntil: 'commit' });
    for (let i = 0; !(await page.evaluate(() => !!window.photocopy?.show)); i++) { if (i > 900) throw new Error('it did not open'); await new Promise((ok) => setTimeout(ok, 700)); }
    log(`${s.name}: opened`);
    const got = await page.evaluate(([q, how]) => window[how](q), [s, has('sound') ? 'hear' : 'film']);
    log('TOLD', JSON.stringify({ name: s.name, what: 'film', ...got, trouble: [...new Set(trouble)].slice(0, 8) }));
  } catch (e) { bad = 1; log('TOLD', JSON.stringify({ name: s.name, failed: String(e.stack ?? e).slice(0, 600), trouble: trouble.slice(0, 8) })); }
  ff?.stdin.end();
  await done;
  await browser.close();
}
server.close();
process.exitCode = bad;
