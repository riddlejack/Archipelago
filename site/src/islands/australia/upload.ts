// Geometry sent to the GPU ahead of its first draw, a few megabytes a frame (round seven, r7-flight).
//
// three (r186) makes a mesh's GPU buffers in the frame that first draws it, on the page's thread: every attribute
// created and its whole array copied in. Australia's levels of detail are made while the eye moves and are big: a
// painted face's level-0 chunk is 13.8 MB, a stack's fine chunk 11 to 13 MB, its coarse chunks 2.3 to 3.7 MB, and
// several can be first drawn in one frame (two level-0 faces, 27.6 MB; ten level-1 faces, 33 MB, when the shadow
// map was drawn again). In the gate's low flight (2 m over the surf from the west edge, W held) those frames took
// 7 to 18 ms of script for 9 to 14 MB and showed as the leg's rAF gaps in its first second and a half.
//
// Here a part gives its new meshes to `queue(mesh, done)`; each frame (ctx.onFrame) at most BUDGET bytes of their
// attributes are made, nearest mesh first (by its bounding sphere against the eye), one attribute whole at a time,
// through three's own path (renderer._attributes.update, the same private door renderer.ts's sendOnChangeOnly
// wraps), so the first draw finds them made and sends nothing. `done` runs when the mesh's last attribute is made:
// the part shows it then (a coarser level shows meanwhile). A buffer made here for a geometry that is disposed before
// it was ever drawn is freed here (three frees only what it drew).
//
// ?upload=first: as before (no queue; `done` at once, the first draw makes the buffers).
//
// MAX DETAIL (detail.ts): as ?upload=first, unless the address names ?upload= itself (a capture's frame may take as
// long as it needs, so each mesh is shown in the frame it is made); the meshes still queued are the capture's to wait
// for (ctx.pending).
//
// (r9-auperf) The budget holds: an attribute that would take the frame past BUDGET waits for the next frame, unless it
// is the frame's first (round seven's queue started one whenever the frame was under, so a frame went to 4 to 8.3 MB).
// Attributes of one interleaved buffer (the cliff kit's chunks, which are now queued too: cliff/kit.ts) make one GPU
// buffer and are counted once. ?upload=r7: the rule before.
import { Sphere, Vector3, type BufferAttribute, type BufferGeometry, type Mesh } from 'three/webgpu';
import type { IslandContext } from '../types';

/** Bytes of attributes made a frame (one attribute is never split: a frame may go over by one). */
const BUDGET = 4 * 1048576;
const VERTEX = 1;
const INDEX = 2;

interface Attrs {
  update: (attribute: unknown, type: number) => void;
  get: (attribute: unknown) => { version?: number };
  delete: (attribute: unknown) => unknown;
  has?: (attribute: unknown) => boolean;
}
interface Job {
  mesh: Mesh;
  left: [BufferAttribute, number][];
  done?: () => void;
}

export interface Uploader {
  /** Make this mesh's buffers over the next frames; done() once they are all made (at once with ?upload=first). */
  queue: (mesh: Mesh, done?: () => void) => void;
  /** Whether the mesh's buffers are all made (true with ?upload=first). */
  ready: (mesh: Mesh) => boolean;
  /** Bytes still queued. */
  pending: () => number;
}

const made = new WeakMap<IslandContext, Uploader>();

/** The island's one uploader (made on first use). */
export function uploader(ctx: IslandContext): Uploader {
  let u = made.get(ctx);
  if (!u) {
    u = makeUploader(ctx);
    made.set(ctx, u);
  }
  return u;
}

