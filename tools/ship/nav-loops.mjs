// The island strip's loops (r10-island-nav, October 23, 2026): for each 3D island a short film of the island alone,
// zoomed out and turning once, slowly, on white. They are the icons of the photography section's island strip in
// its bottom bar (about 48 CSS px tall) and of its radial ring (up to 96 CSS px), drawn there with
// mix-blend-mode: multiply on the light bar, so the white has to vanish exactly. Re-run it whenever an island's
// look, its start view or its shipping address changes, then rebuild the site (it imports nav-loops.json).
//
//   node tools/ship/nav-loops.mjs --base http://127.0.0.1:4961 [--only abisko,wyoming] [--seconds 20] [--size 240]
//        [--frozen] [--el 30] [--fov 26] [--margin 0.08] [--cross 0.6] [--warm 10] [--crf 26] [--crf-max 34]
//        [--budget 220] [--no-fog] [--out <dir>] [--manifest <path>|none] [--work <dir>] [--keep] [--capture 384]
//
// Needs a static build of the site served on --base, ffmpeg (libx264) on the PATH and the site's sharp. One headless
// Chrome at a time (tools/page-checks/cdp.mjs), never a visible window.
//
// THE PAGE. Each island on the islands page at its shipping address (ADDRESS, as fallback-capture.mjs has it), with
// ?live=1 and the governor held at tier 0 (?tier=0), the rig's drift off as soon as the handle is there, in a window
// of 384 x 256 CSS px at 2x: the engine draws at device pixels up to 2x (engine.ts, pixelRatio), so the frames are
// 768 x 512, 3.2 times the film's 240 x 160 (the coordinator's change of the same day: 3:2 landscape, not square,
// since a slab seen from 30 degrees up is about twice as wide as tall and a square wasted half the icon). A
// stylesheet hides every element of the page but the engine's canvas (the words, the strip, the void's veil, the
// arrows), and the page's words band (ctx.frame.top) and the sky's veil are set to 0.
//
// THE WHITE. What the frame's own camera sees behind the island (the scene's background: the void's gradient or the
// island's sky dome, renderer.ts, makeFrame) is a plain node of 32 over the exposure in scene-linear terms, past the
// top of both tone curves (ACES filmic reaches 1.0 at about 15.4 over the exposure, the Khronos neutral 254.5 of 255
// at about 14), so it comes out at 255, the engine's dither leaving it at 254 to 255. Only that pass: three's
// renderer says which camera each render is for (scene.onBeforeRender, before it gathers the scene and its
// background), and every other pass keeps the page's background. That matters for the water: its mirror
// (water/mirror.ts) draws the world with the scene's background node cleared, so a background set as a colour
// (scene.background, the first try) filled the reflection with white and High places' lake came out a pale
// grey-lavender; the seas' sky in their reflections is built from the sky's own function (water/backdrop.ts). An
// island that draws its own sky as a mesh (Wyoming's bend: a sphere about the eye, re-shown by its frame hook) has
// that mesh left out of the frame's own pass the same way (any back-faced sphere, or a mesh named sky), so the
// river still reflects it. Abisko's aurora shell is additive and only lights what is behind the island: kept, it
// adds nothing to white.
// THE TWO DRAWS. The white alone is not enough where the water lets the background through: Sand to sea's sea box,
// seen from above its far side, shows what stands behind it through its last metres (on the page the sky, nearly
// the sea's own blue; on white a pale band along the far edge). So each film frame is drawn twice at the same moment
// of the island's clock (the second a step of 0 s): on white, and as the page draws it (its own background and sky
// meshes), and the two are put together (composite): the background (nothing drawn against the white, reached from
// the frame's edge) white, the island's outline (1 px) from the white draw (antialiased against white), everything
// else from the page's draw. A too-bright background bleeds into the outline's antialiasing by about half a device
// pixel (the scene pass is resolved before the tone curve); at the film's 3.2x reduction it does not show.
// THE AIR. The sky's air on the island (scene.fogNode = sky.fog, engine.ts) is kept as the page has it: from the
// orbit's distance it counts only the air across the slab (sky.ts, THE AIR), so this far out it is the page's own
// diorama haze, and with it kept the island's pixels come out exactly as the page draws them at the same view and
// moment (the run compares them: THE PAGE'S LOOK, at compare() below, at the turn's first view, page against film
// frame over the island's pixels and its moving water). Dropped (--no-fog), Holy Cities' stone and crowd come out
// about 8 levels darker and more saturated than on the page, Sand to sea's about 8, High places' about 2.
//
// THE VIEW. One elevation and one lens for all six, so they read as a set: 30 degrees down (--el) and a vertical
// field of view of 26 degrees (--fov; 38 degrees across the 3:2 frame, about a 50 mm lens on a full-frame camera).
// The turn starts at the island's start view's heading (its pose when the page has mounted it, so the first frame
// shows the side a visitor first sees) and goes the way the page's own drift goes (the heading growing: camera.ts,
// the spawn), once in --seconds, about the middle of the island's ground (the centre of the slab, at the mean height
// of a 17 x 17 grid of its ground, as fallback-capture.mjs's FRAME takes it), by the rig's setView each frame.
// THE FIT. The distance and a small sideways shift are measured, not computed from the slab's numbers: at 48
// headings round the turn the frame is drawn and the island's box read from the pixels (anything under 250 in any
// channel); the distance is scaled until the largest of the boxes' widths over 1 - 2 margin of the frame's width
// and heights over 1 - 2 margin of its height is 1 (the limiting side clears the frame by --margin, 8%, at the
// widest moment of the turn), and the boxes' offsets from the frame's centre become a shift of the eye in the
// picture's plane, fitted round the turn by its first eight harmonics (FIT_N: smooth, and it closes on itself),
// which keeps the island's box centred at every moment: a mountain on one side pokes up and down as it comes round,
// and the near corner of a slab, drawn larger, pulls the outline its way four times a turn (6% of the frame's width
// at Abisko with no shift). Up to five rounds; the run then reads every recorded frame's box and reports the least
// margin on each side and the farthest the box's centre strays.
//
// THE CLOCK. The page's requestAnimationFrame and performance.now are taken over (SHIM, from fallback-capture.mjs):
// each film frame is two 1/60 s steps of island time and a PNG screenshot, so the island's water, wind and lights
// run at their own pace whatever the GPU's speed. --warm seconds run first at the first frame's view. --frozen holds
// the island's clock (steps of 0 s: the view moves, nothing else). Tried on Sand to sea, the island with the most
// moving water: 147 KB at CRF 26 either way and the same seam (the turn is most of what the film spends; the sea's
// motion is a few levels at this size), so the clock runs.
// THE LOOP. Frame N (= seconds x fps) has frame 0's heading, so the recording runs --cross seconds past the turn
// and those frames are crossfaded into the first ones (frame k < A is frame N + k mixed into frame k, k/A of the
// way), as fallback-capture.mjs's encode does, with its detail-keeping mix (mixFrame): the turn closes exactly and
// only the island's own motion (the sea, the river, the riders) is blended across the seam. A frozen clock needs no
// crossfade (frame N is frame 0).
// THE FILM. The loop's frames scaled to 240 x 160 (lanczos), H.264 High, yuv420p, 30 fps, faststart, no sound, with
// fallback-capture.mjs's colour (BT.709 matrix and primaries, limited range, the sRGB transfer written into the stream:
// x264 below). x264 at CRF --crf (26), one step up at a time while the file is over --budget KB (220, as 220,000
// bytes), to at most --crf-max (34). The film's outer 4 px must stay 253 or more in every channel in every frame
// (the multiply's white): where the coder's ringing reaches them, the same CRF again without x264's psychovisual
// tuning, then steps down the CRF (not under --crf) while within the budget. THE POSTER is the loop's first frame
// at 240 x 160 as turn.webp and turn.avif, each at the lowest quality whose SSIM against that frame reaches the
// film's own first frame's (so the poster neither softens nor sharpens when the film fades in over it), and
// turn-120.webp (120 x 80, the strip's still state, shown alone: SSIM 0.975 at least); each under 20 KB, with its
// outer px white too (WebP's chroma can bleed a saturated edge into them: the next qualities, plain and with sharp
// chroma subsampling, until one keeps them at 253 or more).
//
// Writes site/public/_islands/<id>/nav/{turn.mp4,turn.webp,turn.avif,turn-120.webp} and merges each island into
// site/src/islands/page/nav-loops.json: { made, seconds, fps, size: [w, h], islands: { <id>: { v (the film's sha1,
// 8 hex), bytes, crf, posterBytes (turn.webp), az0, el, fov, ... } } }. Then checks each film as shipped: decoded
// by ffmpeg, the least value of any channel in the outer 4 px of every frame (the white the multiply must lose), the
// seam (the mean absolute difference of the loop's last and first frames at 64 x 64, beside its neighbouring steps',
// in the film and in the frames it was made from: the frames close exactly, and the film's seam is a little larger
// than its neighbours, about 1.3 times, by the keyframe's refresh, which more x264 tuning (no macroblock tree, a
// flatter I-frame ratio) shrank only to 1.2 times for 5% more bytes), and ffprobe's account; and a contact sheet, <work>/sheet-<id>.png: the turn at 0, 60, 120,
// 180, 240 and 300 degrees, the film's first and last frames, and the film's first frame at the strip's size
// multiplied onto a light ground.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../page-checks/cdp.mjs';
import { ISLANDS_HREF } from './islands-href.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = join(ROOT, 'site');
const sharp = createRequire(join(SITE, 'package.json'))('sharp');

