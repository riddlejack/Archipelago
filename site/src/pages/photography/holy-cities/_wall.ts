// The Western Wall's stone. Two pieces share the masonry below:
//   - in the room since October 5, 2026, the still ground under the Wall's and the Old City's photographs:
//     mountStone() and wallGround() at the end of this file (one line in _light.ts). Read "THE STILL GROUND" there.
//   - taken off the page that day (Jack ruled out the slit passage; the Wall's ground kept still) and kept on the lab page
//     /lab/holy-cities-wall: the passage out of the dark church into daylight on the Wall, and the stone walking and
//     relighting behind the rows, mountWall(). Everything from here to "THE STILL GROUND" describes that piece.
// Shaders: _wall-glsl.ts (STONE_FRAG, COMP_FRAG, MOTE_* for the passage; GROUND_FRAG for the still ground). The
// stone's fine relief: _wall-stone.py.
//
// WHAT IS DRAWN FROM WHAT
//   The sun. Its direction and height for the minute of the Wall photograph in view (the photographs' corrected times,
//     _sun-table.ts; the calculation, _sun.ts), turned into the Wall's own frame: the face of the Wall at the prayer
//     plaza looks toward 260° (a little south of west), so a sun at azimuth A and altitude h stands
//     cos h · cos(A − 170°) along the face (toward the viewer's right, which is south), sin h up, and
//     cos h · cos(A − 260°) out of the face. When that last number is zero or less the sun is behind the Wall, the
//     face is in its own shade, and it is drawn so: the sky's light and the pavement's, no rake.
//     Not modelled: cloud (Jack's frames of 7 February are in soft light; the page draws the clear-sky sun), and the
//     shadows of the buildings south of the plaza. The photographs are placed by their area (the plaza), not by a
//     standing point; the bearing is good to a degree or two, which matters only for the one frame taken as the sun
//     came round onto the face (11:33 on 7 February, 3° in front of it).
//   The masonry. A drawn block structure: courses 1.1 m and more in height, stones 0.8 m and more in length and no two
//     alike, each framed by a drafted margin 5 to 20 cm wide and 1.5 cm deep round a raised face (the view shows the
//     lowest three courses, from a metre above the pavement). More of the stones high on the Wall have weathered back into
//     rounded, runnelled, pitted blocks, as in Jack's frame of the three men; low down most are nearly as laid.
//   The stone's surface, from Jack's own frames of the Wall (the site's 2200 px renditions; _wall-stone.py):
//     - its grain: two textures synthesised from the statistics of his frames (Heeger and Bergen's method: the
//       histogram of the patch and of each of its bands, six octaves by four directions), one from the dressed face
//       above the soldier's head in jerusalem-20250207-004, one from the rough stone over the man's head in
//       jerusalem-20250207-002. No pixel of a photograph is on the page. A texture's value is read as tone and as
//       relief (dark is deep). Tone about its 7 cm mean: rms 0.117 on the dressed face, 0.187 on the rough.
//     - its colours, medians of bare stone in those frames: the dressed face 152,134,118; the grey wash under a
//       stone's top edge 154,152,152 (same lightness, the colour gone); the browner stone low down where the Wall is
//       touched 115,96,80; the pale weathered stone 166,161,158 (jerusalem-20250207-002 and -003).
//     - its staining: the grey wash over the top third of a stone and the dark slits in it (in the soldier frame
//       8.7% of the wash is slit, 3.3% of the clean face; slits 3 mm wide at the median and 7.5 mm at the 90th
//       percentile, a centimetre to five long), runs down the face from the joints, rust-pink veins.
//     jerusalem-20250209-004 (the prayer shawl) is the stone in shade: for that minute the sun is behind the face.
//   The plants: tufts hanging from the joints of the upper courses, as in jerusalem-20250207-003 (dark green,
//     20,22,10 to 37,42,25 in his frame's shade, with dry brown twigs 49,39,29). Their shapes are drawn, not traced,
//     and they stir on the scene's clock. No species is claimed.
//     Nothing is written on the Wall or placed in it.
//   The dark side of the door (the wall the door is in, its reveal, the paved floor, the day lying on the floor and
//     mirrored in it) is drawn, not surveyed: it stands for leaving the church, and is no particular doorway.
//
// SOURCES (read October 4, 2026)
//   The Wall's bearing: OpenStreetMap way 817206833 (the Western Wall prayer area), https://www.openstreetmap.org/way/817206833
//     (through https://nominatim.openstreetmap.org/search?q=Western+Wall+Jerusalem&format=json&polygon_geojson=1).
//     Its east edge is the Wall: 31.7764334 N 35.2345602 E to 31.7768797 N 35.2344696 E, which runs 350.2° / 170.2°;
//     the face looks along the perpendicular, 260.2°.
//   Stone sizes ("from 80 centimeters to 13.6 meters in length, and from 1.1 to 3.5 meters in height"; a chiselled
//     edge framing every Herodian stone; 45 courses, 28 above ground): The Western Wall Heritage Foundation, "Facts and
//     Figures", https://web.archive.org/web/20051214002214/http://english.thekotel.org/content.asp?Id=28
//   Margins 5 to 20 cm wide and 1.5 cm deep; the first seven courses above ground are Herodian; meleke limestone:
//     Wikipedia, "Western Wall", section "Height, courses, building stones", https://en.wikipedia.org/wiki/Western_Wall
//   Uneven weathering (fine-grained stones receded by up to tens of centimetres beside coarse-grained stones almost
//     unchanged): Hebrew University of Jerusalem, "Western Wall weathering: Extreme erosion explained", 2014,
//     https://phys.org/news/2014-08-western-wall-weathering-extreme-erosion.html
//   Texture synthesis: Heeger and Bergen, "Pyramid-based texture analysis/synthesis", SIGGRAPH 1995,
//     https://www.cns.nyu.edu/heegerlab/content/publications/Heeger-siggraph95.pdf
//   The sun: _sun.ts (NOAA Solar Calculator, https://gml.noaa.gov/grad/solcalc/calcdetails.html; checked against the
//     US Naval Observatory, https://aa.usno.navy.mil/data/api).
//
// THE PASSAGE, by s = how far the top of its track has come up from the foot of the window, in screens (G: the
//   track's height, _room.ts GAP_VH):
//   0 to 0.9     a slit of daylight opens in the dark and lies down the floor (in the room the last candles are still
//                guttering above it: the scene is laid over them as light until they are out, SCREEN_UNTIL)
//   0.9 to 2.3   the eye goes to the door; at the threshold it is dazzled (the whole window is glare for a moment:
//                the room changes its inks under it, INK_AT), and the courses come out of the glare stone by stone
//   2.42 on      the title, on the long stone of the tall course, until the photographs come (G)
//   then the Wall's rows on the stone, the view walking slowly along the Wall (half a window's width over the
//   section; the rail and the title stand on one long stone of a tall course, so no joint passes under their text);
//   at the section's foot the stone pales into the day ground.
//
// HOW IT IS DRAWN
//   The stone does not change while the page scrolls except by moving: its light changes only with the photograph in
//   view (the sun's minute). So its shader (a height field with a shadow march; dear) never runs for a frame of a
//   scroll. One WebGL2 canvas at the screen's own pixels:
//   - paints the lit stone once per sun into a sheet (a texture: the window, the length of the walk to its right,
//     and what the passage's zoom shows beyond the window's edges; 25 megapixels at 2000×1200 on a 2x screen), a
//     few rows a frame, before the Wall is on screen; a new sun's sheet is painted the same way while the old one
//     is shown and then takes over from it over FADE_S;
//   - draws every frame from that sheet: on the Wall's rows a texel to a pixel, so the stone is as sharp moving as
//     at rest; in the door passage through the passage's zoom, with the dark interior, the door, the glare and each
//     stone's own exposure worked out round it. The pointer's pool, the calm beside the photographs' rows and the
//     wash at the section's foot are arithmetic on the sheet's texel;
//   - in the door passage, once the picture has been still for SETTLE_MS, draws it with the stone's own shader in
//     strips of at most 2.5 megapixels, a strip a frame, and shows that when whole (the passage's zoom is not the
//     sheet's scale, so at rest it is drawn as it always was).
//   The dust is a second, transparent WebGL canvas (at most 2.5 megapixels); the plants are SVG. A frame in which
//   nothing has changed costs the dust and the plants only.
//
// HOUSE RULES KEPT
//   The passage's progress is the page's (scroll decides it; the same picture arriving from above or below); the dust
//   and the plants run on the scene's own clock. Idle when the page says it is out of view or the tab is hidden.
//   governor.ts tiers: 0 full, 1 to 3 the canvas and its sheet at smaller buffers, 4 the still frame. Reduced motion: the
//   still frame (the dust where it hangs, the plants at rest); the page's place still decides the picture.
//   Debug: ?p=0..1 pins the passage, ?descent=0..1 the view's place on the Wall, ?t=<seconds> the clock (no loop),
//   ?photo=<id> the sun, ?tier=0..4 the governor's tier, ?wall=quick draws at the middle tiers' px (a canvas pixel to two of a 2x screen's).
import { governor } from '../../../components/room/governor';
import { VERT, STONE_FRAG, COMP_FRAG, MOTE_VERT, MOTE_FRAG, GROUND_FRAG } from './_wall-glsl';
import type { LightContext, LightHandle } from './_light';
import texAUrl from './_wall-stone-a.webp?url';
import texBUrl from './_wall-stone-b.webp?url';

/** The direction the Wall's face looks toward, degrees clockwise from north (see SOURCES). */
export const WALL_FACE_BEARING = 260.2;
/**
 * Course boundaries in metres above the pavement: courses 1.1 m and more (see SOURCES). The third course is the tall
 * one the rail and the title stand on: its foot is fixed, and its top is raised (to 3.5 m at most, the tallest the
 * source gives) until its upper joint is above the window, so no joint ever runs under the rail's text.
 */
export const WALL_COURSES = [0, 1.45, 2.6, 4.7, 5.85, 7.0, 8.2, 9.4, 10.6] as const;
const TALL_COURSE = 2;
/** The window's height in metres of Wall once the passage is over. */
export const WALL_METRES_PER_SCREEN = 3.6;
/**
 * The long stone of that course, which the title and the rail stand on, metres from the title's left edge (stones
 * run to 13.6 m; this one is 5.7 m). Like every stone its wash, slits and runs are its own; it is one of those that
 * have not weathered back and has no cavity.
 */
const LONG_STONE: [number, number] = [-1.3, 4.4];
/** The view walks this far along the Wall while the photographs pass, as a share of the window's width (less, where the long stone would leave the rail). */
const WALK = 0.5;
/** The Wall photographs in the room's order; the first is the sun the passage is lit by. */
export const WALL_PHOTOS = ['jerusalem-20250207-004', 'jerusalem-20250209-004', 'jerusalem-20250207-003', 'jerusalem-20250207-002', 'jerusalem-20250207-005'] as const;

