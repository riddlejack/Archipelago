// Wyoming island, the river bend: THE DRIFT WOOD'S SHADE ON THE BAR (bead site-mjek, November 6).
//
// The drift wood (bar.ts driftWood) was lit but stood on the gravel without a shadow or any darkening at its foot, so
// the raised pile read pasted on, facing the sun (his frame, 16:08: he faces a little toward the sun, so each log's
// shadow lies on the bar's near side of it, toward him, and every log sits in a dark line where it meets the stones).
// Here both are worked out once, on the CPU, from the logs' own axes (each ring's east, north, axis height and radius,
// as driftWood laid them) and the engine's sun, onto the ground under them:
//   R: THE SUN'S SHARE STOPPED. The sun's ray from each ground point against each log's piece between two rings (a
//      tapered capsule), with the sun's own penumbra (its half degree: 0.93 cm a metre from the wood) and a texel's.
//   G: THE SKY'S SHARE SHUT. The view factor of a long round log of radius r whose axis stands h over the point and D
//      from it (the 2D Nusselt figure for a cylinder: the cosine-weighted sky it covers is h r / D^2), times
//      DRIFT_AO_K for the crevice at its foot. A log sunk to a third of its radius shuts 0.35 of the sky at its edge,
//      a twelfth two radii out; a propped end 0.8 m up, a fifth under it.
// Laid on 2.5 cm texels in one tile per group of logs (the pile, the head's log, the two on the upper bar), in one
// RG8 atlas with its own box-filtered mips (each tile a power of two, so no level mixes two tiles before a tile is a
// single texel) and sampled with the ground point's own gradients (the tiles' seams have no jump in level), so far off
// the shadow thins to its true weight as a camera's pixels average it, and never dashes.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGFormat, UnsignedByteType } from 'three/webgpu';
import * as TSL from 'three/tsl';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { clamp, float, max, mix, step, texture, vec2 } = TSL as any;
type N = any;

/** A tile's texels on a side (the atlas is DRIFT_TILE high and a power of two of tiles wide). */
export const DRIFT_TILE = 1024;
/** The contact shade's strength over the bare view factor (the crevice at a log's foot, and the stones in it). */
export const DRIFT_AO_K = 1.5;
/** The most of the sky's light the contact shade takes. */
export const DRIFT_AO_MAX = 0.55;

export interface DriftShade {
  tex: DataTexture;
  /** each tile's south-west corner (east, north), real metres */
  tiles: [number, number][];
  /** a tile's side (m) */
  side: number;
  /** the atlas's tiles across */
  cols: number;
  /** ms to work it out */
  ms: number;
  /** for checks: the share of each tile's texels in any shadow, and in any contact shade over 0.1 */
  stats: { shadowed: number; contact: number }[];
}

/**
 * `logs`: each log's rings as (east, north, axis height, radius), real; `sun` toward the sun (east, north, up);
 * `ground` the bed's height. Null when the sun is down or there is no wood.
 */