/** Each island's shipping address on the islands page (copied from fallback-capture.mjs's ADDRESS). */
const ADDRESS = {
  'sand-to-sea': '&extent=cb&plants=kit',
  abisko: '&cut=shore100',
  'high-places': '',
  australia: '',
  'holy-cities': '',
  wyoming: '',
};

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
const base = opt('base', 'http://127.0.0.1:4961').replace(/\/$/, '');
const only = opt('only', Object.keys(ADDRESS).join(',')).split(',');
const SECONDS = Number(opt('seconds', 20));
const FPS = Number(opt('fps', 30));
/** The film's size: --size 240 is 240 x 160 (3:2), or --size <w>x<h>. */
const [OW, OH] = (() => {
  const s = String(opt('size', '240'));
  const m = /^(\d+)x(\d+)$/.exec(s);
  return m ? [Number(m[1]), Number(m[2])] : [Number(s), Math.round((Number(s) * 2) / 3)];
})();
/** The capture: 384 CSS px wide at 2x (768 device px), the film's aspect; --capture <css px> for a larger film (the
 *  islands page's explainer, page/explainer.ts, takes one at 1080 x 720 from a 640 px capture). */
const CW = Number(opt('capture', 384));
const CH = Math.round((CW * OH) / OW);
const DPR = 2;
const W = CW * DPR;
const H = CH * DPR;
const EL = Number(opt('el', 30));
const FOV = Number(opt('fov', 26));
const MARGIN = Number(opt('margin', 0.08));
const CROSS = Number(opt('cross', 0.6));
const WARM = Number(opt('warm', 10));
const CRF0 = Number(opt('crf', 26));
const CRF_MAX = Number(opt('crf-max', 34));
const BUDGET = Number(opt('budget', 220)) * 1000;
const POSTER_MAX = 20 * 1000;
const PRESET = opt('preset', 'slower');
const FROZEN = flag('frozen');
/** The sky's air on the island (scene.fogNode) as the page has it; --no-fog drops it (THE AIR). */
const FOG = !flag('no-fog');
const KEEP = flag('keep');
const OUT = opt('out', join(SITE, 'public/_islands'));
const MANIFEST = opt('manifest', join(SITE, 'src/islands/page/nav-loops.json'));
const work = opt('work', join(tmpdir(), 'nav-loops'));
mkdirSync(work, { recursive: true });
const N = Math.round(SECONDS * FPS);
const A = FROZEN ? 0 : Math.round(CROSS * FPS);
/** The scene-linear white, times the exposure (THE WHITE). */
const WHITE = 32;
/** Headings measured round the turn for THE FIT, and its rounds. */
const FIT_K = 48;
const FIT_ROUNDS = 5;
/** The shift's harmonics round the turn: up to the eighth (a slab's corners come round four times a turn, and the
 *  near one, drawn larger, pulls the outline its way: a fourth harmonic, with its kinks smoothed by the next ones). */
const FIT_N = 8;
/** A pixel is the island's where any channel is under this. */
const INK = 250;

/** In the page before anything runs: requestAnimationFrame and performance.now as usual until __fc.start(), then
 *  callbacks wait for __fc.step(ms), which advances the clock and runs them with its time. (fallback-capture.mjs's SHIM) */
const SHIM = `(() => {
  const rRAF = window.requestAnimationFrame.bind(window), rCAF = window.cancelAnimationFrame.bind(window), rNow = performance.now.bind(performance);
  let manual = false, fake = 0, seq = 0;
  const q = new Map(), ids = new Map();
  window.requestAnimationFrame = (cb) => {
    const id = ++seq;
    if (manual) { q.set(id, cb); return id; }
    ids.set(id, rRAF((t) => { ids.delete(id); if (manual) q.set(id, cb); else cb(t); }));
    return id;
  };
  window.cancelAnimationFrame = (id) => { q.delete(id); const r = ids.get(id); if (r !== undefined) { rCAF(r); ids.delete(id); } };
  performance.now = () => (manual ? fake : rNow());
  window.__fc = {
    start() { fake = rNow(); manual = true; },
    step(ms) { fake += ms; const run = [...q.values()]; q.clear(); for (const cb of run) { try { cb(fake); } catch (e) { console.error(e); } } return run.length; },
  };
})();`;

