// The team's eight huskies: one skinned mesh (pipeline/abisko_dogs.py, from "Grey Wolf Rebuilt" by kenchoo, CC BY
// 4.0, leaned to an Alaskan husky) drawn once per dog with a skeleton of its own, and one material that gives
// each dog its own coat from the shared texture and masks.
//
// The coats are his team's of 24 March 2025: black-grey agouti with tan legs (most of them), a pure white dog
// with blue eyes, black and white with a white mask and blue eyes, black with a white chest and tan points,
// and a wolf-grey and tan (the howler). The harnesses are black X-backs of webbing with a reflective trim (neon
// yellow-green on most, purple on one, blue on the white dog), each a skinned mesh of its own from the pipeline:
// a padded neck loop, the breastbone strap, the side straps, the two top straps crossing over the back to the tug
// loop over the root of the tail; and a collar behind the skull for the neck line's snap.
//
// The team is drawn after the headlamp's pool on the ground (dogs-lamp.ts), which lies a few centimetres over the
// snow and multiplies whatever is under it on the screen: drawn before it, a paw on the snow or a tail tip lying
// in it took the pool's light a second time and glowed orange. ORDER puts every part of the team after it.
//
// They are lit as the figures are (dogs.ts figureLight: the sky round, a rim, the headlamp). Fur takes the sky
// at its edges whatever its colour, which is what parts a black dog from black ice; the darkest coat is lifted
// off black, and the reflective trim throws the headlamp back.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  attribute, clamp, dot, float, fwidth, max, mix, normalLocal, normalMap, normalView, select,
  positionLocal, positionViewDirection, positionWorld, pow, sin, smoothstep, texture, uniform, uv, vec2, vec3,
} from 'three/tsl';
import type { Env } from './env';
import type { Lamp } from './dogs-lamp';
import { makeSkel, Poser, type Pose } from './dogs-pose';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type RGB = [number, number, number];

export const HUSKY_URL = '/_islands/abisko/husky.bin';

/**
 * The team's glTF files (the huskies here, the figures in dogs.ts), fetched once as soon as they are asked for: def.ts
 * asks at the start of ground() (dogs.ts prefetchTeam), so the 7.7 MB arrive while the ground is laid out, and the
 * loaders parse the bytes they find waiting. A file is handed out once (a later mount fetches it again, from the
 * cache).
 */
const files = new Map<string, Promise<ArrayBuffer>>();
export function teamFile(url: string, keep = false): Promise<ArrayBuffer> {
  let p = files.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r.arrayBuffer();
    });
    // (a prefetch nobody takes up fails quietly; the loader that takes it reports)
    p.catch(() => {});
  }
  if (keep) files.set(url, p);
  else files.delete(url);
  return p;
}

/** A coat, linear albedo: the back (the dark of the agouti), its lighter flanks, the white, the tan points;
 *  how high the white reaches (lower is more white), the face mask's share, the points' share, the eyes. */
export interface Coat { back: RGB; side: RGB; under: RGB; points: RGB; reach: number; mask: number; tan: number; eye: RGB; harness: RGB; trim: RGB; collar: RGB }
const NEON: RGB = [0.42, 0.85, 0.03];
const PURPLE: RGB = [0.3, 0.06, 0.5];
const PIPING: RGB = [0.08, 0.22, 0.75];
const BLUE_EYE: RGB = [0.22, 0.42, 0.75];
const AMBER: RGB = [0.32, 0.17, 0.05];
/** black nylon webbing sends back a few per cent: it keeps its weave in the sky light rather than crush to black */
const WEB: RGB = [0.032, 0.032, 0.036];
const NAVY: RGB = [0.022, 0.028, 0.065];
const RED: RGB = [0.42, 0.03, 0.02];
const ORANGE: RGB = [0.6, 0.12, 0.02];
/** Set side by side with his frames of 24 March 2025 (abisko-20250324-002, -003, -004, -005, -009, -011, -015):
 *  greys, not browns; white on the faces, chests and legs of most of them. */
