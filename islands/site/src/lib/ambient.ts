// Ambient room colour from the photographs in view (vision section 3, palette layer;
// handoff section 5, "Ambient palette" gate).
//
// ambient() blends the swatches of every photo in view in OKLab, each photo weighted
// by its visible area and each swatch by its pixel share, then clamps the result so
// the photographs always win: OKLCH lightness at most AMBIENT_MAX_L, chroma at most
// AMBIENT_MAX_C, and chroma reduced further, hue and lightness kept, until the colour
// is inside sRGB. Averaging a and b means coherent sets keep their hue (Abisko at night
// goes to a dark green) and mixed sets fall toward neutral.
//
// Lightness is clamped, not rescaled. Nearly every photograph blends above L 0.14, so
// rooms share the ceiling and differ by hue; rescaling 0..1 onto 0..0.14 was tried on the
// fourteen real palettes and put every room at sRGB 0 to 10 per channel, which reads as
// plain black (docs/photography-run/reports/T2.md).
//
// Any input returns a finite colour inside the clamps. No usable swatch at all returns
// AMBIENT_NEUTRAL. The swatches describe the files, not the scenes, so neither does this.

export const AMBIENT_MAX_L = 0.28;
export const AMBIENT_MAX_C = 0.08;

/**
 * Hallstatt review (September 30): the room has to visibly change colour, stack green-gold,
 * February blue-grey, the night black. A photo's lightness is its ground tone, the swatch at
 * GROUND_SHARE of its pixels counted from the darkest (a night sky stays black even when the
 * Milky Way is bright), less LIGHTNESS_OFFSET, clamped to 0..AMBIENT_MAX_L; its hue is the
 * pixel-weighted mean of its swatches, with the chroma raised by CHROMA_GAIN and clamped to
 * AMBIENT_MAX_C. Photos in view blend by visible area.
 */
export const GROUND_SHARE = 0.3;
export const LIGHTNESS_OFFSET = 0.1;
export const CHROMA_GAIN = 1.6;

export interface Oklch {
  /** OKLab lightness, 0..AMBIENT_MAX_L */
  l: number;
  /** chroma, 0..AMBIENT_MAX_C */
  c: number;
  /** hue in degrees, 0 <= h < 360; 0 when c is 0 */
  h: number;
}

/** Structurally compatible with the content set's Swatch (hex, oklch [L, C, h], weight). */
export interface AmbientSwatch {
  hex?: string;
  oklch?: readonly number[];
  weight?: number;
}

export interface InView {
  palette: readonly AmbientSwatch[];
  /** Visible area of the photo, any unit shared by the whole call (px², fraction). */
  area: number;
}

/** Returned when nothing usable is in view: neutral at the lightness ceiling. */
export const AMBIENT_NEUTRAL: Readonly<Oklch> = Object.freeze({ l: AMBIENT_MAX_L, c: 0, h: 0 });

// Swatch chroma above any display gamut is capped before blending so sums stay finite.
const MAX_INPUT_C = 0.5;
const ZERO_C = 1e-6;

type Lab = [number, number, number];

function finite(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(x: number): number {
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
}

function linearToOklab(r: number, g: number, b: number): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function parseHex(hex: unknown): Lab | null {
  if (typeof hex !== 'string') return null;
  let h = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, (d) => d + d);
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  const n = parseInt(h, 16);
  return linearToOklab(
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  );
}

/** A swatch as OKLab: its oklch triple when that is usable, else its hex, else null. */
function swatchLab(s: AmbientSwatch | null | undefined): Lab | null {
  if (!s || typeof s !== 'object') return null;
  const t = s.oklch;
  if (Array.isArray(t) && t.length >= 3 && finite(t[0]) && finite(t[1]) && finite(t[2])) {
    const L = Math.min(1, Math.max(0, t[0]));
    const C = Math.min(MAX_INPUT_C, Math.max(0, t[1]));
    const h = (t[2] * Math.PI) / 180;
    return [L, C * Math.cos(h), C * Math.sin(h)];
  }
  const lab = parseHex(s.hex);
  if (!lab) return null;
  return [Math.min(1, Math.max(0, lab[0])), lab[1], lab[2]];
}

function inSrgb(L: number, a: number, b: number): boolean {
  const eps = 1e-7;
  return oklabToLinear(L, a, b).every((v) => v >= -eps && v <= 1 + eps);
}

