// The islands page's fallback pictures (site/src/islands/page/fallback.ts): each island's still and short film, made
// from the island itself on a static build of the site, headless (islands-ship-r6, October 10, 2026; re-made by
// ship-fallback-2 the same night: films at 2x on a stepped clock, the loop cut where it matches, the still the film's
// own first frame, the phone pictures framed close; the recorded descents, islands-ship-r7, October 12). Re-run it
// whenever an island or its start view changes, before a deploy.
//
//   node tools/ship/fallback-capture.mjs [--base http://127.0.0.1:4728] [--only abisko,wyoming] [--framings wide,tall]
//        [--loop 7,10] [--cross 0.8] [--warm 10] [--span 20] [--crf 21] [--preset slower] [--film-max 12] [--film-fit] [--goal 0.5]
//        [--no-film] [--work <dir>] [--descent tall|wide,tall|none] [--descent-only] [--descent-crf 23]
//        [--descent-goal 4.5] [--descent-crf-max 29] [--descent-max 6] [--frame line|island]
//        [--trip-crf 24] [--trip-crf-max 28] [--trip-net 20] [--trip-wait 2.5] [--trip-sizes 1200,1600,1920]
//        [--trip-a-sizes 1200,1600,2080] [--fps 30] [--tag <name>] [--trip-hevc] [--ss 1.5]
//
// The shipping run (a static build of the site served on --base; then rebuild the site, which imports fallbacks.json):
//   node tools/ship/fallback-capture.mjs --base <origin> --framings tall          the phones' loops, stills, descents
//   node tools/ship/fallback-capture.mjs --base <origin> --framings wide          the computers' loops and stills
//        (Wyoming's wide at --crf 26 --film-max 25 --only wyoming: 59 MB at CRF 21)
//
// Every island (the hidden Australia too) at its shipping address (ADDRESS below), on the islands page with ?live=1
// (so a phone's width does not show the fallback itself), the words hidden by a stylesheet but kept in their places
// (so frame.ts frames the island round them as it does for a visitor), the eye held at the start view (the rig's
// drift off as soon as the island's handle is there), and the governor held at tier 0 (?tier=0). Two framings, both
// at 2x (the engine draws at most 2x: engine.ts pixelRatio):
//   wide   the page at 1440 x 900 (2880 x 1800 px), framed as frame.ts frames it
//   poster the page at 2400 x 1200 (4800 x 2400 px), his start view at 2:1, a still only (--framings poster --no-film
//          --descent none): the computer's first view while the island loads (fallback.ts, THE POSTER)
//   tall   the page at 390 x 656 (780 x 1312 px), a touch screen: a phone's window above the words' strip (the strip
//          taken out), where the page puts the picture (fallback.ts). A start view he chose (a copied line: the
//          page's starts.ts, October 12) is kept as it is, so the phone's picture is his view in a phone's window and
//          going live from it does not move the eye (--frame island frames it as below, for comparison). An island
//          opening on its def's orbit is framed close (FRAME): the eye
//          keeps the start view's heading, pitch and lens and moves along its line of sight, and across it to centre
//          the island between the words at the top and the fade at the foot, until the island's outline (its convex
//          hull on the screen) covers `goal` of the window, its far ends cropped where they must be; an island that
//          covers that much whole stops at the nearest eye that keeps it whole.
//
// THE CLOCK. The page's requestAnimationFrame and performance.now are taken over (SHIM) once the island is up: each
// film frame is two 1/60 s steps of island time (every frame hook, the sea, the sky, as at 60 Hz) and a screenshot.
// So the film has every frame at any size whatever the GPU's speed (none held, none dropped), at the island's own
// pace. `warm` seconds run first (Abisko's aurora settles from its mount over about 10 s), then `span` seconds are
// recorded (JPEG q95 at device pixels).
// THE LOOP. Its cut is chosen, not fixed: of every first frame i and last frame j (j - i within --loop seconds),
// the pair whose `cross` seconds after each match best (mean absolute difference at 64 x 40, plus three times the
// difference of their mean brightness) is the loop: frames i to j - 1, its last `cross` seconds (from j) crossfaded
// into its first (from i). A crossfade between unlike frames breathes (Abisko's aurora drifts about 4 levels in 8 s;
// Sand to sea's foam thins while two seas are mixed): the matched ends take the drift out, and the mix keeps the
// detail's contrast through the crossfade (mixFrame).
// THE FILM. H.264 (High, yuv420p, BT.709 matrix, sRGB transfer, both in the stream; faststart), x264 at `crf`, `preset`;
// a film over --film-max MB is dropped and the island shows its still (Wyoming's wide: 6 MB a second of moving sage
// at CRF 21; at CRF 26, 2.8 MB a second, the sage visibly smeared; at 29, 1.6). THE STILL is the film's first frame
// (frame j, which the loop opens on), as AVIF, WebP and JPEG, each at the lowest quality whose SSIM against that
// frame is at least the film's own first frame's (so the still does not soften or sharpen when the film fades in
// over it), up to STILL_MAX.
// --no-film: the still only, from a screenshot, at the quality the last film run chose (or 72).
// THE DESCENT (--descent, the framings that get one: tall by default). After the loop is recorded, at the same eye, the
// island's own Enter: handle.descend() offered the room's cover as page.ts offers it, on the same stepped clock, from
// the frame before the press to the engine's arrival (his photograph on a cut, or the cover's colour), HOLD frames of
// it last; encoded as the loop is, at --descent-crf, two steps up while over --descent-goal MB (to --descent-crf-max),
// dropped over --descent-max MB. <framing>-descent.mp4; the page plays it at Enter on the picture (fallback.ts, THE
// DOOR). The wide framing's are not made: 10 to 44 MB at CRF 23 for 3.5 s at 2880 x 1800 (October 12).
// THE TRIP (--framings trip --descent none; r8-trip, October 13): the same recorded Enter from the poster's eye at the
// poster's window (4800 x 2400 JPEG frames), for a room's link to another island's room (site/src/islands/page/trip.ts).
// Encoded at each of TRIP_SIZES heights (2:1, lanczos, H.264 High at level 5.1), trip-<h>.mp4, one CRF an island:
// --trip-crf, stepped up (to --trip-crf-max) while the tallest is over the byte budget (THE TRIP's CRF, below).
// fallbacks.json's `trip` entry: its window, the descent's length, photograph and crop (or colour), the heights.
// Round nine (r9-trip, October 15): `--framings trip` makes two overscan films instead, trip-b (the poster's window,
// 2:1, windows from 1.7) and trip-a (2040 x 1200, windows up to 1.7, heights TRIP_A_SIZES or --trip-a-sizes), each on
// the islands page with the engine's ?overscan=lo,hi, no hold frames, files trip-b-<h>.mp4 and trip-a-<h>.mp4, entries
// `trip-b` and `trip-a` with `upTo` and `lens` (tripLens: what trip.ts needs to draw a window's part of each frame);
// a descent onto a colour gets both too, shown whole (object-fit cover). Round eight's `trip` entry and trip-<h>.mp4 are left as they are
// (trip.ts's ?trip=old) and no longer made.
// MAX DETAIL (flight28, October 28; Jack asked for the animations rendered again at higher quality, every detail at its maximum): `--framings trip --extra '&detail=max' --fps 60 --tag max --trip-hevc --ss 1.5`
// records the trip's films with every limit lifted (site/src/islands/detail.ts), each frame drawn again at its own time
// until the island has no detail still coming (handle.pending), at 60 frames a second (one 1/60 s step a frame), and
// writes them beside the current ones as trip-max-a-<h>.mp4 and trip-max-b-<h>.mp4 (entries `trip-max-a`, `trip-max-b`
// in fallbacks.json: a room's ?trip=max plays them, trip.ts), with an HEVC film at the recorded size each
// (<name>-hevc.mp4, the tone as wyfilm-capture.mjs's, at the lowest CRF from 22 that is no heavier than 1.4 times the
// tallest H.264: Wyoming's sage at 26 was 48 to 59 MB) that trip.ts takes
// where the browser plays it, each frame drawn at 1.5 times the framing's pixels and scaled down (--ss).
// --descent-only: the descent alone, the loop and its still kept, at the eye the loop was made at (fallback.json's
// framed pose; today's framing's distance from it is printed: a start view moved since the loop wants a full run).
//
// Writes site/public/_islands/<name>/fallback/{wide,tall}.{avif,webp,jpg,mp4} and fallback.json (what was made and
// how), and merges what the page needs into site/src/islands/page/fallbacks.json (which exist, the words' inks, the
// arrival colour, a version for the addresses). Needs ffmpeg (libx264) on the PATH and the site's sharp.
// fallback.json records each capture's address as a path (`/lab/islands/?island=...`: ISLANDS_HREF, islands-href.mjs), never the capturing server's
// origin: the records ship with the site (round nine).
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, quietPause, sleep } from '../page-checks/cdp.mjs';
import { ISLANDS_HREF } from './islands-href.mjs';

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
/** The trip's films: everything but the island's host hidden, in its place (frame.ts frames the island by the words). */
const TRIP_CSS = 'body *{visibility:hidden!important}#island,#island *{visibility:visible!important}[data-poster-ground]{display:none!important}';
const FRAMINGS = {
  wide: { w: 1440, h: 900, dpr: 2, touch: false, css: '' },
  tall: { w: 390, h: 656, dpr: 2, touch: true, css: '.strip{display:none!important}', frame: true },
  // the poster (islands-page-r8, October 13): his start view at 2:1, shown at once on a computer while the island
  // loads (fallback.ts, THE POSTER). Shown with object-fit cover, a 2:1 picture is fitted by its height in any window
  // up to 2:1, which is how the live frame is fitted (its lens is a vertical field of view), so the handover does
  // not move. A still only (--no-film). Jack, 15:30: it looked grainy and poor; he wanted the full-resolution image to be the one that loads first, at once (it was 2880 x 1440 at SSIM 0.94, Abisko 51 KB, stretched to his
  // 2400 device px tall). Now made at 2400 x 1200 CSS at 2x (4800 x 2400, his window's height at device pixels, the
  // live canvas's own: engine.ts draws at min(dpr, 2)) and served by the window's height (POSTER_SIZES, fallback.ts):
  // each an AVIF at the lowest quality whose SSIM against the frame (downscaled for the smaller) reaches `want`
  // (0.983: at 1:1, Abisko's stars on the ice and the sled's cloth kept; 0.971 lost them), and a JPEG at the
  // smallest for a browser without AVIF.
  poster: { w: 2400, h: 1200, dpr: 2, touch: false, css: '', want: 0.983 },
  // the trip (r8-trip, October 13; Jack, 15:30: from inside a room, a click on Holy Cities should show the Vatican, then animate to where he stands among the crowd):
  // the island's Enter recorded from the poster's eye, the poster's window, played from a room's link to this island's
  // room (site/src/islands/page/trip.ts). The descent only (--framings trip): no loop, no still (the poster is the
  // trip's first picture). Encoded at TRIP_SIZES heights, 2:1, trip-<h>.mp4 (THE TRIP, below).
  // THE TRIP, round nine (r9-trip, October 15; Jack, review 9: the move overshot, zooming in and back out as the photograph appeared; it should be the island's own Enter). The
  // round-eight film ended where his photograph covered a 2:1 window; a cut's last frame is his photograph's crop for
  // the window's own aspect (the manual, DESCENT, THE CUT), so at his 5:3 window that film ended 1.2x too close and
  // trip.ts then shrank the photograph back. Now two films an island, each recorded with an overscan (the engine's
  // ?overscan=lo,hi: the last frame holds the crops of every window aspect from lo to hi) and shown by trip.ts as each
  // window's own part of every frame (the descent at that window, start to cut). `--framings trip` makes both:
  //   trip-a  windows up to 1.7 (his 2000 x 1200; 16:10): 2040 x 1200 at 2, heights TRIP_A_SIZES
  //   trip-b  windows from 1.7 (16:9, laptops' windows, the ultrawide): 2400 x 1200 at 2 (the poster's), TRIP_SIZES
  // `upTo` is the widest window aspect a film serves (trip.ts picks the first that serves the window). A descent that
  // ends on a colour has no crop, but its path may fit its last pose to the window (Sand to sea's roomFrame: the lamp's
  // place and the lens from the window and the rail), so at 2:1 its lens closes to 1.14x narrower than at 5:3 by the
  // cover (trip-match.mjs at 2000 x 1200: 1.02 at a quarter, 1.06 and over at half). So it gets both films too, shown
  // whole (object-fit cover) at the same aspects as the others: a film narrower than the window would be cropped top
  // and bottom and start 1.045x (16:9) closer than the poster, a step at the crossfade.
  // (the page's chrome hidden in its place: the site's band along the top and the islands' strip came after the films of
  // October 22, and a trip's film plays under the room's own bar; flight28)
  'trip-a': { w: 2040, h: 1200, dpr: 2, touch: false, css: TRIP_CSS, only: 'descent', overscan: [0.5, 1.7], upTo: 1.7, sizes: 'a' },
  'trip-b': { w: 2400, h: 1200, dpr: 2, touch: false, css: TRIP_CSS, only: 'descent', overscan: [1.7, 4], upTo: null, sizes: 'b' },
};
/** A safety cap on a still's bytes; the SSIM match decides below it. */
const STILL_MAX = 900 * 1024;
/** The poster's heights in device px (2:1 each; fallback.ts and islands.astro pick by the window), and each one's cap. */
const POSTER_SIZES = [1200, 1800, 2400];
const POSTER_MAX = { 1200: 700 * 1024, 1800: 1300 * 1024, 2400: 2000 * 1024 };
/** An island whose poster the common cap leaves softer than the live island, and its cap's factor: Wyoming's sage
 *  (October 30, at its max-detail start view: SSIM 0.957 at 2400 within 2 MB, the twigs soft beside the live island's
 *  at rung 0; with the intro on by default the poster is what reduced motion and save-data see). */
