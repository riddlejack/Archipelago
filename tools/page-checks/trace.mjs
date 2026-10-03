// Trace one scroll stretch and say where the time goes, by thread and event name.
//   node trace.mjs <url> <fromY> <toY>
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, from = '2000', to = '10000'] = process.argv.slice(2);
const PORT = 9333 + Math.floor(Math.random() * 400);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'trace-'))}`, '--window-size=2000,1200',
  '--force-device-scale-factor=2', '--use-angle=metal', '--enable-gpu', '--no-first-run', '--hide-scrollbars', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser, target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); browser = (await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl; } catch {} await sleep(200); }
const connect = async (u) => { const ws = new WebSocket(u); await new Promise((r) => (ws.onopen = r)); let id = 0; const pending = new Map(); const handlers = []; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } else for (const h of handlers) h(d); }; return { send: (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, (d) => res(d.result ?? d)); ws.send(JSON.stringify({ id: i, method, params })); }), on: (h) => handlers.push(h), close: () => ws.close() }; };
const page = await connect(target.webSocketDebuggerUrl);
const br = await connect(browser);
const ev = async (expression) => (await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
await page.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 1200, deviceScaleFactor: 2, mobile: false });
await (typeof page !== 'undefined' ? page : {send}).send('Page.enable');
const pre = [];
if (process.env.DPR1) pre.push("Object.defineProperty(window,'devicePixelRatio',{get:()=>1});");
if (process.env.NOFX) pre.push("addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='*,*::before,*::after{filter:none!important;backdrop-filter:none!important;-webkit-mask-image:none!important;mask-image:none!important}';document.head.appendChild(st);});");
if (process.env.HIDE) pre.push("addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent=" + JSON.stringify(process.env.HIDE + '{display:none!important}') + ";document.head.appendChild(st);});");
if (process.env.KILLRAF) pre.push("addEventListener('load',()=>setTimeout(()=>{window.requestAnimationFrame=()=>0;for(const c of document.querySelectorAll('canvas'))c.remove();},2500));");
if (process.env.NOBF) pre.push("addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';document.head.appendChild(st);});");
if (process.env.NOIMG) pre.push("addEventListener('load',()=>setTimeout(()=>{for(const i of document.querySelectorAll('img'))i.style.visibility='hidden';},2500));");
if (pre.length) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: pre.join('\n') });
await page.send('Page.navigate', { url });
await sleep(6000);
if (process.env.VERIFY) console.log('verify', JSON.stringify(await ev(`({dpr: devicePixelRatio, canvases: document.querySelectorAll('canvas').length, hidden: [...document.querySelectorAll('canvas')].filter(c=>getComputedStyle(c).display==='none').length, raf: String(window.requestAnimationFrame).slice(0,30)})`)));
const scroll = (d, speed = 2400) => page.send('Input.synthesizeScrollGesture', { x: 1000, y: 600, yDistance: -d, speed, gestureSourceType: 'mouse' });
// warm pass: down through the stretch and back, so one-time setup is not what we trace
await scroll(+to, 4000); await sleep(1000); await scroll(-(+to - +from), 4000); await sleep(1500);
const events = [];
br.on((d) => { if (d.method === 'Tracing.dataCollected') events.push(...d.params.value); });
const done = new Promise((r) => br.on((d) => d.method === 'Tracing.tracingComplete' && r()));
await br.send('Tracing.start', { traceConfig: { includedCategories: ['toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'gpu', 'cc', 'viz', 'blink', 'loading'], excludedCategories: ['*'] }, transferMode: 'ReportEvents' });
const t0 = Date.now();
await scroll(+to - +from);
const wall = Date.now() - t0;
await br.send('Tracing.end'); await done;
// threads
const tname = new Map(), pname = new Map();
for (const e of events) { if (e.ph === 'M' && e.name === 'thread_name') tname.set(`${e.pid}:${e.tid}`, e.args.name); if (e.ph === 'M' && e.name === 'process_name') pname.set(e.pid, e.args.name); }
const X = events.filter((e) => e.ph === 'X' && e.dur);
const key = (e) => `${pname.get(e.pid) ?? e.pid} / ${tname.get(`${e.pid}:${e.tid}`) ?? e.tid}`;
// busy time per thread from top-level tasks
const busy = new Map();
for (const e of X) if (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask' || e.name === 'ThreadPool_RunTask') busy.set(key(e), (busy.get(key(e)) ?? 0) + e.dur / 1000);
const tot = (n) => X.filter((e) => e.name === n).reduce((a, e) => a + e.dur / 1000, 0);
const presents = X.filter((e) => e.name === 'ImageTransportSurfaceOverlayMac::Present');
const gpuMain = [...busy].find(([k]) => k.includes('CrGpuMain'))?.[1] ?? 0, renMain = [...busy].find(([k]) => k.includes('CrRendererMain'))?.[1] ?? 0;
const mem = Math.max(0, ...X.filter((e) => e.name === 'GPUTask').map((e) => e.args?.data?.used_bytes ?? 0));
console.log(`SUMMARY ${from}->${to} wall ${wall} ms | frames presented ${presents.length} (${(presents.length / wall * 1000).toFixed(0)} fps) | GPU main busy ${gpuMain.toFixed(0)} ms | backpressure ${tot('CALayerTreeCoordinator::ApplyBackpressure').toFixed(0)} ms | renderer main busy ${renMain.toFixed(0)} ms | GPU memory ${(mem / 1048576).toFixed(0)} MB`);
if (process.env.QUIET) { page.close(); br.close(); chrome.kill(); process.exit(0); }
console.log(`scrolled ${from} -> ${to} in ${wall} ms; ${events.length} trace events`);
console.log('\nbusy ms per thread (top-level tasks):');
for (const [k, v] of [...busy].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`${v.toFixed(0).padStart(7)}  ${k}`);
// time by event name per thread, for names that are not generic wrappers
const skip = new Set(['RunTask', 'ThreadControllerImpl::RunTask', 'ThreadPool_RunTask', 'SimpleWatcher::OnHandleReady', 'Receive mojo message', 'Closure', 'TaskGraphRunner::RunTask']);
const by = new Map();
for (const e of X) { if (skip.has(e.name)) continue; const k = `${key(e)} :: ${e.name}`; const a = by.get(k) ?? { n: 0, d: 0, max: 0 }; a.n++; a.d += e.dur / 1000; a.max = Math.max(a.max, e.dur / 1000); by.set(k, a); }
console.log('\ntotal ms / count / longest ms, by thread and event:');
for (const [k, a] of [...by].sort((x, y) => y[1].d - x[1].d).slice(0, 40)) console.log(`${a.d.toFixed(0).padStart(7)} ${String(a.n).padStart(6)} ${a.max.toFixed(0).padStart(6)}  ${k}`);
console.log('\nlongest single events:');
for (const e of X.filter((e) => !skip.has(e.name)).sort((a, b) => b.dur - a.dur).slice(0, 25)) console.log(`${(e.dur / 1000).toFixed(0).padStart(6)} ms  ${key(e)} :: ${e.name}  ${JSON.stringify(e.args ?? {}).slice(0, 160)}`);
page.close(); br.close(); chrome.kill(); process.exit(0);
