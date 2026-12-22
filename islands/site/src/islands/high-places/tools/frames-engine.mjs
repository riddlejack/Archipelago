// Headless frames of the island's lab page on the engine, at Jack's window (2000x1200 CSS px at 2x), through
// Chrome's GPU.   node frames-engine.mjs <page url> <out dir> <name:query> [<name:query> ...]
// A shot is name:query[:js]; the js runs with H = window.__highPlaces before the frame.
// e.g.  home:minute=63&hold   vantage:view=vantage&minute=63&hold   'arrive:minute=63&hold:H.arriveAt(0.8)'
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { capture, launch, setViewport, sleep } from '../../../../../tools/page-checks/cdp.mjs';

const [base, out, ...shots] = process.argv.slice(2);
if (!base || !out || !shots.length) { console.error('usage: node frames-engine.mjs <page url> <out dir> <name:query> ...'); process.exit(1); }
mkdirSync(out, { recursive: true });
const W = Number(process.env.W ?? 2000), H = Number(process.env.H ?? 1200), DPR = Number(process.env.DPR ?? 2);
const LIMIT = Number(process.env.LIMIT ?? 90000);
const b = await launch({ width: W, height: H, dpr: DPR, prefix: 'hp-island-' });
const page = b.page;
const ev = async (expression) => {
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
    const [name, query = '', ...js] = shot.split(':');
    const t0 = Date.now();
    try {
      await page.send('Page.navigate', { url: `${base}?${query}` });
      let state = '';
      for (let i = 0; i < 360 && !state; i++) {
        await sleep(250);
        state = await ev('window.__highPlacesError ? "error: " + window.__highPlacesError : (window.__highPlaces ? "ok" : "")').catch(() => '');
      }
      if (state !== 'ok') { console.log(`${name}: ${state || 'the page never mounted'}`); continue; }
      await ev('window.__island.ready');
      await sleep(1200); // textures and the first frames
      if (js.length) { await ev(`(async () => { const H = window.__highPlaces; ${js.join(':')} })()`); await sleep(500); }
      await ev('window.__island.pause()');
      await sleep(300);
      const info = await ev('JSON.stringify(window.__island.info())');
      const data = await capture(page, { quality: 92 });
      writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
      const i = JSON.parse(info);
      console.log(`${name}: ${i.backend}, tier ${i.tier}, ${i.triangles} triangles, ${i.drawCalls} calls, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) {
      console.log(`${name}: ${e.message}`);
    }
  }
} finally {
  await b.close();
}