const POSTER_MAX_K = { wyoming: 2.5 };
/** Frames a second (--fps: 30, or 60): each frame is 60 / FPS steps of 1/60 s of island time. */
const FPS = (() => { const i = process.argv.indexOf('--fps'); return i > 0 ? Number(process.argv[i + 1]) : 30; })();
if (![30, 60, 72].includes(FPS)) throw new Error('--fps 30, 60 or 72');
// (30: two steps of 1/60 s a frame, as the films always were; 60 and 72, for 60/120 Hz and 144 Hz screens: one step)
const STEP = FPS === 30 ? '(__fc.step(1000 / 60) + __fc.step(1000 / 60))' : `__fc.step(${1000 / FPS})`;
/** THE TRIP's heights in device px (2:1 each; trip.ts picks by the window as the poster does). H.264 High: 3840 x 1920
 *  at 30 fps is level 5.1 (28,800 macroblocks a frame, 864,000 a second), which Safari's and Chrome's decoders take;
 *  4800 x 2400 (45,000 a frame) is past every level a browser promises, so the tallest film is 1920 and a 2400 px
 *  window draws it 1.25x (measured beside the source in the run's log). */
const TRIP_SIZES = [1200, 1600, 1920];
/** trip-a's heights: 3536 x 2080 holds what 3840 x 1920 does (7.35 M pixels), and his 2400 px window draws its tallest
 *  1.15x at the start and 1.28x at the cut (a 3:2 photograph's crop is 0.9 of the film's height there). */
const TRIP_A_SIZES = [1200, 1600, 2080];
/** A moving start tangent is kept at every TK-th frame (tripLens). */
const TK = 4;

/** The clock taken over (__fc.start), then one real frame drawn (a small screenshot): headless Chrome makes no frame
 *  until something asks for one, so the engine's animation frame, asked for before the clock was taken, waited for the
 *  first screenshot; the warm steps before it ran nothing, and the first step after it took the engine's capped 0.1 s
 *  (October 30: every trip film but Wyoming's and one of Australia's began a tenth of a second into its descent, p at
 *  frame 1 0.025 where a frame is 0.004, and Holy Cities' procession jumped there at his low start view). */
const startClock = async () => {
  await page.ev('__fc.start()');
  await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 10, clip: { x: 0, y: 0, width: 8, height: 8, scale: 1 } });
};
/** In the page before anything runs: requestAnimationFrame and performance.now as usual until __fc.start(), then
 *  callbacks wait for __fc.step(ms), which advances the clock and runs them with its time. */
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

/** In the page: the eye moved along the start view's line of sight and across it (heading, pitch and lens kept) so
 *  the island sits centred between the words and the fade, as close as covers `goal` of the window (or whole, if
 *  whole covers that). Returns the numbers. */
