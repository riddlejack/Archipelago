// The lone pine of the cover photograph, where it stands: a wind-bent Scots pine, two stems from one foot,
// a long dead limb reaching right, a flat layered crown set over to the right. Its limbs are traced from the
// photograph (tree-trace.ts) and its crown is cut to the photograph's outline, so from the `vantage` view the
// model lies under the picture. The headlamp that lit the trunk that night is an option.
import * as THREE from 'three/webgpu';
import type { Env } from './env';
import { shootGeometry, snowGeometry, tubeGeometry, tuftMesh } from './tree-geo';
import { growHero } from './tree-grow';
import { createLooks } from './tree-look';
import { LAMP, LAMP_AIM } from './tree-trace';

export interface Pine {
  /** origin at the trunk's foot on the snow, y up, metres */
  object: THREE.Object3D;
  update(dt: number, t: number): void;
}

export interface PineOptions {
  /** the headlamp on the trunk, from where he stood (default on) */
  lamp?: boolean;
}

export function createPine(env: Env, o: PineOptions = {}): Pine {
  const object = new THREE.Group();
  object.name = 'abisko-pine';
  const looks = createLooks(env, { lamp: o.lamp ?? true });
  const grown = growHero(env.tier >= 3 ? 0.5 : 1);

  const by = (kinds: number[]) => grown.tubes.filter((t) => kinds.includes(t.kind));
  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    [tubeGeometry(by([0, 1])), looks.bark],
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
  };
}
