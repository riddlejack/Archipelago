// Scroll profile: real compositor wheel-style scroll gestures through a page in headless Chrome (GPU on),
// per-segment main-thread breakdown (script / layout / style), frame deltas, and long-animation-frame attribution.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2];
const SEG = Number(process.argv[3] || 1200);
const SPEED = Number(process.argv[4] || 2400);
const PORT = 9333 + Math.floor(Math.random() * 400);
const dir = mkdtempSync(join(tmpdir(), 'scrollprof-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--window-size=2000,1200',
  '--force-device-scale-factor=2', '--use-angle=metal', '--enable-gpu', '--no-first-run', '--hide-scrollbars', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); target = l.find((t) => t.type === 'page'); if (target) break; } catch {}
  await sleep(200);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, (d) => res(d.result ?? d)); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;

await send('Performance.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 1200, deviceScaleFactor: 2, mobile: false });
await (typeof page !== 'undefined' ? page : {send}).send('Page.enable');
const pre = [];
if (process.env.DPR1) pre.push("Object.defineProperty(window,'devicePixelRatio',{get:()=>1});");
if (process.env.NOFX) pre.push("addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='*,*::before,*::after{filter:none!important;backdrop-filter:none!important;-webkit-mask-image:none!important;mask-image:none!important}';document.head.appendChild(st);});");
if (process.env.HIDE) pre.push("addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent=" + JSON.stringify(process.env.HIDE + '{display:none!important}') + ";document.head.appendChild(st);});");
if (pre.length) await send('Page.addScriptToEvaluateOnNewDocument', { source: pre.join('\n') });
await send('Page.navigate', { url });
await sleep(6000);
await ev(`(() => {
  window.__fr = []; let last = performance.now();
  const f = (t) => { window.__fr.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
  window.__loaf = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push({ d: Math.round(e.duration), scripts: (e.scripts || []).map((s) => ({ d: Math.round(s.duration), forced: Math.round(s.forcedStyleAndLayoutDuration), fn: s.sourceFunctionName || s.invoker, src: (s.sourceURL || '').split('/').pop().slice(0, 40) })) }); }).observe({ type: 'long-animation-frame' });
})()`);
const info = await ev(`(() => { const c = document.createElement('canvas').getContext('webgl2'); const e = c && c.getExtension('WEBGL_debug_renderer_info'); return { h: document.documentElement.scrollHeight, vh: innerHeight, vw: innerWidth, dpr: devicePixelRatio, gpu: e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none' }; })()`);
console.log(JSON.stringify(info));
const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const H = info.h - info.vh;
const agg = new Map();
const QUIET = !!process.env.QUIET; const sum = {1: {slow: 0, worst: [], n: 0}, 2: {slow: 0, worst: [], n: 0}}; let PASS = 1;
if (!QUIET) console.log('y\tfps\tp95ms\tmaxms\t>20\tscript%\tlayout%\tstyle%\tlayouts/f');
for (const pass of [1, 2]) { PASS = pass; if (!QUIET) console.log('--- pass ' + pass); await ev('scrollTo(0,0); 1'); await sleep(1500);
for (let y = 0; y < H; y += SEG) {
  await ev('window.__fr.length = 0; window.__loaf.length = 0; 1');
  const m0 = await metrics(); const t0 = Date.now();
  await send('Input.synthesizeScrollGesture', { x: 1000, y: 600, yDistance: -SEG, speed: SPEED, gestureSourceType: 'mouse' });
  const wall = (Date.now() - t0) / 1000; const m1 = await metrics();
  const r = await ev(`(() => { const d = window.__fr.slice(1).sort((a, b) => a - b); const n = d.length || 1; return { n, p95: d[Math.floor(n * 0.95)] || 0, max: d[n - 1] || 0, over: d.filter((x) => x > 20).length, y: Math.round(scrollY), loaf: window.__loaf.slice() }; })()`);
  const pct = (k) => (((m1[k] - m0[k]) / wall) * 100).toFixed(0);
  sum[PASS].n++; if (r.max > 20) { sum[PASS].slow++; sum[PASS].worst.push(`${r.y}:${r.max.toFixed(0)}`); }
  if (!QUIET) console.log([r.y, (r.n / wall).toFixed(0), r.p95.toFixed(1), r.max.toFixed(0), r.over, pct('ScriptDuration'), pct('LayoutDuration'), pct('RecalcStyleDuration'), ((m1.LayoutCount - m0.LayoutCount) / r.n).toFixed(1)].join('\t'));
  for (const l of r.loaf) for (const s of l.scripts) { const k = `${s.src} ${s.fn}`; const a = agg.get(k) || { n: 0, d: 0, forced: 0 }; a.n++; a.d += s.d; a.forced += s.forced; agg.set(k, a); }
}
}
for (const p of [1, 2]) console.log(`pass ${p}: ${sum[p].slow}/${sum[p].n} segments with a frame >20 ms; worst (y:ms) ${sum[p].worst.join(' ')}`);
if (!QUIET) console.log('\nlong-frame scripts (count, total ms, forced layout ms):');
if (!QUIET) for (const [k, a] of [...agg].sort((x, y) => y[1].d - x[1].d).slice(0, 14)) console.log(`${a.n}\t${a.d}\t${a.forced}\t${k}`);
ws.close(); chrome.kill();
process.exit(0);
