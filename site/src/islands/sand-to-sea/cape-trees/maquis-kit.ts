// Sand to sea: the cape's maquis grown by the plant kit (round five, s2s-plants), behind ?plants=kit (cape-trees.ts).
// The six species of maquis.ts (round four, maquis-kit), placed from the survey's shrub crowns in cape-trees.json,
// drawn as the kit draws Wyoming's sage and Australia's heath: every leaf a triangle on grown wood, thinned by device
// pixels per metre, far off a card painted from the same library plant, each plant's own shade on the ground.
//
// THE FRAME (as mountKitPines): the kit's east is world x, its north world -z, so a world point and a kit point are
// the same numbers (x, y, z) and the plants are mounted unturned. The wind's bearing is given in that frame.
//
// WHERE THEY STAND. A shrub crown is a circle packed into the orthophoto's maquis cover (the dark clumps), radius r,
// height h (measured where the survey sees it, else 0.9 r), its colour from above. Each is grown as:
//   - its core: one to several of the woody shrubs that make the dark clumps (lentisk, rosemary, joint pine; the cover
//     table's 30 : 7.5 : 12.5), one species leading in each clump and the others among it, darker crowns more
//     lentisk, paler and bluer more joint pine; spread over the footprint so they merge into one mass with a lumpy
//     outline (the heath's drift: a ragged rim, smaller and lower towards it);
//   - its rim: the small plants of the open garriga round the clumps (carritx, the spiny cushions, Helichrysum; the
//     table's share by plants), so a clump's outline breaks into the pale ground as on the knoll in his 009 and 004.
// A crown the survey measures 2.2 m or taller is the stunted pine scrub (the trees kit's ALEPPO_SCRUB: cape-trees.ts
// takes it), with its rim here.
// Colour: the crown's lightness from above sets the plants' value, its green against grey their hue, each plant
// with its own jitter about it.
import { Vector3, type Camera, type PerspectiveCamera } from 'three/webgpu';
import * as THREE from 'three/webgpu';
import { createPlants, leeYaw, placeFromRecords, warmLibrary, type LibrarySpec, type PlantRecord, type Plants, type Species } from '../../kit/plants';
import type { IslandContext } from '../../types';
import { maxDetail } from '../../detail';
import { CAPE_SHARE, CARRITX_TUSSOCK, LENTISK_MOUND, MAQUIS_LIBRARY } from './maquis';

const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
const num = (k: string, d: number) => { const v = Number(_q.get(k)); return _q.has(k) && Number.isFinite(v) ? v : d; };

/**
 * ?flora=1 (the Mallorca ground lane, November 19; docs/photography-run/islands/mallorca-ground-2026-11-19/FLORA.md).
 * Where the survey sees nothing standing (a crown's height is the packing's 0.9 of its radius: `measured` false), the
 * pipeline's dark patch grew one to three lentisks up to 2 m tall, most of them mounds: 73% of the cape's shrub heights
 * were invented so, and his phone footage shows what low dark patches on that ground are: groups of carritx tussocks
 * (fountains 0.5 to 1 m tall and 0.6 to 1.5 m across, straw at the tips) with bare stone between them. Under the switch
 * such a crown (cape-trees.ts marks it `tussock`) grows that group over the same patch in place of its core, its rim
 * thinned (tussockGroup, the rim below). Crowns the survey measured keep their lentisks. The goats' ledge's crowns
 * packed from the cliff's shade are left out in cape-trees.ts. Without the switch nothing here changes.
 */
export const FLORA = _q.get('flora') !== '0'; // (on by default since the landing of November 21; ?flora=0 the plants as before)
/** (?flora=1) the grass cut: a tussock group is a dozen plants where a mound was one, and every drawn plant keeps at
 *  least the kit's fewest blades and its own ground shade, so the far groups' floor took the budget from the near ones;
 *  at 64 px a metre (a 1 m tussock under 64 device px is dropped, against 40 today) the frame draws 0.7-12% fewer
 *  triangles than today at every pose (FLORA.md) */
const FLORA_GRASS_PX = 64;
/** (?flora=1) the shrubs' triangle budget, and (round two) the tussocks' own beside it (lab: ?floraShrubTris,
 *  ?tussockTris; ?kitTris as before). Round one's single budget was 0.78M: the tussocks spread it over the whole view
 *  where today's mounds spent much of it in the selection's margin outside the frame (the selection is made for a lens
 *  1.25 wider, below), so at today's 1M the frame drew up to 24% more of the maquis' triangles. With these two no pose
 *  draws more triangles than today (FLORA.md, Round two). (And six mounds in the library, not seven: under the switch
 *  a quarter as many plants are mounds.) */
/** (?flora=1, round two) the tussocks as their own plants (default) or among the shrubs as in round one (lab:
 *  ?tussockSplit=0, then within round one's single 0.78M) */
const SPLIT = _q.get('tussockSplit') !== '0';
const FLORA_SHRUB_TRIS = num('floraShrubTris', SPLIT ? 480_000 : 780_000);
const TUSSOCK_TRIS = num('tussockTris', 400_000);
/** (?flora=1, round two) how many times the tussocks' far cards' cut rises where the sight line grazes the ground
 *  (kit materials.ts grazeCut, default 8; lab: ?tussockGraze). 1: they hold down to the cut at every angle, as
 *  Australia's clifftop heath. */
const TUSSOCK_GRAZE = num('tussockGraze', 1);
/** (?flora=1, round three) round two's tussocks as they were, for the sheets and the bench (lab: ?tussockR2=1): its
 *  2,400 blades a metre at 0.66-1.1 mm, its detail 0.8 and cut 26, its fill 0.7 and no thinning where they crowd */
const R2 = _q.get('tussockR2') === '1';
/** (?flora=1, round two) the tussocks' far cards: off (lab: ?tussockFar=1). With them the far slopes kept their
 *  tussocks as pictures past 130 m, but their static blocks drew 14 to 88 more draws a pose (orbit 139 to 227), seven
 *  more pipelines where four are the tussocks' own, 7 MB more GPU textures, and the cliff top 5k triangles over today's
 *  (FLORA.md, Round two): more than the switch may cost. */