export function driftShade(logs: number[][][], sun: [number, number, number], ground: (e: number, n: number) => number, texelM = 0.025): DriftShade | null {
  const t0 = performance.now();
  const sl = Math.hypot(sun[0], sun[1], sun[2]) || 1;
  const S = [sun[0] / sl, sun[1] / sl, sun[2] / sl];
  if (S[2] < 0.03 || !logs.length) return null;
  const run = 1 / S[2];
  // each log's reach on the ground: its rings, each one's shadow's far end (its top carried down the sun's ray to its
  // ground), and the contact shade's reach (five radii) round both
  const box = logs.map((L) => {
    let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (const [e, n, z, r] of L) {
      const top = Math.max(0, z + r - ground(e, n));
      const se = e - S[0] * run * top, sn = n - S[1] * run * top;
      const k = r * 5 + 0.2;
      e0 = Math.min(e0, e - k, se - k); e1 = Math.max(e1, e + k, se + k);
      n0 = Math.min(n0, n - k, sn - k); n1 = Math.max(n1, n + k, sn + k);
    }
    return [e0, n0, e1, n1];
  });
  // logs whose reaches overlap share a tile
  const group = logs.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < logs.length; i++)
    for (let j = i + 1; j < logs.length; j++) {
      const a = box[i], b = box[j];
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) group[find(i)] = find(j);
    }
  const N = DRIFT_TILE;
  let roots: number[] = [], gbox: number[][] = [], side = 0;
  // (and groups whose square tiles would overlap: a ground point reads one tile)
  for (;;) {
    roots = [...new Set(logs.map((_, i) => find(i)))];
    gbox = roots.map((r) => {
      const g = [Infinity, Infinity, -Infinity, -Infinity];
      logs.forEach((_, i) => {
        if (find(i) !== r) return;
        g[0] = Math.min(g[0], box[i][0]); g[1] = Math.min(g[1], box[i][1]); g[2] = Math.max(g[2], box[i][2]); g[3] = Math.max(g[3], box[i][3]);
      });
      return g;
    });
    const span = Math.max(...gbox.map((g) => Math.max(g[2] - g[0], g[3] - g[1])));
    // (8 texels clear round each tile's edge)
    side = Math.max(texelM * N, span / (1 - 16 / N));
    let merged = false;
    for (let a = 0; a < roots.length && !merged; a++)
      for (let b = a + 1; b < roots.length && !merged; b++) {
        const ga = gbox[a], gb = gbox[b];
        if (Math.abs((ga[0] + ga[2]) / 2 - (gb[0] + gb[2]) / 2) < side && Math.abs((ga[1] + ga[3]) / 2 - (gb[1] + gb[3]) / 2) < side) {
          group[find(roots[a])] = find(roots[b]);
          merged = true;
        }
      }
    if (!merged) break;
  }
  const tx = side / N;
  let cols = 1;
  while (cols < roots.length) cols *= 2;
  const W = N * cols;
  const tiles: [number, number][] = gbox.map((g) => [(g[0] + g[2]) / 2 - side / 2, (g[1] + g[3]) / 2 - side / 2]);
  const sun0 = new Float32Array(W * N), sky0 = new Float32Array(W * N);
  const gz = new Float32Array(W * N).fill(NaN);
  const T = 2.5 * run;
  // the sun's ray from each ground point and one log's piece between two rings
  logs.forEach((L, li) => {
    const ti = roots.indexOf(find(li));
    const [oe, on] = tiles[ti];
    for (let k = 0; k + 1 < L.length; k++) {
      const [ae, an, az, ar] = L[k], [be, bn, bz, br] = L[k + 1];
      const rm = Math.max(ar, br);
      // the piece's reach (as the log's, above)
      let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity;
      for (const [e, n, z, r] of [L[k], L[k + 1]]) {
        const top = Math.max(0, z + r - ground(e, n));
        const se = e - S[0] * run * top, sn = n - S[1] * run * top;
        const q = rm * 5 + 0.2;
        e0 = Math.min(e0, e - q, se - q); e1 = Math.max(e1, e + q, se + q);
        n0 = Math.min(n0, n - q, sn - q); n1 = Math.max(n1, n + q, sn + q);
      }
      const i0 = Math.max(0, Math.floor((e0 - oe) / tx)), i1 = Math.min(N - 1, Math.ceil((e1 - oe) / tx));
      const j0 = Math.max(0, Math.floor((n0 - on) / tx)), j1 = Math.min(N - 1, Math.ceil((n1 - on) / tx));
      const d2 = [be - ae, bn - an, bz - az];
      const e2 = d2[0] * d2[0] + d2[1] * d2[1] + d2[2] * d2[2] || 1e-9;
      const d1 = [S[0] * T, S[1] * T, S[2] * T];
      const a1 = T * T;
      const b12 = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2];
      const den = a1 * e2 - b12 * b12;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = oe + (i + 0.5) * tx, py = on + (j + 0.5) * tx;
          const kk = j * W + ti * N + i;
          let g = gz[kk];
          if (g !== g) g = gz[kk] = ground(px, py);
          const r0 = [px - ae, py - an, g - az];
          // the contact: the axis's nearest point
          {
            const t = Math.max(0, Math.min(1, (r0[0] * d2[0] + r0[1] * d2[1] + r0[2] * d2[2]) / e2));
            const ve = ae + d2[0] * t - px, vn = an + d2[1] * t - py, vz = az + d2[2] * t - g;
            const rr = ar + (br - ar) * t;
            const D2 = Math.max(ve * ve + vn * vn + vz * vz, rr * rr);
            const occ = Math.min(DRIFT_AO_MAX, (DRIFT_AO_K * Math.max(0, vz) * rr) / D2);
            if (occ > sky0[kk]) sky0[kk] = occ;
          }
          // the shadow: the ray (P1 = the point, d1 = T of the sun's way) against the piece (Ericson's segment pair)
          {
            const c = d1[0] * r0[0] + d1[1] * r0[1] + d1[2] * r0[2];
            const f = d2[0] * r0[0] + d2[1] * r0[1] + d2[2] * r0[2];
            let s = den > 1e-12 ? Math.max(0, Math.min(1, (b12 * f - c * e2) / den)) : 0;
            let t = (b12 * s + f) / e2;
            if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a1)); }
            else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b12 - c) / a1)); }
            const we = px + d1[0] * s - (ae + d2[0] * t), wn = py + d1[1] * s - (an + d2[1] * t), wz = g + d1[2] * s - (az + d2[2] * t);
            const dist = Math.sqrt(we * we + wn * wn + wz * wz);
            const rr = ar + (br - ar) * t;
            const w = Math.max(1.5 * tx, 0.0093 * s * T + 0.004);
            const cov = Math.max(0, Math.min(1, (rr - dist) / w + 0.5));
            if (cov > sun0[kk]) sun0[kk] = cov;
          }
        }
    }
  });
  // the atlas and its mips (box filtered; down to a tile a texel)
  const mips: { data: Uint8Array; width: number; height: number }[] = [];
  let w = W, h = N, a = sun0, b = sky0;
  const stats = tiles.map(() => ({ shadowed: 0, contact: 0 }));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i, t = Math.floor(i / N);
      if (t >= tiles.length) continue;
      if (a[k] > 0.01) stats[t].shadowed++;
      if (b[k] > 0.1) stats[t].contact++;
    }
  for (const s of stats) { s.shadowed = +(s.shadowed / (N * N)).toFixed(4); s.contact = +(s.contact / (N * N)).toFixed(4); }
  for (;;) {
    const d = new Uint8Array(w * h * 2);
    for (let k = 0; k < w * h; k++) { d[k * 2] = Math.round(a[k] * 255); d[k * 2 + 1] = Math.round(b[k] * 255); }
    mips.push({ data: d, width: w, height: h });
    if (h === 1) break;
    const w2 = w >> 1, h2 = h >> 1, a2 = new Float32Array(w2 * h2), b2 = new Float32Array(w2 * h2);
    for (let j = 0; j < h2; j++)
      for (let i = 0; i < w2; i++) {
        const k00 = 2 * j * w + 2 * i, k01 = k00 + 1, k10 = k00 + w, k11 = k10 + 1;
        a2[j * w2 + i] = (a[k00] + a[k01] + a[k10] + a[k11]) / 4;
        b2[j * w2 + i] = (b[k00] + b[k01] + b[k10] + b[k11]) / 4;
      }
    w = w2; h = h2; a = a2; b = b2;
  }
  const tex = new DataTexture(mips[0].data, W, N, RGFormat, UnsignedByteType);
  tex.name = 'wyoming bend drift wood: its shade on the bar';
  tex.mipmaps = mips as unknown as typeof tex.mipmaps;
  tex.colorSpace = NoColorSpace;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return { tex, tiles, side, cols, ms: Math.round(performance.now() - t0), stats };
}

/**
 * The shade at the ground point p (real east, north) with its screen gradients gx, gy (dFdx and dFdy of p, taken by
 * the caller where they are uniform): vec2(the sun's share kept, the sky's share kept), (1, 1) off every tile.
 */
export function driftShadeAt(D: DriftShade, p: N, gx: N, gy: N): N {
  let uv: N = vec2(0, 0);
  let any: N = float(0);
  D.tiles.forEach(([oe, on], i) => {
    const l = p.sub(vec2(oe, on)).div(D.side);
    const inside = step(0, l.x).mul(step(l.x, 1)).mul(step(0, l.y)).mul(step(l.y, 1));
    uv = mix(uv, vec2(l.x.add(i).div(D.cols), l.y), inside);
    any = max(any, inside);
  });
  const k = vec2(1 / (D.side * D.cols), 1 / D.side);
  const t = texture(D.tex, clamp(uv, 0, 1)).grad(gx.mul(k), gy.mul(k));
  return vec2(float(1).sub(t.r.mul(any)), float(1).sub(t.g.mul(any)));
}
