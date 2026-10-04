// The Duomo, Florence: the passage into the section (out of the dark at the head of the bell tower's stair into a
// February afternoon; Brunelleschi's dome drawn in from its eight ribs, seen from the tower's top through the wire of
// its cage) and the section's ground (the cathedral's marble cladding with the bell tower's shadow on it, and a band
// between the rows where the lantern is seen nearer). Mounted on the lab page, /lab/holy-cities-duomo, by
// mountDuomo(). The dome, drum and lantern: _duomo-model.ts. The sky, hills, town and cladding: _duomo-ground.ts.
//
// WHAT IS DRAWN FROM WHAT
//   The view. From the top of Giotto's bell tower toward the dome: the eye 1.7 m under the tower's cited top
//     (estimated), on the terrace's east side, 99 m from the dome's axis by the two OpenStreetMap footprints. The
//     dome's axis lies at bearing 73° from there, so the rib between the west and south-west sides comes almost
//     straight at the eye, as frame florence-20250215-004 has it. Jack's frame -003 ("The dome from across") is not
//     this view: it looks down from the same tower on the south tribune's half-dome and the drum's flank. The tile's
//     colour is taken from it; the view of the great dome is built from the sources below and checked against -004
//     (the lantern and the dome's top, from the tower) and -006 (the drum from the street).
//   The dome. Eight sides (the nave's axis from the cathedral's footprint: 91.3°), eight white ribs on the corners,
//     tile between; 54.8 m across outside, springing 55 m up, a drum of 13 m with a round window in each side; the
//     corner profile a "quarto acuto" arc (radius three quarters of the span); the lantern 21 m. Estimated from frames
//     -004 and -006 against those figures: the ribs' width and how far they stand proud, the size of a tile and of
//     the drum's round windows and panels, the small openings in the fields, every division inside the lantern's
//     21 m, the gallery's rail. The visitors on the lantern's gallery are in frame -004; here they walk.
//   The sun. _sun.ts (NOAA's equations) for the tower's place at the minute of the photograph: the passage is lit for
//     frame -003's minute (15:23 local, sun 21.3° up at 226.1°), the lantern's band for -004's (15:24). The sun stood
//     square to the south-west side (it looks toward 226.3°); the west and south sides took it at 45°; the north-west
//     and south-east sides were edge-on to it; the three northern and eastern sides were in shade. Each rib throws its
//     shadow on the field beside it away from the sun.
//   The bell tower's shadow. From the tower's footprint and its cited height: at 15:23 the sun at 226.1° and 21.3°
//     threw the tower's shadow toward 46°, 217 m long on level ground. It lay on the west end of the cathedral's south
//     flank (the wall is 3 m from the tower), from 3 m to 34 m east of the façade's corner, and from there across the
//     aisle and nave roofs (at the ridge, from about 25 m to 56 m east of the façade's line: the second bay), and off
//     the north side into the piazza. By 15:52 (232.3°, 17.5°) the edge on the flank had moved 4.6 m (15 ft) east.
//     From the tower's top that roof is straight down and to the left, outside the view of the dome (the dome was in
//     full sun), so the shadow is drawn where it fell on the flank: the section's ground is that marble, the shadow's
//     east edge on it, moving east as the photographs' minutes go by. Its soft edge is the sun's own width (0.53°)
//     over the 26 to 30 m from the tower's corner.
//   The cladding. White marble from Carrara, green from Prato, red from Siena (SOURCES). The pattern of piers, framed
//     panels, pointed blind arches and inlaid bands is after frames -006 and -003, not measured, and the green and red
//     are drawn much paler than the stone so that dark ink keeps its contrast on every tone.
//   The sky, hills and town. The sky's colours from frames -005 and -007, set paler than their exposure for the same
//     reason. The hills' skyline and the town's roofs are a texture after the background of frame -005: no hill or
//     building in them is a real one, and the cathedral's own tribunes below the drum are left out. The thin cloud is
//     after frame -004's horizon; its drift is drawn (no wind record is behind it).
//   The cage. The wire in front of the view is the cage at the tower's top that frame -005 is shot through; its mesh
//     here is drawn from that frame (a square mesh with heavier wires at intervals), not measured. The pointer is the
//     lens put to the wire: the mesh parts round it.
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
//     "the circular windows in the drum": Wikipedia, "Florence Cathedral", https://en.wikipedia.org/wiki/Florence_Cathedral .
//   The dome: "il diametro massimo della cupola interna è di 45,5 metri, mentre quello dell'esterna è di 54,8"; "La
//     sua base d'imposta si trova a circa 55 metri dal suolo, la lanterna è alta 21 metri, il tamburo misura 13 metri";
//     "il profilo angolare esterno è un sesto di quarto acuto"; "un piano in cui si aprono otto grandi occhi"; the
//     ribs "convergono verso il serraglio": Italian Wikipedia, "Cupola del Brunelleschi",
//     https://it.wikipedia.org/wiki/Cupola_del_Brunelleschi .
//   The sun: _sun.ts (NOAA Solar Calculator, https://gml.noaa.gov/grad/solcalc/calcdetails.html), checked there
//     against the US Naval Observatory for this place and afternoon.
//
// THE PASSAGE, by s = how far the top of its track has come up from the foot of the window, in screens (G: the
//   track's length, DUOMO_SCREENS):
//   under 0.25   dark: the head of the stair
//   0.25 to 1.25 daylight opens from above: an arched opening grows down and out, the stair's last treads under it,
//                the sky and its thin cloud in it first
//   0.7 to 1.25  the eight ribs rise from the springing as lines and converge
//   1.05 to 1.55 the tones fill from the drum up: marble, tile, the lantern
//   1.4 to 1.78  the detail arrives: every tile, the drum's panels and round windows, the lantern's parts, the people
//   1.8 to 2.6   the title's stretch
//   2.6 to G-0.5 the scene with nothing over it
//   G-0.5        the cathedral's marble wall comes up from the window's foot with the page and covers the view
//   G            the first photograph's top meets the window's foot
//   Scroll decides only how much is drawn in and where the wall stands; the cloud, the people, the shadow and the
//   mesh's answer to the pointer run on the scene's own clock. The same s gives the same picture from either side.
//
// HOW IT IS DRAWN
//   2D canvases in flat tone and line, each of at most 2.5 megapixels, at 2 px per CSS px (upright strips where a
//   picture is larger), each drawn once and then only moved, clipped or faded by the compositor: the town and hills
//   (three strips), the dome in line, in flat tone and in full (two strips each; the first two exist only while the
//   dome draws in), the lantern's band (one), the wall in tiles that travel with the page. Redrawn while in view: the
//   people on the gallery (a small canvas, 12 times a second) and the mesh (1 px per CSS px, only when the pointer or
//   the page moves). The sky is a gradient, the stair an SVG path, the shadow a gradient multiplied onto the wall.
//
// HOUSE RULES KEPT
//   Behind the photographs; nothing is drawn over one and the pointer does nothing over one or over the wall. Idle
//   when out of view or when the tab is hidden. governor.ts tiers: 0 full, 1 to 3 fewer pixels (1.5, 1.25, 1 to a CSS
//   pixel), 4 the still frame. Reduced motion: the still frame (the picture complete for its place in the page, cloud
//   and people where they stand, the shadow set at the photograph's minute, no pointer).
//   Debug: ?p=0..1 pins the passage, ?t=<seconds> the clock, ?photo=<id> the minute (the shadow, and the light on the
//   dome), ?tier=0..4. window.__duomo: state(), move(x, y), leave(), render().
import { governor } from '../../../components/room/governor';
import { sunPosition } from './_sun';
import { camera, domeBox, drawDome, galleryPoint, railing, ribLines, sidesInSun, sunVector, project, EYE, RANGE, SPRING, PLATFORM, LANTERN_TOP, TOWER_AT, TOWER_H, type Cam, type Scene, type V3 } from './_duomo-model';
import { drawCloud, drawHills, drawTown, drawWall, skyCss, SHADOW_MUL, type Hole } from './_duomo-ground';

