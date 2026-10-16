// The Wyoming room's first-scroll move as films (wyfilm, October 16, 2026; Jack, that evening: the live move looked choppy to him, and he asked for a film taking the cover photograph down to the river, made in advance). Headless only, at device pixels, from a static build.
//
//   node tools/ship/wyfilm-capture.mjs [--base http://127.0.0.1:4832] [--films desk,lap,phone] [--work <dir>]
//        [--hevc-crf 32] [--avc-crf 28] [--end-q 22] [--end-n 17] [--no-capture] [--keep]
//
// WHAT. The move (site/src/pages/lab/_wyoming-room.ts: ONE move on a clock from his pose to the first piece's camera)
// is the same every time, so it is recorded here frame by frame on its own clock: frame i is the camera at
// ease(i / 60 / secs) exactly (the room's __room.at, the clock the live move's recording snaps to), drawn by the room
// itself at FULL pixels (?mtier=0, where the live move draws at half each way), the sage at the strips' budget
// (?mtris=6000000) and the trees at the strips' detail (?tdetail=1), with the room's river over it (its time stands
// at 0 through the move, as live; the wind is still). A film is recorded for a REFERENCE window (its path: the room's
// with ?filmW ?filmH ?v0) in a bigger viewport, the rest as overscan, so a window near it crops its own part
// (_wyoming-room-film.ts, cropOf: that window's own path at the frame's progress, through the frame's recorded
// camera); a window whose part does not fit the frame keeps the live move. FILMS below.
//
// THE PATH. Each window's move is its own (the page's top in the ground's frame, v0, follows the layout: the water's
// east edge pinned above the caterpillar's slot), so the films carry the path's constants (__room.film.geo) and each
// frame's camera (__room.film.cam), and the player works the window's path out without the engine.
//
// THE FILM. LEAD (the move's 0.2 s at his pose) as copies of frame 0, then frames 0 to 60 secs. Encoded HEVC (x265,
// Main, hvc1, the whole frame) for Safari, iOS and Chrome on a Mac, and H.264 (x264 High, within 4096 x 2304 and
// level 5.1, scaled to fit) everywhere; a half-height pair of each for windows at 1x. And the last frame as a still
// (AVIF and JPEG) for reduced motion (the cut). Files in site/public/_islands/wyoming/film/ (gitignored; copy them
// to main's), the films' data in site/src/pages/lab/_wyoming-film.json (committed; the player imports it).
import { copyFileSync, constants as fsc, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../page-checks/cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sharp = createRequire(join(ROOT, 'site', 'package.json'))('sharp');
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const flag = (name) => argv.includes(`--${name}`);
const base = opt('base', 'http://127.0.0.1:4832').replace(/\/$/, '');
const WORK = opt('work', join(ROOT, '..', 'wyfilm-work'));
const OUT = join(ROOT, 'site', 'public', '_islands', 'wyoming', 'film');
const DATA = join(ROOT, 'site', 'src', 'pages', 'lab', '_wyoming-film.json');
const HEVC_CRF = Number(opt('hevc-crf', 32));
const AVC_CRF = Number(opt('avc-crf', 28));
/** The last frames (the camera all but still, the hand-over to the page's own picture) near lossless: QP for them, and how many */
const END_Q = Number(opt('end-q', 22));
const END_N = Number(opt('end-n', 17));
const FPS = 60;

/** The films. `ref`: the reference window (CSS px) whose path the film is; `v0`: its page top ('measure': the page's own
 *  at that window); `frame`: the recorded viewport (CSS px) round it; `dpr`; `mobile`: a touch phone's page.
 *  WHY SEVERAL. A window's first screen ends where the layout pins it (the water's east edge over the caterpillar's
 *  slot): that bottom, in the ground's frame, follows the window's WIDTH (2560 wide 105.97 m, 2000 110.64, 1440 115.24,
 *  1280 116.18) and the first screen runs up from it by the window's height; the start (his pose, the photograph's 16:9
 *  field cropped to the window) is common to all. So one frame cannot hold every window's landing (2560 x 1440 to
 *  1280 x 720 span 24.6 m of ground, 2461 px), and the films go by width, each frame sized (out-wyfilm/scripts/
 *  sizing.mjs: every frame of the move, through the cameras) to hold the parts of the windows listed beside it. A
 *  window none holds keeps the live move. */
const FILMS = {
  // his window (2000 x 1200 at 2) and 1920 x 1200
  desk: { ref: [2000, 1200], v0: 'measure', frame: [2000, 1340], dpr: 2 },
  // 16:9 and near: 1920 x 1080, 1920 x 950, 1900 x 1200, 2000 x 1100, 1920 x 1200, 1800 x 1100
  wide: { ref: [1920, 1080], v0: 'measure', frame: [2030, 1320], dpr: 2 },
  // a 24-inch iMac's (2240 x 1135) and 2100 x 1200
  imac: { ref: [2240, 1135], v0: 'measure', frame: [2260, 1370], dpr: 2 },
  // a 16-inch laptop's: 1728 x 1117, 1728 x 995, 1680 x 1050, 1600 x 1000, 1800 x 1100
  lap: { ref: [1728, 1117], v0: 'measure', frame: [1960, 1330], dpr: 2 },
  // 13- to 15-inch laptops: 1280 x 720 to 1600 x 1000 (1440 x 790, 1470 x 835, 1512 x 860, 1536 x 730, 1366 x 650 ...)
  small: { ref: [1512, 982], v0: 'measure', frame: [1770, 1330], dpr: 2 },
  // 27-inch: 2560 x 1440, 2560 x 1310
  big: { ref: [2560, 1440], v0: 'measure', frame: [2580, 1460], dpr: 2 },
  // a phone's (under 960 px the column is the whole window): portrait, 360 to 430 wide, 375 x 667 among them
  // (2x: the engine draws at most 2x, so a 3x phone's live move and strips are 2x pictures too)
  phone: { ref: [400, 860], v0: 'measure', frame: [496, 1004], dpr: 2, mobile: true },
};
const names = opt('films', 'desk').split(',');

const ROOM = (extra) => `${base}/photography/wyoming/?tier=0&arrivalWait=0${extra}`;
const REC = '&s=0&mtier=0&mtris=6000000&tdetail=1&tilt=fine';
/** Everything but the engine's window hidden: the rail, the bar, the photograph, the page. */
const HIDE = `body * { visibility: hidden !important; } #island, #island * { visibility: visible !important; } html, body { background: #000 !important; }`;

async function evaluate(page, expression) {
  const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value;
}
async function waitFor(page, expression, ms = 60000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await evaluate(page, expression)) return true; await sleep(200); }
  return false;
}
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const sig = (x) => Number(x.toPrecision(7));

