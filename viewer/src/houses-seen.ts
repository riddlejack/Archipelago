// WHICH HOUSES A PICTURE CAN SEE. The town is drawn in squares of 260 metres, a fifth of a million triangles each in Midtown Manhattan, and one
// that has a corner in view, or the eye in it, was drawn whole: the houses behind one's back, and every one that stands behind the
// house across the street. They are cut into finer squares already, for the shadows (facade.ts `finer`), each a stretch of the large one's list. So
// when a large square is drawn, only the stretches are asked for whose box is in the view of whoever looks; and for the eye's own view, not
// those the land and the nearer houses hide (horizon.ts). It is still one draw for the page: the material and the lists are set once.
//
// It is chosen for each camera when it draws, so the water's mirror and the street's (probe.ts) each get their own, and so does each of the sun's near
// maps: there the stretches once were meshes of their own, 1,750 in Soho, which three.js looked over six times in every frame to find the hundred in view.
//
// Switch: ?houses=whole draws the squares whole.
import * as THREE from 'three/webgpu';
import type { Horizon } from './horizon';
import { kept, type Kept } from './kin';

/** a stretch of a mesh's list of corners, and the box it is in */
export interface Stretch { start: number; count: number; box: THREE.Box3 }
type Batched = { isBatchedMesh?: boolean; _multiDrawStarts?: number[]; _multiDrawCounts?: number[]; _multiDrawCount?: number; _multiDrawBytesPerElement?: number };
interface Drawn { object: THREE.Mesh & Batched; geometry: THREE.BufferGeometry; camera: THREE.Camera; group: unknown }

const known = new WeakMap<THREE.Object3D, Stretch[]>();
/** fewer corners than this between two stretches are drawn along with them */
const GAP = 900;
/** the eye is never quite where it was when the land was looked over, nor a picture's edge where it is in this very frame, metres */
const ROOM = 1;

/** `whole`: draw the squares whole; `within`: of these things only what is so near the eye (the street's mirror, app.ts `reflect`) */
export const houses: { whole: boolean; within: { all: Set<THREE.Object3D>; metres: number } | null } = { whole: new URLSearchParams(globalThis.location?.search ?? '').get('houses') === 'whole', within: null };
/** how many corners of it the eye's own picture had the last time, for whoever weighs what a draw costs (pieces.ts) */
const drew = new WeakMap<THREE.Object3D, number>();
export const cornersSeen = (m: THREE.Object3D): number | undefined => drew.get(m);
/** This mesh is made of these, in the order of its list. */
export function madeOf(m: THREE.Mesh, parts: Stretch[]): void { if (parts.length > 1) known.set(m, parts); }

const clip = new THREE.Matrix4(), view = new THREE.Frustum(), box = new THREE.Box3();
/** `hidden`: what the land and the houses hide from this camera, if that is known. */
export function onlySeen(renderer: THREE.WebGPURenderer, hidden: (c: THREE.Camera) => Horizon | null): void {
  const backend = renderer.backend as unknown as { draw(ro: Drawn, info: unknown): void }, draw = backend.draw.bind(backend), starts: number[] = [], counts: number[] = [];
  backend.draw = (ro, info) => {
    const o = ro.object, c = ro.camera as THREE.PerspectiveCamera, one = known.get(o), all: Kept[] | null = one ? [{ mesh: o, start: 0 }] : kept(o, c);
    if (!all || (one && (houses.whole || ro.group || !(c.isPerspectiveCamera || (c as unknown as THREE.OrthographicCamera).isOrthographicCamera)))) return draw(ro, info);
    view.setFromProjectionMatrix(clip.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    const land = hidden(c);
    let n = 0, end = -Infinity;
    const put = (start: number, count: number, gap: number): void => {
      if (start >= end && start - end <= gap) counts[n - 1] = start + count - starts[n - 1] / 4;
      else { starts[n] = start * 4; counts[n++] = count; }
      end = start + count;
    };
    for (const { mesh, start: from } of all) {
      const parts = houses.whole ? undefined : known.get(mesh);
      if (!parts) { put(from, mesh.geometry.index!.count, 0); continue; }
      end = -Infinity; // (what lies between two of a square may be drawn along with them, but not what lies between two squares)
      const near = houses.within?.all.has(mesh) ? houses.within.metres : Infinity;
      for (const { start, count, box: b } of parts) if ((near === Infinity || b.distanceToPoint(c.position) <= near) && view.intersectsBox(box.copy(b).expandByScalar(ROOM)) && !land?.hides(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y)) put(from + start, count, GAP);
    }
    if (one && land) { let sum = 0; for (let i = 0; i < n; i++) sum += counts[i]; drew.set(o, sum); }
    if (!n) return;
    o._multiDrawBytesPerElement = 4;
    o._multiDrawStarts = starts;
    o._multiDrawCounts = counts;
    o._multiDrawCount = n;
    // (three asks for several stretches of one list only for a BatchedMesh: it is taken for one while this one draw is made)
    o.isBatchedMesh = true;
    try { draw(ro, info); } finally { delete o.isBatchedMesh; }
  };
}
