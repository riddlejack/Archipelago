// Checks for the islands page's fallback (site/src/islands/page/fallback.ts; its pictures: fallback-capture.mjs).
// Headless only (cdp.mjs), on a static build. islands-ship-r6, October 10, 2026; slow, fail, descents and the phone's
// Enter islands-ship-r7, October 12.
//
//   node tools/ship/fallback-check.mjs <check> <outDir> [--base http://127.0.0.1:4727] [--only a,b] [--kind still|film]
//        [--phone] [--slow-ms 70] [--watch 25]
//
//   sheet    each island on the page at ?fallback=<kind>, at 1440 x 900 and at a phone's 390 x 844 (touch, 2x), once its
//            picture (and, for the film, its first frame) is up: one screenshot each, tiled into sheet-<kind>.jpg; and
//            every request the page made, by kind: none may be an island's code or data or the engine
//   live     each island on the plain page (its shipping address): up, no picture shown, no console error or warning;
//            the requests by kind and their bytes (pictures must be none; the poster, the still the page shows before
//            the island comes up, is its own kind)
//   poster   each island at ?poster=1: the still first, the island fading in over it; the jump: the last frame with
//            only the still against the first with the island whole, mean absolute difference per channel (0-255) at
//            64 x 40, and the largest; time to the still and to the island
//   enter    each island at ?fallback=<kind> at 2000 x 1200 (or, with --phone, at its shipping address on a phone: 390 x
//            844 at 3x, touch, mobile, where the page shows the film by itself, and the Enter link tapped): once the
//            picture is up (and, where it has one, its recorded descent has come), Enter; which door the page took
//            (descent, photo, colour); and the pop: the islands page's last frame (his photograph over the window)
//            against the room's frames until its arrival cover begins to clear or moves (as enter.mjs; at most 400
//            ms of the room); FBDOOR=colour|photo in the environment takes that door. A strip of each Enter. --back:
//            then the browser's Back, and the page as it was left (the picture's box, no descent over it, the words)
//   slow     each island at its shipping address at 2000 x 1200 on a machine made slow: every animation frame held
//            --slow-ms on the main thread (a busy wait in a frame callback of its own), so the governor steps to its
//            floor and misses there; after --watch s the island must still be live (mounted, no picture shown or
//            fetched); the governor's settled() is printed, to show the floor miss happened
//   fail     each island at ?fail=<name> at 2000 x 1200: its load fails, and its picture must stand in (reason failed)
//   descents the recorded descents (tall-descent.mp4) from the server: their first, middle and last frames, one
//            column an island, tiled into descents.jpg
// Each writes <outDir>/<check>.json. Environment: none. Exit 0, or 3 on a console error or a failed expectation.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, sleep } from '../page-checks/cdp.mjs';
import { ISLANDS_HREF } from './islands-href.mjs';

