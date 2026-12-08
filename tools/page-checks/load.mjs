// How an island loads: from navigation to the island whole on the screen, cold (a fresh profile: no HTTP cache, no
// GPU program cache) and warm (the same address again in the same browser), headless at device pixels.
//
//   node tools/page-checks/load.mjs <base url> <outDir> [island ...]
//   node tools/page-checks/load.mjs http://127.0.0.1:4387 /tmp/out abisko wyoming
//
// The address is <base>/lab/islands/?island=<name> (the page with all six); LOAD_PATH overrides the path and query
// (`LOAD_PATH='/lab/island-<id>/'`, <id> replaced by the name). Serve a production build (npx astro build), not the
// dev server: the dev server transforms every module on request and its numbers mean nothing for the page.
//
// For each island and each of cold and warm it prints, in ms from navigation:
//   mount       the engine's mountIsland began (the page's script and the island's own loader came before it)
//   phases      the engine's marks in order (engine.ts: renderer, heights, sky, surface, ground, slab, water, build,
//               settle (what build held back, ctx.hold), compile, probe, first-frame), each with its time since the last
//   ready       window.__island.ready resolved (the first frame is drawn and the canvas or the page's host shown)
//   shown       the page's host at opacity 1 (the islands page's fade starts) or, on a lab page, the canvas's
//   whole       the last frame on which the renderer's geometries, textures or pipelines changed (what an island
//               adds after the reveal: chunks, late textures, pipelines first compiled on sight)
//   requests, bytes over the wire, and the last response's end; requests that end after `ready` (late parts)
//   long frames (over 33 ms) and long tasks in the first 10 s after ready
// Results go to <outDir>/load-<island>.json as well. Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2), SECONDS (12:
// how long each load is watched), ONLY=cold|warm, CPU (a script throttle, e.g. 3 for an ordinary laptop's main thread;
// the GPU is not throttled), NUDGE=1 (every WGSL module's literal 1.0 moved by a few ulp, a new amount each page load,
// so neither Dawn's shader cache nor the system's Metal cache knows any shader: a first visit's shader compiles on
// this Mac, as on a stranger's machine; the pictures are not the island's, so time only). For a real link serve the
// build through a shaped server (bandwidth, round trip).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep } from './cdp.mjs';

