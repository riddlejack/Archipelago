// The clifftop heath's species as the plant kit grows them (kit/plants types.ts Species), the library they make,
// and which species a plant of field.ts is. No three.js here.
//
// The spec is docs/photography-run/islands/plants/australia-heath-species.md (builder heath-species, 9 October 2026:
// his frames and Ashton, Williams & McDonald 2002 for this clifftop). Shares of the clifftop's ground: Poa 25%,
// coast beard-heath 22%, coast daisy-bush 10%, manuka 8% (inland of about 30 m), dead standing shrubs 8% (a fifth to
// a quarter of the crowns in his close frames), sedges 6%, coast everlasting 5% (in cream flower in March), cushion
// bush 4%. No Rhagodia or Alyxia (on neither the bioregion's lists nor his frames): field.ts's shrub kinds are
// re-dealt here among the file's shrubs (speciesAt), its cushions stay cushion bush, its tussocks Poa.
//
// The colours are albedos: the frames' crops (sources) are what the island's light (Khronos neutral, exposure 1.5)
// is to make of them; they are set by rendering and measuring (the heath-kit handoff says which are measured).
import { SAGEBRUSH, BUNCHGRASS, type LibrarySpec, type ShrubSpec, type Species } from '../../kit/plants';
import { KIND, fbm, hash2, ramp } from './field';

const SAGE = SAGEBRUSH.shrub!;
const shrub = (o: Partial<ShrubSpec>): ShrubSpec => ({ ...SAGE, stalk: { length: [0, 0], heads: [0, 0] }, ...o });

/** Leucopogon parviflorus, coast beard-heath: the commonest shrub and the yellow-green of every heath frame. Dense,
 *  flat-topped by the wind, tufts of erect leafy shoots (5-15 cm) on bare dark stems, hollow inside; leaves narrowly
 *  elliptic 15-35 x 3-7 mm, crowded, erect, rigid. 0.4-0.5 m in the open, 1-1.5 m in the drifts, 2-3 m in a lee. */
export const BEARD_HEATH: Species = {
  ...SAGEBRUSH,
  name: 'beard-heath',
  shrub: shrub({
    lobes: { base: [3, 4], perWidth: 2.4, jitter: 0.9, least: 3, most: 10 },
    parts: [0.55, 0.95], lobeTop: [0.55, 1],
    lift: { cushion: [0.05, 0.12], round: [0.18, 0.32], leggy: [0.35, 0.5] },
    underCut: { cushion: -0.2, round: -0.25, leggy: -0.15 },
    spacing: 0.05, spray: 0.1, sprayRange: [0.5, 1.5], lean: 0.22, underShare: 0.1, shellMost: 3500,
    bare: [0.16, 0.34], deadBare: 0.2,
    leaf: { length: 0.026, lengthTip: 0.008, lengthJitter: [0.7, 1.25], width: [0.17, 0.25], step: 0.0045, count: [8, 20], dryShare: 0.08 },
    body: [{ frac: 0.15, least: 0.03, most: 0.06, spacing: 0.06, blades: 5, len: 0.024, wide: 0.32 }],
    wood: { ...SAGE.wood, stems: { cushion: [5, 4], round: [5, 5], leggy: [5, 5] }, girth: 0.011, kink: 1.1 },
    shear: 0.7, plane: 0.45, shell: 0.5,
  }),
  sizes: {
    width: { law: 'geometric', from: 0.8, ratio: 3.6, jitter: [0.96, 1.04] }, habit: { tilt: 0.5, cushion: 0.18, round: 0.82 },
    aspect: { cushion: [0.28, 0.36], round: [0.34, 0.5], leggy: [0.5, 0.75] }, least: 0.3, most: 2.4,
    dead: [[0.6, 0, 0.06], [0.9, 0.1, 0.25], [2, 0.25, 0.45]], stalks: 0,
  },
  // (heath-look-3: the lit leaf yellower and a little lighter, so the drifts read yellow-green at 30 to 300 m as his 003's
  // do, where with the body back in (shell 0.5) they read mid green; was [[95,115,75],[173,204,139]])
  colours: { leaf: [[100, 122, 70], [186, 214, 130]], inner: [[77, 92, 67], [115, 137, 96]], dry: [[110, 100, 80], [140, 128, 104]] },
  wood: { bark: [[40, 34, 30], [96, 86, 76]], dead: [[104, 98, 95], [153, 145, 139]] },
  cut: { width: 0.005, aspect: 5, tipLobes: 0 },
  sources: {
    leaf: '010 [1700,820,220,100] (119,128,51) / (61,65,25) / (18,18,7); 003 lit tops [1990,232,100,40] (188,188,120) / (141,143,91)',
    form: 'species file 2; 010 at 3x (candles on dark stems), 015 (gnarled, sheared flat)',
  },
};

