// Frame sequences of the island's lab page for judging motion without a visible window: the camera's tilt
// through the range where the forest's trees fold into its canopy, and the arrival from the Enter control to the
// mist closing. Headless Chrome on the GPU; frames are saved small (1000 px wide) as JPEG, numbered, with the
// step's value in the name. Read them as a contact sheet, or difference neighbours (motion.py beside this file):
// a pop is one step whose difference stands far above the steps on either side of it.
//   node motion.mjs <page url?query> <out dir> <step> [<step> ...]
//   tilt:<az>,<from>,<to>,<n>[,<dist>]   n frames with the orbit's elevation going from..to degrees
//   arrive:<n>[,<from>,<to>]             n frames of the arrival, its progress going 0..1 (or from..to)
//   full:<name>                          also save the frame as it stands at device pixels (PNG tiles are the
//                                        other tool's job: this one is a 4000 px JPEG at quality 92)
// Use ?minute=63&hold&tier=0 so that nothing but the camera changes between frames.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { capture, launch, setViewport, sleep } from '../../../../../tools/page-checks/cdp.mjs';

const [url, out, ...steps] = process.argv.slice(2);
if (!url || !out || !steps.length) { console.error('usage: node motion.mjs <page url?query> <out dir> tilt:<az>,<from>,<to>,<n>[,<dist>] | arrive:<n>[,<from>,<to>] | full:<name>'); process.exit(1); }
mkdirSync(out, { recursive: true });
const W = 2000, H = 1200, DPR = 2;
const b = await launch({ width: W, height: H, dpr: DPR, prefix: 'hp-motion-' });
const page = b.page;
const ev = async (expression) => {
  const r = await Promise.race([
    page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
    sleep(60000).then(() => { throw new Error(`no answer in 60 s: ${expression.slice(0, 60)}`); }),
  ]);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
};
const frames = (n) => ev(`new Promise((res) => { let n = ${n}; const f = () => (--n <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
const down = () => ev('(() => { const c = __highPlaces.places.ctx.camera, g = c.getWorldDirection(c.position.clone()); return Math.round(Math.asin(-g.y) * 1800 / Math.PI) / 10; })()');
let shot = 0;
const save = async (name, full = false) => {
  const data = full ? await capture(page, { quality: 92 }) : await capture(page, { quality: 88, width: W, height: H, scale: 0.5, dpr: DPR });
  const file = join(out, `${full ? '' : String(++shot).padStart(3, '0') + '-'}${name}.jpg`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  return file;
};
try {
  await setViewport(page, W, H, DPR);
  await page.send('Page.navigate', { url });
  let state = '';
  for (let i = 0; i < 360 && !state; i++) {
    await sleep(250);
    state = await ev('window.__highPlacesError ? "error: " + window.__highPlacesError : (window.__highPlaces ? "ok" : "")').catch(() => '');
  }
  if (state !== 'ok') throw new Error(state || 'the page never mounted');
  await ev('window.__island.ready');
  await sleep(1500);
  for (const step of steps) {
    const k = step.indexOf(':'), kind = step.slice(0, k), arg = step.slice(k + 1);
    if (kind === 'tilt') {
      const [az, from, to, n, dist] = arg.split(',').map(Number);
      for (let i = 0; i < n; i++) {
        const el = from + ((to - from) * i) / Math.max(1, n - 1);
        await ev(`__island.setView({ az: ${az}, el: ${el}${Number.isFinite(dist) ? `, dist: ${dist}` : ''} })`);
        await frames(4);
        await sleep(60);
        console.log(await save(`tilt-${el.toFixed(1)}`), 'looking down', await down());
      }
    } else if (kind === 'arrive') {
      const [n, from = 0, to = 1] = arg.split(',').map(Number);
      for (let i = 0; i < n; i++) {
        const t = from + ((to - from) * i) / Math.max(1, n - 1);
        await ev(`__highPlaces.arriveAt(${t})`);
        await frames(4);
        await sleep(60);
        console.log(await save(`arrive-${t.toFixed(3)}`), 'looking down', await down());
      }
    } else if (kind === 'full') {
      console.log(await save(arg, true));
    } else console.error(`unknown step ${step}`);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await b.close();
}
