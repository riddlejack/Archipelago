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
// q is the divergence a choppy wave's horizontal displacement would have (the Jacobian's 1 - q, Tessendorf):
// whitecaps' measure. The last column stage writes a half-float RGBA target (h, dh/dx, dh/dz, q) that repeats and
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
import { DataTexture, FloatType, HalfFloatType, LinearFilter, NearestFilter, NoBlending, NodeMaterial, QuadMesh, RGBAFormat, RenderTarget, RepeatWrapping, Vector3, type WebGPURenderer } from 'three/webgpu';
import { Fn, cos, float, floor, int, ivec2, max, mix, screenCoordinate, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec4 } from 'three/tsl';
import type { TslNode } from '../types';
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
/** Whitecaps: the measure q between which a cell foams, and the foam a second it then makes. */
const WHITECAP: [number, number] = [0.3, 0.75];
const WHITECAP_RATE = 2.5;
/** The wind speeds between which whitecaps come in (m/s): none in a light breeze (Monahan: about 3 m/s and up
 *  makes a few; under 5 there are next to none). */
const WHITE_WIND: [number, number] = [4.5, 7];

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
   *  footprint `foot` (metres); and the slope variance the tiles not kept would have added. */
  pixel: (xz: TslNode, flow: TslNode, foot: TslNode) => { slope: TslNode; lost: TslNode };
  /** For a vertex stage: the first tile's height at the solver's cell (i, j) (int nodes), carried by the cell's
   *  flow, times the fade there and `weight`. The sheet and the cut walls both take theirs here. */
  lift: (i: TslNode, j: TslNode, weight: TslNode) => TslNode;
  /** For the foam's pass: whitecaps a second at cell (i, j) (none in a light wind, none while `white` is 0). */
  whitecap: (i: TslNode, j: TslNode) => TslNode;
  /** 1 while whitecaps may form (index.ts sets 0 while the forcing is off and through the checks). */
  readonly white: { value: number };
  /** Render the tiles for island time t (seconds). */
  update: (t: number) => void;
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
  let m0 = 0;
  const inits: DataTexture[] = tiles.map((L, c) => {
    const kHi = (2 * Math.PI) / shortest[c];
    const kLo = c === 0 ? 0 : (2 * Math.PI) / shortest[c - 1];
    const dk = (2 * Math.PI) / L;
    const h0 = new Float32Array(N * N * 2);
    let s2 = 0;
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
        s2 += v * k * k;
      }
    }
    mss.push(s2);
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
  const vertexTex: TslNode = texture(outs[0].texture);
  const foamTex: TslNode[] = outs.slice(0, 2).map((t) => texture(t.texture));
  const level = solver.level;
  const [e0, e1] = o.gate;

  const fade = (still: TslNode, env: TslNode): TslNode => {
    const shallow = smoothstep(SHALLOW[0], SHALLOW[1], still);
    const breaking = smoothstep(e1, e1 + (e1 - e0) * 2, env.div(max(still, 0.05)));
    return shallow.mul(float(1).sub(breaking));
  };
  const pixel = (xz: TslNode, flow: TslNode, foot: TslNode): { slope: TslNode; lost: TslNode } => {
    let slope: TslNode = vec2(0, 0);
    let lost: TslNode = float(residual);
    tiles.forEach((L, c) => {
      const a = pixelTex[c].sample(xz.sub(flow.mul(uFlow.x)).div(L)).level(0).yz;
      const b = pixelTex[c].sample(xz.sub(flow.mul(uFlow.y)).div(L)).level(0).yz;
      const kept: TslNode = float(1).sub(smoothstep(shortest[c] * 0.25, shortest[c] * 0.5, foot)).mul(uOn[c]).toVar();
      slope = slope.add(blend(a, b).mul(kept));
      lost = lost.add(float(1).sub(kept).mul(mss[c]));
    });
    return { slope, lost };
  };
  const lift = (i: TslNode, j: TslNode, weight: TslNode): TslNode => {
    const at: TslNode = ivec2(i, j);
    const x: TslNode = float(i).add(0.5).mul(solver.dx).add(solver.origin[0]);
    const z: TslNode = float(j).add(0.5).mul(solver.dx).add(solver.origin[1]);
    const xz: TslNode = vec2(x, z).toVar();
    const flow: TslNode = solver.V.load(at).xy.toVar();
    const a = vertexTex.sample(xz.sub(flow.mul(uFlow.x)).div(tiles[0])).level(0).x;
    const b = vertexTex.sample(xz.sub(flow.mul(uFlow.y)).div(tiles[0])).level(0).x;
    const still: TslNode = float(level).sub(solver.B.load(at).r);
    return blend(a, b).mul(fade(still, solver.H.load(at).y)).mul(weight);
  };
  const uWhite = uniform(0);
  const whiteOn = smoothstepNum(WHITE_WIND[0], WHITE_WIND[1], U);
  const whitecap = (i: TslNode, j: TslNode): TslNode => {
    const at: TslNode = ivec2(i, j);
    const xz: TslNode = vec2(float(i).add(0.5).mul(solver.dx).add(solver.origin[0]), float(j).add(0.5).mul(solver.dx).add(solver.origin[1])).toVar();
    let q: TslNode = float(0);
    foamTex.forEach((T, c) => (q = q.add(T.sample(xz.div(tiles[c])).level(0).w.mul(uOn[c]))));
    const still: TslNode = float(level).sub(solver.B.load(at).r);
    return smoothstep(WHITECAP[0], WHITECAP[1], q).mul(fade(still, solver.H.load(at).y)).mul(uWhite).mul(WHITECAP_RATE * whiteOn);
  };

  const hs = 4 * Math.sqrt(m0);
  return {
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
    lift,
    whitecap,
    white: {
      get value() {
        return uWhite.value as number;
      },
      set value(v: number) {
        uWhite.value = whiteOn > 0 ? v : 0;
      },
    },
    update: (t) => {
      setFlow(t);
      update(t);
    },
    setTier,
    dispose: () => {
      inits.forEach((t) => t.dispose());
      A.dispose();
      B.dispose();
      outs.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

function smoothstepNum(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
