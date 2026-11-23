// An island flown through keyframes and recorded frame by frame (flight28, October 28, 2026): one tool for three of
// Jack's asks that day (docs/ideation/2026-10-28-photography-film-and-site.verbatim.md): the islands' intro flight
// (recorded beforehand, so its detail is never drawn low), smooth shots of the islands for his photography film (his camera moves through the movement system came out too fast and jerky), and every one of them at
// all the detail the engine can draw (however long the recording takes). Headless only, at device pixels, from a static build. The Enter films at max detail are fallback-capture.mjs's
// (--fps 60 --tag max --extra '&detail=max').
//
//   node tools/ship/flight-capture.mjs --island <id> --key '<line>' [--key '<line>[@<s>]' ...] --secs <s> --out <dir>
//        [--base http://127.0.0.1:4890] [--window 2400x1200] [--dpr 2] [--fps 60] [--ramp 0.3] [--pace height|metres]
//        [--min-h 20] [--lead <s>] [--tail <s>] [--detail max|live] [--warm 3] [--extra '&...'] [--encode web,master]
//        [--sheet 30] [--cols 6] [--name <file stem>] [--ss 1.5] [--publish intro] [--no-capture] [--keep] [--cap 25]
//
// THE KEYS are the islands page's own lines, as C copies them (`high-places 5434.49,1772.48,3678.13 h57.3 p-13.5
// f30`), in order. The path between them, its pace and its clock are flight-path.mjs's: a centripetal Catmull-Rom
// through the eyes, the view's angles and lens as monotone cubics over the felt length (metres over the height above
// what is under the eye: a fall from the sky reads as one steady approach), on a smooth trapezoid over --secs (the
// speed rises over --ramp of the time and falls the same way to a still last frame) or, with a time per key (`<line>@4`
// and the last key's time as the length), a monotone cubic through them. --lead and --tail hold the first and last
// pose.
//
// THE PAGE. The islands page (ISLANDS_HREF) with the island at its shipping address (ADDRESS, as fallback-capture.mjs
// has it), ?live=1 (no picture in its place), ?tier=0 (the governor held at full pixels), ?eye= at the first key,
// ?widest=off (the lens's own vertical field of view at any window shape, so an 8:3 or 4:1 master's centre crops are
// its narrower renditions: site/src/islands/widest.ts), and
// ?detail=max (engine.ts, MAX DETAIL: every island's distance, LOD and budget limits off) unless --detail live. The
// page's words and chrome are hidden by visibility, so they keep their places and the page frames the island as for a
// visitor; only the island's host is drawn.
//
// THE CLOCK, as fallback-capture.mjs's SHIM: once the island is up, the page's requestAnimationFrame and
// performance.now are taken over, and each frame of the film is one step of 1 / fps s of island time (the sea, the
// sky, the ferry, the herds, every frame hook, as at that rate), whatever the GPU's speed: nothing dropped or held.
// Before the first frame the island runs --warm seconds at the first pose (unrecorded). Each frame: the eye set to its
// pose (handle.setPose), one step, then the frame drawn again at the same time (a step of 0 ms) while any part of the
// island still says it has detail coming (handle.pending(): Wyoming's sage and trees, the ground's windows), at most
// DRAIN times, then the screenshot (JPEG q95, the device pixels). The island's own time at the first and last frame
// is kept (handle.clock()), for a player that hands over to the live island at the film's time (page/intro.ts).
//
// WRITES to --out: f<nnnn>.jpg (the frames; removed after the encode unless --keep), meta.json (the keys, the path's
// numbers, each frame's pose as the page took it, the island's time, the address), sheet.jpg (--sheet frames at even
// times, --cols across, each with its time), and the films (--encode):
//   web     <name>-hevc-<h>.mp4 (x265 Main, hvc1, the frame's own size and half), <name>-avc-<h>.mp4 (x264 High at
//           level 5.1 or under: within 4096 x 2304, the aspect kept, and the half), each frame's sRGB as the page's own
//           picture (TONE below); <name>-first.avif and <name>-last.avif (the first and last frames, for a player's
//           poster and its hand-over)
//   master  <name>-master.mp4: x265 at CRF 14, the whole frame, for the photography film's edit
// --ss <k>: supersampled: the page drawn at k times --dpr (max detail lets the engine draw past 2 a CSS px: engine.ts)
// and each frame scaled down to --dpr's pixels (lanczos) before it is saved.
// --publish intro: the web films and the first and last stills copied to site/public/_islands/<id>/intro/ (gitignored,
// like the fallback's: copy them to main's), and the island's entry in site/src/islands/page/intros.json written
// (committed): the start and end lines, the length, the films with their codecs and heights, the island's time at the
// last frame and what it keeps with it (handle.clockState: page/intro.ts hands over to the live island there).
// Needs ffmpeg (libx264, libx265) on the PATH and the site's sharp.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, quietPause, sleep } from '../page-checks/cdp.mjs';
import { ISLANDS_HREF } from './islands-href.mjs';
import { flight, formatLine, parseLine, samplePath } from './flight-path.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sharp = createRequire(join(ROOT, 'site', 'package.json'))('sharp');

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const all = (name) => argv.flatMap((a, i) => (a === `--${name}` ? [argv[i + 1]] : []));
const flag = (name) => argv.includes(`--${name}`);