const TUSSOCK_FAR = _q.get('tussockFar') === '1';
/** (?flora=1, round two) the tussocks' grass cut, device px a metre as their level of detail sees it (lab:
 *  ?tussockPx): 26 at their DETAIL of 0.8 cuts them where round one's 64 at 2 did, some 110 m from the orbit, the far
 *  ones drawn with the kit's fewest blades as then */
// (round three: 31.8 at DETAIL 0.98, the same distance as round two's 26 at 0.8)
const TUSSOCK_PX = num('tussockPx', TUSSOCK_FAR ? FLORA_GRASS_PX : R2 ? 26 : 31.8);
/** (?flora=1, round two) the tussocks' own DETAIL (lab: ?tussockDetail): the factor on a tussock's size on screen as
 *  the level of detail sees it, the shrubs' being 2. With the far cards (?tussockFar=1) it sets where they take over
 *  (kit pack.ts bakedPx, about 38 px a metre as the level sees it: some 130 m from the orbit at 2, 50 m at 0.8). */
// (round three: 0.98, the square root of 0.96. Below FULL pixels a metre the kit keeps a share of a plant's blades
// that goes with the square of its size on screen, so 1,600 blades a metre at 0.98 keep what round two's 2,400 kept at
// 0.8 (1,600 x 0.96 = 2,400 x 0.64): past about 12 m a tussock is drawn as round two drew it, while the near one,
// which keeps every blade, draws two thirds of them. At 1 the mid and far tussocks kept 4% more and two poses drew
// 1-2k more triangles than round two: FLORA.md, Round three)
const TUSSOCK_DETAIL = num('tussockDetail', R2 ? 0.8 : 0.98);
/** (?flora=1, round two) the tussocks' own shade on the ground: off (lab: ?tussockShade=1). With it, the frame at
 *  scrub-3m took 33-37 ms against today's 20.5 (at 1.5 tussocks a square metre near the camera, each its own shade
 *  laid on the ground and blended); with the plants' shade off it was 26.7 (FLORA.md, Round two). */
const TUSSOCK_SHADE = _q.get('maquisShade') !== '0' && _q.get('tussockShade') === '1';
/** The kit's cuts and budget for the cape (device px per metre; triangles a frame); lab: ?kitPx, ?kitGrassPx, ?kitTris */
export const MAQUIS_KIT = { shrubPx: num('kitPx', 1.5), grassPx: num('kitGrassPx', FLORA ? FLORA_GRASS_PX : 40), triangles: num('kitTris', maxDetail(_q) ? 40_000_000 : FLORA ? FLORA_SHRUB_TRIS : 1_000_000) };
/** A factor on every plant's size on screen as the level of detail sees it (lab: ?maquisDetail). Without far cards a
 *  shrub at the seat's 300 m keeps a dozen blades drawn large, and the knoll read half as covered as from the cards
 *  or his 004; at 2 it keeps four times as many. */
const DETAIL = num('maquisDetail', 2);
/** MAX DETAIL (detail.ts): the maquis chosen as if the picture were this many times as tall again, on every frame the
 *  camera moves in, within 40M triangles (MAQUIS_KIT) */
const MAX_TIMES = 3;
/** THE DETAIL RUNGS (governor.ts): at rung n the maquis chosen as if the picture were RUNG_TIMES[n] times as tall
 *  again, within RUNG_TRIS[n] times MAQUIS_KIT's budget (was 1 and 1: DETAIL, within 1M), taken up by the next
 *  selection (the driver, below); max detail's MAX_TIMES and 40M win */
const RUNG_TIMES = [1, 1.5, 2];
const RUNG_TRIS = [1, 1.5, 2.5];
/** a crown measured this tall or taller is the pine scrub (the trees kit), not maquis; lab: ?scrubOver */
export const SCRUB_OVER = num('scrubOver', 2.2);
/** the footprint a crown's plants spread over, as a share of its radius (the circles leave gaps in the cover, and a
 *  kit plant is open at its rim where today's dome is solid: at 1.2 the kit's cover from the seat and at 300 m was a
 *  third under today's; at 1.45 from the seat within 4%, at 100 m 14% over and at 300 m 18% under; round five, s2s-plants-2) */
const FILL = num('maquisFill', 1.45);
/** each plant's shade on the ground (lab: ?maquisShade=0 leaves it out); its depth in the sun's light (a factor on
 *  the key's share, ?shadeK) and under the crown (?underCrown) */
const SHADE = _q.get('maquisShade') !== '0';
const SHADE_K = num('shadeK', 1);
const UNDER_CROWN = num('underCrown', 0.78);
/** a footprint this wide in radius (m) or wider is a big clump: lentisk-led, three plants (lab: ?bigClump) */
const BIG = num('bigClump', 2.4);
/** a lentisk wanted taller than this share of its width is grown as a mound (LENTISK_MOUND; lab: ?moundOver). At 0.36
 *  the survey's median clump (as tall as its radius, so about 0.4 of the footprint) is a mound, as in his 004; the
 *  wind-cut tables stay for the low, wide ones. */
const MOUND_OVER = num('moundOver', 0.36);
/** how many rim plants a metre of a clump's edge carries (lab: ?rim) */
const RIM_PER_M = num('rim', 0.6);

/** a tussock group spreads over this share of the crown's radius (lab: ?tussockSpread) */
const TUSSOCK_SPREAD = num('tussockSpread', 1.8);
/** and the tussocks' discs fill this share of that circle (lab: ?tussockFill) */
// (round three: 0.8, so a lone group carries a little more where thinDense, below, thins the crowded ones: the share
// within 30 m of his tripod holds at 19 to 20% while the scrub poses' 73% sward falls to a quarter)
const TUSSOCK_FILL = num('tussockFill', R2 ? 0.7 : 0.8);
/** none closer to another than this share of their two radii (lab: ?tussockGap): under 1 they lean into each other in
 *  twos and threes, as his do, and leave more of the ground open between the clusters */
