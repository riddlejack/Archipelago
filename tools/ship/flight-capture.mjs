// An island flown through keyframes and recorded frame by frame (flight28, October 28, 2026): one tool for three of
// Jack's asks that day (docs/ideation/2026-10-28-photography-film-and-site.verbatim.md): the islands' intro flight
// (recorded beforehand, so its detail is never drawn low), smooth shots of the islands for his photography film (his camera moves through the movement system came out too fast and jerky), and every one of them at
// all the detail the engine can draw (however long the recording takes). Headless only, at device pixels, from a static build. The Enter films at max detail are fallback-capture.mjs's
// (--fps 60 --tag max --extra '&detail=max').
//
//   node tools/ship/flight-capture.mjs --island <id> --key '<line>' [--key '<line>[@<s>]' ...] --secs <s> --out <dir>
//        [--base http://127.0.0.1:4890] [--window 2400x1200] [--dpr 2] [--fps 60] [--ramp 0.3] [--pace height|metres]
//        [--min-h 20] [--lead <s>] [--tail <s>] [--detail max|live] [--warm 3] [--extra '&...'] [--encode web,master]
//        [--sheet 30] [--cols 6] [--name <file stem>] [--ss 1.5] [--publish intro] [--no-capture] [--keep]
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
// has it), ?live=1 (no picture in its place), ?tier=0 (the governor held at full pixels), ?eye= at the first key, and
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
import { launch, sleep } from '../page-checks/cdp.mjs';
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
const [W, H] = opt('window', '2400x1200').split('x').map(Number);
const DPR = Number(opt('dpr', 2));
const SS = Number(opt('ss', 1));
const FPS = Number(opt('fps', 60));
const DETAIL = opt('detail', 'max');
const WARM = Number(opt('warm', 3));
const EXTRA = opt('extra', '');
const ENCODE = opt('encode', 'web').split(',').filter(Boolean);
const NAME = opt('name', 'flight');
/** The most times a frame is drawn again at its own time for detail still coming (handle.pending). */
const DRAIN = 240;
/** ...and for at most this many ms of wall time a frame. */
const DRAIN_MS = 20000;
const keys = all('key').map((k) => {
  const m = /^(.*?)(?:@(\d*\.?\d+))?$/.exec(k.trim());
  return { ...parseLine(m[1]), ...(m[2] ? { at: Number(m[2]) } : {}) };
});
if (keys.length < 2 && !flag('no-capture')) { console.error('two --key lines at least'); process.exit(2); }
for (const k of keys) if (k.island && k.island !== id) { console.error(`a key names ${k.island}, not ${id}`); process.exit(2); }
const secs = opt('secs') ? Number(opt('secs')) : null;
const pathOpts = { secs, fps: FPS, ramp: Number(opt('ramp', 0.3)), pace: opt('pace', 'height'), minH: Number(opt('min-h', 20)), lead: Number(opt('lead', 0)), tail: Number(opt('tail', 0)) };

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
const fname = (i) => join(OUT, `f${String(i).padStart(4, '0')}.jpg`);

