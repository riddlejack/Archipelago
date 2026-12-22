// The Holy Cities island's trees and planted things as the plant kit's species (kit/plants/trees: grown as twigs,
// leaves and wood, no photograph in them, the way Wyoming's and the cape's are), October 29, 2026. Jack, that evening: every tree and shrub here fell short of those on Wyoming, Abisko and the rest. Every kind trees.ts drew as card clumps round
// a dark core is here instead:
//   stone pine   the umbrella pines of the gardens and the Campo Santo (the open plan, the cape's Aleppo pine's: a
//                bare trunk forking high, limbs sweeping out to separate tufts, a flat dome with sky between them)
//   plane        the planes round the square and the row behind the north arm (the broadleaf plan, the aspen's: a
//                pale trunk, rising limbs, leaves in loose bunches; in mid April the leaves young and yellow-green)
//   holm oak     the round crowns the map names no species for (the broadleaf plan, dense: small dark leaves)
//   olive        the olive trees in planters by Peter and Paul and round the obelisk (the broadleaf plan, gnarled,
//                its leaves narrow grey-green lances in sprays)
//   young olive  the saplings down the steps' grass strips (the kit's sapling form: thin stems from the root)
//   box          the clipped balls in pots by the altar and the ambo (the kit's clipped form)
//   olive heap   the cut olive branches heaped behind the barriers (the kit's heap form)
//   olive bush   the bushes on the fan over the steps (the heap form, small)
//
// DRAWN FROM WHAT (as trees.ts was; looked at, no pixel of them in the model)
//  - Umbrella pines: Jack's DSC_7159 (14 April 2025, from the dome): bare trunks forking high into a few limbs, a flat
//    dome of dense dark tufts; foliage 58,69,55 median, 46,57,47 to 75,91,63 in the frame.
//  - Planes: DSC_7159's row behind the north arm and DSC_7086 over the colonnade: tall, rather narrow crowns of fresh
//    leaves in rounded masses (59,70,40 median; 47,58,33 to 72,84,49), the lit side yellow-green.
//  - Olives and saplings: DSC_6834 (-001, 09:12): young olives about a metre high on the steps' grass, spiky, narrow
//    grey-green leaves; the large olives from the Governorate's release for the day (square-dress.ts). Clipped
//    shrubs in pots by the altar and the ambo (-001).
// ESTIMATED: every habit number, size and colour below, by eye on those frames and the species' habit (Pinus pinea
// needles in pairs 10-20 cm; Platanus x hispanica's young leaves in mid April under half grown; Quercus ilex leaves
// 3-7 cm; Olea europaea leaves 4-8 cm by 1-1.5; Buxus leaves 1.5-2.5 cm), the colours set against the renders.
import type { TreeLibrarySpec, TreeSpecies } from '../kit/plants/trees';

const SOURCES = {
  pine: 'DSC_7159 from the dome: umbrella pine crowns 58,69,55 median, 46,57,47 to 75,91,63',
  plane: 'DSC_7159 row behind the north arm, DSC_7086: 59,70,40 median; 47,58,33 to 72,84,49',
  olive: 'DSC_6834 (-001): the saplings on the steps; olive grey-green',
};
/** the wood nobody's bark needs (a kind a species does not wear still takes a row of the palette) */
const SPARE = { dead: [[112, 115, 114], [188, 190, 186]], scar: [44, 42, 38], stem: [[84, 66, 52], [134, 112, 92]] } as const;

/** Pinus pinea: a bare trunk to well over half its height, a flat umbrella of dense tufts with sky between them. */
export const STONE_PINE: TreeSpecies = {
  name: 'stone-pine',
  grower: 'open',
  open: {
    sinuous: [0.03, 0.07], waves: [0.6, 1.4], forkLow: 0, splay: 0.4, dome: 0.1,
    // tufts 1.1-1.8 m across and under half as tall, packed close (the umbrella is a mass, not wisps): DSC_7159
    tuft: { radius: [0.55, 0.9], flat: 0.42, cover: 2.6, gap: 0.06, twigs: 70 },
    // four to six limbs from the trunk's top, forking out to the tufts, level first (the umbrella's ribs)
    limbs: { first: [4, 6], forks: 7, tip: 0.02, sweep: 0.72 },
    twig: { length: [0.35, 0.8], radius: 0.008 },
    deadLimbs: 0.5,
  },
  // needles in pairs 10-20 cm, as a brush 22-32 cm across on the last 15-25 cm of each shoot
  leaf: { unit: 'needle-brush', length: [0.1, 0.18], width: [0.0012, 0.0018], perTwig: [10, 12], brush: { across: [0.22, 0.32], along: [0.15, 0.25] } },
  dead: 0.05,
  // a few male cones in April; the big round old cones (8-15 cm) on one shoot in sixteen
  cones: { male: { share: 0.05, size: [0.01, 0.018] }, old: { share: 0.06, size: [0.08, 0.14] } },
  bark: 'ROUGH',
  colours: {
    needle: [[52, 66, 46], [100, 116, 80]],
    dry: [[96, 74, 52], [146, 114, 80]],
    cone: [[150, 104, 64], [196, 150, 98]],
  },
  // the bark in long plates, orange-brown in the fissures' edges, grey-brown on the plates
  wood: { bark: [[66, 54, 46], [140, 116, 96]], rough: [[66, 54, 46], [140, 116, 96]], pale: [[176, 178, 160], [226, 226, 208]], ...SPARE, tint: [2.45, 1.85, 1.45] },
  cut: { width: 0.003, aspect: 40, spray: 1, leafWidth: 0.08 },
  sizes: { height: { from: 13.5, span: 3, phase: 0.2, pow: 1 }, reach: [0.4, 0.5], reachPlus: 0.5, base: [0.55, 0.68], lean: [0.04, 0.2] },
  sources: { needle: SOURCES.pine },
};

