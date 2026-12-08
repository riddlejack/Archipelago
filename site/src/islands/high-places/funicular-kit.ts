// The steelwork's joinery, in the slab's own frame (world metres): flat faces turned the way asked, boxes, and beams
// between two points. Written into one Build (town-material.ts), drawn with funicular-material.ts.
import * as THREE from 'three/webgpu';
import { Build } from './town-material';

export type V3 = THREE.Vector3;
export const Y = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

export class SteelKit {
  b = new Build();
  get triangles() { return this.b.pos.length / 9; }

  /** a flat convex face, turned to face `out` (a direction) if given; uv in metres along `uAxis` and across it, from
   *  `origin` (its first point if none: give one where a pattern must run on across several faces) */
  face(pts: V3[], part: number, c: THREE.Color, out?: V3, uAxis?: V3, origin?: V3) {
    if (pts.length < 3) return;
    let p = pts;
    if (out) {
      tmp.subVectors(p[1], p[0]).cross(tmp2.subVectors(p[2], p[0]));
      if (tmp.dot(out) < 0) p = [...p].reverse();
    }
    this.b.face(p, part, c, uAxis, origin);
  }

  /** a box: centre `o`, unit axes ax (its length), ay (its height), az (its width), half sizes; closed */
  box(o: V3, ax: V3, ay: V3, az: V3, hx: number, hy: number, hz: number, part: number, c: THREE.Color, top = part) {
    const P = (sx: number, sy: number, sz: number) => o.clone().addScaledVector(ax, sx * hx).addScaledVector(ay, sy * hy).addScaledVector(az, sz * hz);
    const nx = ax.clone().negate(), ny = ay.clone().negate(), nz = az.clone().negate();
    this.face([P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1)], top, c, ay, ax);
    this.face([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], part, c, ny, ax);
    this.face([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], part, c, az, ax);
    this.face([P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1)], part, c, nz, ax);
    this.face([P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)], part, c, ax, az);
    this.face([P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), P(-1, -1, 1)], part, c, nx, az);
  }

  /** a beam from a to q: `w` wide (level, across it) and `h` deep (in the plane of `up`); `side` the level direction
   *  across it when it stands plumb */
  beam(a: V3, q: V3, w: number, h: number, part: number, c: THREE.Color, side?: V3, top = part) {
    const ax = new THREE.Vector3().subVectors(q, a);
    const len = ax.length();
    if (len < 1e-4) return;
    ax.multiplyScalar(1 / len);
    const az = new THREE.Vector3().crossVectors(ax, Y);
    if (az.lengthSq() < 1e-6) az.copy(side ?? new THREE.Vector3(1, 0, 0));
    az.normalize();
    const ay = new THREE.Vector3().crossVectors(az, ax).normalize();
    this.box(new THREE.Vector3().addVectors(a, q).multiplyScalar(0.5), ax, ay, az, len / 2, h / 2, w / 2, part, c, top);
  }

  geometry() {
    return this.b.geometry();
  }
}