/** Everything of the page hidden but the engine's canvas. */
const CSS = 'html,body{background:#fff!important}body *{visibility:hidden!important;transition:none!important;animation:none!important}canvas[data-engine]{visibility:visible!important;opacity:1!important}';

/** In the page, once the island is up: the white, the air, the sky meshes held hidden, the lens; window.__nav.frame
 *  then sets a view and steps the clock. */
const SETUP = `((fov, fog, white) => {
  const h = __island.handle, c = h.ctx, scene = c.scene;
  // the page's background (the void's gradient or the dome) and air, kept for every pass but the frame's own
  const page = scene.backgroundNode;
  const fogWas = scene.fogNode;
  const base = c.sceneDepth && typeof c.sceneDepth.mul === 'function' ? c.sceneDepth : page;
  const whiteNode = base.mul(0).add(white / c.exposure).toVec3();
  const nav = { white: true, main: false, hidden: [] };
  // an island's own sky mesh (a back-faced sphere about the eye, or a mesh named sky): not in the frame's own pass
  // while the white is on, as the island has it in every other (the water's mirror)
  scene.traverse((o) => {
    if (!o.isMesh || o.name === 'aurora') return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const sphere = !!o.geometry && o.geometry.type === 'SphereGeometry';
    if ((m && m.side === 1 && sphere) || /(^|\\W)sky(\\W|$)/i.test(o.name || '')) {
      let want = o.visible;
      Object.defineProperty(o, 'visible', { get: () => want && !(nav.white && nav.main), set: (v) => { want = v; }, configurable: true });
      nav.hidden.push(o.name || o.type);
    }
  });
  // each render says which camera it draws for before anything is gathered (three's Renderer: scene.onBeforeRender,
  // then the projection and the background): the frame's own camera gets the white; any other pass (the water's
  // mirror sets no background of its own) the page's background as it was
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (r, s, cam, rt) {
    nav.main = cam === c.camera;
    if (nav.white && nav.main) { if (scene.backgroundNode !== whiteNode) scene.backgroundNode = whiteNode; }
    else if (scene.backgroundNode === whiteNode) scene.backgroundNode = page;
    return before.call(this, r, s, cam, rt);
  };
  nav.fog = fog;
  nav.apply = () => {
    c.frame.top = 0;
    c.frame.veil = 0;
    const f = nav.fog ? fogWas : null;
    if (scene.fogNode !== f) scene.fogNode = f;
  };
  nav.frame = (az, el, dist, centre, steps, ms, white = true) => {
    nav.white = white;
    nav.apply();
    c.rig.setView({ az, el, dist, centre });
    let n = 0;
    for (let i = 0; i < steps; i++) n += __fc.step(ms);
    return n;
  };
  window.__nav = nav;
  __island.setPose({ fov });
  nav.apply();
  c.requestFrame();
  return { hidden: nav.hidden, hadFog: !!fogWas, exposure: c.exposure, tone: c.renderer.toneMapping, page: page ? page.constructor.name : null };
})`;

// THE GPU'S QUIET (timing-lock.sh quiet), as fallback-capture.mjs keeps it: before each island, while a timing's
// holder has quiet set, this run's Chrome is closed until the quiet ends (at most QUIET_MAX), then a new one.
const QUIET_FILE = (() => {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return join(dirname(common), 'tools', 'page-checks', '.timing-lock', 'quiet');
  } catch { return null; }
})();
const QUIET_MAX = 30 * 60 * 1000;

let chrome = null;
let page = null;
const problems = [];
const watch = (d) => {
  if (d.method === 'Runtime.exceptionThrown') {
    problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
  } else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
    problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  }
};
async function open() {
  chrome = await launch({ width: CW, height: CH, dpr: DPR, prefix: 'nav-loops-' });
  page = chrome.page;
  page.on(watch);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
}
/** A fresh Chrome for each island (one at a time), after any timing's quiet. */
async function fresh() {
  if (chrome) await chrome.close();
  chrome = null;
  if (QUIET_FILE && existsSync(QUIET_FILE)) {
    console.error('nav-loops: a timing has the GPU (timing-lock.sh quiet); this run waits');
    for (let t = 0; t < QUIET_MAX && existsSync(QUIET_FILE); t += 2000) await sleep(2000);
  }
  await open();
}

/** The island's page up and settled (fallback-capture.mjs's load, without its framings); returns its start pose. */
async function load(id) {
  await page.send('Emulation.setDeviceMetricsOverride', { width: CW, height: CH, deviceScaleFactor: DPR, mobile: false });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `${SHIM}(() => {
      const add = () => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(CSS)}; (document.head || document.documentElement).appendChild(s); };
      if (document.documentElement) add();
      else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true });
    })();`,
  });
  const url = `${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}&live=1&tier=0`;
  problems.length = 0;
  await page.send('Page.navigate', { url });
  let s = null;
  const t0 = Date.now();
  for (let i = 0; i < 1800; i++) {
    await sleep(50);
    s = await page.ev('(() => { const h = window.__island && __island.handle; if (h) h.ctx.rig.drift = false; return window.__islandsPage ? __islandsPage.state() : null; })()');
    if (s && s.up && s.mounted && s.awake === s.wanted && !s.running) break;
  }
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  if (!s || !s.up || !s.mounted) throw new Error(`${id}: the island did not come up (${JSON.stringify(s)})`);
  const upMs = Date.now() - t0;
  await sleep(2000);
  // the ground's detail windows land a few frames after the reveal: on until their list has held still for a second
  let windows = null;
  for (let i = 0, still = 0; i < 80 && still < 10; i++) {
    const w = await page.ev('JSON.stringify(window.__island && __island.info ? (__island.info() || {}).ground?.windows ?? null : null)').catch(() => null);
    still = w === windows ? still + 1 : 0;
    windows = w;
    await sleep(100);
  }
  const start = await page.ev('__island.pose()');
  // the middle of the ground: the slab's centre at the mean height of a 17 x 17 grid of it
  const slab = await page.ev(`(() => { const c = __island.handle.ctx, s = c.slab; let y = 0, n = 0;
    for (let i = 0; i <= 16; i++) for (let j = 0; j <= 16; j++) { y += c.heightAt(-s.width / 2 + (s.width * i) / 16, -s.depth / 2 + (s.depth * j) / 16); n++; }
    return { y: y / n, width: s.width, depth: s.depth, baseY: s.baseY, maxY: s.maxY }; })()`);
  return { url, upMs, start, slab, tier: await page.ev('__island.handle.ctx.governor.tier') };
}