/** The passage's timeline in screens (see the top). */
const S_SLIT = 0.9;
const S_RESOLVED = 2.3;
const P_SLIT = 0.16;
const S_TITLE_IN: [number, number] = [2.42, 2.52];
/** The passage's progress where the eye is dazzled and the room changes its inks (the shader's dazzle ramp is round it). */
const P_INK = 0.396;
/** The scene is laid over the candle ground as light (mix-blend-mode: screen) until the candles are out. */
const SCREEN_UNTIL = 0.72;
/** How much of a screen the section's foot rises through while the stone pales into the day ground. */
const WASH = 0.75;

const BUDGET_PX = 2.5e6;
const SETTLE_MS = 140;
/** The passage's progress from which the picture is the Wall alone, every stone out of the glare (the shader's own numbers). */
const P_SHEET = 0.88;
/** The most a sheet of lit stone may hold, px (25.1 million at 2000×1200 on a 2x screen); a larger window's is coarser than its screen. */
const SHEET_PX = 26e6;
/**
 * How much of a sheet is painted in a frame, px of the stone's shader: while the page moves, at rest, and with a
 * stale sheet on screen (a new window size). On Jack's M5 Pro, with six other headless Chromes drawing, a megapixel
 * of that shader was about 13 ms of the card (the old quick pass: 2.4 megapixels thirty times a second kept it
 * busy 2,950 ms of 3,150). So a whole sheet is about a third of a second of the card: 81 frames of a scroll at 4 ms
 * each, or 25 frames at rest.
 */
const BAKE_MOVING = 0.3e6;
const BAKE_REST = 1.0e6;
const BAKE_FAST = 2.5e6;
/** A new sun's sheet takes over from the old one in this long, seconds. */
const FADE_S = 1.1;
const TIER_SCALE = [1, 0.86, 0.72, 0.6, 1];
const RAD = Math.PI / 180;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const ss = (a: number, b: number, x: number) => sm((x - a) / (b - a));

/** The passage's progress (the shader's uP) at s screens. */
export function passageAt(s: number): number {
  if (s <= 0.02) return 0;
  if (s < S_SLIT) return P_SLIT * Math.pow((s - 0.02) / (S_SLIT - 0.02), 0.85);
  return Math.min(1, P_SLIT + ((1 - P_SLIT) * (s - S_SLIT)) / (S_RESOLVED - S_SLIT));
}
/** Where, in screens, the room's inks change (the dazzle). */
export const INK_AT = S_SLIT + ((P_INK - P_SLIT) * (S_RESOLVED - S_SLIT)) / (1 - P_SLIT);
/** The title's presence at s screens, on a track G screens long: in once the stone fills the window, out as the photographs come. */
export const wallTitleK = (s: number, G: number) => ss(S_TITLE_IN[0], S_TITLE_IN[1], s) * (1 - ss(G - 0.05, G + 0.12, s));

