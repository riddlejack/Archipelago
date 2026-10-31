// The light through the water (round six, W4): what of the bed shows through the column, the short waves at the
// pixel near the eye, and the sun those waves focus on the bed.
//
// The bed through the column (bedTransmittance). One rule for every draw that asks how much of the bed's light comes
// back through the water: the surface's veil (surface.ts) and the bed occluder (occluder.ts, which skips shading the
// ground where none comes back). Beer-Lambert over the beam attenuation (the look's absorption plus its scattering,
// per metre), along the light's path in the water: down from the sun and back up to the eye, both refracted at a
// level surface, depth * (1 / cos(sun, refracted) + 1 / cos(view, refracted)). A ripple must not flicker the colour,
// so the path is the level surface's.
//
// The near ripples (makeNearRipples). The wind sea's tiles (windsea.ts) hold waves down to 10 cm; what is shorter
// (its residual) was roughness at every pixel, and where the wind sea fades (the surf, water under 2 m, which is most
// of a shore) there were no ripples at all and the water was a mirror: from 5 m over Australia's sea the light pass's
// colour varied by under one level (round six, W4: out-light/HANDOFF.md). Two bands of short waves: 2.5 to 10 cm (the
// residual's variance) and 10 to 45 cm (the wind sea's finest tile's, standing in for it where the wind sea has
// faded). Round six's W4 drew them as fourteen sines whose wave vectors were whole cycles of a 4 m tile; from 12 m
// straight down their caustic net was a maze of short bars at right angles (a few plane waves always make a lattice).
// Now (W4b) each band is a Gaussian random field baked once at mount (bake: every wavenumber cell of its annulus a wave
// of its own, some thousands, spectrum k^-4 with a mild spread round the wind, by inverse FFT; 128 and 256 texels a
// side, half floats, its slopes and its Hessian), read twice, the second copy turned by the golden angle and shrunk
// by an irrational ratio (no period, no axis), the two drifting on headings apart at about the band's phase speed, so
// the net moves and changes shape. Read through a box mip chain BIAS times blurrier than the pixel's footprint; what a
// level loses of the slope variance (a table per band, from the chain itself) is handed back as roughness, so the far
// sea is as it was. Four reads a pass where a band is held, in place of fourteen sines and a warp.
//
// The light on the bed (caustic). A ray of sunlight through a surface of slope s turns by about (1 - 1/n) s, so after
// a path a through the water it lands (1 - 1/n) a grad(h) from where it would have; the bed under a patch of surface
// is lit by the ratio of the patch's area to the area it lands on: 1 / det(I + (1 - 1/n) a H), H the surface's
// Hessian. The bands' Hessians are baked beside their slopes, so the pattern is a net of curved bright lines meeting
// in cells, dim between, that focuses and sharpens with depth, moves with the waves and costs no pass. Its mean over
// the sea is worked out here for every strength (MEAN_READS places of the four copies' sum, a table over a sigma_H)
// and divided out, so the bed is no brighter on the whole; the Hessian is read at the level of the larger of the
// footprint and the sun's width over the path, so a net the sun's disc blurs away gives the bed its mean.
import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RGFormat,
  RepeatWrapping,
  Vector2,
} from "three/webgpu";
import {
  Fn,
  If,
  abs,
  clamp,
  exp,
  float,
  floor,
  int,
  log2,
  max,
  min,
  mix,
  sqrt,
  texture,
  uniform,
  uniformArray,
  vec2,
  vec3,
} from "three/tsl";
import type { TslNode } from "../types";
import { seeded } from "./windsea";

/** Water's refractive index. */
export const INDEX = 1.333;

/** The beam attenuation the bed's picture fades by, per metre of path, red, green, blue: the look's absorption plus
 *  its scattering (types.ts WaterLook). */
export function beamOf(look: {
  absorption: [number, number, number];
  scattering: number;
}): [number, number, number] {
  const [r, g, b] = look.absorption;
  const s = look.scattering;
  return [r + s, g + s, b + s];
}

/** The path through the water per metre of depth for a view whose cosine to the level surface's normal is cosView, and
 *  a sun whose own (sunPath: 1 / cos of the refracted sun) is given. */
export function pathPerDepth(cosView: number, sunPath: number): number {
  const c = Math.min(1, Math.max(0.05, cosView));
  return sunPath + 1 / Math.sqrt(1 - (1 - c * c) / (INDEX * INDEX));
}

