// The islands page's fallback pictures (site/src/islands/page/fallback.ts): each island's still and short film, made
// from the island itself on a static build of the site, headless (islands-ship-r6, October 10, 2026). Re-run it
// whenever an island changes before a deploy.
//
//   node tools/ship/fallback-capture.mjs [--base http://127.0.0.1:4727] [--only abisko,wyoming] [--framings wide,tall]
//        [--seconds 8] [--cross 1] [--no-film] [--work <dir>] [--sheet <file.jpg>] [--sheet-film sand-to-sea]
//
// Every island (the hidden Australia too) at its shipping address (ADDRESS below), on the islands page with ?live=1
// (so a phone's width does not show the fallback itself), the words hidden by a stylesheet but kept in their places
// (so frame.ts frames the island round them as it does for a visitor), the eye held at the start view (the rig's
// drift is turned off as soon as the island's handle is there: the spawn's turn would not loop; the island's own
// motion, its water, sky and light, runs), and the governor held at tier 0 (?tier=0). Two framings:
//   wide   the page at 1440 x 900
//   tall   the page at 390 x 656, a touch screen: a phone's window above the words' strip (the strip is taken out, so
//          the island is framed round the words at the top only); the page puts the picture there (fallback.ts).
//          An island wider than the narrow window is then fitted into it: the eye moved straight back along its
//          view (its heading, pitch and lens kept) until the island's outline (the ground on a grid, the base, the
//          boxes of what stands on the slab) lies inside the window, under the words at the top and above the
//          last eighth, where the page eases the picture into the void.
// For each:
//   the still   a screenshot at 2x once the island is up and settled (2 s), as AVIF, WebP and JPEG, each brought
//               under STILL_MAX by its quality
//   the film    the window's own frames (the DevTools screencast) for seconds + cross + a little, at a size the GPU
//               holds at 60 a second (wide at 1x, tall at 2x), re-timed by their timestamps to a constant 30 a
//               second, and looped without a jump: its last `cross` seconds crossfaded into its first (a crossfade,
//               not a ping-pong: the eye is still, so only the water and the sky are mixed). H.264 (High, yuv420p,
//               faststart), its CRF raised until it is under FILM_MAX. The screencast's intervals are printed as
//               the stutter check (median, p95, worst, how many past 50 ms) and kept in fallback.json.
// Writes site/public/_islands/<name>/fallback/{wide,tall}.{avif,webp,jpg,mp4} and fallback.json (what was made and
// how), and merges what the page needs into site/src/islands/page/fallbacks.json (which exist, the words' inks, the
// arrival colour, a version for the addresses). --sheet writes the six stills in each framing and one film's frames.
// Needs ffmpeg (libx264) on the PATH and the site's sharp. Frame timing: run it under tools/page-checks/timing-lock.sh.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../page-checks/cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = join(ROOT, 'site');
const sharp = createRequire(join(SITE, 'package.json'))('sharp');

/** Each island's shipping address on the islands page (islands-ship-r6's common rules). */
const ADDRESS = {
  abisko: '&cut=shore100',
  australia: '',
  'sand-to-sea': '&extent=cb&plants=kit',
  'high-places': '',
  'holy-cities': '',
  wyoming: '',
};
const FRAMINGS = {
  wide: { w: 1440, h: 900, stillDpr: 2, filmDpr: 1, touch: false, css: '' },
  tall: { w: 390, h: 656, stillDpr: 2, filmDpr: 2, touch: true, css: '.strip{display:none!important}', fit: true },
};
const STILL_MAX = 250 * 1024;
/** In the page: move the eye back along its view until the island's outline fits the window between `top` (CSS px)
 *  and `bottom` (a share of the height), `margin` px in from the sides. Returns the metres moved. */
