// The water passage: one continuous top-down sea, SEA_SCREENS (2.8) viewport heights tall, that the page
// scrolls over: the reef the iris opens onto, the open swell over a bank, a second reef, the sandy
// shallows, the swash, wet and dry sand, and at its foot the coast section's flat ground (the layout:
// _australia-passage.ts). It opens through an eight-sided iris in the library's black.
//
// API (the room imports this file from its lab path; the lab page uses exactly the same call):
//
//   import { mountWater, SEA_SCREENS, SWELL_2PM_MARCH_17 } from '../../lab/_australia-water';
//   import { SAND_GROUND } from '../../lab/_australia-water-palette';
//   const water = mountWater(hostEl, {
//     record: { periodS: 8.6, heightFt: 5.8, fromDeg: 217 },  // optional; default the 2 pm record
//     sandGround: '#eddbc5',                                    // optional; default SAND_GROUND
//     getPan: () => number,   // 0 = sea top at screen top .. 1 = sea bottom at screen bottom; may go
//                             // below 0 while the iris opens; 1:1 with the page; read every frame
//     getIris: () => number,  // the scroll's progress through the opening, 0..1, linear; read every
//                             // frame; followed and eased inside (_australia-passage.ts)
//     onIris: (look, {W, H}) => void,  // optional; every drawn frame, the opening as drawn
//     reducedMotion: boolean, // optional; default the media query; also still below 700 px wide
//   });
//   water.setVisible(false);  // hide and pause (e.g. when the passage is far off screen)
//   water.update();           // request a frame (window scroll and resize are already listened to)
//   water.irisP();            // the iris's followed progress, 0..1
//   water.destroy();          // stop, lose the GL context, remove the canvas
//
// hostEl should be a fixed, full-viewport layer; the canvas is appended to it and fills it, and the
// sea is sized from its client size. With the passage element of height SEA_SCREENS * 100vh whose top
// is at `top` in viewport px: getPan = () => seaPanPx(top, innerHeight) / ((SEA_SCREENS - 1) *
// innerHeight) (1:1 once the top has passed the screen's top, an ease from rest before), and getIris =
// () => irisScrollProgress(top, start, span) for the room's range (see _coast-water.ts; the lab page
// uses the simple one: from mid-screen to the top).
//
// Debug query parameters (work through the API): ?water=t:12.3 pins the clock; ?water=scroll:0.5 pins
// the pan (and opens the iris); ?iris=0.4 pins the aperture; ?water=still draws the still frame;
// ?perf shows frame and GPU time; ?water=debug:1..4 shows internal fields (swash; aeration, white
// water, lace; foam layers). Combine with commas: ?water=t:30,scroll:0.4.
//
// What is measured and what is drawn. The record (Open-Meteo marine, the hour of 2 pm on March 17,
// 2026) sets the swell period (one crest every 8.6 s of real time), its height (5.8 ft, which scales
// how hard the crests shoal and break) and its direction (217 deg, screen-up; the direction only fixes
// the orientation, so it changes nothing on screen). Everything else is drawn: the bathymetry, the
// scale, the currents, the foam, the beach.
//
// How it works.
//  - Bathymetry (built once on the CPU): depth over sand shelving to a curved beach, a sand bar with a
//    gap, submerged reef (never exposed); a stream function for the mean currents. Crest arrival
//    times come from a downward eikonal march at the shallow-water speed, so crests slow, bunch and
//    bend over the reef.
//  - The swell (in the shaders): each crest has its own height, varying along its length; height
//    shoals by Green's law; past the breaking limit it is white water; the front is ragged.
//  - Simulation (GPU, one texel per two CSS px over the whole sea, stepped only over the screen and 0.6
//    of a screen each way, so a longer sea costs nothing more per frame): white water injected by breaking,
//    surge off the reef and the reef's flood; carried by the swell, the bores and the currents;
//    thinning into lace that lasts about ten seconds; aeration (milky water) that lasts about thirty.
//  - The surface is lit: a heightfield of swell, wind chop and ripple; body colour through the water
//    column by depth over sand and reef; sky by Fresnel; foam as a churned, lit mass with a bubbly
//    fringe and lace beyond.
//  - The swash (analytic, per column): each crest runs up as a glassy sheet, stalls with a wrack line,
//    draws back leaving lace and wet sand that dries.
//  - Drawn at device resolution (capped at 2x), dithered; steps its resolution down if frames run long.

import { VS, BAKE_FS, SIM_FS, RENDER_FS, FOAM_BAKE_FS } from './_australia-water-glsl';
import { SAND_GROUND, WATER_PALETTE } from './_australia-water-palette';
import { SEA_SCREENS, followIris, irisLook, type IrisFollow, type IrisLook } from './_australia-passage';

