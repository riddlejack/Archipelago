// Australia: the Twelve Apostles coast from the Victorian Coastal DEM 2021 (State of Victoria, DEECA; CC BY 4.0),
// land and seabed measured in one survey (2007 land LiDAR, 2008-09 bathymetric LiDAR), baked at 0.5 m by
// pipeline/island_australia.py: the slumped cliffs and stacks sculpted back into walls, each stack's interpolated
// skirt cut back to a narrow ledge at mid-tide, the bed otherwise as measured with drawn ripples and gutters under
// 0.3 m (heights.json's `stand_ins` says what is measured and what is drawn). Under the sun of the room's cover
// photograph, 17 March 2026 at 03:21:33 UTC (2:21 pm in Victoria): azimuth 341.6, altitude 51.3.
//
// Step 2: the ground. Colours are read from the cover photograph (australia-20260317-003): the sunlit sand
// 245,209,178, sand in the cliff's shadow 80,75,82, the cliff's gold body 160,118,80 under a dark brown cap
// 75,60,52, the stacks 112,100,91, the heath 83,87,54 to 111,108,78 with brown ground 128,112,104. The tints
// below are albedos chosen so that the island comes out near those values under this sun, the drawn sky, the
// neutral tone curve and an exposure of 1.5 (measured at the lookout: sunlit sand 232,201,172, sand in the
// cliff's shadow 76,76,88).
//
// Where he stood (pipeline/australia_vantage/solve.json): GDA94 -38.664013, 143.104053, the eye 49.87 m AHD, 1.45 m
// over the survey's clifftop; on the lookout cut x 361.55, z -116.76 (arrival.ts VANTAGE).
//
// Two sets for Jack to choose between, by address:
//   ?set=a (default)  scanned: bedded strata on the walls, heath from the air
//   ?set=b            smoother: pale worn rock with drawn beds only, a close leafy ground
// (the sand is the same in both since round two: see the sand, below)
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import { cameraPosition, clamp, dot, exp, float, length, max, min, mix, normalize, smoothstep, sqrt, texture, vec3 } from 'three/tsl';
import type { CameraCollider, GroundInputs, GroundLayer, GroundSpec, IslandContext, IslandDef, TslNode } from '../types';
import metaLookout from './lookout/heights.json';
import binLookout from './lookout/heights.bin?url';
import metaNear from './near/heights.json';
import binNear from './near/heights.bin?url';
import { descent } from './arrival';
import surveyLookout from './lookout/stacks.json';
import surveyNear from './near/stacks.json';
import { build as buildStacks, colliders as stackColliders, stackKitReady } from './stacks';
import { build as buildRubble, colliders as rubbleColliders } from './rubble';
import { build as buildCliff, collidersFor as cliffCollidersFor, colliders as cliffColliders, rockReady as cliffRockReady } from './cliff';
import { apronFloor, build as buildHeath, standCover } from './heath';
import { apronShown } from './heath/kit';
import { CLOSED_FROM } from './heath/field';
import { build as buildGull } from './gull';
import { build as buildLookout, footprint as lookoutFootprint } from './lookout';
import { buildVisit } from './lookout-visit';
import { water } from './water';
import { SHAPE_HEIGHTS_URL, WALLSHAPE_HEIGHTS } from './wallshape';
import { SANDSHADE, shadeCells, shadeSand } from './sandshade';
import { makeShore, makeSwashLines, sandRelief, wetSandMask, makeSandShade, farSand, SAND_R3, WET_OFF, makeWetness, lowSand, GRAZE_TILE, GRAZE_CONTRAST, GRAZE_RELIEF, SAND017, makeSubmerged } from './sand';

/**
 * Which ground is the mainland (red): 255 where ground above 6 m is joined to the slab's far edge, 0 on the stacks
 * and the low ground. The heath grows on the mainland's top only; a stack's crown is bare rock.
 * Green (round five, builder stand): the heath's stand, metres of crown over the ground (heath.ts standCover) at
 * COVER_FULL to 255, filled once the heath has grown (build, below); 0 until then.
 * Blue (November 6, the lookout): the clifftop's paths, their coverage (lookout.ts footprint: OSM's ways at their
 * widths, the verges soft), for the path layer below; 0 off the lookout cut. Alpha (?apron=1, November 19): the
 * back-beach green's floor (THE GREEN'S FLOOR, below); 0 without the switch. One texture for all four:
 * the ground's fragment stage is at WebGPU's sixteen sampled textures.
 */