const shotPng = async () => Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');

/** The island's box in a frame (PNG buffer or file), device px, and the least value of any channel in the outer 4 px. */
async function boxOf(src) {
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, edge = 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      const m = Math.min(data[o], data[o + 1], data[o + 2]);
      if (x < 4 || y < 4 || x >= w - 4 || y >= h - 4) edge = Math.min(edge, m);
      if (m < INK) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  return x1 < 0 ? { empty: true, edge, w, h } : { x0, y0, x1: x1 + 1, y1: y1 + 1, edge, w, h };
}

const RAD = Math.PI / 180;
/** The eye's right and up in the world for a heading and elevation (camera.ts's conventions). */
const basis = (az, el) => {
  const a = az * RAD, e = el * RAD;
  return { R: [Math.cos(a), 0, -Math.sin(a)], U: [-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)] };
};
/** A periodic fit of samples at K equal steps round the turn: its mean and first `n` harmonics, as a function of the
 *  turn's angle (degrees from the start). */
const harmonics = (vals, n = 3) => {
  const K = vals.length;
  const c = [];
  for (let k = 0; k <= n; k++) {
    let a = 0, b = 0;
    for (let j = 0; j < K; j++) { const t = (2 * Math.PI * j * k) / K; a += vals[j] * Math.cos(t); b += vals[j] * Math.sin(t); }
    c.push(k === 0 ? [a / K, 0] : [(2 * a) / K, (2 * b) / K]);
  }
  return (deg) => { let v = c[0][0]; for (let k = 1; k <= n; k++) { const t = k * deg * RAD; v += c[k][0] * Math.cos(t) + c[k][1] * Math.sin(t); } return v; };
};

/** The view at a turn's angle (degrees from the start): heading, and the centre with its shift in the picture's plane. */
const viewAt = (fit, deg) => {
  const az = fit.az0 + deg;
  const { R, U } = basis(az, EL);
  const r = fit.r(deg), u = fit.u(deg);
  return { az, centre: [0, 1, 2].map((i) => fit.pivot[i] + R[i] * r + U[i] * u) };
};
const frameAt = (fit, deg, steps, ms, white = true) => {
  const v = viewAt(fit, deg);
  return page.ev(`__nav.frame(${v.az}, ${EL}, ${fit.dist}, ${JSON.stringify(v.centre)}, ${steps}, ${ms}, ${white})`);
};

/** THE TWO DRAWS (see THE WHITE): `Q` the frame on white, `P` the same moment as the page draws it (its own
 *  background and sky meshes), raw RGB at W x H. Background: the pixels with nothing drawn against the white (every
 *  channel 252 or more) that reach the frame's edge (a flood fill, so a pale pixel inside the island is the
 *  island's): white. The island's outline (its pixels within 1 px of the background): Q's, antialiased against
 *  white. Everything else: P's, the island exactly as the page draws it, the water with the sky behind it where the
 *  water lets the background through (Sand to sea's sea box at its far side). */