async function capture(name, f) {
  const dir = join(WORK, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const [fw, fh] = f.frame;
  const { page, close } = await launch({ width: fw, height: fh, dpr: f.dpr, prefix: 'wyfilm-rec-' });
  try {
    await page.send('Runtime.enable');
    await page.send('Page.enable');
    let v0 = f.v0;
    if (v0 === 'measure') {
      await page.send('Emulation.setDeviceMetricsOverride', { width: f.ref[0], height: f.ref[1], deviceScaleFactor: f.dpr, mobile: !!f.mobile });
      await page.send('Page.navigate', { url: ROOM('') });
      if (!(await waitFor(page, `window.__room?.state === 'cover'`, 90000))) throw new Error(`${name}: the room at its reference window never came ready`);
      v0 = await evaluate(page, `__room.info().v0`);
      console.log(`${name}: v0 ${v0.toFixed(3)} at ${f.ref.join(' x ')}`);
    }
    await page.send('Emulation.setDeviceMetricsOverride', { width: fw, height: fh, deviceScaleFactor: f.dpr, mobile: !!f.mobile });
    await page.send('Page.navigate', { url: ROOM(`${REC}&filmW=${f.ref[0]}&filmH=${f.ref[1]}&v0=${v0}`) });
    if (!(await waitFor(page, `window.__room?.state === 'cover' && !!window.__room.film`, 90000))) throw new Error(`${name}: the room never came ready`);
    await evaluate(page, `(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(HIDE)}; document.head.appendChild(s); return 1; })()`);
    const geo = await evaluate(page, `__room.film.geo()`);
    const n = Math.round(geo.secs * FPS);
    const cams = [];
    const t0 = Date.now();
    for (let i = 0; i <= n; i++) {
      const t = (i / FPS) / geo.secs;
      const s = t * t * t * (t * (t * 6 - 15) + 10);
      // the frame drawn until the plants and trees it asks for are all there (at least twice: the first can choose)
      const cam = await evaluate(page, `(async () => { const r = window.__room, wy = window.__wyoming; for (let k = 0; k < 12; k++) { await r.at(${s}); const sp = wy?.sage?.stats?.().pending ?? 0, tp = wy?.trees?.stats?.().pending ?? 0; if (k >= 1 && !sp && !tp) break; } await new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))); return r.film.cam(); })()`);
      cams.push({ s: sig(s), world: cam.world.map(r4), proj: cam.proj.map(sig) });
      const shot = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      writeFileSync(join(dir, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
      if (i % 20 === 0) console.log(`${name}: frame ${i} / ${n}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    const meta = { name, ref: { W: f.ref[0], H: f.ref[1], v0 }, frame: { W: fw, H: fh }, dpr: f.dpr, mobile: !!f.mobile, n, geo, cams };
    writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta));
    return meta;
  } finally {
    await close();
  }
}

/** frames 0..n as the film's: LEAD's copies of frame 0 first (APFS clones), numbered from 0 */
function sequence(dir, n, lead) {
  const seq = join(dir, 'seq');
  rmSync(seq, { recursive: true, force: true });
  mkdirSync(seq);
  let k = 0;
  const put = (i) => copyFileSync(join(dir, `f${String(i).padStart(4, '0')}.jpg`), join(seq, `s${String(k++).padStart(4, '0')}.jpg`), fsc.COPYFILE_FICLONE);
  for (let j = 0; j < lead; j++) put(0);
  for (let i = 0; i <= n; i++) put(i);
  return { pattern: join(seq, 's%04d.jpg'), count: k };
}

const even = (x) => 2 * Math.round(x / 2);
function encode(name, meta) {
  const dir = join(WORK, name);
  const lead = Math.round(meta.geo.lead * FPS);
  const { pattern, count } = sequence(dir, meta.n, lead);
  const Wd = meta.frame.W * meta.dpr, Hd = meta.frame.H * meta.dpr;
  // THE TONE. Chrome on a Mac (and the Mac's own video path, which Safari uses) shows a BT.709 film as gamma 1.961 into
  // sRGB, whatever transfer the stream names (sRGB, BT.709 or none: one picture, 11 levels lighter in the mid-tones
  // than the frame it was made from, measured headless). So each frame's sRGB values go to that curve first (at 16
  // bits): e = (sRGB to linear)^(1 / 1.961), and the film lands on the page's own picture (0.5 levels).
  const E = 'if(lte(val/65535\\,0.04045)\\,val/65535/12.92\\,pow((val/65535+0.055)/1.055\\,2.4))';
  const tone = `65535*pow(${E}\\,1/1.961)`;
  const vf = (w, h) => `scale=${w}:${h}:flags=lanczos,format=rgb48le,lutrgb=r='${tone}':g='${tone}':b='${tone}',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`;
  const color = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
  const files = [];
  // the H.264 sizes: within 4096 x 2304 (and level 5.1's 36,864 macroblocks), the frame's aspect kept
  const avcFit = Math.min(1, 4096 / Wd, 2304 / Hd, Math.sqrt((36864 * 256) / (Wd * Hd)));
  const sizes = [
    { codec: 'hevc', w: Wd, h: Hd },
    { codec: 'hevc', w: even(Wd / 2), h: even(Hd / 2) },
    { codec: 'avc', w: even(Wd * avcFit), h: even(Hd * avcFit) },
    { codec: 'avc', w: even(Wd / 2), h: even(Hd / 2) },
  ];
  for (const z of sizes) {
    const file = `${name}-${z.codec}-${z.h}.mp4`;
    const out = join(OUT, file);
    const args = ['-v', 'error', '-y', '-framerate', String(FPS), '-i', pattern, '-vf', vf(z.w, z.h)];
    // the water's glints and ripples are most of the bytes: psy-rd and psy-rdoq keep their energy where SAO and plain
    // RD smear them (at 4000 x 2680, CRF 32 with them: 11 MB, the middle's detail 0.51 to 0.64 of the source; CRF 26
    // without: 20 MB and 0.55 to 0.89); the last END_N frames at QP END_Q (detail 0.97 to 1.0 of the source)
    const zone = `zones=${count - END_N},${count - 1},q=${END_Q}`;
    if (z.codec === 'hevc') args.push('-c:v', 'libx265', '-preset', 'slow', '-crf', String(HEVC_CRF), '-tag:v', 'hvc1', '-x265-params', `log-level=error:keyint=600:min-keyint=600:no-sao=1:psy-rd=2.5:psy-rdoq=4.0:aq-mode=3:${zone}`);
    else args.push('-c:v', 'libx264', '-preset', 'slower', '-crf', String(AVC_CRF), '-profile:v', 'high', '-level:v', z.w * z.h > 2228224 ? '5.1' : '4.2', '-g', '600', '-x264-params', zone);
    args.push('-pix_fmt', 'yuv420p', ...color, '-an', '-movflags', '+faststart', out);
    const a = Date.now();
    execFileSync('ffmpeg', args, { stdio: 'inherit' });
    const bytes = statSync(out).size;
    console.log(`${file}: ${(bytes / 1e6).toFixed(2)} MB, ${((Date.now() - a) / 1000).toFixed(0)} s`);
    // the codec strings the player asks canPlayType about: HEVC Main at level 4.1, 5.1 or 6.1 by the frame's size
    const px = z.w * z.h, hl = px <= 2228224 ? 123 : px <= 8912896 ? 153 : 183;
    files.push({ file, codec: z.codec, w: z.w, h: z.h, bytes, mime: z.codec === 'hevc' ? `video/mp4; codecs="hvc1.1.6.L${hl}.B0"` : `video/mp4; codecs="avc1.6400${px > 2228224 ? '33' : '2a'}"` });
  }
  return { files, frames: count };
}

async function still(name, meta) {
  const dir = join(WORK, name);
  const last = join(dir, `f${String(meta.n).padStart(4, '0')}.jpg`);
  const avif = `${name}-last.avif`, jpg = `${name}-last.jpg`;
  await sharp(last).avif({ quality: 70, effort: 6 }).toFile(join(OUT, avif));
  await sharp(last).jpeg({ quality: 88, mozjpeg: true }).toFile(join(OUT, jpg));
  return { avif, jpg, bytes: [statSync(join(OUT, avif)).size, statSync(join(OUT, jpg)).size] };
}

mkdirSync(WORK, { recursive: true });
mkdirSync(OUT, { recursive: true });
const data = existsSync(DATA) ? JSON.parse(readFileSync(DATA, 'utf8')) : { films: {} };
for (const name of names) {
  const f = FILMS[name];
  if (!f) { console.error(`no film ${name}`); process.exit(2); }
  const meta = flag('no-capture') ? JSON.parse(readFileSync(join(WORK, name, 'meta.json'), 'utf8')) : await capture(name, f);
  const enc = encode(name, meta);
  const st = await still(name, meta);
  const { geo, ...rest } = meta;
  data.geo = { ...geo, v0: undefined, W: undefined, H: undefined, A0: undefined, A1: undefined, d0: undefined, m0: undefined };
  data.films[name] = { ...rest, lead: Math.round(geo.lead * FPS), fps: FPS, frames: enc.frames, files: enc.files, still: st, made: new Date().toISOString() };
  writeFileSync(DATA, `${JSON.stringify(data)}\n`);
  console.log(`${name}: written to ${DATA}`);
  if (!flag('keep')) for (const x of readdirSync(join(WORK, name))) if (x === 'seq') rmSync(join(WORK, name, x), { recursive: true, force: true });
}
