// The cape's pines as kit tree species (kit/plants/trees, grower 'open'): the Aleppo pine (Pinus halepensis, pi
// blanc) as the trees by the upper bends and on the north ridge, and the same pine as the stunted 1-3 m scrub on the
// crest slopes (the dark "maquis" right of his 009, which the island had read as mastic). The spec is
// docs/photography-run/islands/plants/sand-to-sea-maquis-species.md (section 2 and the table); his crops are
// maquis-007-aleppo-pine.jpg, maquis-013-pines.jpg and maquis-009-needle-shrub.jpg beside it.
//
// The colours are sRGB albedos chosen from his frames' measured patches, NOT yet measured against renders under the
// island's light (nothing here has been rendered): the study page's builder sets them, as the sage's were set.
// Not wired: sand-to-sea/cape-trees.ts still draws its own pines; this waits for the cut's ground.
import { type TreeLibrarySpec, type TreeSpecies } from '../../kit/plants/trees/species';

const CAPE_SOURCES = {
  needle: 'spec section 2: 007 lit crown (1910,305,230,230) brightest fifth 200,206,180 / mean 130,139,110 / darkest 66,74,59; 007 shaded crown (153,611,230,230) 180,189,174 / 100,111,96 / 44,54,42. Foot and tip put the lit mean between them, kept yellower (R over B 1.35 against the frame\'s 1.18, which carries the sky\'s blue): the spec\'s "distinctly yellowish green". First guess, to be set against renders.',
  bark: 'spec: 007 limbs (1745,1030,30,110) brightest fifth 206,210,207 / mean 112,119,117 / darkest 49,58,65: silver-grey; the ribbons\' dark and light span the mean. Old trunks orange-red and fissured at the foot (spec [6]): the foot colour, over the lowest 1.2 m. The tubes\' tint is the step from the cottonwood\'s calibrated trunk (his 006, mean 60,59,56) to this mean in linear light: unrendered.',
  dead: 'his 007: the bare dead twigs inside the crown are the lightest wood, near the limbs\' brightest fifth (206,210,207)',
  cones: 'spec: orange-brown male cone clusters at the base of the new shoots in early April (orange specks in 007 and in 009\'s scrub); old cones 5-12 cm on short stalks, angled back, brown',
  survey: 'cape-trees.json (layout t): mean orthophoto colour of the 101 tree crowns, leaving out the five "trees" over 10 m with radii under 2.3 m (cliff edges or masts, spec): 81,90,88',
};

/** The Aleppo pine as a tree: 4-8.5 m (survey p50 6.5 m, p90 8.7 m), crowns 4-6 m across, open and flat-topped, of separate tufts on a leaning, sinuous trunk. */
export const ALEPPO_PINE: TreeSpecies = {
  name: 'aleppo',
  grower: 'open',
  open: {
    sinuous: [0.04, 0.08], waves: [0.8, 1.8], forkLow: 0.08, splay: 0.5, dome: 0.25,
    // tufts 0.75-1.25 m across, half as tall as wide, with a seventh of their radii clear between any two (kit-trees-C,
    // on the cape: at cover 1.4 and gap 0.25 the crown read as wisps from 100 m, a few tufts on bare limbs; 007's
    // crown is a mass of tufts with sky between, not a skeleton)
    tuft: { radius: [0.38, 0.62], flat: 0.55, cover: 2.0, gap: 0.15, twigs: 60 },
    // three to five limbs from the fork, forking to their tufts; a tuft's limb 4.4 cm across; out level first
    limbs: { first: [3, 5], forks: 6, tip: 0.016, sweep: 0.6 },
    twig: { length: [0.3, 0.7], radius: 0.006 },
    deadLimbs: 1.2,
  },
  // needles in pairs 60-120 x 0.7-1 mm, as a brush 15-25 cm across on the last 15-25 cm of each shoot (spec, [5][6])
  leaf: { unit: 'needle-brush', length: [0.06, 0.12], width: [0.0007, 0.001], perTwig: [8, 10], brush: { across: [0.15, 0.25], along: [0.15, 0.25] } },
  // many dead lower and inner twigs stay on and go silver (007)
  dead: 0.15,
  // a cluster at the foot of about one shoot in ten (a few to a tuft); an old cone on about one in twelve
  cones: { male: { share: 0.1, size: [0.008, 0.016] }, old: { share: 0.08, size: [0.05, 0.12] } },
  bark: 'ROUGH',
  colours: {
    // (round five, s2s-plants: 116,132,96 / 178,192,144 from 007's close lit crown read on the cape from 100 m as
    // pale cauliflower against the dark maquis and from 300 m as pale dusters; his 004 from above the hairpins has the
    // pines darker than the limestone, as dark as the maquis' lit tops. The needles at 0.72 of it, their blue cut a little more)
    needle: [[84, 97, 66], [128, 141, 99]],
    dry: [[96, 74, 52], [146, 114, 80]],
    cone: [[168, 96, 48], [214, 138, 66]],
  },
  wood: {
    bark: [[55, 60, 62], [130, 136, 135]],
    dead: [[112, 115, 114], [188, 190, 186]],
    pale: [[176, 178, 160], [226, 226, 208]],
    scar: [44, 42, 38],
    rough: [[55, 60, 62], [130, 136, 135]],
    stem: [[84, 60, 46], [130, 104, 84]],
    // (kit-trees-C: 128,84,62 over 1.8 m read as a red sock under a white trunk from 100 m on the cape)
    foot: { colour: [112, 88, 72], metres: 1.4 },
    tint: [2.05, 2.3, 2.35],
  },
  // a needle cell 3 mm across (a needle drawn 1.6 px at 3 m, under the cell: needles with sky between at the fan's
  // wide end), its length the whole card (one row: aspect 40), the card not widened (the brush's span is in the record)
  cut: { width: 0.003, aspect: 40, spray: 1, leafWidth: 0.08 },
  sizes: { height: { from: 4, span: 4.5, phase: 0.1, pow: 1 }, reach: [0.3, 0.38], reachPlus: 0.6, base: [0.32, 0.5], lean: [0.1, 0.35] },
  survey: [81, 90, 88],
  sources: CAPE_SOURCES,
};

