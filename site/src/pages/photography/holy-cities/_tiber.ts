// The Tiber at dusk: how Rome's stone becomes Florence's sky (join-table row 7, "covered": October 7, 2026,
// docs/photography-run/rooms/holy-cities-decisions.md, top section; Jack's ruling 4A, with 4B behind a switch).
// NOT MOUNTED as committed (October 7, 2026: the round was stopped before its checks were done). To mount it, in
// _light.ts, AFTER Florence's ground (its canvas lies over the head of that one):
//
//   import { tiberGround } from './_tiber';      // a LightGround
//   tiber: tiberGround,                           // the last line of GROUNDS
//
// WHERE IT STOPPED. Seen and measured in headless Chrome at 2000 by 1200, 2x, clock pinned: the room on the page, the
// waterline, the water, the plain sky (the whole window within 2/255 of EVE for 0.50 of a screen of scroll), the turn,
// the join to Florence (largest step across its first row 1/255). Not checked: the rail's inks through the turn (a
// first measurement reported failures there: unconfirmed), purity by differenced frames, frame times, the still
// states (reduced motion, tier 4, under 960 px), 1440 by 900, the pointer's wake. The haze's wall under the line is
// a look-alike of Rome's travertine laid from a bed joint on the line, not Rome's own stone carried on.
// DEPENDS ON SCROLL: one thing. The turned sky's blue is by the row of the window (COVER_FS skyAt, uniform uY =
// scrollY), as Florence's sky is, and it is drawn in this page-laid canvas: between script redraws it rides the
// compositor's scroll, which is what shakes on a 120 Hz screen. Everything else here is page-anchored.
//
// WHAT IT IS
//   One canvas of its own, laid in the page, for the stretch between LINES.waterline() (the foot of Rome's last
//   photograph and three tenths of a window: above it the river wall is Rome's) and the head of Florence's track.
//   Down the page, in screens (TIBER below):
//     the water    under the line the wet line on the stone and the still edge, then the river: the wall mirrored and
//                  broken by a slow surface, three lamps' ladders hanging from the mirrored coping, then only the
//                  evening sky in it, the surface stilling until the water is the plain sky's own colour.
//                  (?tiber=haze: no water. The wall goes on under the line in the same travertine and the evening's
//                  haze takes it over the same stretch.)
//     the cover    the plain evening sky and nothing else, long enough that the whole window is that one colour for
//                  half a screen of scroll: under it water has become sky.
//     the turn     the sky turns from that evening to Florence's afternoon blue, down the page.
//     the lap      over the head of Florence's own picture the turned sky thins and is gone in three tenths of a
//                  screen: Florence's far hills, its plain and its cirrus come out of it. Nothing of this module is
//                  drawn below that.
//   The picture rides the page (its lines are places on the page); the sky's blue is by the row of the window, as
//   Florence's sky is (a sky is at infinity). Nothing is eased or held: a frame is a function of scrollY and the clock.
//
// THE ROOM ON THE PAGE
//   The room's shell puts a gap only where the ground changes between sections, and Rome's street and Florence are
//   both light: so this module makes the room itself, a block (div[data-hc-tiber-gap]) put in .scroll before
//   #florence, as tall as the passage needs for the window (TIBER_SCREENS of it from the waterline to Florence's
//   head). ?tiber=off takes the block and the canvas away and the page is as it was.
//
// WHAT IS DRAWN FROM WHAT
//   The bar is Jack's frame rome-first-20250413-012 (DSC_7117, 13 April 2025, 19:44, five minutes before sunset, half
//   a second; cut from the room by Jack on November 27, its colours read here stay): pale grey-green water, nearly a mirror, the lamps standing in it as soft ladders, a pale sky. Sampled
//   from it as colour (never shown): the evening sky (its 174 199 221 to 198 220 239; EVE here is 178 200 218), and
//   the water's tone under that sky (its 123 147 157 to 140 162 173: what the surface gives back of the sky over
//   the river's own grey-green).
//   The surface: Sand to sea's sea (lab/_sand-to-sea-sea.ts, its baked field of short waves and its noise, copied
//   here; components/room/water-sim.ts for the pointer's wake), retuned to a slow river: _tiber-glsl.ts.
//   The breeze: ERA5 through Open-Meteo for St Peter's Square at that minute (_palms-wind.ts: modelled, 5 mph from
//   the south-east, gusts 9 to 10), 700 yards from the bridge. It sets how high the ripple stands and which way it
//   drifts; the river's own drift is drawn, not measured.
//   The wall in the water: the river wall's own travertine at its foot (measured on Rome's painted pixels), its bed
//   joints mirrored where Rome's lie.
//   The lamps: NOT a record. The embankment's lamp standards along the wall's coping are drawn only as the water
//   shows them (a block, a slim post, a lantern, upside down at the head of each ladder); Rome's wall as painted has
//   no coping with lamps within the window above. Said in the report; the orchestrator's to rule.
//   The licence, said once: a level camera ten feet off the wall would go under the river below the line. From the
//   line down the river is drawn as the lower half of Jack's frame is seen, low across the water, on the page.
//
// HOUSE RULES KEPT
//   On its own clock (the surface, the haze); a pure function of scrollY and the clock; ?t=<s> pins the clock (the
//   room's one switch), ?tiber=still stops it. Idle off screen (the canvas hidden, its store given back, no frame).
//   The governor's tiers lower the canvas's scale (1, 0.85, 0.7, 0.6); tier 4, reduced motion and windows under
//   960 px draw the still frame (the clock at STILL_T), only when the page moves. The rail's lines are read in dark
//   ink on the water (its darks are held above the luminance that needs behind the rail's column) and the plain sky,
//   and turn with the sky: the luminance is registered with registerShaftGround.
//   The pointer leaves a wake on the water (water-sim.ts, as on Sand to sea's sea); not while the clock is pinned.
//   Debug: ?tiber=off | haze | still (comma-separated); ?tiberlap=<screens>; ?tiberpx=<canvas px per CSS px>;
//   ?debug=2 (the surface's slope). window.__tiber.info().

