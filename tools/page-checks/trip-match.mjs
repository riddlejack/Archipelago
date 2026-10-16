// The trip against live Enter, frame by frame (r9-trip, October 15, 2026; Jack, review 9: the trip should match the island's own Enter into a room). Headless only,
// at device pixels; built on cdp.mjs.
//
//   node tools/page-checks/trip-match.mjs <island> <outDir> [--base <origin>] [--ps 0,0.25,0.5,0.75,1] [--from <room>]
//
// For each progress asked (1: the film's last frame), the trip's frame as a room draws it (trip.ts, __trip.frame: the
// film for this window held at the frame nearest that progress, drawn as this window's part of it), then live Enter's
// frame at that frame's own progress on the islands page from the start view (the engine's __island.descentAt, the
// room's cover offered as page.ts offers it, the drift off, ?live=1&tier=0 as the films are recorded, the page's words
// hidden). Each pair: the mean absolute difference (grey, 320 px wide, the middle 80%) as they stand, and the scale and
// shift of the live frame that matches the trip's best (a search over 0.86 to 1.14 and +-1% of the window): a trip that
// zooms where Enter does not shows a best scale off 1. And the sharpness: the mean absolute Laplacian of each frame at
// device pixels (the trip's over live's: under 1 is softer), with a 1:1 crop of the middle of each (crop-*.jpg, 960 x
// 600 device px). Saves trip-<p>.jpg and live-<p>.jpg (1000 px wide) and match.json. Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2). Exit 0; 1 when a page or a film did not come up.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, setViewport, sleep } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sharp = createRequire(join(ROOT, 'site', 'package.json'))('sharp');
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const base = opt('base', 'http://127.0.0.1:4821').replace(/\/$/, '');
const ps = opt('ps', '0,0.25,0.5,0.75,1').split(',').map(Number);
const [id, outDir] = argv;
const from = opt('from', id === 'wyoming' ? 'abisko' : 'wyoming');
if (!id || !outDir) {
  console.error('usage: node tools/page-checks/trip-match.mjs <island> <outDir> [--base] [--ps] [--from] (see the head)');
  process.exit(2);
}
/** Each island's shipping address (tools/ship/fallback-capture.mjs, ADDRESS). */
const ADDRESS = { abisko: '&cut=shore100', australia: '', 'sand-to-sea': '&extent=cb&plants=kit', 'high-places': '', 'holy-cities': '', wyoming: '' };
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);
mkdirSync(outDir, { recursive: true });
const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'tripmatch-' });
const page = chrome.page;
await setViewport(page, W, H, DPR); // the headless window alone leaves the browser's own bar out of the page's height
await page.send('Page.enable');
await page.send('Runtime.enable');
const ev = async (expr) => {
  const r = await page.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${expr.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value;
};
const shot = async () => Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
const fail = async (why) => {
  console.error(`trip-match ${id}: ${why}`);
  await chrome.close();
  process.exit(1);
};

// ---- the trip's frames, in a room
await page.send('Page.navigate', { url: `${base}/photography/${from}/` });
for (let i = 0; i < 100 && !(await ev('!!window.__trip').catch(() => false)); i++) await sleep(100);
const film = await ev(`__trip.film(${JSON.stringify(id)})`);
const inner = await ev('[innerWidth, innerHeight]');
if (inner[0] !== W || inner[1] !== H) await fail(`the page is ${inner.join(' x ')}, not ${W} x ${H}`);
if (!film?.steps) await fail(`no overscan film for this window (${JSON.stringify(film)})`);
const frames = [];
for (const p of ps) {
  const f = await ev(`__trip.frame(${JSON.stringify(id)}, ${p})`);
  if (!f) await fail(`no frame at ${p}`);
  await sleep(150);
  frames.push({ ask: p, ...f, png: await shot() });
}
await ev('__trip.clear()');

// ---- live Enter's frames at the same progress, on the islands page
await page.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => { const add = () => { const s = document.createElement('style'); s.textContent = 'body > :not(:has(canvas)), [data-room-words], [data-clear], .strip, .foot, header, nav, [data-void] { visibility: hidden !important; }'; (document.head || document.documentElement).appendChild(s); }; if (document.documentElement) add(); else addEventListener('DOMContentLoaded', add); })();`,
});
await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${id}${ADDRESS[id] ?? ''}&live=1&tier=0` });
let s = null;
for (let i = 0; i < 1200; i++) {
  await sleep(50);
  s = await ev('(() => { const h = window.__island && __island.handle; if (h) h.ctx.rig.drift = false; return window.__islandsPage ? __islandsPage.state() : null; })()').catch(() => null);
  if (s && s.up && s.mounted && !s.running) break;
}
if (!s?.up) await fail(`the island did not come up (${JSON.stringify(s)})`);
await sleep(2500);
const cover = await ev(`(() => { const [pid, w, h] = (document.querySelector('[data-room-words="${id}"]')?.dataset.cover ?? '').split(' '); return pid ? { id: pid, size: [Number(w), Number(h)] } : null; })()`);
const live = [];
for (const f of frames) {
  await ev(`__island.descentAt(${f.p}, ${JSON.stringify(cover)})`);
  // the cut's photograph decodes for its size; a few frames for the lens and the ground to settle
  for (let i = 0; i < 12; i++) await ev('new Promise((r) => requestAnimationFrame(() => r(0)))');
  await sleep(400);
  await ev(`__island.descentAt(${f.p}, ${JSON.stringify(cover)})`);
  await sleep(300);
  live.push(await shot());
}

