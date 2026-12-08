// The wind sea (round two, item 3): the short waves the island's wind raises, over the whole sea, beside the
// solver (which keeps the record's swell, the surf, the run-up and the foam). A spectrum, three tiles of it, an
// inverse Fourier transform of each on the GPU every other step, read by the surface at every pixel (slopes) and
// at the sheet's vertices (height), faded out where the solver's waves break and over very shallow water.
//
// The spectrum. JONSWAP (Hasselmann and others 1973) for the wind's speed U and fetch F: the peak at
// omega_p = 22 (g / U) (g F / U^2)^-0.33 (never under the fully developed sea's 0.855 g / U, Pierson and Moskowitz),
// alpha = 0.076 (g F / U^2)^-0.22 (never under 0.0081), gamma 3.3; spread round the wind's heading as
// cos^2s(theta / 2) (Longuet-Higgins 1963) with s = 6; deep water, omega^2 = g k (1 + (k / 370)^2). At Australia's
// 2.96 m/s the peak is 7.5 m long and the sea's significant height 0.19 m: short chop, not swell.
//
// The tiles (cascades). Three tiles, each N x N texels (256 at tier 0), the largest about 3.5 peak wavelengths
// (never under 40 m nor over 400), each next one a fifth of the last; tile c holds only the wavelengths from 16 of
// its texels up to the shortest the tile before it holds, so no wave is counted twice. What is shorter than the
// finest tile's 16 texels, and what a tile cannot show at a pixel's footprint (below), is the surface's roughness:
// the slope variance it would have had (summed here from the same spectrum, and the rest of Cox and Munk's
// 0.003 + 0.00512 U, or the look's own ripple slope) widens the glint and the mirror's blur instead.
//
// The transform. Per tile and update, five fragment passes over N x N float32 targets, no compute: the spectrum at
// time t (h~(k, t) = h0(k) e^{i w t} + conj(h0(-k)) e^{-i w t}, Tessendorf 2001) packed as two complex fields, then
// two Stockham stages along the rows and two along the columns, radix 16 (16 x 16 = 256; 16 x 8 = 128), each texel
// one output of its stage (16 loads, 15 rotations). Two real fields ride one complex transform:
//   Z1 = h~ + i (i kx h~)        ->  h + i dh/dx
//   Z2 = i kz h~ + i (|k| h~)    ->  dh/dz + i q
// q is the divergence a choppy wave's horizontal displacement would have (the Jacobian's 1 - q, Tessendorf; round
// two's whitecaps' measure, unread since round three's events: WHITECAPS below). The shelter (shelter.ts) scales each
// tile by the share of the open sea's chop a place holds where land lies upwind within the fetch. The last column stage writes a half-float RGBA target (h, dh/dx, dh/dz, q) that repeats and
// is filtered by the sampler. The frequencies are rounded to multiples of 2 pi / 300 s, so the sea repeats every
// five minutes exactly and the time the GPU sees stays small (every visit the same sea: the phases are seeded).
// Measured cost: the head of index.ts (the manual) and the core log.
//
// At a pixel. Each tile is read twice, carried by the water's own flow (two phases a FLOW_PERIOD apart,
// cross-faded with their variance kept), and kept while the pixel's footprint is under a quarter of the tile's
// shortest wave, fading out by half of it (there is no mip chain to filter it); what fades goes to roughness.
// The wind sea fades out over still water under 0.3 to 2 m and where the solver's gate is open (its waves are
// breaking: env / h0 past e1), and under foam, so the sea is already moving when the surf takes it.
// At a vertex. The first tile's height (its waves are 2.5 m and longer at 3 m/s), carried as at a pixel, faded the
// same way (without the foam), on the sheet's fine blocks and on the cut walls' top: both from `lift`.
//
// Credits. J. Tessendorf, "Simulating Ocean Water" (SIGGRAPH course notes, 2001): the spectrum's time
// evolution and the choppy displacement's Jacobian. K. Hasselmann and others (1973), JONSWAP. M. S.
// Longuet-Higgins and others (1963): the cos^2s spread. Stockham's autosort FFT as in N. K. Govindaraju and
// others, "High Performance Discrete Fourier Transforms on Graphics Processors" (SC 2008). Written from those;
// no code taken.
import { DataTexture, FloatType, HalfFloatType, LinearFilter, NearestFilter, NoBlending, NodeMaterial, QuadMesh, RGBAFormat, RGFormat, RenderTarget, RepeatWrapping, Vector3, type WebGPURenderer } from 'three/webgpu';
import { Fn, If, abs, clamp, cos, dot, exp, float, floor, fract, int, ivec2, log2, max, min, mix, screenCoordinate, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { TslNode } from '../types';
import { warmDraw } from '../warm-pipelines';
import { createShelter } from './shelter';
import { GRAVITY, type Solver } from './solver';

/** Seconds one phase of the flow carries the wind sea before it hands over to the other (surface.ts's ripples'). */
export const FLOW_PERIOD = 2.6;
/** The sea repeats after this many seconds: every frequency is a whole number of turns in it. */
const REPEAT = 300;
/** A tile's shortest wave, in its texels. */
const CUT = 16;
/** Each tile is this much smaller than the one before. */
const RATIO = 5;
/** The spread round the wind, s in cos^2s(theta / 2). */
const SPREAD = 6;
/** Capillary wavenumber, rad/m (omega^2 = g k (1 + (k / KM)^2)). */
const KM = 370;
/** The wind sea fades in over still water between these depths, metres. */
const SHALLOW: [number, number] = [0.3, 2];
/** WHITECAPS (the head of this file): the wind speeds between which whitecaps come in, m/s (Beaufort 3, "scattered
 *  white horses", is 3.4 to 5.4 m/s; Monahan's law gives 0.016% at 3 m/s, which is none on any island). */
const WHITE_WIND: [number, number] = [3, 4];
/** A breaking crest runs on at this share of the peak's phase speed (whitecaps break on waves near the peak, whose
 *  crests at breaking run at about 0.8 of the linear speed: Phillips' c, Melville and Matusov 2002), for this share of
 *  the peak's period (the active phase, stage A: about half a period to a period), over this share of the peak's
 *  wavelength across (the breaking crest's length). */
const WHITE_RUN = 0.9;
const WHITE_DURATION = 0.7;
const WHITE_WIDTH = 0.2;
/** The foam the crest leaves on a cell as it passes, at the lane's middle (foam.ts, surface.ts FOAM: a sheet from
 *  about 0.8, lace under it, threads under 0.3). At 2 (round three's first) the whole lane stood clamped at the
 *  field's 1.3 and drew as flat white cut-outs about 4 by 5 m with sharp edges at 1:1; at 1.1 only the fresh middle
 *  is a sheet, briefly, and the rest is net and threads. */
const WHITE_DEPOSIT = 2.4;
/** The lane's profile across: a Gaussian whose sigma is this share of its half-width. */
const WHITE_SOFT = 0.6;
/** Events a slot can hold in one turn (each with its own place, time and chance). */
const WHITE_EVENTS = 2;
/** The break's waxing and waning along the run: one beat in this share of the active phase. */
const WHITE_PULSE = 0.3;
/** whiteFar's whitecaps against the field's: how much is laid, how much softer across, and how far the waxing and
 *  waning shows (the field's own spread as it carries them, fitted by eye and by count at the domain's edge). */
const FAR_WHITE: [number, number, number] = [0.48, 1.5, 0.1];
/** Calibration: the share of a lane's nominal area-time (its run by its width, for the time its foam stays over 0.3)
 *  that shows from above as white foam (near-neutral, 45 levels over the water's median): the crest the head must
 *  be on, the lane's soft sides and its pulse, the lace's holes, thin foam's grey. Fitted so that exposed water at
 *  Formentor's 8.45 m/s, straight down from 150 m (twelve frames, four places, 4 s apart), shows Monahan's 0.56%:
 *  0.537% at 0.0063 and 0.603% at 0.006 (8 October 2026, core3-water3; 0.021 for round three's first, hard-edged lanes).
 *  That fit was made while an ended event wiped its slot's foam (the NaN at the end of a run, WHITECAPS): foam lived
 *  about a second, not the deep water's life. Refitted on 13 October 2026 (r8-foam) to the same white as that fit
 *  showed: exposed water straight down from 150 m, four places, six frames 4 s apart, red 45 levels over the median:
 *  3.45% with the wipe at 0.0062; without it 16.7% at 0.0062, 4.01% at 0.026, 3.60% at 0.030, so 0.031. */
const WHITE_SEEN = 0.031;
/** The fit as it was with the wipe (?whitenan=on, to compare). */
const WHITE_SEEN_WIPED = 0.0062;
/** The surface's drift with the wind, as a share of its speed (Wu 1983: about 3%). */
const DRIFT = 0.03;

/** JONSWAP's shape at omega (rad/s) for a peak at wp, alpha g^2 omega^-5 times the peak enhancement. */
export function jonswap(w: number, wp: number, alpha: number, gamma: number): number {
  if (w <= 0) return 0;
  const sigma = w <= wp ? 0.07 : 0.09;
  const r = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
  return alpha * GRAVITY * GRAVITY * w ** -5 * Math.exp(-1.25 * (wp / w) ** 4) * gamma ** r;
}

/** cos^2s(theta / 2), normalised to integrate to 1 over a turn, as a function of theta (radians). */
export function spreadOf(s: number): (theta: number) => number {
  let sum = 0;
  const n = 720;
  for (let k = 0; k < n; k++) sum += Math.cos(((k + 0.5) / n - 0.5) * Math.PI) ** (2 * s);
  const c = 1 / ((sum / n) * 2 * Math.PI);
  return (theta) => c * Math.abs(Math.cos(theta / 2)) ** (2 * s);
}

/** A fixed sequence (mulberry32) and Gaussian deviates from it (Box-Muller). */
export function seeded(seed: number): { rnd: () => number; gauss: () => number } {
  let a = seed | 0;
  const rnd = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = (): number => Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-12))) * Math.cos(2 * Math.PI * rnd());
  return { rnd, gauss };
}

