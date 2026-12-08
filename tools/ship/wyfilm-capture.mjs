// The Wyoming room's first-scroll move as films (wyfilm, October 16, 2026; Jack, that evening: the live move looked choppy to him, and he asked for a film taking the cover photograph down to the river, made in advance). Headless only, at device pixels, from a static build.
//
//   node tools/ship/wyfilm-capture.mjs [--base http://127.0.0.1:4832] [--films desk,lap,phone] [--work <dir>]
//        [--hevc-crf 32] [--avc-crf 28] [--fill [--fill-hevc 28] [--fill-avc 24] [--fill-min 20]] [--end-q 22] [--end-n 17] [--no-capture] [--keep] [--data <file>] [--max-bytes 26000000]
//        [--probe] [--shot]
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
//
// --ending (wyfilm2, October 16): THE ENDING'S TILT instead (_wyoming-room-ending.ts), on the foot's path: frame i at
// v = 1 - ease(i / 60 / secs) (the live tilt's clock), LEAD the ending's half fade (its first frame held while the
// window fades in), the room's own draw at full pixels with nothing over it (the grade, glow and link copy stay the
// ending's layers over the film). Each window's foot path follows the page's height and the strips' third of a
// window (the last window's ground: __room.film.foot), so the films are by window class again (ENDINGS: each frame
// sized, out-wyfilm2/scripts, to hold its windows' parts at v = 1, where the scale is the ride's for every window and
// the parts differ by their ground, and at v = 0, where every window looks from the same eye through its own lens),
// recorded for a reference window (its lens: ?filmW ?filmH) on the class's middle ground (?footVc). Files <name>-end-*
// beside the move's; data in site/src/pages/lab/_wyoming-end-film.json (the player imports it when the page nears its
// foot).
import { copyFileSync, constants as fsc, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
/** Cloudflare Pages' limit is 25 MiB a file (26,214,400 bytes); a file over this is encoded again a CRF step coarser */
const MAX_BYTES = Number(opt('max-bytes', 26000000));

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
  // (wyfilm coverage, October 28: docs/photography-run/islands/wyoming-film-coverage-2026-10-28.md) the windows the
  // films above did not hold, or held above 1.1x at the start (where a film whose reference is smaller than the
  // window is drawn up), each frame sized (tools/page-checks/wyfilm-cover.mjs and the sizing beside it: every member's
  // part at every frame, through the cameras, plus 2 px a side) to hold the windows the chooser gives it:
  // his display's full height: 2056 x 1300 to 1350, 2000 x 1300 to 1440, 2024 x 1300 to 1400
  his: { ref: [2056, 1329], v0: 'measure', frame: [2240, 1462], dpr: 2 },
  // his display's width under its full height (the Dock, the browser's bar): 2056 and 2100 x 768 to 1270, 2024 x 1135 to 1270, 2000 x 1150 to 1180
  his2: { ref: [2100, 1180], v0: 'measure', frame: [2106, 1364], dpr: 2 },
  // tall windows 1280 to 1728 wide: 1100 to 1440 high
  talls: { ref: [1680, 1329], v0: 'measure', frame: [1984, 1912], dpr: 2 },
  // 1792 to 1856 x 1200 to 1329, and the short wide windows (2056 to 2560 x 700 to 900)
  mid: { ref: [1792, 1329], v0: 'measure', frame: [2564, 1336], dpr: 2 },
  // tall windows 1792 to 2100 wide: 1300 to 1440 high
  tall: { ref: [2000, 1350], v0: 'measure', frame: [2104, 1712], dpr: 2 },
  // 2240 x 1270 to 1440, 2560 x 900 to 982
  wa: { ref: [2400, 1180], v0: 'measure', frame: [2564, 1482], dpr: 2 },
  // 2304 and 2400 wide: 900 to 1440
  wb: { ref: [2400, 1350], v0: 'measure', frame: [2408, 1534], dpr: 2 },
  // the 6K display at 2x (3008 x 1692); HEVC only at 1:1 (level 6.1), its H.264 scaled to 4096 wide
  // (20.4 million px a frame: at CRF 34 with the hand-over at QP 22 it was 49 MB; with the hand-over at QP 28 the CRF
  // steps find 37 for the whole frame, 23.8 MB, and the half stays at 34)
  six: { ref: [3008, 1692], v0: 'measure', frame: [3012, 1696], dpr: 2, crf: 34, endQ: 28 },
  // 4K at 1x: 3840 x 2160 and 3840 x 1600
  uhd: { ref: [3840, 2160], v0: 'measure', frame: [3874, 2166], dpr: 1 },
  // ultrawide at 1x: 3440 x 1440, 5120 x 1440, 3840 x 1080 (each its own: the page lays a very wide window out
  // otherwise, so their first screens land far apart)
  uw34: { ref: [3440, 1440], v0: 'measure', frame: [3444, 1444], dpr: 1 },
  uw49: { ref: [5120, 1440], v0: 'measure', frame: [5124, 1444], dpr: 1 },
  uw38: { ref: [3840, 1080], v0: 'measure', frame: [3844, 1084], dpr: 1 },
};
/** (--ending) the ending's films: `ref` the reference window (its lens), `vc` the ground (m) its foot path stands on (the
 *  middle of its windows' last windows), `frame` sized to hold them (each window's foot from scripts/foot.mjs) */
