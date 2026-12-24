// What the shore wood (shore-wood.ts) is drawn with: the scrub's bare birch wood of tree-look.ts (its stems' least
// breadth, its twigs as ribbons a pixel wide that go as faint as their share of the pixel), instanced, each plant
// turned and scaled by its instance; the twigs thinned by their order for a plant few pixels to the metre, those kept
// standing for the rest; and the far card, a plant's own pictures (baked from the same ribbons) turned to the eye.
// Per instance (both levels): iA = foot x, y, z and turn; iB = scale, keep (the share of the twigs drawn), fade (the
// level's share of the plant, 0..1), and for a card iB = ball radius, ball middle's height, fade, kind.
// TSL node materials only (WebGPU and the WebGL2 backend).
import * as THREE from 'three/webgpu';
import {
  abs, asin, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, clamp, cos, cross, dot, float, floor, fract, int, max, min, mix,
  modelViewMatrix, modelWorldMatrixInverse, mx_noise_float, normalGeometry, normalize, positionGeometry, screenCoordinate, screenSize, select, sin, smoothstep,
  step, texture, transformNormalToView, uniform, varying, vec2, vec3, vec4, length,
} from 'three/tsl';
import type { Env } from './env';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** bearings, and heights of eye (degrees), of a plant's far pictures */
export const CARD_AZ = 16;
export const CARD_EL = [4, 20, 45, 80];
/** device pixels across one picture */
export const CARD_T = 64;
/** pictures across a view's block (kinds in columns, then rows) */
export const CARD_COLS = 4;

/** tree-look.ts's birch, dark and pale (linear) */
const DARK: [number, number, number] = [0.035, 0.03, 0.03];
const PALE: [number, number, number] = [0.13, 0.115, 0.105];
/** a far plant's colour: the mean of its wood and twigs as tree-look draws them */
const CARD_ALBEDO: [number, number, number] = [0.075, 0.066, 0.062];

export interface WoodLooks {
  /** near stems and branches */
  tube: THREE.MeshLambertNodeMaterial;
  /** near twigs, and the far level's whole plant (every line a ribbon) */
  rib: THREE.MeshLambertNodeMaterial;
  /** the far card */
  card: THREE.MeshLambertNodeMaterial;
  /** the pictures' coverage (white, blended): drawn into the atlas */
  bake: THREE.MeshBasicNodeMaterial;
  /** metres a picture's pixel in the bake, in the picture's units */
  uBakePx: N;
  /** the cards' coverage gain (matched to the ribbons they replace) */
  uCardGain: N;
}

export interface CardAtlas { texture: THREE.Texture; width: number; height: number; rows: number }