const [base, outDir, ...names] = process.argv.slice(2);
if (!base || !outDir) {
  console.error('usage: node tools/page-checks/load.mjs <base url> <outDir> [island ...]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const islands = names.length ? names : ['abisko', 'australia', 'sand-to-sea', 'high-places', 'holy-cities', 'wyoming'];
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);
const SECONDS = Number(process.env.SECONDS ?? 12);
const PATH = process.env.LOAD_PATH ?? '/lab/islands/?island=<id>';
const CPU = Number(process.env.CPU ?? 1);
const NUDGE = `(() => { if (typeof GPUDevice === 'undefined') return; const k = 1 + Math.floor(Math.random() * 4000); const v = Math.fround(1 + k * 1.1920929e-7).toPrecision(9); const P = GPUDevice.prototype, f = P.createShaderModule; P.createShaderModule = function (d) { return f.call(this, { ...d, code: d.code.replace(/([^\\w.])1\\.0([^\\d])/g, '$1' + v + '$2') }); }; })();`;

// recorded in the page from its first script: every animation frame's time and the renderer's counts
const RECORDER = `(() => {
  const rec = { frames: [], long: [], readyAt: null, failed: null };
  window.__loadRec = rec;
  let hooked = false;
  const host = () => document.getElementById('island');
  const step = (now) => {
    const w = window.__island;
    if (w && !hooked) {
      hooked = true;
      w.ready.then(() => { rec.readyAt = performance.now(); }, (e) => { rec.failed = String(e); });
    }
    const h = w && w.handle;
    const r = h && h.ctx.renderer;
    const p = r && r._pipelines;
    const c = document.querySelector('canvas');
    const hs = host();
    const shown = hs ? hs.style.opacity === '1' && !!c : !!c && c.style.opacity === '1';
    // the callback's own time: a frame's timestamp is when it began, which a blocked main thread leaves far behind
    const at = performance.now();
    rec.frames.push(r
      ? [at, r.info.render.drawCalls, r.info.render.triangles, r.info.memory.geometries, r.info.memory.textures, p.caches.size, shown ? 1 : 0, now]
      : [at, -1, -1, -1, -1, -1, shown ? 1 : 0, now]);
    if (now < ${SECONDS * 1000 + 2000}) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) rec.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
  } catch {}
})();`;

const r0 = (x) => (x === null || x === undefined ? null : Math.round(x));

async function one(page, url) {
  const problems = [];
  const off = page.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') problems.push('console.error: ' + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  });
  await page.send('Page.navigate', { url });
  // wait for ready (or a failure), then watch SECONDS from navigation
  const t0 = Date.now();
  let ready = null;
  while (Date.now() - t0 < 45000) {
    await sleep(250);
    const s = await page.ev('window.__loadRec ? [window.__loadRec.readyAt, window.__loadRec.failed] : [null, null]');
    if (s && (s[0] !== null || s[1] !== null)) { ready = s; break; }
  }
  const left = SECONDS * 1000 - (Date.now() - t0);
  if (left > 0) await sleep(left);
  const out = await page.ev(`(() => {
    const rec = window.__loadRec;
    const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('island:')).map((m) => [m.name.slice(7), Math.round(m.startTime)]);
    const res = performance.getEntriesByType('resource').map((e) => ({ name: e.name.replace(location.origin, ''), type: e.initiatorType, start: Math.round(e.startTime), end: Math.round(e.responseEnd), wire: e.transferSize, body: e.encodedBodySize }));
    const nav = performance.getEntriesByType('navigation')[0];
    return { marks, res, frames: rec.frames, long: rec.long, readyAt: rec.readyAt, failed: rec.failed, html: nav ? Math.round(nav.responseEnd) : null, dom: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      info: window.__island && window.__island.info ? window.__island.info() : null };
  })()`);
  out.problems = problems;
  out.url = url;
  return out;
}

function summarise(o) {
  const f = o.frames.filter((x) => x[1] >= 0);
  const readyAt = o.readyAt;
  // whole: the last frame whose geometries, textures or pipelines differ from the one before
  let whole = null;
  for (let i = 1; i < f.length; i++) if (f[i][3] !== f[i - 1][3] || f[i][4] !== f[i - 1][4] || f[i][5] !== f[i - 1][5]) whole = f[i][0];
  const first = f[0];
  const lastF = f[f.length - 1];
  const shownAt = o.frames.find((x) => x[6] === 1)?.[0] ?? null;
  const intervals = [];
  for (let i = 1; i < o.frames.length; i++) intervals.push([o.frames[i][0], o.frames[i][7] - o.frames[i - 1][7]]);
  const after = intervals.filter(([t]) => readyAt !== null && t > readyAt && t < readyAt + 10000);
  const long = after.filter(([, d]) => d > 33).map(([t, d]) => [Math.round(t), Math.round(d)]);
  const bytes = o.res.reduce((a, r) => a + (r.wire || 0), 0);
  const body = o.res.reduce((a, r) => a + (r.body || 0), 0);
  const late = o.res.filter((r) => readyAt !== null && r.end > readyAt);
  const lastEnd = o.res.reduce((a, r) => Math.max(a, r.end), 0);
  const phases = [];
  let prev = null;
  const mount = o.marks.find(([n]) => n === 'mount')?.[1] ?? null;
  for (const [n, t] of o.marks) {
    phases.push(`${n} ${t}${prev !== null ? ` (+${t - prev})` : ''}`);
    prev = t;
  }
  return {
    mount,
    ready: r0(readyAt),
    shown: r0(shownAt),
    whole: r0(whole),
    phases,
    first: first ? { at: r0(first[0]), drawCalls: first[1], triangles: first[2], geometries: first[3], textures: first[4], pipelines: first[5] } : null,
    end: lastF ? { drawCalls: lastF[1], triangles: lastF[2], geometries: lastF[3], textures: lastF[4], pipelines: lastF[5] } : null,
    requests: o.res.length,
    wireMB: +(bytes / 1e6).toFixed(2),
    bodyMB: +(body / 1e6).toFixed(2),
    lastResponse: lastEnd,
    late: late.map((r) => `${r.name} ${r.start}-${r.end} ${(r.body / 1e3).toFixed(0)}kB`),
    longFrames: long,
    longTasks: o.long.filter(([t]) => readyAt !== null && t > readyAt - 3000).slice(0, 40),
    problems: o.problems,
  };
}

const results = {};
for (const id of islands) {
  const url = base.replace(/\/$/, '') + PATH.replace('<id>', id);
  const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'load-' });
  const { page } = chrome;
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await setViewport(page, W, H, DPR);
    if (CPU > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
    if (process.env.NUDGE === '1') await page.send('Page.addScriptToEvaluateOnNewDocument', { source: NUDGE });
    const runs = {};
    for (const kind of ['cold', 'warm']) {
      if (process.env.ONLY && process.env.ONLY !== kind) {
        if (kind === 'cold') await one(page, url); // the warm run needs the cold one before it
        continue;
      }
      if (kind === 'warm') {
        await page.send('Page.navigate', { url: 'about:blank' });
        await sleep(500);
      }
      const raw = await one(page, url);
      runs[kind] = { summary: summarise(raw), raw };
      const s = runs[kind].summary;
      console.log(`\n${id} ${kind}: mount ${s.mount} ready ${s.ready} shown ${s.shown} whole ${s.whole}  ${s.requests} requests ${s.wireMB} MB wire (${s.bodyMB} MB body), last response ${s.lastResponse}`);
      console.log(`  phases: ${s.phases.join(', ')}`);
      console.log(`  first frame: ${JSON.stringify(s.first)}  end: ${JSON.stringify(s.end)}`);
      if (s.late.length) console.log(`  after ready: ${s.late.slice(0, 12).join('; ')}${s.late.length > 12 ? ` (+${s.late.length - 12})` : ''}`);
      console.log(`  frames over 33 ms in 10 s after ready: ${s.longFrames.length} ${JSON.stringify(s.longFrames.slice(0, 12))}`);
      if (s.longTasks.length) console.log(`  long tasks from ready-3 s: ${JSON.stringify(s.longTasks.slice(0, 16))}`);
      if (s.problems.length) console.log(`  problems: ${s.problems.slice(0, 5).join(' | ')}`);
    }
    results[id] = runs;
    writeFileSync(join(outDir, `load-${id}.json`), JSON.stringify(runs, null, 1));
  } finally {
    await chrome.close();
  }
}
writeFileSync(join(outDir, 'load-summary.json'), JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, vv.summary]))])), null, 1));
