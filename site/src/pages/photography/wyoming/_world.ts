// The Wyoming room's world (October 7, 2026, third thread; docs/photography-run/rooms/wyoming-decisions.md, "The
// camera" and its amendment the same day, "the camera stands on a bench"): one fixed view from the saddle, looking
// west, standing under the page from the pen strip's foot to the top of #water.
//
// - The host is the room's fixed layer host ([data-layer-sky], components/room/layers.ts). Two canvases fill it:
//   under, the sky and the Tetons (lab/_wyoming-range.ts in its ground mode, heights at their true angle), which never
//   move; over it, one WebGL2 canvas with the ground, what grows on it and the mist.
// - THE BENCH (the default). The camera stands on a low sage bench above the valley floor, looking over its brow.
//   * The near ground, from the window's foot up to the brow line (BROW down the window), is the bench, drawn in
//     PARALLEL projection: no vanishing point, one scale (PX_PER_M CSS px to the metre across; along the ride a metre
//     of ground is DEPTH of that, as a long lens sees ground from about 30 degrees above). It is rigid to the page:
//     in its flat part a ground point moves exactly one pixel per pixel of scroll, straight up, with the photographs.
//     In its upper part it rolls over the brow like a drum of radius ROLL_R (_world-bench-glsl.ts has the curve), so
//     a bush slows as it nears the brow, and past it its foot goes down behind and it sinks out of sight. Nothing on
//     the bench ever moves sideways. Its ground coordinate along the ride is G = (scrollY + a) / (PX_PER_M DEPTH)
//     metres, a being px along the ground from the brow: page position P lies on the flat part where
//     a = P - scrollY - browY - R (1 - pi/2).
//   * Beyond the brow everything is far and holds still: the valley's flat in true perspective (the skeleton's plane,
//     its eye EYE_FAR_M up, no longer moved by the scroll), drawn from the brow line up to the horizon and running to
//     the feet of the range's tree line; the range; the sky. Wind and cloud move there on their own clocks.
//   * The brow is an edge made by what stands on it: the bench's own plants and grass as they cross it.
//   * Drawn in this order: the far flat and its brush; the bench's plants beyond the brow (far to near); the bench's
//     ground, opaque up to the brow, with its fringe of grass; dust; the bench's plants this side of the brow, far to
//     near; the mist.
// - ?ride=plane is the skeleton of the morning of October 7, kept for comparison: ONE perspective plane from the
//   window's foot to the range, rigid to the page at the foot (eye EYE_M, the horizon HORIZON down the window). A
//   ground point Z m ahead and X m right is at x = W/2 + f X / Z, y = horizonY + f EYE_M / Z; k = zFoot / (H -
//   horizonY) metres of ground pass per pixel of scroll; G = k (scrollY + H) + zFoot - Z. Its ground streams toward
//   the vanishing point, which is why it was set aside (see the decisions).
// - The plants: upright sprites from the sage atlas (/photos/_lab/wyoming/sage-atlas.webp and .json, cut from Jack's
//   photographs; never flipped, never stretched: one scale per plant), planted by a hash of the ground cell they
//   stand in: the same plant every time it is on screen. Chosen by weight (_world-plants.ts: ordinary rounded sage
//   mostly; trunked and leaning ones are rare), no sprite beside itself. The bench is BRUSH (the gate's amendment
//   of October 7): crowns in nearly every cell of ground, each nearer row hiding the lower part of the row behind,
//   about three quarters of the ground hidden; bare earth only in openings a metre or two across and on an
//   occasional narrow trail. A crown whose own foot is not in its cut-out stands on its lowest wide row, and where
//   no nearer crown hides that foot, dry bunchgrass stands in front of it. Bunchgrass is drawn (the atlas names
//   none): a sheet of bunches painted once and uploaded beside the atlas. A rabbitbrush in yellow flower is planted
//   one at a time, a couple of screens apart.
// - The earth on the bench is drawn in the shader as a function of (X, G) alone, in the colours the atlas measured
//   from his frames: pale dry soil in patches, straw, bleached and dark twigs, short dry blades, a few stones, darker
//   littered soil under each plant. Each plant's own silhouette is thrown on it along the sun's azimuth, as long as
//   its altitude makes it (a mask at half resolution, blended by the greater: overlapping shadows are one shadow).
// - The wind (the hour's modelled wind, ERA5 at the gate, for the photograph the rail names), brought down to brush
//   height: gust fronts in trains and lulls crossing the ground at that speed. Each plant bends in them (a curve:
//   feet planted, the upper third moving most, a sage about 6% of its height at most, grass three times that); its
//   outer foliage trembles only in a gust; in the stronger gusts a little dust runs downwind over the bare earth.
// - The pointer: moved over open ground on the bench (never over a photograph, the rail's words, a link, a control or
//   a pen strip) it sends a small gust out from that point of the ground: plants within about two metres bend away
//   and spring back in about 1.2 s, by the pointer's speed; nothing when it rests. It bends plants and does nothing
//   else to the picture.
// - The hour: the photograph the rail's caption names, once it has been named SETTLE_MS (as the rail's sun path);
//   the range crosses to it in about a second and the ground's light and shadows with it.
// - The mist is the "covered" join (wyoming-decisions.md, the joins): the page's own pale ground lying over the
//   world, a function of the PAGE position of each pixel: whole down to the pen strip's foot, thinning over MIST_TOP
//   of a window below it; whole again at #water's top (TEMPORARY, until the river is built).
// - Reduced motion, windows under 960 px, the governor's last tier: one still frame per scroll position, no wind, no
//   dust, no gust. Nothing is drawn while the world is off screen (both canvases are taken out of the page's
//   rendering, which also rests the range). Backing store at most min(devicePixelRatio, 2), three quarters of it on
//   tier 2, half on 3.
// Debug: ?world=off; ?ride=plane; ?brow=<0.6..0.9>; ?gust=off; ?wt=<seconds> pins the world's clock; ?wind=<from>,<kph>;
// ?hz=<0.5..0.7>; ?yaw=<deg>; ?anchor=<m> (ANCHOR_M, the plane); ?plane=off | ?brush=off | ?mist=off | ?bench=off |
// ?dust=off leave a part out; window.__world.stats(); __world.puff(x, y, strength) sends the pointer's gust from a
// window point. For checks: ?sparse=<n> plants one in n of the bench's plants and __world.plants() says where each
// stands; ?mark=1 draws the bench's crowns in one flat colour (to measure the ground they hide); ?stand=<0..1>.
import { governor } from '../../../components/room/governor';
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { createRange, localMs, PEAKS, type Range } from '../../lab/_wyoming-range';
import { sunAt } from '../../lab/_wyoming-range-sun';
import { BENCH_DUST_FS, BENCH_GROUND_FS, BENCH_MASK_FS, BENCH_MASK_VS, BENCH_PLANT_FS, BENCH_PLANT_VS, PUFFS } from './_world-bench-glsl';
import { BLIT_FS, BUSH_FS, BUSH_VS, FARFLAT_FS, GROUND_FS, MIST_FS, QUAD_VS, SHADOW_FS, SHADOW_VS } from './_world-glsl';
import { paintTufts, shapeOf, weightOf } from './_world-plants';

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
/** the brow line, as a share of the window's height from its top */
const BROW = 0.7;
/** CSS px to the metre across the bench, and how much of that a metre along the ride is */
const PX_PER_M = 87;
const DEPTH = 0.5;
/** the radius of the roll over the brow, CSS px */
const ROLL_R = 150;
/** The bench is brush, not bushes on a floor (the gate's amendment of October 7): crowns stand in nearly every cell
 *  of ground, BRUSH_P of them, a cell being ROW_SHARE of a crown's visible height deep on screen, so each nearer row
 *  hides the lower part of the row behind. Bare earth shows only in openings a metre or two across (where
 *  openField() is under OPEN_T) and on an occasional narrow trail. */
