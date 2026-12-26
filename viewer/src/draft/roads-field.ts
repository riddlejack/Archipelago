// HOW FAR IT IS TO THE NEAREST KERB. All the carriageways of a place as one signed distance: metres to their edge, less than nothing
// on the tar. Where two of them meet at an angle the corner is rounded for cars to turn, by the very circle that touches both.
import { Files, type Knot, type Way } from './roads-net';

interface Piece { q: number; ax: number; az: number; ux: number; uz: number; l: number; /** whether the way ends here, at its start and at its end, and how far it is drawn out there */ a: number; b: number; s: number; /** the way the piece before runs, and the next */ px: number; pz: number; nx: number; nz: number; /** its middle, and how far from there it can matter at the least */ mx: number; mz: number; far: number }

const REACH = 13;
/** the radius of a street corner */
const TURN = 4.5;
/** how far back such a corner may lie from where the two edges meet: between two streets at a sharp angle it is as pointed as that asks for */
const NOSE = 3;
/** and how far from the farther edge its circle still counts */
const NEAR = 5.8;
/** a whole part of the 16 metres that the pieces are filed by */
const FINE = 4;

export class Field {
  private readonly pieces = new Files<Piece>(16);
  private readonly knots = new Files<Knot>(16);
  /** the way nearest to the spot asked for last, and how far along it that was */
  who = -1; along = 0;
  readonly ways: readonly Way[];
  private readonly d: Float64Array; private readonly nx: Float64Array; private readonly nz: Float64Array; private readonly side: Uint8Array; private readonly at: Float64Array;
  private readonly met: Int32Array;
  private i16 = NaN; private j16 = NaN; private list: readonly Piece[] = [];
  /** for each square of `FINE` metres that somebody has read in, what of the list above can matter there */
  private readonly few = new Map<number, readonly Piece[]>();
  private i4 = NaN; private j4 = NaN; private short: readonly Piece[] = [];

  constructor(ways: readonly Way[], knots: readonly Knot[], drawn = true) {
    this.ways = ways;
    const n = ways.length;
    this.d = new Float64Array(n).fill(99); this.nx = new Float64Array(n); this.nz = new Float64Array(n); this.side = new Uint8Array(n); this.at = new Float64Array(n); this.met = new Int32Array(n);
    ways.forEach((w, q) => {
      const { x, z, s, n } = w.line, r = w.half + REACH;
      for (let i = 0; i + 1 < n; i++) {
        const l = s[i + 1] - s[i], ux = (x[i + 1] - x[i]) / l, uz = (z[i + 1] - z[i]) / l, c = Math.max(1, Math.ceil(l / 24));
        const p: Piece = { q, ax: x[i], az: z[i], ux, uz, l, a: i ? -1 : drawn ? w.out[0] : 0, b: i + 2 < n ? -1 : drawn ? w.out[1] : 0, s: s[i], px: i ? x[i] - x[i - 1] : 0, pz: i ? z[i] - z[i - 1] : 0, nx: i + 2 < n ? x[i + 2] - x[i + 1] : 0, nz: i + 2 < n ? z[i + 2] - z[i + 1] : 0, mx: x[i] + (ux * l) / 2, mz: z[i] + (uz * l) / 2, far: 0 };
        p.far = l / 2 + Math.max(0, p.a) + Math.max(0, p.b) + 1.4143 * w.half + 0.01;
        const seen = new Set<string>();
        for (let k = 0; k < c; k++) { // a long slanting piece is not filed under all of its box
          const x0 = p.ax + (ux * l * k) / c, z0 = p.az + (uz * l * k) / c, x1 = p.ax + (ux * l * (k + 1)) / c, z1 = p.az + (uz * l * (k + 1)) / c;
          for (let j = Math.floor((Math.min(z0, z1) - r) / 16); j <= Math.floor((Math.max(z0, z1) + r) / 16); j++) for (let h = Math.floor((Math.min(x0, x1) - r) / 16); h <= Math.floor((Math.max(x0, x1) + r) / 16); h++) {
            const key = `${h},${j}`;
            if (!seen.has(key)) { seen.add(key); this.pieces.put(p, h * 16 + 8, j * 16 + 8); }
          }
        }
      }
    });
    for (const k of knots) if (k.arms.length > 2) this.knots.put(k, k.x - 20, k.z - 20, k.x + 20, k.z + 20);
  }

