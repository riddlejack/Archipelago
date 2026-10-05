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

export type Phase = 'night' | 'whiteout' | 'day' | 'blue-hour';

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
