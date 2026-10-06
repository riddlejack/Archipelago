// The Duomo, Florence: the scene that opens the city (Brunelleschi's dome seen from the top of Giotto's bell tower
// through the wire of its cage, on a February afternoon: the lantern and the dome's shoulders, the title on the sky
// beside them) and the ground of all of Florence's photographs (the cathedral's marble cladding, a wall the
// photographs hang on). Mounted in the room by duomoGround() (_light.ts) and on the lab page, /lab/holy-cities-duomo,
// by mountDuomo(). The dome, drum and lantern: _duomo-model.ts. The sky, its cloud, the horizon and the cladding:
// _duomo-ground.ts.
//
// October 5, 2026 (Jack's review: the title scene and the marble behind the photographs kept; the band between the rows
// and the long passage not): the scene is one still composition that the page uncovers and covers again. Nothing in
// it is moved by the scroll. Left out that day, and in the history of this file (commit 18f766e and before): the
// stair's dark and its arched opening, the ribs drawing in, the view closing on the lantern and coming down the dome,
// the lantern's band between the rows, the bell tower's shadow creeping on the marble, the pointer's warmth on it.
//
// WHAT IS DRAWN FROM WHAT
//   The view. From the top of Giotto's bell tower toward the dome: the eye 1.7 m under the tower's cited top
//     (estimated), on the terrace's east side, 99 m from the dome's axis by the two OpenStreetMap footprints. The
//     dome's axis lies at bearing 73° from there, so the rib between the west and south-west sides comes almost
//     straight at the eye, as frame florence-20250215-004 has it. The lens is a short telephoto: the dome is 0.55 of
//     the focal length wide at its springing and is set to 72% of the scene's width (the window right of the rail).
//     The window holds the cross, the lantern and the dome's upper shoulders; the drum is below it.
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
//     tower, so none of it is drawn.
//   The lantern. Eight sides, eight buttresses with scrolls, eight tall round-headed windows, a cone, a gilt ball and
//     a cross (cited). Every height and width inside it is read off frame -004, with the gallery's width (15 m,
//     from the arc) as the scale: estimated. The visitors on the gallery are in frame -004; here they walk.
//   The sun. _sun.ts (NOAA's equations) for the tower's place at frame -003's minute (15:23 local, sun 21.3° up at
//     226.1°). The sun stood square to the south-west side (it looks toward 226.3°); the west and south sides took it
//     at 45°; the north-west and south-east sides were edge-on to it; the three northern and eastern sides were in
//     shade. Each tile and block takes its tone from the sun's angle on its own face, each rib throws its shadow on
//     the field beside it away from the sun, and each round window's reveal is lit on the side that faces the sun.
//   The cloud's shadow. Broad soft shapes that cross the dome's sunlit sides on their own clock and leave the
//     shaded sides as they were. Drawn: no record of that afternoon's cloud or wind is behind it.
//   The cladding. White marble from Carrara, green from Prato, red from Siena (SOURCES). The pattern of piers, framed
//     panels, pointed blind arches and inlaid bands is after frames -006 and -003, not measured, and the green and red
//     are drawn much paler than the stone so that dark ink keeps its contrast on every tone and the photographs keep
//     the eye.
//   The sky and the horizon. The sky's colours from frames -005 and -007, set paler than their exposure for the
//     ink's sake. The high cloud is after the wisps on frame -004's horizon; its drift is drawn. The hills and the
//     far town under them are after the background of frame -005: no hill or building in them is a real one, and
//     under them there is haze and nothing else (the cathedral's own roofs and the near town are left out).
//   The cage (switched off, WIRE below; October 5, 2026, Jack: with no context the viewer may not know what is on the
//     screen, and the cage was wire, not a net of that colour). It was the cage at the tower's top that frame -005 is
//     shot through, drawn as the broad soft bands a lens focused on the dome makes of wire that close; the pointer was
//     the lens put to the wire. The code stays here; nothing of it is built or listens while WIRE is false.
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
// THE PAGE
//   The track (DUOMO_SCREENS long, the title pinned in it) opens Florence's first section; the rows follow it. The
//   scene is fixed to the window and shows from the track's top down: the track's top is a soft edge out of the
//   room's own ground (DUOMO_HEAD of a screen, in the room's --ambient, so the two never step), travelling with the
//   page. The marble is part of the page: hung from the track, it starts DUOMO_WALL_LEAD of a screen above the first
//   row with its cornice, rises over the dome with the page, runs behind every photograph of Florence's two sections
//   and under the rail, and fades out (a mask: whatever ground is beneath shows) over DUOMO_FOOT of a screen to the
//   foot of the last section. So the scroll moves the page and nothing else: where the soft top edge and the cornice
//   stand decides how much of the dome is uncovered; the cloud, its shadow and the people run on the scene's own clock;
//   the marble is still. Nothing answers the pointer.
//
// HOW IT IS DRAWN
//   2D canvases in flat tone and line, each of at most 2.5 megapixels, each drawn once. The dome: bands one over
//   another at 2 px per CSS px (four at 2000 by 1200). The horizon: one strip. The marble: tiles in the page at 1.5 px,
//   drawn as they come within a screen of the window and dropped a little beyond that. Redrawn while the dome is on screen:
//   the cloud's shadow (half a px per CSS px, twenty times a second), the people on the gallery (a small canvas,
//   twelve times a second). The sky is a gradient, the cloud a picture made once and laid as a background. The window
//   onto the scene is one box moved by transforms only.
//
// HOUSE RULES KEPT
//   Behind the photographs; nothing is drawn over one and the pointer does nothing over one. Idle when the dome is out
//   of view or the tab is hidden; nothing is built until the track is near. governor.ts tiers: 0 full, 1 to 3 fewer
//   pixels (1.5, 1.25, 1 to a CSS pixel), 4 the still frame. Reduced motion and phones (lite()): the still frame (cloud,
//   its shadow and the people where they stand at T0). Debug: ?t=<seconds> pins the clock, ?tier=0..4, ?calm=0..1 the marble's inlay. window.__duomo: state(), move(x, y), leave(), render().
import { governor } from '../../../components/room/governor';
import { camera, domeBox, domeSpan, drawDome, drawLit, galleryPoint, oculusFoot, railing, sidesInSun, sunVector, EYE, RANGE, DRUM_FOOT, LANTERN_TOP, TOWER_H, type Cam, type Scene, type V3 } from './_duomo-model';
import { cloudTextureInParts, drawHorizon, drawWall, shadowTexture, skyCss, MARBLE_BG } from './_duomo-ground';
import type { LightContext, LightHandle } from './_light';
import { announce, lite } from './_titles';

