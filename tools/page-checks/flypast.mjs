// A fly-past, recorded as the visitor would see it: the island running, the camera carried along a straight line at a
// steady speed by script (one step a frame, on the page's own clock), every frame the compositor presents recorded
// headless (Page.startScreencast) and written as an MP4 and a contact sheet. Pops, reloads and swaps between levels
// of detail show as they happen; nothing is held between frames.
//
//   node tools/page-checks/flypast.mjs <url> <outDir> --from x,y,z --to x,y,z [--look x,y,z | --ahead <deg>]
//        [--seconds 6] [--name flypast] [--eval <js>] [--agl]
//
// --look keeps the eye on one world point the whole way; --ahead looks along the line of travel, that many degrees
// below level (default 12). --agl reads the y of --from and --to as metres over the ground under the camera (the
// height then follows the ground). Window: WIDTH, HEIGHT, DPR (default 2000, 1200, 2); the screencast is taken at
// the window's CSS size (2000 px wide), which is what a sheet needs; for device-pixel stills use ladder.mjs.
// Writes <name>.mp4 (30 fps, the frames resampled to their own timestamps), <name>-sheet.jpg (six frames), and
// prints the frames recorded and the largest gap between presented frames (a stall).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, setViewport, sleep } from './cdp.mjs';

const [url, outDir, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i++) {
  const k = rest[i].replace(/^--/, '');
  if (k === 'agl') opt.agl = true;
  else opt[k] = rest[++i];
}
if (!url || !outDir || !opt.from || !opt.to) {
  console.error('usage: node tools/page-checks/flypast.mjs <url> <outDir> --from x,y,z --to x,y,z [--look x,y,z | --ahead deg] [--seconds 6] [--name n] [--agl]');
  process.exit(2);
}
const from = opt.from.split(',').map(Number), to = opt.to.split(',').map(Number);
const look = opt.look ? opt.look.split(',').map(Number) : null;
const ahead = Number(opt.ahead ?? 12);
const seconds = Number(opt.seconds ?? 6);
const name = opt.name ?? 'flypast';
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);
const frameDir = join(outDir, `${name}-frames`);
rmSync(frameDir, { recursive: true, force: true });
mkdirSync(frameDir, { recursive: true });

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'flypast-' });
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
// stand at the start and let the island settle there (selections made over frames catch up)
const setup = `(() => {
  const h = __island.handle.ctx.heightAt, F = ${JSON.stringify(from)}, T = ${JSON.stringify(to)}, L = ${JSON.stringify(look)}, agl = ${opt.agl ? 'true' : 'false'};
  const at = (t) => { const p = F.map((v, i) => v + (T[i] - v) * t); if (agl) p[1] += h(p[0], p[2]); return p; };
  const aim = (p) => {
    if (L) return L;
    const dx = T[0] - F[0], dz = T[2] - F[2], l = Math.hypot(dx, dz) || 1, e = ${ahead} * Math.PI / 180;
    return [p[0] + dx / l * 100 * Math.cos(e), p[1] - 100 * Math.sin(e), p[2] + dz / l * 100 * Math.cos(e)];
  };
  window.__fly = { at, aim, go(seconds) {
    return new Promise((done) => {
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / (seconds * 1000)), p = at(t);
        __island.setCamera({ position: p, target: aim(p) });
        if (t < 1) requestAnimationFrame(step); else done(performance.now() - t0);
      };
      requestAnimationFrame(step);
    });
  } };
  const p = at(0);
  __island.setCamera({ position: p, target: aim(p) });
  return p;
})()`;
console.log('start', JSON.stringify(await page.ev(setup)));
await page.ev('__island.resume()');
await sleep(2500);
const frames = [];
page.on((d) => {
  if (d.method !== 'Page.screencastFrame') return;
  frames.push({ t: d.params.metadata.timestamp, data: d.params.data });
  page.send('Page.screencastFrameAck', { sessionId: d.params.sessionId }).catch(() => {});
});
await page.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
await sleep(300);
const took = await page.ev(`__fly.go(${seconds})`);
await sleep(400);
await page.send('Page.stopScreencast');
await chrome.close();
if (frames.length < 2) {
  console.error('no frames recorded');
  process.exit(1);
}
// frames to files; the MP4 at 30 fps holds each frame until the next one's timestamp
const t0 = frames[0].t;
let gap = 0, gapAt = 0;
const list = [];
frames.forEach((f, i) => {
  const file = join(frameDir, `${String(i).padStart(4, '0')}.jpg`);
  writeFileSync(file, Buffer.from(f.data, 'base64'));
  const dur = i + 1 < frames.length ? frames[i + 1].t - f.t : 1 / 30;
  if (i + 1 < frames.length && dur > gap) { gap = dur; gapAt = f.t - t0; }
  list.push(`file '${file}'\nduration ${dur.toFixed(4)}`);
});
list.push(`file '${join(frameDir, `${String(frames.length - 1).padStart(4, '0')}.jpg`)}'`);
writeFileSync(join(outDir, `${name}-list.txt`), list.join('\n') + '\n');
const mp4 = join(outDir, `${name}.mp4`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(outDir, `${name}-list.txt`), '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', mp4]);
const pick = [0, 0.2, 0.4, 0.6, 0.8, 1].map((q) => join(frameDir, `${String(Math.round(q * (frames.length - 1))).padStart(4, '0')}.jpg`));
execFileSync('magick', ['montage', ...pick, '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-tile', '3x2', '-geometry', '1000x600+4+4', '-background', '#222', '-quality', '80', join(outDir, `${name}-sheet.jpg`)]);
console.log(`frames ${frames.length} over ${(frames[frames.length - 1].t - t0).toFixed(2)} s (the flight took ${(took / 1000).toFixed(2)} s); largest gap ${(gap * 1000).toFixed(0)} ms at ${gapAt.toFixed(2)} s`);
console.log('wrote', mp4, join(outDir, `${name}-sheet.jpg`));
console.log('page problems:', problems.length ? [...new Set(problems)].slice(0, 8).join(' | ') : 'none');
process.exit(0);
