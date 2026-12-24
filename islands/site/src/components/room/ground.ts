// The ground of a room whose sections declare dark or light (the Abisko room: night, day, night).
// Pure functions; room-client.ts calls them every scroll frame and site/scripts can test them.
//
// A dark section's ground is the live ambient (lib/ambient.ts, at its clamps). A light section's is
// the room's day ground (room.ts groundPalette). Between two sections of different grounds the
// room puts a gap of about one viewport (.ground-gap), and the ground is interpolated as the middle
// of the viewport crosses it:
// - dark to light, a whiteout: the ground lightens to the day ground, and a pale whiteness rises
//   from the bottom of the viewport ahead of it (`rise`, led by the viewport's bottom edge); when a
//   layer draws its own cover (GapBox.swap), the ground holds night under it and changes at once;
// - light to dark, blue hour: white to a deep blue at the gap's middle, then to the night ambient.
// Ordinary scrolling only: nothing here moves the page.
import type { Oklch } from '../../lib/ambient.ts';

export type Phase = 'night' | 'whiteout' | 'day' | 'blue-hour' | 'dusk';

/**
 * A light-to-dark change of ground spread over a stretch of scroll longer than its gap (RoomSection.gap.dusk; the
 * Wyoming room, October 5, 2026). Off unless a room sets it. The ground is a function of `scrollY` alone: day ground
 * while `scrollY < start`, the path's last stop from `end` on (and through the dark section after it, as its fixed
 * colour), and between them it walks `path` (from `from`, or the day ground) with its OKLab lightness linear in scroll
 * (eased in and out over DUSK_SHOULDER of the stretch at each end), its a and b piecewise linear in lightness
 * between the stops. The stops' lightnesses must fall monotonically. Phase 'dusk' (no halo on the rail: the room's
 * inks are computed from the ground, inksOn below).
 */
export interface Dusk {
  /** scrollY at which the change begins and at which it is complete, px */
  start: number;
  end: number;
  /** after the start: the colours passed through, the last one the dark ground */
  path: Oklch[];
  /**
   * The colour the change starts from, where a layer covers the whole window as it begins (the Wyoming room's living
   * ground, whose tints by the end of the day sit below the day ground's lightness): the ground moves to it there
   * unseen, so the change starts from the colour on screen. Default: the day ground.
   */
  from?: Oklch;
}
/** The share of a dusk's stretch over which its rate of change eases in (and, at the far end, out). */
export const DUSK_SHOULDER = 0.12;

/** Progress 0..1 to the share of a dusk's lightness change: linear, with quadratic ease-in and ease-out shoulders. */
export function duskEase(p: number): number {
  const s = DUSK_SHOULDER;
  const x = clamp01(p);
  const v = 1 / (1 - s); // the top rate, so the whole comes to 1
  if (x < s) return (v * x * x) / (2 * s);
  if (x > 1 - s) return 1 - (v * (1 - x) * (1 - x)) / (2 * s);
  return v * (x - s / 2);
}

/** The colour of a dusk at progress p: `stops` from the day ground to the dark ground, lightness by duskEase. */
export function duskAt(stops: readonly Oklch[], p: number): Oklch {
  const first = stops[0];
  const last = stops[stops.length - 1];
  const l = first.l + (last.l - first.l) * duskEase(p);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (l <= a.l && l >= b.l) return mix(a, b, a.l === b.l ? 0 : (a.l - l) / (a.l - b.l));
  }
  return l > first.l ? first : last;
}

