// The cape's shrubs as the plant kit grows them (kit/plants types.ts Species): the garriga on the tip of Cap de
// Formentor round the lighthouse, by the kit's existing forms (shrub, vase, tuft). No three.js here.
//
// The spec is docs/photography-run/islands/plants/sand-to-sea-maquis-species.md (builder maquis-species, 9 October
// 2026: his frames 004, 009, 010 and the lighthouse's plant records), with his crops in plants/crops/maquis-*.jpg.
// Shares of the tip's living cover (the table, plus or minus half): lentisk ~30%, carritx ~15%, joint pine 10-15%,
// pine scrub ~10% and pines ~5% (kit trees: cape-trees/species.ts), rosemary 5-10%, Hypericum balearicum ~5% (not
// here yet), the spiny cushions ~5% (many plants, little area), Helichrysum ~3%. No wild olive (no record within
// 3 km of the lighthouse) and no juniper.
//
// THE FOUR GREENS (the spec's "at least four greens"). His frames draw the cape in four: blackish (lentisk, pine
// scrub), yellow-green (pines, sward), straw-green (carritx), silver (Helichrysum, joint pine, the cushions). The
// colours are albedos fitted on the study page (/lab/plants/?look=sand-to-sea, the cape's day: ACES at 0.85, the sun
// at 2.85) so a lone plant's crown, lit from behind the eye, measures as the TARGET below: brightest fifth and mean
// by luminance, sRGB, in 009's grade (the frame the island's maquis was set against: its olive pixels' median
// 51,62,47, lit quarter 95,104,84). A species measured only in another frame is brought into 009's grade by the
// step 009's sward takes from 010's (linear 0.40 green, 0.55 blue), its hue kept. TARGETS says which.
import { SAGEBRUSH, BUNCHGRASS, RABBITBRUSH, type LibrarySpec, type ShrubSpec, type Species } from '../../kit/plants';

const SAGE = SAGEBRUSH.shrub!;
const shrub = (o: Partial<ShrubSpec>): ShrubSpec => ({ ...SAGE, stalk: { length: [0, 0], heads: [0, 0] }, ...o });

/** What each species' lone crown is to measure on the study page (brightest fifth, mean; sRGB), and from where. */
export const TARGETS: Record<string, { bright: readonly [number, number, number]; mean: readonly [number, number, number]; from: string }> = {
  lentisk: { bright: [99, 110, 91], mean: [40, 50, 41], from: '009 dark clump (1480,770,110,80), as measured: blackish olive' },
  rosemary: { bright: [104, 112, 102], mean: [52, 60, 52], from: 'not separable in his frames: the lentisk greyed and a little lighter (the spec: a dark grey-green dome, a grey cast from the leaves\' white undersides)' },
  'joint-pine': { bright: [125, 138, 128], mean: [72, 84, 76], from: 'not separable in his frames: "lighter and bluer than lentisk" (the spec, from the lighthouse records\' blue-grey green)' },
  carritx: { bright: [148, 141, 97], mean: [83, 80, 47], from: '004@1242 (760,1560,150,200) carritx\'s hue (linear r/g 1.08, b/g 0.35; bright 1.10, 0.46) at the lightness of 009\'s sward (73,80,63 / 141,141,119)' },
  'spiny-cushion': { bright: [150, 152, 140], mean: [100, 104, 94], from: 'not separable in his frames: Teucrium\'s grey and Astragalus\' grey-green, between Helichrysum and the joint pine' },
  helichrysum: { bright: [152, 154, 134], mean: [134, 137, 121], from: '010 foliage (2060,1530,73,57) 231,233,203 / 203,208,184 into 009\'s grade (x 0.40 linear, hue kept); heads 010 (2037,1487) 248,240,171 / 210,201,139 so: 164,159,113 / 139,133,90' },
};

/** Pistacia lentiscus (mata), the bulk of the dark clumps: on the scree and the knoll low mats and tables 0.4-1.2 m
 *  tall and 1-5 m long, cut flat by wind and goats, dense, little wood showing except grey browsed stems at the
 *  skirt; leaves evenly pinnate, 2-6 pairs of glossy leaflets 15-40 x 5-15 mm, lying flat in one plane. The kit's
 *  crown is round in plan, so a mat longer than about 3.5 m is two or three records in a line downslope (wiring). */
