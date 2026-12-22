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
