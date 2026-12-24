// DRAWN ONCE. A see-through thing with two sides is drawn twice by three.js, first its far side and then its near one, so that one can be seen through
// the other: a second call to the card in every frame, and a second shader to build before the first. A flat thing never has one side of it behind the
// other. Nor has water: the back of a wave is behind its front, and its own depth keeps it there. In a shadow, there is nothing to see through.
//
// Switch: ?sides=twice as three.js does it.
import type * as THREE from 'three/webgpu';

const TWICE = new URLSearchParams(globalThis.location?.search ?? '').get('sides') === 'twice';
/** This is flat: both of its sides in one go. */
export function flat<M extends THREE.Material>(m: M): M { if (!TWICE) m.forceSinglePass = true; return m; }
