// The Wyoming room's move from its film (lab/_wyoming-room-film.ts) against the live move, headless at device pixels
// (wyfilm, October 16, 2026). Built on cdp.mjs.
//
//   node tools/page-checks/wyfilm.mjs match <outDir> [--base http://127.0.0.1:4832] [--live]
//   node tools/page-checks/wyfilm.mjs pace <outDir> [--base] [--live] [--passes 3] [--tag loaded]
//   node tools/page-checks/wyfilm.mjs warm <outDir> [--base] [--from islands|holy-cities] [--net 20] [--scroll 1000] [--nowarm]
//
// match: the room at the window (WIDTH, HEIGHT, DPR; default 2000 x 1200 at 2) with ?tier=0, its film here, one wheel
// down: the film plays (or, --live, the live move: ?wyfilm=0). At its end, the page let go on the first piece: a
// screenshot (the strips, the rail and the bar), then the film's last frame shown over them as it stood at the end
// (Film.cut; --live: the live move's last frame, __room.peek(true)), a second. The pop: the mean absolute difference of
// the two (grey, 320 px wide, the middle 80%: trip-match.mjs's measure) and at device px, and their detail (the mean
// absolute Laplacian at device px, middle 80%: last frame over the strips). Saves end-page.jpg, end-film.jpg, crops
// at 1:1 and match.json.
// pace: the move timed, `passes` times (a warm pass first, the page reloaded each time): the scene's own frames (the
// film: each frame the video presented, requestVideoFrameCallback's presentation times, and the frames it dropped;
// live: the room's own draw intervals, __room.moveDt) and the presented frames (ImageTransportSurfaceOverlayMac::Present
// in a trace of the move, as trace.mjs counts them): median fps and p95 ms of each, the load average and the headless
// Chromes beside each pass. Saves pace-<tag>.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sharp = createRequire(join(ROOT, 'site', 'package.json'))('sharp');
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const flag = (name) => argv.includes(`--${name}`);
const [mode, outDir] = argv;
const base = opt('base', 'http://127.0.0.1:4832').replace(/\/$/, '');
const LIVE = flag('live');
const W = Number(process.env.WIDTH || 2000), H = Number(process.env.HEIGHT || 1200), DPR = Number(process.env.DPR || 2);
// (match: the river's time held at 0, as it stands at the hand-over, so the page does not change between the two shots)
const EXTRA = opt('extra', mode === 'match' ? '&riverT=0' : '');
// warm (wyfilm2): the way into Wyoming (Enter's descent from the islands page, or the trip's click from Holy Cities) with
// the network at --net Mb/s (20 ms; set once the first page is up, before the door: the first page's own load is not
// throttled, as trip.mjs), and a wheel down
// --scroll ms after the room's first paint: the film's request in the room (from the HTTP cache or the wire, its
// bytes), its ready time against the room's first paint (__wyFilm.info().readyAt), and whether the wheel got the film
// (Film.info().played) or the live move. --nowarm: the door with ?wywarm=0 (the film not asked for at the door: before).
// Saves warm-<from>-<warm|nowarm>.json.
if (!mode || !outDir) { console.error('usage: wyfilm.mjs match|pace|warm <outDir> [--base] [--live] (see the head)'); process.exit(2); }
mkdirSync(outDir, { recursive: true });
const URL_ = `${base}/photography/wyoming/?tier=0${LIVE ? '&wyfilm=0' : ''}${EXTRA}`;

const ev = async (page, expression) => {
  const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${expression.slice(0, 60)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value;
};
const until = async (page, expression, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(page, expression)) return true; await sleep(100); } return false; };
const wheel = (page) => page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: W / 2, y: H / 2, deltaX: 0, deltaY: 120 });
const load = () => { try { return Number(execSync('sysctl -n vm.loadavg').toString().replace(/[{}]/g, '').trim().split(/\s+/)[0]); } catch { return null; } };
const chromes = () => { try { return Number(execSync("pgrep -f 'Chrome.*--headless' | wc -l").toString().trim()); } catch { return null; } };
const shot = async (page) => Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
const READY = LIVE ? `window.__room?.state === 'cover'` : `window.__room?.state === 'cover' && window.__wyFilm?.ready?.()`;

