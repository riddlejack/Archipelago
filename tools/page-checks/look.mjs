// The gate's eyes: a VISIBLE Google Chrome window (not headless, so the page presents at the screen's real rate and
// the rooms' governor reads it truly) at 2000x1200 CSS px, 2x, driven through the DevTools protocol with real scroll
// gestures, saving frames for looking at. Written October 7, 2026 for the Holy Cities elevator, after downscaled
// stills from headless Chrome passed joins Jack rejected. HEADLESS=1 runs the same thing headless (for iterating).
//
//   node tools/page-checks/look.mjs <url> <outDir> sweep <fromY> <toY> <step> [settleMs=350] [scale=0.5]
//       a frame every <step> px going down (d-<y>.jpg), then the same coming back up (u-<y>.jpg)
//   node tools/page-checks/look.mjs <url> <outDir> crop <x> <yInWindow> <w> <h> <fromY> <toY> <step> [settleMs=350]
//       the same passes, but only that rectangle of the window, at 1:1 device pixels (a 1000x600 CSS px rectangle is
//       a 2000x1200 image): this is how a join, the rail and a gutter are judged
//   node tools/page-checks/look.mjs <url> <outDir> hold <y> <count> <everyMs> [scale=0.5]
//       frames over time at one position (what moves on its own clock)
//   node tools/page-checks/look.mjs <url> <outDir> flick <fromY> <dy> <n> [scale=0.5]
//       n flicks of dy px at 7,000 px/s (dy < 0 flicks up); a frame right after each (…-a) and 400 ms later (…-b)
//
// scale: 1 keeps device pixels (4000x2400); 0.5 is 2000 px wide. Positions are page offsets in px.
// Prints the page's height and visibility first; "vis":"visible" is the point of the tool.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [url, outDir, mode, ...rest] = process.argv.slice(2);
if (!url || !outDir || !mode) { console.error('usage: see the head of this file'); process.exit(2); }
mkdirSync(outDir, { recursive: true });
const W = 2000, H = 1200, DPR = 2;
const dir = mkdtempSync(join(tmpdir(), 'look-'));
const chrome = spawn(CHROME, [
  ...(process.env.HEADLESS ? ['--headless=new', '--use-angle=metal', '--enable-gpu', `--force-device-scale-factor=${DPR}`] : []),
  '--remote-debugging-port=0', `--user-data-dir=${dir}`, `--window-size=${W},${H + 90}`, '--window-position=0,0',
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion',
  '--autoplay-policy=no-user-gesture-required', 'about:blank',
], { stdio: 'ignore' });
const done = () => { try { chrome.kill('SIGTERM'); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on('exit', done);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(130));

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  const logs = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error');
    else if (d.method === 'Runtime.consoleAPICalled') { const t = (d.params.args ?? []).map((x) => x.value ?? x.description ?? '').join(' '); if (/governor/i.test(t)) logs.push(t); }
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, (d) => res(d.result ?? d)); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
  return { send, ev, errors, logs, close: () => ws.close() };
}

let port = 0;
for (let i = 0; i < 100 && !port; i++) { try { port = Number(readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch {} if (!port) await sleep(100); }
let target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!target) await sleep(100); }
const page = await connect(target.webSocketDebuggerUrl);
await page.send('Page.enable');
await page.send('Runtime.enable');
await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
await page.send('Page.navigate', { url });
await sleep(3500);
await page.ev(`console.info('governor: (look.mjs is listening for the governor)')`);
console.log(JSON.stringify(await page.ev(`({H: document.documentElement.scrollHeight, vis: document.visibilityState, w: innerWidth, h: innerHeight, dpr: devicePixelRatio})`)));

const pad = (n, w = 5) => String(Math.round(n)).padStart(w, '0');
/** A frame of the window, or of one rectangle of it (CSS px, window coordinates) at the given scale of device px. */
const shot = async (name, scale = 0.5, rect = null) => {
  const y = await page.ev('scrollY');
  const clip = rect ? { x: rect.x, y: y + rect.y, width: rect.w, height: rect.h, scale } : { x: 0, y, width: W, height: H, scale };
  const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: rect ? 92 : 82, clip });
  writeFileSync(join(outDir, name + '.jpg'), Buffer.from(r.data, 'base64'));
};
const gest = (dy, speed = 2400) => page.send('Input.synthesizeScrollGesture', { x: 1000, y: 600, yDistance: -dy, speed, gestureSourceType: 'mouse' });
const goto = async (y) => {
  for (let i = 0; i < 80; i++) {
    const d = y - (await page.ev('scrollY'));
    if (Math.abs(d) < 2) break;
    await gest(Math.sign(d) * Math.min(Math.abs(d), 1800), 6000);
  }
};
const passes = async (from, to, step, settle, take) => {
  await goto(from); await sleep(800);
  for (let y = from; y <= to; y += step) { await goto(y); await sleep(settle); await take(`d-${pad(y)}`); }
  for (let y = to; y >= from; y -= step) { await goto(y); await sleep(settle); await take(`u-${pad(y)}`); }
};

const n = rest.map(Number);
if (mode === 'sweep') {
  const [from, to, step, settle = 350, scale = 0.5] = n;
  await passes(from, to, step, settle, (name) => shot(name, scale));
} else if (mode === 'crop') {
  const [x, y, w, h, from, to, step, settle = 350] = n;
  await passes(from, to, step, settle, (name) => shot(name, 1, { x, y, w, h }));
} else if (mode === 'hold') {
  const [y, count, every, scale = 0.5] = n;
  await goto(y); await sleep(600);
  for (let i = 0; i < count; i++) { await shot(`h-${pad(y)}-${pad(i, 2)}`, scale); await sleep(every); }
} else if (mode === 'flick') {
  const [from, dy, count, scale = 0.5] = n;
  await goto(from); await sleep(800);
  for (let i = 0; i < count; i++) {
    await gest(dy, 7000);
    const y = await page.ev('scrollY');
    await shot(`f-${pad(i, 2)}-${pad(y)}-a`, scale);
    await sleep(400);
    await shot(`f-${pad(i, 2)}-${pad(y)}-b`, scale);
  }
} else { console.error(`unknown mode ${mode}`); }
// with ?governor in the address the rooms' quality governor logs each change of tier: printed here, since a room
// that has fallen to its still tier shows none of what is being judged
if (page.logs.length) console.log(page.logs.join('\n'));
console.log('tier at the end:', await page.ev(`document.documentElement.dataset.tier ?? document.querySelector('[data-tier]')?.dataset.tier ?? 'unknown'`));
if (page.errors.length) console.log('page errors:', [...new Set(page.errors)].slice(0, 8).join(' | '));
console.log('done at', await page.ev('scrollY'));
page.close();
done();
process.exit(0);
