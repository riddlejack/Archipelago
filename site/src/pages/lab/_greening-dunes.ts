// The Sahara dune field for the greening room, alone on a lab page (/lab/greening-dunes/): Jack's dunes as
// his long lens saw them, layered crests from the bottom edge up to just over half the height, a big rippled
// near face, a dark hollow under an S-curved crest and hazier ridges behind, with a brown veil of sand
// streaming off the crests on the real wind, and the three worm states (_greening-worm.ts). Shaders:
// _greening-dunes-glsl.ts and _greening-worm-glsl.ts.
//
//   import { mountDunes } from './_greening-dunes';
//   const field = mountDunes(hostEl, { worm: 'off' | 'sign' | 'breach' | 'maw', t: null | seconds });
//   field.destroy();
//
// hostEl is any sized box; the canvas fills it. Query parameters on the lab page: ?worm=, ?t=<seconds>
// pins the clock for stills, ?compare=1 puts his photograph beside the drawing. Reduced motion gets a still.
//
// Drawn as a 2.5D stack rather than a 3D scene: the composition is his frame c00955f50e28's, layer by layer,
// so the massing can be matched to the photograph directly. The CPU writes each layer's crest, lit sliver and
// slip face per pixel column into a float texture; the shaders draw at the canvas's full resolution.

import { COMPOSITE, FIELD, NS, ROWS, VERT } from './_greening-dunes-glsl';
import { buildWorm, curve, fbm1, KIND, type Pts, type WormState } from './_greening-worm';

// ---- the record ----------------------------------------------------------------------------------
// Open-Meteo historical archive (ERA5 reanalysis, so modelled, not measured), at the dunes, 30.24 N 5.60 W,
// the hour of 16:00 GMT on 3 April 2025 (the afternoon of his dune frames).
export const RECORD = {
  lat: 30.24,
  lon: -5.6,
  timeUTC: '2025-04-03T16:00:00Z',
  windKmh: 28.9,        // 10 m wind speed (18 mph)
  windFromDeg: 218,     // from the south-west
  gustKmh: 49.7,        // 10 m gusts (31 mph)
  tempC: 27.3,          // 81 F
  humidityPct: 15,      // dry: no cohesion in the sand, so the threshold below is the dry-sand one
} as const;
export const kmhToMph = (k: number) => k / 1.609344;
export const cToF = (c: number) => c * 9 / 5 + 32;

// Sand starts to move above about 18 km/h at 10 m (Bagnold's threshold friction velocity of ~0.22 m/s for
// quarter-millimetre dune sand over a ~1 mm roughness); the flux off a crest grows roughly with
// (u - ut)(u + ut)^2. The veils' strength follows that between the mean and the gust peak.
const THRESHOLD_KMH = 18;
const flux = (u: number) => Math.max(0, u - THRESHOLD_KMH) * (u + THRESHOLD_KMH) ** 2;
const FLUX_MEAN = flux(RECORD.windKmh) / flux(RECORD.gustKmh);          // ~0.17 of the gust peak

// Where the camera faced is not recorded. About south-south-east (155 deg) fits his frames: the 4 pm sun
// comes from the right and a little behind, so the faces turned right and up are lit and the ones turned
// left are in shade, and the sand streams off the crests to the left, as it does in c00955f50e28.
const CAM_BEARING = 155;
const HFOV_DEG = 34;           // a short telephoto, as the layered crests in his frames suggest

// Sun position (NOAA's low-precision formulas): about 33 deg up in the west-south-west at 16:00 GMT.
function sunPosition(iso: string, latDeg: number, lonDeg: number) {
  const rad = Math.PI / 180;
  const n = new Date(iso).getTime() / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (((18.697374558 + 24.06570982441908 * n) % 24) + 24) % 24;
  const ha = (gmst * 15 + lonDeg) * rad - ra;
  const lat = latDeg * rad;
  const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha));
  return { altDeg: alt / rad, azDeg: ((az / rad) + 360) % 360 };
}

