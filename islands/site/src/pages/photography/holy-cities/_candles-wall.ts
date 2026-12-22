// The wall of Jerusalem's ground (_candles-ground.ts) and what stands on it (_candles-lights.ts) share one plan of its
// ledges: projecting stone courses, every 640 to 1,040 px down the page, the candles' trays standing on them and the
// courses of ashlar laid between them. Deterministic from the page's top, so both sides agree without talking.
//
// Since October 7, 2026 the plan also holds the one opening in that wall: the arch onto the nave (_candles.ts), at the
// head of Jerusalem. The wall's face round it is _candles-ground.ts's; its reveal (jambs, intrados, the sill's top)
// and everything seen through it are _candles.ts's ray-caster; the trays on its sill are _candles-lights.ts's. All
// three take its lines from archPlan() here, and the camera from _elevator.ts.
//
// The same wall stands again from Elsewhere to the page's foot (elsePlan() below), with the same arch in it once more,
// onto the nave the room ends on.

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
/** More wall over the opening arch's crown, in window heights (October 9, 2026: Jerusalem stands under Florence, and
 *  the ring of voussoirs came up 108 px under the foot of Florence's plinth; with this the plinth has gone into a
 *  third of a window of plain wall, its lamps kindling, before the ring's head). The ending's arch has none. */
export const ARCH_OVER = 0.25;
/** The opening arch's lead, px, in a window `vh` high. */
export const archLead = (vh: number): number => Math.round(ARCH_LEAD + ARCH_OVER * vh);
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
const ARCH_TALL_CSS = `min(${ARCH_M * PX_PER_M}px, max(${LITE.width * LITE.tall * 100}vw, (100vw - 959.5px) * 100000))`;
export const ARCH_TRACK_CSS = `calc(${ARCH_LEAD}px + ${(ARCH_OVER + ARCH_FOOT) * 100}vh + ${ARCH_TALL_CSS})`;

/** The ending's arch (the same arch, the room's last track): wall from the track's top to the crown, px (its ring of
 *  voussoirs rises into the gap above the track); the wall under the sill to the track's foot, where the link to the
 *  next room stands (CSS). In a window 1200 px high the track is 150 + 2184 + 300 px, 2.2 screens: the eye, which is
 *  the window's middle, comes to the crown above it and ends under the sill at the page's foot. */
export const ENDING_LEAD = 150;
export const ENDING_FOOT_CSS = 'max(25vh, 230px)';
export const ENDING_TRACK_CSS = `calc(${ENDING_LEAD}px + ${ENDING_FOOT_CSS} + ${ARCH_TALL_CSS})`;
/** The link's top in that track (CSS): on the wall, this far under the sill's top (clear of the sill's ledge). */
export const ENDING_LINK_TOP_CSS = `calc(100% - ${ENDING_FOOT_CSS} + 64px)`;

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
 * sill (the courses run on there unbroken), and the sill's own ledge, which runs the wall's whole width. With the
 * way out to the Wall planned (dayPlan below): none under the last ledge, and the last ledge itself where it was placed.
 */
export function ledgesWithArch(top: number, bottom: number, p: ArchPlan | null): number[] {
  let out = ledgesBetween(top, bottom);
  if (p) {
    const from = p.crown - p.ring - 110;
    const to = p.sill + 300;
    out = out.filter((y) => y < from || y > to);
    const s = sillLedge(p);
    if (s >= top && s < bottom) out.push(s);
  }
  const d = day;
  if (d) {
    out = out.filter((y) => y < d.ledge - 1);
    if (d.ledge >= top && d.ledge < bottom) out.push(d.ledge);
  }
  // the ledge the open masonry ends on, where the daylight leaves it into Elsewhere (leavePlan below)
  const lv = leave;
  if (lv && lv.ledge >= top && lv.ledge < bottom) out.push(lv.ledge);
  const e = elsewhere;
  if (e) {
    // Elsewhere's wall: the plan's own ledges again, from where the wall is whole (with the join planned: from a bay
    // under the join's ledge); in the open wall between its last row and the ending's arch the one ledge of the plan
    // (e.ledge); none from there to the page's foot but the sill's
    out = out.filter((y) => y < e.top || (lv !== null && y === lv.ledge));
    const ownFrom = lv ? lv.ledge + LEAVE_BAY : e.whole;
    for (const y of ledgesBetween(Math.max(top, ownFrom), bottom)) if (y < e.ownTo) out.push(y);
    if (e.ledge > 0 && e.ledge >= top && e.ledge < bottom) out.push(e.ledge);
    if (e.arch) {
      const s = sillLedge(e.arch);
      if (s >= top && s < bottom) out.push(s);
    }
  }
  return out.sort((a, b) => a - b);
}

