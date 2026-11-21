// Sand to sea island: the ground that is not dune sand, as nodes. Two stones and what grows on them:
//  - the cape's limestone: pale warm grey, in beds a few metres thick that show as ledges on anything steep, broken
//    into blocks, streaked down the cliffs; the tops weathered greyer (colours read off Jack's tripod frame and the
//    long exposure from the hill);
//  - the foothills' ground across the middle: ochre stone in the ravine walls, and on anything gentler a pale dun
//    gravel, sand-coloured where the dunes have blown a little over it;
//  - what grows, which is the room's idea and comes in along the arc: a straw sward in tussocks, scrub that is
//    single tufts beside the dunes, cushions across the foothills and macchia in mats on the cape, reeds and
//    oleander by the wadi. The scrub stands up: its normal is turned by its own height, so a mound has a lit side
//    and a shaded one, and it throws a short shadow down the sun.
// The stone's fracture and pitting come from one grown tile (rock.png, pipeline/island_sand_to_sea_rock.py; no
// photograph is read), laid on the ground from three sides (so a cliff is not a smear) and at three sizes that hand
// over to one another with distance; beds, streaks, tone and plants are a few noises of the world position, read
// from the grown noise tile the sand reads (noise.png; sand.ts has the taps). (A first version computed everything
// per pixel from noise: it took the GPU minutes to compile. A second computed only these few, and they were still a
// third of the frame.)
//
// A tile is read only where it will be seen (sand.ts, tapWhere): not from a side the ground does not face, not at a
// size too fine for the distance, not under sand. Read everywhere, those taps were most of what the stone cost.
// The plants are behind one such branch as well: their noises are read only where something can grow.
import {
  Fn, If, abs, cross, dFdx, dFdy, dot, float, floor, fract, length, max, mix, normalWorld, normalize, positionWorld,
  pow, property, saturate, sign, sin, smoothstep, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { noiseTaps, tapWhere } from './sand';
import { pixelFoot } from '../footprint';
import { type RockTile, bend, rockDetail } from '../rock-detail';
import { karstOrToday } from './cape-ground';

export interface RockOptions {
  /** the rock's detail (rock-detail.ts, E13): its tile and the governor's tier uniform; left out, none */
  detail?: { tile: RockTile; tier: any } | null;
  /** how upright the drawn ground is (ground.ts): nothing is painted growing where it is a face, whatever the normals say */
  upright?: any;
  /** 0 where the ground about (some 8 m) is a cliff, 1 where it is gentle (ground.ts) */
  broad?: any;
  /** rock.png: RGB tangent normal, A height */
  tile: THREE.Texture;
  /** rock-tone.png: a multiplier round mid grey */
  tone: THREE.Texture;
  /** noise.png: four independent noises (sand.ts, noiseTaps) */
  noise: THREE.Texture;
  /** world-space unit normal of the ground (a baked sheet, or the mesh's own) */
  macroNormal?: any;
  /** 0 the foothills' ochre ground, 1 the cape's limestone */
  limestone: any;
  /** 0..1 how much scrub this ground carries */
  vegetation: any;
  /** 0..1 how far along the greening this ground is: 0 the dunes' edge (gravel and the first tufts), 1 the cape's
   * macchia (left out: the limestone's weight) */
  green?: any;
  /** 0..1 water near at hand: the wadi's margin, the head of the cove (left out: none) */
  damp?: any;
  /** 0..1 blown sand lying thin between the stones, as it does beside the dunes (left out: none) */
  dusting?: any;
  /** a tap of the noise tile at a grain of a metre or two, if the caller has one (left out: one is taken here) */
  grain?: any;
  /** unit vector to the sun, world space: the plants throw a short shadow down it (left out: none) */
  sunDir?: [number, number, number];
  /** 0..1 how much of this ground is stone to the eye (left out: all of it); where it is 0 the tiles are not read */
  shows?: any;
  /** which tiles `tile` and `tone` are: 'cc0' the photographed sets packed by island_sand_to_sea_stone.py (stone.webp,
   * stone-tone.webp; the default since round three), 'grown' the grown tile (rock.png, rock-tone.png; `?stone=grown`) */
  stone?: 'cc0' | 'grown';
  /** 0..1 where water runs down the faces (the relief's gullies, relief-shade.ts): the streaks gather there (left out: none) */
  gully?: any;
}

/** The photographed sets' RMS slope as packed (stone.json), and their mean ambient occlusion. */
const STONE = { cliffRms: 0.8515, wornRms: 0.208, cliffAo: 0.8111, wornAo: 0.9632 };
/** Metres one tile covers at each size with the photographed sets (the worn rock is 2 m a tile, the cliff 5.75 m). */
export const STONE_SCALES: [number, number, number] = [2.4, 19, 88];
/** The photographed sets' strength at each size (a multiplier of the packed slope): the worn rock whole near its true
 * size and a few times weaker laid larger (gentle ground is not crumpled at ten metres), the cliff's blocks at half. */
const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** `?scrublean=old`: the scrub's lean from its height's change over a pixel, as before site-2xyb (November 7) */
const SCRUB_LEAN_OLD = _q.get('scrublean') === 'old';
/** Lab: `?cliffgate=old` puts the cape's sheets and the stone's plants back on the ground's normals alone, with the
 *  sheets' old band (round eight, ground.ts: the black blotches on the sea cliffs) */
export const CLIFF_OLD = _q.get('cliffgate') === 'old';
/** The rock's detail (E13): metres a tile at its two sizes, the RMS slope wanted at each, the hollows' darkening at
 *  each, and its share on the stone's gentle ground. Lab: ?rdsizes=a,b ?rdslope=a,b ?rdcav=a,b ?rdgentle=k */
const _nums = (k: string, d: [number, number]): [number, number] => {
  const v = (_q.get(k) ?? '').split(',').map(Number);
  return v.length === 2 && v.every(Number.isFinite) ? [v[0], v[1]] : d;
};
const DETAIL = {
  sizes: _nums('rdsizes', [1.4, 6.5]),
  slope: _nums('rdslope', [0.36, 0.3]),
  cavity: _nums('rdcav', [0.38, 0.34]),
  gentle: Number(_q.get('rdgentle') ?? 0),
};
/** `?cliffshade=old`: the stone's face colour, beds, streaks and the faces' warm bounce on the normal's own slope, as
 *  before round nine (r9-cliff: the grey smudges on the cape's faces, Jack's review of October 15); and the cape's
 *  sheets laid on the orthophoto's black shore (ground.ts) */
export const CLIFF_SHADE_OLD = _q.get('cliffshade') === 'old';
const _lg = (_q.get('limeg') ?? '').split(',').map(Number);
/** The limestone under the day's dome (round three, B7): B2's sky light is blue (the dome's environment), and the
 *  limestone set at 008's value under the old light read blue-grey under it; this warms it back (linear) */
// (measured on the cliffs from 250 m at 10 degrees: 130 129 128 before against 008's cliffs at 143 136 125; 147 136 124
// after. `?capelook=b6` takes it back, with the cape's ground: cape-ground.ts)
/** `?karst=1` (the Mallorca ground lane, November 19, KARST.md): the cape's stone from his own footage's rock, the
 *  karst tiles (pipeline/island_sand_to_sea_karst.py) in place of the marble set, and its colour his pale neutral grey */
const KARST = _q.get('karst') !== '0'; // (on by default since the landing of November 21; ?karst=0 the rock as before)
const LIME_GRADE: [number, number, number] = _lg.length === 3 && _lg.every(Number.isFinite) ? (_lg as [number, number, number])
  : _q.get('capelook') === 'b6' ? [1, 1, 1] : KARST ? [1.06, 1.03, 1.0] : [1.23, 1.12, 0.95];
/** (KARST, round two) today's values beside each karst one: by night the stone goes back to them (cape-ground.ts karstDay) */
const LIME_GRADE_T: [number, number, number] = _lg.length === 3 && _lg.every(Number.isFinite) ? (_lg as [number, number, number])
  : _q.get('capelook') === 'b6' ? [1, 1, 1] : [1.23, 1.12, 0.95];
/** The cape's faces as his photographs show them (round five, s2s-rock-2; `?lime=r4` the faces as they were): pale grey
 *  weathered rock and cream fresh breaks, linear albedo. Measured on his 1242 (the hairpins by day, 5 April): the lit
 *  rock at a median of 202 179 149 (sRGB), the shaded at 146 128 103 and the joints at 57 51 33, against the island's
 *  shaded faces at 95 84 78 (a mauve: the dome's blue sky on a warm albedo). So the faces' albedo is paler, and its blue
 *  is held down so that the sky's blue brings it to his warm grey rather than past it. */
const LIME_R5 = _q.get('lime') !== 'r4';
/** The dark scrub painted onto the cape's ledges (round three) is off since round five: the survey's own crowns stand
 * there as plants, and the painted dots read at a grazing angle as flat black ovals on the sea cliffs (`?facescrub=1`
 * brings them back). */
const FACE_SCRUB = _q.get('facescrub') === '1';
/** Lab (round nine, r9-cliff, the cliff's grey smudges): ?rockdbg=nogrow (nothing painted growing), faceall (every
 *  limestone pixel the faces' stone), notone (no tile tone), cliff (the cliff weight, unlit through gdbg=rock) */
const RDBG_SET = new Set((_q.get('rockdbg') ?? '').split(','));
const RDBG = { has: (k: string) => RDBG_SET.has(k) };
const _sk = (_q.get('streakdark') ?? '').split(',').map(Number);
/** The faces' water streaks at their darkest (a linear multiplier) and the broad streaks' weight (lab: ?streakdark=r,g,b,
 *  ?streakbroad=). Round nine (r9-cliff): they take a fifth of the light where they took three fifths, warm not blue, and the broad ones (7.5 m across, a soft
 *  edge over metres) at half their weight: at 0.4 of the stone, blue-grey, they were the tall grey smears down the faces
 *  that Jack saw as rubbed pencil, and his 008 shows
 *  his faces without them. (?cliffshade=old: as before) */
const STREAK_DARK: [number, number, number] = _sk.length === 3 && _sk.every(Number.isFinite) ? (_sk as [number, number, number])
  : CLIFF_SHADE_OLD ? [0.4, 0.415, 0.44] : KARST ? [0.8, 0.8, 0.8] : [0.82, 0.8, 0.77];
const STREAK_DARK_T: [number, number, number] = _sk.length === 3 && _sk.every(Number.isFinite) ? (_sk as [number, number, number])
  : CLIFF_SHADE_OLD ? [0.4, 0.415, 0.44] : [0.82, 0.8, 0.77];
const STREAK_BROAD = Number(_q.get('streakbroad') ?? (CLIFF_SHADE_OLD ? 0.6 : 0.3));
/** Round nine, second pass (r9-cliff2; the jack-review of October 16: "thin, evenly spaced horizontal lines like ruled
 *  paper" across the cape's faces at 1:1). `?cliff2=old` puts every change of that pass back; `?rules=old` this one. */
export const CLIFF2_OLD = _q.get('cliff2') === 'old';
const RULES_OLD = CLIFF2_OLD || _q.get('rules') === 'old';
// (KARST: his faces on IMG_1664 and IMG_1653, the sun divided out, are a pale neutral grey and whiter where fresh; a
// touch of warmth is kept so that the dome's blue sky brings the shade to his 198 195 192 rather than past it)
const _kf = (k: string, d: [number, number, number]): [number, number, number] => {
  const v = (_q.get(k) ?? '').split(',').map(Number);
  return v.length === 3 && v.every(Number.isFinite) ? (v as [number, number, number]) : d;
};
const FACE_CREAM: [number, number, number] = KARST ? _kf('karstcream', [0.5, 0.49, 0.47]) : [0.415, 0.375, 0.26];
const FACE_GREY: [number, number, number] = KARST ? _kf('karstgrey', [0.37, 0.362, 0.35]) : [0.325, 0.312, 0.252];
const FACE_CREAM_T: [number, number, number] = [0.415, 0.375, 0.26], FACE_GREY_T: [number, number, number] = [0.325, 0.312, 0.252];
const CC0_K = [{ fine: 1.6, cliff: 0.5 }, { fine: 0.55, cliff: 0.5 }, { fine: 0.4, cliff: 0.4 }];

/** Metres of ground one tile covers at each of the three sizes. */
export const ROCK_SCALES: [number, number, number] = [4.2, 19, 88];

function prepare(t: THREE.Texture) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // both are data: the tone is a multiplier round 128, and the normal's y runs down the image's rows, so the image
  // must not be flipped on the way in
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
}

