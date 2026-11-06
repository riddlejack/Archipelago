// Florence's ground: one WebGL canvas laid in the page (as Jerusalem's is, _candles-ground.ts), from the head of the
// Duomo's track to the head of Elsewhere (footFor). It draws, for the page's place in the frame it is
// drawn in and for nothing else (the eye's height is a pure function of scrollY: Jack's condition, October 7, 2026):
//
//   the descent   the cathedral from the bell tower (_florence-mesh.ts, _florence-glsl.ts FAR), in true perspective
//                 for an eye that comes down the tower's east side as the page goes down: from above the lantern's
//                 cross, past the lantern and its visitors, the dome's shoulders, the drum and its round windows,
//                 the nave's roof coming in from the left, the octagon's body, the exedra and the south tribune's
//                 half-dome under the drum, to a little under the nave's eave (EYE_END: it stopped at the nave's
//                 ridge until Jack asked, October 7, for the pan to go lower down the building).
//                 descent() below is that function: steep at the head (the dome goes up the window at about the
//                 page's own speed), easing without a kink (its rate is continuous) into the wall's rate, one metre
//                 for PX_PER_M px of page, which it has reached as the near gallery enters the window's foot and
//                 keeps from there on.
//   the gallery   the corbelled gallery that crowns the south aisle's wall, at the room's wall scale and through the
//                 room's own camera (_elevator.ts: level, WALL_M off the wall, the eye at the window's middle): seen from
//                 above as it enters, then from below, coming up to take the far view piece by piece. It runs from
//                 one edge of the window to the other, behind the rail too (FLANK).
//   the cladding  under it, page-anchored, the flank's three marbles: the ground of every Florence photograph, in
//                 that afternoon's sun at the head and in the piazza's shade toward the foot. Its panels, borders and
//                 courses run the whole width of the window, set out from the gallery's bays; under the rail's
//                 words its dark end is lifted so that they read (QUIET), and no plain pier is kept for them.
//   the foot      under the last photograph: a dado of the white, a base course, and the plinth of the green. The
//                 light falls down the dado and on down the plinth; the plinth's top is the one line at which the
//                 ground crosses the rail's inks' mark (the inks split on it: _inks.ts), from one edge of the window
//                 to the other; the plinth goes into Elsewhere's dark wall, which is whole under it by then.
//   the sky       at infinity: it does not ride the page.
//
// SINCE OCTOBER 8, 2026 THE FAR VIEW IS IN TWO CANVASES OF ITS OWN, FIXED TO THE WINDOW. A canvas laid in the page and
// put back at the window by script trails the compositor's scroll by a frame or more, and a thing in it whose speed
// on screen is r of the page's stands (1 - r) of that lag from its place. The sky does not move at all, so it stood
// the whole lag off (0 to 18 px at 120 Hz in a 1,200 px/s scroll: Jack saw the sky jitter round the tower).
// The picture is now three layers that make the one the single canvas made (GATE_A):
//   the sky   its haze, hills and cirrus, in a canvas fixed to the window inside a box laid in the page over the
//             stretch where the far view can show (from the track's top to a little under the gallery's edge as it
//             enters the window's foot) and clipped to itself: a clip-path clips a fixed child on the compositor.
//             Painted again only when the cirrus has moved, 30 times a second at most.
//   the far   cathedral and its visitors, in a second fixed canvas over the sky in the same box, a tenth of a window
//             larger above and below, painted by script for the frame's eye as before. Its speed against the page
//             runs from nearly the page's own at the head to a twenty-fifth of it at the gallery, so neither a fixed
//             canvas nor a page-laid one keeps it. It is given the compositor's own correction: an animation tied to
//             the page's scroll moves the canvas by G(scrollY), the height in the window of a point at the dome's
//             distance, and script moves its wrapper by -G of the scrollY the picture was painted for (keys(), gAt()).
//             At rest the two cancel; while the page is ahead of script the picture stands as far up or down as the
//             cathedral has gone since, on whole device pixels (G is stepped), so it is as sharp moving as at rest.
//             What that leaves: the camera is level and only its height changes with the scroll (not its lens or
//             its bearing), so between two frames a thing D from the eye goes up by the eye's fall times f / D, and
//             one shift is right for one depth. G is taken for 83 m (FAR_DEPTH): the dome's outline against the sky
//             (99 m off) and the nearest of its face (72 m) are then each 0.16 of the correction off, opposite
//             ways. The nave's roof is nearer and is off by more of it, but it shows only late in the pan, where the
//             correction is itself a few hundredths of the lag.
//   the near  layer, the cladding and the gallery, which ride the page or nearly: the page-laid canvas as attached
//             and painted before, clear wherever neither is, so the far layers show from underneath.
// One WebGL context paints all three, as it painted the one (its textures, shadow maps and programs are made once), on
// a canvas that is not in the page; each layer's frame is handed whole to that layer's canvas (the room has many
// canvases and a browser keeps only so many WebGL contexts alive). The far view's two canvases are let go where its
// stretch cannot show. The still (below) is one picture in the page-laid canvas, as it was. ?far=script, and a
// browser that cannot tie an animation to the scroll, give the one canvas exactly as it was on October 7, to
// compare. What follows describes the picture, which has not changed.
//
// THE FAR LENS (the licence is Jack's: the passage need not be wholly logical; the camera ends facing the
// flank). The far view keeps the old composition's bearing and its upright uprights: the axis looks from the tower
// toward the dome's axis, bearing 72.5°, level, the frame raised (a view camera's rising front) so that the eye's
// level stands at FAR_HORIZON of the window's height; its focal length is FAR_FOCAL_H window heights (1,680 px in a
// window 1,200 high: 48° across 2,000 px), or less in a narrow window so that the dome is DOME_SHARE of the scene's
// width; the dome's axis stands in the middle of the scene (the window right of the rail). The near gallery and the
// cladding are the room's camera exactly (FOCAL_PX, the eye at the window's middle). The two do not share a lens or a
// bearing, and the eye is EYE_END m up (a little under the nave's eave) when the gallery, which in the building stands
// 28 to 30 m up, comes to it: that turn to the flank is the licence. Both go down at one rate, descent()'s.
//
// STILL (reduced motion, tier 4, a window under 960 px): nothing is moved by the scroll but the page. The far view is
// one composition (the dome whole) laid in the page as a picture a window high, directly over the gallery; the gallery
// is drawn from one height; cloud and visitors stand where they are at STILL_T.
//
// RESOLUTION (second round, October 7, 2026). The canvas is drawn at the screen's own pixels: 2 to the CSS px on
// Jack's screen, the same whether the page moves or rests (so nothing sharpens after a stop), up to RENDER_PX (a
// 2000 by 1200 window with its margin is 11.5 MP). That is paid for per pixel, not in pixels: a frame's shaders read
// textures made once (_florence-bake.ts) where they used to compute noise, the gallery is triangles with a shadow
// map where it was traced ray by ray, and the hills and the cirrus are two lookups. The canvas is laid on whole
// pixels of the page (the track's own top is not on one), so a canvas pixel is a screen pixel; ?fgrid draws a
// one-pixel chequer to see it. The governor's tiers lower the canvas's scale and nothing else.
//
// Budget: one WebGL context, idle off screen and whenever neither the page nor its own clock moves it (under the
// photographs nothing here has a clock; at rest in the descent the clock paints the sky and the far cathedral
// again and leaves the near layer). Debug: ?t=<s> pins the clock, ?tier=0..4, ?fpx=<megapixels> the canvas's
// budget, ?fgrid. window.__duomo.state() says what was drawn, the GPU's time for a frame and for each part of it.
import { governor } from '../../../components/room/governor';
import { bandStill } from './_band-still';
import { FOCAL_PX, PX_PER_M, WALL_M, registerShaftGround } from './_elevator';
import { ARC_OFF, ARC_R, DRUM_FOOT, EYE, LANTERN_TOP, PLATFORM, PLATFORM_R, R0, RANGE, SPRING, domeSpan, sunVector, type V3 } from './_duomo-model';
import { buildFarMesh, galleryAt, NAVE, STRIDE, type FarMesh } from './_florence-mesh';
import { buildGallery, GAL, GSTRIDE, type GalleryMesh } from './_florence-gallery';
import { CLAD_FS, COVER_FS, COVER_VS, DEPTH_FS, FAR_FS, FAR_VS, FOLK_FS, FOLK_VS, FOOT_LIGHT, GAL_DEPTH_FS, GAL_FS, GAL_VS, GRID_FS, QUAD_VS, SKY_FS } from './_florence-glsl';
import { ELSE_WHOLE } from './_candles-wall';
import { bakeHills, bakeTextures, CARRARA_SIZE, CIRRUS_PERIOD, CIRRUS_TE, HILLS_TOP, program, type FlorenceTextures, type Prog } from './_florence-bake';
import { lite } from './_titles';

/** The eye's level in the far view, as a share of the window's height from its top. */
export const FAR_HORIZON = 0.8;
/** The far lens: at most this many window heights (the dome whole fits the window), and the dome at most this share of the scene's width. */
export const FAR_FOCAL_H = 1.4;
export const DOME_SHARE = 0.72;
/**
 * The eye's height (m) when the near gallery enters the window's foot: a little under the nave's eave (42.7 m). It was
 * 47.5, over the nave's ridge (Jack, October 7, asked for a lower pan). By here the drum
 * is whole and stands on the eye's level, the octagon's body, the exedra and the south tribune's half-dome are whole
 * under it, and the nave's roof and the head of its clerestory come in from the left (that head is built for
 * being seen there, 20 to 40 m from the eye: _florence-mesh.ts CLERESTORY). The pan stops here and not lower: under
 * it the clerestory's panelled wall, which is drawn and not built, would fill the left of the window.
 */
export const EYE_END = 42;
/** The gallery: how far its cornice stands out, and its sill's foot under its top (m; _florence-gallery.ts's GAL). */
export const GALLERY = { out: GAL.out, foot: GAL.foot } as const;
/** From the gallery's top down to the first photograph's top (m): the gallery to its sill's foot, and a hand of marble. */
export const GALLERY_OVER_FIRST = 1.31;
/** Where no section follows Florence (the lab page): the wall's foot ends this many screens under the last photograph. */
export const FOOT_SCREENS = 0.9;
/**
 * The wall's foot (fourth round, October 7, 2026). Under the last photograph's closing courses a dado of the white,
 * then the plinth: `plinth` screens of it stand over the line where the wall that follows (the Holy Sepulchre's,
 * since October 9, 2026) is whole under it; its light falls to nothing down it, black `gap` screens over that line,
 * and from the line the black goes, slowly, gone `under` screens under the next section's head (the wall there is
 * uncovered over two of its courses and more, so no one joint of it is where it begins). `hand`: from the last photograph's foot to the
 * dado's head, m (the shader's FOOT_HAND and its closing courses). `dadoMin`: the least dado there may be, m.
 * `white` and `green`: what the shader paints at the full light of the piazza's shade, as the tone curve takes it
 * in (linear, before the curve): the darkest of the dado's white (a joint on a grey vein) and the lightest of the
 * plinth's green (a pale thread), read off headless frames at 2000 by 1200. The rail's inks are told the white's
 * darkest above the plinth's top and the green's lightest under it.
 */