function makeUploader(ctx: IslandContext): Uploader {
  const attrs = (ctx.renderer as unknown as { _attributes?: Attrs })._attributes;
  // MAX DETAIL (detail.ts): no queue, as ?upload=first
  const maxFirst = ctx.detailMax && !ctx.query.has('upload');
  if (maxFirst) ctx.lifted(`australia uploads: every mesh's buffers made at its first draw, as ?upload=first (was ${BUDGET / 1048576} MB a frame, nearest first)`);
  const off = ctx.query.get('upload') === 'first' || maxFirst || !attrs || typeof attrs.update !== 'function' || typeof attrs.get !== 'function';
  const done = new WeakSet<Mesh>();
  if (off) {
    return {
      queue: (mesh, cb) => {
        done.add(mesh);
        cb?.();
      },
      ready: () => true,
      pending: () => 0,
    };
  }
  const jobs: Job[] = [];
  const strict = ctx.query.get('upload') !== 'r7';
  /** interleaved buffers already made: their other attributes make nothing more */
  const madeData = new WeakSet<object>();
  const freed = new WeakSet<BufferGeometry>();
  const sphere = new Sphere();
  const eye = new Vector3();
  const dead = new WeakSet<BufferGeometry>();
  const bytes = (a: BufferAttribute): number => {
    const b = a as unknown as { array?: { byteLength: number }; data?: { array?: { byteLength: number } } };
    if (strict && b.data && madeData.has(b.data)) return 0;
    return b.array?.byteLength ?? b.data?.array?.byteLength ?? 0;
  };
  const watch = (g: BufferGeometry): void => {
    if (freed.has(g)) return;
    freed.add(g);
    // three frees a geometry's buffers on dispose only once it has drawn it; these may never have been drawn
    g.addEventListener('dispose', () => {
      dead.add(g);
      if (g.index) attrs!.delete(g.index);
      for (const a of Object.values(g.attributes)) attrs!.delete(a);
    });
  };
  const distance = (m: Mesh): number => {
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    sphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
    return Math.max(0, sphere.center.distanceTo(eye) - sphere.radius);
  };
  ctx.onFrame(() => {
    if (!jobs.length) return;
    eye.copy(ctx.camera.position);
    if (jobs.length > 1) {
      const d = new Map(jobs.map((j) => [j, distance(j.mesh)]));
      jobs.sort((a, b) => d.get(a)! - d.get(b)!);
    }
    let spent = 0;
    while (jobs.length && spent < BUDGET) {
      const j = jobs[0];
      // let go before it was made: nothing more of it is made (its buffers so far went with the dispose)
      if (dead.has(j.mesh.geometry as BufferGeometry)) {
        jobs.shift();
        continue;
      }
      const next = j.left[0];
      if (next) {
        const [a, type] = next;
        // (asked without making an entry: one left empty by a frame that stopped at the budget would be taken for a
        // made buffer by the dispose, which then destroys a buffer that is not there)
        const made = strict && attrs!.has ? attrs!.has(a) && attrs!.get(a).version !== undefined : attrs!.get(a).version !== undefined;
        if (!made) {
          const n = bytes(a);
          if (strict && spent > 0 && spent + n > BUDGET) break;
          attrs!.update(a, type);
          spent += n;
          const data = (a as unknown as { data?: object }).data;
          if (data) madeData.add(data);
        }
        j.left.shift();
      }
      if (!j.left.length) {
        jobs.shift();
        done.add(j.mesh);
        j.done?.();
      }
    }
    if (jobs.length) ctx.requestFrame();
  });
  ctx.onDispose(() => (jobs.length = 0));
  // MAX DETAIL (detail.ts): the meshes still queued (only with ?upload= named under max detail)
  if (ctx.detailMax) ctx.onDispose(ctx.pending(() => jobs.length));
  return {
    queue: (mesh, cb) => {
      const g = mesh.geometry as BufferGeometry;
      mesh.updateMatrixWorld();
      const left: [BufferAttribute, number][] = Object.values(g.attributes).map((a) => [a as BufferAttribute, VERTEX]);
      if (g.index) left.push([g.index, INDEX]);
      watch(g);
      jobs.push({ mesh, left, done: cb });
      ctx.requestFrame();
    },
    ready: (mesh) => done.has(mesh),
    pending: () => jobs.reduce((s, j) => s + j.left.reduce((t, [a]) => t + bytes(a), 0), 0),
  };
}
