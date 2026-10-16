// Rome to Florence: the join (the sixth thread, October 9, 2026; Jack wanted a link between the Vatican and the Duomo, the bare gap seeming odd).
//
// ?join=haze (the default). No water. Rome's river wall ends as a built thing: a base course standing proud of the
//   wall, its weathered top catching the sky, its face in long stones, its foot undercut and in its own shade
//   (_rome-shaft-glsl.ts, the M_RIVER stone itself: the same travertine, the same light, in Rome's own canvas; Rome
//   ends on Florence's track's top). Under it, the evening's haze of his bridge photograph (EVE: that frame's own sky,
//   sampled), which is whole for a few inches under the stone and thins down the page until it is gone: what it
//   thins over is Florence's own sky, window-fixed behind it, so there is one air and no second ground. The passage
//   is an elevator's: out of Rome's overcast evening, down through its underside into the clear air over Florence
//   the morning after a night's travel. The haze is ONE element laid in the page (a div with a gradient, in the
//   head of Florence's track, over Florence's canvases and under its title): the compositor carries it; no canvas,
//   no texture, nothing drawn by script after mount, nothing on a clock.
//   The title of Florence waits until the haze has thinned off its lines (_duomo.ts asks titleFloor()); the rail's
//   inks are told the haze's luminance (registerShaftGround).
// ?join=mist (option B, beside the lip, to compare). No lip and no edge: the wall's foot is lost in the evening's
//   mist off the river. Rome's own shader takes its last hundred px of travertine into the haze's top tone by aerial
//   perspective (the joints and pits first, then the colour) through slow banks (MIST; _rome-shaft-glsl.ts), and ends
//   on that tone exactly. The bank's top on the stone rises and falls with one slow swell across the window (a
//   hundred px of relief, some thousand px long; higher still in the rail's column, where no photograph is). Under
//   the wall the haze has the same tones, but there is no whole band of it: it thins from the wall's end down, deep
//   under the swell's crests and sooner under its troughs, through a slow field of banks, so the sky comes through
//   it in tongues and no level is ruled anywhere. It is one small canvas laid in
//   the page where the div was, drawn ONCE at mount (and at a resize) on the CPU at half the css size; the
//   compositor carries it; nothing on a clock, nothing placed from scroll. The page is not a pixel longer.
//   October 16, 2026 (pol-hcmist): the bank's top has no warm fringe (the stone's darks are lifted toward the haze's
//   own hue, MIST_LIFT, not to a stone tone warmer than this evening's stone), and the mist under the wall is one bank
//   with a ragged underside, not two smooth blue lobes (mistK). Behind ?mist=new: Jack approved the room as it was, so
//   without the switch the bank is as it is on main (?mist=old, its first switch, is now the same as none).
// ?join=off: the room as it was (Rome's wall cut by a line, Florence's sky under it).
// ?join=tiber: NOT BUILT in this round (see the status file): it shows the haze.
//
// Lengths: the page is not a pixel longer. The haze lies inside the head of Florence's track.

import { LINES, registerShaftGround, shaftLumAt } from './_elevator';

export type JoinMode = 'haze' | 'mist' | 'off';
export function joinMode(): JoinMode {
  if (typeof location === 'undefined') return 'mist';
  const q = new URLSearchParams(location.search).get('join');
  // The default is the mist (the wall's foot lost in it, no edge); ?join=haze is the built lip, kept for comparison.
  return q === 'off' ? 'off' : q === 'haze' ? 'haze' : 'mist';
}

/** The haze, in screens of the window: whole for `whole` under the stone, gone by `reach`. */
export const HAZE = { whole: 0.07, reach: 0.6 } as const;
/** The lip (Rome's base course), metres: _rome-shaft-glsl.ts reads these. The wall is at 420 px to the metre and
 *  there are 120 px of it under the last photograph: the lip is 71 px and at most 109 (where one of the wall's bed
 *  joints would lie within `merge` over its top, its top is that joint). */