const TUSSOCK_GAP = num('tussockGap', 0.6);
/** the share of a tussock group's rim cushions and Helichrysum left out (lab: ?tussockRim) */
const TUSSOCK_RIM_DROP = num('tussockRim', 0.5);
/** (?flora=1, round three) tussock groups thinned where their discs cover more than this share of the ground within
 *  TUSSOCK_REACH m (thinDense; lab: ?tussockCap, 0 for none, and ?tussockReach) */
const TUSSOCK_CAP = num('tussockCap', R2 ? 0 : 0.35);
/** (?flora=1, round five) the joint pine cut to a handful: neither batch of his footage shows one (PLANTS.md; the
 *  board's proposal e, his yes of November 21). A clump it would have led is a tussock group, a joint pine at a
 *  lentisk's edge a cushion; JOINT_PINE_KEEP of the leads stay pines. Lab: ?jointPineKeep=, ?jointPineR3=1 (as round three). */
const JOINT_PINE_CUT = FLORA && _q.get('jointPineR3') !== '1';
const JOINT_PINE_KEEP = num('jointPineKeep', 0.004);
/** (?flora=1, round five) the brink knob as his 19:10 clips show it (PLANTS.md item 3; the board's proposal c, his
 *  yes of November 21): Helichrysum in yellow flower, small cushions and bright rosemary in place of the lentisk
 *  mounds, the lentisk only on the lip to the north-east (60% there in his frames). Within BRINK_R m of his 009's
 *  eye (goats-ledge.ts EYE_009, world x, z). Lab: ?brinkR= (0 as round three). */
const BRINK_EYE: [number, number] = [-202.01, -226.19];
const BRINK_R = FLORA ? num('brinkR', 11) : 0;
const TUSSOCK_REACH = num('tussockReach', 6);

/**
 * The island's grade on the six species' leaves (sRGB factors on red, green, blue; lab: ?maquisGrade=r,g,b). The
 * colours of maquis.ts were fitted to lone crowns on the study page; on the cape, under the island's sky and seen
 * thinned to their lit shell from 100 m, they came out lighter and bluer than his frames (100 m: mean 52,60,53, b/g
 * 0.89, against 009's lentisk 40,50,41 and 004's olive): the leaves a little darker and their blue cut.
 */
const GRADE = (() => { const v = (_q.get('maquisGrade') ?? '').split(',').map(Number); return v.length === 3 && v.every(Number.isFinite) ? v : [0.95, 0.93, 0.8]; })();
const LEAFY = new Set(['leaf', 'inner', 'needle', 'blade']);
const graded = (sp: Species): Species => ({
  ...sp,
  colours: Object.fromEntries(Object.entries(sp.colours).map(([k, pair]) => [k, LEAFY.has(k)
    ? (pair as unknown as number[][]).map((c) => c.map((v, i) => Math.round(Math.min(255, v * GRADE[i]))))
    : pair])) as Species['colours'],
});
/** the library the cape grows: maquis.ts's six, graded for the island, and the lentisk grown up as mounds (seven of
 *  them, 1.5 to 4.8 m: the clumps the survey measures as tall as their radius) */
export const CAPE_MAQUIS_LIBRARY: LibrarySpec = {
  ...MAQUIS_LIBRARY,
  entries: [...MAQUIS_LIBRARY.entries, { species: LENTISK_MOUND, count: num('mounds', FLORA ? 6 : 7) },
    ...(FLORA && !SPLIT ? [{ species: CARRITX_TUSSOCK, count: 8, role: 'tuft' as const }] : []),
  ].map((e) => ({ ...e, species: graded(e.species) })),
};
/** (?flora=1, round two) the tussocks' own library: the carritx tussock, graded as the six, eight plants. They are
 *  their own plants (mountKitMaquis): their own budget, so a tussock at 10 to 40 m keeps its blades where the shrubs'
 *  view is over budget, and far cards (CARRITX's TuftSpec.far), so beyond 100 m a tussock is a picture of itself
 *  where in round one it was the kit's fewest ten blades or nothing. */
export const TUSSOCK_LIBRARY: LibrarySpec = { seed: MAQUIS_LIBRARY.seed + 7, entries: [{ species: graded(CARRITX_TUSSOCK), count: 8, role: 'tuft' }] };

/** Whether the survey measured this crown's height (else it is the packing's 0.45 of its width) */
export const measured = (h: number, r: number) => Math.abs(h - 0.9 * r) > 0.011;

/** Begin growing the maquis' library in the kit's workers now (cape-trees.ts calls it at import under ?plants=kit). */
export function warmMaquis(): void {
  warmLibrary(CAPE_MAQUIS_LIBRARY);
  if (FLORA && SPLIT) warmLibrary(TUSSOCK_LIBRARY);
}

/** the bearing the wind blows from in the kit's frame, from the unit vector (world x, z) it blows toward */
export const windFromDeg = ([wx, wz]: [number, number]): number => (((Math.atan2(-wx, wz) * 180) / Math.PI) + 360) % 360;

/** a crown's own number in 0..1, the same wherever it is asked for */
const own = (x: number, z: number, s: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** the core's species, their cover weights (the table) and the width one plant of each covers (its library's upper reach) */
const CORE: { name: string; cover: number; width: number }[] = [
  { name: 'lentisk', cover: 30, width: 2.6 },
  { name: 'joint-pine', cover: 12.5, width: 1.4 },
  { name: 'rosemary', cover: 7.5, width: 1.4 },
];
/** the rim's species by plants (CAPE_SHARE's own ratios among the three) */
// (Helichrysum at 0.3 of its share: it is the crest's and the cliff edge's, and its gold heads were the loudest thing at
// 300 m; with the clumps filled, a gold speck still stood at every other clump's rim from the seat, where his 004 has none)
const RIM = ['carritx', 'spiny-cushion', 'helichrysum'].map((name) => ({ name, share: CAPE_SHARE[name] * (name === 'helichrysum' ? num('helichrysum', 0.3) : 1) }));
const RIM_SUM = RIM.reduce((a, s) => a + s.share, 0);

/** (?flora=1) tussock: grown as a group of carritx tussocks in place of its woody core (FLORA, above) */
export interface MaquisCrown { x: number; z: number; r: number; h: number; rgb: [number, number, number]; scrub: boolean; tussock?: boolean }

