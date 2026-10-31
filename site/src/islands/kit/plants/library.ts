// The library: every distinct plant a cut is made of (a LibrarySpec: entries of species, species.ts), grown once at
// load and packed into textures the vertex shaders read their geometry from (wyoming/sage library.ts, keyed by its
// spec rather than a seed, and with the palette):
//   blades   half-float RGBA, ROW_SLOTS blades to a row at three texels each; a plant owns whole rows
//   wood     the same layout for wood segments
//   feet     RGBA8, one FOOT x FOOT tile per plant: its crown from above in three layers of height (the ground shade)
//   palette  RGBA32F, one row per entry: its colours per kind of blade and of wood, its cut (species.ts paletteData)
// The plants are laid entry by entry, so an entry's blade rows (and wood rows) are one run: a material finds the
// entry of an instance from the first row it names (materials.ts groupOf), and its colours in the palette.
// A placed bush is then one small instance record (index.ts) that names its plant's first row, and a draw is
// "this many blades of whatever plant each instance names": every plant at any level of detail in a handful of draws.
// THE LOAD (round three, builder L: the room appearing piece by piece). The growing (pack.ts, about a second of script) runs
// in a worker (worker.ts), so it costs the page's main thread nothing and runs beside the island's ground; a cut may
// start it before it makes the plants (warmLibrary), and createPlants then takes the library already growing. Where no
// worker can be made it grows on the main thread in short slices, as before. The plants are the same to the bit.
import * as THREE from 'three/webgpu';
import { FOOT_COLS, TEX_W, growPacked, joinPlants, type GrownPlant, type Packed } from './pack';
import { FOOT } from './types';
import { PAL_W, paletteData, type LibrarySpec } from './species';

export { FOOT_COLS, ROW_SLOTS, type PlantInfo } from './pack';
import type { PlantInfo } from './pack';

/** indices into a library's plants by what the seeded layers and placeFromField take them for (species.ts LibraryEntry role) */
export interface Roles { shrub: number[]; second: number[]; tuft: number[] }

export interface Library {
  spec: LibrarySpec;
  plants: PlantInfo[];
  /** indices into plants by entry (the spec's order), each sorted by radius */
  byEntry: number[][];
  /** the same by role: the entries of each role together, sorted by radius (second falls back to shrub where empty) */
  roles: Roles;
  /** 1 for a library plant that is a tuft (drawn to the tufts' cut, never a far card) */
  tuft: Uint8Array;
  /** per entry: its first blade row and its first wood row (the runs materials.ts groupOf reads) */
  bladeRow0: number[];
  woodRow0: number[];
  blades: THREE.DataTexture;
  wood: THREE.DataTexture;
  feet: THREE.DataTexture;
  palette: THREE.DataTexture;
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

/** A job for the kit's worker (worker.ts): its answer, or null where no worker can be made (the caller then works on the main thread). */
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
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'plant kit worker failed')); };
    w.postMessage(message, transfer);
  });
}

function texturesOf(spec: LibrarySpec, p: Packed, t0: number, where: 'worker' | 'main'): Library {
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
  const pal = paletteData(spec.entries);
  const palTex = new THREE.DataTexture(pal, PAL_W, Math.max(1, spec.entries.length), THREE.RGBAFormat, THREE.FloatType);
  palTex.minFilter = palTex.magFilter = THREE.NearestFilter; palTex.generateMipmaps = false; palTex.colorSpace = THREE.NoColorSpace; palTex.flipY = false;
  palTex.needsUpdate = true;
  const plants = p.plants;
  const bySize = (ix: number[]) => ix.sort((a, b) => plants[a].radius - plants[b].radius);
  const byEntry = spec.entries.map((_, g) => bySize(plants.map((q, i) => (q.params.group === g ? i : -1)).filter((i) => i >= 0)));
  const roleOf = spec.entries.map((e) => e.role ?? (e.species.form === 'tuft' ? 'tuft' : 'shrub'));
  const role = (r: string) => bySize(byEntry.flatMap((ix, g) => (roleOf[g] === r ? ix : [])));
  const shrub = role('shrub'), second = role('second');
  const first = (key: 'row' | 'woodRow') => spec.entries.map((_, g) => { const ix = byEntry[g]; return ix.length ? Math.min(...ix.map((i) => plants[i][key])) : 0; });
  return {
    spec, plants, byEntry, roles: { shrub, second: second.length ? second : shrub, tuft: role('tuft') },
    tuft: Uint8Array.from(plants, (q) => (q.params.species.form === 'tuft' ? 1 : 0)), bladeRow0: first('row'), woodRow0: first('woodRow'),
    blades, wood, feet: feetTex, palette: palTex, feetRows: p.feetRows,
    growMs: p.growMs, wallMs: performance.now() - t0, where,
    bytes: p.blades.byteLength + p.wood.byteLength + p.feet.byteLength + pal.byteLength,
    dispose() { blades.dispose(); wood.dispose(); feetTex.dispose(); palTex.dispose(); },
  };
}

/** a library's key: two equal specs grow the same plants */
export const libraryKey = (spec: LibrarySpec): string => JSON.stringify(spec);

/** libraries begun ahead of the plants that will use them (warmLibrary), by key */
const warm = new Map<string, Promise<Library>>();

/** Begin growing the library now (in workers), for the createPlants that comes later to take. */
export function warmLibrary(spec: LibrarySpec): void {
  const k = libraryKey(spec);
  if (!warm.has(k)) warm.set(k, grown(spec));
}

/** workers the library is grown across (its plants dealt round them): three, or up to six where the machine has the
 *  cores to spare beside the page (heath-cost: the heath's 50 plants took about a second a worker in three). Each plant
 *  is grown from its own params, so the library is the same to the bit whichever worker grows which plant. */
const PARTS = Math.max(3, Math.min(6, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4) - 6));

function grown(spec: LibrarySpec): Promise<Library> {
  const t0 = performance.now();
  const main = () => growPacked(spec, pause).then((p) => texturesOf(spec, p, t0, 'main'));
  const jobs: Promise<{ plants: GrownPlant[]; ms: number }>[] = [];
  for (let k = 0; k < PARTS; k++) {
    const j = inWorker<{ plants: GrownPlant[]; ms: number }>({ job: 'library', spec, k, of: PARTS });
    if (!j) return main();
    jobs.push(j);
  }
  return Promise.all(jobs).then((parts) => texturesOf(spec, joinPlants(spec, parts.flatMap((p) => p.plants), Math.max(...parts.map((p) => p.ms))), t0, 'worker'), main);
}

/**
 * The spec's library: the one warmLibrary began, if any (taken: a second mount grows its own), else grown now.
 * (`slice` is kept for the callers' sake; a worker needs none.)
 */
export function buildLibrary(spec: LibrarySpec, _slice = 8): Promise<Library> {
  const k = libraryKey(spec);
  const w = warm.get(k);
  if (w) {
    warm.delete(k);
    return w;
  }
  return grown(spec);
}
