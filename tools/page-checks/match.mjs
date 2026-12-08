// Frames of an island at matched frame counts on a stepped clock, for proving a change draws what main draws
// (speed build, November 10, 2026: docs/photography-run/islands/speed-build-log.md). Headless only, at device pixels.
//
//   node tools/page-checks/match.mjs <url> <outDir> <frames> [--handover] [--compare <otherDir>]
//   node tools/page-checks/match.mjs 'http://127.0.0.1:4871/lab/islands/?island=australia' /tmp/a 1,2,30,45,60,90,120
//
// THE CLOCK. From the page's first script, requestAnimationFrame and performance.now are the tool's (as
// tools/ship/flight-capture.mjs's SHIM, but from the start): every animation frame is one step of 1/60 s of page time,
// stepped by this script at the real frame rate while the island loads, and one at a time from the first frame on.
// So frame N after `ready` is drawn at the same page time and after the same steps on any build, however fast it
// loaded: island.mjs, by contrast, pauses wherever it gets to (round eight). CSS transitions and animations are off
// (the canvas's fade-in and the page's crossfades run on the compositor's clock, not the page's), and everything but
// the island's host is hidden in its place (flight-capture.mjs's HIDE: the nav's films play on their own clock), so
// the island's own frame is what the screenshot holds.
//
// <frames>: frame counts after `ready` to save (frame 1 is the first the loop draws after the reveal's own; 0 is the
// reveal's frame itself). Saved as f<nnnn>.png at device pixels, with info.json (each frame's tier, the engine's frame
// counter, the island's clock). --handover (with ?intro=film in the url): the counts are from the intro's hand-over
// (the island's loop resumed, page/intro.ts) instead of from ready, and the steps until then are made at the real rate.
// --compare <dir>: after capturing, each frame is compared with the same file in <dir> (pixels that differ, of all,
// and the largest channel difference), printed one line a frame; exit 1 when any differs.
// Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2); CPU=<rate> throttles the page's script until ready (a slower load,
// to see what a load's own pace changes on main).
import { launch, sleep } from './cdp.mjs';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => {
  const i = args.indexOf(`--${n}`);
  return i < 0 ? null : args[i + 1];
};
const [url, outDir, list] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--compare'));
if (!url || !outDir || !list) {
  console.error('usage: node tools/page-checks/match.mjs <url> <outDir> <frames,...> [--handover] [--compare <dir>]');
  process.exit(2);
}
const FRAMES = list.split(',').map(Number).sort((a, b) => a - b);
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);
mkdirSync(outDir, { recursive: true });

const SHIM = `(() => {
  const rRAF = window.requestAnimationFrame.bind(window);
  let fake = 0, seq = 0, steps = 0;
  const q = new Map();
  window.requestAnimationFrame = (cb) => { const id = ++seq; q.set(id, cb); return id; };
  window.cancelAnimationFrame = (id) => { q.delete(id); };
  performance.now = () => fake;
  window.__mt = {
    step(ms) { fake += ms; steps++; const run = [...q.values()]; q.clear(); for (const cb of run) { try { cb(fake); } catch (e) { console.error(e); } } return run.length; },
    get steps() { return steps; },
    get now() { return fake; },
    real: rRAF,
  };
  const css = '*, *::before, *::after { transition: none !important; animation: none !important; } body * { visibility: hidden !important; } #island, #island * { visibility: visible !important; } #island img, #island video { visibility: hidden !important; } [data-poster-ground] { display: none !important; } html, body { background: #000 !important; }';
  const add = () => { const s = document.createElement('style'); s.textContent = css; (document.head || document.documentElement).appendChild(s); };
  if (document.documentElement) add(); else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true });
})();`;

