// The distance ladder: one element of an island seen from the visitor's seat at a row of distances and angles, on
// one sheet. Headless at device pixels (2000x1200 at 2x unless WIDTH, HEIGHT, DPR say otherwise), no window.
//
//   node tools/page-checks/ladder.mjs <url> <outDir> --at <x>,<z>[,<lift>] [--bearing <deg>] [--d 3,10,30,100,300]
//        [--el 8,30] [--fov <deg>] [--name <label>] [--settle <frames>] [--eval <js>] [--run <ms>]
//
// The subject is the ground at world (x, z), raised by lift metres (default 0.6: a shrub's middle). For each angle
// of eye (a row) and each distance (a column) the camera stands that far from the subject along the bearing
// (degrees in the world's x-z plane: 0 looks from +z, 90 from +x), that many degrees above it (kept 0.4 m over
// the ground), and looks at it. Each frame is saved twice: the whole window shrunk to 800 px wide for the sheet,
// and the middle 500x300 CSS px at device pixels (1000x600, 1:1) for the detail. Sheets: <name>-ladder.jpg (the
// windows, rows by angle) and <name>-ladder-1to1.jpg (the middles). --eval runs once after load (a switch, a
// selection). At each pose the island runs --run ms (default 2000) before it is held for the frame, so whatever
// is selected over frames has caught up. Prints the poses and __island.info().view of the first.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, setViewport, sleep } from './cdp.mjs';

const [url, outDir, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = rest[i + 1];
if (!url || !outDir || !opt.at) {
  console.error('usage: node tools/page-checks/ladder.mjs <url> <outDir> --at x,z[,lift] [--bearing deg] [--d 3,10,30,100,300] [--el 8,30] [--fov deg] [--name label]');
  process.exit(2);
}
const [sx, sz, lift = 0.6] = opt.at.split(',').map(Number);
const bearing = (Number(opt.bearing ?? 0) * Math.PI) / 180;
const dists = (opt.d ?? '3,10,30,100,300').split(',').map(Number);
const els = (opt.el ?? '8,30').split(',').map(Number);
const name = opt.name ?? 'ladder';
const settleFrames = Number(opt.settle ?? 20);
const runMs = Number(opt.run ?? 2000);
mkdirSync(outDir, { recursive: true });
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'ladder-' });
const { page } = chrome;
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
  else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await setViewport(page, W, H, DPR);
await page.send('Page.navigate', { url });
let up = false;
for (let i = 0; i < 300 && !up; i++) {
  up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true;
  if (!up) await sleep(100);
}
const ready = up && (await page.ev('Promise.race([__island.ready.then(() => "ready", (e) => "failed: " + (e && e.message || e)), new Promise((r) => setTimeout(() => r("not ready after 40 s"), 40000))])'));
if (ready !== 'ready') {
  console.error('island not ready:', ready);
  await chrome.close();
  process.exit(1);
}
if (opt.eval) console.log('eval:', JSON.stringify(await page.ev(opt.eval)));
await page.ev('__island.pause()');
const settle = async () => {
  await page.ev(`new Promise((res) => { let n = ${settleFrames}; const f = () => (--n <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
  await sleep(250);
};
await settle();
const ground = async (x, z) => Number(await page.ev(`__island.handle.ctx.heightAt(${x}, ${z})`));
const gy = await ground(sx, sz);
const T = [sx, gy + lift, sz];
console.log('subject', T.map((v) => v.toFixed(2)).join(','));
const shots = [];
for (const el of els) {
  for (const d of dists) {
    const e = (el * Math.PI) / 180;
    const px = T[0] + d * Math.cos(e) * Math.sin(bearing), pz = T[2] + d * Math.cos(e) * Math.cos(bearing);
    let py = T[1] + d * Math.sin(e);
    py = Math.max(py, (await ground(px, pz)) + 0.4);
    const fov = opt.fov ? `, fov: ${Number(opt.fov)}` : '';
    await page.ev(`__island.setCamera({ position: [${px}, ${py}, ${pz}], target: [${T[0]}, ${T[1]}, ${T[2]}]${fov} })`);
    // the island runs a while at the new pose (selections made over frames catch up, as for a visitor), then holds
    await page.ev('__island.resume()');
    await sleep(runMs);
    await page.ev('__island.pause()');
    await settle();
    const tag = `${name}-e${el}-d${d}`;
    const whole = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: W, height: H, scale: 800 / (W * DPR) } });
    const mid = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: W / 2 - 250, y: H / 2 - 150, width: 500, height: 300, scale: 1 } });
    const fw = join(outDir, `${tag}.jpg`), fm = join(outDir, `${tag}-1to1.jpg`);
    writeFileSync(fw, Buffer.from(whole.data, 'base64'));
    writeFileSync(fm, Buffer.from(mid.data, 'base64'));
    shots.push({ el, d, fw, fm });
    console.log(`${tag}: camera ${[px, py, pz].map((v) => v.toFixed(2)).join(',')}`);
  }
}
const view = await page.ev('JSON.stringify(__island.info().view)');
console.log('last view:', view);
await chrome.close();
// the two sheets: rows by angle, columns by distance, each tile labelled
const sheet = (key, out, tile) => {
  const args = [];
  for (const s of shots) args.push('-label', `${s.d} m, ${s.el} deg`, s[key]);
  execFileSync('magick', ['montage', ...args, '-tile', `${dists.length}x${els.length}`, '-geometry', `${tile}+4+4`, '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '22', '-fill', '#ddd', '-background', '#222', '-quality', '82', out]);
};
sheet('fw', join(outDir, `${name}-ladder.jpg`), '800x480');
sheet('fm', join(outDir, `${name}-ladder-1to1.jpg`), '1000x600');
console.log('sheets:', join(outDir, `${name}-ladder.jpg`), join(outDir, `${name}-ladder-1to1.jpg`));
console.log('page problems:', problems.length ? [...new Set(problems)].slice(0, 8).join(' | ') : 'none');
process.exit(0);