/**
 * The records for the kit from the shrub crowns (world metres; the kit's (east, north) is (x, -z)).
 * windFromKit: the bearing the wind blows from in the kit's frame (the shorn lentisk turns its lee to it).
 */
export function maquisRecords(crowns: MaquisCrown[], windFromKit: number): { records: PlantRecord[]; bySpecies: Record<string, { plants: number; cover: number }> } {
  const records: PlantRecord[] = [];
  const bySpecies: Record<string, { plants: number; cover: number }> = {};
  const add = (r: PlantRecord) => {
    records.push(r);
    const s = (bySpecies[r.species!] ??= { plants: 0, cover: 0 });
    s.plants++; s.cover += Math.PI * (r.width / 2) ** 2;
  };
  // the crowns' tone from above: the median lightness and green-over-grey (layout t: lightness 62 to 108, median 88)
  const lum = crowns.map((c) => 0.2126 * c.rgb[0] + 0.7152 * c.rgb[1] + 0.0722 * c.rgb[2]).sort((a, b) => a - b);
  const L0 = lum[lum.length >> 1] ?? 88;
  const green = (c: MaquisCrown) => c.rgb[1] / Math.max(1, (c.rgb[0] + c.rgb[2]) / 2);
  const gs = crowns.map(green).sort((a, b) => a - b);
  const G0 = gs[gs.length >> 1] ?? 1.07;
  const coverSum = CORE.reduce((a, s) => a + s.cover, 0);
  for (const c of crowns) {
    const { x, z, r } = c;
    const R = r * FILL;
    const L = 0.2126 * c.rgb[0] + 0.7152 * c.rgb[1] + 0.0722 * c.rgb[2];
    // value: -1 darker .. 1 lighter; hue: -1 greyer .. 1 greener
    const val = clamp((L - L0) / 30, -0.7, 0.7), hue = clamp((green(c) - G0) * 8, -0.7, 0.7);
    let asTussock = !!c.tussock;
    const bx = x - BRINK_EYE[0], bz = z - BRINK_EYE[1];
    const brink = BRINK_R > 0 && !c.tussock && !c.scrub && bx * bx + bz * bz < BRINK_R * BRINK_R && !(bx > 0 && bz < 0);
    if (brink) brinkDrift(c, windFromKit, val, hue, add);
    else if (c.tussock) tussockGroup(c, windFromKit, val, hue, add);
    else if (!c.scrub) {
      // the leading species: by the cover table, darker crowns more lentisk, paler and bluer ones more joint pine; a
      // clump over 4 m across is lentisk whatever its tone (the bulk of the large dark clumps; the small woody species
      // stop at 1.8 m and would leave it a ring of sprigs)
      const w = CORE.map((s) => s.cover / coverSum * (s.name === 'lentisk' ? 1 - 0.6 * val : s.name === 'joint-pine' ? 1 + 0.6 * val - 0.4 * hue : 1));
      const pick = (u: number) => { const t = w.reduce((a, b) => a + b, 0); let acc = 0; for (let i = 0; i < w.length; i++) { acc += w[i] / t; if (u < acc) return CORE[i]; } return CORE[CORE.length - 1]; };
      const lead = R >= BIG ? CORE[0] : pick(own(x, z, 1));
      // (round five) a clump the joint pine would lead: tussocks on its ground, but for a handful
      const cutPine = JOINT_PINE_CUT && lead.name === 'joint-pine' && own(x, z, 444) >= JOINT_PINE_KEEP;
      if (cutPine) { asTussock = true; tussockGroup(c, windFromKit, val, hue, add); }
      const cushion = (e: number, nn: number) => add({ east: e, north: nn, species: 'spiny-cushion', width: 0.4 + 0.4 * own(e, nn, 9), yaw: leeYaw(windFromKit, (own(e, nn, 1) - 0.5) * 2), hue: clamp(hue * 0.5 + (own(e, nn, 11) - 0.5) * 0.6, -1, 1), value: clamp(val * 0.5 + (own(e, nn, 12) - 0.5) * 0.6, -1, 1) });
      const plant = (e: number, nn: number, sp: string, wk: number, hk: number, tone = 0.5) => add({
        east: e, north: nn, species: sp, width: wk, height: hk,
        yaw: leeYaw(windFromKit, (own(e, nn, 1) - 0.5) * 0.9), hue: clamp(hue + (own(e, nn, 11) - 0.5) * tone, -1, 1), value: clamp(val + (own(e, nn, 12) - 0.5) * tone, -1, 1),
      });
      // the crown's height: the survey's where it measured one, else the packing's 0.9 of the radius
      const H = c.h;
      if (cutPine) { /* its ground went to tussocks */ }
      else if (lead.name === 'lentisk') {
        // the crown's footprint and height met by one to three lentisks: one plant to a clump under 2.9 m across,
        // two to 4.8 m, three over; each as wide as the share of the disc it covers (their union the disc, the outline
        // lumpy where they meet), the first the tallest. A plant wanted taller than 0.45 of its width is a mound.
        const k = R < 1.45 ? 1 : R < BIG ? 2 : 3;
        const ws = 2 * R * [0.98, 0.76, 0.64][k - 1], off = R * [0, 0.27, 0.42][k - 1];
        const a0 = own(x, z, 7) * 6.283;
        for (let i = 0; i < k; i++) {
          const a = a0 + (i * 6.283) / k + (own(x, z, 40 + i) - 0.5) * 0.6;
          const e = x + Math.cos(a) * off * (0.85 + 0.3 * own(x, z, 50 + i)), nn = -z + Math.sin(a) * off * (0.85 + 0.3 * own(x, z, 60 + i));
          const wk = ws * (0.9 + 0.2 * own(e, nn, 9));
          const hk = Math.max(0.35, H * (i === 0 ? 0.92 + 0.14 * own(e, nn, 5) : 0.74 + 0.2 * own(e, nn, 5)));
          plant(e, nn, hk > MOUND_OVER * wk ? 'lentisk-mound' : 'lentisk', wk, Math.min(hk, wk * 0.62));
        }
        // a mixed clump (as lentisk with rosemary in 009): one or two of the small woody species at its edge, inside
        const m = R < 1.2 ? (own(x, z, 70) < 0.35 ? 1 : 0) : 1 + (own(x, z, 71) < 0.5 ? 1 : 0);
        for (let i = 0; i < m; i++) {
          const a = a0 + 3.14159 / Math.max(1, k) + i * 2.4 + (own(x, z, 80 + i) - 0.5);
          const rr = R * (0.55 + 0.3 * own(x, z, 90 + i));
          const e = x + Math.cos(a) * rr, nn = -z + Math.sin(a) * rr;
          const sp = pick(own(e, nn, 4)).name === 'rosemary' || own(e, nn, 6) < 0.4 ? 'rosemary' : 'joint-pine';
          if (sp === 'joint-pine' && JOINT_PINE_CUT) { cushion(e, nn); continue; }
          const wk = Math.min(1.5, Math.max(0.7, R * (0.55 + 0.35 * own(e, nn, 9))));
          plant(e, nn, sp, wk, Math.max(0.3, Math.min(H * (0.6 + 0.25 * own(e, nn, 5)), wk * 0.72)));
        }
      } else {
        // a clump led by the small woody species (rosemary, joint pine; at most 1.8 m across): packed over the
        // footprint to merge (0.95 of the area), each its own size, the middle ones the crown's height
        const wl = Math.min(lead.width, 2 * R);
        const n = 2 * R <= wl * 1.1 ? 1 : Math.ceil(((2 * R) / wl) ** 2 * 0.95);
        for (let k = 0; k < n; k++) {
          const edge = n === 1 ? 0 : Math.sqrt((k + own(x, z, 13 + k)) / n);
          const a = k * 2.39996 + own(x, z, 7) * 6.283, rr = (R - wl * 0.38) * edge;
          const e = x + Math.cos(a) * rr, nn = -z + Math.sin(a) * rr;
          // one in four of a clump's plants is another core species (a lentisk among the rosemary)
          const sp = n > 1 && own(e, nn, 3) < 0.25 ? pick(own(e, nn, 4)) : lead;
          if (sp.name === 'joint-pine' && JOINT_PINE_CUT && sp !== lead) { cushion(e, nn); continue; }
          const wk = n === 1 ? Math.max(0.9, 2 * R * 0.95) : Math.max(0.8, Math.min(sp.width, wl) * (0.8 + 0.4 * own(e, nn, 9)) * (1 - 0.2 * Math.max(0, edge - 0.6) / 0.4));
          const hk = H * (0.85 + 0.25 * own(e, nn, 5)) * (1 - 0.25 * edge);
          plant(e, nn, sp.name, wk, Math.max(0.25, Math.min(hk, wk * 0.8)));
        }
      }
    }
    // the rim: the small garriga plants round the clump, its outline broken into the pale ground
    const m = Math.round(2 * Math.PI * R * RIM_PER_M * (0.6 + 0.8 * own(x, z, 21)));
    for (let k = 0; k < m; k++) {
      const a = (k / Math.max(1, m)) * 6.283 + own(x, z, 23 + k) * 1.2;
      const rr = R * (0.85 + 0.45 * own(x, z, 31 + k));
      const e = x + Math.cos(a) * rr, nn = -z + Math.sin(a) * rr;
      const u = own(e, nn, 2) * RIM_SUM;
      let acc = 0, sp = RIM[0];
      for (const s of RIM) { acc += s.share; if (u < acc) { sp = s; break; } }
      // (?flora=1: round a tussock group the rim keeps half its cushions and Helichrysum and none of its carritx, the
      // group being carritx: the near cushions were two thirds of the orbit's nearest plants' blades, thinning the
      // tussocks under the budget)
      if (asTussock && (sp.name === 'carritx' || own(e, nn, 77) < TUSSOCK_RIM_DROP)) continue;
      const wk = sp.name === 'carritx' ? 0.7 + 0.6 * own(e, nn, 9) : sp.name === 'spiny-cushion' ? 0.25 + 0.55 * own(e, nn, 9) : 0.3 + 0.5 * own(e, nn, 9);
      add({ east: e, north: nn, species: sp.name, width: wk, yaw: leeYaw(windFromKit, (own(e, nn, 1) - 0.5) * 2), hue: clamp(hue * 0.5 + (own(e, nn, 11) - 0.5) * 0.6, -1, 1), value: clamp(val * 0.5 + (own(e, nn, 12) - 0.5) * 0.6, -1, 1) });
    }
  }
  return FLORA && TUSSOCK_CAP > 0 ? thinDense(records, bySpecies) : { records, bySpecies };
}