export const LENTISK: Species = {
  ...SAGEBRUSH,
  name: 'lentisk',
  shrub: shrub({
    // many lobes for a wide mat, merged into one table (parts high), their tops near level (lobeTop)
    // (round five, s2s-plants: on the cape the planed tables read from 30 m as pancakes on bare stems; his 004 shows
    // rounded mounds of a few lobes. Lobes a little apart and their tops uneven, planed less, the leaves to the foot)
    lobes: { base: [3, 4], perWidth: 1.7, jitter: 1, least: 3, most: 9 },
    parts: [0.6, 0.9], lobeTop: [0.62, 1],
    // leaves nearly to the ground; the goats' browse line shows a hand of stems under the leggy ones
    lift: { cushion: [0.02, 0.06], round: [0.04, 0.1], leggy: [0.12, 0.2] },
    underCut: { cushion: -0.65, round: -0.6, leggy: -0.4 },
    // a clipped surface: sprays close and even (sprayRange narrow), leaning little; dense (bare low)
    spacing: 0.04, spray: 0.085, sprayRange: [0.65, 1.3], lean: 0.24, underShare: 0.15, shellMost: 4500,
    bare: [0.03, 0.1], deadBare: 0.3,
    // a leaf card is a pinnate leaf's leaflets: 3 cm, a third as wide, flat (the cut: ovate, no lobes)
    leaf: { length: 0.034, lengthTip: 0.008, lengthJitter: [0.75, 1.25], width: [0.34, 0.46], step: 0.0055, count: [10, 18], dryShare: 0.05 },
    body: [{ frac: 0.15, least: 0.03, most: 0.07, spacing: 0.07, blades: 6, len: 0.032, wide: 0.45 }],
    // several stems a thumb thick from the foot (smooth grey bark), the dead browsed ones grey at the skirt
    wood: { ...SAGE.wood, stems: { cushion: [6, 4], round: [6, 5], leggy: [5, 5] }, wideMore: 3, girth: 0.011, girthMost: 0.028, kink: 1.2 },
    shear: 0.35, plane: 0.25, shell: true,
  }),
  sizes: {
    width: { law: 'geometric', from: 1, ratio: 3.4, jitter: [0.96, 1.04] }, habit: { tilt: 0.3, cushion: 0.3, round: 0.95 },
    aspect: { cushion: [0.26, 0.34], round: [0.34, 0.46], leggy: [0.4, 0.5] }, least: 0.45, most: 1.3,
    dead: [[0.6, 0, 0.06], [0.9, 0.08, 0.2], [2, 0.2, 0.32]], stalks: 0,
  },
  colours: { leaf: [[38, 51, 46], [90, 106, 98]], inner: [[31, 42, 39], [64, 76, 71]], dry: [[96, 88, 72], [128, 118, 100]] },
  wood: { bark: [[58, 56, 52], [106, 100, 94]], dead: [[110, 108, 108], [168, 166, 166]] },
  cut: { width: 0.011, aspect: 2.6, tipLobes: 0 },
  sources: {
    leaf: TARGETS.lentisk.from,
    deadWood: '009 crest: bleached branches standing out of the clumps\' edges, brightest fifth 153,150,150',
    form: 'spec 1 and 004 (crop maquis-004-scree-slope.jpg): flat-topped mats with a sharp edge and a short hard shadow',
  },
};

/** The lentisk grown up into a mound (round five, s2s-plants-2): the same leaves, wood and colours as LENTISK, its
 *  crown one rounded mass with its leaves to the ground, 1.5 to 4.8 m across and about half as tall. The survey
 *  measures the cape's clumps as tall as their radius (median height 1.35 m, a 4 to 6 m clump about 1.9 m), where
 *  the wind-cut tables above stop at 1.3 m: from the seat, with the eye level with the knoll, the tables let the
 *  pale ground show between them and the clumps of his 004 do not. The wiring (maquis-kit.ts) takes a mound where a
 *  crown wants a plant taller than 0.45 of its width, and two or three of them for a large clump. */
