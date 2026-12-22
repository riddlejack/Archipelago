// The musher and Jack on the sled: real garments (pipeline/abisko_figures.py writes figures.bin: each figure posed
// onto the sled, its textures baked to the vertices, and how much of the sky each vertex sees past the figure's own
// body), lit the way people are lit standing on a frozen lake under the aurora.
//
// Why they went dark (measured, October 8): the aurora's key stands nearly overhead (its direction is 0.93 to 0.99
// up), so it lights the tops of the hood and the shoulders and almost nothing of a smock's front, a sleeve's
// side or the underside of an arm; the only other light was a fifth of the sky's colour, with nothing from below.
// A khaki smock (albedo 0.08 to 0.2) then fell to a scene radiance of 0.002 to 0.008 on every side face, inside the
// tone curve's toe (ACES filmic sends 0.002 to black and 0.01 to sRGB 8), so the musher read as one dark olive
// mass. Out on the snow the light comes from all round: the dome of the sky (the curtains' soft light and the
// starlit zenith) on everything turned up, and the snow, which sends back most of what it gets, on everything
// turned down and sideways. So here the key stays the engine's (with its shadow, as the dogs take it), and the
// rest is added by where each normal points:
// - the dome: a share of the open snow's own radiance this frame (the lamp's `snowNow`), by how much of the sky a
//   normal faces, times how much of it the vertex sees past the body (the baked `ao`);
// - the ground: open snow's radiance where the team stands on snow, bare black ice's far less, by how much of the
//   ground a normal faces (the underside of a sleeve, the inside of the hood, the face under the brim);
// - a rim of the sky along the silhouette, more through the ruff's pale tips;
// - the headlamp: its beam on whatever it reaches (Jack's back, the hood's brim, the ruff) and the light of its
//   pool on the snow ahead, back onto every front turned toward it.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  abs, attribute, clamp, dot, float, interleavedGradientNoise, max, mix, mx_noise_float, normalView, normalWorld, positionGeometry,
  positionViewDirection, positionWorld, pow, screenCoordinate, smoothstep, uniform, vec3,
} from 'three/tsl';
import type { Env } from './env';
import type { Lamp } from './dogs-lamp';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** the figures' own kinds, as COLOR_0's alpha (kind / 8) carries them from pipeline/abisko_figures.py */
export const FIG = { cloth: 0, skin: 1, eye: 2, leather: 3, fur: 6 } as const;

/** the musher and Jack (pipeline/abisko_figures.py) */
export const FIGURES_URL = '/_islands/abisko/figures.bin';
/** the share of the engine's key the people take: the key is set so that open snow under it alone looks as his
 *  photograph's (aurora.ts), and the standard model gives a horizontal cloth about three times that (KEY_GAIN);
 *  taken whole, it lit the hood's top brighter than the snow beside it and left every side face at a tenth of it */
const KEY = 0.25;
/** the dome's radiance, as a share of open snow's: the curtains' soft light and the starlit sky. Taken as the snow
 *  implies (1 / 0.85, less the key's share) a canvas smock's side sat at scene 0.01 to 0.02, inside the tone
 *  curve's toe, where the scene's darks crush far harder than in his long exposure (-016 shows a navy coat at a
 *  tenth of the snow's light and every fold of it). So the people take more than the snow implies, about 1.5 times:
 *  measured on a grey 0.18 at the 4 m side (20 March, 22:40), a face turned up gets 2.2 times what open snow gets,
 *  a side 1.2 to 1.4 (it was 2.9 and 0.3 to 0.9 under the whole key and the draft's dome of 0.6) */
const DOME = 1.6;
/** how slowly the dome falls off from a face turned up to one turned sideways and down: (1 + n.y) / 2 to this */
const DOME_POW = 0.5;
/** his photograph's snow over the island's open snow (ground-light.ts OPEN), each to its own luminance, linear:
 *  (107, 145, 144) in -016 beside (59, 102, 104) */
const TINT: [number, number, number] = [1.42, 0.89, 0.85];
/** how far the people's light from all round goes toward it */
const TINT_MIX = 0.6;
/** bare black ice under the team sends back this share of what open snow does (its mirror shows the sky; what it
 *  scatters is little) */
