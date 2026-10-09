// One instanced draw of the sage: a base geometry (blade or segment numbers and corners), a count of blades each
// instance draws, and the instances (12 floats each: three vec4 attributes). The far level's chunks use it too.
import * as THREE from 'three/webgpu';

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
  /** each staged instance's ball for the view's own cut (cull): its middle's height over the foot, its radius (metres) */
  stagedBall: Float32Array = new Float32Array(32 * 2);
  stage(): void { this.stagedCount = 0; }
  put(): number {
    if ((this.stagedCount + 1) * STRIDE > this.staged.length) {
      const d = new Float32Array(this.staged.length * 2);
      d.set(this.staged);
      this.staged = d;
      const b = new Float32Array(this.stagedBall.length * 2);
      b.set(this.stagedBall);
      this.stagedBall = b;
    }
    return this.stagedCount++ * STRIDE;
  }
  /** the selection as committed, whole (what is drawn is the part of it in the camera's own view: cull) */
  private all: Float32Array = new Float32Array(0);
  private allBall: Float32Array = new Float32Array(0);
  private allCount = 0;
  private inView: Uint8Array = new Uint8Array(0);
  commit(): void {
    const n = this.stagedCount;
    this.reserve(n);
    this.data.set(this.staged.subarray(0, n * STRIDE));
    this.count = n;
    if (this.all.length < n * STRIDE) {
      this.all = new Float32Array(this.staged.length);
      this.allBall = new Float32Array(this.stagedBall.length);
      this.inView = new Uint8Array(this.staged.length / STRIDE);
    }
    this.all.set(this.staged.subarray(0, n * STRIDE));
    this.allBall.set(this.stagedBall.subarray(0, n * 2));
    this.allCount = n;
    this.inView.fill(1, 0, n);
    this.done();
  }
  /**
   * Draw only the committed instances whose ball is within the four side planes (normalised rows of the view's
   * projection in the batch's frame; null: all of them), in their committed order. The instance buffer is written
   * only when that set has changed, so a still view costs a pass over the balls and nothing else.
   */
  cull(planes: Float32Array | null): void {
    const n = this.allCount, A = this.all, Bl = this.allBall, iv = this.inView;
    let changed = false;
    for (let i = 0; i < n; i++) {
      let inside = 1;
      if (planes) {
        const q = i * STRIDE, x = A[q], y = A[q + 1] + Bl[i * 2], z = A[q + 2], r = -Bl[i * 2 + 1];
        for (let p = 0; p < 16 && inside; p += 4) if (planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3] < r) inside = 0;
      }
      if (iv[i] !== inside) { iv[i] = inside; changed = true; }
    }
    if (!changed) return;
    let k = 0;
    for (let i = 0; i < n; i++) if (iv[i]) { this.data.set(A.subarray(i * STRIDE, (i + 1) * STRIDE), k * STRIDE); k++; }
    this.count = k;
    this.done();
  }
  /** the offset of a new instance's record in `data` */
  next(): number {
    if (this.count === this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * STRIDE);
      d.set(this.data);
      this.data = d;
      const old = this.mesh.geometry;
      this.mesh.geometry = this.geometry();
      // the shared base attributes stay: only this batch's own instance buffer goes
      for (const name of this.names) old.deleteAttribute(name);
      old.deleteAttribute('position'); old.setIndex(null);
      old.dispose();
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

