// An island's sea: the solver (solver.ts, the scheme of reference.ts on the GPU), the foam field that rides it
// (foam.ts), the ripple layer beside it (ripples.ts), its surface (surface.ts), the stepping, and the checks that
// read the textures back. Mounted by the engine when the island's def has `water`; the manual is in types.ts (WATER).
// The warm start (warm.ts, round four): where pipeline/water_warm.mjs has baked this very sea (warm-states.ts, by its
// fingerprint), its steady state is laid before the reveal (ctx.hold) and the clock starts at the bake's time;
// `?warm=off` starts it still as before; `checks.warm()` says which happened.
import type { IslandContext, IslandWater, PickEvent, TslNode, WaterSpec } from '../types';
import { createFoam, foamingOf } from './foam';
import { createMirror, optionsOf, type Mirror, type MirrorStats } from './mirror';
import { ROUTE, SLEEP, createRipples } from './ripples';
import { GRAVITY, createSolver, type SwellComponent } from './solver';
import { loadRiver, riverStats, type RiverInfo, type RiverStats } from './river';
import { makeSurface } from './surface';
import { mountWalls } from './walls';
import { makeBackdrop, seaCutMask, seaIsFar } from './backdrop';
import { makeBedOccluder } from './occluder';
import { floorShedOn } from '../governor';
import { createWindSea, jonswap, seeded, spreadOf, type WindSea } from './windsea';
import { WARM_SCHEME, fingerprintOf, packState, unpackState, type WarmHeader } from './warm';
import { WARM_STATES, type WarmEntry } from './warm-states';
import { SWELL_TILE, createPastBed, type Past } from './past';

/** The solver's fixed step: seconds of island time. One step a frame at 120 Hz, two at 60 Hz. */
export const WATER_DT = 1 / 120;
/** No frame takes more steps than this; what is left over is dropped. */
const MAX_STEPS = 4;

/** reference.ts recordSwell: five components around the record (share of the energy, period as a multiple of
 *  the record's, direction off the record's in degrees, phase). Their energies sum to (Hs / 4)^2. Phases are
 *  fixed, so every visit is the same sea. */
const SPREAD: [number, number, number, number][] = [
  [0.4, 1, 0, 0.0],
  [0.18, 8.0 / 8.65, -5, 2.1],
  [0.18, 9.3 / 8.65, 5, 4.4],
  [0.12, 7.5 / 8.65, 7, 1.3],
  [0.12, 10.0 / 8.65, -7, 5.2],
];

// ---- the swell's spectrum (round two, item 3): an irregular, directional sea at the open edge
/** The spectrum's defaults: components, JONSWAP's peak enhancement (3.3 for swell), s in cos^2s(theta / 2) (20:
 *  about 17 degrees either side), and the seed of its frequencies, directions and phases. */
const SPECTRUM = { components: 32, gamma: 3.3, spread: 20, seed: 0x5e11 };
/** No component comes in more than this far off straight in (degrees): the open edge takes the incoming
 *  characteristic, which an oblique wave meets by the obliquity factor (solver.ts setSwell). */
const SPECTRUM_OBLIQUE = 70;

function swellOf(spec: WaterSpec, upBearing: number, plain = false): SwellComponent[] {
  const s = spec.swell;
  if (!s) return [];
  // The slab's -z faces `upBearing`; the swell travels toward `from + 180`. Degrees off -z, positive toward -x.
  let dir = (upBearing - (s.from + 180)) % 360;
  if (dir > 180) dir -= 360;
  if (dir <= -180) dir += 360;
  const m0 = (s.height / 4) * (s.height / 4);
  if (plain || s.spectrum === false) return SPREAD.map(([share, ratio, off, phase]) => ({ amp: Math.sqrt(2 * m0 * share), period: s.period * ratio, dirDeg: dir + off, phase }));
  // JONSWAP in frequency, cut into n bins of equal energy with a seeded frequency in each (by the energy, so no two
  // components share a period and the sea never repeats inside a visit); directions drawn the same way from the
  // cos^2s spread, in a seeded order; seeded phases. Every component holds m0 / n, so the energies sum to (Hs / 4)^2,
  // and the groups come and go as they do in a real sea.
  const o = { ...SPECTRUM, ...(typeof s.spectrum === 'object' ? s.spectrum : {}) };
  const n = Math.max(1, Math.round(o.components));
  const { rnd } = seeded(o.seed);
  const wp = (2 * Math.PI) / s.period;
  const quantiles = (f: (x: number) => number, x0: number, x1: number): ((u: number) => number) => {
    const m = 4000;
    const xs = new Float64Array(m + 1);
    const cdf = new Float64Array(m + 1);
    for (let k = 0; k <= m; k++) {
      xs[k] = x0 + ((x1 - x0) * k) / m;
      if (k > 0) cdf[k] = cdf[k - 1] + 0.5 * (f(xs[k - 1]) + f(xs[k])) * (xs[k] - xs[k - 1]);
    }
    return (u) => {
      const want = u * cdf[m];
      let k = 1;
      while (k < m && cdf[k] < want) k++;
      const t = (want - cdf[k - 1]) / Math.max(cdf[k] - cdf[k - 1], 1e-300);
      return xs[k - 1] + t * (xs[k] - xs[k - 1]);
    };
  };
  const omegaAt = quantiles((w) => jonswap(w, wp, 1, o.gamma), 0.6 * wp, 2.5 * wp);
  const spread = spreadOf(o.spread);
  const lim = (SPECTRUM_OBLIQUE * Math.PI) / 180;
  const thetaAt = quantiles(spread, -lim, lim);
  const order = Array.from({ length: n }, (_, k) => k);
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(rnd() * (k + 1));
    [order[k], order[j]] = [order[j], order[k]];
  }
  const amp = Math.sqrt((2 * m0) / n);
  const out: SwellComponent[] = [];
  for (let k = 0; k < n; k++) {
    const w = omegaAt((k + rnd()) / n);
    const theta = thetaAt((order[k] + rnd()) / n);
    out.push({ amp, period: (2 * Math.PI) / w, dirDeg: dir + (theta * 180) / Math.PI, phase: 2 * Math.PI * rnd() });
  }
  return out;
}

/** The wind (m/s) under which still water has no wind sea (windOf). */
const GLASSY = 2;

/** The breaking gate (reference.ts THE GATE): the def's `breaking`, or the lab's ?breaking=e0,e1. */
function gateOf(spec: WaterSpec, query: URLSearchParams): [number, number] {
  const lab = query.get('breaking')?.split(',').map(Number);
  if (lab && lab.length === 2 && lab.every(Number.isFinite) && lab[1] > lab[0]) return [lab[0], lab[1]];
  return spec.breaking ?? [0.25, 0.45];
}

/** The wind sea's wind: `water.wind`, else the look's (whose fetch is open sea where the sea has an open edge and
 *  the slab's longer side on closed water), or the lab's ?wind=speed,from. Null with ?windsea=off. */
function windOf(spec: WaterSpec, query: URLSearchParams, slab: { width: number; depth: number }): { speed: number; from: number; fetch: number } | null {
  if (query.get('windsea') === 'off') return null;
  const lab = query.get('wind')?.split(',').map(Number);
  const w = lab && lab.length >= 2 && lab.every(Number.isFinite) ? { speed: lab[0], from: lab[1] } : (spec.wind ?? spec.look?.wind ?? { speed: 3, from: 0 });
  // Still water (no swell) under GLASSY m/s: no wind sea. Its spectrum keeps Phillips' saturated tail at any wind
  // (alpha >= 0.0081), so its finest tile never holds less than a mean square slope of about 0.003 (rms 0.055),
  // and from a tripod a metre over the water, where a slope of a degree turns the mirrored ray past the far
  // shore, that is no mirror at all (8 October 2026, High places' lake at 0.25 to 1.5 m/s). A lake in so light
  // an air is glassy in reaches with cat's paws between them: the tiling ripples at the look's own slope under
  // their gusts and slicks draw that. ?windsea=on builds it anyway.
  if (!spec.swell && w.speed < GLASSY && query.get('windsea') !== 'on') return null;
  const open = spec.open !== null && spec.swell !== undefined;
  const fetch = (w as { fetch?: number }).fetch ?? (open ? 100000 : Math.max(slab.width, slab.depth));
  return { speed: w.speed, from: w.from, fetch };
}

/** The solver's rectangle, world metres (x0, z0, x1, z1): `water.domain`, kept inside the slab, or the whole slab. */
function domainOf(spec: WaterSpec, slab: { width: number; depth: number }): [number, number, number, number] {
  const W = slab.width / 2;
  const D = slab.depth / 2;
  const d = spec.domain;
  if (!d) return [-W, -D, W, D];
  const x0 = Math.max(-W, Math.min(d[0], d[2]));
  const x1 = Math.min(W, Math.max(d[0], d[2]));
  const z0 = Math.max(-D, Math.min(d[1], d[3]));
  const z1 = Math.min(D, Math.max(d[1], d[3]));
  if (!(x1 - x0 > 1 && z1 - z0 > 1)) throw new Error(`water.domain [${d.join(', ')}] has no area inside the slab`);
  return [x0, z0, x1, z1];
}

/** The sea past the slab (past.ts): `water.past`, on an island with a far sea and its heights, WebGPU (the light's draw
 *  has no texture to spare on WebGL2, and that sea is drawn as it was). */
function pastOf(ctx: IslandContext, spec: WaterSpec): Past | null {
  if (!spec.past || !ctx.heightfield || ctx.backend !== 'webgpu' || !seaIsFar(ctx)) return null;
  return { spec: spec.past, bed: createPastBed(ctx.heightfield, spec.level, spec.past), components: [] };
}

/** The open sides: `water.openEdges`, else `water.open` ('+z', or none for null); the lab's ?edges=+x,-z (or none). */
function edgesOf(spec: WaterSpec, query: URLSearchParams): { px: boolean; mx: boolean; pz: boolean; mz: boolean } {
  const lab = query.get('edges');
  const list: string[] = lab !== null ? (lab === 'none' ? [] : lab.split(',')) : (spec.openEdges ?? (spec.open === null ? [] : ['+z']));
  return { px: list.includes('+x'), mx: list.includes('-x'), pz: list.includes('+z'), mz: list.includes('-z') };
}