const ENDINGS = {
  // (November 6, N45) his window's foot measured 256.655 (wyfilm-cover.mjs sweep --confirm at 2000 x 1200 at 2; the
  // room's v0 there 98.6546, the class's recording 98.6566), 2.3 m nearer than this class's 258.95, so no ending held
  // it and his laptop played the live tilt: recorded again on its own foot
  desk: { ref: [2000, 1200], vc: 256.655, frame: [2056, 1584], dpr: 2 }, // 2000 x 1200, 1920 x 1200
  wide: { ref: [1920, 1080], vc: 258.899, frame: [2056, 1534], dpr: 2 }, // 1920 x 1080, 1920 x 950, 1900 x 1200, 2000 x 1100, 1800 x 1100
  imac: { ref: [2240, 1135], vc: 259.135, frame: [2300, 1364], dpr: 2 }, // 2240 x 1135, 2100 x 1200
  lap: { ref: [1728, 1117], vc: 258.118, frame: [1994, 1548], dpr: 2 }, // 1728 x 1117, 1728 x 995, 1680 x 1050, 1600 x 1000
  big: { ref: [2560, 1440], vc: 257.165, frame: [2628, 1484], dpr: 2 }, // 2560 x 1440, 2560 x 1310
  smalla: { ref: [1366, 768], vc: 227.474, frame: [1410, 1454], dpr: 2 }, // 1366 x 768, 1280 x 720, 1280 x 800, 1366 x 650
  smallb: { ref: [1470, 835], vc: 240.191, frame: [1582, 1654], dpr: 2 }, // 1470 x 835, 1440 x 790, 1440 x 900, 1512 x 860, 1536 x 730
  smallc: { ref: [1512, 982], vc: 248.436, frame: [1558, 1018], dpr: 2 }, // 1512 x 982
  phone: { ref: [400, 860], vc: 261.083, frame: [510, 1126], dpr: 2, mobile: true }, // 400 x 860, 375 x 667, 390 x 844, 430 x 932, 360 x 780
  // (wyfilm coverage, October 28: docs/photography-run/islands/wyoming-film-coverage-2026-10-28.md) the windows the
  // endings above did not hold, or held above 1.1x of the recorded pixels, each frame sized (--probe: the cameras,
  // then every member's part at every frame through them) to hold the windows the chooser gives it. A narrow window's
  // page is shorter than the ground, so its foot is the page's own (not the ground's edge) and lands far from the
  // others': the s classes. Their windows (the swept feet, tools/page-checks/wyfilm-cover.mjs) are scattered because
  // each window's last screen stands on the ground a fraction of a strip from the next window's.
  s9: { ref: [1280, 900], vc: 232.02, frame: [1546, 2456], dpr: 2 }, // 1280 x 700 to 1100, 1366 x 768 to 1000
  s12: { ref: [1280, 1204], vc: 239.94, frame: [2126, 2414], dpr: 2 }, // 1280 x 1117 to 1300, 1366 x 1050 to 1150, 1440 x 700 to 1000
  s13: { ref: [1280, 1350], vc: 249.27, frame: [2406, 1890], dpr: 2 }, // 1280 to 1680 wide, the taller of each
  m13: { ref: [1536, 1350], vc: 255.49, frame: [2414, 2006], dpr: 2 }, // eleven scattered windows 1366 to 2400 wide
  w13: { ref: [1920, 1329], vc: 259.02, frame: [2582, 1532], dpr: 2 }, // 2240 to 2560 wide at most heights, and a few narrower
  w10: { ref: [2000, 1050], vc: 260.07, frame: [2106, 1290], dpr: 2 }, // 1600 to 2100 x 700 to 1230
  his: { ref: [2024, 1329], vc: 256.83, frame: [2106, 1734], dpr: 2 }, // tall windows 1366 to 2100 wide, his display's full height among them
  six: { ref: [3008, 1692], vc: 257.419, frame: [3012, 1696], dpr: 2 }, // the 6K display at 2x
  uhd: { ref: [3840, 2160], vc: 250.119, frame: [3844, 2164], dpr: 1 }, // 4K at 1x (encoded whole: a 1x film has no half)
  uw40: { ref: [3840, 1600], vc: 257.9, frame: [3850, 1610], dpr: 1 }, // 3840 x 1600 and 3840 x 1080 at 1x
  uw34: { ref: [3440, 1440], vc: 254.665, frame: [3444, 1444], dpr: 1 }, // 3440 x 1440 at 1x
  uw49: { ref: [5120, 1440], vc: 255.02, frame: [5124, 1444], dpr: 1 }, // 5120 x 1440 at 1x
};
const ENDING = flag('ending');
const names = opt('films', 'desk').split(',');
// (wyfilm-max, October 29; Jack: the far trees were not drawn at full quality, so record again; and the way up plainly ran live, so record it too)
// --max: the engine at MAX DETAIL (?detail=max: every distance, LOD and budget limit off), the move's sage and trees
// given 40 M triangles each, and the trees' detail eased per frame from TD_MAX (the far belt as max detail draws it)
// at the move's far end to the strips' own 1 at its near end (s = 1: the first piece, the ending's foot), so the
// film's last frame still lands on the strips drawn at 1. Files named <name>[-end]-max-...
// --rev: each file also encoded reversed from the same frames (<...>-max-rev-...: the way up), the near-lossless
// frames mirrored. --fill (with --ending; --fullend, its first name): each of the ending's files at the finest CRF
// that keeps it under MAX_BYTES (from FILL_HEVC / FILL_AVC, a step at a time: coarser until it fits, then at most 4
// finer while it still fits, to no finer than FILL_MIN), at half pixels as before, and the held first frame a full-pixel still (<...>-first.avif/.jpg) that
// the player lays over the film's hold and the reversed film's end (October 29: the full-pixel ending was 56.8 MB at
// CRF 36 for m13, over Cloudflare's 25 MiB a file; measured against the full-pixel frames, full pixels paid only on
// the held frame, SSIM 0.995 against half's 0.776, and in motion half at CRF 26 beat full at CRF 36, 0.730 to 0.710,
// the sage changing in every pixel; the orchestrator's pick: half filling the cap, the still for the hold).
const MAX = flag('max'), REV = flag('rev'), FILL = flag('fill') || flag('fullend');
const FILL_HEVC = Number(opt('fill-hevc', 28)), FILL_AVC = Number(opt('fill-avc', 24)), FILL_MIN = Number(opt('fill-min', 20));
// (--fill, October 30: Jack put quality ahead of Pages' cap) the ending at full pixels as well, HEVC
// both ways at the films' own CRF (HEVC_CRF, 32), named <...>-full-[rev-]hevc-<h>.mp4 and marked `full`, beside the
// others (a file over Pages' 25 MiB is served from the media host in production: lib/media.ts, tools/ship/deploy.sh).
// A class recorded at 1x is full pixels already: its pair only where the filled file went coarser than HEVC_CRF.
// --no-big: none.
// (October 30, the orchestrator: the same for the arrivals still capped) an arrival whose full-pixel HEVC file went
// coarser than HEVC_CRF to fit (big at 34, uhd to 38, six to 37) gets the pair too, both ways at HEVC_CRF.
const BIG = (ENDING ? FILL : MAX) && !flag('no-big');
// (November 6, rooms-fixes-a, bead site-9i5) THE ARRIVAL'S FULL PAIR AT CRF 22. At the films' CRF 32 the move's middle
// frames keep about half the detail the engine drew (the meadow by the bend at frame 24 of the desk film, 2000 x 1200
// at 2, the standard deviation of the Laplacian over a 1000 x 360 crop: 42.8 drawn, 23.9 at CRF 32, 38.2 at CRF 22, the
// film of October 30 19.4), under the 80 % of the live picture at which a film reads soft; at 22 it keeps 89 %. So every
// arrival also has its full-pixel HEVC pair at --full-crf (22), whatever its capped file took (about 50 MB a way for
// the desk class, past Pages' cap: served from the media host, lib/media.ts, as the endings' pairs are; the capped files
// stay as the fallback). The endings' pairs as before, at HEVC_CRF.
const FULL_CRF = Number(opt('full-crf', ENDING ? HEVC_CRF : 22));
const TD_MAX = Number(opt('tdmax', 3));

