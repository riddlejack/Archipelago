// St Peter's dome: what the plates give, read into the shapes the model's pieces are cut from (dome.ts and the
// dome-*.ts beside it). Nothing is copied here from site/src/pages/lab/_holy-cities-dome-data.ts: its arrays are
// read where they lie, and what is named here is which stretch of which outline is meant. That file's header says
// how each line was traced from Letarouilly's plates 22, 24 and 7 and what in it is approximate.
//
// THE DOME'S OWN FRAME. Everything in the dome's pieces is set out round its axis: metres out from the axis,
// metres above the basilica's floor (the plates' datum; frame.ts FLOOR_Y lifts it into the island's frame), and a
// turn round the axis. A piece that repeats is built once, facing +x with its width along +z, and set down by
// `ring`; sixteen windows stand on the axes (the plate's words), window 0 looking straight down the site's axis
// toward the obelisk, so the sixteen buttresses and ribs stand 11.25° off it.

import { DRUM, LANTERN, OUTER_SHELL, RULED } from '../../pages/lab/_holy-cities-dome-data';
import { AXIS_BEARING, DOME_AXIS, FLOOR_Y } from './frame';
import { Path2, matMul, matRotY, matTranslate, ringMatrices, type Mat4, type P2 } from './geom';

export { DRUM, LANTERN, OUTER_SHELL };

const RAD = Math.PI / 180;
/** Half of one of the sixteen bays, radians. */
export const HALF = Math.PI / 16;

/** One of the ruled outlines as a run of points, its arcs stepped finely. */
export function ruled(name: string): P2[] {
  const d = RULED.find((r) => r.name === name)!.d;
  let path: Path2 | undefined;
  for (let k = 0; k < d.length;) {
    const c = d[k] as string;
    const v = (q: number) => d[k + q] as number;
    if (c === 'M') { path = new Path2(v(1), v(2)); k += 3; }
    else if (c === 'L') { path!.to(v(1), v(2)); k += 3; }
    else if (c === 'A') { path!.arc(v(1), v(2), v(3), v(4), v(5) === 1, 0.03); k += 6; }
    else if (c === 'E') { path!.to(v(5), v(6)); k += 8; }
    else k += 1;
  }
  return path!.pts;
}
/** The stretch of an outline between the corners nearest two points, in that order. */
export function run(pts: P2[], from: P2, to: P2): P2[] {
  const near = (q: P2) => { let b = 0, bd = Infinity; pts.forEach((p, k) => { const dd = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dd < bd) { bd = dd; b = k; } }); return b; };
  const a = near(from), b = near(to);
  return a <= b ? pts.slice(a, b + 1) : pts.slice(b, a + 1).reverse();
}

// --- the outer shell -----------------------------------------------------------------------------------------------------

/** The outer shell's outside between the ribs: one true arc (the data's header: centre -3.552, 79.308; radius
 *  28.599; fitted to the plate's hatching to 0.03 m). Read from the ruled cut of the drum, where it is the last arc. */
export const SHELL = (() => {
  const d = RULED.find((r) => r.name === 'drum')!.d;
  let arc = { cx: 0, cy: 0, r: 0 };
  for (let k = 0; k < d.length; k++) {
    if (d[k] === 'A') {
      const cx = d[k + 1] as number, cy = d[k + 2] as number, x = d[k + 3] as number, y = d[k + 4] as number;
      arc = { cx, cy, r: Math.hypot(x - cx, y - cy) }; // the last one wins: the outside of the outer shell
    }
  }
  return arc;
})();
/** The shell's radius from the axis at a height. */
export const shellR = (y: number) => SHELL.cx + Math.sqrt(SHELL.r * SHELL.r - (y - SHELL.cy) * (y - SHELL.cy));
/** The shell's outward normal in (out, up) at a height. */
export const shellN = (y: number): P2 => [(shellR(y) - SHELL.cx) / SHELL.r, (y - SHELL.cy) / SHELL.r];
/** The angle along the shell's arc at a height (0 at the level of its centre), and back. */
export const shellA = (y: number) => Math.asin((y - SHELL.cy) / SHELL.r);
export const shellAt = (a: number): P2 => [SHELL.cx + SHELL.r * Math.cos(a), SHELL.cy + SHELL.r * Math.sin(a)];

/** How far the ribs' line stands off the shell, metres, from the plate's line of the outer ribs beyond the cut
 *  (OUTER_SHELL.rib): the mean over the stretch where the plate draws the rib clear of the shell (90 m and up). */
export const RIB_PROUD = (() => {
  let s = 0, n = 0;
  for (let k = 0; k < OUTER_SHELL.rib.length; k += 2) {
    const x = OUTER_SHELL.rib[k], y = OUTER_SHELL.rib[k + 1];
    if (y < 90 || y > 104) continue;
    s += Math.hypot(x - SHELL.cx, y - SHELL.cy) - SHELL.r;
    n++;
  }
  return s / n;
})();