/** Largest chroma <= c at lightness l and hue h (radians) that sRGB can show. */
function gamutChroma(l: number, c: number, h: number): number {
  const ca = Math.cos(h);
  const sa = Math.sin(h);
  if (inSrgb(l, c * ca, c * sa)) return c;
  let lo = 0;
  let hi = c;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (inSrgb(l, mid * ca, mid * sa)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Ambient colour for the photos in view. Pass every photo with any visible area;
 * weights are relative, so px² and fractions both work.
 */
export function ambient(inView: readonly InView[] | null | undefined): Oklch {
  const items = Array.isArray(inView) ? inView : [];
  let maxArea = 0;
  for (const it of items) {
    if (it && finite(it.area) && it.area > 0 && it.area > maxArea) maxArea = it.area;
  }
  if (!(maxArea > 0)) return { ...AMBIENT_NEUTRAL };

  let wSum = 0;
  let L = 0;
  let A = 0;
  let B = 0;
  for (const it of items) {
    if (!it || !finite(it.area) || it.area <= 0 || !Array.isArray(it.palette)) continue;
    const area = it.area / maxArea; // 0..1, so products stay finite for any finite area
    const usable: Array<[Lab, number]> = [];
    let pSum = 0;
    for (const s of it.palette) {
      const w = s && finite(s.weight) && s.weight > 0 ? s.weight : 0;
      if (w === 0) continue;
      const lab = swatchLab(s);
      if (!lab) continue;
      usable.push([lab, w]);
      pSum += w;
    }
    if (!(pSum > 0) || !Number.isFinite(pSum)) continue;
    // Hue: the pixel-weighted mean of the swatches. Lightness: the ground tone.
    let a = 0;
    let b = 0;
    for (const [lab, w] of usable) {
      a += (w / pSum) * lab[1];
      b += (w / pSum) * lab[2];
    }
    const byL = [...usable].sort((x, y) => x[0][0] - y[0][0]);
    let acc = 0;
    let ground = byL[byL.length - 1][0][0];
    for (const [lab, w] of byL) {
      acc += w / pSum;
      if (acc >= GROUND_SHARE) {
        ground = lab[0];
        break;
      }
    }
    wSum += area;
    L += area * ground;
    A += area * a;
    B += area * b;
  }
  if (!(wSum > 0)) return { ...AMBIENT_NEUTRAL };

  const l = Math.min(AMBIENT_MAX_L, Math.max(0, L / wSum - LIGHTNESS_OFFSET));
  const a = A / wSum;
  const b = B / wSum;
  const hue = Math.atan2(b, a);
  let c = Math.min(AMBIENT_MAX_C, Math.hypot(a, b) * CHROMA_GAIN);
  c = gamutChroma(l, c, hue);
  if (!(c > ZERO_C)) return { l, c: 0, h: 0 };
  const h = (((hue * 180) / Math.PI) % 360 + 360) % 360;
  return { l, c: Math.min(AMBIENT_MAX_C, c), h: h >= 360 ? 0 : h };
}

/**
 * The accent that goes with an ambient: same hue, light enough to read on it (signature
 * line, map dot), chroma a little above the ambient's and inside sRGB.
 */
export function accent(c: Oklch): Oklch {
  const l = 0.86;
  const h = (c.h * Math.PI) / 180;
  const want = Math.min(0.12, Math.max(0.03, c.c * 1.5 + 0.02));
  return { l, c: c.c > ZERO_C ? gamutChroma(l, want, h) : 0, h: c.h };
}

/** CSS Color 4 string, e.g. "oklch(0.1400 0.0213 233.91)". */
export function ambientCss(c: Oklch): string {
  return `oklch(${c.l.toFixed(4)} ${c.c.toFixed(4)} ${c.h.toFixed(2)})`;
}

/** Gamma-encoded sRGB channels 0..1, clipped. */
export function oklchToSrgb(c: Oklch): [number, number, number] {
  const h = (c.h * Math.PI) / 180;
  const lin = oklabToLinear(c.l, c.c * Math.cos(h), c.c * Math.sin(h));
  return lin.map((v) => linearToSrgb(Math.min(1, Math.max(0, v)))) as [number, number, number];
}

/** "#rrggbb" for places that cannot take oklch(), such as meta theme-color. */
export function oklchToHex(c: Oklch): string {
  return (
    '#' +
    oklchToSrgb(c)
      .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}
