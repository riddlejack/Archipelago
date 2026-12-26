import type { Lensed } from './lens';
// What goes into the finding of a photo's exact camera, and what comes out.

/** Heights on a square grid: point (i, j) lies at x0 + i * step east and z0 + j * step south. NaN where there is nothing. */
export interface Grid { x0: number; z0: number; step: number; w: number; h: number; height: Float32Array }
/** A house as an outline (x, z, x, z … in meters east and south, not closed) with the heights of its foot and its roof. */
export interface House { ring: ArrayLike<number>; foot: number; roof: number }
/** Triangles in meters: east, up, south. What is no house and stands nearer than a few steps from the eye is looked past. */
export interface Solid { position: Float32Array; index: Uint32Array; kind?: 'house' | 'ground' | 'other'; /** for every triangle the number of the house it belongs to, under a million; only houses that are told apart can be lined up one by one */ part?: Uint32Array }
export interface Scene {
  houses?: House[];
  solids?: Solid[];
  /** the ground, finest first; where a finer one has a height the coarser ones are not drawn */
  ground: Grid[];
  /** what lies on the ground, seen from above, the finest first: `n` by `n` points of a square reaching `half` meters from the middle, row after row from the northwest, two bytes each: water, then roads and paths */
  cover?: { half: number; n: number; px: Uint8Array }[];
  /** how high the sea stands here; ground no higher is water, also farther out than `cover` tells */
  sea?: number;
  /** how high the trees stand over the ground, 0 where there are none */
  trees?: Grid;
  /** more levels a person can stand on: an upper street, a bridge, a quay */
  floors?: Grid[];
}
export interface Guess {
  x: number; z: number;
  /** how far off that may be, in meters */
  error: number;
  /** more places it may be, searched as well */
  also?: { x: number; z: number; error: number }[];
  /** degrees clockwise from north, and how far off (25 if not said) */
  bearing?: number | null; bearingError?: number;
  /** degrees from the top of the picture to its bottom, one or several to try */
  vfov?: number | number[] | null;
  /** where nobody knows the lens: about how many degrees the photo sees along its longer side, by eye, good to some 25 percent */
  across?: number | null;
  /** the eye's height over the ground, 1.6 if not said */
  eye?: number;
}
export interface Placed { position: [number, number, number]; yaw: number; pitch: number; roll: number; vfov: number }
/** A camera, and what the photo says of the houses in front of it. */
export interface Settled {
  pose: Placed;
  /** the lens's bend: a point r half-diagonals from the middle lies r * (1 + bend * r * r) from it in the photo; 0 where it was not looked for */
  bend: number;
  /** houses that the photo shows to be otherwise than the map: the number of the house in `scene.houses` (or its `part`), by how many meters it stands farther east and south, and by how many its roof is higher */
  houses: { part: number; x: number; z: number; roof: number }[];
  /** how far the houses' skyline is from the photo's in the middle, in thousandths of its longer side: as the map has them, and at the end. null where no roof stands against the sky */
  off: [before: number, after: number] | null;
  /** what share of the world's outlines has a line of the photo within 1.5 pixels, the photo taken as 1024 long: before the last step, and at the end. null where that step was left out */
  lies: [before: number, after: number] | null;
}
export interface Lined extends Settled {
  /** 'yes': the page may say that it fits. 'maybe': show it and let the person decide. 'no': it is only the best of nothing. */
  sure: 'yes' | 'maybe' | 'no';
  /** how well the edges of photo and world lie on each other, 0 to 1 */
  match: number;
  /** how alike their shapes are (near and far, sky, outlines), about 2 where it fits */
  shape: number;
  /** what share of the photo's own steps in depth and skyline the world explains, 0 to 1 */
  told: number;
  /** by how much it beats every view from elsewhere or in another direction: under 0.35 there is a rival */
  clear: number;
  /** how much of what scored well looks the same way, 0 to 1: near 1 the direction may be right even where the spot is not */
  agree: number;
  /** so many meters the spot may be off though the picture fits, 60 at most: large where all that is seen stands far away. The direction is right all the same */
  loose: number;
  /** where the spot was known to 40 m and the direction roughly, and the answer is not sure: the best turn, tilt and lens from that spot, a few meters at most away from it. `sum` over 2 is good, `told` as above */
  held: (Settled & { sum: number; told: number }) | null;
  /** the numbers behind `sure` */
  signs: Record<string, number>;
  /** other cameras worth offering, best first */
  others: Placed[];
  /** whether the depth network took part */
  net: boolean;
  seconds: Record<string, number>;
}
/** What a photo says before any place is known, on a grid of w by h. */
export interface Reading {
  w: number; h: number;
  /** one over the distance, in the network's own measure, with 1 for the nearest; null without the network */
  near: Float32Array | null;
  /** 1 where there is sky */
  sky: Uint8Array;
  /** what every pixel shows, on its own grid: how likely it is KINDS in turn (they need not add up to 1: people, cars and the like are none of them); null without that network */
  shows?: { w: number; h: number; map: Float32Array; /** how much of that to believe, 1 if not said */ trust?: number } | null;
  /** what the lens can be and the tilt that goes with each, with the third network */
  lens?: Lensed | null;
  /** the horizon as the near ground tells it, with the network */
  level?: { share: number; row: number; slope: number } | null;
  /** the lowest row of the open sky in each column of the photo's own pixels, NaN where there is none */
  skyline: Float32Array;
}
