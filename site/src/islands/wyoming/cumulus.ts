// Wyoming island, the river bend (?cut=bend): THE CUMULUS of 8 August 2025 at 16:08 MDT, as a computed sky.
//
// THE RECORD. His cover ("The river bend under the range") has a deep blue sky with scattered fair-weather cumulus:
// white sunlit tops, flat grey-blue bases, small to medium, more toward the top of his frame, smaller and flatter
// toward the horizon. The Jackson Hole airport's observations that afternoon (KJAC, 30 km south; Iowa Environmental
// Mesonet's ASOS archive, pipeline/terrain_cache/source/wyoming-bend/kjac-metar-2025-08-08.csv): 21:56Z FEW090, 22:56Z
// SCT090 (his minute is 22:08Z), 20 C over -2 C. So the bases stand 9,000 ft over the field (1,966 m): 4,709 m,
// which is 2,628 m over the gate (`base`); the lifting condensation level from 20 over -2 (Espy, 125 m a degree)
// is 2,750 m over the field, the same. Few to scattered: 0.14 of the sky in plan (`cover`), which gives his frame's
// share at his pose: 0.19 of its sky pixels cloud over 3 degrees in his frame, 0.18 in ours (both measured alike). The wind that moves them is the record's
// (bend.json: the 10 m wind of the ECMWF IFS analysis, 3.06 m/s from 291, MODELLED; the wind at the bases is not
// on record).
//
// WHAT IS DRAWN. Each cloud is a small solid, not a picture: a flat base at its height (lumpy at the lobes' scale,
// its lip rounded) and a domed top built from six spheres (three caps along its long axis, the tallest one at random,
// and three towers on them), two and a half to five times as wide as it is tall, as his frame's. Its surface is the
// spheres carved in by a tiling billow noise (rounded Worley lobes, two octaves, baked at load: a dome on each cell,
// a sharp crease where cells meet), so its edge is a cauliflower at any distance; it only carves, so no piece floats
// off and no hole opens in a top. Its layout is drawn once at load from the record's numbers, seeded: radii from 240
// to 1,500 m (a power law, many small, few large), long axes near the wind, in loose clusters; 48 km square and
// repeating, every cloud within 90 km of the camera drawn.
//
// HOW. Each cloud is an instance of a box drawn into its own pass (a target the size of the window, or `scale` of
// it), farthest first, and the sky mesh behind the world reads that pass at its pixel (bend.ts). In the box the
// pixel's ray is traced: empty air skipped by the spheres' distance, then steps of a third of the carved surface's
// distance (the billows' slope reaches three; longer steps jumped lobes and left cracks), then short steps through a
// soft edge (18 m, or a pixel and a half far off). THE LIGHT at each step (round three, builder K2): the sun's path
// is the cloud's bulk (chords through its spheres shrunk by the billows' mean carve, so a lobe that stands out of
// them is in the sun and a crease is not) plus two looks toward the sun through the lobed surface, a lobe's length
// and a cloud's, so each lobe is lit on its sun side and shaded on the side away; three scattering octaves
// (Wrenninge), the first with a little of a two-lobed phase (an opaque cloud's sunlit face is near isotropic; the
// forward lobe makes the silver edges toward the sun); the sky's own light less toward the base and in the creases.
// So a top facing the sun is white, a lobe's far side and the base the shade's grey-blue. Anchored as shown, sRGB,
// read off his frame: the brightest tenth of his cloud pixels 226,234,239, the middle 192,205,217, the darkest tenth
// 152,166,183 (at his pose this gives 226,235,242; 205,218,230; 154,170,190). Far clouds go into the sky behind them
// (alpha by exp(-d / vis): what a cloud hides is the far sky, what it adds is its light through the air), and the
// earth's curve (with refraction, as far.ts) lowers them, so toward the horizon they crowd smaller and flatter.
//
// THEIR SHADOWS. The sun's share at any real point (`hour.deck`, the term the ground and the range already read) is
// one lookup: along the sun to the bases' height, into a map of the layout baked at load (each texel the sun's
// chords through every sphere over it), moved by the same wind. So a shadow drifts over the sage, the river and the
// range with its cloud.
//
// COST. Only the pixels the boxes cover are traced, at most 40 steps each, early out once opaque. Round three, builder C
// (the bend's first view, 4000 x 2400, GPU timestamps of this pass: 5.5 ms before): the trace starts where the ray
// meets the spheres grown by the billows' reach (empty air in the box was 39% of the steps), the fine octave is looked
// up only near the surface, and the light is worked out once a pixel, at the mean of the points its light comes from
// (it was 42% of the pass at every step inside) - together 2.9 ms, the colours at his pose within 2 levels.
// Switches (bend.ts): &sky=deck the 11 August deck instead; &cloudScale= the pass's scale; &cloudSteps=; &cu_<name>=
// any number of CUMULUS;
// &rays=1 the 11 August shafts over this sky (his cover has none).
import {
  BoxGeometry,
  ClampToEdgeWrapping,
  Color,
  CustomBlending,
  Data3DTexture,
  DataTexture,
  DataUtils,
  DynamicDrawUsage,
  FloatType,
  FrontSide,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  RepeatWrapping,
  RGBAFormat,
  RenderTarget,
  Scene,
  UnsignedByteType,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import * as TSL from 'three/tsl';
import { beforeToneMapping } from '../renderer';
import type { Air, AirUniforms } from './air';
import type { DeckClouds } from './clouds';
import { makeShafts } from './shafts';
import type { Hour } from './sky';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { Break, Fn, If, Loop, abs, attribute, dot, exp, float, fract, int, ivec2, length, max, min, mix, normalize, positionWorld, round, screenUV, smoothstep, sqrt, texture, texture3D, textureLoad, uniform, vec2, vec3, vec4 } = TSL as any;
type N = any;
type RGB = [number, number, number];

export interface CumulusParams {
  /** The bases' height, metres over the gate, and how much one cloud's base differs from another's. */
  base: number;
  baseJitter: number;
  /** The layout's side (it repeats), metres; its middle (east, north): the slab's. */
  tile: number;
  centre: [number, number];
  /** The plan cover the layout is drawn to, and its clouds' base radii, metres. */
  cover: number;
  rMin: number;
  rMax: number;
  /** Clouds drawn within `reach` metres of the camera, faded out from `fadeFrom`; the air's visibility for them. */
  reach: number;
  fadeFrom: number;
  vis: number;
  /** Where the wind carries them, metres a second (east, north). */
  wind: [number, number];
  seed: number;
  /** As shown, sRGB: a sunlit top, and a base in the shade. */
  lit: RGB;
  shade: RGB;
  /** The sun's light that comes through a sunlit cloud's own surface, and what the sky gives its shade. */
  sunGain: number;
  skyGain: number;
  /** Extinction inside a cloud (1/m), for the eye and for the sun's light; the ground's shadow takes its own. */
  sigma: number;
  sigmaSun: number;
  sigmaShadow: number;
  /** The overcast's light from above on the ground (per unit of the sun's luminance), and the engine's fill kept. */
  overcast: number;
  fill: number;
  /** The noise's displacement of the surface (metres): the billows (plus billowK of the cloud's height), the fine edge. */
  billow: number;
  billowK: number;
  fine: number;
  /** The pass's scale of the window, and the trace's most steps. */
  scale: number;
  steps: number;
  /** The soft edge near (metres); how much of the first octave's light follows the phase (0 isotropic); the cloud's
   *  bulk in the sun's path (the shrunk spheres' chords); the sky's light at the base and at the top, and the creases'
   *  share of it taken away. */
  edge: number;
  /** The share of the carved surface's distance taken as a step outside it. */
  lip: number;
  /** The second and third scattering octaves: weight (a) and the share of the optical depth they see (b). */
  ms2a: number;
  ms2b: number;
  ms3a: number;
  ms3b: number;
  phaseK: number;
  macroK: number;
  ambBase: number;
  ambTop: number;
  cavity: number;
  /** The base's lumps (a share of the billows' depth) and its ragged metres (0 and 0: flat, and about 8% fewer steps). */
  baseLump: number;
  baseRag: number;
  /** For finding the cost: 1 the pass shows its steps (red: over 24, green: outside the surface, blue: inside), 2 the
   *  light not worked out, 3 the step counts for probe(). */
  debug: number;
}

export const CUMULUS: CumulusParams = {
  base: 2628,
  baseJitter: 35,
  tile: 48000,
  centre: [-1780, 1430],
  cover: 0.14,
  rMin: 240,
  rMax: 1500,
  reach: 90000,
  fadeFrom: 62000,
  vis: 160000,
  wind: [3.056 * 0.934008, 3.056 * -0.357253],
  seed: 808,
  lit: [232, 238, 243],
  shade: [150, 163, 183],
  sunGain: 0.8,
  skyGain: 1.0,
  sigma: 0.06,
  sigmaSun: 0.035,
  sigmaShadow: 0.008,
  overcast: 0.03,
  fill: 1.0,
  billow: 70,
  billowK: 0.32,
  fine: 50,
  scale: 1,
  steps: 40,
  edge: 18,
  lip: 0.33,
  ms2a: 0.35,
  ms2b: 0.5,
  ms3a: 0.12,
  ms3b: 0.25,
  phaseK: 0.4,
  macroK: 1,
  ambBase: 0.7,
  ambTop: 0.88,
  cavity: 0.35,
  baseLump: 0.25,
  baseRag: 16,
  debug: 0,
};

/** One cloud of the layout (tile metres, east and north from the tile's west and south edges). */
interface Cloud {
  x: number;
  y: number;
  base: number;
  /** The box's half sizes along its long and short axes and its top over the base (noise margin included). */
  hx: number;
  hy: number;
  top: number;
  /** The long axis's bearing from east, anticlockwise (radians); the billows' displacement (metres). */
  theta: number;
  amp: number;
  /** Five spheres in the cloud's own frame (x along the long axis, y across, z up from the base): x, y, z, r. */
  puffs: [number, number, number, number][];
}

const PUFFS = 6;
const NOISE = 32;
/** The billow noise's period (metres) for the billows; the fine octave reads it at four times the frequency. */
const NOISE_M = 1400;

export interface Cumulus {
  kind: 'cumulus';
  params: CumulusParams;
  clouds: Cloud[];
  /** The clear sky between the clouds (valley.ts makeBendSky), real-space direction. */
  clear: (dir: N) => N;
  /** The pass at this pixel: premultiplied rgb and cover. */
  screen: N;
  /** The sun's share at a real point (east, north, up), on the CPU, at island time t. */
  share: (e: number, n: number, up: number, t: number) => number;
  /** This make's Hour (sky.ts makeHour hands it over): one for each set of ground uniforms that reads it. */
  hour: (U: AirUniforms, air: Air) => Hour;
  /** Island time t: the drift. */
  update: (t: number) => void;
  /** Draw the pass for this frame's camera (call after the camera has moved, before the frame is drawn). */
  render: (renderer: WebGPURenderer, camera: PerspectiveCamera) => void;
  /** (the Wyoming room's sundown, November 6, 2026) read-only, for a pass laid over the frame: this frame's pass (its
   *  texture: premultiplied light and cover, scene-linear, the window's size times `scale`) and the two colours its
   *  light is made of (light = lit x the sun's share + shade x the sky's), so the cover is exact and the light can be
   *  split into the sun's part and the sky's. Nothing here changes what the island draws. */
  pass: () => { texture: RenderTarget['texture']; lit: [number, number, number]; shade: [number, number, number] };
  stats: () => Record<string, number>;
  /** (&cu_debug=3) the pass's step counts summed over the window: all, inside, outside, pixels over 24 and 32. */
  probe: (renderer: WebGPURenderer) => Promise<Record<string, number>>;
  dispose: () => void;
}

export interface CumulusOptions {
  /** Toward the sun, real space (east, north, up), unit. */
  sun: [number, number, number];
  /** The world's origin in the gate's frame: world x = north - n0, y = up, z = east - e0. */
  e0: number;
  n0: number;
  /** The clear sky (valley.ts makeBendSky). */
  clear: (dir: N) => N;
  /** The 11 August deck, for its shafts only (&rays=1). */
  rays?: DeckClouds | null;
}

// ---- seeded numbers
const rng = (seed: number): (() => number) => {
  let s = (seed * 2654435761) | 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
};
const hash3 = (i: number, j: number, k: number, s: number): number => {
  let x = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683) + Math.imul(s, 1442695041)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/** The layout: clouds drawn to the plan cover, in loose clusters, long axes near the wind. */
function layout(p: CumulusParams): Cloud[] {
  const r = rng(p.seed);
  const T = p.tile;
  const a = 1.35;
  const k0 = Math.pow(p.rMin, 1 - a);
  const k1 = Math.pow(p.rMax, 1 - a);
  const radius = (): number => Math.pow(k0 + r() * (k1 - k0), 1 / (1 - a));
  // the clusters: a smooth field over the tile (wrapped), clouds kept where it is high more often
  const lumps: { x: number; y: number; s: number }[] = [];
  for (let i = 0; i < 26; i++) lumps.push({ x: r() * T, y: r() * T, s: 3000 + r() * 6000 });
  const cluster = (x: number, y: number): number => {
    let v = 0;
    for (const l of lumps) {
      const dx = ((x - l.x + 1.5 * T) % T) - T / 2;
      const dy = ((y - l.y + 1.5 * T) % T) - T / 2;
      v += Math.exp(-(dx * dx + dy * dy) / (l.s * l.s));
    }
    return Math.min(1, v);
  };
  const windTheta = Math.atan2(p.wind[1], p.wind[0]);
  const want = p.cover * T * T;
  let area = 0;
  const out: Cloud[] = [];
  const near = (x: number, y: number, rr: number): boolean =>
    out.some((c) => {
      const dx = ((x - c.x + 1.5 * T) % T) - T / 2;
      const dy = ((y - c.y + 1.5 * T) % T) - T / 2;
      return Math.hypot(dx, dy) < 0.85 * (rr + Math.max(c.hx, c.hy) - 120);
    });
  for (let tries = 0; tries < 60000 && area < want; tries++) {
    const x = r() * T;
    const y = r() * T;
    if (r() > 0.25 + 0.75 * cluster(x, y)) continue;
    const rr = radius();
    if (near(x, y, rr)) continue;
    const c = cloudAt(x, y, rr, windTheta, p, r);
    out.push(c);
    // (the cover a cloud gives in plan: its caps' footprints, about its ellipse)
    area += Math.PI * rr * rr * 0.85;
  }
  return out;
}

/** One cloud: three caps along its long axis (the tallest at random), three towers on them, and its box. */
function cloudAt(x: number, y: number, rr: number, windTheta: number, p: CumulusParams, r: () => number): Cloud {
  const e = 1 + 1.3 * r() * r();
  const rx = rr * Math.sqrt(e);
  const ry = rr / Math.sqrt(e);
  // humilis to mediocris, as his frame's: two and a half to five times as wide as they are tall
  const H = Math.min(1250, Math.max(100, rr * (0.42 + 0.45 * r())));
  const puffs: [number, number, number, number][] = [];
  const cap = (cx: number, cy: number, foot: number, h: number): void => {
    const z = (h * h - foot * foot) / (2 * h);
    puffs.push([cx, cy, z, h - z]);
  };
  const spread = Math.max(rx - ry * 0.75, 0.3 * rx);
  const order = [0, 1, 2].sort(() => r() - 0.5);
  const hs = [0.8 + 0.12 * r(), 0.5 + 0.2 * r(), 0.45 + 0.2 * r()];
  const fs = [1.0, 0.75 + 0.15 * r(), 0.7 + 0.15 * r()];
  const caps: [number, number, number][] = [];
  for (let j = 0; j < 3; j++) {
    const which = order[j];
    const cx = (j - 1) * spread * (0.75 + 0.5 * r());
    const cy = (r() - 0.5) * 0.45 * ry;
    cap(cx, cy, ry * fs[which] * (0.85 + 0.25 * r()), H * hs[which]);
    caps.push([cx, cy, H * hs[which]]);
  }
  // the towers: on the caps' tops, off their middles, the tallest reaching the cloud's top
  for (let j = 0; j < 3; j++) {
    const on = caps[Math.floor(r() * 3)];
    const rho = H * (0.22 + 0.2 * r());
    const top = j === 0 ? H : H * (0.7 + 0.3 * r());
    const z = Math.max(rho * 0.3, top - rho);
    puffs.push([on[0] + (r() - 0.5) * 0.7 * spread, on[1] + (r() - 0.5) * 0.5 * ry, z, rho]);
  }
  // the billows only carve (surface.ts below: the spheres' surface moved in by up to 0.9 of `amp` where the noise is
  // low, out by a tenth where it is high), so the spheres are grown by a third of it first and the box holds a tenth more
  const amp = p.billow + p.billowK * H;
  for (const q of puffs) q[3] += 0.35 * amp;
  const margin = 0.12 * amp + 20;
  let hx = 0;
  let hy = 0;
  let top = 0;
  for (const [px, py, pz, pr] of puffs) {
    const wide = pz >= 0 ? pr : Math.sqrt(Math.max(0, pr * pr - pz * pz));
    hx = Math.max(hx, Math.abs(px) + wide);
    hy = Math.max(hy, Math.abs(py) + wide);
    top = Math.max(top, pz + pr);
  }
  const theta = windTheta + (r() - 0.5) * 1.2;
  return { x, y, base: p.base + (r() - 0.5) * 2 * p.baseJitter, hx: hx + margin, hy: hy + margin, top: top + margin, amp, theta, puffs };
}

/** A tiling billow noise: R the billows (Worley cells 4, 8, 16 over the period), G finer (8, 16, 32); 0 to 1. */
function billowNoise(seed: number): Data3DTexture {
  const n = NOISE;
  const data = new Uint8Array(n * n * n * 4);
  const octave = (cells: number, s: number): Float32Array => {
    const out = new Float32Array(n * n * n);
    const pts = new Float32Array(cells * cells * cells * 3);
    for (let k = 0; k < cells; k++)
      for (let j = 0; j < cells; j++)
        for (let i = 0; i < cells; i++) {
          const q = ((k * cells + j) * cells + i) * 3;
          pts[q] = i + hash3(i, j, k, s);
          pts[q + 1] = j + hash3(i, j, k, s + 1);
          pts[q + 2] = k + hash3(i, j, k, s + 2);
        }
    const per = cells / n;
    for (let z = 0; z < n; z++)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const px = (x + 0.5) * per;
          const py = (y + 0.5) * per;
          const pz = (z + 0.5) * per;
          const ci = Math.floor(px);
          const cj = Math.floor(py);
          const ck = Math.floor(pz);
          let best = 9;
          for (let dk = -1; dk <= 1; dk++)
            for (let dj = -1; dj <= 1; dj++)
              for (let di = -1; di <= 1; di++) {
                const ii = ci + di;
                const jj = cj + dj;
                const kk = ck + dk;
                const wi = ((ii % cells) + cells) % cells;
                const wj = ((jj % cells) + cells) % cells;
                const wk = ((kk % cells) + cells) % cells;
                const q = ((wk * cells + wj) * cells + wi) * 3;
                const fx = pts[q] + (ii - wi) - px;
                const fy = pts[q + 1] + (jj - wj) - py;
                const fz = pts[q + 2] + (kk - wk) - pz;
                const d = fx * fx + fy * fy + fz * fz;
                if (d < best) best = d;
              }
          // a rounded lobe on each cell (1 - F1 squared: a dome, not a cone), sharp creases where cells meet
          out[(z * n + y) * n + x] = 1 - Math.min(1, best / 0.81);
        }
    return out;
  };
  const a4 = octave(4, seed);
  const a8 = octave(8, seed + 10);
  const a16 = octave(16, seed + 20);
  const a32 = octave(32, seed + 30);
  for (let q = 0; q < n * n * n; q++) {
    const lo = 0.55 * a4[q] + 0.3 * a8[q] + 0.15 * a16[q];
    const hi = 0.55 * a8[q] + 0.3 * a16[q] + 0.15 * a32[q];
    data[q * 4] = Math.round(255 * Math.min(1, Math.max(0, lo)));
    data[q * 4 + 1] = Math.round(255 * Math.min(1, Math.max(0, hi)));
    data[q * 4 + 3] = 255;
  }
  const t = new Data3DTexture(data, n, n, n);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.name = 'wyoming cumulus billows';
  t.needsUpdate = true;
  return t;
}