/** FORWARD (W4b): the share of the water's scattering that keeps the bed's light going on toward the eye (a small
 *  angle off: particles scatter most of their light within a few degrees). The beam attenuation (absorption plus
 *  scattering) is what fades the bed's picture, but in a shallow column what is scattered forward once still arrives,
 *  blurred by under a centimetre per metre of path: the first order of the scattering, beam scattering x path x
 *  FORWARD, of the beam's own share. It is what keeps a shallow column over sand bright (his photograph 017: the green
 *  and the blue of the sand hold through the shallows while the red goes; out-light/tools/fit.py, Australia's sequence
 *  rms 20.3 levels without it, 16.6 with 0.85, 16.0 with 1), and it fades with the beam past a few metres. Counted
 *  over the first FORWARD_PATH metres of path only: past that the once-scattered light has spread over more than
 *  the bed's own detail and is the column's own colour (deep), which the column term already holds; uncapped, it
 *  lit the bed under 4 to 6 m of water three to four times over, and the bed occluder (occluder.ts) lost almost all
 *  it hides at Australia's low view (frame 14.8 ms with the old look, 23.1 with this look uncapped). */
export const FORWARD = 0.85;
export const FORWARD_PATH =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("fwdcap")
    ? Number(new URLSearchParams(location.search).get("fwdcap"))
    : 2;

/**
 * BED TRANSMITTANCE (TSL): the share of the bed's light that comes back to the eye through `depth` metres of water,
 * per channel: exp(-beam * P) (1 + forward * min(P, FORWARD_PATH)), P = depth * (sunPath + 1 / cos(view, refracted)) the path. `beam`
 * a vec3 (beamOf), `cosView` the view's cosine to the level surface's normal (clamped to 0.05), `sunPath` 1 / cos of
 * the refracted sun (surface.ts keeps it per frame, never over 2.5), `forward` FORWARD times the look's scattering
 * (none: the beam alone, what the column's own colour builds against). The bed is lost to the picture where its
 * largest channel is under 1/255.
 */
export function bedTransmittance(
  beam: TslNode,
  depth: TslNode,
  cosView: TslNode,
  sunPath: TslNode,
  forward = 0,
): TslNode {
  const cosV: TslNode = clamp(cosView, 0.05, 1);
  const cosVt: TslNode = sqrt(
    float(1).sub(
      float(1)
        .sub(cosV.mul(cosV))
        .div(INDEX * INDEX),
    ),
  );
  const path: TslNode = max(depth, 0).mul(sunPath.add(float(1).div(cosVt)));
  const T: TslNode = exp(beam.mul(path).negate());
  return forward > 0 ? T.mul(min(path, FORWARD_PATH).mul(forward).add(1)) : T;
}

/** The depth, metres, past which no channel of the bed comes back over `floor` (default 1/255): bedTransmittance's
 *  own rule on the CPU, for a view's cosine, a sun path and the forward term (FORWARD times the look's scattering). */
export function bedHiddenDepth(
  beam: [number, number, number],
  cosView: number,
  sunPath: number,
  floor = 1 / 255,
  forward = 0,
): number {
  const per = pathPerDepth(cosView, sunPath);
  return Math.max(
    ...beam.map((c) => {
      // exp(-c P) (1 + f P) falls monotonically once P > 1/c - 1/f; bisect on the path
      let lo = 0;
      let hi = 1;
      const left = (P: number): number => Math.exp(-c * P) * (1 + forward * Math.min(P, FORWARD_PATH));
      while (left(hi) > floor && hi < 1e4) hi *= 2;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (left(mid) > floor) lo = mid;
        else hi = mid;
      }
      return hi / per;
    }),
  );
}

/** The near ripples' two bands (W4b): their wavelengths, metres; the tile each is baked in, metres, and its texels a side
 *  (the shortest wave three texels or more); the pace each copy drifts at, m/s (about the band's phase speed:
 *  capillary-gravity waves of 2.5 to 10 cm run at 0.23 to 0.4 m/s, of 10 to 45 cm at 0.4 to 0.85). */
