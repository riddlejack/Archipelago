// The warm start's bake (site/src/islands/water/warm.ts): run an island's sea headless from still to its steady
// state, and write its four textures as site/public/_islands/<island>/sea-<fingerprint>.bin, listed in
// site/src/islands/water/warm-states.ts by the sea's fingerprint. Run it again whenever the island's bed, grid, swell
// or foam settings change (the mount then finds no file for the new fingerprint and starts still) or WARM_SCHEME is
// raised.
//
//   node pipeline/water_warm.mjs <base url of a static build> <island> [options]
//   node pipeline/water_warm.mjs http://127.0.0.1:4385 australia --scan 100,220,2 --window 60
//   node pipeline/water_warm.mjs http://127.0.0.1:4385 wyoming --seconds 300
//
// Options:
//   --seconds T        bake at sea time T (default 150)
//   --scan a,b,step    pick T in [a, b]: the sea is run to a, then read every `step` seconds to b (checks.surf, the
//                      share of wet cells with foam over 0.3 in the first three 50 m bands from the waterline across
//                      the whole domain), and T is where that share averaged over the next `window` seconds is
//                      highest: the bake starts as a set comes in, so the visit's first minute holds the set and not
//                      the lull every visit used to open on. The page is then loaded again and run to T (the sea is
//                      deterministic on one machine: a fixed step and fixed seeds).
//   --window W         seconds, for --scan (default 60)
//   --variant q        what the page's address adds (a cut or layout: 'cut=near'), '' by default
//   --out dir          the repository root (default: this file's folder's parent)
// The page is /lab/islands/?island=<island>&warm=off[&<variant>], headless Chrome (tools/page-checks/cdp.mjs).
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 ? args[k + 1] : dflt;
};
const [base, island] = args;
if (!base || !island || base.startsWith('--')) {
  console.error('usage: node pipeline/water_warm.mjs <base url> <island> [--seconds T] [--scan a,b,step] [--window W] [--variant q]');
  process.exit(2);
}
const root = resolve(opt('out', join(here, '..')));
const { launch, setViewport, sleep } = await import(join(root, 'tools/page-checks/cdp.mjs'));
const variant = opt('variant', '');
const scan = opt('scan', null)?.split(',').map(Number) ?? null;
const windowS = Number(opt('window', 60));
const url = `${base.replace(/\/$/, '')}/lab/islands/?island=${island}&warm=off${variant ? `&${variant}` : ''}`;

/** A fresh headless page on the island, paused (the frame loop then steps nothing: only the checks run the sea). */
async function open() {
  const chrome = await launch({ width: 1000, height: 600, dpr: 1, prefix: 'water-warm-' });
  const { page } = chrome;
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await setViewport(page, 1000, 600, 1);
  await page.send('Page.navigate', { url });
  let up = false;
  for (let i = 0; i < 300 && !up; i++) {
    up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true;
    if (!up) await sleep(100);
  }
  const ready = await page.ev('Promise.race([__island.ready.then(() => "ready", (e) => "failed: " + e), new Promise((r) => setTimeout(() => r("not ready after 60 s"), 60000))])');
  if (ready !== 'ready') throw new Error(`${island}: ${JSON.stringify(ready)}`);
  await page.ev('__island.pause()');
  // a river's data comes after the reveal: wait for its first state
  for (let i = 0; i < 100; i++) {
    const w = await page.ev('__island.water ? __island.water.warm().state : "none"');
    if (w !== 'waiting') break;
    await sleep(100);
  }
  if ((await page.ev('__island.water === null')) === true) throw new Error(`${island}: no sea on this page`);
  return chrome;
}
const ev = async (page, js) => {
  const r = await page.ev(js);
  if (r && typeof r === 'object' && r.__error) throw new Error(r.__error);
  return r;
};

