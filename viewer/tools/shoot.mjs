// Stills of a world without a window, for checking work on a machine with no graphics card.
//   cd viewer && npx vite --port 5199 &
//   node tools/shoot.mjs --world ../worlds/bend --out /tmp/a.jpg --size 1280x720 --step "a.pose({position:[0,1.7,0],yaw:75,pitch:3,roll:0,vfov:50})" [--step ...]
// Each step is a line of JavaScript run with the App as `a` (it may await); a still is taken after it. --gpu uses WebGPU.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright'); }
const args = process.argv.slice(2), opt = { size: '1280x720', port: '5199', out: 'shot.jpg', query: '' }, steps = [];
for (let i = 0; i < args.length; i++) {
  const k = args[i].replace(/^--/, '');
  if (k === 'gpu') opt.gpu = true;
  else if (k === 'step') steps.push(args[++i]);
  else opt[k] = args[++i];
}
const [w, h] = opt.size.split('x').map(Number);
const soft = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const gpu = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'];
const browser = await pw.chromium.launch({ args: opt.gpu ? [...soft, ...gpu] : soft });
const page = await browser.newPage({ viewport: { width: w, height: h } });
let lines = 0;
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|\[vite\]|ReadPixels/.test(t) && lines++ < 20) console.log(m.type(), t.slice(0, 1200)); });
page.on('pageerror', (e) => console.log('error', e.stack.slice(0, 900)));
await page.goto(`http://localhost:${opt.port}/?world=/@fs${resolve(opt.world)}/&hold${opt.gpu ? '' : '&webgl'}${opt.query}`);
await page.waitForFunction(() => window.photocopy?.ready, null, { timeout: 120000 }).catch(() => console.log('the world did not open'));
let i = 0;
for (const s of steps.length ? steps : ['']) {
  const t = Date.now();
  const r = await page.evaluate(async (s) => {
    const a = window.photocopy;
    await new Function('a', `return (async()=>{${s}})()`)(a);
    // three draws the scene once a browser frame, however often it is asked
    for (let k = 0; k < 3; k++) { a.draw(); await new Promise((r) => requestAnimationFrame(r)); }
    const c = document.getElementById('view'), info = a.renderer.info.render;
    a.draw();
    return { png: c.toDataURL('image/jpeg', 0.92), calls: info.drawCalls ?? info.calls, tris: info.triangles };
  }, s);
  const f = steps.length > 1 ? opt.out.replace(/(\.\w+)$/, `_${i++}$1`) : opt.out;
  writeFileSync(f, Buffer.from(r.png.split(',')[1], 'base64'));
  console.log(f, `${Date.now() - t} ms, ${r.calls} draws, ${r.tris} triangles`);
}
await browser.close();
