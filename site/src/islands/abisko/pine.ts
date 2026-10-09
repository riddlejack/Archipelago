// The lone pine of the cover photograph, where it stands: a wind-bent Scots pine, two stems from one foot,
// a long dead limb reaching right, a flat layered crown set over to the right. Its limbs are traced from the
// photograph (tree-trace.ts) and its crown is cut to the photograph's outline, so from the `vantage` view the
// model lies under the picture. The headlamp that lit the trunk that night is an option.
import * as THREE from 'three/webgpu';
import { createBarkBake } from './bark-bake';
import type { Env } from './env';
import { shootGeometry, snowGeometry, tubeGeometry, tuftMesh } from './tree-geo';
import { growHero } from './tree-grow';
import { barkBakeLayers, createLooks } from './tree-look';
import { LAMP, LAMP_AIM } from './tree-trace';

export interface Pine {
  /** origin at the trunk's foot on the snow, y up, metres */
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  dispose(): void;
}

export interface PineOptions {
  /** the headlamp on the trunk, from where he stood (default on) */
  lamp?: boolean;
  /** the bark's field baked over the limbs (bark-bake.ts), or worked out live at every pixel (`?bark=live`, as before) */
  bark?: 'baked' | 'live';
}

/** `?bark=live` works the bark's field out at every pixel, as before the bake */
const barkFromQuery = (): 'baked' | 'live' => {
  try {
    if (new URLSearchParams(globalThis.location?.search ?? '').get('bark') === 'live') return 'live';
  } catch { /* no location: the default */ }
  return 'baked';
};

export function createPine(env: Env, o: PineOptions = {}): Pine {
  const object = new THREE.Group();
  object.name = 'abisko-pine';
  const grown = growHero(env.tier >= 3 ? 0.5 : 1);
  const by = (kinds: number[]) => grown.tubes.filter((t) => kinds.includes(t.kind));
  // the plated bark's field, worked out once over the trunk's and the live limbs' own surfaces (bark-bake.ts) and
  // read back at each pixel (at the pine from 2 m it had cost some 3.5 ms of the frame, provisional, October 9)
  const barkTubes = by([0, 1]);
  const bake = (o.bark ?? barkFromQuery()) === 'baked' ? createBarkBake(barkTubes, barkBakeLayers) : null;
  const looks = createLooks(env, { lamp: o.lamp ?? true, bake: bake?.atlas });

  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    [bake ? bake.geometry : tubeGeometry(barkTubes), looks.bark],
    [tubeGeometry(by([2])), looks.dead],
    [tubeGeometry(by([3])), looks.twig],
    [snowGeometry(grown.tubes), looks.snow],
  ];
  for (const [g, m] of parts) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    object.add(mesh);
  }
  if (bake) {
    // the bake is drawn the first time the tree is: before the bark, from a mesh that draws nothing and then goes
    // (in the engine's compiling frame its pipelines are only asked for; it draws in the next frame, still unseen)
    const cue = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)), new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false }));
    cue.name = 'abisko bark bake';
    cue.frustumCulled = false;
    cue.renderOrder = -1000;
    cue.onBeforeRender = (r) => {
      if (bake.ensure(r as unknown as THREE.WebGPURenderer)) cue.visible = false;
    };
    object.add(cue);
  }
  const tufts = tuftMesh(shootGeometry(), looks.needle, [{ tufts: grown.tufts }]);
  tufts.castShadow = true;
  object.add(tufts);

  const lamp = looks.uLamp.value as THREE.Vector3;
  const axis = looks.uLampAxis.value as THREE.Vector3;
  return {
    object,
    update() {
      // the lamp stands where he stood and points at the fork, in the world (island.ts places the tree after it is made)
      lamp.set(LAMP[0], LAMP[1], LAMP[2]);
      object.localToWorld(lamp);
      axis.set(LAMP_AIM[0], LAMP_AIM[1], LAMP_AIM[2]);
      object.localToWorld(axis).sub(lamp).normalize();
    },
    dispose() {
      bake?.dispose();
    },
  };
}