/** The chord along the unit L from the point p (relative to a sphere's centre w = c - p) inside the sphere (c, r). */
const chord = (wx: number, wy: number, wz: number, L: number[], rr: number): number => {
  const b = wx * L[0] + wy * L[1] + wz * L[2];
  const d2 = wx * wx + wy * wy + wz * wz - b * b;
  const h2 = rr * rr - d2;
  if (h2 <= 0) return 0;
  const h = Math.sqrt(h2);
  return Math.max(0, b + h - Math.max(b - h, 0));
};

/**
 * The shadow map: over the tile at 62.5 m, for each point of the bases' plane, the sun's share through every
 * sphere above it (R), and the vertical column (G, 0 to 1500 m) the sky's cheap twin reads (reflections).
 */
function shadowMap(clouds: Cloud[], p: CumulusParams, sun: number[]): { tex: DataTexture; share: Float32Array; size: number } {
  const S = 768;
  const cell = p.tile / S;
  const od = new Float32Array(S * S);
  const col = new Float32Array(S * S);
  const run = sun[2] > 0.05 ? 1 / sun[2] : 20;
  for (const c of clouds) {
    const ct = Math.cos(c.theta);
    const st = Math.sin(c.theta);
    // the sun in the cloud's frame
    const L = [ct * sun[0] + st * sun[1], -st * sun[0] + ct * sun[1], sun[2]];
    const reach = Math.max(c.hx, c.hy);
    const lean = c.top * run;
    const x0 = Math.floor((c.x - reach - Math.max(0, sun[0] * lean) - 2 * cell) / cell);
    const x1 = Math.ceil((c.x + reach - Math.min(0, sun[0] * lean) + 2 * cell) / cell);
    const y0 = Math.floor((c.y - reach - Math.max(0, sun[1] * lean) - 2 * cell) / cell);
    const y1 = Math.ceil((c.y + reach - Math.min(0, sun[1] * lean) + 2 * cell) / cell);
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const qx = (i + 0.5) * cell - c.x;
        const qy = (j + 0.5) * cell - c.y;
        const lx = ct * qx + st * qy;
        const ly = -st * qx + ct * qy;
        let sumL = 0;
        let sumV = 0;
        for (const [px, py, pz, pr] of c.puffs) {
          sumL += chord(px - lx, py - ly, pz, L, pr);
          const d2 = (px - lx) ** 2 + (py - ly) ** 2;
          if (d2 < pr * pr) {
            const h = Math.sqrt(pr * pr - d2);
            sumV = Math.max(sumV, Math.max(0, pz + h) - Math.max(0, pz - h));
          }
        }
        if (sumL === 0 && sumV === 0) continue;
        const k = (((j % S) + S) % S) * S + (((i % S) + S) % S);
        od[k] += sumL * 0.8;
        col[k] = Math.max(col[k], sumV);
      }
    }
  }
  const share = new Float32Array(S * S);
  const data = new Uint8Array(S * S * 4);
  // a little soft (a cloud's shadow edge is the sun's half degree over two and a half kilometres, and its frayed edge)
  const soft = new Float32Array(S * S);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      let s = 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) s += od[(((j + dj + S) % S) * S + ((i + di + S) % S))] * (di === 0 && dj === 0 ? 4 : di === 0 || dj === 0 ? 2 : 1);
      soft[j * S + i] = s / 16;
    }
  for (let k = 0; k < S * S; k++) {
    share[k] = Math.exp(-p.sigmaShadow * soft[k]);
    data[k * 4] = Math.round(255 * share[k]);
    data[k * 4 + 1] = Math.round(255 * Math.min(1, col[k] / 1500));
    data[k * 4 + 3] = 255;
  }
  const tex = new DataTexture(data, S, S, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.name = 'wyoming cumulus shadows';
  tex.needsUpdate = true;
  return { tex, share, size: S };
}