const mainlands = new WeakMap<IslandContext, DataTexture>();
/** islands whose mainland texture carries the sand's shade (sandshade.ts, lab ?sandshade=1) */
const shadeOn = new WeakSet<IslandContext>();
const COVER_FULL = 2;
function mainlandTexture(ctx: IslandContext): DataTexture {
  const hf = ctx.heightfield!;
  const { nx, nz, y } = hf;
  const mask = new Uint8Array(nx * nz);
  const stack: number[] = [];
  for (let i = 0; i < nx; i++) if (y[i] > 6) { mask[i] = 255; stack.push(i); }
  while (stack.length) {
    const k = stack.pop()!;
    const i = k % nx;
    const j = (k - i) / nx;
    if (i > 0 && !mask[k - 1] && y[k - 1] > 6) { mask[k - 1] = 255; stack.push(k - 1); }
    if (i < nx - 1 && !mask[k + 1] && y[k + 1] > 6) { mask[k + 1] = 255; stack.push(k + 1); }
    if (j > 0 && !mask[k - nx] && y[k - nx] > 6) { mask[k - nx] = 255; stack.push(k - nx); }
    if (j < nz - 1 && !mask[k + nx] && y[k + nx] > 6) { mask[k + nx] = 255; stack.push(k + nx); }
  }
  const rgba = new Uint8Array(nx * nz * 4);
  const paths = lookoutFootprint(ctx)?.paths;
  for (let k = 0; k < mask.length; k++) {
    rgba[4 * k] = mask[k];
    if (paths) rgba[4 * k + 2] = paths[k];
  }
  // (lab ?sandshade=1, parked) the sand in the cliff's shadow (sandshade.ts), in the blue off the mainland
  if (SANDSHADE(ctx)) {
    const sh = shadeCells(ctx, mask);
    if (sh) {
      for (let k = 0; k < mask.length; k++) if (!mask[k] && sh.data[k]) rgba[4 * k + 2] = sh.data[k];
      shadeOn.add(ctx);
      (window as unknown as { __sandshade: unknown }).__sandshade = { ms: sh.ms };
    }
  }
  const t = new DataTexture(rgba, nx, nz, RGBAFormat, UnsignedByteType);
  t.name = 'australia mainland';
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  mainlands.set(ctx, t);
  ctx.onDispose(() => t.dispose());
  return t;
}
/** The heath's stand into the mainland texture's green, once the heath has grown. */
function fillStand(ctx: IslandContext): void {
  const t = mainlands.get(ctx), cover = standCover(ctx);
  if (!t || !cover) return;
  const rgba = t.image.data as Uint8Array;
  for (let k = 0; k < cover.length; k++) rgba[4 * k + 1] = Math.min(255, Math.round((cover[k] / COVER_FULL) * 255));
  // (?apron=1: the green's floor into alpha, its amount and its litter in one byte: 0.5 x floor x (1 + litter), so
  // the shader reads the floor as min(1, 2a) and the litter as 2a - 1, exact where the floor is whole, near at its edge)
  const floor = apronFloor(ctx);
  if (floor) {
    const at = qnum(ctx, 'apronFloorAt', ctx.query.get('apronGrowth') !== '0' ? APRON_FLOOR_AT_GROWTH : APRON_FLOOR_AT);
    for (let k = 0; k < floor.cover.length; k++) {
      const c = floor.cover[k];
      if (c <= 0) continue;
      const x = Math.min(1, Math.max(0, (c - at[0]) / (at[1] - at[0])));
      const f = x * x * (3 - 2 * x);
      rgba[4 * k + 3] = Math.round(255 * 0.5 * f * (1 + floor.litter[k]));
    }
  }
  t.needsUpdate = true;
}
function qnum(ctx: IslandContext, k: string, d: number[]): number[] {
  const v = (ctx.query.get(k) ?? '').split(',').map(Number);
  return ctx.query.has(k) && v.length === d.length && v.every(Number.isFinite) ? v : d;
}

/**
 * THE GREEN'S FLOOR (?apron=1, round two; the closed heath's floor, November 6, is the pattern). Under his back-beach
 * sward the sand does not show between the tussocks: from his spot it is one soft straw-green cover with sand in
 * patches, and in the wall's shadow a closed dark mass. The beach drew bright sand between the drawn tussocks, so they
 * read as tufts on sand. Where the green's plants stand (heath.ts apronFloor: their crowns' share of the ground,
 * blurred over about 1.5 m, from APRON_FLOOR_AT[0] to [1]), the sand's albedo is taken toward APRON_THATCH times
 * itself, a straw, and where the scrub or the shaded plants stand toward APRON_LITTER times itself, a dark leaf
 * litter, APRON_FLOOR_MIX of the way, the sand's own grain kept. The tints are the measured colours over the sand's
 * as drawn at his spot, in linear light: his lit sward (174, 148, 80) over the lit sand there (210, 191, 164); his
 * shaded scrub (21, 26, 28) over the shaded sand (95, 104, 109), taken a little lighter, as the scrub's own crowns
 * close most of it. (With ?apronDrawn=0.5, heath.ts, more floor shows: thatch 0.61, 0.53, 0.19 and litter 0.075, 0.065,
 * 0.062 hold round two's sward there.) Lab: ?apronFloor=0 leaves it out, ?apronThatch= and ?apronLitter= three numbers,
 * ?apronFloorAt=a,b, ?apronFloorMix=.
 */
const APRON_FLOOR_AT: [number, number] = [0.04, 0.25];
const APRON_THATCH = [0.66, 0.57, 0.21];
const APRON_LITTER = [0.065, 0.065, 0.07];
const APRON_FLOOR_MIX = 0.95;
/**
 * (the plants lane, round two) Where the green's own kit plants are not drawn (heath/kit.ts APRON_FAR, 80 m: his spot
 * is 87 m off), the floor is all there is of the green, and the tints above, set under the drawn plants, read wrong
 * alone: under the scrub the litter showed the sky's blue in the shade, (17, 32, 44) against his (21, 26, 28) and
 * round two's (20, 29, 31) with the scrub drawn; the thatch a little blue, and the tussocks' heads over the edge gone.
 * There the floor takes APRON_THATCH_FAR and APRON_LITTER_FAR, and its edge is drawn APRON_FAR_GAIN times fuller (the
 * plants stood over it), by heath/kit.ts apronShown (1 while they are drawn). Lab: ?apronThatchFar=, ?apronLitterFar=
 * three numbers, ?apronFarGain=.
 */
const APRON_THATCH_FAR = [0.7, 0.575, 0.15];
const APRON_LITTER_FAR = [0.108, 0.0425, 0.008];
const APRON_FAR_GAIN = 1.6;
/**
 * THE GREEN AS GROWTH (?apron=1, the proxy fixes, November 20). Seen from the rim, the sea, the start and Enter's
 * flight the floor above was a flat mustard oval with a hard outline and, in the cliff's shadow, a black puddle: from
 * the rim (192, 156, 75) lit, p20 to p80 only (167, 134, 64) to (204, 167, 83), and (22, 15, 21) in the shade. His
 * lower right (cover 003, u 1800 to 2600, v 2026 to 2133) is straw with darker olive clumps through it, p20 (112, 99,
 * 39) to p80 (198, 170, 105) about a mean of (157, 137, 71); in the shade a closed dark green scrub, (20, 23, 25), p80
 * (37, 40, 40), its crowns lighter than its gaps; and its edge a line of tussocks spilling onto the sand (SHAPE-FULLRES
 * section 6). So, on the island's own world noise (2.5 and 11 m, which the ground reads already):
 *   - the straw's tint goes from `dark` (darker and greener) to `light` times itself in clumps of a few metres, about
 *     a mean of 1, so his spot's mean holds;
 *   - the scrub's from `crown[0]` in its gaps to `crown[1]` on its crowns, and APRON_LITTER_GROWTH's tint is a dark
 *     green, not APRON_LITTER_FAR's black-brown;
 *   - the edge is ragged: the floor's share times `edge[3]`, plus the noise times `edge[2]`, through `edge[0]` to
 *     `edge[1]`, so the outline breaks into clumps over its last metres and the inside stays whole; and the floor's
 *     raster is blurred wider (heath.ts APRON_FLOOR_BLUR), so those metres are a few, not one. The noise counts only
 *     where the floor is (its share over 0 to 0.3): unscaled it threw olive and straw blotches over the open sand.
 * Lab: ?apronGrowth=0 the floor as before; ?apronDark=, ?apronLight= three numbers, ?apronCrown= two, ?apronEdge= four.
 */
