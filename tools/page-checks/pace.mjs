// pace.mjs (round nine, pace, October 16, 2026): how fast one live scene plays, from one performance trace per pass.
// Made for Jack's question after the Wyoming room's first-scroll move played choppily with our builds
// loading his Mac (docs/ideation/2026-10-16-wyoming-prerecord.verbatim.md): which of the rooms' live scenes fall to
// that rate under load, and which hold. It is also the film-against-live method (wyfilm): run it on the film and on
// the live move with the same arguments.
//
//   node tools/page-checks/pace.mjs <url> <span> <canvas selector> <out folder> [options]
//   node tools/page-checks/pace.mjs load <islands url>        hold the islands page live as GPU load (until killed)
//
// <span>    A:B          scroll from page y A to B (CSS px) at --speed, one steady mouse-wheel gesture
//                         (Input.synthesizeScrollGesture)
//           el:<sel>      the element's stretch: from its top meeting the window's foot to its foot leaving the top
//           clock:<ms>    a scene that plays on its own clock once triggered: wait for --ready, a --trigger px wheel
//                         gesture, then up to <ms> or until --until is true; between passes a wheel gesture back up
//                         (Wyoming's move: its way up plays the clock backwards and the photograph returns)
// <canvas selector>  the scene's canvas(es) (CSS; several are one scene: a frame is an animation frame in which any
//                    of them drew), or kind:webgl|webgl2|webgpu|bitmap for every canvas of that kind
// options   --runs 3  --speed 1200  --label <name>  --cond <loaded|quiet|...> (a label)  --wait 9000 (ms after load)
//           --settle 1500  --trigger 240  --ready "<js>"  --until "<js>"  --verify [--hold 3000 --skip 0]  --discover
// Wyoming's move (the round-nine yardstick; wait for the far bank's recording to be whole, or the move plays its live
// fallback):  pace.mjs "<base>/photography/wyoming/?tier=0" clock:6000 "#island canvas" <out> --wait 8000
//   --until "__room.state === 'end'" --ready "window.__room && __room.state === 'cover' && __room.log.some(l =>
//   l.what === 'ready') && (!__room.mv || (__room.mv.info().whole && !__room.mv.info().recording))"
// The nine other scenes' spans and selectors: docs/photography-run/islands/live-scenes-2026-10-16.md (the table).
//
// THE TWO NUMBERS, each pass, from its trace (median fps = 1000 / the median interval; p95 = the 95th percentile
// interval, ms):
//   1. the scene's own frames: the intervals between the animation frames in which the scene's canvas drew a new
//      picture. A hook put in the page before it loads wraps the canvas entry points (WebGL 1 and 2: draw*; WebGPU:
//      GPUCanvasContext.getCurrentTexture; bitmaprenderer: transferFromImageBitmap) and leaves one user-timing mark
//      per canvas per animation frame ("pace:<kind>:<id>:<document.timeline time>"), so each frame is a trace event
//      named for its canvas and its animation frame; the intervals are between those animation frames' times. The
//      browser's own commit events are counted beside them in the same window as the check that every mark became a
//      frame: WebGL 1 and 2 DrawingBuffer::prepareMailbox, WebGPU and bitmaprenderer
//      CanvasResource::PrepareTransferableResource (2D canvases make it too); they carry no canvas, so they match
//      only where the scene's canvases are the only ones of their kind drawing. --verify instead holds (or
//      plays the clock) under Page.startScreencast, each frame acked at once, and counts the frames in which the
//      scene's box changed against the marks: Abisko's cloud (WebGL 1) 180 against 180, Wyoming's move (WebGPU) 67 / 69.
//   2. presented frames: the intervals between ImageTransportSurfaceOverlayMac::Present on the GPU process's main
//      thread (as trace.mjs counts them): the page's own smoothness, the scroll.
// Both are taken between the scene's first and last frame in the pass. Beside them: renderer-main and GPU-main busy
// time (% of the window), animation-frame script and GPU-main time per scene frame, the longest events on both threads, the
// 1-minute load average and the number of headless Chromes.
// THE DRIVE: one warm pass through the span (lazy mounts, shader compiles), then --runs timed passes, each its own
// trace; the summary is the median of each number over the passes. Jack's window: 2000 x 1200 CSS at 2. Give the
// room ?tier=0 where it takes it. Under the timing lock for the quiet column (BUILDER-COMMON-r9, "Frame timing").
// Writes <out>/<label>-<cond>.json (every pass and the medians) and prints one line.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { gesture, launch, setViewport, sleep } from './cdp.mjs';

