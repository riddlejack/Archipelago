// The wind sea's shelter (round three): how much of the open sea's chop a place in the domain holds, where land
// lies upwind within the wind's fetch. Worked out once at mount on the CPU from the solver's bed, and read by the
// wind sea's tiles at every pixel and vertex, and by its whitecaps (windsea.ts).
//
// A wind sea at a point is the sum of the waves that have come to it from every direction round the wind, each
// grown over its own fetch: the open sea's fetch (the def's), or the distance upwind to the shore along that
// direction where land is nearer. So for each direction theta off the wind (every 10 degrees out to 90 either side),
// the fetch along it is swept over a coarse grid (cells of about 4 m; land, a bed over the still level, sets it to
// 0; the domain's border passes the open fetch in over water and none over land), and the energy each of the wind
// sea's tiles holds at that point is
//   E_c = sum over theta of D(theta) m0_c(F(theta))  /  sum over theta of D(theta) m0_c(F_open)
// where D is the sea's own spread (cos^2s(theta / 2), s = 6, windsea.ts) and m0_c(F) the variance of JONSWAP's
// spectrum for that fetch (Hasselmann and others 1973: the peak's frequency falls as F^-0.33, the level alpha as
// F^-0.22) inside the tile's band of wavelengths. A short fetch moves the peak to short waves, so the long tile
// empties first and the finest hardly changes: the cove in a cape's lee keeps its ripples and loses its chop.
// This is the directional fetch-limited growth of wave-forecasting practice (the "effective fetch" of the Shore
// Protection Manual, 1984, does the same with cos-weighted radials and a single fetch); it ignores the wind's own
// shadow behind a high cliff, which would calm the lee further.
//
// The texture: one RGBA8 texel a coarse cell, linear filtered: (r, g, b) = sqrt(E_c) of the three tiles (the
// factor on their heights and slopes), a = E_0, the first tile's energy share (the whitecaps' factor: whitecaps
// are the energetic waves breaking; windsea.ts).
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import { GRAVITY } from './solver';

export interface ShelterInput {
  bed: Float32Array;
  nx: number;
  ny: number;
  dx: number;
  origin: [number, number];
  level: number;
  /** the direction the sea runs toward in (x, z), radians from +x toward +z */
  heading: number;
  speed: number;
  /** the open sea's fetch, metres */
  fetch: number;
  /** each tile's band: the longest and shortest wave it holds, metres (the first tile's longest: Infinity) */
  bands: [number, number][];
  /** cos^2s spread */
  spread: number;
  /** capillary wavenumber (windsea.ts KM) */
  km: number;
}

export interface Shelter {
  texture: DataTexture;
  /** the coarse grid: texels across and along, and a texel's side in metres (texel (i, j)'s centre is origin +
   *  ((i + 0.5) cell, (j + 0.5) cell)) */
  sx: number;
  sy: number;
  cell: number;
  /** the share of the coarse cells over water whose first tile keeps under half its open-sea energy */
  sheltered: number;
  /** the four factors at a world (x, z) (bilinear), for checks */
  at: (x: number, z: number) => [number, number, number, number];
}

/** JONSWAP's variance in the band of wavenumbers [k0, k1) for wind U over fetch F (one-dimensional, in omega). */
export function bandVariance(U: number, F: number, k0: number, k1: number, km: number): number {
  const g = GRAVITY;
  const chi = (g * Math.max(F, 1)) / (U * U);
  const wp = Math.max(((22 * g) / U) * chi ** -0.33, (0.855 * g) / U);
  const alpha = Math.max(0.076 * chi ** -0.22, 0.0081);
  const omega = (k: number): number => Math.sqrt(g * k * (1 + (k / km) ** 2));
  const w0 = Math.max(omega(Math.max(k0, 1e-4)), 0.05);
  const w1 = omega(k1);
  if (!(w1 > w0)) return 0;
  const n = 256;
  const r = Math.log(w1 / w0) / n;
  let sum = 0;
  for (let q = 0; q < n; q++) {
    const w = w0 * Math.exp((q + 0.5) * r);
    const sigma = w <= wp ? 0.07 : 0.09;
    const e = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
    const S = alpha * g * g * w ** -5 * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** e;
    sum += S * w * r;
  }
  return sum;
}