const ICE = 0.12;
/** and what a face turned sideways sees in it: the sky low over the far shore, mirrored at a grazing angle, where
 *  the ice sends back far more (Fresnel) */
const ICE_SIDE = 0.3;
/** the sky along the silhouette: cloth, and fur, whose tips the light comes through */
const RIM = 0.45;
const RIM_FUR = 1.1;
/** what open snow's albedo is, for the pool's light: the lamp's beam on the snow ahead sends back this over pi */
const SNOW_BRDF = 0.85 / Math.PI;
/** the solid angle the lamp's pool fills, seen from the sled (sr): a bright patch two to eight metres ahead */
const POOL_SR = 0.45;
/** the beam's colour at full strength (dogs-lamp.ts WARM) and how much of it reaches the pool's middle */
const WARM: [number, number, number] = [0.69, 0.61, 0.53];
const POOL_REACH = 0.32;

/** ?figures=light shows the light alone (a mid-grey albedo); ?figures=albedo the albedo alone (no light);
 *  ?figures=ao the baked ao alone */
const DEBUG = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('figures') : null;

export interface Figures {
  /** the people's mesh, once loaded (a child of the sled) */
  readonly mesh: THREE.Mesh | null;
  readonly triangles: number;
  /** resolves once they are up, or could not be (the drawn figures then stay) */
  readonly loaded: Promise<void>;
  /** each frame: the snow's share under the sled (0 bare ice .. 1 open snow), and the lamp: where it is, the point
   *  on the ground it is aimed at, and how far it is on */
  update(cover: number, lampAt: THREE.Vector3, lampAim: THREE.Vector3, on: number): void;
  /** Jack's seat, 0 he is in it .. 1 the basket is empty: he is off at his tripod (touches/photographer.ts), the
   *  sled pulled up and his boots gone up the shore (Jack, October 8: "the dog sled pulls up near that location. I get
   *  up, quickly walk to that spot or get off the sled, and then snap the photo"). Between, he goes as the
   *  photographer comes in, by the same screen door; at 1 nothing of him is drawn or casts a shadow. */
  seat(gone: number): void;
}

/** The light from all round as the people take it (open snow's radiance this frame, coloured as the snow in his
 *  photograph -016 is): def.ts hands it to the photographer touch on `world.userData.aroundLight` as well. */
export function aroundLight(lamp: Lamp): N {
  return (lamp.snowNow as N).mul(vec3(...(TINT.map((t) => 1 + (t - 1) * TINT_MIX) as [number, number, number])));
}

/**
 * The figures from `file` (figures.bin's bytes, fetched early: dogs.ts prefetchTeam), onto `sled` (a child of it, so
 * they ride it). `give` is the musher's knees (dogs.ts: his hips sink as his knees go forward over the runners);
 * `mask` keeps them on the stage; `order` draws them after the pool. `onLoad` is called with the triangle count once
 * they are up; until then (or if they cannot load) nothing of them is drawn.
 */
