// THINGS THAT STAND STILL AND DIFFER ONLY IN WHERE THEY LIE IN ONE LIST. The town is a hundred squares of houses, the bridges are three hundred pieces and each is there
// again for its shadow: one material, one set of corners, one place in the world. Yet each was a draw of its own, and three.js prepares every draw from the beginning: what
// it is made of, whether its shader still fits, its uniforms, its buffers. From the street by Dumbo's bridge 220 of the 500 things in a frame were these, at some
// 20 microseconds each on the page, and three times that on a small Mac.
//
// So those that are alike are kin. three.js goes on as before: each is asked whether it is in view, hidden (bridges.ts `behind`) or on the camera's layers, and they
// are put in order, the nearest first. Only then, when the list is drawn, do up to `TOGETHER` of them that come one after another in it give way to one that stands for
// them, and the card gets one draw with as many stretches as there are (houses-seen.ts, which leaves out what cannot be seen of each). No more than that to one, so that a
// world drawn in pieces (pieces.ts) can still stop between them.
//
// WebGPU only, and nothing that can be seen through. Switch: ?kin=off
import * as THREE from 'three/webgpu';

/** `on`: this renderer draws kin together; `fold`: and is doing so now (for comparing) */
export const kin = { fold: true, on: new URLSearchParams(globalThis.location?.search ?? '').get('kin') !== 'off' };
const TOGETHER = 12;

/** one of them, and where in the common list its own begins */
interface Member { of: Kin; start: number }
/** who is drawn by one that stands for them, in their order */
export interface Kept { mesh: THREE.Mesh; start: number }
interface Item { object: THREE.Object3D; geometry: THREE.BufferGeometry }

const members = new WeakMap<THREE.Object3D, Member>(), standins = new WeakMap<THREE.Object3D, WeakMap<THREE.Camera, Kept[]>>();

/** where a list of its own has gone */
const placed = new WeakMap<THREE.BufferAttribute, { common: THREE.BufferAttribute; start: number }>();

class Kin {
  /** those that stand for them: the first dozen of a list, the next */
  readonly by: THREE.Mesh[] = [];
  private readonly index: THREE.BufferAttribute;
  constructor(private readonly like: THREE.Mesh, all: THREE.Mesh[]) {
    // (what throws a house's shadow has the house's own list: it is there once)
    const first = placed.get(all[0].geometry.index!)?.common;
    if (first && all.every((m) => placed.get(m.geometry.index!)?.common === first)) this.index = first;
    else {
      const list = new Uint32Array(all.reduce((n, m) => n + m.geometry.index!.count, 0));
      this.index = new THREE.BufferAttribute(list, 1);
      let k = 0;
      for (const m of all) {
        const ix = m.geometry.index!, own = ix.array;
        list.set(own as Uint32Array, k);
        // (its own list is read here and there, but never sent to the card again: it need not be kept twice)
        (ix as { array: unknown }).array = list.subarray(k, k + own.length);
        placed.set(ix, { common: this.index, start: k });
        k += own.length;
      }
    }
    for (const m of all) members.set(m, { of: this, start: placed.get(m.geometry.index!)!.start });
  }
  standin(i: number): THREE.Mesh {
    let m = this.by[i];
    if (!m) {
      const { like } = this, g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(like.geometry.attributes)) g.setAttribute(k, a);
      g.setIndex(this.index);
      m = this.by[i] = new THREE.Mesh(g, like.material);
      m.castShadow = like.castShadow; m.receiveShadow = like.receiveShadow; m.layers.mask = like.layers.mask;
      m.frustumCulled = false;
      m.matrixWorld.copy(like.matrixWorld);
      for (let q: THREE.Object3D | null = like; q; q = q.parent) if (q.userData.turn) { m.userData.turn = q.userData.turn; break; } // (side-by-side.ts)
      standins.set(m, new WeakMap());
    }
    return m;
  }
}

/** Those in these groups that are alike are drawn together from now on. They must neither move nor get another shape. */
export function together(...groups: readonly THREE.Object3D[]): void {
  if (!kin.on) return;
  const all: THREE.Object3D[] = [];
  for (const g of groups) g.traverse((o) => { all.push(o); });
  const ids = new WeakMap<object, number>(), by = new Map<string, THREE.Mesh[]>();
  let next = 0;
  const id = (o: object): number => { let n = ids.get(o); if (n === undefined) ids.set(o, (n = next++)); return n; };
  for (const o of all) {
    const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry | undefined;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !g?.index || g.isInstancedBufferGeometry || Array.isArray(m.material) || m.material.transparent || g.groups.length || members.has(m)) continue;
    if (!(g.index.array instanceof Uint32Array) || g.drawRange.start || g.drawRange.count !== Infinity) continue;
    m.updateWorldMatrix(true, false);
    const key = [id(m.material), m.layers.mask, m.castShadow, m.receiveShadow, m.matrixWorld.elements.join(), ...Object.entries(g.attributes).map(([k, a]) => k + id(a))].join('|');
    const l = by.get(key);
    if (l) l.push(m); else by.set(key, [m]);
  }
  for (const l of by.values()) if (l.length > 2) new Kin(l[0], l);
}

/** Who is drawn here in place of this one: null if it stands for nobody. */
export const kept = (o: THREE.Object3D, camera: THREE.Camera): Kept[] | null => standins.get(o)?.get(camera) ?? null;

function fold(list: Item[], camera: THREE.Camera): Item[] {
  let out: Item[] | null = null;
  const open = new Map<Kin, { n: number; at: Kept[]; g: THREE.BufferGeometry }>();
  for (let i = 0; i < list.length; i++) {
    const it = list[i], m = members.get(it.object);
    if (!m) { out?.push(it); continue; }
    out ??= list.slice(0, i);
    let o = open.get(m.of);
    if (!o || o.at.length === TOGETHER) {
      const n = o ? o.n + 1 : 0, by = m.of.standin(n);
      o = { n, at: [], g: by.geometry };
      open.set(m.of, o);
      standins.get(by)!.set(camera, o.at);
      o.g.drawRange.count = 0; // (what it weighs, for pieces.ts: the stretches are told to the card one by one)
      out.push({ ...it, object: by, geometry: by.geometry });
    }
    o.at.push({ mesh: it.object as THREE.Mesh, start: m.start });
    o.g.drawRange.count += it.geometry.index!.count;
  }
  return out ?? list;
}

/** From now on this renderer draws kin together. */
export function asKin(renderer: THREE.WebGPURenderer): void {
  const r = renderer as unknown as { backend: { isWebGPUBackend?: boolean }; _renderObjects?: (list: Item[], camera: THREE.Camera, ...rest: unknown[]) => void }, draw = r._renderObjects;
  kin.on &&= !!r.backend.isWebGPUBackend && !!draw;
  if (kin.on) r._renderObjects = function (list, camera, ...rest) { draw!.call(this, kin.fold ? fold(list, camera) : list, camera, ...rest); };
}
