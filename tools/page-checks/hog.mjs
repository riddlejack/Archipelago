// hog.mjs (October 29, 2026; Jack's evening review): a loaded Mac on purpose, to bench an island the way he saw it
// while four film builders ran. CPU: busy threads at full tilt. GPU: headless Chromes each drawing another island
// free (its drift on, every frame), as the recorder's captures do. Runs until it is stopped (Ctrl-C, SIGTERM) or
// for --secs, and takes everything it started with it.
//
//   node tools/page-checks/hog.mjs [--cpu <threads>] [--gpu <url>] [--gpus <n>] [--secs <s>]
//   node tools/page-checks/hog.mjs --cpu 14 --gpu 'http://127.0.0.1:4821/lab/islands/?island=high-places&detail=max'
//
// Under the timing lock run it with ISLAND_QUIET_SELF=1 (it is the bench's own load). Prints one line once the load is
// up: the threads and, for each GPU hog, its island's tier and its GPU's median ms.
import { Worker } from 'node:worker_threads';
import { launch, setViewport, sleep } from './cdp.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : process.argv[i + 1];
};
const CPU = Number(arg('cpu', 0));
const GPU = arg('gpu', '');
const GPUS = Number(arg('gpus', GPU ? 1 : 0));
const SECS = Number(arg('secs', 0));

const workers = [];
for (let i = 0; i < CPU; i++) workers.push(new Worker('let x = 0; for (;;) { x = (x * 1103515245 + 12345) % 2147483648; }', { eval: true }));

const chromes = [];
const stop = async () => {
  for (const w of workers) w.terminate();
  await Promise.all(chromes.map((c) => c.close()));
};
process.on('SIGINT', () => stop().then(() => process.exit(0)));
process.on('SIGTERM', () => stop().then(() => process.exit(0)));

const up = [];
for (let i = 0; i < GPUS; i++) {
  const c = await launch({ width: 2000, height: 1200, dpr: 2, prefix: 'hog-' });
  chromes.push(c);
  await c.page.send('Page.enable');
  await setViewport(c.page, 2000, 1200, 2);
  await c.page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await c.page.send('Page.navigate', { url: GPU });
  for (let k = 0; k < 600; k++) {
    if ((await c.page.ev('typeof window.__island === "object" && window.__island !== null')) === true) break;
    await sleep(100);
  }
  await c.page.ev('Promise.race([__island.ready, new Promise((r) => setTimeout(r, 60000))])');
}
await sleep(GPUS ? 6000 : 500);
for (const c of chromes) {
  const r = await c.page.ev('(() => { const g = __island.handle.governor.report(); const h = g.held[g.held.length - 1]; return { tier: g.now.tier, scale: g.now.scale, gpu: h && h.gpu ? h.gpu.median : null }; })()');
  up.push(r);
}
console.log(JSON.stringify({ hog: 'up', cpu: CPU, gpu: up }));
if (SECS > 0) {
  await sleep(SECS * 1000);
  await stop();
  process.exit(0);
}
await new Promise(() => {});
