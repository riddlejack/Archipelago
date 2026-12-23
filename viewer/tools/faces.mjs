// Take the portraits that walls of faces show (public/screens/faces): node tools/faces.mjs OUT plan.json, with vite running on PORT 5199.
// plan.json: [{ "name": "1", "who": { "seed": 100, "female": false }, "size": [480, 1024], "n": 8, "at": [1.607, 0.205], "power": 1.22 }]
import { createRequire } from 'node:module'; import { writeFileSync, readFileSync } from 'node:fs';
const pw = createRequire(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/')('playwright');
const [out, file] = process.argv.slice(2), plan = JSON.parse(readFileSync(file));
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 600, height: 1000 } }); let n = 0;
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|\[vite\]|ReadPixels/.test(t) && n++ < 8) console.log(m.type(), t.slice(0, 700)); });
page.on('requestfailed', (q) => console.log('failed', q.url()));page.on('response', (q) => { if (q.status() >= 400) console.log(q.status(), q.url()); });page.on('pageerror', (e) => console.log('error', String(e.message ?? e).slice(0,300), JSON.stringify(e).slice(0,300)));
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/tools/faces.html`);
await page.waitForFunction(() => window.shot, null, { timeout: 30000, polling: 300 });
for (const p of plan) { const u = await page.evaluate((p) => window.shot(p.who, ...p.size, p.n, p.at, p.power, p.time), p); writeFileSync(`${out}/${p.name}.png`, Buffer.from(u.split(',')[1], 'base64')); console.log(p.name); }
await b.close();
