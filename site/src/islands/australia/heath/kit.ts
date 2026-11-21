// The clifftop heath grown by the plant kit (round four, heath-kit): every shrub, cushion and tussock that field.ts
// places, drawn as the kit draws Wyoming's sage (kit/plants): every leaf a triangle on grown wood, thinned by device
// pixels per metre, far off a card painted from the same library plant, and each plant's own shade on the ground.
// heath.ts mounts it behind ?heath=kit; the species are heath/species.ts.
//
// THE FRAME. The kit's frame is x east, y up, z south. The plants are mounted unturned, with the kit's "east" the
// slab's +x and its "north" the slab's -z (the up bearing, 40 degrees on the lookout cut), so a world point and a
// kit point are the same numbers (x, y, z) and the canopy can read the kit's level split per pixel. The wind's and
// the sun's bearings are given in that frame: compass bearings less the up bearing.
//
// WHERE THEY STAND. field.ts grow() as today: every addShrub call and every cushion is one record (Plants.shrubs),
// every tussock one tuft record. The record's kind names the species; its crown radius and height pick the library
// plant (place.ts placeFromRecords: nearest in reach, then nearest in height); the yaw is downwind (leeYaw) with a
// little of its own.
import { Vector3, type PerspectiveCamera, type Camera } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { createPlants, leeYaw, placeFromRecords, warmLibrary, type LibrarySpec, type PlantRecord, type Plants as KitPlants } from '../../kit/plants';
import type { IslandContext } from '../../types';
import { APRON_SPECIES, APRON_STRIDE, CLOSED_FROM, KIND, PLANT, TUFT, ramp, type KeepOff, type Plants } from './field';
import { BEACH_POA, BEARD_HEATH, CUSHION_BUSH, DAISY_BUSH, DEAD_SHRUB, HEATH_LIBRARY, MANUKA, TALL, shaded, speciesAt } from './species';
import { hisForeground, shoulderOf } from '../cliff/bank';
import { WALLSHAPE_HEIGHTS } from '../wallshape';
import { CAP_KEEP } from './sheet';

export interface HeathKit {
  plants: KitPlants;
  /** the kit's plants on the cliff's bank (round five, edge): how many, and of the clumps asked for, how many */
  bank: { plants: number; tufts: number; clumps: number; lip: number; stepOff: number; stepDropped: number };
  /** the back-beach scrub's plants (?apron=1, field.ts growApron): shrubs and tussocks, 0 without it */
  apron: { shrubs: number; tufts: number; plants: KitPlants | null; stats: () => unknown };
  bankCheck(): { worst: number; at: number[]; over: number };
  /** every plant the kit grows (east = x, north = -z, width, height): what the ground's stand seen low is made from (heath.ts standCover) */
  records: readonly PlantRecord[];
  /** resolves when the library is grown, the far pictures taken and every near draw shown for the compile */
  ready: Promise<void>;
  frame(dt: number, t: number): void;
  stats(): { records: number; shrubs: number; split: number; tufts: number; holdMs: number; selections: number; lastMs: number; worstMs: number };
}

/**
 * The kit's cuts and budget for the heath (device px per metre; triangles a frame), and how many times shrubPx a far
 * card's cut rises to where the sight line grazes the ground (the kit's grazeCut, 8 by default: Wyoming's creek
 * ground paints the stand there). Round five (stand): his review 5 found the plants vanished when seen from the clifftop's height: at 8 the far clifftop seen low (350 to 550 m off, 7 to 11 device px a metre) lost
 * every card and showed the bare soil. Here the cards hold to shrubPx at every angle (?kitGraze= to compare).
 */
export const KIT = { shrubPx: 1.5, grassPx: 40, triangles: 1_130_000, graze: 1 };
/** MAX DETAIL (detail.ts): the cuts and budget drawn as if the GPU were unlimited. A shrub's card down to 0.75 device
 *  px a metre (a bush held to a pixel, where 1.5 holds it to two), a tuft at twice that (the kit's own rule when no
 *  grass cut is given: kit/plants PlantsOptions.grassPx), and no triangle budget (every plant keeps the blades its size
 *  on screen asks for: lod.ts's g stays 1). The graze cut is already the least (1: the cards hold at every angle). */
export const KIT_MAX = { shrubPx: 0.75, grassPx: 1.5, triangles: Infinity };
/** THE DETAIL RUNGS (governor.ts): the triangle budget at rung 0, 1 and 2 (rung 0 is KIT's). Of KIT_MAX's lifts the
 *  only one his window sees: the cuts already reach past the slab there (1.5 px a metre is 2.8 km off at 2400 device
 *  px), and the tufts hand over to their cards by the shrubs' rule, not grassPx. */
export const KIT_RUNGS = [KIT.triangles, 1_700_000, 2_800_000];
/** (?wallshape=1, the plants lane, November 20) the budget at every rung times this. The reshaped bank carries more of
 *  the kit's plants in view (its lower metres grown down to the cap, heath/sheet.ts), so the budget's factor on every
 *  blade (lod.ts g) fell and the far heath at s 540 to 565, his spot's outline against the sky at u 2738 to 3090, lost
 *  blades: about a pixel lower than with the switch off. With the budget raised by the share the bank took, g at his
 *  spot is what it is with the switch off (0.0678 against 0.0687 at 1; 1.015). Lab: ?kitShapeK= */
export const KIT_SHAPE_K = 1.015;
/** (?wallshape=1, the proxy fixes, November 20) THE SMUDGE OVER THE CORNER. The kit's ground (heightAt, below) is the
 *  plane of the nearest bank plant's clump within 0.75 m (BankFeet), else the heightfield. At wall A's west end the
 *  reshaped bank's clumps stand up to 4 m over the heightfield's clifftop, so a clifftop plant beside them was taken
 *  onto a clump's plane at its foot and onto the heightfield half a metre away: the kit read its slope from those
 *  probes (kit/plants/field.ts P_SLOPE_E and _N) as a gradient of 4.8, 78 degrees (two beard-heaths at x 99.3 to 99.6,
 *  z -81.1, feet 53.1 m on the plane over 49.4 m of ground), and laid its far shade on it as a square (kit/plants/far.ts,
 *  the "sage far shade"): a grey-black blade standing 2 m up into the sky over the cliff's top-left corner, in Enter's
 *  last frames (flight 0.8 and his spot; found by hiding each of the scene's objects, then each instance, over those
 *  pixels). Leaving out such clifftop plants (slope over STEP_OFF with the foot on a plane: 2, whose bodies also stood
 *  in the air over the corner) cleared one blade and showed the rest: the bank's own plants at the crest, x 87 to 103,
 *  read 2.3 to 2.5 across two clumps' planes, and leaving out every plant so read (478) thinned the corner's heath. So
 *  those two are left out, and every other plant on a clump's plane or beside one has its slope read on its foot's own
 *  ground (kitGround, below: the probe takes its foot's clump's plane, BankFeet.heightFrom, or the
 *  heightfield), so its shade lies on the plane it stands on (60 degrees at most, BankFeet's cap). Its foot's height,
 *  and every plant whose foot and probes agree, as before. (The kit lays the far shade on whatever slope its probes
 *  read, unclamped: kit/plants/far.ts and field.ts, shared, not changed here.) Lab: ?stepOff=0 the old reading. */
