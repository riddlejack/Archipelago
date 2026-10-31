// The performance audit of the islands (islands-engine-r6; its method is at the top of
// docs/photography-run/islands/core-log.md): every island in a fresh headless Chrome, cost measured rather than
// frame rate, written to one table. Headless only, at device pixels; built on cdp.mjs and audit-spy.mjs.
//
//   node tools/page-checks/audit.mjs <islands page url> <outDir> [island ...]
//   node tools/page-checks/audit.mjs http://127.0.0.1:4691/lab/islands/ /tmp/audit
//
// PROFILES (default mac,laptop,webgl): mac = 2000x1200 at 2x, WebGPU; laptop = 1536x864 at 1.25 (1920x1080 device
// pixels), the page's script throttled 3x (the GPU cannot be throttled: its time is this GPU's at the laptop's pixels);
// webgl = mac with ?webgl (no GPU timestamps there: cost by finish-awaited frames). REPEAT=wyoming,australia adds a
// short mac run of those islands in a fresh browser (the start pose only) to check that numbers repeat. QUERY_<island>
// adds to an island's address (defaults below: Abisko's 100 m square, Sand to sea's cape). LOCK=0 skips the timing lock
// (functional checks only: the numbers are then not to be read). LOCKWAIT=s waits that long for the lock (default 900).
// POSE='{"eye":[x,y,z],"heading":h,"pitch":p,"fov":f}' with PROFILES=low ablates at that pose instead of the low line's worst.
//
// Per island (mac): load (ms to ready, bytes, pipelines, memory); the quiet check (no other headless Chrome; the GPU's
// utilisation with the island paused); a census of the scene; the start pose's cost live (the page's own loop: script
// and GPU time per frame, Chrome's GPU process per frame) and back to back (bench pipelined: still, turning, flying;
// serial: still); the ablation (each top-level part hidden in turn, the bench again); the low flight (2 m over the west
// edge, W held to the east edge) cold under a Chrome trace, a fast move (fast turns, W held, a fast wheel) cold, both
// again warm, a third flight under the CPU profiler; the start pose again; memory again.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, utimesSync, existsSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, setViewport, sleep, capture } from './cdp.mjs';
import { SPY } from './audit-spy.mjs';

const [url, outDir, ...names] = process.argv.slice(2);
if (!url || !outDir) {
  console.error('usage: node tools/page-checks/audit.mjs <islands page url> <outDir> [island ...]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const HERE = dirname(fileURLToPath(import.meta.url));
const ISLANDS = names.length ? names : ['abisko', 'australia', 'sand-to-sea', 'high-places', 'holy-cities', 'wyoming'];
const PROFILES = (process.env.PROFILES ?? 'mac,laptop,webgl').split(',');
const REPEAT = (process.env.REPEAT ?? '').split(',').filter(Boolean);
const LOCK = process.env.LOCK !== '0';
const OWNER = 'islands-engine-r6-audit';
const QUERY = { abisko: 'cut=shore100', 'sand-to-sea': 'extent=cb&plants=kit' };
const PROFILE = {
  mac: { w: 2000, h: 1200, dpr: 2, cpu: 1, q: '' },
  laptop: { w: 1536, h: 864, dpr: 1.25, cpu: 3, q: '' },
  webgl: { w: 2000, h: 1200, dpr: 2, cpu: 1, q: 'webgl' },
  repeat: { w: 2000, h: 1200, dpr: 2, cpu: 1, q: '' },
  low: { w: 2000, h: 1200, dpr: 2, cpu: 1, q: '' },
  drift: { w: 2000, h: 1200, dpr: 2, cpu: 1, q: '' },
  // the governor free (no ?tier=0): what it does in the low flight, its steps and the frames they cost
  free: { w: 2000, h: 1200, dpr: 2, cpu: 1, q: '' },
  // the governor's steps forced at the start pose (0 to 1 to 2 to 1 to 0, 3 s apart) under a trace: what each step costs
  step: { w: 2000, h: 1200, dpr: 2, cpu: 1, q: '' },
};

// ---- small numbers
const r = (x, k = 2) => (typeof x === 'number' && Number.isFinite(x) ? +x.toFixed(k) : x ?? null);
const sorted = (a) => a.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((x, y) => x - y);
const q = (a, f) => { const s = sorted(a); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * f))] : null; };
const med = (a) => q(a, 0.5);
const sum = (a) => a.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0);
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

