// WHAT HOUSES HIDE. In a street most of the world is behind the houses across it: the next streets with their people and cars, the ground
// all the way out, the bridge beyond. This is the town from straight above, in squares of 2.5 metres: for each how high the roof is that covers
// all of it, for horizon.ts to look over like land.
//
// It errs toward showing too much. A square counts only where a roof covers its neighbours too, so a gap between two houses is five metres
// wider here than it is, and never lost between two of the horizon's rays; and not where there is a way through underneath.
import type { Buildings } from './facade';

const CELL = 2.5, N = 1024, HALF = (N * CELL) / 2;
/** metres out to which houses are looked for */
export const OUT = 1200;

export class Roofs {
  /** the highest there is */
  readonly most: number = -Infinity;
  private readonly top: Float32Array;
  /** the same without the caution: a house told in parts, one on the other, has undersides all through it and is missing above */
  private readonly all: Float32Array;

  /** `solid`: landmarks told in parts are built with the bridges and not with the houses. They come into `roughly` alone, a few at a time (`more`). */
  constructor(b: Buildings, ground: (x: number, z: number) => number, private readonly solid: readonly { geometry: unknown }[] = []) {
    const top = new Float32Array(N * N).fill(-Infinity), open = new Uint8Array(N * N), S = b.spans, out = (this.top = new Float32Array(N * N).fill(-Infinity));
    this.all = top;
    if (!S) return;
    for (const c of b.group.children) {
      const g = (c as unknown as { geometry: { index: { array: Uint32Array }; boundingBox: { min: { x: number; z: number }; max: { x: number; z: number } }; attributes: Record<string, { array: Float32Array | Int8Array }> } }).geometry, { min, max } = g.boundingBox;
      if (max.x < -HALF || max.z < -HALF || min.x > HALF || min.z > HALF) continue;
      const ix = g.index.array, P = g.attributes.position.array, K = g.attributes.nk.array;
      for (let i = 0; i < ix.length; i += 3) {
        const faces = K[ix[i] * 4 + 1], deck = K[ix[i] * 4 + 3] > 14.5 && K[ix[i] * 4 + 3] < 18.5;
        if (faces > 25 && !deck) fill(P, ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3, 0, (k, y) => { if (y > top[k]) top[k] = y; });
        // (whatever faces down is over a way through, a yard or a loading bay; and under a bridge one sees on)
        else if (faces < -25 || deck) fill(P, ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3, 1, (k) => { open[k] = 1; });
      }
    }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      let low = Infinity;
      for (let v = -N; v <= N && low > -Infinity; v += N) for (let u = -1; u <= 1; u++) { const k = j * N + i + u + v; low = Math.min(low, open[k] ? -Infinity : top[k]); }
      // paving and terraces are roofs too, of a kind
      if (low === -Infinity || low < ground((i + 0.5) * CELL - HALF, (j + 0.5) * CELL - HALF) + 2.5) continue;
      out[j * N + i] = low;
      if (low > this.most) (this as { most: number }).most = low;
    }
  }

  at(x: number, z: number): number { return look(this.top, x, z); }

  private taken = 0;
  /** Takes in some more of the landmarks, for a millisecond or two of a frame. */
  more(): void {
    for (const t = performance.now(); this.taken < this.solid.length && performance.now() - t < 1.5; this.taken++) {
      const g = this.solid[this.taken].geometry as { index: { array: Uint32Array }; boundingBox: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; attributes: Record<string, { array: Float32Array | Int8Array }> }, { min, max } = g.boundingBox;
      if (max.y - min.y < 6 || max.x < -HALF || max.z < -HALF || min.x > HALF || min.z > HALF) continue; // (a bare deck: one sees on under it)
      const ix = g.index.array, P = g.attributes.position.array, K = g.attributes.nk.array;
      for (let i = 0; i < ix.length; i += 3) if (K[ix[i] * 4 + 1] > 25) fill(P, ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3, 0, (k, y) => { if (y > this.all[k]) this.all[k] = y; });
    }
  }

  /** The roof here, for a sign or a name that may as well be missing: for what is left out of the picture, ask `at`. */
  roughly(x: number, z: number): number { return look(this.all, x, z); }
}

function look(m: Float32Array, x: number, z: number): number {
  const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
  return i < 0 || j < 0 || i >= N || j >= N ? -Infinity : m[j * N + i];
}

/** The squares whose middle a triangle covers, or with `wide` whichever it may touch, and its height there. */
function fill(P: ArrayLike<number>, a: number, b: number, c: number, wide: 0 | 1, put: (k: number, y: number) => void): void {
  const [ax, az, bx, bz, cx, cz] = [a, a + 2, b, b + 2, c, c + 2].map((k) => (P[k] + HALF) / CELL), D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (Math.abs(D) < 1e-4) return;
  const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5 - wide)), i1 = Math.min(N - 1, Math.max(ax, bx, cx) - 0.5 + wide), j1 = Math.min(N - 1, Math.max(az, bz, cz) - 0.5 + wide);
  for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5 - wide)); j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i + 0.5, z = j + 0.5, u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D;
    if (wide || (u >= -1e-3 && v >= -1e-3 && u + v <= 1.001)) put(j * N + i, P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v);
  }
}