async function open(page) {
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: W < 720 });
  await page.send('Page.navigate', { url: URL_ });
  if (!(await until(page, READY, 90000))) throw new Error(`the room${LIVE ? '' : ' and its film'} never came ready: ${await ev(page, 'JSON.stringify(window.__room?.filmInfo?.() ?? null)')}`);
  await sleep(1500); // (the strips made under the photograph settle; the room's own more() runs on)
}

const GW = 320, GH = Math.round((GW * H) / W);
const grey = async (png, w, h) => (w ? sharp(png).resize(w, h, { fit: 'fill' }) : sharp(png)).greyscale().raw().toBuffer({ resolveWithObject: true });
function madMid(a, b, w, h) { let s = 0, n = 0; for (let y = Math.round(h * 0.1); y < h * 0.9; y++) for (let x = Math.round(w * 0.1); x < w * 0.9; x++) { s += Math.abs(a[y * w + x] - b[y * w + x]); n++; } return s / n; }
function detail({ data, info }) { const w = info.width, h = info.height; let s = 0, n = 0; for (let y = Math.round(h * 0.1); y < h * 0.9; y++) for (let x = Math.round(w * 0.1); x < w * 0.9; x++) { const i = y * w + x; s += Math.abs(4 * data[i] - data[i - 1] - data[i + 1] - data[i - w] - data[i + w]); n++; } return s / n; }

if (mode === 'match') {
  const { page, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'wyfilm-match-' });
  try {
    await open(page);
    const info = await ev(page, 'JSON.stringify(window.__room.filmInfo())');
    await wheel(page);
    if (!(await until(page, `window.__room.state === 'end'`, 15000))) throw new Error('the move never ended');
    await sleep(LIVE ? 50 : 350); // (the film's own fade, if it was running, is over; the river's flow eases in from 0)
    const page1 = await shot(page);
    if (LIVE) await ev(page, '__room.peek(true)');
    else await ev(page, `(async () => { const f = window.__wyFilm; await f.cut(null); await new Promise((r) => setTimeout(r, 400)); return 1; })()`);
    await sleep(300);
    const film1 = await shot(page);
    const [a, b] = [await grey(page1, GW, GH), await grey(film1, GW, GH)];
    const [A, B] = [await grey(page1), await grey(film1)];
    const res = { window: [W, H, DPR], live: LIVE, film: info && JSON.parse(info), pop320: +madMid(a.data, b.data, GW, GH).toFixed(2), popFull: +madMid(A.data, B.data, A.info.width, A.info.height).toFixed(2), detailLastOverStrips: +(detail(B) / detail(A)).toFixed(3), log: await ev(page, 'JSON.stringify(__room.log.slice(-8))') };
    const tag = LIVE ? 'live' : 'film';
    await sharp(page1).resize(1000).jpeg({ quality: 85 }).toFile(join(outDir, `end-page-${tag}.jpg`));
    await sharp(film1).resize(1000).jpeg({ quality: 85 }).toFile(join(outDir, `end-${tag}.jpg`));
    const m = await sharp(page1).metadata();
    writeFileSync(join(outDir, `match-${tag}-${W}x${H}.json`), JSON.stringify(res, null, 1));
    const cw = Math.min(900, Math.round(m.width * 0.45)), ch = Math.min(560, Math.round(m.height * 0.45));
    const cx = Math.min(Math.round(m.width * 0.55), m.width - cw), cy = Math.min(Math.round(m.height * 0.45), m.height - ch);
    await sharp(page1).extract({ left: cx, top: cy, width: cw, height: ch }).jpeg({ quality: 92 }).toFile(join(outDir, `crop-page-${tag}.jpg`));
    await sharp(film1).extract({ left: cx, top: cy, width: cw, height: ch }).jpeg({ quality: 92 }).toFile(join(outDir, `crop-${tag}.jpg`));
    console.log(JSON.stringify(res));
  } finally { await close(); }
}