/** Platanus x hispanica in mid April: a pale mottled trunk, rising limbs, young leaves in loose bunches. */
export const PLANE: TreeSpecies = {
  name: 'plane',
  grower: 'aspen',
  broad: { sweep: [0.04, 0.12], waves: [0.8, 1.6], limbs: { base: 7, perMetre: 0.9 }, bunch: { least: 5, more: 4 }, girth: 1.7, twiglets: 0.08 },
  // the young leaves 9-14 cm, palmate, cut round at 7 cm
  leaf: { unit: 'broad', length: [0.09, 0.14], width: [0.06, 0.09] },
  dead: 0,
  // (the kit's pale bark is the aspen's, scarred black; the plane's flaking plates are the rough bark lifted pale)
  bark: 'ROUGH',
  colours: { leaf: [[74, 92, 56], [136, 152, 96]], needle: [[74, 92, 56], [136, 152, 96]] },
  // the bark flaking to cream, khaki and olive-grey plates
  wood: { bark: [[110, 106, 88], [190, 184, 156]], rough: [[110, 106, 88], [190, 184, 156]], pale: [[126, 122, 98], [204, 198, 170]], ...SPARE, tint: [2.5, 2.45, 2.15] },
  cut: { width: 0.005, aspect: 3.5, spray: 2, leafWidth: 0.07 },
  sizes: { height: { from: 15.5, span: 3, phase: 0.1, pow: 1 }, reach: [0.24, 0.3], reachPlus: 0.5, base: [0.3, 0.4] },
  sources: { leaf: SOURCES.plane },
};

/** Quercus ilex: a short dark trunk, many limbs, a dense round crown of small dark leaves. */
export const HOLM_OAK: TreeSpecies = {
  name: 'holm-oak',
  grower: 'aspen',
  broad: { sweep: [0.2, 0.45], waves: [1.2, 2.4], limbs: { base: 14, perMetre: 2.2 }, bunch: { least: 16, more: 9 }, girth: 1.5, twiglets: 0.03, leader: 0.62 },
  // (a card a cluster of the small leaves, 9-13 cm: the crown dense and dark, not an aspen's loose bunches)
  leaf: { unit: 'broad', length: [0.09, 0.13], width: [0.045, 0.065] },
  dead: 0,
  bark: 'BARK',
  colours: { leaf: [[40, 54, 34], [84, 100, 64]], needle: [[40, 54, 34], [84, 100, 64]] },
  wood: { bark: [[46, 44, 42], [98, 94, 88]], rough: [[46, 44, 42], [98, 94, 88]], pale: [[120, 118, 108], [180, 176, 164]], ...SPARE, tint: [1.4, 1.4, 1.4] },
  cut: { width: 0.005, aspect: 3.5, spray: 2, leafWidth: 0.024 },
  sizes: { height: { from: 8, span: 4, phase: 0.3, pow: 1 }, reach: [0.46, 0.56], reachPlus: 0.4, base: [0.2, 0.28] },
  sources: { leaf: 'the round crowns of the gardens and courtyards (context.ts mapTrees): holm oak by the rule there' },
};

/** Olea europaea in a planter: a gnarled grey trunk, a rounded open crown of narrow grey-green leaves in sprays. */
export const OLIVE: TreeSpecies = {
  name: 'olive',
  grower: 'aspen',
  broad: { sweep: [0.3, 0.55], waves: [1.6, 3], limbs: { base: 8, perMetre: 1.6 }, bunch: { least: 9, more: 6 }, lance: true, girth: 1.9, twiglets: 0.06 },
  // a spray card 9-14 cm long, its leaves lances 1.1 cm wide and 6 long (cut.width, aspect)
  leaf: { unit: 'broad', length: [0.09, 0.14], width: [0.025, 0.04] },
  dead: 0,
  bark: 'BARK',
  colours: { needle: [[92, 104, 86], [160, 168, 140]], leaf: [[92, 104, 86], [160, 168, 140]] },
  wood: { bark: [[70, 68, 62], [146, 140, 128]], rough: [[70, 68, 62], [146, 140, 128]], pale: [[150, 146, 136], [200, 196, 186]], ...SPARE, tint: [1.6, 1.85, 2.0] },
  cut: { width: 0.011, aspect: 5.5, spray: 1.5, leafWidth: 0.03 },
  sizes: { height: { from: 4.8, span: 1.2, phase: 0.4, pow: 1 }, reach: [0.42, 0.52], reachPlus: 0.3, base: [0.22, 0.32] },
  sources: { needle: SOURCES.olive },
};

