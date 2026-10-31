// The kit's data, free of three.js. A plant (a shrub of lobes and sprays, a vase of stems, a tuft of grass) is grown
// once into two lists of records, in metres, y up, the foot at the origin:
//   blades   one triangle each: a leaf (its point at the leaf's foot, widening to the tip), a needle (a grass blade,
//            a flowering stalk: its point at the tip), a flower head
//   wood     one tapering segment each, drawn as a ribbon turned to the eye
// Both lists are ordered so that ANY PREFIX is an even sample of the whole plant: a far bush is the first few
// hundred of the same blades the near bush has, drawn larger. That is the whole of the level of detail (lod.ts).
//
// What a plant is grows from its SPECIES (below): plain data, so a worker can grow it and an island can write its
// own. Wyoming's three (species.ts) are the sage's constants (wyoming/sage grow.ts, palette.ts) written as records.

/**
 * How a species grows (grow.ts):
 *   shrub  the sage's: an uneven mound of lobes, sprays of leaves on its surface, wood grown back from the sprays to
 *          a fan of stems at the foot, a dark body of leaves under the sprays
 *   vase   the rabbitbrush's: many thin stems from a woody base, fanning a little, needles up their upper part and a
 *          flat-topped cluster of heads on every tip
 *   tuft   the bunchgrass's: arching blades from a tight base, a few seed stalks over them
 * (A tree and a palm frond are left room for here and not built.)
 */
export type Form = 'shrub' | 'vase' | 'tuft';
/** cushion: low, leaves to the ground. round: the common uneven mound. leggy: bare dark stems below a lifted crown. */
export type Habit = 'cushion' | 'round' | 'leggy';
/** sRGB 0-255 as the camera recorded it in his frames */
export type RGB = readonly [number, number, number];
/** a colour at a blade's foot and at its tip */
export type FootTip = readonly [RGB, RGB];
export type Range = readonly [number, number];
/** a number per habit */
export type ByHabit<T> = { readonly cushion: T; readonly round: T; readonly leggy: T };

/** what a blade is, as the leaf material numbers it (three bits): forms the material treats differently */
export const LEAF = 0, STALK = 1, NEEDLE = 2, FLOWER = 3, BLADE = 4, SEED = 5, DRY = 6;
/** a leaf of the crown's body, under the outer sprays: larger, older, and lit less (grow.ts body) */
export const INNER = 7;
export const KINDS = 8;
/** the kinds by name, in their numbers' order (a species' colours are keyed by these) */
export const KIND_NAMES = ['leaf', 'stalk', 'needle', 'flower', 'blade', 'seed', 'dry', 'inner'] as const;
export type KindName = (typeof KIND_NAMES)[number];
/** what a wood segment is (wood record field 9): live bark, dead grey wood, a felted green stem (the vase's) */
export const BARK = 0, DEADWOOD = 1, STEM = 2;

/**
 * A shrub's numbers (form 'shrub'): the sage's constants. Lengths in metres. Ranges are drawn uniformly; a number
 * per habit is the cushion's, the round mound's and the leggy bush's.
 */