  /** Is there a carriageway within reach of this square of 16 metres? */
  any(x: number, z: number): boolean { return this.pieces.at(x, z).length > 0; }

  /** Metres to the edge of the nearest carriageway, 99 where none is near. `but`: only of ways before this one; `round`: with
   *  the corners rounded, and as if a way did not stop where another takes over. */
  read(x: number, z: number, but = Infinity, round = true): number {
    const { d, nx, nz, side, at, met, ways } = this;
    let best = 99, many = 0;
    this.who = -1;
    let list: readonly Piece[];
    if (round && but === Infinity) {
      const i4 = Math.floor(x / FINE), j4 = Math.floor(z / FINE);
      if (i4 !== this.i4 || j4 !== this.j4) { this.i4 = i4; this.j4 = j4; this.short = this.within(i4, j4); }
      list = this.short;
    } else {
      const i16 = Math.floor(x / 16), j16 = Math.floor(z / 16);
      if (i16 !== this.i16 || j16 !== this.j16) { this.i16 = i16; this.j16 = j16; this.list = this.pieces.at(x, z); }
      list = this.list;
    }
    for (let h = 0; h < list.length; h++) {
      const p = list[h];
      if (p.q >= but) continue;
      // (whatever its edge is measured by, it is no nearer than this: neither the nearest nor one of two that make a corner)
      const mx = x - p.mx, mz = z - p.mz, far = p.far + 1.4143 * (best > NEAR ? best : NEAR);
      if (mx * mx + mz * mz > far * far) continue;
      const ox = x - p.ax, oz = z - p.az, s = ox * p.ux + oz * p.uz, half = ways[p.q].half;
      let v: number, ex = 0, ez = 0, flank = 1;
      const past = s < 0 ? -s : s - p.l, end = s < 0 ? p.a : p.b;
      if (past <= 0 || (end >= 0 && past <= end)) { const t = ox * -p.uz + oz * p.ux; v = Math.abs(t); ex = t < 0 ? p.uz : -p.uz; ez = t < 0 ? -p.ux : p.ux; v -= half; if (past > 0) v = Math.max(v, past - end); else if (!round) { if (p.a >= 0) v = Math.max(v, -s - p.a); if (p.b >= 0) v = Math.max(v, s - p.l - p.b); } } else if (end >= 0) { // it ends square
        v = Math.max(Math.abs(ox * -p.uz + oz * p.ux) - half, past - end); flank = 0;
      } else { // round a joint of it, but only where the piece that joins on there does not lie
        const f = s < 0 ? 0 : p.l;
        if (s < 0 ? ox * p.px + oz * p.pz < 0 : (ox - p.ux * f) * p.nx + (oz - p.uz * f) * p.nz > 0) continue;
        ex = ox - p.ux * f; ez = oz - p.uz * f; const l = Math.sqrt(ex * ex + ez * ez) || 1; ex /= l; ez /= l; v = l - half; }
      if (d[p.q] === 99) met[many++] = p.q;
      if (v < d[p.q]) { d[p.q] = v; nx[p.q] = ex; nz[p.q] = ez; side[p.q] = flank; at[p.q] = p.s + Math.min(Math.max(s, 0), p.l); }
      if (v < best) { best = v; this.who = p.q; this.along = at[p.q]; }
    }
    if (round && best > -0.01 && best < TURN && many > 1 && this.knots.at(x, z).length && this.close(x, z)) {
      for (let i = 0; i < many; i++) for (let j = i + 1; j < many; j++) {
        const a = met[i], b = met[j];
        if (d[a] >= NEAR || d[b] >= NEAR || !side[a] || !side[b]) continue;
        const c = nx[a] * nx[b] + nz[a] * nz[b], k = 1 - c * c;
        if (k < 0.12) continue;
        const half = Math.sqrt((1 + c) / 2), r = Math.min(TURN, 0.8 * Math.min(ways[a].half, ways[b].half) + 1.5, c < 0 ? (NOSE * half) / (1 - half) : TURN), u = d[a] - r, w = d[b] - r;
        // between the two radii that meet the edges, on the corner's side of the circle's middle (where the angle is sharp that is farther from one edge than the circle is wide)
        if (c * w - u <= 0 || c * u - w <= 0) continue;
        const v = r - Math.sqrt((u * u + w * w - 2 * u * w * c) / k);
        if (v < best) best = v;
      }
    }
    for (let i = 0; i < many; i++) d[met[i]] = 99;
    return best;
  }
  /** The pieces that a square of `FINE` metres has to ask: where a street runs past all of it, none that is farther everywhere than that one is anywhere, nor near enough to make a corner. */
  private within(i: number, j: number): readonly Piece[] {
    const key = (i + 4096) * 8192 + j + 4096, had = this.few.get(key); // (larger ones are no small whole numbers, and slow to look up)
    if (had) return had;
    const x0 = i * FINE, z0 = j * FINE, x = x0 + FINE / 2, z = z0 + FINE / 2, all = this.pieces.at(x, z);
    let most = Infinity;
    if (all.length > 2) for (const p of all) {
      let t = 0, on = true;
      for (let c = 0; c < 4 && on; c++) { const ox = x0 + (c & 1) * FINE - p.ax, oz = z0 + (c >> 1) * FINE - p.az, s = ox * p.ux + oz * p.uz; on = s >= 0 && s <= p.l; t = Math.max(t, Math.abs(oz * p.ux - ox * p.uz)); }
      if (on) most = Math.min(most, t - this.ways[p.q].half);
    }
    let few = all;
    if (most < Infinity) {
      const v = Math.max(NEAR, most) + 0.05;
      few = all.filter((p) => {
        const ox = x - p.ax, oz = z - p.az, s = Math.min(p.l, Math.max(0, ox * p.ux + oz * p.uz)), dx = ox - p.ux * s, dz = oz - p.uz * s;
        return Math.sqrt(dx * dx + dz * dz) - FINE * 0.7072 - Math.max(0, p.a, p.b) < Math.sqrt((v + this.ways[p.q].half) ** 2 + v * v);
      });
    }
    this.few.set(key, few);
    return few;
  }
  private close(x: number, z: number): boolean { for (const k of this.knots.at(x, z)) if (Math.hypot(k.x - x, k.z - z) < 20) return true; return false; }