/** The track's length in screens (the title is pinned in it; the first row follows it). */
export const DUOMO_SCREENS = 1.5;
/** The marble's cornice stands this many screens above the first photograph's top. */
export const DUOMO_WALL_LEAD = 0.33;
/** The soft top edge of the scene, out of the room's ground, in screens. */
export const DUOMO_HEAD = 0.25;
/** The marble's fade into the room's ground at its foot, in screens. */
export const DUOMO_FOOT = 0.25;
/** The title shows from this far into the track (screens risen) until the cornice comes near its lines. */
export const DUOMO_TITLE_FROM = 0.88;
/** How far the marble's green and red go toward its white, so that the photographs keep the eye. */
export const MARBLE_CALM = 0.45;
/** The cage's wire over the view, and the pointer as the lens put to it: off since October 5, 2026 (the header). */
const WIRE = false;
/** The photograph whose minute lights the dome. */
export const DUOMO_FIRST = 'florence-20250215-003';
/** The tower, as the colophon words it. */
export const TOWER = { feet: 277.9, metres: TOWER_H, steps: 414 } as const;
/** The dome's width at its springing as a share of the scene's width (the window right of the rail). */
export const DUOMO_SHARE = 0.72;

const BUDGET_PX = 2.5e6;
const TIER_PX = [2, 1.5, 1.25, 1, 2];
const T0 = 30;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface Rect { left: number; top: number; right: number; bottom: number }
export interface DuomoSun { utc: string; azimuth: number; altitude: number }
/** Where things stand in the page, document CSS px, read when the page's boxes move (never in a frame). */
export interface DuomoGeometry {
  /** the track's top, and its left edge in the window */
  trackTop: number;
  trackLeft: number;
  /** the marble: its cornice and its foot */
  marbleTop: number;
  marbleBottom: number;
  /** the rail's width (the dome keeps right of it; the inlay is paler under it); 0 where there is no rail */
  rail: number;
}
export interface DuomoOptions {
  /** The scene's track in the page: the marble is made a child of it (it must be positioned and stack its own). */
  track: HTMLElement;
  geometry: () => DuomoGeometry;
  /** The photographs' rectangles in the window (CSS px): the pointer does nothing there. */
  clear: () => Rect[];
  /** Each photograph's corrected instant and sun (from _sun-table.ts at page build); DUOMO_FIRST's lights the dome. */
  suns: Record<string, DuomoSun>;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface DuomoHandle {
  /** whether its animation loop is running */
  looping: () => boolean;
  wake: () => void;
  render: () => void;
  relayout: () => void;
  /** where the cornice stands in the window now (CSS px) */
  cornice: () => number;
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
  const pinT = q.has('t') ? Number(q.get('t')) : null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || lite(); // a phone: the still
  const hovers = matchMedia('(hover: hover)').matches;
  const gov = governor();

  host.style.overflow = 'hidden';
  host.style.contain = 'strict';
  // the window onto the scene: its top is the track's top (or the window's), and what is in it stays put
  const win = el('div', host, 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;will-change:transform;visibility:hidden;');
  const inner = el('div', win, 'position:absolute;left:0;top:0;width:100%;height:100%;will-change:transform;');
  const view = el('div', inner, 'position:absolute;left:0;top:0;');
  const meshWrap = el('div', inner, `position:absolute;inset:0;overflow:hidden;pointer-events:none;${WIRE ? '' : 'display:none;'}`);
  const mesh = el('canvas', meshWrap, 'position:absolute;will-change:transform;');
  // the soft top edge: the room's own ground (whatever --ambient is there) going clear
  const feather = el('div', win, 'position:absolute;left:0;top:0;width:100%;will-change:transform;background:linear-gradient(to bottom, var(--ambient, #e6dccb) 0%, color-mix(in oklab, var(--ambient, #e6dccb) 72%, transparent) 30%, color-mix(in oklab, var(--ambient, #e6dccb) 22%, transparent) 70%, transparent 100%);');
  // the marble, in the page
  const marble = document.createElement('div');
  marble.setAttribute('aria-hidden', 'true');
  marble.dataset.duomoMarble = '';
  marble.style.cssText = `position:absolute;z-index:-1;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;background:${MARBLE_BG};`;
  opts.track.appendChild(marble);

  let W = 0, H = 0, px = 2, tier = gov.tier, built = false;
  let geo: DuomoGeometry = opts.geometry();
  let share = 0;
  let camA: Cam = camera(1, 0, 0);
  let boxA: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  let cloudA: HTMLDivElement | null = null;
  let cloudW = 1, cloudUrl = '';
  // The cloud's picture is made ahead, a few rows at a time while the page is idle, and encoded off the main thread
  // (made in one piece as the scene came near it was a frame of about 230 ms).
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
  let detail: Strips | null = null;
  let shade: HTMLCanvasElement | null = null, litMask: HTMLCanvasElement | null = null, shadeTex: HTMLCanvasElement | null = null;
  let shadeScale = 0.5;
  let life: HTMLCanvasElement | null = null;
  let lifeBox: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  /** Paintings waiting their turn: one a frame while the dome is still off screen, so that no frame carries them all. */
  const jobs: (() => void)[] = [];

  // the marble's tiles
  const tiles = new Map<string, HTMLCanvasElement>();
  const TILE_H = 600;
  // how far the marble's inlay goes toward its white (?calm=0..1 to compare)
  const calm = q.has('calm') ? clamp(Number(q.get('calm'))) : MARBLE_CALM;
  let tileW = 1000, tileCols = 2, wallPx = 1.5, ppm = 56, marbleKey = '', marbleH = 0, marbleW = 0;

  const sunOf = (id: string): DuomoSun => opts.suns[id] ?? opts.suns[DUOMO_FIRST] ?? { utc: '2025-02-15T14:23:01Z', azimuth: 226.2, altitude: 21.3 };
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

  function paintStrips(st: Strips, fn: (s: Scene) => void, cam: Cam, photo: string): void {
    let y = st.box.top;
    st.els.forEach((c, i) => {
      const y0 = y, y1 = y + st.heights[i];
      jobs.push(() => {
        if (!c.isConnected) return;
        const ctx = c.getContext('2d')!;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.setTransform(px, 0, 0, px, -st.box.left * px, -y0 * px);
        fn({ ...sceneOf(ctx, cam, photo, true), y0, y1 });
      });
      y = y1;
    });
  }

  /** The scene: built once the track is near, again when the window's size or the governor's tier changes. */
  function layout(): void {
    W = host.clientWidth;
    H = host.clientHeight;
    if (!W || !H) return;
    built = true;
    tier = gov.tier;
    px = Math.min(Math.max(1, devicePixelRatio || 1), TIER_PX[tier]);
    view.replaceChildren();
    jobs.length = 0;
    detail = null;
    cloudA = null;
    shade = litMask = life = null;
    // the lens: the dome's springing 72% of the scene's width; in a window too tall for that, long enough that the
    // dome from its round windows' feet to its cross is taller than the window
    const rail = W < 900 ? 0 : geo.rail || clamp(0.15 * W, 240, 300);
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
    view.style.width = `${W}px`;
    view.style.height = `${H}px`;
    el('div', view, `position:absolute;left:0;top:0;width:${W}px;height:${H}px;background:${skyCss(camA)};`);
    // the cloud: a picture made once, laid twice over and drifting
    if (!cloudUrl) {
      // (not made ahead in time, the page having been opened here or jumped here: all at once)
      cloudAhead = true;
      cloudUrl = cloudParts.canvas().toDataURL('image/png');
    }
    const cloudH = Math.max(120, Math.round(hy - 0.02 * f));
    cloudW = Math.round(Math.max(2.2 * W, cloudH * 3.4));
    cloudA = el('div', view, `position:absolute;left:0;top:0;width:${W + cloudW}px;height:${cloudH}px;background:url(${cloudUrl}) 0 0 / ${cloudW}px ${cloudH}px repeat-x;will-change:transform;`);
    // the horizon: one strip about the eye's level
    const hTop = Math.floor(hy - 0.1 * f), hBot = Math.ceil(hy + 0.125 * f);
    if (hTop < H) {
      const hScale = Math.min(px, 1.5, Math.sqrt(2.4e6 / (W * (hBot - hTop))));
      const horizon = el('canvas', view, `position:absolute;left:0;top:${hTop}px;width:${W}px;height:${hBot - hTop}px;`);
      horizon.width = Math.round(W * hScale);
      horizon.height = Math.round((hBot - hTop) * hScale);
      jobs.push(() => {
        const ctx = horizon.getContext('2d')!;
        ctx.setTransform(hScale, 0, 0, hScale, 0, -hTop * hScale);
        drawHorizon(ctx, camA, 0, W);
      });
    }
    // the dome, as far down as the window reaches
    const b = domeBox(camA, DRUM_FOOT - 16);
    boxA = { left: Math.max(0, Math.floor(b.left)), top: Math.max(0, Math.floor(b.top)), right: Math.min(W, Math.ceil(b.right)), bottom: Math.min(H + 2, Math.ceil(b.bottom)) };
    const bw = boxA.right - boxA.left, bh = boxA.bottom - boxA.top;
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
    if (WIRE) buildMesh();
    feather.style.height = `${Math.round(DUOMO_HEAD * H)}px`;
    last.lifeA = last.shade = -1;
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

  // --- the marble -------------------------------------------------------------------------------------------------------
  // In the page, hung from the track: placed when the page's boxes move; its tiles drawn as they come near.

  function placeMarble(): void {
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = Math.max(0, Math.round(geo.marbleBottom - geo.marbleTop));
    const vh = window.innerHeight;
    marble.style.left = `${(-geo.trackLeft).toFixed(1)}px`;
    marble.style.top = `${(geo.marbleTop - geo.trackTop).toFixed(1)}px`;
    marble.style.width = `${w}px`;
    marble.style.height = `${h}px`;
    const fade = Math.round(DUOMO_FOOT * vh);
    const m = `linear-gradient(to bottom, #000 0, #000 calc(100% - ${fade}px), rgba(0,0,0,0.5) calc(100% - ${Math.round(fade / 2)}px), transparent 100%)`;
    if (marble.style.maskImage !== m) {
      marble.style.maskImage = m;
      marble.style.setProperty('-webkit-mask-image', m);
    }
    // a new width, density or rail: every tile again; a new height: the foot's tiles again
    wallPx = Math.min(Math.max(1, devicePixelRatio || 1), 1.5, TIER_PX[gov.tier]);
    const key = `${w}|${wallPx}|${geo.rail}`;
    if (key !== marbleKey) {
      marbleKey = key;
      for (const c of tiles.values()) c.remove();
      tiles.clear();
      ppm = 0.028 * Math.max(w, 900);
      tileCols = Math.max(1, Math.ceil((w * TILE_H * wallPx * wallPx) / BUDGET_PX));
      tileW = Math.ceil(w / tileCols);
    } else if (h !== marbleH) {
      const lastRow = Math.floor(Math.min(h, marbleH) / TILE_H);
      for (const [k, c] of tiles) if (Number(k.split(':')[1]) >= lastRow) { c.remove(); tiles.delete(k); }
    }
    marbleW = w;
    marbleH = h;
  }

  /** Draws the tiles in and near the window (those in it first, all of them; then up to two more a frame); drops the
   *  far ones. Says whether any near tile is still to draw. */
  function updateMarble(): boolean {
    if (!marbleH || !marbleW) return false;
    const vh = window.innerHeight;
    const top = geo.marbleTop - window.scrollY; // the marble's top in the window
    if (top > 2.2 * vh || top + marbleH < -1.2 * vh) {
      if (tiles.size && (top > 3.5 * vh || top + marbleH < -2.5 * vh)) {
        for (const c of tiles.values()) c.remove();
        tiles.clear();
      }
      return false;
    }
    const rows = Math.ceil(marbleH / TILE_H);
    const seen0 = Math.max(0, Math.floor(-top / TILE_H)), seen1 = Math.min(rows - 1, Math.floor((vh - top) / TILE_H));
    // ahead: half a screen above the window and a screen below it; dropped a tile's height beyond that
    const near0 = Math.max(0, Math.floor((-top - 0.5 * vh) / TILE_H)), near1 = Math.min(rows - 1, Math.floor((2 * vh - top) / TILE_H));
    for (const [k, c] of tiles) {
      const row = Number(k.split(':')[1]);
      if (row < near0 - 1 || row > near1 + 1) {
        c.remove();
        tiles.delete(k);
      }
    }
    const plain = marbleW >= 960 && geo.rail > 0 ? geo.rail + 12 : 0;
    const draw = (row: number, col: number) => {
      const th = Math.min(TILE_H, marbleH - row * TILE_H);
      const tw = Math.min(tileW, marbleW - col * tileW);
      if (th <= 0 || tw <= 0) return;
      const c = el('canvas', marble, `position:absolute;left:${col * tileW}px;top:${row * TILE_H}px;width:${tw}px;height:${th}px;`);
      c.width = Math.round(tw * wallPx);
      c.height = Math.round(th * wallPx);
      const ctx = c.getContext('2d')!;
      ctx.scale(wallPx, wallPx);
      drawWall(ctx, col * tileW, row * TILE_H, tw, th, ppm, [], plain, calm);
      tiles.set(`${col}:${row}`, c);
    };
    for (let row = seen0; row <= seen1; row++) for (let col = 0; col < tileCols; col++) if (!tiles.has(`${col}:${row}`)) draw(row, col);
    let more = 2, missing = false;
    for (let row = near0; row <= near1; row++) {
      for (let col = 0; col < tileCols; col++) {
        if (tiles.has(`${col}:${row}`)) continue;
        if (more-- > 0) draw(row, col);
        else missing = true;
      }
    }
    return missing;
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

  const pointer = { x: 0, y: 0, on: false, k: 0, ox: 0, oy: 0 };
  const last = { lifeA: -1, shade: -1, now: 0 };
  const start = performance.now();
  let raf = 0;
  let flushAll = false;
  let shownOn = false;

  function frame(now: number): void {
    raf = 0;
    if (document.hidden) return;
    const vh = window.innerHeight;
    const y = window.scrollY;
    const tTop = geo.trackTop - y, corn = geo.marbleTop - y;
    // near: the scene is built and its paintings done ahead; on: some of the dome is uncovered in the window
    const near = tTop < 3 * vh && corn > -vh;
    const on = tTop < vh && corn > 0;
    if (near && (!built || gov.tier !== tier || host.clientWidth !== W || host.clientHeight !== H)) layout();
    const still = reduced || tier >= 4;
    const dt = last.now ? Math.min(0.1, (now - last.now) / 1000) : 0;
    if (opts.reportFrames && on && last.now && !still && !jobs.length) gov.frame(now - last.now, now);
    last.now = on ? now : 0;
    const t = pinT ?? (still ? T0 : T0 + (now - start) / 1000);

    if (near && jobs.length) {
      const all = on || still || pinT !== null || flushAll;
      do jobs.shift()!();
      while (all && jobs.length);
    }
    flushAll = false;

    if (on !== shownOn) {
      shownOn = on;
      win.style.visibility = on ? 'visible' : 'hidden';
      if (!on) last.lifeA = last.shade = -1;
    }
    if (on && W && H) {
      // the window onto the scene: from the track's top (or the window's) down; the scene itself stays where it is
      const Y = Math.max(0, Math.round(tTop * 2) / 2);
      win.style.transform = `translate3d(0,${Y}px,0)`;
      inner.style.transform = `translate3d(0,${-Y}px,0)`;
      feather.style.transform = `translate3d(0,${(Math.round(tTop * 2) / 2 - Y).toFixed(1)}px,0)`;
      // cloud: its own slow drift, coming round
      if (cloudA) cloudA.style.transform = `translate3d(${(-((t * 9) % cloudW)).toFixed(2)}px,0,0)`;
      // its shadow on the dome, twenty times a second
      const tick20 = Math.floor(t * 20);
      if (tick20 !== last.shade && !jobs.length) {
        last.shade = tick20;
        drawShade(t);
      }
      // the people, twelve times a second
      const tick = Math.floor(t * 12);
      if (life && tick !== last.lifeA) {
        last.lifeA = tick;
        drawLife(life, lifeBox, camA, t, DUOMO_FIRST);
      }
      // the pointer (with the wire only): over the uncovered dome it is the lens at the wire
      let wantLens = false;
      if (WIRE && pointer.on && !still && hovers && pointer.y > Math.max(0, tTop) && pointer.y < corn) {
        wantLens = true;
        for (const r of opts.clear()) if (pointer.x >= r.left && pointer.x <= r.right && pointer.y >= r.top && pointer.y <= r.bottom) wantLens = false;
      }
      pointer.k = wantLens ? Math.min(1, pointer.k + dt * 5 + (dt ? 0 : 1)) : Math.max(0, pointer.k - dt * 3);
      // the wire shifts a little against the dome as the lens moves (it is a hand's breadth away; the dome is 99 m)
      const txo = pointer.on && !still ? -(pointer.x - W / 2) * 0.05 : 0, tyo = pointer.on && !still ? -(pointer.y - H / 2) * 0.05 : 0;
      const follow = dt ? 1 - Math.exp(-dt * 6) : 1;
      pointer.ox += (txo - pointer.ox) * follow;
      pointer.oy += (tyo - pointer.oy) * follow;
      if (WIRE) {
        meshWrap.style.opacity = still || !hovers ? '0.5' : '1';
        placeMesh();
      }
    }
    const missing = updateMarble();
    if ((on && !still && pinT === null) || (near && jobs.length) || missing) raf = requestAnimationFrame(frame);
  }
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const render = () => {
    last.lifeA = last.shade = -1;
    flushAll = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    frame(performance.now());
  };
  const relayout = () => {
    geo = opts.geometry();
    placeMarble();
    if (built && geo.rail !== railBuilt) built = false;
    railBuilt = geo.rail;
    wake();
  };
  let railBuilt = geo.rail;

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
  if (WIRE) {
    addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    addEventListener('blur', onLeave);
  }
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onResize);
  gov.onChange(() => {
    placeMarble();
    wake();
  });
  placeMarble();
  wake();

  return {
    looping: () => raf !== 0,
    wake,
    render,
    relayout,
    cornice: () => geo.marbleTop - window.scrollY,
    state: () => {
      const s0 = sunOf(DUOMO_FIRST);
      const shown = [...host.querySelectorAll('canvas'), ...marble.querySelectorAll('canvas')].filter((c) => {
        for (let e: HTMLElement | null = c; e && e !== host && e !== marble; e = e.parentElement) if (getComputedStyle(e).display === 'none' || getComputedStyle(e).visibility === 'hidden') return false;
        const r = c.getBoundingClientRect();
        return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      });
      return {
        screens: (window.scrollY + innerHeight - geo.trackTop) / innerHeight,
        trackTop: geo.trackTop - window.scrollY,
        cornice: geo.marbleTop - window.scrollY,
        marble: [geo.marbleTop, geo.marbleBottom],
        on: shownOn,
        looping: raf !== 0,
        tier,
        px,
        wallPx,
        size: [W, H],
        rail: geo.rail,
        focal: camA.f,
        domeShareOfScene: share,
        sun: s0,
        sides: sidesInSun(s0.azimuth, s0.altitude).map((x) => `${x.name} ${x.bearing.toFixed(1)}: ${x.cos.toFixed(2)}`),
        pointer: { ...pointer },
        jobs: jobs.length,
        canvases: shown.length,
        megapixels: shown.map((c) => +((c.width * c.height) / 1e6).toFixed(2)),
        megapixelsTotal: +shown.reduce((a, c) => a + (c.width * c.height) / 1e6, 0).toFixed(1),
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
      marble.remove();
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * In the room (_light.ts): the track is `[data-hc-passage="duomo"]`, the first thing in #florence, and holds the
 * title; the rows of #florence follow it and those of #florence-street follow them. The marble runs from
 * DUOMO_WALL_LEAD of a screen above #florence's first photograph to the foot of #florence-street (the room's plain
 * gap into Elsewhere's dark comes after it). The title shows from DUOMO_TITLE_FROM screens into the track until the
 * cornice comes within TITLE_CLEAR px of its lines.
 */
const TITLE_CLEAR = 48;

export function duomoGround(ctx: LightContext): LightHandle {
  const sec = ctx.section('florence');
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="duomo"]');
  const none: LightHandle = { relayout() {}, destroy() {} };
  if (!sec || !track) return none;
  const street = ctx.section('florence-street');
  const title = track.querySelector<HTMLElement>('[data-hc-title]');
  let suns: Record<string, DuomoSun> = {};
  try {
    suns = JSON.parse(title?.dataset.suns ?? '{}');
  } catch {
    suns = {};
  }
  const desk = window.matchMedia('(min-width: 960px)');
  let g: DuomoGeometry & { vh: number; photos: Rect[]; titleBottom: number } = { trackTop: 0, trackLeft: 0, marbleTop: 0, marbleBottom: 0, rail: 0, vh: 1, photos: [], titleBottom: 0 };
  const read = () => {
    const vh = window.innerHeight;
    const t = ctx.doc(track);
    const photos = ctx.photos('florence', 'florence-street');
    const first = photos.length ? Math.min(...photos.map((r) => r.top)) : t.bottom;
    const foot = ctx.doc(street ?? sec).bottom;
    let titleBottom = 0;
    if (title) {
      // where its lines stand while it is pinned
      const top = parseFloat(getComputedStyle(title).top) || 0;
      titleBottom = top + title.getBoundingClientRect().height;
    }
    g = {
      trackTop: t.top,
      trackLeft: t.left - window.scrollX,
      marbleTop: first - DUOMO_WALL_LEAD * vh,
      marbleBottom: foot,
      rail: desk.matches ? t.left - window.scrollX : 0,
      vh,
      photos,
      titleBottom,
    };
  };
  read();
  const inWindow = (r: Rect): Rect => ({ left: r.left - window.scrollX, right: r.right - window.scrollX, top: r.top - window.scrollY, bottom: r.bottom - window.scrollY });
  // its opacity is _titles.ts's; held on a fling, it is let go before the cornice comes up under its lines
  const until = () => g.marbleTop - g.titleBottom - TITLE_CLEAR;
  const said = announce(title, { ramp: 380, until });
  const h = mountDuomo(ctx.host, {
    track,
    geometry: () => g,
    clear: () => g.photos.map(inWindow).filter((r) => r.bottom > 0 && r.top < g.vh),
    suns,
  });
  (window as unknown as { __duomo: DuomoHandle }).__duomo = h;
  const sync = () => {
    const s = (window.scrollY + g.vh - g.trackTop) / g.vh;
    said.say(s >= DUOMO_TITLE_FROM && window.scrollY <= until() ? 1 : 0);
  };
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  sync();
  let box = '';
  return {
    relayout() {
      read();
      sync();
      const now = [g.trackTop, g.trackLeft, g.marbleTop, g.marbleBottom, g.rail, g.vh].map((v) => Math.round(v)).join(',');
      if (now !== box) {
        box = now;
        h.relayout();
      }
    },
    onScreen: () => h.looping(),
    destroy() {
      window.removeEventListener('scroll', onScroll);
      h.destroy();
    },
  };
}
