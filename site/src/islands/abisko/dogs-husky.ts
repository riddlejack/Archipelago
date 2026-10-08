// The team's eight huskies: one skinned mesh (pipeline/abisko_dogs.py, from "Grey Wolf Rebuilt" by kenchoo, CC BY
// 4.0, leaned to an Alaskan husky) drawn once per dog with a skeleton of its own, and one material that gives
// each dog its own coat from the shared texture and masks.
//
// The coats are his team's of 24 March 2025: black-grey agouti with tan legs (most of them), a pure white dog
// with blue eyes, black and white with a white mask and blue eyes, black with a white chest and tan points,
// and a wolf-grey and tan (the howler). The harnesses are black X-backs with neon yellow-green reflective trim
// (one purple), drawn as a second pass of the trunk lifted off the fur, cut to the straps per pixel.
//
// They are lit as the figures are (dogs.ts figureLight: the sky round, a rim, the headlamp). Fur takes the sky
// at its edges whatever its colour, which is what parts a black dog from black ice; the darkest coat is lifted
// off black, and the reflective trim throws the headlamp back.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  abs, attribute, clamp, dot, float, fwidth, max, min, mix, normalGeometry, normalLocal, normalMap, normalView, positionGeometry,
  positionLocal, positionViewDirection, positionWorld, pow, smoothstep, texture, uniform, uv, vec2, vec3,
} from 'three/tsl';
import type { Env } from './env';
import type { Lamp } from './dogs-lamp';
import { makeSkel, Poser, type Pose } from './dogs-pose';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type RGB = [number, number, number];

const URL_ = '/_islands/abisko/husky.bin';

/** A coat, linear albedo: the back (the dark of the agouti), its lighter flanks, the white, the tan points;
 *  how high the white reaches (lower is more white), the face mask's share, the points' share, the eyes. */
export interface Coat { back: RGB; side: RGB; under: RGB; points: RGB; reach: number; mask: number; tan: number; eye: RGB; harness: RGB; trim: RGB }
const NEON: RGB = [0.42, 0.85, 0.03];
const PURPLE: RGB = [0.22, 0.05, 0.42];
const BLUE_EYE: RGB = [0.22, 0.42, 0.75];
const AMBER: RGB = [0.32, 0.17, 0.05];
const WEB: RGB = [0.018, 0.018, 0.02];
export const COATS: Coat[] = [
  // black-grey agouti with tan legs (the most common in his frames)
  { back: [0.035, 0.032, 0.03], side: [0.2, 0.19, 0.17], under: [0.7, 0.67, 0.6], points: [0.42, 0.26, 0.13], reach: 0.62, mask: 0.55, tan: 0.85, eye: AMBER, harness: WEB, trim: NEON },
  // black and white, a white mask, blue eyes
  { back: [0.022, 0.022, 0.024], side: [0.05, 0.05, 0.055], under: [0.78, 0.77, 0.74], points: [0.7, 0.7, 0.68], reach: 0.5, mask: 1, tan: 0, eye: BLUE_EYE, harness: WEB, trim: NEON },
  // pure white, blue eyes
  { back: [0.68, 0.66, 0.6], side: [0.78, 0.77, 0.72], under: [0.82, 0.81, 0.77], points: [0.74, 0.7, 0.62], reach: -1, mask: 1, tan: 0.15, eye: BLUE_EYE, harness: WEB, trim: NEON },
  // black-grey agouti with tan legs
  { back: [0.03, 0.028, 0.027], side: [0.15, 0.14, 0.125], under: [0.66, 0.62, 0.54], points: [0.38, 0.23, 0.11], reach: 0.66, mask: 0.45, tan: 0.9, eye: AMBER, harness: WEB, trim: PURPLE },
  // black with a white chest and tan points
  { back: [0.02, 0.019, 0.02], side: [0.03, 0.029, 0.03], under: [0.74, 0.72, 0.68], points: [0.36, 0.2, 0.08], reach: 0.8, mask: 0.12, tan: 1, eye: AMBER, harness: WEB, trim: NEON },
  // wolf-grey and tan: the howler
  { back: [0.09, 0.07, 0.05], side: [0.3, 0.24, 0.16], under: [0.62, 0.55, 0.42], points: [0.45, 0.3, 0.16], reach: 0.7, mask: 0.6, tan: 0.9, eye: AMBER, harness: WEB, trim: NEON },
  // black and white, blue eyes
  { back: [0.025, 0.025, 0.027], side: [0.07, 0.068, 0.07], under: [0.76, 0.75, 0.72], points: [0.66, 0.64, 0.6], reach: 0.55, mask: 0.9, tan: 0.1, eye: BLUE_EYE, harness: WEB, trim: NEON },
  // black-grey agouti with tan legs
  { back: [0.04, 0.037, 0.034], side: [0.22, 0.2, 0.18], under: [0.72, 0.69, 0.62], points: [0.44, 0.28, 0.14], reach: 0.6, mask: 0.6, tan: 0.8, eye: AMBER, harness: WEB, trim: NEON },
];