const FIT = `(async (bottom, margin) => {
  const h = __island.handle, ctx = h.ctx, s = ctx.slab, cam = ctx.camera;
  const hw = s.width / 2, hd = s.depth / 2, size = Math.max(s.width, s.depth);
  const pts = [];
  for (let i = 0; i <= 16; i++) for (let j = 0; j <= 16; j++) { const x = -hw + (2 * hw * i) / 16, z = -hd + (2 * hd * j) / 16; pts.push([x, ctx.heightAt(x, z), z]); }
  for (const x of [-hw * 1.05, hw * 1.05]) for (const z of [-hd * 1.05, hd * 1.05]) pts.push([x, s.baseY - 0.03 * size, z]);
  const ap = (e, o, x, y, z) => [e[o] * x + e[o + 4] * y + e[o + 8] * z + e[o + 12], e[o + 1] * x + e[o + 5] * y + e[o + 9] * z + e[o + 13], e[o + 2] * x + e[o + 6] * y + e[o + 10] * z + e[o + 14]];
  const over = (p) => Math.abs(p[0]) <= hw * 1.1 && Math.abs(p[2]) <= hd * 1.1 && p[1] > s.baseY && p[1] < s.maxY + size;
  ctx.world.updateMatrixWorld(true);
  ctx.world.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.castShadow || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox;
    if (!b) return;
    const e = o.matrixWorld.elements;
    const cs = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) cs.push([x, y, z]);
    if (o.isInstancedMesh && o.instanceMatrix) {
      const a = o.instanceMatrix.array, n = o.count || 0, step = Math.max(1, Math.ceil(n / 400));
      for (let i = 0; i < n; i += step) for (const c of cs) { const q = ap(a, i * 16, c[0], c[1], c[2]); const p = ap(e, 0, q[0], q[1], q[2]); if (over(p)) pts.push(p); }
      return;
    }
    const w = cs.map((c) => ap(e, 0, c[0], c[1], c[2]));
    if (w.some((p) => Math.abs(p[0]) > hw * 1.6 || Math.abs(p[2]) > hd * 1.6)) return;
    for (const p of w) if (over(p)) pts.push(p);
  });
  let top = 0;
  for (const el of document.querySelectorAll('[data-clear]')) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.top < innerHeight * 0.35) top = Math.max(top, r.bottom); }
  const W = innerWidth, H = innerHeight, p0 = __island.pose();
  const fwd = cam.getWorldDirection(cam.position.clone());
  const fits = (d) => {
    __island.setPose({ eye: [p0.eye[0] - fwd.x * d, p0.eye[1] - fwd.y * d, p0.eye[2] - fwd.z * d], heading: p0.heading, pitch: p0.pitch, fov: p0.fov });
    cam.updateMatrixWorld();
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
    for (const p of pts) {
      const v = ap(V, 0, p[0], p[1], p[2]);
      const cw = P[3] * v[0] + P[7] * v[1] + P[11] * v[2] + P[15];
      if (cw <= 0) return false;
      const c = ap(P, 0, v[0], v[1], v[2]);
      const x = (c[0] / cw / 2 + 0.5) * W, y = (0.5 - c[1] / cw / 2) * H;
      if (x < margin || x > W - margin || y < top + margin || y > H * bottom) return false;
    }
    return true;
  };
  if (fits(0)) return { back: 0, top, points: pts.length };
  let lo = 0, hi = size * 0.25;
  while (!fits(hi) && hi < size * 40) { lo = hi; hi *= 2; }
  for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  fits(hi);
  h.ctx.requestFrame();
  return { back: Math.round(hi * 100) / 100, top: Math.round(top), points: pts.length };
})`;
const FILM_MAX = 2 * 1024 * 1024;
const FPS = 30;

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0) argv.splice(i, 1);
  return i >= 0;
};
const base = opt('base', 'http://127.0.0.1:4727').replace(/\/$/, '');
const only = opt('only', Object.keys(ADDRESS).join(',')).split(',');
const framings = opt('framings', 'wide,tall').split(',');
const L = Number(opt('seconds', 8));
const X = Number(opt('cross', 1));
const noFilm = flag('no-film');
/** films only: the stills as they are */
const noStill = flag('no-still');
/** the stills again from the last run's screenshots (in --work), no browser */
const reencode = flag('reencode');
const work = opt('work', join(tmpdir(), 'fallback-capture'));
const sheetPath = opt('sheet', '');
const sheetFilm = opt('sheet-film', 'sand-to-sea');
mkdirSync(work, { recursive: true });

const chrome = reencode ? null : await launch({ width: 1440, height: 900, dpr: 2, prefix: 'fallback-' });
const page = chrome?.page ?? { on() {}, send: async () => ({}) };
const problems = [];
let frames = null;
page.on((d) => {
  if (d.method === 'Page.screencastFrame') {
    if (frames) frames.push({ ts: d.params.metadata.timestamp * 1000, buf: Buffer.from(d.params.data, 'base64') });
    void page.send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
  } else if (d.method === 'Runtime.exceptionThrown') {
    problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
  } else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
    problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  }
});
await page.send('Page.enable');
await page.send('Runtime.enable');