/** Each island's shipping address on the islands page (as fallback-capture.mjs's ADDRESS). */
const ADDRESS = { abisko: '&cut=shore100', australia: '', 'sand-to-sea': '&extent=cb&plants=kit', 'high-places': '', 'holy-cities': '', wyoming: '' };
const base = opt('base', 'http://127.0.0.1:4890').replace(/\/$/, '');
const id = opt('island');
if (!id || !(id in ADDRESS)) { console.error(`--island one of ${Object.keys(ADDRESS).join(', ')}`); process.exit(2); }
const OUT = opt('out');
if (!OUT) { console.error('--out <dir>'); process.exit(2); }
// --splice <a>-<b>: frames a to b of the master kept in --out drawn again (Jack, October 30: redraw only from where the fix shows, rather than record the whole flight again): its
// keys, window, rate, path and address as its meta.json has them (--extra added to the address: the fix), the island's
// clock set so each frame's time is the master's (handle.setClock: meta.clock.first is the time before frame 0's step),
// written to <out>/splice-<a>-<b>/ with the master's frame numbers, and each frame's pose checked against the master's.
// splice.mjs then checks the seam and lays them in; --encode-only cuts the renditions again.
const SPLICE = opt('splice') ? opt('splice').split('-').map(Number) : null;
const WAS = SPLICE ? JSON.parse(readFileSync(join(OUT, 'meta.json'), 'utf8')) : null;
const [W, H] = WAS ? WAS.window : opt('window', '2400x1200').split('x').map(Number);
const DPR = WAS ? WAS.dpr : Number(opt('dpr', 2));
const SS = Number(opt('ss', 1));
const FPS = WAS ? WAS.fps : Number(opt('fps', 60));
const DETAIL = opt('detail', 'max');
const WARM = Number(opt('warm', 3));
const EXTRA = opt('extra', '');
const ENCODE = opt('encode', 'web').split(',').filter(Boolean);
const NAME = opt('name', 'flight');
/** --cap <MiB>: every rendition over it made again under it (encode, renditions); Pages' limit is 25 */
const CAP = opt('cap') ? Math.floor(Number(opt('cap')) * 2 ** 20) - 65536 : 0;
/** The most times a frame is drawn again at its own time for detail still coming (handle.pending). */
const DRAIN = 240;
/** ...and for at most this many ms of wall time a frame. */
const DRAIN_MS = 20000;
const keys = (WAS && !all('key').length ? WAS.keys.map((k) => (k.at ? `${k.line}@${k.at}` : k.line)) : all('key')).map((k) => {
  const m = /^(.*?)(?:@(\d*\.?\d+))?$/.exec(k.trim());
  return { ...parseLine(m[1]), ...(m[2] ? { at: Number(m[2]) } : {}) };
});
if (keys.length < 2 && !flag('no-capture') && opt('publish') !== 'renditions') { console.error('two --key lines at least'); process.exit(2); }
for (const k of keys) if (k.island && k.island !== id) { console.error(`a key names ${k.island}, not ${id}`); process.exit(2); }
const secs = opt('secs') ? Number(opt('secs')) : null;
const pathOpts = WAS ? WAS.opts : { secs, fps: FPS, ramp: Number(opt('ramp', 0.3)), pace: opt('pace', 'height'), minH: Number(opt('min-h', 20)), lead: Number(opt('lead', 0)), tail: Number(opt('tail', 0)) };

/** In the page before anything runs (fallback-capture.mjs's SHIM): requestAnimationFrame and performance.now as usual
 *  until __fc.start(), then callbacks wait for __fc.step(ms), which advances the clock and runs them with its time
 *  (step(0) runs them again at the same time: the engine draws the frame again with dt 0). */
const SHIM = `(() => {
  const rRAF = window.requestAnimationFrame.bind(window), rCAF = window.cancelAnimationFrame.bind(window), rNow = performance.now.bind(performance);
  let manual = false, fake = 0, seq = 0;
  const q = new Map(), ids = new Map();
  window.requestAnimationFrame = (cb) => {
    const id = ++seq;
    if (manual) { q.set(id, cb); return id; }
    ids.set(id, rRAF((t) => { ids.delete(id); if (manual) q.set(id, cb); else cb(t); }));
    return id;
  };
  window.cancelAnimationFrame = (id) => { q.delete(id); const r = ids.get(id); if (r !== undefined) { rCAF(r); ids.delete(id); } };
  performance.now = () => (manual ? fake : rNow());
  window.__fc = {
    start() { fake = rNow(); manual = true; },
    step(ms) { fake += ms; const run = [...q.values()]; q.clear(); for (const cb of run) { try { cb(fake); } catch (e) { console.error(e); } } return run.length; },
  };
})();`;
/** Everything but the island's host hidden, in its place (the words keep the band the page frames the island by). */
const HIDE = `body * { visibility: hidden !important; } #island, #island * { visibility: visible !important; } #island img, #island video { visibility: hidden !important; } [data-poster-ground] { display: none !important; } html, body { background: #000 !important; }`;

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const FRAMES = SPLICE ? join(OUT, `splice-${SPLICE[0]}-${SPLICE[1]}`) : OUT;
const fname = (i) => join(FRAMES, `f${String(i).padStart(4, '0')}.jpg`);