export function createFigures(env: Env, lamp: Lamp, sled: THREE.Object3D, file: Promise<ArrayBuffer>,
  o: { give: N; mask: N; order: number; onLoad?: (triangles: number) => void }): Figures {
  const uCover = uniform(1);
  const uPoolDir = uniform(new THREE.Vector3(1, -0.3, 0));
  const uPool = uniform(new THREE.Color(0, 0, 0));
  const uGone = uniform(0);
  let mesh: THREE.Mesh | null = null;
  let triangles = 0;

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0, transparent: true, depthWrite: true, side: THREE.DoubleSide });
  // (two-sided for the hood's lining and the cloth panels whose winding faces in, in one pass: a transparent
  // two-sided material is otherwise drawn twice, back faces then front, 150k triangles more each frame)
  mat.forceSinglePass = true;
  {
    const aGive = attribute('aGive', 'vec2') as N;
    const p = positionGeometry as N;
    // (Jack's vertices, aWho 1, fold to a point under the basket's floor once his seat is empty: no draw, no shadow)
    const who = attribute('aWho', 'float') as N;
    const fold = who.mul(smoothstep(0.98, 1.0, uGone as N)).toVar();
    const placed = vec3(p.x.add(aGive.y.mul(o.give).mul(1.4)), p.y.sub(aGive.x.mul(o.give)), p.z);
    mat.positionNode = mix(placed, vec3(0.3, 0.3, 0), fold);
    const tint = (attribute('aTint', 'vec3') as N).toVarying();
    const ao0 = (attribute('aShade', 'float') as N).toVarying();
    const ao = ao0.toVar();
    const pl = (positionGeometry as N).toVarying();
    const kind = (attribute('aKind', 'float') as N).toVarying().toVar();
    const is = (k: number) => float(1).sub(clamp(abs(kind.sub(k)).mul(2), 0, 1));
    // the canvas's weave and the fur's hair lying along it, faint
    const weave = mx_noise_float(pl.mul(vec3(60, 60, 60)));
    const hair = mx_noise_float(pl.mul(vec3(90, 900, 260)));
    const tone = float(1).add(weave.mul(0.08).mul(is(FIG.cloth))).add(hair.mul(0.3).mul(is(FIG.fur)));
    const albedo = (DEBUG === 'light' ? vec3(0.18) : tint.mul(tone)).toVar();
    mat.colorNode = DEBUG === 'albedo' || DEBUG === 'ao' ? vec3(0) : albedo.mul(KEY);
    mat.roughnessNode = float(0.9).sub(is(FIG.skin).mul(0.35)).sub(is(FIG.eye).mul(0.75)).sub(is(FIG.leather).mul(0.25)).add(is(FIG.fur).mul(0.05));

    const n = normalWorld.toVar();
    const up = n.y;
    // the light from all round, coloured as the snow in his photograph -016 is (its red half its green, linear):
    // the island's open snow is a deeper teal, and through the tone curve's toe a brown smock under it went olive
    const snow = aroundLight(lamp);
    // the dome and the ground, each by the share of it a normal faces, past the figure's own body (the dome falls
    // off slower than the cosine: the curtains fill half the sky, and a side face sees the brightest of them low)
    const dome = snow.mul(DOME).mul(pow(up.mul(0.5).add(0.5), DOME_POW));
    // (the ice: little straight down, more at a grazing look across it)
    const ice = mix(float(ICE_SIDE), float(ICE), max(up.negate(), 0));
    const ground = snow.mul(mix(ice, float(1), uCover)).mul(float(0.5).sub(up.mul(0.5)));
    const around = dome.add(ground).mul(ao);
    // the sky along the silhouette (its own colour, the curtains' green over the snow's), through the fur's tips
    const edge = pow(float(1).sub(clamp(abs(dot(normalView, positionViewDirection)), 0, 1)), 3).toVar();
    const sheen = mix(vec3(0.5), albedo, 0.5);
    const rim = snow.mul(edge).mul(up.mul(0.4).add(0.6)).mul(mix(float(RIM), float(RIM_FUR), is(FIG.fur))).mul(sheen).mul(ao.mul(0.5).add(0.5));
    // the headlamp: its beam on whatever it reaches (as the dogs take it, dogs.ts figureLight), and its pool on the
    // snow ahead lighting every front turned toward it
    const glow = lamp.glow(positionWorld).toVar();
    const facing = clamp(dot(n, lamp.toward(positionWorld)).add(0.35).div(1.35), 0, 1).toVar();
    const beam = albedo.mul(0.7).add(0.012).mul(glow).mul(facing);
    const beamRim = sheen.mul(glow).mul(edge).mul(smoothstep(0.12, 0.5, facing)).mul(0.6);
    const pool = albedo.mul(uPool as N).mul(max(dot(n, uPoolDir as N), 0)).mul(ao.mul(0.6).add(0.4));
    const light = albedo.mul(around).add(rim).add(beam).add(beamRim).add(pool);
    mat.emissiveNode = DEBUG === 'albedo' ? albedo : DEBUG === 'ao' ? vec3(ao0.mul(0.1)) : light;
    // his seat emptying: his fragments go by the screen door as the photographer's come in by theirs
    const whoV = who.toVarying();
    mat.maskNode = (o.mask as N).and(whoV.lessThan(0.5).or(interleavedGradientNoise(screenCoordinate.xy).greaterThanEqual(uGone as N)));
  }

  const loaded = file.then((buf) => new GLTFLoader().parseAsync(buf, '/_islands/abisko/')).then((gltf) => {
    const parts: { geo: THREE.BufferGeometry; giving: boolean; jack: boolean }[] = [];
    gltf.scene.traverse((c) => {
      const m = c as THREE.Mesh;
      const named = (re: RegExp) => re.test(m.name) || re.test(m.parent?.name ?? '');
      if (m.isMesh) parts.push({ geo: m.geometry as THREE.BufferGeometry, giving: named(/musher/), jack: named(/jack/) });
    });
    let nv = 0, ni = 0;
    for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
    // position, normal, albedo, give (2); and apart, the ao, the kind and who it is (1 Jack)
    const v = new Float32Array(nv * 11);
    const ak = new Float32Array(nv * 3);
    const index = new Uint32Array(ni);
    let base = 0, k = 0;
    for (const p of parts) {
      // (the normal comes as normalized shorts, KHR_mesh_quantization: getX gives it back as a float)
      const P = p.geo.attributes.position, Nn = p.geo.attributes.normal, C = p.geo.attributes.color;
      const A = p.geo.attributes._ao as THREE.BufferAttribute | undefined;
      for (let i = 0; i < P.count; i++) {
        const q = (base + i) * 11, y = P.getY(i);
        v[q] = P.getX(i); v[q + 1] = y; v[q + 2] = P.getZ(i);
        v[q + 3] = Nn.getX(i); v[q + 4] = Nn.getY(i); v[q + 5] = Nn.getZ(i);
        v[q + 6] = C.getX(i); v[q + 7] = C.getY(i); v[q + 8] = C.getZ(i);
        if (p.giving) {
          // as dogs-sled.ts gives the drawn musher: hips and above sink as the knees go forward
          const t = Math.min(1, Math.max(0, (y - 0.06) / 0.84));
          v[q + 9] = t * t * (3 - 2 * t);
          v[q + 10] = Math.exp(-(((y - 0.5) / 0.24) ** 2));
        }
        ak[(base + i) * 3] = A ? A.getX(i) : 1;
        ak[(base + i) * 3 + 1] = Math.round(C.getW(i) * 8);
        ak[(base + i) * 3 + 2] = p.jack ? 1 : 0;
      }
      if (p.geo.index) for (let i = 0; i < p.geo.index.count; i++) index[k++] = base + p.geo.index.getX(i);
      else for (let i = 0; i < P.count; i++) index[k++] = base + i;
      base += P.count;
    }
    const geo = new THREE.BufferGeometry();
    const vb = new THREE.InterleavedBuffer(v, 11);
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(vb, 3, 0));
    geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(vb, 3, 3));
    geo.setAttribute('aTint', new THREE.InterleavedBufferAttribute(vb, 3, 6));
    geo.setAttribute('aGive', new THREE.InterleavedBufferAttribute(vb, 2, 9));
    const akb = new THREE.InterleavedBuffer(ak, 3);
    geo.setAttribute('aShade', new THREE.InterleavedBufferAttribute(akb, 1, 0));
    geo.setAttribute('aKind', new THREE.InterleavedBufferAttribute(akb, 1, 1));
    geo.setAttribute('aWho', new THREE.InterleavedBufferAttribute(akb, 1, 2));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    const people = new THREE.Mesh(geo, mat);
    people.name = 'abisko-team-people';
    people.frustumCulled = false;
    people.castShadow = true;
    people.renderOrder = o.order;
    sled.add(people);
    mesh = people;
    triangles = ni / 3;
    for (const p of parts) p.geo.dispose();
    o.onLoad?.(triangles);
  }).catch(() => { /* the drawn figures stay */ });

  const dir = new THREE.Vector3();
  return {
    get mesh() { return mesh; },
    get triangles() { return triangles; },
    loaded,
    update(cover, lampAt, lampAim, on) {
      uCover.value = Math.min(1, Math.max(0, cover));
      // the pool: about two thirds of the way from under the lamp to where it is aimed, on the ground
      dir.copy(lampAim).sub(lampAt);
      dir.y *= 1.6;
      (uPoolDir.value as THREE.Vector3).copy(dir.normalize());
      const s = on * POOL_REACH * SNOW_BRDF * POOL_SR;
      (uPool.value as THREE.Color).setRGB(WARM[0] * s, WARM[1] * s, WARM[2] * s);
    },
    seat(gone) {
      const g = Math.min(1, Math.max(0, gone));
      if (uGone.value !== g) uGone.value = g;
    },
  };
}
