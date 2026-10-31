// The trip, checked (r8-trip, October 13, 2026): a click in one room on another island's room plays that island's
// recorded Enter and arrives in its room (site/src/islands/page/trip.ts; components/Trip.astro; the room's arrival in
// components/room/Room.astro). Headless only, at device pixels; built on cdp.mjs, like enter.mjs.
//
//   node tools/page-checks/trip.mjs <from room> <to island> <outDir> [--base <origin>] [--settle <ms>] [--hover <ms>]
//        [--net <Mb/s>] [--after <ms>] [--query <...>] [--cold] [--next]
//
// <from room> is a room's path or island id (wyoming, /photography/high-places/), <to island> an island id. It opens
// the first room (with --query added to its address, e.g. 'trip=0'), lets it settle (--settle, default 2500 ms: the
// stills are asked for at idle), optionally throttles the network (--net 20: 20 Mb/s down, 20 ms; the room's own load
// is not throttled), optionally rests the pointer on the link for --hover ms (the film asked for on intent), clicks the
// site bar's link to the second room (its folded list on a narrow window), and records until the second room's
// arrival cover has cleared and --after ms more (default 1200):
//   every animation frame of either document (time, the trip's state, the room's arrival cover)
//   the window as a screencast (1000 px wide JPEGs with their timestamps)
// Then it prints the trip's times from the click (trip.ts, __trip.state(): the poster turned, the film playable, its
// first moving frame, its end, his photograph laid, the navigation), the waits the film had, and three jumps (the
// mean absolute difference per channel at 64 x 38, as enter.mjs's pop):
//   xfade   the last frame of the poster alone against the film's first frame, held, fully in (before it plays)
//   swap    the film's last frame against his photograph laid in its place: round nine's overscan films end on the
//           last 3D frame (no hold), so this is the cut itself, the same jump as live Enter's cut (the 3D against his
//           photograph); round eight's (?trip=old) ended on his photograph, so it was near 0 there
// and how the film was shown (r9-trip): `part` (an overscan film drawn as the window's part of each frame: frames
// drawn, the first and last frame numbers, the clock) or `cover`, and his photograph's rect where it was laid against
// the cut's (the islands page's) rect, in CSS px (round eight's differed by the zoom; round nine's should not)
//   pop     the first room's last frame against the second room's frames before its cover clears or moves (a move on
//           the compositor, Wyoming's, by its scheduled start)
// and saves trip.json, strip.jpg (tiles at even times; legend in strip.txt) and keys.jpg (one row: before the
// click, the poster turned, mid-film, the film's last frame, the last frame before the navigation, the room's
// first frame, the room a second on). Exit 0 clean; 3 on a console error or exception; 4 on a pop over 6 levels or
// no trip (the plain link was taken: its reason is printed); 1 when the page has no trip.
// Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gesture, launch, setViewport, sleep } from './cdp.mjs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const base = opt('base', 'http://127.0.0.1:4814').replace(/\/$/, '');
const settleMs = Number(opt('settle', 2500));
const hoverMs = Number(opt('hover', 0));
const net = Number(opt('net', 0));
const afterMs = Number(opt('after', 1200));
const query = opt('query', '');
// --next: the room's own "Next room" link at its foot (.room-next, .hc-next, .wy-next), brought into the middle of the
// window first, instead of the site bar's (p-next, October 16, 2026); the first one shown (since October 21 the rooms
// end with .room-next under the colophon, and the old .hc-next and .wy-next are there hidden, for ?end=old)
const nextI = argv.indexOf('--next');
const viaNext = nextI >= 0;
if (viaNext) argv.splice(nextI, 1);
const coldI = argv.indexOf('--cold');
const cold = coldI >= 0;
if (cold) argv.splice(coldI, 1);
const [fromArg, to, outDir] = argv;
if (!fromArg || !to || !outDir) {
  console.error('usage: node tools/page-checks/trip.mjs <from room> <to island> <outDir> [--base] [--settle] [--hover] [--net] [--after] [--query] (see the head)');
  process.exit(2);
}
const fromPath = fromArg.startsWith('/') ? fromArg : `/photography/${fromArg}/`;
const url = `${base}${fromPath}${query ? `?${query}` : ''}`;
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);
mkdirSync(outDir, { recursive: true });

