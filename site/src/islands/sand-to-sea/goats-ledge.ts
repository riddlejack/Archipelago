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
//  - (evening of November 7) the goats' brink as a heap of broken limestone, the scree's stones wedged into it
//    (brinkRubble, brinkTufts; `?brink=old` the smooth stone before), and the ledge's life carried round it and up the
//    slope toward his tripod, thinning away from it: lichened stones, Helichrysum and the ledge's lichen and green on the
//    cliff's own stone (slopeStones, slopeTufts, slopePaint; `?slopelife=old` the ledge alone on the bare slope before).
// `?ledge=old`: none of it (the ledge as before November 7). `?goats=0`: the ledge without its goats.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, float, max, min, mix, mx_noise_float, normalWorld, normalize, positionWorld, property, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import type { PlantRecord } from '../kit/plants';
import type { IslandContext } from '../types';
import { noiseTaps } from './sand';
import type { ScreeExtra } from './scree-core';

const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** the ledge as built from November 7 (false: `?ledge=old`, as before) */
export const LEDGE_ON = _q.get('ledge') !== 'old';
/** the goats' brink as broken limestone, the scree's stones wedged into it (brinkRubble; false: `?brink=old`, the
 *  smooth stone between the goats as before the evening of November 7) */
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
    // (under the goats' brink's rubble, brinkRubble, the stone gives way to earth and grass in its joints, darker: on
    // the stone's pale bank the broken pieces read as a bank strewn with gravel, not as his 009's heap; ?brink=old none)
    const heap = BRINK_ON ? M.g.mul(smoothstep(-203.5, -200.5, p.x)).mul(smoothstep(-180.5, -183.5, p.x)) : float(0);
    const stone = smoothstep(0.47, 0.61, field).mul(float(1).sub(heap.mul(0.55)));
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
    turf = mix(turf, mix(EARTH.mul(0.55), GRASS_DARK, smoothstep(-0.6, 0.9, n1.x.add(n2.y.mul(0.5)))), heap.mul(0.45));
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
    const greenH = smoothstep(0.45, 0.8, n2.x.mul(0.45).add(n1.y.mul(0.35)).add(n0.z.mul(0.12)).add(halo.mul(0.6)).sub(0.2))
      .mul(smoothstep(0.3, 0.55, up.add(n1.z.mul(0.05)))).mul(halo);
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
  rock = mix(rock, LICHEN, L.z);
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
  type B = { x: number; z: number; w: number; h: number; d: number; yaw: number; sink: number };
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
  // along the lip: bedded blocks of half a metre to a metre and a half, tabular, heaped two and three deep over its
  // band (from 2.8 m seaward of the outline to 1.6 m in), with smaller ones between
  for (let x = RECT.x0 + 4; x < RECT.x1 - 3; x += 0.12 + r() * 0.3) {
    const c = Math.min(lip.length - 1, Math.floor((x - RECT.x0) / CELL));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.8 + r() * 4.4;
    // (none where a goat grazes or walks its round)
    if (!clear(x, z, 1.3)) continue;
    const w = r() < 0.55 ? 0.55 + r() * 1.0 : 0.22 + r() * 0.35;
    put({ x, z, w, h: w * (0.32 + r() * 0.25), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: w > 0.8 ? 0.25 : 0.35 });
  }
  // and the rubble between them: broken pieces of a fifth of a metre to two thirds, over the same band and a metre
  // further in, so the lip reads as his 009's, a third pale stone, the rest shadow and grass between
  for (let x = RECT.x0 + 4; x < RECT.x1 - 3; x += 0.08 + r() * 0.16) {
    const c = Math.min(lip.length - 1, Math.floor((x - RECT.x0) / CELL));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.6 + r() * 5.2;
    if (!clear(x, z, 0.9) || r() < 0.25) continue;
    const w = 0.2 + Math.pow(r(), 1.6) * 0.5;
    put({ x, z, w, h: w * (0.4 + r() * 0.3), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: 0.4 });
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
/** the limestone of the brink's rubble (his 009 lit 200 to 211 sRGB, the ledge's blocks' own STONE), linear */
const RUBBLE_TINT: [number, number, number] = [0.74, 0.6, 0.41];

/**
 * THE GOATS' BRINK (the jack-proxy's fault 9 on the ledge, approved November 7: "the brink between the goats stays
 * smooth stone where his photo has rubble"). His 009 and 010 have the brink round and between the two goats, where the
 * ledge falls 55 to 75 degrees to the sheer drop, a heap of broken limestone: blocks of a hand to a metre across, pale
 * where lit, orange with lichen, stacked and wedged into the slope with grass in their joints, and the goats among them.
 * The ledge's blocks (createLedgeRocks) keep off the goats' rounds and off ground past 72 degrees, so the island drew
 * it as one smooth pale bank. Here its pieces, as the scree's stones (scree-core.ts ScreeExtra: its broken shapes in the
 * cliff's photographed limestone, seated by the scree in the half-metre window's own ground, drawn in its draws): over
 * the lip's band from 2.8 m seaward of the outline (the brink of the sheer drop) to 0.6 m into the turf, from 9 m west
 * of goat A to 9 m east of goat B (thinning over the last 4 m into the ledge's own blocks), eleven tried a square metre
 * (about 560 lie), sized 12 cm to 0.9 m across with the small the most, leant half to nearly all the way to the slope
 * and wedged into it; none on a goat (its round and its body, as goatGap), and within 1.25 m of one only pieces under
 * 40 cm, sunk deeper, but where they lie seaward of it, below its hooves (his goats stand on the heap, not in it). In
 * his 009's limestone (RUBBLE_TINT), seven in ten with his orange lichen; they cast to 160 m (the field's own to 45:
 * from his 009's 66 m the heap is light and its shadows). Under them the ledge's stone gives way to earth and grass in
 * their joints (ledgeSurface, `heap`), and carritx stands among them (brinkTufts).
 */
export function brinkRubble(): ScreeExtra[] {
  const r = rng(6233);
  const out: ScreeExtra[] = [];
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  const X0 = -202.5, X1 = -181.5, END = 4;
  const area = (X1 - X0) * 3.4;
  for (let n = 0; n < area * 11; n++) {
    const x = X0 + r() * (X1 - X0);
    const c = Math.min(lip.length - 1, Math.max(0, Math.floor((x - RECT.x0) / CELL)));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.8 + r() * 3.4;
    // (thinning into the ledge's own blocks over the band's last END metres either way)
    const ends = Math.min(1, (x - X0) / END, (X1 - x) / END);
    if (r() > ends) continue;
    let rad = powerSize(0.06, 0.46, 1.6, r());
    const gap = goatGap(x, z);
    if (gap < 0.2 + 0.5 * rad) continue;
    // (within a metre and a quarter of a goat's round and not below it toward the sea, only the smaller, sunk deeper:
    // his goats stand on the heap, not in it; seaward of a goat a block lies below its hooves)
    const g = LEDGE_GOATS.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    const close = gap < 1.25 && !(z < g.z - 0.35 && gap > 0.35 + 0.6 * rad);
    if (close) rad = Math.min(rad, 0.08 + 0.12 * r());
    const lit = 0.8 + r() * 0.2;
    out.push({
      x, z, r: rad, h: 0.35 + r() * 0.3, d: 0.6 + r() * 0.4, yaw: r() * Math.PI * 2,
      lean: 0.5 + r() * 0.45, sink: (close ? 0.3 : 0.1) + r() * 0.25, minUp: 0.22,
      tint: [RUBBLE_TINT[0] * lit, RUBBLE_TINT[1] * lit, RUBBLE_TINT[2] * lit], cast: 160,
      lichen: r() < 0.7 ? 0.6 + r() * 0.4 : 0,
    });
  }
  return out;
}

/** The grass in the brink's joints (his 009: carritx standing out of the rubble between and round the goats), records for
 *  the cape's plant kit as ledgeTufts: about one in two square metres over the rubble's band, off the goats' rounds */
export function brinkTufts(): PlantRecord[] {
  const r = rng(6236);
  const out: PlantRecord[] = [];
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  for (let n = 0; n < 21 * 4.2 * 0.55; n++) {
    const x = -202.5 + r() * 21;
    const c = Math.min(lip.length - 1, Math.max(0, Math.floor((x - RECT.x0) / CELL)));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.6 + r() * 3.8;
    if (goatGap(x, z) < 0.6) continue;
    const sp = r();
    out.push({ east: x, north: -z, species: sp < 0.85 ? 'carritx' : 'helichrysum', width: 0.22 + r() * 0.25, yaw: r() * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.55 + r() * 0.4 });
  }
  return out;
}

/** The share of the ledge's life a point of the slope keeps: its own thinning away from the outline (a fifth by 13 m),
 *  a sprinkle to his tripod, and his 009's foreground at the brink where he stood */
function slopeLife(x: number, z: number, brinkK = 0.45): number {
  const d = outside(x, z);
  const near = Math.exp(-d / 8);
  const brink = Math.exp(-((x - BRINK_009[0]) ** 2 + (z - BRINK_009[1]) ** 2) / (2 * 3.5 * 3.5));
  return Math.min(1, near + brinkK * brink + 0.05);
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

/**
 * The slope's plants (records for the cape's plant kit, as ledgeTufts): Helichrysum most (two in three: his 009's and
 * 010's foreground at the brink; beside the ledge a third carritx, its grass going on a little way), the spiny
 * cushions among it; on ground to 76 degrees (`heightAt` over a metre: Helichrysum is a cliff plant), a third as many
 * on the faces as on the gentler; thinning away from the ledge as slopeStones: about 0.8 a square metre beside it,
 * 0.15 at the brink 13 m off, a few more in his 009's foreground, a sprinkle to his tripod (some 350 in all).
 */
export function slopeTufts(heightAt: (x: number, z: number) => number): PlantRecord[] {
  const r = rng(6235);
  const out: PlantRecord[] = [];
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  const STEP = 0.8;
  for (let x = SLOPE.x0; x < SLOPE.x1; x += STEP) for (let z = SLOPE.z0; z < SLOPE.z1; z += STEP) {
    const px = x + r() * STEP, pz = z + r() * STEP;
    const u = r(), sp = r();
    if (!onSlope(px, pz, lip)) continue;
    // (Helichrysum is a cliff plant: on the faces too, out of their joints, fewer the steeper, none past 76 degrees)
    const gx = heightAt(px + 0.5, pz) - heightAt(px - 0.5, pz), gz = heightAt(px, pz + 0.5) - heightAt(px, pz - 0.5);
    const up = 1 / Math.hypot(gx, gz, 1);
    if (up < 0.24) continue;
    const t = Math.min(1, (up - 0.24) / 0.46);
    // (fewer in his 009's foreground than the stones: a plant at the eye's feet is drawn whole, a few thousand
    // triangles; the wide view from his 009 camera paid 0.2 M triangles for them at 0.95 and the brink's full share)
    if (u > slopeLife(px, pz, 0.2) * 0.8 * STEP * STEP * (0.35 + 0.65 * t * t * (3 - 2 * t))) continue;
    // (beside the ledge its grass goes on a little way, carritx a third; further, Helichrysum the most)
    const grassy = Math.exp(-outside(px, pz) / 4) * 0.3;
    const species = sp < 0.68 - grassy ? 'helichrysum' : sp < 0.88 ? 'carritx' : 'spiny-cushion';
    const width = species === 'helichrysum' ? 0.3 + r() * 0.3 : species === 'carritx' ? 0.3 + r() * 0.3 : 0.22 + r() * 0.2;
    out.push({ east: px, north: -pz, species, width, yaw: r() * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.5 + r() * 0.45 });
  }
  return out;
}
