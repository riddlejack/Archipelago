// The sage's data, free of three.js: a bush is wood (branches) and sprigs (leaf tufts, flower stalks), in metres,
// y up, the foot at the origin. Everything a renderer needs is here; nothing here knows about cameras or materials.

export type Species = 'sage' | 'rabbitbrush';
/** cushion: low, leaves to the ground. round: the common dome. leggy: bare dark wood below a lifted crown. */
export type Habit = 'cushion' | 'round' | 'leggy';

export interface BushParams {
  seed: number;
  species: Species;
  habit: Habit;
  /** metres, foot to the top of the leaves (flower stalks stand above this) */
  height: number;
  /** metres across the crown */
  width: number;
  /** 0..1: the share of the crown's limbs that are dead, grey and bare */
  dead: number;
  /** 0..1: how many of the upper sprigs carry a flowering stalk (August) */
  stalks: number;
}

/** what a sprig is, as the materials number it */
export const SAGE_LEAF = 0, SAGE_STALK = 1, RABBIT_LEAF = 2, RABBIT_FLOWER = 3;

/** Sprigs as parallel arrays; index i is one sprig. The order is shuffled so any prefix is spread over the crown. */
export interface Sprigs {
  count: number;
  /** xyz of the sprig's foot (where it leaves the wood) */
  base: Float32Array;
  /** unit xyz: the way it grows */
  dir: Float32Array;
  /** unit xyz: the crown's outward normal at the sprig, for rounded shading */
  normal: Float32Array;
  /** metres from foot to tip */
  size: Float32Array;
  /** 0 on the crown's surface, towards 1 deep inside */
  depth: Float32Array;
  /** SAGE_LEAF, SAGE_STALK, RABBIT_LEAF or RABBIT_FLOWER */
  kind: Uint8Array;
  /** two per sprig: hue and value jitter, each -1..1 */
  tint: Float32Array;
  /** radians about dir */
  roll: Float32Array;
}

export interface Branch {
  /** 0 stem from the foot, 1 limb, 2 twig, 3 twiglet (to one sprig, or a bare dead end) */
  level: 0 | 1 | 2 | 3;
  dead: boolean;
  /** the path, xyz per point, at least two points */
  pts: number[];
  /** radius at the first and last point, metres */
  r0: number;
  r1: number;
}

export interface Bush {
  params: BushParams;
  /** height of the crown's underside above the foot */
  crownBase: number;
  /** the largest horizontal reach of any sprig from the foot */
  radius: number;
  branches: Branch[];
  /** leaf tufts (and a rabbitbrush's flower heads) */
  tufts: Sprigs;
  /** sage flowering stalks, kept apart because they have their own geometry and thin out sooner */
  stalks: Sprigs;
}

/** a bush standing somewhere: foot position in the patch's frame and a turn about y */
export interface Placed {
  bush: Bush;
  x: number;
  y: number;
  z: number;
  yaw: number;
}
