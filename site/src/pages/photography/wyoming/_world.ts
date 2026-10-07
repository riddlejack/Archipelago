// The Wyoming room's world (October 7, 2026, third thread; docs/photography-run/rooms/wyoming-decisions.md, "The
// camera"): one fixed view from the saddle at the ranch, looking west, standing under the page from the pen strip's
// foot to the top of #water. This is its skeleton: the camera, the anchoring to the page, the joins. Wind detail,
// cast shadows, dust, the pointer and the tiers come in a later pass.
//
// - The host is the room's fixed layer host ([data-layer-sky], components/room/layers.ts). Two canvases fill it:
//   under, the sky and the Tetons (lab/_wyoming-range.ts in its ground mode, heights at their true angle), which never
//   move; over it, one WebGL2 canvas with the ground plane, the brush on it and the mist.
// - The camera: eye EYE_M above flat ground, level, the horizon HORIZON down the window. The plane is rectilinear,
//   focal length f = (W/2) / tan(HFOV/2): a ground point Z m ahead and X m right is at x = W/2 + f X / Z,
//   y = horizonY + f EYE_M / Z; an upright thing h tall there is f h / Z px tall. (The range itself is drawn evenly
//   in angle, W / HFOV px a degree, which is 6% more than f gives at the view's middle and the same at its edges.)
// - The plane is rigid to the page. The ground under the window's foot is zFoot = f EYE_M / (H - horizonY) ahead,
//   and k = zFoot / (H - horizonY) metres of ground pass per pixel of scroll, which moves the ground at the foot one
//   pixel per pixel, with the photographs; higher in the window it moves less, ((y - horizonY) / (H - horizonY))^2
//   of the page's speed at window height y, and at the range not at all. The ground's own coordinate along the ride
//   is G = k (scrollY + H) + zFoot - Z, metres, growing down the page: page position P is at the window's foot when
//   the ground there has G = k P. So what has scrolled past lies further off, toward the range, new ground
//   comes in at the foot, and the ground streams toward the vanishing point (the window's middle, on the horizon):
//   beside the view's axis it moves sideways as well as up. scrollY is read in the frame; nothing eases it.
// - The ground: bare earth drawn in the shader as a function of (X, G) alone, in the colours the atlas measured from
//   his frames; beyond the brush the merged flat. Its far edge stands in front of the feet of the range's own tree
//   line (which the range draws to about 0.6 degrees under the horizon, in pulled columns): the range's picture is
//   never sampled, the plane simply ends, unevenly and softly, EDGE_DEG under the horizon.
// - The brush: upright sprites from the sage atlas (/photos/_lab/wyoming/sage-atlas.webp and .json, cut from Jack's
//   photographs; never flipped, never stretched: one scale per plant), planted by a hash of the ground cell they
//   stand in: the same bush every time it is on screen. The cell is sized from the atlas's own plants so the sage
//   covers COVER of the ground. Planted in bands of G, drawn far to near, as the scroll brings them in.
// - The wind (the hour's modelled wind, ERA5 at the gate, for the photograph the rail names) leans the bushes' tops
//   in gust fronts that cross the ground on the world's own clock. Nothing else moves by itself but the mist's edge
//   (and the range's cloud, on the range's clock).
// - The hour: the photograph the rail's caption names, once it has been named SETTLE_MS (as the rail's sun path);
//   the range crosses to it in about a second and the plane's light with it.
// - The mist is the "covered" join (wyoming-decisions.md, the joins): the page's own pale ground lying over the
//   world, a function of the PAGE position of each pixel: whole down to the pen strip's foot, thinning over MIST_TOP
//   of a window below it; whole again at #water's top (TEMPORARY, until the river is built).
// - Reduced motion, windows under 960 px, the governor's last tier: one still frame per scroll position, no wind.
//   Nothing is drawn while the world is off screen (both canvases are taken out of the page's rendering, which also
//   rests the range). Backing store at most min(devicePixelRatio, 2), three quarters of it on tier 2, half on 3.
// Debug: ?world=off; ?wt=<seconds> pins the world's clock; ?wind=<from>,<kph>; ?hz=<0.5..0.7>; ?yaw=<deg>;
// ?anchor=<m> (ANCHOR_M); ?plane=off | ?brush=off | ?mist=off leave a part out; window.__world.stats().
import { governor } from '../../../components/room/governor';
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { createRange, localMs, PEAKS, type Range } from '../../lab/_wyoming-range';
import { sunAt } from '../../lab/_wyoming-range-sun';
import { BUSH_FS, BUSH_VS, GROUND_FS, MIST_FS, QUAD_VS, SHADOW_FS, SHADOW_VS } from './_world-glsl';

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
/** the horizon, as a share of the window's height from its top */
const HORIZON = 0.62;
/** the view's middle bearing and width, degrees */
const YAW = 268.5;
const HFOV = 46;
/** the eye above the ground: a rider's, 8 ft */
const EYE_M = 2.44;
/** what moves exactly with the page at the window's foot: things this high above the ground (0: the ground itself).
 *  Crowns standing h above it pass the foot EYE_M / (EYE_M - h) times as fast; see the report of October 7. */