const BANDS = [
  { lo: 0.025, hi: 0.1, tile: 1, n: 128, pace: 0.3 },
  { lo: 0.1, hi: 0.45, tile: 4, n: 256, pace: 0.55 },
] as const;
/** Each band is read twice: the second copy turned by the golden angle and shrunk by the plastic number's inverse (both
 *  irrational, so the two tiles never line up and the sum has no period), each at 1/sqrt(2) so the variance is kept;
 *  they drift on headings `drift` radians apart, so the net they make changes shape as it moves. */
const COPIES = [
  { turn: 0, scale: 1, drift: 0, pace: 1 },
  { turn: 2.399963, scale: 0.754878, drift: 0.9, pace: 0.8 },
] as const;
/** The spectrum's directional spread round the wind: 1 + ANISO cos(2 (theta - wind)), mild, so no axis stands out. */
const ANISO = 0.5;
/** A wave is kept while the pixel's footprint is under about a (2 BIAS)-th of its length: the textures are read this
 *  many times blurrier than the footprint (the far sea's shimmer; W4's closed form faded a wave out by a quarter). */
const BIAS = 3;
/** Surface tension over density, m^3/s^2 (the head of this file). */
const SIGMA_RHO = 7.4e-5;
/** A caustic's peak: a patch lands on no less than this share of its area (the sun's own width blurs the rest). */
const FOCUS_FLOOR = 0.12;
/** The caustic's strength a sigma_H (a = (1 - 1/n) path amplitude, sigma_H the Hessian's rms) the mean table runs to,
 *  and its entries and reads. */
const MEAN_MAX = 6;
const MEAN_N = 32;
const MEAN_READS = 12000;
/** The sun's width seen from under the water, radians (0.0093 / n). */
const SUN_WIDTH = 0.0093 / INDEX;
/** Mip levels the lost-variance tables hold. */
const LEVELS = 9;
/** Under these the reads are skipped (r7-near): the long band where its weight (the wind sea's fade's complement) is
 *  under LONG_MIN, as over all open water deeper than 2 m; both bands where the caller's amplitude is under AMP_MIN
 *  (under foam, on a centimetre of water, in a slick). What is skipped would have added under a thousandth of a band's
 *  slope (its lost variance under a millionth), so the picture is the same; the reads were most of the cost. */
const LONG_MIN = 1e-3;
const AMP_MIN = 1e-3;

export interface NearRipples {
  /** the slope variance each band holds at full amplitude */
  readonly mss: [number, number];
  /** Moves the copies for island time t (seconds). */
  update: (t: number) => void;
  /** 1 while drawn (tiers shed them). */
  readonly on: TslNode;
  /** 1 while the reads skip where nothing would show (LONG_MIN, AMP_MIN); lab: 0 reads as before r7-near. */
  readonly gate: TslNode;
  /** (dh/dx, dh/dz) at a world (x, z) for amplitude 1, the long band times `long`, read at the pixel's derivatives of
   *  xz (gx, gy) whose footprint is `foot` metres; and the slope variance what the pixel cannot hold would have added. */
  slope: (
    xz: TslNode,
    foot: TslNode,
    long: TslNode,
    gx: TslNode,
    gy: TslNode,
    amp?: TslNode,
  ) => { slope: TslNode; lost: TslNode };
  /** The sun on the bed under a path of `path` metres through the water (mean 1): the waves at amplitude `amp`, the
   *  long band times `long`, blurred by the footprint `foot` and the sun's width. */
  caustic: (
    xz: TslNode,
    foot: TslNode,
    path: TslNode,
    amp: TslNode,
    long: TslNode,
  ) => TslNode;
}

/** In-place complex FFT of a power-of-two length, e^{+i} (unscaled inverse). */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const wr = Math.cos((2 * Math.PI) / len);
    const wi = Math.sin((2 * Math.PI) / len);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const p = i + k;
        const q = p + half;
        const br = re[q] * cr - im[q] * ci;
        const bi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - br;
        im[q] = im[p] - bi;
        re[p] += br;
        im[p] += bi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** 2-D inverse FFT of an n x n complex field in place (rows, then columns). */
function fft2(re: Float64Array, im: Float64Array, n: number): void {
  for (let r = 0; r < n; r++) fft(re.subarray(r * n, r * n + n), im.subarray(r * n, r * n + n));
  const cr = new Float64Array(n);
  const ci = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    for (let r = 0; r < n; r++) {
      cr[r] = re[r * n + c];
      ci[r] = im[r * n + c];
    }
    fft(cr, ci);
    for (let r = 0; r < n; r++) {
      re[r * n + c] = cr[r];
      im[r * n + c] = ci[r];
    }
  }
}