export interface WindSeaOptions {
  /** m/s, and the direction the sea runs toward in the slab's (x, z), radians from +x toward +z. */
  speed: number;
  heading: number;
  /** metres */
  fetch: number;
  /** the slope variance the whole wind sea holds, resolved and not (the look's, or Cox and Munk's) */
  mss: number;
  /** texels a tile side: 256, 128 or 64 */
  size?: number;
  seed?: number;
  /** the solver's gate (e0, e1), for the fade */
  gate: [number, number];
  /** seconds foam lasts over deep water (the look's foaming.life[1]), for the whitecaps' rate */
  life?: number;
  /** ?shelter=off: the open sea's chop everywhere, as before round three */
  shelter?: boolean;
  /** lab: ?whiteseen=s in place of WHITE_SEEN (the whitecaps' calibration) */
  seen?: number;
  /** lab: ?whitecrest=off lays the whitecaps' foam whatever the crest under it */
  crest?: boolean;
  /** lab: ?whitenan=on keeps the old end of a run (WHITECAPS: the NaN that wiped a slot's foam), to compare */
  nanEnd?: boolean;
  /** (round ten, `auwater`) the slopes the surface reads at a pixel also kept as a copy of their own, two half floats
   *  a texel (the same values), which the lean reads take: half the bytes, so fewer of the cache's lines a pixel's
   *  reads touch where a tile is read from a wide footprint. Off by default. */
  slim?: boolean;
}

