// The way into the library, as numbers: the one source of truth for the ground from the opener's foot through the
// passage to the end of the reading room, and for everything timed against it (the inks' switch, the green lights,
// the line). Pure functions, no DOM: _library-ground.ts paints the ground (the only layer that colours it),
// _ambient.ts fades the opener's tints, _library-entry.ts draws the lights and the line; all of them read the
// passage's progress from passageProgress() with the room's own section geometry, so no two layers can disagree.
// The library's date line takes its ink from labelInk() on the same ground (_library-entry.ts sets it).
//
// The ground at a scroll position is a vertical gradient over the whole screen (rail included): the colour at
// screen height s (0 top, 1 bottom) is the journey's colour J at progress p + SPREAD * (s - 0.5), so the screen is
// always a little darker toward the bottom, where the library is, and the whole of it descends as you scroll.
// J runs in OKLab through a monotone cubic (no overshoot, no plateaus, no corners): the opener's sand, a neutral
// warm grey dusk, black (Jack's fourth review: one smooth gradient, ending in black; no amber stretch).
// Lightness falls monotonically and chroma with it, never above the sand's 0.0355; the end is the reading room's
// black, the faintest blue in it (sRGB 3 5 9), and the library keeps it, plain, to its foot.

export type Lab = [number, number, number];
export type Lch = [number, number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** The room's day ground (_room.ts dayGround, the coast's SAND_GROUND): the opener is served on it. */
export const SAND: Lch = [0.9002, 0.0355, 72.87];
/** How much of the journey one screen spans, top to bottom (the in-screen depth): 0.12, a little less through the
 *  fall (where the journey itself is steep, so the depth still shows and the rail's text spends less time on the
 *  middle lightnesses). Its slope stays under 2, so the ground still darkens with scroll at every height. */
export const SPREAD = 0.12;
export const spreadAt = (p: number) => SPREAD - 0.07 * (1 - smooth(Math.abs(p - 0.5) / 0.12));
/** The passage's height in viewport heights (_room.ts: gap { vh: 70 }). */
export const GAP_VH = 0.7;

// the journey's stops: progress, then OKLCH. Chroma only falls from the sand's (the dusk greys rather than warms),
// the hue stays the sand's until the colour is nearly neutral, and the last tenth of lightness is the room's black.
const STOPS: [number, number, number, number][] = [
  [0.0, SAND[0], SAND[1], SAND[2]], // the opener's sand (sRGB 237 219 197)
  [0.22, 0.885, 0.029, 73], // the light going, a little greyer (229 215 197)
  [0.36, 0.815, 0.02, 72], // neutral warm grey dusk (203 193 181)
  [0.46, 0.66, 0.014, 70], // the fall through the middle (the inks switch near 0.5)
  [0.54, 0.48, 0.01, 68], // grey (97 93 88)
  [0.62, 0.33, 0.007, 65],
  [0.72, 0.205, 0.0055, 62], // nearly black, still neutral (25 23 21)
  [0.84, 0.135, 0.01, 256],
  [1.0, 0.115, 0.013, 258], // the reading room's black (3 5 9; near the water's black, which its iris opens out of)
];

export const toLab = ([l, c, h]: Lch): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
export const toLch = ([l, a, b]: Lab): Lch => {
  const c = Math.hypot(a, b);
  return [l, c, c < 1e-7 ? 0 : (((Math.atan2(b, a) * 180) / Math.PI) % 360 + 360) % 360];
};

// Monotone cubic (Fritsch-Carlson) per channel, with flat ends: the slope is zero at the sand and at the reading
// room, so the journey meets the plain grounds on either side without a corner.
const XS = STOPS.map((s) => s[0]);
const CH = [0, 1, 2].map((k) => STOPS.map((s) => toLab([s[1], s[2], s[3]])[k]));
function slopes(ys: number[]): number[] {
  const n = ys.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (XS[i + 1] - XS[i]));
  const m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const w1 = 2 * (XS[i + 1] - XS[i]) + (XS[i] - XS[i - 1]);
      const w2 = (XS[i + 1] - XS[i]) + 2 * (XS[i] - XS[i - 1]);
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return m; // m[0] = m[n-1] = 0: flat ends
}
const M = CH.map(slopes);