let T = Number(opt('seconds', 150));
if (scan) {
  const [a, b, step] = scan;
  const chrome = await open();
  const { page } = chrome;
  const t0 = Date.now();
  // the domain's width from the sea's own readback
  const dom = JSON.parse(await ev(page, 'JSON.stringify({ nx: __island.handle.ctx.water.grid[0], cell: __island.handle.ctx.water.cell, ox: __island.handle.ctx.water.origin[0] })'));
  const ox = dom.ox;
  const x0 = ox + dom.cell;
  const x1 = ox + (dom.nx - 1) * dom.cell;
  await ev(page, `__island.water.run(${a})`);
  const series = [];
  for (let t = a; t <= b + 1e-9; t += step) {
    if (t > a) await ev(page, `__island.water.run(${step})`);
    const s = await ev(page, `__island.water.surf(${x0}, ${x1}, 4, 50, 3)`);
    const share = s.bands.reduce((p, q) => p + q, 0) / s.bands.length;
    series.push([Math.round(t * 100) / 100, Math.round(share * 1000) / 1000]);
  }
  await chrome.close();
  // the mean over the next `window` seconds, for each start that has that much ahead of it
  let best = null;
  for (let k = 0; k < series.length; k++) {
    const ahead = series.filter(([t]) => t >= series[k][0] && t <= series[k][0] + windowS);
    if (series[series.length - 1][0] < series[k][0] + windowS) break;
    const m = ahead.reduce((p, [, v]) => p + v, 0) / ahead.length;
    if (!best || m > best.m) best = { t: series[k][0], m };
  }
  console.log(`scan ${a}..${b} s every ${step} s in ${Math.round((Date.now() - t0) / 1000)} s of wall time; the surf's share by time:`);
  console.log(series.map(([t, v]) => `${t}:${v}`).join(' '));
  if (!best) throw new Error('the scan is shorter than the window');
  console.log(`bake at ${best.t} s (the next ${windowS} s hold ${best.m.toFixed(3)} on average; the whole scan ${(series.reduce((p, [, v]) => p + v, 0) / series.length).toFixed(3)})`);
  T = best.t;
}

const chrome = await open();
const { page } = chrome;
const t0 = Date.now();
const ran = await ev(page, `__island.water.run(${T})`);
const wall = (Date.now() - t0) / 1000;
const st = await ev(page, '__island.water.state()');
await chrome.close();
// the page's gzip at its default level; again at 9 here
const raw = gunzipSync(Buffer.from(st.b64, 'base64'));
const gz = gzipSync(raw, { level: 9 });
const rel = `_islands/${island}/sea-${st.fp}.bin`;
const file = join(root, 'site/public', rel);
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, gz);
console.log(`${island}${variant ? ` (${variant})` : ''}: ran ${ran.toFixed(2)} s of sea in ${wall.toFixed(1)} s, fingerprint ${st.fp}, ${raw.length} bytes packed, ${gz.length} gzipped -> ${rel}`);

// the manifest: this island and variant's old entry (and its file, when it is another) out, the new one in
const manifest = join(root, 'site/src/islands/water/warm-states.ts');
const src = readFileSync(manifest, 'utf8');
const m = src.match(/export const WARM_STATES: Record<string, WarmEntry> = (\{[\s\S]*\});\s*$/);
if (!m) throw new Error('warm-states.ts: WARM_STATES not found as written by this script');
const entries = JSON.parse(m[1]);
for (const [fp, e] of Object.entries(entries)) {
  if (e.island === island && e.variant === variant) {
    delete entries[fp];
    const old = join(root, 'site/public', e.url);
    if (fp !== st.fp && existsSync(old)) rmSync(old);
  }
}
entries[st.fp] = { island, variant, url: rel, seconds: Math.round(st.seconds * 1000) / 1000, bytes: gz.length, ...(st.portable ? { portable: st.portable } : {}) };
const sorted = Object.fromEntries(Object.entries(entries).sort(([, p], [, q]) => (p.island + p.variant).localeCompare(q.island + q.variant)));
writeFileSync(manifest, src.slice(0, m.index) + `export const WARM_STATES: Record<string, WarmEntry> = ${JSON.stringify(sorted, null, 2)};\n`);
console.log(`warm-states.ts: ${Object.keys(sorted).length} entries`);