const FRAME = `(async (goal, bottom, margin) => {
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
  // the words at the top as a visitor's phone has them: with the "live" line the picture brings
  const liveLine = document.querySelector('.foot__live'), hid = liveLine ? liveLine.hidden : false;
  if (liveLine) liveLine.hidden = false;
  let top = 0;
  for (const el of document.querySelectorAll('[data-clear]')) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.top < innerHeight * 0.35) top = Math.max(top, r.bottom); }
  if (liveLine) liveLine.hidden = hid;
  const W = innerWidth, H = innerHeight, p0 = __island.pose();
  cam.updateMatrixWorld();
  const m0 = cam.matrixWorld.elements;
  const R = [m0[0], m0[1], m0[2]], U = [m0[4], m0[5], m0[6]], F = [-m0[8], -m0[9], -m0[10]];
  const E0 = p0.eye.slice();
  const tanH = Math.tan((cam.fov * Math.PI) / 360);
  // the island's middle: the centre of its ground (the grid, the first 289 points)
  const C = [0, 0, 0];
  for (let i = 0; i < 289; i++) for (let k = 0; k < 3; k++) C[k] += pts[i][k] / 289;
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const pose = (eye) => { __island.setPose({ eye, heading: p0.heading, pitch: p0.pitch, fov: p0.fov }); cam.updateMatrixWorld(); };
  const hull = (q) => {
    const a = q.slice().sort((u, v) => u[0] - v[0] || u[1] - v[1]);
    const cr = (o, u, v) => (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]);
    const lo = [], up = [];
    for (const p of a) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = a.length - 1; i >= 0; i--) { const p = a[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const clip = (poly, which = [0, 1, 2, 3]) => {
    const edges = [(p) => p[0] >= 0, (p) => p[0] <= W, (p) => p[1] >= 0, (p) => p[1] <= H];
    const cut = [(a, b) => (0 - a[0]) / (b[0] - a[0]), (a, b) => (W - a[0]) / (b[0] - a[0]), (a, b) => (0 - a[1]) / (b[1] - a[1]), (a, b) => (H - a[1]) / (b[1] - a[1])];
    let out = poly;
    for (const e of which) {
      if (!out.length) break;
      const inp = out; out = [];
      for (let i = 0; i < inp.length; i++) {
        const a = inp[i], b = inp[(i + 1) % inp.length], ia = edges[e](a), ib = edges[e](b);
        if (ia) out.push(a);
        if (ia !== ib) { const t = cut[e](a, b); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
    }
    return out;
  };
  const area = (p) => { let s2 = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s2 += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s2) / 2; };
  const look = (eye) => {
    pose(eye);
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements, xy = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, near = Infinity, behind = 0;
    for (const p of pts) {
      const v = ap(V, 0, p[0], p[1], p[2]);
      // a point behind the eye (a long island seen from over its near end) is off the picture: left out
      if (-v[2] < 0.01 * size) { behind++; continue; }
      near = Math.min(near, -v[2]);
      const cw = P[3] * v[0] + P[7] * v[1] + P[11] * v[2] + P[15];
      const c = ap(P, 0, v[0], v[1], v[2]);
      const x = (c[0] / cw / 2 + 0.5) * W, y = (0.5 - c[1] / cw / 2) * H;
      xy.push([x, y]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (xy.length < 3) return null;
    // the part inside the window's sides (the ends cropped): its height is what is centred between the words and the fade
    const band = clip(hull(xy), [0, 1]);
    let v0 = Infinity, v1 = -Infinity;
    for (const p of band) { v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]); }
    if (!(v1 > v0)) return null;
    const cover = area(clip(band, [2, 3])) / (W * H);
    return { x0, y0, x1, y1, v0, v1, cover, near, behind, whole: !behind && x0 >= margin && x1 <= W - margin && y0 >= top + margin && y1 <= H * bottom };
  };
  const cx = W / 2, cy = (top + H * 0.9) / 2;
  /** The eye d metres along the start view's line of sight, then across it (sideways, up or down: heading and pitch
   *  kept) until the island's middle is at the middle of the picture: on the window's centre line, halfway between
   *  the words and the fade. */
  const centred = (d) => {
    let eye = add(E0, F, d);
    const rel = [C[0] - eye[0], C[1] - eye[1], C[2] - eye[2]];
    const zc = rel[0] * F[0] + rel[1] * F[1] + rel[2] * F[2];
    if (zc <= 0.02 * size) return null;
    const wpp = (2 * zc * tanH) / H;
    eye = add(eye, R, rel[0] * R[0] + rel[1] * R[1] + rel[2] * R[2]);
    eye = add(eye, U, rel[0] * U[0] + rel[1] * U[1] + rel[2] * U[2] + (cy - H / 2) * wpp);
    // never under the ground
    if (Math.abs(eye[0]) < hw * 1.05 && Math.abs(eye[2]) < hd * 1.05 && eye[1] < ctx.heightAt(eye[0], eye[2]) + 0.02 * size) return null;
    const m = look(eye);
    return m ? { eye, ...m } : null;
  };
  const r2 = (x) => Math.round(x * 100) / 100;
  const start = look(E0);
  // as the first capture framed it: straight back, uncentred, until whole (for the record)
  let was = null;
  {
    const fits = (d) => { const m = look(add(E0, F, d)); return m && m.whole ? m : null; };
    let lo = 0, hi = 0;
    if (!fits(0)) { hi = -size * 0.25; while (!fits(hi) && hi > -size * 40) { lo = hi; hi *= 2; } for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; } }
    const m = fits(hi);
    was = m && { back: r2(-hi), cover: r2(m.cover) };
  }
  // the nearest centred eye with the island whole
  let far = 0;
  while (!(centred(far) || {}).whole && far > -size * 40) far = far === 0 ? -size * 0.25 : far * 2;
  let near = far + size * 0.05;
  while ((centred(near) || {}).whole && near < size * 4) near += size * 0.25;
  for (let k = 0; k < 24; k++) { const mid = (far + near) / 2; if ((centred(mid) || {}).whole) far = mid; else near = mid; }
  const whole = centred(far);
  let d = far, m = whole;
  if (whole.cover < goal) {
    // closer, the ends cropped, until the outline covers goal (or as close as the eye can go)
    let lo = far, hi = far + size * 0.05, got = null;
    for (;;) {
      const c = centred(hi);
      if (!c || c.cover >= goal || hi > size * 4) { if (c && c.cover >= goal) got = { d: hi, m: c }; break; }
      lo = hi;
      hi += size * 0.1;
    }
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2, c = centred(mid);
      if (c && c.cover < goal) lo = mid;
      else { hi = mid; if (c) got = { d: mid, m: c }; }
    }
    if (got) { d = got.d; m = got.m; } else { d = lo; m = centred(lo); }
  }
  pose(m.eye);
  ctx.requestFrame();
  return { d: r2(d), cover: r2(m.cover), whole: r2(whole.cover), wholeD: r2(far), start: start && r2(start.cover), was, top: Math.round(top),
    box: [Math.round(m.x0), Math.round(m.v0), Math.round(m.x1), Math.round(m.v1)], near: Math.round(m.near), behind: m.behind, points: pts.length,
    eye: m.eye.map((x) => r2(x)), heading: p0.heading, pitch: p0.pitch, fov: p0.fov };
})`;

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
const base = opt('base', 'http://127.0.0.1:4728').replace(/\/$/, '');
const only = opt('only', Object.keys(ADDRESS).join(',')).split(',');
const framings = opt('framings', 'wide,tall').split(',').flatMap((x) => (x === 'trip' ? ['trip-b', 'trip-a'] : [x]));
const [LMIN, LMAX] = opt('loop', '7,10').split(',').map(Number);
const X = Number(opt('cross', 0.8));
const WARM = Number(opt('warm', 10));
const SPAN = Number(opt('span', 20));
const CRF = Number(opt('crf', 21));
const PRESET = opt('preset', 'slower');
const GOAL = Number(opt('goal', 0.5));
/** The tall framing of a start view from a line: `line` keeps his eye as it is, `island` frames the island (FRAME). */
const FRAME_LINE = opt('frame', 'line') === 'line';
/** A film over this many bytes is dropped (its still stands in): Wyoming's moving sage at 2x is 6 MB a second at CRF 21. */
const FILM_MAX = Number(opt('film-max', 12)) * 1048576;
/** --film-fit: a loop over FILM_MAX made again under it rather than dropped (encode) */
const FILM_FIT = argv.includes('--film-fit');
const noFilm = flag('no-film');
/** more of the address, e.g. `--extra '&t=0'` (a held island clock: Wyoming's poster at the reveal's moment, the riders' lead horse in the spruce) */
const EXTRA = opt('extra', '');
/** The framings that get a recorded descent (THE DESCENT, above); `none` for none. */
const DESCENT = opt('descent', 'tall').split(',').filter((x) => x && x !== 'none');
const DCRF = Number(opt('descent-crf', 23));
/** A descent over this many MB is encoded again two CRF steps up, to at most DCRF_MAX (a phone asks for it in case). */
const DGOAL = Number(opt('descent-goal', 4.5)) * 1048576;
const DCRF_MAX = Number(opt('descent-crf-max', 29));
/** A descent film over this many bytes is dropped (the page keeps its photograph fade there). */
const DESCENT_MAX = Number(opt('descent-max', 6)) * 1048576;
const descentOnly = flag('descent-only');
/** THE TRIP's CRF (r8-trip's study, October 13: at 1:1 on his 2400 px window the 1920 film at CRF 24 and at 27 look
 *  alike, the 1.25x enlargement being most of what is lost against the source; at 28 to 30 Wyoming's sage and Holy
 *  Cities' railing smear), stepped up one at a time to at most --trip-crf-max while the tallest film would keep a
 *  visitor on a --trip-net Mb/s link waiting more than --trip-wait s before it can play through (its bytes over
 *  (length + wait) x net / 8). */
const TCRF = Number(opt('trip-crf', 24));
const TCRF_MAX = Number(opt('trip-crf-max', 28));
const TNET = Number(opt('trip-net', 20));
const TWAIT = Number(opt('trip-wait', 2.5));
const TSIZES = opt('trip-sizes', TRIP_SIZES.join(',')).split(',').map(Number);
const TASIZES = opt('trip-a-sizes', TRIP_A_SIZES.join(',')).split(',').map(Number);
const work = opt('work', join(tmpdir(), 'fallback-capture'));
opt('fps');
/** the trip's films under another name beside the current (--tag max: trip-max-a, trip-max-b) */
const TAG = opt('tag', '');
const outName = (name) => (TAG && name.startsWith('trip-') ? name.replace('trip-', `trip-${TAG}-`) : name);
/** an HEVC film at the recorded size beside each trip film's H.264 heights */
const TRIP_HEVC = flag('trip-hevc');
/** (--trip-height <CSS px>) the trip's films recorded this tall at 2 (their aspects kept: trip-a 1.7, trip-b 2): 1440 makes
 *  them 2880 device px high, a 5K window's or a 32:9's part of trip-b at 1.0x (trip-cover.mjs) */
const TRIP_H = Number(opt('trip-height', 1200));
if (TRIP_H !== 1200) for (const k of ['trip-a', 'trip-b']) { const f = FRAMINGS[k]; f.w = Math.round((f.w / f.h) * TRIP_H); f.h = TRIP_H; }
/** the HEVC films' heights (device px), those the recording holds: trip.ts takes the smallest that covers the window */
const HEVC_SIZES = [1440, 2160, 2880];
/** (--ss <k>) the trip's films drawn at k times their framing's pixels and each frame scaled down (lanczos): max
 *  detail lets the engine draw past 2 a CSS px (engine.ts), and supersampling stands in for MSAA there */
const SS = Number(opt('ss', 1));
/** Under max detail: each frame drawn again at its own time (a macrotask between, so a fetch or a worker can land) while
 *  the island says it has detail coming (handle.pending), at most 240 times or 20 s (flight-capture.mjs's drain). */
const DRAINS = /[?&]detail=max\b/.test(EXTRA);
const DRAIN = `(async () => { const h = __island.handle, t0 = Date.now(); let k = 0; while (k < 240 && Date.now() - t0 < 20000 && h.pending && h.pending() > 0) { await new Promise((r) => setTimeout(r, k < 4 ? 0 : 20)); h.ctx.requestFrame(); __fc.step(0); k++; } return k; })()`;
mkdirSync(work, { recursive: true });