function composite(P, Q) {
  const n = W * H;
  const bg = new Uint8Array(n);
  const stack = [];
  const open = (i) => { if (!bg[i] && Q[i * 3] >= 252 && Q[i * 3 + 1] >= 252 && Q[i * 3 + 2] >= 252) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { open(x); open((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { open(y * W); open(y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop();
    const x = i % W, y = (i - x) / W;
    if (x > 0) open(i - 1);
    if (x < W - 1) open(i + 1);
    if (y > 0) open(i - W);
    if (y < H - 1) open(i + W);
  }
  const out = Buffer.alloc(n * 3);
  let ring = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, o = i * 3;
    if (bg[i]) { out[o] = out[o + 1] = out[o + 2] = 255; continue; }
    let edge = false;
    for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < W && yy < H && bg[yy * W + xx]) { edge = true; break; }
    }
    const S = edge ? Q : P;
    if (edge) ring++;
    out[o] = S[o]; out[o + 1] = S[o + 1]; out[o + 2] = S[o + 2];
  }
  return { out, ring };
}
const rawOf = async (png) => sharp(png).removeAlpha().raw().toBuffer();
const pngOf = (raw) => sharp(raw, { raw: { width: W, height: H, channels: 3 } }).png({ compressionLevel: 1 }).toBuffer();
/** One frame of the film: the view at `deg`, the clock stepped, the frame on white, then the page's own draw of
 *  the same moment (a step of 0 s), composited. */
async function twoDraws(fit, deg, steps, ms) {
  const n = await frameAt(fit, deg, steps, ms, true);
  const q = await shotPng();
  await frameAt(fit, deg, 1, 0, false);
  const p = await shotPng();
  const [Q, P] = await Promise.all([rawOf(q), rawOf(p)]);
  return { n, ...composite(P, Q) };
}

/** THE FIT: the distance and the shift that keep the island whole and centred round the turn, from its pixels. */
async function fitTurn(id, start, slab) {
  const fit = { az0: start.heading, pivot: [0, slab.y, 0], dist: Math.max(slab.width, slab.depth) * 2.6, r: () => 0, u: () => 0 };
  const rs = new Array(FIT_K).fill(0), us = new Array(FIT_K).fill(0);
  const tanH = Math.tan((FOV * RAD) / 2);
  // the first frames after the white and the air are set may come late (their pipelines compile): wait until the
  // frame's edge is white and the island is on it
  let ok = null;
  for (let i = 0; i < 120 && !ok; i++) {
    await frameAt(fit, 0, 2, 1000 / 60);
    await sleep(i < 10 ? 100 : 400);
    const b = await boxOf(await shotPng());
    if (!b.empty && b.edge >= 250) ok = b;
  }
  if (!ok) throw new Error(`${id}: the frame never came out white at its edge`);
  let rounds = [];
  for (let round = 0; round < FIT_ROUNDS; round++) {
    let worst = 0;
    const boxes = [];
    for (let j = 0; j < FIT_K; j++) {
      const deg = (360 * j) / FIT_K;
      await frameAt(fit, deg, 2, 1000 / 60);
      const b = await boxOf(await shotPng());
      if (b.empty) throw new Error(`${id}: nothing drawn at ${deg} degrees`);
      boxes.push(b);
      const s = Math.max((b.x1 - b.x0) / ((1 - 2 * MARGIN) * W), (b.y1 - b.y0) / ((1 - 2 * MARGIN) * H));
      worst = Math.max(worst, s);
      // the box's centre off the frame's: the eye moved that much farther in the picture's plane (metres at the
      // pivot), on top of the shift it had
      const mpp = (2 * fit.dist * tanH) / H;
      rs[j] = fit.r(deg) + ((b.x0 + b.x1) / 2 - W / 2) * mpp;
      us[j] = fit.u(deg) - ((b.y0 + b.y1) / 2 - H / 2) * mpp;
    }
    const off = boxes.map((b) => Math.hypot((b.x0 + b.x1) / 2 - W / 2, (b.y0 + b.y1) / 2 - H / 2));
    rounds.push({ dist: Math.round(fit.dist), scale: Math.round(worst * 1000) / 1000, offMax: Math.round(Math.max(...off)) });
    fit.r = harmonics(rs, FIT_N);
    fit.u = harmonics(us, FIT_N);
    fit.dist *= worst;
    if (Math.abs(worst - 1) < 0.004 && Math.max(...off) < 3 && round > 0) break;
  }
  return { fit, rounds };
}

/** THE PAGE'S LOOK, compared: at the turn's first view, the island as the page draws it (its own background, air
 *  and sky meshes) and as the film has it (THE TWO DRAWS), at the same moment of its clock (steps of 0 s): over the
 *  island's pixels (its outline's 2 px left out, where the background is meant to differ) and its moving water (the
 *  pixels that change over half a second of island time), with the air kept and with it dropped; and how many of
 *  the island's pixels the white reaches through its water (the white draw against the page's, over 4 levels). A
 *  side-by-side PNG in work: the page, the film's frame, the other air's, the masks (water red, the white's reach blue). */
async function compare(id, fit) {
  /** frames at a held clock until two in a row are the same (the pipelines a switch asks for have compiled) */
  const settle = async (white) => {
    await frameAt(fit, 0, 1, 0, white);
    await sleep(400);
    let a = await shotPng();
    for (let i = 0; i < 24; i++) {
      await frameAt(fit, 0, 1, 0, white);
      await sleep(250);
      const b = await shotPng();
      if (a.equals(b)) return b;
      a = b;
    }
    return a;
  };
  const air = (on) => page.ev(`__nav.fog = ${on}`);
  await air(true);
  await frameAt(fit, 0, 2, 1000 / 60, false);
  const p1 = await settle(false);
  await frameAt(fit, 0, 30, 1000 / 60, false);
  const pg = await settle(false);
  const qk = await settle(true);
  await air(false);
  const pd = await settle(false);
  const qd = await settle(true);
  await air(FOG);
  await settle(true);
  const [P1, PG, QK, PD, QD] = await Promise.all([p1, pg, qk, pd, qd].map(rawOf));
  const keep = composite(PG, QK).out;
  const drop = composite(PD, QD).out;
  const n = W * H;
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) ink[i] = Math.min(keep[i * 3], keep[i * 3 + 1], keep[i * 3 + 2]) < INK ? 1 : 0;
  const inner = new Uint8Array(n);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    let all = 1;
    for (let dy = -2; dy <= 2 && all; dy++) for (let dx = -2; dx <= 2; dx++) if (!ink[(y + dy) * W + x + dx]) { all = 0; break; }
    inner[y * W + x] = all;
  }
  const luma = (B, i) => 0.2126 * B[i * 3] + 0.7152 * B[i * 3 + 1] + 0.0722 * B[i * 3 + 2];
  const water = new Uint8Array(n);
  const reach = new Uint8Array(n);
  let reached = 0;
  for (let i = 0; i < n; i++) {
    water[i] = inner[i] && Math.abs(luma(P1, i) - luma(PG, i)) > 6 ? 1 : 0;
    const d = Math.max(Math.abs(QK[i * 3] - PG[i * 3]), Math.abs(QK[i * 3 + 1] - PG[i * 3 + 1]), Math.abs(QK[i * 3 + 2] - PG[i * 3 + 2]));
    reach[i] = inner[i] && d > 4 ? 1 : 0;
    reached += reach[i];
  }
  const mean = (mask, B) => {
    const m = [0, 0, 0];
    let c = 0;
    for (let i = 0; i < n; i++) if (mask[i]) { c++; for (let k = 0; k < 3; k++) m[k] += B[i * 3 + k]; }
    return { count: c, mean: m.map((v) => Math.round((v / Math.max(1, c)) * 10) / 10) };
  };
  const mad = (mask, A, B) => {
    let s = 0, c = 0;
    for (let i = 0; i < n; i++) if (mask[i]) { c++; for (let k = 0; k < 3; k++) s += Math.abs(A[i * 3 + k] - B[i * 3 + k]); }
    return Math.round((s / Math.max(1, 3 * c)) * 100) / 100;
  };
  const film = FOG ? keep : drop, other = FOG ? drop : keep;
  const out = {
    islandPx: mean(inner, PG).count,
    island: { film: mad(inner, PG, film), other: mad(inner, PG, other) },
    waterPx: mean(water, PG).count,
    water: { page: mean(water, PG).mean, film: mean(water, film).mean, other: mean(water, other).mean },
    waterMad: { film: mad(water, PG, film), other: mad(water, PG, other) },
    reached,
    reachedMad: mad(reach, PG, QK),
  };
  const vis = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) vis[i * 3 + k] = water[i] ? [220, 40, 40][k] : reach[i] ? [40, 60, 230][k] : inner[i] ? 150 : 255;
  const half = (b) => sharp(b, { raw: { width: W, height: H, channels: 3 } }).resize(W / 2, H / 2).png().toBuffer();
  await sharp({ create: { width: 2 * W + 20, height: H / 2 + 8, channels: 3, background: '#ccc' } })
    .composite([{ input: await half(PG), left: 4, top: 4 }, { input: await half(film), left: W / 2 + 8, top: 4 }, { input: await half(other), left: W + 12, top: 4 }, { input: await half(vis), left: (3 * W) / 2 + 16, top: 4 }])
    .png().toFile(join(work, `page-${id}.png`));
  return out;
}

/** The turn on the stepped clock: --warm seconds unrecorded, then N + A frames (PNG) into seq. */
async function record(fit, seq) {
  rmSync(seq, { recursive: true, force: true });
  mkdirSync(seq, { recursive: true });
  for (let i = 0; i < Math.round(WARM * 6); i++) await frameAt(fit, 0, 10, 1000 / 60);
  const ms = FROZEN ? 0 : 1000 / 60;
  let idle = 0;
  const t0 = Date.now();
  for (let k = 0; k < N + A; k++) {
    const f = await twoDraws(fit, (360 * k) / N, 2, ms);
    if (!f.n) idle++;
    writeFileSync(join(seq, `${String(k).padStart(5, '0')}.png`), await pngOf(f.out));
  }
  return { frames: N + A, msPerFrame: Math.round((Date.now() - t0) / (N + A)), stepsWithoutCallbacks: idle };
}

/** One crossfade frame: `tail` (weight 1 - w) into `head` (weight w), keeping the detail's contrast (fallback-capture.mjs's
 *  mixFrame: the broad picture, a blur of `sigma` px, mixed plainly, the detail above it mixed and divided by
 *  sqrt((1 - w)^2 + w^2); Heitz and Neyret, HPG 2018), written as PNG. */
