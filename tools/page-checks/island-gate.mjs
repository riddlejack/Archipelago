// The island's visible-window pass: how an island page paces its frames on the real screen. Headless Chrome
// presents at 60 Hz with no display behind it, so the governor's reading of a 120 Hz screen and its clean 60 lock
// can only be seen here. A VISIBLE Chrome window, viewport 2000x1200 CSS px at 2x on the built-in display (the same
// placement as gate.mjs), opens on Jack's screen for about half a minute: run it once at the end of a piece, after
// saying so, under the timing lock (mkdir tools/page-checks/.timing-lock; rmdir after), and note other Chromes.
//
//   node tools/page-checks/island-gate.mjs <url> <outDir> [idleSeconds=10]
//
// It lets the island turn by itself for idleSeconds, then drags the orbit with real mouse events for 2 s, lets go
// and watches 4 s more. For each stretch it prints the animation frames' intervals (median, p95, worst), how many
// fell near one display period, near two, and elsewhere, and how often consecutive frames switched between one and
// two periods (alternation: the judder a 60 lock exists to prevent). Then __island.info() (display Hz as the
// governor read it, tier, rate lock) and every governor change. One screenshot is saved for the record.
// Numbers are frames' start times as the page sees them, not photons: say so.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, sleep, CHROME } from './cdp.mjs';

const [rawUrl, out, idleArg] = process.argv.slice(2);
if (!rawUrl || !out) { console.error('usage: node tools/page-checks/island-gate.mjs <url> <outDir> [idleSeconds=10]'); process.exit(2); }
const idle = Number(idleArg ?? 10);
const url = /[?&]governor\b/.test(rawUrl) ? rawUrl : rawUrl + (rawUrl.includes('?') ? '&' : '?') + 'governor';
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'island-gate-'));
const chrome = spawn(CHROME, ['--remote-debugging-port=0', `--user-data-dir=${dir}`, '--window-size=1200,800', '--window-position=20,40', '--no-first-run',
  '--no-default-browser-check', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--hide-scrollbars', '--app=about:blank'], { stdio: 'ignore' });
const done = () => { try { chrome.kill('SIGTERM'); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on('exit', done); process.on('SIGINT', () => process.exit(130)); process.on('SIGTERM', () => process.exit(130));

let port = 0, wsPath = '';
for (let i = 0; i < 100 && !port; i++) { try { const [p, w] = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n'); port = +p; wsPath = w; } catch {} if (!port) await sleep(100); }
let target; for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!target) await sleep(100); }
const page = await connect(target.webSocketDebuggerUrl);
const browser = await connect(`ws://127.0.0.1:${port}${wsPath.trim()}`);
const logs = [];
page.on((d) => {
  if (d.method === 'Runtime.consoleAPICalled') { const t = (d.params.args ?? []).map((x) => x.value ?? x.description ?? '').join(' '); if (/governor|error|warn/i.test(t) || d.params.type === 'error' || d.params.type === 'warning') logs.push(`${d.params.type}: ${t}`); }
  if (d.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? ''));
});
await page.send('Page.enable'); await page.send('Runtime.enable');
// the viewport to exactly 2000 x 1200 CSS px on the built-in display (place and size in ONE call; see gate.mjs)
const { windowId } = await browser.send('Browser.getWindowForTarget', { targetId: target.id });
await browser.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
for (let i = 0; i < 6; i++) {
  const v = await page.ev('({w: innerWidth, h: innerHeight})');
  if (v.w === 2000 && v.h === 1200) break;
  const { bounds } = await browser.send('Browser.getWindowBounds', { windowId });
  await browser.send('Browser.setWindowBounds', { windowId, bounds: { left: 30, top: 39, width: bounds.width + 2000 - v.w, height: bounds.height + 1200 - v.h } });
  await sleep(400);
}
await page.send('Page.navigate', { url });
for (let i = 0; i < 100; i++) { if (await page.ev('!!(window.__island && window.__island.ready)')) break; await sleep(200); }
const ready = await page.ev('window.__island.ready.then(() => true)');
const win = await page.ev('({w: innerWidth, h: innerHeight, dpr: devicePixelRatio, vis: document.visibilityState})');
console.log('window', JSON.stringify(win), 'ready', ready);
if (win.w !== 2000 || win.h !== 1200 || win.dpr !== 2 || win.vis !== 'visible') console.log('NOTE: not the gate window (2000x1200 at 2x, visible): numbers are for this window only');
await sleep(2500);

/** Sample animation-frame intervals in the page for ms milliseconds. */
const sample = async (ms) => page.ev(`new Promise((res) => { const a = []; let p = performance.now(); const t0 = p; const f = (t) => { a.push(t - p); p = t; if (t - t0 < ${ms}) requestAnimationFrame(f); else res(a.slice(2)); }; requestAnimationFrame(f); })`);
const read = (a, P) => {
  const s = a.slice().sort((x, y) => x - y);
  const q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2);
  const bin = (x) => (Math.abs(x - P) < P * 0.22 ? 1 : Math.abs(x - 2 * P) < P * 0.3 ? 2 : 0);
  const b = a.map(bin);
  let alt = 0;
  for (let i = 1; i < b.length; i++) if (b[i] && b[i - 1] && b[i] !== b[i - 1]) alt++;
  return { frames: a.length, median: q(0.5), p95: q(0.95), worst: +s[s.length - 1].toFixed(1), onePeriod: b.filter((x) => x === 1).length, twoPeriods: b.filter((x) => x === 2).length, other: b.filter((x) => x === 0).length, alternations: alt };
};
const info0 = await page.ev('window.__island.info()');
const P = 1000 / (info0.displayHz || 60);
console.log('info at start', JSON.stringify({ displayHz: info0.displayHz, tier: info0.tier, rateLock: info0.rateLock, stride: info0.stride, backend: info0.backend, canvas: info0.canvas }));
const a1 = await sample(idle * 1000);
const infoIdle = await page.ev('window.__island.info()');
const Pi = 1000 / (infoIdle.displayHz || 60);
console.log('idle (the island turning by itself)', JSON.stringify(read(a1, Pi)), 'display period', Pi.toFixed(2), 'ms');
// a real drag across the island: 2 s, an event every 8 ms, then release
const drag = (async () => {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 620 });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 620, button: 'left', clickCount: 1 });
  for (let i = 0; i <= 250; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700 + 600 * (i / 250), y: 620 - 60 * Math.sin((i / 250) * Math.PI), button: 'left', buttons: 1 }); await sleep(8); }
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1300, y: 620, button: 'left', clickCount: 1 });
})();
const a2 = await sample(2200);
await drag;
console.log('during a drag', JSON.stringify(read(a2, Pi)));
const a3 = await sample(4000);
console.log('after release', JSON.stringify(read(a3, Pi)));
const shot = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
writeFileSync(join(out, 'window.jpg'), Buffer.from(shot.data, 'base64'));
const info1 = await page.ev('window.__island.info()');
console.log('info at end', JSON.stringify({ displayHz: info1.displayHz, tier: info1.tier, rateLock: info1.rateLock, stride: info1.stride, view: info1.view }));
console.log(logs.length ? logs.join('\n') : 'no governor changes, warnings or errors logged');
writeFileSync(join(out, 'intervals.json'), JSON.stringify({ url, win, info0, infoIdle, info1, idle: a1, drag: a2, after: a3, logs }));
done(); process.exit(0);
