// The goats' ledge on the north cliff below his tripod (Jack, November 7: "if I looked off to the left side, so facing
// the lighthouse ... this portion of the cliff that kind of jutted out below me to the left, pretty far down ... at
// least 20, 30, 40 feet off of the sheer part ... the rocks had like orange stuff on them. There was like thick,
// luscious grass. There were trees, a bunch of rocks ... two goats"; docs/ideation/2026-11-07-mallorca-goats-ledge.
// verbatim.md; his photograph mallorca-20250406-009, DSC_6232, 19:09, 65 mm, handheld).
//
// WHERE IT IS. His photograph's camera, solved against the 2024 survey's bare earth (the shelf's lip against the sea,
// photo against a ray-cast of the 0.5 m heights, within 0.15 degrees along the whole lip): the brink 20 m WNW of his
// tripod, looking NNW 66 degrees down. The ledge it shows is in the survey and in the island's own heights (the 0.5 m
// window, within 0.5 m): a band of the cliff 45 m along it and 8 to 14 m out from the face above, 97 to 124 m over the
// sea (60 m under his tripod), about 40 degrees at a metre's size, its lip at 100 to 109 m over the sheer drop. The
// outline below is the survey's (slope under 55 degrees at 1 m, 97 to 127 m, the band joined to the goats' place),
// in world metres (the lane's notes: Portfolio/builds/fleet-2026-11-07/mallorca-ledge-log.md).
//
// WHY THE ISLAND DREW IT AS CLIFF. ground.ts lays the cape's own ground only where the slope over about 8 m is gentle
// (round eight's `broadK`, which keeps the orthophoto's shade and bush crowns off the cliffs' ledges), and over 8 m this
// one is 54 degrees: it took rock.ts's bare cliff stone. The orthophoto was flown with the north cliff in shade (the
// ledge's tone there 0.018 against 0.15 to 0.3 for lit limestone), so the sheets hold nothing of its green either; and
// the survey's canopy sees its shrubs but not its grass. So this file gives it its own ground, laid by its own mask:
//  - the turf (ledgeSurface, read by ground.ts): his photograph's grass, dark and lit greens in clumps of a few
//    decimetres to two metres with dry stems and red earth between, the cape's limestone breaking through where the
//    ledge steepens past 50 degrees, at its lip and along its foot under the face, with orange lichen on the stone;
//  - its plants (ledgeTufts, ledgeCrowns, drawn by the cape's plant kit): the carritx grass's tussocks thick over the
//    turf, Helichrysum among them, lentisk and a few small Aleppo pines toward its north-east end where his
//    photograph's right side is dark with shrubs;
//  - its rocks (createLedgeRocks): bedded limestone blocks along the lip facing the sea and scattered over the turf,
//    pale where lit and orange with lichen on their tops (his 009: 211 194 180 lit, the lichen 216 144 74);
//  - the two goats (goats.ts), where his photograph has them;
//  - (evening of November 7) the goats' brink as heaps of weathered limestone (night of November 7: rounded, half
//    buried, crusted with lichen, carritx between the heaps; createBrinkRubble, brinkTufts; `?brink=old` the smooth
//    stone before), and the ledge's life carried round it and up the slope toward his tripod: lichened stones and the
//    ledge's lichen and green on the cliff's own stone round it (slopeStones, slopePaint), and (night of November 7) on
//    the gentler ground above the cliff drifts of carritx and Helichrysum, thinning toward his tripod (slopeTufts;
//    `?slopelife=old` the ledge alone on the bare slope before).
// `?ledge=old`: none of it (the ledge as before November 7). `?goats=0`: the ledge without its goats.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, dFdx, dFdy, float, length, max, min, mix, mx_noise_float, normalWorld, normalize, positionGeometry, positionWorld, property,
  smoothstep, texture, transformNormalToView, vec2, vec3, vec4,
} from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PlantRecord } from '../kit/plants';
import type { IslandContext } from '../types';
import { noiseTaps } from './sand';
import { KARST } from './cape-ground';
import type { ScreeExtra } from './scree-core';

const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** the ledge as built from November 7 (false: `?ledge=old`, as before) */
export const LEDGE_ON = _q.get('ledge') !== 'old';
/** the goats' brink as heaps of rounded, lichened limestone (createBrinkRubble; false: `?brink=old`, the smooth stone
 *  between the goats as before the evening of November 7) */
export const BRINK_ON = LEDGE_ON && _q.get('brink') !== 'old';
/** the ledge's life carried up the slope toward his tripod: Helichrysum and lichened stones, thinning away from it
 *  (slopeStones, slopeTufts; false: `?slopelife=old`, the ledge the only green on the bare slope, as before) */
export const SLOPE_LIFE_ON = LEDGE_ON && _q.get('slopelife') !== 'old';

/** The survey's outline of the ledge, world metres (x, z), the sea side at the least z */
export const LEDGE_OUTLINE: [number, number][] = [
  [-160.58, -245.19], [-166.23, -249.45], [-172.6, -248.05], [-174.72, -248.76], [-176.48, -250.54], [-177.9, -249.83],
  [-180.38, -250.19], [-182.15, -248.43], [-183.56, -248.43], [-184.97, -249.85], [-186.04, -248.79], [-189.57, -249.51],
  [-192.4, -248.81], [-196.29, -252.0], [-197.0, -251.29], [-196.64, -250.23], [-198.42, -248.47], [-201.25, -249.18],
  [-204.08, -246.36], [-205.5, -246.36], [-208.32, -249.2], [-210.09, -248.14], [-215.39, -251.34], [-216.1, -250.63],
  [-211.86, -246.38], [-209.38, -248.14], [-207.27, -246.01], [-207.98, -244.6], [-207.27, -243.89], [-205.15, -243.88],
  [-201.97, -240.69], [-200.56, -240.69], [-197.03, -237.85], [-195.61, -239.26], [-192.78, -237.84], [-190.3, -240.31],
  [-181.81, -240.29], [-179.34, -239.23], [-176.15, -241.69], [-170.14, -239.2], [-166.6, -242.73], [-163.06, -242.72],
];
/** where the two goats stand in his photograph (world x, z), from the solved camera, and which way each faces (goats.ts:
 *  the goat faces world (cos heading, 0, sin heading); his frame's right is world (0.92, 0.40), the camera's forward
 *  (0.40, -0.92) crossed with up): A grazing along the slope toward the frame's right, B walking toward the frame's
 *  left (its head at the left end in his photograph). His A's pixel falls on the steep brink of the drop in the
 *  island's ground (65 degrees), so A stands 1.3 m upslope of it and 0.95 m along the contour, where it shows within
 *  a few pixels of his A from his camera. (Until the evening of November 7 the frame's right was taken as (0.92,
 *  -0.40): A faced 45 degrees away from his lens, seen end-on, and B toward it; and A was moved upslope along +z,
 *  80 px right of his A.) */
export const LEDGE_GOATS: { x: number; z: number; heading: number }[] = [
  { x: -193.15, z: -249.9, heading: Math.atan2(0.4, 0.92) },
  { x: -190.4, z: -248.4, heading: Math.atan2(-0.4, -0.92) },
];
/** the mask's rectangle (world) and its cell */
const RECT = { x0: -222, x1: -154, z0: -258, z1: -232 };
const CELL = 0.25;
/** the mask texture's own rectangle: RECT, and with the slope's life (SLOPE_LIFE_ON) wider, round the ledge and up to the
 *  brink under his tripod (the same cells: its RGB the same where RECT has them) */
const MASK = { x0: -234, x1: -146, z0: -258, z1: -212 };

/** inside the outline (even-odd) */
function inside(x: number, z: number): boolean {
  let c = false;
  const P = LEDGE_OUTLINE;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** the lip's z (the outline's least z) and the foot's (its greatest) at each x of the mask's columns (from x0) */
function edges(nx: number, x0 = RECT.x0): { lip: Float32Array; foot: Float32Array } {
  const lip = new Float32Array(nx).fill(NaN), foot = new Float32Array(nx).fill(NaN);
  const P = LEDGE_OUTLINE;
  for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * CELL;
    for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
      const [x1, z1] = P[a], [x2, z2] = P[b];
      if ((x1 <= x && x2 > x) || (x2 <= x && x1 > x)) {
        const z = z1 + ((x - x1) / (x2 - x1)) * (z2 - z1);
        if (!(z >= lip[i])) lip[i] = Number.isNaN(lip[i]) ? z : Math.min(lip[i], z);
        if (!(z <= foot[i])) foot[i] = Number.isNaN(foot[i]) ? z : Math.max(foot[i], z);
      }
    }
  }
  return { lip, foot };
}

let _mask: THREE.DataTexture | null = null;
/** the mask texture's rectangle in force */
const MR = SLOPE_LIFE_ON ? MASK : RECT;
/**
 * The ledge's mask over MR, a quarter-metre a texel (RGBA8, row 0 at z0, column 0 at x0, linear, clamped):
 * R how far inside the outline (blurred over about 1.5 m), G nearness to the lip (1 on it, 0 by 3.5 m in), B nearness
 * to the foot under the face (1 on it, 0 by 2.5 m out), A the slope's life round it (slopeLife's paint: 1 at the
 * outline, a tenth by 13 m, none on the ledge; under ?slopelife=old the north-east end, which nothing reads).
 */
export function ledgeMask(): THREE.DataTexture {
  if (_mask) return _mask;
  const nx = Math.round((MR.x1 - MR.x0) / CELL), nz = Math.round((MR.z1 - MR.z0) / CELL);
  const raw = new Float32Array(nx * nz);
  // (and the lip's own band out to the brink of the sheer drop, 3 m seaward of the outline: his 009 has it a jumble of
  // lichened blocks and plants, where the cliff stone drew a smooth pale bank)
  const { lip: lip0 } = edges(nx, MR.x0);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = MR.x0 + (i + 0.5) * CELL, z = MR.z0 + (j + 0.5) * CELL;
    raw[j * nx + i] = inside(x, z) || (!Number.isNaN(lip0[i]) && z < lip0[i] && z > lip0[i] - 3.2) ? 1 : 0;
  }
  const own = Uint8Array.from(raw);
  // a box blur three times over (about 1.5 m) for a soft edge
  const tmp = new Float32Array(raw.length), R = 2;
  let a = raw, b = tmp;
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let s = 0, n = 0;
      for (let d = -R; d <= R; d++) { const ii = i + d; if (ii >= 0 && ii < nx) { s += a[j * nx + ii]; n++; } }
      b[j * nx + i] = s / n;
    }
    [a, b] = [b, a];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let s = 0, n = 0;
      for (let d = -R; d <= R; d++) { const jj = j + d; if (jj >= 0 && jj < nz) { s += a[jj * nx + i]; n++; } }
      b[j * nx + i] = s / n;
    }
    [a, b] = [b, a];
  }
  const { lip, foot } = edges(nx, MR.x0);
  const px = new Uint8Array(nx * nz * 4);
  const sm = (e0: number, e1: number, v: number) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = (j * nx + i) * 4, z = MR.z0 + (j + 0.5) * CELL, x = MR.x0 + (i + 0.5) * CELL;
    px[k] = Math.round(a[j * nx + i] * 255);
    px[k + 1] = Number.isNaN(lip[i]) ? 0 : Math.round(255 * (1 - sm(0.8, 3.5, z - lip[i])));
    px[k + 2] = Number.isNaN(foot[i]) ? 0 : Math.round(255 * (1 - sm(0.3, 2.5, foot[i] - z)));
    px[k + 3] = SLOPE_LIFE_ON ? (own[j * nx + i] ? 0 : Math.round(255 * slopePaint(x, z))) : Math.round(255 * sm(-188, -176, x));
  }
  const t = new THREE.DataTexture(px, nx, nz, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  _mask = t;
  return t;
}