if (mode === 'pace') {
  const passes = Number(opt('passes', 3)), tag = opt('tag', 'run');
  const runs = [];
  const { page, browser, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'wyfilm-pace-' });
  const q = (xs, p) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))] : null; };
  const sum = (dts) => ({ fps: dts.length ? +(1000 / q(dts, 0.5)).toFixed(1) : null, p95: dts.length ? +q(dts, 0.95).toFixed(1) : null, n: dts.length });
  try {
    for (let pass = 0; pass <= passes; pass++) {
      await open(page);
      // the film's own presented frames, from the page (requestVideoFrameCallback)
      if (!LIVE) await ev(page, `(() => { const v = document.querySelector('#wy-film video'); window.__vf = []; const f = (now, md) => { window.__vf.push([md.presentationTime, md.expectedDisplayTime, md.presentedFrames, md.mediaTime]); v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); return 1; })()`);
      const events = [];
      const onData = (d) => { if (d.method === 'Tracing.dataCollected') events.push(...d.params.value); };
      browser.on(onData);
      const done = new Promise((r) => browser.on((d) => d.method === 'Tracing.tracingComplete' && r()));
      await browser.send('Tracing.start', { traceConfig: { includedCategories: ['toplevel', 'gpu', 'viz', 'devtools.timeline'], excludedCategories: ['*'] }, transferMode: 'ReportEvents' });
      const la = load(), ch = chromes();
      const mark = await ev(page, `(() => { console.timeStamp('wyfilm-mark'); return performance.now(); })()`);
      const t0 = await ev(page, 'performance.now()');
      await wheel(page);
      await until(page, `window.__room.state === 'end'`, 15000);
      const t1 = await ev(page, 'performance.now()');
      await sleep(200);
      await browser.send('Tracing.end');
      await done;
      // the move's span: from its first frame to its end, on the trace's clock (the film: its first and last presented
      // frames; live: the room's 'begins' and 'done' notes); presents in it
      let scene = [], span = null, dropped = null;
      if (LIVE) {
        const dt = await ev(page, 'JSON.stringify(__room.moveDt)');
        const all = JSON.parse(dt); const k = all.lastIndexOf(-1); scene = all.slice(k + 2).filter((x) => x > 0);
        const log = JSON.parse(await ev(page, 'JSON.stringify(__room.log)'));
        const b = log.filter((x) => /down: begins/.test(x.what)).pop(), e = log.filter((x) => /down: done/.test(x.what)).pop();
        if (b && e) span = [b.t, e.t];
      } else {
        const vf = JSON.parse(await ev(page, 'JSON.stringify(window.__vf)'));
        const pres = vf.map((x) => x[1]);
        scene = pres.slice(1).map((x, i) => x - pres[i]).filter((x) => x > 0);
        const pf = vf.map((x) => x[2]);
        dropped = vf.length ? (pf[pf.length - 1] - pf[0] + 1) - vf.length : null;
        const q2 = JSON.parse(await ev(page, `JSON.stringify((() => { const v = document.querySelector('#wy-film video'); const qq = v.getVideoPlaybackQuality(); return [qq.totalVideoFrames, qq.droppedVideoFrames]; })())`));
        dropped = { callbacksMissed: dropped, total: q2[0], dropped: q2[1] };
        if (vf.length) span = [vf[0][0], vf[vf.length - 1][1]];
      }
      browser.off?.(onData);
      // presents on the trace clock (microseconds, monotonic): map the page's span (ms since its time origin) by the
      // trace's own navigationStart-free anchor: the presents within the move's length, ending at its last present
      // the page's clock on the trace's: the mark's TimeStamp event (ts, microseconds) against performance.now() at it
      const M = events.find((e) => e.name === 'TimeStamp' && e.args?.data?.message === 'wyfilm-mark');
      const off = M ? M.ts / 1000 - mark : null;
      const P = events.filter((e) => e.name === 'ImageTransportSurfaceOverlayMac::Present').map((e) => e.ts / 1000).sort((a, b) => a - b);
      const pres = span && off !== null ? P.filter((t) => t >= span[0] + off && t <= span[1] + off) : [];
      const pd = pres.slice(1).map((x, i) => x - pres[i]);
      const run = { pass, warm: pass === 0, load: la, chromes: ch, wallMs: Math.round(t1 - t0), scene: sum(scene), presented: sum(pd), dropped, spanMs: span ? Math.round(span[1] - span[0]) : null };
      if (pass > 0) runs.push(run);
      console.log(JSON.stringify(run));
    }
  } finally { await close(); }
  const med = (k, f) => { const xs = runs.map((r) => r[k][f]).filter((x) => x !== null); return q(xs, 0.5); };
  const out = { tag, live: LIVE, window: [W, H, DPR], runs, median: { sceneFps: med('scene', 'fps'), sceneP95: med('scene', 'p95'), presentedFps: med('presented', 'fps'), presentedP95: med('presented', 'p95') } };
  writeFileSync(join(outDir, `pace-${tag}-${LIVE ? 'live' : 'film'}.json`), JSON.stringify(out, null, 1));
  console.log('MEDIAN', JSON.stringify(out.median));
}

