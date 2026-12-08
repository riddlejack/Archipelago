// pending.mjs (November 5, speed): what an island still has to draw after it is up, under its intro film. Polls the
// intro's phase and the island's pending detail (IslandHandle.pending: detail asked for and not yet drawn) every 50 ms
// from the arrival, and prints when each changes. Headless, at his window.
//   node tools/page-checks/pending.mjs <island> [--base http://127.0.0.1:4896] [--query '&...'] [--secs 14]
import { launch, sleep } from './cdp.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const id = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const base = opt('base', 'http://127.0.0.1:4896').replace(/\/$/, '');
const { page, close } = await launch({ width: 2000, height: 1200, dpr: 2, prefix: 'pending-' });
try {
  await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 1200, deviceScaleFactor: 2, mobile: false });
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  const t0 = Date.now();
  await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${id}&intro=film${opt('query', '')}` });
  let last = '';
  for (let i = 0; i < Number(opt('secs', 14)) * 20; i++) {
    await sleep(50);
    const s = await page.ev(`(() => { const s = window.__intro && __intro.state(); const h = window.__island && __island.handle; let p = null; try { p = h ? h.pending() : null; } catch (e) { p = 'err'; } return [s ? s.phase : '-', p, s && s.time]; })()`);
    const line = `${s?.[0]} pending ${s?.[1]}`;
    if (line !== last) { console.log(`${((Date.now() - t0) / 1000).toFixed(2)} s: ${line} (film at ${s?.[2]})`); last = line; }
    if (s?.[0] === 'live') break;
  }
  // the files that came in while the film played (from 0.3 s before its start), with when they were asked for
  const files = await page.ev(`(() => { const s = __intro.state(); const t0 = performance.timeOrigin; const at = s.playedMs; const nav = performance.getEntriesByType('navigation')[0]; const a0 = performance.now() - (performance.now() - 0); return performance.getEntriesByType('resource').filter((e) => e.responseEnd > at - 300).map((e) => [Math.round(e.startTime - at), Math.round(e.responseEnd - at), Math.round(e.transferSize / 1024), e.initiatorType, e.name.replace(/^.*\\/(_islands|_astro)\\//, '$1/').replace(/\\?.*$/, '')]); })()`);
  console.log('files done while the film played (ms from its start: asked, done; KB; by; file):');
  for (const f of files ?? []) console.log(`   ${f.join('  ')}`);
} finally {
  await close();
}
