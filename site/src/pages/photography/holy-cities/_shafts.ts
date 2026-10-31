// Holy Cities: the light inside St Peter's dome. The ground of the dome section (14 April 2025) and, stopped dead,
// of 21 April 2025: sunlight through the drum's windows as shafts of lit air, dust turning in them, seen from the
// inside gallery where the visit to the dome passes. Lab page: /lab/holy-cities-shafts/.
//
//   mountShafts(host, {
//     photo: () => string,        // the active photograph's id: the sun stands where it stood at that minute, and
//                                 // eases to the next one's over seven seconds on its own clock
//     suns: { [id]: { azimuth, altitude } },   // from _sun-table.ts, computed at build and passed as JSON
//     stillness: () => number,    // 0 moving to 1 stopped (the page decides: 21 April's label rising to mid-screen)
//     clear: () => ShaftsRect[],  // the photographs' boxes, document px: the pointer does nothing over them
//     extent: () => ({ top, bottom }),          // the ground's stretch of the page, document px
//     rail: () => number,         // the rail column's width at the window's left, css px (0: none)
//     mask?: () => HTMLElement,   // where the gutters between photographs are closed (see ShaftsOptions)
//     arrive?: () => number,      // 0 to 1: the shafts come on one after another (the room's way in); default 1
//     hold?: () => boolean,       // true: the clock waits and no loop runs, without saying "still" (another scene
//                                 // is still moving on the same screen)
//     clip?: boolean,             // false: the ground is not cut to its stretch of the page (the room fades it)
//     feedGovernor?: boolean,     // true where no room loop reports frames to the governor (the lab page)
//     reducedMotion?: boolean,
//   })
//   shaftsStill()                 // true while the dust is stopped: for the room's other layers (the sundial has
//                                 // data-still). The host also carries data-still="true|false" and the window gets a
//                                 // "holy-cities:still" event (detail: { still }) at each change.
//   shaftsGround(ctx)             // the same in the room, with the way in from Palm Sunday (see THE WAY IN, below)
//
// WHAT IS REAL. The sun: _sun.ts at the photograph's place and corrected minute. The building: _shafts-data.ts, from
// Letarouilly's 1882 plates (its header has every source and everything estimated). From those two alone follow which
// windows the sun comes through, how much of each opening its rays clear (the wall is 9 ft 9 in thick and the sill
// slopes), the shafts' slope, and where each lands: a shaft is the opening's rectangle carried along the sun's
// direction, its edges softening by the sun's own width in the sky. A small map per shaft (the scene's distance field
// walked from the window) says how far each ray gets before stone, so a shaft ends where it lands and nothing is lit
// behind a pier. WHAT IS DRAWN, not measured: how much dust hangs in the air, how bright it makes a shaft, how the
// dust drifts and turns, the strength of the windows' daylight on the stone and of the light thrown back from a
// landing, and the haloes round the windows (after IMG_1763's blown windows).
//
// THE VIEW. From the inside gallery, 175 ft above the floor, on its west-north-west side, looking east-south-east
// across the drum with the camera level (uprights stay upright; plain perspective, so a straight shaft is straight):
// the far windows across the top, the frieze with its inscription and the pendentives' gold under the gallery
// opposite, the well of the crossing below. The frame's left third looks along the near wall, whose own windows are
// overhead: the rail column and the section labels have no window behind them. The baldacchino (not drawn) falls
// below the frame. NO FOOTPRINT IS IN THE FRAME, and from the gallery none can be at these hours: with the sun 53 to
// 58 degrees up the shafts land on the floor and the foot of the north-west pier, 150 to 175 ft under the gallery and
// under the viewer's own side (the landings are listed by info().beams). What shows of a landing is its light thrown
// back up onto the gold of the pendentive and the north arm's vault at the frame's lower left.
//
// THE LOOK (second round). Dark first: plain stone is lit only beside an opening, where the sun falls, by the light
// thrown back from a landing and by the glow of a shaft passing close, and a toe in the tone curve takes what is
// nearly dark to dark. Gold answers differently: each tessera or crest of gilding shows a window as a small bright
// glint when it happens to face the right way, so the frieze, the pendentives and the vaults' coffer ribs glitter
// where plain stone is black. A second set of points fixed on the gold winks on the dust's clock (and stops with it).
//
// HOW. One WebGL2 context on an OffscreenCanvas draws everything; what it draws is handed to plain canvases as
// bitmaps: up to four tiles over the window, each at most 2.5 megapixels, so the whole is at the screen's own
// resolution. The ground is static for a given sun: each tile's is drawn once into a texture, in bands over a few
// frames. Each tile also keeps its stone as the sun does not change it (drawn once per size); while the sun moves
// from one photograph's minute to the next only what the sun adds is drawn again, at half size, and laid over that
// stone, so the stone stays sharp and only the light is soft. Each frame a tile is its ground copied across and the
// dust and glints drawn over it as points; their motion is a function of one clock, so stopping the clock stops every
// mote where it is. STOPPED (stillness 1, reduced motion, or the governor's last tier): nothing is drawn again and no
// animation loop runs. A tile wholly behind photographs is not redrawn. The gutters between photographs are closed
// with flat dark strips in the page's own flow (the `mask` option), so no slice of a window shows between two frames.
//
// Debug: ?t=12.5 pins the clock; ?photo=<id> pins the sun to that photograph's; ?still=0|1 overrides the stillness;
// ?tier=0..4 (the governor's); ?view=bearing,r,z,yaw,pitch,focal,cx,cy tries another view (metres and degrees; empty
// keeps a value); ?light=windows,thrownBack,shaftGlow,floor and ?gain= scale the light.
import { governor } from '../../../components/room/governor';
import { COPY_FS, GROUND_FS, MIX_FS, MOTE_FS, MOTE_VS, QUAD_VS, SHADOW_FS } from './_shafts-glsl';
import { AXIS_TURN, FRIEZE, RAD, WIN, setView, axes, beamPoint, beams, eye, frame, landingWords, project, travel, windowBearing, type Beam, type Frame } from './_shafts-data';
import type { LightContext, LightHandle } from './_light';
import { announce, lite } from './_titles';

export interface ShaftsRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface ShaftsSun {
  /** degrees clockwise from true north */
  azimuth: number;
  /** degrees above the horizon */
  altitude: number;
}
export interface ShaftsOptions {
  photo: () => string | null | undefined;
  suns: Readonly<Record<string, ShaftsSun>>;
  stillness: () => number;
  clear: () => ShaftsRect[];
  extent: () => { top: number; bottom: number };
  rail?: () => number;
  /**
   * Where the gutters between photographs are closed: an element that scrolls with the page, is positioned and makes
   * its own stacking context (z-index 0 will do), and holds the photographs. Flat dark strips are laid in it under
   * the photographs, exactly over each 12 px gutter, so no slice of a bright window shows between two photographs.
   */
  mask?: () => HTMLElement | null;
  /** 0 to 1: how far the sun's light has come on. The beams come on one after another, the nearest the sun first,
   *  each with its dust, its landing's thrown-back light and the gold that answers it. Default 1. */
  arrive?: () => number;
  /** True while the clock should wait and no loop should run, without the room being told it is still. */
  hold?: () => boolean;
  /** False: the ground is not clipped to `extent` (whoever mounts it covers or fades it). Default true. */
  clip?: boolean;
  feedGovernor?: boolean;
  reducedMotion?: boolean;
}
export interface ShaftsHandle {
  relayout(): void;
  info(): Record<string, unknown>;
  /** true while the dust is stopped */
  still(): boolean;
  destroy(): void;
}

/** At most this many pixels in any one canvas. */
const CANVAS_PX = 2.5e6;
/** Seconds the sun takes to move from one photograph's place to the next. */
const SUN_EASE = 7;
/** The clock's reading when the page opens (and under reduced motion): a composed frame. */
const T0 = 41.0;
/** The ground's own dark: the box behind the tiles and the strips that close the gutters. */
const DARK = '#060504';
const MOTES = [36000, 36000, 18000, 18000, 18000];
const GLINTS = [9000, 9000, 5000, 5000, 5000];