  /** The distance read over a square: `half` metres each way, n points a side. */
  sheet(half: number, n: number): Float32Array {
    const out = new Float32Array(n * n).fill(99), cell = (2 * half) / n, per = Math.round(16 / cell), at = (i: number) => (i + 0.5) * cell - half;
    // square by square, each a quarter of the last: where its middle is far from any edge all of it is alike
    const go = (a: number, b: number, w: number): void => {
      if (w === 1) { out[b * n + a] = this.read(at(a), at(b)); return; }
      const v = this.read(at(a + (w - 1) / 2), at(b + (w - 1) / 2));
      if (Math.abs(v) > (w * cell) * 0.72 + 0.6) { for (let j = b; j < b + w; j++) out.fill(v, j * n + a, j * n + a + w); return; }
      const h = w / 2;
      go(a, b, h); go(a + h, b, h); go(a, b + h, h); go(a + h, b + h, h);
    };
    for (let b = 0; b < n; b += per) for (let a = 0; a < n; a += per) if (this.any(at(a), at(b))) go(a, b, per);
    return out;
  }
}

/** The lines along which a sheet is nothing, each a row of x, z; closed ones say their first point again at the end. The tar is on the left hand. */
export function contours(g: Float32Array, half: number, n: number): number[][] {
  // a crossing is known by the edge of the grid it lies on: 2 k for the one to the right of point k, 2 k + 1 for the one below it
  const cell = (2 * half) / n, to = new Int32Array(2 * n * n), from = new Uint8Array(2 * n * n), begun: number[] = [], out: number[][] = [];
  const go = (p: number, q: number): void => { to[p] = q + 1; from[q] = 1; begun.push(p); };
  for (let j = 0; j + 1 < n; j++) for (let i = 0, k = j * n; i + 1 < n; i++, k++) {
    const a = g[k] < 0, b = g[k + 1] < 0, c = g[k + n + 1] < 0, d = g[k + n] < 0;
    if (a === b && b === c && c === d) continue;
    if (Math.max(g[k], g[k + 1], g[k + n], g[k + n + 1]) > 50) continue;
    const N = 2 * k, E = 2 * (k + 1) + 1, S = 2 * (k + n), W = 2 * k + 1;
    switch ((a ? 1 : 0) + (b ? 2 : 0) + (c ? 4 : 0) + (d ? 8 : 0)) {
      case 1: go(N, W); break; case 2: go(E, N); break; case 4: go(S, E); break; case 8: go(W, S); break;
      case 3: go(E, W); break; case 6: go(S, N); break; case 12: go(W, E); break; case 9: go(N, S); break;
      case 14: go(W, N); break; case 13: go(N, E); break; case 11: go(E, S); break; case 7: go(S, W); break;
      case 5: go(N, W); go(S, E); break; case 10: go(E, N); go(W, S); break;
    }
  }
  const walk = (first: number): void => {
    const p: number[] = [];
    let e = first;
    for (;;) {
      const k = e >> 1, i = k % n, j = (k - i) / n, f = g[k] / (g[k] - g[e & 1 ? k + n : k + 1]), next = to[e] - 1;
      p.push((i + 0.5 + (e & 1 ? 0 : f)) * cell - half, (j + 0.5 + (e & 1 ? f : 0)) * cell - half);
      to[e] = 0;
      if (next === first) { p.push(p[0], p[1]); break; }
      if (next < 0) break;
      e = next;
    }
    if (p.length >= 8) out.push(p);
  };
  for (const e of begun) if (!from[e] && to[e]) walk(e);
  for (const e of begun) if (to[e]) walk(e);
  return out;
}

