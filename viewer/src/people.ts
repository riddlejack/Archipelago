// Stand-in until the real one lands: a capsule per person.
import * as THREE from 'three/webgpu';
import type { Sky } from './sky';

export interface PersonAt { x: number; y: number; z: number; yaw: number; speed: number; phase: number; seed: number }

export class People {
  readonly group = new THREE.Group();
  private readonly m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.22, 1.28, 3, 8).translate(0, 0.86, 0), new THREE.MeshStandardNodeMaterial({ roughness: 0.9, color: 0x4a4f58 }), 520);
  private readonly o = new THREE.Object3D();
  constructor(_sky: Sky) {
    this.m.castShadow = this.m.receiveShadow = true;
    this.m.frustumCulled = false;
    this.m.count = 0;
    this.group.add(this.m);
  }
  set(list: PersonAt[]): void {
    list.forEach((a, i) => { this.o.position.set(a.x, a.y, a.z); this.o.rotation.y = a.yaw; this.o.updateMatrix(); this.m.setMatrixAt(i, this.o.matrix); });
    this.m.count = list.length;
    this.m.instanceMatrix.needsUpdate = true;
  }
  update(_camera: THREE.PerspectiveCamera, _time: number): void {}
}
