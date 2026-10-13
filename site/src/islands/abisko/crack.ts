// The click that cracks the ice: a fracture where a pointer lands on the lake, drawn into the slot the ground's
// ice keeps for it (ground.ts, `iceCracks`), after Jack's photograph of a crack in this lake's ice: a bright
// snow-filled main crack through the point, branches meeting it at angles, hairlines, the clear ice lit teal
// to cyan beside the big cracks, black ice round it.
//
// The rules are the room's (pages/photography/abisko/_ice/network.ts), rewritten small and in metres. A
// fracture's cracks grow in steps through a hash of every live segment: a tip that meets another crack stops
// on it (a T-junction), approaching one it turns to meet it square, at a shallow angle it runs alongside and
// hooks in; nothing crosses, and nothing leaves the ice (the slab's edge and the shore stop a tip). Primaries
// run long and nearly straight with a wandering curvature and a few kinks, and fork; secondaries leave earlier
// cracks nearly square and mostly end on a neighbour, closing plates; hairlines are short and near the point.
// Beside an old fracture a hit makes fewer and shorter primaries. Seeds mix the point and a counter.
//
// A fracture's whole geometry is worked out at the hit (a few milliseconds) and then shown along each crack as
// far as its tip has run, fast at first, so a still tier can draw it finished at once. The picture is one
// canvas over the slab's ice (2048 px to 60 m, about 3 cm a texel): R the cores, G the glow beside them, B the snow cleared.
// What is seen close and wide (the main cracks' cores, the glow, the cleared snow) is drawn once, as it grows,
// into two canvases per fracture, each stroke through a small blur: a core rasterised hard at 3 cm a texel
// shows the texel grid as teeth when the camera is low over it, a blurred one does not. The one canvas the ice
// reads is put together again from those two and from the lesser cracks' outlines, only inside the rectangles
// that changed, and uploaded only on a frame that changed it. The ice draws a click's traces itself, from the planes
// below (ice.ts gatherTop), exactly as it draws its own, at every distance where it draws its own; the canvas's cores
// show only past that (the far view), so its soft strokes never stand in for a trace (October 10: "blurrier on top").
// After LINGER_S a fracture heals over
// HEAL_S (hairlines first, then secondaries, the primaries and their glow, the cleared snow last) and its
// rectangle returns to black. With nothing alive update() returns at once.
import * as THREE from 'three/webgpu';
import type { Env } from './env';
import { iceCracks } from './ground';
import { CLICK_K, CLICK_MAX, CLICK_SEG, CLICK_SLOTS, iceClick, iceClickWin } from './ice';
import { ICE_M, SEG, depthOf, laySheets, simplify } from './ground-tex';
import type { Terrain } from './terrain';

export interface Crack {
  update(dt: number, t: number): void;
  /** A hit at a point of the slab (metres). False, and nothing happens, on land or within 0.5 m of the shore. */
  hit(x: number, z: number): boolean;
  dispose(): void;
  /** true while anything is growing or healing (the picture is changing) */
  readonly active: boolean;
}

/** the canvas over 60 m of slab, px a side (about 3 cm a texel); a larger cut takes more, at the same texel */
const N_60 = 2048;
const LINGER_S = 25;
const HEAL_S = 8;
/** the oldest fracture's heal when a fifth arrives */
const FAST_S = 1.5;
const ALIVE = 4;
/** the hash's cell, metres */
const CELL = 1;
/** how close to the shore a hit may land and a tip may run (signed distance, land positive), metres */
const HIT_SHORE = -0.5;
const TIP_SHORE = -0.14;
/** how far a crack's glow and cleared snow reach beside it, and the cleared patch from the point, px */
const SOFT = 92;
const NODE = 140;
/** the layers' scale against the canvas: cores and glow at full size (they are seen close), the cleared snow at half */
const MAIN_SCALE = 1;
const CLEAR_SCALE = 0.5;
/** how often at most the canvas is drawn to and uploaded, a second: while a fracture grows, and while one heals.
 *  ?clickrate=30 (a choice for Jack, round six): a growing crack drawn and uploaded at most 30 times a second, every
 *  other frame at 60 Hz, which halves the frames that carry the canvas's trip to the GPU (steppier growth) */
const DRAW_HZ = ((): number => {
  const asked = typeof location === 'undefined' ? NaN : Number(new URLSearchParams(location.search).get('clickrate'));
  return asked >= 10 && asked <= 120 ? asked : 72;
})();
/** (an asked rate is kept within a few ms of a frame's jitter, so 30 is every other frame at 60 Hz, never every third) */
const DRAW_SLACK = DRAW_HZ === 72 ? 1e-4 : 0.002;
const HEAL_HZ = 30;
/** Round seven (A1, Jack, October 12, accepted a steady 60 fps for Abisko, clicks included): a fracture that is
 *  growing or healing is drawn into a window of its own, WIN_PX a side on the canvas's 64 px grid, and on a frame that
 *  changes it the window alone goes to the GPU (4 MB and its mips) and is copied there into the canvas's texture, level
 *  by level for levels 0 to WIN_LEVELS - 1 (its corner on the 64 px grid, so each level's texels are the same texels);
 *  before, the whole canvas (2816 x 2260 on the 100 m cut, 24 MB) went up with its 12 mips made again, every frame
 *  for about 1.2 s a click and at 30 a second while one heals. The levels past 6 (a texel of 1.9 m and coarser) keep
 *  what the last whole upload left. Two windows; a third fracture changing at once, one larger than a window, or the
 *  still tier draw as before. ?clickwin=read: the ice reads the windows itself while they change (ice.ts
 *  iceClickWin; WebGPU only, where the shader may sample four more textures) and the copy waits for the end.
 *  ?clickwin=off: as before everywhere.
 *  Timed by A2 (round seven) under the lock at his start view, ABBA on one page, 10 real clicks a mode, the frames in
 *  the 1.5 s after each against the block's own quiet 2 s: on WebGL2 (tier 1, two runs) the old way lost 8 to 14 points
 *  of the frames drawn after a click and the window 6 to none (+5); on WebGPU (tier 1) the window lost 7 and 19 points
 *  and the old way 7 and none, its GPU median up 3.7 and 16 ms after a click against 0.3 and 2.8. So the windows are
 *  the default on WebGL2 only, and WebGPU draws as before; ?clickwin=on takes the windows on either backend. */
const WIN_ASKED = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('clickwin');
const WIN_ON: boolean | null = WIN_ASKED === 'off' ? false : WIN_ASKED === 'on' || WIN_ASKED === 'read' ? true : null;
const WIN_PX = 1024;
const WIN_STEP = 64;
const WIN_LEVELS = 7;
/** the spacing of the grain in a primary's lit sheet, metres */
const GRAIN = 0.24;
/** and of the streaks at the edge of the snow cleared along a primary, metres */
const STREAK = 0.3;
/** and of the lumps of packed snow along a main crack near the point, metres */
const LUMP = 0.37;
const TAU = Math.PI * 2;

type Rand = () => number;
function rng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: Rand): number => (r() + r() + r() + r() - 2) * 1.732;
const angDiff = (a: number, b: number): number => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const sstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function hash1(i: number, seed: number): number {
  let x = Math.imul(i ^ seed, 0x45d9f3b);
  x ^= x >>> 16;
  x = Math.imul(x, 0x45d9f3b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
/** smooth noise along a line, 0 to 1 */
function noise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i, seed) * (1 - u) + hash1(i + 1, seed) * u;
}

interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  c: Line;
}

/** one crack of a fracture */
interface Line {
  f: Fracture;
  /** 0 primary, 1 secondary or fork, 2 hairline */
  rank: number;
  /** a primary or a fork of one: its core goes through the blur into the fracture's layer */
  main: boolean;
  parent: Line | null;
  /** metres; s is the length run at each point */
  x: number[];
  z: number[];
  s: number[];
  len: number;
  budget: number;
  /** its tip leaves at `start` (seconds after the hit) and has run budget * (1 - exp(-t / tau)) / k after t */
  start: number;
  tau: number;
  k: number;
  step: number;
  heading: number;
  turn: number;
  /** 0 growing, 1 run out (a free tip), 2 stopped on a crack, the shore or the slab's edge */
  state: number;
  ox: number;
  oz: number;
  /** the parent's segments do not stop it before `skip`, nor draw it in before `shy` (metres run) */
  skip: number;
  shy: number;
  follow: number;
  followA: number;
  followed: boolean;
  hook: boolean;
  /** lengths at which it forks */
  forks: number[];
  wob: number;
  turnSig: number;
  turnMax: number;
  kinkP: number;
  /** width, px: (wA * exp(-s / wl) + wB) * noise */
  wA: number;
  wB: number;
  wl: number;
  seed: number;
  /** how far its glow leans to one side: tilt0 + 0.35 sin(s * tiltF + tiltP) */
  tilt0: number;
  tiltF: number;
  tiltP: number;
  /** the glow's strength at its start */
  glow: number;
  // the drawing, canvas px (filled once the geometry is done)
  n: number;
  px: Float32Array;
  py: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  hw: Float32Array;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** metres shown: of the core at the last redraw, and drawn into the soft layers */
  shown: number;
  soft: number;
}

interface Fracture {
  id: number;
  x: number;
  z: number;
  cx: number;
  cy: number;
  r: Rand;
  seed: number;
  lines: Line[];
  prim: Line[];
  /** all of it is drawn */
  grown: boolean;
  /** seconds since the hit; growth is over at growEnd */
  age: number;
  growEnd: number;
  /** seconds since healing began (-1 before), and how long it takes */
  heal: number;
  healFor: number;
  healDrawn: number;
  // its rectangle of the canvas, px (even), and the soft layers over it
  bx: number;
  by: number;
  bw: number;
  bh: number;
  /** the layers: red the main cracks' cores and the crushed ice, green the glow; and, in blue, the cleared snow */
  main: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  clear: HTMLCanvasElement;
  c: CanvasRenderingContext2D;
  /** the levels its parts are drawn at: hairlines, secondaries, the main cracks and the glow, the cleared snow */
  aFine: number;
  aSec: number;
  aMain: number;
  aClear: number;
  /** the wind's direction at the hit (the snow is blown off downwind) */
  wx: number;
  wz: number;
  /** the cleared patch round the point: ellipses along the wind (px from the point, half length, half width), and how much of it is drawn (0..1) */
  patch: number[];
  patchDrawn: number;
  /** the crushed ice at the point: wedges (angle, length px, width px) and chips (x, y, radius px) */
  wedges: number[];
  chips: number[];
  blob: number[];
  /** its cracks as planes going down through the ice (ice.ts iceClick): CLICK_SEG floats each, its slot there,
   *  and the clock at the hit */
  planes: Float32Array;
  slot: number;
  hitClock: number;
  /** the window it is drawn into while it changes (round seven), or null */
  win: Win | null;
}

