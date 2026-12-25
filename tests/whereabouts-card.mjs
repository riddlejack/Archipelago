// Does the graphics card (viewer/src/whereabouts/card.ts) sweep a country to the same answers as fit.ts, and how long does it take? In any browser with WebGPU,
// or on a card made of software:   node --experimental-strip-types --no-warnings tests/whereabouts-card.mjs [--spots 200] [--many 40000] [--browser webkit]
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { execSync } from 'node:child_process';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const need = createRequire(`${execSync('npm root -g').toString().trim()}/`), src = new URL('../viewer/src/whereabouts/', import.meta.url);
let pw; try { pw = need('playwright'); } catch { pw = need('playwright-core'); }
// the browser is given the sources as they stand, only without their types
const server = createServer(async (q, r) => {
  const name = q.url.slice(1);
  if (!name) { r.setHeader('content-type', 'text/html'); r.end('<title>card</title>'); return; }
  try {
    const text = name === 'land' ? await readFile(new URL('./whereabouts-land.mjs', import.meta.url), 'utf8') : stripTypeScriptTypes(await readFile(new URL(`${name.replace(/\W/g, '')}.ts`, src), 'utf8'));
    r.setHeader('content-type', 'text/javascript'); r.end(text);
  } catch { r.statusCode = 404; r.end(); }
}).listen(0);
const real = process.platform !== 'linux', kind = arg('browser', 'chromium');
const browser = await pw[kind].launch({ executablePath: process.env.CHROME || undefined, ...(kind === 'chromium' ? { ...(real ? { channel: 'chrome' } : process.env.CHROME ? {} : { channel: 'chromium' }), args: real ? [] : ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] } : {}) });
const page = await browser.newPage();
page.on('console', (m) => console.log(m.text().slice(0, 600)));
await page.goto(`http://localhost:${server.address().port}/`);
const got = await page.evaluate(async ([few, many]) => {
  const F = await import('/fit'), { card } = await import('/card'), { country, photo } = await import('/land');
  const lat = 46.5, lon = 8, g = country(F, lat, lon, 25000, 11), o = photo(F, g, 46.6, 8.1, 2.2, 1.8, 3), focals = Array.from({ length: 13 }, (_, k) => 1.16 ** k), M = 40075016.686 * Math.cos((lat * Math.PI) / 180);
  const spots = (n, wide) => { const s = new Float64Array(2 * n), a = Math.ceil(Math.sqrt(n)); for (let i = 0; i < n; i++) { s[2 * i] = F.mercX(lon) + (((i % a) / a - 0.5) * wide) / M; s[2 * i + 1] = F.mercY(lat) + ((Math.floor(i / a) / a - 0.5) * wide) / M; } return s; };
  let t = performance.now();
  const c = await card(); if (!c) return { none: true };
  const made = performance.now() - t, at = spots(few, 30000);
  const a = await c.sweep(o, g, 0, at, focals, few, 250);
  t = performance.now(); const b = F.sweep(g, 0, at, o, focals, few, 250), slow = performance.now() - t, by = new Map(b.map((r) => [`${r.x},${r.y}`, r]));
  const off = a.map((r) => Math.abs(r.score - by.get(`${r.x},${r.y}`).score)).sort((p, q) => p - q), times = [], stops = [];
  if (many) for (let k = 0; k < 3; k++) {
    // how long the page's own frames wait meanwhile
    let on = true, last = performance.now(), worst = 0; const beat = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (on) requestAnimationFrame(beat); }; requestAnimationFrame(beat);
    t = performance.now(); await c.sweep(o, g, 0, spots(many, 44000), focals, 2000, 250); times.push(Math.round(performance.now() - t)); on = false; stops.push(Math.round(worst));
  }
  c.close();
  return { made, slow: slow / few, few, half: off[few >> 1], most: off[Math.floor(few * 0.98)], times, stops };
}, [+arg('spots', '120'), +arg('many', '0')]);
await browser.close(); server.close();
if (got.none) { console.log('no WebGPU here'); process.exit(arg('need', '') ? 1 : 0); }
console.log(`ready in ${got.made.toFixed(0)} ms; ${got.few} spots: scores ${got.half.toExponential(1)} apart in the middle, ${got.most.toExponential(1)} at most but for two of a hundred; fit.ts takes ${got.slow.toFixed(1)} ms a spot`);
if (got.times.length) console.log(`${arg('many')} spots on the card: ${got.times.join(', ')} ms; the longest the page stood meanwhile: ${got.stops.join(', ')} ms`);
process.exit(got.most < 0.5 ? 0 : 1);
