// Arrival checks (November 3, 2026, the implicit-state audit: docs/photography-run/STATE-AUDIT-2026-11-03.md).
// Every scene's code is written for the visitor who scrolls down from the top; these checks arrive the other ways
// (a jump, a hash, a resize mid-load, a key pressed during a transition, the intro still playing) and assert what a
// visitor should see. One headless Chrome (cdp.mjs) at 2000x1200 at 2, a list of checks, each a list of steps.
//
//   node tools/page-checks/arrive.mjs [checks.json=arrivals.json] [--out <dir>] [--only id,id]
//   BASE=http://127.0.0.1:4397 (a static build served by tserve.mjs; never a dev server)
//
// Steps: goto (path), reload, back, forward, wait (ms), waitFor (expression; timeout, every, as: ms or 'timeout'),
// scrollTo (expression: an instant jump), gesture (px, speed: a real wheel-style scroll), eval (expression, as),
// poll (expression, every, for, as: [ms, value] pairs), click (selector: the first one with a box; at: [x, y]
// otherwise), key (key, code, vk), viewport ([w, h]), media ('reduce' or '': prefers-reduced-motion), shot (name),
// assert (expression, as): true is what a visitor should get. A check's `net` holds request rules for the run:
// { match: regex, delay: ms } or { match, abort: true } (a room's address aborted keeps the islands page after Enter).
// Prints one line per check, PASS or FAIL with the failed asserts and the values; results.json and the frames go to --out.
// Exit 1 on any FAIL. The intro is off under automation unless ?intro=film asks (intro.ts), so checks that cross it say so.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gesture, launch, setViewport, sleep } from './cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i < 0 ? null : argv.splice(i, 2)[1]; };
const out = opt('--out') ?? join(tmpdir(), 'arrive');
const only = opt('--only')?.split(',');
const file = argv[0] ?? join(here, 'arrivals.json');
const BASE = process.env.BASE ?? 'http://127.0.0.1:4397';
const W = 2000, H = 1200;
const checks = JSON.parse(readFileSync(file, 'utf8')).filter((c) => !only || only.includes(c.id));
mkdirSync(out, { recursive: true });

// One headless Chrome for the run, started again after a check whose page stopped answering (a step hung or the page
// crashed: November 5, a renderer that hung under the intro film took every later DevTools call with it)
let page, close;
let cur = null;
let loaded = null;
const onEvent = (d) => {
  if (d.method === 'Page.loadEventFired' && loaded) { loaded(); loaded = null; }
  if (d.method === 'Fetch.requestPaused') {
    const { requestId, request } = d.params;
    const rule = (cur?.net ?? []).find((r) => new RegExp(r.match).test(request.url));
    if (rule?.abort) page.send('Fetch.failRequest', { requestId, errorReason: 'Aborted' });
    else setTimeout(() => page.send('Fetch.continueRequest', { requestId }), rule?.delay ?? 0);
  }
  if (d.method === 'Inspector.targetCrashed') cur?.errors.push('the page crashed');
  if (d.method === 'Runtime.exceptionThrown') cur?.errors.push(d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text);
};
const start = async () => {
  ({ page, close } = await launch({ width: W, height: H, dpr: 2, prefix: 'arrive-' }));
  page.on(onEvent);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Inspector.enable');
  // pageshow (persisted after a back/forward cache restore) from the first script
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__arrive = { shows: [] }; addEventListener('pageshow', (e) => window.__arrive.shows.push(e.persisted ? 'persisted' : 'fresh'));` });
};
await start();
/** p, or an error once ms have gone by without it */
const within = (p, ms, what) => {
  let timer;
  return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what} hung for ${ms} ms`)), ms); })]).finally(() => clearTimeout(timer));
};
const waitLoad = (ms = 30000) => Promise.race([new Promise((r) => { loaded = r; }), sleep(ms)]);
const ev = (x) => page.ev(x);