/** A young olive about a metre high (the kit's sapling form): thin stems from the root, leaves held up along them. */
export const YOUNG_OLIVE: TreeSpecies = {
  ...OLIVE,
  name: 'young-olive',
  broad: { ...OLIVE.broad!, form: 'sapling' },
  leaf: { unit: 'broad', length: [0.07, 0.11], width: [0.018, 0.028] },
  // (darker than the planters' olives: his -001 has the saplings as a dark run of bushes down each strip, b5)
  colours: { needle: [[44, 62, 43], [178, 188, 162]], leaf: [[44, 62, 43], [178, 188, 162]] },
  wood: { ...OLIVE.wood, bark: [[84, 86, 74], [132, 132, 118]], tint: [0.5, 1.15, 1.2] },
  sizes: { height: { from: 0.85, span: 0.4, phase: 0.15, pow: 1 }, reach: [0.38, 0.48], reachPlus: 0.05, base: [0, 0] },
};

/** Box clipped to a ball (the kit's clipped form): a dense shell of small leaves on a short stem. */
export const BOX_BALL: TreeSpecies = {
  name: 'box-ball',
  grower: 'aspen',
  broad: { sweep: [0, 0], waves: [1, 1], limbs: { base: 0, perMetre: 0 }, bunch: { least: 0, more: 0 }, form: 'clipped' },
  leaf: { unit: 'broad', length: [0.045, 0.07], width: [0.018, 0.028] },
  dead: 0,
  bark: 'BARK',
  colours: { leaf: [[66, 82, 60], [148, 160, 128]], needle: [[66, 82, 60], [148, 160, 128]] },
  wood: { bark: [[62, 54, 44], [118, 104, 86]], rough: [[62, 54, 44], [118, 104, 86]], pale: [[120, 118, 108], [180, 176, 164]], ...SPARE },
  cut: { width: 0.005, aspect: 3.5, spray: 2, leafWidth: 0.013 },
  sizes: { height: { from: 0.9, span: 0.1, phase: 0.5, pow: 1 }, reach: [0.46, 0.5], reachPlus: 0, base: [0, 0] },
  sources: { leaf: 'DSC_6834 (-001): the clipped balls in pots by the altar and the ambo' },
};

/** Cut olive branches in a pile about a metre high and two and a half long (the kit's heap form). */
export const OLIVE_HEAP: TreeSpecies = {
  ...OLIVE,
  name: 'olive-heap',
  broad: { ...OLIVE.broad!, form: 'heap' },
  // (bigger sprays, a pile seen from a few metres is a mass of leaves; the cut leaves silvery, turned every way)
  leaf: { unit: 'broad', length: [0.12, 0.18], width: [0.035, 0.055] },
  colours: { needle: [[110, 122, 102], [178, 186, 158]], leaf: [[110, 122, 102], [178, 186, 158]] },
  sizes: { height: { from: 0.95, span: 0.15, phase: 0.6, pow: 1 }, reach: [1.25, 1.4], reachPlus: 0, base: [0, 0] },
};

/** The stems of an olive bush, leafy to the ground (the kit's sapling form, its leaves longer and broader): five or so
 *  make the body of one on the fan over the steps (steps-fan.ts bushParts). The kit's heap form drew six to nine
 *  thousand leaves for a bush of any size, and its clipped form is a ball. */
export const OLIVE_BUSH: TreeSpecies = {
  ...YOUNG_OLIVE,
  name: 'olive-bush',
  leaf: { unit: 'broad', length: [0.11, 0.17], width: [0.03, 0.046] },
  colours: { needle: [[42, 59, 40], [172, 180, 150]], leaf: [[42, 59, 40], [172, 180, 150]] },
  sizes: { height: { from: 0.65, span: 0.2, phase: 0.6, pow: 1 }, reach: [0.6, 0.7], reachPlus: 0.05, base: [0, 0] },
};

/** The island's library: what grows at load in the kit's workers (each placed tree takes the library tree of its
 *  species nearest in height and crown, scaled 0.55 to 1.5). */
export const romeTreeLibrary = (seed = 1313): TreeLibrarySpec => ({
  seed,
  entries: [
    { species: STONE_PINE, count: 6 },
    { species: PLANE, count: 5 },
    { species: HOLM_OAK, count: 6 },
    { species: OLIVE, count: 4 },
    { species: YOUNG_OLIVE, count: 6 },
    { species: BOX_BALL, count: 2 },
    { species: OLIVE_HEAP, count: 3 },
    { species: OLIVE_BUSH, count: 3 },
  ],
});
