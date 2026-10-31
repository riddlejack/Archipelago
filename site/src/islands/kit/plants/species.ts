// Species as data, and Wyoming's three written that way. No three.js here.
//
// A species record (types.ts Species) is everything the kit needs to grow a plant and colour it: its form (a
// shrub of lobes and sprays, a vase of stems, a tuft), the form's numbers, how a library's plants of it are sized,
// and its colours per kind of blade as sRGB from his frames. Wyoming's three below are the sage's constants
// (wyoming/sage grow.ts, specs, palette.ts PALETTE) moved here unchanged: with the sage's seed they grow the same
// library to the bit (checked in node: the kit-core handoff).
//
// The colours are albedos, set by measuring renders against his frames' patches under the island's light (the
// sage's study page); an island with another light measures its own. `sources` says where each came from.
import { BARK, DEADWOOD, KINDS, KIND_NAMES, STEM, type FootTip, type RGB, type Species } from './types';

/** sRGB 0-255 to linear 0-1 */
export const lin = (c: RGB): [number, number, number] => {
  const f = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return [f(c[0]), f(c[1]), f(c[2])];
};

/** Big sagebrush (Artemisia tridentata) of the flat: wyoming-20250811-023 from the saddle, wyoming-20250808-004 at standing height. */
export const SAGEBRUSH: Species = {
  name: 'sagebrush',
  form: 'shrub',
  shrub: {
    lobes: { base: [2.8, 3.4], perWidth: 2.8, jitter: 0.9, least: 3, most: 10 },
    parts: [0.6, 1],
    lobeTop: [0.56, 0.97],
    lift: { cushion: [0.02, 0.08], round: [0.05, 0.2], leggy: [0.24, 0.4] },
    underCut: { cushion: -0.15, round: -0.42, leggy: -0.3 },
    spacing: 0.041,
    spray: 0.095,
    sprayRange: [0.5, 1.5],
    lean: 0.46,
    underShare: 0.2,
    shellMost: 2000,
    bare: [0.16, 0.38],
    deadBare: 0.08,
    leaf: { length: 0.022, lengthTip: 0.005, lengthJitter: [0.6, 1.2], width: [0.2, 0.28], step: 0.0062, count: [7, 24], dryShare: 0.12 },
    body: [
      { frac: 0.2, least: 0.03, most: 0.06, spacing: 0.04, blades: 6, len: 0.02, wide: 0.42 },
      { frac: 0.4, least: 0.06, most: 0.13, spacing: 0.05, blades: 6, len: 0.022, wide: 0.42 },
    ],
    wood: { stems: { cushion: [6, 4], round: [4, 5], leggy: [4, 5] }, wideMore: 2, twig: 0.0013, girth: 0.0095, girthJitter: [0.8, 1.2], girthLeast: 0.005, girthMost: 0.015, kink: 1 },
    stalk: { length: [0.08, 0.26], heads: [40, 70] },
    shear: 0,
  },
  // 44 from knee-high cushions to old chest-high mounds; the small ones more often cushions, the old ones more often leggy
  sizes: {
    width: { law: 'geometric', from: 0.5, ratio: 3.9, jitter: [0.96, 1.04] },
    habit: { tilt: 0.5, cushion: 0.3, round: 0.86 },
    aspect: { cushion: [0.42, 0.56], round: [0.48, 0.7], leggy: [0.62, 0.85] },
    least: 0.28, most: 1.35, tallFrom: 1.3, tallK: 0.85,
    dead: [[0.5, 0, 0.06], [0.86, 0.1, 0.28], [2, 0.38, 0.6]],
    // in a given August about half the bushes flower, some thickly and most thinly
    stalks: { none: 0.12, range: [0.35, 1], pow: 1.2 },
  },
  colours: {
    leaf: [[100, 98, 76], [148, 148, 118]],
    // the crown's body: older leaves, less silver; its dark comes from its depth (materials.ts), not from here
    inner: [[116, 114, 90], [136, 134, 104]],
    stalk: [[150, 142, 112], [196, 188, 150]],
    dry: [[118, 106, 88], [160, 146, 122]],
  },
  wood: { bark: [[78, 70, 64], [150, 138, 124]], dead: [[128, 120, 112], [192, 184, 174]] },
  cut: { width: 0.006, aspect: 4, tipLobes: 3 },
  sources: {
    leafBright: 'wyoming-20250808-004 crop [520,420,180,80] and [700,80,200,80], brightest fifth (159,158,132) / (160,159,133)',
    leafMean: 'wyoming-20250811-023 [880,855,75,45] mean (121,110,87); wyoming-20250808-004 crop [700,80,200,80] mean (130,128,106)',
    leafDark: 'wyoming-20250808-004 crop [520,420,180,80] darkest fifth (62,60,48); wyoming-20250811-023 [450,755,80,50] darkest fifth (52,47,45)',
    stalk: 'wyoming-20250808-004 crop [200,150,120,90] brightest fifth (171,168,137); wyoming-20250811-023 [880,855,75,45] brightest fifth (147,134,105)',
    bark: 'wyoming-20250808-004 crop [740,200,110,110] darkest fifth (29,26,24), mean (79,73,67); wyoming-20250811-023 [585,810,22,30] (80,73,67)',
    deadWood: 'wyoming-20250808-004 crop [740,200,110,110] brightest fifth (153,142,130)',
  },
};

