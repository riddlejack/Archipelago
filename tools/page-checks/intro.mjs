// The islands page's intro flight, checked (flight28, October 28, 2026; site/src/islands/page/intro.ts, `?intro=film`).
// Headless only, at device pixels; built on cdp.mjs, like enter.mjs.
//
//   node tools/page-checks/intro.mjs <island> <outDir> [--base http://127.0.0.1:4890] [--net <Mb/s>] [--hold 1500]
//        [--query '&...'] [--skip <ms>]
//
// It opens the islands page at the island with ?intro=film&introhold=<hold> (the film's last frame held that long
// before the hand-over), optionally on a throttled link (--net 50: 50 Mb/s down, 20 ms), and follows the intro every
// 50 ms: when the first frame was up, when the film began to play, when the live island was up (mounted, unseen under
// the film), when the film ended, when the page handed over; the film's frames presented and dropped
// (getVideoPlaybackQuality). During the hold it photographs the window (the film's last frame as the browser shows it),
// and after the fade the live island (paused the moment it hands over, so the fade shows the frame it handed over in), and prints
// the jump between them: the mean absolute difference per channel at 64 x 38 (as enter.mjs's pop) and at 1000 px wide,
// the share of pixels over 8 levels there (between the words and the key caps), and each third of the picture's mean (the sky, the middle, the foot).
// Saves held.jpg, live.jpg, diff.jpg (the difference x4) and intro.json. --skip <ms>: a key pressed that long after the
// load instead (the skip), the window photographed 600 ms later.
// Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2: his window).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sharp = createRequire(join(ROOT, 'site', 'package.json'))('sharp');
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const [id, out] = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!id || !out) { console.error('intro.mjs <island> <outDir>'); process.exit(2); }
const base = opt('base', 'http://127.0.0.1:4890').replace(/\/$/, '');
const W = Number(process.env.WIDTH ?? 2000), H = Number(process.env.HEIGHT ?? 1200), DPR = Number(process.env.DPR ?? 2);
const hold = Number(opt('hold', 1500));
const skipAt = opt('skip') ? Number(opt('skip')) : null;
mkdirSync(out, { recursive: true });

