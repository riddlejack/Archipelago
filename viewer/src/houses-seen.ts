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

/** the same, one number after another: a city has thousands of them, asked about for five cameras in every frame. `list`: where each begins and how many corners; `box`: least and most of it, metres */
interface Flat { n: number; list: Uint32Array; box: Float64Array }
const known = new WeakMap<THREE.Object3D, Flat>();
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
export function madeOf(m: THREE.Mesh, parts: Stretch[]): void {
  if (parts.length < 2) return;
  const f: Flat = { n: parts.length, list: new Uint32Array(parts.length * 2), box: new Float64Array(parts.length * 6) };
  parts.forEach(({ start, count, box: { min, max } }, i) => { f.list.set([start, count], i * 2); f.box.set([min.x, min.y, min.z, max.x, max.y, max.z], i * 6); });
  known.set(m, f);
}

const clip = new THREE.Matrix4(), view = new THREE.Frustum(), six = new Float64Array(24);
/** what is to be drawn of the thing in hand: where each stretch begins in bytes, its corners, how many there are, and where the last one ended */
const starts: number[] = [], counts: number[] = [], done = { n: 0, end: -1 };
/** From `start` on so many more; drawn along with the last where no more than `gap` lie between the two. */
function put(start: number, count: number, gap: number): void {
  const n = done.n, end = done.end;
  if (end >= 0 && start >= end && start - end <= gap) counts[n - 1] = start + count - starts[n - 1] / 4;
  else { starts[n] = start * 4; counts[n] = count; done.n = n + 1; }
  done.end = start + count;
}
/** Those of a square whose box is in view (`six`), near enough to the eye and not hidden. */
function choose(f: Flat, from: number, near: number, eye: THREE.Vector3, land: Horizon | null): void {
  const { n, list, box: b } = f;
  next: for (let i = 0, k = 0; i < n; i++, k += 6) {
    const x0 = b[k], y0 = b[k + 1], z0 = b[k + 2], x1 = b[k + 3], y1 = b[k + 4], z1 = b[k + 5];
    if (near !== Infinity) { const x = Math.max(x0 - eye.x, 0, eye.x - x1), y = Math.max(y0 - eye.y, 0, eye.y - y1), z = Math.max(z0 - eye.z, 0, eye.z - z1); if (x * x + y * y + z * z > near * near) continue; }
    for (let q = 0; q < 24; q += 4) {
      const a = six[q], h = six[q + 1], c = six[q + 2];
      if (a * (a > 0 ? x1 + ROOM : x0 - ROOM) + h * (h > 0 ? y1 + ROOM : y0 - ROOM) + c * (c > 0 ? z1 + ROOM : z0 - ROOM) + six[q + 3] < 0) continue next;
    }
    if (land !== null && land.hides(x0, z0, x1, z1, y1)) continue;
    put(from + list[i * 2], list[i * 2 + 1], GAP);
  }
}
/** `hidden`: what the land and the houses hide from this camera, if that is known. */
export function onlySeen(renderer: THREE.WebGPURenderer, hidden: (c: THREE.Camera) => Horizon | null): void {
  const backend = renderer.backend as unknown as { draw(ro: Drawn, info: unknown): void }, draw = backend.draw.bind(backend);
  backend.draw = (ro, info) => {
    const o = ro.object, c = ro.camera as THREE.PerspectiveCamera, one = known.get(o), all: Kept[] | null = one ? [{ mesh: o, start: 0 }] : kept(o, c);
    if (!all || (one && (houses.whole || ro.group || !(c.isPerspectiveCamera || (c as unknown as THREE.OrthographicCamera).isOrthographicCamera)))) return draw(ro, info);
    view.setFromProjectionMatrix(clip.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    const land = hidden(c);
    for (let q = 0; q < 6; q++) { const { normal: v, constant } = view.planes[q]; six[q * 4] = v.x; six[q * 4 + 1] = v.y; six[q * 4 + 2] = v.z; six[q * 4 + 3] = constant; }
    done.n = 0; done.end = -1;
    for (const { mesh, start: from } of all) {
      const parts = houses.whole ? undefined : known.get(mesh);
      if (!parts) { put(from, mesh.geometry.index!.count, 0); continue; }
      done.end = -1; // (what lies between two of a square may be drawn along with them, but not what lies between two squares)
      choose(parts, from, houses.within?.all.has(mesh) ? houses.within.metres : Infinity, c.position, land);
    }
    const n = done.n;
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