/**
 * (?flora=1, round three) Where tussock groups stand dense, thinned to TUSSOCK_CAP of the ground: his frames show
 * stone between the tussocks, never a sward, and near the eye every tussock drawn is some 3,000 blades a frame. Each
 * tussock's own share of the ground round it (its neighbours' discs within TUSSOCK_REACH m, overlaps counted twice) is
 * met by keeping it with the chance cap / share, on its own number, so a patch thins evenly and a sparse one is kept.
 */
function thinDense(records: PlantRecord[], bySpecies: Record<string, { plants: number; cover: number }>): { records: PlantRecord[]; bySpecies: Record<string, { plants: number; cover: number }> } {
  const name = CARRITX_TUSSOCK.name, R = TUSSOCK_REACH, cell = R;
  const grid = new Map<string, PlantRecord[]>();
  const key = (e: number, n: number) => `${Math.floor(e / cell)},${Math.floor(n / cell)}`;
  for (const r of records) if (r.species === name) { const k = key(r.east, r.north); (grid.get(k) ?? grid.set(k, []).get(k)!).push(r); }
  const area = Math.PI * R * R;
  const out: PlantRecord[] = [];
  const s = (bySpecies[name] ??= { plants: 0, cover: 0 });
  for (const r of records) {
    if (r.species !== name) { out.push(r); continue; }
    const ci = Math.floor(r.east / cell), cj = Math.floor(r.north / cell);
    let a = 0;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const q of grid.get(`${i},${j}`) ?? []) {
      if ((q.east - r.east) ** 2 + (q.north - r.north) ** 2 <= R * R) a += Math.PI * (q.width / 2) ** 2;
    }
    if (own(r.east, r.north, 333) < TUSSOCK_CAP / Math.max(1e-6, a / area)) out.push(r);
    else { s.plants--; s.cover -= Math.PI * (r.width / 2) ** 2; }
  }
  return { records: out, bySpecies };
}