/** linear albedos from his photograph's ledge (009, sRGB as exposed, measured over the turf in the middle of his frame:
 *  all of it 71 77 59; two thirds green, 53 64 48; a fifth dry stems and earth, 102 90 71; a tenth pale stone, 177 170
 *  151; the lichen 158 116 84 to 216 144 74; the lit stone at the lip 200 186 172), taken down to albedos the island's
 *  evening light gives back at about those values (the lane's turfstats.py against a capture from his camera) */
const GRASS = vec3(0.165, 0.205, 0.1), GRASS_DARK = vec3(0.075, 0.1, 0.054), GRASS_LIT = vec3(0.26, 0.27, 0.13);
const GRASS_DRY = vec3(0.31, 0.26, 0.15), EARTH = vec3(0.25, 0.155, 0.085), STONE = vec3(0.66, 0.6, 0.5), LICHEN = vec3(0.7, 0.29, 0.06);
/** the noise tile's taps spread about 0.27 either side (noise.json `std`): times this, about one */
const UNIT = 1 / 0.27;

/**
 * The ledge's ground for ground.ts: its weight `k` (0 off the ledge), and its colour, normal and roughness there.
 * `macroNormal` is the ground's normal (world); `rock` and `rockNormal` the cliff's stone there (rock.ts), which the
 * ledge's own stone is made of, so where the ledge gives way to the cliff the stone runs on.
 *
 * His 009 has no line anywhere on it: the turf is two thirds green, the rest dry stems, red earth and pale stones of a
 * hand's size to a metre, and the stone of the lip is broken blocks with grass in their joints. So every edge here is
 * the noise's: the ledge's own (its mask blurred 1.5 m, broken by patches of a metre and a half metre), the stone's
 * (where it steepens past about 50 degrees, along the lip and under the face, broken the same way), and the turf's
 * earth and grit (a fifth and a twentieth of it, in patches of a few centimetres to two metres); its stones and the
 * lip's blocks are stones (createLedgeRocks). (Until the evening of November 7 these thresholds were set for taps of
 * -1 to 1: the clumps, the earth and the stones hardly ever showed and the turf was one dark green, its edge the
 * slope's smooth contour.)
 */
export function ledgeSurface(o: { noise: THREE.Texture; macroNormal: any; rock: any; rockNormal: any; cape?: any }) {
  const p = positionWorld;
  const M = texture(ledgeMask(), vec2(p.x.sub(MR.x0).div(MR.x1 - MR.x0), p.z.sub(MR.z0).div(MR.z1 - MR.z0))).level(0);
  const up = o.macroNormal.y;
  // COST. All of it is worked out in branches the ground's pixels off the ledge skip (the mask's one tap decides), so
  // the island's other ground pays a tap and a compare. Inside them every texture is read at an explicit level (WGSL
  // allows no implicit-derivative read in a branch), and the cliff's stone and normal (rock.ts, read with derivatives)
  // are mixed in outside them.
  // (and with the slope's life, round it where the mask's A says: slopePaint)
  const on = SLOPE_LIFE_ON ? M.r.greaterThan(0.003).or(M.a.greaterThan(0.04)) : M.r.greaterThan(0.003);
  const parts = () => {
    const noise = noiseTaps(o.noise);
    // (the turf's taps on the ledge's own plane, along it and up its 40-degree fall, not on the map: read on the map
    // they ran 1.3 to 1.7 times longer down the slope than across it, streaks up close)
    const pu = p.x, pv = p.z.mul(0.766).add(p.y.mul(0.643));
    // (each about -2 to 2)
    const n0 = noise.at(pu.div(0.11), pv.div(0.11), 0.91, 0.37).mul(UNIT);  // blades and chips, a decimetre
    const n1 = noise.at(pu.div(0.4), pv.div(0.4), 0.13, 0.71).mul(UNIT);    // tussocks and stones, under half a metre
    const n2 = noise.at(pu.div(1.7), pv.div(1.7), 0.57, 0.29).mul(UNIT);    // clumps and patches of a metre or two
    const n3 = noise.at(pu.div(5.3), pv.div(5.3), 0.33, 0.83).mul(UNIT);    // drifts across the ledge
    // (solid noise for the stone, the tile's turned with height, sand.ts: a map's would run down its steeper faces in
    // streaks. One tap each, where four Perlin noises a pixel had doubled the frame's time at his camera)
    const nb = noise.solid(p, 2.9, 2.9, 0.21, 0.67), nc = noise.solid(p, 0.3, 0.3, 0.77, 0.11), nd = noise.solid(p, 0.11, 0.11, 0.39, 0.53);
    const grain = noise.solid(p, 0.032, 0.032, 0.61, 0.83);
    // the ledge: its mask, broken by patches; and none on the sheer (past about 70 degrees), over a ramp the noise moves
    const k = smoothstep(0.12, 0.62, M.r.add(n2.x.mul(0.09)).add(n1.y.mul(0.06)).add(n0.w.mul(0.025)))
      .mul(smoothstep(0.2, 0.42, up.add(n1.z.mul(0.035))));
    // the stone: past about 50 degrees, at the lip (beds of rock facing the sea) and under the face, in patches, with
    // tongues of the turf into it (his 009's lip is a quarter green between its blocks)
    const steep = smoothstep(0.8, 0.56, up);
    const field = steep.mul(0.5).add(M.g.mul(0.4)).add(M.b.mul(0.5))
      .add(n2.y.mul(0.15)).add(n1.z.mul(0.1)).add(n0.x.mul(0.04)).sub(0.06);
    // (the lip's rubble is the blocks', createLedgeRocks: a joint pattern painted here read as crazy paving)
    // (under the goats' brink's rubble, createBrinkRubble, the stone gives way to earth and grass in its joints, darker: on
    // the stone's pale bank the broken pieces read as a bank strewn with gravel, not as his 009's heap; ?brink=old none)
    const heap = BRINK_ON ? M.g.mul(smoothstep(-203.5, -200.5, p.x)).mul(smoothstep(-180.5, -183.5, p.x)) : float(0);
    // (night of November 7: with the brink's heaps the band's stone gives way to turf all but a sixth, so between
    // the heaps it is his 009's green; it was a pale bank, nearly half stone)
    const stone = smoothstep(0.47, 0.61, field).mul(float(1).sub(heap.mul(0.85)));
    // ---- the turf: greens in clumps, lit and olive on their tops, dark in their hearts and between
    const clump = smoothstep(-1.4, 1.4, n1.x.mul(0.55).add(n2.z.mul(0.55)).add(n3.x.mul(0.45)));
    let turf: any = mix(GRASS_DARK, GRASS, clump);
    turf = mix(turf, GRASS_LIT, smoothstep(0.4, 1.5, n1.y.mul(0.5).add(n2.z.mul(0.4)).add(n0.y.mul(0.3))).mul(0.85));
    // dry stems and red earth in about a fifth of it, more where the drifts are thin, ragged at the decimetre
    const bare = n1.w.mul(0.45).add(n2.x.mul(0.6)).add(n0.z.mul(0.4)).add(n3.y.mul(0.35)).sub(clump.mul(0.3));
    turf = mix(turf, GRASS_DRY, smoothstep(0.2, 0.75, bare).mul(0.9));
    turf = mix(turf, EARTH, smoothstep(0.95, 1.4, bare.add(n0.w.mul(0.3))).mul(0.85));
    // blades, their shade and grit at a few centimetres (his turf's local contrast at the decimetre is twice a paint's)
    turf = turf.mul(float(1).add(n0.x.mul(0.13)).add(grain.mul(0.6)));
    // (the heap's joints: its earth and the shade between its pieces, a third of it grass)
    turf = mix(turf, mix(EARTH.mul(0.55), GRASS_DARK, smoothstep(-0.6, 0.9, n1.x.add(n2.y.mul(0.5)))), heap.mul(0.3));
    // (its stones are stones, createLedgeRocks: chips painted on it read as grey coins up close)
    // ---- the stone (its colour put together outside: the cliff's own, rock.ts, with its cracks and beds, lifted
    // toward his 009's lit 200 186 172): its shade (greyer in its pits, darker in patches), its grey weathering, and orange lichen on what faces up and out, in rosettes with crisp rims (a finer
    // octave at 4 cm on the patches, over a narrow step, so up close they have edges)
    const lichen = smoothstep(0.17, 0.27, nb.mul(0.5).add(nc.mul(0.45)).add(nd.mul(0.3)).add(grain.mul(0.12))).mul(smoothstep(0.1, 0.7, up.add(0.25)));
    const shade = float(0.9).add(nc.mul(0.1)).add(nd.mul(0.07))
      .mul(float(1).sub(smoothstep(0.6, 1.6, n1.x.add(n0.y.mul(0.5))).mul(0.18)));
    const grey = smoothstep(0.3, 0.65, nd.mul(0.6).add(nc.mul(0.5))).mul(0.35);
    // the turf's normal leans by its tussocks
    if (!SLOPE_LIFE_ON) {
      const nOff = vec3(n1.x.sub(n1.y), 0, n1.z.sub(n1.w)).mul(0.04);
      return { k, turf, L: vec4(shade, grey, lichen.mul(0.8), stone), nOff };
    }
    // ---- THE SLOPE'S LIFE round the ledge (slopePaint, the mask's A; ?slopelife=old none), on the cliff's own stone
    // and none on the cape's own ground: its orange lichen in rosettes, fewer and smaller the further; its grey
    // weathering; and green in the joints of the gentler steps. Each is a spot laid on the stone as it is, so between
    // them the ground is the cliff's own, lit as before (the ground's face fill and bounce keep off the ledge's `k`)
    const halo = smoothstep(0.04, 0.9, M.a).mul(o.cape ? float(1).sub(o.cape) : float(1));
    const fewer = float(1).sub(halo).mul(0.14);
    const lichH = smoothstep(fewer.add(0.17), fewer.add(0.27), nb.mul(0.5).add(nc.mul(0.45)).add(nd.mul(0.3)).add(grain.mul(0.12)))
      .mul(smoothstep(-0.1, 0.6, up.add(0.25))).mul(smoothstep(0.0, 0.35, halo)).mul(0.7);
    const greyH = grey.mul(halo);
    // (the green none past 63 degrees, the night of November 7: his photographs have the cliff's face bare; it was
    // a third green at 65 degrees, whole by 57)
    const greenH = smoothstep(0.45, 0.8, n2.x.mul(0.45).add(n1.y.mul(0.35)).add(n0.z.mul(0.12)).add(halo.mul(0.6)).sub(0.2))
      .mul(smoothstep(0.46, 0.62, up.add(n1.z.mul(0.05)))).mul(halo);
    const kS = max(max(lichH, greyH), greenH);
    const kOut = max(k, kS);
    // (the ledge's share of what is drawn here: its own stone toward STONE and its shade; the life's the cliff's as it is)
    const wL = k.div(max(kOut, 1e-4));
    const inv = float(1).div(max(kS, 1e-4));
    const life = vec4(1, min(greyH.mul(inv), 1), min(lichH.mul(inv), 1), float(1).sub(min(greenH.mul(inv), 1)));
    return { k: kOut, turf, L: mix(life, vec4(shade, grey, lichen.mul(0.8), stone), wL), nOff: vec3(n1.x.sub(n1.y).mul(0.04), wL, n1.z.sub(n1.w).mul(0.04)) };
  };
  // (one branch for all four, as rock.ts's gate: until the evening of November 7 each of the four had its own, and the
  // shader worked the ledge's eight taps and its turf out four times over in every pixel of it)
  const kP = property('float'), turfP = property('vec3'), LP = property('vec4'), nOffP = property('vec3');
  const gate = Fn(() => {
    kP.assign(0);
    turfP.assign(vec3(0));
    LP.assign(vec4(1, 0, 0, 0));
    nOffP.assign(vec3(0));
    If(on, () => {
      const q = parts();
      kP.assign(q.k);
      turfP.assign(q.turf);
      LP.assign(q.L);
      nOffP.assign(q.nOff);
    });
    return float(0);
  })();
  const k = kP.add(gate), turf = turfP.add(gate), L = LP.add(gate), nOff = nOffP.add(gate);
  // (with the slope's life its share wL rides in nOff's y, which the turf's lean leaves at 0)
  let rock: any = SLOPE_LIFE_ON ? mix(o.rock, mix(o.rock, STONE, 0.45).mul(L.x), nOff.y) : mix(o.rock, STONE, 0.45).mul(L.x);
  rock = mix(rock, vec3(0.2, 0.19, 0.17), L.y);
  // (?karst=1: the brink's lichen is the karst look's, from his IMG_1662 (ground.ts, cape-ground.ts); the ledge's painted
  // rosettes would sit beside it as a second kind, so under the switch they are not drawn. Its stones keep theirs)
  if (!KARST) rock = mix(rock, LICHEN, L.z);
  const color = mix(turf, rock, L.w);
  // the normal: the turf's leans; the stone's the cliff's own
  const lean = SLOPE_LIFE_ON ? vec3(nOff.x, 0, nOff.z) : nOff;
  const normal = normalize(mix(normalize(o.macroNormal.add(lean)), o.rockNormal, L.w));
  return { k, color, normal, roughness: mix(float(0.95), float(0.88), L.w), stone: L.w, grass: k.mul(float(1).sub(L.w)) };
}

