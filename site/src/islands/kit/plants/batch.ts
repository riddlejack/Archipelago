// One instanced draw of the sage: a base geometry (blade or segment numbers and corners), a count of blades each
// instance draws, and the instances (12 floats each: three vec4 attributes). The far level's chunks use it too.
//
// GROWTH (round six, r6-P3-uploads). A batch that runs out of room grows its own instance buffer in place, on the
// same geometry (growInstances). A new geometry and the old one's dispose had three free what it tracked for the old
// one: once a render object has moved on to a second geometry, its dispose listener (Geometries) frees the
// attributes the render object still holds, the shared base's position among them, so every doubling after the
// first re-made it (3.4 MB; Sand to sea's maquis 4 times in the low flight, Wyoming's sage 7). Lab: ?grow=old.
// THE CULL'S UPLOAD, weighed (r6-P3): with renderer.ts sendOnChangeOnly a changed in-view set is sent once, its
// count's records (Sand to sea's maquis, a slow turn: 0.2 MB a frame on average, at most 1.9 MB; commits of a new
// selection 3.7 MB at most). Sending only from the first plant that came in or went out saves nothing: the list is
// nearest first and the nearest plants cross the view's sides first. What would: an indirection (the records stay,
// 4 bytes of instance id a plant change, read in the vertex stage), not done.
import * as THREE from 'three/webgpu';

export const STRIDE = 12;
export const NAMES = ['iPos', 'iLod', 'iTint'];

/** ?grow=old: a batch that runs out of room makes a new geometry (before round six) */
export const GROW_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('grow') === 'old';

/** An instance buffer over `data` set on g as `names` (each a vec4 at k * 4 floats of `stride`), replacing any there. */
export function setInstances(g: THREE.InstancedBufferGeometry, data: Float32Array, stride: number, names: string[]): THREE.InstancedInterleavedBuffer {
  const buffer = new THREE.InstancedInterleavedBuffer(data, stride, 1);
  names.forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
  return buffer;
}

/**
 * Grow a batch in place: a new instance buffer over `data` on the same geometry. three sees the attributes' buffer
 * change (RenderObject.needsGeometryUpdate: the interleaved buffer's uuid) and re-reads them; the layout, and so the
 * pipeline, is the same. The shared base (position, index) is untouched. The old instance buffer is dropped (three
 * r186 has no way to free one attribute's GPU buffer; it goes when it is collected).
 */
export const growInstances = setInstances;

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
    setInstances(g, this.data, STRIDE, this.names).setUsage(THREE.DynamicDrawUsage);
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
      if (GROW_OLD) {
        const old = this.mesh.geometry;
        this.mesh.geometry = this.geometry();
        for (const name of this.names) old.deleteAttribute(name);
        old.deleteAttribute('position'); old.setIndex(null);
        old.dispose();
      } else {
        // the same geometry, a larger instance buffer: the shared base stays where it is (GROWTH)
        growInstances(this.mesh.geometry as THREE.InstancedBufferGeometry, this.data, STRIDE, this.names).setUsage(THREE.DynamicDrawUsage);
      }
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