/** The lab's ?sponge=width,rate (metres, per second; 0 for none); else the solver's default. */
function spongeOf(query: URLSearchParams): { width: number; rate: number } | undefined {
  const v = query.get('sponge')?.split(',').map(Number);
  if (!v || !v.every(Number.isFinite)) return undefined;
  return { width: v[0] ?? 0, rate: v[1] ?? 1.5 };
}

export interface StillResult {
  backend: string;
  steps: number;
  seconds: number;
  wetCells: number;
  /** Largest |eta - level| over wet cells, metres. Pass: exactly 0. */
  maxOffLevel: number;
  /** Largest face speed, m/s. Pass: exactly 0. */
  maxSpeed: number;
  /** Cells whose bits are not the first state's (with steps = 0: a render target that is not float32, or rows the wrong way up). */
  differing: number;
  nonFinite: number;
  /** The most foam in any cell at the end. Pass: exactly 0 (a still sea makes none). */
  maxFoam: number;
  pass: boolean;
  ms: number;
}
export interface VolumeResult {
  backend: string;
  steps: number;
  seconds: number;
  volume: number;
  /** (V - V0) / V0 at the end, and the largest |V - V0| / V0 at any reading (one every 5 s). Pass: under 1e-5. */
  drift: number;
  worst: number;
  /** Smallest eta - zb at any reading, metres. Pass: >= 0. */
  minDepth: number;
  maxSpeed: number;
  nan: boolean;
  pass: boolean;
  ms: number;
}
export interface WaterStats {
  time: number;
  steps: number;
  forcing: boolean;
  maxSpeed: number;
  /** Mean eta over cells deeper than 1 cm, metres. */
  meanLevel: number;
  /** Cells deeper than 1 cm. */
  wetCells: number;
  minDepth: number;
  maxBreak: number;
  nonFinite: number;
  /** The foam field: the most in any cell, cells holding more than 0.1, and cells whose wetness is over 0.5. */
  maxFoam: number;
  foamCells: number;
  wetGround: number;
  /** The still regime: whether the solver is asleep (no passes), and the times it has gone to sleep since mount. */
  asleep: boolean;
  sleeps: number;
  /** The last read before sleep: the largest offset from the level (m) and face speed (m/s) where the water is
   *  deeper than 5 cm, and the most foam anywhere. */
  quiet: { off: number; speed: number; foam: number; at: number[] } | null;
}
export interface RippleStats {
  /** Whether the layer is stepping, its seconds since its last reset, and the steps taken. */
  awake: boolean;
  time: number;
  steps: number;
  /** The largest |h| over the cells, metres, and where (world x, z). */
  maxH: number;
  at: [number, number];
  /** The sum of h^2 over the cells times a cell's area, m^4: falls as the layer's energy goes. */
  sumH2: number;
  /** The steepest slope (central differences), and the cells steeper than 0.05. */
  maxSlope: number;
  steep: number;
  nonFinite: number;
}
export interface RippleDecayResult {
  backend: string;
  /** Seconds after the stone at which the layer was read, and its largest |h| then, metres. */
  seconds: number[];
  maxH: number[];
  nonFinite: number;
  /** Pass: under 1 mm by 15 s (read just before it would sleep), and finite throughout. */
  pass: boolean;
  ms: number;
}
export interface StressResult {
  backend: string;
  /** Stones dropped and strokes drawn (a stone asked for inside the stone's `every` is not dropped). */
  stones: number;
  strokes: number;
  seconds: number;
  volume: number;
  /** As VolumeResult: at the end, and the worst at any reading (one every ten stones or strokes). Pass: under 1e-5. */
  drift: number;
  worst: number;
  /** Pass: >= 0. */
  minDepth: number;
  maxSpeed: number;
  /** The ripple layer at the readings: its largest |h| at any, and cells not finite (pass: 0). */
  rippleMax: number;
  rippleNonFinite: number;
  nan: boolean;
  pass: boolean;
  ms: number;
}
/** window.__island.water. The invariants and the stress leave the sea as it was at mount (still, time 0). */
export interface WaterChecks {
  invariantStill: (steps?: number) => Promise<StillResult>;
  invariantVolume: (steps?: number) => Promise<VolumeResult>;
  stats: () => Promise<WaterStats>;
  /** Step the sea this many seconds off the frame loop (faster than real time), then ask for a frame. */
  run: (seconds: number) => Promise<number>;
  /** A river as it stands (river.ts RiverStats: in and out, volume, speeds, spill over dry ground, stage against
   *  surface0); null for a sea, or before its surface0 has come. */
  river: (map?: boolean) => Promise<RiverStats | null>;
  /** The column of cells at world x where it crosses the waterline, from `span` cells seaward of the first dry
   *  cell (going up the slab from the near edge) to `span` landward: z, bed, depth, foam and wetness, for
   *  looking at the swash. */
  column: (x: number, span?: number) => Promise<{ z: number[]; bed: number[]; depth: number[]; foam: number[]; wet: number[] }>;
  /** A click's stone at world (x, z), without a pointer. False if none was dropped (dry ground there, a still
   *  tier, pointer.stone off, or inside the stone's `every`). */
  poke: (x: number, z: number) => boolean;
  /** A pointer's pass from (x0, z0) to (x1, z1) in `seconds` of island time, on the frame loop (so it wants the
   *  island running), a piece a frame. Resolves with the pieces drawn. */
  stroke: (x0: number, z0: number, x1: number, z1: number, seconds?: number) => Promise<number>;
  /** A closed tank, the swell off: stones and strokes at random wet places (a fixed sequence), the sea stepped
   *  between them. Pass: finite, no depth under 0, volume drift under 1e-5. */
  stress: (stones?: number, strokes?: number) => Promise<StressResult>;
  /** The ripple layer as it stands (null without one). */
  ripples: () => Promise<RippleStats | null>;
  /** A stone in the deepest water (or at x, z), the swell off, the layer read at `at` seconds after it (default
   *  0.5, 2, 5, 10 and 14.9 s, just before it would sleep). Null without a ripple layer. */
  rippleDecay: (x?: number, z?: number, at?: number[]) => Promise<RippleDecayResult | null>;
  /** The ripple layer's h along the row of cells through z, from x0 to x1, millimetres (null without one). */
  rippleRow: (z: number, x0: number, x1: number) => Promise<number[] | null>;
  /** The swell the open edge is given (what the solver's velocity pass sums there, in doubles), over `seconds` from
   *  the start, every 0.25 s at every fourth wet column: its components, the significant height measured (4 x the
   *  standard deviation), the highest crest over it, and how many times a minute a crest somewhere on the edge
   *  stands over 0.9 Hs (a wave about 1.8 Hs high; counted once in any 2 s). Null with no swell. */
  edgeSea: (seconds?: number) => EdgeSea | null;
  /** The wind sea as built (null without one): its tiles, each tile's shortest wave and slope variance, the
   *  variance left to roughness, its significant height and peak wavelength, passes a full update takes. */
  /** The surf as it stands (for weighing the breaking gate): every `every` columns between world x0 and x1, from the
   *  waterline (the first dry cell going up from the sea edge) out to sea in bands of `band` metres, the share of
   *  wet cells whose foam is over 0.3; and the share of columns with any such cell in the first band. */
  surf: (x0: number, x1: number, every?: number, band?: number, bands?: number) => Promise<{ bands: number[]; continuous: number; columns: number }>;
  /** The fields as they stand, every `stride` cells, rows from -z, as base64 of float32s (for a picture of them):
   *  the foam, and T_h's .w (the breaking memory on a sea, a river's surface offset on a river). */
  fields: (stride?: number) => Promise<{ nx: number; ny: number; foam: string; w: string }>;
  /** Every cell as it stands, base64 of float32s, rows from -z: T_h (eta, env, brk, w), the foam's (foam, wet, ox, oz),
   *  and the bed (for looking at the surf's shapes off the page). */
  cells: () => Promise<{ nx: number; ny: number; dx: number; H: string; V: string; F: string; bed: string }>;
  /** The surf across the shore, sampled every `every` seconds for `seconds` as the sea runs: from the sea edge in at
   *  the column through world x, every `stride` cells, the still depth, the significant height (4 x the standard
   *  deviation of eta), the mean breaking measure, the share of samples with the measure over the foam's first
   *  threshold, the mean foam and the share over 0.3, the mean milky film and the mean dissipation (foam.ts FILM,
   *  DISSIPATION: th (r / h) q^2, a second). */
  transect: (x: number, seconds?: number, every?: number, stride?: number) => Promise<{ z: number[]; depth: number[]; hs: number[]; brk: number[]; breaking: number[]; foam: number[]; white: number[]; film: number[]; loss: number[]; ratio: number[]; rise: number[] }>;
  /** The sea at world points (x, z) as it runs, read every `every` seconds for `seconds`: the still depth there, the
   *  significant height (4 x the standard deviation of eta) and the highest crest over the level (null outside the
   *  domain). For the swell's height through a domain's open edges and in a cape's lee. */
  probe: (points: [number, number][], seconds?: number, every?: number) => Promise<{ x: number; z: number; still: number | null; hs: number | null; crest: number | null }[]>;
  /** Milliseconds a full update of the wind sea's tiles takes on the GPU: `n` updates at distinct times, one wait for
   *  the GPU at the end, minus the same wait after `n` solver steps' worth of nothing (null without a wind sea). */
  windseaCost: (n?: number) => Promise<{ ms: number; passes: number; live: number } | null>;
  windsea: () => { tiles: number[]; shortest: number[]; mss: number[]; residual: number; hs: number; peak: number; passes: number; live: number; whitecaps: WindSea['whitecaps'] } | null;
  /** The wind sea's shelter (shelter.ts) at world points: each tile's height factor and the whitecaps' factor (null
   *  without a wind sea or with ?shelter=off). */
  shelter: (points: [number, number][]) => ([number, number, number, number] | null)[] | null;
  /** The mirror as it stands (null without `water.mirror`). */
  mirror: () => MirrorStats | null;
  mirrorProbe: () => Promise<unknown>;
  /** The warm start (warm.ts) as it went: 'laid' (with the file, the clock it starts at and the ms the fetch, the
   *  decode and the copies took), 'none' (no file for this sea's fingerprint), 'off' (?warm=off), 'waiting' (a
   *  river before its data), or 'failed'. */
  warm: () => WarmStatus;
  /** The bake (pipeline/water_warm.mjs): the four textures as they stand, packed as warm.ts writes them, as base64,
   *  with the fingerprint and the clock. */
  state: () => Promise<{ fp: string; portable: string; island: string; seconds: number; bytes: number; b64: string }>;
}
export interface WarmStatus {
  state: 'laid' | 'none' | 'off' | 'waiting' | 'failed';
  fp: string | null;
  url?: string;
  seconds?: number;
  bytes?: number;
  ms?: { fetch: number; decode: number; lay: number };
  /** where the file was decoded: on a worker, or here when a worker could not be had */
  on?: 'worker' | 'main';
  error?: string;
  /** this sea's portable fingerprint (warm.ts), and whether the bake was found by it rather than by `fp` */
  portable?: string;
  byPortable?: boolean;
}
export interface EdgeSea {
  components: number;
  hs: number;
  maxCrest: number;
  /** maxCrest / hs */
  ratio: number;
  bigPerMinute: number;
  /** the same over 0.75 Hs (a wave about 1.5 Hs high) */
  over75PerMinute: number;
}