import { governor } from '../../../components/room/governor';
import { createWaterSim, type WaterSim } from '../../../components/room/water-sim';
import { LINES, PX_PER_M, registerShaftGround } from './_elevator';
import type { LightContext, LightHandle } from './_light';
import { windAt } from './_palms-wind';
import { RIVER_COURSE } from './_rome-data';
import { LEVELS } from './_rome-shaft-glsl';
import { COVER_FS, HAZE_FS, QUAD_VS, TIDE_M, TIDE_OVER, WALL_FS, WATER_FS, WAVE_N } from './_tiber-glsl';
import { lite } from './_titles';

/** The passage, in screens: the water (or the haze) under the line; the plain sky; its turn; and how far the turned
 *  sky thins over the head of Florence's picture (inside Florence's track: not part of the room this module makes). */
export const TIBER = { surface: 0.85, plain: 1.25, turn: 0.85, lap: 0.3 } as const;
/** From the waterline to the head of Florence's track, screens. */
export const TIBER_SCREENS = TIBER.surface + TIBER.plain + TIBER.turn;
/** The plain evening sky (sRGB, 0 to 255): Jack's frame's sky, low over the bridge. */
export const EVE: [number, number, number] = [178, 200, 218];
/** The minute of the frame (UTC), for the breeze. */
const FRAME_UTC = '2025-04-13T17:44:22Z';
/** Which way the camera looks at the river wall, degrees clockwise from north (Rome's world looks north). */
const VIEW_BEARING = 0;

const MARGIN = 0.1;
const RENDER_PX = 12e6;
const TIER_K = [1, 0.85, 0.7, 0.6, 0.6];
const STILL_T = 21;
/** How the simulated water is set: slow and long-lived (see Sand to sea's SEA_WATER). */
const WATER = { cell: 5, gravity: 120, damping: 0.14, viscosity: 0.004, radius: 10, rest: 22 };
const WAKE = { radius: 11, depth: 0.5 };
const SIM_SHOWN = 26;
/** What the rail's inks are told of the water behind the rail's column (the shader's railCap and railKnee hold it there). */
const WALL_LUM = 0.14;
const SKY_LUM = 0.265;
/** Florence's sky by its height over the far view's level (the stops of _florence-glsl.ts SKY_FS skyAt, sRGB). */
const SKY_STOPS: [number, [number, number, number]][] = [[0.62, [0, 47, 105]], [0.4, [1, 60, 117]], [0.22, [8, 72, 123]], [0.11, [28, 87, 130]], [0.05, [56, 101, 133]], [0, [84, 115, 136]]];

const lin8 = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum8 = (c: readonly number[]) => 0.2126 * lin8(c[0]) + 0.7152 * lin8(c[1]) + 0.0722 * lin8(c[2]);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const s5 = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
function skyAt(te: number): [number, number, number] {
  // (mirrors the shader: smooth between the two highest stops, straight between the rest)
  if (te >= SKY_STOPS[0][0]) return SKY_STOPS[0][1];
  for (let i = 1; i < SKY_STOPS.length; i++) {
    if (te >= SKY_STOPS[i][0]) {
      let k = (te - SKY_STOPS[i][0]) / (SKY_STOPS[i - 1][0] - SKY_STOPS[i][0]);
      if (i === 1) k = k * k * (3 - 2 * k);
      return SKY_STOPS[i][1].map((v, c) => v + (SKY_STOPS[i - 1][1][c] - v) * k) as [number, number, number];
    }
  }
  return SKY_STOPS[SKY_STOPS.length - 1][1];
}

