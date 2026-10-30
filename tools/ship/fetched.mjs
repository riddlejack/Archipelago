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
// MEDIA_BASE and MEDIA_DIR (deploy.sh): the media host's address in the build and the folder of the files it will
// serve (lib/media.ts); its requests are answered from that folder here as the bucket answers them (the file, its
// type, the CORS header), so the visits check what ships before anything goes up, and are recorded as media:<path>.
// Answered so, a file skips the HTTP cache: the Enter prefetch of a film is fetched again by the room in the records,
// where a real host's answer is reused (crossorigin prefetch then CORS fetch, checked against two servers October 30).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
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
const MEDIA_DIR = process.env.MEDIA_DIR ?? '';
const MEDIA = process.env.MEDIA_BASE ? (process.env.MEDIA_BASE.startsWith('/') ? base + process.env.MEDIA_BASE : process.env.MEDIA_BASE).replace(/\/$/, '') : '';
const TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
/** a media host request answered from MEDIA_DIR: the file whole (the films are fetched whole), or 404 */
const answerMedia = (s, p) => {
  const file = join(MEDIA_DIR, decodeURIComponent(p.request.url.slice(MEDIA.length).split('?')[0]));
  const origin = Object.entries(p.request.headers).find(([k]) => k.toLowerCase() === 'origin')?.[1];
  const headers = [{ name: 'Access-Control-Allow-Origin', value: origin ?? '*' }, { name: 'Vary', value: 'Origin' }];
  if (!existsSync(file)) return s.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 404, responseHeaders: headers, body: '' });
  const body = readFileSync(file);
  // the object's own headers as media-up.sh puts them: its type and an hour's cache
  headers.push({ name: 'Content-Type', value: TYPES[extname(file)] ?? 'application/octet-stream' }, { name: 'Content-Length', value: String(body.length) },
    { name: 'Cache-Control', value: 'public, max-age=3600' }, { name: 'Last-Modified', value: statSync(file).mtime.toUTCString() });
  return s.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: headers, body: body.toString('base64') });
};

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
    else if (d.method === 'Fetch.requestPaused') answerMedia(s, p).catch((e) => errors.push(`media host answer: ${e.message}`));
  });
  watch(page);
  if (MEDIA && MEDIA_DIR) await page.send('Fetch.enable', { patterns: [{ urlPattern: `${MEDIA}/*`, requestStage: 'Request' }] });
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
  const own = (u) => (MEDIA && u.startsWith(`${MEDIA}/`) ? `media:${u.slice(MEDIA.length)}` : u.startsWith(base) ? u.slice(base.length) : null);
  const list = [...reqs.values()].filter((r) => own(r.url) !== null);
  const sum = (ph) => list.filter((r) => ph.includes(r.phase)).reduce((a, r) => a + (r.bytes || 0), 0);
  const rec = { id, url: `${ISLANDS_HREF}?island=${id}${q}`, upAt, roomAt, window: [W, H, DPR], errors, bytes: { load: sum(['load']), island: sum(['island']), room: sum(['enter', 'room']), roomScroll: sum(['room-scroll']) }, requests: list.map((r) => ({ ...r, url: own(r.url) })) };
  writeFileSync(join(out, `${id}.json`), JSON.stringify(rec, null, 1));
  const mb = (n) => (n / 1e6).toFixed(1);
  console.log(`${id}: up ${upAt} ms; to up ${mb(rec.bytes.load)} MB, next 8 s ${mb(rec.bytes.island)} MB, room ${mb(rec.bytes.room)} MB + scrolled ${mb(rec.bytes.roomScroll)} MB; ${list.length} requests, ${list.filter((r) => r.failed || r.status >= 400).length} failed; errors ${errors.length}`);
  await b.close();
}