export const LENTISK_MOUND: Species = {
  ...LENTISK,
  name: 'lentisk-mound',
  shrub: {
    ...LENTISK.shrub!,
    // a few big lobes grown into one mass (parts high), their tops rounded down from the middle, not planed
    lobes: { base: [3, 4], perWidth: 1.3, jitter: 1, least: 4, most: 10 },
    parts: [0.78, 0.95], lobeTop: [0.66, 0.92],
    // the leaves to the foot all round (no table on stems)
    lift: { cushion: [0.01, 0.04], round: [0.02, 0.06], leggy: [0.05, 0.1] },
    underCut: { cushion: -0.75, round: -0.72, leggy: -0.6 },
    shear: 0.3, plane: 0.1,
  },
  sizes: {
    width: { law: 'geometric', from: 1.5, ratio: 3.2, jitter: [0.96, 1.04] }, habit: { tilt: 0.2, cushion: 0.06, round: 0.96 },
    aspect: { cushion: [0.4, 0.46], round: [0.46, 0.62], leggy: [0.52, 0.62] }, least: 0.6, most: 2.6,
    dead: [[0.7, 0, 0.05], [2, 0.05, 0.14]], stalks: 0,
  },
  sources: { ...LENTISK.sources, form: 'the survey\'s crown heights (cape-trees.json: height about the radius) and 004\'s rounded clumps on the knoll' },
};

/** Salvia rosmarinus (romani): a dense low dome or mat 0.3-1 m on the crest and the scree, prostrate on edges; linear
 *  stiff leaves 15-40 x 1-3 mm crowded up the shoots, dark above and white below; pale blue flowers of 5 mm. */
export const ROSEMARY: Species = {
  ...SAGEBRUSH,
  name: 'rosemary',
  shrub: shrub({
    parts: [0.7, 1], lift: { cushion: [0.02, 0.06], round: [0.05, 0.14], leggy: [0.18, 0.3] },
    spacing: 0.032, spray: 0.09, sprayRange: [0.6, 1.4], lean: 0.3, underShare: 0.25, shellMost: 3500,
    bare: [0.06, 0.16], deadBare: 0.2,
    leaf: { length: 0.022, lengthTip: 0.007, lengthJitter: [0.7, 1.3], width: [0.09, 0.13], step: 0.0024, count: [16, 34], dryShare: 0.08 },
    body: [
      { frac: 0.2, least: 0.03, most: 0.06, spacing: 0.045, blades: 6, len: 0.022, wide: 0.35 },
      { frac: 0.4, least: 0.05, most: 0.1, spacing: 0.055, blades: 6, len: 0.022, wide: 0.35 },
    ],
    // older stems reddish with cracked bark
    wood: { ...SAGE.wood, kink: 1.3 },
    // a few pale blue flowers close along the upper shoots (short stalks, few heads)
    stalk: { length: [0.015, 0.03], heads: [120, 220] },
    shear: 0.35, plane: 0.25, shell: true,
  }),
  sizes: {
    width: { law: 'geometric', from: 0.5, ratio: 3, jitter: [0.96, 1.04] }, habit: { tilt: 0.3, cushion: 0.3, round: 0.88 },
    aspect: { cushion: [0.4, 0.52], round: [0.5, 0.7], leggy: [0.66, 0.85] }, least: 0.25, most: 1,
    dead: [[0.6, 0, 0.06], [0.9, 0.08, 0.22], [2, 0.2, 0.4]], stalks: { none: 0.3, range: [0.15, 0.45] },
  },
  colours: { leaf: [[54, 69, 62], [114, 132, 127]], inner: [[46, 58, 53], [83, 99, 92]], stalk: [[150, 160, 196], [184, 192, 220]], dry: [[104, 96, 82], [136, 126, 110]] },
  wood: { bark: [[64, 56, 50], [104, 92, 84]], dead: [[110, 108, 106], [166, 162, 158]] },
  cut: { width: 0.0024, aspect: 10, tipLobes: 0 },
  sources: { leaf: TARGETS.rosemary.from },
};

/** Ephedra fragilis, joint pine: the most recorded plant round the lighthouse. A broom 0.5-2 m of leafless jointed
 *  green rods 1.5-2.2 mm thick, very finely divided towards its tips, often a mound over a rock edge; yellow male
 *  cones in early April. The kit's vase: its stems are the old rods, its needles the young jointed twigs (rods, not
 *  leaves, so long and as thin as the rods), its clusters a few cones. */
