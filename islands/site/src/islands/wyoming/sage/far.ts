// The far level: every shrub smaller on screen than about 20 device pixels to the metre is drawn as one card that
// turns to the eye, painted from pictures of the same library plant grown at load.
//
// THE PICTURES (bakeFar). Once the library is grown, each of its shrubs (sagebrush and rabbitbrush; grass has no far
// level: the ground paints it) is drawn by the sage's own leaf and wood materials, at the level of detail the near
// level gives it at that size, from 32 directions about it: eight bearings at each of four heights of eye (5 to 55
// degrees: the orbit's). Each is an orthographic picture of the plant's bounding ball, FAR_T device pixels across,
// with four samples a pixel, in two sheets: what the leaf material would light (its colour, as a square root so the
// darks keep their steps in 8 bits) and what it would light it with (its normal in the plant's frame, folded to two
// numbers, and the sky it sees), each with the share of the pixel the plant covers. Nothing is lit in the pictures:
// a card is lit by the island's own sun and sky as the near plants are, so it is lit on its sun side whatever its yaw.
// (Matched at the first view's distance against the plants drawn as themselves with every blade the level of detail
// asks for: cover within 0.02, mean colour within 4 to 8 of 255 per channel. Taken at a finer level of detail than
// the near level's at that size they come out brighter: 1.6 times finer gave +18.)
//
// THE CARDS (FarChunks). Every shrub of the field once, as one instance in a static buffer a block of CHUNK cells at a
// time (a mesh to a block, culled by three as a whole), with its ground shade as a second instance. No script runs
// for a far plant after its block is built: whether a plant is the far level's or the near level's is decided in the
// vertex shader from the last selection's view (materials.ts selSize, farShare), and in the band between FAR_K0 and
// FAR_K1 of its pictures' own pixels to the metre both draw it, each keeping the pixels the other leaves
// (materials.ts dissolve), so nothing pops. A card reads
// the four pictures nearest its view direction (two bearings, two heights) and blends them, so it does not snap as
// the orbit turns; each picture is read where the point of the card would fall in it, so neighbouring pictures agree.
//
// Below the module's cut (minPx) a card shrinks away over a quarter of the cut and is gone.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Batch, NAMES, STRIDE } from './batch';
import { CELL, P_E, P_HUE, P_N, P_PLANT, P_SCALE, P_SLOPE_E, P_SLOPE_N, P_UP, P_VAL, P_YAW, PLACED, type Field } from './field';
import type { Library } from './library';
import { FEWEST, FULL, packLod, tierOf } from './lod';
import { FAR_T, farShare, footHash, dissolve, setDissolveWhite, grazeCut, leafMaterial, packYaw, selSize, woodMaterial, yawOf, type SageUniforms } from './materials';

/* eslint-disable @typescript-eslint/no-explicit-any */
const {
  abs, asin, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, clamp, cos, dot, float, floor, fract, max, min, mix, modelViewMatrix,
  modelWorldMatrixInverse, normalize, positionGeometry, select, sin, smoothstep, sqrt, step, texture, transformDirection, vec2, vec3, vec4,
} = TSL as any;

/** bearings, and heights of eye (degrees), of the pictures */
const AZ = 8;
const EL = [5, 18, 34, 55, 88];
/** device pixels across one picture of one plant */
const T = FAR_T;
/** plants across a view's block of pictures */
const VC = 8;
/** cells to a side of a block of far cards */
export { CHUNK } from './pack';
import { CHUNK } from './pack';
/** the pictures take the plant at this many times the level of detail the near level gives it at the picture's size at g = 1 */
// (the near level at the hand-over runs at a budget factor g of about 0.03 to 0.06 on eye-level views, so its plants
// are thinned to sprays; pictures taken at g = 1 came out far paler than what they replace, a wall of pale cobbles)
const BAKE_DETAIL = 0.25;
/** under FLAT1 device px a metre a card's light comes toward the stand's surface's, all of FLAT_N of the way by FLAT0 */
const FLAT0 = 5, FLAT1 = 22, FLAT_N = 0.75;