const ADDRESS = { abisko: '&cut=shore100', australia: '', 'sand-to-sea': '&extent=cb&plants=kit', 'high-places': '', 'holy-cities': '', wyoming: '' };
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const base = opt('base', 'http://127.0.0.1:4727').replace(/\/$/, '');
const only = opt('only', Object.keys(ADDRESS).join(',')).split(',');
const kind = opt('kind', 'still');
const SLOW_MS = Number(opt('slow-ms', 70));
const WATCH_S = Number(opt('watch', 25));
const phoneFlag = argv.includes('--phone') ? (argv.splice(argv.indexOf('--phone'), 1), true) : false;
const backFlag = argv.includes('--back') ? (argv.splice(argv.indexOf('--back'), 1), true) : false;
const [check, outDir] = argv;
if (!check || !outDir) {
  console.error('usage: node tools/ship/fallback-check.mjs <sheet|live|poster|enter|slow|fail|descents> <outDir> [--base url] [--only a,b] [--kind still|film] [--phone]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

// the islands page's own code, counted as the page's and not as island or engine code: the <script src> its HTML names
// (islands.astro's on main, the page's index.astro's at release) and every module those import statically (loaded
// before anything runs, such as warm-opener.ts since October 16); island and engine code comes by dynamic import()
const pageScripts = new Set();
{
  const html = await fetch(`${base}${ISLANDS_HREF}`).then((r) => r.text()).catch(() => '');
  const todo = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => new URL(m[1], base).href);
  while (todo.length) {
    const u = todo.pop();
    const path = new URL(u).pathname;
    if (pageScripts.has(path)) continue;
    pageScripts.add(path);
    const js = await fetch(u).then((r) => r.text()).catch(() => '');
    for (const m of js.matchAll(/(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g)) todo.push(new URL(m[1], u).href);
  }
}
const chrome = await launch({ width: 1440, height: 900, dpr: 2, prefix: 'fbcheck-' });
const { page } = chrome;
let problems = [];
let reqs = new Map();
let frames = null;
let docNow = '';
const recs = [];
page.on((d) => {
  const p = d.params;
  if (d.method === 'Network.requestWillBeSent') reqs.set(p.requestId, { url: p.request.url, bytes: 0 });
  else if (d.method === 'Network.loadingFinished' && reqs.has(p.requestId)) reqs.get(p.requestId).bytes = p.encodedDataLength;
  else if (d.method === 'Page.screencastFrame') {
    if (frames) frames.push({ ts: p.metadata.timestamp * 1000, buf: Buffer.from(p.data, 'base64'), doc: docNow });
    void page.send('Page.screencastFrameAck', { sessionId: p.sessionId });
  } else if (d.method === 'Page.frameNavigated' && !p.frame.parentId) docNow = new URL(p.frame.url).pathname;
  else if (d.method === 'Runtime.bindingCalled' && p.name === '__fbSink') {
    try {
      recs.push(JSON.parse(p.payload));
    } catch {}
  } else if (d.method === 'Runtime.exceptionThrown') problems.push(`[${docNow}] exception: ` + (p.exceptionDetails?.exception?.description?.split('\n')[0] ?? p.exceptionDetails?.text));
  else if (d.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'warning')) problems.push(`[${docNow}] console.${p.type}: ` + (p.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  else if (d.method === 'Log.entryAdded' && (p.entry.level === 'error') && !/favicon/.test(p.entry.url ?? '')) problems.push(`[${docNow}] log: ${p.entry.text.slice(0, 200)} ${p.entry.url ?? ''}`);
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await page.send('Network.enable');
await page.send('Log.enable');
await page.send('Network.setCacheDisabled', { cacheDisabled: true });

const PHONE = { w: 390, h: 844, dpr: 2, touch: true, mobile: true };
/** a phone as the brief has it: 390 x 844 at 3x */
const PHONE3 = { w: 390, h: 844, dpr: 3, touch: true, mobile: true };
const WIDE = { w: 1440, h: 900, dpr: 2, touch: false, mobile: false };
async function view(v) {
  await page.send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: v.dpr, mobile: v.mobile });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: v.touch, maxTouchPoints: v.touch ? 5 : 1 });
}
async function open(url) {
  problems = [];
  reqs = new Map();
  await page.send('Page.navigate', { url });
}
const until = async (expr, ms = 60000, step = 100) => {
  const t0 = Date.now();
  for (;;) {
    const v = await page.ev(expr);
    if (v && !v.__error) return { v, ms: Date.now() - t0 };
    if (Date.now() - t0 > ms) return { v: null, ms: Date.now() - t0 };
    await sleep(step);
  }
};
/** the requests so far, by kind: [count, KB] */
const byKind = () => {
  const out = {};
  for (const r of reqs.values()) {
    const u = new URL(r.url);
    const k = /\/_islands\/[^/]+\/fallback\/poster-/.test(u.pathname)
      ? 'poster'
      : /\/_islands\/[^/]+\/fallback\//.test(u.pathname)
      ? 'fallback picture'
      : /\/_astro\/.*\.js$/.test(u.pathname)
        ? pageScripts.has(u.pathname) || /islands\.astro|preload-helper/.test(u.pathname)
          ? 'page script'
          : 'island or engine code'
        : /\/_islands\/|\/_astro\/.*\.(bin|webp|png|ktx2|jpg|exr|hdr|json|mp4)$/.test(u.pathname)
          ? 'island data'
          : /\/photos\//.test(u.pathname)
            ? 'photograph'
            : u.protocol === 'data:'
              ? 'inline'
              : 'page';
    out[k] ??= [0, 0];
    out[k][0]++;
    out[k][1] += r.bytes / 1024;
  }
  for (const k in out) out[k][1] = Math.round(out[k][1]);
  return out;
};
const report = { check, base, at: new Date().toISOString() };
let fail = false;

// ---- frames: a small image's mean and difference (as enter.mjs)
const rgbOf = (buf, w = 64, h = 40) => execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: buf, maxBuffer: 1 << 24 });
const diffOf = (a, b) => {
  let s = 0;
  let worst = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    s += d;
    worst = Math.max(worst, d);
  }
  return { mean: Math.round((s / a.length) * 10) / 10, worst };
};
const meanOf = (raw) => {
  const m = [0, 0, 0];
  for (let i = 0; i < raw.length; i += 3) for (let k = 0; k < 3; k++) m[k] += raw[i + k];
  return m.map((v) => Math.round((v / (raw.length / 3)) * 10) / 10);
};

