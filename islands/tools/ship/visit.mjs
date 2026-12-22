// A release walked as a visitor would (launch rehearsal, November 21, 2026): one headless Chrome for Testing, a
// password answered through Fetch.authRequired (never a header: workers' requests would lack it). Every page: its
// answer, its text, failed requests, exceptions, each <video> on it played muted, its share tags; each island to its
// first frame (window.__islandsPage.state(), as fetched.mjs waits); then every link found (same-origin with the
// password; a /lab/ link is a fault), every film seen with a Safari-shaped Range (206 expected), and each page's
// og:image fetched at its path on <base>. Lazy films (data-src, set on a click or hover) are not played here: use
// visit-media.mjs for every media file of the upload.
//
//   node tools/ship/visit.mjs <base> <pages.txt | upload-CUT.txt> <out.json> [--user U --pass P] [--islands-href /photography/]
// A cut's record (deploy.sh's $WORK/<kind>/upload-CUT.txt) gives its pages. Prints one line per page and island,
// then the bad links and films. A local copy of a deploy: `npx wrangler pages dev upload` in $WORK/<kind> with
// --binding PREVIEW_USER=... --binding PREVIEW_PASSWORD=... (a throwaway pair), as gate-check.mjs does.
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, sleep } from '../page-checks/cdp.mjs';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1]; };
const user = opt('--user'), pass = opt('--pass');
const ISL = opt('--islands-href') ?? '/photography/';
const [base, pagesFile, outFile] = argv;
const raw = readFileSync(pagesFile, 'utf8');
const pages = pagesFile.endsWith('-CUT.txt')
  ? raw.split('\npages:\n')[1].split('\n\n')[0].split('\n').map((s) => s.trim().split(' ')[0].replace(/index\.html$/, '')).filter(Boolean)
  : raw.split('\n').map((s) => s.trim()).filter(Boolean);