/** Olearia axillaris, coast daisy-bush: the blue-grey feathery shrub, the heath's second tone. A rounded soft-edged
 *  mound of upright plumes; leaves linear 6-25 x 1-3 mm, white-cottony below, steep up the shoot. 0.5-1.5 m. */
export const DAISY_BUSH: Species = {
  ...SAGEBRUSH,
  name: 'daisy-bush',
  shrub: shrub({
    parts: [0.7, 1], lift: { cushion: [0.02, 0.08], round: [0.05, 0.15], leggy: [0.2, 0.32] },
    spacing: 0.045, spray: 0.12, sprayRange: [0.6, 1.6], lean: 0.2, underShare: 0.25, shellMost: 3500,
    bare: [0.12, 0.3], deadBare: 0.1,
    leaf: { length: 0.017, lengthTip: 0.005, lengthJitter: [0.6, 1.3], width: [0.1, 0.16], step: 0.003, count: [10, 26], dryShare: 0.1 },
    body: [{ frac: 0.18, least: 0.03, most: 0.07, spacing: 0.055, blades: 5, len: 0.02, wide: 0.3 }],
    shear: 0.5, plane: 0.25, shell: 0.5,
  }),
  sizes: {
    width: { law: 'geometric', from: 0.8, ratio: 3, jitter: [0.96, 1.04] }, habit: { tilt: 0.4, cushion: 0.2, round: 0.9 },
    aspect: { cushion: [0.34, 0.42], round: [0.4, 0.58], leggy: [0.55, 0.75] }, least: 0.3, most: 1.6,
    dead: [[0.6, 0, 0.08], [2, 0.15, 0.35]], stalks: 0,
  },
  colours: { leaf: [[132, 168, 141], [210, 231, 222]], inner: [[110, 138, 113], [154, 189, 159]], dry: [[120, 112, 98], [150, 140, 124]] },
  wood: { bark: [[84, 78, 70], [150, 144, 136]], dead: [[104, 98, 95], [153, 145, 139]] },
  cut: { width: 0.0022, aspect: 7, tipLobes: 0 },
  sources: { leaf: '010 [2000,765,150,80] (124,138,115) / (86,99,78) / (39,50,33); 010 [2020,770,120,50] lit plume (127,141,118); 015 [1850,760,300,150] (175,179,147) / (124,131,103)' },
};

/** Leptospermum scoparium, manuka: inland of about 30 m, dense and twiggy, dark fine texture; leaves narrowly
 *  elliptic 7-22 x 2-7 mm, sharp-tipped. 0.5-2 m. (Not separable in his frames: 010's dark slope patches.) */