export const FOOT = { hand: 0.39, plinth: 0.22, dadoMin: 0.3, under: 0.08, white: 0.45, green: 0.3, gap: 0.035 } as const;
/** The piazza's shade: its edge stands this many screens above the last photograph's foot at the window's left, and rises this many px per px to the right. */
export const SHADE = { above: 0.34, slant: -0.055, soft: 0.085 } as const;
/**
 * The flank runs from one edge of the window to the other (October 7, 2026: no plain pier is kept for the rail). The
 * gallery starts off the window's left: at least `lead` m off it, so that what it throws to the right (the sun stands
 * 44.8 degrees west of the flank's own bearing: at most its 0.62 m of standing out, and a little) falls from stone
 * that is there. The panels under it are set out from it, two of its bays to a panel, a stile under every second
 * corbel (`stile`: from the gallery's start to the first such stile's left side, m).
 */
export const FLANK = { lead: 0.72, stile: 0.025 } as const;
/**
 * Under the rail's words nothing of the flank is painted darker than `floor` (relative luminance), and the rail's inks
 * are told `says`. Down the panels the inlay's dark end is lifted to it (_florence-glsl.ts quiet()): whole to `from`
 * px left of the rail's edge (its words end 28 px short of that edge), gone `past` px beyond it. The gallery's bays
 * behind the words are built for it instead (the end bays: _florence-gallery.ts; endBays() below says how many).
 */
export const QUIET = { floor: 0.205, says: 0.2, from: 22, past: 300 } as const;
/** The title's stretch is at least this many px of scroll (the time it takes to read does not shrink with the window): where the pan is steep (a low window) it is begun sooner, the lantern still coming up. */
export const TITLE_PX = 500;

const RENDER_PX = 12e6;
const MARGIN = 0.1;
/** The near layer's still under it (_band-still.ts, site-50o): its px to a CSS px by the governor's tier. */
const STILL_PX = [0.4, 0.36, 0.32, 0.28, 0.28];
/**
 * The far view in layers (the head's October 8 paragraph). Its two canvases are kept from FAR_KEEP of a window before
 * their stretch of the page can show; the far cathedral is painted FAR_REACH of a window under the gallery's edge (the
 * compositor moves the page before script runs again); while its stretch is still off the window it is painted again
 * only when the page has gone a tenth of a window or the cathedral FAR_STALE of one up or down it. The sky is painted
 * again when its cirrus has moved, FAR_EVERY ms apart at the least.
 */
const FAR_KEEP = 0.5;
/** Screens between the window and Florence's track at which the stage's pixels are let go, and given back. */
const PARK = 2.5;
const FAR_REACH = 0.25;
const FAR_STALE = 0.04;
const FAR_EVERY = 31;
/**
 * The one depth (m from the eye) the compositor's correction of the far cathedral is right for. The camera is level and
 * only its height changes with the scroll, so between two frames a thing D off goes up the window by the eye's fall
 * times f / D: one shift of the canvas is right for one depth. This is the depth at which the dome's outline against
 * the sky (on its axis, RANGE off) and the nearest of its face (R0 nearer) are off by the same share of the
 * correction, opposite ways: 0.16 of it (their harmonic mean, 83 m). With the axis's own depth the outline was right
 * and the tiles of the near face 0.38 of the correction off, 4 px at the median over the lantern and dome in a
 * 1,200 px/s scroll at 60 Hz.
 */
const FAR_DEPTH = (2 * RANGE * (RANGE - R0)) / (2 * RANGE - R0);
const STILL_T = 30;
const TIER_K = [1, 0.85, 0.7, 0.6, 0.6];
const SHADOW_SIZE = 2560;
const DOME_SHADOW = 4096;
const GAL_SHADOW = 8192;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface FlorenceLayout {
  /** the track's top, document px, and its left edge in the window */
  trackTop: number;
  trackLeft: number;
  /** the first photograph's top and the last photograph's foot, document px */
  firstPhoto: number;
  foot: number;
  /** the rail's width (0 where there is no rail) */
  rail: number;
  /** a label among Florence's rows: its document rows (a plain course of marble goes under it), or null */
  band: [number, number] | null;
  /** the title's box while pinned, at its own width: its foot and its right edge, window px (the dome is kept clear of it) */
  titleBottom: number;
  titleRight: number;
  /** the upright gaps between photographs and beside their column, window px (the panels' borders keep out of them) */
  gutters?: [number, number][];
  /** the photographs' boxes: left and right in the window, top and foot in the document (the wall is not drawn under them) */
  photos?: [number, number, number, number][];
  /** the head of what follows Florence (Elsewhere's section), document px: the wall's foot is set out up from it */
  next?: number;
}
/** The wall's foot, document px: the dado's head, the plinth's top (the line), where the plinth has gone black, where that black begins to go, where it has gone. */
export interface FlorenceFoot { dado: number; line: number; dark: number; solid: number; end: number }
export function footFor(g: FlorenceLayout, vh: number): FlorenceFoot {
  const dado = g.foot + FOOT.hand * PX_PER_M;
  const next = g.next !== undefined && g.next > g.foot ? g.next : g.foot + FOOT_SCREENS * vh;
  // (Elsewhere's wall is whole from ELSE_WHOLE of a screen over its head: the plinth is whole to a little under that)
  const end = Math.round(next + FOOT.under * vh);
  const solid = Math.round(next - ELSE_WHOLE * vh) + 6;
  const line = Math.round(Math.min(solid - 60, Math.max(dado + FOOT.dadoMin * PX_PER_M, solid - FOOT.plinth * vh)));
  // (black a little before the wall under it is uncovered: a gap of plain dark between the two buildings)
  const dark = Math.max(line + 30, solid - Math.round(FOOT.gap * vh));
  return { dado, line, dark, solid, end };
}
/**
 * How many of the gallery's bays, from its start, are end bays: as many as it takes for the arcade's face right of the
 * last one's pier (the first stone that is not an end stone) to stand clear of the rail's words, seen from the eye
 * (the face stands GAL.face out from the wall, so it is seen larger about the window's middle).
 */
export function endBays(wallStart: number, rail: number, W: number): number {
  if (!(rail > 0)) return 0;
  const M = WALL_M / (WALL_M - GAL.face);
  for (let k = 1; k < 48; k++) {
    const axis = wallStart + (GAL.lead + (k + 0.5) * GAL.pitch) * PX_PER_M;
    if (W / 2 + (axis - W / 2) * M >= rail - QUIET.from) return k;
  }
  return 0;
}
export interface FlorenceOptions {
  /** the track: the canvas is hung from it, under its own words (it must be positioned and stack its own) */
  track: HTMLElement;
  layout: () => FlorenceLayout;
  /** the sun at the photograph that lights the scene (degrees) */
  sun: { azimuth: number; altitude: number };
  /** true where no room loop feeds the governor (the lab page) */
  reportFrames?: boolean;
}
export interface FlorencePlan {
  f: number;
  cx: number;
  horizon: number;
  /** the gallery's top, document px */
  galleryTop: number;
  /** offsets into the track (px of scroll past its top): the cross at the window's foot, the easing's start, the gallery at the window's foot */
  sCross: number;
  sEase: number;
  sWall: number;
  /** the steep rate, m of eye per px of page, and as px of dome per px of page */
  rate: number;
  domeSpeed: number;
  eyeStart: number;
  /** the still composition: the eye's height, and the document row of the top of its window-high picture */
  eyeStill: number;
  stillTop: number;
  /** the title: on from this scrollY (the lantern in the window) until this one (the gallery coming near its lines); in the still, its own two */
  titleFrom: number;
  titleUntil: number;
  /** how far right the title may reach, window px */
  titleRight: number;
  /** the gallery's start, px from the window's left (under 0: off the window) */
  wallStart: number;
  /** from the gallery's start to the panels' first stile, m (under a corbel) */
  panelStep: number;
}
export interface FlorenceHandle {
  wake(): void;
  render(): void;
  relayout(): void;
  looping(): boolean;
  plan(): FlorencePlan;
  still(): boolean;
  /** the eye's height (m) for a scrollY */
  eyeAt(scrollY: number): number;
  /** the luminance painted behind the rail's column at a document row now (what is registered for the rail's inks) */
  lumAt(docY: number): number | null;
  state(): Record<string, unknown>;
  destroy(): void;
}

/** The corner arc's distance from the axis at a height (m). */
function domeRadius(z: number): number {
  const sn = clamp((z - SPRING) / ARC_R, 0, 0.999);
  return Math.max(0, ARC_R * Math.sqrt(1 - sn * sn) - ARC_OFF);
}

