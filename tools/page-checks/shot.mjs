// Screenshots of a page at Jack's window (2000x1200 CSS px), saved half size as JPEG, at given scroll positions.
// Scrolls with real wheel-style gestures from the top, so scroll-driven scenes arrive the way a visitor meets them.
//   node shot.mjs <url> <outPrefix> <y1,y2,...> [settleMs=1500] [width=2000] [height=1200]
// A position may be written "y" or "#selector+offset" (the element's page top plus an offset, e.g. "#mountains-600").
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, prefix, list, settle = '1500', W = '2000', Hh = '1200'] = process.argv.slice(2);
if (!url || !prefix || !list) { console.error('usage: node shot.mjs <url> <outPrefix> <y1,y2,...> [settleMs] [width] [height]'); process.exit(1); }
const PORT = 9800 + Math.floor(Math.random() * 400);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shot-'))}`,
  `--window-size=${W},${Hh}`, '--use-angle=metal', '--enable-gpu', '--no-first-run', '--hide-scrollbars', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {} await sleep(200); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'exception'); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('console.error: ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200)); };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, (d) => res(d.result ?? d)); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +Hh, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await sleep(5000);
let at = 0;
for (const raw of list.split(',')) {
  let y = Number(raw);
  if (Number.isNaN(y)) {
    const m = raw.match(/^(.*?)([+-]\d+)?$/);
    y = await ev(`(() => { const e = document.querySelector(${JSON.stringify(m[1])}); return e ? Math.round(e.getBoundingClientRect().top + scrollY) + ${Number(m[2] || 0)} : -1; })()`);
    if (y < 0) { console.log(`${raw}: no such element`); continue; }
  }
  const d = y - at;
  if (d !== 0) await send('Input.synthesizeScrollGesture', { x: +W / 2, y: +Hh / 2, yDistance: -d, speed: 3000, gestureSourceType: 'mouse' });
  await sleep(+settle);
  at = await ev('Math.round(scrollY)');
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
  const file = `${prefix}-${String(raw).replace(/[^\w+-]/g, '')}.jpg`;
  writeFileSync(file, Buffer.from(shot.data, 'base64'));
  if (!process.env.FULL) execFileSync('sips', ['-Z', '1000', file], { stdio: 'ignore' });
  console.log(`${file}  (scrollY ${at})`);
}
if (errors.length) console.log('page errors:\n' + [...new Set(errors)].slice(0, 10).join('\n'));
ws.close(); chrome.kill(); process.exit(0);