export interface FarAtlas {
  colour: THREE.Texture;
  normal: THREE.Texture;
  /** library plant -> its picture's place among the shrubs (-1: grass, no card) */
  tile: Int16Array;
  /** the plant's bounding ball about (0, cy, 0) in its own metres */
  rho: Float32Array;
  cy: Float32Array;
  rows: number;
  width: number;
  height: number;
  ms: number;
  /** the pictures (tiles) of the rabbitbrush, first and last; [-1, -1] none (RABBIT SPECKLE) */
  rabbit: [number, number];
  dispose(): void;
}

/**
 * RABBIT SPECKLE (site-n0fg, the proxy's walk of Jack's island, November 7: "the yellow flowering shrubs among the sage
 * are yellow rectangles with a dithered cross-hatch", from wyoming 120,0,220 h-100 p-20 f40). A far card is drawn where
 * its picture's cover passes a low cut (0.12) and, at one sample a pixel (SMAA, the default), solid there (renderer.ts
 * COVERAGE). A sagebrush's picture is dense leaf, so that is its outline; a rabbitbrush's is a loose spray of flower
 * heads on thin stems, cover 0.2 to 0.6 over most of its ball, so its card came out a solid flat yellow patch the size
 * of the ball, and in the band where it hands over to the plant itself (dissolve: interleaved gradient noise, fixed on
 * the screen) a netted crosshatch of that patch. Now a rabbitbrush's card keeps each texel of its picture by the
 * picture's own cover there, against a hash of the texel (anchored on the card, so it does not crawl as the eye moves):
 * the flower heads as specks of yellow at the picture's density, a loose dome, as the near level draws it. Sagebrush as
 * before. ?rabbitfar=old as before (setRabbitFar).
 */
let rabbitSpeckle = true;
/** the rabbitbrush's far cards as before (old) or speckled (default); set before the sage is made */
export function setRabbitFar(old: boolean): void {
  rabbitSpeckle = !old;
  setDissolveWhite(!old);
}

const rad = (d: number) => (d * Math.PI) / 180;

/** a unit vector folded to two numbers in -1..1 (octahedral) */
const octEncode = (n: any) => {
  const l = abs(n.x).add(abs(n.y)).add(abs(n.z));
  const p = n.xy.div(l);
  const w = vec2(float(1).sub(abs(p.y)), float(1).sub(abs(p.x))).mul(vec2(select(p.x.greaterThanEqual(0), float(1), float(-1)), select(p.y.greaterThanEqual(0), float(1), float(-1))));
  return select(n.z.greaterThanEqual(0), p, w);
};
const octDecode = (e: any) => {
  const z = float(1).sub(abs(e.x)).sub(abs(e.y));
  const t = max(z.negate(), 0);
  return normalize(vec3(e.x.add(select(e.x.greaterThanEqual(0), t.negate(), t)), e.y.add(select(e.y.greaterThanEqual(0), t.negate(), t)), z));
};

/** what a picture records instead of lighting: pass a the colour (square root) and cover, pass b the normal folded, the sky / 4, and cover */
function bakeOf(lit: THREE.MeshLambertNodeMaterial, pass: 'a' | 'b'): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const L = lit as any;
  m.positionNode = L.positionNode;
  m.opacityNode = L.opacityNode;
  m.alphaTest = lit.alphaTest;
  m.alphaToCoverage = true;
  // (the normal turned from the picture's camera to the plant's own frame: the bake's scene has no other transform)
  m.colorNode = pass === 'a' ? sqrt(max(vec3(L.colorNode), vec3(0))) : vec3(octEncode(normalize(cameraWorldMatrix.mul(vec4(vec3(L.normalNode), 0)).xyz)).mul(0.5).add(0.5), clamp(float(L.aoNode).div(4), 0, 1));
  m.toneMapped = false;
  m.fog = false;
  return m;
}

