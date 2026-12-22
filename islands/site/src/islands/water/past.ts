// The sea past the slab (`water.past`; film review #467, December 2, 2026: "expand out the area of actual simulated
// sea ... waves are appearing out of nowhere"). Two things an island may ask for, separately (`?sea2=` on Sand to sea):
//
//   wide   the solver's rectangle (`water.domain`) runs on past the slab's edge, over a seabed carried on from it.
//   swell  the far sheet (surface.ts FAR) takes the same swell the solver's open edges are forced with, phase for phase,
//          in the lee of the same land, and the same seabed's light through the same column.
//
// THE SEABED PAST THE SLAB. The heights stop at the slab's edge, where the bed is still 6 to 22 m down and shows; here
// the ground is carried on by the depths the island gives (`depths`: a coarse grid round it, measured where there is a
// measurement: sand-to-sea/cape-seabed.ts), brought to the bed the slab has at its edge (the edge's own difference from
// the grid, smoothed along the edge the further out and gone PAST_EASE metres past it, so it neither steps at the edge
// nor runs out as streaks), with a slow undulation as it goes.
//
// Data only, made once on the CPU at mount (about 25 ms): the heights' grid padded by `pad` metres a side, so whatever
// reads the ground under the water reads past the slab the same way.
import { DataTexture, LinearFilter, RedFormat, UnsignedByteType, ClampToEdgeWrapping } from 'three/webgpu';

export interface WaterPast {
  /** The depths round the slab: bytes of `step` metres under the level, base64, row j at z0 + j cell, column i at
   *  x0 + i cell (world metres). */
  depths: { x0: number; z0: number; cell: number; nx: number; nz: number; step: number; data: string };
  /** Metres: the depth the far swell and the solver's bed past the slab (and deep water inside it) are taken at. The
   *  shallow-water swell runs at sqrt(g h): left to go as deep as the sea does, its waves would stretch and outrun the
   *  wind's. */
  deepest: number;
  /** The seabed's colour as it answers the light (0xrrggbb, sRGB) and the share of the arriving light it takes. */
  bed: number;
  /** The solver's domain runs past the slab by this many cells on its -x, +x, -z and +z sides (null: it does not). */
  wide: [number, number, number, number] | null;
  /** The swell's amplitude as a share of `swell`'s where the domain runs past the slab: forced on deeper water, it
   *  grows on its way in (as the fourth root of the depth's fall) to what the slab's own edge was forced with. */
  gain?: number;
  /** The far sheet takes the swell and the bed. */
  swell: boolean;
}

/** Metres past the slab's edge over which the edge's own bed goes over to the grid's. */
const PAST_EASE = 160;
/** Metres of padding a side, and the padding's own step in the heights' samples (the rest between). */
export const PAST_PAD = 400;
const STEP = 4;

/** What is mounted of it (water/index.ts): the spec and the bed. */
export interface Past {
  spec: WaterPast;
  bed: PastBed;
  components: { amp: number; period: number; dirDeg: number; phase: number }[];
}
/** Metres: the far swell's tile (the solver's wavenumbers are whole cycles of it), and its texels a side. */
export const SWELL_TILE = 1536;
export const SWELL_N = 256;

export interface PastBed {
  /** The padded heights: samples across and down, metres across and along (centred on the slab, as the heights are). */
  readonly nx: number;
  readonly nz: number;
  readonly width: number;
  readonly depth: number;
  readonly y: Float32Array;
  /** The bed at a world (x, z), between the padded samples. */
  at: (x: number, z: number) => number;
}

/** A slow noise of unit size, lattice `L` metres. */
function undulation(x: number, z: number, L: number): number {
  const u = x / L;
  const v = z / L;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const h = (a: number, b: number): number => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return 2 * (s - Math.floor(s)) - 1;
  };
  const s = (t: number): number => t * t * t * (t * (6 * t - 15) + 10);
  const a = s(u - i);
  const b = s(v - j);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}