/**
 * (?flora=1) A crown with no measured height as a group of carritx tussocks (his 357F, 1658 and 4CA frames: fountains
 * 0.6 to 1.5 m across, most near a metre, standing apart with stone between them or touching in twos and threes).
 * Thrown as darts over a circle TUSSOCK_SPREAD of the crown's radius until their discs cover TUSSOCK_FILL of it, none
 * closer to another than TUSSOCK_GAP of their two radii, so they stand in clusters with the ground between; the patch's tone from above taken
 * a third as strongly as the clumps take it (a tussock is straw and green whatever the patch's darkness).
 */
/**
 * (?flora=1, round five) A brink crown grown as his 19:10 knob: over its footprint, at 0.6 of the ground, Helichrysum
 * (0.35 to 0.7 m, half the plants), small cushions (0.25 to 0.45 m, a third) and bright rosemary (0.5 to 0.9 m, the
 * rest; value and hue lifted toward his yellow-green 147 155 41, PLANTS.md), packed without overlap.
 */
function brinkDrift(c: MaquisCrown, windFromKit: number, val: number, hue: number, add: (r: PlantRecord) => void): void {
  const { x, z } = c;
  const Rg = Math.max(1, c.r * FILL);
  const want = 0.6 * Math.PI * Rg * Rg;
  const placed: [number, number, number][] = [];
  let got = 0;
  for (let k = 0; k < 300 && got < want; k++) {
    const u = own(x, z, 1500 + k);
    const sp = u < 0.5 ? 'helichrysum' : u < 0.83 ? 'spiny-cushion' : 'rosemary';
    const w = sp === 'helichrysum' ? 0.35 + 0.35 * own(x, z, 1700 + k) : sp === 'spiny-cushion' ? 0.25 + 0.2 * own(x, z, 1700 + k) : 0.5 + 0.4 * own(x, z, 1700 + k);
    const rr = Math.max(0, Rg - w * 0.4) * Math.sqrt(own(x, z, 1900 + k));
    const a = own(x, z, 2100 + k) * 6.283;
    const e = x + Math.cos(a) * rr, nn = -z + Math.sin(a) * rr;
    if (placed.some(([pe, pn, pw]) => (pe - e) ** 2 + (pn - nn) ** 2 < (0.5 * (pw + w)) ** 2)) continue;
    placed.push([e, nn, w]);
    got += Math.PI * (w / 2) ** 2;
    const bright = sp === 'rosemary';
    add({
      east: e, north: nn, species: sp, width: w, height: bright ? Math.min(0.6, w * 0.7) : undefined,
      yaw: leeYaw(windFromKit, (own(e, nn, 1) - 0.5) * 2),
      hue: bright ? clamp(0.6 + (own(e, nn, 11) - 0.5) * 0.4, -1, 1) : clamp(hue * 0.33 + (own(e, nn, 11) - 0.5) * 0.6, -1, 1),
      value: bright ? clamp(0.6 + (own(e, nn, 12) - 0.5) * 0.4, -1, 1) : clamp(val * 0.33 + (own(e, nn, 12) - 0.5) * 0.6, -1, 1),
    });
  }
}

function tussockGroup(c: MaquisCrown, windFromKit: number, val: number, hue: number, add: (r: PlantRecord) => void): void {
  const { x, z } = c;
  const Rg = c.r * TUSSOCK_SPREAD;
  const want = TUSSOCK_FILL * Math.PI * Rg * Rg;
  const placed: [number, number, number][] = [];
  let got = 0;
  for (let k = 0; k < 400 && got < want; k++) {
    // width: 0.6 to 1.5 m, evenly (the library's 0.7 to 1.3, scaled 0.84 to 1.18 by the kit; at most near the small end
    // the same cover took a fifth more plants, each with its shade and its share of the budget)
    const w = 0.6 + 0.9 * own(x, z, 200 + k);
    const rr = Math.max(0, Rg - w * 0.35) * Math.sqrt(own(x, z, 600 + k));
    const a = own(x, z, 1000 + k) * 6.283;
    const e = x + Math.cos(a) * rr, nn = -z + Math.sin(a) * rr;
    if (placed.some(([pe, pn, pw]) => (pe - e) ** 2 + (pn - nn) ** 2 < (TUSSOCK_GAP * 0.5 * (pw + w)) ** 2)) continue;
    placed.push([e, nn, w]);
    got += Math.PI * (w / 2) ** 2;
    add({
      east: e, north: nn, species: CARRITX_TUSSOCK.name, width: w, yaw: leeYaw(windFromKit, (own(e, nn, 1) - 0.5) * 2),
      hue: clamp(hue * 0.33 + (own(e, nn, 11) - 0.5) * 0.6, -1, 1), value: clamp(val * 0.33 + (own(e, nn, 12) - 0.5) * 0.6, -1, 1),
    });
  }
}

export interface MaquisKit {
  plants: Plants;
  ready: Promise<void>;
  frame(dt: number, t: number): void;
  info: { crowns: number; records: number; bySpecies: Record<string, { plants: number; cover: number }>; placeMs: number; holdMs: number; readyAt: number };
  /** (lab) the records as placed */
  records: PlantRecord[];
  stats(): ReturnType<Plants['stats']> & { selections: number; lastMs: number; worstMs: number; tussocks?: ReturnType<Plants['stats']> & { selections: number; lastMs: number; worstMs: number } };
}

/**
 * The maquis on the cape as the kit's plants (cape-trees.ts under ?plants=kit). Held for the reveal on the kit's
 * `ready` as the heath is (australia/heath/kit.ts): the library grown in its workers, the far pictures taken, the
 * opening view's cells and far blocks laid, every near draw shown once for the compile, so nothing pops in after the
 * island appears.
 */