// ---- the machine
const lockSh = join(HERE, 'timing-lock.sh');
// the main tree's lock, shared by every worktree (timing-lock.sh says the same)
const lockDir = (() => {
  try {
    const common = execFileSync('git', ['-C', HERE, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim();
    const main = join(dirname(common), 'tools', 'page-checks');
    if (existsSync(main)) return join(main, '.timing-lock');
  } catch {}
  return join(HERE, '.timing-lock');
})();
function lock(cmd) {
  if (!LOCK) return true;
  try { execFileSync('sh', [lockSh, cmd, OWNER, process.env.LOCKWAIT ?? '900'], { stdio: 'pipe' }); return true; } catch (e) { console.error(String(e.stderr || e)); return false; }
}
const keepLock = () => { if (LOCK && existsSync(lockDir)) { const t = new Date(); try { utimesSync(lockDir, t, t); } catch {} } };
/** Headless Chromes on the machine other than this run's (by their top process). */
function otherChromes(mine) {
  try {
    return execFileSync('pgrep', ['-f', 'Google Chrome --headless']).toString().trim().split('\n').filter(Boolean).map(Number).filter((p) => p !== mine);
  } catch { return []; }
}
/** The GPU's own utilisation, % (IOAccelerator's Device Utilization), median of n readings 0.4 s apart. */
async function gpuBusy(n = 5) {
  const v = [];
  for (let i = 0; i < n; i++) {
    try { const m = /"Device Utilization %"=(\d+)/.exec(execFileSync('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator']).toString()); if (m) v.push(Number(m[1])); } catch {}
    await sleep(400);
  }
  return med(v);
}

/** Whether the screen is locked (the session's CGSSessionScreenIsLocked is present only then). */
const locked = () => { try { return /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(execFileSync('ioreg', ['-n', 'Root', '-d1', '-a']).toString()); } catch { return false; } };
const WAITLOCK = process.env.WAITLOCK === '1';
/** WAITLOCK=1: before each island, wait for the screen locked (his desktop not drawn), no other headless Chrome and the GPU idle. */
async function waitQuiet() {
  let told = 0, calm = 0;
  for (;;) {
    keepLock();
    const L = locked(), o = otherChromes(0).length, g = await gpuBusy(3);
    // locked and idle; or idle on its own (the display asleep) three readings running
    calm = g <= 6 && o === 0 ? calm + 1 : 0;
    if ((L && o === 0 && g <= 10) || calm >= 3) return { locked: L, gpuBusyPct: g };
    if (Date.now() - told > 120000) { log('waiting: locked', L, 'other headless', o, 'gpu %', g); told = Date.now(); }
    await sleep(5000);
  }
}

// ---- one browser
let chrome, page, problems, bytes, requests;
async function start(prof) {
  chrome = await launch({ width: prof.w, height: prof.h, dpr: prof.dpr, prefix: 'audit-', args: ['--enable-webgpu-developer-features'] });
  page = chrome.page;
  problems = []; bytes = 0; requests = 0;
  page.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
    else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
      const t = (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240);
      if (!/favicon/.test(t)) problems.push(`console.${d.params.type}: ` + t);
    } else if (d.method === 'Network.loadingFinished') { bytes += d.params.encodedDataLength || 0; requests++; }
  });
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: false });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY });
  await setViewport(page, prof.w, prof.h, prof.dpr);
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (prof.cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
}
async function stopBrowser() { try { await chrome.close(); } catch {} chrome = null; }
const ev = (x) => page.ev(x);
const frames = (k = 4) => ev(`new Promise((res) => { let n = ${k}; const f = () => (--n <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
async function procCpu() {
  const pi = (await chrome.browser.send('SystemInfo.getProcessInfo')).processInfo ?? [];
  const gpu = pi.filter((p) => p.type === 'GPU').reduce((s, p) => s + p.cpuTime, 0);
  const rend = Object.fromEntries(pi.filter((p) => p.type === 'renderer').map((p) => [p.id, p.cpuTime]));
  return { gpu, rend, t: performance.now() };
}
const cpuDelta = (a, b, n) => {
  const rd = Math.max(0, ...Object.keys(b.rend).map((k) => b.rend[k] - (a.rend[k] ?? 0)));
  return { gpuProcMsPerFrame: r(((b.gpu - a.gpu) * 1000) / Math.max(1, n)), rendererMsPerFrame: r((rd * 1000) / Math.max(1, n)), gpuProcBusyPct: r(((b.gpu - a.gpu) * 1000 * 100) / Math.max(1, b.t - a.t), 0) };
};

/** Load an address; wait for the island and the islands page's fade. */
async function load(href) {
  const t0 = Date.now();
  await page.send('Page.navigate', { url: href });
  let up = false;
  for (let i = 0; i < 600 && !up; i++) { up = (await ev('typeof window.__island === "object" && window.__island !== null')) === true; if (!up) await sleep(50); }
  if (!up) throw new Error('no __island after 30 s');
  const st = await ev('Promise.race([__island.ready.then(() => "ready", (e) => "failed " + e), new Promise((r) => setTimeout(() => r("timeout"), 90000))])');
  if (st !== 'ready') throw new Error('island ' + st);
  const readyWall = Date.now() - t0;
  if (await ev('!!window.__islandsPage')) {
    for (let i = 0; i < 300; i++) { const s = await ev('__islandsPage.state()'); if (s && s.up && !s.running) break; await sleep(50); }
  }
  await frames(4);
  const marks = await ev(`performance.getEntriesByType('mark').filter((m) => m.name.startsWith('island:')).map((m) => [m.name.slice(7), Math.round(m.startTime)])`);
  return { readyWall_ms: readyWall, marks };
}

// ---- the spy's records, summarised
/** A frame list's summary: script, GPU, uploads and creations, intervals. */
function summarise(fs, { interval = true } = {}) {
  const g = fs.filter((f) => f.gpu && f.gpu.n > 0);
  const iv = [];
  if (interval) for (let i = 1; i < fs.length; i++) if (fs[i].kind === 'raf' && fs[i - 1].kind === 'raf') iv.push(fs[i].ts - fs[i - 1].ts);
  const made = (f) => (f.rpipe || 0) + (f.cpipe || 0) + (f.rpipeA || 0) + (f.cpipeA || 0);
  return {
    frames: fs.length,
    interval_med: r(med(iv)), interval_p95: r(q(iv, 0.95)), interval_max: r(iv.length ? Math.max(...iv) : null),
    over25: iv.filter((d) => d > 25).length, over50: iv.filter((d) => d > 50).length,
    script_med: r(med(fs.map((f) => f.script))), script_p95: r(q(fs.map((f) => f.script), 0.95)),
    gpu_busy_med: r(med(g.map((f) => f.gpu.busy))), gpu_busy_p10: r(q(g.map((f) => f.gpu.busy), 0.1)), gpu_busy_p95: r(q(g.map((f) => f.gpu.busy), 0.95)),
    gpu_span_med: r(med(g.map((f) => f.gpu.span))), gpu_frames: g.length,
    passes_med: med(g.map((f) => f.gpu.n)),
    draws_med: med(fs.map((f) => f.draws)), tris_med: med(fs.map((f) => f.tris)),
    wb_kB_med: r(med(fs.map((f) => (f.wbB || 0) / 1024)), 1), wb_calls_med: med(fs.map((f) => f.wb || 0)),
    wbV_kB_med: r(med(fs.map((f) => (f.wbV || 0) / 1024)), 1), wbU_kB_med: r(med(fs.map((f) => (f.wbU || 0) / 1024)), 1),
    wt_kB_sum: r(sum(fs.map((f) => (f.wtB || 0) + (f.extB || 0))) / 1024, 0),
    created_MB_sum: r(sum(fs.map((f) => (f.texB || 0) + (f.bufB || 0))) / 2 ** 20, 1),
    pipelines_made: sum(fs.map(made)), bindGroups_med: med(fs.map((f) => f.bind || 0)), shaders_made: sum(fs.map((f) => f.shader || 0)),
    tiers: [...new Set(fs.map((f) => f.tier))],
  };
}
/** Pass signatures by their median own ms over frames. */
function passTable(fs, top = 12) {
  const by = new Map();
  for (const f of fs) {
    if (!f.gpu || !f.gpu.list) continue;
    const seen = new Map();
    for (const [sig, ms, n, own] of f.gpu.list) { const k = sig.replace(/renderContext_\d+ \| /, '').replace(/computeGroup_\d+/, 'compute'); const s = seen.get(k) ?? { ms: 0, own: 0, n: 0 }; s.ms += ms; s.own += own ?? 0; s.n += n ?? 1; seen.set(k, s); }
    for (const [k, s] of seen) { const e = by.get(k) ?? { own: [], ms: [], n: [] }; e.own.push(s.own); e.ms.push(s.ms); e.n.push(s.n); by.set(k, e); }
  }
  const nf = fs.filter((f) => f.gpu && f.gpu.list).length || 1;
  return [...by].map(([sig, e]) => ({ sig, own_med: r(sum(e.own) / nf, 3), ms_med: r(med(e.ms), 3), passes: med(e.n), inFrames: e.own.length })).sort((a, b) => b.own_med - a.own_med).slice(0, top);
}
/** The frames over 50 ms in a list, each with what happened in it. */
function longFrames(fs, long, traceIdx) {
  const out = [];
  for (let i = 1; i < fs.length; i++) {
    const f = fs[i], p = fs[i - 1];
    if (f.kind !== 'raf' || p.kind !== 'raf') continue;
    const d = f.ts - p.ts;
    if (d <= 50) continue;
    const made = (p.rpipe || 0) + (p.cpipe || 0) + (p.rpipeA || 0) + (p.cpipeA || 0);
    const loaf = (long ?? []).filter((l) => l.startTime < f.ts && l.startTime + l.duration > p.ts).map((l) => ({ ms: r(l.duration, 0), block: r(l.blockingDuration, 0), scripts: (l.scripts ?? []).sort((a, b) => b.duration - a.duration).slice(0, 3).map((s) => `${r(s.duration, 0)} ms ${s.invoker ?? ''} ${(s.sourceURL ?? '').split('/').pop()}:${s.sourceCharPosition ?? ''} ${s.sourceFunctionName ?? ''}`.trim()) }));
    out.push({
      at_ms: r(f.ts, 0), gap_ms: r(d, 1), script_ms: r(p.script, 1), gpu_busy_ms: r(p.gpu?.busy, 1), heap_drop_MB: r((p.heapMB ?? 0) - (f.heapMB ?? 0), 1),
      pipelines: made, created_kB: r(((p.texB || 0) + (p.bufB || 0)) / 1024, 0), uploaded_kB: r(((p.wtB || 0) + (p.extB || 0) + (p.wbB || 0)) / 1024, 0),
      loaf, trace: traceIdx ? traceIdx(p.ts, f.ts) : undefined,
    });
  }
  return out.sort((a, b) => b.gap_ms - a.gap_ms).slice(0, 25);
}
async function record(fn, opts = {}) {
  await ev(`__spy.start(${JSON.stringify(opts)})`);
  const c0 = await procCpu();
  const extra = await fn();
  await ev('__spy.stop()');
  const c1 = await procCpu();
  const got = await ev('__spy.take()');
  const n = got.frames?.length ?? 0;
  return { ...got, cpu: cpuDelta(c0, c1, n), extra };
}

// ---- the census: the scene by its top-level parts
const CENSUS = `(() => {
  const ctx = __island.handle.ctx, scene = ctx.scene, world = ctx.world;
  // the parts: the world's children, and a part holding most of the triangles split into its own children (to three levels)
  const triOf = (o) => { let t = 0; o.traverse((m) => { if (m.isMesh && m.geometry) { const g = m.geometry; const c = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0; t += Math.round(c / 3) * (m.isInstancedMesh ? m.count : 1); } }); return t; };
  const split = new Set();
  let level = [...world.children, ...scene.children.filter((c) => c !== world)];
  for (let d = 0; d < 3; d++) {
    const tt = level.map(triOf), all = tt.reduce((a, b) => a + b, 0) || 1;
    const i = tt.findIndex((t) => t / all > 0.6);
    if (i < 0) break;
    const big = level[i];
    const kids = big.children.filter((c) => triOf(c) > 0);
    if (kids.length < 2) break;
    split.add(big);
    level = [...level.slice(0, i), ...big.children, ...level.slice(i + 1)];
  }
  const topSet = new Set(level);
  const topOf = (o) => { for (let p = o; p && p !== scene; p = p.parent) if (topSet.has(p)) return p; return o; };
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const tops = new Map(); const meshes = [];
  scene.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    const top = topOf(o); if (!top) return;
    const g = o.geometry; const idx = g && g.index ? g.index.count : g && g.attributes.position ? g.attributes.position.count : 0;
    const inst = o.isInstancedMesh ? o.count : o.isBatchedMesh ? (o._drawInfo ? o._drawInfo.length : 1) : 1;
    const tris = o.isMesh ? Math.round(idx / 3) * inst : 0;
    let gbytes = 0; if (g) { for (const a of Object.values(g.attributes)) gbytes += a.array ? a.array.byteLength : 0; if (g.index && g.index.array) gbytes += g.index.array.byteLength; }
    if (o.isInstancedMesh && o.instanceMatrix) gbytes += o.instanceMatrix.array.byteLength;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const m = mats[0] || {};
    if (!g.boundingSphere && g.computeBoundingSphere) { try { g.computeBoundingSphere(); } catch {} }
    const rec = { name: o.name || '', type: o.isInstancedMesh ? 'instanced' : o.isBatchedMesh ? 'batched' : o.type, inst, tris, vis: shown(o), cast: !!o.castShadow, recv: !!o.receiveShadow,
      culled: o.frustumCulled !== false, transparent: !!m.transparent, a2c: !!m.alphaToCoverage, alphaTest: m.alphaTest || 0, side: m.side || 0, mat: m.type || '', radius: g.boundingSphere ? Math.round(g.boundingSphere.radius) : null, gbytes };
    meshes.push([top, rec]);
    let t = tops.get(top); if (!t) { t = { name: top.name || (top.type + '#' + top.id), id: top.id, objects: 0, shown: 0, tris: 0, shownTris: 0, inst: 0, instanced: 0, cast: 0, transparent: 0, a2c: 0, notCulled: 0, geomMB: 0, mats: new Set(), maxRadius: 0 }; tops.set(top, t); }
    t.objects++; if (rec.vis) { t.shown++; t.shownTris += tris; } t.tris += tris; t.inst += inst; if (o.isInstancedMesh) t.instanced++; if (rec.cast) t.cast++; if (rec.transparent) t.transparent++; if (rec.a2c) t.a2c++; if (!rec.culled) t.notCulled++; t.geomMB += gbytes / 1048576; t.mats.add(m.type); t.maxRadius = Math.max(t.maxRadius, rec.radius || 0);
  });
  const groups = [...tops.values()].map((t) => ({ ...t, mats: [...t.mats].join(' '), geomMB: Math.round(t.geomMB * 10) / 10 })).sort((a, b) => b.shownTris - a.shownTris);
  const big = meshes.map(([top, m]) => ({ top: top.name || top.type + '#' + top.id, ...m })).sort((a, b) => b.tris - a.tris).slice(0, 25);
  window.__auditTops = [...tops.keys()];
  const i = __island.info();
  return { groups, big, info: { backend: i.backend, canvas: i.canvas, pixelRatio: i.pixelRatio, antialias: i.antialias, shadowMap: i.shadowMap, depth: i.depth, ground: i.ground, pipelines: i.pipelines, memory: i.memory, near: i.near, far: i.far, tier: i.tier } };
})()`;

// ---- motions (Input.dispatch* only)
const VK = { KeyW: 87, Space: 32, ShiftLeft: 16 };
const key = (type, code, k) => page.send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: VK[code] ?? 0, nativeVirtualKeyCode: VK[code] ?? 0, ...(type === 'keyDown' && k.length === 1 ? { text: k } : {}) });
const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra });
/** The low flight: placed 2 m over the west edge heading east, 3 s there, then W held until the far edge or 20 s. */
async function lowFlight() {
  const info = await ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, hw = ctx.slab.width / 2; const g = rig.ground ? rig.ground(-hw, 0) : ctx.heightAt(-hw, 0); __island.setPose({ eye: [-hw, g + 2, 0], heading: -90, pitch: 0 }); return { hw }; })()`);
  await sleep(3000);
  await ev(`performance.mark('audit:fly')`);
  await key('keyDown', 'KeyW', 'w');
  const t0 = Date.now();
  let x = -info.hw;
  while (Date.now() - t0 < 20000 && x <= info.hw) { await sleep(100); x = (await ev('__island.pose().eye[0]')); }
  await key('keyUp', 'KeyW', 'w');
  await sleep(300);
  return { seconds: r((Date.now() - t0) / 1000, 1), crossed: x > info.hw };
}
/** A fast move from the start pose: a fast turn right and back, W held 3 s, a fast wheel in and out. */
async function fastMove(W, H, start) {
  await ev(`__island.setPose(${JSON.stringify(start)})`);
  await sleep(500);
  const cx = W / 2, cy = H / 2;
  await mouse('mouseMoved', cx, cy);
  await mouse('mousePressed', cx, cy, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 30; i++) { await mouse('mouseMoved', cx + i * 20 * (W / 2000), cy, { button: 'left', buttons: 1 }); await sleep(16); }
  for (let i = 29; i >= 0; i--) { await mouse('mouseMoved', cx + i * 20 * (W / 2000), cy, { button: 'left', buttons: 1 }); await sleep(16); }
  await mouse('mouseReleased', cx, cy, { button: 'left', buttons: 0, clickCount: 1 });
  await key('keyDown', 'KeyW', 'w');
  await sleep(3000);
  await key('keyUp', 'KeyW', 'w');
  for (let i = 0; i < 8; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -120 }); await sleep(33); }
  for (let i = 0; i < 8; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: 120 }); await sleep(33); }
  await sleep(600);
}

