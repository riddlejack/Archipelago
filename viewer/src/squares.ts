// Several square pictures of bytes in one texture. A material may read sixteen textures in WebGPU and not one more, and a
// world keeps its maps ring by ring: four rings of three kinds would use up three quarters of that by themselves.
import * as THREE from 'three/webgpu';
import { texture, vec2 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export class Squares {
  private readonly t: THREE.DataTexture;
  private readonly at: ([x: number, y: number, n: number] | null)[] = [];

  /** `channels` is 1 or 4. The largest lie one on another, and those of half its breadth or less side by side. */
  constructor(pictures: ({ n: number; px: Uint8Array } | null)[], private readonly channels: 1 | 4) {
    const order = pictures.map((p, i) => ({ p, i })).filter((q) => q.p).sort((a, b) => b.p!.n - a.p!.n), W = order[0]?.p!.n ?? 1;
    let x = 0, y = 0, row = 0;
    this.at = pictures.map(() => null);
    for (const { p, i } of order) {
      if (x + p!.n > W) { x = 0; y += row; row = 0; }
      this.at[i] = [x, y, p!.n];
      x += p!.n;
      row = Math.max(row, p!.n);
    }
    const H = y + row || 1, out = new Uint8Array(W * H * channels);
    pictures.forEach((p, i) => {
      if (!p) return;
      const [a, b, n] = this.at[i]!;
      for (let v = 0; v < n; v++) out.set(p.px.subarray(v * n * channels, (v + 1) * n * channels), ((b + v) * W + a) * channels);
    });
    this.t = new THREE.DataTexture(out, W, H, channels === 1 ? THREE.RedFormat : THREE.RGBAFormat);
    this.t.magFilter = this.t.minFilter = THREE.LinearFilter;
    this.t.needsUpdate = true;
  }

  /** Picture `i` at uv, 0 to 1 over it; its edge is held, so none runs into its neighbour. */
  read(i: number, uv: N): N {
    const [x, y, n] = this.at[i]!, { width: W, height: H } = this.t.image as { width: number; height: number };
    const v = texture(this.t, uv.mul(n).clamp(0.5, n - 0.5).add(vec2(x, y)).div(vec2(W, H))).level(0);
    return this.channels === 1 ? v.r : v;
  }
}