// ---- baked once (copied from Sand to sea's sea, lab/_sand-to-sea-sea.ts: bakeNoise and bakeWaves) -------------------------
const NOISE = 512;
/** White noise blurred (a periodic Gaussian, sigma 2 texels), each channel to mean 0.5, sd 0.17. */
function bakeNoise(): Uint8Array {
  let s = 0x2545f491;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const N = NOISE;
  const a = new Float32Array(N * N);
  const b = new Float32Array(N * N);
  const out = new Uint8Array(N * N * 4);
  const R = 6;
  const sig = 2.0;
  const ker: number[] = [];
  for (let k = -R; k <= R; k++) ker.push(Math.exp(-(k * k) / (2 * sig * sig)));
  const ks = ker.reduce((x, y) => x + y, 0);
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < N * N; i++) a[i] = rnd();
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let v = 0;
        for (let k = -R; k <= R; k++) v += a[y * N + ((x + k + N) % N)] * ker[k + R];
        b[y * N + x] = v / ks;
      }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let v = 0;
        for (let k = -R; k <= R; k++) v += b[((y + k + N) % N) * N + x] * ker[k + R];
        a[y * N + x] = v / ks;
      }
    let m = 0;
    let m2 = 0;
    for (let i = 0; i < N * N; i++) {
      m += a[i];
      m2 += a[i] * a[i];
    }
    m /= N * N;
    const sd = Math.sqrt(m2 / (N * N) - m * m);
    for (let i = 0; i < N * N; i++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, 0.5 + ((a[i] - m) / sd) * 0.17)) * 255);
  }
  return out;
}

/** The short waves: a random surface with a continuous directional spectrum on a tile of WAVE_N texels that repeats
 *  without a seam (every wave the tile can hold between 10 and 90 texels long, heading within a quarter turn of the
 *  way the surface travels, heights falling as k^-2.6 past the peak at 34 texels). RG: slope along and across; B:
 *  height; each in units of its rms (0.5 is zero, 1/9 a unit). An inverse FFT of the spectrum. */
function bakeWaves(): Uint8Array {
  const N = WAVE_N;
  const M = N * N;
  let sd = 0x9e3779b9;
  const rnd = () => {
    sd ^= sd << 13;
    sd ^= sd >>> 17;
    sd ^= sd << 5;
    return ((sd >>> 0) + 0.5) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const hr = new Float64Array(M);
  const hi = new Float64Array(M);
  const kp = (2 * Math.PI) / 34;
  const kc = (2 * Math.PI) / 10;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const fx = i < N / 2 ? i : i - N;
      const fy = j < N / 2 ? j : j - N;
      const kx = (2 * Math.PI * fx) / N;
      const ky = (2 * Math.PI * fy) / N;
      const k = Math.hypot(kx, ky);
      if (k === 0 || kx <= 0) continue;
      const c = kx / k;
      const n = 1.5 + 4.5 * Math.exp(-((k / (2.2 * kp)) ** 2));
      const a = Math.pow(k, -2.6) * Math.exp(-((kp / k) ** 2) * 1.2) * Math.exp(-((k / kc) ** 4)) * Math.pow(c, n);
      hr[j * N + i] = gauss() * a;
      hi[j * N + i] = gauss() * a;
    }
  const fft = (re: Float64Array, im: Float64Array, off: number, step: number) => {
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const a = off + i * step;
        const b = off + j * step;
        let t = re[a];
        re[a] = re[b];
        re[b] = t;
        t = im[a];
        im[a] = im[b];
        im[b] = t;
      }
    }
    for (let len = 2; len <= N; len <<= 1) {
      const ang = (2 * Math.PI) / len;
      const wr = Math.cos(ang);
      const wi = Math.sin(ang);
      for (let i = 0; i < N; i += len) {
        let cr = 1;
        let ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = off + (i + k) * step;
          const b = off + (i + k + len / 2) * step;
          const xr = re[b] * cr - im[b] * ci;
          const xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
          const t = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = t;
        }
      }
    }
  };
  const field = (mul: (kx: number, ky: number) => [number, number]): Float64Array => {
    const re = new Float64Array(M);
    const im = new Float64Array(M);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const fx = i < N / 2 ? i : i - N;
        const fy = j < N / 2 ? j : j - N;
        const [mr, mi] = mul((2 * Math.PI * fx) / N, (2 * Math.PI * fy) / N);
        const o = j * N + i;
        re[o] = hr[o] * mr - hi[o] * mi;
        im[o] = hr[o] * mi + hi[o] * mr;
      }
    for (let j = 0; j < N; j++) fft(re, im, j * N, 1);
    for (let i = 0; i < N; i++) fft(re, im, i, N);
    let v = 0;
    for (let o = 0; o < M; o++) v += re[o] * re[o];
    const k = 1 / Math.sqrt(v / M);
    for (let o = 0; o < M; o++) re[o] *= k;
    return re;
  };
  const sx = field((kx) => [0, kx]);
  const sy = field((_kx, ky) => [0, ky]);
  const h = field(() => [1, 0]);
  let vx = 0;
  let vy = 0;
  const out = new Uint8Array(M * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const fx = i < N / 2 ? i : i - N;
      const fy = j < N / 2 ? j : j - N;
      const o = j * N + i;
      const p2 = hr[o] * hr[o] + hi[o] * hi[o];
      vx += p2 * fx * fx;
      vy += p2 * fy * fy;
    }
  const tot = Math.sqrt(vx + vy);
  const ax = Math.sqrt(vx) / tot;
  const ay = Math.sqrt(vy) / tot;
  const enc = (v: number) => Math.round(Math.min(1, Math.max(0, 0.5 + v / 9)) * 255);
  for (let o = 0; o < M; o++) {
    out[o * 4] = enc(sx[o] * ax);
    out[o * 4 + 1] = enc(sy[o] * ay);
    out[o * 4 + 2] = enc(h[o]);
    out[o * 4 + 3] = 255;
  }
  return out;
}