/** WCAG 2 relative luminance of an OKLCH colour (sRGB-clipped). */
function luminance(c: Oklch): number {
  const h = (c.h * Math.PI) / 180;
  const a = c.c * Math.cos(h);
  const b = c.c * Math.sin(h);
  const l_ = c.l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = c.l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = c.l - 0.0894841775 * a - 1.291485548 * b;
  const [L, M, S] = [l_ ** 3, m_ ** 3, s_ ** 3];
  const rgb = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ].map((v) => Math.min(1, Math.max(0, v)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
/** "#rrggbb" to OKLCH. */
export function hexToOklch(hex: string): Oklch {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return lch([
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]);
}
/** WCAG 2 contrast of two OKLCH colours. */
export function contrastOk(x: Oklch, y: Oklch): number {
  const [p, q] = [luminance(x), luminance(y)].sort((m, n) => n - m);
  return (p + 0.05) / (q + 0.05);
}
const BLACK: Oklch = { l: 0, c: 0, h: 0 };
const WHITE: Oklch = { l: 1, c: 0, h: 0 };
/**
 * Inks computed from the ground (a room with a dusk): dark inks while the ground is lighter than the point where pure
 * black and pure white read equally on it (luminance about 0.18, OKLab L about 0.56), light inks below it, so the
 * polarity switches once. Each ink is the room's own colour for that polarity, moved along OKLab toward black (or
 * white) only as far as it must be to keep `want` contrast on the ground; next to the switch every ink is pure black
 * or white, which is 4.58:1 at the switch itself, the most any ink can have there.
 */
export function inksOn(
  bg: Oklch,
  day: readonly Oklch[],
  night: readonly Oklch[],
  want: readonly number[],
): { polarity: 'day' | 'night'; inks: Oklch[] } {
  const yb = luminance(bg);
  const polarity = (yb + 0.05) / 0.05 >= 1.05 / (yb + 0.05) ? 'day' : 'night';
  const set = polarity === 'day' ? day : night;
  const pole = polarity === 'day' ? BLACK : WHITE;
  const inks = set.map((c, i) => {
    if (contrastOk(c, bg) >= want[i]) return c;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 14; k++) {
      const m = (lo + hi) / 2;
      if (contrastOk(mix(c, pole, m), bg) >= want[i]) hi = m;
      else lo = m;
    }
    return mix(c, pole, hi);
  });
  return { polarity, inks };
}

export interface GapBox {
  /** document y of the gap's top and its height, px */
  top: number;
  height: number;
  from: 'dark' | 'light';
  to: 'dark' | 'light';
  /**
   * Where in the gap (progress of the viewport's middle, 0..1) the ground may
   * change, because a layer has covered the whole viewport by then (the Abisko drift sets it on the
   * gap element as data-swap). The ground then holds night until `swap` and is day 6% later, so no
   * mixture of the two is ever on screen. Without it the colour eases across the whole gap. Light to dark
   * (the Australia fog, October 1, 2026): the same, day until `swap` and night 6% later, with no blue hour.
   */
  swap?: number;
  /**
   * A gap between two dark sections where one of them states a fixed ground colour (RoomSection.groundColor): that
   * colour on its side, the live ambient on the other. The colour eases across the gap as the gap crosses the top of
   * the viewport (not its middle), so nothing of the section above is on screen while it moves.
   */
  fromColor?: Oklch;
  toColor?: Oklch;
  /** A light-to-dark change spread over a longer stretch (Dusk, above); the gap's own box is then not used. */
  dusk?: Dusk;
}

export interface GroundState {
  /** 0 = night ground, 1 = day ground (the share of day in the colour) */
  t: number;
  phase: Phase;
  /** progress through the current gap (0..1), or null outside a gap */
  gap: number | null;
  /** the whiteness rising from the viewport's bottom, 0..1 (dark-to-light gaps only) */
  rise: number;
  /** the ground the colour is made of: for blue hour, the stop it is passing */
  bg: Oklch;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** smoothstep, so a boundary eases in and out */
export const ease = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** OKLCH to OKLab and back, for mixing along a straight line in OKLab. */
function lab(c: Oklch): [number, number, number] {
  const h = (c.h * Math.PI) / 180;
  return [c.l, c.c * Math.cos(h), c.c * Math.sin(h)];
}
function lch([l, a, b]: [number, number, number]): Oklch {
  const c = Math.hypot(a, b);
  const h = c < 1e-6 ? 0 : ((((Math.atan2(b, a) * 180) / Math.PI) % 360) + 360) % 360;
  return { l, c, h };
}
export function mix(x: Oklch, y: Oklch, t: number): Oklch {
  const p = lab(x);
  const q = lab(y);
  const k = clamp01(t);
  return lch([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]);
}

/** "oklch(0.9650 0.0120 240.00)" to an Oklch. */
export function parseOklch(css: string): Oklch {
  const m = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(css);
  if (!m) throw new Error(`not an oklch() colour: ${css}`);
  return { l: Number(m[1]), c: Number(m[2]), h: Number(m[3]) };
}

/**
 * The ground for a viewport at `scrollY` of height `vh`, given the gaps in document order and the
 * ground the page starts with. `night` is the live ambient, `day` the day ground, `blue` the blue
 * hour's stop. `startColor`: the first section's fixed colour (RoomSection.groundColor), if it has one.
 */
export function groundAt(
  scrollY: number,
  vh: number,
  gaps: readonly GapBox[],
  start: 'dark' | 'light',
  night: Oklch,
  day: Oklch,
  blue: Oklch,
  startColor?: Oklch,
): GroundState {
  const centre = scrollY + vh * 0.5;
  const bottom = scrollY + vh;
  let ground = start;
  let fixed = startColor;
  for (const g of gaps) {
    if (g.dusk) {
      // A dusk (light to dark), read at scrollY: day before its start, its last stop from its end on.
      const { start, end, path } = g.dusk;
      if (scrollY < start) return settled(ground, fixed ?? night, day, 0);
      const stops = [g.dusk.from ?? day, ...path];
      const last = stops[stops.length - 1];
      if (scrollY < end) {
        const p = (scrollY - start) / Math.max(1, end - start);
        const bg = duskAt(stops, p);
        return { t: clamp01((bg.l - last.l) / Math.max(1e-6, stops[0].l - last.l)), phase: 'dusk', gap: p, rise: 0, bg };
      }
      ground = g.to;
      fixed = last; // the dark section after a dusk holds its last stop
      continue;
    }
    if (g.fromColor || g.toColor) {
      // A fixed colour's gap (dark to dark): read at the viewport's top edge.
      if (scrollY < g.top) return settled(ground, fixed ?? night, day, 0);
      if (scrollY < g.top + g.height) {
        const p = (scrollY - g.top) / g.height;
        return { t: 0, phase: 'night', gap: p, rise: 0, bg: mix(g.fromColor ?? night, g.toColor ?? night, ease(p)) };
      }
      fixed = g.toColor;
      continue;
    }
    if (centre < g.top) {
      // Ahead of this gap: only the whiteness rising from the bottom can show it coming.
      // (A gap whose layer draws its own cover, `swap`, has no plain whiteness: the layer is the rise.)
      const rise = g.from === 'dark' && g.to === 'light' && g.swap === undefined ? clamp01((bottom - g.top) / g.height) : 0;
      return settled(ground, fixed ?? night, day, ease(rise));
    }
    if (centre < g.top + g.height) {
      const p = (centre - g.top) / g.height;
      const k = g.from === 'dark' && g.to === 'light' && g.swap !== undefined ? ease((p - g.swap) / 0.06) : ease(p);
      if (g.from === 'dark' && g.to === 'light') {
        const rise = g.swap === undefined ? ease(clamp01((bottom - g.top) / g.height)) : 0;
        // (from a section's fixed colour where it has one: the Holy Cities room's black before the Wall)
        return { t: k, phase: 'whiteout', gap: p, rise, bg: mix(fixed ?? night, day, k) };
      }
      if (g.from === 'light' && g.to === 'dark') {
        // A light-to-dark gap whose layer draws its own cover (the Australia fog) says where the ground may
        // turn, as a dark-to-light one does: day before `swap`, night 6% after, never a blue hour between.
        if (g.swap !== undefined) {
          const kk = ease((p - g.swap) / 0.06);
          return { t: 1 - kk, phase: 'blue-hour', gap: p, rise: 0, bg: mix(day, night, kk) };
        }
        const bg = p < 0.5 ? mix(day, blue, ease(p * 2)) : mix(blue, night, ease((p - 0.5) * 2));
        return { t: 1 - k, phase: 'blue-hour', gap: p, rise: 0, bg };
      }
      return settled(g.to, night, day, 0);
    }
    ground = g.to;
    fixed = undefined; // a fixed colour does not outlast a change of ground
  }
  return settled(ground, fixed ?? night, day, 0);
}

function settled(ground: 'dark' | 'light', night: Oklch, day: Oklch, rise: number): GroundState {
  return ground === 'light'
    ? { t: 1, phase: 'day', gap: null, rise: 0, bg: day }
    : { t: 0, phase: 'night', gap: null, rise, bg: night };
}

/** Text on this ground: the day inks once the ground is lighter than this. */
export const INK_FLIP_L = 0.62;