/** a seeded generator */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * The ledge's grass and small plants for the cape's plant kit (records in the kit's frame: east = world x, north =
 * -world z): carritx tussocks over the turf (about one in a square metre and a half, most under half a metre across:
 * his 009 has them as spiky rosettes standing out of a short turf), Helichrysum among them, spiny cushions here and
 * there; fewer toward the lip, where they grow in the stone's joints, and none within 0.35 m of the outline. (Until
 * the evening of November 7, three a square metre, a third of them up to a metre across: at his evening sun, 12
 * degrees up, their shadows lay over nearly all the turf, and they cost 0.1 M triangles.)
 */
export function ledgeTufts(): PlantRecord[] {
  const r = rng(9006232);
  const out: PlantRecord[] = [];
  const { lip, foot } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  const col = (x: number) => Math.min(lip.length - 1, Math.max(0, Math.floor((x - RECT.x0) / CELL)));
  const STEP = 0.8;
  for (let x = RECT.x0; x < RECT.x1; x += STEP) {
    for (let z = RECT.z0; z < RECT.z1; z += STEP) {
      const px = x + (r() - 0.5) * STEP, pz = z + (r() - 0.5) * STEP;
      if (!inside(px, pz)) continue;
      const c = col(px), dl = pz - lip[c], df = foot[c] - pz;
      if (!(dl > 0.35) || !(df > 0.5)) continue;
      const u = r();
      // (a share left bare, more of it near the lip's stone)
      if (u < 0.2 + 0.4 * Math.max(0, 1 - dl / 3)) continue;
      const species = u < 0.74 ? 'carritx' : u < 0.9 ? 'helichrysum' : 'spiny-cushion';
      const width = species === 'carritx' ? (r() < 0.15 ? 0.55 + r() * 0.3 : 0.25 + r() * 0.22) : 0.25 + r() * 0.25;
      // (the kit's value jitter, -1 to 1, at its bright end: the ledge's grass is lit green in his 009, 64 81 57 to 89 105 79)
      out.push({ east: px, north: -pz, species, width, yaw: r() * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.55 + r() * 0.45 });
    }
  }
  // and the grass each goat grazes (A stands on the brink's stone, past the outline): three small tussocks where its
  // muzzle reaches at its start, and a dozen over the round it walks (goats.ts: up to a metre ahead and back, turning
  // 0.8 m to one side), so it is never head down on bare stone
  for (const g of LEDGE_GOATS) {
    const ux = Math.cos(g.heading), uz = Math.sin(g.heading);
    for (let i = 0; i < 3; i++) {
      const a = g.heading + (i - 1) * 0.5, d = 0.42 + 0.1 * i;
      out.push({ east: g.x + Math.cos(a) * d, north: -(g.z + Math.sin(a) * d), species: 'carritx', width: 0.24 + r() * 0.12, yaw: r() * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.6 + r() * 0.3 });
    }
    for (let i = 0; i < 12; i++) {
      const a = -0.3 + r() * 1.8, b = (r() * 2 - 1) * 1.0;
      out.push({ east: g.x + ux * a - uz * b, north: -(g.z + uz * a + ux * b), species: r() < 0.8 ? 'carritx' : 'helichrysum', width: 0.18 + r() * 0.14, yaw: r() * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.55 + r() * 0.35 });
    }
  }
  return out;
}

/**
 * Shrubs and small trees on the ledge, as the survey's crowns are written (cape-trees.json: x, z in slab metres,
 * height, radius, kind 0 shrub / 1 tree, the crown's sRGB from above), for the cape's trees to grow with its own:
 * lentisk clumps toward the north-east end (his photograph's right, dark with shrubs) and three small Aleppo pines
 * along the foot of the face. `toSlab` takes world (x, z) to slab (xs, zs).
 */
export function ledgeCrowns(toSlab: (x: number, z: number) => [number, number]): number[][] {
  const at: [number, number, number, number, 0 | 1][] = [
    // shrubs (x, z, height, radius, kind)
    [-185.5, -244.0, 1.5, 1.6, 0], [-181.0, -242.6, 1.8, 1.9, 0], [-176.5, -244.2, 1.3, 1.4, 0], [-171.0, -242.0, 1.7, 1.8, 0],
    [-166.5, -244.6, 1.2, 1.3, 0], [-199.5, -243.4, 1.1, 1.2, 0], [-205.0, -245.5, 0.9, 1.0, 0],
    // small pines along the foot
    // (the first was at -188.5, -240.9, the bottom middle of his frame, where his 009 has grass: moved to the far end)
    [-163.5, -243.4, 4.2, 1.7, 1], [-178.0, -240.6, 3.8, 1.5, 1], [-168.5, -241.9, 4.6, 1.9, 1],
  ];
  return at.map(([x, z, h, rad, kind]) => { const [xs, zs] = toSlab(x, z); return [xs, zs, h, rad, kind, 58, 70, 52]; });
}

/**
 * The ledge's rocks: bedded limestone blocks heaped along its lip facing the sea and scattered over its turf, and the
 * turf's stones (his 009: a tenth of it pale stone, a hand's size to half a metre), seated in the ground (`heightAt`),
 * pale where lit with orange lichen over their tops, lying with the slope. Three instanced meshes, one material: the
 * big blocks (320 triangles each), the smaller blocks and the turf's larger stones (80), its small stones (20); each a
 * noisy, flattened icosphere cut into facets, turned and sized by its own numbers. (Until the evening of November 7 the
 * blocks were 1,280 triangles each, half as many, stood up from steep ground like fins, and the turf's stones were
 * painted on it: a hundredth of it, against his 009's tenth.)
 */
