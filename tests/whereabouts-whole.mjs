// How long does the whole search for a photo's spot take (viewer/src/whereabouts/index.ts), heights fetched from the open archive and all? The photo is a picture of
// the skyline of Funchal from its harbour, made here from the same heights: sky and land, nothing else.
//   node --experimental-strip-types --no-warnings tests/whereabouts-whole.mjs [--places 5] [--card off] [--browser webkit]
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { execSync } from 'node:child_process';
import { extname } from 'node:path';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const need = createRequire(`${execSync('npm root -g').toString().trim()}/`), src = new URL('../viewer/src/', import.meta.url);
let pw; try { pw = need('playwright'); } catch { pw = need('playwright-core'); }
const server = createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), path = u.pathname.slice(1);
  if (!path) { r.setHeader('content-type', 'text/html'); r.end('<title>whole</title>'); return; }
  r.setHeader('content-type', 'text/javascript');
  if (u.searchParams.has('worker')) { r.end(`export default class extends Worker { constructor() { super('/${path}', { type: 'module' }); } }`); return; }
  try { if (path.includes('..') || extname(path)) throw 0; r.end(stripTypeScriptTypes(await readFile(new URL(`${path}.ts`, src), 'utf8'), { mode: 'transform' })); } catch { r.statusCode = 404; r.end(); }
}).listen(0);
const real = process.platform !== 'linux', kind = arg('browser', 'chromium');
const browser = await pw[kind].launch({ executablePath: process.env.CHROME || undefined, ...(kind === 'chromium' ? { ...(real ? { channel: 'chrome' } : process.env.CHROME ? {} : { channel: 'chromium' }), args: real ? [] : ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] } : {}) });
const page = await browser.newPage(), out = [];
page.on('console', (m) => { if (!/404/.test(m.text())) console.log(m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log(String(e).slice(0, 300)));
await page.goto(`http://localhost:${server.address().port}/`);
const spot = [32.6419, -16.914];
for (let go = 0; go < +arg('go', '2'); go++) out.push(await page.evaluate(async ([[lat, lon], n, radius, card]) => {
  const F = await import('/whereabouts/fit'), { close } = await import('/whereabouts/terrain'), { findSpot } = await import('/whereabouts/index');
  const g = await close(lat, lon), w = 1024, h = 768, x = Float32Array.from({ length: w }, (_, i) => ((i + 0.5) / w) * 2 - 1), focal = 1.45;
  const { y } = F.drawn(g, { lat, lon, eye: F.upAt(g.reliefs[0], F.mercX(lon), F.mercY(lat)) + 12, bearing: 0.51, focal, level: 0, roll: 0.01 }, x), picture = new ImageData(w, h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) { const sky = j < h / 2 - (y[i] * w) / 2, s = (Math.imul(k, 2654435761) >>> 24) / 30; picture.data.set(sky ? [120 + s, 160 + s, 220, 255] : [60 + 4 * s, 70 + 3 * s, 50, 255], k); }
  // Funchal's own circle, off its middle, and four other coasts with mountains
  const places = [[32.7, -16.97], [28.45, -16.3], [16.02, -61.68], [43.72, 7.35], [21.45, -157.85]].slice(0, n).map(([lat, lon]) => ({ lat, lon, radius }));
  const t = performance.now(), a = await findSpot({ picture, places, card }), s = a.spots[0];
  return { ms: Math.round(performance.now() - t), took: a.took, card: a.card, sure: a.sure, off: s && Math.round(Math.hypot(s.lat - lat, (s.lon - lon) * Math.cos((lat * Math.PI) / 180)) * 111195), bearing: s?.bearing };
}, [spot, +arg('places', '5'), +arg('radius', '25'), arg('card', 'on') !== 'off']));
await browser.close(); server.close();
for (const o of out) console.log(JSON.stringify(o));
process.exit(out.every((o) => o.off < 600 && o.sure !== 'no') ? 0 : 1);
