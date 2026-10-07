// The dawn (High places room): the ground of the lake part, from the top of the room to the foot of February's rows.
// One picture for the whole window, rail and column alike, held still in the window while the page scrolls over
// it: where Jack stood in the lake on 28 April 2025 (the tripod photograph's GPS), looking east across the water to
// where the sun came up over the ridge. Its own clock runs it; the page only hurries it.
//
//   const dawn = mount(room, { range, covers, type, occluded, feedGovernor });
//
// REAL (records/generated/high-places/dawn.json, dawn-terrain.png, dawn-normal.png; pipeline/high_places_dawn.py)
//  - the ground: Copernicus GLO-30 seen from that spot, eye 1.6 m over the water; which of it the sun reaches, from
//    the minute it clears that ground's own skyline; the snow by height.
//  - the sun's height and bearing minute by minute (NOAA), and the minute it clears the ridge where he stood: 07:41.
//  - the air: modelled (ECMWF IFS via Open-Meteo): clear (0 to 1% cloud from 06:00 to 08:00), 88 to 89% humidity
//    at 06:00 and 07:00 falling to 75% at 08:00, the wind 2.2 m/s from the south-south-east at 07:00.
// DRAWN
//  - the time: the dawn runs from 06:40 on its own (a minute every AUTO_S seconds) and the page hurries it, a part
//    of the way at a time: the room's foot is 07:45. It never runs back: a visitor who goes back up finds the
//    morning on.
//  - the colours: the sky's from his frames of that morning (DSC_7487 at 06:44, DSC_7639 and DSC_7654 at 07:18 and
//    07:24), the haze and the mist by eye; the mist's thickness follows the modelled humidity, and it thins and
//    lifts once the sun is on the water.
//  - the camera: bearing YAW_DEG at the window's middle, HFOV_DEG across it, the horizon at HORIZON of its height,
//    so the sun comes up in the rail's column (as the afternoon's sun stands there).
//
// The pointer: on the water, its path leaves a wake and a click drops a stone (components/room/water-sim.ts, shared
// with Sand to sea's sea), on the lake's own plane, so rings near the shore are large and flatten into the distance.
// Nothing in the sky. Never on a photograph or a control.
//
// Inks: the ground is never darker than FLOOR (relative luminance), so dark ink holds 4.5:1 on every painted pixel;
// every block of `type` standing on the ground is given the dark ink (data-water-ink="dark", --ink, --ink-muted),
// and let go below the ground's foot.
//
// Still (reduced motion, below 960 px, the governor's last tier, no WebGL2): one frame at 07:30 (T_STILL), redrawn
// only when the window changes. Nothing is drawn while the ground is off screen, hidden or covered (`occluded`).
//
// Debug: ?dawn=HH:MM pins the time; ?dawnrate=<n> runs the clock n times as fast; ?tier=0..4; ?dawnperf collects
// frame times in window.__dawnPerf; window.__dawn.state().
import record from '../../atmosphere/records/generated/high-places/dawn.json';
import terrainUrl from '../../atmosphere/records/generated/high-places/dawn-terrain.png?url';
import normalUrl from '../../atmosphere/records/generated/high-places/dawn-normal.png?url';
import { governor } from '../../components/room/governor';
import { createWaterSim, type WaterSim } from '../../components/room/water-sim';
import { FRAG, MAX_RECTS, VERT } from './_high-places-dawn-glsl';

// --- the camera -----------------------------------------------------------------------------------------------------
const YAW_DEG = 121;
const HFOV_DEG = 80;
/** the horizon's height in the window, a share of it from the top */
/** the horizon's height in the dawn's band, a share of it from its top */
const HORIZON = 0.72;
const EYE_M = record.view.eye_m;

// --- the clock --------------------------------------------------------------------------------------------------------
/** minutes after 06:00: where the dawn starts, where the room's foot stands, and the latest it goes */
const T_TOP = 40;
const T_FOOT = 106;
const T_MAX = 112;
/** the still frame (reduced motion, phones, the governor's last tier): the rays over the ridge, a few minutes before
 *  the sun clears it */
const T_STILL = 90;
/** on its own: a minute of the morning every AUTO_S seconds; hurried by the page at most CATCH minutes a second */
const AUTO_S = 6;
const CATCH = 1.3;
/** on its own it never runs more than this far ahead of the page's minute */
const AHEAD = 3;

