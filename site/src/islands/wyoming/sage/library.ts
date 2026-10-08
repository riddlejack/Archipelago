// The library: every distinct plant the flat is made of, grown once at load in short slices on the main thread, and
// packed into three textures the vertex shaders read their geometry from:
//   blades   half-float RGBA, ROW_SLOTS blades to a row at three texels each; a plant owns whole rows
//   wood     the same layout for wood segments
//   feet     RGBA8, one FOOT x FOOT tile per plant: its crown from above in three layers of height (the ground shade)
// A placed bush is then one small instance record (index.ts) that names its plant's first row, and a draw is
// "this many blades of whatever plant each instance names": 56 plants at any level of detail in a handful of draws.
import * as THREE from 'three/webgpu';
import { grow, specs } from './grow';
import { BLADE_FLOATS, FOOT, WOOD_FLOATS, type PlantParams, type Species } from './types';

/** blades (or wood segments) to a texture row; three texels each */
export const ROW_SLOTS = 682;
const TEX_W = ROW_SLOTS * 3;
/** feet tiles across the atlas */
export const FOOT_COLS = 8;

export interface PlantInfo {
  params: PlantParams;
  radius: number;
  top: number;
  bladeCount: number;
  /** first row in the blade texture */
  row: number;
  woodCount: number;
  woodRow: number;
  /** thickest first: woodRadii[i] is segment i's larger radius */
  woodRadii: Float32Array;
  footHalf: number;
  /** tile in the feet atlas */
  tile: number;
}

export interface Library {
  plants: PlantInfo[];
  /** indices into plants by species, each sorted by radius */
  sage: number[];
  rabbitbrush: number[];
  grass: number[];
  blades: THREE.DataTexture;
  wood: THREE.DataTexture;
  feet: THREE.DataTexture;
  feetRows: number;
  /** milliseconds of work to grow and pack it (the wall time is longer: the work is sliced) */
  growMs: number;
  wallMs: number;
  /** bytes held: the three textures' data (kept on the CPU by three and once more on the GPU) */
  bytes: number;
  dispose(): void;
}

const pause = (): Promise<void> => new Promise((done) => {
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); done(); };
  ch.port2.postMessage(0);
});

/**
 * Grow and pack the library. The work is cut into slices of about `slice` milliseconds with the event loop let
 * through between them, so a page stays live while it loads (one plant is the smallest unit: 5 to 25 ms).
 */
export async function buildLibrary(seed: number, slice = 8): Promise<Library> {
  const t0 = performance.now();
  let work = 0, mark = performance.now();
  const yieldIfDue = async () => {
    const now = performance.now();
    if (now - mark < slice) return;
    work += now - mark;
    await pause();
    mark = performance.now();
  };
  const list = specs(seed);
  const toHalf = THREE.DataUtils.toHalfFloat;
  const plants: PlantInfo[] = [];
  const bladeRows: Uint16Array[] = [], woodRows: Uint16Array[] = [];
  let row = 0, woodRow = 0;
  const feetRows = Math.ceil(list.length / FOOT_COLS);
  const feet = new Uint8Array(FOOT_COLS * FOOT * feetRows * FOOT * 4);
  const pack = (src: Float32Array, count: number, floats: number): { rows: number; data: Uint16Array } => {
    const rows = Math.max(1, Math.ceil(count / ROW_SLOTS));
    const data = new Uint16Array(rows * TEX_W * 4);
    for (let i = 0, n = count * floats; i < n; i++) data[i] = toHalf(src[i]);
    return { rows, data };
  };
  for (let i = 0; i < list.length; i++) {
    const p = grow(list[i]);
    await yieldIfDue();
    const b = pack(p.blades, p.bladeCount, BLADE_FLOATS);
    const w = pack(p.wood, p.woodCount, WOOD_FLOATS);
    bladeRows.push(b.data); woodRows.push(w.data);
    const tx = (i % FOOT_COLS) * FOOT, ty = Math.floor(i / FOOT_COLS) * FOOT;
    for (let y = 0; y < FOOT; y++) feet.set(p.footprint.subarray(y * FOOT * 4, (y + 1) * FOOT * 4), ((ty + y) * FOOT_COLS * FOOT + tx) * 4);
    plants.push({ params: p.params, radius: p.radius, top: p.top, bladeCount: p.bladeCount, row, woodCount: p.woodCount, woodRow, woodRadii: p.woodRadii, footHalf: p.footHalf, tile: i });
    row += b.rows; woodRow += w.rows;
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
  const feetTex = new THREE.DataTexture(feet, FOOT_COLS * FOOT, feetRows * FOOT, THREE.RGBAFormat, THREE.UnsignedByteType);
  feetTex.minFilter = feetTex.magFilter = THREE.LinearFilter; feetTex.generateMipmaps = false; feetTex.colorSpace = THREE.NoColorSpace; feetTex.flipY = false;
  feetTex.needsUpdate = true;
  const of = (s: Species) => plants.map((p, i) => (p.params.species === s ? i : -1)).filter((i) => i >= 0).sort((a, b) => plants[a].radius - plants[b].radius);
  work += performance.now() - mark;
  return {
    plants, sage: of('sage'), rabbitbrush: of('rabbitbrush'), grass: of('grass'), blades, wood, feet: feetTex, feetRows,
    growMs: work, wallMs: performance.now() - t0,
    bytes: (blades.image.data as Uint16Array).byteLength + (wood.image.data as Uint16Array).byteLength + feet.byteLength,
    dispose() { blades.dispose(); wood.dispose(); feetTex.dispose(); },
  };
}
