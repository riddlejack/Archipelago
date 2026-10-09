// The island's hand at real speed, and the frames it costs: a scripted 10 s of orbit, fast zoom and pan (Jack, October 8: after a zoom, panning made the island freeze briefly), headless at
// device pixels, every animation frame timed in the page.
//
//   node tools/page-checks/stutter.mjs <url> [outDir]
//   node tools/page-checks/stutter.mjs 'http://127.0.0.1:4387/lab/islands/?island=wyoming' /tmp/out
//
// The script, from the island's default view once it is ready and has run 2 s: a drag that turns it (1.5 s), a
// fast zoom in at the window's middle (wheel steps every frame for 0.8 s), a shift-drag pan (1.2 s), a right-drag
// pan back, a fast zoom out, a zoom in at another point and a pan straight after it (his case), an orbit while
// zoomed in, and a last zoom out; about 10 s in all, each event at the frame rate a hand makes.
// It prints the count of frames over 33 ms and the worst ten, each with what happened in that frame: pipelines
// made (three's cache grew), the governor's tier or rate lock changing, the render targets reallocated, the depth
// pick asked, and draw calls. TRACE=1 also records a performance trace over the run (<outDir>/stutter-trace.json)
// and prints the main thread's and the GPU process's longest tasks in each long frame.
// Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2). Frame timing is shared-GPU work: take the timing lock first
// (tools/page-checks/timing-lock.sh) and note the other headless Chromes beside the numbers.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep } from './cdp.mjs';