/**
 * Draw the pictures. Called once, with the renderer, after the library is grown. `bases`: the module's shared leaf
 * and wood geometries and their tier sizes.
 */
export function bakeFar(renderer: THREE.WebGPURenderer, lib: Library, U: SageUniforms, bases: { leaf: THREE.BufferGeometry; wood: THREE.BufferGeometry; leafSizes: number[]; woodSizes: number[] }): FarAtlas {
  const t0 = performance.now();
  const shrubs = lib.plants.map((p, i) => (p.params.species === 'grass' ? -1 : i)).filter((i) => i >= 0);
  const tile = new Int16Array(lib.plants.length).fill(-1);
  const rho = new Float32Array(lib.plants.length), cy = new Float32Array(lib.plants.length);
  shrubs.forEach((pi, k) => {
    const p = lib.plants[pi];
    tile[pi] = k;
    cy[pi] = p.top * 0.5;
    rho[pi] = Math.hypot(p.radius, p.top * 0.5) * 1.03;
  });
  const VR = Math.ceil(shrubs.length / VC);
  const bw = VC * T, bh = VR * T, width = AZ * bw, height = EL.length * bh;
  const atlasOpts = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace };
  const atlas = [new THREE.RenderTarget(width, height, atlasOpts), new THREE.RenderTarget(width, height, atlasOpts)];
  for (const a of atlas) { a.texture.wrapS = a.texture.wrapT = THREE.ClampToEdgeWrapping; a.texture.anisotropy = 4; }
  const small = new THREE.RenderTarget(bw, bh, { samples: 4, depthBuffer: true, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace });
  small.texture.minFilter = small.texture.magFilter = THREE.NearestFilter;
  small.texture.generateMipmaps = false;
  // only the colour is resolved: on WebGL2 the depth's resolve (its multisampled buffer 32-bit float, renderer.ts
  // floatMultisampledDepth; the texture three makes for it 24-bit) was refused with the colour in the same blit, so the
  // pictures stayed empty there and no far sage showed (phones report R7). The depth is used while drawing only.
  small.resolveDepthBuffer = false;

  // the plants of one view: every shrub at its picture's place in the view's plane, scaled to a unit ball
  const leafLit = leafMaterial(lib, U), woodLit = woodMaterial(lib, U);
  const mats = { a: [bakeOf(leafLit, 'a'), bakeOf(woodLit, 'a')], b: [bakeOf(leafLit, 'b'), bakeOf(woodLit, 'b')] };
  const leaves = bases.leafSizes.map((n) => new Batch(bases.leaf, n * 3, mats.a[0], NAMES, 64));
  const wood = bases.woodSizes.map((n) => new Batch(bases.wood, n * 6, mats.a[1], NAMES, 64));
  const scene = new THREE.Scene();
  for (const b of [...leaves, ...wood]) scene.add(b.mesh);
  const cam = new THREE.OrthographicCamera(-VC, VC, VR, -VR, 0.1, 100);
  // the copy of a view's block into its place in a sheet: a quad over the block's viewport, the picture read texel for texel
  const copyScene = new THREE.Scene();
  const copyMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
  copyMat.blending = THREE.NoBlending;
  copyMat.toneMapped = false; copyMat.fog = false;
  const src = texture(small.texture, TSL.uv());
  copyMat.colorNode = src.rgb;
  copyMat.opacityNode = src.a;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat);
  quad.frustumCulled = false;
  copyScene.add(quad);
  const copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const was = { target: renderer.getRenderTarget(), autoClear: renderer.autoClear, clear: new THREE.Color(), alpha: renderer.getClearAlpha(), sway: U.sway.value, far: U.farOn.value };
  renderer.getClearColor(was.clear);
  U.sway.value = 0; U.farOn.value = 0;
  renderer.setClearColor(0x000000, 0);
  // the sheets start clear
  for (const a of atlas) { renderer.setRenderTarget(a); renderer.clear(); }
  const right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let j = 0; j < EL.length; j++) for (let i = 0; i < AZ; i++) {
    const az = (i * 2 * Math.PI) / AZ, el = rad(EL[j]);
    dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    right.set(Math.cos(az), 0, -Math.sin(az));
    up.crossVectors(dir, right);
    cam.position.copy(dir).multiplyScalar(50);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    for (const b of [...leaves, ...wood]) b.count = 0;
    shrubs.forEach((pi, k) => {
      const p = lib.plants[pi];
      const col = k % VC, row = Math.floor(k / VC);
      const sc = 1 / rho[pi];
      const ox = (col + 0.5 - VC / 2) * 2, oy = (row + 0.5 - VR / 2) * 2;
      const fx = right.x * ox + up.x * oy, fy = right.y * ox + up.y * oy - cy[pi] * sc, fz = right.z * ox + up.z * oy;
      // pixels to a metre of the plant, as the picture has it
      const s = T / (2 * rho[pi]);
      const keep = Math.max(FEWEST, Math.min(p.bladeCount, p.bladeCount * ((s * BAKE_DETAIL) / FULL) ** 2));
      const tier = tierOf(bases.leafSizes, keep), b = leaves[tier], w = b.next(), d = b.data;
      d[w] = fx; d[w + 1] = fy; d[w + 2] = fz; d[w + 3] = 0;
      d[w + 4] = p.row; d[w + 5] = keep; d[w + 6] = packLod(p.bladeCount, keep, s); d[w + 7] = sc;
      d[w + 8] = 0; d[w + 9] = 0; d[w + 10] = 0.85; d[w + 11] = p.params.height * sc;
      if (p.woodCount) {
        const thin = 0.42 / (s * BAKE_DETAIL);
        let lo = 0, hi = p.woodCount;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (p.woodRadii[mid] >= thin) lo = mid + 1; else hi = mid; }
        if (lo >= 4) {
          const wt = tierOf(bases.woodSizes, lo), wb = wood[wt], ww = wb.next(), e = wb.data;
          e[ww] = fx; e[ww + 1] = fy; e[ww + 2] = fz; e[ww + 3] = 0;
          e[ww + 4] = p.woodRow; e[ww + 5] = lo; e[ww + 6] = 1; e[ww + 7] = sc;
          e[ww + 8] = 0; e[ww + 9] = 0; e[ww + 10] = 0; e[ww + 11] = p.params.height * sc;
        }
      }
    });
    for (const b of [...leaves, ...wood]) b.done();
    (['a', 'b'] as const).forEach((pass, k) => {
      leaves.forEach((b) => (b.mesh.material = mats[pass][0]));
      wood.forEach((b) => (b.mesh.material = mats[pass][1]));
      renderer.autoClear = true;
      renderer.setRenderTarget(small);
      renderer.render(scene, cam);
      renderer.autoClear = false;
      atlas[k].viewport.set(i * bw, j * bh, bw, bh);
      renderer.setRenderTarget(atlas[k]);
      renderer.render(copyScene, copyCam);
      atlas[k].viewport.set(0, 0, width, height);
    });
  }
  renderer.setRenderTarget(was.target);
  renderer.autoClear = was.autoClear;
  renderer.setClearColor(was.clear, was.alpha);
  U.sway.value = was.sway; U.farOn.value = was.far;
  for (const b of [...leaves, ...wood]) { scene.remove(b.mesh); b.dispose(); }
  for (const m of [...mats.a, ...mats.b, leafLit, woodLit, copyMat]) m.dispose();
  quad.geometry.dispose();
  small.dispose();
  const rk = shrubs.filter((pi) => lib.plants[pi].params.species === 'rabbitbrush').map((pi) => tile[pi]);
  const rabbit: [number, number] = rk.length ? [Math.min(...rk), Math.max(...rk)] : [-1, -1];
  return {
    colour: atlas[0].texture, normal: atlas[1].texture, tile, rho, cy, rows: VR, width, height, ms: performance.now() - t0, rabbit,
    dispose() { for (const a of atlas) a.dispose(); },
  };
}