const argv = process.argv.slice(2);
const pos = [], opt = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { const k = argv[i].slice(2); const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) opt[k] = true; else { opt[k] = v; i++; } }
  else pos.push(argv[i]);
}
const W = 2000, H = 1200, DPR = 2;
const heads = () => { try { return Number(execSync("pgrep -f 'Chrome.*--headless' | wc -l", { encoding: 'utf8' }).trim()); } catch { return 0; } };
const load1 = () => Number(loadavg()[0].toFixed(2));

// ---- the GPU load: the islands page live, its first island awake, until killed
if (pos[0] === 'load') {
  const c = await launch({ width: W, height: H, dpr: DPR, prefix: 'pace-load-' });
  await setViewport(c.page, W, H, DPR);
  await c.page.send('Page.enable');
  await c.page.send('Page.navigate', { url: pos[1] });
  let s = null;
  for (let i = 0; i < 600; i++) { s = await c.page.ev('window.__islandsPage ? __islandsPage.state() : null'); if (s && s.up && s.mounted) break; await sleep(100); }
  const f = await c.page.ev('new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); })');
  console.log(`load: islands page live (awake ${s?.awake}, ${f} animation frames a second), chrome pid ${c.pid}`);
  const stop = async () => { await c.close(); process.exit(0); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
  for (;;) await sleep(60000);
}

const [url, span, sel, out] = pos;
if (!url || !span || !sel || !out) { console.error('usage: pace.mjs <url> <A:B | el:<sel> | clock:<ms>> <canvas selector> <out> [--runs 3 --speed 1200 --label x --cond y]'); process.exit(2); }
const RUNS = Number(opt.runs ?? 3), SPEED = Number(opt.speed ?? 1200), LABEL = opt.label ?? 'scene', COND = opt.cond ?? 'run';
const SETTLE = Number(opt.settle ?? 1500), TRIGGER = Number(opt.trigger ?? 240);
mkdirSync(out, { recursive: true });

// the hook: one user-timing mark per canvas per animation frame in which it drew
const HOOK = `(() => {
  if (window.__pace) return;
  const P = (window.__pace = { frames: {}, kind: {} });
  let nid = 0;
  const mark = (c, kind) => {
    if (!c) return;
    const id = c.__paceId || (c.__paceId = ++nid);
    const t = document.timeline.currentTime;
    if (c.__paceT === t) return;
    c.__paceT = t; P.kind[id] = kind;
    (P.frames[id] || (P.frames[id] = [])).push(t);
    performance.mark('pace:' + kind + ':' + id + ':' + t.toFixed(2));
  };
  for (const K of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) {
    if (!K) continue;
    const kind = K === self.WebGL2RenderingContext ? 'webgl2' : 'webgl';
    for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const o = K.prototype[m]; if (!o) continue;
      K.prototype[m] = function (...a) { mark(this.canvas, kind); return o.apply(this, a); };
    }
  }
  if (self.GPUCanvasContext) { const o = GPUCanvasContext.prototype.getCurrentTexture; GPUCanvasContext.prototype.getCurrentTexture = function (...a) { mark(this.canvas, 'webgpu'); return o.apply(this, a); }; }
  if (self.ImageBitmapRenderingContext) { const o = ImageBitmapRenderingContext.prototype.transferFromImageBitmap; ImageBitmapRenderingContext.prototype.transferFromImageBitmap = function (...a) { mark(this.canvas, 'bitmap'); return o.apply(this, a); }; }
  P.ids = (sel) => sel.startsWith('kind:') ? Object.keys(P.kind).filter((k) => P.kind[k] === sel.slice(5)).map(Number) : [...document.querySelectorAll(sel)].map((c) => c.__paceId).filter(Boolean);
  P.box = (sel) => { const c = sel.startsWith('kind:') ? null : document.querySelector(sel); if (!c) return { x: 0, y: 0, w: innerWidth, h: innerHeight }; const r = c.getBoundingClientRect(); const x = Math.max(0, r.left), y = Math.max(0, r.top); return { x, y, w: Math.min(innerWidth, r.right) - x, h: Math.min(innerHeight, r.bottom) - y }; };
})();`;

const NATIVE = { webgl: 'DrawingBuffer::prepareMailbox', webgl2: 'DrawingBuffer::prepareMailbox', webgpu: 'CanvasResource::PrepareTransferableResource', bitmap: 'CanvasResource::PrepareTransferableResource' };
const CATS = ['toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'gpu', 'rail', 'blink.user_timing', 'blink', 'webgpu'];
const WRAP = new Set(['RunTask', 'ThreadControllerImpl::RunTask', 'ThreadPool_RunTask', 'SimpleWatcher::OnHandleReady', 'Receive mojo message', 'Closure', 'TaskGraphRunner::RunTask', 'ProxyMain::BeginMainFrame', 'WebFrameWidgetImpl::BeginMainFrame', 'PageAnimator::serviceScriptedAnimations', 'FrameRequestCallbackCollection::ExecuteFrameCallbacks', 'WidgetBase::BeginMainFrame', 'ThreadController::Task', 'GPUTask', 'CommandBufferStub::OnAsyncFlush', 'CommandBufferService::PutChanged']);

const c = await launch({ width: W, height: H, dpr: DPR, prefix: 'pace-' });
const { page, browser } = c;
try {
  await setViewport(page, W, H, DPR);
  await page.send('Page.enable');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await page.send('Page.navigate', { url });
  await sleep(Number(opt.wait ?? 9000));
  const pageH = await page.ev('document.documentElement.scrollHeight');

  // the span
  let A = 0, B = 0, CLOCK = 0;
  if (span.startsWith('clock:')) CLOCK = Number(span.slice(6));
  else if (span.startsWith('el:')) {
    const r = await page.ev(`(() => { const e = document.querySelector(${JSON.stringify(span.slice(3))}); if (!e) return null; const b = e.getBoundingClientRect(); return [b.top + scrollY - innerHeight, b.bottom + scrollY]; })()`);
    if (!r) throw new Error(`no element ${span}`);
    [A, B] = r.map((v) => Math.round(Math.max(0, Math.min(pageH - H, v))));
  } else [A, B] = span.split(':').map(Number);

  const ready = async () => { if (!opt.ready) return; for (let i = 0; i < 600; i++) { if (await page.ev(`!!(${opt.ready})`)) return; await sleep(100); } throw new Error('never ready: ' + opt.ready); };
  const playClock = async () => {
    void gesture(page, TRIGGER, { speed: SPEED });
    const t0 = Date.now();
    await sleep(300);
    while (Date.now() - t0 < CLOCK) { if (opt.until && (await page.ev(`!!(${opt.until})`))) break; await sleep(100); }
    await sleep(300);
  };
  const rewind = async () => { await gesture(page, -TRIGGER * 2, { speed: SPEED }); await sleep(500); await ready(); await sleep(SETTLE); };
  const toStart = async () => { await page.ev(`scrollTo(0, ${A})`); await sleep(SETTLE); };

  // the warm pass
  if (CLOCK) { await ready(); await sleep(SETTLE); await playClock(); await rewind(); }
  else { await page.ev(`scrollTo(0, ${Math.max(0, A - H)})`); await sleep(SETTLE); await gesture(page, B - Math.max(0, A - H), { speed: SPEED }); await sleep(800); await toStart(); }

  const trace = async (drive, extra) => {
    const events = [];
    const onData = (d) => { if (d.method === 'Tracing.dataCollected') events.push(...d.params.value); };
    browser.on(onData);
    const done = new Promise((r) => browser.on((d) => d.method === 'Tracing.tracingComplete' && r()));
    await browser.send('Tracing.start', { traceConfig: { includedCategories: opt.discover ? ['*', 'disabled-by-default-devtools.timeline', 'disabled-by-default-gpu.service'] : CATS, excludedCategories: opt.discover ? [] : ['*'] }, transferMode: 'ReportEvents' });
    const t0 = Date.now();
    await drive();
    const wall = Date.now() - t0;
    await browser.send('Tracing.end'); await done;
    return { events, wall };
  };

  const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
  const fps = (iv) => (iv.length ? Number((1000 / pct(iv, 0.5)).toFixed(1)) : null);
  const p95 = (iv) => (iv.length ? Number(pct(iv, 0.95).toFixed(1)) : null);

  const analyse = (events, ids, kinds) => {
    const tname = new Map();
    for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') tname.set(`${e.pid}:${e.tid}`, e.args.name);
    const th = (e) => tname.get(`${e.pid}:${e.tid}`) ?? String(e.tid);
    const marks = events.filter((e) => e.ph !== 'M' && typeof e.name === 'string' && e.name.startsWith('pace:') && /user_timing/.test(e.cat));
    const seen = new Set(), uniq = [];
    for (const e of marks) { const k = e.name + '@' + e.ts; if (!seen.has(k)) { seen.add(k); uniq.push(e); } }
    const idOf = (e) => Number(e.name.split(':')[2]), kindOf = (e) => e.name.split(':')[1];
    // one frame per animation frame (its document.timeline time, in the mark's name), however many of the scene's
    // canvases drew in it; the trace time of its first mark bounds the window
    const byFrame = new Map();
    for (const e of uniq) if (ids.includes(idOf(e))) { const tl = Number(e.name.split(':')[3]); byFrame.set(tl, Math.min(byFrame.get(tl) ?? Infinity, e.ts)); }
    const tls = [...byFrame.keys()].sort((a, b) => a - b);
    if (tls.length < 3) return { frames: tls.length, note: 'the scene drew fewer than 3 frames in the pass' };
    const t0 = byFrame.get(tls[0]), t1 = byFrame.get(tls[tls.length - 1]), win = (t1 - t0) / 1000;
    const iv = tls.slice(1).map((t, i) => t - tls[i]);
    const frames = tls;
    const X = events.filter((e) => e.ph === 'X' && e.dur !== undefined && e.ts >= t0 && e.ts <= t1);
    const presE = X.filter((e) => e.name === 'ImageTransportSurfaceOverlayMac::Present');
    const presThreads = {}; for (const e of presE) presThreads[th(e)] = (presThreads[th(e)] ?? 0) + 1;
    const pres = presE.map((e) => e.ts).sort((a, b) => a - b);
    const piv = pres.slice(1).map((t, i) => (t - pres[i]) / 1000);
    // busy: the union of the thread's tasks (RunTask and ThreadControllerImpl::RunTask nest, so they are not summed)
    const spans = {};
    for (const e of X) if (e.name === 'ThreadControllerImpl::RunTask' || e.name === 'RunTask') { const n = th(e); if (/CrRendererMain|CrGpuMain|VizCompositorThread|^Compositor$/.test(n)) (spans[n] ??= []).push([e.ts, e.ts + e.dur]); }
    const busy = {};
    for (const [n, a] of Object.entries(spans)) { a.sort((x, y) => x[0] - y[0]); let tot = 0, cs = -1, ce = -1; for (const [s0, e0] of a) { if (s0 > ce) { if (ce > cs) tot += ce - cs; cs = s0; ce = e0; } else ce = Math.max(ce, e0); } if (ce > cs) tot += ce - cs; busy[n] = Math.round((tot / 1000 / win) * 100); }
    const raf = X.filter((e) => e.name === 'FireAnimationFrame' && th(e) === 'CrRendererMain').reduce((a, e) => a + e.dur / 1000, 0);
    const longest = (re) => { const o = [], seen = new Set(); for (const e of X.filter((e) => re.test(th(e)) && !WRAP.has(e.name)).sort((a, b) => b.dur - a.dur)) { if (seen.has(e.name)) continue; seen.add(e.name); o.push(`${e.name}${e.args?.data?.functionName ? ' ' + e.args.data.functionName : ''} ${(e.dur / 1000).toFixed(1)}`); if (o.length === 4) break; } return o; };
    const hist = (a) => ({ under8: a.filter((x) => x < 8).length, '8-25': a.filter((x) => x >= 8 && x < 25).length, '25-42': a.filter((x) => x >= 25 && x < 42).length, '42+': a.filter((x) => x >= 42).length });
    const native = {}, hooked = {};
    for (const k of new Set(kinds)) {
      native[k] = X.filter((e) => e.name === NATIVE[k]).length + events.filter((e) => e.ph === 'I' && e.name === NATIVE[k] && e.ts >= t0 && e.ts <= t1).length;
      hooked[k] = uniq.filter((e) => NATIVE[kindOf(e)] === NATIVE[k] && e.ts >= t0 && e.ts <= t1).length; // every canvas whose frames make the same native event
    }
    return {
      frames: frames.length, window_ms: Math.round(win),
      scene: { fps: fps(iv), p95: p95(iv), max: Number(Math.max(...iv).toFixed(1)), hist: hist(iv) },
      presented: { frames: pres.length, fps: fps(piv), p95: p95(piv), hist: hist(piv), threads: presThreads },
      busy_pct: busy, script_ms_per_frame: Number((raf / frames.length).toFixed(1)), gpu_main_ms_per_frame: Number((((busy.CrGpuMain ?? 0) / 100) * win / frames.length).toFixed(1)),
      longest_main: longest(/CrRendererMain/), longest_gpu: longest(/CrGpuMain/),
      native_commits: native, marks_all_canvases: hooked,
    };
  };

  // ---- --verify: screencast the scene and count the frames in which its box changed, against the marks
  if (opt.verify) {
    if (!CLOCK) { await page.ev(`scrollTo(0, ${Math.round((A + B) / 2)})`); await sleep(SETTLE); }
    else await ready();
    const box = await page.ev(`__pace.box(${JSON.stringify(sel)})`);
    const dir = join(out, `verify-${LABEL}`);
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    let n = 0, on = false;
    const stamps = [];
    page.on((d) => {
      if (d.method !== 'Page.screencastFrame') return;
      page.send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
      if (on) { stamps.push(d.params.metadata.timestamp * 1000); writeFileSync(join(dir, `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(d.params.data, 'base64')); }
    });
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 1000, maxHeight: 600, everyNthFrame: 1 });
    await sleep(800);
    const { events } = await trace(async () => {
      on = true; await page.ev("performance.mark('pace:verify:start')");
      if (CLOCK) await playClock(); else await sleep(Number(opt.hold ?? 3000));
      await page.ev("performance.mark('pace:verify:end')"); on = false;
    });
    await page.send('Page.stopScreencast');
    await sleep(300);
    const ids = await page.ev(`__pace.ids(${JSON.stringify(sel)})`);
    const vm = events.filter((e) => e.name?.startsWith('pace:verify:')).map((e) => e.ts).sort((a, b) => a - b);
    const sceneMarks = events.filter((e) => e.name?.startsWith('pace:') && ids.includes(Number(e.name.split(':')[2])) && e.ts >= vm[0] && e.ts <= vm[vm.length - 1]);
    const fr = new Set(); for (const e of sceneMarks) fr.add(e.name.split(':')[3]);
    const kinds = [...new Set(sceneMarks.map((e) => e.name.split(':')[1]))];
    const nat = Object.fromEntries(kinds.map((k) => [k, events.filter((e) => e.name === NATIVE[k] && e.ts >= vm[0] && e.ts <= vm[vm.length - 1]).length]));
    const pres = events.filter((e) => e.name === 'ImageTransportSurfaceOverlayMac::Present' && e.ts >= vm[0] && e.ts <= vm[vm.length - 1]).length;
    const s = 1000 / W; // screencast px per CSS px
    const py = `import sys,os\nfrom PIL import Image,ImageChops,ImageStat\nd,x,y,w,h=sys.argv[1],*map(float,sys.argv[2:6])\nfs=sorted(f for f in os.listdir(d) if f.endswith('.jpg'))\nprev=None;out=[]\nfor f in fs:\n  im=Image.open(os.path.join(d,f)).convert('L');im=im.crop((int(x),int(y),int(x+w),int(y+h)))\n  out.append('1' if prev is None or max(ImageStat.Stat(ImageChops.difference(im,prev)).mean)>0.0 else '0')\n  prev=im\nprint(''.join(out))`;
    writeFileSync(join(dir, 'diff.py'), py);
    const PY = process.env.PACE_PY ?? join(execSync('git rev-parse --path-format=absolute --git-common-dir', { encoding: 'utf8' }).trim(), '..', 'pipeline', '.venv', 'bin', 'python');
    const flags = execSync(`"${PY}" -I "${join(dir, 'diff.py')}" "${dir}" ${box.x * s} ${box.y * s} ${box.w * s} ${box.h * s}`, { encoding: 'utf8' }).trim();
    // the same stretch on both clocks (epoch ms): from the scene's first frame (+ --skip ms) to its last; a
    // screencast frame is stamped when it was swapped, a scene frame when its animation frame ran (a frame or two before)
    const origin = await page.ev('performance.timeOrigin');
    const sf = [...new Set(await page.ev(`[].concat(...__pace.ids(${JSON.stringify(sel)}).map((id) => __pace.frames[id] || []))`))].map((t) => t + origin).sort((a, b) => a - b);
    const SKIP = Number(opt.skip ?? 0), lo = stamps.length ? Math.max(stamps[0], (sf.find((t) => t >= stamps[0]) ?? stamps[0]) + SKIP) : 0, hi = sf.filter((t) => t <= stamps[stamps.length - 1]).pop() ?? 0;
    const inWin = stamps.map((t, i) => [t, flags[i]]).filter(([t]) => t > lo + 8 && t <= hi + 34);
    const sceneIn = sf.filter((t) => t > lo && t <= hi).length;
    const res = { label: LABEL, verify: true, window_ms: Math.round((vm[vm.length - 1] - vm[0]) / 1000), screencast_frames: stamps.length, box_changed: [...flags].filter((f) => f === '1').length, scene_mark_frames: fr.size, native_commits: nat, presents: pres, box,
      matched: { from_ms: Math.round(lo - stamps[0]), to_ms: Math.round(hi - stamps[0]), screencast_frames: inWin.length, box_changed: inWin.filter(([, f]) => f === '1').length, scene_frames: sceneIn } };
    for (const f of readdirSync(dir)) if (f.endsWith('.jpg') && Number(f.slice(0, 5)) % 30 !== 0) rmSync(join(dir, f)); // keep one frame in 30
    writeFileSync(join(out, `verify-${LABEL}.json`), JSON.stringify(res, null, 1));
    console.log(JSON.stringify(res));
    throw Object.assign(new Error('done'), { ok: true });
  }

  // ---- --discover: every category over one pass; which events name canvas frames
  if (opt.discover) {
    const { events } = await trace(CLOCK ? playClock : () => gesture(page, B - A, { speed: SPEED }));
    const cnt = new Map();
    for (const e of events) { if (e.ph === 'M' || !/canvas|drawingbuffer|webgpu|swapbuffer|imagebitmap|transferable|mailbox|dawn|present/i.test(e.name)) continue; const k = `${e.name} [${e.cat}] ${e.ph}`; cnt.set(k, (cnt.get(k) ?? 0) + 1); }
    const marks = new Map(); for (const e of events) if (e.name?.startsWith('pace:')) marks.set(e.name, (marks.get(e.name) ?? 0) + 1);
    console.log('marks', JSON.stringify([...marks]));
    console.log('canvases', JSON.stringify(await page.ev(`Object.entries(__pace.kind).map(([id,k]) => { const c = [...document.querySelectorAll('canvas')].find((c) => c.__paceId == id); return id + ':' + k + ':' + (c ? (c.className || c.parentElement?.className || '') : 'offscreen'); })`)));
    for (const [k, v] of [...cnt].sort((x, y) => y[1] - x[1]).slice(0, 40)) console.log(String(v).padStart(6), k);
    throw Object.assign(new Error('done'), { ok: true });
  }

  // ---- the timed passes
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const la = load1(), hc = heads();
    const { events, wall } = await trace(CLOCK ? playClock : () => gesture(page, B - A, { speed: SPEED }));
    const ids = await page.ev(`__pace.ids(${JSON.stringify(sel)})`);
    const kinds = await page.ev(`__pace.ids(${JSON.stringify(sel)}).map((id) => __pace.kind[id])`);
    const r = { pass: i + 1, load1: la, headless: hc, wall_ms: wall, canvases: ids, ...analyse(events, ids, kinds) };
    runs.push(r);
    console.error(`pass ${i + 1}: scene ${r.scene?.fps} fps p95 ${r.scene?.p95} | presented ${r.presented?.fps} fps p95 ${r.presented?.p95} | load ${la} chromes ${hc} | main ${r.busy_pct?.CrRendererMain}% gpu ${r.busy_pct?.CrGpuMain}% | ${r.note ?? ''}`);
    if (CLOCK) await rewind(); else await toStart();
  }
  const med = (f) => { const v = runs.map(f).filter((x) => x !== null && x !== undefined); return v.length ? pct(v, 0.5) : null; };
  const summary = {
    label: LABEL, cond: COND, url, span: CLOCK ? `clock ${CLOCK} ms` : `${A}->${B}`, selector: sel, speed: SPEED, date: new Date().toISOString(),
    scene_fps: med((r) => r.scene?.fps), scene_p95: med((r) => r.scene?.p95), presented_fps: med((r) => r.presented?.fps), presented_p95: med((r) => r.presented?.p95),
    load1: runs.map((r) => r.load1), headless: runs.map((r) => r.headless), runs,
  };
  writeFileSync(join(out, `${LABEL}-${COND}.json`), JSON.stringify(summary, null, 1));
  console.log(`${LABEL} ${COND}: scene ${summary.scene_fps} fps p95 ${summary.scene_p95} ms | presented ${summary.presented_fps} fps p95 ${summary.presented_p95} ms | load ${summary.load1.join('/')} chromes ${summary.headless.join('/')}`);
} catch (e) {
  if (!e.ok) { console.error(e); await c.close(); process.exit(1); }
}
await c.close();
process.exit(0);