/** The journey's colour at progress q (clamped to the sand before 0 and the reading room after 1), OKLab. */
export function journey(q: number): Lab {
  if (q <= XS[0]) return [CH[0][0], CH[1][0], CH[2][0]];
  const n = XS.length;
  if (q >= XS[n - 1]) return [CH[0][n - 1], CH[1][n - 1], CH[2][n - 1]];
  let i = 0;
  while (q > XS[i + 1]) i++;
  const h = XS[i + 1] - XS[i];
  const t = (q - XS[i]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return [0, 1, 2].map((k) => h00 * CH[k][i] + h10 * h * M[k][i] + h01 * CH[k][i + 1] + h11 * h * M[k][i + 1]) as Lab;
}

/** The ground at passage progress p and screen height s (0 top, 1 bottom). */
export const groundAt = (p: number, s: number): Lab => journey(p + spreadAt(p) * (s - 0.5));

/** The reading room's ground (the journey's end), OKLab. */
export const ROOM_GROUND: Lab = journey(1);

/**
 * The passage's progress: 0 when the screen's middle meets the passage's top (the opener's foot), 1 when it meets
 * its foot (the library's top). The room's own ground (components/room/ground.ts) is computed the same way.
 */
export function passageProgress(gapTop: number, gapH: number, vh: number): number {
  return gapH > 1 ? (vh / 2 - gapTop) / gapH : vh / 2 > gapTop ? 1 : 0;
}

/** The opener's coloured tints (the living ground beside the first photograph): faded out as the dusk comes. */
export const openerTint = (p: number) => 1 - smooth((p - 0.1) / 0.3);

/** The line ("The evening before ... darker"): it shows where the passage is dark, and goes as the first rows come. */
export const lineOpacity = (p: number) => smooth((p - 0.6) / 0.12) * (1 - smooth((p - 1.08) / 0.22));
/** The line's place on screen (its box's middle, a share of the screen's height): 72% down the passage. */
export const LINE_AT = 0.72;
export const lineScreenY = (p: number) => 0.5 + (LINE_AT - p) * GAP_VH;

/**
 * The green lights: how many of the field's lamps are wanted at progress p (0..1). They come as the ground
 * darkens, fill the passage, thin as the first photograph arrives, and a few linger in the margins beside the
 * first rows (about two screens into the library), then none.
 */
export function lightDensity(p: number): number {
  const into = (p - 1) * GAP_VH; // screens past the library's top at mid-screen
  const rise = smooth((p - 0.46) / 0.3);
  const thin = 1 - 0.8 * smooth(into / 0.45);
  const gone = 1 - smooth((into - 1.2) / 0.8);
  return rise * thin * gone;
}
/** Whether a light may show at a place on screen whose ground has lightness L (only where it is dark). */
export const lightVis = (L: number) => smooth((0.6 - L) / 0.24);
/** After this far into the library (progress), new lights appear only in the margins beside the rows. */
export const MARGINS_FROM = 1.12;

/** The fixed ground's opacity: whole from the page's top to the library; at the library's foot it gives way to the
 *  water's iris exactly as the library's black did (its share of the screen, only under the night inks). */
export function groundOpacity(p: number, libBottomOnScreen: number, nightInk: boolean): number {
  if (p <= 1) return 1;
  return nightInk ? smooth((libBottomOnScreen - 0.15) / 0.5) : 0;
}

// --- colour arithmetic, for the painters and the checks ----------------------------------------------------

export function labToLinear([L, a, b]: Lab): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l_ ** 3;
  const m3 = m_ ** 3;
  const s3 = s_ ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}
