// Does a name learn how far off the thing is that was drawn at its spot (viewer/src/in-sight.ts), and is nothing drawn anew for it? Asking once had the whole
// world drawn first, with all its shaders at once: the page stood still for one to three seconds just as a place came into sight.
//   node tests/in-sight.mjs            CHROME=/path BROWSER=webkit: another browser
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const viewer = fileURLToPath(new URL('../viewer/', import.meta.url)), { build } = createRequire(`${viewer}package.json`)('vite');
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }

const page = `
import * as THREE from 'three/webgpu'; import { pass } from 'three/tsl'; import { InSight } from '${viewer}src/in-sight.ts';
const W = 960, H = 540, FAR = [4, 25, 300];
window.go = async (reversedDepthBuffer) => {
  const R = new THREE.WebGPURenderer({ canvas: document.createElement('canvas'), reversedDepthBuffer }); R.setPixelRatio(1); R.setSize(W, H, false); await R.init(); if (!R.backend.isWebGPUBackend) return null;
  // three walls side by side, each as far off as FAR says, and nothing above them
  const cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 2000), scene = new THREE.Scene(); let drawn = 0;
  FAR.forEach((d, i) => { const h = 2 * d * Math.tan((25 * Math.PI) / 180), w = (h * W) / H, m = new THREE.Mesh(new THREE.PlaneGeometry(w / 3, h / 2), new THREE.MeshBasicNodeMaterial()); m.position.set(((i - 1) * w) / 3, -h / 4, -d); m.onBeforeRender = () => { drawn++; }; scene.add(m); });
  const p = pass(scene, cam, { samples: 0 }), line = new THREE.RenderPipeline(R, p), see = new InSight(p), ask = (x, y, z, low = [x, y]) => ({ x, y, z, from: 0.7, to: 1.5, low }), at = [...[160, 480, 800].map((x, i) => ask(x, 400, FAR[i])), ask(480, 100, 25), ask(160, 400, 300), ask(800, 400, 4), ask(480, 200, 25, [480, 400])];
  line.render();
  await new Promise((f) => requestAnimationFrame(f));
  const before = drawn, got = await see.ask(R, cam, at, W, H), after = drawn;
  return { got, more: after - before };
};
window.card = async () => { const i = (await navigator.gpu?.requestAdapter())?.info; return i ? [i.vendor, i.architecture, i.description].join(' ') : 'none'; };
`;
const out = await build({ configFile: false, root: viewer, logLevel: 'error', base: './', build: { write: false, minify: false, target: 'es2022', rollupOptions: { input: 'virtual:page' } }, plugins: [{ name: 'page', resolveId: (i) => (i === 'virtual:page' ? `${viewer}src/__joint.js` : null), load: (i) => (i === `${viewer}src/__joint.js` ? page : null) }] });
const files = new Map(out.output.map((o) => [`/${o.fileName}`, o.type === 'chunk' ? o.code : o.source])), first = out.output.find((o) => o.type === 'chunk' && o.isEntry).fileName;
const server = createServer((q, r) => { const at = q.url.split('?')[0], b = at === '/' ? `<!doctype html><script type="module" src="${first}"></script>` : files.get(at); r.statusCode = b ? 200 : 404; r.setHeader('content-type', at === '/' ? 'text/html' : 'text/javascript'); r.end(b ?? ''); });
await new Promise((r) => server.listen(0, r));
const soft = process.platform === 'linux' ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] : [];
const browser = await pw[process.env.BROWSER ?? 'chromium'].launch({ executablePath: process.env.CHROME || undefined, args: process.env.BROWSER ? [] : ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...soft] }), p = await browser.newPage();
p.on('pageerror', (e) => console.log('  page:', String(e).slice(0, 300)));
p.on('console', (m) => { if (m.type() === 'error') console.log('  page:', m.text().slice(0, 300)); });
await p.goto(`http://localhost:${server.address().port}/`); await p.waitForFunction('window.go');
console.log(await p.evaluate(() => window.card()));
let bad = 0;
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${what}${ok ? '' : ` ${more}`}`); };
for (const way of [false, true]) {
  const r = await p.evaluate((n) => window.go(n), way), kind = way ? 'a depth kept the other way round' : 'a plain depth';
  if (!r) { console.log('no WebGPU here: names go by the ground alone'); break; }
  const all = JSON.stringify(r.got), is = (i, open, there) => !!r.got && Math.abs(r.got[i].open - open) < 0.01 && Math.abs(r.got[i].there - there) < 0.01;
  say(`walls at 4, 25 and 300 metres are told as far off, by ${kind}`, !!r.got && [4, 25, 300].every((d, i) => Math.abs(r.got[i].far / d - 1) < 0.02 && is(i, 1, 1)), all);
  say('and the open sky as farther than any: nothing before it, and nothing there', is(3, 1, 0) && r.got[3].far > 1900, all);
  say('what is asked for 300 metres off is hidden by a wall at 4', is(4, 0, 0), all);
  say('and what is asked for at 4 is not there where a wall at 300 shows', is(5, 1, 0), all);
  say('a tower whose top is too thin to see is there by its middle', is(6, 1, 5 / 13), all);
  say('nothing of the world is drawn for it', r.more === 0, `${r.more} things were`);
}
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
