// The Wyoming room's world (October 7, 2026, third thread; docs/photography-run/rooms/wyoming-decisions.md, "The
// camera" and its amendment the same day, "the camera stands on a bench"): one fixed view from the saddle, looking
// west, standing under the page from the pen strip's foot to the top of #water.
//
// - The host is the room's fixed layer host ([data-layer-sky], components/room/layers.ts). Two canvases fill it:
//   under, the sky and the Tetons (lab/_wyoming-range.ts in its ground mode, heights at their true angle), which never
//   move; over it, one WebGL2 canvas with the ground, what grows on it and the mist.
// - THE BENCH (the default). The camera stands on a low sage bench above the valley floor, looking over its brow.
//   * The near ground is the bench, drawn in PARALLEL projection: no vanishing point, one scale. It is rigid to the
//     page: in its flat part a ground point moves exactly one pixel per pixel of scroll, straight up, with the
//     photographs. In its upper part it rolls over the brow like a drum of radius ROLL_R (_world-bench-glsl.ts has
//     the curve), so a crown slows as it nears the brow, and past it its foot goes down behind and it sinks out of
//     sight. Nothing on the bench ever moves sideways. Its coordinates are page px: X across from the window's
//     middle, A = scrollY + a along the ride, a being px along the ground from the brow.
//   * The bench is a MASS OF CROWNS at their own pixels (the gate's third round, October 7; _world-bench.ts plants
//     it): every crown at 0.8 to 1.0 of its atlas pixels on a 2x screen, so a crown stands 100 to 170 px and the
//     largest clumps are 250 to 450 px wide; each nearer crown hides about the lower half of those behind; no ground
//     between them (what little shows in a chink is the brush's own shade). No drawn grass, no soil, no shadow
//     blobs, no dust: nothing on the bench but his photographs' crowns. Depth between the rows is light: each crown
//     is darker where it goes down behind the next tops, and the last rows before the brow take a little of the air.
//   * The brow line (where the ground turns over) lies a crown's rise BELOW where the brow is seen: what is seen as
//     the brow is the tops of the crowns standing on it, real fronds against the valley. BROW_TOP is where that
//     silhouette sits in the window.
//   * Beyond the brow everything is far and holds still: the valley's flat in true perspective (eye EYE_FAR_M up),
//     from the brow up to the horizon, running to the feet of the range's tree line; the range; the sky. The valley
//     never moves with the scroll, so it is drawn ONCE into a kept picture, unlit; each frame that picture is put back
//     in the hour's light, behind the air of its distance. It has no wind. What is seen of it is crowns from the atlas
//     at every distance, each whole and the size a bush has on screen there (about 20 px wide at the brow, two or
//     three under the trees), losing their contrast with distance and thinning with the flat at its far edge into the
//     range's own floor: fine at the screen's pixels, then smooth air, never a soft ground with half-gone crowns on
//     it (the gate's fourth round: "a blurred band"). The crowns nearer than FAR_BENCH_M are kept as planted; those
//     beyond it (planted thinner the further off: there are several rows of them to a pixel) are drawn far to near
//     into the valley's kept ground in the browser's idle time, a band at a go, and let go.
//   * Drawn in this order: the valley's picture; the shade under the bench, opaque up to the brow line; the crowns,
//     far to near in the order they were planted (those beyond the brow cut at the brow line); the mist.
// - ?ride=plane is the skeleton of the morning of October 7, kept for comparison: ONE perspective plane from the
//   window's foot to the range, rigid to the page at the foot (eye EYE_M, the horizon HORIZON down the window). A
//   ground point Z m ahead and X m right is at x = W/2 + f X / Z, y = horizonY + f EYE_M / Z; k = zFoot / (H -
//   horizonY) metres of ground pass per pixel of scroll; G = k (scrollY + H) + zFoot - Z. Its ground streams toward
//   the vanishing point, which is why it was set aside (see the decisions). It keeps its own small bushes and earth.
// - The sprites: /photos/_lab/wyoming/sage-atlas.webp and .json, cut from Jack's photographs; never flipped, never
//   stretched (one scale per plant), read as the atlas comes (no sprite is named here).
// - The wind (the hour's modelled wind, ERA5 at the gate, for the photograph the rail names), brought down to brush
//   height: gust fronts in trains and lulls crossing the bench at that speed. Each crown bends in them from its foot
//   (a curve: the upper third moving most, about 5% of its rise at most); its frond tips tremble only in a gust.
// - The pointer: moved over the bench (never over a photograph, the rail's words, a link, a control or a pen strip)
//   it sends a small gust out from that point: crowns within about 250 px bend away and spring back in about 1.2 s,
//   by the pointer's speed; nothing when it rests. It bends crowns and does nothing else to the picture.
// - The hour: the photograph the rail's caption names, once it has been named SETTLE_MS (as the rail's sun path);
//   the range crosses to it in about a second and the ground's light with it.
// - The rail's words (windows of 960 px and more). Where they lie on the range, its trees or the valley, that ground
//   goes a little into its own air under them, only as far as their ink needs for 4.5:1 and only under the words
//   (no box, no panel: a feathered, level thickening of the air; the sky is never touched, and ground that already
//   reads is left exactly as it is). The words are read from the rail as it is laid out (each run of lines with the
//   ink it wears), again whenever the rail changes; the range draws its part (range.setCalm, the fine path's haze),
//   the valley's is in BLIT_FS. The bench's crowns are not touched: words that reach down onto them (a short
//   window with the rail's disclosure open) stay as they are.
// - The mist is the "covered" join (wyoming-decisions.md, the joins): the page's own pale ground lying over the
//   world, a function of the PAGE position of each pixel: whole down to the pen strip's foot, thinning over MIST_TOP
//   of a window below it; whole again at #water's top (TEMPORARY, until the river is built).
// - Windows under 960 px are one column, and each photograph's caption lies on the ground under it. There the world
//   is seen only in the opening: the mist thins under the pen strip and is whole again at #ride's top (over shorter
//   lengths, shares of the opening's own stretch of the page, so that the range, the valley and the bench's brow
//   stand clear together in it); from there down nothing of the world is drawn and the captions lie on the page's
//   own pale ground.
// - Reduced motion, windows under 960 px, the governor's last tier: one still frame per scroll position, no wind, no
//   gust. Nothing is drawn while the world is off screen (both canvases are taken out of the page's rendering, which
//   also rests the range). Backing store at most min(devicePixelRatio, 2), three quarters of it on tier 2, half on 3.
// Debug: ?world=off; ?ride=plane; ?brow=<0.6..0.9> (the brow LINE); ?roll=<px>; ?gust=off; ?wt=<seconds> pins the
// world's clock; ?wind=<from>,<kph>; ?hz=<0.5..0.7>; ?yaw=<deg>; ?anchor=<m> (ANCHOR_M, the plane); ?plane=off |
// ?brush=off | ?mist=off | ?bench=off leave a part out; window.__world.stats(); __world.puff(x, y, strength) sends the
// pointer's gust from a window point. For checks: ?rows=<0.3..0.7> plants the bench's rows that share of a crown's
// depth apart (its own: about 0.43); ?cut=off draws every crown whole; ?mark=1 draws the bench's crowns in one flat colour and the shade
// under them in another (to measure the ground they hide); __world.plants() says where each crown in the window stands.
import { governor } from '../../../components/room/governor';
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { createRange, localMs, PEAKS, type Range } from '../../lab/_wyoming-range';
import { sunAt } from '../../lab/_wyoming-range-sun';
import { BAND, BFLOATS, chainStart, crownOf, CSS_PER_TEXEL, cutBelow, K0, plantNext, PROFILE_W, profilesOf, SCALE, shadePatch, type Band, type Chain, type Crown, type CrownSet } from './_world-bench';
import { BENCH_GROUND_FS, BENCH_PLANT_FS, BENCH_PLANT_VS, PUFFS } from './_world-bench-glsl';
import { BLIT_FS, BUSH_FS, BUSH_VS, FARFLAT_FS, GROUND_FS, MIST_FS, QUAD_VS, SHADOW_FS, SHADOW_VS, WORDS } from './_world-glsl';
import { shapeOf, weightOf } from './_world-plants';

export interface WorldHour {
  /** the hour's local time, "2025-08-09T14" */
  hour: string;
  /** the direction the wind blows from, degrees */
  from: number;
  kph: number;
  low: number;
  mid: number;
  high: number;
}

// ---- the camera -----------------------------------------------------------------------------------------------------
/** the horizon, as a share of the window's height from its top: the bench; the plane (?ride=plane) */
const HORIZON_BENCH = 0.58;
const HORIZON = 0.62;
/** the view's middle bearing and width, degrees */
const YAW = 268.5;
const HFOV = 46;
/** the eye above the ground: a rider's, 8 ft (the plane); above the valley's flat from the bench */
const EYE_M = 2.44;
const EYE_FAR_M = 7;
/** (the plane) what moves exactly with the page at the window's foot: things this high above the ground */
const ANCHOR_M = 0;
/** the ranch gate (lab/_wyoming-range.json, viewpoint) */
const LAT = 43.78757;
const LON = -110.54034;
// ---- the bench ------------------------------------------------------------------------------------------------------
/** where the brow is SEEN (the tops of the crowns standing on it), as a share of the window's height from its top;
 *  the brow LINE, where the ground turns over, lies a crown's rise below it */
const BROW_TOP = 0.71;
/** the radius of the roll over the brow, CSS px (never more than ROLL_SHARE of the ground below the brow line) */
const ROLL_R = 150;
const ROLL_SHARE = 0.65;
/** along the ride a metre of ground is this much of a metre across, on screen (a long lens from about 30 degrees
 *  above): only the wind's fronts are measured in metres on the bench */
const DEPTH = 0.5;
/** bands of crowns kept on the graphics card at once */
const BENCH_POOL = 12;
/** the pointer's gust: none under MIN px/s, full at FULL; one at most every GAP s and STEP px */
const PUFF_MIN = 70;
const PUFF_FULL = 1100;
const PUFF_GAP = 0.085;
const PUFF_STEP = 9;
/** the crown under the pointer stands on ground about this far below it, CSS px */
const PUFF_FOOT = 80;
/** what the pointer never stirs the ground through */
const NOT_GROUND = 'figure, .photo, a, button, summary, details, input, select, textarea, label, svg, canvas, video, dialog, h1, h2, h3, h4, p, li, ol, ul, nav, [data-slot]:not([data-slot="open"]), [data-instrument], .rail__inner > *';
// ---- the range ------------------------------------------------------------------------------------------------------
const AIR = { density: 0.6, grey: 0.2, ambient: 0.7, sun: 1.15 };
const DRIFT = 40;
// ---- the mist -------------------------------------------------------------------------------------------------------
/** the upper mist thins over this share of the window's height, from the pen strip's foot */
const MIST_TOP = 0.6;
/** TEMPORARY (until the river is built): the mist gathers again over this share of a window above #water's top */
const MIST_FOOT = 0.7;
/** windows under 960 px: the mist thins, and gathers again above #ride, over these shares of the opening's stretch of
 *  the page (the pen strip's foot to #ride's top) */
const MIST_TOP_NARROW = 0.3;
const MIST_FOOT_NARROW = 0.22;
/** the billows' drift across the page in a 10 km/h cross wind, px a second */
const MIST_DRIFT = 7;
/** how far beyond the mist the canvases are kept ready (shares of a window): the range is shown, and so draws,
 *  this much before any of the world can be seen through the mist (its first rows are under whole mist anyway) */
const PRE = 0.25;
// ---- the ground -----------------------------------------------------------------------------------------------------
/** (the plane) bare earth gives way to the merged flat between these depths, m */
const FLAT_FROM_M = 25;
const FLAT_TO_M = 95;
/** the air's length: ground this far off is 63% air, m */
const HAZE_M = 9000;
/** (the valley beyond the bench) the air between the brow and it: a veil from the brow on, the air's length (m), and
 *  the most air there is (at the trees' feet, where it meets the range's own floor) */
const VALLEY_VEIL = 0.2;
const VALLEY_AIR_M = 9000;
const VALLEY_AIR_MOST = 0.25;
/** the valley's far colour before its light and air: the range's own floor (lab/_wyoming-range.ts: display rgb 128,
 *  132, 104, which it lights and hazes itself), by this much, so that at the trees' feet the valley IS that floor's
 *  colour (measured against the range at 3:52 pm on 11 August: 117, 124, 108) */
const RANGE_FLOOR = [128, 132, 104];
const FLOOR_LIGHT = 0.76;
/** the valley's far edge, degrees under the horizon (the bench): below the feet of the range's trees, which stand on
 *  its floor down to about 0.42 */
const EDGE_BENCH_DEG: [number, number] = [0.44, 0.52];
/** the plane's far edge wanders between these, degrees under the horizon on the range's own scale: in front of the
 *  feet of the range's tree line (which it draws down to about 0.6 degrees under, in pulled columns) */