export const JOINT_PINE: Species = {
  ...RABBITBRUSH,
  name: 'joint-pine',
  vase: {
    stems: { perWidth: 160, least: 60, most: 220, radius: [0.0011, 0.0016] },
    needles: { count: [50, 90], length: [0.05, 0.14], width: [0.0008, 0.0011] },
    cluster: { share: 0.12, radius: [0.008, 0.015] },
  },
  sizes: { width: { law: 'step', from: 0.5, step: 0.14, jitter: [-0.03, 0.03] }, habit: 'round', aspect: [0.5, 0.75], most: 1.6, dead: 0, stalks: 1 },
  colours: { needle: [[69, 85, 83], [130, 149, 151]], flower: [[176, 156, 60], [214, 196, 96]] },
  // the rods' green-grey, the old stems' grey (the vase draws every stem as STEM)
  wood: { bark: [[96, 98, 90], [150, 152, 140]], dead: [[120, 118, 112], [176, 172, 164]], stem: [96, 112, 98] },
  cut: { width: 0.006, aspect: 4, tipLobes: 0 },
  sources: { needle: TARGETS['joint-pine'].from, cones: 'spec 4: yellow male cones in early April' },
};

/** Ampelodesmos mauritanicus, carritx: the big grass of the cape's ledges, banks and road cuts. A fountain tussock
 *  about 1 m tall and across of stiff blades 300-1000 x 4-7 mm rising from the base and arching out, last years'
 *  dead straw blades in its skirt. No flowering culms on 5 April (they come from late April). */
export const CARRITX: Species = {
  ...BUNCHGRASS,
  name: 'carritx',
  tuft: { blades: { perWidth: 650, least: 400, most: 800, width: [0.002, 0.0034] }, stalks: { count: [0, 0], length: [1.3, 1.8] }, dry: true, far: true },
  sizes: { width: { law: 'linear', from: 0.7, span: 0.6, jitter: [-0.03, 0.03] }, habit: 'round', aspect: 0.7, base: [0.2, 0.34], dead: [[0.4, 0.12, 0.25], [1, 0.25, 0.42]], stalks: 0 },
  colours: { blade: [[58, 63, 33], [145, 150, 92]], dry: [[117, 115, 80], [178, 177, 134]], stalk: [[150, 136, 100], [196, 180, 140]], seed: [[150, 136, 100], [190, 174, 134]] },
  sources: { blade: TARGETS.carritx.from, dry: '004@1242 the skirt\'s dead blades: straw' },
};

/** (?flora=1, round two) the tussock's finer blades (lab: ?tussockFine=0 for round one's 1,200 at 1.1-1.8 mm) */
const TUSSOCK_FINE = typeof location === 'undefined' || new URLSearchParams(location.search).get('tussockFine') !== '0';
/** (?flora=1, round three) round two's tussock as it was (lab: ?tussockR2=1; maquis-kit.ts R2) */
const TUSSOCK_R2 = typeof location !== 'undefined' && new URLSearchParams(location.search).get('tussockR2') === '1';
/** (?flora=1, round three, lab) the tussock's blades by hand: ?tussockBlades=perWidth,least,most,narrowest mm,widest mm */
const TUSSOCK_BLADES = (() => {
  const v = (typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('tussockBlades') ?? '').split(',').map(Number);
  return v.length === 5 && v.every(Number.isFinite) ? { perWidth: v[0], least: v[1], most: v[2], width: [v[3] / 1000, v[4] / 1000] as [number, number] } : null;
})();
/** (?flora=1, the Mallorca ground lane, November 19: maquis-kit.ts FLORA) Carritx as his phone footage shows it where
 *  the tussocks are the ground's own plant, on the knoll and summit by his tripod (357F, 1658, 4CA, A6F1): a dense
 *  fountain, near solid at 3 m, of fine arching blades in a grey-green (his lit blades 104,115,91) with straw-gold outer
 *  leaves and tips (186,168,113), a tenth to a quarter of them dead (round two). Twice CARRITX's blades at half their width, so a
 *  tussock is a mass of fine blades close by and, thinned in the middle distance, keeps strands rather than straps
 *  (the kit widens a thinned blade by its count's square root to the 1.8: at CARRITX's 4-7 mm a tussock 30 m from the
 *  orbit drew as a green agave). Blade albedos before the island's grade (maquis-kit.ts GRADE, which cuts blue a fifth). */