// ---- the Chrome trace (the cold low flight): what ran on the page's main thread and the GPU process in a long frame
const TRACE_CATS = ['toplevel', 'devtools.timeline', 'blink.user_timing', 'v8.execute', 'disabled-by-default-v8.gc', 'gpu', 'gpu.dawn', 'disabled-by-default-gpu.dawn', 'viz', 'disabled-by-default-devtools.timeline'];
async function traced(fn) {
  const done = new Promise((res) => page.on((d) => { if (d.method === 'Tracing.tracingComplete') res(d.params.stream); }));
  await page.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: TRACE_CATS } });
  await ev(`performance.mark('audit:sync')`);
  const res = await fn();
  await ev(`performance.mark('audit:sync-end')`);
  await page.send('Tracing.end');
  const stream = await done;
  let text = '';
  for (;;) { const c = await page.send('IO.read', { handle: stream, size: 4 << 20 }); text += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data; if (c.eof) break; }
  await page.send('IO.close', { handle: stream });
  let evs = [];
  try { const j = JSON.parse(text); evs = Array.isArray(j) ? j : j.traceEvents ?? []; } catch { evs = []; }
  const sync = await ev(`performance.getEntriesByName('audit:sync')[0]?.startTime ?? null`);
  return { res, evs, sync, mb: r(text.length / 2 ** 20, 1) };
}
/** An index over a trace: for a window in the page's ms, the longest events on the renderer's main thread and the GPU process's threads. */
function traceIndex(evs, syncPage) {
  const threads = new Map(), procs = new Map();
  for (const e of evs) if (e.ph === 'M') { if (e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args?.name); if (e.name === 'process_name') procs.set(e.pid, e.args?.name); }
  const mark = evs.find((e) => e.name === 'audit:sync' && (e.ph === 'R' || e.ph === 'I' || e.ph === 'b' || e.ph === 'n' || e.ph === 'X'));
  if (!mark || syncPage == null) return null;
  const off = mark.ts / 1000 - syncPage; // trace ms = page ms + off
  const want = (e) => {
    const th = threads.get(`${e.pid}:${e.tid}`) ?? '';
    const pr = procs.get(e.pid) ?? '';
    return (th === 'CrRendererMain' || /GPU/i.test(pr)) && e.ph === 'X' && e.dur > 4000;
  };
  const xs = evs.filter(want).map((e) => ({ t0: e.ts / 1000 - off, t1: (e.ts + e.dur) / 1000 - off, ms: e.dur / 1000, name: e.name, th: (procs.get(e.pid) ?? '').replace(' Process', '') + '/' + (threads.get(`${e.pid}:${e.tid}`) ?? e.tid), fn: e.args?.data?.functionName || e.args?.data?.url?.split('/').pop() || '' }));
  return (a, b) => xs.filter((x) => x.t0 < b && x.t1 > a).sort((x, y) => y.ms - x.ms).slice(0, 6).map((x) => `${r(x.ms, 0)} ms ${x.th} ${x.name}${x.fn ? ' ' + x.fn : ''}`);
}