const EDGE_DEG: [number, number] = [0.2, 0.36];
/** stand-ins measured from his frames, used where the atlas names no earth */
const EARTH = { bare: [[196, 180, 150], [176, 160, 132], [208, 196, 170]], dryGrass: [[190, 176, 120]], farFlat: [[128, 132, 104]], shadow: [[92, 84, 74]] };
// ---- the brush ------------------------------------------------------------------------------------------------------
const ASSETS = '/photos/_lab/wyoming/';
/** bushes are planted out to FAR_M and go into the merged flat from FADE_M: the plane; the flat beyond the bench */
const FAR_M = 150;
const FADE_M = 88;
const FAR_BENCH_M = 230;
const FADE_BENCH_M = 100;
/** (the valley beyond the bench) its crowns are planted out to here, m: past its far edge under the trees. Those
 *  nearer than FAR_BENCH_M are kept on the graphics card, every cell of them; beyond it a cell is planted with the
 *  chance (FAR_BENCH_M / Z)^VALLEY_THIN (as many rows of crowns to a pixel as at FAR_BENCH_M with 2, fewer with more:
 *  a row there is a fraction of a pixel deep, and what a crown shows of itself is what the next rows leave of it) */
const VALLEY_FAR_M = 940;
const VALLEY_THIN = 2.3;
/** the valley's crowns give up VALLEY_TINT of their own contrast to the flat's colour, between these distances, m */
const VALLEY_FADE: [number, number] = [120, 560];
const VALLEY_TINT = 0.75;
/** the atlas is read this many sizes finer than the screen asks in the valley's kept picture (it never moves, so
 *  nothing can shimmer): small crowns keep their fronds' edges */
const VALLEY_BIAS = -0.8;
/** (a window that opens part way down the page) the far field is drawn this many ms a frame until it is whole */
const VALLEY_FRAME_MS = 4;
/** (the flat beyond the bench) brush is planted from where its feet stand this far under the brow line, CSS px */
const FAR_UNDER = 26;
/** (the plane) nothing nearer than this share of the foot's distance is drawn */
const NEAR = 0.42;
/** the share of the ground the sage's crowns cover, all told (his flat: 35 to 45%) */
const COVER = 0.4;
/** the planting cell, m: sized from the atlas's own plants so that COVER comes out; never outside these */
const CELL_RANGE: [number, number] = [0.42, 0.95];
/** about how deep one band of ground is, m (a band is planted and drawn as one piece) */
const BAND_M = 4.6;
/** a cell holds a sage with this chance where the brush is thinnest and thickest (and about SAGE_MEAN over all) */
const SAGE_P: [number, number] = [0.05, 0.97];
const SAGE_MEAN = 0.5;
/** each plant's own size, as a share of its sprite's */
const SIZE: [number, number] = [0.8, 1.25];
/** the share of the 10 m wind at the brush */
const CANOPY = 0.55;
const POOL = 56;
const FLOATS = 16;
/** how long the caption must name a photograph before the world goes to its hour (as the rail's sun path), ms */
const SETTLE_MS = 450;
const EASE_MS = 1100;
// ---- the rail's words on the world ----------------------------------------------------------------------------------
/** the contrast their ink is given on the ground under them, and a little over (the screen's 8 bits, the dither) */
const WORDS_CONTRAST = 4.5;
const WORDS_OVER = 1.03;
/** how far outside the words the air eases away, CSS px; how many times further sideways; how broken the edge is on the range */
const WORDS_FEATHER = 64;
const WORDS_SPREAD = 3.6;
const WORDS_RAGGED = 0.5;
/** runs of lines nearer than this, wearing inks that need about the same, are one rectangle, CSS px */
const WORDS_JOIN = 20;
/** a rectangle of words comes and goes over this long, ms (on its own clock: the rail's disclosure opening) */
const WORDS_MS = 320;

const RAD = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the hash the shaders use (_world-glsl.ts NOISE), so the ground knows where the brush stands thick
function hashu(x: number, y: number): number {
  const px = Math.imul(x, 0x9e3779b1) >>> 0;
  const py = Math.imul(y, 0x85ebca77) >>> 0;
  let h = (px ^ ((py + 0x165667b1 + ((px << 6) >>> 0) + (px >>> 2)) >>> 0)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}
const hash21 = (x: number, y: number) => (hashu(x, y) >>> 8) / 16777216;
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash21(ix, iy);
  const b = hash21(ix + 1, iy);
  const c = hash21(ix, iy + 1);
  const d = hash21(ix + 1, iy + 1);
  return a + (b - a) * fx + (c + (d - c) * fx - (a + (b - a) * fx)) * fy;
}
/** how thick the brush stands at a ground point, 0..1: clumps and openings at 4 to 20 m */
function density(wx: number, wg: number): number {
  // (its axes turned off the view's, as the shader's `turn`)
  const x = 0.8 * wx + 0.6 * wg;
  const g = -0.6 * wx + 0.8 * wg;
  return clamp(0.5 * vnoise(x / 9 + 13.7, g / 9 + 4.1) + 0.28 * vnoise(x / 3.7 + 2.3, g / 3.7 + 31.9) + 0.34 * vnoise(x / 21 + 71.3, g / 21 + 9.4) - 0.06, 0, 1);
}
interface Sprite {
  id: string;
  uv: [number, number, number, number];
  foot: [number, number];
  w: number;
  h: number;
  /** its mean colour, and its crown's (the upper part, which is what shows of it from far off) */
  tone: [number, number, number];
  crown: [number, number, number];
  /** how often it is planted against an ordinary sage */
  weight: number;
  /** a rabbitbrush in yellow flower (by its own colour): conspicuous */
  yellow: boolean;
}
/** sprites with the running sum of their weights, to choose one by */
interface Table {
  list: Sprite[];
  sum: number[];
}
interface AtlasDoc {
  standin?: boolean;
  atlas: string;
  size: [number, number];
  sprites: { id: string; kind: string; rect: [number, number, number, number]; base: [number, number]; heightFt: number; widthFt: number; tone?: [number, number, number]; footHidden?: boolean }[];
  earth?: Partial<Record<'bare' | 'dryGrass' | 'farFlat' | 'shadow', number[][]>>;
}
interface Light {
  light: [number, number, number];
  air: [number, number, number];
  /** the way shadows fall on the ground (X, G), their reach in plant radii, their strength; the sun across the view */
  sh: [number, number, number, number];
  sunX: number;
  /** (the bench) a shadow's length per unit of height; how low the sun is, 0 high to 1 on the horizon */
  len: number;
  late: number;
}
interface Wind {
  x: number;
  g: number;
  speed: number;
  strength: number;
}

/** The hour's light on the ground: its brightness and warmth by the sun's height; where the shadows fall. */
function lightAt(ms: number, yaw: number): Light {
  const s = sunAt(ms, LAT, LON);
  const alt = s.app;
  const day = smooth((alt + 5) / 13);
  const high = smooth(alt / 26);
  const sunI = day * (0.6 + 0.4 * smooth(alt / 42));
  const sunC = [1, 0.74 + 0.245 * high, 0.5 + 0.46 * high];
  const amb = [0.07 + 0.2 * day, 0.085 + 0.22 * day, 0.13 + 0.24 * day];
  const lin = sunC.map((c, i) => (amb[i] + c * sunI * 0.76) / [1.03, 1.05, 1.1][i]);
  const light = lin.map((v) => Math.pow(clamp(v, 0, 1.3), 1 / 2.2)) as [number, number, number];
  const airDay = [0.7, 0.755, 0.8];
  const airLow = [0.8, 0.66, 0.56];
  const air = airDay.map((c, i) => (c + (airLow[i] - c) * (1 - high) * 0.7) * (0.16 + 0.84 * day)) as [number, number, number];
  // a shadow falls away from the sun: bearing az + 180, resolved across the view (X) and along the ride (G, toward us)
  const rel = (s.az + 180 - yaw) * RAD;
  const reach = clamp(0.55 / Math.tan(Math.max(alt, 4) * RAD), 0.15, 1.8);
  const len = clamp(1 / Math.tan(Math.max(alt, 6) * RAD), 0.2, 2.6);
  return { light, air, sh: [Math.sin(rel), -Math.cos(rel), reach, 0.62 * day], sunX: Math.sin((s.az - yaw) * RAD), len, late: 1 - high };
}

function tableOf(list: Sprite[]): Table {
  let run = 0;
  return { list, sum: list.map((s) => (run += s.weight)) };
}
/** one of a table's sprites, by weight, for u in 0..1 */
function pick(t: Table, u: number): Sprite {
  const x = u * t.sum[t.sum.length - 1];
  for (let i = 0; i < t.sum.length; i++) if (x < t.sum[i]) return t.list[i];
  return t.list[t.list.length - 1];
}

