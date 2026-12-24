// The library: every distinct tree the forest is made of (24 conifers, 12 aspens), grown once at load (in a worker:
// pack.ts, worker.ts; on the main thread in short slices where no worker can be made) and packed into three textures
// the vertex shaders read their geometry from:
//   blades   half-float RGBA, ROW_SLOTS blades to a row at three texels each; a tree owns whole rows
//   wood     the same layout for wood segments
//   shadows  R8-in-RGBA, one SHW x SHL tile per tree: its shadow on level ground (grow.ts)
// A placed tree is then one small instance record (index.ts) that names its tree's first row.
// Two sets: 'hill' (the night-one forest: conifers of three habits and aspen) and 'grove' (the sage flat by Spread
// Creek: narrowleaf cottonwood, spruce, willow; grow.ts groveSpecs). The grove's library also carries the leaf
// atlas its sprays are cut from (atlas.ts) and the bark scan its trunks wear (bark/, Poly Haven bark_willow_02, CC0).
import * as THREE from 'three/webgpu';
import { loadTexture } from '../../textures';
import { SHL, SHW } from './grow';
import { SHADE_COLS, TEX_W, growPacked, joinTrees, type GrownTree, type Packed, type TreeSet } from './pack';

export { HAND_FROM } from './clumps';
export { ROW_SLOTS, SHADE_COLS, type TreeSet } from './pack';

export type { TreeInfo } from './pack';
import type { TreeInfo } from './pack';

export interface Library {
  trees: TreeInfo[];
  /** indices into trees by kind, each sorted by height */
  conifers: number[];
  aspens: number[];
  cottonwoods: number[];
  willows: number[];
  /** the leaf sprays (atlas.ts), sRGB with mips; null for the hill's set */
  atlas: THREE.DataTexture | null;
  /** the bark scan: colour (sRGB) and normal (OpenGL convention), repeating */
  bark: { diff: THREE.Texture; nor: THREE.Texture };
  blades: THREE.DataTexture;
  wood: THREE.DataTexture;
  shadows: THREE.DataTexture;
  shadeRows: number;
  /** the cotangent of the sun's height the shadows were laid for */
  cot: number;
  growMs: number;
  wallMs: number;
  bytes: number;
  /** where it grew */
  where: 'worker' | 'main';
  dispose(): void;
}

const pause = (): Promise<void> => new Promise((done) => {
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); done(); };
  ch.port2.postMessage(0);
});

type Part = { trees: GrownTree[]; atlas: Packed['atlas']; ms: number };
/** workers the library is grown across (its trees dealt round them) */
const PARTS = 3;

/** one share of the library in a worker (worker.ts), or null where no worker can be made */
function inWorker(seed: number, cot: number, set: TreeSet, far: boolean, k: number, of: number): Promise<Part> | null {
  if (typeof Worker === 'undefined') return null;
  let w: Worker;
  try {
    w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  return new Promise<Part>((resolve, reject) => {
    w.onmessage = (e: MessageEvent) => {
      w.terminate();
      if (e.data && e.data.error) reject(new Error(e.data.error));
      else resolve(e.data as Part);
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'trees worker failed')); };
    w.postMessage({ seed, cot, set, far, k, of });
  });
}

const key = (seed: number, cot: number, set: TreeSet, far: boolean): string => `${seed}|${cot}|${set}|${far}`;
/** libraries begun ahead of the trees that will use them (warmLibrary) */
const warm = new Map<string, Promise<Library>>();

/** Begin growing a library now (in a worker), for the createTrees with the same seed, sun, set and far level to take. */
export function warmLibrary(seed: number, cot: number, set: TreeSet = 'hill', far = false): void {
  const k = key(seed, cot, set, far);
  if (!warm.has(k)) warm.set(k, grown(seed, cot, set, far));
}

function grown(seed: number, cot: number, set: TreeSet, far: boolean): Promise<Library> {
  const t0 = performance.now();
  // the bark's maps decode off the main thread (the core's loadTexture) while the trees grow; the library resolves
  // only once they are in, so createTrees' `ready` is the trees fully dressed (the cuts hold the first frame on it)
  const barkMaps = Promise.all([
    loadTexture(new URL('./bark/willow-02-diff.webp', import.meta.url).href, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }),
    loadTexture(new URL('./bark/willow-02-nor.webp', import.meta.url).href, { colorSpace: THREE.NoColorSpace, anisotropy: 8 }),
  ]);
  const main = () => growPacked(seed, cot, set, far, pause).then((p) => ({ p, where: 'main' as const }));
  // the trees dealt round PARTS workers, and the leaf atlas drawn in one more
  const jobs: Promise<Part>[] = [];
  for (let k = -1; k < PARTS; k++) {
    const j = inWorker(seed, cot, set, far, k, PARTS);
    if (!j) break;
    jobs.push(j);
  }
  const packed = jobs.length === PARTS + 1
    ? Promise.all(jobs).then((parts) => ({ p: joinTrees(seed, cot, set, parts.flatMap((q) => q.trees), parts[0].atlas, Math.max(...parts.map((q) => q.ms))), where: 'worker' as const }), main)
    : main();
  return Promise.all([packed, barkMaps]).then(([{ p, where }, [diff, nor]]) => texturesOf(p, { diff, nor }, t0, where));
}

function texturesOf(p: Packed, bark: { diff: THREE.Texture; nor: THREE.Texture }, t0: number, where: 'worker' | 'main'): Library {
  const tex = (data: Uint16Array, rows: number): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, TEX_W, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.flipY = false;
    t.needsUpdate = true;
    return t;
  };
  const blades = tex(p.blades, p.bladeRows), wood = tex(p.wood, p.woodRows);
  const shadows = new THREE.DataTexture(p.shade, SHADE_COLS * SHW, p.shadeRows * SHL, THREE.RGBAFormat, THREE.UnsignedByteType);
  shadows.minFilter = shadows.magFilter = THREE.LinearFilter; shadows.generateMipmaps = false; shadows.colorSpace = THREE.NoColorSpace; shadows.flipY = false;
  shadows.needsUpdate = true;
  const trees = p.trees;
  const of = (k: string) => trees.map((q, i) => (q.params.kind === k ? i : -1)).filter((i) => i >= 0).sort((a, b) => trees[a].params.height - trees[b].params.height);
  let atlas: THREE.DataTexture | null = null;
  if (p.atlas) {
    atlas = new THREE.DataTexture(p.atlas.data, p.atlas.width, p.atlas.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.flipY = false;
    atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 4;
    atlas.needsUpdate = true;
  }
  return {
    trees, conifers: of('conifer'), aspens: of('aspen'), cottonwoods: of('cottonwood'), willows: of('willow'), blades, wood, shadows, shadeRows: p.shadeRows, cot: p.cot, atlas, bark,
    growMs: p.growMs, wallMs: performance.now() - t0, where,
    bytes: p.blades.byteLength + p.wood.byteLength + p.shade.byteLength + (p.atlas ? p.atlas.data.byteLength : 0),
    dispose() { blades.dispose(); wood.dispose(); shadows.dispose(); atlas?.dispose(); bark.diff.dispose(); bark.nor.dispose(); },
  };
}

/** The library: the one warmLibrary began for these arguments, if any (taken), else grown now. (`slice` is kept for the callers' sake.) */
export function buildLibrary(seed: number, cot: number, _slice = 8, set: TreeSet = 'hill', far = false): Promise<Library> {
  const k = key(seed, cot, set, far);
  const w = warm.get(k);
  if (w) {
    warm.delete(k);
    return w;
  }
  return grown(seed, cot, set, far);
}