export interface ShrubSpec {
  /** lobes in the crown: round(base[habit === 'cushion' ? 0 : 1] + width * perWidth + gauss * jitter), within least..most */
  lobes: { base: Range; perWidth: number; jitter: number; least: number; most: number };
  /** how far the crown is one mound (1) or lobes standing apart round a small middle: bush to bush */
  parts: Range;
  /** an outer lobe's top over the plant's height */
  lobeTop: Range;
  /** the crown's underside over a lobe's top (how high the leaves start): leggy bushes stand on bare stems */
  lift: ByHabit<Range>;
  /** sprays end where the crown's normal points further down than this (y of the unit normal) */
  underCut: ByHabit<number>;
  /** metres between neighbouring sprays on the crown's surface */
  spacing: number;
  /** a spray's mean length, and the spread of lengths about it (a ragged top) */
  spray: number;
  sprayRange: Range;
  /** how far a spray leans out with the crown's surface (less where the surface faces up) */
  lean: number;
  /** the share of outer sprays with a second, fine-leaved spray a hand under them */
  underShare: number;
  /** the most outer sprays a crown keeps (a larger crown keeps an even share, its leaves drawn larger) */
  shellMost: number;
  /** bare patches where the wood shows through: the share of the crown, bush to bush, plus dead * deadBare */
  bare: Range;
  deadBare: number;
  /** the leaves of a spray: length at its foot, less `lengthTip` at its tip, times lengthJitter; width over length;
   *  one leaf every `step` metres up the shoot, within count; the share that are dry deep in the crown */
  leaf: { length: number; lengthTip: number; lengthJitter: Range; width: Range; step: number; count: Range; dryShare: number };
  /** the body under the sprays: layers set into each lobe; blades is the triangles of one body spray, each a fan
   *  (a fascicle) the material cuts into leaves, `wide` half the fan's width over its length. Empty: no body. */
  body: readonly { frac: number; least: number; most: number; spacing: number; blades: number; len: number; wide: number }[];
  /**
   * The shell first (heath-look-2): the body's blades and the deepest sprays' come after every outer spray's in the
   * blade order, so a thinned crown (a prefix) is its lit shell and the dark inside comes in only near. Without it a
   * thinned crown kept its body as often as its sprays, each drawn as large a card, and read dark at 30 m.
   * Absent (the sage): the body interleaved from the first rounds. A number 0..1 (heath-look-3): the share of the
   * body's groups held back, the rest interleaved as the sage's, so a thinned crown keeps some of its dark between
   * the sprays (all held back, a thinned crown came out lighter and greyer at 30 m than whole: manuka 3 times, linear).
   */
  shell?: boolean | number;
  /** the wood: stems from the foot, base + floor(r * spread) (+ wideMore over 1.2 m across); a twig's radius; the
   *  thickest stem as a share of the width, within least..most; how much a limb's joints are knocked out of line */
  wood: { stems: ByHabit<Range>; wideMore: number; twig: number; girth: number; girthJitter: Range; girthLeast: number; girthMost: number; kink: number };
  /** flowering stalks over the crown (the sage's in August): their length and heads to the metre */
  stalk: { length: Range; heads: Range };
  /**
   * 0..1: how the wind shears the crown. The windward side is lowered by this share of its height and rises to the
   * full height at the leeward side; the sprays lean downwind by it. Grown with the leeward side at the plant's +x:
   * a placement turns it there (place.ts leeYaw). 0 (the sage): untouched.
   */
  shear: number;
  /**
   * 0..1: how far the wind has planed the crown's top flat: the top `plane` of its height is pressed to a third of its
   * rise and the crown stretched back to its height (a lumpy table with steeper sides, not a dome). Absent or 0 (the sage): untouched.
   */
  plane?: number;
}

/** A vase's numbers (form 'vase'): the rabbitbrush's. */
export interface VaseSpec {
  /** stems: width * perWidth, within least..most; each stem's radius at its foot */
  stems: { perWidth: number; least: number; most: number; radius: Range };
  /** needles up each stem: how many, and their length and half-width */
  needles: { count: Range; length: Range; width: Range };
  /** the share of stems with a cluster of heads on the tip; a cluster's radius */
  cluster: { share: number; radius: Range };
}

/** A tuft's numbers (form 'tuft'): the bunchgrass's. */
export interface TuftSpec {
  /** blades: width * perWidth, within least..most; half-width */
  blades: { perWidth: number; least: number; most: number; width: Range };
  /** seed stalks: stalks share * count; length over the tuft's height */
  stalks: { count: Range; length: Range };
  /**
   * Dead straw blades (Poa in March: a third to half of its blades). When true, the plant's `dead` (sizes.dead) is the
   * share of its blades that are dead, the outer ones more often; a dead blade is drawn as a grass blade in the
   * species' `dry` colours (blade record field 10's dry flag, materials.ts). Absent: none (the bunchgrass).
   */
  dry?: boolean;
  /**
   * A far card (far.ts) and a shade of its blades (heath-look-2). When true the tuft's pictures are taken with the
   * shrubs' (appended after them, so a shrub's picture keeps its place), it hands over to its card as a shrub does
   * instead of sinking away at the tufts' cut, and its ground shade is laid from its blades (each blade's middle and
   * tip a small disc, in the layer of its height) rather than one disc at its foot. Absent: no card (the bunchgrass).
   * (prepare.ts and strip.ts, which lay far blocks in workers, take pictures of shrubs only: a raster placement of a
   * species with `far` needs them to append its tufts the same way.)
   */
  far?: boolean;
}