// ---- the way out to the Western Wall (October 7, 2026: rows 3 and 4 of the join table, "continuous") ---------------
// From the Holy Sepulchre's last row to the foot of the Old City the wall is one masonry. The church's wall ends at a
// last ledge, in the open stretch between its last row and the Wall's label, with the last trays on it. Under that
// ledge the courses are no longer laid between ledges: they grow, course by course, from the church's (about 0.4 m)
// to the Western Wall's great ashlars (1.15 m: the survey _wall.ts cites gives "from 1.1 to 3.5 meters in height"),
// which take a drafted margin and a flat face as they grow. Daylight comes up from below: it begins above the ledge,
// lies under it, and is whole most of a screen below it. The ledge is the one line in the stretch: it keeps a share
// of the light from below off the wall above it, so the wall over it reads in light ink and the wall under it in dark
// (_inks.ts), and the rail's lines change ink there and nowhere else.
//
// One plan for the ground (_candles-ground.ts), the lights (_candles-lights.ts) and the rail's inks (through the
// ground: _inks.ts), made by the ground from the page's boxes (_candles.ts reads them) and kept here, so the lights
// and the ledges' plan read it without being told by another module.

/** The church's course under the last ledge and the Wall's great course, px (the Wall's: 1.15 m). */
export const COURSE_CHURCH = 172;
export const COURSE_WALL = Math.round(1.15 * PX_PER_M);
/** The courses grow from the one to the other over this many px under the last ledge. */
export const GROW_PX = 1150;
/** Daylight begins this share of a window's height over the last ledge's top and is whole this share under it
 *  (together a screen and four tenths: the join table asks for a screen and a quarter at least). */
export const DAY_OVER = 0.62;
export const DAY_UNDER = 0.78;
/**
 * The stone's lightness (OKLab L of a flat, mean stone, lit by the daylight alone) down the stretch: nothing where
 * the daylight begins, rising toward `over` at the ledge (which the cap below stops a little short of), `under`
 * from the ledge's top, `full` where it is whole. One smooth rise but for the ledge, which keeps a little of the
 * light from below off the wall over it: the path passes the mark where white and black inks read alike (luminance
 * 0.179, L 0.565) at the ledge and nowhere else.
 */
export const DAY_L = { over: 0.6, under: 0.576, full: 0.856 } as const;
/**
 * The shader holds every stone to its light's side of that mark, however light or dark the stone itself is: over
 * the ledge the day gives no stone more exposure than `over` (it then paints luminance 0.168 at most, L 0.55; the
 * candles' own light adds a few thousandths: white ink reads 4.7:1), and under the ledge's line none less than
 * `under` (0.186 at least, L 0.57, whatever shades it: black ink reads 4.7:1). So the step at the ledge is small,
 * and it is what lets every line of the rail keep its 4.5:1 through the change (ledgeLine()).
 */
export const DAY_CAP = { over: 0.19, under: 0.212 } as const;
/** How the daylight comes in from above toward the ledge: the power of its rise (level where it begins, steepest at the ledge). */
export const DAY_RISE = 1.3;