const enc = (x: number) => {
  const v = clamp01(x);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
};
/** OKLab to 8-bit sRGB. */
export const labToRgb = (c: Lab): [number, number, number] => labToLinear(c).map((v) => Math.round(255 * enc(v))) as [number, number, number];
/** WCAG relative luminance of an 8-bit sRGB colour. */
export function luminance([r, g, b]: [number, number, number]): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(x: [number, number, number], y: [number, number, number]): number {
  const [p, q] = [luminance(x), luminance(y)].sort((u, v) => v - u);
  return (p + 0.05) / (q + 0.05);
}
export const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const labCss = ([l, a, b]: Lab, alpha = 1) =>
  alpha >= 1 ? `oklab(${l.toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)})` : `oklab(${l.toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)} / ${alpha.toFixed(3)})`;

/** The ground over the screen at progress p, as CSS: a top-to-bottom gradient sampled at n heights. */
export function groundCss(p: number, n = 9): string {
  const stops: string[] = [];
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    stops.push(`${labCss(groundAt(p, s))} ${(s * 100).toFixed(1)}%`);
  }
  return `linear-gradient(in oklab to bottom, ${stops.join(', ')})`;
}

/** A faint noise tile (data URL) laid over the grounds against banding. Browser only. */
let tile = '';
export function noiseTile(): string {
  if (tile) return tile;
  const n = 96;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v;
    im.data[i * 4 + 3] = 3 + Math.floor(Math.random() * 3);
  }
  g.putImageData(im, 0, 0);
  return (tile = c.toDataURL('image/png'));
}

/** The passage's progress for this frame, from the room's own section geometry (the same numbers every layer gets
 *  in the same frame): the passage runs from the opener's foot to the library's top. ?entry=0.6 pins it. */
let pinned: number | null | undefined;
export function passageAt(st: { scrollY: number; vh: number; sections: { id: string; top: number; bottom: number }[] }): number | null {
  if (pinned === undefined) {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('entry') : null;
    pinned = q !== null && /^-?[\d.]+$/.test(q) ? Number(q) : null;
  }
  if (pinned !== null) return pinned;
  const op = st.sections.find((s) => s.id === 'opener');
  const lib = st.sections.find((s) => s.id === 'library');
  if (!op || !lib) return null;
  return passageProgress(op.bottom - st.scrollY, lib.top - op.bottom, st.vh);
}

// --- the rail through the fall (the room's rule for passages: fully readable or fully gone) ------------------------

/** The rail's inks, as the room sets them: day (room.ts groundPalette on this sand: L 0.24 and 0.42, chroma
 *  min(0.03, 2 x the sand's), its hue) and night (room.ts INK, INK_MUTED). The scratch check asserts they match. */
const dayInk = (l: number) => labToRgb(toLab([l, Math.min(0.03, SAND[1] * 2), SAND[2]]));
export const RAIL_INKS = {
  day: [dayInk(0.24), dayInk(0.42)],
  night: [hexToRgb('#ebe7e0'), hexToRgb('#a8a39a')],
};

/** The progress at which the two main inks hold the same contrast on the ground at the screen's middle. */
function inkBalance(): number {
  let lo = 0.2;
  let hi = 0.9;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    const g = labToRgb(groundAt(m, 0.5));
    if (contrast(RAIL_INKS.day[0], g) > contrast(RAIL_INKS.night[0], g)) lo = m;
    else hi = m;
  }
  return lo;
}
/**
 * Where in the passage the room's ground may turn (the gap's data-swap; ground.ts: day before, night 6% after), so
 * that the room's inks flip at the balanced point (inkBalance: about 3.65:1 each; no ground lets both main inks hold
 * 4.5:1 there, and the rail is gone through it, railHidden). ground.ts flips the inks when its mixed ground passes
 * L 0.62, about 0.0225 of progress after the swap. Computed from the journey, so it follows any change to its stops
 * (0.479 for these).
 */
