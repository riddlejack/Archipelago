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

/** How high the ripple tile's waves usually stand (rms), where their slope is usually 1. */
export const RIPPLE_HEIGHT = 0.0952;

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

const from = THREE.DataUtils.fromHalfFloat;
const AZ = 256, EL = 64; // the far land's panorama: round the compass, and up as the square root of the height

interface Far { h: Float32Array; c: Float32Array; n: number; cx: number; cz: number; half: number; cell: number }

/** What stands round the water, as its mirror sees it: far ground drawn small on a panorama from the eye's own image under
 * the surface, by walking outwards over the survey. It fills in what the frame cannot show, such as peaks above its top. */
export class FarShore {
  readonly texture: THREE.DataTexture;
  private readonly rings: Far[] = [];
  private readonly at = new THREE.Vector3(1e9, 0, 0);
  private readonly sun = new THREE.Vector3();
  private when = -1e9;

  constructor() {
    const t = (this.texture = new THREE.DataTexture(new Uint16Array(AZ * EL * 4), AZ, EL, THREE.RGBAFormat, THREE.HalfFloatType));
    t.wrapS = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
  }

  /** A ring of the survey, thinned to 512 a side; rings go in from near to far. */
  add(h: Float32Array, picture: ImageBitmap, r: { half: number; cx: number; cz: number; height: { n: number } }): void {
    const n = 512, k = r.height.n / n, H = new Float32Array(n * n), C = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let v = 0;
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) v += h[(j * k + b) * r.height.n + i * k + a];
      H[j * n + i] = v / (k * k);
    }
    const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(picture, 0, 0, n, n);
    const px = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) C[i * 3 + c] = (px[i * 4 + c] / 255) ** 2.2;
    this.rings.push({ h: H, c: C, n, cx: r.cx, cz: r.cz, half: r.half, cell: (2 * r.half) / n });
  }

  /** Draw it again if the eye or the sun has moved enough to show. `sky` gives the light: sun, its direction, the air's take and the sky's table. */
  update(eye: THREE.Vector3, level: number, now: number, sky: { key: THREE.Vector3; dir: THREE.Vector3; ext: THREE.Vector3; table: { data: Uint16Array; w: number; h: number } }): void {
    if (!this.rings.length || now - this.when < 0.1) return;
    if (this.at.distanceTo(eye) < Math.max(1.5, Math.abs(eye.y - level) * 0.05) && this.sun.distanceToSquared(sky.dir) < 1e-6) return;
    this.at.copy(eye); this.sun.copy(sky.dir); this.when = now;
    const d = this.texture.image.data as unknown as Uint16Array, y0 = 2 * level - eye.y, T = sky.table, one = half(1), lit = [0, 0, 0];
    d.fill(0);
    const key = [sky.key.x, sky.key.y, sky.key.z], ext = [sky.ext.x, sky.ext.y, sky.ext.z];
    // the table runs from the sun round to its far side, and up as the cube root
    const seen = (az: number, up: number, c: number) => 20 * from(T.data[(Math.min(T.h - 1, Math.floor((Math.cbrt(up) * 0.5 + 0.5) * T.h)) * T.w + Math.min(T.w - 1, Math.floor(az * T.w))) * 4 + c]);
    const above = [0, 1, 2].map((c) => seen(0.5, 0.95, c) * 2.4), sunAz = Math.atan2(sky.dir.z, sky.dir.x);
    for (let a = 0; a < AZ; a++) {
      const t0 = ((a + 0.5) / AZ) * Math.PI * 2, dx = Math.cos(t0), dz = Math.sin(t0), off = Math.abs(((t0 - sunAz + Math.PI * 5) % (Math.PI * 2)) - Math.PI) / Math.PI;
      const haze = [0, 1, 2].map((c) => seen(off ** (1 / 1.5), 0.012, c));
      let wet = false; // only what lies across the water
      for (let t = 25; t < 90000; t *= 1.045) {
        const x = eye.x + dx * t, z = eye.z + dz * t;
        let r: Far | null = null;
        for (const q of this.rings) if (Math.abs(x - q.cx) < q.half - q.cell * 2 && Math.abs(z - q.cz) < q.half - q.cell * 2) { r = q; break; }
        if (!r) break;
        const u = (x - r.cx + r.half) / r.cell - 0.5, v = (z - r.cz + r.half) / r.cell - 0.5, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, k = j * r.n + i, h = r.h;
        const y = (h[k] * (1 - p) + h[k + 1] * p) * (1 - q) + (h[k + r.n] * (1 - p) + h[k + r.n + 1] * p) * q;
        if (y < level + 0.5) { wet ||= y < level; continue; }
        if (!wet) continue;
        // it stands from the water up: under its foot the mirror shows water again, and then whatever is farther out
        const row = (up: number) => Math.sqrt(Math.max(0, Math.atan2(up - y0, t)) / (Math.PI / 2)) * EL, foot = row(level), top = row(y);
        let open = false;
        for (let e = Math.floor(foot); e < Math.min(EL, top) && !open; e++) open = !(from(d[(e * AZ + a) * 4 + 3]) >= 1);
        if (!open) continue;
        const gx = (h[k + 1] - h[k - 1]) / (2 * r.cell), gz = (h[k + r.n] - h[k - r.n]) / (2 * r.cell), l = 1 / Math.hypot(gx, 1, gz);
        const sun = Math.max(0, (sky.dir.y - gx * sky.dir.x - gz * sky.dir.z) * l), air = Math.exp(-Math.max(0, (y + level) / 2) / 1500);
        for (let c = 0; c < 3; c++) {
          const through = Math.exp(-ext[c] * t * air);
          lit[c] = (r.c[k * 3 + c] * (key[c] * sun + above[c])) / Math.PI * through + haze[c] * (1 - through);
        }
        const last = Math.min(EL, Math.ceil(top));
        for (let e = Math.floor(foot); e < last; e++) {
          // the rows of its ridge and of its foot are only partly covered
          const f = Math.min(1, top - e) - Math.max(0, foot - e), o = (e * AZ + a) * 4, was = d[o + 3] ? from(d[o + 3]) : 0, m = Math.max(0, f - was);
          for (let c = 0; c < 3; c++) d[o + c] = half(from(d[o + c]) + lit[c] * m);
          d[o + 3] = f >= 1 ? one : half(Math.max(was, f));
        }
      }
    }
    this.texture.needsUpdate = true;
  }
}