let stillNow = false;
/** True while the dome's light is stopped (21 April): other layers of the room hold still with it. */
export const shaftsStill = (): boolean => stillNow;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shafts shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`shafts program: ${gl.getProgramInfoLog(p)}`);
  return p;
}
const uniforms = (gl: WebGL2RenderingContext, p: WebGLProgram) => {
  const cache = new Map<string, WebGLUniformLocation | null>();
  return (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name)!;
  };
};
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What the shaders need of the sun at one place: the four windows nearest it, each in its own slot. */
interface SunState {
  azimuth: number;
  altitude: number;
  d: [number, number, number];
  slots: (Beam | null)[];
  rect: Float32Array;
  geo: Float32Array;
  k: Float32Array;
  mid: Float32Array;
}
function sunState(azimuth: number, altitude: number): SunState {
  const d = travel(azimuth, altitude);
  const all = beams(azimuth, altitude);
  const near = [...all].sort((a, b) => Math.abs(a.off) - Math.abs(b.off)).slice(0, 4);
  const slots: (Beam | null)[] = [null, null, null, null];
  for (const b of near) slots[b.k % 4] = b;
  const rect = new Float32Array(16);
  const geo = new Float32Array(16);
  const k = new Float32Array(16);
  const mid = new Float32Array(12);
  const ta = Math.tan(altitude * RAD);
  slots.forEach((b, i) => {
    if (!b) return;
    const bearing = windowBearing(b.k) * RAD;
    const er = [Math.sin(bearing), Math.cos(bearing)];
    const et = [Math.cos(bearing), -Math.sin(bearing)];
    const on = b.area > 0;
    const u0 = on ? b.u0 : -0.01;
    const u1 = on ? b.u1 : 0.01;
    const h0 = on ? b.h0 : 62;
    const h1 = on ? b.h1 : 62.02;
    rect.set([u0, u1, h0, h1], i * 4);
    const usable = Math.abs(b.off) < 75 && altitude > 1;
    geo.set([bearing, usable ? Math.tan(b.off * RAD) : 0, usable ? ta / Math.cos(b.off * RAD) : 0, on ? 1 : 0], i * 4);
    const der = d[0] * er[0] + d[1] * er[1];
    const det = d[0] * et[0] + d[1] * et[1];
    const dxy = Math.hypot(d[0], d[1]);
    k.set([Math.abs(der) / Math.max(1e-4, dxy), Math.abs(der) / Math.max(1e-4, Math.sqrt(1 - det * det)), b.k, 150], i * 4);
    const um = (u0 + u1) / 2;
    mid.set([WIN.inner * er[0] + um * et[0], WIN.inner * er[1] + um * et[1], (h0 + h1) / 2], i * 3);
  });
  return { azimuth, altitude, d, slots, rect, geo, k, mid };
}