/** Where things stand for a layout and a window: the lens, the descent's three offsets and its rate, the still, the title. */
export function planFor(g: FlorenceLayout, W: number, vh: number): FlorencePlan {
  const sceneW = Math.max(240, W - g.rail);
  const f = Math.min((DOME_SHARE * sceneW) / domeSpan(), FAR_FOCAL_H * vh);
  const cx = g.rail + sceneW / 2;
  const horizon = FAR_HORIZON * vh;
  const m = f / RANGE;
  const galleryTop = g.firstPhoto - Math.round(GALLERY_OVER_FIRST * PX_PER_M);
  // the gallery's nearest edge is at the window's foot when its top on the wall plane stands this far down the window
  const near = 0.5 + (0.5 * (WALL_M - GALLERY.out)) / WALL_M;
  const sWall = galleryTop - g.trackTop - near * vh - 24;
  const sCross = -0.5 * vh;
  const eyeStart = LANTERN_TOP + (vh - horizon) / m;
  const w = 0.5 * (sWall - sCross);
  const sEase = sWall - w;
  const A = Math.max(0, (eyeStart - EYE_END - (sWall - sCross) / PX_PER_M) / ((2 / 3) * w + (sEase - sCross)));
  // the still: the dome whole, the cross near the window's top if the lens lets it
  const lower = LANTERN_TOP - (horizon - 0.06 * vh) / m, upper = SPRING + (0.95 * vh - horizon) / m;
  const eyeStill = upper < lower ? lower : clamp(66, lower, upper);
  // (the gallery in the still is seen from 0.35 m under its top: its near edge then stands 38 px over its place on the wall)
  const lift = 0.35 * PX_PER_M * (WALL_M / (WALL_M - GALLERY.out) - 1);
  const stillTop = galleryTop - lift + 6 - vh;
  const plan: FlorencePlan = { f, cx, horizon, galleryTop, sCross, sEase, sWall, rate: A + 1 / PX_PER_M, domeSpeed: (A + 1 / PX_PER_M) * m, eyeStart, eyeStill, stillTop, titleFrom: 0, titleUntil: 0, titleRight: 0, wallStart: -FLANK.lead * PX_PER_M, panelStep: FLANK.stile };
  // The title: from the lantern standing in the window (its cross 55% down it) until the dome's shoulder comes within
  // 1.6 m of its lines' foot (or the gallery's edge within 48 px of them, if that is sooner). Its lines keep left of the
  // lantern's gallery: in a narrow window they are narrowed for that.
  const scrollAt = (eye: number) => {
    let lo = sCross, hi = sWall + 0.6 * vh;
    for (let i = 0; i < 44; i++) {
      const mid = (lo + hi) / 2;
      if (descent(plan, mid) > eye) lo = mid;
      else hi = mid;
    }
    return g.trackTop + hi;
  };
  plan.titleFrom = scrollAt(LANTERN_TOP - (horizon - 0.55 * vh) / m);
  plan.titleRight = Math.min(g.titleRight, cx - (PLATFORM_R + 1 + 1.6) * m - 16);
  const clearR = (cx - plan.titleRight - 16) / m - 1.6;
  let za = SPRING, zb = PLATFORM;
  for (let i = 0; i < 30; i++) {
    const zm = (za + zb) / 2;
    if (domeRadius(zm) > clearR) za = zm;
    else zb = zm;
  }
  const eyeClear = zb - (horizon - (g.titleBottom + 14)) / m + 0.8;
  const byGallery = galleryTop - 0.5 * vh - ((g.titleBottom + 48 - 0.5 * vh) * (WALL_M - GALLERY.out)) / WALL_M;
  plan.titleUntil = Math.max(plan.titleFrom + 1, Math.min(byGallery, scrollAt(eyeClear)));
  // (its stretch at least TITLE_PX: in a low window the pan is steep, and the stretch was 392 px at 1280 by 720, read
  // for 0.4 of a screen. It is begun sooner there, no sooner than the cross standing on the eye's level; at 1440 by 900
  // and 2000 by 1200 the stretch is 575 and 892 px and is as it was)
  plan.titleFrom = Math.max(scrollAt(LANTERN_TOP), Math.min(plan.titleFrom, plan.titleUntil - TITLE_PX));
  // Where along the flank the window stands. The wall is set out by the building (the gallery's bays, a stile under
  // every second corbel) and by nothing of the page; the one thing left free is how far along it the window's left
  // edge is, within one panel's width. It is taken so that the panels' upright borders and fine lines (the shader's
  // PM, ST, BW and line) lie least in the 12 px gaps between photographs, where a border would fill a gap with green
  // for a row's height: the whole wall, gallery and panels together, is slid for that, and nothing in it is moved.
  if (g.gutters?.length && g.rail > 0) {
    const bay = GAL.pitch * PX_PER_M, PM = 2 * bay;
    const bands: [number, number][] = [[0.2, 0.25], [1.19, 1.24], [0.363, 0.377], [1.063, 1.077]].map(([a, b]) => [a * PX_PER_M - 5, b * PX_PER_M + 5]);
    let best = Infinity;
    for (let off = 0; off < PM; off += 2) {
      // the panels' own start (their first stile's left side): `off` px left of where it is with nothing slid
      const x0 = (FLANK.stile - FLANK.lead) * PX_PER_M - off;
      let hit = 0;
      for (const [gl, gr] of g.gutters) {
        for (const [ba, bb] of bands) {
          const n = Math.floor((gl - x0 - bb) / PM) + 1;
          for (const k of [n - 1, n, n + 1]) hit += Math.max(0, Math.min(gr, x0 + k * PM + bb) - Math.max(gl, x0 + k * PM + ba));
        }
      }
      if (hit < best - 1e-6) {
        best = hit;
        // (the gallery's start is kept within a bay of its lead: slid a bay or more, it is the next corbel's stile)
        plan.wallStart = -FLANK.lead * PX_PER_M - (off % bay);
        plan.panelStep = off < bay ? FLANK.stile : FLANK.stile - GAL.pitch;
      }
    }
  }
  return plan;
}

/**
 * The eye's height (m above the pavement) for an offset into the track (px of scroll past its top). Pure: nothing but
 * the offset and the layout goes into it. Its rate (m of eye per px of page) is the steep rate up to sEase, then
 * steep * (1 - t²) + the wall's rate across the easing (t from 0 at sEase to 1 at sWall), then the wall's rate: the
 * rate is continuous everywhere (no kink in the picture's speed), leaves the steep run without a jolt and runs
 * straight in to the wall's rate, so the picture is not left nearly still for long before the gallery arrives.
 */
export function descent(p: FlorencePlan, s: number): number {
  const A = p.rate - 1 / PX_PER_M;
  const w = p.sWall - p.sEase;
  let e = 0;
  if (s < p.sEase) e = A * ((2 / 3) * w + p.sEase - s);
  else if (s < p.sWall) {
    const t = (s - p.sEase) / w;
    e = A * w * (2 / 3 - t + t ** 3 / 3);
  }
  return EYE_END - (s - p.sWall) / PX_PER_M + e;
}

// --- the sky's and the marble's luminance, for the rail's inks (mirrors the shaders) ---------------------------------------
/** The shaders' tone curve on a grey (linear in, relative luminance out). */
const toneLum = (v: number): number => {
  const c = 0.42 * v;
  return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14));
};
const lin8 = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum8 = (r: number, g: number, b: number) => 0.2126 * lin8(r) + 0.7152 * lin8(g) + 0.0722 * lin8(b);
// (under the eye's level the haze over the town is the lightest thing the far view paints behind the rail: 0.147 in
// headless frames, October 7, 2026, where the sky's own stops gave 0.12, and the rail's light ink had 4.4:1 on it)
const SKY_STOPS: [number, number][] = [[0.62, lum8(0, 47, 105)], [0.4, lum8(1, 60, 117)], [0.22, lum8(8, 72, 123)], [0.11, lum8(28, 87, 130)], [0.05, lum8(56, 101, 133)], [0.03, lum8(50, 79, 102)], [0, lum8(80, 104, 121)], [-0.012, 0.15], [-0.045, 0.15], [-0.15, lum8(44, 68, 90)]];
function skyLum(te: number): number {
  if (te >= SKY_STOPS[0][0]) return SKY_STOPS[0][1];
  for (let i = 1; i < SKY_STOPS.length; i++) {
    if (te >= SKY_STOPS[i][0]) {
      const k = (te - SKY_STOPS[i][0]) / (SKY_STOPS[i - 1][0] - SKY_STOPS[i][0]);
      return SKY_STOPS[i][1] + (SKY_STOPS[i - 1][1] - SKY_STOPS[i][1]) * k;
    }
  }
  return SKY_STOPS[SKY_STOPS.length - 1][1];
}
/**
 * The lightest the sky paints at a height, wherever its cirrus has drifted: what the rail's light ink has to be read
 * against (the inks are told the lightest a ground paints where it is under their mark: _inks.ts). The cirrus lies
 * between CIRRUS_TE's two heights and is as light as 0.181 in headless frames at 2000 by 1200; the far hills' haze
 * just over and under the eye's level as light as 0.147. Both are said a little under the inks' mark (0.179): the sky
 * is the light ink's everywhere, and the ink goes to white on them. (Until the fourth round, October 7, 2026, the
 * blue alone was said, 0.05 to 0.12 where a wisp is 0.18.)
 */
const CIRRUS_MOST = 0.1785;
const HAZE_MOST = 0.15;
function skyMost(te: number): number {
  const s = skyLum(te) * 1.02 + 0.003;
  if (te > CIRRUS_TE[0] && te < CIRRUS_TE[1]) return Math.max(s, CIRRUS_MOST);
  if (te > -0.05 && te <= CIRRUS_TE[0] + 0.01) return Math.max(s, HAZE_MOST);
  return s;
}
/** What comes up behind the rail in the far view, both in the bell tower's shadow (relative luminance of painted pixels
 *  in headless frames at 2000 by 1200, October 7, 2026), the lightest of each: the nave's roof (its tiles' pale
 *  firings; its median is 0.02), and the head of the nave's clerestory under the roof's edge (its white: 0.13 until
 *  the cornice was built, whose string's weathering looks up at the sky: 0.152). Where either stands in a row the sky
 *  may still stand beside it in the rail's column, so the row is said the lightest of what is in it. */
export const FAR_LUM = { roof: 0.06, nave: 0.155 };

interface Walker { a: number; v: number; coat: V3; phase: number; hair: V3; tall: number; dark: number }
const hex = (h: string): V3 => [0, 2, 4].map((i) => (parseInt(h.slice(1 + i, 3 + i), 16) / 255) ** 2.2) as V3;
const COATS = ['#24232a', '#3a2326', '#27303c', '#2c3329', '#4a3a2a', '#35323a', '#5c5850', '#3a2633', '#1e2228', '#6a2f2a'].map(hex);
const HAIR = ['#1c1614', '#2a1f18', '#6a5238', '#b8a88c', '#2a2a30'].map(hex);