const authH = user ? { Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}` } : {};
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const SHIP = { abisko: 'cut=shore100', australia: '', 'sand-to-sea': 'extent=cb&plants=kit', 'high-places': '', 'holy-cities': '', wyoming: '' };

const b = await launch({ width: 1440, height: 900, dpr: 1, prefix: 'visit-' });
const { page } = b;
let reqs = new Map();
let errors = [];
page.on((d) => {
  const p = d.params;
  if (d.method === 'Fetch.authRequired') page.send('Fetch.continueWithAuth', { requestId: p.requestId, authChallengeResponse: user ? { response: 'ProvideCredentials', username: user, password: pass } : { response: 'CancelAuth' } });
  else if (d.method === 'Fetch.requestPaused') page.send('Fetch.continueRequest', { requestId: p.requestId });
  else if (d.method === 'Network.requestWillBeSent') reqs.set(p.requestId, { url: p.request.url, type: p.type });
  else if (d.method === 'Network.responseReceived') { const r = reqs.get(p.requestId); if (r) r.status = p.response.status; }
  else if (d.method === 'Network.loadingFailed') { const r = reqs.get(p.requestId); if (r) r.failed = p.errorText; }
  else if (d.method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description?.split('\n')[0] ?? p.exceptionDetails.text);
});
await page.send('Fetch.enable', { handleAuthRequests: true, patterns: [{ urlPattern: '*' }] });
await page.send('Network.enable', { maxTotalBufferSize: 0 });
await page.send('Runtime.enable');
await page.send('Page.enable');
const go = async (url) => {
  reqs = new Map(); errors = [];
  await page.send('Page.navigate', { url });
  for (let i = 0; i < 300; i++) { if ((await page.ev('document.readyState')) === 'complete') break; await sleep(100); }
};

const out = { base, pages: [], islands: [], links: {}, films: {}, share: [] };
const links = new Map(); // url -> first page found on
const films = new Map(); // url -> page
const blobs = new Set(); // films the page made from bytes it fetched (no address to range)
for (const path of pages) {
  await go(base + path);
  await sleep(1500);
  // a reader's scroll to the foot (lazy media come as they near the window)
  for (let i = 0; i < 60; i++) {
    const at = await page.ev('(() => { const y0 = scrollY; scrollTo({ top: y0 + innerHeight * 0.9, behavior: "instant" }); return [y0, scrollY, document.documentElement.scrollHeight - innerHeight]; })()');
    await sleep(250);
    if (!Array.isArray(at) || at[1] >= at[2] - 2 || at[0] === at[1]) break;
  }
  await sleep(800);
  const info = await page.ev(`(() => {
    const m = (s) => document.querySelector(s)?.getAttribute('content') ?? null;
    return {
      href: location.href, title: document.title, text: document.body?.innerText.trim().length ?? 0,
      vis: [...document.body.querySelectorAll('img,canvas,video,svg')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20; }).length,
      links: [...document.querySelectorAll('a[href]')].map((a) => a.href),
      videos: [...document.querySelectorAll('video')].map((v) => ({ src: v.currentSrc || v.src || v.querySelector('source')?.src || null, sources: [...v.querySelectorAll('source')].map((s) => s.src), autoplay: v.autoplay })),
      og: { image: m('meta[property="og:image"]'), description: m('meta[property="og:description"]'), title: m('meta[property="og:title"]'), twImage: m('meta[name="twitter:image"]'), card: m('meta[name="twitter:card"]'), description2: m('meta[name="description"]'), canonical: document.querySelector('link[rel=canonical]')?.href ?? null },
    };
  })()`);
  const doc = [...reqs.values()].find((r) => r.type === 'Document');
  const bad = [...reqs.values()].filter((r) => (r.status ?? 0) >= 400 || (r.failed && r.failed !== 'net::ERR_ABORTED')).map((r) => `${r.status ?? r.failed} ${r.url.replace(base, '')}`);
  // every video on the page: play it muted, does its clock move?
  const play = await page.ev(`(async () => {
    const vs = [...document.querySelectorAll('video')];
    const res = [];
    for (const v of vs) {
      const src = v.currentSrc || v.src || v.querySelector('source')?.src;
      v.muted = true; v.scrollIntoView({ block: 'center' });
      if (!v.currentSrc && v.dataset) { /* lazy: give it a moment */ await new Promise((r) => setTimeout(r, 600)); }
      const t0 = v.currentTime; let err = null;
      try { await Promise.race([v.play(), new Promise((_, j) => setTimeout(() => j(new Error('play() timed out')), 12000))]); } catch (e) { err = e.message; }
      const s = performance.now();
      while (performance.now() - s < 8000 && v.currentTime - t0 < 0.3) await new Promise((r) => setTimeout(r, 100));
      res.push({ src: v.currentSrc || src, moved: +(v.currentTime - t0).toFixed(2), readyState: v.readyState, error: err || (v.error ? 'media error ' + v.error.code : null) });
    }
    return res;
  })()`);
  out.pages.push({ path, status: doc?.status ?? null, title: info?.title, text: info?.text, visible: info?.vis, bad, errors: [...new Set(errors)].slice(0, 5), videos: play, og: info?.og });
  for (const l of info?.links ?? []) { const u = l.split('#')[0]; if (!links.has(u)) links.set(u, path); }
  // a blob: film is bytes the page fetched itself (Wyoming's): there is no address to ask a range of, so it is counted
  // apart; the fetch behind it is among the page's requests
  const film = (s) => { if (!s) return; if (s.startsWith('blob:')) { blobs.add(s); return; } if (!films.has(s)) films.set(s, path); };
  for (const v of play ?? []) film(v.src);
  for (const v of info?.videos ?? []) for (const s of [v.src, ...v.sources]) film(s);
  console.log(`${path}: ${doc?.status} text ${info?.text} visible ${info?.vis} bad ${bad.length} errors ${errors.length} videos ${(play ?? []).map((v) => v.moved).join(',')}`);
}

// each island to its first frame
for (const [id, q] of Object.entries(SHIP)) {
  await go(`${base}${ISL}?island=${id}${q ? '&' + q : ''}`);
  const t0 = Date.now(); let up = null, st = null;
  for (let i = 0; i < 900; i++) {
    st = await page.ev('window.__islandsPage && __islandsPage.state()');
    if (st && st.up && st.mounted && st.awake === id) { up = Date.now() - t0; break; }
    if (st && st.failed) break;
    await sleep(100);
  }
  const bad = [...reqs.values()].filter((r) => (r.status ?? 0) >= 400 || (r.failed && r.failed !== 'net::ERR_ABORTED')).map((r) => `${r.status ?? r.failed} ${r.url.replace(base, '')}`);
  out.islands.push({ id, upMs: up, state: st, bad, errors: [...new Set(errors)].slice(0, 5) });
  console.log(`island ${id}: up ${up} ms; bad ${bad.length}; errors ${errors.length}`);
}
await b.close();

// links: every one found, same-origin with the credential, others plainly
const origin = new URL(base).origin;
for (const [u, from] of links) {
  const same = u.startsWith(origin);
  let status = null, final = null;
  try {
    const r = await fetch(u, { headers: same ? authH : { 'User-Agent': 'Mozilla/5.0 (link check)' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    status = r.status; final = r.url; await r.body?.cancel();
  } catch (e) { status = e.name; }
  out.links[u] = { from, status, final: final !== u ? final : undefined, lab: same && new URL(u).pathname.startsWith('/lab/') };
}
// films: Safari-shaped range requests
for (const [u, from] of films) {
  const res = {};
  for (const r of ['bytes=0-1', 'bytes=0-']) {
    try {
      const a = await fetch(u, { headers: { ...(u.startsWith(origin) ? authH : {}), Range: r, 'User-Agent': SAFARI, 'Accept-Encoding': 'identity', 'X-Playback-Session-Id': 'C0FFEE' }, signal: AbortSignal.timeout(30000) });
      res[r] = `${a.status} ${a.headers.get('content-range') ?? ''} ${a.headers.get('accept-ranges') ?? ''}`.trim();
      await a.body?.cancel();
    } catch (e) { res[r] = e.name; }
  }
  out.films[u] = { from, ...res };
}
// share images: the og:image of every page, at its own address and at the base's
for (const p of out.pages) {
  const img = p.og?.image;
  if (!img) continue;
  const local = base + new URL(img, base).pathname;
  let st = null, type = null;
  try { const r = await fetch(local, { headers: authH, signal: AbortSignal.timeout(15000) }); st = r.status; type = r.headers.get('content-type'); await r.body?.cancel(); } catch (e) { st = e.name; }
  out.share.push({ path: p.path, image: img, onBase: `${st} ${type}`, description: p.og.description, twitter: p.og.twImage, card: p.og.card });
}
writeFileSync(outFile, JSON.stringify(out, null, 1));
const badLinks = Object.entries(out.links).filter(([, v]) => v.lab || typeof v.status !== 'number' || v.status >= 400);
console.log(`links ${Object.keys(out.links).length}, bad ${badLinks.length}`);
for (const [u, v] of badLinks) console.log(`  ${v.status}${v.lab ? ' LAB' : ''} ${u} (on ${v.from})`);
const badFilms = Object.entries(out.films).filter(([, v]) => !/^206 /.test(v['bytes=0-1']));
console.log(`films ${Object.keys(out.films).length}, not 206 ${badFilms.length}${blobs.size ? `; ${blobs.size} blob: films (fetched by the page) not ranged` : ''}`);
for (const [u, v] of badFilms) console.log(`  ${u}: ${JSON.stringify(v)}`);