/** A bilinear read of an n-channel repeating level at (u, v) in [0, 1), as the sampler reads it. */
function bilinear(data: Float32Array, w: number, ch: number, u: number, v: number, out: number[]): void {
  const x = u * w - 0.5;
  const y = v * w - 0.5;
  const i0 = Math.floor(x);
  const j0 = Math.floor(y);
  const fx = x - i0;
  const fy = y - j0;
  const at = (i: number, j: number, c: number): number => data[ch * ((((j % w) + w) % w) * w + (((i % w) + w) % w)) + c];
  for (let c = 0; c < out.length; c++)
    out[c] =
      (at(i0, j0, c) * (1 - fx) + at(i0 + 1, j0, c) * fx) * (1 - fy) +
      (at(i0, j0 + 1, c) * (1 - fx) + at(i0 + 1, j0 + 1, c) * fx) * fy;
}

interface Baked {
  /** slope (dh/dx, dh/dz) and Hessian (xx, zz, xz) per level, float, level 0 first */
  slope: Float32Array[];
  hess: Float32Array[];
  /** the slope variance E[sx^2 + sz^2] and the Hessian's E[hxx^2 + hzz^2 + 2 hxz^2] per level */
  varS: number[];
  varH: number[];
}

/**
 * One band baked: a Gaussian random field over its annulus of wavenumbers (spectrum k^-4, the short waves' saturation
 * range, times a mild spread round the wind), every cell of the annulus a wave of its own (some thousands, so no
 * lattice), by inverse FFT on the CPU; its slopes and Hessian scaled so the slope variance is `mss`; and a box mip chain
 * with each level's variance (what a footprint keeps).
 */
