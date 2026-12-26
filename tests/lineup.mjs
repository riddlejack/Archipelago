// Does a photo find its camera (viewer/src/lineup), and how long does it take? A made-up town of white blocks is photographed from known
// spots, painted a little, and the finder is told only the rough place.
//   node tests/lineup.mjs                 finds, and fails if more than one of three is lost or a wrong one is called right
//   NET=near.onnx node tests/lineup.mjs   times the depth network as well (site/tools/network.mjs fetches it)
//   HOUSES=9000 PHOTOS=13 CHROME=/path    a larger town, only the first and third photo, another browser
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const viewer = fileURLToPath(new URL('../viewer/', import.meta.url)), { build } = createRequire(`${viewer}package.json`)('vite');
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }

const page = `
import { find } from '${viewer}src/lineup/run.ts'; import { Draw, metres, SKY, GROUND } from '${viewer}src/lineup/draw.ts';
import { Finder } from '${viewer}src/lineup/find.ts'; import { beside, under, warm } from '${viewer}src/lineup/net.ts'; import { reading } from '${viewer}src/lineup/reading.ts'; import { at, lensed, likely } from '${viewer}src/lineup/lens.ts'; import { matrix, rotation, lens, vfov } from '${viewer}src/lineup/camera.ts'; import { lineUp, warmUp, readPhoto } from '${viewer}src/lineup/index.ts';
let seed = 5; const some = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
window.town = (n) => { const houses = [], side = Math.ceil(Math.sqrt(n)), hill = (x, z) => 6 * Math.sin(x / 260) + 5 * Math.cos(z / 310);
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) { const x = (i - side / 2) * 34 + 4 * (i % 3), z = (j - side / 2) * 38 + 5 * (j % 4), w = 18 + some() * 9, d = 16 + some() * 11, a = 0.12; if (some() < 0.12) continue; const y = hill(x, z), c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c - v * s, z + u * s + v * c];
    houses.push({ ring: [...at(0, 0), ...at(w, 0), ...at(w, d), ...at(w * 0.5, d), ...at(w * 0.5, d * 0.7), ...at(0, d * 0.7)], foot: y, roof: y + 6 + some() ** 3 * (Math.hypot(x, z) < 400 ? 90 : 22) }); }
  const grid = (half, step) => { const w = Math.round(2 * half / step) + 1, height = new Float32Array(w * w); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) height[j * w + i] = hill(-half + i * step, -half + j * step); return { x0: -half, z0: -half, step, w, h: w, height }; };
  window.hill = hill; window.scene = { houses, ground: [grid(300, 3), grid(3000, 40)] }; return houses.length; };
window.outside = (x, z) => { const inside = (h) => { const r = h.ring, X = r.filter((_, i) => i % 2 === 0), Z = r.filter((_, i) => i % 2); return x > Math.min(...X) - 3 && x < Math.max(...X) + 3 && z > Math.min(...Z) - 3 && z < Math.max(...Z) + 3; }; while (window.scene.houses.some(inside)) { x += 1.5; z += 1; } return [x, z]; };
window.shoot = (v, fov) => { const w = 800, h = 600, d = new Draw(window.scene, [0, 0]), f = lens(h, fov), r = rotation(v[3], v[4], v[5]), px = d.tiles([{ x: 0, y: 0, w, h, matrix: matrix(v[0], v[1], v[2], r, [-w / 2 / f, w / 2 / f, -h / 2 / f, h / 2 / f]), eye: v.slice(0, 3), back: [r[2], r[5], r[8]], f, fine: 0 }], w, h, 0); d.close();
  const data = new Uint8ClampedArray(w * h * 4), near = new Float32Array(w * h), map = new Float32Array(5 * w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4, k = px[a + 3], t = metres[px[a] * 256 + px[a + 1]], n = (some() - 0.5) * 14; map[(k === SKY ? 0 : k === GROUND ? (t > 600 ? 2 : 3) : 1) * w * h + y * w + x] = 0.9; near[y * w + x] = k === SKY ? 0 : 60 / t * (1 + 0.1 * Math.sin(x / 90));
    const c = k === SKY ? [150 + y / 9, 185 + y / 12, 235] : k === GROUND ? [105, 102, 96] : px[a + 2] ? [90 + 90 * Math.abs(Math.sin(px[a + 2] / 40)), 85 + 80 * Math.abs(Math.sin(px[a + 2] / 40)), 80 + 60 * Math.abs(Math.sin(px[a + 2] / 40))] : [120, 70, 60]; data[b] = c[0] + n; data[b + 1] = c[1] + n; data[b + 2] = c[2] + n; data[b + 3] = 255; }
  // which way is up at every pixel and how far over the horizon it looks, as the third network would say it
  const W = 416, H = 320, m = W * H, fields = { w: W, h: H, up: new Float32Array(2 * m), upSure: new Float32Array(m).fill(0.6), over: new Float32Array(m), overSure: new Float32Array(m).fill(0.6) }, seen = (X, Y, Z) => [r[0] * X + r[3] * Y + r[6] * Z, r[1] * X + r[4] * Y + r[7] * Z, r[2] * X + r[5] * Y + r[8] * Z], up = seen(0, 1, 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = ((x + 0.5) / W * w - w / 2) / f, t = (h / 2 - (y + 0.5) / H * h) / f, i = y * W + x, a = (up[0] + u * up[2]) * W / w, b = -(up[1] + t * up[2]) * H / h, l = Math.hypot(a, b); fields.up[i] = a / l + (some() - 0.5) * 0.02; fields.up[i + m] = b / l; fields.over[i] = Math.asin((u * up[0] + t * up[1] - up[2]) / Math.hypot(u, t, 1)) + (some() - 0.5) * 0.02; }
  return { photo: { data, w, h }, depth: { near, w, h }, kinds: { map, w, h }, fields }; };
window.go = async (v, fov, told, net) => { const { photo, depth, kinds, fields } = window.shoot(v, fov), guess = { x: v[0] + told.x, z: v[2] + told.z, error: told.error, vfov: told.lens ? fov : null }, picture = new ImageData(photo.data, photo.w, photo.h), out = {};
  let t = performance.now(); const r = await find(photo, window.scene, guess, { depth: async () => depth, shows: async () => kinds, lens: async () => fields, onStep: (s, part) => { if (part === 1) console.log('step', s, ((performance.now() - t) / 1000).toFixed(1) + ' s'); } }), table = lensed(fields, photo.w, photo.h), [pitch, roll] = at(table, lens(photo.h, fov)); out.told = [vfov(photo.h, likely(table, 1)[0]) / fov, pitch - v[4], roll - v[5]]; out.took = (performance.now() - t) / 1000; Object.assign(out, r);
  t = performance.now(); const plain = await lineUp({ picture, scene: window.scene, guess }); out.plain = { pose: plain.pose, sure: plain.sure, took: (performance.now() - t) / 1000 };
  // the card's sums against the page's own, on the same cameras
  const d = new Draw(window.scene, [0, 0]), views = Array.from({ length: 12 }, (_, i) => [v[0] + i * 0.4, v[1], v[2] - i * 0.3, v[3] + i * 0.2, v[4], v[5], lens(photo.h, fov)]), blank = Array.from({ length: 48 }, (_, i) => [v[0] + i * 0.3, v[1] + (i % 3), v[2], v[3] + i * 7, i % 2 ? 89 : -89, 0, lens(photo.h, i % 4 > 1 ? 1 : 20)]), shows = { w: 16, h: 12, map: Float32Array.from({ length: 960 }, () => some() / 3) }, [mine, card] = [false, true].map((on) => { const f = new Finder(d, window.scene, photo, reading(photo, depth, shows), guess, on); return [!!f['judge'] || !on, ...f.looks(views).flat(), ...f.along(views, 2), Math.max(...f.alike(blank))]; });
  // nothing but sky, or one wall close by, is like no photo, however the card rounds
  out.blank = Math.max(mine.pop(), card.pop()); out.sums = card[0] ? Math.max(...mine.map((a, i) => Math.abs(a - card[i]))) : null; d.close();
  // each network by itself first, so that a slow or stuck one is told by name
  const here = net && new URL(net, location.href).href;
  let stuck = false;
  if (net) for (const [name, from, w, h] of [['near', here, 28, 28], ['kinds', beside(here), 512, 512], ['lens', under(here), 416, 320]]) { t = performance.now(); const said = await Promise.race([warm(from, w, h).then(() => 'ready', (e) => String(e)), new Promise((f) => setTimeout(() => f('stuck'), 60000))]); if (said !== 'ready') { stuck = true; out.net = 'no'; } console.log(name, said, ((performance.now() - t) / 1000).toFixed(1) + ' s'); }
  if (net && !stuck) { t = performance.now(); await warmUp(net); out.warm = (performance.now() - t) / 1000; for (const k of ['first', 'again']) { const c = new ImageData(photo.data.slice(), photo.w, photo.h); c.data[0] = k === 'first' ? 3 : 9; t = performance.now(); const q = await readPhoto(c, net); out[k] = (performance.now() - t) / 1000; out.net = q.near && q.shows && q.lens ? 'yes' : 'no'; } }
  return out; };
window.card = () => { const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none'; };
`;
const out = await build({ configFile: false, root: viewer, logLevel: 'error', base: './', build: { write: false, minify: false, target: 'es2022', rollupOptions: { input: 'virtual:page' } }, worker: { format: 'es' }, plugins: [{ name: 'page', resolveId: (i) => (i === 'virtual:page' ? '\0page.ts' : null), load: (i) => (i === '\0page.ts' ? page : null) }] });
const files = new Map(out.output.map((o) => [`/${o.fileName}`, o.type === 'chunk' ? o.code : o.source])), first = out.output.find((o) => o.type === 'chunk' && o.isEntry).fileName;
if (process.env.NET) { files.set('/near.onnx', readFileSync(process.env.NET)); for (const name of ['kinds.onnx', 'lens.onnx.0', 'lens.onnx.1']) files.set(`/${name}`, readFileSync(new URL(`../site/nets/${name}`, import.meta.url))); }
const server = createServer((q, r) => { const at = q.url.split('?')[0], b = at === '/' ? `<!doctype html><script type="module" src="${first}"></script>` : files.get(at); r.statusCode = b ? 200 : 404; r.setHeader('content-type', at === '/' ? 'text/html' : at.endsWith('js') ? 'text/javascript' : at.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'); r.end(b ?? ''); });
await new Promise((r) => server.listen(0, r));
const browser = await (pw[process.env.BROWSER ?? 'chromium']).launch({ executablePath: process.env.CHROME || undefined, args: process.env.BROWSER ? [] : ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'linux' ? ['--enable-unsafe-swiftshader'] : [])] }), p = await browser.newPage();
p.on('console', (m) => { if (/^(step|near|kinds|lens) /.test(m.text())) console.log('  ', m.text()); });
p.on('pageerror', (e) => console.log('  page:', String(e).slice(0, 300)));
await p.goto(`http://localhost:${server.address().port}/`); await p.waitForFunction('window.town');
console.log(await p.evaluate(() => window.card()), '| houses', await p.evaluate((n) => window.town(n), +(process.env.HOUSES ?? 900)));
const shots = [{ v: [14, 0, 30, 35, 9, 0.6], fov: 52, n: 1, told: { x: 18, z: -14, error: 40, lens: true } }, { v: [-120, 0, 88, 200, 5, -1], fov: 44, n: 2, told: { x: -20, z: 12, error: 40, lens: false } }, { v: [160, 0, -40, 285, 12, 0], fov: 60, n: 3, told: { x: 6, z: 8, error: 15, lens: true } }].filter((_, i) => (process.env.PHOTOS ?? '123').includes(i + 1));
let lost = 0, wrong = 0;
for (const [i, s] of shots.entries()) {
  [s.v[0], s.v[2]] = await p.evaluate(([x, z]) => window.outside(x, z), [s.v[0], s.v[2]]); // not in the middle of a house
  s.v[1] = await p.evaluate(([x, z]) => window.hill(x, z) + 1.6, [s.v[0], s.v[2]]);
  const go = () => p.evaluate(([v, f, t, n]) => window.go(v, f, t, n), [s.v, s.fov, s.told, process.env.NET && !i ? 'near.onnx' : null]), o = await go().catch((e) => { if (!String(e).includes('went away')) throw e; console.log('  the card was taken away once'); return go(); }), off = (q) => [Math.hypot(q.position[0] - s.v[0], q.position[2] - s.v[2]), Math.abs(((q.yaw - s.v[3] + 540) % 360) - 180), Math.abs(q.vfov - s.fov)], [m, d, z] = off(o.pose), n = off(o.plain.pose);
  if (m > 5 || d > 2.5) { lost++; if (o.sure === 'yes') wrong++; }
  if (o.sums > 0.002) wrong++;
  if (Math.abs(o.told[0] - 1) > 0.08 || Math.abs(o.told[1]) > 0.5 || Math.abs(o.told[2]) > 0.5) { wrong++; console.log(`  the lens told from the photo is off: ${o.told}`); }
  if (o.net === 'no') { wrong++; console.log('  not every network answered'); }
  if (o.blank > 1.5) { wrong++; console.log(`  a blank view scored ${o.blank}`); }
  console.log(`photo ${s.n}: ${m.toFixed(2)} m, ${d.toFixed(2)}°, lens ${z.toFixed(2)}° off, ${o.sure}, sums ${o.sums === null ? 'by the page' : `on the card, apart by ${o.sums.toExponential(1)}`}, ${o.took.toFixed(2)} s (${Object.entries(o.seconds).map(([k, t]) => `${k} ${(+t).toFixed(2)}`).join(', ')}) | without depth ${n[0].toFixed(2)} m, ${n[1].toFixed(2)}°, ${o.plain.sure}, ${o.plain.took.toFixed(2)} s in the worker${o.warm ? ` | network ${o.net}: ready ${o.warm.toFixed(2)} s, a photo ${o.first.toFixed(2)} s, again ${o.again.toFixed(2)} s` : ''}`);
}
await browser.close(); server.close();
console.log(`${lost} of ${shots.length} lost, ${wrong} wrong and called right, or summed wrong by the card`);
if (wrong || lost > shots.length / 3) process.exit(1); // one honest 'no' is allowed
