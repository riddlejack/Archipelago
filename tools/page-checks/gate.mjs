// The gate's own eyes: a VISIBLE Chrome window at Jack's size (2000x1200 at 2x), real wheel gestures, full-resolution
// frames while it moves, and the page's own frame times.  node gate.mjs <url> <outdir> <step> [<step> ...]
// steps:  goto:Y | slow:TOY:PXPERSEC | flick:DY | wait:MS | shot:NAME | seq:N:MS:NAME | ft:NAME (print frame times since last ft) | mouse:X:Y | sweep:X0:Y0:X1:Y1:MS
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, sleep, CHROME } from './cdp.mjs';
const [url, out, ...steps] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'gate-'));
const headless = process.env.HEADLESS ? ['--headless=new'] : [];
const chrome = spawn(CHROME, [...headless, '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--window-size=2000,1300', '--window-position=40,40',
  '--use-angle=metal', '--enable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-features=Translate', 'about:blank'], { stdio: 'ignore' });
const done = () => { try { chrome.kill('SIGKILL'); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on('exit', done); process.on('SIGINT', () => process.exit(130)); process.on('uncaughtException', (e) => { console.error(e); process.exit(2); });
let port = 0;
for (let i = 0; i < 100 && !port; i++) { try { port = Number(readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch {} if (!port) await sleep(100); }
let target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!target) await sleep(100); }
const p = await connect(target.webSocketDebuggerUrl);
const errors = [];
p.on((d) => { if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'exception'); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('console.error: ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200)); });
await p.send('Runtime.enable'); await p.send('Page.enable');
await p.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 1200, deviceScaleFactor: 2, mobile: false });
await p.send('Page.navigate', { url });
await sleep(6000);
await p.ev(`(() => { window.__ft = []; let l = performance.now(); const f = (t) => { __ft.push([Math.round(t), +(t - l).toFixed(1), Math.round(scrollY)]); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
console.log('visible:', await p.ev('document.visibilityState'), 'dpr', await p.ev('devicePixelRatio'), 'inner', await p.ev('innerWidth+"x"+innerHeight'), 'docH', await p.ev('document.documentElement.scrollHeight'));
const shot = async (name) => { const r = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); const y = await p.ev('Math.round(scrollY)'); const f = `${out}/${name}-y${String(y).padStart(5, '0')}.jpg`; writeFileSync(f, Buffer.from(r.data, 'base64')); return f; };
const wheel = (dy, speed) => p.send('Input.synthesizeScrollGesture', { x: 1100, y: 640, yDistance: -dy, speed, gestureSourceType: 'mouse' });
let n = 0;
for (const s of steps) {
  const [op, ...a] = s.split(':');
  if (op === 'goto') { const y = await p.ev('Math.round(scrollY)'); if (+a[0] !== y) await wheel(+a[0] - y, 6000); await sleep(1500); }
  else if (op === 'slow') { const y = await p.ev('Math.round(scrollY)'); const g = wheel(+a[0] - y, +a[1]); let i = 0; let over = false; g.then(() => (over = true)); while (!over) { await shot(`slow${n}-${String(i++).padStart(3, '0')}`); } n++; }
  else if (op === 'flick') { const g = wheel(+a[0], 8000); let i = 0; let over = false; g.then(() => (over = true)); while (!over) { await shot(`flick${n}-${String(i++).padStart(3, '0')}`); } for (let j = 0; j < 4; j++) { await shot(`flick${n}-after${j}`); await sleep(120); } n++; }
  else if (op === 'wait') await sleep(+a[0]);
  else if (op === 'shot') console.log(await shot(a[0]));
  else if (op === 'seq') { for (let i = 0; i < +a[0]; i++) { await shot(`${a[2]}-${String(i).padStart(2, '0')}`); await sleep(+a[1]); } }
  else if (op === 'mouse') await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: +a[0], y: +a[1] });
  else if (op === 'sweep') { const N = Math.max(2, Math.round(+a[4] / 16)); for (let i = 0; i <= N; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: +a[0] + (+a[2] - +a[0]) * i / N, y: +a[1] + (+a[3] - +a[1]) * i / N }); await sleep(16); } }
  else if (op === 'ft') { const ft = await p.ev('(() => { const a = window.__ft.splice(0); return a; })()'); const d = ft.map((x) => x[1]).slice(2); d.sort((x, y) => x - y); const q = (k) => d[Math.min(d.length - 1, Math.floor(k * d.length))]; console.log(`ft ${a[0]}: frames ${d.length} median ${q(0.5)} p95 ${q(0.95)} max ${d[d.length - 1]} over20 ${d.filter((x) => x > 20).length} over34 ${d.filter((x) => x > 34).length}`); }
  else if (op === 'ev') console.log(JSON.stringify(await p.ev(a.join(':'))));
}
if (errors.length) console.log('page errors:\n' + [...new Set(errors)].slice(0, 10).join('\n'));
p.close(); done(); process.exit(0);