export function mountShafts(host: HTMLElement, o: ShaftsOptions): ShaftsHandle {
  const query = new URLSearchParams(location.search);
  const num = (name: string) => (query.get(name) !== null && Number.isFinite(Number(query.get(name))) ? Number(query.get(name)) : null);
  const pinT = num('t');
  const pinStill = num('still');
  const pinPhoto = query.get('photo');
  const list = (name: string, d: number[]) => (query.get(name) ? query.get(name)!.split(',').map((x, i) => (x === '' || !Number.isFinite(Number(x)) ? d[i] : Number(x))) : d);
  const LIGHT = list('light', [0.11, 2.2, 0.3, 0.0]);
  const GAIN = num('gain') ?? 1.0;
  if (query.get('view')) setView(query.get('view')!.split(',').map((x) => (x === '' ? NaN : Number(x))));
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();
  const off = (why: string): ShaftsHandle => {
    host.dataset.shafts = why;
    return { relayout() {}, info: () => ({ off: why }), still: () => false, destroy() {} };
  };
  if (typeof OffscreenCanvas === 'undefined') return off('no-offscreen');
  const gc = new OffscreenCanvas(4, 4);
  const made = gc.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
  if (!made) return off('no-webgl2');
  const gl: WebGL2RenderingContext = made;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return off('no-float-target');

  let groundP: WebGLProgram, shadowP: WebGLProgram, moteP: WebGLProgram, copyP: WebGLProgram, mixP: WebGLProgram;
  try {
    groundP = program(gl, QUAD_VS, GROUND_FS);
    shadowP = program(gl, QUAD_VS, SHADOW_FS);
    moteP = program(gl, MOTE_VS, MOTE_FS);
    copyP = program(gl, QUAD_VS, COPY_FS);
    mixP = program(gl, QUAD_VS, MIX_FS);
  } catch (e) {
    console.error(e);
    return off('shader');
  }
  const gu = uniforms(gl, groundP);
  const su = uniforms(gl, shadowP);
  const mu = uniforms(gl, moteP);
  const cu = uniforms(gl, copyP);
  const xu = uniforms(gl, mixP);

  const quad = gl.createVertexArray()!;
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const target = (w: number, h: number, float: boolean, linear: boolean) => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, w, h };
  };
  type Target = ReturnType<typeof target>;
  const dropTarget = (t: Target | null) => {
    if (!t) return;
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
  };
  gl.getExtension('OES_texture_float_linear');
  gl.getExtension('OES_texture_half_float_linear');
  const shadow = target(256, 64, true, true);
  let friezeInk: Uint8ClampedArray | null = null;
  // the frieze's inscription, drawn once round a strip (source 7 in _shafts-data.ts): letters 1, ground 0
  const textTex = gl.createTexture()!;
  {
    const tc = new OffscreenCanvas(4096, 64);
    const tx = tc.getContext('2d')!;
    tx.fillStyle = '#000';
    tx.fillRect(0, 0, 4096, 64);
    tx.fillStyle = '#fff';
    tx.textAlign = 'center';
    tx.textBaseline = 'alphabetic';
    tx.font = '500 44px "Trajan Pro", "Cinzel", "Optima", "Palatino Linotype", Palatino, "Times New Roman", serif';
    const chars = [...FRIEZE];
    // the texture's foot is the frieze's foot (rows are flipped on upload)
    chars.forEach((ch, i) => tx.fillText(ch, ((i + 0.5) / chars.length) * 4096, 47));
    friezeInk = tx.getImageData(0, 0, 4096, 64).data;
    gl.bindTexture(gl.TEXTURE_2D, textTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, tc);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  let lowT: Target | null = null; // the whole ground at half size: shown until a tile's own is drawn, and while the sun moves
  let depthT: Target | null = null; // distance to stone, half size: what hides a mote
  let sunT: Target | null = null; // what the sun adds, half size, linear: laid over each tile's own stone while the sun moves
  let lowIs: 'all' | 'sun' = 'all'; // which half-size frame is current

  // ---- the page's canvases: tiles over the window
  const box = document.createElement('div');
  // (with clip off, whoever mounts it may fade the whole ground: then no flat dark stands behind the tiles, since
  // Chrome keeps a background opaque under an ancestor's opacity when its children are canvases of their own layers)
  box.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;' + (o.clip === false ? '' : 'background:' + DARK + ';');
  host.appendChild(box);
  interface Tile {
    c: HTMLCanvasElement;
    ctx: ImageBitmapRenderingContext;
    x: number;
    y: number;
    w: number;
    h: number;
    /** its ground, and whether that is drawn for the sun as it stands */
    own: Target;
    baked: boolean;
    /** its stone as the sun does not change it (linear), and whether that is drawn: once per size */
    base: Target;
    based: boolean;
    /** nothing has changed in it since it was last handed over */
    fresh: boolean;
  }
  let tiles: Tile[] = [];

  // ---- state
  let W = 0;
  let H = 0;
  let tw = 4; // the offscreen canvas, and every tile's pixels
  let th = 4;
  let mpx = 1; // canvas px per css px
  let f: Frame = frame(2000, 1200, 340);
  let rects: ShaftsRect[] = [];
  let ext = { top: 0, bottom: 0 };
  let lastTier = gov.tier;
  let destroyed = false;

  const e = eye();
  const ax = axes();

  // the sun: where it is, where it is going
  const sunOf = (id: string | null | undefined): ShaftsSun | null => (id && o.suns[id]) || null;
  const firstSun = sunOf(pinPhoto) ?? sunOf(o.photo()) ?? Object.values(o.suns)[0] ?? { azimuth: 123.2, altitude: 43.7 };
  let sunFrom: ShaftsSun = firstSun;
  let sunTo: ShaftsSun = firstSun;
  let sunAt = 1; // 0 to 1 along the move
  let sunId = pinPhoto && o.suns[pinPhoto] ? pinPhoto : (o.photo() ?? '');
  let sun = sunState(firstSun.azimuth, firstSun.altitude);
  let landings: { k: number; area: number; where: string; at: number[] }[] = [];

  // the dust: one set per sun; two while the sun moves
  interface MoteSet {
    vao: WebGLVertexArrayObject;
    buf: WebGLBuffer;
    n: number;
    amount: number;
    goal: number;
  }
  let sets: MoteSet[] = [];
  let glints: MoteSet | null = null;

  // the clock: its own, slowed to nothing by the stillness
  let T = pinT ?? T0;
  let k = 0; // stillness, 0 to 1
  const reduced = () => o.reducedMotion === true || (o.reducedMotion === undefined && rmQuery.matches) || gov.tier >= 4;
  const stillness = () => (pinStill !== null ? clamp01(pinStill) : clamp01(o.stillness()));

  // the pointer
  const ptr = { x: 0, y: 0, has: false, lx: 0, ly: 0, travel: 0, vx: 0, vy: 0, slowFor: 0, rest: 0, restX: 0, restY: 0 };
  const puffs = new Float32Array(32).fill(-1);
  const puffBorn = new Float64Array(8).fill(-1e9);
  let puffNext = 0;

  let arriveAt = o.arrive ? clamp01(o.arrive()) : 1; // how far the light has come on
  let heldNow = false;
  const onNow = new Float32Array(4);
  /** Each slot's share at this stage of the way in: the beams in order of nearness to the sun, each over a third of it. */
  const beamsOn = (st: SunState): Float32Array => {
    const live = st.slots.map((b, i) => ({ b, i })).filter((x): x is { b: Beam; i: number } => !!x.b && x.b.area > 0).sort((a, b) => Math.abs(a.b.off) - Math.abs(b.b.off));
    onNow.fill(arriveAt >= 1 ? 1 : 0);
    if (arriveAt < 1) live.forEach(({ i }, j) => (onNow[i] = smooth((arriveAt - (0.66 * j) / live.length) / 0.34)));
    return onNow;
  };

  let dirtyLow = true; // the half-size ground must be drawn again (size or sun changed)
  let dirtyDust = true;
  let bakeAt = 0; // the next band to draw of the tiles' own grounds: tile * BANDS + band
  let baseAt = 0; // the same for the tiles' sun-less stone
  const BANDS = 8;
  let counts = { frames: 0, grounds: 0, dust: 0, lastMs: 0 };

  // ---- sizes
  function size() {
    W = host.clientWidth || window.innerWidth;
    H = host.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const tier = gov.tier;
    // enough tiles to reach the screen's own pixels, each under the limit (one tile from the governor's first step down)
    const g = tier === 0 && W >= 700 && W * H * dpr * dpr > CANVAS_PX ? 2 : 1;
    mpx = Math.min(dpr, Math.sqrt((CANVAS_PX * g * g) / Math.max(1, W * H)));
    tw = Math.max(2, Math.round((W * mpx) / g));
    th = Math.max(2, Math.round((H * mpx) / g));
    mpx = (tw * g) / W;
    if (gc.width !== tw || gc.height !== th) {
      gc.width = tw;
      gc.height = th;
    }
    f = frame(W, H, Math.min(o.rail?.() ?? 0, W * 0.4));
    for (const t of tiles) {
      t.c.remove();
      dropTarget(t.own);
      dropTarget(t.base);
    }
    tiles = [];
    for (let j = 0; j < g; j++)
      for (let i = 0; i < g; i++) {
        const c = document.createElement('canvas');
        c.setAttribute('aria-hidden', 'true');
        c.dataset.shafts = 'tile';
        const w = W / g;
        const h = H / g;
        c.style.cssText = `position:absolute;display:block;pointer-events:none;left:${i * w}px;top:${j * h}px;width:${w}px;height:${h}px;`;
        box.appendChild(c);
        tiles.push({ c, ctx: c.getContext('bitmaprenderer', { alpha: false }) as ImageBitmapRenderingContext, x: i * w, y: j * h, w, h, own: target(tw, th, false, false), baked: false, base: target(tw, th, true, false), based: false, fresh: false });
      }
    dropTarget(lowT);
    dropTarget(depthT);
    dropTarget(sunT);
    sunT = target(Math.max(2, Math.round(W / 2)), Math.max(2, Math.round(H / 2)), true, true);
    baseAt = 0;
    lowIs = 'all';
    lowT = target(Math.max(2, Math.round(W / 2)), Math.max(2, Math.round(H / 2)), false, true);
    depthT = target(Math.max(2, Math.round(W / 2)), Math.max(2, Math.round(H / 2)), true, false);
    drawDepth();
    stale();
  }
  /** The ground must be drawn again: the half-size frame now, the tiles' own after it. */
  function stale() {
    dirtyLow = true;
    dirtyDust = true;
    bakeAt = 0;
    for (const t of tiles) t.baked = false;
  }

  // ---- drawing
  const beamUniforms = (u: (n: string) => WebGLUniformLocation | null, s: SunState) => {
    gl.uniform3f(u('uSun'), s.d[0], s.d[1], s.d[2]);
    gl.uniform4fv(u('uBeamRect'), s.rect);
    gl.uniform4fv(u('uBeamGeo'), s.geo);
    gl.uniform4fv(u('uBeamK'), s.k);
    gl.uniform4fv(u('uBeamOn'), beamsOn(s));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadow.tex);
    gl.uniform1i(u('uShadow'), 0);
  };

  /** How far each ray of each shaft goes before it meets stone. */
  function drawShadow(s: SunState) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
    gl.viewport(0, 0, shadow.w, shadow.h);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(shadowP);
    gl.uniform3f(su('uSun'), s.d[0], s.d[1], s.d[2]);
    gl.uniform4fv(su('uBeamRect'), s.rect);
    gl.uniform4fv(su('uBeamGeo'), s.geo);
    gl.bindVertexArray(quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** The shadow map back on this side: each slot's reaches, row by row (RGBA floats). */
  function readShadow(): Float32Array {
    const n = shadow.w * shadow.h * 4;
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
    let px = new Float32Array(n);
    if (gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.HALF_FLOAT) {
      const half = new Uint16Array(n);
      gl.readPixels(0, 0, shadow.w, shadow.h, gl.RGBA, gl.HALF_FLOAT, half);
      px = Float32Array.from(half, (v) => {
        const e = (v >> 10) & 31;
        const m = v & 1023;
        const x = e === 0 ? m * 2 ** -24 : e === 31 ? Infinity : (1 + m / 1024) * 2 ** (e - 15);
        return v & 0x8000 ? -x : x;
      });
    } else gl.readPixels(0, 0, shadow.w, shadow.h, gl.RGBA, gl.FLOAT, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return px;
  }

  /** The lens for a target: `scale` px per css px, its corner at (ox, oy) css px in the window. */
  const frameUniforms = (u: (n: string) => WebGLUniformLocation | null, scale: number, ox = 0, oy = 0) => {
    gl.uniform3f(u('uFrame'), (f.cx - ox) * scale, (f.cy - oy) * scale, f.f * scale);
    gl.uniform3f(u('uEye'), e[0], e[1], e[2]);
    gl.uniform3fv(u('uFwd'), ax.fwd);
    gl.uniform3fv(u('uRight'), ax.right);
    gl.uniform3fv(u('uUp'), ax.up);
  };

  /** Each window's place in a target and its halo, for the ground. */
  function windowsInFrame(s: SunState, scale: number, ox: number, oy: number): Float32Array {
    const out = new Float32Array(64);
    const sb = (s.azimuth + AXIS_TURN) * RAD;
    for (let n = 0; n < 16; n++) {
      const b = windowBearing(n) * RAD;
      const at = [WIN.glass * Math.sin(b), WIN.glass * Math.cos(b), 63.9];
      const p = project(at, f);
      if (!p) continue;
      // how squarely the opening faces the eye: a window seen along its own wall shows no glass
      const facing = ((at[0] - e[0]) * Math.sin(b) + (at[1] - e[1]) * Math.cos(b)) / Math.hypot(at[0] - e[0], at[1] - e[1]);
      const seen = smooth((facing - 0.42) / 0.3);
      const inFrame = p.x > -80 && p.x < W + 80 && p.y > -80 && p.y < H + 80;
      const toward = Math.pow(Math.max(0, Math.cos(b - sb)), 2);
      out.set([(p.x - ox) * scale, (p.y - oy) * scale, inFrame ? seen * (0.035 + 0.11 * toward) : 0, Math.max(14, (2.2 / p.dist) * f.f) * scale], n * 4);
    }
    return out;
  }

  /** The ground into the bound target: w by h px showing the window from (ox, oy) css px at `scale` px per css px. */
  function groundPass(s: SunState, samples: number, depth: boolean, w: number, h: number, scale: number, ox = 0, oy = 0, part = 2, useDepth = false) {
    gl.useProgram(groundP);
    gl.disable(gl.BLEND);
    gl.uniform1i(gu('uPart'), part);
    gl.uniform1i(gu('uUseDepth'), useDepth && depthT ? 1 : 0);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, useDepth && depthT ? depthT.tex : null);
    gl.uniform1i(gu('uDepthIn'), 4);
    gl.uniform2f(gu('uRes'), w, h);
    frameUniforms(gu, scale, ox, oy);
    gl.uniform1i(gu('uSamples'), samples);
    gl.uniform1i(gu('uDepth'), depth ? 1 : 0);
    gl.uniform1f(gu('uSunB'), (s.azimuth + AXIS_TURN) * RAD);
    gl.uniform3fv(gu('uBeamMid'), s.mid);
    gl.uniform4fv(gu('uWin'), windowsInFrame(s, scale, ox, oy));
    gl.uniform1f(gu('uGain'), GAIN);
    gl.uniform4fv(gu('uLight'), LIGHT);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, textTex);
    gl.uniform1i(gu('uText'), 3);
    beamUniforms(gu, s);
    gl.bindVertexArray(quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function drawDepth() {
    if (!depthT) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, depthT.fbo);
    gl.viewport(0, 0, depthT.w, depthT.h);
    gl.disable(gl.SCISSOR_TEST);
    groundPass(sun, 1, true, depthT.w, depthT.h, depthT.w / W);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** The whole ground at half size, one sample a pixel: every frame while the sun moves, once when it has changed. */
  function drawLow() {
    if (!lowT) return;
    drawShadow(sun);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lowT.fbo);
    gl.viewport(0, 0, lowT.w, lowT.h);
    gl.disable(gl.SCISSOR_TEST);
    groundPass(sun, 1, false, lowT.w, lowT.h, lowT.w / W);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const t of tiles) t.fresh = false;
    lowIs = 'all';
    counts.grounds++;
  }
  /** What the sun adds, at half size (the distance to stone taken from the dust's depth map): every frame while the sun moves. */
  function drawSun() {
    if (!sunT) return;
    drawShadow(sun);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sunT.fbo);
    gl.viewport(0, 0, sunT.w, sunT.h);
    gl.disable(gl.SCISSOR_TEST);
    groundPass(sun, 1, false, sunT.w, sunT.h, sunT.w / W, 0, 0, 1, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const t of tiles) t.fresh = false;
    lowIs = 'sun';
    counts.grounds++;
  }
  /** One band of one tile's stone as the sun does not change it. True when all are done. */
  function baseStep(): boolean {
    const n = Math.floor(baseAt / BANDS);
    const t = tiles[n];
    if (!t) return true;
    const band = baseAt % BANDS;
    const y0 = Math.floor((th * band) / BANDS);
    const y1 = Math.floor((th * (band + 1)) / BANDS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.base.fbo);
    gl.viewport(0, 0, tw, th);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, y0, tw, y1 - y0);
    groundPass(sun, tiles.length > 1 ? 2 : 4, false, tw, th, mpx, t.x, t.y, 0);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    baseAt++;
    if (baseAt % BANDS === 0) t.based = true;
    return baseAt >= tiles.length * BANDS;
  }
  /** One band of one tile's own ground (two samples a canvas pixel; four where one tile is the whole window). True when all are done. */
  function bakeStep(): boolean {
    const n = Math.floor(bakeAt / BANDS);
    const t = tiles[n];
    if (!t) return true;
    const band = bakeAt % BANDS;
    const y0 = Math.floor((th * band) / BANDS);
    const y1 = Math.floor((th * (band + 1)) / BANDS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.own.fbo);
    gl.viewport(0, 0, tw, th);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, y0, tw, y1 - y0);
    groundPass(sun, tiles.length > 1 ? 2 : 4, false, tw, th, mpx, t.x, t.y);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    bakeAt++;
    if (bakeAt % BANDS === 0) {
      t.baked = true;
      t.fresh = false;
      counts.grounds++;
    }
    return bakeAt >= tiles.length * BANDS;
  }

  /** The dust for one sun: homes scattered through and round its shafts, from the window to the landing. */
  function makeMotes(s: SunState, reach: Float32Array): MoteSet {
    const n = MOTES[Math.min(4, Math.max(gov.tier, lite() ? 2 : 0))]; // a phone: the dust of the lower tiers
    const data = new Float32Array(n * 7);
    const r = rng(Math.round(s.azimuth * 100) * 7919 + Math.round(s.altitude * 100));
    const live = s.slots.map((b, i) => ({ b, i })).filter((x): x is { b: Beam; i: number } => !!x.b && x.b.area > 0);
    const reachAt = (i: number, tu: number, th2: number) => reach[(Math.min(63, Math.floor(th2 * 64)) * shadow.w + i * 64 + Math.min(63, Math.floor(tu * 64))) * 4];
    // each shaft's stretch that falls inside the frame (and a little beyond): the dust is scattered there
    const spans = live.map(({ b, i }) => {
      const far = Math.max(reachAt(i, 0.1, 0.1), reachAt(i, 0.9, 0.9), reachAt(i, 0.5, 0.5)) + 1;
      let from = Infinity;
      let to = -Infinity;
      for (let d = 0; d <= far; d += 1) {
        const q = project(beamPoint(b.k, (b.u0 + b.u1) / 2, (b.h0 + b.h1) / 2, d, s.d), f);
        if (q && q.x > -160 && q.x < W + 160 && q.y > -160 && q.y < H + 160) {
          from = Math.min(from, d);
          to = Math.max(to, d);
        }
      }
      return to < from ? null : { from: Math.max(0, from - 3), to: Math.min(far, to + 3) };
    });
    const weights = live.map(({ b }, j) => (spans[j] ? (b.u1 - b.u0 + 1.6) * (b.h1 - b.h0 + 1.6) * (spans[j]!.to - spans[j]!.from) : 0));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let at = 0;
    live.forEach(({ b }, j) => {
      const span = spans[j];
      if (!span) return;
      const count = Math.min(n - at, Math.round((n * weights[j]) / total));
      for (let m = 0; m < count; m++, at++) {
        const u = b.u0 - 0.8 + r() * (b.u1 - b.u0 + 1.6);
        const h = b.h0 - 0.8 + r() * (b.h1 - b.h0 + 1.6);
        const p = beamPoint(b.k, u, h, span.from + Math.pow(r(), 1.6) * (span.to - span.from), s.d); // denser toward the window
        data.set([p[0], p[1], p[2], r(), r(), r(), r()], at * 7);
      }
    });
    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
    return { vao, buf, n: at, amount: 0, goal: 1 };
  }
  /** The glints: points fixed on the frieze's gold ground (never on a letter) and on the pendentives' mosaic. */
  function makeGlints(): MoteSet {
    const n = GLINTS[Math.min(4, gov.tier)];
    const data = new Float32Array(n * 7);
    const r = rng(20250414);
    let at = 0;
    for (let guard = 0; at < n && guard < n * 40; guard++) {
      let p: [number, number, number];
      if (r() < 0.45) {
        const a = r() * Math.PI * 2;
        const v = 0.04 + 0.92 * r();
        if (friezeInk) {
          const px = Math.min(4095, Math.floor((a / (Math.PI * 2)) * 4096));
          const py = Math.min(63, Math.floor((1 - v) * 64));
          if (friezeInk[(py * 4096 + px) * 4] > 40) continue;
        }
        p = [20.81 * Math.sin(a), 20.81 * Math.cos(a), 49.12 + 1.83 * v];
      } else {
        // the pendentives: the sphere of the header (centre 33.6 m up on the axis, radius 24.74 m) inside the octagon
        const a = r() * Math.PI * 2;
        const z = 33.9 + r() * 12.9;
        const rr = Math.sqrt(Math.max(0, 24.74 * 24.74 - (z - 33.6) * (z - 33.6))) - 0.03;
        const x = rr * Math.sin(a);
        const y = rr * Math.cos(a);
        if (Math.max(Math.abs(x), Math.abs(y)) > 20.75 || (Math.abs(x) + Math.abs(y)) * Math.SQRT1_2 > 23.35) continue;
        // not in a roundel's field
        const da = ((((a - Math.PI / 4) % (Math.PI / 2)) + Math.PI / 2 + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4;
        if (Math.hypot((rr * Math.sin(da)) / 3.6, (z - 41) / 5.3) < 1.0) continue;
        p = [x, y, z];
      }
      data.set([p[0], p[1], p[2], r(), r(), r(), r()], at * 7);
      at++;
    }
    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
    return { vao, buf, n: at, amount: 1, goal: 1 };
  }
  const dropSet = (s: MoteSet) => {
    gl.deleteVertexArray(s.vao);
    gl.deleteBuffer(s.buf);
  };

  /** Point the sun at a photograph's minute: the shafts' reach there, where they land, and its dust. */
  function aim(to: ShaftsSun, jump: boolean) {
    const goal = sunState(to.azimuth, to.altitude);
    drawShadow(goal);
    const reach = readShadow();
    landings = goal.slots.flatMap((b, i) => {
      if (!b || b.area <= 0) return [];
      const s = reach[(32 * shadow.w + i * 64 + 32) * 4];
      const at = beamPoint(b.k, (b.u0 + b.u1) / 2, (b.h0 + b.h1) / 2, s, goal.d);
      return [{ k: b.k, area: Math.round(b.area * 10) / 10, where: landingWords(at), at: at.map((v) => Math.round(v * 10) / 10) }];
    });
    const set = makeMotes(goal, reach);
    for (const s of sets) s.goal = 0;
    sets.push(set);
    if (jump) {
      for (const s of sets.splice(0, sets.length - 1)) dropSet(s);
      set.amount = 1;
      sunFrom = sunTo = to;
      sunAt = 1;
      sun = goal;
    } else {
      sunFrom = { azimuth: sun.azimuth, altitude: sun.altitude };
      sunTo = to;
      sunAt = 0;
    }
    stale();
  }

  /** Each tile: its ground copied across, the dust over it, and the result handed to its canvas. */
  function drawTiles() {
    if (!depthT || !lowT) return;
    gl.useProgram(moteP);
    beamUniforms(mu, sun);
    gl.uniform1f(mu('uTime'), T);
    frameUniforms(mu, 1);
    gl.uniform2f(mu('uView'), W, H);
    gl.uniform1f(mu('uPx'), mpx);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, depthT.tex);
    gl.uniform1i(mu('uDepthTex'), 1);
    for (let j = 0; j < 8; j++) puffs[j * 4 + 2] = puffBorn[j] < -1e8 ? -1 : T - puffBorn[j];
    gl.uniform4fv(mu('uPuff'), puffs);
    gl.uniform4f(mu('uRest'), ptr.restX, ptr.restY, ptr.rest, 130);
    gl.uniform1f(mu('uStir'), k >= 1 ? 0 : 1);
    const scrollY = window.scrollY;
    const moving = k < 1 && !reduced();
    gl.disable(gl.SCISSOR_TEST);
    for (const t of tiles) {
      // a tile wholly behind photographs is left as it is while the dust moves (it is drawn again as it comes out)
      let covered = false;
      if (moving && t.fresh)
        for (const rc of rects) {
          if (rc.left - 12 <= t.x && rc.right + 12 >= t.x + t.w && rc.top - scrollY <= t.y && rc.bottom - scrollY >= t.y + t.h) {
            covered = true;
            break;
          }
        }
      if (covered) continue;
      if (t.fresh && !dirtyDust) continue;
      // the ground: the tile's own, or its part of the half-size frame (drawn, not blitted: the first draw into a
      // canvas just handed over is what clears it)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, tw, th);
      gl.disable(gl.BLEND);
      if (!t.baked && lowIs === 'sun' && t.based && sunT) {
        gl.useProgram(mixP);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, t.base.tex);
        gl.uniform1i(xu('uBase'), 2);
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, sunT.tex);
        gl.uniform1i(xu('uSunTex'), 5);
        gl.uniform2f(xu('uRes'), tw, th);
        gl.uniform1f(xu('uGain'), GAIN);
        gl.uniform4f(xu('uPart'), t.x / W, 1 - (t.y + t.h) / H, (t.x + t.w) / W, 1 - t.y / H);
      } else {
        gl.useProgram(copyP);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, t.baked ? t.own.tex : lowT.tex);
        gl.uniform1i(cu('uTex'), 2);
        gl.uniform2f(cu('uRes'), tw, th);
        if (t.baked) gl.uniform4f(cu('uPart'), 0, 0, 1, 1);
        else gl.uniform4f(cu('uPart'), t.x / W, 1 - (t.y + t.h) / H, (t.x + t.w) / W, 1 - t.y / H);
      }
      gl.bindVertexArray(quad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.useProgram(moteP);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform4f(mu('uTile'), t.x, t.y, t.w, t.h);
      gl.uniform1f(mu('uKind'), 0);
      for (const s of sets) {
        if (s.amount <= 0.001) continue;
        gl.uniform1f(mu('uAmount'), s.amount);
        gl.bindVertexArray(s.vao);
        gl.drawArrays(gl.POINTS, 0, s.n);
      }
      if (glints) {
        gl.uniform1f(mu('uKind'), 1);
        gl.uniform1f(mu('uAmount'), 1);
        gl.bindVertexArray(glints.vao);
        gl.drawArrays(gl.POINTS, 0, glints.n);
      }
      gl.disable(gl.BLEND);
      t.ctx.transferFromImageBitmap(gc.transferToImageBitmap());
      t.fresh = true;
    }
    gl.bindVertexArray(null);
    counts.dust++;
  }

  // ---- the pointer: stirs the dust where the ground shows, never over a photograph, never once stopped
  const overPhoto = (x: number, y: number) => {
    const sy = window.scrollY;
    for (const rc of rects) if (x >= rc.left && x <= rc.right && y >= rc.top - sy && y <= rc.bottom - sy) return true;
    return false;
  };
  const onMove = (ev: PointerEvent) => {
    if (ev.pointerType === 'touch') return;
    const r = host.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    if (k >= 1 || heldNow || reduced() || !onScreen || overPhoto(ev.clientX, ev.clientY + 0)) {
      ptr.has = false;
      return;
    }
    if (!ptr.has) {
      ptr.has = true;
      ptr.lx = x;
      ptr.ly = y;
      ptr.travel = 0;
    }
    const dx = x - ptr.lx;
    const dy = y - ptr.ly;
    ptr.travel += Math.hypot(dx, dy);
    if (ptr.travel > 44) {
      // a new stir where the pointer is, turning the way the pointer bends
      const cross = ptr.vx * dy - ptr.vy * dx;
      const turn = (cross >= 0 ? 1 : -1) * Math.min(1, 0.45 + Math.hypot(dx, dy) / 60) * (1 - smooth(k));
      puffs.set([x, y, 0, turn], puffNext * 4);
      puffBorn[puffNext] = T;
      puffNext = (puffNext + 1) % 8;
      ptr.travel = 0;
    }
    ptr.vx = dx;
    ptr.vy = dy;
    ptr.lx = x;
    ptr.ly = y;
    ptr.x = x;
    ptr.y = y;
    ptr.slowFor = 0;
    request();
  };
  const onLeave = () => {
    ptr.has = false;
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);

  // ---- the loop
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let onScreen = false;
  let shown = true;
  let clip = '';
  function request() {
    if (!raf && !destroyed) raf = requestAnimationFrame(tick);
  }
  const setStill = (on: boolean) => {
    if (stillNow === on && host.dataset.still === String(on)) return;
    stillNow = on;
    host.dataset.still = String(on);
    window.dispatchEvent(new CustomEvent('holy-cities:still', { detail: { still: on } }));
  };

  function tick(now: number) {
    raf = 0;
    if (destroyed) return;
    const scrollY = window.scrollY;
    onScreen = scrollY + H > ext.top && scrollY < ext.bottom && !document.hidden;
    if (onScreen !== shown) {
      shown = onScreen;
      box.style.visibility = onScreen ? '' : 'hidden';
    }
    if (!onScreen) {
      last = 0;
      return;
    }
    // the ground keeps to its stretch of the page
    const top = Math.max(0, ext.top - scrollY);
    const bottom = Math.max(0, scrollY + H - ext.bottom);
    const c = o.clip !== false && (top > 0 || bottom > 0) ? `inset(${top}px 0 ${bottom}px 0)` : '';
    if (c !== clip) box.style.clipPath = clip = c;

    const dtMs = last ? now - last : 16.7;
    last = now;
    const dt = Math.min(0.05, dtMs / 1000);
    const isReduced = reduced();
    k = isReduced ? 1 : stillness();
    setStill(stillness() >= 1);
    heldNow = !isReduced && o.hold?.() === true;
    const rate = pinT !== null || heldNow ? 0 : 1 - smooth(k);
    if (o.feedGovernor && rate > 0) gov.frame(dtMs, now);
    if (gov.tier !== lastTier) {
      lastTier = gov.tier;
      size();
      const cur = sets[sets.length - 1];
      if (cur && cur.n !== MOTES[Math.min(4, Math.max(gov.tier, lite() ? 2 : 0))]) aim(sunTo, true);
    }

    // the sun follows the photograph in view, on its own clock; once stopped it is simply there
    const want = pinPhoto && o.suns[pinPhoto] ? pinPhoto : (o.photo() ?? '');
    if (want !== sunId && o.suns[want]) {
      sunId = want;
      const to = o.suns[want];
      if (to.azimuth !== sunTo.azimuth || to.altitude !== sunTo.altitude) aim(to, rate <= 0 || counts.frames === 0);
    }
    let sunMoving = false;
    if (sunAt < 1) {
      sunAt = rate <= 0 ? 1 : Math.min(1, sunAt + dt / SUN_EASE);
      const s = smooth(sunAt);
      sun = sunState(sunFrom.azimuth + (sunTo.azimuth - sunFrom.azimuth) * s, sunFrom.altitude + (sunTo.altitude - sunFrom.altitude) * s);
      for (const set of sets) set.amount = set.goal > 0 ? s : 1 - s;
      if (sunAt >= 1) {
        for (const set of sets.splice(0, sets.length - 1)) dropSet(set);
        sets[0].amount = 1;
        stale();
      } else sunMoving = true;
      dirtyDust = true;
    }
    // the way in: the light coming on is drawn as the sun's moving is (the stone kept, the sun's part again)
    const arriving = o.arrive ? clamp01(o.arrive()) : 1;
    if (arriving !== arriveAt) {
      arriveAt = arriving;
      stale();
      sunMoving = true;
    }

    // the ground: the half-size frame at once, then the tiles' own, two bands a frame
    if (sunMoving || dirtyLow) {
      // with every tile's own stone in hand only the sun's part is drawn again (the stone stays sharp); before
      // that, the whole ground at half size
      if (tiles.length && tiles.every((t) => t.based)) drawSun();
      else drawLow();
      dirtyLow = false;
      dirtyDust = true;
    }
    let baking = false;
    if (!sunMoving) {
      const all = tiles.length * BANDS;
      if (bakeAt < all) {
        if (!bakeStep()) bakeStep();
        if (tiles.some((t) => !t.fresh)) dirtyDust = true;
      } else if (baseAt < all) {
        if (!baseStep()) baseStep();
      }
      baking = bakeAt < all || baseAt < all;
    }

    // the clock and the pointer
    const tier3 = (gov.tier === 3 || lite()) && now - lastDraw < 30; // (a phone too: thirty frames a second)
    if (rate > 0) {
      T += dt * rate;
      const speed = Math.hypot(ptr.vx, ptr.vy) / Math.max(dt, 0.001);
      ptr.vx *= 0.6;
      ptr.vy *= 0.6;
      ptr.slowFor = ptr.has && speed < 30 ? ptr.slowFor + dt : 0;
      const settle = ptr.has && ptr.slowFor > 0.2 ? 1 : 0;
      if (settle) {
        ptr.restX += (ptr.x - ptr.restX) * Math.min(1, dt * 6);
        ptr.restY += (ptr.y - ptr.restY) * Math.min(1, dt * 6);
        if (ptr.rest < 0.02) {
          ptr.restX = ptr.x;
          ptr.restY = ptr.y;
        }
      }
      ptr.rest += (settle - ptr.rest) * Math.min(1, dt * (settle ? 1.6 : 1.1));
      dirtyDust = true;
    }
    if ((dirtyDust || tiles.some((t) => !t.fresh)) && !tier3) {
      const started = performance.now();
      drawTiles();
      counts.lastMs = performance.now() - started;
      dirtyDust = false;
      lastDraw = now;
    }
    counts.frames++;
    if (rate > 0 || sunMoving || baking || dirtyLow || dirtyDust) request();
    else last = 0;
  }

  // ---- the gutters between photographs: closed with the ground's own dark, in the page's flow (so they scroll
  // with the photographs, not a frame behind them)
  let fills: HTMLElement[] = [];
  function gutters() {
    for (const el of fills) el.remove();
    fills = [];
    const into = o.mask?.();
    if (!into || !rects.length) return;
    const base = into.getBoundingClientRect();
    const ox = base.left + window.scrollX;
    const oy = base.top + window.scrollY;
    const put = (l: number, t: number, r: number, b: number) => {
      if (r - l < 0.5 || b - t < 0.5) return;
      const el = document.createElement('div');
      el.setAttribute('aria-hidden', 'true');
      el.dataset.shafts = 'gutter';
      el.style.cssText = `position:absolute;z-index:-1;pointer-events:none;background:${DARK};left:${l - ox}px;top:${t - oy}px;width:${r - l}px;height:${b - t}px;`;
      into.appendChild(el);
      fills.push(el);
    };
    // rows: photographs whose tops agree
    const rows: ShaftsRect[][] = [];
    for (const rc of [...rects].sort((a, b) => a.top - b.top || a.left - b.left)) {
      const row = rows.find((q) => Math.abs(q[0].top - rc.top) < 3);
      if (row) row.push(rc);
      else rows.push([rc]);
    }
    rows.forEach((row, i) => {
      for (let j = 1; j < row.length; j++) if (row[j].left - row[j - 1].right < 40) put(row[j - 1].right, Math.min(row[j - 1].top, row[j].top), row[j].left, Math.max(row[j - 1].bottom, row[j].bottom));
      const next = rows[i + 1];
      if (!next) return;
      const bottom = Math.max(...row.map((q) => q.bottom));
      const top = Math.min(...next.map((q) => q.top));
      if (top - bottom < 40) put(Math.min(row[0].left, next[0].left), bottom, Math.max(row[row.length - 1].right, next[next.length - 1].right), top);
    });
  }

  function relayout() {
    rects = o.clear();
    ext = o.extent();
    gutters();
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    if (w !== W || h !== H || !lowT) {
      size();
      if (sets.length) aim(sunTo, true); // the dust is scattered where the shafts cross this frame
    }
    request();
  }
  const onScroll = () => request();
  const onVisible = () => {
    last = 0;
    request();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', relayout);
  document.addEventListener('visibilitychange', onVisible);
  rmQuery.addEventListener('change', onVisible);
  gc.addEventListener('webglcontextlost', (ev) => ev.preventDefault());

  rects = o.clear();
  ext = o.extent();
  gutters();
  size();
  glints = makeGlints();
  aim(firstSun, true);
  host.dataset.shafts = 'on';
  setStill(stillness() >= 1);
  request();

  return {
    relayout,
    still: () => stillNow,
    info: () => ({
      onScreen,
      still: stillNow,
      stillness: k,
      held: heldNow,
      arrive: arriveAt,
      looping: raf !== 0,
      clock: T,
      tier: gov.tier,
      sun: { id: sunId, azimuth: sun.azimuth, altitude: sun.altitude, moving: sunAt < 1 },
      beams: landings,
      frame: f,
      canvases: tiles.map((t) => ({ w: tw, h: th, mp: (tw * th) / 1e6, pxPerCss: mpx, ownGround: t.baked, ownStone: t.based })),
      motes: sets.map((s) => s.n),
      groundPending: bakeAt < tiles.length * BANDS,
      counts,
    }),
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', relayout);
      document.removeEventListener('visibilitychange', onVisible);
      rmQuery.removeEventListener('change', onVisible);
      for (const s of sets) dropSet(s);
      if (glints) dropSet(glints);
      for (const el of fills) el.remove();
      for (const t of tiles) {
        dropTarget(t.own);
        dropTarget(t.base);
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      box.remove();
      setStill(false);
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * THE WAY IN, by s = how far the top of its track (the gap before #st-peters-dome) has come up from the window's
 * foot, in screens (the track is SHAFTS_SCREENS long; the dome's first row meets the window's foot at its end):
 *   0.3 to 1.2   the door's jamb comes across the window from the right, and the square goes behind it: beyond its
 *                edge is the dark of the basilica with the drum's windows already bright in it, high up; before
 *                it, its shadow lies on Palm Sunday's paving and last fronds, which dim (the room's dark inks still
 *                read on them: the rail's column is the last strip of the square)
 *   1.2          through the door: the edge has reached the rail's column and crosses it at once, on its own clock;
 *                under that the room changes to its light inks, once (the scene watches the room's inks and closes
 *                with them, so the two cannot disagree)
 *   1.2 to 1.38  the last of the square goes under the dark (the palms' ground lets go: FOOT_FADE in _palms.ts);
 *                until then this scene's clock waits, so only one of the two is moving
 *   0.78 to 1.15 the first shaft comes on behind the jamb, so one shaft and its dust stand in the dark as the door is passed
 *   1.4 to 2.2   the other shafts come on through the dust one after another, each with the light it throws back on the gold
 *   1.55 to 2.13 the title, on the dark of the drum's wall under the windows
 *   to the end   the scene alone
 */
export const SHAFTS_SCREENS = 3.75;
const S_JAMB: [number, number] = [0.3, 1.2];
const S_DOOR = 1.2;
const S_INSIDE: [number, number] = [1.2, 1.38];
const S_LIGHT: [number, number] = [1.4, 2.2];
const S_TITLE: [number, number] = [1.55, 2.13];
const TITLE_FADE = 0.08;
/** How much the whole square dims as the door nears (the dark inks must still read on it). */
const DIM = 0.22;
/** The jamb's shadow on the square before its edge: this share of the window's width at the most. */
const SHADOW_W = 0.3;
/** The edge's last step, across the rail's column, in ms, on its own clock (under reduced motion: at once). */
const DOOR_MS = 180;
/** PLACEHOLDER (Florence's passage is to come): the still light fades to the room's dark over this stretch of the
 *  plain gap after 21 April, in screens of that gap risen from the window's foot. */
const OUT_FADE: [number, number] = [0.5, 1.2];

const ss = (a: number, b: number, x: number) => smooth((x - a) / (b - a));

/**
 * The dome's ground in the room (_light.ts): the way in from Palm Sunday in the gap before #st-peters-dome, the light
 * behind the dome's rows (the sun at each active photograph's minute, from the sundial's rows: the room's one sun
 * table, already on the page as JSON), and the same light stopped for 21 April: the dust eases to a stop as that
 * section's label rises to the middle of the window, stays stopped to the section's end, and fades in the gap after it.
 */
export function shaftsGround(ctx: LightContext): LightHandle {
  const start = ctx.section('st-peters-dome');
  const stop = ctx.section('april-21');
  const raw = ctx.room.querySelector('[data-sd-rows]')?.textContent;
  const gap = start?.previousElementSibling as HTMLElement | null;
  if (!start || !stop || !raw || !gap || !gap.matches('[data-ground-gap]')) return { relayout() {}, destroy() {} };
  const said = announce(gap.querySelector<HTMLElement>('[data-hc-title]')); // its opacity is _titles.ts's
  const out = stop.querySelector<HTMLElement>('[data-hc-out]');
  const column = ctx.room.querySelector<HTMLElement>('.scroll');
  const dial = ctx.room.querySelector<HTMLElement>('[data-sundial]');
  const label = stop.querySelector<HTMLElement>('.visit__label');
  const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const suns: Record<string, ShaftsSun> = {};
  const stillRow: Record<string, boolean> = {};
  for (const r of JSON.parse(raw) as { id: string; azimuth: number; altitude: number; still: boolean }[]) {
    suns[r.id] = { azimuth: r.azimuth, altitude: r.altitude };
    stillRow[r.id] = r.still;
  }
  const domeIds = new Set([...start.querySelectorAll<HTMLElement>('figure[data-photo]')].map((f) => f.dataset.photo ?? ''));
  const first = [...domeIds][0] ?? '';
  const firstStill = [...stop.querySelectorAll<HTMLElement>('figure[data-photo]')][0]?.dataset.photo ?? '';
  let lastDome = first;

  // the jamb's shadow on the square (over the palms' ground) and the scene's own box, cut at the jamb's edge
  const shade = document.createElement('div');
  const stops = [[0, 1], [0.2, 0.74], [0.45, 0.4], [0.7, 0.15], [1, 0]].map(([at, k]) => `rgba(6,5,4,${k.toFixed(3)}) ${(at * 100).toFixed(0)}%`);
  shade.style.cssText = `position:absolute;top:0;bottom:0;left:0;width:0;pointer-events:none;display:none;background:linear-gradient(to left, ${stops.join(', ')});`;
  const inner = document.createElement('div');
  inner.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
  ctx.host.append(shade, inner);

  // a photograph's box where the page lays it out, document px: not where it is drawn while it arrives (the room
  // brings a photograph up from 28 px lower, and a box read then would put the gutters' strips 28 px low for good)
  const frames = [...start.querySelectorAll<HTMLElement>('figure[data-photo] .photo__frame'), ...stop.querySelectorAll<HTMLElement>('figure[data-photo] .photo__frame')];
  const laidOut = (el: HTMLElement): ShaftsRect => {
    let left = 0;
    let top = 0;
    for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
      left += e.offsetLeft;
      top += e.offsetTop;
    }
    return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
  };

  // the page's boxes, read when they move and never in a frame
  let geo = { gapTop: 0, G: SHAFTS_SCREENS, labelTop: 0, outTop: 0, bottom: 1, photos: [] as ShaftsRect[], rail: 0, stopX: 0, vw: 1, vh: 1 };
  const read = () => {
    const vh = window.innerHeight;
    const g = ctx.doc(gap);
    const st = ctx.doc(stop);
    geo = {
      gapTop: g.top,
      G: (g.bottom - g.top) / vh,
      labelTop: ctx.doc(label ?? stop).top,
      outTop: out ? ctx.doc(out).top : st.bottom,
      bottom: out ? ctx.doc(out).bottom : st.bottom,
      photos: frames.map(laidOut),
      // the lens stands right of the column's edge (_shafts-data.ts frame): the rail's width, or further in where the
      // column is capped and centred on a wide window (call 8c: Room.astro, --col-x)
      rail: Math.max(ctx.room.querySelector<HTMLElement>('.rail')?.getBoundingClientRect().width ?? 0, column ? column.getBoundingClientRect().left : 0),
      // where the jamb's edge waits for the door: the photographs' left edge, with the rail's column still in the square
      // (a phone has no column beside the photographs: the edge goes to the window's own)
      stopX: ctx.railText().length && column ? ctx.doc(column).left - window.scrollX + 24 : 0,
      vw: window.innerWidth,
      vh,
    };
    // where the room may change its ground and inks: at the door (ground.ts reads this off the gap; the inks flip
    // about 0.41 of the way into its 6% ease, for this day ground and a dark night ground)
    gap.dataset.swap = ((S_DOOR - 0.5) / geo.G - 0.0246).toFixed(4);
  };
  const screens = () => (window.scrollY + geo.vh - geo.gapTop) / geo.vh;
  /** 0 while 21 April's label is 1.35 screens down the window or lower, 1 once it has risen to the middle. */
  const stillness = () => clamp01((1.35 * geo.vh - (geo.labelTop - window.scrollY)) / (0.85 * geo.vh));

  let inside: boolean | null = null;
  // the sundial holds still with the light while this ground is under it (it reads data-still); otherwise it says
  // its own photograph's
  let under = true;
  let stopped = false;
  const dialStill = () => {
    if (!dial) return;
    const v = String((stopped && under) || stillRow[dial.dataset.photo ?? ''] === true);
    if (dial.dataset.still !== v) dial.dataset.still = v;
  };
  let doorTimer = 0;
  const set = (el: HTMLElement, prop: string, v: string) => {
    if (el.style.getPropertyValue(prop) !== v) el.style.setProperty(prop, v);
  };
  const sync = () => {
    const s = screens();
    // through the door with the room's inks (near the door; away from it, by the page alone)
    const ink = ctx.room.dataset.ink;
    const now = s >= S_DOOR + 0.4 ? true : s <= S_DOOR - 0.4 ? false : ink ? ink === 'night' : s >= S_DOOR;
    if (now !== inside) {
      if (inside !== null && !rm.matches) {
        inner.style.transition = `clip-path ${DOOR_MS}ms ease-out`;
        window.clearTimeout(doorTimer);
        doorTimer = window.setTimeout(() => (inner.style.transition = ''), DOOR_MS + 60);
      }
      inside = now;
    }
    // the jamb's edge, css px from the window's left: off to the right, then across to the rail's column, then gone
    const before = s <= S_JAMB[0];
    const x = inside ? 0 : before ? geo.vw + 2 : Math.round(geo.stopX + (geo.vw + 2 - geo.stopX) * (1 - smooth((s - S_JAMB[0]) / (S_JAMB[1] - S_JAMB[0]))));
    set(inner, 'clip-path', x > 0 ? `inset(0 0 0 ${x}px)` : 'none');
    const fade = 1 - ss(OUT_FADE[0], OUT_FADE[1], (window.scrollY + geo.vh - geo.outTop) / geo.vh);
    set(inner, 'opacity', fade.toFixed(3));
    // while this ground is under the rail, the room's muted ink is a lighter one (_HolyCities.astro): the frieze's
    // gold passes behind the caption
    ctx.room.toggleAttribute('data-hc-inside', inside === true && fade > 0);
    under = fade > 0;
    dialStill();
    const shading = !before && s < S_INSIDE[1];
    set(ctx.host, 'background', shading ? `rgba(6,5,4,${(DIM * ss(S_JAMB[0], S_JAMB[1] - 0.1, s)).toFixed(3)})` : 'none');
    set(shade, 'display', shading && !inside ? 'block' : 'none');
    if (shading && !inside) {
      // the shadow never reaches under the rail's text: it narrows as the edge nears the column
      const w = Math.max(0, Math.min(SHADOW_W * geo.vw, x - (geo.stopX - 54)));
      set(shade, 'left', `${x - w}px`);
      set(shade, 'width', `${w}px`);
    }
    said.say(ss(S_TITLE[0] - TITLE_FADE, S_TITLE[0], s) * (1 - ss(S_TITLE[1], S_TITLE[1] + TITLE_FADE, s)));
    return s;
  };

  read();
  const h = mountShafts(inner, {
    // each dome photograph's own minute while it is the room's active one; from the moment the dust begins to slow,
    // and for every photograph of 21 April, that day's first photograph's, where it stays
    photo: () => {
      const active = ctx.room.dataset.active ?? '';
      if (stillness() > 0 || stillRow[active]) return firstStill;
      if (domeIds.has(active) && suns[active]) lastDome = active;
      return lastDome;
    },
    suns,
    stillness,
    clear: () => geo.photos,
    extent: () => ({ top: geo.gapTop - (1 - S_JAMB[0]) * geo.vh, bottom: Math.min(geo.bottom, geo.outTop + (OUT_FADE[1] - 1) * geo.vh) }),
    rail: () => geo.rail,
    mask: () => column,
    // the first shaft is already on, with its dust, by the time the door's edge has crossed (it comes on behind the
    // jamb from 0.78 to 1.15 screens); the rest follow one after another as before
    arrive: () => Math.max(clamp01((screens() - S_LIGHT[0]) / (S_LIGHT[1] - S_LIGHT[0])), 0.34 * clamp01((screens() - 0.78) / 0.37)),
    // (and while the climb's section is the scene that moves, laid over this one: _climb.ts sets the attribute)
    hold: () => screens() < S_INSIDE[1] || ctx.room.hasAttribute('data-hc-climb'),
    clip: false,
  });
  (window as unknown as { __shafts: ShaftsHandle }).__shafts = h;

  const onStill = (ev: Event) => {
    stopped = (ev as CustomEvent<{ still: boolean }>).detail?.still === true;
    dialStill();
  };
  window.addEventListener('holy-cities:still', onStill);
  stopped = h.still();
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  const inks = new MutationObserver(() => sync());
  inks.observe(ctx.room, { attributes: true, attributeFilter: ['data-ink'] });
  sync();
  return {
    relayout() {
      read();
      sync();
      h.relayout();
    },
    onScreen: () => h.info().onScreen === true && h.info().looping === true,
    destroy() {
      window.removeEventListener('holy-cities:still', onStill);
      window.removeEventListener('scroll', onScroll);
      inks.disconnect();
      ctx.room.removeAttribute('data-hc-inside');
      window.clearTimeout(doorTimer);
      h.destroy();
      shade.remove();
      inner.remove();
    },
  };
}

/** 0 while an element is 1.35 screens down the window or lower, 1 once it has risen to the middle. */
export function stillnessOf(el: Element): number {
  const vh = window.innerHeight;
  return clamp01((1.35 * vh - el.getBoundingClientRect().top) / (0.85 * vh));
}