export interface DayPlan {
  /** the last ledge's middle, document px */
  ledge: number;
  /** where the last ledge was placed (the wall's own plan had none in the open stretch): the top of the plan's next
   *  ledge, document px, to which the bay it cuts is laid; 0 where the last ledge is one of the plan's own */
  bayFoot: number;
  /** document px: daylight begins, and is whole */
  from: number;
  to: number;
  /** document px: the foot of the Holy Sepulchre's last photograph, the top of the Western Wall's section */
  sepFoot: number;
  wallTop: number;
  /** document px: the masonry's end (it fades out over `endFade` above it) */
  end: number;
  endFade: number;
  /** the window's height the plan was made for */
  vh: number;
}
let day: DayPlan | null = null;
/** The plan in force (null: the wall is the church's all the way down, as before). */
export const dayPlan = (): DayPlan | null => day;
export function setDayPlan(p: DayPlan | null): void {
  day = p;
}
/**
 * The plan for a page whose Holy Sepulchre photographs end at `sepFoot`, whose Western Wall section begins at
 * `wallTop` and whose masonry ends at `end` (document px), in a window `vh` high. The last ledge is the wall's own
 * where one falls in the open stretch (clear of the row above and well over the label); else one is placed there.
 */
export function planDay(sepFoot: number, wallTop: number, end: number, vh: number, arch: ArchPlan | null): DayPlan | null {
  const len = wallTop - sepFoot;
  if (!(len > 120) || !(end > wallTop)) return null;
  const lo = sepFoot + Math.max(40, 0.1 * len);
  const hi = wallTop - Math.max(150, 0.3 * len);
  const was = day;
  day = null; // (the wall's own plan, without this one)
  const own = ledgesWithArch(sepFoot - 1200, wallTop + 1200, arch);
  day = was;
  const inside = own.filter((y) => y >= lo && y <= hi);
  let ledge: number;
  let bayFoot = 0;
  if (inside.length) ledge = inside[inside.length - 1];
  else {
    ledge = Math.round(sepFoot + 0.42 * len);
    const next = own.find((y) => y > ledge);
    bayFoot = next !== undefined ? ledgeTop(next) : ledge + 1800;
  }
  const top = ledgeTop(ledge);
  return { ledge, bayFoot, from: top - DAY_OVER * vh, to: top + DAY_UNDER * vh, sepFoot, wallTop, end, endFade: 0.1 * vh, vh };
}
/** The line in the last ledge where the stone under the rail goes from under 0.18 of luminance to over it: this many
 *  px under the ledge's top, just under the roll of its top, which the light from below does not reach. */
export const LEDGE_LINE = 5;
export const ledgeLine = (p: DayPlan): number => ledgeTop(p.ledge) + LEDGE_LINE;

const easeIn = (t: number) => (t * t * (3 - t)) / 2; // 0 and level at 0; 1 and still rising at 1
/**
 * The daylight on a flat, mean stone at a document y, as the exposure the ground's shader adds (its tone curve then
 * gives 1 - exp(-x)): from the lightness path above, rising into the ledge from above with the ledge's shadow on it,
 * and from the ledge's top down to the whole day. The shader's dayX() is this function, term for term.
 */
export function dayExposure(p: DayPlan, y: number): number {
  if (y <= p.from) return 0;
  const top = ledgeTop(p.ledge);
  let L: number;
  if (y < top) L = DAY_L.over * Math.pow((y - p.from) / (top - p.from), DAY_RISE);
  else L = DAY_L.under + (DAY_L.full - DAY_L.under) * (1 - easeIn(1 - Math.min(1, (y - top) / (p.to - top))));
  return -Math.log(1 - L * L * L);
}

