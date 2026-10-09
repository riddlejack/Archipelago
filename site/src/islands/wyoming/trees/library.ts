// The library: every distinct tree the forest is made of (24 conifers, 12 aspens), grown once at load in short
// slices on the main thread and packed into three textures the vertex shaders read their geometry from:
//   blades   half-float RGBA, ROW_SLOTS blades to a row at three texels each; a tree owns whole rows
//   wood     the same layout for wood segments
//   shadows  R8-in-RGBA, one SHW x SHL tile per tree: its shadow on level ground (grow.ts)
// A placed tree is then one small instance record (index.ts) that names its tree's first row.
// Two sets: 'hill' (the night-one forest: conifers of three habits and aspen) and 'grove' (the sage flat by Spread
// Creek: narrowleaf cottonwood, spruce, willow; grow.ts groveSpecs). The grove's library also carries the leaf
// atlas its sprays are cut from (atlas.ts) and the bark scan its trunks wear (bark/, Poly Haven bark_willow_02, CC0).
import * as THREE from 'three/webgpu';
import { loadTexture } from '../../textures';
import { drawAtlas } from './atlas';
import { farClumps } from './clumps';
import { BLADE_FLOATS, SHL, SHW, WOOD_FLOATS, grow, groveSpecs, specs, type TreeParams } from './grow';

export { HAND_FROM } from './clumps';

export type TreeSet = 'hill' | 'grove';

export const ROW_SLOTS = 682;
const TEX_W = ROW_SLOTS * 3;
/** shadow tiles across the atlas */
export const SHADE_COLS = 8;

export interface TreeInfo {
  params: TreeParams;
  radius: number;
  top: number;
  bladeCount: number;
  row: number;
  woodCount: number;
  woodRow: number;
  woodRadii: Float32Array;
  tile: number;
  shadeHalf: number;
  shadeLong: number;
  /**
   * The far level (the grove's set; farClumps): the tree's foliage gathered into farCount clumps, each one blade
   * record the size of the twigs it gathers (a camera-facing card cut from a clump tile, or a needle spray), in the
   * same order rule as the blades (every prefix is the crown thinned evenly), from row farRow of the blade texture.
   * farAt: the factor (index.ts's grow) at which a kept blade is drawn as large as a clump; the blades hand over to
   * the clumps as grow runs from HAND_FROM * farAt to farAt. 0 rows and 0 count where there is no far level.
   */
  farRow: number;
  farCount: number;
  farAt: number;
}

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
  dispose(): void;
}

const pause = (): Promise<void> => new Promise((done) => {
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); done(); };
  ch.port2.postMessage(0);
});