export function mountKitMaquis(crowns: MaquisCrown[], o: { heightAt: (x: number, z: number) => number; windTo: [number, number]; windMs: number; keep?: (x: number, z: number) => boolean; extra?: PlantRecord[] }, ctx: IslandContext, parent: THREE.Object3D): MaquisKit {
  const t0 = performance.now();
  const fromDeg = windFromDeg(o.windTo);
  const made = maquisRecords(crowns, fromDeg);
  const { bySpecies } = made;
  // (none where `keep` says no: a crown kept at the edge of the lighthouse's paving scattered its tufts and cushions on
  // the flags, the proxy walk of November 7)
  // (and any more the island adds as records: the goats' ledge's grass, goats-ledge.ts)
  const records = (o.keep ? made.records.filter((r) => o.keep!(r.east, -r.north)) : made.records).concat(o.extra ?? []);
  // (?flora=1, round two: the tussocks as their own plants, TUSSOCK_LIBRARY)
  const tussocks = FLORA && SPLIT ? records.filter((r) => r.species === CARRITX_TUSSOCK.name) : [];
  const shrubs = FLORA && SPLIT ? records.filter((r) => r.species !== CARRITX_TUSSOCK.name) : records;
  const boundsOf = (list: PlantRecord[]): [number, number, number, number] => {
    let e0 = Infinity, n0 = Infinity, e1 = -Infinity, n1 = -Infinity;
    for (const r of list) { e0 = Math.min(e0, r.east); n0 = Math.min(n0, r.north); e1 = Math.max(e1, r.east); n1 = Math.max(n1, r.north); }
    return list.length ? [e0 - 2, n0 - 2, e1 + 2, n1 + 2] : [0, 0, 0, 0];
  };
  const bounds = boundsOf(shrubs);
  const placement = placeFromRecords(shrubs, CAPE_MAQUIS_LIBRARY, bounds);
  const sd = ctx.sunDirection;
  const plants = createPlants({
    library: CAPE_MAQUIS_LIBRARY,
    placement,
    heightAt: (e, n) => o.heightAt(e, -n),
    bounds,
    wind: { speed: o.windMs, fromDeg },
    sun: [sd.x, -sd.z, sd.y],
    minPx: MAQUIS_KIT.shrubPx,
    grassPx: MAQUIS_KIT.grassPx,
    triangles: MAQUIS_KIT.triangles,
    groundShade: SHADE,
    ground: ctx, // (the shade laid on the engine's ground: kit/plants/ground-shade.ts)
    // No far cards (lab: ?maquisFar=1 brings them back). With them, from the sea at 2 to 20 m the clifftops' maquis
    // went: the cards' cut rises where the sight line grazes the ground (materials.ts grazeCut) and the eye there is
    // below every foot; under the cut by hand (cuts.minPx 0.19) they came back as cards seen edge-on, straight-edged.
    // Every plant drawn as itself, thinned by the budget, the clifftops keep their plants, and the orbit is 2 draws
    // where the cards' static blocks were some 270 (orbit: 21,000 plants, 296,000 triangles, a selection 2 ms).
    far: _q.get('maquisFar') === '1',
  });
  plants.object.name = 'cape maquis (kit)';
  parent.add(plants.object);
  ctx.onDispose(() => plants.dispose());
  // (?flora=1, round two) the tussocks: their own budget (TUSSOCK_TRIS), their own far cards, the same light and shade
  const tBounds = boundsOf(tussocks);
  const tufts = tussocks.length ? createPlants({
    library: TUSSOCK_LIBRARY,
    placement: placeFromRecords(tussocks, TUSSOCK_LIBRARY, tBounds),
    heightAt: (e, n) => o.heightAt(e, -n),
    bounds: tBounds,
    wind: { speed: o.windMs, fromDeg },
    sun: [sd.x, -sd.z, sd.y],
    minPx: MAQUIS_KIT.shrubPx,
    grassPx: TUSSOCK_PX,
    triangles: maxDetail(_q) ? 10_000_000 : TUSSOCK_TRIS,
    groundShade: TUSSOCK_SHADE,
    ground: ctx,
    far: TUSSOCK_FAR,
    grazeCut: TUSSOCK_GRAZE,
  }) : null;
  if (tufts) {
    tufts.object.name = 'cape tussocks (kit)';
    parent.add(tufts.object);
    ctx.onDispose(() => tufts.dispose());
  }
  const placeMs = performance.now() - t0;
  const info = { crowns: crowns.length, records: records.length, bySpecies, placeMs, holdMs: 0, readyAt: 0 };

  const camera = ctx.camera as PerspectiveCamera;
  // THE DETAIL RUNGS (governor.ts): the rung the driver's next selection is made for (RUNG_TIMES, RUNG_TRIS)
  let rung = ctx.governor.detail;
  ctx.onDispose(ctx.governor.onDetail((level) => { rung = level; }));
  const drive = driver(plants, camera, ctx.detailMax, () => rung);
  ctx.onDispose(ctx.pending(() => plants.stats().pending));
  const driveT = tufts ? driver(tufts, camera, ctx.detailMax, () => rung, TUSSOCK_TRIS, TUSSOCK_DETAIL) : null;
  if (tufts) ctx.onDispose(ctx.pending(() => tufts.stats().pending));
  if (ctx.detailMax) ctx.lifted(`sand to sea maquis: chosen as if the picture were ${DETAIL * MAX_TIMES}x as tall, every frame, within ${MAQUIS_KIT.triangles / 1e6}M triangles (was ${DETAIL}x, on rest or 400 ms, within 1M)`);
  const ready = (tufts ? Promise.all([plants.ready, tufts.ready]) : plants.ready).then(async () => {
    const t1 = performance.now();
    info.readyAt = t1;
    plants.prime(ctx.renderer as unknown as Parameters<Plants['prime']>[0]);
    ctx.rig.frameTop = ctx.frame.top;
    ctx.rig.update(0);
    camera.updateMatrixWorld();
    const px = Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
    for (const p of tufts ? [plants, tufts] : [plants]) {
      if (p !== plants) p.prime(ctx.renderer as unknown as Parameters<Plants['prime']>[0]);
      for (let i = 0; i < 600; i++) {
        p.update(0, 0, camera, px);
        if (p.stats().pending === 0) break;
        await new Promise((r) => setTimeout(r, 0));
      }
      p.forCompile();
    }
    info.holdMs = performance.now() - t1;
  });
  ctx.hold(ready);
  const sun = new Vector3().copy(sd);
  // The shade's light (as the pines': mountKitPines, and the bend's trees): in a plant's shadow the ground keeps the
  // sky's fill and loses the key, the key's share of the two at most a half; under a crown 0.78 of the open sky. The
  // kit's own (0.75 of the light lost, 0.45 under the crown) made every clump's shade near black, and where a low
  // evening sun stretches a tall mound's square out over a road cut it stood in the air as a dark smudge on the walls.
  const share = () => {
    const key = ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity * Math.max(0.05, sun.y));
    const fill = ctx.fill.color.clone().multiplyScalar(ctx.fill.intensity);
    const s = (k: 'r' | 'g' | 'b'): number => SHADE_K * Math.min(0.5, key[k] / Math.max(1e-6, key[k] + fill[k]));
    plants.uniforms.sunShare.value.set(s('r'), s('g'), s('b'));
    tufts?.uniforms.sunShare.value.set(s('r'), s('g'), s('b'));
  };
  share();
  plants.uniforms.underCrown.value = UNDER_CROWN;
  if (tufts) tufts.uniforms.underCrown.value = UNDER_CROWN;
  return {
    plants,
    ready,
    info,
    records,
    frame(dt, t) {
      if (!sun.equals(ctx.sunDirection)) { sun.copy(ctx.sunDirection); plants.setSun(sun.x, -sun.z, sun.y); tufts?.setSun(sun.x, -sun.z, sun.y); share(); }
      drive.frame(dt, t);
      // (the selection is made for a lens 1.25 wider: the draws keep the plants in the camera's own view)
      plants.cull(camera);
      if (tufts) { driveT!.frame(dt, t); tufts.cull(camera); }
    },
    stats: () => ({ ...plants.stats(), ...drive.stats(), ...(tufts ? { tussocks: { ...tufts.stats(), ...driveT!.stats() } } : {}) }),
  };
}