export const COATS: Coat[] = [
  // black-grey agouti: a dark saddle, silver-grey sides, tan only at the cheeks, brows and legs, a pale chin
  { back: [0.03, 0.03, 0.032], side: [0.13, 0.13, 0.135], under: [0.72, 0.71, 0.67], points: [0.36, 0.25, 0.15], reach: 0.5, mask: 0.72, tan: 0.55, eye: AMBER, harness: WEB, trim: NEON, collar: RED },
  // black and white with a white mask and blue eyes (abisko-20250324-009)
  { back: [0.02, 0.02, 0.022], side: [0.045, 0.045, 0.05], under: [0.8, 0.8, 0.78], points: [0.78, 0.78, 0.76], reach: 0.36, mask: 1, tan: 0, eye: BLUE_EYE, harness: WEB, trim: NEON, collar: RED },
  // pure white with blue eyes (abisko-20250324-002, -015): a navy harness with blue piping
  { back: [0.72, 0.71, 0.68], side: [0.8, 0.79, 0.76], under: [0.84, 0.83, 0.8], points: [0.8, 0.77, 0.72], reach: -1, mask: 1, tan: 0.1, eye: BLUE_EYE, harness: NAVY, trim: PIPING, collar: RED },
  // grey and white (abisko-20250324-003): grey back, white face, chest and legs
  { back: [0.07, 0.07, 0.074], side: [0.2, 0.2, 0.205], under: [0.8, 0.8, 0.77], points: [0.78, 0.77, 0.74], reach: 0.4, mask: 0.95, tan: 0.05, eye: BLUE_EYE, harness: WEB, trim: PURPLE, collar: RED },
  // black with a white chest and tan points (abisko-20250324-005)
  { back: [0.018, 0.018, 0.02], side: [0.026, 0.026, 0.028], under: [0.74, 0.73, 0.7], points: [0.38, 0.22, 0.09], reach: 0.62, mask: 0.4, tan: 1, eye: BLUE_EYE, harness: WEB, trim: NEON, collar: ORANGE },
  // wolf-grey and tan: the howler (abisko-20250324-011)
  { back: [0.06, 0.056, 0.05], side: [0.24, 0.21, 0.165], under: [0.62, 0.58, 0.5], points: [0.42, 0.31, 0.19], reach: 0.6, mask: 0.62, tan: 0.8, eye: AMBER, harness: WEB, trim: NEON, collar: RED },
  // black and white, blue eyes (abisko-20250324-004, the one on its back)
  { back: [0.022, 0.022, 0.024], side: [0.06, 0.06, 0.064], under: [0.8, 0.79, 0.77], points: [0.76, 0.75, 0.73], reach: 0.42, mask: 1, tan: 0, eye: BLUE_EYE, harness: WEB, trim: NEON, collar: RED },
  // black-grey agouti
  { back: [0.035, 0.034, 0.035], side: [0.15, 0.148, 0.15], under: [0.74, 0.72, 0.68], points: [0.38, 0.27, 0.16], reach: 0.52, mask: 0.7, tan: 0.5, eye: AMBER, harness: WEB, trim: NEON, collar: RED },
];

/** where the team draws: after the lamp's pool on the ground (160, 161), before the snow in the air (200) */
export const ORDER = 170;

/** where a line clips on, in the bind pose (dog frame), and the bone it rides */
export interface Clip { at: THREE.Vector3; bone: number }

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
  /** resolves when the huskies are in (or could not be loaded): what the island holds its reveal for */
  loaded: Promise<void>;
  onReady(fn: () => void): void;
  triangles: number;
  /** the tug line's snap on the harness's tug loop; the neck line's on the collar */
  tug: Clip | null;
  neck: Clip | null;
  /** the detail drawn: the full body or the far one (pipeline decimate: a sixth of the triangles), and the
   *  harnesses (left out where a strap is under a pixel) */
  detail(full: boolean, harness: boolean): void;
}