/** Grow and pack the library, in slices of about `slice` ms with the event loop let through (one tree is the unit: 5 to 40 ms). */
export async function buildLibrary(seed: number, cot: number, slice = 8, set: TreeSet = 'hill', far = false): Promise<Library> {
  const t0 = performance.now();
  let work = 0, mark = performance.now();
  const yieldIfDue = async () => {
    const now = performance.now();
    if (now - mark < slice) return;
    work += now - mark;
    await pause();
    mark = performance.now();
  };
  // the bark's maps decode off the main thread (the core's loadTexture) while the trees grow; the library resolves
  // only once they are in, so createTrees' `ready` is the trees fully dressed (the cuts hold the first frame on it)
  const barkMaps = Promise.all([
    loadTexture(new URL('./bark/willow-02-diff.webp', import.meta.url).href, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }),
    loadTexture(new URL('./bark/willow-02-nor.webp', import.meta.url).href, { colorSpace: THREE.NoColorSpace, anisotropy: 8 }),
  ]);
  const list = set === 'grove' ? groveSpecs(seed) : specs(seed);
  const toHalf = THREE.DataUtils.toHalfFloat;
  const trees: TreeInfo[] = [];
  const bladeRows: Uint16Array[] = [], woodRows: Uint16Array[] = [];
  let row = 0, woodRow = 0;
  const shadeRows = Math.ceil(list.length / SHADE_COLS);
  const shade = new Uint8Array(SHADE_COLS * SHW * shadeRows * SHL * 4);
  const pack = (src: Float32Array, count: number, floats: number): { rows: number; data: Uint16Array } => {
    const rows = Math.max(1, Math.ceil(count / ROW_SLOTS));
    const data = new Uint16Array(rows * TEX_W * 4);
    for (let i = 0, n = count * floats; i < n; i++) data[i] = toHalf(src[i]);
    return { rows, data };
  };
  for (let i = 0; i < list.length; i++) {
    const p = grow(list[i], cot);
    await yieldIfDue();
    const b = pack(p.blades, p.bladeCount, BLADE_FLOATS);
    const w = pack(p.wood, p.woodCount, WOOD_FLOATS);
    bladeRows.push(b.data); woodRows.push(w.data);
    const clumped = far ? farClumps(p) : { blades: new Float32Array(0), count: 0, at: 0 };
    const fb = clumped.count ? pack(clumped.blades, clumped.count, BLADE_FLOATS) : null;
    if (fb) bladeRows.push(fb.data);
    const tx = (i % SHADE_COLS) * SHW, ty = Math.floor(i / SHADE_COLS) * SHL;
    for (let y = 0; y < SHL; y++) for (let x = 0; x < SHW; x++) {
      const o = ((ty + y) * SHADE_COLS * SHW + tx + x) * 4, v = p.shadow[y * SHW + x];
      shade[o] = shade[o + 1] = shade[o + 2] = v; shade[o + 3] = 255;
    }
    trees.push({ params: p.params, radius: p.radius, top: p.top, bladeCount: p.bladeCount, row, woodCount: p.woodCount, woodRow, woodRadii: p.woodRadii, tile: i, shadeHalf: p.shadeHalf, shadeLong: p.shadeLong,
      farRow: row + b.rows, farCount: clumped.count, farAt: clumped.at });
    row += b.rows + (fb ? fb.rows : 0); woodRow += w.rows;
    await yieldIfDue();
  }
  const join = (parts: Uint16Array[], rows: number): THREE.DataTexture => {
    const data = new Uint16Array(rows * TEX_W * 4);
    let o = 0;
    for (const p of parts) { data.set(p, o); o += p.length; }
    const t = new THREE.DataTexture(data, TEX_W, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.flipY = false;
    t.needsUpdate = true;
    return t;
  };
  const blades = join(bladeRows, row), wood = join(woodRows, woodRow);
  const shadows = new THREE.DataTexture(shade, SHADE_COLS * SHW, shadeRows * SHL, THREE.RGBAFormat, THREE.UnsignedByteType);
  shadows.minFilter = shadows.magFilter = THREE.LinearFilter; shadows.generateMipmaps = false; shadows.colorSpace = THREE.NoColorSpace; shadows.flipY = false;
  shadows.needsUpdate = true;
  const of = (k: string) => trees.map((p, i) => (p.params.kind === k ? i : -1)).filter((i) => i >= 0).sort((a, b) => trees[a].params.height - trees[b].params.height);
  let atlas: THREE.DataTexture | null = null;
  if (list.some((p) => p.kind === 'cottonwood' || p.kind === 'willow')) {
    const a = drawAtlas(seed);
    atlas = new THREE.DataTexture(a.data, a.width, a.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.flipY = false;
    atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 4;
    atlas.needsUpdate = true;
  }
  work += performance.now() - mark;
  const [diff, nor] = await barkMaps;
  mark = performance.now();
  const bark = { diff, nor };
  work += performance.now() - mark;
  return {
    trees, conifers: of('conifer'), aspens: of('aspen'), cottonwoods: of('cottonwood'), willows: of('willow'), blades, wood, shadows, shadeRows, cot, atlas, bark,
    growMs: work, wallMs: performance.now() - t0,
    bytes: (blades.image.data as Uint16Array).byteLength + (wood.image.data as Uint16Array).byteLength + shade.byteLength + (atlas ? (atlas.image.data as Uint8Array).byteLength : 0),
    dispose() { blades.dispose(); wood.dispose(); shadows.dispose(); atlas?.dispose(); bark.diff.dispose(); bark.nor.dispose(); },
  };
}