/**
 * When to ask the kit for a new selection (the heath's driver, australia/heath/kit.ts, which is not exported): while
 * it fills, once the camera has rested 160 ms, or every 400 ms while it travels far; each selection made for a view a
 * quarter wider than the camera's, so a turn shows plants already chosen. A change of the detail rung (`rung`) is a
 * selection owed, as a move is: made once the camera rests (at once if it is resting), or on the 400 ms while it travels.
 */
function driver(plants: Plants, camera: PerspectiveCamera, max = false, rung: () => number = () => 0, triangles = MAQUIS_KIT.triangles, detail = DETAIL): { frame: (dt: number, t: number) => void; stats: () => { selections: number; lastMs: number; worstMs: number } } {
  const WIDE = 1.25;
  const lens = new (camera.constructor as new () => PerspectiveCamera)();
  let seen: number[] = [];
  const at = new Vector3(), atC = new Vector3(NaN, NaN, NaN), fwd = new Vector3(), fwdC = new Vector3();
  let fovC = 0, aspC = 0, moved = 0, chosen = -1e9, stale = true, selections = 0, lastMs = 0, worstMs = 0, rungC = max ? 0 : rung();
  const RAD = Math.PI / 180;
  const frame = (dt: number, t: number): void => {
    plants.uniforms.time.value = t;
    const now = performance.now();
    const m = camera.matrixWorld.elements;
    if (seen.length !== 16 || m.some((v, i) => v !== seen[i])) { seen = Array.from(m); moved = now; stale = true; }
    if (camera.fov !== fovC || camera.aspect !== aspC) stale = true;
    // (THE DETAIL RUNGS: max detail keeps its own)
    const r = max ? 0 : rung();
    if (r !== rungC) { rungC = r; stale = true; }
    const st = plants.stats();
    if (!st.ready) return;
    const filling = st.pending > 0 || selections === 0;
    // (MAX DETAIL: on every frame the camera has moved in; a capture's stepped clock never rests)
    let due = filling || (max && stale);
    if (!due && stale) {
      at.setFromMatrixPosition(camera.matrixWorld);
      fwd.set(-m[8], -m[9], -m[10]);
      const far = at.distanceTo(atC) > 0.05 * Math.max(20, at.length()) || fwd.dot(fwdC) < Math.cos(4 * RAD) || camera.fov !== fovC || camera.aspect !== aspC;
      due = now - moved > 160 || (far && now - chosen > 400);
    }
    if (!due) return;
    lens.projectionMatrix.copy(camera.projectionMatrix);
    lens.projectionMatrix.elements[0] /= WIDE;
    lens.projectionMatrix.elements[5] /= WIDE;
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    lens.matrixAutoUpdate = false;
    lens.matrix.copy(camera.matrixWorld);
    lens.matrixWorld.copy(camera.matrixWorld);
    // THE DETAIL RUNGS (governor.ts): 1.5x as tall again and 1.5M at rung 1, 2x and 2.5M at 2 (was 1x, 1M at 0)
    plants.debug.detail = WIDE * detail * (max ? MAX_TIMES : RUNG_TIMES[rungC] ?? 1);
    if (!max) plants.budget.triangles = Math.round(triangles * (RUNG_TRIS[rungC] ?? 1));
    const t0 = performance.now();
    plants.update(dt, t, lens as Camera);
    lastMs = performance.now() - t0;
    if (!filling && lastMs > worstMs) worstMs = lastMs;
    selections++;
    chosen = now;
    atC.setFromMatrixPosition(camera.matrixWorld);
    fwdC.set(-m[8], -m[9], -m[10]);
    fovC = camera.fov;
    aspC = camera.aspect;
    stale = false;
  };
  return { frame, stats: () => ({ selections, lastMs, worstMs }) };
}