if (mode === 'frames') {
  // the film's frames as the room shows them (Film.at: still, the window's part) against the frames they were made
  // from (the recorder's JPEGs, --src <dir>, the window's part at 1:1): detail (film over source), mean difference,
  // and a sheet of 1:1 crops (source above, film below) at each progress
  const src = opt('src', ''), ps = opt('ps', '0,40,80,100,110,120').split(',').map(Number);
  const { page, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'wyfilm-frames-' });
  const rows = [], tiles = [];
  try {
    await open(page);
    const info = JSON.parse(await ev(page, 'JSON.stringify(window.__room.filmInfo())'));
    await ev(page, `(() => { const s = document.createElement('style'); s.textContent = 'body * { visibility: hidden !important; } #wy-film, #wy-film * { visibility: visible !important; }'; document.head.appendChild(s); return 1; })()`);
    for (const i of ps) {
      await ev(page, `window.__wyFilm.at(${i} + 12)`);
      await sleep(300);
      const film = await shot(page);
      const c = info.crop0 && JSON.parse(await ev(page, 'JSON.stringify(window.__wyFilmWhy)'));
      void c;
      // the source frame's part: the reference window's (his window: the frame's middle)
      const m = await sharp(join(src, `f${String(i).padStart(4, '0')}.jpg`)).metadata();
      const top = Math.round((m.height - H * DPR) / 2), left = Math.round((m.width - W * DPR) / 2);
      const s0 = await sharp(join(src, `f${String(i).padStart(4, '0')}.jpg`)).extract({ left, top, width: W * DPR, height: H * DPR }).png().toBuffer();
      const A = await grey(s0), B = await grey(film);
      const a = await grey(s0, GW, GH), b = await grey(film, GW, GH);
      rows.push({ i, detail: +(detail(B) / detail(A)).toFixed(3), mad320: +madMid(a.data, b.data, GW, GH).toFixed(2), madFull: +madMid(A.data, B.data, A.info.width, A.info.height).toFixed(2) });
      const cx = Math.round(W * DPR * 0.5), cy = Math.round(H * DPR * 0.4);
      tiles.push(await sharp(s0).extract({ left: cx, top: cy, width: 600, height: 400 }).png().toBuffer(), await sharp(film).extract({ left: cx, top: cy, width: 600, height: 400 }).png().toBuffer());
    }
  } finally { await close(); }
  const n = rows.length;
  const comp = [];
  for (let k = 0; k < n; k++) { comp.push({ input: tiles[2 * k], left: k * 604, top: 0 }, { input: tiles[2 * k + 1], left: k * 604, top: 404 }); }
  await sharp({ create: { width: n * 604, height: 808, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 88 }).toFile(join(outDir, `frames-${W}x${H}.jpg`));
  writeFileSync(join(outDir, `frames-${W}x${H}.json`), JSON.stringify(rows, null, 1));
  console.log(JSON.stringify(rows));
}