// THE GPU'S QUIET (timing-lock.sh quiet): a run is one Chrome for many minutes, so cdp.mjs's wait at a launch is not
// enough. Before each island's framing, while the lock's holder has quiet set, this run closes its Chrome, waits for
// the quiet to end (at most QUIET_MAX), and starts a new one; a timing that begins mid-framing waits for that framing
// to end (its bench retries while another headless Chrome is alive).
const QUIET_FILE = (() => {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return join(dirname(common), 'tools', 'page-checks', '.timing-lock', 'quiet');
  } catch { return null; }
})();
const QUIET_MAX = 30 * 60 * 1000;
// --relens: THE TRIP's lens made again from each overscan film's recorded frames (fallback.json), no capture (for a
// change to tripLens; the films stay as they are)
if (flag('relens')) {
  const mp = join(SITE, 'src/islands/page/fallbacks.json');
  const man = JSON.parse(readFileSync(mp, 'utf8'));
  for (const id of only) {
    const dp = join(SITE, 'public/_islands', id, 'fallback', 'fallback.json');
    if (!existsSync(dp)) continue;
    const det = JSON.parse(readFileSync(dp, 'utf8'));
    for (const name of ['trip-a', 'trip-b']) {
      const dd = det[name]?.descent;
      if (!dd?.per || !man.islands[id]?.[name]) continue;
      if (!dd.lens) {
        // a colour's film: its frames' progress only
        man.islands[id][name].steps = dd.steps = stepsOf({ per: dd.per, frames: dd.frames });
        console.log(`${id} ${name}: steps ${JSON.stringify(dd.steps)}`);
        continue;
      }
      dd.lens = tripLens({ per: dd.per, frame: { whole: dd.lens.photo, position: dd.lens.at }, frames: dd.frames }, FRAMINGS[name], dd.lens.t);
      man.islands[id][name].lens = (({ fit, ...l }) => l)(dd.lens);
      console.log(`${id} ${name}: lens t ${dd.lens.t}${dd.lens.ts ? ` moving (${dd.lens.ts.length} keys, ${Math.min(...dd.lens.ts)} to ${Math.max(...dd.lens.ts)})` : ''}, u1 ${dd.lens.u1.join(' ')}, fit ${dd.lens.fit}`);
    }
    writeFileSync(dp, JSON.stringify(det, null, 1) + '\n');
  }
  writeFileSync(mp, JSON.stringify(man, null, 2) + '\n');
  process.exit(0);
}
let chrome = await launch({ width: 1440, height: 900, dpr: 2, prefix: 'fallback-' });
let page = chrome.page;
const problems = [];
const watch = (d) => {
  if (d.method === 'Runtime.exceptionThrown') {
    problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
  } else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
    problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  }
};
page.on(watch);
await page.send('Page.enable');
await page.send('Runtime.enable');
/** While a timing has quiet set: this run's Chrome closed until it ends, then a new one. */
async function yieldToQuiet() {
  if (!QUIET_FILE || !existsSync(QUIET_FILE)) return;
  console.error('fallback-capture: a timing has the GPU (timing-lock.sh quiet); this run waits');
  await chrome.close();
  for (let t = 0; t < QUIET_MAX && existsSync(QUIET_FILE); t += 2000) await sleep(2000);
  chrome = await launch({ width: 1440, height: 900, dpr: 2, prefix: 'fallback-' });
  page = chrome.page;
  page.on(watch);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
}

/** The island's page at a framing, up and settled (and framed, for the tall one); returns what the page says. */
async function load(id, f, keep = null) {
  await page.send('Emulation.setDeviceMetricsOverride', { width: f.w, height: f.h, deviceScaleFactor: f.dpr * (f.only === 'descent' ? SS : 1), mobile: false });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: f.touch, maxTouchPoints: f.touch ? 5 : 1 });
  const css = `[data-void]{opacity:0!important;transition:none!important}${f.css}`;
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `${SHIM}(() => {
      const add = () => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; (document.head || document.documentElement).appendChild(s); };
      if (document.documentElement) add();
      else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true });
    })();`,
  });
  const url = `${base}${ISLANDS_HREF}?island=${id}${ADDRESS[id]}&live=1&tier=0${f.overscan ? `&overscan=${f.overscan.join(',')}` : ''}${EXTRA}`;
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
  // the ground's detail windows land a few frames after the reveal (Sand to sea's cape relief, islands-load-r8,
  // October 13): on until their list has held still for a second, at most 8 s more
  let windows = null;
  for (let i = 0, still = 0; i < 80 && still < 10; i++) {
    const w = await page.ev('JSON.stringify(window.__island && __island.info ? (__island.info() || {}).ground?.windows ?? null : null)').catch(() => null);
    still = w === windows ? still + 1 : 0;
    windows = w;
    await sleep(100);
  }
  if (windows && windows !== 'null' && windows !== '[]') console.log(`${id}: the ground's detail windows ${windows}`);
  let framed = null;
  const fromLine = await page.ev('__island.handle.ctx.rig.fromLine');
  if (f.frame && fromLine && FRAME_LINE) {
    // his start view as it is (the eye, heading, pitch and lens of his line)
    framed = await page.ev(`(() => { const p = __island.pose(); return { line: __island.handle.ctx.rig.line(), eye: p.eye.map((x) => Math.round(x * 100) / 100), heading: p.heading, pitch: p.pitch, fov: p.fov }; })()`);
  } else if (f.frame) {
    framed = await page.ev(`${FRAME}(${GOAL}, 0.86, 10)`);
    if (framed?.__error) throw new Error(`${id}: the framing failed: ${framed.__error}`);
    // --descent-only: the eye the loop film was made at (its fallback.json), and how far today's framing is from it
    if (keep?.eye) {
      const off = Math.hypot(...keep.eye.map((v, k) => v - framed.eye[k]));
      await page.ev(`(() => { __island.setPose(${JSON.stringify({ eye: keep.eye, heading: keep.heading, pitch: keep.pitch, ...(keep.fov ? { fov: keep.fov } : {}) })}); __island.handle.ctx.requestFrame(); })()`);
      framed = { ...keep, today: { eye: framed.eye, heading: framed.heading, pitch: framed.pitch, off: Math.round(off * 100) / 100 } };
    }
    await sleep(1500);
  }
  const said = await page.ev(`(() => {
    const r = document.documentElement.style, h = window.__island && __island.handle;
    return { ink: r.getPropertyValue('--ink') || null, muted: r.getPropertyValue('--ink-muted') || null,
      colour: h && h.ctx.def.descent ? h.ctx.def.descent.colour || null : null, tier: h ? h.ctx.governor.tier : null };
  })()`);
  return { url, upMs, moved: s.moved, framed, ...said };
}

const shot = async (fmt) => Buffer.from((await page.send('Page.captureScreenshot', fmt)).data, 'base64');

/** Run the island on the stepped clock: `warm` seconds unrecorded, then `span` seconds, a JPEG a frame into `seq`. */
async function record(seq) {
  rmSync(seq, { recursive: true, force: true });
  mkdirSync(seq, { recursive: true });
  await startClock();
  const step = STEP;
  let idle = 0;
  for (let i = 0; i < Math.round(WARM * 6); i++) await page.ev('(() => { let n = 0; for (let k = 0; k < 10; k++) n += __fc.step(1000 / 60); return n; })()');
  const n = Math.round(SPAN * FPS);
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    if (!(await page.ev(step))) idle++;
    writeFileSync(join(seq, `${String(i).padStart(5, '0')}.jpg`), await shot({ format: 'jpeg', quality: 95 }));
  }
  return { frames: n, msPerFrame: Math.round((Date.now() - t0) / n), stepsWithoutCallbacks: idle };
}

const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const r1 = (x) => Math.round(x * 10) / 10;
const r3 = (x) => Math.round(x * 1000) / 1000;

/** Small grey thumbnails of every frame: { px: Float32Array[], luma: number[] }. */
async function thumbs(seq, n) {
  const px = [];
  const luma = [];
  for (let i = 0; i < n; i++) {
    const { data } = await sharp(join(seq, `${String(i).padStart(5, '0')}.jpg`)).resize(64, 40, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true });
    const a = Float32Array.from(data);
    px.push(a);
    luma.push(a.reduce((s, v) => s + v, 0) / a.length);
  }
  return { px, luma };
}

/** The loop's cut: first frame i, last j (exclusive), a crossfade of `a` frames: the pair whose crossfades match best. */
function cutLoop(t, a) {
  const n = t.px.length;
  const lmin = Math.round(LMIN * FPS);
  const lmax = Math.round(LMAX * FPS);
  let best = null;
  for (let L = lmin; L <= lmax; L++) {
    // d[p]: how unlike frame p and frame p + L are
    const d = [];
    for (let p = 0; p + L < n; p++) {
      const u = t.px[p];
      const v = t.px[p + L];
      let s = 0;
      for (let k = 0; k < u.length; k++) s += Math.abs(u[k] - v[k]);
      d.push(s / u.length + 3 * Math.abs(t.luma[p] - t.luma[p + L]));
    }
    for (let i = 0; i + L + a <= n; i++) {
      let s = 0;
      for (let k = 0; k < a; k++) s += d[i + k];
      s /= a;
      if (!best || s < best.score) best = { i, j: i + L, score: s };
    }
  }
  // the same measure for the first capture's way (the first 8 s, 1 s crossfade), for the record
  const L8 = Math.round(8 * FPS);
  let first = 0;
  for (let k = 0; k < FPS; k++) {
    const u = t.px[k];
    const v = t.px[k + L8];
    let s = 0;
    for (let m = 0; m < u.length; m++) s += Math.abs(u[m] - v[m]);
    first += s / u.length + 3 * Math.abs(t.luma[k] - t.luma[k + L8]);
  }
  return { ...best, score: r1(best.score), fixed8: r1(first / FPS), seconds: r1((best.j - best.i) / FPS) };
}

/** One crossfade frame: `tail` (weight 1 - w) into `head` (weight w), keeping the detail's contrast. A plain mix of
 *  two unlike frames halves the contrast of everything fine that differs between them (the foam thins, the aurora's
 *  rays dim, the sage greys) at its middle. Here only the broad picture (a blur of `sigma` device px) is mixed
 *  plainly; the detail above it (each frame less its blur) is mixed and divided by sqrt((1 - w)^2 + w^2), which
 *  keeps its spread as one frame's (variance-preserving blending: E. Heitz and F. Neyret, "High-Performance
 *  By-Example Noise using a Histogram-Preserving Blending Operator", HPG 2018). */