/** Rubber rabbitbrush (Ericameria nauseosa) in flower: wyoming-20250811-011, -025. */
export const RABBITBRUSH: Species = {
  name: 'rabbitbrush',
  form: 'vase',
  vase: {
    stems: { perWidth: 85, least: 30, most: 100, radius: [0.0016, 0.0026] },
    needles: { count: [50, 80], length: [0.03, 0.06], width: [0.0007, 0.0011] },
    cluster: { share: 0.88, radius: [0.035, 0.065] },
  },
  sizes: { width: { law: 'step', from: 0.42, step: 0.13, jitter: [-0.03, 0.03] }, habit: 'round', aspect: [0.85, 1.1], most: 1.05, dead: 0, stalks: 1 },
  colours: {
    needle: [[92, 102, 68], [140, 150, 104]],
    // his rabbitbrush in the cover frame's foreground: mean (176,148,61), brightest fifth (206,177,100), darkest (150,123,37)
    flower: [[168, 116, 12], [214, 160, 22]],
  },
  // its young stems are felted, pale green-grey, not bark
  wood: { bark: [[78, 70, 64], [150, 138, 124]], dead: [[128, 120, 112], [192, 184, 174]], stem: [150, 156, 126] },
  cut: { width: 0.006, aspect: 4, tipLobes: 3 },
  sources: {
    rabbitLeaf: 'wyoming-20250811-023 [390,920,90,35] mean (87,84,53), brightest fifth (109,106,67)',
    rabbitFlower: 'wyoming-20250811-011 [300,1000,800,238] the yellow clusters: mean (186,146,46), brightest fifth (209,163,66), darkest fifth (163,129,23); the cover frame foreground heads mean (176,148,61)',
  },
};

/** Dry bunchgrass between the crowns. */
export const BUNCHGRASS: Species = {
  name: 'bunchgrass',
  form: 'tuft',
  tuft: { blades: { perWidth: 700, least: 100, most: 320, width: [0.0006, 0.0012] }, stalks: { count: [3, 10], length: [1.25, 1.95] } },
  sizes: { width: { law: 'linear', from: 0.16, span: 0.22, jitter: [-0.01, 0.01] }, habit: 'round', aspect: 0.4, base: [0.22, 0.34], dead: 0, stalks: { range: [0.4, 1] } },
  colours: { blade: [[112, 114, 64], [196, 180, 118]], seed: [[178, 158, 110], [204, 184, 136]] },
  wood: { bark: [[78, 70, 64], [150, 138, 124]], dead: [[128, 120, 112], [192, 184, 174]] },
  cut: { width: 0.006, aspect: 4, tipLobes: 3 },
};

/** One kind of plant in a library: its species, how many library plants, their sizes (the species' own if absent),
 *  and the three numbers of each plant's seed (seed * a + i * b + c; the sage's own for Wyoming's three). */
