// The shore: where the land's snow ends and the lake's ice begins. Made once at mount from the cut's rasters (no
// three here but the geometry at the end):
//   shapeLake   the snow lying on the lake, as the record's wind leaves it: drift tails running downwind off
//               the bank, a drift against the bank where the wind blows onto it, a few wind-packed fields far
//               out, and bare black ice scoured between them. It rewrites the lake's heights (the snow is
//               geometry, a few centimetres to fifteen) and returns a raster for the top's material.
//   shoreline   the zero contour of the shore distance, as smoothed polylines (for the bank).
import { noise } from './ground-tex';
import { carveLand } from './snow-sastrugi';
import type { CutFrame } from './terrain';

/** what shapeLake hands the material, per cell (RGBA float): depth (m), tail (0..1), field (0..1), upwind fetch to land (m, capped) */
export interface LakeSnow {
  n: number;
  data: Float32Array;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The lake's snow on the record's wind. `wind` is the unit vector (slab x, z) the wind blows toward (terrain.ts
 * windToward). Heights of lake cells (shore distance under 0) are replaced by the snow's depth, blended
 * into what was there over the last 0.6 m before the shore, where the bank stands. Where the cut is squeezed
 * (meta G under about 0.5) the old snow stays. `frame` (terrain.ts frameOf): the snow's fields are laid in the 60 m
 * cut's frame (a place here less frame.origin), so a larger cut has the same drifts where the two overlap.
 */
export function shapeLake(heights: Float32Array, meta: Uint8Array, n: number, size: number, wind: [number, number], frame: CutFrame): LakeSnow {
  const cell = size / (n - 1);
  const half = size / 2;
  const [ox, oz] = frame.origin;
  const sdAt = (i: number): number => ((meta[i * 4] - 128) / 127) * 32;
  const sdXZ = (x: number, z: number): number => {
    const fc = (x + half) / cell;
    const fr = (z + half) / cell;
    if (fc < 0 || fr < 0 || fc > n - 1 || fr > n - 1) return -99; // off the slab: open lake
    const c0 = Math.min(n - 2, Math.floor(fc));
    const r0 = Math.min(n - 2, Math.floor(fr));
    const tc = fc - c0;
    const tr = fr - r0;
    const i = r0 * n + c0;
    return (sdAt(i) * (1 - tc) + sdAt(i + 1) * tc) * (1 - tr) + (sdAt(i + n) * (1 - tc) + sdAt(i + n + 1) * tc) * tr;
  };
  const [wx, wz] = wind;
  const depth = new Float32Array(n * n);
  const data = new Float32Array(n * n * 4);
  const STEP = 0.15;
  const FETCH = 26;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      const sd = sdAt(i);
      if (sd >= 0.2) continue;
      const x = -half + c * cell;
      const z = -half + r * cell;
      // upwind to the bank: the fetch the tail has run
      let F = FETCH;
      for (let t = STEP; t < FETCH; t += STEP) {
        if (sdXZ(x - wx * t, z - wz * t) > 0) {
          F = t;
          break;
        }
      }
      // downwind to the bank: the drift the wind piles against it
      let G = 9;
      for (let t = STEP; t < 2.6; t += STEP) {
        if (sdXZ(x + wx * t, z + wz * t) > 0) {
          G = t;
          break;
        }
      }
      // the tail's streak: what the bank let go at this place across the wind; tails run straight down it,
      // wandering a little, the strongest furthest (in the 60 m cut's frame)
      const across = -(x - ox) * wz + (z - oz) * wx;
      const along = (x - ox) * wx + (z - oz) * wz;
      // (a tail wanders as it runs, more the further it has run; it thins as it goes, and its edges are feathered
      // by the gusts: fine fingers of snow long down the wind, more of them toward its end)
      const wander = (1.3 * noise(along / 9, 5.5, 31) + 0.45 * noise(along / 3.1, 8.1, 32)) * Math.min(1, F / 5);
      const ac = across + wander;
      const streak = 0.5 + 0.32 * noise(ac / 6.5, 3.1, 11) + 0.2 * noise(ac / 2.3, 7.7, 12) + 0.1 * noise(ac / 0.9 + along / 17, 1.3, 13);
      const feather = (0.12 * noise(along / 1.1, ac / 0.18, 14) + 0.06 * noise(along / 0.35, ac / 0.07, 15)) * (0.35 + Math.min(1, F / 7));
      // (and it breaks: the wind lifts it off the ice in places and lays it down again further on)
      const lay = noise(along / 2.6, ac / 1.3, 33) + 0.5 * noise(along / 1.1, ac / 0.5, 34);
      const tail = smooth(0.5, 0.55, streak + feather + 0.12 * Math.exp(-F / 0.8) - F * 0.011) * smooth(-0.32, -0.02, lay + 0.3 * Math.exp(-F / 2.5)) * (F < FETCH ? 1 : 0);
      const tailD = tail * (0.03 + 0.11 * Math.exp(-F / 4.5)) * (0.65 + 0.5 * streak);
      // against the bank where the wind blows onto it
      const drift = G < 9 ? Math.pow(Math.max(0, 1 - G / 2.4), 1.6) * (0.1 + 0.05 * noise(across / 2, 0.5, 15)) : 0;
      // the wind-packed fields far out: long down the wind, a few to a side
      const fn = noise(along / 11, across / 2.6, 21) * 0.6 + noise(along / 4, across / 1.1, 22) * 0.3 + noise((x - ox) / 7, (z - oz) / 7, 23) * 0.25
        + noise(along / 1.2, across / 0.3, 24) * 0.11 + noise(along / 0.4, across / 0.1, 25) * 0.05;
      const field = smooth(0.43, 0.5, fn) * smooth(-0.3, 0.0, noise(along / 2.2, across / 1.1, 26) + 0.5 * noise(along / 0.9, across / 0.4, 27));
      const fieldD = field * (0.02 + 0.03 * smooth(0.5, 0.9, fn));
      // (soft maximum: where two meet the snow is one drift, not a seam)
      const k = 0.02;
      let d = Math.max(tailD, drift, fieldD);
      d += (k * Math.exp(-Math.abs(tailD - fieldD) / k)) * Math.min(tail, field) * 0.5;
      depth[i] = d;
      data[i * 4 + 1] = tail;
      data[i * 4 + 2] = field;
      data[i * 4 + 3] = Math.min(F, FETCH);
    }
  }
  // a cell's blur, so the edges are the shader's to draw and no grid shows in them
  const blurred = new Float32Array(depth);
  for (let r = 1; r < n - 1; r++) {
    for (let c = 1; c < n - 1; c++) {
      const i = r * n + c;
      blurred[i] = (depth[i] * 4 + (depth[i - 1] + depth[i + 1] + depth[i - n] + depth[i + n]) * 2 + depth[i - n - 1] + depth[i - n + 1] + depth[i + n - 1] + depth[i + n + 1]) / 16;
    }
  }
  // the shore distance for the blend under the bank, Gaussian-blurred (sigma 1.5 cells, radius 3): the raster's
  // is 8-bit, 25 cm a step, and blended by it the lake's last 0.6 m stood in terraces of 3 to 5 cm
  const sdSoft = new Float32Array(n * n);
  {
    const R = 3;
    const g: number[] = [];
    for (let k = -R; k <= R; k++) g.push(Math.exp(-(k * k) / (2 * 1.5 * 1.5)));
    const tmp = new Float32Array(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        let s = 0;
        let w = 0;
        for (let k = -R; k <= R; k++) {
          const cc = c + k;
          if (cc < 0 || cc >= n) continue;
          s += sdAt(r * n + cc) * g[k + R];
          w += g[k + R];
        }
        tmp[r * n + c] = s / w;
      }
    }
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        let s = 0;
        let w = 0;
        for (let k = -R; k <= R; k++) {
          const rr = r + k;
          if (rr < 0 || rr >= n) continue;
          s += tmp[rr * n + c] * g[k + R];
          w += g[k + R];
        }
        sdSoft[r * n + c] = s / w;
      }
    }
  }
  for (let i = 0; i < n * n; i++) {
    const sd = sdAt(i);
    const scale = (meta[i * 4 + 1] / 255) ** 2;
    const atScale = smooth(0.3, 0.7, scale);
    data[i * 4] = blurred[i] * atScale;
    if (sd >= 0.2 || atScale <= 0) continue;
    // the lake's top is the snow; the last 0.6 m to the shore is under the bank, where the old blend stays
    const k = smooth(0, -0.6, Math.min(sdSoft[i], 0)) * atScale;
    heights[i] = heights[i] * (1 - k) + Math.max(blurred[i], 0) * k;
  }
  // and the land's snow, carved by the same wind (snow-sastrugi.ts)
  carveLand(heights, meta, n, size, wind, frame);
  return { n, data };
}