if (check === 'sheet') {
  const tiles = [];
  report.islands = {};
  for (const [name, v] of [
    ['wide', WIDE],
    ['phone', PHONE],
  ]) {
    await view(v);
    for (const id of only) {
      await open(`${base}${ISLANDS_HREF}?island=${id}&fallback=${kind}`);
      const up = await until(`(() => { const p = window.__islandsPage && __islandsPage.state(), f = window.__islandsFallback && __islandsFallback.state(); return p && f && p.up && f.shown === '${id}' ${kind === 'film' ? "&& (f.filmShown || !document.querySelector('[data-fallback-picture] video'))" : ''} ? { p, f } : null; })()`, 30000);
      await sleep(kind === 'film' ? 1200 : 600);
      const shot = Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data, 'base64');
      const file = join(outDir, `${name}-${kind}-${id}.jpg`);
      writeFileSync(file, shot);
      tiles.push({ file, name, id });
      const kinds = byKind();
      const bad = Object.keys(kinds).filter((k) => k === 'island or engine code' || k === 'island data');
      report.islands[`${name} ${id}`] = { upMs: up.ms, state: up.v?.f ?? null, requests: kinds, problems: [...new Set(problems)] };
      console.log(`${name} ${id}: ${up.v ? `up in ${up.ms} ms, ${up.v.f.framing}, ${up.v.f.reason}${up.v.f.offered ? ', live offered' : ''}` : 'NOT UP'}; requests ${JSON.stringify(kinds)}${problems.length ? '; problems: ' + problems.slice(0, 2).join(' | ') : ''}`);
      if (!up.v || bad.length || problems.length) fail = true;
    }
  }
  // tile: the wide row, then the phone row
  const row = (name, w, h) => {
    const list = tiles.filter((t) => t.name === name);
    const args = [];
    for (const t of list) args.push('-i', t.file);
    const f = list.length === 1 ? `[0]scale=${w}:${h}` : list.map((_, i) => `[${i}]scale=${w}:${h}[t${i}]`).join(';') + ';' + list.map((_, i) => `[t${i}]`).join('') + `hstack=inputs=${list.length}`;
    const out = join(outDir, `row-${name}.jpg`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, '-filter_complex', f, '-q:v', '3', out]);
    return out;
  };
  const a = row('wide', 480, 300);
  const b = row('phone', 220, 476);
  const sheet = join(outDir, `sheet-${kind}.jpg`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', a, '-i', b, '-filter_complex', '[0][1]xstack=inputs=2:layout=0_0|0_h0:fill=black', '-q:v', '3', sheet]);
  console.log(`sheet: ${sheet}`);
}