// --- the picture ----------------------------------------------------------------------------------------------------
/** nothing is painted darker than this (relative luminance): the dark inks hold 4.5:1 on it */
export const FLOOR = 0.21;
/** the ground's colour at its foot, about (sRGB 0..255): the pale of the lake under the mist, for what lies under it */
export const DAWN_FOOT: [number, number, number] = [196, 205, 218];
export const DAWN_INK = { ink: '#0b1118', muted: '#0e151d' } as const;
const SNOW_M = 1650;
const HAZE_PER_M = 1 / 4200;
const FOOT_FADE = 380;
/** the holes under the photographs stand this far inside them (a row on its way in is under a translation) */
const HOLE_IN = 36;
/** the canvas reaches this share of a window above and below it (a fling outruns a frame) */
const MARGIN = 0.12;
/** the view's water goes into the water seen from above over this many px of the band's foot */
const BAND_BLEND = 240;
/** under dark photographs: nothing is painted brighter than this (relative luminance), so the pale inks hold */
const CAP = 0.13;
const DARK_IN = 420;
/** _night.ts takes the rail's blocks at the ground's foot plus 0.2 of its HEAD_TOP (560 px) */
const HANDOVER = 112;
const DARK_OUT = 380;
export const DAWN_INK_PALE = { ink: '#f6f3ed', muted: '#eeebe4' } as const;
/** the type's floor is kept this far round the rail's lines and the words in the column (CSS px, soft) */
const FLOOR_FEATHER = 110;
const MAX_BACKING_MP = 12;
const TIER_SCALE = [1, 0.75, 0.6, 0.5, 0.6];
const TIER_FPS = [0, 0, 0, 30, 0];
/** the water: cm, the lake's own tuning of the shared simulation */
export const LAKE_WATER = { cell: 4, gravity: 1600, damping: 0.16, viscosity: 0.006, radius: 10, rest: 22 };
const WAKE = { radius: 7, depth: 0.55 };
const STONE = { radius: 7, depth: 10 };
const SIM_SHOWN = 2.4;
/** how much of the water's own play is kept under the rows: a quiet ground (Jack, October 6: it pulled the eye away) */
const QUIET = 0.55;
/** the water under the rows is seen at a slant, as from the shore above it: its rings are ellipses this much
 *  shorter than wide (the simulation runs in the water's own px, the page's height divided by this) */
const FORE = 0.5;
/** the simulated stretch of water: from the window's foot out to this far (m) */


type RGB = [number, number, number];
const hexLin = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as RGB;
};
const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale3 = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The sky's colours through the dawn, from his frames (sRGB hex; the shader works in linear light). Before the sun
// is near the ridge: DSC_7487's pale blue over the mist (06:44). Toward the sunrise: the bright grey-blue of DSC_7639
// and DSC_7654 (07:18, 07:24), warmer toward the sun.
const SKY = {
  zenEarly: hexLin('#84a6da'),
  zenLate: hexLin('#93b5e3'),
  horEarly: hexLin('#cfdaea'),
  horLate: hexLin('#dde5ef'),
  glowEarly: hexLin('#d9b48e'),
  glowLate: hexLin('#f4dcb4'),
  sun: hexLin('#fff0d2'),
  ambEarly: hexLin('#6680a0'),
  ambLate: hexLin('#7a92ad'),
  mistEarly: hexLin('#c8d3e1'),
  mistLate: hexLin('#e3e7ec'),
  body: hexLin('#2f5560'),
  hazeEarly: hexLin('#a9b9cf'),
  hazeLate: hexLin('#b7c4d4'),
};

// --- the record -------------------------------------------------------------------------------------------------------
const SUN = record.sun as { alt: number[]; az: number[] };
const PANO = record.panorama as { bearings: number[]; elev: number[]; px_per_deg: number; skyline: number[]; skyline_step_deg: number; dist: number[]; alt: number[] };
const HOURS = (record.weather as { hours: { local: string; humidity_pct: number; wind_ms: number; wind_from_deg: number; temp_c: number }[] }).hours;
const lerpArr = (arr: number[], m: number) => {
  const i = clamp(Math.floor(m), 0, arr.length - 2);
  const f = clamp(m - i, 0, 1);
  return arr[i] + (arr[i + 1] - arr[i]) * f;
};
/** the skyline where Jack stood, at a bearing (degrees) */
const skylineAt = (b: number) => {
  const x = (((b - PANO.bearings[0]) % 360) + 360) % 360 / PANO.skyline_step_deg;
  return lerpArr(PANO.skyline, x);
};
/** the modelled weather at a minute after 06:00, between its hours */
const weatherAt = (m: number) => {
  const h = 6 + m / 60;
  const at = HOURS.map((r) => Number(r.local.slice(0, 2)));
  const i = clamp(at.findIndex((x) => x > h) - 1, 0, HOURS.length - 2);
  const f = clamp((h - at[i]) / (at[i + 1] - at[i]), 0, 1);
  const a = HOURS[i], b = HOURS[i + 1];
  return { rh: a.humidity_pct + (b.humidity_pct - a.humidity_pct) * f, wind: a.wind_ms + (b.wind_ms - a.wind_ms) * f, from: a.wind_from_deg + (b.wind_from_deg - a.wind_from_deg) * f };
};
/** the clock's minute as words, for the debug readout and the page's own use */
export const clockText = (m: number) => {
  const t = Math.round(6 * 60 + m);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

// --- the noise texture: periodic value noise and its gradient, made once ---------------------------------------------
function makeNoise(N = 256): Uint8Array {
  const out = new Uint8Array(N * N * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const layer = (cells: number) => {
    const g = new Float32Array(cells * cells).map(() => rnd());
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells, fy = (y / N) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        let tx = fx - x0, ty = fy - y0;
        tx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
        ty = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
        const v = (i: number, j: number) => g[((j % cells) * cells + (i % cells))];
        const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx;
        const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx;
        h[y * N + x] = a + (b - a) * ty;
      }
    return h;
  };
  const a1 = layer(16), a2 = layer(32), b1 = layer(8), b2 = layer(24);
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = 0.65 * a1[i] + 0.35 * a2[i];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const gx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) * 0.5 * (N / 16);
      const gy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * 0.5 * (N / 16);
      out[i * 4] = Math.round(clamp(h[i], 0, 1) * 255);
      out[i * 4 + 1] = Math.round(clamp(0.5 + gx * 0.5, 0, 1) * 255);
      out[i * 4 + 2] = Math.round(clamp(0.5 + gy * 0.5, 0, 1) * 255);
      out[i * 4 + 3] = Math.round(clamp(0.6 * b1[i] + 0.4 * b2[i], 0, 1) * 255);
    }
  return out;
}