export function rockSurface(o: RockOptions) {
  prepare(o.tile);
  prepare(o.tone);
  const noise = noiseTaps(o.noise);
  const p = positionWorld;
  // The stone is worked out only where it shows (round three, B4: it was a third of the default view's frame, read
  // under the sand and under the cape's own ground as well). Everything it reads from outside is set down before the
  // branch, the pixel's reach included (tapWhere's rule, sand.ts), and what it gives back comes through what was set
  // down; the bushes' lean, a slope taken across the pixel, is worked out after the branch.
  const inMacro = property('vec3'), inNW = property('vec3'), inShows = property('float'), inLime = property('float');
  const inVeg = property('float'), inGreen = property('float'), inDamp = property('float'), inDust = property('float');
  const inGrain = property('vec4'), rX = property('vec3'), rY = property('vec3'), inGully = property('float');
  const outColor = property('vec3'), outN = property('vec3'), outBase = property('vec3'), outBush = property('float');
  const outBushSlope = property('vec3'), outFace = property('float');
  const rise = property('float'); // the plants' height, metres
  const riseSlope = property('vec3'); // its slope along the ground, world (site-2xyb)
  const inUp = property('float'), inBroad = property('float');
  const gate = Fn(() => {
    rX.assign(dFdx(p));
    rY.assign(dFdy(p));
    inNW.assign(normalWorld);
    inMacro.assign(o.macroNormal ?? normalWorld);
    inShows.assign(o.shows ?? float(1));
    inLime.assign(o.limestone);
    inVeg.assign(o.vegetation);
    inGreen.assign(o.green ?? o.limestone);
    inDamp.assign(o.damp ?? float(0));
    inDust.assign(o.dusting ?? float(0));
    if (o.grain) inGrain.assign(o.grain);
    inGully.assign(o.gully ?? float(0));
    inUp.assign(o.upright ?? float(1));
    inBroad.assign(o.broad ?? float(1));
    outColor.assign(vec3(0.25));
    outN.assign(inNW);
    outBase.assign(inNW);
    outBush.assign(0);
    outBushSlope.assign(vec3(0));
    outFace.assign(0);
    rise.assign(0);
    riseSlope.assign(vec3(0));
    If(inShows.greaterThan(0), () => {
      // The ground's normal: the baked half-metre sheet's on gentle ground, and on a steep face the mesh's own. A top-down
      // sheet read on a face steeper than about 45 degrees covers a metre or more of the face with each of its texels, and
      // drew the cliffs as vertical streaks (the director's check of October 8); the faces take their relief from the tile
      // laid from the side below instead.
      const sideOn = smoothstep(0.72, 0.5, inNW.y);
      const N = RDBG.has('meshn') ? inNW : normalize(mix(inMacro, inNW, sideOn));
      const shows = inShows;
      const green = inGreen, damp = inDamp, dusting = inDust;
      // the pixel's reach on the ground, across and down (taken once, here: the taps below sit behind branches)
      const reachX = rX, reachY = rY;
      const footprint = pixelFoot(reachX, reachY).max(1e-4); // (Wyoming's footprint; the long axis under ?fp=old: footprint.ts)
      const cliff = smoothstep(0.80, 0.52, N.y); // from about 37 degrees to about 59
      // What is a face to the stone's colour (round nine, r9-cliff; Jack, October 15: grey shade smeared over everything, like rubbed pencil on white).
      // `cliff` is the normal's own slope, and on the cape's faces the half-metre survey is broken into steps and ledges
      // gentle each at its own size (and the patches' normals call a face gentler than it is, ground.ts): it fell in soft
      // blotches metres across all down the faces. Three things switched on it together: the faces' cream stone against
      // the tops' darker grey (a third darker), the faces' warm bounce (ground.ts; without it a shade reads mauve under
      // the dome's blue sky), and the tiles' cliff tone against the worn rock's. Each blotch went a darker, cooler grey
      // with a soft edge: the smudge. Now a face is a face by the steepest of three: the normal's slope, the drawn
      // triangle's, and (on the limestone) the ground's about 8 m (ground.ts's broad slope): a ledge on a cliff is the
      // face's stone, the cape's tops keep theirs. (The plants are gated on the same measure, round eight.)
      const faceC = CLIFF_SHADE_OLD || !o.upright ? cliff
        : cliff.max(smoothstep(0.8, 0.52, inUp)).max(float(1).sub(inBroad).mul(inLime));
      // The ruled lines (round nine, r9-cliff2). Two things drew thin, evenly spaced horizontals across every face of the
      // cape: the beds' open joints below (a dark line and a lit lip at each bed's foot, beds 3.4 m thick whose thickness
      // follows the dip alone, so they run parallel and evenly, open over 16 m stretches), and the photographed cliff
      // set's occlusion (marble_cliff_03: three or four through-going bedding joints a tile, laid at 2.4, 19 and 88 m,
      // so the same lines repeat at each size; at 50 m they read as brickwork). His photographs of the cape (008, the
      // hairpins) show massive limestone with fractures every way and no bedding lines. So on the limestone the joints
      // and the beds' tone steps are let go, and its faces take the worn set's tone (pits and grit, no direction); the
      // cliff set's relief stays in the normal, where it reads as blocks. The foothills' ochre walls keep their beds.
      // (KARST: the faces' tile is his own face, massive and without beds, so its tone is the faces' again)
      const faceTn = RULES_OLD || KARST ? faceC : faceC.mul(float(1).sub(inLime));
      const bedsK = RULES_OLD ? float(1) : float(1).sub(inLime);
      // a size shows while its blocks (about a tenth of a tile) are wider than a few pixels, and gives way to the next
      const seen = (size: number) => smoothstep(1.0, 3.0, float(size * 0.1).div(footprint));
      // The stone (round three, B4). The grown tile is a net of tilted shards with an RMS slope over 1: laid at three sizes
      // it wrinkled at every scale, crumpled paper at 1:1. The photographed sets (`cc0`) give each kind of ground its own
      // stone: a weathered surface with pits and grit and no shards on gentle ground (the hamada's pavement, the cape's
      // tops), at a slope of about a third at its true size and a tenth when laid larger; a jointed face in blocks and
      // beds on anything steep. Each tap reads both (one RGBA tile), so the taps are the grown tile's.
      const cc0 = o.stone !== 'grown';
      const [s0, s1, s2] = cc0 ? STONE_SCALES : ROCK_SCALES;
      const k0 = seen(s0), k1 = seen(s1);

      // from three sides: each face of the ground takes the tile from the axis it most faces. A side that would carry
      // under a hundredth of the blend carries none, so that it need not be read: ground gentler than about 22 degrees
      // takes the tile from above alone, and only a corner of a cliff takes all three.
      const w0 = pow(abs(N), vec3(5));
      const w1 = w0.div(w0.x.add(w0.y).add(w0.z)).sub(0.01).max(0);
      const w = w1.div(w1.x.add(w1.y).add(w1.z));
      /** the tile at one size: the slope it adds in world axes, its height, and its tone. `counts` and `toneCounts`:
       * nodes that are 0 where this size's relief and its tone will not be used (null: no tone at this size). */
      const layer = (size: number, offset: number, counts: any, toneCounts: any) => {
        // (x-projection: u runs along z and v along y; y-projection: u along x, v along z; z-projection: u along x, v along y)
        const side = (axes: 'zy' | 'xz' | 'xy', k: number, weight: any) => {
          const uv = p[axes].div(size).add(offset * k), dx = reachX[axes].div(size), dy = reachY[axes].div(size);
          return {
            tile: tapWhere(o.tile, uv, dx, dy, weight.mul(counts), cc0 ? [0.5, 0.5, 0.5, 0.5] : [0.5, 0.5, 1, 0.5]),
            tone: toneCounts ? (cc0 ? tapWhere(o.tone, uv, dx, dy, weight.mul(toneCounts), [0.5, 0.5, STONE.cliffAo, STONE.wornAo])
              : tapWhere(o.tone, uv, dx, dy, weight.mul(toneCounts), [0.5, 0.5, 0.5, 1]).rgb) : null,
          };
        };
        const x = side('zy', 1, w.x), y = side('xz', 1.7, w.y), z = side('xy', 2.3, w.z);
        // the slope a tap adds in the tile's own axes (u, v): the grown tile's normal, or the photographed sets', the
        // cliff's on steep ground and the worn rock's on gentle, each at this size's strength
        const at = (t: any) => (cc0 ? mix(t.zw.mul(2).sub(1).mul(sizeK.fine), t.xy.mul(2).sub(1).mul(sizeK.cliff), cliff) : t.xy.mul(2).sub(1));
        const sizeK = cc0 ? CC0_K[size === s0 ? 0 : size === s1 ? 1 : 2] : { fine: 1, cliff: 1 };
        const nx = at(x.tile), ny = at(y.tile), nz = at(z.tile);
        const slope = vec3(0, nx.y, nx.x).mul(w.x)
          .add(vec3(ny.x, 0, ny.y).mul(w.y))
          .add(vec3(nz.x, nz.y, 0).mul(w.z));
        // (with the photographed sets the plants' height cue is the worn rock's own relief across the tile)
        const hOf = (t: any) => (cc0 ? t.z : t.a);
        const height = hOf(x.tile).mul(w.x).add(hOf(y.tile).mul(w.y)).add(hOf(z.tile).mul(w.z));
        // the tone: the grown tile's colour, or the sets' luminance about its mean with their crevices' occlusion
        const toneOf = (t: any) => (cc0
          ? vec3(mix(t.y.mul(mix(float(1), t.w.div(STONE.wornAo), 0.5)), KARST ? t.x : t.x.mul(mix(float(1), t.z.div(STONE.cliffAo), 0.5)), faceTn))
          : t);
        const tone = toneCounts ? toneOf(x.tone).mul(w.x).add(toneOf(y.tone).mul(w.y)).add(toneOf(z.tone).mul(w.z)).mul(2) : vec3(1);
        return { slope, height, tone };
      };
      // (the finest size is used only through k0 and the middle size's tone only through k1; the middle size's height
      // also shapes the scrub, at any distance)
      // (on the cape's faces the finest size's tone too: the grain at 10 to 30 m, round five)
      const faceTone = LIME_R5 && cc0 ? shows.mul(k0).mul(faceC).mul(inLime) : null;
      const a = layer(s0, 0.0, shows.mul(k0), faceTone), b = layer(s1, 0.37, shows, shows.mul(k1)), c = layer(s2, 0.71, shows, shows);
      // The foothills' ground is not broken rock but gravel and scree lying on it, on anything that will hold them:
      // there the tile's blocks are let go (a third of their relief and of their tone), and the ravine walls and the
      // cape keep them whole.
      const foothill = float(1).sub(inLime);
      const gravel = smoothstep(0.68, 0.87, N.y).mul(foothill); // gentler than about 40 degrees
      // (the tile's own relief is strong, RMS slope over 1: from a metre away at full strength it is crumpled paper)
      const slope = (cc0 ? a.slope.mul(k0).add(b.slope.mul(k1)).add(c.slope)
        : a.slope.mul(k0).mul(0.32).add(b.slope.mul(k1).mul(0.6)).add(c.slope.mul(0.75))).mul(mix(float(1), float(0.35), gravel));

      // beds: the stone lies in layers that dip a few degrees along the cape; each has its own tone, and on a steep
      // face an open joint is a dark line with a lit lip under it
      const dip = p.y.add(p.x.mul(0.05)).add(p.z.mul(0.02)).add(noise.solid(p, 1 / 0.011, 1 / 0.011, 0.19, 0.71).mul(3.5));
      // (a bed's thickness is a noise of the dip alone: a straight walk across the tile. The joints' noise below is the
      // map's, and each bed has its own stretch of the tile.)
      const bedCoord = dip.div(3.4).add(noise.at(dip.mul(0.31 * 0.8), dip.mul(0.31 * 0.6), 0.29, 0.61).y.mul(0.9));
      const bedId = floor(bedCoord);
      const bedAt = fract(bedCoord);
      const bedTone = fract(sin(bedId.mul(12.9898)).mul(43758.5453)).sub(0.5);
      const open = smoothstep(-0.15, 0.45, noise.at(p.x.mul(0.06).add(bedId.mul(17.31)), p.z.mul(0.06).add(bedId.mul(29.77))).z);
      const jointSeen = smoothstep(1.0, 3.0, float(0.9).div(footprint));
      const joint = float(1).sub(smoothstep(0.0, 0.09, bedAt).mul(smoothstep(1.0, 0.88, bedAt))).mul(open).mul(faceC).mul(jointSeen).mul(RDBG.has('nojoint') ? 0 : 1).mul(bedsK);
      const ledge = smoothstep(0.09, 0.2, bedAt).mul(smoothstep(0.34, 0.2, bedAt)).mul(open).mul(faceC).mul(jointSeen).mul(RDBG.has('nojoint') ? 0 : 1).mul(bedsK); // the lip
      const n0 = normalize(N.add(slope.mul(RDBG.has('noslope') ? 0 : 0.85)).add(vec3(0, ledge.mul(0.5), 0)));
      // The detail (E13, night of November 6-7; rock-detail.ts): the cliff set's own relief at 1.4 and 6.5 m, hex-tiled
      // and turned, so no copy of it lines up; on the faces only (ground.ts's measure, which takes in the ledges on a
      // cliff), where his eye found the stone smooth; the gentle stone keeps its own worn tile. It bends the normal and darkens the hollows; the ledge under him (jack-ledge.ts) wears this
      // material too, so the faces round it now carry relief of the same kind.
      const det = o.detail ? rockDetail({
        p, n: N, dpx: reachX, dpy: reachY, tile: o.detail.tile, tier: o.detail.tier, salt: 5,
        sizes: DETAIL.sizes, slope: DETAIL.slope, cavity: DETAIL.cavity,
        // (and none under the sea, where the water hides it: the sea bed's faces were most of its cost from the orbit)
        shows: shows.mul(mix(float(DETAIL.gentle), float(1), faceC)).mul(smoothstep(-2.5, -0.5, p.y)),
      }) : null;
      const n = det ? bend(n0, det.grad) : n0;

      // colour
      const slow = noise.solid(p, 38, 38, 0.57, 0.09).mul(0.5).add(0.5);
      // one fine tap for three small things: the gravel's speckle (x, which also says where a plant has dried to
      // straw), the grass's tussocks (y) and each plant's own green (z). Its grain is a metre and a half, a few pixels
      // from the nearest view; from further off it is let go before it can crawl. (The ground has such a tap already,
      // for the sand's edge, and hands it over.)
      const fine = (o.grain ? inGrain : noise.at(p.x.div(1.6), p.z.div(1.6), 0.21, 0.58)).mul(smoothstep(1.5, 0.6, footprint));
      // The cape's limestone at his day frame's value (008: the lit faces at a median of 141 135 125, a warm mid grey, not
      // white; the orthophoto's bare stone is scaled to the same albedo in cape-ground.ts, so the two meet at a cliff's lip)
      const lime = karstOrToday(mix(vec3(0.25, 0.245, 0.236), vec3(0.32, 0.314, 0.302), slow),
        mix(vec3(0.20, 0.188, 0.165), vec3(0.285, 0.268, 0.235), slow)); // the faces
      const limeTop = karstOrToday(vec3(0.27, 0.267, 0.26), vec3(0.215, 0.212, 0.2)); // weathered tops and gentle ground: greyer
      const limeCliff = karstOrToday(mix(vec3(0.28, 0.275, 0.265), vec3(0.35, 0.344, 0.33), slow),
        mix(vec3(0.225, 0.21, 0.185), vec3(0.31, 0.29, 0.255), slow)); // fresh faces: a little warmer
      // the foothills (the Atlas's southern feet): ochre stone in the ravine walls, and on gentle ground a pale dun
      // gravel, the colour of the sand where the dunes have blown a little over it
      const ochre = mix(vec3(0.47, 0.31, 0.18), vec3(0.60, 0.43, 0.26), slow);
      const ochreCliff = mix(vec3(0.50, 0.30, 0.16), vec3(0.63, 0.45, 0.27), slow);
      const dun = mix(mix(vec3(0.62, 0.44, 0.25), vec3(0.76, 0.57, 0.35), slow), vec3(0.8, 0.45, 0.16), dusting.mul(0.65))
        .mul(float(1).add(fine.x.mul(0.25)));
      const flat = smoothstep(0.86, 0.97, N.y);
      let stone: any = mix(
        mix(mix(ochre, ochreCliff, cliff), dun, gravel),
        mix(mix(lime, limeTop, flat.mul(0.7)), limeCliff, faceC).mul(karstOrToday(vec3(...LIME_GRADE), vec3(...LIME_GRADE_T))),
        inLime,
      );
      const streak = smoothstep(0.1, 0.7, noise.solid(p, 1 / 0.22, 1 / 0.018, 0.83, 0.37)).mul(faceC);
      let tone: any = mix(vec3(1), mix(vec3(1), b.tone, k1.mul(0.85)).mul(mix(vec3(1), c.tone, 0.7)), mix(float(1), float(0.35), gravel));
      // (the tile's height is the stone's true height, blocks and all, so it is not used to darken hollows: the tone
      // sheet already carries the joints and pits)
      const hollow = float(0);
      // On the cape's faces, from the side (every noise here is of all three axes: noise.solid turns its pattern over down
      // a face, so nothing is combed down a cliff): the red iron stain of his frame 008, in broad patches and in runs down
      // the face, most near the foot; and the sparse dark scrub rooted on the ledges, single bushes a metre or two across,
      // which fade to their mean darkening before they are under a pixel or two.
      const onFace = faceC.mul(inLime);
      const stainPatch = noise.solid(p, 16, 10, 0.41, 0.17).mul(0.6).add(noise.solid(p, 3.2, 12, 0.07, 0.93).mul(0.5));
      // (KARST: his faces' rust-salmon scars are fewer and smaller than the stain was: a higher threshold, and paler)
      const ironAt = stainPatch.add(smoothstep(70, 4, p.y).mul(0.25));
      const iron = (KARST ? smoothstep(0.5, 0.85, ironAt) : smoothstep(0.22, 0.62, ironAt)).mul(onFace).mul(RDBG.has('noiron') ? 0 : 1);
      const scrubField = noise.solid(p, 2.4, 1.8, 0.71, 0.29).add(ledge.mul(0.5)).add(noise.solid(p, 11, 8, 0.33, 0.61).mul(0.35));
      const scrubSeen = smoothstep(1.4, 0.45, footprint);
      const scrubDots = (cc0 ? smoothstep(0.7, 0.78, scrubField) : smoothstep(0.66, 0.74, scrubField)).mul(onFace).mul(FACE_SCRUB || !LIME_R5 ? 1 : 0);
      // The cape's faces, round five (s2s-rock-2). His limestone: cream where it broke fresh, grey where it has weathered,
      // in patches of metres to tens of metres; grey-black streaks run down the fall line where water runs (thin and
      // broad, gathered in the relief's gullies); the bedding joints dark, and joints across each bed that stop at the
      // bed (each bed its own set, along the face's strike: the x and z sets as the face turns). The photographed tile's
      // grain at its finest size, and its crack net at 19 m let down (at 1:1 it drew the joints as lines on a sheet).
      let faceK: any = float(0), faceStreak: any = float(0), faceJoint: any = float(0);
      if (LIME_R5) {
        faceK = RDBG.has('faceall') ? inLime : faceC.mul(inLime);
        const fresh = smoothstep(0.3, 0.75, noise.solid(p, 13, 9, 0.53, 0.27).mul(0.5).add(0.5)
          .add(noise.solid(p, 4.2, 3.1, 0.19, 0.83).mul(0.18)).add(slow.sub(0.5).mul(0.35)).sub(flat.mul(0.3)));
        const faceStone = mix(karstOrToday(vec3(...FACE_GREY), vec3(...FACE_GREY_T)), karstOrToday(vec3(...FACE_CREAM), vec3(...FACE_CREAM_T)), RDBG.has('nofresh') ? float(0.5) : fresh);
        stone = mix(stone, faceStone, faceK);
        if (cc0) tone = mix(tone, mix(vec3(1), a.tone, k0.mul(0.75)).mul(mix(vec3(1), b.tone, k1.mul(0.5))).mul(mix(vec3(1), c.tone, 0.55)), faceK);
        const thinSeen = smoothstep(0.9, 0.3, footprint);
        const thin = noise.solid(p, 1.7, 24, 0.13, 0.57).mul(thinSeen);
        const broad = noise.solid(p, 7.5, 40, 0.77, 0.31);
        const gully = saturate(inGully);
        faceStreak = smoothstep(0.32, 0.85, thin.mul(0.55).add(broad.mul(STREAK_BROAD)).add(gully.mul(0.55)).add(0.12)).mul(faceK).mul(_q.get('streaks') === '0' ? 0 : 1);
        // (KARST, round two: the streaks are a noise 1.7 m across and 24 m tall, water down a sheer face; on the brink's
        // rounded upper face, which the survey draws at 50 to 70 degrees and the faces' measure calls a face, they drew
        // long combed lines down the ground he stood on (1663, 1662). Under the switch only the sheer faces take them)
        if (KARST) faceStreak = faceStreak.mul(smoothstep(0.42, 0.26, N.y));
        // (the joints across a bed are fissures, not ruled lines: each wanders by up to half a metre over a metre or two
        // of height, runs for part of its bed only, and is a few centimetres wide, wider where it opens; at 10 m straight
        // joints 7 cm wide read as bars and at 30 m, with the beds, as brickwork)
        const sp = 5.3;
        const across = (coord: any, ou: number) => {
          const wn = noise.at(p.y.div(1.6).add(bedId.mul(5.17)), coord.div(sp).floor().mul(0.71), ou, 0.29);
          const c2 = coord.add(wn.x.mul(0.55)).add(wn.y.mul(0.2));
          const f = fract(c2.div(sp).add(bedId.mul(0.379)));
          const d = f.min(float(1).sub(f)).mul(sp);
          const jw = wn.z.mul(0.5).add(0.5).mul(0.035).add(0.012);
          const runs = smoothstep(0.05, 0.35, noise.at(p.y.div(2.3).add(ou * 7), coord.div(sp).floor().mul(1.37).add(bedId), 0.41, ou).w);
          return float(1).sub(smoothstep(jw.mul(0.5), footprint.max(jw), d)).mul(saturate(jw.mul(1.6).div(footprint))).mul(runs);
        };
        const openX = smoothstep(0.15, 0.5, noise.at(p.z.mul(0.09), bedId.mul(3.1), 0.37, 0.71).y);
        const openZ = smoothstep(0.15, 0.5, noise.at(p.x.mul(0.09), bedId.mul(3.1), 0.71, 0.37).y);
        faceJoint = across(p.z, 0.13).mul(openX).mul(w.x).add(across(p.x, 0.57).mul(openZ).mul(w.z)).div(w.x.add(w.z).max(1e-3)).mul(faceK)
          .mul(smoothstep(1.0, 3.0, float(0.5).div(footprint)));
      }
      outFace.assign(faceK);
      if (RDBG.has('notone')) tone = vec3(1);
      const rockColor = stone.mul(tone)
        .mul(float(1).add(bedTone.mul(RDBG.has('nobed') ? 0 : 0.13).mul(bedsK)))
        .mul(float(1).sub(saturate(joint.mul(cc0 ? (LIME_R5 ? mix(float(0.26), float(0.36), faceK) : 0.26) : 0.5)
          .add(streak.mul(mix(float(0.2), float(0), faceK))).add(hollow).add(faceJoint.mul(0.45)))))
        .mul(mix(vec3(1), karstOrToday(vec3(...STREAK_DARK), vec3(...STREAK_DARK_T)), faceStreak))
        .mul(mix(vec3(1), karstOrToday(vec3(1.12, 0.8, 0.64), vec3(1.3, 0.93, 0.72)), iron.mul(0.75)))
        .mul(float(1).sub(onFace.mul(0.1).mul(float(1).sub(scrubSeen))));
      // (the scrub on the ledges is the maquis' dark olive, not near black: at 0.022 it read as holes and black marks down
      // the cliff at 1:1. With the grown tile it stays as it was.)
      const faceColor = mix(det ? rockColor.mul(det.tone) : rockColor, cc0 ? vec3(0.052, 0.068, 0.034) : vec3(0.022, 0.027, 0.017), scrubDots.mul(scrubSeen));

      // What grows, in the order it comes along the arc: dry grass, a thin straw sward in tussocks that knits and turns
      // olive as the ground greens; scrub, which begins as single tufts beside the dunes, is cushions across the
      // foothills and mats of macchia on the cape; and by water, reeds and oleander, the freshest green. None on a cliff.
      //
      // All of it is worked out only where something can grow: on land, where stone shows, off the cliffs, where the
      // sheets give any cover at all. That is under a third of the ground the eye sees (the rest is sand, sea bed and
      // cliff), and the plants' four noises are not read anywhere else. The rule for a branch is tapWhere's (sand.ts):
      // everything it is handed is set down by assignment before it, it measures no pixel's reach inside, and what it
      // gives back it gives through what was set down. (The fill colour is the stone's, so a pixel beside the branch
      // is right too.)
      // (and none where the drawn ground is a face, whatever its normal says, nor on the cape's limestone where the
      // ground about it is a cliff (ground.ts's broad slope): the plants on its ledges stand there as the kit's, and
      // painted mats under them drew dark smudges down the sea cliffs, round eight)
      const grows = float(1).sub(o.upright ? cliff.max(smoothstep(0.8, 0.52, inUp)).max(float(1).sub(inBroad).mul(inLime)) : cliff);
      const arrives = mix(float(0.52), float(1), smoothstep(0.0, 0.5, green)); // (beside the dunes, the first tufts)
      // the cover: on the cape what the sheet says, as it was; in the foothills the sheet (hollows, ravine floors and
      // the wadi's banks carry more) coming in along the arc, and more by water
      const sheetCover = mix(inVeg.mul(1.25).add(0.2).add(damp.mul(0.7)).mul(arrives), inVeg.mul(1.35), inLime);
      const swardCover = saturate(inVeg.mul(1.7).add(0.2).add(damp.mul(0.7)).mul(smoothstep(0.02, 0.5, green)))
        .mul(mix(float(1), float(0.3), inLime)); // (the cape's tops stay weathered stone between the mats)
      const canGrow = shows.mul(grows).mul(RDBG.has('nogrow') ? 0 : 1).mul(smoothstep(0.2, 0.6, p.y)).mul(sheetCover.max(swardCover).sub(0.03));
      const grownOver = Fn(() => {
        const out = property('vec4'); // the ground's colour with what grows on it, and how much of it is scrub
        const P = property('vec3'), Nn = property('vec3'), stoneC = property('vec3'), toneB = property('vec3'), grain = property('vec3');
        const g = property('vec4'), h = property('vec4'), q = property('vec4');
        P.assign(p);
        Nn.assign(N);
        stoneC.assign(faceColor);
        toneB.assign(mix(vec3(1), b.tone, k1.mul(0.6)));
        grain.assign(fine.xyz);
        g.assign(vec4(green, damp, inVeg, inLime));
        h.assign(vec4(sheetCover, swardCover, grows, slow));
        q.assign(vec4(a.height.mul(k0), b.height, foothill, smoothstep(1.2, 0.5, footprint)));
        out.assign(vec4(faceColor, 0));
        rise.assign(0);
        If(canGrow.greaterThan(0), () => {
          const greenH = g.x, dampH = g.y, vegH = g.z, limeH = g.w, growsH = h.z, slowH = h.w, bH = q.y;
          // The scrub is a slow noise of three sizes (each 2.3 times finer than the last, flattened to 0.35 in height),
          // cut at a level the cover sets. Which sizes carry it is how the plants grow along the arc: the finer two for
          // tufts, the largest for mats (on the cape the weights are 1, 0.55, 0.3).
          const mats2 = (at: any, i: number, ou: number, ov: number) => noise.solid(at, 7.5 / 2.3 ** i, 7.5 / 2.3 ** i / 0.35, ou, ov);
          const m0 = mats2(P, 0, 0.07, 0.39), m1 = mats2(P, 1, 0.45, 0.85), m2 = mats2(P, 2, 0.91, 0.21);
          const grown = smoothstep(0.2, 0.9, greenH);
          const w0 = mix(float(0.15), float(1), grown), w1 = mix(float(0.9), float(0.55), grown);
          const fray = m2.mul(mix(float(0.42), float(0.15), grown)).add(bH.sub(0.5).mul(0.22));
          const body = m0.mul(w0).add(m1.mul(w1)).mul(0.5).add(0.5);
          const field = body.add(fray);
          const patch = noise.solid(P, 31, 31, 0.35, 0.65).mul(0.5).add(0.5);
          // (in the foothills the plants stand in companies: the slow patches count for more there)
          const cover = saturate(h.x.mul(mix(patch.mul(1.5).add(0.1), patch.mul(0.9).add(0.4), limeH)));
          const level = float(1).sub(cover.mul(0.72));
          const there = smoothstep(0.02, 0.1, cover).mul(growsH);
          const bush = smoothstep(level, level.add(0.07), field).mul(there);

          // the grass under and between it: soft patches of a slower noise that close up as the cover grows, in tussocks
          const swardField = m0.mul(0.45).add(patch.sub(0.5).mul(1.5)).add(grain.y.mul(0.6)).mul(0.5).add(0.5);
          const swardLevel = float(1.02).sub(h.y.mul(0.95));
          const sward = smoothstep(swardLevel, swardLevel.add(0.32), swardField).mul(growsH).mul(smoothstep(0.55, 0.85, Nn.y))
            .mul(mix(float(0.5), float(1), smoothstep(-0.25, 0.2, grain.y))); // (a tussock, then stones, then a tussock)
          const lush = saturate(greenH.mul(0.75).add(dampH.mul(0.9)).add(vegH.sub(0.3).mul(0.5)));
          const lushHere = lush.add(grain.z.mul(0.4));
          const grass = mix(mix(vec3(0.5, 0.41, 0.19), vec3(0.3, 0.31, 0.12), smoothstep(0.2, 0.75, lushHere)), vec3(0.16, 0.21, 0.065), smoothstep(0.75, 1.2, lushHere))
            .mul(float(1).add(grain.y.mul(0.45)));

          // a plant's own green: olive and the grey-green of sage in the dry foothills (some of it dried to straw),
          // deepening to the macchia's dark green on the cape, fresher by water; its crown paler than its skirts
          const crown = saturate(q.x.add(bH.mul(0.6)).add(slowH.mul(0.25)));
          const kind = saturate(m1.mul(1.6).add(grain.z).add(0.5));
          const dryLeaf = mix(vec3(0.1, 0.14, 0.045), vec3(0.29, 0.31, 0.19), smoothstep(0.2, 0.8, kind));
          const wetLeaf = mix(vec3(0.05, 0.11, 0.028), vec3(0.2, 0.24, 0.07), smoothstep(0.35, 0.8, kind)); // oleander, then reeds
          // (its skirts no darker than this: in the cape's own shadow a deeper green fell under the tone curve's toe and
          // printed thousands of pure-black pixels, which read as holes)
          const macchia = mix(mix(vec3(0.052, 0.072, 0.036), vec3(0.095, 0.115, 0.05), crown), vec3(0.11, 0.115, 0.05), kind.sub(0.5).mul(0.5).max(0));
          const straw = smoothstep(0.15, 0.5, grain.x.add(m2.mul(0.6))).mul(float(1).sub(lush.mul(0.8))).mul(0.75);
          const leaf = mix(mix(mix(dryLeaf, macchia, smoothstep(0.35, 1.0, greenH)), wetLeaf, dampH.mul(q.z).mul(0.8)), vec3(0.4, 0.34, 0.16), straw)
            .mul(toneB)
            .mul(mix(float(0.66), float(1.16), crown));
          // A mat stands up: its height is the same field that cuts it (knee-high tufts, head-high macchia), with
          // each crown a bump on it while a crown is wider than a pixel or two. Its skirts are darker than its top.
          const tall = mix(float(0.7), float(2.4), grown);
          const dome = smoothstep(level.sub(0.02), level.add(0.3), body.add(m2.mul(mix(float(0.08), float(0.22), q.w))));
          // and it throws a shadow as long as it is tall (the afternoon sun stands at 34 degrees): the same field, read
          // that far towards the sun, says whether a plant stands there
          let shade: any = float(0);
          if (o.sunDir) {
            const [sx, sy, sz] = o.sunDir, flatLen = Math.hypot(sx, sz) || 1;
            const reach = Math.min(flatLen / Math.max(sy, 0.2), 3) * 0.75;
            const Ps = P.add(vec3(sx / flatLen, 0, sz / flatLen).mul(tall.mul(reach)));
            const sunward = mats2(Ps, 0, 0.07, 0.39).mul(w0).add(mats2(Ps, 1, 0.45, 0.85).mul(w1)).mul(0.5).add(0.5).add(fray);
            shade = smoothstep(level, level.add(0.1), sunward).mul(there).mul(float(1).sub(bush));
          }
          const foot = float(1).sub(smoothstep(level.sub(0.08), level, field).mul(0.22).mul(there)).mul(float(1).sub(shade.mul(0.42)));

          out.assign(vec4(mix(mix(stoneC, grass, sward.mul(0.8)).mul(foot), leaf.mul(mix(float(0.7), float(1.2), dome)), bush), bush));
          rise.assign(dome.mul(there).mul(tall));
          // (its slope along the ground: the same field a quarter metre on, two ways across the ground's own plane)
          if (!SCRUB_LEAN_OLD) {
            const E = 0.25;
            const domeAt = (Q: any) => smoothstep(level.sub(0.02), level.add(0.3),
              mats2(Q, 0, 0.07, 0.39).mul(w0).add(mats2(Q, 1, 0.45, 0.85).mul(w1)).mul(0.5).add(0.5).add(mats2(Q, 2, 0.91, 0.21).mul(mix(float(0.08), float(0.22), q.w))));
            const t1 = normalize(cross(Nn, vec3(0, 0, 1)).add(vec3(1e-4, 0, 0))), t2 = cross(t1, Nn);
            const k = there.mul(tall).div(E);
            riseSlope.assign(t1.mul(domeAt(P.add(t1.mul(E))).sub(dome).mul(k)).add(t2.mul(domeAt(P.add(t2.mul(E))).sub(dome).mul(k))));
          }
        });
        return out;
      })();
      outColor.assign(RDBG.has('cliff') ? vec3(cliff) : grownOver.rgb);
      outBush.assign(grownOver.a);
      outN.assign(n);
      outBase.assign(N);
      outBushSlope.assign(a.slope.mul(k0).mul(1.2).add(b.slope.mul(k1).mul(0.9)));
    });
    return float(0);
  })();
  // (every value set in the branch is read with `gate` in the sum, so it is read after the branch)
  const bush = outBush.add(gate);
  // and the slope of that height, taken across the pixel, turns the normal, so every mound has a side to the sun and
  // a side in shade. (The slope of a height from its change over one pixel: Mikkelsen's surface gradient.)
  const stands = rise.add(bush.mul(0));
  const N = outBase.add(gate), reachX = rX.add(gate), reachY = rY.add(gate);
  const up: any = N; // (the typings take a normalized node for a vec2)
  const r1 = cross(reachY, up), r2 = cross(up, reachX);
  const det = dot(reachX, r1);
  // (site-2xyb, the proxy of November 7: a strip of fine woven dots down the knob's grazing flank below his ledge, at
  // -26.35,144.13,-212.20, there with the near shadow maps off too: not shadow. It was this lean. Taken from the height's
  // change over a pixel it divides by how the pixel lies on the drawn triangle, and on that flank, seen at a graze, the
  // relief's small facets turned it from one 2x2 block of pixels to the next: the mats' normal swung block by block,
  // and where the sun grazes that reads as woven light and shade. Now the slope is the mounds' own field read a
  // quarter metre on across the ground (riseSlope, in the branch): smooth, and the same mounds. ?scrublean=old as before)
  const lean0 = SCRUB_LEAN_OLD
    ? r1.mul(dFdx(stands)).add(r2.mul(dFdy(stands))).mul(sign(det)).div(abs(det).max(1e-6))
    : riseSlope.add(gate);
  const lean = lean0.mul(float(1.5).div(length(lean0).max(1.5))); // (no steeper than a bush is)
  const bushN = normalize(N.sub(lean).add(outBushSlope.add(gate)));

  return {
    color: outColor.add(gate),
    normal: normalize(mix(outN.add(gate), bushN, bush)),
    roughness: mix(float(0.88), float(0.97), bush),
    bush,
    /** 0..1 the cape's limestone faces as round five draws them (0 under ?lime=r4) */
    face: outFace.add(gate),
  };
}
