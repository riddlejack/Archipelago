// Tree species as data, and Wyoming's four written that way. No three.js here.
//
// A tree species (TreeSpecies) is everything the kit needs to grow a tree and colour it: the body plan that grows it
// (its `grower`: code), the numbers that make one species of that plan differ from another (its habit, its leaf
// unit, its cones and dead share), how a library's trees of it are sized, and its colours per kind as sRGB. Wyoming's
// fir, spruce, lodgepole and aspen below are wyoming/trees' constants (grow.ts conifer habits 0, 1, 2 and aspen,
// specs, materials.ts PALETTE) moved here unchanged: with Wyoming's seed they grow the same hill to the bit (checked
// in node: scratchpad/kit-trees/check-same.ts). The way kit/plants/species.ts did it for the sage.
import { mulberry32, range } from './rng';

/** sRGB 0-255 as the camera recorded it in his frames */
export type RGB = readonly [number, number, number];
/** a colour at a blade's foot and at its tip (or wood's dark and light) */
export type FootTip = readonly [RGB, RGB];
export type Range = readonly [number, number];

/**
 * The body plans (grow.ts), code:
 *   conifer     whorls of boughs up a trunk, each a frond of branchlets carrying needle-clad twigs (fir, spruce, lodgepole)
 *   aspen       a pale sinuous trunk, rising limbs that fork, leaves in loose bunches on the outer twigs
 *   cottonwood  a furrowed stem forked low, leaders, laterals, leaf sprays cut from the leaf atlas (the grove's)
 *   willow      a clump of arching stems with sprays of narrow leaves
 *   open        irregular boughs that sweep out and fork to separate tufts, a flat-topped open crown on a leaning,
 *               sinuous trunk, needles as brushes at the twig ends (the Aleppo pine)
 */
export type Grower = 'conifer' | 'aspen' | 'cottonwood' | 'willow' | 'open';
/** how the foliage is carried: needles in brushes (a card a fan of needles), a broad leaf, scale leaves */
export type LeafUnit = 'needle-brush' | 'broad' | 'scale';
/** wood kinds a species' trunk and boughs wear (grow.ts BARK, PALE, ROUGH, STEM) */
export type BarkKind = 'BARK' | 'PALE' | 'ROUGH' | 'STEM';

/** The whorled plan's numbers (grower 'conifer'). t runs 0 at the top to 1 at the crown's foot. */
export interface WhorledHabit {
  /** a bough's reach at t: reach * min(1, (t / full) ** pow) * (1 - skirt * smooth(skirtFrom, 1, t)) */
  envelope: { full: number; pow: number; skirt: number; skirtFrom: number };
  /** a bough falls by droop along its length and turns up by upturn at its end; its branchlets hang by a share in `hang` */
  droop: number;
  upturn: number;
  hang: Range;
  /** how far a bough's first rise bends down (up, if negative) towards the crown's foot */
  bend: number;
  /** boughs to a whorl: least + floor(r * more); the share of them missing */
  whorl: { least: number; more: number };
  skip: number;
  /** the dead limbs under the crown: range(...) * k * min(1.4, base / 0.15) */
  deadLimbs: { range: Range; k: number };
  /** the share of trees with a dead spike for a top, and its length over the height */
  deadTop: { share: number; size: Range };
}

/** The aspen's numbers (grower 'aspen'). */
export interface BroadHabit {
  /** the trunk's sideways sweep, metres, and its waves up the stem */
  sweep: Range;
  waves: Range;
  /** limbs: round(base + height * perMetre) */
  limbs: { base: number; perMetre: number };
  /** leaves to a bunch: least + floor(r * more) */
  bunch: { least: number; more: number };
  /**
   * What the broadleaf plan grows (grow.ts; absent: a tree, the aspen's way, Wyoming's to the bit). Holy Cities'
   * garden things (holy-cities/plant-species.ts):
   *   sapling  a young tree of many thin stems from the root, upright and spiky, leaves along the upper stems
   *            (the olive saplings on the steps' grass)
   *   clipped  a ball clipped to a sphere on a short stem, its leaves a shell facing out (box in a terracotta pot)
   *   heap     cut branches laid in a pile, leaves still on them (the olive branches heaped behind the barriers)
   */
  form?: 'sapling' | 'clipped' | 'heap';
  /** the trunk's girth against the aspen's (absent: 1): an olive's or a plane's stem is twice as stout for its height */
  girth?: number;
  /** the share of leaf bunches with a bare twiglet standing out of them (absent: the aspen's 0.22); a holm oak's crown
   *  is leaves to its surface */
  twiglets?: number;
  /** where the trunk ends, a share of the height (absent: the aspen's 0.93, a leader to the top): a holm oak's breaks
   *  into its limbs low and its crown is theirs */
  leader?: number;
  /** the leaves cut as narrow lances in sprays (the needle's cut, materials.ts, at the species' cut.width and
   *  cut.aspect, coloured as needles) instead of round leaves: an olive's. Absent: round leaves (LEAF). */
  lance?: boolean;
}

