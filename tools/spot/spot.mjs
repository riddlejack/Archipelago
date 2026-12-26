#!/usr/bin/env node
// WHERE WAS A PHOTO OF OPEN COUNTRY TAKEN? Holds the line its hills, islands and coast draw against the sky against the land of a few places it may be, and prints
// the spot, which way it looked and how wide. For agents and tests; the website does the same with the same code (viewer/src/whereabouts/).
//
//   node tools/spot/spot.mjs PHOTO --place 47.1,12.7,25,60 --place 46.6,8.0,25,20 [more]      latitude, longitude, an honest radius in kilometres (four times in
//                                                five it is within; twice as far is looked at), chance in percent
//
//   --line "0,.31 .1,.28 .2,.33; .6,.30 .8,.27"   the far land's edge (hills, islands, coast, and the sea's own horizon) traced by eye: across and down as shares of the photo, `;` between stretches. Leave out what
//                                                trees, roofs, wires, people or clouds hide. It need only be right to a hundredth or two. The best help there is.
//   --land "0-.45, .6-1"                          or only: from where to where across the photo the sky ends at far land
//   --across 65                                   degrees the photo sees across its long side, if its file says so
//   --about 65                                    or what you think it is: a phone's main camera 65 to 70, its wide one 100 to 105, a long lens 10 to 30
//   --out FOLDER                                  for the pictures of the land's line over the photo (else beside the photo)
//   --no-card, --no-net                           without the graphics card; without the network that tells sky from land (19 MB, fetched once)
//
// LOOK AT THE PICTURES. The red line must follow the photo's own hills, dip for dip, all the way across. `sure` is what the numbers say: "yes" is seldom
// wrong, "maybe" about every other time, and on "no" keep the place you had: nothing stood out. In a town use map.mjs instead.
// The photo stays on this computer: only open height tiles are fetched. Needs Chrome, and `npm ci` in viewer/.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url)), argv = process.argv.slice(2), flags = { place: [] };
let photo = null;
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) { photo = argv[i]; continue; }
  const k = argv[i].slice(2);
  if (k === 'place') flags.place.push(argv[++i]); else if (k.startsWith('no-')) flags[k] = true; else flags[k] = argv[++i];
}
const stop = (why) => { console.error(why); process.exit(2); };
if (!photo || !existsSync(photo) || !flags.place.length) stop(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 22).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
const numbers = (s, sep) => s.split(sep).filter((t) => t.trim()).map(Number);
const places = flags.place.map((p) => { const [lat, lon, radius = 25, chance = 20] = numbers(p, ','); return { lat, lon, near: radius, radius: Math.min(60, Math.max(4, 2 * radius)), chance: chance / 100 }; });
if (places.some((p) => !(Math.abs(p.lat) < 85 && Math.abs(p.lon) <= 180))) stop('--place LAT,LON,KM,PERCENT');
const line = flags.line?.split(';').map((s) => numbers(s.replace(/\s*,\s*/g, ','), /[\s]+/).length ? s.trim().replace(/\s*,\s*/g, ',').split(/\s+/).map((p) => numbers(p, ',')) : []).filter((s) => s.length > 1);
if (line?.some((s) => s.some((p) => p.length !== 2 || p.some((v) => !(v >= -0.01 && v <= 1.01))))) stop('--line "x,y x,y ...; x,y ...", shares of the width and of the height, 0 to 1');
const land = flags.land?.split(',').map((s) => numbers(s, '-'));

const home = join(homedir(), '.cache', 'photocopy'), net = join(home, 'lineup', 'near.onnx');
if (!flags['no-net'] && !line && !existsSync(net)) try { execFileSync(process.execPath, [join(root, 'site/tools/network.mjs'), home], { stdio: ['ignore', 'ignore', 'inherit'], timeout: 120000 }); } catch { console.error('(the network that tells sky from land could not be fetched: going on without it)'); }
const asked = { places, line, land, across: flags.across ? +flags.across : null, about: flags.about ? +flags.about : null, card: !flags['no-card'], net: !flags['no-net'] && existsSync(net) };

function chrome() {
  const at = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap((e) => (process.env[e] ? [join(process.env[e], 'Google/Chrome/Application/chrome.exe')] : []))];
  for (const r of [process.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', join(homedir(), '.cache/ms-playwright')]) if (r && existsSync(r)) for (const d of readdirSync(r)) at.push(join(r, d, 'chrome-linux', 'chrome'), join(r, d, 'chrome-linux64', 'chrome'));
  return at.find((p) => p && existsSync(p)) ?? stop('no Chrome was found; set CHROME to where it is');
}
let vite; try { vite = await import(new URL('../../viewer/node_modules/vite/dist/node/index.js', import.meta.url)); } catch { stop('first: cd viewer && npm ci'); }
const out = resolve(flags.out ?? dirname(photo)), name = basename(photo, extname(photo)), tmp = mkdtempSync(join(tmpdir(), 'spot-')), t0 = Date.now();
let done; const over = new Promise((ok) => { done = ok; }), drawn = [];
const spot = (q, r, next) => {
  if (!q.url.startsWith('/spot/')) return next();
  const what = q.url.slice(6);
  if (q.method !== 'POST') { r.end(what === 'asked' ? JSON.stringify(asked) : what === 'net' ? readFileSync(net) : readFileSync(photo)); return; }
  const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', () => {
    const b = Buffer.concat(parts); r.end();
    if (what === 'found') { done(JSON.parse(b.toString())); return; }
    const f = join(out, `${name}-spot-${what.slice(6)}.jpg`); writeFileSync(f, b); drawn.push(f);
  });
};
const server = await vite.createServer({ root, configFile: false, cacheDir: join(tmp, 'vite'), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: true, allow: [root] } }, resolve: { alias: { 'onnxruntime-web': join(root, 'viewer/node_modules/onnxruntime-web') } }, optimizeDeps: { noDiscovery: true, include: [] }, plugins: [{ name: 'spot', configureServer: (s) => { s.middlewares.use(spot); } }] });
await server.listen();
const cloud = process.platform === 'linux', run = spawn(chrome(), ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', `--user-data-dir=${join(tmp, 'browser')}`, ...(cloud ? ['--no-sandbox', '--disable-gpu'] : []), `${server.resolvedUrls.local[0]}tools/spot/page.html`], { stdio: 'ignore' });
run.on('exit', () => done({ error: 'the browser stopped' }));
const late = setTimeout(() => done({ error: 'it took longer than ten minutes' }), 600000), found = await over;
clearTimeout(late); run.removeAllListeners('exit'); run.kill(); await server.close().catch(() => {});
if (found.error) stop(found.error);
const say = (v, n) => +v.toFixed(n);
console.log(JSON.stringify({ sure: found.sure, seconds: say((Date.now() - t0) / 1000, 1), card: found.card, spots: found.spots.map((s, i) => ({ lat: say(s.lat, 5), lon: say(s.lon, 5), error_m: s.error, bearing: say(s.bearing, 1), across: say(s.across, 1), vfov: say(s.vfov, 1), eye_above_sea_m: say(s.eye, 0), misfit_px: say(s.miss, 1), place: s.place + 1, picture: drawn[i] })) }, null, 1));
setTimeout(() => { try { rmSync(tmp, { recursive: true, force: true }); } catch { /* still in use */ } process.exit(0); }, 300);
