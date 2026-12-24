// Does a mesh whose places are told corner by corner get a pipeline of its own beside one whose places are told copy by copy?
// (viewer/src/by-copies.ts)   node --experimental-strip-types --no-warnings tests/copies.mjs
import { createRequire } from 'node:module';
import { tellCopies } from '../viewer/src/by-copies.ts';
const THREE = createRequire(new URL('../viewer/package.json', import.meta.url))('three');
const RenderObject = (await import(new URL('../viewer/node_modules/three/src/renderers/common/RenderObject.js', import.meta.url))).default;
const key = (geometry) => RenderObject.prototype.getGeometryCacheKey.call({ geometry }), renderer = { backend: { isWebGPUBackend: true, getRenderCacheKey: (o) => key(o.geometry) } };
const corners = (g) => { for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(9), 3)); return g; };
const pole = (n) => corners(new THREE.InstancedBufferGeometry()).setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4)), litter = corners(new THREE.BufferGeometry()).setAttribute('at', new THREE.BufferAttribute(new Float32Array(12), 4));
const seat = corners(new THREE.InstancedBufferGeometry()).setAttribute('at', new THREE.InterleavedBufferAttribute(new THREE.InstancedInterleavedBuffer(new Float32Array(8), 8, 1), 4, 0)), ask = (geometry) => renderer.backend.getRenderCacheKey({ geometry }), same = ask(pole(1)) === ask(litter);
tellCopies(renderer);
const found = [['two poles share one', ask(pole(1)) === ask(pole(5))], ['litter has its own', ask(pole(1)) !== ask(litter)], ['places in a buffer with others are seen too', ask(seat).endsWith(',at')]];
for (const [what, so] of found) console.log(so ? 'ok  ' : 'NOT ', what);
if (!same) console.log('     (three.js tells them apart by itself now: by-copies.ts can go)');
process.exit(found.every(([, so]) => so) ? 0 : 1);
