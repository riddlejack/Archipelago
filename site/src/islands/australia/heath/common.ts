// What the heath's materials share: the wind and the clock, the distances at which one level of detail hands over
// to the next, the per-plant threshold that makes each hand-over a band rather than a pop, colour unpacking and a small tiling
// noise. TSL only, no If() blocks (the black-pixel hazard, ISLANDS.md section 9), both backends.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2 } from 'three/webgpu';
import { cos, dot, float, floor, fract, mod, pow, screenCoordinate, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import type { TslNode } from '../../types';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type N = any;

export interface HeathUniforms {
  /** island seconds */
  time: N;
  /** the unit vector the wind blows toward (world x, z), and its speed in m/s */
  windTo: N;
  windSpeed: N;
  /** 0 holds everything still (tier 4), 1 lets the wind move it */
  sway: N;
  /** the full plants (leaf cards, every blade) out to `near` metres from the camera, handing over to the simple
   *  ones over `nearBand` metres inside that; the simple ones out to `far`, handing over to the canopy over `farBand` */
  near: N;
  nearBand: N;
  far: N;
  farBand: N;
}

export function makeUniforms(windTo: [number, number], speed: number): HeathUniforms {
  return {
    time: uniform(0),
    windTo: uniform(new Vector2(windTo[0], windTo[1])),
    windSpeed: uniform(speed),
    sway: uniform(1),
    near: uniform(19),
    nearBand: uniform(6),
    far: uniform(180),
    farBand: uniform(40),
  };
}

/** 0 inside the near hand-over band's start, 1 past `near`: how far a thing at distance d has gone to the next level. */
export const nearShare = (U: HeathUniforms, d: N): N => smoothstep(U.near.sub(U.nearBand), U.near, d);
export const farShare = (U: HeathUniforms, d: N, k: N | number = 1): N => smoothstep(U.far.sub(U.farBand).mul(k), U.far.mul(k), d);
/** Tussocks are small: they hand over to the canopy at this share of the shrubs' distance. */
export const TUFT_FAR = 0.55;

/** A plant's own hand-over threshold, 0..1 exclusive, from its record's first size (a lobe's `ra`, a tussock's
 *  height): the same number on the GPU (`plantHash`) and in the canopy's bake (`plantHashJs`), so where a plant
 *  stops being drawn whole the canopy's patch of it starts, at the same distance, with no pixel dither. */
export const plantHash = (size: N): N => floor(fract(size.mul(97)).mul(254)).add(0.5).div(255);
export function plantHashByte(size: number): number {
  const f = Math.fround(Math.fround(size) * 97);
  return Math.floor((f - Math.floor(f)) * 254);
}

/** Interleaved gradient noise at the pixel (Jimenez 2014): a dither threshold, 0..1, even over any small window. */
export function dither(): N {
  const p = floor(screenCoordinate.xy);
  return fract(float(52.9829189).mul(fract(dot(p, vec2(0.06711056, 0.00583715)))));
}

/** A packed sRGB colour (r + 256 g + 65536 b) as a linear albedo. */
export function unpackColour(c: N): N {
  const b = floor(c.div(65536));
  const g = floor(c.sub(b.mul(65536)).div(256));
  const r = c.sub(b.mul(65536)).sub(g.mul(256));
  return pow(vec3(r, g, b).div(255), vec3(2.2));
}

/** Yaw (radians) and kind from a record's fourth number (yaw + 8 * kind). */
export function yawKind(w: N): { yaw: N; kind: N } {
  const kind = floor(w.div(8));
  return { yaw: w.sub(kind.mul(8)), kind };
}

/** A cheap hash of a node, 0..1. */
export const hash1 = (x: N): N => fract(sin(x.mul(12.9898)).mul(43758.5453));

/** The record's own random number, from where it stands. */
export const placeHash = (x: N, z: N): N => fract(sin(x.mul(12.9898).add(z.mul(78.233))).mul(43758.5453));

/** Turn (x, z) of v by yaw about +y (yaw measured from +x toward +z). */
export const yawed = (v: N, c: N, s: N): N => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));

/**
 * The wind's push at a world point (x, z) for something `flex` metres free to move (a blade's tip, a twig's end):
 * a steady lean, a slow sway, and gusts that run downwind at about the wind's speed, each a few metres across.
 * A light breeze (2.96 m/s): centimetres, never a thrash.
 */
export function windPush(U: HeathUniforms, x: N, z: N, phase: N): N {
  const along = x.mul(U.windTo.x).add(z.mul(U.windTo.y));
  const across = z.mul(U.windTo.x).sub(x.mul(U.windTo.y));
  const t = U.time;
  // gusts: two travelling waves, the second across the first so they come as patches
  const g1 = sin(along.mul(0.42).sub(t.mul(U.windSpeed).mul(0.42)).add(sin(across.mul(0.23)).mul(1.7)));
  const g2 = sin(along.mul(0.17).sub(t.mul(U.windSpeed).mul(0.17)).add(across.mul(0.11)).add(1.3));
  const gust = g1.mul(0.5).add(g2.mul(0.5)).mul(0.5).add(0.5);
  const sway = sin(t.mul(2.1).add(phase.mul(6.283))).mul(0.35).add(sin(t.mul(3.4).add(phase.mul(11.7))).mul(0.15));
  return U.windSpeed.div(3).mul(gust.mul(0.65).add(sway.mul(0.35)).add(0.25)).mul(U.sway);
}

/** A tiling noise of four channels, 256 x 256, smooth at four sizes: for per-pixel leafiness. */
let NOISE: DataTexture | null = null;
let users = 0;
export function noiseTexture(): DataTexture {
  users++;
  if (NOISE) return NOISE;
  const n = 256;
  const px = new Uint8Array(n * n * 4);
  let seed = 7171;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const periods = [8, 16, 32, 64];
  for (let ch = 0; ch < 4; ch++) {
    const cells = periods[ch];
    const lat = new Float32Array(cells * cells);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    const up = n / cells;
    for (let y = 0; y < n; y++) {
      const fy = y / up;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const fx = x / up;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const a = lat[(y0 % cells) * cells + (x0 % cells)];
        const b = lat[(y0 % cells) * cells + ((x0 + 1) % cells)];
        const c = lat[((y0 + 1) % cells) * cells + (x0 % cells)];
        const d = lat[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
        px[(y * n + x) * 4 + ch] = Math.round(((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy) * 255);
      }
    }
  }
  const t = new DataTexture(px, n, n, RGBAFormat, UnsignedByteType);
  t.name = 'australia heath noise';
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  NOISE = t;
  return t;
}
export function releaseNoise(): void {
  users--;
  if (users <= 0 && NOISE) {
    NOISE.dispose();
    NOISE = null;
    users = 0;
  }
}

export { cos, mod, sin };
export type { TslNode };