export function createLedgeRocks(ctx: IslandContext, noiseTile?: THREE.Texture | null): THREE.Group {
  const r = rng(6232);
  // a few shapes of broken, bedded limestone: an icosphere flattened, cut by planes into flat facets (as the stone
  // splits along its beds and joints) and roughened; each block picks one and its own size and turn
  const shape = (seed: number, detail: number) => {
    const g = new THREE.IcosahedronGeometry(0.5, detail);
    const rr = rng(seed);
    const cuts = Array.from({ length: 5 }, () => {
      const n = new THREE.Vector3(rr() - 0.5, (rr() - 0.5) * 0.6, rr() - 0.5).normalize();
      return { n, d: 0.2 + rr() * 0.12 };
    });
    cuts.push({ n: new THREE.Vector3(0, 1, 0), d: 0.13 + rr() * 0.06 }, { n: new THREE.Vector3(0, -1, 0), d: 0.25 });
    const a = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      v.y *= 0.62;
      for (const c of cuts) { const k = v.dot(c.n) - c.d; if (k > 0) v.addScaledVector(c.n, -k); }
      const n = Math.sin(v.x * 17.1 + v.z * 9.3 + seed) * Math.sin(v.z * 13.7 - v.y * 11.9) * 0.025;
      v.multiplyScalar(1 + n);
      a.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const geos = [shape(11, 2), shape(5, 1), shape(23, 0)];
  for (const g of geos) g.deleteAttribute('uv');
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  type B = LedgeStone;
  // (by size: over 0.8 m, over 0.3 m, the rest)
  const lists: B[][] = [[], [], []];
  const put = (b: B) => lists[b.w > 0.8 ? 0 : b.w > 0.3 ? 1 : 2].push(b);
  // (a goat's round, goats.ts: up to a metre ahead of where it stands and back, turning 0.8 m to one side; kept off it by
  // d from the line it walks)
  const clear = (x: number, z: number, d: number) => !LEDGE_GOATS.some((g) => {
    const ux = Math.cos(g.heading), uz = Math.sin(g.heading);
    const t = Math.max(0, Math.min(1.1, (x - g.x) * ux + (z - g.z) * uz));
    return Math.hypot(g.x + ux * t - x, g.z + uz * t - z) < d;
  });
  // (with the goats' brink's own rubble, BRINK_ON, the lip's blocks and rubble give way to it over its band: there
  // the brink is its rounded heaps, createBrinkRubble. Drawn from the same numbers, so outside it nothing moves)
  const brinkTakes = (x: number, u: number) => BRINK_ON && u < brinkShare(x);
  // along the lip: bedded blocks of half a metre to a metre and a half, tabular, heaped two and three deep over its
  // band (from 2.8 m seaward of the outline to 1.6 m in), with smaller ones between
  for (let x = RECT.x0 + 4; x < RECT.x1 - 3; x += 0.12 + r() * 0.3) {
    const c = Math.min(lip.length - 1, Math.floor((x - RECT.x0) / CELL));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.8 + r() * 4.4;
    // (none where a goat grazes or walks its round)
    if (!clear(x, z, 1.3)) continue;
    const w = r() < 0.55 ? 0.55 + r() * 1.0 : 0.22 + r() * 0.35;
    const b = { x, z, w, h: w * (0.32 + r() * 0.25), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: w > 0.8 ? 0.25 : 0.35 };
    if (!brinkTakes(x, (b.yaw * 7.31) % 1)) put(b);
  }
  // and the rubble between them: broken pieces of a fifth of a metre to two thirds, over the same band and a metre
  // further in, so the lip reads as his 009's, a third pale stone, the rest shadow and grass between
  for (let x = RECT.x0 + 4; x < RECT.x1 - 3; x += 0.08 + r() * 0.16) {
    const c = Math.min(lip.length - 1, Math.floor((x - RECT.x0) / CELL));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.6 + r() * 5.2;
    if (!clear(x, z, 0.9) || r() < 0.25) continue;
    const w = 0.2 + Math.pow(r(), 1.6) * 0.5;
    const b = { x, z, w, h: w * (0.4 + r() * 0.3), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: 0.4 };
    // (the band's inner metre, past 0.6 m into the turf, keeps its rubble: the round heaps end there)
    if (!(brinkTakes(x, (b.yaw * 7.31) % 1) && z < lip[c] + 0.6)) put(b);
  }
  // over the turf: a few slabs of the bed breaking through, flat-lying
  for (let n = 0; n < 160; n++) {
    const x = RECT.x0 + r() * (RECT.x1 - RECT.x0), z = RECT.z0 + r() * (RECT.z1 - RECT.z0);
    if (!inside(x, z) || !clear(x, z, 1.5) || r() > 0.3) continue;
    const w = 0.5 + r() * 0.7;
    put({ x, z, w, h: w * (0.22 + r() * 0.2), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: 0.35 });
  }
  // and the turf's stones, a hand's size to half a metre (most small), about four a square metre, more toward the lip
  for (let n = 0; n < 9000; n++) {
    const x = RECT.x0 + r() * (RECT.x1 - RECT.x0), z = RECT.z0 + r() * (RECT.z1 - RECT.z0);
    if (!inside(x, z) || !clear(x, z, 0.9)) continue;
    const c = Math.min(lip.length - 1, Math.floor((x - RECT.x0) / CELL));
    const dl = z - lip[c];
    if (r() > 0.55 + 0.45 * Math.max(0, 1 - dl / 4)) continue;
    const w = 0.07 + Math.pow(r(), 2.4) * 0.42;
    put({ x, z, w, h: w * (0.4 + r() * 0.3), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: 0.35 });
  }
  // (with the goats' brink, the same stones in the same places as its own: rounded, lichened, seated in the turf;
  // roundLedgeStones. Lab: ?ledgerocks=old the blocks beside the brink, as before)
  if (BRINK_ON && _q.get('ledgerocks') !== 'old') {
    const extent = geos.map((g) => { g.computeBoundingBox(); const s = new THREE.Vector3(); g.boundingBox!.getSize(s); return s; });
    for (const g of geos) g.dispose();
    return roundLedgeStones(ctx, lists, extent, noiseTile);
  }
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const p = positionWorld;
  // (the island's noise tile, turned with height, sand.ts: a tap each where four Perlin noises a pixel cost the frame
  // dear with the ledge filling the screen; Perlin only without the tile)
  const tile = noiseTile ? noiseTaps(noiseTile) : null;
  const sn = (f: number, ou: number, ov: number): any => (tile ? tile.solid(p, 1 / f, 1 / f, ou, ov) : mx_noise_float(p.mul(f)));
  const nb = sn(3.1, 0.13, 0.41), nf = sn(11.0, 0.59, 0.23), ng = sn(0.9, 0.31, 0.89), nr = sn(23.0, 0.83, 0.67);
  // the limestone (his lit 211 194 180), greyer and darker in its pits, and the lichen in orange rosettes on what faces
  // up (and some down the sea side), with a little black lichen in streaks
  const base = STONE.mul(float(0.85).add(nf.mul(0.1)).add(ng.mul(0.08)));
  const lichenOn = smoothstep(0.12, 0.24, nb.mul(0.7).add(nf.mul(0.4)).add(nr.mul(0.25))).mul(smoothstep(-0.5, 0.4, normalWorld.y));
  const black = smoothstep(0.45, 0.7, abs(ng)).mul(0.25);
  mat.colorNode = mix(mix(base, LICHEN, lichenOn.mul(0.8)), vec3(0.06, 0.06, 0.055), black);
  const meshes = geos.map((g, i) => new THREE.InstancedMesh(g, mat, lists[i].length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), sc = new THREE.Vector3(), t = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
  const seatAll = (list: B[], mesh: THREE.InstancedMesh, sheerAt: number) => {
    list.forEach((b, i) => {
      // seated on the slope: lying with the ground under it (its fall over a metre, most of it), sunk into it
      const y0 = ctx.heightAt(b.x, b.z);
      const gx = (ctx.heightAt(b.x + 0.5, b.z) - ctx.heightAt(b.x - 0.5, b.z)), gz = (ctx.heightAt(b.x, b.z + 0.5) - ctx.heightAt(b.x, b.z - 0.5));
      // (turned about the vertical first, then leant toward the ground's normal in the world's frame)
      nrm.set(-gx, 1, -gz).normalize().lerp(UP, 0.25).normalize();
      q.setFromUnitVectors(UP, nrm).multiply(qy.setFromAxisAngle(UP, b.yaw));
      // (none on the sheer face past the lip, over about 77 degrees: a block there would hang on nothing)
      const sheer = Math.hypot(gx, gz) > sheerAt;
      sc.set(b.w, b.h, b.d).multiplyScalar(sheer ? 0 : 1);
      t.set(b.x, y0 + b.h * (0.5 - b.sink), b.z);
      m.compose(t, q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };
  // (the big blocks, which cast, none past 72 degrees: there the drawn ground stands off heightAt by more than a block is
  // sunk, and one buried under it cast a shadow from nowhere on the bare stone)
  const seat = () => meshes.forEach((x, i) => seatAll(lists[i], x, i === 0 ? 3.1 : 4.4));
  seat();
  // the cape's half-metre window lands in heightAt once the camera comes near (def.ts, `relief`): seated again on it
  const probe = () => ctx.heightAt(-188, -245) + ctx.heightAt(-172, -243) + ctx.heightAt(-204, -246);
  const centre = new THREE.Vector3(-188, ctx.heightAt(-188, -245), -245), REACH = [Infinity, 140, 100];
  let last = probe(), since = 0;
  const stop = ctx.onFrame((dt) => {
    since += dt;
    if (since < 0.5) return;
    since = 0;
    const now = probe();
    if (Math.abs(now - last) > 0.02) { last = now; seat(); ctx.shadows.invalidate(); }
    // (the smaller tiers only within their reach: from further off they are under a pixel or two. The small stones
    // cast no shadow at all, under a texel of any map but the nearest)
    const d = ctx.camera.position.distanceTo(centre);
    meshes[1].visible = d < REACH[1];
    meshes[2].visible = d < REACH[2];
  });
  ctx.onDispose(stop);
  const group = new THREE.Group();
  group.name = 'goats ledge rocks';
  // (only the big blocks cast: a smaller one buried under the drawn ground cast a round shadow out of nothing)
  meshes.forEach((x, i) => { x.castShadow = i === 0; x.receiveShadow = true; x.name = `goats ledge stones ${['big', 'mid', 'small'][i]}`; group.add(x); });
  ctx.onDispose(() => { for (const g of geos) g.dispose(); mat.dispose(); });
  return group;
}

/** A stone of the ledge (createLedgeRocks): where, its width, height and depth (the block's shape scaled by them), its
 *  turn and how far it sinks */
type LedgeStone = { x: number; z: number; w: number; h: number; d: number; yaw: number; sink: number };

/**
 * THE LEDGE'S OWN STONES beside the goats' brink (the brink's round, BRINK_ON; the night of November 7, its fourth
 * walk: next to the brink's rounded, lichened heaps the turf's and the lip's stones were still faceted pale blocks with
 * flat orange patches, and the two read as two kinds of stone). The same stones in the same places, each as large as
 * its block was (the block's own extent, `extent`, times its sizes), but as the brink's are: a weathered block of its
 * own (roundStone, in three sizes of mesh: 320, 180 and 80 triangles, three shapes, three and two), leant most of the
 * way to the slope and sunk 22 to 35 per cent of its height into it, set down where any of its underside stands off
 * the ground, in the brink's material (cream, mottled, pitted, a granular crust of lichen of its own share), a little
 * paler than the brink's own (his 009's turf has a tenth of it pale stone: at the brink's tone and sunk as deep they
 * read as dim lumps in the grass). As before, none on the sheer face, only the large cast, and the smaller two only
 * near. `?brink=old` the blocks as before (lab: `?ledgerocks=old` the blocks beside the brink).
 */
function roundLedgeStones(ctx: IslandContext, lists: LedgeStone[][], extent: THREE.Vector3[], noiseTile?: THREE.Texture | null): THREE.Group {
  const r = rng(6237);
  const TIERS = [{ detail: 3, shapes: 3 }, { detail: 2, shapes: 3 }, { detail: 1, shapes: 2 }];
  const geos = TIERS.map((t, i) => Array.from({ length: t.shapes }, (_, k) => roundStone(7301 + 37 * i + k, t.detail)));
  const pieces: Piece[][][] = TIERS.map((t) => Array.from({ length: t.shapes }, () => []));
  lists.forEach((list, ti) => {
    const e = extent[ti];
    for (const b of list) {
      const shape = Math.min(TIERS[ti].shapes - 1, Math.floor(r() * TIERS[ti].shapes));
      const rad = (b.w * e.x) / 2;
      pieces[ti][shape].push({
        x: b.x, z: b.z, r: rad, h: (b.h * e.y) / 2 / rad, d: (b.d * e.z) / 2 / rad, yaw: b.yaw,
        lean: 0.6 + r() * 0.3, sink: 0.22 + r() * 0.13, lichen: lichenShare(r()), tone: 1.0 + r() * 0.2, shape,
      });
    }
  });
  const mat = sharedBrinkMaterial(noiseTile);
  const meshes: THREE.InstancedMesh[] = [];
  const tierOf: number[] = [];
  pieces.forEach((byShape, ti) => byShape.forEach((list, si) => {
    const g = geos[ti][si];
    const own = new Float32Array(Math.max(1, list.length) * 4);
    list.forEach((b, i) => { own.set([b.lichen, b.tone, (b.yaw * 3.7) % 1, 2 * b.sink - 1], i * 4); });
    g.setAttribute('iRub', new THREE.InstancedBufferAttribute(own, 4));
    const mesh = new THREE.InstancedMesh(g, mat, list.length);
    mesh.name = `goats ledge stones ${['big', 'mid', 'small'][ti]} ${si}`;
    // (only the big blocks cast, as before: a smaller one buried under the drawn ground cast a round shadow out of nothing)
    mesh.castShadow = ti === 0;
    mesh.receiveShadow = true;
    meshes.push(mesh);
    tierOf.push(ti);
  }));
  const all = pieces.flat();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), sc = new THREE.Vector3(), t = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), up = new THREE.Vector3(), pt = new THREE.Vector3();
  const UNDER: [number, number, number][] = [[0.8, -0.6, 0], [-0.8, -0.6, 0], [0, -0.6, 0.8], [0, -0.6, -0.8], [0.55, -0.8, 0.55], [-0.55, -0.8, 0.55], [0.55, -0.8, -0.55], [-0.55, -0.8, -0.55], [0, -0.97, 0]];
  const H = ctx.heightAt;
  const seat = () => meshes.forEach((mesh, k) => {
    const sheerAt = tierOf[k] === 0 ? 3.1 : 4.4;
    all[k].forEach((b, i) => {
      const g0 = H(b.x, b.z);
      // (none on the sheer face past the lip, as before: its fall over a metre past about 72 and 77 degrees)
      const sheer = Math.hypot(H(b.x + 0.5, b.z) - H(b.x - 0.5, b.z), H(b.x, b.z + 0.5) - H(b.x, b.z - 0.5)) > sheerAt;
      const w = Math.max(0.35, b.r);
      const gx = (H(b.x + w, b.z) - H(b.x - w, b.z)) / (2 * w), gz = (H(b.x, b.z + w) - H(b.x, b.z - w)) / (2 * w);
      nrm.set(-gx, 1, -gz).normalize();
      up.copy(UP).lerp(nrm, b.lean).normalize();
      q.setFromUnitVectors(UP, up).multiply(qy.setFromAxisAngle(UP, b.yaw));
      const sx = b.r, sy = b.r * b.h, sz = b.r * b.d;
      t.set(b.x, g0, b.z).addScaledVector(nrm, sy * (1 - 2 * b.sink));
      let lift = -Infinity;
      for (const [a, yy, cc] of UNDER) {
        pt.set(a * sx, yy * sy, cc * sz).applyQuaternion(q).add(t);
        lift = Math.max(lift, pt.y - H(pt.x, pt.z));
      }
      if (lift > -0.03) t.y -= lift + 0.03;
      sc.set(sx, sy, sz).multiplyScalar(sheer ? 0 : 1);
      m.compose(t, q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  });
  seat();
  // the cape's half-metre window lands in heightAt once the camera comes near (def.ts, `relief`): seated again on it
  const probe = () => H(-188, -245) + H(-172, -243) + H(-204, -246);
  const centre = new THREE.Vector3(-188, H(-188, -245), -245), REACH = [Infinity, 140, 100];
  let last = probe(), since = 0;
  const stop = ctx.onFrame((dt) => {
    since += dt;
    if (since < 0.5) return;
    since = 0;
    const now = probe();
    if (Math.abs(now - last) > 0.02) { last = now; seat(); ctx.shadows.invalidate(); }
    const d = ctx.camera.position.distanceTo(centre);
    meshes.forEach((x, k) => { x.visible = d < REACH[tierOf[k]]; });
  });
  ctx.onDispose(stop);
  const group = new THREE.Group();
  group.name = 'goats ledge rocks';
  for (const x of meshes) group.add(x);
  ctx.onDispose(() => { for (const g of geos.flat()) g.dispose(); releaseBrinkMaterial(mat); });
  return group;
}

/** how far a point lies outside the ledge's outline, metres (0 inside) */
function outside(x: number, z: number): number {
  if (inside(x, z)) return 0;
  let d = Infinity;
  const P = LEDGE_OUTLINE;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [x1, z1] = P[j], [x2, z2] = P[i];
    const ex = x2 - x1, ez = z2 - z1, l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - x1) * ex + (z - z1) * ez) / l2)) : 0;
    d = Math.min(d, Math.hypot(x1 + ex * t - x, z1 + ez * t - z));
  }
  return d;
}

/** how near a point comes to a goat's round (goats.ts: up to a metre ahead of where it stands and back) and its body
 *  (its rump 0.7 m behind where it stands, its muzzle 0.4 m ahead), metres */
function goatGap(x: number, z: number): number {
  let d = Infinity;
  for (const g of LEDGE_GOATS) {
    const ux = Math.cos(g.heading), uz = Math.sin(g.heading);
    const t = Math.max(-0.7, Math.min(1.5, (x - g.x) * ux + (z - g.z) * uz));
    d = Math.min(d, Math.hypot(g.x + ux * t - x, g.z + uz * t - z));
  }
  return d;
}

/** a size between a and b, its numbers falling as r^-alpha */
const powerSize = (a: number, b: number, alpha: number, u: number) => {
  const e = 1 - alpha;
  return Math.pow(Math.pow(a, e) + u * (Math.pow(b, e) - Math.pow(a, e)), 1 / e);
};

/** his tripod's feet and his 009's brink (world x, z: photographer_spots.json, the ledge lane's solve): no stone or
 *  plant within KEEP of the first (his ledge's two beds, jack-ledge.ts, as the scree keeps out); the second is where his
 *  009 and 010 have Helichrysum and lichened rock in their foreground */
const TRIPOD: [number, number] = [-195.685, -207.078];
const BRINK_009: [number, number] = [-202.0, -225.4];
const KEEP = 6.5;
/** the limestone of the slope's stones (slopeStones; his 009 lit 200 to 211 sRGB), linear, before a share greyer */
const RUBBLE_TINT: [number, number, number] = [0.74, 0.6, 0.41];

/** THE GOATS' BRINK's band (world x): its rubble from BRINK_X0 to BRINK_X1, thinning over the last BRINK_END metres
 *  either way into the ledge's own blocks; across it, from 2.8 m seaward of the outline (the brink of the sheer drop)
 *  to 0.6 m into the turf */
const BRINK_X0 = -202.5, BRINK_X1 = -181.5, BRINK_END = 4;
/** how much of the lip's own blocks the brink's rubble takes at x (1 over its band, none past its ends) */
function brinkShare(x: number): number {
  return Math.max(0, Math.min(1, (x - BRINK_X0) / BRINK_END, (BRINK_X1 - x) / BRINK_END));
}

/** a heap of the brink: its middle (world x, z), its half-lengths along x and z and its weight */
type Heap = { x: number; z: number; ax: number; az: number; w: number };
let _heaps: Heap[] | null = null;
/** The brink's heaps. His 009 and 010 have its crown as heaps of rounded blocks with carritx and green turf between and
 *  among them (the first rubble, the evening of November 7, lay evenly along the whole band: from his camera a
 *  dry-stone wall). Where his 009 has them (its goats 3.1 m apart along his frame, so a metre is about 46 px of the
 *  reduced frame): one at goat A's back and seaward of it; the crown's big mass between and seaward of the two goats,
 *  from 1 m right of A to 0.5 m past B; green and a shrub for the next 2.5 m; a heap from 3 to 6 m past B with the
 *  big orange-lichened block; a smaller one past it; and toward the band's west end, where his 009 has the ledge's
 *  lower steps of slabs and grass, two small ones. Each at its x (world), its middle 0.9 to 1.7 m seaward of the
 *  outline, its half-lengths along x and across, and its weight. */
function brinkHeaps(): Heap[] {
  if (_heaps) return _heaps;
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  const at: [number, number, number, number, number][] = [
    // x, metres seaward of the outline, half-length along x, across, weight
    [-201.0, 1.3, 0.6, 0.8, 0.45], [-197.8, 1.2, 0.75, 0.85, 0.55],
    [-193.7, 1.5, 0.85, 0.95, 0.9], [-191.0, 1.4, 1.6, 1.05, 1.0],
    [-186.3, 1.3, 1.25, 1.0, 0.95], [-183.4, 1.1, 0.7, 0.8, 0.6],
  ];
  return (_heaps = at.flatMap(([x, sea, ax, az, w]) => {
    const c = Math.min(lip.length - 1, Math.max(0, Math.floor((x - RECT.x0) / CELL)));
    return Number.isNaN(lip[c]) ? [] : [{ x, z: lip[c] - sea, ax, az, w }];
  }));
}
/** how deep in one of the brink's heaps a point lies (none between them, about 1 at a heap's heart) */
function heapAt(x: number, z: number): number {
  let k = 0;
  for (const h of brinkHeaps()) k = Math.max(k, h.w * Math.exp(-(((x - h.x) / h.ax) ** 2 + ((z - h.z) / h.az) ** 2)));
  return k;
}

/** His 009's crest is broken, tiered shelves, orange on a few (fifth Jack-proxy walk: the heaps were separate round
 *  loaves, nearly every one with the same orange top): about half the heaps' larger pieces lie as flat shelves along the
 *  lip, near level and standing a little off the ground at their outer edge so they shade what's under them; two pieces
 *  in three all but bare. `?brinkshelf=old` the round heaps. */
const BRINK_SHELF = _q.get('brinkshelf') !== 'old';
/** a piece's share of lichen from a draw (the heaps' first look: a sixth nearly bare, most a fifth to two thirds, a fifth crusted all over) */
const lichenShare = (u: number) => (BRINK_SHELF
  ? (u < 0.64 ? u * 0.22 : u < 0.92 ? 0.25 + (u - 0.64) * 1.4 : 0.64 + (u - 0.92) * 3)
  : (u < 0.16 ? u * 0.8 : u < 0.8 ? 0.2 + (u - 0.16) * 0.75 : 0.72 + (u - 0.8) * 1.2));

/** A piece of the brink's rubble: where, its half-size and proportions, its turn, how far it leans to the slope and
 *  sinks into it, and its own lichen and tone */
type Piece = { x: number; z: number; r: number; h: number; d: number; yaw: number; lean: number; sink: number; lichen: number; tone: number; shape: number; overhang?: number };

/**
 * THE GOATS' BRINK (the jack-proxy's fault 9 on the ledge, approved November 7: "the brink between the goats stays
 * smooth stone where his photo has rubble"; and its fourth walk, the night of November 7: the first rubble, the
 * scree's broken blocks, read as "an almost continuous band of pale, flat-faced blocks sitting on the rim like a
 * dry-stone wall", its lichen as flat orange stickers, and from above as sugar cubes). His 009 and 010 have the brink
 * round and between the two goats, where the ledge falls 55 to 75 degrees to the sheer drop, in heaps of weathered
 * limestone: rounded blocks of a hand to a metre across, lumpy and pitted, cream where lit, crusted with orange lichen,
 * half buried in the slope, carritx and green turf between the heaps, the goats among them.
 *
 * So each piece is a weathered block of its own (roundStone: a rounded box with its beds and joints cut softly, every
 * edge bevelled, its faces raised, hollowed and dimpled, no flat plane on it), in three sizes of mesh (1,280, 320 and
 * 80 triangles), two or three shapes each; seated on the ground's slope, leant most of the way to it, and sunk 30 to
 * 50 per cent of its height into it (on a convex brink set down until no part of its underside stands off the ground).
 * They lie in six heaps placed where his 009 has them (brinkHeaps), a sparse few between: about 300 over the band, near
 * half the first rubble's 560, 14 cm to 0.84 m across, the larger toward a heap's heart, none lying inside a larger
 * one. None on a goat's round or body (goatGap), and within 1.25 m of one only the small, sunk deeper, but where they
 * lie seaward of it, below its hooves. The stone in his 009's warm cream (212 199 188 lit), mottled, pitted and eaten
 * into small holes, greyer in patches, darker toward the ground; the lichen a crust over most of each piece (its own
 * share: a sixth nearly bare, most a fifth to two thirds, a fifth crusted all over): orange to yellow, granular,
 * cracked into areoles, its edge broken at the centimetre, thin at its rim, with grey crust and black specks between
 * (brinkMaterial). The larger two meshes cast. Under them and between them the ledge's stone gives way to turf, its
 * joints earth and dark grass (ledgeSurface, `heap`); carritx between the heaps (brinkTufts); the lip's own blocks give
 * way to them over the band (createLedgeRocks). (Its cost is the grass in it, not the stones: with none of these
 * meshes his close view's frame time was the same.)
 */
export function createBrinkRubble(ctx: IslandContext, noiseTile?: THREE.Texture | null): THREE.Group {
  const r = rng(6233), rs = rng(6241); // (rs: the shelves' own draws, so the heaps keep their places)
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  // the shapes: three of each size (the smallest two)
  const TIERS = [{ detail: 3, shapes: 3, over: 0.25 }, { detail: 2, shapes: 3, over: 0.1 }, { detail: 1, shapes: 2, over: 0 }];
  const geos = TIERS.map((t, i) => Array.from({ length: t.shapes }, (_, k) => roundStone(7101 + 37 * i + k, t.detail)));
  const pieces: Piece[][][] = TIERS.map((t) => Array.from({ length: t.shapes }, () => []));
  // (a coarse grid of the pieces laid, so none lies inside another)
  const laid = new Map<number, { x: number; z: number; r: number }[]>();
  const key = (i: number, j: number) => i * 4099 + j;
  const crowded = (x: number, z: number, rad: number) => {
    const i0 = Math.floor(x / 0.6), j0 = Math.floor(z / 0.6);
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) {
      for (const p of laid.get(key(i, j)) ?? []) if (Math.hypot(p.x - x, p.z - z) < (rad < 0.6 * p.r ? 0.7 * p.r : 0.48 * (p.r + rad))) return true;
    }
    return false;
  };
  const area = (BRINK_X1 - BRINK_X0) * 3.4;
  for (let n = 0; n < area * 46; n++) {
    const x = BRINK_X0 + r() * (BRINK_X1 - BRINK_X0);
    const c = Math.min(lip.length - 1, Math.max(0, Math.floor((x - RECT.x0) / CELL)));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.8 + r() * 3.4;
    // (in the heaps, a sparse few between; thinning into the ledge's own blocks over the band's ends)
    const core = heapAt(x, z);
    if (r() > brinkShare(x) * (0.025 + 0.975 * core)) continue;
    let rad = powerSize(0.07, 0.42, 1.5, r());
    // (the larger toward a heap's heart)
    if (core > 0.5 && r() < 0.4) rad = Math.max(rad, 0.17 + r() * 0.2);
    const gap = goatGap(x, z);
    if (gap < 0.2 + 0.5 * rad) continue;
    // (within a metre and a quarter of a goat's round and not below it toward the sea, only the smaller, sunk deeper:
    // his goats stand on the heap, not in it; seaward of a goat a block lies below its hooves)
    const g = LEDGE_GOATS.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    const close = gap < 1.25 && !(z < g.z - 0.35 && gap > 0.35 + 0.6 * rad);
    if (close) rad = Math.min(rad, 0.08 + 0.12 * r());
    if (crowded(x, z, rad)) continue;
    const i0 = Math.floor(x / 0.6), j0 = Math.floor(z / 0.6);
    if (!laid.has(key(i0, j0))) laid.set(key(i0, j0), []);
    laid.get(key(i0, j0))!.push({ x, z, r: rad });
    const shelf = BRINK_SHELF && rad > 0.12 && !close && rs() < 0.55;
    const tier = TIERS.findIndex((t) => (shelf ? rad * 1.45 : rad) > t.over);
    const shape = Math.min(TIERS[tier].shapes - 1, Math.floor(r() * TIERS[tier].shapes));
    const piece: Piece = {
      x, z, r: rad, h: 0.45 + r() * 0.25, d: 0.65 + r() * 0.3, yaw: r() * Math.PI * 2,
      lean: 0.6 + r() * 0.3, sink: close ? 0.45 + r() * 0.1 : 0.3 + r() * 0.2,
      lichen: lichenShare(r()), tone: 0.86 + r() * 0.2, shape,
    };
    if (shelf) {
      // (long along the lip, thin, near level; its outer edge may stand off the ground by a fifth of its half-length)
      Object.assign(piece, { r: rad * 1.45, h: 0.2 + rs() * 0.12, d: 0.5 + rs() * 0.25, yaw: (rs() < 0.5 ? 0 : Math.PI) + (rs() - 0.5) * 0.5, lean: 0.2 + rs() * 0.25, sink: 0.35 + rs() * 0.15, overhang: 0.2 });
    }
    pieces[tier][shape].push(piece);
  }
  const mat = sharedBrinkMaterial(noiseTile);
  const meshes: THREE.InstancedMesh[] = [];
  const tierOf: number[] = [];
  pieces.forEach((byShape, ti) => byShape.forEach((list, si) => {
    const g = geos[ti][si];
    // (each piece's own: its lichen share, its tone, a seed, and where the ground meets it, in its own half-heights)
    const own = new Float32Array(Math.max(1, list.length) * 4);
    list.forEach((b, i) => { own.set([b.lichen, b.tone, (b.yaw * 3.7) % 1, 2 * b.sink - 1], i * 4); });
    g.setAttribute('iRub', new THREE.InstancedBufferAttribute(own, 4));
    const mesh = new THREE.InstancedMesh(g, mat, list.length);
    mesh.name = `goats brink rubble ${['large', 'mid', 'small'][ti]} ${si}`;
    mesh.castShadow = ti < 2;
    mesh.receiveShadow = true;
    meshes.push(mesh);
    tierOf.push(ti);
  }));
  const lists = pieces.flat();
  // seated on the ground (heightAt): leant toward its slope by its share, sunk by its share of its height under the
  // ground's plane along the normal, and set down where any of its underside stands off the ground
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), sc = new THREE.Vector3(), t = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), up = new THREE.Vector3(), pt = new THREE.Vector3();
  const UNDER: [number, number, number][] = [[0.8, -0.6, 0], [-0.8, -0.6, 0], [0, -0.6, 0.8], [0, -0.6, -0.8], [0.55, -0.8, 0.55], [-0.55, -0.8, 0.55], [0.55, -0.8, -0.55], [-0.55, -0.8, -0.55], [0, -0.97, 0]];
  const H = ctx.heightAt;
  const seat = () => meshes.forEach((mesh, k) => {
    lists[k].forEach((b, i) => {
      const g0 = H(b.x, b.z), w = Math.max(0.35, b.r);
      const gx = (H(b.x + w, b.z) - H(b.x - w, b.z)) / (2 * w), gz = (H(b.x, b.z + w) - H(b.x, b.z - w)) / (2 * w);
      nrm.set(-gx, 1, -gz).normalize();
      up.copy(UP).lerp(nrm, b.lean).normalize();
      q.setFromUnitVectors(UP, up).multiply(qy.setFromAxisAngle(UP, b.yaw));
      const sx = b.r, sy = b.r * b.h, sz = b.r * b.d;
      t.set(b.x, g0, b.z).addScaledVector(nrm, sy * (1 - 2 * b.sink));
      let lift = -Infinity;
      for (const [a, yy, cc] of UNDER) {
        pt.set(a * sx, yy * sy, cc * sz).applyQuaternion(q).add(t);
        lift = Math.max(lift, pt.y - H(pt.x, pt.z));
      }
      const allow = b.overhang ? b.overhang * b.r : -0.03;
      if (lift > allow) t.y -= lift - allow;
      sc.set(sx, sy, sz);
      m.compose(t, q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  });
  seat();
  // the cape's half-metre window lands in heightAt once the camera comes near (def.ts, `relief`): seated again on it
  const probe = () => H(-188, -248) + H(-196, -249) + H(-184, -247.5);
  const centre = new THREE.Vector3(-192, H(-192, -248), -248), REACH = [320, 180, 100];
  let last = probe(), since = 0;
  const stop = ctx.onFrame((dt) => {
    since += dt;
    if (since < 0.5) return;
    since = 0;
    const now = probe();
    if (Math.abs(now - last) > 0.02) { last = now; seat(); ctx.shadows.invalidate(); }
    // (each size only within its reach: further off it is under a pixel or two)
    const d = ctx.camera.position.distanceTo(centre);
    meshes.forEach((x, k) => { x.visible = d < REACH[tierOf[k]]; });
  });
  ctx.onDispose(stop);
  const group = new THREE.Group();
  group.name = 'goats brink rubble';
  for (const x of meshes) group.add(x);
  ctx.onDispose(() => { for (const g of geos.flat()) g.dispose(); releaseBrinkMaterial(mat); });
  return group;
}

/** The brink's material, one for its rubble and the ledge's own stones (roundLedgeStones), so the two take one
 *  pipeline: made for the first that asks, let go when the last does */
let _brinkMat: { tile: THREE.Texture | null | undefined; mat: THREE.MeshStandardNodeMaterial; users: number } | null = null;
function sharedBrinkMaterial(noiseTile?: THREE.Texture | null): THREE.MeshStandardNodeMaterial {
  if (_brinkMat && _brinkMat.tile === noiseTile) { _brinkMat.users++; return _brinkMat.mat; }
  const mat = brinkMaterial(noiseTile);
  _brinkMat = { tile: noiseTile, mat, users: 1 };
  return mat;
}
function releaseBrinkMaterial(mat: THREE.MeshStandardNodeMaterial) {
  if (_brinkMat?.mat === mat) {
    if (--_brinkMat.users > 0) return;
    _brinkMat = null;
  }
  mat.dispose();
}

/**
 * A weathered block of limestone, fitted to the cube from -1 to 1 (each piece sizes it by its own three half-sizes): an
 * icosphere (`detail`) pushed out to a rounded box of its own proportions (a superellipsoid, exponent 2.6 to 3.4), its
 * bed under it, a bed over it at a slant and two or three joints round its sides cut into it softly (a smooth minimum:
 * each edge bevelled over a quarter of its size), then raised and hollowed by six lumps of a fifth to a half of its
 * size and pitted by a few dimples and a finer ripple, so no face on it is flat or round. Its normals smooth (its
 * vertices shared).
 */
function roundStone(seed: number, detail: number): THREE.BufferGeometry {
  const rr = rng(seed);
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const ey = 0.6 + rr() * 0.2, ez = 0.75 + rr() * 0.2, pw = 2.6 + rr() * 0.8;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
  const cuts: { n: THREE.Vector3; d: number }[] = [
    { n: V((rr() - 0.5) * 0.3, -1, (rr() - 0.5) * 0.3), d: ey * (0.7 + rr() * 0.15) },
    { n: V((rr() - 0.5) * 1.1, 1, (rr() - 0.5) * 1.1), d: ey * (0.62 + rr() * 0.2) },
  ];
  const az0 = rr() * Math.PI * 2, nJ = 3 + (rr() < 0.5 ? 1 : 0);
  for (let k = 0; k < nJ; k++) {
    const a = az0 + k * ((Math.PI * 2) / nJ) + (rr() - 0.5) * 0.9, el = (rr() - 0.4) * 0.9;
    cuts.push({ n: V(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)), d: 0.55 + rr() * 0.25 });
  }
  const lumps = Array.from({ length: 9 }, () => ({ c: V(rr() - 0.5, rr() - 0.5, rr() - 0.5), a: (rr() - 0.5) * 0.26, w: 0.18 + rr() * 0.24 }));
  const dimples = Array.from({ length: 7 }, () => ({ c: V(rr() - 0.5, rr() * 0.8, rr() - 0.5), a: -0.05 - rr() * 0.06, w: 0.08 + rr() * 0.09 }));
  const BEVEL = 0.18;
  const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  const pos = g.attributes.position as THREE.BufferAttribute;
  const dir = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    dir.fromBufferAttribute(pos, i).normalize();
    let rad = 1 / Math.pow(Math.abs(dir.x) ** pw + Math.abs(dir.y / ey) ** pw + Math.abs(dir.z / ez) ** pw, 1 / pw);
    for (const c of cuts) { const t = dir.dot(c.n); if (t > 0.05) rad = smin(rad, c.d / t, BEVEL); }
    let bump = 0;
    for (const l of [...lumps, ...dimples]) bump += l.a * Math.exp(-(1 - dir.dot(l.c)) / (l.w * l.w));
    bump += 0.03 * Math.sin(dir.x * 9.1 + seed) * Math.sin(dir.y * 8.3 + 1.7 * seed) * Math.sin(dir.z * 7.7 - seed);
    dir.multiplyScalar(rad * (1 + bump));
    pos.setXYZ(i, dir.x, dir.y, dir.z);
  }
  g.computeBoundingBox();
  const bb = g.boundingBox!, mid = new THREE.Vector3(), size = new THREE.Vector3();
  bb.getCenter(mid);
  bb.getSize(size);
  g.translate(-mid.x, -mid.y, -mid.z);
  g.scale(2 / size.x, 2 / size.y, 2 / size.z);
  g.computeVertexNormals();
  return g;
}