const STEP_OFF = 2.2;
/** The kit's four slope probes about a foot (kit/plants/field.ts P_SLOPE_E and _N), east and north, metres. */
const PROBES: [number, number][] = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]];
/** A foot's key (east, north to the millimetre), so a probe point finds its foot. */
const footKey = (e: number, n: number): number => (Math.round(e * 1000) + 1e6) * 2e6 + (Math.round(n * 1000) + 1e6);
/** (?apron=1, November 19) the back-beach scrub's own triangle budget a frame (its own plants: mountApron), by the
 *  camera's distance from the scrub's bounds: `near` within near.d m, `far` from far.d m, between them in steps of
 *  10,000 (each a new selection). It has its own library, far pictures and budget, so with it grown the clifftop's
 *  plants are drawn exactly as without: in the heath's own plants its pictures grew the far atlas from 7 rows to 10
 *  and its plants took a share of the budget, and 3.6% of the clifftop's pixels at his spot changed. A fixed 90,000
 *  starved it close up (tussocks of a few flat blades, shrubs to twigs); from his spot, 87 m off, it keeps `far`.
 *  ?apronTris=<near>,<far> to try others. (Round two: 30,000 far changed 0.02% of his spot's pixels and not its cost,
 *  so it stays 60,000.) */
export const APRON_TRIS = { near: { d: 25, tris: 400_000 }, far: { d: 80, tris: 60_000 } };
/** (?apron=1, the plants lane, November 20) beyond this many metres from the scrub's bounds its plants are not drawn:
 *  the floor (def.ts THE GREEN'S FLOOR, from every plant grown) carries the green. From his spot (87 m off) the
 *  instance cost about +0.5 ms serial whatever it was handed (PATCH-GREEN.md, Cost); folding its kinds into the heath's
 *  plants was ruled out (its shade strips, which the kit lays per instance, darkened the lit sward's darkest fifth to
 *  (105, 87, 33) against his (157, 132, 64), and its pictures and share of the budget changed 3.6% of the clifftop's
 *  pixels). Shown again within it, 3 m of play each way. MAX DETAIL draws it at every distance. Lab: ?apronFar=<m>, 0
 *  draws it everywhere (round two). */
export const APRON_FAR = 80;
/** (?apron=1; the cliff lane's wrap-up, November 21, 2026) THE GREEN SEEN FROM AFAR. Jack, that day, at
 *  `australia 343.52,53.51,-104.03 h88.5 p-25.2 f32` (a step back and left of his spot, looking down on the beach): "the
 *  green or that stretch of green looks too low quality from too far away at this view". It is 86.7 m from the
 *  scrub's bounds there, past APRON_FAR, so the green was the floor alone: a flat yellow patch and a dark lobe, where the
 *  plants drawn (?apronFar=0) are tussocks and crowns. Drawing them out to his spot (104.7 m) cost about +1 ms there
 *  (PATCH-WRAP.md), where the green is a strip along the frame's bottom edge. So past APRON_FAR, out to `far` metres,
 *  they are drawn while the green covers `on` of the screen or more (off again under `off`): a sample of `samples` of
 *  its plants' feet projected through the camera, the share the box round those in view takes of the screen, times
 *  the share of the sample in view. Lab: ?apronSeen=0 the distance alone, as before; ?apronSeenOn=, ?apronSeenFar=. */
export const APRON_SEEN = { far: 160, on: 0.04, off: 0.025, samples: 256 };
// (round five, edge: the triangles from 900,000 to 1,130,000 for the bank's plants, so the clifftop's keep their
// leaves where both are in view: at his pose 4 the budget's factor on every blade fell from 0.755 to 0.598 with the
// bank grown at 900,000; the frame's triangles are still fewer than before, the bank's old lobes gone)

/** (?apron=1) the back-beach scrub's library: its grass (BEACH_POA), its five kinds of shrub, and each again in the
 *  cliff's shadow (species.ts shaded), fewer models of each than the clifftop's; the heath's far settings */
export const APRON_LIBRARY: LibrarySpec = {
  ...HEATH_LIBRARY,
  seed: 1931,
  entries: [
    { species: BEACH_POA, count: 6, role: 'tuft' },
    { species: shaded(BEACH_POA), count: 4, role: 'tuft' },
    ...[BEARD_HEATH, MANUKA, DAISY_BUSH, DEAD_SHRUB, CUSHION_BUSH].flatMap((sp) => {
      const n = sp === MANUKA || sp === BEARD_HEATH ? 4 : 2;
      return [{ species: sp, count: n }, { species: shaded(sp), count: n }];
    }),
  ],
};

/** The heath's library as this page asks for it (lab: ?kitFarTufts=0 grows the tufts without their far cards and shade). */
export function kitLibrary(q: URLSearchParams): LibrarySpec {
  const lib = HEATH_LIBRARY;
  if (q.get('kitFarTufts') !== '0') return lib;
  return { ...lib, entries: lib.entries.map((e) => (e.species.tuft?.far ? { ...e, species: { ...e.species, tuft: { ...e.species.tuft, far: false } } } : e)) };
}

/**
 * Begin growing the heath's library now, in its workers (heath.ts calls it first thing in build, before the field's
 * long task, and yields once so the workers can start): mountKit's createPlants then takes it already growing.
 */
export function warmKit(q: URLSearchParams): void {
  warmLibrary(kitLibrary(q));
  if (q.get('apron') !== '0') warmLibrary(APRON_LIBRARY);
}