async function capture() {
  rmSync(FRAMES, { recursive: true, force: true });
  mkdirSync(FRAMES, { recursive: true });
  const { page, close } = await launch({ width: W, height: H, dpr: DPR * SS, prefix: 'flight-' });
  const problems = [];
  page.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
    else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240));
  });
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR * SS, mobile: false });
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `${SHIM}(() => {
        const add = () => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(HIDE)}; (document.head || document.documentElement).appendChild(s); };
        if (document.documentElement) add();
        else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true });
      })();`,
    });
    const eye = encodeURIComponent(formatLine(id, { ...keys[0], fov: keys[0].fov ?? 30 }));
    const url = WAS ? `${base}${WAS.address}${EXTRA}` : `${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}&live=1&tier=0&poster=0&widest=off&eye=${eye}${DETAIL === 'max' ? '&detail=max' : ''}${EXTRA}`;
    await page.send('Page.navigate', { url });
    const t0 = Date.now();
    let s = null;
    for (let i = 0; i < 3600; i++) {
      await sleep(50);
      s = await page.ev('(() => { const h = window.__island && __island.handle; if (h) h.ctx.rig.drift = false; return window.__islandsPage ? __islandsPage.state() : null; })()');
      if (s && s.up && s.mounted && s.awake === s.wanted && !s.running) break;
    }
    if (!s?.up) throw new Error(`${id}: the island did not come up (${JSON.stringify(s)})`);
    const upMs = Date.now() - t0;
    console.log(`${id}: up in ${(upMs / 1000).toFixed(1)} s at ${url.slice(base.length)}`);
    // what the engine says it is drawing
    const info = await page.ev(`(() => { const i = __island.handle.info(); return { tier: i.tier, canvas: i.canvas, pixelRatio: i.pixelRatio, shadowMap: i.shadowMap, antialias: i.antialias, detail: __island.handle.detail ? __island.handle.detail() : null }; })()`);
    console.log(`${id}: ${JSON.stringify(info)}`);
    // the ground under the path, for its pace and its clearance: the land, or the sea's still level over it
    const samples = samplePath(keys, 1500);
    const ground = await page.ev(`(() => { const c = __island.handle.ctx, w = c.def.water ? c.def.water.level : -Infinity; return ${JSON.stringify(samples.map((p) => [r4(p.eye[0]), r4(p.eye[2])]))}.map(([x, z]) => Math.max(c.heightAt(x, z), w)); })()`);
    if (!Array.isArray(ground)) throw new Error(`the ground: ${JSON.stringify(ground)}`);
    const path = flight(keys, samples, ground, pathOpts);
    console.log(`${id}: path ${JSON.stringify(path.stats)}`);
    if (path.stats.lowestClearance && path.stats.lowestClearance.m < 5) console.warn(`${id}: the path comes within ${path.stats.lowestClearance.m} m of the ground at ${path.stats.lowestClearance.at}`);
    // the clock taken over; the island warmed at the first pose
    const set = (p) => `__island.setPose(${JSON.stringify({ eye: p.eye.map((x) => Math.round(x * 1e4) / 1e4), heading: Math.round(p.heading * 1e4) / 1e4, pitch: Math.round(p.pitch * 1e4) / 1e4, fov: Math.round(p.fov * 1e4) / 1e4 })})`;
    const stepMs = 1000 / FPS;
    // the clock taken over, then one real frame drawn (a small screenshot), as fallback-capture.mjs's startClock
    // (b16939a8): headless Chrome makes no frame until something asks, so the engine's animation frame asked for before
    // the clock was taken waited for the first screenshot, the warm steps ran nothing, frame 0 was the frame drawn
    // before the clock was taken and frame 1's step took the engine's capped 0.1 s of island time
    await page.ev('__fc.start()');
    await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 10, clip: { x: 0, y: 0, width: 8, height: 8, scale: 1 } });
    const [i0, i1] = SPLICE ?? [0, path.frames.length - 1];
    if (SPLICE && (path.frames.length !== WAS.frames.length || i1 >= path.frames.length)) throw new Error(`the path has ${path.frames.length} frames (the master ${WAS.frames.length}): ${i0}-${i1}?`);
    await page.ev(set(path.frames[i0]));
    // (a macrotask between draws, so a fetch, a worker's answer or an idle callback can land; at most DRAIN_MS of wall time)
    const drain = `(async () => { const h = __island.handle, t0 = Date.now(); let k = 0; while (k < ${DRAIN} && Date.now() - t0 < ${DRAIN_MS} && h.pending && h.pending() > 0) { await new Promise((r) => setTimeout(r, k < 4 ? 0 : 20)); h.ctx.requestFrame(); __fc.step(0); k++; } return { k, left: h.pending ? h.pending() : 0 }; })()`;
    for (let i = 0; i < Math.round(WARM * FPS); i++) await page.ev(`__fc.step(${stepMs})`);
    const warmed = await page.ev(drain);
    console.log(`${id}: warmed ${WARM} s at the first pose, then ${warmed.k} draws for detail (${warmed.left} left); ${JSON.stringify(await page.ev('__island.handle.detail ? __island.handle.detail() : null'))}`);
    const frames = [];
    let drained = 0, worstLeft = 0;
    const tRec = Date.now();
    // (a splice: the island's time before frame i0's step as the master's was: its first plus i0 steps)
    if (SPLICE) await page.ev(`__island.handle.setClock(${WAS.clock.first + i0 / FPS}, ${JSON.stringify(WAS.clock.state ?? null)})`);
    const clock0 = await page.ev('__island.handle.clock ? __island.handle.clock() : null');
    let poseOff = 0;
    for (let i = i0; i <= i1; i++) {
      await quietPause(); // (a timing on the GPU: nothing drawn until it ends; the clock is stepped, so nothing is lost)
      const p = path.frames[i];
      const got = await page.ev(`(() => { ${set(p)}; __fc.step(${stepMs}); return __island.pose(); })()`);
      if (got?.__error) throw new Error(`frame ${i}: ${got.__error}`);
      const d = await page.ev(drain);
      drained += d.k;
      worstLeft = Math.max(worstLeft, d.left);
      // (q92 over 16 MP: a busy 7680 x 2880 frame at q95 neared the DevTools socket's 16 MB)
      const shot = await Promise.race([page.send('Page.captureScreenshot', { format: 'jpeg', quality: W * H * DPR * DPR * SS * SS > 16e6 ? 92 : 95 }), sleep(90000).then(() => null)]);
      if (!shot?.data) throw new Error(`frame ${i}: no screenshot in 90 s`);
      if (SS > 1) await sharp(Buffer.from(shot.data, 'base64')).resize(W * DPR, H * DPR, { kernel: 'lanczos3' }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(fname(i));
      else writeFileSync(fname(i), Buffer.from(shot.data, 'base64'));
      frames.push({ t: Math.round(p.t * 1e4) / 1e4, eye: got.eye.map((x) => Math.round(x * 1000) / 1000), heading: r4(got.heading), pitch: r4(got.pitch), fov: r4(got.fov) });
      if (SPLICE) { const f = frames[frames.length - 1], m = WAS.frames[i]; poseOff = Math.max(poseOff, Math.hypot(...f.eye.map((x, k) => x - m.eye[k])), Math.abs(f.heading - m.heading), Math.abs(f.pitch - m.pitch), Math.abs(f.fov - m.fov)); }
      if (i % 30 === 0) console.log(`${id}: frame ${i} / ${path.frames.length - 1}, ${((Date.now() - tRec) / 1000).toFixed(0)} s`);
    }
    const clock1 = await page.ev('__island.handle.clock ? __island.handle.clock() : null');
    if (SPLICE) {
      const sp = { from: i0, to: i1, made: new Date().toISOString(), address: url.slice(base.length), clock: { first: clock0, last: clock1, master: WAS.clock.first + (i1 + 1) / FPS }, poseOff: Math.round(poseOff * 1e4) / 1e4, drain: { extraDraws: drained, worstLeft }, problems: [...new Set(problems)] };
      writeFileSync(join(FRAMES, 'splice.json'), JSON.stringify(sp, null, 1) + '\n');
      console.log(`${id}: frames ${i0} to ${i1} again into ${FRAMES}; clock ${clock0?.toFixed?.(4)} to ${clock1?.toFixed?.(4)} (the master's ${sp.clock.master.toFixed(4)} after ${i1}); poses within ${sp.poseOff} of the master's${sp.problems.length ? `; problems: ${sp.problems.slice(0, 3).join(' | ')}` : ''}`);
      return sp;
    }
    // what the island keeps with its clock (a morning's minute: handle.clockState), at the last frame
    const state1 = await page.ev('__island.handle.clockState ? __island.handle.clockState() : null');
    const meta = {
      island: id, made: new Date().toISOString(), address: url.slice(base.length), window: [W, H], dpr: DPR, ss: SS, fps: FPS, detail: DETAIL, info,
      keys: keys.map((k) => ({ line: formatLine(id, { ...k, fov: k.fov ?? 30 }), ...(k.at ? { at: k.at } : {}) })), path: path.stats, opts: pathOpts,
      clock: { first: clock0, last: clock1, state: state1 }, drain: { extraDraws: drained, worstLeft }, upMs, msPerFrame: Math.round((Date.now() - tRec) / path.frames.length),
      problems: [...new Set(problems)], frames,
    };
    writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 1) + '\n');
    console.log(`${id}: ${frames.length} frames, ${meta.msPerFrame} ms a frame, ${drained} extra draws for detail (worst left ${worstLeft}), clock ${clock0?.toFixed?.(3)} to ${clock1?.toFixed?.(3)}${meta.problems.length ? `\n  problems: ${meta.problems.slice(0, 4).join(' | ')}` : ''}`);
    return meta;
  } finally {
    await close();
  }
}