interface Program {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}
/** Compile and link without holding the main thread (KHR_parallel_shader_compile, polled); null and the log on failure. */
function program(gl: WebGL2RenderingContext, name: string, fs: string, done: (p: Program | null) => void): void {
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const v = mk(gl.VERTEX_SHADER, QUAD_VS);
  const f = mk(gl.FRAGMENT_SHADER, fs);
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  const finish = () => {
    if (gl.isContextLost()) return done(null);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error(`tiber ${name} program: ` + (gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v) || gl.getProgramInfoLog(p)));
      return done(null);
    }
    const u: Record<string, WebGLUniformLocation | null> = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const nm = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
      u[nm] = gl.getUniformLocation(p, nm);
    }
    done({ p, u });
  };
  if (!par) {
    window.setTimeout(finish, 0);
    return;
  }
  const poll = () => (gl.isContextLost() || gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR) ? finish() : void window.setTimeout(poll, 30));
  window.setTimeout(poll, 0);
}

interface Lines {
  /** the waterline; where the surface ends and the plain sky begins; where the sky begins to turn; Florence's head; the lap's foot */
  line: number;
  plain: number;
  turn: number;
  head: number;
  foot: number;
}

export function tiberGround(ctx: LightContext): LightHandle {
  const query = new URLSearchParams(location.search);
  const none: LightHandle = { relayout() {}, onScreen: () => false, destroy() {} };
  ctx.host.remove(); // (this ground is laid in the page, not in the fixed host)
  const flags = (query.get('tiber') ?? '').split(',');
  if (flags.includes('off')) return none;
  const scroll = ctx.room.querySelector<HTMLElement>('.scroll');
  const florence = ctx.section('florence');
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="duomo"]');
  if (!scroll || !florence || !track || !ctx.section('rome-street')) return none;
  const haze = flags.includes('haze');
  const forceStill = flags.includes('still');
  const num = (k: string) => (query.get(k) !== null && query.get(k) !== '' && Number.isFinite(Number(query.get(k))) ? Number(query.get(k)) : null);
  const pinT = num('t');
  const lap = Math.max(0, num('tiberlap') ?? TIBER.lap);
  const pxQ = num('tiberpx');
  const debug = num('debug') ?? 0;
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desk = window.matchMedia('(min-width: 960px)');
  const gov = governor();
  const eve = EVE.map((v) => v / 255) as [number, number, number];
  const eveLum = lum8(EVE);

  // ---- the room on the page: a block before Florence, as tall as the passage needs (set in layout())
  const gap = document.createElement('div');
  gap.setAttribute('aria-hidden', 'true');
  gap.dataset.hcTiberGap = '';
  // (not positioned: its own plain ground must lie under the page-laid canvases)
  gap.style.cssText = 'height:0;pointer-events:none;';
  florence.before(gap);

  // ---- the canvas: in Florence's track, over Florence's own canvas and under the track's words (its last thinning
  // lies over the head of that picture); it reaches up the page from there to the waterline
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.dataset.hcTiber = haze ? 'haze' : 'water';
  holder.style.cssText = 'position:absolute;z-index:-1;left:0;top:0;width:0;height:0;pointer-events:none;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;will-change:transform;visibility:hidden;';
  holder.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  // (with no WebGL the room is still made, on a plain run of the passage's colours: see layout())
  track.appendChild(holder);

  // ---- where things stand
  const docTop = (el: Element | null): number => {
    let y = 0;
    for (let e = el as HTMLElement | null; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
    return y;
  };
  let L: Lines = { line: 0, plain: 0, turn: 0, head: 0, foot: 0 };
  let W = 0;
  let vh = 0;
  let BH = 0;
  let m = PX_PER_M;
  let course: [number, number] = [RIVER_COURSE * PX_PER_M, 0.5 * RIVER_COURSE * PX_PER_M];
  let rail = 0;
  let railRight = 0;
  let trackLeft = 0;
  let trackTop = 0;
  let lamps: [number, number, number] = [0, 0, 0];
  let tierSeen = -1;
  const rome = () => (window as unknown as { __rome?: { info?: () => { scale?: number; layout?: { styl?: number; water?: number } } } }).__rome?.info?.();
  const duomo = () => (window as unknown as { __duomo?: { plan?: () => { f?: number; horizon?: number; stillTop?: number }; still?: () => boolean } }).__duomo;
  const surf = () => TIBER.surface * vh;

  function layout(): void {
    W = document.documentElement.clientWidth || window.innerWidth;
    vh = window.innerHeight;
    BH = Math.round(vh * (1 + 2 * MARGIN));
    tierSeen = gov.tier;
    const line = LINES.waterline();
    // the block: from the waterline to Florence's head is the passage's own length, whatever lies between them now
    const want = Math.max(0, Math.round(TIBER_SCREENS * vh + line - docTop(gap)));
    if (Math.abs(parseFloat(gap.style.height) - want) > 0.5) gap.style.height = `${want}px`;
    const tr = track!.getBoundingClientRect();
    trackTop = tr.top + window.scrollY;
    trackLeft = tr.left;
    rail = desk.matches ? tr.left : 0;
    L = { line, plain: line + surf(), turn: trackTop - TIBER.turn * vh, head: trackTop, foot: trackTop + lap * vh };
    const r = rome();
    const scale = r?.scale && r.scale > 0.2 && r.scale < 5 ? r.scale : 1;
    m = PX_PER_M * scale;
    const C = RIVER_COURSE * m;
    // Rome's bed joints lie RIVER_COURSE apart down from its coping: how far over the line the first one is
    const styl = r?.layout?.styl;
    course = [C, styl !== undefined && Number.isFinite(styl) ? ((((line - styl) / m + LEVELS.coping) * m) % C + C) % C : 0.93 * C];
    // the rail's text (window px while it is pinned)
    railRight = 0;
    for (const b of ctx.railText()) railRight = Math.max(railRight, b.right);
    const x0 = rail;
    lamps = [x0 + 0.2 * (W - x0), x0 + 0.535 * (W - x0), x0 + 0.86 * (W - x0)];
    canvas.style.width = `${W}px`;
    canvas.style.height = `${BH}px`;
    canvas.style.left = `${-trackLeft}px`;
    // a plain run of the passage's colours under the canvas: what shows if the canvas has not yet caught a flung page
    const g0 = Math.max(0, line - docTop(gap));
    const k = (px: number) => `${Math.round(g0 + px)}px`;
    const css = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;
    gap.style.background = `linear-gradient(to bottom, rgb(150 146 132) 0, rgb(150 146 132) ${k(0)}, ${haze ? 'rgb(150 146 132)' : 'rgb(128 148 158)'} ${k(0)}, ${css(EVE)} ${k(surf())}, ${css(EVE)} ${k((TIBER.surface + TIBER.plain) * vh)}, rgb(8 72 123) 100%)`;
  }
  /** canvas px per CSS px: the screen's own where the water (or the haze on the stone) is, one where there is only sky */
  const scaleFor = (sky: boolean): number => {
    const dpr = Math.min(window.devicePixelRatio || 1, lite() ? 1.5 : 2);
    const k = TIER_K[Math.min(4, gov.tier)];
    if (pxQ) return pxQ * k;
    return (sky ? Math.min(dpr, 1) : Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * BH)))) * k;
  };

  // ---- the rail's inks: the luminance painted behind the rail's column at a document y, now
  const ground = {
    id: 'tiber',
    lumAt(docY: number): number | null {
      if (!gl || !vh || docY < L.line || docY >= L.head) return null;
      if (docY < L.plain) {
        const v = (docY - L.line) / surf();
        // the haze on the stone
        if (haze) return 0.3 + (eveLum - 0.3) * s5(0, 1, v * 1.12);
        // the water behind the rail's column (glassy there, so its lines are level): the wet line and the wall's
        // reflection, their lights held under WALL_LUM; from the wall's mirrored top down the sky's, its darks held
        // over SKY_LUM, lightening to the plain sky
        const tide = TIDE_M * m;
        if (docY < L.line + 2 * tide + 0.275 * vh) return WALL_LUM;
        return SKY_LUM + (eveLum - SKY_LUM) * s5(0.52, 1, v);
      }
      if (docY < L.turn) return eveLum;
      const d = duomo();
      const p = d?.plan?.();
      const f = p?.f ?? 1.4 * vh;
      const horizon = (p?.horizon ?? 0.8 * vh) + (d?.still?.() && p?.stillTop !== undefined ? p.stillTop - window.scrollY : 0);
      const sky = skyAt((horizon - (docY - window.scrollY)) / f);
      const k = s5(L.turn, L.head - 2, docY);
      return lum8(EVE.map((v, c) => v + (sky[c] - v) * k));
    },
  };
  const unregister = registerShaftGround(ground);

  if (!gl) {
    layout();
    const again = () => layout();
    window.addEventListener('resize', again);
    return { relayout: again, onScreen: () => false, destroy() { window.removeEventListener('resize', again); unregister(); gap.remove(); holder.remove(); } };
  }

  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---- made once, ahead of need: the programs (compiled off the main thread), the two baked textures (while idle)
  const mountAt = performance.now();
  let dead = false;
  let surfaceP: Program | null = null;
  let hazeP: Program | null = null;
  let coverP: Program | null = null;
  let texturesReady = false;
  let readyMs = -1;
  let bakeMs = 0;
  const noiseTex = gl.createTexture()!;
  const waveTex = gl.createTexture()!;
  const isReady = () => texturesReady && !!surfaceP && !!coverP && (!haze || !!hazeP);
  const warm = (p: Program) => {
    // (the first draw with a program is when the graphics card's pipeline for it is built: on one pixel, now)
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(p.p);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };
  const made = () => {
    if (!isReady() || dead) return;
    readyMs = performance.now() - mountAt;
    lastKey = '';
    request();
  };
  program(gl, 'cover', COVER_FS, (p) => {
    if (!p || dead) return;
    warm(p);
    coverP = p;
    made();
  });
  program(gl, haze ? 'wall' : 'water', haze ? WALL_FS : WATER_FS, (p) => {
    if (!p || dead) return;
    warm(p);
    surfaceP = p;
    made();
  });
  if (haze)
    program(gl, 'haze', HAZE_FS, (p) => {
      if (!p || dead) return;
      warm(p);
      hazeP = p;
      made();
    });
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const idle = (f: () => void) => (ric ? ric(f, { timeout: 3000 }) : window.setTimeout(f, 400));
  const tex = (t: WebGLTexture, n: number, data: Uint8Array, mips: boolean) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (mips) {
      // (the water's plane is seen low across it: a texel is far longer down the window than across it at the wall's foot)
      const an = gl.getExtension('EXT_texture_filter_anisotropic') as { TEXTURE_MAX_ANISOTROPY_EXT: number; MAX_TEXTURE_MAX_ANISOTROPY_EXT: number } | null;
      if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    }
  };
  idle(() => {
    if (dead) return;
    const a = performance.now();
    tex(noiseTex, NOISE, bakeNoise(), true);
    bakeMs += performance.now() - a;
    idle(() => {
      if (dead) return;
      const b = performance.now();
      if (!haze) tex(waveTex, WAVE_N, bakeWaves(), true);
      bakeMs += performance.now() - b;
      texturesReady = true;
      made();
    });
  });

  // ---- the breeze at the frame's minute (modelled): how high the ripple stands, and which way the surface travels
  // in the water's plane (x along the wall, y toward the eye), with the river's own drift along the wall
  const wind = windAt(FRAME_UTC);
  const to = ((wind.from + 180 - VIEW_BEARING) * Math.PI) / 180;
  // (seen this low it is the facets leaning to and from the eye that move what the water mirrors: the breeze's
  // way across the river counts for more here than its way along the wall)
  const wx = Math.sin(to) * 0.5;
  const wy = -Math.cos(to);
  const wl = Math.hypot(wx, wy) || 1;
  const windU: [number, number, number] = [wx / wl, wy / wl, clamp01(wind.speed / 8)];

  // ---- the visitor's hand on the water (not while the clock is pinned or the picture is still)
  let sim: WaterSim | null = null;
  let simTried = false;
  const BLOCK = 'figure, picture, video, [data-room-photo], a, button, summary, details, input, dialog';
  const H0 = () => 0.34 * vh;
  const F = () => 2.9 * vh;
  /** a point of the window on the water's plane (the shader's qp), or null off the water */
  const onWater = (x: number, y: number): [number, number] | null => {
    const u = y + window.scrollY - L.line - TIDE_M * m;
    if (u < 2 || u > 0.8 * surf()) return null;
    return [((x - 0.5 * W) * H0()) / (H0() + u), (F() * u) / (H0() + u)];
  };
  let px0 = NaN;
  let py0 = NaN;
  let pAt = 0;
  const onPointer = (e: PointerEvent) => {
    if (haze || e.pointerType === 'touch' || still() || pinT !== null || !visible || mode !== 'surface') {
      px0 = NaN;
      return;
    }
    if ((e.target as Element | null)?.closest?.(BLOCK)) {
      px0 = NaN;
      return;
    }
    const at = onWater(e.clientX, e.clientY);
    if (!at) {
      px0 = NaN;
      return;
    }
    if (!sim && !simTried) {
      simTried = true;
      sim = createWaterSim(gl, WATER);
      sim?.setView(-0.5 * W, 0, W, (F() * surf()) / (H0() + surf()));
    }
    if (!sim) return;
    const now = performance.now();
    if (Number.isFinite(px0) && now - pAt < 120 && Math.hypot(at[0] - px0, at[1] - py0) < 260) sim.stroke(px0, py0, at[0], at[1], WAKE.radius * (0.8 + 0.5 * Math.random()), WAKE.depth * (0.45 + 1.1 * Math.random()));
    px0 = at[0];
    py0 = at[1];
    pAt = now;
    request();
  };

  // ---- the loop
  const t0 = performance.now();
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  const still = () => forceStill || rmQuery.matches || gov.tier >= 4 || lite();
  let raf = 0;
  let visible = false;
  let moving = false;
  let mode: 'surface' | 'sky' = 'surface';
  let px = 1;
  let lastDraw = 0;
  let lastNow = 0;
  let lastKey = '';
  let drawn: Record<string, unknown> = {};
  const request = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const common = (p: Program, bandTop: number, t: number) => {
    gl.useProgram(p.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.uniform1i(p.u.uNoise, 0);
    gl.uniform2f(p.u.uRes, canvas.width, canvas.height);
    gl.uniform1f(p.u.uScale, canvas.width / W);
    gl.uniform1f(p.u.uBand, bandTop);
    gl.uniform1f(p.u.uLine, L.line);
    gl.uniform1f(p.u.uVH, vh);
    gl.uniform1f(p.u.uW, W);
    gl.uniform1f(p.u.uM, m);
    gl.uniform2f(p.u.uCourse, course[0], course[1]);
    gl.uniform1f(p.u.uT, t);
    gl.uniform1f(p.u.uRail, railRight);
    gl.uniform3f(p.u.uEve, eve[0], eve[1], eve[2]);
  };

  function frame(now: number): void {
    raf = 0;
    if (dead || !isReady() || !surfaceP || !coverP) return;
    const sy = window.scrollY;
    if (window.innerHeight !== vh || gov.tier !== tierSeen) layout();
    // which picture the band holds: the surface (to the foot of the water or the haze), or only sky. The plain sky
    // between them is taller than the band, so the change of the canvas's scale is made on one plain colour.
    const top0 = sy - MARGIN * vh;
    mode = top0 + BH <= L.turn - 4 ? 'surface' : 'sky';
    px = scaleFor(mode === 'sky');
    const cw = Math.max(2, Math.round(W * px));
    const ch = Math.max(2, Math.round(BH * px));
    // the band's top on a whole pixel of the canvas, so the canvas is never resampled
    const bandTop = Math.round(top0 * px) / px;
    visible = !document.hidden && bandTop + BH > L.line - TIDE_OVER - 1 && bandTop < L.foot && L.head > L.line;
    if (!visible) {
      if (canvas.style.visibility !== 'hidden') canvas.style.visibility = 'hidden';
      if (canvas.width > 2) canvas.width = canvas.height = 2;
      if (sim?.active) sim.clear();
      moving = false;
      lastKey = '';
      lastNow = 0;
      return;
    }
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      lastKey = '';
    }
    const isStill = still();
    const onSurface = mode === 'surface' && bandTop < L.plain;
    moving = !isStill && pinT === null && onSurface;
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 60;
    lastNow = moving ? now : 0;
    if (sim) {
      if (moving && !haze) sim.step(dt);
      else if (sim.active) sim.clear();
    }
    if (moving || sim?.active) request();
    const t = isStill ? STILL_T : clock();
    const key = `${sy}|${vh}|${W}|${cw}|${ch}|${L.line}|${L.head}|${railRight}`;
    // the water at every other frame of a fast screen at most; the haze at thirty a second
    const every = haze ? 31 : 15;
    if (key === lastKey && !sim?.active && (!moving || now - lastDraw < every)) return;
    lastKey = key;
    lastDraw = now;
    const started = performance.now();
    if (canvas.style.visibility !== 'visible') canvas.style.visibility = 'visible';
    canvas.style.transform = `translate3d(0,${(bandTop - trackTop).toFixed(3)}px,0)`;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(vao);
    if (mode === 'surface') {
      common(surfaceP, bandTop, t);
      if (!haze) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, waveTex);
        gl.uniform1i(surfaceP.u.uWave, 1);
        gl.uniform1f(surfaceP.u.uSurf, surf());
        gl.uniform3f(surfaceP.u.uWind, windU[0], windU[1], windU[2]);
        gl.uniform4f(surfaceP.u.uLamps, lamps[0], lamps[1], lamps[2], 1);
        gl.uniform1f(surfaceP.u.uSimK, SIM_SHOWN);
        gl.uniform1f(surfaceP.u.uDebug, debug);
        if (sim?.active) sim.bind(surfaceP.p, 2);
        else gl.uniform4f(surfaceP.u.uSimField, 0, 0, 1, 0);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (hazeP) {
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        common(hazeP, bandTop, t);
        gl.uniform1f(hazeP.u.uSurf, surf());
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND);
      }
    } else {
      common(coverP, bandTop, t);
      const d = duomo();
      const p = d?.plan?.();
      const f = p?.f ?? 1.4 * vh;
      const horizon = (p?.horizon ?? 0.8 * vh) + (d?.still?.() && p?.stillTop !== undefined ? p.stillTop - sy : 0);
      gl.uniform1f(coverP.u.uY, sy);
      gl.uniform4f(coverP.u.uTurn, L.turn, L.head - 2, L.head, Math.max(L.head + 1, L.foot));
      gl.uniform3f(coverP.u.uFar, horizon, f, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
    drawn = { ms: +(performance.now() - started).toFixed(2), t: +t.toFixed(3), bandTop, mode };
  }

  const onScroll = () => request();
  let resizeQ = 0;
  const relayout = () => {
    cancelAnimationFrame(resizeQ);
    resizeQ = requestAnimationFrame(() => {
      layout();
      // (over Florence's own canvas: last among the track's grounds)
      if (holder.nextElementSibling?.querySelector?.('canvas')) track.appendChild(holder);
      sim?.setView(-0.5 * W, 0, W, (F() * surf()) / (H0() + surf()));
      lastKey = '';
      request();
    });
  };
  const onVis = () => {
    lastKey = '';
    request();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', relayout);
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  rmQuery.addEventListener('change', onVis);
  gov.onChange(() => request());
  const ro = 'ResizeObserver' in window ? new ResizeObserver(relayout) : null;
  ro?.observe(scroll);
  layout();
  request();
  // (Rome's world says its scale and its courses once it has laid itself out)
  window.setTimeout(relayout, 700);

  (window as unknown as { __tiber?: unknown }).__tiber = {
    info: () => ({
      version: haze ? 'haze' : 'water',
      screens: TIBER_SCREENS,
      gap: gap.offsetHeight,
      lines: L,
      canvas: [canvas.width, canvas.height],
      megapixels: +((canvas.width * canvas.height) / 1e6).toFixed(2),
      px,
      tier: gov.tier,
      still: still(),
      visible,
      moving,
      readyMs: Math.round(readyMs),
      bakeMs: Math.round(bakeMs),
      wind,
      windU,
      course,
      lamps,
      railRight,
      sim: sim ? { active: sim.active, size: sim.size } : null,
      ...drawn,
    }),
    lumAt: (y: number) => ground.lumAt(y),
  };

  return {
    relayout,
    onScreen: () => visible && moving,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeQ);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', relayout);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
      rmQuery.removeEventListener('change', onVis);
      ro?.disconnect();
      unregister();
      sim?.destroy();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      holder.remove();
      gap.remove();
    },
  };
}
