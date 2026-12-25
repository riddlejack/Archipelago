// Pictures of vehicles alone, on the bench (cars.html), several to a page load:
//   node tools/cars-shot.mjs WORLD OUT plan.json       PORT=5199 of a vite started with PHOTOCOPY_FS=1; PLAYWRIGHT=path if it is not installed here
// plan.json: [{ "name": "a", "cars": [{ "name": "sedan", "colour": "#1c3660", "x": 0, "z": 0 }], "at": [3, 1.5, 5], "to": [0, 0.7, 0], "fov": 35, "size": [1280, 800], "n": 8, "hour": 0 }]
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const pw = createRequire(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/')('playwright');
const [world, out, file] = process.argv.slice(2), plan = JSON.parse(readFileSync(file)), t0 = Date.now();
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 320, height: 200 } });
let n = 0;
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|\[vite\]|ReadPixels/.test(t) && n++ < 14) console.log(m.type(), t.slice(0, 1800)); });
page.on('pageerror', (e) => console.log('error', e.stack.slice(0, 900)));
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/cars.html?world=/@fs${resolve(world)}/&webgl&hold${process.env.Q ?? ''}`);
await page.waitForFunction(() => window.bench || window.failed, null, { timeout: 110000, polling: 300 });
console.log('open', Date.now() - t0);
for (const p of plan) {
  const t = Date.now(), r = await page.evaluate(async (p) => {
    const hex = (c) => (typeof c === 'string' ? parseInt(c.slice(1), 16) : c);
    if (p.hour !== undefined) window.bench.hour(p.hour);
    if (p.cars) await window.bench.stand(p.cars.map((c) => ({ ...c, colour: hex(c.colour), second: hex(c.second) })));
    if (p.things) await window.bench.things(p.things.map((c) => ({ ...c, one: hex(c.one), two: hex(c.two) })));
    return window.bench.shot(...(p.size ?? [1280, 800]), p.n ?? 8, p.at, p.to, p.fov ?? 35);
  }, p);
  writeFileSync(`${out}_${p.name}.png`, Buffer.from(r.url.split(',')[1], 'base64'));
  console.log(p.name, Date.now() - t, 'ms;', r.tris, 'triangles,', r.draws, 'draws,', Math.round(r.ms), 'ms a frame');
}
await b.close();