const yawed = (v: any, c: any, s: any) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

/** the camera frame of picture (bearing vi, height vj) in the plant's frame: right, up, and towards the camera */
const frameOf = (vi: any, vj: any) => {
  const a = vi.mul((2 * Math.PI) / AZ);
  let ev: any = float(EL[0]);
  for (let j = 1; j < EL.length; j++) ev = select(vj.greaterThanEqual(j - 0.5), float(EL[j]), ev);
  const e = ev.mul(Math.PI / 180);
  return {
    right: vec3(cos(a), 0, sin(a).negate()),
    up: vec3(sin(e).negate().mul(sin(a)), cos(e), sin(e).negate().mul(cos(a))),
    fwd: vec3(sin(a).mul(cos(e)), sin(e), cos(a).mul(cos(e))),
  };
};

/**
 * The card's material. Geometry `position`: the corner (-1..1, -1..1, 0). Instance attributes: iPos (foot in the
 * sage's frame, yaw), iFar (picture, bounding ball's radius, its middle's height and the crown's reach, in the sage's metres), iTint (hue, value, 0, 0).
 */
export function farMaterial(atlas: FarAtlas, U: SageUniforms): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const iPos = attribute('iPos', 'vec4'), iFar = attribute('iFar', 'vec4'), iTint = attribute('iTint', 'vec4');
  const foot = iPos.xyz;
  const sz = selSize(U, foot);
  const share = farShare(U, sz, iPos.w);
  // under the cut it shrinks away over a quarter of the cut, then is gone; where the far level has no share it is not drawn at all
  const cutHere = grazeCut(U, foot);
  const k = clamp(sz.div(cutHere).sub(1).div(0.25), 0, 1);
  const shrink = float(0.25).add(k.mul(k).mul(float(3).sub(k.mul(2))).mul(0.75)).mul(step(cutHere, sz)).mul(step(0.002, share));
  const half = iFar.y.mul(shrink);
  const centre = foot.add(vec3(0, iFar.z.mul(shrink), 0));
  // the card faces the eye: the camera's own right and up, in the sage's frame. It is cut to the plant as the eye
  // sees it (its crown's reach across; from under its near rim to over its top up the window), not the whole ball:
  // half the pixels of the ball's square from the orbit's low views
  const camRight = normalize(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(1, 0, 0, 0))).xyz);
  const camUp = normalize(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0, 1, 0, 0))).xyz);
  const cosE = clamp(camUp.y, 0, 1), sinE = sqrt(max(float(1).sub(cosE.mul(cosE)), 0));
  const reach = iFar.w.mul(1.04).mul(shrink), top = iFar.z.mul(2.04).mul(shrink);
  const lo = reach.mul(sinE).negate(), hi = top.mul(cosE).add(reach.mul(sinE));
  // the view's direction (from the card's middle), and the plant's own frame (turned back by its yaw)
  const yaw = yawOf(iPos.w), cyw = cos(yaw), syw = sin(yaw);
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const axis = modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0, 0, 1, 0))).xyz;
  const ortho = cameraProjectionMatrix.element(3).element(3);
  const toEye = normalize(mix(eye.sub(centre), axis, ortho));
  const corner = positionGeometry.xy;
  // (the card stands a ball's radius towards the eye, in front of the plant's middle: seen from above it would
  // otherwise lie in the ground at the plant's foot, and from the side its lower edge would go into the ground)
  const P = foot.add(camRight.mul(corner.x.mul(reach))).add(camUp.mul(mix(lo, hi, corner.y.mul(0.5).add(0.5)))).add(toEye.mul(half));
  m.positionNode = P;
  const d = yawed(toEye, cyw, syw.negate());
  const az = atan(d.x, d.z).div(2 * Math.PI).add(1);
  const ai = fract(az).mul(AZ);
  const i0 = floor(ai), fa = ai.sub(i0);
  const el = asin(clamp(d.y, -1, 1)).mul(180 / Math.PI);
  // the heights of eye, piecewise: el -> 0..4
  const e = clamp(el, EL[0], EL[EL.length - 1]);
  let et: any = float(0);
  for (let j = 0; j + 1 < EL.length; j++) et = et.add(clamp(e.sub(EL[j]).div(EL[j + 1] - EL[j]), 0, 1));
  const j0 = min(floor(et), EL.length - 2), fe = et.sub(j0);
  // the point of the card in the plant's frame, from the ball's middle, in units of the ball's diameter
  const q = yawed(P.sub(centre), cyw, syw.negate()).div(max(half.mul(2), 1e-4));
  // (varyings packed four to a vector: a pipeline has sixteen)
  const uvOf = (di: number, dj: number) => {
    const vi = i0.add(di).sub(floor(i0.add(di).div(AZ)).mul(AZ)), vj = j0.add(dj);
    const { right, up } = frameOf(vi, vj);
    return vec2(dot(q, right), dot(q, up)).add(0.5);
  };
  const uvA = vec4(uvOf(0, 0), uvOf(1, 0)).toVarying('vFarUvA'), uvB = vec4(uvOf(0, 1), uvOf(1, 1)).toVarying('vFarUvB');
  const vA = vec4(iFar.x, share, footHash(foot), i0).toVarying('vFarA');
  const vB = vec4(j0, fa, fe, iTint.x).toVarying('vFarB');
  // a card a few pixels across is not lit as a ball: its bright top and dark foot made the far rows a wall of
  // cobbles; from FLAT1 down to FLAT0 device px a metre its light comes to that of the stand's own surface
  const flatV = float(1).sub(smoothstep(FLAT0, FLAT1, sz));
  const vC = vec4(iTint.y, cyw, syw, flatV).toVarying('vFarC');
  const tileV = vA.x, shareV = vA.y, ownV = vA.z, fI = floor(vA.w.add(0.5)), fJ = floor(vB.x.add(0.5)), fA = vB.y, fE = vB.z;

  const col = tileV.sub(floor(tileV.add(0.5).div(VC)).mul(VC)), row = floor(tileV.add(0.5).div(VC));
  let sumA: any = null, sumN: any = null, sumAo: any = null;
  for (const [di, dj, uvv] of [[0, 0, uvA.xy], [1, 0, uvA.zw], [0, 1, uvB.xy], [1, 1, uvB.zw]] as [number, number, any][]) {
    const vi = fI.add(di).sub(floor(fI.add(di).div(AZ)).mul(AZ)), vj = fJ.add(dj);
    const inside = step(0, uvv.x).mul(step(uvv.x, 1)).mul(step(0, uvv.y)).mul(step(uvv.y, 1));
    const uv = clamp(uvv, 0.5 / T, 1 - 0.5 / T);
    const at = vec2(vi.mul(VC).add(col).add(uv.x).mul(T / atlas.width), vj.mul(atlas.rows).add(row).add(uv.y).mul(T / atlas.height));
    const A = texture(atlas.colour, at), B = texture(atlas.normal, at);
    const w = mix(float(1).sub(fA), fA, di).mul(mix(float(1).sub(fE), fE, dj)).mul(inside);
    // the picture's normal, in the plant's frame
    const np = octDecode(B.rg.div(max(B.a, 1e-3)).mul(2).sub(1));
    const wa = w.mul(A.a);
    const ao = B.b.div(max(B.a, 1e-3)).mul(wa);
    sumA = sumA ? sumA.add(A.mul(w)) : A.mul(w);
    sumN = sumN ? sumN.add(np.mul(wa)) : np.mul(wa);
    sumAo = sumAo ? sumAo.add(ao) : ao;
  }
  const tint = vec2(vB.w, vC.x), yawV = vC.yz;
  const cover = sumA.a;
  const root = sumA.rgb.div(max(cover, 1e-3));
  let colour: any = root.mul(root);
  // the plant's own tone, as the leaf material gives it (materials.ts): greyer or greener, lighter or darker
  const hue = tint.x, grey = clamp(hue.negate(), 0, 1), green = clamp(hue, 0, 1);
  colour = mix(colour, vec3(dot(colour, vec3(0.3, 0.6, 0.1))), grey.mul(0.45)).mul(vec3(1, green.mul(0.02).add(1), float(1).sub(green.mul(0.19)).add(grey.mul(0.07)))).mul(tint.y.mul(0.16).add(1));
  m.colorNode = colour;
  const nPlant = normalize(sumN.add(vec3(0, 1e-4, 0)));
  const nSage = yawed(nPlant, yawV.x, yawV.y);
  const nView = normalize(transformDirection(nSage, modelViewMatrix));
  const flatN = normalize(transformDirection(vec3(0, 1, 0), modelViewMatrix).add(vec3(0, 0, 0.45)));
  m.normalNode = normalize(mix(nView, flatN, vC.w.mul(FLAT_N)));
  m.aoNode = sumAo.div(max(cover, 1e-3)).mul(4);
  let opacity: any = clamp(cover.sub(0.12).div(0.76), 0, 1);
  if (rabbitSpeckle && atlas.rabbit[0] >= 0) {
    // RABBIT SPECKLE: a rabbitbrush's card keeps each texel of its nearest picture by that picture's cover there
    const isRabbit = step(atlas.rabbit[0] - 0.5, tileV).mul(step(tileV, atlas.rabbit[1] + 0.5));
    const tx = floor(uvA.xy.mul(T)).add(vec2(tileV.mul(37.0), ownV.mul(911.0)));
    const p3 = fract(vec3(tx.x, tx.y, tx.x).mul(vec3(0.1031, 0.103, 0.0973)));
    const p3b = p3.add(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)));
    const h = fract(p3b.x.add(p3b.y).mul(p3b.z));
    opacity = mix(opacity, step(h, cover.mul(1.15)), isRabbit);
  }
  m.opacityNode = opacity.mul(dissolve(shareV, ownV, true));
  m.alphaTest = 0.01;
  m.alphaToCoverage = true;
  return m;
}