export function createShelter(o: ShelterInput): Shelter {
  const { bed, nx, ny, dx, origin, level } = o;
  // ---- the coarse grid: about 4 m cells, a whole number of the solver's
  const k = Math.max(1, Math.round(4 / dx));
  const cell = k * dx;
  const sx = Math.ceil(nx / k);
  const sy = Math.ceil(ny / k);
  const land = new Uint8Array(sx * sy);
  for (let j = 0; j < sy; j++) {
    for (let i = 0; i < sx; i++) {
      // land if any solver cell under it stands over the level (a stack's foot is not lost in a coarse cell)
      let dry = 0;
      for (let b = 0; b < k && !dry; b++) {
        const jj = Math.min(ny - 1, j * k + b);
        for (let a = 0; a < k; a++) {
          if (bed[jj * nx + Math.min(nx - 1, i * k + a)] >= level) {
            dry = 1;
            break;
          }
        }
      }
      land[j * sx + i] = dry;
    }
  }

  // ---- each band's variance against fetch, on a log ladder from 2 m to the open fetch
  const U = Math.max(0.5, o.speed);
  const Fo = Math.max(100, o.fetch);
  const LADDER = 40;
  const ladder = Array.from({ length: LADDER }, (_, q) => 2 * (Fo / 2) ** (q / (LADDER - 1)));
  const kOf = (L: number): number => (Number.isFinite(L) ? (2 * Math.PI) / L : 0);
  const table = o.bands.map(([long, short]) => ladder.map((F) => bandVariance(U, F, kOf(long), kOf(short), o.km)));
  const open = table.map((t) => t[LADDER - 1]);
  const variance = (c: number, F: number): number => {
    if (F >= Fo) return open[c];
    if (F <= 2) return table[c][0] * (F / 2);
    const x = (Math.log(F / 2) / Math.log(Fo / 2)) * (LADDER - 1);
    const q = Math.min(LADDER - 2, Math.floor(x));
    const f = x - q;
    return table[c][q] * (1 - f) + table[c][q + 1] * f;
  };

  // ---- the fetch along each direction, swept from the upwind side (a step of two cells back along the
  // direction, read between the four cells there, all of which the sweep's order has done already)
  const dirs: number[] = [];
  for (let d = -90; d <= 90; d += 10) dirs.push(d);
  const s = o.spread;
  const weight = dirs.map((d) => Math.abs(Math.cos((d * Math.PI) / 360)) ** (2 * s));
  const E = o.bands.map(() => new Float32Array(sx * sy));
  const fetch = new Float32Array(sx * sy);
  const step = 2;
  for (let n = 0; n < dirs.length; n++) {
    const th = o.heading + (dirs[n] * Math.PI) / 180;
    const ux = Math.cos(th);
    const uz = Math.sin(th);
    const bx = -ux * step;
    const bz = -uz * step;
    const iOrder = ux >= 0 ? 1 : -1;
    const jOrder = uz >= 0 ? 1 : -1;
    // outside the grid: the open fetch where the border cell nearest is water, none where it is land
    const read = (fi: number, fj: number): number => {
      if (fi < 0 || fj < 0 || fi > sx - 1 || fj > sy - 1) {
        const ci = Math.min(sx - 1, Math.max(0, Math.round(fi)));
        const cj = Math.min(sy - 1, Math.max(0, Math.round(fj)));
        return land[cj * sx + ci] ? 0 : Fo;
      }
      const i0 = Math.min(sx - 2, Math.floor(fi));
      const j0 = Math.min(sy - 2, Math.floor(fj));
      const a = fi - i0;
      const b = fj - j0;
      const p = j0 * sx + i0;
      return (fetch[p] * (1 - a) + fetch[p + 1] * a) * (1 - b) + (fetch[p + sx] * (1 - a) + fetch[p + sx + 1] * a) * b;
    };
    fetch.fill(0);
    for (let jj = 0; jj < sy; jj++) {
      const j = jOrder > 0 ? jj : sy - 1 - jj;
      for (let ii = 0; ii < sx; ii++) {
        const i = iOrder > 0 ? ii : sx - 1 - ii;
        const p = j * sx + i;
        fetch[p] = land[p] ? 0 : Math.min(Fo, read(i + bx, j + bz) + step * cell);
      }
    }
    for (let p = 0; p < sx * sy; p++) {
      for (let c = 0; c < E.length; c++) E[c][p] += weight[n] * variance(c, fetch[p]);
    }
  }
  const wsum = weight.reduce((a, b) => a + b, 0);
  const data = new Uint8Array(sx * sy * 4);
  let wet = 0;
  let sheltered = 0;
  for (let p = 0; p < sx * sy; p++) {
    const share = E.map((e, c) => (open[c] > 0 ? Math.min(1, e[p] / (wsum * open[c])) : 1));
    for (let c = 0; c < 3; c++) data[4 * p + c] = Math.round(255 * Math.sqrt(share[Math.min(c, share.length - 1)]));
    data[4 * p + 3] = Math.round(255 * share[0]);
    if (!land[p]) {
      wet++;
      if (share[0] < 0.5) sheltered++;
    }
  }
  const texture = new DataTexture(data, sx, sy, RGBAFormat, UnsignedByteType);
  texture.name = 'wind sea shelter';
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  const at = (x: number, z: number): [number, number, number, number] => {
    const fi = Math.min(sx - 1, Math.max(0, (x - origin[0]) / cell - 0.5));
    const fj = Math.min(sy - 1, Math.max(0, (z - origin[1]) / cell - 0.5));
    const i0 = Math.min(sx - 2, Math.floor(fi));
    const j0 = Math.min(sy - 2, Math.floor(fj));
    const a = fi - i0;
    const b = fj - j0;
    const v = (q: number): number => {
      const p = j0 * sx + i0;
      const t = (r: number): number => data[4 * r + q] / 255;
      return (t(p) * (1 - a) + t(p + 1) * a) * (1 - b) + (t(p + sx) * (1 - a) + t(p + sx + 1) * a) * b;
    };
    return [v(0), v(1), v(2), v(3)];
  };
  return { texture, sx, sy, cell, sheltered: wet ? sheltered / wet : 0, at };
}