export const CARRITX_TUSSOCK: Species = {
  ...CARRITX,
  name: 'carritx-tussock',
  // (round two: twice the blades at 0.6 of the width. The kit keeps a tussock's blade cover as it thins it, each kept
  // blade widened by the share dropped, so at 20 to 60 m a 1,200-blade tussock stood as a star of a dozen wide straps;
  // with its own budget not binding there (mountKitMaquis), more and finer blades keep it a soft fountain.)
  // (round three: 1,600 a metre (1,100-2,000 a plant) at 0.9-1.4 mm, two thirds of round two's blades at a third more
  // width: a tussock within 12 m keeps every blade it has, and at 3 m round two's 2,400 sub-millimetre blades were
  // what the frame paid for; past 12 m the tussocks' DETAIL of 1 keeps as many as round two kept (maquis-kit.ts))
  tuft: { ...CARRITX.tuft!, blades: TUSSOCK_BLADES ?? (!TUSSOCK_FINE ? { perWidth: 1200, least: 800, most: 1500, width: [0.0011, 0.0018] }
    : TUSSOCK_R2 ? { perWidth: 2400, least: 1600, most: 3000, width: [0.00066, 0.0011] } : { perWidth: 1600, least: 1100, most: 2000, width: [0.0009, 0.0014] }) },
  // (round two: green fountains with straw only at the tips and in the dead outer leaves at the base, as his 357F t2.5;
  // round one's a quarter to a half dead, in a pale straw, read as a field of dry straw from the resting view)
  sizes: { ...CARRITX.sizes, dead: [[0.5, 0.08, 0.16], [1, 0.16, 0.26]] },
  colours: { ...CARRITX.colours, blade: [[56, 68, 52], [140, 152, 118]], dry: [[120, 108, 72], [186, 168, 113]] },
  sources: { blade: 'his 357F and 1658 tussocks: lit blades #68735b, straw tips #baa871 (REFERENCE-A, PLANTS.md section 2), before the cape grade', dry: 'the same frames\' straw-gold outer leaves' },
};

/** The spiny cushions of the crevices and the crest edge: Launaea cervicornis (socarrell), Astragalus balearicus
 *  (eixorba-rates negre), Teucrium (eixorba-rates blanc). One species for the three: a tight hemispherical cushion
 *  0.05-0.3 m tall and 0.2-0.8 m across of zigzag spiny twigs, small grey to grey-green leaves pressed among them. */
export const SPINY_CUSHION: Species = {
  ...SAGEBRUSH,
  name: 'spiny-cushion',
  shrub: shrub({
    lobes: { base: [3, 3.5], perWidth: 2, jitter: 0.6, least: 3, most: 6 },
    parts: [0.9, 1], lobeTop: [0.8, 1], lift: { cushion: [0.01, 0.04], round: [0.02, 0.06], leggy: [0.04, 0.08] },
    underCut: { cushion: -0.3, round: -0.3, leggy: -0.3 },
    spacing: 0.022, spray: 0.045, sprayRange: [0.7, 1.2], lean: 0.3, underShare: 0.3, shellMost: 3000,
    bare: [0.02, 0.08], deadBare: 0.1,
    leaf: { length: 0.008, lengthTip: 0.002, lengthJitter: [0.7, 1.3], width: [0.3, 0.45], step: 0.003, count: [8, 16], dryShare: 0.06 },
    // (no dark body: a thinned crown's body cards turned the heath's cushion a dark speckled stone at 30 m)
    body: [],
    // the spines: wiry twigs, knocked well out of line
    wood: { ...SAGE.wood, stems: { cushion: [6, 4], round: [6, 4], leggy: [6, 4] }, twig: 0.0011, girth: 0.008, kink: 1.6 },
    shear: 0.15, plane: 0.3, shell: true,
  }),
  sizes: { width: { law: 'geometric', from: 0.2, ratio: 4, jitter: [0.96, 1.04] }, habit: 'cushion', aspect: [0.3, 0.42], least: 0.05, most: 0.3, dead: [[0.7, 0, 0.08], [2, 0.08, 0.2]], stalks: 0 },
  colours: { leaf: [[87, 102, 97], [131, 148, 147]], inner: [[77, 91, 87], [117, 133, 130]], dry: [[120, 112, 98], [150, 142, 126]] },
  wood: { bark: [[100, 98, 90], [156, 152, 140]], dead: [[116, 114, 110], [170, 166, 160]] },
  cut: { width: 0.004, aspect: 3, tipLobes: 0 },
  sources: { leaf: TARGETS['spiny-cushion'].from },
};

