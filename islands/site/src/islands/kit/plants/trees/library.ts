// The library: every distinct tree the forest is made of (a TreeLibrarySpec: entries of species, species.ts), grown
// once at load (in workers: pack.ts, worker.ts; on the main thread in short slices where no worker can be made) and
// packed into textures the vertex shaders read (wyoming/trees library.ts, keyed by its spec rather than a seed and a
// set, and with the palette):
//   blades   half-float RGBA, ROW_SLOTS blades to a row at three texels each; a tree owns whole rows
//   wood     the same layout for wood segments
//   shadows  R8-in-RGBA, one SHW x SHL tile per tree: its shadow on level ground (grow.ts)
//   palette  RGBA32F, one row per species: its colours per kind of blade and wood, its cut (species.ts treePaletteData)
// The trees are laid species by species (species.ts treeParams), so a species' blade rows (and wood rows) are one
// run: a material finds the species of an instance from the first row it names (materials.ts groupOf).
// A library with cottonwood or willow also carries the leaf atlas their sprays are cut from (atlas.ts); every one
// carries the bark scan the tubes wear (bark/, Poly Haven bark_willow_02, CC0).
import * as THREE from 'three/webgpu';
import { loadTexture } from '../../../textures';
import { SHL, SHW, type Kind } from './grow';
import { SHADE_COLS, TEX_W, growPacked, joinTrees, type GrownTree, type Packed } from './pack';
import { PAL_W, speciesOf, treePaletteData, type TreeLibrarySpec, type TreeSpecies } from './species';

export { HAND_FROM } from './clumps';
export { ROW_SLOTS, SHADE_COLS } from './pack';

export type { TreeInfo } from './pack';
import type { TreeInfo } from './pack';

export interface Library {
  spec: TreeLibrarySpec;
  trees: TreeInfo[];
  /** the library's species in palette order (a species' palette row is its index here) */
  species: TreeSpecies[];
  /** indices into trees by species name, each sorted by height */
  byName: Map<string, number[]>;
  /** indices into trees by body plan, each sorted by height */
  byKind: Record<Kind, number[]>;
  /** per species: its first blade row and its first wood row (the runs materials.ts groupOf reads), and its tree count */
  groupRow0: number[];
  groupWoodRow0: number[];
  groupCount: number[];
  /** the leaf sprays (atlas.ts), sRGB with mips; null where no tree has sprays */
  atlas: THREE.DataTexture | null;
  /** the bark scan: colour (sRGB) and normal (OpenGL convention), repeating */
  bark: { diff: THREE.Texture; nor: THREE.Texture };
  blades: THREE.DataTexture;
  wood: THREE.DataTexture;
  shadows: THREE.DataTexture;
  palette: THREE.DataTexture;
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
function inWorker(spec: TreeLibrarySpec, cot: number, far: boolean, k: number, of: number): Promise<Part> | null {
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
    w.postMessage({ spec, cot, far, k, of });
  });
}

/** a library's key: two equal specs at the same sun and far level grow the same trees */
export const libraryKey = (spec: TreeLibrarySpec, cot: number, far: boolean): string => `${JSON.stringify(spec)}|${cot}|${far}`;
/** libraries begun ahead of the trees that will use them (warmLibrary) */
const warm = new Map<string, Promise<Library>>();

/** Begin growing a library now (in workers), for the createTrees with the same spec, sun and far level to take. */
export function warmLibrary(spec: TreeLibrarySpec, cot: number, far = true): void {
  const k = libraryKey(spec, cot, far);
  if (!warm.has(k)) warm.set(k, grown(spec, cot, far));
}