export const LIP = { height: 0.17, merge: 0.09, bevel: 0.03, under: 0.032 } as const;
/** The evening's haze (sRGB 0 to 255), down the page: under the stone it has the stone's warmth in it (the haze is
 *  lit by what it lies against); then the sky of the bridge frame; then, thinning, the cooler grey-blue that frame's
 *  sky has toward its top, so what is left of it over Florence's blue is not milk. */
const TONES: [number, [number, number, number]][] = [[0, [206, 211, 214]], [0.16, [190, 205, 218]], [0.45, [164, 190, 213]], [1, [120, 158, 196]]];

/** The mist over the wall's foot (?join=mist), css px on the page; _rome-shaft-glsl.ts reads these. `reach`: the
 *  stone is plain above this many px over the wall's end (the wall has 120 under the last photograph: 20 of plain
 *  stone are kept). The bank's middle line stands `low` to `low + relief` px over the end: mostly by one slow `swell`
 *  across the window (two sines: px per radian and phase, each), the rest by banks `bank` px long; `soft` to 2.3 times
 *  `soft` px of thinning on each side of it. `veil`: the most a thin veil of it higher on the stone hides. `warm`: how
 *  much of the stone's tone is left in the bank's body a hundred px up. `rail`: how much higher the bank may stand
 *  left of the rail's text's right edge (no photograph is there), eased over `railEase` px and back to the common
 *  height `railIn` px short of that edge. `stone`: the wall's mean tone there in the evening's light (sRGB, measured
 *  on the painted pixels); `haze`: the haze's top tone, which is TONES[0]. */
export const MIST = { reach: 100, low: 10, relief: 72, soft: 15, bank: 380, veil: 0.3, warm: 0.2, swell: [168, -2.6, 97, 1.3], rail: 70, railIn: 30, railEase: 240, stone: [173, 165, 152], haze: [206, 211, 214] } as const;
/** The mist under the wall: the haze thins from the wall's end itself (no whole band), over `thin[0]` to `thin[1]` of
 *  the reach (a slow field of its own, leaning to the swell's crests: here the sky is through it a hand under the
 *  wall, there a tongue of it hangs most of the way down; all of it is gone by the reach); under the swell's troughs it is whole for up to `hold` px first (the
 *  body of the bank lies lower there); `warp`: how far the banks carry its gradient up or down, as a share of that. */
const FOOT = { thin: [0.3, 1.1], hold: 76, warp: 0.16 } as const;

/** The bank as it is on main, the default (a faint warm fringe on its top, where the stone's darks are lifted to the
 *  stone's mean tone measured warmer than the stone in this light; under the wall two smooth blue lobes, drawn by a
 *  sine of its own and the title's opening). ?mist=new: the bank without them (MIST_LIFT, mistK), for Jack's eye. */
export const mistNew = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('mist') === 'new';
const OLD = !mistNew();
/** The tone the stone's darks are lifted to at the bank's top (_rome-shaft-glsl.ts, sRGB 0 to 255): the haze's own top
 *  tone at the stone's mean luminance. The stone there goes toward the mist's colour, never warmer than both: on this
 *  evening's wall the painted stone is greyer than MIST.stone, and lifting it to MIST.stone drew a tan band between
 *  the grey stone and the white bank (R minus B +16 to +21 against the stone's +5 to +11 and the haze's -8). */