/**
 * The same pine stunted by wind and goats: 1-3 m, wider than tall, dense, forked low, more of it dead and silver,
 * small tufts close together (his 009, crop maquis-009-needle-shrub.jpg). Darker than the trees.
 */
export const ALEPPO_SCRUB: TreeSpecies = {
  ...ALEPPO_PINE,
  name: 'aleppo-scrub',
  open: {
    sinuous: [0.03, 0.1], waves: [1, 2.2], forkLow: 0.65, splay: 0.8, dome: 0.5,
    tuft: { radius: [0.28, 0.48], flat: 0.7, cover: 2.2, gap: 0.05, twigs: 90 },
    limbs: { first: [2, 4], forks: 6, tip: 0.012, sweep: 0.45 },
    twig: { length: [0.2, 0.45], radius: 0.004 },
    deadLimbs: 2.5,
  },
  leaf: { ...ALEPPO_PINE.leaf, perTwig: [8, 11] },
  // (no orange-red foot: a stunted pine's stems are thin and grey, and lie low)
  wood: { ...ALEPPO_PINE.wood, foot: undefined },
  dead: 0.22,
  cones: { male: { share: 0.12, size: [0.008, 0.014] }, old: { share: 0.05, size: [0.05, 0.1] } },
  colours: {
    ...ALEPPO_PINE.colours,
    needle: [[56, 71, 58], [97, 116, 92]],
  },
  sizes: { height: { from: 1, span: 2, phase: 0.35, pow: 1 }, reach: [0.5, 0.75], reachPlus: 0.25, base: [0.05, 0.15], lean: [0, 0.2] },
  // (the survey takes the scrub for shrubs: the 5,206 shrub crowns' mean)
  survey: [82, 88, 83],
  sources: {
    ...CAPE_SOURCES,
    needle: '009 pine scrub (1700,950,300,250) 87,93,81 / 43,53,44 / 18,29,23 and (1880,1000,250,180) 74,80,71 / 37,46,39 / 18,27,22. 009 is graded: against 010 (same place, same moment, near neutral) its sward is about 0.6 as bright, and its shadows are pushed to cyan (blue at or above red in the darkest fifths). So the mean is ungraded by 1 / 0.6 in linear light (43,53,44 to about 56,68,57) and its blue taken down for the cyan (56,68,53); foot and tip put that between them, lifted a little, since the rest of the scrub\'s dark is its own density\'s shade (occlude), not its needles\'. Less yellow than the trees. First guess, to be set against renders.',
    survey: 'cape-trees.json (layout t): the survey sees the scrub as shrubs; the 5,206 shrub crowns\' mean 82,88,83',
  },
};

/** The cape's pine library: 8 trees and 6 scrub, one stream (kit species.ts treeParams). */
export const capeTreeLibrary = (seed = 9): TreeLibrarySpec => ({
  seed,
  entries: [
    { species: ALEPPO_PINE, count: 8 },
    { species: ALEPPO_SCRUB, count: 6 },
  ],
});

/**
 * A crown's lean from cape-trees.json (dx, dz in SLAB metres: slab x along bearing 45, z along bearing 315, so z is
 * not south) as a placement's lean [east, north] in the island's world frame (east = world x, north = -world z),
 * by sand-to-sea/ground.ts slabToWorld: layout 'a' (T, A) world x = xs - L/2, z = W/2 - zs, so [dx, dz];
 * layout 'b' world x = W/2 - zs, z = L/2 - xs, so [-dz, dx]. Read the lean the same whatever field 11 says.
 */
export const capeLean = (orientation: 'a' | 'b', dx: number, dz: number): [number, number] => (orientation === 'a' ? [dx, dz] : [-dz, dx]);