const APRON_CLUMP = { dark: [0.5, 0.6, 0.5], light: [1.36, 1.26, 1.5], crown: [0.55, 1.6], edge: [0.15, 0.85, 0.9, 1.25] };
/** (and the floor's share from the raster's cover over a wider span than APRON_FLOOR_AT, so its last metres thin out) */
const APRON_FLOOR_AT_GROWTH: [number, number] = [0.01, 0.3];
const APRON_LITTER_GROWTH = [0.1, 0.075, 0.03];

/**
 * THE STAND SEEN LOW (round five, builder stand; heath.ts standCover says why). After Wyoming's creek ground (creek.ts,
 * "the stand seen low"): a stand of shrubs hides the soil behind each crown along the sight line, so of the soil in a
 * gap only exp(-cover x height x cot(graze)) is seen and the rest is the heath's own body; the drawn plants and their
 * far cards stand in front of both. The graze is the sight line's against the ground's own normal (the lookout's
 * promontory rises away from an eye level with the cliff).
 *   - From STAND_REF of the graze's sine up (0.4, 24 degrees: the ladder's 30-degree row keeps its colour, the
 *     clifftop's own undulation tilting parts of a 30-degree view to 25) the plants as drawn are the heath as it is
 *     (his review 5: far better up close), so the stand hides only what the canopy closes beyond that view:
 *     exp(-K x coverH x (cot(graze) - cot(ref))). K (8, set on pose 12 and the ladder): the drawn crowns are porous
 *     and smaller than their records, and the field thinner than his heath at the brink (0.2 to 0.5 m of crown on
 *     the lookout's promontory, against his cover's closed canopy), so each drawn metre of crown stands for K.
 *   - It fades in as a pixel's short axis grows from STAND_FOOT[0] to STAND_FOOT[1] metres (about 55 to 135 m off at
 *     2x, 27 to 67 m at 1x), so the gaps between the near plants stay as they are.
 * The body: his cover's clifftop heath (australia-20260317-003, the top right, seen low from the lookout): its
 * greenish pixels' darker third is 70,72,48 sRGB and its median 125,125,82. STAND_BODY is two albedos, the shaded
 * body's and its lit tops', mixed in lumps of a few metres, set so that the stand comes out at his darker third
 * (measured at pose 12, 160 m off, headless at device pixels: where the stand takes most of the soil, median 76,75,53;
 * the cards and the plants drawn in front bring the lit tops).
 * Lab: ?stand=0 none; ?standK=, ?standRef= (a sine), ?standFoot=a,b, ?standBody= (six numbers); ?standDebug its share.
 */
const STAND_BODY = [0.07, 0.07, 0.022, 0.16, 0.155, 0.055];
const STAND_REF = 0.4;
const STAND_FOOT = [0.012, 0.03];
const STAND_K = 8;
/** the heights (m) over which the heath layer's ground comes in (its `height`), which the stand keeps to */
const HEATH_FROM: [number, number] = [9, 13];
/**
 * THE FLOOR UNDER THE CLOSED HEATH (November 6, builder australia-polish-heath; heath/field.ts THE CLOSED HEATH). Where
 * the heath stands thick the ground between its crowns is not the red-brown soil of the tracks and the cap's slope:
 * it is the canopy's own floor, leaf litter, fallen twigs and the shade of the crowns round it, grey-brown, darker and
 * greener than the soil (his 010's foreground: no soil in the gaps of the beard-heath and daisy-bush, only their dark
 * grey-brown inside). From 60 m up and from straight above, the gaps the drawn crowns leave in a drift were flecks of
 * the soil's red (157,138,116 lit) through a green canopy. So where the stand's raster (the mainland texture's green:
 * metres of crown, blurred over about 2 m; heath.ts standCover) says a drift stands, LITTER[0] to LITTER[1] metres of
 * crown, the soil's albedo is taken toward LITTER_TINT times itself (its own grain kept), LITTER_MIX of the way.
 * The open between the drifts is tussock grass, and the ground of a tussock grassland is its own thatch, dead blades
 * and straw over the soil, not the soil: where the raster says grass stands (THATCH[0] to THATCH[1] metres of crown,
 * about a tuft every half metre) the soil is first taken toward THATCH_TINT, a grey straw. Bare soil stays where
 * nothing grows: the brink's slip scallops, the bare patches, the tracks, the cap's slope where the field leaves it
 * open, and the paths' verges. Only with the closed heath (?heath=open has the soil everywhere, as before); lab:
 * ?litter=0 neither, ?litter=nothatch the litter alone, ?litterTint= and ?thatchTint= three numbers, ?litterAt=a,b,
 * ?thatchAt=a,b.
 */
const LITTER: [number, number] = [0.35, 1.1];
const LITTER_TINT = [0.34, 0.45, 0.56];
const LITTER_MIX = 0.9;
const THATCH: [number, number] = [0.05, 0.22];
const THATCH_TINT = [0.78, 1.12, 1.2];
const THATCH_MIX = 0.85;

