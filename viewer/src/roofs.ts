// WHAT HOUSES HIDE. In a street most of the world is behind the houses across it: the next streets with their people and cars, the ground
// all the way out, the bridge beyond. This is the town from straight above, in squares of 2.5 metres: for each how high the roof is that covers
// all of it, for horizon.ts to look over like land.
//
// It errs toward showing too much. A square counts only where a roof covers its neighbours too, so a gap between two houses is five metres
// wider here than it is, and never lost between two of the horizon's rays; and not where there is a way through underneath.
// A house without walls down to the ground, or to a roof below it, is none: the tracks and the ballast over Dumbo's streets are told as one, a kilometre long
// and 36 metres up, and to whoever rode beneath them the town beyond the next forty metres was gone, all but its water tanks and fire escapes.
import type { Buildings } from './facade';

const CELL = 2.5, N = 1024, HALF = (N * CELL) / 2;
/** metres out to which houses are looked for */
export const OUT = 1200;
/** what begins so far over what is under it does not stand on it, and what a wall is at least high, metres */
const ALOFT = 3, WALL = 1.2;

export class Roofs {
  /** the highest there is */
  readonly most: number = -Infinity;
  /** ... of whatever stands there, also of what hides nothing (`roughly`) */
  peak = -Infinity;
  private readonly top: Float32Array;
  /** the same without the caution: a house told in parts, one on the other, has undersides all through it and is missing above */
  private readonly all: Float32Array;

  /** each square by itself: how high it is roofed over without a way through */
  private readonly sure: Float32Array;

  /** `solid`: landmarks told in parts are built with the bridges and not with the houses. They come in a few at a time (`more`), into `roughly`
   *  alone if nothing is to be left out behind them (`behind`). */
  constructor(b: Buildings, private readonly ground: (x: number, z: number) => number, private readonly solid: readonly { geometry: unknown }[] = [], private readonly behind = true) {
    const top = new Float32Array(N * N).fill(-Infinity), open = new Uint8Array(N * N), S = b.spans;
    this.top = new Float32Array(N * N).fill(-Infinity);
    this.all = top;
    this.sure = new Float32Array(N * N).fill(-Infinity);
    if (!S) return;
    const about = b.group.children.map((c) => (c as unknown as { geometry: Told }).geometry).filter(({ boundingBox: { min, max } }) => max.x >= -HALF && max.z >= -HALF && min.x <= HALF && min.z <= HALF);
    const foot = new Float32Array(1 << 16).fill(Infinity), walled = new Uint8Array(1 << 16), hangs = new Uint8Array(1 << 16), aloft: { y: number; P: ArrayLike<number>; a: number; b: number; c: number }[] = [];
    for (const g of about) {
      const ix = g.index.array, P = g.attributes.position.array, K = g.attributes.nk.array, W = g.attributes.wall.array;
      for (let i = 0; i < ix.length; i += 3) {
        const id = W[ix[i] * 4 + 3], p = P[ix[i] * 3 + 1], q = P[ix[i + 1] * 3 + 1], r = P[ix[i + 2] * 3 + 1], low = Math.min(p, q, r), faces = K[ix[i] * 4 + 1];
        if (low < foot[id]) foot[id] = low;
        if (faces > -25 && faces < 25 && Math.max(p, q, r) - low > WALL) walled[id] = 1;
      }
    }
    for (const g of about) {
      const ix = g.index.array, P = g.attributes.position.array, K = g.attributes.nk.array, W = g.attributes.wall.array;
      for (let i = 0; i < ix.length; i += 3) {
        const faces = K[ix[i] * 4 + 1], deck = K[ix[i] * 4 + 3] > 14.5 && K[ix[i] * 4 + 3] < 18.5;
        const id = W[ix[i] * 4 + 3];
        if (faces > 25 && !hangs[id]) hangs[id] = !walled[id] || foot[id] > ground(P[ix[i] * 3], P[ix[i] * 3 + 2]) + ALOFT ? 2 : 1;
        if (faces > 25 && !deck && hangs[id] === 2) aloft.push({ y: walled[id] ? foot[id] : P[ix[i] * 3 + 1], P, a: ix[i] * 3, b: ix[i + 1] * 3, c: ix[i + 2] * 3 });
        else if (faces > 25 && !deck) fill(P, ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3, 0, (k, y) => { if (y > top[k]) top[k] = y; });
        // (whatever faces down is over a way through, a yard or a loading bay; and under a bridge one sees on)
        else if (faces < -25 || deck) fill(P, ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3, 1, (k) => { open[k] = 1; });
      }
    }
    // (an upper part may stand on a lower one)
    for (const f of aloft.sort((p, q) => p.y - q.y)) fill(f.P, f.a, f.b, f.c, 0, (k, y) => { if (top[k] < f.y - ALOFT) open[k] = 1; else if (y > top[k]) top[k] = y; });
    for (let k = 0; k < N * N; k++) { if (!open[k]) this.sure[k] = top[k]; if (top[k] > this.peak) this.peak = top[k]; }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (top[j * N + i] > -Infinity) this.settle(j * N + i);
  }

  at(x: number, z: number): number { return look(this.top, x, z); }