async function mixFrame(tailFile, headFile, w, sigma, outFile) {
  const raw = (f, blur) => (blur ? sharp(f).blur(sigma) : sharp(f)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [Ab, Bb, lA, lB] = await Promise.all([raw(tailFile, false), raw(headFile, false), raw(tailFile, true), raw(headFile, true)]);
  const k = 1 / Math.sqrt((1 - w) ** 2 + w ** 2);
  const out = Buffer.alloc(Ab.data.length);
  const a = Ab.data, b = Bb.data, la = lA.data, lb = lB.data;
  for (let n = 0; n < out.length; n++) {
    const v = (1 - w) * la[n] + w * lb[n] + ((1 - w) * (a[n] - la[n]) + w * (b[n] - lb[n])) * k;
    out[n] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }
  await sharp(out, { raw: { width: Ab.info.width, height: Ab.info.height, channels: Ab.info.channels } }).png({ compressionLevel: 1 }).toFile(outFile);
}

/** The loop's frames: frame k < A the recording's frame N + k mixed into its frame k; the rest as recorded. */
async function loopFrames(seq, loop) {
  rmSync(loop, { recursive: true, force: true });
  mkdirSync(loop, { recursive: true });
  const src = (k) => join(seq, `${String(k).padStart(5, '0')}.png`);
  const dst = (k) => join(loop, `${String(k).padStart(5, '0')}.png`);
  for (let k = 0; k < N; k++) {
    if (k === 0 && A > 0) copyFileSync(src(N), dst(0));
    else if (k < A) await mixFrame(src(N + k), src(k), k / A, 3 * DPR, dst(k));
    else symlinkSync(src(k), dst(k));
  }
}

/** A numbered PNG sequence to H.264 at `crf`, scaled to the film's size (lanczos): fallback-capture.mjs's x264, its colour. */
function x264(pattern, outFile, crf, extra = null) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', pattern,
    '-vf', `scale=${OW}:${OH}:flags=lanczos+accurate_rnd+full_chroma_int,format=rgb24,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd,format=yuv420p`,
    '-c:v', 'libx264', '-preset', PRESET, '-crf', String(crf), ...(extra ? ['-x264-params', extra] : []), '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-an',
    // one keyframe a loop, its first frame (x264's default of one every 250 frames refreshed the picture twice more
    // in the turn, each a step about 1.3 times a frame's)
    '-g', String(N), '-keyint_min', String(N), '-sc_threshold', '0',
    // the colour as the stills have it: BT.709 matrix and primaries, limited range, and the sRGB transfer, written
    // into the stream itself (fallback-capture.mjs: with the transfer unstated Chrome shows the film brighter)
    '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=13:matrix_coefficients=1:video_full_range_flag=0',
    '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-r', String(FPS), outFile]);
  return statSync(outFile).size;
}

/** SSIM (All) of image file a against image file b, by ffmpeg (fallback-capture.mjs's ssimOf). */
const ssimOf = (a, b) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', a, '-i', b, '-lavfi', 'ssim', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /All:([0-9.]+)/.exec(r.stderr ?? '');
  if (!m) throw new Error(`no SSIM for ${a}: ${(r.stderr ?? '').slice(-300)}`);
  return Number(m[1]);
};

/** A still at the lowest quality whose SSIM against `ref` reaches `want` (a bisection on whole qualities; after
 *  fallback-capture.mjs's stills, one format), whose outer `band` px are all 253 or more in every channel (a lossy
 *  coder's chroma can bleed a saturated edge's colour a few px into the white: from there the next qualities up,
 *  then down, each plain and with `alt` (WebP's sharp chroma subsampling) until one keeps the white), under `cap`. */
async function still(ref, file, make, lo, hi, want, cap, band, alt = null) {
  const tmp = join(work, 'q.png');
  const at = async (q, other = false) => {
    const buf = await make(sharp(ref), q, other).toBuffer();
    await sharp(buf).png().toFile(tmp);
    const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { buf, q, other, ssim: ssimOf(tmp, ref), edge: edgeMin(data, info.width, info.height, band) };
  };
  const top = hi, bottom = lo;
  let pick = await at(hi);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const e = await at(mid);
    if (e.ssim >= want) { pick = e; hi = mid; } else lo = mid + 1;
  }
  if (pick.edge < 253) {
    const qs = [];
    for (let q = pick.q; q <= top; q++) qs.push(q);
    for (let q = pick.q - 1; q >= bottom; q--) qs.push(q);
    let best = pick;
    search: for (const q of qs) {
      for (const other of alt ? [false, true] : [false]) {
        const e = await at(q, other);
        if (e.buf.length > cap) continue;
        if (e.edge >= 253) { best = e; break search; }
        if (e.edge > best.edge) best = e;
      }
    }
    pick = best;
  }
  while (pick.buf.length > cap && pick.q > 20) pick = await at(pick.q - 4, pick.other);
  writeFileSync(file, pick.buf);
  return { bytes: pick.buf.length, q: pick.q, ssim: Math.round(pick.ssim * 1000) / 1000, edge: pick.edge, ...(pick.other ? { sharpChroma: true } : {}) };
}

/** The film decoded as ffmpeg does it (BT.709, limited range to full): raw RGB frames. */
function decode(file) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: Math.max(1 << 30, OW * OH * 3 * (N + 8)) }); // a --capture film can pass 1 GB
  const size = OW * OH * 3;
  const frames = [];
  for (let o = 0; o + size <= buf.length; o += size) frames.push(buf.subarray(o, o + size));
  return frames;
}
const edgeMin = (px, w, h, band = 4) => {
  let m = 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= band && y >= band && x < w - band && y < h - band) continue;
    const o = (y * w + x) * 3;
    m = Math.min(m, px[o], px[o + 1], px[o + 2]);
  }
  return m;
};
/** The least value of any channel in the outer 4 px of any frame of a film. */
const edgeOfFilm = (file) => Math.min(...decode(file).map((f) => edgeMin(f, OW, OH)));
const grey64 = async (px) => Float32Array.from((await sharp(px, { raw: { width: OW, height: OH, channels: 3 } }).resize(64, 64, { fit: 'fill' }).greyscale().raw().toBuffer()));
const mad = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