/** linear albedos for the brink's rubble: the stone his 009's cream (212 199 188 lit, 162 151 138 turned from the sun,
 *  its pits 115 110 102), the lichen from deep orange through his 216 144 74 to yellow, grey crust and black specks */
const RUB_CREAM = vec3(0.66, 0.54, 0.4), RUB_GREY = vec3(0.36, 0.35, 0.33);
const LICHEN_DEEP = vec3(0.47, 0.19, 0.06), LICHEN_YEL = vec3(0.6, 0.39, 0.13);

/**
 * The rubble's material: the island's light (MeshStandardNodeMaterial, as the ledge's blocks), its colour and relief
 * from the noise tile (solid taps at 35, 11, 3.5 and 1.2 cm). The stone: cream, mottled, darker in its pits, greyer in
 * patches, shut from the sky toward where the ground meets it (the piece's own `iRub.w`). The lichen: a crust whose
 * share of the piece is its own (`iRub.x`), more on what faces up: its edge where four octaves meet a narrow step, so
 * it breaks at the centimetre into granules and islands; inside it the areoles, cracked darker, deep orange at its
 * heart to yellow toward its rim. Between its patches grey crust and black specks. The relief: pits and granules as
 * a lean of the normal, near at hand.
 */
function brinkMaterial(noiseTile?: THREE.Texture | null): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const p = positionWorld;
  const tile = noiseTile ? noiseTaps(noiseTile) : null;
  const sn = (m: number, ou: number, ov: number): any => (tile ? tile.solid(p, m, m, ou, ov) : mx_noise_float(p.div(m)).mul(0.3));
  // (each about -0.6 to 0.6, spread 0.27; the finer two faded out as a pixel grows past them, so from afar the crust
  // keeps its patches and does not sparkle)
  const mpp = max(length(dFdx(p)), length(dFdy(p)));
  const nA = sn(0.35, 0.13, 0.41), nB = sn(0.11, 0.59, 0.23);
  const nC = sn(0.035, 0.31, 0.89).mul(smoothstep(0.02, 0.009, mpp)), nD = sn(0.012, 0.83, 0.67).mul(smoothstep(0.008, 0.0035, mpp));
  const own = attribute('iRub', 'vec4');
  const share = own.x, tone = own.y, foot = own.w;
  // the stone
  const pits = smoothstep(0.08, 0.34, nC.mul(0.75).add(nD.mul(0.55)).add(nB.mul(0.25)));
  // (and its solution holes, dark pockets of two to six centimetres in clusters, where the weather has eaten into it)
  const holes = smoothstep(0.28, 0.42, nB.mul(0.45).add(nC.mul(0.85)).add(nA.mul(0.2)));
  let stone: any = RUB_CREAM.mul(tone).mul(float(0.9).add(nB.mul(0.2)).add(nA.mul(0.14))).mul(float(1).sub(pits.mul(0.38))).mul(float(1).sub(holes.mul(0.45)));
  stone = mix(stone, stone.mul(vec3(0.8, 0.8, 0.84)), smoothstep(0.05, 0.35, nA.mul(-1).add(nB.mul(0.5))).mul(0.55));
  // the lichen's crust
  const up = normalWorld.y;
  const field = nA.mul(0.9).add(nB.mul(0.7)).add(nC.mul(0.5)).add(nD.mul(0.45)).add(smoothstep(-0.6, 0.6, up).sub(0.5).mul(0.35));
  const thr = mix(float(0.5), float(-0.2), share);
  const crust = smoothstep(thr, thr.add(0.045), field);
  const heart = smoothstep(thr.add(0.04), thr.add(0.4), field);
  const areole = smoothstep(0.0, 0.1, abs(nC.add(nD.mul(0.5))));
  let lich: any = mix(LICHEN_YEL, LICHEN_DEEP, heart.mul(0.75).add(nB.mul(0.6)).clamp(0, 1));
  lich = lich.mul(float(0.68).add(areole.mul(0.32))).mul(float(0.92).add(nD.mul(0.35)));
  // (its rim thin, the stone showing through it)
  let col: any = mix(stone, lich, crust.mul(mix(float(0.55), float(0.95), heart)));
  // grey crust and black specks between its patches
  const greyCrust = smoothstep(0.12, 0.2, nB.mul(-0.9).add(nD.mul(0.5)).add(nA.mul(0.3))).mul(float(1).sub(crust)).mul(0.55);
  col = mix(col, RUB_GREY.mul(float(0.85).add(nD.mul(0.4))), greyCrust);
  col = mix(col, vec3(0.045, 0.045, 0.04), smoothstep(0.4, 0.5, nD.add(nB.mul(0.45))).mul(0.7));
  // shut from the sky toward the ground
  const ao = mix(float(0.32), float(1), smoothstep(foot.sub(0.05), foot.add(0.9), positionGeometry.y));
  mat.colorNode = col.mul(ao);
  // pits and granules
  const bump = vec3(nC.sub(nD.mul(0.6)), nD.mul(0.3), nD.sub(nC.mul(0.7))).mul(0.4).add(vec3(nB, 0, nA.mul(-1)).mul(0.18));
  mat.normalNode = transformNormalToView(normalize(normalWorld.add(bump)));
  mat.roughnessNode = mix(float(0.93), float(0.85), crust);
  return mat;
}

