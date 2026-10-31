// Sand to sea island: the measured cape's shading from its own 0.5 m heights. Pure arithmetic on the detail window's
// samples (no three), so the worker (relief-shade.worker.ts) and the page share it.
//
// Round four (s2s-relief-2, `?relshade=r4`): a sun-visibility sweep and a sky term from the height against its local
// mean. On the survey's striped ground the sweep drew combs of shard shadows down every steep slope; with the stripes
// filtered at the source (pipeline/island_sand_to_sea_cape.py destripe) it still combed wherever the ground turned
// from the low evening sun at about the sun's own height (12 degrees): there every sample's few centimetres of noise
// decided lit or dark, and the sweep carried each decision a long way down the sun as a line.
//
// Round five (s2s-rock), the default:
//  - Cast shade only. The ground's own turn from the sun is the material's terminator (ground.ts), from the normal;
//    this term says only what stands between a lit point and the sun: a ledge's lip, a wall, a crag. So the sweep's
//    shadow surface must stand some centimetres over a point (`depth`, a ramp from D0 to D1 metres) before it darkens
//    it, and the sweep runs on the heights smoothed by a sample (a 3x3 binomial), so no single sample's noise starts a
//    line. A step's foot is under a deep surface, so the shade under a ledge is whole up to its foot.
//  - The sweep: down the sun's azimuth, column by column (or row by row) from the sun's side, carrying the shadow's
//    surface (the highest ray toward the sun so far, falling by the sun's slope a step). O(n); the predecessor is read
//    between two samples, which softens the edge across the sun a little (the sun's own disc softens it too).
//  - Sky: how far a point stands under its surroundings at 1, 3 and 8 m (box means off one summed table; a plane,
//    however steep, is its own mean): joints, fissures and gully floors see less sky (open lips are not lifted). Made
//    on the smoothed heights and smoothed again by a sample, so it is not a per-sample speckle.
// Packed as two bytes a sample: [sun 0..1, sky 0..SKY_MAX], row 0 the window's -z edge (the engine's order).

export const SKY_MAX = 1.25;

export interface ShadeOptions {
  /** 'r5' (the default) or 'r4' (round four's, for comparison) */
  mode?: 'r4' | 'r5';
  /** r5: the shadow surface's depth over a point (metres) at which the sun starts to go, and is gone */
  d0?: number;
  d1?: number;
  /** r5: the sky term's strength (1 = as made) */
  sky?: number;
  /** r5: smoothing passes on the heights before the sweep (3x3 binomial each) */
  smooth?: number;
  /** the faces' sky: how much a gully takes (faceField) */
  faceSky?: number;
}

/** One pass of a 3x3 binomial (1 2 1) on a field, edges clamped. */
function blur121(a: Float32Array, nx: number, nz: number): Float32Array {
  const t = new Float32Array(nx * nz), o = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const r = j * nx;
    for (let i = 0; i < nx; i++) {
      const l = a[r + (i > 0 ? i - 1 : 0)], m = a[r + i], rr = a[r + (i < nx - 1 ? i + 1 : nx - 1)];
      t[r + i] = (l + 2 * m + rr) * 0.25;
    }
  }
  for (let j = 0; j < nz; j++) {
    const u = (j > 0 ? j - 1 : 0) * nx, r = j * nx, d = (j < nz - 1 ? j + 1 : nz - 1) * nx;
    for (let i = 0; i < nx; i++) o[r + i] = (t[u + i] + 2 * t[r + i] + t[d + i]) * 0.25;
  }
  return o;
}