function bake(band: (typeof BANDS)[number], mss: number, wind: number, seed: number): Baked {
  const { n, tile, lo, hi } = band;
  const { gauss } = seeded(seed);
  const N2 = n * n;
  const Ar = new Float64Array(N2);
  const Ai = new Float64Array(N2);
  const kLo = (2 * Math.PI) / hi;
  const kHi = (2 * Math.PI) / lo;
  for (let j = 0; j < n; j++) {
    const mz = j < n / 2 ? j : j - n;
    for (let i = 0; i < n; i++) {
      const mx = i < n / 2 ? i : i - n;
      const kx = (2 * Math.PI * mx) / tile;
      const kz = (2 * Math.PI * mz) / tile;
      const k = Math.hypot(kx, kz);
      if (k < kLo || k > kHi) continue;
      const th = Math.atan2(kz, kx);
      const amp = Math.sqrt(Math.pow(k, -4) * (1 + ANISO * Math.cos(2 * (th - wind))));
      Ar[j * n + i] = gauss() * amp;
      Ai[j * n + i] = gauss() * amp;
    }
  }
  // Hermitian, so every field below is real: A(m) = conj(A(-m))
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const p = j * n + i;
      const q = ((n - j) % n) * n + ((n - i) % n);
      if (q <= p) continue;
      const r = (Ar[p] + Ar[q]) / 2;
      const m = (Ai[p] - Ai[q]) / 2;
      Ar[p] = r;
      Ai[p] = m;
      Ar[q] = r;
      Ai[q] = -m;
    }
  const field = (f: (kx: number, kz: number) => [number, number]): [Float64Array, Float64Array] => {
    // spectrum A times a complex factor, inverse transformed
    const re = new Float64Array(N2);
    const im = new Float64Array(N2);
    for (let j = 0; j < n; j++) {
      const mz = j < n / 2 ? j : j - n;
      for (let i = 0; i < n; i++) {
        const p = j * n + i;
        if (Ar[p] === 0 && Ai[p] === 0) continue;
        const mx = i < n / 2 ? i : i - n;
        const [fr, fi] = f((2 * Math.PI * mx) / tile, (2 * Math.PI * mz) / tile);
        re[p] = Ar[p] * fr - Ai[p] * fi;
        im[p] = Ar[p] * fi + Ai[p] * fr;
      }
    }
    fft2(re, im, n);
    return [re, im];
  };
  // (dh/dx + i dh/dz): i kx A + i (i kz A); (hxx + i hzz): -kx^2 A - i kz^2 A; hxz: -kx kz A
  const [sx, sz] = field((kx, kz) => [-kz, kx]);
  const [hxx, hzz] = field((kx, kz) => [-kx * kx, -kz * kz]);
  const [hxz] = field((kx, kz) => [-kx * kz, 0]);
  let v = 0;
  for (let p = 0; p < N2; p++) v += sx[p] * sx[p] + sz[p] * sz[p];
  const g = Math.sqrt(mss / Math.max(v / N2, 1e-30));
  const s0 = new Float32Array(N2 * 2);
  const h0 = new Float32Array(N2 * 4);
  for (let p = 0; p < N2; p++) {
    s0[2 * p] = sx[p] * g;
    s0[2 * p + 1] = sz[p] * g;
    h0[4 * p] = hxx[p] * g;
    h0[4 * p + 1] = hzz[p] * g;
    h0[4 * p + 2] = hxz[p] * g;
  }
  const slope = [s0];
  const hess = [h0];
  for (let w = n >> 1; w >= 1; w >>= 1) {
    const ps = slope[slope.length - 1];
    const ph = hess[hess.length - 1];
    const W = w * 2;
    const s = new Float32Array(w * w * 2);
    const h = new Float32Array(w * w * 4);
    for (let j = 0; j < w; j++)
      for (let i = 0; i < w; i++) {
        const a = (2 * j * W + 2 * i);
        const b = a + 1;
        const c = a + W;
        const d = c + 1;
        for (let ch = 0; ch < 2; ch++) s[2 * (j * w + i) + ch] = (ps[2 * a + ch] + ps[2 * b + ch] + ps[2 * c + ch] + ps[2 * d + ch]) / 4;
        for (let ch = 0; ch < 3; ch++) h[4 * (j * w + i) + ch] = (ph[4 * a + ch] + ph[4 * b + ch] + ph[4 * c + ch] + ph[4 * d + ch]) / 4;
      }
    slope.push(s);
    hess.push(h);
  }
  // each level's variance as the sampler reads it: bilinear at random places (bilinear filtering takes a share of
  // the variance of waves near a level's shortest; a variance over the texels alone overstated what a pixel holds,
  // and the caustic's mean with it: the bed came out a fifth darker on the whole)
  const { rnd } = seeded(seed + 7);
  const READS = 4096;
  const varS: number[] = [];
  const varH: number[] = [];
  const o2 = [0, 0];
  const o3 = [0, 0, 0];
  slope.forEach((sl, l) => {
    const w = n >> l;
    let ts = 0;
    let th = 0;
    for (let r = 0; r < READS; r++) {
      const u = rnd();
      const v = rnd();
      bilinear(sl, w, 2, u, v, o2);
      bilinear(hess[l], w, 4, u, v, o3);
      ts += o2[0] * o2[0] + o2[1] * o2[1];
      th += o3[0] * o3[0] + o3[1] * o3[1] + 2 * o3[2] * o3[2];
    }
    varS.push(ts / READS);
    varH.push(th / READS);
  });
  return { slope, hess, varS, varH };
}

