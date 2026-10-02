// The way into the library, as numbers: the one source of truth for the ground from the opener's foot through the
// passage to the reading room, and for everything timed against it (the inks' switch, the green lights, the line).
// Pure functions, no DOM: _library-ground.ts paints the ground, _ambient.ts fades the opener's tints and lays the
// library's lamplight, _library-entry.ts draws the lights and the line; all of them read the passage's progress
// from passageProgress() with the room's own section geometry, so no two layers can disagree.
//
// The ground at a scroll position is a vertical gradient over the whole screen (rail included): the colour at
// screen height s (0 top, 1 bottom) is the journey's colour J at progress p + SPREAD * (s - 0.5), so the screen is
// always a little darker toward the bottom, where the library is, and the whole of it descends as you scroll.
// J runs in OKLab through a monotone cubic (no overshoot, no plateaus, no corners): the opener's sand, a soft warm
// dusk, a fall through the middle lightnesses, deep amber-brown, the reading room's blue-black. Lightness falls
// monotonically; chroma stays at or under 0.055.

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

// the journey's stops: progress, then OKLCH
const STOPS: [number, number, number, number][] = [
  [0.0, SAND[0], SAND[1], SAND[2]], // the opener's sand
  [0.16, 0.888, 0.04, 68], // late afternoon, a touch warmer
  [0.33, 0.845, 0.046, 61], // soft warm dusk
  [0.41, 0.79, 0.05, 57], // the light going
  [0.47, 0.64, 0.055, 53], // the fall through the middle (the inks switch here)
  [0.53, 0.47, 0.055, 50],
  [0.6, 0.35, 0.05, 50], // amber dusk indoors
  [0.75, 0.23, 0.037, 48], // deep amber-brown
  [0.9, 0.148, 0.016, 262], // the floor's blue-black
  [1.0, 0.115, 0.013, 258], // the reading room (near the water's black, which its iris opens out of)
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

/** Where in the passage the room's ground may turn (the gap's data-swap; ground.ts: day before, night 6% after). */
export const SWAP = 0.469;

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

// --- the library's lamplight on its ground (item: "a little glow ... coming off where there's light") ---------

/**
 * A photograph's edge colour (OKLCH, from edges.json) as the dark room's echo of it: low in lightness (at most
 * 0.25, so the rail's muted ink keeps well over 4.5:1), its chroma restrained, its hue kept (amber stays amber,
 * the floor's teal stays teal); a nearly grey edge takes the room's own blue-black. Returned with how strongly it
 * should glow: a lit edge (the desks under their lamps) more than a dark one.
 */
export function lamplight([l, c, h]: Lch): { lab: Lab; glow: number } {
  const room = toLch(ROOM_GROUND);
  const L = Math.min(0.25, room[0] + Math.max(0, l - room[0]) * 0.42);
  const C = Math.min(0.05, c * 0.8);
  const w = Math.min(1, c / 0.03);
  const rl = toLab(room);
  const a = C * Math.cos((h * Math.PI) / 180) * w + rl[1] * (1 - w);
  const b = C * Math.sin((h * Math.PI) / 180) * w + rl[2] * (1 - w);
  return { lab: [L, a, b], glow: 0.55 + 0.45 * smooth((l - 0.12) / 0.3) };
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