const ANCHOR_M = 0;
/** the ranch gate (lab/_wyoming-range.json, viewpoint) */
const LAT = 43.78757;
const LON = -110.54034;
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
/** bare earth gives way to the merged flat between these depths, m */
const FLAT_FROM_M = 25;
const FLAT_TO_M = 95;
/** the air's length: ground this far off is 63% air, m */
const HAZE_M = 9000;
/** the plane's far edge wanders between these, degrees under the horizon on the range's own scale: in front of the
 *  feet of the range's tree line (which it draws down to about 0.6 degrees under, in pulled columns) */
const EDGE_DEG: [number, number] = [0.2, 0.36];
/** stand-ins measured from his frames, used where the atlas names no earth */
const EARTH = { bare: [[196, 180, 150], [176, 160, 132], [208, 196, 170]], dryGrass: [[190, 176, 120]], farFlat: [[128, 132, 104]], shadow: [[92, 84, 74]] };
// ---- the brush ------------------------------------------------------------------------------------------------------
const ASSETS = '/photos/_lab/wyoming/';
/** bushes are planted out to FAR_M and go into the merged flat from FADE_M */
const FAR_M = 150;
const FADE_M = 88;
/** nothing nearer than this share of the foot's distance is drawn (a bush nearer has its top below the window) */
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

interface Sprite {
  uv: [number, number, number, number];
  foot: [number, number];
  w: number;
  h: number;
  /** its mean colour, and its crown's (the upper part, which is what shows of it from far off) */
  tone: [number, number, number];
  crown: [number, number, number];
}
interface AtlasDoc {
  standin?: boolean;
  atlas: string;
  size: [number, number];
  sprites: { id: string; kind: string; rect: [number, number, number, number]; base: [number, number]; heightFt: number; widthFt: number; tone?: [number, number, number] }[];
  earth?: Partial<Record<'bare' | 'dryGrass' | 'farFlat' | 'shadow', number[][]>>;
}
interface Light {
  light: [number, number, number];
  air: [number, number, number];
  /** the way shadows fall on the ground (X, G), their reach in plant radii, their strength; the sun across the view */
  sh: [number, number, number, number];
  sunX: number;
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
  return { light, air, sh: [Math.sin(rel), -Math.cos(rel), reach, 0.62 * day], sunX: Math.sin((s.az - yaw) * RAD) };
}

