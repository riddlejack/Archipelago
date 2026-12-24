// What a pipeline is told apart by. three.js uses one again for every mesh whose shader, material and kinds of numbers are the same, and
// does not ask whether a number is told once for each corner or once for each copy of the thing. Litter is drawn with the material of the
// lamps and poles: its corners have a place each, theirs one for the whole pole. Whichever of the two was drawn first in a place
// settled it for both, and where that was the litter, the corners of one pole stood at the places of others: gray sheets as wide as the
// street, over it and under (five drafts of sixteen, 2026-12-24). WebGL tells the numbers anew for each mesh and never showed it.
import type * as THREE from 'three/webgpu';

interface Drawn { geometry: { attributes: Record<string, { isInstancedBufferAttribute?: boolean; data?: { isInstancedInterleavedBuffer?: boolean } }> } }

/** Which of its numbers are told once for a copy. */
export const byCopy = ({ geometry: { attributes: a } }: Drawn): string => Object.keys(a).filter((k) => a[k].isInstancedBufferAttribute || a[k].data?.isInstancedInterleavedBuffer).sort().join();

export function tellCopies(renderer: THREE.WebGPURenderer): void {
  const b = renderer.backend as unknown as { isWebGPUBackend?: boolean; getRenderCacheKey?(o: Drawn): string }, own = b.getRenderCacheKey;
  if (!b.isWebGPUBackend) return;
  if (!own) return console.warn('this three.js has no getRenderCacheKey: litter and lamps may share a pipeline');
  b.getRenderCacheKey = function (o) { return `${own.call(this, o)},${byCopy(o)}`; };
}
