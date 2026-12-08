// The page's Enter, checked: an island's descent into its room (the engine's door: the manual in
// site/src/islands/types.ts, DESCENT; the shell in site/src/islands/page/page.ts; the room's arrival in
// site/src/components/room/Room.astro). Headless only, at device pixels; built on cdp.mjs, like island.mjs.
//
//   node tools/page-checks/enter.mjs <url | island> <outDir> [--base <origin>] [--settle <ms>] [--after <ms>]
//                                                            [--tiles <n>] [--cols <n>] [--watch <ms>] [--before <js>]
//
// <url> is the islands page with its island named (/lab/islands/?island=sand-to-sea), or any page that mounts an
// island with a `def.descent`: on an island's lab page (/lab/island-<name>/) Enter plays the descent, holds two
// seconds and flies back, and the check follows that instead of the room. A bare island name is the islands page on
// --base (default http://127.0.0.1:4406). Address switches ride on the URL as usual (?tier=2, ?descent=literal).
//
// It loads the page, waits for the island (on the islands page, for the shell to say it is up with a descent), lets
// it run --settle ms (default 1500: the orbit drifting, as he meets it), presses Enter, and records until the room's
// arrival cover has cleared (or, on a lab page, the flight back has landed), and --after ms more (default 1500):
//   every animation frame of every document: its time, the descent's progress (ctx.descent), the room's cover
//   the window as a screencast: the compositor's own frames, 1000 px wide JPEGs, each with its timestamp
// Then it prints:
//   frames     the animation frames' intervals during the flight (progress strictly between 0 and 1, and the frame
//              that starts it): count, median, p95, worst, and every frame longer than two periods (the period is the
//              median interval in the second before Enter); the same for the flight back and the room's clearing
//   progress   whether the progress rose steadily: its largest step in one frame against the median step
//   pop        the last covered frame of the island's page against the room's first frames, up to where its cover
//              is set to clear (fade, or move into the room's own photograph: the cover's own style, read each
//              frame): mean sRGB of each, the mean absolute difference per channel, and the largest; the covered
//              frame against the descent's colour
//   problems   every console error and warning and page exception, on either page (a 404 for /favicon.ico, the
//              browser's own request, is printed as a note and not failed)
// and saves to <outDir>: strip.jpg (--tiles frames at even times from just before Enter to the end, --cols across
// (default 30 and 6); the bar at each tile's foot is the descent's progress in white, or the room's cover in blue
// while it is on), strip.txt (each tile's time from Enter, progress, page) and enter.json (the numbers and every
// animation frame). The screencast's frames stay in memory; KEEP=1 also writes every one to frames/ (ms from Enter).
//
// --before <js> is an expression evaluated in the page (and awaited) after the settle and before Enter is pressed:
// something the visitor does first, such as the About panel's match (islands/page/about.ts, window.__about).
//
// --watch <ms> presses nothing: it records and strips the page as it moves by itself for that long (a lab switch that
// plays a descent on its own clock, such as Sand to sea's ?arrive=1); the progress bar is then ctx.descent's, if any.
//
// Exit 0 when clean; 1 when no island or no descent came up; 3 on a console error or warning or page exception;
// 4 on a pop (a mean difference over 6 levels between the covered frame and a room frame before it clears), a
// covered frame more than 6 levels off the descent's colour (when the descent does not cut to a photograph), or no room (or no arrival cover) after the descent.
// The frame numbers are printed, not judged: headless frames are not his screen, the GPU is shared, and the
// screencast costs a little (CAST=0 records the frames' times with no screencast; no strip and no pop then).
// Needs ffmpeg on the PATH. Environment: WIDTH, HEIGHT, DPR as island.mjs (2000, 1200, 2).
//
//   node tools/page-checks/enter.mjs sand-to-sea /tmp/enter-sts
//   node tools/page-checks/enter.mjs 'http://127.0.0.1:4406/lab/island-sand-to-sea/?tier=2' /tmp/enter-lab
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep } from './cdp.mjs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const base = opt('base', 'http://127.0.0.1:4406');
const settleMs = Number(opt('settle', 1500));
const afterMs = Number(opt('after', 1500));
const tiles = Number(opt('tiles', 30));
const cols = Number(opt('cols', 6));
const watchMs = Number(opt('watch', 0));
const beforeJs = opt('before', '');
const [where, outDir] = argv;
if (!where || !outDir) {
  console.error('usage: node tools/page-checks/enter.mjs <url | island> <outDir> [--base <origin>] [--settle ms] [--after ms] [--tiles n] [--cols n] (see the head of this file)');
  process.exit(2);
}
const url = /^https?:/.test(where) ? where : `${base.replace(/\/$/, '')}/lab/islands/?island=${encodeURIComponent(where)}`;
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);
const CAST = process.env.CAST !== '0';
const KEEP = process.env.KEEP === '1';
const framesDir = join(outDir, 'frames');
mkdirSync(outDir, { recursive: true });
if (KEEP) {
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });
}

