// The islands page on an emulated Android phone (islands-ship-r6, ship-phones): each island in a fresh headless
// Chrome (a stranger's first visit) at a phone's viewport, touch, user agent and a 4x slower CPU. Headless only.
// The GPU is this Mac's: every frame time here is the Mac's GPU at a phone's pixels, never a phone's.
//
//   node tools/page-checks/phone.mjs <islands page url> <outDir> [island ...]
//   node tools/page-checks/phone.mjs http://127.0.0.1:4723/lab/islands/ /tmp/phone
//
// PHONE (default pixel7): pixel7 = 412 x 915 CSS px at 2.625 (Chrome on Android, a Pixel 7's viewport); WIDTH, HEIGHT,
// DPR override. CPU (default 4) throttles the page's script. LOCK=0 skips the timing lock and the GPU timing. ONLY=A or
// ONLY=B runs one of the two loads (B is best run with nothing else of yours on the GPU, such as a simulator).
// Per island, two loads, each in a fresh browser:
//   A (the governor free, CPU throttled, ?diag=1): does it come up; ms and bytes to the page saying it is up; the
//     console's errors; info() (backend, tier, drawing buffer); GPU memory by allocation (audit-spy.mjs); the diag
//     line's text; a screenshot (phone-<island>.jpg); a touch drag on the island (the heading's change against the
//     drift's over the same time); a tap on Enter, then the room (ms to the room's address, room-<island>.jpg).
//     SWIPE=1 adds, on the first island, a swipe right to left on the words: the next island chosen and up.
//   B (?tier=0, then ?tier=3, the governor's floor before the still; CPU not throttled; under the timing lock; Chrome
//     with WebGPU timestamps): the GPU's busy time a frame at the start view over 3 s, median and p95, and GPU memory.
// Writes phone.json and prints one line per island.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { launch, sleep, capture } from './cdp.mjs';
import { SPY } from './audit-spy.mjs';

const [url, outDir, ...names] = process.argv.slice(2);
if (!url || !outDir) {
  console.error('usage: node tools/page-checks/phone.mjs <islands page url> <outDir> [island ...]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const ISLANDS = names.length ? names : ['abisko', 'australia', 'sand-to-sea', 'high-places', 'holy-cities', 'wyoming'];
const QUERY = { abisko: 'cut=shore100', 'sand-to-sea': 'extent=cb&plants=kit' };
const W = Number(process.env.WIDTH ?? 412), H = Number(process.env.HEIGHT ?? 915), DPR = Number(process.env.DPR ?? 2.625);
const CPU = Number(process.env.CPU ?? 4);
const LOCK = process.env.LOCK !== '0';
const ONLY = process.env.ONLY ?? '';
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
const LOCKSH = '~/Documents/ChatGPT/Personal Website/tools/page-checks/timing-lock.sh';
const OWNER = 'ship-phones';
const r = (x, d = 1) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const q = (a, p) => { const s = [...a].filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const headless = () => { try { return Number(execFileSync('sh', ['-c', "pgrep -f 'Chrome.*--headless' | wc -l"]).toString().trim()); } catch { return null; } };

async function open({ cpu, timestamps }) {
  const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'phone-', args: timestamps ? ['--enable-webgpu-developer-features'] : [] });
  const page = chrome.page;
  const st = { problems: [], bytes: 0, requests: 0 };
  page.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') st.problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
    else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
      const t = (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240);
      if (!/favicon/.test(t)) st.problems.push(`console.${d.params.type}: ` + t);
    } else if (d.method === 'Network.loadingFinished') { st.bytes += d.params.encodedDataLength || 0; st.requests++; }
  });
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Network.enable');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY });
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: true, screenWidth: W, screenHeight: H });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await page.send('Emulation.setUserAgentOverride', { userAgent: UA, platform: 'Linux armv8l' });
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  return { chrome, page, st, ev: (x) => page.ev(x) };
}

const touch = (page, type, pts) => page.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 })) });
async function drag(page, x0, y0, x1, y1, ms = 400, steps = 16) {
  await touch(page, 'touchStart', [[x0, y0]]);
  for (let i = 1; i <= steps; i++) { await sleep(ms / steps); await touch(page, 'touchMove', [[x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps]]); }
  await touch(page, 'touchEnd', []);
}
async function tap(page, x, y) { await touch(page, 'touchStart', [[x, y]]); await sleep(60); await touch(page, 'touchEnd', []); }