/** The open plan's numbers (grower 'open'). */
export interface OpenHabit {
  /** the trunk's sideways wander over the height, and its waves up the stem (the lean itself is the tree's: sizes.lean) */
  sinuous: Range;
  waves: Range;
  /** the share of trees forked at the foot into two or three stems (the scrub); stems then lean apart by `splay` */
  forkLow: number;
  splay: number;
  /** the crown: its tufts' tops fall by dome * (out / reach)^2 of the crown's depth (0: flat-topped) */
  dome: number;
  /**
   * the tufts: a radius in metres; height over width; how much of the crown's plan they cover (before the gaps);
   * the least clear space between two tufts as a share of their radii (sky between them); twigs per square metre
   * of a tuft's plan
   */
  tuft: { radius: Range; flat: number; cover: number; gap: number; twigs: number };
  /** the limbs: how many leave the trunk's top; how often they fork on the way to the tufts (2 or 3 a fork); a
   *  tuft's limb's radius (metres; a limb carrying n tufts is sqrt(n) of it); how far a limb sweeps out level first */
  limbs: { first: Range; forks: number; tip: number; sweep: number };
  /** a twig from a tuft's hub: its length range (metres) and radius at the hub */
  twig: { length: Range; radius: number };
  /** dead limbs on the bare trunk under the crown: how many to the metre of bare trunk */
  deadLimbs: number;
}

/**
 * The foliage: its unit, needle or leaf length and width (metres), how many cards make one tuft of it on a twig.
 * A needle brush: the needles of one twig end, a span `across` the brush on the last `along` of the twig.
 */
export interface LeafSpec {
  unit: LeafUnit;
  length: Range;
  width: Range;
  perTwig?: Range;
  brush?: { across: Range; along: Range };
}

/** How a library's trees of a species are sized. f = (i * 0.618034 + phase) % 1, i the tree's number in its entry. */
export interface TreeSizes {
  /** height: from + span * f ** pow (pow 1: f) */
  height: { from: number; span: number; phase: number; pow: number };
  /** reach (the longest bough; a broad or open crown's radius): height * range(reach) + reachPlus */
  reach: Range;
  reachPlus: number;
  /** the share of the height that is bare trunk under the crown */
  base: Range;
  /** the crown top's lean from the foot over the height (grower 'open'); drawn after base, absent for the rest */
  lean?: Range;
}

export interface TreeSpecies {
  /** a name a placement asks for ('aleppo') */
  name: string;
  grower: Grower;
  whorled?: WhorledHabit;
  broad?: BroadHabit;
  open?: OpenHabit;
  /** a grower's variant (the cottonwood's: 0 one leaning stem, 1 forked low, 2 part dead) */
  variant?: number;
  leaf: LeafSpec;
  /** 0..1: the share of twigs dead, bare and silver (grower 'open'; the conifer's are in whorled) */
  dead: number;
  /** male cone clusters (a share of the brushes carry one, cones of this length) and old cones (a share of twigs) */
  cones?: { male?: { share: number; size: Range }; old?: { share: number; size: Range } };
  /** what the trunk and boughs are */
  bark: BarkKind;
  /** albedo, as sRGB, per kind of blade: foot and tip. needle (a needle card or a far needle clump), leaf, dry (old
   *  cones, dry needles), cone (male cone clusters) */
  colours: { needle?: FootTip; leaf?: FootTip; dry?: FootTip; cone?: FootTip };
  /** the wood's, dark and light per kind; scar (an aspen's); foot: the colour old trunks go at the foot, over how
   *  many metres of stem it fades; tint: a factor on the tubes' bark scan (linear) */
  wood: { bark: FootTip; dead: FootTip; pale: FootTip; scar: RGB; rough: FootTip; stem: FootTip; foot?: { colour: RGB; metres: number }; tint?: RGB };
  /** how the foliage material cuts a needle card: a needle cell's width (m), its length over width, how much wider
   *  than its record a card is drawn; a broad leaf's width (m) */
  cut: { width: number; aspect: number; spray: number; leafWidth: number };
  sizes: TreeSizes;
  /** the species' mean colour as the survey's orthophoto sees its crowns (placement colours are taken against it) */
  survey?: RGB;
  /** where the colours came from: frame, crop, the measured patch */
  sources?: Record<string, string>;
}

