// Small shared textures: tileable noise, and a seeded random.
import * as THREE from 'three/webgpu';
import { floor, fract, texture } from './nodes';

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cached: THREE.DataTexture | null = null;

/** 256 x 256, tileable: r smooth fbm, g billowy fbm, b fine fbm, a white. Each spans about 0..1 with a mean of 0.5. */
export function noiseTexture(): THREE.DataTexture {
  if (cached) return cached;
  const N = 256, out = new Uint16Array(N * N * 4), rnd = mulberry(11);
  const lattice = (p: number) => Float32Array.from({ length: p * p }, () => rnd());
  const value = (g: Float32Array, p: number, x: number, y: number) => {
    const u = (x / N) * p, v = (y / N) * p, i = Math.floor(u), j = Math.floor(v);
    let a = u - i, b = v - j;
    a = a * a * a * (a * (a * 6 - 15) + 10);
    b = b * b * b * (b * (b * 6 - 15) + 10);
    const q = (m: number, n: number) => g[((n + p) % p) * p + ((m + p) % p)];
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
  };
  const sets = [
    { p: [4, 8, 16, 32, 64], g: 0.5, billow: false }, { p: [4, 8, 16, 32, 64, 128], g: 0.55, billow: true }, { p: [32, 64, 128], g: 0.7, billow: false },
  ].map((s) => ({ ...s, l: s.p.map(lattice) }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4;
    sets.forEach((s, c) => {
      let v = 0, w = 0, a = 1;
      s.p.forEach((p, o) => {
        const n = value(s.l[o], p, x, y);
        v += a * (s.billow ? 1 - Math.abs(n * 2 - 1) : n);
        w += a;
        a *= s.g;
      });
      v /= w;
      out[k + c] = THREE.DataUtils.toHalfFloat(Math.max(0, Math.min(1, (v - 0.5) * (s.billow ? 1.5 : 1.9) + 0.5)));
    });
    out[k + 3] = THREE.DataUtils.toHalfFloat(rnd());
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return (cached = t);
}

/** The noise with its texel grid smoothed away, for looking at it far larger than life. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function smoothNoise(uv: any): any {
  const x = uv.mul(256).add(0.5), i = floor(x), f = fract(x);
  return texture(noiseTexture(), i.add(f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10))).sub(0.5).div(256)).level(0);
}

const BESIDE = [0, -1, 1], HERE = [0];

/** One random point a cell, for noise made of distances to the nearest: the square of that distance, in cells. */
function nearest(dims: number, F: number, rnd: () => number): (x: number, y: number, z: number) => number {
  const deep = dims === 3 ? F : 1, pts = Float32Array.from({ length: F * F * deep * 3 }, () => rnd());
  return (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
    let best = 9;
    // its own cell first, then only the neighbours whose wall is nearer than what has been found
    for (const c of dims === 3 ? BESIDE : HERE) {
      const dz2 = c < 0 ? w * w : c > 0 ? (1 - w) * (1 - w) : 0;
      if (dz2 >= best) continue;
      const kk = ((k + c + F) % F) % deep;
      for (const b of BESIDE) {
        const dy2 = dz2 + (b < 0 ? v * v : b > 0 ? (1 - v) * (1 - v) : 0);
        if (dy2 >= best) continue;
        const row = (kk * F + ((j + b + F) % F)) * F;
        for (const a of BESIDE) {
          const n = (row + ((i + a + F) % F)) * 3, p = a + pts[n] - u, q = b + pts[n + 1] - v, r = dims === 3 ? c + pts[n + 2] - w : 0, d = p * p + q * q + r * r;
          if (d < best) best = d;
        }
      }
    }
    return best;
  };
}

/** Smooth noise on a tiling lattice of F cells a side, 0..1. */
function lattice3(F: number, rnd: () => number): (x: number, y: number, z: number) => number {
  const g = Float32Array.from({ length: F * F * F }, () => rnd());
  return (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), i1 = (i + 1) % F, j1 = ((j + 1) % F) * F, k1 = ((k + 1) % F) * F * F, j0 = j * F, k0 = k * F * F;
    let u = x - i, v = y - j, w = z - k;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = g[k0 + j0 + i] * (1 - u) + g[k0 + j0 + i1] * u, b = g[k0 + j1 + i] * (1 - u) + g[k0 + j1 + i1] * u;
    const c = g[k1 + j0 + i] * (1 - u) + g[k1 + j0 + i1] * u, d = g[k1 + j1 + i] * (1 - u) + g[k1 + j1 + i1] * u;
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w;
  };
}

/** 64 cubed, tileable: r, g and b heaped-up bubbles at 4, 8 and 16 to a side, a smooth drifts. What gives cloud its bulges. */
export function bubbleTexture(): THREE.Data3DTexture {
  const N = 64, out = new Uint8Array(N * N * N * 4), rnd = mulberry(23);
  const w = [4, 8, 16].map((F) => ({ F, at: nearest(3, F, rnd) })), s = [4, 8, 16].map((F) => ({ F, at: lattice3(F, rnd) }));
  for (let z = 0, k = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) {
    for (let c = 0; c < 3; c++) { const f = w[c].F / N; out[k + c] = 255 * Math.max(0, 1 - 1.15 * w[c].at(x * f, y * f, z * f)); }
    let v = 0;
    for (let c = 0; c < 3; c++) { const f = s[c].F / N; v += s[c].at(x * f, y * f, z * f) * [0.5, 0.3, 0.2][c]; }
    out[k + 3] = 255 * Math.min(1, Math.max(0, (v - 0.5) * 1.7 + 0.5));
  }
  const t = new THREE.Data3DTexture(out, N, N, N);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** 512 square, tileable: where cloud heaps up, from 0 in the clear gaps to 1 at the heart of the tallest. */
export function heapTexture(): THREE.DataTexture {
  const N = 512, out = new Uint8Array(N * N * 4), rnd = mulberry(5);
  const a = nearest(2, 13, rnd), b = nearest(2, 25, rnd), c = nearest(2, 47, rnd), p = [3, 6, 11, 23].map((F) => ({ F, at: lattice2(F, rnd) }));
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) {
    const u = x / N, v = y / N;
    // bend the cells a little, or their edges run straight
    const wx = p[3].at(u * 23, v * 23) - 0.5, wy = p[3].at(v * 23, u * 23) - 0.5, U = (u + wx * 0.025 + 1) % 1, V = (v + wy * 0.025 + 1) % 1;
    const dome = (f: number) => Math.max(0, 1 - f * 1.25);
    const patch = p[0].at(u * 3, v * 3) * 0.22 + p[1].at(u * 6, v * 6) * 0.42 + p[2].at(u * 11, v * 11) * 0.36;
    const heaps = dome(a(U * 13, V * 13, 0)) * 0.5 + dome(b(U * 25, V * 25, 0)) * 0.32 + dome(c(U * 47, V * 47, 0)) * 0.18;
    out[k] = 255 * Math.min(1, Math.max(0, heaps * 0.95 + (patch - 0.5) * 0.9 + 0.05));
    out[k + 1] = 255 * patch;
    out[k + 3] = 255;
  }
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The flat sort of the same: x and y in cells. */
function lattice2(F: number, rnd: () => number): (x: number, y: number) => number {
  const g = Float32Array.from({ length: F * F }, () => rnd());
  return (x, y) => {
    const i = Math.floor(x) % F, j = Math.floor(y) % F, i1 = (i + 1) % F, j1 = (j + 1) % F;
    let u = x - Math.floor(x), v = y - Math.floor(y);
    u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
    return (g[j * F + i] * (1 - u) + g[j * F + i1] * u) * (1 - v) + (g[j1 * F + i] * (1 - u) + g[j1 * F + i1] * u) * v;
  };
}

/** 512 square, tileable: r ice combed out into fibres along x, g where there is any. */
export function strandTexture(): THREE.DataTexture {
  const N = 512, out = new Uint8Array(N * N * 4), rnd = mulberry(31);
  const n = [2, 4, 7, 24, 96].map((F) => ({ F, at: lattice2(F, rnd) })), on = (k: number, x: number, y: number) => n[k].at((x / N) * n[k].F, (y / N) * n[k].F);
  const speck = new Float32Array(N * N), lean = new Float32Array(N * N);
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
    speck[k] = rnd() * 0.12 + on(4, x, y) * 0.5 + on(3, x, y) * 0.53;
    lean[k] = (on(0, x, y) - 0.5) * 2.2 + (on(2, x, y) - 0.5) * 1.5;
  }
  // smear the specks downwind, as falling ice trails: each pass lays the picture over itself twice as far along
  let now = speck, then = new Float32Array(N * N);
  for (const far of [1.6, 3.2, 6.4, 12.8, 25.6, 40]) {
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const px = (x + far + N) & (N - 1), py = y + far * lean[k] * 0.5 + N, j = Math.floor(py), f = py - j;
      then[k] = (now[k] + now[(j & (N - 1)) * N + px] * (1 - f) + now[((j + 1) & (N - 1)) * N + px] * f) / 2;
    }
    [now, then] = [then, now];
  }
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
    out[k * 4] = 255 * Math.min(1, Math.max(0, (now[k] - 0.575) * 2.4 + 0.5));
    out[k * 4 + 1] = 255 * Math.min(1, Math.max(0, (on(1, x, y) * 0.55 + on(2, x, y) * 0.3 + on(3, x, y) * 0.15 - 0.5) * 1.6 + 0.5));
    out[k * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
