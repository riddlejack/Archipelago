// One instanced draw of the sage: a base geometry (blade or segment numbers and corners), a count of blades each
// instance draws, and the instances (12 floats each: three vec4 attributes). The far level's chunks use it too.
import * as THREE from 'three/webgpu';
import { growInstances } from '../../kit/plants/batch';

export const STRIDE = 12;
export const NAMES = ['iPos', 'iLod', 'iTint'];

/** One draw: a base geometry, a count of blades (or segments) each instance draws, and the instances. */
export class Batch {
  mesh: THREE.Mesh;
  data: Float32Array;
  count = 0;
  private cap: number;
  constructor(private readonly base: THREE.BufferGeometry, private readonly range: number, material: THREE.Material, private readonly names: string[], cap = 32) {
    this.cap = cap;
    this.data = new Float32Array(cap * STRIDE);
    this.mesh = new THREE.Mesh(this.geometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  private geometry(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', this.base.getAttribute('position'));
    if (this.base.index) g.setIndex(this.base.index);
    g.setDrawRange(0, this.range);
    const buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    this.names.forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
    g.instanceCount = 0;
    return g;
  }
  /** room for n instances without a new geometry (index.ts forCompile) */
  reserve(n: number): void {
    if (n <= this.cap) return;
    const count = this.count;
    while (this.cap < n) {
      this.count = this.cap;
      this.next();
    }
    this.count = count;
    this.done();
  }
  /**
   * A selection made over several frames (index.ts SLICED) writes its instances here while the last one is still
   * drawn: stage() starts, put() gives the offset of a new record in `staged`, commit() makes them the drawn ones.
   */
  staged: Float32Array = new Float32Array(32 * STRIDE);
  stagedCount = 0;
  stage(): void { this.stagedCount = 0; }
  put(): number {
    if ((this.stagedCount + 1) * STRIDE > this.staged.length) {
      const d = new Float32Array(this.staged.length * 2);
      d.set(this.staged);
      this.staged = d;
    }
    return this.stagedCount++ * STRIDE;
  }
  commit(): void {
    const n = this.stagedCount;
    this.reserve(n);
    this.data.set(this.staged.subarray(0, n * STRIDE));
    this.count = n;
    this.done();
  }
  /** the offset of a new instance's record in `data` */
  next(): number {
    if (this.count === this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * STRIDE);
      d.set(this.data);
      this.data = d;
      // the same geometry, a larger instance buffer (kit/plants/batch.ts GROWTH: a new geometry's dispose freed the shared base)
      growInstances(this.mesh.geometry as THREE.InstancedBufferGeometry, this.data, STRIDE, this.names).setUsage(THREE.DynamicDrawUsage);
    }
    return this.count++ * STRIDE;
  }
  done() {
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    g.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0) {
      const buffer = (g.getAttribute('iPos') as THREE.InterleavedBufferAttribute).data;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, this.count * STRIDE);
      buffer.needsUpdate = true;
    }
  }
  dispose() {
    const g = this.mesh.geometry;
    g.deleteAttribute('position'); g.setIndex(null);
    g.dispose();
  }
}