const ROOM = (extra) => `${base}/photography/wyoming/?tier=0&arrivalWait=0${extra}`;
// (November 6, rooms-fixes-a; bead site-9i5, the proxy: the arrival's meadow mid-tilt "a flat olive carpet") --max
// also draws the island's short grass past the eye (bend.ts &grassReach, sage/materials.ts FAR GRASS, main d7786ea0,
// October 30), which the room's mount leaves out of its strips (from above at 100 px a metre every tuft goes to the far
// level). Measured at 2000 x 1200 at 2 on the desk film's path: the landing (s = 1) bit-identical with and without
// (mean and largest difference 0 levels), s = 0.7 a mean 0.016 levels apart, so the films still land on the strips;
// in the low part of the move the meadow's tufts are drawn as the island draws them. --grass 0: as before.
const GRASS = MAX && opt('grass', '1') !== '0' ? '&grassReach=1' : '';
const REC = (MAX ? '&s=0&mtier=0&mtris=40000000&treeTris=40000000&tdetail=1&tilt=fine&detail=max' : '&s=0&mtier=0&mtris=6000000&tdetail=1&tilt=fine') + GRASS;
/** (--max) the trees' detail at the move's place s (1: the strips' own, at the first piece and the ending's foot) */
const treeDetailAt = (s) => 1 + (TD_MAX - 1) * Math.pow(1 - s, 2);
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

