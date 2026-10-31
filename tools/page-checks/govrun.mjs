// govrun.mjs (October 28, 2026; the devices audit): one visit to an island with its quality governor free, and what it
// did: rest at the start view, a low flight under W, rest again; then the governor's report (governor.ts, THE REPORT):
// each state held with its drawn frames' median and p95 ms and the GPU's, each change with its reason. Headless at
// device pixels (cdp.mjs), so the display is this Mac's headless 60 Hz: the rate the governor reads, and the budget it
// keeps, are 60 Hz ones here (govsim.mjs models the faster displays). Compare policies on one build with QUERY.
//
//   node tools/page-checks/govrun.mjs <islands page url> <island> [--rest 12] [--fly 14] [--after 8] [--turn 90]
//
// --turn <degrees a second>: the fast flight (October 29, Jack: keep 60, with little loss of quality, when a visitor moves fast): the view swung left and right by a held drag while W is held, a quarter turn each way. Then the flight's
// own frames are reported too: every animation frame's interval, the share over 25 ms (a frame missed at 60), p95 and
// p99, and the picture's pixels against tier 0's (scale squared) over the flight, its least and its time-weighted mean.
//   QUERY='policy=old' WIDTH=1920 HEIGHT=1080 DPR=1 node tools/page-checks/govrun.mjs http://127.0.0.1:4892/lab/islands/ australia
//
// --shot <file.jpg>: the window at device pixels at the end of the rest (a view's look under load: hog.mjs). With
// QUERY='eye=<his copied view, spaces as _>' the rest is at that view; --fly 0 --after 0 is the rest alone.
//
// Frame timing is shared-GPU work: run it under the timing lock (timing-lock.sh, quiet.sh's qb). Prints one JSON line.
import { launch, setViewport, sleep } from './cdp.mjs';
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [url, island] = process.argv.slice(2);
if (!url || !island) {
  console.error('usage: node tools/page-checks/govrun.mjs <islands page url> <island> [--rest s] [--fly s] [--after s]');
  process.exit(2);
}
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : Number(process.argv[i + 1]);
};
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);
const QUERY = process.env.QUERY ?? '';
const REST = arg('rest', 12);
const FLY = arg('fly', 14);
const AFTER = arg('after', 8);
const TURN = arg('turn', 0);
const SHOT = (() => { const i = process.argv.indexOf('--shot'); return i < 0 ? '' : process.argv[i + 1]; })();
const chromes = () => {
  try {
    // browser processes only, as quiet.sh's nheadless (a shell whose command line mentions both is no Chrome)
    return Number(execSync(". tools/page-checks/quiet.sh; nheadless", { encoding: 'utf8', shell: '/bin/zsh', cwd: new URL('../..', import.meta.url).pathname }).trim()) || 0;
  } catch {
    return 0;
  }
};

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'govrun-' });
const { page } = chrome;
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
  else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') problems.push('console.error: ' + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await setViewport(page, W, H, DPR);