  private taken = 0;
  /** faces of the landmarks met on the way straight up through each square: which square, and how high, underside or top */
  private met: { k: Uint32Array; y: Float32Array; under: Uint8Array; n: number } | null = null;
  private last: Generator<undefined, void> | null = null;
  /** grows when there is more to hide behind: whoever looked before looks again (horizon.ts) */
  told = 0;

  /** Takes in some more of the landmarks, for a millisecond or two of a frame. */
  more(): void {
    if (this.done) return;
    const t = performance.now();
    for (; this.taken < this.solid.length && performance.now() - t < 1.5; this.taken++) this.take(this.solid[this.taken].geometry as Told);
    if (this.taken < this.solid.length) return;
    if (!this.behind || !this.met) { this.done = true; return; }
    this.last ??= this.stand(this.met);
    while (performance.now() - t < 1.5) if (this.last.next().done) { this.done = true; this.met = this.last = null; this.told++; return; }
  }
  private done = false;

  private take({ index: { array: ix }, boundingBox: { min, max }, attributes }: Told): void {
    if (max.x < -HALF || max.z < -HALF || min.x > HALF || min.z > HALF) return;
    const P = attributes.position.array, K = attributes.nk.array, high = max.y - min.y >= 6; // (a bare deck: one sees on under it)
    for (let i = 0; i < ix.length; i += 3) {
      const faces = K[ix[i] * 4 + 1];
      if (!faces) continue;
      fill(P, ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3, 0, (k, y) => {
        if (high && faces > 25 && y > this.all[k]) { this.all[k] = y; if (y > this.peak) this.peak = y; }
        if (!this.behind) return;
        const m = (this.met ??= { k: new Uint32Array(1 << 16), y: new Float32Array(1 << 16), under: new Uint8Array(1 << 16), n: 0 });
        if (m.n === m.k.length) { m.k = longer(m.k); m.y = longer(m.y); m.under = longer(m.under); }
        m.k[m.n] = k; m.y[m.n] = y; m.under[m.n++] = faces < 0 ? 1 : 0;
      });
    }
  }

  /** How high the landmarks stand without a gap from the ground, or from the house they are built on: every part is closed, so whoever goes
   *  straight up is inside as long as they have met more undersides than tops. A tower on legs, a deck and an arch hide nothing. Then the
   *  squares about them once more, with the same caution as for the houses. */
  private *stand({ k: K, y: Y, under, n }: NonNullable<Roofs['met']>): Generator<undefined, void> {
    const { sure, ground } = this, from = new Uint32Array(N * N + 1);
    for (let i = 0; i < n; i++) from[K[i] + 1]++;
    for (let k = 0; k < N * N; k++) from[k + 1] += from[k];
    yield;
    const next = from.slice(), order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[next[K[i]]++] = i;
    yield;
    // (parts laid one on the other share a plane, or miss it by a finger: undersides first)
    const at = (i: number): number => Y[i] - (under[i] ? 0.06 : 0), touched: number[] = [];
    for (let k = 0; k < N * N; k++) {
      if (!(k & 4095)) yield;
      if (from[k] === from[k + 1]) continue;
      const list = Array.from(order.subarray(from[k], from[k + 1])).sort((a, b) => at(a) - at(b));
      let foot = Math.max(ground(((k % N) + 0.5) * CELL - HALF, (Math.floor(k / N) + 0.5) * CELL - HALF), sure[k]) + 0.5, deep = 0, up = -Infinity;
      for (const i of list) {
        if (under[i]) { if (!deep && Y[i] > foot) break; deep++; } else if (deep) { deep--; up = Y[i]; if (!deep) foot = Math.max(foot, up + 0.06); }
      }
      if (up > sure[k]) { sure[k] = up; touched.push(k); }
    }
    for (let q = 0; q < touched.length; q++) {
      if (!(q & 511)) yield;
      for (let v = -N; v <= N; v += N) for (let u = -1; u <= 1; u++) this.settle(touched[q] + u + v);
    }
  }

  /** A square is as high as the lowest of its neighbours and itself. */
  private settle(k: number): void {
    const i = k % N, j = Math.floor(k / N), { sure } = this;
    if (i < 1 || j < 1 || i > N - 2 || j > N - 2) return;
    let low = Infinity;
    for (let v = -N; v <= N && low > -Infinity; v += N) for (let u = -1; u <= 1; u++) low = Math.min(low, sure[k + u + v]);
    // paving and terraces are roofs too, of a kind
    if (low === -Infinity || low < this.ground((i + 0.5) * CELL - HALF, (j + 0.5) * CELL - HALF) + 2.5) return;
    this.top[k] = low;
    if (low > this.most) (this as { most: number }).most = low;
  }

  /** The roof here, for a sign or a name that may as well be missing: for what is left out of the picture, ask `at`. */
  roughly(x: number, z: number): number { return look(this.all, x, z); }
}

interface Told { index: { array: Uint32Array }; boundingBox: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; attributes: Record<string, { array: Float32Array | Int8Array }> }

function longer<T extends Uint32Array | Float32Array | Uint8Array>(a: T): T { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; }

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