// ---- colours sampled from his frames -------------------------------------------------------------
// Sand: c00955f50e28's sand pixels sorted by luminance (Pillow), from the deepest slip-face brown to the
// lit ripple crests. The shading picks from this ramp, so every tone on the ground is one of his.
const PALETTE = [
  [52, 32, 11], [70, 43, 16], [99, 59, 20], [136, 81, 29], [171, 110, 49], [190, 135, 72],
  [200, 148, 82], [210, 158, 89], [216, 167, 102], [221, 176, 113], [228, 188, 128],
];
// Sky: c00955f50e28, a 6 x 2 grid (top row; the row just above the far crests), grey-green left, white right.
const SKY_TOP = [[192, 203, 195], [198, 209, 201], [210, 220, 212], [229, 234, 228], [242, 246, 247], [249, 252, 253]];
const SKY_LOW = [[208, 216, 205], [218, 223, 216], [228, 232, 225], [237, 238, 234], [243, 245, 244], [246, 247, 249]];
// The airborne sand in his frames: over the faces it hangs in clumps, the dense ones darker than the face
// and the thin ones lit; against the sky just over a crest it is a thinner, paler brown.
const VEIL = [132, 84, 36];         // dense clumps over a face (his veiled faces' p10 is 143 88 37 over the shade)
const VEIL_LIT = [198, 150, 90];    // thin sand over a face, lit (their p90, 197 148 85, less the face)
const VEIL_SKY = [174, 136, 94];
const HAZE = [206, 186, 156];