const STEP = 1000 / 60;
const { page, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'match-' });
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
  else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240));
});
const info = [];
try {
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SHIM });
  // CPU=<rate>: the page's script throttled while it loads (lifted at ready), to shift when it comes up
  if (process.env.CPU) await page.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
  await page.send('Page.navigate', { url });
  // the load: one step a real frame until ready (and, with --handover, until the intro hands over)
  const t0 = Date.now();
  const until = flag('handover')
    ? '(() => { const s = window.__islandsPage && __islandsPage.state(); const h = window.__island && __island.handle; return !!(h && window.__mtHanded); })()'
    : '(() => { if (!window.__island || window.__mtReady === undefined) { if (window.__island && window.__mtReady === undefined) { window.__mtReady = false; __island.ready.then(() => (window.__mtReady = true), () => (window.__mtReady = "failed")); } return false; } return window.__mtReady; })()';
  if (flag('handover')) {
    // the hand-over is the intro's resume of the island's loop (page/intro.ts handOver calls handle.resume)
    await page.ev(`(() => { const hook = () => { const h = window.__island && __island.handle; if (!h) return setTimeout(hook, 20); if (h.__mtHooked) return; h.__mtHooked = true; const r = h.resume; h.resume = (...a) => { window.__mtHanded = __mt.steps; return r.apply(h, a); }; }; hook(); })()`);
  }
  let done = false;
  while (!done) {
    if (Date.now() - t0 > 120000) throw new Error('not ready after 120 s');
    if (flag('handover')) await page.ev(`(() => { const h = window.__island && __island.handle; if (h && !h.__mtHooked) { h.__mtHooked = true; const r = h.resume; h.resume = (...a) => { window.__mtHanded = __mt.steps; return r.apply(h, a); }; } })()`);
    // the check and the step in one task of the page's: checked and stepped in two, the reveal's first frame could
    // land between them and the step draw the loop's first frame before `ready` was seen (frame 0 one engine frame
    // late on some loads: Wyoming's and Sand to sea's 2 to 3 million pixels, speed build). Not ready but the reveal's
    // frame drawn (its mark): wait without stepping.
    const r = await page.ev(`(() => { const u = ${until}; if (u) return u; if (${!flag('handover')} && performance.getEntriesByName('island:first-frame').length) return 'wait'; __mt.step(${STEP}); return false; })()`);
    if (r === 'failed') throw new Error('the island failed');
    if (r === true) { done = true; break; }
    await sleep(16);
  }
  if (process.env.CPU) await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const at = await page.ev('({ steps: __mt.steps, now: __mt.now })');
  console.log(`up after ${((Date.now() - t0) / 1000).toFixed(1)} s, ${at.steps} steps`);
  // frame 0 is the reveal's own: the engine has drawn one frame (warned, not fixed, where it has drawn more)
  const drawn = await page.ev('__island.handle.info().frames');
  if (!flag('handover') && drawn !== 1) console.log(`MISALIGNED: the engine had drawn ${drawn} frames at ready (1 expected)`);
  // from here one step per frame; wait for the GPU and the compositor before each screenshot
  let k = 0;
  const shoot = async (n) => {
    await page.ev('new Promise((r) => __mt.real(() => __mt.real(() => r(1))))');
    await sleep(60);
    const s = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(join(outDir, `f${String(n).padStart(4, '0')}.png`), Buffer.from(s.data, 'base64'));
    const i = await page.ev('(() => { const h = __island.handle, i = h.info(); return { tier: i.tier, frames: i.frames, clock: h.clock(), pipelines: i.pipelines && i.pipelines.now }; })()');
    info.push({ frame: n, ...i });
  };
  for (const n of FRAMES) {
    while (k < n) {
      await page.ev(`__mt.step(${STEP})`);
      k++;
      // the engine's GPU work for this step done before the next (each frame drawn whole, as at the real rate)
      await page.ev('(() => { const b = __island.handle.ctx.renderer.backend; return b && b.device ? b.device.queue.onSubmittedWorkDone().then(() => 1) : 1; })()');
    }
    await shoot(n);
  }
  writeFileSync(join(outDir, 'info.json'), JSON.stringify({ url, frames: info, problems }, null, 1));
  console.log(info.map((i) => `f${i.frame} tier ${i.tier} engine frames ${i.frames} clock ${i.clock?.toFixed?.(4)} pipelines ${i.pipelines}`).join('\n'));
} finally {
  if (problems.length) console.log('page problems:\n  ' + [...new Set(problems)].slice(0, 8).join('\n  '));
  await close();
}

const other = opt('compare');
if (other) {
  // the site's sharp (this worktree's, else the main tree's, found through git's common dir)
  const here = dirname(fileURLToPath(import.meta.url));
  let sharp;
  for (const base of [join(here, '../../site/'), (() => { try { return join(dirname(execSync('git rev-parse --path-format=absolute --git-common-dir', { cwd: here, encoding: 'utf8' }).trim()), 'site/'); } catch { return null; } })()]) {
    if (!base) continue;
    try { sharp = createRequire(join(base, 'package.json'))('sharp'); break; } catch {}
  }
  if (!sharp) { console.error('no sharp'); process.exit(2); }
  let bad = 0;
  for (const n of FRAMES) {
    const f = `f${String(n).padStart(4, '0')}.png`;
    if (!existsSync(join(other, f))) { console.log(`${f}: not in ${other}`); bad++; continue; }
    const [a, b] = await Promise.all([join(outDir, f), join(other, f)].map((p) => sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
    if (a.info.width !== b.info.width || a.info.height !== b.info.height) { console.log(`${f}: sizes differ`); bad++; continue; }
    let diff = 0, max = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
      if (d) { diff++; if (d > max) max = d; }
    }
    const pct = (100 * diff) / (a.info.width * a.info.height);
    console.log(`${f}: ${pct.toFixed(3)}% differ (${diff} px, largest ${max})`);
    if (diff) bad++;
  }
  process.exit(bad ? 1 : 0);
}