function surface(ctx: IslandContext): GroundSpec {
  const b = ctx.query.get('set') === 'b';
  const mainland = mainlandTexture(ctx);
  // (one read of the mask for each ground the material asks about, shared by the rock's mask, the heath's and the stand)
  const reads = new WeakMap<GroundInputs, TslNode>();
  const mainlandAt = (g: GroundInputs): TslNode => {
    let n = reads.get(g);
    if (!n) reads.set(g, (n = texture(mainland, g.uv)));
    return n;
  };
  const onMainland = (g: GroundInputs): TslNode => mainlandAt(g).r;
  const standOff = ctx.query.get('stand') === '0';
  const walk = lookoutFootprint(ctx) !== null;
  const qn = (k: string, d: number[]): number[] => {
    const v = (ctx.query.get(k) ?? '').split(',').map(Number);
    return ctx.query.has(k) && v.length === d.length && v.every(Number.isFinite) ? v : d;
  };
  const [standK] = qn('standK', [STAND_K]);
  const [standRef] = qn('standRef', [STAND_REF]);
  const sBody = qn('standBody', STAND_BODY);
  const sFoot = qn('standFoot', STAND_FOOT);
  const standDebug = ctx.query.has('standDebug');
  const heathQ = ctx.query.get('heath') ?? 'kit';
  const litterOn = ctx.query.get('litter') !== '0' && heathQ !== 'open' && heathQ !== 'old' && heathQ !== '0';
  const lTint = qn('litterTint', LITTER_TINT);
  const lAt = qn('litterAt', LITTER);
  const tTint = qn('thatchTint', THATCH_TINT);
  const tAt = qn('thatchAt', THATCH);
  const thatchOn = ctx.query.get('litter') !== 'nothatch';
  const apronOn = ctx.query.get('apron') === '1' && ctx.query.get('apronFloor') !== '0';
  const aThatch = qn('apronThatch', APRON_THATCH);
  const aLitter = qn('apronLitter', APRON_LITTER);
  const [aMix] = qn('apronFloorMix', [APRON_FLOOR_MIX]);
  const aThatchFar = qn('apronThatchFar', APRON_THATCH_FAR);
  const aGrowth = ctx.query.get('apronGrowth') !== '0';
  const aLitterFar = qn('apronLitterFar', aGrowth ? APRON_LITTER_GROWTH : APRON_LITTER_FAR);
  const [aFarGain] = qn('apronFarGain', [APRON_FAR_GAIN]);
  const aDark = qn('apronDark', APRON_CLUMP.dark);
  const aLight = qn('apronLight', APRON_CLUMP.light);
  const aCrown = qn('apronCrown', APRON_CLUMP.crown);
  const aEdge = qn('apronEdge', APRON_CLUMP.edge);
  /** the back-beach green's floor (THE GREEN'S FLOOR, above), from the mainland texture's alpha; its far tints where
   *  the green's plants are not drawn (APRON_THATCH_FAR, above) */
  const apronGround = (g: GroundInputs, albedo: TslNode): TslNode => {
    const a = mainlandAt(g).a;
    const shown = apronShown(ctx) as unknown as TslNode;
    const floor = clamp(a.mul(2).mul(mix(float(aFarGain), float(1), shown)), 0, 1);
    const litterK = clamp(a.mul(2).sub(1), 0, 1);
    const thatch = mix(vec3(aThatchFar[0], aThatchFar[1], aThatchFar[2]), vec3(aThatch[0], aThatch[1], aThatch[2]), shown);
    const litterT = mix(vec3(aLitterFar[0], aLitterFar[1], aLitterFar[2]), vec3(aLitter[0], aLitter[1], aLitter[2]), shown);
    if (!aGrowth) return mix(albedo, albedo.mul(mix(thatch, litterT, litterK)), floor.mul(aMix));
    // THE GREEN AS GROWTH (APRON_CLUMP, above): clumps of darker, greener grass among the straw, crowns and gaps in the
    // scrub, and a ragged edge (the island's own world noise, read already by the stand and the steep rule)
    const n = g.noise(2.5), n2 = g.noise(11);
    const clump = smoothstep(0.12, 0.88, n.g.mul(0.65).add(n2.r.mul(0.35)));
    const crowns = smoothstep(0.3, 0.7, n.b.mul(0.7).add(n2.a.mul(0.3)));
    const thatchG = thatch.mul(mix(vec3(aDark[0], aDark[1], aDark[2]), vec3(aLight[0], aLight[1], aLight[2]), clump));
    const litterG = litterT.mul(mix(float(aCrown[0]), float(aCrown[1]), crowns));
    // (the noise only where the floor is: off it, the sand stays sand)
    const edge = smoothstep(aEdge[0], aEdge[1], floor.mul(aEdge[3]).add(n.a.sub(0.5).mul(aEdge[2]).mul(smoothstep(0, 0.3, floor))));
    return mix(albedo, albedo.mul(mix(thatchG, litterG, litterK)), edge.mul(aMix));
  };
  /** the closed heath's floor (THE FLOOR UNDER THE CLOSED HEATH, above): the soil, the grass's thatch, the shrubs' litter */
  const litter = (g: GroundInputs, albedo: TslNode): TslNode => {
    const c = mainlandAt(g).g;
    // (the clifftop only, as the closed heath itself: heath/field.ts CLOSED_FROM; the terraces at the cliff's foot keep their soil)
    let on = onMainland(g).mul(smoothstep(CLOSED_FROM[0], CLOSED_FROM[1], g.height));
    if (walk) on = on.mul(float(1).sub(mainlandAt(g).b));
    const grass = thatchOn ? mix(albedo, albedo.mul(vec3(tTint[0], tTint[1], tTint[2])), smoothstep(tAt[0] / COVER_FULL, tAt[1] / COVER_FULL, c).mul(on).mul(THATCH_MIX)) : albedo;
    return mix(grass, albedo.mul(vec3(lTint[0], lTint[1], lTint[2])), smoothstep(lAt[0] / COVER_FULL, lAt[1] / COVER_FULL, c).mul(on).mul(LITTER_MIX));
  };
  const stand = (g: GroundInputs, albedo: TslNode, pixel: { dx: TslNode; dy: TslNode; foot: TslNode }): TslNode => {
    // (on the heath layer's ground: the mainland over its height ramp, below; not the sand at the cliff's foot; and
    // not on the lookout's paths, where nothing grows: lookout.ts)
    let coverH = mainlandAt(g).g.mul(COVER_FULL * standK).mul(onMainland(g)).mul(smoothstep(HEATH_FROM[0], HEATH_FROM[1], g.height));
    if (walk) coverH = coverH.mul(float(1).sub(mainlandAt(g).b));
    const sinG = clamp(dot(normalize(cameraPosition.sub(g.position)), g.normal), 0, 1);
    const cotG = sqrt(max(float(1).sub(sinG.mul(sinG)), 0)).div(max(sinG, 0.02));
    const cotRef = Math.sqrt(1 - standRef * standRef) / standRef;
    const hidden = float(1).sub(exp(coverH.mul(max(cotG.sub(cotRef), 0)).negate()));
    const far = smoothstep(sFoot[0], sFoot[1], min(length(pixel.dx), length(pixel.dy)));
    // the canopy seen low: its shaded body and its lit tops in lumps of a few metres (the noise's 2.5 m rung)
    const lump = smoothstep(0.35, 0.75, g.noise(2.5).g.mul(0.75).add(g.noise(11).b.mul(0.25)));
    const body = mix(vec3(sBody[0], sBody[1], sBody[2]), vec3(sBody[3], sBody[4], sBody[5]), lump);
    // (lab: ?standDebug shows the share the stand takes, red)
    if (standDebug) return vec3(hidden.mul(far), 0, 0);
    return mix(albedo, body, hidden.mul(far).mul(0.92));
  };

  // The sea's memory on the beach (the manual, WATER: foamAt(xz).y is 1 while water covers a cell and exp(-t / 45)
  // t seconds after it has gone). x: the film, the first few seconds after the water has left (the memory over
  // 0.86 to 0.975: about 1 to 6 s), under no more than a few centimetres of water. y: the wet band, wetted in the
  // last minute or so (round three: its top edge crisp, the memory over 0.25 to 0.33, about 50 to 60 s). The band is
  // the memory dilated a little: read up the slope by 1.2 to 3.8 m (noise of 11 m makes its top scalloped), across it
  // by 2.2 m and down it by 1.6 m, so small dry islands inside the band close and nothing far above the swash's reach
  // darkens. Read once for each ground the material asks about (the wet layer's mask, the wetness and the relief
  // share it), and only near the sea's level: the loads are in a branch, the result a variable made before it.
  // (sand.ts, makeShore)
  // ?sand=r2: round two's sand (the drifts only, the band's soft edge), for comparing
  const r2 = ctx.query.get('sand') === 'r2';
  const shore = makeShore(ctx, r2);
  const lines = makeSwashLines(ctx, water.level);
  // the ripples' statistics on the sun's light (sand.ts); round two's sand has none
  const shade = r2 ? null : makeSandShade(ctx, shore);
  // The scan's larger scale (round four, the ladder's 8.6 m): not as the beach's own coarse scale, which the engine
  // fades out but never in, so it shows from the closest view on, and close up its 4 mm texels are grey grit and
  // centimetre flecks over his soft grains (measured). It is a second dry-sand layer instead, the same set at 8.6 m,
  // handed the sand from the beach's own 2 m as that fades (sand.ts, farSand: over 1.5 to 4 cm a pixel), and fading
  // itself by 20 cm a pixel (the engine's 48 texels), a quarter of it left at his vantage. Both read the one set: no
  // texture slot. No 37 m scale: the scan's shell flecks become pebbles there, a grit over his smooth beach from
  // the lookout (measured: the dry band's spread 0.9 to 2.7 levels). ?sand=r3: none.
  const coarse = 0;

  // The sand (round two, item 5; both sets). His beach from the lookout is smooth, peach and soft, with no ripple
  // pattern at the distances he sees it from, and a wide band of darker, warmer wet sand behind the swash (the
  // cover: dry 244,208,179, wet 183,138,117; close, his gull frame -001: soft loose grains). So no aerial set: a
  // close CC0 set for the grains, which fades into its mean by a few centimetres a pixel, under soft drifts drawn
  // as relief (below); the wet band its own layer of the same grains, where the sea's memory says the swash has
  // been (one set for the three sand layers: the ground's fragment stage is at WebGPU's 16 sampled textures). Albedos in linear light under the sky dome (exposure.mjs: his sunlit sand asks
  // x1.73 of round one's; the dry sand is held at an albedo of 1 in red, the rest is the photograph's warm balance).
  // The seabed is sand that is always wet: the wet band's colour, seen through the water. (Round seven: under the
  // still waterline it comes to a paler, greyer sand, his photograph 017's: sand.ts makeSubmerged, ?sand017=0 without.)
  const seabed: GroundLayer = {
    name: 'seabed',
    texture: 'sand_03',
    arm: false,
    tile: 2,
    coarse: 4.3,
    relief: 0.5,
    contrast: 0.6,
    roughness: 0.9,
    tint: 0xc49376,
    tone: 0.08,
    wet: { darken: 1, roughness: 0.9 },
    rind: { depth: 2.6, tint: 0xb39c7c },
  };
  // The dry sand has no second colour (round five, builder sandfar2; his review 5: from the beach, the distance still looked coarse and low-res). Its patches (the engine's drift: tens of metres across, their edges
  // broken at a few metres and at one; 0xf6cfa2, 8 to 16% under the tint in linear light) were the soft blotches of
  // the dry sand seen from the beach: with the dry sand's own pixels only (blurs inside it, so the cliffs' shadows and
  // the wet band beside it do not count), its spread at 6 less 24 px went from 1.61 to 0.83% at 40 to 80 m from L1,
  // and from 1.14 to 0.72% at 20 to 40 m, against his frame -002's 0.96% at 56 to 113 m; no other part moved it by
  // more than 0.15 (the terrain's normal, its sky, the shadows, the maps, the relief, the slow tone: each switched
  // out, measured). His lookout: the dry sand's spread 1.49/1.27 to 1.41/1.13 levels, its colour by 1.1 or less (the
  // whole lit beach's, patches and all, lighter by up to 2.8: toward his cover's 244,208,179). ?beachdrift=on for the
  // old patches, ?beachdrift=<hex> another second colour (lab; ?sandoff=drift is gone).
  const driftQ = ctx.query.get('beachdrift');
  const beachDrift = driftQ === 'on' ? 0xf6cfa2 : driftQ && /^[0-9a-f]{6}$/i.test(driftQ) ? parseInt(driftQ, 16) : null;
  const beach: GroundLayer = {
    name: 'beach',
    texture: 'sand_03',
    arm: false,
    tile: 2,
    coarse,
    close: 0.6,
    relief: 0.8,
    contrast: 0.8,
    roughness: 0.95,
    tint: 0xffddaf,
    ...(beachDrift === null ? {} : { drift: beachDrift }),
    tone: 0.05,
    height: [-0.5, 0.15],
    sparkle: 1,
    wet: { darken: 0.6, roughness: 0.05 },
    rind: { depth: 1.1, tint: 0xdcc3a2 },
  };
  // (its light and dark at 0.3 and its bump at 0.35, against the beach's 0.8: the scan seen whole at 12 texels a pixel
  // is a grit, and his vantage's beach below the lookout lies 100 to 150 m off, in this layer's band; at 0.5 its dry
  // sand's high-passed spread was 2 levels against 0.9 before and his photograph's 0.4)
  const beachFar: GroundLayer = { ...beach, name: 'beach (far)', tile: 8.6, coarse: 0, close: undefined, contrast: 0.3, relief: 0.35, mask: farSand };
  // The dry sand seen low (round five): the same set at 37 m, where the view is low and the far layer has gone
  // (sand.ts, lowSand; ?sandoff=low without it)
  const beachLow: GroundLayer = { ...beach, name: 'beach (low)', tile: GRAZE_TILE, coarse: 0, close: undefined, contrast: GRAZE_CONTRAST, relief: GRAZE_RELIEF, mask: lowSand };
  // Wet sand: the band the swash has wetted in the last minute or two, darker and warmer than the dry (his wet sand
  // is 0.53, 0.41, 0.39 of his dry in linear light), matte once its film has drained, its top edge the memory's.
  const swash: GroundLayer = {
    name: 'wet sand',
    texture: 'sand_03',
    arm: false,
    tile: 2,
    coarse,
    close: 0.6,
    relief: 0.6,
    contrast: 0.6,
    roughness: 0.6,
    // (round three: cooler, toward his cover's band, 197 166 157 against his dry 246 212 185)
    tint: 0xcea483,
    // (round five) no second colour: its patches were the wet band's soft blotches seen from the beach (masked
    // coarse at his screenshot 3's pose, 40-80 m, 0.94 to 0.36; his frame 002's wet sand is an even film);
    // ?wetdrift=on for the old patches
    ...(ctx.query.get('wetdrift') === 'on' ? { drift: 0xc49a7a } : {}),
    tone: 0.06,
    height: [-0.5, 0.15],
    // (with the swash marks: lighter lines inside the band, faint darker ones above it; sand.ts)
    mask: (g) => wetSandMask(g, shore, lines, r2),
    ...(WET_OFF.has('matte') ? { roughness: 0.2 } : {}),
    wet: { darken: 0.88, roughness: 0.05 },
    rind: { depth: 1.1, tint: 0xb59a80 },
  };
  const rockMask = (g: GroundInputs): TslNode =>
    max(
      smoothstep(0.36, 0.46, g.steep.add(g.noise(2.5).r.sub(0.5).mul(0.16))),
      smoothstep(5, 7, g.height).mul(float(1).sub(onMainland(g))),
    );
  const rock: GroundLayer = {
    name: 'limestone',
    texture: b ? 'worn_rock_natural_01' : 'cliff_side',
    tile: b ? 9 : 16,
    coarse: b ? 4.3 : 4.1,
    tint: b ? 0xc9ae8a : 0xc6aa84,
    tone: 0.1,
    contrast: b ? 0.7 : 0.42,
    relief: b ? 0.8 : 1,
    roughness: 1,
    projection: 'sides',
    bedrock: true,
    // steep ground anywhere, and every stack's crown: ground above 6 m that is not the mainland's
    mask: rockMask,
    bedding: {
      thickness: b ? 2.6 : 3.4,
      lamination: b ? 0.42 : 0.55,
      warp: 2.2,
      relief: b ? 0.85 : 0.6,
      joints: b ? 5 : 7,
      tones: b ? [0xb4b4b4, 0xffffff] : [0xc4c4c4, 0xffffff],
      cap: { depth: 5, tint: 0x6e5a48 },
      foot: { height: 6, tint: 0x6b675a },
      stain: 0.32,
    },
    wet: { darken: 0.45, roughness: 0.35 },
  };
  // The ground under the heath's plants (heath.ts draws the plants): the clifftop's red-brown soil off the Hesse Clay
  // cap with leaf litter and patches of moss and lichen (a tenth of the cover, the EVC's benchmark), as it shows on
  // the cap's slope at the top right of his cover (157,138,116 lit) and on the tracks between the shrubs.
  const heath: GroundLayer = {
    name: 'heath',
    texture: b ? 'leafy_grass' : 'brown_mud_leaves_01',
    arm: false,
    tile: b ? 6 : 1.7,
    coarse: b ? 5 : 4.6,
    close: b ? 2 : 0.7,
    tint: b ? 0x4f5232 : 0x846347,
    drift: b ? 0x5c5440 : 0x6c5641,
    hue: b ? 0.25 : 0.1,
    tone: 0.2,
    contrast: 0.8,
    roughness: 0.95,
    relief: 1,
    slope: [58, 44],
    height: HEATH_FROM,
    edge: { wavelength: 2.5, metres: 1.5, degrees: 6 },
    mask: onMainland,
    rind: { depth: 0.9, tint: 0x3f3a30 },
  };

  // The clifftop's paths (November 6; lookout.ts, pipeline/australia_lookout.py): the asphalt path from the tunnel under
  // the road to the top of the steps and its loop, and the path from the boardwalk inland, at OSM's widths (2.6 and
  // 2.2 m), where the mainland texture's blue says, over the heath's soil. Both show pale in the aerial imagery, grey-
  // buff against the heath's red-brown (crushed limestone and weathered asphalt), so one layer: the beach's grains at a
  // tile of 1.1 m (no texture slot, as the sand's three layers share one set) read as fine pale gravel, calmed, greyed.
  const path: GroundLayer = {
    name: 'path',
    texture: 'sand_03',
    arm: false,
    tile: 1.1,
    coarse: 0,
    close: 0.45,
    relief: 0.55,
    contrast: 0.65,
    hue: 0.08,
    roughness: 0.93,
    tint: 0xbbb19e,
    drift: 0xa89c88,
    tone: 0.1,
    mask: (g) => mainlandAt(g).b.mul(onMainland(g)),
    rind: { depth: 0.12, tint: 0x9a917f },
  };
  const top = walk ? [heath, path] : [heath];

  const submerged = SAND017 ? makeSubmerged(water.level, seabed.tint as number, rockMask) : null;
  return {
    layers: SAND_R3 || r2 ? [seabed, beach, swash, rock, ...top] : [seabed, beach, beachFar, beachLow, swash, rock, ...top],
    // The film: for the first seconds after the swash has drained, the sand under the last of its water is a
    // mirror (roughness 0.05: it takes the sky); then it is the wet band's matte (above). Not under water deeper
    // than a few centimetres, where the sea's own surface is the mirror.
    wetness: makeWetness(shore),
    // the ripples' share of the sun where they lie, drawn or faded (sand.ts, makeSandShade)
    ...(shade ? { direct: shade } : {}),
    // the heath seen low (above; ?stand=0 leaves it out, ?standK= scales its height), and the sand under the water
    // (round seven, sand.ts makeSubmerged; ?sand017=0 leaves it out)
    // (November 6: the closed heath's floor under both, def.ts THE FLOOR UNDER THE CLOSED HEATH; ?litter=0 without)
    // (?apron=1: the back-beach green's floor, THE GREEN'S FLOOR above)
    ...(standOff && !submerged && !litterOn && !apronOn && !shadeOn.has(ctx)
      ? {}
      : {
          albedo: (g: GroundInputs, a0: TslNode, p: { dx: TslNode; dy: TslNode; foot: TslNode }) => {
            const a = apronOn ? apronGround(g, a0) : a0;
            const floor = litterOn ? litter(g, a) : a;
            const seen = standOff ? floor : stand(g, floor, p);
            const under = submerged ? submerged(g, seen) : seen;
            return shadeOn.has(ctx) ? shadeSand(ctx, g, under, p.foot, mainlandAt(g).a.mul(apronOn ? 1 : 0).add(onMainland(g)), mainlandAt(g).b.mul(float(1).sub(onMainland(g)))) : under;
          },
        }),
    // The sand's relief at every distance (sand.ts): the drifts laid into the ground near the camera; the lumps, the wind
    // streaks and ripples and the swash marks in the shading only, each while it spans eight device pixels or more.
    // Not in the shadow's caster.
    relief: (g) => sandRelief(g, shore, lines, r2),
    reliefScale: 2.5,
    // where the relief can be other than nothing (the core's measure, October 9: the sand's relief ran on every pixel,
    // 2.4 ms at the closest view, zero on the seabed and the stacks that fill most of it): the beach above the water
    // and below the clifftop, and the swash marks
    reliefWhere: (g) => g.height.greaterThan(0.1).and(g.height.lessThan(7).or(lines(g).greaterThan(0))),
    depthShade: 0.5,
  };
}