export interface WallSun {
  /** Degrees clockwise from north. */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
}
export interface WallProgress {
  /** 0 in the dark, 1 with the Wall's face filling the window in sun. */
  passage: number;
  /** 0 until the photographs come, 1 at their end: the view walks slowly along the Wall. */
  descent: number;
  /** 0, then to 1 as the section's foot leaves: the stone pales into the day ground. */
  wash?: number;
}
export interface WallRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface WallOptions {
  /** The passage's progress, read every frame (the page works it out from scroll). */
  progress: () => WallProgress;
  /** The photograph in view, or null before any is. */
  photo: () => string | null;
  /** The photographs' rectangles in the window (CSS px): beside their rows the stone is a little lower in contrast, and the pointer does nothing over them. */
  calm: () => WallRect[];
  /** The sun for each Wall photograph (built from _sun-table.ts at page build). */
  suns: Record<string, WallSun>;
  /** CSS px from the window's left edge to the title's left edge: the long stone lies under it. */
  anchorX?: () => number;
  /** CSS px from the window's top to the foot of the rail's text while it is pinned: the tall course's lower joint lies under it. */
  textBottom?: () => number;
  /** CSS px: the right edge of the rail's text. The long stone never leaves it. */
  textRight?: () => number;
  /** CSS px to the middle of the photograph column: the door opens there. */
  doorX?: () => number;
  /** The day ground the stone pales into at the section's foot, sRGB 0..1. */
  day?: () => [number, number, number];
  /** False while the Wall's stretch of the page is out of view: the scene idles. */
  active?: () => boolean;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface WallHandle {
  canvas: HTMLCanvasElement | null;
  /** Draw once now (after a layout change). */
  render: () => void;
  /** Numbers for checks. */
  state: () => { megapixels: number[]; pxPerCss: number; sharp: boolean; rest?: boolean; painting?: boolean; fade?: number; sun: [number, number, number]; tier: number; still: boolean; photo: string; p: number; top: number };
  destroy: () => void;
}

/** A sun as a unit vector in the Wall's frame: [along the face to the viewer's right, up, out of the face]. */
export function wallSunVector(sun: WallSun): [number, number, number] {
  const ch = Math.cos(sun.altitude * RAD);
  return [ch * Math.cos((sun.azimuth - (WALL_FACE_BEARING - 90)) * RAD), Math.sin(sun.altitude * RAD), ch * Math.cos((sun.azimuth - WALL_FACE_BEARING) * RAD)];
}

/** A sheet of lit stone: the texture, its frame on the Wall, the sun it was painted for, how far the painting has got. */
interface Sheet {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  id: number;
  w: number;
  h: number;
  /** its px per CSS px */
  px: number;
  /** CSS px per metre, and metres above the pavement at the row the window's top edge lies on */
  scale: number;
  top: number;
  /** CSS px from its left edge to the Wall's X = 0, and from its top edge to the window's */
  ox: number;
  mT: number;
  /** the layout and the sun it is for */
  lk: string;
  sk: string;
  sun: [number, number, number];
  /** rows painted so far */
  row: number;
  courses: Float32Array;
  texM: number;
  texLod: number;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram | null {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('wall: shader', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const v = mk(gl.VERTEX_SHADER, vs);
  const f = mk(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, vs.includes('in vec2 a;') ? 'a' : 'm');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('wall: link', gl.getProgramInfoLog(p));
    return null;
  }
  return p;
}

// a small seeded generator, so the dust and the plants are the same every visit and a pinned clock is repeatable
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DUST = 900;

// ---- the plants -----------------------------------------------------------------------------------------------------
// Tufts hanging from joints of the upper courses: metres from the title's left edge, the joint's height, the tuft's
// reach in metres. None stands over the rail's column or over the title's stone.
const TUFTS: readonly (readonly [number, number, number])[] = [
  [1.15, WALL_COURSES[2], 0.4],
  [3.7, WALL_COURSES[2], 0.56],
  [5.55, WALL_COURSES[2], 0.3],
  [7.3, WALL_COURSES[2], 0.46],
  [8.9, WALL_COURSES[2], 0.26],
  [2.5, WALL_COURSES[1], 0.24],
  [6.4, WALL_COURSES[1], 0.3],
];
const SVG = 'http://www.w3.org/2000/svg';
// his frame's greens in shade (20,22,10 to 37,42,25), and the same lit: most leaves dark, a share catching the sun
const LEAF = ['#12170a', '#1a210e', '#232d13', '#2f3b18', '#3f4d20', '#55652c', '#6c7c3a'];
const TWIG = ['#3a2d20', '#5b4936', '#7a654d'];
interface Stem { el: SVGGElement; amp: number; w1: number; w2: number; ph: number }
interface Tuft { x: number; y: number; g: SVGGElement; shade: SVGUseElement; stems: Stem[] }

/** One tuft, drawn in millimetres round its root in the joint (y down): woody stems arching out and hanging, leaves in pairs along them, a few dry twigs. */
function buildTuft(svg: SVGSVGElement, index: number, reach: number): { g: SVGGElement; stems: Stem[] } {
  const r = mulberry(7003 + index * 131);
  const g = document.createElementNS(SVG, 'g');
  g.id = `wall-tuft-${index}`;
  const stems: Stem[] = [];
  const R = reach * 1000;
  const n = Math.round(8 + reach * 15);
  const f = (v: number) => v.toFixed(1);
  // a dark root in the joint
  const root = document.createElementNS(SVG, 'ellipse');
  root.setAttribute('rx', f(R * 0.14));
  root.setAttribute('ry', f(R * 0.035));
  root.setAttribute('fill', '#20180f');
  g.appendChild(root);
  for (let i = 0; i < n; i++) {
    const dry = r() < 0.24;
    const side = ((i + 0.5) / n) * 2 - 1 + (r() - 0.5) * 0.3; // -1 left .. 1 right
    const len = R * (0.45 + 0.55 * r()) * (dry ? 1.15 : 1);
    const out = side * len * (0.55 + 0.3 * r());
    const drop = len * (0.35 + 0.6 * (1 - Math.abs(side)) + 0.25 * r()) * (dry ? 0.5 : 1);
    const lift = len * (0.1 + 0.25 * r()) * (dry ? 1.6 : 1);
    // root, a rise out of the joint, then the hang
    const p0 = [(r() - 0.5) * R * 0.2, 0], p1 = [out * 0.35, -lift], p2 = [out * 0.9, drop * 0.25 - lift * 0.3], p3 = [out, drop];
    const at = (t: number) => {
      const u = 1 - t;
      return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
    };
    const sg = document.createElementNS(SVG, 'g');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', `M${f(p0[0])} ${f(p0[1])}C${f(p1[0])} ${f(p1[1])} ${f(p2[0])} ${f(p2[1])} ${f(p3[0])} ${f(p3[1])}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', TWIG[dry ? 1 + Math.floor(r() * 2) : 0]);
    path.setAttribute('stroke-width', f(dry ? 1.6 + 1.2 * r() : 2 + 1.6 * r()));
    path.setAttribute('stroke-linecap', 'round');
    sg.appendChild(path);
    if (dry) {
      // a dry twig forks once or twice and carries nothing
      for (let k = 0; k < 2; k++) {
        const t0 = 0.45 + 0.4 * r();
        const [bx, by] = at(t0);
        const a = Math.atan2(p3[1] - by, p3[0] - bx) + (r() - 0.5) * 1.6;
        const bl = len * (0.18 + 0.2 * r());
        const tw = document.createElementNS(SVG, 'path');
        tw.setAttribute('d', `M${f(bx)} ${f(by)}q${f(Math.cos(a) * bl * 0.5 + (r() - 0.5) * 20)} ${f(Math.sin(a) * bl * 0.5)} ${f(Math.cos(a) * bl)} ${f(Math.sin(a) * bl)}`);
        tw.setAttribute('fill', 'none');
        tw.setAttribute('stroke', TWIG[1 + Math.floor(r() * 2)]);
        tw.setAttribute('stroke-width', f(1.4 + r()));
        tw.setAttribute('stroke-linecap', 'round');
        sg.appendChild(tw);
      }
    } else {
      // leaves down the stem and its side shoots: small, close, each at its own angle; most in the tuft's own shade
      const put = (x: number, y: number, dir: number, big: number) => {
        const a = dir + (r() < 0.5 ? -1 : 1) * (0.5 + 0.9 * r());
        const ll = (5 + 6 * r()) * big, lw = ll * (0.42 + 0.25 * r());
        const cx = x + Math.cos(a) * ll * 0.8, cy = y + Math.sin(a) * ll * 0.8;
        const leaf = document.createElementNS(SVG, 'ellipse');
        leaf.setAttribute('cx', f(cx));
        leaf.setAttribute('cy', f(cy));
        leaf.setAttribute('rx', f(ll));
        leaf.setAttribute('ry', f(lw));
        leaf.setAttribute('transform', `rotate(${f((a * 180) / Math.PI)} ${f(cx)} ${f(cy)})`);
        // the sun is to the right and above: a leaf turned that way takes it
        const lit = clamp01(0.5 * r() * r() + 0.32 * Math.max(0, Math.cos(a + 0.75)) + 0.2 * r());
        leaf.setAttribute('fill', LEAF[Math.min(LEAF.length - 1, Math.floor(lit * LEAF.length))]);
        sg.appendChild(leaf);
      };
      const step = 9 + 4 * r();
      const count = Math.max(6, Math.round(len / step));
      for (let k = 2; k <= count; k++) {
        const tt = (k + (r() - 0.5) * 0.6) / count;
        const [x, y] = at(Math.min(1, tt)), [x2, y2] = at(Math.min(1, tt + 0.02));
        const dir = Math.atan2(y2 - y, x2 - x);
        put(x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, dir, 0.8 + 0.5 * tt);
        if (r() < 0.55) put(x + (r() - 0.5) * 14, y + (r() - 0.5) * 14, dir + (r() - 0.5), 0.9);
        // a short side shoot with its own few leaves
        if (r() < 0.16 && tt > 0.3) {
          const a = dir + (r() < 0.5 ? -1 : 1) * (0.5 + 0.6 * r());
          const sl = 25 + 45 * r();
          const sh = document.createElementNS(SVG, 'path');
          sh.setAttribute('d', `M${f(x)} ${f(y)}l${f(Math.cos(a) * sl)} ${f(Math.sin(a) * sl + sl * 0.2)}`);
          sh.setAttribute('fill', 'none');
          sh.setAttribute('stroke', TWIG[0]);
          sh.setAttribute('stroke-width', '1.6');
          sg.insertBefore(sh, path.nextSibling);
          for (let q2 = 1; q2 <= 4; q2++) put(x + (Math.cos(a) * sl * q2) / 4, y + ((Math.sin(a) * sl + sl * 0.2) * q2) / 4, a, 0.85);
        }
      }
    }
    g.appendChild(sg);
    stems.push({ el: sg, amp: (dry ? 0.7 : 1) * (1.1 + 1.6 * r()) * (0.7 + 0.5 * (len / R)), w1: 0.5 + 0.5 * r(), w2: 1.1 + 0.9 * r(), ph: r() * 6.283 });
  }
  svg.appendChild(g);
  return { g, stems };
}

export function mountWall(host: HTMLElement, opts: WallOptions): WallHandle {
  const q = new URLSearchParams(location.search);
  const num = (k: string) => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : null);
  const pinP = num('p');
  const pinDescent = num('descent');
  const pinT = num('t');
  const pinPhoto = q.get('photo');
  const quickOnly = q.get('wall') === 'quick';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  const layer = (el: HTMLElement | SVGElement) => {
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
    host.appendChild(el);
    return el;
  };
  // the stone: one canvas, which paints the lit stone into its sheet and shows each frame from it
  const glc = layer(document.createElement('canvas')) as HTMLCanvasElement;
  const gl = glc.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  const svg = layer(document.createElementNS(SVG, 'svg')) as SVGSVGElement;
  svg.style.overflow = 'hidden';
  const dustC = layer(document.createElement('canvas')) as HTMLCanvasElement;
  const dgl = dustC.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  const dead: WallHandle = {
    canvas: null,
    render() {},
    state: () => ({ megapixels: [], pxPerCss: 0, sharp: false, sun: [0, 0, 0], tier: gov.tier, still: true, photo: '', p: 0, top: 0 }),
    destroy() { for (const el of [glc, svg, dustC]) el.remove(); },
  };
  const stoneP = gl ? program(gl, VERT, STONE_FRAG) : null;
  const compP = gl ? program(gl, VERT, COMP_FRAG) : null;
  if (!gl || !stoneP || !compP) {
    // no WebGL2: a plain sunlit stone colour, so the page is never bare
    dead.destroy();
    host.style.background = '#b8a58d';
    return dead;
  }
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  const uniforms = (prog: WebGLProgram) => {
    const locs = new Map<string, WebGLUniformLocation | null>();
    return (n: string) => {
      if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n));
      return locs.get(n)!;
    };
  };
  const US = uniforms(stoneP), UC = uniforms(compP);
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

  // the two textures of fine relief: mid grey (no grain) until each has loaded
  let loaded = 0;
  const textures = [texAUrl, texBUrl].map((url, unit) => {
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (destroyed) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      loaded++;
      // (the sheet is painted again with the grain: its key holds how many of the two have come)
      drawKey = '';
      if (still && wanted()) draw(performance.now());
      kick();
      kickPump();
    };
    img.src = url;
    return tex;
  });
  gl.useProgram(stoneP);
  gl.uniform1i(US('uTexA'), 0);
  gl.uniform1i(US('uTexB'), 1);
  gl.useProgram(compP);
  gl.uniform1i(UC('uAtlas'), 2);
  gl.uniform1i(UC('uAtlasPrev'), 3);
  gl.uniform1i(UC('uRest'), 4);

  // the dust
  const moteP = dgl ? program(dgl, MOTE_VERT, MOTE_FRAG) : null;
  const motes = new Float32Array(DUST * 4);
  let moteBuf: WebGLBuffer | null = null;
  if (dgl && moteP) {
    moteBuf = dgl.createBuffer()!;
    dgl.bindBuffer(dgl.ARRAY_BUFFER, moteBuf);
    dgl.bufferData(dgl.ARRAY_BUFFER, motes.byteLength, dgl.DYNAMIC_DRAW);
    const aM = dgl.getAttribLocation(moteP, 'm');
    dgl.enableVertexAttribArray(aM);
    dgl.vertexAttribPointer(aM, 4, dgl.FLOAT, false, 16, 0);
    dgl.useProgram(moteP);
    dgl.enable(dgl.BLEND);
    dgl.blendFunc(dgl.ONE, dgl.ONE);
    dgl.clearColor(0, 0, 0, 0);
  } else dustC.remove();
  // dust state, in fractions of the window so a resize keeps it
  const rnd = mulberry(20250207);
  const dx = new Float32Array(DUST), dy = new Float32Array(DUST), dz = new Float32Array(DUST), dph = new Float32Array(DUST);
  const dvx = new Float32Array(DUST), dvy = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dx[i] = rnd();
    dy[i] = rnd();
    const z = rnd();
    dz[i] = z * z; // most are far and small, a few near
    dph[i] = rnd() * 6.283;
  }

  // the plants
  const defs = document.createElementNS(SVG, 'defs');
  svg.appendChild(defs);
  const tufts: Tuft[] = TUFTS.map(([x, y, reach], i) => {
    const shade = document.createElementNS(SVG, 'use');
    shade.setAttribute('href', `#wall-tuft-${i}`);
    shade.style.filter = 'brightness(0)';
    svg.appendChild(shade);
    const { g, stems } = buildTuft(svg, i, reach);
    return { x, y, g, shade, stems };
  });

  const courses = new Float32Array(WALL_COURSES);
  let W = 0, H = 0, pxQ = 1, pxS = 1, dual = false, pxD = 1;
  let still = false;
  let t = 0; // the scene's own clock, seconds
  let last = 0;
  let raf = 0;
  let pumpRaf = 0;
  let destroyed = false;
  let changedAt = 0;
  let scrolledAt = -1e9;
  let drawKey = '';
  let everDrawn = false;
  // the sheets of lit stone: the one shown, the one it is taking over from (a new sun), the one being painted
  let cur: Sheet | null = null, prev: Sheet | null = null, next: Sheet | null = null;
  let fade = 1;
  let sheetIds = 0;
  // the passage's picture at rest: STONE_FRAG's own, a strip a frame, handed to the page when whole
  let rest: { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number } | null = null;
  let restNext = -1; // the next strip to draw; -1: none wanted
  let restShown = false;
  let exactNow = false;
  let plantKey = '';
  let plantAt = 0;
  const sunNow: [number, number, number] = [0, 0, 0];
  let sunSet = false;
  let photoNow = '';
  let pNow = 0, topNow = 0;
  const pointer = { x: 0, y: 0, has: false, vx: 0, vy: 0, at: 0 };
  const pool = { x: 0, y: 0, k: 0 };
  let lastScroll = window.scrollY;

  const tierStill = () => gov.tier >= 4;
  const computeStill = () => reduce.matches || tierStill() || pinT !== null;

  /** The window's box (the host's; its parent's while the host is put away), and the px the stone is drawn at. */
  function sizing() {
    const box = host.clientWidth > 0 && host.clientHeight > 0 ? host : (host.parentElement ?? host);
    const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
    const dpr = window.devicePixelRatio || 1;
    const tier = Math.min(4, gov.tier);
    const cap = Math.sqrt(BUDGET_PX / (w * h));
    // the governor's middle tiers: a whole number of device pixels to each canvas pixel (2 on a 2x screen at Jack's
    // window), so the browser's scaling never beats against the stone's grain, and smaller again tier by tier
    const nq = (dpr <= cap ? dpr : dpr / Math.ceil(dpr / cap - 1e-6)) * TIER_SCALE[tier];
    // otherwise the screen's own pixels
    const wantDual = !quickOnly && (tier === 0 || tier === 4) && dpr > nq * 1.01;
    return { w, h, dpr, tier, nq, wantDual, px: wantDual ? dpr : nq };
  }

  function resize(): boolean {
    const z = sizing();
    const key = `${z.w},${z.h},${z.dpr},${z.nq},${z.wantDual}`;
    if (key === sizeKey) return false;
    sizeKey = key;
    W = z.w;
    H = z.h;
    pxQ = z.nq;
    dual = z.wantDual;
    pxS = z.px;
    glc.width = Math.max(1, Math.round(W * pxS));
    glc.height = Math.max(1, Math.round(H * pxS));
    freeRest();
    if (dgl && moteP) {
      pxD = Math.min(z.dpr, Math.sqrt(BUDGET_PX / (W * H))) * TIER_SCALE[z.tier];
      dustC.width = Math.max(1, Math.round(W * pxD));
      dustC.height = Math.max(1, Math.round(H * pxD));
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    drawKey = '';
    plantKey = '';
    return true;
  }
  let sizeKey = '';

  /**
   * Where the stone lies for a window of w by h drawn at px: the Wall's scale, the height at the window's top, the
   * courses, the long stone's place and the walk, the door, and the frame of the sheet that holds all of it.
   */
  function plan(w: number, h: number, px: number) {
    const scale = h / WALL_METRES_PER_SCREEN;
    // the tall course's lower joint lies just under the rail's text; its upper joint is raised above the window
    const jointY = Math.min(0.78 * h, Math.max(0.5 * h, (opts.textBottom?.() ?? 0.515 * h) + 46));
    const top = Math.round((WALL_COURSES[TALL_COURSE] + jointY / scale) * scale * px) / (scale * px);
    const lift = Math.min(3.5, Math.max(WALL_COURSES[TALL_COURSE + 1] - WALL_COURSES[TALL_COURSE], top + 0.14 - WALL_COURSES[TALL_COURSE])) - (WALL_COURSES[TALL_COURSE + 1] - WALL_COURSES[TALL_COURSE]);
    // the walk along the Wall, never so far that the long stone leaves the rail
    const anchor = opts.anchorX?.() ?? Math.min(w * 0.3, 340);
    const walk = Math.max(0, Math.min(WALK * w, anchor + LONG_STONE[1] * scale - (opts.textRight?.() ?? anchor) - 0.2 * scale));
    const doorX = opts.doorX?.() ?? w * 0.5;
    // The sheet: the window as it stands before the walk, the walk's length to its right, and round it what the
    // passage's zoom shows of the Wall beyond the window's edges (the door's own geometry, as the shader has it).
    let l = 0, r = 0, up = 0, down = 0;
    const cy = 0.47 * h;
    for (let i = 0; i <= 144; i++) {
      const p = (0.72 * i) / 144;
      const a = Math.pow(clamp01(p / 0.6), 1.6);
      const dfar = 6.5 * Math.pow(0.0185, a);
      let open = ss(0.015, 0.4, p);
      open = open * (0.35 + 0.65 * open);
      const hx = ((0.8 * 0.62 * open) / dfar) * h, yt = ((0.8 * 1.2) / dfar) * h, yb = ((0.8 * 1.55) / dfar) * h;
      const zoom = 1.75 - 0.75 * sm(clamp01(p / 0.72));
      l = Math.max(l, Math.min(doorX, hx) * zoom - doorX);
      r = Math.max(r, Math.min(w - doorX, hx) * zoom - (w - doorX));
      up = Math.max(up, Math.min(cy, yt) * zoom - cy);
      down = Math.max(down, Math.min(h - cy, yb) * zoom - (h - cy));
    }
    const PAD = 12;
    const cssW = l + PAD + w + Math.max(walk, r) + PAD, cssH = up + PAD + h + down + PAD;
    // its px: the pass's own, unless that is more than a card should be asked to hold
    const apx = Math.min(px, Math.sqrt(SHEET_PX / (cssW * cssH)), (maxTex - 2) / cssW, (maxTex - 2) / cssH);
    const anchorR = Math.round(anchor * apx) / apx;
    const mL = Math.ceil((l + PAD) * apx) / apx, mT = Math.ceil((up + PAD) * apx) / apx;
    const sw = Math.ceil((mL + w + Math.max(walk, r) + PAD) * apx), sh = Math.ceil((mT + h + down + PAD) * apx);
    const perM = scale * apx;
    const texLod = Math.max(0, Math.round(Math.log2(667 / perM)));
    const lk = [w, h, apx.toFixed(4), loaded, top.toFixed(5), lift.toFixed(3), anchorR, mL, mT, sw, sh].join(',');
    // (one texel of the grain to one pixel, at the mip level nearest the scale it was made for: the sheet's, and the pass's own)
    const perS = scale * px;
    const texLodS = Math.max(0, Math.round(Math.log2(667 / perS)));
    return { scale, top, lift, anchor, walk, doorX, apx, anchorR, mL, mT, sw, sh, texLod, texM: 1024 / 2 ** texLod / perM, texLodS, texMS: 1024 / 2 ** texLodS / perS, lk };
  }
  type Plan = ReturnType<typeof plan>;

  function freeSheet(s: Sheet | null): void {
    if (!s) return;
    gl!.deleteFramebuffer(s.fbo);
    gl!.deleteTexture(s.tex);
  }
  function target2d(w: number, h: number, filter: number): { tex: WebGLTexture; fbo: WebGLFramebuffer } | null {
    const tex = gl!.createTexture()!;
    gl!.activeTexture(gl!.TEXTURE5);
    gl!.bindTexture(gl!.TEXTURE_2D, tex);
    gl!.texStorage2D(gl!.TEXTURE_2D, 1, gl!.RGBA8, w, h);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, filter);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, filter);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    const fbo = gl!.createFramebuffer()!;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, tex, 0);
    const ok = gl!.checkFramebufferStatus(gl!.FRAMEBUFFER) === gl!.FRAMEBUFFER_COMPLETE;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    if (!ok) {
      gl!.deleteFramebuffer(fbo);
      gl!.deleteTexture(tex);
      return null;
    }
    return { tex, fbo };
  }
  function newSheet(g: Plan, sun: [number, number, number], sk: string): Sheet | null {
    const made = target2d(g.sw, g.sh, gl!.LINEAR);
    if (!made) return null;
    const courses = new Float32Array(WALL_COURSES);
    for (let i = 0; i < courses.length; i++) courses[i] = WALL_COURSES[i] + (i > TALL_COURSE ? g.lift : 0);
    return { ...made, id: ++sheetIds, w: g.sw, h: g.sh, px: g.apx, scale: g.scale, top: g.top, ox: g.anchorR + g.mL, mT: g.mT, lk: g.lk, sk, sun, row: 0, courses, texM: g.texM, texLod: g.texLod };
  }
  /** Paint the next rows of a sheet: about budget px of the stone's shader. */
  function paint(s: Sheet, budget: number): void {
    const rows = Math.min(s.h - s.row, Math.max(4, Math.floor(budget / s.w)));
    if (rows <= 0) return;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, s.fbo);
    gl!.viewport(0, 0, s.w, s.h);
    gl!.enable(gl!.SCISSOR_TEST);
    gl!.scissor(0, s.row, s.w, rows);
    gl!.useProgram(stoneP);
    gl!.uniform1f(US('uBake'), 1);
    gl!.uniform1f(US('uFlip'), -1);
    gl!.uniform2f(US('uVp'), 0, 0);
    gl!.uniform2f(US('uOrg'), 0, -s.mT * s.px);
    gl!.uniform1f(US('uPx'), s.px);
    gl!.uniform2f(US('uView'), W, H);
    gl!.uniform1f(US('uP'), 1);
    gl!.uniform1f(US('uTop'), s.top);
    gl!.uniform1f(US('uScale'), s.scale);
    gl!.uniform1f(US('uOriginX'), s.ox);
    gl!.uniform3f(US('uSun'), s.sun[0], s.sun[1], s.sun[2]);
    gl!.uniform1fv(US('uCourses[0]'), s.courses);
    gl!.uniform2f(US('uLong'), LONG_STONE[0], LONG_STONE[1]);
    gl!.uniform2f(US('uTex'), s.texM, s.texLod);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.disable(gl!.SCISSOR_TEST);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    s.row += rows;
  }
  /**
   * Keeps the sheet for this layout and this sun: painted a few rows a frame while another is shown (or nothing of
   * the Wall is), all at once only when the Wall is on screen with no sheet at all. A new sun's sheet takes over
   * from the old one over FADE_S; a new layout's replaces it as soon as it is whole (until then the old one is
   * shown through its own frame, so a window being dragged to a new size costs a texture read a pixel).
   */
  function keep(g: Plan, sun: [number, number, number], now: number, dt: number, shown: boolean): void {
    const sk = sun.map((v) => v.toFixed(4)).join(',');
    if (prev && (still || !cur || cur.lk !== g.lk)) { freeSheet(prev); prev = null; fade = 1; }
    if (cur && cur.lk === g.lk && cur.sk === sk) {
      if (next) { freeSheet(next); next = null; }
    } else if (next && next.lk === g.lk && next.sk !== sk && !prev) {
      // another photograph's sun before this one's sheet was whole: the same texture, begun again
      next.sk = sk;
      next.sun = sun;
      next.row = 0;
    } else if (!(next && next.lk === g.lk && next.sk === sk) && !prev) {
      freeSheet(next);
      next = newSheet(g, sun, sk);
    }
    if (next) {
      const moving = now - scrolledAt < 250;
      paint(next, shown && !cur ? Infinity : cur && cur.lk !== g.lk && shown ? BAKE_FAST : moving ? BAKE_MOVING : BAKE_REST);
      if (next.row >= next.h) {
        if (cur && cur.lk === next.lk && !still && shown) { prev = cur; fade = 0; }
        else { freeSheet(cur); fade = 1; }
        cur = next;
        next = null;
        drawKey = '';
      }
    }
    if (prev) {
      fade = Math.min(1, fade + dt / FADE_S);
      if (fade >= 1) { freeSheet(prev); prev = null; }
    }
  }
  function freeRest(): void {
    if (rest) { gl!.deleteFramebuffer(rest.fbo); gl!.deleteTexture(rest.tex); rest = null; }
    restNext = -1;
    restShown = false;
  }

  function sunTarget(): [number, number, number] {
    const id = pinPhoto && opts.suns[pinPhoto] ? pinPhoto : (opts.photo() ?? '');
    const use = opts.suns[id] ? id : photoNow && opts.suns[photoNow] ? photoNow : WALL_PHOTOS[0];
    photoNow = use;
    const s = opts.suns[use];
    return s ? wallSunVector(s) : [0.7, 0.68, 0.2];
  }

  function overPhoto(x: number, y: number, rects: WallRect[]): boolean {
    for (const r of rects) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    return false;
  }

  function stepDust(dt: number, rects: WallRect[]): void {
    const stir = pointer.has && !overPhoto(pointer.x, pointer.y, rects);
    const sp = Math.hypot(pointer.vx, pointer.vy);
    for (let i = 0; i < DUST; i++) {
      const z = dz[i];
      const X = dx[i] * W, Y = dy[i] * H;
      // the air's own slow turning: two crossed drifts, so no two motes keep step
      const k = 0.8 + 1.6 * z;
      let vx = (11 * Math.sin(Y * 0.0085 + t * 0.21 + dph[i]) + 6 * Math.sin(X * 0.006 - t * 0.13 + 2 * dph[i]) - 5) * k;
      let vy = (9 * Math.cos(X * 0.0075 + t * 0.17 + dph[i]) + 5 * Math.sin(Y * 0.011 + t * 0.11) + 3.5) * k;
      if (stir) {
        const ex = X - pointer.x, ey = Y - pointer.y;
        const d2 = ex * ex + ey * ey;
        const f = Math.exp(-d2 / (170 * 170));
        if (f > 0.01) {
          const d = Math.sqrt(d2) + 1;
          // the pointer drags the air with it, turns it, and a still pointer keeps a slow eddy going
          dvx[i] += (pointer.vx * 0.9 + (-ey / d) * (sp * 0.7 + 26) + (ex / d) * 14) * f * dt * 4;
          dvy[i] += (pointer.vy * 0.9 + (ex / d) * (sp * 0.7 + 26) + (ey / d) * 14) * f * dt * 4;
        }
      }
      const damp = Math.exp(-1.3 * dt);
      dvx[i] *= damp;
      dvy[i] *= damp;
      const m = Math.hypot(dvx[i], dvy[i]);
      if (m > 260) {
        dvx[i] *= 260 / m;
        dvy[i] *= 260 / m;
      }
      vx += dvx[i];
      vy += dvy[i];
      let nx = dx[i] + (vx * dt) / W, ny = dy[i] + (vy * dt) / H;
      nx -= Math.floor(nx);
      ny -= Math.floor(ny);
      dx[i] = nx;
      dy[i] = ny;
    }
  }

  /** How much daylight the air holds at a place in the window (the door's own geometry, as the shader has it). */
  function airAt(x: number, y: number, p: number, doorX: number, sunUp: number): number {
    const F = 0.8, EYE = 1.55, HALF = 0.62, TALL = 2.75;
    const a = Math.pow(clamp01(p / 0.6), 1.6);
    const dfar = 6.5 * Math.pow(0.0185, a);
    let open = ss(0.015, 0.4, p);
    open = open * (0.35 + 0.65 * open);
    const hx = (F * HALF * open) / dfar, yt = (F * (TALL - EYE)) / dfar, yb = (-F * EYE) / dfar;
    const qx = (x - doorX) / H, qy = (0.47 * H - y) / H;
    const day = 0.4 + 0.6 * sunUp;
    if (Math.abs(qx) < hx && qy < yt && qy > yb) return day;
    const ox = Math.max(Math.abs(qx) - hx, 0), oy = Math.max(qy - yt, yb - qy, 0);
    const glow = Math.sqrt(open) / (1 + Math.pow(Math.hypot(ox, oy) / 0.05, 1.5));
    // the day lying on the floor in front of the door holds dust too
    const fan = qy <= yb && Math.abs(qx) < hx + (yb - qy) * 0.5 ? 0.75 * open : 0;
    return Math.max(0.3 * glow, fan, ss(0.393, 0.401, p) * day) * day;
  }

  function drawDust(p: number, doorX: number, wash: number): void {
    if (!dgl || !moteP) return;
    const sunUp = ss(0, 0.035, sunNow[2]);
    let o = 0;
    for (let i = 0; i < DUST; i++) {
      const z = dz[i];
      // a mote turns as it drifts and catches the light in turn
      const tw = 0.55 + 0.45 * Math.sin(t * (0.7 + 1.3 * ((dph[i] * 7.3) % 1)) + dph[i] * 3);
      motes[o++] = dx[i] * 2 - 1;
      motes[o++] = 1 - dy[i] * 2;
      motes[o++] = (1.6 + 3.2 * z) * pxD;
      motes[o++] = (0.3 + 0.4 * z) * tw * airAt(dx[i] * W, dy[i] * H, p, doorX, sunUp) * (1 - wash);
    }
    dgl.viewport(0, 0, dustC.width, dustC.height);
    dgl.clear(dgl.COLOR_BUFFER_BIT);
    dgl.bindBuffer(dgl.ARRAY_BUFFER, moteBuf);
    dgl.bufferSubData(dgl.ARRAY_BUFFER, 0, motes);
    dgl.drawArrays(dgl.POINTS, 0, DUST);
  }

  /** Where the plants hang and how they lean, at this moment. */
  function drawPlants(p: number, top: number, scale: number, originX: number, doorX: number, wash: number, now: number): void {
    // gone early in the wash at the section's foot, before the next section's words come over them
    const show = ss(0.66, 0.92, p) * (1 - ss(0, 0.3, wash));
    if (show <= 0.001) {
      if (svg.style.visibility !== 'hidden') svg.style.visibility = 'hidden';
      plantKey = '';
      return;
    }
    if (svg.style.visibility !== 'visible') svg.style.visibility = 'visible';
    const zoom = 1.75 + (1 - 1.75) * sm(clamp01(p / 0.72));
    const sunUp = ss(0, 0.035, sunNow[2]);
    const key = `${show.toFixed(3)},${top.toFixed(4)},${scale.toFixed(3)},${Math.round(originX)},${Math.round(doorX)},${zoom.toFixed(4)},${sunNow.map((v) => v.toFixed(3))},${W},${H}`;
    if (key !== plantKey) {
      plantKey = key;
      svg.style.opacity = show.toFixed(3);
      // in open shade the leaves lose the sun
      svg.style.filter = sunUp < 0.99 ? `brightness(${(0.62 + 0.38 * sunUp).toFixed(2)}) saturate(${(0.8 + 0.2 * sunUp).toFixed(2)})` : '';
      const zx = doorX, zy = 0.47 * H;
      const mm = scale / 1000 / zoom;
      for (const tf of tufts) {
        const x = zx + (originX + tf.x * scale - zx) / zoom, y = zy + ((top - tf.y) * scale - zy) / zoom;
        const on = x > -0.8 * scale && x < W + 0.8 * scale && y > -0.2 * scale && y < H + 0.9 * scale;
        tf.g.style.display = on ? '' : 'none';
        tf.shade.style.display = on && sunUp > 0.01 ? '' : 'none';
        if (!on) continue;
        tf.g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${mm.toFixed(5)})`);
        // the tuft's shadow on the stone: it stands 3 cm and more off the face, and the sun rakes
        const off = (30 * mm) / Math.max(sunNow[2], 0.12);
        tf.shade.setAttribute('transform', `translate(${(-sunNow[0] * off).toFixed(2)} ${(sunNow[1] * off).toFixed(2)})`);
        tf.shade.style.opacity = (0.34 * sunUp).toFixed(2);
      }
    }
    // the stir: each stem turns a degree or two about its root on the scene's clock
    if (still || now - plantAt > 45) {
      plantAt = now;
      for (const tf of tufts) {
        if (tf.g.style.display === 'none') continue;
        for (const s of tf.stems) {
          const a = still && pinT === null ? 0 : s.amp * (Math.sin(t * s.w1 + s.ph) + 0.45 * Math.sin(t * s.w2 + 2.1 * s.ph));
          s.el.setAttribute('transform', `rotate(${a.toFixed(2)})`);
        }
      }
    }
  }

  /** The uniforms both programs read for the picture as it stands now. */
  function picture(U: (n: string) => WebGLUniformLocation, g: Plan, p: number, originX: number, cA: number[], cB: number[], wash: number): void {
    const day = opts.day?.() ?? [0.89, 0.85, 0.78];
    gl!.uniform1f(U('uPx'), pxS);
    gl!.uniform2f(U('uView'), W, H);
    gl!.uniform1f(U('uP'), p);
    gl!.uniform1f(U('uTop'), g.top);
    gl!.uniform1f(U('uScale'), g.scale);
    gl!.uniform1f(U('uOriginX'), originX);
    gl!.uniform1f(U('uDoorX'), g.doorX);
    gl!.uniform3f(U('uSun'), sunNow[0], sunNow[1], sunNow[2]);
    gl!.uniform4f(U('uPool'), pool.x, pool.y, pool.k, 0);
    gl!.uniform4f(U('uCalm'), cA[0], cA[1], 0, 0);
    gl!.uniform4f(U('uCalm2'), cB[0], cB[1], 0, 0);
    gl!.uniform1fv(U('uCourses[0]'), courses);
    gl!.uniform2f(U('uLong'), LONG_STONE[0], LONG_STONE[1]);
    gl!.uniform1f(U('uWash'), wash);
    gl!.uniform3f(U('uDay'), day[0], day[1], day[2]);
  }
  /** A frame of the picture, from the sheet (mode 0), or the passage's own picture at rest handed over (mode 2). */
  function compose(mode: number, g: Plan, p: number, originX: number, cA: number[], cB: number[], wash: number): void {
    const s = cur!;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, glc.width, glc.height);
    gl!.useProgram(compP);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, s.tex);
    gl!.activeTexture(gl!.TEXTURE3);
    gl!.bindTexture(gl!.TEXTURE_2D, (prev ?? s).tex);
    gl!.activeTexture(gl!.TEXTURE4);
    gl!.bindTexture(gl!.TEXTURE_2D, (rest ?? s).tex);
    picture(UC, g, p, originX, cA, cB, wash);
    gl!.uniform1f(UC('uFlip'), 1);
    gl!.uniform2f(UC('uVp'), 0, glc.height);
    gl!.uniform2f(UC('uOrg'), 0, 0);
    gl!.uniform1f(UC('uMode'), mode);
    gl!.uniform1f(UC('uFade'), prev ? sm(fade) : 1);
    gl!.uniform4f(UC('uAt'), s.scale, s.top, s.ox, s.mT);
    gl!.uniform1f(UC('uApx'), s.px);
    gl!.uniform2f(UC('uAtOff'), Math.round((s.ox - originX) * s.px), Math.round(s.mT * s.px));
    gl!.uniform1f(UC('uExact'), exactNow ? 1 : 0);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }
  /** One strip of the passage's own picture, at rest: the stone's shader, at most BUDGET_PX of it. */
  function restStrips(): number {
    return Math.max(1, Math.ceil((glc.width * glc.height) / BUDGET_PX));
  }
  function drawRest(i: number, g: Plan, p: number, originX: number, cA: number[], cB: number[], wash: number): boolean {
    if (!rest || rest.w !== glc.width || rest.h !== glc.height) {
      if (rest) { gl!.deleteFramebuffer(rest.fbo); gl!.deleteTexture(rest.tex); rest = null; }
      const made = target2d(glc.width, glc.height, gl!.NEAREST);
      if (!made) return false;
      rest = { ...made, w: glc.width, h: glc.height };
    }
    const n = restStrips();
    const y0 = Math.floor((i * rest.h) / n), y1 = Math.floor(((i + 1) * rest.h) / n);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, rest.fbo);
    gl!.viewport(0, 0, rest.w, rest.h);
    gl!.enable(gl!.SCISSOR_TEST);
    gl!.scissor(0, y0, rest.w, y1 - y0);
    gl!.useProgram(stoneP);
    picture(US, g, p, originX, cA, cB, wash);
    gl!.uniform1f(US('uBake'), 0);
    gl!.uniform1f(US('uFlip'), -1);
    gl!.uniform2f(US('uVp'), 0, 0);
    gl!.uniform2f(US('uOrg'), 0, 0);
    gl!.uniform2f(US('uTex'), g.texMS, g.texLodS);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.disable(gl!.SCISSOR_TEST);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    return true;
  }

  function draw(now: number): void {
    if (destroyed) return;
    resize();
    still = computeStill();
    const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
    last = now;
    const pr = opts.progress();
    let p = pinP ?? pr.passage;
    let descent = pinDescent ?? pr.descent;
    p = clamp01(p);
    descent = clamp01(descent);
    const wash = clamp01(pr.wash ?? 0);
    const rects = opts.calm();

    // the clock
    if (pinT !== null) {
      if (t === 0 && pinT > 0) {
        // a pinned clock: the dust is stepped to that second once, so two pinned seconds differ as two moments would
        const steps = Math.min(1200, Math.ceil(pinT / 0.05));
        for (let i = 0; i < steps; i++) {
          t += pinT / steps;
          stepDust(pinT / steps, rects);
        }
        t = pinT;
      }
    } else if (!still) {
      t += dt;
      // scrolling carries the dust a little with the page
      const sy = window.scrollY;
      const dsc = sy - lastScroll;
      lastScroll = sy;
      if (dsc !== 0) for (let i = 0; i < DUST; i++) { let ny = dy[i] - (dsc * (0.10 + 0.35 * dz[i])) / H; ny -= Math.floor(ny); dy[i] = ny; }
      stepDust(dt, rects);
      pointer.vx *= Math.exp(-6 * dt);
      pointer.vy *= Math.exp(-6 * dt);
    }

    // the stone's sheet for this layout and the sun of the photograph in view
    const g = plan(W, H, pxS);
    keep(g, sunTarget(), now, dt, true);

    // the sun the stone is lit by: the shown sheet's, eased on the scene's clock while one sheet gives way to the
    // next (the plants' shadows and the dust follow it)
    const lit = cur ? cur.sun : sunTarget();
    if (!sunSet || still) {
      sunNow[0] = lit[0]; sunNow[1] = lit[1]; sunNow[2] = lit[2];
      sunSet = true;
    } else {
      const k = 1 - Math.exp(-2.4 * dt);
      for (let i = 0; i < 3; i++) sunNow[i] += (lit[i] - sunNow[i]) * k;
      for (let i = 0; i < 3; i++) if (Math.abs(lit[i] - sunNow[i]) < 0.0015) sunNow[i] = lit[i];
    }

    // the pointer's pool: in where it rests on stone, easing back when it leaves or crosses a photograph
    const on = pointer.has && !still && !overPhoto(pointer.x, pointer.y, rects);
    if (on) {
      if (pool.k < 0.02) { pool.x = pointer.x; pool.y = pointer.y; }
      const k = 1 - Math.exp(-9 * dt);
      pool.x += (pointer.x - pool.x) * k;
      pool.y += (pointer.y - pool.y) * k;
      pool.k += (1 - pool.k) * (1 - Math.exp(-5 * dt));
      if (pool.k > 0.995) pool.k = 1;
    } else {
      pool.k *= Math.exp(-1.7 * dt);
      if (pool.k < 0.004) pool.k = 0;
    }

    // the photographs' rows: rectangles that overlap in height are one row; the stone is calmer beside each
    const bands: [number, number][] = [];
    for (const r of [...rects].sort((a, b) => a.top - b.top)) {
      const b = bands[bands.length - 1];
      if (b && r.top < b[1] + 40) b[1] = Math.max(b[1], r.bottom);
      else bands.push([r.top, r.bottom]);
    }
    const near = bands.filter((b) => b[1] > -0.3 * H && b[0] < 1.3 * H).slice(0, 2);
    const cA = near[0] ?? [1, 0], cB = near[1] ?? [1, 0];

    const { scale, top, doorX } = g;
    for (let i = 0; i < courses.length; i++) courses[i] = WALL_COURSES[i] + (i > TALL_COURSE ? g.lift : 0);
    // the walk along the Wall, in whole device pixels
    const originX = Math.round((g.anchor - g.walk * descent) * pxS) / pxS;
    pNow = p;
    topNow = top;
    exactNow = !!cur && cur.lk === g.lk && cur.px === pxS;
    // at rest the passage is the stone's own shader (its zoom is not the sheet's scale), and so is any layout whose
    // sheet is not a texel to a pixel (a window too large for one)
    const wantRest = !!cur && !next && (p < P_SHEET || !exactNow);
    const r3 = (n: number) => Math.round(n * 1000) / 1000;
    const key = [W, H, pxS, cur?.id, prev ? r3(fade) : 1, exactNow, p < P_SHEET ? r3(p * 4) : 1, top.toFixed(5), originX.toFixed(2), sunNow.map(r3), Math.round(pool.x), Math.round(pool.y), r3(pool.k), cA.map(Math.round), cB.map(Math.round), Math.round(doorX), r3(wash), wantRest].join(',');
    if (!cur) {
      // (no sheet could be made: nothing is drawn, and the host's own ground shows)
    } else if (key !== drawKey) {
      drawKey = key;
      changedAt = now;
      if (wantRest && still && !everDrawn) {
        // the still frame as the page opens on it: sharp at once
        const n = restStrips();
        let ok = true;
        for (let i = 0; i < n && ok; i++) ok = drawRest(i, g, p, originX, cA, cB, wash);
        compose(ok ? 2 : 0, g, p, originX, cA, cB, wash);
        restNext = -1;
        restShown = ok;
      } else {
        compose(0, g, p, originX, cA, cB, wash);
        restShown = false;
        restNext = wantRest ? 0 : -1;
        if (!wantRest && rest) freeRest();
      }
      everDrawn = true;
    } else if (restNext >= 0 && now - changedAt > SETTLE_MS) {
      // still for a moment: the stone's own shader, a strip a frame, shown when whole
      if (!drawRest(restNext++, g, p, originX, cA, cB, wash)) restNext = -1;
      else if (restNext >= restStrips()) {
        restNext = -1;
        compose(2, g, p, originX, cA, cB, wash);
        restShown = true;
      }
    }

    drawDust(p, doorX, wash);
    drawPlants(p, top, scale, originX, doorX, wash, now);

    if (opts.reportFrames && !still && dt > 0) gov.frame(dt * 1000, now);
  }

  const wanted = () => !destroyed && !document.hidden && (opts.active?.() ?? true);
  function loop(now: number): void {
    raf = 0;
    if (!wanted()) {
      last = 0;
      // out of view: the passage's rest picture is let go; a sheet still wanted is painted in the background
      freeRest();
      drawKey = '';
      kickPump();
      return;
    }
    draw(now);
    // (a still frame has no loop of its own: it comes back only for a sheet being painted and for the rest pass)
    if (!still || next || prev || restNext >= 0) raf = requestAnimationFrame(loop);
  }
  const kick = () => {
    if (!raf && wanted()) raf = requestAnimationFrame(loop);
  };
  /** Out of view: the sheet for the layout and the sun the Wall will be met with, a few rows a frame, then nothing. */
  function pump(now: number): void {
    pumpRaf = 0;
    if (destroyed || document.hidden || wanted()) return;
    const z = sizing();
    still = computeStill();
    keep(plan(z.w, z.h, z.px), sunTarget(), now, 0, false);
    if (next) pumpRaf = requestAnimationFrame(pump);
  }
  const kickPump = () => {
    if (!pumpRaf && !destroyed) pumpRaf = requestAnimationFrame(pump);
  };

  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const now = performance.now();
    if (pointer.has && now > pointer.at) {
      const dtm = Math.max(8, now - pointer.at) / 1000;
      pointer.vx = pointer.vx * 0.5 + ((x - pointer.x) / dtm) * 0.5;
      pointer.vy = pointer.vy * 0.5 + ((y - pointer.y) / dtm) * 0.5;
    }
    pointer.x = x;
    pointer.y = y;
    pointer.at = now;
    pointer.has = e.pointerType !== 'touch';
    kick();
  };
  const onLeave = () => { pointer.has = false; };
  const onScroll = () => { scrolledAt = performance.now(); kick(); };
  const onResize = () => { kick(); kickPump(); };
  const onVis = () => { last = 0; kick(); kickPump(); };
  const onTier = () => { sizeKey = ''; drawKey = ''; kick(); kickPump(); };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('blur', onLeave);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  reduce.addEventListener('change', onTier);
  gov.onChange(onTier);
  kick();
  kickPump();

  return {
    canvas: glc,
    render: () => { drawKey = ''; plantKey = ''; if (still && wanted()) draw(performance.now()); kick(); kickPump(); },
    state: () => ({
      megapixels: [(glc.width * glc.height) / 1e6, ...[cur, prev, next].filter((s) => !!s).map((s) => (s!.w * s!.h) / 1e6), (dustC.width * dustC.height) / 1e6],
      pxPerCss: pxS,
      sharp: exactNow || restShown,
      rest: restShown,
      painting: !!next,
      fade: prev ? fade : 1,
      sun: [sunNow[0], sunNow[1], sunNow[2]],
      tier: gov.tier,
      still,
      photo: photoNow,
      p: pNow,
      top: topNow,
    }),
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      if (pumpRaf) cancelAnimationFrame(pumpRaf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      reduce.removeEventListener('change', onTier);
      for (const tex of textures) gl.deleteTexture(tex);
      for (const s of [cur, prev, next]) freeSheet(s);
      freeRest();
      for (const el of [glc, svg, dustC]) el.remove();
    },
  };
}


// ---- THE STILL GROUND -----------------------------------------------------------------------------------------------
//
// The room (Jack's choice, October 5, 2026: a still ground of Wall stone; under the photographs, a surface opaque enough that they stand by themselves). The Wall's stone as the ground under the Wall's and the
// Old City's photographs: the masonry, grain and colours above, lit once and quietened (GROUND_FRAG in _wall-glsl.ts).
//   Lit once: the minute of jerusalem-20250209-004 (the prayer shawl, 9 February 2025, 10:54), when the sun stood
//     behind the face (azimuth 161°, the face looks to 260°): open shade, the light of the sky and the pavement, no
//     raking shadow. The other Wall frames were taken with the sun 3° to 16° in front of the face, a hard rake; the
//     shade is the calmer of the two lights his frames have, and the stone does not change with the photograph in view.
//   Quietened: only STONE_K of the drawn stone's variation about its own mean is kept, laid on one pale colour (the
//     room's day ground, STONE_SHADE of its light and STONE_GREY of its warmth given up), so joints, drafted margins
//     and grain are there, faint, and the colour nearly gone; the grey wash, runs and slits a third as strong and no
//     cavities (GROUND in _wall-glsl.ts). Nothing on it moves; no plants, no dust, nothing answers the pointer.
//   Travels with the page: the stone is painted once, a band a screen high at a time, into images that stand in the
//     page behind the photographs (an element of the room's own, at the layers' depth), so scrolling moves them on the
//     compositor with the photographs and nothing is drawn for a frame of a scroll. The wall is one continuous drawing
//     (its courses are made, not tiled), so no band repeats another.
//   Comes in out of the dark: from the moment the gap before #western-wall comes up into the window the stone is the
//     whole ground under a black veil that lifts as the page rises, held under and over the rail's ink flip so its
//     text reads (the way in, in wallGround). At #old-city's foot it gives way to
//     the day ground over FOOT_SCREENS of a screen, painted into the last band, so it ends in the day ground's colour.
//   Debug: ?tier=0..4 (painted at fewer px from tier 1), ?stone=raw the drawn stone unquietened, ?stone=k:<0..1> its kept
//   share, ?stone=off none of it (the room's own ground).

/** The Wall photograph whose minute lights the still ground (see above). */
export const WALL_GROUND_PHOTO = 'jerusalem-20250209-004';
const WALL_GROUND_SUN: WallSun = { azimuth: 160.97, altitude: 41.63 };
/** Metres of Wall a window's height shows, for the still ground (the passage's view was 3.6). */
const GROUND_METRES_PER_SCREEN = 4.5;
/** The share of the drawn stone's variation about its mean that the ground keeps. */
const STONE_K = 0.25;
/** The stone's mean colour against the day ground: this share of its light (linear). */
const STONE_SHADE = 0.9;
/** How much of the day ground's warmth the stone gives up (0 none, 1 grey). */
const STONE_GREY = 0.4;
/** How weathered the stones are (0 as laid, 1 the upper courses). */
const STONE_HIGH = 0.1;
/** The bands the stone is painted in, CSS px high. */
const BAND_CSS = 1200;
/** The foot: the stone gives way to the day ground over this much of a screen at #old-city's foot. */
const FOOT_SCREENS = 0.3;
/** Px of the stone's shader painted in a frame: a band on screen and missing, at rest, while the page moves. */
const PAINT_NOW = 4e6;
const PAINT_REST = 1.2e6;
const PAINT_MOVING = 0.4e6;

export interface StoneSpec {
  /** CSS px: the stone's size (the element it is painted into) */
  w: number;
  h: number;
  /** CSS px per metre of Wall */
  scale: number;
  /** device px per CSS px to paint at */
  px: number;
  /** CSS px from the stone's top: it gives way to the day ground from [0] and is the day ground at [1]; null: no foot */
  foot: [number, number] | null;
  /** the day ground, sRGB 0..1 */
  day: [number, number, number];
  /** the stone's top in the window now, CSS px (to paint the band nearest the window first) */
  viewTop: () => number;
}
export interface StoneHandle {
  relayout(): void;
  state(): { bands: number; ready: number; px: number; scale: number; painting: boolean; mean: number[]; sun: [number, number, number] };
  destroy(): void;
}
interface Band { key: string; img: HTMLImageElement | null; url: string; pending: boolean }

/**
 * Paints the still ground into `el` (which the caller places and sizes in the page) as images, a band at a time,
 * nearest the window first. Idle once every band is painted; again only when the layout changes.
 */
export function mountStone(el: HTMLElement, spec: () => StoneSpec, sun: WallSun = WALL_GROUND_SUN): StoneHandle {
  const q = new URLSearchParams(location.search);
  const raw = q.get('stone') === 'raw';
  const kq = /^k:([\d.]+)$/.exec(q.get('stone') ?? '');
  const K = raw ? 1 : kq ? Math.min(1, Math.max(0, Number(kq[1]))) : STONE_K;
  const L = wallSunVector(sun);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const prog = gl ? program(gl, VERT, GROUND_FRAG) : null;
  const bands: Band[] = [];
  let destroyed = false;
  let raf = 0;
  let scrolledAt = -1e9;
  let mean: [number, number, number] | null = null;
  let meanKey = '';
  let sp: StoneSpec = spec();
  if (!gl || !prog) {
    // no WebGL2: the stone's pale colour, flat, so the ground is never bare
    const d = sp.day;
    el.style.background = `rgb(${d.map((v) => Math.round(255 * Math.pow(Math.pow(v, 2.2) * STONE_SHADE, 1 / 2.2))).join(',')})`;
    return { relayout() {}, state: () => ({ bands: 0, ready: 0, px: 0, scale: 0, painting: false, mean: [], sun: L }), destroy() { el.style.background = ''; } };
  }
  const U = (() => {
    const locs = new Map<string, WebGLUniformLocation | null>();
    return (n: string) => {
      if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n));
      return locs.get(n)!;
    };
  })();
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog);
  gl.uniform1i(U('uTexA'), 0);
  gl.uniform1i(U('uTexB'), 1);
  // the grain: nothing is painted until both have come (a band painted without it would be kept)
  let loaded = 0;
  const textures = [texAUrl, texBUrl].map((url, unit) => {
    const tex = gl.createTexture()!;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (destroyed) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      loaded++;
      kick();
    };
    img.src = url;
    return tex;
  });

  /** The uniforms every pass shares, for a target of tw by th px whose top-left is (ox, bandTop) CSS px of the stone, at px. */
  function common(tw: number, th: number, px: number, ox: number, bandTop: number): void {
    const s = sp;
    const perM = s.scale * px;
    const lod = Math.max(0, Math.round(Math.log2(667 / perM)));
    gl!.viewport(0, 0, tw, th);
    gl!.uniform2f(U('uVp'), 0, th);
    gl!.uniform2f(U('uOrg'), ox, 0);
    gl!.uniform1f(U('uPx'), px);
    gl!.uniform1f(U('uScale'), s.scale);
    gl!.uniform1f(U('uOriginX'), 0);
    // metres at the stone's top: high enough that the whole stretch stands well above the pavement
    gl!.uniform1f(U('uTop'), 400);
    gl!.uniform1f(U('uBandTop'), bandTop);
    gl!.uniform3f(U('uSun'), L[0], L[1], L[2]);
    gl!.uniform1f(U('uHigh'), STONE_HIGH);
    gl!.uniform2f(U('uTex'), 1024 / 2 ** lod / perM, lod);
    const d = s.day;
    gl!.uniform3f(U('uDay'), d[0], d[1], d[2]);
    gl!.uniform2f(U('uFoot'), s.foot ? s.foot[0] : 1e9, s.foot ? Math.max(s.foot[1], s.foot[0] + 1) : 2e9);
    const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    const toS = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
    // the day ground's colour a little darker, and greyer by STONE_GREY (the same light, less of its warmth)
    const dl = d.map((v) => toLin(v) * STONE_SHADE);
    const y = 0.2126 * dl[0] + 0.7152 * dl[1] + 0.0722 * dl[2];
    const tint = dl.map((v) => toS(v + (y - v) * STONE_GREY));
    gl!.uniform3f(U('uTint'), tint[0], tint[1], tint[2]);
    gl!.uniform1f(U('uK'), K);
  }

  /** The drawn stone's mean as lit, linear: a coarse patch of several metres, read back once per scale. */
  function measure(): [number, number, number] {
    const N = 256;
    canvas.width = N;
    canvas.height = N;
    gl!.useProgram(prog);
    // a pixel of the patch is 6 CSS px: about 1,500 px of stone across, several stones each way
    common(N, N, 1 / 6, 0, 2400);
    gl!.uniform1f(U('uMeasure'), 1);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.uniform1f(U('uMeasure'), 0);
    const buf = new Uint8Array(N * N * 4);
    gl!.readPixels(0, 0, N, N, gl!.RGBA, gl!.UNSIGNED_BYTE, buf);
    const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const m: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < buf.length; i += 4) for (let k = 0; k < 3; k++) m[k] += lin(buf[i + k]);
    for (let k = 0; k < 3; k++) m[k] /= N * N;
    return m;
  }

  const bandsOf = (s: StoneSpec) => Math.max(0, Math.ceil(s.h / BAND_CSS));
  function bandKey(s: StoneSpec, i: number): string {
    const top = i * BAND_CSS, bh = Math.min(BAND_CSS, s.h - top);
    // the foot only for the bands it reaches
    const foot = s.foot && s.foot[0] < top + bh ? s.foot.map((v) => Math.round(v - top)).join(':') : '-';
    return [s.w, bh, s.px.toFixed(4), s.scale.toFixed(3), foot, s.day.map((v) => v.toFixed(4)).join(':'), K].join(',');
  }

  // the band being painted: its index, its key, rows done
  let job: { i: number; key: string; row: number; w: number; h: number; top: number } | null = null;

  function choose(): number {
    const s = sp;
    const n = bandsOf(s);
    const vt = s.viewTop();
    const vh = window.innerHeight;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const b = bands[i];
      if (b && b.key === bandKey(s, i)) continue;
      if (b && b.pending) continue;
      const top = vt + i * BAND_CSS, bottom = top + Math.min(BAND_CSS, s.h - i * BAND_CSS);
      const d = bottom < 0 ? -bottom : top > vh ? top - vh : 0;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function step(): boolean {
    if (loaded < 2) return false;
    const s = sp;
    const mk = `${s.scale.toFixed(3)},${s.px.toFixed(4)}`;
    if (!mean || meanKey !== mk) {
      mean = measure();
      meanKey = mk;
    }
    if (job && job.key !== bandKey(s, job.i)) job = null;
    if (!job) {
      const i = choose();
      if (i < 0) {
        // all painted: let the canvas's memory go until the layout changes
        if (canvas.width > 1) { canvas.width = 1; canvas.height = 1; }
        return false;
      }
      const top = i * BAND_CSS, bh = Math.min(BAND_CSS, s.h - top);
      job = { i, key: bandKey(s, i), row: 0, w: Math.max(1, Math.round(s.w * s.px)), h: Math.max(1, Math.round(bh * s.px)), top };
      canvas.width = job.w;
      canvas.height = job.h;
    }
    const j = job;
    // the budget: fast for a band on screen with nothing yet under it, light while the page moves
    const vt = s.viewTop() + j.top;
    const onScreen = vt < window.innerHeight && vt + j.h / s.px > 0 && !bands[j.i]?.img;
    const budget = onScreen ? PAINT_NOW : performance.now() - scrolledAt < 250 ? PAINT_MOVING : PAINT_REST;
    const rows = Math.min(j.h - j.row, Math.max(8, Math.floor(budget / j.w)));
    gl!.useProgram(prog);
    for (let u = 0; u < 2; u++) { gl!.activeTexture(gl!.TEXTURE0 + u); gl!.bindTexture(gl!.TEXTURE_2D, textures[u]); }
    common(j.w, j.h, s.px, 0, j.top);
    gl!.uniform3f(U('uMean'), mean[0], mean[1], mean[2]);
    gl!.uniform1f(U('uMeasure'), raw ? 1 : 0);
    gl!.enable(gl!.SCISSOR_TEST);
    // rows from the top: GL's y runs up
    gl!.scissor(0, j.h - j.row - rows, j.w, rows);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.disable(gl!.SCISSOR_TEST);
    j.row += rows;
    if (j.row >= j.h) {
      job = null;
      const band = (bands[j.i] ??= { key: '', img: null, url: '', pending: false });
      band.pending = true;
      const key = j.key, i = j.i, top = j.top, hCss = j.h / s.px;
      canvas.toBlob((blob) => {
        band.pending = false;
        if (destroyed || !blob) return;
        if (key !== bandKey(sp, i)) { kick(); return; }
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.alt = '';
        img.draggable = false;
        img.style.cssText = `position:absolute;left:0;top:${top}px;width:${sp.w}px;height:${hCss}px;display:block;pointer-events:none;user-select:none`;
        img.src = url;
        img.decode().catch(() => {}).then(() => {
          if (destroyed) { URL.revokeObjectURL(url); return; }
          if (band.img) { band.img.remove(); URL.revokeObjectURL(band.url); }
          band.img = img;
          band.url = url;
          band.key = key;
          el.appendChild(img);
          kick();
        });
      }, 'image/jpeg', 0.92);
    }
    return true;
  }

  function loop(): void {
    raf = 0;
    if (destroyed || document.hidden) return;
    if (step()) kick();
  }
  function kick(): void {
    if (!raf && !destroyed && !document.hidden) raf = requestAnimationFrame(loop);
  }
  const onScroll = () => { scrolledAt = performance.now(); };
  const onVis = () => kick();
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onVis);

  function relayout(): void {
    sp = spec();
    const n = bandsOf(sp);
    // bands past the stone's new foot go; a band whose key no longer holds stays shown until its new image is in
    for (let i = n; i < bands.length; i++) {
      const b = bands[i];
      if (b?.img) { b.img.remove(); URL.revokeObjectURL(b.url); }
    }
    bands.length = Math.min(bands.length, n);
    for (const b of bands) if (b?.img) { b.img.style.width = `${sp.w}px`; }
    kick();
  }
  kick();

  return {
    relayout,
    state: () => ({ bands: bandsOf(sp), ready: bands.filter((b, i) => b && b.img && b.key === bandKey(sp, i)).length, px: sp.px, scale: sp.scale, painting: !!job || bands.some((b) => b?.pending), mean: mean ?? [], sun: L }),
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVis);
      for (const b of bands) if (b?.img) { b.img.remove(); URL.revokeObjectURL(b.url); }
      for (const t of textures) gl.deleteTexture(t);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/** "oklch(...)" or any CSS colour as sRGB 0..1. */
export function cssRgb(css: string): [number, number, number] | null {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x || !css) return null;
  x.fillStyle = '#000';
  x.fillStyle = css;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}

/**
 * The Wall's ground in the room (_light.ts): the still stone under #western-wall and #old-city. It stands in the
 * page from a little above the gap before #western-wall (shown as the room's ground turns to day there) to
 * #old-city's foot, where it has given way to the day ground. The fixed host _light.ts gives it is not used: the stone
 * is an element of the room's own at the layers' depth, so it moves with the page.
 */
export function wallGround(ctx: LightContext): LightHandle {
  const wallSec = ctx.section('western-wall');
  const city = ctx.section('old-city') ?? wallSec;
  const gap = wallSec?.previousElementSibling as HTMLElement | null;
  const none: LightHandle = { relayout() {}, destroy() {} };
  ctx.host.style.display = 'none';
  if (!wallSec || !city || !gap || !gap.matches('[data-ground-gap]')) return none;
  if (new URLSearchParams(location.search).get('stone') === 'off') return none;
  let suns: Record<string, WallSun> = {};
  try { suns = JSON.parse(document.querySelector('script[data-hc-wall-suns]')?.textContent ?? '{}'); } catch { /* the default minute */ }
  const sun = suns[WALL_GROUND_PHOTO] ?? WALL_GROUND_SUN;
  const day = cssRgb(getComputedStyle(ctx.room).getPropertyValue('--day-ground').trim()) ?? [0.89, 0.85, 0.78];
  const gov = governor();

  // the stone's element: in the room, after the fixed layers and the rising whiteness (the same depth, later), so
  // under the column and the rail
  const el = document.createElement('div');
  el.dataset.wallStone = '';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:0;pointer-events:none;overflow:hidden;contain:strict;opacity:0;visibility:hidden';
  const after = ctx.room.querySelector(':scope > .room-rise') ?? ctx.host.parentElement;
  if (after && after.parentElement === ctx.room) after.after(el);
  else ctx.room.prepend(el);

  let geo = { top: 0, h: 1, w: 1, gapTop: 0, gapH: 1, vh: 1, left: 0 };
  const read = () => {
    const vh = window.innerHeight;
    // the window's height to the nearest 50 px, so a phone's bar coming and going does not repaint the stone
    const vq = Math.max(400, Math.round(vh / 50) * 50);
    const room = ctx.doc(ctx.room), g = ctx.doc(gap), c = ctx.doc(city);
    const dpr = window.devicePixelRatio || 1;
    const top = Math.round((g.top - 1.05 * vq) * dpr) / dpr;
    geo = { top, h: Math.max(1, Math.round(c.bottom - top)), w: document.documentElement.clientWidth, gapTop: g.top, gapH: Math.max(1, g.bottom - g.top), vh, left: room.left };
    el.style.top = `${(top - room.top).toFixed(2)}px`;
    el.style.left = `${-room.left}px`;
    el.style.width = `${geo.w}px`;
    el.style.height = `${geo.h}px`;
    return vq;
  };
  let vq = read();
  const stone = mountStone(el, () => {
    const dpr = window.devicePixelRatio || 1;
    const tier = Math.min(4, gov.tier);
    return {
      w: geo.w,
      h: geo.h,
      scale: vq / GROUND_METRES_PER_SCREEN,
      px: Math.min(dpr, 2) * (tier >= 1 && tier <= 3 ? TIER_SCALE[tier] : 1),
      foot: [geo.h - FOOT_SCREENS * vq, geo.h],
      day,
      viewTop: () => geo.top - window.scrollY,
    };
  }, sun);

  // The way in (Jack asked, October 5 evening, for the Wall to appear or firm up sooner). From the moment the gap's top comes up into the window the stone is the whole ground, under a black veil
  // of its own (the room's black, so nothing changes where the veil is whole) that lifts as the gap rises: the stone
  // comes up out of the dark. The veil holds the stone's light to WAY_NIGHT_L while the rail's inks are the night's,
  // and to WAY_DAY_L at least once they are the day's (room-client.ts turns them as its ground passes its own mark),
  // so both inks keep 4.5:1; then the veil is gone by the time the first row's top is at the window's middle. The
  // room's rising whiteness is under the stone and never shows. s: 0 with the gap's top at the window's foot, 1 with
  // #western-wall's top at the window's middle.
  const dayL = Math.cbrt(day.reduce((acc, v, i) => acc + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), 0));
  const veil = document.createElement('div');
  veil.style.cssText = 'position:absolute;inset:0;z-index:1;background:#000;pointer-events:none;display:none';
  el.appendChild(veil);
  let raf = 0;
  let shown = '';
  const update = () => {
    raf = 0;
    const s = (window.scrollY + geo.vh - geo.gapTop) / (0.5 * geo.vh + geo.gapH);
    let L = WAY_FULL_L;
    if (s < 1.2) {
      // the room's own clock: its share of day, and the lightness it turns the inks at (room-client.ts: the ground's
      // lightness, plus the rising whiteness's share, against INK_FLIP_L)
      const st = ctx.room.style;
      const t = Number(st.getPropertyValue('--day')) || 0;
      const rise = Number(st.getPropertyValue('--rise')) || 0;
      const lEff = dayL * t + (dayL - dayL * t) * rise * (1 - t) * 0.6;
      if (ctx.room.dataset.ink === 'day') L = WAY_DAY_L[0] + (WAY_FULL_L - WAY_DAY_L[0]) * sm((t - WAY_DAY_L[1]) / WAY_DAY_L[2]);
      else {
        const near = Math.min(1, Math.max(0, (lEff - WAY_NIGHT_L[3]) / (INK_FLIP_L - WAY_NIGHT_L[3])));
        L = Math.max(WAY_NIGHT_L[0] * sm(s / WAY_NIGHT_L[1]), near > 0 ? WAY_NIGHT_L[0] + (WAY_NIGHT_L[2] - WAY_NIGHT_L[0]) * near : 0);
      }
    }
    // the veil: black over the stone, so the stone's value (sRGB) scales by f and its lightness (OKLab) by about f^0.733
    const f = Math.min(1, Math.pow(Math.max(0, L) / WAY_FULL_L, 1 / 0.733));
    const on = s > 0;
    const key = `${on},${f.toFixed(3)}`;
    if (key === shown) return;
    shown = key;
    el.style.opacity = on ? '1' : '0';
    el.style.visibility = on ? 'visible' : 'hidden';
    veil.style.display = on && f < 0.999 ? '' : 'none';
    veil.style.opacity = (1 - f).toFixed(3);
  };
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
  window.addEventListener('scroll', onScroll, { passive: true });
  update();
  (window as unknown as { __wall: StoneHandle }).__wall = stone;
  return {
    relayout() { vq = read(); stone.relayout(); onScroll(); },
    onScreen: () => false,
    destroy() {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
      stone.destroy();
      el.remove();
    },
  };
}
/**
 * The way in (wallGround): the stone's lightness (OKLab L of its mean) under the veil: whole; at most this while the
 * rail's inks are the night's (light ink at 4.5:1 on the stone's lighter places), reached at s = WAY_NIGHT_TO (about
 * where the room turns its inks with a 45vh gap); at least this once they are the day's.
 */
const WAY_FULL_L = 0.86;
/**
 * While the inks are the night's: up to [0] (the muted light ink at 4.5:1 on the stone's lighter places), reached at
 * s = [1]; then, as the room's own lightness nears its turn (from [3] to INK_FLIP_L), up to [2] (that ink at 3:1), so
 * the step at the turn is small.
 */
const WAY_NIGHT_L = [0.29, 0.62, 0.39, 0.585] as const;
/** Once they are the day's: [0] at once (the dark ink at 3:1 and more), then whole as the room's share of day goes from [1] over [2]. */
const WAY_DAY_L = [0.6, 0.6, 0.12] as const;
/** room-client.ts's mark (ground.ts INK_FLIP_L), the lightness over which the room turns its inks to the day's. */
const INK_FLIP_L = 0.62;
