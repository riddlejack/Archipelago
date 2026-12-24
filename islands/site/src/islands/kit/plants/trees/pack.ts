// The trees' library (a TreeLibrarySpec, species.ts) grown and packed, free of three.js's renderer (library.ts makes the textures): run in a worker at
// load (worker.ts), or on the main thread in slices where no worker can be made. The same code either way, so the trees
// are the same to the bit. (The leaf atlas is drawn on an OffscreenCanvas in either.)
import { toHalfFloat } from 'three/src/extras/DataUtils.js';
import { drawAtlas } from './atlas';
import { farClumps } from './clumps';
import { BLADE_FLOATS, SHL, SHW, WOOD_FLOATS, grow, type TreeParams } from './grow';
import { treeParams, type TreeLibrarySpec } from './species';

export const ROW_SLOTS = 682;
export const TEX_W = ROW_SLOTS * 3;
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
  /** the crown top's offset from the foot (x, z metres) and the crown's radius about its own middle (grow.ts) */
  lean: [number, number];
  crown: number;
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

/** The grown library before it is made textures. */
export interface Packed {
  trees: TreeInfo[];
  blades: Uint16Array;
  bladeRows: number;
  wood: Uint16Array;
  woodRows: number;
  shade: Uint8Array;
  shadeRows: number;
  atlas: { data: Uint8Array; width: number; height: number } | null;
  cot: number;
  growMs: number;
}

/** One tree grown and packed; its rows are set when joined. */
export interface GrownTree {
  index: number;
  info: TreeInfo;
  blades: Uint16Array;
  bladeRows: number;
  far: Uint16Array | null;
  farRows: number;
  wood: Uint16Array;
  woodRows: number;
  shadow: Uint8Array;
}

/** The trees whose index is k modulo `of` (a worker's share), grown and packed; k = -1: the leaf atlas alone (drawn
 *  where the library has broadleaf sprays); k = 0 of 1: every tree and the atlas. Trees in treeParams' order. */
export async function growPart(spec: TreeLibrarySpec, cot: number, far: boolean, k = 0, of = 1, pause?: () => Promise<void>, slice = 8): Promise<{ trees: GrownTree[]; atlas: Packed['atlas']; ms: number }> {
  let work = 0, mark = performance.now();
  const yieldIfDue = async () => {
    if (!pause) return;
    const now = performance.now();
    if (now - mark < slice) return;
    work += now - mark;
    await pause();
    mark = performance.now();
  };
  const list: TreeParams[] = treeParams(spec);
  const pack = (src: Float32Array, count: number, floats: number): { rows: number; data: Uint16Array } => {
    const rows = Math.max(1, Math.ceil(count / ROW_SLOTS));
    const data = new Uint16Array(rows * TEX_W * 4);
    for (let i = 0, n = count * floats; i < n; i++) data[i] = toHalfFloat(src[i]);
    return { rows, data };
  };
  const out: GrownTree[] = [];
  for (let i = k; k >= 0 && i < list.length; i += of) {
    const p = grow(list[i], cot);
    await yieldIfDue();
    const b = pack(p.blades, p.bladeCount, BLADE_FLOATS);
    const w = pack(p.wood, p.woodCount, WOOD_FLOATS);
    const clumped = far ? farClumps(p) : { blades: new Float32Array(0), count: 0, at: 0 };
    const fb = clumped.count ? pack(clumped.blades, clumped.count, BLADE_FLOATS) : null;
    out.push({
      index: i, blades: b.data, bladeRows: b.rows, far: fb ? fb.data : null, farRows: fb ? fb.rows : 0, wood: w.data, woodRows: w.rows, shadow: p.shadow.slice(0, SHW * SHL),
      info: { params: p.params, radius: p.radius, top: p.top, bladeCount: p.bladeCount, row: 0, woodCount: p.woodCount, woodRow: 0, woodRadii: p.woodRadii, tile: i, shadeHalf: p.shadeHalf, shadeLong: p.shadeLong, lean: p.lean, crown: p.crown, farRow: 0, farCount: clumped.count, farAt: clumped.at },
    });
    await yieldIfDue();
  }
  const atlas = (k === -1 || of === 1) && list.some((p) => p.kind === 'cottonwood' || p.kind === 'willow') ? drawAtlas(spec.seed) : null;
  work += performance.now() - mark;
  return { trees: out, atlas, ms: work };
}

/** The library from its trees (every index once, any order): rows in index order, the shadow atlas. */
export function joinTrees(spec: TreeLibrarySpec, cot: number, grown: GrownTree[], atlas: Packed['atlas'], ms: number): Packed {
  const all = [...grown].sort((a, b) => a.index - b.index);
  const n = spec.entries.reduce((s, e) => s + e.count, 0);
  if (all.length !== n || all.some((g, i) => g.index !== i)) throw new Error('trees library: trees missing');
  const shadeRows = Math.ceil(n / SHADE_COLS);
  const shade = new Uint8Array(SHADE_COLS * SHW * shadeRows * SHL * 4);
  const bladeParts: Uint16Array[] = [], woodParts: Uint16Array[] = [];
  let row = 0, woodRow = 0;
  for (const g of all) {
    g.info.row = row; g.info.woodRow = woodRow; g.info.farRow = row + g.bladeRows;
    bladeParts.push(g.blades); if (g.far) bladeParts.push(g.far); woodParts.push(g.wood);
    row += g.bladeRows + g.farRows; woodRow += g.woodRows;
    const i = g.index, tx = (i % SHADE_COLS) * SHW, ty = Math.floor(i / SHADE_COLS) * SHL;
    for (let y = 0; y < SHL; y++) for (let x = 0; x < SHW; x++) {
      const o = ((ty + y) * SHADE_COLS * SHW + tx + x) * 4, v = g.shadow[y * SHW + x];
      shade[o] = shade[o + 1] = shade[o + 2] = v; shade[o + 3] = 255;
    }
  }
  const join = (parts: Uint16Array[], rows: number): Uint16Array => {
    const data = new Uint16Array(rows * TEX_W * 4);
    let o = 0;
    for (const p of parts) { data.set(p, o); o += p.length; }
    return data;
  };
  return { trees: all.map((g) => g.info), blades: join(bladeParts, row), bladeRows: row, wood: join(woodParts, woodRow), woodRows: woodRow, shade, shadeRows, atlas, cot, growMs: ms };
}

/** Grow and pack the whole library on this thread (`pause`, if given, is awaited between trees when `slice` ms have gone). */
export async function growPacked(spec: TreeLibrarySpec, cot: number, far: boolean, pause?: () => Promise<void>, slice = 8): Promise<Packed> {
  const { trees, atlas, ms } = await growPart(spec, cot, far, 0, 1, pause, slice);
  return joinTrees(spec, cot, trees, atlas, ms);
}