async function mixFrame(tailFile, headFile, w, sigma, outFile) {
  const raw = (f, blur) => (blur ? sharp(f).blur(sigma) : sharp(f)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [A, B, lA, lB] = await Promise.all([raw(tailFile, false), raw(headFile, false), raw(tailFile, true), raw(headFile, true)]);
  const k = 1 / Math.sqrt((1 - w) ** 2 + w ** 2);
  const out = Buffer.alloc(A.data.length);
  const a = A.data, b = B.data, la = lA.data, lb = lB.data;
  for (let n = 0; n < out.length; n++) {
    const v = (1 - w) * la[n] + w * lb[n] + ((1 - w) * (a[n] - la[n]) + w * (b[n] - lb[n])) * k;
    out[n] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }
  await sharp(out, { raw: { width: A.info.width, height: A.info.height, channels: A.info.channels } }).jpeg({ quality: 97, chromaSubsampling: '4:4:4' }).toFile(outFile);
}

/** Encode the loop: frames i..j-1 of seq, the a frames from j crossfaded (mixFrame) into the a frames from i. The
 *  clip's frames from j follow its frame j - 1, the loop's last; its frames from i run on into frame i + a, the loop's
 *  next: no frame of the loop is ever far from its neighbours. */
async function encode(seq, cut, a, outFile, sigma) {
  const L = cut.j - cut.i;
  const loop = `${seq}-loop`;
  rmSync(loop, { recursive: true, force: true });
  mkdirSync(loop, { recursive: true });
  const src = (k) => join(seq, `${String(k).padStart(5, '0')}.jpg`);
  const dst = (k) => join(loop, `${String(k).padStart(5, '0')}.jpg`);
  for (let k = 0; k < L; k++) {
    if (k < a) await mixFrame(src(cut.j + k), src(cut.i + k), k / a, sigma, dst(k));
    else symlinkSync(src(cut.i + k), dst(k));
  }
  let out = { ...x264(join(loop, '%05d.jpg'), outFile, CRF), crf: CRF };
  // --film-fit (November 22, the launch walk: Sand to sea's wide at 41 MB and Australia's at 99 MB are over Pages' 25
  // MiB, no media host serves them, so a computer that cannot run the island live got the still): a loop over
  // --film-max is made again at the least CRF, in half steps, that brings it under (bytes about halve every 6 CRF),
  // where without it the film is dropped
  if (FILM_FIT && out.bytes > FILM_MAX) {
    // the next CRF from the last two sizes' slope (log bytes against CRF; 6 CRF a halving to begin), the gap then
    // closed to half a CRF
    let over = CRF, under = null, pts = [[CRF, Math.log2(out.bytes)]];
    for (let k = 0; k < 10 && (under === null || under - over > 0.5); k++) {
      const [c1, l1] = pts[pts.length - 1], [c0, l0] = pts.length > 1 ? pts[pts.length - 2] : [c1 - 6, l1 + 1];
      const per = c1 !== c0 && l0 !== l1 ? (c1 - c0) / (l0 - l1) : 6;
      let next = Math.round((c1 + Math.min(12, Math.max(-12, per * (l1 - Math.log2(FILM_MAX * 0.97))))) * 2) / 2;
      next = Math.max(next, over + 0.5);
      if (under !== null) next = Math.min(next, under - 0.5);
      const r = x264(join(loop, '%05d.jpg'), outFile, next);
      console.log(`${outFile}: ${(r.bytes / 1048576).toFixed(2)} MiB at CRF ${next}`);
      pts.push([next, Math.log2(r.bytes)]);
      if (r.bytes > FILM_MAX) over = next; else if (under === null || next < under) { under = next; out = { ...r, crf: next }; }
    }
    if (under !== null && statSync(outFile).size !== out.bytes) out = { ...x264(join(loop, '%05d.jpg'), outFile, under), crf: under };
  }
  rmSync(loop, { recursive: true, force: true });
  return out;
}

/** A numbered JPEG sequence to H.264 at `crf`: the loop's and the descent's settings. */
function x264(pattern, outFile, crf, height = 0) {
  const t0 = Date.now();
  // a height: the frames scaled to it first (lanczos, 2:1 kept), the trip's sizes
  const fit = height ? `scale=-2:${height}:flags=lanczos,` : '';
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', pattern, '-vf', `${fit}format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-preset', PRESET, '-crf', String(crf), '-profile:v', 'high', ...(height ? ['-level:v', FPS > 30 ? '5.2' : '5.1'] : []), '-pix_fmt', 'yuv420p',
    // the colour as the stills have it: BT.709 matrix and primaries, limited range, and the sRGB transfer, written
    // into the stream itself (the -color_ options alone are overridden by the filter's frames). With the transfer
    // unstated (or BT.709) Chrome converts it to sRGB and the film shows 5 to 9 levels brighter than its still.
    '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=13:matrix_coefficients=1:video_full_range_flag=0',
    '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-r', String(FPS), outFile]);
  return { bytes: statSync(outFile).size, encodeS: Math.round((Date.now() - t0) / 1000) };
}

const even = (x) => 2 * Math.round(x / 2);
/** (--trip-hevc) A numbered JPEG sequence to HEVC at its own size (x265 Main, hvc1) at `crf`, each frame's sRGB to the
 *  curve Chrome on a Mac shows a BT.709 HEVC film through (gamma 1.961: wyfilm-capture.mjs, THE TONE), so it lands on
 *  the page's own picture. Returns what trip.ts needs: the file, its size, bytes and the codec string it asks about.
 *  site/src/islands/page/trip-tone.ts assumes this encode (BT.709, transfer and primaries unstated, the 1.961 tone): a
 *  change to these films' tags or tone must retire that filter, or the trip will be lifted twice. */