/** Wait until the page says the island chosen is up (or failed), polling; returns ms from t0 or null. */
async function waitUp(ev, t0, limit = 90000) {
  while (Date.now() - t0 < limit) {
    const s = await ev(`(() => { const s = window.__islandsPage?.state(); return s ? { up: s.up && s.mounted && s.awake === s.wanted, failed: s.failed, wanted: s.wanted } : null; })()`);
    if (s?.up) return { ms: Date.now() - t0, failed: false };
    if (s?.failed) return { ms: Date.now() - t0, failed: true };
    await sleep(100);
  }
  return null;
}

const out = [];
for (const [k, island] of ISLANDS.entries()) {
  const addr = `${url}?${[`island=${island}`, QUERY[island], 'diag=1'].filter(Boolean).join('&')}`;
  const R = { island, addr };
  // ---- A: function, the governor free
  if (ONLY !== 'B') {
    const { chrome, page, st, ev } = await open({ cpu: CPU, timestamps: false });
    try {
      const t0 = Date.now();
      await page.send('Page.navigate', { url: addr });
      const up = await waitUp(ev, t0);
      R.up = up; R.bytesToUpMB = r(st.bytes / 1e6, 2); R.requestsToUp = st.requests;
      await sleep(12000); // the governor's windows: what tier it settles on under the throttled CPU
      R.info = await ev(`(() => { const i = __island?.info(); return i && { backend: i.backend, tier: i.tier, canvas: i.canvas, css: i.css, pixelRatio: i.pixelRatio, antialias: i.antialias, postAA: i.postAA, rateLock: i.rateLock, stride: i.stride, shadowMap: i.shadowMap }; })()`);
      R.gpuMemFree = await ev('__spy.memory()');
      R.heapMB = r(((await page.send('Runtime.getHeapUsage')).usedSize ?? 0) / 2 ** 20, 0);
      R.diag = await ev(`document.querySelector('pre[aria-hidden]')?.textContent ?? null`);
      R.layout = await ev(`(() => { const box = (s) => { const e = [...document.querySelectorAll(s)].find((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed'); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
        return { scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, enter: box('[data-enter]'), strip: box('[data-strip]'), words: box('[data-words]'), band: __islandsPage.state().band, moved: __islandsPage.state().moved }; })()`);
      writeFileSync(join(outDir, `phone-${island}.jpg`), Buffer.from(await capture(page, { quality: 80, scale: 1, width: W, height: H, dpr: DPR }), 'base64'));
      // a touch drag on the island, above the words: the heading's change, against the drift's over the same time
      const yIsl = Math.round((R.layout?.band ?? 0) + (H - (R.layout?.band ?? 0)) * 0.35);
      const head = () => ev('__island.pose()?.heading ?? null');
      const h0 = await head(); await sleep(450); const h1 = await head();
      await drag(page, W * 0.7, yIsl, W * 0.25, yIsl);
      const h2 = await head();
      R.drag = { at: [Math.round(W * 0.7), yIsl], driftDeg: r(h1 - h0, 2), dragDeg: r(h2 - h1, 2) };
      // a swipe on the words (once): the next island chosen and up
      if (k === 0 && process.env.SWIPE === '1' && R.layout?.strip) {
        const [sx, sy, sw, sh] = R.layout.strip;
        const before = await ev('__islandsPage.state().wanted');
        await drag(page, sx + sw * 0.8, sy + sh / 2, sx + sw * 0.2, sy + sh / 2, 250, 8);
        await sleep(300);
        const after = await ev('__islandsPage.state().wanted');
        const t1 = Date.now();
        const up2 = after !== before ? await waitUp(ev, t1, 60000) : null;
        R.swipe = { before, after, upMs: up2?.ms ?? null, failed: up2?.failed ?? null, gpuMem: await ev('__spy.memory().total') };
        writeFileSync(join(outDir, `swipe-${after}.jpg`), Buffer.from(await capture(page, { quality: 80, scale: 1, width: W, height: H, dpr: DPR }), 'base64'));
        await drag(page, sx + sw * 0.2, sy + sh / 2, sx + sw * 0.8, sy + sh / 2, 250, 8); // and back
        await sleep(300);
        await waitUp(ev, Date.now(), 60000);
        await sleep(1500);
      }
      // Enter: a tap on the visible Enter control, then the room
      const enter = await ev(`(() => { const e = [...document.querySelectorAll('[data-enter]')].find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, text: e.textContent.trim().slice(0, 40), href: e.getAttribute('href') }; })()`);
      R.enter = { control: enter };
      if (enter) {
        const nProblems = st.problems.length;
        const t1 = Date.now();
        await tap(page, enter.x, enter.y);
        let path = null;
        while (Date.now() - t1 < 30000) {
          const p = await ev('location.pathname');
          if (typeof p === 'string' && p.startsWith('/photography/')) { path = p; break; }
          await sleep(100);
        }
        R.enter.roomMs = path ? Date.now() - t1 : null;
        R.enter.room = path;
        if (path) {
          await sleep(3000);
          writeFileSync(join(outDir, `room-${island}.jpg`), Buffer.from(await capture(page, { quality: 75, scale: 1, width: W, height: H, dpr: DPR }), 'base64'));
          R.enter.roomScrollW = await ev('document.documentElement.scrollWidth');
        }
        R.enter.problems = st.problems.slice(nProblems);
      }
      R.problems = st.problems;
    } finally { await chrome.close(); }
  }
  // ---- B: the GPU's time a frame at the phone's pixels (this Mac's GPU), tier 0 held, under the lock
  if (LOCK && ONLY !== 'A') {
    try { execFileSync(LOCKSH, ['acquire', OWNER, '900'], { stdio: 'ignore' }); } catch { R.gpu = { skipped: 'lock not acquired' }; }
    if (!R.gpu) {
      R.gpu = {};
      try {
        // tier 0 (full quality) and tier 3 (the governor's floor before the still): each in a fresh browser
        for (const tier of [0, 3]) {
          const { chrome, page, ev } = await open({ cpu: 1, timestamps: true });
          try {
            const t0 = Date.now();
            await page.send('Page.navigate', { url: `${addr.replace('diag=1', `tier=${tier}`)}` });
            await waitUp(ev, t0);
            await sleep(5000);
            await ev('__spy.start()');
            await sleep(3000);
            await ev('__spy.stop()');
            const got = await ev('__spy.take().then((t) => ({ busy: t.frames.filter((f) => f.gpu && f.gpu.n).map((f) => f.gpu.busy), script: t.frames.map((f) => f.script), n: t.frames.length }))');
            R.gpu[`t${tier}`] = { busyMed: r(q(got.busy ?? [], 0.5), 2), busyP95: r(q(got.busy ?? [], 0.95), 2), scriptMed: r(q(got.script ?? [], 0.5), 2), frames: got.n, headless: headless(),
              canvas: await ev('__island.info()?.canvas'), memMB: (await ev('__spy.memory()'))?.total };
          } finally { await chrome.close(); }
        }
      } finally { try { execFileSync(LOCKSH, ['release', OWNER], { stdio: 'ignore' }); } catch {} }
    }
  }
  out.push(R);
  const m = R.gpuMemFree?.total, g0 = R.gpu?.t0, g3 = R.gpu?.t3;
  console.log(`${island}: up ${R.up ? (R.up.failed ? 'FAILED' : r(R.up.ms / 1000)) : 'never'} s, ${R.bytesToUpMB} MB to up, ${R.info?.backend} tier ${R.info?.tier} buf ${R.info?.canvas?.join('x')}, GPU mem ${m} MB; Mac-GPU at phone px: tier 0 ${g0?.busyMed} ms (p95 ${g0?.busyP95}, ${g0?.memMB} MB), tier 3 ${g3?.busyMed} ms (p95 ${g3?.busyP95}), headless ${g0?.headless}; drag ${R.drag?.dragDeg} deg (drift ${R.drag?.driftDeg}); enter ${R.enter?.room ?? 'no room'} ${R.enter?.roomMs ?? ''} ms; problems ${R.problems?.length}`);
  writeFileSync(join(outDir, 'phone.json'), JSON.stringify(out, null, 1));
}