/** The bands' sampler anisotropy (lab: ?nearaniso=n on /lab/ pages). */
const ANISOTROPY = ((): number => {
  if (typeof window === "undefined" || !/\/lab\//.test(window.location?.pathname ?? "")) return 8;
  const q = Number(new URLSearchParams(window.location.search).get("nearaniso"));
  return q >= 1 && q <= 16 ? q : 8;
})();

/** A baked band's levels as a half-float texture that repeats (the mips are the box chain above). */
function textureOf(levels: Float32Array[], n: number, channels: 2 | 4, name: string): DataTexture {
  const half = levels.map((l) => {
    const o = new Uint16Array(l.length);
    for (let q = 0; q < l.length; q++) o[q] = DataUtils.toHalfFloat(l[q]);
    return o;
  });
  const fmt = channels === 2 ? RGFormat : RGBAFormat;
  const t = new DataTexture(half[0], n, n, fmt, HalfFloatType);
  t.mipmaps = half.map((data, i) => ({ data, width: n >> i, height: n >> i })) as unknown as typeof t.mipmaps;
  t.name = name;
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.anisotropy = ANISOTROPY;
  t.needsUpdate = true;
  return t;
}

/** A variance table over the level (0 to LEVELS - 1) as the sampler's blend of two levels has it: the blend
 *  (1 - t) f_l + t f_l+1 of a field and its own smoothing has the variance (1 - t)^2 V_l + (1 - (1 - t)^2) V_l+1. */
function tableAt(table: TslNode, level: TslNode): TslNode {
  const x: TslNode = clamp(level, 0, LEVELS - 1.001).toVar();
  const q: TslNode = floor(x);
  const lo: TslNode = float(table.element(int(q)) as unknown as TslNode);
  const hi: TslNode = float(table.element(int(q).add(1)) as unknown as TslNode);
  const u: TslNode = float(1).sub(x.sub(q));
  return mix(lo, hi, float(1).sub(u.mul(u)));
}

/**
 * The near ripples for a wind heading (x, z) and each band's slope variance: two baked bands (128 and 256 texels a
 * side), each read twice (COPIES).
 */
export function makeNearRipples(
  heading: [number, number],
  mss: [number, number],
  seed = 7,
): NearRipples {
  const wind = Math.atan2(heading[1], heading[0]);
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const baked = BANDS.map((b, i) => bake(b, mss[i], wind, seed * 31 + i));
  // (lab: the bake's time, ms, on window.__nearBake)
  if (typeof window !== "undefined" && /\/lab\//.test(window.location?.pathname ?? ""))
    (window as unknown as { __nearBake: number }).__nearBake = performance.now() - t0;
  const slopeMaps = baked.map((b, i) => textureOf(b.slope, BANDS[i].n, 2, `near ripples ${i} slope`));
  const slopeTex = slopeMaps.map((t) => texture(t));
  const hessTex = baked.map((b, i) => texture(textureOf(b.hess, BANDS[i].n, 4, `near ripples ${i} hessian`)));
  const pad = (a: number[]): number[] => Array.from({ length: LEVELS }, (_, i) => a[Math.min(i, a.length - 1)]);
  // what a level loses of the slope variance, and keeps of the Hessian's
  const uLost = baked.map((b, i) => uniformArray(pad(b.varS.map((v) => Math.max(mss[i] - v, 0))), 'float'));
  const uHeld = baked.map((b) => uniformArray(pad(b.varH), 'float'));

  // each copy's turn and the uniform that carries its drift (texture units)
  const copies = BANDS.map((b, bi) =>
    COPIES.map((c) => {
      const turn = c.turn + bi * 0.61;
      const drift = wind + c.drift * (bi === 0 ? 1 : -1);
      const at = uniform(new Vector2());
      return {
        cs: Math.cos(turn),
        sn: Math.sin(turn),
        // world metres to texture units
        per: 1 / (b.tile * c.scale),
        scale: c.scale,
        vx: Math.cos(drift) * b.pace * c.pace,
        vz: Math.sin(drift) * b.pace * c.pace,
        at,
      };
    }),
  );
  const update = (t: number): void => {
    copies.forEach((band) =>
      band.forEach((c) => {
        // the copy's field moves by v t in the world: read it at R (x - v t) / (tile scale)
        const x = -(c.cs * c.vx - c.sn * c.vz) * t * c.per;
        const z = -(c.sn * c.vx + c.cs * c.vz) * t * c.per;
        (c.at.value as Vector2).set(x - Math.floor(x), z - Math.floor(z));
      }),
    );
  };
  update(0);
  const on = uniform(1);
  const gate = uniform(1);
  /** lab: 1 skips the slopes' reads, 2 the caustic's (the parts' costs in one page) */
  const part = uniform(0);
  // (lab: window.__near holds on, gate, part and the slope maps (their anisotropy), for one-page timings)
  if (typeof window !== "undefined" && /\/lab\//.test(window.location?.pathname ?? ""))
    (window as unknown as { __near: unknown }).__near = { on, gate, part, slopeMaps };
  /** skip where `x` is under `min`, while the gate is on */
  const held = (x: TslNode, min: number): TslNode => x.greaterThan(min).or(gate.lessThan(0.5));
  type Copy = (typeof copies)[number][number];
  /** the world (x, z) turned into a copy's texture */
  const into = (c: Copy, v: TslNode): TslNode =>
    vec2(v.x.mul(c.cs).sub(v.y.mul(c.sn)), v.x.mul(c.sn).add(v.y.mul(c.cs))).mul(c.per);
  /** a slope read in a copy's frame turned back to the world's */
  const outOf = (c: Copy, s: TslNode): TslNode =>
    vec2(s.x.mul(c.cs).add(s.y.mul(c.sn)), s.y.mul(c.cs).sub(s.x.mul(c.sn)));
  /** a Hessian (xx, zz, xz) read in a copy's frame turned back to the world's (R^T H R), and divided by its scale */
  const hessOutOf = (c: Copy, h: TslNode): TslNode => {
    const C = c.cs;
    const S = c.sn;
    const xx: TslNode = h.x.mul(C * C).add(h.y.mul(S * S)).add(h.z.mul(2 * C * S));
    const zz: TslNode = h.x.mul(S * S).add(h.y.mul(C * C)).sub(h.z.mul(2 * C * S));
    const xz: TslNode = h.y.sub(h.x).mul(C * S).add(h.z.mul(C * C - S * S));
    return vec3(xx, zz, xz).div(c.scale);
  };
  /** the level a footprint of `foot` metres reads at in band b (copy 1's texels; copy 2's are within half a level) */
  const levelOf = (b: number, foot: TslNode): TslNode =>
    log2(max(foot.mul(BIAS * BANDS[b].n / BANDS[b].tile), 1e-6));

  const slope = (
    xz: TslNode,
    foot: TslNode,
    long: TslNode,
    gx: TslNode,
    gy: TslNode,
    amp?: TslNode,
  ): { slope: TslNode; lost: TslNode } => {
    const r: TslNode = Fn(() => {
      const sxz: TslNode = vec2(0, 0).toVar();
      const lost: TslNode = float(0).toVar();
      [0, 1].forEach((b) => {
        const weight: TslNode = b === 1 ? long : float(1);
        const bandLost: TslNode = weight.mul(weight).mul(mss[b]).toVar();
        // (read only where the pixel holds some of the band: past a footprint of the longest wave over 2 BIAS its
        // mips hold under a fifth of it)
        let read: TslNode = foot.lessThan(BANDS[b].hi / (2 * BIAS)).and(on.greaterThan(0.5)).and(part.notEqual(1));
        if (b === 1) read = read.and(held(weight, LONG_MIN));
        if (amp) read = read.and(held(amp, AMP_MIN));
        If(read, () => {
          let s: TslNode = vec2(0, 0);
          for (const c of copies[b]) {
            const v: TslNode = slopeTex[b]
              .sample(into(c, xz).add(c.at))
              .grad(into(c, gx).mul(BIAS), into(c, gy).mul(BIAS)).xy;
            s = s.add(outOf(c, v));
          }
          sxz.addAssign(s.mul(weight.mul(Math.SQRT1_2)));
          bandLost.assign(weight.mul(weight).mul(tableAt(uLost[b], levelOf(b, foot))));
        });
        lost.addAssign(bandLost);
      });
      return vec3(sxz, lost);
    })().toVar();
    return { slope: r.xy, lost: r.z };
  };

  // ---- the caustic's mean over the sea for each strength x = a sigma_H: MEAN_READS places of the four copies'
  // summed Hessian (both bands whole), 1 / max(|J|, FOCUS_FLOOR) averaged
  const { rnd } = seeded(seed + 101);
  const readH = (b: number, c: Copy, x: number, z: number): [number, number, number] => {
    const { n, tile } = BANDS[b];
    const u = ((c.cs * x - c.sn * z) / (tile * c.scale)) * n;
    const w = ((c.sn * x + c.cs * z) / (tile * c.scale)) * n;
    const o = [0, 0, 0];
    bilinear(baked[b].hess[0], n, 4, u / n - Math.floor(u / n), w / n - Math.floor(w / n), o);
    const [X, Y, Z] = o;
    const C = c.cs;
    const S = c.sn;
    return [
      (X * C * C + Y * S * S + 2 * Z * C * S) / c.scale,
      (X * S * S + Y * C * C - 2 * Z * C * S) / c.scale,
      ((Y - X) * C * S + Z * (C * C - S * S)) / c.scale,
    ];
  };
  const hs: [number, number, number][] = [];
  let sigma2 = 0;
  for (let r = 0; r < MEAN_READS; r++) {
    const x = rnd() * 64;
    const z = rnd() * 64;
    let hxx = 0;
    let hzz = 0;
    let hxz = 0;
    for (let b = 0; b < 2; b++)
      for (const c of copies[b]) {
        const [a1, a2, a3] = readH(b, c, x, z);
        hxx += a1 * Math.SQRT1_2;
        hzz += a2 * Math.SQRT1_2;
        hxz += a3 * Math.SQRT1_2;
      }
    hs.push([hxx, hzz, hxz]);
    sigma2 += hxx * hxx + hzz * hzz + 2 * hxz * hxz;
  }
  const sigma = Math.sqrt(sigma2 / MEAN_READS);
  const means: number[] = [];
  for (let q = 0; q < MEAN_N; q++) {
    const a = ((q / (MEAN_N - 1)) * MEAN_MAX) / sigma;
    let sum = 0;
    for (const [hxx, hzz, hxz] of hs) {
      const J = (1 + a * hxx) * (1 + a * hzz) - a * a * hxz * hxz;
      sum += 1 / Math.max(Math.abs(J), FOCUS_FLOOR);
    }
    means.push(sum / hs.length);
  }
  const uMean = uniformArray(means, 'float');

  const caustic = (
    xz: TslNode,
    footAt: TslNode,
    path: TslNode,
    amp: TslNode,
    long: TslNode,
  ): TslNode => {
    // the sun's own width (0.53 degrees, 0.0069 rad once refracted) blurs the net on the bed by path * 0.0069: a wave
    // whose lines that blurs away gives the bed only its mean, as one under the pixel does
    return Fn(() => {
      const foot: TslNode = max(footAt, path.mul(SUN_WIDTH)).toVar();
      const out: TslNode = float(1).toVar();
      // (the long band only where its weight holds; with neither band read, H = 0 and the answer is 1, as out's)
      const longRead: TslNode = held(long, LONG_MIN);
      If(
        foot
          .lessThan(BANDS[0].hi / (2 * BIAS))
          .or(foot.lessThan(BANDS[1].hi / (2 * BIAS)).and(longRead))
          .and(amp.greaterThan(1e-3))
          .and(on.greaterThan(0.5))
          .and(part.notEqual(2)),
        () => {
          const H: TslNode = vec3(0, 0, 0).toVar();
          const held: TslNode = float(0).toVar();
          [1, 0].forEach((b) => {
            const weight: TslNode = b === 1 ? long : float(1);
            If(b === 1 ? foot.lessThan(BANDS[b].hi / (2 * BIAS)).and(longRead) : foot.lessThan(BANDS[b].hi / (2 * BIAS)), () => {
              const level: TslNode = levelOf(b, foot).toVar();
              let h: TslNode = vec3(0, 0, 0);
              let v2: TslNode = float(0);
              for (const c of copies[b]) {
                const lc: TslNode = max(level.sub(Math.log2(c.scale)), 0);
                const v: TslNode = hessTex[b].sample(into(c, xz).add(c.at)).level(lc).xyz;
                h = h.add(hessOutOf(c, v));
                // (each copy's own level; its Hessian is 1 / scale the texture's)
                v2 = v2.add(tableAt(uHeld[b], lc).mul(0.5 / (c.scale * c.scale)));
              }
              H.addAssign(h.mul(weight.mul(Math.SQRT1_2)));
              held.addAssign(weight.mul(weight).mul(v2));
            });
          });
          const a: TslNode = path
            .mul(1 - 1 / INDEX)
            .mul(amp)
            .toVar();
          const J: TslNode = float(1)
            .add(a.mul(H.x))
            .mul(float(1).add(a.mul(H.y)))
            .sub(a.mul(a).mul(H.z).mul(H.z));
          const I: TslNode = float(1).div(max(abs(J), FOCUS_FLOOR));
          // the mean at this strength, as the kept waves have it (their Hessian's rms)
          const x: TslNode = clamp(
            a.mul(sqrt(held)).mul((MEAN_N - 1) / MEAN_MAX),
            0,
            MEAN_N - 1.001,
          ).toVar();
          const q: TslNode = floor(x);
          const lo: TslNode = float(
            uMean.element(int(q)) as unknown as TslNode,
          );
          const hi: TslNode = float(
            uMean.element(int(q).add(1)) as unknown as TslNode,
          );
          out.assign(I.div(mix(lo, hi, x.sub(q))));
        },
      );
      return out;
    })();
  };

  return { mss, update, on, gate, slope, caustic };
}
