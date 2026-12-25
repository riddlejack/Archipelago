// Do shapes drawn jointly (viewer/src/joint.ts) look the same as each by itself, on this card? Shapes as large as cars come in one after another, as models do while
// somebody walks, and both ways are drawn after each. The cloud's software card said yes where a real one had cars in shards: asked to add more than 65,535 to each corner's number, an
// Apple card gets it wrong (GitHub's Mac, 2026-12-25).
//   node tests/joint.mjs            CHROME=/path BROWSER=webkit OUT=folder: another browser, and the pictures
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const viewer = fileURLToPath(new URL('../viewer/', import.meta.url)), { build } = createRequire(`${viewer}package.json`)('vite');
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }

const page = `
import * as THREE from 'three/webgpu'; import { attribute, positionLocal, normalize } from 'three/tsl'; import { Herd, Shapes, jointly } from '${viewer}src/joint.ts';
const W = 960, H = 540;
/** A bent and dented ball or ring of so many corners, in the kinds of numbers that cars come in. */
const shape = (k) => { const n = 90 + (k * 37) % 110, g = k % 3 ? new THREE.TorusGeometry(0.62, 0.26, n, 2 * n) : new THREE.SphereGeometry(0.85, 2 * n, n), p = g.attributes.position, q = g.attributes.normal, m = p.count;
  const nor = new Int16Array(m * 4), part = new Uint8Array(m * 4); for (let i = 0; i < m; i++) { nor.set([q.getX(i) * 32767, q.getY(i) * 32767, q.getZ(i) * 32767, 0], i * 4); part.set([(k * 67) % 256, (k * 131) % 256, 128, 255], i * 4); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(p.array, 3)); out.setAttribute('nor', new THREE.BufferAttribute(nor, 4, true)); out.setAttribute('part', new THREE.BufferAttribute(part, 4, true)); out.setIndex(g.index); return out; };
window.go = async (many) => {
  const R = new THREE.WebGPURenderer({ canvas: document.createElement('canvas') }); R.setSize(W, H, false); await R.init(); if (!R.backend.isWebGPUBackend) return { none: true }; jointly(R);
  const paint = () => { const m = new THREE.MeshBasicNodeMaterial(); m.positionNode = positionLocal.add(attribute('who', 'vec4').xyz); m.colorNode = normalize(attribute('nor', 'vec4').xyz).mul(0.25).add(attribute('part', 'vec4').xyz.mul(0.5)).add(0.25); return m; };
  const cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 100), one = new THREE.Scene(), all = new THREE.Scene(), target = new THREE.RenderTarget(W, H), shapes = new Shapes(1 << 19), herd = new Herd(['who'], paint(), null, (m) => all.add(m)), own = paint(), out = [];
  cam.position.z = 13; one.background = all.background = new THREE.Color(0, 0, 0);
  const shot = async (s) => { R.setRenderTarget(target); R.render(s, cam); R.setRenderTarget(null); return new Uint8Array(await R.readRenderTargetPixelsAsync(target, 0, 0, W, H)); };
  for (let k = 0; k < many; k++) {
    const g = shape(k), who = new Float32Array(32 * 4); for (let i = 0; i < 2; i++) who.set([-8 + (k % 9) * 2, 4.6 - Math.floor(k / 9) * 4 - i * 2, 0, 0], i * 4);
    const lot = shapes.add(g), single = new THREE.InstancedBufferGeometry(); herd.members.push({ lot, clear: null, data: who, n: 2 }); herd.changed = true; herd.gather();
    for (const [n, a] of Object.entries(g.attributes)) single.setAttribute(n, a); single.setIndex(g.index); single.setAttribute('who', new THREE.InstancedBufferAttribute(who, 4)); single.instanceCount = 2; const mesh = new THREE.Mesh(single, own); mesh.frustumCulled = false; one.add(mesh);
    const a = await shot(one), b = await shot(all); let other = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) other++;
    out.push({ k, page: shapes.pages.indexOf(lot.page), start: lot.start, count: lot.count, other }); if (k === many - 1) window.last = [a, b];
  }
  return { out }; };
window.pic = (i) => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(window.last[i].slice(0, W * H * 4)), W, H), 0, 0); return c.toDataURL().split(',')[1]; };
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
await p.goto(`http://localhost:${server.address().port}/?joint=on`); await p.waitForFunction('window.go');
console.log(await p.evaluate(() => window.card()));
const r = await p.evaluate((n) => window.go(n), +(process.env.MANY ?? 18));
if (r.none) console.log('no WebGPU here: nothing is drawn jointly');
else for (const o of r.out) console.log(`shape ${o.k}, page ${o.page}, numbers ${o.start} to ${o.start + o.count}: ${o.other} pixels other`);
if (process.env.OUT && !r.none) { mkdirSync(process.env.OUT, { recursive: true }); for (const [i, n] of ['apart', 'joint'].entries()) writeFileSync(`${process.env.OUT}/${n}.png`, Buffer.from(await p.evaluate((k) => window.pic(k), i), 'base64')); }
await browser.close(); server.close();
if (!r.none && r.out.some((o) => o.other > 40)) { console.error('drawn jointly they look otherwise'); process.exit(1); }