/** A sheet of n frames at even times, `cols` across, each with its time. */
async function sheet(meta, n, cols) {
  const count = meta.frames.length;
  const pick = [...new Set(Array.from({ length: n }, (_, k) => Math.round((k * (count - 1)) / Math.max(1, n - 1))))];
  const tw = 640, th = Math.round((tw * meta.window[1]) / meta.window[0]);
  const rows = Math.ceil(pick.length / cols);
  const tiles = await Promise.all(pick.map(async (i, k) => {
    const label = Buffer.from(`<svg width="${tw}" height="${th}"><rect x="8" y="${th - 34}" width="150" height="26" rx="3" fill="rgba(0,0,0,0.6)"/><text x="16" y="${th - 15}" font-family="Menlo, monospace" font-size="16" fill="#fff">${meta.frames[i].t.toFixed(2)} s  #${i}</text></svg>`);
    const img = await sharp(fname(i)).resize(tw, th).composite([{ input: label }]).jpeg({ quality: 82 }).toBuffer();
    return { input: img, left: (k % cols) * (tw + 4), top: Math.floor(k / cols) * (th + 4) };
  }));
  const out = join(OUT, 'sheet.jpg');
  await sharp({ create: { width: cols * (tw + 4) - 4, height: rows * (th + 4) - 4, channels: 3, background: '#111' } }).composite(tiles).jpeg({ quality: 84 }).toFile(out);
  return out;
}