// Two cuts of the same coast, by address (the extent is Jack's to choose):
//   ?cut=lookout  (default) 925 x 490 m from past where he stood (x 362, z -117) to past the thin stack: all five
//                 rocks of his frame, the beach under the lookout; the sea edge 3 to 8.5 m deep (median 5 m), as
//                 measured; inland to the clifftop paths and short of the Great Ocean Road. November 6 (Jack, November 5:
//                 "expand out the island ... not the water on either side, but the land. Make it go further inland";
//                 "there's no path from where I was standing. I wasn't in the brush"): the October cut, 850 x 400 m,
//                 grown 90 m inland and 75 m past his lookout, its ground kept as it was (pipeline/island_australia.py
//                 compose_lookout); every position on it is the October one less (37.5, -45) in x and z. The boardwalk,
//                 its platforms and the people on them: lookout.ts. ?cut=coast is this cut too.
//   ?cut=near     520 x 380 m round the cover's four stacks (round one's extent) on the same measured ground; the
//                 sea edge 3 to 8 m deep.
const CUT: 'lookout' | 'near' =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('cut') === 'near' ? 'near' : 'lookout';
const NEAR = CUT === 'near';
// The lookout cut's opening view. The whole slab fitted to the window (1,295 m away) leaves the stacks and the
// surf at 0.65 of their size in the near cut's opening (the director's rule: the signature as large as there), so the
// orbit turns about the near cut's centre on the stacks (x -207.5, z 55 here) at the near cut's opening distance and
// angles (837 m, azimuth 24, elevation 25): the stacks and their surf exactly as large as on the near cut, the
// lookout's end of the slab running out of the window on the right until the hand zooms out (to 2,000 m, where the
// whole slab is in the window from every side).
// The land's horizon, by address (Jack, 9 October: the far blue line of the horizon showed through the land). The mainland is a strip 30 to 140 m deep behind the brink, so from over the clifftop or along it the land's
// skyline is the slab's back edge or its end, with the dome's sea band and its darker line right behind it.
//   (default)        over the land's arc (312 to 127 by north, from his frames 003 and 005) the sky mirrored at the
//                    horizon, his sea again 4.5 degrees down (australia-hinterland.png, pipeline/island_sky.py): no
//                    line behind the land, the orbit's surround (the air under 5 degrees) as before. The default from
//                    October 9 (islands-director-4: "the pale band behind the land reads as air over land")
//   ?hinterland=sea  the sea under the horizon at every bearing (ISLANDS 12, "blue all round"), as before
const HINTERLAND = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('hinterland') : null;
const SKY_MAP = HINTERLAND === 'sea' ? '/_islands/_sky/australia.png' : '/_islands/_sky/australia-hinterland.png';
const LOOKOUT_CAMERA: IslandDef['camera'] = { azimuth: 24, elevation: 25, distance: 837, target: [-207.5, 17, 55], maxDistance: 2000 };