export function createHuskies(env: Env, lamp: Lamp, count: number, figureLight: (env: Env, lamp: Lamp, albedo: N, shade?: N) => N, stage: N): Huskies {
  const object = new THREE.Group();
  object.name = 'abisko-huskies';
  const harnesses: THREE.Object3D[] = [], fulls: THREE.Object3D[] = [], fars: THREE.Object3D[] = [];
  const self: Huskies = {
    object, poser: null, dogs: [], ready: false, loaded: Promise.resolve(), onReady(fn) { if (self.ready) fn(); else waiting.push(fn); }, triangles: 0, tug: null, neck: null,
    detail(full, harness) {
      for (const h of harnesses) h.visible = harness;
      if (!fars.length) return;
      for (const b of fulls) b.visible = full;
      for (const b of fars) b.visible = !full;
    },
  };
  const waiting: (() => void)[] = [];

  self.loaded = teamFile(HUSKY_URL).then((buf) => new GLTFLoader().parseAsync(buf, '/_islands/abisko/')).then((gltf) => {
    const found: Record<string, THREE.SkinnedMesh> = {};
    gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) found[o.name] = o as THREE.SkinnedMesh; });
    const mesh = found.husky;
    if (!mesh) return;
    const hsrc = found.harness ?? null;
    const fsrc = found['husky-far'] ?? null;
    const geo = mesh.geometry as THREE.BufferGeometry;
    const gm = mesh.material as THREE.MeshStandardMaterial;
    const coatTex = gm.map!, normalTex = gm.normalMap!, maskTex = gm.aoMap!;
    for (const t of [coatTex, normalTex, maskTex]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.needsUpdate = true; }
    const extras = (gltf.asset?.extras ?? {}) as { tugLoop?: number[]; tugBone?: string; collarRing?: number[]; collarBone?: string };

    // the skeleton: names, parents and rest places in the dog's frame (the bind frames are pure translations)
    const bones = mesh.skeleton.bones;
    const names = bones.map((b) => b.name);
    const parent = bones.map((b) => bones.indexOf(b.parent as THREE.Bone));
    const rest = mesh.skeleton.boneInverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m).negate());
    const poser = new Poser(makeSkel(names, parent, rest));
    self.poser = poser;
    if (extras.tugLoop) self.tug = { at: new THREE.Vector3(...extras.tugLoop), bone: poser.index(extras.tugBone ?? 'Back') };
    if (extras.collarRing) self.neck = { at: new THREE.Vector3(...extras.collarRing), bone: poser.index(extras.collarBone ?? 'Neck3') };

    // ---- the coat ----
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0, transparent: true, depthWrite: true });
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
    albedo = max(albedo, vec3(0.03)).toVar();
    mat.colorNode = albedo;
    // the fur strands' normal map; where the wolf's texture collapses (inside the ears its uv barely moves across a
    // triangle) the frame it builds from the uv's slopes is not a number and the pixel went pure black: there the
    // surface's own normal stands
    const strands = (normalMap(texture(normalTex, uvn), vec2(1.6, 1.6)) as N).toVar();
    mat.normalNode = select(dot(strands, strands).greaterThan(0.25).and(dot(strands, strands).lessThan(4)), strands, normalView);
    // under its own body a dog sees less sky: the belly, the insides of the legs, under the jaw (the mask's white
    // field is that same underside, so it serves)
    const own = mix(float(1), float(0.55), m.x.mul(0.6));
    // fur scatters the light that grazes it: more rim on fur than on cloth
    const sheen = pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 3).mul(0.35);
    mat.emissiveNode = figureLight(env, lamp, albedo, own).add((env.uSkyLight as N).mul(sheen).mul(mix(vec3(0.6), albedo, 0.3)));
    mat.maskNode = stage;

    // ---- the harness and collar: webbing with a thickness, skinned as the coat under it ----
    const hmat = new THREE.MeshStandardNodeMaterial({ roughness: 0.74, metalness: 0, transparent: true, depthWrite: true });
    const cStrap = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cStrap);
    const cTrim = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cTrim);
    const cCollar = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => f.object.userData.cCollar);
    const hcol = attribute('color', 'vec4') as N;
    // over the ribs it rides the chest's breath
    hmat.positionNode = (positionLocal as N).add((normalLocal as N).mul((hcol.y as N).mul(uBreath)));
    const kind = (hcol.x as N).toVar();
    const isCollar = smoothstep(0.5, 0.6, kind).mul(smoothstep(0.85, 0.75, kind));
    const isPad = smoothstep(0.2, 0.3, kind).mul(smoothstep(0.45, 0.35, kind));
    const huv = uv() as N;
    const u = huv.x.toVar(), along = huv.y.toVar();
    // the outer face is u 0..1; the edges and the inner face lie outside it
    const fu = fwidth(u).max(1e-4).toVar();
    const fv = fwidth(along).max(1e-5).toVar();
    const band = (a: number, b: number) => smoothstep(float(a).sub(fu), float(a).add(fu), u).mul(smoothstep(float(b).add(fu), float(b).sub(fu), u));
    // the reflective trim: a narrow band in from each edge of the webbing and the neck loop (not the collar)
    const trim = band(0.1, 0.22).add(band(0.78, 0.9)).mul(float(1).sub(isCollar)).toVar();
    // the webbing's weave: fine ribs across it, faded out before they could alias
    const ribs = sin(along.mul(2 * Math.PI / 0.0016)).mul(float(1).sub(smoothstep(0.0003, 0.0009, fv))).mul(0.12);
    // the neck loop's fleece-lined pad is a shade lighter and duller than the webbing
    const cloth = mix(mix((cStrap as N).xyz, (cStrap as N).xyz.mul(1.6).add(0.006), isPad), (cCollar as N).xyz, isCollar);
    const halbedo = max(mix(cloth.mul(float(1).add(ribs)), (cTrim as N).xyz, trim), vec3(0.024)).toVar();
    hmat.colorNode = halbedo;
    hmat.roughnessNode = float(0.78).sub(trim.mul(0.3));
    // the tape sends the headlamp back toward the lamp, and some of it to the eye
    hmat.emissiveNode = figureLight(env, lamp, halbedo).add((cTrim as N).xyz.mul(lamp.glow(positionWorld)).mul(trim).mul(0.45));
    hmat.maskNode = stage;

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
      body.renderOrder = ORDER;
      root.add(body);
      const ud = { cBack: new THREE.Vector4(...c.back, c.mask), cSide: new THREE.Vector4(...c.side, 0), cUnder: new THREE.Vector4(...c.under, c.reach),
        cPoints: new THREE.Vector4(...c.points, c.tan), cEye: new THREE.Vector4(...c.eye, 0), cStrap: new THREE.Vector4(...c.harness, 0), cTrim: new THREE.Vector4(...c.trim, 0),
        cCollar: new THREE.Vector4(...c.collar, 0), breath: 0 };
      body.userData = ud;
      fulls.push(body);
      if (fsrc) {
        const far = new THREE.SkinnedMesh(fsrc.geometry, mat);
        far.bind(sk, new THREE.Matrix4());
        far.frustumCulled = false;
        far.castShadow = true;
        far.renderOrder = ORDER;
        far.userData = ud;
        far.visible = false;
        root.add(far);
        fars.push(far);
      }
      if (hsrc) {
        const harness = new THREE.SkinnedMesh(hsrc.geometry, hmat);
        harness.bind(sk, new THREE.Matrix4());
        harness.frustumCulled = false;
        harness.castShadow = true;
        harness.renderOrder = ORDER;
        harness.userData = ud;
        root.add(harness);
        harnesses.push(harness);
      }
      object.add(root);
      const dog: HuskyDog = {
        root,
        // the material reads it each frame, so a resting dog breathes though its pose is not rewritten
        get breath() { return ud.breath; },
        set breath(v: number) { ud.breath = v; },
        set(pose) {
          poser.solve(pose);
          for (let b = 0; b < boneCopies.length; b++) {
            boneCopies[b].quaternion.copy(poser.local[b]);
            boneCopies[b].position.copy(poser.offset[b]);
          }
        },
      };
      self.dogs.push(dog);
    }
    self.triangles = (geo.index!.count / 3 + (hsrc ? hsrc.geometry.index!.count / 3 : 0)) * count;
    self.ready = true;
    for (const fn of waiting.splice(0)) fn();
  }).catch((e) => { console.warn('abisko: the huskies did not load', e); });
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