const even = (x) => 2 * Math.round(x / 2);
/** RENDITIONS (flight28, Jack's screens: ultrawide, 4K, 1080p and 1440p, each at its own aspect ratio without stretching). A
 *  window never stretches or letterboxes a film: it takes a rendition whose aspect is at least its own, fitted by its
 *  height (object-fit cover), so it crops only the sides, as the live lens does (a vertical field of view: camera.ts).
 *  The buckets are the widest window each serves: 16 (16:9, and every narrower window, portrait too), 27 (8:3: 21:9
 *  screens, whose windows with the browser's bar are 2.4 to 2.65) and 40 (4:1: 32:9 screens, 3.56 full screen and 3.85
 *  to 3.96 in a window). Heights are device px of the window's canvas (CSS height times its pixels, at most 2), so a
 *  window draws its rendition at no more than 1.12x (intro-films.ts MAX_UP), and 20 (2:1) for H.264 alone (below): 1080 (1080p at 1x), 1440 (1440p at 1x),
 *  2160 (4K at 1x, 1080 at 2x), 2880 (1440 at 2x: a 5K, a Studio Display; a Pro Display XDR's 3184 at 1.11x). HEVC
 *  where the browser plays it (Safari, iOS, Chrome on a Mac, Chrome and Edge on Windows with the hardware), else H.264,
 *  which stops at 4096 x 2304 and level 5.2's rate (avcFits). Each master serves the buckets no wider than itself
 *  (--buckets): 7680 x 2880 (3840 x 1440 at 2) the 16 and 27, 7680 x 1920 (3840 x 960 at 2) the 40. Recorded at 60 fps
 *  (60, 120 and 240 Hz screens hold each frame 1, 2 or 4 refreshes) and 72 (144 Hz: 2 each; 60 fps there is 2, 3, 2,
 *  2, 3 and judders). intro-cover.mjs lists which windows take which. */
const BUCKETS = { 16: 16 / 9, 20: 2, 27: 8 / 3, 40: 4 };
// (November 5, speed: HEVC at 1080 too, for 16:9 and 8:3, so a 1080p laptop with a hardware HEVC decoder takes 2 or 3.1
// million pixels a frame instead of 3.7 or 5.5, and the ladder's lightest rung (intro-films.ts filmLadder) is a third the
// bytes of H.264's; made for the six islands of October 30 from their 8:3 2880 renditions by
// Portfolio/builds/speed-2026-11-05/tiers/encode-1080.sh, a CRF 31 film encoded again at 31, smeared: since November 6
// from the frames, as every rendition)
const RENDITIONS = [
  ['hevc', 16, 2880], ['hevc', 16, 2160], ['hevc', 16, 1440], ['hevc', 16, 1080], ['avc', 16, 2160], ['avc', 16, 1440], ['avc', 16, 1080],
  // (20, 2:1, H.264 only: a 4K screen's window with the browser's bar is 1.87 to 1.98, past 16:9, and H.264's 8:3 stops at
  // 1536 high; at 60 fps only, 72 being past level 5.2)
  ['avc', 20, 2048],
  ['hevc', 27, 2880], ['hevc', 27, 2160], ['hevc', 27, 1440], ['hevc', 27, 1080], ['avc', 27, 1440], ['avc', 27, 1080],
  ['hevc', 40, 1920], ['hevc', 40, 1440], ['avc', 40, 1024],
];
/** THE TONE (as wyfilm-capture.mjs's): Chrome on a Mac and the Mac's own video path show a BT.709 HEVC film as gamma
 *  1.961 into sRGB, so each frame's sRGB goes to that curve first (at 16 bits) and the film lands on the page's own
 *  picture. The H.264 films carry the sRGB transfer in the stream instead (fallback-capture.mjs's x264). */