/**
 * How a library's plants of a species are sized (library entries may give their own). f = i / (count - 1).
 *   width   geometric: from * ratio ** f * jitter (a factor). linear: from + f * span + jitter. step: from + i * step + jitter.
 *   habit   h = r() + (f - 0.5) * tilt: a cushion under `cushion`, round under `round`, else leggy; or one habit always
 *   height  max(least, min(most, width * aspect * (width > tallFrom ? tallK : 1) + base)); aspect per habit or one
 *           range or number; base a range or a number
 *   dead    a number, or bands: d = r(), the first band whose upTo is over d gives a range
 *   stalks  a number, or a range (raised to pow), with `none` the share of plants that have none
 */
export interface Sizes {
  width: { law: 'geometric'; from: number; ratio: number; jitter: Range } | { law: 'linear'; from: number; span: number; jitter: Range } | { law: 'step'; from: number; step: number; jitter: Range };
  habit: Habit | { tilt: number; cushion: number; round: number };
  aspect: number | Range | ByHabit<Range>;
  base?: number | Range;
  least?: number;
  most?: number;
  tallFrom?: number;
  tallK?: number;
  dead: number | readonly (readonly [number, number, number])[];
  stalks: number | { none?: number; range: Range; pow?: number };
}

export interface Species {
  /** a name the placement can ask for ('sagebrush', 'heath') */
  name: string;
  form: Form;
  shrub?: ShrubSpec;
  vase?: VaseSpec;
  tuft?: TuftSpec;
  sizes: Sizes;
  /** albedo, as sRGB that the lit crown is to come out at (his frames' patches: say which in `sources`); per kind of blade, foot and tip */
  colours: Partial<Record<KindName, FootTip>>;
  /** the wood's: live bark dark and light, dead wood dark and light, a felted stem */
  wood: { bark: readonly [RGB, RGB]; dead: readonly [RGB, RGB]; stem?: RGB };
  /** how the leaf material cuts a card into leaves: a leaf's width across its tip (metres), length over width, and
   *  the tip of a leaf drawn as itself: 3 lobes (big sagebrush's trident), 0 a rounded tip (an oval leaf) */
  cut: { width: number; aspect: number; tipLobes: number };
  /** where the colours came from: frame, crop, the measured patch */
  sources?: Record<string, string>;
  /** a factor on this species' far cards' colour, linear (far.ts): the library's farTone where absent */
  farTone?: number;
}

export interface PlantParams {
  seed: number;
  species: Species;
  /** the library entry it was grown for (its palette row in the materials) */
  group: number;
  habit: Habit;
  /** metres, foot to the top of the leaves (flowering stalks stand above this) */
  height: number;
  /** metres across the crown */
  width: number;
  /** 0..1: the share of the crown's limbs that are dead, grey and bare */
  dead: number;
  /** 0..1: how many of the upper sprays carry a flowering stalk */
  stalks: number;
}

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
 *   10    kind + 8 * value + 1024 * dry (value 0..127: the blade's own lightness; dry 0|1: a tuft's dead straw blade,
 *         coloured from its entry's DRY slot; at most 2047, exact in a half float). No room for a species: the
 *         instance's plant names its library entry, whose colours the material reads (materials.ts palette)
 *   11    roll, radians: the turn of the wide end about the blade's axis
 * Wood record, 12 floats:
 *   0..2  one end, 3 its radius; 4..6 the other end, 7 its radius (metres)
 *   8     how much sky the wood sees, 0..1
 *   9     BARK, DEADWOOD or STEM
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
