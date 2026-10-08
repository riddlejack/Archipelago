// The dawn mist. On the lake it lies in low banks that drift (his tripod photograph shows one along the far
// shore that morning); it is drawn as thin level sheets stacked through the first fourteen metres over the
// water, so that from above it is patches on the lake and from the water's edge it is a band along the far shore.
// It is also the arrival's cover: as the camera comes down to the tripod the banks thicken and a veil fills the
// window, so the last thing the island shows is mist, and the stack photograph is under it. The model is never
// held beside his photograph at the same view (ISLANDS.md, section 9).
import * as THREE from 'three/webgpu';
import { cameraPosition, float, mix, positionWorld, screenUV, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import type { Cut } from './cut';
import type { Env } from './light';

export interface Mist {
  object: THREE.Object3D;
  /** 0: the morning's own banks; 1: the window is mist */
  setArrive(p: number): void;
  /** keep the veil in front of the camera */
  follow(camera: THREE.PerspectiveCamera): void;
}

const SHEETS = 9, FIRST_M = 0.8, STEP_M = 1.6;

export function createMist(cut: Cut, env: Env, order: number): Mist {
  const uArrive = uniform(0);
  const group = new THREE.Group();
  group.name = 'mist';

  // pale, a little of the sky's blue in it, warmed where the sun has reached the water
  // (mist is thin: it greys what is behind it; white and thick it reads as cotton wool)
  const tone = (xz: any) => mix(vec3(0.7, 0.74, 0.78), env.uSky, 0.35).mul(mix(float(0.86), float(1.02), env.sunlit(xz)));

  const p = positionWorld;
  const drift = vec2(env.uTime.mul(0.9), env.uTime.mul(0.35)); // metres: a slow air off the land
  // soft-edged banks a few hundred metres long, broken finer inside; no hard rim anywhere
  const wide = env.n(p.xz.add(drift).mul(0.006)).r.mul(0.5)
    .add(env.n(p.xz.sub(drift.mul(1.7)).mul(0.017)).g.mul(0.3))
    .add(env.n(p.xz.add(drift.mul(2.6)).mul(0.047)).b.mul(0.2));
  const depth = texture(cut.cover, env.slabUv(p.xz)).a; // 0 on land, to 1 at 125 m
  // it lies where the cold air comes down off the land: along the shores, thin over the open lake
  const shore = float(1).sub(smoothstep(0.03, 0.4, depth));
  const want = wide.mul(0.8).add(shore.mul(0.3)).add(uArrive.mul(0.6));
  const bank = smoothstep(0.46, 0.92, want);
  // only over the water, fading out at the shore, so no sheet is seen cutting the land
  const over = smoothstep(0.004, 0.03, depth);
  const low = p.y.div(-6.5).exp();
  const near = smoothstep(3.0, 45.0, cameraPosition.sub(p).length()); // a sheet is never seen as a plane close by
  const uvS = env.slabUv(p.xz);
  const edge = smoothstep(0.0, 0.06, uvS.x).mul(smoothstep(1.0, 0.94, uvS.x)).mul(smoothstep(0.0, 0.06, uvS.y)).mul(smoothstep(1.0, 0.94, uvS.y));
  const sheet = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  sheet.colorNode = tone(p.xz);
  sheet.opacityNode = bank.mul(over).mul(low).mul(near).mul(edge).mul(float(0.05).add(uArrive.mul(0.33)));
  const geo = new THREE.PlaneGeometry(cut.W, cut.D).rotateX(-Math.PI / 2);
  for (let i = 0; i < SHEETS; i++) {
    const m = new THREE.Mesh(geo, sheet);
    m.position.y = FIRST_M + i * STEP_M;
    m.renderOrder = order + i;
    m.frustumCulled = false;
    group.add(m);
  }

  // the veil: it gathers in patches, low in the window first, and closes
  const veilMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const wisp = env.n(screenUV.mul(vec2(2.6, 1.7)).add(vec2(env.uTime.mul(0.012), 0))).r.mul(0.6)
    .add(env.n(screenUV.mul(vec2(7.0, 4.5)).sub(vec2(env.uTime.mul(0.02), 0))).g.mul(0.4));
  // (screenUV.y runs down the window: the foot of the window fills first)
  const from = wisp.mul(0.5).add(screenUV.y.oneMinus().mul(0.22));
  veilMat.colorNode = tone(cameraPosition.xz).mul(1.14).mul(mix(float(0.97), float(1.03), wisp));
  veilMat.opacityNode = smoothstep(from, from.add(0.42), uArrive.mul(1.5));
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veilMat);
  veil.renderOrder = order + 50;
  veil.frustumCulled = false;
  veil.visible = false;
  group.add(veil);

  const gaze = new THREE.Vector3();
  return {
    object: group,
    setArrive(v) {
      uArrive.value = Math.min(1, Math.max(0, v));
      veil.visible = uArrive.value > 0.001;
    },
    follow(camera) {
      if (!veil.visible) return;
      const d = camera.near * 4;
      const hgt = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.3;
      camera.getWorldDirection(gaze);
      veil.position.copy(camera.position).addScaledVector(gaze, d);
      veil.quaternion.copy(camera.quaternion);
      veil.scale.set((hgt * camera.aspect) / 2, hgt / 2, 1);
    },
  };
}