export const MIST_LIFT: readonly number[] = OLD ? MIST.stone : (() => {
  const lin = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const enc = (l: number) => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
  const lum = (c: readonly number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const k = lum(MIST.stone) / lum(MIST.haze);
  return MIST.haze.map((v) => enc(lin(v) * k));
})();

const lin8 = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum8 = (c: readonly number[]) => 0.2126 * lin8(c[0]) + 0.7152 * lin8(c[1]) + 0.0722 * lin8(c[2]);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
function toneAt(k: number): [number, number, number] {
  for (let i = 1; i < TONES.length; i++) {
    if (k <= TONES[i][0]) {
      const [a, ca] = TONES[i - 1], [b, cb] = TONES[i];
      const t = clamp01((k - a) / (b - a));
      return [0, 1, 2].map((j) => ca[j] + (cb[j] - ca[j]) * t) as [number, number, number];
    }
  }
  return TONES[TONES.length - 1][1];
}
/** How much of the haze there is, k from 0 (the stone's foot) to 1 (its reach): whole, then a long soft shoulder and
 *  a longer tail (no knee to see at either end). */
function cover(k: number): number {
  const w = HAZE.whole / HAZE.reach;
  if (k <= w) return 1;
  const t = clamp01((k - w) / (1 - w));
  const s = 1 - t;
  // smootherstep's shoulder at the head, a squared tail at the foot
  return s * s * s * (s * (s * 6 - 15) + 10) * (0.35 + 0.65 * s);
}

// ---- the banks: a still field of value noise over the page (css px), 0 to 1
function hash2(i: number, j: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * u * (u * (u * 6 - 15) + 10);
  v = v * v * v * (v * (v * 6 - 15) + 10);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Value noise in octaves (each 2.03 times finer, half as strong), 0 to 1. */
function fbm(x: number, y: number, octaves: number): number {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * vnoise(x + 17.3 * i, y + 5.1 * i);
    t += a;
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return s / t;
}
/** The mist's cover, k from 0 to 1: whole only at 0 (level there, so the stone's last tone carries into it without a
 *  knee), then falling all the way, with a long tail. */
function coverMist(k: number): number {
  const s = 1 - clamp01(k) ** 1.6;
  return s * s * s;
}
/** The slow swell across the window, 0 to 1: the same one the bank's top on the stone rides (_rome-shaft-glsl.ts). */
function swellAt(x: number): number {
  return (0.5 + 0.5 * (0.85 * Math.sin(x / MIST.swell[0] + MIST.swell[1]) + 0.15 * Math.sin(x / MIST.swell[2] + MIST.swell[3]))) ** 1.4;
}
/** Where on the haze's own gradient (k) the place x, y (css px from the haze's top left) is read, in the mist. Under
 *  a crest of the swell the haze begins to thin at the wall's end and is deep; under a trough it is whole a while
 *  first and then thins sooner; and long level banks carry it up and down (nothing at the top rows, the stone's last
 *  tone, and nothing at the foot: no edge there). */
function mistKOld(x: number, y: number, reach: number): number {
  const sw = swellAt(x);
  let hold = FOOT.hold * (1 - sw) ** 1.2 * (0.6 + 0.4 * vnoise(x / 260 + 2.2, 0.5));
  const g = 0.25 * sw + 0.33 * (0.5 + 0.5 * Math.sin(x / 131 + 0.4)) + 0.42 * vnoise(x / 420 + 11, y / 360);
  // (an opening in the bank over the title's own lines, which stand left of the dome: the mist is shallower there, so
  // the title is not kept waiting long; kept gentle, a deeper opening drew a hard arch in the bank)
  const w = document.documentElement.clientWidth;
  const o0 = clamp01((x / w + 0.1) / 0.25), o1 = clamp01((0.8 - x / w) / 0.3);
  const open = o0 * o0 * (3 - 2 * o0) * o1 * o1 * (3 - 2 * o1);
  // (in a short window Florence's title has little room before the dome reaches its lines: there the opening is
  // deeper and the bank's body is not held over it, at the price of a harder lower edge to the bank)
  const short = clamp01((1150 - window.innerHeight) / 200) * open;
  reach *= 1 - (0.58 + 0.17 * short / Math.max(open, 1e-6)) * open;
  hold *= 1 - 0.8 * short;
  let deep = FOOT.thin[0] + (FOOT.thin[1] - FOOT.thin[0]) * g;
  deep += (Math.min(deep, 0.5) - deep) * short;
  let k = Math.max(0, y - hold) / (reach * deep);
  // (whatever its depth, gone by the reach: the last two fifths draw every column's k up to 1)
  const e = clamp01((y / reach - 0.6) / 0.4);
  k += Math.max(0, 1 - k) * e * e;
  if (k >= 1) return 1;
  const n = 0.6 * vnoise(x / 560, y / 150) + 0.28 * vnoise(x / 210 + 7.3, y / 64 + 3.1) + 0.12 * vnoise(x / 90 + 1.7, y / 30 + 9.4);
  const s0 = clamp01(k / 0.1), s1 = clamp01((1 - k) / 0.25);
  const amp = FOOT.warp * s0 * s0 * (3 - 2 * s0) * s1 * s1 * (3 - 2 * s1);
  return clamp01(k + amp * (n - 0.5) * 2.6);
}
/** The mist with ?mist=new (October 16, 2026; the default is the above): the same haze and the same banks, with no shape a program
 *  would draw. The old underside was two smooth blue lobes: a sine of 820 px gave the bank's depth its rhythm, and the
 *  title's opening had smooth sides and a level floor beside a deep bank. Here there is no sine (banks of three sizes
 *  instead); each column's depth is deeper by banks of two sizes, down to some 120 px, drifting slowly down the page
 *  and read on a slant (finer, or square to the window, they drew soft vertical blocks at 1:1), so the underside is
 *  ragged along the window; only ever deeper than the bank's own, so its edges are about as soft as before (the steepest fall of the cover per css px, against the old one: 0.020 / 0.016 at 2000x1200, 0.020 /
 *  0.020 at 1920x1080, 1680x1050 and 1440x900 the same, 0.039 / 0.035 at 1280x720); the opening's sides wander; in
 *  a short window the bank beside the opening is shallow too, so there is one shallow bank, not a mesa beside a deep
 *  one. Nothing varies fast down the page, so no level folds back into layers. The first rows are the stone's last
 *  tone, whole (the seam), and all of it is gone by the reach, as before. Over the title's lines the bank is no
 *  deeper: the floor rows (css px under the wall's end where it has left them) at 2000x1200 / 1920x1080 / 1680x1050 /
 *  1440x900 / 1366x768 / 1280x720 were 200 / 144 / 126 / 68 / 61 / 56 and are 200 / 144 / 126 / 60 / 53 / 56. */
const RAG = { depth: 0.5, px: 240, down: 420, gain: 1.6, title: 0.3 } as const;
const OPEN = { side: 0.12, tall: 0.12, short: 0.1, beside: 0.7 } as const;
function mistK(x: number, y: number, reach: number): number {
  if (OLD) return mistKOld(x, y, reach);
  const w = document.documentElement.clientWidth;
  const sw = swellAt(x);
  const hold0 = FOOT.hold * (1 - sw) ** 1.2 * (0.6 + 0.4 * vnoise(x / 260 + 2.2, 0.5));
  const g = 0.25 * sw + 0.75 * fbm(x / 520 + 11, y / 700, 3);
  // (the opening over the title's lines, as before, its sides wandering along the window)
  const xo = x / w + OPEN.side * (fbm(x / 260 + 5, 2.3, 2) - 0.5);
  const o0 = clamp01((xo + 0.1) / 0.25), o1 = clamp01((0.8 - xo) / 0.3);
  const open = o0 * o0 * (3 - 2 * o0) * o1 * o1 * (3 - 2 * o1);
  const sh = clamp01((1150 - window.innerHeight) / 200);
  const short = sh * open;
  reach *= 1 - (0.58 + 0.17 * short / Math.max(open, 1e-6)) * open;
  // (a little more open over the title, where the ragged depth below takes some of it back)
  reach *= 1 - (OPEN.tall * (1 - sh) + OPEN.short * sh) * open;
  // (a short window: the bank beside the opening shallower too, so the whole bank is one shallow bank there)
  reach *= 1 - OPEN.beside * sh * (1 - open);
  const hold = hold0 * (1 - 0.8 * short);
  let deep = FOOT.thin[0] + (FOOT.thin[1] - FOOT.thin[0]) * g;
  deep += (Math.min(deep, 0.5) - deep) * short;
  // (the ragged underside: each column deeper by banks of two sizes, drifting slowly down the page and read on a slant,
  // so they are neither columns nor squares on the noise's lattice; less over the title's lines, half that there in a
  // short window)
  const r = clamp01((fbm(x / RAG.px + y / 700 + 9.1, y / RAG.down - x / 1100 + 0.37, 2) - 0.5) * 2 * RAG.gain);
  deep *= 1 + RAG.depth * r * (1 - 0.5 * short) * (1 - RAG.title * open);
  let k = Math.max(0, y - hold) / (reach * deep);
  const e = clamp01((y / reach - 0.6) / 0.4);
  k += Math.max(0, 1 - k) * e * e;
  if (k >= 1) return 1;
  const n = 0.6 * vnoise(x / 560, y / 150) + 0.28 * vnoise(x / 210 + 7.3, y / 64 + 3.1) + 0.12 * vnoise(x / 90 + 1.7, y / 30 + 9.4);
  const s0 = clamp01(k / 0.1), s1 = clamp01((1 - k) / 0.25);
  const amp = FOOT.warp * s0 * s0 * (3 - 2 * s0) * s1 * s1 * (3 - 2 * s1);
  return clamp01(k + amp * (n - 0.5) * 2.6);
}
/** The rail's lines stand about here across the page (css px). */
const RAIL_X = 90;

/** The reach of the haze in px for this window. */
const reachPx = () => Math.round(HAZE.reach * window.innerHeight);

let floorKey = '', floorK = 1;
/** The lowest scroll offset at which a title pinned with its head `titleBottom` px down the window (the mist leaves a
 *  title's head last: it goes up the window as the page goes down) stands on a sky the
 *  haze has all but left (a twentieth of it). 0 when there is no haze. */
export function titleFloor(titleBottom: number): number {
  if (joinMode() === 'off') return 0;
  let k = 1;
  if (joinMode() === 'mist') {
    // (the mist: the lowest row over which any of it across the window is more than that, asked of the banks
    // themselves, once for a window's size)
    const w = document.documentElement.clientWidth, h = reachPx(), key = `${w}x${h}`;
    if (key !== floorKey) {
      floorKey = key;
      floorK = 1;
      scan: for (let y = h - 8; y > 0; y -= 8) {
        // (only under the title's own lines, which stand left of the dome: the mist elsewhere in the window does not
        // touch them; a tenth of it, since the title must also stand its 0.45 of a screen at every size)
        for (let x = Math.round(0.18 * w); x < 0.48 * w; x += 16) if (coverMist(mistK(x, y, h)) >= 0.1) break scan;
        floorK = y / h;
      }
    }
    k = floorK;
  } else while (k > 0 && cover(k - 0.01) < 0.05) k -= 0.01;
  return LINES.florenceTop() + k * reachPx() - titleBottom;
}

let mounted = false;
/** Lay the haze in the head of Florence's track. Call once, when the room's light mounts. */
export function mountJoin(room: HTMLElement): () => void {
  const track = room.querySelector<HTMLElement>('[data-hc-passage="duomo"]');
  const mode = joinMode();
  if (mounted || !track || mode === 'off') return () => {};
  mounted = true;
  const mist = mode === 'mist';
  const haze: HTMLElement = document.createElement(mist ? 'canvas' : 'div');
  haze.dataset.hcJoin = mode;
  const N = 48;
  const stops: string[] = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N, c = toneAt(k), a = cover(k);
    stops.push(`rgba(${c.map((v) => Math.round(v)).join(',')},${a.toFixed(4)}) ${(k * 100).toFixed(2)}%`);
  }
  // (from the window's left edge to its right, whatever the track's own box: the same field under the rail as under
  // the photographs' column)
  haze.style.cssText = `position:absolute;z-index:-1;top:0;height:0;pointer-events:none;${mist ? '' : `background:linear-gradient(to bottom,${stops.join(',')});`}`;
  // The mist: the same tones and the same cover, each read where the banks put it. Drawn once, at half the css size
  // (its finest feature is some thirty px), with a still dither of half a level so its long slopes do not band; the
  // first rows are the stone's last tone, flat and whole, to the level.
  let baked = '';
  const bake = (w: number, h: number) => {
    const key = `${w}x${h}`;
    if (!mist || key === baked || w <= 0 || h <= 0) return;
    baked = key;
    const cv = haze as HTMLCanvasElement;
    const cw = Math.max(2, Math.round(w / 2)), ch = Math.max(2, Math.round(h / 2));
    cv.width = cw;
    cv.height = ch;
    const c2 = cv.getContext('2d');
    if (!c2) return;
    const img = c2.createImageData(cw, ch);
    const d = img.data;
    for (let j = 0, o = 0; j < ch; j++) {
      const y = ((j + 0.5) / ch) * h;
      for (let i = 0; i < cw; i++, o += 4) {
        const k = j < 2 ? 0 : mistK(((i + 0.5) / cw) * w, y, h);
        const c = toneAt(k), a = coverMist(k);
        const n = j < 2 ? 0 : hash2(i * 3 + 1, j * 5 + 2) - 0.5;
        d[o] = Math.round(c[0] + n);
        d[o + 1] = Math.round(c[1] + n);
        d[o + 2] = Math.round(c[2] + n);
        d[o + 3] = Math.round(a * 255 + (a > 0.004 && a < 0.996 ? n : 0));
      }
    }
    c2.putImageData(img, 0, 0);
  };
  const place = () => {
    const r = track.getBoundingClientRect();
    // (from the device pixel's row the track's top is in: Rome's stone ends on that row and Florence's sky begins on it)
    const dp = devicePixelRatio || 1, top = r.top + window.scrollY;
    haze.style.top = `${Math.floor(top * dp) / dp - top}px`;
    haze.style.left = `${-r.left}px`;
    haze.style.width = `${document.documentElement.clientWidth}px`;
    haze.style.height = `${reachPx()}px`;
    bake(document.documentElement.clientWidth, reachPx());
  };
  place();
  // over the track's canvases (their holder is z-index -1 in the track's own stack, hung when the scene mounts), under
  // its title and every photograph: the same level, later in the track
  track.appendChild(haze);
  const mo = new MutationObserver(() => {
    if (track.lastElementChild !== haze) track.appendChild(haze);
  });
  mo.observe(track, { childList: true });
  addEventListener('resize', place);
  // the rail's inks: what is behind the rail's lines through the haze
  let asking = false;
  const unregister = registerShaftGround({
    id: 'join-haze',
    lumAt(docY: number): number | null {
      if (asking) return null;
      const top = LINES.florenceTop(), k0 = (docY - top) / reachPx();
      if (k0 < 0 || k0 >= 1) return null;
      const k = mist ? mistK(RAIL_X, docY - top, reachPx()) : k0;
      const a = mist ? coverMist(k) : cover(k);
      if (a < 0.02) return null;
      asking = true;
      const under = shaftLumAt(docY) ?? 0.03;
      asking = false;
      return a * lum8(toneAt(k)) + (1 - a) * under;
    },
  });
  return () => {
    mo.disconnect();
    removeEventListener('resize', place);
    unregister();
    haze.remove();
    mounted = false;
  };
}