// The closest view is the closest view that holds (ISLANDS 9), by where the orbit's centre is, each measured at device
// pixels beside his frames (australia-log.md, round three, builder 1): the sand (dry, wet, the swash) down to 2 m,
// the heath to 4 m; the sea's surface 6 m over the beach's shallows, 8 m over the open sea past 3 m of depth; the
// stacks' and the cliff's faces only as close as their skin holds today (STACK_NEAR, CLIFF_NEAR), easing out to the ground's
// own limit over EASE metres from the rock (the stacks' and the cliff's next passes widen these). Looking down at the
// sand EASE metres from a face at 2 m, the face is above the window's top edge until the hand turns toward it.
const STACK_NEAR = 12;
const CLIFF_NEAR = 25;
const EASE = 12;
/** The ground under the orbit's centre (the context, from build on). */
let shore: IslandContext | null = null;
const stacksHere = ((NEAR ? surveyNear : surveyLookout) as unknown as { stacks: { x: number; z: number; reach_m: number }[] }).stacks;
const cliffHere = cliffCollidersFor(CUT).map((c) => ('sphere' in c ? c.sphere : [0, 0, 0, 0]));
const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The nearest the camera comes where the orbit's centre is (x, z). */
function nearest(x: number, z: number): number {
  const h = shore ? shore.heightAt(x, z) : 0;
  // the sand: 2 m; the heath: 3 m (its second pass: sharp leaves at 1:1, still one sprig drawing at 2 m); the sea: 6 m over the
  // shallows, 8 m past 3 m of depth (closer, its surface is a soft blur at 1:1)
  let d = h < -0.6 ? 6 + 2 * ease(-2.5, -4, h) : 2 + ease(20, 30, h);
  // the rock: its own limit on it and near it, easing out
  for (const s of stacksHere) d = Math.max(d, STACK_NEAR * (1 - ease(0, EASE, Math.hypot(x - s.x, z - s.z) - s.reach_m)));
  // the cliff's face: from the beach at its foot its limit eases out over EASE metres; on the clifftop's heath over
  // a few (the face is out of sight there)
  let c = Infinity;
  for (const k of cliffHere) c = Math.min(c, Math.hypot(x - k[0], z - k[2]) - k[3]);
  return Math.max(d, CLIFF_NEAR * (1 - ease(0, h > 30 ? 6 : EASE, c)));
}
/** What the camera never enters, filled by build: the stacks' and the rubble's boxes, the cliff's spheres. */
const colliders: CameraCollider[] = [];
const CAMERA: IslandDef['camera'] = {
  ...(NEAR ? { azimuth: 24, elevation: 25, zoom: 0.88 } : LOOKOUT_CAMERA),
  // the orbit's own lowest angle; close to the ground it may come down to 2 degrees, eased in from 64 m (section 12:
  // "lower angles, down to where the subject's faces and reflections read")
  minElevation: 6,
  close: { distance: 40, minElevation: 2 },
  limits: (x, z) => ({ minDistance: nearest(x, z) }),
  colliders,
  clearance: 1,
  // no turn at the start (his review 5: far too fast and forceful, it carried the eye through the cliffs)
  driftPeriod: 0,
};