const [url, outDir = '.'] = process.argv.slice(2);
if (!url) {
  console.error('usage: node tools/page-checks/stutter.mjs <url> [outDir]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);

const RECORDER = `(() => {
  const rec = (window.__stutter = { frames: [], picks: [], on: false });
  const step = (now) => {
    const h = window.__island && window.__island.handle;
    if (rec.on && h) {
      const r = h.ctx.renderer;
      const i = h.info();
      rec.frames.push([now, performance.now(), r._pipelines ? r._pipelines.caches.size : -1, i.tier, i.rateLock, r.info.memory.renderTargets, i.drawCalls, i.frames, i.canvas[0]]);
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  // the depth pick (camera.ts asks at a zoom gesture's first step): when asked and when answered
  const hook = () => {
    const h = window.__island && window.__island.handle;
    if (!h) return setTimeout(hook, 100);
    const rig = h.ctx.rig;
    const own = rig.drawnAt;
    if (typeof own === 'function') rig.drawnAt = async (x, y) => { const t0 = performance.now(); const r = await own(x, y); rec.picks.push([t0, performance.now()]); return r; };
  };
  hook();
})();`;

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'stutter-' });
const { page, browser } = chrome;
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
  else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') problems.push('console.error: ' + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
});
try {
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await setViewport(page, W, H, DPR);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
  await page.send('Page.navigate', { url });
  const ok = await page.ev(`new Promise((res) => { const t0 = Date.now(); const w = () => window.__island && window.__island.ready ? window.__island.ready.then(() => res(true), () => res(false)) : Date.now() - t0 > 40000 ? res(false) : setTimeout(w, 100); w(); })`);
  if (!ok) throw new Error('the island did not come up');
  await sleep(2000);
  const info0 = await page.ev('__island.info()');

  // input at a hand's rate: one event a frame (16 ms)
  const F = 16;
  const cx = W / 2, cy = H * 0.55;
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const drag = async (x0, y0, x1, y1, ms, { button = 'left', modifiers = 0 } = {}) => {
    const buttons = button === 'right' ? 2 : 1;
    await mouse('mouseMoved', x0, y0, { modifiers });
    await mouse('mousePressed', x0, y0, { button, buttons, clickCount: 1, modifiers });
    const n = Math.max(2, Math.round(ms / F));
    // sent at the hand's rate, not each awaited (an awaited event waits for the frame that handles it, so a slow
    // frame would slow the hand)
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      void mouse('mouseMoved', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, { button, buttons, modifiers });
      await sleep(F);
    }
    await mouse('mouseReleased', x1, y1, { button, buttons: 0, clickCount: 1, modifiers });
  };
  const wheel = async (x, y, dy, ms) => {
    await mouse('mouseMoved', x, y);
    const n = Math.max(1, Math.round(ms / F));
    for (let k = 0; k < n; k++) {
      void mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy });
      await sleep(F);
    }
  };
  const marks = [];
  const mark = async (name) => marks.push([name, await page.ev('performance.now()')]);

  let tracing = null;
  if (process.env.TRACE) {
    const events = [];
    browser.on((d) => { if (d.method === 'Tracing.dataCollected') events.push(...d.params.value); });
    const done = new Promise((r) => browser.on((d) => d.method === 'Tracing.tracingComplete' && r()));
    await browser.send('Tracing.start', { traceConfig: { includedCategories: ['toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'gpu', 'gpu.dawn', 'disabled-by-default-gpu.dawn', 'v8', 'blink'], excludedCategories: ['*'] }, transferMode: 'ReportEvents' });
    tracing = { events, done };
  }
  await page.ev('(window.__stutter.on = true, 1)');
  const t0 = Date.now();
  await mark('orbit'); await drag(cx - 300, cy, cx + 300, cy + 40, 1500);
  await mark('zoom in'); await wheel(cx, cy, -120, 800);
  await mark('shift-pan'); await drag(cx + 250, cy, cx - 250, cy - 80, 1200, { modifiers: 8 });
  await mark('right-pan'); await drag(cx - 250, cy - 80, cx + 200, cy + 60, 1000, { button: 'right' });
  await mark('zoom out'); await wheel(cx, cy, 120, 700);
  await mark('zoom in 2'); await wheel(cx - 350, cy + 100, -120, 700);
  await mark('pan after'); await drag(cx - 350, cy + 100, cx + 150, cy - 50, 1000, { modifiers: 8 });
  await mark('orbit close'); await drag(cx + 200, cy, cx - 250, cy - 30, 1200);
  await mark('zoom out 2'); await wheel(cx, cy, 120, 900);
  await mark('settle'); await sleep(Math.max(300, 10000 - (Date.now() - t0)));
  await page.ev('(window.__stutter.on = false, 1)');
  const rec = await page.ev('({ frames: window.__stutter.frames, picks: window.__stutter.picks })');
  const info1 = await page.ev('__island.info()');

  // frames: the interval to each from the one before, by the frames' own timestamps
  const fr = rec.frames;
  const rows = [];
  for (let i = 1; i < fr.length; i++) {
    const [now, , pipes, tier, lock, rts, dc, frames, cw] = fr[i];
    const p = fr[Math.max(0, i - 2)];
    const what = [];
    if (pipes !== p[2]) what.push(`${pipes - p[2]} pipelines made`);
    if (tier !== p[3] || lock !== p[4]) what.push(`tier ${p[3]}${p[4] === 'off' ? '' : ` (${p[4]})`} -> ${tier}${lock === 'off' ? '' : ` (${lock})`}`);
    if (rts !== p[5] || cw !== p[8]) what.push(`render targets ${p[5]} -> ${rts}, canvas ${p[8]} -> ${cw}`);
    const picks = rec.picks.filter(([a]) => a > p[1] && a <= fr[i][1]).length;
    if (picks) what.push(`${picks} depth pick${picks > 1 ? 's' : ''} asked`);
    const phase = [...marks].reverse().find(([, t]) => t <= now)?.[0] ?? 'before';
    rows.push({ at: Math.round(now), dt: +(now - fr[i - 1][0]).toFixed(1), drawn: frames - fr[i - 1][7], phase, what: what.join('; '), drawCalls: dc });
  }
  const over = rows.filter((r) => r.dt > 34);
  const worst = rows.slice().sort((a, b) => b.dt - a.dt).slice(0, 10);
  const dts = rows.map((r) => r.dt).sort((a, b) => a - b);
  const q = (f) => dts[Math.min(dts.length - 1, Math.floor(dts.length * f))];
  console.log(`${url}\n  ${rows.length} frames in ${((fr[fr.length - 1][0] - fr[0][0]) / 1000).toFixed(1)} s; interval median ${q(0.5)} ms, p95 ${q(0.95)}, p99 ${q(0.99)}; over 33 ms: ${over.length}`);
  console.log(`  pipelines ${fr[0][2]} -> ${fr[fr.length - 1][2]}; tier ${info0.tier} (${info0.rateLock}) -> ${info1.tier} (${info1.rateLock}); picks ${rec.picks.length} (answered in ${rec.picks.map(([a, b]) => Math.round(b - a)).join(', ')} ms)`);
  for (const r of worst) console.log(`  ${String(r.dt).padStart(6)} ms at ${r.at} [${r.phase}] ${r.what}`);
  const byPhase = {};
  for (const r of over) byPhase[r.phase] = (byPhase[r.phase] ?? 0) + 1;
  console.log(`  over 33 ms by phase: ${JSON.stringify(byPhase)}`);
  if (problems.length) console.log(`  problems: ${problems.slice(0, 5).join(' | ')}`);
  writeFileSync(join(outDir, 'stutter.json'), JSON.stringify({ url, rows, marks, picks: rec.picks, info0, info1, problems }, null, 1));

  if (tracing) {
    await browser.send('Tracing.end');
    await tracing.done;
    const ev = tracing.events;
    writeFileSync(join(outDir, 'stutter-trace.json'), JSON.stringify(ev));
    const tn = new Map(), pn = new Map();
    for (const e of ev) { if (e.ph === 'M' && e.name === 'thread_name') tn.set(`${e.pid}:${e.tid}`, e.args.name); if (e.ph === 'M' && e.name === 'process_name') pn.set(e.pid, e.args.name); }
    const tops = ev.filter((e) => e.ph === 'X' && e.dur > 25000 && (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask'));
    console.log('  long tasks over 25 ms (thread, ms, the longest events inside):');
    const seen = new Set();
    for (const t of tops.sort((a, b) => b.dur - a.dur).slice(0, 12)) {
      const k = `${t.pid}:${t.tid}:${t.ts}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const inside = ev.filter((e) => e.ph === 'X' && e.pid === t.pid && e.tid === t.tid && e.ts >= t.ts && e.ts + (e.dur ?? 0) <= t.ts + t.dur && e !== t && e.dur > 2000 && !/RunTask|v8\.callFunction|FunctionCall|EventDispatch|Microtask|AsyncTask/.test(e.name));
      const by = new Map();
      for (const e of inside) by.set(e.name, (by.get(e.name) ?? 0) + e.dur / 1000);
      console.log(`    ${pn.get(t.pid) ?? t.pid}/${tn.get(`${t.pid}:${t.tid}`) ?? t.tid} ${(t.dur / 1000).toFixed(0)} ms: ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, d]) => `${n} ${d.toFixed(0)}`).join('; ')}`);
    }
  }
} finally {
  await chrome.close();
}