export function createPastBed(hf: { nx: number; nz: number; width: number; depth: number; y: Float32Array }, level: number, p: WaterPast): PastBed {
  const cell = hf.width / (hf.nx - 1);
  const pad = STEP * Math.round(PAST_PAD / cell / STEP);
  const nx = hf.nx + 2 * pad;
  const nz = hf.nz + 2 * pad;
  const X0 = -hf.width / 2;
  const Z0 = -hf.depth / 2;
  const g = p.depths;
  const raw = atob(g.data);
  const measured = (x: number, z: number): number => {
    const u = Math.min(g.nx - 1, Math.max(0, (x - g.x0) / g.cell));
    const v = Math.min(g.nz - 1, Math.max(0, (z - g.z0) / g.cell));
    const i = Math.min(g.nx - 2, Math.floor(u));
    const j = Math.min(g.nz - 2, Math.floor(v));
    // (Catmull-Rom between the points, so the coarse grid's lines are not creases)
    const w = (t: number): number[] => [((2 - t) * t - 1) * t * 0.5, ((3 * t - 5) * t * t + 2) * 0.5, ((4 - 3 * t) * t + 1) * t * 0.5, (t - 1) * t * t * 0.5];
    const wx = w(u - i);
    const wz = w(v - j);
    let d = 0;
    for (let n = 0; n < 4; n++) {
      const q = Math.min(g.nz - 1, Math.max(0, j + n - 1)) * g.nx;
      for (let m = 0; m < 4; m++) d += wz[n]! * wx[m]! * raw.charCodeAt(q + Math.min(g.nx - 1, Math.max(0, i + m - 1)));
    }
    return Math.max(0, d * g.step);
  };
  const cx = Math.floor((nx - 1) / STEP) + 1;
  const cz = Math.floor((nz - 1) / STEP) + 1;
  // ---- the slab's border, clockwise from its (-x, -z) corner: how far its own bed stands under the grid's there
  // (its land left out), kept as running sums so any length of it can be averaged
  const bx = hf.nx - 1;
  const bz = hf.nz - 1;
  const ring = 2 * (bx + bz);
  const border = (s: number): [number, number] => {
    const t = ((s % ring) + ring) % ring;
    if (t < bx) return [t, 0];
    if (t < bx + bz) return [bx, t - bx];
    if (t < 2 * bx + bz) return [2 * bx + bz - t, bz];
    return [0, ring - t];
  };
  const sum = new Float64Array(ring + 1);
  const cnt = new Float64Array(ring + 1);
  for (let s = 0; s < ring; s++) {
    const [i, j] = border(s);
    const down = level - hf.y[j * hf.nx + i]!;
    const sea = down > 1 ? 1 : 0;
    sum[s + 1] = sum[s]! + (sea ? down - measured(X0 + i * cell, Z0 + j * cell) : 0);
    cnt[s + 1] = cnt[s]! + sea;
  }
  const total = (a: Float64Array, s: number): number => {
    const turns = Math.floor(s / ring);
    return turns * a[ring]! + a[s - turns * ring]!;
  };
  const edgeOff = (i: number, j: number, reach: number): number => {
    const s = j <= 0 ? i : i >= bx ? bx + j : j >= bz ? 2 * bx + bz - i : ring - j;
    const r = Math.max(1, Math.min(ring / 4, Math.round(reach)));
    const n = total(cnt, s + r + 1 + ring) - total(cnt, s - r + ring);
    return n > 0 ? (total(sum, s + r + 1 + ring) - total(sum, s - r + ring)) / n : 0;
  };
  // ---- the bed on the coarse samples, then every sample between them; the slab's own samples as they are
  const coarse = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++) {
    for (let i = 0; i < cx; i++) {
      const gi = i * STEP - pad;
      const gj = j * STEP - pad;
      const ei = Math.min(bx, Math.max(0, gi));
      const ej = Math.min(bz, Math.max(0, gj));
      const out = Math.hypot(gi - ei, gj - ej) * cell;
      const x = X0 + gi * cell;
      const z = Z0 + gj * cell;
      let down = measured(x, z);
      if (out > 0) {
        down += edgeOff(ei, ej, (out * 0.8) / cell) * Math.exp(-((out / PAST_EASE) ** 2));
        const roll = undulation(x, z, 90) * 0.6 + undulation(x + 37, z - 91, 41) * 0.4;
        down *= 1 + 0.16 * roll * Math.min(1, out / 80);
      } else down = level - hf.y[ej * hf.nx + ei]!;
      // past the land's own cut (-x) the land is not there to have a coast: the sea there goes down from the cut
      if (gi < 0) down = Math.max(down, 6) - gi * cell * 0.12;
      coarse[j * cx + i] = level - (out > 0 ? Math.max(down, 1.5) : down);
    }
  }
  const y = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const gj = j - pad;
    const inZ = gj >= 0 && gj <= bz;
    const cj = Math.min(cz - 2, Math.floor(j / STEP));
    const b = j / STEP - cj;
    for (let i = 0; i < nx; i++) {
      const gi = i - pad;
      if (inZ && gi >= 0 && gi <= bx) {
        y[j * nx + i] = hf.y[gj * hf.nx + gi]!;
        continue;
      }
      const ci = Math.min(cx - 2, Math.floor(i / STEP));
      const a = i / STEP - ci;
      const q = cj * cx + ci;
      let v = (coarse[q]! * (1 - a) + coarse[q + 1]! * a) * (1 - b) + (coarse[q + cx]! * (1 - a) + coarse[q + cx + 1]! * a) * b;
      // (the edge's own sample, carried out over the first metres, so there is no step at all where the two meet)
      const ei = Math.min(bx, Math.max(0, gi));
      const ej = Math.min(bz, Math.max(0, gj));
      const out = Math.hypot(gi - ei, gj - ej) * cell;
      const t = Math.min(1, out / 40);
      if (t < 1) {
        const e = hf.y[ej * hf.nx + ei]!;
        if (e < level - 1) v = e + (v - e) * t * t * (3 - 2 * t);
        else if (gi < 0) v = Math.min(v, level - 6 + gi * cell * 0.12); // (the land's own height is no part of the sea's bed past its cut)
      }
      y[j * nx + i] = v;
    }
  }
  const width = (nx - 1) * cell;
  const depth = (nz - 1) * cell;
  const at = (x: number, z: number): number => {
    const u = Math.min(nx - 1, Math.max(0, (x / width + 0.5) * (nx - 1)));
    const v = Math.min(nz - 1, Math.max(0, (z / depth + 0.5) * (nz - 1)));
    const i = Math.min(nx - 2, Math.floor(u));
    const j = Math.min(nz - 2, Math.floor(v));
    const a = u - i;
    const b = v - j;
    const q = j * nx + i;
    return (y[q]! * (1 - a) + y[q + 1]! * a) * (1 - b) + (y[q + nx]! * (1 - a) + y[q + nx + 1]! * a) * b;
  };
  return { nx, nz, width, depth, y, at };
}