// ---- the CPU profile, through the build's source maps
const maps = new Map();
async function mapFor(u) {
  if (!/^http/.test(u) || !/\.js(\?|$)/.test(u)) return null;
  if (maps.has(u)) return maps.get(u);
  let m = null;
  try { const res = await fetch(u.replace(/\?.*$/, '') + '.map'); if (res.ok) m = new SourceMap(await res.json()); } catch {}
  maps.set(u, m);
  return m;
}
async function profiled(fn) {
  await page.send('Profiler.enable');
  await page.send('Profiler.setSamplingInterval', { interval: 200 });
  await page.send('Profiler.start');
  await fn();
  const { profile } = await page.send('Profiler.stop');
  await page.send('Profiler.disable');
  const self = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  for (let i = 0; i < profile.samples.length; i++) { const id = profile.samples[i]; self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000); }
  const total = sum([...self.values()]);
  const files = new Map(), fns = new Map();
  for (const [id, ms] of self) {
    const cf = byId.get(id).callFrame;
    let file = cf.url ? cf.url.split('/').pop() : cf.functionName || '(native)';
    let where = `${cf.functionName || '(anon)'}`;
    const m = cf.url ? await mapFor(cf.url) : null;
    if (m && cf.lineNumber >= 0) {
      const e = m.findEntry(cf.lineNumber, cf.columnNumber);
      if (e && e.originalSource) { file = e.originalSource.replace(/^.*?(node_modules\/|src\/)/, '$1'); where = `${e.name || cf.functionName || '(anon)'} ${file}:${(e.originalLine ?? 0) + 1}`; }
    }
    if (!cf.url) file = cf.functionName || '(native)';
    files.set(file, (files.get(file) ?? 0) + ms);
    fns.set(where, (fns.get(where) ?? 0) + ms);
  }
  const top = (mp, n) => [...mp].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, ms]) => [k, r(ms, 0), r((100 * ms) / total, 1)]);
  return { total_ms: r(total, 0), files: top(files, 20), functions: top(fns, 30) };
}