// ---- Wyoming's four: wyoming/trees' constants unchanged

/** Wyoming's palette (wyoming/trees materials.ts PALETTE), as sRGB. Sampled from Jack's frames: see its sources. */
const WY_COLOURS = {
  needle: [[58, 66, 50], [102, 110, 80]],
  dry: [[92, 70, 50], [138, 108, 76]],
  leaf: [[86, 114, 56], [128, 152, 82]],
  // (no tree of Wyoming's carries a cone blade: a stray one takes the dry colour)
  cone: [[92, 70, 50], [138, 108, 76]],
} as const satisfies TreeSpecies['colours'];
const WY_WOOD = {
  bark: [[58, 50, 46], [112, 100, 90]],
  dead: [[92, 86, 80], [146, 140, 132]],
  pale: [[176, 178, 160], [226, 226, 208]],
  scar: [44, 42, 38],
  rough: [[52, 50, 47], [104, 100, 92]],
  stem: [[84, 60, 46], [130, 104, 84]],
} as const satisfies TreeSpecies['wood'];
const WY_SOURCES = {
  conifers: 'rays_trees_crop.jpg [700,380,750,470] mean (48,51,35), darkest fifth (28,31,18), lightest (75,78,61); [545,430,590,520] (63,65,46) / (37,39,21) / (107,108,87); cover_trees_crop.jpg [640,430,740,600] (47,54,30) / (31,41,21) / (71,73,49)',
  aspen: 'rays_trees_crop.jpg crowns [900,60,1000,110] (102,121,101), trunks [1180,75,1235,120] lightest (155,164,161); cover_trees_crop.jpg [770,410,840,470] (83,109,31)',
  grove: 'DSC_8047.jpg spruce in shade [60,420,130,520] (16,23,24); cottonwood [195,300,240,370] (60,77,55), lightest (97,118,88); 006 trunks mean (60,59,56), furrows (35,35,34), ridges (110,108,98)',
};
/** the conifers' twig card: 13-20 cm, half-width 2.1-3 cm, cut into needle cells 5 mm across and 3.5 times as long, drawn twice its width */
const WY_NEEDLE: LeafSpec = { unit: 'needle-brush', length: [0.13, 0.2], width: [0.021, 0.03] };
const WY_CUT = { width: 0.005, aspect: 3.5, spray: 2, leafWidth: 0.08 } as const;
const DEAD_TOP = { share: 0.22, size: [0.035, 0.08] } as const;

