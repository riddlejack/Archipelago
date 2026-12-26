// GREAT BUILDINGS OF A FINISHED WORLD, raised by rule as it opens. Its papers hold no more than the record of each site (`great` in world.json: outline, pieces, age, manner), a kilobyte or
// two; the same masons that serve rough copies (draft/great) build them here beside the page's own work, and they are drawn with what carries the bridges.
import { packed, type WorldDoc } from './load';
import masons from './byrule-worker?worker&url';
import type { Mesh } from './draft/great/find';

export type Sites = NonNullable<WorldDoc['great']>;
/** All of them in one mesh where they stand, with the box of each: first corner of its triangles, how many, low corner, high corner. */
export interface Raising extends Mesh { spans: Float32Array }

/** In a worker of its own. Its script is a file beside the page's, which only those worlds fetch that have such buildings: the masons are 700 kB. In a world saved as one file it lies among the
 *  packed ones (photocopy/export.py), hence by name. */
export function raising(sites: Sites): Promise<Raising> {
  return new Promise<Raising>((done, no) => {
    const held = packed[`assets/${masons.split('/').pop()}`], w = held ? new Worker(held) : new Worker(masons, { type: 'module' }); // (a page from the disk may not start a module out of its own memory)
    w.onmessage = (e: MessageEvent<Raising>) => { w.terminate(); done(e.data); };
    w.onerror = (e) => { w.terminate(); no(new Error(e.message)); };
    w.postMessage(sites);
  }).catch((e) => { console.warn('no great buildings', e); return { position: new Float32Array(), normal: new Int8Array(), stuff: new Uint8Array(), colour: new Uint8Array(), size: new Uint8Array(), arc: new Float32Array(), water: new Float32Array(), index: new Uint32Array(), spans: new Float32Array() }; });
}