// ---- benches
const bench = (n, mode, move, step) => ev(`__island.bench(${n}, { mode: '${mode}', move: '${move}'${step ? `, step: ${step}` : ''} })`);
async function benchRec(n, mode, move, step) {
  const got = await record(() => bench(n, mode, move, step));
  const bf = got.frames.filter((f) => f.kind === 'bench');
  const sm = summarise(bf, { interval: false });
  // a bench frame's spy time is its wall time (boundary to boundary); the script is the engine's own reading
  return { bench: got.extra, ...sm, gpuFrames: bf.map((f) => (f.gpu && f.gpu.n ? f.gpu.busy : null)), wall_med: sm.script_med, script_med: got.extra?.script?.median ?? null, script_p95: got.extra?.script?.p95 ?? null, cpu: got.cpu, passes: passTable(bf, 8) };
}
async function live(ms = 2000) {
  const got = await record(() => sleep(ms));
  const rf = got.frames.filter((f) => f.kind === 'raf');
  return { ...summarise(rf), cpu: got.cpu, passes: passTable(rf, 12), writes: await ev('__spy.writes(6)') };
}

// ---- the ablation (each part hidden in turn) and the engine-wide levers, at the pose the eye holds
async function ablateHere(R, prof, island) {
    // the ablation: each top-level part hidden in turn, the turning bench again (a base before and after)
    const groups = R.census.groups.filter((g) => g.shown > 0).slice(0, 14);
    // gpu is the tenth percentile of GPU time (another client of the GPU, his desktop, only ever adds to a frame), gpuMed the median
    // a slow turn (0.1 deg a frame: the view all but still, but every view-dependent part redone each frame); a part's
    // saving is the median over frames of base minus hidden, frame by frame (the same views in the same order)
    const one = async () => { const b = await benchRec(90, 'serial', 'turn', 0.1); return { perFrame: b.bench?.perFrame, gpu: b.gpu_busy_med, gpuP10: b.gpu_busy_p10, script: b.script_med, draws: b.draws_med, tris: b.tris_med, frames: b.gpuFrames }; };
    const paired = (a, b) => r(med(a.frames.map((x, k) => (x != null && b.frames[k] != null ? x - b.frames[k] : null))), 3);
    const base0 = await one();
    const parts = [];
    for (const g of groups) {
      const ok = await ev(`(() => { const o = window.__auditTops.find((t) => t.id === ${g.id}); if (!o) return false; window.__auditHid = o; o.visible = false; return true; })()`);
      if (!ok) continue;
      const m = await one();
      await ev('window.__auditHid.visible = true');
      // each part against a base taken just after it, so a drift of the machine does not land on one part
      const b = await one();
      parts.push({ name: g.name, shownTris: g.shownTris, objects: g.objects, base_gpu: b.gpu, gpu_saved: paired(b, m), script_saved: r(b.script - m.script, 3), perFrame_saved: r(b.perFrame - m.perFrame, 3), draws_saved: b.draws - m.draws, tris_saved: b.tris - m.tris });
    }
    const base1 = await one();
    const strip = (x) => { const { frames, ...rest } = x; return rest; };
    R.ablation = { base0: strip(base0), base1: strip(base1), drift: paired(base0, base1), parts, sum_gpu_saved: r(sum(parts.map((p) => p.gpu_saved)), 3) };
    log(island, 'ablation', parts.map((p) => `${p.name} ${p.gpu_saved}`).join(', '));
    // the engine-wide levers: the antialias (each made unseen first, Frame.compile) and the pixel count
    const aa0 = await ev('__island.info().antialias');
    const own = /^msaa/.test(aa0) ? 'msaa' : aa0;
    R.levers = { own, aa: {} };
    for (const aa of ['msaa', 'smaa', 'fxaa', 'none']) {
      const set = await ev(`__island.handle.setAntialias('${aa}').then((x) => x, (e) => 'failed ' + e)`);
      await sleep(400);
      R.levers.aa[aa] = { set, ...strip(await one()) };
    }
    await ev(`__island.handle.setAntialias('${own}')`);
    await setViewport(page, prof.w, prof.h, 1);
    await ev(`window.dispatchEvent(new Event('resize'))`);
    await sleep(1500);
    R.levers.dpr1 = { canvas: await ev('__island.info().canvas'), ...strip(await one()) };
    await setViewport(page, prof.w, prof.h, prof.dpr);
    await ev(`window.dispatchEvent(new Event('resize'))`);
    await sleep(1500);
    R.levers.restored = { canvas: await ev('__island.info().canvas'), antialias: await ev('__island.info().antialias'), ...strip(await one()) };
    log(island, 'levers', Object.entries(R.levers.aa).map(([k, v]) => `${k} ${v.gpu}`).join(', '), `dpr1 ${R.levers.dpr1.gpu}, restored ${R.levers.restored.gpu}`);
}

