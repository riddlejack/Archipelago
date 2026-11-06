// The islands page's intro flight, checked (flight28, October 28, 2026; site/src/islands/page/intro.ts, `?intro=film`).
// Headless only, at device pixels; built on cdp.mjs, like enter.mjs.
//
//   node tools/page-checks/intro.mjs <island> <outDir> [--base http://127.0.0.1:4890] [--net <Mb/s>] [--hold 1500]
//        [--query '&...'] [--skip <ms>]
//
// It opens the islands page at the island with ?intro=film&introhold=<hold> (the film's last frame held that long
// before the hand-over), optionally on a throttled link (--net 50: 50 Mb/s down, 20 ms), and follows the intro every
// 50 ms: when the first frame was up, when the film began to play, when the live island was up (mounted, unseen under
// the film), when the film ended, when the page handed over; the film's frames presented and dropped
// (getVideoPlaybackQuality). During the hold it photographs the window (the film's last frame as the browser shows it),
// and after the fade the live island (paused the moment it hands over, so the fade shows the frame it handed over in), and prints
// the jump between them: the mean absolute difference per channel at 64 x 38 (as enter.mjs's pop) and at 1000 px wide,
// the share of pixels over 8 levels there (between the words and the key caps), and each third of the picture's mean (the sky, the middle, the foot).
// Saves held.jpg, live.jpg, diff.jpg (the difference x4) and intro.json. --skip <ms>: a key pressed that long after the
// load instead (the skip), the window photographed 600 ms later.
// PLAYBACK (November 5: Jack saw Mallorca's film stutter as it played). Every frame the compositor presented from the
// film (requestVideoFrameCallback): the media frames it skipped (a mediaTime step over 1.5 film frames), the presented
// intervals over 1.5 film frames and the worst, the animation frames over 25 ms while it played, the long animation
// frames then with their scripts, the decoder Chrome chose (the Media domain: VideoToolbox is the hardware), and the
// film's own fetch (first byte, last byte, bytes, from the arrival). --cache keeps the HTTP cache (the default runs
// cold); --twice plays the island's intro a second time by switching away and back (the cache on), as his second look.
// --watch <ms>: no photographs; the island left running after the hand-over and its animation frames timed for that
// long from the hand-over (Abisko, November 5: "it stuttered once it transitioned over into the actual island").
// TRACE=1 also traces the first play (Chrome's own trace: the GPU process's presents, the screen's real frames) and
// prints the gaps between presents while the film played and the longest tasks on the GPU's and the page's main threads.
// Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2: his window).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sharp = createRequire(join(ROOT, 'site', 'package.json'))('sharp');
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const [id, out] = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!id || !out) { console.error('intro.mjs <island> <outDir>'); process.exit(2); }
const base = opt('base', 'http://127.0.0.1:4890').replace(/\/$/, '');
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);
const hold = Number(opt('hold', 1500));
const skipAt = opt('skip') ? Number(opt('skip')) : null;
const twice = argv.includes('--twice');
const watch = Number(opt('watch', 0));
const keepCache = argv.includes('--cache') || twice;
// the film's frames as the compositor presents them, the page's animation frames and long animation frames (PLAYBACK)
const RECORDER = `(() => {
  const r = (window.__introRec = { raf: [], vf: [], loaf: [], ev: [], hooked: null });
  let vid = 0;
  const hook = (v) => {
    r.hooked = v;
    const k = ++vid; // (a film stepped down to is another video: its frames are counted apart, intro-pace.ts)
    for (const e of ['play', 'playing', 'waiting', 'ended', 'stalled', 'canplaythrough']) v.addEventListener(e, () => {
      const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
      r.ev.push([e, performance.now(), v.currentTime, q ? q.totalVideoFrames : null, q ? q.droppedVideoFrames : null]);
      try { performance.mark('intro:' + e); } catch {}
    });
    const cb = (now, m) => {
      r.vf.push([now, m.expectedDisplayTime, m.presentedFrames, m.mediaTime, performance.now(), k]);
      if (r.hooked === v) v.requestVideoFrameCallback(cb);
    };
    v.requestVideoFrameCallback(cb);
  };
  const tick = (t) => {
    r.raf.push([t, document.documentElement.dataset.intro || '']);
    const v = document.querySelector('[data-intro] video');
    if (v && v !== r.hooked) hook(v);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) r.loaf.push([e.startTime, e.duration, e.blockingDuration, (e.scripts || []).slice(0, 3).map((s) => (s.sourceURL || '').split('/').pop() + ' ' + (s.sourceFunctionName || s.invoker || '') + ' ' + Math.round(s.duration))]);
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch {}
})()`;
mkdirSync(out, { recursive: true });

