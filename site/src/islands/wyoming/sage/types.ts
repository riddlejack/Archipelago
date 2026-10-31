// The sage's data, free of three.js. A plant (a sagebrush, a rabbitbrush, a tuft of bunchgrass) is grown once into
// two lists of records, in metres, y up, the foot at the origin:
//   blades   one triangle each: a leaf (its point at the leaf's foot, widening to the tip), a needle (a grass blade,
//            a flowering stalk: its point at the tip), a flower head
//   wood     one tapering segment each, drawn as a ribbon turned to the eye
// Both lists are ordered so that ANY PREFIX is an even sample of the whole plant: a far bush is the first few
// hundred of the same blades the near bush has, drawn larger. That is the whole of the level of detail (lod.ts).

export type Species = 'sage' | 'rabbitbrush' | 'grass';
/** cushion: low, leaves to the ground. round: the common uneven mound. leggy: bare dark stems below a lifted crown. */
export type Habit = 'cushion' | 'round' | 'leggy';

export interface PlantParams {
  seed: number;
  species: Species;
  habit: Habit;
  /** metres, foot to the top of the leaves (flowering stalks stand above this) */
  height: number;
  /** metres across the crown */
  width: number;
  /** 0..1: the share of the crown's limbs that are dead, grey and bare */
  dead: number;
  /** 0..1: how many of the upper sprays carry a flowering stalk (August) */
  stalks: number;
}

/** what a blade is, as the leaf material numbers it (three bits) */
export const SAGE_LEAF = 0, SAGE_STALK = 1, RABBIT_LEAF = 2, RABBIT_FLOWER = 3, GRASS_BLADE = 4, GRASS_SEED = 5, DRY_LEAF = 6;
/** a leaf of the crown's body, under the outer sprays: larger, older, and lit less (grow.ts BODY) */
export const INNER_LEAF = 7;

/** floats per blade record and per wood record (three texels of four each, see library.ts) */
export const BLADE_FLOATS = 12, WOOD_FLOATS = 12;

/**
 * Blade record, 12 floats:
 *   0..2  the triangle's point (a leaf's foot, a needle's tip), metres
 *   3     sky * 32 + depth, each 0..31: how much sky the blade sees, and how deep it sits along the crown's normal
 *         (for a flowering stalk the second number is the stalk's own random, so a field can ask for fewer stalks)
 *   4..6  from the point to the middle of the wide end, metres
 *   7     half the width of the wide end, metres
 *   8..9  the crown's outward normal there, octahedral
 *   10    kind + 8 * value (value 0..127: the blade's own lightness)
 *   11    roll, radians: the turn of the wide end about the blade's axis
 * Wood record, 12 floats:
 *   0..2  one end, 3 its radius; 4..6 the other end, 7 its radius (metres)
 *   8     how much sky the wood sees, 0..1
 *   9     1 dead (grey, barkless), 0 live
 *   10    metres along the branch at the first end (for the bark's streaks)
 *   11    a random 0..1 per branch
 */
export interface Plant {
  params: PlantParams;
  /** the largest horizontal reach of any blade from the foot, metres */
  radius: number;
  /** foot to the highest blade, metres (stalks included) */
  top: number;
  blades: Float32Array;
  bladeCount: number;
  wood: Float32Array;
  woodCount: number;
  /** wood is ordered thickest first; woodRadii[i] is segment i's larger radius, so a radius cut is a prefix */
  woodRadii: Float32Array;
  /**
   * the crown seen from straight above in three layers of height, FOOT x FOOT, RGBA 0..255 over the square
   * [-footHalf, footHalf]: R low third, G middle, B top (each how much of the light that layer stops), A all three
   */
  footprint: Uint8Array;
  footHalf: number;
}

export const FOOT = 64;