export interface SwellRecord {
  periodS: number;
  heightFt: number;
  fromDeg: number;
}

export const SWELL_2PM_MARCH_17: SwellRecord = { periodS: 8.6, heightFt: 5.8, fromDeg: 217 };

/** a moment that composes well, for reduced motion and phones */
const STILL_T = 64.3;

/** The sea is this many viewport heights tall: give the passage that scrolls over it this height (defined with the
 *  rest of the passage's geometry in _australia-passage.ts). */
export { SEA_SCREENS };
export type { IrisLook };

export interface WaterMountOptions {
  /** the swell record: period (s), height (ft), direction it comes from (deg; screen-up) */
  record?: SwellRecord;
  /** the coast section's flat CSS ground (hex); the canvas foot draws exactly this colour */
  sandGround?: string;
  /** where the window is on the sea, read every frame: 0 = the top of the sea at the top of the
   *  screen, 1 = the bottom of the sea (the flat sand) at the bottom of the screen, linear and 1:1
   *  with the page in between (one unit = (SEA_SCREENS - 1) viewport heights). Values below 0 are
   *  allowed while the iris opens (the sea's top still below the top of the screen), down to the
   *  equivalent of minus one viewport height. */
  getPan: () => number;
  /** the iris target, read every frame: the scroll's progress through the opening, 0 closed .. 1 full bleed,
   *  linear in the page's position (it may jump with the scroll). The iris follows it through a critically damped
   *  spring with a minimum opening time and draws the radius through a designed easing (_australia-passage.ts). */
  getIris: () => number;
  /** called on every frame the water draws, with the opening as drawn (the room masks the plan with it) */
  onIris?: (look: IrisLook, size: { W: number; H: number }) => void;
  /** draw one still frame and never animate (also forced below 700 px wide); default: the media query */
  reducedMotion?: boolean;
}

export interface WaterHandle {
  /** stop, release the GL context and remove the canvas */
  destroy(): void;
  /** false hides the canvas and pauses the clock and the loop; true resumes */
  setVisible(visible: boolean): void;
  /** ask for a frame now (call from your scroll handler if the page scrolls in an element rather than
   *  the window; window scroll and resize are already listened to) */
  update(): void;
  /** the iris's followed progress, 0 closed .. 1 full bleed */
  irisP(): number;
}

type RGB = [number, number, number];
const hexToLin = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
};

// ---------------------------------------------------------------- debug parameters
interface Debug {
  t: number | null;
  scroll: number | null;
  iris: number | null;
  still: boolean;
  perf: boolean;
  debug: number;
}
function readDebug(): Debug {
  const q = new URLSearchParams(location.search);
  const d: Debug = { t: null, scroll: null, iris: null, still: false, perf: q.has('perf'), debug: 0 };
  for (const v of q.getAll('water')) {
    for (const part of v.split(',')) {
      const [k, val] = part.split(':');
      if (k === 't' && val) d.t = parseFloat(val);
      else if (k === 'scroll' && val) d.scroll = Math.min(1, Math.max(0, parseFloat(val)));
      else if (k === 'still') d.still = true;
      else if (k === 'debug' && val) d.debug = parseFloat(val);
    }
  }
  const ir = q.get('iris');
  if (ir != null && ir !== '') d.iris = Math.min(1, Math.max(0, parseFloat(ir)));
  return d;
}