// ---- one island in one profile
async function run(island, profName) {
  const prof = PROFILE[profName];
  const extra = [QUERY[island], prof.q, profName === 'free' ? '' : 'tier=0', process.env[`QUERY_${island.replace(/-/g, '_')}`]].filter(Boolean).join('&');
  const href = `${url}?island=${island}&${extra}`;
  const R = { island, profile: profName, href, at: new Date().toISOString() };
  const T0 = Date.now();
  await start(prof);
  try {
    R.load = await load(href);
    R.load.bytes_MB = r(bytes / 2 ** 20, 1); R.load.requests = requests;
    R.load.pipelines = (await ev('__island.info().pipelines'));
    R.load.heapMB = r(((await page.send('Runtime.getHeapUsage')).usedSize ?? 0) / 2 ** 20, 0);
    R.load.gpuMem = await ev('__spy.memory()');
    R.spy = await ev('__spy.info()');
    // the spawn's turn ends; the eye stays where it opened
    R.start = await ev('(() => { const p = __island.pose(); const s = { eye: p.eye, heading: p.heading, pitch: p.pitch }; __island.setPose(s); return s; })()');
    // quiet: nothing of this island drawn while the GPU is read
    await ev('__island.pause()');
    R.quiet = { otherHeadless: otherChromes(chrome.pid).length, gpuBusyPct: await gpuBusy() };
    for (let i = 0; i < Number(process.env.QUIETWAIT ?? 15) && (R.quiet.gpuBusyPct > 10 || R.quiet.otherHeadless > 0); i++) { await sleep(4000); R.quiet = { otherHeadless: otherChromes(chrome.pid).length, gpuBusyPct: await gpuBusy(), waited: (i + 1) * 4 }; }
    R.quiet.locked = locked();
    R.quiet.ok = R.quiet.gpuBusyPct <= 10 && R.quiet.otherHeadless === 0;
    await ev('__island.resume()');
    if (profName !== 'repeat') R.census = await ev(CENSUS);
    R.textures = profName === 'mac' ? await ev('__spy.textures().slice(0, 16)') : undefined;
    await sleep(3000); // warm: the sea runs, the GPU's clock comes up
    R.cost = {};
    R.cost.live = await live(2000);
    // serial: one frame on the GPU at a time, so a frame's GPU time is its own (attribution); pipelined: two in
    // flight, the GPU never idle, so the run's ms a frame is the throughput (a pipelined frame's own GPU time is not
    // read: its passes share the GPU with the frame before's)
    R.cost.serialStill = await benchRec(120, 'serial', 'still');
    R.cost.pipeStill = await benchRec(120, 'pipelined', 'still');
    if (profName !== 'webgl') {
      R.cost.serialTurn = await benchRec(120, 'serial', 'turn');
      R.cost.serialFly = await benchRec(120, 'serial', 'fly');
      R.cost.pipeTurn = await benchRec(120, 'pipelined', 'turn');
    }
    log(island, profName, 'cost', `live script ${R.cost.live.script_med} gpu ${R.cost.live.gpu_busy_med}; serial gpu ${R.cost.serialStill.gpu_busy_med}; pipelined ${R.cost.pipeStill.bench?.perFrame} ms/frame`);
    if (profName === 'repeat') return R;
    if (profName === 'mac') await ablateHere(R, prof, island);
    if (profName === 'step') {
      const force = (k) => ev(`(() => { const g = __island.handle.ctx.governor; g.tier = ${k}; for (const fn of g.listeners) fn(${k}, g); return __island.info().tier; })()`);
      const tr = await traced(() => record(async () => { for (const k of [1, 2, 1, 0]) { await sleep(1500); await ev(`performance.mark('audit:step${k}')`); await force(k); await sleep(1500); } }));
      const idx = traceIndex(tr.evs, tr.sync);
      const rf = tr.res.frames.filter((f) => f.kind === 'raf');
      R.step = { ...summarise(rf), long: longFrames(rf, tr.res.long, idx), marks: await ev(`performance.getEntriesByType('mark').filter((m) => m.name.startsWith('audit:step')).map((m) => [m.name, Math.round(m.startTime)])`), end: await ev('__island.info().canvas') };
      log(island, 'step', `o50 ${R.step.over50} max ${R.step.interval_max}`, (R.step.long ?? []).slice(0, 4).map((l) => `${l.gap_ms} ms`).join(', '));
      return R;
    }
    if (profName === 'free') {
      // two low flights and a fast move with the governor free: every frame's tier, the governor's own log, the long frames
      R.free = {};
      for (const k of ['flight1', 'flight2']) {
        const got = await record(lowFlight);
        const rf = got.frames.filter((f) => f.kind === 'raf');
        const tiers = []; let last = null;
        for (const f of rf) if (f.tier !== last) { tiers.push([r(f.ts, 0), f.tier]); last = f.tier; }
        R.free[k] = { ...summarise(rf), tierSteps: tiers, long: longFrames(rf, got.long, null) };
      }
      R.free.end = await ev('(() => { const i = __island.info(); const g = __island.handle.ctx.governor; return { tier: i.tier, postAA: i.postAA, antialias: i.antialias, canvas: i.canvas, scene: i.scene ?? null, rateLock: i.rateLock, changes: g.changes, settled: typeof g.settled === "function" ? g.settled() : null }; })()');
      log(island, 'free', ['flight1', 'flight2'].map((k) => `${k} o25 ${R.free[k].over25} o50 ${R.free[k].over50} max ${R.free[k].interval_max} tiers ${JSON.stringify(R.free[k].tierSteps.map((t) => t[1]))}`).join('; '));
      return R;
    }
    if (profName === 'drift') {
      // the start pose held: does the cost grow as the island's own state builds (the surf from a still sea, plants
      // and near layers arriving)? A short serial still bench every 15 s for 150 s, with the census's totals beside it
      R.drift = [];
      const t0 = Date.now();
      for (let k = 0; k <= 10; k++) {
        while (Date.now() - t0 < k * 15000) { keepLock(); await sleep(500); }
        const b = await benchRec(40, 'serial', 'still');
        const c = await ev(CENSUS);
        R.drift.push({ s: r((Date.now() - t0) / 1000, 0), gpu: b.gpu_busy_med, script: b.script_med, draws: b.draws_med, tris: b.tris_med, wb_kB: b.wb_kB_med, passes: b.passes.slice(0, 3), gpuMB: (await ev('__spy.memory()')).total, groups: c.groups.slice(0, 6).map((g) => [g.name, g.shownTris]) });
      }
      log(island, 'drift', R.drift.map((x) => `${x.s}s ${x.gpu}`).join(', '));
      return R;
    }
    if (profName === 'low') {
      // the low flight's line, sampled: the eye 2 m over the ground every fifth of the way, heading east; the costliest
      // place is where the parts are hidden in turn
      const hw = await ev('__island.handle.ctx.slab.width / 2');
      R.low = [];
      // POSE (json, { eye, heading, pitch, fov? }): ablate at that pose alone (a start view under consideration)
      const given = process.env.POSE ? JSON.parse(process.env.POSE) : null;
      if (given) {
        await ev(`__island.setPose(${JSON.stringify(given)})`);
        await sleep(2500);
        R.lowPose = await ev('__island.pose()');
        const b = await benchRec(40, 'serial', 'turn', 0.1);
        R.low.push({ at: 'POSE', gpu: b.gpu_busy_med, script: b.script_med, draws: b.draws_med, tris: b.tris_med, passes: b.passes.slice(0, 6) });
        log(island, 'low', `POSE ${b.gpu_busy_med}`);
        await ablateHere(R, prof, island);
        const jpg = await capture(page, { quality: 80, scale: 0.5, width: prof.w, height: prof.h, dpr: prof.dpr });
        writeFileSync(join(outDir, `low-${island}.jpg`), Buffer.from(jpg, 'base64'));
        return R;
      }
      for (const f of [-0.8, -0.5, -0.2, 0.1, 0.4, 0.7]) {
        await ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, x = ${f} * ${hw}; const g = rig.ground ? rig.ground(x, 0) : ctx.heightAt(x, 0); return __island.setPose({ eye: [x, g + 2, 0], heading: -90, pitch: 0 }); })()`);
        await sleep(1200);
        const b = await benchRec(40, 'serial', 'turn', 0.1);
        R.low.push({ at: f, gpu: b.gpu_busy_med, script: b.script_med, draws: b.draws_med, tris: b.tris_med, passes: b.passes.slice(0, 4) });
      }
      const worst = R.low.reduce((a, b) => (b.gpu > a.gpu ? b : a));
      await ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, x = ${worst.at} * ${hw}; const g = rig.ground ? rig.ground(x, 0) : ctx.heightAt(x, 0); return __island.setPose({ eye: [x, g + 2, 0], heading: -90, pitch: 0 }); })()`);
      await sleep(1500);
      R.lowPose = await ev('__island.pose()');
      log(island, 'low', R.low.map((x) => `${x.at} ${x.gpu}`).join(', '));
      await ablateHere(R, prof, island);
      const jpg = await capture(page, { quality: 80, scale: 0.5, width: prof.w, height: prof.h, dpr: prof.dpr });
      writeFileSync(join(outDir, `low-${island}.jpg`), Buffer.from(jpg, 'base64'));
      return R;
    }
    // motions
    R.motion = {};
    const W = prof.w, H = prof.h;
    const tr = profName === 'mac' && process.env.NOTRACE !== '1' ? await traced(() => record(lowFlight)) : { res: await record(lowFlight) };
    const idx = tr.evs ? traceIndex(tr.evs, tr.sync) : null;
    const flightSum = (got) => { const rf = got.frames.filter((f) => f.kind === 'raf'); const fly = got.extra; return { ...fly, ...summarise(rf), cpu: got.cpu, passes: passTable(rf, 8), long: longFrames(rf, got.long, idx) }; };
    R.motion.flightCold = flightSum(tr.res);
    if (tr.mb !== undefined) R.motion.flightCold.trace_MB = tr.mb;
    const fm = async () => { const got = await record(() => fastMove(W, H, R.start)); const rf = got.frames.filter((f) => f.kind === 'raf'); return { ...summarise(rf), cpu: got.cpu, long: longFrames(rf, got.long, null) }; };
    R.motion.fastCold = await fm();
    if (profName !== 'webgl') {
      R.motion.flightWarm = flightSum(await record(lowFlight));
      R.motion.fastWarm = await fm();
    }
    log(island, profName, 'motion', `flight cold over50 ${R.motion.flightCold.over50} max ${R.motion.flightCold.interval_max}; fast cold over50 ${R.motion.fastCold.over50}`);
    // the start pose again
    await ev(`__island.setPose(${JSON.stringify(R.start)})`);
    await sleep(1500);
    R.again = { live: await live(2000), serialStill: await benchRec(120, 'serial', 'still'), pipeStill: await benchRec(120, 'pipelined', 'still') };
    const agree = (a, b) => (a && b ? r(Math.abs(a - b) / Math.max(a, b), 3) : null);
    R.agreement = { liveGpu: agree(R.cost.live.gpu_busy_med, R.again.live.gpu_busy_med), liveScript: agree(R.cost.live.script_med, R.again.live.script_med), serialGpu: agree(R.cost.serialStill.gpu_busy_med, R.again.serialStill.gpu_busy_med), pipePerFrame: agree(R.cost.pipeStill.bench?.perFrame, R.again.pipeStill.bench?.perFrame) };
    if (profName === 'mac' && process.env.NOPROFILE !== '1') {
      R.profile = await profiled(lowFlight);
      await ev(`__island.setPose(${JSON.stringify(R.start)})`);
      await sleep(1500);
      R.afterProfile = { live: await live(2000) };
    }
    if (profName === 'mac') R.censusAfter = (await ev(CENSUS)).groups.map((g) => ({ name: g.name, objects: g.objects, shown: g.shown, shownTris: g.shownTris, geomMB: g.geomMB }));
    R.memoryAfter = { gpuMem: await ev('__spy.memory()'), heapMB: r(((await page.send('Runtime.getHeapUsage')).usedSize ?? 0) / 2 ** 20, 0), pipelines: await ev('__island.info().pipelines') };
    if (profName === 'mac' || profName === 'webgl') {
      await ev(`__island.setPose(${JSON.stringify(R.start)})`);
      await sleep(800);
      const jpg = await capture(page, { quality: 80, scale: 0.5, width: W, height: H, dpr: prof.dpr });
      writeFileSync(join(outDir, `${profName}-${island}.jpg`), Buffer.from(jpg, 'base64'));
    }
  } catch (e) {
    R.error = String(e && e.stack || e).slice(0, 600);
    log(island, profName, 'ERROR', R.error.split('\n')[0]);
  } finally {
    R.problems = [...new Set(problems)].slice(0, 12);
    R.seconds = Math.round((Date.now() - T0) / 1000);
    await stopBrowser();
    writeFileSync(join(outDir, `${profName}-${island}.json`), JSON.stringify(R, null, 1));
  }
  return R;
}

