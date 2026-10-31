// Headless frames of the island at Jack's window (2000x1200 CSS px at 2x), through Chrome's GPU.
//   node frames.mjs <base url> <out dir> <shot> [<shot> ...]
// A shot is name:query[:js], e.g.  home:cut=town&view=home&minute=63&hold
// The optional js runs against window.__island before the frame (for a camera the page has no name for).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { capture, launch, setViewport, sleep } from '../../../../../tools/page-checks/cdp.mjs';

const [base, out, ...shots] = process.argv.slice(2);
if (!base || !out || !shots.length) { console.error('usage: node frames.mjs <base url> <out dir> <name:query[:js]> ...'); process.exit(1); }
mkdirSync(out, { recursive: true });
const W = Number(process.env.W ?? 2000), H = Number(process.env.H ?? 1200), DPR = Number(process.env.DPR ?? 2);
const b = await launch({ width: W, height: H, dpr: DPR, prefix: 'hp-island-' });
const page = b.page ?? b;
const LIMIT = Number(process.env.LIMIT ?? 90000);
const ev = async (expression) => {
  // a page that never answers (a lost GPU device, a frame that never completes) must not hang the night
  const r = await Promise.race([
    page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
    sleep(LIMIT).then(() => { throw new Error(`no answer in ${LIMIT / 1000} s: ${expression.slice(0, 60)}`); }),
  ]);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
};
try {
  await setViewport(page, W, H, DPR);
  for (const shot of shots) {
    const [name, query, ...js] = shot.split(':');
    const t0 = Date.now();
    await page.send('Page.navigate', { url: `${base}/?${query}` });
    let state;
    for (let i = 0; i < 240; i++) {
      await sleep(250);
      state = await ev('window.__island ? JSON.stringify({ ready: window.__island.ready, error: window.__island.error, backend: window.__island.backend }) : ""').catch(() => '');
      if (state) break;
    }
    if (!state) { console.log(`${name}: the page never mounted`); continue; }
    const s = JSON.parse(state);
    if (!s.ready) { console.log(`${name}: ${s.error}`); continue; }
    try {
      if (js.length) await ev(`(async () => { const I = window.__island; ${js.join(':')} })()`);
      await ev('window.__island.freeze()');
      await sleep(400);
      await ev('window.__island.freeze()');
      const data = await capture(page, { quality: 92 });
      writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
      console.log(`${name}: ${s.backend}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) {
      console.log(`${name}: ${e.message}`);
    }
  }
} finally {
  await (b.close?.() ?? b.kill?.());
}