export const MANUKA: Species = {
  ...SAGEBRUSH,
  name: 'manuka',
  shrub: shrub({
    parts: [0.7, 1], spacing: 0.04, spray: 0.08, sprayRange: [0.5, 1.5], lean: 0.4, underShare: 0.3, shellMost: 3500,
    leaf: { length: 0.012, lengthTip: 0.003, lengthJitter: [0.7, 1.3], width: [0.22, 0.32], step: 0.0028, count: [8, 20], dryShare: 0.12 },
    wood: { ...SAGE.wood, kink: 1.3 },
    shear: 0.6, plane: 0.3, shell: 0.5,
  }),
  sizes: {
    width: { law: 'geometric', from: 0.8, ratio: 3, jitter: [0.96, 1.04] }, habit: { tilt: 0.4, cushion: 0.15, round: 0.85 },
    aspect: { cushion: [0.38, 0.5], round: [0.5, 0.8], leggy: [0.7, 0.95] }, least: 0.3, most: 2,
    dead: [[0.5, 0, 0.05], [2, 0.1, 0.3]], stalks: 0,
  },
  colours: { leaf: [[99, 122, 101], [164, 184, 157]], inner: [[82, 101, 87], [121, 140, 120]], dry: [[110, 100, 84], [136, 124, 104]] },
  wood: { bark: [[70, 58, 50], [120, 104, 92]], dead: [[104, 98, 95], [153, 145, 139]] },
  cut: { width: 0.003, aspect: 4, tipLobes: 0 },
  sources: { leaf: '010 slope dark patch [170,400,100,40] (80,87,57) / (49,58,35) / (20,29,14), a candidate only' },
};

/** Dead standing shrubs: the living shrub's size and outline, no leaves; stems 5-15 mm forking every 10-20 cm,
 *  bark part purple-brown, part silver. The kit grows a crown's wood from its sprays, so the sprays stay and carry a
 *  few twig ends in the dead wood's colours rather than leaves. */
export const DEAD_SHRUB: Species = {
  ...SAGEBRUSH,
  name: 'dead',
  shrub: shrub({
    parts: [0.7, 1], lift: { cushion: [0.05, 0.12], round: [0.12, 0.25], leggy: [0.3, 0.45] },
    spacing: 0.07, spray: 0.08, sprayRange: [0.5, 1.4], lean: 0.3, underShare: 0, shellMost: 1500,
    bare: [0.2, 0.4], deadBare: 0,
    leaf: { length: 0.012, lengthTip: 0.004, lengthJitter: [0.6, 1.2], width: [0.12, 0.18], step: 0.012, count: [1, 3], dryShare: 1 },
    body: [],
    wood: { ...SAGE.wood, stems: { cushion: [5, 3], round: [4, 4], leggy: [4, 4] }, girth: 0.012, girthMost: 0.02, kink: 1.4 },
    shear: 0.55, plane: 0.2,
  }),
  sizes: {
    width: { law: 'geometric', from: 0.8, ratio: 3.2, jitter: [0.96, 1.04] }, habit: { tilt: 0.3, cushion: 0.15, round: 0.8 },
    aspect: { cushion: [0.38, 0.5], round: [0.45, 0.7], leggy: [0.6, 0.85] }, least: 0.3, most: 2,
    dead: [[2, 0.9, 1]], stalks: 0,
  },
  colours: { leaf: [[70, 67, 60], [118, 118, 110]], dry: [[113, 113, 118], [166, 166, 170]] },
  wood: { bark: [[70, 67, 60], [118, 118, 110]], dead: [[104, 104, 106], [166, 166, 170]] },
  cut: { width: 0.002, aspect: 6, tipLobes: 0 },
  sources: { wood: '010 [1000,750,300,150] purple-brown (109,102,89) / (64,57,47) / (33,26,17); 020 [1700,270,180,140] silver-grey (153,145,139) / (104,98,95) / (60,57,54)' },
};

/** Ozothamnus turbinatus, coast everlasting: a dense dome, in cream flower in March, a cluster on almost every shoot
 *  tip 5-10 cm apart; leaves linear 12-25 x 1-2 mm, cottony below. 0.6-1.5 m. The clusters are the kit's flowering
 *  stalks made short (their heads are the cream). */