export interface DawnOptions {
  /** the ground's top and foot, px from the host's top (read with the layout) */
  range: (hostRect: DOMRect) => [number, number];
  /** what hides the ground wholly: nothing is drawn under it (the photographs' frames) */
  covers: string;
  /** every block of type on the ground: each is given the dark ink while it stands on it */
  type: string;
  /** the clock's marks: [px from the host's top, minutes after 06:00], in page order (read with the layout); the
   *  minute the page asks for runs between them */
  clockMarks?: (hostRect: DOMRect) => [number, number][];
  /** the dawn's view, once: its band's top and height, px from the host's top */
  band: (hostRect: DOMRect) => [number, number];
  /** the stretch under dark photographs, px from the host's top: the ground's gain goes down while it has the window */
  dark?: (hostRect: DOMRect) => [number, number] | null;
  /** the afternoon's sky the ground hands over to at its foot: its colour (sRGB 0..255) at a height in the window */
  next?: (yWin: number) => number[] | null;
  /** true while something covers the whole window at this scroll (the stack's stage) */
  occluded?: (scrollY: number) => boolean;
  feedGovernor?: boolean;
}
export interface DawnHandle {
  measure(): void;
  /** the dawn's minute now (minutes after 06:00) */
  minute(): number;
  state(): Record<string, unknown>;
  destroy(): void;
}

