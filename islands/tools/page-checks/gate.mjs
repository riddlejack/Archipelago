// The gate's eyes (written October 7, 2026, for High places, after downscaled stills passed everything Jack rejected).
// A VISIBLE Chrome window (not headless), its viewport exactly 2000x1200 CSS px at the display's own 2x, on the
// built-in display (2056x1329 points, 120 Hz; the two externals are 1080p at 1x and a window there does not count: the
// script refuses and exits 3). It scrolls with real gestures and saves every frame the screencast presents, 4000x2400,
// about 18 a second. It opens on Jack's screen: keep runs under 30 s. Tile the frames with gate-tiles.py and delete
// the folder (a frame is about 1 MB). Frames are not motion: say so.
//   node gate.mjs <url> <outDir> <step> [<step> ...]
// steps:  to:<y>@<px/s>   scroll to page y at that speed, recording      wait:<ms>   record for that long
//         jump:<y>        go there without recording (gestures at 6000 px/s), then settle 1.5 s
//         move:<x>,<y>    mouse move (window px), recorded 600 ms         click:<x>,<y>
//         prof:<y>@<px/s> scroll there WITHOUT the screencast and report the animation frames' times
//         drag:x0,y0,x1,y1@ms  (water-2's addition) the mouse moved along a line over ms, an event every 16 ms, recorded
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, sleep, CHROME } from './cdp.mjs';
const [url, out, ...steps] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'gate-'));
const chrome = spawn(CHROME, ['--remote-debugging-port=0', `--user-data-dir=${dir}`, '--window-size=1200,800', '--window-position=20,40', '--no-first-run', '--no-default-browser-check',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--hide-scrollbars', `--app=about:blank`], { stdio: 'ignore' });
const done = () => { try { chrome.kill('SIGTERM'); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on('exit', done); process.on('SIGINT', () => process.exit(130)); process.on('SIGTERM', () => process.exit(130));
let port = 0, wsPath = '';
for (let i = 0; i < 100 && !port; i++) { try { const [p, w] = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n'); port = +p; wsPath = w; } catch {} if (!port) await sleep(100); }
let target; for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!target) await sleep(100); }
const page = await connect(target.webSocketDebuggerUrl);
const browser = await connect(`ws://127.0.0.1:${port}${wsPath.trim()}`);
await page.send('Page.enable'); await page.send('Runtime.enable');
// the viewport to exactly 2000 x 1200 CSS px
const { windowId } = await browser.send('Browser.getWindowForTarget', { targetId: target.id });
// on the primary display (2056 x 1329 points at 2x, 120 Hz: Jack's), whichever display has the focus
await browser.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
for (let i = 0; i < 6; i++) {
  const v = await page.ev('({w: innerWidth, h: innerHeight})');
  if (v.w === 2000 && v.h === 1200) break;
  const { bounds } = await browser.send('Browser.getWindowBounds', { windowId });
  // (place and size in ONE call: the window is wider than the display's free width beside the Dock, and a later call
  // that only moves or only sizes it lets macOS push it to an external display)
  await browser.send('Browser.setWindowBounds', { windowId, bounds: { left: 30, top: 39, width: bounds.width + 2000 - v.w, height: bounds.height + 1200 - v.h } });
  await sleep(400);
}
await page.send('Page.navigate', { url });
await sleep(6000);
const info = await page.ev('({w: innerWidth, h: innerHeight, dpr: devicePixelRatio, vis: document.visibilityState, H: document.documentElement.scrollHeight})');
console.log('window', JSON.stringify(info));
if (info.w !== 2000 || info.h !== 1200 || info.dpr !== 2 || info.vis !== 'visible') { console.error('NOT the gate window (need 2000x1200 at 2x, visible): stopping'); done(); process.exit(3); }
let n = 0, rec = false, tag = '';
const log = [];
page.on(async (d) => {
  if (d.method !== 'Page.screencastFrame') return;
  page.send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
  if (!rec) return;
  const y = Math.round(d.params.metadata.scrollOffsetY ?? -1), t = d.params.metadata.timestamp;
  const f = `${String(n++).padStart(4, '0')}-${tag}-y${y}.jpg`;
  writeFileSync(join(out, f), Buffer.from(d.params.data, 'base64'));
  log.push({ f, y, t });
});
await page.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 4000, maxHeight: 2400, everyNthFrame: 1 });
const at = async () => Math.round(await page.ev('scrollY'));
const scrollTo = async (y, speed) => { const d = y - (await at()); if (d) await page.send('Input.synthesizeScrollGesture', { x: 1200, y: 600, yDistance: -d, speed, gestureSourceType: 'mouse' }); };
let k = 0;
for (const s of steps) {
  const [op, arg = ''] = s.split(':'); tag = `s${k++}${op}`;
  if (op === 'jump') { rec = false; for (let i = 0; i < 8 && Math.abs((await at()) - +arg) > 2; i++) { await scrollTo(+arg, 6000); await sleep(900); } await sleep(900); }
  else if (op === 'to') { const [y, sp] = arg.split('@'); rec = true; await scrollTo(+y, +sp || 600); await sleep(700); rec = false; }
  else if (op === 'wait') { rec = true; await sleep(+arg); rec = false; }
  else if (op === 'move' || op === 'click') {
    const [x, y] = arg.split(',').map(Number); rec = true;
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    if (op === 'click') { await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); }
    await sleep(600); rec = false;
  } else if (op === 'drag') {
    // drag:x0,y0,x1,y1@ms : the mouse moved along a line as a hand moves it (an event every 16 ms), recorded, and 600 ms after
    const [pts, ms = '600'] = arg.split('@'); const [x0, y0, x1, y1] = pts.split(',').map(Number); rec = true;
    const steps = Math.max(2, Math.round(+ms / 16));
    for (let i = 0; i <= steps; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps }); await sleep(16); }
    await sleep(600); rec = false;
  } else if (op === 'prof') {
    const [y, sp] = arg.split('@');
    await page.send('Page.stopScreencast'); await sleep(300);
    await page.ev(`(() => { const a = window.__ft = []; let p = performance.now(); const f = (t) => { a.push(t - p); p = t; if (!window.__ftStop) requestAnimationFrame(f); }; window.__ftStop = false; requestAnimationFrame(f); })()`);
    await scrollTo(+y, +sp || 600); await sleep(500);
    const r = await page.ev(`(() => { window.__ftStop = true; const a = window.__ft.slice(2).sort((x, y) => x - y); const q = (p) => a[Math.min(a.length - 1, Math.floor(a.length * p))]; return { frames: a.length, median: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), worst: +a[a.length - 1].toFixed(1), over20: a.filter((x) => x > 20).length }; })()`);
    console.log(tag, s, JSON.stringify(r));
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 4000, maxHeight: 2400, everyNthFrame: 1 });
  }
  console.log(tag, s, 'scrollY', await at(), 'frames', n);
}
writeFileSync(join(out, 'log.json'), JSON.stringify({ info, log }));
await page.send('Page.stopScreencast');
done(); process.exit(0);