const results = [];
for (const c of checks) {
  cur = { id: c.id, what: c.what, values: {}, asserts: {}, errors: [], shots: [], net: c.net };
  const t0 = Date.now();
  try {
    await within((async () => {
      await setViewport(page, W, H, 2);
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: '' }] });
      if (c.net) await page.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    })(), 20000, 'the setup');
    // a step whose DevTools call never answers fails its check rather than hanging the run (November 3: one did)
    for (const s of c.steps) await within(step(s), (s.timeout ?? 20000) + (s.wait ?? 0) + (s.for ?? 0) + 40000, `step ${JSON.stringify(s).slice(0, 80)}`);
    cur.values.shows = await within(ev('window.__arrive?.shows'), 20000, 'the last read');
  } catch (e) { cur.errors.push(`run: ${e.message}`); }
  async function step(s) {
    if (s.goto) { const p = waitLoad(); await page.send('Page.navigate', { url: BASE + s.goto }); await p; }
    else if (s.reload) { const p = waitLoad(); await page.send('Page.reload', {}); await p; }
    else if (s.back || s.forward) {
      const h = await page.send('Page.getNavigationHistory');
      const e = h.entries[h.currentIndex + (s.back ? -1 : 1)];
      const p = waitLoad(8000); await page.send('Page.navigateToHistoryEntry', { entryId: e.id }); await p;
    }
    else if (s.wait) await sleep(s.wait);
    else if (s.waitFor) {
      const t1 = Date.now();
      let ok = false;
      while (Date.now() - t1 < (s.timeout ?? 20000) && !(ok = !!(await ev(s.waitFor)))) await sleep(s.every ?? 100);
      if (s.as) cur.values[s.as] = ok ? Date.now() - t1 : 'timeout';
      if (!ok && !s.as) throw new Error(`waitFor timed out: ${s.waitFor.slice(0, 80)}`);
    }
    else if (s.poll) {
      const series = [];
      const t1 = Date.now();
      while (Date.now() - t1 < s.for) { series.push([Date.now() - t1, await ev(s.poll)]); await sleep(s.every ?? 100); }
      cur.values[s.as] = series;
    }
    else if (s.scrollTo !== undefined) await ev(`window.scrollTo({ top: (${s.scrollTo}), behavior: 'instant' })`);
    else if (s.gesture) await gesture(page, s.gesture, { speed: s.speed ?? 3000 });
    else if (s.eval) { const v = await ev(s.eval); if (s.as) cur.values[s.as] = v; }
    else if (s.assert) { const v = await ev(s.assert); cur.asserts[s.as ?? s.assert] = v === true; if (v !== true && v?.__error) cur.errors.push(v.__error); }
    else if (s.click) {
      const r = await ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(s.click)})].find((x) => { const b = x.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(x).visibility !== 'hidden'; }); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
      const at = Array.isArray(r) ? r : s.at;
      if (!at) throw new Error(`nothing to click: ${s.click}`);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
    }
    else if (s.key) for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: s.key, code: s.code ?? s.key, windowsVirtualKeyCode: s.vk ?? 0 });
    else if (s.viewport) await setViewport(page, s.viewport[0], s.viewport[1], 2);
    else if (s.media !== undefined) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: s.media }] });
    else if (s.shot) {
      // a scrolled page's clip must start at scrollY, or the frame comes back blank
      const [sx, sy, vw, vh] = await ev('[scrollX, scrollY, innerWidth, innerHeight]');
      const shot = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { x: sx, y: sy, width: vw, height: vh, scale: 0.25 } });
      const p = join(out, `${c.id}-${s.shot}.jpg`);
      writeFileSync(p, Buffer.from(shot.data, 'base64'));
      cur.shots.push(p);
    }
  }
  const stuck = cur.errors.some((e) => / hung for |crashed/.test(e));
  if (c.net && !stuck) await within(page.send('Fetch.disable'), 20000, 'Fetch.disable').catch(() => {});
  if (stuck) { await close(); await start(); }
  delete cur.net;
  cur.ms = Date.now() - t0;
  const failed = Object.entries(cur.asserts).filter(([, ok]) => !ok).map(([k]) => k);
  cur.pass = failed.length === 0 && !cur.errors.some((e) => e.startsWith('run:'));
  results.push(cur);
  console.log(`${cur.pass ? 'PASS' : 'FAIL'} ${c.id}${failed.length ? ` (${failed.join('; ')})` : ''}${cur.errors.length ? ` errors: ${cur.errors.slice(0, 2).join(' | ')}` : ''}`);
  if (!cur.pass || process.env.VERBOSE) console.log(`     ${JSON.stringify(cur.values).slice(0, 600)}`);
}
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 1));
await close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