/** The shadow's surface over every sample: the highest ray from the ground toward the sun that passes over it. */
function sweep(y: Float32Array, nx: number, nz: number, cell: number, sun: [number, number, number]): Float32Array {
  const [sx, sy, sz] = sun;
  const flat = Math.hypot(sx, sz) || 1e-6;
  const tanE = Math.max(sy, 0.02) / flat;
  const S = new Float32Array(nx * nz);
  const NEG = -1e9;
  // along x (columns) when the sun's azimuth is nearer x, else along z (rows)
  if (Math.abs(sx) >= Math.abs(sz)) {
    const di = sx > 0 ? 1 : -1; // the predecessor (toward the sun) is one column that way
    const dj = sz / Math.abs(sx); // and this many rows
    const drop = cell * Math.hypot(1, dj) * tanE;
    const iStart = di > 0 ? nx - 1 : 0;
    for (let j = 0; j < nz; j++) S[j * nx + iStart] = NEG;
    for (let k = 1; k < nx; k++) {
      const i = iStart - di * k, ip = i + di;
      for (let j = 0; j < nz; j++) {
        const jf = j + dj;
        let s = NEG;
        if (jf >= 0 && jf <= nz - 1) {
          const j0 = Math.min(Math.floor(jf), nz - 2), f = jf - j0;
          const a = j0 * nx + ip, b = a + nx;
          const sp = S[a] * (1 - f) + S[b] * f, hp = y[a] * (1 - f) + y[b] * f;
          s = Math.max(sp, hp) - drop;
        }
        S[j * nx + i] = s;
      }
    }
  } else {
    const dj = sz > 0 ? 1 : -1;
    const di = sx / Math.abs(sz);
    const drop = cell * Math.hypot(1, di) * tanE;
    const jStart = dj > 0 ? nz - 1 : 0;
    for (let i = 0; i < nx; i++) S[jStart * nx + i] = NEG;
    for (let k = 1; k < nz; k++) {
      const j = jStart - dj * k, jp = j + dj;
      for (let i = 0; i < nx; i++) {
        const ifr = i + di;
        let s = NEG;
        if (ifr >= 0 && ifr <= nx - 1) {
          const i0 = Math.min(Math.floor(ifr), nx - 2), f = ifr - i0;
          const a = jp * nx + i0;
          const sp = S[a] * (1 - f) + S[a + 1] * f, hp = y[a] * (1 - f) + y[a + 1] * f;
          s = Math.max(sp, hp) - drop;
        }
        S[j * nx + i] = s;
      }
    }
  }
  return S;
}

/** A float as a half (IEEE 754 binary16 bits), rounded to nearest. */
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function toHalf(v: number): number {
  f32[0] = v;
  const x = u32[0], sign = (x >>> 16) & 0x8000, e = (x >>> 23) & 0xff, m = x & 0x7fffff;
  if (e === 0xff) return sign | 0x7c00 | (m ? 0x200 : 0);
  const he = e - 127 + 15;
  if (he >= 0x1f) return sign | 0x7c00;
  if (he <= 0) {
    if (he < -10) return sign;
    const mm = (m | 0x800000) >> (1 - he);
    return sign | ((mm + 0x1000) >> 13);
  }
  return sign | ((he << 10) + ((m + 0x1000) >> 13));
}

/** The faces' sheet (round five, s2s-rock-2): two halves a sample, [the sun's shadow surface S (metres, the island's
 * y), the faces' sky]. The top-down sheet decides lit or shaded per sample and is then interpolated, which on a face
 * (one sample spanning metres of its height) drew combs and facets. S is smooth, so it is interpolated and compared
 * with the drawn surface's own height per pixel: a shadow's edge falls at its height on the face. The sky on a face is
 * from the contours' bend (plan curvature) of the heights smoothed at 2 and 5 m: a gully, whose contours bend into the
 * rock, sees less sky, and keeps that down its whole height; a rib keeps it all. (Read from the top down too, but it
 * changes only across a gully, not down it, so it does not comb.) A height comparison along the face's strike was
 * tried in the shader first: on a steep face a degree's error in the strike is metres of height, and every triangle's
 * own normal drew its own triangle of shade. */
export function faceField(ys: Float32Array, S: Float32Array, nx: number, nz: number, cell: number, k = 0.55): Uint16Array {
  const n = nx * nz, out = new Uint16Array(n * 2);
  const W = nx + 1, T = new Float64Array(W * (nz + 1));
  for (let j = 0; j < nz; j++) {
    let row = 0;
    for (let i = 0; i < nx; i++) {
      row += ys[j * nx + i];
      T[(j + 1) * W + i + 1] = T[j * W + i + 1] + row;
    }
  }
  const boxMean = (r: number): Float32Array => {
    const m = new Float32Array(n);
    for (let j = 0; j < nz; j++) {
      const j0 = Math.max(0, j - r), j1 = Math.min(nz - 1, j + r);
      for (let i = 0; i < nx; i++) {
        const i0 = Math.max(0, i - r), i1 = Math.min(nx - 1, i + r);
        m[j * nx + i] = (T[(j1 + 1) * W + i1 + 1] - T[j0 * W + i1 + 1] - T[(j1 + 1) * W + i0] + T[j0 * W + i0]) / ((i1 - i0 + 1) * (j1 - j0 + 1));
      }
    }
    return m;
  };
  const q = new Float32Array(n);
  for (const [metres, share] of [[2, 0.5], [5, 0.5]] as const) {
    const r = Math.max(1, Math.round(metres / cell)), m = boxMean(r), d = r * cell;
    for (let j = 0; j < nz; j++) {
      const jm = Math.max(0, j - r) * nx, jp = Math.min(nz - 1, j + r) * nx, jc = j * nx;
      for (let i = 0; i < nx; i++) {
        const im = Math.max(0, i - r), ip = Math.min(nx - 1, i + r);
        const c = m[jc + i];
        const hx = (m[jc + ip] - m[jc + im]) / (2 * d), hz = (m[jp + i] - m[jm + i]) / (2 * d);
        const hxx = (m[jc + ip] - 2 * c + m[jc + im]) / (d * d), hzz = (m[jp + i] - 2 * c + m[jm + i]) / (d * d);
        const hxz = (m[jp + ip] - m[jm + ip] - m[jp + im] + m[jm + im]) / (4 * d * d);
        const g2 = Math.max(hx * hx + hz * hz, 0.25);
        const kappa = (hxx * hz * hz - 2 * hxz * hx * hz + hzz * hx * hx) / (g2 * Math.sqrt(g2)); // > 0: a gully
        q[jc + i] += share * Math.min(1, Math.max(0, kappa * metres));
      }
    }
  }
  for (let t = 0; t < n; t++) {
    out[t * 2] = toHalf(S[t] > -1e8 ? S[t] : -1000);
    out[t * 2 + 1] = toHalf(Math.max(0.35, 1 - k * q[t]));
  }
  return out;
}

