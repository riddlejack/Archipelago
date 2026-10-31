// The islands' load curves, and the intro flight's timing rule replayed over them (flight28, October 28, 2026;
// site/src/islands/page/load-estimate.ts, intro.ts). Headless, at device pixels; built on cdp.mjs.
//
//   node --experimental-strip-types tools/page-checks/intro-load.mjs <outDir> [--base http://127.0.0.1:4890]
//        [--islands abisko,...] [--nets 0,100,50,20] [--runs 2] [--flight 4] [--film <MB>] [--profiles <json>]
//
// MEASURE. For each island, link (Mbit/s down, 20 ms round trip; 0 unthrottled) and run: a fresh Chrome (no HTTP
// cache, no GPU program cache) opens the islands page at the island (no intro) and the time it is up is taken (the
// page's `islands:up`); then the same island again in the same Chrome (warm). Every finished resource is kept (Resource
// Timing). <outDir>/runs.json.
// PROFILE. Each island's load profile for the estimate (load-estimate.ts): its files' bytes up to the island up, cold
// (the median over the runs), and the build from the last of them to up, cold and warm (medians). <outDir>/profiles.json,
// which `--profiles` reads instead (and intros.json carries for the page).
// REPLAY. Each run through remainingMs every 50 ms from the arrival, with a film of --film MB fetched beside the island
// (the window's rendition): the flight starts at the first tick whose estimate is at most --flight s (or at once once
// the island is up) and ends --flight s later. Printed per island and link, cold and warm: up, start, end, and either
// `held` (the flight ended before the island was up, by how much: the page holds its last frame) or `after` (it ended
// that long after the island was up: the wait the flight adds), and how often the flight ended before the island
// was ready.
// Take the timing lock first (tools/page-checks/timing-lock.sh acquire): the builds are GPU and main-thread work.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { islandFile, remainingMs } from '../../site/src/islands/page/load-estimate.ts';

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const out = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!out) { console.error('intro-load.mjs <outDir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const base = opt('base', 'http://127.0.0.1:4890').replace(/\/$/, '');
const islands = opt('islands', 'sand-to-sea,abisko,high-places,australia,holy-cities,wyoming').split(',');
const nets = opt('nets', '0,100,50,20').split(',').map(Number);
const runs = Number(opt('runs', 2));
const FLIGHT = Number(opt('flight', 4)) * 1000;
const FILM = Number(opt('film', 6)) * 1e6;
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);

/** One load in this Chrome: up time and every finished resource (ms from the navigation). */
async function load(page, id, mbps) {
  await page.send('Network.emulateNetworkConditions', mbps ? { offline: false, latency: 20, downloadThroughput: (mbps * 1e6) / 8, uploadThroughput: (mbps * 1e6) / 8 } : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.send('Page.navigate', { url: 'about:blank' });
  await sleep(200);
  await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${id}` });
  let up = null;
  for (let i = 0; i < 2400 && up === null; i++) {
    await sleep(50);
    up = await page.ev('window.__upAt ?? null').catch(() => null);
  }
  await sleep(800);
  const files = await page.ev(`performance.getEntriesByType('resource').map((e) => ({ name: e.name, startTime: e.startTime, responseEnd: e.responseEnd, encodedBodySize: e.encodedBodySize, transferSize: e.transferSize }))`);
  return { up, files: Array.isArray(files) ? files : [] };
}

let all = [];
const profilesPath = opt('profiles');
// --replay: the runs already measured (runs.json in <outDir>), their profiles made again
const replay = argv.includes('--replay');
if (!profilesPath && !replay) {
  for (const id of islands) for (const mbps of nets) for (let r = 0; r < runs; r++) {
    const { page, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'intro-load-' });
    try {
      await page.send('Page.enable');
      await page.send('Runtime.enable');
      await page.send('Network.enable');
      await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('islands:up', () => { if (window.__upAt == null) window.__upAt = performance.now(); });` });
      for (const mode of ['cold', 'warm']) {
        const got = await load(page, id, mbps);
        const mine = got.files.filter((f) => islandFile(f.name, id) && f.responseEnd <= (got.up ?? Infinity));
        const bytes = mine.reduce((t, f) => t + (f.encodedBodySize || f.transferSize), 0);
        const lastByte = mine.reduce((t, f) => Math.max(t, f.responseEnd), 0);
        all.push({ id, mbps, run: r, mode, up: got.up, bytes, lastByte, files: got.files });
        console.log(`${id} ${mbps || 'open'} ${mode} #${r}: up ${got.up === null ? 'never' : (got.up / 1000).toFixed(2) + ' s'}, ${(bytes / 1e6).toFixed(1)} MB of its files, last byte ${(lastByte / 1000).toFixed(2)} s`);
      }
    } finally {
      await close();
    }
  }
  writeFileSync(join(out, 'runs.json'), JSON.stringify(all));
} else all = JSON.parse(readFileSync(join(out, 'runs.json'), 'utf8'));