export const EVERLASTING: Species = {
  ...SAGEBRUSH,
  name: 'everlasting',
  shrub: shrub({
    parts: [0.8, 1], lift: { cushion: [0.02, 0.08], round: [0.05, 0.15], leggy: [0.2, 0.3] },
    spacing: 0.05, spray: 0.1, sprayRange: [0.6, 1.4], lean: 0.35, underShare: 0.2, shellMost: 3500,
    leaf: { length: 0.018, lengthTip: 0.005, lengthJitter: [0.7, 1.2], width: [0.08, 0.12], step: 0.003, count: [10, 24], dryShare: 0.1 },
    stalk: { length: [0.02, 0.03], heads: [500, 800] },
    shear: 0.45, plane: 0.3, shell: true,
  }),
  sizes: {
    width: { law: 'geometric', from: 0.8, ratio: 2.8, jitter: [0.96, 1.04] }, habit: { tilt: 0.3, cushion: 0.2, round: 0.92 },
    aspect: { cushion: [0.36, 0.44], round: [0.42, 0.6], leggy: [0.55, 0.72] }, least: 0.3, most: 1.5,
    dead: [[0.7, 0, 0.06], [2, 0.1, 0.25]], stalks: { range: [0.75, 1] },
  },
  colours: { leaf: [[146, 166, 128], [204, 218, 182]], inner: [[118, 136, 104], [164, 180, 146]], stalk: [[228, 214, 168], [240, 232, 196]], dry: [[120, 110, 90], [150, 138, 112]] },
  wood: { bark: [[80, 74, 66], [140, 132, 120]], dead: [[104, 98, 95], [153, 145, 139]] },
  cut: { width: 0.0018, aspect: 9, tipLobes: 0 },
  sources: { flowers: '019 [1900,1300,200,120] heads (221,201,148) / (135,124,74) / (58,57,20)', crown: '019 [1700,1250,450,200] (205,203,172) / (130,128,86) / (58,57,22)' },
};

/** Leucophyta brownii, cushion bush: a tight cushion 0.3-0.4 m tall and 0.8-1 m across of wiry, intricately branched
 *  white-felted stems, the leaves scales pressed to them. Grey-green, not silver, in 024 and 025. */
export const CUSHION_BUSH: Species = {
  ...SAGEBRUSH,
  name: 'cushion',
  shrub: shrub({
    lobes: { base: [3, 3.5], perWidth: 2, jitter: 0.6, least: 3, most: 6 },
    parts: [0.9, 1], lobeTop: [0.8, 1], lift: { cushion: [0.01, 0.04], round: [0.02, 0.06], leggy: [0.05, 0.1] },
    underCut: { cushion: -0.3, round: -0.3, leggy: -0.3 },
    spacing: 0.03, spray: 0.06, sprayRange: [0.6, 1.4], lean: 0.5, underShare: 0.3, shellMost: 3000,
    bare: [0.02, 0.08], deadBare: 0,
    // (the leaves are the wire's stand-ins (heath-look-3): its white is its felted wood, and the wood goes once a
    // wire is thinner than 0.42 px, from about 10 m; 6 mm scales, too sparse to hide the crown's own ground shade,
    // left a black speckled blob from 15 m. Felted shoot tips 2 to 2.5 cm long, narrow, as many as the shoot holds,
    // so a thinned crown is pale shoots over the shade.)
    leaf: { length: 0.024, lengthTip: 0.006, lengthJitter: [0.75, 1.2], width: [0.08, 0.12], step: 0.003, count: [10, 24], dryShare: 0.05 },
    // (no dark body: the cushion is white wire through and through, and a thinned crown's body cards, as many as its
    // outer ones, turned it a dark speckled stone at 30 m)
    body: [],
    wood: { ...SAGE.wood, stems: { cushion: [6, 4], round: [6, 4], leggy: [6, 4] }, girth: 0.008, kink: 1.4 },
    shear: 0.2, plane: 0.3, shell: true,
  }),
  sizes: { width: { law: 'geometric', from: 0.45, ratio: 2.4, jitter: [0.96, 1.04] }, habit: 'cushion', aspect: [0.36, 0.46], least: 0.18, most: 0.45, dead: 0.03, stalks: 0 },
  colours: { leaf: [[200, 226, 222], [212, 231, 231]], inner: [[190, 218, 210], [210, 231, 228]], dry: [[120, 112, 96], [150, 142, 124]] },
  wood: { bark: [[120, 118, 108], [180, 178, 166]], dead: [[110, 106, 100], [160, 156, 150]] },
  cut: { width: 0.0012, aspect: 5, tipLobes: 0 },
  sources: { leaf: 'phone frames only: 025 [105,1245,45,90] at 1440 (182,169,130) / (107,97,71); 024 [965,1050,120,70] (153,148,126) / (82,79,65)' },
};

