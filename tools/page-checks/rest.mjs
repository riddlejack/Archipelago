// presented frames in a steady scroll against the page at rest at each frame's own scroll offset; and rAF intervals
// Headless at 2000x1200, 2x. Then: python3 tools/page-checks/rest.py <outDir> [x0 x1] prints, per picked frame and per quarter of the window, the vertical shift that best matches the page at rest (the trail, px). A window-fixed or own-clock picture (sky, wind, flames) gives noise: pin the clock (?t=) and choose columns.
//   node tools/page-checks/rest.mjs <url> <outDir> <fromY> <toY> [speed=1200]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep } from './cdp.mjs';
const [url, out, a, b, sp] = process.argv.slice(2);
const y0 = +a, y1 = +b, speed = +(sp || 1200);
mkdirSync(out, { recursive: true });
const chrome = await launch({ width: 2000, height: 1200, dpr: 2, prefix: 'trail-' });
const { page } = chrome;
const frames = [];
page.on((d) => {
  if (d.method === 'Page.screencastFrame') {
    frames.push({ y: d.params.metadata.scrollOffsetY, ts: d.params.metadata.timestamp, data: d.params.data });
    void page.send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
  }
});
await page.send('Page.enable'); await page.send('Runtime.enable');
await setViewport(page, 2000, 1200, 2);
await page.send('Page.navigate', { url });
await sleep(6000);
const go = async (y) => { await page.ev(`window.scrollTo(0, ${y})`); };
const gest = (dy, s) => page.send('Input.synthesizeScrollGesture', { x: 1000, y: 600, yDistance: -dy, speed: s, gestureSourceType: 'mouse' });
// warm pass
await go(y0 - 600); await sleep(800); await gest(y1 - y0 + 1200, 2400); await sleep(1500);
// prof pass: rAF intervals, no screencast
await go(y0); await sleep(2500);
await page.ev(`(() => { window.__iv = []; let p = 0, on = true; window.__stop = () => (on = false); const f = (t) => { if (p) window.__iv.push(t - p); p = t; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
await gest(y1 - y0, speed); await sleep(300);
const iv = JSON.parse(await page.ev(`(window.__stop(), JSON.stringify(window.__iv))`));
const s = iv.slice().sort((x, y) => x - y);
const prof = { frames: iv.length, median: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], worst: s[s.length - 1], over33: iv.filter((x) => x > 33.4).length };
console.log('rAF', JSON.stringify(prof));
// screencast pass
await go(y0); await sleep(2500);
await page.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 2000, maxHeight: 1200, everyNthFrame: 1 });
await sleep(300); frames.length = 0;
await gest(y1 - y0, speed); await sleep(200);
await page.send('Page.stopScreencast');
const moving = frames.filter((f) => f.y > y0 + 150 && f.y < y1 - 150);
const pick = []; const n = 10;
for (let i = 0; i < n; i++) pick.push(moving[Math.floor(((i + 0.5) * moving.length) / n)]);
const list = [];
for (const [i, f] of pick.entries()) {
  if (!f) continue;
  writeFileSync(join(out, `m-${i}.jpg`), Buffer.from(f.data, 'base64'));
  await go(f.y); await sleep(1800);
  const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
  writeFileSync(join(out, `r-${i}.jpg`), Buffer.from(r.data, 'base64'));
  const real = await page.ev('window.scrollY');
  list.push({ i, y: f.y, restY: real });
}
writeFileSync(join(out, 'list.json'), JSON.stringify({ url, y0, y1, speed, prof, presented: moving.length, list }));
console.log('presented', moving.length, 'picked', list.length);
await chrome.close();