// --- setting down ----------------------------------------------------------------------------------------------------------

/** Sixteen copies (or `n`, every `step` degrees) round the dome's axis, the first facing `offset` degrees clockwise
 *  from the site's axis (0: a window's axis; 11.25: a buttress's and a rib's). */
export function ring(offset: number, n = 16, step = 360 / n): Float32Array {
  return ringMatrices(n, AXIS_BEARING + offset, DOME_AXIS[0], DOME_AXIS[1], FLOOR_Y, step);
}
/** One copy: a piece built round the axis with +x down the site's axis, into the island's frame. */
export const SET: Mat4 = matMul(matTranslate(DOME_AXIS[0], FLOOR_Y, DOME_AXIS[1]), matRotY((90 - AXIS_BEARING) * RAD));

// --- the dome's meridian as it is built ----------------------------------------------------------------------------------
// ESTIMATED. Below about 100 m the lead between the ribs is the plates' arc and the ribs' line stands RIB_PROUD off
// it; Jack's frame DSC_7194 agrees with both to a quarter of a metre. Above, the photograph's outline (which at
// either edge of the dome is a rib) leaves the arc and runs fuller to the parapet under the lantern's railing:
// 0.15 m outside the arc's rib at 101 m, 1.1 m at 105 m. The plate's own line of the rib (OUTER_SHELL.rib) and its
// cut of the lantern's foot (RULED 'lfoot') lie lower there than the photograph by about a metre; the photograph
// is followed. These are the radii of the ribs' line at each half metre from 101 m up, read off the photograph's
// two edges through the fitted eye (dome.ts; a level read at the dome's edge does not hang on the eye's height) and
// smoothed by a cubic (it leaves 0.07 m at most, 0.2 m at one row).
const TOP_FROM = 101, TOP_STEP = 0.5;
const TOP_CREST = [16.05, 15.59, 15.1, 14.59, 14.04, 13.46, 12.85, 12.2, 11.5, 10.75, 9.96, 9.12, 8.22, 7.68];
/** The last of them stands at 107.3 m, where the rib meets the parapet. */
export const CREST_TOP = 107.3;
const BLEND_FROM = 99.5;

/** The radius of the ribs' line at a level. */
export function crestR(y: number): number {
  // the arc's own rib: the point RIB_PROUD off the arc that stands at this level
  const arcCrest = (yy: number) => SHELL.cx + Math.sqrt((SHELL.r + RIB_PROUD) ** 2 - (yy - SHELL.cy) ** 2);
  if (y <= BLEND_FROM) return arcCrest(y);
  if (y < TOP_FROM) {
    const t = (y - BLEND_FROM) / (TOP_FROM - BLEND_FROM), s = t * t * (3 - 2 * t);
    return arcCrest(y) + (TOP_CREST[0] - arcCrest(TOP_FROM)) * s;
  }
  const q = Math.min((y - TOP_FROM) / TOP_STEP, TOP_CREST.length - 1 - 1e-9), k = Math.floor(q);
  // the last step is shorter (to 107.3)
  const y0 = TOP_FROM + k * TOP_STEP, y1 = k === TOP_CREST.length - 2 ? CREST_TOP : y0 + TOP_STEP;
  const f = Math.min(1, (y - y0) / (y1 - y0));
  return TOP_CREST[k] + (TOP_CREST[k + 1] - TOP_CREST[k]) * f;
}

export interface MeridianPoint {
  /** on the lead between the ribs: metres out, metres up */
  r: number;
  y: number;
  /** the outward normal there, in (out, up) */
  nx: number;
  ny: number;
}
/** The lead's meridian from one level of the ribs' line to another, in `n` steps: each point is RIB_PROUD inside
 *  the ribs' line, along the line's own normal. (`from` and `to` are levels on the ribs' line.) */
export function meridian(from: number, to: number, n: number): MeridianPoint[] {
  const out: MeridianPoint[] = [];
  for (let k = 0; k <= n; k++) {
    const y = n ? from + ((to - from) * k) / n : from, h = 0.05;
    const dr = crestR(Math.min(y + h, CREST_TOP)) - crestR(y - h), dy = Math.min(y + h, CREST_TOP) - (y - h), l = Math.hypot(dr, dy);
    const nx = dy / l, ny = -dr / l;
    out.push({ r: crestR(y) - RIB_PROUD * nx, y: y - RIB_PROUD * ny, nx, ny });
  }
  return out;
}
/** The level on the ribs' line whose point on the lead stands at the level `y`. */
export function crestLevelFor(y: number): number {
  let lo = y, hi = y + 1.2;
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (meridian(mid, mid, 0)[0].y < y) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
/** The lead's point and normal at a level. */
export function leadAt(y: number): MeridianPoint {
  return meridian(crestLevelFor(y), crestLevelFor(y), 0)[0];
}