export function shadeField(y: Float32Array, nx: number, nz: number, cell: number, sun: [number, number, number], opt: ShadeOptions = {}): Uint8Array {
  return shadeFields(y, nx, nz, cell, sun, opt).sheet;
}

/** The top-down sheet (two bytes a sample, as before) and the faces' sheet (faceField). */
export function shadeFields(y: Float32Array, nx: number, nz: number, cell: number, sun: [number, number, number], opt: ShadeOptions = {}): { sheet: Uint8Array; face: Uint16Array } {
  const out = new Uint8Array(nx * nz * 2);
  const r4 = opt.mode === 'r4';
  let ys = y;
  if (!r4) for (let k = 0; k < (opt.smooth ?? 1); k++) ys = blur121(ys, nx, nz);
  const S = sweep(ys, nx, nz, cell, sun);
  // the summed table for the box means
  const W = nx + 1;
  const T = new Float64Array(W * (nz + 1));
  for (let j = 0; j < nz; j++) {
    let row = 0;
    for (let i = 0; i < nx; i++) {
      row += ys[j * nx + i];
      T[(j + 1) * W + i + 1] = T[j * W + i + 1] + row;
    }
  }
  const mean = (i: number, j: number, r: number): number => {
    const i0 = Math.max(0, i - r), i1 = Math.min(nx - 1, i + r), j0 = Math.max(0, j - r), j1 = Math.min(nz - 1, j + r);
    const s = T[(j1 + 1) * W + i1 + 1] - T[j0 * W + i1 + 1] - T[(j1 + 1) * W + i0] + T[j0 * W + i0];
    return s / ((i1 - i0 + 1) * (j1 - j0 + 1));
  };
  const radii = [Math.round(1 / cell), Math.round(3 / cell), Math.round(8 / cell)];
  const weights = [0.5, 0.35, 0.25];
  const soft = 0.35; // r4: metres either side of the shadow's surface over which the sun comes in
  const d0 = opt.d0 ?? 0.06, d1 = opt.d1 ?? 0.4;
  const skyK = opt.sky ?? 1;
  const sky = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i, h = ys[n];
      let sunVis: number;
      if (r4) {
        const d = h - S[n];
        sunVis = Math.min(1, Math.max(0, d / (2 * soft) + 0.5));
      } else {
        const t = Math.min(1, Math.max(0, (S[n] - h - d0) / (d1 - d0)));
        sunVis = 1 - t * t * (3 - 2 * t);
      }
      // concavity in metres of depth per metre of reach, at three reaches
      let o = 0;
      for (let k = 0; k < 3; k++) o += (weights[k] * (h - mean(i, j, radii[k]))) / (radii[k] * cell);
      let s: number;
      if (r4) s = 1 + 1.6 * o;
      else s = Math.min(1, 1 + skyK * 1.6 * o); // (r5: the sky only taken away; lifted lips drew pale bands at 10 m)
      sky[n] = Math.min(SKY_MAX, Math.max(0.3, s));
      out[n * 2] = Math.round(sunVis * 255);
    }
  }
  const sk = r4 ? sky : blur121(sky, nx, nz);
  for (let n = 0; n < nx * nz; n++) out[n * 2 + 1] = Math.round((Math.min(SKY_MAX, Math.max(0.3, sk[n])) / SKY_MAX) * 255);
  return { sheet: out, face: faceField(ys, S, nx, nz, cell, opt.faceSky ?? 0.55) };
}