/** The island's page at a framing and pixel ratio, up and settled; returns what the page says of it. */
async function load(id, f, dpr) {
  await page.send('Emulation.setDeviceMetricsOverride', { width: f.w, height: f.h, deviceScaleFactor: dpr, mobile: false });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: f.touch, maxTouchPoints: f.touch ? 5 : 1 });
  const css = `[data-void]{opacity:0!important;transition:none!important}${f.css}`;
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const add = () => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; (document.head || document.documentElement).appendChild(s); };
      if (document.documentElement) add();
      else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true });
    })();`,
  });
  const url = `${base}/lab/islands/?island=${id}${ADDRESS[id]}&live=1&tier=0`;
  problems.length = 0;
  await page.send('Page.navigate', { url });
  let s = null;
  const t0 = Date.now();
  for (let i = 0; i < 1800; i++) {
    await sleep(50);
    // the eye held where it starts (camera.ts, CameraRig.drift)
    s = await page.ev('(() => { const h = window.__island && __island.handle; if (h) h.ctx.rig.drift = false; return window.__islandsPage ? __islandsPage.state() : null; })()');
    if (s && s.up && s.mounted && s.awake === s.wanted && !s.running) break;
  }
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  if (!s || !s.up || !s.mounted) throw new Error(`${id}: the island did not come up (${JSON.stringify(s)})`);
  const upMs = Date.now() - t0;
  await sleep(2000);
  let fitted = null;
  if (f.fit) {
    fitted = await page.ev(`${FIT}(0.86, 10)`);
    if (fitted?.__error) throw new Error(`${id}: the fit failed: ${fitted.__error}`);
    await sleep(1500);
  }
  const said = await page.ev(`(() => {
    const r = document.documentElement.style, h = window.__island && __island.handle;
    return { ink: r.getPropertyValue('--ink') || null, muted: r.getPropertyValue('--ink-muted') || null,
      colour: h && h.ctx.def.descent ? h.ctx.def.descent.colour || null : null, tier: h ? h.ctx.governor.tier : null };
  })()`);
  return { url, upMs, moved: s.moved, fitted, ...said };
}

/** The highest quality, at the largest size, at which the encoding fits `max`: down the qualities to a floor at the
 *  full 2x, then the same at 0.85, 0.75 and 0.66 of it (a detailed island, High places or Wyoming, fits only smaller
 *  in WebP and JPEG). The last tried if none does. */
async function fit(png, make, qs, max) {
  const { width } = await sharp(png).metadata();
  let out = null;
  for (const scale of [1, 0.85, 0.75, 0.66]) {
    for (const q of qs) {
      const img = scale === 1 ? sharp(png) : sharp(png).resize(Math.round(width * scale));
      out = { out: await make(img, q).toBuffer(), q, scale };
      if (out.out.length <= max) return out;
    }
  }
  return out;
}
/** The three stills from a screenshot. */
async function stills(png, dir, name) {
  const avif = await fit(png, (s, q) => s.avif({ quality: q, effort: 6 }), [62, 56, 50, 45, 40], STILL_MAX);
  const webp = await fit(png, (s, q) => s.webp({ quality: q, effort: 6 }), [84, 78, 72, 66, 60, 55, 50], STILL_MAX);
  const jpg = await fit(png, (s, q) => s.jpeg({ quality: q, mozjpeg: true }), [84, 78, 72, 66, 60, 55, 50], STILL_MAX);
  writeFileSync(join(dir, `${name}.avif`), avif.out);
  writeFileSync(join(dir, `${name}.webp`), webp.out);
  writeFileSync(join(dir, `${name}.jpg`), jpg.out);
  const one = (e) => ({ bytes: e.out.length, q: e.q, scale: e.scale });
  return { avif: one(avif), webp: one(webp), jpg: one(jpg) };
}
const kb = (e) => `${(e.bytes / 1024).toFixed(0)} KB (q${e.q}${e.scale !== 1 ? ` at ${e.scale}` : ''})`;

const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const r1 = (x) => Math.round(x * 10) / 10;

/** Record the window for the film, re-time it to FPS, loop it and encode it; returns its numbers. */
async function film(id, f, outFile) {
  const W = f.w * f.filmDpr;
  const H = f.h * f.filmDpr;
  frames = [];
  await page.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await sleep((L + X + 0.8) * 1000);
  await page.send('Page.stopScreencast');
  const got = frames.sort((a, b) => a.ts - b.ts);
  frames = null;
  // the first frames after the start can come in a burst: begin 300 ms in
  const lead = got[0].ts + 300;
  const run = got.filter((g) => g.ts >= lead);
  const iv = run.slice(1).map((g, i) => g.ts - run[i].ts);
  const cast = { frames: run.length, medianMs: r1(median(iv)), p95Ms: r1(pct(iv, 0.95)), worstMs: r1(Math.max(...iv)), past50: iv.filter((x) => x > 50).length };
  const n = Math.round((L + X) * FPS);
  if (run[run.length - 1].ts - run[0].ts < ((n - 1) * 1000) / FPS) throw new Error(`${id}: the screencast ran short (${JSON.stringify(cast)})`);
  const seq = join(work, `seq-${id}-${f.w}`);
  rmSync(seq, { recursive: true, force: true });
  mkdirSync(seq, { recursive: true });
  let j = 0;
  let held = 0;
  let last = -1;
  for (let i = 0; i < n; i++) {
    const t = run[0].ts + (i * 1000) / FPS;
    while (j + 1 < run.length && run[j + 1].ts <= t + 0.5) j++;
    if (j === last) held++;
    last = j;
    writeFileSync(join(seq, `${String(i).padStart(5, '0')}.jpg`), run[j].buf);
  }
  cast.heldAt30 = held;
  const a = Math.round(X * FPS);
  const b = Math.round(L * FPS);
  const graph = [
    '[0:v]split=3[a][b][c]',
    `[a]trim=start_frame=0:end_frame=${a},setpts=PTS-STARTPTS[head]`,
    `[b]trim=start_frame=${a}:end_frame=${b},setpts=PTS-STARTPTS[mid]`,
    `[c]trim=start_frame=${b}:end_frame=${b + a},setpts=PTS-STARTPTS[tail]`,
    // the clip's last second (which follows its frame b-1, the loop's last) fading into its first (which runs on
    // into frame a, the loop's next): no frame of the loop is ever far from its neighbours
    `[tail][head]blend=all_expr='A*(1-N/${a})+B*(N/${a})'[mix]`,
    '[mix][mid]concat=n=2:v=1:a=0,format=yuv420p[v]',
  ].join(';');
  let crf = 22;
  for (;;) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(seq, '%05d.jpg'), '-filter_complex', graph, '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', String(FPS), outFile]);
    if (statSync(outFile).size <= FILM_MAX || crf >= 36) break;
    crf += 2;
  }
  rmSync(seq, { recursive: true, force: true });
  return { bytes: statSync(outFile).size, crf, seconds: L, cross: X, loop: 'crossfade', fps: FPS, size: [W, H], screencast: cast };
}

const manifestPath = join(SITE, 'src/islands/page/fallbacks.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { made: null, islands: {} };
const made = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16); // local time
const report = [];
for (const id of only) {
  if (!(id in ADDRESS)) throw new Error(`unknown island ${id}`);
  const dir = join(SITE, 'public/_islands', id, 'fallback');
  mkdirSync(dir, { recursive: true });
  const detailPath = join(dir, 'fallback.json');
  const detail = existsSync(detailPath) ? JSON.parse(readFileSync(detailPath, 'utf8')) : {};
  const entry = manifest.islands[id] ?? {};
  for (const name of framings) {
    const f = FRAMINGS[name];
    const t0 = Date.now();
    const was = detail[name] ?? {};
    if (reencode) {
      const still = await stills(readFileSync(join(work, `${id}-${name}.png`)), dir, name);
      detail[name] = { ...was, still };
      console.log(`${id} ${name}: still avif ${kb(still.avif)}, webp ${kb(still.webp)}, jpg ${kb(still.jpg)}`);
      continue;
    }
    let said = await load(id, f, noStill ? f.filmDpr : f.stillDpr);
    let still = was.still ?? null;
    if (!noStill) {
      const png = Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
      writeFileSync(join(work, `${id}-${name}.png`), png);
      still = await stills(png, dir, name);
    }
    const stillProblems = [...problems];
    let mov = was.film ?? null;
    if (!noFilm) {
      if (!noStill && f.filmDpr !== f.stillDpr) said = { ...said, film: await load(id, f, f.filmDpr) };
      mov = await film(id, f, join(dir, `${name}.mp4`));
    }
    detail[name] = { made, address: said.url, window: [f.w, f.h], still, film: mov, upMs: said.upMs, moved: said.moved, fitted: said.fitted, tier: said.tier, ink: said.ink, muted: said.muted, problems: [...new Set([...stillProblems, ...problems])] };
    entry[name] = { w: f.w, h: f.h, ...(said.ink ? { ink: said.ink, muted: said.muted } : {}), film: !!mov };
    if (said.colour) entry.colour = said.colour;
    const line = `${id} ${name}: up ${said.upMs} ms, tier ${said.tier}, moved ${r1(said.moved)}${said.fitted ? `, eye back ${said.fitted.back} m` : ''}` + (still && !noStill ? `; still avif ${kb(still.avif)}, webp ${kb(still.webp)}, jpg ${kb(still.jpg)}` : '') +
      (mov ? `; film ${(mov.bytes / 1024).toFixed(0)} KB (crf ${mov.crf}), screencast ${mov.screencast.frames} frames, median ${mov.screencast.medianMs} ms, p95 ${mov.screencast.p95Ms}, worst ${mov.screencast.worstMs}, past 50 ms ${mov.screencast.past50}, held at 30: ${mov.screencast.heldAt30}` : '') +
      `; ${((Date.now() - t0) / 1000).toFixed(0)} s` + (detail[name].problems.length ? `\n  problems: ${detail[name].problems.slice(0, 4).join(' | ')}` : '');
    console.log(line);
    report.push(line);
  }
  // a version for the files' addresses: what was written
  const h = createHash('sha1');
  for (const name of ['wide', 'tall']) for (const ext of ['avif', 'webp', 'jpg', 'mp4']) if (existsSync(join(dir, `${name}.${ext}`))) h.update(readFileSync(join(dir, `${name}.${ext}`)));
  entry.v = h.digest('hex').slice(0, 8);
  manifest.islands[id] = entry;
  manifest.made = made;
  writeFileSync(detailPath, JSON.stringify(detail, null, 1) + '\n');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
await chrome?.close();

// ---- the sheet: the six stills wide, the six tall, and one film's frames in each framing
if (sheetPath) {
  const ids = Object.keys(ADDRESS);
  const label = (text, w) => Buffer.from(`<svg width="${w}" height="22"><rect width="100%" height="100%" fill="#000"/><text x="6" y="16" font-family="Helvetica" font-size="13" fill="#ddd">${text}</text></svg>`);
  const tile = async (input, w, h, text) => {
    const img = await sharp(input).resize(w, h, { fit: 'fill' }).toBuffer();
    return sharp({ create: { width: w, height: h + 22, channels: 3, background: '#000' } }).composite([{ input: img, top: 0, left: 0 }, { input: label(text, w), top: h, left: 0 }]).png().toBuffer();
  };
  const frameAt = (file, t) => execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1'], { maxBuffer: 1 << 26 });
  const rows = [];
  const WW = 400, WH = 250, TW = 150, TH = 252;
  const stillOf = (id, name) => {
    const p = join(work, `${id}-${name}.png`);
    return existsSync(p) ? p : join(SITE, 'public/_islands', id, 'fallback', `${name}.jpg`);
  };
  rows.push(await Promise.all(ids.map((id) => tile(stillOf(id, 'wide'), WW, WH, `${id} wide still`))));
  rows.push(await Promise.all(ids.map((id) => tile(stillOf(id, 'tall'), TW, TH, `${id} tall`))));
  for (const name of ['wide', 'tall']) {
    const file = join(SITE, 'public/_islands', sheetFilm, 'fallback', `${name}.mp4`);
    if (!existsSync(file)) continue;
    const times = [0, 0.5, 1.0, 2.5, 5, 7.0, 7.5, 7.95];
    const [w, h] = name === 'wide' ? [WW * 0.75, WH * 0.75] : [TW, TH];
    rows.push(await Promise.all(times.map((t) => tile(frameAt(file, t), Math.round(w), Math.round(h), `${sheetFilm} ${name} film ${t}s`))));
  }
  const metas = await Promise.all(rows.map((r) => Promise.all(r.map((b) => sharp(b).metadata()))));
  const width = Math.max(...metas.map((m) => m.reduce((s, x) => s + x.width + 6, 0)));
  const height = metas.reduce((s, m) => s + Math.max(...m.map((x) => x.height)) + 6, 0);
  const comp = [];
  let top = 0;
  rows.forEach((r, i) => {
    let left = 0;
    r.forEach((b, k) => {
      comp.push({ input: b, top, left });
      left += metas[i][k].width + 6;
    });
    top += Math.max(...metas[i].map((x) => x.height)) + 6;
  });
  await sharp({ create: { width, height, channels: 3, background: '#222' } }).composite(comp).jpeg({ quality: 82 }).toFile(sheetPath);
  console.log(`sheet: ${sheetPath}`);
}
