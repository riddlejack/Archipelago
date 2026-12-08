// The water passage: one continuous top-down sea, SEA_SCREENS (4.4) viewport heights tall, that the page
// scrolls over: the reef the iris opens onto, the open swell over a bank, open water with a deep channel
// across it, a second reef, the sandy shallows, the swash, wet and dry sand, and at its foot the coast
// section's flat ground (the layout: _australia-passage.ts). It opens through an eight-sided iris in the
// library's black.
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
//     visible: true,          // optional; drawn from the start (default true)
//     near: true,             // optional; its buffers made and the sea prewarmed from the start (default true)
//   });
//   water.setVisible(false);  // hide and pause, nothing stepped or drawn (true: on screen; implies near)
//   water.setNear(true);      // a screen or so away: make the buffers and prewarm, a slice a frame; false (far,
//                             // hidden) lets the canvas and the scratch target go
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
//    gap, submerged reef (never exposed), a bank, a deep channel; a stream function for the mean currents.
//    Crest arrival times come from a downward eikonal march at the shallow-water speed, so crests slow,
//    bunch and bend over the reef, and run ahead over the channel.
//  - The swell (in the shaders): each crest has its own height, varying along its length; height
//    shoals by Green's law; past the breaking limit it is white water; the front is ragged.
//  - Simulation (GPU, one texel per two CSS px over the whole sea whatever the pixel ratio, coarser only past
//    SIM_PX texels; stepped only over the screen and 0.6 of a screen each way, so a longer sea costs nothing
//    more per frame; the aeration in one channel, so the 4.4-screen sea's state takes less memory, and less to
//    mip each frame, than the 2.8-screen sea's did): white water injected by breaking,
//    surge off the reef and the reef's flood; carried by the swell, the bores and the currents;
//    thinning into lace that lasts about ten seconds; aeration (milky water) that lasts about thirty.
//  - The surface is lit: a heightfield of swell, wind chop and ripple; body colour through the water
//    column by depth over sand and reef; sky by Fresnel; foam as a churned, lit mass with a bubbly
//    fringe and lace beyond.
//  - The swash (analytic, per column): each crest runs up as a glassy sheet, stalls with a wrack line,
//    draws back leaving lace and wet sand that dries.
//  - Drawn within a budget of RENDER_PX canvas pixels whatever the window and the pixel ratio (the browser
//    scales it up), dithered. It follows the room's governor (components/room/governor.ts): the render's scale
//    first, then the simulation's rate, then the frame rate, and at the last tier a still frame that still pans.
//  - Nothing is stepped or drawn while it is off screen. Its programs, noise, foam and bathymetry are prepared in
//    slices on idle time from mount; the simulation's buffers are made, and the sea prewarmed (a slice a frame:
//    the first 3.3 screens, then the rest), only once it is near (setNear); when it is far the canvas and the
//    scratch target are let go (its state is kept, so a return needs no new prewarm).

import { VS, BAKE_FS, SIM_FS, RENDER_FS, FOAM_BAKE_FS } from './_australia-water-glsl';
import { SAND_GROUND, WATER_PALETTE } from './_australia-water-palette';
import { SEA_SCREENS, OPEN_AT_VH, OPEN_VH, followIris, irisLook, type IrisFollow, type IrisLook } from './_australia-passage';
import { governor } from '../../components/room/governor';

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
  /** on screen from the start (default true); see setVisible */
  visible?: boolean;
  /** near from the start (default true): its buffers are made and the sea prewarmed on idle time; see setNear */
  near?: boolean;
}