/** Poa poiformis, coast tussock-grass: a stiff fountain, the blades erect then arching out; olive-straw in March,
 *  a third to half of the blades dead straw (TuftSpec.dry: each tuft's `dead` is its share of dead blades, drawn as
 *  grass in the `dry` colours), the spent panicles straw. Colours run with height in the tuft: the foot dark olive,
 *  the tips straw (materials.ts). 0.4-0.6 m at the brink, to 1-1.2 m inland. */
export const POA: Species = {
  ...BUNCHGRASS,
  name: 'poa',
  tuft: { blades: { perWidth: 900, least: 260, most: 720, width: [0.0005, 0.0009] }, stalks: { count: [1, 4], length: [1.05, 1.3] }, dry: true, far: true },
  sizes: { width: { law: 'linear', from: 0.5, span: 0.65, jitter: [-0.02, 0.02] }, habit: 'round', aspect: 0.6, base: [0.14, 0.3], dead: [[0.35, 0.25, 0.4], [0.8, 0.4, 0.6], [1, 0.6, 0.85]], stalks: { range: [0.3, 1] } },
  colours: { blade: [[50, 56, 38], [132, 134, 98]], dry: [[120, 114, 94], [200, 192, 168]], stalk: [[140, 126, 96], [190, 174, 136]], seed: [[136, 122, 100], [176, 160, 132]] },
  // (its far cards paler than the shrubs': straw fountains, where at the shrubs' tone they were small dark stars)
  farTone: 1.6,
  sources: { blade: '005 [600,780,500,140] (98,96,67) / (67,68,41) / (35,37,16); 010 [0,445,85,50] straw (114,111,87) / (86,82,62) / (54,52,35)', dry: '020 [1560,420,100,100] dry, lit (183,169,156) / (136,126,114) / (79,72,64)' },
};

/** The back-beach's tussock (?apron=1, field.ts growApron): Poa as on the clifftop, its blades the warm straw-olive of
 *  his cover's lower right in the sun, (155, 139, 71) over the grass's own pixels, p20 (135, 121, 54), p80 (179, 158,
 *  89) (cover u 1900-2300, v 1975-2133; the clifftop's Poa came out (105, 100, 74) there, too dark and too blue). Grown
 *  only with the switch, so the clifftop's library is the same without it. */
export const BEACH_POA: Species = {
  ...POA,
  name: 'beach-poa',
  // (round two: few seed stalks, held lower; at his spot the clifftop Poa's one to four stalks a tussock stood over
  // the sward's top edge as dark spikes on the sand, where his edge is soft)
  tuft: { ...POA.tuft!, stalks: { count: [0, 1], length: [0.85, 1.0] } },
  // (round two: the blades' range narrowed and its top taken down, so a tussock's tips are not bright yellow over
  // its floor: his sward from his spot is one soft cover, its lit pixels (174, 148, 80), p20 (157, 132, 64), p80
  // (191, 165, 96), SHAPE-FULLRES.md section 6)
  // (the proxy fixes, November 20: from Enter's flight and the start, where its plants are drawn, the sward read as
  // a mustard rug; the blades a little greener and paler, toward his full-size DSC_9082's lit tussock (190, 181, 128),
  // his cover's edit staying the floor's (def.ts THE GREEN AS GROWTH). Was blade (176, 150, 74) to (202, 176, 98), dry
  // (170, 150, 98) to (200, 180, 128).)
  colours: { blade: [[164, 152, 76], [198, 184, 106]], dry: [[166, 154, 104], [198, 186, 134]], stalk: [[150, 134, 96], [190, 172, 128]], seed: [[146, 130, 100], [180, 164, 126]] },
  sources: { blade: 'cover 003 lower right in the sun, u 1900-2300 v 1975-2133, grass pixels (B < 0.66 R, G > 0.85 R): mean (155,139,71), p20 (135,121,54), p80 (179,158,89)' },
};

