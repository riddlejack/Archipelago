// How long the explainer's first card takes to show the island moving (Jack, October 29, 2026: the model was slow to start). Run under the timing lock.
//
//   node tools/page-checks/explainer-load.mjs <base> <out.json> [runs=3]
//
// Each run is a fresh headless Chrome (a fresh profile: nothing cached, no shader cache) at his window, 2000 x 1200 at
// 2, opening the islands page with ?explainer=1. The page's own clock, from the dialog's opening:
//   frame     the live island's <iframe> made
//   film      the card's film first playing (its time past 0), where the card plays it while the island comes up
//   up        the island's first frame drawn (its 'up' message)
//   live      the island shown in the card (data-live-up on the clip box: its fade begins)
// and inside the frame, the engine's own marks (island:<phase>, from the frame's start). Then the dialog is closed and
// opened again in the same browser (warm: cached files, compiled shaders), and timed the same way.
import { writeFileSync } from 'node:fs';
import { launch, sleep } from './cdp.mjs';

const [base = 'http://127.0.0.1:4836', out = 'explainer-load.json', runsArg = '3'] = process.argv.slice(2);
const RUNS = Number(runsArg);

const PROBE = `(() => {
  const T = (window.__xpT = { marks: [] });
  const at = (k) => { if (T[k] === undefined) T[k] = performance.now(); };
  window.addEventListener('message', (e) => {
    const x = e.data && e.data.xp;
    if (x) T.marks.push([x, performance.now()]);
    if (x === 'up') at('up');
  });
  const watch = () => {
    const d = document.querySelector('dialog[data-explainer]');
    if (!d) return void setTimeout(watch, 50);
    new MutationObserver(() => {
      if (d.open) at('open');
      const f = d.querySelector('iframe.xp-card__live');
      if (f) at('frame');
      if (d.querySelector('[data-live-up]')) at('live');
    }).observe(d, { attributes: true, subtree: true, childList: true });
    const v = d.querySelector('[data-explainer-card] video');
    if (v) {
      const tick = () => { if (v.currentTime > 0 && !v.paused) at('film'); else if (T.film === undefined) requestAnimationFrame(tick); };
      v.addEventListener('playing', () => requestAnimationFrame(tick));
    }
  };
  watch();
})();`;

const read = `(() => {
  const T = window.__xpT || {};
  const f = document.querySelector('iframe.xp-card__live');
  let marks = null;
  let res = null;
  try {
    const w = f && f.contentWindow;
    if (w) {
      const off = w.performance.timeOrigin - performance.timeOrigin;
      res = w.performance.getEntriesByType('resource').filter((r) => r.duration > 40 || r.transferSize > 200000).map((r) => [r.name.replace(location.origin, ''), Math.round(r.startTime + off - (T.open ?? 0)), Math.round(r.responseEnd + off - (T.open ?? 0)), Math.round(r.transferSize / 1024)]);
      marks = w.performance.getEntriesByType('mark').filter((m) => m.name.startsWith('island:') || m.name.startsWith('mini:')).map((m) => [m.name, Math.round(m.startTime + off - (T.open ?? 0))]);
    }
  } catch (e) {}
  const rel = (k) => (T[k] === undefined || T.open === undefined ? null : Math.round(T[k] - T.open));
  return { frame: rel('frame'), film: rel('film'), up: rel('up'), live: rel('live'), marks, res, msgs: (T.marks || []).map(([x, t]) => [x, Math.round(t - (T.open ?? 0))]) };
})()`;

const runs = [];
for (let i = 0; i < RUNS; i++) {
  const chrome = await launch({ width: 2000, height: 1200, dpr: 2, prefix: 'explainer-load-' });
  const page = chrome.page;
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
  await page.send('Page.navigate', { url: `${base}/lab/islands/?explainer=1` });
  const run = {};
  const wait = async (ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await page.ev('!!(window.__xpT && window.__xpT.open !== undefined && window.__xpT.live !== undefined)')) return true;
      await sleep(100);
    }
    return false;
  };
  run.cold = (await wait(90000)) ? null : 'timed out';
  await sleep(1500);
  run.cold = { ...(await page.ev(read)), note: run.cold };
  // the same browser, again: the dialog closed (its frame and its GPU context go), then opened
  await page.ev(`(window.__explainer.close(), Object.keys(window.__xpT).forEach((k) => k !== 'marks' && delete window.__xpT[k]), window.__xpT.marks = [], true)`);
  await sleep(2500);
  await page.ev(`(() => { const d = document.querySelector('dialog[data-explainer]'); window.__xpT.open = performance.now(); window.__explainer.open(); return true; })()`);
  const ok = await wait(30000);
  await sleep(1500);
  run.warm = { ...(await page.ev(read)), note: ok ? null : 'timed out' };
  runs.push(run);
  console.log(`run ${i + 1}: cold ${JSON.stringify(run.cold, null, 0)}\n       warm ${JSON.stringify(run.warm, null, 0)}`);
  await chrome.close();
}
const med = (xs) => {
  const s = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const summary = {};
for (const k of ['cold', 'warm']) summary[k] = Object.fromEntries(['frame', 'film', 'up', 'live'].map((m) => [m, med(runs.map((r) => r[k][m]))]));
writeFileSync(out, JSON.stringify({ base, made: new Date().toISOString(), summary, runs }, null, 1));
console.log('median (ms from the dialog opening):', JSON.stringify(summary));
