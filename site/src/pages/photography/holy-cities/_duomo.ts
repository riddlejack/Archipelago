// The Duomo, Florence: the passage into the section (out of the dark at the head of the bell tower's stair into a
// February afternoon; Brunelleschi's dome drawn in from its eight ribs and filling the screen, seen from the tower's
// top with a short telephoto through the wire of its cage) and the section's ground (the cathedral's marble cladding
// with the bell tower's shadow on it, and a band between the rows where the lantern is seen nearer). Mounted on the
// lab page, /lab/holy-cities-duomo, by mountDuomo(). The dome, drum and lantern: _duomo-model.ts. The sky, its cloud,
// the horizon and the cladding: _duomo-ground.ts.
//
// WHAT IS DRAWN FROM WHAT
//   The view. From the top of Giotto's bell tower toward the dome: the eye 1.7 m under the tower's cited top
//     (estimated), on the terrace's east side, 99 m from the dome's axis by the two OpenStreetMap footprints. The
//     dome's axis lies at bearing 73° from there, so the rib between the west and south-west sides comes almost
//     straight at the eye, as frame florence-20250215-004 has it. The lens is a short telephoto: the dome is 0.55 of
//     the focal length wide at its springing and is set to 72% of the scene's width (the window right of the rail).
//     From the foot of its round windows to the top of the cross the dome is then 1.5 times as tall as it is wide,
//     taller than the window: the view opens on the lantern and the upper dome and comes down the dome to the
//     drum's round windows as the page goes on (down the page is down the dome). While the dome is drawn in, the
//     whole of it is seen from farther back and the view closes in.
//   The dome. Eight sides (the nave's axis from the cathedral's footprint: 91.3°), eight white ribs on the corners,
//     tile between; 54.8 m across outside, springing 55 m up, a drum of 13 m with a round window in each side; the
//     corner profile a "quarto acuto" arc (radius three quarters of the span). Estimated from frames -004 and -006
//     against those figures: the ribs' width, their roll and how far they stand proud; the size of a tile (0.47 by
//     0.34 m) and that the tiles stand in columns; where the weathering lies (high on the dome, beside the ribs, in
//     runs under the openings, as -004 has it, but no tile here is a tile of the photograph's); the small openings
//     in the fields and their rims; the drum's round windows, their inlay and their depth; the panels; the brackets.
//     The courses dip toward the middle of each field after the "corda blanda" of the masonry's beds (cited); how
//     far the tiles follow it is estimated.
//   The gallery round the drum's top. Built on one side of eight only: "La decorazione con il ballatoio, visibile
//     solo sullo spicchio di sud-est" (SOURCES). The south-east side looks toward 136° and is turned away from the
//     tower, so none of it is drawn; the sides seen from here have the bare brown masonry with its row of projecting
//     stones that frame -006 shows.
//   The lantern. Eight sides, eight buttresses with scrolls, eight tall round-headed windows, a cone, a gilt ball and
//     a cross (cited). Every height and width inside it is read off frame -004, with the gallery's width (15 m,
//     from the arc) as the scale: estimated. The visitors on the gallery are in frame -004; here they walk.
//   The sun. _sun.ts (NOAA's equations) for the tower's place at the minute of the photograph: the passage is lit for
//     frame -003's minute (15:23 local, sun 21.3° up at 226.1°), the lantern's band for -004's (15:24). The sun stood
//     square to the south-west side (it looks toward 226.3°); the west and south sides took it at 45°; the north-west
//     and south-east sides were edge-on to it; the three northern and eastern sides were in shade. Each tile and
//     block takes its tone from the sun's angle on its own face, each rib throws its shadow on the field beside it
//     away from the sun, and each round window's reveal is lit on the side that faces the sun.
//   The cloud's shadow. Broad soft shapes that cross the dome's sunlit sides on their own clock and leave the
//     shaded sides as they were. Drawn: no record of that afternoon's cloud or wind is behind it.
//   The bell tower's shadow. From the tower's footprint and its cited height: at 15:23 the sun at 226.1° and 21.3°
//     threw the tower's shadow toward 46°, 217 m long on level ground. It lay on the west end of the cathedral's south
//     flank (the wall is 3 m from the tower), from 3 m to 34 m east of the façade's corner. By 15:52 (232.3°, 17.5°)
//     the edge on the flank had moved 4.6 m (15 ft) east. The section's ground is that marble and the shadow's east
//     edge on it: it creeps in toward the first photograph's minute as the wall arrives and from each photograph's
//     minute to the next's as the page goes on. Its soft edge is the sun's own width (0.53°) over the 26 to 30 m from
//     the tower's corner.
//   The cladding. White marble from Carrara, green from Prato, red from Siena (SOURCES). The pattern of piers, framed
//     panels, pointed blind arches and inlaid bands is after frames -006 and -003, not measured, and the green and red
//     are drawn much paler than the stone so that dark ink keeps its contrast on every tone.
//   The sky and the horizon. The sky's colours from frames -005 and -007, set paler than their exposure for the
//     ink's sake. The high cloud is after the wisps on frame -004's horizon; its drift is drawn. The hills and the
//     far town under them are after the background of frame -005: no hill or building in them is a real one, and
//     under them there is haze and nothing else (the cathedral's own roofs and the near town are left out).
//   The cage. The wire in front of the view is the cage at the tower's top that frame -005 is shot through: a square
//     mesh of bronze-coloured wire with heavier bars at intervals. A lens focused on the dome sees wire that close
//     as broad soft bands of the wire's own lit colour, so that is how it is drawn. The pointer is the lens put to
//     the wire: the bands melt away in a wide circle round it, and shift a little against the dome as it moves.
//   The stair. The dark at the passage's head and the opening of daylight are drawn: an arched opening and the last
//     treads below it. Nothing of the tower's real stair head is measured.
//
// SOURCES (read October 4, 2026)
//   Footprints, bearings and distances: OpenStreetMap, way 43768260 (Cattedrale di Santa Maria del Fiore) and way
//     251650632 (Campanile di Giotto), https://www.openstreetmap.org/way/43768260 and
//     https://www.openstreetmap.org/way/251650632 (read through https://api.openstreetmap.org/api/0.6/way/<id>/full.json).
//   The tower: "84.7 metres (277.9 ft) tall", "square in plan with 14.45 metre (47.41 ft) sides", "The top ... can be
//     reached by climbing 414 steps"; "white marble from Carrara, green marble from Prato and red marble from Siena":
//     Wikipedia, "Giotto's Campanile", https://en.wikipedia.org/wiki/Giotto%27s_Campanile .
//   The cathedral: "The exterior walls are faced in alternate vertical and horizontal bands of polychrome marble from
//     Carrara (white), Prato (green), Siena (red)"; "The height of the dome is 114.5 m (375.7 ft)"; the lantern
//     "octagonal ... with eight radiating buttresses and eight high arched windows", "a gilt copper ball and cross";
//     "the circular windows in the drum"; "The decorations of the drum gallery by Baccio d'Agnolo were never finished
//     after being disapproved of by Michelangelo": Wikipedia, "Florence Cathedral",
//     https://en.wikipedia.org/wiki/Florence_Cathedral .
//   The gallery's one side: "La decorazione con il ballatoio, visibile solo sullo spicchio di sud-est, fu progettata
//     tra il 1502 e il 1515 da Baccio d'Agnolo e Antonio da Sangallo il Vecchio": Italian Wikipedia, "Cattedrale di
//     Santa Maria del Fiore", https://it.wikipedia.org/wiki/Cattedrale_di_Santa_Maria_del_Fiore .
//   The dome: "il diametro massimo della cupola interna è di 45,5 metri, mentre quello dell'esterna è di 54,8"; "La
//     sua base d'imposta si trova a circa 55 metri dal suolo, la lanterna è alta 21 metri, il tamburo misura 13 metri";
//     "il profilo angolare esterno è un sesto di quarto acuto"; "un piano in cui si aprono otto grandi occhi"; the
//     ribs "convergono verso il serraglio"; the beds "seguivano una curva aperta verso l'alto, detta a corda blanda":
//     Italian Wikipedia, "Cupola del Brunelleschi", https://it.wikipedia.org/wiki/Cupola_del_Brunelleschi .
//   The sun: _sun.ts (NOAA Solar Calculator, https://gml.noaa.gov/grad/solcalc/calcdetails.html), checked there
//     against the US Naval Observatory for this place and afternoon.
//
// THE PASSAGE, by s = how far the top of its track has come up from the foot of the window, in screens (G: the
//   track's length, DUOMO_SCREENS):
//   under 0.25   dark: the head of the stair
//   0.25 to 1.25 daylight opens from above: an arched opening grows down and out, the stair's last treads under it,
//                the sky and its cloud in it first
//   0.6 to 1.15  the eight ribs rise from the springing as lines and meet at one point (the whole dome in the window)
//   1.0 to 1.42  the tones fill from the drum up
//   1.3 to 1.9   the view closes in on the lantern and the upper dome
//   1.45 to 1.82 the detail arrives: every tile, every block of the ribs, the lantern's parts, the people
//   1.95 to 2.75 the title's stretch, on the sky left of the lantern
//   2.65 to G-0.55 the view comes down the dome, slowly, to the drum's round windows; nothing over it
//   G-0.5        the cathedral's marble wall comes up from the window's foot with the page and covers the view
//   G            the first photograph's top meets the window's foot
//   Scroll decides how much is drawn in, where the view stands on the dome and where the wall stands; the cloud and
//   its shadow, the people, the tower's shadow and the wire's answer to the pointer run on the scene's own clock. The
//   same s gives the same picture from either side.
//
// HOW IT IS DRAWN
//   2D canvases in flat tone and line, each of at most 2.5 megapixels, each drawn once and then only moved, scaled or
//   faded by the compositor. The dome in full: bands one over another at 2 px per CSS px (four at 2000 by 1200). The
//   dome in flat tone: one canvas at 1 px, only while the dome draws in. The ribs as lines: SVG paths. The horizon:
//   one strip. The lantern's band: two. The wall: tiles that travel with the page, at 1.5 px. Redrawn while in view:
//   the cloud's shadow (half a px per CSS px, twenty times a second), the people on the gallery (a small canvas,
//   twelve times a second). The sky is a gradient, the cloud a picture made once and laid as a background, the wire
//   one canvas with a CSS mask at the pointer, the stair an SVG path, the tower's shadow a gradient multiplied onto
//   the wall, the pointer's warmth on the marble another.
//
// HOUSE RULES KEPT
//   Behind the photographs; nothing is drawn over one and the pointer does nothing over one. Idle when out of view or
//   when the tab is hidden; nothing is built until the passage is near. governor.ts tiers: 0 full, 1 to 3 fewer
//   pixels (1.5, 1.25, 1 to a CSS pixel), 4 the still frame. Reduced motion: the still frame (the picture complete
//   for its place in the page, cloud, its shadow and the people where they stand, the tower's shadow set at the
//   photograph's minute, the wire fainter, no pointer). Touch: the wire fainter, no pointer.
//   Debug: ?p=0..1 pins the passage, ?t=<seconds> the clock, ?photo=<id> the minute (the shadow, and the light on the
//   dome), ?tier=0..4. window.__duomo: state(), move(x, y), leave(), render().
import { governor } from '../../../components/room/governor';
import { sunPosition } from './_sun';
import { camera, domeBox, domeSpan, drawDome, drawLit, galleryPoint, oculusFoot, railing, ribPaths, sidesInSun, sunVector, project, EYE, RANGE, SPRING, PLATFORM, DRUM_FOOT, LANTERN_TOP, TOWER_AT, TOWER_H, type Cam, type Scene, type V3 } from './_duomo-model';
import { cloudTextureInParts, drawHorizon, drawWall, shadowTexture, skyCss, SHADOW_MUL, type Hole } from './_duomo-ground';
import type { LightContext, LightHandle } from './_light';
import { announce, lite } from './_titles';