/** what the fold reads of three's WebGL2 backend (three 0.186; not in its types) */
interface GLBackend {
  isWebGLBackend?: boolean;
  gl: WebGL2RenderingContext;
  state: {
    currentBoundFramebuffers: Record<number, WebGLFramebuffer | null>;
    bindFramebuffer(target: number, fb: WebGLFramebuffer | null): boolean;
    bindTexture(type: number, tex: WebGLTexture): void;
    unbindTexture(): void;
  };
  get(t: THREE.Texture): { textureGPU: WebGLTexture };
}

/** a window over the canvas (round seven): its own small canvas and texture, its corner on the canvas (px) */
interface Win {
  k: number;
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  x: number;
  y: number;
  owner: Fracture | null;
  changed: boolean;
  fold: boolean;
}

/** how long after its tip has passed a crack is still going down (ice.ts CLICK_GROW_S) */
const SINK_S = 0.9;

export function createCrack(terrain: Terrain, env: Env, renderer?: THREE.WebGPURenderer): Crack {
  const size = terrain.size;
  const half = size / 2;
  /** the slab's texel grid, px a side */
  const NS = Math.round((N_60 * size) / 60 / 4) * 4;
  /** px a metre */
  const P = NS / size;
  // The canvas covers only where a fracture can draw, on that grid: the ice's bounding rectangle (a hit lands on
  // the ice, a tip stops at the shore) and as far past it as a fracture's box reaches beyond its point and its
  // cracks (NODE, SOFT), its corners on a 64 px step so the mips fall as they did over the whole slab, clamped to
  // the slab. Every frame a crack grows the canvas is taken whole to the GPU (a copy of all of it on the next
  // stroke), so its area is what a click costs: on the 100 m square the whole slab was 3412 px a side.
  const win = ((): { x0: number; z0: number; w: number; h: number } => {
    const step = 0.5;
    let a = Infinity;
    let b = -Infinity;
    let c = Infinity;
    let d = -Infinity;
    for (let z = -half + step / 2; z < half; z += step) {
      for (let x = -half + step / 2; x < half; x += step) {
        if (terrain.shoreAt(x, z) >= 0) continue;
        a = Math.min(a, x);
        b = Math.max(b, x);
        c = Math.min(c, z);
        d = Math.max(d, z);
      }
    }
    if (a > b) return { x0: 0, z0: 0, w: NS, h: NS };
    const reach = Math.max(NODE, SOFT) / P + step;
    const lo = (v: number): number => clamp(Math.floor((((v - reach) / size + 0.5) * NS) / 64) * 64, 0, NS);
    const hi = (v: number): number => clamp(Math.ceil((((v + reach) / size + 0.5) * NS) / 64) * 64, 0, NS);
    return { x0: lo(a), z0: lo(c), w: hi(b) - lo(a), h: hi(d) - lo(c) };
  })();
  /** the canvas, px across (x) and down (z) */
  const W = win.w;
  const H = win.h;
  const toPxX = (m: number): number => (m / size + 0.5) * NS - win.x0;
  const toPxZ = (m: number): number => (m / size + 0.5) * NS - win.z0;

  let canvas: HTMLCanvasElement | null = null;
  let m: CanvasRenderingContext2D | null = null;
  let tex: THREE.CanvasTexture | null = null;
  let before: THREE.Texture | null = null;
  let stand: THREE.DataTexture | null = null;
  const fractures: Fracture[] = [];
  const grid = new Map<number, Seg[]>();
  let counter = 0;
  let changed = false;
  let uploads = 0;
  let redraws = 0;
  let driven = false;
  let gone = false;
  /** (the test path: the clock held, so the island's frames do not move it) */
  let held = false;
  /** the windows in use (WIN_ON, else on WebGL2 only; the test path switches it between hits, to time both on one page) */
  let winOn = WIN_ON ?? !!(renderer as unknown as { backend?: GLBackend } | undefined)?.backend?.isWebGLBackend;
  const wins: Win[] = [];
  let pokeOwed = false;
  const wstat = { claims: 0, misses: 0, uploads: 0, copies: 0, folds: 0 };
  /** (the test path's clock: the longest update and the longest hit, ms) */
  const spent = { tick: 0, hit: 0 };

  // three decides how a texture node is read when its material is first compiled: a texture whose filters are
  // both nearest (the slot's default black texel) is read with textureLoad, texel by texel from the top mip, and
  // whatever is swapped in later is read the same way, unfiltered. So until the first hit the slot holds a black
  // texel that is linear, put there before the ground's material compiles; the canvas takes its place then.
  if (typeof document !== 'undefined') {
    stand = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    stand.magFilter = stand.minFilter = THREE.LinearFilter;
    stand.needsUpdate = true;
    before = iceCracks.texture;
    iceCracks.texture = stand;
  }

  // ---- the hash of live segments ----
  const key = (cx: number, cz: number): number => (cz + 64) * 256 + cx + 64;
  function addSeg(s: Seg): void {
    const x0 = Math.floor(Math.min(s.ax, s.bx) / CELL);
    const x1 = Math.floor(Math.max(s.ax, s.bx) / CELL);
    const z0 = Math.floor(Math.min(s.az, s.bz) / CELL);
    const z1 = Math.floor(Math.max(s.az, s.bz) / CELL);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = key(cx, cz);
        const l = grid.get(k);
        if (l) l.push(s);
        else grid.set(k, [s]);
      }
    }
  }
  /** welded ice can be cracked again: a healing fracture's segments leave the hash at once */
  function dropSegs(f: Fracture): void {
    for (const [k, l] of grid) {
      const kept = l.filter((s) => s.c.f !== f);
      if (kept.length === 0) grid.delete(k);
      else if (kept.length !== l.length) grid.set(k, kept);
    }
  }
  const young = (c: Line): boolean => c.len < 0.5;
  /** The first segment the step a to b crosses, as the share u of the step. */
  function cross(ax: number, az: number, bx: number, bz: number, c: Line): number {
    const x0 = Math.floor((Math.min(ax, bx) - 0.03) / CELL);
    const x1 = Math.floor((Math.max(ax, bx) + 0.03) / CELL);
    const z0 = Math.floor((Math.min(az, bz) - 0.03) / CELL);
    const z1 = Math.floor((Math.max(az, bz) + 0.03) / CELL);
    const rx = bx - ax;
    const rz = bz - az;
    const L = Math.hypot(rx, rz) || 1;
    let best = 2;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const l = grid.get(key(cx, cz));
        if (!l) continue;
        for (const s of l) {
          if (s.c === c || (c.len < c.skip && s.c === c.parent)) continue;
          const sx = s.bx - s.ax;
          const sz = s.bz - s.az;
          const den = rx * sz - rz * sx;
          if (Math.abs(den) < 1e-12) continue;
          const qx = s.ax - ax;
          const qz = s.az - az;
          const u = (qx * sz - qz * sx) / den;
          const v = (qx * rz - qz * rx) / den;
          // (a step that begins on a crack's end, where a fork has just left it, has not met it)
          if (u * L < 1e-3 || u > 1 || v < 0 || v > 1) continue;
          if (u < best) best = u;
        }
      }
    }
    return best;
  }
  const near = { s: null as Seg | null, d: 0, px: 0, pz: 0 };
  /** The nearest live segment within rad of a point (for a crack: not its own, nor its parent's while it is shy). */
  function nearest(x: number, z: number, rad: number, c: Line | null): boolean {
    const x0 = Math.floor((x - rad) / CELL);
    const x1 = Math.floor((x + rad) / CELL);
    const z0 = Math.floor((z - rad) / CELL);
    const z1 = Math.floor((z + rad) / CELL);
    near.s = null;
    near.d = rad;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const l = grid.get(key(cx, cz));
        if (!l) continue;
        for (const s of l) {
          if (c && (s.c === c || (c.len < c.shy && s.c === c.parent))) continue;
          const sx = s.bx - s.ax;
          const sz = s.bz - s.az;
          const k = clamp(((x - s.ax) * sx + (z - s.az) * sz) / (sx * sx + sz * sz || 1), 0, 1);
          const px = s.ax + sx * k;
          const pz = s.az + sz * k;
          if (c && young(c) && Math.hypot(px - c.ox, pz - c.oz) < 0.25) continue;
          const d = Math.hypot(px - x, pz - z);
          if (d <= near.d) {
            near.s = s;
            near.d = d;
            near.px = px;
            near.pz = pz;
          }
        }
      }
    }
    return near.s !== null;
  }

  // ---- the geometry ----
  const EMPTY = new Float32Array(0);
  function line(f: Fracture, rank: number, parent: Line | null, x: number, z: number, heading: number, budget: number, start: number, o: Partial<Line> = {}): Line {
    const r = f.r;
    const T = rank === 0 ? 0.95 + 0.27 * r() : rank === 1 ? 0.4 + 0.25 * r() : 0.16 + 0.12 * r();
    const tau = rank === 0 ? 0.27 + 0.12 * r() : T * 0.45;
    const c: Line = {
      f, rank, main: rank === 0, parent,
      x: [x], z: [z], s: [0],
      len: 0, budget, start, tau, k: 1 - Math.exp(-T / tau),
      step: rank === 0 ? 0.3 : rank === 1 ? 0.22 : 0.15,
      heading, turn: 0, state: 0, ox: x, oz: z,
      skip: parent ? 0.4 : 0, shy: parent ? 0.6 : 0,
      follow: 0, followA: 0, followed: false, hook: false,
      forks: [],
      wob: rank === 0 ? 0.011 : rank === 1 ? 0.024 : 0.08,
      turnSig: rank === 0 ? 0.011 : rank === 1 ? 0.035 : 0.16,
      turnMax: rank === 0 ? 0.048 : rank === 1 ? 0.19 : 0.9,
      kinkP: rank === 0 ? 0.13 : rank === 1 ? 0.28 : 0.5,
      wA: rank === 0 ? 1.4 + 0.4 * r() : 0.45,
      wB: rank === 0 ? 1.4 + 0.25 * r() : 1.0 + 0.2 * r(),
      wl: rank === 0 ? 3.2 + 2.2 * r() : 1.6,
      seed: (r() * 0x7fffffff) | 0,
      tilt0: (r() - 0.5) * 1.1, tiltF: 0.25 + 0.5 * r(), tiltP: r() * TAU,
      glow: rank === 0 ? 1 : rank === 1 ? 0.42 : 0,
      n: 0, px: EMPTY, py: EMPTY, nx: EMPTY, ny: EMPTY, hw: EMPTY,
      x0: 0, y0: 0, x1: 0, y1: 0,
      shown: 0, soft: 0,
      ...o,
    };
    f.lines.push(c);
    if (rank === 0) f.prim.push(c);
    return c;
  }
  /** how far a crack's tip has run, `age` seconds after the hit */
  const reach = (c: Line, age: number): number => (age <= c.start ? 0 : Math.min(c.len, (c.budget * (1 - Math.exp(-(age - c.start) / c.tau))) / c.k));
  /** the same against its budget (while the geometry is still being worked out) */
  const want = (c: Line, age: number): number => (age <= c.start ? 0 : Math.min(c.budget, (c.budget * (1 - Math.exp(-(age - c.start) / c.tau))) / c.k));

  /** One step of a tip: heading, the network's pull, arrest. */
  function advance(c: Line, step: number, ts: number): void {
    const r = c.f.r;
    const n = c.x.length;
    const x = c.x[n - 1];
    const z = c.z[n - 1];
    let h = c.heading;
    c.turn = clamp(c.turn * 0.97 + gauss(r) * c.turnSig, -c.turnMax, c.turnMax);
    h += c.turn * step + gauss(r) * c.wob;
    if (r() < c.kinkP * step) h += (r() < 0.5 ? -1 : 1) * (0.1 + 0.28 * r());
    // the network ahead
    const look = c.rank === 0 ? 1.0 : 0.7;
    if (nearest(x + Math.cos(h) * look * 0.55, z + Math.sin(h) * look * 0.55, look * 0.75, c) && near.s) {
      const s = near.s;
      const sa = Math.atan2(s.bz - s.az, s.bx - s.ax);
      let inc = Math.abs(angDiff(h, sa));
      if (inc > Math.PI / 2) inc = Math.PI - inc;
      const toward = Math.atan2(near.pz - z, near.px - x);
      if (c.follow <= 0 && !c.followed && inc < 0.36 && r() < 0.6) {
        c.followed = true;
        c.follow = 0.4 + 1.3 * r();
        c.followA = Math.abs(angDiff(h, sa)) < Math.PI / 2 ? sa : sa + Math.PI;
      } else if (c.follow <= 0) {
        // a crack running into a free surface turns to meet it square
        h += angDiff(h, toward) * Math.max(0, 0.32 * (1 - near.d / (look * 0.75)));
      }
      if (c.hook) h += angDiff(h, toward) * 0.5;
    }
    if (c.follow > 0) {
      h += angDiff(h, c.followA) * 0.5;
      c.follow -= step;
      if (c.follow <= 0) c.hook = true;
    }
    c.heading = h;
    let u = 1;
    let dead = false;
    const dx = Math.cos(h) * step;
    const dz = Math.sin(h) * step;
    // the slab's edge
    const lim = half - 0.02;
    if (x + dx > lim) u = Math.min(u, (lim - x) / dx);
    if (x + dx < -lim) u = Math.min(u, (-lim - x) / dx);
    if (z + dz > lim) u = Math.min(u, (lim - z) / dz);
    if (z + dz < -lim) u = Math.min(u, (-lim - z) / dz);
    u = Math.max(0, u);
    if (u < 1) dead = true;
    // the shore
    if (terrain.shoreAt(x + dx * u, z + dz * u) > TIP_SHORE) {
      let a = 0;
      let b = u;
      for (let i = 0; i < 8; i++) {
        const mid = (a + b) / 2;
        if (terrain.shoreAt(x + dx * mid, z + dz * mid) > TIP_SHORE) b = mid;
        else a = mid;
      }
      u = a;
      dead = true;
    }
    // another crack
    const hit = cross(x, z, x + dx * u, z + dz * u, c);
    if (hit <= 1) {
      u *= hit;
      dead = true;
    }
    const L = step * u;
    if (L > 0.004) {
      const nx = x + dx * u;
      const nz = z + dz * u;
      c.len += L;
      c.x.push(nx);
      c.z.push(nz);
      c.s.push(c.len);
      addSeg({ ax: x, az: z, bx: nx, bz: nz, c });
    }
    if (dead) {
      c.state = 2;
      return;
    }
    // a fast tip forks: the branch leaves at 20 to 50 degrees and the crack leans a little the other way
    if (c.forks.length && c.len >= c.forks[0]) {
      c.forks.shift();
      const left = c.budget - c.len;
      if (left > 1.2) {
        const side = r() < 0.5 ? -1 : 1;
        c.heading -= side * 0.1;
        const b = line(c.f, 1, c, c.x[c.x.length - 1], c.z[c.z.length - 1], h + side * (0.36 + 0.5 * r()), left * (0.3 + 0.45 * r()) + 0.8, ts, {
          main: true, shy: 6, wA: 0.7, wB: 1.2, wl: 2.2, glow: 0.74,
        });
        b.tau = c.tau * 0.8;
        b.k = 1 - Math.exp(-0.55 / b.tau);
      }
    }
    if (c.len >= c.budget - 1e-3) c.state = 1;
  }

  /** A crack leaving point i of an earlier one, `off` radians from its line on one side. */
  function branch(p: Line, i: number, rank: number, side: number, off: number, budget: number, ts: number, o: Partial<Line> = {}): Line {
    const h = Math.atan2(p.z[i] - p.z[i - 1], p.x[i] - p.x[i - 1]);
    return line(p.f, rank, p, p.x[i], p.z[i], h + side * off, budget, ts, o);
  }
  function pick(pool: Line[], r: Rand): Line {
    let tot = 0;
    for (const c of pool) tot += c.len;
    let at = r() * tot;
    for (const c of pool) {
      at -= c.len;
      if (at <= 0) return c;
    }
    return pool[0];
  }

  /** The whole fracture's geometry, tips run together in time so that each stops on what was there before it. */
  function fracture(x: number, z: number): Fracture {
    const seed = (Math.imul(Math.round(x * 100) + 40000, 73856093) ^ Math.imul(Math.round(z * 100) + 40000, 19349663) ^ Math.imul(++counter, 83492791)) >>> 0;
    const r = rng(seed);
    const f: Fracture = {
      id: counter, x, z, cx: toPxX(x), cy: toPxZ(z), r, seed, lines: [], prim: [],
      grown: false, age: 0, growEnd: 0, heal: -1, healFor: HEAL_S, healDrawn: -1,
      bx: 0, by: 0, bw: 0, bh: 0,
      main: null as unknown as HTMLCanvasElement, g: null as unknown as CanvasRenderingContext2D,
      clear: null as unknown as HTMLCanvasElement, c: null as unknown as CanvasRenderingContext2D,
      aFine: 1, aSec: 1, aMain: 1, aClear: 1,
      wx: (env.uWind.value as THREE.Vector2).x, wz: (env.uWind.value as THREE.Vector2).y,
      patch: [], patchDrawn: 0, wedges: [], chips: [], blob: [],
      planes: new Float32Array(0), slot: 0, hitClock: 0, win: null,
    };
    // beside an old fracture the ice is already relieved: fewer primaries, shorter
    const relieved = nearest(x, z, 2.5, null);
    const nPrim = relieved ? 3 : 3 + Math.floor(r() * 3);
    const scale = relieved ? 0.66 : 1;
    // one crack runs through the point, a little bent there; the others leave it at uneven angles in the gaps
    const a0 = r() * TAU;
    const angles = [a0, a0 + Math.PI + gauss(r) * 0.2];
    while (angles.length < nPrim) {
      const sorted = angles.map((a) => ((a % TAU) + TAU) % TAU).sort((a, b) => a - b);
      let gap = 0;
      let at = 0;
      for (let i = 0; i < sorted.length; i++) {
        const g = (i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + TAU) - sorted[i];
        if (g > gap) {
          gap = g;
          at = sorted[i];
        }
      }
      angles.push(at + gap * (0.3 + 0.4 * r()));
    }
    for (let i = 0; i < nPrim; i++) {
      const L = Math.max(6, (i === 0 ? 13 + 5 * r() : i === 1 ? 9 + 6 * r() : 6 + 5.5 * r()) * scale);
      const c = line(f, 0, null, x, z, angles[i], L, i < 2 ? 0 : 0.02 * i + 0.07 * r());
      if (i < 2) c.wA += 0.3;
      const nForks = i === 0 ? 1 + (r() < 0.4 ? 1 : 0) : i === 1 ? (r() < 0.65 ? 1 : 0) : r() < 0.35 ? 1 : 0;
      for (let j = 0; j < nForks; j++) c.forks.push(L * (0.26 + 0.2 * j + 0.2 * r()));
    }
    // a few short cracks out of the point itself, clear of the primaries
    const nRadial = 2 + Math.floor(r() * 2);
    for (let i = 0; i < nRadial; i++) {
      let a = r() * TAU;
      for (let tries = 0; tries < 6 && angles.some((p) => Math.abs(angDiff(a, p)) < 0.3); tries++) a = r() * TAU;
      line(f, 2, null, x, z, a, 0.3 + 0.9 * r(), 0.03 + 0.1 * r());
    }

    // what leaves the primaries later: cracks across to a neighbour (they close plates), secondaries, hairlines
    const events: { t: number; kind: number }[] = [];
    const nRing = relieved ? 1 : 1 + Math.floor(r() * 2.6);
    for (let i = 0, t = 0.2 + 0.1 * r(); i < nRing; i++, t += 0.08 + 0.16 * r()) events.push({ t, kind: 0 });
    const nSec = relieved ? 2 : 2 + Math.floor(r() * 3);
    for (let i = 0; i < nSec; i++) events.push({ t: 0.28 + 0.7 * r(), kind: 1 });
    const nHair = relieved ? 6 + Math.floor(r() * 4) : 9 + Math.floor(r() * 7);
    for (let i = 0; i < nHair; i++) events.push({ t: 0.2 + 0.78 * r(), kind: 2 });
    events.sort((a, b) => a.t - b.t);

    const DT = 1 / 120;
    let ev = 0;
    for (let ts = 0; ts < 2.4; ts += DT) {
      while (ev < events.length && events[ev].t <= ts) {
        const kind = events[ev++].kind;
        if (kind === 0) {
          const pool = f.prim.filter((c) => c.len > 2.2);
          if (pool.length === 0) continue;
          const p = pool[Math.floor(r() * pool.length)];
          const i = clamp(Math.floor(p.x.length * (0.3 + 0.4 * r())), 1, p.x.length - 1);
          // toward the neighbour that is nearer round the point
          const a = Math.atan2(p.z[1] - p.z[0], p.x[1] - p.x[0]);
          let gapL = TAU;
          let gapR = TAU;
          for (const q of f.prim) {
            if (q === p || q.x.length < 2) continue;
            const d = (((Math.atan2(q.z[1] - q.z[0], q.x[1] - q.x[0]) - a) % TAU) + TAU) % TAU;
            gapL = Math.min(gapL, d);
            gapR = Math.min(gapR, TAU - d);
          }
          const side = gapL < gapR ? 1 : -1;
          const gap = Math.min(gapL, gapR);
          const across = 2 * p.s[i] * Math.sin(Math.min(gap, 2.4) / 2);
          branch(p, i, 1, side, Math.PI / 2 + gauss(r) * 0.22, clamp(across * 1.35 + 0.8, 2.2, 8), ts, { wA: 0.5 });
        } else if (kind === 1) {
          const pool = f.lines.filter((c) => c.rank < 1 && c.x.length >= 5);
          if (pool.length === 0) continue;
          const p = pick(pool, r);
          const i = 1 + Math.floor(r() * (p.x.length - 2));
          branch(p, i, 1, r() < 0.5 ? -1 : 1, 0.95 + 0.55 * r(), 1 + 3.4 * r(), ts);
        } else {
          const pool = f.lines.filter((c) => c.rank < 2 && c.x.length >= 4);
          if (pool.length === 0) continue;
          const p = pick(pool, r);
          // near the point: among the parent's points within a few metres of it
          let last = 1;
          while (last < p.x.length - 2 && Math.hypot(p.x[last + 1] - x, p.z[last + 1] - z) < 3.6) last++;
          const i = 1 + Math.floor(r() * last);
          branch(p, Math.min(i, p.x.length - 1), 2, r() < 0.5 ? -1 : 1, 0.4 + 0.9 * r(), 0.3 + 1.7 * r() * r(), ts);
        }
      }
      let growing = ev < events.length;
      for (let i = 0; i < f.lines.length; i++) {
        const c = f.lines[i];
        if (c.state !== 0) continue;
        growing = true;
        const target = want(c, ts);
        let guard = 0;
        while (c.state === 0 && guard++ < 64) {
          const left = target - c.len;
          const step = c.step * (0.7 + 0.6 * r());
          if (left >= step) advance(c, step, ts);
          else if (target >= c.budget - 1e-6 && left > 1e-3) advance(c, left, ts);
          else {
            if (target >= c.budget - 1e-6) c.state = 1;
            break;
          }
        }
      }
      if (!growing) break;
    }
    for (const c of f.lines) if (c.state === 0) c.state = 1;
    return f;
  }

  // ---- the drawing ----
  /** a core's width at a length along it, px */
  function widthAt(c: Line, s: number): number {
    if (c.rank === 2) return 1;
    const fine = noise1(s * 4.3, c.seed ^ 0x9e3);
    let w = (c.wA * Math.exp(-s / c.wl) + c.wB) * (0.58 + 0.56 * noise1(s * 1.1, c.seed) + 0.5 * fine * fine);
    // a free tip thins to a hairline; one stopped on a crack keeps its width to the junction
    if (c.state === 1) w *= 0.3 + 0.7 * sstep(0, Math.min(1.4, c.len * 0.35), c.len - s);
    return w;
  }
  const tiltAt = (c: Line, s: number): number => c.tilt0 + 0.35 * Math.sin(s * c.tiltF + c.tiltP);

  /** The geometry in canvas px, the layers, and the crushed ice and cleared patch at the point. */
  function dress(f: Fracture): void {
    let x0 = f.cx - NODE;
    let y0 = f.cy - NODE;
    let x1 = f.cx + NODE;
    let y1 = f.cy + NODE;
    let end = 0.4;
    for (const c of f.lines) {
      const n = c.x.length;
      c.n = n;
      c.px = new Float32Array(n);
      c.py = new Float32Array(n);
      c.nx = new Float32Array(n);
      c.ny = new Float32Array(n);
      c.hw = new Float32Array(n);
      c.x0 = c.y0 = Infinity;
      c.x1 = c.y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        c.px[i] = toPxX(c.x[i]);
        c.py[i] = toPxZ(c.z[i]);
        c.x0 = Math.min(c.x0, c.px[i]);
        c.y0 = Math.min(c.y0, c.py[i]);
        c.x1 = Math.max(c.x1, c.px[i]);
        c.y1 = Math.max(c.y1, c.py[i]);
      }
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1);
        const b = Math.min(n - 1, i + 1);
        const tx = c.px[b] - c.px[a];
        const ty = c.py[b] - c.py[a];
        const l = Math.hypot(tx, ty) || 1;
        c.nx[i] = -ty / l;
        c.ny[i] = tx / l;
        c.hw[i] = widthAt(c, c.s[i]) / 2;
      }
      if (n > 1) {
        x0 = Math.min(x0, c.x0 - SOFT);
        y0 = Math.min(y0, c.y0 - SOFT);
        x1 = Math.max(x1, c.x1 + SOFT);
        y1 = Math.max(y1, c.y1 + SOFT);
        // when its tip arrives where it stops
        const share = Math.min(0.999999, (c.len / c.budget) * c.k);
        end = Math.max(end, c.start - c.tau * Math.log(1 - share));
      }
    }
    f.growEnd = end + 0.02;
    f.bx = clamp(Math.floor(x0 / 2) * 2, 0, W);
    f.by = clamp(Math.floor(y0 / 2) * 2, 0, H);
    f.bw = clamp(Math.ceil(x1 / 2) * 2, 0, W) - f.bx;
    f.bh = clamp(Math.ceil(y1 / 2) * 2, 0, H) - f.by;
    const layer = (k: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.ceil(f.bw * k));
      cv.height = Math.max(1, Math.ceil(f.bh * k));
      const ctx = cv.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, cv.width, cv.height);
      // everything is added: a black shape adds nothing, and its shadow (the blur) adds its colour
      ctx.globalCompositeOperation = 'lighter';
      ctx.setTransform(k, 0, 0, k, -f.bx * k, -f.by * k);
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#000';
      ctx.lineJoin = 'round';
      return [cv, ctx];
    };
    [f.main, f.g] = layer(MAIN_SCALE);
    [f.clear, f.c] = layer(CLEAR_SCALE);

    const r = f.r;
    // the cleared snow: a patch about 2.5 m in reach, its edge cut into streaks along the wind as the lake's
    // own snow is (each entry an ellipse: centre, half length along the wind, half width, px)
    f.patch.push(0, 0, 1.25 * P, 1.05 * P);
    const streaks = 34 + Math.floor(r() * 12);
    for (let i = 0; i < streaks; i++) {
      const a = r() * TAU;
      const d = (0.5 + 1.5 * Math.sqrt(r())) * P;
      f.patch.push(Math.cos(a) * d, Math.sin(a) * d, (0.5 + 1.1 * r()) * P, (0.07 + 0.3 * r() * r()) * P);
    }
    // the crushed ice: a small uneven core, wedges out of it between the primaries, and chips thrown round it
    const lumps = 11;
    for (let i = 0; i < lumps; i++) f.blob.push((0.07 + 0.17 * r() * r()) * P);
    const nW = 3 + Math.floor(r() * 3);
    for (let i = 0; i < nW; i++) f.wedges.push(r() * TAU, (0.14 + 0.42 * r() * r()) * P, 1.6 + 2.2 * r());
    const nC = 26 + Math.floor(r() * 16);
    for (let i = 0; i < nC; i++) {
      const a = r() * TAU;
      const d = (0.1 + 0.8 * r() * r()) * P;
      f.chips.push(Math.cos(a) * d, Math.sin(a) * d, 0.5 + 1.0 * r() * r());
    }
  }

  /** a path along a crack from length s0 to s1, each point moved `side(s)` px along its normal */
  function trace(ctx: CanvasRenderingContext2D, c: Line, s0: number, s1: number, side: ((s: number) => number) | null): void {
    let i = 1;
    while (i < c.n - 1 && c.s[i] < s0) i++;
    const at = (s: number, j: number, first: boolean): void => {
      const a = j - 1;
      const k = clamp((s - c.s[a]) / (c.s[j] - c.s[a] || 1), 0, 1);
      let x = c.px[a] + (c.px[j] - c.px[a]) * k;
      let y = c.py[a] + (c.py[j] - c.py[a]) * k;
      if (side) {
        const o = side(s);
        x += (c.nx[a] + (c.nx[j] - c.nx[a]) * k) * o;
        y += (c.ny[a] + (c.ny[j] - c.ny[a]) * k) * o;
      }
      if (first) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    };
    at(s0, i, true);
    while (i < c.n - 1 && c.s[i] < s1) {
      at(c.s[i], i, false);
      i++;
    }
    at(s1, i, false);
  }
  /** a core's outline from length s0 to s1 as a closed path: its own width, `more` px wider each side */
  function ribbon(ctx: CanvasRenderingContext2D, c: Line, s0: number, s1: number, more: number): void {
    let i0 = 1;
    while (i0 < c.n - 1 && c.s[i0] < s0) i0++;
    let i1 = i0;
    while (i1 < c.n - 1 && c.s[i1] < s1) i1++;
    const at = (s: number, j: number, sign: number, first: boolean): void => {
      const a = j - 1;
      const k = clamp((s - c.s[a]) / (c.s[j] - c.s[a] || 1), 0, 1);
      const h = (c.hw[a] + (c.hw[j] - c.hw[a]) * k + more) * sign;
      const x = c.px[a] + (c.px[j] - c.px[a]) * k + (c.nx[a] + (c.nx[j] - c.nx[a]) * k) * h;
      const y = c.py[a] + (c.py[j] - c.py[a]) * k + (c.ny[a] + (c.ny[j] - c.ny[a]) * k) * h;
      if (first) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    };
    at(s0, i0, 1, true);
    for (let i = i0; i < i1; i++) ctx.lineTo(c.px[i] + c.nx[i] * (c.hw[i] + more), c.py[i] + c.ny[i] * (c.hw[i] + more));
    at(s1, i1, 1, false);
    at(s1, i1, -1, false);
    for (let i = i1 - 1; i >= i0; i--) ctx.lineTo(c.px[i] - c.nx[i] * (c.hw[i] + more), c.py[i] - c.ny[i] * (c.hw[i] + more));
    at(s0, i0, -1, false);
    ctx.closePath();
  }

  /** how far the snow is blown off to each side of a primary at a length along it, metres */
  const openAt = (c: Line, s: number): number =>
    (0.72 * Math.exp(-s / 6) + 0.3) * (0.55 + 0.9 * noise1(s * 0.8, c.seed ^ 0x51ed)) * sstep(0, c.len * 0.3, c.len - s);

  /** A crack from length s0 to s1 added to its fracture's layers: the core, the glow beside it, the snow cleared. */
  function soften(c: Line, s0: number, s1: number): void {
    const f = c.f;
    if (s1 <= s0) return;
    const g = f.g;
    const cl = f.c;
    const pieces = Math.max(1, Math.ceil((s1 - s0) / 0.7));
    for (let i = 0; i < pieces; i++) {
      const a = s0 + ((s1 - s0) * i) / pieces;
      const b = s0 + ((s1 - s0) * (i + 1)) / pieces;
      const mid = (a + b) / 2;
      const w = widthAt(c, mid);
      const far = Math.exp(-mid / 6);
      if (c.main) {
        // the snow-filled core, its edge a texel soft
        g.shadowBlur = 1.8 * MAIN_SCALE;
        g.shadowColor = 'rgba(255,0,0,1)';
        g.beginPath();
        ribbon(g, c, a, b, 0.25);
        // and packed into lumps along it near the point
        for (let k = Math.floor(a / LUMP) + 1; k * LUMP <= b; k++) {
          const s = k * LUMP;
          if (hash1(k, c.seed ^ 0x5a5) > 0.7 * Math.exp(-s / 3.5)) continue;
          let j = 1;
          while (j < c.n - 1 && c.s[j] < s) j++;
          const q = clamp((s - c.s[j - 1]) / (c.s[j] - c.s[j - 1] || 1), 0, 1);
          const x = c.px[j - 1] + (c.px[j] - c.px[j - 1]) * q;
          const y = c.py[j - 1] + (c.py[j] - c.py[j - 1]) * q;
          const long = 2.2 + 3.4 * hash1(k, c.seed ^ 0x11f);
          const wide = 1.3 + 1.5 * hash1(k, c.seed ^ 0x2e7);
          const dir = Math.atan2(-c.nx[j], c.ny[j]);
          g.moveTo(x + Math.cos(dir) * long, y + Math.sin(dir) * long);
          g.ellipse(x, y, long, wide, dir, 0, TAU);
        }
        g.fill('nonzero');
      }
      // the clear ice right beside the core
      g.lineCap = 'butt';
      g.shadowBlur = 7 * MAIN_SCALE;
      g.shadowColor = `rgba(0,255,0,${(c.glow * (0.6 + 0.4 * far) * (0.72 + 0.28 * noise1(mid * 0.7, c.seed ^ 0x3c3))).toFixed(3)})`;
      g.lineWidth = w + 5;
      g.beginPath();
      trace(g, c, a, b, null);
      g.stroke();
      if (c.rank !== 0) continue;
      // the crack's plane leaning away under the surface: a sheet of lit ice from the core out to the side it
      // leans to, wide by the point and narrowing outward
      const sheet = (s: number): number => (8 + 16 * Math.exp(-s / 7)) * (0.5 + noise1(s * 0.45, c.seed ^ 0x6d1));
      const lean = (s: number): number => (tiltAt(c, s) / 0.9) * (sheet(s) / 2 + 1);
      g.shadowBlur = 12 * MAIN_SCALE;
      g.shadowColor = `rgba(0,255,0,${(0.35 + 0.45 * far).toFixed(3)})`;
      g.lineWidth = sheet(mid);
      g.beginPath();
      trace(g, c, a, b, lean);
      g.stroke();
      // and the sheet's grain: fine planes leaving the core, most on that side, each thinning to nothing
      g.shadowBlur = 2.4 * MAIN_SCALE;
      g.shadowColor = `rgba(0,255,0,${(0.2 + 0.28 * far).toFixed(3)})`;
      g.beginPath();
      for (let k = Math.floor(a / GRAIN) + 1; k * GRAIN <= b; k++) {
        const s = clamp(k * GRAIN + (hash1(k, c.seed ^ 0x7f) - 0.5) * 0.22, 0, c.len);
        const h1 = hash1(k, c.seed ^ 0x1234);
        const h2 = hash1(k, c.seed ^ 0x4321);
        const side = (tiltAt(c, s) < 0 ? -1 : 1) * (h2 < 0.25 ? -1 : 1);
        const len = (6 + 22 * h1 * h1) * (0.45 + Math.exp(-s / 6)) * (h2 < 0.25 ? 0.5 : 1);
        const turn = (hash1(k, c.seed ^ 0x99) - 0.5) * 1.1;
        let j = 1;
        while (j < c.n - 1 && c.s[j] < s) j++;
        const q = clamp((s - c.s[j - 1]) / (c.s[j] - c.s[j - 1] || 1), 0, 1);
        const x = c.px[j - 1] + (c.px[j] - c.px[j - 1]) * q;
        const y = c.py[j - 1] + (c.py[j] - c.py[j - 1]) * q;
        const nx = c.nx[j] * side;
        const ny = c.ny[j] * side;
        // (the tangent is the normal turned a quarter)
        const dx = nx * Math.cos(turn) + ny * Math.sin(turn);
        const dy = ny * Math.cos(turn) - nx * Math.sin(turn);
        g.moveTo(x - dy * 1.2, y + dx * 1.2);
        g.lineTo(x + dx * len, y + dy * len);
        g.lineTo(x + dy * 1.2, y - dx * 1.2);
        g.closePath();
      }
      g.fill('nonzero');
      // the snow blown off along it: wide by the point, thinner the farther out, gone before the tip; its edges
      // cut into streaks along the wind
      const open = openAt(c, mid);
      if (open > 0.03) {
        const along = Math.atan2(f.wz, f.wx);
        cl.lineCap = 'round';
        cl.strokeStyle = '#00f';
        cl.fillStyle = '#00f';
        cl.shadowBlur = 7 * CLEAR_SCALE;
        cl.shadowColor = 'rgba(0,0,255,1)';
        cl.lineWidth = 1.1 * open * P;
        cl.beginPath();
        trace(cl, c, a, b, null);
        cl.stroke();
        cl.beginPath();
        for (let k = Math.floor(a / STREAK) + 1; k * STREAK <= b; k++) {
          const s = k * STREAK;
          const o = openAt(c, s) * P;
          if (o < 2) continue;
          let j = 1;
          while (j < c.n - 1 && c.s[j] < s) j++;
          const q = clamp((s - c.s[j - 1]) / (c.s[j] - c.s[j - 1] || 1), 0, 1);
          const off = (hash1(k, c.seed ^ 0x2b1) - 0.5) * 1.5 * o;
          const x = c.px[j - 1] + (c.px[j] - c.px[j - 1]) * q + c.nx[j] * off + f.wx * o * 0.25;
          const y = c.py[j - 1] + (c.py[j] - c.py[j - 1]) * q + c.ny[j] * off + f.wz * o * 0.25;
          const long = (0.6 + 1.0 * hash1(k, c.seed ^ 0x77a)) * o;
          const wide = (0.14 + 0.3 * hash1(k, c.seed ^ 0x913)) * o;
          cl.moveTo(x + Math.cos(along) * long, y + Math.sin(along) * long);
          cl.ellipse(x, y, long, wide, along, 0, TAU);
        }
        cl.fill('nonzero');
      }
    }
  }
  /** The point itself: the crushed ice (a small uneven core and wedges out of it) and the glow round it. */
  function node(f: Fracture): void {
    const g = f.g;
    g.shadowBlur = 24 * MAIN_SCALE;
    g.shadowColor = 'rgba(0,255,0,0.9)';
    g.beginPath();
    g.arc(f.cx, f.cy, 0.4 * P, 0, TAU);
    g.fill();
    g.shadowBlur = 1.8 * MAIN_SCALE;
    g.shadowColor = 'rgba(255,0,0,1)';
    g.beginPath();
    const nb = f.blob.length;
    for (let i = 0; i <= nb; i++) {
      const a = (i / nb) * TAU;
      const rad = f.blob[i % nb];
      if (i === 0) g.moveTo(f.cx + rad, f.cy);
      else g.lineTo(f.cx + Math.cos(a) * rad, f.cy + Math.sin(a) * rad);
    }
    for (let i = 0; i < f.wedges.length; i += 3) {
      const a = f.wedges[i];
      const l = f.wedges[i + 1];
      const w = f.wedges[i + 2] / 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      g.moveTo(f.cx - sa * w, f.cy + ca * w);
      g.lineTo(f.cx + ca * l, f.cy + sa * l);
      g.lineTo(f.cx + sa * w, f.cy - ca * w);
      g.closePath();
    }
    g.fill('nonzero');
  }
  /** The cleared patch at a share of its size (it opens outward from the point). */
  function patch(f: Fracture, k: number): void {
    const cl = f.c;
    const along = Math.atan2(f.wz, f.wx);
    cl.fillStyle = '#00f';
    cl.shadowBlur = 7 * CLEAR_SCALE;
    cl.shadowColor = 'rgba(0,0,255,1)';
    cl.beginPath();
    for (let i = 0; i < f.patch.length; i += 4) {
      const x = f.cx + f.patch[i] * k;
      const y = f.cy + f.patch[i + 1] * k;
      cl.moveTo(x + Math.cos(along) * f.patch[i + 2] * k, y + Math.sin(along) * f.patch[i + 2] * k);
      cl.ellipse(x, y, f.patch[i + 2] * k, f.patch[i + 3] * k, along, 0, TAU);
    }
    cl.fill('nonzero');
    f.patchDrawn = k;
  }

  /** The canvas put together again inside a rectangle: black, then every fracture that reaches into it; and so in
   *  every window it reaches. Only a rectangle no window holds whole is owed to the GPU in the slot's whole canvas. */
  function redraw(x0: number, y0: number, x1: number, y1: number): void {
    if (!m) return;
    x0 = clamp(Math.floor(x0), 0, W);
    y0 = clamp(Math.floor(y0), 0, H);
    x1 = clamp(Math.ceil(x1), 0, W);
    y1 = clamp(Math.ceil(y1), 0, H);
    if (x1 <= x0 || y1 <= y0) return;
    paint(m, 0, 0, x0, y0, x1, y1);
    redraws++;
    let inside = false;
    for (const w of wins) {
      if (!w.owner) continue;
      const a = Math.max(x0, w.x);
      const b = Math.max(y0, w.y);
      const c = Math.min(x1, w.x + WIN_PX);
      const d = Math.min(y1, w.y + WIN_PX);
      if (c <= a || d <= b) continue;
      paint(w.ctx, w.x, w.y, a, b, c, d);
      w.changed = true;
      if (a === x0 && b === y0 && c === x1 && d === y1) inside = true;
    }
    if (!inside) changed = true;
  }
  /** a rectangle of the slab's canvas (px) drawn into a 2D context whose corner is at (ox, oy) of it */
  function paint(m: CanvasRenderingContext2D, ox: number, oy: number, x0: number, y0: number, x1: number, y1: number): void {
    m.save();
    m.setTransform(1, 0, 0, 1, -ox, -oy);
    m.beginPath();
    m.rect(x0, y0, x1 - x0, y1 - y0);
    m.clip();
    m.globalCompositeOperation = 'source-over';
    m.globalAlpha = 1;
    m.fillStyle = '#000';
    m.fillRect(x0, y0, x1 - x0, y1 - y0);
    m.globalCompositeOperation = 'lighter';
    m.fillStyle = '#f00';
    m.strokeStyle = '#f00';
    m.lineJoin = 'round';
    m.lineCap = 'butt';
    for (const f of fractures) {
      if (f.bx >= x1 || f.by >= y1 || f.bx + f.bw <= x0 || f.by + f.bh <= y0) continue;
      // (the whole layer under the clip, so a texel is filtered the same whichever rectangle redraws it)
      if (f.aClear > 0.002) {
        m.globalAlpha = f.aClear;
        m.drawImage(f.clear, f.bx, f.by, f.bw, f.bh);
      }
      if (f.aMain > 0.002) {
        m.globalAlpha = f.aMain;
        m.drawImage(f.main, f.bx, f.by, f.bw, f.bh);
      }
      // the lesser cracks from their outlines, each laid three times a little wider and fainter: a soft edge
      for (const c of f.lines) {
        if (c.main || c.n < 2 || c.shown <= 0 || c.x0 - 6 >= x1 || c.y0 - 6 >= y1 || c.x1 + 6 <= x0 || c.y1 + 6 <= y0) continue;
        const a = c.rank === 1 ? f.aSec : f.aFine * 0.62;
        if (a <= 0.002) continue;
        if (c.rank === 2) {
          m.beginPath();
          trace(m, c, 0, c.shown, null);
          for (let k = 0; k < 2; k++) {
            m.globalAlpha = a * (k === 0 ? 0.6 : 0.4);
            m.lineWidth = 0.9 + 1.1 * k;
            m.stroke();
          }
        } else {
          for (let k = 0; k < 3; k++) {
            m.globalAlpha = a * (k === 0 ? 0.5 : k === 1 ? 0.3 : 0.2);
            m.beginPath();
            ribbon(m, c, 0, c.shown, 0.1 + 0.6 * k);
            m.fill();
          }
        }
      }
      // the chips of ice thrown round the point
      if (f.aFine > 0.002 && f.patchDrawn > 0 && f.cx + 34 > x0 && f.cx - 34 < x1 && f.cy + 34 > y0 && f.cy - 34 < y1) {
        for (let k = 0; k < 2; k++) {
          m.globalAlpha = f.aFine * (k === 0 ? 0.5 : 0.3);
          m.beginPath();
          for (let i = 0; i < f.chips.length; i += 3) {
            const rad = f.chips[i + 2] + 0.7 * k;
            m.moveTo(f.cx + f.chips[i] + rad, f.cy + f.chips[i + 1]);
            m.arc(f.cx + f.chips[i], f.cy + f.chips[i + 1], rad, 0, TAU);
          }
          m.fill('nonzero');
        }
      }
    }
    m.restore();
  }

  /** A fracture brought to `age`: what its tips have run since the last frame is drawn, and the rectangle round it redrawn. */
  function grow(f: Fracture, whole: boolean): void {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    // the patch of cleared snow opens over the first third of a second, and the point lights at once
    const open = whole ? 1 : 0.35 + 0.65 * sstep(0, 0.32, f.age);
    if (f.patchDrawn === 0) node(f);
    if (f.patchDrawn < 1 && (open >= 1 || open - f.patchDrawn > 0.07)) {
      patch(f, open);
      x0 = f.cx - NODE;
      y0 = f.cy - NODE;
      x1 = f.cx + NODE;
      y1 = f.cy + NODE;
    }
    for (const c of f.lines) {
      if (c.n < 2 || c.shown >= c.len) continue;
      const to = whole ? c.len : reach(c, f.age);
      if (to <= c.shown) continue;
      const layered = c.main || c.glow > 0;
      if (layered) {
        // into the layers in pieces of some centimetres or more: a main crack's tip waits for its piece
        if (to < c.len && to - c.soft < 0.06) continue;
        soften(c, c.soft, to);
        c.soft = to;
      }
      // this crack's rectangle: the points between what was shown and what is
      let ax = Infinity;
      let ay = Infinity;
      let bx = -Infinity;
      let by = -Infinity;
      for (let i = 0; i < c.n; i++) {
        if (i + 1 < c.n && c.s[i + 1] < c.shown) continue;
        ax = Math.min(ax, c.px[i]);
        ay = Math.min(ay, c.py[i]);
        bx = Math.max(bx, c.px[i]);
        by = Math.max(by, c.py[i]);
        if (c.s[i] > to) break;
      }
      c.shown = to;
      // one rectangle round all of this frame's: the canvas is put together once, after every layer is drawn
      // (a rectangle a crack, each taking the layers just drawn to, cost the GPU many times what one does)
      const pad = c.rank === 0 ? SOFT : layered ? 24 : 6;
      x0 = Math.min(x0, ax - pad);
      y0 = Math.min(y0, ay - pad);
      x1 = Math.max(x1, bx + pad);
      y1 = Math.max(y1, by + pad);
    }
    if (x1 > x0) redraw(x0, y0, x1, y1);
  }

  function levels(f: Fracture): void {
    const h = f.heal < 0 ? 0 : clamp(f.heal / f.healFor, 0, 1);
    f.aFine = 1 - sstep(0, 0.3, h);
    f.aSec = 1 - sstep(0.14, 0.55, h);
    f.aMain = 1 - sstep(0.34, 0.8, h);
    f.aClear = 1 - sstep(0.62, 1, h);
  }
  function startHeal(f: Fracture, seconds: number): void {
    if (f.heal >= 0) return;
    // whatever had not been shown yet is shown: a fracture heals whole
    if (!f.grown) {
      f.age = Math.max(f.age, f.growEnd);
      grow(f, true);
      f.grown = true;
    }
    f.heal = 0;
    f.healFor = seconds;
    f.healDrawn = -1;
    claim(f);
    iceClick.slot(f.slot, f.hitClock, clock, seconds);
    dropSegs(f);
  }
  function remove(f: Fracture): void {
    const i = fractures.indexOf(f);
    if (i >= 0) fractures.splice(i, 1);
    dropSegs(f);
    relay();
    redraw(f.bx, f.by, f.bx + f.bw, f.by + f.bh);
    if (f.win) f.win.fold = true;
    f.main.width = f.main.height = 0;
    f.clear.width = f.clear.height = 0;
  }

  function ensure(): void {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    m = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    m.fillStyle = '#000';
    m.fillRect(0, 0, W, H);
    tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    // seen from the orbit a texel is well under a pixel, and four times thinner still into the distance: the
    // mip chain and anisotropic taps keep a thin core from breaking into dots as the camera moves
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 16;
    iceCracks.window(win.x0 / NS, win.z0 / NS, W / NS, H / NS);
    iceCracks.texture = tex;
    poke();
  }

  // ---- the windows (round seven, A1): see WIN_ON ----
  /** a window for a fracture about to change, holding the whole picture over its square; null: draw as before */
  function claim(f: Fracture): Win | null {
    if (f.win) return f.win;
    if (!winOn || !renderer || !m || env.tier >= 4) return null;
    const x0 = Math.floor(Math.min(f.bx, f.cx - NODE) / WIN_STEP) * WIN_STEP;
    const y0 = Math.floor(Math.min(f.by, f.cy - NODE) / WIN_STEP) * WIN_STEP;
    const x1 = Math.ceil(Math.max(f.bx + f.bw, f.cx + NODE) / WIN_STEP) * WIN_STEP;
    const y1 = Math.ceil(Math.max(f.by + f.bh, f.cy + NODE) / WIN_STEP) * WIN_STEP;
    if (x1 - x0 > WIN_PX || y1 - y0 > WIN_PX) {
      wstat.misses++;
      return null;
    }
    let w = wins.find((o) => !o.owner);
    if (!w && wins.length < 2) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = WIN_PX;
      const ctx = cv.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
      const t = new THREE.CanvasTexture(cv);
      t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 16;
      w = { k: wins.length, cv, ctx, tex: t, x: 0, y: 0, owner: null, changed: false, fold: false };
      wins.push(w);
    }
    if (!w) {
      wstat.misses++;
      return null;
    }
    // the fracture's square in the middle of the window, on the grid, never before the canvas's corner
    w.x = Math.max(0, x0 - Math.floor((WIN_PX - (x1 - x0)) / 2 / WIN_STEP) * WIN_STEP);
    w.y = Math.max(0, y0 - Math.floor((WIN_PX - (y1 - y0)) / 2 / WIN_STEP) * WIN_STEP);
    w.owner = f;
    w.fold = false;
    f.win = w;
    // the whole picture over its square as it stands, the other fractures included (the window covers the canvas there)
    paint(w.ctx, w.x, w.y, w.x, w.y, w.x + WIN_PX, w.y + WIN_PX);
    w.changed = true;
    if (iceClickWin.read) iceClickWin.set(w.k, w.tex, (win.x0 + w.x) / NS, (win.z0 + w.y) / NS, WIN_PX / NS, WIN_PX / NS);
    pokeOwed = true;
    wstat.claims++;
    return w;
  }
  const box2 = new THREE.Box2();
  const at2 = new THREE.Vector2();
  let glRead: WebGLFramebuffer | null = null;
  /** the window's picture into the canvas's texture on the GPU, level by level */
  function copyIn(w: Win): void {
    if (tex && renderer) {
      // (three makes the whole chain again after a copy into level 0 of a texture that makes its own; the copies
      // below carry the levels that change, so that is held off for them. The canvas's texture is brought up to date
      // first, made with all its levels, and with its chain made if it is owed a whole upload; held off, three would
      // make it with one level, or upload it without its chain)
      renderer.initTexture(tex);
      const own = tex.generateMipmaps;
      tex.generateMipmaps = false;
      const be = (renderer as unknown as { backend: GLBackend }).backend;
      try {
        if (be.isWebGLBackend) {
          // WebGL2: three (0.186) blits a level above 0 to the rectangle from the copy's corner to (its width, its
          // height), not to its corner plus them, so the levels go by hand: level 0 through three (which also takes
          // both pictures to the GPU first), then each level read from the window's and copied in, three's own
          // bindings put back
          box2.min.set(0, 0);
          box2.max.set(Math.min(WIN_PX, W - w.x), Math.min(WIN_PX, H - w.y));
          at2.set(w.x, w.y);
          renderer.copyTextureToTexture(w.tex, tex, box2, at2, 0, 0);
          const gl = be.gl;
          const st = be.state;
          const src = be.get(w.tex).textureGPU;
          const dst = be.get(tex).textureGPU;
          glRead ??= gl.createFramebuffer();
          const was = st.currentBoundFramebuffers[gl.READ_FRAMEBUFFER] ?? null;
          st.bindFramebuffer(gl.READ_FRAMEBUFFER, glRead);
          st.bindTexture(gl.TEXTURE_2D, dst);
          for (let l = 1; l < WIN_LEVELS; l++) {
            const dx = w.x >> l;
            const dy = w.y >> l;
            const cw = Math.min(WIN_PX >> l, (W >> l) - dx);
            const ch = Math.min(WIN_PX >> l, (H >> l) - dy);
            if (cw <= 0 || ch <= 0) continue;
            gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, src, l);
            gl.copyTexSubImage2D(gl.TEXTURE_2D, l, dx, dy, 0, 0, cw, ch);
          }
          gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
          st.bindFramebuffer(gl.READ_FRAMEBUFFER, was);
          st.unbindTexture();
        } else for (let l = 0; l < WIN_LEVELS; l++) {
          const dx = w.x >> l;
          const dy = w.y >> l;
          const cw = Math.min(WIN_PX >> l, (W >> l) - dx);
          const ch = Math.min(WIN_PX >> l, (H >> l) - dy);
          if (cw <= 0 || ch <= 0) continue;
          box2.min.set(0, 0);
          box2.max.set(cw, ch);
          at2.set(dx, dy);
          renderer.copyTextureToTexture(w.tex, tex, box2, at2, l, l);
        }
      } finally {
        tex.generateMipmaps = own;
      }
      wstat.copies++;
    }
  }
  /** the window taken off when its fracture stops changing: read by the ice (?clickwin=read), copied in first */
  function fold(w: Win): void {
    if (iceClickWin.read) {
      copyIn(w);
      iceClickWin.set(w.k, null);
    }
    wstat.folds++;
    if (w.owner) w.owner.win = null;
    w.owner = null;
    w.fold = false;
    pokeOwed = true;
  }

  function hit(x: number, z: number): boolean {
    if (gone || typeof document === 'undefined') return false;
    if (!(Math.abs(x) < half - 0.05 && Math.abs(z) < half - 0.05) || terrain.shoreAt(x, z) > HIT_SHORE) return false;
    ensure();
    // at most four alive: a fifth heals the oldest early (and nothing piles up behind a run of hits)
    const whole = fractures.filter((f) => f.heal < 0);
    if (env.tier >= 4) while (fractures.length >= ALIVE) remove(fractures[0]);
    else {
      for (let i = 0; i <= whole.length - ALIVE; i++) startHeal(whole[i], FAST_S);
      while (fractures.length >= ALIVE + 2) remove(fractures[0]);
    }
    const f = fracture(x, z);
    dress(f);
    const used = new Set(fractures.map((o) => o.slot));
    f.slot = 0;
    while (used.has(f.slot) && f.slot < CLICK_SLOTS - 1) f.slot++;
    fractures.push(f);
    claim(f);
    planes(f);
    f.hitClock = clock;
    iceClick.slot(f.slot, clock, 1e9, 1);
    if (env.tier >= 4) {
      // a still: the finished fracture at once, gone down to its depths
      f.age = f.growEnd;
      f.hitClock = clock - f.growEnd - SINK_S * 2;
      iceClick.slot(f.slot, f.hitClock, 1e9, 1);
      grow(f, true);
      f.grown = true;
    }
    relay();
    flush();
    return true;
  }

  /**
   * three (0.186) refreshes a mesh's bindings, and so notices a texture swapped into a node or redrawn, only on a
   * frame where its observer sees the mesh change (NodeMaterialObserver: material properties, the geometry's
   * attribute versions and draw range, the object's matrix). The ground's material holds no node property, so on a
   * frame where nothing else about it changed (a held record, a paused island, a still) the slot's new picture
   * would never reach the GPU. The draw range is the one thing watched that costs nothing to change: any count
   * from the whole index upward draws the same triangles, so each poke sets one the observer has not seen.
   */
  let pokes = 0;
  function poke(): void {
    const g = terrain.ground;
    const all = g.index ? g.index.count : g.attributes.position.count;
    pokes = (pokes % 1000000) + 1;
    g.drawRange.count = all + pokes;
  }
  function flush(): void {
    if (changed && tex) {
      tex.needsUpdate = true;
      poke();
      uploads++;
    }
    changed = false;
    for (const w of wins) {
      if (w.changed && w.owner) {
        w.tex.needsUpdate = true;
        pokeOwed = true;
        wstat.uploads++;
        // (copied in at once unless the ice reads the window; the copy takes the window to the GPU first)
        if (!iceClickWin.read) copyIn(w);
      }
      w.changed = false;
      // (the copy takes the window's last picture to the GPU first: three uploads a texture it copies from)
      if (w.fold) fold(w);
    }
    if (pokeOwed) poke();
    pokeOwed = false;
  }

  // ---- the cracks in depth: each line as planes, laid once at the hit; the ice grows them down by the clock ----
  /** seconds, counted as the fractures' ages are (ice.ts reads it as iceClick.clock) */
  let clock = 0;
  /** when a crack's tip passed s metres along it, seconds after the hit (the inverse of reach) */
  const bornAt = (c: Line, s: number): number => {
    const q = (s * c.k) / Math.max(c.budget, 1e-6);
    return q >= 0.999 ? c.f.growEnd : Math.min(c.f.growEnd, c.start - c.tau * Math.log(1 - q));
  };
  function planes(f: Fracture): void {
    const r = rng(f.seed ^ 0x51ab);
    const lay: number[] = [];
    const ends: number[] = [];
    const more: number[] = [];
    // the crushed ice at the point (ice.ts draws it as the network's centres): x, z, radius, size; rank 3
    lay.push(f.x, f.z, 0.06 + 0.035 * r(), 1, 0, 0, 0, 0);
    more.push(0, 0, f.slot, 3);
    for (const c of f.lines) {
      const n = c.x.length;
      if (n < 2 || c.len < 0.03) continue;
      const keep = simplify(c.x, c.z, 0.003, 0.4);
      // its lean, as the network's (4 to 34 degrees off the vertical, either way); a primary mostly through the ice
      const lean = Math.tan(((4 + r() * 30) * Math.PI) / 180) * (r() < 0.5 ? -1 : 1);
      const d0 = c.rank === 0 ? (r() < 0.55 ? ICE_M : 0.45 + 0.3 * r()) : c.rank === 1 ? 0.18 + 0.3 * r() : 0.03 + 0.1 * r();
      const w0 = c.rank === 0 ? 0.92 : c.rank === 1 ? 0.55 : 0.22;
      const depth = new Float32Array(n);
      const ws = new Float32Array(n);
      const born = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        // a crack that ran out shallows toward its tip; one that stopped on another goes down to its end
        const taper = c.state === 1 ? Math.min(1, (c.len - c.s[i]) / 0.8) : 1;
        depth[i] = Math.min(ICE_M, d0 * (0.15 + 0.85 * taper));
        ws[i] = w0 * Math.max(0.3, taper);
        born[i] = bornAt(c, c.s[i]);
      }
      ends.length = 0;
      const m = laySheets(c.x, c.z, keep, depth, ws, lean, lay, ends);
      for (let j = 0; j < m; j++) more.push(born[ends[j * 2]], born[ends[j * 2 + 1]], f.slot, c.rank);
    }
    const count = lay.length / SEG;
    f.planes = new Float32Array(count * CLICK_SEG);
    for (let i = 0; i < count; i++) {
      f.planes.set(lay.slice(i * SEG, i * SEG + SEG), i * CLICK_SEG);
      f.planes.set(more.slice(i * 4, i * 4 + 4), i * CLICK_SEG + SEG);
    }
  }
  let idsBuf: Float32Array | null = null;
  /** every live fracture's planes into the ice's texture and index (on a hit, and when one is removed) */
  function relay(): void {
    const { G, cell, size: sz } = iceClick.grid(terrain);
    const all = new Float32Array(CLICK_MAX * CLICK_SEG);
    let count = 0;
    for (const f of fractures) {
      // (a fracture's slot may have changed since its planes were laid)
      const n = Math.min(f.planes.length / CLICK_SEG, CLICK_MAX - count);
      for (let i = 0; i < n; i++) {
        all.set(f.planes.subarray(i * CLICK_SEG, i * CLICK_SEG + CLICK_SEG), (count + i) * CLICK_SEG);
        all[(count + i) * CLICK_SEG + SEG + 2] = f.slot;
      }
      count += n;
    }
    idsBuf ??= new Float32Array(G * G * CLICK_K);
    idsBuf.fill(-1);
    const lists = new Map<number, number[]>();
    const margin = 0.25;
    for (let i = 0; i < count; i++) {
      const o = i * CLICK_SEG;
      if (all[o + SEG + 3] > 2.5) {
        // a crushed point: every cell within its reach
        const reach = all[o + 2] * 2.6 + margin;
        for (let j = Math.max(0, Math.floor((all[o + 1] - reach + sz / 2) / cell)); j <= Math.min(G - 1, Math.floor((all[o + 1] + reach + sz / 2) / cell)); j++) {
          for (let ii = Math.max(0, Math.floor((all[o] - reach + sz / 2) / cell)); ii <= Math.min(G - 1, Math.floor((all[o] + reach + sz / 2) / cell)); ii++) {
            const key = j * G + ii;
            const l = lists.get(key);
            if (l) l.unshift(i);
            else lists.set(key, [i]);
          }
        }
        continue;
      }
      const ax = all[o], az = all[o + 1], bx = all[o + 2], bz = all[o + 3], k = all[o + 4];
      const da = depthOf(all[o + 5]);
      const db = depthOf(all[o + 6]);
      const el = Math.hypot(bx - ax, bz - az) || 1e-9;
      const nx = -(bz - az) / el;
      const nz = (bx - ax) / el;
      const px = [ax, bx, bx + nx * k * db, ax + nx * k * da];
      const pz = [az, bz, bz + nz * k * db, az + nz * k * da];
      const i0 = Math.max(0, Math.floor((Math.min(...px) - margin + sz / 2) / cell));
      const i1 = Math.min(G - 1, Math.floor((Math.max(...px) + margin + sz / 2) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(...pz) - margin + sz / 2) / cell));
      const j1 = Math.min(G - 1, Math.floor((Math.max(...pz) + margin + sz / 2) / cell));
      for (let j = j0; j <= j1; j++) {
        for (let ii = i0; ii <= i1; ii++) {
          const key = j * G + ii;
          const l = lists.get(key);
          if (l) l.push(i);
          else lists.set(key, [i]);
        }
      }
    }
    for (const [key, l] of lists) {
      // (a crowded cell keeps its deepest)
      const key2 = (i: number): number => (all[i * CLICK_SEG + SEG + 3] > 2.5 ? 10 : Math.max(depthOf(all[i * CLICK_SEG + 5]), depthOf(all[i * CLICK_SEG + 6])));
      if (l.length > CLICK_K) l.sort((p, q) => key2(q) - key2(p));
      for (let k = 0; k < Math.min(CLICK_K, l.length); k++) idsBuf[key * CLICK_K + k] = l[k];
    }
    iceClick.set(terrain, all, count, idsBuf);
    // (the planes' textures reach the ice on the next poke; the canvas itself has not changed: before round seven
    // this also took the whole canvas to the GPU at every hit; ?clickwin=off still does)
    if (winOn) pokeOwed = true;
    else changed = true;
  }

  /** seconds since the canvas was last drawn to while a fracture grows */
  let owed = 0;
  function tick(dt: number): void {
    if (fractures.length === 0) {
      owed = 0;
      return;
    }
    dt = clamp(dt, 0, 0.1);
    clock += dt;
    iceClick.clock = clock;
    // a growing fracture is drawn, and the canvas uploaded, at most DRAW_HZ times a second: every frame at
    // 60 Hz, every other at 120
    owed += dt;
    const draw = owed >= 1 / DRAW_HZ - DRAW_SLACK;
    if (draw) owed = 0;
    for (let i = fractures.length - 1; i >= 0; i--) {
      const f = fractures[i];
      f.age += dt;
      if (f.heal < 0) {
        if (!f.grown && (draw || f.age >= f.growEnd)) {
          grow(f, f.age >= f.growEnd);
          if (f.age >= f.growEnd) {
            // (once, at the end, the whole of it: nothing a narrow rectangle missed is left behind)
            redraw(f.bx, f.by, f.bx + f.bw, f.by + f.bh);
            f.grown = true;
            if (f.win) f.win.fold = true;
          }
        }
        if (f.age >= LINGER_S) startHeal(f, HEAL_S);
        continue;
      }
      f.heal += dt;
      if (f.heal >= f.healFor) {
        remove(f);
        continue;
      }
      // healing redraws the whole fracture: in about 160 steps, never more than HEAL_HZ a second
      if (f.heal - f.healDrawn >= Math.max(f.healFor / 160, 1 / HEAL_HZ) - 1e-4) {
        f.healDrawn = f.heal;
        levels(f);
        redraw(f.bx, f.by, f.bx + f.bw, f.by + f.bh);
      }
    }
    flush();
  }

  const piece: Crack = {
    update(dt: number): void {
      driven = true;
      if (!held) tick(dt);
    },
    hit,
    dispose(): void {
      gone = true;
      for (const f of fractures) {
        f.main.width = f.main.height = 0;
        f.clear.width = f.clear.height = 0;
      }
      fractures.length = 0;
      grid.clear();
      if (before && (iceCracks.texture === tex || iceCracks.texture === stand)) {
        iceCracks.window(0, 0, 1, 1);
        iceCracks.texture = before;
      }
      tex?.dispose();
      stand?.dispose();
      for (const w of wins) {
        if (w.owner && iceClickWin.read) iceClickWin.set(w.k, null);
        w.tex.dispose();
        w.cv.width = w.cv.height = 0;
      }
      wins.length = 0;
      if (glRead) (renderer as unknown as { backend: GLBackend }).backend.gl.deleteFramebuffer(glRead);
      glRead = null;
      terrain.ground.drawRange.count = Infinity;
      if (canvas) canvas.width = canvas.height = 0;
      canvas = null;
      m = null;
      tex = null;
      stand = null;
    },
    get active(): boolean {
      for (const f of fractures) if (f.heal >= 0 || !f.grown || f.age < f.growEnd + SINK_S) return true;
      return false;
    },
  };

  // ---- the test path (?crack=test): the piece runs itself until something else calls update() ----
  if (typeof location !== 'undefined' && typeof window !== 'undefined' && location.search.includes('crack=test')) {
    let last = performance.now();
    const loop = (now: number): void => {
      if (driven || gone) return;
      const dt = (now - last) / 1000;
      last = now;
      if (!held) {
        const t0 = performance.now();
        tick(dt);
        spent.tick = Math.max(spent.tick, performance.now() - t0);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    (window as unknown as { __crack?: unknown }).__crack = {
      hit(x: number, z: number): boolean {
        const t0 = performance.now();
        const ok = hit(x, z);
        spent.hit = Math.max(spent.hit, performance.now() - t0);
        return ok;
      },
      /** stop (or restart) the clock; with it stopped, step(seconds) moves it */
      hold(on = true): void {
        held = on;
      },
      step(seconds: number): void {
        for (let left = seconds; left > 1e-6; left -= 1 / 120) tick(Math.min(1 / 120, left));
      },
      /** (for measuring) the windows on or off for the hits that follow (?clickwin on one page) */
      win(on: boolean): void {
        winOn = on;
      },
      /** (for measuring) upload the canvas as it is; redraw every fracture's rectangle without uploading */
      touch(): void {
        changed = true;
        flush();
      },
      paint(): void {
        for (const f of fractures) redraw(f.bx, f.by, f.bx + f.bw, f.by + f.bh);
        changed = false;
      },
      /** the longest update and hit since the last call, ms */
      spent(): { tick: number; hit: number } {
        const out = { tick: +spent.tick.toFixed(2), hit: +spent.hit.toFixed(2) };
        spent.tick = spent.hit = 0;
        return out;
      },
      stats() {
        return {
          active: piece.active, fractures: fractures.length, uploads, redraws, win: [win.x0, win.z0, W, H, NS], wins: { ...wstat, read: iceClickWin.read, on: wins.map((w) => (w.owner ? [w.x, w.y] : null)) },
          lines: fractures.map((f) => f.lines.length),
          ages: fractures.map((f) => +f.age.toFixed(2)),
          boxes: fractures.map((f) => [f.bx, f.by, f.bw, f.bh]),
          segments: [...grid.values()].reduce((a, l) => a + l.length, 0),
        };
      },
      /** the canvas's channel sums (a read-back through a copy, so the canvas itself stays where it is) */
      sum(): number[] {
        if (!canvas) return [0, 0, 0];
        const cv = document.createElement('canvas');
        cv.width = W;
        cv.height = H;
        const ctx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        ctx.drawImage(canvas, 0, 0);
        const d = ctx.getImageData(0, 0, W, H).data;
        const out = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) {
          out[0] += d[i];
          out[1] += d[i + 1];
          out[2] += d[i + 2];
        }
        return out;
      },
      /** the canvas as a PNG data URL, a rectangle of it (px of the canvas: the slab's grid less stats().win's corner) */
      png(x = 0, y = 0, w = W, h = H): string {
        if (!canvas) return '';
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        (cv.getContext('2d') as CanvasRenderingContext2D).drawImage(canvas, -x, -y);
        return cv.toDataURL('image/png');
      },
      /** every crack of every live fracture as [rank, state, x0, z0, x1, z1, ...] (for the crossing check) */
      lines(): number[][] {
        return fractures.flatMap((f) => f.lines.map((c) => [c.rank, c.state, ...c.x.flatMap((x, i) => [+x.toFixed(3), +c.z[i].toFixed(3)])]));
      },
    };
  }

  return piece;
}