/** A block of far cards: the cards, and their shade on the ground. */
interface Chunk { cards: THREE.Mesh; shade: THREE.Mesh | null; count: number }

/**
 * The far cards of a field, built a block at a time as the view asks for them, within a few milliseconds a call.
 */
export class FarChunks {
  private readonly chunks = new Map<string, Chunk | null>();
  private readonly cardBase: THREE.BufferGeometry;
  readonly group = new THREE.Group();
  instances = 0;
  constructor(private readonly field: Field, private readonly lib: Library, private readonly atlas: FarAtlas, private readonly cardMat: THREE.Material, private readonly shadeMat: THREE.Material | null, private readonly shadeBase: THREE.BufferGeometry, private readonly sunReach: () => number) {
    this.group.name = 'sage far';
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 1, 3, 2]), 1));
    this.cardBase = g;
  }
  has(ci: number, cj: number): boolean { return this.chunks.has(ci + ':' + cj); }
  /** build the block whose cells are ci*CHUNK.. (east) and cj*CHUNK.. (north) */
  build(ci: number, cj: number): void {
    const key = ci + ':' + cj;
    const lib = this.lib, A = this.atlas;
    const cards: number[] = [], shade: number[] = [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const reach = this.sunReach();
    for (let b = 0; b < CHUNK; b++) for (let a = 0; a < CHUNK; a++) {
      const cell = this.field.cell(ci * CHUNK + a, cj * CHUNK + b);
      const P = cell.plants;
      for (let i = 0; i < cell.count; i++) {
        const q = i * PLACED, pi = P[q + P_PLANT], t = A.tile[pi];
        if (t < 0) continue;
        const p = lib.plants[pi], sc = P[q + P_SCALE];
        const x = P[q + P_E], y = P[q + P_UP], z = -P[q + P_N];
        const yw = packYaw(P[q + P_YAW], A.rho[pi] * sc);
        cards.push(x, y, z, yw, t, A.rho[pi] * sc, A.cy[pi] * sc, p.radius * sc, P[q + P_HUE], P[q + P_VAL], 0, 0);
        const tall = p.params.height * sc, footHalf = p.footHalf * sc;
        shade.push(x, y, z, yw, p.tile, footHalf, tall, footHalf * 1.42 + tall * reach + 0.1, P[q + P_SLOPE_E], -P[q + P_SLOPE_N], 0, 0);
        const r = A.rho[pi] * sc;
        x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 2 * r);
      }
    }
    const n = cards.length / STRIDE;
    if (n === 0) { this.chunks.set(key, null); return; }
    this.chunks.set(key, this.blockOf(n, [x0, x1, y0, y1, z0, z1], Float32Array.from(cards), Float32Array.from(shade)));
    this.instances += n;
  }
  /** a block built elsewhere (prepare.ts: FarChunks.build's numbers, made in a worker); box: x0, x1, y0, y1, z0, z1 */
  adopt(ci: number, cj: number, count: number, box: [number, number, number, number, number, number], cards: Float32Array, shade: Float32Array): void {
    const key = ci + ':' + cj;
    if (this.chunks.has(key)) return;
    if (count === 0) { this.chunks.set(key, null); return; }
    this.chunks.set(key, this.blockOf(count, box, cards, shade));
    this.instances += count;
  }
  private blockOf(n: number, [x0, x1, y0, y1, z0, z1]: [number, number, number, number, number, number], cards: Float32Array, shade: Float32Array): Chunk {
    const sphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 4);
    const make = (base: THREE.BufferGeometry, data: Float32Array, names: string[], mat: THREE.Material): THREE.Mesh => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', base.getAttribute('position'));
      g.setIndex(base.index);
      const buf = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
      names.forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buf, 4, k * 4)));
      g.instanceCount = n;
      g.boundingSphere = sphere.clone();
      g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = true;
      return mesh;
    };
    const c: Chunk = { cards: make(this.cardBase, cards, ['iPos', 'iFar', 'iTint'], this.cardMat), shade: this.shadeMat ? make(this.shadeBase, shade, ['iPos', 'iFoot', 'iSlope'], this.shadeMat) : null, count: n };
    c.cards.name = 'sage far cards';
    if (c.shade) { c.shade.renderOrder = -10; c.shade.name = 'sage far shade'; }
    this.group.add(c.cards);
    if (c.shade) this.group.add(c.shade);
    return c;
  }
  /** blocks touching [x0, x1] east by [n0, n1] north that are not built yet */
  missing(e0: number, e1: number, n0: number, n1: number): [number, number][] {
    const out: [number, number][] = [];
    const span = CELL * CHUNK;
    for (let cj = Math.floor(n0 / span); cj <= Math.floor(n1 / span); cj++) for (let ci = Math.floor(e0 / span); ci <= Math.floor(e1 / span); ci++) if (!this.has(ci, cj)) out.push([ci, cj]);
    return out;
  }
  triangles(camera: THREE.Camera): number {
    // (an estimate for the stats: every block in the view's frustum draws all its cards, two triangles each, and as many shade squares)
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let t = 0;
    for (const c of this.chunks.values()) {
      if (!c) continue;
      const s = c.cards.geometry.boundingSphere!.clone().applyMatrix4(c.cards.matrixWorld);
      if (fr.intersectsSphere(s)) t += c.count * (c.shade ? 4 : 2);
    }
    return t;
  }
  dispose(): void {
    for (const c of this.chunks.values()) {
      if (!c) continue;
      for (const m of [c.cards, c.shade]) if (m) { this.group.remove(m); m.geometry.dispose(); }
    }
    this.chunks.clear();
    this.cardBase.dispose();
  }
}