async function capture() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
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
    const url = `${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}&live=1&tier=0&poster=0&eye=${eye}${DETAIL === 'max' ? '&detail=max' : ''}${EXTRA}`;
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
    await page.ev('__fc.start()');
    await page.ev(set(path.frames[0]));
    // (a macrotask between draws, so a fetch, a worker's answer or an idle callback can land; at most DRAIN_MS of wall time)
    const drain = `(async () => { const h = __island.handle, t0 = Date.now(); let k = 0; while (k < ${DRAIN} && Date.now() - t0 < ${DRAIN_MS} && h.pending && h.pending() > 0) { await new Promise((r) => setTimeout(r, k < 4 ? 0 : 20)); h.ctx.requestFrame(); __fc.step(0); k++; } return { k, left: h.pending ? h.pending() : 0 }; })()`;
    for (let i = 0; i < Math.round(WARM * FPS); i++) await page.ev(`__fc.step(${stepMs})`);
    const warmed = await page.ev(drain);
    console.log(`${id}: warmed ${WARM} s at the first pose, then ${warmed.k} draws for detail (${warmed.left} left); ${JSON.stringify(await page.ev('__island.handle.detail ? __island.handle.detail() : null'))}`);
    const frames = [];
    let drained = 0, worstLeft = 0;
    const tRec = Date.now();
    const clock0 = await page.ev('__island.handle.clock ? __island.handle.clock() : null');
    for (let i = 0; i < path.frames.length; i++) {
      const p = path.frames[i];
      const got = await page.ev(`(() => { ${set(p)}; __fc.step(${stepMs}); return __island.pose(); })()`);
      if (got?.__error) throw new Error(`frame ${i}: ${got.__error}`);
      const d = await page.ev(drain);
      drained += d.k;
      worstLeft = Math.max(worstLeft, d.left);
      const shot = await Promise.race([page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 }), sleep(90000).then(() => null)]);
      if (!shot?.data) throw new Error(`frame ${i}: no screenshot in 90 s`);
      if (SS > 1) await sharp(Buffer.from(shot.data, 'base64')).resize(W * DPR, H * DPR, { kernel: 'lanczos3' }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(fname(i));
      else writeFileSync(fname(i), Buffer.from(shot.data, 'base64'));
      frames.push({ t: Math.round(p.t * 1e4) / 1e4, eye: got.eye.map((x) => Math.round(x * 1000) / 1000), heading: r4(got.heading), pitch: r4(got.pitch), fov: r4(got.fov) });
      if (i % 30 === 0) console.log(`${id}: frame ${i} / ${path.frames.length - 1}, ${((Date.now() - tRec) / 1000).toFixed(0)} s`);
    }
    const clock1 = await page.ev('__island.handle.clock ? __island.handle.clock() : null');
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
    const mime = codec === 'hevc' ? `video/mp4; codecs="hvc1.1.6.L${hl}.B0"` : `video/mp4; codecs="avc1.6400${px > 2228224 ? (meta.fps > 30 ? '34' : '33') : '2a'}"`;
    files.push({ file, codec, w, h, bytes, mime });
    console.log(`${file}: ${(bytes / 1e6).toFixed(2)} MB, ${((Date.now() - a) / 1000).toFixed(0)} s`);
  };
  const hevc = (w, h, crf, preset = 'slow') => [
    '-vf', `scale=${w}:${h}:flags=lanczos,format=rgb48le,lutrgb=r='${TONE}':g='${TONE}':b='${TONE}',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx265', '-preset', preset, '-crf', String(crf), '-tag:v', 'hvc1', '-x265-params', `log-level=error:keyint=${meta.fps * 4}:no-sao=1:psy-rd=2.5:psy-rdoq=4.0:aq-mode=3`,
    '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  ];
  const avc = (w, h, crf) => [
    '-vf', `scale=${w}:${h}:flags=lanczos,format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slower', '-crf', String(crf), '-profile:v', 'high', '-level:v', w * h > 2228224 ? (meta.fps > 30 ? '5.2' : '5.1') : '4.2', '-g', String(meta.fps * 4), '-pix_fmt', 'yuv420p',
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
  return files;
}

async function stills(meta) {
  const out = [];
  for (const [which, i] of [['first', 0], ['last', meta.frames.length - 1]]) {
    const file = `${NAME}-${which}.avif`;
    await sharp(fname(i)).avif({ quality: 70, effort: 6 }).toFile(join(OUT, file));
    out.push({ file, bytes: statSync(join(OUT, file)).size });
  }
  return out;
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

const meta = flag('no-capture') ? JSON.parse(readFileSync(join(OUT, 'meta.json'), 'utf8')) : await capture();
const sheetFile = await sheet(meta, Number(opt('sheet', 30)), Number(opt('cols', 6)));
console.log(`sheet: ${sheetFile}`);
meta.films = ENCODE.length ? encode(meta) : [];
meta.stills = ENCODE.includes('web') ? await stills(meta) : [];
writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 1) + '\n');
if (opt('publish') === 'intro') publish(meta);
if (!flag('keep') && ENCODE.length) for (const f of readdirSync(OUT)) if (/^f\d{4}\.jpg$/.test(f)) rmSync(join(OUT, f));
if (!existsSync(sheetFile)) process.exit(1);