// ---- the layers, front to back, as his frame c00955f50e28 has them --------------------------------
// x as a fraction of the width, y of the height from the top. band: the lit sliver of stoss face seen over
// the brink; slip: the shaded slip face under it; veil: how much sand leaves the crest there; tone: lateral
// shift of the lit tone. lit/shade: places on the ramp. rip: the face's ripples [its horizon y, vanishing x,
// spacing px (at 1200 px height) at the reference point (rx, ry), contrast, follow depth, warp, share in shade].
// dist: metres to the crest, for the sand's speed across the screen.
interface Layer {
  crest: Pts; wiggle: number; band: Pts; slip: Pts; veil: Pts; tone: Pts; trough: Pts; troughK: Pts;
  lit: number; shade: number; haze: number; sliver: number;
  rip: { y0: number; xv: number; lam: number; rx: number; ry: number; con: number; follow: number; warp: number; slip: number };
  dist: number; plume: number; depth: number; strength: number; streak: [number, number];
}
const LAYERS: Layer[] = [
  { // 0 the near face: lit and rippled from the bottom edge; its crest comes up out of the hollow and runs
    // down to the right with a shaded slip under it
    crest: [[-0.02, 0.738], [0.2, 0.733], [0.4, 0.727], [0.48, 0.712], [0.54, 0.672], [0.59, 0.635], [0.64, 0.627], [0.7, 0.633], [0.78, 0.65], [0.86, 0.672], [0.94, 0.7], [1.02, 0.716]],
    wiggle: 0.001, band: [[-0.02, -0.07], [0.38, -0.07], [0.47, 0.0], [0.58, 0.006], [0.75, 0.008], [1.02, 0.006]],   // < 0: a soft shoulder
    slip: [[0, 0], [0.56, 0], [0.64, 0.03], [0.72, 0.05], [0.82, 0.045], [0.94, 0.02], [1.02, 0.012]],
    veil: [[0, 0.05], [0.55, 0.1], [0.7, 0.35], [1, 0.3]], tone: [[0, -0.01], [0.5, 0], [1, 0.01]],
    trough: [[0, 0.012], [1, 0.012]], troughK: [[0, 0.12], [0.3, 0.14], [0.42, 0.26], [0.52, 0.32], [0.58, 0.2], [0.63, 0.0], [1.02, 0.0]],
    lit: 0.62, shade: 0.2, haze: 0, sliver: 0.08,
    rip: { y0: -0.4, xv: 2.3, lam: 12, rx: 0.5, ry: 0.95, con: 0.26, follow: 0.04, warp: 1.5, slip: 0.4 },
    dist: 90, plume: 10, depth: 26, strength: 0.4, streak: [130, 44],
  },
  { // 1 the S-crested ridge, one crest from low on the left up to the right edge: a lit sliver along it on the
    // left, a shaded trough under that, the dark hollow (its slip face) in the middle and its dark veiled lee on
    // the right
    crest: [[-0.02, 0.594], [0.1, 0.588], [0.2, 0.58], [0.3, 0.571], [0.4, 0.559], [0.5, 0.545], [0.6, 0.53], [0.7, 0.515], [0.8, 0.5], [0.9, 0.485], [0.96, 0.475], [1.02, 0.468]],
    wiggle: 0.0012, band: [[0, 0.005], [0.4, 0.007], [0.55, 0.008], [0.66, 0.004], [0.75, 0.0], [1, 0.0]],
    slip: [[-0.02, 0.0], [0.36, 0.0], [0.44, 0.04], [0.51, 0.1], [0.58, 0.13], [0.68, 0.135], [0.8, 0.15], [0.92, 0.19], [1.02, 0.2]],
    veil: [[0, 0.25], [0.35, 0.3], [0.55, 0.35], [0.7, 0.55], [1, 0.6]], tone: [[0, -0.02], [0.4, 0], [1, 0.0]],
    trough: [[0, 0.1], [0.3, 0.1], [0.45, 0.11]], troughK: [[0, 0.2], [0.15, 0.26], [0.38, 0.26], [0.5, 0.0]],
    lit: 0.56, shade: 0.12, haze: 0.0, sliver: 0.1,
    rip: { y0: -0.3, xv: 2.3, lam: 6, rx: 0.25, ry: 0.68, con: 0.2, follow: 0.035, warp: 1.4, slip: 0.14 },
    dist: 200, plume: 13, depth: 55, strength: 0.75, streak: [80, 30],
  },
  { // 2 the worm's slot (sign: a ground layer written by _greening-worm.ts; otherwise unused here)
    crest: [[0, 2], [1, 2]], wiggle: 0, band: [[0, 0]], slip: [[0, 0]], veil: [[0, 0]], tone: [[0, 0]],
    trough: [[0, 0]], troughK: [[0, 0]],
    lit: 0.6, shade: 0.14, haze: 0.03, sliver: 0.07,
    rip: { y0: -0.3, xv: 2.3, lam: 5.5, rx: 0.55, ry: 0.48, con: 0.2, follow: 0.025, warp: 0.9, slip: 0.3 },
    dist: 220, plume: 64, depth: 60, strength: 1.0, streak: [120, 30],
  },
  { // 3 no ground in this frame; breach draws the back here (its tones: lit top, shaded side)
    crest: [[0, 1.6], [1, 1.6]], wiggle: 0, band: [[0, 0]], slip: [[0, 0]], veil: [[0, 0]], tone: [[0, 0]],
    trough: [[0, 0]], troughK: [[0, 0]],
    lit: 0.56, shade: 0.12, haze: 0.03, sliver: 0,
    rip: { y0: -0.3, xv: 2.3, lam: 3.2, rx: 0.85, ry: 0.56, con: 0.0, follow: 0.02, warp: 1.2, slip: 0.25 },
    dist: 320, plume: 16, depth: 70, strength: 0.0, streak: [80, 28],
  },
  { // 4 the far left hump, its face in deep shade down to the S-crest
    crest: [[-0.02, 0.50], [0.06, 0.492], [0.14, 0.49], [0.22, 0.497], [0.27, 0.51], [0.31, 0.53], [0.36, 0.56], [1.02, 0.66]],
    wiggle: 0.001, band: [[0, 0.003], [0.3, 0.003]], slip: [[0, 0.08], [0.3, 0.06]],
    veil: [[0, 0.5], [0.3, 0.6], [0.5, 0.3]], tone: [[0, 0], [1, 0]],
    trough: [[0, 0]], troughK: [[0, 0]],
    lit: 0.42, shade: 0.1, haze: 0.04, sliver: 0.04,
    rip: { y0: -0.3, xv: 2.3, lam: 2.8, rx: 0.15, ry: 0.53, con: 0.08, follow: 0.02, warp: 1.2, slip: 0.25 },
    dist: 420, plume: 8, depth: 30, strength: 0.6, streak: [50, 20],
  },
  { // 5 the broad far hump, its face veiled in brown
    crest: [[-0.02, 0.58], [0.2, 0.56], [0.27, 0.53], [0.35, 0.487], [0.45, 0.448], [0.55, 0.432], [0.65, 0.430], [0.75, 0.443], [0.83, 0.462], [0.9, 0.485], [1.02, 0.52]],
    wiggle: 0.0008, band: [[0, 0.0]], slip: [[0, 0.03], [0.5, 0.05], [1, 0.03]],
    veil: [[0, 0.6], [0.35, 1.0], [0.8, 1.0], [1, 0.7]], tone: [[0, 0], [1, 0]],
    trough: [[0, 0]], troughK: [[0, 0]],
    lit: 0.44, shade: 0.27, haze: 0.05, sliver: 0,
    rip: { y0: -0.3, xv: 2.3, lam: 2.4, rx: 0.6, ry: 0.5, con: 0.05, follow: 0.02, warp: 1.0, slip: 0.25 },
    dist: 520, plume: 9, depth: 95, strength: 1.0, streak: [50, 21],
  },
  { // 6 the farthest ridge, pale in the haze, seen only in the gaps
    crest: [[-0.02, 0.505], [0.15, 0.50], [0.27, 0.497], [0.33, 0.503], [0.5, 0.47], [0.7, 0.46], [0.85, 0.468], [0.92, 0.474], [1.02, 0.482]],
    wiggle: 0.0006, band: [[0, 0.0]], slip: [[0, 0.01]], veil: [[0, 0.4]], tone: [[0, 0]],
    trough: [[0, 0]], troughK: [[0, 0]],
    lit: 0.56, shade: 0.42, haze: 0.42, sliver: 0,
    rip: { y0: -0.3, xv: 2.3, lam: 2, rx: 0.5, ry: 0.5, con: 0.0, follow: 0.02, warp: 1.0, slip: 0.25 },
    dist: 900, plume: 8, depth: 20, strength: 0.4, streak: [60, 20],
  },
];