/** Helichrysum (the H. pendulum group; macanella, sempreviva): a loose silver-white mound 0.2-0.6 m on the crest and
 *  the cliff edge, linear rolled white-felted leaves 10-40 mm; in full gold flower in his 010 on 6 April, flat-topped
 *  clusters 2-5 cm of globose heads on stalks over the silver. The brightest plant on the cape. The heads are the
 *  kit's flowering stalks (their heads gold). */
export const HELICHRYSUM: Species = {
  ...SAGEBRUSH,
  name: 'helichrysum',
  shrub: shrub({
    parts: [0.6, 0.9], lift: { cushion: [0.02, 0.06], round: [0.05, 0.12], leggy: [0.15, 0.25] },
    spacing: 0.03, spray: 0.09, sprayRange: [0.6, 1.5], lean: 0.4, underShare: 0.2, shellMost: 3000,
    bare: [0.08, 0.2], deadBare: 0.15,
    leaf: { length: 0.022, lengthTip: 0.008, lengthJitter: [0.7, 1.3], width: [0.07, 0.11], step: 0.003, count: [10, 22], dryShare: 0.06 },
    body: [],
    wood: { ...SAGE.wood, kink: 1.2 },
    stalk: { length: [0.04, 0.09], heads: [140, 240] },
    shear: 0.2, plane: 0.2, shell: true,
  }),
  sizes: {
    width: { law: 'geometric', from: 0.3, ratio: 2.7, jitter: [0.96, 1.04] }, habit: { tilt: 0.3, cushion: 0.25, round: 0.92 },
    aspect: { cushion: [0.42, 0.55], round: [0.52, 0.72], leggy: [0.66, 0.85] }, least: 0.18, most: 0.6,
    dead: [[0.7, 0, 0.08], [2, 0.1, 0.25]], stalks: { range: [0.18, 0.42] }, // (round five: fewer heads, s2s-plants-2)
  },
  colours: { leaf: [[125, 142, 139], [158, 177, 176]], inner: [[110, 127, 123], [140, 158, 157]], stalk: [[176, 160, 90], [222, 206, 120]], dry: [[130, 124, 110], [160, 154, 138]] },
  wood: { bark: [[110, 106, 96], [160, 156, 144]], dead: [[120, 118, 112], [176, 172, 164]] },
  cut: { width: 0.002, aspect: 10, tipLobes: 0 },
  sources: { leaf: TARGETS.helichrysum.from },
};

/** The six as a library, the counts the study page grows (a wide mat needs more plants to choose among). */
export const MAQUIS_LIBRARY: LibrarySpec = {
  seed: 2025,
  entries: [
    { species: LENTISK, count: 12 },
    { species: ROSEMARY, count: 8 },
    { species: JOINT_PINE, count: 8, role: 'second' },
    { species: CARRITX, count: 8, role: 'tuft' },
    { species: SPINY_CUSHION, count: 6 },
    { species: HELICHRYSUM, count: 6 },
  ],
};

/**
 * The cape's share by plants (the study page's ?mix=cape; what a placement draws a record's species from): the
 * table's cover shares, each over its species' mean crown area (lentisk 3.4 m2, carritx 0.81, joint pine 0.85,
 * rosemary 0.71, a cushion 0.17, Helichrysum 0.22), so lentisk is a tenth of the plants and a third of the cover.
 * Cover: lentisk 30, carritx 15, joint pine 12.5, rosemary 7.5, cushions 5, Helichrysum 3 (the pines and Hypericum
 * are not here).
 */
export const CAPE_SHARE: Record<string, number> = { lentisk: 0.093, carritx: 0.194, 'joint-pine': 0.154, rosemary: 0.11, 'spiny-cushion': 0.308, helichrysum: 0.141 };