export interface HuskyDog {
  /** placed on the ice: position on the ground under its station, turned to its heading */
  root: THREE.Group;
  /** write a solved pose into this dog's bones */
  set(pose: Pose): void;
  /** the chest's breath, metres along the normal (a few millimetres) */
  breath: number;
}

export interface Huskies {
  object: THREE.Group;
  poser: Poser | null;
  dogs: HuskyDog[];
  ready: boolean;
  onReady(fn: () => void): void;
  triangles: number;
}

export function createHuskies(env: Env, lamp: Lamp, count: number, figureLight: (env: Env, lamp: Lamp, albedo: N, shade?: N) => N, stage: N): Huskies {
  const object = new THREE.Group();
  object.name = 'abisko-huskies';
  const self: Huskies = { object, poser: null, dogs: [], ready: false, onReady(fn) { if (self.ready) fn(); else waiting.push(fn); }, triangles: 0 };
  const waiting: (() => void)[] = [];

  new GLTFLoader().load(URL_, (gltf) => {
    let src: THREE.SkinnedMesh | null = null;
    gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) src = o as THREE.SkinnedMesh; });
    if (!src) return;
    const mesh = src as THREE.SkinnedMesh;
    const geo = mesh.geometry as THREE.BufferGeometry;
    const gm = mesh.material as THREE.MeshStandardMaterial;
    const coatTex = gm.map!, normalTex = gm.normalMap!, maskTex = gm.aoMap!;
    for (const t of [coatTex, normalTex, maskTex]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.needsUpdate = true; }
    const trunk = (gltf.asset?.extras as { trunkTriangles?: number } | undefined)?.trunkTriangles ?? 0;

    // the skeleton: names, parents and rest places in the dog's frame (the bind frames are pure translations)
    const bones = mesh.skeleton.bones;
    const names = bones.map((b) => b.name);
    const parent = bones.map((b) => bones.indexOf(b.parent as THREE.Bone));
    const rest = mesh.skeleton.boneInverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m).negate());
    const poser = new Poser(makeSkel(names, parent, rest));
    self.poser = poser;

    // ---- the coat ----
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0 });
    const cBack = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cBack);
    const cSide = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cSide);
    const cUnder = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cUnder);
    const cPoints = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cPoints);
    const cEye = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cEye);
    const uBreath = uniform(0).onObjectUpdate((f: N) => f.object.userData.breath as number);
    const vcol = attribute('color', 'vec4') as N;
    // the chest breathes along its normal
    mat.positionNode = (positionLocal as N).add((normalLocal as N).mul((vcol.x as N).mul(uBreath)));
    const uvn = uv() as N;
    const t = texture(coatTex, uvn).toVar() as N;
    const m = texture(maskTex, uvn).toVar() as N;
    const fine = t.x, broad = t.y, skin = t.z, part = t.w;
    // the white: the underside's field, and on the face the mask's; its edge broken by the fur's own strands
    const field = max(m.x, m.z.mul(cBack.w as N)).add(fine.sub(0.5).mul(0.22));
    const reach = cUnder.w as N;
    const white = smoothstep(reach.sub(0.06), reach.add(0.06), field);
    const agouti = mix((cBack as N).xyz, (cSide as N).xyz, broad.mul(broad));
    let fur: N = mix(agouti, (cPoints as N).xyz, m.y.mul(cPoints.w as N));
    fur = mix(fur, (cUnder as N).xyz, white);
    // the strands: guard hairs light and dark against their neighbours
    fur = fur.mul(fine.mul(0.75).add(0.62));
    // the bare skin: nose, pads, lips, eye rims; and the mouth's folds when the jaw drops
    fur = mix(fur, vec3(0.022, 0.019, 0.02), max(skin, vcol.y.mul(0.85)));
    // the mouth and tongue, the iris
    const pink = vec3(0.42, 0.1, 0.12);
    let albedo: N = mix(fur, pink, smoothstep(0.3, 0.4, part).mul(smoothstep(0.7, 0.6, part)));
    albedo = mix(albedo, (cEye as N).xyz.mul(fine.add(0.5)), smoothstep(0.75, 0.9, part));
    // never quite black: a black coat keeps its form against black ice
    albedo = max(albedo, vec3(0.016)).toVar();
    mat.colorNode = albedo;
    mat.normalNode = normalMap(texture(normalTex, uvn), vec2(1.6, 1.6));
    // under its own body a dog sees less sky: the belly, the insides of the legs, under the jaw (the mask's white
    // field is that same underside, so it serves)
    const own = mix(float(1), float(0.55), m.x.mul(0.6));
    // fur scatters the light that grazes it: more rim on fur than on cloth
    const sheen = pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 3).mul(0.35);
    mat.emissiveNode = figureLight(env, lamp, albedo, own).add((env.uSkyLight as N).mul(sheen).mul(mix(vec3(0.6), albedo, 0.3)));
    mat.maskNode = stage;

    // ---- the harness: the trunk again, lifted 5 mm off the fur, kept only on the straps ----
    const hmat = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 });
    const cStrap = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cStrap);
    const cTrim = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cTrim);
    hmat.positionNode = (positionLocal as N).add((normalLocal as N).mul(float(0.005).add((vcol.x as N).mul(uBreath))));
    const p = (positionGeometry as N).toVarying().toVar();
    const nb = (normalGeometry as N).toVarying().toVar();
    const strap = straps(p, nb).toVar();
    // the webbing black; the reflective tape along both edges
    const across = strap.y;
    const tape = smoothstep(0.66, 0.72, across).mul(smoothstep(0.94, 0.88, across));
    const halbedo = max(mix((cStrap as N).xyz.mul(float(1).sub(across.mul(across).mul(0.4))), (cTrim as N).xyz, tape), vec3(0.03)).toVar();
    hmat.colorNode = halbedo;
    // the tape sends the headlamp straight back to the man wearing it, and a little to the eye
    hmat.emissiveNode = figureLight(env, lamp, halbedo).add((cTrim as N).xyz.mul(lamp.glow(positionWorld)).mul(tape).mul(0.6));
    hmat.maskNode = (stage as N).and(strap.x.greaterThan(0.5));

    // the harness draws only the trunk's triangles: the index range the pipeline put first
    const hgeo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(geo.attributes)) hgeo.setAttribute(k, a);
    hgeo.setIndex(geo.index);
    hgeo.setDrawRange(0, trunk * 3);
    for (let i = 0; i < count; i++) {
      const c = COATS[i % COATS.length];
      const root = new THREE.Group();
      const body = new THREE.SkinnedMesh(geo, mat);
      // its own bones: clone the hierarchy
      const boneCopies = cloneBones(bones);
      const sk = new THREE.Skeleton(boneCopies, mesh.skeleton.boneInverses);
      root.add(boneCopies[0]);
      body.bind(sk, new THREE.Matrix4());
      body.frustumCulled = false;
      body.castShadow = true;
      const harness = new THREE.SkinnedMesh(hgeo, hmat);
      harness.bind(sk, new THREE.Matrix4());
      harness.frustumCulled = false;
      root.add(body, harness);
      const ud = { cBack: new THREE.Vector4(...c.back, c.mask), cSide: new THREE.Vector4(...c.side, 0), cUnder: new THREE.Vector4(...c.under, c.reach),
        cPoints: new THREE.Vector4(...c.points, c.tan), cEye: new THREE.Vector4(...c.eye, 0), cStrap: new THREE.Vector4(...c.harness, 0), cTrim: new THREE.Vector4(...c.trim, 0), breath: 0 };
      body.userData = ud;
      harness.userData = ud;
      object.add(root);
      const dog: HuskyDog = {
        root,
        breath: 0,
        set(pose) {
          poser.solve(pose);
          for (let b = 0; b < boneCopies.length; b++) {
            boneCopies[b].quaternion.copy(poser.local[b]);
            boneCopies[b].position.copy(poser.offset[b]);
          }
          ud.breath = dog.breath;
        },
      };
      self.dogs.push(dog);
    }
    self.triangles = (geo.index!.count / 3 + trunk) * count;
    self.ready = true;
    for (const fn of waiting.splice(0)) fn();
  }, undefined, (e) => { console.warn('abisko: the huskies did not load', e); });
  return self;
}