export function makeCumulus(o: CumulusOptions, p: CumulusParams = CUMULUS): Cumulus {
  const t0 = performance.now();
  const clouds = layout(p);
  const tLayout = performance.now() - t0;
  const noise = billowNoise(p.seed + 5);
  const tNoise = performance.now() - t0 - tLayout;
  const sun = o.sun;
  const shadow = shadowMap(clouds, p, sun);
  const tShadow = performance.now() - t0 - tLayout - tNoise;
  const w0 = p.centre[0] - p.tile / 2;
  const s0 = p.centre[1] - p.tile / 2;

  // ---- the spheres, a row of six per cloud (x, y, z, r in the cloud's frame), then its billows' displacement
  const RW = PUFFS + 1;
  const pd = new Float32Array(RW * clouds.length * 4);
  clouds.forEach((c, k) => {
    c.puffs.forEach((q, j) => pd.set(q, (k * RW + j) * 4));
    pd.set([c.amp, 0, 0, 0], (k * RW + PUFFS) * 4);
  });
  const puffTex = new DataTexture(pd, RW, clouds.length, RGBAFormat, FloatType);
  puffTex.minFilter = puffTex.magFilter = NearestFilter;
  puffTex.wrapS = puffTex.wrapT = ClampToEdgeWrapping;
  puffTex.generateMipmaps = false;
  puffTex.name = 'wyoming cumulus spheres';
  puffTex.needsUpdate = true;

  // ---- uniforms
  const uDrift = uniform(new Vector2());
  const uShift = uniform(new Vector2());
  const uCam = uniform(new Vector3());
  const uPix = uniform(0.0004);
  const uSun = uniform(new Vector3(...sun));
  const lin = (c: RGB): Vector3 => new Vector3(...beforeToneMapping(c, 1));
  const uLit = uniform(lin(p.lit).sub(lin(p.shade)).multiplyScalar(p.sunGain));
  const uShade = uniform(lin(p.shade).multiplyScalar(p.skyGain));
  const e0 = o.e0;
  const n0 = o.n0;

  // ---- the pass: a box for each cloud near the camera, farthest first
  const MAX = 12000;
  const geo = new InstancedBufferGeometry();
  const box = new BoxGeometry(2, 2, 1);
  box.translate(0, 0, 0.5);
  geo.index = box.index;
  geo.setAttribute('position', box.getAttribute('position'));
  const aA = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  const aB = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  aA.setUsage(DynamicDrawUsage);
  aB.setUsage(DynamicDrawUsage);
  geo.setAttribute('cA', aA);
  geo.setAttribute('cB', aB);
  geo.instanceCount = 0;

  const mat = new MeshBasicNodeMaterial({ side: FrontSide, depthTest: false, depthWrite: false, transparent: true });
  mat.blending = CustomBlending;
  mat.blendSrc = OneFactor;
  mat.blendDst = OneMinusSrcAlphaFactor;
  mat.blendSrcAlpha = OneFactor;
  mat.blendDstAlpha = OneMinusSrcAlphaFactor;
  mat.fog = false;
  mat.toneMapped = false;
  mat.name = 'wyoming cumulus';

  const A = attribute('cA', 'vec4');
  const B = attribute('cB', 'vec4');
  // the cloud's centre now (real: east, north, base), lowered by the earth's curve as seen from the camera
  const cE = A.x.add(uShift.x);
  const cN = A.y.add(uShift.y);
  const dh = length(vec2(cE, cN).sub(uCam.xy));
  const drop = dh.mul(dh).mul(0.87 / 6371000 / 2);
  const centre = vec3(cE, cN, A.z.sub(drop));
  const ct = TSL.cos(B.w);
  const st = TSL.sin(B.w);
  const pl = attribute('position', 'vec3');
  const lx = pl.x.mul(B.x);
  const ly = pl.y.mul(B.y);
  const lz = pl.z.mul(B.z);
  const real = vec3(centre.x.add(lx.mul(ct)).sub(ly.mul(st)), centre.y.add(lx.mul(st)).add(ly.mul(ct)), centre.z.add(lz));
  mat.positionNode = vec3(real.y.sub(n0), real.z, real.x.sub(e0));
  const vCentre = centre.toVarying('cuCentre');
  const vB = B.toVarying('cuB');
  const vId = A.w.toVarying('cuId');

  const steps = p.steps;
  const sigma = p.sigma;
  const sigmaSun = p.sigmaSun;
  const shade = Fn(() => {
    const id = int(round(vId));
    const c0 = vCentre;
    const th = vB.w;
    const cth = TSL.cos(th);
    const sth = TSL.sin(th);
    const rot = (v: N): N => vec3(v.x.mul(cth).add(v.y.mul(sth)), v.y.mul(cth).sub(v.x.mul(sth)), v.z);
    const Pw = positionWorld;
    const Pr = vec3(Pw.z.add(e0), Pw.x.add(n0), Pw.y);
    const V = normalize(Pr.sub(uCam)).toVar();
    const oL = rot(uCam.sub(c0)).toVar();
    const VL = rot(V).toVar();
    const LL = rot(uSun).toVar();
    // the box (x and y within the half sizes, z from the base to the top)
    const safe = (v: N): N => TSL.select(abs(v).lessThan(1e-6), float(1e-6), v);
    const inv = vec3(float(1).div(safe(VL.x)), float(1).div(safe(VL.y)), float(1).div(safe(VL.z)));
    const bmin = vec3(vB.x.negate(), vB.y.negate(), float(0));
    const bmax = vec3(vB.x, vB.y, vB.z);
    const ta = bmin.sub(oL).mul(inv);
    const tb = bmax.sub(oL).mul(inv);
    const tmin = min(ta, tb);
    const tmax = max(ta, tb);
    const tIn = max(max(max(tmin.x, tmin.y), tmin.z), 0).toVar();
    const tOut = min(min(tmax.x, tmax.y), tmax.z).toVar();
    // the spheres, and this cloud's billows
    const S: N[] = [];
    for (let k = 0; k < PUFFS; k++) S.push(textureLoad(puffTex, ivec2(int(k), id)).toVar());
    const amp = textureLoad(puffTex, ivec2(int(PUFFS), id)).x.toVar();
    const Dmax = amp.mul(0.1).add(10).toVar();
    // the trace's span: where the ray is inside the spheres grown by the billows' reach (each sphere's chord, the
    // union's first entry and last exit), within the box; a ray that meets none is done at once (round three,
    // builder C: the empty air the box holds was 39% of the steps)
    const sIn = float(1e9).toVar();
    const sOut = float(-1e9).toVar();
    for (let k = 0; k < PUFFS; k++) {
      const w = oL.sub(S[k].xyz);
      const b = dot(w, VL);
      const rr = S[k].w.add(Dmax);
      const h2 = b.mul(b).sub(dot(w, w).sub(rr.mul(rr)));
      If(h2.greaterThan(0), () => {
        const h = sqrt(h2);
        sIn.assign(min(sIn, b.negate().sub(h)));
        sOut.assign(max(sOut, b.negate().add(h)));
      });
    }
    tIn.assign(max(tIn, sIn));
    tOut.assign(min(tOut, sOut));
    // the noise's own offset for this cloud
    const off = fract(vec3(float(vId).mul(0.6180339), float(vId).mul(0.7548777), float(vId).mul(0.5698403))).mul(7.0).toVar();
    // THE PHASE. A cumulus this size is opaque: what the eye gets from a sunlit face is light scattered many times,
    // near isotropic, with a forward lobe toward the sun (the silver edge) kept small. Three octaves (Wrenninge):
    // the first carries the phase, the later ones less of it.
    const mu = dot(V, uSun).toVar();
    const hg = (g: number): N => float(1 - g * g).div(TSL.pow(max(float(1 + g * g).sub(mu.mul(2 * g)), 1e-4), 1.5));
    const ph0 = hg(0.6).mul(0.7).add(hg(-0.25).mul(0.3)).mul(p.phaseK).add(1 - p.phaseK).toVar();
    const ph1 = hg(0.3).mul(0.5 * p.phaseK).add(1 - 0.5 * p.phaseK).toVar();
    const T = float(1).toVar();
    const acc = vec3(0).toVar();
    const t = tIn.toVar();
    const nAll = float(0).toVar();
    const nIn = float(0).toVar();
    const nSh = float(0).toVar();
    const qL = vec3(0).toVar();
    const DL = float(0).toVar();
    // the edge: as soft as a few metres, or a pixel and a half where the cloud is far; the fine billows fade before
    // they are under two pixels (no crawl in orbit)
    const foot = uPix.mul(tIn).toVar();
    const edge = max(float(p.edge), foot.mul(1.5)).toVar();
    const fineK = float(1).sub(smoothstep(p.fine / 14, p.fine / 5, foot)).toVar();
    const dIn = max(edge.mul(0.6), float(6)).toVar();
    // the looks toward the sun (lobe-sized and cloud-sized), and how far into the spheres the billows carve on average
    const d1 = amp.mul(0.22).add(18).toVar();
    const d2 = amp.mul(0.75).add(40).toVar();
    const shrink = amp.mul(0.45).toVar();
    const haze = exp(tIn.negate().div(p.vis)).mul(float(1).sub(smoothstep(p.fadeFrom, p.reach, length(c0.xy.sub(uCam.xy))))).toVar();
    /** the spheres' distance at a point of the cloud's frame (negative inside) */
    const spheres = (q: N): N => {
      let s: N = float(1e9);
      for (let k = 0; k < PUFFS; k++) s = min(s, length(q.sub(S[k].xyz)).sub(S[k].w));
      return s;
    };
    /** the lobed surface without the fine octave (the looks toward the sun) */
    const lobes = (q: N): N => spheres(q).add(float(0.9).sub(texture3D(noise, q.div(NOISE_M).add(off)).r).mul(amp));
    Loop(steps, () => {
      If(t.greaterThan(tOut).or(T.lessThan(0.012)), () => {
        Break();
      });
      nAll.addAssign(1);
      const q = oL.add(VL.mul(t)).toVar();
      const s = spheres(q).toVar();
      const sd = max(s, q.z.negate()).toVar();
      const step = dIn.toVar();
      If(sd.greaterThan(Dmax), () => {
        // empty air: jump to near the billows' reach
        step.assign(max(sd.sub(Dmax).mul(0.95), dIn));
      }).Else(() => {
        const nz = texture3D(noise, q.div(NOISE_M).add(off)).toVar();
        // how deep the billows carve here: the creases between lobes deep, the lobes' crowns shallow (the fine
        // octave only carves more, so the lobes alone bound the surface from outside: the fine look is taken only
        // where the lobes' surface is within its reach)
        const Dlo = float(0.9).sub(nz.r).mul(amp).toVar();
        // (the base flat over the cloud, but lumpy at the lobes' scale: the lobes hang to the base's height, the
        // creases between stand up to a quarter of the billows' depth)
        const sb = q.z.negate().add(float(1).sub(nz.r).mul(amp).mul(p.baseLump)).sub(nz.g.sub(0.5).mul(p.baseRag)).toVar();
        const D = Dlo.toVar();
        If(max(s.add(Dlo), sb).lessThan(fineK.mul(p.fine).add(dIn)), () => {
          const nf = texture3D(noise, q.div(NOISE_M / 4).add(off.yzx)).g;
          D.addAssign(float(1).sub(nf).mul(p.fine).mul(fineK));
        });
        // the surface: the spheres carved in by the billows (rounded Worley lobes, creases between); the base flat,
        // a little ragged (a smooth maximum: the base's lip rounded over about 40 m, not a shelf)
        const sa = s.add(D);
        const hk = max(float(40).sub(abs(sa.sub(sb))), 0).div(40);
        const surf = max(sa, sb).add(hk.mul(hk).mul(10)).toVar();
        If(surf.greaterThan(0), () => {
          nSh.addAssign(1);
          // outside the billows: on toward the surface (the carved surface is no true distance: the billows' slope
          // reaches about three, so a step of a third of it never jumps a lobe; a longer one left cracks and holes)
          step.assign(max(surf.mul(p.lip), dIn));
        }).Else(() => {
          nIn.addAssign(1);
          const dens = TSL.clamp(surf.negate().div(edge), 0, 1).toVar();
          // the light is worked out once, after the trace, at the mean of the points the pixel's light comes from
          // (builder C: the light at every step was 42% of the pass; the colour at his pose moved by 1 to 2 levels)
          const Ts = exp(dens.mul(-sigma).mul(step)).toVar();
          // (the point is the mean of the steps' points weighted by what each adds to the pixel, so it moves smoothly
          // with the ray: kept at one step's sample, it jumped by whole steps and crawled in orbit)
          const wgt = T.mul(float(1).sub(Ts));
          qL.addAssign(q.add(VL.mul(step.mul(0.5))).mul(wgt));
          DL.addAssign(D.mul(wgt));
          T.mulAssign(Ts);
          // deep inside, longer steps (what is behind the first few metres hardly shows)
          step.assign(dIn.add(max(surf.negate().sub(edge), 0).mul(0.5)));
        });
      });
      t.addAssign(step);
    });
    // THE LIGHT, once, at the mean point (the sum of T (1 - Ts) q over (1 - T): about where the veil passes a half).
    // The sun's path: the cloud's own bulk (chords toward the sun through its spheres shrunk by the billows' mean
    // carve, so a lobe that stands out of them is in the sun, a crease inside them is not), then two looks toward the sun through the lobed surface, a lobe's size and a cloud's, so each
    // lobe is lit on its sun side and shaded on the side away
    const wSum = max(float(1).sub(T), 1e-6);
    qL.divAssign(wSum);
    DL.divAssign(wSum);
    let od: N = float(0);
    for (let k = 0; k < PUFFS; k++) {
      const w = S[k].xyz.sub(qL);
      const b = dot(w, LL);
      const r = max(S[k].w.sub(shrink), 1);
      const h2 = r.mul(r).sub(dot(w, w).sub(b.mul(b)));
      const h = sqrt(max(h2, 0));
      od = od.add(max(b.add(h).sub(max(b.sub(h), 0)), 0));
    }
    const l1 = TSL.clamp(lobes(qL.add(LL.mul(d1))).negate().div(d1.mul(0.6)), 0, 1);
    const l2 = TSL.clamp(lobes(qL.add(LL.mul(d2))).negate().div(d2.mul(0.4)), 0, 1);
    const odS = od.mul(p.macroK).add(l1.mul(d1)).add(l2.mul(d2.sub(d1))).mul(sigmaSun).toVar();
    const sunT = exp(odS.negate())
      .mul(ph0)
      .add(exp(odS.mul(-p.ms2b)).mul(ph1).mul(p.ms2a))
      .add(exp(odS.mul(-p.ms3b)).mul(p.ms3a))
      .div(1 + p.ms2a + p.ms3a);
    // THE SKY'S LIGHT: less toward the base, less in the creases
    const hgt = TSL.clamp(qL.z.div(vB.z), 0, 1);
    const cav = smoothstep(0.2, 0.8, DL.div(amp)).mul(smoothstep(5, 40, qL.z));
    const sky = mix(float(p.ambBase), float(p.ambTop), smoothstep(0, 0.6, hgt)).mul(float(1).sub(cav.mul(p.cavity)));
    const L = p.debug === 2 ? uLit.mul(0.5).add(uShade) : uLit.mul(sunT).add(uShade.mul(sky));
    acc.assign(L.mul(float(1).sub(T)));
    const a = float(1).sub(T).mul(haze);
    if (p.debug === 1) return vec4(smoothstep(23.5, 24.5, nAll).mul(0.5), nSh.div(steps * 2), nIn.div(steps * 2), 0);
    if (p.debug === 3) return vec4(nAll, nIn, nSh, 0);
    return vec4(acc.mul(haze), a);
  })();
  mat.fragmentNode = shade;

  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'wyoming cumulus';
  const scene = new Scene();
  scene.add(mesh);
  const cam = new PerspectiveCamera();
  cam.matrixAutoUpdate = false;
  cam.matrixWorldAutoUpdate = false;
  const target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter });
  target.texture.name = 'wyoming cumulus pass';
  const screen = texture(target.texture, screenUV);

  // ---- the instances: every cloud's copy within reach, farthest first, rebuilt as the camera or the drift moves
  let builtAt = -1e9;
  const builtCam = new Vector2(1e12, 1e12);
  let tNow = 0;
  let count = 0;
  const order: { d: number; k: number; e: number; n: number }[] = [];
  const rebuild = (ce: number, cn: number): void => {
    order.length = 0;
    const T = p.tile;
    const de = p.wind[0] * tNow;
    const dn = p.wind[1] * tNow;
    const span = Math.ceil(p.reach / T) + 1;
    clouds.forEach((c, k) => {
      // the copy nearest the camera, then its neighbours
      const e = w0 + c.x + de;
      const n = s0 + c.y + dn;
      const be = e + Math.round((ce - e) / T) * T;
      const bn = n + Math.round((cn - n) / T) * T;
      for (let j = -span; j <= span; j++)
        for (let i = -span; i <= span; i++) {
          const ee = be + i * T;
          const nn = bn + j * T;
          const d = Math.hypot(ee - ce, nn - cn);
          if (d < p.reach + Math.max(c.hx, c.hy)) order.push({ d, k, e: ee, n: nn });
        }
    });
    order.sort((x, y) => y.d - x.d);
    count = Math.min(MAX, order.length);
    const A4 = aA.array as Float32Array;
    const B4 = aB.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const it = order[order.length - count + i];
      const c = clouds[it.k];
      A4.set([it.e, it.n, c.base, it.k], i * 4);
      B4.set([c.hx, c.hy, c.top, c.theta], i * 4);
    }
    aA.needsUpdate = true;
    aB.needsUpdate = true;
    geo.instanceCount = count;
    builtAt = tNow;
    builtCam.set(ce, cn);
    uShift.value.set(0, 0);
  };

  const update = (t: number): void => {
    tNow = t;
    uDrift.value.set(p.wind[0] * t, p.wind[1] * t);
    if (builtAt > -1e8) uShift.value.set(p.wind[0] * (t - builtAt), p.wind[1] * (t - builtAt));
    if (o.rays) o.rays.update(t);
  };

  const size = new Vector2();
  const clearWas = new Color();
  let rendered = 0;
  const render = (renderer: WebGPURenderer, camera: PerspectiveCamera): void => {
    camera.updateMatrixWorld();
    const pos = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const ce = pos.z + e0;
    const cn = pos.x + n0;
    uCam.value.set(ce, cn, pos.y);
    if (Math.hypot(ce - builtCam.x, cn - builtCam.y) > 1500 || Math.abs(tNow - builtAt) > 30) rebuild(ce, cn);
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.round(size.x * p.scale));
    const h = Math.max(1, Math.round(size.y * p.scale));
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    // the same view as the frame's, with a far plane past the farthest cloud
    cam.copy(camera, false);
    cam.near = Math.max(1, camera.near);
    cam.far = p.reach * 1.6;
    cam.updateProjectionMatrix();
    cam.matrixWorld.copy(camera.matrixWorld);
    cam.matrixWorldInverse.copy(camera.matrixWorldInverse);
    uPix.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, h) / Math.max(1e-3, camera.zoom);
    const was = renderer.getRenderTarget();
    const wasAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clearWas);
    renderer.setClearColor(0x000000, 0);
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
    } finally {
      renderer.setRenderTarget(was);
      renderer.setClearColor(clearWas, wasAlpha);
    }
    rendered++;
  };

  // ---- the sun's share at a real point: along the sun to the bases' plane, into the shadow map, less the drift
  const shadowAt = (P: N): N => {
    const k = float(p.base).sub(P.z).div(max(uSun.z, 0.05));
    const q = P.xy.add(uSun.xy.mul(k)).sub(uDrift).sub(vec2(w0, s0)).div(p.tile);
    return texture(shadow.tex, q);
  };
  const share = (e: number, n: number, up: number, t: number): number => {
    const k = (p.base - up) / Math.max(sun[2], 0.05);
    const S = shadow.size;
    const x = ((e + sun[0] * k - p.wind[0] * t - w0) / p.tile) * S - 0.5;
    const y = ((n + sun[1] * k - p.wind[1] * t - s0) / p.tile) * S - 0.5;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const g = (ii: number, jj: number): number => shadow.share[(((jj % S) + S) % S) * S + (((ii % S) + S) % S)];
    const fx = x - i;
    const fy = y - j;
    return (g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy;
  };

  const lit = vec3(...beforeToneMapping(p.lit, 1));
  const shadeC = vec3(...beforeToneMapping(p.shade, 1));
  const hour = (U: AirUniforms, air: Air): Hour => {
    const sunLum = dot(U.sunE, vec3(0.2126, 0.7152, 0.0722));
    const fill = uniform(p.fill);
    const overcast = uniform(new Vector3(p.overcast, p.overcast, p.overcast * 1.05));
    const veilSun = uniform(1);
    const shaftK = uniform(o.rays ? 1e-4 : 0);
    const lit3 = o.rays ? makeShafts(o.rays, U.camReal, air.H) : null;
    const shafts = (view: N, reach: N): N => (lit3 ? vec3(0.92, 1.0, 1.1).mul(sunLum).mul(shaftK).mul(lit3(view, reach)).mul(smoothstep(-0.002, 0.012, view.z)) : vec3(0, 0, 0));
    // the cheap twin, for what reads the sky in any direction (the still water's mirror, the far floor's
    // dissolve): the column over the point where the ray meets the bases, grey under, its edge lit
    const layer = (dir: N): N => {
      const m = float(1).div(max(dir.z, 0.012));
      const far = m.mul(float(p.base).sub(U.camReal.z));
      const f = texture(shadow.tex, U.camReal.xy.add(dir.xy.mul(far)).sub(uDrift).sub(vec2(w0, s0)).div(p.tile));
      const cover = float(1).sub(exp(f.g.mul(-5))).mul(0.4).mul(exp(far.div(-p.vis))).mul(smoothstep(0.004, 0.03, dir.z));
      const c = mix(lit, shadeC, smoothstep(0.15, 0.8, f.g).mul(0.6));
      return vec4(c.mul(cover), cover);
    };
    const behind = (dir: N): N => {
      const l = layer(dir);
      return o.clear(dir).mul(float(1).sub(l.a)).add(l.rgb);
    };
    return {
      params: { veilSun: 1, under: 0, overcast: [p.overcast, p.overcast, p.overcast], fill: p.fill, veil: [p.shade, p.lit], bright: p.lit, belly: p.shade, horizon: p.lit, opacity: 0, vis: p.vis, shaftTint: [0.92, 1, 1.1], shaft: o.rays ? 1e-4 : 0 },
      dome: behind,
      behind,
      soft: o.clear,
      deck: (P: N): N => vec4(overcast.mul(sunLum), shadowAt(P).r),
      shafts,
      layer: (dir: N) => layer(dir),
      screen,
      clear: o.clear,
      fill,
      shaft: shaftK,
      veilSun,
      overcast,
    };
  };

  const timings = { layoutMs: Math.round(tLayout), noiseMs: Math.round(tNoise), shadowMs: Math.round(tShadow) };
  return {
    kind: 'cumulus',
    params: p,
    clouds,
    clear: p.debug === 1 ? (): N => vec3(0, 0, 0) : o.clear,
    screen,
    share,
    hour,
    update,
    render,
    probe: async (renderer: WebGPURenderer) => {
      const w = target.width;
      const h = target.height;
      const px = (await (renderer as any).readRenderTargetPixelsAsync(target, 0, 0, w, h)) as Uint16Array;
      const out = { all: 0, inside: 0, shell: 0, px: 0, over24: 0, over32: 0, w, h };
      for (let i = 0; i < w * h; i++) {
        const a = DataUtils.fromHalfFloat(px[i * 4]);
        if (a > 0) out.px++;
        if (a > 24) out.over24++;
        if (a > 32) out.over32++;
        out.all += a;
        out.inside += DataUtils.fromHalfFloat(px[i * 4 + 1]);
        out.shell += DataUtils.fromHalfFloat(px[i * 4 + 2]);
      }
      return out;
    },
    pass: () => ({ texture: target.texture, lit: [uLit.value.x, uLit.value.y, uLit.value.z], shade: [uShade.value.x, uShade.value.y, uShade.value.z] }),
    stats: () => ({ clouds: clouds.length, drawn: count, rendered, passW: target.width, passH: target.height, ...timings }),
    dispose: () => {
      noise.dispose();
      shadow.tex.dispose();
      puffTex.dispose();
      target.dispose();
      geo.dispose();
      box.dispose();
      mat.dispose();
    },
  };
}