// ---------------------------------------------------------------- bathymetry (CPU, once per size)
function hashI(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hashI(ix, iy, seed), b = hashI(ix + 1, iy, seed), c = hashI(ix, iy + 1, seed), d = hashI(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x: number, y: number, seed: number, oct: number): number {
  let v = 0, a = 0.5, tot = 0, f = 1;
  for (let k = 0; k < oct; k++) {
    v += a * vnoise(x * f, y * f, seed + k * 31);
    tot += a; a *= 0.5; f *= 2.03;
  }
  return v / tot;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Bathy {
  bw: number;
  bh: number;
  data: Float32Array; // rgba
  shore: Float32Array; // bw x 1 rgba: ys, Ts
}

function buildBathy(W: number, VH: number, cDeep: number): Bathy {
  // Laid out in viewport heights (see _australia-passage.ts): the reefs at the top measured from the sea's top,
  // the bar, the beach and everything below it from the sea's foot (they were drawn on a 2.5-screen sea: yB is a
  // point's place on that sea, so they keep their size and look at any SEA_SCREENS). No remapping.
  const S = SEA_SCREENS * VH, OFF = SEA_SCREENS - 2.5;
  const y0 = -0.5 * VH, domH = S + 0.5 * VH;
  const bw = 320;
  const bh = Math.round((bw * domH) / W);
  const data = new Float32Array(bw * bh * 4);
  const L = 0.55 * VH; // length scale of the rock shapes
  /** the shoreline, viewport heights from the sea's top */
  const shoreV = (X: number) =>
    2.5 * (0.80 + 0.035 * Math.pow(X - 0.55, 2) * 4 - 0.012 * Math.sin(X * 6.283 * 1.15 + 0.6) + 0.012 * (fbm(X * 3.0, 0.5, 7, 3) - 0.5)) + OFF;
  const hArr = new Float32Array(bw * bh);
  for (let j = 0; j < bh; j++) {
    const y = y0 + ((j + 0.5) / bh) * domH;
    const yv = y / VH;
    const Yt = yv / 2.5; // the top's features, as a share of the 2.5-screen sea they were drawn on
    for (let i = 0; i < bw; i++) {
      const X = (i + 0.5) / bw;
      const x = X * W;
      const d = (shoreV(X) - yv) / 2.5; // seaward distance from the beach, as a share of a 2.5-screen sea
      let h: number;
      if (d > 0) {
        h = 17 * (1 - Math.exp(-d / 0.62));
        // the bank under the open swell: a broad rise to about 5 m, so the bigger crests of a set steepen,
        // cap and spill in lines while the smaller ones pass
        const bank = Math.exp(-Math.pow((yv - 1.15) / 0.3, 2)) * (0.75 + 0.25 * fbm(X * 2.3, yv * 1.4 + 4.1, 13, 3));
        const hBank = 4.7 + 1.4 * (fbm(x / (0.7 * VH), y / (0.7 * VH), 17, 3) - 0.5);
        h = Math.min(h, h + (hBank - h) * bank);
        // sand bar with a gap (the rip)
        const bar = 0.9 * Math.exp(-Math.pow((d - 0.11) / 0.03, 2)) * (1 - Math.exp(-Math.pow((X - 0.63) / 0.06, 2)));
        h -= bar * (0.8 + 0.4 * fbm(X * 5, 1.3, 11, 2));
        // gentle undulation of the sandy floor
        h *= 0.9 + 0.2 * fbm(x / (0.9 * VH), y / (0.9 * VH), 3, 3);
        h = Math.max(h, 0.04 * d * 100);
      } else {
        h = d * 40; // sand above the waterline
      }
      // rock: warped noise inside a band near the top of the sea, its edges wandering both ways so no reef is cut
      // off along a line; it keeps clear of the upper left of the column below the iris's reef, where the title
      // stands over open water
      const bj = 0.16 * (fbm(X * 3.1, Yt * 4.0 + 9.1, 71, 4) - 0.5), bk = 0.12 * (fbm(X * 2.9, Yt * 4.0 + 3.7, 73, 4) - 0.5);
      const clearL = 1 - (1 - smooth(0.4, 0.58, X)) * smooth(0.42, 0.56, yv);
      const band = smooth(0.14 + bj, 0.28 + bj, Yt) * (1 - smooth(0.27 + bk, 0.33 + bk, Yt)) * clearL;
      const wx = x / L, wy = y / L;
      const qx = wx + 0.8 * (fbm(wx * 0.7, wy * 0.7, 21, 3) - 0.5);
      const qy = wy + 0.8 * (fbm(wx * 0.7 + 5.2, wy * 0.7 + 1.3, 22, 3) - 0.5);
      const reef2 = 0.11 * Math.exp(-(Math.pow(X - 0.85, 2) / 0.012 + Math.pow(Yt - 0.30, 2) / 0.003));
      const r = (fbm(qx, qy, 41, 5) - 0.5) + reef2 - 0.09;
      // the reef the iris opens onto: its knot under the dais (the canvas's centre) at a third of a screen down
      const ax = (X - 0.47) * W / (0.42 * VH) + 0.25 * (yv - 0.325) / 0.3, ay = (yv - 0.325) / 0.3;
      const env = Math.exp(-(ax * ax + ay * ay));
      const knob = fbm(qx * 2.2 + 3.1, qy * 2.2, 43, 4) - 0.5;
      const rc = env * (0.06 + 0.9 * knob + 0.25 * (fbm(qx * 0.9, qy * 0.9, 47, 3) - 0.5)) - 0.03;
      // the second reef, below the open water and toward the right, with a smaller outlier beyond it
      const bx2 = (X - 0.72) * W / (0.5 * VH) - 0.2 * (yv - 1.68) / 0.17, by2 = (yv - 1.68) / 0.17;
      const bx3 = (X - 0.97) * W / (0.28 * VH), by3 = (yv - 1.58) / 0.1;
      const env2 = Math.exp(-(bx2 * bx2 + by2 * by2)) + 0.7 * Math.exp(-(bx3 * bx3 + by3 * by3));
      const knob2 = fbm(qx * 2.0 + 7.3, qy * 2.0 + 1.1, 45, 4) - 0.5;
      // (far below zero away from it, so the smooth max below adds nothing to the other reefs)
      const r2 = env2 * (0.05 + 0.9 * knob2 + 0.25 * (fbm(qx * 0.9 + 2.2, qy * 0.9, 49, 3) - 0.5)) - 0.03 - 0.25 * (1 - Math.min(1, env2 * 3));
      const ra = r * band - (1 - band) * 0.25, kS = 0.04;
      const rock = kS * Math.log(Math.exp(ra / kS) + Math.exp(rc / kS) + Math.exp(r2 / kS));   // a smooth max: no crease where reefs meet
      if (rock > 0 && d > 0) {
        const inner = smooth(0.0, 0.16, rock);
        const hRock = 3.0 - 2.0 * inner + 0.9 * (fbm(wx * 3, wy * 3, 51, 3) - 0.5);
        h = Math.min(h, h + (Math.max(hRock, 0.7) - h) * smooth(0.0, 0.05, rock));
      }
      hArr[j * bw + i] = h;
      const o = (j * bw + i) * 4;
      data[o] = h;
      data[o + 1] = rock;
    }
  }
  // crest travel time: a downward eikonal march (each cell takes the quickest arrival from the seven
  // cells above it), so crests slow over shallows, bend round the rock and close up again behind it
  const dy = domH / bh, dx = W / bw;
  const speed = (h: number) => cDeep * Math.max(Math.sqrt(Math.tanh(Math.max(h, 0.06) / 6) / 0.9866), 0.12);
  const T = new Float32Array(bw * bh);
  for (let j = 1; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const c = 0.5 * (speed(hArr[j * bw + i]) + speed(hArr[(j - 1) * bw + i]));
      let best = Infinity;
      for (let di = -10; di <= 10; di++) {
        const ii = Math.min(bw - 1, Math.max(0, i + di));
        const v = T[(j - 1) * bw + ii] + Math.sqrt(dy * dy + di * dx * di * dx) / c;
        if (v < best) best = v;
      }
      T[j * bw + i] = best;
    }
  }
  // soften the kinks where two arrivals meet
  const tmp = new Float32Array(bw);
  for (let j = 0; j < bh; j++) {
    for (let pass = 0; pass < 18; pass++) {
      for (let i = 0; i < bw; i++) {
        const l = T[j * bw + Math.max(0, i - 1)], r = T[j * bw + Math.min(bw - 1, i + 1)];
        tmp[i] = 0.5 * T[j * bw + i] + 0.25 * (l + r);
      }
      T.set(tmp, j * bw);
    }
  }
  // and a vertical blur, so no kink of the march survives as a straight edge in the crest lines
  { const col = new Float32Array(bh);
    for (let i = 0; i < bw; i++) {
      for (let pass = 0; pass < 4; pass++) {
        for (let j = 0; j < bh; j++) {
          const u = T[Math.max(0, j - 1) * bw + i], d = T[Math.min(bh - 1, j + 1) * bw + i];
          col[j] = 0.5 * T[j * bw + i] + 0.25 * (u + d);
        }
        for (let j = 0; j < bh; j++) T[j * bw + i] = col[j];
      }
    }
  }
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) data[(j * bw + i) * 4 + 2] = T[j * bw + i];
  // stream function for the mean currents (CSS px^2/s): a pair of cells feeding the rip through the bar
  // gap, slow broad eddies, and water drawn round the big reef
  for (let j = 0; j < bh; j++) {
    const y = y0 + ((j + 0.5) / bh) * domH;
    const Yt = y / VH / 2.5, YB = (y / VH - OFF) / 2.5; // from the top, and from the foot, on the 2.5-screen sea
    for (let i = 0; i < bw; i++) {
      const X = (i + 0.5) / bw;
      const x = X * W;
      const g = (Yn: number, cx: number, cy: number, sx: number, sy: number) =>
        Math.exp(-(Math.pow((X - cx) / sx, 2) + Math.pow((Yn - cy) / sy, 2)));
      let psi = 0;
      const rip = 0.024 * VH * 0.09 * W;
      psi += rip * (g(YB, 0.55, 0.72, 0.075, 0.06) - g(YB, 0.71, 0.72, 0.075, 0.06));
      psi += 0.6 * rip * (g(YB, 0.33, 0.68, 0.1, 0.05) - g(YB, 0.15, 0.66, 0.1, 0.05));
      psi += 0.004 * VH * 0.6 * VH * (fbm(x / (0.8 * VH), y / (0.8 * VH), 61, 3) - 0.5) * 2;
      // water drawn round the second reef
      psi += 0.6 * rip * g(Yt, 0.7, 0.66, 0.16, 0.08);
      data[(j * bw + i) * 4 + 3] = psi;
    }
  }
  // the shoreline and when a crest reaches it, per column
  const shore = new Float32Array(bw * 4);
  for (let i = 0; i < bw; i++) {
    const ys = VH * shoreV((i + 0.5) / bw);
    const fj = Math.min(bh - 1.001, Math.max(0, ((ys - y0) / domH) * bh - 0.5));
    const j0 = Math.floor(fj), f = fj - j0;
    const Ts = data[(j0 * bw + i) * 4 + 2] * (1 - f) + data[((j0 + 1) * bw + i) * 4 + 2] * f;
    shore[i * 4] = ys;
    shore[i * 4 + 1] = Ts;
  }
  // the swash should run along the beach coherently: pull the arrival times toward their mean, then smooth
  { let mean = 0; for (let i = 0; i < bw; i++) mean += shore[i * 4 + 1]; mean /= bw;
    for (let i = 0; i < bw; i++) shore[i * 4 + 1] = mean + (shore[i * 4 + 1] - mean) * 0.15; }
  // the swash should run along the beach coherently: smooth the arrival times along it
  for (let pass = 0; pass < 40; pass++) {
    const prev = shore.slice();
    for (let i = 0; i < bw; i++) {
      const l = Math.max(0, i - 1), r = Math.min(bw - 1, i + 1);
      shore[i * 4 + 1] = 0.5 * prev[i * 4 + 1] + 0.25 * (prev[l * 4 + 1] + prev[r * 4 + 1]);
      if (pass < 6) shore[i * 4] = 0.5 * prev[i * 4] + 0.25 * (prev[l * 4] + prev[r * 4]);
    }
  }
  return { bw, bh, data, shore };
}