if (check === 'live') {
  report.islands = {};
  await view({ w: 2000, h: 1200, dpr: 2, touch: false, mobile: false });
  for (const id of only) {
    await open(`${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}`);
    const up = await until(`(() => { const p = window.__islandsPage && __islandsPage.state(); return p && p.up && p.mounted && p.awake === '${id}' && !p.running ? p : (p && p.failed ? { failed: true } : null); })()`, 60000);
    await sleep(2500);
    const f = await page.ev('window.__islandsFallback ? __islandsFallback.state() : null');
    const kinds = byKind();
    report.islands[id] = { upMs: up.ms, state: up.v, fallback: f, requests: kinds, problems: [...new Set(problems)] };
    console.log(`${id}: ${up.v && !up.v.failed ? `up in ${up.ms} ms` : 'NOT UP'}; picture shown: ${f?.shown ?? 'none'}; requests ${JSON.stringify(kinds)}${problems.length ? '; problems: ' + problems.slice(0, 3).join(' | ') : ''}`);
    if (!up.v || up.v.failed || f?.shown || kinds['fallback picture'] || problems.length) fail = true;
  }
}

if (check === 'poster') {
  report.islands = {};
  await view(WIDE);
  const RECORDER = `(() => { if (window.top !== window) return; const f = (t) => { let c = null, pic = 0;
    try { const cv = document.querySelector('#island canvas'); if (cv) c = Number(getComputedStyle(cv).opacity); pic = document.querySelector('[data-fallback-picture]') ? Number(getComputedStyle(document.getElementById('island')).opacity) : 0; } catch {}
    try { window.__fbSink(JSON.stringify({ t: performance.timeOrigin + t, c, pic })); } catch {} requestAnimationFrame(f); }; requestAnimationFrame(f); })();`;
  await page.send('Runtime.addBinding', { name: '__fbSink' });
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
  for (const id of only) {
    recs.length = 0;
    frames = [];
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 });
    const t0 = Date.now();
    await open(`${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}&poster=1`);
    const up = await until(`(() => { const p = window.__islandsPage && __islandsPage.state(); return p && p.up && p.mounted && !document.querySelector('[data-fallback-picture]') ? p : null; })()`, 60000);
    await sleep(500);
    await page.send('Page.stopScreencast');
    const got = frames.sort((a, b) => a.ts - b.ts);
    frames = null;
    const near = (ts) => recs.reduce((best, r) => (!best || Math.abs(r.t - ts) < Math.abs(best.t - ts) ? r : best), null);
    // the still alone: the picture up (the host at 1) and no canvas shown; the island whole: the canvas at 1
    const tagged = got.map((g) => ({ ...g, r: near(g.ts) }));
    const stillOnly = tagged.filter((g) => g.r && g.r.pic >= 0.999 && (g.r.c === null || g.r.c === 0));
    const firstPic = tagged.find((g) => g.r && g.r.pic > 0);
    const last = stillOnly[stillOnly.length - 1];
    const whole = last ? tagged.find((g) => g.ts > last.ts && g.r && g.r.c >= 0.999) : null;
    const out = { upMs: up.ms, frames: got.length, stillAtMs: firstPic ? Math.round(firstPic.ts - (got[0]?.ts ?? 0)) : null, problems: [...new Set(problems)] };
    if (last && whole) {
      const a = rgbOf(last.buf);
      const b = rgbOf(whole.buf);
      out.jump = { ...diffOf(a, b), poster: meanOf(a), live: meanOf(b), gapMs: Math.round(whole.ts - last.ts) };
      writeFileSync(join(outDir, `poster-${id}-still.jpg`), last.buf);
      writeFileSync(join(outDir, `poster-${id}-live.jpg`), whole.buf);
    }
    report.islands[id] = out;
    console.log(`${id}: island up ${up.ms} ms after the address (the still first shown ${out.stillAtMs ?? '?'} ms into the screencast); jump ${out.jump ? `${out.jump.mean} mean, ${out.jump.worst} largest (frames ${out.jump.gapMs} ms apart)` : 'NOT MEASURED'}${problems.length ? '; problems: ' + problems.slice(0, 2).join(' | ') : ''}`);
    if (!out.jump || problems.length) fail = true;
    void t0;
  }
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
}