if (mode === 'warm') {
  const from = opt('from', 'islands'), net = Number(opt('net', 20)), scrollMs = Number(opt('scroll', 1000)), noWarm = flag('nowarm');
  const { page, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'wyfilm-warm-' });
  const reqs = new Map();
  page.on((d) => {
    const p = d.params || {};
    if (d.method === 'Network.requestWillBeSent' && /\/_islands\/wyoming\/film\//.test(p.request?.url || '')) reqs.set(p.requestId, { url: p.request.url.split('/').pop(), type: p.type, t: p.timestamp, doc: p.documentURL?.split('/').slice(3, 6).join('/') });
    const r = reqs.get(p.requestId);
    if (!r) return;
    if (d.method === 'Network.requestServedFromCache') r.cache = true;
    if (d.method === 'Network.responseReceived') { r.status = p.response.status; r.disk = p.response.fromDiskCache; r.prefetchCache = p.response.fromPrefetchCache; }
    if (d.method === 'Network.loadingFinished') { r.bytes = p.encodedDataLength; r.secs = +(p.timestamp - r.t).toFixed(2); }
    if (d.method === 'Network.loadingFailed') { r.failed = p.errorText; r.secs = +(p.timestamp - r.t).toFixed(2); }
  });
  try {
    await page.send('Runtime.enable');
    await page.send('Page.enable');
    await page.send('Network.enable');
    await page.send('Network.setCacheDisabled', { cacheDisabled: false });
    await page.send('Network.clearBrowserCache');
    await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: W < 720 });
    const throttle = () => page.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: (net * 1e6) / 8, uploadThroughput: (10 * 1e6) / 8 });
    const tq = noWarm ? 'wywarm=0' : '';
    const t0 = Date.now();
    if (from === 'islands') {
      await page.send('Page.navigate', { url: `${base}/lab/islands/?island=wyoming${tq ? '&' + tq : ''}` });
      if (!(await until(page, `(() => { try { const s = __islandsPage.state(); return s && s.up && s.mounted && s.descent && s.awake === s.wanted; } catch { return false; } })()`, 120000))) throw new Error('the islands page never came up on Wyoming');
      await sleep(1500);
      await throttle();
      const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r', unmodifiedText: '\r' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    } else {
      await page.send('Page.navigate', { url: `${base}/photography/${from}/${tq ? '?' + tq : ''}` });
      await sleep(2500); // (the stills asked for at idle)
      await throttle();
      await ev(page, `(() => { const a = [...document.querySelectorAll('a[href]')].find((x) => /\\/photography\\/wyoming\\/?$/.test(new URL(x.href).pathname)); a.click(); return a.href; })()`);
    }
    const tDoor = Date.now();
    if (!(await until(page, `location.pathname.startsWith('/photography/wyoming') && performance.getEntriesByType('paint').length > 0`, 60000))) throw new Error('the room never painted');
    const fp = await ev(page, `performance.getEntriesByType('paint')[0].startTime`);
    const now = await ev(page, 'performance.now()');
    await sleep(Math.max(0, scrollMs - (now - fp)));
    const wheelAt = await ev(page, 'performance.now()');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: W / 2, y: H / 2, deltaX: 0, deltaY: 120 });
    await until(page, `window.__room?.state === 'end' || (window.__wyFilm?.info?.().played ?? 0) > 0`, 30000);
    await sleep(1500);
    const info = await ev(page, `JSON.stringify(window.__wyFilm?.info?.() ?? null)`);
    const log = await ev(page, `JSON.stringify((window.__room?.log ?? []).filter((l) => /move|film|scroll/.test(l.what)).slice(0, 8))`);
    const fi = info ? JSON.parse(info) : null;
    const res = { from, warm: !noWarm, net, window: [W, H, DPR], doorToPaintS: +((Date.now() - tDoor) / 1000).toFixed(1), firstPaint: Math.round(fp), wheelAfterPaint: Math.round(wheelAt - fp),
      readyAfterPaint: fi?.readyAt ? fi.readyAt - Math.round(fp) : null, played: fi?.played ?? null, film: fi && { film: fi.film, file: fi.file, mb: fi.mb, fetchMs: fi.fetchMs, decodeMs: fi.decodeMs },
      requests: [...reqs.values()], log: JSON.parse(log), load: load(), chromes: chromes(), secs: Math.round((Date.now() - t0) / 1000) };
    writeFileSync(join(outDir, `warm-${from}-${noWarm ? 'nowarm' : 'warm'}.json`), JSON.stringify(res, null, 1));
    console.log(JSON.stringify(res));
  } finally { await close(); }
}