const E = 'if(lte(val/65535\\,0.04045)\\,val/65535/12.92\\,pow((val/65535+0.055)/1.055\\,2.4))';
const TONE = `65535*pow(${E}\\,1/1.961)`;
function encode(meta) {
  const pattern = join(OUT, 'f%04d.jpg');
  const Wd = meta.window[0] * meta.dpr, Hd = meta.window[1] * meta.dpr;
  const files = [];
  const run = (file, args, codec, w, h) => {
    const a = Date.now();
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(meta.fps), '-i', pattern, ...args, '-an', '-movflags', '+faststart', join(OUT, file)], { stdio: 'inherit' });
    const bytes = statSync(join(OUT, file)).size;
    // the codec string a player asks canPlayType about (wyfilm-capture.mjs's): HEVC Main at level 4.1, 5.1 or 6.1 by
    // the frame's size; H.264 High at 4.2 or 5.1
    const px = w * h, hl = px <= 2228224 ? 123 : px <= 8912896 ? 153 : 183;
    const mime = codec === 'hevc' ? `video/mp4; codecs="hvc1.1.6.L${hl}.B0"` : `video/mp4; codecs="avc1.6400${avcLevel(w, h, meta.fps).toString(16)}"`;
    files.push({ file, codec, w, h, bytes, mime });
    console.log(`${file}: ${(bytes / 1e6).toFixed(2)} MB, ${((Date.now() - a) / 1000).toFixed(0)} s`);
  };
  // KEYFRAMES (November 6): one, the first frame's IDR, in a film up to 12 s. A keyframe every 4 s (keyint fps * 4) put
  // one on frame 240 of a 241-frame intro (288 of 289 at 72 fps): the last frame, held at the hand-over, an I-frame after
  // the P- and B-frames before it (ffprobe pict_type I at 1 and 241), a small step in the picture just as it comes to rest
  // (verify-october, site-r3-ha5). A longer film keeps a keyframe every 4 s for seeking.
  const KEYINT = meta.frames.length <= meta.fps * 12 ? meta.frames.length + 1 : meta.fps * 4;
  const hevc = (w, h, crf, preset = 'slow') => [
    '-vf', `scale=${w}:${h}:flags=lanczos,format=rgb48le,lutrgb=r='${TONE}':g='${TONE}':b='${TONE}',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx265', '-preset', preset, '-crf', String(crf), '-tag:v', 'hvc1', '-x265-params', `log-level=error:keyint=${KEYINT}:no-sao=1:psy-rd=2.5:psy-rdoq=4.0:aq-mode=3`,
    '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  ];
  const avc = (w, h, crf) => [
    '-vf', `scale=${w}:${h}:flags=lanczos,format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slower', '-crf', String(crf), '-profile:v', 'high', '-level:v', (avcLevel(w, h, meta.fps) / 10).toFixed(1), '-g', String(KEYINT), '-pix_fmt', 'yuv420p',
    '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=13:matrix_coefficients=1:video_full_range_flag=0',
    '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-color_range', 'tv',
  ];
  if (ENCODE.includes('web')) {
    const hc = Number(opt('hevc-crf', 28)), ac = Number(opt('avc-crf', 24));
    run(`${NAME}-hevc-${Hd}.mp4`, hevc(Wd, Hd, hc), 'hevc', Wd, Hd);
    run(`${NAME}-hevc-${even(Hd / 2)}.mp4`, hevc(even(Wd / 2), even(Hd / 2), hc), 'hevc', even(Wd / 2), even(Hd / 2));
    // H.264: within 4096 x 2304 and level 5.1's 36,864 macroblocks a frame
    const fit = Math.min(1, 4096 / Wd, 2304 / Hd, Math.sqrt((36864 * 256) / (Wd * Hd)));
    const ah = even(Hd * fit);
    run(`${NAME}-avc-${ah}.mp4`, avc(even(Wd * fit), ah, ac), 'avc', even(Wd * fit), ah);
    run(`${NAME}-avc-${even(Hd / 2)}.mp4`, avc(even(Wd / 2), even(Hd / 2), ac), 'avc', even(Wd / 2), even(Hd / 2));
  }
  if (ENCODE.includes('master')) run(`${NAME}-master.mp4`, hevc(Wd, Hd, Number(opt('master-crf', 14)), 'medium'), 'master', Wd, Hd);
  if (ENCODE.includes('renditions')) {
    // RENDITIONS: this master's buckets (--buckets), each its centre crop at the bucket's aspect, scaled down to each
    // height the master holds (never up), within each codec's limits at this frame rate
    // (CRF 31 and 26: at 26 and 23 the 4 s flight's 2880-high film was 25.7 MB, 51 Mbit/s, too heavy to come before the
    // island does. The last END_N frames, the one held at the hand-over and its two before, at QP END_Q: a longer zone
    // cost 8 MB at 5K, the sea moving in every frame of it)
    // ONE TO ONE (November 6; Jack, November 5, on his 1080p monitor at 1x: "the video itself ... Certainly lower
    // resolution ... looks somehow worse than the actual world itself"): the renditions 1440 high and under are what a 1x
    // screen shows at about a film pixel a screen pixel (a 1080p window takes the 8:3 1080 at 0.9x, a 1440p one the 1440),
    // where CRF 31's smear is a screen pixel wide, not half of one as at 2x. They are made at ONE_X: HEVC 22 at 1080 and
    // under, 24 at 1440; H.264 21 and 22. Measured on Mallorca's 8:3 1080 from its frames (VMAF at the film's own size,
    // against the same frames unencoded): HEVC CRF 31 85 (3.1 MB), 26 94 (7.0), 24 96 (9.7), 22 97.5 (13.3); H.264 26 87
    // (6.2), 22 94 (11.2), 20 96 (15.1). The 2x tiers stay at --hevc-crf and --avc-crf: at 28 the 16:9 2880 is 26 MB
    // (VMAF 89; 31's 83 at 14 MB), which a 100 Mbit/s link brings too late to play (page/intro.ts SLOW LINKS).
    const hc = Number(opt('hevc-crf', 31)), ac = Number(opt('avc-crf', 26));
    const ONE_X = { hevc: [22, 24], avc: [21, 22] };
    const crfOf = (codec, h) => (h > 1440 ? (codec === 'hevc' ? hc : ac) : ONE_X[codec][h <= 1080 ? 0 : 1]);
    const n = meta.frames.length, END_N = Math.min(n, 3), END_Q = 22;
    const zone = `zones=${n - END_N},${n - 1},q=${END_Q}`;
    const buckets = opt('buckets', '16,21,32').split(',').map(Number);
    for (const [codec, b, h] of RENDITIONS) {
      if (!buckets.includes(b)) continue;
      const a = BUCKETS[b];
      if (Wd / Hd < a - 1e-3 || Hd < h) continue;
      const w = even(h * a);
      if (codec === 'avc' && !avcFits(w, h, meta.fps)) continue;
      const cw = even(Hd * a), x0 = even((Wd - cw) / 2);
      const crop = `crop=${cw}:${Hd}:${x0}:0,`;
      const args = codec === 'hevc' ? hevc(w, h, crfOf(codec, h)) : avc(w, h, crfOf(codec, h));
      args[1] = crop + args[1];
      if (codec === 'hevc') { const i = args.indexOf('-x265-params'); args[i + 1] += `:${zone}`; } else args.push('-x264-params', zone);
      const file = `${NAME}-${codec}-${b}-${h}-${meta.fps}.mp4`;
      run(file, args, codec, w, h);
      // (a ONE_X rendition over Pages' 25 MiB is made again 2 CRF higher until it is not: one over would be passed over
      // for a lighter one where no media host serves it, lib/media.ts)
      // --cap (November 22, the launch walk: no media host is set up, so a published build passes every rendition over
      // 25 MiB for the next one down, and his laptop took Wyoming's 16:9 2160 stretched to 2400 high): any rendition,
      // at any height, over Pages' limit is made again at the least CRF, in steps of half a CRF, that brings it under,
      // so the window gets the rendition it is meant to at the most bytes it can be served at.
      if (CAP && files[files.length - 1].bytes > CAP) {
        const enc = (crf) => {
          files.pop();
          const again = codec === 'hevc' ? hevc(w, h, crf) : avc(w, h, crf);
          again[1] = crop + again[1];
          if (codec === 'hevc') { const i = again.indexOf('-x265-params'); again[i + 1] += `:${zone}`; } else again.push('-x264-params', zone);
          console.log(`${file}: over ${(CAP / 2 ** 20).toFixed(2)} MiB, at CRF ${crf}`);
          run(file, again, codec, w, h);
          return files[files.length - 1].bytes;
        };
        // the next CRF from the last two sizes' slope (log bytes against CRF; 6 CRF a halving to begin), the gap then
        // closed to half a CRF
        let over = crfOf(codec, h), under = null, kept = null, pts = [[over, Math.log2(files[files.length - 1].bytes)]];
        for (let k = 0; k < 10 && (under === null || under - over > 0.5); k++) {
          const [c1, l1] = pts[pts.length - 1], [c0, l0] = pts.length > 1 ? pts[pts.length - 2] : [c1 - 6, l1 + 1];
          const per = c1 !== c0 && l0 !== l1 ? (c1 - c0) / (l0 - l1) : 6;
          let next = Math.round((c1 + Math.min(12, Math.max(-12, per * (l1 - Math.log2(CAP * 0.97))))) * 2) / 2;
          next = Math.max(next, over + 0.5);
          if (under !== null) next = Math.min(next, under - 0.5);
          const bytes = enc(next);
          pts.push([next, Math.log2(bytes)]);
          if (bytes > CAP) over = next; else if (under === null || next < under) { under = next; kept = { crf: next }; }
        }
        // the kept CRF last on disk
        if (kept && files[files.length - 1].bytes > CAP) enc(kept.crf);
        files[files.length - 1].crf = under;
      }
      for (let crf = crfOf(codec, h) + 2; !CAP && h <= 1440 && files[files.length - 1].bytes > 25 * 2 ** 20 && crf <= crfOf(codec, h) + 8; crf += 2) {
        files.pop();
        const again = codec === 'hevc' ? hevc(w, h, crf) : avc(w, h, crf);
        again[1] = crop + again[1];
        if (codec === 'hevc') { const i = again.indexOf('-x265-params'); again[i + 1] += `:${zone}`; } else again.push('-x264-params', zone);
        console.log(`${file}: over 25 MiB, at CRF ${crf}`);
        run(file, again, codec, w, h);
      }
      Object.assign(files[files.length - 1], { bucket: b, aspect: Math.round(a * 1e4) / 1e4, fps: meta.fps });
      // LITE (November 6): the HEVC 1080s again at --hevc-crf, for a link too slow for the ONE_X one (page/intro.ts
      // SLOW LINKS, intro-films.ts liteOf): a 1080p window's ladder is that one rung
      if (codec === 'hevc' && h === 1080) {
        const lite = hevc(w, h, hc);
        lite[1] = crop + lite[1];
        const i = lite.indexOf('-x265-params');
        lite[i + 1] += `:${zone}`;
        run(file.replace(/\.mp4$/, '-lite.mp4'), lite, codec, w, h);
        Object.assign(files[files.length - 1], { bucket: b, aspect: Math.round(a * 1e4) / 1e4, fps: meta.fps, lite: true });
      }
    }
  }
  return files;
}

