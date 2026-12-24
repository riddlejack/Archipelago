// Which records the camera can see: the field's records sorted into square cells, and the cells near the camera and
// in its view copied, a cell at a time, into a draw's instance buffer. Nothing is worked out per plant here: each
// plant's own hand-over is the shader's (common.ts), so this only has to include every plant that may be drawn.
import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Lobes } from './field';

export class Cells {
  readonly stride: number;
  readonly size: number;
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly data: Float32Array;
  readonly start: Int32Array;
  readonly count: Int32Array;
  readonly yMin: Float32Array;
  readonly yMax: Float32Array;
  readonly total: number;

  constructor(src: Lobes, stride: number, size: number, bounds: [number, number, number, number]) {
    this.stride = stride;
    this.size = size;
    this.x0 = bounds[0] - size;
    this.z0 = bounds[1] - size;
    this.nx = Math.max(1, Math.ceil((bounds[2] + size - this.x0) / size));
    this.nz = Math.max(1, Math.ceil((bounds[3] + size - this.z0) / size));
    const cells = this.nx * this.nz;
    this.count = new Int32Array(cells);
    this.start = new Int32Array(cells);
    this.yMin = new Float32Array(cells).fill(Infinity);
    this.yMax = new Float32Array(cells).fill(-Infinity);
    const of = new Int32Array(src.count);
    for (let r = 0; r < src.count; r++) {
      const o = r * stride;
      const c = this.cellOf(src.data[o], src.data[o + 2]);
      of[r] = c;
      this.count[c]++;
      this.yMin[c] = Math.min(this.yMin[c], src.data[o + 1] - 2);
      this.yMax[c] = Math.max(this.yMax[c], src.data[o + 1] + 3);
    }
    let s = 0;
    for (let c = 0; c < cells; c++) {
      this.start[c] = s;
      s += this.count[c];
    }
    this.data = new Float32Array(src.count * stride);
    const fill = new Int32Array(cells);
    for (let r = 0; r < src.count; r++) {
      const c = of[r];
      this.data.set(src.data.subarray(r * stride, (r + 1) * stride), (this.start[c] + fill[c]++) * stride);
    }
    this.total = src.count;
  }

  cellOf(x: number, z: number): number {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / this.size)));
    const j = Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / this.size)));
    return j * this.nx + i;
  }
}

export interface Target {
  data: Float32Array;
  capacity: number;
  set(count: number): void;
  grow(capacity: number): void;
}

const centre = new Vector3();

/** The camera's view as a cone: its axis, and the half-angle of its window's diagonal (a frustum read from the
 *  projection matrix is wrong under the engine's reversed depth, and a cone with a margin is all this needs). */
export interface Cone {
  eye: Vector3;
  axis: Vector3;
  half: number;
}

/** Copy every record of the cells within `radius` of the eye and in its view into `target`. */
export function gather(cells: Cells, cone: Cone, radius: number, target: Target): number {
  const eye = cone.eye;
  const s = cells.size;
  const i0 = Math.max(0, Math.floor((eye.x - radius - cells.x0) / s));
  const i1 = Math.min(cells.nx - 1, Math.floor((eye.x + radius - cells.x0) / s));
  const j0 = Math.max(0, Math.floor((eye.z - radius - cells.z0) / s));
  const j1 = Math.min(cells.nz - 1, Math.floor((eye.z + radius - cells.z0) / s));
  let n = 0;
  const st = cells.stride;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const c = j * cells.nx + i;
      const k = cells.count[c];
      if (k === 0) continue;
      const bx0 = cells.x0 + i * s;
      const bz0 = cells.z0 + j * s;
      // the nearest point of the cell's box to the eye
      const dx = Math.max(bx0 - eye.x, 0, eye.x - (bx0 + s));
      const dz = Math.max(bz0 - eye.z, 0, eye.z - (bz0 + s));
      const dy = Math.max(cells.yMin[c] - eye.y, 0, eye.y - cells.yMax[c]);
      if (Math.hypot(dx, dy, dz) > radius) continue;
      const h = (cells.yMax[c] - cells.yMin[c]) / 2;
      centre.set(bx0 + s / 2, cells.yMin[c] + h, bz0 + s / 2).sub(eye);
      const dist = centre.length();
      const rs = Math.hypot(s / 2, s / 2, h) + 2;
      if (dist > rs) {
        // a margin of about eight degrees (a small turn of the camera, the orbit's lens shift) so no cell is missed
        const angle = Math.acos(Math.min(1, Math.max(-1, centre.dot(cone.axis) / dist)));
        if (angle > cone.half + Math.asin(Math.min(1, rs / dist)) + 0.14) continue;
      }
      if (n + k > target.capacity) target.grow(Math.max(target.capacity * 2, n + k + 1024));
      target.data.set(cells.data.subarray(cells.start[c] * st, (cells.start[c] + k) * st), n * st);
      n += k;
    }
  }
  target.set(n);
  return n;
}

/** The camera's view cone, and whether it has moved enough since the last gather to gather again. */
export class Watch {
  readonly cone: Cone = { eye: new Vector3(), axis: new Vector3(0, 0, -1), half: 1 };
  private readonly lastPos = new Vector3(Infinity, 0, 0);
  private readonly lastDir = new Vector3();
  private readonly dir = new Vector3();
  private lastFov = 0;
  private lastAspect = 0;
  force = true;

  /** True when the camera has moved or turned enough to gather again; the cone is then up to date. */
  check(camera: PerspectiveCamera): boolean {
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.dir);
    const moved = camera.position.distanceTo(this.lastPos);
    const turned = this.dir.angleTo(this.lastDir);
    if (!this.force && moved < 0.35 && turned < 0.025 && camera.fov === this.lastFov && camera.aspect === this.lastAspect) return false;
    this.force = false;
    this.lastPos.copy(camera.position);
    this.lastDir.copy(this.dir);
    this.lastFov = camera.fov;
    this.lastAspect = camera.aspect;
    const t = Math.tan((camera.fov * Math.PI) / 360);
    this.cone.eye.copy(camera.position);
    this.cone.axis.copy(this.dir);
    this.cone.half = Math.atan(t * Math.hypot(1, camera.aspect));
    return true;
  }
}