export interface WindSea {
  readonly tiles: number[];
  /** each tile's shortest wave, metres, and the slope variance it holds */
  readonly shortest: number[];
  readonly mss: number[];
  /** the slope variance no tile holds (shorter than the finest tile's shortest) */
  readonly residual: number;
  /** the sea's significant height (all tiles), metres, and its peak wavelength */
  readonly hs: number;
  readonly peak: number;
  /** passes a full update takes, and tiles updated now (tiers shed them) */
  readonly passes: number;
  readonly live: number;
  /** The fade: 1 over open water, 0 where the solver's waves break or the water is too shallow. */
  fade: (still: TslNode, env: TslNode) => TslNode;
  /** For a fragment stage: (dh/dx, dh/dz) of the tiles at a world (x, z), carried by `flow` (m/s), each kept by the
   *  footprint `foot` (metres); and the slope variance the tiles not kept would have added. `lean` (round ten,
   *  `auwater`): a tile the footprint keeps none of is not read at all (the same sum: its share was 0); a node (lab,
   *  surface.ts AB) does so while it is 1 and reads every tile while it is 0. `sheltered`: the shelter's four
   *  factors to take in place of the shelter's own there (surface.ts FAR: past the slab, where it has none). */
  pixel: (xz: TslNode, flow: TslNode, foot: TslNode, lean?: boolean | TslNode, sheltered?: TslNode, soft?: TslNode) => { slope: TslNode; lost: TslNode };
  /** The shelter's four factors at a world (x, z) node (1 everywhere without a shelter; held at the domain's edge past it). */
  shelterNode: (xz: TslNode) => TslNode;
  /** For a vertex stage: the first tile's height at the solver's cell (i, j) (int nodes), carried by the cell's
   *  flow, times the fade there and `weight`. The sheet and the cut walls both take theirs here. */
  lift: (i: TslNode, j: TslNode, weight: TslNode) => TslNode;
  /** For the foam's pass: whitecaps a second at cell (i, j) (none in a light wind, none while `white` is 0). */
  whitecap: (i: TslNode, j: TslNode) => TslNode;
  /** The whitecaps where there is no foam field (surface.ts FAR, PAST): the same events at the same places and times,
   *  the lane each has laid worked out whole from the event's own clock (its laying as the head passed, its fading
   *  since), foam at a world (x, z). `share`: how much of the events' chance there is here (an event is there or not
   *  by it, whole: read where its slot's middle is, so none is cut). */
  whiteFar: (xz: TslNode, sheltered: TslNode, share: (slotMiddle: TslNode) => TslNode, look?: [number, number, number]) => TslNode;
  /** The shelter (shelter.ts) at a world (x, z), and its share of sheltered water; the whitecaps' numbers. */
  shelterAt: ((x: number, z: number) => [number, number, number, number]) | null;
  /** The wind's drift of what floats on open water, m/s in (x, z): 3% of the wind (Wu 1983), for the foam. */
  readonly drift: [number, number];
  readonly whitecaps: { monahan: number; rate: number; run: number; width: number; duration: number; slot: [number, number]; chance: number; sheltered: number };
  /** 1 while whitecaps may form (index.ts sets 0 while the forcing is off and through the checks). */
  readonly white: { value: number };
  /** Render the tiles for island time t (seconds). */
  update: (t: number) => void;
  /** Ask for the pipelines of every pass an update draws, ahead and without drawing them (warm-pipelines.ts). */
  warm: () => void;
  setTier: (tier: number) => void;
  dispose: () => void;
}