export const SWAP = inkBalance() - 0.0225;
/** Whether every rail ink of a set holds 4.5:1 at every height of the screen at progress p. */
export function railReadable(p: number, set: 'day' | 'night', rows = 48): boolean {
  for (let i = 0; i <= rows; i++) {
    const g = labToRgb(groundAt(p, i / rows));
    for (const ink of RAIL_INKS[set]) if (contrast(ink, g) < 4.5) return false;
  }
  return true;
}
let range: [number, number] | null = null;
/** The stretch of the passage (progress) the colours give the rail no readable inks: from the first progress at
 *  which the day inks fail anywhere on the screen to the last at which the night inks do. The ground darkens with
 *  scroll at every height, so the day inks fail everywhere after the first and the night inks everywhere before the
 *  last: with the room's ink flip inside it, this is exactly the stretch where the inks in force fail. */
export function railHideRange(): [number, number] {
  if (range) return range;
  let a = 1;
  let b = 0;
  for (let p = 0; p <= 1.2; p += 0.0005) {
    if (a === 1 && !railReadable(p, 'day')) a = p - 0.0005;
    if (!railReadable(p, 'night')) b = p + 0.0005;
  }
  return (range = [a, b]);
}
/** Padding each side, px of scroll: the rail starts to go this far before the first unreadable position (its fade
 *  takes 160 ms) and comes back this far after the last; leaving the hidden state needs twice it (no flapping). */
export const RAIL_PAD_PX = 48;
export function railHidden(p: number, vh: number, wasHidden: boolean): boolean {
  const [a, b] = railHideRange();
  // entering: within the padded range; leaving: only once outside a range padded twice over
  const pad = (RAIL_PAD_PX / (GAP_VH * vh)) * (wasHidden ? 2 : 1);
  return p > a - pad && p < b + pad;
}

// --- the library's date line through the fall ----------------------------------------------------------------------

type Rgb = [number, number, number];
/** The ground luminance at which black and white hold the same contrast (4.58:1 each): the one ground where an ink
 *  can switch and hold 4.5:1 on both sides of the switch. */
export const LABEL_TURN = Math.sqrt(0.0525) - 0.05;
const toward = (c: Rgb, end: Rgb, k: number): Rgb => c.map((v, i) => Math.round(v + (end[i] - v) * k)) as Rgb;
/**
 * The ink of the library's date line ("16 March 2026 · Melbourne", at the library's top) on the ground under it. The
 * line rides up through the fall in the column, so unlike the rail it cannot step out, and no switch between the
 * room's muted inks keeps it at 4.5:1 (both fail together from about 0.33 to 0.58 of the passage). So it keeps the
 * room's muted ink of its side wherever that holds `min`, and elsewhere the nearest colour that does: the day ink
 * deepened toward black over a light ground, the night ink lifted toward white over a dark one, turning sides at
 * LABEL_TURN (a little before the room's inks flip at 2000 x 1200, the line being low on the screen then). No box,
 * no halo. `min` keeps a margin over 4.5 for the painted gradient (sampled at nine heights, dithered: measured on
 * screen, its mean runs up to about 2 levels darker than this model in the light half, its grain about 3 either way).
 * Right at the turn nothing reaches `min`: there the line is black or white, 4.58:1.
 */
export function labelInk(ground: Rgb, min = 4.75): Rgb {
  const light = luminance(ground) > LABEL_TURN;
  const base = RAIL_INKS[light ? 'day' : 'night'][1];
  if (contrast(base, ground) >= min) return base;
  const end: Rgb = light ? [0, 0, 0] : [255, 255, 255];
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const m = (lo + hi) / 2;
    if (contrast(toward(base, end, m), ground) >= min) hi = m;
    else lo = m;
  }
  return toward(base, end, hi);
}
