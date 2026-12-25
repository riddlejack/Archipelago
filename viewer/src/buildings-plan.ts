// The buildings from straight above: what they stand on, how close together they are, where the shops are.
import type { Built } from './roads';
import type { Buildings } from './facade';
import type { Ring } from './load';

const CELL = 0.5, COARSE = 32;

export class Plan implements Built {
  private readonly n: number;
  private readonly bits: Uint8Array;
  /** how high what stands there is, in tenths of a metre over `low` */
  private readonly tops: Uint16Array;
  private low = 0;
  private readonly m: number;
  private readonly dense: Float32Array;
  private readonly shop: Float32Array;
  /** of the houses with shops: x0, z0, x1, z1, where the floor over the shop is, the top */
  private readonly over: number[] = [];

  constructor(private readonly ring: Ring, b: Buildings | null, decks: { p: number[] }[] = [], rims: number[][] = []) {
    const n = (this.n = Math.ceil((ring.half * 2) / CELL)), m = (this.m = Math.ceil((ring.half * 2) / COARSE)), bits = (this.bits = new Uint8Array(n * n));
    this.tops = new Uint16Array(n * n);
    const count = new Float32Array(m * m), shops = new Float32Array(m * m), x0 = ring.cx - ring.half, z0 = ring.cz - ring.half;
    if (b?.spans) {
      const T = 8, S = b.spans;
      this.low = Infinity;
      for (let i = 0; i < S.length / T; i++) this.low = Math.min(this.low, S[i * T + 3]);
      if (!Number.isFinite(this.low)) this.low = 0;
      for (let i = 0; i < S.length / T; i++) {
        const cx = (S[i * T + 2] + S[i * T + 5]) / 2, cz = (S[i * T + 4] + S[i * T + 7]) / 2, u = Math.floor((cx - x0) / COARSE), v = Math.floor((cz - z0) / COARSE);
        if (u >= 0 && v >= 0 && u < m && v < m && b.facts[i * b.stride + 11] > 0.5) {
          shops[v * m + u] += 1;
          this.over.push(S[i * T + 2], S[i * T + 4], S[i * T + 5], S[i * T + 7], b.facts[i * b.stride + 32] + b.facts[i * b.stride + 31], b.facts[i * b.stride + 33]);
        }
      }
      for (const c of b.group.children) {
        const g = (c as unknown as { geometry: { index: { array: Uint32Array }; boundingBox: { min: { x: number; z: number }; max: { x: number; z: number } }; attributes: Record<string, { array: Float32Array | Int8Array }> } }).geometry;
        const { min, max } = g.boundingBox;
        if (max.x < x0 || max.z < z0 || min.x > ring.cx + ring.half || min.z > ring.cz + ring.half) continue;
        const ix = g.index.array, P = g.attributes.position.array, K = g.attributes.nk.array;
        for (let i = 0; i < ix.length; i += 3) if (K[ix[i] * 4 + 1] > 25 && K[ix[i] * 4 + 3] < 15) this.fill(P, ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3, x0, z0);
      }
      // paving stones and planks (kinds from 15 on) are there to be walked on; so is a bridge, and under
      for (const { p } of decks) for (let i = 0; i + 7 < p.length; i += 4) {
        const dx = p[i + 4] - p[i], dz = p[i + 6] - p[i + 2], l = Math.hypot(dx, dz) || 1, more = (e: 0 | 4): number => (e ? (i + 11 < p.length ? 0 : 1.5) : i ? 0 : -1.5) / l; // past its ends, through the walls it lands on
        const at = (e: 0 | 4, v: number): [number, number, number] => [p[i + e] + dx * more(e) - (dz / l) * v * (p[i + e + 3] + 1.5), 0, p[i + e + 2] + dz * more(e) + (dx / l) * v * (p[i + e + 3] + 1.5)];
        const q = [...at(0, -1), ...at(4, -1), ...at(4, 1), ...at(0, 1)];
        this.fill(q, 0, 3, 6, x0, z0, 0);
        this.fill(q, 0, 6, 9, x0, z0, 0);
      }
      const k = COARSE / CELL;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (bits[j * n + i]) count[Math.min(m - 1, Math.floor(j / k)) * m + Math.min(m - 1, Math.floor(i / k))] += 1 / (k * k);
    }
    // the stone round a basin: low, and for nobody to stand in
    for (const p of rims) for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz) || 1, u = (dx / l) * 0.4, v = (dz / l) * 0.4;
      const y = this.low, q = [p[i] - v, y, p[i + 1] + u, p[i + 2] - v, y, p[i + 3] + u, p[i + 2] + v, y, p[i + 3] - u, p[i] + v, y, p[i + 1] - u];
      this.fill(q, 0, 3, 6, x0, z0);
      this.fill(q, 0, 6, 9, x0, z0);
    }
    this.dense = blur(count, m, 2);
    this.shop = blur(shops, m, 1).map((v) => Math.min(1, v * 1.2));
  }

  private fill(P: ArrayLike<number>, a: number, b: number, c: number, x0: number, z0: number, as = 1): void {
    const ax = (P[a] - x0) / CELL, az = (P[a + 2] - z0) / CELL, bx = (P[b] - x0) / CELL, bz = (P[b + 2] - z0) / CELL, cx = (P[c] - x0) / CELL, cz = (P[c + 2] - z0) / CELL;
    const n = this.n, D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(D) < 0.05) return;
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5)); j <= Math.min(n - 1, Math.max(az, bz, cz) - 0.5); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); i <= Math.min(n - 1, Math.max(ax, bx, cx) - 0.5); i++) {
      const x = i + 0.5, z = j + 0.5, u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D;
      if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
      const k = j * n + i;
      this.bits[k] = as;
      if (as) this.tops[k] = Math.max(this.tops[k], Math.min(65535, Math.round((P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v - this.low) * 10)));
    }
  }

  solid(x: number, z: number): boolean {
    const i = Math.floor((x - this.ring.cx + this.ring.half) / CELL), j = Math.floor((z - this.ring.cz + this.ring.half) / CELL);
    return i >= 0 && j >= 0 && i < this.n && j < this.n && this.bits[j * this.n + i] === 1;
  }

  /** Of a house its eaves, asked at its wall; but a plinth, a kiosk and a garden wall are solid too, and nothing is hung over their heads. */
  top(x: number, z: number): number {
    const i = Math.floor((x - this.ring.cx + this.ring.half) / CELL), j = Math.floor((z - this.ring.cz + this.ring.half) / CELL);
    return this.solid(x, z) ? this.low + this.tops[j * this.n + i] / 10 : -Infinity;
  }

  private read(a: Float32Array, x: number, z: number): number {
    const i = Math.floor((x - this.ring.cx + this.ring.half) / COARSE), j = Math.floor((z - this.ring.cz + this.ring.half) / COARSE), m = this.m;
    return a[Math.max(0, Math.min(m - 1, j)) * m + Math.max(0, Math.min(m - 1, i))];
  }
  density(x: number, z: number): number { return this.read(this.dense, x, z); }
  shops(x: number, z: number): number { return this.read(this.shop, x, z); }
  boards(x: number, z: number): number {
    let y = -Infinity;
    for (let i = 0, o = this.over; i < o.length; i += 6) if (x > o[i] - 0.4 && z > o[i + 1] - 0.4 && x < o[i + 2] + 0.4 && z < o[i + 3] + 0.4 && o[i + 5] > o[i + 4] + 1) y = Math.max(y, o[i + 4]);
    return y;
  }
}

function blur(a: Float32Array, m: number, r: number): Float32Array {
  const o = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    let s = 0, w = 0;
    for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (i + u >= 0 && i + u < m && j + v >= 0 && j + v < m) { s += a[(j + v) * m + i + u]; w++; }
    o[j * m + i] = s / w;
  }
  return o;
}