export function createWindSea(renderer: WebGPURenderer, solver: Solver, W: number, D: number, o: WindSeaOptions): WindSea {
  const N = o.size ?? 256;
  const radices = N === 256 ? [16, 16] : N === 128 ? [16, 8] : [8, 8];
  if (radices.reduce((a, b) => a * b, 1) !== N) throw new Error(`windsea: ${N} texels a tile is not 256, 128 or 64`);
  const g = GRAVITY;
  const U = Math.max(0.5, o.speed);
  const F = Math.max(100, o.fetch);
  const chi = (g * F) / (U * U);
  const wp = Math.max((22 * g) / U * chi ** -0.33, (0.855 * g) / U);
  const alpha = Math.max(0.076 * chi ** -0.22, 0.0081);
  const gamma = 3.3;
  const kp = (wp * wp) / g;
  const peak = (2 * Math.PI) / kp;
  const L0 = Math.min(400, Math.max(40, 3.5 * peak));
  const tiles = [L0, L0 / RATIO, L0 / (RATIO * RATIO)];
  const shortest = tiles.map((L) => (CUT * L) / N);
  const D_ = spreadOf(SPREAD);
  const w0 = (2 * Math.PI) / REPEAT;
  const omegaOf = (k: number): number => Math.max(w0, Math.round(Math.sqrt(g * k * (1 + (k / KM) ** 2)) / w0) * w0);
  const { gauss } = seeded(o.seed ?? 0x5ea);

  // ---- the spectra: (h0.re, h0.im, conj(h0(-k)).re, conj(h0(-k)).im) a texel, wave vector (n', m') 2 pi / L
  const mss: number[] = [];
  const m0s: number[] = [];
  let m0 = 0;
  const inits: DataTexture[] = tiles.map((L, c) => {
    const kHi = (2 * Math.PI) / shortest[c];
    const kLo = c === 0 ? 0 : (2 * Math.PI) / shortest[c - 1];
    const dk = (2 * Math.PI) / L;
    const h0 = new Float32Array(N * N * 2);
    let s2 = 0;
    let v2 = 0;
    for (let m = 0; m < N; m++) {
      const mm = m < N / 2 ? m : m - N;
      for (let n = 0; n < N; n++) {
        const nn = n < N / 2 ? n : n - N;
        const kx = nn * dk;
        const kz = mm * dk;
        const k = Math.hypot(kx, kz);
        const q = 2 * (m * N + n);
        if (n === N / 2 || m === N / 2 || k === 0 || k < kLo || k >= kHi) {
          // (the draws are taken anyway, so a tile's waves do not change with its band)
          gauss();
          gauss();
          continue;
        }
        const w = Math.sqrt(g * k * (1 + (k / KM) ** 2));
        const dwdk = (g * (1 + 3 * (k / KM) ** 2)) / (2 * w);
        const theta = Math.atan2(kz, kx) - o.heading;
        const Fk = (jonswap(w, wp, alpha, gamma) * D_(theta) * dwdk) / k;
        const v = Fk * dk * dk;
        const a = Math.sqrt(v / 2);
        h0[q] = gauss() * a;
        h0[q + 1] = gauss() * a;
        m0 += v;
        v2 += v;
        s2 += v * k * k;
      }
    }
    mss.push(s2);
    m0s.push(v2);
    const data = new Float32Array(N * N * 4);
    for (let m = 0; m < N; m++) {
      for (let n = 0; n < N; n++) {
        const p = 2 * (m * N + n);
        const r = 2 * (((N - m) % N) * N + ((N - n) % N));
        data[2 * p] = h0[p];
        data[2 * p + 1] = h0[p + 1];
        data[2 * p + 2] = h0[r];
        data[2 * p + 3] = -h0[r + 1];
      }
    }
    const t = new DataTexture(data, N, N, RGBAFormat, FloatType);
    t.name = `wind sea spectrum ${c}`;
    t.minFilter = t.magFilter = NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  });
  const resolved = mss.reduce((a, b) => a + b, 0);
  const residual = Math.max(0, o.mss - resolved);

  // ---- the shelter (shelter.ts): each tile's share of the open sea's chop at a place, from the land upwind
  const shelter =
    o.shelter === false
      ? null
      : createShelter({
          bed: solver.bed,
          nx: solver.nx,
          ny: solver.ny,
          dx: solver.dx,
          origin: solver.origin,
          level: solver.level,
          heading: o.heading,
          speed: U,
          fetch: F,
          bands: tiles.map((_, c) => [c === 0 ? Infinity : shortest[c - 1], shortest[c]] as [number, number]),
          spread: SPREAD,
          km: KM,
        });
  const SH: TslNode | null = shelter ? texture(shelter.texture) : null;
  /** (tile 0, 1, 2 height factors, whitecaps' factor) at a world (x, z) node; 1 everywhere without a shelter. */
  const shelterAt = (xz: TslNode): TslNode =>
    SH && shelter
      ? SH.sample(xz.sub(vec2(solver.origin[0], solver.origin[1])).div(vec2(shelter.sx * shelter.cell, shelter.sy * shelter.cell))).level(0)
      : vec4(1, 1, 1, 1);

  // ---- targets: a float32 pair the transforms ping-pong through, and a half-float tile each, repeating and filtered
  const work = (name: string): RenderTarget => {
    const t = new RenderTarget(N, N, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = name;
    return t;
  };
  const A = work('wind sea A');
  const B = work('wind sea B');
  const outs = tiles.map((_, c) => {
    const t = new RenderTarget(N, N, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = `wind sea tile ${c}`;
    t.texture.wrapS = t.texture.wrapT = RepeatWrapping;
    return t;
  });

  // SLIM (o.slim): each tile's slopes (dh/dx, dh/dz) copied after its last stage into a two-channel half-float tile
  const slims = o.slim
    ? outs.map((_, c) => {
        const t = new RenderTarget(N, N, { type: HalfFloatType, format: RGFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
        t.texture.name = `wind sea slopes ${c}`;
        t.texture.wrapS = t.texture.wrapT = RepeatWrapping;
        return t;
      })
    : null;

  const materials: NodeMaterial[] = [];
  const quad = (name: string, node: TslNode): QuadMesh => {
    const m = new NodeMaterial();
    materials.push(m);
    m.name = name;
    m.fragmentNode = node;
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    return new QuadMesh(m);
  };

  // ---- pass 1, per tile: the spectrum at time t, as Z1 and Z2 (the head of this file)
  const uT = uniform(0);
  const spectrum = tiles.map((L, c) => {
    const S: TslNode = texture(inits[c]);
    return quad(
      `wind sea spectrum pass ${c}`,
      Fn(() => {
        const p: TslNode = floor(screenCoordinate.xy).toVar();
        const h0: TslNode = S.load(ivec2(int(p.x), int(p.y))).toVar();
        const nn: TslNode = p.x.sub(select(p.x.greaterThanEqual(N / 2), float(N), float(0)));
        const mm: TslNode = p.y.sub(select(p.y.greaterThanEqual(N / 2), float(N), float(0)));
        const kx: TslNode = nn.mul((2 * Math.PI) / L).toVar();
        const kz: TslNode = mm.mul((2 * Math.PI) / L).toVar();
        const k: TslNode = sqrt(kx.mul(kx).add(kz.mul(kz))).toVar();
        const kk = k.div(KM);
        const w: TslNode = max(floor(sqrt(k.mul(g).mul(kk.mul(kk).add(1))).div(w0).add(0.5)).mul(w0), w0);
        const ph: TslNode = w.mul(uT).toVar();
        const cs: TslNode = cos(ph).toVar();
        const sn: TslNode = sin(ph).toVar();
        // h0 e^{i ph} + h0m e^{-i ph}
        const re: TslNode = h0.x.mul(cs).sub(h0.y.mul(sn)).add(h0.z.mul(cs).add(h0.w.mul(sn))).toVar();
        const im: TslNode = h0.x.mul(sn).add(h0.y.mul(cs)).add(h0.w.mul(cs).sub(h0.z.mul(sn))).toVar();
        const a: TslNode = float(1).sub(kx);
        const b: TslNode = kz.add(k);
        return vec4(re.mul(a), im.mul(a), im.mul(b).negate(), re.mul(b));
      })(),
    );
  });

  // ---- the transform's stages: Stockham, one output a texel (the CPU check of the index arithmetic: 1e-12)
  const stage = (src: RenderTarget, R: number, Ns: number, rows: boolean): QuadMesh => {
    const T: TslNode = texture(src.texture);
    const M = Ns * R;
    return quad(
      `wind sea ${rows ? 'row' : 'column'} stage ${Ns}x${R}`,
      Fn(() => {
        const p: TslNode = floor(screenCoordinate.xy).toVar();
        const o: TslNode = rows ? p.x : p.y;
        const q: TslNode = floor(o.div(Ns)).toVar();
        const b: TslNode = o.sub(q.mul(Ns));
        const r: TslNode = q.sub(floor(q.div(R)).mul(R));
        const a: TslNode = floor(q.div(R));
        const j: TslNode = a.mul(Ns).add(b).toVar();
        const e: TslNode = b.add(r.mul(Ns)).toVar();
        const z1: TslNode = vec2(0, 0).toVar();
        const z2: TslNode = vec2(0, 0).toVar();
        for (let m = 0; m < R; m++) {
          const idx: TslNode = j.add(m * (N / R));
          const v: TslNode = T.load(rows ? ivec2(int(idx), int(p.y)) : ivec2(int(p.x), int(idx))).toVar();
          if (m === 0) {
            z1.assign(z1.add(v.xy));
            z2.assign(z2.add(v.zw));
            continue;
          }
          const t: TslNode = e.mul(m);
          const ang: TslNode = t.sub(floor(t.div(M)).mul(M)).mul((2 * Math.PI) / M).toVar();
          const c: TslNode = cos(ang).toVar();
          const s: TslNode = sin(ang).toVar();
          z1.assign(z1.add(vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)))));
          z2.assign(z2.add(vec2(v.z.mul(c).sub(v.w.mul(s)), v.z.mul(s).add(v.w.mul(c)))));
        }
        return vec4(z1, z2);
      })(),
    );
  };
  // spectrum -> A; rows: A -> B -> A; columns: A -> B -> the tile
  const [r0, r1] = radices;
  const passes = [
    { q: stage(A, r0, 1, true), to: () => B },
    { q: stage(B, r1, r0, true), to: () => A },
    { q: stage(A, r0, 1, false), to: () => B },
  ];
  const last = stage(B, r1, r0, false);
  const slimCopy = slims
    ? outs.map((t, c) => {
        const S: TslNode = texture(t.texture);
        return quad(`wind sea slopes pass ${c}`, Fn(() => vec4(S.load(ivec2(floor(screenCoordinate.xy))).yz, 0, 1))());
      })
    : null;

  // ---- tiers: tier 1 sheds the finest tile, tier 2 the middle one too, tier 3 updates the first every other time
  const uOn = tiles.map(() => uniform(1));
  let live = tiles.length;
  let halfRate = false;
  let lastT = Number.NaN;
  let skip = false;
  const update = (t: number): void => {
    if (t === lastT) return;
    // half rate: at 120 Hz every other frame (the screen's 60 Hz look), at 60 Hz every frame
    if (Number.isFinite(lastT) && t > lastT && t - lastT < 1 / 70) return;
    if (halfRate && (skip = !skip)) return;
    lastT = t;
    uT.value = ((t % REPEAT) + REPEAT) % REPEAT;
    const was = renderer.getRenderTarget();
    for (let c = 0; c < live; c++) {
      renderer.setRenderTarget(A);
      spectrum[c].render(renderer);
      for (const s of passes) {
        renderer.setRenderTarget(s.to());
        s.q.render(renderer);
      }
      renderer.setRenderTarget(outs[c]);
      last.render(renderer);
      if (slims && slimCopy) {
        renderer.setRenderTarget(slims[c]);
        slimCopy[c].render(renderer);
      }
    }
    renderer.setRenderTarget(was);
  };
  const setTier = (tier: number): void => {
    live = tier >= 2 ? 1 : tier >= 1 ? 2 : tiles.length;
    halfRate = tier >= 3;
    uOn.forEach((u, c) => (u.value = c < live ? 1 : 0));
    lastT = Number.NaN;
  };

  // ---- reading the tiles
  const uFlow = uniform(new Vector3(0, 0, 1));
  const setFlow = (t: number): void => {
    const wrap = (v: number): number => v - Math.floor(v);
    const p0 = wrap(t / FLOW_PERIOD);
    const p1 = wrap(t / FLOW_PERIOD + 0.5);
    const w = 1 - Math.abs(2 * p0 - 1);
    uFlow.value.set((p0 - 0.5) * FLOW_PERIOD, (p1 - 0.5) * FLOW_PERIOD, w);
  };
  // the cross-fade of two phases keeps the variance of one: 1 / sqrt(w^2 + (1 - w)^2)
  const blend = (a: TslNode, b: TslNode): TslNode => {
    const w = uFlow.z;
    return mix(b, a, w).div(sqrt(w.mul(w).add(float(1).sub(w).mul(float(1).sub(w)))));
  };
  const pixelTex: TslNode[] = outs.map((t) => texture(t.texture));
  const slimTex: TslNode[] | null = slims ? slims.map((t) => texture(t.texture)) : null;
  const vertexTex: TslNode = texture(outs[0].texture);
  const foamTex: TslNode[] = outs.slice(0, 2).map((t) => texture(t.texture));
  const level = solver.level;
  const [e0, e1] = o.gate;

  const fade = (still: TslNode, env: TslNode): TslNode => {
    const shallow = smoothstep(SHALLOW[0], SHALLOW[1], still);
    const breaking = smoothstep(e1, e1 + (e1 - e0) * 2, env.div(max(still, 0.05)));
    return shallow.mul(float(1).sub(breaking));
  };
  const pixel = (xz: TslNode, flow: TslNode, foot: TslNode, lean: boolean | TslNode = false, sheltered?: TslNode, soft?: TslNode): { slope: TslNode; lost: TslNode } => {
    const sh: TslNode = (sheltered ?? shelterAt(xz)).toVar();
    const f = [sh.x, sh.y, sh.z];
    let slope: TslNode = vec2(0, 0);
    // (what no tile holds is the finest waves': as sheltered as the finest tile)
    let lost: TslNode = sh.z.mul(sh.z).mul(residual);
    tiles.forEach((L, c) => {
      // (soft, the far sheet's: each tile goes out over three octaves of footprint and not one, so no ground shows a line)
      const gone: TslNode = soft
        ? smoothstep(log2(mix(float(shortest[c] * 0.25), float(shortest[c] * 0.1), soft)), log2(mix(float(shortest[c] * 0.5), float(shortest[c] * 0.8), soft)), log2(max(foot, 1e-4)))
        : smoothstep(shortest[c] * 0.25, shortest[c] * 0.5, foot);
      const kept: TslNode = float(1).sub(gone).mul(uOn[c]).toVar();
      if (lean !== false) {
        // (lean: the two reads only where the tile is kept; level-0 reads of a fine tile from a wide footprint jump
        // texels apart and miss the cache at every pixel)
        const ab: TslNode = Fn(() => {
          const r: TslNode = vec2(0, 0).toVar();
          // (soft's water does not flow: the two phases are one read, at the weight their blend has then)
          const one = (t: TslNode): TslNode => t.div(sqrt(uFlow.z.mul(uFlow.z).add(float(1).sub(uFlow.z).mul(float(1).sub(uFlow.z)))));
          const wide = (): TslNode => soft ? one(pixelTex[c].sample(xz.div(L)).level(0).yz) : blend(pixelTex[c].sample(xz.sub(flow.mul(uFlow.x)).div(L)).level(0).yz, pixelTex[c].sample(xz.sub(flow.mul(uFlow.y)).div(L)).level(0).yz);
          const slim = (): TslNode => soft ? one(slimTex![c].sample(xz.div(L)).level(0).xy) : blend(slimTex![c].sample(xz.sub(flow.mul(uFlow.x)).div(L)).level(0).xy, slimTex![c].sample(xz.sub(flow.mul(uFlow.y)).div(L)).level(0).xy);
          If(typeof lean === 'boolean' ? kept.greaterThan(0) : kept.greaterThan(0).or(lean.lessThan(0.5)), () => {
            if (!slimTex) r.assign(wide());
            else if (typeof lean === 'boolean') r.assign(slim());
            else {
              // (the lab's A/B: the slim tiles with the lean reads, the wide ones without, as the two would be shipped)
              If(lean.greaterThan(0.5), () => {
                r.assign(slim());
              }).Else(() => {
                r.assign(wide());
              });
            }
          });
          return r;
        })().toVar();
        slope = slope.add(ab.mul(kept).mul(f[c]));
        lost = lost.add(float(1).sub(kept).mul(mss[c]).mul(f[c].mul(f[c])));
        return;
      }
      const a = pixelTex[c].sample(xz.sub(flow.mul(uFlow.x)).div(L)).level(0).yz;
      const b = pixelTex[c].sample(xz.sub(flow.mul(uFlow.y)).div(L)).level(0).yz;
      slope = slope.add(blend(a, b).mul(kept).mul(f[c]));
      lost = lost.add(float(1).sub(kept).mul(mss[c]).mul(f[c].mul(f[c])));
    });
    return { slope, lost };
  };
  /** The first tile's height at cell (i, j), carried by its flow, as the open sea has it (no fade, no shelter). */
  const crestAt = (i: TslNode, j: TslNode): { h: TslNode; xz: TslNode; at: TslNode } => {
    const at: TslNode = ivec2(i, j);
    const x: TslNode = float(i).add(0.5).mul(solver.dx).add(solver.origin[0]);
    const z: TslNode = float(j).add(0.5).mul(solver.dx).add(solver.origin[1]);
    const xz: TslNode = vec2(x, z).toVar();
    const flow: TslNode = solver.V.load(at).xy.toVar();
    const a = vertexTex.sample(xz.sub(flow.mul(uFlow.x)).div(tiles[0])).level(0).x;
    const b = vertexTex.sample(xz.sub(flow.mul(uFlow.y)).div(tiles[0])).level(0).x;
    return { h: blend(a, b), xz, at };
  };
  const lift = (i: TslNode, j: TslNode, weight: TslNode): TslNode => {
    const { h, xz, at } = crestAt(i, j);
    const still: TslNode = (solver.R ? solver.stillAt(at) : float(level)).sub(solver.B.load(at).r);
    return h.mul(shelterAt(xz).x).mul(fade(still, solver.H.load(at).y)).mul(weight);
  };

  // ---- WHITECAPS. Each whitecap is an event: a crest that breaks, runs downwind at WHITE_RUN of the peak's phase
  // speed for WHITE_DURATION of its period, its white WHITE_WIDTH of the peak's wavelength across (growing, then
  // closing), and leaves a lane of foam behind it on the foam field (foam.ts), which the lace draws (surface.ts) and
  // which fades over the deep water's foam life as the wind's drift carries it on (DRIFT, foam.ts): a streak along
  // the wind, fresh at its downwind end. The sea is cut into slots along and across the wind (1.6 runs by two
  // widths); a slot keeps its own clock (a random phase), and in each turn of it (1.5 runs' time) one event happens
  // with `chance`, at a random time and place inside the slot (so no lattice shows and no event leaves its slot).
  // The crest it rides is the wind sea's own: the lane is laid while the first tile's surface at the head stands
  // near or over its mean (-0.8 to 0.6 sigma), so a run in a trough lays little and one on a crest rides it.
  // How many: Monahan and O'Muircheartaigh (1980), the share of the sea under whitecaps W = 3.84e-6 U^3.41 (U at
  // 10 m, m/s): 0.56% at Formentor's 8.45 m/s, 0.016% at Australia's 2.96 (none: WHITE_WIND). The events' rate is
  // W over the area-time one leaves white (its run by its width, for the active phase and the time its foam stays
  // over a third), over WHITE_SEEN, the share of that the lace draws white (fitted by measurement).
  // Where: times the shelter's whitecap factor (the first tile's energy share: the lee of land within the fetch has
  // none), and the fade (none in the surf, whose own foam is the solver's, or over shallows).
  const cp = Math.sqrt((g * peak) / (2 * Math.PI));
  const Tp = peak / cp;
  const head = WHITE_RUN * cp;
  const duration = WHITE_DURATION * Tp;
  const run = head * duration;
  const width = Math.max(WHITE_WIDTH * peak, solver.dx);
  const sigA = Math.max(0.5 * solver.dx, 0.3);
  const margin = 2 * sigA;
  // (room along the slot for the start to fall anywhere in 0.6 of a run, and across for three lanes)
  const slotA = 1.6 * run + 2 * margin;
  const slotB = 2 * width;
  const period = 1.5 * duration;
  const life = o.life ?? 3;
  const monahan = 3.84e-6 * U ** 3.41;
  const seen = life * Math.log(WHITE_DEPOSIT / 0.3) + duration / 2;
  const rate = (monahan / (run * width * seen * (o.seen ?? (o.nanEnd ? WHITE_SEEN_WIPED : WHITE_SEEN)))) * smoothstepNum(WHITE_WIND[0], WHITE_WIND[1], U);
  // (WHITE_EVENTS a slot a turn, each with its own place and time: room for the rate the softer lanes need without
  // a slot firing every turn, which would show the slots' lattice in time)
  const chance = Math.min(1, (rate * slotA * slotB * period) / WHITE_EVENTS);
  const deposit = (WHITE_DEPOSIT * head) / (sigA * Math.sqrt(2 * Math.PI));
  const sigma0 = Math.sqrt(m0s[0] ?? 0) || 0.1;
  const hx = Math.cos(o.heading);
  const hz = Math.sin(o.heading);
  const uClock = uniform(0);
  const uWhite = uniform(0);
  /** Dave Hoskins' hash without sine (hash43, MIT): four in [0, 1) from three floats of moderate size. */
  const hash43 = (p: TslNode): TslNode => {
    const p4: TslNode = fract(vec4(p.x, p.y, p.z, p.x).mul(vec4(0.1031, 0.103, 0.0973, 0.1099))).toVar();
    p4.addAssign(dot(p4, p4.wzxy.add(33.33)));
    return fract(p4.xxyz.add(p4.yzzw).mul(p4.zywx));
  };
  const whitecap = (i: TslNode, j: TslNode): TslNode => {
    if (chance <= 0) return float(0);
    const { xz, at } = crestAt(i, j);
    // the cell in the wind's frame: along it (a) and across it (b), and its slot
    const a: TslNode = xz.x.mul(hx).add(xz.y.mul(hz)).toVar();
    const b: TslNode = xz.y.mul(hx).sub(xz.x.mul(hz)).toVar();
    const ia: TslNode = floor(a.div(slotA)).toVar();
    const ib: TslNode = floor(b.div(slotB)).toVar();
    let sum: TslNode = float(0);
    for (let e = 0; e < WHITE_EVENTS; e++) {
      const turns: TslNode = uClock.div(period).add(hash43(vec3(ia, ib, 17.31 + 5.17 * e)).x).toVar();
      const n: TslNode = floor(turns);
      const r: TslNode = hash43(vec3(ia.add(0.37 + 0.71 * e), ib.sub(0.61), n)).toVar();
      const age: TslNode = turns.sub(n).mul(period).sub(r.y.mul(period - duration)).toVar();
      const t01: TslNode = age.div(duration);
      const on: TslNode = r.x.lessThan(chance).and(t01.greaterThanEqual(0)).and(t01.lessThanEqual(1));
      // (never under 0: in float32 pi is a little over pi, so at the end of a run sin(pi) is -8.7e-8, its square root
      // NaN, and an event that had ended (0 times NaN) wiped every cell of its slot to 0 in one step through the
      // foam's clamp: the whitecaps' and the cliff foot's foam went at once, after about a second. ?whitenan=on as before)
      const grow: TslNode = (o.nanEnd ? sin(clamp(t01, 0, 1).mul(Math.PI)) : max(sin(clamp(t01, 0, 1).mul(Math.PI)), 0)).toVar();
      const front: TslNode = ia.mul(slotA).add(margin).add(r.z.mul(slotA - 2 * margin - run)).add(age.mul(head));
      const lane: TslNode = ib.mul(slotB).add(width / 2).add(r.w.mul(slotB - width));
      const da: TslNode = a.sub(front).div(sigA);
      const half: TslNode = grow.mul(0.65).add(0.35).mul(width / 2);
      // across the lane a soft profile (a Gaussian, its sigma WHITE_SOFT of the half-width and never under half a cell,
      // or a narrow lane falls between the cells' centres), so only its middle is
      // laid thick enough for a sheet and its sides grade into net and threads; along it the break waxes and wanes as
      // the crest runs (WHITE_PULSE), so the lane is laid in lengths, not as one even strip
      const db: TslNode = b.sub(lane).div(max(half.mul(WHITE_SOFT), solver.dx * 0.5));
      const across: TslNode = exp(db.mul(db).mul(-0.5));
      const pulse: TslNode = sin(age.mul((2 * Math.PI) / (WHITE_PULSE * duration)).add(r.z.mul(2 * Math.PI))).mul(0.4).add(0.6);
      const along: TslNode = exp(da.mul(da).mul(-0.5)).mul(pulse);
      // the crest it rides: the first tile's surface at the head now (one read, so the lane is laid whole while the
      // head is on a crest, and not where it has run off one into a trough)
      const hw: TslNode = vec2(front.mul(hx).sub(lane.mul(hz)), front.mul(hz).add(lane.mul(hx)));
      const crest: TslNode = o.crest === false ? float(1) : smoothstep(-0.8 * sigma0, 0.6 * sigma0, vertexTex.sample(hw.div(tiles[0])).level(0).x);
      const laid: TslNode = sqrt(grow).mul(along).mul(across).mul(crest);
      sum = sum.add(o.nanEnd ? select(on, float(1), float(0)).mul(laid) : select(on, laid, float(0)));
    }
    const still: TslNode = (solver.R ? solver.stillAt(at) : float(level)).sub(solver.B.load(at).r);
    return sum.mul(shelterAt(xz).w).mul(fade(still, solver.H.load(at).y)).mul(uWhite).mul(deposit);
  };

  /** (the turns back an event's foam is still seen: its lane fades by `life`, under 0.12 of a sheet after these) */
  const WHITE_BACK = Math.max(1, Math.ceil((life * Math.log(1.3 / 0.12)) / period));
  const whiteFar = (xz: TslNode, sheltered: TslNode, share: (slotMiddle: TslNode) => TslNode, [amp, soft, pulsed] = FAR_WHITE): TslNode => {
    if (chance <= 0) return float(0);
    return Fn(() => {
      const a: TslNode = xz.x.mul(hx).add(xz.y.mul(hz)).toVar();
      const b: TslNode = xz.y.mul(hx).sub(xz.x.mul(hz)).toVar();
      const ia: TslNode = floor(a.div(slotA)).toVar();
      const ib: TslNode = floor(b.div(slotB)).toVar();
      const ma: TslNode = ia.add(0.5).mul(slotA);
      const mb: TslNode = ib.add(0.5).mul(slotB);
      const odds: TslNode = share(vec2(ma.mul(hx).sub(mb.mul(hz)), ma.mul(hz).add(mb.mul(hx)))).mul(chance).toVar();
      const sum: TslNode = float(0).toVar();
      If(odds.greaterThan(0), () => {
        for (let e = 0; e < WHITE_EVENTS; e++) {
          const turns: TslNode = uClock.div(period).add(hash43(vec3(ia, ib, 17.31 + 5.17 * e)).x).toVar();
          const now: TslNode = floor(turns).toVar();
          for (let back = 0; back <= WHITE_BACK; back++) {
            const n: TslNode = now.sub(back).toVar();
            const r: TslNode = hash43(vec3(ia.add(0.37 + 0.71 * e), ib.sub(0.61), n)).toVar();
            If(r.x.lessThan(odds), () => {
              const age: TslNode = turns.sub(n).mul(period).sub(r.y.mul(period - duration)).toVar();
              const from: TslNode = a.sub(ia.mul(slotA).add(margin).add(r.z.mul(slotA - 2 * margin - run))).toVar();
              // (when the head passed this place, in the event's own seconds; its ends are the head's own size)
              const s: TslNode = clamp(from.div(head), 0, duration).toVar();
              const end: TslNode = from.sub(s.mul(head)).div(sigA);
              const passed: TslNode = smoothstep(-1.5 * sigA, 1.5 * sigA, min(age, duration).mul(head).sub(from)).mul(select(age.greaterThan(0), float(1), float(0)));
              const grow: TslNode = max(sin(s.mul(Math.PI / duration)), 0).toVar();
              const half: TslNode = grow.mul(0.65).add(0.35).mul(width / 2);
              const lane: TslNode = ib.mul(slotB).add(width / 2).add(r.w.mul(slotB - width));
              const db: TslNode = b.sub(lane).div(max(half.mul(WHITE_SOFT), solver.dx * 0.5).mul(soft));
              const pulse: TslNode = sin(s.mul((2 * Math.PI) / (WHITE_PULSE * duration)).add(r.z.mul(2 * Math.PI))).mul(pulsed).add(0.6);
              // (the crest it rides: the field's is read off the wind sea as the head passes; here, long after, its spread)
              const crest: TslNode = o.crest === false ? float(1) : smoothstep(0.21, 0.73, fract(r.w.mul(61.7).add(r.y.mul(13.1))));
              const laid: TslNode = sqrt(grow).mul(exp(db.mul(db).add(end.mul(end)).mul(-0.5))).mul(pulse).mul(crest).mul(WHITE_DEPOSIT * amp);
              sum.addAssign(min(laid, 1.3).mul(passed).mul(exp(max(age.sub(s), 0).div(-life))));
            });
          }
        }
      });
      return min(sum.mul(sheltered.w).mul(uWhite), 1.3);
    })();
  };

  const hs = 4 * Math.sqrt(m0);
  return {
    warm: () => {
      for (let c = 0; c < tiles.length; c++) {
        warmDraw(renderer, spectrum[c], A);
        for (const s of passes) warmDraw(renderer, s.q, s.to());
        warmDraw(renderer, last, outs[c]);
        if (slims && slimCopy) warmDraw(renderer, slimCopy[c], slims[c]);
      }
    },
    tiles,
    shortest,
    mss,
    residual,
    hs,
    peak,
    passes: tiles.length * 5,
    get live() {
      return live;
    },
    fade,
    pixel,
    shelterNode: shelterAt,
    lift,
    whitecap,
    whiteFar,
    shelterAt: shelter ? shelter.at : null,
    drift: [DRIFT * U * hx, DRIFT * U * hz],
    whitecaps: { monahan, rate, run, width, duration, slot: [slotA, slotB], chance, sheltered: shelter?.sheltered ?? 0 },
    white: {
      get value() {
        return uWhite.value as number;
      },
      set value(v: number) {
        uWhite.value = chance > 0 ? v : 0;
      },
    },
    update: (t) => {
      setFlow(t);
      // the whitecaps' clock: the sea's own time, unwrapped for two hours (their slots' turns never repeat sooner)
      uClock.value = ((t % 7200) + 7200) % 7200;
      update(t);
    },
    setTier,
    dispose: () => {
      inits.forEach((t) => t.dispose());
      shelter?.texture.dispose();
      A.dispose();
      B.dispose();
      outs.forEach((t) => t.dispose());
      slims?.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

function smoothstepNum(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