/** Subalpine fir: a spire that keeps its boughs to the ground (wyoming/trees habit 0). */
export const FIR: TreeSpecies = {
  name: 'fir', grower: 'conifer',
  whorled: {
    envelope: { full: 0.88, pow: 0.7, skirt: 0.28, skirtFrom: 0.8 }, droop: 0.36, upturn: 0.3, hang: [0.04, 0.3], bend: 0.1,
    whorl: { least: 5, more: 3 }, skip: 0.12, deadLimbs: { range: [3, 8], k: 1 }, deadTop: DEAD_TOP,
  },
  leaf: WY_NEEDLE, dead: 0, bark: 'BARK', colours: WY_COLOURS, wood: WY_WOOD, cut: WY_CUT,
  sizes: { height: { from: 6, span: 16, phase: 0, pow: 0.85 }, reach: [0.125, 0.165], reachPlus: 0.35, base: [0.04, 0.16] },
  sources: WY_SOURCES,
};
/** Engelmann spruce: broader, with hanging branchlets (habit 1). */
export const SPRUCE: TreeSpecies = {
  ...FIR, name: 'spruce',
  whorled: {
    envelope: { full: 1, pow: 0.78, skirt: 0.15, skirtFrom: 0.88 }, droop: 0.62, upturn: 0.6, hang: [0.35, 0.95], bend: 0.22,
    whorl: { least: 5, more: 3 }, skip: 0.12, deadLimbs: { range: [3, 8], k: 1 }, deadTop: DEAD_TOP,
  },
  sizes: { height: { from: 6, span: 16, phase: 0, pow: 0.85 }, reach: [0.17, 0.22], reachPlus: 0.35, base: [0.07, 0.2] },
};
/** Lodgepole pine: an open crown held high on a bare trunk (habit 2). */
export const LODGEPOLE: TreeSpecies = {
  ...FIR, name: 'lodgepole',
  whorled: {
    envelope: { full: 0.42, pow: 0.62, skirt: 0.25, skirtFrom: 0.75 }, droop: 0.1, upturn: 0.42, hang: [-0.12, 0.16], bend: -0.25,
    whorl: { least: 4, more: 3 }, skip: 0.26, deadLimbs: { range: [3, 8], k: 1.6 }, deadTop: DEAD_TOP,
  },
  sizes: { height: { from: 6, span: 16, phase: 0, pow: 0.85 }, reach: [0.12, 0.155], reachPlus: 0.3, base: [0.34, 0.52] },
};
/** Quaking aspen. */
export const ASPEN: TreeSpecies = {
  name: 'aspen', grower: 'aspen',
  broad: { sweep: [0.08, 0.26], waves: [1.2, 2.6], limbs: { base: 9, perMetre: 1.25 }, bunch: { least: 9, more: 6 } },
  leaf: { unit: 'broad', length: [0.06, 0.082], width: [0.033, 0.043] },
  dead: 0, bark: 'PALE', colours: WY_COLOURS, wood: WY_WOOD, cut: WY_CUT,
  sizes: { height: { from: 5, span: 9, phase: 0.3, pow: 1 }, reach: [0.2, 0.26], reachPlus: 0.4, base: [0.34, 0.52] },
  sources: WY_SOURCES,
};
/** Narrowleaf cottonwood and the willow clump (the grove's growers, numbers in code; their sprays take the leaf atlas' colours). */
export const COTTONWOOD: TreeSpecies = {
  name: 'cottonwood', grower: 'cottonwood', leaf: { unit: 'broad', length: [0.22, 0.32], width: [0.08, 0.14] }, dead: 0, bark: 'ROUGH',
  colours: WY_COLOURS, wood: WY_WOOD, cut: WY_CUT,
  sizes: { height: { from: 6, span: 19, phase: 0.11, pow: 0.9 }, reach: [0.16, 0.32], reachPlus: 0.6, base: [0.24, 0.45] }, sources: WY_SOURCES,
};
export const WILLOW: TreeSpecies = {
  ...COTTONWOOD, name: 'willow', grower: 'willow', bark: 'STEM',
  sizes: { height: { from: 1.5, span: 2.5, phase: 0.2, pow: 1 }, reach: [0.45, 0.7], reachPlus: 0.3, base: [0, 0] },
};

// ---- libraries

/** One kind of tree in a library: its species (a list: tree i is species[i % length], so one entry can deal several
 *  species round one stream, as Wyoming's hill does), how many, a height law for the entry (else each species'
 *  own), sizes in place of the species' own, and the three numbers of each tree's seed (seed * a + i * b + c). */
export interface TreeLibraryEntry {
  species: TreeSpecies | readonly TreeSpecies[];
  count: number;
  height?: TreeSizes['height'];
  sizes?: TreeSizes;
  seeds?: readonly [number, number, number];
}

/** A library: its seed and its entries. Plain data (a worker grows it); two equal specs grow the same trees. */
export interface TreeLibrarySpec {
  seed: number;
  entries: readonly TreeLibraryEntry[];
}

/** One library tree before it is grown (grow.ts). */
export interface TreeParams {
  seed: number;
  /** the body plan (species.grower) */
  kind: Grower;
  species: TreeSpecies;
  /** its species' row in the palette (the library's distinct species in the order they first appear) */
  group: number;
  /** a grower's variant (species.variant): the cottonwood's */
  habit: number;
  /** metres, foot to top */
  height: number;
  /** metres: the longest bough (conifer), the crown's radius (aspen, open) */
  reach: number;
  /** the share of the height that is bare trunk under the crown */
  base: number;
  /** the crown's lean, top offset over height, grown along +x (grower 'open'; 0 for the rest) */
  lean: number;
}

/**
 * Wyoming's hill (wyoming/trees grow.ts specs): 24 conifers dealt fir, spruce, fir, spruce, lodgepole, fir, spruce
 * from young to old, then 12 aspens, all from one stream. `treeParams` lays them out species by species.
 */
export const wyomingTreeLibrary = (seed = 4127): TreeLibrarySpec => ({
  seed,
  entries: [
    { species: [FIR, SPRUCE, FIR, SPRUCE, LODGEPOLE, FIR, SPRUCE], count: 24, height: { from: 6, span: 16, phase: 0, pow: 0.85 }, seeds: [131, 7919, 0] },
    { species: ASPEN, count: 12, seeds: [137, 6151, 99] },
  ],
});

/** The species of a library in palette order (each once, as they first appear). */
export function speciesOf(spec: TreeLibrarySpec): TreeSpecies[] {
  const out: TreeSpecies[] = [];
  for (const e of spec.entries) for (const s of (Array.isArray(e.species) ? e.species : [e.species]) as TreeSpecies[]) if (!out.some((o) => o.name === s.name)) out.push(s);
  return out;
}