const quantile = (a, q) => { const s = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN; };
const median = (a) => { const s = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const profiles = profilesPath ? JSON.parse(readFileSync(profilesPath, 'utf8')) : {};
if (!profilesPath) {
  for (const id of islands) {
    const cold = all.filter((x) => x.id === id && x.mode === 'cold' && x.up !== null), warm = all.filter((x) => x.id === id && x.mode === 'warm' && x.up !== null);
    const open = (xs) => xs.filter((x) => !x.mbps);
    profiles[id] = {
      bytes: Math.round(median(cold.map((x) => x.bytes))), build: Math.round(median(cold.map((x) => x.up - x.lastByte))), buildWarm: Math.round(median(warm.map((x) => x.up - x.lastByte))),
      // the floor: the up time on an open link (its own work, whatever the bytes), cold, and warm over every link; at
      // the 80th percentile (the least of them let Australia's flight end 0.4 to 0.8 s before it on warm loads)
      floor: Math.round(quantile(open(cold).map((x) => x.up), 0.8)), floorWarm: Math.round(quantile(warm.map((x) => x.up), 0.8)),
    };
  }
  writeFileSync(join(out, 'profiles.json'), JSON.stringify(profiles, null, 1));
}

// the replay
const rows = [];
for (const x of all) {
  if (x.up === null) continue;
  const p = profiles[x.id];
  const rate0 = x.mbps ? (x.mbps * 1e6) / 8 : 50e6;
  let start = null;
  for (let t = 0; t < 120000 && start === null; t += 50) {
    // the film beside the island: its bytes still to come at t, at the link's rate (an unthrottled link: at once)
    const film = Math.max(0, FILM - rate0 * 0.35 * (t / 1000));
    // (the browser's own guess, navigator.connection.downlink, is clamped at 10 Mbit/s by the spec)
    const e = remainingMs(p, x.id, 0, t, x.files, film, Math.min(10, x.mbps || 10));
    if (t >= x.up || e.ms <= FLIGHT) start = Math.min(t, x.up);
  }
  const end = start + FLIGHT;
  rows.push({ id: x.id, mbps: x.mbps, mode: x.mode, up: x.up, start, end, held: Math.max(0, x.up - end), after: Math.max(0, end - x.up) });
}
const s1 = (ms) => (ms / 1000).toFixed(1);
console.log(`\nprofiles: ${JSON.stringify(profiles)}`);
console.log(`\nreplay (flight ${FLIGHT / 1000} s, film ${FILM / 1e6} MB): island, link, mode: up / start / end, then held (the flight ended before the island was up) or after (its end past the island up)`);
for (const id of islands) for (const mbps of nets) for (const mode of ['cold', 'warm']) {
  const r = rows.filter((x) => x.id === id && x.mbps === mbps && x.mode === mode);
  if (!r.length) continue;
  console.log(`${id.padEnd(12)} ${String(mbps || 'open').padEnd(4)} ${mode}: ${r.map((x) => `${s1(x.up)} / ${s1(x.start)} / ${s1(x.end)} ${x.held > 0 ? `held ${s1(x.held)}` : `after ${s1(x.after)}`}`).join(';  ')}`);
}
const ended = rows.filter((x) => x.held > 100).length;
console.log(`\nthe flight ended before the island was up (by over 0.1 s) in ${ended} of ${rows.length} loads; cold ${rows.filter((x) => x.mode === 'cold' && x.held > 100).length} of ${rows.filter((x) => x.mode === 'cold').length}, warm ${rows.filter((x) => x.mode === 'warm' && x.held > 100).length} of ${rows.filter((x) => x.mode === 'warm').length}`);
writeFileSync(join(out, 'replay.json'), JSON.stringify({ profiles, flight: FLIGHT, film: FILM, rows }, null, 1));