function grown(spec: TreeLibrarySpec, cot: number, far: boolean): Promise<Library> {
  const t0 = performance.now();
  // the bark's maps decode off the main thread (the core's loadTexture) while the trees grow; the library resolves
  // only once they are in, so createTrees' `ready` is the trees fully dressed
  const barkMaps = Promise.all([
    loadTexture(new URL('./bark/willow-02-diff.webp', import.meta.url).href, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }),
    loadTexture(new URL('./bark/willow-02-nor.webp', import.meta.url).href, { colorSpace: THREE.NoColorSpace, anisotropy: 8 }),
  ]);
  const main = () => growPacked(spec, cot, far, pause).then((p) => ({ p, where: 'main' as const }));
  // the trees dealt round PARTS workers, and the leaf atlas drawn in one more
  const jobs: Promise<Part>[] = [];
  for (let k = -1; k < PARTS; k++) {
    const j = inWorker(spec, cot, far, k, PARTS);
    if (!j) break;
    jobs.push(j);
  }
  const packed = jobs.length === PARTS + 1
    ? Promise.all(jobs).then((parts) => ({ p: joinTrees(spec, cot, parts.flatMap((q) => q.trees), parts[0].atlas, Math.max(...parts.map((q) => q.ms))), where: 'worker' as const }), main)
    : main();
  return Promise.all([packed, barkMaps]).then(([{ p, where }, [diff, nor]]) => texturesOf(spec, p, { diff, nor }, t0, where));
}

function texturesOf(spec: TreeLibrarySpec, p: Packed, bark: { diff: THREE.Texture; nor: THREE.Texture }, t0: number, where: 'worker' | 'main'): Library {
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
  const species = speciesOf(spec);
  const pal = treePaletteData(species);
  const palette = new THREE.DataTexture(pal, PAL_W, Math.max(1, species.length), THREE.RGBAFormat, THREE.FloatType);
  palette.minFilter = palette.magFilter = THREE.NearestFilter; palette.generateMipmaps = false; palette.colorSpace = THREE.NoColorSpace; palette.flipY = false;
  palette.needsUpdate = true;
  const trees = p.trees;
  const sorted = (ok: (q: TreeInfo) => boolean) => trees.map((q, i) => (ok(q) ? i : -1)).filter((i) => i >= 0).sort((a, b) => trees[a].params.height - trees[b].params.height);
  const kinds: Kind[] = ['conifer', 'aspen', 'cottonwood', 'willow', 'open'];
  const byKind = Object.fromEntries(kinds.map((k) => [k, sorted((q) => q.params.kind === k)])) as Record<Kind, number[]>;
  const byName = new Map(species.map((s) => [s.name, sorted((q) => q.params.species.name === s.name)] as [string, number[]]));
  const firstOf = (key: 'row' | 'woodRow') => species.map((_, g) => { const ix = trees.filter((q) => q.params.group === g); return ix.length ? Math.min(...ix.map((q) => q[key])) : 0; });
  let atlas: THREE.DataTexture | null = null;
  if (p.atlas) {
    atlas = new THREE.DataTexture(p.atlas.data, p.atlas.width, p.atlas.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.flipY = false;
    atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 4;
    atlas.needsUpdate = true;
  }
  return {
    spec, trees, species, byName, byKind, groupRow0: firstOf('row'), groupWoodRow0: firstOf('woodRow'), groupCount: species.map((_, g) => trees.filter((q) => q.params.group === g).length),
    blades, wood, shadows, palette, shadeRows: p.shadeRows, cot: p.cot, atlas, bark,
    growMs: p.growMs, wallMs: performance.now() - t0, where,
    bytes: p.blades.byteLength + p.wood.byteLength + p.shade.byteLength + pal.byteLength + (p.atlas ? p.atlas.data.byteLength : 0),
    dispose() { blades.dispose(); wood.dispose(); shadows.dispose(); palette.dispose(); atlas?.dispose(); bark.diff.dispose(); bark.nor.dispose(); },
  };
}

/** The library: the one warmLibrary began for these arguments, if any (taken), else grown now. (`slice` is kept for the callers' sake.) */
export function buildLibrary(spec: TreeLibrarySpec, cot: number, _slice = 8, far = true): Promise<Library> {
  const k = libraryKey(spec, cot, far);
  const w = warm.get(k);
  if (w) {
    warm.delete(k);
    return w;
  }
  return grown(spec, cot, far);
}
