// Headless captures of the mark's review set at Jack's window (2000x1200 CSS px at 2x), no visible window:
// the flips page unmarked and marked (device pixels, so one image pixel per screen pixel), and the reveal page
// developing a sample, then the stack.
//   node tools/watermark/capture.mjs <review dir made by review.py> [--only flips|reveal]
// The review dir gets reveal/ (this repo's reveal page beside the samples) and captures/.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync, copyFileSync, statSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, setViewport, sleep } from '../page-checks/cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.argv[2] ?? '');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
if (!existsSync(join(root, 'samples')) || !existsSync(join(root, 'flips'))) throw new Error(`${root}: run review.py first`);
mkdirSync(join(root, 'reveal'), { recursive: true });
copyFileSync(join(here, 'reveal', 'index.html'), join(root, 'reveal', 'index.html'));
if (!existsSync(join(root, 'reveal', 'samples'))) symlinkSync('../samples', join(root, 'reveal', 'samples'));
const out = join(root, 'captures');
mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif' };
const server = createServer((req, res) => {
  const p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const { page, close } = await launch({ width: 2000, height: 1200, dpr: 2, prefix: 'riddlemark-' });
const errors = [];
page.on((m) => {
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
});
await page.send('Runtime.enable');
await page.send('Page.enable');
await setViewport(page, 2000, 1200, 2);

const go = async (url) => { await page.send('Page.navigate', { url }); await sleep(600); for (let i = 0; i < 100 && (await page.ev('document.readyState')) !== 'complete'; i++) await sleep(100); };
// every DevTools call gets a deadline: a GPU shared with another headless Chrome can stall one
const timed = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error(`${what}: no answer in ${ms / 1000} s`); })]);
const shot = async (name, clip) => {
  const params = { format: 'png', captureBeyondViewport: !!clip, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) };
  const r = await timed(page.send('Page.captureScreenshot', params), 45000, name);
  writeFileSync(join(out, name), Buffer.from(r.data, 'base64'));
  console.log('captured', name);
};
const until = async (expr, ms = 60000) => { for (let t = 0; t < ms; t += 200) { if (await page.ev(expr)) return true; await sleep(200); } return false; };

if (only !== 'reveal') {
  await go(`${base}/flips/index.html`);
  await until('[...document.images].every((i) => i.complete && i.naturalWidth)');
  await sleep(300);
  // each figure (caption and crop) at device pixels, unmarked then marked
  const rects = await page.ev('[...document.querySelectorAll("figure")].map((f) => { const r = f.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height, name: f.querySelector("img").dataset.base }; })');
  for (const state of ['unmarked', 'marked']) {
    if (state === 'marked') { await page.ev("document.getElementById('m').click()"); await until('[...document.images].every((i) => i.complete && i.naturalWidth)'); await sleep(300); }
    for (const r of rects) await shot(`flip-${r.name}-${state}.png`, { x: r.x, y: r.y, width: r.width, height: r.height });
  }
}

if (only !== 'flips') {
  await go(`${base}/reveal/index.html`);
  const settled = 'document.getElementById("replayBtn") && !document.getElementById("replayBtn").disabled';
  await until(settled);
  await sleep(400);
  await shot('reveal-1-download.png');
  const started = () => until('document.getElementById("replayBtn").disabled', 10000);
  const readSample = async (i) => { await page.ev(`document.querySelectorAll(".sample")[${i}].click()`); await started(); };
  // a frame mid-development (the screenshot sample), then its end
  await readSample(1);
  await until('/^(Signed|No)/.test(document.getElementById("verdict").textContent)', 30000);
  await sleep(700);
  await shot('reveal-2-developing.png');
  await until(settled);
  await sleep(300);
  await shot('reveal-3-screenshot.png');
  for (const [i, name] of [[2, 'reveal-4-instagram.png'], [4, 'reveal-5-crop.png'], [5, 'reveal-6-control.png']]) {
    await readSample(i);
    await until(settled, 60000);
    await sleep(300);
    await shot(name);
  }
  await readSample(3);
  await until(settled, 60000);
  await page.ev('document.getElementById("stackBtn").click()');
  await sleep(5000);
  await shot('reveal-7-stack.png');
  console.log('verdict:', await page.ev('document.getElementById("verdict").textContent'));
}

console.log(errors.length ? `page errors:\n  ${errors.join('\n  ')}` : 'no page errors');
await close();
server.close();