// ---- the match
const GW = 320;
const GH = Math.round((GW * H) / W);
const grey = async (png) => sharp(png).resize(GW, GH, { fit: 'fill' }).greyscale().raw().toBuffer();
/** The live frame scaled by s about the window's centre and shifted (dx, dy) px, against the trip's, over the middle 80%. */
function mad(a, b, sc = 1, dx = 0, dy = 0) {
  let sum = 0;
  let n = 0;
  const cx = GW / 2;
  const cy = GH / 2;
  for (let y = Math.round(GH * 0.1); y < GH * 0.9; y++) {
    for (let x = Math.round(GW * 0.1); x < GW * 0.9; x++) {
      const u = cx + (x - cx - dx) / sc;
      const v = cy + (y - cy - dy) / sc;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      if (x0 < 0 || y0 < 0 || x0 >= GW - 1 || y0 >= GH - 1) continue;
      const fx = u - x0;
      const fy = v - y0;
      const i = y0 * GW + x0;
      const val = (b[i] * (1 - fx) + b[i + 1] * fx) * (1 - fy) + (b[i + GW] * (1 - fx) + b[i + GW + 1] * fx) * fy;
      sum += Math.abs(a[y * GW + x] - val);
      n++;
    }
  }
  return sum / n;
}
/** The mean absolute Laplacian of a frame's grey at device pixels, over the middle 80%. */
async function detail(png) {
  const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  let sum = 0;
  let n = 0;
  for (let y = Math.round(h * 0.1); y < h * 0.9; y++) for (let x = Math.round(w * 0.1); x < w * 0.9; x++) {
    const i = y * w + x;
    sum += Math.abs(4 * data[i] - data[i - 1] - data[i + 1] - data[i - w] - data[i + w]);
    n++;
  }
  return sum / n;
}
const crop = async (png, file) => {
  const m = await sharp(png).metadata();
  await sharp(png).extract({ left: Math.round((m.width - 960) / 2), top: Math.round((m.height - 600) / 2), width: 960, height: 600 }).jpeg({ quality: 92 }).toFile(file);
};
const rows = [];
for (let k = 0; k < frames.length; k++) {
  const f = frames[k];
  const a = await grey(f.png);
  const b = await grey(live[k]);
  let best = { s: 1, dx: 0, dy: 0, m: mad(a, b) };
  for (let sc = 0.86; sc <= 1.1401; sc += 0.005) {
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
      const m = mad(a, b, sc, dx, dy);
      if (m < best.m - 1e-9) best = { s: Math.round(sc * 1000) / 1000, dx, dy, m };
    }
  }
  const tag = f.ask >= 1 ? 'last' : String(f.ask);
  await sharp(f.png).resize(1000).jpeg({ quality: 82 }).toFile(join(outDir, `trip-${tag}.jpg`));
  await sharp(live[k]).resize(1000).jpeg({ quality: 82 }).toFile(join(outDir, `live-${tag}.jpg`));
  const px = W / GW;
  const sharpness = Math.round(((await detail(f.png)) / (await detail(live[k]))) * 100) / 100;
  await crop(f.png, join(outDir, `crop-trip-${tag}.jpg`));
  await crop(live[k], join(outDir, `crop-live-${tag}.jpg`));
  rows.push({ ask: f.ask, n: f.n, p: Math.round(f.p * 1000) / 1000, part: [f.x, f.y, f.w, f.h].map((v) => Math.round(v * 1e4) / 1e4), mad: Math.round(mad(a, b) * 10) / 10, sharpness, best: { scale: best.s, dx: Math.round(best.dx * px), dy: Math.round(best.dy * px), mad: Math.round(best.m * 10) / 10 } });
  console.log(`${id} p ${tag.padEnd(4)} frame ${String(f.n).padStart(3)} (progress ${rows[k].p}): mean diff ${rows[k].mad} as they stand; best match scale ${best.s}, shift ${rows[k].best.dx},${rows[k].best.dy} CSS px, diff ${rows[k].best.mad}; detail trip/live ${sharpness}`);
}
writeFileSync(join(outDir, 'match.json'), JSON.stringify({ id, window: [W, H, DPR], film: film.film, aspect: film.aspect, upTo: film.upTo, cover, rows }, null, 1) + '\n');
await chrome.close();