// ---- the Old City into Elsewhere (October 9, 2026: the join the new order made; "continuous") ----------------------
// Row 3 run the other way. Under the Old City's last row the same drafted blocks run on. Their courses give back what
// they grew, course by course, from the Wall's great ashlars to the church's, and end on a ledge: the one line in the
// stretch. The daylight leaves from above downward and is warm the whole way (the low last light, the colour that
// came up off the paving at the other ledge): whole at the row's foot, falling to the ledge, and under the ledge,
// which now keeps the light from above off the wall beneath it, falling to nothing. From the ledge down the wall is
// Elsewhere's: the church's courses between the plan's ledges, in a dark interior, and the Sagrada's glass begins
// only where the daylight has gone. One canvas paints all of it in one frame (_candles-ground.ts: the stretch a
// pixel is in is decided by its document y), so no frame shows either stone going.
//
// The inks. Over the ledge's line every stone is held to the light side of the mark (dark ink), under it to the dark
// side (light ink), as at the other ledge with the sides exchanged: the rail's lines change ink on that line and
// nowhere else in the join.

/** The join's ledge stands this share of the way from the Old City's last photograph down to Elsewhere's first. */
export const LEAVE_LEDGE = 0.4;
/** The courses begin to shrink this share of a window over the row's foot (behind the last row) and are the church's at the ledge. */
export const LEAVE_SHRINK_OVER = 0.3;
/** The daylight begins to go this share of a window over the row's foot; under the ledge it has gone this share of a
 *  window below the ledge's line, or just over Elsewhere's first photograph if that is nearer. */
export const LEAVE_OVER = 0.06;
export const LEAVE_UNDER = 0.36;
/** The glass comes in over this share of a window from where the daylight has gone. */
export const GLASS_IN = 0.3;
/** The line in the join's ledge where the stone goes from over the inks' mark to under it: this many px under the
 *  ledge's top, where its face ends and the hollow under it begins (the light from above does not reach the hollow). */
export const LEAVE_LINE = 16;
/** Elsewhere's own ledges begin at least this far under the join's ledge, px (a bay of the church's courses). */
export const LEAVE_BAY = 520;

export interface LeavePlan {
  /** the join's ledge: its middle, document px */
  ledge: number;
  /** the line in it at which the inks change, document px */
  line: number;
  /** document px: the daylight is whole above `from` and gone below `to` */
  from: number;
  to: number;
  /** document px: the courses shrink from here to the ledge's top */
  shrinkTop: number;
  /** document px: the glass's light begins, and is whole */
  glass0: number;
  glass1: number;
  vh: number;
}
let leave: LeavePlan | null = null;
/** The plan in force (null: the Old City's masonry ends on its own and Elsewhere's wall begins on its own, as before). */
export const leavePlan = (): LeavePlan | null => leave;
export function setLeavePlan(p: LeavePlan | null): void {
  leave = p;
}
/**
 * The plan for a page whose Old City's last photograph ends at `foot` and whose first photograph of Elsewhere begins
 * at `next` (document px, where they rest), in a window `vh` high. None where Elsewhere does not follow the Old City
 * within two windows (another order of the room), or follows it too closely for a ledge to stand between them.
 */
export function planLeave(foot: number, next: number, vh: number): LeavePlan | null {
  const D = next - foot;
  if (!(D > 520) || D > 2 * vh) return null;
  const ledge = Math.round(foot + LEAVE_LEDGE * D);
  const line = ledgeTop(ledge) + LEAVE_LINE;
  const to = Math.round(Math.min(line + LEAVE_UNDER * vh, next - 0.07 * vh));
  return { ledge, line, from: foot - LEAVE_OVER * vh, to, shrinkTop: foot - LEAVE_SHRINK_OVER * vh, glass0: to - 0.03 * vh, glass1: to + GLASS_IN * vh, vh };
}
/**
 * The daylight on a flat, mean stone at a document y in the join, as exposure: dayExposure's path run the other way
 * (the shader's dayX() is this, term for term). Whole at `from`, falling to DAY_L.under at the ledge's line (level
 * where it begins to go, steepest at the line); from the line down, DAY_L.over falling to nothing at `to`.
 */
export function leaveExposure(p: LeavePlan, y: number): number {
  if (y >= p.to) return 0;
  let L: number;
  if (y < p.line) L = DAY_L.under + (DAY_L.full - DAY_L.under) * (1 - easeIn(1 - Math.min(1, Math.max(0, (p.line - y) / (p.line - p.from)))));
  else L = DAY_L.over * Math.pow((p.to - y) / (p.to - p.line), DAY_RISE);
  return -Math.log(1 - L * L * L);
}