const fns = LAYERS.map((L) => ({
  crest: curve(L.crest), band: curve(L.band), slip: curve(L.slip), veil: curve(L.veil), tone: curve(L.tone),
  trough: curve(L.trough), troughK: curve(L.troughK),
}));
const crestFrac = (slot: number, x: number) => fns[slot].crest(x) + LAYERS[slot].wiggle * fbm1(x * 60 + slot * 13.7);

// ---- GL helpers ----------------------------------------------------------------------------------
function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error(log, src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
    throw new Error('shader: ' + log);
  }
  return s;
}
function program(gl: WebGL2RenderingContext, fs: string) {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
  return p;
}

// The record's gusts as a process: a few incommensurate swells, sharpened so peaks are short and the
// field spends most of its time near the mean (0 = mean wind, 1 = the 31 mph gust).
function gustAt(t: number) {
  const s = 0.5 * Math.sin(t * 0.83 + 0.4) + 0.3 * Math.sin(t * 0.31 + 2.1) + 0.2 * Math.sin(t * 1.97 + 4.4) + 0.25 * Math.sin(t * 0.137 + 1.0);
  return Math.max(0, Math.min(1, (s + 0.35) / 1.25)) ** 1.6;
}

const MAX_PIXELS = 2.5e6;

export interface DunesOptions { worm?: WormState; t?: number | null; reduced?: boolean; debug?: number; onReady?: () => void }