/** The track's length in screens: the first photograph's top meets the window's foot at this s. */
export const DUOMO_SCREENS = 4.7;
/** The title's stretch, in screens. */
export const DUOMO_TITLE: [number, number] = [1.8, 2.6];
/** The wall's top comes up this many screens before the photographs. */
export const DUOMO_WALL_LEAD = 0.5;
/** The photograph whose minute lights the passage, and the one whose minute lights the lantern's band. */
export const DUOMO_FIRST = 'florence-20250215-003';
export const DUOMO_LANTERN = 'florence-20250215-004';
/** The tower, as the title words it. */
export const TOWER = { feet: 277.9, metres: TOWER_H, steps: 414 } as const;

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
  /** The title's box in the window while it shows, or null: the mesh stands clear of the words. */
  title?: () => Rect | null;
  /** Each photograph's corrected instant and sun (from _sun-table.ts at page build). */
  suns: Record<string, DuomoSun>;
  /** The section's ground in the window (CSS px): the wall's top edge and its foot. */
  ground: () => { top: number; bottom: number };
  /** The open bands between rows of photographs, in the window (CSS px): the lantern is seen in each. */
  bands?: () => Rect[];
  /** False while the passage and the section are out of view: everything idles. */
  active?: () => boolean;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface DuomoHandle {
  render: () => void;
  relayout: () => void;
  state: () => Record<string, unknown>;
  move: (x: number, y: number) => void;
  leave: () => void;
  destroy: () => void;
}