const { page, browser, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'intro-check-' });
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
  else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240));
});
// the films' fetches (CDP Network) and the players' properties (CDP Media)
const nets = new Map(), decoders = [], mediaMsgs = [], playerUrl = new Map();
let navAt = null;
page.on((d) => {
  const p = d.params;
  if (d.method === 'Network.requestWillBeSent' && /\.mp4/.test(p.request.url)) nets.set(p.requestId, { url: p.request.url.replace(/^.*\//, ''), range: p.request.headers?.Range ?? '', t0: p.timestamp });
  else if (d.method === 'Network.responseReceived' && nets.has(p.requestId)) Object.assign(nets.get(p.requestId), { status: p.response.status, ttfb: p.timestamp, cached: p.response.fromDiskCache || p.response.fromMemoryCache });
  else if (d.method === 'Network.loadingFinished' && nets.has(p.requestId)) Object.assign(nets.get(p.requestId), { t1: p.timestamp, bytes: p.encodedDataLength });
  else if (d.method === 'Network.loadingFailed' && nets.has(p.requestId)) Object.assign(nets.get(p.requestId), { t1: p.timestamp, failed: p.errorText });
  else if (d.method === 'Network.requestWillBeSent' && p.type === 'Document' && navAt === null) navAt = p.timestamp;
  // (November 5, speed) each player's decoder with the player's address, so the film's is told from another video's
  else if (d.method === 'Media.playerPropertiesChanged') for (const q of p.properties) {
    if (/^kFrameUrl$|^url$|kUrl/i.test(q.name)) playerUrl.set(p.playerId, String(q.value).replace(/^.*\//, '').replace(/\?.*$/, ''));
    if (/kVideoDecoderName|kIsPlatformVideoDecoder|kVideoPlaybackRoughness|kVideoPlaybackFreezing/.test(q.name)) decoders.push(`${playerUrl.get(p.playerId) ?? p.playerId.slice(-6)}: ${q.name}=${q.value}`);
  }
  else if (d.method === 'Media.playerMessagesLogged') for (const m of p.messages) { if (m.level === 'error' || m.level === 'warning' || /drop|stall|underflow/i.test(m.message)) mediaMsgs.push(`${m.level}: ${m.message.slice(0, 160)}`); }
  else if (d.method === 'Media.playerErrorsRaised') for (const e of p.errors) mediaMsgs.push(`error: ${e.errorType} ${e.code}`);
});
/** The playback's numbers from the page's recorder: the stretch from the film's 'playing' to its 'ended' (or the hand-over). */
async function playback(label) {
  const r = await page.ev('(() => { const r = window.__introRec; if (!r) return null; const o = { raf: r.raf, vf: r.vf, loaf: r.loaf, ev: r.ev }; r.raf = []; r.vf = []; r.loaf = []; r.ev = []; r.hooked = null; return o; })()');
  const st = await page.ev('window.__intro && __intro.state()');
  if (!r) return null;
  const fps = st?.film?.fps ?? 60, step = 1000 / fps;
  const playing = r.ev.find((e) => e[0] === 'playing')?.[1] ?? r.ev.find((e) => e[0] === 'play')?.[1];
  const ended = r.ev.find((e) => e[0] === 'ended')?.[1] ?? Infinity;
  if (playing === undefined) return { label, played: false, events: r.ev.map((e) => e[0]) };
  const vf = r.vf.filter((f) => f[0] >= playing - 1 && f[0] <= ended + 1);
  // skipped: film frames the compositor never presented (the mediaTime step against the presentedFrames step); a
  // callback that comes late with every frame between presented is the page's main thread late, not the picture
  let skipped = 0, longGaps = 0, worstGap = 0, worstSkip = 0, lateCallbacks = 0;
  const gaps = [];
  let swaps = 0;
  for (let i = 1; i < vf.length; i++) {
    const dm = Math.round((vf[i][3] - vf[i - 1][3]) * fps), dt = vf[i][0] - vf[i - 1][0];
    // the step to a lighter film: its presented count starts again, so its first frame is one presented
    const dp = vf[i][5] === vf[i - 1][5] ? vf[i][2] - vf[i - 1][2] : (swaps++, 1);
    const lost = Math.max(0, dm - dp);
    if (lost > 0) { skipped += lost; worstSkip = Math.max(worstSkip, lost); }
    else if (dm > 1 && dt > step * 1.5) lateCallbacks++;
    if (dt > step * 1.5) { longGaps++; gaps.push(Math.round(dt)); }
    worstGap = Math.max(worstGap, dt);
  }
  const raf = r.raf.filter((f) => f[0] >= playing && f[0] <= ended);
  const rafD = raf.slice(1).map((f, i) => f[0] - raf[i][0]);
  const loaf = r.loaf.filter((l) => l[0] + l[1] >= playing && l[0] <= ended).sort((a, b) => b[1] - a[1]);
  const media = vf.length ? Math.round((vf[vf.length - 1][3] - vf[0][3]) * 1000) / 1000 : 0;
  // the stalls: each 'waiting' while it played (the decoder or the data behind the clock), to the 'playing' after it
  const stallsAt = [];
  for (let i = 0; i < r.ev.length; i++) if (r.ev[i][0] === 'waiting' && r.ev[i][1] > playing && r.ev[i][1] < ended) {
    const back = r.ev.slice(i + 1).find((e) => e[0] === 'playing');
    stallsAt.push(`at film ${r.ev[i][2].toFixed(2)} s for ${back ? Math.round(back[1] - r.ev[i][1]) : '?'} ms`);
  }
  const endQ = r.ev.find((e) => e[0] === 'ended');
  // every rung's frames (intro.ts state().quality: the films stepped down from and the one that ended)
  const q = st?.quality ?? null;
  return {
    label, film: st?.film?.file, fps, media, swaps, rung: st?.rung ?? null, steps: st?.steps ?? null, allTotal: q?.totalVideoFrames ?? null, allDropped: q?.droppedVideoFrames ?? null, stallsAt, total: endQ?.[3] ?? null, dropped: endQ?.[4] ?? null, presented: vf.length ? vf[vf.length - 1][2] - vf[0][2] + 1 : 0, callbacks: vf.length, expected: Math.round(media * fps) + 1, skipped, worstSkip, lateCallbacks,
    vf: vf.map((f) => [Math.round((f[0] - playing) * 10) / 10, f[2], Math.round(f[3] * 1000) / 1000]),
    longGaps, gaps: gaps.slice(0, 12), worstGap: Math.round(worstGap * 10) / 10,
    rafOver25: rafD.filter((d) => d > 25).length, rafWorst: Math.round(Math.max(0, ...rafD)), rafN: rafD.length,
    loaf: loaf.slice(0, 5).map((l) => `${Math.round(l[1])} ms at +${Math.round(l[0] - playing)} [${l[3].join('; ')}]`),
    playingMs: Math.round(playing), endedMs: Number.isFinite(ended) ? Math.round(ended) : null, quality: st?.quality,
  };
}
const fmtPlay = (p) => (!p ? 'no recorder' : !p.film ? `${p.label}: never played (${(p.events ?? []).join(', ')})` : `${p.label}: ${p.film} played ${p.media} s of film; at its end Chrome counted ${p.total} frames, ${p.dropped} dropped; ${p.stallsAt.length} stalls${p.stallsAt.length ? ` (${p.stallsAt.join(', ')})` : ''}; ${p.presented} frames presented of ${p.expected}, ${p.skipped} never presented (worst run ${p.worstSkip}); ${p.callbacks} frame callbacks, ${p.longGaps} intervals between them over 1.5 frames (${p.lateCallbacks} only the page late, every frame presented)${p.gaps.length ? ` (${p.gaps.join(', ')} ms)` : ''}, worst ${p.worstGap} ms; animation frames over 25 ms ${p.rafOver25} of ${p.rafN}, worst ${p.rafWorst} ms; dropped ${JSON.stringify(p.quality)}${p.loaf.length ? `\n    long animation frames: ${p.loaf.join(' | ')}` : ''}`);
const fmtNet = () => [...nets.values()].map((n) => `${n.url}${n.range ? ` [${n.range}]` : ''} ${n.status ?? '-'}${n.cached ? ' (cache)' : ''}: first byte ${navAt && n.ttfb ? ((n.ttfb - navAt)).toFixed(2) : '-'} s, done ${navAt && n.t1 ? ((n.t1 - navAt)).toFixed(2) : '-'} s, ${n.bytes ? (n.bytes / 1e6).toFixed(1) : '-'} MB${n.failed ? ` (${n.failed})` : ''}`).join('\n    ');
const shot = async (file) => {
  const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
  writeFileSync(join(out, file), Buffer.from(r.data, 'base64'));
  return join(out, file);
};
try {
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: !keepCache });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
  await page.send('Media.enable').catch(() => {});
  if (opt('net')) {
    const mbps = Number(opt('net'));
    await page.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: (mbps * 1e6) / 8, uploadThroughput: (mbps * 1e6) / 8 });
  }
  const url = `${base}/lab/islands/?island=${id}&intro=film&introhold=${skipAt === null ? hold : 0}${opt('query', '')}`;
  const traced = [];
  let traceDone = null;
  const CATS = ['toplevel', 'gpu', 'gpu.dawn', 'viz', 'cc', 'media', 'blink', 'blink.user_timing', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8'];
  const startTrace = async () => {
    browser.on((d) => { if (d.method === 'Tracing.dataCollected') traced.push(...d.params.value); });
    traceDone = new Promise((r) => browser.on((d) => d.method === 'Tracing.tracingComplete' && r()));
    await browser.send('Tracing.start', { traceConfig: { includedCategories: process.env.TRACE === 'after' ? CATS : CATS.slice(0, 8), excludedCategories: ['*'] }, transferMode: 'ReportEvents' });
  };
  if (process.env.TRACE && process.env.TRACE !== 'after') await startTrace();
  const t0 = Date.now();
  await page.send('Page.navigate', { url });
  const seen = {};
  const at = (k) => { if (seen[k] === undefined) seen[k] = Date.now() - t0; };
  let s = null, p = null, heldFile = null, skipped = false;
  for (let i = 0; i < 2400; i++) {
    await sleep(50);
    [s, p] = await Promise.all([page.ev('window.__intro ? __intro.state() : null'), page.ev('window.__islandsPage ? __islandsPage.state() : null')]);
    if (s?.phase) at(`phase ${s.phase}`);
    if (process.env.TRACE === 'after' && !traceDone && s?.time > 2.5) { await page.ev("performance.mark('trace:on')"); await startTrace(); }
    if (s?.playedMs != null) at('film playing');
    if (s?.up) at('island mounted');
    if (s?.ended) at('film ended');
    if (p?.up) at('page up');
    if (skipAt !== null && !skipped && Date.now() - t0 >= skipAt) {
      skipped = true;
      at('key pressed');
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'x', code: 'KeyX', text: 'x' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'x', code: 'KeyX' });
      await sleep(600);
      await shot('after-skip.jpg');
      break;
    }
    if (skipAt === null && s?.phase === 'end' && s.up && s.ended && !heldFile) {
      heldFile = await shot('held.jpg');
      at('held photographed');
    }
    if (s?.phase === 'live' || (!s && p?.up)) break;
  }
  if (traceDone && process.env.TRACE !== 'after') {
    await browser.send('Tracing.end');
    await traceDone;
    const tname = new Map(), pname = new Map();
    for (const e of traced) { if (e.ph === 'M' && e.name === 'thread_name') tname.set(`${e.pid}:${e.tid}`, e.args.name); if (e.ph === 'M' && e.name === 'process_name') pname.set(e.pid, e.args.name); }
    const mark = (n) => traced.find((e) => e.name === n && e.cat?.includes('user_timing'))?.ts;
    const a = mark('intro:playing') ?? mark('intro:play'), b = mark('intro:ended');
    if (a && b) {
      const thread = (e) => `${pname.get(e.pid) ?? e.pid}/${tname.get(`${e.pid}:${e.tid}`) ?? e.tid}`;
      const pres = traced.filter((e) => e.ph === 'X' && e.name === 'ImageTransportSurfaceOverlayMac::Present' && e.ts >= a && e.ts <= b).map((e) => e.ts).sort((x, y) => x - y);
      const gaps = pres.slice(1).map((t, i) => (t - pres[i]) / 1000);
      const tasks = traced.filter((e) => e.ph === 'X' && e.dur > 30000 && e.ts + e.dur >= a && e.ts <= b && /RunTask|ThreadControllerImpl::RunTask/.test(e.name)).sort((x, y) => y.dur - x.dur);
      const named = (t) => {
        const kids = traced.filter((e) => e.ph === 'X' && e.pid === t.pid && e.tid === t.tid && e.ts >= t.ts && e.ts + (e.dur ?? 0) <= t.ts + t.dur && e !== t && !/RunTask/.test(e.name)).sort((x, y) => y.dur - x.dur).slice(0, 3);
        return kids.map((k) => `${k.name} ${Math.round(k.dur / 1000)}`).join(', ');
      };
      console.log(`trace, film playing ${((b - a) / 1e6).toFixed(2)} s: ${pres.length} presents, gaps over 25 ms: ${gaps.filter((g) => g > 25).map((g) => Math.round(g)).join(', ') || 'none'}; worst ${Math.round(Math.max(0, ...gaps))} ms`);
      const seenT = new Set();
      for (const t of tasks) { const k = `${t.pid}:${t.tid}:${t.ts}`; if (seenT.has(k)) continue; seenT.add(k); if (seenT.size > 10) break; console.log(`    ${Math.round(t.dur / 1000)} ms at +${Math.round((t.ts - a) / 1000)} ${thread(t)}: ${named(t)}`); }
      writeFileSync(join(out, 'trace.json'), JSON.stringify({ traceEvents: traced }));
    } else console.log(`trace: no intro marks (${a}, ${b})`);
  }
  if (watch && skipAt === null) {
    await sleep(watch + 300);
    const r = await page.ev('(() => { const r = window.__introRec; return { raf: r.raf, loaf: r.loaf }; })()');
    const st = await page.ev('__intro.state()');
    let k = r.raf.findIndex((f, i) => i > 0 && f[1] === '' && r.raf[i - 1][1] !== '');
    const t0h = k >= 0 ? r.raf[k][0] : null;
    const after = t0h === null ? [] : r.raf.filter((f) => f[0] >= t0h && f[0] <= t0h + watch);
    const d = after.slice(1).map((f, i) => f[0] - after[i][0]);
    const long = d.map((x, i) => [x, after[i][0] - t0h]).filter(([x]) => x > 25);
    const loaf = r.loaf.filter((l) => t0h !== null && l[0] + l[1] >= t0h && l[0] <= t0h + watch).sort((a, b) => b[1] - a[1]);
    const info = await page.ev('(() => { const i = __island.info ? __island.info() : null; return i ? { tier: i.tier, rateLock: i.rateLock, canvas: i.canvas } : null; })()');
    console.log(`${id} at ${W} x ${H} @${DPR}: film ${st?.film?.file ?? 'none'}, played ${st?.playedMs} ms, up ${st?.upMs} ms, ended ${st?.endedMs} ms, handed over ${st?.handedMs} ms`);
    console.log(`after the hand-over, ${watch} ms: ${d.length} animation frames, ${long.length} over 25 ms${long.length ? ` (${long.slice(0, 12).map(([x, t]) => `${Math.round(x)} at +${Math.round(t)}`).join(', ')})` : ''}, worst ${Math.round(Math.max(0, ...d))} ms; island ${JSON.stringify(info)}`);
    if (loaf.length) console.log(`    long animation frames: ${loaf.slice(0, 6).map((l) => `${Math.round(l[1])} ms at +${Math.round(l[0] - t0h)} [${l[3].join('; ')}]`).join(' | ')}`);
    const p1 = await playback('first');
    console.log(fmtPlay(p1));
    if (traceDone && process.env.TRACE === 'after') {
      await browser.send('Tracing.end');
      await traceDone;
      const tname = new Map(), pname = new Map();
      for (const e of traced) { if (e.ph === 'M' && e.name === 'thread_name') tname.set(`${e.pid}:${e.tid}`, e.args.name); if (e.ph === 'M' && e.name === 'process_name') pname.set(e.pid, e.args.name); }
      const thread = (e) => `${pname.get(e.pid) ?? e.pid}/${tname.get(`${e.pid}:${e.tid}`) ?? e.tid}`;
      const ended = traced.find((e) => e.name === 'intro:ended' && e.cat?.includes('user_timing'))?.ts ?? 0;
      const X = traced.filter((e) => e.ph === 'X' && e.dur > 20000 && e.ts >= ended - 200000);
      const top = X.filter((e) => /RunTask/.test(e.name)).sort((a, b) => b.dur - a.dur).slice(0, 6);
      for (const t of top) {
        const kids = X.filter((e) => e.pid === t.pid && e.tid === t.tid && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e !== t && !/RunTask/.test(e.name)).sort((a, b) => b.dur - a.dur).slice(0, 8);
        console.log(`  trace: ${Math.round(t.dur / 1000)} ms at +${Math.round((t.ts - ended) / 1000)} from the film's end, ${thread(t)}: ${kids.map((k) => `${k.name}${k.args?.data?.url ? ' ' + String(k.args.data.url).split('/').pop() : ''}${k.args?.data?.functionName ? ' ' + k.args.data.functionName : ''} ${Math.round(k.dur / 1000)}`).join(', ')}`);
      }
      writeFileSync(join(out, 'trace.json'), JSON.stringify({ traceEvents: traced }));
    }
    writeFileSync(join(out, 'intro.json'), JSON.stringify({ url: url.slice(base.length), window: [W, H, DPR], state: st, after: { d, long, loaf }, plays: [p1], nets: [...nets.values()], decoders: [...new Set(decoders)], mediaMsgs, problems }, null, 1));
    if (problems.length) console.log(`problems: ${[...new Set(problems)].slice(0, 6).join(' | ')}`);
    await close();
    process.exit(0);
  }
  // the island held at the frame it handed over in (the morning and the sea stand still while the layer fades)
  if (skipAt === null) {
    for (let i = 0; i < 200; i++) {
      const ph = await page.ev('window.__intro && __intro.state() ? __intro.state().phase : null');
      if (ph === 'live') break;
      await sleep(5);
    }
    await page.ev('__island.pause()');
  }
  if (skipAt === null) {
    // the fade (intro.ts XFADE_MS 500; XFADE_1X_MS 1000 under 2 px a CSS px; ?introfade=) and a little
    await sleep(((await page.ev('__intro.state() && __intro.state().fadeMs').catch(() => null)) ?? 500) + 200);
    const liveFile = await shot('live.jpg');
    const last = await page.ev('__intro.state()');
    const pose = await page.ev('__island.pose()');
    // (no held frame: the film did not end with the island up, given up for its pace or never played: nothing to measure
    // the jump against, so the live frame stands in and the jump is reported as not measured)
    const noHeld = !heldFile;
    if (noHeld) heldFile = liveFile;
    // the jump
    const raw = async (f, w, h) => (await sharp(f).resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer());
    const mad = (a, b) => { let t = 0; for (let k = 0; k < a.length; k++) t += Math.abs(a[k] - b[k]); return t / a.length; };
    const [a64, b64] = await Promise.all([raw(heldFile, 64, 38), raw(liveFile, 64, 38)]);
    const w = 1000, h = Math.round((1000 * H) / W);
    const [a, b] = await Promise.all([raw(heldFile, w, h), raw(liveFile, w, h)]);
    let over = 0, counted = 0;
    const diff = Buffer.alloc(a.length);
    // (the share over 8 levels taken over the island's picture between the words and the key caps: rows 6% to 78%)
    const r0 = Math.round(h * 0.06), r1 = Math.round(h * 0.78);
    for (let k = 0; k < a.length; k += 3) {
      const d = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]));
      const row = Math.floor(k / 3 / w);
      if (row >= r0 && row < r1) { counted++; if (d > 8) over++; }
      for (let c = 0; c < 3; c++) diff[k + c] = Math.min(255, Math.abs(a[k + c] - b[k + c]) * 4);
    }
    await sharp(diff, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 85 }).toFile(join(out, 'diff.jpg'));
    const third = (buf, k) => { const r0 = Math.floor((k * h) / 3), r1 = Math.floor(((k + 1) * h) / 3); let t = 0, n = 0; for (let r = r0; r < r1; r++) for (let c = 0; c < w * 3; c++) { t += buf[r * w * 3 + c]; n++; } return t / n; };
    const jump = {
      mad64: Math.round(mad(a64, b64) * 100) / 100, mad1000: Math.round(mad(a, b) * 100) / 100, over8: Math.round((over / counted) * 10000) / 100 + '%',
      thirds: [0, 1, 2].map((k) => ({ held: Math.round(third(a, k) * 10) / 10, live: Math.round(third(b, k) * 10) / 10 })),
    };
    console.log(`${id} at ${W} x ${H} @${DPR}${opt('net') ? `, ${opt('net')} Mb/s` : ''}: ${Object.entries(seen).map(([k, v]) => `${k} ${(v / 1000).toFixed(2)} s`).join(', ')}`);
    console.log(`film ${last?.film ? `${last.film.file} (${last.film.w} x ${last.film.h}, ${last.film.fps} fps, ${(last.film.bytes / 1e6).toFixed(1)} MB)` : 'none'}; from the arrival: played ${last?.playedMs} ms (estimate then ${last?.estimate ?? '-'} ms), island up ${last?.upMs} ms, ended ${last?.endedMs} ms, handed over ${last?.handedMs} ms; stalls ${last?.stalls}; ${JSON.stringify(last?.quality)}; live pose ${JSON.stringify(pose?.line ?? pose)}`);
    if (noHeld) console.log('jump: not measured (no held frame: the film did not end with the island up)');
    else console.log(`jump held -> live: mean ${jump.mad64} levels at 64 x 38, ${jump.mad1000} at 1000 px, ${jump.over8} of pixels over 8; thirds ${jump.thirds.map((x) => `${x.held}/${x.live}`).join(', ')}`);
    const plays = [await playback('first')];
    console.log(fmtPlay(plays[0]));
    if (twice) {
      // away to the next island (its own intro skipped at once) and back: the intro again, from the cache
      const nextId = await page.ev(`(() => { const a = [...document.querySelectorAll('[data-isle]')].map((e) => e.dataset.isle); const i = a.indexOf(${JSON.stringify(id)}); return a[(i + 1) % a.length] || null; })()`);
      await page.ev('__island.resume && __island.resume()');
      await page.ev(`__islandsPage.go(${JSON.stringify(nextId)})`);
      for (let i = 0; i < 400; i++) { await sleep(50); const st = await page.ev('__intro.state()'); if (st?.id === nextId && st.phase !== 'off') break; }
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'x', code: 'KeyX', text: 'x' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'x', code: 'KeyX' });
      for (let i = 0; i < 600; i++) { await sleep(50); const p2 = await page.ev('__islandsPage.state()'); if (p2?.up && p2.awake === nextId) break; }
      await sleep(1500);
      await page.ev('window.__introRec && (window.__introRec.raf = [], window.__introRec.vf = [], window.__introRec.loaf = [], window.__introRec.ev = [])');
      await page.ev(`__islandsPage.go(${JSON.stringify(id)})`);
      for (let i = 0; i < 600; i++) { await sleep(50); const st = await page.ev('__intro.state()'); if (st?.id === id && (st.phase === 'live' || st.phase === 'end')) break; }
      await sleep(800);
      plays.push(await playback(`second (after ${nextId})`));
      console.log(fmtPlay(plays[1]));
    }
    if (decoders.length) console.log(`decoder: ${[...new Set(decoders)].join(', ')}`);
    if (mediaMsgs.length) console.log(`media: ${[...new Set(mediaMsgs)].slice(0, 8).join(' | ')}`);
    console.log(`films fetched:\n    ${fmtNet()}`);
    writeFileSync(join(out, 'intro.json'), JSON.stringify({ url: url.slice(base.length), window: [W, H, DPR], net: opt('net') ?? null, seen, state: last, jump: noHeld ? null : jump, plays, nets: [...nets.values()], decoders: [...new Set(decoders)], mediaMsgs, problems }, null, 1));
  } else {
    console.log(`${id} skip: ${Object.entries(seen).map(([k, v]) => `${k} ${(v / 1000).toFixed(2)} s`).join(', ')}; ${JSON.stringify(await page.ev('__intro.state()'))}`);
    writeFileSync(join(out, 'intro.json'), JSON.stringify({ url: url.slice(base.length), seen, problems }, null, 1));
  }
  if (problems.length) console.log(`problems: ${[...new Set(problems)].slice(0, 6).join(' | ')}`);
} finally {
  await close();
}