function x265(pattern, outFile, w, h, crf) {
  const t0 = Date.now();
  const E = 'if(lte(val/65535\\,0.04045)\\,val/65535/12.92\\,pow((val/65535+0.055)/1.055\\,2.4))';
  const tone = `65535*pow(${E}\\,1/1.961)`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', pattern,
    '-vf', `scale=${w}:${h}:flags=lanczos,format=rgb48le,lutrgb=r='${tone}':g='${tone}':b='${tone}',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx265', '-preset', 'slow', '-crf', String(crf), '-tag:v', 'hvc1', '-x265-params', `log-level=error:keyint=${FPS * 4}:no-sao=1:psy-rd=2.5:psy-rdoq=4.0:aq-mode=3`,
    '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-an', '-movflags', '+faststart', outFile]);
  const px = w * h, hl = px <= 2228224 ? 123 : px <= 8912896 ? 153 : 183;
  return { file: outFile.split('/').pop(), w, h, bytes: statSync(outFile).size, crf, mime: `video/mp4; codecs="hvc1.1.6.L${hl}.B0"`, encodeS: Math.round((Date.now() - t0) / 1000) };
}

/** The island's own Enter, recorded on the stepped clock from the eye as it stands (THE DESCENT, above): frame 0 the
 *  eye before the press, then each frame of the flight (two 1/60 s steps a frame), then HOLD frames of his photograph
 *  as the engine cuts to it. Where the flight has landed and the photograph is still decoding (the last 3D frame
 *  held, the manual's DESCENT, THE CUT), the clock steps on in real time unrecorded until the cut. Returns the
 *  frames and what the window showed at the end (handle.arrival, and the photograph's pixel size). */
const HOLD = 2;
/** With `lens` (THE TRIP's overscan films): no hold frames (trip.ts lays the photograph itself), and each frame's
 *  progress and the lens's window (the rig's own, tangents), the start's lens, and his photograph's whole frame in
 *  tangents about his principal point as the engine's cut computes it (engine.ts, cutFrame), for trip.ts. */
async function recordDescent(seq, id, running, lens = false, lensFrame = null) {
  rmSync(seq, { recursive: true, force: true });
  mkdirSync(seq, { recursive: true });
  if (!running) {
    await startClock();
    for (let i = 0; i < 12; i++) await page.ev('(() => { for (let k = 0; k < 10; k++) __fc.step(1000 / 60); })()');
  }
  const step = STEP;
  let n = 0;
  const put = async () => {
    const file = join(seq, `${String(n++).padStart(5, '0')}.jpg`);
    const buf = await shot({ format: 'jpeg', quality: 95 });
    // (--ss: drawn at SS times the framing's pixels, scaled down to them)
    if (lens && SS > 1) await sharp(buf).resize(Math.round(lensFrame.w * lensFrame.dpr), Math.round(lensFrame.h * lensFrame.dpr), { kernel: 'lanczos3' }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(file);
    else writeFileSync(file, buf);
  };
  await page.ev(step);
  if (DRAINS) await page.ev(DRAIN);
  await put();
  const per = [];
  // tf: the field of view the rig eases the window from on this frame (camera.ts, flownFrame): the press's (fov0), or
  // an island's own path's as it flies (flyCustom)
  const look = `(() => { const h = __island.handle, r = h.ctx.rig, f = r.path, b = r.flown && f ? r.flown.bounds : null, m = h.ctx.camera.matrixWorld.elements;
    return { p: h.ctx.descent, b: b ? [...b] : null, eye: [m[12], m[13], m[14]], fwd: [-m[8], -m[9], -m[10]], fov: h.ctx.camera.fov, tf: f ? (f.custom ? r.flown.fov : f.fov0) : null }; })()`;
  if (lens) per.push(await page.ev(look));
  const go = await page.ev(`(() => {
    const h = __island.handle;
    if (!h.descend) return { none: true };
    const [pid, w, ht] = (document.querySelector('[data-room-words="${id}"]')?.dataset.cover ?? '').split(' ');
    // his photograph's whole frame in tangents, as engine.ts's cutFrame finds it (the def's photo, else the room's cover)
    const d = h.ctx.def.descent || {}, ph0 = d.photo || null;
    const size = ph0 && ph0.size ? ph0.size : (pid ? [Number(w), Number(ht)] : null);
    let frame = null;
    if (size) {
      const k = ph0 && ph0.k ? ph0.k : size[1] / 2 / Math.tan(((d.fov ?? h.ctx.camera.fov ?? 32) * Math.PI) / 360);
      const c = ph0 && ph0.centre ? ph0.centre : [size[0] / 2, size[1] / 2];
      frame = { whole: [-c[0] / k, (size[0] - c[0]) / k, (c[1] - size[1]) / k, c[1] / k], position: (ph0 && ph0.position) || [0.5, 0.5] };
    }
    window.__fcFrame = frame;
    window.__fcLanded = false;
    h.descend(pid ? { id: pid, size: [Number(w), Number(ht)] } : undefined).then(() => { window.__fcLanded = true; });
    return { cover: pid || null };
  })()`);
  if (go?.none || go?.__error) return { none: true, why: go?.__error ?? 'no descent' };
  const t0 = Date.now();
  let held = 0;
  let arrival = null;
  for (let i = 0; i < 60 * 30; i++) {
    await quietPause(); // (a timing on the GPU: nothing drawn until it ends; the clock is stepped)
    await page.ev(step);
    if (DRAINS) await page.ev(DRAIN);
    const st = await page.ev(`(() => { const h = __island.handle; const a = h.arrival ? h.arrival() : null;
      const img = a && a.src ? [...document.querySelectorAll('img')].find((m) => m.src.endsWith(a.src)) : null;
      return { p: h.ctx.descent, a, size: img ? [img.naturalWidth, img.naturalHeight] : null, landed: window.__fcLanded }; })()`);
    if (st.a) {
      arrival = { ...st.a, size: st.size };
      for (let k = 0; k < (lens ? 0 : HOLD); k++) await put();
      break;
    }
    if (st.p >= 1) {
      // landed, the photograph decoding: the last 3D frame holds; nothing recorded
      held++;
      await sleep(40);
      continue;
    }
    if (lens) per.push(await page.ev(look));
    await put();
  }
  const out = { frames: n, seconds: r1(n / FPS), heldSteps: held, msPerFrame: Math.round((Date.now() - t0) / n), arrival };
  if (lens) out.per = per, out.frame = await page.ev('window.__fcFrame');
  return out;
}

/** THE TRIP's lens for trip.ts, from an overscan film's frames (recordDescent with `lens`): his photograph's whole frame
 *  and its crop position, the last frame's window u1 (the engine's overscan, from them: the union of the crops at
 *  `overscan` lo and hi, grown about its middle to the film's aspect A), and the start's half-height tangent t (its
 *  window [-t A, t A, -t, t]). The camera eases its window from the start's to u1 by glide(progress) (camera.ts,
 *  flownFrame); an island that flies its own path (High places, Wyoming) eases its lens's field of view along it, so t
 *  moves frame by frame: then `ts`, t at every TK-th frame (and the last), read back from the rig's own window on each
 *  frame. The rig's window on every frame is checked against that model: the worst miss, as a share of the window's
 *  height, is `fit`. Frame 0 (the press) has no window of its own: t there is the camera's field of view (`t0`, or
 *  per[0].fov). */
function tripLens(d, f, t0 = null) {
  const A = f.w / f.h;
  const per = d.per;
  const glide = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * c * (c * (c * 6 - 15) + 10); };
  if (!per[per.length - 1].b || !d.frame) return null;
  const [L, R, B, T] = d.frame.whole;
  const at = d.frame.position;
  const crop = (a) => {
    const W = R - L, H = T - B;
    const w = W / H > a ? H * a : W, h = W / H > a ? H : W / a;
    const x0 = L + (W - w) * at[0], top = T - (H - h) * at[1];
    return [x0, x0 + w, top - h, top];
  };
  const [u, v] = [crop(f.overscan[0]), crop(f.overscan[1])];
  const b = [Math.min(u[0], v[0]), Math.max(u[1], v[1]), Math.min(u[2], v[2]), Math.max(u[3], v[3])];
  const gx = (b[1] - b[0]) / (b[3] - b[2]) < A ? ((b[3] - b[2]) * A - (b[1] - b[0])) / 2 : 0;
  const gy = gx ? 0 : ((b[1] - b[0]) / A - (b[3] - b[2])) / 2;
  const u1 = [b[0] - gx, b[1] + gx, b[2] - gy, b[3] + gy];
  const tStart = t0 ?? Math.tan((per[0].fov * Math.PI) / 360);
  // t on each frame: from the field of view the rig eased from (tf), else read back from the window's top edge
  // (b_top = (1 - e) t + e u1_top; the windows are kept to 1e-5, so only where e < 0.9, and held after)
  const tn = [tStart];
  for (let n = 1; n < per.length; n++) {
    const e = glide(per[n].p);
    if (per[n].tf) tn.push(Math.tan((per[n].tf * Math.PI) / 360));
    else tn.push(per[n].b && e < 0.9 ? (per[n].b[3] - e * u1[3]) / (1 - e) : tn[n - 1]);
  }
  const moves = tn.some((x) => Math.abs(x - tStart) > (per[1]?.tf ? 1e-6 : 5e-3));
  const keys = [];
  for (let n = 0; n < tn.length; n += TK) keys.push(tn[n]);
  if ((tn.length - 1) % TK) keys.push(tn[tn.length - 1]);
  const tAt = (n) => {
    if (!moves) return tStart;
    const k = n / TK, i = Math.min(Math.floor(k), keys.length - 2);
    const j = i + 1, nj = Math.min(j * TK, tn.length - 1), ni = i * TK;
    return keys[i] + ((keys[j] - keys[i]) * (n - ni)) / Math.max(1, nj - ni);
  };
  let fit = 0;
  for (let n = 1; n < per.length; n++) {
    const q = per[n];
    if (!q.b) continue;
    const e = glide(q.p), t = tAt(n);
    const m = [-t * A, t * A, -t, t].map((x, i) => x + (u1[i] - x) * e);
    for (let i = 0; i < 4; i++) fit = Math.max(fit, Math.abs(q.b[i] - m[i]) / (2 * tStart));
  }
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  return { t: r6(tStart), ...(moves ? { ts: keys.map(r6), tk: TK } : {}), u1: u1.map(r6), photo: d.frame.whole.map(r6), at, ...stepsOf(d), fit: Math.round(fit * 1e5) / 1e5 };
}
/** Each frame's progress (frame 0 the press, at 0): p1 + (n - 1) dp where they fall on a line, else listed; n frames. */
function stepsOf(d) {
  // the line through them (least squares: fallback.json keeps them to 1e-3 before r9-trip's second run), where every
  // one lies within 6e-4 of it
  const ps = d.per.slice(1).map((q) => q.p);
  const m = ps.length;
  const mi = (m - 1) / 2;
  const mp = ps.reduce((a, x) => a + x, 0) / Math.max(1, m);
  let sxy = 0, sxx = 0;
  ps.forEach((x, i) => { sxy += (i - mi) * (x - mp); sxx += (i - mi) ** 2; });
  const dp = sxx ? sxy / sxx : 0;
  const p1 = mp - dp * mi;
  const line = m > 1 && ps.every((x, i) => Math.abs(x - (p1 + i * dp)) < 6e-4);
  ps[0] = line ? p1 : ps[0];
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  return { ...(line ? { p1: r6(ps[0] ?? 0), dp: r6(dp) } : { ps: ps.map((x) => Math.round(x * 1e4) / 1e4) }), n: d.frames };
}

/** SSIM (All) of image file a against image file b, by ffmpeg (which prints it on stderr). */
const ssimOf = (a, b) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', a, '-i', b, '-lavfi', 'ssim', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /All:([0-9.]+)/.exec(r.stderr ?? '');
  if (!m) throw new Error(`no SSIM for ${a}: ${(r.stderr ?? '').slice(-300)}`);
  return Number(m[1]);
};

/** The three stills from the reference frame (PNG), each at the lowest quality whose SSIM against it reaches `want`
 *  (a bisection on whole qualities), then lower while over STILL_MAX. */
async function stills(refPng, dir, name, want) {
  const tmp = join(work, `q-${name}.png`);
  const one = async (ext, make, lo, hi) => {
    const at = async (q) => {
      const buf = await make(sharp(refPng), q).toBuffer();
      await sharp(buf).png().toFile(tmp);
      return { buf, q, ssim: ssimOf(tmp, refPng) };
    };
    let pick = await at(hi);
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const e = await at(mid);
      if (e.ssim >= want) {
        pick = e;
        hi = mid;
      } else lo = mid + 1;
    }
    let short = false;
    while (pick.buf.length > STILL_MAX && pick.q > 30) {
      pick = await at(pick.q - 4);
      short = true;
    }
    writeFileSync(join(dir, `${name}.${ext}`), pick.buf);
    return { bytes: pick.buf.length, q: pick.q, ssim: r3(pick.ssim), ...(short ? { short } : {}) };
  };
  return {
    avif: await one('avif', (s, q) => s.avif({ quality: q, effort: 6 }), 30, 90),
    webp: await one('webp', (s, q) => s.webp({ quality: q, effort: 6 }), 40, 95),
    jpg: await one('jpg', (s, q) => s.jpeg({ quality: q, mozjpeg: true }), 40, 95),
  };
}
/** The poster at each of POSTER_SIZES from the frame (4800 x 2400 PNG): poster-<h>.avif at the lowest quality whose SSIM
 *  against the frame at that size reaches `want` (under POSTER_MAX), and poster-1200.jpg likewise; the old single
 *  poster.{avif,webp,jpg} removed. */
async function posterStills(refPng, dir, want, id) {
  const k = POSTER_MAX_K[id] ?? 1;
  for (const ext of ['avif', 'webp', 'jpg']) rmSync(join(dir, `poster.${ext}`), { force: true });
  const out = {};
  for (const h of POSTER_SIZES) {
    const ref = join(work, `poster-ref-${h}.png`);
    const meta = await sharp(refPng).metadata();
    if (meta.height === h) await sharp(refPng).png().toFile(ref);
    else await sharp(refPng).resize(2 * h, h, { kernel: 'lanczos3' }).png().toFile(ref);
    const tmp = join(work, `q-poster-${h}.png`);
    const one = async (ext, make, lo, hi, cap) => {
      const at = async (q) => {
        const buf = await make(sharp(ref), q).toBuffer();
        await sharp(buf).png().toFile(tmp);
        return { buf, q, ssim: ssimOf(tmp, ref) };
      };
      let pick = await at(hi);
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        const e = await at(mid);
        if (e.ssim >= want) {
          pick = e;
          hi = mid;
        } else lo = mid + 1;
      }
      let short = false;
      while (pick.buf.length > cap && pick.q > 30) {
        pick = await at(pick.q - 4);
        short = true;
      }
      writeFileSync(join(dir, `poster-${h}.${ext}`), pick.buf);
      return { bytes: pick.buf.length, q: pick.q, ssim: r3(pick.ssim), ...(short ? { short } : {}) };
    };
    out[h] = { avif: await one('avif', (s, q) => s.avif({ quality: q, effort: 6 }), 40, 90, POSTER_MAX[h] * k) };
    if (h === POSTER_SIZES[0]) out[h].jpg = await one('jpg', (s, q) => s.jpeg({ quality: q, mozjpeg: true }), 60, 95, POSTER_MAX[h] * 1.5 * k);
  }
  return out;
}
const kb = (e) => `${(e.bytes / 1024).toFixed(0)} KB q${e.q} ssim ${e.ssim}${e.short ? ' (cap)' : ''}`;
const kbStill = (st) =>
  st.avif ? `still avif ${kb(st.avif)}, webp ${kb(st.webp)}, jpg ${kb(st.jpg)}` : 'poster ' + Object.entries(st).map(([h, e]) => `${h}: avif ${kb(e.avif)}${e.jpg ? `, jpg ${kb(e.jpg)}` : ''}`).join('; ');

const manifestPath = join(SITE, 'src/islands/page/fallbacks.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { made: null, islands: {} };
const made = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16); // local time
for (const id of only) {
  if (!(id in ADDRESS)) throw new Error(`unknown island ${id}`);
  const dir = join(SITE, 'public/_islands', id, 'fallback');
  mkdirSync(dir, { recursive: true });
  const detailPath = join(dir, 'fallback.json');
  const detail = existsSync(detailPath) ? JSON.parse(readFileSync(detailPath, 'utf8')) : {};
  const entry = manifest.islands[id] ?? {};
  for (const name of framings) {
    const f = FRAMINGS[name];
    if (!f) throw new Error(`unknown framing ${name}`);
    await yieldToQuiet();
    const t0 = Date.now();
    const was = detail[outName(name)] ?? {};
    const said = await load(id, f, descentOnly ? was.framed : null);
    /** THE TRIP's framing: its descent alone (no loop, no still), from the eye as loaded */
    const tripOnly = f.only === 'descent';
    const sizesT = f.sizes === 'a' ? TASIZES : TSIZES;
    let still = was.still;
    let tiny = null;
    let mov = was.film ?? null;
    if (descentOnly || tripOnly) {
      // the loop and its still as they are
    } else if (noFilm) {
      // at max detail (the poster, Jack, October 29: the loading frame at full resolution): on the stepped clock, two seconds run, then drawn again until nothing says detail is coming
      if (DRAINS) {
        await startClock();
        for (let i = 0; i < 12; i++) await page.ev('(() => { for (let k = 0; k < 10; k++) __fc.step(1000 / 60); })()');
        await page.ev(STEP);
        console.log(`${id} ${name}: drained ${await page.ev(DRAIN)} times, ${await page.ev('__island.handle.pending ? __island.handle.pending() : 0')} still pending`);
      }
      const png = join(work, `${id}-${name}.png`);
      writeFileSync(png, await shot({ format: 'png' }));
      still = name === 'poster' ? await posterStills(png, dir, f.want, id) : await stills(png, dir, name, f.want ?? was.film?.ssim0 ?? 0.97);
      // the poster's own first paint: a 48 x 24 sketch, inline in the page (islands.astro), blurred until the still comes
      if (name === 'poster') tiny = `data:image/webp;base64,${(await sharp(png).resize(48, 24).webp({ quality: 50 }).toBuffer()).toString('base64')}`;
    } else {
      const seq = join(work, `seq-${id}-${name}`);
      const rec = await record(seq);
      const t = await thumbs(seq, rec.frames);
      const a = Math.round(X * FPS);
      const cut = cutLoop(t, a);
      const file = join(dir, `${name}.mp4`);
      const enc = await encode(seq, cut, a, file, 3 * f.dpr);
      // the reference: the frame the loop opens on, and the film's own first frame, as PNG
      const ref = join(work, `${id}-${name}.png`);
      const f0 = join(work, `${id}-${name}-film0.png`);
      await sharp(join(seq, `${String(cut.j).padStart(5, '0')}.jpg`)).png().toFile(ref);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-frames:v', '1', f0]);
      const ssim0 = r3(ssimOf(f0, ref));
      still = await stills(ref, dir, name, ssim0);
      // the loop's brightness: through the crossfade against the rest, and at the seam
      const lum = [];
      for (let k = 0; k < cut.j - cut.i; k++) lum.push(k < a ? t.luma[cut.j + k] * (1 - k / a) + t.luma[cut.i + k] * (k / a) : t.luma[cut.i + k]);
      const span = (arr) => r1(Math.max(...arr) - Math.min(...arr));
      mov = { bytes: enc.bytes, crf: enc.crf, preset: PRESET, seconds: cut.seconds, cross: X, loop: 'crossfade at matched frames, detail kept', fps: FPS, size: [f.w * f.dpr, f.h * f.dpr], cut: { from: cut.i, to: cut.j, score: cut.score, fixed8: cut.fixed8, warm: WARM }, lumaRange: span(lum), ssim0, record: rec, encodeS: enc.encodeS };
      if (!existsSync(join(work, 'keep'))) rmSync(seq, { recursive: true, force: true });
      // a film too heavy for a page at this CRF is not kept: the island shows its still
      if (mov.bytes > FILM_MAX) {
        rmSync(file, { force: true });
        mov.dropped = `over ${FILM_MAX / 1048576} MB`;
      }
    }
    // the descent, from the eye the loop film holds (THE DESCENT, above)
    let desc = was.descent ?? null;
    let hevcOf = null;
    let firstOf = null;
    const dfile = join(dir, `${name}-descent.mp4`);
    const tfile = (h) => join(dir, `${outName(name)}-${h}.mp4`);
    if (DESCENT.includes(name) || tripOnly) {
      const dseq = join(work, `dseq-${id}-${name}`);
      const d = await recordDescent(dseq, id, !noFilm && !descentOnly && !tripOnly, !!f.overscan, f);
      if (d.none || !(d.arrival?.photo || d.arrival?.colour)) {
        if (tripOnly) for (const h of sizesT) rmSync(tfile(h), { force: true });
        else rmSync(dfile, { force: true });
        desc = { made, dropped: d.why ?? `the descent ended on ${JSON.stringify(d.arrival)}` };
      } else if (tripOnly) {
        // THE TRIP: one film a height, at TCRF, none dropped (the page asks for one on a hand's intent only)
        const sizes = {};
        let encodeS = 0;
        const top = Math.max(...sizesT);
        const budget = Math.round(((d.seconds + TWAIT) * TNET * 1e6) / 8);
        let crf = TCRF;
        let enc = x264(join(dseq, '%05d.jpg'), tfile(top), crf, top);
        encodeS += enc.encodeS;
        while (enc.bytes > budget && crf < TCRF_MAX) {
          enc = x264(join(dseq, '%05d.jpg'), tfile(top), ++crf, top);
          encodeS += enc.encodeS;
        }
        sizes[top] = enc.bytes;
        for (const h of sizesT) {
          if (h === top) continue;
          const e = x264(join(dseq, '%05d.jpg'), tfile(h), crf, h);
          sizes[h] = e.bytes;
          encodeS += e.encodeS;
        }
        // (--trip-hevc) HEVC at the recorded size and at each of HEVC_SIZES under it, for a browser that plays it (trip.ts)
        // (the lowest CRF from 22, in steps of 3, whose film is no heavier than 1.4 times the tallest H.264's, its pixels
        // being 1.3 to 1.6 times as many: Wyoming's moving sage takes CRF 31, Sand to sea's night 25; at a fixed 31 the
        // night's cape went soft, and to fit the H.264's bytes Wyoming's took 34, smeared)
        if (TRIP_HEVC) {
          // the recorded height first (its CRF chosen as above), then each smaller height at that CRF
          const R = f.h * f.dpr, A = f.w / f.h;
          const hs = [R, ...HEVC_SIZES.filter((x) => x < R - 8)];
          const hf = (h) => join(dir, `${outName(name)}-hevc-${h}.mp4`);
          let hc = Number(opt('trip-hevc-crf', 22));
          let top0 = x265(join(dseq, '%05d.jpg'), hf(R), f.w * f.dpr, R, hc);
          while (top0.bytes > sizes[top] * 1.4 && hc < 34) top0 = x265(join(dseq, '%05d.jpg'), hf(R), f.w * f.dpr, R, (hc += 3));
          hevcOf = [top0, ...hs.slice(1).map((h) => x265(join(dseq, '%05d.jpg'), hf(h), even(A * h), h, hc))].sort((x, y) => x.h - y.h);
        }
        desc = { made, sizes, ...(hevcOf ? { hevcs: hevcOf } : {}), ...(DRAINS ? { detail: 'max' } : {}), crf, budget, preset: PRESET, fps: FPS, source: [f.w * f.dpr, f.h * f.dpr], frames: d.frames, seconds: d.seconds, hold: HOLD,
          ...(d.arrival.photo ? { photo: d.arrival.photo, src: d.arrival.src, position: d.arrival.position, photoSize: d.arrival.size } : { colour: d.arrival.colour }), heldSteps: d.heldSteps, msPerFrame: d.msPerFrame, encodeS,
          ...(f.overscan ? { hold: 0, overscan: f.overscan, lens: d.arrival.photo ? tripLens(d, f) : null, steps: stepsOf(d), per: d.per.map((q) => ({ p: Math.round(q.p * 1e6) / 1e6, ...(q.tf ? { tf: Math.round(q.tf * 1e5) / 1e5 } : {}), b: q.b && q.b.map((v) => Math.round(v * 1e5) / 1e5), eye: q.eye.map((v) => Math.round(v * 1000) / 1000), fwd: q.fwd.map((v) => Math.round(v * 1e5) / 1e5) })) } : {}) };
      } else {
        let crf = DCRF;
        let enc = x264(join(dseq, '%05d.jpg'), dfile, crf);
        while (enc.bytes > DGOAL && crf < DCRF_MAX) enc = x264(join(dseq, '%05d.jpg'), dfile, (crf += 2));
        desc = { made, bytes: enc.bytes, crf, preset: PRESET, fps: FPS, size: [f.w * f.dpr, f.h * f.dpr], frames: d.frames, seconds: d.seconds, hold: HOLD,
          ...(d.arrival.photo ? { photo: d.arrival.photo, src: d.arrival.src, position: d.arrival.position, photoSize: d.arrival.size } : { colour: d.arrival.colour }), heldSteps: d.heldSteps, msPerFrame: d.msPerFrame, encodeS: enc.encodeS,
          ...(said.framed?.today ? { framedToday: said.framed.today } : {}) };
        if (enc.bytes > DESCENT_MAX) {
          rmSync(dfile, { force: true });
          desc.dropped = `over ${DESCENT_MAX / 1048576} MB`;
        }
      }
      // (--tag on trip-b: its first frame, the poster's eye at 2:1 drawn as the film draws it, as the trip's first
      // picture for these films: trip.ts crossfades from it into the film, 13.8 levels apart from the live poster at
      // max detail; <tag>-first-<h>.avif at POSTER_SIZES and 2880, and <tag>-first-1200.jpg)
      if (TAG && name === 'trip-b' && existsSync(join(dseq, '00000.jpg'))) {
        const first = join(dseq, '00000.jpg');
        for (const h of [...POSTER_SIZES, 2880]) if (h <= f.h * f.dpr) await sharp(first).resize(2 * h, h, { kernel: 'lanczos3' }).avif({ quality: 70, effort: 6 }).toFile(join(dir, `trip-${TAG}-first-${h}.avif`));
        await sharp(first).resize(2400, 1200, { kernel: 'lanczos3' }).jpeg({ quality: 86, mozjpeg: true }).toFile(join(dir, `trip-${TAG}-first-1200.jpg`));
        firstOf = { tag: TAG, sizes: [...POSTER_SIZES, 2880].filter((h) => h <= f.h * f.dpr) };
      }
      if (!existsSync(join(work, 'keep'))) rmSync(dseq, { recursive: true, force: true });
    }
    detail[outName(name)] = descentOnly
      ? { ...was, descent: desc, problems: [...new Set([...(was.problems ?? []), ...problems])] }
      : tripOnly
      ? { made, address: said.url.slice(base.length), window: [f.w, f.h], dpr: f.dpr, descent: desc, upMs: said.upMs, tier: said.tier, problems: [...new Set(problems)] }
      : { made, address: said.url.slice(base.length), window: [f.w, f.h], dpr: f.dpr, still, film: mov, descent: desc, upMs: said.upMs, moved: said.moved, framed: said.framed, tier: said.tier, ink: said.ink, muted: said.muted, problems: [...new Set(problems)] };
    const sh = descentOnly ? { ...(entry[outName(name)] ?? {}) } : tripOnly ? { w: f.w, h: f.h } : { w: f.w, h: f.h, ...(said.ink ? { ink: said.ink, muted: said.muted } : {}), film: !!mov && !mov.dropped && existsSync(join(dir, `${name}.mp4`)), ...(mov && !mov.dropped ? { filmBytes: mov.bytes } : {}) };
    // what the page needs for Enter on this picture: the film's length, his photograph and its crop (fallback.ts, THE DOOR)
    if (desc && !desc.dropped && (tripOnly ? sizesT.every((h) => existsSync(tfile(h))) : existsSync(dfile))) sh.descent = { s: desc.seconds, ...(desc.photo ? { photo: desc.photo, size: desc.photoSize, at: desc.position } : { colour: desc.colour }) };
    else delete sh.descent;
    if (tripOnly && sh.descent) {
      sh.sizes = [...sizesT];
      sh.bytes = sizesT.map((h) => desc.sizes[h]); // trip.ts takes a smaller film on a slow link by these
      if (FPS !== 30) sh.fps = FPS;
      if (hevcOf) sh.hevcs = hevcOf.map(({ file, w, h, bytes, mime }) => ({ file, w, h, bytes, mime }));
      if (firstOf) sh.first = firstOf;
      if (f.overscan) {
        // trip.ts: the widest window aspect this film serves, and how to find each window's part of each frame
        sh.upTo = f.upTo;
        if (desc.lens) sh.lens = (({ fit, ...l }) => l)(desc.lens);
        else if (desc.steps) sh.steps = desc.steps; // a colour's film: its frames' progress, for __trip.frame
      }
    }
    if (name === 'poster' && still && !still.avif) sh.sizes = Object.keys(still).map(Number);
    if (tiny) sh.tiny = tiny;
    else if (descentOnly && entry[outName(name)]?.tiny) sh.tiny = entry[outName(name)].tiny;
    entry[outName(name)] = sh;
    if (said.colour) entry.colour = said.colour;
    const fr = said.framed;
    console.log(`${id} ${name}: up ${said.upMs} ms, tier ${said.tier}` +
      (fr?.line ? `; his start view as it is (${fr.line})` : '') +
      (fr && !fr.line ? `; framed: cover ${fr.cover} (whole ${fr.whole}, first capture ${fr.was?.cover}, start view ${fr.start}), eye ${fr.d} m along its line, words to ${fr.top} px` : '') +
      (still ? `; ${kbStill(still)}` : '') +
      (mov && !noFilm && !descentOnly ? `; film ${mov.dropped ? `DROPPED (${mov.dropped}) ` : ''}${(mov.bytes / 1048576).toFixed(2)} MB (crf ${mov.crf} ${mov.preset}, ${mov.size.join('x')}, ${mov.seconds} s loop from ${r1(mov.cut.from / FPS + WARM)} s, match ${mov.cut.score} vs ${mov.cut.fixed8} fixed), first frame ssim ${mov.ssim0}, luma range ${mov.lumaRange}, ${mov.record.msPerFrame} ms a frame, steps idle ${mov.record.stepsWithoutCallbacks}` : '') +
      (desc && tripOnly ? `; trip ${desc.dropped ? `DROPPED (${desc.dropped})` : `${Object.entries(desc.sizes).map(([h, b]) => `${h}: ${(b / 1048576).toFixed(2)} MB`).join(', ')} (crf ${desc.crf}, ${desc.frames} frames, ${desc.seconds} s, ${desc.msPerFrame} ms a frame, held ${desc.heldSteps}) onto ${desc.photo ?? desc.colour}${desc.lens ? `; lens t ${desc.lens.t}, u1 ${desc.lens.u1.join(' ')}, fit ${desc.lens.fit}, ${desc.lens.dp ? `dp ${desc.lens.dp}` : 'progress listed'}` : ''}`}` : '') +
      (desc && DESCENT.includes(name) ? `; descent ${desc.dropped ? `DROPPED (${desc.dropped}) ` : ''}${desc.bytes ? `${(desc.bytes / 1048576).toFixed(2)} MB (crf ${desc.crf}, ${desc.frames} frames, ${desc.seconds} s, ${desc.msPerFrame} ms a frame, held ${desc.heldSteps}) onto ${desc.photo ? `${desc.photo} at ${desc.position}` : desc.colour}` : ''}${desc.framedToday ? `, today's framing ${desc.framedToday.off} m off the film's eye` : ''}` : '') +
      `; ${((Date.now() - t0) / 1000).toFixed(0)} s` + (detail[outName(name)].problems.length ? `\n  problems: ${detail[outName(name)].problems.slice(0, 4).join(' | ')}` : ''));
  }
  // a version for the files' addresses: what was written
  const h = createHash('sha1');
  for (const name of ['wide', 'tall', 'poster', ...POSTER_SIZES.map((x) => `poster-${x}`), ...TRIP_SIZES.map((x) => `trip-${x}`), ...TSIZES.map((x) => `trip-b-${x}`), ...TASIZES.map((x) => `trip-a-${x}`)]) for (const end of ['.avif', '.webp', '.jpg', '.mp4', '-descent.mp4']) if (existsSync(join(dir, name + end))) h.update(readFileSync(join(dir, name + end)));
  // (a tagged trip's films too: trip-max-a-<h>.mp4 and its HEVC)
  if (TAG) for (const name of [...TSIZES.map((x) => `trip-${TAG}-b-${x}`), ...TASIZES.map((x) => `trip-${TAG}-a-${x}`), ...['a', 'b'].flatMap((k) => [2400, 2880, ...HEVC_SIZES].map((x) => `trip-${TAG}-${k}-hevc-${x}`))]) if (existsSync(join(dir, `${name}.mp4`))) h.update(readFileSync(join(dir, `${name}.mp4`)));
  entry.v = h.digest('hex').slice(0, 8);
  manifest.islands[id] = entry;
  manifest.made = made;
  writeFileSync(detailPath, JSON.stringify(detail, null, 1) + '\n');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
await chrome.close();