const RECORDER = `(() => {
  if (window.top !== window) return;
  const f = (t) => {
    let trip = null, cover = null, moving = false, movesAt = null;
    try { const s = window.__trip && window.__trip.state(); trip = s && s.trip; } catch {}
    // (wyend, October 21) and a move run on the compositor (Room.astro, COMPOSITED: Wyoming) by its scheduled start, as
    // enter.mjs reads it since 5119b92f: Web Animations set going ahead with the hold as their delay, so no style says
    // when the move starts. Without this the move itself was counted as the room's first frames (a "pop" of 20 to 23).
    try { const el = document.querySelector('[data-arrival]'); if (el) { cover = el.hidden ? 0 : Number(getComputedStyle(el).opacity); moving = !el.hidden && (!!el.style.clipPath || el.style.opacity === '0'); for (const a of el.getAnimations ? el.getAnimations({ subtree: true }) : []) { if (a.startTime === null) continue; const at = performance.timeOrigin + a.startTime + (a.effect && a.effect.getTiming ? Number(a.effect.getTiming().delay) || 0 : 0); movesAt = movesAt === null ? at : Math.min(movesAt, at); } } } catch {}
    try { window.__tripSink(JSON.stringify({ t: performance.timeOrigin + t, trip, cover, moving, movesAt, doc: location.pathname })); } catch {}
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
})();`;

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'trip-' });
const { page } = chrome;
const problems = [];
const recs = [];
const frames = [];
const navs = [];
let docNow = '';
page.on((d) => {
  if (d.method === 'Runtime.bindingCalled' && d.params.name === '__tripSink') {
    try { recs.push(JSON.parse(d.params.payload)); } catch {}
  } else if (d.method === 'Page.screencastFrame') {
    frames.push({ ts: d.params.metadata.timestamp * 1000, buf: Buffer.from(d.params.data, 'base64'), doc: docNow });
    void page.send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
  } else if (d.method === 'Page.frameNavigated' && !d.params.frame.parentId) {
    docNow = new URL(d.params.frame.url).pathname;
    navs.push({ ts: Date.now(), doc: docNow });
  } else if (d.method === 'Runtime.exceptionThrown') {
    problems.push(`[${docNow}] exception: ` + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text ?? 'page error'));
  } else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
    problems.push(`[${docNow}] console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  } else if (d.method === 'Log.entryAdded' && (d.params.entry.level === 'error' || d.params.entry.level === 'warning') && !/favicon\.ico$/.test(d.params.entry.url ?? '')) {
    problems.push(`[${docNow}] log.${d.params.entry.level}: ${d.params.entry.text.slice(0, 300)}${d.params.entry.url ? ` (${d.params.entry.url})` : ''}`);
  }
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await page.send('Log.enable');
await page.send('Network.enable');
await page.send('Runtime.addBinding', { name: '__tripSink' });
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
await setViewport(page, W, H, DPR);
await page.send('Page.navigate', { url });
const report = { url, to, window: [W, H, DPR], hoverMs, net, cold };
let code = 0;
const finish = async (c) => {
  const uniq = [...new Set(problems)];
  console.log(uniq.length ? 'problems:\n  ' + uniq.slice(0, 12).join('\n  ') : 'problems: none');
  report.problems = uniq;
  writeFileSync(join(outDir, 'trip.json'), JSON.stringify(report, null, 1));
  await chrome.close();
  process.exit(c || code || (uniq.length ? 3 : 0));
};

// ---- the first room up, settled
let state = null;
for (let i = 0; i < 200 && !state; i++) {
  state = await page.ev('window.__trip ? __trip.state() : null');
  if (!state) await sleep(100);
}
if (!state) {
  console.error('no window.__trip on', url);
  await finish(1);
}
await page.ev('new Promise((r) => document.readyState === "complete" ? r() : addEventListener("load", r, { once: true }))');
await sleep(settleMs);
const film = await page.ev(`__trip.film(${JSON.stringify(to)})`);
report.film = film;
console.log(`from ${fromPath} to ${to}: ${JSON.stringify(state)}\n  film ${JSON.stringify(film)}`);
const toPath = await page.ev(`(() => { const d = JSON.parse(document.querySelector('[data-trips]').textContent); return d.islands.find((i) => i.id === ${JSON.stringify(to)}).href; })()`);
// the link: the bar's, or on a narrow window its fold's, opened by a click on its summary as a visitor opens it
const linkBox = () => page.ev(`(() => {
  const vis = (a) => { const r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight ? r : null; };
  if (${viaNext}) {
    const n = [...document.querySelectorAll('a.room-next, a.hc-next, a.wy-next')].find((e) => e.getClientRects().length);
    if (!n || n.getAttribute('href') !== '${toPath}' || !vis(n)) return null;
    const r = n.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  const a = [...document.querySelectorAll('[data-sitebar] a[href="${toPath}"]')].find(vis);
  if (a) { const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  const s = document.querySelector('[data-sitebar-fold] summary');
  if (!s || !vis(s)) return null;
  const r = s.getBoundingClientRect();
  return { fold: true, x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);
const tap = async (b) => {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
};
// the screencast first (starting it can close an open <details>, the bar's fold on a phone)
if (viaNext) {
  // the visitor's way there: the room scrolled to its foot, the link in the middle of the window, a moment to settle
  await page.ev(`(() => { const n = [...document.querySelectorAll('a.room-next, a.hc-next, a.wy-next')].find((e) => e.getClientRects().length); if (n) n.scrollIntoView({ block: 'center' }); })()`);
  await sleep(2500);
}
await page.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1000, maxHeight: Math.round((1000 * H) / W), everyNthFrame: 1 });
await sleep(250);
let box = await linkBox();
if (box?.fold) {
  await tap(box);
  await sleep(400);
  box = await linkBox();
  if (box?.fold) box = null;
}
if (!box) {
  console.error(`no visible link to ${toPath} ${viaNext ? 'as the room\'s next' : 'in the site bar'}`);
  await finish(1);
}
// --cold: nothing of the trip in the cache (the stills asked for at idle dropped too)
if (cold) await page.send('Network.clearBrowserCache');
if (net) {
  await page.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: (net * 1e6) / 8, uploadThroughput: (10 * 1e6) / 8 });
}
// the pointer comes to the link and presses at once (the film asked for at the press: a cold start), or rests there
// --hover ms first (asked for on the pointer's intent)
await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
if (hoverMs) await sleep(hoverMs);
const tClick = Date.now();
await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });

await sleep(300);
const said = await page.ev(`(() => { const d = document.querySelector('[data-sitebar-fold]'); return { trip: window.__trip ? __trip.state().trip : null, fold: d ? d.open : null, at: document.elementFromPoint(${box.x}, ${box.y})?.closest('a')?.getAttribute('href') ?? null }; })()`);
if (!said?.trip && !said?.__error) console.log(`after the click: no trip on the page (${JSON.stringify(said)})`);
const limit = tClick + 30000;
let navAt = null;
let endAt = null;
while (Date.now() < limit) {
  await sleep(100);
  const nav = navs.find((n) => n.ts > tClick && n.doc !== fromPath);
  if (nav && !navAt) {
    navAt = nav.ts;
    await sleep(400);
    if (!frames.some((f) => f.ts > navAt)) await page.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1000, maxHeight: Math.round((1000 * H) / W), everyNthFrame: 1 });
  }
  if (navAt) {
    const room = recs.filter((r) => r.doc !== fromPath && r.t > navAt - 2000);
    const last = room[room.length - 1];
    if (last && (last.cover === null || last.cover === 0) && Date.now() - navAt > 1500) {
      endAt = Date.now();
      break;
    }
  }
}
await sleep(afterMs);
await page.send('Page.stopScreencast');
await sleep(200);
// the second room still scrolls: a wheel gesture of 2400 px down, and where the page went
if (navAt) {
  const y0 = await page.ev('scrollY');
  await gesture(page, 2400, { x: W / 2, y: H / 2 });
  await sleep(600);
  report.scrolled = Math.round((await page.ev('scrollY')) - y0);
  console.log(`scroll: a 2400 px wheel gesture moved the room ${report.scrolled} px`);
}

