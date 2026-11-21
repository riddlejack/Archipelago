// Every film and sound of an upload (launch rehearsal, November 21, 2026): a Safari-shaped Range (bytes=0-1, 206 with
// two bytes expected), then each played muted in one headless Chrome for Testing (its clock past 0.2 s), the password
// answered through Fetch.authRequired. The list: paths, one a line, e.g.
//   (cd $WORK/preview/upload && find . -type f \( -name '*.mp4' -o -name '*.webm' -o -name '*.m4a' \) | cut -c2-) > list.txt
//
//   node tools/ship/visit-media.mjs <base> <list.txt> <out.json> [--user U --pass P]
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, sleep } from '../page-checks/cdp.mjs';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1]; };
const user = opt('--user'), pass = opt('--pass');
const [base, listFile, outFile] = argv;
const list = readFileSync(listFile, 'utf8').split('\n').filter(Boolean);
const authH = user ? { Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}` } : {};
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const out = {};
for (const p of list) {
  const u = base + p.split('/').map(encodeURIComponent).join('/');
  const r = await fetch(u, { headers: { ...authH, Range: 'bytes=0-1', 'User-Agent': SAFARI, 'Accept-Encoding': 'identity' } });
  const body = Buffer.from(await r.arrayBuffer());
  out[p] = { range: `${r.status} ${r.headers.get('content-range') ?? ''}`, two: body.length === 2 };
}
const b = await launch({ width: 800, height: 600, dpr: 1, prefix: 'media-' });
const { page } = b;
page.on((d) => {
  if (d.method === 'Fetch.authRequired') page.send('Fetch.continueWithAuth', { requestId: d.params.requestId, authChallengeResponse: { response: 'ProvideCredentials', username: user, password: pass } });
  else if (d.method === 'Fetch.requestPaused') page.send('Fetch.continueRequest', { requestId: d.params.requestId });
});
await page.send('Fetch.enable', { handleAuthRequests: true, patterns: [{ urlPattern: '*' }] });
await page.send('Page.enable');
await page.send('Page.navigate', { url: `${base}/404.html` });
await sleep(2000);
for (const p of list) {
  const r = await page.ev(`(async () => {
    const isAudio = ${JSON.stringify(p)}.endsWith('.m4a');
    const v = document.createElement(isAudio ? 'audio' : 'video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    if (!v.canPlayType(${JSON.stringify(p.endsWith('.webm') ? 'video/webm' : p.endsWith('.m4a') ? 'audio/mp4' : 'video/mp4')})) return { skip: 'type not playable here' };
    v.src = ${JSON.stringify(p)};
    document.body.append(v);
    let err = null;
    try { await Promise.race([v.play(), new Promise((_, j) => setTimeout(() => j(new Error('play() timed out')), 15000))]); } catch (e) { err = e.message; }
    const s = performance.now();
    while (performance.now() - s < 6000 && v.currentTime < 0.2 && !v.ended) await new Promise((r) => setTimeout(r, 100));
    const res = { t: +v.currentTime.toFixed(2), dur: +(v.duration || 0).toFixed(1), err: err || (v.error ? 'media error ' + v.error.code : null) };
    v.pause(); v.removeAttribute('src'); v.load(); v.remove();
    return res;
  })()`);
  out[p].play = r;
}
await b.close();
writeFileSync(outFile, JSON.stringify(out, null, 1));
const bad = Object.entries(out).filter(([, v]) => !/^206 bytes 0-1\//.test(v.range) || !v.two || (!v.play?.skip && (v.play?.err || !(v.play?.t >= 0.2 || v.play?.dur < 0.3))));
console.log(`${list.length} files; ranges 206: ${Object.values(out).filter((v) => /^206/.test(v.range)).length}; played: ${Object.values(out).filter((v) => v.play?.t >= 0.2).length}; skipped: ${Object.values(out).filter((v) => v.play?.skip).length}; problems: ${bad.length}`);
for (const [p, v] of bad) console.log(`  ${p}: ${JSON.stringify(v)}`);