/** The grass in the brink's joints (his 009: carritx standing out of the rubble between and round the goats), records for
 *  the cape's plant kit as ledgeTufts, off the goats' rounds: between the heaps and at their feet more than in them
 *  (brinkHeaps; the night of November 7: some 55, a quarter to a half metre across; until then about one in two
 *  square metres over the whole band, 45, to 0.47 m) */
export function brinkTufts(): PlantRecord[] {
  const r = rng(6236);
  const out: PlantRecord[] = [];
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  for (let n = 0; n < 21 * 4.2 * 0.58; n++) {
    const x = BRINK_X0 + r() * 21;
    const c = Math.min(lip.length - 1, Math.max(0, Math.floor((x - RECT.x0) / CELL)));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.6 + r() * 3.8;
    if (goatGap(x, z) < 0.6) continue;
    if (r() < heapAt(x, z) * 1.05) continue;
    const sp = r();
    out.push({ east: x, north: -z, species: sp < 0.85 ? 'carritx' : 'helichrysum', width: 0.24 + r() * 0.24, yaw: r() * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.55 + r() * 0.4 });
  }
  return out;
}

/** The share of the ledge's life a point of the slope keeps (its stones, slopeStones): its own thinning away from the
 *  outline (a fifth by 13 m), a sprinkle to his tripod, and his 009's foreground at the brink where he stood. (The
 *  sprinkle a third of what it was until the night of November 7, 0.05: its 410 stones on the ground above the cliff
 *  cost his tripod's view as much as the drifts that now stand there, slopeTufts; some 260 now) */