// ---- the table
function table(all) {
  const L = [];
  const row = (a) => L.push('| ' + a.join(' | ') + ' |');
  for (const p of PROFILES.concat(REPEAT.length ? ['repeat'] : [])) {
    const rs = all.filter((x) => x.profile === p);
    if (!rs.length) continue;
    L.push('', `### ${p}`, '');
    row(['island', 'quiet (gpu %, others)', 'ready s', 'MB', 'GPU mem MB', 'live script', 'live GPU', 'GPU proc', 'throughput ms/frame (still, turn)', 'GPU ms serial (still, turn, fly)', 'draws', 'tris k', 'wb kB/frame', 'flight cold >50 / max', 'flight warm >50 / max', 'fast cold >50 / max', 'agree gpu, script']);
    row(Array(17).fill('---'));
    for (const x of rs) {
      if (x.error) { row([x.island, 'ERROR ' + x.error.split('\n')[0].slice(0, 80)].concat(Array(15).fill(''))); continue; }
      const c = x.cost ?? {}, m = x.motion ?? {};
      const memMB = r(x.load?.gpuMem?.total, 0);
      row([x.island, `${x.quiet?.gpuBusyPct}, ${x.quiet?.otherHeadless}${x.quiet?.ok ? '' : ' NOT QUIET'}`, r((x.load?.readyWall_ms ?? 0) / 1000, 1), x.load?.bytes_MB, memMB,
        c.live?.script_med, c.live?.gpu_busy_med, c.live?.cpu?.gpuProcMsPerFrame,
        [c.pipeStill?.bench?.perFrame, c.pipeTurn?.bench?.perFrame].filter((v) => v != null).join(', '),
        [c.serialStill?.gpu_busy_med, c.serialTurn?.gpu_busy_med, c.serialFly?.gpu_busy_med].filter((v) => v != null).join(', '),
        c.live?.draws_med, r((c.live?.tris_med ?? 0) / 1000, 0), c.live?.wb_kB_med,
        m.flightCold ? `${m.flightCold.over50} / ${m.flightCold.interval_max}` : '', m.flightWarm ? `${m.flightWarm.over50} / ${m.flightWarm.interval_max}` : '', m.fastCold ? `${m.fastCold.over50} / ${m.fastCold.interval_max}` : '',
        x.agreement ? `${x.agreement.liveGpu}, ${x.agreement.liveScript}` : '']);
    }
  }
  return L.join('\n');
}