/** The least H.264 level (times ten) for w x h at fps: 4.2 (8,704 macroblocks a frame, 522,240 a second), 5.1 (36,864;
 *  983,040), 5.2 (36,864; 2,073,600). */
const avcLevel = (w, h, fps) => {
  const mb = Math.ceil(w / 16) * Math.ceil(h / 16);
  return mb <= 8704 && mb * fps <= 522240 ? 42 : mb * fps <= 983040 ? 51 : 52;
};
/** Whether H.264 High can carry w x h at fps (level 5.2: at most 4096 x 2304, 36,864 macroblocks a frame and 2,073,600
 *  a second; decoders past 5.2 are not to be counted on). */
const avcFits = (w, h, fps) => w <= 4096 && h <= 2304 && Math.ceil(w / 16) * Math.ceil(h / 16) <= 36864 && Math.ceil(w / 16) * Math.ceil(h / 16) * fps <= 2073600;

async function stills(meta) {
  const out = [];
  for (const [which, i] of [['first', 0], ['last', meta.frames.length - 1]]) {
    const file = `${NAME}-${which}.avif`;
    await sharp(fname(i)).avif({ quality: 70, effort: 6 }).toFile(join(OUT, file));
    out.push({ file, bytes: statSync(join(OUT, file)).size });
  }
  return out;
}

/** --publish renditions --masters <dir>,<dir>: every master's renditions to the island's intro folder and its entry in
 *  intros.json (page/intro.ts): the flight's lines and length, each film (codec, bucket, size, fps, bytes, the codec
 *  string) with its master's island clock and kept state at the last frame (each master is its own run), and a
 *  48 x 27 sketch of the first frame for the page's first paint. */
