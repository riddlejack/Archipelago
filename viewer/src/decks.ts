// The decks of bridges as something to stand on. The ground does not know them, and a street may run over another, so whoever
// asks says whether they are on the upper one.
import { Cells } from './roads';
import type { WorldDoc } from './load';

const KERB = 0.15;

interface Piece { ax: number; az: number; ay: number; ah: number; dx: number; dz: number; dy: number; dh: number; len2: number; walk: boolean; road: [number, number] | null; /** metres to the nearer end at its start and at its end */ s0: number; s1: number; whole: number }

export class Decks {
  private readonly pieces = new Cells<Piece>(16);
  readonly any: boolean;

  constructor(doc: Pick<WorldDoc, 'decks'>) {
    const all = doc.decks ?? [];
    this.any = all.length > 0;
    for (const { p, road, walk = false } of all) {
      let whole = 0, s = 0;
      for (let i = 4; i < p.length; i += 4) whole += Math.hypot(p[i] - p[i - 4], p[i + 2] - p[i - 2]);
      for (let i = 0; i + 7 < p.length; i += 4) {
        const dx = p[i + 4] - p[i], dz = p[i + 6] - p[i + 2], l = Math.hypot(dx, dz);
        if (l < 1e-3) continue;
        const q: Piece = { ax: p[i], ay: p[i + 1], az: p[i + 2], ah: p[i + 3], dx, dz, dy: p[i + 5] - p[i + 1], dh: p[i + 7] - p[i + 3], len2: l * l, walk, road, s0: s, s1: s + l, whole };
        s += l;
        // filed under every cell it touches, once each
        const seen = new Set<string>(), h = Math.max(q.ah, q.ah + q.dh);
        for (let a = 0; a <= l + 4; a += 4) for (let v = -h; v <= h + 4; v += 4) {
          const f = Math.min(1, a / l), w = Math.min(h, v), x = q.ax + dx * f - (dz / l) * w, z = q.az + dz * f + (dx / l) * w, k = `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
          if (!seen.has(k)) { seen.add(k); this.pieces.add(x, z, q); }
        }
      }
    }
  }

  /** How high one stands on the highest deck over this spot, its pavement counted in; null where there is none. */
  height(x: number, z: number, kerb = true): number | null {
    if (!this.any) return null;
    let best: number | null = null;
    this.pieces.near(x, z, 0, (q) => {
      if (q.walk && !kerb) return;
      const t = ((x - q.ax) * q.dx + (z - q.az) * q.dz) / q.len2;
      if (t < -0.02 || t > 1.02) return;
      const l = Math.sqrt(q.len2), v = (-(x - q.ax) * q.dz + (z - q.az) * q.dx) / l;
      if (Math.abs(v) > q.ah + q.dh * t + 0.05) return;
      const s = q.s0 + (q.s1 - q.s0) * t, up = kerb && q.road && (v < q.road[0] || v > q.road[1]) ? KERB * Math.min(1, Math.min(s, q.whole - s) / 1.5) : 0, y = q.ay + q.dy * t + Math.max(0, up);
      if (best === null || y > best) best = y;
    });
    return best;
  }

  /** How far off the nearest deck is that p stands on, beside or over, if within `most` metres. (A walk round a tower lies outside the deck's own edges.) */
  from(p: { x: number; y: number; z: number }, most = 48): number {
    let best = Infinity;
    if (this.any) this.pieces.near(p.x, p.z, most, (q) => {
      const l = Math.sqrt(q.len2), t = ((p.x - q.ax) * q.dx + (p.z - q.az) * q.dz) / q.len2, f = Math.min(1, Math.max(0, t)), v = (-(p.x - q.ax) * q.dz + (p.z - q.az) * q.dx) / l, up = p.y - q.ay - q.dy * f;
      if (up > -1) best = Math.min(best, Math.hypot(up, Math.max(0, Math.abs(v) - q.ah - q.dh * f), (t - f) * l));
    });
    return best < most ? best : Infinity;
  }

  /** On the raised part of a deck, for walkers. */
  paved(x: number, z: number): boolean { const y = this.height(x, z); return y !== null && y > (this.height(x, z, false) ?? -Infinity) + 0.01; }
}