interface Box { left: number; top: number; right: number; bottom: number }
interface Strips { holder: HTMLDivElement; box: Box; els: HTMLCanvasElement[]; widths: number[] }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: Element, style: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.style.cssText = style;
  parent.appendChild(e);
  return e;
}

/** Canvases of at most 2.5 megapixels each standing side by side over a box. */
function makeStrips(parent: Element, box: Box, px: number): Strips {
  const bw = Math.max(1, Math.ceil(box.right - box.left)), bh = Math.max(1, Math.ceil(box.bottom - box.top));
  const n = Math.max(1, Math.ceil((bw * bh * px * px) / BUDGET_PX));
  const sw = Math.ceil(bw / n);
  const holder = el('div', parent, `position:absolute;left:${box.left}px;top:${box.top}px;width:${bw}px;height:${bh}px;`);
  const els: HTMLCanvasElement[] = [], widths: number[] = [];
  for (let i = 0; i < n; i++) {
    const w = Math.min(sw, bw - i * sw);
    const c = el('canvas', holder, `position:absolute;left:${i * sw}px;top:0;width:${w}px;height:${bh}px;`);
    c.width = Math.round(w * px);
    c.height = Math.round(bh * px);
    els.push(c);
    widths.push(w);
  }
  return { holder, box, els, widths };
}
function paintStrips(st: Strips, px: number, fn: (ctx: CanvasRenderingContext2D) => void): void {
  let x = st.box.left;
  st.els.forEach((c, i) => {
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(px, 0, 0, px, -x * px, -st.box.top * px);
    fn(ctx);
    x += st.widths[i];
  });
}

interface Walker { a: number; v: number; coat: string; phase: number }