export interface LibraryEntry {
  species: Species;
  count: number;
  sizes?: Species['sizes'];
  seeds?: readonly [number, number, number];
  /** what the seeded layers and placeFromField's kinds take it for: the field's crowns, its second shrub (the
   *  rabbitbrush's patches), its tufts. Absent: a tuft's form is 'tuft', any other 'shrub'. */
  role?: 'shrub' | 'second' | 'tuft';
}

/** A library: its seed and its entries. Plain data (a worker grows it); two equal specs grow the same plants. */
export interface LibrarySpec {
  seed: number;
  entries: readonly LibraryEntry[];
  /** how far a far card's light comes toward the stand's flat surface as it shrinks (far.ts; default 0.75): lone
   *  bushes on open ground want it (lit as balls they were a wall of cobbles), a closed canopy of crowns keeps its
   *  relief, as the near crowns it takes over from have it */
  farFlat?: number;
  /** a factor on a far card's colour, linear (far.ts; default 1): set by measuring the cards against the near level
   *  drawn alone at the same view. A species' own farTone stands before it. */
  farTone?: number;
}

/** Wyoming's flat as the sage has it: 44 sagebrush, 6 rabbitbrush, 8 tufts of bunchgrass. */
export const wyomingLibrary = (seed = 811): LibrarySpec => ({
  seed,
  entries: [
    { species: SAGEBRUSH, count: 44, seeds: [7919, 104729, 13], role: 'shrub' },
    { species: RABBITBRUSH, count: 6, seeds: [6007, 7727, 5], role: 'second' },
    { species: BUNCHGRASS, count: 8, seeds: [4513, 9173, 3], role: 'tuft' },
  ],
});

/**
 * The palette table the materials read (materials.ts): one row per library entry, PAL_W texels of four floats.
 *   2k, 2k+1  kind k's albedo at the blade's foot and tip (linear), w: the kind's readiness to bend in the wind
 *             (foot) and how little of the plant's own tint it takes (tip): the sage's numbers by kind
 *   16..20    the wood: bark dark, bark light, dead dark, dead light, felted stem
 *   21        how a card is cut: a leaf's width (m), its length over width, the tip's lobes
 * A kind the species does not name takes its leaf colour (or its first named), so a stray blade is never black.
 */
export const PAL_W = 2 * KINDS + 6;
export const PAL_WOOD = 2 * KINDS, PAL_CUT = 2 * KINDS + 5;
/** the sage's flex by kind (materials.ts: 1, plus 2.6 for grass blades and seeds, 0.6 for needles and heads) and its plain share */
const FLEX = [1, 1, 1.6, 1.6, 3.6, 3.6, 1, 1];
const PLAIN = [0, 0, 0, 0.7, 0.7, 0.7, 0, 0];
export function paletteData(entries: readonly { species: Species }[]): Float32Array {
  const out = new Float32Array(entries.length * PAL_W * 4);
  entries.forEach(({ species: S }, row) => {
    const first = (S.colours.leaf ?? Object.values(S.colours)[0]) as FootTip | undefined;
    const put = (col: number, c: [number, number, number], w: number) => { const o = (row * PAL_W + col) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = w; };
    for (let k = 0; k < KINDS; k++) {
      const ft = S.colours[KIND_NAMES[k]] ?? first ?? [[128, 128, 128], [128, 128, 128]];
      // (a tuft's DRY slot is its dead straw blades' (TuftSpec.dry): they bend and keep their colour as grass does)
      const kk = S.form === 'tuft' && KIND_NAMES[k] === 'dry' ? KIND_NAMES.indexOf('blade') : k;
      put(2 * k, lin(ft[0]), FLEX[kk]);
      put(2 * k + 1, lin(ft[1]), PLAIN[kk]);
    }
    const W = S.wood;
    put(PAL_WOOD + 0, lin(W.bark[0]), BARK); put(PAL_WOOD + 1, lin(W.bark[1]), BARK);
    put(PAL_WOOD + 2, lin(W.dead[0]), DEADWOOD); put(PAL_WOOD + 3, lin(W.dead[1]), DEADWOOD);
    put(PAL_WOOD + 4, lin(W.stem ?? W.bark[1]), STEM);
    put(PAL_CUT, [S.cut.width, S.cut.aspect, S.cut.tipLobes], 0);
  });
  return out;
}