const BRUSH_P = 0.95;
const ROW_SHARE = 0.6;
const OPEN_T = 0.3;
/** the trail: its half width, m; how far it wanders either side of its line, m */
const TRAIL_HALF = 0.22;
const TRAIL_WANDER = 2.2;
/** a rabbitbrush in yellow flower is conspicuous: one to this much ground along the ride, m (two and a half screens
 *  at 1200 px), kept to the middle half of its stretch so no two are ever in view together */
const YELLOW_EVERY_M = 68;
/** ground is planted this far under the window's foot (a plant's top, a morning shadow), CSS px */
const BENCH_BELOW = 190;
/** about how deep one band of the bench is, m */
const BENCH_BAND_M = 2.1;
const BENCH_POOL = 22;
/** a plant whose own foot is not in its cut-out stands this far from the cut-out's lowest point (0) toward its lowest
 *  row that is still most of its width (1); what is left under that line is not drawn */
const STAND = 1;
const BFLOATS = 20;
/** the pointer's gust: none under MIN px/s, full at FULL; one at most every GAP s and STEP px */
const PUFF_MIN = 70;
const PUFF_FULL = 1100;
const PUFF_GAP = 0.085;
const PUFF_STEP = 9;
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
/** (the flat beyond the bench) a shorter air, so the valley stands back from the brow: 4% at the nearest brush */
const HAZE_BENCH_M = 2800;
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
const FAR_BENCH_M = 260;
const FADE_BENCH_M = 165;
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
/** and on the bench (the shader's `clump`) */
/** the bench's openings: bare earth where this is under OPEN_T (the shader's `clump` reads the same field) */
function openField(wx: number, wg: number): number {
  const x = 0.8 * wx + 0.6 * wg;
  const g = -0.6 * wx + 0.8 * wg;
  return 0.62 * vnoise(x / 1.5 + 13.7, g / 1.5 + 4.1) + 0.38 * vnoise(x / 0.7 + 2.3, g / 0.7 + 31.9);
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
  /** how often it is planted against an ordinary sage; its foot is cut or hidden (it stands in grass); its own foot
   *  is not in the cut-out at all (it stands on the lowest row still most of its width, and is drawn from there up);
   *  how wide it is where it stands, m */
  weight: number;
  cut: boolean;
  hidden: boolean;
  base: number;
  /** a rabbitbrush in yellow flower (by its own colour): conspicuous, planted one at a time */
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
  const brow = clamp(Number(qs.get('brow')) || BROW, horizon + 0.04, 0.9);
  const eye = bench ? EYE_FAR_M : EYE_M;
  const farM = bench ? FAR_BENCH_M : FAR_M;
  const fadeM = bench ? FADE_BENCH_M : FADE_M;
  const yaw = Number(qs.get('yaw')) || YAW;
  const anchor = qs.has('anchor') ? clamp(Number(qs.get('anchor')) || 0, 0, 1.5) : ANCHOR_M;
  const pinClock = qs.has('wt') ? Number(qs.get('wt')) || 0 : NaN;
  const pinWind = (qs.get('wind') ?? '').match(/^(-?[\d.]+),([\d.]+)$/);
  const pinT = qs.get('t') ? localMs(qs.get('t')!) : NaN;
  // (a check's aid: ?sparse=<n> plants one in n of the bench's plants, so each stands clear of the others)
  // (?stand=<0..1>: where a plant whose foot is hidden stands, from the atlas's lowest point, 0, to its lowest wide row, 1)
  const standK = qs.has('stand') ? clamp(Number(qs.get('stand')) || 0, 0, 1) : STAND;
  // (?mark=1 draws the bench's crowns in one flat colour, to measure how much of the ground they hide)
  const mark = qs.get('mark') === '1';
  const sparse = Math.max(1, Math.floor(Number(qs.get('sparse')) || 1));
  const off = { plane: qs.get('plane') === 'off', brush: qs.get('brush') === 'off', mist: qs.get('mist') === 'off', bench: qs.get('bench') === 'off', dust: qs.get('dust') === 'off', gust: qs.get('gust') === 'off' };
  const gov = governor();
  const tanHalf = Math.tan((HFOV / 2) * RAD);
  // the planting grid (set from the atlas's plants, layoutPlanting): the cell, the rows of cells in a band, the band's
  // depth, the cells either side of the view's axis (the view's half width at farM and a bush's width)
  let cellM = 0.9;
  let rows = 5;
  let chunkM = cellM * rows;
  let xHalf = 1;
  let maxInst = 1;
  // and the bench's own
  let bCell = 0.5;
  let bRows = 4;
  let bChunkM = bCell * bRows;
  let bxHalf = 1;
  let maxInstB = 1;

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
  const pxd = PX_PER_M * DEPTH;
  let mistTop = 1e9;
  let waterTop = 2e9;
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
  // the bench's crowns, dealt into five hands: a cell takes from the hand (i + 2j) mod 5, which none of its eight
  // neighbours shares, so no sprite stands next to itself; and the rabbitbrush in flower
  let hands: Table[] = [];
  let yellows: Sprite[] = [];
  let lowTufts: Sprite[] = [];
  let tallTufts: Sprite[] = [];
  let atlasTex: WebGLTexture | null = null;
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
  let bMask: Prog;
  let bDust: Prog;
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
  let bscratch = new Float32Array(0);
  let bsorted = new Float32Array(0);
  let border = new Uint32Array(0);
  const drawList: Chunk[] = [];
  const bDrawList: Chunk[] = [];
  const planted = new Map<number, Float32Array>();
  let stat = { instances: 0, inView: 0, chunks: 0, generated: 0, cover: 0, plantMs: 0, gpuMs: -1, frames: 0, pr: 1, bench: 0, benchChunks: 0, benchCover: 0, benchGenerated: 0 };
  let coverSum = 0;
  let bCoverSum = 0;
  let timerExt: { TIME_ELAPSED_EXT: number } | null = null;
  let query: WebGLQuery | null = null;
  let queryBusy = false;
  // the bench's mask (its plants' shadows and the soil under them), half the canvas's density
  let maskFbo: WebGLFramebuffer | null = null;
  let maskTex: WebGLTexture | null = null;
  let maskW = 0;
  let maskH = 0;
  // the flat beyond the bench as last drawn (its ground and the shadows on it: neither moves), and what it was drawn for
  let farFbo: WebGLFramebuffer | null = null;
  let farTex: WebGLTexture | null = null;
  let farW = 0;
  let farH = 0;
  let farKey = '';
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
    bush = program(BUSH_VS, BUSH_FS, [...inst, 'uFlat', 'uWind', 'uT', 'uFade', 'uTint', 'uAtlas']);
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
      const b = ['uRes', 'uScale', 'uBench', 'uBench2'];
      const w = ['uWind', 'uT', 'uNow', 'uPuff'];
      farflat = program(QUAD_VS, FARFLAT_FS, [...cam, 'uFlat', 'uFlatFar', 'uOff', 'uGrass', 'uEdge']);
      blit = program(QUAD_VS, BLIT_FS, ['uTex', 'uOrigin']);
      farFbo = g.createFramebuffer();
      farTex = g.createTexture();
      bGround = program(QUAD_VS, BENCH_GROUND_FS, [...b, 'uGb', 'uEarth', 'uStraw', 'uTwig', 'uLitter', 'uCrest', 'uLight', 'uAir', 'uSun', 'uShade', 'uMask', 'uMaskRect']);
      bPlant = program(BENCH_PLANT_VS, BENCH_PLANT_FS, [...b, ...w, 'uA0', 'uG0', 'uSide', 'uAtlas', 'uLight', 'uAir', 'uHour']);
      bMask = program(BENCH_MASK_VS, BENCH_MASK_FS, [...b, ...w, 'uA0', 'uG0', 'uMode', 'uSun', 'uPerp', 'uMaskRect', 'uAtlas']);
      bDust = program(QUAD_VS, BENCH_DUST_FS, [...b, ...w, 'uGb', 'uDust', 'uDustK']);
      pool(bchunks, BENCH_POOL, BFLOATS);
      maskFbo = g.createFramebuffer();
      maskTex = g.createTexture();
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
    for (const c of chunks) {
      g.bindBuffer(g.ARRAY_BUFFER, c.vbo);
      g.bufferData(g.ARRAY_BUFFER, scratch.byteLength, g.DYNAMIC_DRAW);
      c.key = NaN;
      c.gen = -1;
      c.n = 0;
    }
    coverSum = 0;
    stat.generated = 0;
    if (bench) {
      // a row of crowns is ROW_SHARE of a crown's visible height deep on screen (visible: above where it stands)
      const all = hands.flatMap((t) => t.list);
      const wall = all.reduce((a, sp) => a + sp.weight, 0) || 1;
      const seen = (all.reduce((a, sp) => a + sp.weight * sp.h * sp.foot[1], 0) / wall) * ((SIZE[0] + SIZE[1]) / 2);
      bCell = clamp((ROW_SHARE * seen) / DEPTH, 0.34, 0.6);
      bRows = Math.max(2, Math.round(BENCH_BAND_M / bCell));
      bChunkM = bCell * bRows;
      layoutBench();
    }
  }
  /** The bench's bands are as wide as the window (and a plant's width beyond it each side). */
  function layoutBench(): void {
    const half = Math.ceil((W / 2 / PX_PER_M + 1.8) / bCell);
    const need = Math.min(16383, Math.ceil(2 * half * bRows * 4.5));
    // (the trail keeps to the rail's strip of the window, where it can be seen)
    trailX0 = -(W / 2 - 190) / PX_PER_M;
    bxHalf = half;
    if (need > maxInstB || !bscratch.length) {
      maxInstB = need;
      bscratch = new Float32Array(maxInstB * BFLOATS);
      bsorted = new Float32Array(maxInstB * BFLOATS);
      border = new Uint32Array(maxInstB);
      const g = gl!;
      for (const c of bchunks) {
        g.bindBuffer(g.ARRAY_BUFFER, c.vbo);
        g.bufferData(g.ARRAY_BUFFER, bscratch.byteLength, g.DYNAMIC_DRAW);
      }
    }
    for (const c of bchunks) {
      c.key = NaN;
      c.gen = -1;
      c.n = 0;
    }
    bCoverSum = 0;
    stat.benchGenerated = 0;
  }

  // ---- the atlas: the sprites by kind, the earth's colours, the texture (premultiplied, with mipmaps); on the bench
  // the drawn grass beside it in the same texture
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
    const small = Math.min(1, 1024 / Math.max(aw, ah));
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
    // the bench's drawn grass goes under the atlas in the same texture, a gap between them
    const GAP = 32;
    const sageMean = (doc.sprites.find((s) => s.kind === 'sage')?.tone ?? [106, 102, 81]) as number[];
    const tufts = bench ? paintTufts(earth.dryGrass ?? EARTH.dryGrass, sageMean) : null;
    const tw = tufts ? Math.max(aw, tufts.canvas.width) : aw;
    const th = tufts ? ah + GAP + tufts.canvas.height : ah;
    const tex = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, tex);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (tufts) {
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, tw, th, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, bmp);
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, ah + GAP, g.RGBA, g.UNSIGNED_BYTE, tufts.canvas);
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    } else g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmp);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    bmp.close();
    for (const list of Object.values(kinds)) list.length = 0;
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
      const hidden = !!s.footHidden;
      // (the plane keeps every sprite on the foot the atlas names)
      const stand = bench && hidden;
      const named: [number, number] = [clamp((bx - x) / w, 0, 1), clamp((by - y) / h, 0.05, 1)];
      list.push({
        id: s.id,
        uv: [(x + 0.5) / tw, (y + 0.5) / th, (x + w - 0.5) / tw, (y + h - 0.5) / th],
        foot: stand ? [named[0] + (shape.baseX - named[0]) * standK, named[1] + (shape.baseY - named[1]) * standK] : named,
        w: s.widthFt * 0.3048,
        h: s.heightFt * 0.3048,
        tone,
        crown: meanOf(x, y, w, (by - y) * 0.45) ?? tone,
        weight: weightOf(s.id, s.rect, shape, s.widthFt, s.heightFt, hidden),
        cut: hidden || shape.cut,
        hidden,
        base: (stand ? shape.baseW : 0.4) * s.widthFt * 0.3048,
        yellow: s.kind === 'rabbitbrush' && (Math.max(...tone) - Math.min(...tone)) / Math.max(...tone, 0.01) > 0.42,
      });
    }
    if (!kinds.sage.length) throw new Error('sage-atlas.json names no sage');
    // (beyond the bench a rabbitbrush in flower is planted an eighth as often: a few yellow points in the valley)
    const quiet = (list: Sprite[]) => (bench ? list.map((sp) => (sp.yellow ? { ...sp, weight: sp.weight * 0.12 } : sp)) : list);
    tables = { sage: tableOf(kinds.sage), rabbitbrush: tableOf(quiet(kinds.rabbitbrush)), grass: tableOf(kinds.grass), forb: tableOf(kinds.forb) };
    // the bench's crowns: the sage, and the rabbitbrush not in flower (a tenth as often); small plants less often
    // (among crowns they are mostly hidden)
    const crowns = [...kinds.sage, ...kinds.rabbitbrush.filter((sp) => !sp.yellow).map((sp) => ({ ...sp, weight: sp.weight * 0.1 }))]
      .map((sp) => ({ ...sp, weight: sp.weight * clamp(sp.h / 0.34, 0.35, 1) }))
      .sort((a, b) => b.weight - a.weight);
    const nh = Math.max(1, Math.min(5, crowns.length));
    hands = Array.from({ length: nh }, (_, q) => tableOf(crowns.filter((_s, n) => n % nh === q)));
    yellows = kinds.rabbitbrush.filter((sp) => sp.yellow);
    lowTufts = [];
    tallTufts = [];
    for (const t of tufts?.cells ?? []) {
      const [x, y, w, h] = t.rect;
      const y0 = ah + GAP + y;
      (t.tall ? tallTufts : lowTufts).push({ id: 'tuft', uv: [(x + 0.5) / tw, (y0 + 0.5) / th, (x + w - 0.5) / tw, (y0 + h - 0.5) / th], foot: t.foot, w: t.w, h: t.h, tone: t.mean, crown: t.mean, weight: 1, cut: false, hidden: false, base: 0.2, yellow: false });
    }
    palette();
    layoutPlanting();
    atlasTex = tex;
    atlasName = `${doc.standin ? 'STAND-IN' : 'photographs'} (${doc.sprites.length} sprites, ${aw}x${ah})`;
    generation++;
    dirty = true;
    kick();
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
      const iMax = bench ? Math.min(xHalf, Math.ceil((tanHalf * Math.max(1, -j * cellM) + 1.6) / cellM)) : xHalf;
      for (let i = -iMax; i < iMax; i++) {
        const h1 = hashu(i, j);
        const h2 = hashu(i + 7919, j - 104729);
        const h3 = hashu(i - 15485863, j + 32452843);
        const x = (i + (h1 & 0xffff) / 65536) * cellM;
        const g = (j + (h1 >>> 16) / 65536) * cellM;
        const d = density(x, g);
        const p = SAGE_P[0] + (SAGE_P[1] - SAGE_P[0]) * smooth((d - 0.33) / 0.36);
        const roll = (h2 & 0xffff) / 65536;
        if (roll < p) put(kinds.sage, tables.sage, 0, x, g, h3);
        else if (lesser) {
          // between the sage: grass tufts mostly, a few rabbitbrush, a forb here and there
          const rest = (roll - p) / (1 - p);
          if (rest < 0.16 && kinds.grass.length) put(kinds.grass, tables.grass, 2, x, g, h3);
          else if (rest >= 0.16 && rest < 0.2 && kinds.rabbitbrush.length) put(kinds.rabbitbrush, tables.rabbitbrush, 1, x, g, h3);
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
    stat.generated++;
    coverSum += area;
    stat.cover = coverSum / (stat.generated * 2 * xHalf * cellM * chunkM);
    stat.plantMs = Math.max(stat.plantMs, performance.now() - t0);
  }

  // ---- the bench's planting: where the trail runs, where brush stands
  let trailX0 = -9;
  const trailX = (g: number) => trailX0 + 2 * TRAIL_WANDER * (vnoise(g / 16 + 3.3, 7.7) - 0.5) + 0.7 * Math.sin(g / 2.7);
  const trailOn = (g: number) => vnoise(g / 38 + 50.1, 2.2) > 0.56;
  const onTrail = (x: number, g: number) => trailOn(g) && Math.abs(x - trailX(g)) < TRAIL_HALF * (0.8 + 0.5 * vnoise(g / 3, 9.1));
  const u16 = (h: number) => (h & 0xffff) / 65536;
  const v16 = (h: number) => (h >>> 16) / 65536;
  /** the point of a cell of the bench, and whether a crown stands on it (a pure function of the cell) */
  const spot = { x: 0, g: 0 };
  function crownAt(i: number, j: number): boolean {
    const h1 = hashu(i + 911, j + 3571);
    spot.x = (i + u16(h1)) * bCell;
    spot.g = (j + v16(h1)) * bCell;
    if (onTrail(spot.x, spot.g)) return false;
    // (no opening beside the trail: the two together would be a floor)
    const beside = trailOn(spot.g) ? 1 - smooth((Math.abs(spot.x - trailX(spot.g)) - 0.6) / 1.2) : 0;
    const p = BRUSH_P * smooth((openField(spot.x, spot.g) + 0.2 * beside - (OPEN_T - 0.02)) / 0.06);
    return u16(hashu(i + 7919, j - 104729)) < p;
  }
  /** the one rabbitbrush in flower of the stretch of ground a row lies in: the cell it stands in */
  const yellowCell = { i: 0, j: 0, n: 0 };
  function yellowOf(j: number): void {
    const k = Math.floor((j * bCell) / YELLOW_EVERY_M);
    const h = hashu(k + 4409, 733);
    yellowCell.j = Math.floor(((k + 0.25 + 0.5 * u16(h)) * YELLOW_EVERY_M) / bCell);
    yellowCell.i = Math.floor(((v16(h) - 0.5) * 2 * Math.max(1, W / 2 / PX_PER_M - 1.5)) / bCell);
    yellowCell.n = hashu(k, 9001) >>> 3;
  }

  /** One band of the bench: crowns in nearly every cell (by weight, no sprite beside itself), openings and the trail
   *  left bare; dry bunchgrass standing in front of the foot of every crown that no nearer crown hides, and a little
   *  in the openings. */
  function plantBench(c: Chunk, key: number): void {
    const g0 = key * bChunkM;
    let n = 0;
    let area = 0;
    const put = (s: Sprite, kind: number, x: number, g: number, size: number, hh: number, flex: number, shade: number, underR: number, underK: number) => {
      if (n >= maxInstB || (sparse > 1 && (hashu(hh, 77) >>> 8) % sparse !== 0)) return;
      const i = n * BFLOATS;
      bscratch[i] = x;
      bscratch[i + 1] = g - g0;
      bscratch[i + 2] = s.w * size;
      bscratch[i + 3] = s.h * size;
      bscratch[i + 4] = s.uv[0];
      bscratch[i + 5] = s.uv[1];
      bscratch[i + 6] = s.uv[2];
      bscratch[i + 7] = s.uv[3];
      bscratch[i + 8] = s.foot[0];
      bscratch[i + 9] = s.foot[1];
      // (its own brightness, 6% either way)
      bscratch[i + 10] = 0.94 + 0.12 * ((hh >>> 22) / 1024);
      bscratch[i + 11] = (hh & 0xffff) / 65536;
      bscratch[i + 12] = s.tone[0];
      bscratch[i + 13] = s.tone[1];
      bscratch[i + 14] = s.tone[2];
      bscratch[i + 15] = kind;
      bscratch[i + 16] = flex;
      bscratch[i + 17] = shade;
      bscratch[i + 18] = underR;
      bscratch[i + 19] = underK;
      border[n] = ((Math.min(262143, Math.max(0, Math.floor(((g - g0) / bChunkM + 0.25) * 174762))) << 14) | n) >>> 0;
      n++;
    };
    const tuft = (x: number, g: number, hh: number, scale: number, tallShare: number) => {
      const tall = tallTufts.length > 0 && ((hh >>> 4) & 255) / 255 < tallShare;
      const list = tall ? tallTufts : lowTufts;
      if (!list.length) return;
      const s = list[(hh >>> 12) % list.length];
      const size = (0.72 + 0.4 * u16(hh >>> 3)) * scale;
      put(s, 4, x, g, size, hh, 3, 0.45, 0.16 * size, 0.4);
    };
    // grass in front of a plant's foot: all along it where nothing nearer hides it, less where something does
    const dress = (s: Sprite, x: number, g: number, size: number, i: number, j: number, nearer: number) => {
      const bw = s.base * size;
      const nt = !s.cut ? 0 : nearer >= 3 ? 0 : nearer >= 1 ? 2 : clamp(Math.round((bw * PX_PER_M) / 13), 2, 7);
      for (let t = 0; t < nt; t++) {
        const hh = hashu(i * 7 + t + 17, j * 5 - t);
        const at = (t + 0.15 + 0.7 * u16(hh >>> 9)) / nt - 0.5;
        tuft(x + at * 1.15 * bw, g + 0.03 + 0.035 * (t % 3), hh, 1, 0.08);
      }
    };
    for (let r = 0; r < bRows; r++) {
      const j = key * bRows + r;
      yellowOf(j);
      for (let i = -bxHalf; i < bxHalf; i++) {
        const h3 = hashu(i - 15485863, j + 32452843);
        const h4 = hashu(i + 2750159, j - 86028121);
        const stands = crownAt(i, j);
        const x = spot.x;
        const g = spot.g;
        const flower = yellows.length > 0 && i === yellowCell.i && j === yellowCell.j && !onTrail(x, g);
        if (stands || flower) {
          const s = flower ? yellows[yellowCell.n % yellows.length] : pick(hands[(((i + 2 * j) % 5) + 5) % hands.length], u16(h3));
          const size = SIZE[0] + (SIZE[1] - SIZE[0]) * (((h3 >>> 16) & 0x3ff) / 1024);
          const nearer = (crownAt(i - 1, j + 1) ? 1 : 0) + (crownAt(i, j + 1) ? 1 : 0) + (crownAt(i + 1, j + 1) ? 1 : 0);
          put(s, (flower ? 1 : 0) + (s.hidden ? 10 : 0), x, g, size, h3, flower ? 1.2 : 1, 1, 0.6 * s.w * size, 1);
          area += Math.PI * (0.4 * s.w * size) ** 2;
          dress(s, x, g, size, i, j, nearer);
        } else if (u16(h4) < (onTrail(x, g) ? 0.03 : 0.2)) tuft(x, g, h4, 0.6 + 0.4 * v16(h4), 0.15);
      }
    }
    border.subarray(0, n).sort();
    for (let i = 0; i < n; i++) {
      const src = (border[i] & 0x3fff) * BFLOATS;
      const dst = i * BFLOATS;
      for (let q = 0; q < BFLOATS; q++) bsorted[dst + q] = bscratch[src + q];
    }
    const gg = gl!;
    gg.bindBuffer(gg.ARRAY_BUFFER, c.vbo);
    gg.bufferSubData(gg.ARRAY_BUFFER, 0, bsorted, 0, n * BFLOATS);
    if (sparse > 1) {
      // (the check's aid keeps what it planted, to say where each plant stands)
      if (planted.size > 64) planted.clear();
      planted.set(key, bsorted.slice(0, n * BFLOATS));
    }
    c.key = key;
    c.gen = generation;
    c.n = n;
    stat.benchGenerated++;
    bCoverSum += area;
    stat.benchCover = bCoverSum / (stat.benchGenerated * 2 * bxHalf * bCell * bChunkM);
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
    const w0 = W;
    W = Math.max(1, host.clientWidth || window.innerWidth);
    H = Math.max(1, host.clientHeight || window.innerHeight);
    const sy = window.scrollY;
    const strip = room.querySelector<HTMLElement>('[data-slot="range"]');
    const water = room.querySelector<HTMLElement>('section#water');
    mistTop = strip ? strip.getBoundingClientRect().bottom + sy : H;
    waterTop = water ? water.getBoundingClientRect().top + sy : mistTop + 6 * H;
    railRight = W >= 960 ? (room.querySelector<HTMLElement>('.rail')?.getBoundingClientRect().right ?? 0) : 0;
    f = W / 2 / tanHalf;
    hy = H * horizon;
    zFoot = (f * eye) / (H - hy);
    k = bench ? 0 : (f * (EYE_M - anchor)) / ((H - hy) * (H - hy));
    browY = Math.round(H * brow);
    rollR = Math.min(ROLL_R, 0.5 * (H - browY));
    quarter = (rollR * Math.PI) / 2;
    if (bench && W !== w0 && atlasTex) {
      layoutBench();
      generation++;
    }
    dirty = true;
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
    // the bench: its soil (middle, darker, paler), straw, bleached wood, the soil under brush (a multiplier), what the
    // ground goes to at the brow, the ground in shadow (a multiplier), dust
    bEarth: new Float32Array(9),
    straw: new Float32Array(3),
    twig: new Float32Array(3),
    litter: new Float32Array([0.6, 0.555, 0.53]),
    crest: new Float32Array(3),
    shadeMul: new Float32Array(3),
    dust: new Float32Array(3),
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
    // (beyond the bench the merged brush is measured against the planted brush it takes over from, as drawn: the
    // crowns' mean is a little cooler than whole plants with their flowers and the grass among them)
    if (bench) near = near.map((v, i) => v * [1.02, 0.975, 0.87][i]);
    pal.flat.set([...near.map((v, i) => v + (grass[i] - v) * 0.3), ...near, ...near.map((v) => v * 0.82)]);
    pal.far.set(far);
    pal.grass.set(grass);
    pal.shade.set(rgb(earth.shadow, 0.6, EARTH.shadow));
    // the bench's soil is his frames' pale tan: the measured colours with their warmth drawn out half as much again
    // (the list's means hold litter and shade, which grey them; the soil itself is not grey), a little under their
    // full lightness so the brush stands on it quietly
    const warm = (c: number[], gain: number) => {
      const y = lum(c);
      return c.map((v, i) => clamp((y + (v - y) * 1.3) * gain * [1.006, 1, 0.985][i], 0, 1));
    };
    const mid = warm(rgb(earth.bare, 0.62, EARTH.bare), 0.93);
    pal.bEarth.set([...mid, ...warm(rgb(earth.bare, 0.3, EARTH.bare), 0.98), ...warm(rgb(earth.bare, 0.92, EARTH.bare), 0.93)]);
    // sunlit straw: the palest of the dry grass, lifted (the measured means hold the tufts' own shade)
    const top = rgb(earth.dryGrass, 1, EARTH.dryGrass);
    const straw = top.map((v, i) => clamp(v * [1.3, 1.27, 1.16][i] + 0.03, 0, 1));
    pal.straw.set(straw);
    pal.twig.set(warm(rgb(earth.bare, 1, EARTH.bare), 1.05).map((v) => v + (1 - v) * 0.3));
    pal.crest.set(straw.map((v, i) => v * 0.8 + (near[i] - v * 0.8) * 0.5));
    const sh = rgb(earth.shadow, 0.6, EARTH.shadow);
    const bare = rgb(earth.bare, 0.62, EARTH.bare);
    pal.shadeMul.set(sh.map((v, i) => 1 + (clamp(v / Math.max(bare[i], 0.05), 0.15, 0.9) - 1) * 0.86));
    pal.dust.set(warm(rgb(earth.bare, 0.95, EARTH.bare), 1.02));
  }
  palette();

  // ---- the pointer's gust: from a window point, if it lies on the bench
  function puff(x: number, y: number, strength: number): void {
    if (!bench || y < browY - 40) return;
    const i = (puffNext++ % PUFFS) * 4;
    puffs[i] = (x - W / 2) / PX_PER_M;
    puffs[i + 1] = (window.scrollY + aOf(Math.max(y, browY))) / pxd;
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
    if (bench) g.uniform4f(p.u.uFar, fadeM, farM, HAZE_BENCH_M, farM);
    else g.uniform4f(p.u.uFar, FLAT_FROM_M, FLAT_TO_M, HAZE_M, FAR_M);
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
  /** the bench's shared uniforms; `res`: the target's size in device px and its density */
  function benchU(p: Prog, rw: number, rh: number, sc: number): void {
    const g = gl!;
    g.useProgram(p.p);
    g.uniform2f(p.u.uRes, rw, rh);
    g.uniform1f(p.u.uScale, sc);
    g.uniform4f(p.u.uBench, W / 2, browY, rollR, PX_PER_M);
    g.uniform3f(p.u.uBench2, pxd, quarter, OPEN_T);
  }
  function windU(p: Prog, now: number): void {
    const g = gl!;
    g.uniform4f(p.u.uWind, wind.x, wind.g, wind.speed, windK);
    g.uniform1f(p.u.uT, clock);
    g.uniform1f(p.u.uNow, now);
    g.uniform4fv(p.u.uPuff, puffs);
  }
  function benchBands(p: Prog, sy: number): void {
    const g = gl!;
    for (let i = 0; i < bDrawList.length; i++) {
      const c = bDrawList[i];
      if (!c.n) continue;
      const g0 = c.key * bChunkM;
      g.uniform1f(p.u.uA0, g0 * pxd - sy);
      g.uniform1f(p.u.uG0, g0);
      g.bindVertexArray(c.vao);
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, c.n);
    }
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

  /** The plane (?ride=plane), or on the bench the flat beyond the brow: the ground, then its brush far to near.
   *  Beyond the bench the ground and the shadows on it never move, so they are drawn once into a picture that is
   *  kept (until the light, the window or the planting changes) and put back each frame; only the brush, which the
   *  wind bends, is drawn every frame. */
  function drawPlane(sy: number, isStill: boolean): void {
    const g = gl!;
    offG = bench ? 0 : zFoot + k * (sy + H);
    zNear = bench ? (f * eye) / (browY + FAR_UNDER - hy) : zFoot * NEAR;
    const brush = !!atlasTex && !off.brush;
    const c0 = Math.floor((offG - farM) / chunkM);
    const c1 = Math.floor((offG - zNear) / chunkM);
    let whole = true;
    drawList.length = 0;
    if (brush) {
      // (the flat beyond the bench is planted once, a few bands a frame, the nearest first)
      let made = 0;
      for (let c = c1; c >= c0; c--) {
        const have = chunkFor(c, c0, c1, false);
        const ck = have ?? (!bench || made < 4 ? chunkFor(c, c0, c1, true) : null);
        if (ck && !have) made++;
        if (ck) drawList.push(ck);
        else whole = false;
      }
      drawList.reverse();
      if (!whole) more = true;
    }
    const groundU = (p: Prog) => {
      cam(p);
      g.uniform3fv(p.u.uFlat, pal.flat);
      g.uniform3fv(p.u.uFlatFar, pal.far);
      g.uniform3fv(p.u.uGrass, pal.grass);
      g.uniform1f(p.u.uOff, offG);
      g.uniform2f(p.u.uEdge, (EDGE_DEG[0] * W) / HFOV, (EDGE_DEG[1] * W) / HFOV);
    };
    const shadows = () => {
      cam(shadow);
      g.uniform3f(shadow.u.uShade, pal.shade[0] * light.light[0], pal.shade[1] * light.light[1], pal.shade[2] * light.light[2]);
      g.uniform4f(shadow.u.uSun, light.sh[0], light.sh[1], light.sh[2], light.sh[3]);
      g.enable(g.BLEND);
      g.blendFuncSeparate(g.ONE, g.ONE_MINUS_SRC_ALPHA, g.ZERO, g.ONE);
      bands(shadow);
    };
    if (bench) {
      const top = Math.max(0, Math.floor(hy) - 2);
      const bot = browY + 1;
      if (!off.plane) {
        // the kept picture covers canvas rows rb .. rb + fh (device px from the canvas's foot)
        const rb = Math.floor((H - bot) * scale);
        const fh = Math.ceil((H - top) * scale) - rb;
        const key = [cw, ch, rb, fh, generation, brush, ...light.light, ...light.air, ...light.sh].join('|');
        g.activeTexture(g.TEXTURE0);
        g.bindTexture(g.TEXTURE_2D, farTex);
        if (key !== farKey) {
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
          // the canvas's own geometry, the picture's rows of it: the viewport is the whole canvas, moved down by rb
          g.viewport(0, -rb, cw, ch);
          g.disable(g.SCISSOR_TEST);
          g.clearColor(0, 0, 0, 0);
          g.clear(g.COLOR_BUFFER_BIT);
          groundU(farflat);
          g.uniform2f(farflat.u.uRes, cw, ch - rb);
          g.disable(g.BLEND);
          g.bindVertexArray(quadVao);
          g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
          if (brush) shadows();
          g.bindFramebuffer(g.FRAMEBUFFER, null);
          g.viewport(0, 0, cw, ch);
          g.bindTexture(g.TEXTURE_2D, farTex);
          // (kept only once every band has been planted and its shadow is in the picture)
          farKey = whole ? key : '';
        }
        if (rowsOnly(top, bot)) {
          g.useProgram(blit.p);
          g.uniform1i(blit.u.uTex, 0);
          g.uniform2f(blit.u.uOrigin, 0, rb);
          g.enable(g.BLEND);
          g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
          g.bindVertexArray(quadVao);
          g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        }
      }
      if (!rowsOnly(0, bot)) return;
    } else if (!off.plane) {
      groundU(ground);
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
      if (!bench && !off.plane) shadows();
      cam(bush);
      g.uniform3fv(bush.u.uFlat, pal.flat);
      g.uniform4f(bush.u.uWind, wind.x, wind.g, wind.speed, isStill ? 0 : wind.strength);
      g.uniform1f(bush.u.uT, clock);
      g.uniform2f(bush.u.uFade, fadeM, farM);
      g.uniform1f(bush.u.uTint, bench ? 0.3 : 0.9);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, atlasTex);
      g.uniform1i(bush.u.uAtlas, 0);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      bands(bush);
      for (let i = 0; i < drawList.length; i++) {
        const c = drawList[i];
        stat.instances += c.n;
        stat.inView += bench ? c.n : c.n * Math.min(1, (tanHalf * Math.max(zNear, offG - (c.key + 0.5) * chunkM)) / (xHalf * cellM));
      }
      stat.chunks = drawList.length;
      // one band ahead of the scroll either way, so a fling finds its ground already planted
      if (!bench) {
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
    g.disable(g.SCISSOR_TEST);
  }

  /** The bench: its plants beyond the brow, its ground, the dust, its plants this side. */
  function drawBench(sy: number, isStill: boolean): void {
    const g = gl!;
    const now = puffClock();
    const ready = !!atlasTex && !off.brush;
    bDrawList.length = 0;
    if (ready) {
      const gA = (sy - quarter - 6) / pxd;
      const gB = (sy + aOf(H) + BENCH_BELOW) / pxd;
      const c0 = Math.floor(gA / bChunkM);
      const c1 = Math.floor(gB / bChunkM);
      for (let c = c0; c <= c1; c++) {
        const ck = chunkIn(bchunks, plantBench, c, c0, c1, true);
        if (ck) bDrawList.push(ck);
      }
      // a band ahead either way
      for (let d = 1; d <= 3; d++) {
        if (!chunkIn(bchunks, plantBench, c1 + d, c0 - 3, c1 + 3, false)) {
          chunkIn(bchunks, plantBench, c1 + d, c0 - 3, c1 + 3, true);
          break;
        }
        if (!chunkIn(bchunks, plantBench, c0 - d, c0 - 3, c1 + 3, false)) {
          chunkIn(bchunks, plantBench, c0 - d, c0 - 3, c1 + 3, true);
          break;
        }
      }
      stat.benchChunks = bDrawList.length;
      for (const c of bDrawList) stat.bench += c.n;
    }
    // the mask: the plants' shadows (red) and the soil under them (green), each blended by the greater
    const maskTop = browY - 2;
    const mw = Math.max(1, Math.ceil(cw / 2));
    const mh = Math.max(1, Math.ceil(((H - maskTop) * scale) / 2));
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, maskTex);
    if (mw !== maskW || mh !== maskH) {
      maskW = mw;
      maskH = mh;
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, mw, mh, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.bindFramebuffer(g.FRAMEBUFFER, maskFbo);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, maskTex, 0);
    } else g.bindFramebuffer(g.FRAMEBUFFER, maskFbo);
    g.activeTexture(g.TEXTURE0);
    g.viewport(0, 0, mw, mh);
    g.disable(g.SCISSOR_TEST);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    if (ready) {
      benchU(bMask, mw, mh, scale / 2);
      windU(bMask, now);
      g.uniform3f(bMask.u.uMaskRect, W, maskTop, H - maskTop);
      // across the sun's way, its x kept positive so the silhouette is thrown as it stands
      const px = light.sh[1];
      const pg = -light.sh[0];
      const sgn = px < 0 ? -1 : 1;
      g.uniform4f(bMask.u.uSun, light.sh[0], light.sh[1], light.len, 0);
      g.uniform2f(bMask.u.uPerp, px * sgn, pg * sgn);
      g.bindTexture(g.TEXTURE_2D, atlasTex);
      g.uniform1i(bMask.u.uAtlas, 0);
      g.enable(g.BLEND);
      g.blendEquation(g.MAX);
      g.blendFunc(g.ONE, g.ONE);
      g.colorMask(true, false, false, false);
      g.uniform1f(bMask.u.uMode, 0);
      benchBands(bMask, sy);
      g.colorMask(false, true, false, false);
      g.uniform1f(bMask.u.uMode, 1);
      benchBands(bMask, sy);
      g.colorMask(true, true, true, true);
      g.blendEquation(g.FUNC_ADD);
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, cw, ch);

    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    const plants = (side: number) => {
      benchU(bPlant, cw, ch, scale);
      windU(bPlant, now);
      g.uniform1f(bPlant.u.uSide, side);
      g.uniform3f(bPlant.u.uLight, light.light[0], light.light[1], light.light[2]);
      g.uniform3f(bPlant.u.uAir, light.air[0], light.air[1], light.air[2]);
      g.uniform4f(bPlant.u.uHour, light.late, isStill ? 0 : 0.9, clock, mark ? 1 : 0);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, atlasTex);
      g.uniform1i(bPlant.u.uAtlas, 0);
      benchBands(bPlant, sy);
    };
    // what stands beyond the brow shows only above it
    if (ready && rowsOnly(0, browY)) plants(0);
    // the ground, opaque up to the brow, its fringe of blades over the brow line
    if (!off.plane && rowsOnly(browY - 16, H)) {
      benchU(bGround, cw, ch, scale);
      g.uniform1f(bGround.u.uGb, sy / pxd);
      g.uniform3fv(bGround.u.uEarth, pal.bEarth);
      g.uniform3fv(bGround.u.uStraw, pal.straw);
      g.uniform3fv(bGround.u.uTwig, pal.twig);
      g.uniform3fv(bGround.u.uLitter, pal.litter);
      g.uniform3fv(bGround.u.uCrest, pal.crest);
      g.uniform3f(bGround.u.uLight, light.light[0], light.light[1], light.light[2]);
      g.uniform3f(bGround.u.uAir, light.air[0], light.air[1], light.air[2]);
      g.uniform4f(bGround.u.uSun, light.sh[0], light.sh[1], light.sh[3] / 0.62, 0.76 * (light.sh[3] / 0.62));
      g.uniform3fv(bGround.u.uShade, pal.shadeMul);
      g.uniform3f(bGround.u.uMaskRect, W, maskTop, H - maskTop);
      g.activeTexture(g.TEXTURE1);
      g.bindTexture(g.TEXTURE_2D, maskTex);
      g.uniform1i(bGround.u.uMask, 1);
      g.activeTexture(g.TEXTURE0);
      g.bindVertexArray(quadVao);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      // dust, low over it
      if (!off.dust && windK > 0 && rowsOnly(browY, H)) {
        benchU(bDust, cw, ch, scale);
        windU(bDust, now);
        g.uniform1f(bDust.u.uGb, sy / pxd);
        g.uniform3f(bDust.u.uDust, pal.dust[0] * light.light[0], pal.dust[1] * light.light[1], pal.dust[2] * light.light[2]);
        g.uniform1f(bDust.u.uDustK, 1);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      }
    }
    g.disable(g.SCISSOR_TEST);
    if (ready) plants(1);
  }

  function draw(now: number): void {
    const g = gl;
    if (!g) return;
    const sy = window.scrollY;
    const mistLen = MIST_TOP * H;
    const footLen = MIST_FOOT * H;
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
    if (flag !== flagged) room.dataset.world = flagged = flag;
    if (!show) {
      if (easing) {
        light = lightTo;
        wind = windTo;
        easing = false;
      }
      return;
    }

    const isStill = still(reducedNow);
    const wasEasing = easing;
    ease(now);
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
    stat.instances = stat.inView = stat.chunks = stat.bench = stat.benchChunks = 0;

    if (inWorld) {
      drawPlane(sy, isStill);
      if (bench && !off.bench) drawBench(sy, isStill);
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
      range = createRange(rangeCanvas, { mode: 'ground', horizon, yaw, hfov: HFOV, exaggerate: 1, land: 'soft', finder: false, pull: false, drift: DRIFT, fps: 30, inkTarget: host, air: AIR });
      void range.ready.then(() => {
        // a frame or two for its first picture, then it may rest while the world is off screen
        setTimeout(() => {
          rangeReady = true;
          dirty = true;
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
        kick();
      });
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
          /** the bench's plants in the window this side of the brow, as they stand at this scroll: window px */
          plants: () => {
            const out: { x: number; foot: number; a: number; w: number; h: number; kind: number }[] = [];
            const sy = window.scrollY;
            for (const c of bDrawList) {
              if (c.gen !== generation) continue;
              const g0 = c.key * bChunkM;
              for (let i = 0; i < c.n; i++) {
                const q = planted.get(c.key);
                if (!q) break;
                const j = i * BFLOATS;
                const a = (g0 + q[j + 1]) * pxd - sy;
                if (a < 0) continue;
                const cl = Math.min(a, quarter);
                out.push({ x: W / 2 + q[j] * PX_PER_M, foot: browY + rollR * (1 - Math.cos(cl / rollR)) + Math.max(0, a - quarter), a, w: q[j + 2] * PX_PER_M, h: q[j + 3] * PX_PER_M, kind: q[j + 15] });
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
              benchCover: Number(stat.benchCover.toFixed(3)),
              cellM,
              bandM: chunkM,
              benchCellM: bCell,
              W,
              H,
              yaw,
              hfov: HFOV,
              horizon,
              horizonY: hy,
              rangeHorizonY: lay?.horizonY,
              browY,
              rollR,
              pxPerM: PX_PER_M,
              depth: DEPTH,
              eye,
              focal: f,
              zFoot,
              k,
              metresPerScreen: bench ? H / pxd : k * H,
              clock,
              instant: Number.isFinite(instant) ? new Date(instant).toISOString() : null,
              wind,
              light,
              atlas: atlasName,
              sprites: Object.fromEntries(Object.entries(kinds).map(([kind, list]) => [kind, list.map((s) => `${s.id}:${s.weight.toFixed(2)}${s.cut ? 'c' : ''}`)])),
              tufts: lowTufts.length + tallTufts.length,
              puffs: puffNext,
              mistTop,
              mistEnd: mistTop + MIST_TOP * H,
              footMistFrom: waterTop - MIST_FOOT * H,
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
