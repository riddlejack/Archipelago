// The tiles of the cliffs' mesh, taken apart and set out for the graphics card aside (aside.ts) for cliffs.ts.
import type { ColumnDoc } from './afar';
import { namer } from './bulge';
import { layOf, reachOf } from './ground-sums';

export interface CliffAsk {
  /** the files as they lie: every number of a kind in a column of its own (photocopy/bundle.py) */
  pos: ArrayBuffer; nor: ArrayBuffer; col: ArrayBuffer; quads: ArrayBuffer; ways: ArrayBuffer | null; whose: ArrayBuffer | null;
  tiles: { at: number[]; step: number; points: number; quads: number }[];
  /** whether to work out which way the mesh itself faces */
  faces: boolean;
  column: ColumnDoc | null;
}
export interface CliffTile { xyz: Float32Array; nk: Int8Array; rgba: Uint8Array; wk: Int8Array | null; ok: Float32Array | null; gk: Int8Array | null; idx: Uint32Array }

/** metres by which the shape of a tile's coarser steps may be out (coarser-sums.ts) */
export const OUT = [0.2, 0.6, 1.8, 5.4] as const;

/** A tile's own list of triangles, without the coarser ones behind it (Cliffs.thin). */
export const fine = (g: { userData: Record<string, unknown>; index: { array: ArrayLike<number> } | null }): Uint32Array => (g.userData.fine ?? g.index!.array) as Uint32Array;

export function cliffTiles({ pos, nor, col, quads, ways, whose, tiles, faces: turned, column }: CliffAsk): CliffTile[] {
  const P = new Uint8Array(pos), M = new Int8Array(nor), C = new Uint8Array(col), Q = new Int32Array(quads), W = ways && new Int8Array(ways), O = whose && new Uint8Array(whose);
  const n = tiles.reduce((s, t) => s + t.points, 0);
  let v = 0, q = 0;
  const out: CliffTile[] = [];
  for (const t of tiles) {
    const k = t.points, xyz = new Float32Array(k * 3), nk = new Int8Array(k * 4), rgba = new Uint8Array(k * 4);
    for (let a = 0; a < 3; a++) {
      let u = 0;
      for (let i = 0; i < k; i++) {
        const j = a * n + v + i;
        u = (u + (P[j] << 8) + P[3 * n + j]) & 65535;
        xyz[i * 3 + a] = t.at[a] + u * t.step;
      }
    }
    for (let a = 0; a < 4; a++) for (let i = 0; i < k; i++) { rgba[i * 4 + a] = C[a * n + v + i]; nk[i * 4 + a] = M[a * n + v + i]; }
    const wk = W && new Int8Array(k * 4);
    if (W && wk) for (let a = 0; a < W.length / n; a++) for (let i = 0; i < k; i++) wk[i * 4 + a] = W[a * n + v + i];
    const ok = O && new Uint8Array(k * 2);
    if (O && ok) for (let a = 0; a < 2; a++) for (let i = 0; i < k; i++) ok[i * 2 + a] = O[a * n + v + i];
    const idx = new Uint32Array(t.quads * 6), r = [0, 0, 0, 0];
    let u = 0;
    for (let i = 0; i < t.quads; i++) {
      for (let a = 0; a < 4; a++) r[a] = u += Q[q++];
      // cut each quad across its shorter diagonal, so that ledges stay sharp
      const far = (a: number, b: number) => (xyz[a * 3] - xyz[b * 3]) ** 2 + (xyz[a * 3 + 1] - xyz[b * 3 + 1]) ** 2 + (xyz[a * 3 + 2] - xyz[b * 3 + 2]) ** 2;
      const s = far(r[0], r[2]) <= far(r[1], r[3]) ? 0 : 1;
      idx.set([r[s], r[s + 1], r[s + 2], r[s], r[s + 2], r[(s + 3) % 4]], i * 6);
    }
    v += k;
    out.push({ xyz, nk, rgba, wk, ok: ok && new Float32Array(ok), gk: null, idx });
  }
  if (turned) faces(out, column).forEach((gk, i) => { out[i].gk = gk; });
  return out;
}

/** For every corner the way the mesh itself faces there: `gk`, or `bk` once its big forms are in it (bulge.ts). The survey's `nk` is finer, and says how the light falls; but stone laid on by it
 *  is drawn out wherever the two part. Corners on a tile's rim count the faces of its neighbours too. */
export function faces(tiles: CliffTile[], column: ColumnDoc | null): Int8Array[] {
  const rim: number[][] = [], names = namer(), sums = tiles.map(({ xyz: P, idx: I }) => {
    const sum = new Float32Array(P.length), uses = new Uint8Array(P.length / 3);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const k of [a, b, c]) for (let e = 0; e < 3; e++) sum[k + e] += n[e];
    }
    for (let i = 0; i < I.length; i += 6) for (const k of [I[i], I[i + 1], I[i + 2], I[i + 5]]) uses[k]++;
    return { P, sum, uses };
  });
  const who = sums.map(({ P, sum, uses }) => uses.reduce((of, u, k) => {
    if (u >= 4) return of;
    const id = names.of(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]), t = (rim[id] ??= [0, 0, 0]);
    for (let e = 0; e < 3; e++) t[e] += sum[k * 3 + e];
    return of.set(k, id);
  }, new Map<number, number>()));
  const step = column ? 127 / reachOf(column) : 0;
  return tiles.map((g, m) => {
    const { P, sum, uses } = sums[m], M = g.nk, out = new Int8Array(uses.length * 4);
    for (let k = 0; k < uses.length; k++) {
      const s = uses[k] < 4 ? rim[who[m].get(k)!] : [sum[k * 3], sum[k * 3 + 1], sum[k * 3 + 2]], o = k * 4, long = Math.hypot(s[0], s[1], s[2]); // not turned to the survey's side corner by corner, or it would swing right round between two of them
      for (let e = 0; e < 3; e++) out[o + e] = long ? Math.round((s[e] / long) * 127) : M[o + e];
      if (column) out[o + 3] = Math.round(layOf(column, P[k * 3], P[k * 3 + 2]) * step);
    }
    return out;
  });
}