/** The swell's height past the slab against its height in open water, 0 to 1, in the lee of the island's land: each
 *  component's way swept down its own heading over the padded ground (the sweep's reading between cells spreads the
 *  shadow's edge as it goes, as diffraction does), the components' energies summed. */
export function swellLee(bed: PastBed, level: number, components: { amp: number; dirDeg: number }[], reach: number): { texture: DataTexture; width: number; depth: number } {
  const CELL = 16;
  const width = bed.width + 2 * reach;
  const depth = bed.depth + 2 * reach;
  const nx = Math.round(width / CELL);
  const nz = Math.round(depth / CELL);
  const X = (i: number): number => ((i + 0.5) / nx - 0.5) * width;
  const Z = (j: number): number => ((j + 0.5) / nz - 0.5) * depth;
  const land = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const z = Z(j);
    if (Math.abs(z) > bed.depth / 2) continue;
    for (let i = 0; i < nx; i++) if (Math.abs(X(i)) < bed.width / 2 && bed.at(X(i), z) > level) land[j * nx + i] = 1;
  }
  // (the directions in fifteen bins over the components' spread)
  const lo = Math.min(...components.map((c) => c.dirDeg));
  const hi = Math.max(...components.map((c) => c.dirDeg));
  const N = 15;
  const energy = new Float64Array(N);
  for (const c of components) energy[Math.min(N - 1, Math.floor(((c.dirDeg - lo) / Math.max(hi - lo, 1e-6)) * N))]! += c.amp * c.amp;
  const all = energy.reduce((a, b) => a + b, 0) || 1;
  const out = new Float32Array(nx * nz);
  const lit = new Float32Array(nx * nz);
  for (let b = 0; b < N; b++) {
    if (energy[b] === 0) continue;
    const dir = ((lo + ((hi - lo) * (b + 0.5)) / N) * Math.PI) / 180;
    // (the solver's headings: (-sin, -cos) of the direction, solver.ts setSwell; a step of one cell back along it)
    const ux = -Math.sin(dir);
    const uz = -Math.cos(dir);
    const s = 1 / Math.max(Math.abs(ux), Math.abs(uz));
    for (let jj = 0; jj < nz; jj++) {
      const j = uz >= 0 ? jj : nz - 1 - jj;
      for (let ii = 0; ii < nx; ii++) {
        const i = ux >= 0 ? ii : nx - 1 - ii;
        const p = j * nx + i;
        if (land[p]) {
          lit[p] = 0;
          continue;
        }
        const fi = i - ux * s;
        const fj = j - uz * s;
        if (fi < 0 || fj < 0 || fi > nx - 1 || fj > nz - 1) {
          lit[p] = 1;
          continue;
        }
        const i0 = Math.min(nx - 2, Math.floor(fi));
        const j0 = Math.min(nz - 2, Math.floor(fj));
        const a = fi - i0;
        const c = fj - j0;
        const q = j0 * nx + i0;
        lit[p] = (lit[q]! * (1 - a) + lit[q + 1]! * a) * (1 - c) + (lit[q + nx]! * (1 - a) + lit[q + nx + 1]! * a) * c;
      }
    }
    for (let p = 0; p < out.length; p++) out[p]! += (energy[b]! / all) * lit[p]!;
  }
  const data = new Uint8Array(nx * nz);
  for (let p = 0; p < out.length; p++) data[p] = Math.round(255 * Math.sqrt(Math.min(1, out[p]!)));
  const texture = new DataTexture(data, nx, nz, RedFormat, UnsignedByteType);
  texture.name = 'water far lee';
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, width, depth };
}