/**
 * THE BACK-BEACH SCRUB IN THE CLIFF'S SHADOW (?apron=1, field.ts growApron). The kit's leaves are lit by the sun and
 * their own crowns, not by the island's shadow map (metres to a texel), so a plant standing in the cliff's shadow on
 * the beach came out as bright as one in the sun, a lit tuft on shaded sand. growApron tests each plant's top against
 * the sun over the ground and gives a shaded one these: the same plant with its albedo taken down to what the sky
 * alone gives it, by SHADE_K per channel. Measured at his spot: his shaded scrub is 0.36, 0.45, 0.41 of his shaded
 * sand (cover 003, u 2500-2800 v 1975-2026 against u 2400-2700 v 1800-1880); the kit's sunlit plants there came out
 * 1.01, 0.84, 0.49 of the island's shaded sand, so the albedo is taken to about a third, less in blue.
 */
export const SHADE_K: [number, number, number] = [0.32, 0.35, 0.45];
/** the shrubs' (their leaves already blue-grey: at the grass's factor the shaded scrub came out 0.22, 0.40, 0.41 of the
 *  shaded sand, too blue) */
export const SHADE_K_SHRUB: [number, number, number] = [0.46, 0.4, 0.44];
export function shaded(sp: Species): Species {
  const K = sp.form === 'tuft' ? SHADE_K : SHADE_K_SHRUB;
  const dim = (c: readonly number[]): [number, number, number] => [Math.round(c[0] * K[0]), Math.round(c[1] * K[1]), Math.round(c[2] * K[2])];
  const dimPair = (p: readonly (readonly number[])[]) => [dim(p[0]), dim(p[1])] as [[number, number, number], [number, number, number]];
  const colours: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(sp.colours)) if (v) colours[k] = dimPair(v as unknown as number[][]);
  const wood = !sp.wood ? sp.wood : { ...sp.wood, bark: dimPair(sp.wood.bark as unknown as number[][]), dead: dimPair(sp.wood.dead as unknown as number[][]), ...(sp.wood.stem ? { stem: dim(sp.wood.stem) } : {}) };
  return { ...sp, name: sp.name + '-shade', colours: colours as Species['colours'], wood: wood as Species['wood'] };
}

export const HEATH_LIBRARY: LibrarySpec = {
  seed: 1703,
  // (the drifts are a closed canopy: a card keeps its crown's lit top and shaded flank, the lumps of his 018, where
  // the sage's 0.75 made them flat pale decals at 100 to 300 m)
  farFlat: 0.15,
  // (measured, the cards against the near level drawn alone (far off) at 300 m from three bearings, crown pixels:
  // the cards came out 1.7 to 2.2 times as bright in linear light at every fifth, so pale; at 0.5 the mean, the
  // brightest and darkest fifths agree within 3 of 255 at 30 degrees from the south; with shell 0.5 (more body in the
  // pictures) 0.58 brings the means within 4 of 255 from the south and the west. The cause is not found.)
  farTone: 0.58,
  entries: [
    { species: BEARD_HEATH, count: 10 },
    { species: DAISY_BUSH, count: 7 },
    { species: MANUKA, count: 7 },
    { species: DEAD_SHRUB, count: 7 },
    { species: EVERLASTING, count: 6 },
    { species: CUSHION_BUSH, count: 5 },
    { species: POA, count: 8, role: 'tuft' },
  ],
};

/** How tall a species stands against the others where they grow together (the file: beard-heath the tallest). */
export const TALL: Record<string, number> = { 'beard-heath': 1.1, 'daisy-bush': 0.9, manuka: 1, dead: 1, everlasting: 0.85, cushion: 1 };