// ---- the run
if (!lock('acquire')) { console.error('timing lock not acquired: not measuring'); process.exit(1); }
const all = [];
try {
  log('audit', url, 'islands', ISLANDS.join(' '), 'profiles', PROFILES.join(' '), 'lock', LOCK ? 'held' : 'skipped');
  const queue = [];
  for (const p of PROFILES) { for (const i of ISLANDS) queue.push([i, p, 0]); if (p === 'mac') for (const i of REPEAT) queue.push([i, 'repeat', 0]); }
  if (!PROFILES.includes('mac')) for (const i of REPEAT) queue.push([i, 'repeat', 0]);
  while (queue.length) {
    const [i, p, tries] = queue.shift();
    keepLock();
    const before = WAITLOCK ? await waitQuiet() : null;
    const R = await run(i, p);
    const gAfter = WAITLOCK ? await gpuBusy(3) : null;
    R.lock = { waited: before, lockedAfter: WAITLOCK ? locked() : null, gpuAfter: gAfter, tries };
    // unlocked and busy at the end: his desktop drew beside the run; run it again (twice at most), keeping this one marked
    if (WAITLOCK && !R.lock.lockedAfter && gAfter > 10 && tries < 2) { R.void = 'screen unlocked during the run'; queue.push([i, p, tries + 1]); writeFileSync(join(outDir, `${p}-${i}-void${tries}.json`), JSON.stringify(R)); log(i, p, 'void: unlocked during the run; queued again'); continue; }
    all.push(R);
    writeFileSync(join(outDir, 'table.md'), table(all));
  }
} finally {
  lock('release');
}
writeFileSync(join(outDir, 'table.md'), table(all));
log('table', join(outDir, 'table.md'));