/**
 * THE BANK (round five, edge; his review 5: the edge's plants still coarse, the clifftop's better). The cliff's bank over the cap is the cliff's own mesh (cliff.ts), 9 to 37 m above
 * the heightfield behind it, and cliff.ts plants it through heath.ts plantClump: wind-shorn shrub clumps and tussock
 * clumps in drifts. Until now those were the old heath's lobes at every distance (a chain of blue-grey domes from 40 m
 * on). Here each is grown by the kit as the clifftop's are: a shrub clump as field.ts's shrub record at the lip (d 0,
 * steep 1: 0.3 to 0.4 m tall, the file's lip), split as the clifftop's drifts are; a tussock clump as its tufts of poa.
 * Their feet are the bank's: `asked` is runs of five (x, y, z, size, kind: 0 a tussock clump, else field.ts's KIND of
 * shrub), y on the cliff's mesh. Each foot carries the plane fitted through its neighbours' feet (within 2.5 m), so
 * the ground's height the kit asks for (a plant's foot, its shade's tilt) is the bank's within 0.75 m of a bank plant
 * and the heightfield's elsewhere.
 */
/** (November 6, the shoulder: cliff/bank.ts) the bank's shrubs this many times the lip's height, 0.4 to 0.7 m. */
export const BANK_TALL = 1.6;

export interface BankClumps {
  asked: readonly number[];
  /** (?wallshape=1, heath/sheet.ts) the cap's top under a clump of wall A's reshaped bank, or null elsewhere: there a
   *  clump is left out only within CAP_KEEP of the cap, not for having no clump below it */
  capAt?: (x: number, z: number) => number | null;
}