/** THE CHECKS of a written film and its posters; and the contact sheet. */
async function check(id, dir, loop) {
  const file = join(dir, 'turn.mp4');
  const frames = decode(file);
  let edge = 255, under = 0;
  for (const f of frames) { const m = edgeMin(f, OW, OH); edge = Math.min(edge, m); if (m < 253) under++; }
  const g0 = await grey64(frames[0]);
  const gl = await grey64(frames[frames.length - 1]);
  const seam = mad(gl, g0);
  // the seam beside its neighbouring steps, in the film and in the frames it was made from (at the film's size)
  const L = frames.length;
  const near = (mad(await grey64(frames[L - 2]), gl) + mad(g0, await grey64(frames[1]))) / 2;
  const src = async (k) => Float32Array.from(await sharp(join(loop, `${String(k).padStart(5, '0')}.png`)).resize(OW, OH, { kernel: 'lanczos3' }).resize(64, 64, { fit: 'fill' }).greyscale().raw().toBuffer());
  const f0 = await src(0), f1 = await src(1), fl = await src(N - 1), fl2 = await src(N - 2);
  const r2 = (x) => Math.round(x * 100) / 100;
  const source = { seam: r2(mad(fl, f0)), near: r2((mad(fl2, fl) + mad(f0, f1)) / 2) };
  const posterEdge = {};
  for (const name of ['turn.webp', 'turn.avif', 'turn-120.webp']) {
    const { data, info } = await sharp(join(dir, name)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    posterEdge[name] = edgeMin(data, info.width, info.height, name === 'turn-120.webp' ? 2 : 4);
  }
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-count_frames', '-of', 'json', file], { encoding: 'utf8' }));
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const ff = { duration: Number(probe.format.duration), frames: Number(v.nb_read_frames), size: [v.width, v.height], profile: v.profile, pix_fmt: v.pix_fmt, fps: v.r_frame_rate,
    colour: [v.color_primaries, v.color_transfer, v.color_space, v.color_range].join('/'), audio: probe.streams.some((s) => s.codec_type === 'audio') };
  // the contact sheet: the turn at every 60 degrees (from the loop's frames, at half the capture), the film's first
  // and last frames (2x, nearest), and its first frame at the strip's 48 px multiplied onto a light ground (1x and 2x)
  const cw = W / 2, chh = H / 2;
  const cells = [];
  for (let i = 0; i < 6; i++) {
    const k = Math.round((N * i) / 6);
    cells.push({ input: await sharp(join(loop, `${String(k).padStart(5, '0')}.png`)).resize(cw, chh, { kernel: 'lanczos3' }).png().toBuffer(), label: `${i * 60} deg (loop frame ${k})` });
  }
  const big = async (px, label) => ({ input: await sharp(px, { raw: { width: OW, height: OH, channels: 3 } }).resize(cw, chh, { kernel: 'nearest' }).png().toBuffer(), label });
  cells.push(await big(frames[0], 'film first frame'));
  cells.push(await big(frames[frames.length - 1], `film last frame (seam ${seam.toFixed(2)})`));
  const ground = { r: 240, g: 237, b: 230 };
  const sw = Math.round((48 * OW) / OH);
  const strip = async (s) => sharp({ create: { width: sw * s, height: 48 * s, channels: 3, background: ground } })
    .composite([{ input: await sharp(frames[0], { raw: { width: OW, height: OH, channels: 3 } }).resize(sw * s, 48 * s, { kernel: 'lanczos3' }).png().toBuffer(), blend: 'multiply' }]).png().toBuffer();
  const s1 = await strip(1), s2 = await strip(2);
  cells.push({ input: await sharp({ create: { width: cw, height: chh, channels: 3, background: ground } }).composite([{ input: s1, left: 16, top: 24 }, { input: s2, left: 16 + sw + 24, top: 24 }]).png().toBuffer(), label: 'first frame at 48 px, multiplied (1x, 2x)' });
  const pad = 22;
  const sheetW = 3 * cw + 4 * 8, sheetH = 3 * (chh + pad) + 4 * 8;
  const comp = [];
  let svg = '';
  cells.forEach((c, i) => {
    const x = 8 + (i % 3) * (cw + 8), y = 8 + Math.floor(i / 3) * (chh + pad + 8);
    comp.push({ input: c.input, left: x, top: y + pad });
    svg += `<text x="${x + 2}" y="${y + 15}" font-family="Helvetica" font-size="13" fill="#333">${c.label}</text><rect x="${x - 0.5}" y="${y + pad - 0.5}" width="${cw + 1}" height="${chh + 1}" fill="none" stroke="#c33" stroke-width="1"/>`;
  });
  comp.push({ input: Buffer.from(`<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">${svg}<text x="${sheetW - 8}" y="${sheetH - 4}" text-anchor="end" font-family="Helvetica" font-size="11" fill="#999">${id}</text></svg>`), left: 0, top: 0 });
  const sheet = join(work, `sheet-${id}.png`);
  await sharp({ create: { width: sheetW, height: sheetH, channels: 3, background: '#e4e4e4' } }).composite(comp).png().toFile(sheet);
  return { edge, framesUnder253: under, seam: Math.round(seam * 100) / 100, near: r2(near), source, posterEdge, ffprobe: ff, sheet };
}

const sha8 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 8);
const made = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16); // local time
const manifest = MANIFEST !== 'none' && existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { islands: {} };

