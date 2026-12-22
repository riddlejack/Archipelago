// The small shapes on water, baked once into tiles: wind ripples with their spread kept through the mip levels, so waves
// too small to see still roughen what the water mirrors; foam lace; and the net of light on a shallow bed.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';

const N = 256, half = THREE.DataUtils.toHalfFloat;

/** Slopes of a tile of waves, `lo` to `hi` crests across, running mostly toward +x. Each comes out with a slope of 1 (rms). */
function waves(seed: number, lo: number, hi: number, count: number, spread: number): { h: Float32Array; sx: Float32Array; sz: Float32Array } {
  const r = mulberry(seed), T = 1024, sin = Float32Array.from({ length: T }, (_, i) => Math.sin((i / T) * Math.PI * 2));
  const h = new Float32Array(N * N), sx = new Float32Array(N * N), sz = new Float32Array(N * N);
  for (let w = 0; w < count; w++) {
    const k = lo * (hi / lo) ** ((w + r()) / count), a = (r() + r() + r() - 1.5) * spread;
    const kx = Math.round(k * Math.cos(a)), kz = Math.round(k * Math.sin(a)), K = Math.hypot(kx, kz);
    if (!K) continue;
    const amp = 1 / K, ph = Math.floor(r() * T), u = (kx * T) / N, v = (kz * T) / N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const q = i * u + j * v + ph, s = sin[q & (T - 1)], c = sin[(q + T / 4) & (T - 1)], o = j * N + i;
      h[o] += amp * s;
      sx[o] += (kx / K) * c;
      sz[o] += (kz / K) * c;
    }
  }
  let e = 0;
  for (let i = 0; i < h.length; i++) e += sx[i] ** 2 + sz[i] ** 2;
  const g = 1 / Math.sqrt(e / h.length);
  for (let i = 0; i < h.length; i++) { h[i] *= g; sx[i] *= g; sz[i] *= g; }
  return { h, sx, sz };
}

function tile(f: (i: number, out: number[]) => void): THREE.DataTexture {
  const d = new Uint16Array(N * N * 4), v = [0, 0, 0, 0];
  for (let i = 0; i < N * N; i++) { f(i, v); for (let c = 0; c < 4; c++) d[i * 4 + c] = half(v[c]); }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** r, g: slope; b: slope squared, whose mean over a mip less the mean slope squared is what the pixel cannot show; a: height. */
export function rippleTile(): THREE.DataTexture {
  const w = waves(5, 5, 44, 110, 1.15);
  return tile((i, o) => { o[0] = w.sx[i]; o[1] = w.sz[i]; o[2] = w.sx[i] ** 2 + w.sz[i] ** 2; o[3] = w.h[i]; });
}

/** r: light gathered under rippled water (mean 1); g: foam cells, 0 in a hole to 1 on a thread; b: broken streaks; a: speckle. */
export function laceTile(): THREE.DataTexture {
  const w = waves(9, 2, 9, 40, 6.3), light = new Float32Array(N * N), rnd = mulberry(3);
  // light falls through the surface's slopes and lands moved
  const S = 2, push = 3.4;
  for (let j = 0; j < N * S; j++) for (let i = 0; i < N * S; i++) {
    const o = (Math.floor(j / S) * N) + Math.floor(i / S);
    const x = i / S + w.sx[o] * push + N, y = j / S + w.sz[o] * push + N, xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi;
    const put = (p: number, q: number, k: number) => { light[(q % N) * N + (p % N)] += k / (S * S); };
    put(xi, yi, (1 - a) * (1 - b)); put(xi + 1, yi, a * (1 - b)); put(xi, yi + 1, (1 - a) * b); put(xi + 1, yi + 1, a * b);
  }
  // cells of three sizes; foam gathers where they meet
  const cells = (n: number, seed: number) => {
    const r = mulberry(seed), px = Float32Array.from({ length: n * n }, () => r()), py = Float32Array.from({ length: n * n }, () => r());
    return (x: number, y: number) => {
      const u = (x / N) * n, v = (y / N) * n, i = Math.floor(u), j = Math.floor(v);
      let a = 9, b = 9;
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
        const k = ((j + q + n) % n) * n + ((i + p + n) % n), d = Math.hypot(i + p + px[k] - u, j + q + py[k] - v);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      return b - a;
    };
  };
  const A = cells(7, 1), B = cells(17, 2), C = cells(38, 4);
  return tile((i, o) => {
    const x = i % N, y = Math.floor(i / N), wx = x + w.sx[i] * 5, wy = y + w.sz[i] * 5, wrap = (v: number) => ((v % N) + N) % N;
    const a = A(wrap(wx), wrap(wy)), b = B(wrap(wx), wrap(wy)), c = C(x, y), thread = (d: number, k: number) => Math.max(0, 1 - d / k);
    o[0] = Math.min(6, light[i]);
    o[1] = Math.max(thread(a, 0.42), thread(b, 0.40) * 0.85, thread(c, 0.45) * 0.62);
    o[2] = 0.5 + w.h[i] * 1.6;
    o[3] = rnd();
  });
}
