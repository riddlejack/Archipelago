// The wall of Jerusalem's ground (_candles-ground.ts) and what stands on it (_candles-lights.ts) share one plan of its
// ledges: projecting stone courses, every 640 to 1,040 px down the page, the candles' trays standing on them and the
// courses of ashlar laid between them. Deterministic from the page's top, so both sides agree without talking.
//
// Since October 7, 2026 the plan also holds the one opening in that wall: the arch onto the nave (_candles.ts), at the
// head of Jerusalem. The wall's face round it is _candles-ground.ts's; its reveal (jambs, intrados, the sill's top)
// and everything seen through it are _candles.ts's ray-caster; the trays on its sill are _candles-lights.ts's. All
// three take its lines from archPlan() here, and the camera from _elevator.ts.

import { FOCAL_PX, PX_PER_M, WALL_M } from './_elevator';

/** How far a ledge stands out from the wall, px (its front face is LEDGE_H tall, its top at y - LEDGE_H / 2). */
export const LEDGE_OUT = 18;
export const LEDGE_H = 26;

const frac = (x: number) => x - Math.floor(x);
const hash = (k: number) => frac(Math.sin(k * 91.345 + 47.853) * 43758.5453);

/** The ledges' middles (document px) from `top` to `bottom`, with the first at FIRST px down the page. */
const FIRST = 420;
export function ledgesBetween(top: number, bottom: number): number[] {
  const out: number[] = [];
  let y = FIRST;
  for (let k = 0; y < bottom && k < 400; k++) {
    if (y >= top) out.push(y);
    y += 640 + 400 * hash(k);
  }
  return out;
}

/** The top of the ledge whose middle is y: where a tray or a candle stands. */
export const ledgeTop = (y: number) => y - LEDGE_H / 2;

// ---- the arch onto the nave ---------------------------------------------------------------------------------------
// In the form of the church's Crusader arches, slightly pointed: two arcs struck from centres on the springing line,
// each a fifth of the half width beyond the axis. Drawn, not measured.

/** Sill to crown, metres. */
export const ARCH_M = 5.2;
/** The sill's top above the nave's floor, metres. */
export const SILL_M = 0.9;
/** The wall's thickness, metres. */
export const THICK_M = 1;
/** Each arc's centre stands this share of the half width beyond the axis. */
const POINT = 0.2;
/** Wall from the track's top to the crown, px (room for the ring of voussoirs under the landing's passage). */
export const ARCH_LEAD = 300;
/** Wall from the sill to the track's foot, in window heights. */
export const ARCH_FOOT = 0.6;
/** The voussoirs' length on the wall's face, px. */
export const RING = 200;
/** The eye of the still frame (reduced motion, tier 4, a phone), metres above the nave's floor. */
export const STILL_EYE = 1.5;
/** A phone's arch (under 960 px: one composed, still frame): as wide as the window allows, 1.9 times as high, seen
 *  from nearer through a thinner wall so that it shows as much of the nave. */
const LITE = { width: 0.86, tall: 1.9, wall: 1.2, thick: 0.36 };

/** The track's height (CSS), for _HolyCities.astro: the lead, the arch (5.2 m; a phone's is 1.9 window widths at
 *  most), the foot. The arithmetic of archPlan() below, in CSS (the term times 100000 is a switch at 960 px). */
export const ARCH_TRACK_CSS = `calc(${ARCH_LEAD}px + ${ARCH_FOOT * 100}vh + min(${ARCH_M * PX_PER_M}px, max(${LITE.width * LITE.tall * 100}vw, (100vw - 959.5px) * 100000)))`;

export interface ArchPlan {
  /** the axis: the window's vertical centre line, window px */
  cx: number;
  /** half the opening's width, px on the wall plane */
  half: number;
  /** document px: the crown, the springing line, the sill's top, and the nave's floor (behind the wall) */
  crown: number;
  spring: number;
  sill: number;
  floor: number;
  /** the arcs: their centres' distance beyond the axis and their radius, px */
  c: number;
  R: number;
  /** the voussoirs' length on the face, px */
  ring: number;
  /** the camera: the wall plane's distance and the wall's thickness (m), the lens (px), px per metre on the wall plane */
  wall: number;
  thick: number;
  focal: number;
  ppm: number;
  lite: boolean;
}

/**
 * The arch for a track whose top is `trackTop` (document px) in a window `vw` wide. Symmetrical about the window's
 * centre line. Beside a pinned rail its jambs stand on the rail's edge (340 px) and its mirror, kept between 55 and
 * 75 percent of the window's width. `lead`: the wall from the track's top to the crown, px.
 */
export function archPlan(trackTop: number, vw: number, lite: boolean, lead = ARCH_LEAD): ArchPlan {
  const ppm = PX_PER_M;
  const width = lite ? LITE.width * vw : Math.min(0.75 * vw, Math.max(0.55 * vw, vw - 680));
  const half = Math.round(width / 2);
  const tall = lite ? Math.min(ARCH_M * ppm, Math.round(LITE.width * LITE.tall * vw)) : ARCH_M * ppm;
  const c = POINT * half;
  const R = half + c;
  const rise = Math.sqrt(R * R - c * c);
  const crown = Math.round(trackTop + lead);
  const sill = crown + tall;
  const wall = lite ? LITE.wall : WALL_M;
  return {
    cx: vw / 2, half, crown, spring: crown + rise, sill, floor: sill + SILL_M * ppm, c, R,
    ring: Math.min(RING, 0.5 * half), wall, thick: lite ? LITE.thick : THICK_M, focal: lite ? ppm * LITE.wall : FOCAL_PX, ppm, lite,
  };
}

/** Is this point of the wall plane (window x, document y) inside the opening? */
export function inArch(p: ArchPlan, x: number, yDoc: number): boolean {
  const ax = Math.abs(x - p.cx);
  if (yDoc > p.sill || ax > p.half) return false;
  if (yDoc >= p.spring) return true;
  return Math.hypot(ax + p.c, p.spring - yDoc) <= p.R;
}

/** The sill's own ledge (its middle, document px): its top is the sill's top. */
export const sillLedge = (p: ArchPlan) => p.sill + LEDGE_H / 2;

/**
 * The wall's ledges from `top` to `bottom` with the arch in it: none from just above its ring to a little under its
 * sill (the courses run on there unbroken), and the sill's own ledge, which runs the wall's whole width.
 */
export function ledgesWithArch(top: number, bottom: number, p: ArchPlan | null): number[] {
  const all = ledgesBetween(top, bottom);
  if (!p) return all;
  const from = p.crown - p.ring - 110;
  const to = p.sill + 300;
  const out = all.filter((y) => y < from || y > to);
  const s = sillLedge(p);
  if (s >= top && s < bottom) out.push(s);
  return out.sort((a, b) => a - b);
}