export interface Water {
  api: IslandWater;
  /** Called by the engine before a frame's hooks with the island time that has passed. */
  advance: (seconds: number) => void;
  /** Called by the engine with every pick (the manual, PICKS): a pointer passing over the water is a wake where the
   *  def names one; a click does nothing here. */
  pointer: (e: PickEvent) => void;
  /** Called by the engine after the frame's hooks, just before the scene's pass: the mirror's own pass. */
  beforeScene: () => void;
  checks: WaterChecks;
  dispose: () => void;
}

export function mountWater(ctx: IslandContext, spec: WaterSpec): Water {
  // The solver's domain (round three): `water.domain`, a rectangle of the slab in world metres, or the whole slab.
  const dom = domainOf(spec, ctx.slab);
  let [ox, oz] = [dom[0], dom[1]];
  let width = dom[2] - dom[0];
  let depth = dom[3] - dom[1];
  let nx = spec.grid?.[0] ?? 768;
  let ny = spec.grid?.[1] ?? Math.round((nx * depth) / width);
  const dx = width / nx;
  // the sea past the slab (past.ts): the seabed carried on, and the domain run out over it by its cells
  const past = pastOf(ctx, spec);
  const wide = past?.spec.wide ?? null;
  if (wide) {
    nx += wide[0] + wide[1];
    ny += wide[2] + wide[3];
    ox -= wide[0] * dx;
    oz -= wide[2] * dx;
    width = nx * dx;
    depth = ny * dx;
  }
  if (Math.abs(depth / ny - dx) > 1e-6 * dx) throw new Error(`island ${ctx.def.id}: water cells must be square (${nx} x ${ny} over ${width} x ${depth} m)`);
  // The bed at cell centres, as reference.ts resampleBed takes it: bilinear between the heights' samples.
  const bed = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const z = (j + 0.5) * dx + oz;
    for (let i = 0; i < nx; i++) bed[j * nx + i] = ctx.heightAt((i + 0.5) * dx + ox, z);
  }
  if (past && wide) {
    // (past the slab, its bed carried on; and no deeper than `deepest` anywhere: past.ts)
    for (let j = 0; j < ny; j++) {
      const z = (j + 0.5) * dx + oz;
      for (let i = 0; i < nx; i++) {
        const x = (i + 0.5) * dx + ox;
        const k = j * nx + i;
        if (Math.abs(x) > ctx.slab.width / 2 || Math.abs(z) > ctx.slab.depth / 2) bed[k] = past.bed.at(x, z);
        bed[k] = Math.max(bed[k], spec.level - past.spec.deepest);
      }
    }
  }
  const upBearing = ctx.def.heights?.meta.up_bearing_deg ?? ctx.def.extent?.upBearingDeg ?? 0;
  const edges = edgesOf(spec, ctx.query);
  const edge = edges.px || edges.mx || edges.pz || edges.mz ? 'open' : 'wall';
  const swellComponents = swellOf(spec, upBearing, ctx.query.get('spectrum') === 'off');
  if (past && wide && past.spec.gain) for (const c of swellComponents) c.amp *= past.spec.gain;
  if (past) past.components = swellComponents;
  // a river (the manual, WATER, the river): its still surface from `surface0`, its discharge sides
  const isRiver = !!spec.surface0;
  const solver = createSolver(ctx.renderer, ctx.backend, {
    nx,
    ny,
    dx,
    bed,
    level: spec.level,
    dt: WATER_DT,
    seaEdge: edge,
    origin: [ox, oz],
    edges,
    sponge: spongeOf(ctx.query),
    swell: swellComponents,
    swellTile: past ? SWELL_TILE : 0,
    forcing: spec.forcing ?? true,
    gate: gateOf(spec, ctx.query),
    // the breaking memory (reference.ts): the def's `hold` (seconds it fades over), or the lab's ?hold=s (0 off)
    hold: ctx.query.get('hold') !== null && Number.isFinite(Number(ctx.query.get('hold'))) ? Number(ctx.query.get('hold')) : spec.hold,
    // (the def's Manning's n; the lab's ?manning=n over it, for weighing what damps the swell over a long shelf)
    manning: Number(ctx.query.get('manning')) || spec.manning || undefined,
    // (lab: ?riverbore=0, the sea's gate on a river, for comparison)
    river: isRiver ? { inflow: spec.inflow?.edge ?? null, outflow: spec.outflow?.edge ?? null, bore: ctx.query.get('riverbore') !== '0' } : undefined,
  });
  // the river's data, fetched: until it is laid the domain is dry and nothing steps (riverReady)
  let riverReady = !isRiver;
  let riverInfo: RiverInfo | null = null;
  const riverLoaded: Promise<void> = isRiver
    ? loadRiver(spec, solver, bed, [ox, oz], dx)
        .then((info) => {
          riverInfo = info;
          solver.reset();
          riverReady = true;
        })
        .catch((e) => console.error(`island ${ctx.def.id}: water.surface0`, e))
    : Promise.resolve();
  // the ripple layer (ripples.ts): on unless the def says false or the address ?ripples=off
  const rippleSpec = spec.ripples === false || isRiver ? null : typeof spec.ripples === 'object' ? spec.ripples : {};
  const ripples = rippleSpec && ctx.query.get('ripples') !== 'off' ? createRipples(ctx.renderer, ctx.backend, { nx, ny, dx, bed, origin: [ox, oz], level: spec.level, damping: rippleSpec.damping, scale: ctx.query.get('ripcell') === 'fine' ? 1 : undefined, wake: ctx.query.get('wake') === 'line' ? 'line' : undefined }) : null;
  solver.setRoute(ripples ? ROUTE : null);
  // ---- the still regime (the manual, WATER, still water). A sea with no swell coming in (none, or forcing off and
  // faded) and nothing done to it since the last reset is asleep: no solver or foam passes, its textures as they
  // stand (the still state, bit for bit). A hand that reaches the solver (a stone, a wake or a disturbance whose
  // footprint has still water under ROUTE[1] metres: deeper, the solver's share is exactly 0 and the ripple layer
  // takes it all) wakes it. Awake and unforced, QUIET seconds after the last touch it is read back; once the water
  // deeper than QUIET_DEPTH stands within QUIET_OFF of the level with no current and no foam is left, it sleeps:
  // put back to the still state if every wet cell is within a millimetre, else as it stands (else it is read
  // again RECHECK seconds later).
  // The water's clock runs on through sleep: `clock()` is the solver's time plus the time it slept, and is what
  // the surface, the wind sea and the hand's timing read (on a sea that never sleeps, the solver's time).
  const QUIET = 20;
  const RECHECK = 5;
  /** Metres: water shallower than this (films on a bank) is not asked to be still before the sea sleeps. */
  const QUIET_DEPTH = 0.05;
  /** Metres and m/s: the most the water deeper than that may stand off the level, and move, for the sea to sleep.
   *  (8 October 2026, High places' lake: after a stone on its shelf the solver's own damping takes the shelf's
   *  standing waves from 2 cm at 1.5 min to 5.5 mm at 6 min; their speed in 10 to 20 cm of water is that
   *  height times sqrt(g / h), so the speed is not asked to be small, only not a current.) */
  const QUIET_OFF = 3e-3;
  const QUIET_SPEED = 0.2;
  let lastQuiet: { off: number; speed: number; foam: number; at: number[] } | null = null;
  let asleep = false;
  let sleeps = 0;
  let slept = 0;
  let lastTouch = 0;
  let touches = 0;
  let checking = false;
  let nextCheck = 0;
  const clock = (): number => slept + solver.time;
  const timed: typeof solver = Object.create(solver, { time: { get: clock } });
  // (a river runs: it never sleeps)
  const forced = (): boolean => (swellComponents.length > 0 && solver.forcing) || isRiver;
  const wake = (): void => {
    touches++;
    lastTouch = clock();
    nextCheck = 0;
    asleep = false;
  };
  /** Whether a footprint `reach` metres round the segment (x0, z0)-(x1, z1) has still water shallower than the
   *  depth at which the solver's share of the hand is exactly 0 (with no ripple layer, whether it is wet at all). */
  const reachesSolver = (x0: number, z0: number, x1: number, z1: number, reach: number): boolean => {
    if (!ripples) return true;
    const lv = Math.fround(spec.level);
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach) / dx - ox / dx));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(x0, x1) + reach) / dx - ox / dx));
    const j0 = Math.max(0, Math.floor((Math.min(z0, z1) - reach) / dx - oz / dx));
    const j1 = Math.min(ny - 1, Math.floor((Math.max(z0, z1) + reach) / dx - oz / dx));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (lv - bed[j * nx + i] < ROUTE[1] + 0.01) return true;
    return false;
  };
  // ---- the wind sea (windsea.ts): on wherever the island has wind (its own, or the look's), off with ?windsea=off
  const wind = windOf(spec, ctx.query, ctx.slab);
  let windsea: WindSea | null = null;
  if (wind) {
    const toward = ((wind.from + 180 - upBearing) * Math.PI) / 180;
    // (x, z) of the heading is (sin, -cos) of the bearing off the slab's up: as an angle from +x toward +z
    const heading = Math.atan2(-Math.cos(toward), Math.sin(toward));
    const rms = spec.look?.ripple?.slope;
    const size = Number(ctx.query.get('wsn')) || 256;
    windsea = createWindSea(ctx.renderer, solver, width, depth, {
      speed: wind.speed,
      heading,
      fetch: wind.fetch,
      mss: rms !== undefined ? rms * rms : 0.003 + 0.00512 * wind.speed,
      gate: solver.gate,
      size,
      life: foamingOf(spec.look).life[1],
      // (lab: ?shelter=off, the open sea's chop everywhere, as before round three)
      shelter: ctx.query.get('shelter') !== 'off',
      seen: Number(ctx.query.get('whiteseen')) || undefined,
      crest: ctx.query.get('whitecrest') !== 'off',
      nanEnd: ctx.query.get('whitenan') === 'on',
      // (round ten, `auwater`: the slopes' two-channel copy for the surface's lean reads; Australia's ?auwater=)
      slim: spec.look?.lean === true,
    });
    windsea.white.value = solver.forcing ? 1 : 0;
    if (ctx.governor.tier !== 0) windsea.setTier(ctx.governor.tier);
  }
  const ws = windsea;
  const stopWind = ws ? ctx.onFrame(() => ws.update(clock())) : () => {};
  const stopWindTier = ws ? ctx.governor.onChange((tier) => ws.setTier(tier)) : () => {};
  // (lab: ?foaming=surf,deep[,dissipation], the foam's lives in seconds and its dissipation source over the look's,
  // for weighing the surf's white against a photograph)
  const foamLab = ctx.query.get('foaming')?.split(',').map(Number);
  const foamLook =
    foamLab && foamLab.length >= 2 && foamLab.every(Number.isFinite)
      ? { ...spec.look, foaming: { ...spec.look?.foaming, life: [foamLab[0], foamLab[1]] as [number, number], ...(foamLab.length > 2 ? { dissipation: foamLab[2] } : {}) } }
      : spec.look;
  // (lab: ?foamrise=rise[,surfLife], foam.ts FoamLab: RISE and the surf's life without a re-bake)
  const fr = ctx.query.get('foamrise')?.split(',').map(Number);
  const foamLabOpt = fr && fr.length >= 1 && fr.every(Number.isFinite) ? { rise: fr[0], surfLife: fr[1] } : null;
  const foam = createFoam(ctx.renderer, ctx.backend, solver, foamLook, ripples, windsea, foamLabOpt);
  // ?foam=off: the field is never stepped and its sheet is not drawn (for measuring what the foam costs)
  const foaming = ctx.query.get('foam') !== 'off';
  // ---- the mirror (mirror.ts): over the rectangle the still water covers; ?mirror=off leaves the sky alone
  const mirrorOpts = ctx.query.get('mirror') === 'off' ? null : optionsOf(spec.mirror);
  // (lab: ?mirrorsamples=n, ?mirrorscale=s, for weighing what the mirror costs)
  if (mirrorOpts && ctx.query.has('mirrorsamples')) mirrorOpts.samples = Number(ctx.query.get('mirrorsamples'));
  if (mirrorOpts && ctx.query.has('mirrorscale')) mirrorOpts.scale = Number(ctx.query.get('mirrorscale')) || 1;
  let mirror: Mirror | null = null;
  if (mirrorOpts) {
    const lv = Math.fround(spec.level);
    let ix0 = nx;
    let ix1 = -1;
    let jz0 = ny;
    let jz1 = -1;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        if (bed[j * nx + i] >= lv) continue;
        if (i < ix0) ix0 = i;
        if (i > ix1) ix1 = i;
        if (j < jz0) jz0 = j;
        if (j > jz1) jz1 = j;
      }
    }
    if (ix1 >= 0) mirror = createMirror(ctx, spec.level, [ix0 * dx + ox, jz0 * dx + oz, (ix1 + 1) * dx + ox, (jz1 + 1) * dx + oz], mirrorOpts);
  }
  // the hand-over to what stands behind the slab (backdrop.ts): `ctx.water.toBackdrop` and `ctx.water.backdrop`
  const backdrop = makeBackdrop();
  const surface = makeSurface(ctx, timed, foam, foaming, ripples, windsea, mirror ? mirror.colour : null, backdrop, past);
  ctx.world.add(surface.mesh);
  // the bed not drawn where the water hides it (occluder.ts; ?bed=all draws it everywhere): rides on the veil
  const bedOccluder = makeBedOccluder(ctx, solver, surface.mesh, surface.groundAt);
  if (bedOccluder) surface.mesh.add(bedOccluder.mesh);
  const walled = ctx.world.children.length;
  mountWalls(ctx, solver, spec, ripples, windsea, backdrop);
  // the water's own draws are never in its reflection
  mirror?.hide(surface.mesh, ...ctx.world.children.slice(walled));
  // the passes a step and the wind sea's update draw: their pipelines asked for in the reveal's compile, ahead and
  // without drawing (warm-pipelines.ts), not made on the page's thread in the first frame (the sea's step before it,
  // the wind sea's first update in it); once, at the reveal's compile
  let warmed = false;
  ctx.forCompile(() => {
    if (warmed) return;
    warmed = true;
    solver.warm();
    if (foaming) foam.warm();
    windsea?.warm();
  });

  // ---- the warm start (warm.ts): the sea laid in its steady state before the reveal, where a bake exists for this
  // very sea (its fingerprint); ?warm=off starts it still, as before round four
  const warmOff = ctx.query.get('warm') === 'off';
  const manning = Number(ctx.query.get('manning')) || spec.manning || undefined;
  const warmParts = {
    scheme: WARM_SCHEME,
    island: ctx.def.id,
    grid: [nx, ny, dx, ox, oz],
    level: spec.level,
    swell: swellComponents,
    edges,
    gate: solver.gate,
    hold: solver.hold,
    manning: manning ?? null,
    sponge: spongeOf(ctx.query) ?? null,
    forcing: spec.forcing ?? true,
    wind,
    windsea: [ctx.query.get('shelter'), ctx.query.get('whiteseen'), ctx.query.get('whitecrest'), ctx.query.get('wsn')],
    foam: foamingOf(foamLook),
    foaming,
    bore: ctx.query.get('riverbore'),
    ...(past ? { swellTile: SWELL_TILE } : {}),
  };
  /** The still surface a cell's envelope is measured from: a river's own, else the level (as the passes take it). */
  const stillOf = (): ((k: number) => number) => {
    const rest = solver.rest;
    const lv = Math.fround(spec.level);
    return rest ? (k) => rest[k] : () => lv;
  };
  const warmFp = (): string => fingerprintOf({ ...warmParts, river: riverInfo }, [bed, solver.rest]);
  const warmPortable = (): string => fingerprintOf({ ...warmParts, river: riverInfo }, [bed, solver.rest], true);
  let warming = false;
  let warmStatus: WarmStatus = { state: warmOff ? 'off' : isRiver ? 'waiting' : 'none', fp: null };
  const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '');
  type Decoded = { header: WarmHeader; tex: Float32Array[]; bytes: number; fetch: number; decode: number };
  /** The bake fetched and decoded here (where a worker cannot be had or has failed). */
  const decodeHere = async (url: string): Promise<Decoded> => {
    const t0 = performance.now();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    const bytes = await res.arrayBuffer();
    const t1 = performance.now();
    const w = await unpackState(bytes, bed, stillOf());
    return { header: w.header, tex: w.tex, bytes: bytes.byteLength, fetch: t1 - t0, decode: performance.now() - t1 };
  };
  /** The bake fetched and decoded on a worker (warm-worker.ts), the textures transferred back. */
  const decodeAway = (url: string): Promise<Decoded> =>
    new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./warm-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent) => {
        worker.terminate();
        if (e.data?.error) reject(new Error(e.data.error));
        else resolve(e.data as Decoded);
      };
      worker.onerror = (e) => {
        worker.terminate();
        reject(new Error(e.message || 'the warm start worker did not run'));
      };
      worker.postMessage({ url, bed: bed.slice(), rest: solver.rest ? solver.rest.slice() : null, level: spec.level });
    });
  /** Lay the bake's state (again after a check's reset: the file is then in the HTTP cache). */
  const layWarm = async (entry: WarmEntry, fp: string): Promise<void> => {
    warming = true;
    try {
      const url = new URL(`${base}/${entry.url}`, location.href).href;
      let w: Decoded;
      let on: 'worker' | 'main' = 'worker';
      try {
        w = await decodeAway(url);
      } catch (e) {
        if (String((e as Error)?.message ?? e).startsWith('404')) throw e;
        on = 'main';
        w = await decodeHere(url);
      }
      if (w.header.fp !== fp) throw new Error(`the file is for ${w.header.fp}, the sea is ${fp}`);
      const t2 = performance.now();
      solver.restore(w.tex[0], w.tex[1], w.header.time);
      foam.restore(w.tex[2], w.tex[3], w.header.time);
      slept = 0;
      acc = 0;
      const r = (x: number): number => Math.round(x);
      warmStatus = { state: 'laid', fp, url: entry.url, seconds: w.header.time, bytes: w.bytes, ms: { fetch: r(w.fetch), decode: r(w.decode), lay: r(performance.now() - t2) }, on };
    } catch (e) {
      warmStatus = { state: 'failed', fp, url: entry.url, error: String((e as Error)?.message ?? e) };
      console.warn(`island ${ctx.def.id}: the warm start failed, the sea starts still`, e);
    } finally {
      warming = false;
      ctx.requestFrame();
    }
  };
  /** The lay in flight (the fetch and the decode take about 100 ms): a check waits for it (claim, below) rather than
   *  have the warm state laid over it mid-run, as round four's guarded() let happen (invariantVolume straight after
   *  invariantStill drifted 1.3%). */
  let warmPending: Promise<void> | null = null;
  const lay = (entry: WarmEntry, fp: string): Promise<void> => {
    const p: Promise<void> = layWarm(entry, fp).finally(() => {
      if (warmPending === p) warmPending = null;
    });
    warmPending = p;
    return p;
  };
  /** Find this sea's bake and lay it; the reveal waits for it. */
  const warmStart = (): Promise<void> | null => {
    if (warmOff) return null;
    const own = warmFp();
    const portable = warmPortable();
    // the exact fingerprint (Chrome's, as baked), else the portable one: a browser whose Math differs in the last bits
    let fp = own;
    let entry: WarmEntry | undefined = WARM_STATES[own];
    if (!entry) {
      const hit = Object.entries(WARM_STATES).find(([, e]) => e.island === ctx.def.id && e.portable === portable);
      if (hit) [fp, entry] = hit;
    }
    warmStatus = { state: 'none', fp: own, portable };
    if (!entry || entry.island !== ctx.def.id) return null;
    warming = true;
    return lay(entry, fp).then(() => {
      warmStatus = { ...warmStatus, portable, byPortable: fp !== own };
    });
  };
  if (!isRiver) {
    const p = warmStart();
    if (p) ctx.hold(p);
  } else if (!warmOff && Object.values(WARM_STATES).some((e) => e.island === ctx.def.id)) {
    // a river's fingerprint wants its data: the reveal waits for the data and then the bake (an island whose river
    // has no bake waits for nothing more than before)
    warming = true;
    ctx.hold(
      riverLoaded.then(() => {
        warming = false;
        return warmStart() ?? undefined;
      }),
    );
  }

  let acc = 0;
  let busy = false;
  /** A check's hold on the sea: a warm lay in flight lands first (the check then starts from it, or resets it), and
   *  nothing steps or lays the sea again until the check lets go (busy = false). */
  const claim = async (): Promise<void> => {
    while (warmPending) await warmPending;
    if (busy) throw new Error('water: a check is running');
    busy = true;
  };
  /** The still regime's going to sleep (above). */
  const settle = (): void => {
    if (asleep || checking || busy || forced() || beats.length > 0) return;
    if (touches === 0 && (swellComponents.length === 0 || solver.steps === 0)) {
      // never touched since the last reset, and nothing ever came in: the still state as it was made
      asleep = true;
      sleeps++;
      return;
    }
    const now = clock();
    if (now - lastTouch < QUIET || now < nextCheck) return;
    checking = true;
    const seen = touches;
    void Promise.all([solver.readback(), foam.readback()])
      .then(([r, f]) => {
        if (busy || touches !== seen || forced()) return;
        // the water that shows (deeper than QUIET_DEPTH): off the level and moving; and the foam anywhere
        let off = 0;
        let speed = 0;
        let most = 0;
        let at = 0;
        for (let k = 0; k < nx * ny; k++) {
          most = Math.max(most, f[4 * k]);
          if (!(r.H[4 * k] - bed[k] > QUIET_DEPTH)) continue;
          off = Math.max(off, Math.abs(r.H[4 * k] - level32));
          const v = Math.max(Math.abs(r.V[4 * k]), Math.abs(r.V[4 * k + 1]));
          if (v > speed) {
            speed = v;
            at = k;
          }
        }
        const i = at % nx;
        lastQuiet = { off, speed, foam: most, at: [(i + 0.5) * dx + ox, ((at - i) / nx + 0.5) * dx + oz, r.H[4 * at] - bed[at], bed[at]] };
        if (off < QUIET_OFF && speed < QUIET_SPEED && most < 0.01 && Number.isFinite(off + speed)) {
          // all of it within a millimetre: back to the still state bit for bit; else (films left on a bank by a
          // swash, which the scheme holds where they lie) asleep as it stands
          const m = measure(r.H, r.V);
          if (m.maxOffLevel < 1e-3 && m.maxSpeed < 1e-3) {
            slept += solver.time;
            solver.reset();
            foam.reset();
          }
          asleep = true;
          sleeps++;
          ctx.requestFrame();
        } else nextCheck = clock() + RECHECK;
      })
      .finally(() => {
        checking = false;
      });
  };
  // ---- THE FLOOR (governor.ts; engine-r7 part B). While `ctx.governor.floor` is on, the solver steps by twice WATER_DT
  // (1/60 s, the scheme's own step at 768 x 512: reference.ts, TIME STEP), so half its passes make the same sea, the
  // same waves at the same speed. Only where the cells are FLOOR_DX_MIN or more: the ceiling cflCap dx / dt is then
  // 9.6 m/s or more, over the 8.6 m/s the record's swell makes (Australia's 0.94 m cells: 11.3 m/s), and the wave limit
  // under 0.75 to 40 m of depth; a finer grid keeps its step. The ceiling is a cap on every face, so a faster flow is
  // held to it, never unstable (reference.ts, cflCap). Nothing is built for it (the step's uniforms change and go
  // back: solver.ts). ?floorshed= (governor.ts) leaves it out.
  const FLOOR_DX_MIN = 0.8;
  const halfAllowed = floorShedOn(ctx.query, 'water') && dx >= FLOOR_DX_MIN;
  let half = halfAllowed && ctx.governor.floor;
  const stopFloor = halfAllowed ? ctx.governor.onFloor((on) => (half = on)) : () => {};
  const advance = (seconds: number): void => {
    if (busy || !riverReady || warming) return;
    acc += seconds;
    const k = half ? 2 : 1;
    const kdt = k * WATER_DT;
    let n = Math.round(acc / kdt);
    if (n * k > MAX_STEPS) {
      n = Math.floor(MAX_STEPS / k);
      acc = 0;
    } else acc -= n * kdt;
    if (asleep) {
      // (the water's clock runs on; the ripple layer below keeps its own sleep)
      slept += n * kdt;
    } else if (n > 0) {
      splash();
      solver.step(n, k);
      // the foam takes the frame's steps as one
      if (foaming) foam.step(n * kdt);
    }
    settle();
    // the ripples keep the solver's clock (and write what is drawn once a frame, after whatever the hand put in)
    ripples?.advance(n * kdt);
    // whitecaps only while the sea is forced (a still sea makes no foam)
    if (windsea) windsea.white.value = solver.forcing ? 1 : 0;
  };

  // ---- the pointer on the water (the manual, WATER). Nothing at a still tier (which reduced motion holds).
  const level32p = Math.fround(spec.level);
  const part = <T extends object>(v: boolean | T | undefined): T | null => (v === false ? null : v === true || v === undefined ? ({} as T) : v);
  const stoneSpec = spec.pointer === false ? null : part(spec.pointer?.stone);
  // The wake is an island's choice (Jack, 9 October 2026: no hover wake outside Australia): on only where the def names `pointer.wake`. A click no longer drops a stone on any island (Jack, the same day); the stone stays for `checks.poke` and the tests.
  const wakeSpec = spec.pointer === false || !spec.pointer?.wake ? null : part(spec.pointer.wake);
  const stoneRadius = Math.max(stoneSpec?.radius ?? ctx.slab.width / 110, 3 * dx);
  const stoneDepth = stoneSpec?.depth ?? 0.36 * stoneRadius;
  const stoneEvery = stoneSpec?.every ?? 0.12;
  const wakeSigma = Math.max(wakeSpec?.radius ?? ctx.slab.width / 225, 2 * dx);
  const wakeSpeed = wakeSpec?.speed ?? 1.5;
  const wakeFull = wakeSpec?.full ?? ctx.slab.width / 12;
  /** Of a wake's push, the part along the path (the rest of this file's numbers part the water from it). */
  const WAKE_ALONG = 0.5;
  /** What the ripple layer is given of the hand (ripples.ts; this file routes it by still depth). A stone: a dip
   *  RIPPLE_STONE[1] times the solver's stone's depth out to RIPPLE_STONE[0] times its radius (8 October 2026,
   *  by eye from the opening orbit and from close on Australia: the solver's own size left a ring train too
   *  small to find from the orbit by 2 s; a deeper dip at 1.5 times the radius read as a white donut of foam,
   *  not as rings). A wake: its scale RIPPLE_WAKE[0] times the solver's wake's radius and its depth
   *  RIPPLE_WAKE[1] of that at a full pass, which ripples.ts lays as a chain of splashes (?wake=line: as round
   *  two's first trough along the path, for comparing). ?stone=a,b in the lab sets RIPPLE_STONE (8 October 2026,
   *  water's third pass, with the wind sea and the dome's reflection in: [1, 1.5] and [0.7, 2.5] read no better
   *  than [2, 2] at 2 and 5 s, and [0.7, 2.5] throws a white disc of foam by 2 s; the layer's largest slope at
   *  5 s is 0.14 against the wind sea's rms 0.135, so the rings are under the glitter at any of these). */
  const labStone = ctx.query.get('stone')?.split(',').map(Number);
  const RIPPLE_STONE: [number, number] = labStone?.length === 2 && labStone.every((v) => v > 0) ? [labStone[0], labStone[1]] : [2, 2];
  const RIPPLE_WAKE: [number, number] = [1.4, 0.3];
  const isStill = (): boolean => ctx.governor.spec.still;
  /** Whether the still sea covers (x, z). The passes themselves go by the depth there is. */
  const wetAt = (x: number, z: number): boolean => {
    const i = Math.floor(x / dx - ox / dx);
    const j = Math.floor(z / dx - oz / dx);
    return i >= 0 && i < nx && j >= 0 && j < ny && bed[j * nx + i] < (solver.rest ? solver.rest[j * nx + i] - 0.02 : level32p);
  };
  /** A stone's splash is three beats, each a stone pass: the dip, the water thrown back up out of it as it
   *  closes, and a second, smaller dip, at the times the hole's own rebound keeps (in units of radius over
   *  the wave speed there), so the rings leave the place one behind another. [time, share of the depth]. */
  const BEATS: [number, number][] = [
    [0, 1],
    [1.15, -0.6],
    [2.3, 0.4],
  ];
  let lastStone = -Infinity;
  let beats: { at: number; x: number; z: number; radius: number; deep: number }[] = [];
  const dropStone = (x: number, z: number, radius = stoneRadius, deep = stoneDepth): boolean => {
    if (isStill() || !wetAt(x, z)) return false;
    // one stone in `every` seconds of the sea's time (a reset sea starts the count again)
    if (clock() < lastStone) {
      lastStone = -Infinity;
      beats = [];
    }
    if (clock() - lastStone < stoneEvery - 1e-9) return false;
    lastStone = clock();
    const r = Math.max(radius, 3 * dx);
    const i = Math.floor(x / dx - ox / dx);
    const j = Math.floor(z / dx - oz / dx);
    const beat = r / Math.sqrt(GRAVITY * Math.max((solver.rest ? solver.rest[j * nx + i] : level32p) - bed[j * nx + i], 1));
    // (the solver's beats only where its share is not exactly 0: the still regime)
    if (forced() || reachesSolver(x, z, x, z, 3 * r + 2 * dx)) {
      wake();
      for (const [t, share] of BEATS) beats.push({ at: clock() + t * beat, x, z, radius: r, deep: Math.max(0, deep) * share });
    }
    // the ripples take the deep water's share of it as one dip: their own dispersion makes the rings that follow
    ripples?.stone(x, z, RIPPLE_STONE[0] * r, RIPPLE_STONE[1] * Math.max(0, deep));
    splash();
    ctx.requestFrame();
    return true;
  };
  /** The beats that are due, before the sea's next steps. */
  const splash = (): void => {
    if (beats.length === 0) return;
    const now = clock() + 1e-9;
    beats = beats.filter((b) => {
      if (b.at > now) return true;
      solver.stone(b.x, b.z, b.radius, b.deep);
      return false;
    });
  };
  const pushWater = (x0: number, z0: number, x1: number, z1: number, speed: number): void => {
    if (isStill()) return;
    const a = wakeSpeed * Math.min(1, Math.max(0, speed) / wakeFull);
    if (!(a > 0)) return;
    if (forced() || reachesSolver(x0, z0, x1, z1, 4 * wakeSigma + 2 * dx)) {
      wake();
      solver.wake(x0, z0, x1, z1, wakeSigma, WAKE_ALONG * a, a, 2 * wakeSpeed);
    }
    const rs = RIPPLE_WAKE[0] * wakeSigma;
    ripples?.wake(x0, z0, x1, z1, rs, RIPPLE_WAKE[1] * rs * (a / wakeSpeed));
  };
  const canvas = ctx.renderer.domElement as HTMLCanvasElement;
  let plain = false;
  /** A plain pointer over water that answers it; the page's own cursor everywhere else and while pressed. */
  const cursor = (on: boolean): void => {
    if (on === plain) return;
    plain = on;
    canvas.style.cursor = on ? 'default' : '';
  };
  let trail: { x: number; z: number; ms: number } | null = null;
  const pointer = (e: PickEvent): void => {
    if (busy || isStill()) {
      trail = null;
      cursor(false);
      return;
    }
    if (e.type !== 'move') {
      trail = null;
      cursor(false);
      return;
    }
    const w = e.water;
    cursor(w !== null && wakeSpec !== null);
    if (!wakeSpec || !w || !e.velocity) {
      trail = null;
      return;
    }
    // one piece of path a frame, from where the pointer was to where it is; a rest ends the path
    const now = performance.now();
    if (trail && now - trail.ms < 150) pushWater(trail.x, trail.z, w.x, w.z, Math.hypot(e.velocity.x, e.velocity.z));
    trail = { x: w.x, z: w.z, ms: now };
  };

  // ---- checks (doubles on the CPU, from the textures read back; reference.ts measure and volume)
  const level32 = Math.fround(spec.level);
  const hDry = 1e-4;
  const measure = (H: Float32Array, V: Float32Array) => {
    const m = { maxSpeed: 0, minDepth: Infinity, nonFinite: 0, maxOffLevel: 0, wetCells: 0, wetDeep: 0, levelSum: 0, maxBreak: 0, volume: 0, differing: 0 };
    let vol = 0;
    for (let k = 0; k < nx * ny; k++) {
      const c = 4 * k;
      const eta = H[c];
      if (!Number.isFinite(eta + V[c] + V[c + 1] + V[c + 2] + V[c + 3] + H[c + 1] + H[c + 2])) m.nonFinite++;
      const d = eta - bed[k];
      vol += d;
      if (d < m.minDepth) m.minDepth = d;
      if (d > hDry) {
        m.wetCells++;
        const off = Math.abs(eta - level32);
        if (off > m.maxOffLevel) m.maxOffLevel = off;
      }
      if (d > 0.01) {
        m.wetDeep++;
        m.levelSum += eta;
      }
      if (eta !== (bed[k] < level32 ? level32 : bed[k])) m.differing++;
      const s = Math.max(Math.abs(V[c]), Math.abs(V[c + 1]));
      if (s > m.maxSpeed) m.maxSpeed = s;
      if (H[c + 2] > m.maxBreak) m.maxBreak = H[c + 2];
    }
    m.volume = vol * dx * dx;
    return m;
  };
  const read = async () => {
    const r = await solver.readback();
    return measure(r.H, r.V);
  };
  const readFoam = async () => {
    const f = await foam.readback();
    const m = { maxFoam: 0, foamCells: 0, wetGround: 0, nonFinite: 0 };
    for (let k = 0; k < nx * ny; k++) {
      const c = 4 * k;
      if (!Number.isFinite(f[c] + f[c + 1] + f[c + 2] + f[c + 3])) m.nonFinite++;
      if (f[c] > m.maxFoam) m.maxFoam = f[c];
      if (f[c] > 0.1) m.foamCells++;
      if (f[c + 1] > 0.5) m.wetGround++;
    }
    return m;
  };
  /** Steps in runs of at most `chunk`, the GPU's queue drained between them. */
  const run = async (steps: number, chunk = 240): Promise<void> => {
    for (let done = 0; done < steps; ) {
      const n = Math.min(chunk, steps - done);
      // the foam at 60 Hz, as a 60 Hz screen steps it
      for (let k = 0; k < n; k += 2) {
        const m = Math.min(2, n - k);
        splash();
        solver.step(m);
        if (foaming) foam.step(m * WATER_DT);
        ripples?.advance(m * WATER_DT);
        // (the wind sea at the sea's clock, so its crests and whitecaps move as they would on screen)
        windsea?.update(clock());
      }
      done += n;
      await solver.flush();
    }
  };
  /** One check at a time, the frame loop's stepping held off, and the sea put back as it was at mount. */
  const guarded = async <T>(fn: () => Promise<T>): Promise<T> => {
    await claim();
    const forcing = solver.forcing;
    if (windsea) windsea.white.value = 0;
    try {
      return await fn();
    } finally {
      beats = [];
      solver.setSeaEdge(edge);
      solver.setForcing(forcing);
      solver.reset();
      foam.reset();
      ripples?.reset();
      acc = 0;
      // (the still state again: a sea with nothing coming in sleeps on the next frame)
      touches = 0;
      asleep = false;
      busy = false;
      // (and a warm sea its warm state: as it was at mount)
      const fp = warmStatus.state === 'laid' ? warmStatus.fp : null;
      const entry = fp ? WARM_STATES[fp] : undefined;
      if (fp && entry) {
        warming = true;
        void lay(entry, fp);
      }
      ctx.requestFrame();
    }
  };
  const rippleStats = async (): Promise<RippleStats | null> => {
    if (!ripples) return null;
    const r = await ripples.readback();
    // (on the layer's own grid)
    const { nx, ny, dx } = ripples;
    let maxH = 0;
    let at: [number, number] = [0, 0];
    let sum = 0;
    let nonFinite = 0;
    for (let k = 0; k < nx * ny; k++) {
      const v = r.h[k];
      if (!Number.isFinite(v + r.prev[k])) {
        nonFinite++;
        continue;
      }
      sum += v * v;
      if (Math.abs(v) > maxH) {
        maxH = Math.abs(v);
        const i = k % nx;
        at = [(i + 0.5) * dx + ox, ((k - i) / nx + 0.5) * dx + oz];
      }
    }
    let maxSlope = 0;
    let steep = 0;
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        const s = Math.hypot(r.h[k + 1] - r.h[k - 1], r.h[k + nx] - r.h[k - nx]) / (2 * dx);
        if (s > maxSlope) maxSlope = s;
        if (s > 0.05) steep++;
      }
    }
    return { awake: !ripples.asleep, time: ripples.time, steps: ripples.steps, maxH, at, sumH2: sum * dx * dx, maxSlope, steep, nonFinite };
  };
  const checks: WaterChecks = {
    invariantStill: (steps = 72000) =>
      guarded(async () => {
        const t0 = performance.now();
        solver.setForcing(false);
        solver.reset();
        foam.reset();
        ripples?.reset();
        await run(steps);
        const m = await read();
        const f = await readFoam();
        return {
          backend: ctx.backend,
          steps,
          seconds: steps * WATER_DT,
          wetCells: m.wetCells,
          maxOffLevel: m.maxOffLevel,
          maxSpeed: m.maxSpeed,
          differing: m.differing,
          nonFinite: m.nonFinite + f.nonFinite,
          maxFoam: f.maxFoam,
          pass: m.maxOffLevel === 0 && m.maxSpeed === 0 && m.differing === 0 && m.nonFinite === 0 && f.maxFoam === 0 && f.nonFinite === 0,
          ms: Math.round(performance.now() - t0),
        };
      }),
    invariantVolume: (steps = 72000) =>
      guarded(async () => {
        const t0 = performance.now();
        // reference.test.ts, invariant 2: a closed tank, the level tilted 0.4 m from the middle to the right
        // edge, a 3 m hump 6 m wide dropped in the bay
        solver.setForcing(false);
        solver.setSeaEdge('wall');
        solver.reset({ tilt: 0.4 / (width / 2), x: ox + width / 2, z: oz + 0.75 * depth, sigma: 6, amp: 3 });
        foam.reset();
        const first = await read();
        const v0 = first.volume;
        let worst = 0;
        let maxSpeed = 0;
        let minDepth = first.minDepth;
        let nonFinite = first.nonFinite;
        let last = first;
        const every = Math.round(5 / WATER_DT);
        for (let done = 0; done < steps; ) {
          const n = Math.min(every, steps - done);
          await run(n);
          done += n;
          last = await read();
          worst = Math.max(worst, Math.abs(last.volume - v0) / v0);
          maxSpeed = Math.max(maxSpeed, last.maxSpeed);
          minDepth = Math.min(minDepth, last.minDepth);
          nonFinite += last.nonFinite;
        }
        const drift = (last.volume - v0) / v0;
        return {
          backend: ctx.backend,
          steps,
          seconds: steps * WATER_DT,
          volume: v0,
          drift,
          worst,
          minDepth,
          maxSpeed,
          nan: nonFinite > 0 || !Number.isFinite(drift),
          pass: worst < 1e-5 && minDepth >= 0 && nonFinite === 0 && Number.isFinite(drift),
          ms: Math.round(performance.now() - t0),
        };
      }),
    stats: async () => {
      const m = await read();
      const f = await readFoam();
      return {
        time: solver.time,
        steps: solver.steps,
        forcing: solver.forcing,
        maxSpeed: m.maxSpeed,
        meanLevel: m.wetDeep ? m.levelSum / m.wetDeep : NaN,
        wetCells: m.wetDeep,
        minDepth: m.minDepth,
        maxBreak: m.maxBreak,
        nonFinite: m.nonFinite + f.nonFinite,
        maxFoam: f.maxFoam,
        foamCells: f.foamCells,
        wetGround: f.wetGround,
        asleep,
        sleeps,
        quiet: lastQuiet,
      };
    },
    column: async (x, span = 12) => {
      const r = await solver.readback();
      const f = await foam.readback();
      const i = Math.max(0, Math.min(nx - 1, Math.floor(x / dx - ox / dx)));
      let j0 = ny - 1;
      while (j0 > 0 && r.H[4 * (j0 * nx + i)] - bed[j0 * nx + i] > hDry) j0--;
      const out = { z: [] as number[], bed: [] as number[], depth: [] as number[], foam: [] as number[], wet: [] as number[] };
      const r3 = (v: number): number => Math.round(v * 1000) / 1000;
      for (let j = Math.min(ny - 1, j0 + span); j >= Math.max(0, j0 - span); j--) {
        const k = j * nx + i;
        out.z.push(r3((j + 0.5) * dx + oz));
        out.bed.push(r3(bed[k]));
        out.depth.push(r3(r.H[4 * k] - bed[k]));
        out.foam.push(r3(f[4 * k]));
        out.wet.push(r3(f[4 * k + 1]));
      }
      return out;
    },
    probe: async (points, seconds = 30, every = 0.25) => {
      await claim();
      try {
        const cells = points.map(([x, z]) => {
          const i = Math.floor((x - ox) / dx);
          const j = Math.floor((z - oz) / dx);
          return i >= 0 && i < nx && j >= 0 && j < ny ? j * nx + i : -1;
        });
        const s1 = new Float64Array(points.length), s2 = new Float64Array(points.length), top = new Float64Array(points.length).fill(-Infinity);
        const samples = Math.max(1, Math.round(seconds / every));
        for (let q = 0; q < samples; q++) {
          await run(Math.max(1, Math.round(every / WATER_DT)));
          const r = await solver.readback();
          cells.forEach((k, n) => {
            if (k < 0) return;
            const e = r.H[4 * k] - spec.level;
            s1[n] += e;
            s2[n] += e * e;
            top[n] = Math.max(top[n], e);
          });
        }
        return points.map(([x, z], n) => {
          const k = cells[n];
          if (k < 0) return { x, z, still: null, hs: null, crest: null };
          const m = s1[n] / samples;
          const r3 = (v: number): number => Math.round(v * 1000) / 1000;
          return { x, z, still: r3(spec.level - bed[k]), hs: r3(4 * Math.sqrt(Math.max(s2[n] / samples - m * m, 0))), crest: r3(top[n]) };
        });
      } finally {
        busy = false;
      }
    },
    transect: async (x, seconds = 20, every = 0.25, stride = 4) => {
      await claim();
      try {
        const i = Math.max(0, Math.min(nx - 1, Math.floor(x / dx - ox / dx)));
        const js: number[] = [];
        for (let j = ny - 1; j >= 0 && level32p - bed[j * nx + i] > -0.5; j -= stride) js.push(j);
        const n = js.length;
        const s1 = new Float64Array(n), s2 = new Float64Array(n), b1 = new Float64Array(n), bOn = new Float64Array(n);
        const f1 = new Float64Array(n), fOn = new Float64Array(n), m1 = new Float64Array(n), l1 = new Float64Array(n), e1 = new Float64Array(n), pk = new Float64Array(n), cnt = new Float64Array(n);
        const samples = Math.max(1, Math.round(seconds / every));
        for (let q = 0; q < samples; q++) {
          await run(Math.max(1, Math.round(every / WATER_DT)));
          const r = await solver.readback();
          const f = await foam.readback();
          const fm = await foam.readbackFilm();
          js.forEach((j, m) => {
            const k = j * nx + i;
            const e = r.H[4 * k];
            if (e - bed[k] <= hDry) return;
            cnt[m]++;
            s1[m] += e;
            s2[m] += e * e;
            b1[m] += r.H[4 * k + 2];
            if (r.H[4 * k + 2] > 0.12) bOn[m]++;
            f1[m] += f[4 * k];
            if (f[4 * k] > 0.3) fOn[m]++;
            m1[m] += fm[4 * k];
            l1[m] += fm[4 * k + 2];
            e1[m] += r.H[4 * k + 1] / Math.max(level32p - bed[k], 0.05);
            pk[m] = Math.max(pk[m], (r.H[4 * k + 2] * Math.sqrt(GRAVITY * Math.max(e - bed[k], 0.05))) / dx);
          });
        }
        const r3 = (v: number): number => Math.round(v * 1000) / 1000;
        const per = (a: Float64Array, m: number): number => (cnt[m] > 0 ? a[m] / cnt[m] : 0);
        return {
          z: js.map((j) => r3((j + 0.5) * dx + oz)),
          depth: js.map((j) => r3(level32p - bed[j * nx + i])),
          hs: js.map((_, m) => r3(4 * Math.sqrt(Math.max(0, per(s2, m) - per(s1, m) ** 2)))),
          brk: js.map((_, m) => r3(per(b1, m))),
          breaking: js.map((_, m) => r3(per(bOn, m))),
          foam: js.map((_, m) => r3(per(f1, m))),
          white: js.map((_, m) => r3(per(fOn, m))),
          film: js.map((_, m) => r3(per(m1, m))),
          loss: js.map((_, m) => r3(per(l1, m))),
          ratio: js.map((_, m) => r3(per(e1, m))),
          rise: js.map((_, m) => r3(pk[m])),
        };
      } finally {
        busy = false;
        ctx.requestFrame();
      }
    },
    poke: (x, z) => stoneSpec !== null && dropStone(x, z),
    stroke: (x0, z0, x1, z1, seconds = 1) =>
      new Promise<number>((res) => {
        const speed = Math.hypot(x1 - x0, z1 - z0) / Math.max(seconds, 1e-3);
        let t0: number | null = null;
        let px = x0;
        let pz = z0;
        let pieces = 0;
        const stop = ctx.onFrame((_dt, t) => {
          if (t0 === null) t0 = t;
          const f = Math.min(1, (t - t0) / Math.max(seconds, 1e-3));
          const x = x0 + (x1 - x0) * f;
          const z = z0 + (z1 - z0) * f;
          if (f > 0 && wakeSpec && wetAt(x, z) && wetAt(px, pz)) {
            pushWater(px, pz, x, z, speed);
            pieces++;
          }
          px = x;
          pz = z;
          if (f >= 1) {
            stop();
            res(pieces);
          }
        });
        ctx.requestFrame();
      }),
    stress: (stones = 200, strokes = 50) =>
      guarded(async () => {
        const t0 = performance.now();
        solver.setForcing(false);
        solver.setSeaEdge('wall');
        solver.reset();
        foam.reset();
        ripples?.reset();
        lastStone = -Infinity;
        const first = await read();
        const v0 = first.volume;
        // a fixed sequence (mulberry32)
        let seed = 0x2f6e2b1;
        const rnd = (): number => {
          seed = (seed + 0x6d2b79f5) | 0;
          let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
          r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
          return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
        const wetPlace = (): [number, number] => {
          for (let tries = 0; tries < 10000; tries++) {
            const i = Math.floor(rnd() * nx);
            const j = Math.floor(rnd() * ny);
            if (bed[j * nx + i] < level32p - 0.05) return [(i + 0.5) * dx + ox, (j + 0.5) * dx + oz];
          }
          throw new Error('water: no wet place found');
        };
        let worst = 0;
        let maxSpeed = 0;
        let minDepth = first.minDepth;
        let nonFinite = first.nonFinite;
        let last = first;
        let rippleMax = 0;
        let rippleNonFinite = 0;
        const tally = async (): Promise<void> => {
          last = await read();
          worst = Math.max(worst, Math.abs(last.volume - v0) / v0);
          maxSpeed = Math.max(maxSpeed, last.maxSpeed);
          minDepth = Math.min(minDepth, last.minDepth);
          nonFinite += last.nonFinite;
          const r = await rippleStats();
          if (r) {
            rippleMax = Math.max(rippleMax, r.maxH);
            rippleNonFinite += r.nonFinite;
          }
        };
        const total = stones + strokes;
        let dropped = 0;
        let drawn = 0;
        for (let k = 0; k < total; k++) {
          // the strokes spread evenly among the stones
          if (Math.floor(((k + 1) * strokes) / total) > Math.floor((k * strokes) / total)) {
            const [ax, az] = wetPlace();
            const [bx, bz] = wetPlace();
            const seconds = 0.3 + 0.5 * rnd();
            const n = Math.max(2, Math.round(seconds * 60));
            for (let f = 1; f <= n; f++) {
              splash();
              pushWater(ax + ((bx - ax) * (f - 1)) / n, az + ((bz - az) * (f - 1)) / n, ax + ((bx - ax) * f) / n, az + ((bz - az) * f) / n, Math.hypot(bx - ax, bz - az) / seconds);
              solver.step(2);
              if (foaming) foam.step(2 * WATER_DT);
              ripples?.advance(2 * WATER_DT);
            }
            await solver.flush();
            drawn++;
          } else {
            const [x, z] = wetPlace();
            if (dropStone(x, z)) dropped++;
            // 0.15 to 0.4 s to the next
            await run(18 + Math.floor(rnd() * 30));
          }
          if (k % 10 === 9) await tally();
        }
        await run(600);
        await tally();
        const drift = (last.volume - v0) / v0;
        return {
          backend: ctx.backend,
          stones: dropped,
          strokes: drawn,
          seconds: solver.time,
          volume: v0,
          drift,
          worst,
          minDepth,
          maxSpeed,
          rippleMax,
          rippleNonFinite,
          nan: nonFinite > 0 || rippleNonFinite > 0 || !Number.isFinite(drift),
          pass: worst < 1e-5 && minDepth >= 0 && nonFinite === 0 && rippleNonFinite === 0 && Number.isFinite(drift),
          ms: Math.round(performance.now() - t0),
        };
      }),
    ripples: rippleStats,
    rippleRow: async (z: number, x0: number, x1: number) => {
      if (!ripples) return null;
      const r = await ripples.readback();
      const { nx, dx } = ripples;
      const j = Math.floor((z - oz) / dx);
      const out: number[] = [];
      for (let i = Math.floor((x0 - ox) / dx); i <= Math.floor((x1 - ox) / dx); i++) out.push(Math.round(r.h[j * nx + i] * 1000));
      return out;
    },
    rippleDecay: async (x, z, at = [0.5, 2, 5, 10, SLEEP - 0.1]) => {
      if (!ripples) return null;
      return guarded(async () => {
        const t0 = performance.now();
        solver.setForcing(false);
        solver.setSeaEdge('wall');
        solver.reset();
        foam.reset();
        ripples.reset();
        lastStone = -Infinity;
        // the deepest still water, unless told where
        let px = x;
        let pz = z;
        if (px === undefined || pz === undefined) {
          let low = Infinity;
          for (let k = 0; k < nx * ny; k++) {
            const i = k % nx;
            const j = (k - i) / nx;
            if (i < 40 || j < 40 || i >= nx - 40 || j >= ny - 40) continue;
            if (bed[k] < low) {
              low = bed[k];
              px = (i + 0.5) * dx + ox;
              pz = (j + 0.5) * dx + oz;
            }
          }
        }
        if (!dropStone(px as number, pz as number)) throw new Error('water: no stone was dropped there');
        const seconds: number[] = [];
        const maxH: number[] = [];
        let nonFinite = 0;
        let done = 0;
        for (const s of at) {
          const want = Math.round(s / WATER_DT);
          if (want > done) await run(want - done);
          done = Math.max(done, want);
          const r = await rippleStats();
          seconds.push(s);
          maxH.push(r ? r.maxH : NaN);
          nonFinite += r ? r.nonFinite : 0;
        }
        const lastH = maxH[maxH.length - 1];
        return {
          backend: ctx.backend,
          seconds,
          maxH,
          nonFinite,
          pass: nonFinite === 0 && lastH < 1e-3 && seconds[seconds.length - 1] <= SLEEP,
          ms: Math.round(performance.now() - t0),
        };
      });
    },
    edgeSea: (seconds = 300) => {
      const comps = swellComponents;
      if (!comps.length) return null;
      // as solver.ts setSwell, with the ramp done
      let sum = 0;
      let wet = 0;
      const lvl = Math.fround(spec.level);
      for (let i = 0; i < nx; i++) {
        const d = lvl - bed[(ny - 1) * nx + i];
        if (d > 0) {
          sum += d;
          wet++;
        }
      }
      const c = Math.sqrt(GRAVITY * (wet ? sum / wet : 1));
      const cols: number[] = [];
      for (let i = 0; i < nx; i += 4) if (lvl - bed[(ny - 1) * nx + i] > 0) cols.push((i + 0.5) * dx + ox);
      const parts = comps.map((w) => {
        const omega = (2 * Math.PI) / w.period;
        const d = (w.dirDeg * Math.PI) / 180;
        return { a: 0.5 * (1 + Math.cos(d)) * w.amp, kx: (-omega / c) * Math.sin(d), omega, phase: w.phase };
      });
      let s1 = 0;
      let s2 = 0;
      let count = 0;
      let top = -Infinity;
      const tops: number[] = [];
      for (let t = 0; t <= seconds; t += 0.25) {
        let most = -Infinity;
        for (const x of cols) {
          let z = 0;
          for (const p of parts) z += p.a * Math.cos(p.kx * x + p.phase - p.omega * t);
          s1 += z;
          s2 += z * z;
          count++;
          if (z > most) most = z;
        }
        tops.push(most);
        if (most > top) top = most;
      }
      const mean = s1 / count;
      const hs = 4 * Math.sqrt(Math.max(0, s2 / count - mean * mean));
      const perMinute = (over: number): number => {
        let n = 0;
        let last = -Infinity;
        tops.forEach((m, k) => {
          if (m > over * hs && k * 0.25 - last >= 2) {
            n++;
            last = k * 0.25;
          }
        });
        return (n * 60) / seconds;
      };
      return { components: comps.length, hs, maxCrest: top, ratio: top / hs, bigPerMinute: perMinute(0.9), over75PerMinute: perMinute(0.75) };
    },
    surf: async (x0, x1, every = 8, band = 50, bands = 6) => {
      const r = await solver.readback();
      const f = await foam.readback();
      const cover = new Array(bands).fill(0);
      const count = new Array(bands).fill(0);
      let any = 0;
      let columns = 0;
      const i0 = Math.max(0, Math.floor(x0 / dx - ox / dx));
      const i1 = Math.min(nx - 1, Math.floor(x1 / dx - ox / dx));
      for (let i = i0; i <= i1; i += every) {
        let j0 = 0;
        while (j0 < ny && r.H[4 * (j0 * nx + i)] - bed[j0 * nx + i] <= 1e-3) j0++;
        if (j0 >= ny) continue;
        columns++;
        let near = false;
        for (let j = j0; j < ny; j++) {
          const b = Math.floor(((j - j0) * dx) / band);
          if (b >= bands) break;
          const k = j * nx + i;
          if (r.H[4 * k] - bed[k] <= 1e-3) continue;
          count[b]++;
          if (f[4 * k] > 0.3) {
            cover[b]++;
            if (b === 0) near = true;
          }
        }
        if (near) any++;
      }
      return { bands: cover.map((c, b) => Math.round((1000 * c) / Math.max(count[b], 1)) / 1000), continuous: Math.round((1000 * any) / Math.max(columns, 1)) / 1000, columns };
    },
    fields: async (stride = 2) => {
      const r = await solver.readback();
      const fo = await foam.readback();
      const mx = Math.ceil(nx / stride);
      const my = Math.ceil(ny / stride);
      const a = new Float32Array(mx * my);
      const b = new Float32Array(mx * my);
      for (let j = 0; j < my; j++) {
        for (let i = 0; i < mx; i++) {
          const k = j * stride * nx + i * stride;
          a[j * mx + i] = fo[4 * k];
          b[j * mx + i] = r.H[4 * k + 3];
        }
      }
      const b64 = (x: Float32Array): string => {
        const u = new Uint8Array(x.buffer);
        let t = '';
        for (let k = 0; k < u.length; k += 0x8000) t += String.fromCharCode(...u.subarray(k, k + 0x8000));
        return btoa(t);
      };
      return { nx: mx, ny: my, foam: b64(a), w: b64(b) };
    },
    cells: async () => {
      const r = await solver.readback();
      const fo = await foam.readback();
      const b64 = (x: Float32Array): string => {
        const u = new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
        let t = '';
        for (let k = 0; k < u.length; k += 0x8000) t += String.fromCharCode(...u.subarray(k, k + 0x8000));
        return btoa(t);
      };
      return { nx, ny, dx, H: b64(r.H), V: b64(r.V), F: b64(fo), bed: b64(Float32Array.from(bed)) };
    },
    windseaCost: async (n = 600) => {
      if (!windsea) return null;
      await solver.flush();
      const t0 = performance.now();
      for (let k = 1; k <= n; k++) windsea.update(10000 + k * 0.02);
      await solver.flush();
      const ms = (performance.now() - t0) / n;
      windsea.update(clock());
      return { ms: Math.round(ms * 1000) / 1000, passes: windsea.passes, live: windsea.live };
    },
    windsea: () => (windsea ? { tiles: windsea.tiles, shortest: windsea.shortest, mss: windsea.mss, residual: windsea.residual, hs: windsea.hs, peak: windsea.peak, passes: windsea.passes, live: windsea.live, whitecaps: windsea.whitecaps } : null),
    shelter: (points) => {
      const at = windsea?.shelterAt;
      return at ? points.map(([x, z]) => at(x, z).map((v) => Math.round(v * 1000) / 1000) as [number, number, number, number]) : null;
    },
    mirror: () => mirror?.stats() ?? null,
    mirrorProbe: () => mirror?.probe() ?? Promise.resolve(null),
    warm: () => ({ ...warmStatus }),
    state: async () => {
      const r = await solver.readback();
      const f = await foam.readback();
      const m = await foam.readbackFilm();
      const fp = warmFp();
      const bytes = await packState(ctx.def.id, fp, nx, ny, solver.time, bed, stillOf(), isRiver, [r.H, r.V, f, m]);
      let t = '';
      for (let k = 0; k < bytes.length; k += 0x8000) t += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
      return { fp, portable: warmPortable(), island: ctx.def.id, seconds: solver.time, bytes: bytes.length, b64: btoa(t) };
    },
    run: async (seconds) => {
      await claim();
      try {
        await run(Math.round(seconds / WATER_DT));
      } finally {
        busy = false;
        ctx.requestFrame();
      }
      return solver.time;
    },
    river: async (map) => {
      if (!riverInfo || !solver.rest) return null;
      return riverStats(solver, riverInfo, await solver.readback(), map, await foam.readback());
    },
  };

  const api: IslandWater = {
    surface: solver.H,
    velocity: solver.V,
    bed: solver.B,
    foam: foam.T,
    foamAt: foam.at,
    shoreAt: surface.shoreAt,
    shoreEdgeAt: surface.shoreEdgeAt,
    grid: [nx, ny],
    cell: dx,
    origin: [ox, oz],
    level: spec.level,
    get time() {
      return clock();
    },
    setForcing: (on) => {
      solver.setForcing(on);
      wake();
    },
    disturb: (x, z, radius, amplitude) => {
      if (forced() || reachesSolver(x, z, x, z, 4 * radius + 2 * dx)) {
        wake();
        solver.disturb(x, z, radius, amplitude);
      }
      ripples?.hump(x, z, Math.max(radius, 1e-3), amplitude);
      ctx.requestFrame();
    },
    stone: dropStone,
    push: pushWater,
    toBackdrop: backdrop.amount,
    openFade: backdrop.open,
    farAir: backdrop.air,
    far: seaIsFar(ctx),
    farMask: seaIsFar(ctx) ? (xz: TslNode) => seaCutMask(ctx, solver, xz) : null,
    get backdrop() {
      return backdrop.node;
    },
    set backdrop(node) {
      backdrop.node = node;
    },
    get mirrorSky() {
      return backdrop.mirror;
    },
    set mirrorSky(node) {
      backdrop.mirror = node;
    },
    readback: async () => {
      const r = await solver.readback();
      return { nx, ny, cell: dx, time: solver.time, bed, surface: r.H, velocity: r.V };
    },
  };

  return {
    api,
    advance,
    pointer,
    beforeScene: () => {
      mirror?.render();
      surface.beforeScene();
    },
    checks,
    dispose: () => {
      cursor(false);
      mirror?.dispose();
      solver.dispose();
      foam.dispose();
      ripples?.dispose();
      surface.dispose();
      bedOccluder?.dispose();
      stopWind();
      stopWindTier();
      stopFloor();
      windsea?.dispose();
    },
  };
}
