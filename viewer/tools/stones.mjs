// Draw a folder made by tools/stones.py: node tools/stones.mjs FOLDER OUT.jpg "x,y,z,yaw,pitch,vfov" ... [--size 1600x1000] [--hour h] [--fine 2] [--floor colour] [--port 5199]
// A view that begins with "h=" changes the hour from there on.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execSync } from 'node:child_process';
let pw; const require = createRequire(import.meta.url);
try { pw = require('playwright'); } catch { pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright'); }
const opt = { size: '1600x1000', hour: '0', fine: '2', floor: '#8d8674', port: '5199' }, rest = [];
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) opt[a.slice(2)] = process.argv[++i]; else rest.push(a); }
const [folder, out, ...views] = rest, [w, h] = opt.size.split('x').map(Number);
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: w, height: h } });
let n = 0;
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver|\[vite\]|ReadPixels/.test(t) && n++ < 8) console.log(m.type(), t.slice(0, 900)); });
page.on('pageerror', (e) => console.log('error', String(e.message ?? e).slice(0, 600)));
await page.goto(`http://localhost:${opt.port}/tools/stones.html?world=/@fs${resolve(folder)}/&floor=${encodeURIComponent(opt.floor)}`);
await page.waitForFunction(() => window.bench, null, { timeout: 60000, polling: 200 });
await page.evaluate(() => window.bench.ready);
if (+opt.hour) await page.evaluate((v) => window.bench.hour(v), +opt.hour);
let i = 0;
for (const v of views) {
  if (v.startsWith('h=')) { await page.evaluate((q) => window.bench.hour(q), +v.slice(2)); continue; }
  const t = Date.now(), u = await page.evaluate(([v, w, h, f]) => window.bench.shot(v, w, h, f), [v.split(',').map(Number), w, h, +opt.fine]), f = views.length > 1 ? out.replace(/(\.\w+)$/, `_${i++}$1`) : out;
  writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); console.log(f, Date.now() - t, 'ms');
}
await b.close();