/**
 * A library's trees: one random stream over the entries in order (Wyoming's hill's: seed ^ 0x7ee5, a reach and a
 * base drawn per tree, and a lean after them only where the species has one), then laid out species by species
 * (stable), so a species' trees are one run of rows and the material finds its palette row from the first row.
 */
export function treeParams(spec: TreeLibrarySpec): TreeParams[] {
  const r = mulberry32(spec.seed ^ 0x7ee5);
  const groups = speciesOf(spec);
  const out: TreeParams[] = [];
  spec.entries.forEach((e, k) => {
    const list = (Array.isArray(e.species) ? e.species : [e.species]) as TreeSpecies[];
    const [a, b, c] = e.seeds ?? [151 + 2 * k, 7349 + 977 * k, 5 + 101 * k];
    for (let i = 0; i < e.count; i++) {
      const S = list[i % list.length], Z = e.sizes ?? S.sizes, hl = e.sizes?.height ?? e.height ?? S.sizes.height;
      const f = (i * 0.618034 + hl.phase) % 1;
      const height = hl.from + hl.span * (hl.pow === 1 ? f : Math.pow(f, hl.pow));
      const reach = height * range(r, Z.reach[0], Z.reach[1]) + Z.reachPlus;
      const base = range(r, Z.base[0], Z.base[1]);
      const lean = Z.lean ? range(r, Z.lean[0], Z.lean[1]) : 0;
      out.push({ seed: (spec.seed * a + i * b + c) >>> 0, kind: S.grower, species: S, group: groups.findIndex((g) => g.name === S.name), habit: S.variant ?? 0, height, reach, base, lean });
    }
  });
  return out.map((p, i) => ({ p, i })).sort((x, y) => x.p.group - y.p.group || x.i - y.i).map((x) => x.p);
}

/**
 * The palette table the materials read (materials.ts): one row per species (speciesOf), PAL_W texels of four floats,
 * linear colour:
 *   0,1 needle foot, tip   2,3 leaf   4,5 dry   6,7 cone
 *   8,9 bark dark, light   10,11 dead   12,13 pale   14 scar   15,16 rough   17 rough's foot (w: metres it fades over)
 *   18,19 stem   20 the tubes' tint   21 the cut: needle cell width, its aspect, the card's widening, a leaf's width
 * A kind the species does not name takes its needle colour (or its leaf's), so a stray blade is never black.
 */
export const PAL_W = 22;
export const PAL_BARK = 8, PAL_DEAD = 10, PAL_PALE = 12, PAL_SCAR = 14, PAL_ROUGH = 15, PAL_FOOT = 17, PAL_STEM = 18, PAL_TINT = 20, PAL_CUT = 21;
/** sRGB 0-255 to linear 0-1 (materials.ts lin, the same arithmetic) */
export const lin = (c: RGB): [number, number, number] => [c[0], c[1], c[2]].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }) as [number, number, number];
export function treePaletteData(groups: readonly TreeSpecies[]): Float32Array {
  const out = new Float32Array(Math.max(1, groups.length) * PAL_W * 4);
  groups.forEach((S, row) => {
    const put = (col: number, c: readonly number[], w = 0) => { const o = (row * PAL_W + col) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = w; };
    const first = S.colours.needle ?? S.colours.leaf ?? [[128, 128, 128], [128, 128, 128]] as FootTip;
    (['needle', 'leaf', 'dry', 'cone'] as const).forEach((k, j) => { const ft = S.colours[k] ?? first; put(2 * j, lin(ft[0])); put(2 * j + 1, lin(ft[1])); });
    const W = S.wood;
    put(PAL_BARK, lin(W.bark[0])); put(PAL_BARK + 1, lin(W.bark[1]));
    put(PAL_DEAD, lin(W.dead[0])); put(PAL_DEAD + 1, lin(W.dead[1]));
    put(PAL_PALE, lin(W.pale[0])); put(PAL_PALE + 1, lin(W.pale[1])); put(PAL_SCAR, lin(W.scar));
    put(PAL_ROUGH, lin(W.rough[0])); put(PAL_ROUGH + 1, lin(W.rough[1]));
    put(PAL_FOOT, lin(W.foot?.colour ?? W.rough[0]), W.foot?.metres ?? 0);
    put(PAL_STEM, lin(W.stem[0])); put(PAL_STEM + 1, lin(W.stem[1]));
    put(PAL_TINT, W.tint ?? [1, 1, 1]);
    put(PAL_CUT, [S.cut.width, S.cut.aspect, S.cut.spray], S.cut.leafWidth);
  });
  return out;
}