export function mountWorld(o: { hours: Record<string, WorldHour>; times: Record<string, number> }): void {
  const qs = new URLSearchParams(location.search);
  if (qs.get('world') === 'off') return;
  const bench = qs.get('ride') !== 'plane';
  const horizon = clamp(Number(qs.get('hz')) || (bench ? HORIZON_BENCH : HORIZON), 0.5, 0.7);
  const browLine = qs.has('brow') ? clamp(Number(qs.get('brow')) || 0, horizon + 0.04, 0.92) : NaN;
  const rollMax = clamp(Number(qs.get('roll')) || ROLL_R, 30, 400);
  const eye = bench ? EYE_FAR_M : EYE_M;
  const farM = bench ? FAR_BENCH_M : FAR_M;
  const fadeM = bench ? FADE_BENCH_M : FADE_M;
  const yaw = Number(qs.get('yaw')) || YAW;
  const anchor = qs.has('anchor') ? clamp(Number(qs.get('anchor')) || 0, 0, 1.5) : ANCHOR_M;
  const pinClock = qs.has('wt') ? Number(qs.get('wt')) || 0 : NaN;
  const pinWind = (qs.get('wind') ?? '').match(/^(-?[\d.]+),([\d.]+)$/);
  const pinT = qs.get('t') ? localMs(qs.get('t')!) : NaN;
  // (?mark=1 draws the bench's crowns in one flat colour, to measure how much of the ground they hide)
  const mark = qs.get('mark') === '1';
  // (?cut=off draws every crown whole, hidden parts and all: to check that the cut changes nothing in the picture)
  const noCut = qs.get('cut') === 'off';
  // (?rows=<0.3..0.7>: how far apart the bench's rows stand, as a share of a crown's depth: 0.43 is the planting's own)
  const rowsApart = qs.has('rows') ? clamp(Number(qs.get('rows')) || 0, 0.2, 0.85) : 0;
  const off = { plane: qs.get('plane') === 'off', brush: qs.get('brush') === 'off', mist: qs.get('mist') === 'off', bench: qs.get('bench') === 'off', gust: qs.get('gust') === 'off' };
  const gov = governor();
  const tanHalf = Math.tan((HFOV / 2) * RAD);
  // the planting grid (set from the atlas's plants, layoutPlanting): the cell, the rows of cells in a band, the band's
  // depth, the cells either side of the view's axis (the view's half width at farM and a bush's width)
  let cellM = 0.9;
  let rows = 5;
  let chunkM = cellM * rows;
  let xHalf = 1;
  let maxInst = 1;
  // the bench: its crowns (_world-bench.ts), the chain they are planted by and every band planted so far
  let crownSet: CrownSet = { crowns: [], accents: [], atlasCount: 0 };
  let chain: Chain | null = null;
  const benchBands = new Map<number, Band>();
  // the crowns' rise (CSS px): what the brow's silhouette stands above the brow line by; the tallest; a sprite's height
  let riseTop = 120;
  let riseMost = 160;
  let tallest = 320;
  // metres to a CSS px of the bench across, at the crowns' own scale (the wind's fronts are measured in metres)
  let mPerPx = 1 / 330;

  let room: HTMLElement;
  let host: HTMLElement;
  let rangeCanvas: HTMLCanvasElement;
  let canvas: HTMLCanvasElement;
  let range: Range | null = null;
  let rangeReady = false;
  let gl: WebGL2RenderingContext | null = null;

  // ---- the layout: the window, the camera in it, the page positions the mist hangs from
  let W = 1;
  let H = 1;
  let f = 1;
  let hy = 1;
  let zFoot = 1;
  let k = 1;
  // the bench: the brow line, the roll's radius and quarter arc (CSS px), px to the metre along the ride
  let browY = 1;
  let rollR = ROLL_R;
  let quarter = (ROLL_R * Math.PI) / 2;
  let mistTop = 1e9;
  // (where the lower mist is whole again: #water's top; in a window under 960 px, #ride's)
  let waterTop = 2e9;
  // the lengths the mist thins and gathers over, page px
  let mistLen = 1;
  let footLen = 1;
  let railRight = 0;
  let shown: boolean | null = null;
  let wasInWorld = false;
  let flagged = '';
  let dirty = true;

  // ---- the world's own clock, the hour's light and wind
  let clock = Number.isFinite(pinClock) ? pinClock : 0;
  let lastNow = 0;
  let lastDrawn = 0;
  const firstRide = (): number => {
    const id = document.querySelector<HTMLElement>('#ride figure[data-photo]')?.dataset.photo ?? '';
    return o.times[id] ?? Object.values(o.times)[0];
  };
  const windOf = (h: WorldHour | undefined): Wind => {
    const from = pinWind ? Number(pinWind[1]) : (h?.from ?? 300);
    const kph = pinWind ? Number(pinWind[2]) : (h?.kph ?? 8);
    const rel = (from + 180 - yaw) * RAD;
    const mps = kph / 3.6;
    return { x: Math.sin(rel), g: -Math.cos(rel), speed: Math.max(0.6, mps * CANOPY), strength: Math.min(1, 0.3 + mps / 4.5) };
  };
  let instant = NaN;
  let light: Light = lightAt(Date.UTC(2025, 7, 9, 15, 50), yaw);
  let lightFrom = light;
  let lightTo = light;
  let wind: Wind = windOf(undefined);
  let windFrom = wind;
  let windTo = wind;
  let easeStart = 0;
  let easing = false;

  // ---- the atlas
  const kinds: Record<'sage' | 'rabbitbrush' | 'grass' | 'forb', Sprite[]> = { sage: [], rabbitbrush: [], grass: [], forb: [] };
  let tables: Record<'sage' | 'rabbitbrush' | 'grass' | 'forb', Table> = { sage: tableOf([]), rabbitbrush: tableOf([]), grass: tableOf([]), forb: tableOf([]) };
  let atlasTex: WebGLTexture | null = null;
  let profileTex: WebGLTexture | null = null;
  // the shade's material: a piece of the atlas (its rectangle in the texture) and its size on screen, CSS px
  const shadeUV = new Float32Array(4);
  let shadeW = 0;
  let shadeH = 0;
  let atlasName = 'none';
  let earth = EARTH as Required<NonNullable<AtlasDoc['earth']>>;
  let generation = 0;

  // ---- the programs
  type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
  let ground: Prog;
  let shadow: Prog;
  let bush: Prog;
  let mist: Prog;
  let farflat: Prog;
  let blit: Prog;
  let bGround: Prog;
  let bPlant: Prog;
  let quadVao: WebGLVertexArrayObject;
  let corner: WebGLBuffer;
  interface Chunk {
    key: number;
    gen: number;
    n: number;
    vao: WebGLVertexArrayObject;
    vbo: WebGLBuffer;
  }
  const chunks: Chunk[] = [];
  const bchunks: Chunk[] = [];
  let scratch = new Float32Array(0);
  let sorted = new Float32Array(0);
  let order = new Uint32Array(0);
  const drawList: Chunk[] = [];
  const bDrawList: Chunk[] = [];
  let stat = { instances: 0, inView: 0, chunks: 0, generated: 0, cover: 0, plantMs: 0, gpuMs: -1, frames: 0, pr: 1, bench: 0, benchChunks: 0, benchPlantMs: 0, benchPlantedInFrame: 0, farBakes: 0, farCrowns: 0 };
  let coverSum = 0;
  let timerExt: { TIME_ELAPSED_EXT: number } | null = null;
  let query: WebGLQuery | null = null;
  let queryBusy = false;
  // the flat beyond the bench as last drawn (its ground and the shadows on it: neither moves), and what it was drawn for
  let farFbo: WebGLFramebuffer | null = null;
  let farTex: WebGLTexture | null = null;
  let farW = 0;
  let farH = 0;
  // the valley's ground with its far crowns (beyond FAR_BENCH_M) on it: drawn far to near, a band at a go, each band
  // planted into the one buffer `farChunk`, drawn and forgotten; what it was drawn for, the next band to draw and the
  // one to stop at (the first of the kept bands)
  let baseFbo: WebGLFramebuffer | null = null;
  let baseTex: WebGLTexture | null = null;
  let baseW = 0;
  let baseH = 0;
  let baseFor = [0, 0, 0, 0, -1, -1];
  let baseNext = 0;
  let baseEnd = 0;
  const farChunks: Chunk[] = [];
  // the pointer's gusts: where on the ground (X, G; m), when (s on the pointer's clock), how strong
  const puffs = new Float32Array(PUFFS * 4);
  let puffNext = 0;
  let puffLast = -1e9;
  const puffClock = () => performance.now() / 1000;

  const still = (reduced: boolean) => reduced || W < 960 || gov.tier >= 4;

  function program(vs: string, fs: string, names: string[]): Prog {
    const g = gl!;
    const sh = (type: number, src: string) => {
      const s = g.createShader(type)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) console.error('world: shader', g.getShaderInfoLog(s));
      return s;
    };
    const p = g.createProgram()!;
    g.attachShader(p, sh(g.VERTEX_SHADER, vs));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, fs));
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) console.error('world: link', g.getProgramInfoLog(p));
    const u: Prog['u'] = {};
    for (const n of names) u[n] = g.getUniformLocation(p, n);
    return { p, u };
  }

  function pool(list: Chunk[], n: number, floats: number): void {
    const g = gl!;
    for (let i = 0; i < n; i++) {
      const vao = g.createVertexArray()!;
      const vbo = g.createBuffer()!;
      g.bindVertexArray(vao);
      g.bindBuffer(g.ARRAY_BUFFER, corner);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      g.bindBuffer(g.ARRAY_BUFFER, vbo);
      for (let a = 0; a < floats / 4; a++) {
        g.enableVertexAttribArray(1 + a);
        g.vertexAttribPointer(1 + a, 4, g.FLOAT, false, floats * 4, a * 16);
        g.vertexAttribDivisor(1 + a, 1);
      }
      list.push({ key: NaN, gen: -1, n: 0, vao, vbo });
    }
  }

  function initGl(): boolean {
    const g = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
    if (!g) return false;
    gl = g;
    const cam = ['uRes', 'uScale', 'uCam', 'uLight', 'uAir', 'uFar'];
    const inst = [...cam, 'uZ0', 'uG0', 'uNear'];
    ground = program(QUAD_VS, GROUND_FS, [...cam, 'uFlat', 'uFlatFar', 'uOff', 'uEarth', 'uGrass', 'uEdge', 'uSunX']);
    shadow = program(SHADOW_VS, SHADOW_FS, [...inst, 'uSun', 'uShade']);
    bush = program(BUSH_VS, BUSH_FS, [...inst, 'uFlat', 'uWind', 'uT', 'uFade', 'uTint', 'uAtlas', 'uValley', 'uFlatFar', 'uBias']);
    mist = program(QUAD_VS, MIST_FS, ['uRes', 'uScale', 'uScroll', 'uMist', 'uPale', 'uDrift', 'uT']);
    corner = g.createBuffer()!;
    g.bindBuffer(g.ARRAY_BUFFER, corner);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
    quadVao = g.createVertexArray()!;
    g.bindVertexArray(quadVao);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    pool(chunks, POOL, FLOATS);
    if (bench) {
      const b = ['uRes', 'uScale', 'uBench'];
      farflat = program(QUAD_VS, FARFLAT_FS, [...cam, 'uFlat', 'uFlatFar', 'uEdge']);
      blit = program(QUAD_VS, BLIT_FS, ['uTex', 'uOrigin', 'uRes', 'uScale', 'uCam', 'uLight', 'uAir', 'uHaze', 'uWordsN', 'uWords', 'uWordsB', 'uWordsBox']);
      farFbo = g.createFramebuffer();
      farTex = g.createTexture();
      baseFbo = g.createFramebuffer();
      baseTex = g.createTexture();
      pool(farChunks, 1, FLOATS);
      bGround = program(QUAD_VS, BENCH_GROUND_FS, [...b, 'uScroll', 'uShadeCol', 'uMark']);
      bPlant = program(BENCH_PLANT_VS, BENCH_PLANT_FS, [...b, 'uWind', 'uGround', 'uT', 'uNow', 'uPuff', 'uA0', 'uBandA', 'uAtlas', 'uProfile', 'uShadeCol', 'uShadeUV', 'uShadePx', 'uLight', 'uAir', 'uHour']);
      pool(bchunks, BENCH_POOL, BFLOATS);
    }
    g.bindVertexArray(null);
    timerExt = g.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number } | null;
    if (timerExt) query = g.createQuery();
    return true;
  }

  /** Size the planting grid for the atlas's plants, and the bands' buffers for it. */
  function layoutPlanting(): void {
    // a sage's crown covers a disc 0.4 of its sprite's width in radius; sizes run SIZE[0]..SIZE[1], evenly
    const size2 = (SIZE[0] * SIZE[0] + SIZE[0] * SIZE[1] + SIZE[1] * SIZE[1]) / 3;
    // (the plane takes its sprites evenly; the bench and the flat beyond it by weight)
    const wsum = kinds.sage.reduce((a, sp) => a + (bench ? sp.weight : 1), 0) || 1;
    const disc = (kinds.sage.reduce((a, sp) => a + (bench ? sp.weight : 1) * Math.PI * (0.4 * sp.w) ** 2, 0) / wsum) * size2;
    cellM = clamp(Math.sqrt((disc * SAGE_MEAN) / COVER), CELL_RANGE[0], CELL_RANGE[1]);
    rows = Math.max(2, Math.round(BAND_M / cellM));
    chunkM = cellM * rows;
    xHalf = Math.ceil((tanHalf * farM + 2) / cellM);
    maxInst = Math.min(16383, Math.ceil(2 * xHalf * rows * 1.25));
    scratch = new Float32Array(maxInst * FLOATS);
    sorted = new Float32Array(maxInst * FLOATS);
    order = new Uint32Array(maxInst);
    const g = gl!;
    for (const c of [...chunks, ...farChunks]) {
      g.bindBuffer(g.ARRAY_BUFFER, c.vbo);
      g.bufferData(g.ARRAY_BUFFER, scratch.byteLength, g.DYNAMIC_DRAW);
      c.key = NaN;
      c.gen = -1;
      c.n = 0;
    }
    coverSum = 0;
    stat.generated = 0;
  }

  // ---- the atlas: the sprites by kind, the earth's colours, the texture (premultiplied, with mipmaps); on the bench
  // each sprite big enough to stand there at its own pixels is measured as a crown (_world-bench.ts)
  async function loadAtlas(): Promise<void> {
    const res = await fetch(`${ASSETS}sage-atlas.json`);
    if (!res.ok) throw new Error(`sage-atlas.json ${res.status}`);
    const doc = (await res.json()) as AtlasDoc;
    const img = new Image();
    img.decoding = 'async';
    img.src = ASSETS + doc.atlas;
    await img.decode();
    const bmp = await createImageBitmap(img, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
    const g = gl!;
    const [aw, ah] = [bmp.width, bmp.height];
    // each sprite's mean colour as it will be drawn (by its own cover), read once from a small copy of the image
    const small = Math.min(1, 2048 / Math.max(aw, ah));
    const copy = document.createElement('canvas');
    copy.width = Math.max(1, Math.round(aw * small));
    copy.height = Math.max(1, Math.round(ah * small));
    const c2 = copy.getContext('2d', { willReadFrequently: true });
    c2?.drawImage(img, 0, 0, copy.width, copy.height);
    const px = c2?.getImageData(0, 0, copy.width, copy.height).data;
    const meanOf = (x: number, y: number, w: number, h: number): [number, number, number] | null => {
      if (!px) return null;
      let r = 0;
      let gg = 0;
      let b = 0;
      let a = 0;
      const x1 = Math.min(copy.width, Math.ceil((x + w) * small));
      const y1 = Math.min(copy.height, Math.ceil((y + h) * small));
      for (let yy = Math.max(0, Math.floor(y * small)); yy < y1; yy++) {
        for (let xx = Math.max(0, Math.floor(x * small)); xx < x1; xx++) {
          const i = (yy * copy.width + xx) * 4;
          const al = px[i + 3];
          r += px[i] * al;
          gg += px[i + 1] * al;
          b += px[i + 2] * al;
          a += al;
        }
      }
      return a > 0 ? [r / a / 255, gg / a / 255, b / a / 255] : null;
    };
    if (doc.size && (doc.size[0] !== aw || doc.size[1] !== ah)) console.warn(`world: sage-atlas.json says ${doc.size.join('x')}, the image is ${aw}x${ah}`);
    earth = { ...EARTH, ...(doc.earth ?? {}) } as typeof earth;
    const tw = aw;
    const th = ah;
    const tex = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, tex);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmp);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    bmp.close();
    for (const list of Object.values(kinds)) list.length = 0;
    const crowns: Crown[] = [];
    const accents: Crown[] = [];
    for (const s of doc.sprites) {
      const [x, y, w, h] = s.rect;
      // the foot: atlas px, or px within the rectangle (told apart by where the foot's y can be)
      let [bx, by] = s.base;
      if (!(Math.abs(by - (y + h)) <= 0.35 * h && bx >= x && bx <= x + w)) {
        bx += x;
        by += y;
      }
      const list = kinds[s.kind as keyof typeof kinds] ?? kinds.sage;
      const tone = meanOf(x, y, w, h) ?? ((s.tone ?? [128, 132, 104]).map((v) => v / 255) as [number, number, number]);
      const shape = shapeOf(px, copy.width, copy.height, small, s.rect, [bx, by]);
      const sp: Sprite = {
        id: s.id,
        uv: [(x + 0.5) / tw, (y + 0.5) / th, (x + w - 0.5) / tw, (y + h - 0.5) / th],
        foot: [clamp((bx - x) / w, 0, 1), clamp((by - y) / h, 0.05, 1)],
        w: s.widthFt * 0.3048,
        h: s.heightFt * 0.3048,
        tone,
        crown: meanOf(x, y, w, (by - y) * 0.45) ?? tone,
        weight: weightOf(shape, s.widthFt, s.heightFt, !!s.footHidden),
        yellow: s.kind === 'rabbitbrush' && (Math.max(...tone) - Math.min(...tone)) / Math.max(...tone, 0.01) > 0.42,
      };
      list.push(sp);
      // (grass and forbs are not crowns, and a plant with a foot of its own is for an opening: the bench has none)
      if (bench && s.footHidden && (s.kind === 'sage' || s.kind === 'rabbitbrush')) {
        const c = crownOf(px, copy.width, copy.height, small, { id: s.id, rect: s.rect, uv: sp.uv, tone, kind: s.kind, yellow: sp.yellow, weight: 1 });
        if (c) (c.accent ? accents : crowns).push(c);
      }
    }
    if (!kinds.sage.length) throw new Error('sage-atlas.json names no sage');
    // (in the valley no rabbitbrush stands in flower: at that distance a yellow point is a speck in the picture)
    const quiet = (list: Sprite[]) => (bench ? list.filter((sp) => !sp.yellow) : list);
    tables = { sage: tableOf(kinds.sage), rabbitbrush: tableOf(quiet(kinds.rabbitbrush)), grass: tableOf(kinds.grass), forb: tableOf(kinds.forb) };
    // the bench: its crowns, and from them how high the brow's silhouette stands over the brow line (the rise that
    // most crowns reach), the tallest, and the metre the wind is measured by (a crown's width on screen over its
    // width on the ground)
    crownSet = { crowns, accents, atlasCount: doc.sprites.length, hide: rowsApart ? [clamp(1 - rowsApart - 0.05, 0.1, 0.8), clamp(1 - rowsApart + 0.05, 0.15, 0.85)] : undefined };
    // their outlines, for the shade under each (one row to a crown); and the shade's material
    {
      const sp = bench ? shadePatch(px, copy.width, small, crowns) : null;
      if (sp) {
        shadeUV.set([(sp[0] + 1) / tw, (sp[1] + 1) / th, (sp[0] + sp[2] - 1) / tw, (sp[1] + sp[3] - 1) / th]);
        shadeW = sp[2] * CSS_PER_TEXEL * 0.9;
        shadeH = sp[3] * CSS_PER_TEXEL * 0.9;
      } else shadeW = shadeH = 0;
      const pf = profilesOf(crownSet);
      profileTex ??= g.createTexture();
      g.bindTexture(g.TEXTURE_2D, profileTex);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, PROFILE_W, pf.rows, 0, g.RGBA, g.UNSIGNED_BYTE, pf.data);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    }
    benchBands.clear();
    gpuCopy.clear();
    chain = crowns.length ? chainStart() : null;
    if (crowns.length) {
      const mid = (SCALE[0] + SCALE[1]) / 2;
      const rises = crowns.map((c) => c.rise * CSS_PER_TEXEL * mid).sort((a, b) => a - b);
      riseTop = rises[Math.min(rises.length - 1, Math.floor(rises.length * 0.8))];
      riseMost = rises[rises.length - 1] * (SCALE[1] / mid);
      tallest = Math.max(...[...crowns, ...accents].map((c) => c.rect[3])) * CSS_PER_TEXEL * SCALE[1];
      const byId = new Map(doc.sprites.map((d) => [d.id, d]));
      const ws = crowns.map((c) => (c.rect[2] * CSS_PER_TEXEL * mid) / Math.max(0.1, (byId.get(c.id)?.widthFt ?? 2) * 0.3048)).sort((a, b) => a - b);
      mPerPx = 1 / clamp(ws[Math.floor(ws.length / 2)], 180, 600);
    }
    measure();
    palette();
    layoutPlanting();
    for (const c of bchunks) {
      c.key = NaN;
      c.gen = -1;
      c.n = 0;
    }
    atlasTex = tex;
    atlasName = `${doc.standin ? 'STAND-IN' : 'photographs'} (${doc.sprites.length} sprites, ${aw}x${ah}; on the bench ${crowns.length} crowns and ${accents.length} conspicuous)`;
    generation++;
    dirty = true;
    kick();
    plantAhead();
  }

  // ---- planting: one band of ground, a pure function of the cells in it, far to near
  function plant(c: Chunk, key: number): void {
    const t0 = performance.now();
    const g0 = key * chunkM;
    let n = 0;
    let area = 0;
    const put = (list: Sprite[], tab: Table, kind: number, x: number, g: number, h3: number) => {
      if (n >= maxInst) return;
      const u = (h3 & 0xfff) / 4096;
      const s = bench ? pick(tab, u) : list[Math.min(list.length - 1, Math.floor(u * list.length))];
      const size = SIZE[0] + (SIZE[1] - SIZE[0]) * (((h3 >>> 12) & 0x3ff) / 1024);
      const i = n * FLOATS;
      scratch[i] = x;
      scratch[i + 1] = g - g0;
      scratch[i + 2] = s.w * size;
      scratch[i + 3] = s.h * size;
      scratch[i + 4] = s.uv[0];
      scratch[i + 5] = s.uv[1];
      scratch[i + 6] = s.uv[2];
      scratch[i + 7] = s.uv[3];
      scratch[i + 8] = s.foot[0];
      scratch[i + 9] = s.foot[1];
      scratch[i + 10] = 0.9 + 0.2 * ((h3 >>> 22) / 1024);
      scratch[i + 11] = (h3 & 0xffff) / 65536;
      scratch[i + 12] = s.tone[0];
      scratch[i + 13] = s.tone[1];
      scratch[i + 14] = s.tone[2];
      scratch[i + 15] = kind;
      // far to near within the band: by G, then by where it was made
      order[n] = ((Math.min(262143, Math.max(0, Math.floor(((g - g0) / chunkM) * 262144))) << 14) | n) >>> 0;
      if (kind < 2) area += Math.PI * (0.4 * s.w * size) ** 2;
      n++;
    };
    const lesser = kinds.grass.length || kinds.rabbitbrush.length || kinds.forb.length;
    for (let r = 0; r < rows; r++) {
      const j = key * rows + r;
      // (beyond the bench the flat does not move: only the cells the view can hold at this row's distance are planted)
      const zRow = -j * cellM;
      const iMax = bench ? Math.min(zRow > farM ? Infinity : xHalf, Math.ceil((tanHalf * Math.max(1, zRow) + 1.6) / cellM)) : xHalf;
      // (and beyond FAR_BENCH_M only some of them: see VALLEY_THIN)
      const thin = bench && zRow > farM ? Math.pow(farM / zRow, VALLEY_THIN) : 1;
      for (let i = -iMax; i < iMax; i++) {
        if (thin < 1 && (hashu(i + 40503, j - 7001) >>> 8) / 16777216 >= thin) continue;
        const h1 = hashu(i, j);
        const h2 = hashu(i + 7919, j - 104729);
        const h3 = hashu(i - 15485863, j + 32452843);
        const x = (i + (h1 & 0xffff) / 65536) * cellM;
        const g = (j + (h1 >>> 16) / 65536) * cellM;
        const d = density(x, g);
        // (in the valley beyond the bench the brush never opens far: at that distance an opening is a smooth patch)
        const p = (bench ? 0.6 : SAGE_P[0]) + (SAGE_P[1] - (bench ? 0.6 : SAGE_P[0])) * smooth((d - 0.33) / 0.36);
        const roll = (h2 & 0xffff) / 65536;
        if (roll < p) put(kinds.sage, tables.sage, 0, x, g, h3);
        else if (lesser) {
          // between the sage: grass tufts mostly, a few rabbitbrush, a forb here and there
          const rest = (roll - p) / (1 - p);
          if (rest < 0.16 && kinds.grass.length) put(kinds.grass, tables.grass, 2, x, g, h3);
          else if (rest >= 0.16 && rest < (bench ? 0.168 : 0.2) && tables.rabbitbrush.list.length) put(tables.rabbitbrush.list, tables.rabbitbrush, 1, x, g, h3);
          else if (rest >= 0.2 && rest < 0.24 && kinds.forb.length) put(kinds.forb, tables.forb, 3, x, g, h3);
        }
        // and a second, smaller chance of a grass tuft anywhere, off the cell's own point
        if (kinds.grass.length && (h2 >>> 16) / 65536 < 0.1 * (1 - d)) put(kinds.grass, tables.grass, 2, (i + (h3 & 0xffff) / 65536) * cellM, (j + (h3 >>> 16) / 65536) * cellM, h1);
      }
    }
    order.subarray(0, n).sort();
    for (let i = 0; i < n; i++) {
      const src = (order[i] & 0x3fff) * FLOATS;
      const dst = i * FLOATS;
      for (let q = 0; q < FLOATS; q++) sorted[dst + q] = scratch[src + q];
    }
    const g = gl!;
    g.bindBuffer(g.ARRAY_BUFFER, c.vbo);
    g.bufferSubData(g.ARRAY_BUFFER, 0, sorted, 0, n * FLOATS);
    c.key = key;
    c.gen = generation;
    c.n = n;
    stat.plantMs = Math.max(stat.plantMs, performance.now() - t0);
    if (c === farChunks[0]) return;
    stat.generated++;
    coverSum += area;
    stat.cover = coverSum / (stat.generated * 2 * xHalf * cellM * chunkM);
  }

  // ---- the bench's bands: planted in order by the chain (_world-bench.ts), kept, and put on the graphics card when
  // they come into view
  /** the band with this number, if the chain has reached it; it is taken there at most `budget` bands at a call */
  let budget = 0;
  function benchBand(k: number): Band | null {
    const have = benchBands.get(k);
    if (have || !chain || k < K0) return have ?? null;
    // (wanted now: whatever is left of the bands up to it is planted at once)
    while (chain.k < k && budget > 0) {
      const t0 = performance.now();
      const b = plantNext(chain, crownSet);
      if (b) benchBands.set(b.k, b);
      budget--;
      stat.benchPlantMs = Math.max(stat.benchPlantMs, performance.now() - t0);
      stat.benchPlantedInFrame++;
    }
    return benchBands.get(k) ?? null;
  }
  /** The chain is planted ahead in the browser's idle time, a few crowns at a go, to the end of the world's stretch
   *  of the page: so a band is there before the scroll reaches it, and no frame pays for one. The valley's bands of
   *  small crowns are planted the same way, so its one picture is drawn in one go when the world first shows. */
  let idling = false;
  /** the valley's next band still to plant (the nearest first), or NaN */
  function valleyNext(): number {
    if (!atlasTex || off.brush || off.plane) return NaN;
    const c0 = Math.floor(-farM / chunkM);
    const c1 = Math.floor(-((f * eye) / (browY + FAR_UNDER - hy)) / chunkM);
    for (let c = c1; c >= c0; c--) if (!chunkFor(c, c0, c1, false)) return c;
    return NaN;
  }
  function plantAhead(): void {
    if (idling || !chain) return;
    const end = () => Math.ceil((waterTop + 2 * H) / BAND) + 1;
    if (chain.k >= end() && Number.isNaN(valleyNext()) && !farPending()) return;
    idling = true;
    const go = (left: () => number) => {
      idling = false;
      if (!chain) return;
      while (chain.k < end() && left() > 3) {
        const b = plantNext(chain, crownSet, 24);
        if (b) benchBands.set(b.k, b);
      }
      while (left() > 4) {
        const c = valleyNext();
        if (Number.isNaN(c)) break;
        chunkFor(c, Math.floor(-farM / chunkM), Math.floor(-((f * eye) / (browY + FAR_UNDER - hy)) / chunkM), true);
      }
      // (the valley's far field, once the bench and the kept bands are planted: a few bands of it into its picture)
      if (chain.k >= end() && Number.isNaN(valleyNext()) && farPending() && farField(() => left() - 3)) {
        dirty = true;
        kick();
      }
      plantAhead();
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric.call(window, (d) => go(() => d.timeRemaining()), { timeout: 600 });
    else {
      setTimeout(() => {
        const t0 = performance.now();
        go(() => 8 - (performance.now() - t0));
      }, 30);
    }
  }
  /** a band's crowns on the graphics card: its own buffer, or the one whose band is furthest outside lo..hi. What
   *  goes there is the band with each crown cut off where the nearer crowns surely hide it (cutBelow), which takes
   *  the two bands after it: a band put up before they were planted is put up again when they are. */
  const gpuCopy = new Map<number, { data: Float32Array; later: number }>();
  const later: Band[] = [];
  function benchChunk(b: Band, lo: number, hi: number): Chunk | null {
    later.length = 0;
    for (let d = 1; d <= 2 && !noCut; d++) {
      const nb = benchBands.get(b.k + d);
      if (!nb) break;
      later.push(nb);
    }
    let copy = gpuCopy.get(b.k);
    const stale = !copy || copy.later < later.length;
    if (stale) {
      copy ??= { data: new Float32Array(b.data.length), later: 0 };
      copy.later = later.length;
      if (noCut) {
        copy.data.set(b.data);
        for (let i = 0; i < b.n; i++) copy.data[i * BFLOATS + 18] = 1;
      } else cutBelow(b, later, crownSet, copy.data);
      gpuCopy.set(b.k, copy);
    }
    let spare: Chunk | null = null;
    let far = -1;
    for (const c of bchunks) {
      if (c.key === b.k && c.gen === generation) {
        if (stale) {
          const g = gl!;
          g.bindBuffer(g.ARRAY_BUFFER, c.vbo);
          g.bufferData(g.ARRAY_BUFFER, copy!.data, g.STATIC_DRAW);
        }
        return c;
      }
      const d = c.gen !== generation || Number.isNaN(c.key) ? 1e9 : c.key < lo ? lo - c.key : c.key > hi ? c.key - hi : -1;
      if (d > far) {
        far = d;
        spare = c;
      }
    }
    if (!spare || far < 0) return null;
    const g = gl!;
    g.bindBuffer(g.ARRAY_BUFFER, spare.vbo);
    g.bufferData(g.ARRAY_BUFFER, copy!.data, g.STATIC_DRAW);
    spare.key = b.k;
    spare.gen = generation;
    spare.n = b.n;
    return spare;
  }

  const chunkIn = (list: Chunk[], make: (c: Chunk, key: number) => void, key: number, lo: number, hi: number, may: boolean): Chunk | null => {
    let spare: Chunk | null = null;
    let far = -1;
    for (const c of list) {
      if (c.key === key && c.gen === generation) return c;
      const d = c.gen !== generation || Number.isNaN(c.key) ? 1e9 : c.key < lo ? lo - c.key : c.key > hi ? c.key - hi : -1;
      if (d > far) {
        far = d;
        spare = c;
      }
    }
    if (!may || !spare || far < 0) return null;
    make(spare, key);
    return spare;
  };
  const chunkFor = (key: number, lo: number, hi: number, make: boolean) => chunkIn(chunks, plant, key, lo, hi, make);

  // ---- the bench's curve (as _world-bench-glsl.ts): window y of the ground a px along it from the brow, and back
  const aOf = (y: number): number => {
    const d = Math.max(0, y - browY);
    return d >= rollR ? quarter + d - rollR : rollR * Math.acos(1 - d / rollR);
  };

  // ---- measuring (layout changes only)
  function measure(): void {
    W = Math.max(1, host.clientWidth || window.innerWidth);
    H = Math.max(1, host.clientHeight || window.innerHeight);
    const sy = window.scrollY;
    const strip = room.querySelector<HTMLElement>('[data-slot="range"]');
    const water = room.querySelector<HTMLElement>('section#water');
    mistTop = strip ? strip.getBoundingClientRect().bottom + sy : H;
    waterTop = water ? water.getBoundingClientRect().top + sy : mistTop + 6 * H;
    mistLen = MIST_TOP * H;
    footLen = MIST_FOOT * H;
    // (one column: the world is the opening's only; see the header)
    const ride = W < 960 ? room.querySelector<HTMLElement>('section#ride') : null;
    if (ride) {
      waterTop = Math.max(mistTop + 1, ride.getBoundingClientRect().top + sy);
      mistLen = MIST_TOP_NARROW * (waterTop - mistTop);
      footLen = MIST_FOOT_NARROW * (waterTop - mistTop);
    }
    railRight = W >= 960 ? (room.querySelector<HTMLElement>('.rail')?.getBoundingClientRect().right ?? 0) : 0;
    f = W / 2 / tanHalf;
    hy = H * horizon;
    zFoot = (f * eye) / (H - hy);
    k = bench ? 0 : (f * (EYE_M - anchor)) / ((H - hy) * (H - hy));
    // the brow line: a crown's rise under where the brow is seen, and always some ground below it
    browY = Number.isFinite(browLine) ? Math.round(H * browLine) : Math.round(Math.min(H * BROW_TOP + riseTop, H - 90));
    rollR = Math.min(rollMax, ROLL_SHARE * (H - browY));
    quarter = (rollR * Math.PI) / 2;
    dirty = true;
    plantAhead();
  }

  // ---- the hour: the photograph the caption names, settled a moment; none named, the first of the ride
  function setInstant(ms: number, id: string | undefined, jump: boolean): void {
    if (!Number.isFinite(ms)) return;
    const w = windOf(id ? o.hours[id] : undefined);
    if (ms === instant && w.x === windTo.x && w.speed === windTo.speed) return;
    instant = ms;
    range?.setInstant(ms);
    lightFrom = light;
    windFrom = wind;
    lightTo = lightAt(ms, yaw);
    windTo = w;
    if (jump) {
      light = lightTo;
      wind = windTo;
      easing = false;
    } else {
      easeStart = performance.now();
      easing = true;
    }
    dirty = true;
    kick();
  }
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  function ease(now: number): void {
    if (!easing) return;
    const t = smooth((now - easeStart) / EASE_MS);
    const mix3 = (a: number[], b: number[]) => a.map((v, i) => lerp(v, b[i], t));
    light = {
      light: mix3(lightFrom.light, lightTo.light) as Light['light'],
      air: mix3(lightFrom.air, lightTo.air) as Light['air'],
      sh: mix3(lightFrom.sh, lightTo.sh) as Light['sh'],
      sunX: lerp(lightFrom.sunX, lightTo.sunX, t),
      len: lerp(lightFrom.len, lightTo.len, t),
      late: lerp(lightFrom.late, lightTo.late, t),
    };
    const wx = lerp(windFrom.x, windTo.x, t);
    const wg = lerp(windFrom.g, windTo.g, t);
    const wl = Math.hypot(wx, wg) || 1;
    wind = { x: wx / wl, g: wg / wl, speed: lerp(windFrom.speed, windTo.speed, t), strength: lerp(windFrom.strength, windTo.strength, t) };
    if (t >= 1) {
      light = lightTo;
      wind = windTo;
      easing = false;
    }
  }

  // ---- the page's pale ground as the canvas must paint it
  const probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const probe2d = probe.getContext('2d', { willReadFrequently: true });
  let paleCss = '';
  let pale: [number, number, number] = [0.94, 0.94, 0.91];
  function paleOf(css: string): void {
    if (!css || css === paleCss || !probe2d) return;
    paleCss = css;
    probe2d.clearRect(0, 0, 1, 1);
    probe2d.fillStyle = '#000';
    probe2d.fillStyle = css;
    probe2d.fillRect(0, 0, 1, 1);
    const d = probe2d.getImageData(0, 0, 1, 1).data;
    pale = [d[0] / 255, d[1] / 255, d[2] / 255];
    dirty = true;
  }

  // ---- the earth's colours as the shaders take them (set when the atlas arrives; the stand-ins until then)
  const pal = {
    earth: new Float32Array(9),
    flat: new Float32Array(9),
    far: new Float32Array(3),
    grass: new Float32Array(3),
    shade: new Float32Array(3),
    // the bench: the brush's own shade (what shows in a chink between crowns)
    shadeCol: new Float32Array([0.2, 0.19, 0.165]),
  };
  function palette(): void {
    const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    // a list of measured colours is read by lightness: `at` 0 its darkest, 1 its palest
    const rgb = (list: number[][] | undefined, at: number, fallback: number[][]): number[] => {
      const l = (list && list.length ? list : fallback).slice().sort((a, b) => lum(a) - lum(b));
      const x = at * (l.length - 1);
      const i = Math.floor(x);
      const j = Math.min(l.length - 1, i + 1);
      return l[i].map((v, q) => (v + (l[j][q] - v) * (x - i)) / 255);
    };
    // bare earth: its middle, its darker, its paler
    pal.earth.set([...rgb(earth.bare, 0.55, EARTH.bare), ...rgb(earth.bare, 0.25, EARTH.bare), ...rgb(earth.bare, 0.85, EARTH.bare)]);
    const grass = rgb(earth.dryGrass, 0.6, EARTH.dryGrass);
    // the merged flat (open grass, sage, thick brush) where the planting ends: the mean colour of the crowns of the
    // sage actually planted (from far off each row hides all but the crowns of the row behind), by the ground each
    // covers, so the planted brush goes into the flat without a change of colour; beyond it, the far flat as his
    // frames have it
    const far = rgb(earth.farFlat, 0.5, EARTH.farFlat);
    let near = far;
    if (kinds.sage.length) {
      const wsum = kinds.sage.reduce((a, sp) => a + sp.w * sp.h * (bench ? sp.weight : 1), 0);
      near = [0, 1, 2].map((i) => (kinds.sage.reduce((a, sp) => a + sp.crown[i] * sp.w * sp.h * (bench ? sp.weight : 1), 0) / wsum) * 0.96);
    }
    // (the valley beyond the bench: the crowns' own mean, a third of the way to the range's floor it runs out into)
    const floor = RANGE_FLOOR.map((v) => (v / 255) * FLOOR_LIGHT);
    const crownMean = near;
    if (bench) near = near.map((v, i) => v + (floor[i] - v) * 0.35);
    pal.flat.set([...near.map((v, i) => v + (grass[i] - v) * 0.3), ...near, ...near.map((v) => v * 0.82)]);
    pal.far.set(bench ? floor : far);
    pal.grass.set(grass);
    pal.shade.set(rgb(earth.shadow, 0.6, EARTH.shadow));
    // the valley's drifts: paler where dry grass stands through the brush, darker where the brush is thick (both near
    // the sage's own colour: the drifts are low)
    if (bench) pal.flat.set([...near.map((v, i) => v + (grass[i] * 1.15 - v) * 0.5), ...near, ...near.map((v, i) => v * [0.8, 0.82, 0.84][i])]);
    // the brush's shade: the darkest of the measured shadows, warmed toward the sage's own dark
    const sh = rgb(earth.shadow, 0.5, EARTH.shadow);
    pal.shadeCol.set(sh.map((v, i) => v * 0.55 + crownMean[i] * 0.3));
  }
  palette();

  // ---- the pointer's gust: from a window point, if it lies on the bench
  function puff(x: number, y: number, strength: number): void {
    // (from where the crown under the pointer stands: its foot is below what shows of it)
    if (!bench || y < browY - riseMost) return;
    const i = (puffNext++ % PUFFS) * 4;
    puffs[i] = x - W / 2;
    puffs[i + 1] = window.scrollY + aOf(Math.max(y + PUFF_FOOT, browY));
    puffs[i + 2] = puffClock();
    puffs[i + 3] = clamp(strength, 0, 1);
    puffLast = puffs[i + 2];
    kick();
  }
  const ptr = { x: NaN, y: NaN, t: 0, speed: 0, ex: NaN, ey: NaN };
  function onPointer(e: PointerEvent): void {
    const t = puffClock();
    const dt = t - ptr.t;
    const moved = Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y);
    // its speed, smoothed over a few events; a pause forgets it
    ptr.speed = dt > 0 && dt < 0.2 && Number.isFinite(moved) ? 0.55 * ptr.speed + 0.45 * (moved / Math.max(dt, 0.004)) : 0;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.t = t;
    if (e.pointerType === 'touch' || !wasInWorld || still(reducedNow) || ptr.speed < PUFF_MIN) return;
    if (t - puffLast < PUFF_GAP || Math.hypot(e.clientX - ptr.ex, e.clientY - ptr.ey) < PUFF_STEP) return;
    const el = e.target;
    if (!(el instanceof Element) || el.closest(NOT_GROUND)) return;
    ptr.ex = e.clientX;
    ptr.ey = e.clientY;
    puff(e.clientX, e.clientY, 0.3 + 0.7 * smooth((ptr.speed - PUFF_MIN) / (PUFF_FULL - PUFF_MIN)));
  }

  // ---- the rail's words on the world: read from the rail as it is laid out, given to the range and to the valley
  interface Words {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    /** the least luminance the ink of these lines reads on */
    need: number;
  }
  let words: Words[] = [];
  // (as the valley's shader takes them; each slot's coming and going, 0..1, and when it was last stepped)
  const wordsRect = new Float32Array(WORDS * 4);
  const wordsB = new Float32Array(WORDS * 4);
  const wordsK = new Float32Array(WORDS);
  let wordsAt = 0;
  let wordsDue = 0;
  const inkLum = new Map<string, number>();
  function lumOf(css: string): number {
    let l = inkLum.get(css);
    if (l === undefined && probe2d) {
      probe2d.clearRect(0, 0, 1, 1);
      probe2d.fillStyle = '#000';
      probe2d.fillStyle = css;
      probe2d.fillRect(0, 0, 1, 1);
      const d = probe2d.getImageData(0, 0, 1, 1).data;
      const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
      l = 0.2126 * lin(d[0]) + 0.7152 * lin(d[1]) + 0.0722 * lin(d[2]);
      if (inkLum.size > 64) inkLum.clear();
      inkLum.set(css, l);
    }
    return l ?? 0;
  }
  /** Read the rail: every element that holds words and reaches down to the ground (the range's skyline under the rail
   *  or lower), with the luminance its ink needs under it; neighbours that need about the same become one rectangle;
   *  the lowest run is slot 0, so the caption keeps its slot when the disclosure above it opens. */
  function readWords(): void {
    wordsDue = 0;
    const next: Words[] = [];
    const inner = W >= 960 && range && rangeReady ? room.querySelector<HTMLElement>('.rail__inner') : null;
    if (inner) {
      const hr = host.getBoundingClientRect();
      const ir = inner.getBoundingClientRect();
      const groundTop = range!.groundTopAt(ir.left - hr.left, ir.right - hr.left) - 6;
      const seen = new Set<Element>();
      const walk = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement;
        if (!el || seen.has(el) || !n.textContent || !n.textContent.trim()) continue;
        seen.add(el);
        const check = (el as Element & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
        if (check && !check.call(el, { visibilityProperty: true, contentVisibilityAuto: true })) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom - hr.top < groundTop || r.top > hr.bottom || r.right < hr.left) continue;
        const cs = getComputedStyle(el);
        const svg = el instanceof SVGElement;
        let lum = lumOf(svg && cs.fill !== 'none' ? cs.fill : cs.color);
        // (an ink drawn under its full strength is lighter by what shows through it)
        let op = 1;
        for (let e: Element | null = el; e && e !== inner; e = e.parentElement) op *= Number(getComputedStyle(e).opacity) || 0;
        // (the caption's last line shows only while the pointer is on a photograph: its place is kept for it, so
        // nothing comes and goes under the words with the pointer)
        if (op < 0.05) {
          if (!el.closest('[data-room-now]')) continue;
          op = 1;
        }
        lum += (1 - op) * 0.3;
        // (a light ink, the dusk's: nothing is lifted for it)
        if (lum > 0.17) continue;
        next.push({ x0: r.left - hr.left, y0: r.top - hr.top, x1: r.right - hr.left, y1: r.bottom - hr.top, need: (WORDS_CONTRAST * (lum + 0.05) - 0.05) * WORDS_OVER });
      }
      next.sort((a, b) => a.y0 - b.y0);
      const join = (a: Words, b: Words): Words => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), need: Math.max(a.need, b.need) });
      for (let i = 0; i + 1 < next.length; ) {
        const a = next[i];
        const b = next[i + 1];
        if (b.y0 - a.y1 < WORDS_JOIN && Math.abs(a.need - b.need) < 0.2 * Math.max(a.need, b.need)) next.splice(i, 2, join(a, b));
        else i++;
      }
      // (more runs than slots: the two nearest become one, until they fit)
      while (next.length > WORDS) {
        let at = 0;
        for (let i = 1; i + 1 < next.length; i++) if (next[i + 1].y0 - next[i].y1 < next[at + 1].y0 - next[at].y1) at = i;
        next.splice(at, 2, join(next[at], next[at + 1]));
      }
      next.reverse();
    }
    const same = next.length === words.length && next.every((w, i) => Math.abs(w.x0 - words[i].x0) < 0.5 && Math.abs(w.y0 - words[i].y0) < 0.5 && Math.abs(w.x1 - words[i].x1) < 0.5 && Math.abs(w.y1 - words[i].y1) < 0.5 && Math.abs(w.need - words[i].need) < 0.002);
    if (same) return;
    for (let i = 0; i < WORDS; i++) {
      const w = next[i];
      if (w) {
        // (the range takes the ink's own luminance and works out the same need: lab/_wyoming-range.ts needOf)
        range?.setCalm(i, { x: w.x0, y: w.y0, w: w.x1 - w.x0, h: w.y1 - w.y0, feather: WORDS_FEATHER, hazeFeather: WORDS_FEATHER, haze: 1, hold: 0, ink: 'dark', wear: { dark: true, lum: (w.need + 0.05) / 4.5 - 0.05 }, spread: WORDS_SPREAD, ragged: WORDS_RAGGED });
        wordsRect.set([w.x0, w.y0, w.x1, w.y1], i * 4);
        wordsB.set([w.need, wordsK[i], WORDS_FEATHER, WORDS_SPREAD], i * 4);
      } else if (words[i]) range?.setCalm(i, null);
    }
    words = next;
    dirty = true;
    kick();
  }
  /** the rail has changed (its caption, its disclosure, its inks, the window): read it again, once, next frame */
  function wordsSoon(): void {
    if (!wordsDue) wordsDue = requestAnimationFrame(readWords);
  }
  /** each slot's coming and going on its own clock; true while any is on its way */
  function wordsStep(now: number, jump: boolean): boolean {
    const dt = wordsAt ? Math.min(100, now - wordsAt) : 0;
    let moving = false;
    for (let i = 0; i < WORDS; i++) {
      const to = words[i] ? 1 : 0;
      if (wordsK[i] !== to) {
        const d = jump ? 1 : dt / WORDS_MS;
        wordsK[i] = to > wordsK[i] ? Math.min(1, wordsK[i] + d) : Math.max(0, wordsK[i] - d);
        if (wordsK[i] !== to) moving = true;
      }
      // (eased; a slot on its way out keeps its last rectangle)
      wordsB[i * 4 + 1] = wordsK[i] * wordsK[i] * (3 - 2 * wordsK[i]);
    }
    wordsAt = moving ? now : 0;
    return moving;
  }

  // ---- one frame
  let raf = 0;
  let reducedNow = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function kick(): void {
    if (!raf) raf = requestAnimationFrame(onRaf);
  }
  function onRaf(t: number): void {
    raf = 0;
    draw(t);
  }
  // what the frame's passes share
  let cw = 1;
  let ch = 1;
  let scale = 1;
  let offG = 0;
  let zNear = 1;
  let lastSy = NaN;
  let lastStamp = NaN;
  let lastGen = -1;
  let windK = 0;
  // some of the ground is still to be planted: another frame, whatever else is going on
  let more = false;
  function cam(p: Prog): void {
    const g = gl!;
    g.useProgram(p.p);
    g.uniform2f(p.u.uRes, cw, ch);
    g.uniform1f(p.u.uScale, scale);
    g.uniform4f(p.u.uCam, W / 2, hy, f, eye);
    g.uniform3f(p.u.uLight, light.light[0], light.light[1], light.light[2]);
    g.uniform3f(p.u.uAir, light.air[0], light.air[1], light.air[2]);
    g.uniform4f(p.u.uFar, FLAT_FROM_M, FLAT_TO_M, HAZE_M, FAR_M);
  }
  function bands(p: Prog): void {
    const g = gl!;
    g.uniform2f(p.u.uNear, zNear, 0);
    for (let i = 0; i < drawList.length; i++) {
      const c = drawList[i];
      if (!c.n) continue;
      const g0 = c.key * chunkM;
      g.uniform1f(p.u.uZ0, offG - g0);
      g.uniform1f(p.u.uG0, g0);
      g.bindVertexArray(c.vao);
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, c.n);
    }
  }
  /** the bench's shared uniforms */
  function benchU(p: Prog): void {
    const g = gl!;
    g.useProgram(p.p);
    g.uniform2f(p.u.uRes, cw, ch);
    g.uniform1f(p.u.uScale, scale);
    g.uniform4f(p.u.uBench, W / 2, browY, rollR, quarter);
  }
  /** scissor to window rows ya..yb (CSS px from the top); false if none of it is in the window */
  function rowsOnly(ya: number, yb: number): boolean {
    const g = gl!;
    const a = clamp(ya, 0, H);
    const b = clamp(yb, 0, H);
    if (b <= a) return false;
    const y0 = Math.floor((H - b) * scale);
    g.enable(g.SCISSOR_TEST);
    g.scissor(0, y0, cw, Math.ceil((H - a) * scale) - y0);
    return true;
  }
  /** the mist's quad over window rows ya..yb (CSS px from the top) */
  function mistBand(ya: number, yb: number): void {
    const g = gl!;
    if (rowsOnly(ya, yb)) g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }

  /** The plane (?ride=plane): the ground, the shadows on it, its brush far to near, every frame. */
  function drawPlane(sy: number, isStill: boolean): void {
    const g = gl!;
    offG = zFoot + k * (sy + H);
    zNear = zFoot * NEAR;
    const brush = !!atlasTex && !off.brush;
    const c0 = Math.floor((offG - farM) / chunkM);
    const c1 = Math.floor((offG - zNear) / chunkM);
    drawList.length = 0;
    if (brush) {
      for (let c = c0; c <= c1; c++) {
        const ck = chunkFor(c, c0, c1, true);
        if (ck) drawList.push(ck);
      }
    }
    if (!off.plane) {
      cam(ground);
      g.uniform3fv(ground.u.uFlat, pal.flat);
      g.uniform3fv(ground.u.uFlatFar, pal.far);
      g.uniform3fv(ground.u.uGrass, pal.grass);
      g.uniform1f(ground.u.uOff, offG);
      g.uniform2f(ground.u.uEdge, (EDGE_DEG[0] * W) / HFOV, (EDGE_DEG[1] * W) / HFOV);
      g.uniform3fv(ground.u.uEarth, pal.earth);
      g.uniform2f(ground.u.uSunX, light.sunX, 0.14 * light.sh[3]);
      g.disable(g.BLEND);
      g.enable(g.SCISSOR_TEST);
      g.scissor(0, 0, cw, Math.max(0, Math.ceil((H - hy) * scale)));
      g.bindVertexArray(quadVao);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      g.disable(g.SCISSOR_TEST);
    }
    if (brush) {
      g.enable(g.BLEND);
      if (!off.plane) {
        cam(shadow);
        g.uniform3f(shadow.u.uShade, pal.shade[0] * light.light[0], pal.shade[1] * light.light[1], pal.shade[2] * light.light[2]);
        g.uniform4f(shadow.u.uSun, light.sh[0], light.sh[1], light.sh[2], light.sh[3]);
        g.blendFuncSeparate(g.ONE, g.ONE_MINUS_SRC_ALPHA, g.ZERO, g.ONE);
        bands(shadow);
      }
      cam(bush);
      g.uniform3fv(bush.u.uFlat, pal.flat);
      g.uniform4f(bush.u.uWind, wind.x, wind.g, wind.speed, isStill ? 0 : wind.strength);
      g.uniform1f(bush.u.uT, clock);
      g.uniform2f(bush.u.uFade, fadeM, farM);
      g.uniform1f(bush.u.uTint, 0.9);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, atlasTex);
      g.uniform1i(bush.u.uAtlas, 0);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      bands(bush);
      for (let i = 0; i < drawList.length; i++) {
        const c = drawList[i];
        stat.instances += c.n;
        stat.inView += c.n * Math.min(1, (tanHalf * Math.max(zNear, offG - (c.key + 0.5) * chunkM)) / (xHalf * cellM));
      }
      stat.chunks = drawList.length;
      // one band ahead of the scroll either way, so a fling finds its ground already planted
      for (let d = 1; d <= 5; d++) {
        if (!chunkFor(c1 + d, c0 - 5, c1 + 5, false)) {
          chunkFor(c1 + d, c0 - 5, c1 + 5, true);
          break;
        }
        if (!chunkFor(c0 - d, c0 - 5, c1 + 5, false)) {
          chunkFor(c0 - d, c0 - 5, c1 + 5, true);
          break;
        }
      }
    }
  }

  /** the valley's rows of the window (CSS px from its top) and of the canvas: its kept pictures cover canvas rows
   *  rb .. rb + fh (device px from the canvas's foot) */
  function valleyRows(): { top: number; bot: number; rb: number; fh: number } {
    const top = Math.max(0, Math.floor(hy) - 2);
    const bot = browY + 1;
    const rb = Math.floor((H - bot) * scale);
    return { top, bot, rb, fh: Math.ceil((H - top) * scale) - rb };
  }
  /** what the valley's programs are told when they draw into a kept picture: unlit, no air (uLight 1, an endless air) */
  function valleyU(p: Prog): void {
    const g = gl!;
    g.useProgram(p.p);
    g.uniform2f(p.u.uRes, cw, ch);
    g.uniform1f(p.u.uScale, scale);
    g.uniform4f(p.u.uCam, W / 2, hy, f, eye);
    g.uniform3f(p.u.uLight, 1, 1, 1);
    g.uniform3f(p.u.uAir, 0, 0, 0);
    g.uniform4f(p.u.uFar, fadeM, farM, 1e12, farM);
  }
  /** the valley's crowns, into a kept picture (the bush program, ready for bands()) */
  function valleyBush(): void {
    const g = gl!;
    valleyU(bush);
    g.uniform3fv(bush.u.uFlat, pal.flat);
    g.uniform3fv(bush.u.uFlatFar, pal.far);
    g.uniform4f(bush.u.uWind, 1, 0, 1, 0);
    g.uniform1f(bush.u.uT, 0);
    g.uniform2f(bush.u.uFade, VALLEY_FADE[0], VALLEY_FADE[1]);
    g.uniform1f(bush.u.uTint, VALLEY_TINT);
    g.uniform4f(bush.u.uValley, (EDGE_BENCH_DEG[0] * W) / HFOV, (EDGE_BENCH_DEG[1] * W) / HFOV, 1, 0);
    g.uniform1f(bush.u.uBias, VALLEY_BIAS);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, atlasTex);
    g.uniform1i(bush.u.uAtlas, 0);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  }
  /** is the valley's far field still to be drawn (for the size the canvas has now)? */
  function farPending(): boolean {
    if (!bench || !gl || !atlasTex || off.plane || cw <= 1 || !farChunks.length) return false;
    const { rb, fh } = valleyRows();
    const brush = off.brush ? 0 : 1;
    return !(baseFor[0] === cw && baseFor[1] === ch && baseFor[2] === rb && baseFor[3] === fh && baseFor[4] === generation && baseFor[5] === brush && baseNext >= baseEnd);
  }
  /** The valley's ground with its far crowns on it (those beyond FAR_BENCH_M), in a picture of its own: the ground at
   *  once, then the crowns band by band, far to near, while `left()` (ms) is more than nothing (one band at least).
   *  A band is planted into one buffer, drawn and forgotten. Returns whether the picture is whole. It is drawn in the
   *  browser's idle time (plantAhead) before the world is first seen; a window that opens on the world draws it over
   *  its first frames. Leaves the canvas's own framebuffer and viewport set. */
  function farField(left: () => number): boolean {
    const g = gl!;
    if (!baseFbo || !baseTex || cw <= 1) return false;
    const { rb, fh } = valleyRows();
    const brush = !!atlasTex && !off.brush;
    offG = 0;
    zNear = (f * eye) / (browY + FAR_UNDER - hy);
    const fresh = !(baseFor[0] === cw && baseFor[1] === ch && baseFor[2] === rb && baseFor[3] === fh && baseFor[4] === generation && baseFor[5] === (brush ? 1 : 0));
    if (!fresh && baseNext >= baseEnd) return true;
    g.activeTexture(g.TEXTURE0);
    if (fresh && (baseW !== cw || baseH !== fh)) {
      baseW = cw;
      baseH = fh;
      g.bindTexture(g.TEXTURE_2D, baseTex);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, cw, fh, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.bindFramebuffer(g.FRAMEBUFFER, baseFbo);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, baseTex, 0);
      g.bindTexture(g.TEXTURE_2D, null);
    } else g.bindFramebuffer(g.FRAMEBUFFER, baseFbo);
    // the canvas's own geometry, the picture's rows of it: the viewport is the whole canvas, moved down by rb
    g.viewport(0, -rb, cw, ch);
    g.disable(g.SCISSOR_TEST);
    if (fresh) {
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      valleyU(farflat);
      // (the picture's rows are the canvas's rows from rb up: the fragment's own y is measured from there)
      g.uniform2f(farflat.u.uRes, cw, ch - rb);
      g.uniform3fv(farflat.u.uFlat, pal.flat);
      g.uniform3fv(farflat.u.uFlatFar, pal.far);
      g.uniform2f(farflat.u.uEdge, (EDGE_BENCH_DEG[0] * W) / HFOV, (EDGE_BENCH_DEG[1] * W) / HFOV);
      g.disable(g.BLEND);
      g.bindVertexArray(quadVao);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      baseFor = [cw, ch, rb, fh, generation, brush ? 1 : 0];
      baseEnd = Math.floor(-farM / chunkM);
      baseNext = brush ? Math.floor(-VALLEY_FAR_M / chunkM) : baseEnd;
      stat.farCrowns = 0;
    }
    if (baseNext < baseEnd) {
      valleyBush();
      g.uniform2f(bush.u.uNear, zNear, 0);
      const c = farChunks[0];
      do {
        plant(c, baseNext);
        if (c.n) {
          const g0 = c.key * chunkM;
          g.uniform1f(bush.u.uZ0, offG - g0);
          g.uniform1f(bush.u.uG0, g0);
          g.bindVertexArray(c.vao);
          g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, c.n);
          stat.farCrowns += c.n;
        }
        baseNext++;
      } while (baseNext < baseEnd && left() > 0);
    }
    g.bindVertexArray(null);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, cw, ch);
    return baseNext >= baseEnd;
  }

  /** The valley beyond the bench. It never moves with the scroll, so it is drawn ONCE into a kept picture, unlit and
   *  without the air: its ground with the far crowns (farField), and over that the crowns of its nearest part, which
   *  are kept as planted (again only when the window or the atlas changes; while its bands are still being planted
   *  or its far field drawn, it is drawn as far as it has got). Each frame the picture is put back in the hour's
   *  light, behind the air of its distance. */
  let farFor = [0, 0, 0, 0, -1, -1];
  let farWhole = false;
  function drawValley(): void {
    const g = gl!;
    if (off.plane) return;
    offG = 0;
    zNear = (f * eye) / (browY + FAR_UNDER - hy);
    const brush = !!atlasTex && !off.brush;
    const { top, bot, rb, fh } = valleyRows();
    const same = farWhole && farFor[0] === cw && farFor[1] === ch && farFor[2] === rb && farFor[3] === fh && farFor[4] === generation && farFor[5] === (brush ? 1 : 0);
    let baseWhole = true;
    if (!same) {
      const t0 = performance.now();
      baseWhole = farField(() => VALLEY_FRAME_MS - (performance.now() - t0));
      if (!baseWhole) more = true;
    }
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, farTex);
    if (!same) {
      // its bands, the nearest first, at most four new ones a frame
      const c0 = Math.floor(-farM / chunkM);
      const c1 = Math.floor(-zNear / chunkM);
      let whole = true;
      drawList.length = 0;
      if (brush) {
        let made = 0;
        for (let c = c1; c >= c0; c--) {
          const have = chunkFor(c, c0, c1, false);
          const ck = have ?? (made < 4 ? chunkFor(c, c0, c1, true) : null);
          if (ck && !have) made++;
          if (ck) drawList.push(ck);
          else whole = false;
        }
        drawList.reverse();
        if (!whole) more = true;
      }
      if (farW !== cw || farH !== fh) {
        farW = cw;
        farH = fh;
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, cw, fh, 0, g.RGBA, g.UNSIGNED_BYTE, null);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
        g.bindFramebuffer(g.FRAMEBUFFER, farFbo);
        g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, farTex, 0);
      } else g.bindFramebuffer(g.FRAMEBUFFER, farFbo);
      g.bindTexture(g.TEXTURE_2D, null);
      g.disable(g.SCISSOR_TEST);
      // the ground and the far crowns, as far as they have got, copied row for row; the nearest part's crowns over them
      g.bindFramebuffer(g.READ_FRAMEBUFFER, baseFbo);
      g.bindFramebuffer(g.DRAW_FRAMEBUFFER, farFbo);
      g.blitFramebuffer(0, 0, cw, fh, 0, 0, cw, fh, g.COLOR_BUFFER_BIT, g.NEAREST);
      g.bindFramebuffer(g.FRAMEBUFFER, farFbo);
      // the canvas's own geometry, the picture's rows of it: the viewport is the whole canvas, moved down by rb
      g.viewport(0, -rb, cw, ch);
      if (brush) {
        valleyBush();
        bands(bush);
        stat.instances = 0;
        for (let i = 0; i < drawList.length; i++) stat.instances += drawList[i].n;
        stat.chunks = drawList.length;
      }
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.viewport(0, 0, cw, ch);
      g.bindTexture(g.TEXTURE_2D, farTex);
      stat.farBakes++;
      farWhole = whole && baseWhole;
      farFor = [cw, ch, rb, fh, generation, brush ? 1 : 0];
    }
    if (rowsOnly(top, bot)) {
      g.useProgram(blit.p);
      g.uniform1i(blit.u.uTex, 0);
      g.uniform2f(blit.u.uOrigin, 0, rb);
      g.uniform2f(blit.u.uRes, cw, ch);
      g.uniform1f(blit.u.uScale, scale);
      g.uniform4f(blit.u.uCam, W / 2, hy, f, eye);
      g.uniform3f(blit.u.uLight, light.light[0], light.light[1], light.light[2]);
      g.uniform3f(blit.u.uAir, light.air[0], light.air[1], light.air[2]);
      g.uniform3f(blit.u.uHaze, VALLEY_VEIL, VALLEY_AIR_M, VALLEY_AIR_MOST);
      // the rail's words lying on the valley (the slots still coming or going included)
      let wn = 0;
      for (let i = 0; i < WORDS; i++) if (wordsB[i * 4 + 1] > 0) wn = i + 1;
      g.uniform1i(blit.u.uWordsN, wn);
      if (wn) {
        let bx0 = 1e9;
        let by0 = 1e9;
        let bx1 = -1e9;
        let by1 = -1e9;
        for (let i = 0; i < wn; i++) {
          if (!(wordsB[i * 4 + 1] > 0)) continue;
          const fy = wordsB[i * 4 + 2] + 1;
          const fx = fy * Math.max(1, wordsB[i * 4 + 3]);
          bx0 = Math.min(bx0, wordsRect[i * 4] - fx);
          by0 = Math.min(by0, wordsRect[i * 4 + 1] - fy);
          bx1 = Math.max(bx1, wordsRect[i * 4 + 2] + fx);
          by1 = Math.max(by1, wordsRect[i * 4 + 3] + fy);
        }
        g.uniform4f(blit.u.uWordsBox, bx0, by0, bx1, by1);
        g.uniform4fv(blit.u.uWords, wordsRect);
        g.uniform4fv(blit.u.uWordsB, wordsB);
      }
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.bindVertexArray(quadVao);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    g.disable(g.SCISSOR_TEST);
  }

  /** The bench: the shade under it, opaque from the brow line down; then its crowns in the order they were planted,
   *  far to near (those beyond the brow are cut at the brow line in the vertex shader: the ground hides them). */
  function drawBench(sy: number, isStill: boolean): void {
    const g = gl!;
    if (!off.plane && rowsOnly(browY, H)) {
      benchU(bGround);
      g.uniform1f(bGround.u.uScroll, sy);
      g.uniform3f(bGround.u.uShadeCol, pal.shadeCol[0] * light.light[0], pal.shadeCol[1] * light.light[1], pal.shadeCol[2] * light.light[2]);
      g.uniform1f(bGround.u.uMark, mark ? 1 : 0);
      g.disable(g.BLEND);
      g.bindVertexArray(quadVao);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    g.disable(g.SCISSOR_TEST);
    bDrawList.length = 0;
    if (!atlasTex || off.brush || !chain) return;
    // the ground in view along the ride: from what still shows over the brow from beyond it, to what reaches up into
    // the window's foot from below it
    const gA = sy - quarter - riseMost - 8;
    const gB = sy + aOf(H) + riseMost + 8;
    const kLo = Math.max(K0, Math.floor((gA - tallest) / BAND) - 1);
    const kHi = Math.floor((gB + riseMost) / BAND) + 1;
    // (the chain is planted ahead in idle time, plantAhead; if the scroll has outrun it, as when the page is opened
    // part way down, what is missing is planted here and now)
    budget = 400;
    for (let kb = kLo; kb <= kHi; kb++) {
      const b = benchBand(kb);
      if (!b) {
        more = true;
        break;
      }
      if (!b.n || b.gMax < gA || b.gMin > gB) continue;
      const ck = benchChunk(b, kLo - 2, kHi + 2);
      if (ck) bDrawList.push(ck);
    }
    if (!bDrawList.length) return;
    benchU(bPlant);
    g.uniform4f(bPlant.u.uWind, wind.x, wind.g, wind.speed, windK);
    g.uniform2f(bPlant.u.uGround, mPerPx, mPerPx / DEPTH);
    g.uniform1f(bPlant.u.uT, clock);
    g.uniform1f(bPlant.u.uNow, puffClock());
    g.uniform4fv(bPlant.u.uPuff, puffs);
    g.uniform3f(bPlant.u.uLight, light.light[0], light.light[1], light.light[2]);
    g.uniform3f(bPlant.u.uAir, light.air[0], light.air[1], light.air[2]);
    g.uniform4f(bPlant.u.uHour, light.late, isStill ? 0 : 1.1, clock, mark ? 1 : 0);
    g.uniform3fv(bPlant.u.uShadeCol, pal.shadeCol);
    g.uniform4fv(bPlant.u.uShadeUV, shadeUV);
    g.uniform3f(bPlant.u.uShadePx, Math.max(1, shadeW), Math.max(1, shadeH), shadeW > 0 ? 1 : 0);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, profileTex);
    g.uniform1i(bPlant.u.uProfile, 1);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, atlasTex);
    g.uniform1i(bPlant.u.uAtlas, 0);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    for (let i = 0; i < bDrawList.length; i++) {
      const c = bDrawList[i];
      g.uniform1f(bPlant.u.uA0, c.key * BAND - sy);
      g.uniform1f(bPlant.u.uBandA, c.key * BAND);
      g.bindVertexArray(c.vao);
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, c.n);
      stat.bench += c.n;
    }
    stat.benchChunks = bDrawList.length;
  }

  function draw(now: number): void {
    const g = gl;
    if (!g) return;
    const sy = window.scrollY;
    const inWorld = sy + H > mistTop && sy < waterTop;
    const near = sy + H > mistTop - PRE * H && sy < waterTop + PRE * H;
    const show = near || !rangeReady;
    if (show !== shown) {
      shown = show;
      rangeCanvas.style.display = show ? 'block' : 'none';
      canvas.style.display = show ? 'block' : 'none';
      dirty = true;
    }
    if (inWorld !== wasInWorld) {
      wasInWorld = inWorld;
      if (inWorld) range?.wake();
    }
    // the rail's deeper inks while the world, not the mist, is under its words
    const mid = sy + 0.3 * H;
    const flag = inWorld && mid > mistTop + 0.45 * mistLen && mid < waterTop - 0.45 * footLen ? 'on' : 'off';
    if (flag !== flagged) {
      room.dataset.world = flagged = flag;
      wordsSoon();
    }
    if (!show) {
      if (easing) {
        light = lightTo;
        wind = windTo;
        easing = false;
      }
      return;
    }

    // one frame of the world to a frame of the screen: the room's loop and the world's own kick (a change of hour, a
    // band planted) may both ask within the same one, and the second would draw the same picture again
    const stamp = Number(document.timeline?.currentTime ?? now);
    if (!dirty && stamp === lastStamp && sy === lastSy) return;
    const isStill = still(reducedNow);
    const wasEasing = easing;
    ease(now);
    if (wordsStep(performance.now(), isStill)) more = true;
    if (!isStill && !Number.isFinite(pinClock) && lastNow) clock += Math.min(0.1, (now - lastNow) / 1000);
    lastNow = isStill ? 0 : now;
    const pr = Math.max(1, Math.min(2, window.devicePixelRatio || 1) * (gov.tier >= 3 ? 0.5 : gov.tier >= 2 ? 0.75 : 1));
    const w = Math.max(1, Math.round(W * pr));
    const h = Math.max(1, Math.round(H * pr));
    // a still frame is drawn once per scroll position; the lowest moving tier at 30 a second unless the page moves
    const same = !dirty && !wasEasing && sy === lastSy && w === cw && h === ch && generation === lastGen;
    if (same && (isStill || (gov.tier >= 3 && now - lastDrawn < 30))) return;
    lastSy = sy;
    lastGen = generation;
    lastDrawn = now;
    lastStamp = stamp;
    dirty = false;
    cw = w;
    ch = h;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    scale = cw / W;
    windK = isStill ? 0 : wind.strength;
    stat.pr = pr;
    stat.frames++;
    const timing = !!(timerExt && query && !queryBusy && stat.frames % 12 === 0);
    if (timing) g.beginQuery(timerExt!.TIME_ELAPSED_EXT, query!);
    g.viewport(0, 0, cw, ch);
    g.disable(g.SCISSOR_TEST);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    stat.inView = stat.bench = stat.benchChunks = 0;
    if (!bench) stat.instances = stat.chunks = 0;

    if (inWorld) {
      if (bench) {
        drawValley();
        if (!off.bench) drawBench(sy, isStill);
      } else drawPlane(sy, isStill);
    }

    // the mist, over everything: whole above the strip's foot (and from #water's top), thinning between
    if (!off.mist) {
      g.useProgram(mist.p);
      g.uniform2f(mist.u.uRes, cw, ch);
      g.uniform1f(mist.u.uScale, scale);
      g.uniform1f(mist.u.uScroll, sy);
      g.uniform4f(mist.u.uMist, mistTop, mistLen, waterTop, footLen);
      g.uniform3f(mist.u.uPale, pale[0], pale[1], pale[2]);
      g.uniform3f(mist.u.uDrift, MIST_DRIFT * wind.x * Math.min(2, wind.speed / 1.5), 0, 0.012);
      g.uniform1f(mist.u.uT, clock);
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.bindVertexArray(quadVao);
      mistBand(0, mistTop + mistLen - sy);
      mistBand(waterTop - footLen - sy, H);
      g.disable(g.SCISSOR_TEST);
    }
    g.bindVertexArray(null);
    if (timing) {
      g.endQuery(timerExt!.TIME_ELAPSED_EXT);
      queryBusy = true;
    } else if (queryBusy && query && g.getQueryParameter(query, g.QUERY_RESULT_AVAILABLE)) {
      stat.gpuMs = Number(g.getQueryParameter(query, g.QUERY_RESULT)) / 1e6;
      queryBusy = false;
    }
    if (more) {
      more = false;
      dirty = true;
      kick();
    }
  }

  registerRoomLayer('wyoming', {
    animate: true,
    // frames of its own only while some of the world shows and it may move
    wants: (st: LayerState) => !still(st.reducedMotion) && st.scrollY + st.vh > mistTop && st.scrollY < waterTop,
    mount(hosts: LayerHosts, st: LayerState) {
      if (!hosts.sky) return;
      room = hosts.room;
      host = hosts.sky;
      rangeCanvas = document.createElement('canvas');
      canvas = document.createElement('canvas');
      for (const c of [rangeCanvas, canvas]) {
        c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
        c.setAttribute('aria-hidden', 'true');
      }
      rangeCanvas.dataset.world = 'range';
      canvas.dataset.world = bench ? 'bench' : 'plane';
      canvas.width = canvas.height = 1;
      host.append(rangeCanvas, canvas);
      if (!initGl()) {
        rangeCanvas.remove();
        canvas.remove();
        return;
      }
      measure();
      range = createRange(rangeCanvas, { mode: 'ground', horizon, yaw, hfov: HFOV, exaggerate: 1, land: 'soft', finder: false, pull: false, drift: DRIFT, fps: 30, inkTarget: host, air: AIR, fine: true });
      void range.ready.then(() => {
        // a frame or two for its first picture, then it may rest while the world is off screen
        setTimeout(() => {
          rangeReady = true;
          dirty = true;
          wordsSoon();
          kick();
        }, 400);
      });
      reducedNow = st.reducedMotion;
      paleOf(st.ground.css || getComputedStyle(room).getPropertyValue('--day-ground'));
      const named = () => (room.dataset.active && o.times[room.dataset.active] !== undefined ? room.dataset.active : undefined);
      const first = Number.isFinite(pinT) ? pinT : (o.times[named() ?? ''] ?? firstRide());
      setInstant(first, named(), true);
      let settle = 0;
      new MutationObserver(() => {
        clearTimeout(settle);
        settle = window.setTimeout(() => {
          const id = named();
          if (id && !Number.isFinite(pinT)) setInstant(o.times[id], id, still(reducedNow));
        }, SETTLE_MS);
      }).observe(room, { attributes: true, attributeFilter: ['data-active'] });
      const again = () => requestAnimationFrame(() => {
        measure();
        wordsSoon();
        kick();
      });
      // the rail's words: read when the rail changes (its caption's text, its disclosure, a font arriving)
      const inner = room.querySelector<HTMLElement>('.rail__inner');
      if (inner) {
        new MutationObserver(wordsSoon).observe(inner, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['open', 'hidden', 'class', 'data-hover'] });
        inner.addEventListener('toggle', wordsSoon, true);
      }
      void document.fonts?.ready.then(wordsSoon);
      if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
      window.addEventListener('resize', again);
      window.addEventListener('load', again);
      if (bench && !off.gust) window.addEventListener('pointermove', onPointer, { passive: true });
      gov.onChange(() => {
        dirty = true;
        kick();
      });
      loadAtlas().catch((e) => console.warn('world: the sage atlas did not load; the ground is drawn without its brush.', e));
      draw(st.now);
      Object.assign(window as unknown as Record<string, unknown>, {
        __world: {
          range,
          puff,
          /** the bench's crowns in the window, as they stand at this scroll (window px): the foot, how far along the
           *  ground from the brow, the sprite's size and its rise above the foot, which sprite (1000 and up: conspicuous) */
          plants: () => {
            const out: { x: number; foot: number; a: number; w: number; h: number; rise: number; sprite: number }[] = [];
            const sy = window.scrollY;
            for (const c of bDrawList) {
              const b = benchBands.get(c.key);
              if (!b || c.gen !== generation) continue;
              for (let i = 0; i < b.n; i++) {
                const j = i * BFLOATS;
                const a = c.key * BAND + b.data[j + 1] - sy;
                const cl = Math.min(Math.abs(a), quarter);
                const foot = browY + rollR * (1 - Math.cos(cl / rollR)) + Math.max(0, Math.abs(a) - quarter);
                const rise = b.data[j + 9] * b.data[j + 3];
                const x = W / 2 + b.data[j];
                if (foot - rise > H || (a < 0 && foot - rise > browY) || x < -b.data[j + 2] || x > W + b.data[j + 2]) continue;
                out.push({ x, foot, a, w: b.data[j + 2], h: b.data[j + 3], rise, sprite: b.data[j + 18] });
              }
            }
            return out;
          },
          stats: () => {
            const ppd = W / HFOV;
            const peak = (name: string) => PEAKS.find((p) => p.name === name);
            const grand = peak('Grand Teton');
            const moran = peak('Mount Moran');
            const lay = range?.layout();
            return {
              ...stat,
              ride: bench ? 'bench' : 'plane',
              instances: Math.round(stat.instances),
              inView: Math.round(stat.inView),
              cover: Number(stat.cover.toFixed(3)),
              cellM,
              bandM: chunkM,
              benchBandsPlanted: benchBands.size,
              benchStalls: chain?.stalls ?? 0,
              crowns: crownSet.crowns.map((c) => `${c.id}:${c.weight.toFixed(2)}`),
              accents: crownSet.accents.map((c) => `${c.id}${c.yellow ? ' (yellow)' : ''}`),
              riseTop,
              riseMost,
              tallest,
              pxPerMetre: 1 / mPerPx,
              W,
              H,
              yaw,
              hfov: HFOV,
              horizon,
              horizonY: hy,
              rangeHorizonY: lay?.horizonY,
              browY,
              rollR,
              depth: DEPTH,
              eye,
              focal: f,
              zFoot,
              k,
              metresPerScreen: bench ? H * mPerPx / DEPTH : k * H,
              clock,
              instant: Number.isFinite(instant) ? new Date(instant).toISOString() : null,
              wind,
              light,
              atlas: atlasName,
              sprites: Object.fromEntries(Object.entries(kinds).map(([kind, list]) => [kind, list.map((s) => `${s.id}:${s.weight.toFixed(2)}`)])),
              puffs: puffNext,
              mistTop,
              mistEnd: mistTop + mistLen,
              footMistFrom: waterTop - footLen,
              waterTop,
              shown,
              railRight,
              grand: grand && { x: W / 2 + (grand.bearing_deg - yaw) * ppd, y: hy - grand.angle_deg * ppd, rightOfRail: W / 2 + (grand.bearing_deg - yaw) * ppd - railRight },
              moran: moran && { x: W / 2 + (moran.bearing_deg - yaw) * ppd, y: hy - moran.angle_deg * ppd },
              skylineUnderRail: range && railRight ? range.groundTopAt(0, railRight) : null,
              tier: gov.tier,
            };
          },
        },
      });
    },
    frame(st: LayerState) {
      reducedNow = st.reducedMotion;
      if (st.ground.css) paleOf(st.ground.css);
      draw(st.now);
    },
  });
}
