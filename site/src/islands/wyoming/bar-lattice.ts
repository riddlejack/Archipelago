// Wyoming island, the bend's gravel bar: its numbers and the stones' lattices (bar.ts paints them, cobbles.ts stands
// them up, in a worker too: so this has no imports).

/** The bar's numbers (linear albedo; metres). */
export const BAR = {
  /** the stones' kinds: grey, tan, dark blue-grey, near-black, rust, white quartzite (their shares are the steps) */
  kinds: [
    [0.34, 0.33, 0.315],
    [0.36, 0.33, 0.29],
    [0.17, 0.17, 0.175],
    [0.07, 0.068, 0.066],
    [0.31, 0.21, 0.145],
    [0.6, 0.58, 0.54],
  ],
  steps: [0.55, 0.8, 0.89, 0.94, 0.965],
  /** the matrix between the stones: sand and granules low on the bar, the pale dry sand at its top */
  matrix: [0.15, 0.14, 0.125],
  matrixDry: [0.45, 0.39, 0.3],
  /** the albedo's gain over the kinds (set so the lit bar's median at his pose is his) */
  gain: 1.23,
  /** the stones' cover of the matrix at the water and on the dry top (the zone's mean), and the mean's light */
  cover: [0.85, 0.35],
  flat: 0.77,
  /** the wet band: albedo kept at the water (0.5) and how far up (m over the water) it reaches; the damp beyond */
  wet: 0.62,
  wetTo: 0.1,
  dampTo: 0.35,
  damp: 0.9,
};

/** One lattice of stones: its cell, turn, offset, the stones' radii as shares of the cell, and a seed. */
export interface Lat {
  cell: number;
  rot: number;
  off: [number, number];
  r: [number, number];
  seed: number;
}
// pebbles (two lattices), cobbles (two), large cobbles (one); the larger drawn over the smaller
export const PEBBLE: Lat[] = [
  { cell: 0.075, rot: 0.41, off: [0.013, 0.051], r: [0.26, 0.48], seed: 3.1 },
  { cell: 0.075, rot: 1.37, off: [0.041, 0.007], r: [0.22, 0.46], seed: 17.9 },
];
export const COBBLE: Lat[] = [
  { cell: 0.2, rot: 2.21, off: [0.07, 0.13], r: [0.26, 0.48], seed: 41.3 },
  { cell: 0.2, rot: 0.83, off: [0.151, 0.029], r: [0.22, 0.46], seed: 63.7 },
];
export const LARGE: Lat = { cell: 0.48, rot: 1.79, off: [0.21, 0.33], r: [0.2, 0.4], seed: 88.1 };