// every document's animation frames, sent out through a binding (it survives the page's navigation to the room)
const RECORDER = `(() => {
  if (window.top !== window) return;
  const f = (t) => {
    let p = null, cover = null, moving = false;
    try { const h = window.__island && window.__island.handle; if (h && h.ctx) p = h.ctx.descent; } catch {}
    // the arrival's cover: its opacity, and whether it has been set going (Room.astro clips it from the first step
    // of its move into the room's photograph, and sets its opacity to 0 when it starts to fade: the designed
    // clearing, not a pop). The style says so in the frame it starts; the computed opacity, sampled here, can lag
    // the compositor's fade by several frames when the room's main thread is busy.
    // (r10-wymount) A move run on the compositor (Room.astro, COMPOSITED) is Web Animations set going ahead with the
    // hold as their delay, so no style says when it starts, and the page's thread may be busy then: its scheduled
    // start (the animation's start time plus its delay, on the page's clock) is recorded from when it is set going.
    let movesAt = null;
    try { const el = document.querySelector('[data-arrival]'); if (el) { cover = el.hidden ? 0 : Number(getComputedStyle(el).opacity); moving = !el.hidden && (!!el.style.clipPath || el.style.opacity === '0'); for (const a of el.getAnimations ? el.getAnimations({ subtree: true }) : []) { if (a.startTime === null) continue; const at = performance.timeOrigin + a.startTime + (a.effect && a.effect.getTiming ? Number(a.effect.getTiming().delay) || 0 : 0); movesAt = movesAt === null ? at : Math.min(movesAt, at); } } } catch {}
    // (November 5) the arrival's photograph: whole and decoded in the overlay, and the page shown (Room.astro hides the
    // root while it waits for it, PAINT_WAIT)
    let shot = null;
    try { const el = document.querySelector('[data-arrival]'); const im = el && !el.hidden ? el.querySelector('img') : null; if (im) shot = { whole: im.complete && im.naturalWidth > 0 ? 1 : 0, shown: document.documentElement.style.visibility === 'hidden' ? 0 : 1, src: im.getAttribute('src') }; } catch {}
    try { window.__enterSink(JSON.stringify({ t: performance.timeOrigin + t, p, cover, moving, movesAt, shot, doc: location.pathname })); } catch {}
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
})();`;

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'enter-' });
const { page } = chrome;
const problems = [];
const notes = [];
const recs = [];
const frames = [];
const navs = [];
let docNow = '';
page.on((d) => {
  if (d.method === 'Runtime.bindingCalled' && d.params.name === '__enterSink') {
    try { recs.push(JSON.parse(d.params.payload)); } catch {}
  } else if (d.method === 'Page.screencastFrame') {
    const ts = d.params.metadata.timestamp * 1000;
    const buf = Buffer.from(d.params.data, 'base64');
    frames.push({ ts, buf, doc: docNow });
    void page.send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
  } else if (d.method === 'Page.frameNavigated' && !d.params.frame.parentId) {
    docNow = new URL(d.params.frame.url).pathname;
    navs.push({ ts: Date.now(), doc: docNow });
  } else if (d.method === 'Runtime.exceptionThrown') {
    problems.push(`[${docNow}] exception: ` + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text ?? 'page error'));
  } else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
    problems.push(`[${docNow}] console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
  } else if (d.method === 'Log.entryAdded' && /\/favicon\.ico$/.test(d.params.entry.url ?? '')) {
    // the browser's own request for an icon the page never asked for: noted, not the page's fault
    notes.push(`[${docNow}] ${d.params.entry.text.slice(0, 120)} (${d.params.entry.url})`);
  } else if (d.method === 'Log.entryAdded' && (d.params.entry.level === 'error' || d.params.entry.level === 'warning')) {
    problems.push(`[${docNow}] log.${d.params.entry.level}: ${d.params.entry.text.slice(0, 400)}${d.params.entry.url ? ` (${d.params.entry.url})` : ''}`);
  }
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await page.send('Log.enable');
await page.send('Runtime.addBinding', { name: '__enterSink' });
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
await setViewport(page, W, H, DPR);
await page.send('Page.navigate', { url });

const report = { url, window: [W, H, DPR], cast: CAST };
const finish = async (code) => {
  const uniq = [...new Set(problems)];
  if (notes.length) console.log('notes (not failed):\n  ' + [...new Set(notes)].join('\n  '));
  console.log(uniq.length ? 'problems:\n  ' + uniq.slice(0, 16).join('\n  ') : 'problems: none');
  report.problems = uniq;
  report.records = recs;
  writeFileSync(join(outDir, 'enter.json'), JSON.stringify(report, null, 1));
  await chrome.close();
  process.exit(code || (uniq.length ? 3 : 0));
};

// ---- the island up, with a descent
let up = false;
for (let i = 0; i < 200 && !up; i++) {
  up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true;
  if (!up) await sleep(100);
}
const ready = up
  ? await page.ev('Promise.race([__island.ready.then(() => "ready", (e) => "failed: " + (e && e.message || e)), new Promise((r) => setTimeout(() => r("not ready after 40 s"), 40000))])')
  : 'no window.__island after 20 s';
if (ready !== 'ready') {
  console.error('island:', typeof ready === 'string' ? ready : JSON.stringify(ready));
  await finish(1);
}
const shell = (await page.ev('typeof window.__islandsPage === "object"')) === true;
if (shell) {
  let s = null;
  for (let i = 0; i < 300; i++) {
    s = await page.ev('__islandsPage.state()');
    if (s && s.up && s.mounted && s.descent && s.awake === s.wanted) break;
    await sleep(100);
  }
  if (!s || !s.descent) {
    console.error('the islands page has no descent for this island:', JSON.stringify(s));
    await finish(1);
  }
}
for (let i = 0; i < 60; i++) {
  if ((await page.ev('getComputedStyle(document.querySelector("canvas")).opacity')) === '1') break;
  await sleep(50);
}
const door = await page.ev('(() => { const d = __island.handle && __island.handle.ctx.def.descent; return d ? { seconds: d.seconds ?? 3.5, colour: d.colour ?? null, photo: (d.photo && d.photo.id) || (d.arrival === "cut" ? "cut" : null) } : null; })()') ?? (watchMs ? { seconds: 0, colour: null } : null);
if (!door) {
  console.error('the island has no def.descent');
  await finish(1);
}
report.mode = shell ? 'islands page' : 'lab page';
report.descent = door;
console.log(`${report.mode}: ${url}\ndescent: ${door.seconds} s, cover ${door.colour}`);
await sleep(settleMs);
if (beforeJs) {
  const got = await page.ev(beforeJs);
  if (got && got.__error) {
    console.error('--before:', got.__error);
    await finish(1);
  }
  console.log('before:', JSON.stringify(got ?? null));
}

// ---- Enter
if (CAST) await page.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1000, maxHeight: Math.round((1000 * H) / W), everyNthFrame: 1 });
await sleep(250);
const startDoc = new URL(url).pathname;
const tEnter = Date.now();
const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
if (!watchMs) {
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r', unmodifiedText: '\r' });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
}

const limit = watchMs ? tEnter + watchMs : tEnter + door.seconds * 1000 * 3 + 15000;
let endAt = null;
let navAt = null;
let roomCover = null;
while (Date.now() < limit) {
  await sleep(100);
  if (watchMs) continue;
  if (shell) {
    const nav = navs.find((n) => n.ts > tEnter && n.doc !== startDoc);
    if (nav && !navAt) {
      navAt = nav.ts;
      // a screencast that stopped with the old document starts again on the new one
      if (CAST) {
        await sleep(400);
        if (!frames.some((f) => f.ts > navAt)) await page.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1000, maxHeight: Math.round((1000 * H) / W), everyNthFrame: 1 });
      }
    }
    if (navAt) {
      const room = recs.filter((r) => r.doc !== startDoc && r.t > navAt - 2000);
      if (room.length && roomCover === null) roomCover = room.some((r) => r.cover !== null && r.cover > 0) ? 'on' : null;
      const last = room[room.length - 1];
      if (last && (last.cover === null || last.cover === 0) && Date.now() - navAt > 1500) {
        if (roomCover === null && last.cover === null) roomCover = 'none';
        endAt = Date.now();
        break;
      }
    }
  } else {
    const reached = recs.some((r) => r.t > tEnter && r.p === 1);
    const last = recs[recs.length - 1];
    if (reached && last && last.p === 0 && last.t > tEnter) {
      endAt = Date.now();
      break;
    }
  }
}
await sleep(afterMs);
if (CAST) await page.send('Page.stopScreencast');
await sleep(200);
const tEnd = Date.now();
report.enterAt = tEnter;
report.navigatedAt = navAt;
report.endedAt = endAt;

// ---- the numbers
const median = (a) => {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};
const pct = (a, q) => {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
};
const r1 = (x) => (x === null ? null : Math.round(x * 10) / 10);
const sorted = recs.slice().sort((a, b) => a.t - b.t);
const onIsland = sorted.filter((r) => r.doc === startDoc);
const before = onIsland.filter((r) => r.t < tEnter && r.t > tEnter - 1250);
const beforeIv = before.slice(1).map((r, i) => r.t - before[i].t);
const period = median(beforeIv) ?? 1000 / 60;
report.period = r1(period);
/** intervals into each frame of a run (the frame before it included), and the frames past two periods */
const intervals = (run, all) => {
  if (!run.length) return null;
  const at = all.indexOf(run[0]);
  const seq = at > 0 ? [all[at - 1], ...run] : run;
  const iv = seq.slice(1).map((r, i) => ({ dt: r.t - seq[i].t, p: r.p, cover: r.cover, at: r.t - tEnter }));
  const dts = iv.map((x) => x.dt);
  return {
    frames: run.length,
    median: r1(median(dts)),
    p95: r1(pct(dts, 0.95)),
    worst: r1(Math.max(...dts)),
    pastTwoPeriods: iv.filter((x) => x.dt > 2 * period).map((x) => ({ ms: r1(x.dt), atMs: Math.round(x.at), p: x.p === null ? null : Math.round(x.p * 1000) / 1000, cover: x.cover })),
  };
};
const afterEnter = onIsland.filter((r) => r.t >= tEnter);
const reachedAt = afterEnter.findIndex((r) => r.p === 1);
const down = afterEnter.slice(0, reachedAt < 0 ? afterEnter.length : reachedAt).filter((r) => r.p !== null && r.p > 0 && r.p < 1);
const up_ = reachedAt < 0 ? [] : afterEnter.slice(reachedAt).filter((r) => r.p !== null && r.p > 0 && r.p < 1);
report.flight = intervals(down, onIsland);
report.back = up_.length ? intervals(up_, onIsland) : null;
// the progress: how evenly it rose
const steps = down.slice(1).map((r, i) => r.p - down[i].p);
report.progress = steps.length
  ? { medianStep: Math.round(median(steps) * 1e4) / 1e4, largestStep: Math.round(Math.max(...steps) * 1e4) / 1e4, backwards: steps.filter((s) => s < 0).length, firstMs: down.length ? Math.round(down[0].t - tEnter) : null, flightMs: down.length ? Math.round(down[down.length - 1].t - down[0].t) : null }
  : null;
const roomRecs = navAt ? sorted.filter((r) => r.doc !== startDoc && r.t > navAt - 2000) : [];
const clearing = roomRecs.filter((r) => r.cover !== null && r.cover > 0 && r.cover < 1);
report.roomClearing = clearing.length ? intervals(clearing, roomRecs) : null;

const line = (name, s) => s
  ? console.log(`${name}: ${s.frames} frames, median ${s.median} ms, p95 ${s.p95}, worst ${s.worst}; past two periods (${r1(2 * period)} ms): ${s.pastTwoPeriods.length}${s.pastTwoPeriods.length ? ' ' + JSON.stringify(s.pastTwoPeriods.slice(0, 12)) : ''}`)
  : console.log(`${name}: none recorded`);
console.log(`period before Enter: ${r1(period)} ms (${beforeIv.length} intervals)`);
line('flight', report.flight);
if (!shell) line('flight back', report.back);
if (report.progress) console.log(`progress: first frame ${report.progress.firstMs} ms after the key, flight ${report.progress.flightMs} ms of drawn frames; step median ${report.progress.medianStep}, largest ${report.progress.largestStep}, backwards ${report.progress.backwards}`);
let code = 0;
if (shell && !watchMs) {
  if (!navAt) {
    console.log('room: FAIL, no navigation to the room after the descent');
    code = 4;
  } else {
    console.log(`room: reached ${Math.round(navAt - tEnter)} ms after the key (${navs[navs.length - 1].doc}); arrival cover: ${roomCover ?? 'not seen'}`);
    // (November 5: "after pressing enter, it took forever for the ... page to actually load") the arrival's timeline from
    // the key: the descent's last frame, the room's first frame, the first room frame with his photograph whole and shown
    // over the window, and the cover's clearing; then where the photograph's bytes came from
    const firstRoom = roomRecs[0];
    const whole = roomRecs.find((r) => r.shot && r.shot.whole && r.shot.shown);
    const clears = roomRecs.find((r) => r.cover !== null && (r.moving || r.cover < 1));
    const landed = afterEnter.find((r) => r.p === 1);
    const ms = (r) => (r ? Math.round(r.t - tEnter) : '-');
    const tone = roomRecs.filter((r) => r.shot && r.shot.shown && !r.shot.whole).length;
    report.arrival = { landed: ms(landed), firstRoomFrame: ms(firstRoom), photoWhole: ms(whole), clears: ms(clears), toneFrames: tone, src: whole?.shot?.src ?? roomRecs.find((r) => r.shot)?.shot?.src ?? null };
    const res = await page.ev(`(() => { const src = ${JSON.stringify(report.arrival.src ?? '')}; const e = src ? performance.getEntriesByType('resource').find((x) => x.name.endsWith(src)) : null; const n = performance.getEntriesByType('navigation')[0]; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { nav: n ? { responseStart: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), transfer: n.transferSize } : null, fcp: fcp ? Math.round(fcp.startTime) : null, photo: e ? { start: Math.round(e.startTime), end: Math.round(e.responseEnd), transfer: e.transferSize, body: e.encodedBodySize } : null, origin: performance.timeOrigin }; })()`);
    report.arrival.room = res;
    const fromKey = (x) => (res?.origin && x !== null && x !== undefined ? Math.round(res.origin + x - tEnter) : '-');
    console.log(`arrival: descent landed ${report.arrival.landed} ms after the key; room's first frame ${report.arrival.firstRoomFrame}; his photograph whole and shown ${report.arrival.photoWhole} (${tone} frames of the overlay's tone before it); cover set going ${report.arrival.clears}`);
    if (res) console.log(`  room page: HTML first byte ${fromKey(res.nav?.responseStart)} ms after the key, first contentful paint ${fromKey(res.fcp)}, DOMContentLoaded ${fromKey(res.nav?.dcl)}, load ${fromKey(res.nav?.load)}; photograph ${report.arrival.src}: ${res.photo ? `fetched ${fromKey(res.photo.start)} to ${fromKey(res.photo.end)}, ${res.photo.transfer} B over the wire of ${res.photo.body}` : 'no resource entry'}`);
    line('room clearing', report.roomClearing);
    if (roomCover !== 'on' && door.colour) {
      console.log('room: FAIL, the room did not open under the island\'s cover');
      code = 4;
    }
  }
}

// ---- the frames: files, the pop, the strip
const rgbOf = (buf, w = 64, h = 38) => {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: buf, maxBuffer: 1 << 24 });
  return raw;
};
const meanOf = (raw) => {
  const m = [0, 0, 0];
  for (let i = 0; i < raw.length; i += 3) { m[0] += raw[i]; m[1] += raw[i + 1]; m[2] += raw[i + 2]; }
  const n = raw.length / 3;
  return m.map((v) => Math.round((v / n) * 10) / 10);
};
const diffOf = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return Math.round((s / a.length) * 10) / 10;
};
const near = (t) => {
  let best = null;
  for (const r of sorted) if (best === null || Math.abs(r.t - t) < Math.abs(best.t - t)) best = r;
  return best;
};
if (CAST && frames.length) {
  frames.sort((a, b) => a.ts - b.ts);
  for (const f of frames) {
    f.ms = Math.round(f.ts - tEnter);
    if (KEEP) writeFileSync(join(framesDir, `${String(Math.max(-9999, f.ms)).padStart(5, '0')}.jpg`), f.buf);
  }
  const castIv = frames.filter((f) => f.ts >= tEnter && (!navAt || f.ts < navAt)).map((f, i, a) => (i ? f.ts - a[i - 1].ts : null)).filter((x) => x !== null);
  report.screencast = { frames: frames.length, medianMs: r1(median(castIv)), p95Ms: r1(pct(castIv, 0.95)) };
  console.log(`screencast: ${frames.length} frames, during the flight every ${r1(median(castIv))} ms (p95 ${r1(pct(castIv, 0.95))})`);

  if (shell && navAt && !watchMs) {
    // the covered window: the island page's last frame
    const last = frames.filter((f) => f.ts < navAt).pop();
    const styled = roomRecs.find((r) => r.cover !== null && (r.cover < 0.98 || r.moving) && r.t > navAt)?.t ?? null;
    const scheduled = roomRecs.reduce((m, r) => (typeof r.movesAt === 'number' && r.t > navAt ? Math.min(m, r.movesAt) : m), Infinity);
    const clearsAt = Number.isFinite(scheduled) ? Math.min(scheduled, styled ?? Infinity) : styled;
    const room = frames.filter((f) => f.ts >= navAt && (clearsAt === null || f.ts < clearsAt));
    if (last) {
      const a = rgbOf(last.buf);
      const pop = { covered: { ms: last.ms, mean: meanOf(a) }, room: [] };
      // A descent that cuts to his photograph (descent.photo, or arrival 'cut') ends on the photograph, not on its colour: the colour is
      // then only a fallback the door may carry (Australia's, October 12), so the covered frame is not judged by it.
      if (door.colour && !door.photo) {
        const c = [1, 3, 5].map((k) => parseInt(door.colour.slice(k, k + 2), 16));
        const flat = Buffer.alloc(a.length);
        for (let i = 0; i < flat.length; i++) flat[i] = c[i % 3];
        pop.coveredOffColour = diffOf(a, flat);
      }
      for (const f of room.slice(0, 40)) {
        const b = rgbOf(f.buf);
        pop.room.push({ ms: f.ms, mean: meanOf(b), diff: diffOf(a, b) });
      }
      pop.worst = pop.room.length ? Math.max(...pop.room.map((x) => x.diff)) : null;
      report.pop = pop;
      console.log(`pop: covered frame (${last.ms} ms) mean ${pop.covered.mean.join(' ')}${pop.coveredOffColour !== undefined ? `, ${pop.coveredOffColour} levels off ${door.colour}` : ''}; ${pop.room.length} room frames before its cover clears or moves, largest difference ${pop.worst}${pop.room.length ? ' (first: ' + pop.room[0].mean.join(' ') + ', ' + pop.room[0].diff + ')' : ''}`);
      if ((pop.worst ?? 0) > 6 || (pop.coveredOffColour ?? 0) > 6) {
        console.log('pop: FAIL');
        code = 4;
      }
    }
  }

  // the strip: tiles at even times from just before Enter to the end
  const t0 = tEnter - 150, t1 = Math.max(...frames.map((f) => f.ts));
  const rows = Math.ceil(tiles / cols);
  const n = rows * cols;
  const tileDir = join(outDir, 'tiles');
  rmSync(tileDir, { recursive: true, force: true });
  mkdirSync(tileDir, { recursive: true });
  const TW = 500, TH = Math.round((TW * H) / W / 2) * 2, BAR = 8;
  const legend = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + ((t1 - t0) * i) / (n - 1);
    let f = frames[0];
    for (const g of frames) if (Math.abs(g.ts - t) < Math.abs(f.ts - t)) f = g;
    const r = near(f.ts);
    const onRoom = r && r.doc !== startDoc;
    const share = onRoom ? (r.cover ?? 0) : (r?.p ?? 0);
    const bw = Math.round(share * TW);
    const vf = [`scale=${TW}:${TH}`];
    if (bw >= 1) vf.push(`drawbox=x=0:y=${TH - BAR}:w=${bw}:h=${BAR}:color=${onRoom ? '0x4aa3ff' : 'white'}@0.9:t=fill`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', 'pipe:0', '-vf', vf.join(','), '-q:v', '3', join(tileDir, `${String(i).padStart(3, '0')}.jpg`)], { input: f.buf });
    legend.push(`${String(i + 1).padStart(2)}  ${String(f.ms).padStart(6)} ms  ${onRoom ? `room, cover ${r?.cover ?? '-'}` : `p ${r?.p === null || r?.p === undefined ? '-' : r.p.toFixed(3)}`}`);
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(tileDir, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=4:color=black`, '-frames:v', '1', '-q:v', '3', join(outDir, 'strip.jpg')]);
  writeFileSync(join(outDir, 'strip.txt'), `${url}\ntiles left to right, top to bottom; ms from the Enter key\n${legend.join('\n')}\n`);
  rmSync(tileDir, { recursive: true, force: true });
  console.log(`strip: ${join(outDir, 'strip.jpg')} (${n} tiles; legend in strip.txt)`);
}
report.tEnd = tEnd;
await finish(code);