export interface WaterHandle {
  /** stop, release the GL context and remove the canvas */
  destroy(): void;
  /** false hides the canvas and pauses the clock and the loop (nothing stepped or drawn); true resumes */
  setVisible(visible: boolean): void;
  /** true: the sea will be wanted soon (a screen or so away): make its buffers and prewarm it on idle time;
   *  false (and hidden): let the buffers go */
  setNear(near: boolean): void;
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

/** The bathymetry built at once (a resize). */
function buildBathy(W: number, VH: number, cDeep: number): Bathy {
  const g = bathySlices(W, VH, cDeep);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** The same, in slices of a few milliseconds each (it yields between them), so building it never holds up a frame. */
function* bathySlices(W: number, VH: number, cDeep: number): Generator<void, Bathy, void> {
  // Laid out in viewport heights (see _australia-passage.ts). The sea was drawn on DRAWN_SCREENS (2.8): above
  // OPEN_AT_VH everything is measured from the sea's top as drawn (yv); below the open water everything is measured
  // from the foot, as the same point on the sea as drawn (yvF = yv - OPEN_VH, its noise read there too), so both keep
  // their size, shape and look at any SEA_SCREENS; the open water and its deep channel lie between. (The beach and
  // everything below the bar were drawn on a 2.5-screen sea and are measured from its foot: OFF.)
  const S = SEA_SCREENS * VH, OFF = SEA_SCREENS - 2.5, E = OPEN_VH;
  const y0 = -0.5 * VH, domH = S + 0.5 * VH;
  const bw = 320;
  const bh = Math.round((bw * domH) / W);
  const data = new Float32Array(bw * bh * 4);
  const L = 0.55 * VH; // length scale of the rock shapes
  /** the shoreline, viewport heights from the sea's top */
  const shoreV = (X: number) =>
    2.5 * (0.80 + 0.035 * Math.pow(X - 0.55, 2) * 4 - 0.012 * Math.sin(X * 6.283 * 1.15 + 0.6) + 0.012 * (fbm(X * 3.0, 0.5, 7, 3) - 0.5)) + OFF;
  /** How far down the open water a point is: 0 above it, 1 below it, linear across it with eased ends (C1). The floor's
   *  distance from the shore is measured through it, so the floor runs on nearly level, off the bank's foot, across. */
  const OPEN_EASE = Math.min(0.5, 0.25 / Math.max(E, 1e-6));
  const openW = (yv: number) => {
    if (E <= 0) return yv < OPEN_AT_VH ? 0 : 1;
    const u = (yv - OPEN_AT_VH) / E, e = OPEN_EASE, k = 1 / (1 - e);
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    if (u < e) return (k * u * u) / (2 * e);
    if (u > 1 - e) return 1 - (k * (1 - u) * (1 - u)) / (2 * e);
    return k * (u - e / 2);
  };
  // The deep channel across the open water: a wide trough with a flat floor about 18 m down and soft walls, crossing at
  // a slant (lower to the right) and wandering a little, so its walls are never a ruled line. The swell runs clean and
  // quick over it (no crest steep enough to spill) and the crest lines lead a little where they cross it. Its centre and
  // half-width per column, viewport heights.
  const chC = new Float32Array(bw), chH = new Float32Array(bw);
  for (let i = 0; i < bw; i++) {
    const X = (i + 0.5) / bw;
    chC[i] = OPEN_AT_VH + E * (0.5 + 0.1 * (X - 0.5)) + 0.04 * Math.sin(6.283 * (1.2 * X + 0.15)) + 0.06 * (fbm(X * 2.6, 3.7, 81, 3) - 0.5);
    chH[i] = 0.24 * (0.85 + 0.3 * fbm(X * 1.9, 5.3, 83, 2));
  }
  const hArr = new Float32Array(bw * bh);
  for (let j = 0; j < bh; j++) {
    const y = y0 + ((j + 0.5) / bh) * domH;
    const yv = y / VH;
    const Yt = yv / 2.5; // the top's features, as a share of the 2.5-screen sea they were drawn on
    const w = openW(yv);
    const yvF = yv - E, yF = y - E * VH; // the same point on the sea as drawn, for everything below the open water
    for (let i = 0; i < bw; i++) {
      const X = (i + 0.5) / bw;
      const x = X * W;
      // seaward distance from the beach, as a share of a 2.5-screen sea: above the open water from the shore as drawn,
      // below it from the shore as it lies now (the same thing, for the same point of the drawn sea)
      const d = (shoreV(X) - yv) / 2.5 - (E / 2.5) * (1 - w);
      let h: number;
      if (d > 0) {
        h = 17 * (1 - Math.exp(-d / 0.62));
        if (w > 0 && w < 1) {
          // the deep channel
          if (Math.abs(yv - chC[i]) < 0.5) {
            const wall = (fbm(x / (0.4 * VH), y / (0.4 * VH), 85, 3) - 0.5) * 0.35;
            const into = 1 - smooth(0.5, 1.2, Math.abs(yv - chC[i]) / chH[i] + wall);
            if (into > 0) h += (18 + 3 * (fbm(x / (0.8 * VH), y / (0.8 * VH), 87, 2) - 0.5) - h) * into;
          }
          // past it the floor rises again before the second reef, more to the left where the reef is not, to under 6 m:
          // the swell steepens there and the biggest crests of a set cap again
          const u = (yv - OPEN_AT_VH) / E;
          h -= 1.6 * Math.exp(-Math.pow((u - 0.86) / 0.09, 2)) * (1 - smooth(0.92, 1.0, u)) * (1.15 - 0.6 * X) * (0.75 + 0.5 * fbm(x / (0.8 * VH), y / (0.8 * VH), 89, 2));
        }
        // the bank under the open swell: a broad rise to about 5 m, so the bigger crests of a set steepen,
        // cap and spill in lines while the smaller ones pass
        const bank = Math.exp(-Math.pow((yv - 1.15) / 0.3, 2)) * (0.75 + 0.25 * fbm(X * 2.3, yv * 1.4 + 4.1, 13, 3));
        const hBank = 4.7 + 1.4 * (fbm(x / (0.7 * VH), y / (0.7 * VH), 17, 3) - 0.5);
        h = Math.min(h, h + (hBank - h) * bank);
        // sand bar with a gap (the rip)
        const bar = 0.9 * Math.exp(-Math.pow((d - 0.11) / 0.03, 2)) * (1 - Math.exp(-Math.pow((X - 0.63) / 0.06, 2)));
        h -= bar * (0.8 + 0.4 * fbm(X * 5, 1.3, 11, 2));
        // gentle undulation of the sandy floor (as drawn above and below the open water; the two mixed across it)
        const undT = w < 1 ? fbm(x / (0.9 * VH), y / (0.9 * VH), 3, 3) : 0, undF = w > 0 ? fbm(x / (0.9 * VH), yF / (0.9 * VH), 3, 3) : 0;
        h *= 0.9 + 0.2 * (undT + (undF - undT) * w);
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
      // the second reef, below the open water and toward the right, with a smaller outlier beyond it: measured from the
      // foot, its shape from its own warp at the same point of the sea as drawn (-0.28, nothing, far from it, so the
      // smooth max below adds nothing to the other reefs)
      const by2 = (yvF - 1.68) / 0.17, by3 = (yvF - 1.58) / 0.1;
      let r2 = -0.28;
      if (Math.abs(by2) < 4 || Math.abs(by3) < 4) {
        const bx2 = (X - 0.72) * W / (0.5 * VH) - 0.2 * by2;
        const bx3 = (X - 0.97) * W / (0.28 * VH);
        const env2 = Math.exp(-(bx2 * bx2 + by2 * by2)) + 0.7 * Math.exp(-(bx3 * bx3 + by3 * by3));
        const wyF = yF / L;
        const qxF = wx + 0.8 * (fbm(wx * 0.7, wyF * 0.7, 21, 3) - 0.5);
        const qyF = wyF + 0.8 * (fbm(wx * 0.7 + 5.2, wyF * 0.7 + 1.3, 22, 3) - 0.5);
        const knob2 = fbm(qxF * 2.0 + 7.3, qyF * 2.0 + 1.1, 45, 4) - 0.5;
        r2 = env2 * (0.05 + 0.9 * knob2 + 0.25 * (fbm(qxF * 0.9 + 2.2, qyF * 0.9, 49, 3) - 0.5)) - 0.03 - 0.25 * (1 - Math.min(1, env2 * 3));
      }
      const ra = r * band - (1 - band) * 0.25, kS = 0.04;
      const rock = kS * Math.log(Math.exp(ra / kS) + Math.exp(rc / kS) + Math.exp(r2 / kS));   // a smooth max: no crease where reefs meet
      if (rock > 0 && d > 0) {
        // (no rock lies near the middle of the open water: above it the rock is the top's, below it the second reef's)
        const inner = smooth(0.0, 0.16, rock);
        const hRock = 3.0 - 2.0 * inner + 0.9 * (fbm(wx * 3, (w > 0.5 ? yF : y) / L * 3, 51, 3) - 0.5);
        h = Math.min(h, h + (Math.max(hRock, 0.7) - h) * smooth(0.0, 0.05, rock));
      }
      hArr[j * bw + i] = h;
      const o = (j * bw + i) * 4;
      data[o] = h;
      data[o + 1] = rock;
    }
    if (j % 12 === 11) yield;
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
    if (j % 128 === 127) yield;
  }
  yield;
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
  yield;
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
    const w = openW(y / VH), yF = y - E * VH;
    // from the foot: on the 2.5-screen sea the beach was drawn on, and on the 2.8-screen sea the second reef was
    const YB = (y / VH - OFF) / 2.5, YtF = (y / VH - E) / 2.5;
    for (let i = 0; i < bw; i++) {
      const X = (i + 0.5) / bw;
      const x = X * W;
      const g = (Yn: number, cx: number, cy: number, sx: number, sy: number) =>
        Math.exp(-(Math.pow((X - cx) / sx, 2) + Math.pow((Yn - cy) / sy, 2)));
      let psi = 0;
      const rip = 0.024 * VH * 0.09 * W;
      psi += rip * (g(YB, 0.55, 0.72, 0.075, 0.06) - g(YB, 0.71, 0.72, 0.075, 0.06));
      psi += 0.6 * rip * (g(YB, 0.33, 0.68, 0.1, 0.05) - g(YB, 0.15, 0.66, 0.1, 0.05));
      // slow broad eddies (as drawn above and below the open water; the two mixed across it)
      const edT = w < 1 ? fbm(x / (0.8 * VH), y / (0.8 * VH), 61, 3) : 0, edF = w > 0 ? fbm(x / (0.8 * VH), yF / (0.8 * VH), 61, 3) : 0;
      psi += 0.004 * VH * 0.6 * VH * (edT + (edF - edT) * w - 0.5) * 2;
      // water drawn round the second reef
      psi += 0.6 * rip * g(YtF, 0.7, 0.66, 0.16, 0.08);
      data[(j * bw + i) * 4 + 3] = psi;
    }
    if (j % 96 === 95) yield;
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
interface Pending { p: WebGLProgram; fs: WebGLShader; src: string; }
/** Compile and link without waiting on the driver (it compiles in parallel where KHR_parallel_shader_compile is
 *  offered); finishProgram checks the result once it is done. */
function startProgram(gl: WebGL2RenderingContext, vs: WebGLShader, src: string): Pending {
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, src);
  gl.compileShader(fs);
  const p = gl.createProgram()!;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  return { p, fs, src };
}
function finishProgram(gl: WebGL2RenderingContext, x: Pending): WebGLProgram {
  if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) {
    const log = gl.getShaderInfoLog(x.fs) || gl.getProgramInfoLog(x.p);
    console.error(log, x.src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
    throw new Error('water shader: ' + log);
  }
  return x.p;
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

/** The simulation's state: tex (RGBA16F: white water, lace, the lace's displacement) and tex2, the aeration, one channel
 *  (R16F: the shaders read only its .r), both with mips, written together. */
interface Target2 { tex: WebGLTexture; tex2: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number; }
function target2(gl: WebGL2RenderingContext, w: number, h: number, levels: number, fmt2: number = gl.R16F): Target2 {
  const mk = (fmt: number) => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  };
  const tex = mk(gl.RGBA16F), tex2 = mk(fmt2);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, tex2, 0);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok && fmt2 !== gl.RGBA16F) {
    // (a driver that will not draw to two formats at once: the aeration as it was, four channels)
    gl.deleteTexture(tex);
    gl.deleteTexture(tex2);
    gl.deleteFramebuffer(fb);
    return target2(gl, w, h, levels, gl.RGBA16F);
  }
  return { tex, tex2, fb, w, h };
}

// ---------------------------------------------------------------- budgets
/** The render's budget in canvas pixels, whatever the window and the pixel ratio. The sea is soft, so it is drawn at
 *  about one canvas pixel per CSS pixel on a 2000 x 1200 window (where the canvas, widened to put the iris on the
 *  photographs' column, is 2340 CSS px wide: about 2420 x 1240 canvas px) and the browser scales it up; on a 2x screen only
 *  the finest hairlines of the lace and the caustics on the sand are a little softer than at device resolution. */
const RENDER_PX = 3e6;
/** The simulation's budget in texels over the whole sea: one texel per two CSS px as it was built, coarser only on a
 *  window so large that it would pass this; never by the pixel ratio. At 2000 x 1200 the 4.4-screen sea and the half
 *  screen above it are 2340 x 5880 CSS px: 3.44 M texels. A texel is 10 bytes in each of the two targets (RGBA16F and the
 *  one-channel aeration), about 27 with both and their mips: 92 MB there, where the 2.8-screen sea's 2.32 M texels took
 *  99 MB while the aeration had four channels; 101 MB at this budget, 102 at the old one (2.4 M). The mips made each drawn
 *  frame are of fewer bytes too (34 MB of level 0 against 37), and a step draws only the band near the screen (simBand),
 *  so the longer sea costs no more a frame. */
const SIM_PX = 3.8e6;
/** The room's governor (components/room/governor.ts), tier by tier, the cheapest step first: the render's scale against
 *  its budget, then the simulation's rate, then the frame rate (0: the display's); at the last tier the clock stops and
 *  the sea is a still frame, still panned with the page. */
const TIERS: { scale: number; simHz: number; fps: number }[] = [
  { scale: 1, simHz: 60, fps: 0 },
  { scale: 0.85, simHz: 60, fps: 0 },
  { scale: 0.7, simHz: 30, fps: 0 },
  { scale: 0.6, simHz: 30, fps: 30 },
  { scale: 0.6, simHz: 0, fps: 30 },
];
/** Before the sea is first seen, this many seconds of its own time are stepped (so the foam, the lace and the milky water
 *  already run as they would): all but the last WARM_FINE_S at 20 steps a second (the white water's fronts move under
 *  two texels a step; its decays and the milky water's spread are rates, so they come out the same), the last at 60,
 *  as it runs. WARM_SLICE steps a frame while it is near, never while it is far. A step of WARM_FIRST_VH screens of sea
 *  costs about 0.7 ms of GPU on an M-series Mac, so that much is about a quarter of a second of GPU, spread over 36 frames.
 *  A longer sea is prewarmed in two parts: first the WARM_FIRST_VH screens of it nearest the screen (from the top when
 *  arriving from above: the area the 2.8-screen sea had, at the same cost), which the first frame waits for; then the
 *  rest, at the same cost a frame while the sea is unseen and a quarter of it once it is drawn, in its own ping-pong of
 *  the two targets so that its steps never mix with the band's. Should the screen come near the rest before it is done,
 *  the rest is finished at once. */
const WARM_S = 14;
const WARM_FINE_S = 2;
const WARM_SLICE = 10;
const WARM_FIRST_VH = 3.3;

/** The baked foam potentials (RGBA floats, FOAM_BAKE_FS read back), each channel equalised in place so that "foam
 *  where the potential is above 1 - a" covers a fraction a of the water. A generator that yields between passes (a few
 *  milliseconds each); shared with the coast's shallows (_coast-shallows.ts), which bakes its own copy. */
export function* equaliseFoam(px: Float32Array): Generator<void, void, void> {
  const BINS = 4096;
  const n = px.length / 4;
  for (let c = 0; c < 4; c++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = c; i < px.length; i += 4) { const v = px[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = hi - lo || 1;
    const hist = new Float64Array(BINS);
    for (let i = c; i < px.length; i += 4) hist[Math.min(BINS - 1, Math.floor(((px[i] - lo) / span) * BINS))]++;
    yield;
    const cdf = new Float32Array(BINS);
    let acc2 = 0;
    for (let k = 0; k < BINS; k++) { acc2 += hist[k]; cdf[k] = acc2 / n; }
    for (let i = c; i < px.length; i += 4) {
      const x = ((px[i] - lo) / span) * BINS - 0.5;
      const k = Math.max(0, Math.min(BINS - 2, Math.floor(x)));
      const f = Math.min(1, Math.max(0, x - k));
      px[i] = cdf[k] * (1 - f) + cdf[k + 1] * f;
    }
    yield;
  }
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
  canvas.width = canvas.height = 1; // nothing allocated until the sea is near
  host.appendChild(canvas);
  const fallback = () => { canvas.style.background = `linear-gradient(#06476a, #07536d 40%, #4f97a4 70%, ${groundHex} 90%)`; };
  const clampIris = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  const noop: WaterHandle = { destroy() { canvas.remove(); }, setVisible(v) { canvas.style.visibility = v ? '' : 'hidden'; }, setNear() {}, update() {}, irisP: () => clampIris(opts.getIris()) };
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
    fallback();
    return noop;
  }
  const floatLinear = !!gl.getExtension('OES_texture_float_linear');
  const timer = dbg.perf ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const gov = governor();

  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, VS);
  gl.compileShader(vs);
  const pend = { bake: startProgram(gl, vs, BAKE_FS), foam: startProgram(gl, vs, FOAM_BAKE_FS), sim: startProgram(gl, vs, SIM_FS), render: startProgram(gl, vs, RENDER_FS) };
  /** set while finishing at once: wait on the driver instead of polling it */
  let sync = false;
  const linked = (x: Pending) => sync || !par || !!gl.getProgramParameter(x.p, par.COMPLETION_STATUS_KHR);
  let pSim: WebGLProgram | null = null, pRender: WebGLProgram | null = null;
  const loc = (p: WebGLProgram) => {
    const cache = new Map<string, WebGLUniformLocation | null>();
    return (n: string) => {
      if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n));
      return cache.get(n)!;
    };
  };
  let uS: (n: string) => WebGLUniformLocation | null = () => null;
  let uR: (n: string) => WebGLUniformLocation | null = () => null;

  // baked once: the noise, and the foam potentials (equalised so a threshold maps to a coverage fraction)
  const NOISE = 512;
  const FOAM = 1024;
  let noise: Target | null = null;
  let foamTex: WebGLTexture | null = null;

  // sizes and size-dependent resources
  let W = 0, VH = 0, S = 0, cDeep = 0;
  let dom: [number, number, number, number] = [0, 0, 0, 0];
  let builtW = 0, builtVH = 0;
  let bathyTex: WebGLTexture | null = null, shoreTex: WebGLTexture | null = null;
  let simA: Target2 | null = null, simB: Target2 | null = null;
  /** CSS px per simulation texel (2 as built) */
  let simTexel = 2;
  let tier = gov.tier;
  const T = () => TIERS[Math.min(TIERS.length - 1, Math.max(0, tier))];
  const dprCap = () => Math.min(2, window.devicePixelRatio || 1);
  /** canvas px per CSS px: the budget's, the tier's share of that, never more than the device's */
  const renderScale = () => Math.min(dprCap(), Math.sqrt(RENDER_PX / Math.max(1, W * VH))) * T().scale;

  function sizeCanvas() {
    if (!simB) return;
    const s = renderScale();
    const cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(VH * s));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
  }

  function measure() {
    W = host.clientWidth || window.innerWidth;
    VH = host.clientHeight || window.innerHeight;
    S = SEA_SCREENS * VH;
    cDeep = 0.055 * VH;
    dom = [0, -0.5 * VH, W, S + 0.5 * VH];
  }
  function uploadBathy(b: Bathy) {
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
    builtW = W;
    builtVH = VH;
  }
  /** after a resize: the bathymetry again if the sea's size has changed (at once; a resize is rare) */
  function ensureSize(): boolean {
    const nw = host.clientWidth || window.innerWidth, nh = host.clientHeight || window.innerHeight;
    if (Math.abs(nw - builtW) < 2 && Math.abs(nh - builtVH) < 60) return false;
    measure();
    uploadBathy(buildBathy(W, VH, cDeep));
    return true;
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
    gl!.bindTexture(gl!.TEXTURE_2D, noise!.tex);
    gl!.uniform1i(u('uNoise'), 2);
  }

  let init = true;
  let fullNext = false;
  let mipsDirty = true;
  /** the band of the sea the simulation steps, world CSS px (null: all of it). Only the screen and 0.6 of a screen
   *  each way are stepped, so a longer sea costs nothing more per frame; the rest holds its last state (the
   *  render's widest blur reaches under 0.1 of a screen past the screen's edge). */
  let simBand: [number, number] | null = null;
  /** One step of the sea's rows y0..y1 (world CSS px; null: all of it), read from `src` and drawn into `dst`; false if no
   *  row was drawn. With dt 0 it is an exact copy of those rows (every change in it is a rate times dt, every clamp a
   *  no-op on a state it has already clamped). */
  function stepRows(src: Target2, dst: Target2, t: number, dt: number, rows: [number, number] | null, first: boolean): boolean {
    // texel rows (the sim's v runs with world y)
    const r0 = rows ? Math.max(0, Math.floor(((rows[0] - dom[1]) / dom[3]) * dst.h)) : 0;
    const r1 = rows ? Math.min(dst.h, Math.ceil(((rows[1] - dom[1]) / dom[3]) * dst.h)) : dst.h;
    if (r1 <= r0) return false;
    gl!.useProgram(pSim);
    common(uS, t);
    gl!.uniform1f(uS('uDt'), dt);
    gl!.uniform1f(uS('uInit'), first ? 1 : 0);
    gl!.uniform1f(uS('uSimK'), 2 / simTexel);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, src.tex);
    gl!.uniform1i(uS('uPrev'), 0);
    gl!.activeTexture(gl!.TEXTURE5);
    gl!.bindTexture(gl!.TEXTURE_2D, src.tex2);
    gl!.uniform1i(uS('uPrevB'), 5);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, dst.fb);
    gl!.viewport(0, 0, dst.w, dst.h);
    if (rows) {
      gl!.enable(gl!.SCISSOR_TEST);
      gl!.scissor(0, r0, dst.w, r1 - r0);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      gl!.disable(gl!.SCISSOR_TEST);
    } else gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    return true;
  }
  /** The rows the band's (and the first prewarm's) steps may draw: any of `rows` (null: the whole sea) except the rest of
   *  a longer sea while it is still warming in its own ping-pong (it lies at one end of the sea). */
  function ownRows(rows: [number, number] | null): [number, number] | null {
    if (!rest) return rows;
    const [a, b] = rows ?? [dom[1], dom[1] + dom[3]];
    return rest.rows[0] > dom[1] ? [a, Math.min(b, rest.rows[0])] : [Math.max(a, rest.rows[1]), b];
  }
  /** A step of the band near the screen (or, `full`, of the whole sea), from simA into simB, which then swap. */
  function step(t: number, dt: number, full: boolean) {
    if (fullNext) {
      full = true;
      fullNext = false;
    }
    const drew = stepRows(simA!, simB!, t, dt, ownRows(full ? null : simBand), init);
    init = false;
    if (!drew) return;
    const tmp = simA; simA = simB; simB = tmp;
    mipsDirty = true;
  }

  let frameNo = 0;
  function render(t: number, pan: number, L: IrisLook) {
    if (mipsDirty) {
      gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex);
      gl!.generateMipmap(gl!.TEXTURE_2D);
      gl!.bindTexture(gl!.TEXTURE_2D, simA!.tex2);
      gl!.generateMipmap(gl!.TEXTURE_2D);
      mipsDirty = false;
    }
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
    gl!.uniform1f(uR('uSimLod'), Math.log2(simTexel / 2));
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

  // ---- the preparation: programs, the baked noise and foam, the bathymetry for this window, in slices on idle time
  let failed = false;
  let dead = false;
  function fail(e: unknown) {
    failed = true;
    console.error('water:', e);
    freeSim();
    fallback();
  }
  function* prepare(): Generator<void, void, void> {
    while (!linked(pend.bake)) yield;
    const pBake = finishProgram(gl!, pend.bake);
    noise = target(gl!, NOISE, NOISE, gl!.RGBA16F, Math.log2(NOISE) + 1);
    gl!.bindTexture(gl!.TEXTURE_2D, noise.tex);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.REPEAT);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.REPEAT);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, noise.fb);
    gl!.viewport(0, 0, NOISE, NOISE);
    gl!.useProgram(pBake);
    gl!.uniform2f(gl!.getUniformLocation(pBake, 'uSize'), NOISE, NOISE);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.bindTexture(gl!.TEXTURE_2D, noise.tex);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.deleteProgram(pBake);
    yield;
    // the foam potentials: drawn in strips, read back behind a fence (no stall), equalised on the CPU a pass at a time
    while (!linked(pend.foam)) yield;
    const pF = finishProgram(gl!, pend.foam);
    const tgt = target(gl!, FOAM, FOAM, gl!.RGBA32F, 1);
    for (let y = 0; y < FOAM; y += 128) {
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, tgt.fb);
      gl!.viewport(0, 0, FOAM, FOAM);
      gl!.useProgram(pF);
      gl!.uniform2f(gl!.getUniformLocation(pF, 'uSize'), FOAM, FOAM);
      gl!.enable(gl!.SCISSOR_TEST);
      gl!.scissor(0, y, FOAM, 128);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      gl!.disable(gl!.SCISSOR_TEST);
      gl!.flush();
      yield;
    }
    const px = new Float32Array(FOAM * FOAM * 4);
    {
      const pbo = gl!.createBuffer()!;
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, tgt.fb);
      gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, pbo);
      gl!.bufferData(gl!.PIXEL_PACK_BUFFER, px.byteLength, gl!.STREAM_READ);
      gl!.readPixels(0, 0, FOAM, FOAM, gl!.RGBA, gl!.FLOAT, 0);
      gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, null);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
      const fence = gl!.fenceSync(gl!.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
      gl!.flush();
      while (!sync && gl!.clientWaitSync(fence, 0, 0) === gl!.TIMEOUT_EXPIRED) yield;
      gl!.deleteSync(fence);
      gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, pbo);
      gl!.getBufferSubData(gl!.PIXEL_PACK_BUFFER, 0, px);
      gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, null);
      gl!.deleteBuffer(pbo);
      gl!.deleteTexture(tgt.tex);
      gl!.deleteFramebuffer(tgt.fb);
      gl!.deleteProgram(pF);
    }
    yield;
    yield* equaliseFoam(px);
    const ft = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, ft);
    gl!.texStorage2D(gl!.TEXTURE_2D, 11, gl!.RGBA16F, FOAM, FOAM);
    for (let y = 0; y < FOAM; y += 256) {
      gl!.bindTexture(gl!.TEXTURE_2D, ft);
      gl!.texSubImage2D(gl!.TEXTURE_2D, 0, 0, y, FOAM, 256, gl!.RGBA, gl!.FLOAT, px, y * FOAM * 4);
      yield;
    }
    gl!.bindTexture(gl!.TEXTURE_2D, ft);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.REPEAT);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.REPEAT);
    foamTex = ft;
    yield;
    // the sea for this window
    measure();
    uploadBathy(yield* bathySlices(W, VH, cDeep));
    while (!linked(pend.sim) || !linked(pend.render)) yield;
    pSim = finishProgram(gl!, pend.sim);
    pRender = finishProgram(gl!, pend.render);
    uS = loc(pSim);
    uR = loc(pRender);
  }
  let prep: Generator<void, void, void> | null = prepare();
  /** run the preparation until `until` (performance.now()), or to its end; true once it is done */
  function runPrep(until: number): boolean {
    if (!prep) return !failed;
    try {
      for (;;) {
        if (prep.next().done) {
          prep = null;
          return true;
        }
        if (performance.now() >= until) return false;
      }
    } catch (e) {
      prep = null;
      fail(e);
      return false;
    }
  }

  // ---- the simulation's buffers: made (and the sea prewarmed) only while it is near. When it is far the scratch target
  // and the canvas are let go; the sea's own state (simA) is kept, so coming back needs no new prewarm (its clock stood
  // still meanwhile, as it does whenever it is off screen).
  interface Warm { i: number; n1: number; dt1: number; n2: number; dt2: number; toT: number }
  /** the prewarm of the sea's first part (all of it, if it is short): the first frame waits for it */
  let warm: Warm | null = null;
  /** the prewarm of the rest of a longer sea (past WARM_FIRST_VH): its rows, at one end of the sea, and the target that holds their
   *  latest state (null before its first step). Its steps read that target and draw the other, so they never mix with the
   *  band's (which swap the two); the band leaves its rows alone until it is done. */
  let rest: (Warm & { rows: [number, number]; at: Target2 | null }) | null = null;
  function drop(x: Target2 | null) {
    if (x) { gl!.deleteTexture(x.tex); gl!.deleteTexture(x.tex2); gl!.deleteFramebuffer(x.fb); }
  }
  function freeSim() {
    drop(simA);
    drop(simB);
    simA = simB = null;
    warm = rest = null;
    if (canvas.width !== 1 || canvas.height !== 1) canvas.width = canvas.height = 1;
  }
  function releaseFar() {
    if (warm) return freeSim();
    // (the rest's latest state may go with the scratch target: it is warmed again, from the start, when near)
    if (rest && rest.at === simB) {
      rest.i = 0;
      rest.at = null;
    }
    drop(simB);
    simB = null;
    if (canvas.width !== 1 || canvas.height !== 1) canvas.width = canvas.height = 1;
  }
  /** the rows of a longer sea prewarmed second: the end further from the screen (null: the sea is prewarmed at once) */
  function restRows(): [number, number] | null {
    const F = WARM_FIRST_VH * VH, top = dom[1], bot = dom[1] + dom[3];
    if (dom[3] <= F + 0.05 * VH) return null;
    return scrollState().pan + 0.5 * VH < (top + bot) / 2 ? [top + F, bot] : [top, bot - F];
  }
  function allocSim() {
    freeSim();
    simTexel = Math.max(2, Math.sqrt((W * dom[3]) / SIM_PX));
    const sw = Math.ceil(W / simTexel), sh = Math.ceil(dom[3] / simTexel);
    const levels = Math.floor(Math.log2(Math.max(sw, sh))) + 1;
    simA = target2(gl!, sw, sh, levels);
    simB = target2(gl!, sw, sh, levels);
    sizeCanvas();
    // (the still frame keeps the prewarm it was composed with: 16 s at 60 steps a second)
    const sched = (): Warm => still
      ? { i: 0, n1: 0, dt1: 1 / 60, n2: 16 * 60, dt2: 1 / 60, toT: t }
      : { i: 0, n1: (WARM_S - WARM_FINE_S) * 20, dt1: 1 / 20, n2: WARM_FINE_S * 60, dt2: 1 / 60, toT: t };
    // (the rest first, so that the first part's steps already leave its rows alone)
    const rr = restRows();
    rest = rr ? { ...sched(), rows: rr, at: null } : null;
    warm = sched();
  }
  /** a slice of the rest's prewarm: as much GPU a frame as a slice of the first part's while the sea is unseen (or
   *  still), a quarter of that while it is drawn and running */
  function restSlice(): number {
    if (!rest) return 0;
    const share = (WARM_FIRST_VH * VH) / Math.max(1, rest.rows[1] - rest.rows[0]);
    return Math.max(2, Math.round(WARM_SLICE * share * (shown && !still ? 0.25 : 1)));
  }
  function restSteps(max: number) {
    const w = rest;
    if (!w || !simA || !simB) return;
    const end = Math.min(w.n1 + w.n2, w.i + max);
    const t0 = w.toT - w.n1 * w.dt1 - w.n2 * w.dt2;
    for (; w.i < end; w.i++) {
      const src = w.at ?? simA, dst = src === simA ? simB : simA;
      if (w.i < w.n1) stepRows(src, dst, t0 + w.i * w.dt1, w.dt1, w.rows, w.i === 0);
      else stepRows(src, dst, t0 + w.n1 * w.dt1 + (w.i - w.n1) * w.dt2, w.dt2, w.rows, w.i === 0);
      w.at = dst;
    }
    if (w.i < w.n1 + w.n2) return;
    // done: its latest state into the target that is drawn and that the band reads (a step of no time is a copy)
    if (w.at && w.at !== simA) stepRows(w.at, simA, w.toT, 0, w.rows, false);
    rest = null;
    mipsDirty = true;
  }
  /** the buffers for drawing: both targets and the canvas (only the scratch target and the canvas after a while away) */
  function ensureBuffers() {
    if (!simA) {
      ensureSize();
      allocSim();
    } else if (!simB) {
      simB = target2(gl!, simA.w, simA.h, Math.floor(Math.log2(Math.max(simA.w, simA.h))) + 1);
      // (a new scratch target is empty: the next step writes the whole sea into it, not only the band on screen)
      fullNext = true;
      sizeCanvas();
    }
  }
  function warmSteps(max: number) {
    const w = warm;
    if (!w) return;
    if (w.i === 0) init = true;
    const end = Math.min(w.n1 + w.n2, w.i + max);
    const t0 = w.toT - w.n1 * w.dt1 - w.n2 * w.dt2;
    for (; w.i < end; w.i++) {
      if (w.i < w.n1) step(t0 + w.i * w.dt1, w.dt1, true);
      else step(t0 + w.n1 * w.dt1 + (w.i - w.n1) * w.dt2, w.dt2, true);
    }
    if (w.i >= w.n1 + w.n2) warm = null;
  }
  const ready = () => !prep && !failed && !!simA && !!simB && !warm;
  /** whatever is still to do before the sea can be drawn, at once (it is wanted on screen now) */
  function finishNow() {
    sync = true;
    runPrep(Infinity);
    if (!failed) {
      ensureBuffers();
      warmSteps(Infinity);
    }
    sync = false;
  }

  // ---- scroll: pans the sea 1:1 and sets the iris target; the iris follows it (_australia-passage.ts)
  let shown = opts.visible ?? true;
  let near = opts.near ?? true;
  const target0 = () => clampIris(dbg.iris ?? (dbg.scroll != null ? 1 : opts.getIris()));
  // already open at mount (a reload mid-sea): no opening is played
  let fol: IrisFollow = { p: target0(), v: 0 };
  let look: IrisLook = irisLook(0, 1, 1, 1);
  function scrollState() {
    let pan = (dbg.scroll ?? opts.getPan()) * (S - VH);
    pan = Math.min(S, Math.max(-VH, Number.isFinite(pan) ? pan : 0));
    return { pan, target: target0() };
  }

  let raf = 0, last = 0, acc = 0, lastDraw = 0, lastKey = '', lastP = 0;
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
    if (dead || failed || !shown || document.hidden) {
      last = 0;
      return;
    }
    const s = scrollState();
    const dtReal = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    // the iris: a critically damped spring with a minimum opening time, eased into a radius
    if (dbg.iris != null || still) fol = { p: s.target, v: 0 };
    else fol = followIris(fol, s.target, dtReal);
    // nothing of the sea on screen (the iris closed, or the page past its foot): no step, no draw; a scroll wakes it
    const open = dbg.scroll != null || (s.pan < S && s.target > 0) || fol.p > 0;
    if (!open && lastP <= 0) {
      last = 0;
      return;
    }
    if (!ready()) finishNow();
    if (!ready()) {
      last = 0;
      return;
    }
    // the rest of a longer sea, should the screen (and the render's widest blur) come near it before it is warm: at once
    if (rest && s.pan + 1.15 * VH > rest.rows[0] && s.pan - 0.15 * VH < rest.rows[1]) restSteps(Infinity);
    look = irisLook(fol.p, W, VH, VH);
    simBand = [s.pan - 0.6 * VH, s.pan + 1.6 * VH];
    const tr = T();
    const closed = fol.p <= 0 && s.target <= 0;
    const clock = !pinnedT && !closed && tr.simHz > 0;
    if (clock) {
      acc += dtReal;
      const dt = 1 / tr.simHz;
      const maxN = Math.ceil(0.1 * tr.simHz);
      let n = 0;
      while (acc >= dt && n < maxN) { t += dt; step(t, dt, false); acc -= dt; n++; }
      if (n === maxN) acc = 0;
    }
    // draw: every frame while the clock runs; otherwise when the pan, the iris or the size has changed; at most at the
    // tier's frame rate
    const key = `${s.pan.toFixed(1)}|${look.a.toFixed(2)}|${look.p}|${canvas.width}x${canvas.height}`;
    const changed = clock || key !== lastKey;
    const due = !tr.fps || now - lastDraw >= 1000 / tr.fps - 3;
    if (changed && due) {
      if (timer && !query) { query = gl!.createQuery(); gl!.beginQuery(timer.TIME_ELAPSED_EXT, query!); }
      render(t + (pinnedT ? 0 : acc), s.pan, look);
      lastDraw = now;
      lastKey = key;
      lastP = fol.p;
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
    }
    frameTimes.push(dtReal * 1000);
    if (frameTimes.length > 90) frameTimes.shift();
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    if (perfEl && frameTimes.length % 30 === 0) perfEl.textContent = `frame ${avg.toFixed(1)} ms · gpu ${gpuMs.toFixed(2)} ms · ${canvas.width}x${canvas.height} · tier ${tier}`;
    win.__water = { ready: true, t, iris: fol.p, irisA: look.a, pan: s.pan, tier, scale: canvas.width / W, size: [canvas.width, canvas.height], sim: [simA!.w, simA!.h], rest: rest ? rest.i : null, frame: frameNo, gpuMs, avg };
    const moving = fol.p !== s.target || fol.v !== 0;
    if (clock || moving || (changed && !due)) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  // debug: render now and hand back the canvas (for capture at device resolution)
  (window as unknown as { __waterShot?: () => string }).__waterShot = () => {
    if (!ready()) finishNow();
    restSteps(Infinity);
    const s = scrollState();
    render(t, s.pan, dbg.iris != null ? irisLook(dbg.iris, W, VH, VH) : look);
    return canvas.toDataURL('image/png');
  };
  function kick() { if (!raf && !dead && shown) raf = requestAnimationFrame(frame); }

  // ---- the preparation (CPU, a few milliseconds at a time on idle time) and the prewarm (GPU, a slice a frame)
  type Idle = (f: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number;
  const ric: Idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback?.bind(window) ?? ((f) => window.setTimeout(() => f({ timeRemaining: () => 6 }), 1));
  let pumping = false;
  function pump() {
    if (pumping || dead || failed) return;
    if (!prep && (!near || (simA && simB && !warm && !rest))) return;
    pumping = true;
    const work = (budget: number) => {
      pumping = false;
      if (dead || failed) return;
      if (prep) runPrep(performance.now() + budget);
      else if (near && (!simA || !simB)) ensureBuffers();
      else if (near && warm) warmSteps(WARM_SLICE);
      else if (near) restSteps(restSlice());
      if (ready()) kick();
      pump();
    };
    if (prep) ric((d) => work(Math.max(3, Math.min(8, d.timeRemaining()))), { timeout: 100 });
    else requestAnimationFrame(() => work(0));
  }

  const onVis = () => { if (!document.hidden) kick(); };
  let rz = 0;
  const onResize = () => {
    clearTimeout(rz);
    rz = window.setTimeout(() => {
      if (prep || failed || dead) return;
      if (ensureSize()) {
        if (simA) allocSim();
        pump();
      } else sizeCanvas();
      lastKey = '';
      kick();
    }, 150);
  };
  gov.onChange((tr) => {
    if (dead) return;
    tier = tr;
    sizeCanvas();
    lastKey = '';
    kick();
  });
  window.addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', onResize);
  pump();
  kick();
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
      // November 3: the follower stops while the water is hidden, and came back with the progress it stopped at (a
      // jump out of the open sea to above the plan, then down to the plan: the sea over the plan for a second, closing,
      // and the rail away). Hidden, it takes the target of the place it is hidden at, as if it had run on there: closed
      // above the plan, open past the sea. Shown again, it is set only in the open sea (a jump back into it): already
      // open, as at mount, no opening is played. Anywhere short of that it follows on from where it was: on the way
      // down the water is shown at the first scroll past the opening's start, and the opening plays from closed.
      if (v) {
        near = true;
        if (target0() >= 1) fol = { p: 1, v: 0 };
        kick();
        return;
      }
      fol = { p: target0(), v: 0 };
      if (!near) releaseFar();
    },
    setNear(v: boolean) {
      if (v === near) return;
      near = v;
      if (v) pump();
      else if (!shown) releaseFar();
    },
    update() { kick(); },
    irisP() { return fol.p; },
  };
}