// ---- Elsewhere and the ending (October 7, 2026: rows 11 and 12 of the join table) ----------------------------------
// From the top of Elsewhere to the page's foot the wall is the church's again: the same courses between the same
// ledges, in a dark interior's light. Under Elsewhere's rows that light is the Sagrada Família's glass (the ground's
// shader: _candles-ground-glsl.ts glassAt). Toward the ending the glass goes, over a screen of the page, as the
// candles come up on the same stone: a ledge with trays and a few lamps in the open wall under the last row
// (_candles-lights.ts), then the arch once more, with the nave through it (_candles.ts), and the wall on under its
// sill and under the colophon to the page's foot. One plan for the ground, the lights and the nave, as dayPlan is.

/** The wall begins to show this share of a window's height over Elsewhere's top, and is whole this share over it.
 *  (For now: a door from Florence's marble is to be cut here, and the wall's top is then the door's.) */
export const ELSE_LEAD = 0.25;
export const ELSE_WHOLE = 0.13;
/** The glass's light goes over this share of a window's height of the page, and is gone at the ending's crown. */
export const GLASS_OUT = 1.0;

export interface ElsePlan {
  /** document px: the wall begins to show, and is whole */
  top: number;
  whole: number;
  /** document px: the glass's light is whole above `glassFrom` and gone below `glassTo` */
  glassFrom: number;
  glassTo: number;
  /** document px: the foot of Elsewhere's last photograph; the wall's own ledges stand above `ownTo` (behind the
   *  rows), and under it only `ledge` and the arch's sill */
  rowsFoot: number;
  ownTo: number;
  /** the one ledge in the open wall between the last row and the arch's dressed stones (its middle, document px; 0:
   *  none, the wall there is too short for a tray under the row) */
  ledge: number;
  /** the ending's arch (null: none) */
  arch: ArchPlan | null;
  /** document px: the page's foot */
  foot: number;
  vh: number;
}
let elsewhere: ElsePlan | null = null;
/** The plan in force (null: no wall from Elsewhere down). */
export const elsePlan = (): ElsePlan | null => elsewhere;
export function setElsePlan(p: ElsePlan | null): void {
  elsewhere = p;
}
/**
 * The plan for a page whose Elsewhere section begins at `secTop`, whose last photograph there ends at `rowsFoot`
 * (where it rests) and whose foot is at `foot` (document px), with the ending's arch `arch`, in a window `vh` high.
 * `join`: the plan of the join from the Old City, where there is one (the wall is then Elsewhere's from its ledge).
 */
export function planElse(secTop: number, rowsFoot: number, foot: number, vh: number, arch: ArchPlan | null, join: LeavePlan | null = null): ElsePlan | null {
  if (!(rowsFoot > secTop) || !(foot > rowsFoot)) return null;
  const open = arch ? arch.crown - arch.ring - 110 : foot;
  // a ledge for the last trays: a tray and its flames stand 230 px clear under the row; the ledge itself a little
  // over the arch's ring
  const lo = rowsFoot + 240;
  const hi = open - 30;
  const ledge = arch && hi >= lo ? Math.round(Math.min(hi, Math.max(lo, rowsFoot + 0.46 * (open - rowsFoot)))) : 0;
  const glassTo = arch ? arch.crown : foot + vh;
  // (with the join from the Old City planned, the wall does not begin: it is Elsewhere's from the join's ledge)
  const top = join ? ledgeTop(join.ledge) : secTop - ELSE_LEAD * vh;
  const whole = join ? top : secTop - ELSE_WHOLE * vh;
  return { top, whole, glassFrom: glassTo - GLASS_OUT * vh, glassTo, rowsFoot, ownTo: rowsFoot - 60, ledge, arch, foot, vh };
}