/** The track's length in screens: the first photograph's top meets the window's foot at this s. */
export const DUOMO_SCREENS = 5;
/** The title's stretch, in screens. */
export const DUOMO_TITLE: [number, number] = [1.95, 2.75];
/** The sky left of the lantern is open under the title's lines until this many screens. */
const DUOMO_TITLE_CLEAR = 3.2;
/** The wall's top comes up this many screens before the photographs. */
export const DUOMO_WALL_LEAD = 0.5;
/** The photograph whose minute lights the passage, and the one whose minute lights the lantern's band. */
export const DUOMO_FIRST = 'florence-20250215-003';
export const DUOMO_LANTERN = 'florence-20250215-004';
/** The tower, as the colophon words it. */
export const TOWER = { feet: 277.9, metres: TOWER_H, steps: 414 } as const;
/** The dome's width at its springing as a share of the scene's width (the window right of the rail). */
export const DUOMO_SHARE = 0.72;

const BUDGET_PX = 2.5e6;
const TIER_PX = [2, 1.5, 1.25, 1, 2];
const T0 = 30;
const RAD = Math.PI / 180;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// --- the bell tower's shadow ------------------------------------------------------------------------------------------
// Metres east and north of 43.7731 N 11.2566 E, from the two OpenStreetMap footprints.
const TOWER_NW: [number, number] = [-80.4, -20.0];
const TOWER_SE: [number, number] = [-65.1, -35.6];
const FLANK: [[number, number], [number, number]] = [[-80.2, -16.6], [-3.0, -18.4]];
const RIDGE: [[number, number], [number, number]] = [[-80.0, 5.45], [-3.0, 3.7]];

/** Where a ray from `p` along the shadow's direction meets a line: metres along the line from its first point. */
function castOn(p: [number, number], azimuth: number, line: [[number, number], [number, number]]): number {
  const d = [-Math.sin(azimuth * RAD), -Math.cos(azimuth * RAD)];
  const [a, b] = line;
  const ex = b[0] - a[0], ey = b[1] - a[1];
  const den = d[0] * ey - d[1] * ex;
  const u = ((a[0] - p[0]) * -d[1] + (a[1] - p[1]) * d[0]) / -den;
  return u * Math.hypot(ex, ey);
}
/** The tower's shadow for a sun: its two edges on the south flank and at the nave's ridge (m east of the façade's
 *  corner and line), its bearing and its length on level ground (m). */
export function towerShadow(azimuth: number, altitude: number) {
  return {
    bearing: (azimuth + 180) % 360,
    length: TOWER_H / Math.tan(altitude * RAD),
    flankWest: castOn(TOWER_NW, azimuth, FLANK),
    flankEast: castOn(TOWER_SE, azimuth, FLANK),
    ridgeWest: castOn(TOWER_NW, azimuth, RIDGE),
    ridgeEast: castOn(TOWER_SE, azimuth, RIDGE),
  };
}

export interface Rect { left: number; top: number; right: number; bottom: number }
export interface DuomoSun { utc: string; azimuth: number; altitude: number }
export interface DuomoOptions {
  /** How far the top of the passage's track has come up from the foot of the window, in screens. */
  screens: () => number;
  /** The photograph in view, or null before any is. */
  photo: () => string | null;
  /** The photographs' rectangles in the window (CSS px): the pointer does nothing there. */
  clear: () => Rect[];
  /** The title's box in the window while it shows, or null (not used: the wire is soft enough to pass behind words). */
  title?: () => Rect | null;
  /** Each photograph's corrected instant and sun (from _sun-table.ts at page build). */
  suns: Record<string, DuomoSun>;
  /** The section's ground in the window (CSS px): the wall's top edge and its foot. */
  ground: () => { top: number; bottom: number };
  /** The open bands between rows of photographs, in the window (CSS px): the lantern is seen in each. */
  bands?: () => Rect[];
  /** The rail's width (CSS px): the dome keeps to the right of it. Left out: the room's own (15vw, 240 to 300 px). */
  rail?: () => number;
  /** False while the passage and the section are out of view: everything idles. */
  active?: () => boolean;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
  /** False while nothing of the scene may move yet (the room: 21 April is still on screen and the daylight has not
   *  opened): the waiting paintings are done, one a frame, and then no loop runs. Default: it runs while active. */
  run?: () => boolean;
  /** The room: the scene comes out of whatever is under it. The host has no ground of its own, and the stair's dark
   *  comes on over what is beneath between these two places of s (the view is cut to the opening until then). */
  emerge?: [number, number];
  /** The room: the rail's column (its width, CSS px) stays in the stair's dark until `through()` says the room has
   *  changed to its dark inks; then the dark leaves the column at once, on its own clock. */
  column?: () => number;
  through?: () => boolean;
}
export interface DuomoHandle {
  /** whether its animation loop is running */
  looping: () => boolean;
  /** ask for a frame (something the scene watches has changed) */
  wake: () => void;
  render: () => void;
  relayout: () => void;
  state: () => Record<string, unknown>;
  move: (x: number, y: number) => void;
  leave: () => void;
  destroy: () => void;
}

interface Box { left: number; top: number; right: number; bottom: number }
interface Strips { holder: HTMLDivElement; box: Box; els: HTMLCanvasElement[]; heights: number[] }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: Element, style: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.style.cssText = style;
  parent.appendChild(e);
  return e;
}

/** Canvases of at most 2.5 megapixels each, one over another, covering a box. */
function makeStrips(parent: Element, box: Box, px: number): Strips {
  const bw = Math.max(1, Math.ceil(box.right - box.left)), bh = Math.max(1, Math.ceil(box.bottom - box.top));
  const n = Math.max(1, Math.ceil((bw * bh * px * px) / BUDGET_PX));
  const sh = Math.ceil(bh / n);
  const holder = el('div', parent, `position:absolute;left:${box.left}px;top:${box.top}px;width:${bw}px;height:${bh}px;`);
  const els: HTMLCanvasElement[] = [], heights: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = Math.min(sh, bh - i * sh);
    const c = el('canvas', holder, `position:absolute;left:0;top:${i * sh}px;width:${bw}px;height:${h}px;`);
    c.width = Math.round(bw * px);
    c.height = Math.round(h * px);
    els.push(c);
    heights.push(h);
  }
  return { holder, box, els, heights };
}