// ---------------------------------------------------------------- GL helpers
function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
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
function program(gl: WebGL2RenderingContext, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
  return p;
}

interface Target { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number; }
function target(gl: WebGL2RenderingContext, w: number, h: number, fmt: number, levels: number): Target {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

interface Target2 { tex: WebGLTexture; tex2: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number; }
function target2(gl: WebGL2RenderingContext, w: number, h: number, levels: number): Target2 {
  const mk = () => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  };
  const tex = mk(), tex2 = mk();
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, tex2, 0);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, tex2, fb, w, h };
}

// ---------------------------------------------------------------- mount
export function mountWater(host: HTMLElement, opts: WaterMountOptions): WaterHandle {
  const swell = opts.record ?? SWELL_2PM_MARCH_17;
  const groundHex = opts.sandGround ?? SAND_GROUND;
  const ground = hexToLin(groundHex);
  const dbg = readDebug();
  const reduced = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  host.appendChild(canvas);
  const noop: WaterHandle = { destroy() { canvas.remove(); }, setVisible(v) { canvas.style.visibility = v ? '' : 'hidden'; }, update() {}, irisP: () => Math.min(1, Math.max(0, opts.getIris() || 0)) };
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
    canvas.style.background = `linear-gradient(#06476a, #07536d 40%, #4f97a4 70%, ${groundHex} 90%)`;
    return noop;
  }
  const floatLinear = !!gl.getExtension('OES_texture_float_linear');
  const timer = dbg.perf ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;

  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const pBake = program(gl, BAKE_FS);
  const pSim = program(gl, SIM_FS);
  const pRender = program(gl, RENDER_FS);
  const loc = (p: WebGLProgram) => {
    const cache = new Map<string, WebGLUniformLocation | null>();
    return (n: string) => {
      if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n));
      return cache.get(n)!;
    };
  };
  const uS = loc(pSim), uR = loc(pRender);

  // baked noise
  const NOISE = 512;
  const noise = target(gl, NOISE, NOISE, gl.RGBA16F, Math.log2(NOISE) + 1);
  gl.bindTexture(gl.TEXTURE_2D, noise.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, noise.fb);
  gl.viewport(0, 0, NOISE, NOISE);
  gl.useProgram(pBake);
  gl.uniform2f(gl.getUniformLocation(pBake, 'uSize'), NOISE, NOISE);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindTexture(gl.TEXTURE_2D, noise.tex);
  gl.generateMipmap(gl.TEXTURE_2D);

  // baked foam potentials, equalised so a threshold maps to a coverage fraction
  const FOAM = 1024;
  const foamTex = (() => {
    const tgt = target(gl, FOAM, FOAM, gl.RGBA32F, 1);
    const pF = program(gl, FOAM_BAKE_FS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.fb);
    gl.viewport(0, 0, FOAM, FOAM);
    gl.useProgram(pF);
    gl.uniform2f(gl.getUniformLocation(pF, 'uSize'), FOAM, FOAM);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Float32Array(FOAM * FOAM * 4);
    gl.readPixels(0, 0, FOAM, FOAM, gl.RGBA, gl.FLOAT, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(tgt.tex); gl.deleteFramebuffer(tgt.fb); gl.deleteProgram(pF);
    const BINS = 4096;
    for (let c = 0; c < 4; c++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = c; i < px.length; i += 4) { const v = px[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      const span = hi - lo || 1;
      const hist = new Float64Array(BINS);
      for (let i = c; i < px.length; i += 4) hist[Math.min(BINS - 1, Math.floor(((px[i] - lo) / span) * BINS))]++;
      const cdf = new Float32Array(BINS);
      let acc = 0; const n = px.length / 4;
      for (let k = 0; k < BINS; k++) { acc += hist[k]; cdf[k] = acc / n; }
      for (let i = c; i < px.length; i += 4) {
        const x = ((px[i] - lo) / span) * BINS - 0.5;
        const k = Math.max(0, Math.min(BINS - 2, Math.floor(x)));
        const f = Math.min(1, Math.max(0, x - k));
        px[i] = cdf[k] * (1 - f) + cdf[k + 1] * f;
      }
    }
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA16F, FOAM, FOAM);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FOAM, FOAM, gl.RGBA, gl.FLOAT, px);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  })();

  // sizes and size-dependent resources
  let W = 0, VH = 0, S = 0, cDeep = 0;
  let dom: [number, number, number, number] = [0, 0, 0, 0];
  let bathyTex: WebGLTexture | null = null, shoreTex: WebGLTexture | null = null;
  let simA: Target2 | null = null, simB: Target2 | null = null;
  let quality = 1;
  const dprCap = () => Math.min(2, window.devicePixelRatio || 1);

  function sizeCanvas() {
    const s = dprCap() * quality;
    canvas.width = Math.max(1, Math.round(W * s));
    canvas.height = Math.max(1, Math.round(VH * s));
  }

  function build() {
    W = host.clientWidth || window.innerWidth;
    VH = host.clientHeight || window.innerHeight;
    S = SEA_SCREENS * VH;
    cDeep = 0.055 * VH;
    dom = [0, -0.5 * VH, W, S + 0.5 * VH];
    sizeCanvas();
    const b = buildBathy(W, VH, cDeep);
    const ifmt = floatLinear ? gl!.RGBA32F : gl!.RGBA16F;
    const upload = (old: WebGLTexture | null, w: number, h: number, data: Float32Array) => {
      if (old) gl!.deleteTexture(old);
      const t = gl!.createTexture()!;
      gl!.bindTexture(gl!.TEXTURE_2D, t);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, ifmt, w, h, 0, gl!.RGBA, gl!.FLOAT, data);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      return t;
    };
    bathyTex = upload(bathyTex, b.bw, b.bh, b.data);
    shoreTex = upload(shoreTex, b.bw, 1, b.shore);
    for (const t of [simA, simB]) if (t) { gl!.deleteTexture(t.tex); gl!.deleteTexture(t.tex2); gl!.deleteFramebuffer(t.fb); }
    const sw = Math.ceil(W / 2), sh = Math.ceil(dom[3] / 2);
    const levels = Math.floor(Math.log2(Math.max(sw, sh))) + 1;
    simA = target2(gl!, sw, sh, levels);
    simB = target2(gl!, sw, sh, levels);
  }

  function common(u: (n: string) => WebGLUniformLocation | null, t: number) {
    gl!.uniform4f(u('uDom'), dom[0], dom[1], dom[2], dom[3]);
    gl!.uniform1f(u('uVH'), VH);
    gl!.uniform1f(u('uTime'), t);
    gl!.uniform1f(u('uPeriod'), swell.periodS);
    gl!.uniform1f(u('uH0'), swell.heightFt * 0.3048);
    gl!.uniform1f(u('uCDeep'), cDeep);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, bathyTex);
    gl!.uniform1i(u('uBathy'), 1);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, noise.tex);
    gl!.uniform1i(u('uNoise'), 2);
  }

  let init = true;
  /** the band of the sea the simulation steps, world CSS px (null: all of it). Only the screen and 0.6 of a screen
   *  each way are stepped, so a longer sea costs nothing more per frame; the rest holds its last state (the
   *  render's widest blur reaches under 0.1 of a screen past the screen's edge). */
  let simBand: [number, number] | null = null;
  /** while prewarming the whole sea is stepped */
  let warming = false;
  function step(t: number, dt: number) {
    gl!.useProgram(pSim);
    common(uS, t);
    gl!.uniform1f(uS('uDt'), dt);
    gl!.uniform1f(uS('uInit'), init ? 1 : 0);
    init = false;
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex);
    gl!.uniform1i(uS('uPrev'), 0);
    gl!.activeTexture(gl!.TEXTURE5);
    gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex2);
    gl!.uniform1i(uS('uPrevB'), 5);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, simB!.fb);
    gl!.viewport(0, 0, simB!.w, simB!.h);
    if (simBand && !warming) {
      // texel rows of the band (the sim's v runs with world y)
      const r0 = Math.max(0, Math.floor(((simBand[0] - dom[1]) / dom[3]) * simB!.h));
      const r1 = Math.min(simB!.h, Math.ceil(((simBand[1] - dom[1]) / dom[3]) * simB!.h));
      if (r1 > r0) {
        gl!.enable(gl!.SCISSOR_TEST);
        gl!.scissor(0, r0, simB!.w, r1 - r0);
        gl!.drawArrays(gl!.TRIANGLES, 0, 3);
        gl!.disable(gl!.SCISSOR_TEST);
      }
    } else gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    const tmp = simA; simA = simB; simB = tmp;
  }

  let frameNo = 0;
  function render(t: number, pan: number, L: IrisLook) {
    gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex2);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.useProgram(pRender);
    common(uR, t);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex);
    gl!.uniform1i(uR('uSim'), 0);
    gl!.activeTexture(gl!.TEXTURE5);
    gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex2);
    gl!.uniform1i(uR('uSimB'), 5);
    gl!.activeTexture(gl!.TEXTURE3);
    gl!.bindTexture(gl!.TEXTURE_2D, shoreTex);
    gl!.uniform1i(uR('uShore'), 3);
    gl!.activeTexture(gl!.TEXTURE4);
    gl!.bindTexture(gl!.TEXTURE_2D, foamTex);
    gl!.uniform1i(uR('uFoam'), 4);
    gl!.uniform2f(uR('uRes'), canvas.width, canvas.height);
    gl!.uniform1f(uR('uScale'), canvas.width / W);
    gl!.uniform1f(uR('uPan'), pan);
    gl!.uniform1f(uR('uSea'), S);
    gl!.uniform1f(uR('uIrisA'), L.a);
    gl!.uniform1f(uR('uIrisSoft'), L.soft);
    gl!.uniform1f(uR('uIrisBevel'), L.bevel);
    gl!.uniform1f(uR('uIrisShadow'), L.shadow);
    gl!.uniform1f(uR('uIrisBloom'), L.bloom);
    gl!.uniform1f(uR('uIrisGlow'), L.glow);
    gl!.uniform1f(uR('uIrisZoom'), L.zoom);
    gl!.uniform1f(uR('uIrisFull'), L.full);
    gl!.uniform1f(uR('uFrame'), frameNo++);
    gl!.uniform1f(uR('uDebug'), dbg.debug);
    gl!.uniform3f(uR('uGround'), ground[0], ground[1], ground[2]);
    { const n = parseInt(groundHex.slice(1), 16); gl!.uniform3f(uR('uGroundS'), ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); }
    const pal = WATER_PALETTE;
    const set = (n: string, hex: string) => { const c = hexToLin(hex); gl!.uniform3f(uR(n), c[0], c[1], c[2]); };
    set('P_deep', pal.deep); set('P_body', pal.body); set('P_body2', pal.body2); set('P_aer', pal.aerated);
    set('P_turq', pal.turq); set('P_rock', pal.rock); set('P_kelp', pal.kelp);
    set('P_foam', pal.foam); set('P_foamS', pal.foamShade); set('P_foamH', pal.foamHollow); set('P_lip', pal.lip); set('P_sky', pal.sky);
    set('P_amber', pal.amber);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  // ---- the clock: the water's own, real time, paused while unseen; never driven by scroll
  const still = dbg.still || reduced || window.innerWidth < 700;
  let t = dbg.t ?? (still ? STILL_T : 40);
  const pinnedT = dbg.t != null || still;

  function prewarm(toT: number, seconds: number) {
    init = true;
    warming = true;
    const dt = 1 / 60;
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) step(toT - seconds + i * dt, dt);
    warming = false;
  }

  // ---- scroll: pans the sea 1:1 and sets the iris target; the iris follows it (_australia-passage.ts)
  let fol: IrisFollow = { p: 0, v: 0 };
  let look: IrisLook = irisLook(0, 1, 1, 1);
  let shown = true;
  function scrollState() {
    let pan = (dbg.scroll ?? opts.getPan()) * (S - VH);
    pan = Math.min(S, Math.max(-VH, Number.isFinite(pan) ? pan : 0));
    let target = dbg.iris ?? (dbg.scroll != null ? 1 : opts.getIris());
    target = Math.min(1, Math.max(0, Number.isFinite(target) ? target : 0));
    const visible = shown && (dbg.scroll != null || (pan < S && target > 0) || fol.p > 0);
    return { pan, target, visible };
  }

  build();
  prewarm(t, still ? 16 : 14);
  {
    // already open at mount (a reload mid-sea): no opening is played
    const s0 = scrollState();
    fol = { p: s0.target, v: 0 };
  }

  let raf = 0, last = 0, acc = 0;
  let running = false;
  const frameTimes: number[] = [];
  let gpuMs = 0;
  let query: WebGLQuery | null = null;
  let perfEl: HTMLElement | null = null;
  if (dbg.perf) {
    perfEl = document.createElement('pre');
    perfEl.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;margin:0;padding:4px 8px;font:11px/1.4 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.55);border-radius:3px;pointer-events:none';
    document.body.appendChild(perfEl);
  }

  const win = window as unknown as { __water?: Record<string, unknown> };
  win.__water = { ready: false };

  function frame(now: number) {
    raf = 0;
    const s = scrollState();
    const dtReal = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    // the iris: a critically damped spring with a minimum opening time, eased into a radius
    if (dbg.iris != null || still) fol = { p: s.target, v: 0 };
    else fol = followIris(fol, s.target, dtReal);
    look = irisLook(fol.p, W, VH, VH);
    simBand = [s.pan - 0.6 * VH, s.pan + 1.6 * VH];
    const closed = fol.p <= 0 && s.target <= 0;
    if (!pinnedT && !closed) {
      acc += dtReal;
      const dt = 1 / 60;
      let n = 0;
      while (acc >= dt && n < 6) { t += dt; step(t, dt); acc -= dt; n++; }
      if (n === 6) acc = 0;
    }
    if (timer && !query) { query = gl!.createQuery(); gl!.beginQuery(timer.TIME_ELAPSED_EXT, query!); }
    render(t + (pinnedT ? 0 : acc), s.pan, look);
    opts.onIris?.(look, { W, H: VH });
    if (timer && query) {
      gl!.endQuery(timer.TIME_ELAPSED_EXT);
      const q = query;
      const poll = () => {
        if (gl!.getQueryParameter(q, gl!.QUERY_RESULT_AVAILABLE)) {
          gpuMs = gl!.getQueryParameter(q, gl!.QUERY_RESULT) / 1e6; gl!.deleteQuery(q); query = null;
        } else setTimeout(poll, 4);
      };
      setTimeout(poll, 4);
    }
    // frame time and graceful resolution
    frameTimes.push(dtReal * 1000);
    if (frameTimes.length > 90) frameTimes.shift();
    if (frameTimes.length === 90) {
      const avg = frameTimes.reduce((a, b) => a + b, 0) / 90;
      if (avg > 21 && quality > 0.55) { quality *= 0.85; sizeCanvas(); frameTimes.length = 0; }
      if (perfEl && dbg.perf) perfEl.textContent = `frame ${avg.toFixed(1)} ms · gpu ${gpuMs.toFixed(2)} ms · ${canvas.width}x${canvas.height} (q ${quality.toFixed(2)})`;
    }
    win.__water = { ready: true, t, iris: fol.p, irisA: look.a, pan: s.pan, quality, frame: frameNo, gpuMs, avg: frameTimes.length ? frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length : 0 };
    const animate = !still && !document.hidden && s.visible && !closed && (!pinnedT || fol.p !== s.target || fol.v !== 0);
    if (animate || (!pinnedT && !still && s.visible && !document.hidden && !closed)) { running = true; raf = requestAnimationFrame(frame); }
    else { running = false; last = 0; }
  }
  // debug: render now and hand back the canvas (for capture at device resolution)
  (window as unknown as { __waterShot?: () => string }).__waterShot = () => {
    const s = scrollState();
    render(t, s.pan, dbg.iris != null ? irisLook(dbg.iris, W, VH, VH) : look);
    return canvas.toDataURL('image/png');
  };
  let dead = false;
  function kick() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
  const onVis = () => { if (!document.hidden) kick(); };
  let rz = 0;
  const onResize = () => {
    clearTimeout(rz);
    rz = window.setTimeout(() => {
      const nw = host.clientWidth || window.innerWidth, nh = host.clientHeight || window.innerHeight;
      if (Math.abs(nw - W) < 2 && Math.abs(nh - VH) < 60) { sizeCanvas(); kick(); return; }
      build(); prewarm(t, 10); kick();
    }, 150);
  };
  window.addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', onResize);
  kick();
  void running;
  return {
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      clearTimeout(rz);
      window.removeEventListener('scroll', kick);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      perfEl?.remove();
      delete (window as unknown as { __waterShot?: unknown }).__waterShot;
    },
    setVisible(v: boolean) {
      shown = v;
      canvas.style.visibility = v ? '' : 'hidden';
      if (v) kick();
    },
    update() { kick(); },
    irisP() { return fol.p; },
  };
}