export function mountDunes(host: HTMLElement, opts: DunesOptions = {}) {
  const worm = opts.worm ?? 'off';
  const kind = KIND[worm];
  const pinned = opts.t ?? null;
  const reduced = opts.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  host.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) { host.textContent = 'WebGL2 is needed for this drawing.'; return { destroy() {} }; }

  // the light, in screen axes: the sun's bearing relative to the lens, and its height
  const sun = sunPosition(RECORD.timeUTC, RECORD.lat, RECORD.lon);
  const rel = ((sun.azDeg - CAM_BEARING) * Math.PI) / 180, alt = (sun.altDeg * Math.PI) / 180;
  const LIGHT = [Math.sin(rel) * Math.cos(alt), Math.sin(alt), -Math.cos(rel) * Math.cos(alt)];
  // the wind across the screen: the share of it that crosses the frame (it blows to the left)
  const windRel = ((RECORD.windFromDeg + 180 - CAM_BEARING) * Math.PI) / 180;
  const crossShare = Math.abs(Math.sin(windRel));
  // saltating sand moves at about half the wind near the crest; the dust lifted off it rides the wind
  const sandMs = (RECORD.windKmh / 3.6) * 0.85 * 0.55 * crossShare;
  const dustMs = (RECORD.windKmh / 3.6) * 0.85 * crossShare;

  const fieldProg = program(gl, FIELD);
  const compProg = program(gl, COMPOSITE);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  let cw = 0, ch = 0;
  let colT: WebGLTexture | null = null, profT: WebGLTexture | null = null, fbo: WebGLFramebuffer | null = null;
  let band = 0, bands = 0, ready = false, raf = 0, dead = false, shown = false;
  let wormU = { band: new Array(10).fill(-1), sink: [0, 0, 1, 1], sink2: [0, 0, 0.3, 0] };
  let slot2Mean = 2 * 1200;
  let speeds: number[] = [], dustSpeeds: number[] = [];
  const t0 = performance.now();
  const flat = (a: number[][], k = 255) => new Float32Array(a.flat().map((v) => v / k));

  // A ribbon per column for the sand off a far crest: the sand that leaves the crest at x' travels downwind to x
  // rising a little (rise, of the height per width travelled), so over a column it lies at the highest of those
  // paths: hugging the crest on the windward side, running on level past the top over the lee. It thickens and
  // thins as it goes. Centre and half height in px, strength.
  const smooth01 = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
  function plumeRow(slot: number) {
    const out = new Float32Array(cw * 4);
    const veil = fns[slot].veil;
    const lift = 0.03, rise = 0.04, reach = 0.45, steps = 90;
    for (let ix = 0; ix < cw; ix++) {
      const x = (ix + 0.5) / cw;
      let best = Infinity, travel = 0;
      for (let k = 0; k <= steps; k++) {
        const xs = x + (k / steps) * reach;
        if (xs > 1.03) break;
        const y = crestFrac(slot, xs) - rise * (xs - x);
        if (y < best) { best = y; travel = xs - x; }
      }
      out[ix * 4] = (best - lift) * ch;
      // densest where it leaves the crest, thinning as it streams off downwind
      out[ix * 4 + 1] = (0.034 + 0.05 * travel) * ch;
      out[ix * 4 + 2] = Math.max(0, veil(Math.min(1, x + travel))) * (0.8 + 0.2 * smooth01(travel / 0.04)) * Math.exp(-travel / 0.3);
    }
    return out;
  }

  function buildProfiles() {
    const data = new Float32Array(cw * ROWS * 4);
    const put = (row: number, ix: number, v: ArrayLike<number>, o = 0) => { const b = (row * cw + ix) * 4; for (let c = 0; c < 4; c++) data[b + c] = v[o + c]; };
    const put16 = (a: Float32Array) => { for (let ix = 0; ix < cw; ix++) put(16, ix, a, ix * 4); };
    const put17 = (a: Float32Array) => { for (let ix = 0; ix < cw; ix++) put(17, ix, a, ix * 4); };
    const w = buildWorm(worm, cw, ch, crestFrac);
    for (let slot = 0; slot < NS; slot++) {
      if (slot === 2) {
        if (w.slotA) for (let ix = 0; ix < cw; ix++) { put(4, ix, w.slotA, ix * 4); put(5, ix, w.slotB!, ix * 4); }
        else for (let ix = 0; ix < cw; ix++) put(4, ix, [ch * 3, 0, 0, 0]);
        continue;
      }
      const f = fns[slot];
      const crest = new Float32Array(cw);
      for (let ix = 0; ix < cw; ix++) {
        const x = (ix + 0.5) / cw;
        crest[ix] = crestFrac(slot, x) * ch + w.notch(slot, x);
      }
      for (let ix = 0; ix < cw; ix++) {
        const x = (ix + 0.5) / cw;
        const a = Math.max(0, ix - 1), b = Math.min(cw - 1, ix + 1);
        const slope = (crest[b] - crest[a]) / (b - a);
        put(slot * 2, ix, [crest[ix], slope, f.band(x) * ch, Math.max(0, f.slip(x)) * ch]);
        put(slot * 2 + 1, ix, [Math.max(0, f.veil(x)), Math.max(0, f.trough(x)) * ch, f.tone(x), Math.max(0, f.troughK(x))]);
      }
    }
    for (const [row, arr] of Object.entries(w.rows)) for (let ix = 0; ix < cw; ix++) put(Number(row), ix, arr, ix * 4);
    // the far crests' plumes (off, maw): where the sand lifted off crest 5 and crest 4 streams on downwind (left)
    put16(plumeRow(5)); put17(plumeRow(4));
    wormU = w.uniforms;
    slot2Mean = w.slot2Mean;
    if (profT) gl!.deleteTexture(profT);
    profT = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, profT);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA32F, cw, ROWS, 0, gl!.RGBA, gl!.FLOAT, data);
    for (const [p, v] of [[gl!.TEXTURE_MIN_FILTER, gl!.NEAREST], [gl!.TEXTURE_MAG_FILTER, gl!.NEAREST], [gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE], [gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE]]) gl!.texParameteri(gl!.TEXTURE_2D, p, v);
  }

  function setSize() {
    const w = host.clientWidth, h = host.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    const s = Math.min(dpr, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
    cw = Math.max(2, Math.round(w * s)); ch = Math.max(2, Math.round(h * s));
    canvas.width = cw; canvas.height = ch;
    if (colT) gl!.deleteTexture(colT);
    if (fbo) gl!.deleteFramebuffer(fbo);
    colT = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, colT);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, cw, ch, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST);
    fbo = gl!.createFramebuffer();
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, colT, 0);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    buildProfiles();
    // the sand's speed across the screen at each layer's distance (px per s)
    const F = cw / 2 / Math.tan((HFOV_DEG / 2) * Math.PI / 180);
    speeds = LAYERS.map((L) => (sandMs * F) / L.dist);
    dustSpeeds = LAYERS.map((L) => (dustMs * F) / L.dist);
    bands = Math.max(4, Math.ceil((cw * ch) / 240000));
    band = 0; ready = false;
  }

  function common(p: WebGLProgram) {
    const g = gl!;
    const u = (n: string) => g.getUniformLocation(p, n);
    g.uniform2f(u('uRes'), cw, ch);
    g.uniform1f(u('uK'), ch / 1200);
    g.uniform1i(u('uKind'), kind);
    g.uniform1i(u('uDebug'), opts.debug ?? 0);
    g.uniform1fv(u('uBandX'), new Float32Array(wormU.band));
    g.uniform4fv(u('uSink'), new Float32Array(wormU.sink));
    g.uniform4fv(u('uSink2'), new Float32Array(wormU.sink2));
    g.uniform3fv(u('uLight'), new Float32Array(LIGHT));
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, profT);
    g.uniform1i(u('uProf'), 1);
    g.activeTexture(g.TEXTURE0);
    return u;
  }

  function fieldUniforms() {
    const g = gl!;
    g.useProgram(fieldProg);
    const u = common(fieldProg);
    const k = ch / 1200;
    const tone: number[] = [], rip: number[] = [], rip2: number[] = [];
    // the travelling crest (sign, breach) carries on the ridge in front's ripples, the same set in the same
    // perspective, unbent by its own crest: the swell rose under them and tore them
    const swell = kind === 1 || kind === 2;
    LAYERS.forEach((L, i) => {
      tone.push(L.lit, L.shade, L.haze, L.sliver);
      const r = swell && i === 2 ? { ...LAYERS[1].rip, con: L.rip.con, warp: L.rip.warp, slip: L.rip.slip } : L.rip;
      const y0 = r.y0 * ch, xv = r.xv * cw, den = r.ry * ch - y0, ax = r.rx * cw - xv;
      const K = (den * den) / (r.lam * k * Math.hypot(den, ax));
      rip.push(y0, xv, K, r.con);
      if (swell && i === 2) { rip2.push(slot2Mean, 0, r.warp, r.slip); return; }
      let mean = 0;
      for (let j = 0; j <= 40; j++) mean += crestFrac(i, j / 40);
      rip2.push((mean / 41) * ch, r.follow * ch, r.warp, r.slip);
    });
    g.uniform4fv(u('uTone'), new Float32Array(tone));
    g.uniform4fv(u('uRip'), new Float32Array(rip));
    g.uniform4fv(u('uRip2'), new Float32Array(rip2));
    g.uniform3fv(u('uPal'), flat(PALETTE));
    g.uniform3fv(u('uSkyTop'), flat(SKY_TOP));
    g.uniform3fv(u('uSkyLow'), flat(SKY_LOW));
    g.uniform1f(u('uSkyLowY'), 0.45 * ch);
    g.uniform3fv(u('uHaze'), new Float32Array(HAZE.map((v) => v / 255)));
    g.uniform3fv(u('uLight'), new Float32Array(LIGHT));
  }

  function drawBand() {
    const g = gl!;
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.viewport(0, 0, cw, ch);
    fieldUniforms();
    const y0 = Math.floor((band * ch) / bands), y1 = Math.floor(((band + 1) * ch) / bands);
    g.enable(g.SCISSOR_TEST);
    g.scissor(0, y0, cw, y1 - y0);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.disable(g.SCISSOR_TEST);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    band++;
  }

  function composite(t: number) {
    const g = gl!;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, cw, ch);
    g.useProgram(compProg);
    const u = common(compProg);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, colT);
    g.uniform1i(u('uCol'), 0);
    g.uniform1f(u('uT'), t);
    g.uniform1f(u('uGust'), gustAt(t));
    g.uniform1f(u('uFluxMean'), FLUX_MEAN);
    const k = ch / 1200;
    const v1: number[] = [], v2: number[] = [];
    LAYERS.forEach((L, i) => {
      v1.push(speeds[i], L.plume * k, L.depth * k, L.strength);
      v2.push(L.streak[0] * k, L.streak[1] * k, 0.9, dustSpeeds[i]);
    });
    g.uniform4fv(u('uVeil'), new Float32Array(v1));
    g.uniform4fv(u('uVeil2'), new Float32Array(v2));
    g.uniform3fv(u('uVeilC'), new Float32Array(VEIL.map((v) => v / 255)));
    g.uniform3fv(u('uVeilSky'), new Float32Array(VEIL_SKY.map((v) => v / 255)));
    g.uniform3fv(u('uVeilLit'), new Float32Array(VEIL_LIT.map((v) => v / 255)));
    g.drawArrays(g.TRIANGLES, 0, 3);
  }

  const clock = () => (pinned != null ? pinned : reduced ? 6 : (performance.now() - t0) / 1000 + 6);

  function frame() {
    raf = 0;
    if (dead) return;
    if (!ready) {
      drawBand();
      if (band >= bands) ready = true;
      raf = requestAnimationFrame(frame);
      return;
    }
    composite(clock());
    if (!shown) { shown = true; opts.onReady?.(); }
    if (pinned == null && !reduced && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };

  setSize();
  kick();

  const onVis = () => { if (!document.hidden) kick(); };
  document.addEventListener('visibilitychange', onVis);
  let rz = 0;
  const onResize = () => { clearTimeout(rz); rz = window.setTimeout(() => { setSize(); kick(); }, 200); };
  window.addEventListener('resize', onResize);

  return {
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