export function mountKit(ctx: IslandContext, field: Plants, parent: { add(o: unknown): void }, opts: { windFrom: number; windSpeed: number; upDeg: number; keepOff?: KeepOff | null; closed?: number }, bankIn?: BankClumps, apronIn?: { data: Float32Array; count: number } | null): HeathKit {
  const hf = ctx.heightfield!;
  const q = ctx.query;
  const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
  // MAX DETAIL (detail.ts): KIT_MAX's cuts and budget, unless the address names the switch itself
  const max = ctx.detailMax;
  if (max) {
    if (!q.has('kitPx')) ctx.lifted(`australia heath kit: shrub cards drawn down to ${KIT_MAX.shrubPx} device px a metre (was ${KIT.shrubPx})`);
    if (!q.has('kitGrassPx')) ctx.lifted(`australia heath kit: tufts of grass drawn down to ${KIT_MAX.grassPx} device px a metre (was ${KIT.grassPx})`);
    if (!q.has('kitTris')) ctx.lifted(`australia heath kit: no triangle budget, every plant keeps the blades its size asks for (was ${KIT.triangles.toLocaleString('en')} a frame)`);
  }
  const from = opts.windFrom - opts.upDeg;
  const records: PlantRecord[] = [];
  // a plant's own number, the same wherever it is asked for
  const own = (x: number, z: number, s: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
  const S = field.shrubs;
  // A shrub of field.ts is a wedge of lobes up to 5 m across: a clump, where his heath is plants 1 to 3 m across
  // merging into a canopy. One wider than SPLIT is grown as several plants spread over its footprint (along the wind
  // 1.25 of R, across 0.85), each its own species from speciesAt, so a drift is the file's mosaic of plants.
  // Heights are the file's: 0.3 to 0.6 m on the lip, 1 to 1.5 m in the drifts inland, beard-heath to 2.4 m in a lee.
  const SPLIT = 2.6;
  const windYaw = leeYaw(from, 0);
  const ca = Math.cos(windYaw), sa = Math.sin(windYaw);
  let split = 0;
  /** one shrub record of field.ts as the kit's plants (pushed to `dst`) */
  const shrub = (dst: PlantRecord[], x: number, z: number, R: number, kind: number, tint: number, d: number, steep: number, tallK = 1): void => {
    // the lobes' reach is about 1.15 of R (field.ts addShrub: lobes to 0.58 R out, each 0.5 to 0.7 R across)
    const W = 2 * R * 1.15;
    const n = W > SPLIT ? Math.ceil((W / 2.1) ** 2 * 0.75) : 1;
    if (n > 1 && dst === records) split++;
    const w = n > 1 ? Math.min(2.8, Math.max(0.8, (W / Math.sqrt(n)) * 1.25)) : W;
    for (let k = 0; k < n; k++) {
      // (a drift's rim is ragged, not cut (heath-look-3): its outer plants stand a little out from the footprint,
      // each its own size, smaller and lower towards the rim as the wind shears a drift's edge down; inside, crowns
      // of 0.7 to 1.25 of the share, so the canopy is lumps of several sizes rather than one even pile)
      const edge = n === 1 ? 0 : Math.sqrt((k + own(x, z, 13 + k)) / n);
      const out = edge > 0.72 ? 1 + 0.32 * own(x, z, 17 + k) : 1;
      const a = own(x, z, 7 + k) * Math.PI * 2, r = R * 0.6 * edge * out;
      const along = Math.cos(a) * r * 1.25, across = Math.sin(a) * r * 0.85;
      // (yaw a turns +x to east cos a + north sin a: along the wind is (ca, sa) in (east, north))
      const e = x + along * ca - across * sa, nn = -z + along * sa + across * ca;
      const sp = speciesAt(e, -nn, d, kind, (opts.closed ?? 1) * ramp(CLOSED_FROM[0], CLOSED_FROM[1], hf.heightAt(e, -nn)));
      const rim = n === 1 ? 0 : Math.max(0, (edge * out - 0.6) / 0.6);
      const wk = n === 1 ? w : Math.max(0.6, w * (0.7 + 0.55 * own(e, nn, 9)) * (1 - 0.3 * rim));
      const lee = sp === 'beard-heath' && d > 50 && own(e, nn, 3) < 0.08 ? 1.7 : 1;
      const h = (0.42 + 0.9 * ramp(12, 70, d)) * (0.78 + 0.44 * own(e, nn, 5)) * TALL[sp] * (1 - 0.25 * steep) * lee * (1 - 0.35 * rim) * tallK;
      dst.push({ east: e, north: nn, species: sp, width: wk, height: Math.min(2.4, Math.max(0.3, Math.min(h, wk * 0.95))), yaw: leeYaw(from, (own(e, nn, 1) - 0.5) * 0.9), hue: tint * 2 - 1 });
    }
  };
  for (let i = 0; i < S.count; i++) {
    const o = i * PLANT;
    const x = S.data[o], z = S.data[o + 1], R = S.data[o + 2], kind = S.data[o + 4], tint = S.data[o + 5], d = S.data[o + 6], steep = S.data[o + 7];
    if (kind === KIND.CUSHION) {
      records.push({ east: x, north: -z, species: 'cushion', width: Math.max(0.5, 2 * R), height: Math.min(0.42, Math.max(0.2, S.data[o + 3])), yaw: leeYaw(from, (own(x, z, 1) - 0.5) * 0.9), hue: tint * 2 - 1 });
      continue;
    }
    shrub(records, x, z, R, kind, tint, d, steep);
  }
  const T = field.tufts;
  for (let i = 0; i < T.count; i++) {
    const o = i * TUFT;
    const x = T.data[o], z = T.data[o + 2], h = T.data[o + 4], spread = T.data[o + 5];
    records.push({ east: x, north: -z, species: 'poa', width: 2 * spread, height: h });
  }
  const [bx0, bz0, bx1, bz1] = field.ground.bounds;
  const bounds: [number, number, number, number] = [bx0 - 1, -bz1 - 1, bx1 + 1, -bz0 + 1];

  // ---- the bank (above): its clumps as the kit's plants, each foot on the plane of its neighbours' feet
  const A = bankIn?.asked ?? [];
  const nA = Math.floor(A.length / 5);
  const bankTall = shoulderOf(q) === 'open' ? 1 : BANK_TALL;
  const lookoutCut = q.get('cut') !== 'near';
  const feet = new BankFeet(A, nA);
  const bankRecords: PlantRecord[] = [];
  let bankTufts = 0, bankLip = 0;
  for (let i = 0; i < nA; i++) {
    const x = A[i * 5], z = A[i * 5 + 2], size = A[i * 5 + 3], kind = A[i * 5 + 4];
    // (the bank's lowest clumps, over the cap: a plant's own shade, laid on its plane, runs out over the cap's drop
    // and shows as a dark wedge on the face; the clumps with nothing below them within 2.5 m are left out)
    // ((?wallshape=1) on the reshaped bank, by the cap's top: heath/sheet.ts THE CAP'S TOP)
    const cap = bankIn?.capAt?.(x, z) ?? null;
    if (cap !== null ? A[i * 5 + 1] - cap < CAP_KEEP : feet.lowest(i)) { bankLip++; continue; }
    const before = bankRecords.length;
    if (kind === 0) {
      // (heath.ts plantClump's tussock clump: about one tuft per 0.12 m2 of its disc, 0.35 to 0.75 m)
      const n = Math.max(1, Math.round((size * size) / 0.12));
      for (let q = 0; q < n; q++) {
        const a = own(x, z, 31 + q) * Math.PI * 2, r = q === 0 ? 0 : size * Math.sqrt(own(x, z, 41 + q));
        const h = 0.35 + 0.4 * own(x, z, 51 + q);
        bankRecords.push({ east: x + Math.cos(a) * r, north: -(z + Math.sin(a) * r), species: 'poa', width: 2 * h * (0.55 + 0.35 * own(x, z, 61 + q)), height: h });
      }
      bankTufts += bankRecords.length - before;
    } else {
      // (the lip of the clifftop: d 0, steep 1; with the shoulder (cliff/bank.ts) BANK_TALL as tall: on ground this
      // steep an upright crown shows only its downhill half, so the lip's 0.3 m read as twigs on the slope)
      shrub(bankRecords, x, z, size, kind, own(x, z, 71), 0, 1, lookoutCut && hisForeground(x, z) ? 1 : bankTall);
    }
    // (and none carried more than 0.35 m downhill of its clump: a tuft or a split shrub's part spread past the lip)
    let kept = before;
    for (let k = before; k < bankRecords.length; k++) {
      const r = bankRecords[k];
      if (feet.downhill(i, r.east - x, -r.north - z) > 0.35) continue;
      bankRecords[kept++] = r;
    }
    if (kind === 0) bankTufts -= bankRecords.length - kept;
    bankRecords.length = kept;
    for (let k = before; k < bankRecords.length; k++) feet.own(bankRecords[k].east, -bankRecords[k].north, i, bankRecords[k].width / 2);
  }
  for (const r of bankRecords) {
    bounds[0] = Math.min(bounds[0], r.east - 1); bounds[2] = Math.max(bounds[2], r.east + 1);
    bounds[1] = Math.min(bounds[1], r.north - 1); bounds[3] = Math.max(bounds[3], r.north + 1);
    records.push(r);
  }
  // ---- the back-beach scrub (?apron=1, field.ts growApron): each record one plant of its species, on the
  // heightfield's ground, its tint as given (dark grey-green and olive, from his cover's lower right)
  let apronShrubs = 0, apronTufts = 0;
  const apronRecords: PlantRecord[] = [];
  const apronBounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  if (apronIn) {
    const Q = apronIn.data;
    for (let i = 0; i < apronIn.count; i++) {
      const o = i * APRON_STRIDE;
      const x = Q[o], z = Q[o + 1], sp = APRON_SPECIES[Q[o + 4]] ?? 'beach-poa';
      const rec: PlantRecord = { east: x, north: -z, species: sp, width: Q[o + 2], height: Q[o + 3], hue: Q[o + 5], value: Q[o + 6] };
      if (!sp.startsWith('beach-poa')) { rec.yaw = leeYaw(from, (own(x, z, 1) - 0.5) * 0.9); apronShrubs++; } else apronTufts++;
      apronBounds[0] = Math.min(apronBounds[0], rec.east - 1); apronBounds[2] = Math.max(apronBounds[2], rec.east + 1);
      apronBounds[1] = Math.min(apronBounds[1], rec.north - 1); apronBounds[3] = Math.max(apronBounds[3], rec.north + 1);
      apronRecords.push(rec);
    }
  }
  // (the lookout's decks, steps and paths, ../lookout.ts: field.ts keeps its records off them; a split shrub's parts
  // spread past its record's centre, so the parts are kept off again here, the low ones (grass, cushions) to the edge)
  const keepOff = opts.keepOff;
  if (keepOff) {
    let kept = 0;
    for (const r of records) if (!keepOff(r.east, -r.north, r.width / 2, r.species === 'poa' || r.species === 'cushion')) records[kept++] = r;
    records.length = kept;
  }
  // ((?wallshape=1) a plant whose slope probes cross a step between a clump's plane and the heightfield: its slope read
  // on its own foot's ground, THE SMUDGE OVER THE CORNER, above; the probe points mapped to that foot)
  let stepOff = 0;
  const stepFeet = new Map<number, boolean>();
  let stepDropped = 0;
  if (WALLSHAPE_HEIGHTS && q.get('stepOff') !== '0') {
    const bank = new Set(bankRecords);
    const on = (e: number, n: number) => feet.heightAt(e, -n) !== null;
    const H = (e: number, n: number) => feet.heightAt(e, -n) ?? hf.heightAt(e, -n);
    let kept = 0;
    for (const r of records) {
      const e = r.east, n = r.north, f = on(e, n);
      // a clifftop plant (not the bank's) taken onto a clump's plane across a step stands in the air: left out (2)
      if (f && !bank.has(r) && Math.hypot(H(e + 0.5, n) - H(e - 0.5, n), H(e, n + 0.5) - H(e, n - 0.5)) > STEP_OFF) { stepDropped++; continue; }
      records[kept++] = r;
      // the rest on a clump's plane, or beside one: the probes on the foot's own ground
      if (f || PROBES.some(([de, dn]) => on(e + de, n + dn))) { stepFeet.set(footKey(e, n), f); stepOff++; }
    }
    records.length = kept;
  }
  /** The kit's ground: a clump's plane within 0.75 m, else the heightfield; at a slope probe of a plant in stepFeet,
   *  that plant's foot's own ground (its clump's plane, or the heightfield). */
  const kitGround = (e: number, n: number): number => {
    if (stepFeet.size) {
      for (const [de, dn] of PROBES) {
        const f = stepFeet.get(footKey(e - de, n - dn));
        if (f !== undefined) return f ? feet.heightFrom(e, -n, e - de, -(n - dn)) ?? hf.heightAt(e, -n) : hf.heightAt(e, -n);
      }
    }
    return feet.heightAt(e, -n) ?? hf.heightAt(e, -n);
  };
  const library = kitLibrary(q);
  const placement = placeFromRecords(records, library, bounds);
  // (?wallshape=1: KIT_SHAPE_K on the budget)
  const shapeK = WALLSHAPE_HEIGHTS ? num('kitShapeK', KIT_SHAPE_K) : 1;
  const sd = ctx.sunDirection;
  const plants = createPlants({
    library,
    placement,
    heightAt: kitGround,
    bounds,
    wind: { speed: opts.windSpeed, fromDeg: from },
    sun: [sd.x, -sd.z, sd.y],
    minPx: num('kitPx', max ? KIT_MAX.shrubPx : KIT.shrubPx),
    grazeCut: num('kitGraze', KIT.graze),
    grassPx: num('kitGrassPx', max ? KIT_MAX.grassPx : KIT.grassPx),
    triangles: num('kitTris', max ? KIT_MAX.triangles : Math.round(KIT.triangles * shapeK)),
    groundShade: q.get('kitShade') !== '0',   // (lab: ?kitShade=0 leaves the plants' own shade out)
    ground: ctx, // (the shade laid on the engine's ground: kit/plants/ground-shade.ts)
  });
  plants.object.name = 'australia heath (kit)';
  parent.add(plants.object);
  ctx.onDispose(() => plants.dispose());

  const camera = ctx.camera as PerspectiveCamera;
  const drive = driver(plants, camera, max);
  if (max) ctx.lifted('australia heath kit: a new selection on every drawn frame the camera has moved (was once it rested 160 ms, or every 400 ms while it travelled)');
  // THE DETAIL RUNGS (governor.ts): the triangle budget, so the middle distance's shrubs keep more of their leaves (the
  // budget's factor falls on the plants smallest on screen first, lod.ts): KIT_RUNGS, 1,130,000 at 0 (as before),
  // 1,700,000 at 1, 2,800,000 at 2. A new selection takes it up (the next frame with the camera still; in flight the
  // next one the driver makes); a plant's blades are prefixes of one order, so more of them is a finer crown, not
  // another model. Not under max detail (no budget) or ?kitTris=.
  const gov = ctx.governor;
  if (!max && !q.has('kitTris') && gov && typeof gov.onDetail === 'function') {
    const budgetAt = (level: number): void => {
      const t = Math.round(KIT_RUNGS[Math.min(KIT_RUNGS.length - 1, Math.max(0, level))] * shapeK);
      if (plants.budget.triangles === t) return;
      plants.budget.triangles = t;
      drive.again();
      ctx.requestFrame();
    };
    budgetAt(gov.detail);
    ctx.onDispose(gov.onDetail((level) => budgetAt(level)));
  }
  // ONE FRAME (as the bend holds the sage): the library grown (in a worker), the far pictures taken now, and the
  // cells and far blocks of the whole clifftop laid before the reveal: a records placement is worked out on the main
  // thread (the kit's workers take rasters only), a few milliseconds a selection, so the selections are run here,
  // yielding between, until nothing is pending; then every near draw is shown once so the compile makes its pipeline.
  let holdMs = 0;
  const ready = plants.ready.then(async () => {
    const t0 = performance.now();
    plants.prime(ctx.renderer as unknown as Parameters<KitPlants['prime']>[0]);
    ctx.rig.frameTop = ctx.frame.top;
    ctx.rig.update(0);
    camera.updateMatrixWorld();
    // (the engine's device pixels: at most 2 a CSS px, 4 under max detail)
    const px = Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, max ? 4 : 2));
    for (let i = 0; i < 600; i++) {
      plants.update(0, 0, camera, px);
      if (plants.stats().pending === 0) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    plants.forCompile();
    holdMs = performance.now() - t0;
  });
  ctx.hold(ready);
  // THE BACK-BEACH SCRUB (?apron=1): its own plants, beside the heath's (mountApron)
  const apronKit = apronRecords.length ? mountApron(ctx, parent, apronRecords, apronBounds, { windFrom: from, windSpeed: opts.windSpeed, max, triangles: ((t) => (t.length === 2 && t.every(Number.isFinite) ? [t[0], t[1]] : [APRON_TRIS.near.tris, APRON_TRIS.far.tris]) as [number, number])((q.get('apronTris') ?? '').split(',').map(Number)), heightAt: (e, n) => hf.heightAt(e, -n) }) : null;
  // MAX DETAIL (detail.ts): the kit owed until its library is grown and its first selection laid (the reveal holds for
  // that at most 8 s), then its selections, cells and far blocks still to come (the capture draws again until they are in)
  if (max) {
    let grown = 0;
    const done = (): void => {
      grown = 1;
    };
    void ready.then(done, done);
    ctx.onDispose(ctx.pending(() => 1 - grown + plants.stats().pending));
  }
  const sun = new Vector3();
  return {
    plants,
    bank: { plants: bankRecords.length - bankTufts, tufts: bankTufts, clumps: nA, lip: bankLip, stepOff, stepDropped },
    apron: { shrubs: apronShrubs, tufts: apronTufts, plants: apronKit?.plants ?? null, stats: () => apronKit?.stats() ?? null },
    bankCheck: () => {
      // (lab: the ground the kit reads at each plant and its probes, as field.ts asks: the steepest rise, and where)
      const H = (e: number, n: number) => feet.heightAt(e, -n) ?? hf.heightAt(e, -n);
      let worst = 0, at: number[] = [], over = 0;
      for (const r of records) {
        const e = Math.fround(r.east), n = Math.fround(r.north);
        const g = Math.max(Math.abs(H(e + 0.5, n) - H(e - 0.5, n)), Math.abs(H(e, n + 0.5) - H(e, n - 0.5)));
        if (g > 2) over++;
        if (g > worst) { worst = g; at = [e, n, H(e, n), hf.heightAt(e, -n), H(e + 0.5, n), H(e - 0.5, n), H(e, n + 0.5), H(e, n - 0.5), bankRecords.includes(r) ? 1 : 0]; }
      }
      return { worst, at, over };
    },
    records,
    ready,
    frame(dt, t) {
      if (!sun.equals(ctx.sunDirection)) { sun.copy(ctx.sunDirection); plants.setSun(sun.x, -sun.z, sun.y); }
      drive.frame(dt, t);
      // (the selection is made for a lens 1.25 wider: the draws keep the plants in the camera's own view)
      plants.cull(camera);
      apronKit?.frame(dt, t);
    },
    stats: () => ({ records: records.length, shrubs: S.count, split, tufts: T.count, holdMs, ...drive.stats() }),
  };
}