function slopeLife(x: number, z: number, brinkK = 0.45): number {
  const d = outside(x, z);
  const near = Math.exp(-d / 8);
  const brink = Math.exp(-((x - BRINK_009[0]) ** 2 + (z - BRINK_009[1]) ** 2) / (2 * 3.5 * 3.5));
  return Math.min(1, near + brinkK * brink + 0.016);
}

/** The slope's paint round the ledge (the mask's A, ledgeSurface): its lichen, its grey weathering and its green in the
 *  joints, 1 at the outline and thinning as slopeLife but faster (a tenth by 13 m; none past about 17 m), and his 009's
 *  foreground at the brink where he stood */
function slopePaint(x: number, z: number): number {
  const d = outside(x, z);
  const brink = Math.exp(-((x - BRINK_009[0]) ** 2 + (z - BRINK_009[1]) ** 2) / (2 * 4 * 4));
  const v = Math.min(1, Math.exp(-d / 5.5) + 0.35 * brink);
  return v < 0.04 ? 0 : v;
}

/** the slope round the ledge and up toward his tripod (world): from 12 m west of the ledge to 10 m east of it, from the
 *  sheer drop's brink to 4 m past his tripod; none on the ledge (its own) nor on the sea side of its lip */
const SLOPE = { x0: -228, x1: -150, z0: -256, z1: -203 };
function onSlope(x: number, z: number, lip: Float32Array): boolean {
  if (inside(x, z) || Math.hypot(x - TRIPOD[0], z - TRIPOD[1]) < KEEP) return false;
  const c = Math.floor((x - RECT.x0) / CELL);
  const l = c >= 0 && c < lip.length ? lip[c] : NaN;
  // (on the ledge's own columns, only up from its lip's band; past its ends, up from its lip's height on the cliff)
  return Number.isNaN(l) ? z > -249 : z > l + 1.0;
}

