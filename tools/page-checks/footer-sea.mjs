// footer-sea.mjs (lane footer, November 7, 2026): the main site's printed footer and its live sea (components/kit/
// Footer.astro, kit/sea.ts), headless at Jack's window (2000x1200 at 2x by default).
//
//   node tools/page-checks/footer-sea.mjs <url> <outDir> [--w 2000 --h 1200 --dpr 2] [--no-shots]
//
// For the page at <url>: frame intervals for 3 s at the top (the first view: the sea is not mounted there), then at the
// foot for 3 s with the sea alone, then 3 s with the pointer drawing across the sea (ripples); the sea's own state
// (canvas size, rows, drops); the GPU's time for one frame of the sea, calm and with ripples (seaBench: 150 frames,
// each finished, on the page's own canvas); captures of the footer at rest and mid-ripple; console errors.
// Prints one JSON line. Run it on main's build and a branch's build in turn, on a quiet machine, to compare.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const url = args[0];
const out = args[1];
if (!url || !out) {
  console.error('usage: node tools/page-checks/footer-sea.mjs <url> <outDir> [--w 2000 --h 1200 --dpr 2] [--no-shots]');
  process.exit(2);
}
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i > 0 ? Number(args[i + 1]) : d;
};
const W = opt('--w', 2000);
const H = opt('--h', 1200);
const DPR = opt('--dpr', 2);
const shots = !args.includes('--no-shots');
mkdirSync(out, { recursive: true });

// rAF intervals over `ms`: median, 95th percentile, and frames over 1.5x the median (dropped)
const FRAMES = (ms) => `new Promise((res) => { setTimeout(() => res({ timeout: true }), ${ms} + 4000); const t = []; let s = 0; const f = (n) => { t.push(n); if (!s) s = n; if (n - s < ${ms}) requestAnimationFrame(f); else { const d = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b); const med = d[Math.floor(d.length / 2)]; res({ n: d.length, median: +med.toFixed(2), p95: +d[Math.floor(d.length * 0.95)].toFixed(2), dropped: d.filter((v) => v > med * 1.5).length }); } }; requestAnimationFrame(f); })`;

const step = (m) => process.env.FOOTER_DEBUG && console.error(`footer-sea: ${m}`);
const b = await launch({ width: W, height: H, dpr: DPR, prefix: 'footer-sea-' });
const errors = [];
try {
  const p = b.page;
  await setViewport(p, W, H, DPR);
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  p.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails?.text);
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  step('navigate');
  await p.send('Page.navigate', { url });
  await sleep(3000);
  step('top frames');
  const top = await p.ev(FRAMES(3000));
  await p.ev('window.scrollTo(0, document.documentElement.scrollHeight)');
  await sleep(2500);
  step('geometry');
  const geo = await p.ev(`(() => { const f = document.querySelector('.kit-foot'); const r = f.getBoundingClientRect(); const c = f.querySelector('canvas[data-sea-canvas]:not([style*="none"])'); const vis = [...f.querySelectorAll('canvas[data-sea-canvas]')].find((c) => getComputedStyle(c).display !== 'none'); const cr = vis?.getBoundingClientRect(); return { scrollY: Math.round(scrollY), foot: [r.left, r.top, r.width, r.height].map(Math.round), sliver: f.hasAttribute('data-sliver'), seaState: f.dataset.seaState ?? null, canvas: cr ? [cr.left, cr.top, cr.width, cr.height].map(Math.round) : null, sea: vis?.seaState?.() ?? null }; })()`);
  if (shots) {
    const r = await p.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: geo.scrollY + Math.max(0, geo.foot[1] - 40), width: W, height: Math.min(H, geo.foot[3] + 40), scale: 1 } });
    writeFileSync(join(out, 'rest.png'), Buffer.from(r.data, 'base64'));
  }
  step('calm frames');
  const calm = await p.ev(FRAMES(3000));
  // the pointer across the sea: a slow sweep along the canvas's lower third, then a press near its middle
  let ripples = null;
  if (geo.canvas) {
    const [cx, cy, cw, ch] = geo.canvas;
    const y = cy + ch * (geo.sliver ? 0.5 : 0.72);
    const measuring = p.ev(FRAMES(3000));
    // on the sliver, clear of the names (a press on GitHub would open it and hide this page)
    const [x0, x1, xp] = geo.sliver ? [0.38, 0.78, 0.62] : [0.04, 0.34, 0.12];
    const amp = geo.sliver ? 6 : 10;
    for (let i = 0; i <= 60; i++) {
      const x = cx + cw * (x0 + (x1 - x0) * (i / 60));
      await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y + amp * Math.sin(i / 6) });
      await sleep(25);
    }
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx + cw * xp, y, button: 'left', clickCount: 1 });
    await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx + cw * xp, y, button: 'left', clickCount: 1 });
    await sleep(380);
    if (shots) {
      const r = await p.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: geo.scrollY + Math.max(0, geo.foot[1] - 40), width: W, height: Math.min(H, geo.foot[3] + 40), scale: 1 } });
      writeFileSync(join(out, 'ripples.png'), Buffer.from(r.data, 'base64'));
    }
    ripples = await measuring;
  }
  step('state and bench');
  const after = await p.ev(`(() => { const c = [...document.querySelectorAll('.kit-foot canvas[data-sea-canvas]')].find((c) => getComputedStyle(c).display !== 'none'); return c?.seaState?.() ?? null; })()`);
  const bench = await p.ev(`(() => { const c = [...document.querySelectorAll('.kit-foot canvas[data-sea-canvas]')].find((c) => getComputedStyle(c).display !== 'none'); return c?.seaBench?.(150) ?? null; })()`);
  console.log(JSON.stringify({ url, window: [W, H, DPR], top, calm, ripples, geo, after, bench, errors }));
} finally {
  await b.close();
}
