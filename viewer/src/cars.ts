// Stand-in until the real one lands: the shapes other modules rely on, and a box per car.
import * as THREE from 'three/webgpu';
import type { Sky } from './sky';

export type CarKind = 'sedan' | 'suv' | 'hatch' | 'van' | 'pickup' | 'taxi' | 'bus' | 'minivan';
export interface CarAt { x: number; y: number; z: number; yaw: number; pitch: number; kind: CarKind; colour: number; seed: number; lights: 0 | 1; brake: 0 | 1; speed: number }

export function pickCar(_country: string, seed: number): { kind: CarKind; colour: number } {
  const r = (Math.sin(seed * 12.9898) * 43758.5453) % 1, u = Math.abs(r);
  const kind: CarKind = u < 0.45 ? 'sedan' : u < 0.75 ? 'suv' : u < 0.88 ? 'hatch' : u < 0.95 ? 'van' : u < 0.985 ? 'pickup' : 'bus';
  return { kind, colour: [0xe8e8e6, 0x1a1b1d, 0x8b8f93, 0x55595e, 0x20324f, 0x7a1f1c][Math.floor(u * 997) % 6] };
}

const DIM: Record<CarKind, [number, number, number]> = { sedan: [1.83, 1.45, 4.7], suv: [1.9, 1.7, 4.75], hatch: [1.78, 1.5, 4.1], van: [1.98, 2.3, 5.4], pickup: [1.98, 1.85, 5.6], taxi: [1.83, 1.5, 4.7], bus: [2.5, 3.1, 11.5], minivan: [1.95, 1.8, 4.95] };

export class Cars {
  readonly group = new THREE.Group();
  private readonly o = new THREE.Object3D();
  private readonly c = new THREE.Color();
  constructor(_sky: Sky, _country: string) {}
  private box(n: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardNodeMaterial({ roughness: 0.4 }), n);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    this.group.add(m);
    return m;
  }
  private moving: THREE.InstancedMesh | null = null;
  private fill(m: THREE.InstancedMesh, list: CarAt[]): void {
    list.forEach((a, i) => {
      const d = DIM[a.kind];
      this.o.position.set(a.x, a.y + 0.2, a.z); this.o.rotation.set(a.pitch, a.yaw, 0, 'YXZ'); this.o.scale.set(d[0], d[1] - 0.2, d[2]); this.o.updateMatrix();
      m.setMatrixAt(i, this.o.matrix);
      m.setColorAt(i, this.c.set(a.colour));
    });
    m.count = list.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  setParked(list: CarAt[]): void { if (list.length) this.fill(this.box(list.length), list); }
  setMoving(list: CarAt[]): void { this.fill((this.moving ??= this.box(200)), list); }
  update(_camera: THREE.PerspectiveCamera, _time: number): void {}
}