const def: IslandDef = {
  id: 'australia',
  // (?wallshape=1, round two: the clifftop behind wall A's brink lowered onto his measured wall, wallshape.ts; the same
  // grid and numbers as heights.bin)
  heights: NEAR ? { bin: binNear, meta: metaNear } : { bin: WALLSHAPE_HEIGHTS && SHAPE_HEIGHTS_URL ? SHAPE_HEIGHTS_URL : binLookout, meta: metaLookout },
  sun: { utc: '2026-03-17T03:21:33Z' },
  // The world (call 33): the sky his photographs see, by bearing (pipeline/island_sky.py: sea from 127 to 312, his
  // cover's far-sea blue and its cumulus drifting on the record's wind; heath through haze landward); the air of that
  // afternoon's coast: 25 km to the meteorological range (aerosol optical depth 0.03 at 14:00, very clean, but his
  // frames 002 and 004 carry a salt haze off the surf that pales the far headlands); the exposure matched on sunlit
  // sand in the cover (2200-wide rendition, 243,205,174 as shown).
  sky: { map: SKY_MAP },
  air: { visibility: 25000 },
  exposureCheck: { photo: 'australia-20260317-003', patch: [900, 1100, 400, 200] },
  // The neutral curve: his sand is bright and still peach, which ACES bleaches to beige (renderer.ts). Under the sky
  // dome the exposure check asks for 1.69 times more light on his sand at any exposure set here (asked of the core).
  light: { tone: 'neutral', exposure: 1.5, sky: { ground: 0xad947b, intensity: 1 } },
  // The measured bed's deepest is 8.5 m on the lookout cut and 8.2 m on the near one. Truth stays (the bed is the
  // survey's), but a face cut 9 m deep was a hairline at 850 m (director, 16:20): the base lies 30 m down, so the
  // sea-side faces read as a band of sea over the seabed's sand and the limestone beneath it, as a cross-section.
  slab: { baseDepth: 30 },
  camera: CAMERA,
  surface,
  // square cells and a width that is a multiple of 16 (the checks' readback on WebGPU mishandles row padding at
  // other widths; to fix in water/solver.ts): the near cut 832 x 608 cells of 0.625 m, the lookout cut 1184 x 492 of
  // 0.78125 m (the October cut's 1088 x 512 over its whole slab, now 75 m longer for the sea past his lookout and,
  // landward, only to z -139.4, 15.6 m inside the October far edge: the clifftop there is 9 m and more over the still
  // level, the most landward ground under 4 m lies at z -122; 4.6% more cells than October's)
  // no wake under the pointer (his review 5: dropped for the time being)
  water: { ...water, ...(NEAR ? { grid: [832, 608] } : { grid: [1184, 492], domain: [-462.5, -139.375, 462.5, 245] }) },
  // the stacks, then the round-two builders (stubs until each lands), in this order
  build: async (ctx) => {
    shore = ctx;
    ctx.onDispose(() => {
      if (shore === ctx) shore = null;
    });
    await buildStacks(ctx);
    await buildRubble(ctx);
    await buildCliff(ctx);
    await buildHeath(ctx);
    fillStand(ctx);
    // (November 6) the boardwalk, its bays, the steps and the people on them (lookout.ts); the heath above kept off them
    await buildLookout(ctx);
    // (November 6) the way up to where he stood: the label, the warm boards, the visit (lookout-visit.ts)
    buildVisit(ctx);
    await buildGull(ctx);
    // (round seven) the scanned rock of the stacks and of the cliff, each laid in a worker while the rest mounted
    // (stacks/kit.ts, cliff/kit.ts)
    await Promise.all([stackKitReady(), cliffRockReady()]);
    colliders.length = 0;
    colliders.push(...stackColliders, ...rubbleColliders, ...cliffColliders);
  },
  // the door: his vantage for the cover photograph and the spray that closes over it (arrival.ts)
  descent: descent(CUT),
};

export default def;