for (const id of only) {
  if (!(id in ADDRESS)) throw new Error(`unknown island ${id}`);
  const t0 = Date.now();
  await fresh();
  const said = await load(id);
  await page.ev('__fc.start()');
  const set = await page.ev(`${SETUP}(${FOV}, ${FOG}, ${WHITE})`);
  if (set?.__error) throw new Error(`${id}: setup failed: ${set.__error}`);
  const { fit, rounds } = await fitTurn(id, said.start, said.slab);
  const look = await compare(id, fit);
  const seq = join(work, `seq-${id}`);
  const rec = await record(fit, seq);
  const tier = await page.ev('__island.handle.ctx.governor.tier');
  await chrome.close();
  chrome = null;
  // the margins every recorded frame keeps (of the frame's width or height, each side)
  const loop = join(work, `loop-${id}`);
  await loopFrames(seq, loop);
  let m = { left: 1, right: 1, top: 1, bottom: 1 }, offMax = 0, edgeRec = 255;
  for (let k = 0; k < N; k++) {
    const b = await boxOf(join(loop, `${String(k).padStart(5, '0')}.png`));
    if (b.empty) throw new Error(`${id}: frame ${k} is empty`);
    m = { left: Math.min(m.left, b.x0 / W), right: Math.min(m.right, (W - b.x1) / W), top: Math.min(m.top, b.y0 / H), bottom: Math.min(m.bottom, (H - b.y1) / H) };
    offMax = Math.max(offMax, Math.abs((b.x0 + b.x1) / 2 - W / 2) / W, Math.abs((b.y0 + b.y1) / 2 - H / 2) / H);
    edgeRec = Math.min(edgeRec, b.edge);
  }
  // THE FILM
  const dir = join(OUT, id, 'nav');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'turn.mp4');
  let crf = CRF0;
  let bytes = x264(join(loop, '%05d.png'), file, crf);
  const tried = [[crf, bytes]];
  while (bytes > BUDGET && crf < CRF_MAX) { bytes = x264(join(loop, '%05d.png'), file, ++crf); tried.push([crf, bytes]); }
  // the white at the film's edge: where the coder's ringing reaches it (under 253), the same CRF without x264's
  // psychovisual tuning (which spends bits on texture it adds), then a step down the CRF while within the budget
  let filmEdge = edgeOfFilm(file);
  let x264Extra = null;
  if (filmEdge < 253) {
    const plain = 'psy-rd=0.0:0.0';
    const b2 = x264(join(loop, '%05d.png'), file, crf, plain);
    const e2 = edgeOfFilm(file);
    tried.push([`${crf} psy off`, b2]);
    if (e2 >= 253 && b2 <= BUDGET) { bytes = b2; filmEdge = e2; x264Extra = plain; }
    else {
      let c = crf;
      let done = false;
      while (!done && c > CRF0) {
        c--;
        const b3 = x264(join(loop, '%05d.png'), file, c);
        tried.push([c, b3]);
        const e3 = edgeOfFilm(file);
        if (e3 >= 253 && b3 <= BUDGET) { bytes = b3; crf = c; filmEdge = e3; done = true; }
      }
      if (!done) { bytes = x264(join(loop, '%05d.png'), file, crf); filmEdge = edgeOfFilm(file); }
    }
  }
  // THE POSTER: the loop's first frame, at the film's size and at half
  const ref = join(work, `${id}-ref.png`);
  const ref120 = join(work, `${id}-ref-half.png`);
  const f0 = join(work, `${id}-film0.png`);
  await sharp(join(loop, '00000.png')).resize(OW, OH, { kernel: 'lanczos3' }).png().toFile(ref);
  await sharp(join(loop, '00000.png')).resize(OW / 2, OH / 2, { kernel: 'lanczos3' }).png().toFile(ref120);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24', f0]);
  const want = ssimOf(f0, ref);
  const webpOf = (s, q, other) => s.webp({ quality: q, effort: 6, smartSubsample: other });
  const webp = await still(ref, join(dir, 'turn.webp'), webpOf, 40, 95, want, POSTER_MAX, 4, true);
  const avif = await still(ref, join(dir, 'turn.avif'), (s, q) => s.avif({ quality: q, effort: 6 }), 30, 90, want, POSTER_MAX, 4);
  // the strip's still is shown alone (no film fades in over it): kept close to the frame
  const half = await still(ref120, join(dir, 'turn-120.webp'), webpOf, 40, 95, 0.975, POSTER_MAX, 2, true);
  const checked = await check(id, dir, loop);
  if (!KEEP) { rmSync(seq, { recursive: true, force: true }); rmSync(loop, { recursive: true, force: true }); }
  const r1 = (x) => Math.round(x * 10) / 10;
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const entry = {
    v: sha8(file), bytes, crf, posterBytes: webp.bytes, az0: r1(fit.az0), el: EL, fov: FOV,
    avifBytes: avif.bytes, stillBytes: half.bytes, clock: FROZEN ? 'frozen' : 'live', fog: FOG,
    dist: Math.round(fit.dist * 10) / 10, margin: { left: r3(m.left), right: r3(m.right), top: r3(m.top), bottom: r3(m.bottom) },
    seam: checked.seam, seamNear: checked.near, edgeMin: Math.min(checked.edge, ...Object.values(checked.posterEdge)), pageDiff: look.island.film,
  };
  if (MANIFEST !== 'none') {
    manifest.made = made;
    manifest.seconds = SECONDS;
    manifest.fps = FPS;
    manifest.size = [OW, OH];
    manifest.islands[id] = entry;
    // the islands in the strip's order
    const ordered = {};
    for (const k of Object.keys(ADDRESS)) if (manifest.islands[k]) ordered[k] = manifest.islands[k];
    manifest.islands = ordered;
    writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  }
  const ff = checked.ffprobe;
  console.log(`${id}: up ${said.upMs} ms, tier ${tier}, start ${said.start.line}; ${set.hidden.length ? `hid ${set.hidden.join(', ')}; ` : ''}fog ${set.hadFog ? (FOG ? 'kept' : 'dropped') : 'none'}, exposure ${set.exposure}\n` +
    `  fit: ${rounds.map((r) => `${r.dist} m x${r.scale} off ${r.offMax}px`).join(' -> ')} -> ${Math.round(fit.dist)} m; recorded margins L ${r3(m.left)} R ${r3(m.right)} T ${r3(m.top)} B ${r3(m.bottom)}, centre off at most ${r3(offMax)}, capture edge min ${edgeRec}\n` +
    `  record ${rec.frames} frames, ${rec.msPerFrame} ms a frame, idle steps ${rec.stepsWithoutCallbacks}; film ${(bytes / 1024).toFixed(1)} KB at crf ${crf} (${tried.map(([c, b]) => `${c}: ${Math.round(b / 1024)} KB`).join(', ')})\n` +
    `  posters: webp ${webp.bytes} B q${webp.q}${webp.sharpChroma ? ' sharp chroma' : ''} ssim ${webp.ssim}, avif ${avif.bytes} B q${avif.q} ssim ${avif.ssim}, 120 webp ${half.bytes} B q${half.q}${half.sharpChroma ? ' sharp chroma' : ''} ssim ${half.ssim} (want ${r3(want)}, 0.975 for the 120)${x264Extra ? `; film without psy-rd (${x264Extra}) to keep its edge white` : ''}\n` +
    `  the page's look at the first view: island px ${look.islandPx}, mean |page - film frame| ${look.island.film} (air ${FOG ? 'kept' : 'dropped'}; ${look.island.other} with it ${FOG ? 'dropped' : 'kept'}); moving water px ${look.waterPx}, mean RGB page ${look.water.page.join(',')}, film ${look.water.film.join(',')} (${look.water.other.join(',')} the other air), mean |page - film| ${look.waterMad.film}; the white reaches ${look.reached} island px through the water (by ${look.reachedMad} on average there; the page's draw kept)\n` +
    `  checks: film edge min ${checked.edge} (frames under 253: ${checked.framesUnder253}), posters' edge ${JSON.stringify(checked.posterEdge)}, seam ${checked.seam} (its neighbouring steps ${checked.near}; in the frames before encoding ${checked.source.seam} beside ${checked.source.near})\n` +
    `  ffprobe: ${ff.duration} s, ${ff.frames} frames, ${ff.size.join('x')}, ${ff.profile}, ${ff.pix_fmt}, ${ff.fps}, ${ff.colour}, audio ${ff.audio}; sheet ${checked.sheet}; ${((Date.now() - t0) / 1000).toFixed(0)} s` +
    (problems.length ? `\n  problems: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''));
}
if (chrome) await chrome.close();