export function mountFlorence(o: FlorenceOptions): FlorenceHandle {
  const none: FlorenceHandle = { wake() {}, render() {}, relayout() {}, looping: () => false, plan: () => planFor(o.layout(), innerWidth, innerHeight), still: () => true, eyeAt: () => 0, lumAt: () => null, state: () => ({ off: true }), destroy() {} };
  const q = new URLSearchParams(location.search);
  const pinT = q.has('t') && Number.isFinite(Number(q.get('t'))) ? Number(q.get('t')) : null;
  const budget = q.has('fpx') && Number(q.get('fpx')) > 0 ? Number(q.get('fpx')) * 1e6 : RENDER_PX;
  /** ?fgrid: a one-pixel chequer over the canvas, to see that a canvas pixel is a screen pixel */
  const grid = q.has('fgrid');
  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();
  /** The far view in layers (the head's October 8 paragraph), chosen once: not with ?far=script, and not where the
   *  browser cannot tie an animation to the scroll or hand a drawn frame from one canvas to another. */
  const split = q.get('far') !== 'script' && typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()') && typeof OffscreenCanvas !== 'undefined' && 'transferToImageBitmap' in OffscreenCanvas.prototype && typeof ImageBitmapRenderingContext !== 'undefined';

  // the canvas, laid in the page: hung from the track's top, under the track's own words and under every photograph
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.dataset.florenceGround = '';
  holder.style.cssText = 'position:absolute;z-index:-1;left:0;top:0;width:0;height:0;pointer-events:none;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;will-change:transform;visibility:hidden;';
  holder.appendChild(canvas);
  // In layers everything is still drawn by one WebGL context, on a canvas that is not in the page (the stage); each
  // layer's frame is handed whole from it to that layer's canvas (the sky's, the far cathedral's, and `canvas`, which
  // is then the near layer). With ?far=script the stage is `canvas` itself, as it always was.
  const stage: HTMLCanvasElement | OffscreenCanvas = split ? new OffscreenCanvas(2, 2) : canvas;
  const glx = (stage as HTMLCanvasElement).getContext('webgl2', { antialias: true, alpha: true, depth: true, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!glx) return none;
  const gl: WebGL2RenderingContext = glx;
  // The far view's box: laid in the page under `canvas`, over the stretch of the page where the far view can show,
  // and clipped to itself (a clip-path clips a child fixed to the window, on the compositor). In it the sky's canvas,
  // fixed to the window, and over that the far cathedral's, fixed to the window in a wrapper.
  const farBox = document.createElement('div');
  farBox.dataset.florenceFar = '';
  farBox.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;clip-path:inset(0);visibility:hidden;';
  const skyCanvas = document.createElement('canvas');
  const farWrap = document.createElement('div');
  const farCanvas = document.createElement('canvas');
  const keyStyle = document.createElement('style');
  skyCanvas.style.cssText = farCanvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;';
  skyCanvas.style.position = 'fixed';
  farWrap.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;will-change:transform;';
  skyCanvas.width = skyCanvas.height = farCanvas.width = farCanvas.height = 2;
  farWrap.appendChild(farCanvas);
  farBox.append(keyStyle, skyCanvas, farWrap);
  const nearOut = split ? canvas.getContext('bitmaprenderer') : null;
  const skyOut = split ? skyCanvas.getContext('bitmaprenderer') : null;
  const farOut = split ? farCanvas.getContext('bitmaprenderer') : null;
  if (split) holder.insertBefore(farBox, canvas);
  /** The stage's frame, handed whole to a layer's canvas. */
  const present = (out: ImageBitmapRenderingContext | null) => out?.transferFromImageBitmap((stage as OffscreenCanvas).transferToImageBitmap());
  o.track.appendChild(holder);

  const sunDir = sunVector(o.sun.azimuth, o.sun.altitude);
  // the sun in the flank's own frame (x east along the wall, y up, z into it): the flank looks toward -y of the model
  const sunWall: V3 = [sunDir[0], sunDir[2], sunDir[1]];
  const fwd: V3 = [-EYE[0] / RANGE, -EYE[1] / RANGE, 0];
  const right: V3 = [fwd[1], -fwd[0], 0];

  // --- what is made once, ahead of need ------------------------------------------------------------------------------------
  let ready = false, failed = false;
  let sky: Prog, far: Prog, farCut: Prog, depthP: Prog, folk: Prog, clad: Prog, gal: Prog, galDepth: Prog, gridP: Prog, coverP: Prog;
  let mesh: FarMesh;
  let tx: FlorenceTextures;
  let quadVao: WebGLVertexArrayObject, farVao: WebGLVertexArrayObject, folkVao: WebGLVertexArrayObject;
  let folkBuf: WebGLBuffer;
  let shadowTex: WebGLTexture, domeTex: WebGLTexture;
  const light = new Float32Array(16), lightDome = new Float32Array(16);
  let shadowSize = SHADOW_SIZE, domeSize = DOME_SHADOW;
  // the gallery: made for a length of wall, and made again when the window is wider than it
  let galMesh: GalleryMesh | null = null;
  let galVao: WebGLVertexArrayObject | null = null, galBufs: WebGLBuffer[] = [];
  let galTex: WebGLTexture | null = null;
  let galSize: [number, number] = [1, 1];
  let galBlind = -1;
  const galLight = new Float32Array(16);
  const walkers: Walker[] = [];
  for (let i = 0; i < 46; i++) walkers.push({ a: hash(i, 1) * 2 * Math.PI, v: (hash(i, 2) < 0.5 ? -1 : 1) * (0.01 + 0.022 * hash(i, 3)), coat: COATS[Math.floor(hash(i, 4) * COATS.length)], phase: hash(i, 5) * 40, hair: HAIR[Math.floor(hash(i, 6) * HAIR.length)], tall: 0.9 + 0.16 * hash(i, 7), dark: hash(i, 8) });
  const folkData = new Float32Array(walkers.length * 12);

  /** The sun's own view of a box, as a matrix (column-major): right, up, and depth toward the sun. */
  function sunMatrix(out: Float32Array, l: V3, upAxis: V3, min: V3, max: V3): [number, number] {
    // (a level axis across the sun's bearing: the frame's own up is the model's z, or the wall's y)
    let r: V3 = [upAxis[1] * l[2] - upAxis[2] * l[1], upAxis[2] * l[0] - upAxis[0] * l[2], upAxis[0] * l[1] - upAxis[1] * l[0]];
    const m = Math.hypot(r[0], r[1], r[2]) || 1;
    r = [r[0] / m, r[1] / m, r[2] / m];
    const u: V3 = [l[1] * r[2] - l[2] * r[1], l[2] * r[0] - l[0] * r[2], l[0] * r[1] - l[1] * r[0]];
    const ext = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
    for (let i = 0; i < 8; i++) {
      const p: V3 = [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
      [r, u, l].forEach((ax, k) => {
        const d = p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2];
        ext[k][0] = Math.min(ext[k][0], d);
        ext[k][1] = Math.max(ext[k][1], d);
      });
    }
    const sx = 2 / (ext[0][1] - ext[0][0]), sy = 2 / (ext[1][1] - ext[1][0]), sz = -2 / (ext[2][1] - ext[2][0]);
    out.set([sx * r[0], sy * u[0], sz * l[0], 0, sx * r[1], sy * u[1], sz * l[1], 0, sx * r[2], sy * u[2], sz * l[2], 0, -1 - sx * ext[0][0], -1 - sy * ext[1][0], 1 - sz * ext[2][0], 1]);
    return [ext[0][1] - ext[0][0], ext[1][1] - ext[1][0]];
  }
  /** A depth texture the size given, and one draw of `count` indices of the bound mesh into it from the sun. */
  function shadowMap(w: number, h: number, format: number, type: number, draw: () => void, slope: number, units: number): WebGLTexture {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.DEPTH_COMPONENT, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(slope, units);
    draw();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return t;
  }

  function prepare(): void {
    if (ready || failed) return;
    try {
      sky = program(gl, QUAD_VS, SKY_FS, ['aPos']);
      clad = program(gl, QUAD_VS, CLAD_FS, ['aPos']);
      far = program(gl, FAR_VS, FAR_FS.replace('#define CUTOUT 1', '#define CUTOUT 0'), ['aPos', 'aNrm', 'aUv', 'aMat']);
      farCut = program(gl, FAR_VS, FAR_FS, ['aPos', 'aNrm', 'aUv', 'aMat']);
      depthP = program(gl, FAR_VS, DEPTH_FS, ['aPos', 'aNrm', 'aUv', 'aMat']);
      folk = program(gl, FOLK_VS, FOLK_FS, ['aCorner', 'aAt', 'aCoat', 'aHair']);
      gal = program(gl, GAL_VS, GAL_FS, ['aPos', 'aNrm', 'aUv', 'aMat', 'aJoint']);
      galDepth = program(gl, GAL_VS, GAL_DEPTH_FS, ['aPos', 'aNrm', 'aUv', 'aMat', 'aJoint']);
      if (grid) gridP = program(gl, QUAD_VS, GRID_FS, ['aPos']);
      if (split) coverP = program(gl, COVER_VS, COVER_FS, ['aPos']);
    } catch (err) {
      console.error(err);
      failed = true;
      return;
    }
    const qb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(quadVao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    // what the frame's shaders read in place of noise, and the marbles
    try {
      tx = bakeTextures(gl, quadVao);
    } catch (err) {
      console.error(err);
      failed = true;
      return;
    }
    // the cathedral
    mesh = buildFarMesh();
    farVao = gl.createVertexArray()!;
    gl.bindVertexArray(farVao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    const B = STRIDE * 4;
    [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 2, 32]].forEach(([loc, n, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, B, off);
    });
    // the visitors: one card, drawn once for each
    folkVao = gl.createVertexArray()!;
    gl.bindVertexArray(folkVao);
    const cb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, -0.5, 1, 0.5, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    folkBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, folkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, folkData.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    // The sun's view of it, once: two shadow maps. One of the whole cathedral (the bell tower's shadow on the nave, the
    // tribune's on the aisle); one of the dome, its drum and the lantern alone at three times the fineness, so that a
    // rib's shadow on the tiles has an edge at the screen's own pixels.
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const drawAll = (m: Float32Array) => () => {
      gl.useProgram(depthP.p);
      gl.uniformMatrix4fv(depthP.u.uProj, false, m);
      gl.bindVertexArray(farVao);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    };
    sunMatrix(light, sunDir, [0, 0, 1], mesh.min, mesh.max);
    shadowSize = Math.min(SHADOW_SIZE, maxTex);
    shadowTex = shadowMap(shadowSize, shadowSize, gl.DEPTH_COMPONENT24, gl.UNSIGNED_INT, drawAll(light), 2.5, 6);
    // (the dome's own: across and up, the dome's box; in depth, the whole cathedral's, so that nothing between it and the sun is cut away)
    const R = R0 + 2.2;
    sunMatrix(lightDome, sunDir, [0, 0, 1], [-R, -R, DRUM_FOOT - 1], [R, R, mesh.max[2] + 0.5]);
    lightDome[2] = light[2]; lightDome[6] = light[6]; lightDome[10] = light[10]; lightDome[14] = light[14];
    domeSize = Math.min(DOME_SHADOW, maxTex);
    domeTex = shadowMap(domeSize, domeSize, gl.DEPTH_COMPONENT24, gl.UNSIGNED_INT, drawAll(lightDome), 2, 4);
    ready = true;
    // every program drawn once, the hills and the gallery made: two frames while nothing is shown (the far view alone;
    // the gallery at the eye's level with the far view over it and the cladding under it)
    if (!shown && W > 0) {
      const now = performance.now();
      frame(now, geo.trackTop + 0.4 * plan.sWall);
      frame(now, plan.galleryTop - 0.5 * vh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
  }

  /** The gallery for this window: its triangles and its own shadow map (made again only if the window has grown past it). */
  function gallery(): void {
    const need = (W - plan.wallStart) / PX_PER_M + 0.4;
    const blind = endBays(plan.wallStart, geo.rail, W);
    if (galMesh && galMesh.length >= need && galMesh.length < need + 4 && blind === galBlind) return;
    galBlind = blind;
    for (const b of galBufs) gl.deleteBuffer(b);
    if (galVao) gl.deleteVertexArray(galVao);
    if (galTex) gl.deleteTexture(galTex);
    galMesh = buildGallery(need + 0.7, blind);
    galVao = gl.createVertexArray()!;
    gl.bindVertexArray(galVao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, galMesh.vertices, gl.STATIC_DRAW);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, galMesh.indices, gl.STATIC_DRAW);
    galBufs = [vb, ib];
    const B = GSTRIDE * 4;
    [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 3, 32], [4, 2, 44]].forEach(([loc, n, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, B, off);
    });
    gl.bindVertexArray(null);
    // its shadows, from the same sun: on itself, and on the wall behind and under it
    const lo: V3 = [galMesh.min[0] - 0.05, galMesh.min[1] - 0.2, galMesh.min[2] - 0.02], hi: V3 = [galMesh.max[0], galMesh.max[1] + 0.02, 0.01];
    const [across, upw] = sunMatrix(galLight, sunWall, [0, 1, 0], lo, hi);
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const w = Math.min(GAL_SHADOW, maxTex);
    const h = Math.max(256, Math.min(4096, Math.ceil((w * upw) / across)));
    galSize = [w, h];
    const count = galMesh.indices.length;
    galTex = shadowMap(w, h, gl.DEPTH_COMPONENT16, gl.UNSIGNED_SHORT, () => {
      gl.useProgram(galDepth.p);
      gl.uniformMatrix4fv(galDepth.u.uProj, false, galLight);
      gl.bindVertexArray(galVao);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    }, 1.5, 3);
  }

  // --- where things stand ---------------------------------------------------------------------------------------------------
  let geo = o.layout();
  let W = 0, vh = 0, BH = 0, px = 1, tierSeen = -1;
  let hillsWant = 'x', hillsHave = '';
  let plan = planFor(geo, innerWidth, innerHeight);
  let foot = footFor(geo, innerHeight);
  // the far view's stretch of the page (document px), and the cathedral's travel over it
  let boxTop = 0, boxEnd = 0;
  let keyMade = '', keyN = 0, keyCount = 0;
  /**
   * G: the height in the window (CSS px, from where it stands when the gallery arrives) of a point FAR_DEPTH from the
   * eye, for a scrollY; taken on whole device pixels, for the device pixel's row the scrollY is nearest. The far cathedral's canvas is given it twice. Once as an animation tied to the page's scroll, which the
   * compositor runs (keys()): a step wherever G goes to its next device pixel, half a device pixel of scroll from the
   * places the page can rest at. Once the other way on its wrapper, by script, for the scrollY its picture was
   * painted for. At rest the two cancel to nothing, exactly; while the page is ahead of script the canvas stands
   * G(now) - G(painted) from where it was painted, on whole device pixels, so its picture is never resampled.
   * (Steps, not straight lines between a few keyframes: the compositor counts a scroll timeline's time in whole
   * microseconds, 16 to the px, and a sloping line read a sixteenth of a px of scroll early left the canvas a
   * twentieth of a px from its place at rest at some offsets, every edge in it a twentieth mixed with the row above.)
   */
  const gAt = (y: number): number => {
    const dp = devicePixelRatio || 1;
    return Math.round((((descent(plan, Math.round(y * dp) / dp - geo.trackTop) - EYE_END) * plan.f) / FAR_DEPTH) * dp) / dp;
  };
  /** The animation's keyframes: from a little before the cross can enter the window's foot (above that the cathedral
   *  is under the window, and the canvas is held) to the foot of the far view's box. Made again when the layout has changed. */
  function keys(): void {
    const dp = devicePixelRatio || 1;
    const n0 = Math.floor((geo.trackTop + plan.sCross - FAR_REACH * vh) * dp), n1 = Math.ceil((boxEnd + 1) * dp);
    const made = [n0, n1, dp, geo.trackTop, plan.sEase, plan.sWall, plan.rate, plan.f].join(',');
    if (made === keyMade || !(n1 > n0)) return;
    keyMade = made;
    const from = (n0 - 0.5) / dp, to = (n1 + 0.5) / dp;
    let was = gAt(n0 / dp);
    const css = [`0%{transform:translateY(${was}px)}`];
    for (let n = n0 + 1; n <= n1; n++) {
      const g = gAt(n / dp);
      if (g === was) continue;
      was = g;
      css.push(`${((((n - 0.5) / dp - from) / (to - from)) * 100).toFixed(6)}%{transform:translateY(${g}px)}`);
    }
    css.push(`100%{transform:translateY(${was}px)}`);
    keyCount = css.length;
    const name = `florence-far-${++keyN}`;
    keyStyle.textContent = `@keyframes ${name}{${css.join('')}}`;
    farCanvas.style.animation = `${name} 1ms step-end both`;
    farCanvas.style.setProperty('animation-timeline', 'scroll(root block)');
    farCanvas.style.setProperty('animation-range', `${from}px ${to}px`);
  }
  function size(): void {
    W = document.documentElement.clientWidth || innerWidth;
    vh = innerHeight;
    BH = Math.round(vh * (1 + 2 * MARGIN));
    const dpr = Math.min(devicePixelRatio || 1, lite() ? 2 : 3);
    tierSeen = gov.tier;
    px = Math.min(dpr, Math.sqrt(budget / Math.max(1, W * BH))) * TIER_K[Math.min(4, gov.tier)];
    const cw = Math.max(2, Math.round(W * px)), ch = Math.max(2, Math.round(BH * px));
    // (while it is parked the stage stays at 2x2: frame() gives it its pixels back before Florence can show)
    if (!parked && (stage.width !== cw || stage.height !== ch)) {
      stage.width = canvas.width = cw;
      stage.height = canvas.height = ch;
      lastY = NaN;
    }
    // (the scale the canvas is really drawn at, so that its pixels lie on the screen's)
    px = cw / W;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${BH}px`;
    canvas.style.left = `${-geo.trackLeft}px`;
    plan = planFor(geo, W, vh);
    foot = footFor(geo, vh);
    hillsWant = [cw, ch, plan.f, plan.cx, plan.horizon].join(',');
    if (!split) return;
    // The far view's box: from the device pixel's row the track's top is in (the first the sky has ever been painted
    // on) to a little under the lowest the far view shows on the page, which is the gallery's edge as it enters the
    // window's foot; the flank's marble is whole over all of it from the gallery's top down.
    const dp = devicePixelRatio || 1, m = Math.round(MARGIN * vh);
    boxTop = Math.floor(geo.trackTop * dp) / dp;
    boxEnd = Math.min(plan.galleryTop + Math.ceil(((0.5 * GALLERY.out) / WALL_M) * vh) + 8, geo.firstPhoto - 2);
    farBox.style.left = `${-geo.trackLeft}px`;
    farBox.style.top = `${boxTop - geo.trackTop}px`;
    farBox.style.width = `${W}px`;
    farBox.style.height = `${Math.max(0, boxEnd - boxTop)}px`;
    for (const e of [skyCanvas, farWrap, farCanvas]) {
      e.style.width = `${W}px`;
      e.style.height = `${BH}px`;
    }
    skyCanvas.style.top = farWrap.style.top = `${-m}px`;
    keys();
    skyDue = true;
    farY = NaN;
  }
  const isStill = () => rm.matches || gov.tier >= 4 || lite();
  const end = () => foot.end;

  // --- the frame ------------------------------------------------------------------------------------------------------------
  const t0 = performance.now();
  let raf = 0, lastDraw = 0, lastY = NaN, lastNow = 0, shown = false;
  // the layers: whether the far view's two canvases are kept, whether the sky is owed a painting and when it had its
  // last, the scrollY the far cathedral was painted for, whether the near layer is known to be clear
  let farKept = false, skyDue = true, skyAt = 0, farY = NaN, nearBlank = false;
  // whether the stage's pixels are let go (park()). Off by default (October 16, 2026): the first frame that shows
  // Florence after its pixels were given back ran 83 to 100 ms in 3 of 11 arrivals down the page, headless 2000x1200
  // under the timing lock, against none in 13 with them kept (a hitch at the Duomo's reveal); ?florencepark=on lets
  // them go: the GPU process 360 to 640 MB smaller away from Florence (at the top, the Sepulchre, the foot, back at
  // the top; footprint, same sitting). Why the first frame costs so much is not found; a guess, not checked: the clear
  // in unpark() is not presented while the canvas is hidden, so the buffers are made in the frame that first shows it
  let parked = false;
  const noPark = q.get('florencepark') !== 'on';
  /** Let the far view's canvases go (their pictures and their pixels): where its stretch of the page cannot show. */
  function dropFar(): void {
    farKept = false;
    farBox.style.visibility = 'hidden';
    skyOut?.transferFromImageBitmap(null);
    farOut?.transferFromImageBitmap(null);
    skyCanvas.width = skyCanvas.height = farCanvas.width = farCanvas.height = 2;
    skyDue = true;
    farY = NaN;
  }
  /**
   * Let the stage's pixels go while Florence is far from the window (PARK screens and more), and the near layer's
   * picture with them. The stage is 11.5 MP with four samples and a depth buffer: 230 to 300 MB of the GPU's memory
   * once it has drawn, and the near layer's last picture 42 to 74 MB more, held from the first approach to the end
   * of the visit (measured October 9, 2026). Its programs, textures and shadow maps stay, so coming back is a
   * resize; frame() does that while Florence is still PARK screens off, and clears it once so the buffers are made
   * then and not in the frame that first shows it.
   */
  function park(): void {
    if (parked) return;
    parked = true;
    stage.width = stage.height = 2;
    if (nearOut) {
      nearOut.transferFromImageBitmap(null);
      nearBlank = true;
    }
    lastY = NaN;
  }
  function unpark(): void {
    if (!parked) return;
    parked = false;
    size();
    lastY = NaN;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }
  let drawn: Record<string, unknown> = {};
  const proj = new Float32Array(16), gproj = new Float32Array(16);
  // the GPU's own time for a frame, where the browser gives it: the whole frame's, and the far view's alone
  const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  let query: WebGLQuery | null = null, gpuMs = -1, gpuMax = -1, timed = 0;
  const part = { sky: -1, far: -1, near: -1, gallery: -1 };
  let frames = 0;
  const texUnit = (p: Prog, name: string, unit: number, t: WebGLTexture | null) => {
    if (p.u[name] === undefined || p.u[name] === null) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(p.u[name], unit);
  };

  /**
   * A frame for the page's place. With `warmY` it is drawn for that place instead, into the canvas while it is not
   * shown, and nothing else is touched: prepare() does that once, so that the GPU's programs, the hills and the
   * gallery are all made while the page is idle and not in the first frame the visitor scrolls into.
   */
  function frame(now: number, warmY?: number, bakeNear?: (src: HTMLCanvasElement | OffscreenCanvas, bandTop: number) => void): void {
    const warm = warmY !== undefined;
    if (!warm) {
      raf = 0;
      if (document.hidden) return;
    }
    const y = warm ? warmY : window.scrollY;
    if (innerHeight !== vh || (document.documentElement.clientWidth || innerWidth) !== W || gov.tier !== tierSeen) size();
    // (its pixels are kept from PARK screens before the track to PARK screens after its end, and for a warm frame)
    const held = warm || noPark || (y + (1 + PARK) * vh > geo.trackTop && y < end() + PARK * vh);
    if (parked && held) unpark();
    const m = Math.round(MARGIN * vh);
    const bandTop = Math.round(y) - m;
    const mine = bandTop + BH > geo.trackTop && bandTop < end();
    const still = isStill();
    // in layers (not the still, which is one picture laid in the page): the far view's canvases are kept from a
    // little before their stretch of the page can show
    const layered = split && !still && !warm;
    const keep = layered && y + vh > boxTop - FAR_KEEP * vh && y < boxEnd + FAR_KEEP * vh;
    // made ahead: once the track is within three screens
    if (!warm && !ready && !failed && y + 4 * vh > geo.trackTop && y < end() + vh) prepare();
    if (farKept && !warm && !(keep && ready)) dropFar();
    if ((!mine && !keep) || !ready) {
      if (shown && !warm) {
        shown = false;
        canvas.style.visibility = 'hidden';
        nstill.show(null);
      }
      if (!warm) lastNow = 0;
      if (!held) park();
      return;
    }
    const s = y - geo.trackTop;
    const topWin = bandTop - y;
    // the near gallery, through the room's camera
    const ycWin = plan.galleryTop - y;
    const eyeRow = still ? ycWin + 0.35 * PX_PER_M : vh / 2;
    const K = WALL_M / (WALL_M - GALLERY.out);
    const edgeTop = eyeRow + (ycWin - eyeRow) * K;
    const nearTop = Math.min(edgeTop, ycWin);
    const farFoot = Math.max(edgeTop, ycWin);
    const farOn = farFoot > topWin;
    const nearOn = nearTop < topWin + BH;
    // (in layers: the far view's stretch of the page is in the window, and the gallery has not gone over its top)
    const inBox = keep && y + vh > boxTop && farFoot > 0;
    // its own clock: only the far view has one
    const moving = (layered ? inBox : farOn && !still) && pinT === null;
    const started = performance.now();
    const t = pinT ?? (still ? STILL_T : STILL_T + (now - t0) / 1000);
    let rest = false;
    if (!warm) {
      if (moving) raf = requestAnimationFrame(frame);
      if (o.reportFrames && moving && lastNow) gov.frame(now - lastNow, now);
      lastNow = moving ? now : 0;
      if (y === lastY && moving && now - lastDraw < 31) return;
      // (in layers, a frame for the clock alone leaves the near layer as it is)
      rest = layered && moving && y === lastY;
      lastY = y;
      lastDraw = now;
      if (shown !== mine) {
        shown = mine;
        canvas.style.visibility = mine ? 'visible' : 'hidden';
        if (!mine) nstill.show(null);
      }
      // (the canvas is laid on whole pixels of the page. The track's own top is not on one, 24,699.375 here; the browser
      // paints the holder at the nearest device pixel to it, and the canvas is moved from there)
      const dp = devicePixelRatio || 1;
      if (mine && !rest) {
        canvas.style.transform = `translate3d(0,${bandTop - Math.round(geo.trackTop * dp) / dp}px,0)`;
        nstill.show(bandTop, BH);
      }
    }

    // which part of the frame the GPU's clock is on this time (one query at a time is all WebGL gives): the whole frame
    // most times, and each part in its turn
    const turn = warm ? 0 : frames++ % 8;
    // (in layers a frame is handed on between its parts, and a query cannot be held across that: each part in its
    // turn, and the frame's time is said as the far cathedral's, the cladding's and the gallery's together)
    const timing = !warm && tq && query === null && !gl.getParameter(tq.GPU_DISJOINT_EXT) ? (layered ? ['far', 'near', 'gallery', 'sky'][turn % 4] : turn === 1 ? 'sky' : turn === 3 ? 'far' : turn === 5 ? 'near' : turn === 7 ? 'gallery' : 'all') : null;
    const begin = (what: string) => {
      if (timing === what && tq) {
        query = gl.createQuery();
        gl.beginQuery(tq.TIME_ELAPSED_EXT, query!);
        timed = 1;
      }
    };
    const finish = (what: string) => {
      if (timing !== what || !tq || !query || !timed) return;
      gl.endQuery(tq.TIME_ELAPSED_EXT);
      timed = 0;
      const qy = query;
      const poll = () => {
        if (gl.getQueryParameter(qy, gl.QUERY_RESULT_AVAILABLE)) {
          if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) {
            const ms = (gl.getQueryParameter(qy, gl.QUERY_RESULT) as number) / 1e6;
            if (what === 'all') {
              gpuMs = ms;
              gpuMax = Math.max(gpuMax, ms);
            } else {
              (part as Record<string, number>)[what] = ms;
              if (layered) {
                gpuMs = Math.max(0, part.far) + Math.max(0, part.near) + Math.max(0, part.gallery);
                gpuMax = Math.max(gpuMax, gpuMs);
              }
            }
          }
          gl.deleteQuery(qy);
          query = null;
        } else setTimeout(poll, 4);
      };
      setTimeout(poll, 4);
    };
    const cw = stage.width, ch = stage.height;
    const rows = (r0: number, r1: number, top = topWin) => {
      // a band of the window's rows as a scissor box (in a canvas whose top stands at `top` in the window)
      const a = clamp((r0 - top) / BH), b = clamp((r1 - top) / BH);
      gl.scissor(0, Math.floor(ch * (1 - b)), cw, Math.max(0, Math.ceil(ch * (1 - a)) - Math.floor(ch * (1 - b))));
    };
    const wipe = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
    };
    const lineT = geo.trackTop - y; // above this row of the window nothing is mine
    const eye = still ? plan.eyeStill : descent(plan, s);
    const horizonWin = still ? plan.horizon + (plan.stillTop - y) : plan.horizon;
    // The three parts of the picture, each into the rows the scissor has. The sky and the far cathedral are told
    // where the top of the canvas they are painted for stands in the window.
    const paintSky = (top: number) => {
      // the sky: the hills' strip is made for the window as it stands while the page moves (the horizon's row then
      // keeps its place in the canvas, and a texel of the strip is a pixel)
      begin('sky');
      if (hillsHave !== hillsWant) {
        const m = Math.round(MARGIN * vh);
        bakeHills(gl, quadVao, tx, [-plan.cx / plan.f, (W - plan.cx) / plan.f], (plan.horizon + m - BH) / plan.f, 1 / (plan.f * px), cw);
        hillsHave = hillsWant;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, cw, ch);
        gl.enable(gl.SCISSOR_TEST);
      }
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(sky.p);
      gl.uniform2f(sky.u.uRes, cw, ch);
      gl.uniform1f(sky.u.uPx, px);
      gl.uniform1f(sky.u.uTop, top);
      gl.uniform1f(sky.u.uHoriz, horizonWin);
      gl.uniform1f(sky.u.uF, plan.f);
      gl.uniform1f(sky.u.uCx, plan.cx);
      gl.uniform1f(sky.u.uTime, t);
      gl.uniform1f(sky.u.uCirrusPeriod, CIRRUS_PERIOD);
      gl.uniform1f(sky.u.uHillsTop, Math.min(HILLS_TOP, tx.hillsTe[1]));
      gl.uniform4f(sky.u.uHillsBox, tx.hillsTa[0], 1 / (tx.hillsTa[1] - tx.hillsTa[0]), tx.hillsTe[0], 1 / (tx.hillsTe[1] - tx.hillsTe[0]));
      texUnit(sky, 'uCirrus', 0, tx.cirrus);
      texUnit(sky, 'uHills', 1, tx.hills);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      finish('sky');
    };
    const paintFar = (top: number) => {
      // the cathedral: a level camera at the eye's height, the frame raised so that its level is the horizon's row
      begin('far');
      const E: V3 = [EYE[0], EYE[1], eye];
      const ax = (2 * plan.cx) / W - 1, bx = (2 * plan.f) / W;
      const ay = 1 - (2 * (horizonWin - top)) / BH, by = (2 * plan.f) / BH;
      const nearZ = 1.5, farZ = 700;
      const Az = (farZ + nearZ) / (farZ - nearZ), Bz = (-2 * farZ * nearZ) / (farZ - nearZ);
      const fE = fwd[0] * E[0] + fwd[1] * E[1], rE = right[0] * E[0] + right[1] * E[1];
      // rows of the matrix, written column-major
      const r0 = [bx * right[0] + ax * fwd[0], bx * right[1] + ax * fwd[1], 0, -(bx * rE + ax * fE)];
      const r1 = [ay * fwd[0], ay * fwd[1], by, -(ay * fE + by * E[2])];
      const r2 = [Az * fwd[0], Az * fwd[1], 0, -Az * fE + Bz];
      const r3 = [fwd[0], fwd[1], 0, -fE];
      for (let c = 0; c < 4; c++) {
        proj[c * 4] = r0[c];
        proj[c * 4 + 1] = r1[c];
        proj[c * 4 + 2] = r2[c];
        proj[c * 4 + 3] = r3[c];
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.colorMask(true, true, true, false);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
      gl.bindVertexArray(farVao);
      // what is solid all over first (nothing of it is thrown away per pixel), then what has openings cut in it
      for (const P of [far, farCut]) {
        gl.useProgram(P.p);
        gl.uniformMatrix4fv(P.u.uProj, false, proj);
        gl.uniformMatrix4fv(P.u.uLight, false, light);
        gl.uniformMatrix4fv(P.u.uLightDome, false, lightDome);
        gl.uniform3f(P.u.uSun, sunDir[0], sunDir[1], sunDir[2]);
        gl.uniform3f(P.u.uEye, E[0], E[1], E[2]);
        gl.uniform2f(P.u.uShadowPx, 1 / shadowSize, 1 / domeSize);
        // (the south clerestory's face looks toward -y: the sun's ray from it, per metre out)
        gl.uniform2f(P.u.uNaveSun, sunDir[0] / sunDir[1], -sunDir[2] / sunDir[1]);
        texUnit(P, 'uShadow', 0, shadowTex);
        texUnit(P, 'uShadowDome', 1, domeTex);
        texUnit(P, 'uNoise', 2, tx.noise);
        texUnit(P, 'uHash', 3, tx.hash);
        texUnit(P, 'uTile', 4, tx.tile);
        if (P === far) gl.drawElements(gl.TRIANGLES, mesh.solid, gl.UNSIGNED_INT, 0);
        else {
          gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
          gl.drawElements(gl.TRIANGLES, mesh.drawn - mesh.solid, gl.UNSIGNED_INT, mesh.solid * 4);
        }
      }
      gl.disable(gl.CULL_FACE);
      // the visitors on the gallery: each walks a while and stands a while at the rail, on its own count
      let n = 0;
      for (const w of walkers) {
        const cycle = 22 + (w.phase % 11);
        const u = (t + w.phase) % cycle;
        const walked = Math.floor((t + w.phase) / cycle) * cycle * 0.4 + Math.min(u, cycle * 0.4);
        const walking = u < cycle * 0.4;
        const p = galleryAt(w.a + w.v * walked);
        folkData.set([p[0], p[1], p[2], w.tall, w.coat[0], w.coat[1], w.coat[2], walking ? Math.sin((t + w.phase) * 4.6) : 0, w.hair[0], w.hair[1], w.hair[2], w.dark], n * 12);
        n++;
      }
      gl.useProgram(folk.p);
      gl.uniformMatrix4fv(folk.u.uProj, false, proj);
      gl.uniform3f(folk.u.uRight, right[0], right[1], 0);
      gl.uniform1f(folk.u.uSunSide, sunDir[0] * right[0] + sunDir[1] * right[1] >= 0 ? 1 : -1);
      gl.uniform1f(folk.u.uLit, 1);
      gl.bindVertexArray(folkVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, folkBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, folkData);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.DEPTH_TEST);
      finish('far');
    };
    const paintNear = () => {
      gallery();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.enable(gl.SCISSOR_TEST);
      const pier = plan.wallStart;
      // (the rail's words: what is painted behind them is kept over the floor)
      const quiet: [number, number, number] = geo.rail > 0 ? [geo.rail - QUIET.from, geo.rail + QUIET.past, QUIET.floor] : [0, 1, 0];
      begin('near');
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(clad.p);
      gl.uniform2f(clad.u.uRes, cw, ch);
      gl.uniform1f(clad.u.uPx, px);
      gl.uniform1f(clad.u.uTop, topWin);
      gl.uniform2f(clad.u.uWin, W, vh);
      gl.uniform1f(clad.u.uYc, ycWin);
      gl.uniform1f(clad.u.uPier, pier);
      // (a window with no rail has the photographs' captions lying on the wall: it is plain marble all over there)
      gl.uniform1f(clad.u.uPlain, geo.rail > 0 ? -1e5 : W + 100);
      gl.uniform3f(clad.u.uQuiet, quiet[0], quiet[1], quiet[2]);
      gl.uniform3f(clad.u.uShade, geo.foot - SHADE.above * vh - y, SHADE.slant, SHADE.soft * vh);
      gl.uniform4f(clad.u.uBase, foot.line - y, foot.solid - y, foot.end - y, foot.dark - y);
      gl.uniform1f(clad.u.uEnd, galBlind > 0 ? GAL.lead + (galBlind + 0.5) * GAL.pitch : -1e5);
      if (geo.band) gl.uniform4f(clad.u.uBand, geo.band[0] - y, geo.band[1] - y, 0, 1);
      else gl.uniform4f(clad.u.uBand, 0, 0, 0, 0);
      gl.uniform1f(clad.u.uFoot, geo.foot - y);
      gl.uniform1f(clad.u.uPanel, plan.panelStep);
      gl.uniform3f(clad.u.uSunW, sunWall[0], sunWall[1], sunWall[2]);
      // (the marbles' texels are the page's own pixels at 2 to the CSS px: the canvas's top row in the page, in texels)
      const rowTex = bandTop * 2;
      gl.uniform2f(clad.u.uTexY, ((rowTex % CARRARA_SIZE) + CARRARA_SIZE) % CARRARA_SIZE, ((rowTex % 1024) + 1024) % 1024);
      gl.uniform1f(clad.u.uLod, Math.max(0, Math.log2(2 / px)));
      gl.uniform1f(clad.u.uGallery, 1);
      gl.uniform1f(clad.u.uHand, (geo.firstPhoto - plan.galleryTop) / PX_PER_M + 0.02);
      gl.uniformMatrix4fv(clad.u.uGalLight, false, galLight);
      gl.uniform2f(clad.u.uGalShadowPx, 1 / galSize[0], 1 / galSize[1]);
      texUnit(clad, 'uGalShadow', 0, galTex);
      texUnit(clad, 'uNoise', 2, tx.noise);
      texUnit(clad, 'uHash', 3, tx.hash);
      texUnit(clad, 'uCarrara', 4, tx.carrara);
      texUnit(clad, 'uGreen', 5, tx.serpentine);
      texUnit(clad, 'uRed', 6, tx.rosso);
      gl.bindVertexArray(quadVao);
      // The wall is drawn where it shows: not under the photographs, which hang on it and hide it (their boxes, drawn
      // in by two px so that the wall always runs in under their edges). Row by row of what the photographs leave.
      {
        const a0 = Math.max(lineT, ycWin - 1, topWin), a1 = Math.min(end() - y + 1, topWin + BH);
        const box = (x0: number, r0: number, x1: number, r1: number) => {
          const X0 = Math.round(clamp(x0 / W) * cw), X1 = Math.round(clamp(x1 / W) * cw);
          const Y0 = Math.round(clamp((r0 - topWin) / BH) * ch), Y1 = Math.round(clamp((r1 - topWin) / BH) * ch);
          if (X1 <= X0 || Y1 <= Y0) return;
          gl.scissor(X0, ch - Y1, X1 - X0, Y1 - Y0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        const hung = (geo.photos ?? []).map(([l, t, r, b]) => [l + 2, t - y + 2, r - 2, b - y - 2]).filter((p) => p[3] > a0 && p[1] < a1 && p[2] > p[0] && p[3] > p[1]);
        if (a1 > a0) {
          const cuts = [a0, a1];
          for (const p of hung) for (const v of [p[1], p[3]]) if (v > a0 && v < a1) cuts.push(v);
          cuts.sort((a, b) => a - b);
          for (let i = 0; i + 1 < cuts.length; i++) {
            const r0 = cuts[i], r1 = cuts[i + 1];
            if (r1 - r0 < 1e-3) continue;
            let x = 0;
            for (const p of hung.filter((p) => p[1] <= r0 + 1e-3 && p[3] >= r1 - 1e-3).sort((a, b) => a[0] - b[0])) {
              if (p[0] > x) box(x, r0, p[0], r1);
              x = Math.max(x, p[2]);
            }
            if (x < W) box(x, r0, W, r1);
          }
        }
      }
      gl.disable(gl.BLEND);
      finish('near');
      // the gallery itself: the room's camera (level, WALL_M off the wall, the eye at eyeRow), in the gallery's own frame
      const galFoot = ycWin + GAL.foot * PX_PER_M;
      const footRow = Math.max(galFoot, eyeRow + (galFoot - eyeRow) * K) + 2;
      if (galMesh && galVao && footRow > topWin && nearTop < topWin + BH) {
        begin('gallery');
        rows(Math.max(lineT, nearTop - 2), footRow);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const sx = (2 * FOCAL_PX) / W, sy = (2 * FOCAL_PX) / BH;
        const cy = 1 - (2 * (eyeRow - topWin)) / BH;
        const roY = (ycWin - eyeRow) / PX_PER_M;
        const nz = 0.4, fz = 8;
        const A = (fz + nz) / (fz - nz), Bq = (-2 * fz * nz) / (fz - nz);
        // rows of the matrix (x, y, z, 1 of the gallery's frame), written column-major
        const g0 = [sx, 0, 0, sx * (pier / PX_PER_M - W / (2 * PX_PER_M))];
        const g1 = [0, sy, cy, cy * WALL_M - sy * roY];
        const g2 = [0, 0, A, A * WALL_M + Bq];
        const g3 = [0, 0, 1, WALL_M];
        for (let c = 0; c < 4; c++) {
          gproj[c * 4] = g0[c];
          gproj[c * 4 + 1] = g1[c];
          gproj[c * 4 + 2] = g2[c];
          gproj[c * 4 + 3] = g3[c];
        }
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LESS);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        // (the gallery's frame is left-handed, its z into the wall: its faces come round the other way)
        gl.frontFace(gl.CW);
        gl.useProgram(gal.p);
        gl.uniformMatrix4fv(gal.u.uProj, false, gproj);
        gl.uniformMatrix4fv(gal.u.uGalLight, false, galLight);
        gl.uniform2f(gal.u.uGalShadowPx, 1 / galSize[0], 1 / galSize[1]);
        gl.uniform3f(gal.u.uSunW, sunWall[0], sunWall[1], sunWall[2]);
        gl.uniform3f(gal.u.uQuiet, quiet[0], quiet[1], quiet[2]);
        texUnit(gal, 'uGalShadow', 0, galTex);
        texUnit(gal, 'uNoise', 2, tx.noise);
        texUnit(gal, 'uHash', 3, tx.hash);
        texUnit(gal, 'uCarrara', 4, tx.carrara);
        texUnit(gal, 'uGreen', 5, tx.serpentine);
        texUnit(gal, 'uRed', 6, tx.rosso);
        gl.bindVertexArray(galVao);
        gl.drawElements(gl.TRIANGLES, galMesh.indices.length, gl.UNSIGNED_INT, 0);
        gl.frontFace(gl.CCW);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.DEPTH_TEST);
        finish('gallery');
      }
    };
    const close = () => {
      gl.disable(gl.SCISSOR_TEST);
      if (grid) {
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.useProgram(gridP.p);
        gl.bindVertexArray(quadVao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.bindVertexArray(null);
    };
    if (warm && bakeNear) {
      // (the near layer alone, for its still: the cladding, the gallery and the foot, clear wherever neither is)
      wipe();
      if (nearOn) paintNear();
      close();
      bakeNear(stage, bandTop);
      return;
    }
    if (!layered) {
      // one picture in one canvas, in painter's order
      begin('all');
      wipe();
      if (farOn) {
        rows(lineT, farFoot + 1);
        paintSky(topWin);
        paintFar(topWin);
      }
      if (nearOn) paintNear();
      close();
      finish('all');
      if (!warm && nearOut) {
        present(nearOut);
        nearBlank = false;
      }
    } else {
      if (keep) {
        if (!farKept) {
          farKept = true;
          farBox.style.visibility = 'visible';
        }
        if (skyCanvas.width !== cw || skyCanvas.height !== ch) {
          skyCanvas.width = farCanvas.width = cw;
          skyCanvas.height = farCanvas.height = ch;
          skyDue = true;
          farY = NaN;
        }
        // the sky, whole: when its cirrus has moved (or its canvas, its hills or its lens are new)
        if (skyDue || hillsHave !== hillsWant || (inBox && pinT === null && now - skyAt >= FAR_EVERY)) {
          wipe();
          rows(-m, BH - m, -m);
          paintSky(-m);
          gl.bindVertexArray(null);
          present(skyOut);
          skyDue = false;
          skyAt = now;
        }
        // the far cathedral, for this frame's eye: every frame while its stretch is in the window; before that, when
        // what was painted has gone stale
        if (farY !== farY || inBox || Math.abs(y - farY) > MARGIN * vh || Math.abs(gAt(y) - gAt(farY)) > FAR_STALE * vh) {
          wipe();
          rows(-m, farFoot + 1 + FAR_REACH * vh, -m);
          gl.disable(gl.BLEND);
          paintFar(-m);
          // (alpha 1 on every sample that has stone in it: _florence-glsl.ts COVER_FS)
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.GREATER);
          gl.depthMask(false);
          gl.colorMask(false, false, false, true);
          gl.useProgram(coverP.p);
          gl.bindVertexArray(quadVao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          gl.depthFunc(gl.LESS);
          gl.depthMask(true);
          gl.colorMask(true, true, true, true);
          gl.disable(gl.DEPTH_TEST);
          gl.bindVertexArray(null);
          present(farOut);
          farWrap.style.transform = `translate3d(0,${-gAt(y)}px,0)`;
          farY = y;
        }
      }
      // the near layer: the cladding and the gallery, clear wherever neither is
      if (mine && !rest) {
        if (nearOn) {
          wipe();
          paintNear();
          close();
          present(nearOut);
          nearBlank = false;
        } else if (!nearBlank) {
          nearOut?.transferFromImageBitmap(null);
          nearBlank = true;
        }
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    if (!warm) drawn = { s: Math.round(s), eye: farOn || keep ? +eye.toFixed(3) : null, far: layered ? keep : farOn, near: nearOn, still, layers: layered, t: +t.toFixed(2), ms: +(performance.now() - started).toFixed(2) };
  }
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  // ---- the near layer's still (site-50o): the cladding, the gallery and the foot at rest down the whole track, under
  // the near layer, so a late frame shows the same marble past its edge, never the page's flat ground. (In layers
  // only: with ?far=script the stage is the page's canvas itself.)
  const nstill = split
    ? bandStill({
        name: 'florence',
        parent: holder,
        before: () => canvas,
        span: () => (ready && W > 1 ? [geo.trackTop, end()] : null),
        scale: () => STILL_PX[Math.min(4, gov.tier)],
        tileH: () => Math.floor(0.5 * vh),
        group: 2,
        box: () => {
          const dp = devicePixelRatio || 1;
          return { left: -geo.trackLeft, width: W, docTop: Math.round(geo.trackTop * dp) / dp };
        },
        paint: (g, top, h) => {
          if (!ready || parked || h > BH) return false;
          let done = false;
          frame(performance.now(), top - (BH - h) / 2 + Math.round(MARGIN * vh), (src, bt) => {
            g.imageSmoothingEnabled = true;
            g.imageSmoothingQuality = 'high';
            g.drawImage(src, 0, (top - bt) * px, src.width, h * px, 0, 0, g.canvas.width, g.canvas.height);
            done = true;
          });
          return done ? true : 'empty';
        },
      })
    : { show() {}, dirty() {}, relayout() {}, info: () => ({ off: true }), destroy() {} };
  const render = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastY = NaN;
    frame(performance.now());
  };
  const relayout = () => {
    geo = o.layout();
    size();
    lastY = NaN;
    nstill.relayout();
    wake();
  };

  // --- the rail's inks: what stands behind the rail's column at a document row, now ------------------------------------------
  const ground = {
    id: 'florence',
    lumAt(docY: number): number | null {
      if (!vh || docY < geo.trackTop || docY > end()) return null;
      const y = window.scrollY, still = isStill();
      const row = docY - y;
      const ycWin = plan.galleryTop - y;
      // The flank, from the gallery's nearest edge down (seen from above, the walk's floor stands over its top's row on
      // the wall): under the rail's words nothing of it is painted darker than the floor, and the white is far over
      // the inks' mark, so it says the floor.
      const eyeRow = still ? ycWin + 0.35 * PX_PER_M : vh / 2;
      if (row >= Math.min(ycWin, eyeRow + ((ycWin - eyeRow) * WALL_M) / (WALL_M - GALLERY.out))) {
        // The wall's foot (the shader's own arithmetic). Down the dado the white's darkest, as the light falls; under
        // the plinth's top the green's lightest (the ground crosses the inks' mark on that line and nowhere else);
        // from where the plinth begins to go, Elsewhere's wall is whole under it and its own ground answers (it says
        // the most that wall paints, which is more than is left of the plinth by there).
        if (docY >= foot.solid) return null;
        if (docY >= foot.line) {
          const deep = Math.min(1, (docY - foot.line) / Math.max(foot.dark - foot.line, 1));
          return toneLum(FOOT.green * FOOT_LIGHT.fall * Math.pow(1 - deep, FOOT_LIGHT.deep));
        }
        if (docY > foot.dado) return toneLum(FOOT.white * (1 + (FOOT_LIGHT.fall - 1) * smooth(foot.dado, foot.line, docY)));
        return QUIET.says;
      }
      // the far view: the sky by its height; the nave where it has come up behind the rail (its roof, and under the
      // roof's edge the head of its clerestory: both in the bell tower's shadow there, the roof nearly black, the
      // wall's white the lightest thing behind the rail's light ink)
      const eye = still ? plan.eyeStill : descent(plan, y - geo.trackTop);
      const horizonWin = still ? plan.horizon + (plan.stillTop - y) : plan.horizon;
      if (geo.rail > 0) {
        // (a level line along the nave, `side` m south of its axis and z m up: its row where it crosses a column of the window)
        const rowOf = (x: number, side: number, z: number): number | null => {
          const k = (x - plan.cx) / plan.f, dy = -side - EYE[1];
          const dx = (dy * (k * fwd[1] - right[1])) / (right[0] - k * fwd[0]);
          const depth = dx * fwd[0] + dy * fwd[1];
          return depth > 4 && EYE[0] + dx < NAVE.east && EYE[0] + dx > NAVE.west ? horizonWin + ((eye - z) * plan.f) / depth : null;
        };
        // the words' column, side to side: the wall is said where it shows in any of it (it is the lighter)
        let wall = false, roof = false;
        for (const x of [28, geo.rail * 0.5, geo.rail - 28]) {
          const ridge = rowOf(x, 0, NAVE.ridge), eave = rowOf(x, NAVE.half + 0.45, NAVE.eave - 0.12);
          if (eave !== null && row > eave - 3) wall = true;
          else if (ridge !== null && row > ridge) roof = true;
        }
        const sky = skyMost((horizonWin - row) / plan.f);
        if (wall) return Math.max(sky, FAR_LUM.nave);
        if (roof) return Math.max(sky, FAR_LUM.roof);
      }
      return skyMost((horizonWin - row) / plan.f);
    },
  };
  const unregister = registerShaftGround(ground);

  const onResize = () => {
    geo = o.layout();
    size();
    lastY = NaN;
    wake();
  };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', wake);
  rm.addEventListener('change', render);
  gov.onChange(() => {
    lastY = NaN;
    wake();
  });
  size();
  wake();
  // (the shaders, the textures, the model and the shadow maps made while the page is idle, not as the track comes near)
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const early = () => {
    prepare();
    wake();
  };
  if (ric) ric(early, { timeout: 5000 });
  else setTimeout(early, 2500);

  return {
    wake,
    render,
    relayout,
    looping: () => raf !== 0,
    plan: () => plan,
    still: isStill,
    eyeAt: (y: number) => descent(plan, y - geo.trackTop),
    lumAt: (docY: number) => ground.lumAt(docY),
    state: () => ({
      ...drawn,
      ready,
      failed,
      tier: gov.tier,
      px: +px.toFixed(3),
      canvas: [stage.width, stage.height],
      megapixels: +((stage.width * stage.height) / 1e6).toFixed(2),
      layers: split ? { kept: farKept, sky: [skyCanvas.width, skyCanvas.height], far: [farCanvas.width, farCanvas.height], near: [canvas.width, canvas.height], box: [boxTop, boxEnd], drawnFor: farY, g: farKept ? +gAt(farY).toFixed(3) : null, keyframes: keyCount } : null,
      triangles: ready ? mesh.drawn / 3 : 0,
      galleryTriangles: galMesh ? galMesh.indices.length / 3 : 0,
      gpuMs: +gpuMs.toFixed(2),
      gpuMax: +gpuMax.toFixed(2),
      extra: { sky: +part.sky.toFixed(2), far: +part.far.toFixed(2), near: +part.near.toFixed(2), gallery: +part.gallery.toFixed(2), shadow: [shadowSize, domeSize, ...galSize] },
      plan: { ...plan },
      layout: { ...geo },
      sun: o.sun,
      lens: { focalPx: Math.round(plan.f), acrossDeg: +((2 * Math.atan(W / 2 / plan.f) * 180) / Math.PI).toFixed(1), bearing: +(((91.3 - (Math.atan2(fwd[1], fwd[0]) * 180) / Math.PI) + 360) % 360).toFixed(1) },
      looping: raf !== 0,
    }),
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      removeEventListener('scroll', wake);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', wake);
      rm.removeEventListener('change', render);
      unregister();
      nstill.destroy();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      holder.remove();
    },
  };
}