/**
 * The species of a shrub of field.ts at (x, z), d metres from the brink: field.ts's kinds re-dealt among the file's
 * shrubs. Shares of the shrubs inland: beard-heath 40%, daisy-bush 19%, dead 19%, manuka 14% (none within 25 m of
 * the brink), everlasting 9%; on the lip daisy-bush and beard-heath share it and the dead are fewer. Each species
 * comes in patches (the file's mosaic of two greens, and his 003's yellow-green drifts with grey-green and grey dead
 * among them): the ground is dealt in patches about PATCH metres across, one species to a patch, their outlines
 * warped by a noise; a third of the plants are dealt one by one, so a patch is mostly, not only, its species.
 * (Dealt plant by plant, as before heath-look-3, the species were so even that at 30 m the crowns read one green.)
 * `closed` (field.ts THE CLOSED HEATH, November 6): at 1 the dead inland 13% of the shrubs, not 19% (the file's 8% of
 * the ground, a fifth of the crowns in his close frames, where a fifth of a canopy half the ground showed the soil
 * through their bare wood from above); 0 as before.
 */
export const PATCH = 5;
export function speciesAt(x: number, z: number, d: number, kind: number, closed = 1): string {
  if (kind === KIND.CUSHION) return 'cushion';
  const inland = ramp(10, 40, d);
  // THE STANDS (the closed heath, November 6): from above his 018 is not one even mosaic but stands tens of metres
  // across, a yellow-green of beard-heath here, a grey-green of daisy-bush there, darker manuka, a grey patch of dead
  // crowns; the patches above are a few metres and from 60 m up they averaged to one tone. Inland, with `closed`, each
  // weight is scaled by a slow noise of its own (38, 27 and 21 m; beard-heath and daisy-bush on one, opposed), between
  // 0.3 and 1.0 of itself and 1.0 to 2.0, so the shares overall stay about the same (the field's measure: beard-heath
  // 40% of the inland ground either way, daisy-bush 16 against 14, dead 8 against 11)
  const K = closed * inland;
  const a = K > 0 ? fbm(x, z, 38, 1741) : 0.5, b = K > 0 ? fbm(x + 211, z - 97, 27, 1743) : 0.5, c = K > 0 ? fbm(x - 157, z + 61, 21, 1747) : 0.5;
  const w: [string, number][] = [
    ['beard-heath', 0.42 * (1 + K * (1.7 * ramp(0.4, 0.62, a) - 0.7))],
    ['daisy-bush', (0.2 + 0.15 * (1 - inland)) * (1 + K * (1.7 * ramp(0.4, 0.62, 1 - a) - 0.7))],
    ['manuka', 0.15 * ramp(25, 45, d) * (1 + K * (2.4 * ramp(0.5, 0.66, b) - 0.6))],
    ['dead', (0.06 + (0.14 - 0.07 * closed) * inland) * (1 + K * (2 * ramp(0.52, 0.68, c) - 0.6))],
    ['everlasting', 0.1],
  ];
  let sum = 0;
  for (const [, v] of w) sum += v;
  // the patch: the nearest of points jittered one to a cell of a PATCH-metre grid, after a warp of about 2 m
  const wx = x + (fbm(x, z, 7, 1721) - 0.5) * 5, wz = z + (fbm(x, z, 7, 1727) - 0.5) * 5;
  const ci = Math.floor(wx / PATCH), cj = Math.floor(wz / PATCH);
  let best = Infinity, bi = 0, bj = 0;
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    const px = (i + hash2(i, j, 1711)) * PATCH, pz = (j + hash2(i, j, 1713)) * PATCH, dd = (px - wx) ** 2 + (pz - wz) ** 2;
    if (dd < best) { best = dd; bi = i; bj = j; }
  }
  const ix = Math.round(x * 8), iz = Math.round(z * 8);
  const u = hash2(ix, iz, 1703) < 0.33 ? hash2(ix, iz, 1705) : hash2(bi, bj, 1715);
  let t = u * sum;
  for (const [s, v] of w) { t -= v; if (t <= 0) return s; }
  return 'beard-heath';
}