function cloneBones(bones: THREE.Bone[]): THREE.Bone[] {
  const out = bones.map((b) => { const c = new THREE.Bone(); c.name = b.name; c.position.copy(b.position); c.quaternion.copy(b.quaternion); return c; });
  bones.forEach((b, i) => {
    const pi = bones.indexOf(b.parent as THREE.Bone);
    if (pi >= 0) out[pi].add(out[i]);
  });
  return out;
}

/**
 * The X-back harness on the dog's bind pose (metres, the dog's frame): a loop round the base of the neck, a
 * strap down the breastbone and under the chest, two straps along the back that cross over the croup to the
 * tug loop at the tail, and one along each flank from behind the elbow to the hip. x: 1 on a strap; y: 0 at a
 * strap's middle .. 1 at its edge (for the tape). Box-filtered over the pixel so a strap never shimmers.
 */
function straps(p: N, n: N): N {
  const W = 0.017;
  const terms: N[] = [];
  // d: metres from a strap's middle line; on: 0..1 where that strap is
  const take = (d: N, on: N) => { terms.push(abs(d).div(W).add(float(1).sub(on).mul(1e3))); };
  // the neck loop: a plane across the base of the neck
  const nd = p.x.sub(0.3).mul(0.8).add(p.y.sub(0.5).mul(0.6));
  take(nd, smoothstep(0.24, 0.27, p.x));
  // the breastbone strap, from the loop down between the fore legs and back under the chest
  take(p.z, smoothstep(0.1, 0.13, p.x).mul(smoothstep(0.36, 0.33, p.x.add(p.y.mul(0.0)))).mul(smoothstep(0.47, 0.44, p.y)).mul(smoothstep(-0.1, 0.1, n.y.negate().add(n.x))));
  // the back straps: either side of the spine, crossing over the croup to the root of the tail
  const cx = smoothstep(-0.06, -0.22, p.x);
  const zl = float(0.036).mul(float(1).sub(cx.mul(2)));
  const onTop = smoothstep(0.3, 0.55, n.y).mul(smoothstep(-0.25, -0.22, p.x)).mul(smoothstep(0.24, 0.2, p.x));
  take(p.z.sub(zl), onTop);
  take(p.z.add(zl), onTop);
  // the flank straps: along each side, from behind the elbow back to the hip, rising to meet the back straps
  const yl = mix(float(0.43), float(0.5), smoothstep(-0.05, -0.2, p.x));
  const onSide = smoothstep(0.35, 0.6, abs(n.z)).mul(smoothstep(-0.21, -0.18, p.x)).mul(smoothstep(0.16, 0.12, p.x));
  take(p.y.sub(yl), onSide);
  const best = terms.reduce((a, b) => min(a, b)).toVar();
  const f = fwidth(best).max(1e-4);
  const inside = smoothstep(float(1).add(f), float(1).sub(f), best);
  return vec2(inside, best);
}