/**
 * The shoreline: the zero contour of the shore distance (bilinear over the raster), traced by marching squares
 * into polylines of [x, z] points, each running with the land on its left as it goes (seen from above, +y up),
 * resampled every `step` metres and smoothed over about `soften` metres, so the raster's 25 cm steps in distance
 * do not show as a wobble. Lines shorter than `minLength` metres are dropped.
 */
export function shoreline(meta: Uint8Array, n: number, size: number, step = 0.05, soften = 0.6, minLength = 4): number[][][] {
  const cell = size / (n - 1);
  const half = size / 2;
  const v = (r: number, c: number): number => ((meta[(r * n + c) * 4] - 128) / 127) * 32;
  // edges of the grid that the contour crosses, keyed; each square gives one or two segments
  const key = (a: number[]): string => `${a[0].toFixed(5)},${a[1].toFixed(5)}`;
  const segs: number[][][] = [];
  const cross = (r0: number, c0: number, r1: number, c1: number): number[] => {
    const a = v(r0, c0);
    const b = v(r1, c1);
    const t = a / (a - b);
    return [-half + (c0 + (c1 - c0) * t) * cell, -half + (r0 + (r1 - r0) * t) * cell];
  };
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const s = [v(r, c), v(r, c + 1), v(r + 1, c + 1), v(r + 1, c)].map((x) => (x > 0 ? 1 : 0));
      const idx = s[0] | (s[1] << 1) | (s[2] << 2) | (s[3] << 3);
      if (idx === 0 || idx === 15) continue;
      const top = (): number[] => cross(r, c, r, c + 1);
      const right = (): number[] => cross(r, c + 1, r + 1, c + 1);
      const bottom = (): number[] => cross(r + 1, c, r + 1, c + 1);
      const left = (): number[] => cross(r, c, r + 1, c);
      // the segment runs with land on its left (x right, z down the rows: "left" of travel seen from +y)
      const table: Record<number, (() => number[])[][]> = {
        1: [[left, top]], 2: [[top, right]], 3: [[left, right]], 4: [[right, bottom]],
        5: [[left, top], [right, bottom]], 6: [[top, bottom]], 7: [[left, bottom]], 8: [[bottom, left]],
        9: [[bottom, top]], 10: [[top, right], [bottom, left]], 11: [[bottom, right]], 12: [[right, left]],
        13: [[right, top]], 14: [[top, left]],
      };
      for (const [a, b] of table[idx]) segs.push([a(), b()]);
    }
  }
  // join segments end to start
  const byStart = new Map<string, number>();
  segs.forEach((sg, i) => byStart.set(key(sg[0]), i));
  const used = new Uint8Array(segs.length);
  const hasPrev = new Set(segs.map((sg) => key(sg[1])));
  const lines: number[][][] = [];
  const walk = (i0: number): void => {
    const line = [segs[i0][0]];
    let i = i0;
    while (i !== undefined && !used[i]) {
      used[i] = 1;
      line.push(segs[i][1]);
      i = byStart.get(key(segs[i][1]))!;
    }
    lines.push(line);
  };
  // open lines first (from their start), then any loops
  segs.forEach((sg, i) => { if (!used[i] && !hasPrev.has(key(sg[0]))) walk(i); });
  segs.forEach((_, i) => { if (!used[i]) walk(i); });

  const out: number[][][] = [];
  for (const line of lines) {
    // resample by length
    const acc = [0];
    for (let k = 1; k < line.length; k++) acc.push(acc[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
    const L = acc[acc.length - 1];
    if (L < minLength) continue;
    const m = Math.max(2, Math.round(L / step) + 1);
    const pts: number[][] = [];
    for (let j = 0, k = 0; j < m; j++) {
      const s = (j / (m - 1)) * L;
      while (k < acc.length - 2 && acc[k + 1] < s) k++;
      const t = (s - acc[k]) / Math.max(acc[k + 1] - acc[k], 1e-9);
      pts.push([line[k][0] + (line[k + 1][0] - line[k][0]) * t, line[k][1] + (line[k + 1][1] - line[k][1]) * t]);
    }
    // smooth (a Gaussian along the line; the ends stay where they are, on the slab's border)
    const sig = soften / step;
    const rad = Math.ceil(sig * 2.5);
    const w: number[] = [];
    for (let k = -rad; k <= rad; k++) w.push(Math.exp(-(k * k) / (2 * sig * sig)));
    const sm = pts.map((p, j) => {
      if (j === 0 || j === pts.length - 1) return p;
      let sx = 0;
      let sz = 0;
      let sw = 0;
      // (the window shrinks toward the ends, so an end does not pull the line)
      const r = Math.min(rad, j, pts.length - 1 - j);
      for (let k = -r; k <= r; k++) {
        const q = pts[j + k];
        sx += q[0] * w[k + rad];
        sz += q[1] * w[k + rad];
        sw += w[k + rad];
      }
      return [sx / sw, sz / sw];
    });
    out.push(sm);
  }
  return out;
}