/** What `fill` writes on, kept from one area to the next: a town has fifty thousand. (Lists that are emptied and filled again would be laid out anew each time.) */
interface Slate { first: Int32Array; at: Float64Array; next: Int32Array; cuts: Float64Array }
const slates: Slate[] = [];
/** Whether the spots of a sheet lie in an area: even and odd crossings, row by row. Calls back with each run of cells. */
export function fill(rings: ArrayLike<number>[], half: number, n: number, run: (row: number, from: number, to: number) => void): void {
  // (whoever is called back may fill as well, on a slate of its own)
  const cell = (2 * half) / n, own = slates.pop() ?? { first: new Int32Array(2048).fill(-1), at: new Float64Array(256), next: new Int32Array(256), cuts: new Float64Array(64) };
  if (own.first.length < n) own.first = new Int32Array(n).fill(-1);
  const first = own.first;
  let { at, next, cuts } = own, many = 0, top = n, end = -1;
  // each side tells the rows it crosses where it does: `next` strings together those of one row, and `first` says where that begins
  for (const p of rings) for (let i = 0, m = p.length, k = m - 2; i < m; k = i, i += 2) {
    const a = p[i + 1], b = p[k + 1], lo = a < b ? a : b, hi = a < b ? b : a;
    if (lo === hi) continue;
    // (one row more at each end, for what is asked is asked of the row's own middle)
    for (let j = Math.max(0, Math.floor((lo + half) / cell - 0.5)), to = Math.min(n - 1, Math.ceil((hi + half) / cell - 0.5)); j <= to; j++) {
      const z = (j + 0.5) * cell - half;
      if (a > z === b > z) continue;
      if (many === at.length) { const w = new Float64Array(many * 4), v = new Int32Array(many * 4); w.set(at); v.set(next); own.at = at = w; own.next = next = v; }
      next[many] = first[j]; first[j] = many;
      at[many++] = ((p[k] - p[i]) * (z - a)) / (b - a) + p[i];
      if (j < top) top = j;
      if (j > end) end = j;
    }
  }
  for (let j = top; j <= end; j++) {
    let c = 0;
    // (in their order along the row)
    for (let q = first[j]; q >= 0; q = next[q]) {
      if (c === cuts.length) { const w = new Float64Array(c * 4); w.set(cuts); own.cuts = cuts = w; }
      const v = at[q];
      let k = c++;
      for (; k > 0 && cuts[k - 1] > v; k--) cuts[k] = cuts[k - 1];
      cuts[k] = v;
    }
    first[j] = -1;
    for (let k = 0; k + 1 < c; k += 2) { const a = Math.max(0, Math.ceil((cuts[k] + half) / cell - 0.5)), b = Math.min(n - 1, Math.floor((cuts[k + 1] + half) / cell - 0.5)); if (b >= a) run(j, a, b); }
  }
  slates.push(own);
}

/** The part of a triangle where f is more than nothing, f lying straight between its corners. Corners are rows of numbers. */
export function clipped(p: number[][], f: number[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length, a = f[i] >= 0, b = f[j] >= 0;
    if (a) out.push(p[i]);
    if (a !== b) { const t = f[i] / (f[i] - f[j]); out.push(p[i].map((v, k) => v + (p[j][k] - v) * t)); }
  }
  return out;
}