export function createWoodLooks(env: Env, atlas: CardAtlas): WoodLooks {
  const uTime = env.uTime as N;
  const uWind = env.uWind as N;
  const uWindSpeed = env.uWindSpeed as N;
  const uSky = env.uSkyLight as N;
  const uBakePx = uniform(0.03);
  const uCardGain = uniform(1.08);

  /** tree-look.ts's stir: a gust down the wind, a quicker shiver on it */
  const stir = (p: N, w: N) => {
    const ph = dot(p.xz, uWind).mul(0.85).sub(uTime.mul(1.9));
    const a = sin(ph).mul(0.6).add(sin(ph.mul(2.3).add(p.y.mul(1.3))).mul(0.28)).add(sin(uTime.mul(5.3).add(p.x.mul(4.1)).add(p.z.mul(3.3))).mul(0.12));
    const amp = uWindSpeed.mul(0.009).mul(w).mul(w);
    return vec3(uWind.x.mul(a), sin(ph.mul(1.31).add(1)).mul(0.4), uWind.y.mul(a)).mul(amp);
  };
  /** a pixel's breadth in metres at a point (tree-look.ts pixelAt) */
  const pixelAt = (p: N) => modelViewMatrix.mul(vec4(p, 1)).z.negate().max(0.05).mul(2).div((cameraProjectionMatrix as N).element(int(1)).y.mul(screenSize.y));
  const skyOn = (ny: N) => uSky.mul(ny.mul(0.5).add(0.5).mul(0.8).add(0.2)).mul(0.14);
  const dark = vec3(...DARK), pale = vec3(...PALE);

  const iA = attribute('iA', 'vec4') as N;
  const iB = attribute('iB', 'vec4') as N;
  const yc = cos(iA.w), ys = sin(iA.w);
  /** a vector of the plant's own frame turned to its place's */
  const turn = (v: N) => vec3(v.x.mul(yc).add(v.z.mul(ys)), v.y, v.z.mul(yc).sub(v.x.mul(ys)));
  const placed = iA.xyz.add(turn(positionGeometry.mul(iB.x)));
  const aSway = attribute('aSway', 'float') as N;
  /** each pixel a number 0..1 (interleaved gradient noise), turned by the plant's foot */
  const own = fract(sin(dot(iA.xz, vec2(12.9898, 78.233)).mul(0.0137)).mul(43758.5453));
  const dither = fract(fract(dot(floor(screenCoordinate.xy), vec2(0.06711056, 0.00583715))).mul(52.9829189).add(own));

  // ---- near stems and branches: tree-look.ts's birch tube ----
  const tube = new THREE.MeshLambertNodeMaterial();
  {
    const aBark = attribute('aBark', 'vec3') as N;
    const rest = placed.add(stir(placed, aSway));
    const nrm = turn(normalGeometry);
    const rad = length(aBark.xy).mul(iB.x);
    const wide = max(rad, pixelAt(rest).mul(0.45));
    tube.positionNode = rest.add(nrm.mul(wide.sub(rad)).mul(step(1e-5, rad)));
    tube.normalNode = normalize(transformNormalToView(nrm));
    const albedo = mix(dark, pale, mx_noise_float(aBark.mul(vec3(40, 40, 9))).mul(0.5).add(0.5));
    tube.colorNode = albedo;
    (tube as N).emissiveNode = albedo.mul(skyOn(nrm.y));
    // (handing over to the far level: each pixel the one level's or the other's)
    tube.opacityNode = step(dither, iB.z);
    tube.alphaTest = 0.5;
  }

  /** the ribbon: tree-look.ts's fine twig, its breadth by the pixel `px`; thinned by its order past `keep` */
  const ribbon = (m: THREE.Material & { positionNode: N; opacityNode: N }, bake: boolean) => {
    const aRib = attribute('aRib', 'vec2') as N;
    const aAxis = attribute('aAxis', 'vec3') as N;
    const aRank = attribute('aRank', 'float') as N;
    const rest = bake ? placed : placed.add(stir(placed, aSway));
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const across = normalize(cross(turn(aAxis), eye.sub(rest)));
    const px = bake ? uBakePx : pixelAt(rest);
    const r = aRib.y.mul(iB.x);
    const halfPx = max(r.div(px), 0.5);
    const share = clamp(r.div(px).mul(2), 0, 1).pow(0.72);
    m.positionNode = rest.add(across.mul(aRib.x).mul(halfPx.add(0.5)).mul(px));
    const keep = iB.y;
    const thinned = keep.lessThan(0.999);
    // the twigs kept stand for those left out (the order's first `keep` drawn, its last quarter fading): the plant
    // keeps its cover as the twigs thin. The stems and branches (rank 0) are always drawn, as themselves
    const boost = select(thinned.and(aRank.greaterThan(0)), float(1).div(keep.mul(0.875)), float(1));
    const fadeR = select(thinned, float(1).sub(smoothstep(keep.mul(0.75), keep, aRank)), float(1));
    const vAcross = varying(aRib.x.mul(halfPx.add(0.5))) as N;
    const vHalf = varying(halfPx) as N;
    const vShare = varying(min(share.mul(boost), 1).mul(fadeR).mul(iB.z));
    m.opacityNode = clamp(vHalf.add(0.5).sub(abs(vAcross)), 0, 1).mul(vShare);
  };
  const rib = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  {
    ribbon(rib as N, false);
    const albedo = mix(dark, pale, mx_noise_float(placed.mul(2.3)).mul(0.3).add(0.4));
    rib.colorNode = albedo;
    // lit as a twig is from all round: half up, half toward the eye
    rib.normalNode = normalize(transformNormalToView(vec3(0, 1, 0)).add(vec3(0, 0, 0.7)));
    (rib as N).emissiveNode = albedo.mul(skyOn(float(1)));
  }
  const bake = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false });
  {
    ribbon(bake as N, true);
    bake.colorNode = vec3(1);
    bake.toneMapped = false;
    bake.fog = false;
  }

  // ---- the far card: the plant's pictures, the four nearest the view, turned to the eye ----
  const card = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  {
    const AZ = CARD_AZ, EL = CARD_EL, T = CARD_T, VC = CARD_COLS;
    const rho = iB.x, centre = iA.xyz.add(vec3(0, iB.y, 0));
    const camRight = normalize(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(1, 0, 0, 0))).xyz);
    const camUp = normalize(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0, 1, 0, 0))).xyz);
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const toEye = normalize(eye.sub(centre));
    const corner = positionGeometry.xy;
    // (a ball's half radius toward the eye: from a low eye its lower edge goes into the snow before the plant's foot)
    const P = centre.add(camRight.mul(corner.x.mul(rho))).add(camUp.mul(corner.y.mul(rho))).add(toEye.mul(rho.mul(0.5)));
    card.positionNode = P;
    const back = (v: N) => vec3(v.x.mul(yc).sub(v.z.mul(ys)), v.y, v.z.mul(yc).add(v.x.mul(ys)));
    const d = back(toEye);
    const ai = fract(atan(d.x, d.z).div(2 * Math.PI).add(1)).mul(AZ);
    // (a bare birch is lines: two pictures of it a bearing apart, blended evenly, are a blur; so the nearest one
    // holds over most of the step and the hand-over to the next is short)
    const i0 = floor(ai), fa = smoothstep(0.3, 0.7, ai.sub(i0));
    const e = clamp(asin(clamp(d.y, -1, 1)).mul(180 / Math.PI), EL[0], EL[EL.length - 1]);
    let et: N = float(0);
    for (let j = 0; j + 1 < EL.length; j++) et = et.add(clamp(e.sub(EL[j]).div(EL[j + 1] - EL[j]), 0, 1));
    const j0 = min(floor(et), EL.length - 2), fe = smoothstep(0.25, 0.75, et.sub(j0));
    const q = back(P.sub(centre)).div(max(rho.mul(2), 1e-4));
    const frameOf = (vi: N, vj: N) => {
      const a = vi.mul((2 * Math.PI) / AZ);
      let ev: N = float(EL[0]);
      for (let j = 1; j < EL.length; j++) ev = select(vj.greaterThanEqual(j - 0.5), float(EL[j]), ev);
      const el = ev.mul(Math.PI / 180);
      return { right: vec3(cos(a), 0, sin(a).negate()), up: vec3(sin(el).negate().mul(sin(a)), cos(el), sin(el).negate().mul(cos(a))) };
    };
    const uvOf = (di: number, dj: number) => {
      const vi = i0.add(di).sub(floor(i0.add(di).div(AZ)).mul(AZ)), vj = j0.add(dj);
      const { right, up } = frameOf(vi, vj);
      return vec2(dot(q, right), dot(q, up)).add(0.5);
    };
    const uvA = varying(vec4(uvOf(0, 0), uvOf(1, 0)));
    const uvB = varying(vec4(uvOf(0, 1), uvOf(1, 1)));
    const vA = varying(vec4(iB.w, iB.z, i0, j0));
    const vB = varying(vec2(fa, fe));
    const kind = floor(vA.x.add(0.5)), fI = floor(vA.z.add(0.5)), fJ = floor(vA.w.add(0.5));
    const col = kind.sub(floor(kind.div(VC)).mul(VC)), row = floor(kind.div(VC));
    let cover: N = null;
    for (const [di, dj, uvv] of [[0, 0, uvA.xy], [1, 0, uvA.zw], [0, 1, uvB.xy], [1, 1, uvB.zw]] as [number, number, N][]) {
      const vi = fI.add(di).sub(floor(fI.add(di).div(AZ)).mul(AZ)), vj = fJ.add(dj);
      const inside = step(0, uvv.x).mul(step(uvv.x, 1)).mul(step(0, uvv.y)).mul(step(uvv.y, 1));
      const uv = clamp(uvv, 0.5 / T, 1 - 0.5 / T) as N;
      const at = vec2(vi.mul(VC).add(col).add(uv.x).mul(T / atlas.width), vj.mul(atlas.rows).add(row).add(uv.y).mul(T / atlas.height));
      const w = mix(float(1).sub(vB.x), vB.x, di).mul(mix(float(1).sub(vB.y), vB.y, dj)).mul(inside);
      const c = texture(atlas.texture, at).a.mul(w);
      cover = cover ? cover.add(c) : c;
    }
    const albedo = vec3(...CARD_ALBEDO);
    card.colorNode = albedo;
    card.normalNode = normalize(transformNormalToView(vec3(0, 1, 0)).add(vec3(0, 0, 0.7)));
    (card as N).emissiveNode = albedo.mul(skyOn(float(1)));
    card.opacityNode = clamp(cover.mul(uCardGain), 0, 1).mul(vA.y);
  }

  return { tube, rib, card, bake, uBakePx, uCardGain };
}