export function mountDuomo(host: HTMLElement, opts: DuomoOptions): DuomoHandle {
  const q = new URLSearchParams(location.search);
  const pinP = q.has('p') ? clamp(Number(q.get('p'))) : null;
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const pinPhoto = q.get('photo');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gov = governor();
  const G = DUOMO_SCREENS;

  host.style.overflow = 'hidden';
  host.style.contain = 'strict';
  host.style.background = '#0d0b09';
  const sceneA = el('div', host, 'position:absolute;inset:0;');
  const bandHolder = el('div', host, 'position:absolute;left:0;top:0;width:100%;overflow:hidden;display:none;');
  const life = el('canvas', host, 'position:absolute;left:0;top:0;');
  const mesh = el('canvas', host, 'position:absolute;inset:0;width:100%;height:100%;');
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
  stair.append(stairDark, stairJamb, stairTreads);
  const bloom = el('div', host, 'position:absolute;inset:0;mix-blend-mode:screen;pointer-events:none;');
  const wall = el('div', host, 'position:absolute;left:0;top:0;width:100%;height:0;isolation:isolate;will-change:transform;');
  const wallTiles = el('div', wall, 'position:absolute;inset:0;');
  const wallShade = el('div', wall, 'position:absolute;inset:0;overflow:visible;');

  let W = 0, H = 0, px = 2, tier = gov.tier;
  let camA: Cam = camera(1, 0, 0), camB: Cam = camera(1, 0, 0);
  let boxA: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  let skyA: HTMLDivElement | null = null, cloudA: HTMLCanvasElement | null = null;
  let town: Strips | null = null, lines: Strips | null = null, flat: Strips | null = null, detail: Strips | null = null;
  let drawIn = false; // whether the line and flat stages exist
  let bandH = 0, bandBuilt = 0;
  let cloudB: HTMLCanvasElement | null = null, lifeB: HTMLCanvasElement | null = null, lanternB: Strips | null = null;
  let lifeBox: Box = { left: 0, top: 0, right: 0, bottom: 0 }, lifeBoxB: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  let meshPx = 1;
  let ppm = 56;
  const tiles = new Map<string, HTMLCanvasElement>();
  let tileW = 1000, tileCols = 2;
  const TILE_H = 600;
  let holes: Hole[] = [];
  let holesKey = '';
  let shades: HTMLDivElement[] = [];
  let wallH = 0;

  const sunOf = (id: string): DuomoSun => opts.suns[pinPhoto && opts.suns[pinPhoto] ? pinPhoto : id] ?? opts.suns[DUOMO_FIRST] ?? { utc: '2025-02-15T14:23:01Z', azimuth: 226.2, altitude: 21.3 };
  const sunVec = (id: string): V3 => {
    const s = sunOf(id);
    return sunVector(s.azimuth, s.altitude);
  };

  // the people on the lantern's gallery (frame -004 has them at the rail)
  const walkers: Walker[] = [];
  const COATS = ['#2b2a30', '#7a2e2a', '#34465c', '#3d4a3a', '#8a6a3c', '#565058', '#a8a29a', '#5a2f44'];
  for (let i = 0; i < 40; i++) walkers.push({ a: hash(i, 1) * 2 * Math.PI, v: (hash(i, 2) < 0.5 ? -1 : 1) * (0.012 + 0.03 * hash(i, 3)), coat: COATS[Math.floor(hash(i, 4) * COATS.length)], phase: hash(i, 5) * 40 });

  // --- layout ---------------------------------------------------------------------------------------------------------

  function clearScene(): void {
    sceneA.replaceChildren();
    bandHolder.replaceChildren();
    town = lines = flat = detail = lanternB = null;
    skyA = null;
    cloudA = cloudB = lifeB = null;
    drawIn = false;
    bandBuilt = 0;
    for (const c of tiles.values()) c.remove();
    tiles.clear();
    holesKey = '';
  }

  function layout(): void {
    W = host.clientWidth;
    H = host.clientHeight;
    if (!W || !H) return;
    tier = gov.tier;
    px = Math.min(Math.max(1, devicePixelRatio || 1), TIER_PX[tier]);
    clearScene();
    // the wide view: the cross's top near the window's top, the drum's foot at its foot; the dome right of the
    // middle, so that the title has the sky to its left
    const narrow = W < 900;
    const f = Math.min(1.1 * H, (0.44 * W * RANGE) / 27.4);
    const cx = narrow ? W * 0.5 : Math.max(W * 0.62, W - 30 - (29 * f) / RANGE);
    const hy = 0.035 * H + (f * (LANTERN_TOP - EYE[2])) / RANGE;
    camA = camera(f, Math.min(cx, W * 0.655), hy);
    skyA = el('div', sceneA, `position:absolute;inset:0;background:${skyCss(camA)};`);
    cloudA = makeCloud(sceneA, hy, 1);
    const top = Math.floor(hy - 0.075 * f);
    town = makeStrips(sceneA, { left: 0, top, right: W, bottom: H }, px);
    const s0 = sunVec(DUOMO_FIRST);
    paintStrips(town, px, (ctx) => drawTown(ctx, camA, W, H, s0[0] * camA.rt[0] + s0[1] * camA.rt[1]));
    const b = domeBox(camA, SPRING - 13 - 14);
    boxA = { left: Math.max(0, Math.floor(b.left)), top: Math.max(0, Math.floor(b.top)), right: Math.min(W, Math.ceil(b.right)), bottom: Math.min(H, Math.ceil(b.bottom)) };
    lines = null;
    flat = null;
    detail = makeStrips(sceneA, boxA, px);
    paintStrips(detail, px, (ctx) => drawDome(sceneOf(ctx, camA, DUOMO_FIRST, true)));
    // the people's canvas: a small box round the gallery
    lifeBox = galleryBox(camA);
    sizeCanvas(life, lifeBox, px);
    // the mesh
    meshPx = Math.min(px, Math.sqrt(2.4e6 / (W * H)));
    mesh.width = Math.round(W * meshPx);
    mesh.height = Math.round(H * meshPx);
    buildMesh();
    // the wall
    ppm = 0.028 * Math.max(W, 900);
    tileCols = Math.max(1, Math.ceil((W * TILE_H * px * px) / BUDGET_PX));
    tileW = Math.ceil(W / tileCols);
    stair.setAttribute('viewBox', `0 0 ${W} ${H}`);
    last.s = NaN;
    last.meshKey = '';
  }

  function sceneOf(ctx: CanvasRenderingContext2D, cam: Cam, photo: string, full: boolean): Scene {
    return { ctx, cam, sun: sunVec(photo), detail: full, line: cam.f > 1700 ? 1.15 : 0.9 };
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
      l = Math.min(l, g.x - g.m);
      r = Math.max(r, g.x + g.m);
      t = Math.min(t, g.y - 2.1 * g.m);
      b = Math.max(b, g.y + 0.4 * g.m);
    }
    return { left: Math.floor(l), top: Math.floor(t), right: Math.ceil(r), bottom: Math.ceil(b) };
  }
  function makeCloud(parent: Element, height: number, seed: number): HTMLCanvasElement {
    const h = Math.max(40, Math.ceil(height));
    const scale = Math.min(1, Math.sqrt(2.4e6 / (2 * W * h)));
    const c = el('canvas', parent, `position:absolute;left:0;top:0;width:${2 * W}px;height:${h}px;will-change:transform;`);
    c.width = Math.round(2 * W * scale);
    c.height = Math.round(h * scale);
    const ctx = c.getContext('2d')!;
    ctx.scale(scale, scale);
    drawCloud(ctx, W, h, seed);
    return c;
  }
  /** The line and flat stages of the drawing-in: made when the passage is near, dropped when it is past. */
  function setDrawIn(on: boolean): void {
    if (on === drawIn || !detail) return;
    drawIn = on;
    if (on) {
      lines = makeStrips(sceneA, boxA, px);
      flat = makeStrips(sceneA, boxA, px);
      sceneA.insertBefore(lines.holder, detail.holder);
      sceneA.insertBefore(flat.holder, detail.holder);
      paintStrips(lines, px, (ctx) => ribLines(sceneOf(ctx, camA, DUOMO_FIRST, false), 1));
      paintStrips(flat, px, (ctx) => drawDome(sceneOf(ctx, camA, DUOMO_FIRST, false)));
    } else {
      lines?.holder.remove();
      flat?.holder.remove();
      lines = flat = null;
    }
  }
  /** The lantern's band: the same eye, a longer lens, fitted to the band's height. */
  function buildBand(h: number): void {
    bandHolder.replaceChildren();
    bandH = h;
    bandBuilt = h;
    const f = (0.96 * h) / ((LANTERN_TOP + 0.9 - (PLATFORM - 11.5)) / RANGE);
    const hy = 0.025 * h + (f * (LANTERN_TOP + 0.9 - EYE[2])) / RANGE;
    camB = camera(f, W < 900 ? W * 0.5 : W * 0.6, hy);
    bandHolder.style.height = `${h}px`;
    el('div', bandHolder, `position:absolute;inset:0;background:${skyCss(camB)};`);
    cloudB = makeCloud(bandHolder, Math.min(h, hy + 10), 2);
    const hillTop = Math.floor(hy - 0.08 * f);
    if (hillTop < h) {
      const hills = makeStrips(bandHolder, { left: 0, top: Math.max(0, hillTop), right: W, bottom: h }, px);
      paintStrips(hills, px, (ctx) => drawHills(ctx, camB, W, h));
    }
    const b = domeBox(camB, SPRING);
    lanternB = makeStrips(bandHolder, { left: Math.max(0, Math.floor(b.left)), top: 0, right: Math.min(W, Math.ceil(b.right)), bottom: h }, px);
    paintStrips(lanternB, px, (ctx) => drawDome(sceneOf(ctx, camB, DUOMO_LANTERN, true)));
    lifeBoxB = galleryBox(camB);
    lifeB = el('canvas', bandHolder, 'position:absolute;');
    sizeCanvas(lifeB, lifeBoxB, px);
    last.lifeB = -1;
  }

  // --- the people -------------------------------------------------------------------------------------------------------

  function drawLife(c: HTMLCanvasElement, box: Box, cam: Cam, t: number, photo: string): void {
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(px, 0, 0, px, -box.left * px, -box.top * px);
    const placed = walkers
      .map((w) => {
        // each walks a while and stands a while, on its own count
        const cycle = 18 + (w.phase % 9);
        const u = (t + w.phase) % cycle;
        const walked = Math.floor((t + w.phase) / cycle) * cycle * 0.55 + Math.min(u, cycle * 0.55);
        return { w, g: galleryPoint(cam, w.a + w.v * walked), step: u < cycle * 0.55 ? Math.sin((t + w.phase) * 5.2) : 0 };
      })
      .filter((p) => p.g.near)
      .sort((a, b) => a.g.m - b.g.m);
    for (const { w, g, step } of placed) {
      const m = g.m;
      ctx.fillStyle = '#26221f';
      ctx.beginPath();
      ctx.moveTo(g.x - 0.14 * m - step * 0.05 * m, g.y);
      ctx.lineTo(g.x - 0.17 * m, g.y - 0.85 * m);
      ctx.lineTo(g.x + 0.17 * m, g.y - 0.85 * m);
      ctx.lineTo(g.x + 0.14 * m + step * 0.05 * m, g.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = w.coat;
      ctx.beginPath();
      ctx.moveTo(g.x - 0.2 * m, g.y - 0.72 * m);
      ctx.lineTo(g.x - 0.22 * m, g.y - 1.38 * m);
      ctx.quadraticCurveTo(g.x, g.y - 1.52 * m, g.x + 0.22 * m, g.y - 1.38 * m);
      ctx.lineTo(g.x + 0.2 * m, g.y - 0.72 * m);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = hash(w.phase, 9) < 0.4 ? '#2a211c' : '#c9a58a';
      ctx.beginPath();
      ctx.arc(g.x, g.y - 1.6 * m, 0.125 * m, 0, 2 * Math.PI);
      ctx.fill();
    }
    railing(sceneOf(ctx, cam, photo, true));
  }

  // --- the cage's mesh --------------------------------------------------------------------------------------------------

  let wires: { pts: Float32Array; heavy: boolean }[] = [];
  function buildMesh(): void {
    wires = [];
    const cell = clamp(W / 15, 84, 150);
    const tilt = -0.035;
    const bulge = cell * 0.1;
    const nx = Math.ceil(W / cell) + 2, ny = Math.ceil(H / cell) + 2;
    for (let i = -1; i < nx; i++) {
      const pts = new Float32Array(2 * 33);
      const x0 = i * cell + cell * 0.37;
      for (let j = 0; j <= 32; j++) {
        const y = -40 + ((H + 80) * j) / 32, v = (2 * y) / H - 1;
        pts[2 * j] = x0 + tilt * (y - H / 2) + bulge * ((2 * x0) / W - 1) * (1 - v * v);
        pts[2 * j + 1] = y;
      }
      wires.push({ pts, heavy: ((i % 4) + 4) % 4 === 1 });
    }
    for (let i = -1; i < ny; i++) {
      const pts = new Float32Array(2 * 49);
      const y0 = i * cell + cell * 0.6;
      for (let j = 0; j <= 48; j++) {
        const x = -40 + ((W + 80) * j) / 48, u = (2 * x) / W - 1;
        pts[2 * j] = x;
        pts[2 * j + 1] = y0 - tilt * (x - W / 2) + bulge * ((2 * y0) / H - 1) * (1 - u * u);
      }
      wires.push({ pts, heavy: ((i % 3) + 3) % 3 === 0 });
    }
  }
  const pointer = { x: 0, y: 0, on: false, k: 0 };
  function drawMesh(s: number, title: Rect | null): void {
    const ctx = mesh.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, mesh.width, mesh.height);
    ctx.setTransform(meshPx, 0, 0, meshPx, 0, 0);
    const R = clamp(Math.min(W, H) * 0.19, 120, 230);
    const drift = -clamp(s, 0, G) * 14;
    const LEVELS = 6;
    const light = Array.from({ length: LEVELS }, () => new Path2D());
    const heavy = Array.from({ length: LEVELS }, () => new Path2D());
    const k = pointer.k;
    for (const w of wires) {
      const n = w.pts.length / 2;
      let px0 = 0, py0 = 0, a0 = 0;
      for (let j = 0; j < n; j++) {
        let x = w.pts[2 * j], y = w.pts[2 * j + 1] + drift;
        let a = 1;
        if (k > 0) {
          const dx = x - pointer.x, dy = y - pointer.y, d = Math.hypot(dx, dy) || 1;
          // the wire is pushed out to the lens's rim and gathers there
          const push = k * R * 0.62 * Math.exp(-((d / R) ** 2) * 1.5);
          x += (dx / d) * push;
          y += (dy / d) * push;
          const d2 = Math.hypot(x - pointer.x, y - pointer.y);
          a *= 1 - k * (1 - smooth(R * 0.7, R * 0.98, d2));
          a *= 1 + 0.5 * k * Math.exp(-(((d2 - R * 1.02) / (R * 0.12)) ** 2));
        }
        if (title) {
          const ox = Math.max(title.left - x, 0, x - title.right), oy = Math.max(title.top - y, 0, y - title.bottom);
          a *= smooth(18, 110, Math.hypot(ox, oy));
        }
        if (j && (a > 0.02 || a0 > 0.02)) {
          const lvl = Math.min(LEVELS - 1, Math.floor(Math.min(1.2, (a + a0) / 2) * (LEVELS - 1) / 1.2 + 0.5));
          if (lvl > 0) {
            const p = (w.heavy ? heavy : light)[lvl];
            p.moveTo(px0, py0);
            p.lineTo(x, y);
          }
        }
        px0 = x;
        py0 = y;
        a0 = a;
      }
    }
    ctx.lineCap = 'round';
    // each wire three times: wide and thin for the lens's softness on a thing this near, then its core
    for (const [paths, wide, strong] of [[light, 1, 1], [heavy, 1.9, 1.25]] as const) {
      for (let l = 1; l < LEVELS; l++) {
        const a = (l / (LEVELS - 1)) * 1.2 * strong;
        for (const [lw, la] of [[7, 0.045], [3.8, 0.09], [1.5, 0.27]] as const) {
          ctx.strokeStyle = `rgba(84,66,44,${Math.min(1, la * a).toFixed(3)})`;
          ctx.lineWidth = lw * wide;
          ctx.stroke(paths[l]);
        }
      }
    }
  }

  // --- the stair --------------------------------------------------------------------------------------------------------

  function drawStair(s: number): void {
    const o = clamp((s - 0.25) / 1.0);
    if (o >= 1) {
      stair.style.display = 'none';
      bloom.style.display = 'none';
      return;
    }
    stair.style.display = 'block';
    if (o <= 0) {
      stairDark.setAttribute('d', `M0 0H${W}V${H}H0Z`);
      stairJamb.setAttribute('d', '');
      stairTreads.replaceChildren();
      bloom.style.display = 'none';
      return;
    }
    const e = o ** 1.6;
    const cx = W * 0.56;
    const hw = lerp(0.03 * W, 0.92 * W, e);
    const yTop = lerp(0.1 * H, -1.2 * H, e);
    const yBot = yTop + lerp(0, 2.5 * H, o ** 1.2);
    const ry = Math.min(hw, (yBot - yTop) * 0.62);
    const n = (v: number) => v.toFixed(1);
    const door = `M${n(cx - hw)} ${n(yBot)}V${n(yTop + ry)}A${n(hw)} ${n(ry)} 0 0 1 ${n(cx + hw)} ${n(yTop + ry)}V${n(yBot)}Z`;
    stairDark.setAttribute('d', `M0 0H${W}V${H}H0Z${door}`);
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
    if (!on) return;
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
      shades = [];
      const pen = Math.max(8, 0.4 * ppm);
      const mul = `rgb(${Math.round(SHADOW_MUL[0] * 255)},${Math.round(SHADOW_MUL[1] * 255)},${Math.round(SHADOW_MUL[2] * 255)})`;
      let y = 0;
      for (const hole of [...holes, { top: wallH, bottom: wallH }]) {
        if (hole.top > y) {
          shades.push(el('div', wallShade, `position:absolute;left:0;top:${y}px;width:${W}px;height:${hole.top - y}px;mix-blend-mode:multiply;will-change:transform;background:linear-gradient(to right, ${mul} 0, ${mul} calc(100% - ${pen.toFixed(0)}px), #fff 100%);`));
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
        c.width = Math.round(tw * px);
        c.height = Math.round(th * px);
        const ctx = c.getContext('2d')!;
        ctx.scale(px, px);
        drawWall(ctx, col * tileW, row * TILE_H, tw, th, ppm, holes);
        tiles.set(k, c);
        drawn++;
      }
    }
    // the shadow's minute: toward the photograph's in view, a minute of sun to 0.9 s of the visit, never over 12 s
    const id = pinPhoto ?? opts.photo() ?? DUOMO_FIRST;
    const target = Date.parse(sunOf(id).utc);
    if (!Number.isFinite(minuteMs) || still || pinT !== null) minuteMs = target;
    else {
      const gap = target - minuteMs;
      const rate = Math.max(60000 / 0.9, Math.abs(gap) / 12);
      minuteMs += Math.sign(gap) * Math.min(Math.abs(gap), rate * dt);
    }
    const x = edgeX(minuteMs);
    for (const d of shades) d.style.transform = `translate3d(${(x - W).toFixed(2)}px,0,0)`;
  }

  // --- the frame --------------------------------------------------------------------------------------------------------

  const last = { s: NaN, meshKey: '', lifeA: -1, lifeB: -1, now: 0 };
  const start = performance.now();
  let raf = 0;

  function frame(now: number): void {
    raf = 0;
    if (document.hidden) return;
    const active = opts.active?.() ?? true;
    host.style.visibility = active ? 'visible' : 'hidden';
    if (!active) return;
    if (gov.tier !== tier || host.clientWidth !== W || host.clientHeight !== H) layout();
    if (!W || !H) return;
    const still = reduced || tier >= 4;
    const dt = last.now ? Math.min(0.1, (now - last.now) / 1000) : 0;
    if (opts.reportFrames && last.now && !still) gov.frame(now - last.now, now);
    last.now = now;
    const t = pinT ?? (still ? T0 : T0 + (now - start) / 1000);
    const s = pinP !== null ? pinP * G : opts.screens();
    const ground = opts.ground();
    const wallTop = pinP !== null && pinP < 1 ? H + 400 : ground.top;

    // the wide view is in sight from the opening until the wall has covered the window
    const aOn = s > 0.2 && wallTop > 0;
    sceneA.style.display = aOn ? 'block' : 'none';
    if (s !== last.s) {
      drawStair(s);
      const gR = clamp((s - 0.7) / 0.55), gT = clamp((s - 1.05) / 0.5), gD = clamp((s - 1.4) / 0.38);
      setDrawIn(aOn && s > 0.3 && gD < 1);
      if (detail) {
        detail.holder.style.opacity = gD.toFixed(3);
        detail.holder.style.display = gD > 0 ? 'block' : 'none';
      }
      if (lines && flat) {
        const bh = boxA.bottom - boxA.top;
        const springY = project(camA, 0, 0, SPRING)[1] - boxA.top + 6;
        lines.holder.style.clipPath = `inset(${lerp(springY, -4, gR).toFixed(1)}px 0 0 0)`;
        lines.holder.style.display = gR > 0 ? 'block' : 'none';
        flat.holder.style.clipPath = `inset(${lerp(bh, 0, gT).toFixed(1)}px 0 0 0)`;
        flat.holder.style.display = gT > 0 ? 'block' : 'none';
      }
      life.style.opacity = gD.toFixed(3);
    }
    // cloud: its own slow drift, coming round
    const drift = -((t * 16) % W);
    if (cloudA && aOn) cloudA.style.transform = `translate3d(${drift.toFixed(2)}px,0,0)`;
    // the people, twelve times a second
    const tick = Math.floor(t * 12);
    life.style.display = aOn && s > 1.4 ? 'block' : 'none';
    if (aOn && s > 1.4 && tick !== last.lifeA) {
      last.lifeA = tick;
      drawLife(life, lifeBox, camA, t, DUOMO_FIRST);
    }
    // the lantern's band
    const band = opts.bands?.()[0] ?? null;
    const bandOn = !!band && band.bottom > 0 && band.top < H && wallTop < H;
    if (band && band.bottom > -H && band.top < 2 * H && Math.abs(band.bottom - band.top - bandBuilt) > 1) buildBand(Math.round(band.bottom - band.top));
    bandHolder.style.display = bandOn ? 'block' : 'none';
    if (bandOn && band) {
      bandHolder.style.transform = `translate3d(0,${band.top.toFixed(2)}px,0)`;
      if (cloudB) cloudB.style.transform = `translate3d(${(-((t * 20 + W * 0.4) % W)).toFixed(2)}px,0,0)`;
      if (lifeB && tick !== last.lifeB) {
        last.lifeB = tick;
        drawLife(lifeB, lifeBoxB, camB, t, DUOMO_LANTERN);
      }
    }
    updateWall(wallTop, ground.bottom, dt, still);

    // the mesh: over the view from the tower wherever it shows; the pointer parts it
    const overView = (aOn || bandOn) && !still;
    let want = pointer.on && overView;
    if (want) {
      const inBand = bandOn && band && pointer.y >= band.top && pointer.y <= band.bottom;
      if (pointer.y >= wallTop && !inBand) want = false;
      else for (const r of opts.clear()) if (pointer.x >= r.left && pointer.x <= r.right && pointer.y >= r.top && pointer.y <= r.bottom) want = false;
    }
    pointer.k = want ? Math.min(1, pointer.k + dt * 9 + (dt ? 0 : 1)) : Math.max(0, pointer.k - dt * 5);
    const meshOn = (aOn && s > 0.25) || bandOn;
    mesh.style.display = meshOn ? 'block' : 'none';
    if (meshOn) {
      const title = opts.title?.() ?? null;
      const key = `${Math.round(s * 200)}|${pointer.k.toFixed(3)}|${pointer.k > 0 ? `${pointer.x | 0},${pointer.y | 0}` : ''}|${title ? `${title.left | 0},${title.top | 0},${title.bottom | 0}` : ''}`;
      if (key !== last.meshKey) {
        last.meshKey = key;
        drawMesh(s, title);
      }
    }
    last.s = s;
    if (!still && pinT === null) raf = requestAnimationFrame(frame);
  }
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const render = () => {
    last.s = NaN;
    last.meshKey = '';
    last.lifeA = last.lifeB = -1;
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
  layout();
  wake();

  return {
    render,
    relayout: () => {
      holesKey = '';
      render();
    },
    state: () => {
      const s0 = sunOf(DUOMO_FIRST);
      const canvases = [...host.querySelectorAll('canvas')].filter((c) => c.offsetParent !== null || getComputedStyle(c).display !== 'none');
      return {
        s: pinP !== null ? pinP * G : opts.screens(),
        tier,
        px,
        size: [W, H],
        focal: camA.f,
        sun: s0,
        sides: sidesInSun(s0.azimuth, s0.altitude).map((x) => `${x.name} ${x.bearing.toFixed(1)}: ${x.cos.toFixed(2)}`),
        shadow: towerShadow(s0.azimuth, s0.altitude),
        shadowMinute: Number.isFinite(minuteMs) ? new Date(minuteMs).toISOString() : null,
        shadowEdgePx: Number.isFinite(minuteMs) ? edgeX(minuteMs) : null,
        firstMs: firstMs(),
        pointer: { ...pointer },
        canvases: canvases.length,
        megapixels: canvases.map((c) => +((c.width * c.height) / 1e6).toFixed(2)),
        tiles: tiles.size,
        ppm,
      };
    },
    move: (x, y) => {
      pointer.x = x;
      pointer.y = y;
      pointer.on = true;
      pointer.k = 1;
      render();
    },
    leave: () => {
      pointer.on = false;
      pointer.k = 0;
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
