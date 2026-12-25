// Are a list's numbers called by the same name each time a place opens, and does what mirrors the world use the shaders the frame's own pass has?
//   node --experimental-strip-types --no-warnings tests/alike.mjs
import assert from 'node:assert/strict';
import { counted } from '../viewer/src/lets.ts';
import { alike, alikeTo } from '../viewer/src/alike.ts';

const code = (a, b) => `struct NodeBuffer_${a}Struct { value : array<vec4<f32>, 4> };\nvar<uniform> NodeBuffer_${a} : NodeBuffer_${a}Struct;\nvar<uniform> NodeBuffer_${b} : NodeBuffer_${b}Struct;\nlet x = NodeBuffer_${b}.value[0] + NodeBuffer_${a}.value[1];`;
assert.equal(counted(code(2009, 31)), counted(code(3115, 77)));
assert.equal(counted(code(2009, 31)), code(0, 1));
assert.equal(counted('fn main() {}'), 'fn main() {}');

globalThis.location = { search: '' };
const outputs = {}, pass = { textures: [{ name: 'output' }, { name: 'keptA' }] }, small = { texture: { name: '' }, textures: [{}] }, other = { texture: { name: '' }, textures: [{}] }, seen = [];
let id = 0, mrt = null;
const r = {
  _renderTarget: null, getMRT: () => mrt, setMRT: (v) => { mrt = v; },
  backend: { isWebGPUBackend: true, compatibilityMode: false, getRenderCacheKey: () => 'key' },
  _renderContexts: { made: new Map(), get(t, m) { if (!this.made.has(t)) this.made.set(t, { id: id++, mrt: m, textures: t.textures }); return this.made.get(t); } },
  _nodes: { getForRender() { seen.push([r._renderTarget, mrt]); return 'made'; } },
};
alikeTo(r, pass, outputs);
const draw = (t, m) => { r._renderTarget = t; const c = r._renderContexts.get(t, m); r._nodes.getForRender({}); return c; };
let a, b;
alike(r, small, () => { a = draw(small, mrt); });
assert.equal(small.texture.name, 'output');
assert.deepEqual([seen[0][0] === pass, seen[0][1] === outputs, r._renderTarget === small, mrt], [true, true, true, null], 'written for the pass, drawn on its own');
b = draw(pass, outputs);
assert.equal(a.id, b.id, 'one kind of picture to whoever keeps shaders');
assert.notEqual(r.backend.getRenderCacheKey({ context: a }), r.backend.getRenderCacheKey({ context: b }), 'and two to the card');
draw(other, null);
assert.equal(seen.at(-1)[0], other, 'whatever else is drawn is left alone');
console.log('alike: one shader for the frame and for what mirrors it');