/** (?apron=1, the plants lane round two) 1 while the green's own kit plants are drawn, 0 while APRON_FAR leaves them
 *  out: the green's floor (def.ts THE GREEN'S FLOOR) takes its far tints by it, so the floor stands for the plants
 *  where they are gone. One per island context, made on first ask (the ground's shader or the green's mount). */
const apronShownU = new WeakMap<IslandContext, ReturnType<typeof uniform>>();
export function apronShown(ctx: IslandContext): ReturnType<typeof uniform> {
  let u = apronShownU.get(ctx);
  if (!u) apronShownU.set(ctx, (u = uniform(1)));
  return u;
}

/**
 * THE BACK-BEACH SCRUB's plants (?apron=1): its records (field.ts growApron, laid out in mountKit) grown with the kit
 * as the heath's are, but as their own plants: APRON_LIBRARY (its own models and far pictures) and its own fixed
 * budget (APRON_TRIS, every rung), so the clifftop's plants are drawn exactly as with the switch off. The same cuts,
 * wind and sun as the heath's; held before the reveal as the heath is.
 */
function mountApron(ctx: IslandContext, parent: { add(o: unknown): void }, records: PlantRecord[], bounds: [number, number, number, number],
  o: { windFrom: number; windSpeed: number; max: boolean; triangles: [number, number]; heightAt: (e: number, n: number) => number }): { plants: KitPlants; frame: (dt: number, t: number) => void; stats: () => unknown } {
  const q = ctx.query;
  const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
  const sd = ctx.sunDirection;
  const plants = createPlants({
    library: APRON_LIBRARY,
    placement: placeFromRecords(records, APRON_LIBRARY, bounds),
    heightAt: o.heightAt,
    bounds,
    wind: { speed: o.windSpeed, fromDeg: o.windFrom },
    sun: [sd.x, -sd.z, sd.y],
    minPx: num('kitPx', o.max ? KIT_MAX.shrubPx : KIT.shrubPx),
    grazeCut: num('kitGraze', KIT.graze),
    grassPx: num('kitGrassPx', o.max ? KIT_MAX.grassPx : KIT.grassPx),
    triangles: o.max ? KIT_MAX.triangles : o.triangles[1],
    // (round two: no shade strips under the green's plants. Under a closed sward they lay a dark strip on the floor
    // behind every tussock, the darkest fifth of its lit pixels at his spot (105, 87, 33) against his (157, 132, 64);
    // without them (149, 124, 61). The floor (def.ts THE GREEN'S FLOOR) grounds them. ?apronShade=1 puts them back.)
    groundShade: q.get('kitShade') !== '0' && q.get('apronShade') === '1',
    ground: ctx,
  });
  plants.object.name = 'australia back-beach scrub (kit)';
  parent.add(plants.object);
  ctx.onDispose(() => plants.dispose());
  const camera = ctx.camera as PerspectiveCamera;
  const drive = driver(plants, camera, o.max);
  let holdMs = 0;
  const ready = plants.ready.then(async () => {
    const t0 = performance.now();
    plants.prime(ctx.renderer as unknown as Parameters<KitPlants['prime']>[0]);
    camera.updateMatrixWorld();
    const px = Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, o.max ? 4 : 2));
    for (let i = 0; i < 600; i++) {
      plants.update(0, 0, camera, px);
      if (plants.stats().pending === 0) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    plants.forCompile();
    holdMs = performance.now() - t0;
  });
  ctx.hold(ready);
  if (o.max) {
    let grown = 0;
    const done = (): void => { grown = 1; };
    void ready.then(done, done);
    ctx.onDispose(ctx.pending(() => 1 - grown + plants.stats().pending));
  }
  const sun = new Vector3(), eye = new Vector3();
  const farOff = o.max ? 0 : num('apronFar', APRON_FAR);
  let shown = true, hidden = 0;
  // (THE GREEN SEEN FROM AFAR, APRON_SEEN above) a sample of the plants' feet, and the green's share of the screen
  const seenOn = q.get('apronSeen') !== '0';
  // (the cliff lane's wrap-up, the jack-proxy round) Enter flies past APRON_FAR, where the green is under `off` of the
  // screen (0.7% at 1.8 s), and ends on it at 3.4%, under `on`: the plants went off mid-flight and the hand-over was
  // the flat floor. So while the descent flies (ctx.descent > 0) the green's plants are never hidden: on at the start,
  // they stay on to the cut, no pop. Lab: ?apronDescent=0 as before.
  const holdInDescent = q.get('apronDescent') !== '0';
  const seenFar = num('apronSeenFar', APRON_SEEN.far), seenOnK = num('apronSeenOn', APRON_SEEN.on), seenOffK = Math.min(seenOnK, num('apronSeenOff', APRON_SEEN.off));
  const feet: number[] = [];
  for (let i = 0, step = Math.max(1, Math.floor(records.length / APRON_SEEN.samples)); i < records.length; i += step) feet.push(records[i].east, o.heightAt(records[i].east, records[i].north) + 0.3, -records[i].north);
  const pv = new Vector3();
  let share = 0;
  const screenShare = (): number => {
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1, inside = 0;
    for (let i = 0; i < feet.length; i += 3) {
      pv.set(feet[i], feet[i + 1], feet[i + 2]).project(camera);
      if (pv.z > 1 || pv.x < -1 || pv.x > 1 || pv.y < -1 || pv.y > 1) continue;
      inside++;
      x0 = Math.min(x0, pv.x); x1 = Math.max(x1, pv.x); y0 = Math.min(y0, pv.y); y1 = Math.max(y1, pv.y);
    }
    return inside < 2 ? 0 : ((x1 - x0) * (y1 - y0) / 4) * (inside / (feet.length / 3));
  };
  const shownU = apronShown(ctx);
  shownU.value = 1;
  return {
    plants,
    frame(dt, t) {
      if (!sun.equals(ctx.sunDirection)) { sun.copy(ctx.sunDirection); plants.setSun(sun.x, -sun.z, sun.y); }
      if (!o.max) {
        // the budget by the camera's distance from the scrub's bounds (east, north)
        eye.setFromMatrixPosition(camera.matrixWorld);
        const e = eye.x, n = -eye.z;
        const d = Math.hypot(Math.max(bounds[0] - e, 0, e - bounds[2]), Math.max(bounds[1] - n, 0, n - bounds[3]));
        // (APRON_FAR: beyond it not drawn, the floor carrying the green)
        if (farOff > 0) {
          let show = shown ? d <= farOff + 3 : d < farOff - 3;
          if (!show && seenOn && d < seenFar) { share = screenShare(); show = share >= (shown ? seenOffK : seenOnK); }
          if (!show && shown && holdInDescent && seenOn && d < seenFar && ctx.descent > 0) show = true;
          if (show !== shown) { shown = show; plants.object.visible = show; shownU.value = show ? 1 : 0; if (show) drive.again(); else hidden++; }
          if (!shown) return;
        }
        const k = Math.min(1, Math.max(0, (d - APRON_TRIS.near.d) / (APRON_TRIS.far.d - APRON_TRIS.near.d)));
        const want = Math.round((o.triangles[0] + (o.triangles[1] - o.triangles[0]) * k) / 10_000) * 10_000;
        if (plants.budget.triangles !== want) { plants.budget.triangles = want; drive.again(); }
      }
      drive.frame(dt, t);
      plants.cull(camera);
    },
    stats: () => ({ records: records.length, holdMs, budget: plants.budget.triangles, shown, hidden, farOff, share: +share.toFixed(4), ...drive.stats(), plants: { ...plants.stats(), bands: undefined } }),
  };
}