// ---- the trip's times (its last state on the first room's page)
const mine = recs.filter((r) => r.doc === fromPath && r.trip);
const trip = mine.length ? mine[mine.length - 1].trip : null;
report.trip = trip;
report.navigatedAt = navAt ? navAt - tClick : null;
// (the trip's times count from its click handler, a few ms after tClick: the press's round trip)
console.log(trip ? `trip: ${trip.how ?? 'unfinished'}${trip.why ? ` (${trip.why})` : ''}; ms from the click: turned ${trip.turned}, playable ${trip.ready}, crossfade ${trip.xfade}, first moving frame ${trip.first}, ended ${trip.ended}, photograph ${trip.photo}, left ${trip.left}${trip.pill !== undefined ? `, pill at ${trip.pill}` : ''}; waits ${trip.waits}${trip.down ? `; down to ${trip.down}` : ""}; navigation seen ${report.navigatedAt} ms` : 'trip: none (the plain link)');
if (!trip || trip.how !== 'film') code = 4;

// ---- the jumps
const rgbOf = (buf) => execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=64:38:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: buf, maxBuffer: 1 << 24 });
const diffOf = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return Math.round((s / a.length) * 10) / 10;
};
frames.sort((a, b) => a.ts - b.ts);
for (const f of frames) f.ms = Math.round(f.ts - tClick);
// a frame's trip time: the click is the trip's 0 (its handler runs within a few ms of the press)
const at = (ms) => frames.filter((f) => f.ms <= ms).pop() ?? frames[0];
const after = (ms) => frames.find((f) => f.ms >= ms) ?? frames[frames.length - 1];
const jumps = {};
if (trip?.xfade !== undefined && trip?.first !== undefined) jumps.xfade = diffOf(rgbOf(at(trip.xfade - 20).buf), rgbOf(at(trip.first - 10).buf));
if (trip?.photo !== undefined) jumps.swap = diffOf(rgbOf(at(trip.photo - 20).buf), rgbOf(after(trip.photo + 20).buf));
let roomFirst = null;
if (navAt) {
  const roomRecs = recs.filter((r) => r.doc !== fromPath && r.t > navAt - 2000);
  const styled = roomRecs.find((r) => r.cover !== null && (r.cover < 0.98 || r.moving))?.t ?? null;
  const scheduled = roomRecs.reduce((m, r) => (typeof r.movesAt === 'number' ? Math.min(m, r.movesAt) : m), Infinity);
  const clearsAt = Number.isFinite(scheduled) ? Math.min(scheduled, styled ?? Infinity) : styled;
  const lastBefore = frames.filter((f) => f.ts < navAt && f.doc !== toPath).pop();
  const room = frames.filter((f) => f.ts >= navAt && (clearsAt === null || f.ts < clearsAt));
  roomFirst = room[0] ?? null;
  if (lastBefore && room.length) {
    const a = rgbOf(lastBefore.buf);
    const diffs = room.slice(0, 30).map((f) => diffOf(a, rgbOf(f.buf)));
    jumps.pop = Math.max(...diffs);
    jumps.popFrames = diffs.length;
    report.roomCover = roomRecs.some((r) => r.cover > 0) ? 'on' : 'none';
  } else jumps.pop = null;
}
report.jumps = jumps;
if (trip) {
  const d = trip.laid && trip.cut ? trip.laid.map((v, k) => Math.round(Math.abs(v - trip.cut[k]) * 10) / 10) : null;
  report.laid = { mode: trip.mode ?? null, laid: trip.laid ?? null, cut: trip.cut ?? null, diff: d };
  console.log(`shown: ${trip.mode ?? '-'}${trip.mode === 'part' ? ` (${trip.drawn} frames drawn, ${trip.firstN} to ${trip.lastN}, by ${trip.clock})` : ''}; photograph laid at ${JSON.stringify(trip.laid ?? null)}, the cut's ${JSON.stringify(trip.cut ?? null)}${d ? `: off by ${d.join(', ')} px (x, y, w, h)` : ''}`);
}
console.log(`jumps (levels, 64 x 38 mean abs): xfade ${jumps.xfade ?? '-'}, swap ${jumps.swap ?? '-'}, pop ${jumps.pop ?? '-'} over ${jumps.popFrames ?? 0} room frames; room cover ${report.roomCover ?? '-'}`);
if ((jumps.pop ?? 0) > 6) {
  console.log('pop: FAIL');
  code = 4;
}