interface Walker { a: number; v: number; coat: string; phase: number; hair: string; tall: number }

export function mountDuomo(host: HTMLElement, opts: DuomoOptions): DuomoHandle {
  const q = new URLSearchParams(location.search);
  const pinP = q.has('p') ? clamp(Number(q.get('p'))) : null;
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const pinPhoto = q.get('photo');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || lite(); // a phone: the still
  const hovers = matchMedia('(hover: hover)').matches;
  const gov = governor();
  const G = DUOMO_SCREENS;

  host.style.overflow = 'hidden';
  host.style.contain = 'strict';
  if (!opts.emerge) host.style.background = '#0d0b09';
  // the wide view: everything in it is placed in the picture's own px and the whole is moved and scaled as one
  const sceneA = el('div', host, 'position:absolute;inset:0;overflow:hidden;');
  const view = el('div', sceneA, 'position:absolute;left:0;top:0;will-change:transform;');
  const bandHolder = el('div', host, 'position:absolute;left:0;top:0;width:100%;overflow:hidden;display:none;');
  const bandView = el('div', bandHolder, 'position:absolute;left:0;top:0;will-change:transform;');
  const meshWrap = el('div', host, 'position:absolute;inset:0;overflow:hidden;pointer-events:none;');
  const mesh = el('canvas', meshWrap, 'position:absolute;will-change:transform;');
  const NS = 'http://www.w3.org/2000/svg';
  const stair = document.createElementNS(NS, 'svg');
  stair.setAttribute('aria-hidden', 'true');
  stair.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  host.appendChild(stair);
  const stairDark = document.createElementNS(NS, 'path');
  stairDark.setAttribute('fill', '#0d0b09');
  stairDark.setAttribute('fill-rule', 'evenodd');
  const stairJamb = document.createElementNS(NS, 'path');
  const stairTreads = document.createElementNS(NS, 'g');
  const stairCol = document.createElementNS(NS, 'path');
  stairCol.setAttribute('fill', '#0d0b09');
  stair.append(stairDark, stairJamb, stairTreads, stairCol);
  /** The rail's column out of the dark, 0 to 1 (see DuomoOptions.column). */
  let thruK = opts.through ? (opts.through() ? 1 : 0) : 1;
  const COLUMN_MS = 180;
  const bloom = el('div', host, 'position:absolute;inset:0;mix-blend-mode:screen;pointer-events:none;');
  const wall = el('div', host, 'position:absolute;left:0;top:0;width:100%;height:0;isolation:isolate;will-change:transform;');
  const wallTiles = el('div', wall, 'position:absolute;inset:0;');
  const wallShade = el('div', wall, 'position:absolute;inset:0;overflow:visible;');
  const wallPools = el('div', wall, 'position:absolute;inset:0;');

  let W = 0, H = 0, px = 2, tier = gov.tier, built = false;
  let rail = 0, PH = 0, k0 = 1, share = 0;
  let camA: Cam = camera(1, 0, 0), camB: Cam = camera(1, 0, 0);
  let boxA: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  let cloudA: HTMLDivElement | null = null, cloudB: HTMLDivElement | null = null;
  let cloudW = 1, cloudUrl = '';
  // The cloud's picture is made ahead of the passage, a few rows at a time while the page is idle, and encoded off
  // the main thread: made in one piece as the passage came near it was a frame of about 230 ms (scrollprof, first
  // pass, y 39600).
  const cloudParts = cloudTextureInParts(1280, 480, 3);
  let cloudAhead = false;
  const idle = (fn: () => void): void => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 2000 });
    else setTimeout(fn, 60);
  };
  const cloudStep = () => {
    if (cloudAhead) return;
    const until = performance.now() + 4;
    let more = true;
    while (more && performance.now() < until) more = cloudParts.rows(4);
    if (more) { idle(cloudStep); return; }
    cloudAhead = true;
    cloudParts.canvas().toBlob((b) => {
      if (b && !cloudUrl) cloudUrl = URL.createObjectURL(b);
    }, 'image/png');
  };
  window.setTimeout(() => idle(cloudStep), 1500);
  let lines: SVGSVGElement | null = null, linePaths: SVGPathElement[] = [];
  let flat: HTMLCanvasElement | null = null, detail: Strips | null = null;
  let shade: HTMLCanvasElement | null = null, litMask: HTMLCanvasElement | null = null, shadeTex: HTMLCanvasElement | null = null;
  let shadeScale = 0.5;
  let life: HTMLCanvasElement | null = null;
  let bandH = 0, bandBuilt = 0, bandPH = 0;
  let lifeB: HTMLCanvasElement | null = null, lanternB: Strips | null = null;
  let lifeBox: Box = { left: 0, top: 0, right: 0, bottom: 0 }, lifeBoxB: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  let ppm = 56, wallPx = 1.5;
  const tiles = new Map<string, HTMLCanvasElement>();
  let tileW = 1000, tileCols = 2;
  const TILE_H = 600;
  let holes: Hole[] = [];
  let holesKey = '';
  let shades: HTMLDivElement[] = [];
  let pools: { top: number; el: HTMLDivElement }[] = [];
  let wallH = 0;
  /** Paintings waiting their turn: one a frame, so that no frame carries them all. */
  const jobs: (() => void)[] = [];

  const sunOf = (id: string): DuomoSun => opts.suns[pinPhoto && opts.suns[pinPhoto] ? pinPhoto : id] ?? opts.suns[DUOMO_FIRST] ?? { utc: '2025-02-15T14:23:01Z', azimuth: 226.2, altitude: 21.3 };
  const sunVec = (id: string): V3 => {
    const s = sunOf(id);
    return sunVector(s.azimuth, s.altitude);
  };

  // the people on the lantern's gallery (frame -004 has them at the rail, small and dark against the marble)
  const walkers: Walker[] = [];
  const COATS = ['#24232a', '#3a2326', '#27303c', '#2c3329', '#4a3a2a', '#35323a', '#5c5850', '#3a2633', '#1e2228', '#6a2f2a'];
  const HAIR = ['#1c1614', '#2a1f18', '#6a5238', '#b8a88c', '#2a2a30'];
  for (let i = 0; i < 46; i++) walkers.push({ a: hash(i, 1) * 2 * Math.PI, v: (hash(i, 2) < 0.5 ? -1 : 1) * (0.01 + 0.022 * hash(i, 3)), coat: COATS[Math.floor(hash(i, 4) * COATS.length)], phase: hash(i, 5) * 40, hair: HAIR[Math.floor(hash(i, 6) * HAIR.length)], tall: 0.9 + 0.16 * hash(i, 7) });

  // --- layout ---------------------------------------------------------------------------------------------------------

  function clearScene(): void {
    view.replaceChildren();
    bandView.replaceChildren();
    jobs.length = 0;
    lines = null;
    linePaths = [];
    flat = null;
    detail = lanternB = null;
    cloudA = cloudB = null;
    shade = litMask = null;
    life = lifeB = null;
    bandBuilt = 0;
    for (const c of tiles.values()) c.remove();
    tiles.clear();
    holesKey = '';
  }

  function paintStrips(st: Strips, fn: (s: Scene) => void, cam: Cam, photo: string, extra: Partial<Scene> = {}): void {
    let y = st.box.top;
    st.els.forEach((c, i) => {
      const y0 = y, y1 = y + st.heights[i];
      jobs.push(() => {
        if (!c.isConnected) return;
        const ctx = c.getContext('2d')!;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.setTransform(px, 0, 0, px, -st.box.left * px, -y0 * px);
        fn({ ...sceneOf(ctx, cam, photo, true), y0, y1, ...extra });
      });
      y = y1;
    });
  }

  function layout(): void {
    W = host.clientWidth;
    H = host.clientHeight;
    if (!W || !H) return;
    built = true;
    tier = gov.tier;
    px = Math.min(Math.max(1, devicePixelRatio || 1), TIER_PX[tier]);
    clearScene();
    // the lens: the dome's springing 72% of the scene's width; in a window too tall for that, long enough that the
    // dome from its round windows' feet to its cross is taller than the window
    rail = W < 900 ? 0 : (opts.rail?.() ?? clamp(0.15 * W, 240, 300));
    const sceneW = W - rail;
    const span = domeSpan(), up = (LANTERN_TOP - EYE[2]) / RANGE, down = oculusFoot();
    // (a phone: the dome fills the window's width and there is no sky beside the lantern for the title, so the sky is
    // kept above it: the cross stands 46% of the way down the window, the title on the sky over it)
    const pad = (W < 700 ? 0.46 : 0.035) * H, foot = 0.012 * H;
    let f = (DUOMO_SHARE * sceneW) / span;
    if (pad + f * (up + down) + foot < 1.04 * H) f = (1.04 * H - pad - foot) / (up + down);
    share = (f * span) / sceneW;
    const cx = rail + sceneW * 0.5;
    const hy = pad + f * up;
    camA = camera(f, cx, hy);
    PH = Math.ceil(hy + f * down + foot);
    k0 = Math.min(1, H / PH);
    view.style.width = `${W}px`;
    view.style.height = `${PH}px`;
    view.style.transformOrigin = `${cx}px 0`;
    // what of the picture the window can show at its farthest
    const xL = Math.floor(cx - cx / k0) - 4, xR = Math.ceil(cx + (W - cx) / k0) + 4;
    el('div', view, `position:absolute;left:${xL}px;top:0;width:${xR - xL}px;height:${PH}px;background:${skyCss(camA)};`);
    // the cloud: a picture made once, laid twice over and drifting
    if (!cloudUrl) {
      // (not made ahead in time, the page having been opened here or jumped here: all at once)
      cloudAhead = true;
      cloudUrl = cloudParts.canvas().toDataURL('image/png');
    }
    const cloudH = Math.max(120, Math.round(hy - 0.02 * f));
    cloudW = Math.round(Math.max(2.2 * W, cloudH * 3.4));
    cloudA = el('div', view, `position:absolute;left:${xL}px;top:0;width:${xR - xL + cloudW}px;height:${cloudH}px;background:url(${cloudUrl}) 0 0 / ${cloudW}px ${cloudH}px repeat-x;will-change:transform;`);
    // the horizon: one strip about the eye's level
    const hTop = Math.floor(hy - 0.1 * f), hBot = Math.ceil(hy + 0.125 * f);
    const hScale = Math.min(px, 1.5, Math.sqrt(2.4e6 / ((xR - xL) * (hBot - hTop))));
    const horizon = el('canvas', view, `position:absolute;left:${xL}px;top:${hTop}px;width:${xR - xL}px;height:${hBot - hTop}px;`);
    horizon.width = Math.round((xR - xL) * hScale);
    horizon.height = Math.round((hBot - hTop) * hScale);
    jobs.push(() => {
      const ctx = horizon.getContext('2d')!;
      ctx.setTransform(hScale, 0, 0, hScale, -xL * hScale, -hTop * hScale);
      drawHorizon(ctx, camA, xL, xR);
    });
    // the dome
    const b = domeBox(camA, DRUM_FOOT - 16);
    boxA = { left: Math.max(xL, Math.floor(b.left)), top: Math.max(0, Math.floor(b.top)), right: Math.min(xR, Math.ceil(b.right)), bottom: PH };
    const bw = boxA.right - boxA.left, bh = boxA.bottom - boxA.top;
    // the ribs as lines
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `${boxA.left} ${boxA.top} ${bw} ${bh}`);
    svg.style.cssText = `position:absolute;left:${boxA.left}px;top:${boxA.top}px;width:${bw}px;height:${bh}px;overflow:visible;display:none;`;
    const rp = ribPaths(camA);
    linePaths = [];
    const addPath = (pts: [number, number][], stroke: string, width: number, grows: boolean) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', pts.map((v, i) => `${i ? 'L' : 'M'}${v[0].toFixed(1)} ${v[1].toFixed(1)}`).join(''));
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', stroke);
      p.setAttribute('stroke-width', String(width));
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      if (grows) {
        p.setAttribute('pathLength', '1');
        linePaths.push(p);
      }
      svg.appendChild(p);
    };
    addPath(rp.springing, 'rgba(46,30,24,0.7)', 2.2, false);
    for (const far of [true, false]) {
      for (const r of rp.ribs) {
        if (r.far !== far) continue;
        addPath(r.pts, `rgba(46,30,24,${far ? 0.4 : 0.85})`, far ? 3.6 : 7.4, true);
        addPath(r.pts, far ? 'rgba(250,246,236,0.85)' : 'rgb(252,248,238)', far ? 1.9 : 4.6, true);
      }
    }
    view.appendChild(svg);
    lines = svg;
    // the flat tones, at one px to a CSS px (they stand only while the dome draws in)
    const fScale = Math.min(1, Math.sqrt(2.4e6 / (bw * bh)));
    flat = el('canvas', view, `position:absolute;left:${boxA.left}px;top:${boxA.top}px;width:${bw}px;height:${bh}px;display:none;`);
    flat.width = Math.round(bw * fScale);
    flat.height = Math.round(bh * fScale);
    const flatEl = flat;
    jobs.push(() => {
      const ctx = flatEl.getContext('2d')!;
      ctx.setTransform(fScale, 0, 0, fScale, -boxA.left * fScale, -boxA.top * fScale);
      drawDome(sceneOf(ctx, camA, DUOMO_FIRST, false));
    });
    // the dome in full
    detail = makeStrips(view, boxA, px);
    paintStrips(detail, drawDome, camA, DUOMO_FIRST);
    // the cloud's shadow on it
    shadeScale = Math.min(0.5, Math.sqrt(1.0e6 / (bw * bh)));
    shade = el('canvas', view, `position:absolute;left:${boxA.left}px;top:${boxA.top}px;width:${bw}px;height:${bh}px;opacity:0.62;`);
    shade.width = Math.round(bw * shadeScale);
    shade.height = Math.round(bh * shadeScale);
    litMask = document.createElement('canvas');
    litMask.width = shade.width;
    litMask.height = shade.height;
    const maskEl = litMask;
    jobs.push(() => {
      const ctx = maskEl.getContext('2d')!;
      ctx.setTransform(shadeScale, 0, 0, shadeScale, -boxA.left * shadeScale, -boxA.top * shadeScale);
      drawLit(ctx, camA, sunVec(DUOMO_FIRST));
      last.shade = -1;
    });
    if (!shadeTex) shadeTex = shadowTexture(256, 4);
    // the people's canvas: a small box round the gallery
    lifeBox = galleryBox(camA);
    life = el('canvas', view, 'position:absolute;');
    sizeCanvas(life, lifeBox, px);
    // the wire
    buildMesh();
    // the wall
    ppm = 0.028 * Math.max(W, 900);
    wallPx = Math.min(px, 1.5);
    tileCols = Math.max(1, Math.ceil((W * TILE_H * wallPx * wallPx) / BUDGET_PX));
    tileW = Math.ceil(W / tileCols);
    stair.setAttribute('viewBox', `0 0 ${W} ${H}`);
    last.s = NaN;
    last.lifeA = last.lifeB = last.shade = -1;
  }

  function sceneOf(ctx: CanvasRenderingContext2D, cam: Cam, photo: string, full: boolean): Scene {
    return { ctx, cam, sun: sunVec(photo), detail: full, line: clamp(cam.f / 2200, 0.8, 1.5) };
  }
  function sizeCanvas(c: HTMLCanvasElement, box: Box, scale: number): void {
    c.style.left = `${box.left}px`;
    c.style.top = `${box.top}px`;
    c.style.width = `${box.right - box.left}px`;
    c.style.height = `${box.bottom - box.top}px`;
    c.width = Math.round((box.right - box.left) * scale);
    c.height = Math.round((box.bottom - box.top) * scale);
  }
  function galleryBox(cam: Cam): Box {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (let i = 0; i < 24; i++) {
      const g = galleryPoint(cam, (i / 24) * 2 * Math.PI);
      l = Math.min(l, g.x - 1.4 * g.m);
      r = Math.max(r, g.x + 1.4 * g.m);
      t = Math.min(t, g.y - 2.2 * g.m);
      b = Math.max(b, g.y + 0.5 * g.m);
    }
    return { left: Math.floor(l), top: Math.floor(t), right: Math.ceil(r), bottom: Math.ceil(b) };
  }
  /** The lantern's band: the same eye, a longer lens; the lantern is taller than the band, and the view comes down
   *  it as the band crosses the window. */
  function buildBand(h: number): void {
    bandView.replaceChildren();
    bandH = h;
    bandBuilt = h;
    bandPH = Math.round(1.34 * h);
    const zTop = LANTERN_TOP + 0.7, zBot = PLATFORM - 2.6;
    const f = (bandPH * RANGE) / (zTop - zBot);
    const hy = (f * (zTop - EYE[2])) / RANGE;
    camB = camera(f, rail + (W - rail) * 0.5, hy);
    bandHolder.style.height = `${h}px`;
    bandView.style.width = `${W}px`;
    bandView.style.height = `${bandPH}px`;
    el('div', bandView, `position:absolute;inset:0;background:${skyCss(camB)};`);
    const cw = Math.round(Math.max(2.6 * W, bandPH * 3.4));
    cloudB = el('div', bandView, `position:absolute;left:0;top:0;width:${W + cw}px;height:${bandPH}px;background:url(${cloudUrl}) 0 0 / ${cw}px ${bandPH}px repeat-x;will-change:transform;opacity:0.9;`);
    cloudB.dataset.w = String(cw);
    const half = 14 * (f / RANGE);
    const box = { left: Math.max(0, Math.floor(camB.cx - half)), top: 0, right: Math.min(W, Math.ceil(camB.cx + half)), bottom: bandPH };
    lanternB = makeStrips(bandView, box, px);
    paintStrips(lanternB, drawDome, camB, DUOMO_LANTERN, { noDrum: true });
    lifeBoxB = galleryBox(camB);
    lifeB = el('canvas', bandView, 'position:absolute;');
    sizeCanvas(lifeB, lifeBoxB, px);
    last.lifeB = -1;
  }

  // --- the people -------------------------------------------------------------------------------------------------------

  function drawLife(c: HTMLCanvasElement, box: Box, cam: Cam, t: number, photo: string): void {
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(px, 0, 0, px, -box.left * px, -box.top * px);
    const sun = sunVec(photo);
    const sunR = sun[0] * cam.rt[0] + sun[1] * cam.rt[1] >= 0 ? 1 : -1;
    const placed = walkers
      .map((w) => {
        // each walks a while and stands a while at the rail, on its own count
        const cycle = 22 + (w.phase % 11);
        const u = (t + w.phase) % cycle;
        const walked = Math.floor((t + w.phase) / cycle) * cycle * 0.4 + Math.min(u, cycle * 0.4);
        const walking = u < cycle * 0.4;
        return { w, g: galleryPoint(cam, w.a + w.v * walked), step: walking ? Math.sin((t + w.phase) * 4.6) : 0, dir: walking ? Math.sign(w.v) : 0 };
      })
      .filter((p) => p.g.near)
      .sort((a, b) => a.g.m - b.g.m);
    for (const { w, g, step } of placed) {
      const m = g.m * w.tall, x = g.x, y = g.y;
      // legs
      ctx.fillStyle = '#1b1a1d';
      ctx.beginPath();
      ctx.moveTo(x - 0.13 * m - step * 0.06 * m, y);
      ctx.lineTo(x - 0.15 * m, y - 0.84 * m);
      ctx.lineTo(x + 0.15 * m, y - 0.84 * m);
      ctx.lineTo(x + 0.13 * m + step * 0.06 * m, y);
      ctx.lineTo(x + 0.02 * m + step * 0.05 * m, y);
      ctx.lineTo(x, y - 0.5 * m);
      ctx.lineTo(x - 0.02 * m - step * 0.05 * m, y);
      ctx.closePath();
      ctx.fill();
      // coat: shoulders, arms hanging, to the hip
      ctx.fillStyle = w.coat;
      ctx.beginPath();
      ctx.moveTo(x - 0.17 * m, y - 0.74 * m);
      ctx.lineTo(x - 0.24 * m, y - 0.86 * m);
      ctx.lineTo(x - 0.23 * m, y - 1.36 * m);
      ctx.quadraticCurveTo(x - 0.2 * m, y - 1.47 * m, x - 0.07 * m, y - 1.5 * m);
      ctx.lineTo(x + 0.07 * m, y - 1.5 * m);
      ctx.quadraticCurveTo(x + 0.2 * m, y - 1.47 * m, x + 0.23 * m, y - 1.36 * m);
      ctx.lineTo(x + 0.24 * m, y - 0.86 * m);
      ctx.lineTo(x + 0.17 * m, y - 0.74 * m);
      ctx.closePath();
      ctx.fill();
      // the sun on the shoulder turned to it
      ctx.fillStyle = 'rgba(255,214,160,0.3)';
      ctx.beginPath();
      ctx.moveTo(x + sunR * 0.23 * m, y - 1.36 * m);
      ctx.quadraticCurveTo(x + sunR * 0.2 * m, y - 1.47 * m, x + sunR * 0.07 * m, y - 1.5 * m);
      ctx.lineTo(x + sunR * 0.1 * m, y - 0.9 * m);
      ctx.lineTo(x + sunR * 0.24 * m, y - 0.86 * m);
      ctx.closePath();
      ctx.fill();
      // head and hair
      ctx.fillStyle = '#b08a72';
      ctx.beginPath();
      ctx.ellipse(x, y - 1.63 * m, 0.1 * m, 0.125 * m, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = w.hair;
      ctx.beginPath();
      ctx.ellipse(x - sunR * 0.015 * m, y - 1.67 * m, 0.108 * m, 0.1 * m, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    railing(sceneOf(ctx, cam, photo, true));
  }

  // --- the cage's wire ----------------------------------------------------------------------------------------------------
  // Out of focus and close: each wire a broad soft band of its own lit colour, a heavier bar at intervals, the whole
  // a few degrees off the level; and the faint veil a mesh that near lays over everything behind it.

  const MESH_PAD = 80;
  function buildMesh(): void {
    const mw = W + 2 * MESH_PAD, mh = H + 2 * MESH_PAD;
    const scale = Math.min(0.5, Math.sqrt(0.8e6 / (mw * mh)));
    mesh.style.left = `${-MESH_PAD}px`;
    mesh.style.top = `${-MESH_PAD}px`;
    mesh.style.width = `${mw}px`;
    mesh.style.height = `${mh}px`;
    mesh.width = Math.round(mw * scale);
    mesh.height = Math.round(mh * scale);
    const ctx = mesh.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, mw, mh);
    ctx.fillStyle = 'rgba(232,204,156,0.05)';
    ctx.fillRect(0, 0, mw, mh);
    ctx.translate(mw / 2, mh / 2);
    ctx.rotate(-0.085);
    const cell = clamp(W / 5.2, 210, 420);
    const R = Math.hypot(mw, mh) / 2 + cell;
    const n = Math.ceil(R / cell);
    for (const upright of [true, false]) {
      for (let i = -n; i <= n; i++) {
        const heavy = ((i % 3) + 3) % 3 === (upright ? 1 : 0);
        const at = (i + 0.37 + 0.14 * (hash(i, upright ? 3 : 4) - 0.5)) * cell;
        const bw = cell * (heavy ? 0.17 : 0.11) * (0.9 + 0.3 * hash(i, upright ? 5 : 6));
        const a = heavy ? 0.22 : 0.13;
        const g = upright ? ctx.createLinearGradient(at - bw, 0, at + bw, 0) : ctx.createLinearGradient(0, at - bw, 0, at + bw);
        // the blur of a round aperture: fullest at the wire's own line, gone at the blur's edge; the shade side of
        // the wire a little deeper on one flank
        g.addColorStop(0, 'rgba(226,196,144,0)');
        g.addColorStop(0.2, `rgba(226,196,144,${(a * 0.45).toFixed(3)})`);
        g.addColorStop(0.42, `rgba(236,208,158,${a.toFixed(3)})`);
        g.addColorStop(0.6, `rgba(214,180,128,${(a * 0.95).toFixed(3)})`);
        g.addColorStop(0.82, `rgba(170,136,94,${(a * 0.42).toFixed(3)})`);
        g.addColorStop(1, 'rgba(170,136,94,0)');
        ctx.fillStyle = g;
        if (upright) ctx.fillRect(at - bw, -R, 2 * bw, 2 * R);
        else ctx.fillRect(-R, at - bw, 2 * R, 2 * bw);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  const pointer = { x: 0, y: 0, on: false, k: 0, ox: 0, oy: 0, wall: 0 };
  function placeMesh(): void {
    const R = clamp(Math.min(W, H) * 0.3, 190, 380) * (0.35 + 0.65 * pointer.k);
    mesh.style.transform = `translate3d(${pointer.ox.toFixed(1)}px,${pointer.oy.toFixed(1)}px,0)`;
    if (pointer.k > 0.01) {
      const mx = pointer.x + MESH_PAD - pointer.ox, my = pointer.y + MESH_PAD - pointer.oy;
      const a = (1 - pointer.k).toFixed(3);
      const m = `radial-gradient(circle at ${mx.toFixed(0)}px ${my.toFixed(0)}px, rgba(0,0,0,${a}) 0, rgba(0,0,0,${a}) ${(R * 0.5).toFixed(0)}px, #000 ${R.toFixed(0)}px)`;
      mesh.style.maskImage = m;
      mesh.style.setProperty('-webkit-mask-image', m);
    } else {
      mesh.style.maskImage = 'none';
      mesh.style.setProperty('-webkit-mask-image', 'none');
    }
  }

  // --- the stair --------------------------------------------------------------------------------------------------------

  function drawStair(s: number): void {
    const o = clamp((s - 0.25) / 1.0);
    // in the room the dark comes on over what is under the scene, and until it is whole the view is cut to the opening
    const dark = opts.emerge ? smooth(opts.emerge[0], opts.emerge[1], s) : 1;
    const cut = (d: string | null) => {
      const v = opts.emerge && dark < 1 ? (d ? `path('${d}')` : 'inset(50%)') : '';
      if (sceneA.style.clipPath !== v) sceneA.style.clipPath = meshWrap.style.clipPath = v;
    };
    stairDark.setAttribute('fill-opacity', dark.toFixed(3));
    stairCol.setAttribute('fill-opacity', dark.toFixed(3));
    if (o >= 1) {
      stair.style.display = 'none';
      bloom.style.display = 'none';
      cut(null);
      return;
    }
    stair.style.display = 'block';
    if (o <= 0) {
      stairDark.setAttribute('d', `M0 0H${W}V${H}H0Z`);
      stairJamb.setAttribute('d', '');
      stairTreads.replaceChildren();
      bloom.style.display = 'none';
      cut(null);
      return;
    }
    const e = o ** 1.6;
    const cx = camA.cx;
    const hw = lerp(0.03 * W, 0.92 * W, e);
    const yTop = lerp(0.1 * H, -1.2 * H, e);
    const yBot = yTop + lerp(0, 2.5 * H, o ** 1.2);
    const ry = Math.min(hw, (yBot - yTop) * 0.62);
    const n = (v: number) => v.toFixed(1);
    const door = `M${n(cx - hw)} ${n(yBot)}V${n(yTop + ry)}A${n(hw)} ${n(ry)} 0 0 1 ${n(cx + hw)} ${n(yTop + ry)}V${n(yBot)}Z`;
    stairDark.setAttribute('d', `M0 0H${W}V${H}H0Z${door}`);
    cut(door);
    // the thickness of the wall the opening is cut through: its left side takes the light
    const jw = 10 + hw * 0.06;
    stairJamb.setAttribute('d', `M${n(cx - hw)} ${n(yBot)}V${n(yTop + ry)}A${n(hw)} ${n(ry)} 0 0 1 ${n(cx)} ${n(yTop)}L${n(cx)} ${n(yTop - jw * 0.5)}A${n(hw + jw)} ${n(ry + jw * 0.5)} 0 0 0 ${n(cx - hw - jw)} ${n(yTop + ry)}V${n(yBot + jw * 0.5)}Z`);
    stairJamb.setAttribute('fill', `rgba(150,128,100,${(0.55 * (1 - o * 0.5)).toFixed(3)})`);
    // the last treads under the opening: each a lit top and a dark riser, widening toward the eye
    stairTreads.replaceChildren();
    const gap = H * (0.028 + 0.03 * o);
    for (let i = 0; i < 9; i++) {
      const y = yBot + gap * i * (1 + 0.2 * i);
      if (y > H + 20) break;
      const w0 = hw * (1 + 0.1 * i) + i * 8, w1 = hw * (1 + 0.1 * (i + 1)) + (i + 1) * 8;
      const t = gap * (0.3 + 0.07 * i);
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M${n(cx - w0)} ${n(y)}H${n(cx + w0)}L${n(cx + w1)} ${n(y + t)}H${n(cx - w1)}Z`);
      p.setAttribute('fill', `rgba(${214 - i * 9},${196 - i * 11},${166 - i * 12},${(clamp(o * 5) * 0.9 * (1 - i / 9.5) ** 1.5).toFixed(3)})`);
      stairTreads.appendChild(p);
    }
    bloom.style.display = 'block';
    const by = clamp((yTop + yBot) / 2, 0, H * 0.6);
    bloom.style.background = `radial-gradient(${n(hw * 1.5 + 120)}px ${n(Math.min(H, (yBot - yTop) * 0.9 + 120))}px at ${n(cx)}px ${n(by)}px, rgba(255,240,212,0.5), rgba(255,240,212,0) 70%)`;
    bloom.style.opacity = (clamp(o * 4) * (1 - o) ** 1.3).toFixed(3);
  }

  // --- the wall and the tower's shadow ---------------------------------------------------------------------------------

  const place = TOWER_AT;
  const firstMs = () => Date.parse(sunOf(DUOMO_FIRST).utc);
  let minuteMs = NaN; // the minute the shadow now shows
  let wallWasOn = false;
  const edgeAt = (ms: number) => {
    const sun = sunPosition(place.lat, place.lon, ms);
    return towerShadow(sun.azimuth, sun.altitude).flankEast;
  };
  /** The shadow's east edge in the window, CSS px, for an instant. */
  const edgeX = (ms: number) => W * 0.045 + (edgeAt(ms) - edgeAt(Date.parse(opts.suns[DUOMO_FIRST]?.utc ?? '2025-02-15T14:23:01Z'))) * ppm;

  function updateWall(top: number, bottom: number, dt: number, still: boolean): void {
    wallH = Math.max(0, bottom - top);
    const on = top < H + 200 && bottom > -200 && wallH > 0;
    wall.style.display = on ? 'block' : 'none';
    if (!on) {
      wallWasOn = false;
      return;
    }
    wall.style.transform = `translate3d(0,${top.toFixed(2)}px,0)`;
    wall.style.height = `${wallH}px`;
    // the open bands, in the wall's own px
    const bands = (opts.bands?.() ?? []).map((b) => ({ top: Math.round(b.top - top), bottom: Math.round(b.bottom - top) }));
    const key = bands.map((b) => `${b.top}:${b.bottom}`).join(',') + `|${Math.round(wallH / 50)}`;
    if (key !== holesKey) {
      holesKey = key;
      holes = bands;
      for (const c of tiles.values()) c.remove();
      tiles.clear();
      wallShade.replaceChildren();
      wallPools.replaceChildren();
      shades = [];
      pools = [];
      const pen = Math.max(8, 0.4 * ppm);
      const mul = `rgb(${Math.round(SHADOW_MUL[0] * 255)},${Math.round(SHADOW_MUL[1] * 255)},${Math.round(SHADOW_MUL[2] * 255)})`;
      const PR = clamp(Math.min(W, H) * 0.3, 200, 380);
      let y = 0;
      for (const hole of [...holes, { top: wallH, bottom: wallH }]) {
        if (hole.top > y) {
          shades.push(el('div', wallShade, `position:absolute;left:0;top:${y}px;width:${W}px;height:${hole.top - y}px;mix-blend-mode:multiply;will-change:transform;background:linear-gradient(to right, ${mul} 0, ${mul} calc(100% - ${pen.toFixed(0)}px), #fff 100%);`));
          // the pointer's warmth on this stretch of the marble: a pool of low sun, multiplied on
          const clip = el('div', wallPools, `position:absolute;left:0;top:${y}px;width:${W}px;height:${hole.top - y}px;overflow:hidden;mix-blend-mode:multiply;`);
          const pool = el('div', clip, `position:absolute;left:${-PR}px;top:${-PR}px;width:${2 * PR}px;height:${2 * PR}px;opacity:0;will-change:transform,opacity;background:radial-gradient(closest-side, rgb(255,226,180) 0, rgb(255,236,204) 38%, #fff 100%);`);
          pools.push({ top: y, el: pool });
        }
        y = hole.bottom;
      }
    }
    // tiles in and near the window
    const r0 = Math.max(0, Math.floor((-top - 300) / TILE_H)), r1 = Math.min(Math.ceil(wallH / TILE_H) - 1, Math.floor((H - top + 300) / TILE_H));
    for (const [k, c] of tiles) {
      const row = Number(k.split(':')[1]);
      if (row < r0 - 1 || row > r1 + 1) {
        c.remove();
        tiles.delete(k);
      }
    }
    let drawn = 0;
    for (let row = r0; row <= r1; row++) {
      for (let col = 0; col < tileCols; col++) {
        const k = `${col}:${row}`;
        if (tiles.has(k)) continue;
        if (drawn >= 2 && tiles.size >= tileCols) continue; // two a frame once something stands
        const th = Math.min(TILE_H, Math.ceil(wallH - row * TILE_H));
        const tw = Math.min(tileW, W - col * tileW);
        const c = el('canvas', wallTiles, `position:absolute;left:${col * tileW}px;top:${row * TILE_H}px;width:${tw}px;height:${th}px;`);
        c.width = Math.round(tw * wallPx);
        c.height = Math.round(th * wallPx);
        const ctx = c.getContext('2d')!;
        ctx.scale(wallPx, wallPx);
        // no dark hairline of the wall under the rail's words (the rail's column, to just short of the photographs)
        drawWall(ctx, col * tileW, row * TILE_H, tw, th, ppm, holes, rail > 0 ? rail + 12 : 0);
        tiles.set(k, c);
        drawn++;
      }
    }
    // the shadow's minute. As the wall arrives the edge stands four minutes of sun short of the first photograph's
    // minute and creeps in to it; after that it creeps toward the minute of the photograph in view: nine seconds for
    // a long gap, never slower than 25 seconds of sun to a second of the visit.
    const id = pinPhoto ?? opts.photo() ?? DUOMO_FIRST;
    const target = Date.parse(sunOf(id).utc);
    if (still || pinT !== null) minuteMs = target;
    else {
      if (!wallWasOn || !Number.isFinite(minuteMs)) minuteMs = opts.photo() ? target : target - 4 * 60000;
      const gap = target - minuteMs;
      const rate = Math.max(25000, Math.abs(gap) / 9);
      minuteMs += Math.sign(gap) * Math.min(Math.abs(gap), rate * dt);
    }
    wallWasOn = true;
    const x = edgeX(minuteMs);
    for (const d of shades) d.style.transform = `translate3d(${(x - W).toFixed(2)}px,0,0)`;
    for (const p of pools) {
      p.el.style.transform = `translate3d(${pointer.x.toFixed(1)}px,${(pointer.y - top - p.top).toFixed(1)}px,0)`;
      p.el.style.opacity = pointer.wall.toFixed(3);
    }
  }

  // --- the cloud's shadow -------------------------------------------------------------------------------------------------

  function drawShade(t: number): void {
    if (!shade || !litMask || !shadeTex) return;
    const ctx = shade.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'copy';
    const pat = ctx.createPattern(shadeTex, 'repeat')!;
    // the picture comes round every 2,900 px of the window; it crosses from the sun's side, 30 px a second
    const k = (2900 * (W / 2000) * shadeScale) / shadeTex.width;
    pat.setTransform(new DOMMatrix([k, 0, 0, k * 0.8, t * 30 * shadeScale, t * 7 * shadeScale]));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, shade.width, shade.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(litMask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- the frame --------------------------------------------------------------------------------------------------------

  const last = { s: NaN, lifeA: -1, lifeB: -1, shade: -1, now: 0 };
  const start = performance.now();
  let raf = 0;
  let flushAll = false;

  function frame(now: number): void {
    raf = 0;
    if (document.hidden) return;
    const active = opts.active?.() ?? true;
    host.style.visibility = active ? 'visible' : 'hidden';
    if (!active) return;
    if (!built || gov.tier !== tier || host.clientWidth !== W || host.clientHeight !== H) layout();
    if (!W || !H) return;
    const still = reduced || tier >= 4;
    const dt = last.now ? Math.min(0.1, (now - last.now) / 1000) : 0;
    if (opts.reportFrames && last.now && !still && !jobs.length) gov.frame(now - last.now, now);
    last.now = now;
    const t = pinT ?? (still ? T0 : T0 + (now - start) / 1000);
    const s = pinP !== null ? pinP * G : opts.screens();
    const ground = opts.ground();
    const wallTop = pinP !== null && pinP < 1 ? H + 400 : ground.top;

    // the paintings waiting: one a frame while the visitor is still far, all at once for a still frame
    if (jobs.length) {
      const all = still || pinT !== null || flushAll;
      do jobs.shift()!();
      while (all && jobs.length);
    }
    flushAll = false;

    // the wide view is in sight from the opening until the wall has covered the window
    const aOn = s > 0.2 && wallTop > 0;
    sceneA.style.display = aOn ? 'block' : 'none';
    const gD = clamp((s - 1.45) / 0.37);
    if (s !== last.s && aOn) {
      drawStair(s);
      const gR = clamp((s - 0.6) / 0.55), gT = clamp((s - 1.0) / 0.42);
      // the view: all of the dome in the window while it is drawn in, closing in on the lantern, then down the dome
      const zoom = smooth(1.3, 1.9, s), pan = smooth(2.65, G - 0.55, s);
      const k = lerp(k0, 1, zoom);
      const ty = -(PH - H) * pan;
      view.style.transform = `translate3d(0,${ty.toFixed(2)}px,0) scale(${k.toFixed(5)})`;
      const drawing = gD < 1;
      if (lines) {
        lines.style.display = drawing && gR > 0 ? 'block' : 'none';
        lines.style.opacity = (1 - gD).toFixed(3);
        for (const p of linePaths) p.setAttribute('stroke-dasharray', `${gR.toFixed(4)} 2`);
      }
      if (flat) {
        const bh = boxA.bottom - boxA.top;
        const springY = project(camA, 0, 0, SPRING)[1] - boxA.top;
        // the tone rises from the drum's foot to the cross
        flat.style.display = drawing && gT > 0 ? 'block' : 'none';
        flat.style.clipPath = `inset(${lerp(bh, 0, gT ** 0.9).toFixed(1)}px 0 0 0)`;
        void springY;
      }
      if (detail) {
        detail.holder.style.opacity = gD.toFixed(3);
        detail.holder.style.display = gD > 0 ? 'block' : 'none';
      }
      if (shade) shade.style.display = gD > 0 ? 'block' : 'none';
      if (shade) shade.style.opacity = (0.62 * gD).toFixed(3);
      if (life) {
        life.style.opacity = gD.toFixed(3);
        life.style.display = gD > 0 ? 'block' : 'none';
      }
    } else if (s !== last.s) drawStair(s);
    // the rail's column leaves the dark when the room's inks have changed, in 180 ms of the scene's own clock
    if (opts.column) {
      const want = !opts.through || opts.through() ? 1 : 0;
      if (want !== thruK) thruK = still || !dt ? want : want > thruK ? Math.min(1, thruK + (dt * 1000) / COLUMN_MS) : Math.max(0, thruK - (dt * 1000) / COLUMN_MS);
      const cw = thruK < 1 && s < 1.25 ? opts.column() * (1 - thruK) : 0;
      const d = cw > 0.5 ? `M0 0H${cw.toFixed(1)}V${H}H0Z` : '';
      if (stairCol.getAttribute('d') !== d) stairCol.setAttribute('d', d);
    }
    if (aOn) {
      // cloud: its own slow drift, coming round
      if (cloudA) cloudA.style.transform = `translate3d(${(-((t * 9) % cloudW)).toFixed(2)}px,0,0)`;
      // its shadow on the dome, twenty times a second
      const tick20 = Math.floor(t * 20);
      if (gD > 0 && tick20 !== last.shade && !jobs.length) {
        last.shade = tick20;
        drawShade(t);
      }
      // the people, twelve times a second
      const tick = Math.floor(t * 12);
      if (life && gD > 0 && tick !== last.lifeA) {
        last.lifeA = tick;
        drawLife(life, lifeBox, camA, t, DUOMO_FIRST);
      }
    }
    // the lantern's band
    const band = opts.bands?.()[0] ?? null;
    const bandOn = !!band && band.bottom > 0 && band.top < H && wallTop < H;
    if (band && band.bottom > -H && band.top < 2 * H && Math.abs(band.bottom - band.top - bandBuilt) > 1) buildBand(Math.round(band.bottom - band.top));
    bandHolder.style.display = bandOn ? 'block' : 'none';
    if (bandOn && band) {
      bandHolder.style.transform = `translate3d(0,${band.top.toFixed(2)}px,0)`;
      // the view comes down the lantern as the band goes up the window
      const along = clamp((H - band.top) / (H + bandH));
      bandView.style.transform = `translate3d(0,${(-(bandPH - bandH) * smooth(0.12, 0.88, along)).toFixed(2)}px,0)`;
      if (cloudB) cloudB.style.transform = `translate3d(${(-((t * 14 + W * 0.4) % Number(cloudB.dataset.w))).toFixed(2)}px,0,0)`;
      const tick = Math.floor(t * 12);
      if (lifeB && tick !== last.lifeB) {
        last.lifeB = tick;
        drawLife(lifeB, lifeBoxB, camB, t, DUOMO_LANTERN);
      }
    }

    // the pointer: over the view from the tower it is the lens at the wire; over the marble it warms the marble
    const overView = (aOn && s > 0.25) || bandOn;
    let wantLens = false, wantPool = false;
    if (pointer.on && !still && hovers) {
      const inBand = bandOn && band && pointer.y >= band.top && pointer.y <= band.bottom;
      let onPhoto = false;
      for (const r of opts.clear()) if (pointer.x >= r.left && pointer.x <= r.right && pointer.y >= r.top && pointer.y <= r.bottom) onPhoto = true;
      if (!onPhoto) {
        if (pointer.y >= wallTop && !inBand) wantPool = pointer.y <= ground.bottom;
        else wantLens = overView;
      }
    }
    const ease = (v: number, want: boolean, upRate: number, downRate: number) => (want ? Math.min(1, v + dt * upRate + (dt ? 0 : 1)) : Math.max(0, v - dt * downRate));
    pointer.k = ease(pointer.k, wantLens, 5, 3);
    pointer.wall = ease(pointer.wall, wantPool, 4, 2.5);
    // the wire shifts a little against the dome as the lens moves (it is a hand's breadth away; the dome is 99 m)
    const txo = pointer.on && !still ? -(pointer.x - W / 2) * 0.05 : 0, tyo = pointer.on && !still ? -(pointer.y - H / 2) * 0.05 : 0;
    const follow = dt ? 1 - Math.exp(-dt * 6) : 1;
    pointer.ox += (txo - pointer.ox) * follow;
    pointer.oy += (tyo - pointer.oy) * follow;
    meshWrap.style.display = overView ? 'block' : 'none';
    meshWrap.style.opacity = still || !hovers ? '0.5' : '1';
    if (overView) placeMesh();

    updateWall(wallTop, ground.bottom, dt, still);
    last.s = s;
    const running = opts.run ? opts.run() : true;
    if (!running) last.now = 0;
    if ((!still && pinT === null && running) || jobs.length || (opts.column && thruK > 0 && thruK < 1)) raf = requestAnimationFrame(frame);
  }
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const render = () => {
    last.s = NaN;
    last.lifeA = last.lifeB = last.shade = -1;
    flushAll = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    frame(performance.now());
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.on = true;
    wake();
  };
  const onLeave = () => {
    pointer.on = false;
    wake();
  };
  const onResize = () => {
    last.now = 0;
    wake();
  };
  addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  addEventListener('blur', onLeave);
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onResize);
  gov.onChange(() => wake());
  wake();

  return {
    looping: () => raf !== 0,
    wake,
    render,
    relayout: () => {
      holesKey = '';
      render();
    },
    state: () => {
      const s0 = sunOf(DUOMO_FIRST);
      const shown = [...host.querySelectorAll('canvas')].filter((c) => {
        for (let e: HTMLElement | null = c; e && e !== host; e = e.parentElement) if (getComputedStyle(e).display === 'none') return false;
        const r = c.getBoundingClientRect();
        return r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
      });
      const s = pinP !== null ? pinP * G : opts.screens();
      return {
        s,
        looping: raf !== 0,
        tier,
        px,
        size: [W, H],
        rail,
        focal: camA.f,
        domeShareOfScene: share,
        pictureHeight: PH,
        zoom: lerp(k0, 1, smooth(1.3, 1.9, s)),
        pan: smooth(2.65, G - 0.55, s),
        sun: s0,
        sides: sidesInSun(s0.azimuth, s0.altitude).map((x) => `${x.name} ${x.bearing.toFixed(1)}: ${x.cos.toFixed(2)}`),
        shadow: towerShadow(s0.azimuth, s0.altitude),
        shadowMinute: Number.isFinite(minuteMs) ? new Date(minuteMs).toISOString() : null,
        shadowEdgePx: Number.isFinite(minuteMs) ? edgeX(minuteMs) : null,
        firstMs: firstMs(),
        pointer: { ...pointer },
        jobs: jobs.length,
        canvases: shown.length,
        megapixels: shown.map((c) => +((c.width * c.height) / 1e6).toFixed(2)),
        megapixelsTotal: +shown.reduce((a, c) => a + (c.width * c.height) / 1e6, 0).toFixed(1),
        canvasesAlive: host.querySelectorAll('canvas').length,
        tiles: tiles.size,
        ppm,
      };
    },
    move: (x, y) => {
      pointer.x = x;
      pointer.y = y;
      pointer.on = true;
      render();
    },
    leave: () => {
      pointer.on = false;
      pointer.k = 0;
      pointer.wall = 0;
      render();
    },
    destroy: () => {
      if (raf) cancelAnimationFrame(raf);
      removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      removeEventListener('blur', onLeave);
      removeEventListener('scroll', wake);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onResize);
      host.replaceChildren();
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * THE PASSAGE IN THE ROOM (_light.ts): its track is the gap before #florence (DUOMO_SCREENS long, with the title in
 * it), and s is as above. What the room adds:
 *   under 0.22   21 April's stopped light is all there is: nothing of this scene shows and no loop of it runs (its
 *                canvases are painted, one a frame, from s = -0.6, and then it is idle)
 *   0.25         the arched opening appears in that still dark, and with the daylight the motion begins again (the
 *                cloud in the opening): the scene is cut to the opening, and round it the stopped shafts and their
 *                dust still hang
 *   0.3 to 0.8   the stair's own dark comes on over them (the stopped light fades under it, _shafts.ts)
 *   to 1.0       the opening widens to the photographs' column; the rail's column stays in the dark, light inks on it
 *   1.0          the room changes to its dark inks, once (this scene sets the gap's data-swap and watches the room's
 *                inks), and the dark leaves the rail's column at once, in 180 ms: daylight is under the whole rail
 *   after        as the lab page: the dome, the title, the view down the dome, the marble wall with the page
 * Below #florence: the wall goes on through the gap before the next section (a PLACEHOLDER until the street's ground
 * is mounted) and fades there to the room's ground.
 */
const S_RUN = 0.22;
const S_EMERGE: [number, number] = [0.3, 0.8];
const S_INKS = 1.0;
/** PLACEHOLDER: the wall fades over this stretch of the gap after the section, in screens of that gap risen (it is
 *  gone before the room's ground, turning to its dark through the gap, changes the inks at about 0.75). */
const FOOT_FADE: [number, number] = [0.05, 0.6];

export function duomoGround(ctx: LightContext): LightHandle {
  const sec = ctx.section('florence');
  const gap = sec?.previousElementSibling as HTMLElement | null;
  if (!sec || !gap || !gap.matches('[data-ground-gap]')) return { relayout() {}, destroy() {} };
  const title = gap.querySelector<HTMLElement>('[data-hc-title]');
  const after = sec.nextElementSibling as HTMLElement | null;
  const foot = after && after.matches('[data-ground-gap]') ? after : null;
  const bandEls = [...sec.querySelectorAll<HTMLElement>('[data-hc-band]')];
  const ids = new Set([...sec.querySelectorAll<HTMLElement>('figure[data-photo]')].map((f) => f.dataset.photo ?? ''));
  let suns: Record<string, DuomoSun> = {};
  try {
    suns = JSON.parse(title?.dataset.suns ?? '{}');
  } catch {
    suns = {};
  }
  let geo = { gapTop: 0, gapBottom: 0, secBottom: 0, footTop: 0, footBottom: 0, vh: 1, rail: 0, photos: [] as Rect[], bands: [] as Rect[] };
  const read = () => {
    const g = ctx.doc(gap);
    const s = ctx.doc(sec);
    const f = foot ? ctx.doc(foot) : { top: s.bottom, bottom: s.bottom };
    geo = {
      gapTop: g.top,
      gapBottom: g.bottom,
      secBottom: s.bottom,
      footTop: f.top,
      footBottom: f.bottom,
      vh: window.innerHeight,
      rail: ctx.railText().length ? (ctx.room.querySelector<HTMLElement>('.rail')?.getBoundingClientRect().width ?? 0) : 0,
      photos: ctx.photos('florence'),
      bands: bandEls.map((el) => ctx.doc(el)),
    };
    // where the room may change its ground and inks (ground.ts reads this off the gap; for a dark-to-light gap the
    // inks flip about 0.037 of the gap after it, as at the Wall)
    gap.dataset.swap = ((S_INKS - 0.5) / ((g.bottom - g.top) / geo.vh) - 0.037).toFixed(4);
  };
  const screens = () => (window.scrollY + geo.vh - geo.gapTop) / geo.vh;
  const inWindow = (r: Rect): Rect => ({ left: r.left - window.scrollX, right: r.right - window.scrollX, top: r.top - window.scrollY, bottom: r.bottom - window.scrollY });
  const fade = () => 1 - smooth(FOOT_FADE[0], FOOT_FADE[1], (window.scrollY + geo.vh - geo.footTop) / geo.vh);
  // through the opening with the room's inks (near the change; away from it, by the page alone)
  const through = () => {
    const s = screens();
    const ink = ctx.room.dataset.ink;
    return s >= S_INKS + 0.4 ? true : s <= S_INKS - 0.4 ? false : ink ? ink === 'day' : s >= S_INKS;
  };
  read();
  // its opacity is _titles.ts's. Held on a fling, it is let go before the dome's shoulder comes up under its lines
  const said = announce(title, { ramp: 380, until: () => geo.gapTop + (DUOMO_TITLE_CLEAR - 1) * geo.vh });
  const h = mountDuomo(ctx.host, {
    screens,
    photo: () => {
      const a = ctx.room.dataset.active ?? '';
      return ids.has(a) && suns[a] ? a : null;
    },
    clear: () => geo.photos.map(inWindow).filter((r) => r.bottom > 0 && r.top < geo.vh),
    suns,
    ground: () => ({ top: geo.gapBottom - DUOMO_WALL_LEAD * geo.vh - window.scrollY, bottom: geo.footBottom - window.scrollY }),
    bands: () => geo.bands.map(inWindow),
    rail: () => geo.rail,
    active: () => screens() > -0.6 && window.scrollY < geo.footBottom && fade() > 0,
    run: () => screens() >= S_RUN,
    emerge: S_EMERGE,
    column: () => geo.rail,
    through,
  });
  (window as unknown as { __duomo: DuomoHandle }).__duomo = h;
  let shownFade = '';
  const sync = () => {
    const f = fade().toFixed(3);
    if (f !== shownFade) ctx.host.style.opacity = shownFade = f;
    const s = screens();
    said.say(s >= DUOMO_TITLE[0] && s <= DUOMO_TITLE[1] ? 1 : 0);
  };
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  // the inks changing is the column's cue
  const inks = new MutationObserver(() => h.wake());
  inks.observe(ctx.room, { attributes: true, attributeFilter: ['data-ink'] });
  sync();
  let box = '';
  return {
    relayout() {
      read();
      sync();
      // the wall's open bands and the photographs may have moved: the wall is laid out again only if they have
      const now = [geo.gapBottom - geo.gapTop, geo.footBottom - geo.gapBottom, ...geo.bands.map((b) => `${Math.round(b.top - geo.gapTop)}:${Math.round(b.bottom - geo.gapTop)}`), geo.vh, geo.rail].join(',');
      if (now !== box) {
        box = now;
        if (screens() > -0.6 && window.scrollY < geo.footBottom) h.relayout();
      }
    },
    onScreen: () => h.looping(),
    destroy() {
      window.removeEventListener('scroll', onScroll);
      inks.disconnect();
      h.destroy();
    },
  };
}
