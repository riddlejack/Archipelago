// At a service everybody has the order of it with them. It lies on the lap, under the right hand.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, mix, normalize, positionLocal, smoothstep, step, vec3 } from './nodes';
import { solid } from './casters';
import { GRIP_ALONG, GRIP_OUT } from './person-acts';
import { hash } from './roads';
import { ARM_OUT, BONE, bindJoints } from './person-rig';
import type { People, PersonAt } from './people';

const HAND = BONE.HAND_L + 1, MOST = 90, REACH = 16;
/** Its size, metres, and how thick it is. */
const WIDE = 0.148, LONG = 0.210, THICK = 0.0035;
const HELD = /vestment|bishop|choir|formal/, FLAT = /^sit(Lap|Rest|Knees)?$/;

/** Shut, its back at -x, a little fuller there than where it opens; bent over the leg it lies on. */
function shape(): THREE.BufferGeometry {
  const at: number[] = [], index: number[] = [], C = 6;
  const y = (u: number, top: boolean): number => -0.010 * (2 * u - 1) ** 2 + (top ? THICK * (1 - 0.55 * u) + 0.004 * u ** 3 : 0);
  for (const top of [true, false]) for (let c = 0; c <= C; c++) for (const v of [-0.5, 0.5]) at.push((c / C - 0.5) * WIDE, y(c / C, top), v * LONG);
  const under = (C + 1) * 2, quad = (a: number, b: number, c: number, d: number): void => { index.push(a, b, c, c, b, d); };
  for (let c = 0; c < C; c++) { quad(c * 2, c * 2 + 1, c * 2 + 2, c * 2 + 3); quad(under + c * 2 + 2, under + c * 2 + 3, under + c * 2, under + c * 2 + 1); for (const e of [0, 1]) { const a = c * 2 + e, b = a + 2; if (e) quad(a, under + a, b, under + b); else quad(b, under + b, a, under + a); } }
  quad(under, under + 1, 0, 1); quad(C * 2, C * 2 + 1, under + C * 2, under + C * 2 + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index);
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  return flat;
}

export class Leaflets {
  readonly mesh: THREE.InstancedMesh;
  private readonly grip: THREE.Vector3[];
  private readonly at = new THREE.Vector3(); private readonly q = new THREE.Quaternion(); private readonly m = new THREE.Matrix4();
  private readonly x = new THREE.Vector3(); private readonly y = new THREE.Vector3(); private readonly z = new THREE.Vector3();

  constructor(private readonly people: People) {
    const paper = solid(new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 })), p = attribute('position', 'vec3');
    // white, with a picture on its cover and a line of print under it
    const inside = (x: number, z: number, w: number, h: number) => step(p.x.sub(x).abs(), w).mul(step(p.z.sub(z).abs(), h)), print = inside(0.004, 0.074, 0.040, 0.0035).add(inside(0.004, 0.084, 0.026, 0.002));
    paper.colorNode = mix(mix(vec3(0.70, 0.69, 0.65), vec3(0.34, 0.25, 0.12), inside(0.004, -0.014, 0.050, 0.066).mul(smoothstep(0.02, 0.10, p.z.add(p.x.mul(0.7)).abs().add(0.03))).mul(0.8)), vec3(0.12, 0.10, 0.09), print.mul(float(0.8)));
    // robes heave under it: it is drawn a little nearer, so that none comes through
    paper.positionNode = positionLocal.add(normalize(cameraPosition.sub(positionLocal)).mul(0.016));
    this.mesh = new THREE.InstancedMesh(shape(), paper, MOST);
    this.mesh.name = 'leaflets'; this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.grip = [false, true].map((f) => bindJoints(f)[HAND].clone().add(new THREE.Vector3(-Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0).multiplyScalar(GRIP_ALONG)).add(new THREE.Vector3(Math.cos(ARM_OUT), -Math.sin(ARM_OUT), 0).multiplyScalar(GRIP_OUT * 0.56)));
  }

  /** Give the nearest of these people theirs. They come nearest first. */
  show(near: { d: number; p: PersonAt }[], time: number): void {
    const { at, q, m, x, y, z, mesh } = this;
    let n = 0;
    for (const { d, p } of near) {
      if (d > REACH || n >= MOST) break;
      if (d < 1 || !HELD.test(p.wear ?? '') || !FLAT.test(String(p.act)) || hash(p.seed + Math.round((p.x + p.z) * 50), 77) > 0.55) continue;
      this.people.bone(p, HAND, time, at.copy(this.grip[p.female || p.child ? 1 : 0]), q);
      // the way the palm looks is down onto it, the way the fingers point is up the page
      y.set(-Math.cos(ARM_OUT), Math.sin(ARM_OUT), 0).applyQuaternion(q); z.set(Math.sin(ARM_OUT), Math.cos(ARM_OUT), 0).applyQuaternion(q); x.crossVectors(y, z);
      mesh.setMatrixAt(n++, m.makeBasis(x, y, z).setPosition(at.addScaledVector(z, -0.030).addScaledVector(x, 0.012)));
    }
    if (n || mesh.count) mesh.instanceMatrix.needsUpdate = true;
    mesh.count = n;
  }
}
