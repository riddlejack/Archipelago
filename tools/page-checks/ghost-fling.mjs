// The ghost pointer flung past (November 6, 2026; Jack, November 5: flung past Abisko's aurora, the ghost's pointer
// stayed "in the bottom 10th of your screen ... hovering over the mailbox"). For each ghost spot: a fresh headless
// Chrome (cdp.mjs) at 2000x1200 at 2 steps down its room by real scroll gestures, resting after each, until the ghost
// starts (only that spot armed: ?ghost=<name>); then the page is flung FLING px at SPEED px/s and every frame is
// recorded in the page: the scroll, the pointer as drawn, window.__ghost.now() (the gesture's own point and how far its
// frame has moved) and the artifact's box.
//
//   BASE=http://127.0.0.1:4953 node tools/page-checks/ghost-fling.mjs [--out <dir>] [--only aurora,ice]
//
// A spot passes when, over the frames it ran, its frame moved as its artifact did (within 1 px; the artifact is the
// selector's box below, or the page itself, which moves by minus the scroll; the candle's is the nave's floor seen
// through the arch, which has no box: only its drawing is checked), the pointer was drawn at the gesture's point plus
// that move, and, if its target left the window, it ended ('left'). Frames before, during and after go to --out.
import { launch, setViewport, gesture, sleep } from './cdp.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i < 0 ? null : argv.splice(i, 2)[1]; };
const out = opt('--out') ?? join(tmpdir(), 'ghost-fling');
const only = opt('--only')?.split(',');
const BASE = process.env.BASE ?? 'http://127.0.0.1:4397';
const W = 2000, H = 1200;
const FLING = 1.4 * H, SPEED = 9000;
const SPOTS = {
  aurora: ['/photography/abisko/', '[data-scrub-track]'],
  ice: ['/photography/abisko/', null],
  lake: ['/photography/elevation/', null],
  thumper: ['/photography/arrakis/', '[data-sts-dunes-stage] canvas'],
  palms: ['/photography/holy-cities/', null],
  candle: ['/photography/holy-cities/', 'none'],
  gull: ['/photography/australia/', '.au-slot--gull canvas'],
  caterpillar: ['/photography/wyoming/', '[data-slot="caterpillar"] canvas'],
};
mkdirSync(out, { recursive: true });
let failed = 0;
for (const [spot, [path, sel]] of Object.entries(SPOTS)) {
  if (only && !only.includes(spot)) continue;
  const { page, close } = await launch({ width: W, height: H, dpr: 2, prefix: 'ghostfling-' });
  const shot = async (n) => writeFileSync(join(out, `${spot}-${n}.jpg`), Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 55 })).data, 'base64'));
  try {
    await page.send('Page.enable');
    await setViewport(page, W, H, 2);
    await page.send('Page.navigate', { url: `${BASE}${path}?ghost=${spot}` });
    await sleep(4000);
    const running = () => page.ev('!!window.__ghost?.running()');
    const doc = await page.ev('document.documentElement.scrollHeight');
    let on = false;
    for (let i = 0; i < 200 && !on && (await page.ev('scrollY')) + H < doc; i++) {
      await gesture(page, 0.35 * H, { x: W / 2, y: H / 2, speed: 1600 });
      for (let k = 0; k < 16 && !on; k++) { await sleep(100); on = await running(); }
    }
    if (!on) { console.log(`FAIL ${spot}: the ghost never started`); failed++; continue; }
    await sleep(350);
    await shot('a-before');
    await page.ev(`(() => { window.__gf = []; const t0 = performance.now(); const sel = ${JSON.stringify(sel)};
      const f = () => { const c = document.querySelector('[data-ghost]'); const r = c && c.getBoundingClientRect();
        const a = sel && sel !== 'none' ? document.querySelector(sel)?.getBoundingClientRect() : null;
        window.__gf.push({ y: scrollY, c: r ? { x: r.left, y: r.top, o: +getComputedStyle(c).opacity } : null, a: a ? { t: a.top } : null, g: window.__ghost.now() });
        if (performance.now() - t0 < 2400) requestAnimationFrame(f); };
      requestAnimationFrame(f); return 1; })()`);
    const g = gesture(page, FLING, { x: W / 2, y: H / 2, speed: SPEED });
    await sleep(140);
    await shot('b-during');
    await g;
    await sleep(2400);
    await shot('c-after');
    const fr = (await page.ev('window.__gf')).filter((s) => s.g);
    const log = await page.ev('window.__ghost.log');
    const how = log.length ? log[log.length - 1].how : 'running';
    if (!fr.length) { console.log(`FAIL ${spot}: no frame recorded while it ran`); failed++; continue; }
    const s0 = fr[0];
    let attach = 0, draw = 0;
    for (const s of fr) {
      const dd = s.g.d.y - s0.g.d.y;
      if (sel !== 'none') attach = Math.max(attach, Math.abs(dd - (s.a && s0.a ? s.a.t - s0.a.t : -(s.y - s0.y))));
      if (s.c && s.c.o > 0) draw = Math.max(draw, Math.abs(s.c.y - (s.g.q.y + s.g.d.y)), Math.abs(s.c.x - (s.g.q.x + s.g.d.x)));
    }
    const ok = attach <= 1 && draw <= 1 && (how === 'left' || how === 'done' || how === 'running');
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${spot}: ${fr.length} frames over ${Math.round(fr[fr.length - 1].y - s0.y)} px of scroll, its frame moved ${fr[fr.length - 1].g.d.y.toFixed(1)} px; apart from its artifact ${sel === 'none' ? '(no box)' : attach.toFixed(1) + ' px'}, drawn ${draw.toFixed(1)} px off; ended ${how}`);
  } finally {
    await close();
  }
}
process.exit(failed ? 1 : 0);
