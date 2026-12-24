// Small deterministic helpers for the ice: a seeded generator, a hash for seeds, an approximate normal
// draw, and one tileable value-noise texture (256 × 256, three octaves) built once, in idle time, and
// shared by every black-ice window (its frost edge) and by the healing frost (its grain).

export type Rand = () => number;

/** xorshift32, [0, 1) */
export function rng(seed: number): Rand {
  let s = seed >>> 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** FNV-style mix of a few numbers into a 32-bit seed. */
export function mix(...v: number[]): number {
  let h = 2166136261;
  for (const x of v) {
    h ^= Math.floor(x) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

/** About N(0, 1): the sum of four uniforms, rescaled. */
export const gauss = (r: Rand) => (r() + r() + r() + r() - 2) * 1.2247;

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** shortest signed difference b − a between two angles */
export const angDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export const TEX_N = 256;
let tex: Float32Array | null = null;

/** Tileable value noise, about −1..1, cells of 32, 8 and 4 px. */
export function noiseTex(): Float32Array {
  if (tex) return tex;
  const N = TEX_N;
  const out = new Float32Array(N * N);
  const r = rng(91173);
  const octave = (cells: number, amp: number) => {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
    const step = N / cells;
    for (let y = 0; y < N; y++) {
      const gy = y / step;
      const iy = Math.floor(gy);
      let fy = gy - iy;
      fy = fy * fy * (3 - 2 * fy);
      const y0 = (iy % cells) * cells;
      const y1 = ((iy + 1) % cells) * cells;
      for (let x = 0; x < N; x++) {
        const gx = x / step;
        const ix = Math.floor(gx);
        let fx = gx - ix;
        fx = fx * fx * (3 - 2 * fx);
        const x0 = ix % cells;
        const x1 = (ix + 1) % cells;
        const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * fx;
        const b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * fx;
        out[y * N + x] += amp * (a + (b - a) * fy);
      }
    }
  };
  octave(8, 0.6);
  octave(32, 0.28);
  octave(64, 0.16);
  tex = out;
  return out;
}

let grain: HTMLCanvasElement | null = null;
/** The frost's grain, for the healing: black with a clumpy, granular alpha (128 × 128, tileable). */
export function grainCanvas(): HTMLCanvasElement {
  if (grain) return grain;
  const n = 128;
  const t = noiseTex();
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const img = g.createImageData(n, n);
  const r = rng(4242);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      const clump = 0.5 + 0.5 * t[((y * 2) & 255) * TEX_N + ((x * 2) & 255)];
      const a = clamp01(clump * 0.75 + r() * 0.7 - 0.25);
      img.data[k] = img.data[k + 1] = img.data[k + 2] = 0;
      img.data[k + 3] = Math.round(a * 255);
    }
  g.putImageData(img, 0, 0);
  grain = c;
  return c;
}