// --probe: the cameras only (the reference window's viewport at 1x, no pictures, nothing encoded), to size a frame
// exactly before recording it: the cameras do not depend on the viewport (a bigger one sees further round the same
// lens), so each window's part through them (the player's cropOf) is its part in a film of any frame. Written to
// <work>/<name>[-end]-probe/meta.json
const PROBE = flag('probe');
const tagOf = (name) => `${ENDING ? `${name}-end` : name}${MAX ? '-max' : ''}${PROBE ? '-probe' : ''}`;
// (--sunset, with --ending; November 6, rooms-fixes-a, bead site-r5l) THE CLOSING TURN AT SUNDOWN. The turn used to end
// on the island's afternoon under a CSS grade (the ending's veil and glow: a sepia multiply and a warm screen, no sun).
// Now each frame is recorded twice on the same path: A as before (the strips' afternoon, which the veil and glow
// match at the hand-over), and B under the island's own sun at 7:58 pm on 10 August 2025 (&sun=, the address bend.ts
// reads; the sun on the Teton skyline, as the rail's day computes it) with the room's sundown laid over it (&sunset=1:
// lab/_wyoming-room-sunset.ts, the sky, the sun's disc where the range does not hide it, the rays, the land's key).
// A gets the veil and glow baked in over the reference window's part (the frame's middle; the same gradients the page
// laid over the film, so the hand-over is unchanged), and the film is A turning into B over SUN_BLEND of the turn's
// time (smoothstep), the light going down as the camera comes up to the range. Its data says `sunset`, so the page
// lays no veil over it (_wyoming-room-ending.ts). --sun-blend 0.1,0.62 --sun-utc <iso>
const SUN = ENDING && flag('sunset');
const SUN_UTC = opt('sun-utc', '2025-08-11T01:58:00Z');
const SUN_BLEND = opt('sun-blend', '0.1,0.62').split(',').map(Number);
// the ending's veil and glow (_wyoming-room-ending.ts SUNSET and the glow's gradient), stops [at, r, g, b(, a)]
const VEIL = [[0, 255, 170, 110], [0.3, 255, 196, 132], [0.46, 214, 150, 104], [1, 232, 176, 120]];
const GLOW = [[0, 255, 150, 92, 0.3], [0.33, 255, 158, 96, 0.46], [0.41, 255, 150, 90, 0.16], [0.48, 255, 150, 90, 0]];
const stopAt = (S, t) => { if (t <= S[0][0]) return S[0].slice(1); for (let k = 1; k < S.length; k++) if (t <= S[k][0]) { const a = S[k - 1], b = S[k], u = (t - a[0]) / (b[0] - a[0]); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * u); } return S[S.length - 1].slice(1); };
/** A's frames graded as the page graded them, turned into B's: the film's frames in the class's own folder */
async function blendSunset(name, mA, mB) {
  const dir = join(WORK, tagOf(name)), dA = `${dir}-A`, dB = `${dir}-B`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const Wd = mA.frame.W * mA.dpr, Hd = mA.frame.H * mA.dpr, rh = mA.ref.H * mA.dpr, top = (Hd - rh) / 2;
  for (let i = 0; i < mA.cams.length; i++) if (Math.abs(mA.cams[i].world[12] - mB.cams[i].world[12]) > 0.01 || Math.abs(mA.cams[i].world[14] - mB.cams[i].world[14]) > 0.01) throw new Error(`${name}: frame ${i}: the sundown's camera is not the afternoon's`);
  // per row: the veil's multiplier and the glow's screen (alpha times colour), 0..1
  const vm = new Float32Array(Hd * 3), gs = new Float32Array(Hd * 3);
  for (let y = 0; y < Hd; y++) {
    const t = Math.min(1, Math.max(0, (y + 0.5 - top) / rh));
    const v = stopAt(VEIL, t), g = stopAt(GLOW, t);
    for (let c = 0; c < 3; c++) { vm[y * 3 + c] = v[c] / 255; gs[y * 3 + c] = (g[3] * g[c]) / 255; }
  }
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i <= mA.n; i++) {
    const f = `f${String(i).padStart(4, '0')}.jpg`;
    const w = sm(SUN_BLEND[0], SUN_BLEND[1], i / mA.n);
    const A = await sharp(join(dA, f)).removeAlpha().raw().toBuffer();
    const B = w > 0 ? await sharp(join(dB, f)).removeAlpha().raw().toBuffer() : null;
    const out = Buffer.allocUnsafe(Wd * Hd * 3);
    for (let y = 0, o = 0; y < Hd; y++) {
      const m0 = vm[y * 3], m1 = vm[y * 3 + 1], m2 = vm[y * 3 + 2], g0 = gs[y * 3], g1 = gs[y * 3 + 1], g2 = gs[y * 3 + 2];
      for (let x = 0; x < Wd; x++, o += 3) {
        let r = (A[o] / 255) * m0, gg = (A[o + 1] / 255) * m1, b = (A[o + 2] / 255) * m2;
        r += g0 * (1 - r); gg += g1 * (1 - gg); b += g2 * (1 - b);
        if (B) { r = r * (1 - w) + (B[o] / 255) * w; gg = gg * (1 - w) + (B[o + 1] / 255) * w; b = b * (1 - w) + (B[o + 2] / 255) * w; }
        out[o] = Math.round(r * 255); out[o + 1] = Math.round(gg * 255); out[o + 2] = Math.round(b * 255);
      }
    }
    await sharp(out, { raw: { width: Wd, height: Hd, channels: 3 } }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(join(dir, f));
    if (i % 20 === 0) console.log(`${name}: sundown frame ${i} / ${mA.n} (B ${w.toFixed(3)})`);
  }
  const meta = { ...mA, sunset: { utc: SUN_UTC, az: 286.2, alt: 5.3, blend: SUN_BLEND } };
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta));
  if (!flag('keep')) { rmSync(dA, { recursive: true, force: true }); rmSync(dB, { recursive: true, force: true }); }
  return meta;
}
async function capture(name, f0, variant = '') {
  const f = PROBE ? { ...f0, frame: f0.ref, dpr: 1 } : f0;
  const dir = join(WORK, tagOf(name) + variant);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const [fw, fh] = f.frame;
  const { page, close } = await launch({ width: fw, height: fh, dpr: f.dpr, prefix: 'wyfilm-rec-' });
  try {
    await page.send('Runtime.enable');
    await page.send('Page.enable');
    let v0 = f.v0;
    if (ENDING || v0 === 'measure') {
      await page.send('Emulation.setDeviceMetricsOverride', { width: f.ref[0], height: f.ref[1], deviceScaleFactor: f.dpr, mobile: !!f.mobile });
      await page.send('Page.navigate', { url: ROOM('') });
      if (!(await waitFor(page, `window.__room?.state === 'cover'`, 90000))) throw new Error(`${name}: the room at its reference window never came ready`);
      v0 = await evaluate(page, `__room.info().v0`);
      console.log(`${name}: v0 ${v0.toFixed(3)} at ${f.ref.join(' x ')}`);
    }
    await page.send('Emulation.setDeviceMetricsOverride', { width: fw, height: fh, deviceScaleFactor: f.dpr, mobile: !!f.mobile });
    await page.send('Page.navigate', { url: ROOM(`${REC}&filmW=${f.ref[0]}&filmH=${f.ref[1]}&v0=${v0}${ENDING ? `&footVc=${f.vc}&ending=0` : ''}${variant === '-B' ? `&sunset=1&sun=${SUN_UTC}` : ''}`) });
    if (!(await waitFor(page, `window.__room?.state === 'cover' && !!window.__room.film`, 90000))) throw new Error(`${name}: the room never came ready`);
    await evaluate(page, `(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(HIDE)}; document.head.appendChild(s); return 1; })()`);
    // (wyfilm coverage, October 28) THE FRAME TAKEN IN ITS OWN TASK. The frame is read from the canvas itself: an
    // engine frame hook (it runs before each drawn frame) queues a microtask behind the room's own (the river's paint,
    // then the room's 'drawn'), which takes the topmost showing canvas of the engine's window (the river camera's
    // opaque canvas, the whole picture) as an ImageBitmap in the frame's task, before it is presented; then JPEG at
    // 0.95 in the page, fetched in pieces of 4 MB. It matches the screenshot (frames 60, 90 and 120 at 3844 x 1084
    // bit-identical; 0.8 levels at frame 0, where plants were still arriving). It was made when screenshots of his
    // frame size never answered from an agent's worktree: cdp.mjs had fallen back to Node's own WebSocket, which drops
    // a message over about 4 MB (cdp.mjs now finds the main tree's undici). --shot: the screenshot as before.
    if (!flag('shot')) await evaluate(page, `(() => { const ctx = window.__island.handle.ctx; window.__grabQ = []; ctx.onFrame(() => { if (!window.__grabQ.length) return; const qs = window.__grabQ.splice(0); queueMicrotask(() => queueMicrotask(() => { const cs = [...document.querySelectorAll('#island canvas')].filter((c) => { const st = getComputedStyle(c); return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0 && c.width > 0; }); const c = cs[cs.length - 1]; const p = createImageBitmap(c); for (const q of qs) q({ p, w: c.width, h: c.height, n: cs.length }); })); }); return 1; })()`);
    const geo = await evaluate(page, `__room.film.geo()`);
    let foot = null;
    if (ENDING) {
      foot = await evaluate(page, `(() => { __room.film.setFoot(true); return __room.film.foot(); })()`);
      geo.secs = foot.secs; geo.lead = foot.fade / 2;
    }
    const n = Math.round(geo.secs * FPS);
    const cams = [];
    const t0 = Date.now();
    for (let i = 0; i <= n; i++) {
      const t = (i / FPS) / geo.secs;
      const s = ENDING ? 1 - t * t * t * (t * (t * 6 - 15) + 10) : t * t * t * (t * (t * 6 - 15) + 10);
      // the frame drawn until the plants and trees it asks for are all there (at least twice: the first can choose)
      if (MAX) await evaluate(page, `(() => { const t = window.__wyoming?.trees; if (t) t.debug.detail = ${treeDetailAt(s)}; return 1; })()`);
      const cam = await evaluate(page, `(async () => { const r = window.__room, wy = window.__wyoming; for (let k = 0; k < 12; k++) { await r.at(${s}); const sp = wy?.sage?.stats?.().pending ?? 0, tp = wy?.trees?.stats?.().pending ?? 0; if (k >= 1 && !sp && !tp) break; } await new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))); return r.film.cam(); })()`);
      cams.push({ s: sig(s), world: cam.world.map(r4), proj: cam.proj.map(sig) });
      if (PROBE) continue;
      let jpg;
      if (flag('shot')) {
        const shot = await Promise.race([page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 }), sleep(600000).then(() => null)]);
        if (!shot?.data) throw new Error(`${name}: frame ${i}: no screenshot in 600 s`);
        jpg = Buffer.from(shot.data, 'base64');
      } else {
        // the same pose drawn once more, taken in its own task (above); the JPEG fetched in pieces of 4 MB
        const got = await evaluate(page, `(async () => { const g = new Promise((q) => window.__grabQ.push(q)); await window.__room.at(${s}); const x = await Promise.race([g, new Promise((q) => setTimeout(() => q(null), 20000))]); if (!x) return null; const bm = await x.p; const oc = new OffscreenCanvas(bm.width, bm.height); oc.getContext('2d').drawImage(bm, 0, 0); bm.close(); const b = await oc.convertToBlob({ type: 'image/jpeg', quality: 0.95 }); const u = new Uint8Array(await b.arrayBuffer()); let str = ''; for (let k = 0; k < u.length; k += 32768) str += String.fromCharCode.apply(null, u.subarray(k, k + 32768)); window.__grabB64 = btoa(str); return { w: x.w, h: x.h, n: x.n, len: window.__grabB64.length }; })()`);
        if (!got) throw new Error(`${name}: frame ${i}: the frame was not taken`);
        if (got.w !== fw * f.dpr || got.h !== fh * f.dpr) throw new Error(`${name}: frame ${i}: took ${got.w} x ${got.h}, not the frame's ${fw * f.dpr} x ${fh * f.dpr}`);
        let b64 = '';
        for (let k = 0; k < got.len; k += 4e6) b64 += await evaluate(page, `window.__grabB64.slice(${k}, ${k + 4e6})`);
        jpg = Buffer.from(b64, 'base64');
      }
      writeFileSync(join(dir, `f${String(i).padStart(4, '0')}.jpg`), jpg);
      if (i % 20 === 0) console.log(`${name}: frame ${i} / ${n}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    const meta = { name, ref: { W: f.ref[0], H: f.ref[1], v0, ...(foot ? { foot: { A0: foot.A0, A1: foot.A1, d0: foot.d0, m0: foot.m0, vc: foot.vc } } : {}) }, frame: { W: fw, H: fh }, dpr: f.dpr, mobile: !!f.mobile, n, geo, cams, ...(f.crf ? { crf: f.crf } : {}), ...(f.endQ ? { endQ: f.endQ } : {}) };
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

/** the film's sequence (seq/) the other way round, as clones in rseq/: its pattern */
function reversed(dir, count) {
  const r = join(dir, 'rseq');
  rmSync(r, { recursive: true, force: true });
  mkdirSync(r);
  for (let k = 0; k < count; k++) copyFileSync(join(dir, 'seq', `s${String(count - 1 - k).padStart(4, '0')}.jpg`), join(r, `s${String(k).padStart(4, '0')}.jpg`), fsc.COPYFILE_FICLONE);
  return join(r, 's%04d.jpg');
}

const even = (x) => 2 * Math.round(x / 2);
function encode(name, meta, prevFiles = null) {
  const dir = join(WORK, tagOf(name));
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
  // the H.264 sizes: within 4096 x 2304 and level 5.2 at 60 fps (2,073,600 macroblocks a second: 34,560 a frame), the
  // frame's aspect kept (films before October 28 used level 5.1's 36,864 a frame, over 5.2's rate at 60 fps by 6%)
  const avcFit = Math.min(1, 4096 / Wd, 2304 / Hd, Math.sqrt((34560 * 256) / (Wd * Hd)));
  // (--ending: at half the recorded pixels only, the live tilt's own (it draws at half pixels each way), supersampled
  // from the full-pixel recording: the sage field seen from above changes in every pixel of every frame, so the full
  // frame at CRF 32 was 89 MB for his window's class, the half 17 MB with the hand-over near lossless)
  // (wyfilm coverage, October 28) a film recorded at 1x (the wide and 4K screens at 1x, the class's only windows) has
  // no half: its windows play it whole, the ending's too (a 1x window plays a 2x ending's half at 1:1 already)
  const avcHalf = Math.min(1, 4096 / (Wd / 2), 2304 / (Hd / 2), Math.sqrt((34560 * 256) / ((Wd / 2) * (Hd / 2))));
  const sizes = meta.dpr === 1 ? [
    { codec: 'hevc', w: Wd, h: Hd },
    { codec: 'avc', w: even(Wd * avcFit), h: even(Hd * avcFit) },
  ] : ENDING ? [
    { codec: 'hevc', w: even(Wd / 2), h: even(Hd / 2) },
    { codec: 'avc', w: even((Wd / 2) * avcHalf), h: even((Hd / 2) * avcHalf) },
  ] : [
    { codec: 'hevc', w: Wd, h: Hd },
    { codec: 'hevc', w: even(Wd / 2), h: even(Hd / 2) },
    { codec: 'avc', w: even(Wd * avcFit), h: even(Hd * avcFit) },
    { codec: 'avc', w: even(Wd / 2), h: even(Hd / 2) },
  ];
  if (BIG) sizes.push({ codec: 'hevc', w: Wd, h: Hd, full: true });
  // (November 6, bead site-9i5) a 2x arrival's half too (what a window at 1x plays, his Dell's): at CRF 32 its middle
  // frames kept 65 % of the live picture's detail (the wide class, frame 24, against the frame at half: 22.5 to 34.5)
  if (BIG && !ENDING && meta.dpr !== 1) sizes.push({ codec: 'hevc', w: even(Wd / 2), h: even(Hd / 2), full: true });
  // (--fill) the CRF each size settled at, where its reversed file starts
  const filled = {};
  /** the coarsest CRF each size took, either way (the full pair's test) */
  const coarsest = {};
  // (--rev) the same frames reversed: the way up (the arrival's landing, near lossless, now its first frames; the
  // ending's foot, near lossless, now its last)
  const rseq = REV ? reversed(dir, count) : null;
  for (const [z, rev] of sizes.flatMap((z) => (REV ? [[z, false], [z, true]] : [[z, false]]))) {
    // --only-full: the full pairs alone (the capped files as they are; their CRFs read from the data's files)
    if (flag('only-full') && !z.full) { const was = (prevFiles ?? []).find((x) => !x.full && !!x.rev === rev && x.codec === z.codec && x.w === z.w && x.h === z.h); if (was) { files.push(was); if (!rev) coarsest[`${z.codec}-${z.w}x${z.h}`] = Math.max(coarsest[`${z.codec}-${z.w}x${z.h}`] ?? 0, was.crf); else coarsest[`${z.codec}-${z.w}x${z.h}`] = Math.max(coarsest[`${z.codec}-${z.w}x${z.h}`] ?? 0, was.crf); continue; } }
    if (flag('only-full') && z.full) { const nm = `${tagOf(name)}-full-${rev ? 'rev-' : ''}${z.codec}-${z.h}.mp4`, was = (prevFiles ?? []).find((x) => x.file === nm); if (was && existsSync(join(OUT, nm))) { files.push(was); continue; } }
    if (z.full && (meta.dpr === 1 || !ENDING) && !(coarsest[`hevc-${z.w}x${z.h}`] > FULL_CRF)) continue;
    const file = `${tagOf(name)}-${z.full ? 'full-' : ''}${rev ? 'rev-' : ''}${z.codec}-${z.h}.mp4`;
    const out = join(OUT, file);
    const mbs = Math.ceil(z.w / 16) * Math.ceil(z.h / 16);
    // the water's glints and ripples are most of the bytes: psy-rd and psy-rdoq keep their energy where SAO and plain
    // RD smear them (at 4000 x 2680, CRF 32 with them: 11 MB, the middle's detail 0.51 to 0.64 of the source; CRF 26
    // without: 20 MB and 0.55 to 0.89); the last END_N frames at QP END_Q (detail 0.97 to 1.0 of the source)
    // (--ending: the hand-over is the FIRST frames, the film over the page's last window, and the last frame stands
    // after it: those near lossless)
    const eq = meta.endQ ?? END_Q;
    const zone = !rev ? (ENDING ? `zones=0,${lead + 2},q=${eq}/${count - 3},${count - 1},q=${eq}` : `zones=${count - END_N},${count - 1},q=${eq}`)
      : (ENDING ? `zones=0,2,q=${eq}/${count - lead - 3},${count - 1},q=${eq}` : `zones=0,${END_N - 1},q=${eq}`);
    // H.264's level by the frame and its rate at 60 fps: 4.2 (8,704 macroblocks a frame), 5.1 (983,040 a second), 5.2
    const avcLevel = mbs <= 8704 ? '4.2' : mbs * FPS <= 983040 ? '5.1' : '5.2';
    // (wyfilm coverage) a file over MAX_BYTES (Cloudflare's 25 MiB a file, with a margin) is encoded again a step coarser
    const fill = ENDING && FILL && !z.full, key = `${z.codec}-${z.w}x${z.h}`;
    let crf = z.full ? FULL_CRF : fill ? (filled[key] ?? (z.codec === 'hevc' ? FILL_HEVC : FILL_AVC)) : z.codec === 'hevc' ? (meta.crf ?? HEVC_CRF) : (meta.avcCrf ?? AVC_CRF), bytes = 0;
    const encodeAt = (c) => {
      const to = fill ? `${out}.crf${c}.mp4` : out;
      const args = ['-v', 'error', '-y', '-framerate', String(FPS), '-i', rev ? rseq : pattern, '-vf', vf(z.w, z.h)];
      if (z.codec === 'hevc') args.push('-c:v', 'libx265', '-preset', 'slow', '-crf', String(c), '-tag:v', 'hvc1', '-x265-params', `log-level=error:keyint=600:min-keyint=600:no-sao=1:psy-rd=2.5:psy-rdoq=4.0:aq-mode=3:${zone}`);
      else args.push('-c:v', 'libx264', '-preset', 'slower', '-crf', String(c), '-profile:v', 'high', '-level:v', avcLevel, '-g', '600', '-x264-params', zone);
      args.push('-pix_fmt', 'yuv420p', ...color, '-an', '-movflags', '+faststart', to);
      const a = Date.now();
      execFileSync('ffmpeg', args, { stdio: 'inherit' });
      const b = statSync(to).size;
      console.log(`${file}: ${(b / 1e6).toFixed(2)} MB at CRF ${c}, ${((Date.now() - a) / 1000).toFixed(0)} s`);
      return b;
    };
    if (z.full) {
      bytes = encodeAt(crf);
    } else if (!fill) {
      for (let tries = 0; ; tries++) {
        bytes = encodeAt(crf);
        // (October 30) until it fits: uhd's reversed arrival was 26.9 MB after the 4 steps that used to be the limit
        if (bytes <= MAX_BYTES || tries >= 10) break;
        crf += 1;
      }
    } else {
      // coarser a step at a time until it fits; then finer while the next step still fits (the finest that fits)
      const tried = new Map();
      tried.set(crf, encodeAt(crf));
      for (let t = 0; tried.get(crf) > MAX_BYTES && t < 10; t++) tried.set(++crf, encodeAt(crf));
      if (tried.get(crf) <= MAX_BYTES) for (let t = 0; crf - 1 >= FILL_MIN && t < 4 && !tried.has(crf - 1); t++) {
        const b = encodeAt(crf - 1);
        tried.set(crf - 1, b);
        if (b > MAX_BYTES) break;
        crf -= 1;
      }
      bytes = tried.get(crf);
      renameSync(`${out}.crf${crf}.mp4`, out);
      for (const c of tried.keys()) if (c !== crf) rmSync(`${out}.crf${c}.mp4`, { force: true });
      filled[key] = crf;
    }
    // the codec strings the player asks canPlayType about: HEVC Main at level 4.1, 5.1 or 6.1 by the frame's size
    const px = z.w * z.h, hl = px <= 2228224 ? 123 : px <= 8912896 ? 153 : 183;
    if (!z.full) coarsest[key] = Math.max(coarsest[key] ?? 0, crf);
    files.push({ file, codec: z.codec, w: z.w, h: z.h, bytes, crf, ...(rev ? { rev: true } : {}), ...(z.full ? { full: true } : {}), mime: z.codec === 'hevc' ? `video/mp4; codecs="hvc1.1.6.L${hl}.B0"` : `video/mp4; codecs="avc1.6400${avcLevel === '4.2' ? '2a' : avcLevel === '5.1' ? '33' : '34'}"` });
  }
  return { files, frames: count };
}

async function still(name, meta, which = 'last') {
  const dir = join(WORK, tagOf(name));
  const src = join(dir, `f${String(which === 'first' ? 0 : meta.n).padStart(4, '0')}.jpg`);
  const avif = `${tagOf(name)}-${which}.avif`, jpg = `${tagOf(name)}-${which}.jpg`;
  await sharp(src).avif({ quality: 70, effort: 6 }).toFile(join(OUT, avif));
  await sharp(src).jpeg({ quality: 88, mozjpeg: true }).toFile(join(OUT, jpg));
  return { avif, jpg, bytes: [statSync(join(OUT, avif)).size, statSync(join(OUT, jpg)).size] };
}

mkdirSync(WORK, { recursive: true });
mkdirSync(OUT, { recursive: true });
// --data <file>: the films' data written there instead (recorders run side by side each write their own; merge after)
const DATA_ = opt('data', ENDING ? DATA.replace('_wyoming-film.json', '_wyoming-end-film.json') : DATA);
const data = existsSync(DATA_) ? JSON.parse(readFileSync(DATA_, 'utf8')) : { films: {} };
data.films ??= {};
for (const name of names) {
  const f = (ENDING ? ENDINGS : FILMS)[name];
  if (!f) { console.error(`no film ${name}`); process.exit(2); }
  const extra = { ...(f.crf ? { crf: f.crf } : {}), ...(f.endQ ? { endQ: f.endQ } : {}) };
  // (--sunset) --sun-pass A|B: that pass's frames only (the GPU's part, one short run under a capture lock), then
  // --no-capture --sunset blends the two passes' frames and encodes, outside it
  const pass = SUN ? opt('sun-pass', '') : '';
  if (pass) { await capture(name, f, `-${pass}`); console.log(`${name}: sundown pass ${pass} captured`); continue; }
  const readMeta = (d) => JSON.parse(readFileSync(join(WORK, d, 'meta.json'), 'utf8'));
  const meta = flag('no-capture') ? { ...(SUN && existsSync(join(WORK, `${tagOf(name)}-B`, 'meta.json')) ? await blendSunset(name, readMeta(`${tagOf(name)}-A`), readMeta(`${tagOf(name)}-B`)) : readMeta(tagOf(name))), ...extra }
    : SUN && !PROBE ? { ...(await blendSunset(name, await capture(name, f, '-A'), await capture(name, f, '-B'))), ...extra } : await capture(name, f);
  if (PROBE) { console.log(`${name}: probe in ${join(WORK, tagOf(name), 'meta.json')}`); continue; }
  // --no-encode: the frames and meta.json only (the GPU's part, under the timing lock); --no-capture encodes them after
  if (flag('no-encode')) { console.log(`${name}: captured, not encoded (${join(WORK, tagOf(name))})`); continue; }
  const enc = encode(name, meta, flag('only-full') ? data.films[name]?.files ?? null : null);
  const st = await still(name, meta);
  // (--fill) the ending's held first frame at full pixels: the player lays it over the hold (the half-pixel film's)
  const first = ENDING && FILL ? await still(name, meta, 'first') : undefined;
  const { geo, crf: _crf, endQ: _endQ, ...rest } = meta;
  if (!ENDING) data.geo = { ...geo, v0: undefined, W: undefined, H: undefined, A0: undefined, A1: undefined, d0: undefined, m0: undefined };
  data.films[name] = { ...rest, lead: Math.round(geo.lead * FPS), fps: FPS, frames: enc.frames, files: enc.files, still: st, ...(first ? { first } : {}), made: new Date().toISOString() };
  writeFileSync(DATA_, `${JSON.stringify(data)}\n`);
  console.log(`${name}: written to ${DATA_}`);
  if (!flag('keep')) for (const x of readdirSync(join(WORK, tagOf(name)))) if (x === 'seq' || x === 'rseq') rmSync(join(WORK, tagOf(name), x), { recursive: true, force: true });
}
