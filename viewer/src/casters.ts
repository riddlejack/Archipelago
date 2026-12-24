// WHAT ONLY A SHAPE IS WANTED OF. For the sun's shadow maps three.js draws every caster with its own colour worked out in full, though
// all it wants of it is the alpha: a wall's bricks, moss and windows, a passer-by's whole wardrobe, two and three hundred kilobytes of
// shader for a picture of nothing but depth. The card may see that most of it comes to nothing, but only after its driver has read
// and translated all of it, and that is a good part of the wait before a world's first picture. The same goes for a photo, which
// asks once how far off everything is that it could see (photo.ts), and had the whole world's paint made a second time for that.
//
// A material whose colour never lets anything through says so with solid(), and then only its shape is asked for, and its
// `maskNode` if it has one. Not for a material with a cut-out in its colour (`alphaTest`, or a Discard in the colour): that would
// throw the shadow of the card the leaves are painted on.
//
// Switch: ?casters=full asks for all of it, as three does.
import * as THREE from 'three/webgpu';
import { Fn, vec4 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
interface Asked { version: number; colorNode: N; depthNode: N; positionNode: N }

const FULL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('casters') === 'full';
/** the solid ones, and where they are when their colour has a Discard that is known */
const known = new WeakMap<THREE.Material, { there: N | null }>();

/** Nothing shows through this one, but where its `maskNode` says so. `there`: where it is at all, for one whose colour has a Discard for that. */
export function solid<M extends THREE.Material>(m: M, there: N | null = null): M {
  known.set(m, { there });
  return m;
}

const maskOf = (m: THREE.NodeMaterial): N | null => known.get(m)?.there ?? m.maskNode ?? null;
const black = (mask: N | null): N => (mask ? Fn(() => { mask.not().discard(); return vec4(0, 0, 0, 1); })() : null);

/** A material that only adds light. The frame's alpha says what a surface is to the passes that follow (finish.ts, temporal.ts), and light in the air leaves it alone. */
export function adds<M extends THREE.Material>(m: M): M {
  m.blending = THREE.CustomBlending;
  m.blendSrc = m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  m.userData.adds = true;
  return m;
}

/** Have the renderer ask solid materials for no more than their shape when it draws the sun's maps. */
export function castPlainly(renderer: THREE.WebGPURenderer): void {
  if (FULL) return;
  const r = renderer as unknown as { _getShadowNodes?(m: THREE.NodeMaterial): Asked }, whole = r._getShadowNodes, held = new WeakMap<THREE.Material, Asked>();
  if (!whole) return console.warn('this three.js has no _getShadowNodes: shadows are drawn with whole materials');
  r._getShadowNodes = function (m) {
    if (!known.has(m) || m.alphaTest > 0 || (m as { map?: unknown }).map) return whole.call(this, m);
    let k = held.get(m);
    if (!k || k.version !== m.version) {
      const own = m as { maskShadowNode?: N; castShadowPositionNode?: N };
      held.set(m, (k = { version: m.version, colorNode: black(own.maskShadowNode ?? maskOf(m)), depthNode: m.depthNode ?? null, positionNode: own.castShadowPositionNode ?? m.positionNode ?? null }));
    }
    return k;
  };
}

/** Everything in here stays where it is. three.js works out anew each frame where each thing of a scene stands, moved or not, and the houses of
 *  a city are four thousand pieces for their shadows alone (Times Square: a twelfth of the page's part of a frame). Here it is done again only
 *  when the whole is moved, or something is added or taken away. */
export function stands<G extends THREE.Object3D>(group: G): G {
  const was = new THREE.Matrix4(), now = new THREE.Matrix4();
  let n = -1;
  group.updateMatrixWorld = function () {
    // (three.js always asks by force: the scene above has a place too, and that is set anew each time)
    if (this.matrixAutoUpdate) this.updateMatrix();
    now.copy(this.matrix);
    if (this.parent) now.premultiply(this.parent.matrixWorld);
    if (n === this.children.length && now.equals(was)) return;
    n = this.children.length;
    was.copy(now);
    THREE.Object3D.prototype.updateMatrixWorld.call(this, true);
  };
  return group;
}

const bare = new WeakSet<object>();
/** Nobody looks at this target's colour: it is neither fetched nor kept. three cannot do without one. */
export function onlyDepth<T extends THREE.RenderTarget>(t: T): T {
  bare.add(t);
  return t;
}

/** See `onlyDepth`. A chip that draws in tiles is spared a round trip to memory for every pass. */
export function dropColours(renderer: THREE.WebGPURenderer): void {
  const b = renderer.backend as unknown as { isWebGPUBackend?: boolean; _getRenderPassDescriptor?(c: { renderTarget: object | null }, ...a: unknown[]): { colorAttachments: object[] } }, whole = b._getRenderPassDescriptor;
  if (FULL || !b.isWebGPUBackend || !whole) return;
  const done = new WeakSet<object>();
  b._getRenderPassDescriptor = function (c, ...a) {
    const d = whole.call(this, c, ...a);
    if (c.renderTarget && bare.has(c.renderTarget)) for (const q of d.colorAttachments) if (!done.has(q)) {
      done.add(q);
      for (const [k, v] of [['loadOp', 'clear'], ['storeOp', 'discard']]) Object.defineProperty(q, k, { get: () => v, set: () => undefined, enumerable: true });
    }
    return d;
  };
}

/** Lists that change now and then (which trees, which signs, which passers-by) are marked DynamicDrawUsage, and three sends such a list to the graphics card
 *  again, all of it, in every pass that draws from it, changed or not: 11 megabytes a frame in Times Square. Here it is sent when it has changed, which whoever
 *  changes it has to say anyway (`needsUpdate`), and then only the stretch that has. `?lists=always` as three does it. */
export function sendOnce(renderer: THREE.WebGPURenderer): void {
  type Lists = { get(a: object): { version?: number }; update(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, type: number): void };
  const lists = (renderer as unknown as { _attributes?: Lists })._attributes, update = lists?.update;
  if (new URLSearchParams(location.search).get('lists') === 'always') return;
  if (!lists || !update) return console.warn('this three.js keeps its lists elsewhere: they are sent in every pass');
  lists.update = function (a, type) {
    const had = lists.get(a).version, b = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : a as THREE.BufferAttribute;
    if (had !== undefined && had >= b.version) return;
    // changed twice since it was last sent: the stretch that is named is only the last one's
    if (had !== undefined && had + 1 < b.version) b.clearUpdateRanges();
    update.call(this, a, type);
  };
}

/** One material throws everybody's shadow, and three.js counts it as changed each time it goes from a caster with a cut-out to one without (`alphaTest`). So
 *  whoever came next had to spell out what its shader depends on, from all of its material and its shape: 89 of 481 things in every frame of a ride along
 *  the Thames, to find each time that nothing had changed. Here the version it is known by is that of the caster's own material, which does say when it
 *  has changed, or that it is another one. `?casters=full` as three does it. */
export function steadyCasters(renderer: THREE.WebGPURenderer): void {
  type Get = (o: THREE.Object3D, m: THREE.Material, ...rest: unknown[]) => unknown;
  const r = renderer as unknown as { _objects?: { get?: Get }; _currentSourceMaterial?: THREE.Material | null }, O = r._objects, get = O?.get;
  if (FULL || !O || !get || !('_currentSourceMaterial' in r)) return;
  O.get = function (o, m, ...rest) {
    const from = r._currentSourceMaterial;
    if (from && (m as { isShadowPassMaterial?: boolean }).isShadowPassMaterial) (m as { version: number }).version = (from as unknown as { id: number }).id * 1048576 + from.version;
    return get.call(this, o, m, ...rest);
  };
}

const plain = new WeakMap<THREE.Material, THREE.Material>();
/** Draw something of which only the depth is wanted: what is solid without its paint, what leaves no depth not at all. `strictly` nothing but what is solid. */
export function depthOnly(renderer: THREE.WebGPURenderer, draw: () => void, strictly = false): void {
  if (FULL && !strictly) return draw();
  const old = renderer.getRenderObjectFunction();
  type Rest = [group: unknown, lights: unknown, clipping: unknown, pass: unknown];
  renderer.setRenderObjectFunction(((o: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera, shape: THREE.BufferGeometry, m: THREE.NodeMaterial, ...rest: Rest) => {
    if (!m.depthWrite) return;
    let p: THREE.Material | undefined = m;
    if (known.has(m) && !(m.alphaTest > 0) && !(m as { map?: unknown }).map) {
      p = plain.get(m);
      if (!p) {
        const b = new THREE.MeshBasicNodeMaterial({ side: m.side, fog: false, toneMapped: false });
        b.positionNode = m.positionNode;
        b.colorNode = vec4(0, 0, 0, 1);
        b.maskNode = maskOf(m);
        plain.set(m, (p = b));
      }
    } else if (strictly) return;
    (renderer as unknown as { renderObject(...a: unknown[]): void }).renderObject(o, scene, camera, shape, p, ...rest);
  }) as never);
  try { draw(); } finally { renderer.setRenderObjectFunction(old); }
}
