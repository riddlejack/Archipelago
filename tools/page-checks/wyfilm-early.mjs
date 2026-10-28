// The Wyoming room's arrival move as a visitor meets it (wyfilm3, October 28, 2026; Jack that day found the camera's dip toward the water still stuttering). wyfilm.mjs
// pace scrolls once the room is at 'cover' (the island mounted, the first strips laid); a visitor scrolls sooner, while
// the island mounts. This scrolls `--at` ms after the room's first paint (or --at cover), and with ARRIVE=1 comes in
// as he did: the islands page on Wyoming, Enter, the scroll during the arrival. A trace of the move: the presented
// frames (ImageTransportSurfaceOverlayMac::Present) over the film's playback, the film's own frames
// (requestVideoFrameCallback: `missed` counts frames the page never saw presented; `stalls`, its holds over 60 ms),
// the compositor's own new video frames (videoEvents: VideoFrameCompositor::SetCurrentFrame), the video's dropped
// frames, the wait from the scroll to the film's first frame, the renderer's long tasks and the GPU process's busiest
// work. The playback is counted from the frame after the last pause of over 0.3 s (the frame decoded at the load is
// shown hidden, and is not the move).
// A cold pass (a fresh profile) then warm ones.
//
//   [ARRIVE=1] node tools/page-checks/wyfilm-early.mjs <base> <W>x<H> [--at 1000|cover] [--passes 2] [--q 'wyfilm=0'] [--out file.json]
//   CATS=<trace categories> to trace more.
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { launch, sleep } from './cdp.mjs';
const argv = process.argv.slice(2);
const opt = (n, f) => { const i = argv.indexOf(`--${n}`); return i < 0 ? f : argv[i + 1]; };
const [base, size] = argv;
const [W, H] = size.split('x').map(Number);
const AT = opt('at', '1000'), PASSES = Number(opt('passes', 2)), Q = opt('q', ''), OUT = opt('out', '');
const until = async (ev, expr, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await ev(expr); if (v && !v.__error) return v; await sleep(50); } return null; };
const qt = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))] : null; };
const load = () => Number(execSync('sysctl -n vm.loadavg').toString().replace(/[{}]/g, '').trim().split(/\s+/)[0]);
const chromes = () => Number(execSync("pgrep -f 'Chrome.*--headless' | wc -l").toString().trim());
const LIVE = /wyfilm=0/.test(Q);
const results = [];
const { page, browser, close } = await launch({ width: W, height: H, dpr: 2, prefix: 'wyearly-' });
const ev = page.ev;
try {
  await page.send('Runtime.enable'); await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: false });
  for (let pass = 0; pass < PASSES; pass++) {
    const events = [];
    const onData = (d) => { if (d.method === 'Tracing.dataCollected') events.push(...d.params.value); };
    browser.on(onData);
    let doneRes; const done = new Promise((r) => { doneRes = r; });
    browser.on((d) => { if (d.method === 'Tracing.tracingComplete') doneRes(); });
    await browser.send('Tracing.start', { traceConfig: { includedCategories: (process.env.CATS || 'toplevel,gpu,viz,devtools.timeline,media,cc,__metadata').split(','), excludedCategories: ['*'] }, transferMode: 'ReportEvents' });
    const la = load(), ch = chromes();
    if (process.env.ARRIVE) {
      await page.send('Page.navigate', { url: `${base}/lab/islands/?island=wyoming${Q ? '&' + Q : ''}` });
      if (!(await until(page.ev, `(() => { try { const s = __islandsPage.state(); return s && s.up && s.mounted && s.descent && s.awake === s.wanted; } catch { return false; } })()`, 120000))) throw new Error('the islands page never came up on Wyoming');
      await sleep(1500);
      const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r', unmodifiedText: '\r' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    } else {
      await page.send('Page.navigate', { url: `about:blank` });
      await sleep(200);
      await page.send('Page.navigate', { url: `${base}/photography/wyoming/${Q ? '?' + Q : ''}` });
    }
    await until(page.ev, `location.pathname.startsWith('/photography/wyoming') && performance.getEntriesByType('paint').length > 0`, 60000);
    // the film's frames as the video presents them, from as soon as it exists
    await ev(`(() => { window.__vf = []; const hook = () => { const v = document.querySelector('#wy-film video'); if (!v) return setTimeout(hook, 20); const f = (now, md) => { window.__vf.push([md.presentationTime, md.expectedDisplayTime, md.presentedFrames, md.mediaTime]); v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); }; hook(); return 1; })()`);
    const fp = await ev(`performance.getEntriesByType('paint')[0].startTime`);
    if (AT === 'cover') await until(ev, `window.__room?.state === 'cover' && (${LIVE} || window.__wyFilm?.ready?.())`, 60000);
    else { const now = await ev('performance.now()'); await sleep(Math.max(0, Number(AT) - (now - fp))); }
    const mark = await ev(`(() => { console.timeStamp('wy-mark'); return performance.now(); })()`);
    const wheelAt = mark - fp;
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: W / 2, y: H / 2, deltaX: 0, deltaY: 120 });
    await until(ev, `window.__room?.state === 'end'`, 30000);
    await sleep(600);
    await browser.send('Tracing.end');
    await done;
    const info = JSON.parse(await ev(`JSON.stringify({ film: window.__wyFilm?.info?.() ?? null, log: (window.__room?.log ?? []).map((l) => [Math.round(l.t - ${fp}), l.what]).filter((l) => /move|film|down|mounted|ready/.test(l[1])), moveDt: window.__room?.moveDt ?? null })`));
    const vf = JSON.parse(await ev('JSON.stringify(window.__vf)'));
    const vq = JSON.parse(await ev(`JSON.stringify((() => { const v = document.querySelector('#wy-film video'); if (!v) return null; const q = v.getVideoPlaybackQuality(); return { total: q.totalVideoFrames, dropped: q.droppedVideoFrames }; })())`));
    const M = events.find((e) => e.name === 'TimeStamp' && e.args?.data?.message === 'wy-mark');
    const off = M ? M.ts / 1000 - mark : 0; // page ms -> trace ms
    // the move's span on the page clock: the film's first to last presented frame; live: the room's notes
    let span = null;
    // playback only: from the frame after the last pause of over 0.3 s (a frame decoded at the load, shown hidden, is not the move)
    let vfp = vf.filter((x) => x[0] > mark);
    const vfAll = vfp.slice();
    { let k = 0; for (let i = 1; i < vfp.length; i++) if (vfp[i][1] - vfp[i - 1][1] > 300) k = i; vfp = vfp.slice(k); }
    if (!LIVE && vfp.length) span = [vfp[0][1], vfp[vfp.length - 1][1]];
    else {
      const b = info.log.find((l) => /down: begins|the move/.test(l[1])), e = info.log.find((l) => /down: done/.test(l[1]));
      if (b && e) span = [b[0] + fp, e[0] + fp];
    }
    const P = events.filter((e) => e.name === 'ImageTransportSurfaceOverlayMac::Present').map((e) => e.ts / 1000).sort((a, b) => a - b);
    const pres = span ? P.filter((t) => t >= span[0] + off && t <= span[1] + off) : [];
    const pd = pres.slice(1).map((x, i) => x - pres[i]);
    // the film's own frames: gaps between the frames it presented
    const vfa = vfp; const vfd = vfa.slice(1).map((x, i) => x[1] - vfa[i][1]);
    const pf = vfa.map((x) => x[2]);
    // the GPU process's main thread (CrGpuMain): its longest tasks during the span
    const names = new Map();
    for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args?.name);
    const gpuMain = [...names.entries()].filter(([, n]) => n === 'CrGpuMain').map(([k]) => k);
    const tasks = events.filter((e) => e.ph === 'X' && e.dur && gpuMain.includes(`${e.pid}:${e.tid}`) && (e.name === 'ThreadControllerImpl::RunTask' || e.name === 'ThreadPool_RunTask' || e.name.startsWith('GpuChannel') || e.name.startsWith('CommandBuffer') || e.name.includes('Dawn') || e.name.includes('WebGPU')));
    const inSpan = span ? tasks.filter((e) => e.ts / 1000 >= span[0] + off - 50 && e.ts / 1000 <= span[1] + off) : [];
    // the GPU main thread's events by name (self-ish: every complete event) during the span
    const byName = new Map();
    if (span) for (const e of events) if (e.ph === 'X' && e.dur && gpuMain.includes(`${e.pid}:${e.tid}`) && e.ts / 1000 >= span[0] + off && e.ts / 1000 <= span[1] + off) byName.set(e.name, (byName.get(e.name) ?? 0) + e.dur / 1000);
    // the compositor's own video frames: events naming a video frame over the playback, by name and thread
    const vids = new Map();
    if (span) for (const e of events) if ((e.ph === 'X' || e.ph === 'I' || e.ph === 'i' || e.ph === 'B') && /Video|video/.test(e.name) && e.ts / 1000 >= span[0] + off && e.ts / 1000 <= span[1] + off) { const k = `${e.name} @${names.get(`${e.pid}:${e.tid}`)}`; vids.set(k, (vids.get(k) ?? 0) + 1); }
    const videoEvents = [...vids].sort((x, y) => y[1] - x[1]).slice(0, 12);
    const gpuNames = [...byName].sort((x, y) => y[1] - x[1]).slice(0, 14).map(([n, ms]) => [n, Math.round(ms)]);
    const top = inSpan.filter((e) => e.name === 'ThreadControllerImpl::RunTask').sort((a, b) => b.dur - a.dur).slice(0, 6).map((e) => ({ at: Math.round(e.ts / 1000 - off - fp), ms: +(e.dur / 1000).toFixed(1) }));
    const rMain = [...names.entries()].filter(([, n]) => n === 'CrRendererMain').map(([k]) => k);
    const rLong = span ? events.filter((e) => e.ph === 'X' && e.dur > 50000 && e.name === 'ThreadControllerImpl::RunTask' && rMain.includes(`${e.pid}:${e.tid}`) && e.ts / 1000 + e.dur / 1000 >= mark + off && e.ts / 1000 <= span[1] + off).map((e) => [Math.round(e.ts / 1000 - off - fp), Math.round(e.dur / 1000)]) : [];
    const longGaps = pd.map((d, i) => ({ at: Math.round(pres[i] - off - fp), ms: +d.toFixed(1) })).filter((g) => g.ms > 25);
    const r = {
      pass, cache: pass === 0 ? 'cold' : 'warm', window: [W, H], at: AT, wheelAt: Math.round(wheelAt), load: la, chromes: ch,
      path: LIVE ? 'live (asked)' : info.film?.played ? 'film' : 'live', film: info.film && { name: info.film.film, readyAfterPaint: info.film.readyAt ? Math.round(info.film.readyAt - fp) : null },
      spanMs: span ? Math.round(span[1] - span[0]) : null,
      presented: { n: pres.length, fps: pd.length ? +(1000 / qt(pd, 0.5)).toFixed(1) : null, p95: pd.length ? +qt(pd, 0.95).toFixed(1) : null, max: pd.length ? +Math.max(...pd).toFixed(1) : null, over25: longGaps.length, over50: pd.filter((d) => d > 50).length },
      videoQuality: vq, stalls: vfAll.slice(1).map((x, i) => [Math.round(vfAll[i][1] - fp), Math.round(x[1] - vfAll[i][1])]).filter((g) => g[1] > 60), framesAll: vfAll.length, lagMs: vfp.length ? Math.round(vfp[0][1] - mark) : null, filmFrames: vfa.length ? { n: vfa.length, first: Math.round(vfa[0][1] - fp), last: Math.round(vfa[vfa.length - 1][1] - fp), bigGaps: vfd.map((d, i) => [Math.round(vfa[i][1] - fp), Math.round(d)]).filter((g) => g[1] > 40), startLag: info.film?.startLag, mediaT: [vfa[0][3], vfa[vfa.length-1][3]], p95: +qt(vfd, 0.95).toFixed(1), max: +Math.max(...vfd).toFixed(1), missed: (pf[pf.length - 1] - pf[0] + 1) - vfa.length } : null,
      longGaps: longGaps.slice(0, 12), rendererMainLong: rLong, gpuNames, videoEvents, gpuMainTop: top,
      log: info.log,
    };
    results.push(r);
    console.log(JSON.stringify(r));
  }
} finally { await close(); }
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 1));