await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
const href = `${url}?island=${island}${QUERY ? '&' + QUERY : ''}`;
await page.send('Page.navigate', { url: href });
let up = false;
for (let i = 0; i < 400 && !up; i++) {
  up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true;
  if (!up) await sleep(50);
}
if (!up) throw new Error('no __island');
const r = await page.ev(`Promise.race([__island.ready.then(() => "ready", (e) => "failed " + e), new Promise((r) => setTimeout(() => r("timeout"), 60000))])`);
if (r !== 'ready') throw new Error('island ' + r);
if (await page.ev('!!window.__islandsPage')) {
  for (let i = 0; i < 300; i++) {
    const st = await page.ev('__islandsPage.state()');
    if (st && st.up && !st.running) break;
    await sleep(50);
  }
}
const n0 = chromes();
// a click ends the spawn's turn (move.mjs); then rest at the start view
const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra });
await mouse('mouseMoved', W / 2, H / 2);
await mouse('mousePressed', W / 2, H / 2, { button: 'left', buttons: 1, clickCount: 1 });
await mouse('mouseReleased', W / 2, H / 2, { button: 'left', buttons: 0, clickCount: 1 });
await sleep(REST * 1000);
const atRest = await page.ev('__island.handle.governor.report()');
if (SHOT) writeFileSync(SHOT, Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data, 'base64'));
// the low flight: 2 m over the ground (or over the sea where the island has one), west edge to east, W held
const where = await page.ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, hw = ctx.slab.width / 2, hd = ctx.slab.depth / 2;
  const lvl = ctx.def.water ? ctx.def.water.level : null; let wz = 0;
  if (lvl !== null) { let best = 0; for (let k = -9; k <= 9; k++) { const z = hd * k / 10; let c = 0; for (let i = 0; i <= 40; i++) if (ctx.heightAt(-hw + 2 * hw * i / 40, z) < lvl - 0.5) c++; if (c > best) { best = c; wz = z; } } }
  const x = -hw * 0.9, g = rig.ground ? rig.ground(x, wz) : ctx.heightAt(x, wz); const y = Math.max(g, lvl ?? -1e9) + 2;
  __island.setPose({ eye: [x, y, wz], heading: -90, pitch: 0 }); return { hw, z: wz, sea: lvl !== null }; })()`);
await sleep(600);
// the flight's frames: every animation frame's interval, and the scene pass's scale and the detail rung each frame
await page.ev(`(() => { const r = window.__flightRec = { dt: [], scale: [], detail: [], on: true }; let last = 0;
  const g = __island.handle.governor; const tick = (t) => { if (!r.on) return; if (last) { r.dt.push(t - last); r.scale.push(g.spec.scale); r.detail.push(g.detail ?? 0); } last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick); return true; })()`);
const VK = 87;
await page.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: VK, nativeVirtualKeyCode: VK, text: 'w' });
if (TURN > 0) {
  // a held drag swinging the view a quarter turn each way at TURN degrees a second (camera.ts: TURN degrees a CSS px)
  const degPerPx = 0.12; // camera.ts TURN
  const step = 50;
  let x = W / 2;
  const y = H / 2;
  await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
  let dir = 1;
  let swung = 0;
  for (let t = 0; t < FLY * 1000; t += step) {
    const dx = (TURN * step) / 1000 / degPerPx;
    x += dir * dx;
    swung += (dx * degPerPx);
    await mouse('mouseMoved', x, y, { button: 'left', buttons: 1 });
    if (swung >= 90) { dir = -dir; swung = 0; }
    await sleep(step);
  }
  await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 });
} else await sleep(FLY * 1000);
await page.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: VK, nativeVirtualKeyCode: VK });
const flightRec = await page.ev(`(() => { const r = window.__flightRec; r.on = false; return { dt: r.dt, scale: r.scale, detail: r.detail }; })()`);
await sleep(AFTER * 1000);
const rep = await page.ev('__island.handle.governor.report()');
const info = await page.ev('(({ backend, tier, canvas, scene, antialias, displayHz, stride }) => ({ backend, tier, canvas, scene, antialias, displayHz, stride }))(__island.info())');
const n1 = chromes();
await chrome.close();
const flight = (() => {
  const dt = flightRec.dt;
  if (!dt.length) return null;
  const s = dt.slice().sort((a, b) => a - b);
  const q = (f) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * f))] * 10) / 10;
  const total = dt.reduce((a, b) => a + b, 0);
  const px = flightRec.scale.map((sc) => sc * sc);
  const meanPx = px.reduce((a, p, i) => a + p * dt[i], 0) / total;
  const detailMean = flightRec.detail.reduce((a, d, i) => a + d * dt[i], 0) / total;
  return { frames: dt.length, late: Math.round((dt.filter((d) => d > 25).length / dt.length) * 1000) / 10, median: q(0.5), p95: q(0.95), p99: q(0.99), worst: Math.round(s[s.length - 1]), pxMin: Math.round(Math.min(...px) * 1000) / 1000, pxMean: Math.round(meanPx * 1000) / 1000, detailMean: Math.round(detailMean * 100) / 100, detailMin: Math.min(...flightRec.detail) };
})();
const held = (rp) => rp.held.map((h) => ({ state: h.state, s: Math.round(h.ms / 100) / 10, median: h.median, p95: h.p95, gpu: h.gpu ? [h.gpu.median, h.gpu.p95] : null }));
console.log(
  JSON.stringify({
    island,
    query: QUERY,
    window: `${W}x${H}@${DPR}`,
    start: rep.start ? { tier: rep.start.tier, class: rep.start.class, by: rep.start.by } : null,
    flight: where,
    turn: TURN,
    flown: flight,
    rest: held(atRest),
    all: held(rep),
    now: rep.now,
    boosts: rep.boosts,
    changes: rep.changes.map((c) => ({ at: Math.round(c.at / 100) / 10, tier: c.tier, boost: c.boost ?? null, lock: c.lock, aa: c.postAA, why: c.why })),
    info,
    headless: [n0, n1],
    problems: problems.slice(0, 5),
  }),
);