/**
 * When to ask the kit for a new selection (as the bend's driveSage, wyoming/creek.ts): while it fills, once the
 * camera has rested 160 ms, or every 400 ms while it travels far; each selection made for a view a quarter wider
 * than the camera's, so a turn shows plants already chosen. `max` (MAX DETAIL, detail.ts): on every drawn frame the
 * camera has moved, whatever the clock (a capture's clock is stepped, and its frames would otherwise show plants
 * chosen for a view up to 400 ms old). `again` asks for one on the next drawn frame (the budget changed).
 */
function driver(plants: KitPlants, camera: PerspectiveCamera, max = false): { frame: (dt: number, t: number) => void; again: () => void; stats: () => { selections: number; lastMs: number; worstMs: number } } {
  const WIDE = 1.25;
  const lens = new (camera.constructor as new () => PerspectiveCamera)();
  let seen: number[] = [];
  const at = new Vector3(), atC = new Vector3(NaN, NaN, NaN), fwd = new Vector3(), fwdC = new Vector3();
  let fovC = 0, aspC = 0, moved = 0, chosen = -1e9, stale = true, selections = 0, lastMs = 0, worstMs = 0;
  const RAD = Math.PI / 180;
  const frame = (dt: number, t: number): void => {
    plants.uniforms.time.value = t;
    const now = performance.now();
    const m = camera.matrixWorld.elements;
    if (seen.length !== 16 || m.some((v, i) => v !== seen[i])) { seen = Array.from(m); moved = now; stale = true; }
    if (camera.fov !== fovC || camera.aspect !== aspC) stale = true;
    const st = plants.stats();
    if (!st.ready) return;
    const filling = st.pending > 0 || selections === 0;
    let due = filling;
    if (!due && stale) {
      at.setFromMatrixPosition(camera.matrixWorld);
      fwd.set(-m[8], -m[9], -m[10]);
      const far = at.distanceTo(atC) > 0.05 * Math.max(20, at.length()) || fwd.dot(fwdC) < Math.cos(4 * RAD) || camera.fov !== fovC || camera.aspect !== aspC;
      due = max || now - moved > 160 || (far && now - chosen > 400);
    }
    if (!due) return;
    lens.projectionMatrix.copy(camera.projectionMatrix);
    lens.projectionMatrix.elements[0] /= WIDE;
    lens.projectionMatrix.elements[5] /= WIDE;
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    lens.matrixAutoUpdate = false;
    lens.matrix.copy(camera.matrixWorld);
    lens.matrixWorld.copy(camera.matrixWorld);
    plants.debug.detail = WIDE;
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
  // (a new selection on the next drawn frame, the camera still or not: the budget changed, THE DETAIL RUNGS)
  const again = (): void => {
    stale = true;
    moved = -Infinity;
  };
  return { frame, again, stats: () => ({ selections, lastMs, worstMs }) };
}

/**
 * The bank's feet (mountKit, the bank): each clump's foot (x, y, z on the cliff's mesh) with the plane fitted through
 * its neighbours' feet within 2.5 m (least squares; flat where fewer than four or they lie in a line), and each kit
 * plant grown from it indexed by its own foot. heightAt(x, z) is the plane of the nearest plant's clump within 0.75 m
 * (a plant's foot and the kit's probes half a metre either side of it), less a sink of a quarter of its radius times
 * the slope and 8 cm (a wide crown on a 35-degree bank is let into its uphill side rather than floating off its
 * downhill side, and its shade, laid on the plane, under the mesh's own lumps), or null away from the bank.
 */
class BankFeet {
  private readonly y: Float32Array;
  private readonly gx: Float32Array;
  private readonly gz: Float32Array;
  private readonly low: Uint8Array;
  private readonly cells = new Map<number, number[]>();
  /** per plant: x, z, clump, sink */
  private readonly plants: number[] = [];
  private static readonly R = 0.75;
  constructor(private readonly A: readonly number[], n: number) {
    this.y = new Float32Array(n); this.gx = new Float32Array(n); this.gz = new Float32Array(n); this.low = new Uint8Array(n).fill(1);
    const grid = new Map<number, number[]>();
    const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
    const C = 2.5;
    for (let i = 0; i < n; i++) {
      const k = key(Math.floor(A[i * 5] / C), Math.floor(A[i * 5 + 2] / C));
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
    }
    for (let i = 0; i < n; i++) {
      const x0 = A[i * 5], y0 = A[i * 5 + 1], z0 = A[i * 5 + 2];
      this.y[i] = y0;
      // y - y0 = gx dx + gz dz, through the neighbours (the normal equations of a plane through this foot)
      let sxx = 0, sxz = 0, szz = 0, sxy = 0, szy = 0, m = 0;
      const ci = Math.floor(x0 / C), cj = Math.floor(z0 / C);
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const j of grid.get(key(a, b)) ?? []) {
        const dx = A[j * 5] - x0, dz = A[j * 5 + 2] - z0, dy = A[j * 5 + 1] - y0;
        if (j === i || dx * dx + dz * dz > C * C || Math.abs(dy) > 2.5 * C) continue;
        sxx += dx * dx; sxz += dx * dz; szz += dz * dz; sxy += dx * dy; szy += dz * dy; m++;
      }
      const det = sxx * szz - sxz * sxz;
      if (m >= 3 && det > 1e-3 * (sxx + szz) ** 2) {
        // (no steeper than 60 degrees: a fit across a step of the bank)
        let gx = (sxy * szz - szy * sxz) / det, gz = (szy * sxx - sxy * sxz) / det;
        const g = Math.hypot(gx, gz), cap = Math.tan((60 * Math.PI) / 180);
        if (g > cap) { gx *= cap / g; gz *= cap / g; }
        this.gx[i] = gx; this.gz[i] = gz;
      }
    }
    // the lowest row: no clump below by 0.35 m within 2.5 m downhill (inside 50 degrees of the plane's fall)
    for (let i = 0; i < n; i++) {
      const x0 = A[i * 5], y0 = A[i * 5 + 1], z0 = A[i * 5 + 2], g = Math.hypot(this.gx[i], this.gz[i]);
      const ci = Math.floor(x0 / C), cj = Math.floor(z0 / C);
      for (let a = ci - 1; a <= ci + 1 && this.low[i]; a++) for (let b = cj - 1; b <= cj + 1 && this.low[i]; b++) for (const j of grid.get(key(a, b)) ?? []) {
        const dx = A[j * 5] - x0, dz = A[j * 5 + 2] - z0, dy = A[j * 5 + 1] - y0, d = Math.hypot(dx, dz);
        if (j === i || d > C || dy > -0.35) continue;
        if (g < 0.05 || -(dx * this.gx[i] + dz * this.gz[i]) / (d * g) > 0.64) { this.low[i] = 0; break; }
      }
    }
  }
  /** metres an offset (dx, dz) from clump i's foot runs down its plane's fall */
  downhill(i: number, dx: number, dz: number): number {
    const g = Math.hypot(this.gx[i], this.gz[i]);
    return g < 0.05 ? 0 : -(dx * this.gx[i] + dz * this.gz[i]) / g;
  }
  /** clump i has no clump of the bank below it (by 0.35 m) within 2.5 m: the lowest row, over the cap */
  lowest(i: number): boolean {
    return this.low[i] === 1;
  }
  private static key(x: number, z: number): number {
    return (Math.floor(x / BankFeet.R) + 32768) * 65536 + (Math.floor(z / BankFeet.R) + 32768);
  }
  /** a kit plant at (x, z), grown from clump i, of crown radius r */
  own(x: number, z: number, i: number, r: number): void {
    const p = this.plants.length / 4;
    this.plants.push(x, z, i, 0.08 + 0.25 * r * Math.hypot(this.gx[i], this.gz[i]));
    const k = BankFeet.key(x, z);
    (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(p);
  }
  heightAt(x: number, z: number): number | null {
    return this.heightFrom(x, z, x, z);
  }
  /** The plane of the clump nearest (fx, fz) within R (as heightAt picks it there), at (x, z); null if none. */
  heightFrom(x: number, z: number, fx: number, fz: number): number | null {
    if (this.plants.length === 0) return null;
    const R = BankFeet.R, ci = Math.floor(fx / R), cj = Math.floor(fz / R);
    let best = R * R, bp = -1;
    for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) {
      const list = this.cells.get((a + 32768) * 65536 + (b + 32768));
      if (!list) continue;
      for (const p of list) {
        const d = (this.plants[p * 4] - fx) ** 2 + (this.plants[p * 4 + 1] - fz) ** 2;
        if (d < best) { best = d; bp = p; }
      }
    }
    if (bp < 0) return null;
    const i = this.plants[bp * 4 + 2];
    const A = this.A;
    return this.y[i] + this.gx[i] * (x - A[i * 5]) + this.gz[i] * (z - A[i * 5 + 2]) - this.plants[bp * 4 + 3];
  }
}