export function mount(host: HTMLElement, opts: DawnOptions): DawnHandle | null {
  const Q = new URLSearchParams(location.search);
  const pinned = (() => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(Q.get('dawn') ?? '');
    return m ? Number(m[1]) * 60 + Number(m[2]) - 360 : null;
  })();
  const rate = Number(Q.get('dawnrate') ?? '1') || 1;
  /** ?dawnlook=dark: the backlit ridge as dark as his ferry and rays frames have it, where no type stands */
  const darkLook = Q.get('dawnlook') === 'dark';
  const perf = Q.has('dawnperf');
  const gov = governor();
  const wide = matchMedia('(min-width: 960px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // --- the elements: a box over the ground's stretch of the page, clipping a canvas a little more than a window high
  // that rides the page with everything else: it is moved down the page in the frame its picture is drawn for that
  // place, and between frames it scrolls with the photographs (Jack, October 6, 2026: the ground must move with them)
  const box = document.createElement('div');
  box.className = 'hp-dawn';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText =
    'position:absolute;left:0;right:0;top:0;height:0;overflow:clip;pointer-events:none;z-index:0;' +
    // (before the first frame, and without WebGL2: the sky over the pale water, as CSS)
    'background:#7f8a95';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;width:100%;will-change:transform';
  box.append(canvas);
  host.prepend(box);

  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
  const win = window as unknown as { __dawn?: unknown; __dawnPerf?: number[] };
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram()!;
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  let linked = false;
  let failed = false;
  const checkLinked = () => {
    if (linked || failed) return linked;
    if (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('dawn:', gl.getProgramInfoLog(prog), gl.getShaderInfoLog(fs));
      failed = true;
      return false;
    }
    return (linked = true);
  };
  const vao = gl.createVertexArray()!;
  const buf = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const locs = new Map<string, WebGLUniformLocation | null>();
  const u = (n: string) => {
    if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n));
    return locs.get(n)!;
  };

  // --- the textures ---------------------------------------------------------------------------------------------------
  const tex = (unit: number, w: number, h: number, data: ArrayBufferView | ImageBitmap | null, repeat: boolean, mip: boolean) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (data instanceof ImageBitmap) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data as ArrayBufferView | null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  const noiseTex = tex(2, 256, 256, makeNoise(), true, true);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic') as { TEXTURE_MAX_ANISOTROPY_EXT: number; MAX_TEXTURE_MAX_ANISOTROPY_EXT: number } | null;
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  let terrainTex: WebGLTexture | null = null;
  let normalTex: WebGLTexture | null = null;
  const load = (url: string) =>
    fetch(url)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  Promise.all([load(terrainUrl), load(normalUrl)])
    .then(([a, b]) => {
      terrainTex = tex(0, a.width, a.height, a, false, true);
      normalTex = tex(1, b.width, b.height, b, false, true);
      dirtyDraw = true;
      wake();
    })
    .catch((e) => console.error('dawn: the panorama did not load', e));

  // --- the water --------------------------------------------------------------------------------------------------------
  const sim: WaterSim | null = createWaterSim(gl, LAKE_WATER);

  // --- the layout -------------------------------------------------------------------------------------------------------
  let top = 0; // the ground's top and foot, page px
  let foot = 0;
  let vw = 1;
  let vh = 1;
  let f = 1; // focal length, CSS px
  let hz = 0; // the horizon, CSS px from the band's top
  let bandTop = 0; // the dawn's band, page px
  let bandH = 1;
  let CH = 1; // the canvas's height, CSS px
  let pan = 0; // its top, px from the box's top
  let photos: [number, number, number, number][] = []; // the photographs, page px, as they are (the water's walls)
  let rects: [number, number, number, number][] = []; // page px
  let typeEls: HTMLElement[] = [];
  let typeBox: { el: HTMLElement; top: number; bottom: number; left: number; right: number; sticky: boolean }[] = [];
  let marks: [number, number][] = [];
  let darkRange: [number, number] | null = null;
  let railBox = [0, 0]; // the rail's lines: their right edge and foot in the window (0 0: none)
  const typeData = new Float32Array(8 * 4);
  const rectData = new Float32Array(MAX_RECTS * 4);
  let tier = gov.tier;
  const still = () => reduce.matches || !wide.matches || tier >= 4 || !sim;

  const measure = () => {
    const y = window.scrollY;
    const hr = host.getBoundingClientRect();
    const [a, b] = opts.range(hr);
    top = hr.top + y + a;
    foot = hr.top + y + b;
    box.style.top = `${Math.round(a)}px`;
    box.style.height = `${Math.max(0, Math.round(b - a))}px`;
    vw = document.documentElement.clientWidth;
    vh = window.innerHeight;
    CH = Math.round(vh * (1 + 2 * MARGIN));
    canvas.style.height = `${CH}px`;
    f = vw / 2 / Math.tan((HFOV_DEG / 2) * (Math.PI / 180));
    const [bt, bh] = opts.band(hr);
    bandTop = hr.top + y + bt;
    bandH = Math.max(1, bh);
    hz = bandH * HORIZON;
    // (nothing is drawn under a photograph, but its hole stands HOLE_IN px inside it: the canvas holds in the window
    // while the page scrolls, so between two of its frames a photograph may have moved a little over it, and a row
    // on its way in is under a translation)
    photos = [...host.querySelectorAll<HTMLElement>(opts.covers)].map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top + y, r.right, r.bottom + y] as [number, number, number, number];
    }).filter((r) => r[2] - r[0] > 2 * HOLE_IN && r[3] - r[1] > 2 * HOLE_IN);
    rects = photos.map((r) => [r[0] + HOLE_IN, r[1] + HOLE_IN, r[2] - HOLE_IN, r[3] - HOLE_IN] as [number, number, number, number]);
    sim?.setObstacles(photos.map((r) => [r[0], r[1] / FORE, r[2], r[3] / FORE] as [number, number, number, number]));
    typeEls = [...host.querySelectorAll<HTMLElement>(opts.type)];
    typeBox = typeEls.map((el) => {
      const r = el.getBoundingClientRect();
      const sticky = !!el.closest('.rail') && getComputedStyle(el.closest('.rail__inner') ?? el).position === 'sticky';
      return { el, top: sticky ? r.top : r.top + y, bottom: sticky ? r.bottom : r.bottom + y, left: r.left, right: r.right, sticky };
    });
    // (a block hidden to the eye, a few px across, is no type on the ground)
    typeBox = typeBox.filter((b) => b.right - b.left > 4 && b.bottom - b.top > 4);
    railBox = [0, 0];
    for (const b of typeBox) if (b.sticky && b.bottom > b.top) railBox = [Math.max(railBox[0], b.right), Math.max(railBox[1], b.bottom)];
    marks = (opts.clockMarks?.(hr) ?? []).map(([py, m]) => [hr.top + y + py, m] as [number, number]);
    const dk = opts.dark?.(hr) ?? null;
    darkRange = dk ? [hr.top + y + dk[0], hr.top + y + dk[1]] : null;
    resize();
    dirtyDraw = true;
    wake();
  };
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // (a phone draws its one still frame again as the page moves: at half its pixels, which a still haze can spare)
    let s = dpr * (!wide.matches ? 0.5 : TIER_SCALE[Math.min(4, tier)]);
    if (vw * CH * s * s > MAX_BACKING_MP * 1e6) s = Math.sqrt((MAX_BACKING_MP * 1e6) / (vw * CH));
    const cw = Math.max(1, Math.round(vw * s)), ch = Math.max(1, Math.round(CH * s));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      dirtyDraw = true;
    }
  };

  // --- the inks: every block of type on the ground has the dark ink; below the ground's foot it is the page's ---------
  const inked = new Map<HTMLElement, string>();
  /** The water's gain under February's dark frames, at a place on the page: 0 the dawn's water, 1 its dark (a pale
   *  ink). It goes down over DARK_IN px round the first dark row's top and comes back over DARK_OUT px under the
   *  last one's foot: a place on the water, not a time, so it rides the page with the rows. */
  const darkEdges = (): [number, number, number, number] => {
    if (!darkRange) return [1e9, 1e9 + 1, 1e9 + 2, 1e9 + 3];
    const [a, b] = darkRange;
    // (it is light again before the foot starts to become the afternoon's sky, so the two never meet under type)
    const end = Math.min(b + 0.9 * DARK_OUT, foot - FOOT_FADE - 30);
    return [a - 0.75 * DARK_IN, a + 0.25 * DARK_IN, end - DARK_OUT, end];
  };
  const gainAt = (py: number) => {
    const [a0, a1, b0, b1] = darkEdges();
    return smooth(a0, a1, py) * (1 - smooth(b0, b1, py));
  };
  const inks = (y: number) => {
    const footWin = foot - y; // the foot in the window
    for (const b of typeBox) {
      const t = b.sticky ? b.top : b.top - y;
      const bt = b.sticky ? b.bottom : b.bottom - y;
      // (held until the block is past the foot: the afternoon's sky below takes its blocks a little above it, in the
      // same dark ink; above the dawn's band it is the opener's own green, and the page's ink)
      const mid = y + (t + bt) / 2;
      // (the afternoon's sky, _night.ts, takes a rail block once its foot is HANDOVER px past the ground's foot: until
      // then it is this ground's, so no block is ever left in the page's own ink between the two)
      const on = (b.sticky ? bt < footWin + HANDOVER : (t + bt) / 2 < footWin + 40) && mid > bandTop && bt > -200 && t < vh + 200 && (b.sticky || b.top < foot);
      // the ink for the water under it (dark below 0.4, pale over 0.6), the block away while the gain passes between
      const g = gainAt(mid);
      // (measured on the painted pixels: the dark ink holds while the gain is under 0.45, the pale one from 0.82 on;
      // between, the block is away)
      const pale = g > 0.64;
      const o = pale ? smooth(0.82, 0.9, g) : 1 - smooth(0.36, 0.45, g);
      const want = pale ? DAWN_INK_PALE : DAWN_INK;
      const ov = o >= 0.999 ? '' : o.toFixed(3);
      const was = inked.get(b.el);
      if (on) {
        if (was !== want.ink || b.el.style.getPropertyValue('--ink') !== want.ink) {
          inked.set(b.el, want.ink);
          b.el.dataset.waterInk = pale ? 'pale' : 'dark';
          b.el.style.setProperty('--ink', want.ink);
          b.el.style.setProperty('--ink-muted', want.muted);
        }
        if (b.el.style.getPropertyValue('--water-o') !== ov) ov ? b.el.style.setProperty('--water-o', ov) : b.el.style.removeProperty('--water-o');
      } else if (was) {
        inked.delete(b.el);
        delete b.el.dataset.waterInk;
        b.el.style.removeProperty('--water-o');
        // (another ground may have given it its own ink since: only ours is taken back)
        if (b.el.style.getPropertyValue('--ink') === was) {
          b.el.style.removeProperty('--ink');
          b.el.style.removeProperty('--ink-muted');
        }
      }
    }
  };

  // --- the clock ---------------------------------------------------------------------------------------------------------
  let minute = pinned ?? T_TOP;
  let clockS = 0;
  const target = (y: number) => {
    const c = y + vh * 0.5;
    if (!marks.length) {
      const p = clamp((c - top) / Math.max(1, foot - vh * 0.5 - top), 0, 1);
      return T_TOP + (T_FOOT - T_TOP) * p;
    }
    if (c <= marks[0][0]) return marks[0][1];
    for (let i = 0; i + 1 < marks.length; i++) {
      const [a, ma] = marks[i], [b, mb] = marks[i + 1];
      if (c <= b) return ma + (mb - ma) * clamp((c - a) / Math.max(1, b - a), 0, 1);
    }
    return marks[marks.length - 1][1];
  };

  // --- the pointer on the water ------------------------------------------------------------------------------------------
  const BLOCK = 'figure, picture, video, img, [data-room-photo], a, button, summary, details, input, dialog, [data-still-over], .still';
  let px = NaN, py = NaN, pAt = 0;
  const pointAt = (e: PointerEvent): [number, number] | null => {
    if (!sim || still() || e.pointerType === 'touch' || !visible) return null;
    if ((e.target as Element | null)?.closest?.(BLOCK)) return null;
    const py = e.clientY + window.scrollY;
    // (all the water: from the view's far water down to where it becomes the afternoon's sky)
    if (py < bandTop + hz + 2 || py > foot - FOOT_FADE * 0.6) return null;
    return [e.clientX, py / FORE];
  };
  const onMove = (e: PointerEvent) => {
    const at = pointAt(e);
    if (!at) {
      px = NaN;
      return;
    }
    const now = performance.now();
    if (Number.isFinite(px) && now - pAt < 120 && Math.hypot(at[0] - px, at[1] - py) < 220) {
      sim!.stroke(px, py, at[0], at[1], WAKE.radius * (0.8 + 0.5 * Math.random()), WAKE.depth * (0.5 + Math.random()));
      wake();
    }
    px = at[0];
    py = at[1];
    pAt = now;
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const at = pointAt(e);
    if (!at) return;
    sim!.drop(at[0], at[1], STONE.radius, STONE.depth);
    wake();
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });

  // --- the frame -----------------------------------------------------------------------------------------------------------
  let raf = 0;
  let gainNow = 0;
  let last = 0;
  let lastDraw = 0;
  let dirtyDraw = true;
  let visible = false;
  let dead = false;
  const perfLog: number[] = [];
  if (perf) win.__dawnPerf = perfLog;
  const sunVec = (alt: number, az: number): RGB => {
    const a = (alt * Math.PI) / 180, z = (az * Math.PI) / 180;
    return [Math.sin(z) * Math.cos(a), Math.sin(a), Math.cos(z) * Math.cos(a)];
  };

  const draw = (y: number) => {
    if (!terrainTex || !normalTex || !checkLinked()) return false;
    const m = minute;
    const alt = lerpArr(SUN.alt, m), az = lerpArr(SUN.az, m);
    const clear = alt - skylineAt(az); // degrees the sun stands over the ridge (under it: negative)
    const vis = smooth(-0.25, 0.3, clear);
    const rays = smooth(-5.5, -0.6, clear) * (1 - 0.55 * smooth(1, 6, clear));
    const k = smooth(T_TOP, 100, m); // early to late
    const w = weatherAt(m);
    // the wind: toward where it blows, in the camera's frame (x right, y forward)
    const yaw = (YAW_DEG * Math.PI) / 180;
    const to = ((w.from + 180) * Math.PI) / 180;
    const we = Math.sin(to), wn = Math.cos(to);
    const wx = we * Math.cos(yaw) - wn * Math.sin(yaw);
    const wy = we * Math.sin(yaw) + wn * Math.cos(yaw);
    // the mist: as thick as the air is near saturation; it thins and lifts once the sun is on the water
    const sunOn = smooth(-0.5, 4, clear);
    const mistD = 0.0005 * smooth(70, 90, w.rh) * (1 - 0.55 * sunOn);
    const mistH = 18 + 30 * sunOn;
    // the sun on the window
    const s = sunVec(alt, az);
    const cr: RGB = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const cf: RGB = [Math.sin(yaw), 0, Math.cos(yaw)];
    const sx = s[0] * cr[0] + s[2] * cr[2], sz = s[0] * cf[0] + s[2] * cf[2];
    const sunPx = sz > 0.01 ? [vw / 2 + (sx / sz) * f, hz - (s[1] / sz) * f] : [-1e4, -1e4]; // in the band

    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, terrainTex);
    gl.uniform1i(u('uTerrain'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, normalTex);
    gl.uniform1i(u('uNormal'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.uniform1i(u('uNoise'), 2);
    if (sim) sim.bind(prog, 3);
    else gl.uniform4f(u('uSimField'), 0, 0, 1, 0);
    gl.uniform1f(u('uSimK'), SIM_SHOWN);
    gl.uniform2f(u('uRes'), canvas.width, canvas.height);
    gl.uniform1f(u('uDpr'), canvas.width / vw);
    gl.uniform2f(u('uView'), vw, bandH);
    gl.uniform3f(u('uCam'), yaw, f, hz);
    gl.uniform1f(u('uEye'), EYE_M);
    gl.uniform4f(u('uPano'), PANO.bearings[0], (PANO.bearings[1] - PANO.bearings[0] + 360) % 360 || 360, PANO.elev[1], PANO.elev[1] - PANO.elev[0]);
    gl.uniform2f(u('uDist'), PANO.dist[0], PANO.dist[1]);
    gl.uniform2f(u('uAlt'), PANO.alt[0], PANO.alt[1]);
    gl.uniform1f(u('uMinute'), m);
    gl.uniform3f(u('uSun'), s[0], s[1], s[2]);
    gl.uniform2f(u('uSunPx'), sunPx[0], sunPx[1]);
    gl.uniform1f(u('uSunVis'), vis);
    gl.uniform1f(u('uRays'), rays);
    const c3 = (n: string, c: RGB) => gl.uniform3f(u(n), c[0], c[1], c[2]);
    c3('uZen', mix3(SKY.zenEarly, SKY.zenLate, k));
    c3('uHor', mix3(SKY.horEarly, SKY.horLate, k));
    c3('uGlow', scale3(mix3(SKY.glowEarly, SKY.glowLate, smooth(-8, 0, clear)), 0.55 + 0.6 * smooth(-10, 0, clear)));
    c3('uSunCol', SKY.sun);
    c3('uSunLow', mix3(hexLin('#ffc98c'), hexLin('#ffe2b8'), smooth(5, 18, alt)));
    c3('uAmb', mix3(SKY.ambEarly, SKY.ambLate, k));
    c3('uMistCol', mix3(SKY.mistEarly, SKY.mistLate, k));
    c3('uBody', SKY.body);
    c3('uHazeCol', mix3(SKY.hazeEarly, SKY.hazeLate, k));
    gl.uniform1f(u('uHaze'), HAZE_PER_M);
    gl.uniform3f(u('uMist'), mistD, mistH, 22);
    gl.uniform1f(u('uMistLit'), sunOn);
    gl.uniform2f(u('uWind'), wx * w.wind * 0.6, wy * w.wind * 0.6);
    gl.uniform1f(u('uRipple'), clamp(w.wind / 2.2, 0.3, 1.6));
    gl.uniform1f(u('uT'), clockS);
    gl.uniform1f(u('uSnow'), SNOW_M);
    gl.uniform1f(u('uFloor'), FLOOR);
    gl.uniform1f(u('uCap'), CAP);
    const ctop = top + pan;
    gl.uniform1f(u('uCanvasTop'), ctop);
    gl.uniform1f(u('uScroll'), y);
    gl.uniform1f(u('uWinH'), vh);
    gl.uniform3f(u('uBand'), bandTop, bandH, BAND_BLEND);
    const de = darkEdges();
    gl.uniform4f(u('uDark'), de[0], de[1], de[2], de[3]);
    // (the wind seen from above: the page's up is away across the lake, so it drifts up the page and a little left)
    gl.uniform2f(u('uWindPx'), -wx * w.wind * 3, wy * w.wind * 3);
    c3('uWaterSky', mix3(hexLin('#b9c6d6'), hexLin('#c7d0da'), k));
    c3('uWaterDeep', mix3(hexLin('#2e3f4a'), hexLin('#35454f'), k));
    gl.uniform1f(u('uQuiet'), QUIET);
    gl.uniform1f(u('uFore'), FORE);
    gl.uniform1f(u('uLook'), darkLook ? 1 : 0);
    // where type stands: the rail's lines (held in the window) and the words in the column on screen
    gl.uniform3f(u('uRailBox'), railBox[0], railBox[1], FLOOR_FEATHER);
    let nt = 0;
    for (const b of typeBox) {
      if (b.sticky || nt >= 8) continue;
      const t = b.top - y, bt = b.bottom - y;
      if (bt < -FLOOR_FEATHER || t > vh + FLOOR_FEATHER) continue;
      typeData.set([b.left, t, b.right, bt], nt * 4);
      nt++;
    }
    gl.uniform4fv(u('uType[0]'), typeData);
    gl.uniform1i(u('uTypeN'), nt);
    // the afternoon's sky the foot hands over to, down the window (sRGB)
    const nextOk = !!opts.next && foot - y < vh + 50;
    const nd = new Float32Array(8 * 3);
    if (nextOk) for (let i = 0; i < 8; i++) {
      const c = opts.next!((i / 7) * vh);
      if (!c) { nd.fill(0); break; }
      nd.set([c[0] / 255, c[1] / 255, c[2] / 255], i * 3);
    }
    gl.uniform3fv(u('uNext[0]'), nd);
    gl.uniform1f(u('uNextOn'), nextOk && nd[0] + nd[1] + nd[2] > 0 ? 1 : 0);
    gl.uniform2f(u('uFoot'), foot, FOOT_FADE);
    gl.uniform1f(u('uDebug'), 0);
    // the photographs on screen, in the window (the nearest the window's middle first)
    let n = 0;
    const list = rects.filter((r) => r[3] > ctop && r[1] < ctop + CH);
    if (list.length > MAX_RECTS) list.sort((a, b) => Math.abs((a[1] + a[3]) / 2 - y - vh / 2) - Math.abs((b[1] + b[3]) / 2 - y - vh / 2));
    for (const r of list) {
      if (n >= MAX_RECTS) break;
      rectData.set(r, n * 4);
      n++;
    }
    gl.uniform4fv(u('uRect[0]'), rectData);
    gl.uniform1i(u('uRectN'), n);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    return true;
  };

  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const y = window.scrollY;
    const onScreen = top - y < vh && foot - y > 0 && !document.hidden;
    // the canvas's place on the page: the window and a margin above and below, inside the box
    const p = clamp(Math.round(y - top - MARGIN * vh), 0, Math.max(0, Math.round(foot - top) - CH));
    if (p !== pan) {
      pan = p;
      canvas.style.transform = `translate3d(0,${pan}px,0)`;
      dirtyDraw = true;
    }
    const covered = opts.occluded?.(y) ?? false;
    visible = onScreen && !covered;
    gainNow = gainAt(y + vh * 0.5);
    inks(y);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    if (!onScreen) {
      last = 0;
      if (sim?.active) sim.clear();
      return; // (woken by the scroll)
    }
    const st = still();
    // the clock: on its own, hurried toward the page's minute, never back
    if (pinned !== null) minute = pinned;
    // (a ground that was moving and has dropped to the still tier keeps its minute: nothing runs back)
    else if (st) minute = reduce.matches || !wide.matches ? T_STILL : minute;
    else {
      const tg = target(y);
      // (on its own a minute every AUTO_S seconds, but never more than AHEAD ahead of where the page is)
      if (minute < tg + AHEAD) minute = Math.min(tg + AHEAD, minute + (dt * rate) / AUTO_S);
      if (tg > minute) minute = Math.min(tg, minute + dt * CATCH * rate);
      minute = Math.min(minute, T_MAX);
    }
    if (!st) clockS += dt;
    if (opts.feedGovernor && !st && visible && gov.forced === null) gov.frame(dt * 1000, now);
    if (gov.tier !== tier) {
      tier = gov.tier;
      resize();
    }
    if (visible) {
      if (sim && !st) {
        sim.setView(0, (top + pan) / FORE, vw, CH / FORE);
        sim.step(dt);
      }
      const fps = TIER_FPS[Math.min(4, tier)];
      const due = !fps || now - lastDraw >= 1000 / fps - 3;
      if ((due && !st) || dirtyDraw) {
        const t0 = performance.now();
        if (draw(y)) {
          dirtyDraw = false;
          lastDraw = now;
          if (perf) perfLog.push(performance.now() - t0);
        }
      }
    }
    // (a still ground draws again only when something changes: the scroll wakes it)
    if (!st || dirtyDraw || !linked) raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  };
  let lastY = NaN;
  const onScroll = () => {
    const y = window.scrollY;
    // (the photographs' holes move with the page: a still ground is drawn again for each new place)
    if (y !== lastY) {
      lastY = y;
      if (still()) dirtyDraw = true;
    }
    wake();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  wide.addEventListener('change', measure);
  reduce.addEventListener('change', measure);
  gov.onChange(() => wake());
  document.addEventListener('visibilitychange', () => {
    last = 0;
    wake();
  });
  measure();
  // (the page's layout settles as its photographs and fonts come in: every change of the host's size is read again,
  // once a frame at most, so the holes under the photographs never stand off them)
  let mRaf = 0;
  const remeasure = () => {
    if (!mRaf) mRaf = requestAnimationFrame(() => { mRaf = 0; measure(); });
  };
  if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe(host);
  window.addEventListener('load', remeasure);
  document.fonts?.ready.then(remeasure);
  const handle: DawnHandle = {
    measure,
    minute: () => minute,
    state: () => ({ minute, clock: clockText(minute), top, foot, vw, vh, f, hz, tier, visible, still: still(), canvas: [canvas.width, canvas.height], rects: rects.length, simActive: sim?.active ?? false, gain: gainNow, railBox, holes: rects.filter((r) => r[3] - window.scrollY > 0 && r[1] - window.scrollY < vh).map((r) => [Math.round(r[0]), Math.round(r[1] - window.scrollY), Math.round(r[2]), Math.round(r[3] - window.scrollY)]), types: typeBox.filter((b) => !b.sticky && b.bottom - window.scrollY > -110 && b.top - window.scrollY < vh + 110).map((b) => [b.el.className, Math.round(b.left), Math.round(b.top - window.scrollY), Math.round(b.right), Math.round(b.bottom - window.scrollY)]) }),
    destroy() {
      dead = true;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      sim?.destroy();
      box.remove();
    },
  };
  win.__dawn = handle;
  return handle;
}