export function mountWorld(o: { hours: Record<string, WorldHour>; times: Record<string, number> }): void {
  const qs = new URLSearchParams(location.search);
  if (qs.get('world') === 'off') return;
  const horizon = clamp(Number(qs.get('hz')) || HORIZON, 0.5, 0.7);
  const yaw = Number(qs.get('yaw')) || YAW;
  const anchor = qs.has('anchor') ? clamp(Number(qs.get('anchor')) || 0, 0, 1.5) : ANCHOR_M;
  const pinClock = qs.has('wt') ? Number(qs.get('wt')) || 0 : NaN;
  const pinWind = (qs.get('wind') ?? '').match(/^(-?[\d.]+),([\d.]+)$/);
  const pinT = qs.get('t') ? localMs(qs.get('t')!) : NaN;
  const off = { plane: qs.get('plane') === 'off', brush: qs.get('brush') === 'off', mist: qs.get('mist') === 'off' };
  const gov = governor();
  const tanHalf = Math.tan((HFOV / 2) * RAD);
  // the planting grid (set from the atlas's plants, layoutPlanting): the cell, the rows of cells in a band, the band's
  // depth, the cells either side of the view's axis (the view's half width at FAR_M and a bush's width)
  let cellM = 0.9;
  let rows = 5;
  let chunkM = cellM * rows;
  let xHalf = 1;
  let maxInst = 1;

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
  let scratch = new Float32Array(0);
  let sorted = new Float32Array(0);
  let order = new Uint32Array(0);
  const drawList: Chunk[] = [];
  let stat = { instances: 0, inView: 0, chunks: 0, generated: 0, cover: 0, plantMs: 0, gpuMs: -1, frames: 0, pr: 1 };
  let coverSum = 0;
  let timerExt: { TIME_ELAPSED_EXT: number } | null = null;
  let query: WebGLQuery | null = null;
  let queryBusy = false;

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

  function initGl(): boolean {
    const g = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
    if (!g) return false;
    gl = g;
    const cam = ['uRes', 'uScale', 'uCam', 'uLight', 'uAir', 'uFar'];
    const inst = [...cam, 'uZ0', 'uG0', 'uNear'];
    ground = program(QUAD_VS, GROUND_FS, [...cam, 'uFlat', 'uFlatFar', 'uOff', 'uEarth', 'uGrass', 'uEdge', 'uSunX']);
    shadow = program(SHADOW_VS, SHADOW_FS, [...inst, 'uSun', 'uShade']);
    bush = program(BUSH_VS, BUSH_FS, [...inst, 'uFlat', 'uWind', 'uT', 'uFade', 'uAtlas']);
    mist = program(QUAD_VS, MIST_FS, ['uRes', 'uScale', 'uScroll', 'uMist', 'uPale', 'uDrift', 'uT']);
    corner = g.createBuffer()!;
    g.bindBuffer(g.ARRAY_BUFFER, corner);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
    quadVao = g.createVertexArray()!;
    g.bindVertexArray(quadVao);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    for (let i = 0; i < POOL; i++) {
      const vao = g.createVertexArray()!;
      const vbo = g.createBuffer()!;
      g.bindVertexArray(vao);
      g.bindBuffer(g.ARRAY_BUFFER, corner);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      g.bindBuffer(g.ARRAY_BUFFER, vbo);
      for (let a = 0; a < 4; a++) {
        g.enableVertexAttribArray(1 + a);
        g.vertexAttribPointer(1 + a, 4, g.FLOAT, false, FLOATS * 4, a * 16);
        g.vertexAttribDivisor(1 + a, 1);
      }
      chunks.push({ key: NaN, gen: -1, n: 0, vao, vbo });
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
    const disc = (kinds.sage.reduce((a, sp) => a + Math.PI * (0.4 * sp.w) ** 2, 0) / Math.max(1, kinds.sage.length)) * size2;
    cellM = clamp(Math.sqrt((disc * SAGE_MEAN) / COVER), CELL_RANGE[0], CELL_RANGE[1]);
    rows = Math.max(2, Math.round(BAND_M / cellM));
    chunkM = cellM * rows;
    xHalf = Math.ceil((tanHalf * FAR_M + 2) / cellM);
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
  }

  // ---- the atlas: the sprites by kind, the earth's colours, the texture (premultiplied, with mipmaps)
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
      list.push({
        uv: [(x + 0.5) / aw, (y + 0.5) / ah, (x + w - 0.5) / aw, (y + h - 0.5) / ah],
        foot: [clamp((bx - x) / w, 0, 1), clamp((by - y) / h, 0.05, 1)],
        w: s.widthFt * 0.3048,
        h: s.heightFt * 0.3048,
        tone,
        crown: meanOf(x, y, w, (by - y) * 0.45) ?? tone,
      });
    }
    if (!kinds.sage.length) throw new Error('sage-atlas.json names no sage');
    earth = { ...EARTH, ...(doc.earth ?? {}) } as typeof earth;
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
    const put = (list: Sprite[], kind: number, x: number, g: number, h3: number) => {
      if (n >= maxInst) return;
      const s = list[Math.min(list.length - 1, Math.floor(((h3 & 0xfff) / 4096) * list.length))];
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
      for (let i = -xHalf; i < xHalf; i++) {
        const h1 = hashu(i, j);
        const h2 = hashu(i + 7919, j - 104729);
        const h3 = hashu(i - 15485863, j + 32452843);
        const x = (i + (h1 & 0xffff) / 65536) * cellM;
        const g = (j + (h1 >>> 16) / 65536) * cellM;
        const d = density(x, g);
        const p = SAGE_P[0] + (SAGE_P[1] - SAGE_P[0]) * smooth((d - 0.33) / 0.36);
        const roll = (h2 & 0xffff) / 65536;
        if (roll < p) put(kinds.sage, 0, x, g, h3);
        else if (lesser) {
          // between the sage: grass tufts mostly, a few rabbitbrush, a forb here and there
          const rest = (roll - p) / (1 - p);
          if (rest < 0.16 && kinds.grass.length) put(kinds.grass, 2, x, g, h3);
          else if (rest >= 0.16 && rest < 0.2 && kinds.rabbitbrush.length) put(kinds.rabbitbrush, 1, x, g, h3);
          else if (rest >= 0.2 && rest < 0.24 && kinds.forb.length) put(kinds.forb, 3, x, g, h3);
        }
        // and a second, smaller chance of a grass tuft anywhere, off the cell's own point
        if (kinds.grass.length && (h2 >>> 16) / 65536 < 0.1 * (1 - d)) put(kinds.grass, 2, (i + (h3 & 0xffff) / 65536) * cellM, (j + (h3 >>> 16) / 65536) * cellM, h1);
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
  const chunkFor = (key: number, lo: number, hi: number, make: boolean): Chunk | null => {
    let spare: Chunk | null = null;
    let far = -1;
    for (const c of chunks) {
      if (c.key === key && c.gen === generation) return c;
      const d = c.gen !== generation || Number.isNaN(c.key) ? 1e9 : c.key < lo ? lo - c.key : c.key > hi ? c.key - hi : -1;
      if (d > far) {
        far = d;
        spare = c;
      }
    }
    if (!make || !spare || far < 0) return null;
    plant(spare, key);
    return spare;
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
    railRight = W >= 960 ? (room.querySelector<HTMLElement>('.rail')?.getBoundingClientRect().right ?? 0) : 0;
    f = W / 2 / tanHalf;
    hy = H * horizon;
    zFoot = (f * EYE_M) / (H - hy);
    k = (f * (EYE_M - anchor)) / ((H - hy) * (H - hy));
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
    light = { light: mix3(lightFrom.light, lightTo.light) as Light['light'], air: mix3(lightFrom.air, lightTo.air) as Light['air'], sh: mix3(lightFrom.sh, lightTo.sh) as Light['sh'], sunX: lerp(lightFrom.sunX, lightTo.sunX, t) };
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
  const pal = { earth: new Float32Array(9), flat: new Float32Array(9), far: new Float32Array(3), grass: new Float32Array(3), shade: new Float32Array(3) };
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
      const wsum = kinds.sage.reduce((a, sp) => a + sp.w * sp.h, 0);
      near = [0, 1, 2].map((i) => (kinds.sage.reduce((a, sp) => a + sp.crown[i] * sp.w * sp.h, 0) / wsum) * 0.96);
    }
    pal.flat.set([...near.map((v, i) => v + (grass[i] - v) * 0.3), ...near, ...near.map((v) => v * 0.82)]);
    pal.far.set(far);
    pal.grass.set(grass);
    pal.shade.set(rgb(earth.shadow, 0.6, EARTH.shadow));
  }
  palette();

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
  function cam(p: Prog): void {
    const g = gl!;
    g.useProgram(p.p);
    g.uniform2f(p.u.uRes, cw, ch);
    g.uniform1f(p.u.uScale, scale);
    g.uniform4f(p.u.uCam, W / 2, hy, f, EYE_M);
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
  /** the mist's quad over window rows ya..yb (CSS px from the top) */
  function mistBand(ya: number, yb: number): void {
    const g = gl!;
    const a = clamp(ya, 0, H);
    const b = clamp(yb, 0, H);
    if (b <= a) return;
    const y0 = Math.floor((H - b) * scale);
    g.scissor(0, y0, cw, Math.ceil((H - a) * scale) - y0);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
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
    stat.pr = pr;
    stat.frames++;
    const timing = !!(timerExt && query && !queryBusy && stat.frames % 12 === 0);
    if (timing) g.beginQuery(timerExt!.TIME_ELAPSED_EXT, query!);
    g.viewport(0, 0, cw, ch);
    g.disable(g.SCISSOR_TEST);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    stat.instances = stat.inView = stat.chunks = 0;

    if (inWorld) {
      offG = zFoot + k * (sy + H);
      zNear = zFoot * NEAR;
      if (!off.plane) {
        cam(ground);
        g.uniform3fv(ground.u.uEarth, pal.earth);
        g.uniform3fv(ground.u.uFlat, pal.flat);
        g.uniform3fv(ground.u.uFlatFar, pal.far);
        g.uniform3fv(ground.u.uGrass, pal.grass);
        g.uniform1f(ground.u.uOff, offG);
        g.uniform2f(ground.u.uEdge, (EDGE_DEG[0] * W) / HFOV, (EDGE_DEG[1] * W) / HFOV);
        g.uniform2f(ground.u.uSunX, light.sunX, 0.14 * light.sh[3]);
        g.disable(g.BLEND);
        g.enable(g.SCISSOR_TEST);
        g.scissor(0, 0, cw, Math.max(0, Math.ceil((H - hy) * scale)));
        g.bindVertexArray(quadVao);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        g.disable(g.SCISSOR_TEST);
      }
      if (atlasTex && !off.brush) {
        const c0 = Math.floor((offG - FAR_M) / chunkM);
        const c1 = Math.floor((offG - zNear) / chunkM);
        drawList.length = 0;
        for (let c = c0; c <= c1; c++) {
          const ck = chunkFor(c, c0, c1, true);
          if (ck) drawList.push(ck);
        }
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
        g.uniform2f(bush.u.uFade, FADE_M, FAR_M);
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
      g.enable(g.SCISSOR_TEST);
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
      canvas.dataset.world = 'plane';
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
      gov.onChange(() => {
        dirty = true;
        kick();
      });
      loadAtlas().catch((e) => console.warn('world: the sage atlas did not load; the ground is drawn without its brush.', e));
      draw(st.now);
      Object.assign(window as unknown as Record<string, unknown>, {
        __world: {
          range,
          stats: () => {
            const ppd = W / HFOV;
            const peak = (name: string) => PEAKS.find((p) => p.name === name);
            const grand = peak('Grand Teton');
            const moran = peak('Mount Moran');
            const lay = range?.layout();
            return {
              ...stat,
              instances: Math.round(stat.instances),
              inView: Math.round(stat.inView),
              cover: Number(stat.cover.toFixed(3)),
              cellM,
              bandM: chunkM,
              W,
              H,
              yaw,
              hfov: HFOV,
              horizon,
              horizonY: hy,
              rangeHorizonY: lay?.horizonY,
              focal: f,
              zFoot,
              k,
              metresPerScreen: k * H,
              clock,
              instant: Number.isFinite(instant) ? new Date(instant).toISOString() : null,
              wind,
              light,
              atlas: atlasName,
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