if (check === 'enter') {
  report.islands = {};
  const v = phoneFlag ? PHONE3 : { w: 2000, h: 1200, dpr: 2, touch: false, mobile: false };
  await view(v);
  // REDUCED=1: the visitor asks for less motion (the door must be the photograph's, no recording asked for; the room
  // then opens plainly, so its cover is not seen and the check reports that)
  if (process.env.REDUCED) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const RECORDER = `(() => { if (window.top !== window) return; const f = (t) => { let cover = null, door = null;
    try { const el = document.querySelector('[data-arrival]'); if (el) cover = el.hidden ? 0 : Number(getComputedStyle(el).opacity); } catch {}
    try { if (window.__islandsFallback) door = __islandsFallback.state().door; } catch {}
    try { window.__fbSink(JSON.stringify({ t: performance.timeOrigin + t, cover, door, doc: location.pathname })); } catch {} requestAnimationFrame(f); }; requestAnimationFrame(f); })();`;
  await page.send('Runtime.addBinding', { name: '__fbSink' });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
  await page.send('Network.setCacheDisabled', { cacheDisabled: false });
  const castOpts = { format: 'jpeg', quality: 85, maxWidth: phoneFlag ? 390 : 1000, maxHeight: phoneFlag ? 844 : 600, everyNthFrame: 1 };
  for (const id of only) {
    const extra = process.env.FBDOOR ? `&fbdoor=${process.env.FBDOOR}` : '';
    await open(phoneFlag ? `${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}${extra}` : `${base}${ISLANDS_HREF}?island=${id}&fallback=${kind}${extra}`);
    // the picture up, its film playing (if any), and its recorded descent come (if it has one), at most 30 s
    const up = await until(`(() => { const p = window.__islandsPage && __islandsPage.state(), f = window.__islandsFallback && __islandsFallback.state();
      return p && f && p.up && f.shown === '${id}' && (f.filmShown || !document.querySelector('[data-fallback-picture] video')) && f.descent !== 'asked' ? f : null; })()`, 30000);
    await sleep(1000);
    recs.length = 0;
    frames = [];
    await page.send('Page.startScreencast', castOpts);
    await sleep(300);
    const startDoc = docNow;
    const tEnter = Date.now();
    if (phoneFlag) {
      // a tap on the room's Enter link, as a thumb does
      const r = await page.ev(`(() => { const a = [...document.querySelectorAll('[data-enter]')].find((e) => e.getBoundingClientRect().width > 0); if (!a) return null; const b = a.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
      if (r && !r.__error) {
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
        await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    } else {
      const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r', unmodifiedText: '\r' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    }
    let navAt = null;
    for (let i = 0; i < 200; i++) {
      await sleep(100);
      if (!navAt && docNow !== startDoc) {
        navAt = Date.now();
        await sleep(400);
        if (!frames.some((f) => f.doc !== startDoc)) await page.send('Page.startScreencast', castOpts);
      }
      const room = recs.filter((r) => r.doc !== startDoc);
      const lastR = room[room.length - 1];
      if (navAt && lastR && (lastR.cover === null || lastR.cover === 0) && Date.now() - navAt > 1500) break;
    }
    await sleep(800);
    await page.send('Page.stopScreencast');
    const got = frames.sort((a, b) => a.ts - b.ts);
    frames = null;
    const room = recs.filter((r) => r.doc !== startDoc).sort((a, b) => a.t - b.t);
    const door = recs.filter((r) => r.doc === startDoc && r.door).pop()?.door ?? null;
    const covered = room.some((r) => r.cover !== null && r.cover > 0);
    const clearsAt = room.find((r) => r.cover !== null && r.cover < 0.98 && r.cover > 0 && r.t > (room.find((x) => x.cover >= 0.98)?.t ?? 0))?.t ?? null;
    const lastIsland = got.filter((g) => g.doc === startDoc).pop();
    // the room's frames while its cover holds: until it begins to clear (the colour) and at most 400 ms from its first
    // frame (his photograph holds 700 ms from the note, then moves into its place: Room.astro, HOLD)
    const firstRoom = got.find((g) => g.doc !== startDoc);
    const roomFrames = firstRoom ? got.filter((g) => g.doc !== startDoc && (clearsAt === null || g.ts < clearsAt) && g.ts - firstRoom.ts <= 400) : [];
    const out = { island: id, kind, phone: phoneFlag, up: up.v, upMs: up.ms, door, navigatedMs: navAt ? navAt - tEnter : null, roomCover: covered, frames: got.length, problems: [...new Set(problems)] };
    if (lastIsland) {
      const a = rgbOf(lastIsland.buf);
      out.lastIsland = { ms: Math.round(lastIsland.ts - tEnter), mean: meanOf(a) };
      out.room = roomFrames.slice(0, 40).map((g) => ({ ms: Math.round(g.ts - tEnter), ...diffOf(a, rgbOf(g.buf)) }));
      out.pop = out.room.length ? Math.max(...out.room.map((x) => x.mean)) : null;
      writeFileSync(join(outDir, `enter-${id}-last.jpg`), lastIsland.buf);
      if (roomFrames[0]) writeFileSync(join(outDir, `enter-${id}-room0.jpg`), roomFrames[0].buf);
    }
    // a strip of the hand-over: 12 frames from the key to the end
    if (got.length) {
      const t0 = tEnter, t1 = got[got.length - 1].ts;
      const pick = [];
      for (let i = 0; i < 12; i++) {
        const t = t0 + ((t1 - t0) * i) / 11;
        pick.push(got.reduce((b, g) => (Math.abs(g.ts - t) < Math.abs(b.ts - t) ? g : b), got[0]));
      }
      const dir = join(outDir, `enter-${id}-tiles`);
      mkdirSync(dir, { recursive: true });
      pick.forEach((g, i) => writeFileSync(join(dir, `${String(i).padStart(2, '0')}.jpg`), g.buf));
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, '%02d.jpg'), '-vf', `scale=${phoneFlag ? 180 : 400}:-2,tile=${phoneFlag ? '12x1' : '6x2'}:padding=4`, '-frames:v', '1', '-q:v', '3', join(outDir, `enter-${id}-strip.jpg`)]);
    }
    if (backFlag && navAt) {
      // the browser's Back: from the page cache (pageshow persisted) the door opens again (fb.back)
      await page.ev('(() => { history.back(); return 1; })()');
      const back = await until(`(() => { const f = window.__islandsFallback && __islandsFallback.state(); if (!f || location.pathname !== ${JSON.stringify(ISLANDS_HREF)}) return null;
        const el = document.querySelector('[data-fallback-picture]'), v = el && el.querySelector('video');
        const w = document.querySelector('[data-void]');
        return { cached: performance.getEntriesByType('navigation')[0]?.type === 'back_forward', shown: f.shown, box: el ? Math.round(el.getBoundingClientRect().height) : null, inner: innerHeight,
          videos: el ? el.querySelectorAll('video').length : 0, loopPlaying: v ? !v.paused : null, words: w ? getComputedStyle(w).opacity : null, entering: 'entering' in document.documentElement.dataset }; })()`, 15000);
      await sleep(1200);
      const again = await page.ev(`(() => { const el = document.querySelector('[data-fallback-picture]'), v = el && el.querySelector('video'), w = document.querySelector('[data-void]');
        return { box: el ? Math.round(el.getBoundingClientRect().height) : null, videos: el ? el.querySelectorAll('video').length : 0, loopPlaying: v ? !v.paused : null, words: w ? getComputedStyle(w).opacity : null, entering: 'entering' in document.documentElement.dataset }; })()`);
      out.back = { first: back.v, after: again };
      console.log(`  back: ${back.v ? `${back.v.cached ? 'from the page cache' : 'reloaded'}, picture ${back.v.shown}, box ${again.box} of ${back.v.inner} px, ${again.videos} video(s), loop ${again.loopPlaying ? 'playing' : 'paused'}, words ${again.words}, entering ${again.entering}` : 'NOT BACK'}`);
      if (!back.v || again.videos > 1 || again.words !== '1' || again.entering) fail = true;
    }
    report.islands[id] = out;
    const wantDoor = process.env.FBDOOR || process.env.REDUCED ? null : phoneFlag || up.v?.descent === 'ready' ? 'descent' : null;
    out.descentFetched = [...reqs.values()].some((r) => /-descent\.mp4/.test(r.url));
    if (process.env.REDUCED) console.log(`  reduced motion: door ${door}, recording fetched ${out.descentFetched}`);
    console.log(`${id} ${phoneFlag ? 'on a phone' : `at ?fallback=${kind}`}: picture up ${up.ms} ms (${up.v ? `${up.v.reason}, ${up.v.framing}, descent ${up.v.descent}` : 'NOT UP'}); door ${door ?? '?'}; the room ${navAt ? `${navAt - tEnter} ms after the press` : 'NOT REACHED'}; its arrival cover ${covered ? 'on' : 'NOT SEEN'}; pop: ${out.pop ?? '?'} mean (largest of ${out.room?.length ?? 0} room frames while the cover holds; first ${out.room?.[0] ? out.room[0].mean : '-'})${problems.length ? '; problems: ' + problems.slice(0, 3).join(' | ') : ''}`);
    if (!up.v || !navAt || !covered || (out.pop ?? 99) > 6 || problems.length || (wantDoor && door !== wantDoor)) fail = true;
  }
}

if (check === 'slow') {
  report.islands = {};
  await view({ w: 2000, h: 1200, dpr: 2, touch: false, mobile: false });
  // a slow machine: every animation frame holds the main thread SLOW_MS (its own callback, beside the engine's)
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { if (window.top !== window) return; const f = () => { const t = performance.now(); while (performance.now() - t < ${SLOW_MS}) {} requestAnimationFrame(f); }; requestAnimationFrame(f); })();`,
  });
  for (const id of only) {
    await open(`${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}`);
    const up = await until(`(() => { const p = window.__islandsPage && __islandsPage.state(); return p && p.up && p.mounted && p.awake === '${id}' && !p.running ? p : (p && p.failed ? { failed: true } : null); })()`, 120000, 500);
    // the governor's word as it changes, for the record
    const seen = [];
    const t0 = Date.now();
    while (Date.now() - t0 < WATCH_S * 1000) {
      await sleep(2500);
      const g = await page.ev('(() => { const h = window.__island && __island.handle; return h ? h.ctx.governor.settled() : null; })()');
      if (g && !g.__error) seen.push({ s: Math.round((Date.now() - t0) / 1000), tier: g.tier, floorMiss: g.floorMiss, settled: g.settled });
    }
    const p = await page.ev('window.__islandsPage ? __islandsPage.state() : null');
    const f = await page.ev('window.__islandsFallback ? __islandsFallback.state() : null');
    const canvas = await page.ev(`(() => { const c = document.querySelector('#island canvas'); return c ? Number(getComputedStyle(c).opacity) : null; })()`);
    const kinds = byKind();
    const missed = seen.some((x) => x.floorMiss);
    report.islands[id] = { upMs: up.ms, governor: seen, page: p, fallback: f, canvas, requests: kinds, problems: [...new Set(problems)] };
    console.log(`${id} slowed ${SLOW_MS} ms a frame: ${up.v && !up.v.failed ? `up in ${up.ms} ms` : 'NOT UP'}; governor ${seen.map((x) => `${x.s}s t${x.tier}${x.floorMiss ? ' MISS' : ''}`).join(', ')}; after ${WATCH_S} s: ${p?.mounted ? 'mounted' : 'NOT MOUNTED'}, canvas opacity ${canvas}, picture shown ${f?.shown ?? 'none'}, picture requests ${kinds['fallback picture']?.[0] ?? 0}${problems.length ? '; problems: ' + problems.slice(0, 2).join(' | ') : ''}`);
    if (!up.v || up.v.failed || !p?.mounted || f?.shown || kinds['fallback picture'] || canvas !== 1) fail = true;
    if (!missed) console.log(`  (no floor miss seen: the slowing did not reach the governor's floor here)`);
  }
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
}

if (check === 'fail') {
  report.islands = {};
  await view({ w: 2000, h: 1200, dpr: 2, touch: false, mobile: false });
  for (const id of only) {
    await open(`${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}&fail=${id}`);
    const up = await until(`(() => { const p = window.__islandsPage && __islandsPage.state(), f = window.__islandsFallback && __islandsFallback.state(); return p && f && p.up && f.shown === '${id}' ? f : null; })()`, 30000);
    await sleep(800);
    const shotBuf = Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 })).data, 'base64');
    writeFileSync(join(outDir, `fail-${id}.jpg`), shotBuf);
    // the asked-for failure logs one console error on purpose (page.ts, ?fail): the rest are faults
    const other = problems.filter((x) => !/was asked to fail/.test(x));
    report.islands[id] = { upMs: up.ms, state: up.v, problems: [...new Set(problems)] };
    console.log(`${id} at ?fail: ${up.v ? `its picture up in ${up.ms} ms (${up.v.reason}, ${up.v.framing}, ${up.v.kind})` : 'NO PICTURE'}${other.length ? '; problems: ' + other.slice(0, 2).join(' | ') : ''}`);
    if (!up.v || up.v.reason !== 'failed' || other.length) fail = true;
  }
}