// ---- the pictures
const tileDir = join(outDir, 'tiles');
rmSync(tileDir, { recursive: true, force: true });
mkdirSync(tileDir, { recursive: true });
const TW = 400, TH = Math.round((TW * H) / W / 2) * 2;
const tile = (f, file) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', 'pipe:0', '-vf', `scale=${TW}:${TH}`, '-q:v', '3', file], { input: f.buf });
if (frames.length) {
  const navMs = navAt ? navAt - tClick : null;
  const keys = [
    ['before', at(-50)],
    ['turned', trip?.turned !== undefined ? after(trip.turned + 50) : at(500)],
    ['mid-film', trip?.first !== undefined && trip?.ended !== undefined ? at((trip.first + trip.ended) / 2) : at(2000)],
    ['film end', trip?.photo !== undefined ? at(trip.photo - 20) : at(4000)],
    ['last before nav', navMs !== null ? frames.filter((f) => f.ts < navAt).pop() : frames[frames.length - 1]],
    ['room first', roomFirst ?? frames[frames.length - 1]],
    ['room +1 s', roomFirst ? after(roomFirst.ms + 1000) : frames[frames.length - 1]],
  ];
  keys.forEach(([, f], i) => tile(f, join(tileDir, `k${i}.jpg`)));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(tileDir, 'k%d.jpg'), '-vf', `tile=${keys.length}x1:padding=4:color=black`, '-frames:v', '1', '-q:v', '3', join(outDir, 'keys.jpg')]);
  report.keys = keys.map(([name, f]) => ({ name, ms: f.ms }));
  // the strip: 24 tiles at even times
  const t0 = -150, t1 = frames[frames.length - 1].ms;
  const legend = [];
  for (let i = 0; i < 24; i++) {
    const f = at(t0 + ((t1 - t0) * i) / 23);
    tile(f, join(tileDir, `s${String(i).padStart(2, '0')}.jpg`));
    legend.push(`${String(i + 1).padStart(2)}  ${String(f.ms).padStart(6)} ms  ${f.doc}`);
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(tileDir, 's%02d.jpg'), '-vf', 'tile=6x4:padding=4:color=black', '-frames:v', '1', '-q:v', '3', join(outDir, 'strip.jpg')]);
  writeFileSync(join(outDir, 'strip.txt'), `${url} to ${to}\ntiles left to right, top to bottom; ms from the click\n${legend.join('\n')}\nkeys.jpg: ${report.keys.map((k) => `${k.name} ${k.ms} ms`).join(' | ')}\n`);
  console.log(`keys: ${join(outDir, 'keys.jpg')} (${report.keys.map((k) => `${k.name} ${k.ms}`).join(', ')})`);
}
rmSync(tileDir, { recursive: true, force: true });
await finish(0);