/**
 * THE SLOPE'S LIFE (the jack-proxy's taste pick on the ledge, approved November 7: "the green ledge as the only green
 * on the beige slope in the wide view; carry lichen stones and Helichrysum up toward his tripod"). His 009 and 010 have,
 * in their foreground at the brink where he stood, Helichrysum's silver cushions in gold flower and limestone orange
 * with lichen; his 018 the slope at his tripod red earth with carritx and stones. So the ledge's life goes on round it
 * and up the slope, thinning away from it: stones here (the scree's, as the brink's, a little greyer, his orange lichen
 * on four in five), Helichrysum and a little carritx and the spiny cushions in slopeTufts, and on the cliff's own
 * stone the ledge's lichen, grey weathering and green in the joints (slopePaint, ledgeSurface). A stone on ground to
 * 78 degrees, leant half to most of the way to it: on the gentler lying with it, on the faces wedged and jutting from
 * their joints. About 2 a square metre beside the ledge (some 1,400 lie), 0.4 at the brink 13 m off, a sprinkle to his
 * tripod; none within 6.5 m of it (his ledge's beds).
 */
export function slopeStones(): ScreeExtra[] {
  const r = rng(6234);
  const out: ScreeExtra[] = [];
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  const STEP = 0.5;
  for (let x = SLOPE.x0; x < SLOPE.x1; x += STEP) for (let z = SLOPE.z0; z < SLOPE.z1; z += STEP) {
    const px = x + r() * STEP, pz = z + r() * STEP;
    const u = r();
    if (!onSlope(px, pz, lip)) continue;
    if (u > slopeLife(px, pz) * 2 * STEP * STEP) continue;
    // (leant half to most of the way to the ground: on gentle ground near flat, on the faces jutting from their joints)
    const rad = powerSize(0.06, 0.3, 1.9, r());
    // (weathered a little greyer than the brink's broken pieces)
    const lit = 0.62 + r() * 0.24;
    out.push({
      x: px, z: pz, r: rad, h: 0.45 + r() * 0.3, d: 0.55 + r() * 0.4, yaw: r() * Math.PI * 2,
      lean: 0.45 + r() * 0.4, sink: 0.15 + r() * 0.2, minUp: 0.2,
      tint: [RUBBLE_TINT[0] * lit, RUBBLE_TINT[1] * lit, RUBBLE_TINT[2] * lit], cast: 0, lichen: r() < 0.8 ? 0.7 + r() * 0.3 : 0.2,
    });
  }
  return out;
}

/** a smooth value noise, 0 to 1, a cell a unit */
function valueNoise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const h = (i: number, j: number) => {
    let t = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041);
    t = Math.imul(t ^ (t >>> 13), 1274126177);
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  };
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
const step01 = (e0: number, e1: number, v: number) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** how far into one of the slope's drifts a point lies (0 between them, 1 in their hearts): patches of four to ten
 *  metres, ragged at two or three, about a fifth of the ground */
function driftAt(x: number, z: number): number {
  return step01(0.56, 0.66, 0.62 * valueNoise(x / 7.5, z / 7.5, 61) + 0.38 * valueNoise(x / 3, z / 3, 62));
}

/** where his 009 and its two wide views stand (the brink's edge, world x, z): a plant at the eye's feet is drawn whole */
const EYE_009: [number, number] = [-202.01, -226.19];
/** the drifts' ground (world): the gentler ground above the cliff, from 18 m west of his tripod to 50 m east of it
 *  (fading over its last 8 and 10 m), from the cliff's brink to 6 m past his tripod */
const DRIFTS = { x0: -214, x1: -146, z0: -244, z1: -201 };

/**
 * The slope's plants (records for the cape's plant kit, as ledgeTufts). (Night of November 7, the jack-proxy's fourth
 * walk: from the wide views they were built for and on the Dell, new and old could not be told apart, "the gentler
 * ground between his tripod and the ledge still bare beige": most of the 350 small plants stood on the cliff's face
 * round the ledge, 63 to 76 degrees, a sprinkle on the gentle ground; and his words of an earlier change, "It's still
 * pretty hard for me to tell the difference".) His 018 has the ground at his tripod red earth with big carritx
 * fountains; his 009 and 010 Helichrysum's silver cushions at the brink. So, on the gentler ground above the cliff
 * (to 37 degrees over a metre, none past 63, between the two a share), fewer and bigger: carritx clumps of 0.5 to
 * 0.8 m and Helichrysum cushions of 0.6 to 1 m, the spiny cushions among them, in drifts (driftAt: half a plant a square metre
 * in their hearts, 0.02 between them), the carritx most in a drift's heart and the Helichrysum at its rim; thinning
 * toward his tripod (none within 13 m of it, whole by 26 m off: from his tripod's view a plant at its feet is drawn
 * whole), fading at the ground's east and west ends (from 18 m west of his tripod: further west the first view sees
 * it, at its foot). And on the cliff's steps round the ledge under 63 degrees a few, in the same drifts (0.05 to 0.35
 * a square metre beside it, thinning by 5 m). (The wide
 * views from his 009 camera see the ledge, its steps and the 63 to 90 degree face, not this ground, which lies behind
 * that camera; the tripod's view and the first view's foot do.) None within 3 m of his 009's eye and fewer by 7 m (a
 * plant there is drawn whole in the wide views from it); none within 6.5 m of his tripod (his ledge's beds). Some 115.
 */
export function slopeTufts(heightAt: (x: number, z: number) => number): PlantRecord[] {
  const r = rng(6235);
  const out: PlantRecord[] = [];
  const STEP = 0.7;
  for (let x = DRIFTS.x0; x < DRIFTS.x1; x += STEP) for (let z = DRIFTS.z0; z < DRIFTS.z1; z += STEP) {
    const px = x + r() * STEP, pz = z + r() * STEP;
    const u = r(), sp = r(), sw = r(), sy = r(), sv = r();
    if (inside(px, pz)) continue;
    const dT = Math.hypot(px - TRIPOD[0], pz - TRIPOD[1]), dE = Math.hypot(px - EYE_009[0], pz - EYE_009[1]);
    if (dT < KEEP || dE < 3) continue;
    const gx = heightAt(px + 0.5, pz) - heightAt(px - 0.5, pz), gz = heightAt(px, pz + 0.5) - heightAt(px, pz - 0.5);
    const up = 1 / Math.hypot(gx, gz, 1);
    // (none on the cliff's face, past 63 degrees: his photographs have none there)
    if (up < 0.45) continue;
    const gentle = step01(0.6, 0.8, up);
    const dr = driftAt(px, pz);
    const toward = step01(13, 26, dT);
    const ends = step01(DRIFTS.x0, DRIFTS.x0 + 8, px) * step01(DRIFTS.x1, DRIFTS.x1 - 10, px) * step01(DRIFTS.z1, DRIFTS.z1 - 3, pz);
    // (and on the cliff's steps round the ledge, 37 to 63 degrees, its drifts too: the wide views from his 009 camera
    // see the ledge, its flanks and the face, not the ground behind the camera)
    const ring = (1 - gentle) * (0.05 + 0.3 * dr) * Math.exp(-outside(px, pz) / 5);
    const dens = (gentle * toward * ends * (0.02 + 0.5 * dr) + ring) * (0.3 + 0.7 * step01(3, 7, dE));
    if (u > dens * STEP * STEP) continue;
    // (carritx most in a drift's heart, Helichrysum at its rim and on the cliff's steps)
    const grass = gentle * (0.25 + 0.35 * dr) + (1 - gentle) * (0.1 + 0.25 * dr);
    const species = sp < 0.14 ? 'spiny-cushion' : sp < 0.14 + 0.86 * grass ? 'carritx' : 'helichrysum';
    const width = species === 'carritx' ? 0.5 + sw * 0.3 : species === 'helichrysum' ? 0.6 + sw * 0.4 : 0.4 + sw * 0.3;
    out.push({ east: px, north: -pz, species, width, yaw: sy * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.55 + sv * 0.4 });
  }
  return out;
}
