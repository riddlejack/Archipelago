// What a first visit downloads: each island from a cold browser (no HTTP cache), then Enter into its room and the
// room scrolled to its foot. For the deploy: which files of the build are ever fetched (the rest need not be
// uploaded) and how many bytes each phase costs (before the island is up; the island's first seconds; the room).
//
//   node tools/ship/fetched.mjs <base> <outDir> [island ...]
//
// <base> serves a static build (python3 -m http.server). Islands default to all six at their shipping addresses
// (SHIP below), on the islands page at ISLANDS_HREF (islands-href.mjs: /lab/islands/ on main, /photography/ at
// release). Writes <outDir>/<island>.json (every response: url, bytes, phase, ms from navigation) and prints one
// line per island. Headless at WIDTH x HEIGHT (default 2000 x 1200) and DPR (default 2), so photographs come at the
// sizes his window asks for. Bytes are what the server sent (the local server compresses nothing; a host would
// compress text: summary.mjs estimates that).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, sleep } from '../page-checks/cdp.mjs';
import { ISLANDS_HREF } from './islands-href.mjs';

const [base, out, ...asked] = process.argv.slice(2);
if (!base || !out) { console.error('usage: fetched.mjs <base> <outDir> [island ...]'); process.exit(2); }
export const SHIP = {
  abisko: 'cut=shore100',
  australia: '',
  'sand-to-sea': 'extent=cb&plants=kit',
  'high-places': '',
  'holy-cities': '',
  wyoming: '',
};
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);
const islands = asked.length ? asked : Object.keys(SHIP);
mkdirSync(out, { recursive: true });

for (const id of islands) {
  const b = await launch({ width: W, height: H, dpr: DPR, prefix: 'ship-fetched-' });
  const { page, browser } = b;
  const reqs = new Map();
  let phase = 'load';
  const t0 = Date.now();
  const errors = [];
  // every target (the room is a new document in the same tab; workers fetch too)
  const watch = (s) => s.on((d) => {
    const p = d.params;
    if (d.method === 'Network.requestWillBeSent') reqs.set(p.requestId, { url: p.request.url, phase, at: Date.now() - t0, bytes: 0 });
    else if (d.method === 'Network.responseReceived') { const r = reqs.get(p.requestId); if (r) { r.status = p.response.status; r.mime = p.response.mimeType; r.cache = p.response.fromDiskCache || p.response.fromServiceWorker; } }
    else if (d.method === 'Network.loadingFinished') { const r = reqs.get(p.requestId); if (r) { r.bytes = p.encodedDataLength; r.done = Date.now() - t0; } }
    else if (d.method === 'Network.loadingFailed') { const r = reqs.get(p.requestId); if (r) r.failed = p.errorText; }
    else if (d.method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description?.split('\n')[0] ?? p.exceptionDetails.text);
  });
  watch(page);
  await page.send('Network.enable', { maxTotalBufferSize: 0 });
  await page.send('Network.setCacheDisabled', { cacheDisabled: false });
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  const q = SHIP[id] ? `&${SHIP[id]}` : '';
  await page.send('Page.navigate', { url: `${base}${ISLANDS_HREF}?island=${id}${q}` });
  let upAt = null;
  for (let i = 0; i < 600; i++) {
    const s = await page.ev('window.__islandsPage && __islandsPage.state()');
    if (s && s.up && s.mounted && s.awake === id) { upAt = Date.now() - t0; break; }
    if (s && s.failed) break;
    await sleep(100);
  }
  phase = 'island';
  await sleep(8000);
  phase = 'enter';
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r', unmodifiedText: '\r' });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  // the room: a new document; wait for its URL (a room's, not the islands page's own at release), then for it to settle
  let roomAt = null;
  for (let i = 0; i < 300; i++) {
    const href = await page.ev('location.pathname');
    if (typeof href === 'string' && href.startsWith('/photography/') && href !== ISLANDS_HREF) { roomAt = Date.now() - t0; break; }
    await sleep(100);
  }
  phase = 'room';
  await sleep(4000);
  phase = 'room-scroll';
  // to the foot, a screen at a time, as a reader would (lazy photographs and clips come as they near the window)
  for (let i = 0; i < 400; i++) {
    // instant: a room's smooth scrolling would leave scrollY unchanged when it is read back
    const at = await page.ev('(() => { const y0 = scrollY; scrollTo({ top: y0 + innerHeight * 0.9, behavior: "instant" }); return [y0, scrollY, document.documentElement.scrollHeight - innerHeight]; })()');
    await sleep(350);
    if (!Array.isArray(at) || at[1] >= at[2] - 2 || at[0] === at[1]) break;
  }
  await sleep(3000);
  const list = [...reqs.values()].filter((r) => r.url.startsWith(base));
  const sum = (ph) => list.filter((r) => ph.includes(r.phase)).reduce((a, r) => a + (r.bytes || 0), 0);
  const rec = { id, url: `${ISLANDS_HREF}?island=${id}${q}`, upAt, roomAt, window: [W, H, DPR], errors, bytes: { load: sum(['load']), island: sum(['island']), room: sum(['enter', 'room']), roomScroll: sum(['room-scroll']) }, requests: list.map((r) => ({ ...r, url: r.url.slice(base.length) })) };
  writeFileSync(join(out, `${id}.json`), JSON.stringify(rec, null, 1));
  const mb = (n) => (n / 1e6).toFixed(1);
  console.log(`${id}: up ${upAt} ms; to up ${mb(rec.bytes.load)} MB, next 8 s ${mb(rec.bytes.island)} MB, room ${mb(rec.bytes.room)} MB + scrolled ${mb(rec.bytes.roomScroll)} MB; ${list.length} requests, ${list.filter((r) => r.failed || r.status >= 400).length} failed; errors ${errors.length}`);
  await b.close();
}