if (check === 'descents') {
  const dir = join(outDir, 'descent-frames');
  mkdirSync(dir, { recursive: true });
  const cols = [];
  for (const id of only) {
    const src = `${base}/_islands/${id}/fallback/tall-descent.mp4`;
    const n = parseInt(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', src]).toString(), 10);
    const files = [0, Math.floor(n / 2), n - 1].map((k, i) => {
      const f = join(dir, `${id}-${i}.jpg`);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', `select=eq(n\\,${k}),scale=260:-2:out_range=full,format=yuvj420p`, '-frames:v', '1', '-q:v', '3', f]);
      return f;
    });
    const col = join(dir, `${id}-col.jpg`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', '[0][1][2]vstack=inputs=3', '-q:v', '3', col]);
    cols.push(col);
    console.log(`${id}: ${n} frames`);
  }
  const sheet = join(outDir, 'descents.jpg');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...cols.flatMap((f) => ['-i', f]), '-filter_complex', `${cols.map((_, i) => `[${i}]`).join('')}hstack=inputs=${cols.length}`, '-q:v', '3', sheet]);
  console.log(`sheet: ${sheet}`);
}

writeFileSync(join(outDir, `${check}.json`), JSON.stringify(report, null, 1));
await chrome.close();
process.exit(fail ? 3 : 0);
