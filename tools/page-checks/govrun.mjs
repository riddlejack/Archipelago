// govrun.mjs (October 28, 2026; the devices audit): one visit to an island with its quality governor free, and what it
// did: rest at the start view, a low flight under W, rest again; then the governor's report (governor.ts, THE REPORT):
// each state held with its drawn frames' median and p95 ms and the GPU's, each change with its reason. Headless at
// device pixels (cdp.mjs), so the display is this Mac's headless 60 Hz: the rate the governor reads, and the budget it
// keeps, are 60 Hz ones here (govsim.mjs models the faster displays). Compare policies on one build with QUERY.
//
//   node tools/page-checks/govrun.mjs <islands page url> <island> [--rest 12] [--fly 14] [--after 8]
//   QUERY='policy=old' WIDTH=1920 HEIGHT=1080 DPR=1 node tools/page-checks/govrun.mjs http://127.0.0.1:4892/lab/islands/ australia
//
// Frame timing is shared-GPU work: run it under the timing lock (timing-lock.sh, quiet.sh's qb). Prints one JSON line.
import { launch, setViewport, sleep } from './cdp.mjs';
import { execSync } from 'node:child_process';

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
// the low flight: 2 m over the ground (or over the sea where the island has one), west edge to east, W held
const where = await page.ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, hw = ctx.slab.width / 2, hd = ctx.slab.depth / 2;
  const lvl = ctx.def.water ? ctx.def.water.level : null; let wz = 0;
  if (lvl !== null) { let best = 0; for (let k = -9; k <= 9; k++) { const z = hd * k / 10; let c = 0; for (let i = 0; i <= 40; i++) if (ctx.heightAt(-hw + 2 * hw * i / 40, z) < lvl - 0.5) c++; if (c > best) { best = c; wz = z; } } }
  const x = -hw * 0.9, g = rig.ground ? rig.ground(x, wz) : ctx.heightAt(x, wz); const y = Math.max(g, lvl ?? -1e9) + 2;
  __island.setPose({ eye: [x, y, wz], heading: -90, pitch: 0 }); return { hw, z: wz, sea: lvl !== null }; })()`);
await sleep(600);
const VK = 87;
await page.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: VK, nativeVirtualKeyCode: VK, text: 'w' });
await sleep(FLY * 1000);
await page.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: VK, nativeVirtualKeyCode: VK });
await sleep(AFTER * 1000);
const rep = await page.ev('__island.handle.governor.report()');
const info = await page.ev('(({ backend, tier, canvas, scene, antialias, displayHz, stride }) => ({ backend, tier, canvas, scene, antialias, displayHz, stride }))(__island.info())');
const n1 = chromes();
await chrome.close();
const held = (rp) => rp.held.map((h) => ({ state: h.state, s: Math.round(h.ms / 100) / 10, median: h.median, p95: h.p95, gpu: h.gpu ? [h.gpu.median, h.gpu.p95] : null }));
console.log(
  JSON.stringify({
    island,
    query: QUERY,
    window: `${W}x${H}@${DPR}`,
    start: rep.start ? { tier: rep.start.tier, class: rep.start.class, by: rep.start.by } : null,
    flight: where,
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