const { page, close } = await launch({ width: W, height: H, dpr: DPR, prefix: 'intro-check-' });
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
  else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240));
});
const shot = async (file) => {
  const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
  writeFileSync(join(out, file), Buffer.from(r.data, 'base64'));
  return join(out, file);
};
try {
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (opt('net')) {
    const mbps = Number(opt('net'));
    await page.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: (mbps * 1e6) / 8, uploadThroughput: (mbps * 1e6) / 8 });
  }
  const url = `${base}/lab/islands/?island=${id}&intro=film&introhold=${skipAt === null ? hold : 0}${opt('query', '')}`;
  const t0 = Date.now();
  await page.send('Page.navigate', { url });
  const seen = {};
  const at = (k) => { if (seen[k] === undefined) seen[k] = Date.now() - t0; };
  let s = null, p = null, heldFile = null, skipped = false;
  for (let i = 0; i < 2400; i++) {
    await sleep(50);
    [s, p] = await Promise.all([page.ev('window.__intro ? __intro.state() : null'), page.ev('window.__islandsPage ? __islandsPage.state() : null')]);
    if (s?.phase) at(`phase ${s.phase}`);
    if (s?.playedMs != null) at('film playing');
    if (s?.up) at('island mounted');
    if (s?.ended) at('film ended');
    if (p?.up) at('page up');
    if (skipAt !== null && !skipped && Date.now() - t0 >= skipAt) {
      skipped = true;
      at('key pressed');
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'x', code: 'KeyX', text: 'x' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'x', code: 'KeyX' });
      await sleep(600);
      await shot('after-skip.jpg');
      break;
    }
    if (skipAt === null && s?.phase === 'end' && s.up && s.ended && !heldFile) {
      heldFile = await shot('held.jpg');
      at('held photographed');
    }
    if (s?.phase === 'live' || (!s && p?.up)) break;
  }
  // the island held at the frame it handed over in (the morning and the sea stand still while the layer fades)
  if (skipAt === null) {
    for (let i = 0; i < 200; i++) {
      const ph = await page.ev('window.__intro && __intro.state() ? __intro.state().phase : null');
      if (ph === 'live') break;
      await sleep(5);
    }
    await page.ev('__island.pause()');
  }
  if (skipAt === null) {
    await sleep(700); // the fade (XFADE_MS 500) and a little
    const liveFile = await shot('live.jpg');
    const last = await page.ev('__intro.state()');
    const pose = await page.ev('__island.pose()');
    // the jump
    const raw = async (f, w, h) => (await sharp(f).resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer());
    const mad = (a, b) => { let t = 0; for (let k = 0; k < a.length; k++) t += Math.abs(a[k] - b[k]); return t / a.length; };
    const [a64, b64] = await Promise.all([raw(heldFile, 64, 38), raw(liveFile, 64, 38)]);
    const w = 1000, h = Math.round((1000 * H) / W);
    const [a, b] = await Promise.all([raw(heldFile, w, h), raw(liveFile, w, h)]);
    let over = 0, counted = 0;
    const diff = Buffer.alloc(a.length);
    // (the share over 8 levels taken over the island's picture between the words and the key caps: rows 6% to 78%)
    const r0 = Math.round(h * 0.06), r1 = Math.round(h * 0.78);
    for (let k = 0; k < a.length; k += 3) {
      const d = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]));
      const row = Math.floor(k / 3 / w);
      if (row >= r0 && row < r1) { counted++; if (d > 8) over++; }
      for (let c = 0; c < 3; c++) diff[k + c] = Math.min(255, Math.abs(a[k + c] - b[k + c]) * 4);
    }
    await sharp(diff, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 85 }).toFile(join(out, 'diff.jpg'));
    const third = (buf, k) => { const r0 = Math.floor((k * h) / 3), r1 = Math.floor(((k + 1) * h) / 3); let t = 0, n = 0; for (let r = r0; r < r1; r++) for (let c = 0; c < w * 3; c++) { t += buf[r * w * 3 + c]; n++; } return t / n; };
    const jump = {
      mad64: Math.round(mad(a64, b64) * 100) / 100, mad1000: Math.round(mad(a, b) * 100) / 100, over8: Math.round((over / counted) * 10000) / 100 + '%',
      thirds: [0, 1, 2].map((k) => ({ held: Math.round(third(a, k) * 10) / 10, live: Math.round(third(b, k) * 10) / 10 })),
    };
    console.log(`${id} at ${W} x ${H} @${DPR}${opt('net') ? `, ${opt('net')} Mb/s` : ''}: ${Object.entries(seen).map(([k, v]) => `${k} ${(v / 1000).toFixed(2)} s`).join(', ')}`);
    console.log(`film ${last?.film ? `${last.film.file} (${last.film.w} x ${last.film.h}, ${last.film.fps} fps, ${(last.film.bytes / 1e6).toFixed(1)} MB)` : 'none'}; from the arrival: played ${last?.playedMs} ms (estimate then ${last?.estimate ?? '-'} ms), island up ${last?.upMs} ms, ended ${last?.endedMs} ms, handed over ${last?.handedMs} ms; stalls ${last?.stalls}; ${JSON.stringify(last?.quality)}; live pose ${JSON.stringify(pose?.line ?? pose)}`);
    console.log(`jump held -> live: mean ${jump.mad64} levels at 64 x 38, ${jump.mad1000} at 1000 px, ${jump.over8} of pixels over 8; thirds ${jump.thirds.map((x) => `${x.held}/${x.live}`).join(', ')}`);
    writeFileSync(join(out, 'intro.json'), JSON.stringify({ url: url.slice(base.length), window: [W, H, DPR], net: opt('net') ?? null, seen, state: last, jump, problems }, null, 1));
  } else {
    console.log(`${id} skip: ${Object.entries(seen).map(([k, v]) => `${k} ${(v / 1000).toFixed(2)} s`).join(', ')}; ${JSON.stringify(await page.ev('__intro.state()'))}`);
    writeFileSync(join(out, 'intro.json'), JSON.stringify({ url: url.slice(base.length), seen, problems }, null, 1));
  }
  if (problems.length) console.log(`problems: ${[...new Set(problems)].slice(0, 6).join(' | ')}`);
} finally {
  await close();
}
