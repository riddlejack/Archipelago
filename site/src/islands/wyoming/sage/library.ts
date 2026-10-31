// The library: every distinct plant the flat is made of, grown once at load and packed into three textures the
// vertex shaders read their geometry from:
//   blades   half-float RGBA, ROW_SLOTS blades to a row at three texels each; a plant owns whole rows
//   wood     the same layout for wood segments
//   feet     RGBA8, one FOOT x FOOT tile per plant: its crown from above in three layers of height (the ground shade)
// A placed bush is then one small instance record (index.ts) that names its plant's first row, and a draw is
// "this many blades of whatever plant each instance names": 56 plants at any level of detail in a handful of draws.
// THE LOAD (round three, builder L: the room appearing piece by piece). The growing (pack.ts, about a second of script) runs
// in a worker (worker.ts), so it costs the page's main thread nothing and runs beside the island's ground; a cut may
// start it before it makes the sage (warmLibrary), and createSage then takes the library already growing. Where no
// worker can be made it grows on the main thread in short slices, as before. The plants are the same to the bit.
import * as THREE from 'three/webgpu';
import { FOOT_COLS, TEX_W, growPacked, joinPlants, type GrownPlant, type Packed } from './pack';
import { FOOT, type Species } from './types';

export { FOOT_COLS, ROW_SLOTS, type PlantInfo } from './pack';
import type { PlantInfo } from './pack';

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
  /** milliseconds of work to grow and pack it (the slowest worker's, or sliced on the main thread), and from asking to having it */
  growMs: number;
  wallMs: number;
  /** bytes held: the three textures' data (kept on the CPU by three and once more on the GPU) */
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

/** A job for the sage's worker (worker.ts): its answer, or null where no worker can be made (the caller then works on the main thread). */
export function inWorker<T>(message: unknown, transfer: Transferable[] = []): Promise<T> | null {
  if (typeof Worker === 'undefined') return null;
  let w: Worker;
  try {
    w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  return new Promise<T>((resolve, reject) => {
    w.onmessage = (e: MessageEvent) => {
      w.terminate();
      if (e.data && e.data.error) reject(new Error(e.data.error));
      else resolve(e.data as T);
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'sage worker failed')); };
    w.postMessage(message, transfer);
  });
}

function texturesOf(p: Packed, t0: number, where: 'worker' | 'main'): Library {
  const tex = (data: Uint16Array, rows: number): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, TEX_W, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.flipY = false;
    t.needsUpdate = true;
    return t;
  };
  const blades = tex(p.blades, p.bladeRows), wood = tex(p.wood, p.woodRows);
  const feetTex = new THREE.DataTexture(p.feet, FOOT_COLS * FOOT, p.feetRows * FOOT, THREE.RGBAFormat, THREE.UnsignedByteType);
  feetTex.minFilter = feetTex.magFilter = THREE.LinearFilter; feetTex.generateMipmaps = false; feetTex.colorSpace = THREE.NoColorSpace; feetTex.flipY = false;
  feetTex.needsUpdate = true;
  const plants = p.plants;
  const of = (s: Species) => plants.map((q, i) => (q.params.species === s ? i : -1)).filter((i) => i >= 0).sort((a, b) => plants[a].radius - plants[b].radius);
  return {
    plants, sage: of('sage'), rabbitbrush: of('rabbitbrush'), grass: of('grass'), blades, wood, feet: feetTex, feetRows: p.feetRows,
    growMs: p.growMs, wallMs: performance.now() - t0, where,
    bytes: p.blades.byteLength + p.wood.byteLength + p.feet.byteLength,
    dispose() { blades.dispose(); wood.dispose(); feetTex.dispose(); },
  };
}

/** libraries begun ahead of the sage that will use them (warmLibrary), by seed */
const warm = new Map<number, Promise<Library>>();

/** Begin growing the seed's library now (in a worker), for the createSage that comes later to take. */
export function warmLibrary(seed: number): void {
  if (!warm.has(seed)) warm.set(seed, grown(seed));
}

/** workers the library is grown across (its plants dealt round them) */
const PARTS = 3;

function grown(seed: number): Promise<Library> {
  const t0 = performance.now();
  const main = () => growPacked(seed, pause).then((p) => texturesOf(p, t0, 'main'));
  const jobs: Promise<{ plants: GrownPlant[]; ms: number }>[] = [];
  for (let k = 0; k < PARTS; k++) {
    const j = inWorker<{ plants: GrownPlant[]; ms: number }>({ job: 'library', seed, k, of: PARTS });
    if (!j) return main();
    jobs.push(j);
  }
  return Promise.all(jobs).then((parts) => texturesOf(joinPlants(seed, parts.flatMap((p) => p.plants), Math.max(...parts.map((p) => p.ms))), t0, 'worker'), main);
}

/**
 * The seed's library: the one warmLibrary began, if any (taken: a second sage grows its own), else grown now.
 * (`slice` is kept for the callers' sake; a worker needs none.)
 */
export function buildLibrary(seed: number, _slice = 8): Promise<Library> {
  const w = warm.get(seed);
  if (w) {
    warm.delete(seed);
    return w;
  }
  return grown(seed);
}
