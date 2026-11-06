// The Wyoming eagle's landing on his photograph's bird at Enter's cut (site/src/islands/wyoming/eagle.ts, THE CUT).
// For each start (the eagle's loop time when Enter is pressed), sets the eagle's clock there, plays the lab's descent
// (__island.descend(): flies, holds, ascends), and reads the eagle's loop time on the descent's last frame against the
// loop's `cut.t`, how its clock was set, and how big it was in the view when it was. Headless, one Chrome.
//
//   node tools/page-checks/eagle-cut.mjs <lab url> [starts, comma-separated seconds of its loop; default 12 spread]
//   node tools/page-checks/eagle-cut.mjs 'http://127.0.0.1:4398/lab/island-wyoming/'
//
// Prints one line a start and a summary; exit 1 if any landing is off by more than 0.05 s of its loop (0.6 m), or if its
// clock was set while it was seen before the descent's last frame (a visible jump).
import { readFileSync } from 'node:fs';
import { launch, setViewport, sleep } from './cdp.mjs';

// the loop's length from the bake (pipeline/wyoming_eagle.py writes it; 152.6 s before November 6, 171.2 s since)
const loop = JSON.parse(readFileSync(new URL('../../site/src/islands/wyoming/data/eagle.json', import.meta.url), 'utf8')).loop_s;

const [url, list] = process.argv.slice(2);
if (!url) { console.error('usage: node tools/page-checks/eagle-cut.mjs <lab url> [starts]'); process.exit(2); }
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);
const { page, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'eagle-cut-' });
let bad = 0;
try {
  await setViewport(page, W, H, DPR);
  await page.send('Page.enable');
  await page.send('Page.navigate', { url });
  for (let i = 0; i < 240; i++) {
    const ok = await page.ev('!!(window.__eagle && window.__island && window.__eagle.where())');
    if (ok === true) break;
    await sleep(500);
  }
  // (the first descent of a page not yet ready is ignored: wait for the island as the other checks do)
  await page.ev('__island.ready');
  await sleep(2500);
  const L = await page.ev('(async () => { const r = await fetch("/_islands/wyoming/eagle.bin", { method: "HEAD" }); return r.ok; })()');
  if (L !== true) console.log('warning: eagle.bin HEAD not ok');
  const starts = list ? list.split(',').map(Number) : Array.from({ length: 12 }, (_, k) => Math.round(((k + 0.5) * loop) / 12 * 10) / 10);
  for (const s of starts) {
    await page.ev(`__eagle.phase(${s})`);
    await sleep(200);
    const before = await page.ev('JSON.stringify(__eagle.stats())');
    page.ev('__island.descend()');
    let st = null;
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      st = JSON.parse(await page.ev('JSON.stringify(__eagle.stats())'));
      if (st.atCut !== null) break;
    }
    const b = JSON.parse(before);
    const off = st.atCut === null ? null : ((((st.atCut - st.cutT) % loop) + loop + loop / 2) % loop) - loop / 2;
    // and no jump while it is seen before the descent's last frame (its clock set while seen only at p 1)
    const early = st.seenSetP !== null && st.seenSetP !== undefined && st.seenSetP < 1;
    const okc = off !== null && Math.abs(off) <= 0.05 && !early;
    if (!okc) bad++;
    console.log(`start ${s.toFixed(1)} s (seen at Enter: ${b.px} px): on the last frame ${st.atCut} vs ${st.cutT} (${off === null ? 'never' : off.toFixed(3) + ' s'})${early ? `, JUMPED while seen at p ${st.seenSetP}` : ''} ${okc ? 'ok' : 'OFF'}; ${st.cut}`);
    // let the lab's hold and ascent finish
    for (let i = 0; i < 60; i++) { await sleep(250); if ((await page.ev('JSON.stringify(__eagle.stats().atCut)')) === 'null') break; }
    await sleep(1500);
  }
} finally {
  await close();
}
console.log(bad ? `${bad} landing(s) off` : 'every landing on the cut');
process.exit(bad ? 1 : 0);