async function publishRenditions(dirs) {
  const dir = join(ROOT, 'site', 'public', '_islands', id, 'intro');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const metas = dirs.map((d) => ({ d, m: JSON.parse(readFileSync(join(d, 'meta.json'), 'utf8')) }));
  const films = [], masters = {};
  const h = createHash('sha1');
  for (const { d, m } of metas) {
    const key = `${m.window[0] * m.dpr}x${m.window[1] * m.dpr}-${m.fps}`;
    masters[key] = { fps: m.fps, size: [m.window[0] * m.dpr, m.window[1] * m.dpr], clock: m.clock.last, state: m.clock.state ?? null, made: m.made };
    for (const f of m.films.filter((x) => x.bucket)) {
      copyFileSync(join(d, f.file), join(dir, f.file));
      h.update(readFileSync(join(dir, f.file)));
      films.push({ file: f.file, codec: f.codec, bucket: f.bucket, aspect: f.aspect, w: f.w, h: f.h, fps: f.fps, bytes: f.bytes, mime: f.mime, master: key, ...(f.lite ? { lite: true } : {}) });
    }
  }
  const m0 = metas[0];
  const first = join(m0.d, 'f0000.jpg');
  const tiny = existsSync(first) ? `data:image/webp;base64,${(await sharp(first).resize(48, 27, { fit: 'cover' }).webp({ quality: 50 }).toBuffer()).toString('base64')}` : null;
  const path = join(ROOT, 'site', 'src', 'islands', 'page', 'intros.json');
  const all = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  const fr = m0.m;
  all[id] = {
    start: fr.keys[0].line, end: fr.keys[fr.keys.length - 1].line, s: Math.round(((fr.frames.length - 1) / fr.fps) * 1000) / 1000, detail: fr.detail,
    masters, films: films.sort((a, b) => a.codec.localeCompare(b.codec) || a.bucket - b.bucket || a.h - b.h || a.fps - b.fps),
    tiny, v: h.digest('hex').slice(0, 8), made: new Date().toISOString(),
  };
  writeFileSync(path, JSON.stringify(all, null, 1) + '\n');
  console.log(`published ${films.length} films (${(films.reduce((t, f) => t + f.bytes, 0) / 1e6).toFixed(1)} MB) to ${dir} and ${path} (v ${all[id].v})`);
  for (const f of films) console.log(`  ${f.file}: ${f.w} x ${f.h}, ${(f.bytes / 1e6).toFixed(2)} MB`);
}

/** --publish intro: the web films and stills to the island's intro folder, its entry in intros.json (page/intro.ts). */
function publish(meta) {
  const dir = join(ROOT, 'site', 'public', '_islands', id, 'intro');
  mkdirSync(dir, { recursive: true });
  const web = meta.films.filter((f) => f.codec === 'hevc' || f.codec === 'avc');
  if (!web.length || meta.stills.length < 2) throw new Error('--publish intro needs --encode web');
  for (const f of [...web, ...meta.stills]) copyFileSync(join(OUT, f.file), join(dir, f.file));
  const h = createHash('sha1');
  for (const f of [...web, ...meta.stills]) h.update(readFileSync(join(dir, f.file)));
  const path = join(ROOT, 'site', 'src', 'islands', 'page', 'intros.json');
  const all = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  const lead = Math.round((meta.opts.lead ?? 0) * meta.fps);
  all[id] = {
    start: meta.keys[0].line, end: meta.keys[meta.keys.length - 1].line, s: Math.round((meta.frames.length / meta.fps) * 1000) / 1000, fps: meta.fps,
    frame: meta.window, dpr: meta.dpr, lead, clock: meta.clock.last, state: meta.clock.state ?? null, detail: meta.detail,
    // narrowest first by codec, then by height
    films: web.map(({ file, codec, w, h: fh, bytes, mime }) => ({ file, codec, w, h: fh, bytes, mime })).sort((a, b) => (a.codec === b.codec ? a.h - b.h : a.codec === 'hevc' ? -1 : 1)),
    first: meta.stills[0].file, last: meta.stills[1].file, v: h.digest('hex').slice(0, 8), made: meta.made,
  };
  writeFileSync(path, JSON.stringify(all, null, 1) + '\n');
  console.log(`published to ${dir} and ${path} (v ${all[id].v})`);
}

if (opt('publish') === 'renditions') {
  await publishRenditions(opt('masters', OUT).split(','));
  process.exit(0);
}
if (SPLICE) { await capture(); process.exit(0); }
const meta = flag('no-capture') ? JSON.parse(readFileSync(join(OUT, 'meta.json'), 'utf8')) : await capture();
const sheetFile = flag('no-capture') && !existsSync(fname(0)) ? join(OUT, 'sheet.jpg') : await sheet(meta, Number(opt('sheet', 30)), Number(opt('cols', 6)));
console.log(`sheet: ${sheetFile}`);
meta.films = ENCODE.length ? encode(meta) : [];
meta.stills = ENCODE.includes('web') ? await stills(meta) : [];
writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 1) + '\n');
if (opt('publish') === 'intro') publish(meta);
if (!flag('keep') && ENCODE.length && !ENCODE.includes('renditions')) for (const f of readdirSync(OUT)) if (/^f\d{4}\.jpg$/.test(f)) rmSync(join(OUT, f));
if (!existsSync(sheetFile)) process.exit(1);
